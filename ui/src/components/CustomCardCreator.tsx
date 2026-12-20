import { useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { apiFetch } from '../lib/auth';
import { getCustomCards, setCustomCards, useCustomCards, type CustomCardItem } from '../lib/art';
import { refreshCustomCards } from '../lib/siteConfig';
import { TrashIcon, UploadIcon } from './Icons';

type Kind = 'chakra' | 'summon';
const W = 750, H = 1050;
/** Transparent art window of each frame overlay (750x1050), measured from the official C-001 / S-001 templates. */
const WIN: Record<Kind, { x: number; y: number; w: number; h: number }> = {
  chakra: { x: 30, y: 26, w: 691, h: 886 },
  summon: { x: 34, y: 31, w: 686, h: 880 },
};
const FRAMES: Record<Kind, string> = {
  chakra: import.meta.env.BASE_URL + 'assets/card-templates/chakra-frame.png',
  summon: import.meta.env.BASE_URL + 'assets/card-templates/summon-frame.png',
};
type Fit = 'fill' | 'fit';
interface View { zoom: number; ox: number; oy: number; fit: Fit }

const frameCache = new Map<string, Promise<HTMLImageElement>>();
const loadImg = (src: string) => {
  let p = frameCache.get(src);
  if (!p) {
    p = new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error('Could not load frame')); i.src = src; });
    frameCache.set(src, p);
  }
  return p;
};

/** Draw artwork (panned/zoomed) inside the art window, then the official frame on top. */
function drawCard(canvas: HTMLCanvasElement, kind: Kind, art: HTMLImageElement | null, view: View, frame: HTMLImageElement | null) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, W, H);
  const win = WIN[kind];
  ctx.save();
  ctx.beginPath();
  ctx.rect(win.x, win.y, win.w, win.h);
  ctx.clip();
  ctx.fillStyle = '#000';
  ctx.fillRect(win.x, win.y, win.w, win.h);
  if (art) {
    const base = (view.fit === 'fill' ? Math.max : Math.min)(win.w / art.naturalWidth, win.h / art.naturalHeight);
    const s = base * view.zoom;
    const dw = art.naturalWidth * s, dh = art.naturalHeight * s;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(art, win.x + (win.w - dw) / 2 + view.ox, win.y + (win.h - dh) / 2 + view.oy, dw, dh);
  }
  ctx.restore();
  if (frame) ctx.drawImage(frame, 0, 0, W, H);
}

