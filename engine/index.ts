// Public engine API for ui/ (read-only state + typed actions + event stream).
export * from './types';
export { RULES, FORMATS } from './rules';
export { random, shuffle } from './rng';
export { CARD_EFFECTS, JUMP_FESTA_27_EFFECTS, effectsOf } from './effects';
export { getCardForRuleset, requireCardForRuleset, JUMP_FESTA_27_SCAN_IDS, JUMP_FESTA_27_SCAN_SET, JUMP_FESTA_27_CHANGED_SET } from '../data/cards';
export {
  applyAction, step, createGame, replay, getLegalActions, deciderOf, canAct, validateDeck, opponentOf, excludeCard,
  characterPower, characterDamage, characterHealth, faceUpChakra, exPaymentOptions, supportTargetOptions,
  supportBlock, slotSupportBlock, handSupportBlock, characterAttackBlock, leaderAttackBlock, leaderEffectBlock,
  characterAbilityBlock, recoveryBlock, canBeAttacked, type CreateGameOptions, type BlockReason,
} from './engine';
export { chooseAction, evaluate, type AiDifficulty } from './ai';
export { runAiMatch, type MatchResult } from './sim';
