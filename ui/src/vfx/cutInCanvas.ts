// Procedural Canvas 2D renderer for all 7 Naruto TCG Cut-In archetypes.
// Uses perfect-freehand filled calligraphic polygons (zero blunt stroked lines) + deterministic seeded motion.
import { getStroke, type StrokeOptions } from 'perfect-freehand';
import {
  clamp01,
  easeOutCubic,
  easeOutExpo,
  getChakraPalette,
  lerp,
  mulberry32,
  pulseEnvelope,
  remap,
  smoothstep,
  type CutInPayload,
} from './cutInTypes';

type Pt = [number, number, number]; // x, y, pressure

/** Renders a perfect-freehand outline as a razor-tapered FILLED polygon (never stroked). */
function fillFreehand(
  ctx: CanvasRenderingContext2D,
  points: Pt[],
  opts: StrokeOptions,
  fillStyle: string | CanvasGradient,
  alpha = 1,
  shadowColor?: string,
  shadowBlur = 0,
): void {
  if (points.length < 2 || alpha <= 0.005) return;
  const poly = getStroke(points, {
    simulatePressure: false,
    smoothing: 0.55,
    streamline: 0.45,
    ...opts,
  });
  if (poly.length < 3) return;
  ctx.save();
  ctx.globalAlpha = clamp01(alpha);
  ctx.fillStyle = fillStyle;
  if (shadowColor && shadowBlur > 0) {
    ctx.shadowColor = shadowColor;
    ctx.shadowBlur = shadowBlur;
  }
  ctx.beginPath();
  ctx.moveTo(poly[0][0], poly[0][1]);
  for (let i = 1; i < poly.length; i++) {
    const prev = poly[i - 1];
    const curr = poly[i];
    ctx.quadraticCurveTo(prev[0], prev[1], (prev[0] + curr[0]) * 0.5, (prev[1] + curr[1]) * 0.5);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Draws tapered radial manga focus wedges (shuchu-sen) around the stage perimeter. */
function drawShuchuSen(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  w: number,
  h: number,
  innerRadius: number,
  count: number,
  color: string,
  alpha: number,
  seed: number,
  jitterPhase = 0,
): void {
  if (alpha <= 0.005) return;
  const rng = mulberry32(seed);
  const outerR = Math.hypot(w, h) * 0.78;
  ctx.save();
  ctx.globalAlpha = clamp01(alpha);
  ctx.fillStyle = color;
  for (let i = 0; i < count; i++) {
    const baseAngle = (i / count) * Math.PI * 2 + (rng() - 0.5) * (Math.PI * 2 / count) * 0.65;
    const angle = baseAngle + Math.sin(jitterPhase + i * 1.7) * 0.006;
    const tipR = innerRadius * (0.86 + rng() * 0.34);
    const halfSpread = (0.0045 + rng() * 0.011);
    const tipX = cx + Math.cos(angle) * tipR;
    const tipY = cy + Math.sin(angle) * tipR;
    const out1X = cx + Math.cos(angle - halfSpread) * outerR;
    const out1Y = cy + Math.sin(angle - halfSpread) * outerR;
    const out2X = cx + Math.cos(angle + halfSpread) * outerR;
    const out2Y = cy + Math.sin(angle + halfSpread) * outerR;
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(out1X, out1Y);
    ctx.lineTo(out2X, out2Y);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/** Draws a slim, needle-tapered diamond spark shard (filled polygon, never a blunt line). */
function drawSparkShard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  len: number,
  width: number,
  color: string,
  alpha: number,
): void {
  if (alpha <= 0.005 || len < 1) return;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const nx = -sin * width * 0.5;
  const ny = cos * width * 0.5;
  const mx = x + cos * len * 0.35;
  const my = y + sin * len * 0.35;
  const tipX = x + cos * len;
  const tipY = y + sin * len;
  ctx.save();
  ctx.globalAlpha = clamp01(alpha);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(mx + nx, my + ny);
  ctx.lineTo(tipX, tipY);
  ctx.lineTo(mx - nx, my - ny);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Generates points along a quadratic bezier curve with custom pressure curve for calligraphic slashes. */
function sampleQuadCurve(
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
  steps: number,
  tStart: number,
  tEnd: number,
  pressureFn?: (u: number) => number,
): Pt[] {
  const pts: Pt[] = [];
  const span = tEnd - tStart;
  if (span <= 0.01) return pts;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const t = tStart + u * span;
    const mt = 1 - t;
    const x = mt * mt * x0 + 2 * mt * t * cx + t * t * x1;
    const y = mt * mt * y0 + 2 * mt * t * cy + t * t * y1;
    const p = pressureFn ? pressureFn(u) : Math.sin(u * Math.PI) * 0.85 + 0.15;
    pts.push([x, y, p]);
  }
  return pts;
}

/** Draws a procedural jagged lightning bolt as filled tapered segments (no blunt strokes). */
function drawLightningBolt(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  thickness: number,
  jitter: number,
  seed: number,
  outerColor: string,
  coreColor: string,
  alpha: number,
): void {
  if (alpha <= 0.01) return;
  const rng = mulberry32(seed);
  const segs = 10;
  const pts: Pt[] = [];
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.max(1, Math.hypot(dx, dy));
  const nx = -dy / len;
  const ny = dx / len;
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const env = Math.sin(u * Math.PI);
    const offset = i === 0 || i === segs ? 0 : (rng() - 0.5) * 2 * jitter * env;
    const x = x0 + dx * u + nx * offset;
    const y = y0 + dy * u + ny * offset;
    pts.push([x, y, Math.max(0.08, (1 - u * 0.55) * (0.55 + env * 0.45))]);
  }
  fillFreehand(
    ctx,
    pts,
    { size: thickness * 1.9, thinning: 0.72, smoothing: 0.15, streamline: 0.1, start: { cap: false, taper: 18 }, end: { cap: false, taper: 42 } },
    outerColor,
    alpha * 0.75,
    outerColor,
    12,
  );
  fillFreehand(
    ctx,
    pts,
    { size: thickness * 0.78, thinning: 0.75, smoothing: 0.1, streamline: 0.1, start: { cap: false, taper: 14 }, end: { cap: false, taper: 38 } },
    coreColor,
    alpha,
  );
}

// ---------------------------------------------------------------------------
// 1. SUMMON — Expanding Kuchiyose Summoning Seal + Layered Anime Smoke Clouds
// ---------------------------------------------------------------------------
function drawSummonBack(ctx: CanvasRenderingContext2D, cut: CutInPayload, p: number, w: number, h: number): void {
  const pal = getChakraPalette(cut.color);
  const cx = cut.mine ? w * 0.30 : w * 0.70;
  const cy = h * 0.44;
  const baseR = Math.min(w, h) * 0.42;

  const grow = easeOutExpo(remap(p, 0.0, 0.30));
  const fade = 1 - smoothstep(0.68, 0.96, p);
  const alpha = fade * (0.95 - 0.15 * smoothstep(0.3, 0.7, p));
  if (alpha <= 0.01) return;

  const r = baseR * (0.45 + 0.65 * grow);
  const rot = (cut.mine ? 1 : -1) * p * 1.35;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.globalAlpha = clamp01(alpha);

  // Subtle amber/chakra aura disc behind the Torii
  const grad = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r * 1.15);
  grad.addColorStop(0, `rgba(${pal.rgb}, 0.32)`);
  grad.addColorStop(0.6, 'rgba(232, 106, 12, 0.10)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.15, 0, Math.PI * 2);
  ctx.fill();

  // Concentric Kuchiyose geometric seal rings
  ctx.rotate(rot);
  ctx.strokeStyle = '#f5b971';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = pal.bright;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.84, 0, Math.PI * 2);
  ctx.stroke();

  // 16 tapered seal ticks between outer and inner rings
  ctx.fillStyle = '#fde6c4';
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const isMajor = i % 2 === 0;
    const r0 = r * (isMajor ? 0.84 : 0.88);
    const r1 = r * 0.99;
    const hw = isMajor ? 0.032 : 0.014;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
    ctx.lineTo(Math.cos(a - hw) * r1, Math.sin(a - hw) * r1);
    ctx.lineTo(Math.cos(a + hw) * r1, Math.sin(a + hw) * r1);
    ctx.closePath();
    ctx.fill();
  }

  // Inner counter-rotating octagonal shinobi seal star
  ctx.rotate(-rot * 2.1);
  ctx.strokeStyle = 'rgba(255, 224, 178, 0.72)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (let i = 0; i <= 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const rr = i % 2 === 0 ? r * 0.72 : r * 0.56;
    if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.stroke();

  ctx.restore();
}

