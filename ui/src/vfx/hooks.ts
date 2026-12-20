// Character VFX hook points. The board calls onCardActionVfx for every engine event (state.events).
import type { PlayerId } from '../../../engine';
// Finishing-touches phase: registerCharacterVfx('N-003', (kind, e) => ...) adds a unique animation per card.
import type { GameEvent, GameEventType } from '../../../engine';

export type VfxKind = 'summon' | 'ex_summon' | 'attack' | 'damage' | 'support' | 'ko' | 'win';
export type CharacterVfx = (kind: VfxKind, event: GameEvent) => void;

const KIND: Partial<Record<GameEventType, VfxKind>> = {
  summon: 'summon', ex_summon: 'ex_summon', attack_declared: 'attack', damage: 'damage',
  support_activated: 'support', negate: 'support', ko: 'ko', win: 'win',
};
const registry = new Map<string, CharacterVfx>();

export function registerCharacterVfx(cardId: string, fx: CharacterVfx): void { registry.set(cardId, fx); }

/** Runs the card's registered VFX (if any) and returns the default feedback kind for the board (null = none). */
export function onCardActionVfx(event: GameEvent): VfxKind | null {
  const kind = KIND[event.type] ?? null;
  if (kind && event.cardId) registry.get(event.cardId)?.(kind, event);
  return kind;
}

export type BattleCue =
  | { key: number; kind: 'slash' }
  | { key: number; kind: 'hit'; side: PlayerId; amount: number }
  | { key: number; kind: 'chakra'; side: PlayerId };

/** Master Duel battle cues for one engine event. */
export function battleCues(e: GameEvent): BattleCue[] {
  const foe: PlayerId = e.player === 'p1' ? 'p2' : 'p1';
  if (e.type === 'attack_declared') return [{ key: e.seq, kind: 'slash' }];
  if (e.type === 'damage' && e.amount) return [{ key: e.seq, kind: 'hit', side: foe, amount: e.amount }];
  // life_change from effects; combat leader damage already arrives as a 'damage' event.
  if (e.type === 'life_change' && e.amount && e.amount < 0 && e.player !== 'system' && e.detail !== 'combat')
    return [{ key: e.seq, kind: 'hit', side: e.player, amount: -e.amount }];
  if (e.type === 'recovery' && e.player !== 'system') return [{ key: e.seq, kind: 'chakra', side: e.player }];
  return [];
}
