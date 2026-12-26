/**
 * 8-bit Cosmos Holo foil overlay (2000–2011 Pokémon cosmos).
 * Pure CPU ImageData on a fixed logical pixel grid. The canvas is scaled up
 * with nearest-neighbor so foil pixels stay crisp. Card art underneath stays HQ.
 */

export const COSMOS_GRID_W = 180;
export const COSMOS_GRID_H = 253;

export type CosmosShapeKind = 'speck' | 'disc' | 'ring' | 'diamond' | 'star4' | 'star8' | 'swirl';

interface Px { readonly dx: number; readonly dy: number; readonly core: number }

export interface CosmosShape {
  readonly kind: CosmosShapeKind;
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly layer: 0 | 1 | 2;
  readonly grooveAngle: number;
  readonly pixels: readonly Px[];
}

export interface CosmosField {
  readonly cardId: string;
  readonly shapes: readonly CosmosShape[];
}

const DEPTH = [0, 1.2, 2.4] as const;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

const HUES: readonly (readonly [number, number, number])[] = [
  [255, 56, 84], [255, 118, 42], [255, 196, 46], [188, 244, 54],
  [68, 238, 108], [48, 244, 188], [46, 224, 255], [64, 152, 255],
  [96, 92, 255], [156, 72, 255], [222, 76, 255], [255, 72, 182],
];

const STEPS = [0.46, 0.72, 0.94, 1] as const;
const LIFT = [10, 22, 44, 118] as const;

function palette(hue: number, step: number): [number, number, number] {
  const [r, g, b] = HUES[((hue % 12) + 12) % 12];
  const s = Math.max(0, Math.min(3, step));
  return [
    Math.min(255, Math.round(r * STEPS[s] + LIFT[s])),
    Math.min(255, Math.round(g * STEPS[s] + LIFT[s])),
    Math.min(255, Math.round(b * STEPS[s] + LIFT[s])),
  ];
}

function hashString(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function speck(size: number): Px[] {
  if (size <= 1) return [{ dx: 0, dy: 0, core: 1 }];
  return [
    { dx: 0, dy: 0, core: 1 }, { dx: 1, dy: 0, core: 1 },
    { dx: 0, dy: 1, core: 1 }, { dx: 1, dy: 1, core: 1 },
  ];
}

function disc(radius: number): Px[] {
  const out: Px[] = [];
  const r2 = (radius + 0.35) ** 2;
  const inner = Math.max(0.5, (radius - 0.85) ** 2);
  for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
    const d2 = dx * dx + dy * dy;
    if (d2 <= r2) out.push({ dx, dy, core: d2 <= inner ? 1 : 0.86 });
  }
  return out;
}

function ring(radius: number): Px[] {
  const out: Px[] = [];
  const outer = (radius + 0.4) ** 2;
  const inner = Math.max(0.5, (radius - 1.15) ** 2);
  for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
    const d2 = dx * dx + dy * dy;
    if (d2 <= outer && d2 >= inner) out.push({ dx, dy, core: 1 });
  }
  return out;
}

function diamond(radius: number): Px[] {
  const out: Px[] = [];
  for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
    const m = Math.abs(dx) + Math.abs(dy);
    if (m <= radius) out.push({ dx, dy, core: m <= Math.max(1, radius - 1) ? 1 : 0.85 });
  }
  return out;
}

function star4(radius: number): Px[] {
  const out: Px[] = [];
  const seen = new Set<number>();
  const add = (dx: number, dy: number, core: number) => {
    const key = (dx + 32) * 64 + (dy + 32);
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ dx, dy, core });
  };
  add(0, 0, 1);
  if (radius >= 3) { add(1, 0, 1); add(-1, 0, 1); add(0, 1, 1); add(0, -1, 1); }
  for (let d = 1; d <= radius; d++) {
    const c = d === radius ? 0.82 : 1;
    add(d, 0, c); add(-d, 0, c); add(0, d, c); add(0, -d, c);
  }
  return out;
}

