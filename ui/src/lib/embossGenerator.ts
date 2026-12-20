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

export function randomEmbossOptions(zone: EmbossZone = 'both'): EmbossOptions {
  const styles: EmbossStyle[] = ['mew-dual', 'contours', 'guilloche', 'sunburst', 'diagonal', 'hex'];
  return {
    style: styles[Math.floor(Math.random() * styles.length)],
    density: 3 + Math.floor(Math.random() * 6), // 3..8
    angle: Math.floor(Math.random() * 180),
    warp: 2 + Math.floor(Math.random() * 8),    // 2..9
    seed: Math.floor(Math.random() * 10000),
    zone,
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
  const ph1 = (opts.seed % 360) * 0.01745;
  const ph2 = ((opts.seed * 7) % 360) * 0.01745;
  const cx = EW * (0.35 + ((opts.seed % 31) / 100));
  const cy = EH * (0.28 + (((opts.seed * 3) % 35) / 100));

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
          // Inside character silhouette: concentric fingerprint ridges hugging the outline!
          const d = dist![p];
          v = Math.sin(d * freq * 1.15);
          // Crisp clean border right at silhouette edge
          if (d < 2.5) v = 0.85;
        } else {
          // Background: engraved Pokémon EX / V Full Art guilloché wave ridges + subtle cross-hatch
          const rx = x * ca - y * sa;
          const ry = x * sa + y * ca;
          const wave = Math.sin(ry * 0.028 + ph1) * (4.5 + warpAmp * 1.8) + Math.cos(rx * 0.022 + ph2) * (2.5 + warpAmp);
          const primary = Math.sin((rx + wave) * freq);
          const micro = Math.sin((ry - wave * 0.5) * freq * 0.55) * 0.35;
          v = primary * 0.8 + micro;
          if (hasCutout && dist![p] < 2.5) v = -1; // subtle recessed seam around character
        }
      } else if (opts.style === 'contours') {
        const d = hasCutout ? dist![p] : Math.hypot(x - cx, y - cy);
        const wobble = warpAmp > 0 ? Math.sin(x * 0.03 + ph1) * Math.cos(y * 0.03 + ph2) * (warpAmp * 0.45) : 0;
        v = Math.sin((d + wobble) * freq);
      } else if (opts.style === 'guilloche') {
        const rx = x * ca - y * sa;
        const ry = x * sa + y * ca;
        const w1 = Math.sin(ry * 0.032 + ph1) * (5 + warpAmp * 2.1);
        const w2 = Math.cos((rx + ry) * 0.018 + ph2) * (3 + warpAmp * 1.2);
        v = Math.sin((rx + w1 + w2) * freq);
      } else if (opts.style === 'sunburst') {
        const dx = x - cx;
        const dy = y - cy;
        const r = Math.hypot(dx, dy);
        const th = Math.atan2(dy, dx);
        const rays = 24 + opts.density * 8;
        const rayWave = Math.sin(th * rays + Math.sin(r * 0.02 + ph1) * (warpAmp * 0.25));
        const ringWave = Math.sin(r * freq * 0.9);
        v = Math.max(rayWave * 0.85, ringWave * 0.7);
      } else if (opts.style === 'diagonal') {
        const rx = x * ca - y * sa;
        const ry = x * sa + y * ca;
        const shimmer = Math.sin(ry * 0.04 + ph1) * (warpAmp * 0.6);
        v = Math.sin((rx + shimmer) * freq * 1.15);
      } else {
        // hex / geometric filigree
        const s = pitch * 2.1;
        const rx = (x * ca - y * sa) / s;
        const ry = (x * sa + y * ca) / s;
        const g1 = Math.abs(Math.sin(rx * Math.PI));
        const g2 = Math.abs(Math.sin((rx * 0.5 + ry * 0.866) * Math.PI));
        const g3 = Math.abs(Math.sin((rx * 0.5 - ry * 0.866) * Math.PI));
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
