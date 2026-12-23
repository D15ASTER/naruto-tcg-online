/**
 * Client-side procedural micro-embossed foil plate generator (630x880, 59:86 card ratio).
 * Produces a crisp white-on-transparent ridge mask where raised micro-embossed lines
 * catch iridescent metallic light via `.card__emboss` in holo-card.css.
 */

export type EmbossStyle =
  | 'mew-dual'
  | 'contours'
  | 'guilloche'
  | 'sunburst'
  | 'diagonal'
  | 'hex'
  | 'dashed-radial'
  | 'crystal'
  | 'speedlines'
  | 'linen'
  | 'lightning'
  | 'vortex'
  | 'sand'
  | 'flames'
  | 'seigaiha'
  | 'asanoha';

export type EmbossZone = 'both' | 'holo' | 'cutout';

export const EMBOSS_STYLES: Array<[EmbossStyle, string]> = [
  ['mew-dual', 'Silhouette + Waves'],
  ['contours', 'Concentric Contours'],
  ['guilloche', 'EX Guilloché Waves'],
  ['sunburst', 'Radial Etch'],
  ['diagonal', 'Micro-Ribs'],
  ['hex', 'Filigree Grid'],
  ['dashed-radial', 'Micro-Dashed Radial'],
  ['crystal', 'Shattered Crystal Facets'],
  ['speedlines', 'Manga Speedlines'],
  ['linen', 'Brushed Cross-Linen'],
  ['lightning', 'Lightning Crackle'],
  ['vortex', 'Chakra Vortex'],
  ['sand', 'Sand Dunes & Wind'],
  ['flames', 'Flame Ribbons'],
  ['seigaiha', 'Seigaiha Scales'],
  ['asanoha', 'Asanoha Star Lattice'],
];

export interface EmbossOptions {
  style: EmbossStyle;
  density: number; // 1 (wider ridges) .. 10 (ultra-fine micro-etch)
  angle: number;   // degrees 0..180
  warp: number;    // 0..10 wave/organic distortion
  seed: number;    // 0..9999
  zone?: EmbossZone;
  centerX?: number; // 0..1 custom focal placement X
  centerY?: number; // 0..1 custom focal placement Y
  flip?: boolean;   // horizontally mirror the pattern direction (e.g. swirl spin) while zone clipping stays put
}

export function randomEmbossOptions(current: EmbossOptions): EmbossOptions {
  return {
    ...current,
    angle: Math.floor(Math.random() * 180),
    warp: 2 + Math.floor(Math.random() * 9), // 2..10
    seed: Math.floor(Math.random() * 100000),
    centerX: undefined,
    centerY: undefined,
  };
}

const EW = 630;
const EH = 880;

