// Effect registry keyed by official card ID. Mirrors the simulator's hardcoded-by-ID effect logic
// (engine bundle 36esooa5r9w-_.js) — see SPEC.md §7 for flagged interpretations.
// Cards with no entry (SAMPLE-1..12) are vanilla: stats only.
import type { Ruleset } from '../data/cards';

export interface TargetSpec { count: number; upTo: boolean; restedOnly: boolean; nonEx: boolean }
export type SupportOp =
  | { op: 'negateTop' } | { op: 'loseLife'; amount: number } | { op: 'chakraLock' }
  | { op: 'interruptAttack' } | { op: 'gainLife'; amount: number } | { op: 'doublePower' }
  | { op: 'supportImmune' } | { op: 'summonSelf' } | { op: 'scryTop' } | { op: 'koAll' } | { op: 'koTargets' } | { op: 'bounceTarget' };
export interface SupportEffect { target?: TargetSpec; ops: SupportOp[] }
export interface SummonRequirement { minPower?: number; trait?: string }

export type OnSummonEffect =
  | { kind: 'freezeTarget'; trait?: string }
  | { kind: 'reviveFromTrash'; names: string[] }
  | { kind: 'koTarget' }
  | { kind: 'searchSummonNegated'; names?: string[]; cardIds?: string[] }
  | { kind: 'searchSummon'; names: string[] }
  | { kind: 'revealSummon'; nonExCharacterOnly: true };
export interface WhenAttackingEffect { kind: 'revealSummon'; names: string[]; traits: string[] }
export interface ActivateMainEffect { kind: 'teamBoost'; requires: string[]; names: string[]; power: number; damage: number; oncePerTurn: boolean }
export type LeaderEffect =
  | { kind: 'chakraBoost'; power: number; oncePerTurn: false }
  | { kind: 'drawPutBack'; oncePerTurn: true }
  | { kind: 'readySummon'; maxCharacters: number; oncePerTurn: true };

export interface CardEffects {
  cannotNormalSummon?: boolean;
  summonRequirements?: SummonRequirement[];
  rush?: boolean;
  rushIfPowerAtLeast?: number;
  onSummon?: OnSummonEffect;
  whenAttacking?: WhenAttackingEffect;
  activateMain?: ActivateMainEffect;
  leader?: LeaderEffect;
  recovery?: boolean;
  support?: SupportEffect;
}

const one = (o: Partial<TargetSpec> = {}): TargetSpec => ({ count: 1, upTo: false, restedOnly: false, nonEx: false, ...o });

export const CARD_EFFECTS: Readonly<Record<string, CardEffects>> = {
  // Leaders
  'N-001': { leader: { kind: 'chakraBoost', power: 3, oncePerTurn: false }, recovery: true },
  'N-012': { leader: { kind: 'drawPutBack', oncePerTurn: true }, recovery: true },
  'ST03-001': { leader: { kind: 'readySummon', maxCharacters: 1, oncePerTurn: true }, recovery: true },
  // Red
  'N-002': { support: { target: one(), ops: [{ op: 'doublePower' }, { op: 'summonSelf' }] } },
  'N-003': { cannotNormalSummon: true, summonRequirements: [{}, { minPower: 10 }], rush: true,
             onSummon: { kind: 'searchSummonNegated', names: ['Naruto Uzumaki'] } },
  'N-004': { support: { ops: [{ op: 'koAll' }] } },
  'N-005': { cannotNormalSummon: true, summonRequirements: [{ minPower: 10 }],
             onSummon: { kind: 'reviveFromTrash', names: ['Naruto Uzumaki', 'Jiraiya', 'Minato Namikaze'] } },
  'N-006': { support: { target: one({ count: 2, upTo: true, restedOnly: true }), ops: [{ op: 'koTargets' }] } },
  'N-007': { rushIfPowerAtLeast: 10 },
  'N-008': { support: { ops: [{ op: 'interruptAttack' }, { op: 'summonSelf' }] } },
  'N-009': { support: { ops: [{ op: 'negateTop' }, { op: 'loseLife', amount: 2 }] } },
  'N-011': { activateMain: { kind: 'teamBoost', requires: ['Shikamaru Nara', 'Choji Akimichi'],
             names: ['Ino Yamanaka', 'Shikamaru Nara', 'Choji Akimichi'], power: 5, damage: 1, oncePerTurn: true } },
  'N-018': { support: { target: one({ nonEx: true }), ops: [{ op: 'koTargets' }] } },
  // Blue
  'N-010': { support: { ops: [{ op: 'gainLife', amount: 2 }, { op: 'summonSelf' }] } },
  'N-013': { onSummon: { kind: 'freezeTarget', trait: 'Uchiha Clan' } },
  'N-014': { cannotNormalSummon: true, summonRequirements: [{}, { trait: 'The Taka' }], rush: true, onSummon: { kind: 'koTarget' } },
  'N-015': { support: { ops: [{ op: 'koAll' }] } },
  'N-016': { support: { ops: [{ op: 'negateTop' }, { op: 'chakraLock' }] } },
  'N-017': { support: { target: one({ count: 2, upTo: true, restedOnly: true }), ops: [{ op: 'koTargets' }] } },
  'N-019': { whenAttacking: { kind: 'revealSummon', names: ['Sasuke Uchiha'], traits: ['The Taka'] } },
  'N-020': { support: { target: one(), ops: [{ op: 'bounceTarget' }] } },
  'N-021': { support: { target: one(), ops: [{ op: 'supportImmune' }, { op: 'summonSelf' }] } },
  'N-022': { cannotNormalSummon: true, summonRequirements: [{}], onSummon: { kind: 'revealSummon', nonExCharacterOnly: true } },
};

/** Jump Festa 2027 demo ruleset effect overrides (cards not listed inherit CARD_EFFECTS). */
export const JUMP_FESTA_27_EFFECTS: Readonly<Record<string, CardEffects>> = {
  'N-003': { cannotNormalSummon: true, summonRequirements: [{ minPower: 10 }, { minPower: 10 }], rush: true,
             onSummon: { kind: 'searchSummonNegated', cardIds: ['N-003'] } },
  'N-005': { cannotNormalSummon: true, summonRequirements: [{ minPower: 10 }],
             onSummon: { kind: 'searchSummon', names: ['Jiraiya'] } },
  'N-009': { support: { ops: [{ op: 'negateTop' }, { op: 'loseLife', amount: 1 }] } },
  'N-011': {},
  'N-014': { cannotNormalSummon: true, summonRequirements: [{}, {}], rush: true,
             onSummon: { kind: 'freezeTarget' } },
  'N-016': { support: { ops: [{ op: 'negateTop' }, { op: 'loseLife', amount: 1 }] } },
  'N-019': {},
  'N-021': { support: { ops: [{ op: 'summonSelf' }, { op: 'scryTop' }] } },
};

export function effectsOf(cardId: string, ruleset: Ruleset = 'gencon26'): CardEffects {
  if (ruleset === 'jumpfesta27' && Object.prototype.hasOwnProperty.call(JUMP_FESTA_27_EFFECTS, cardId)) {
    return JUMP_FESTA_27_EFFECTS[cardId];
  }
  return CARD_EFFECTS[cardId] ?? {};
}
