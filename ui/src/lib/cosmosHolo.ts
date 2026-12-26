/**
 * HQ Cosmos Holo overlay (2000–2011 Pokémon cosmos foil).
 * Pure Canvas 2D, no WebGL. Draws a transparent foil layer at device resolution
 * over the native card image. Shapes are anti-aliased vector paths, seeded by card id.
 */

export type CosmosShapeKind = 'speck' | 'disc' | 'ring' | 'diamond' | 'star4' | 'star8' | 'swirl';

export interface CosmosShape {
  readonly kind: CosmosShapeKind;
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly layer: 0 | 1 | 2;
  readonly grooveAngle: number;
  readonly rot: number;
  readonly hand: 1 | -1;
}

export interface CosmosField {
  readonly cardId: string;
  readonly shapes: readonly CosmosShape[];
}

const LAYER_DEPTH = [0, 1.2, 2.4] as const;
const GROOVE_NM = 1400;
const MAX_ORDER = 8;

const HUES: readonly (readonly [number, number, number])[] = [
  [255, 56, 84], [255, 118, 42], [255, 196, 46], [188, 244, 54],
  [68, 238, 108], [48, 244, 188], [46, 224, 255], [64, 152, 255],
  [96, 92, 255], [156, 72, 255], [222, 76, 255], [255, 72, 182],
];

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

