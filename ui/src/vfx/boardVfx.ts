// Board-native whole-card VFX metadata and Canvas 2D procedural effects.
// Designed for 60fps on iPhone 16 Safari (DPR capped at 1.5) with strict cleanup on cancel/unmount.

export type BoardVfxId =
  | 'turn_banner'
  | 'set_support'
  | 'deck_reveal'
  | 'summon'
  | 'attack_lunge'
  | 'effect_stage'
  | 'ko_discard'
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
  // Keep the backing store sized: resizing to 1x1 forces a reallocation on the next puff.
}

// Soft smoke is indistinguishable at 1.5x and costs ~44% less fill than 2x on a 3x phone.
const FX_DPR_CAP = 1.5;

function sizeCanvas(canvas: HTMLCanvasElement): { ctx: CanvasRenderingContext2D; w: number; h: number } | null {
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(1, Math.round(rect.width));
  const h = Math.max(1, Math.round(rect.height));
  const dpr = Math.min(window.devicePixelRatio || 1, FX_DPR_CAP);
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
 * One continuous arc from (x0,y0) to (x1,y1): a quadratic curve sampled densely, with the
 * ease-out baked into sample spacing and linear interpolation between samples, so there is
 * no mid-flight keyframe where velocity jumps. Transform/opacity only.
 */
export function arcFlight(
  el: HTMLElement,
  from: { x: number; y: number; scale: number; rot: number },
  to: { x: number; y: number; scale: number; rot: number },
  durationMs: number,
  arcPx: number,
  opts?: { holdMs?: number; fadeOut?: boolean; hideDuringHold?: boolean },
): Animation {
  const holdMs = opts?.holdMs ?? 0;
  const total = holdMs + durationMs;
  const holdFrac = total > 0 ? holdMs / total : 0;
  const cx = (from.x + to.x) * 0.5;
  const cy = (from.y + to.y) * 0.5 - arcPx;
  const pose = (x: number, y: number, sc: number, rot: number) =>
    `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${sc.toFixed(4)}) rotate(${rot.toFixed(2)}deg)`;
  const holdOpacity = opts?.hideDuringHold && holdMs > 0 ? 0 : 1;
  const frames: Keyframe[] = [{ transform: pose(from.x, from.y, from.scale, from.rot), opacity: holdOpacity, offset: 0 }];
  if (holdFrac > 0) frames.push({ transform: pose(from.x, from.y, from.scale, from.rot), opacity: holdOpacity, offset: holdFrac });
  const n = 16;
  for (let i = 1; i <= n; i++) {
    const u = i / n;
    const e = easeOutCubic(u);
    const m = 1 - e;
    const x = m * m * from.x + 2 * m * e * cx + e * e * to.x;
    const y = m * m * from.y + 2 * m * e * cy + e * e * to.y;
    const sc = from.scale + (to.scale - from.scale) * e;
    const rot = from.rot + (to.rot - from.rot) * e;
    const opacity = opts?.fadeOut && u > 0.86 ? 1 - (u - 0.86) / 0.14 : 1;
    frames.push({ transform: pose(x, y, sc, rot), opacity, offset: holdFrac + (1 - holdFrac) * u });
  }
  el.style.transform = pose(from.x, from.y, from.scale, from.rot);
  if (holdOpacity === 0) el.style.opacity = '0';
  return el.animate(frames, { duration: Math.max(1, total), easing: 'linear', fill: 'both' });
}

const puffSprites = new Map<string, HTMLCanvasElement>();

function puffSprite(style: 'summon' | 'impact'): HTMLCanvasElement {
  const hit = puffSprites.get(style);
  if (hit) return hit;
  const size = 96;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  if (g) {
    const r = size / 2;
    const grad = g.createRadialGradient(r - r * 0.2, r - r * 0.2, r * 0.12, r, r, r);
    if (style === 'impact') {
      grad.addColorStop(0, 'rgba(255, 242, 206, 0.88)');
      grad.addColorStop(0.55, 'rgba(226, 178, 118, 0.62)');
      grad.addColorStop(1, 'rgba(180, 112, 54, 0)');
    } else {
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.86)');
      grad.addColorStop(0.55, 'rgba(218, 226, 238, 0.52)');
      grad.addColorStop(1, 'rgba(165, 178, 198, 0)');
    }
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
  }
  puffSprites.set(style, c);
  return c;
}