function star8(radius: number): Px[] {
  const out = star4(radius);
  const seen = new Set(out.map((p) => (p.dx + 32) * 64 + (p.dy + 32)));
  const diag = Math.max(2, Math.round(radius * 0.65));
  for (let d = 1; d <= diag; d++) {
    const c = d === diag ? 0.82 : 0.94;
    for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
      const dx = sx * d, dy = sy * d;
      const key = (dx + 32) * 64 + (dy + 32);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ dx, dy, core: c });
    }
  }
  return out;
}

function swirl(radius: number, hand: 1 | -1, phase: number): Px[] {
  const out: Px[] = [];
  const seen = new Set<number>();
  const add = (cx: number, cy: number, big: boolean, core: number) => {
    const pts = big ? [[0, 0], [1, 0], [0, 1], [1, 1]] : [[0, 0]];
    for (const [ox, oy] of pts) {
      const dx = cx + ox, dy = cy + oy;
      const key = (dx + 64) * 128 + (dy + 64);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ dx, dy, core });
    }
  };
  add(0, 0, true, 1);
  for (let i = 1; i <= 28; i++) {
    const t = i / 28;
    const a = phase + hand * t * Math.PI * 4.2;
    const r = 1.8 + t * (radius - 1);
    add(Math.round(Math.cos(a) * r), Math.round(Math.sin(a) * r), i <= 6 || (i % 4 === 0 && i < 20), i <= 10 ? 1 : 0.9);
  }
  for (let j = 1; j <= 7; j++) {
    const t = j / 7;
    const a = phase + Math.PI + hand * t * Math.PI * 2.1;
    const r = 2 + t * radius * 0.65;
    add(Math.round(Math.cos(a) * r), Math.round(Math.sin(a) * r), j <= 2, 0.92);
  }
  return out;
}

export function generateCosmosField(cardId: string): CosmosField {
  const rng = createRng(hashString(cardId || 'cosmos'));
  const shapes: CosmosShape[] = [];
  const W = COSMOS_GRID_W, H = COSMOS_GRID_H;
  const layer = (): 0 | 1 | 2 => { const r = rng(); return r < 0.36 ? 0 : r < 0.7 ? 1 : 2; };
  const pos = (m: number): [number, number] => [
    Math.floor(m + rng() * (W - m * 2)),
    Math.floor(m + rng() * (H - m * 2)),
  ];
  const push = (kind: CosmosShapeKind, n: number, margin: number, size: () => number, pixels: (s: number) => Px[]) => {
    for (let i = 0; i < n; i++) {
      const [x, y] = pos(margin);
      const s = size();
      shapes.push({ kind, x, y, size: s, layer: layer(), grooveAngle: rng() * Math.PI, pixels: pixels(s) });
    }
  };
  push('speck', 115, 3, () => (rng() < 0.72 ? 1 : 2), speck);
  push('disc', 68, 6, () => { const r = rng(); return r < 0.34 ? 2 : r < 0.64 ? 3 : r < 0.84 ? 4 : r < 0.95 ? 5 : 6; }, disc);
  push('ring', 28, 7, () => (rng() < 0.4 ? 3 : rng() < 0.75 ? 4 : rng() < 0.92 ? 5 : 6), ring);
  push('diamond', 22, 5, () => (rng() < 0.55 ? 2 : rng() < 0.88 ? 3 : 4), diamond);
  push('star4', 24, 7, () => (rng() < 0.45 ? 3 : rng() < 0.82 ? 4 : 5), star4);
  push('star8', 14, 8, () => (rng() < 0.55 ? 4 : rng() < 0.88 ? 5 : 6), star8);
  for (let s = 0; s < 2; s++) {
    const radius = 9 + Math.floor(rng() * 3);
    const hand: 1 | -1 = rng() < 0.5 ? 1 : -1;
    const phase = rng() * Math.PI * 2;
    shapes.push({
      kind: 'swirl',
      x: Math.floor(W * (s === 0 ? 0.22 : 0.74)),
      y: Math.floor(H * (s === 0 ? 0.22 : 0.46)),
      size: radius,
      layer: s === 0 ? 0 : 1,
      grooveAngle: rng() * Math.PI,
      pixels: swirl(radius, hand, phase),
    });
  }
  return { cardId, shapes };
}

