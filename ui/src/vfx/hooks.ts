// Character VFX hook points. The board calls onCardActionVfx for every engine event (state.events).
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
