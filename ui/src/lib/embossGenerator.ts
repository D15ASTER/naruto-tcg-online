/**
 * Client-side procedural micro-embossed foil plate generator (590x860, 59:86 card ratio).
 * Produces a crisp white-on-transparent ridge mask where raised micro-embossed lines
 * catch iridescent metallic light via `.card__emboss` in holo-card.css.
 */

export type EmbossStyle = 'mew-dual' | 'contours' | 'guilloche' | 'sunburst' | 'diagonal' | 'hex';
export type EmbossZone = 'both' | 'holo' | 'cutout';

export const EMBOSS_STYLES: Array<[EmbossStyle, string]> = [
  ['mew-dual', 'Silhouette + Waves'],
  ['contours', 'Concentric Contours'],
  ['guilloche', 'EX Guilloché Waves'],
  ['sunburst', 'Radial Etch'],
  ['diagonal', 'Micro-Ribs'],
  ['hex', 'Filigree Grid'],
];

export interface EmbossOptions {
  style: EmbossStyle;
  density: number; // 1 (wider ridges) .. 10 (ultra-fine micro-etch)
  angle: number;   // degrees 0..180
  warp: number;    // 0..10 wave/organic distortion
  seed: number;    // 0..9999
  zone?: EmbossZone;
}

export function randomEmbossOptions(current: EmbossOptions): EmbossOptions {
  return {
    ...current,
    angle: Math.floor(Math.random() * 180),
    warp: 2 + Math.floor(Math.random() * 9), // 2..10
    seed: Math.floor(Math.random() * 100000),
  };
}

const EW = 590;
const EH = 860;

/** Fast 2-pass Chamfer distance transform (returns pixel distance to nearest boundary for every pixel). */
function computeSignedDistance(mask: Uint8Array, w: number, h: number): { dist: Float32Array; hasCutout: boolean } {
  const n = w * h;
  const dist = new Float32Array(n);
  const INF = 1e6;
  let cutCount = 0;

  // Detect boundary pixels where mask value flips between 0 and 1.
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const i = row + x;
      const v = mask[i];
      if (v === 0) cutCount++;
      const edge =
        (x > 0 && mask[i - 1] !== v) ||
        (x + 1 < w && mask[i + 1] !== v) ||
        (y > 0 && mask[i - w] !== v) ||
        (y + 1 < h && mask[i + w] !== v);
      dist[i] = edge ? 0 : INF;
    }
  }

  const hasCutout = cutCount > 40 && cutCount < n - 40;
  if (!hasCutout) return { dist, hasCutout: false };

  // Forward pass
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const i = row + x;
      let d = dist[i];
      if (x > 0) d = Math.min(d, dist[i - 1] + 1);
      if (y > 0) {
        d = Math.min(d, dist[i - w] + 1);
        if (x > 0) d = Math.min(d, dist[i - w - 1] + 1.4142);
        if (x + 1 < w) d = Math.min(d, dist[i - w + 1] + 1.4142);
      }
      dist[i] = d;
    }
  }
  // Backward pass
  for (let y = h - 1; y >= 0; y--) {
    const row = y * w;
    for (let x = w - 1; x >= 0; x--) {
      const i = row + x;
      let d = dist[i];
      if (x + 1 < w) d = Math.min(d, dist[i + 1] + 1);
      if (y + 1 < h) {
        d = Math.min(d, dist[i + w] + 1);
        if (x + 1 < w) d = Math.min(d, dist[i + w + 1] + 1.4142);
        if (x > 0) d = Math.min(d, dist[i + w - 1] + 1.4142);
      }
      dist[i] = d;
    }
  }
  return { dist, hasCutout: true };
}