function wavelengthRgb(nm: number): [number, number, number] {
  if (nm < 380 || nm > 700) return [0, 0, 0];
  let r = 0, g = 0, b = 0;
  if (nm < 440) { r = (440 - nm) / 60; b = 1; }
  else if (nm < 490) { g = (nm - 440) / 50; b = 1; }
  else if (nm < 510) { g = 1; b = (510 - nm) / 20; }
  else if (nm < 580) { r = (nm - 510) / 70; g = 1; }
  else if (nm < 645) { r = 1; g = (645 - nm) / 65; }
  else r = 1;
  let atten = 1;
  if (nm < 415) atten = 0.3 + 0.7 * ((nm - 380) / 35);
  else if (nm > 660) atten = 0.3 + 0.7 * ((700 - nm) / 40);
  return [r * atten, g * atten, b * atten];
}

function hueIndex(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (d < 1e-5) return 6;
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  return Math.floor(((h + 15) % 360) / 30) % 12;
}

interface Lit { hue: number; level: number; spec: number; align: number }

function lightAt(u: number, v: number, yaw: number, pitch: number, groove: number, h: number, sigma: number): Lit {
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const ux = cy, uy = 0, uz = -sy;
  const vx = sy * sp, vy = cp, vz = cy * sp;
  const nx = sy * cp, ny = -sp, nz = cy * cp;
  const wx = u * ux + v * vx, wy = u * uy + v * vy, wz = u * uz + v * vz;
  const camZ = h * 2.65;
  let lx = -h * 0.58 - wx, ly = -h * 0.72 - wy, lz = h * 1.85 - wz;
  const ll = Math.hypot(lx, ly, lz) || 1; lx /= ll; ly /= ll; lz /= ll;
  let ex = -wx, ey = -wy, ez = camZ - wz;
  const el = Math.hypot(ex, ey, ez) || 1; ex /= el; ey /= el; ez /= el;
  const ca = Math.cos(groove), sa = Math.sin(groove);
  const gx = ca * ux + sa * vx, gy = ca * uy + sa * vy, gz = ca * uz + sa * vz;
  const tx = -sa * ux + ca * vx, ty = -sa * uy + ca * vy, tz = -sa * uz + ca * vz;
  const path = 1400 * Math.abs((lx + ex) * gx + (ly + ey) * gy + (lz + ez) * gz);
  const off = (lx + ex) * tx + (ly + ey) * ty + (lz + ez) * tz;
  const align = Math.exp(-(off * off) / (2 * sigma * sigma));
  const hx = lx + ex, hy = ly + ey, hz = lz + ez;
  const hl = Math.hypot(hx, hy, hz) || 1;
  const spec = Math.max(0, (hx * nx + hy * ny + hz * nz) / hl);
  let sr = 0, sg = 0, sb = 0, energy = 0;
  for (let n = 1; n <= 8; n++) {
    const lambda = path / n;
    if (lambda < 380 || lambda > 700) continue;
    const [wr, wg, wb] = wavelengthRgb(lambda);
    const ow = 1 / Math.pow(n, 0.55);
    sr += wr * ow; sg += wg * ow; sb += wb * ow;
    energy += Math.max(wr, wg, wb) * ow;
  }
  const hue = energy > 0.01 ? hueIndex(sr, sg, sb) : Math.floor(((path / 380) * 12) % 12);
  return { hue, level: energy * align * (0.45 + 0.55 * spec), spec, align };
}

function put(buf: Uint8ClampedArray, i: number, rgb: readonly [number, number, number], alpha: number): void {
  const p = i * 4;
  buf[p] = rgb[0]; buf[p + 1] = rgb[1]; buf[p + 2] = rgb[2]; buf[p + 3] = alpha;
}