export function CustomCardCreator({ onEditMask, flash, fail }: { onEditMask: (id: string) => void; flash: (m: string) => void; fail: (m: string) => void }) {
  const cards = useCustomCards();
  const [kind, setKind] = useState<Kind>('chakra');
  const [name, setName] = useState('');
  const [art, setArt] = useState<HTMLImageElement | null>(null);
  const [frame, setFrame] = useState<HTMLImageElement | null>(null);
  const [view, setView] = useState<View>({ zoom: 1, ox: 0, oy: 0, fit: 'fill' });
  const [busy, setBusy] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinchDist = useRef(0);

  useEffect(() => { let live = true; loadImg(FRAMES[kind]).then((f) => { if (live) setFrame(f); }).catch(() => fail('Could not load the card frame')); return () => { live = false; }; }, [kind, fail]);
  useEffect(() => { if (canvasRef.current) drawCard(canvasRef.current, kind, art, view, frame); }, [kind, art, view, frame]);
  useEffect(() => { void refreshCustomCards(); }, []);

  const onFile = async (file?: File) => {
    if (!file) return;
    try {
      const bmp = await createImageBitmap(file);
      const c = document.createElement('canvas');
      // Keep up to 1500px so the 750x1050 export stays sharp.
      const k = Math.min(1, 1500 / Math.max(bmp.width, bmp.height));
      c.width = Math.max(1, Math.round(bmp.width * k));
      c.height = Math.max(1, Math.round(bmp.height * k));
      c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
      bmp.close();
      const img = await loadImg(c.toDataURL('image/png'));
      setArt(img);
      setView({ zoom: 1, ox: 0, oy: 0, fit: 'fill' });
    } catch { fail('Could not read that image'); }
  };

  // Canvas px per CSS px, so drags move the art 1:1 under the finger.
  const ratio = () => W / (canvasRef.current?.getBoundingClientRect().width || W);
  const onDown = (e: RPointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) { const [a, b] = [...pointers.current.values()]; pinchDist.current = Math.hypot(a.x - b.x, a.y - b.y); }
  };
  const onMove = (e: RPointerEvent<HTMLCanvasElement>) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev || !art) return;
    const cur = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, cur);
    if (pointers.current.size === 1) {
      const r = ratio();
      setView((v) => ({ ...v, ox: v.ox + (cur.x - prev.x) * r, oy: v.oy + (cur.y - prev.y) * r }));
    } else if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchDist.current > 0) { const f = d / pinchDist.current; setView((v) => ({ ...v, zoom: Math.min(2.5, Math.max(0.5, v.zoom * f)) })); }
      pinchDist.current = d;
    }
  };
  const onUp = (e: RPointerEvent<HTMLCanvasElement>) => { pointers.current.delete(e.pointerId); pinchDist.current = 0; };

  const render = useCallback(async (): Promise<HTMLCanvasElement> => {
    const f = frame ?? (await loadImg(FRAMES[kind]));
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    drawCard(c, kind, art, view, f);
    return c;
  }, [frame, kind, art, view]);

  const publish = async () => {
    if (!art) { fail('Upload artwork first'); return; }
    const label = name.trim();
    if (!label) { fail('Give the card a name'); return; }
    setBusy(true);
    try {
      const c = await render();
      let imageData = c.toDataURL('image/webp', 0.9);
      if (!imageData.startsWith('data:image/webp')) imageData = c.toDataURL('image/png');
      if (imageData.length > 1_250_000) imageData = c.toDataURL('image/webp', 0.78);
      const res = await apiFetch<{ card: CustomCardItem }>('/api/admin/custom-cards', { method: 'POST', body: JSON.stringify({ cardType: kind, name: label, imageData }) });
      setCustomCards([res.card, ...getCustomCards().filter((x) => x.id !== res.card.id)]);
      flash('Published "' + label + '" live to the site');
      setName('');
    } catch (e) { fail(e instanceof Error ? e.message : 'Publish failed'); }
    finally { setBusy(false); }
  };

  const download = async () => {
    const c = await render();
    const a = document.createElement('a');
    a.href = c.toDataURL('image/png');
    a.download = (name.trim() || (kind === 'chakra' ? 'chakra-card' : 'summon-card')).replace(/[^\w-]+/g, '_') + '.png';
    a.click();
  };

  const remove = async (c: CustomCardItem) => {
    if (!window.confirm('Delete "' + c.name + '" from the live site?')) return;
    try {
      await apiFetch('/api/admin/custom-cards/' + encodeURIComponent(c.id), { method: 'DELETE' });
      setCustomCards(getCustomCards().filter((x) => x.id !== c.id));
      flash('Deleted "' + c.name + '"');
    } catch (e) { fail(e instanceof Error ? e.message : 'Delete failed'); }
  };

  return (
    <section className="adm-sec ccc">
      <div className="adm-sec-head"><h3>Custom Chakra &amp; Summon Cards</h3></div>
      <p className="hm-note">Upload artwork, position it behind the official frame, then publish. Published cards appear in Deck Cosmetics (Chakra / Summon), the Card Gallery, and Holo Masks.</p>
      <div className="set-seg" role="radiogroup" aria-label="Card type">
        {(['chakra', 'summon'] as const).map((k) => (
          <button key={k} type="button" role="radio" aria-checked={kind === k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>
            {k === 'chakra' ? 'Chakra Card (C-001)' : 'Summon Card (S-001)'}
          </button>
        ))}
      </div>
      <input className="pvp-input" type="text" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === 'chakra' ? 'Card name (e.g. Sage Mode Chakra)' : 'Card name (e.g. Gamabunta Summon)'} />

      <div className="ccc-stage">
        <canvas
          ref={canvasRef} width={W} height={H} className="ccc-canvas" aria-label="Card preview"
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
        />
        <div className="ccc-controls">
          <label className="hm-chip on adm-file-btn"><UploadIcon /> {art ? 'Replace Artwork' : 'Upload Artwork'}
            <input type="file" accept="image/*" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
          <p className="hm-note">Drag on the card to move the art; pinch or use the slider to zoom.</p>
          <label className="ccc-zoom">Zoom <b>{Math.round(view.zoom * 100)}%</b>
            <input type="range" min={50} max={250} step={1} value={Math.round(view.zoom * 100)} disabled={!art} onChange={(e) => setView((v) => ({ ...v, zoom: Number(e.target.value) / 100 }))} />
          </label>
          <div className="adm-btn-row">
            <button type="button" className="hm-chip" disabled={!art} onClick={() => setView({ zoom: 1, ox: 0, oy: 0, fit: 'fill' })}>Fill</button>
            <button type="button" className="hm-chip" disabled={!art} onClick={() => setView({ zoom: 1, ox: 0, oy: 0, fit: 'fit' })}>Fit</button>
            <button type="button" className="hm-chip" disabled={!art} onClick={() => setView((v) => ({ ...v, ox: 0, oy: 0 }))}>Center</button>
          </div>
          <button type="button" className="btn" disabled={busy || !art} onClick={() => void publish()}>{busy ? 'Publishing…' : 'Publish Live to Site'}</button>
          <button type="button" className="btn ghost" disabled={busy} onClick={() => void download()}>Download PNG</button>
        </div>
      </div>

      <h3 className="adm-subhead">Published Custom Cards ({cards.length})</h3>
      <div className="adm-asset-grid">
        {cards.map((c) => (
          <div key={c.id} className="adm-asset-card">
            <img src={c.imageUrl} alt={c.name} loading="lazy" />
            <div className="adm-asset-info"><b>{c.name}</b><small>{c.cardType === 'chakra' ? 'CHAKRA' : 'SUMMON'}</small></div>
            <div className="adm-btn-row">
              <button type="button" className="hm-chip" onClick={() => onEditMask(c.id)}>Edit Holo Mask</button>
              <button type="button" className="hm-chip danger" aria-label={'Delete ' + c.name} onClick={() => void remove(c)}><TrashIcon /></button>
            </div>
          </div>
        ))}
        {cards.length === 0 && <p className="hm-note">No custom cards published yet.</p>}
      </div>
    </section>
  );
}
