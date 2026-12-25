// Board-native whole-card VFX metadata and Canvas 2D procedural effects.
// Designed for 60fps on iPhone 16 Safari (DPR capped at 2) with strict cleanup on cancel/unmount.

export type BoardVfxId =
  | 'turn_banner'
  | 'set_support'
  | 'deck_reveal'
  | 'summon'
  | 'attack_lunge'
  | 'effect_stage'
  | 'ko_discard'
  | 'ex_invocation'
  | 'defeat_burn';

export type BoardVfxGroup = 'board' | 'combat' | 'climax';

export interface BoardVfxSpec {
  id: BoardVfxId;
  label: string;
  group: BoardVfxGroup;
  durationMs: number;
  reducedMs: number;
  telemetry: string;
}

export const BOARD_VFX_SPECS: readonly BoardVfxSpec[] = [
  { id: 'turn_banner', label: 'Turn Banner', group: 'board', durationMs: 900, reducedMs: 420, telemetry: 'TURN WIPE' },
  { id: 'set_support', label: 'Set Support', group: 'board', durationMs: 480, reducedMs: 240, telemetry: 'SET SUPPORT' },
  { id: 'deck_reveal', label: 'Deck Reveal', group: 'board', durationMs: 1350, reducedMs: 650, telemetry: 'DECK REVEAL' },
  { id: 'summon', label: 'Summon', group: 'combat', durationMs: 720, reducedMs: 320, telemetry: 'SUMMON' },
  { id: 'attack_lunge', label: 'Attack Lunge', group: 'combat', durationMs: 950, reducedMs: 380, telemetry: 'ATTACK LUNGE' },
  { id: 'effect_stage', label: 'Effect Stage', group: 'combat', durationMs: 1600, reducedMs: 850, telemetry: 'EFFECT STAGE' },
  { id: 'ko_discard', label: 'KO to Discard', group: 'combat', durationMs: 560, reducedMs: 280, telemetry: 'KO TO DISCARD' },
  { id: 'ex_invocation', label: 'EX 3D Invocation', group: 'climax', durationMs: 1850, reducedMs: 700, telemetry: 'EX 3D STAGE' },
  { id: 'defeat_burn', label: 'Defeat Burn', group: 'climax', durationMs: 3200, reducedMs: 900, telemetry: 'DEFEAT BURN' },
] as const;

export const BOARD_VFX_BY_ID: Record<BoardVfxId, BoardVfxSpec> = Object.fromEntries(
  BOARD_VFX_SPECS.map((s) => [s.id, s]),
) as Record<BoardVfxId, BoardVfxSpec>;

export interface StageRect {
  x: number;
  y: number;
  w: number;
  h: number;
}


export function clearFxCanvas(canvas: HTMLCanvasElement | null): void {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
  canvas.width = 1;
  canvas.height = 1;
}

function sizeCanvas(canvas: HTMLCanvasElement): { ctx: CanvasRenderingContext2D; w: number; h: number } | null {
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(1, Math.round(rect.width));
  const h = Math.max(1, Math.round(rect.height));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const bw = Math.round(w * dpr);
  const bh = Math.round(h * dpr);
  if (canvas.width !== bw || canvas.height !== bh) {
    canvas.width = bw;
    canvas.height = bh;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);
}

function easeOutQuart(t: number): number {
  return 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 4);
}

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Naruto circular air/smoke puff ring (Summon) or warm tan/gold impact smoke burst (Attack).
 */