/** Paint transparent 8-bit foil into a COSMOS_GRID_W × COSMOS_GRID_H buffer. px/py are pointer 0..1. */
export function paintCosmosPixels(buf: Uint8ClampedArray, field: CosmosField, px: number, py: number): void {
  const W = COSMOS_GRID_W, H = COSMOS_GRID_H;
  buf.fill(0);
  const yaw = Math.max(-16, Math.min(16, (px - 0.5) * 32)) * Math.PI / 180;
  const pitch = Math.max(-16, Math.min(16, (0.5 - py) * 32)) * Math.PI / 180;
  const halfW = W / 2, halfH = H / 2;

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const lit = lightAt(x + 0.5 - halfW, y + 0.5 - halfH, yaw, pitch, 0.42, H, 0.95);
      const bayer = (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
      const glare = Math.pow(lit.spec, 280);
      const i = y * W + x;
      if (glare > 0.08 && glare * 2.2 > bayer) {
        put(buf, i, glare > 1.1 ? [255, 253, 242] : palette(lit.hue, 3), 235);
        continue;
      }
      const cover = Math.min(0.42, lit.level * 0.32);
      if (cover > bayer) {
        const step = Math.min(2, Math.floor(Math.min(0.999, lit.level * 0.5) * 3));
        put(buf, i, palette(lit.hue, step), 210);
      }
    }
  }

  const maxTan = Math.tan(16 * Math.PI / 180);
  const ratioX = Math.sin(yaw) / maxTan;
  const ratioY = -Math.sin(pitch) / maxTan;

  for (let layer = 2; layer >= 0; layer--) {
    const sx = Math.round(DEPTH[layer] * ratioX);
    const sy = Math.round(DEPTH[layer] * ratioY);
    for (const shape of field.shapes) {
      if (shape.layer !== layer) continue;
      const cx = shape.x + sx;
      const cy = shape.y + sy;
      const lit = lightAt(cx + 0.5 - halfW, cy + 0.5 - halfH, yaw, pitch, shape.grooveAngle, H, shape.kind === 'swirl' ? 0.78 : 0.55);
      const intensity = lit.level * 2.55;
      if (intensity < 0.24) continue;
      const cont = Math.min(3.99, intensity * 1.15);
      const base = Math.floor(cont);
      const frac = cont - base;
      const solid = cont >= 1.05;
      const star = shape.kind === 'star4' || shape.kind === 'star8';
      const flare = star && lit.spec > 0.87 && lit.align > 0.68 && intensity > 1.85;
      let visible = false;
      for (const sp of shape.pixels) {
        const x = cx + sp.dx, y = cy + sp.dy;
        if (x < 0 || x >= W || y < 0 || y >= H) continue;
        visible = true;
        const bayer = (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
        const i = y * W + x;
        if (flare && Math.abs(sp.dx) <= 1 && Math.abs(sp.dy) <= 1) {
          put(buf, i, [255, 253, 242], 255);
          continue;
        }
        if (solid) {
          const step = Math.min(3, base + (frac * sp.core > bayer ? 1 : 0));
          put(buf, i, palette(lit.hue, step), 255);
        } else if (cont * sp.core > bayer) {
          put(buf, i, palette(lit.hue, 0), 255);
        }
      }
      if (flare && visible) {
        const ray = shape.size + 5;
        const dirs: readonly (readonly [number, number])[] = shape.kind === 'star8'
          ? [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]
          : [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (let d = 1; d <= ray; d++) {
          const col: [number, number, number] = d <= 3 ? [255, 253, 242] : d <= 6 ? [255, 238, 178] : palette(lit.hue, 3);
          for (const [dx, dy] of dirs) {
            if (shape.kind === 'star8' && Math.abs(dx) === 1 && Math.abs(dy) === 1 && d > Math.round(ray * 0.6)) continue;
            const x = cx + dx * d, y = cy + dy * d;
            if (x < 0 || x >= W || y < 0 || y >= H) continue;
            if (d > ray - 2 && (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16 > 0.55) continue;
            put(buf, y * W + x, col, 255);
          }
        }
      }
    }
  }
}
