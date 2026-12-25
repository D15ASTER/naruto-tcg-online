// Admin Portal "Cut-In" tab: per-artwork crop (X / Y / Zoom) for the in-game diagonal cut-in banner.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react';
import { ArtImg } from './ProtectedArtCanvas';
import { CARDS, getCard, getCardForRuleset, JUMP_FESTA_27_SCAN_IDS, type CardData } from '../../../data/cards';
import { apiFetch } from '../lib/auth';
import { artOf, summonArt, CARD_SKIN_OPTIONS, UNRELEASED_CARDS, useCustomCards, getCutInCrop, getSavedCutInIds, hasCutInImage, cutInName, cutInCropStyle, CUTIN_DEFAULT, RAINBOW_MARKER_PNG, type CutInCrop, SUMMON_ALTS, getCustomAssets, getCustomCovers, assetDisplayName, devAssetName, layerAssetIds, hasDevDraft, readSaveForDev, writeSaveForDev } from '../lib/art';
import { refreshSiteData } from '../lib/siteConfig';
import type { ChangeEvent } from 'react';
import '../duel-vfx.css';

interface Entry { artId: string; label: string; tag: string; color: string }
/** Same card list as Card Studio: every card, Alt Arts, JF27 scans, unreleased, and custom cards. */
function buildEntries(custom: ReturnType<typeof useCustomCards>): Entry[] {
  const out = new Map<string, Entry>();
  const add = (artId: string, card: CardData | undefined, label: string, tag: string) => { if (card && !out.has(artId)) out.set(artId, { artId, label, tag, color: card.color ?? 'none' }); };
  for (const c of UNRELEASED_CARDS) add(c.id, c, c.name.en || c.id, 'Unreleased');
  for (const c of CARDS) add(c.id, c, c.name.en || c.id, '');
  for (const [base, alts] of Object.entries(CARD_SKIN_OPTIONS)) for (const v of alts) { const card = getCard(v) ?? getCard(base); add(v, card, card?.name.en || base, 'Alt Art'); }
  for (const id of JUMP_FESTA_27_SCAN_IDS) { const card = getCardForRuleset(id, 'jumpfesta27'); add(id + '-JF27', card, card?.name.en || id, "Jump Festa '27"); }
  for (const cc of custom) {
    if (!out.has(cc.id)) out.set(cc.id, { artId: cc.id, label: cc.name, tag: cc.cardType === 'summon' ? 'Custom Summon' : 'Custom Chakra', color: 'none' });
  }
  return [...out.values()];
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
/** Resize to max 960px wide and encode WebP (PNG fallback), stepping quality down to stay under the 450KB /api/admin/assets limit. */
async function compressImage(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 960 / bmp.width);
  const cv = document.createElement('canvas');
  cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
  cv.getContext('2d')!.drawImage(bmp, 0, 0, cv.width, cv.height);
  bmp.close();
  const bytes = (u: string) => Math.floor((u.length - u.indexOf(',') - 1) * 3 / 4);
  for (const q of [0.9, 0.82, 0.74, 0.66, 0.58, 0.5]) {
    const u = cv.toDataURL('image/webp', q);
    if (!u.startsWith('data:image/webp')) break;
    if (bytes(u) <= 440 * 1024) return u;
  }
  const png = cv.toDataURL('image/png');
  if (bytes(png) <= 440 * 1024) return png;
  throw new Error('That image is too large even after compression. Try a smaller image.');
}
/** Saved custom images are re-uploaded as a data URL so every save gets a fresh, uncached asset id. */
async function toDataUrl(src: string): Promise<string> {
  if (src.startsWith('data:')) return src;
  const blob = await (await fetch(src, { mode: 'cors', cache: 'no-store' })).blob();
  return new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => bad(new Error('Could not read the saved custom image')); r.readAsDataURL(blob); });
}

const same = (a: CutInCrop, b: CutInCrop) => a.x === b.x && a.y === b.y && a.zoom === b.zoom;

