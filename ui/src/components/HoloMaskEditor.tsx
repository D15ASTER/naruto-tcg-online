import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { CARDS, getCard, type CardData } from '../../../data/cards';
import { apiFetch } from '../lib/auth';
import { artOf, summonArt, CARD_SKIN_OPTIONS, getCustomAssets, getHoloMaskUrl, getSavedHoloMaskIds } from '../lib/art';
import { refreshSiteData } from '../lib/siteConfig';
import { NarutoHoloCard } from './NarutoHoloCard';

const W = 354, H = 516; // 59:86 card ratio, crisp but fast on iPhone
type Tool = 'cut' | 'restore' | 'wand';
interface Entry { artId: string; card: CardData; label: string; tag: string }

/** Every card plus every Alt Art / Manga Alt Art variant, deduped by displayed art id. */
function buildEntries(): Entry[] {
  const out = new Map<string, Entry>();
  for (const c of CARDS) if (!out.has(c.id)) out.set(c.id, { artId: c.id, card: c, label: c.name.en || c.id, tag: '' });
  for (const [base, alts] of Object.entries(CARD_SKIN_OPTIONS)) for (const v of alts) {
    const card = getCard(v) ?? getCard(base);
    if (card) out.set(v, { artId: v, card, label: card.name.en || base, tag: 'Alt Art' });
  }
  return [...out.values()];
}

const loadImage = async (src: string): Promise<HTMLImageElement> => {
  // Fetch as a blob first so cross-origin API-hosted masks never taint the canvas.
  let url = src;
  try { const res = await fetch(src, { mode: 'cors' }); if (res.ok) url = URL.createObjectURL(await res.blob()); } catch { /* fall back to direct load */ }
  return new Promise((ok, bad) => { const img = new Image(); img.onload = () => ok(img); img.onerror = () => bad(new Error('Could not load image')); img.src = url; });
};

