import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import type { CardData } from '../../../data/cards';
import { chaseTier } from '../RarityDemo';
import { getHoloMaskUrl, getHoloEmbossUrl, getHoloGlossOverride, getBaseFinish, getSavedFrameFoil, isGoldHoloId, type BaseFinish } from '../lib/art';
import { subscribeSiteData } from '../lib/siteConfig';
import { buildUnifiedEmboss, getCachedUnifiedEmboss, buildArtMaskMinusBorder, getCachedArtMaskMinusBorder } from '../lib/embossEdgeStroke';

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

const lastApplied = new WeakMap<HTMLElement, string>();
function apply(el: HTMLElement, px: number, py: number) {
  const key = px.toFixed(4) + ',' + py.toFixed(4);
  if (lastApplied.get(el) === key && el.classList.contains('is-interacting')) return; // identical position: skip redundant style writes
  lastApplied.set(el, key);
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
    // Uncached: wait until the preview pull-up animation (~280ms) settles before baking.
    const t = setTimeout(() => {
      let job = invertedPending.get(maskUrl);
      if (!job) {
        job = buildInvertedMask(maskUrl);
        invertedPending.set(maskUrl, job);
      }
      job.then(() => { if (alive) bump((n) => n + 1); }, () => {});
    }, 320);
    return () => { alive = false; clearTimeout(t); };
  }, [maskUrl, enabled]);
  return enabled && maskUrl ? invertedMasks.get(maskUrl) : undefined;
}

const invertedPending = new Map<string, Promise<void>>();
const DELAY = 320; // ms after mount: past the ~280ms preview pull-up animation
async function buildInvertedMask(maskUrl: string): Promise<void> {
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
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.globalCompositeOperation = 'destination-out'; // native: white alpha becomes 255 - mask alpha
        ctx.drawImage(img, 0, 0);
        const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png')); // blob URL: cheap for iOS to decode vs base64
        invertedMasks.set(maskUrl, blob ? URL.createObjectURL(blob) : c.toDataURL('image/png'));
  } catch { /* leave secondary gloss hidden rather than unmasked */ }
  finally { invertedPending.delete(maskUrl); }
}

function useUnifiedEmbossUrl(embossUrl: string | undefined, maskUrl: string | undefined, borderMaskUrl: string | undefined, defer: boolean): string | undefined {
  const [, bump] = useState(0);
  useEffect(() => {
    if (!embossUrl || getCachedUnifiedEmboss(embossUrl, maskUrl, borderMaskUrl)) return;
    let alive = true;
    const run = () => { void buildUnifiedEmboss(embossUrl, maskUrl, borderMaskUrl).then(() => { if (alive) bump((n) => n + 1); }).catch(() => {}); };
    // Grid thumbnails: wait for idle so opening a gallery doesn't run dozens of canvas composites at once (plain emboss shows meanwhile).
    let cancelIdle = () => {};
    if (defer && !getCachedUnifiedEmboss(embossUrl, maskUrl, borderMaskUrl)) {
      if (typeof requestIdleCallback === 'function') { const id = requestIdleCallback(run, { timeout: 1500 }); cancelIdle = () => cancelIdleCallback(id); }
      else { const id = setTimeout(run, 200); cancelIdle = () => clearTimeout(id); }
    } else { const id = setTimeout(run, DELAY); cancelIdle = () => clearTimeout(id); } // active preview: bake after the pull-up animation settles
    return () => { alive = false; cancelIdle(); };
  }, [embossUrl, maskUrl, borderMaskUrl, defer]);
  return embossUrl ? getCachedUnifiedEmboss(embossUrl, maskUrl, borderMaskUrl) : undefined;
}

/** Single pre-baked art-foil mask (cutout minus border) so gold/foil layers avoid per-frame double-mask compositing. */
function useArtMaskMinusBorder(maskUrl: string | undefined, borderMaskUrl: string | undefined, defer: boolean): string | undefined {
  const [, bump] = useState(0);
  useEffect(() => {
    if (!borderMaskUrl || getCachedArtMaskMinusBorder(maskUrl, borderMaskUrl)) return;
    let alive = true;
    const run = () => { void buildArtMaskMinusBorder(maskUrl, borderMaskUrl).then(() => { if (alive) bump((n) => n + 1); }); };
    let cancelIdle = () => {};
    if (defer) {
      if (typeof requestIdleCallback === 'function') { const id = requestIdleCallback(run, { timeout: 1500 }); cancelIdle = () => cancelIdleCallback(id); }
      else { const id = setTimeout(run, 200); cancelIdle = () => clearTimeout(id); }
    } else { const id = setTimeout(run, DELAY + 120); cancelIdle = () => clearTimeout(id); } // active preview: bake after the pull-up animation settles
    return () => { alive = false; cancelIdle(); };
  }, [maskUrl, borderMaskUrl, defer]);
  return borderMaskUrl ? getCachedArtMaskMinusBorder(maskUrl, borderMaskUrl) : undefined;
}