/** Generate a 590x860 white-on-transparent micro-embossed foil plate data URL. */
export function generateEmbossPlate(maskCanvas: HTMLCanvasElement | null, opts: EmbossOptions): string {
  const c = document.createElement('canvas');
  c.width = EW;
  c.height = EH;
  const ctx = c.getContext('2d')!;

  // Sample mask at full emboss resolution (1 = holo background, 0 = cut-out character)
  const maskBin = new Uint8Array(EW * EH);
  if (maskCanvas) {
    ctx.drawImage(maskCanvas, 0, 0, EW, EH);
    const md = ctx.getImageData(0, 0, EW, EH).data;
    for (let i = 0, p = 0; i < md.length; i += 4, p++) maskBin[p] = md[i + 3] >= 128 ? 1 : 0;
  } else {
    maskBin.fill(1);
  }

  const needDist = opts.style === 'mew-dual' || opts.style === 'contours';
  const { dist, hasCutout } = needDist ? computeSignedDistance(maskBin, EW, EH) : { dist: null, hasCutout: false };

  const img = ctx.createImageData(EW, EH);
  const out = img.data;

  // Pitch (px per ridge cycle): density 1 -> ~11px, density 10 -> ~3.8px
  const pitch = 11.8 - opts.density * 0.8;
  const freq = (Math.PI * 2) / pitch;
  const rad = (opts.angle * Math.PI) / 180;
  const ca = Math.cos(rad);
  const sa = Math.sin(rad);
  const warpAmp = opts.warp * 0.65;
  // Deterministic PRNG from seed so each tap of Random creates a distinct engraved design within the same style
  let st = (opts.seed + 1337) >>> 0;
  const rng = () => { st = (Math.imul(st, 1664525) + 1013904223) >>> 0; return st / 4294967296; };
  const ph1 = rng() * Math.PI * 2;
  const ph2 = rng() * Math.PI * 2;
  const ph3 = rng() * Math.PI * 2;
  const fA = 0.014 + rng() * 0.032;
  const fB = 0.012 + rng() * 0.028;
  const fC = 0.008 + rng() * 0.022;
  const swirlX = EW * (0.18 + rng() * 0.64);
  const swirlY = EH * (0.15 + rng() * 0.70);
  const swirlK = (rng() - 0.5) * 0.045;
  const crossMix = 0.2 + rng() * 0.55;
  const crossScale = 0.45 + rng() * 0.65;
  const cx = EW * (0.2 + rng() * 0.6);
  const cy = EH * (0.18 + rng() * 0.64);
  const rayMult = 0.6 + rng() * 0.9;
  const contourRipple = (0.3 + rng() * 1.1) * (warpAmp * 0.35);

  for (let y = 0; y < EH; y++) {
    const row = y * EW;
    for (let x = 0; x < EW; x++) {
      const p = row + x;
      const inHolo = maskBin[p] === 1;
      const zone = opts.zone ?? 'both';
      if ((zone === 'holo' && !inHolo) || (zone === 'cutout' && inHolo)) continue;
      let v = 0; // -1..1 ridge wave

      if (opts.style === 'mew-dual') {
        if (hasCutout && !inHolo) {
          // Inside character silhouette: concentric ridges hugging outline with subtle seed variation
          const d = dist![p];
          const rip = Math.sin(x * fC + ph3) * Math.cos(y * fC + ph2) * contourRipple;
          v = Math.sin((d + rip) * freq * 1.12 + ph1 * 0.35);
          if (d < 2.5) v = 0.85;
        } else {
          // Background: randomized engraved guilloché wave + swirl pocket interference
          const rx = x * ca - y * sa;
          const ry = x * sa + y * ca;
          const sdx = x - swirlX, sdy = y - swirlY;
          const sr = Math.hypot(sdx, sdy);
          const swirl = Math.sin(sr * fC + Math.atan2(sdy, sdx) * 3 + ph3) * (warpAmp * 1.5);
          const wave = Math.sin(ry * fA + ph1) * (4 + warpAmp * 1.9) + Math.cos(rx * fB + ph2) * (2.5 + warpAmp * 1.3) + swirl;
          const primary = Math.sin((rx + wave) * freq);
          const micro = Math.sin((ry - wave * 0.55) * freq * crossScale + ph2) * crossMix;
          v = primary * (1 - crossMix * 0.35) + micro;
          if (hasCutout && dist![p] < 2.5) v = -1;
        }
      } else if (opts.style === 'contours') {
        const d = hasCutout ? dist![p] : Math.hypot(x - cx, y - cy);
        const wobble = (Math.sin(x * fA + ph1) * Math.cos(y * fB + ph2) + Math.sin((x + y) * fC + ph3) * 0.6) * (warpAmp * 0.85);
        v = Math.sin((d + wobble) * freq + ph1);
      } else if (opts.style === 'guilloche') {
        const rx = x * ca - y * sa;
        const ry = x * sa + y * ca;
        const w1 = Math.sin(ry * fA + ph1) * (4.5 + warpAmp * 2.2);
        const w2 = Math.cos((rx * 0.8 + ry * 0.6) * fB + ph2) * (3 + warpAmp * 1.6);
        const w3 = Math.sin(Math.hypot(x - swirlX, y - swirlY) * fC + ph3) * (warpAmp * 1.3);
        v = Math.sin((rx + w1 + w2 + w3) * freq) * 0.85 + Math.sin((ry + w2 * 0.5) * freq * crossScale) * (crossMix * 0.45);
      } else if (opts.style === 'sunburst') {
        const dx = x - cx;
        const dy = y - cy;
        const r = Math.hypot(dx, dy);
        const th = Math.atan2(dy, dx);
        const rays = Math.round((20 + opts.density * 8) * rayMult);
        const twist = Math.sin(r * fA + ph1) * (warpAmp * 0.3) + r * swirlK * 0.08;
        const rayWave = Math.sin(th * rays + twist + ph2);
        const ringWave = Math.sin(r * freq * (0.75 + crossMix * 0.4) + ph3);
        v = Math.max(rayWave * 0.85, ringWave * (0.55 + crossMix * 0.3));
      } else if (opts.style === 'diagonal') {
        const rx = x * ca - y * sa;
        const ry = x * sa + y * ca;
        const shimmer = Math.sin(ry * fA + ph1) * (warpAmp * 1.1) + Math.cos(rx * fB + ph2) * (warpAmp * 0.6);
        v = Math.sin((rx + shimmer) * freq * 1.15);
      } else {
        // hex / geometric filigree with seed-varied scale, rotation, and wave warp
        const s = pitch * (1.7 + crossMix * 0.9);
        const wx = Math.sin(y * fA + ph1) * (warpAmp * 0.4);
        const wy = Math.cos(x * fB + ph2) * (warpAmp * 0.4);
        const rx = ((x + wx) * ca - (y + wy) * sa) / s;
        const ry = ((x + wx) * sa + (y + wy) * ca) / s;
        const g1 = Math.abs(Math.sin(rx * Math.PI + ph1 * 0.2));
        const g2 = Math.abs(Math.sin((rx * 0.5 + ry * 0.866) * Math.PI + ph2 * 0.2));
        const g3 = Math.abs(Math.sin((rx * 0.5 - ry * 0.866) * Math.PI + ph3 * 0.2));
        const edge = Math.min(g1, Math.min(g2, g3));
        v = edge < 0.18 ? 1 - edge * 5.5 : -0.6;
      }

      // Sharpen into crisp embossed ridges (alpha 0..255, white RGB)
      const sharp = Math.max(0, Math.min(1, (v - 0.12) * 2.4));
      const idx = p * 4;
      out[idx] = 255;
      out[idx + 1] = 255;
      out[idx + 2] = 255;
      out[idx + 3] = Math.round(sharp * 255);
    }
  }

  ctx.putImageData(img, 0, 0);
  const webp = c.toDataURL('image/webp', 0.92);
  return webp.startsWith('data:image/webp') ? webp : c.toDataURL('image/png');
}