function drawSummonFront(ctx: CanvasRenderingContext2D, cut: CutInPayload, p: number, w: number, h: number): void {
  const rng = mulberry32(cut.seed + 101);
  const cx = cut.mine ? w * 0.30 : w * 0.70;
  const cy = h * 0.44;
  const span = Math.min(w, h) * 0.44;

  // Anime billowing puff-of-smoke clouds bursting outward from Torii perimeter on entry
  const puffLife = remap(p, 0.04, 0.76);
  if (puffLife <= 0 || puffLife >= 1) return;
  const expand = easeOutExpo(puffLife);
  const puffFade = (1 - smoothstep(0.45, 1, puffLife)) * smoothstep(0, 0.14, puffLife);

  const count = 14;
  ctx.save();
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + (rng() - 0.5) * 0.38;
    const dist = span * (0.38 + rng() * 0.45) * (0.45 + 0.72 * expand);
    const px = cx + Math.cos(angle) * dist;
    const py = cy + Math.sin(angle) * dist * 0.85 - expand * 10;
    // Keep puffs clear of the bottom text zone
    if (py > h * 0.74) continue;
    const rad = (14 + rng() * 18) * (0.65 + 0.55 * expand);
    const isDark = i % 3 === 0;

    ctx.globalAlpha = clamp01(puffFade * (isDark ? 0.58 : 0.74));
    ctx.fillStyle = isDark ? '#323645' : '#ece5d6';
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, Math.PI * 2);
    ctx.fill();

    // Crisp cel-shaded rim arc on each smoke puff
    ctx.globalAlpha = clamp01(puffFade * 0.72);
    ctx.strokeStyle = isDark ? '#687089' : '#fffbf0';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(px, py, rad * 0.88, angle - 0.9, angle + 0.9);
    ctx.stroke();
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// 2. ATTACK — Calligraphic Blade Slash (perfect-freehand) + Directional Sparks
// ---------------------------------------------------------------------------
function drawAttackBack(ctx: CanvasRenderingContext2D, cut: CutInPayload, p: number, w: number, h: number): void {
  const pal = getChakraPalette(cut.color);
  const flash = pulseEnvelope(p, 0.14, 0.18, 0.24, 0.34);
  if (flash > 0.01) {
    ctx.save();
    ctx.globalAlpha = flash * 0.24;
    ctx.fillStyle = pal.bright;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
}

function drawAttackFront(ctx: CanvasRenderingContext2D, cut: CutInPayload, p: number, w: number, h: number): void {
  const pal = getChakraPalette(cut.color);
  const dir = cut.mine ? 1 : -1;

  // Calligraphic crescent blade slash whipping cleanly along the top edge of the -11deg eye-slit wedge
  const sweepStart = remap(p, 0.06, 0.30);
  const sweepTail = remap(p, 0.22, 0.56);
  const slashAlpha = 1 - smoothstep(0.46, 0.68, p);

  if (sweepStart > 0.02 && slashAlpha > 0.01) {
    const x0 = dir > 0 ? -w * 0.06 : w * 1.06;
    const y0 = h * 0.44;
    const cx = w * 0.50;
    const cy = h * 0.20;
    const x1 = dir > 0 ? w * 1.06 : -w * 0.06;
    const y1 = h * 0.18;

    const head = easeOutExpo(sweepStart);
    const tail = easeOutCubic(sweepTail) * 0.72;
    const pts = sampleQuadCurve(x0, y0, cx, cy, x1, y1, 24, tail, head, (u) => Math.sin(u * Math.PI) * 0.9 + 0.1);

    // Outer ember rim silhouette
    fillFreehand(
      ctx,
      pts,
      { size: 22, thinning: 0.82, start: { cap: false, taper: 85 }, end: { cap: false, taper: 95 } },
      '#e86a0c',
      slashAlpha * 0.85,
      '#e86a0c',
      16,
    );
    // Mid chakra blade body
    fillFreehand(
      ctx,
      pts,
      { size: 14, thinning: 0.82, start: { cap: false, taper: 80 }, end: { cap: false, taper: 90 } },
      pal.bright,
      slashAlpha * 0.95,
    );
    // Needle-sharp white-hot core
    fillFreehand(
      ctx,
      pts,
      { size: 6.5, thinning: 0.85, start: { cap: false, taper: 75 }, end: { cap: false, taper: 88 } },
      '#ffffff',
      slashAlpha,
    );
  }

  // Directional spark needles spraying along the slash vector (above nameplate zone)
  const sparkP = remap(p, 0.16, 0.78);
  if (sparkP > 0 && sparkP < 1) {
    const rng = mulberry32(cut.seed + 202);
    const baseAngle = dir > 0 ? -0.19 : Math.PI + 0.19;
    const fade = 1 - smoothstep(0.45, 1, sparkP);
    const e = easeOutExpo(sparkP);
    for (let i = 0; i < 16; i++) {
      const a = baseAngle + (rng() - 0.5) * 0.55;
      const sx = w * (0.28 + rng() * 0.44) + Math.cos(a) * e * w * (0.22 + rng() * 0.25);
      const sy = h * (0.24 + rng() * 0.22) + Math.sin(a) * e * h * 0.28;
      if (sy > h * 0.66) continue;
      const len = (14 + rng() * 24) * (1 - sparkP * 0.45);
      drawSparkShard(ctx, sx, sy, a, len, 2.4 + rng() * 2.2, i % 3 === 0 ? '#ffffff' : pal.bright, fade * 0.92);
    }
  }
}

// ---------------------------------------------------------------------------
// 3. ABILITY — Concentric Chakra Pulse Shockwaves + Circuit Rings + Aura Wisps
// ---------------------------------------------------------------------------
function drawAbilityBack(ctx: CanvasRenderingContext2D, cut: CutInPayload, p: number, w: number, h: number): void {
  const pal = getChakraPalette(cut.color);
  const cx = cut.mine ? w * 0.46 : w * 0.54;
  const cy = h * 0.42;
  const maxR = Math.min(w, h) * 0.58;
  const fade = 1 - smoothstep(0.72, 0.98, p);
  if (fade <= 0.01) return;

  ctx.save();
  ctx.translate(cx, cy);

  // Soft chakra core glow behind the octagon
  const glowR = maxR * 0.95;
  const grad = ctx.createRadialGradient(0, 0, glowR * 0.15, 0, 0, glowR);
  grad.addColorStop(0, `rgba(${pal.rgb}, 0.34)`);
  grad.addColorStop(0.65, `rgba(${pal.rgb}, 0.10)`);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = fade;
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, glowR, 0, Math.PI * 2);
  ctx.fill();

  // 3 staggered concentric octagonal chakra pulse shockwaves
  for (let i = 0; i < 3; i++) {
    const rp = remap(p, i * 0.11, 0.62 + i * 0.11);
    if (rp <= 0 || rp >= 1) continue;
    const rad = lerp(maxR * 0.36, maxR * 1.15, easeOutCubic(rp));
    const a = (1 - rp) * 0.85 * fade;
    ctx.globalAlpha = a;
    ctx.strokeStyle = i === 0 ? pal.hot : pal.bright;
    ctx.lineWidth = lerp(3.4, 0.8, rp);
    ctx.beginPath();
    for (let k = 0; k <= 8; k++) {
      const ang = (k / 8) * Math.PI * 2 + Math.PI / 8;
      const vx = Math.cos(ang) * rad;
      const vy = Math.sin(ang) * rad;
      if (k === 0) ctx.moveTo(vx, vy);
      else ctx.lineTo(vx, vy);
    }
    ctx.closePath();
    ctx.stroke();
  }

  // Counter-rotating dashed chakra-circuit rings with diamond nodes
  const circuitR = maxR * 0.64;
  ctx.rotate(p * 1.8);
  ctx.globalAlpha = fade * 0.85;
  ctx.strokeStyle = pal.mid;
  ctx.lineWidth = 2;
  ctx.setLineDash([14, 10]);
  ctx.beginPath();
  ctx.arc(0, 0, circuitR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2;
    const nx = Math.cos(ang) * circuitR;
    const ny = Math.sin(ang) * circuitR;
    ctx.fillStyle = pal.hot;
    ctx.beginPath();
    ctx.moveTo(nx, ny - 5);
    ctx.lineTo(nx + 5, ny);
    ctx.lineTo(nx, ny + 5);
    ctx.lineTo(nx - 5, ny);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

function drawAbilityFront(ctx: CanvasRenderingContext2D, cut: CutInPayload, p: number, w: number, h: number): void {
  const pal = getChakraPalette(cut.color);
  const cx = cut.mine ? w * 0.46 : w * 0.54;
  const cy = h * 0.42;
  const rng = mulberry32(cut.seed + 303);
  const fade = pulseEnvelope(p, 0.05, 0.22, 0.72, 0.95);
  if (fade <= 0.01) return;

  // Rising vertical tapered chakra aura wisps framing the octagon sides (clear of lower nameplate)
  for (let i = 0; i < 6; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const spreadX = side * (w * 0.16 + rng() * w * 0.14);
    const startY = cy + h * (0.14 + rng() * 0.10) - p * h * 0.14;
    const rise = h * (0.20 + rng() * 0.14);
    const curve = side * (12 + rng() * 14);
    const pts = sampleQuadCurve(
      cx + spreadX,
      Math.min(startY, h * 0.64),
      cx + spreadX + curve,
      Math.min(startY, h * 0.64) - rise * 0.5,
      cx + spreadX - curve * 0.4,
      Math.min(startY, h * 0.64) - rise,
      12,
      0,
      1,
      (u) => Math.sin(u * Math.PI),
    );
    fillFreehand(
      ctx,
      pts,
      { size: 6.5, thinning: 0.85, start: { cap: false, taper: 45 }, end: { cap: false, taper: 65 } },
      i % 2 === 0 ? pal.bright : pal.hot,
      fade * 0.78,
      pal.mid,
      8,
    );
  }

  // Rising diamond chakra motes
  for (let i = 0; i < 14; i++) {
    const mx = cx + (rng() - 0.5) * w * 0.62;
    const my = cy + h * 0.24 - ((p * 0.85 + rng() * 0.4) % 1) * h * 0.55;
    if (my > h * 0.66) continue;
    drawSparkShard(ctx, mx, my, -Math.PI / 2, 7 + rng() * 9, 2.5, i % 3 === 0 ? '#ffffff' : pal.bright, fade * 0.85);
  }
}

// ---------------------------------------------------------------------------
// 4. LEADER EFFECT — Golden Shinobi Mandala + Ink Calligraphy Sweep + Shuchu-Sen
// ---------------------------------------------------------------------------
function drawLeaderBack(ctx: CanvasRenderingContext2D, cut: CutInPayload, p: number, w: number, h: number): void {
  const cx = w * 0.5;
  const cy = h * 0.46;
  const fade = pulseEnvelope(p, 0.04, 0.20, 0.74, 0.96);
  if (fade <= 0.01) return;

  // Radiating golden-ember shuchu-sen around left & right edges
  drawShuchuSen(ctx, cx, cy, w, h, Math.min(w, h) * 0.30, 44, 'rgba(245, 185, 113, 0.28)', fade, cut.seed + 401, p * 4);

  // Regal golden-ember geometric shinobi mandala behind centered portrait crest
  const r = Math.min(w, h) * 0.39 * easeOutBackSafe(remap(p, 0.04, 0.30));
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(p * 0.55);
  ctx.globalAlpha = fade * 0.82;
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#fde68a';
  ctx.lineWidth = 1.1;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.72);
    ctx.lineTo(Math.cos(a) * r * 1.06, Math.sin(a) * r * 1.06);
    ctx.stroke();
  }
  ctx.restore();

  // Sweeping tapered ink-calligraphy brushstroke behind the crest (strictly in mid-band, above letterbox)
  const brushHead = easeOutExpo(remap(p, 0.08, 0.38));
  if (brushHead > 0.05) {
    const dir = cut.mine ? 1 : -1;
    const x0 = dir > 0 ? w * 0.04 : w * 0.96;
    const x1 = dir > 0 ? w * 0.96 : w * 0.04;
    const pts = sampleQuadCurve(x0, h * 0.52, w * 0.5, h * 0.42, x1, h * 0.48, 22, 0, brushHead, (u) => 0.4 + Math.sin(u * Math.PI) * 0.6);
    fillFreehand(
      ctx,
      pts,
      { size: 32, thinning: 0.68, start: { cap: false, taper: 70 }, end: { cap: false, taper: 85 } },
      'rgba(232, 106, 12, 0.45)',
      fade,
    );
    fillFreehand(
      ctx,
      pts,
      { size: 12, thinning: 0.78, start: { cap: false, taper: 65 }, end: { cap: false, taper: 85 } },
      '#fcd34d',
      fade * 0.85,
    );
  }
}

