// Strict hidden-information redaction before sending GameState over the wire.
// Note: engine uids include cardId (e.g. "p2-3-N-005"), so hidden zones must
// redact BOTH cardId AND uid so DevTools cannot infer hidden cards.
import type { GameState, PendingChoice, PlayerId, PlayerState } from '../../engine/types';
import { REDACTED_CARD_ID, seatToPlayer, type Seat } from './protocol';

function redactPlayerFor(p: PlayerState, isSelf: boolean): PlayerState {
  const deckPrefix = isSelf ? 'hidden-deck-you-' : 'hidden-deck-opp-';
  return {
    ...p,
    // Always redact deck order for BOTH players so nobody can inspect upcoming draws.
    deck: p.deck.map((_, i) => ({ uid: deckPrefix + i, cardId: REDACTED_CARD_ID })),
    // Opponent hand is completely hidden; own hand stays visible.
    hand: isSelf
      ? p.hand.map((c) => ({ ...c }))
      : p.hand.map((_, i) => ({ uid: 'hidden-hand-' + i, cardId: REDACTED_CARD_ID })),
    // Trash, exclusion, characters, chakra, leader, summon, and life are public.
    trash: p.trash.map((c) => ({ ...c })),
    exclusion: p.exclusion.map((c) => ({ ...c })),
    characters: p.characters.map((c) => (c ? { ...c } : null)),
    chakra: p.chakra.map((c) => ({ ...c })),
    // Opponent unrevealed set supports stay hidden; own set supports and revealed supports stay visible.
    supports: p.supports.map((slot, i) => {
      if (!slot) return null;
      if (!isSelf && !slot.revealed) {
        return { uid: 'hidden-support-' + i, cardId: REDACTED_CARD_ID, revealed: false };
      }
      return { ...slot };
    }),
  };
}

function redactChoice(choice: PendingChoice, viewer: PlayerId): PendingChoice {
  if (choice.player === viewer) {
    return { ...choice, options: choice.options.map((o) => ({ ...o })), taken: [...choice.taken] };
  }
  // Never leak opponent's private search/hand/deck options.
  return { ...choice, options: [], taken: [] };
}

export function redactStateForSeat(state: GameState, seat: Seat): GameState {
  const viewer = seatToPlayer(seat);
  const opp: PlayerId = viewer === 'p1' ? 'p2' : 'p1';

  return {
    ...state,
    rng: 0, // Never expose PRNG seed to clients.
    players: {
      p1: redactPlayerFor(state.players.p1, viewer === 'p1'),
      p2: redactPlayerFor(state.players.p2, viewer === 'p2'),
    },
    rps: state.rps
      ? {
          round: state.rps.round,
          picks: {
            ...(state.rps.picks[viewer] ? { [viewer]: state.rps.picks[viewer] } : {}),
            ...(state.rps.picks[opp] ? { [opp]: 'hidden' as const } : {}),
          },
          lastPicks: state.rps.lastPicks ? { ...state.rps.lastPicks } : null,
          winner: state.rps.winner,
        }
      : null,
    pendingAttack: state.pendingAttack ? { ...state.pendingAttack } : null,
    pendingChoice: state.pendingChoice ? redactChoice(state.pendingChoice, viewer) : null,
    queuedChoices: state.queuedChoices.map((c) => redactChoice(c, viewer)),
    chain: state.chain.map((l) => ({ ...l, targets: l.targets ? [...l.targets] : undefined })),
    resolvingSupport: state.resolvingSupport ? { ...state.resolvingSupport } : null,
    events: state.events.map((e) => {
      if (e.player === opp && (e.type === 'set_support' || e.type === 'draw' || e.type === 'mulligan' || e.type === 'scry')) {
        const { cardId: _c, characterName: _n, ...rest } = e;
        return rest;
      }
      return { ...e };
    }),
  };
}