/**
 * Naruto circular air/smoke puff ring (Summon) or warm tan/gold impact smoke burst (Attack).
 * Puffs are pre-rendered sprites stamped with drawImage; alpha rides on globalAlpha.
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
  const sprite = puffSprite(style);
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
  // Dirty rect of the previous frame, so we never clear the whole board canvas.
  let dx0 = 0, dy0 = 0, dx1 = w, dy1 = h;

  const frame = (now: number) => {
    if (cancelled) return;
    const t = Math.min(1, (now - start) / Math.max(1, durationMs));
    ctx.clearRect(dx0, dy0, dx1 - dx0, dy1 - dy0);
    let bx0 = cx, by0 = cy, bx1 = cx, by1 = cy;

    const ringT = easeOutQuart(Math.min(1, t * 1.35));
    const ringAlpha = Math.max(0, (1 - t * 1.15) * (style === 'impact' ? 0.85 : 0.72));
    if (ringAlpha > 0.01) {
      const rr = baseRadius * (0.38 + ringT * 0.95) + 5;
      ctx.beginPath();
      ctx.arc(cx, cy, baseRadius * (0.38 + ringT * 0.95), 0, Math.PI * 2);
      ctx.strokeStyle = style === 'impact'
        ? `rgba(255, 214, 138, ${ringAlpha.toFixed(3)})`
        : `rgba(240, 245, 255, ${ringAlpha.toFixed(3)})`;
      ctx.lineWidth = Math.max(1.2, (1 - ringT) * 4.5);
      ctx.stroke();
      bx0 = Math.min(bx0, cx - rr); by0 = Math.min(by0, cy - rr);
      bx1 = Math.max(bx1, cx + rr); by1 = Math.max(by1, cy + rr);
    }

    for (const p of puffs) {
      const pt = Math.max(0, Math.min(1, (t - p.delay) / Math.max(0.1, 1 - p.delay)));
      const spread = easeOutCubic(pt);
      const px = cx + Math.cos(p.angle + p.drift * pt) * p.dist * (0.28 + 0.88 * spread);
      const py = cy + Math.sin(p.angle + p.drift * pt) * p.dist * (0.28 + 0.88 * spread);
      const pr = p.r * (0.55 + 0.78 * spread);
      const alpha = pt < 0.18 ? pt / 0.18 : Math.max(0, 1 - (pt - 0.18) / 0.82);
      if (alpha <= 0.01) continue;
      ctx.globalAlpha = alpha;
      ctx.drawImage(sprite, px - pr, py - pr, pr * 2, pr * 2);
      bx0 = Math.min(bx0, px - pr); by0 = Math.min(by0, py - pr);
      bx1 = Math.max(bx1, px + pr); by1 = Math.max(by1, py + pr);
    }
    ctx.globalAlpha = 1;

    for (const s of sparks) {
      const st = easeOutQuart(t);
      const sx = cx + Math.cos(s.angle) * s.dist * st;
      const sy = cy + Math.sin(s.angle) * s.dist * st;
      const sa = Math.max(0, 1 - t * 1.15);
      if (sa <= 0.01) continue;
      const sr = s.size * (1 - t * 0.45);
      ctx.fillStyle = style === 'impact'
        ? `rgba(255, 196, 94, ${sa.toFixed(3)})`
        : `rgba(255, 172, 92, ${(sa * 0.85).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
      bx0 = Math.min(bx0, sx - sr - 1); by0 = Math.min(by0, sy - sr - 1);
      bx1 = Math.max(bx1, sx + sr + 1); by1 = Math.max(by1, sy + sr + 1);
    }

    dx0 = Math.max(0, bx0 - 2); dy0 = Math.max(0, by0 - 2);
    dx1 = Math.min(w, bx1 + 2); dy1 = Math.min(h, by1 + 2);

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
