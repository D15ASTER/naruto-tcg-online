// Admin Portal "Register Alt Art": upload + frame a custom card image mapped to one base card (inherits all its rules).
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { ArtImg } from './ProtectedArtCanvas';
import { prepareProtectedArt } from '../protectedArt';
import { CARDS, type CardData } from '../../../data/cards';
import { apiFetch } from '../lib/auth';
import { artOf, summonArt, getAltArts, altArtName } from '../lib/art';
import { refreshSiteData } from '../lib/siteConfig';

const W = 630, H = 880; // exported card size (63:88)
const DEF = { x: 50, y: 50, zoom: 100 };
type Crop = typeof DEF;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const typeLabel = (c: CardData) => (c.type === 'leader' ? 'Leader' : c.type === 'ex_character' ? 'EX' : c.type === 'chakra' ? 'Chakra' : c.type === 'summon' ? 'Summon' : c.support ? 'Support' : 'Character');
const thumb = (id: string) => artOf(id) ?? summonArt(id);

/** Cover-fit placement of the image inside the W x H card at the chosen crop (shared by preview math and canvas export). */
function place(iw: number, ih: number, c: Crop) {
  const s = Math.max(W / iw, H / ih) * (c.zoom / 100);
  const dw = iw * s, dh = ih * s;
  return { dw, dh, dx: (W - dw) * (c.x / 100), dy: (H - dh) * (c.y / 100) };
}

