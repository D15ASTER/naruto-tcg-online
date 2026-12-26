import { Children, isValidElement, useEffect, useRef, useState, type CSSProperties, type ImgHTMLAttributes, type PointerEvent as RPointerEvent, type ReactElement, type ReactNode } from 'react';
import { ArtImg } from './ProtectedArtCanvas';
import type { CardData } from '../../../data/cards';
import { chaseTier } from '../RarityDemo';
import { getHoloMaskUrl, getHoloEmbossUrl, getEmbossExtra, getHoloGlossOverride, getBaseFinish, getSavedFrameFoil, isGoldHoloId, hasRainbowRare, hasCosmosHolo, type BaseFinish } from '../lib/art';
import { generateCosmosField, paintCosmosHolo } from '../lib/cosmosHolo';
import { getCardObjectPosition, subscribeSiteData } from '../lib/siteConfig';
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
    let job = invertedPending.get(maskUrl);
      if (!job) {
        job = buildInvertedMask(maskUrl);
        invertedPending.set(maskUrl, job);
      }
    job.then(() => { if (alive) bump((n) => n + 1); }, () => {});
    return () => { alive = false; };
  }, [maskUrl, enabled]);
  return enabled && maskUrl ? invertedMasks.get(maskUrl) : undefined;
}

const invertedPending = new Map<string, Promise<void>>();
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
        invertedMasks.set(maskUrl, c.toDataURL('image/png'));
  } catch { /* leave secondary gloss hidden rather than unmasked */ }
  finally { invertedPending.delete(maskUrl); }
}

function useUnifiedEmbossUrl(embossUrl: string | undefined, maskUrl: string | undefined, borderMaskUrl: string | undefined, defer: boolean, eraseUrl?: string): string | undefined {
  const [, bump] = useState(0);
  useEffect(() => {
    if (defer || !embossUrl || getCachedUnifiedEmboss(embossUrl, maskUrl, borderMaskUrl, eraseUrl)) return; // thumbnails never bake
    let alive = true;
    void buildUnifiedEmboss(embossUrl, maskUrl, borderMaskUrl, eraseUrl).then(() => { if (alive) bump((n) => n + 1); }).catch(() => {});
    return () => { alive = false; };
  }, [embossUrl, maskUrl, borderMaskUrl, defer, eraseUrl]);
  return embossUrl ? getCachedUnifiedEmboss(embossUrl, maskUrl, borderMaskUrl, eraseUrl) : undefined;
}

