// Admin Portal self-serve content controls: Card Art & Errata Editor, Cosmetics Manager (Sleeves/Covers), and Multi-Post News Publisher.
import { createPortal } from 'react-dom';
import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { ArtImg, ProtectedArtCanvas, type ProtectedInfo } from './ProtectedArtCanvas';
import { prepareProtectedArt } from '../protectedArt';

const blobToDataUrl = (b: Blob) => new Promise<string>((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result));
  r.onerror = () => reject(new Error('Could not read image'));
  r.readAsDataURL(b);
});
import { CARDS, getCard } from '../../../data/cards';
import { apiFetch } from '../lib/auth';
import { artOf, LEADER_ALT_BASE, UNRELEASED_CARDS } from '../lib/art';
import {
  getSiteData,
  refreshSiteData,
  subscribeSiteData,
  type PublicSiteData,
  type AccessRule,
  type CardOverride,
  type NewsAnnouncement,
  type NewsPost,
  type NewsPostCategory,
  type SiteConfig,
} from '../lib/siteConfig';
import { TrashIcon, UploadIcon, RefreshIcon, PencilIcon } from './Icons';

const ACCESS_OPTIONS: readonly [AccessRule, string][] = [
  ['public', 'Public (Everyone)'],
  ['referrals:1', '1+ Referral'],
  ['referrals:5', '5+ Referrals'],
  ['wins:5', '5+ Online Wins'],
  ['admin', 'Admin Only'],
];

const NEWS_CATS: readonly [NewsPostCategory, string][] = [
  ['update', 'Update'],
  ['patch', 'Patch Notes'],
  ['event', 'Event'],
  ['notice', 'Notice'],
];

const msg = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/** Compress an uploaded image to WebP/JPEG data URL under ~350KB so D1 stays lean. */
async function compressImageFile(file: File, maxDim = 900): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const el = new Image();
      el.onload = () => res(el);
      el.onerror = () => rej(new Error('Could not decode image'));
      el.src = url;
    });
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const w = Math.max(1, Math.round((img.naturalWidth || maxDim) * scale));
    const h = Math.max(1, Math.round((img.naturalHeight || maxDim) * scale));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    c.getContext('2d')!.drawImage(img, 0, 0, w, h);
    let out = c.toDataURL('image/webp', 0.84);
    if (!out.startsWith('data:image/webp') || out.length > 520_000) out = c.toDataURL('image/jpeg', 0.82);
    if (out.length > 580_000) out = c.toDataURL('image/jpeg', 0.68);
    return out;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function parseObjPos(pos?: string): [number, number] {
  if (!pos) return [50, 50];
  const m = pos.match(/(\d+(?:\.\d+)?)%\s+(\d+(?:\.\d+)?)%/);
  if (m) return [Math.round(Number(m[1])), Math.round(Number(m[2]))];
  if (pos === 'top') return [50, 0];
  if (pos === 'bottom') return [50, 100];
  return [50, 50];
}