export function AltArtRegistrar() {
  const [base, setBase] = useState<CardData | null>(null);
  const [query, setQuery] = useState('');
  const [label, setLabel] = useState('Alt Art');
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [crop, setCrop] = useState<Crop>(DEF);
  const [busy, setBusy] = useState(false);
  const [prot, setProt] = useState(false);
  const [artistHandle, setArtistHandle] = useState('');
  const [bakeStamp, setBakeStamp] = useState(true);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [, bump] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; crop: Crop } | null>(null);

  useEffect(() => {
    if (!msg?.ok) return;
    const id = window.setTimeout(() => setMsg((m) => (m === msg ? null : m)), 1200);
    return () => window.clearTimeout(id);
  }, [msg]);

  const q = query.trim().toLowerCase();
  const cards = useMemo(() => CARDS.filter((c) => !q || c.id.toLowerCase().includes(q) || (c.name.en ?? '').toLowerCase().includes(q)), [q]);
  const registered = getAltArts();

  const onFile = (f: File) => {
    const url = URL.createObjectURL(f);
    const im = new Image();
    im.onload = () => { setImg(im); setCrop(DEF); setMsg(null); };
    im.onerror = () => setMsg({ ok: false, text: 'Could not load that image' });
    im.src = url;
  };
  const onDown = (e: RPointerEvent<HTMLDivElement>) => { if (!img) return; e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, crop }; };
  const onMove = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current, fr = frameRef.current;
    if (!d || !img || !fr) return;
    const k = W / fr.clientWidth; // screen px -> card px
    const p = place(img.naturalWidth, img.naturalHeight, d.crop);
    const ox = W - p.dw, oy = H - p.dh; // <= 0: pannable overflow
    setCrop({ ...d.crop,
      x: ox < -0.5 ? Math.round(clamp(d.crop.x + ((e.clientX - d.x) * k / ox) * 100, 0, 100)) : d.crop.x,
      y: oy < -0.5 ? Math.round(clamp(d.crop.y + ((e.clientY - d.y) * k / oy) * 100, 0, 100)) : d.crop.y });
  };

  const register = async () => {
    if (!base || !img) return;
    setBusy(true); setMsg(null);
    try {
      const cv = document.createElement('canvas');
      cv.width = W; cv.height = H;
      const ctx = cv.getContext('2d')!;
      ctx.imageSmoothingQuality = 'high';
      const p = place(img.naturalWidth, img.naturalHeight, crop);
      ctx.drawImage(img, p.dx, p.dy, p.dw, p.dh);
      const bytes = (u: string) => Math.floor((u.length - u.indexOf(',') - 1) * 3 / 4);
      let dataUrl = '';
      for (const qy of [0.92, 0.85, 0.78, 0.7, 0.62, 0.54]) {
        dataUrl = cv.toDataURL('image/webp', qy);
        if (!dataUrl.startsWith('data:image/webp') || bytes(dataUrl) <= 440 * 1024) break;
      }
      if (!dataUrl.startsWith('data:image/webp')) dataUrl = cv.toDataURL('image/png');
      if (bytes(dataUrl) > 440 * 1024) throw new Error('That image is too large even after compression. Try a smaller image.');
      let protFields: Record<string, unknown> = {};
      if (prot) {
        const p = await prepareProtectedArt(dataUrl, { artistHandle, bakeStamp });
        dataUrl = p.scrambledDataUrl;
        protFields = { artistProtected: true, artistHandle: p.artistHandle, tiles: p.tiles };
      }
      await apiFetch('/api/admin/assets', { method: 'POST', body: JSON.stringify({ kind: 'holo_mask', name: altArtName(base.id, label), dataUrl, ...protFields }) });
      await refreshSiteData(true);
      bump((n) => n + 1);
      setImg(null); setCrop(DEF);
      setMsg({ ok: true, text: 'Saved' });
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'Save failed' }); }
    finally { setBusy(false); }
  };

  const remove = async (id: string) => {
    if (!window.confirm('Delete this registered Alt Art? Decks using it fall back to the base card art.')) return;
    try {
      await apiFetch('/api/admin/assets/' + encodeURIComponent(id), { method: 'DELETE' });
      await refreshSiteData(true);
      bump((n) => n + 1);
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'Delete failed' }); }
  };

  const slider = (name: string, key: keyof Crop, min: number, max: number) => (
    <label className="hme-slider"><span>{name} <b>{crop[key]}%</b></span>
      <input type="range" min={min} max={max} step={1} value={crop[key]} onChange={(e) => setCrop({ ...crop, [key]: +e.target.value })} /></label>
  );
  const p = img ? place(img.naturalWidth, img.naturalHeight, crop) : null;

  return (
    <section className="adm-sec hme aar" aria-label="Register Alt Art" style={{ position: 'relative' }}>
      {msg && <button type="button" className={'hme-toast ' + (msg.ok ? 'ok' : 'err')} onClick={() => setMsg(null)} role="status">{msg.text}</button>}
      <div className="adm-sec-head"><h3>1 · Pick Base Card</h3></div>
      <p className="hm-note">The Alt Art inherits this card's stats, traits, effects and rules. It maps only to this one card.</p>
      {base ? (
        <div className="aar-base">
          <ArtImg src={thumb(base.id)} alt="" />
          <div><b>{base.name.en || base.id}</b><small>{base.id} · {typeLabel(base)}</small></div>
          <button type="button" className="hm-chip" onClick={() => setBase(null)}>Change</button>
        </div>
      ) : (<>
        <div className="adm-search-row"><input className="pvp-input" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search card name or ID…" /></div>
        <div className="hme-grid aar-pick">{cards.map((c) => (
          <button type="button" key={c.id} className="hme-pick" onClick={() => { setBase(c); setQuery(''); }}>
            <ArtImg src={thumb(c.id)} alt="" loading="lazy" /><b>{c.name.en || c.id}</b><small>{c.id} · {typeLabel(c)}</small>
          </button>
        ))}{cards.length === 0 && <p className="hm-note">No cards match.</p>}</div>
      </>)}

      <div className="adm-sec-head"><h3>2 · Label</h3></div>
      <input className="pvp-input" type="text" maxLength={20} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Alt Art" />
      <div className="ci-btns aar-chips">{['Alt Art', 'Manga', 'Custom', 'Promo'].map((t) => (
        <button type="button" key={t} className={'hm-chip' + (label === t ? ' on' : '')} onClick={() => setLabel(t)}>{t}</button>))}</div>

      <div className="adm-sec-head"><h3>3 · Upload &amp; Frame</h3></div>
      <label className="adm-check-row"><input type="checkbox" checked={prot} onChange={(e) => setProt(e.target.checked)} /> <span>Protected Artist Card</span></label>
      {prot && (
        <>
          <input className="pvp-input" type="text" maxLength={40} value={artistHandle} onChange={(e) => setArtistHandle(e.target.value)} placeholder="Artist handle (e.g. @samotdtcg)" />
          <label className="adm-check-row"><input type="checkbox" checked={bakeStamp} onChange={(e) => setBakeStamp(e.target.checked)} /> <span>Bake "Digital Only" Stamp</span></label>
        </>
      )}
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} />
      <div className="aar-stage">
        <div ref={frameRef} className="aar-frame" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
          {img && p && <img src={img.src} alt="" draggable={false} style={{ width: (p.dw / W) * 100 + '%', height: (p.dh / H) * 100 + '%', left: (p.dx / W) * 100 + '%', top: (p.dy / H) * 100 + '%' }} />}
          {!img && <span>Card preview</span>}
        </div>
      </div>
      <div className="ci-ctl">
        <div className="ci-btns"><button type="button" className="hm-chip" onClick={() => fileRef.current?.click()}>{img ? 'Change Image' : 'Choose Image'}</button></div>
        {img && <>
          <p className="hm-note">Drag on the card to move the artwork.</p>
          {slider('Horizontal (X)', 'x', 0, 100)}
          {slider('Vertical (Y)', 'y', 0, 100)}
          {slider('Zoom', 'zoom', 100, 260)}
        </>}
        <div className="ci-btns">
          <button type="button" className="hm-chip" disabled={!img} onClick={() => setCrop(DEF)}>Reset Crop</button>
          <button type="button" className="btn hme-save" disabled={busy || !base || !img} onClick={() => void register()}>Register Alt Art</button>
        </div>
      </div>

      <h3 className="adm-subhead">Registered Alt Arts ({registered.length})</h3>
      <div className="aar-list">
        {registered.map((a) => { const b = CARDS.find((c) => c.id === a.baseId)!; return (
          <div key={a.id} className="aar-base">
            <ArtImg src={a.url} alt="" loading="lazy" />
            <div><b>{a.label}</b><small>{b.id} · {b.name.en || b.id}</small></div>
            <button type="button" className="hm-chip danger" onClick={() => void remove(a.id)}>Delete</button>
          </div>
        ); })}
        {registered.length === 0 && <p className="hm-note">No Alt Arts registered yet.</p>}
      </div>
    </section>
  );
}