export function runSmokePuffCanvas(
  canvas: HTMLCanvasElement,
  cx: number,
  cy: number,
  baseRadius: number,
  style: 'summon' | 'impact',
  durationMs: number,
  onDone?: () => void,
): () => void {
  const sized = sizeCanvas(canvas);
  if (!sized) return () => {};
  const { ctx, w, h } = sized;
  const rand = seededRandom(style === 'summon' ? 4091 : 8821);

  const puffCount = style === 'summon' ? 14 : 16;
  const puffs = Array.from({ length: puffCount }, (_, i) => {
    const angle = (i / puffCount) * Math.PI * 2 + (rand() - 0.5) * 0.36;
    const dist = baseRadius * (0.58 + rand() * 0.68);
    const r = baseRadius * (0.24 + rand() * 0.24);
    return { angle, dist, r, drift: (rand() - 0.5) * 0.25, delay: rand() * 0.08 };
  });

  const sparkCount = style === 'impact' ? 16 : 8;
  const sparks = Array.from({ length: sparkCount }, () => {
    const angle = rand() * Math.PI * 2;
    const dist = baseRadius * (0.9 + rand() * 1.15);
    const size = 1.6 + rand() * 2.4;
    return { angle, dist, size };
  });

  let raf = 0;
  let cancelled = false;
  const start = performance.now();

  const frame = (now: number) => {
    if (cancelled) return;
    const t = Math.min(1, (now - start) / Math.max(1, durationMs));
    ctx.clearRect(0, 0, w, h);

    // Expanding air shockwave ring
    const ringT = easeOutQuart(Math.min(1, t * 1.35));
    const ringAlpha = Math.max(0, (1 - t * 1.15) * (style === 'impact' ? 0.85 : 0.72));
    if (ringAlpha > 0.01) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, baseRadius * (0.38 + ringT * 0.95), 0, Math.PI * 2);
      ctx.strokeStyle = style === 'impact'
        ? `rgba(255, 214, 138, ${ringAlpha.toFixed(3)})`
        : `rgba(240, 245, 255, ${ringAlpha.toFixed(3)})`;
      ctx.lineWidth = Math.max(1.2, (1 - ringT) * 4.5);
      ctx.stroke();
      ctx.restore();
    }

    // Layered cel-shaded Naruto smoke puffs
    for (const p of puffs) {
      const pt = Math.max(0, Math.min(1, (t - p.delay) / Math.max(0.1, 1 - p.delay)));
      const spread = easeOutCubic(pt);
      const px = cx + Math.cos(p.angle + p.drift * pt) * p.dist * (0.28 + 0.88 * spread);
      const py = cy + Math.sin(p.angle + p.drift * pt) * p.dist * (0.28 + 0.88 * spread);
      const pr = p.r * (0.55 + 0.78 * spread);
      const alpha = pt < 0.18 ? pt / 0.18 : Math.max(0, 1 - (pt - 0.18) / 0.82);
      if (alpha <= 0.01) continue;

      const grad = ctx.createRadialGradient(px - pr * 0.2, py - pr * 0.2, pr * 0.12, px, py, pr);
      if (style === 'impact') {
        grad.addColorStop(0, `rgba(255, 242, 206, ${(alpha * 0.88).toFixed(3)})`);
        grad.addColorStop(0.55, `rgba(226, 178, 118, ${(alpha * 0.62).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(180, 112, 54, 0)');
      } else {
        grad.addColorStop(0, `rgba(255, 255, 255, ${(alpha * 0.86).toFixed(3)})`);
        grad.addColorStop(0.55, `rgba(218, 226, 238, ${(alpha * 0.52).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(165, 178, 198, 0)');
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crisp ember/chakra sparks
    for (const s of sparks) {
      const st = easeOutQuart(t);
      const sx = cx + Math.cos(s.angle) * s.dist * st;
      const sy = cy + Math.sin(s.angle) * s.dist * st;
      const sa = Math.max(0, 1 - t * 1.15);
      if (sa <= 0.01) continue;
      ctx.fillStyle = style === 'impact'
        ? `rgba(255, 196, 94, ${sa.toFixed(3)})`
        : `rgba(255, 172, 92, ${(sa * 0.85).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, s.size * (1 - t * 0.45), 0, Math.PI * 2);
      ctx.fill();
    }

    if (t < 1) {
      raf = requestAnimationFrame(frame);
    } else {
      clearFxCanvas(canvas);
      onDone?.();
    }
  };

  raf = requestAnimationFrame(frame);
  return () => {
    cancelled = true;
    cancelAnimationFrame(raf);
    clearFxCanvas(canvas);
  };
}

/** Card-color chakra tint for the EX Invocation aura (core, halo). */
export function exChakraTint(color: string): readonly [string, string] {
  if (color === 'blue') return ['#38bdf8', '#0ea5e9'];
  if (color === 'green') return ['#34d399', '#10b981'];
  if (color === 'red') return ['#ff5a1f', '#e86a0c'];
  return ['#f08a32', '#e86a0c'];
}

function hexRgb(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/**
 * EX 3D Invocation backdrop (Canvas 2D, DPR capped at 2).
 * Beat 1 (0-320ms): chakra glow blooms + soft curling chakra heat wisps rise.
 * Beat 2 (~560ms landing): 45ms impact flash and billowing summoning-smoke clouds
 *   bursting out from behind the intact card.
 * Beat 3 (780-1520ms): soft aura + rising wisps hold. Beat 4: fade out.
 * No circular rings, no wireframe arcs, no dot motes.
 */
export function runExChakraAuraCanvas(
  canvas: HTMLCanvasElement,
  tint: readonly [string, string],
  durationMs: number,
  onDone?: () => void,
): () => void {
  const sized = sizeCanvas(canvas);
  if (!sized) return () => {};
  const { ctx, w, h } = sized;
  const cx = w * 0.5;
  const cy = h * 0.46;
  const unit = Math.min(w, h);
  const core = hexRgb(tint[0]);
  const halo = hexRgb(tint[1]);
  const rand = seededRandom(9941);
  const LAND = 560;

  const wisps = Array.from({ length: 5 }, (_, i) => {
    const side = i < 3 ? -1 : 1;
    const lane = i < 3 ? i : i - 3;
    return {
      x: cx + side * unit * (0.26 + lane * 0.08),
      w: unit * (0.026 + rand() * 0.01),
      h: unit * (0.24 + rand() * 0.12),
      speed: 0.16 + rand() * 0.1,
      phase: rand() * Math.PI * 2,
    };
  });

  const clouds = [
    { x: -0.34, y: -0.06, sx: 1.15, sy: 0.85, dark: false, delay: 0 },
    { x: -0.30, y: 0.16, sx: 1.05, sy: 0.8, dark: true, delay: 20 },
    { x: -0.22, y: -0.28, sx: 0.9, sy: 0.7, dark: false, delay: 30 },
    { x: 0.34, y: -0.02, sx: 1.15, sy: 0.85, dark: false, delay: 10 },
    { x: 0.30, y: 0.18, sx: 1.05, sy: 0.8, dark: true, delay: 25 },
    { x: 0.22, y: -0.30, sx: 0.9, sy: 0.7, dark: false, delay: 35 },
    { x: -0.08, y: 0.34, sx: 1.2, sy: 0.7, dark: false, delay: 15 },
    { x: 0.10, y: 0.36, sx: 1.1, sy: 0.65, dark: true, delay: 40 },
    { x: 0.02, y: -0.38, sx: 1.0, sy: 0.62, dark: false, delay: 8 },
  ].map((c) => ({
    ...c,
    r: unit * (0.11 + rand() * 0.03),
    lobes: Array.from({ length: 6 }, () => ({
      ox: (rand() - 0.5) * 1.8,
      oy: (rand() - 0.5) * 1.3,
      s: 0.55 + rand() * 0.55,
    })),
  }));

  let raf = 0;
  let cancelled = false;
  const start = performance.now();

  const lobe = (x: number, y: number, r: number, rgb: string, a: number) => {
    if (a <= 0.004 || r <= 0.5) return;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${rgb}, ${a.toFixed(3)})`);
    g.addColorStop(0.5, `rgba(${rgb}, ${(a * 0.55).toFixed(3)})`);
    g.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };

  const wisp = (x: number, baseY: number, width: number, height: number, phase: number, a: number) => {
    if (a <= 0.012 || height <= 2) return;
    const steps = 8;
    for (let k = 0; k < steps; k++) {
      const u = k / (steps - 1);
      const yy = baseY - u * height;
      const xx = x + Math.sin(phase + u * 3.6) * width * (0.7 + u * 1.8);
      const rw = width * (1.25 - u * 0.9);
      const rh = height * (0.2 - u * 0.06);
      if (rw < 0.6 || rh < 0.6) continue;
      ctx.save();
      ctx.translate(xx, yy);
      ctx.scale(rw, rh);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      const aa = a * (1 - u * 0.68);
      g.addColorStop(0, `rgba(${u < 0.4 ? '255, 220, 164' : core}, ${(0.78 * aa).toFixed(3)})`);
      g.addColorStop(0.42, `rgba(${core}, ${(0.36 * aa).toFixed(3)})`);
      g.addColorStop(1, `rgba(${halo}, 0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  };

  const frame = (now: number) => {
    if (cancelled) return;
    const ms = now - start;
    const t = Math.min(1, ms / Math.max(1, durationMs));
    const sec = ms / 1000;
    ctx.clearRect(0, 0, w, h);

    const fadeIn = clamp01(ms / 220);
    const fadeOut = t > 0.82 ? clamp01((1 - t) / 0.18) : 1;
    const env = fadeIn * fadeOut;
    const sinceLand = ms - LAND;

    ctx.globalCompositeOperation = 'lighter';

    const swell = ms >= LAND ? 1 + 0.16 * Math.max(0, 1 - sinceLand / 220) : 0.4 + 0.6 * clamp01(ms / 320);
    const glow = ctx.createRadialGradient(cx, cy, 6, cx, cy, unit * 0.46 * swell);
    glow.addColorStop(0, `rgba(${core}, ${(0.42 * env).toFixed(3)})`);
    glow.addColorStop(0.5, `rgba(${halo}, ${(0.16 * env).toFixed(3)})`);
    glow.addColorStop(1, `rgba(${halo}, 0)`);
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.filter = 'blur(5px)';
    for (const s of wisps) {
      const cycle = (sec * s.speed + s.phase / (Math.PI * 2)) % 1;
      const baseY = cy + unit * 0.52 - cycle * unit * 0.98;
      const life = Math.sin(cycle * Math.PI);
      wisp(s.x, baseY, s.w, s.h * (0.82 + 0.28 * life), sec * 2.2 + s.phase, life * env);
    }
    ctx.restore();

    if (ms >= LAND) {
      const smokeLife = 640;
      if (sinceLand < smokeLife) {
        ctx.globalCompositeOperation = 'source-over';
        ctx.save();
        ctx.filter = 'blur(5px)';
        for (const c of clouds) {
          const ct = clamp01((sinceLand - c.delay) / (smokeLife - c.delay));
          const e = easeOutCubic(ct);
          const a = (ct < 0.08 ? ct / 0.08 : Math.pow(1 - (ct - 0.08) / 0.92, 1.1)) * fadeOut;
          const px = cx + c.x * unit * (0.62 + 0.62 * e);
          const py = cy + c.y * unit * (0.62 + 0.55 * e) - unit * 0.05 * e;
          const r = c.r * (0.75 + 0.75 * e);
          for (const lb of c.lobes) {
            lobe(
              px + lb.ox * r * c.sx,
              py + lb.oy * r * c.sy,
              r * lb.s,
              c.dark ? '36, 42, 56' : '246, 232, 208',
              (c.dark ? 0.66 : 0.74) * a,
            );
          }
        }
        ctx.restore();
        ctx.globalCompositeOperation = 'lighter';
      }

      if (sinceLand < 45) {
        const fa = 1 - sinceLand / 45;
        const fg = ctx.createRadialGradient(cx, cy, 0, cx, cy, unit * 0.42);
        fg.addColorStop(0, `rgba(255, 248, 236, ${(0.62 * fa).toFixed(3)})`);
        fg.addColorStop(0.55, `rgba(${core}, ${(0.22 * fa).toFixed(3)})`);
        fg.addColorStop(1, `rgba(${core}, 0)`);
        ctx.fillStyle = fg;
        ctx.fillRect(0, 0, w, h);
      }
    }

    ctx.globalCompositeOperation = 'source-over';

    if (t < 1) raf = requestAnimationFrame(frame);
    else {
      clearFxCanvas(canvas);
      onDone?.();
    }
  };

  raf = requestAnimationFrame(frame);
  return () => {
    cancelled = true;
    cancelAnimationFrame(raf);
    clearFxCanvas(canvas);
  };
}