/** Fast deterministic hash in [0, 1) for integer grid cells. */
function hash2(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Fast 2-pass Chamfer distance transform (returns pixel distance to nearest boundary for every pixel). */
function computeSignedDistance(mask: Uint8Array, w: number, h: number): { dist: Float32Array; hasCutout: boolean } {
  const n = w * h;
  const dist = new Float32Array(n);
  const INF = 1e6;
  let cutCount = 0;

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

/** Draw crisp branching lightning bolts + parallel shockwave ticks directly on Canvas 2D. */
function drawLightningPlate(
  ctx: CanvasRenderingContext2D,
  maskBin: Uint8Array,
  opts: EmbossOptions,
  rng: () => number,
) {
  ctx.clearRect(0, 0, EW, EH);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#ffffff';

  const boltCount = 5 + Math.round(opts.density * 1.4);
  const jag = 10 + opts.warp * 3.8;
  const rad = (opts.angle * Math.PI) / 180;
  const dirX = Math.cos(rad);
  const dirY = Math.sin(rad);

  const traceBolt = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    width: number,
    depth: number,
  ) => {
    const steps = depth === 0 ? 18 : 9;
    const pts: Array<[number, number]> = [[x0, y0]];
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const offset = (rng() - 0.5) * jag * (depth === 0 ? 1.4 : 0.75);
      pts.push([x0 + dx * t + nx * offset, y0 + dy * t + ny * offset]);
    }
    pts.push([x1, y1]);

    // Primary bolt
    ctx.globalAlpha = depth === 0 ? 0.96 : 0.72;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke();

    // Fine parallel electric echo ridge
    if (depth === 0) {
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = Math.max(1, width * 0.45);
      const shift = 4.5 + rng() * 3.5;
      ctx.beginPath();
      ctx.moveTo(pts[0][0] + nx * shift, pts[0][1] + ny * shift);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0] + nx * shift, pts[i][1] + ny * shift);
      ctx.stroke();

      // Secondary branches
      for (let i = 2; i < pts.length - 2; i += 3) {
        if (rng() < 0.65) {
          const [bx, by] = pts[i];
          const bAng = Math.atan2(dy, dx) + (rng() < 0.5 ? 1 : -1) * (0.45 + rng() * 0.65);
          const bLen = 55 + rng() * 145;
          traceBolt(bx, by, bx + Math.cos(bAng) * bLen, by + Math.sin(bAng) * bLen, Math.max(1.1, width * 0.55), 1);
        }
      }
    }
  };

  for (let b = 0; b < boltCount; b++) {
    const startEdge = b % 2 === 0;
    const x0 = startEdge ? rng() * EW : (rng() < 0.5 ? -20 : EW + 20);
    const y0 = startEdge ? (rng() < 0.5 ? -20 : EH + 20) : rng() * EH;
    const span = 520 + rng() * 480;
    const spread = (rng() - 0.5) * 1.1;
    const bx = Math.cos(rad + spread) * dirX + (rng() - 0.5) * 0.8;
    const by = Math.sin(rad + spread) * dirY + (rng() - 0.5) * 0.8;
    const norm = Math.hypot(bx, by) || 1;
    const x1 = x0 + (bx / norm) * span * (x0 > EW * 0.5 ? -1 : 1);
    const y1 = y0 + (by / norm) * span * (y0 > EH * 0.5 ? -1 : 1);
    traceBolt(x0, y0, x1, y1, 2.2 + rng() * 1.6, 0);
  }
  ctx.globalAlpha = 1;

  if (opts.flip) { // Flip Direction: mirror the drawn bolts before zone clipping
    const m = document.createElement('canvas');
    m.width = EW; m.height = EH;
    const mctx = m.getContext('2d')!;
    mctx.translate(EW, 0); mctx.scale(-1, 1);
    mctx.drawImage(ctx.canvas, 0, 0);
    ctx.clearRect(0, 0, EW, EH);
    ctx.drawImage(m, 0, 0);
  }

  // Apply zone mask (holo / cutout / both)
  const zone = opts.zone ?? 'both';
  if (zone !== 'both') {
    const img = ctx.getImageData(0, 0, EW, EH);
    const out = img.data;
    for (let p = 0; p < EW * EH; p++) {
      const inHolo = maskBin[p] === 1;
      if ((zone === 'holo' && !inHolo) || (zone === 'cutout' && inHolo)) {
        out[p * 4 + 3] = 0;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
}

/** Generate a 630x880 white-on-transparent micro-embossed foil plate data URL. */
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

  // Deterministic PRNG from seed so each tap of Random creates a distinct engraved design within the same style
  let st = (opts.seed + 1337) >>> 0;
  const rng = () => { st = (Math.imul(st, 1664525) + 1013904223) >>> 0; return st / 4294967296; };

  if (opts.style === 'lightning') {
    drawLightningPlate(ctx, maskBin, opts, rng);
    const webp = c.toDataURL('image/webp', 0.92);
    return webp.startsWith('data:image/webp') ? webp : c.toDataURL('image/png');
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

  const ph1 = rng() * Math.PI * 2;
  const ph2 = rng() * Math.PI * 2;
  const ph3 = rng() * Math.PI * 2;
  const fA = 0.014 + rng() * 0.032;
  const fB = 0.012 + rng() * 0.028;
  const fC = 0.008 + rng() * 0.022;
  const hasCustomCenter = typeof opts.centerX === 'number' && typeof opts.centerY === 'number';
  const randSwirlX = EW * (0.18 + rng() * 0.64);
  const randSwirlY = EH * (0.15 + rng() * 0.70);
  const swirlK = (rng() - 0.5) * 0.045;
  const crossMix = 0.2 + rng() * 0.55;
  const crossScale = 0.45 + rng() * 0.65;
  const randCx = EW * (0.2 + rng() * 0.6);
  const randCy = EH * (0.18 + rng() * 0.64);
  const swirlX = hasCustomCenter ? EW * opts.centerX! : randSwirlX;
  const swirlY = hasCustomCenter ? EH * opts.centerY! : randSwirlY;
  const cx = hasCustomCenter ? EW * opts.centerX! : randCx;
  const cy = hasCustomCenter ? EH * opts.centerY! : randCy;
  const offX = hasCustomCenter ? cx - EW * 0.5 : 0;
  const offY = hasCustomCenter ? cy - EH * 0.5 : 0;
  const rayMult = 0.6 + rng() * 0.9;
  const contourRipple = (0.3 + rng() * 1.1) * (warpAmp * 0.35);
  const seedInt = (opts.seed + 7919) | 0;
  const zone = opts.zone ?? 'both';

  // Style-specific constants hoisted outside pixel loop
  const dashedRays = Math.round(28 + opts.density * 6); // density 6 -> 64 rays
  const dashedRingFreq = (Math.PI * 2) / (3.4 + (10 - opts.warp) * 0.32);
  const crystalCell = 128 - opts.warp * 7.5; // larger warp -> smaller, denser shards
  const speedRays = 42 + opts.density * 14;
  const speedClear = 0.20 + opts.warp * 0.034;
  const vortexArms = 3 + Math.round(opts.density * 0.7);
  const vortexTwist = 0.014 + opts.warp * 0.0042;
  const seigaihaR = pitch * (2.6 + (opts.angle / 180) * 1.8);
  const asanohaS = pitch * 3.1;

  for (let y = 0; y < EH; y++) {
    const row = y * EW;
    for (let x = 0; x < EW; x++) {
      const p = row + x;
      const inHolo = maskBin[p] === 1;
      // Flip Direction: sample the pattern mirrored (reads its own mask/distance pixel); zone clipping below keeps the real position.
      const sx = opts.flip ? EW - 1 - x : x;
      const sp = opts.flip ? row + sx : p;
      let v = 0; // -1..1 ridge wave

      if (opts.style === 'mew-dual') {
        if (hasCutout && maskBin[sp] === 0) {
          const d = dist![sp];
          const rip = Math.sin(sx * fC + ph3) * Math.cos(y * fC + ph2) * contourRipple;
          v = Math.sin((d + rip) * freq * 1.12 + ph1 * 0.35);
          if (d < 2.5) v = 0.85;
        } else {
          const rx = sx * ca - y * sa;
          const ry = sx * sa + y * ca;
          const sdx = sx - swirlX, sdy = y - swirlY;
          const sr = Math.hypot(sdx, sdy);
          const swirl = Math.sin(sr * fC + Math.atan2(sdy, sdx) * 3 + ph3) * (warpAmp * 1.5);
          const wave = Math.sin(ry * fA + ph1) * (4 + warpAmp * 1.9) + Math.cos(rx * fB + ph2) * (2.5 + warpAmp * 1.3) + swirl;
          const primary = Math.sin((rx + wave) * freq);
          const micro = Math.sin((ry - wave * 0.55) * freq * crossScale + ph2) * crossMix;
          v = primary * (1 - crossMix * 0.35) + micro;
          if (hasCutout && dist![sp] < 2.5) v = -1;
        }
      } else if (opts.style === 'contours') {
        const d = hasCutout ? dist![sp] : Math.hypot(sx - cx, y - cy);
        const wobble = (Math.sin(sx * fA + ph1) * Math.cos(y * fB + ph2) + Math.sin((sx + y) * fC + ph3) * 0.6) * (warpAmp * 0.85);
        v = Math.sin((d + wobble) * freq + ph1);
      } else if (opts.style === 'guilloche') {
        const rx = sx * ca - y * sa;
        const ry = sx * sa + y * ca;
        const w1 = Math.sin(ry * fA + ph1) * (4.5 + warpAmp * 2.2);
        const w2 = Math.cos((rx * 0.8 + ry * 0.6) * fB + ph2) * (3 + warpAmp * 1.6);
        const w3 = Math.sin(Math.hypot(sx - swirlX, y - swirlY) * fC + ph3) * (warpAmp * 1.3);
        v = Math.sin((rx + w1 + w2 + w3) * freq) * 0.85 + Math.sin((ry + w2 * 0.5) * freq * crossScale) * (crossMix * 0.45);
      } else if (opts.style === 'sunburst') {
        const dx = sx - cx;
        const dy = y - cy;
        const r = Math.hypot(dx, dy);
        const th = Math.atan2(dy, dx);
        const rays = Math.round((20 + opts.density * 8) * rayMult);
        const twist = Math.sin(r * fA + ph1) * (warpAmp * 0.3) + r * swirlK * 0.08;
        const rayWave = Math.sin(th * rays + twist + ph2);
        const ringWave = Math.sin(r * freq * (0.75 + crossMix * 0.4) + ph3);
        v = Math.max(rayWave * 0.85, ringWave * (0.55 + crossMix * 0.3));
      } else if (opts.style === 'diagonal') {
        const px = sx - offX, py = y - offY;
        const rx = px * ca - py * sa;
        const ry = px * sa + py * ca;
        const shimmer = Math.sin(ry * fA + ph1) * (warpAmp * 1.1) + Math.cos(rx * fB + ph2) * (warpAmp * 0.6);
        v = Math.sin((rx + shimmer) * freq * 1.15);
      } else if (opts.style === 'hex') {
        const s = pitch * (1.7 + crossMix * 0.9);
        const wx = Math.sin(y * fA + ph1) * (warpAmp * 0.4);
        const wy = Math.cos(sx * fB + ph2) * (warpAmp * 0.4);
        const rx = ((sx + wx) * ca - (y + wy) * sa) / s;
        const ry = ((sx + wx) * sa + (y + wy) * ca) / s;
        const g1 = Math.abs(Math.sin(rx * Math.PI + ph1 * 0.2));
        const g2 = Math.abs(Math.sin((rx * 0.5 + ry * 0.866) * Math.PI + ph2 * 0.2));
        const g3 = Math.abs(Math.sin((rx * 0.5 - ry * 0.866) * Math.PI + ph3 * 0.2));
        const edge = Math.min(g1, Math.min(g2, g3));
        v = edge < 0.18 ? 1 - edge * 5.5 : -0.6;
      } else if (opts.style === 'dashed-radial') {
        // 1:1 Leader signature micro-dashed radial plate (crisp rays sliced by concentric rings)
        const dx = sx - (hasCustomCenter ? cx : EW * 0.5);
        const dy = y - (hasCustomCenter ? cy : EH * 0.48);
        const r = Math.hypot(dx, dy);
        const th = Math.atan2(dy, dx);
        const ray = Math.sin(th * dashedRays + rad);
        const ring = Math.sin(r * dashedRingFreq);
        v = Math.min(ray, ring);
      } else if (opts.style === 'crystal') {
        // 3x3 jittered Voronoi crystal shards, each with its own micro-hatch angle
        const gx = Math.floor(sx / crystalCell);
        const gy = Math.floor(y / crystalCell);
        let d1 = 1e9;
        let d2 = 1e9;
        let bestX = 0;
        let bestY = 0;
        for (let oy = -1; oy <= 1; oy++) {
          for (let ox = -1; ox <= 1; ox++) {
            const nx = gx + ox;
            const ny = gy + oy;
            const px = (nx + 0.12 + hash2(nx, ny, seedInt) * 0.76) * crystalCell;
            const py = (ny + 0.12 + hash2(nx, ny, seedInt + 97) * 0.76) * crystalCell;
            const dd = Math.hypot(sx - px, y - py);
            if (dd < d1) {
              d2 = d1;
              d1 = dd;
              bestX = nx;
              bestY = ny;
            } else if (dd < d2) {
              d2 = dd;
            }
          }
        }
        if (d2 - d1 < 2.2) {
          v = 0.92;
        } else {
          const shardAng = hash2(bestX, bestY, seedInt + 211) * Math.PI + rad;
          const proj = sx * Math.cos(shardAng) - y * Math.sin(shardAng);
          v = Math.sin(proj * freq * 1.15);
        }
      } else if (opts.style === 'speedlines') {
        // Manga action speedlines: dense around outer border, clean focus clear around center
        const dx = (sx - (hasCustomCenter ? cx : EW * 0.5)) / (EW * 0.5);
        const dy = (y - (hasCustomCenter ? cy : EH * 0.44)) / (EH * 0.5);
        const rNorm = Math.hypot(dx, dy);
        const th = Math.atan2(dy, dx);
        const primary = Math.sin(th * speedRays + rad);
        const vary = Math.sin(th * (speedRays * 0.37) + ph1) * 0.35 + Math.cos(th * 13 + ph2) * 0.25;
        const edgeFade = Math.max(0, Math.min(1, (rNorm - speedClear) * 2.2));
        v = (primary + vary) * edgeFade - (1 - edgeFade) * 0.8;
      } else if (opts.style === 'linen') {
        // Fine woven cross-linen collector finish
        const rx = sx * ca - y * sa;
        const ry = sx * sa + y * ca;
        const lf = freq * 1.35;
        const hThread = Math.sin(ry * lf) * (0.65 + 0.35 * Math.cos(rx * lf * 0.5));
        const vThread = Math.sin(rx * lf) * (0.65 + 0.35 * Math.cos(ry * lf * 0.5 + Math.PI * 0.5));
        v = Math.max(hThread, vThread) * 0.9;
      } else if (opts.style === 'vortex') {
        // Spinning Chakra / Rasengan spiral arms broken into orbiting micro-dashes
        const dx = sx - (hasCustomCenter ? cx : EW * 0.5);
        const dy = y - (hasCustomCenter ? cy : EH * 0.46);
        const r = Math.hypot(dx, dy);
        const th = Math.atan2(dy, dx);
        const spiral = Math.sin(th * vortexArms + r * vortexTwist + rad);
        const dash = Math.sin(r * freq * 0.88 + ph1);
        v = Math.min(spiral, dash) * 0.85 + spiral * 0.25;
      } else if (opts.style === 'sand') {
        // Sweeping wind-blown desert dunes with subtle directional grain
        const px = sx - offX, py = y - offY;
        const rx = px * ca - py * sa;
        const ry = px * sa + py * ca;
        const dune =
          Math.sin(rx * 0.015 + ph1) * (10 + warpAmp * 3.6) +
          Math.cos(rx * 0.007 + ry * 0.009 + ph2) * (6 + warpAmp * 2.0);
        const ridge = Math.sin((ry + dune) * freq * 0.92);
        const grain = Math.sin((rx * 0.55 + ry * 0.15) * freq * 0.6 + ph3) * 0.22;
        v = ridge * 0.88 + grain;
      } else if (opts.style === 'flames') {
        // Rising flickering fire tongues with nested contour shimmer
        const px = sx - offX, py = y - offY;
        const rise = py * 0.019 + ph1;
        const curl =
          Math.sin(rise) * (12 + warpAmp * 2.8) +
          Math.sin(py * 0.043 + px * 0.018 + ph2) * (5 + warpAmp * 1.3);
        const tongue = Math.sin((px + curl) * freq * 0.72);
        const flicker = Math.sin((px + curl * 0.65) * freq * 1.45 - py * 0.03 + ph3) * 0.35;
        v = tongue * 0.78 + flicker;
      } else if (opts.style === 'seigaiha') {
        // Traditional Japanese overlapping concentric wave arcs (Seigaiha)
        const R = seigaihaR;
        const rowH = R * 0.52;
        const colW = R * 2.0;
        const baseRow = Math.floor(y / rowH);
        let bestDist = -1;
        // Painter's order: check lower rows first so foreground waves overlap background waves
        for (let rIdx = baseRow + 2; rIdx >= baseRow - 1; rIdx--) {
          const cyW = rIdx * rowH;
          const shift = (rIdx & 1) ? R : 0;
          const colIdx = Math.round((sx - shift) / colW);
          const cxW = colIdx * colW + shift;
          const d = Math.hypot(sx - cxW, y - cyW);
          if (d <= R && y <= cyW + 1) {
            bestDist = d;
            break;
          }
        }
        v = bestDist >= 0 ? Math.sin(bestDist * freq * 1.12) : -0.8;
      } else {
        // asanoha: Traditional Japanese hemp-leaf 6-point origami star lattice
        const rx = (sx * ca - y * sa) / asanohaS;
        const ry = (sx * sa + y * ca) / asanohaS;
        // Convert to equilateral triangle barycentric coordinates
        const invSqrt3 = 0.57735027;
        const u = rx - ry * invSqrt3;
        const w = ry * 2 * invSqrt3;
        let fu = u - Math.floor(u);
        let fw = w - Math.floor(w);
        if (fu + fw > 1) {
          fu = 1 - fu;
          fw = 1 - fw;
        }
        const fv = 1 - fu - fw;
        // Outer triangle edges
        const edge = Math.min(fu, Math.min(fw, fv));
        // Internal 3 spokes from centroid (1/3, 1/3, 1/3) to each vertex
        const sp1 = Math.abs(fu - fw);
        const sp2 = Math.abs(fw - fv);
        const sp3 = Math.abs(fv - fu);
        const spoke = Math.min(sp1, Math.min(sp2, sp3)) * 0.577;
        const dLine = Math.min(edge, spoke);
        const thresh = 0.055 + (10 - opts.density) * 0.005;
        v = dLine < thresh ? 1 - (dLine / thresh) * 0.85 : -0.7;
      }

      // Sharpen into crisp embossed ridges (alpha 0..255, white RGB)
      const sharp = Math.max(0, Math.min(1, (v - 0.12) * 2.4));
      const idx = p * 4;
      out[idx] = 255;
      out[idx + 1] = 255;
      out[idx + 2] = 255;
      out[idx + 3] = zone !== 'both' && ((zone === 'holo' && !inHolo) || (zone === 'cutout' && inHolo)) ? 0 : Math.round(sharp * 255);
    }
  }

  ctx.putImageData(img, 0, 0);
  const webp = c.toDataURL('image/webp', 0.92);
  return webp.startsWith('data:image/webp') ? webp : c.toDataURL('image/png');
}

const ZONES: EmbossZone[] = ['both', 'holo', 'cutout'];
const b36 = (n: number, width: number) => Math.max(0, Math.round(n)).toString(36).padStart(width, '0').slice(-width);

/** Compact generator settings for the asset name (asset names max 48 chars): style, density, angle, warp, seed, zone, centers. */
export function encodeEmbossOpts(o: EmbossOptions): string {
  const st = Math.max(0, EMBOSS_STYLES.findIndex(([v]) => v === o.style)).toString(36);
  const hasC = typeof o.centerX === 'number' && typeof o.centerY === 'number';
  return st + b36(o.density, 1) + b36(o.angle, 2) + b36(o.warp, 1) + b36(o.seed, 4) + Math.max(0, ZONES.indexOf(o.zone ?? 'both'))
    + (hasC ? '1' + b36(o.centerX! * 99, 2) + b36(o.centerY! * 99, 2) : '0');
}

export function decodeEmbossOpts(s: string): EmbossOptions | null {
  if (!/^[0-9a-z]{10}(1[0-9a-z]{4}|0)$/.test(s)) return null;
  const f = (t: string) => parseInt(t, 36);
  const style = EMBOSS_STYLES[f(s[0])]?.[0];
  if (!style) return null;
  const o: EmbossOptions = { style, density: f(s[1]), angle: f(s.slice(2, 4)), warp: f(s[4]), seed: f(s.slice(5, 9)), zone: ZONES[+s[9]] ?? 'both' };
  if (s[10] === '1') { o.centerX = f(s.slice(11, 13)) / 99; o.centerY = f(s.slice(13, 15)) / 99; }
  return o;
}
