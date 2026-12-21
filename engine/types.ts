// Engine types. Pure data shapes, no DOM/UI.
export type PlayerId = 'p1' | 'p2';
import type { Ruleset } from '../data/cards';
export type { Ruleset };
export type Format = 'standard' | 'classic';
export type Phase = 'refresh' | 'draw' | 'main' | 'end';
export type Step = 'normal' | 'counter';
export type RpsChoice = 'rock' | 'paper' | 'scissors';
export interface RpsState {
  round: number;
  picks: Partial<Record<PlayerId, RpsChoice | 'hidden'>>;
  lastPicks: Partial<Record<PlayerId, RpsChoice>> | null;
  winner: PlayerId | null;
}

export interface CardInstance { uid: string; cardId: string }
export interface SupportSlot extends CardInstance { revealed: boolean }
export interface ChakraCard { uid: string; cardId: string; faceUp: boolean }

export interface CharacterState {
  uid: string; cardId: string; rested: boolean; damage: number; summonedOnTurn: number;
  powerBonus: number; damageBonus: number; attacksUsed: number; cannotAttackUntilTurn: number;
  rushUntilTurn: number; activatedThisTurn: boolean; powerDoubledUntilTurn: number;
  supportImmuneUntilTurn: number; supportImmuneFrom: PlayerId | null; effectsNegated: boolean;
}

export interface PlayerState {
  id: PlayerId; name: string; leaderId: string; summonCardId: string; life: number; maxLife: number;
  leaderRested: boolean; leaderAttacksUsed: number; leaderCannotAttackUntilTurn: number; leaderUsedThisTurn: boolean;
  deck: CardInstance[]; hand: CardInstance[]; trash: CardInstance[]; exclusion: CardInstance[];
  characters: (CharacterState | null)[]; supports: (SupportSlot | null)[]; chakra: ChakraCard[];
  summonRested: boolean; summonsUsedThisTurn: number; mulliganDone: boolean; chakraLockedUntilTurn: number;
}

export interface ChainLink { player: PlayerId; uid: string; cardId: string; targets?: string[] }
export interface PendingAttack {
  attacker: PlayerId; attackerKind: 'leader' | 'character'; attackerUid: string;
  targetKind: 'leader' | 'character'; targetUid: string | null;
}

export type ChoiceEffect = 'leaderBoost' | 'leaderPutBack' | 'reviveFromTrash' | 'freezeTarget' | 'koTarget' | 'searchSummon' | 'scryTop';
export interface ChoiceOption { key: string; zone: 'leader' | 'character' | 'hand' | 'deck' | 'trash'; owner: PlayerId; cardId: string }
export interface PendingChoice {
  effect: ChoiceEffect; source: string; player: PlayerId; options: ChoiceOption[];
  cancellable: boolean; alwaysAsk: boolean; remaining: number; taken: string[];
}

export type WinReason = 'life' | 'deck_out' | 'self_damage';

export interface GameState {
  format: Format; ruleset: Ruleset; turn: number; activePlayer: PlayerId; phase: Phase; step: Step;
  players: Record<PlayerId, PlayerState>;
  pendingAttack: PendingAttack | null; pendingChoice: PendingChoice | null; queuedChoices: PendingChoice[];
  owedSummonWindow: PlayerId | null; chain: ChainLink[];
  resolvingSupport: (ChainLink & { keepsCard: boolean }) | null;
  priority: PlayerId | null; consecutivePasses: number; rps: RpsState | null; awaitingMulligan: PlayerId | null;
  winner: PlayerId | null; winReason: WinReason | null; rng: number;
  /** Events emitted by the most recent applyAction (VFX hook stream). */
  events: GameEvent[]; eventSeq: number;
}

export type GameEventType =
  | 'game_start' | 'rps_tie' | 'rps_win' | 'turn_order_chosen' | 'mulligan' | 'keep_hand' | 'turn_start' | 'phase' | 'draw' | 'summon' | 'ex_summon'
  | 'summon_requirement_paid' | 'set_support' | 'support_activated' | 'chain_resolve' | 'negate' | 'pass'
  | 'leader_effect' | 'character_ability' | 'power_change' | 'recovery' | 'attack_declared' | 'attack_interrupted'
  | 'damage' | 'life_change' | 'ko' | 'bounce' | 'reveal' | 'scry' | 'freeze' | 'choice_requested' | 'choice_cancelled'
  | 'support_no_effect' | 'support_immune' | 'chakra_lock' | 'exclude' | 'deck_out' | 'win';

export interface GameEvent {
  seq: number; turn: number; type: GameEventType; player: PlayerId | 'system';
  cardId?: string; characterName?: string; targetCardId?: string; amount?: number; detail?: string;
}

export type Action =
  | { type: 'RPS_PICK'; player: PlayerId; choice: RpsChoice }
  | { type: 'CHOOSE_TURN_ORDER'; player: PlayerId; first: PlayerId }
  | { type: 'MULLIGAN'; player: PlayerId; keep: boolean }
  | { type: 'SUMMON'; player: PlayerId; handUid: string }
  | { type: 'SUMMON_EX'; player: PlayerId; handUid: string; payment: string[] }
  | { type: 'SET_SUPPORT'; player: PlayerId; handUid: string }
  | { type: 'ACTIVATE_SUPPORT'; player: PlayerId; slot: number; targets?: string[] }
  | { type: 'ACTIVATE_SUPPORT_FROM_HAND'; player: PlayerId; handUid: string; targets?: string[] }
  | { type: 'ACTIVATE_CHARACTER'; player: PlayerId; uid: string }
  | { type: 'LEADER_EFFECT'; player: PlayerId }
  | { type: 'RECOVERY'; player: PlayerId }
  | { type: 'DECLARE_ATTACK'; player: PlayerId; attackerKind: 'leader' | 'character'; attackerUid: string; targetKind: 'leader' | 'character'; targetUid: string | null }
  | { type: 'PASS'; player: PlayerId }
  | { type: 'RESOLVE_CHOICE'; player: PlayerId; key: string | null }
  | { type: 'END_TURN'; player: PlayerId };

export interface DeckList { leaderId: string; cardIds: string[]; summonCardId?: string; chakraIds?: string[] }