export function generateCosmosField(cardId: string): CosmosField {
  const rng = createRng(hashString(cardId || 'cosmos'));
  const shapes: CosmosShape[] = [];
  const layer = (): 0 | 1 | 2 => {
    const r = rng();
    return r < 0.36 ? 0 : r < 0.7 ? 1 : 2;
  };
  const add = (kind: CosmosShapeKind, count: number, size: () => number) => {
    for (let i = 0; i < count; i++) {
      shapes.push({
        kind,
        x: 0.04 + rng() * 0.92,
        y: 0.03 + rng() * 0.94,
        size: size(),
        layer: layer(),
        grooveAngle: rng() * Math.PI,
        rot: rng() * Math.PI,
        hand: rng() < 0.5 ? 1 : -1,
      });
    }
  };
  add('speck', 90, () => 0.004 + rng() * 0.005);
  add('disc', 46, () => 0.012 + rng() * 0.028);
  add('ring', 22, () => 0.016 + rng() * 0.026);
  add('diamond', 16, () => 0.012 + rng() * 0.018);
  add('star4', 18, () => 0.018 + rng() * 0.022);
  add('star8', 10, () => 0.02 + rng() * 0.024);
  for (let s = 0; s < 2; s++) {
    shapes.push({
      kind: 'swirl',
      x: s === 0 ? 0.18 + rng() * 0.22 : 0.58 + rng() * 0.24,
      y: s === 0 ? 0.16 + rng() * 0.28 : 0.42 + rng() * 0.28,
      size: 0.07 + rng() * 0.03,
      layer: s === 0 ? 1 : 2,
      grooveAngle: rng() * Math.PI,
      rot: rng() * Math.PI * 2,
      hand: rng() < 0.5 ? 1 : -1,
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
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d < 1e-5) return 6;
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  return Math.floor(((h + 15) % 360) / 30) % 12;
}

interface Lit {
  hue: number;
  level: number;
  spec: number;
  align: number;
}

/** Whole-shape grating sample: d(sin θL − sin θV) = nλ, d = 1400 nm, orders 1..8. */
function lightAt(
  u: number, v: number,
  yaw: number, pitch: number,
  grooveAngle: number,
  w: number, h: number,
): Lit {
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const ux = cy, uy = 0, uz = -sy;
  const vx = sy * sp, vy = cp, vz = cy * sp;
  const nx = sy * cp, ny = -sp, nz = cy * cp;

  const wx = u * ux + v * vx;
  const wy = u * uy + v * vy;
  const wz = u * uz + v * vz;
  const camZ = h * 2.65;
  const lampX = -h * 0.58;
  const lampY = -h * 0.72;
  const lampZ = h * 1.85;

  let lx = lampX - wx, ly = lampY - wy, lz = lampZ - wz;
  const lLen = Math.hypot(lx, ly, lz) || 1;
  lx /= lLen; ly /= lLen; lz /= lLen;
  let ex = -wx, ey = -wy, ez = camZ - wz;
  const eLen = Math.hypot(ex, ey, ez) || 1;
  ex /= eLen; ey /= eLen; ez /= eLen;

  const ca = Math.cos(grooveAngle), sa = Math.sin(grooveAngle);
  const gx = ca * ux + sa * vx, gy = ca * uy + sa * vy, gz = ca * uz + sa * vz;
  const tx = -sa * ux + ca * vx, ty = -sa * uy + ca * vy, tz = -sa * uz + ca * vz;
  const sinDiff = (lx + ex) * gx + (ly + ey) * gy + (lz + ez) * gz;
  const pathDiff = GROOVE_NM * Math.abs(sinDiff);
  const offPlane = (lx + ex) * tx + (ly + ey) * ty + (lz + ez) * tz;
  const align = Math.exp(-(offPlane * offPlane) / (2 * 0.55 * 0.55));
  const hx = lx + ex, hy = ly + ey, hz = lz + ez;
  const hLen = Math.hypot(hx, hy, hz) || 1;
  const spec = Math.max(0, (hx * nx + hy * ny + hz * nz) / hLen);

  let sr = 0, sg = 0, sb = 0, energy = 0;
  for (let n = 1; n <= MAX_ORDER; n++) {
    const lambda = pathDiff / n;
    if (lambda < 380 || lambda > 700) continue;
    const [wr, wg, wb] = wavelengthRgb(lambda);
    const ow = 1 / Math.pow(n, 0.55);
    sr += wr * ow; sg += wg * ow; sb += wb * ow;
    energy += Math.max(wr, wg, wb) * ow;
  }
  const hue = energy > 0.01 ? hueIndex(sr, sg, sb) : Math.floor(((pathDiff / 380) * 12) % 12);
  const level = Math.min(1, energy * align * (0.45 + 0.55 * spec) * 1.35);
  void w;
  return { hue, level, spec, align };
}

function rgba(hue: number, alpha: number, lift = 0): string {
  const [r, g, b] = HUES[hue] ?? HUES[6];
  const rr = Math.min(255, Math.round(r + (255 - r) * lift));
  const gg = Math.min(255, Math.round(g + (255 - g) * lift));
  const bb = Math.min(255, Math.round(b + (255 - b) * lift));
  return 'rgba(' + rr + ',' + gg + ',' + bb + ',' + alpha.toFixed(3) + ')';
}

function starPath(ctx: CanvasRenderingContext2D, points: number, outer: number, inner: number, rot: number): void {
  ctx.beginPath();
  const n = points * 2;
  for (let i = 0; i < n; i++) {
    const a = rot - Math.PI / 2 + (i * Math.PI) / points;
    const r = i % 2 === 0 ? outer : inner;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawShape(ctx: CanvasRenderingContext2D, shape: CosmosShape, unit: number): void {
  const s = shape.size * unit;
  if (shape.kind === 'speck' || shape.kind === 'disc') {
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(0.6, s), 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  if (shape.kind === 'ring') {
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(1.2, s), 0, Math.PI * 2);
    ctx.lineWidth = Math.max(0.8, s * 0.28);
    ctx.stroke();
    return;
  }
  if (shape.kind === 'diamond') {
    ctx.save();
    ctx.rotate(shape.rot);
    ctx.beginPath();
    ctx.moveTo(0, -s);
    ctx.lineTo(s * 0.72, 0);
    ctx.lineTo(0, s);
    ctx.lineTo(-s * 0.72, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    return;
  }
  if (shape.kind === 'star4' || shape.kind === 'star8') {
    starPath(ctx, shape.kind === 'star4' ? 4 : 8, s, s * (shape.kind === 'star4' ? 0.38 : 0.46), shape.rot);
    ctx.fill();
    return;
  }
  // swirl of specks
  const dots = 26;
  for (let i = 0; i < dots; i++) {
    const t = i / (dots - 1);
    const a = shape.rot + shape.hand * t * Math.PI * 3.8;
    const r = s * (0.12 + t * 0.88);
    const rad = Math.max(0.55, s * (0.09 - t * 0.045));
    ctx.beginPath();
    ctx.arc(Math.cos(a) * r, Math.sin(a) * r, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let j = 1; j <= 8; j++) {
    const t = j / 8;
    const a = shape.rot + Math.PI + shape.hand * t * Math.PI * 2.2;
    const r = s * (0.16 + t * 0.55);
    ctx.beginPath();
    ctx.arc(Math.cos(a) * r, Math.sin(a) * r, Math.max(0.5, s * 0.055), 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * Paint the transparent HQ cosmos foil.
 * px/py are pointer positions in 0..1. Coordinates are CSS pixels; caller applies DPR transform.
 */
export function paintCosmosHolo(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  field: CosmosField,
  px: number,
  py: number,
): void {
  ctx.clearRect(0, 0, width, height);
  if (width < 2 || height < 2) return;

  const yaw = Math.max(-16, Math.min(16, (px - 0.5) * 32)) * Math.PI / 180;
  const pitch = Math.max(-16, Math.min(16, (0.5 - py) * 32)) * Math.PI / 180;
  const unit = width;

  // Plain diffractive film: soft spectral wash that slides with the lean.
  const film = lightAt(0, 0, yaw, pitch, 0.42, width, height);
  const gx = width * (0.15 + px * 0.7);
  const gy = height * (0.1 + py * 0.55);
  const grad = ctx.createLinearGradient(gx - width * 0.55, gy - height * 0.35, gx + width * 0.55, gy + height * 0.45);
  for (let i = 0; i <= 6; i++) {
    const hue = (film.hue + i * 2) % 12;
    grad.addColorStop(i / 6, rgba(hue, 0.16 + film.level * 0.1));
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Small specular glare spot, follows the pointer.
  const glareR = Math.max(10, width * 0.16);
  const glare = ctx.createRadialGradient(width * px, height * py, 0, width * px, height * py, glareR);
  glare.addColorStop(0, 'rgba(255,252,245,0.55)');
  glare.addColorStop(0.35, 'rgba(255,244,220,0.18)');
  glare.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glare;
  ctx.fillRect(0, 0, width, height);

  const leanX = Math.sin(yaw);
  const leanY = Math.sin(pitch);
  const depthScale = width / 180;

  for (let layer = 2; layer >= 0; layer--) {
    const shiftX = LAYER_DEPTH[layer] * depthScale * leanX * 3.2;
    const shiftY = -LAYER_DEPTH[layer] * depthScale * leanY * 3.2;
    for (const shape of field.shapes) {
      if (shape.layer !== layer) continue;
      const cx = shape.x * width + shiftX;
      const cy = shape.y * height + shiftY;
      const lit = lightAt(cx - width / 2, cy - height / 2, yaw, pitch, shape.grooveAngle, width, height);
      if (lit.level < 0.08) continue;
      const alpha = Math.min(0.92, 0.28 + lit.level * 0.7);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.fillStyle = rgba(lit.hue, alpha, lit.level * 0.25);
      ctx.strokeStyle = ctx.fillStyle;
      drawShape(ctx, shape, unit);

      const isStar = shape.kind === 'star4' || shape.kind === 'star8';
      if (isStar && lit.spec > 0.9 && lit.align > 0.55 && lit.level > 0.35) {
        const ray = shape.size * unit * 2.4;
        ctx.strokeStyle = 'rgba(255,252,240,0.9)';
        ctx.lineWidth = Math.max(0.7, unit * 0.004);
        ctx.lineCap = 'round';
        const arms = shape.kind === 'star8' ? 8 : 4;
        for (let i = 0; i < arms; i++) {
          const a = shape.rot - Math.PI / 2 + (i * Math.PI * 2) / arms;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * shape.size * unit * 0.4, Math.sin(a) * shape.size * unit * 0.4);
          ctx.lineTo(Math.cos(a) * ray, Math.sin(a) * ray);
          ctx.stroke();
        }
        ctx.fillStyle = 'rgba(255,253,246,0.85)';
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(1, shape.size * unit * 0.28), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }
}