/** poke-holo style wrapper: tracks mouse hover / touch drag into CSS vars that drive the tilt + shine/glare layers.
 *  Bounds are measured once per interaction and pointer moves are coalesced to one style write per animation frame. */
export type ChromeColorway =
  | 'platinum'
  | 'rose-gold'
  | 'crimson-ruby'
  | 'rinnegan-violet'
  | 'chidori-sapphire'
  | 'imperial-jade'
  | 'obsidian-black';

/** Maps live server-whitelisted gloss keys to colored-chrome colorway shaders (zero worker redeploy needed). */
export const CHROME_STORAGE_TO_COLORWAY: Record<string, ChromeColorway> = {
  'holospot-silver-shatter': 'platinum',
  'holospot-prism': 'rose-gold',
  'holospot-sunburst': 'crimson-ruby',
  'holospot-nebula': 'rinnegan-violet',
  'holospot-vortex': 'chidori-sapphire',
  'holospot-sparkle': 'imperial-jade',
  'holospot-gold-shatter': 'obsidian-black',
};

export function NarutoHoloCard({ card, artId, rarity, active, className, style, children, maskOverrideUrl, embossOverrideUrl, glossOverride, chromeOverride, baseFinishOverride, borderFoilOverride }:
  { card?: CardData | null; artId?: string; rarity?: HoloRarity; active?: boolean; className?: string; style?: CSSProperties; children: ReactNode; maskOverrideUrl?: string | null; embossOverrideUrl?: string | null; glossOverride?: HoloRarity | 'gold-holo' | string | 'auto'; chromeOverride?: ChromeColorway | null; baseFinishOverride?: BaseFinish; borderFoilOverride?: { maskUrl: string; color: string; darkText?: boolean } | null }) {
  // Re-render when admin site data (masks, gloss overrides) refreshes.
  const [, bumpSite] = useState(0);
  useEffect(() => subscribeSiteData(() => bumpSite((n) => n + 1)), []);
  const adminGloss = glossOverride ?? getHoloGlossOverride(artId ?? card?.id ?? '');
  const chromeColorway: ChromeColorway | undefined = chromeOverride ?? (adminGloss && adminGloss !== 'auto' ? CHROME_STORAGE_TO_COLORWAY[adminGloss] : undefined);
  const gold = !chromeOverride && (adminGloss === 'gold-holo' || ((!adminGloss || adminGloss === 'auto') && isGoldHoloId(artId)));
  const effId = (artId ?? card?.id ?? '').toUpperCase();
  const lowName = (card?.name?.en ?? '').toLowerCase();
  const swirlKind = gold
    ? (effId.startsWith('ST01-001') || effId.includes('NARUTO') || lowName.includes('naruto') ? 'konoha'
      : effId.startsWith('ST02-001') || effId.includes('SASUKE') || lowName.includes('sasuke') ? 'rogue'
      : effId.startsWith('ST03-001') || effId.includes('GAARA') || lowName.includes('gaara') ? 'gaara'
      : undefined)
    : undefined;
  const gloss = (gold || chromeColorway) ? 'secret-rare' as HoloRarity : adminGloss && adminGloss !== 'auto' && ['common', 'rare', 'super-rare', 'secret-rare'].includes(adminGloss) ? (adminGloss as HoloRarity) : undefined;
  const ref = useRef<HTMLDivElement>(null);
  // maskOverrideUrl: undefined = look up saved/static mask; null = force no mask; string = unsaved editor preview.
  const maskUrl = maskOverrideUrl === undefined ? getHoloMaskUrl(artId ?? card?.id ?? '') : maskOverrideUrl ?? undefined;
  // Layer 3 Border Foil: own mask + single color, independent of the art foil mask.
  const borderFoil = borderFoilOverride === undefined ? getSavedFrameFoil(artId ?? card?.id ?? '') : borderFoilOverride;
  const embossUrl = embossOverrideUrl === undefined ? getHoloEmbossUrl(artId ?? card?.id ?? '') : embossOverrideUrl ?? undefined;
  // Base Card Finish: independent of the foil. Masked cards with a foil keep the foiled region crisp/glossy, so the
  // finish paints only the excluded (cut-out) part via an inverted mask; otherwise it covers the whole base card.
  const baseFinish = baseFinishOverride ?? getBaseFinish(artId ?? card?.id ?? '');
  const tier = gloss ?? rarity ?? resolveHoloRarity(card, artId);
  const foilOn = gold || !!chromeColorway || tier !== 'common';
  const finishExcludedOnly = !!maskUrl && foilOn;
  const invertedMaskUrl = useInvertedMaskUrl(maskUrl, !!maskUrl);
  const unifiedEmbossUrl = useUnifiedEmbossUrl(embossUrl, maskUrl, borderFoil?.maskUrl, !active);
  const artBorderUrl = borderFoil && borderFoil.color !== 'none' ? borderFoil.maskUrl : undefined;
  const bakedArtMaskUrl = useArtMaskMinusBorder(maskUrl, artBorderUrl, !active);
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
    <div ref={ref} className={'naruto-holo-card' + (active ? ' is-active' : '') + (maskUrl ? ' has-shine-mask' : '') + (className ? ' ' + className : '')} style={style}
      data-rarity={gloss ?? rarity ?? resolveHoloRarity(card, artId)} data-foil={gold ? 'gold-holo' : chromeColorway ? 'chrome' : undefined} data-chrome={chromeColorway} data-base-finish={baseFinish} data-swirl={swirlKind}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') begin(e); }} onPointerMove={move} onPointerDown={down}
      onPointerLeave={(e) => { if (!e.currentTarget.hasPointerCapture?.(e.pointerId)) settle(); }}
      onPointerUp={release} onPointerCancel={release}>
      {children}
      {(!finishExcludedOnly || invertedMaskUrl) && (
        <i className={'card__base-finish card__base-finish--' + baseFinish} aria-hidden="true"
          style={finishExcludedOnly ? { WebkitMaskImage: `url("${invertedMaskUrl}")`, maskImage: `url("${invertedMaskUrl}")` } : undefined} />
      )}
      {(() => {
        const borderGlow = borderFoil && borderFoil.color !== 'none' ? borderFoil : null;
        const artCut = borderGlow && !bakedArtMaskUrl ? ' card__cut-border' : '';
        const artMask = borderGlow && bakedArtMaskUrl ? `url("${bakedArtMaskUrl}")` : borderGlow
          ? `${maskUrl ? `url("${maskUrl}")` : 'linear-gradient(#fff, #fff)'}, url("${borderGlow.maskUrl}")`
          : maskUrl ? `url("${maskUrl}")` : undefined;
        const artStyle = artMask ? { WebkitMaskImage: artMask, maskImage: artMask } : undefined;
        return (
          <>
            {chromeColorway && <i className={'card__chrome-tint' + artCut} aria-hidden="true" style={artStyle} />}
            <i className={'card__shine' + artCut} aria-hidden="true" style={artStyle} />
            {(gold || chromeColorway) && <i className={'card__gold-sweep' + artCut} aria-hidden="true" style={artStyle} />}
            {foilOn && <i className={(maskUrl ? 'card__glare card__glare--gloss' : 'card__glare') + artCut} aria-hidden="true" style={artStyle} />}
          </>
        );
      })()}
      {/* Layer 4: single unified emboss relief (pattern + hairline cutout rim), beneath the Border Foil, so shadow/ridge lighting stays 100% consistent. */}
      {embossUrl && (() => {
        if (unifiedEmbossUrl) {
          const emStyle = { WebkitMaskImage: `url("${unifiedEmbossUrl}")`, maskImage: `url("${unifiedEmbossUrl}")` };
          return (
            <>
              <i className="card__emboss card__emboss--shadow" aria-hidden="true" style={emStyle} />
              <i className="card__emboss card__emboss--ridge" aria-hidden="true" style={emStyle} />
            </>
          );
        }
        const emMask = borderFoil ? `url("${embossUrl}"), url("${borderFoil.maskUrl}")` : `url("${embossUrl}")`;
        const emStyle = { WebkitMaskImage: emMask, maskImage: emMask };
        const cut = borderFoil ? ' card__emboss--cut-border' : '';
        return (
          <>
            <i className={'card__emboss card__emboss--shadow' + cut} aria-hidden="true" style={emStyle} />
            <i className={'card__emboss card__emboss--ridge' + cut} aria-hidden="true" style={emStyle} />
          </>
        );
      })()}
      {/* Layer 5 (top): Border Foil sits above the emboss relief so no emboss shows over the border. */}
      {borderFoil && borderFoil.color !== 'none' && (() => {
        const bfStyle = { '--border-foil-color': borderFoil.color, WebkitMaskImage: `url("${borderFoil.maskUrl}")`, maskImage: `url("${borderFoil.maskUrl}")` } as CSSProperties;
        return (
          <>
            <i className={'card__border-foil' + (borderFoil.darkText ? ' card__border-foil--dark-text' : '')} aria-hidden="true" style={bfStyle} />
            <i className={'card__border-foil-glare' + (borderFoil.darkText ? ' card__border-foil-glare--dark-text' : '')} aria-hidden="true" style={bfStyle} />
          </>
        );
      })()}
    </div>
  );
}
