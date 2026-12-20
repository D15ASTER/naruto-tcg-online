import { useRef, type CSSProperties, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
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

/** poke-holo style wrapper: tracks mouse hover / touch drag into CSS vars that drive the tilt + shine/glare layers. */
export function NarutoHoloCard({ card, artId, rarity, active, className, style, children }:
  { card?: CardData | null; artId?: string; rarity?: HoloRarity; active?: boolean; className?: string; style?: CSSProperties; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  const settle = () => {
    const el = ref.current;
    if (!el) return;
    el.classList.remove('is-interacting');
    for (const [k, v] of Object.entries(REST)) el.style.setProperty(k, v);
  };
  const track = (e: RPointerEvent<HTMLDivElement>) => {
    const el = ref.current!;
    const r = el.getBoundingClientRect();
    el.classList.add('is-interacting');
    apply(el, clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1));
  };
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    // Touch: only tilt while pressed, so vertical swipes still scroll the grid.
    if (e.pointerType === 'mouse' || ref.current!.classList.contains('is-interacting')) track(e);
  };
  const down = (e: RPointerEvent<HTMLDivElement>) => {
    if (active && e.pointerType !== 'mouse') { // grid cards: no capture, so scrolling still works
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* capture unsupported */ }
    }
    track(e);
  };
  const release = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (e.pointerType !== 'mouse') settle();
  };

  return (
    <div ref={ref} className={'naruto-holo-card' + (active ? ' is-active' : '') + (className ? ' ' + className : '')} style={style}
      data-rarity={rarity ?? resolveHoloRarity(card, artId)}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') track(e); }} onPointerMove={move} onPointerDown={down}
      onPointerLeave={(e) => { if (!e.currentTarget.hasPointerCapture?.(e.pointerId)) settle(); }}
      onPointerUp={release} onPointerCancel={release}>
      {children}
      <i className="card__shine" aria-hidden="true" />
      <i className="card__glare" aria-hidden="true" />
    </div>
  );
}