function drawLeaderFront(ctx: CanvasRenderingContext2D, cut: CutInPayload, p: number, w: number, h: number): void {
  const rng = mulberry32(cut.seed + 404);
  const fade = pulseEnvelope(p, 0.12, 0.28, 0.74, 0.96);
  if (fade <= 0.01) return;

  // Drifting gold ember diamond flakes strictly inside the cinema aperture (between top & bottom letterbox)
  for (let i = 0; i < 18; i++) {
    const ex = w * (0.06 + rng() * 0.88) + Math.sin(p * 5 + i) * 8;
    const ey = h * (0.20 + rng() * 0.50) - p * 18;
    const size = 2.5 + rng() * 3.5;
    ctx.save();
    ctx.globalAlpha = fade * (0.55 + rng() * 0.45);
    ctx.fillStyle = i % 2 === 0 ? '#fde68a' : '#f97316';
    ctx.translate(ex, ey);
    ctx.rotate(Math.PI / 4 + p * 2);
    ctx.fillRect(-size * 0.5, -size * 0.5, size, size);
    ctx.restore();
  }
}

function easeOutBackSafe(t: number): number {
  const c = clamp01(t);
  return 1 + 1.4 * Math.pow(c - 1, 3) + 0.4 * Math.pow(c - 1, 2);
}

