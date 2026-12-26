import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { ArtImg } from './ProtectedArtCanvas';
import { createPortal } from 'react-dom';
import { CARDS, getCard, getCardForRuleset, JUMP_FESTA_27_SCAN_IDS, type CardData } from '../../../data/cards';
import { apiFetch } from '../lib/auth';
import { artOf, summonArt, CARD_SKIN_OPTIONS, getCustomAssets, getHoloMaskUrl, getSavedHoloMaskIds, getHoloEmbossUrl, getSavedHoloEmbossIds, getEmbossExtra, getEmbossExtraIds, embossExtraName, getSavedFrameFoil, frameFoilName, getMaskTemplates, maskTemplateName, getHoloGlossOverride, hasRainbowRare, getRainbowRareIds, hasCosmosHolo, getCosmosHoloIds, RAINBOW_MARKER_PNG, getBaseFinish, BASE_FINISH_STORED, type BaseFinish, useCustomCards, UNRELEASED_CARDS, SUMMON_ALTS, getCustomCovers, assetDisplayName, devAssetName, layerAssetIds, devGlossName, devFinishName, devGlossIds, devFinishIds, hasDevDraft, readSaveForDev, writeSaveForDev } from '../lib/art';
import { refreshSiteData, type CardStudioPreset } from '../lib/siteConfig';
import { NarutoHoloCard, type HoloRarity } from './NarutoHoloCard';
import { EMBOSS_STYLES, generateEmbossPlate, randomEmbossOptions, encodeEmbossOpts, decodeEmbossOpts, type EmbossOptions, type EmbossStyle, type EmbossZone } from '../lib/embossGenerator';

const W = 360, H = 503; // 63:88 card ratio matching actual Naruto TCG art 1:1

/** Fast separable 2-pass box blur on an alpha channel for smooth iOS-safe mask feathering. */
function featherAlpha(src: Uint8ClampedArray, w: number, h: number, r: number): Uint8ClampedArray {
  const rad = Math.max(0, Math.round(r));
  if (!rad) return src;
  const n = w * h;
  let a = new Float32Array(n);
  let b = new Float32Array(n);
  for (let i = 0; i < n; i++) a[i] = src[i];
  const div = rad * 2 + 1;
  for (let pass = 0; pass < 2; pass++) {
    // Horizontal
    for (let y = 0; y < h; y++) {
      const row = y * w;
      let sum = 0;
      for (let k = -rad; k <= rad; k++) sum += a[row + Math.max(0, Math.min(w - 1, k))];
      for (let x = 0; x < w; x++) {
        b[row + x] = sum / div;
        sum += a[row + Math.min(w - 1, x + rad + 1)] - a[row + Math.max(0, x - rad)];
      }
    }
    // Vertical
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let k = -rad; k <= rad; k++) sum += b[Math.max(0, Math.min(h - 1, k)) * w + x];
      for (let y = 0; y < h; y++) {
        a[y * w + x] = sum / div;
        sum += b[Math.min(h - 1, y + rad + 1) * w + x] - b[Math.max(0, y - rad) * w + x];
      }
    }
  }
  const out = new Uint8ClampedArray(n);
  for (let i = 0; i < n; i++) out[i] = Math.max(0, Math.min(255, Math.round(a[i])));
  return out;
}
const STYLE_CLIP_KEY = 'ntcgo_emboss_style_clip_v1';
interface StyleClip { opts: EmbossOptions | null; flip: boolean; plate: string | null; label: string }
function readStyleClip(): StyleClip | null {
  try { return JSON.parse(sessionStorage.getItem(STYLE_CLIP_KEY) || 'null') as StyleClip | null; } catch { return null; }
}
const eraseIsEmpty = (c: HTMLCanvasElement) => !c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 === 3 && v > 0);
/** Horizontally mirror a baked plate (uploaded / legacy plates without saved generator settings). */
async function mirrorPlate(url: string): Promise<string> {
  const img = await loadImage(url);
  const c = document.createElement('canvas'); c.width = 630; c.height = 880;
  const ctx = c.getContext('2d')!;
  ctx.translate(630, 0); ctx.scale(-1, 1); ctx.drawImage(img, 0, 0, 630, 880);
  return c.toDataURL('image/png');
}

type Gloss = HoloRarity | 'gold-holo' | 'rainbow-rare' | 'cosmos-holo' | 'auto';
const GLOSS_OPTIONS: Array<[Gloss, string]> = [['auto', 'Auto (Default)'], ['common', 'None (Base Only)'], ['rare', 'Rare Holo'], ['super-rare', 'Super Rare Holo'], ['secret-rare', 'Secret Rare Holo'], ['gold-holo', 'Gold Holo'], ['rainbow-rare', 'Rainbow Rare'], ['cosmos-holo', 'Cosmos Holo']];
const savedGloss = (artId: string): Gloss => { const v = getHoloGlossOverride(artId); return v && ['common', 'rare', 'super-rare', 'secret-rare', 'gold-holo'].includes(v) ? (v as Gloss) : hasCosmosHolo(artId) ? 'cosmos-holo' : hasRainbowRare(artId) ? 'rainbow-rare' : 'auto'; };
const BASE_FINISH_OPTIONS: Array<[BaseFinish, string]> = [['matte', 'Matte'], ['satin', 'Satin'], ['gloss', 'Gloss'], ['none', 'None (Flat Raw Art)']];
type Tool = 'cut' | 'restore' | 'wand' | 'pan' | 'anchor';
type LoopKey = 'out' | 'in';
interface Loop { pts: Pt[]; closed: boolean }
type Pt = { x: number; y: number; id?: number };
interface Entry { artId: string; card: CardData; label: string; tag: string }

/** Every card plus every Alt Art / Manga Alt Art variant, deduped by displayed art id. */
function buildEntries(): Entry[] {
  const out = new Map<string, Entry>();
  for (const c of UNRELEASED_CARDS) if (!out.has(c.id)) out.set(c.id, { artId: c.id, card: c, label: c.name.en || c.id, tag: 'Unreleased' });
  for (const c of CARDS) if (!out.has(c.id)) out.set(c.id, { artId: c.id, card: c, label: c.name.en || c.id, tag: '' });
  for (const [base, alts] of Object.entries(CARD_SKIN_OPTIONS)) for (const v of alts) {
    const card = getCard(v) ?? getCard(base);
    if (card) out.set(v, { artId: v, card, label: card.name.en || base, tag: 'Alt Art' });
  }
  for (const id of JUMP_FESTA_27_SCAN_IDS) {
    const card = getCardForRuleset(id, 'jumpfesta27');
    const artId = id + '-JF27';
    if (card) out.set(artId, { artId, card, label: card.name.en || id, tag: "Jump Festa '27" });
  }
  return [...out.values()];
}

const loadImage = async (src: string): Promise<HTMLImageElement> => {
  // Fetch as a blob first so cross-origin API-hosted masks never taint the canvas.
  let url = src;
  try { const res = await fetch(src, { mode: 'cors' }); if (res.ok) url = URL.createObjectURL(await res.blob()); } catch { /* fall back to direct load */ }
  return new Promise((ok, bad) => { const img = new Image(); img.onload = () => ok(img); img.onerror = () => bad(new Error('Could not load image')); img.src = url; });
};

