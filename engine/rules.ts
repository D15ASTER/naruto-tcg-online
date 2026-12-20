// Mirrors official Jump Festa demo walkthrough + Bandai reveals (audited Dec 20 2026).
export const RULES = {
  leaderLife: 20, secondPlayerLifeBonus: 2, chakraCount: 5, supportSlots: 5, openingHand: 5,
  mulliganForBothPlayers: true, mulliganForSecondPlayer: true,
  firstTurnDraw: 1, normalDraw: 2, noAttackOnFirstTurn: true, normalSummonsPerTurn: 1, summonOpensSupportWindow: true,
  attacksPerCharacter: 1, attackingRestsAttacker: true, canAttackStandingCharacter: false, blocking: false,
  damageWipesAtEndOfTurn: true, damageToLeaderUses: 'damage', damageToCharacterUses: 'power', recoveryFromTurn: 2,
  deckOutLoses: true, leaderCanAttack: true, leaderEffectRestsLeader: false, leaderAttacksPerTurn: 1,
  interruptedAttackUsesAttacker: true, characterLimit: null as number | null, characterSlotsShown: 5,
  supportFromHandOnYourTurn: true, supportFromHandNeedsSlot: true, doublePowerUsesPrintedPower: true,
  defaultSeed: 0x1354c15,
} as const;

export const FORMATS = {
  standard: { deckSize: 50, maxCopies: 4 },
  classic: { deckSize: 30, maxCopies: 3 },
} as const;