// ---- 1 & 2. Card Art & Focal-Crop Swapper + Card Details & Errata Editor ----
export function CardEditorPanel({ siteData, flash, fail }: { siteData: PublicSiteData; flash: (m: string) => void; fail: (m: string) => void }) {
  const allCards = useMemo(() => [...CARDS, ...UNRELEASED_CARDS], []);
  const [search, setSearch] = useState('');
  const [cardId, setCardId] = useState<string>(allCards[0]?.id ?? 'N-001');
  const [busy, setBusy] = useState(false);

  const [displayName, setDisplayName] = useState('');
  const [traits, setTraits] = useState('');
  const [effect, setEffect] = useState('');
  const [genconNote, setGenconNote] = useState('');
  const [jumpFestaNote, setJumpFestaNote] = useState('');
  const [unlock, setUnlock] = useState<AccessRule>('public');
  const [posX, setPosX] = useState(50);
  const [posY, setPosY] = useState(50);
  const [artDataUrl, setArtDataUrl] = useState<string | null>(null);
  const [artUrl, setArtUrl] = useState('');
  const [clearArt, setClearArt] = useState(false);
  const [prot, setProt] = useState(false);
  const [artistHandle, setArtistHandle] = useState('');
  const [bakeStamp, setBakeStamp] = useState(true);
  const [artFile, setArtFile] = useState<File | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return allCards;
    return allCards.filter((c) => c.id.toLowerCase().includes(q) || (c.name.en ?? '').toLowerCase().includes(q) || (siteData.cardOverrides[c.id]?.displayName ?? '').toLowerCase().includes(q));
  }, [allCards, search, siteData.cardOverrides]);

  const card = useMemo(() => allCards.find((c) => c.id === cardId) ?? allCards[0], [allCards, cardId]);
  const ov: CardOverride | undefined = card ? siteData.cardOverrides[card.id] : undefined;

  useEffect(() => {
    if (!card) return;
    const cur = siteData.cardOverrides[card.id];
    setDisplayName(cur?.displayName ?? '');
    setTraits(cur?.traits ?? '');
    setEffect(cur?.effect ?? '');
    setGenconNote(cur?.genconNote ?? '');
    setJumpFestaNote(cur?.jumpFestaNote ?? '');
    setUnlock(cur?.unlock ?? 'public');
    const [x, y] = parseObjPos(cur?.objectPosition);
    setPosX(x);
    setPosY(y);
    setArtDataUrl(null);
    setArtUrl(cur?.artUrl && !cur.artAssetId ? cur.artUrl : '');
    setClearArt(false);
    setProt(!!cur?.artistProtected);
    setArtistHandle(cur?.artistHandle ?? '');
    setBakeStamp(true);
    setArtFile(null);
  }, [card, siteData.cardOverrides]);

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      setArtFile(f);
      setArtDataUrl(await compressImageFile(f, 900));
      setArtUrl('');
      setClearArt(false);
    } catch (err) {
      fail(msg(err, 'Image load failed'));
    }
  };

  const previewSrc = clearArt ? undefined : (artDataUrl || artUrl.trim() || artOf(card.id));
  const objPos = `${posX}% ${posY}%`;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!card) return;
    setBusy(true);
    try {
      const protExtra: Record<string, unknown> = {};
      if (prot && !clearArt) {
        const wasProt = !!ov?.artistProtected;
        if (artDataUrl || !wasProt) {
          // Scramble client-side: only the screen-only, stamped, 4x4 tile sheet is ever uploaded.
          let src: string | Blob | null = artFile ?? artDataUrl;
          if (!src && artUrl.trim()) throw new Error('Protected artist cards must be uploaded files, not external URLs.');
          if (!src) {
            const cur = artOf(card.id);
            if (!cur) throw new Error('No art to protect');
            const res = await fetch(cur, { mode: 'cors' });
            if (!res.ok) throw new Error('Could not load the current art');
            src = await res.blob();
          }
          const p = await prepareProtectedArt(typeof src === 'string' ? src : await blobToDataUrl(src), { artistHandle, bakeStamp });
          Object.assign(protExtra, { artDataUrl: p.scrambledDataUrl, artistProtected: true, artistHandle: p.artistHandle, tiles: p.tiles });
          delete protExtra.artUrl;
        } else Object.assign(protExtra, { artistProtected: true, artistHandle: artistHandle.trim() });
      } else if (ov?.artistProtected) {
        if (!artDataUrl && !clearArt && !artUrl.trim()) throw new Error('Upload the original art again (Swap Art) to turn protection off.');
        protExtra.artistProtected = false;
      }
      await apiFetch('/api/admin/card-overrides/' + encodeURIComponent(card.id), {
        method: 'PUT',
        body: JSON.stringify({
          displayName: displayName.trim() || card.name.en || card.id,
          traits: traits.trim(),
          effect: effect.trim(),
          genconNote: genconNote.trim(),
          jumpFestaNote: jumpFestaNote.trim(),
          unlock,
          objectPosition: posX === 50 && posY === 50 ? '' : objPos,
          ...(artDataUrl ? { artDataUrl } : {}),
          ...(artUrl.trim() && !artDataUrl ? { artUrl: artUrl.trim() } : {}),
          ...(clearArt ? { clearArt: true } : {}),
          ...protExtra,
        }),
      });
      await refreshSiteData(true);
      setArtDataUrl(null);
      flash(`Saved override for ${card.id}`);
    } catch (err) {
      fail(msg(err, 'Save failed'));
    } finally {
      setBusy(false);
    }
  };

  const reset = async (id: string) => {
    setBusy(true);
    try {
      await apiFetch('/api/admin/card-overrides/' + encodeURIComponent(id), { method: 'DELETE' });
      await refreshSiteData(true);
      flash(`Reset override for ${id}`);
    } catch (err) {
      fail(msg(err, 'Reset failed'));
    } finally {
      setBusy(false);
    }
  };

  const overriddenIds = Object.keys(siteData.cardOverrides);

  return (
    <section className="adm-sec">
      <h3>Card Art, Crop &amp; Errata Editor</h3>
      <p className="hm-note">Swap artwork, focal crop, name, traits, effect text, or ruling notes live — no code push needed.</p>
      <form className="adm-form" onSubmit={save}>
        <input className="pvp-input" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search card by ID or name…" />
        <select className="adm-select full" value={card?.id ?? ''} onChange={(e) => setCardId(e.target.value)}>
          {filtered.map((c) => (
            <option key={c.id} value={c.id}>
              {c.id} — {siteData.cardOverrides[c.id]?.displayName || c.name.en} {siteData.cardOverrides[c.id] ? '★' : ''}
            </option>
          ))}
        </select>

        <div className="adm-ce-preview-row">
          <div className="adm-ce-card-box">
            {previewSrc ? <ArtImg src={previewSrc} alt={card?.id} style={{ objectPosition: objPos }} /> : <span className="hm-note">Default art</span>}
          </div>
          <div className="adm-ce-crop-col">
            <div className="adm-upload-row">
              <label className="hm-chip on adm-file-btn">
                <UploadIcon /> Swap Art
                <input type="file" accept="image/*" onChange={(e) => void onFile(e)} />
              </label>
              {(ov?.artUrl || artDataUrl) && (
                <button type="button" className="hm-chip set-danger" onClick={() => { setArtDataUrl(null); setArtUrl(''); setClearArt(true); }}>Restore Art</button>
              )}
            </div>
            <input className="pvp-input" type="url" value={artUrl} onChange={(e) => { setArtUrl(e.target.value); setArtDataUrl(null); setClearArt(false); }} placeholder="or https:// art URL" />
            <div className="hm-chips">
              <button type="button" className={'hm-chip' + (posX === 50 && posY === 15 ? ' on' : '')} onClick={() => { setPosX(50); setPosY(15); }}>Top</button>
              <button type="button" className={'hm-chip' + (posX === 50 && posY === 33 ? ' on' : '')} onClick={() => { setPosX(50); setPosY(33); }}>Upper-Third</button>
              <button type="button" className={'hm-chip' + (posX === 50 && posY === 50 ? ' on' : '')} onClick={() => { setPosX(50); setPosY(50); }}>Center</button>
            </div>
            <label className="adm-slider-row"><span>Crop X: {posX}%</span><input type="range" min={0} max={100} value={posX} onChange={(e) => setPosX(Number(e.target.value))} /></label>
            <label className="adm-slider-row"><span>Crop Y: {posY}%</span><input type="range" min={0} max={100} value={posY} onChange={(e) => setPosY(Number(e.target.value))} /></label>
          </div>
        </div>

        <label className="adm-check-row"><input type="checkbox" checked={prot} onChange={(e) => setProt(e.target.checked)} /> <span>Protected Artist Card</span></label>
        {prot && (
          <>
            <label className="auth-field">
              <span>Artist Handle</span>
              <input className="pvp-input" type="text" maxLength={40} value={artistHandle} onChange={(e) => setArtistHandle(e.target.value)} placeholder="@samotdtcg" />
            </label>
            <label className="adm-check-row"><input type="checkbox" checked={bakeStamp} onChange={(e) => setBakeStamp(e.target.checked)} /> <span>Bake "Digital Only" Stamp</span></label>
            <p className="hm-note">Downscaled to screen-only size and stored scrambled. Only the scrambled sheet is uploaded.</p>
          </>
        )}

        <label className="auth-field">
          <span>Unlock Requirement</span>
          <select className="adm-select full" value={unlock} onChange={(e) => setUnlock(e.target.value as AccessRule)}>
            {ACCESS_OPTIONS.map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
          </select>
        </label>

        <label className="auth-field">
          <span>Display Name Override</span>
          <input className="pvp-input" type="text" maxLength={80} value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder={card?.name.en || 'Card name'} />
        </label>
        <label className="auth-field">
          <span>Traits Override (comma-separated)</span>
          <input className="pvp-input" type="text" maxLength={160} value={traits} onChange={(e) => setTraits(e.target.value)} placeholder={card?.traits.join(', ') || 'e.g. Konoha, Uzumaki Clan'} />
        </label>
        <label className="auth-field">
          <span>Effect Text Override</span>
          <textarea className="pvp-input adm-textarea" rows={3} maxLength={800} value={effect} onChange={(e) => setEffect(e.target.value)} placeholder={card?.skills.map((s) => s.text.en).filter(Boolean).join(' ') || 'Leave blank to use default card text'} />
        </label>
        <label className="auth-field">
          <span>GenCon &apos;26 Ruling / Errata Note</span>
          <textarea className="pvp-input adm-textarea" rows={2} maxLength={500} value={genconNote} onChange={(e) => setGenconNote(e.target.value)} placeholder="Optional GenCon '26 ruling or errata clarification" />
        </label>
        <label className="auth-field">
          <span>Jump Festa &apos;27 Ruling / Errata Note</span>
          <textarea className="pvp-input adm-textarea" rows={2} maxLength={500} value={jumpFestaNote} onChange={(e) => setJumpFestaNote(e.target.value)} placeholder="Optional Jump Festa '27 ruling or errata clarification" />
        </label>

        <div className="adm-btn-row">
          <button type="submit" className="btn" disabled={busy}>Save Card Override</button>
          {ov && <button type="button" className="btn ghost set-danger" disabled={busy} onClick={() => void reset(card.id)}>Reset Override</button>}
        </div>
      </form>

      <h3 className="adm-subhead">Active Card Overrides ({overriddenIds.length})</h3>
      <div className="adm-list">
        {overriddenIds.map((id) => {
          const item = siteData.cardOverrides[id];
          return (
            <div key={id} className="adm-row">
              <div className="adm-row-main">
                <b>{id}</b> — {item.displayName || '(details override)'}
                <small>
                  {[item.artUrl ? 'Custom Art' : '', item.objectPosition ? `Crop ${item.objectPosition}` : '', item.unlock ? item.unlock : '', item.effect ? 'Effect' : '', item.genconNote || item.jumpFestaNote ? 'Errata' : ''].filter(Boolean).join(' · ') || 'Name'}
                </small>
              </div>
              <div className="adm-row-acts">
                <button type="button" className="hm-chip" onClick={() => setCardId(id)}><PencilIcon /></button>
                <button type="button" className="hm-chip set-danger" disabled={busy} onClick={() => void reset(id)}><TrashIcon /></button>
              </div>
            </div>
          );
        })}
        {overriddenIds.length === 0 && <p className="hm-note">No active card overrides.</p>}
      </div>
    </section>
  );
}