// ---------------------------------------------------------------------------
// 5. EX SUMMON — Impact Flash + Shockwave + Jagged Seam Cracks + Vortex Ribbons
// ---------------------------------------------------------------------------
function drawExSummonBack(ctx: CanvasRenderingContext2D, cut: CutInPayload, p: number, w: number, h: number): void {
  const pal = getChakraPalette(cut.color);
  const cx = w * 0.5;
  const cy = h * 0.44;
  const fade = pulseEnvelope(p, 0.08, 0.22, 0.76, 0.98);
  if (fade <= 0.01) return;

  // Dense peripheral manga shuchu-sen focus wedges
  drawShuchuSen(ctx, cx, cy, w, h, Math.min(w, h) * 0.26, 60, `rgba(${pal.rgb}, 0.34)`, fade, cut.seed + 501, p * 7);
  drawShuchuSen(ctx, cx, cy, w, h, Math.min(w, h) * 0.34, 28, 'rgba(255, 255, 255, 0.25)', fade * 0.85, cut.seed + 502, p * 5);
}

function drawExSummonFront(ctx: CanvasRenderingContext2D, cut: CutInPayload, p: number, w: number, h: number): void {
  const pal = getChakraPalette(cut.color);
  const cx = w * 0.5;
  const cy = h * 0.44;

  // 1-frame high-contrast impact flash right as the 3 diagonal shards lock together
  const flash = pulseEnvelope(p, 0.14, 0.17, 0.21, 0.28);
  if (flash > 0.01) {
    ctx.save();
    ctx.globalAlpha = flash * 0.52;
    ctx.fillStyle = '#fff7ed';
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  // Expanding radial shockwave ring
  const ringP = remap(p, 0.16, 0.60);
  if (ringP > 0 && ringP < 1) {
    const rad = lerp(w * 0.08, w * 0.78, easeOutExpo(ringP));
    ctx.save();
    ctx.globalAlpha = (1 - ringP) * 0.9;
    ctx.strokeStyle = pal.hot;
    ctx.lineWidth = lerp(7, 1, ringP);
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Jagged ink-crack energy seams radiating along the two diagonal triptych shard seams
  const seamFade = pulseEnvelope(p, 0.15, 0.22, 0.65, 0.88);
  if (seamFade > 0.01) {
    drawLightningBolt(ctx, w * 0.39, h * 0.07, w * 0.31, h * 0.69, 4.2, 7, cut.seed + 511, '#e86a0c', '#ffffff', seamFade * 0.94);
    drawLightningBolt(ctx, w * 0.71, h * 0.07, w * 0.63, h * 0.69, 4.2, 7, cut.seed + 512, pal.mid, '#ffffff', seamFade * 0.94);
  }

  // Swirling perfect-freehand tapered chakra-vortex ribbons
  const ribP = remap(p, 0.16, 0.84);
  if (ribP > 0 && ribP < 1) {
    const ribFade = 1 - smoothstep(0.55, 1, ribP);
    const sweep = easeOutExpo(Math.min(1, ribP * 1.45));
    const tail = Math.max(0, ribP - 0.32) * 1.1;
    const pts1 = sampleQuadCurve(w * 0.02, h * 0.64, w * 0.48, h * 0.12, w * 0.98, h * 0.30, 20, tail, sweep);
    const pts2 = sampleQuadCurve(w * 0.98, h * 0.56, w * 0.52, h * 0.22, w * 0.04, h * 0.20, 20, tail, sweep);
    fillFreehand(ctx, pts1, { size: 13, thinning: 0.84, start: { cap: false, taper: 70 }, end: { cap: false, taper: 85 } }, pal.bright, ribFade * 0.9, pal.mid, 10);
    fillFreehand(ctx, pts2, { size: 10, thinning: 0.84, start: { cap: false, taper: 70 }, end: { cap: false, taper: 85 } }, '#fde047', ribFade * 0.85, '#e86a0c', 10);
  }

  // High-speed spark shards
  const spP = remap(p, 0.17, 0.82);
  if (spP > 0 && spP < 1) {
    const rng = mulberry32(cut.seed + 520);
    const e = easeOutExpo(spP);
    const sf = 1 - smoothstep(0.5, 1, spP);
    for (let i = 0; i < 20; i++) {
      const a = rng() * Math.PI * 2;
      const dist = e * Math.min(w, h) * (0.28 + rng() * 0.48);
      const sx = cx + Math.cos(a) * dist;
      const sy = cy + Math.sin(a) * dist;
      if (sy > h * 0.72) continue;
      drawSparkShard(ctx, sx, sy, a, 12 + rng() * 18, 2.6, i % 3 === 0 ? '#ffffff' : pal.bright, sf * 0.92);
    }
  }
}

// ---------------------------------------------------------------------------
// 6. JUTSU / SUPPORT — Element-Reactive Canvas VFX in Open Energy Zone
// ---------------------------------------------------------------------------
function drawJutsuBack(ctx: CanvasRenderingContext2D, cut: CutInPayload, p: number, w: number, h: number): void {
  const pal = getChakraPalette(cut.color);
  const ex = cut.mine ? w * 0.68 : w * 0.32;
  const ey = h * 0.40;
  const fade = pulseEnvelope(p, 0.05, 0.20, 0.75, 0.96);
  if (fade <= 0.01) return;

  drawShuchuSen(ctx, ex, ey, w, h, Math.min(w, h) * 0.20, 52, `rgba(${pal.rgb}, 0.34)`, fade, cut.seed + 601, p * 8);

  // Elemental radiant backing halo on the open energy side
  const r = Math.min(w, h) * 0.46;
  const grad = ctx.createRadialGradient(ex, ey, r * 0.05, ex, ey, r);
  grad.addColorStop(0, `rgba(${pal.rgb}, 0.52)`);
  grad.addColorStop(0.55, `rgba(${pal.rgb}, 0.16)`);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.globalAlpha = fade;
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(ex, ey, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawJutsuFront(ctx: CanvasRenderingContext2D, cut: CutInPayload, p: number, w: number, h: number): void {
  const pal = getChakraPalette(cut.color);
  const ex = cut.mine ? w * 0.68 : w * 0.32;
  const ey = h * 0.38;
  const fade = pulseEnvelope(p, 0.08, 0.22, 0.72, 0.94);
  if (fade <= 0.01) return;
  const scale = easeOutExpo(remap(p, 0.06, 0.32));
  const coreR = Math.min(w, h) * 0.24 * scale;

  if (cut.color === 'blue') {
    // BLUE: Chidori branching lightning bolts + spinning Rasengan blue-white chakra spiral
    const stepSeed = cut.seed + 610 + Math.floor(p * 18) * 13;
    const rng = mulberry32(stepSeed);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + p * 3.5 + (rng() - 0.5) * 0.5;
      const dist = coreR * (1.3 + rng() * 0.95);
      const tx = ex + Math.cos(a) * dist;
      const ty = Math.min(h * 0.66, ey + Math.sin(a) * dist);
      drawLightningBolt(ctx, ex, ey, tx, ty, 3.6, 12, stepSeed + i * 7, '#38bdf8', '#f0f9ff', fade);
    }
    // Spinning Rasengan orbital ribbons
    for (let k = 0; k < 3; k++) {
      const baseA = p * 9 + (k * Math.PI * 2) / 3;
      const pts: Pt[] = [];
      for (let s = 0; s <= 14; s++) {
        const u = s / 14;
        const a = baseA + u * Math.PI * 1.45;
        const rr = coreR * (0.35 + 0.65 * Math.sin(u * Math.PI));
        pts.push([ex + Math.cos(a) * rr, ey + Math.sin(a) * rr, Math.sin(u * Math.PI)]);
      }
      fillFreehand(ctx, pts, { size: 7, thinning: 0.85, start: { cap: false, taper: 45 }, end: { cap: false, taper: 55 } }, '#e0f2fe', fade * 0.95, '#38bdf8', 12);
    }
  } else if (cut.color === 'red') {
    // RED: Roaring asymmetric swirling anime flame-tongue ribbons + vortex core + incandescent fire embers
    const rng = mulberry32(cut.seed + 620);
    const sweep = easeOutExpo(remap(p, 0.06, 0.42));
    for (let i = 0; i < 5; i++) {
      const dirSign = i % 2 === 0 ? 1 : -1;
      const baseA = -Math.PI * 0.95 + i * 0.52 + p * 1.8 * dirSign;
      const sx = ex + (rng() - 0.5) * coreR * 0.45;
      const sy = ey + (rng() - 0.5) * coreR * 0.35;
      const reach = coreR * (1.25 + rng() * 0.85);
      const pts: Pt[] = [];
      for (let s = 0; s <= 14; s++) {
        const u = (s / 14) * sweep;
        const curl = baseA + dirSign * Math.sin(u * Math.PI * 1.35) * 0.65;
        const rr = reach * u;
        const px = sx + Math.cos(curl) * rr;
        const py = Math.min(h * 0.65, Math.max(h * 0.04, sy + Math.sin(curl) * rr - u * 18));
        pts.push([px, py, Math.max(0.08, (1 - u * 0.65) * Math.sin((s / 14) * Math.PI + 0.15))]);
      }
      fillFreehand(ctx, pts, { size: 18 + rng() * 8, thinning: 0.86, start: { cap: false, taper: 45 }, end: { cap: false, taper: 90 } }, '#dc2626', fade * 0.9, '#f97316', 14);
      fillFreehand(ctx, pts, { size: 9 + rng() * 4, thinning: 0.88, start: { cap: false, taper: 35 }, end: { cap: false, taper: 85 } }, '#fb923c', fade * 0.95);
      fillFreehand(ctx, pts, { size: 4.5, thinning: 0.9, start: { cap: false, taper: 30 }, end: { cap: false, taper: 80 } }, '#fef9c3', fade);
    }
    for (let i = 0; i < 20; i++) {
      const a = rng() * Math.PI * 2;
      const d = coreR * (0.25 + p * 1.5 + rng() * 0.75);
      const sx = ex + Math.cos(a) * d;
      const sy = ey + Math.sin(a) * d - p * 26;
      if (sy > h * 0.66) continue;
      drawSparkShard(ctx, sx, sy, a - 0.35, 10 + rng() * 14, 2.6, i % 3 === 0 ? '#ffffff' : i % 2 ? '#fef08a' : '#fb923c', fade * 0.94);
    }
  } else if (cut.color === 'green') {
    // GREEN: Sweeping jade wind-scythe vortex arcs + emerald chakra streaks
    for (let i = 0; i < 4; i++) {
      const startA = p * 7.5 + (i * Math.PI) / 2;
      const pts: Pt[] = [];
      for (let s = 0; s <= 16; s++) {
        const u = s / 16;
        const a = startA + u * Math.PI * 1.15;
        const rr = coreR * (0.45 + u * 1.05);
        pts.push([ex + Math.cos(a) * rr, ey + Math.sin(a) * rr * 0.82, Math.sin(u * Math.PI)]);
      }
      fillFreehand(ctx, pts, { size: 15, thinning: 0.88, start: { cap: false, taper: 70 }, end: { cap: false, taper: 90 } }, '#10b981', fade * 0.88, '#34d399', 10);
      fillFreehand(ctx, pts, { size: 6, thinning: 0.9, start: { cap: false, taper: 65 }, end: { cap: false, taper: 85 } }, '#ecfdf5', fade * 0.95);
    }
  } else {
    // NEUTRAL / ORANGE / OTHER: Swirling ember chakra spirals + sharp geometric ink seal rings
    for (let i = 0; i < 4; i++) {
      const startA = p * 6.5 + (i * Math.PI) / 2;
      const pts: Pt[] = [];
      for (let s = 0; s <= 16; s++) {
        const u = s / 16;
        const a = startA + u * Math.PI * 1.3;
        const rr = coreR * (0.28 + u * 1.1);
        pts.push([ex + Math.cos(a) * rr, ey + Math.sin(a) * rr, Math.sin(u * Math.PI)]);
      }
      fillFreehand(ctx, pts, { size: 14, thinning: 0.85, start: { cap: false, taper: 60 }, end: { cap: false, taper: 85 } }, pal.mid, fade * 0.9, pal.bright, 12);
      fillFreehand(ctx, pts, { size: 5.5, thinning: 0.88, start: { cap: false, taper: 55 }, end: { cap: false, taper: 80 } }, pal.hot, fade);
    }
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(-p * 2.4);
    ctx.globalAlpha = fade * 0.78;
    ctx.strokeStyle = pal.bright;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, coreR * 0.92, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

// ---------------------------------------------------------------------------
// 7. FINAL ATTACK — 5-Beat Sakuga Climax (Dimension Cut + Manga Impact Frame)
// ---------------------------------------------------------------------------
function drawFinalAttackBack(ctx: CanvasRenderingContext2D, cut: CutInPayload, p: number, w: number, h: number): void {
  const cx = w * 0.5;
  const cy = h * 0.44;

  // Beat 3 (210-310ms -> p 0.19..0.28): High-contrast B&W + #e86a0c orange inverted manga impact frame
  const inImpact = p >= 0.19 && p <= 0.28;
  if (inImpact) {
    const isFrameA = p < 0.235;
    ctx.save();
    ctx.fillStyle = isFrameA ? '#070709' : '#f8f6f2';
    ctx.fillRect(0, 0, w, h);
    // Dense razor-tapered radial manga focus wedges in high-contrast inverted palette
    drawShuchuSen(
      ctx,
      cx,
      cy,
      w,
      h,
      Math.min(w, h) * 0.18,
      72,
      isFrameA ? '#f8f6f2' : '#09090d',
      0.95,
      cut.seed + 701,
      isFrameA ? 0 : 1.5,
    );
    drawShuchuSen(
      ctx,
      cx,
      cy,
      w,
      h,
      Math.min(w, h) * 0.26,
      24,
      '#e86a0c',
      0.92,
      cut.seed + 702,
      isFrameA ? 0.5 : 2.1,
    );
    ctx.restore();
    return;
  }

  // Beat 4 sustain: dramatic ember shuchu-sen framing the sheared halves
  const sustainFade = pulseEnvelope(p, 0.28, 0.34, 0.68, 0.92);
  if (sustainFade > 0.01) {
    drawShuchuSen(ctx, cx, cy, w, h, Math.min(w, h) * 0.28, 56, 'rgba(232, 106, 12, 0.38)', sustainFade, cut.seed + 703, p * 6);
  }
}

function drawFinalAttackFront(ctx: CanvasRenderingContext2D, cut: CutInPayload, p: number, w: number, h: number): void {
  const pal = getChakraPalette(cut.color);
  const cx = w * 0.5;
  const cy = h * 0.44;
  const dir = cut.mine ? 1 : -1;

  // Beat 1 Anticipation (0-110ms -> p 0..0.10): tight eye-level lock-in horizontal glint
  if (p < 0.11) {
    const g = pulseEnvelope(p, 0.0, 0.05, 0.07, 0.11);
    if (g > 0.01) {
      const pts: Pt[] = [
        [w * 0.05, h * 0.42, 0.1],
        [w * 0.50, h * 0.42, 1.0],
        [w * 0.95, h * 0.42, 0.1],
      ];
      fillFreehand(ctx, pts, { size: 7, thinning: 0.9, start: { cap: false, taper: 60 }, end: { cap: false, taper: 60 } }, '#fff7ed', g, '#e86a0c', 12);
    }
  }

  // Beat 2 Dimension Cut (110-210ms -> p 0.10..0.19) + persistent fissure glow through Beat 4
  const cutSweep = remap(p, 0.10, 0.195);
  const fissureFade = p < 0.10 ? 0 : 1 - smoothstep(0.55, 0.86, p);
  if (cutSweep > 0 && fissureFade > 0.01) {
    const x0 = dir > 0 ? -w * 0.06 : w * 1.06;
    const y0 = h * 0.66;
    const x1 = dir > 0 ? w * 1.06 : -w * 0.06;
    const y1 = h * 0.14;
    const midX = w * 0.5;
    const midY = h * 0.36;

    const head = easeOutExpo(cutSweep);
    const pts = sampleQuadCurve(x0, y0, midX, midY, x1, y1, 26, 0, head, (u) => Math.sin(u * Math.PI) * 0.9 + 0.1);
    const isPeak = p <= 0.29;
    const scaleW = isPeak ? 1.0 : lerp(0.55, 0.22, remap(p, 0.29, 0.86));

    fillFreehand(
      ctx,
      pts,
      { size: 34 * scaleW, thinning: 0.82, start: { cap: false, taper: 90 }, end: { cap: false, taper: 95 } },
      '#e86a0c',
      fissureFade * 0.92,
      '#e86a0c',
      20,
    );
    fillFreehand(
      ctx,
      pts,
      { size: 18 * scaleW, thinning: 0.84, start: { cap: false, taper: 85 }, end: { cap: false, taper: 90 } },
      '#fde047',
      fissureFade * 0.95,
    );
    fillFreehand(
      ctx,
      pts,
      { size: 9 * scaleW, thinning: 0.86, start: { cap: false, taper: 80 }, end: { cap: false, taper: 88 } },
      '#ffffff',
      fissureFade,
    );
  }

  // Beat 3 Manga impact splatter shards radiating from the cut seam (p 0.19..0.28)
  if (p >= 0.19 && p <= 0.28) {
    const rng = mulberry32(cut.seed + 710);
    for (let i = 0; i < 22; i++) {
      const a = rng() * Math.PI * 2;
      const dist = Math.min(w, h) * (0.14 + rng() * 0.42);
      const sx = cx + Math.cos(a) * dist;
      const sy = cy + Math.sin(a) * dist;
      if (sy > h * 0.68) continue;
      drawSparkShard(ctx, sx, sy, a, 16 + rng() * 26, 3.5 + rng() * 3, i % 3 === 0 ? '#e86a0c' : i % 2 === 0 ? '#ffffff' : '#09090d', 0.95);
    }
  }

  // Beat 4 Dual shockwave rings + ember/lightning spark shower (p 0.28..0.82)
  const burstP = remap(p, 0.26, 0.84);
  if (burstP > 0 && burstP < 1) {
    for (let rIdx = 0; rIdx < 2; rIdx++) {
      const rp = remap(burstP, rIdx * 0.12, 0.68 + rIdx * 0.14);
      if (rp <= 0 || rp >= 1) continue;
      const rad = lerp(w * 0.08, w * 0.86, easeOutExpo(rp));
      ctx.save();
      ctx.globalAlpha = (1 - rp) * 0.92;
      ctx.strokeStyle = rIdx === 0 ? '#ffffff' : '#e86a0c';
      ctx.lineWidth = lerp(8, 1.2, rp);
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    const rng = mulberry32(cut.seed + 720);
    const e = easeOutExpo(burstP);
    const sf = 1 - smoothstep(0.55, 1, burstP);
    for (let i = 0; i < 28; i++) {
      const a = rng() * Math.PI * 2;
      const dist = e * Math.min(w, h) * (0.24 + rng() * 0.56);
      const sx = cx + Math.cos(a) * dist;
      const sy = cy + Math.sin(a) * dist;
      if (sy > h * 0.68) continue;
      const col = i % 4 === 0 ? '#ffffff' : i % 3 === 0 ? '#fde047' : i % 2 === 0 ? '#e86a0c' : pal.bright;
      drawSparkShard(ctx, sx, sy, a, 12 + rng() * 24, 2.2 + rng() * 2.2, col, sf * 0.94);
    }
  }
}

// ---------------------------------------------------------------------------
// Public entry points for Back & Front canvas layers
// ---------------------------------------------------------------------------
export function drawCutInCanvas(
  ctx: CanvasRenderingContext2D,
  layer: 'back' | 'front',
  cut: CutInPayload,
  progress: number,
  w: number,
  h: number,
): void {
  const p = clamp01(progress);
  if (layer === 'back') {
    switch (cut.action) {
      case 'summon': drawSummonBack(ctx, cut, p, w, h); break;
      case 'attack': drawAttackBack(ctx, cut, p, w, h); break;
      case 'ability': drawAbilityBack(ctx, cut, p, w, h); break;
      case 'leader': drawLeaderBack(ctx, cut, p, w, h); break;
      case 'ex_summon': drawExSummonBack(ctx, cut, p, w, h); break;
      case 'jutsu': drawJutsuBack(ctx, cut, p, w, h); break;
      case 'final_attack': drawFinalAttackBack(ctx, cut, p, w, h); break;
    }
  } else {
    switch (cut.action) {
      case 'summon': drawSummonFront(ctx, cut, p, w, h); break;
      case 'attack': drawAttackFront(ctx, cut, p, w, h); break;
      case 'ability': drawAbilityFront(ctx, cut, p, w, h); break;
      case 'leader': drawLeaderFront(ctx, cut, p, w, h); break;
      case 'ex_summon': drawExSummonFront(ctx, cut, p, w, h); break;
      case 'jutsu': drawJutsuFront(ctx, cut, p, w, h); break;
      case 'final_attack': drawFinalAttackFront(ctx, cut, p, w, h); break;
    }
  }
}