export function CutInEditor() {
  const customCards = useCustomCards();
  const entries = useMemo(() => buildEntries(customCards), [customCards]);
  const coverEntries: Entry[] = [...new Set([...SUMMON_ALTS, ...getCustomAssets('summon').map((a) => a.id), ...getCustomCovers().map((a) => a.id)])]
    .map((id): Entry => ({ artId: id, label: assetDisplayName(id), tag: 'Deck Cover', color: 'none' }));
  const [sel, setSel] = useState<Entry | null>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState({ jf27: true, saved: true, all: true, covers: true });
  const [saveForDev, setSaveForDevState] = useState(readSaveForDev);
  const setSaveForDev = (v: boolean) => { setSaveForDevState(v); writeSaveForDev(v); };
  const [crop, setCrop] = useState<CutInCrop>(CUTIN_DEFAULT);
  const [play, setPlay] = useState(0); // >0 replays the in-game entrance animation
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const bannerRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; crop: CutInCrop } | null>(null);
  const [customImg, setCustomImg] = useState<string | null>(null); // data URL (new upload) or saved asset URL
  const fileRef = useRef<HTMLInputElement>(null);
  const [, bump] = useState(0);

  useEffect(() => {
    if (!msg?.ok) return;
    const id = window.setTimeout(() => setMsg((m) => (m === msg ? null : m)), 1200);
    return () => window.clearTimeout(id);
  }, [msg]);
  useEffect(() => { if (!play) return; const t = window.setTimeout(() => setPlay(0), 740); return () => window.clearTimeout(t); }, [play]);

  const pick = (e: Entry) => { setSel(e); const saved = getCutInCrop(e.artId); setCrop(saved ?? CUTIN_DEFAULT); setCustomImg(saved?.imageUrl ?? null); setPlay(0); setMsg(null); };

  // Drag-to-pan: convert screen delta into the rotated banner's local axes, then into object-position %.
  const onDown = (e: RPointerEvent<HTMLDivElement>) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, crop }; };
  const onMove = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current, el = bannerRef.current?.querySelector<HTMLImageElement | HTMLCanvasElement>('img, canvas');
    if (!d || !el) return;
    const nw = el instanceof HTMLImageElement ? el.naturalWidth : 744;
    const nh = el instanceof HTMLImageElement ? el.naturalHeight : 1040;
    if (!nw || !nh) return;
    const a = (-6 * Math.PI) / 180, dx = e.clientX - d.x, dy = e.clientY - d.y;
    const lx = dx * Math.cos(a) + dy * Math.sin(a), ly = -dx * Math.sin(a) + dy * Math.cos(a);
    const W = el.offsetWidth, H = el.offsetHeight;
    const s = Math.max(W / nw, H / nh) * 1.28 * (d.crop.zoom / 100);
    const ox = W - nw * s, oy = H - nh * s; // <= 0: pannable overflow
    setCrop({ ...d.crop, x: ox < -0.5 ? Math.round(clamp(d.crop.x + (lx / ox) * 100, 0, 100)) : d.crop.x, y: oy < -0.5 ? Math.round(clamp(d.crop.y + (ly / oy) * 100, 0, 100)) : d.crop.y });
  };
  const onUp = () => { drag.current = null; };

  const save = async () => {
    if (!sel) return;
    const name = (saveForDev ? devAssetName('') : '') + cutInName(sel.artId, crop, !!customImg);
    if (name.length > 48) { setMsg({ ok: false, text: 'This artwork ID is too long to save a cut-in crop.' }); return; }
    setBusy(true); setMsg(null);
    try {
      // Dev save replaces only earlier dev drafts; Everyone save replaces the public cut-in and clears any dev draft.
      const old = saveForDev ? layerAssetIds(sel.artId, 'ci', true) : [...layerAssetIds(sel.artId, 'ci', false), ...layerAssetIds(sel.artId, 'ci', true)];
      // Keep a record unless it is plain card art with the default framing. POST first so the new asset gets a fresh id.
      if (customImg) await apiFetch('/api/admin/assets', { method: 'POST', body: JSON.stringify({ kind: 'holo_mask', name, dataUrl: await toDataUrl(customImg) }) });
      else if (!same(crop, CUTIN_DEFAULT) || saveForDev) await apiFetch('/api/admin/assets', { method: 'POST', body: JSON.stringify({ kind: 'holo_mask', name, dataUrl: RAINBOW_MARKER_PNG }) });
      for (const id of old) await apiFetch('/api/admin/assets/' + encodeURIComponent(id), { method: 'DELETE' });
      await refreshSiteData(true);
      bump((n) => n + 1);
      setMsg({ ok: true, text: 'Saved' });
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'Save failed' }); }
    finally { setBusy(false); }
  };

  const renderPick = (e: Entry) => (
    <button type="button" key={e.artId} className="hme-pick" onClick={() => pick(e)}>
      <ArtImg src={artOf(e.artId) ?? summonArt(e.artId)} alt="" loading="lazy" />
      <b>{e.label}</b>
      <small>{e.artId}{e.tag ? ' · ' + e.tag : ''}</small>
      {getSavedCutInIds(e.artId).length > 0 && <span className="ci-saved">{hasCutInImage(e.artId) ? 'CUSTOM IMG' : 'CUT-IN'}</span>}
    </button>
  );
  const section = (key: keyof typeof open, title: string, list: Entry[]) => (
    <div className="hme-sec">
      <button type="button" className="hme-sec-head" aria-expanded={open[key]} onClick={() => setOpen((o) => ({ ...o, [key]: !o[key] }))}>
        <span><i className="hme-chev">▸</i> {title}</span>
        <b>{list.length}</b>
      </button>
      {open[key] && <div className="hme-grid">{list.map(renderPick)}{list.length === 0 && <p className="hm-note">No cards match.</p>}</div>}
    </div>
  );

  if (!sel) {
    const q = query.trim().toLowerCase();
    const list = entries.filter((e) => !q || e.artId.toLowerCase().includes(q) || e.label.toLowerCase().includes(q) || e.tag.toLowerCase().includes(q));
    const saved = list.filter((e) => getSavedCutInIds(e.artId).length > 0);
    return (
      <section className="adm-sec hme">
        <div className="adm-sec-head"><h3>Cut-In</h3></div>
        <p className="hm-note">Pick a card artwork, drag or slide to frame it inside the in-game cut-in banner, then save. Everyone sees the new framing on their next load.</p>
        <div className="adm-search-row">
          <input className="pvp-input" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search card name or ID…" />
        </div>
        {section('jf27', "Jump Festa '27 Scans", list.filter((e) => e.artId.endsWith('-JF27')))}
        {saved.length > 0 && section('saved', 'Custom Cut-In Saved', saved)}
        {section('covers', 'Deck Covers', coverEntries.filter((e) => !q || e.artId.toLowerCase().includes(q) || e.label.toLowerCase().includes(q) || 'deck cover'.includes(q)))}
        {section('all', 'All Cards', list.filter((e) => !e.artId.endsWith('-JF27')))}
      </section>
    );
  }

  const slider = (label: string, key: keyof CutInCrop, min: number, max: number) => (
    <label className="hme-slider"><span>{label} <b>{crop[key]}%</b></span>
      <input type="range" min={min} max={max} step={1} value={crop[key]} onChange={(e) => setCrop({ ...crop, [key]: +e.target.value })} /></label>
  );
  return (
    <section className="adm-sec hme" aria-label="Cut-In Editor" style={{ position: 'relative' }}>
      <header className="hme-bar">
        <button type="button" className="hm-chip hme-btn-sm" onClick={() => setSel(null)}>‹ Cards</button>
        <div className="hme-title"><b>{sel.label}</b><small>{sel.artId}</small></div>
      </header>
      {msg && <button type="button" className={'hme-toast ' + (msg.ok ? 'ok' : 'err')} onClick={() => setMsg(null)} role="status">{msg.text}</button>}
      <div className="ci-stage" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
        <div ref={bannerRef} key={play} className={'cutin cutin-' + sel.color + (play ? '' : ' still')} style={cutInCropStyle(crop) as CSSProperties} aria-hidden="true">
          <ArtImg artId={customImg ? undefined : sel.artId} src={customImg ?? artOf(sel.artId) ?? summonArt(sel.artId)} alt="" draggable={false} style={{ objectPosition: crop.x + '% ' + crop.y + '%' }} />
          <b>ATTACK</b>
        </div>
      </div>
      <p className="hm-note">Drag on the banner to move the artwork.</p>
      <div className="ci-ctl">
        {slider('Horizontal (X)', 'x', 0, 100)}
        {slider('Vertical (Y)', 'y', 0, 100)}
        {slider('Zoom (Scale)', 'zoom', 100, 260)}
        <div className="ci-btns">
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e: ChangeEvent<HTMLInputElement>) => {
            const f = e.target.files?.[0]; e.target.value = '';
            if (!f) return;
            compressImage(f).then((u) => { setCustomImg(u); setMsg(null); }).catch((err) => setMsg({ ok: false, text: err instanceof Error ? err.message : 'Could not load that image' }));
          }} />
          <button type="button" className="hm-chip" onClick={() => fileRef.current?.click()}>Upload Custom Image</button>
          {customImg && <button type="button" className="hm-chip" onClick={() => setCustomImg(null)}>Use Card Art</button>}
        </div>
        <div className="ci-btns" role="group" aria-label="Save visibility">
          <button type="button" className={'hm-chip' + (saveForDev ? ' on' : '')} aria-pressed={saveForDev} onClick={() => setSaveForDev(true)}>Save for Dev</button>
          <button type="button" className={'hm-chip' + (!saveForDev ? ' on' : '')} aria-pressed={!saveForDev} onClick={() => setSaveForDev(false)}>Save for Everyone</button>
          {hasDevDraft(sel.artId) && <small style={{ color: '#e86a0c', fontWeight: 700, alignSelf: 'center' }}>Dev draft</small>}
        </div>
        <div className="ci-btns">
          <button type="button" className="hm-chip" onClick={() => setPlay((n) => n + 1)}>Preview Cut-In</button>
          <button type="button" className="hm-chip" onClick={() => setCrop(CUTIN_DEFAULT)}>Reset</button>
          <button type="button" className="btn hme-save" disabled={busy} onClick={() => void save()}>Save</button>
        </div>
      </div>
    </section>
  );
}