export function HoloMaskEditor() {
  const entries = useMemo(buildEntries, []);
  const [, bump] = useState(0);
  const [query, setQuery] = useState('');
  const [onlyMasked, setOnlyMasked] = useState(false);
  const [sel, setSel] = useState<Entry | null>(null);
  const [tool, setTool] = useState<Tool>('cut');
  const [wandRestores, setWandRestores] = useState(false);
  const [brush, setBrush] = useState(24);
  const [tol, setTol] = useState(32);
  const [tint, setTint] = useState(true);
  const [preview, setPreview] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [undoCount, setUndoCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  const viewRef = useRef<HTMLCanvasElement>(null);
  const artRef = useRef<HTMLCanvasElement | null>(null);
  const maskRef = useRef<HTMLCanvasElement | null>(null);
  const undoRef = useRef<ImageData[]>([]);
  const stroke = useRef<{ x: number; y: number } | null>(null);

  const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };

  const render = useCallback(() => {
    const view = viewRef.current, art = artRef.current, mask = maskRef.current;
    if (!view || !art || !mask) return;
    const ctx = view.getContext('2d')!;
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(art, 0, 0);
    if (!tint) return;
    // Red tint where the mask is cut out (alpha 0).
    const m = mask.getContext('2d')!.getImageData(0, 0, W, H).data;
    const t = ctx.getImageData(0, 0, W, H);
    const d = t.data;
    for (let i = 3; i < d.length; i += 4) if (m[i] < 128) {
      d[i - 3] = d[i - 3] * 0.45 + 255 * 0.55; d[i - 2] = d[i - 2] * 0.45 + 30 * 0.55; d[i - 1] = d[i - 1] * 0.45 + 30 * 0.55;
    }
    ctx.putImageData(t, 0, 0);
  }, [tint]);

  const exportMask = useCallback((): string | null => {
    const mask = maskRef.current;
    if (!mask) return null;
    const out = mk();
    const octx = out.getContext('2d')!;
    const img = mask.getContext('2d')!.getImageData(0, 0, W, H);
    for (let i = 0; i < img.data.length; i += 4) { img.data[i] = 255; img.data[i + 1] = 255; img.data[i + 2] = 255; img.data[i + 3] = img.data[i + 3] < 128 ? 0 : 255; }
    octx.putImageData(img, 0, 0);
    const webp = out.toDataURL('image/webp', 0.95);
    return webp.startsWith('data:image/webp') ? webp : out.toDataURL('image/png');
  }, []);

  const snapshot = () => {
    const mask = maskRef.current!;
    undoRef.current.push(mask.getContext('2d')!.getImageData(0, 0, W, H));
    if (undoRef.current.length > 15) undoRef.current.shift();
    setUndoCount(undoRef.current.length);
  };

  // Load selected card art + existing mask.
  useEffect(() => {
    if (!sel) return;
    let alive = true;
    setLoading(true); setMsg(null); setPreview(false);
    undoRef.current = []; setUndoCount(0);
    (async () => {
      const art = mk(), mask = mk();
      const actx = art.getContext('2d')!, mctx = mask.getContext('2d')!;
      actx.fillStyle = '#111'; actx.fillRect(0, 0, W, H);
      try {
        const src = artOf(sel.artId) ?? summonArt(sel.artId);
        if (src) actx.drawImage(await loadImage(src), 0, 0, W, H);
      } catch { /* keep placeholder */ }
      mctx.fillStyle = '#fff'; mctx.fillRect(0, 0, W, H);
      const existing = getHoloMaskUrl(sel.artId);
      if (existing) {
        try {
          const mi = await loadImage(existing);
          mctx.clearRect(0, 0, W, H);
          mctx.drawImage(mi, 0, 0, W, H);
          // Normalize to binary alpha, white RGB.
          const d = mctx.getImageData(0, 0, W, H);
          for (let i = 0; i < d.data.length; i += 4) { d.data[i] = 255; d.data[i + 1] = 255; d.data[i + 2] = 255; d.data[i + 3] = d.data[i + 3] < 128 ? 0 : 255; }
          mctx.putImageData(d, 0, 0);
        } catch { mctx.fillStyle = '#fff'; mctx.fillRect(0, 0, W, H); }
      }
      if (!alive) return;
      artRef.current = art; maskRef.current = mask;
      setLoading(false);
      render();
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel]);

  useEffect(() => { render(); }, [render, loading, preview]);
  useEffect(() => { if (preview) setPreviewUrl(exportMask()); }, [preview, exportMask]);

  const toXY = (e: RPointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  };

  const paintTo = (p: { x: number; y: number }) => {
    const ctx = maskRef.current!.getContext('2d')!;
    const from = stroke.current ?? p;
    ctx.save();
    ctx.globalCompositeOperation = tool === 'cut' ? 'destination-out' : 'source-over';
    ctx.strokeStyle = '#fff'; ctx.fillStyle = '#fff';
    ctx.lineWidth = brush; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(p.x, p.y); ctx.stroke();
    ctx.beginPath(); ctx.arc(p.x, p.y, brush / 2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    stroke.current = p;
  };

  const wand = (p: { x: number; y: number }) => {
    const art = artRef.current!.getContext('2d')!.getImageData(0, 0, W, H).data;
    const mctx = maskRef.current!.getContext('2d')!;
    const mimg = mctx.getImageData(0, 0, W, H);
    const m = mimg.data;
    const sx = Math.max(0, Math.min(W - 1, Math.floor(p.x))), sy = Math.max(0, Math.min(H - 1, Math.floor(p.y)));
    const s = (sy * W + sx) * 4;
    const r0 = art[s], g0 = art[s + 1], b0 = art[s + 2];
    const limit = tol * 4.41; // tol 10..90 -> distance ~44..397
    const seen = new Uint8Array(W * H);
    const stack = [sy * W + sx];
    seen[sy * W + sx] = 1;
    const alpha = wandRestores ? 255 : 0;
    while (stack.length) {
      const idx = stack.pop()!;
      const i = idx * 4;
      const dr = art[i] - r0, dg = art[i + 1] - g0, db = art[i + 2] - b0;
      if (Math.sqrt(dr * dr + dg * dg + db * db) > limit) continue;
      m[i] = 255; m[i + 1] = 255; m[i + 2] = 255; m[i + 3] = alpha;
      const x = idx % W, y = (idx - x) / W;
      if (x > 0 && !seen[idx - 1]) { seen[idx - 1] = 1; stack.push(idx - 1); }
      if (x < W - 1 && !seen[idx + 1]) { seen[idx + 1] = 1; stack.push(idx + 1); }
      if (y > 0 && !seen[idx - W]) { seen[idx - W] = 1; stack.push(idx - W); }
      if (y < H - 1 && !seen[idx + W]) { seen[idx + W] = 1; stack.push(idx + W); }
    }
    mctx.putImageData(mimg, 0, 0);
  };

  const ready = !!sel && !loading && !!maskRef.current;
  const onDown = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (!ready) return;
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* unsupported */ }
    snapshot();
    const p = toXY(e);
    stroke.current = null;
    if (tool === 'wand') wand(p); else paintTo(p);
    render();
  };
  const onMove = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (!ready || tool === 'wand' || !e.currentTarget.hasPointerCapture?.(e.pointerId)) return;
    paintTo(toXY(e));
    render();
  };
  const onUp = () => { stroke.current = null; };

  const undo = () => {
    const snap = undoRef.current.pop();
    if (!snap || !maskRef.current) return;
    maskRef.current.getContext('2d')!.putImageData(snap, 0, 0);
    setUndoCount(undoRef.current.length); render();
  };
  const invert = () => {
    if (!ready) return;
    snapshot();
    const ctx = maskRef.current!.getContext('2d')!;
    const d = ctx.getImageData(0, 0, W, H);
    for (let i = 0; i < d.data.length; i += 4) { d.data[i] = 255; d.data[i + 1] = 255; d.data[i + 2] = 255; d.data[i + 3] = d.data[i + 3] < 128 ? 255 : 0; }
    ctx.putImageData(d, 0, 0); render();
  };
  const reset = () => {
    if (!ready) return;
    snapshot();
    const ctx = maskRef.current!.getContext('2d')!;
    ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    render();
  };

  const save = async () => {
    if (!sel || !ready) return;
    const dataUrl = exportMask();
    if (!dataUrl) return;
    setBusy(true); setMsg(null);
    try {
      await apiFetch('/api/admin/assets', { method: 'POST', body: JSON.stringify({ kind: 'holo_mask', name: sel.artId, dataUrl }) });
      await refreshSiteData(true);
      bump((n) => n + 1);
      setMsg({ ok: true, text: 'Mask saved for ' + sel.artId + '. The live site now uses it.' });
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'Save failed' }); }
    finally { setBusy(false); }
  };
  const remove = async () => {
    if (!sel) return;
    const ids = getSavedHoloMaskIds(sel.artId);
    if (!ids.length) { setMsg({ ok: false, text: 'No admin-saved mask for ' + sel.artId + '.' }); return; }
    setBusy(true); setMsg(null);
    try {
      for (const id of ids) await apiFetch('/api/admin/assets/' + encodeURIComponent(id), { method: 'DELETE' });
      await refreshSiteData(true);
      bump((n) => n + 1);
      setMsg({ ok: true, text: 'Saved mask removed for ' + sel.artId + '.' });
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'Remove failed' }); }
    finally { setBusy(false); }
  };

  const savedMasks = new Set(getCustomAssets('holo_mask').map((a) => a.name));
  const q = query.trim().toLowerCase();
  const list = entries.filter((e) => (!q || e.artId.toLowerCase().includes(q) || e.label.toLowerCase().includes(q)) && (!onlyMasked || !!getHoloMaskUrl(e.artId)));

  if (!sel) return (
    <section className="adm-sec hme">
      <div className="adm-sec-head"><h3>Holo Masks</h3></div>
      <p className="hm-note">Pick a card, cut out the parts that should not shine, then save. Saved masks apply to that art across the whole site.</p>
      <div className="adm-search-row">
        <input className="pvp-input" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search card name or ID…" />
        <button type="button" className={'hm-chip' + (onlyMasked ? ' on' : '')} aria-pressed={onlyMasked} onClick={() => setOnlyMasked((v) => !v)}>Masked</button>
      </div>
      <div className="hme-grid">
        {list.map((e) => (
          <button type="button" key={e.artId} className="hme-pick" onClick={() => setSel(e)}>
            <img src={artOf(e.artId) ?? summonArt(e.artId)} alt="" loading="lazy" />
            <b>{e.label}</b>
            <small>{e.artId}{e.tag ? ' · ' + e.tag : ''}</small>
            {getHoloMaskUrl(e.artId) && <span className="hme-badge">{savedMasks.has(e.artId) ? 'Masked' : 'Masked · default'}</span>}
          </button>
        ))}
        {list.length === 0 && <p className="hm-note">No cards match.</p>}
      </div>
    </section>
  );

  return (
    <section className="adm-sec hme">
      <div className="adm-sec-head">
        <button type="button" className="hm-chip" onClick={() => setSel(null)}>‹ Cards</button>
        <h3>{sel.label} <small>{sel.artId}</small></h3>
        <button type="button" className={'hm-chip' + (preview ? ' on' : '')} aria-pressed={preview} onClick={() => setPreview((v) => !v)}>{preview ? 'Edit' : 'Live Holo Preview'}</button>
      </div>

      <div className="hme-stage">
        {preview
          ? <div className="hme-preview"><NarutoHoloCard active card={sel.card} artId={sel.artId} maskOverrideUrl={previewUrl}><img src={artOf(sel.artId) ?? summonArt(sel.artId)} alt="" /></NarutoHoloCard></div>
          : <canvas ref={viewRef} width={W} height={H} className="hme-canvas" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} />}
      </div>
      {loading && <p className="hm-note">Loading card…</p>}

      {!preview && <>
        <div className="hme-tools" role="group" aria-label="Mask tools">
          <button type="button" className={'hm-chip' + (tool === 'cut' ? ' on' : '')} onClick={() => setTool('cut')}>Cut Out</button>
          <button type="button" className={'hm-chip' + (tool === 'restore' ? ' on' : '')} onClick={() => setTool('restore')}>Restore</button>
          <button type="button" className={'hm-chip' + (tool === 'wand' ? ' on' : '')} onClick={() => setTool('wand')}>Magic Wand</button>
          {tool === 'wand' && <button type="button" className={'hm-chip' + (wandRestores ? ' on' : '')} onClick={() => setWandRestores((v) => !v)}>{wandRestores ? 'Wand: Restore' : 'Wand: Cut Out'}</button>}
        </div>
        <label className="hme-slider"><span>Brush Size <b>{brush}px</b></span><input type="range" min={6} max={64} value={brush} onChange={(e) => setBrush(+e.target.value)} /></label>
        {tool === 'wand' && <label className="hme-slider"><span>Tolerance <b>{tol}</b></span><input type="range" min={10} max={90} value={tol} onChange={(e) => setTol(+e.target.value)} /></label>}
        <div className="hme-tools">
          <button type="button" className="hm-chip" disabled={!undoCount} onClick={undo}>Undo ({undoCount})</button>
          <button type="button" className="hm-chip" onClick={invert}>Invert Mask</button>
          <button type="button" className="hm-chip" onClick={reset}>Reset (All Holo)</button>
          <button type="button" className={'hm-chip' + (tint ? ' on' : '')} aria-pressed={tint} onClick={() => setTint((v) => !v)}>Show Cutout Tint</button>
        </div>
      </>}
      {preview && <p className="hm-note">Drag your finger across the card to tilt it and check the holo. This is the unsaved mask.</p>}

      <div className="hme-tools">
        <button type="button" className="btn" disabled={busy || !ready} onClick={() => void save()}>Save Mask</button>
        <button type="button" className="hm-chip danger" disabled={busy || !savedMasks.has(sel.artId)} onClick={() => void remove()}>Remove Mask</button>
      </div>
      {msg && <p className={msg.ok ? 'adm-ok adm-msg' : 'pvp-err adm-msg'} role="status">{msg.text}</p>}
    </section>
  );
}
