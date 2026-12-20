import { lazy, Suspense, useEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import type { CardData } from '../../../data/cards';
import { chaseTier } from '../RarityDemo';
import { getHoloMaskUrl, getHoloEmbossUrl, getHoloGlossOverride, getHoloSecondaryGlossOverride, isGoldHoloId } from '../lib/art';
import { subscribeSiteData } from '../lib/siteConfig';
import { isHolospotFinish, type HolospotFinish } from './holospotFinishes';

// three + holospot load only when a hero card with a holospot finish is opened.
const HolospotFoilLayer = lazy(() => import('./HolospotFoilLayer'));

export type HoloRarity = 'common' | 'rare' | 'super-rare' | 'secret-rare';

/** Map database rarity (+ displayed art id for Alt / Manga Alt skins) to a holo finish. Data is never modified. */
export function resolveHoloRarity(card?: CardData | null, displayArtId?: string): HoloRarity {
  const tier = chaseTier(displayArtId ?? card?.id ?? '');
  if (card?.rarity === 'P' || tier === 'alt' || tier === 'manga') return 'secret-rare';
  if (card?.rarity === 'SR' || card?.rarity === 'L' || card?.type === 'ex_character') return 'super-rare';
  if (card?.rarity === 'R') return 'rare';
  return 'common'; // C, SB, null / unknown, base SAMPLE-11 / SAMPLE-12
}


const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const REST: Record<string, string> = {
  '--pointer-x': '50%', '--pointer-y': '50%', '--pointer-from-center': '0', '--pointer-from-top': '0.5', '--pointer-from-left': '0.5',
  '--rotate-x': '0deg', '--rotate-y': '0deg', '--background-x': '50%', '--background-y': '50%',
};

function apply(el: HTMLElement, px: number, py: number) {
  const s = el.style;
  s.setProperty('--pointer-x', (px * 100).toFixed(2) + '%');
  s.setProperty('--pointer-y', (py * 100).toFixed(2) + '%');
  s.setProperty('--pointer-from-center', Math.min(1, Math.hypot(px - 0.5, py - 0.5) * 2).toFixed(3));
  s.setProperty('--pointer-from-top', py.toFixed(3));
  s.setProperty('--pointer-from-left', px.toFixed(3));
  s.setProperty('--rotate-x', clamp((0.5 - py) * 32, -16, 16).toFixed(2) + 'deg');
  s.setProperty('--rotate-y', clamp((px - 0.5) * 32, -16, 16).toFixed(2) + 'deg');
  s.setProperty('--background-x', (37 + px * 26).toFixed(2) + '%');
  s.setProperty('--background-y', (37 + py * 26).toFixed(2) + '%');
}

// Inverted copies of holo masks (alpha flipped), generated once per mask URL on an offscreen canvas.
// iOS Safari ignores mask-composite, so the secondary gloss uses a real inverted single-layer mask image.
const invertedMasks = new Map<string, string>();
function useInvertedMaskUrl(maskUrl: string | undefined, enabled: boolean): string | undefined {
  const [, bump] = useState(0);
  useEffect(() => {
    if (!enabled || !maskUrl || invertedMasks.has(maskUrl)) return;
    let alive = true;
    (async () => {
      try {
        let src = maskUrl;
        if (/^https?:/i.test(maskUrl)) { // fetch as blob so cross-origin API masks never taint the canvas
          const res = await fetch(maskUrl, { mode: 'cors' });
          if (res.ok) src = URL.createObjectURL(await res.blob());
        }
        const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error('mask load failed')); i.src = src; });
        const c = document.createElement('canvas');
        c.width = img.naturalWidth; c.height = img.naturalHeight;
        const ctx = c.getContext('2d')!;
        ctx.drawImage(img, 0, 0);
        const px = ctx.getImageData(0, 0, c.width, c.height), d = px.data;
        for (let i = 0; i < d.length; i += 4) { d[i] = 255; d[i + 1] = 255; d[i + 2] = 255; d[i + 3] = 255 - d[i + 3]; }
        ctx.putImageData(px, 0, 0);
        invertedMasks.set(maskUrl, c.toDataURL('image/png'));
        if (alive) bump((n) => n + 1);
      } catch { /* leave secondary gloss hidden rather than unmasked */ }
    })();
    return () => { alive = false; };
  }, [maskUrl, enabled]);
  return enabled && maskUrl ? invertedMasks.get(maskUrl) : undefined;
}