export type HoloEditorMode = 'mask' | 'holo' | 'emboss' | 'border';
const BORDER_COLORS: Array<[string, string]> = [['Blue', '#2aa8ff'], ['Red', '#e53935'], ['Green', '#2ecc71'], ['Yellow', '#f5c400'], ['Purple', '#9b59b6'], ['Orange', '#e86a0c'], ['Gold', '#f2b705'], ['Silver', '#d4dce6']];
const RECENT_KEY = 'ntcgo_card_studio_recent_v1';
function readRecent(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(RECENT_KEY) || '{}') as Record<string, number>; } catch { return {}; }
}
function touchRecent(artId: string): void {
  try { const m = readRecent(); m[artId] = Date.now(); localStorage.setItem(RECENT_KEY, JSON.stringify(m)); } catch { /* ignore */ }
}
/** One editor, three focused Admin Portal tabs: Masking, Holo Effects, Embossing. */
export function HoloMaskEditor({ initialArtId, mode = 'mask', onSwitchMode }: { initialArtId?: string; mode?: HoloEditorMode; onSwitchMode?: (next: HoloEditorMode, artId?: string) => void } = {}) {
  const customCards = useCustomCards();
  const entries = useMemo(() => [...buildEntries(), ...customCards.map((cc): Entry => {
    const card = { ...getCard(cc.cardType === 'summon' ? 'S-001' : 'C-001')!, id: cc.id };
    return { artId: cc.id, card, label: cc.name, tag: cc.cardType === 'summon' ? 'Custom Summon' : 'Custom Chakra' };
  })], [customCards]);
  const coverEntries = (() => {
    const base = getCard('S-001')!;
    return [...new Set([...SUMMON_ALTS, ...getCustomAssets('summon').map((a) => a.id), ...getCustomCovers().map((a) => a.id)])]
      .map((id): Entry => ({ artId: id, card: { ...base, id }, label: assetDisplayName(id), tag: 'Deck Cover' }));
  })();
  const initialDone = useRef(false);
  const [, bump] = useState(0);
  const [query, setQuery] = useState('');
  const [saveForDev, setSaveForDevState] = useState(readSaveForDev);
  const setSaveForDev = (v: boolean) => { setSaveForDevState(v); writeSaveForDev(v); };
  const nm = (name: string) => (saveForDev ? devAssetName(name) : name);
  const delIds = async (ids: string[]) => { for (const id of ids) await apiFetch('/api/admin/assets/' + encodeURIComponent(id), { method: 'DELETE' }); };
  const [onlyMasked, setOnlyMasked] = useState(false);
  const [sel, setSel] = useState<Entry | null>(null);
  useEffect(() => {
    if (initialDone.current || !initialArtId) return;
    const e = entries.find((x) => x.artId === initialArtId);
    if (e) { initialDone.current = true; setSel(e); }
    const c = coverEntries.find((x) => x.artId === initialArtId);
    if (c) { initialDone.current = true; setSel(c); }
  }, [initialArtId, entries]);
  const [tool, setTool] = useState<Tool>('cut');
  const [embossOpts, setEmbossOpts] = useState<EmbossOptions>({ style: 'mew-dual', density: 5, angle: 35, warp: 4, seed: 42, zone: 'holo' });
  const [embossUrl, setEmbossUrl] = useState<string | null>(null);
  const [embossDirty, setEmbossDirty] = useState(false);
  const [customPlace, setCustomPlace] = useState(false);
  const [placePin, setPlacePin] = useState<{ x: number; y: number } | null>(null);
  const placeDragRef = useRef(false);
  const [openSec, setOpenSec] = useState<{ recent: boolean; completed: boolean; todo: boolean; jf27: boolean; covers: boolean }>({ recent: true, completed: true, todo: true, jf27: true, covers: true });
  const toggleSec = (k: 'recent' | 'completed' | 'todo' | 'jf27' | 'covers') => setOpenSec((s) => ({ ...s, [k]: !s[k] }));
  const embossFileRef = useRef<HTMLInputElement>(null);
  // Emboss Studio extras: Flip Direction, eraser mask (painted areas lose emboss), Copy/Paste Style.
  const [embossFlip, setEmbossFlip] = useState(false);
  const embossGenRef = useRef(true); // false = uploaded / legacy plate without known generator settings
  const eraseRef = useRef<HTMLCanvasElement | null>(null);
  const [eraseOn, setEraseOn] = useState(false);
  const [eraseUrl, setEraseUrl] = useState<string | null>(null);
  const [eraseDirty, setEraseDirty] = useState(false);
  const [styleClip, setStyleClip] = useState<StyleClip | null>(readStyleClip);
  const [wandRestores, setWandRestores] = useState(false);
  const [brush, setBrush] = useState(24);
  const [brushOffset, setBrushOffset] = useState(32); // screen px the brush sits above the finger
  const [cur, setCur] = useState<{ x: number; y: number; fx: number; fy: number; d: number; touch: boolean } | null>(null);
  const [tol, setTol] = useState(mode === 'border' ? 14 : 32);
  const [feather, setFeather] = useState(0);
  const [tint, setTint] = useState(true);
  const [preview, setPreview] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [undoCount, setUndoCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // Success notices (e.g. "Saved") fade out on their own; errors stay until tapped.
  useEffect(() => {
    if (!msg?.ok || /Loading|Detecting/.test(msg.text)) return;
    const id = window.setTimeout(() => setMsg((m) => (m === msg ? null : m)), 1200);
    return () => window.clearTimeout(id);
  }, [msg]);
  const [loading, setLoading] = useState(false);
  const [gloss, setGloss] = useState<Gloss>('auto');
  const [baseFinish, setBaseFinish] = useState<BaseFinish>('matte');
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [presets, setPresets] = useState<CardStudioPreset[]>([]);
  const [presetName, setPresetName] = useState('');
  const [presetBusy, setPresetBusy] = useState(false);
  const [view, setView] = useState({ s: 1, x: 0, y: 0 });
  const isBorder = mode === 'border';
  const [borderColor, setBorderColor] = useState('#2aa8ff');
  const [borderDarkText, setBorderDarkText] = useState(false); // Border Foil text mode: false = White Text (screen), true = Black Text (multiply)
  const [borderPreviewUrl, setBorderPreviewUrl] = useState<string | null>(null);
  const [copyFrom, setCopyFrom] = useState('');
  const [tplSel, setTplSel] = useState('');
  const [tplModal, setTplModal] = useState(false);
  const [tplName, setTplName] = useState('');
  const [loops, setLoopsState] = useState<Record<LoopKey, Loop>>({ out: { pts: [], closed: false }, in: { pts: [], closed: false } });
  const [loopKey, setLoopKeyState] = useState<LoopKey>('out');
  const [activeAnchor, setActiveAnchor] = useState(-1);
  const loopsRef = useRef(loops);
  const loopKeyRef = useRef<LoopKey>('out');
  const aDrag = useRef<{ id: number; idx: number; addedId?: number; loopKey: LoopKey } | null>(null);
  const nextPtId = useRef(1);
  const placedOrderRef = useRef<Record<LoopKey, number[]>>({ out: [], in: [] });
  const [anchorOffset, setAnchorOffset] = useState(44); // screen px the anchor sits above the finger (touch only), like the brush offset
  const [loupe, setLoupe] = useState<{ idx: number; key: LoopKey } | null>(null);
  const loupeRef = useRef<HTMLCanvasElement>(null);
  const [wandAim, setWandAim] = useState<Pt | null>(null); // wand target while aiming (fires on release)
  const wandPtr = useRef<number | null>(null);
  const [maskAnchorMode, setMaskAnchorModeState] = useState<'cut' | 'restore'>('cut');
  const maskModeRef = useRef<'cut' | 'restore'>('cut');
  const setMaskAnchorMode = (m: 'cut' | 'restore') => { maskModeRef.current = m; setMaskAnchorModeState(m); };
  const bandBase = useRef<ImageData | null>(null); // border mask from before the anchor band was first filled
  const setLoops = (next: Record<LoopKey, Loop>) => { loopsRef.current = next; setLoopsState(next); };
  const setLoop = (k: LoopKey, pts: Pt[], closed = loopsRef.current[k].closed) => setLoops({ ...loopsRef.current, [k]: { pts, closed: closed && pts.length >= 3 } });
  const setLoopKey = (k: LoopKey) => { loopKeyRef.current = k; setLoopKeyState(k); };

  const viewRef = useRef<HTMLCanvasElement>(null);
  const artRef = useRef<HTMLCanvasElement | null>(null);
  const maskRef = useRef<HTMLCanvasElement | null>(null);
  const undoRef = useRef<ImageData[]>([]);
  const stroke = useRef<{ x: number; y: number } | null>(null);
  const vpRef = useRef<HTMLDivElement>(null);
  const ptrs = useRef(new Map<number, Pt>());
  const pinch = useRef<{ d: number; mid: Pt; s: number; px: number; py: number } | null>(null);
  const panFrom = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const painted = useRef(false); // this gesture changed the mask (undone if a 2nd finger starts a pinch)
  const blocked = useRef(false); // ignore leftover finger after a pinch until all fingers lift
  const vz = useRef({ s: 1, x: 0, y: 0 });

  const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };

  const render = useCallback(() => {
    const view = viewRef.current, art = artRef.current, mask = maskRef.current;
    if (!view || !art || !mask) return;
    const ctx = view.getContext('2d')!;
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(art, 0, 0);
    if (!tint) return;
    // Invert colors where the mask is cut out (alpha 0) for high contrast on any card palette.
    const m = mask.getContext('2d')!.getImageData(0, 0, W, H).data;
    const rawAlpha = new Uint8ClampedArray(W * H);
    for (let i = 0; i < W * H; i++) rawAlpha[i] = m[i * 4 + 3];
    const alpha = feather > 0 ? featherAlpha(rawAlpha, W, H, feather) : rawAlpha;
    const t = ctx.getImageData(0, 0, W, H);
    const d = t.data;
    for (let p = 0; p < W * H; p++) {
      // Masking: invert the cut-out area. Border Foil: invert the selected frame. Same negative overlay in every tool.
      const inv = (isBorder ? alpha[p] : 255 - alpha[p]) / 255;
      if (inv <= 0.01) continue;
      const i = p * 4;
      d[i] = Math.round(d[i] * (1 - inv) + (255 - d[i]) * inv);
      d[i + 1] = Math.round(d[i + 1] * (1 - inv) + (255 - d[i + 1]) * inv);
      d[i + 2] = Math.round(d[i + 2] * (1 - inv) + (255 - d[i + 2]) * inv);
    }
    ctx.putImageData(t, 0, 0);
  }, [tint, feather, isBorder]);

  const exportMask = useCallback((): string | null => {
    const mask = maskRef.current;
    if (!mask) return null;
    const out = mk();
    const octx = out.getContext('2d')!;
    const img = mask.getContext('2d')!.getImageData(0, 0, W, H);
    const rawAlpha = new Uint8ClampedArray(W * H);
    for (let i = 0; i < W * H; i++) rawAlpha[i] = img.data[i * 4 + 3];
    const alpha = feather > 0 ? featherAlpha(rawAlpha, W, H, feather) : rawAlpha;
    for (let i = 0; i < W * H; i++) {
      const o = i * 4;
      img.data[o] = 255; img.data[o + 1] = 255; img.data[o + 2] = 255; img.data[o + 3] = alpha[i];
    }
    octx.putImageData(img, 0, 0);
    const webp = out.toDataURL('image/webp', 0.95);
    return webp.startsWith('data:image/webp') ? webp : out.toDataURL('image/png');
  }, [feather]);

  const snapshot = () => {
    const mask = maskRef.current!;
    undoRef.current.push(mask.getContext('2d')!.getImageData(0, 0, W, H));
    if (undoRef.current.length > 15) undoRef.current.shift();
    setUndoCount(undoRef.current.length);
  };

  // Zoom/pan: keep the scaled card covering the viewport so it can never be dragged off-screen.
  const setZoom = (s: number, x: number, y: number) => {
    s = Math.max(1, Math.min(4, s));
    const vp = vpRef.current;
    const mx = vp ? (vp.clientWidth * (s - 1)) / 2 : 0, my = vp ? (vp.clientHeight * (s - 1)) / 2 : 0;
    vz.current = { s, x: Math.max(-mx, Math.min(mx, x)), y: Math.max(-my, Math.min(my, y)) };
    setView(vz.current);
  };
  // Scale to ns while keeping the canvas point under client point (fx, fy) fixed.
  const zoomAt = (ns: number, fx: number, fy: number) => {
    const r = vpRef.current!.getBoundingClientRect(), v = vz.current;
    ns = Math.max(1, Math.min(4, ns));
    const k = ns / v.s, cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    setZoom(ns, fx - cx - (fx - cx - v.x) * k, fy - cy - (fy - cy - v.y) * k);
  };
  const stepZoom = (d: number) => {
    const r = vpRef.current?.getBoundingClientRect();
    if (r) zoomAt(Math.round((vz.current.s + d) * 2) / 2, r.left + r.width / 2, r.top + r.height / 2);
  };
  const resetView = () => setZoom(1, 0, 0);

  // Wheel zoom needs a non-passive listener to stop page scroll.
  useEffect(() => {
    const vp = vpRef.current;
    if (!vp) return;
    const onWheel = (e: WheelEvent) => { e.preventDefault(); zoomAt(vz.current.s * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX, e.clientY); };
    vp.addEventListener('wheel', onWheel, { passive: false });
    return () => vp.removeEventListener('wheel', onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel, preview]);

  // Load selected card art + existing mask.
  useEffect(() => {
    if (!sel) return;
    let alive = true;
    setLoading(true); setMsg(null); setPreview(mode !== 'mask' && mode !== 'border'); setFeather(0); resetView();
    undoRef.current = []; setUndoCount(0); setLoops({ out: { pts: [], closed: false }, in: { pts: [], closed: false } }); setLoopKey('out'); bandBase.current = null; setGloss(savedGloss(sel.artId)); setBaseFinish(getBaseFinish(sel.artId)); setEmbossUrl(getHoloEmbossUrl(sel.artId) ?? null); setEmbossDirty(false); void loadEmbossExtras(sel.artId); setCustomPlace(false); setPlacePin(null);
    (async () => {
      const art = mk(), mask = mk();
      const actx = art.getContext('2d')!, mctx = mask.getContext('2d')!;
      actx.fillStyle = '#111'; actx.fillRect(0, 0, W, H);
      try {
        const src = artOf(sel.artId) ?? summonArt(sel.artId);
        if (src) actx.drawImage(await loadImage(src), 0, 0, W, H);
      } catch { /* keep placeholder */ }
      if (isBorder) { // Border Foil starts empty (or from its own saved frame mask), never from the foil mask
        const saved = getSavedFrameFoil(sel.artId);
        setBorderColor(saved?.color ?? '#2aa8ff'); setBorderDarkText(saved?.darkText ?? false); setTool('anchor'); setWandRestores(true); setCopyFrom('');
        if (saved) {
          try {
            mctx.drawImage(await loadImage(saved.maskUrl), 0, 0, W, H);
            const d = mctx.getImageData(0, 0, W, H);
            for (let i = 0; i < d.data.length; i += 4) { d.data[i] = 255; d.data[i + 1] = 255; d.data[i + 2] = 255; }
            mctx.putImageData(d, 0, 0);
          } catch { mctx.clearRect(0, 0, W, H); }
        }
      } else mctx.fillStyle = '#fff';
      if (!isBorder) mctx.fillRect(0, 0, W, H);
      const existing = isBorder ? undefined : getHoloMaskUrl(sel.artId);
      if (existing) {
        try {
          const mi = await loadImage(existing);
          mctx.clearRect(0, 0, W, H);
          mctx.drawImage(mi, 0, 0, W, H);
          // Normalize to binary alpha, white RGB.
          const d = mctx.getImageData(0, 0, W, H);
          for (let i = 0; i < d.data.length; i += 4) { d.data[i] = 255; d.data[i + 1] = 255; d.data[i + 2] = 255; }
          mctx.putImageData(d, 0, 0);
        } catch { mctx.fillStyle = '#fff'; mctx.fillRect(0, 0, W, H); }
      }
      if (!alive) return;
      artRef.current = art; maskRef.current = mask;
      setLoading(false);
      render();
      if (mode !== 'mask') setPreviewUrl(exportMask()); // preview opened before the mask finished loading
      if (mode === 'emboss' && !getHoloEmbossUrl(sel.artId)) { setEmbossUrl(generateEmbossPlate(mask, { ...embossOpts, flip: embossFlip })); setEmbossDirty(true); setPreviewUrl(exportMask()); }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel]);

  useEffect(() => { render(); }, [render, loading, preview]);
  useEffect(() => { if (preview) setPreviewUrl(exportMask()); }, [preview, exportMask]);
  useEffect(() => { if (isBorder && preview) setBorderPreviewUrl(exportMask()); }, [isBorder, preview, exportMask, loading]);

  const toXY = (e: RPointerEvent<HTMLElement>) => {
    const r = viewRef.current!.getBoundingClientRect(); // reflects the zoom/pan transform
    const off = tool === 'cut' || tool === 'restore' ? brushOffset : 0; // offset upward in screen px, zoom-independent
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - off - r.top) / r.height) * H };
  };

  // Reticle lives in viewport px: ring diameter = painted stroke diameter on screen at any zoom.
  const track = (e: RPointerEvent<HTMLDivElement>) => {
    const vp = vpRef.current, c = viewRef.current;
    if (!vp || !c || (tool !== 'cut' && tool !== 'restore')) { setCur(null); return; }
    const v = vp.getBoundingClientRect(), k = c.getBoundingClientRect().width / W;
    setCur({ x: e.clientX - v.left, y: e.clientY - brushOffset - v.top, fx: e.clientX - v.left, fy: e.clientY - v.top, d: brush * k, touch: e.pointerType !== 'mouse' });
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
    // Border Foil wand uses tighter color radius + local edge-stop so it snaps cleanly to crisp card frames without bleeding into art.
    const limit = isBorder ? tol * 2.4 : tol * 4.41;
    const stepLimit = isBorder ? Math.max(22, limit * 0.8) : 999;
    const seen = new Uint8Array(W * H);
    const stack = [sy * W + sx];
    seen[sy * W + sx] = 1;
    const alpha = wandRestores ? 255 : 0;
    let sumR = 0, sumG = 0, sumB = 0, cnt = 0;
    const tryPush = (nIdx: number, pi: number) => {
      if (seen[nIdx]) return;
      if (isBorder) {
        const ni = nIdx * 4;
        const sr = art[ni] - art[pi], sg = art[ni + 1] - art[pi + 1], sb = art[ni + 2] - art[pi + 2];
        if (Math.sqrt(sr * sr + sg * sg + sb * sb) > stepLimit) return;
      }
      seen[nIdx] = 1;
      stack.push(nIdx);
    };
    while (stack.length) {
      const idx = stack.pop()!;
      const i = idx * 4;
      const dr = art[i] - r0, dg = art[i + 1] - g0, db = art[i + 2] - b0;
      if (Math.sqrt(dr * dr + dg * dg + db * db) > limit) continue;
      m[i] = 255; m[i + 1] = 255; m[i + 2] = 255; m[i + 3] = alpha;
      sumR += art[i]; sumG += art[i + 1]; sumB += art[i + 2]; cnt++;
      const x = idx % W, y = (idx - x) / W;
      if (x > 0) tryPush(idx - 1, i);
      if (x < W - 1) tryPush(idx + 1, i);
      if (y > 0) tryPush(idx - W, i);
      if (y < H - 1) tryPush(idx + W, i);
    }
    mctx.putImageData(mimg, 0, 0);
    // Auto-sample the exact average border color from the selected frame pixels so the foil matches the card's border identically.
    if (isBorder && wandRestores && borderColor !== 'none' && cnt > 0) {
      const hex = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
      setBorderColor('#' + hex(sumR / cnt) + hex(sumG / cnt) + hex(sumB / cnt));
    }
  };

  // Anchor tool: pointer -> mask coordinates via the canvas rect, which already includes zoom/pan.
  const anchorXY = (e: RPointerEvent<HTMLElement>) => {
    const r = viewRef.current!.getBoundingClientRect(), k = r.width / W; // screen px per canvas px
    const off = e.pointerType !== 'mouse' ? anchorOffset : 0; // offset upward in screen px, zoom-independent (same as brush)
    return { x: Math.max(0, Math.min(W, ((e.clientX - r.left) / r.width) * W)), y: Math.max(0, Math.min(H, ((e.clientY - off - r.top) / r.height) * H)), k };
  };
  const prevNeighbor = (l: Loop, i: number) => (i > 0 ? l.pts[i - 1] : l.closed && l.pts.length > 1 ? l.pts[l.pts.length - 1] : undefined);
  // Masking: one subject loop. Closed loop cuts out (or restores) its polygon over the pre-loop base mask.
  const syncMaskLoop = () => {
    const l = loopsRef.current.out, mask = maskRef.current;
    if (!mask) return;
    const ctx = mask.getContext('2d')!;
    if (!l.closed && !bandBase.current) return;
    if (!bandBase.current) { snapshot(); bandBase.current = ctx.getImageData(0, 0, W, H); }
    ctx.putImageData(bandBase.current, 0, 0);
    if (l.closed) {
      ctx.save();
      ctx.beginPath(); l.pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y))); ctx.closePath();
      if (maskModeRef.current === 'cut') { ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = '#000'; }
      else { ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#fff'; }
      ctx.fill();
      ctx.restore();
    } else bandBase.current = null;
    render();
    setPreviewUrl(exportMask());
  };
  // Lock in the applied polygon and start fresh (mask edits stay, and stay undoable).
  const commitMaskLoop = () => {
    bandBase.current = null;
    placedOrderRef.current.out = [];
    setLoop('out', [], false); setLoupe(null); setActiveAnchor(-1);
  };
  // Both loops closed: border mask = base + (Outside polygon minus Inside polygon). Otherwise restore the base.
  const syncBand = () => {
    if (mode === 'mask' || eraseView) { syncMaskLoop(); return; }
    const { out, in: inn } = loopsRef.current, mask = maskRef.current;
    if (!mask || !isBorder) return;
    const ctx = mask.getContext('2d')!;
    const both = out.closed && inn.closed;
    if (!both && !bandBase.current) return;
    if (!bandBase.current) { snapshot(); bandBase.current = ctx.getImageData(0, 0, W, H); }
    ctx.putImageData(bandBase.current, 0, 0);
    if (both) {
      const t = mk(), tc = t.getContext('2d')!;
      const trace = (pts: Pt[]) => { tc.beginPath(); pts.forEach((q, i) => (i ? tc.lineTo(q.x, q.y) : tc.moveTo(q.x, q.y))); tc.closePath(); };
      tc.fillStyle = '#fff'; trace(out.pts); tc.fill();
      tc.globalCompositeOperation = 'destination-out'; trace(inn.pts); tc.fill();
      ctx.globalCompositeOperation = 'source-over'; ctx.drawImage(t, 0, 0);
    } else bandBase.current = null;
    render();
    setBorderPreviewUrl(exportMask());
  };
  const editLoop = (pts: Pt[], closed?: boolean) => {
    const k = loopKeyRef.current;
    if (!pts.length) placedOrderRef.current[k] = [];
    setLoop(k, pts, closed); syncBand();
  };
  const undoLastAnchorPoint = () => {
    const k = loopKeyRef.current, l = loopsRef.current[k];
    if (!l.pts.length) return;
    const order = placedOrderRef.current[k];
    let targetIdx = l.pts.length - 1;
    while (order.length) {
      const lastId = order.pop()!;
      const found = l.pts.findIndex((q) => q.id === lastId);
      if (found >= 0) { targetIdx = found; break; }
    }
    const nextPts = l.pts.filter((_, i) => i !== targetIdx);
    const nextClosed = l.closed && nextPts.length >= 3;
    setLoop(k, nextPts, nextClosed);
    syncBand();
  };

  // Loupe: 4x crop of the card art centered on the active anchor, with loop edges + open-center crosshair.
  useEffect(() => {
    const c = loupeRef.current, art = artRef.current;
    if (!loupe || !c || !art) return;
    const l = loops[loupe.key], a = l.pts[loupe.idx];
    if (!a) return;
    const ctx = c.getContext('2d')!, S = c.width, Z = 4, color = loupe.key === 'in' || ((mode === 'mask' || eraseView) && maskAnchorMode === 'restore') ? '#38bdf8' : '#e86a0c';
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#111'; ctx.fillRect(0, 0, S, S);
    ctx.drawImage(art, a.x - S / (2 * Z), a.y - S / (2 * Z), S / Z, S / Z, 0, 0, S, S);
    const m = (q: Pt) => [(q.x - a.x) * Z + S / 2, (q.y - a.y) * Z + S / 2];
    const prev = prevNeighbor(l, loupe.idx);
    const next = loupe.idx < l.pts.length - 1 ? l.pts[loupe.idx + 1] : l.closed && l.pts.length > 1 ? l.pts[0] : undefined;
    ctx.strokeStyle = color; ctx.lineWidth = 2;
    for (const q of [prev, next]) if (q) { const [x, y] = m(q); ctx.beginPath(); ctx.moveTo(S / 2, S / 2); ctx.lineTo(x, y); ctx.stroke(); }
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { ctx.moveTo(S / 2 + dx * 7, S / 2 + dy * 7); ctx.lineTo(S / 2 + dx * 30, S / 2 + dy * 30); }
    ctx.stroke();
    ctx.fillStyle = color; ctx.fillRect(S / 2 - 1.5, S / 2 - 1.5, 3, 3);
  }, [loupe, loops]);

  // Wand loupe: same 4x crop + open-center crosshair, centered on the wand target pixel.
  useEffect(() => {
    const c = loupeRef.current, art = artRef.current;
    if (loupe || !wandAim || !c || !art) return;
    const ctx = c.getContext('2d')!, S = c.width, Z = 4;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#111'; ctx.fillRect(0, 0, S, S);
    ctx.drawImage(art, wandAim.x - S / (2 * Z), wandAim.y - S / (2 * Z), S / Z, S / Z, 0, 0, S, S);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { ctx.moveTo(S / 2 + dx * 7, S / 2 + dy * 7); ctx.lineTo(S / 2 + dx * 30, S / 2 + dy * 30); }
    ctx.stroke();
    ctx.fillStyle = '#e86a0c'; ctx.fillRect(S / 2 - 1.5, S / 2 - 1.5, 3, 3);
  }, [wandAim, loupe]);

  const ready = !!sel && !loading && !!maskRef.current;
  const two = () => { const [a, b] = [...ptrs.current.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }; };

  const onDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (!ready || !viewRef.current) return;
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* unsupported */ }
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.current.size === 2) {
      setCur(null);
      if (painted.current) { // undo the stray dot/stroke from the first finger
        const snap = undoRef.current.pop();
        if (snap) maskRef.current!.getContext('2d')!.putImageData(snap, 0, 0);
        setUndoCount(undoRef.current.length); render();
      }
      if (aDrag.current?.addedId != null) {
        const { addedId, loopKey: lk } = aDrag.current;
        const cur = loopsRef.current[lk];
        placedOrderRef.current[lk] = placedOrderRef.current[lk].filter((id) => id !== addedId);
        const filtered = cur.pts.filter((q) => q.id !== addedId);
        setLoop(lk, filtered, cur.closed && filtered.length >= 3);
        syncBand();
      }
      painted.current = false; blocked.current = true; stroke.current = null; panFrom.current = null; aDrag.current = null; setActiveAnchor(-1); setLoupe(null);
      wandPtr.current = null; setWandAim(null); // pinch cancels a pending wand aim
      const v = vz.current;
      pinch.current = { ...two(), s: v.s, px: v.x, py: v.y };
      return;
    }
    if (ptrs.current.size > 2 || blocked.current) return;
    if (tool === 'anchor' && (isBorder || mode === 'mask' || eraseView)) {
      const p = anchorXY(e), k = loopKeyRef.current, l = loopsRef.current[k], pts = l.pts;
      const near = (q: Pt, px: number) => Math.hypot(q.x - p.x, q.y - p.y) * p.k <= px; // screen-px radius, zoom independent
      let idx = -1;
      if (!l.closed && pts.length >= 3 && near(pts[0], 22)) { editLoop(pts, true); setActiveAnchor(-1); return; } // tap first point closes the loop
      let bd = 22 / p.k;
      pts.forEach((q, i) => { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d <= bd) { bd = d; idx = i; } });
      let addedId: number | undefined;
      if (idx < 0 && l.closed) { // closed loop: only insert on an edge (within ~14 screen px), never break it
        let seg = -1, sd = 14 / p.k;
        pts.forEach((a, i) => {
          const b = pts[(i + 1) % pts.length], vx = b.x - a.x, vy = b.y - a.y;
          const t = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / (vx * vx + vy * vy || 1)));
          const d = Math.hypot(p.x - a.x - vx * t, p.y - a.y - vy * t);
          if (d <= sd) { sd = d; seg = i; }
        });
        if (seg < 0) return;
        idx = seg + 1;
        addedId = nextPtId.current++;
        placedOrderRef.current[k].push(addedId);
        setLoop(k, [...pts.slice(0, idx), { x: p.x, y: p.y, id: addedId }, ...pts.slice(idx)]);
      } else if (idx < 0) { // place a new corner and drag it live until the finger lifts
        idx = pts.length;
        addedId = nextPtId.current++;
        placedOrderRef.current[k].push(addedId);
        setLoop(k, [...pts, { x: p.x, y: p.y, id: addedId }], false);
      }
      aDrag.current = { id: e.pointerId, idx, addedId, loopKey: k };
      setActiveAnchor(idx); setLoupe({ idx, key: k });
      return;
    }
    if (tool === 'pan') { const v = vz.current; panFrom.current = { x: e.clientX, y: e.clientY, px: v.x, py: v.y }; return; }
    if (tool === 'wand') { wandPtr.current = e.pointerId; setWandAim(anchorXY(e)); return; } // aim now, fill on release
    track(e);
    snapshot();
    painted.current = true;
    const p = toXY(e);
    stroke.current = null;
    paintTo(p);
    render();
  };
  const onMove = (e: RPointerEvent<HTMLDivElement>) => {
    if (!ptrs.current.has(e.pointerId)) { if (e.pointerType === 'mouse' && ready) { if (tool === 'wand') setWandAim(anchorXY(e)); else track(e); } return; } // desktop hover
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = pinch.current;
    if (g && ptrs.current.size >= 2) {
      setCur(null);
      const t = two(), r = vpRef.current!.getBoundingClientRect();
      const ns = Math.max(1, Math.min(4, g.s * (t.d / g.d))), k = ns / g.s;
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      setZoom(ns, t.mid.x - cx - (g.mid.x - cx - g.px) * k, t.mid.y - cy - (g.mid.y - cy - g.py) * k);
      return;
    }
    const ad = aDrag.current;
    if (ad && ad.id === e.pointerId && !blocked.current) {
      const p = anchorXY(e), k = loopKeyRef.current, l = loopsRef.current[k];
      const np = { x: p.x, y: p.y };
      setLoop(k, l.pts.map((q, i) => (i === ad.idx ? { ...np, id: q.id } : q)));
      if (mode === 'mask' || eraseView ? loopsRef.current.out.closed : loopsRef.current.out.closed && loopsRef.current.in.closed) syncBand();
      return;
    }
    if (wandPtr.current === e.pointerId && !blocked.current) { setWandAim(anchorXY(e)); return; }
    if (panFrom.current) { const f = panFrom.current; setZoom(vz.current.s, f.px + e.clientX - f.x, f.py + e.clientY - f.y); return; }
    if (!ready || blocked.current || tool === 'wand' || tool === 'pan' || !painted.current) return;
    track(e);
    paintTo(toXY(e));
    render();
  };
  const onUp = (e: RPointerEvent<HTMLDivElement>) => {
    ptrs.current.delete(e.pointerId);
    stroke.current = null; panFrom.current = null;
    if (wandPtr.current === e.pointerId) {
      wandPtr.current = null;
      if (e.type !== 'pointercancel' && !blocked.current && ready && wandAim) { snapshot(); wand(wandAim); render(); } // fire at the aimed spot
      if (e.pointerType !== 'mouse') setWandAim(null);
    }
    if (aDrag.current?.id === e.pointerId) { aDrag.current = null; syncBand(); setActiveAnchor(-1); setLoupe(null); }
    if (ptrs.current.size < 2) pinch.current = null;
    if (ptrs.current.size === 0) { blocked.current = false; painted.current = false; if (e.pointerType !== 'mouse') setCur(null); }
  };

  const undo = () => {
    const snap = undoRef.current.pop();
    if (!snap || !maskRef.current) return;
    maskRef.current.getContext('2d')!.putImageData(snap, 0, 0);
    setUndoCount(undoRef.current.length); bandBase.current = null; render();
  };
  const autoCutout = async () => {
    const art = artRef.current, mask = maskRef.current;
    if (!art || !mask || busy) return;
    setBusy(true);
    setMsg({ ok: true, text: 'Loading AI cutout model…' });
    try {
      const artBlob = await new Promise<Blob>((ok, bad) => art.toBlob((b) => (b ? ok(b) : bad(new Error('No card image'))), 'image/png'));
      const { removeBackground } = await import('@imgly/background-removal');
      const fgBlob = await removeBackground(artBlob, {
        model: 'isnet_fp16',
        progress: (key: string, cur: number, tot: number) => {
          if (tot > 0 && key.includes('fetch')) setMsg({ ok: true, text: 'Loading AI model ' + Math.round((cur / tot) * 100) + '%…' });
          else if (key.includes('compute')) setMsg({ ok: true, text: 'Detecting character…' });
        },
      });
      const url = URL.createObjectURL(fgBlob);
      try {
        const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error('Could not read cutout')); i.src = url; });
        const tmp = mk();
        tmp.getContext('2d')!.drawImage(img, 0, 0, W, H);
        const fg = tmp.getContext('2d')!.getImageData(0, 0, W, H).data;
        snapshot();
        const mctx = mask.getContext('2d')!;
        const mimg = mctx.createImageData(W, H);
        const md = mimg.data;
        // Foreground subject (opaque) -> cut out (alpha 0); background (transparent) -> holo shines (alpha 255).
        for (let i = 0; i < md.length; i += 4) {
          md[i] = 255; md[i + 1] = 255; md[i + 2] = 255;
          md[i + 3] = fg[i + 3] >= 128 ? 0 : 255;
        }
        mctx.putImageData(mimg, 0, 0);
        render();
        setMsg({ ok: true, text: 'Auto cutout done — touch up edges or tap Invert.' });
      } finally {
        URL.revokeObjectURL(url);
      }
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Auto cutout failed' });
    } finally {
      setBusy(false);
    }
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
    ctx.globalCompositeOperation = 'source-over';
    if (isBorder) { ctx.clearRect(0, 0, W, H); bandBase.current = null; } else { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H); }
    render();
  };

  const save = async () => {
    if (!sel || !ready) return;
    const dataUrl = exportMask();
    if (!dataUrl) return;
    setBusy(true); setMsg(null);
    try {
      await apiFetch('/api/admin/assets', { method: 'POST', body: JSON.stringify({ kind: 'holo_mask', name: nm(sel.artId), dataUrl }) });
      if (!saveForDev) await delIds(layerAssetIds(sel.artId, 'mask', true));
      await refreshSiteData(true);
      touchRecent(sel.artId);
      setMsg({ ok: true, text: saveForDev ? 'Saved for Dev' : 'Saved' });
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'Save failed' }); }
    finally { setBusy(false); }
  };
  const glossChanged = !!sel && (gloss !== savedGloss(sel.artId) || baseFinish !== getBaseFinish(sel.artId));
  const saveGloss = async (g: Gloss = gloss, bf: BaseFinish = baseFinish) => {
    if (!sel) return;
    setBusy(true); setMsg(null);
    try {
      const rainbow = g === 'rainbow-rare';
      const cosmos = g === 'cosmos-holo';
      if (saveForDev) {
        // Dev holo + finish live as marker assets; the public gloss maps stay untouched.
        const post = (name: string) => apiFetch('/api/admin/assets', { method: 'POST', body: JSON.stringify({ kind: 'holo_mask', name, dataUrl: RAINBOW_MARKER_PNG }) });
        await delIds([...devGlossIds(sel.artId), ...devFinishIds(sel.artId)]);
        await post(devGlossName(sel.artId, g));
        await post(devFinishName(sel.artId, bf));
      } else {
      await apiFetch('/api/admin/holo-gloss', { method: 'PUT', body: JSON.stringify({ cardId: sel.artId, gloss: g === 'auto' || rainbow || cosmos ? '' : g, secondaryGloss: BASE_FINISH_STORED[bf] }) });
      if (rainbow && !hasRainbowRare(sel.artId)) await apiFetch('/api/admin/assets', { method: 'POST', body: JSON.stringify({ kind: 'holo_mask', name: sel.artId + '__rainbow', dataUrl: RAINBOW_MARKER_PNG }) });
      if (!rainbow) for (const id of getRainbowRareIds(sel.artId)) await apiFetch('/api/admin/assets/' + encodeURIComponent(id), { method: 'DELETE' });
      if (cosmos && !hasCosmosHolo(sel.artId)) await apiFetch('/api/admin/assets', { method: 'POST', body: JSON.stringify({ kind: 'holo_mask', name: sel.artId + '__cosmos', dataUrl: RAINBOW_MARKER_PNG }) });
      if (!cosmos) for (const id of getCosmosHoloIds(sel.artId)) await apiFetch('/api/admin/assets/' + encodeURIComponent(id), { method: 'DELETE' });
      await delIds([...devGlossIds(sel.artId), ...devFinishIds(sel.artId)]);
      }
      await refreshSiteData(true);
      bump((n) => n + 1);
      touchRecent(sel.artId);
      setMsg({ ok: true, text: 'Saved' });
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'Gloss save failed' }); }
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

  const eraseCanvas = () => {
    if (!eraseRef.current) { const c = document.createElement('canvas'); c.width = W; c.height = H; eraseRef.current = c; }
    return eraseRef.current;
  };
  const syncErase = () => setEraseUrl(eraseExportUrl());
  const loadEmbossExtras = async (artId: string) => {
    const extra = getEmbossExtra(artId);
    const savedOpts = decodeEmbossOpts(extra.opts);
    setEmbossFlip(extra.flip);
    embossGenRef.current = !!savedOpts || !getHoloEmbossUrl(artId);
    if (savedOpts) setEmbossOpts(savedOpts);
    const c = eraseCanvas();
    c.getContext('2d')!.clearRect(0, 0, W, H);
    setEraseDirty(false); setEraseOn(false); setEraseUrl(null);
    if (extra.eraseUrl) {
      try {
        const img = await loadImage(extra.eraseUrl);
        c.getContext('2d')!.drawImage(img, 0, 0, W, H);
        syncErase();
      } catch { /* keep empty */ }
    }
  };

  const eraseView = mode === 'emboss' && eraseOn; // dedicated Emboss Eraser view: Masking tools edit the inverted erase mask
  const holoMaskStash = useRef<ImageData | null>(null);
  // Erase mask alpha = emboss removed; the Masking canvas uses the inverse (alpha 0 = erased), so Cut/Restore/Wand/Anchor behave as in Masking.
  const invertToErase = (src: HTMLCanvasElement) => {
    const d = src.getContext('2d')!.getImageData(0, 0, W, H);
    for (let i = 0; i < W * H; i++) { d.data[i * 4] = 255; d.data[i * 4 + 1] = 255; d.data[i * 4 + 2] = 255; d.data[i * 4 + 3] = 255 - d.data[i * 4 + 3]; }
    const out = mk(); out.getContext('2d')!.putImageData(d, 0, 0);
    return out;
  };
  const syncEraseFromMask = () => {
    const mask = maskRef.current;
    if (!mask || !holoMaskStash.current) return;
    const c = eraseCanvas(), ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, W, H); ctx.drawImage(invertToErase(mask), 0, 0);
    syncErase();
  };
  const eraseExportUrl = () => {
    const c = eraseCanvas();
    if (eraseIsEmpty(c)) return null;
    if (!feather) return c.toDataURL('image/png');
    const d = c.getContext('2d')!.getImageData(0, 0, W, H);
    const raw = new Uint8ClampedArray(W * H);
    for (let i = 0; i < W * H; i++) raw[i] = d.data[i * 4 + 3];
    const a = featherAlpha(raw, W, H, feather);
    for (let i = 0; i < W * H; i++) d.data[i * 4 + 3] = a[i];
    const out = mk(); out.getContext('2d')!.putImageData(d, 0, 0);
    return out.toDataURL('image/png');
  };
  const openEmbossEraser = () => {
    const mask = maskRef.current;
    if (!mask) return;
    holoMaskStash.current = mask.getContext('2d')!.getImageData(0, 0, W, H);
    const mctx = mask.getContext('2d')!;
    mctx.clearRect(0, 0, W, H); mctx.drawImage(invertToErase(eraseCanvas()), 0, 0); // clear first: transparent (erased) pixels must replace the stashed holo mask
    undoRef.current = []; setUndoCount(0); bandBase.current = null;
    setLoops({ out: { pts: [], closed: false }, in: { pts: [], closed: false } }); setLoopKey('out');
    setTool('cut'); setCustomPlace(false); setPlacePin(null); setPreview(false); resetView();
    setEraseOn(true);
  };
  const closeEmbossEraser = () => {
    if (tool === 'anchor') commitMaskLoop();
    syncEraseFromMask();
    if (undoCount) setEraseDirty(true);
    if (maskRef.current && holoMaskStash.current) maskRef.current.getContext('2d')!.putImageData(holoMaskStash.current, 0, 0);
    holoMaskStash.current = null;
    undoRef.current = []; setUndoCount(0);
    setEraseOn(false); setPreview(true);
  };
  // Re-render the edit canvas once the eraser view has swapped the mask in (or back out).
  useEffect(() => { if (mode === 'emboss') render(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [eraseOn]);

  const flipEmbossDirection = async () => {
    const next = !embossFlip;
    setEmbossFlip(next);
    if (embossGenRef.current) { runEmboss(embossOpts, next); return; }
    if (!embossUrl) return;
    try { setEmbossUrl(await mirrorPlate(embossUrl)); setEmbossDirty(true); } catch { setMsg({ ok: false, text: 'Could not flip this emboss.' }); }
  };

  const copyEmbossStyle = () => {
    if (!embossUrl) return;
    if (!embossGenRef.current) {
      setMsg({ ok: false, text: 'No saved style metadata on this older emboss — pick a style or re-save once to copy it.' });
      return;
    }
    const styleName = EMBOSS_STYLES.find(([v]) => v === embossOpts.style)?.[1] ?? embossOpts.style;
    const label = (sel?.label ?? '') + ' · ' + styleName + (embossFlip ? ' · Flipped' : '');
    // Always copy only the emboss style parameters (never a raw masked PNG from another card) so Paste adapts cleanly to the target card's own cutout mask.
    const clip: StyleClip = { opts: { ...embossOpts, flip: undefined }, flip: embossFlip, plate: null, label };
    setStyleClip(clip);
    try { sessionStorage.setItem(STYLE_CLIP_KEY, JSON.stringify(clip)); } catch { /* ignore */ }
    setMsg({ ok: true, text: 'Style copied!' });
  };
  const pasteEmbossStyle = async () => {
    if (!styleClip?.opts) {
      setMsg({ ok: false, text: 'Tap Copy Style again on the source card first.' });
      return;
    }
    setEmbossFlip(styleClip.flip);
    setCustomPlace(false); setPlacePin(null);
    runEmboss({ ...styleClip.opts }, styleClip.flip);
    setMsg({ ok: true, text: 'Style pasted to this card’s mask. Save Emboss to keep it.' });
  };

  const runEmboss = (next: EmbossOptions, flip = embossFlip) => {
    setEmbossOpts(next);
    embossGenRef.current = true;
    const url = generateEmbossPlate(maskRef.current, { ...next, flip });
    setEmbossUrl(url);
    setEmbossDirty(true);
    setPreviewUrl(exportMask());
    setPreview(true);
  };

  const placeAtEvent = (e: React.PointerEvent<HTMLDivElement>, commit: boolean) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0.04, Math.min(0.96, (e.clientX - r.left) / r.width));
    const y = Math.max(0.04, Math.min(0.96, (e.clientY - r.top) / r.height));
    setPlacePin({ x, y });
    if (commit) runEmboss({ ...embossOpts, centerX: x, centerY: y });
  };
  const onEmbossUpload = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        embossGenRef.current = false;
        setEmbossUrl(reader.result);
        setEmbossDirty(true);
        setPreviewUrl(exportMask());
        setPreview(true);
      }
    };
    reader.readAsDataURL(file);
  };
  const saveEmboss = async () => {
    if (!sel || !embossUrl) return;
    if (eraseView) { syncEraseFromMask(); if (undoCount) setEraseDirty(true); }
    setBusy(true); setMsg(null);
    try {
      // Eraser-only edits keep the saved plate as-is (it is a remote URL, not a data URL).
      const post = (name: string, dataUrl: string) => apiFetch('/api/admin/assets', { method: 'POST', body: JSON.stringify({ kind: 'holo_mask', name: nm(name), dataUrl }) });
      const del = delIds;
      // Dev save of an unchanged (remote) plate copies it so the dev draft is complete on its own.
      if (embossUrl.startsWith('data:')) await post(sel.artId + '__emboss', embossUrl);
      else if (saveForDev) await apiFetch('/api/admin/assets', { method: 'POST', body: JSON.stringify({ kind: 'holo_mask', name: nm(sel.artId + '__emboss'), imageUrl: embossUrl }) });
      if (!saveForDev) await del(layerAssetIds(sel.artId, 'emboss', true));
      // Flip flag + generator settings marker (also lets Copy Style restore exact settings later).
      await del(saveForDev ? layerAssetIds(sel.artId, 'eo', true) : [...layerAssetIds(sel.artId, 'eo', false), ...layerAssetIds(sel.artId, 'eo', true)]);
      const optsCode = embossGenRef.current ? encodeEmbossOpts(embossOpts) : '';
      if (embossFlip || optsCode) await post(embossExtraName(sel.artId, embossFlip, optsCode), RAINBOW_MARKER_PNG);
      // Eraser mask (small PNG); none = remove any saved eraser.
      const exIds = saveForDev ? layerAssetIds(sel.artId, 'ex', true) : [...layerAssetIds(sel.artId, 'ex', false), ...layerAssetIds(sel.artId, 'ex', true)];
      if (eraseUrl?.startsWith('data:')) { await post(sel.artId + '__ex', eraseUrl); if (!saveForDev) await del(layerAssetIds(sel.artId, 'ex', true)); }
      else if (eraseUrl && saveForDev) await apiFetch('/api/admin/assets', { method: 'POST', body: JSON.stringify({ kind: 'holo_mask', name: nm(sel.artId + '__ex'), imageUrl: eraseUrl }) });
      else if (!eraseUrl) await del(exIds);
      setEraseDirty(false);
      await refreshSiteData(true);
      setEmbossDirty(false);
      bump((n) => n + 1);
      touchRecent(sel.artId);
      setMsg({ ok: true, text: 'Saved' });
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'Emboss save failed' }); }
    finally { setBusy(false); }
  };
  const removeEmboss = async () => {
    if (!sel) return;
    const ids = [...getSavedHoloEmbossIds(sel.artId), ...getEmbossExtraIds(sel.artId, 'eo'), ...getEmbossExtraIds(sel.artId, 'ex')];
    setEmbossUrl(null); setEmbossDirty(false); eraseCanvas().getContext('2d')!.clearRect(0, 0, W, H); setEraseUrl(null); setEraseDirty(false); setEmbossFlip(false);
    if (!ids.length) { setMsg({ ok: true, text: 'Cleared unsaved emboss.' }); return; }
    setBusy(true); setMsg(null);
    try {
      for (const id of ids) await apiFetch('/api/admin/assets/' + encodeURIComponent(id), { method: 'DELETE' });
      await refreshSiteData(true);
      bump((n) => n + 1);
      setMsg({ ok: true, text: 'Micro-emboss removed for ' + sel.artId + '.' });
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'Remove emboss failed' }); }
    finally { setBusy(false); }
  };

  const borderSaved = sel ? getSavedFrameFoil(sel.artId) : undefined;
  const saveBorder = async () => {
    if (!sel || !ready) return;
    const dataUrl = exportMask();
    if (!dataUrl) return;
    setBusy(true); setMsg(null);
    try {
      // Upload first, then drop older frame assets, so a failed upload never loses the saved one.
      const res = await apiFetch<{ asset?: { id: string } }>('/api/admin/assets', { method: 'POST', body: JSON.stringify({ kind: 'holo_mask', name: nm(frameFoilName(sel.artId, borderColor, borderDarkText)), dataUrl }) });
      const oldFrames = saveForDev ? layerAssetIds(sel.artId, 'frame', true) : [...layerAssetIds(sel.artId, 'frame', false), ...layerAssetIds(sel.artId, 'frame', true)];
      for (const id of oldFrames) if (id !== res.asset?.id) await apiFetch('/api/admin/assets/' + encodeURIComponent(id), { method: 'DELETE' });
      await refreshSiteData(true);
      bump((n) => n + 1);
      touchRecent(sel.artId);
      setMsg({ ok: true, text: 'Saved' });
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'Border Foil save failed' }); }
    finally { setBusy(false); }
  };
  const removeBorder = async () => {
    if (!sel) return;
    const ids = getSavedFrameFoil(sel.artId)?.ids ?? [];
    setBusy(true); setMsg(null);
    try {
      for (const id of ids) await apiFetch('/api/admin/assets/' + encodeURIComponent(id), { method: 'DELETE' });
      await refreshSiteData(true);
      bump((n) => n + 1);
      setMsg({ ok: true, text: 'Border Foil removed for ' + sel.artId + '.' });
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'Remove failed' }); }
    finally { setBusy(false); }
  };
  const tplKind: 'mask' | 'border' = isBorder ? 'border' : 'mask';
  const templates = mode === 'mask' || isBorder ? getMaskTemplates(tplKind) : [];
  const loadTemplate = async (id: string) => {
    setTplSel(id);
    const t = templates.find((x) => x.id === id);
    if (!t || !ready) return;
    try {
      const img = await loadImage(t.url);
      snapshot();
      const ctx = maskRef.current!.getContext('2d')!;
      ctx.clearRect(0, 0, W, H); ctx.drawImage(img, 0, 0, W, H);
      const d = ctx.getImageData(0, 0, W, H); // normalize to binary alpha, white RGB (same as saved masks)
      for (let i = 0; i < d.data.length; i += 4) { d.data[i] = 255; d.data[i + 1] = 255; d.data[i + 2] = 255; }
      ctx.putImageData(d, 0, 0);
      bandBase.current = null; render();
      setMsg({ ok: true, text: 'Loaded template "' + t.name + '". Undo reverts it.' });
    } catch { setMsg({ ok: false, text: 'Could not load that template.' }); }
  };
  const saveTemplate = async () => {
    const name = tplName.trim().slice(0, 30);
    if (!name || !ready) return;
    const dataUrl = exportMask();
    if (!dataUrl) return;
    setBusy(true); setMsg(null);
    try {
      // Server replaces any holo_mask with the same name, so re-saving a name overwrites that template.
      await apiFetch('/api/admin/assets', { method: 'POST', body: JSON.stringify({ kind: 'holo_mask', name: maskTemplateName(tplKind, name), dataUrl }) });
      await refreshSiteData(true);
      bump((n) => n + 1);
      setTplModal(false);
      setMsg({ ok: true, text: 'Saved' });
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'Template save failed' }); }
    finally { setBusy(false); }
  };
  const deleteTemplate = async () => {
    const t = templates.find((x) => x.id === tplSel);
    if (!t) return;
    setBusy(true);
    try {
      await apiFetch('/api/admin/assets/' + encodeURIComponent(t.id), { method: 'DELETE' });
      await refreshSiteData(true);
      bump((n) => n + 1); setTplSel('');
      setMsg({ ok: true, text: 'Template "' + t.name + '" deleted.' });
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'Template delete failed' }); }
    finally { setBusy(false); }
  };

  const copyBorderFrom = async (artId: string) => {
    setCopyFrom(artId);
    const src = artId ? getSavedFrameFoil(artId) : undefined;
    if (!src || !ready) return;
    try {
      const img = await loadImage(src.maskUrl);
      snapshot();
      const ctx = maskRef.current!.getContext('2d')!;
      ctx.clearRect(0, 0, W, H); ctx.drawImage(img, 0, 0, W, H);
      setBorderColor(src.color); setBorderDarkText(src.darkText); render();
      setMsg({ ok: true, text: 'Copied the frame mask and color from ' + artId + '.' });
    } catch { setMsg({ ok: false, text: 'Could not load that frame mask.' }); }
  };

  const holoAssets = getCustomAssets('holo_mask');
  const savedMasks = new Set(holoAssets.map((a) => a.name));
  const serverTs = new Map<string, number>();
  for (const a of holoAssets) {
    const raw = a.createdAt ?? 0;
    const ts = raw > 0 && raw < 1e12 ? raw * 1000 : raw;
    const base = a.name.includes('__frame__') ? a.name.split('__frame__')[0] : a.name.endsWith('__emboss') ? a.name.slice(0, -8) : a.name;
    if (ts > (serverTs.get(base) ?? 0)) serverTs.set(base, ts);
  }
  const localTs = readRecent();
  const layerOf = (artId: string) => {
    const holo = savedGloss(artId) !== 'auto' || getBaseFinish(artId) !== 'matte';
    const mask = !!getHoloMaskUrl(artId);
    const border = !!getSavedFrameFoil(artId);
    const emboss = !!getHoloEmbossUrl(artId);
    const any = holo || mask || border || emboss;
    const ts = Math.max(localTs[artId] ?? 0, serverTs.get(artId) ?? 0, any ? 1 : 0);
    return { holo, mask, border, emboss, any, ts };
  };
  const q = query.trim().toLowerCase();
  const list = entries.filter((e) => (!q || e.artId.toLowerCase().includes(q) || e.label.toLowerCase().includes(q) || e.tag.toLowerCase().includes(q)) && (!onlyMasked || !!getHoloMaskUrl(e.artId)));
  const isCompleted = (artId: string) => {
    const l = layerOf(artId);
    return l.holo && l.mask && l.border && l.emboss;
  };
  const isJf27 = (artId: string) => artId.endsWith('-JF27');
  const jf27List = list.filter((e) => isJf27(e.artId));
  const coverList = coverEntries.filter((e) => !q || e.artId.toLowerCase().includes(q) || e.label.toLowerCase().includes(q) || 'deck cover'.includes(q));
  const gcList = list.filter((e) => !isJf27(e.artId));
  const completedList = gcList.filter((e) => isCompleted(e.artId)).sort((a, b) => layerOf(b.artId).ts - layerOf(a.artId).ts);
  const recentList = gcList
    .filter((e) => layerOf(e.artId).any && !isCompleted(e.artId))
    .sort((a, b) => layerOf(b.artId).ts - layerOf(a.artId).ts);
  const todoList = gcList.filter((e) => !layerOf(e.artId).any);

  const renderPick = (e: Entry, showLayers: boolean) => {
    const l = layerOf(e.artId);
    return (
      <button type="button" key={e.artId} className="hme-pick" onClick={() => setSel(e)}>
        <ArtImg src={artOf(e.artId) ?? summonArt(e.artId)} alt="" loading="lazy" />
        <b>{e.label}</b>
        <small>{e.artId}{e.tag ? ' · ' + e.tag : ''}</small>
        {hasDevDraft(e.artId) && <small style={{ color: '#e86a0c', fontWeight: 700 }}>Dev draft</small>}
        {showLayers && (
          <span className="hme-layers" aria-label="Completed layers">
            <i className={l.holo ? 'on' : ''} title="Holo">H</i>
            <i className={l.mask ? 'on' : ''} title="Mask">M</i>
            <i className={l.border ? 'on' : ''} title="Border">B</i>
            <i className={l.emboss ? 'on' : ''} title="Emboss">E</i>
          </span>
        )}
      </button>
    );
  };


  const loadPresets = async () => {
    try {
      const res = await apiFetch<{ presets: CardStudioPreset[] }>('/api/admin/presets');
      setPresets(res.presets ?? []);
    } catch { /* ignore */ }
  };

  const openPresetsModal = () => {
    setPresetsOpen(true);
    void loadPresets();
  };

  const saveCurrentAsPreset = async () => {
    if (!sel || !presetName.trim()) return;
    setPresetBusy(true);
    try {
      const curHolo = mode === 'holo' ? gloss : savedGloss(sel.artId);
      const curFinish = mode === 'holo' ? baseFinish : getBaseFinish(sel.artId);
      const curBorder = isBorder
        ? { color: borderColor, darkText: borderDarkText }
        : borderSaved ? { color: borderSaved.color, darkText: Boolean(borderSaved.darkText) } : null;
      const hasEmboss = Boolean(embossUrl || getHoloEmbossUrl(sel.artId));
      const nextPreset: CardStudioPreset = {
        id: 'preset_' + Date.now().toString(36),
        name: presetName.trim().slice(0, 48),
        holo: curHolo,
        finish: curFinish,
        borderFoil: curBorder,
        emboss: hasEmboss ? { enabled: true, opts: { ...embossOpts } as unknown as Record<string, unknown>, flip: embossFlip } : null,
        updatedAt: new Date().toISOString(),
      };
      const nextList = [nextPreset, ...presets].slice(0, 40);
      const res = await apiFetch<{ presets: CardStudioPreset[] }>('/api/admin/presets', {
        method: 'PUT',
        body: JSON.stringify({ presets: nextList }),
      });
      setPresets(res.presets ?? nextList);
      setPresetName('');
      setMsg({ ok: true, text: 'Saved 4-layer preset "' + nextPreset.name + '"' });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Preset save failed' });
    } finally {
      setPresetBusy(false);
    }
  };

  const deletePreset = async (id: string) => {
    setPresetBusy(true);
    try {
      const nextList = presets.filter((p) => p.id !== id);
      const res = await apiFetch<{ presets: CardStudioPreset[] }>('/api/admin/presets', {
        method: 'PUT',
        body: JSON.stringify({ presets: nextList }),
      });
      setPresets(res.presets ?? nextList);
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Preset delete failed' });
    } finally {
      setPresetBusy(false);
    }
  };

  const applyPresetToCard = async (p: CardStudioPreset) => {
    if (!sel) return;
    setPresetBusy(true);
    setMsg(null);
    try {
      // Layer 1 & 2: Holo + Base Finish
      const targetHolo = (p.holo as Gloss) || 'auto';
      const targetFinish = (['matte', 'satin', 'gloss', 'none'].includes(p.finish ?? '') ? p.finish : 'matte') as BaseFinish;
      if (saveForDev) await saveGloss(targetHolo, targetFinish);
      else {
      setGloss(targetHolo);
      setBaseFinish(targetFinish);
      const isRainbow = targetHolo === 'rainbow-rare';
      const isCosmos = targetHolo === 'cosmos-holo';
      await apiFetch('/api/admin/holo-gloss', {
        method: 'PUT',
        body: JSON.stringify({
          cardId: sel.artId,
          gloss: targetHolo === 'auto' || isRainbow || isCosmos ? '' : targetHolo,
          secondaryGloss: BASE_FINISH_STORED[targetFinish],
        }),
      });
      if (isRainbow && !hasRainbowRare(sel.artId)) {
        await apiFetch('/api/admin/assets', { method: 'POST', body: JSON.stringify({ kind: 'holo_mask', name: sel.artId + '__rainbow', dataUrl: RAINBOW_MARKER_PNG }) });
      }
      if (!isRainbow) {
        for (const id of getRainbowRareIds(sel.artId)) await apiFetch('/api/admin/assets/' + encodeURIComponent(id), { method: 'DELETE' });
      }
      if (isCosmos && !hasCosmosHolo(sel.artId)) {
        await apiFetch('/api/admin/assets', { method: 'POST', body: JSON.stringify({ kind: 'holo_mask', name: sel.artId + '__cosmos', dataUrl: RAINBOW_MARKER_PNG }) });
      }
      if (!isCosmos) {
        for (const id of getCosmosHoloIds(sel.artId)) await apiFetch('/api/admin/assets/' + encodeURIComponent(id), { method: 'DELETE' });
      }
      }

      // Layer 3: Border Foil (re-tints this card's OWN border mask if present; never copies another card's mask)
      if (p.borderFoil) {
        setBorderColor(p.borderFoil.color);
        setBorderDarkText(Boolean(p.borderFoil.darkText));
        const existingFrame = getSavedFrameFoil(sel.artId);
        if (existingFrame?.maskUrl) {
          const img = await new Promise<HTMLImageElement>((res, rej) => {
            const el = new Image();
            el.crossOrigin = 'anonymous';
            el.onload = () => res(el);
            el.onerror = () => rej(new Error('Could not load existing border mask'));
            el.src = existingFrame.maskUrl;
          });
          const c = document.createElement('canvas');
          c.width = img.naturalWidth || W;
          c.height = img.naturalHeight || H;
          c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
          const dataUrl = c.toDataURL('image/png');
          const uploaded = await apiFetch<{ asset?: { id: string } }>('/api/admin/assets', {
            method: 'POST',
            body: JSON.stringify({ kind: 'holo_mask', name: nm(frameFoilName(sel.artId, p.borderFoil.color, Boolean(p.borderFoil.darkText))), dataUrl }),
          });
          for (const id of saveForDev ? layerAssetIds(sel.artId, 'frame', true) : [...layerAssetIds(sel.artId, 'frame', false), ...layerAssetIds(sel.artId, 'frame', true)]) {
            if (id !== uploaded.asset?.id) await apiFetch('/api/admin/assets/' + encodeURIComponent(id), { method: 'DELETE' });
          }
        }
      }

      // Layer 4: Emboss (ALWAYS adapts to target card's own holo mask; never removes embossing unless explicitly disabled)
      if (p.emboss && p.emboss.enabled === false) {
        await removeEmboss();
      } else if (p.emboss && p.emboss.enabled && p.emboss.opts) {
        const nextOpts = { ...embossOpts, ...(p.emboss.opts as Partial<EmbossOptions>) };
        const flip = Boolean(p.emboss.flip);
        let targetMask: HTMLCanvasElement | null = maskRef.current;
        if (isBorder) {
          const savedHoloMaskUrl = getHoloMaskUrl(sel.artId);
          const mc = document.createElement('canvas');
          mc.width = W; mc.height = H;
          const mctx = mc.getContext('2d')!;
          if (savedHoloMaskUrl) {
            try {
              const mimg = await new Promise<HTMLImageElement>((res, rej) => {
                const el = new Image(); el.crossOrigin = 'anonymous'; el.onload = () => res(el); el.onerror = rej; el.src = savedHoloMaskUrl;
              });
              mctx.drawImage(mimg, 0, 0, W, H);
            } catch {
              mctx.fillStyle = '#fff'; mctx.fillRect(0, 0, W, H);
            }
          } else {
            mctx.fillStyle = '#fff'; mctx.fillRect(0, 0, W, H);
          }
          targetMask = mc;
        }
        const plateUrl = generateEmbossPlate(targetMask, { ...nextOpts, flip });
        setEmbossOpts(nextOpts);
        setEmbossFlip(flip);
        setEmbossUrl(plateUrl);
        embossGenRef.current = true;
        await apiFetch('/api/admin/assets', { method: 'POST', body: JSON.stringify({ kind: 'holo_mask', name: nm(sel.artId + '__emboss'), dataUrl: plateUrl }) });
        if (!saveForDev) await delIds(layerAssetIds(sel.artId, 'emboss', true));
        for (const id of saveForDev ? layerAssetIds(sel.artId, 'eo', true) : [...layerAssetIds(sel.artId, 'eo', false), ...layerAssetIds(sel.artId, 'eo', true)]) await apiFetch('/api/admin/assets/' + encodeURIComponent(id), { method: 'DELETE' });
        const optsCode = encodeEmbossOpts(nextOpts);
        if (flip || optsCode) await apiFetch('/api/admin/assets', { method: 'POST', body: JSON.stringify({ kind: 'holo_mask', name: nm(embossExtraName(sel.artId, flip, optsCode)), dataUrl: RAINBOW_MARKER_PNG }) });
      }

      await refreshSiteData(true);
      bump((n) => n + 1);
      touchRecent(sel.artId);
      setPresetsOpen(false);
      setMsg({ ok: true, text: 'Applied preset "' + p.name + '" to ' + sel.artId });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Failed to apply preset' });
    } finally {
      setPresetBusy(false);
    }
  };

  if (!sel) return (
    <section className="adm-sec hme">
      <div className="adm-sec-head">
        <h3>{mode === 'holo' ? 'Holo Effects' : mode === 'emboss' ? 'Embossing' : isBorder ? 'Border Foil' : 'Masking'}</h3>
        {onSwitchMode && (
          <select
            className="pvp-input hme-mode-sel"
            aria-label="Switch Card Studio layer"
            value={mode}
            onChange={(e) => onSwitchMode(e.target.value as HoloEditorMode)}
          >
            <option value="holo">Holo</option>
            <option value="mask">Mask</option>
            <option value="border">Border</option>
            <option value="emboss">Emboss</option>
          </select>
        )}
      </div>
      <p className="hm-note">{mode === 'holo' ? 'Pick a card, choose its holo effect in the live preview, then save. Everyone sees it on their next load.' : mode === 'emboss' ? 'Pick a card, generate or upload its micro-emboss texture, then save. Saved emboss plates apply to that art across the whole site.' : isBorder ? 'Pick a card, select only its border frame with Wand / Paint Frame, choose the border color, then save. Border Foil uses its own mask, separate from foiling.' : 'Pick a card, cut out the parts that should not shine, then save. Saved masks apply to that art across the whole site.'}</p>
      <div className="adm-search-row">
        <input className="pvp-input" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search card name or ID…" />
        <button type="button" className={'hm-chip' + (onlyMasked ? ' on' : '')} aria-pressed={onlyMasked} onClick={() => setOnlyMasked((v) => !v)}>Masked</button>
      </div>
      <div className="hme-sec">
        <button type="button" className="hme-sec-head" aria-expanded={openSec.jf27} onClick={() => toggleSec('jf27')}>
          <span><i className="hme-chev">▸</i> Jump Festa '27 Scans</span>
          <b>{jf27List.length}</b>
        </button>
        {openSec.jf27 && (
          <div className="hme-grid">
            {jf27List.map((e) => renderPick(e, true))}
            {jf27List.length === 0 && <p className="hm-note">No Jump Festa '27 cards match.</p>}
          </div>
        )}
      </div>
      <div className="hme-sec">
        <button type="button" className="hme-sec-head" aria-expanded={openSec.covers} onClick={() => toggleSec('covers')}>
          <span><i className="hme-chev">▸</i> Deck Covers</span>
          <b>{coverList.length}</b>
        </button>
        {openSec.covers && (
          <div className="hme-grid">
            {coverList.map((e) => renderPick(e, true))}
            {coverList.length === 0 && <p className="hm-note">No deck covers match.</p>}
          </div>
        )}
      </div>
      {recentList.length > 0 && (
        <div className="hme-sec">
          <button type="button" className="hme-sec-head" aria-expanded={openSec.recent} onClick={() => toggleSec('recent')}>
            <span><i className="hme-chev">▸</i> Recently Edited</span>
            <b>{recentList.length}</b>
          </button>
          {openSec.recent && <div className="hme-slider-row">{recentList.map((e) => renderPick(e, true))}</div>}
        </div>
      )}
      <div className="hme-sec">
        <button type="button" className="hme-sec-head" aria-expanded={openSec.completed} onClick={() => toggleSec('completed')}>
          <span><i className="hme-chev">▸</i> Completed</span>
          <b>{completedList.length}</b>
        </button>
        {openSec.completed && (
          completedList.length > 0
            ? <div className="hme-grid">{completedList.map((e) => renderPick(e, true))}</div>
            : <p className="hm-note">No cards with all 4 layers yet.</p>
        )}
      </div>
      <div className="hme-sec">
        <button type="button" className="hme-sec-head" aria-expanded={openSec.todo} onClick={() => toggleSec('todo')}>
          <span><i className="hme-chev">▸</i> GenCon '26 — No Custom Layering</span>
          <b>{todoList.length}</b>
        </button>
        {openSec.todo && (
          <div className="hme-grid">
            {todoList.map((e) => renderPick(e, false))}
            {todoList.length === 0 && <p className="hm-note">{(recentList.length > 0 || completedList.length > 0) ? 'All matching cards have custom layering.' : 'No cards match.'}</p>}
          </div>
        )}
      </div>
    </section>
  );

  const selectTool = (t: Tool) => {
    if ((mode === 'mask' || eraseView) && tool === 'anchor' && t !== 'anchor') commitMaskLoop();
    if (isBorder && tool === 'anchor' && t !== 'anchor' && bandBase.current) { // keep the anchor band on the mask so brush/wand refine it
      bandBase.current = null; placedOrderRef.current = { out: [], in: [] };
      setLoops({ out: { pts: [], closed: false }, in: { pts: [], closed: false } }); setLoupe(null); setActiveAnchor(-1);
    } setTool(t); if (preview) setPreview(false); };
  const showEmboss = mode === 'emboss';
  const showGloss = mode === 'holo';

  return (
    <section className="hme-ws" aria-label="Holo Mask Editor">
      <header className="hme-bar">
        <button type="button" className="hm-chip hme-btn-sm" onClick={() => { if (eraseView) closeEmbossEraser(); setSel(null); }}>‹ Cards</button>
        <div className="hme-title">
          <b>{eraseView ? 'Emboss Eraser' : sel.label}</b>
          <small>{sel.artId}</small>
        </div>
        {onSwitchMode && (
          <select
            className="pvp-input hme-mode-sel"
            aria-label="Switch Card Studio layer"
            value={mode}
            onChange={(e) => { if (eraseView) closeEmbossEraser(); onSwitchMode(e.target.value as HoloEditorMode, sel.artId); }}
          >
            <option value="holo">Holo</option>
            <option value="mask">Mask</option>
            <option value="border">Border</option>
            <option value="emboss">Emboss</option>
          </select>
        )}
        {(mode === 'holo' || mode === 'border' || mode === 'emboss') && <button type="button" className="hm-chip hme-btn-sm" onClick={openPresetsModal}>Presets</button>}
        {eraseView && <button type="button" className="hm-chip hme-btn-sm" onClick={closeEmbossEraser}>← Back to Embossing</button>}
        {(mode === 'mask' || isBorder || eraseView) && !preview && <button type="button" className="hm-chip hme-btn-sm" disabled={!undoCount} onClick={undo}>Undo{undoCount ? ` (${undoCount})` : ''}</button>}
        {(mode === 'mask' || isBorder || eraseView) && <button type="button" className={'hm-chip hme-btn-sm' + (preview ? ' on' : '')} aria-pressed={preview} onClick={() => { if (eraseView && !preview) syncEraseFromMask(); setPreview((v) => !v); }}>{preview ? 'Edit' : 'Preview'}</button>}
      </header>

      <div className="hme-stage">
        {loading && <div className="hme-toast">Loading card…</div>}
        {!loading && msg && <button type="button" className={'hme-toast ' + (msg.ok ? 'ok' : 'err')} onClick={() => setMsg(null)} role="status">{msg.text}</button>}
        {preview
          ? <div className="hme-preview">
              <NarutoHoloCard active={!customPlace} card={sel.card} artId={sel.artId} maskOverrideUrl={mode === 'mask' ? previewUrl : undefined} embossOverrideUrl={mode === 'emboss' ? embossUrl : undefined} embossEraseOverrideUrl={mode === 'emboss' ? eraseUrl : undefined} borderFoilOverride={isBorder ? (borderPreviewUrl ? { maskUrl: borderPreviewUrl, color: borderColor, darkText: borderDarkText } : null) : undefined} glossOverride={mode === 'holo' ? gloss : undefined} baseFinishOverride={mode === 'holo' ? baseFinish : undefined}><img src={artOf(sel.artId) ?? summonArt(sel.artId)} alt="" /></NarutoHoloCard>
              {showEmboss && customPlace && (
                <div
                  className="hme-place-layer"
                  onPointerDown={(e) => { placeDragRef.current = true; e.currentTarget.setPointerCapture(e.pointerId); placeAtEvent(e, true); }}
                  onPointerMove={(e) => { if (placeDragRef.current) placeAtEvent(e, false); }}
                  onPointerUp={(e) => { if (placeDragRef.current) { placeDragRef.current = false; placeAtEvent(e, true); } }}
                  onPointerCancel={() => { placeDragRef.current = false; }}
                >
                  <span className="hme-place-hint">Tap or drag to place emboss</span>
                  <i
                    className="hme-place-pin"
                    style={{
                      left: `${(placePin?.x ?? embossOpts.centerX ?? 0.5) * 100}%`,
                      top: `${(placePin?.y ?? embossOpts.centerY ?? 0.46) * 100}%`,
                    }}
                  />
                </div>
              )}
            </div>
          : <div ref={vpRef} className="hme-viewport" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onPointerLeave={() => { setCur(null); if (wandPtr.current == null) setWandAim(null); }}>
            <canvas ref={viewRef} width={W} height={H} className="hme-canvas" style={{ transform: 'translate(' + view.x + 'px, ' + view.y + 'px) scale(' + view.s + ')', cursor: tool === 'pan' ? 'grab' : undefined }} />
            {(isBorder || mode === 'mask' || eraseView) && tool === 'anchor' && (loops.out.pts.length > 0 || loops.in.pts.length > 0) && (() => {
              const hr = 6 / view.s;
              const draw = (key: LoopKey, color: string) => {
                const l = loops[key];
                if (!l.pts.length) return null;
                const str = l.pts.map((a) => a.x + ',' + a.y).join(' '), active = key === loopKey;
                return <g key={key} opacity={active ? 1 : 0.8}>
                  {l.closed ? <polygon points={str} fill="none" stroke={color} strokeWidth={2 / view.s} /> : <polyline points={str} fill="none" stroke={color} strokeWidth={2 / view.s} />}
                  {!l.closed && l.pts.length >= 3 && <line x1={l.pts[l.pts.length - 1].x} y1={l.pts[l.pts.length - 1].y} x2={l.pts[0].x} y2={l.pts[0].y} stroke={color} strokeWidth={1 / view.s} strokeDasharray={(4 / view.s) + ' ' + (3 / view.s)} opacity={0.7} />}
                  {l.pts.map((a, i) => <g key={i}>
                    <circle cx={a.x} cy={a.y} r={active && i === activeAnchor ? hr * 1.35 : hr} fill={active && i === activeAnchor ? color : 'rgba(0,0,0,.3)'} stroke={active ? '#fff' : color} strokeWidth={(active && i === activeAnchor ? 2.5 : 1.75) / view.s} />
                    {i === 0 && !l.closed && l.pts.length >= 3 && <circle cx={a.x} cy={a.y} r={hr * 1.9} fill="none" stroke={color} strokeWidth={1.25 / view.s} />}
                  </g>)}
                </g>;
              };
              return <svg className="hme-anchors" viewBox={'0 0 ' + W + ' ' + H} style={{ transform: 'translate(' + view.x + 'px, ' + view.y + 'px) scale(' + view.s + ')' }} aria-hidden="true">
                {draw('out', mode === 'mask' && maskAnchorMode === 'restore' ? '#38bdf8' : '#e86a0c')}
                {isBorder && draw('in', '#38bdf8')}
              </svg>;
            })()}
            {loupe && (() => {
              const a = loops[loupe.key].pts[loupe.idx];
              if (!a) return null;
              const c = viewRef.current, vp = vpRef.current;
              let flip = false;
              if (c && vp) { const cr = c.getBoundingClientRect(), vr = vp.getBoundingClientRect(); flip = cr.left + (a.x / W) * cr.width - vr.left < vr.width / 2 && cr.top + (a.y / H) * cr.height - vr.top < vr.height / 2; }
              return <canvas ref={loupeRef} width={304} height={304} className={'hme-loupe ' + (loupe.key === 'in' || ((mode === 'mask' || eraseView) && maskAnchorMode === 'restore') ? 'in' : 'out') + (flip ? ' right' : '')} aria-hidden="true" />;
            })()}
            {!loupe && wandAim && tool === 'wand' && (() => {
              const c = viewRef.current, vp = vpRef.current;
              let flip = false, bx = 0, by = 0;
              if (c && vp) {
                const cr = c.getBoundingClientRect(), vr = vp.getBoundingClientRect();
                bx = cr.left + (wandAim.x / W) * cr.width - vr.left; by = cr.top + (wandAim.y / H) * cr.height - vr.top;
                flip = bx < vr.width / 2 && by < vr.height / 2;
              }
              return <>
                <canvas ref={loupeRef} width={304} height={304} className={'hme-loupe out' + (flip ? ' right' : '')} aria-hidden="true" />
                <i className="hme-wand-bubble" style={{ left: bx, top: by }} aria-hidden="true" />
              </>;
            })()}
            {cur && <>
              {cur.touch && brushOffset > 0 && <>
                <i className="hme-guide" style={{ left: cur.fx, top: cur.y, height: brushOffset }} />
                <i className="hme-finger" style={{ left: cur.fx, top: cur.fy }} />
              </>}
              <i className={'hme-reticle' + (tool === 'restore' ? ' restore' : '')} style={{ left: cur.x, top: cur.y, width: cur.d, height: cur.d }} />
            </>}
          </div>}
        {(mode === 'mask' || isBorder || eraseView) && !preview && <div className="hme-zoom-pill" role="group" aria-label="Zoom and tint">
          <button type="button" aria-label="Zoom out" disabled={view.s <= 1} onClick={() => stepZoom(-0.5)}>−</button>
          <button type="button" aria-label="Reset view" onClick={resetView}>{Math.round(view.s * 100)}%</button>
          <button type="button" aria-label="Zoom in" disabled={view.s >= 4} onClick={() => stepZoom(0.5)}>+</button>
          <i className="hme-pill-sep" aria-hidden="true" />
          <button type="button" className={tint ? 'on' : ''} aria-pressed={tint} onClick={() => setTint((v) => !v)}>Overlay</button>
        </div>}
      </div>

      <footer className="hme-dock">
        {isBorder && <div className="hme-ctx hme-border-colors" role="group" aria-label="Border color">
          <button type="button" className={'hme-swatch' + (borderColor === 'none' ? ' on' : '')} style={{ background: 'linear-gradient(135deg, #222 45%, #ff5252 46%, #ff5252 54%, #222 55%)' }} aria-label="No Glow (Remove Emboss Only)" aria-pressed={borderColor === 'none'} title="No Glow (Remove Emboss Only)" onClick={() => setBorderColor('none')} />
          {BORDER_COLORS.map(([name, hex]) => <button key={hex} type="button" className={'hme-swatch' + (borderColor === hex ? ' on' : '')} style={{ background: hex }} aria-label={name} aria-pressed={borderColor === hex} title={name} onClick={() => setBorderColor(hex)} />)}
          <input type="color" className="hme-swatch hme-swatch-custom" aria-label="Custom border color" value={borderColor === 'none' ? '#2aa8ff' : borderColor} onChange={(e) => setBorderColor(e.target.value)} />
          {borderColor !== 'none' && <span role="group" aria-label="Border text mode" style={{ display: 'inline-flex', gap: 4 }}>
            <button type="button" className={'hm-chip hme-btn-sm' + (!borderDarkText ? ' on' : '')} aria-pressed={!borderDarkText} onClick={() => setBorderDarkText(false)}>White Text</button>
            <button type="button" className={'hm-chip hme-btn-sm' + (borderDarkText ? ' on' : '')} aria-pressed={borderDarkText} onClick={() => setBorderDarkText(true)}>Black Text</button>
          </span>}
          <select className="pvp-input hme-sel" aria-label="Copy frame from card" value={copyFrom} onChange={(e) => void copyBorderFrom(e.target.value)}>
            <option value="">Copy frame from…</option>
            {entries.filter((e) => e.artId !== sel.artId && getSavedFrameFoil(e.artId)).map((e) => <option key={e.artId} value={e.artId}>{e.label} ({e.artId})</option>)}
          </select>
        </div>}
        {(mode === 'mask' || isBorder) && <div className="hme-ctx hme-tpl-row" role="group" aria-label="Mask templates">
          <select className="pvp-input hme-sel" aria-label="Load template" value={tplSel} disabled={!ready || !templates.length} onChange={(e) => void loadTemplate(e.target.value)}>
            <option value="">{templates.length ? 'Load template…' : 'No templates yet'}</option>
            {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <button type="button" className="hm-chip hme-btn-sm" disabled={busy || !ready} onClick={() => { setTplName(''); setTplModal(true); }}>Save Template</button>
          {tplSel && <button type="button" className="hm-chip danger hme-btn-sm" aria-label="Delete selected template" disabled={busy} onClick={() => void deleteTemplate()}>Delete</button>}
        </div>}
        {(mode === 'mask' || isBorder || eraseView) && <div className={'hme-tool-row hme-tool-row-5'} role="group" aria-label="Mask tools">
          {(mode === 'mask' || isBorder || eraseView) && <button type="button" className={'hm-chip' + (!showGloss && tool === 'cut' ? ' on' : '')} onClick={() => selectTool('cut')}>{eraseView ? 'Erase' : 'Cut'}</button>}
          {(mode === 'mask' || isBorder || eraseView) && <button type="button" className={'hm-chip' + (!showGloss && tool === 'restore' ? ' on' : '')} onClick={() => selectTool('restore')}>{isBorder ? 'Paint Frame' : 'Restore'}</button>}
          {(mode === 'mask' || isBorder || eraseView) && <button type="button" className={'hm-chip' + (tool === 'anchor' ? ' on' : '')} onClick={() => selectTool('anchor')}>Anchor</button>}
          <button type="button" className={'hm-chip' + (!showGloss && tool === 'wand' ? ' on' : '')} onClick={() => selectTool('wand')}>Wand</button>
          <button type="button" className={'hm-chip' + (!showGloss && tool === 'pan' ? ' on' : '')} onClick={() => selectTool('pan')}>Pan</button>
        </div>}

        {showEmboss && !eraseView ? (
          <div className="hme-ctx hme-ctx-emboss" role="group" aria-label="Micro-emboss generator">
            <select className="pvp-input hme-sel" aria-label="Emboss pattern" value={embossOpts.style} onChange={(e) => runEmboss({ ...embossOpts, style: e.target.value as EmbossStyle })}>
              {EMBOSS_STYLES.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
            </select>
            <label className="hme-slider"><span>Lines <b>{embossOpts.density}</b></span><input type="range" min={1} max={10} value={embossOpts.density} onChange={(e) => runEmboss({ ...embossOpts, density: +e.target.value })} /></label>
            <div className="hme-emboss-place-row">
              <button
                type="button"
                className={'hm-chip hme-btn-sm' + (!customPlace ? ' on' : '')}
                onClick={() => { setCustomPlace(false); setPlacePin(null); runEmboss(randomEmbossOptions(embossOpts)); }}
              >Random</button>
              <button
                type="button"
                className={'hm-chip hme-btn-sm' + (customPlace ? ' on' : '')}
                aria-pressed={customPlace}
                onClick={() => {
                  setCustomPlace((v) => {
                    const next = !v;
                    if (next) {
                      const cx = embossOpts.centerX ?? 0.5;
                      const cy = embossOpts.centerY ?? 0.46;
                      setPlacePin({ x: cx, y: cy });
                      if (embossOpts.centerX == null) runEmboss({ ...embossOpts, centerX: cx, centerY: cy });
                    }
                    return next;
                  });
                }}
              >{customPlace ? 'Done Placing' : 'Custom Place'}</button>
            </div>
            <div className="hme-emboss-tools">
              <button type="button" className={'hm-chip hme-btn-sm' + (embossFlip ? ' on' : '')} aria-pressed={embossFlip} disabled={!embossUrl} onClick={() => void flipEmbossDirection()}>Flip Direction</button>
              <button type="button" className={'hm-chip hme-btn-sm' + (eraseOn ? ' on' : '')} aria-pressed={eraseOn} disabled={!embossUrl} onClick={openEmbossEraser}>Eraser</button>
              <button type="button" className="hm-chip hme-btn-sm" disabled={!embossUrl} onClick={copyEmbossStyle}>Copy Style</button>
              <button type="button" className="hm-chip hme-btn-sm" disabled={!styleClip} onClick={() => void pasteEmbossStyle()}>Paste Style</button>
              {styleClip && <small className="hme-emboss-clip">Copied: {styleClip.label}</small>}
            </div>
          </div>
        ) : showGloss ? (
          <div className="hme-ctx hme-ctx-2col" role="group" aria-label="Base Card Finish and Foil Overlay">
            <label className="hme-slider"><span>Base Card Finish</span>
              <select className="pvp-input hme-sel" value={baseFinish} onChange={(e) => setBaseFinish(e.target.value as BaseFinish)}>
                {BASE_FINISH_OPTIONS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
              </select>
            </label>
            <label className="hme-slider"><span>Foil Overlay</span>
              <select className="pvp-input hme-sel" value={gloss} onChange={(e) => setGloss(e.target.value as Gloss)}>
                {GLOSS_OPTIONS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
              </select>
            </label>
          </div>
        ) : (mode === 'mask' || eraseView) && tool === 'anchor' ? (
          <div className="hme-ctx hme-anchor-ctx" role="group" aria-label="Mask anchor tool">
            <div className="hme-anchor-row">
              <button type="button" className={'hm-chip hme-btn-sm hme-loop-out' + (maskAnchorMode === 'cut' ? ' on' : '')} aria-pressed={maskAnchorMode === 'cut'} onClick={() => { setMaskAnchorMode('cut'); syncBand(); }}>Cut Out</button>
              <button type="button" className={'hm-chip hme-btn-sm hme-loop-in' + (maskAnchorMode === 'restore' ? ' on' : '')} aria-pressed={maskAnchorMode === 'restore'} onClick={() => { setMaskAnchorMode('restore'); syncBand(); }}>Restore</button>
              <button type="button" className="hm-chip hme-btn-sm" disabled={!loops.out.pts.length} onClick={undoLastAnchorPoint}>Undo Pt</button>
              <button type="button" className="hm-chip hme-btn-sm" disabled={!loops.out.pts.length} onClick={() => editLoop([], false)}>Clear</button>
              <button type="button" className="hm-chip hme-btn-sm" disabled={!loops.out.closed} onClick={commitMaskLoop}>New Loop</button>
            </div>
            <label className="hme-slider hme-anchor-offset"><span>Offset <b>{anchorOffset}px</b></span><input type="range" min={0} max={90} value={anchorOffset} onChange={(e) => setAnchorOffset(+e.target.value)} /></label>
          </div>
        ) : isBorder && tool === 'anchor' ? (
          <div className="hme-ctx hme-anchor-ctx" role="group" aria-label="Anchor tool">
            <div className="hme-anchor-row">
              {([['out', 'Outside'], ['in', 'Inside']] as Array<[LoopKey, string]>).map(([k, label]) => <button key={k} type="button" className={'hm-chip hme-btn-sm hme-loop-' + k + (loopKey === k ? ' on' : '')} aria-pressed={loopKey === k} onClick={() => setLoopKey(k)}>{label}{loops[k].closed ? ' ✓' : ''}</button>)}
              <button type="button" className="hm-chip hme-btn-sm" disabled={!loops[loopKey].pts.length} onClick={undoLastAnchorPoint}>Undo Pt</button>
              <button type="button" className="hm-chip hme-btn-sm" disabled={!loops[loopKey].pts.length} onClick={() => editLoop([], false)}>Clear</button>
            </div>
            <label className="hme-slider hme-anchor-offset"><span>Offset <b>{anchorOffset}px</b></span><input type="range" min={0} max={90} value={anchorOffset} onChange={(e) => setAnchorOffset(+e.target.value)} /></label>
          </div>
        ) : tool === 'wand' ? (
          <div className="hme-ctx hme-ctx-3col">
            <button type="button" className={'hm-chip hme-btn-sm' + (!wandRestores ? ' on' : '')} onClick={() => setWandRestores((v) => !v)}>{wandRestores ? (isBorder ? 'Add to Frame' : 'Restore') : (isBorder ? 'Cut from Frame' : 'Cut Out')}</button>
            <label className="hme-slider"><span>Tol <b>{tol}</b></span><input type="range" min={4} max={90} value={tol} onChange={(e) => setTol(+e.target.value)} /></label>
            <label className="hme-slider"><span>Feather <b>{feather}px</b></span><input type="range" min={0} max={12} value={feather} onChange={(e) => setFeather(+e.target.value)} /></label>
            <label className="hme-slider"><span>Offset <b>{anchorOffset}px</b></span><input type="range" min={0} max={90} value={anchorOffset} onChange={(e) => setAnchorOffset(+e.target.value)} /></label>
          </div>
        ) : tool === 'pan' ? (
          <div className="hme-ctx hme-ctx-pan">
            <label className="hme-slider"><span>Feather <b>{feather}px</b></span><input type="range" min={0} max={12} value={feather} onChange={(e) => setFeather(+e.target.value)} /></label>
            <button type="button" className="hm-chip hme-btn-sm" onClick={resetView}>Reset View</button>
          </div>
        ) : (
          <div className="hme-ctx hme-ctx-3col">
            <label className="hme-slider"><span>Size <b>{brush}px</b></span><input type="range" min={2} max={64} value={brush} onChange={(e) => setBrush(+e.target.value)} /></label>
            <label className="hme-slider"><span>Offset <b>{brushOffset}px</b></span><input type="range" min={0} max={80} value={brushOffset} onChange={(e) => { setBrushOffset(+e.target.value); setCur(null); }} /></label>
            <label className="hme-slider"><span>Feather <b>{feather}px</b></span><input type="range" min={0} max={12} value={feather} onChange={(e) => setFeather(+e.target.value)} /></label>
          </div>
        )}

        <div className="hme-ctx" role="group" aria-label="Save visibility" style={{ display: 'flex', gap: 6, alignItems: 'center', justifyContent: 'center' }}>
          <button type="button" className={'hm-chip hme-btn-sm' + (saveForDev ? ' on' : '')} aria-pressed={saveForDev} onClick={() => setSaveForDev(true)}>Save for Dev</button>
          <button type="button" className={'hm-chip hme-btn-sm' + (!saveForDev ? ' on' : '')} aria-pressed={!saveForDev} onClick={() => setSaveForDev(false)}>Save for Everyone</button>
          {hasDevDraft(sel.artId) && <small style={{ color: '#e86a0c', fontWeight: 700 }}>Dev draft</small>}
        </div>
        <div className="hme-act-row">
          {isBorder ? (
            <>
              <button type="button" className="hm-chip hme-btn-sm" onClick={invert}>Invert</button>
              <button type="button" className="hm-chip hme-btn-sm" onClick={reset}>Clear</button>
              <button type="button" className="hm-chip danger hme-btn-sm" disabled={busy || !borderSaved} onClick={() => void removeBorder()}>Remove</button>
              <button type="button" className="btn hme-save" disabled={busy || !ready} onClick={() => void saveBorder()}>Save Border Foil</button>
            </>
          ) : eraseView ? (
            <>
              <button type="button" className="hm-chip hme-btn-sm" onClick={invert}>Invert</button>
              <button type="button" className="hm-chip hme-btn-sm" onClick={reset}>Clear</button>
              <button type="button" className="hm-chip hme-btn-sm" onClick={closeEmbossEraser}>Done</button>
              <button type="button" className="btn hme-save" disabled={busy || !embossUrl} onClick={() => void saveEmboss()}>Save Emboss</button>
            </>
          ) : showEmboss ? (
            <>
              <input ref={embossFileRef} type="file" accept="image/png,image/webp" hidden onChange={(e) => { onEmbossUpload(e.target.files?.[0]); e.target.value = ''; }} />
              <button type="button" className={'hm-chip hme-btn-sm' + ((embossOpts.zone ?? 'both') !== 'both' ? ' on' : '')} onClick={() => {
                const order: EmbossZone[] = ['both', 'holo', 'cutout'];
                const next = order[(order.indexOf(embossOpts.zone ?? 'both') + 1) % order.length];
                runEmboss({ ...embossOpts, zone: next });
              }}>{embossOpts.zone === 'holo' ? 'Holo Only' : embossOpts.zone === 'cutout' ? 'Cutout Only' : 'Full Card'}</button>
              <button type="button" className="hm-chip hme-btn-sm" onClick={() => embossFileRef.current?.click()}>Upload</button>
              <button type="button" className="hm-chip danger hme-btn-sm" disabled={busy || (!embossUrl && !getSavedHoloEmbossIds(sel.artId).length)} onClick={() => void removeEmboss()}>Remove</button>
              <button type="button" className="btn hme-save" disabled={busy || !embossUrl || (!embossDirty && !eraseDirty && !!getSavedHoloEmbossIds(sel.artId).length)} onClick={() => void saveEmboss()}>Save Emboss</button>
            </>
          ) : showGloss ? (
            <>
              <button type="button" className="hm-chip danger hme-btn-sm" disabled={busy || (savedGloss(sel.artId) === 'auto' && getBaseFinish(sel.artId) === 'matte')} onClick={() => { setGloss('auto'); setBaseFinish('matte'); void saveGloss('auto', 'matte'); }}>Reset</button>
              <button type="button" className="btn hme-save" disabled={busy || !glossChanged} onClick={() => void saveGloss()}>Save Holo</button>
            </>
          ) : (
            <>
              <button type="button" className="hm-chip hme-btn-sm on" disabled={busy || !ready} onClick={() => void autoCutout()}>Auto</button>
              <button type="button" className="hm-chip hme-btn-sm" onClick={invert}>Invert</button>
              <button type="button" className="hm-chip hme-btn-sm" onClick={reset}>Reset</button>
              {savedMasks.has(sel.artId) && <button type="button" className="hm-chip danger hme-btn-sm" disabled={busy} onClick={() => void remove()}>Remove</button>}
              <button type="button" className="btn hme-save" disabled={busy || !ready} onClick={() => void save()}>Save Mask</button>
            </>
          )}
        </div>
      </footer>
      {tplModal && <div className="hme-tpl-overlay" role="dialog" aria-modal="true" aria-label="Save template" onPointerDown={(e) => { if (e.target === e.currentTarget) setTplModal(false); }}>
        <form className="hme-tpl-modal" onSubmit={(e) => { e.preventDefault(); void saveTemplate(); }}>
          <b>Save {isBorder ? 'Border Foil' : 'Cutout Mask'} Template</b>
          <input className="pvp-input" autoFocus maxLength={30} placeholder="Template name" aria-label="Template name" value={tplName} onChange={(e) => setTplName(e.target.value)} />
          {templates.some((t) => t.name === tplName.trim()) && <small>A template with this name exists and will be replaced.</small>}
          <div className="hme-tpl-acts">
            <button type="button" className="hm-chip hme-btn-sm" onClick={() => setTplModal(false)}>Cancel</button>
            <button type="submit" className="btn hme-save" disabled={busy || !tplName.trim()}>Save</button>
          </div>
        </form>
      </div>}
          {presetsOpen && createPortal(
        <div className="scrim hm-scrim" onClick={() => setPresetsOpen(false)}>
          <div className="hm-sheet adm-preset-modal" role="dialog" aria-modal="true" aria-label="Card Studio 4-Layer Presets" onClick={(e) => e.stopPropagation()}>
            <div className="adm-sec-head">
              <h3>4-Layer Presets</h3>
              <button type="button" className="hm-chip" onClick={() => setPresetsOpen(false)}>Close</button>
            </div>
            <p className="hm-note">Save Holo + Base Finish + Border Foil + Emboss settings and apply them to any card in one tap. Cutout masks are never copied.</p>
            <div className="adm-search-row">
              <input className="pvp-input" type="text" maxLength={48} value={presetName} onChange={(e) => setPresetName(e.target.value)} placeholder="Preset name (e.g. Gold Rare)" />
              <button type="button" className="hm-chip on" disabled={presetBusy || !presetName.trim()} onClick={() => void saveCurrentAsPreset()}>Save Current</button>
            </div>
            <div className="adm-list">
              {presets.map((p) => (
                <div key={p.id} className="adm-row">
                  <div className="adm-row-main">
                    <b>{p.name}</b>
                    <small>
                      {[
                        p.holo ? 'Holo: ' + p.holo : '',
                        p.finish ? 'Finish: ' + p.finish : '',
                        p.borderFoil ? 'Border: ' + p.borderFoil.color : '',
                        p.emboss?.enabled ? 'Emboss' : '',
                      ].filter(Boolean).join(' · ') || 'Custom layers'}
                    </small>
                  </div>
                  <div className="adm-row-acts">
                    <button type="button" className="hm-chip on" disabled={presetBusy} onClick={() => void applyPresetToCard(p)}>Apply</button>
                    <button type="button" className="hm-chip set-danger" disabled={presetBusy} onClick={() => void deletePreset(p.id)}>Delete</button>
                  </div>
                </div>
              ))}
              {presets.length === 0 && <p className="hm-note">No saved presets yet.</p>}
            </div>
          </div>
        </div>,
        document.body
      )}
    </section>
  );
}