/** Single pre-baked art-foil mask (cutout minus border) so gold/foil layers avoid per-frame double-mask compositing. */
function useArtMaskMinusBorder(maskUrl: string | undefined, borderMaskUrl: string | undefined, defer: boolean): string | undefined {
  const [, bump] = useState(0);
  useEffect(() => {
    if (defer || !borderMaskUrl || getCachedArtMaskMinusBorder(maskUrl, borderMaskUrl)) return; // thumbnails never bake
    let alive = true;
    void buildArtMaskMinusBorder(maskUrl, borderMaskUrl).then(() => { if (alive) bump((n) => n + 1); });
    return () => { alive = false; };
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


function CosmosHoloOverlay({ cardId, maskStyle }: { cardId: string; maskStyle?: CSSProperties }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const host = canvas?.parentElement;
    if (!canvas || !host) return;
    const field = generateCosmosField(cardId);
    let last = '';
    const draw = () => {
      const cssW = host.clientWidth;
      const cssH = host.clientHeight;
      if (cssW < 2 || cssH < 2) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const px = parseFloat(host.style.getPropertyValue('--pointer-from-left') || '0.5') || 0.5;
      const py = parseFloat(host.style.getPropertyValue('--pointer-from-top') || '0.5') || 0.5;
      const key = cssW + 'x' + cssH + '@' + dpr + ':' + px.toFixed(3) + ',' + py.toFixed(3);
      if (key === last) return;
      last = key;
      const bw = Math.max(1, Math.round(cssW * dpr));
      const bh = Math.max(1, Math.round(cssH * dpr));
      if (canvas.width !== bw || canvas.height !== bh) { canvas.width = bw; canvas.height = bh; }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      paintCosmosHolo(ctx, cssW, cssH, field, px, py);
    };
    draw();
    const mo = new MutationObserver(draw);
    mo.observe(host, { attributes: true, attributeFilter: ['style', 'class'] });
    const ro = new ResizeObserver(draw);
    ro.observe(host);
    return () => { mo.disconnect(); ro.disconnect(); };
  }, [cardId]);
  return <canvas ref={canvasRef} className="card__cosmos" aria-hidden="true" style={maskStyle} />;
}

export function NarutoHoloCard({ card, artId, rarity, active, className, style, children, maskOverrideUrl, embossOverrideUrl, glossOverride, chromeOverride, baseFinishOverride, borderFoilOverride, embossEraseOverrideUrl }:
  { card?: CardData | null; artId?: string; rarity?: HoloRarity; active?: boolean; className?: string; style?: CSSProperties; children: ReactNode; maskOverrideUrl?: string | null; embossOverrideUrl?: string | null; glossOverride?: HoloRarity | 'gold-holo' | string | 'auto'; chromeOverride?: ChromeColorway | null; baseFinishOverride?: BaseFinish; borderFoilOverride?: { maskUrl: string; color: string; darkText?: boolean } | null; embossEraseOverrideUrl?: string | null }) {
  // Re-render when admin site data (masks, gloss overrides) refreshes.
  const [, bumpSite] = useState(0);
  useEffect(() => subscribeSiteData(() => bumpSite((n) => n + 1)), []);
  const cardObjPos = getCardObjectPosition(artId ?? card?.id ?? '');
  const adminGloss = glossOverride ?? getHoloGlossOverride(artId ?? card?.id ?? '');
  const chromeColorway: ChromeColorway | undefined = chromeOverride ?? (adminGloss && adminGloss !== 'auto' ? CHROME_STORAGE_TO_COLORWAY[adminGloss] : undefined);
  const gold = !chromeOverride && (adminGloss === 'gold-holo' || ((!adminGloss || adminGloss === 'auto') && isGoldHoloId(artId) && !hasCosmosHolo(artId ?? card?.id ?? '')));
  // Rainbow Rare: picked in Card Studio (live preview passes 'rainbow-rare'; saved as a marker asset). Any explicit admin gloss wins over the marker.
  const rainbow = !chromeOverride && (adminGloss === 'rainbow-rare' || ((!adminGloss || adminGloss === 'auto') && hasRainbowRare(artId ?? card?.id ?? '')));
  const cosmos = !chromeOverride && !rainbow && (adminGloss === 'cosmos-holo' || ((!adminGloss || adminGloss === 'auto') && hasCosmosHolo(artId ?? card?.id ?? '')));
  const effId = (artId ?? card?.id ?? '').toUpperCase();
  const lowName = (card?.name?.en ?? '').toLowerCase();
  const swirlKind = gold
    ? (effId.startsWith('ST01-001') || effId.includes('NARUTO') || lowName.includes('naruto') ? 'konoha'
      : effId.startsWith('ST02-001') || effId.includes('SASUKE') || lowName.includes('sasuke') ? 'rogue'
      : effId.startsWith('ST03-001') || effId.includes('GAARA') || lowName.includes('gaara') ? 'gaara'
      : undefined)
    : undefined;
  const goldOn = gold && !rainbow;
  const gloss = (goldOn || chromeColorway || rainbow || cosmos) ? 'secret-rare' as HoloRarity : adminGloss && adminGloss !== 'auto' && ['common', 'rare', 'super-rare', 'secret-rare'].includes(adminGloss) ? (adminGloss as HoloRarity) : undefined;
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
  // Studio previews pass override props; emboss placement sets active=false but still needs the full baked layers.
  const fullLayers = !!active || [maskOverrideUrl, embossOverrideUrl, glossOverride, baseFinishOverride, borderFoilOverride].some((v) => v !== undefined);
  const invertedMaskUrl = useInvertedMaskUrl(maskUrl, !!maskUrl && fullLayers);
  // Emboss Studio eraser mask: undefined = saved per-card mask; null = none (studio preview before any erase).
  const eraseUrl = embossEraseOverrideUrl === undefined ? getEmbossExtra(artId ?? card?.id ?? '').eraseUrl : embossEraseOverrideUrl ?? undefined;
  const unifiedEmbossUrl = useUnifiedEmbossUrl(embossUrl, maskUrl, borderFoil?.maskUrl, false, eraseUrl);
  const artBorderUrl = borderFoil && borderFoil.color !== 'none' ? borderFoil.maskUrl : undefined;
  const bakedArtMaskUrl = useArtMaskMinusBorder(maskUrl, artBorderUrl, !fullLayers);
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
      data-art={effId || undefined} data-rarity={gloss ?? rarity ?? resolveHoloRarity(card, artId)} data-foil={goldOn ? 'gold-holo' : chromeColorway ? 'chrome' : rainbow ? 'rainbow' : cosmos ? 'cosmos' : undefined} data-chrome={chromeColorway} data-base-finish={baseFinish} data-swirl={swirlKind}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') begin(e); }} onPointerMove={move} onPointerDown={down}
      onPointerLeave={(e) => { if (!e.currentTarget.hasPointerCapture?.(e.pointerId)) settle(); }}
      onPointerUp={release} onPointerCancel={release}>
      {Children.map(children, (ch) => isValidElement(ch) && ch.type === 'img'
        ? <ArtImg artId={artId ?? card?.id} {...(ch as ReactElement<ImgHTMLAttributes<HTMLImageElement>>).props} />
        : ch)}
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
            {rainbow && <i className={'card__rainbow-tint' + artCut} aria-hidden="true" style={artStyle} />}
            {rainbow && <i className={'card__rainbow-sheen' + artCut} aria-hidden="true" style={artStyle} />}
            {cosmos && <CosmosHoloOverlay cardId={artId ?? card?.id ?? 'cosmos'} maskStyle={artStyle} />}
            {effId === 'ST01-001' && !goldOn && !chromeColorway && !rainbow && foilOn && <i className={'card__red-glaze' + artCut} aria-hidden="true" style={artStyle} />}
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
        if (maskUrl) return null; // wait for unifiedEmbossUrl so raw emboss never clips through the holo mask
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
