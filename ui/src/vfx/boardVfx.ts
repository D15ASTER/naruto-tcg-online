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

/**
 * EX 3D Invocation background: swirling Naruto chakra wind arcs and rising glowing motes.
 */
export function runExWindCanvas(
  canvas: HTMLCanvasElement,
  accentHex: string,
  durationMs: number,
  onDone?: () => void,
): () => void {
  const sized = sizeCanvas(canvas);
  if (!sized) return () => {};
  const { ctx, w, h } = sized;
  const cx = w * 0.5;
  const cy = h * 0.5;
  const maxR = Math.hypot(w, h) * 0.44;
  const rand = seededRandom(9941);

  const streams = Array.from({ length: 14 }, (_, i) => ({
    baseAngle: (i / 14) * Math.PI * 2,
    radiusFactor: 0.24 + rand() * 0.58,
    speed: 2.2 + rand() * 2.6,
    arcLen: 0.55 + rand() * 0.9,
    width: 1.5 + rand() * 2.8,
    warm: i % 2 === 0,
  }));

  const motes = Array.from({ length: 28 }, () => ({
    x: rand() * w,
    y: h * (0.25 + rand() * 0.85),
    vy: 45 + rand() * 90,
    vx: (rand() - 0.5) * 32,
    r: 1.2 + rand() * 2.6,
    phase: rand() * Math.PI * 2,
  }));

  let raf = 0;
  let cancelled = false;
  const start = performance.now();

  const frame = (now: number) => {
    if (cancelled) return;
    const elapsed = (now - start) / 1000;
    const t = Math.min(1, (now - start) / Math.max(1, durationMs));
    ctx.clearRect(0, 0, w, h);

    // Fade in during anticipation, hold strong, fade out cleanly at end
    const env = t < 0.16 ? t / 0.16 : t > 0.84 ? (1 - t) / 0.16 : 1;

    // Soft chakra radial aura behind the 3D card
    const aura = ctx.createRadialGradient(cx, cy, 8, cx, cy, maxR * 0.88);
    aura.addColorStop(0, `rgba(232, 106, 12, ${(0.32 * env).toFixed(3)})`);
    aura.addColorStop(0.5, `rgba(240, 138, 50, ${(0.12 * env).toFixed(3)})`);
    aura.addColorStop(1, 'rgba(10, 11, 15, 0)');
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, w, h);

    // Swirling wind/chakra arcs
    ctx.save();
    ctx.translate(cx, cy);
    for (const s of streams) {
      const a0 = s.baseAngle + elapsed * s.speed;
      const r = maxR * s.radiusFactor * (0.85 + 0.18 * Math.sin(elapsed * 3 + s.baseAngle));
      ctx.beginPath();
      ctx.ellipse(0, 0, r, r * 0.62, -0.22, a0, a0 + s.arcLen);
      ctx.strokeStyle = s.warm
        ? accentHex
        : `rgba(255, 232, 198, ${(0.55 * env).toFixed(3)})`;
      ctx.globalAlpha = (s.warm ? 0.62 : 0.45) * env;
      ctx.lineWidth = s.width;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
    ctx.restore();

    // Rising chakra embers
    for (const m of motes) {
      const my = ((m.y - elapsed * m.vy) % h + h) % h;
      const mx = m.x + Math.sin(elapsed * 4 + m.phase) * 14 + elapsed * m.vx * 0.25;
      ctx.fillStyle = `rgba(255, 206, 130, ${(0.75 * env).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(mx, my, m.r, 0, Math.PI * 2);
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
