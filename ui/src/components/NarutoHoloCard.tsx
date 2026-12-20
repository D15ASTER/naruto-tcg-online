import { useEffect, useRef, type CSSProperties, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import type { CardData } from '../../../data/cards';
import { chaseTier } from '../RarityDemo';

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

function apply(el: HTMLElement, px: number, py: number) {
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

/** poke-holo style wrapper: tracks the pointer (and optional gyro) into CSS vars that drive the tilt + shine/glare layers. */
export function NarutoHoloCard({ card, artId, rarity, active, enableGyro, className, style, children }:
  { card?: CardData | null; artId?: string; rarity?: HoloRarity; active?: boolean; enableGyro?: boolean; className?: string; style?: CSSProperties; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  const settle = () => {
    const el = ref.current;
    if (!el) return;
    el.classList.remove('is-interacting');
    for (const [k, v] of Object.entries(REST)) el.style.setProperty(k, v);
  };
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    const el = ref.current!;
    // Touch: only tilt while pressed, so vertical swipes still scroll the grid.
    if (e.pointerType !== 'mouse' && !el.classList.contains('is-interacting')) return;
    const r = el.getBoundingClientRect();
    el.classList.add('is-interacting');
    apply(el, clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1));
  };

  useEffect(() => {
    const el = ref.current;
    if (!active || !enableGyro || !el || typeof DeviceOrientationEvent === 'undefined') return;
    let base: number | null = null;
    const onOrient = (e: DeviceOrientationEvent) => {
      if (e.beta == null || e.gamma == null) return;
      base ??= e.beta; // first reading = neutral holding angle
      el.classList.add('is-interacting');
      apply(el, clamp(0.5 + e.gamma / 50, 0, 1), clamp(0.5 + (e.beta - base) / 50, 0, 1));
    };
    // iOS 13+ needs a permission prompt from a user gesture; ask on the first touch, otherwise just listen.
    const req = (DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> }).requestPermission;
    const ask = () => { req?.().then((p) => { if (p === 'granted') window.addEventListener('deviceorientation', onOrient); }).catch(() => {}); };
    if (req) window.addEventListener('touchend', ask, { once: true });
    else window.addEventListener('deviceorientation', onOrient);
    return () => { window.removeEventListener('touchend', ask); window.removeEventListener('deviceorientation', onOrient); };
  }, [active, enableGyro]);

  return (
    <div ref={ref} className={'naruto-holo-card' + (active ? ' is-active' : '') + (className ? ' ' + className : '')} style={style}
      data-rarity={rarity ?? resolveHoloRarity(card, artId)}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') move(e); }} onPointerMove={move}
      onPointerDown={move} onPointerLeave={settle} onPointerUp={(e) => { if (e.pointerType !== 'mouse') settle(); }} onPointerCancel={settle}>
      {children}
      <i className="card__shine" aria-hidden="true" />
      <i className="card__glare" aria-hidden="true" />
    </div>
  );
}