// ---- 4. Sleeves & Deck Cover Manager ----
interface CosmeticItem {
  id: string;
  kind: 'sleeve' | 'cover';
  name: string;
  url: string;
  access: AccessRule;
  createdAt: number;
}

export function CosmeticsManagerPanel({ flash, fail }: { flash: (m: string) => void; fail: (m: string) => void }) {
  const [items, setItems] = useState<CosmeticItem[]>([]);
  const [kind, setKind] = useState<'sleeve' | 'cover'>('sleeve');
  const [name, setName] = useState('');
  const [access, setAccess] = useState<AccessRule>('public');
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [imageUrl, setImageUrl] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const res = await apiFetch<{ items: CosmeticItem[] }>('/api/admin/cosmetics');
      setItems(res.items ?? []);
    } catch (err) {
      fail(msg(err, 'Failed to load cosmetics'));
    }
  };

  useEffect(() => { void load(); }, []);

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      setDataUrl(await compressImageFile(f, 800));
      setImageUrl('');
    } catch (err) {
      fail(msg(err, 'Could not process image'));
    }
  };

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) { fail('Display name is required'); return; }
    if (!dataUrl && !imageUrl.trim()) { fail('Upload an image or paste an https:// URL'); return; }
    setBusy(true);
    try {
      await apiFetch('/api/admin/cosmetics', {
        method: 'POST',
        body: JSON.stringify({ kind, name: name.trim(), access, ...(dataUrl ? { dataUrl } : { imageUrl: imageUrl.trim() }) }),
      });
      setName(''); setDataUrl(null); setImageUrl(''); setAccess('public');
      await Promise.all([load(), refreshSiteData(true)]);
      flash(`Published custom ${kind === 'sleeve' ? 'card sleeve' : 'deck cover'}`);
    } catch (err) {
      fail(msg(err, 'Upload failed'));
    } finally {
      setBusy(false);
    }
  };

  const updateAccess = async (id: string, nextAccess: AccessRule) => {
    setBusy(true);
    try {
      await apiFetch('/api/admin/cosmetics/' + encodeURIComponent(id), {
        method: 'PUT',
        body: JSON.stringify({ access: nextAccess }),
      });
      setItems((prev) => prev.map((it) => (it.id === id ? { ...it, access: nextAccess } : it)));
      await refreshSiteData(true);
      flash('Access rule updated');
    } catch (err) {
      fail(msg(err, 'Update failed'));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    setBusy(true);
    try {
      await apiFetch('/api/admin/cosmetics/' + encodeURIComponent(id), { method: 'DELETE' });
      setItems((prev) => prev.filter((it) => it.id !== id));
      await refreshSiteData(true);
      flash('Cosmetic deleted');
    } catch (err) {
      fail(msg(err, 'Delete failed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="adm-sec">
      <h3>Sleeves &amp; Deck Cover Manager</h3>
      <p className="hm-note">Upload custom Card Sleeves or Deck Covers with live unlock rules — players see them immediately in Deck Cosmetics.</p>
      <form className="adm-form" onSubmit={add}>
        <div className="set-seg" role="radiogroup" aria-label="Cosmetic type">
          <button type="button" className={kind === 'sleeve' ? 'on' : ''} onClick={() => setKind('sleeve')}>Card Sleeve</button>
          <button type="button" className={kind === 'cover' ? 'on' : ''} onClick={() => setKind('cover')}>Deck Cover</button>
        </div>
        <input className="pvp-input" type="text" maxLength={48} value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === 'sleeve' ? 'e.g. Akatsuki Cloud Sleeve' : 'e.g. Hokage Mountain Cover'} />
        <label className="auth-field">
          <span>Access Rule</span>
          <select className="adm-select full" value={access} onChange={(e) => setAccess(e.target.value as AccessRule)}>
            {ACCESS_OPTIONS.map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
          </select>
        </label>
        <div className="adm-upload-row">
          <label className="hm-chip on adm-file-btn">
            <UploadIcon /> Upload Image
            <input type="file" accept="image/*" onChange={(e) => void onFile(e)} />
          </label>
          <span className="hm-note">{dataUrl ? 'Ready (compressed)' : 'or paste https:// URL'}</span>
        </div>
        {dataUrl && <img className="adm-preview" src={dataUrl} alt="Preview" />}
        <input className="pvp-input" type="url" value={imageUrl} onChange={(e) => { setImageUrl(e.target.value); setDataUrl(null); }} placeholder="https://... (optional if uploaded)" />
        <button type="submit" className="btn" disabled={busy}>Publish Cosmetic Live</button>
      </form>

      <h3 className="adm-subhead">Live Sleeves &amp; Covers ({items.length})</h3>
      <div className="adm-list">
        {items.map((it) => (
          <div key={it.id} className="adm-row">
            <ArtImg className="adm-cosm-thumb" src={it.url} alt={it.name} loading="lazy" />
            <div className="adm-row-main">
              <b>{it.name}</b>
              <small>{it.kind === 'sleeve' ? 'Card Sleeve' : 'Deck Cover'}</small>
            </div>
            <div className="adm-row-acts">
              <select className="adm-select" aria-label={'Access rule for ' + it.name} value={it.access} disabled={busy} onChange={(e) => void updateAccess(it.id, e.target.value as AccessRule)}>
                {ACCESS_OPTIONS.map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
              </select>
              <button type="button" className="hm-chip set-danger" disabled={busy} onClick={() => void remove(it.id)}><TrashIcon /></button>
            </div>
          </div>
        ))}
        {items.length === 0 && <p className="hm-note">No custom sleeves or deck covers yet.</p>}
      </div>
    </section>
  );
}

// ---- 5. Multi-Post News & Patch Notes Publisher + Quick Links ----
export function NewsPublisherPanel({
  siteData,
  cfg,
  setCfg,
  onSaveLinks,
  onPublishBanner,
  onClearBanner,
  newsTag,
  setNewsTag,
  newsTitle,
  setNewsTitle,
  newsBody,
  setNewsBody,
  busy: parentBusy,
  flash,
  fail,
}: {
  siteData: PublicSiteData;
  cfg: SiteConfig;
  setCfg: (c: SiteConfig) => void;
  onSaveLinks: (e: FormEvent) => Promise<void>;
  onPublishBanner: (e: FormEvent) => Promise<void>;
  onClearBanner: () => Promise<void>;
  newsTag: string;
  setNewsTag: (v: string) => void;
  newsTitle: string;
  setNewsTitle: (v: string) => void;
  newsBody: string;
  setNewsBody: (v: string) => void;
  busy: boolean;
  flash: (m: string) => void;
  fail: (m: string) => void;
}) {
  const [posts, setPosts] = useState<NewsPost[]>(siteData.newsPosts ?? []);
  const [editId, setEditId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<NewsPostCategory>('update');
  const [body, setBody] = useState('');
  const [pinned, setPinned] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadPosts = async () => {
    try {
      const res = await apiFetch<{ posts: NewsPost[] }>('/api/admin/news/posts');
      setPosts(res.posts ?? []);
    } catch (err) {
      fail(msg(err, 'Failed to load news posts'));
    }
  };

  useEffect(() => { void loadPosts(); }, []);

  const resetForm = () => { setEditId(null); setTitle(''); setBody(''); setCategory('update'); setPinned(false); };

  const submitPost = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    setBusy(true);
    try {
      const payload = { title: title.trim(), category, body: body.trim(), pinned };
      const res = editId
        ? await apiFetch<{ posts: NewsPost[] }>('/api/admin/news/posts/' + encodeURIComponent(editId), { method: 'PUT', body: JSON.stringify(payload) })
        : await apiFetch<{ posts: NewsPost[] }>('/api/admin/news/posts', { method: 'POST', body: JSON.stringify(payload) });
      setPosts(res.posts ?? []);
      await refreshSiteData(true);
      resetForm();
      flash(editId ? 'News post updated' : 'News post published');
    } catch (err) {
      fail(msg(err, 'Save failed'));
    } finally {
      setBusy(false);
    }
  };

  const togglePin = async (p: NewsPost) => {
    setBusy(true);
    try {
      const res = await apiFetch<{ posts: NewsPost[] }>('/api/admin/news/posts/' + encodeURIComponent(p.id), {
        method: 'PUT',
        body: JSON.stringify({ pinned: !p.pinned }),
      });
      setPosts(res.posts ?? []);
      await refreshSiteData(true);
      flash(p.pinned ? 'Post unpinned' : 'Post pinned to top');
    } catch (err) {
      fail(msg(err, 'Pin update failed'));
    } finally {
      setBusy(false);
    }
  };

  const deletePost = async (id: string) => {
    setBusy(true);
    try {
      const res = await apiFetch<{ posts: NewsPost[] }>('/api/admin/news/posts/' + encodeURIComponent(id), { method: 'DELETE' });
      setPosts(res.posts ?? []);
      if (editId === id) resetForm();
      await refreshSiteData(true);
      flash('News post deleted');
    } catch (err) {
      fail(msg(err, 'Delete failed'));
    } finally {
      setBusy(false);
    }
  };

  const sortedPosts = [...posts].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || (b.createdAt > a.createdAt ? 1 : -1));
  const legacyNews: NewsAnnouncement | null | undefined = siteData.news;

  return (
    <section className="adm-sec">
      <div className="adm-sec-head">
        <h3>News &amp; Patch Notes Publisher</h3>
        <button type="button" className="hm-chip" disabled={busy} onClick={() => void loadPosts()}><RefreshIcon /> Refresh</button>
      </div>

      <form className="adm-form" onSubmit={submitPost}>
        <h4>{editId ? 'Edit Post' : 'New News / Patch Notes Post'}</h4>
        <div className="hm-chips">
          {NEWS_CATS.map(([k, lbl]) => (
            <button key={k} type="button" className={'hm-chip ' + (category === k ? 'on' : '')} onClick={() => setCategory(k)}>{lbl}</button>
          ))}
        </div>
        <label className="auth-field">
          <span>Title</span>
          <input className="pvp-input" type="text" maxLength={100} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Patch 1.4 — Balance & Holo Upgrades" />
        </label>
        <label className="auth-field">
          <span>Body</span>
          <textarea className="pvp-input adm-textarea" rows={4} maxLength={3000} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write patch notes, event details, or announcements…" />
        </label>
        <div className="set-row">
          <span className="set-label">Pin to Top<small>Pinned posts stay above regular posts in News</small></span>
          <button type="button" role="switch" aria-checked={pinned} className={'set-switch' + (pinned ? ' on' : '')} onClick={() => setPinned((v) => !v)}><i /></button>
        </div>
        <div className="adm-btn-row">
          <button type="submit" className="btn" disabled={busy || !title.trim() || !body.trim()}>{editId ? 'Save Changes' : 'Publish Post'}</button>
          {editId && <button type="button" className="btn ghost" onClick={resetForm}>Cancel Edit</button>}
        </div>
      </form>

      <h3 className="adm-subhead">Published Posts ({sortedPosts.length})</h3>
      <div className="adm-list">
        {sortedPosts.map((p) => (
          <div key={p.id} className="adm-row">
            <div className="adm-row-main">
              <div className="adm-bug-meta">
                <span className="adm-tag">{p.category.toUpperCase()}</span>
                {p.pinned && <span className="adm-tag ok">PINNED</span>}
                <small>{new Date(p.createdAt).toLocaleDateString()}</small>
              </div>
              <b>{p.title}</b>
              <p className="adm-news-body">{p.body.slice(0, 140)}{p.body.length > 140 ? '…' : ''}</p>
            </div>
            <div className="adm-row-acts">
              <button type="button" className={'hm-chip' + (p.pinned ? ' on' : '')} disabled={busy} onClick={() => void togglePin(p)}>{p.pinned ? 'Unpin' : 'Pin'}</button>
              <button type="button" className="hm-chip" onClick={() => { setEditId(p.id); setTitle(p.title); setBody(p.body); setCategory(p.category); setPinned(Boolean(p.pinned)); }}><PencilIcon /></button>
              <button type="button" className="hm-chip set-danger" disabled={busy} onClick={() => void deletePost(p.id)}><TrashIcon /></button>
            </div>
          </div>
        ))}
        {sortedPosts.length === 0 && <p className="hm-note">No multi-post news entries yet.</p>}
      </div>

      <h3 className="adm-subhead">Socials &amp; Donate Links</h3>
      <form className="adm-form" onSubmit={onSaveLinks}>
        <label className="auth-field">
          <span>X Profile URL</span>
          <input className="pvp-input" type="url" value={cfg.x_url} onChange={(e) => setCfg({ ...cfg, x_url: e.target.value })} placeholder="https://x.com/NarutoTCGOnline" />
        </label>
        <label className="auth-field">
          <span>Discord Invite URL (optional)</span>
          <input className="pvp-input" type="url" value={cfg.discord_url ?? ''} onChange={(e) => setCfg({ ...cfg, discord_url: e.target.value })} placeholder="https://discord.gg/..." />
        </label>
        <label className="auth-field">
          <span>Donation / Ko-fi URL (optional)</span>
          <input className="pvp-input" type="url" value={cfg.donation_url} onChange={(e) => setCfg({ ...cfg, donation_url: e.target.value })} placeholder="https://ko-fi.com/..." />
        </label>
        <button type="submit" className="btn" disabled={parentBusy}>Save Links</button>
      </form>

      <h3 className="adm-subhead">Legacy Single Pop-up Broadcast</h3>
      {legacyNews ? (
        <div className="adm-news-live">
          <div className="adm-news-live-top">
            <span className="news-tag">{legacyNews.tag || 'NEWS'}</span>
            <small>Live · {new Date(legacyNews.updatedAt).toLocaleString()}</small>
          </div>
          <b>{legacyNews.title}</b>
          <p className="adm-news-body">{legacyNews.body}</p>
          <button type="button" className="hm-chip set-danger" disabled={parentBusy} onClick={() => void onClearBanner()}>Clear Pop-up Broadcast</button>
        </div>
      ) : (
        <form className="adm-form" onSubmit={onPublishBanner}>
          <div className="hm-chips">
            {(['UPDATE', 'PATCH NOTES', 'EVENT', 'MAINTENANCE', 'NEWS'] as const).map((t) => (
              <button key={t} type="button" className={'hm-chip ' + (newsTag === t ? 'on' : '')} onClick={() => setNewsTag(t)}>{t}</button>
            ))}
          </div>
          <input className="pvp-input" type="text" maxLength={100} value={newsTitle} onChange={(e) => setNewsTitle(e.target.value)} placeholder="Quick pop-up broadcast title…" />
          <textarea className="pvp-input adm-textarea" rows={2} maxLength={2000} value={newsBody} onChange={(e) => setNewsBody(e.target.value)} placeholder="Optional one-time pop-up broadcast…" />
          <button type="submit" className="btn ghost" disabled={parentBusy || !newsTitle.trim() || !newsBody.trim()}>Publish Pop-up Broadcast</button>
        </form>
      )}
    </section>
  );
}

// Protected Art section (Card Studio): list, protect, edit handle, swap, and remove Protected Artist Cards via the existing admin endpoints.
type ProtItem = { key: string; id: string; kind: 'override' | 'altart'; name: string; handle: string; info: ProtectedInfo };

const CUSTOM_LEADER_IDS = ['ST01-001-CUSTOM', 'ST02-001-CUSTOM', 'ST03-001-CUSTOM'];
const altArtLabel = (name: string) => /^alt__(.+?)__(.*?)(?:~[a-z0-9]{4})?$/.exec(name)?.[2] || 'Alt Art';

function protectedItems(d: PublicSiteData): ProtItem[] {
  const nameOf = (id: string) => d.cardOverrides[id]?.displayName || getCard(id)?.name.en || (LEADER_ALT_BASE[id] ? (getCard(LEADER_ALT_BASE[id])?.name.en ?? id) + ' (Custom Leader)' : id);
  const list: ProtItem[] = Object.entries(d.cardOverrides)
    .filter(([, o]) => o.artistProtected && o.artUrl && o.tiles)
    .map(([id, o]) => ({ key: 'o:' + id, id, kind: 'override', name: nameOf(id), handle: o.artistHandle ?? '', info: { url: o.artUrl!, tiles: o.tiles!, artistHandle: o.artistHandle } }));
  // Protected registered Alt Arts (card_art assets are the storage behind overrides, so they are skipped).
  for (const a of d.assets) if (a.artistProtected && a.tiles && a.kind === 'holo_mask' && a.name.startsWith('alt__'))
    list.push({ key: 'a:' + a.id, id: a.id, kind: 'altart', name: altArtLabel(a.name), handle: a.artistHandle ?? '', info: { url: a.url, tiles: a.tiles, artistHandle: a.artistHandle } });
  return list;
}
export const protectedArtCount = (d: PublicSiteData) => protectedItems(d).length;

export function ProtectedArtPanel({ flash, fail }: { flash: (m: string) => void; fail: (m: string) => void }) {
  const [data, setData] = useState<PublicSiteData>(getSiteData);
  const [busy, setBusy] = useState(false);
  const items = protectedItems(data);
  useEffect(() => {
    const unsub = subscribeSiteData(setData);
    void refreshSiteData(true);
    return unsub;
  }, []);

  // Protect form
  const [search, setSearch] = useState('');
  const pickable = useMemo(() => {
    const base = [...CARDS, ...UNRELEASED_CARDS].map((c) => ({ id: c.id, name: c.name.en || c.id }));
    return [...CUSTOM_LEADER_IDS.map((id) => ({ id, name: (getCard(LEADER_ALT_BASE[id])?.name.en ?? id) + ' (Custom Leader)' })), ...base];
  }, []);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? pickable.filter((c) => c.id.toLowerCase().includes(q) || c.name.toLowerCase().includes(q)) : pickable;
  }, [pickable, search]);
  const [cardId, setCardId] = useState(CUSTOM_LEADER_IDS[0]);
  const chosen = filtered.some((c) => c.id === cardId) ? cardId : (filtered[0]?.id ?? cardId);
  const [file, setFile] = useState<File | null>(null);
  const [handle, setHandle] = useState('');
  const [stamp, setStamp] = useState(true);

  // Centered pop-ups for row actions
  const [pop, setPop] = useState<{ item: ProtItem; action: 'handle' | 'swap' | 'remove' } | null>(null);
  const [popHandle, setPopHandle] = useState('');
  const [popFile, setPopFile] = useState<File | null>(null);
  const [popStamp, setPopStamp] = useState(true);
  const openPop = (item: ProtItem, action: 'handle' | 'swap' | 'remove') => { setPop({ item, action }); setPopHandle(item.handle); setPopFile(null); setPopStamp(true); };

  const run = async (fn: () => Promise<string>) => {
    setBusy(true);
    try { const m = await fn(); await refreshSiteData(true); setPop(null); flash(m); }
    catch (e) { fail(e instanceof Error ? e.message : 'Request failed'); }
    finally { setBusy(false); }
  };
  const putOverride = (id: string, body: Record<string, unknown>) =>
    apiFetch('/api/admin/card-overrides/' + encodeURIComponent(id), { method: 'PUT', body: JSON.stringify(body) });
  const scrambled = async (f: File, h: string, bake: boolean) => {
    const p = await prepareProtectedArt(f, { artistHandle: h, bakeStamp: bake });
    return { artDataUrl: p.scrambledDataUrl, artistProtected: true, artistHandle: p.artistHandle, tiles: p.tiles };
  };

  const protect = (e: FormEvent) => {
    e.preventDefault();
    if (!file) { fail('Choose an image file to protect'); return; }
    void run(async () => {
      await putOverride(chosen, await scrambled(file, handle, stamp));
      setFile(null);
      return 'Protected ' + chosen;
    });
  };

  const saveHandle = (it: ProtItem) => run(async () => {
    if (it.kind === 'override') await putOverride(it.id, { artistProtected: true, artistHandle: popHandle.trim() });
    else {
      // No asset-update endpoint: re-upload the same scrambled sheet under the same name (server replaces it); the Alt Art gets a new asset id.
      const blob = await (await fetch(it.info.url, { mode: 'cors' })).blob();
      await apiFetch('/api/admin/assets', { method: 'POST', body: JSON.stringify({ kind: 'holo_mask', name: data.assets.find((a) => a.id === it.id)?.name, dataUrl: await blobToDataUrl(blob), artistProtected: true, artistHandle: popHandle.trim(), tiles: it.info.tiles }) });
    }
    return 'Artist handle updated for ' + it.id;
  });

  const swap = (it: ProtItem) => {
    if (!popFile) { fail('Choose a new image file'); return; }
    void run(async () => {
      const body = await scrambled(popFile, popHandle, popStamp);
      if (it.kind === 'override') await putOverride(it.id, body);
      else await apiFetch('/api/admin/assets', { method: 'POST', body: JSON.stringify({ kind: 'holo_mask', name: data.assets.find((a) => a.id === it.id)?.name, dataUrl: body.artDataUrl, artistProtected: true, artistHandle: body.artistHandle, tiles: body.tiles }) });
      return 'Swapped protected art for ' + it.id;
    });
  };

  const remove = (it: ProtItem) => run(async () => {
    if (it.kind === 'altart') await apiFetch('/api/admin/assets/' + encodeURIComponent(it.id), { method: 'DELETE' });
    else {
      // Clear only the protected art so name/errata/crop edits on the card survive.
      try { await putOverride(it.id, { clearArt: true, artistProtected: false }); }
      catch { await apiFetch('/api/admin/card-overrides/' + encodeURIComponent(it.id), { method: 'DELETE' }); }
    }
    return 'Removed protected art for ' + it.id;
  });

  return (
    <section className="adm-sec">
      <h3>Protected Art</h3>
      <p className="hm-note">Artist cards stored privately as screen-only, scrambled 4×4 tile sheets. They never touch GitHub and render only on canvas in-game.</p>

      <h4 className="adm-subhead">Protected Cards ({items.length})</h4>
      {items.length === 0 && <p className="hm-note">No protected cards yet.</p>}
      <div className="adm-pa-list">
        {items.map((it) => (
          <div key={it.key} className="adm-pa-row">
            <div className="adm-pa-thumb"><ProtectedArtCanvas info={it.info} artId={it.id} alt={it.id} /></div>
            <div className="adm-pa-meta">
              <b>{it.id}</b>
              <span>{it.name}{it.kind === 'altart' ? ' · Alt Art' : ''}</span>
              <span className="adm-pa-handle">{it.handle ? 'Art by ' + it.handle : 'No artist credit'}</span>
              <div className="adm-pa-actions">
                <button type="button" className="hm-chip" disabled={busy} onClick={() => openPop(it, 'handle')}>Edit Handle</button>
                <button type="button" className="hm-chip" disabled={busy} onClick={() => openPop(it, 'swap')}>Swap Protected Art</button>
                <button type="button" className="hm-chip set-danger" disabled={busy} onClick={() => openPop(it, 'remove')}>Remove</button>
              </div>
            </div>
          </div>
        ))}
      </div>

      <h4 className="adm-subhead">Protect a Card</h4>
      <form className="adm-form" onSubmit={protect}>
        <input className="pvp-input" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search card or custom leader by ID or name…" />
        <select className="adm-select full" value={chosen} onChange={(e) => setCardId(e.target.value)}>
          {filtered.map((c) => <option key={c.id} value={c.id}>{c.id} — {data.cardOverrides[c.id]?.displayName || c.name}{data.cardOverrides[c.id]?.artistProtected ? ' 🔒' : ''}</option>)}
        </select>
        <label className="hm-chip on adm-file-btn adm-pa-file"><UploadIcon /> {file ? file.name : 'Choose Image'}
          <input type="file" accept="image/*" onChange={(e: ChangeEvent<HTMLInputElement>) => setFile(e.target.files?.[0] ?? null)} />
        </label>
        <label className="auth-field"><span>Artist Handle</span>
          <input className="pvp-input" type="text" maxLength={40} value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="@samotdtcg" />
        </label>
        <label className="adm-check-row"><input type="checkbox" checked={stamp} onChange={(e) => setStamp(e.target.checked)} /> <span>Bake "Digital Only" Stamp</span></label>
        <p className="hm-note">Downscales to ≤420×588 WebP, optionally stamps "DIGITAL ONLY · handle", and scrambles it into a 4×4 sheet before upload.</p>
        <button type="submit" className="adm-btn primary" disabled={busy || !file}>{busy ? 'Saving…' : 'Scramble & Save'}</button>
      </form>

      {pop && createPortal(
        <div className="adm-manage-backdrop" onClick={() => !busy && setPop(null)}>
          <div className="adm-manage" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h4>{pop.action === 'handle' ? 'Edit Artist Handle' : pop.action === 'swap' ? 'Swap Protected Art' : 'Remove Protected Art'}</h4>
            <div className="adm-pa-pop-head">
              <div className="adm-pa-thumb"><ProtectedArtCanvas info={pop.item.info} artId={pop.item.id} alt={pop.item.id} /></div>
              <div><b>{pop.item.id}</b><br /><span className="hm-note">{pop.item.name}</span></div>
            </div>
            {pop.action === 'handle' && (
              <label className="auth-field"><span>Artist Handle</span>
                <input className="pvp-input" type="text" maxLength={40} value={popHandle} onChange={(e) => setPopHandle(e.target.value)} placeholder="@samotdtcg" />
              </label>
            )}
            {pop.action === 'swap' && (
              <>
                <label className="hm-chip on adm-file-btn adm-pa-file"><UploadIcon /> {popFile ? popFile.name : 'Choose New Image'}
                  <input type="file" accept="image/*" onChange={(e: ChangeEvent<HTMLInputElement>) => setPopFile(e.target.files?.[0] ?? null)} />
                </label>
                <label className="auth-field"><span>Artist Handle</span>
                  <input className="pvp-input" type="text" maxLength={40} value={popHandle} onChange={(e) => setPopHandle(e.target.value)} placeholder="@samotdtcg" />
                </label>
                <label className="adm-check-row"><input type="checkbox" checked={popStamp} onChange={(e) => setPopStamp(e.target.checked)} /> <span>Bake "Digital Only" Stamp</span></label>
              </>
            )}
            {pop.action === 'remove' && (
              <p className="hm-note">{pop.item.kind === 'altart'
                ? 'This deletes this registered Alt Art and its protected art. Decks using it fall back to the base card art.'
                : 'This removes the protected art for this card. It falls back to its default art. Other edits (name, crop, errata) are kept.'}</p>
            )}
            {pop.item.kind === 'altart' && pop.action !== 'remove' && <p className="hm-note">Note: saving gives this Alt Art a new asset id, so decks using it fall back to the base art until re-equipped.</p>}
            <div className="adm-btn-row">
              <button type="button" className="adm-btn" disabled={busy} onClick={() => setPop(null)}>Cancel</button>
              {pop.action === 'handle' && <button type="button" className="adm-btn primary" disabled={busy} onClick={() => void saveHandle(pop.item)}>Save Handle</button>}
              {pop.action === 'swap' && <button type="button" className="adm-btn primary" disabled={busy || !popFile} onClick={() => swap(pop.item)}>Scramble & Save</button>}
              {pop.action === 'remove' && <button type="button" className="adm-btn set-danger solid" disabled={busy} onClick={() => void remove(pop.item)}>Remove</button>}
            </div>
          </div>
        </div>,
        document.body,
      )}
    </section>
  );
}
