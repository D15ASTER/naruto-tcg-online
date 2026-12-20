// Public engine API for ui/ (read-only state + typed actions + event stream).
export * from './types';
export { RULES, FORMATS } from './rules';
export { random, shuffle } from './rng';
export { CARD_EFFECTS, effectsOf } from './effects';
export {
  applyAction, step, createGame, replay, getLegalActions, deciderOf, canAct, validateDeck, opponentOf, excludeCard,
  characterPower, characterDamage, characterHealth, faceUpChakra, exPaymentOptions, supportTargetOptions,
  supportBlock, slotSupportBlock, handSupportBlock, characterAttackBlock, leaderAttackBlock, leaderEffectBlock,
  characterAbilityBlock, recoveryBlock, canBeAttacked, type CreateGameOptions, type BlockReason,
} from './engine';
export { chooseAction, evaluate, type AiDifficulty } from './ai';
export { runAiMatch, type MatchResult } from './sim';