/** poke-holo style wrapper: tracks mouse hover / touch drag into CSS vars that drive the tilt + shine/glare layers.
 *  Bounds are measured once per interaction and pointer moves are coalesced to one style write per animation frame. */
export function NarutoHoloCard({ card, artId, rarity, active, className, style, children, maskOverrideUrl, embossOverrideUrl, glossOverride, secondaryGlossOverride }:
  { card?: CardData | null; artId?: string; rarity?: HoloRarity; active?: boolean; className?: string; style?: CSSProperties; children: ReactNode; maskOverrideUrl?: string | null; embossOverrideUrl?: string | null; glossOverride?: HoloRarity | HolospotFinish | 'gold-holo' | 'auto'; secondaryGlossOverride?: HoloRarity | null }) {
  // Re-render when admin site data (masks, gloss overrides) refreshes.
  const [, bumpSite] = useState(0);
  useEffect(() => subscribeSiteData(() => bumpSite((n) => n + 1)), []);
  const adminGloss = glossOverride ?? getHoloGlossOverride(artId ?? card?.id ?? '');
  // Holospot WebGL finishes render only on the active hero card; elsewhere they fall back to the CSS secret-rare shimmer.
  const holospot = isHolospotFinish(adminGloss) ? adminGloss : undefined;
  const gold = !holospot && (adminGloss === 'gold-holo' || ((!adminGloss || adminGloss === 'auto') && isGoldHoloId(artId)));
  const effId = (artId ?? card?.id ?? '').toUpperCase();
  const lowName = (card?.name?.en ?? '').toLowerCase();
  const isNaruto = effId.startsWith('ST01-001') || effId.includes('NARUTO') || lowName.includes('naruto');
  const isSasuke = effId.startsWith('ST02-001') || effId.includes('SASUKE') || lowName.includes('sasuke');
  const monogramUrl = gold
    ? (isNaruto ? import.meta.env.BASE_URL + 'assets/foil/konoha-monogram.png'
      : isSasuke ? import.meta.env.BASE_URL + 'assets/foil/rogue-monogram.png'
      : undefined)
    : undefined;
  const gloss = holospot || gold ? 'secret-rare' as HoloRarity : adminGloss && adminGloss !== 'auto' && ['common', 'rare', 'super-rare', 'secret-rare'].includes(adminGloss) ? (adminGloss as HoloRarity) : undefined;
  const ref = useRef<HTMLDivElement>(null);
  // maskOverrideUrl: undefined = look up saved/static mask; null = force no mask; string = unsaved editor preview.
  const maskUrl = maskOverrideUrl === undefined ? getHoloMaskUrl(artId ?? card?.id ?? '') : maskOverrideUrl ?? undefined;
  const embossUrl = embossOverrideUrl === undefined ? getHoloEmbossUrl(artId ?? card?.id ?? '') : embossOverrideUrl ?? undefined;
  // Secondary gloss paints only the excluded (transparent) part of the mask, via an inverted two-layer mask.
  const secRaw = secondaryGlossOverride === undefined ? getHoloSecondaryGlossOverride(artId ?? card?.id ?? '') : secondaryGlossOverride;
  const secondary = maskUrl && secRaw && ['rare', 'super-rare', 'secret-rare'].includes(secRaw) ? secRaw : undefined;
  const invertedMaskUrl = useInvertedMaskUrl(maskUrl, !!maskUrl);
  const rect = useRef<DOMRect | null>(null);
  const pt = useRef({ x: 0, y: 0 });
  const raf = useRef(0);

  const cancel = () => { if (raf.current) cancelAnimationFrame(raf.current); raf.current = 0; };
  useEffect(() => cancel, []);

  const flush = () => {
    raf.current = 0;
    const el = ref.current, r = rect.current;
    if (!el || !r || !r.width || !r.height) return;
    el.classList.add('is-interacting');
    apply(el, clamp((pt.current.x - r.left) / r.width, 0, 1), clamp((pt.current.y - r.top) / r.height, 0, 1));
  };
  const queue = (e: RPointerEvent<HTMLDivElement>) => {
    pt.current = { x: e.clientX, y: e.clientY };
    if (!raf.current) raf.current = requestAnimationFrame(flush);
  };
  /** Start of an interaction: measure the untilted bounds once. */
  const begin = (e: RPointerEvent<HTMLDivElement>) => {
    const el = ref.current!;
    if (!rect.current || !el.classList.contains('is-interacting')) {
      const r = el.getBoundingClientRect();
      // The wrapper is centered in its container, so undo any hover scale to get the flat box.
      const w = el.offsetWidth || r.width, h = el.offsetHeight || r.height;
      rect.current = new DOMRect(r.left + (r.width - w) / 2, r.top + (r.height - h) / 2, w, h);
    }
    queue(e);
  };
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    // Touch: only tilt while pressed, so vertical swipes still scroll the grid.
    if (e.pointerType === 'mouse' || ref.current!.classList.contains('is-interacting')) queue(e);
  };
  const down = (e: RPointerEvent<HTMLDivElement>) => {
    if (active && e.pointerType !== 'mouse') { // grid cards: no capture, so scrolling still works
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* capture unsupported */ }
    }
    begin(e);
  };
  const settle = () => {
    const el = ref.current;
    cancel();
    rect.current = null;
    if (!el) return;
    el.classList.remove('is-interacting');
    for (const [k, v] of Object.entries(REST)) el.style.setProperty(k, v);
  };
  const release = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (e.pointerType !== 'mouse') settle();
  };

  return (
    <div ref={ref} className={'naruto-holo-card' + (active ? ' is-active' : '') + (maskUrl ? ' has-shine-mask' : '') + (className ? ' ' + className : '')}
      style={monogramUrl ? ({ ...style, '--gold-monogram': `url("${monogramUrl}")` } as CSSProperties) : style}
      data-rarity={gloss ?? rarity ?? resolveHoloRarity(card, artId)} data-foil={gold ? 'gold-holo' : undefined} data-swirl={monogramUrl ? 'monogram' : undefined}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') begin(e); }} onPointerMove={move} onPointerDown={down}
      onPointerLeave={(e) => { if (!e.currentTarget.hasPointerCapture?.(e.pointerId)) settle(); }}
      onPointerUp={release} onPointerCancel={release}>
      {children}
      {holospot && active && <Suspense fallback={null}><HolospotFoilLayer finish={holospot} maskUrl={maskUrl} /></Suspense>}
      {embossUrl && <i className="card__emboss" aria-hidden="true" style={{ WebkitMaskImage: `url("${embossUrl}")`, maskImage: `url("${embossUrl}")` }} />}
      <i className="card__shine" aria-hidden="true" style={maskUrl ? { WebkitMaskImage: `url("${maskUrl}")`, maskImage: `url("${maskUrl}")` } : undefined} />
      {gold && <i className="card__gold-sweep" aria-hidden="true" style={maskUrl ? { WebkitMaskImage: `url("${maskUrl}")`, maskImage: `url("${maskUrl}")` } : undefined} />}
      {secondary && invertedMaskUrl && <i className="card__shine card__shine--secondary" data-secondary-rarity={secondary} aria-hidden="true"
        style={{ maskImage: 'url("' + invertedMaskUrl + '")', WebkitMaskImage: 'url("' + invertedMaskUrl + '")', maskSize: '100% 100%', WebkitMaskSize: '100% 100%', maskRepeat: 'no-repeat', WebkitMaskRepeat: 'no-repeat' }} />}
      {maskUrl ? (
        <>
          <i className="card__glare card__glare--gloss" aria-hidden="true" style={{ WebkitMaskImage: `url("${maskUrl}")`, maskImage: `url("${maskUrl}")` }} />
          {invertedMaskUrl && <i className="card__glare card__glare--matte" aria-hidden="true" style={{ WebkitMaskImage: `url("${invertedMaskUrl}")`, maskImage: `url("${invertedMaskUrl}")` }} />}
        </>
      ) : (
        <i className="card__glare" aria-hidden="true" />
      )}
    </div>
  );
}
