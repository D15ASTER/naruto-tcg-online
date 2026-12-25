import { describe, expect, it } from 'vitest';
import { applyAction, chooseAction, createGame, deciderOf, type AiDifficulty } from '../index';
import type { GameState, PlayerId } from '../types';
import { field, give, newGame, setSupport, toTurn } from './helpers';

const TIERS: AiDifficulty[] = ['casual', 'standard', 'jonin'];
const SMART: AiDifficulty[] = ['standard', 'jonin'];

/** Clear a player's hand and give exactly these cards. */
function setHand(s: GameState, p: PlayerId, ids: string[]) {
  s.players[p].hand = [];
  for (const id of ids) give(s, p, id);
}

describe('Solo AI upgrade', () => {
  it('does not set a duplicate Support when one copy is already set', () => {
    for (const tier of SMART) {
      const s = toTurn(newGame({ seed: 4 }), 3);
      field(s, 'p1', 'SAMPLE-2', { rested: true, attacksUsed: 1 });
      s.players.p1.leaderAttacksUsed = 1;
      setSupport(s, 'p1', 'N-008');
      setHand(s, 'p1', ['N-008', 'N-008']);
      s.players.p1.summonsUsedThisTurn = 1;
      expect(chooseAction(s, 'p1', tier).type, tier).not.toBe('SET_SUPPORT');
    }
  });

  it('summons a Character instead of setting Supports on an empty board', () => {
    for (const tier of TIERS) {
      const s = toTurn(newGame({ seed: 4 }), 3);
      setHand(s, 'p1', ['SAMPLE-2', 'N-008', 'N-006']);
      expect(chooseAction(s, 'p1', tier).type, tier).toBe('SUMMON');
    }
  });

  it('mulligans a bricked all-Support opening hand and keeps a healthy one', () => {
    const deck = { leaderId: 'N-001', cardIds: Array(50).fill('SAMPLE-2') };
    const blue = { leaderId: 'N-012', cardIds: Array(50).fill('SAMPLE-1') };
    for (const tier of TIERS) {
      let s = createGame({ seed: 3, first: 'p1', skipValidation: true, decks: { p1: deck, p2: blue } });
      expect(s.awaitingMulligan).toBe('p1');
      setHand(s, 'p1', ['N-008', 'N-008', 'N-008', 'N-006', 'N-006']);
      expect(chooseAction(s, 'p1', tier), tier).toMatchObject({ type: 'MULLIGAN', keep: false });
      setHand(s, 'p1', ['SAMPLE-2', 'SAMPLE-4', 'N-007', 'N-008', 'SAMPLE-9']);
      expect(chooseAction(s, 'p1', tier), tier).toMatchObject({ type: 'MULLIGAN', keep: true });
    }
  });

  it('completes full games quickly on every difficulty without throwing', () => {
    const red = { leaderId: 'N-001', cardIds: [...Array(25).fill('SAMPLE-2'), ...Array(13).fill('N-008'), ...Array(12).fill('N-002')] };
    const blue = { leaderId: 'N-012', cardIds: [...Array(25).fill('SAMPLE-1'), ...Array(13).fill('N-010'), ...Array(12).fill('N-020')] };
    for (const tier of TIERS) {
      const t0 = performance.now();
      let decisions = 0;
      for (let seed = 1; seed <= 3; seed += 1) {
        let s = createGame({ seed: seed * 31, skipValidation: true, decks: { p1: red, p2: blue } });
        let steps = 0;
        while (!s.winner && steps < 3000) {
          const who = deciderOf(s)!;
          s = applyAction(s, chooseAction(s, who, tier));
          steps += 1; decisions += 1;
        }
        expect(s.winner, tier + ' seed ' + seed).not.toBeNull();
      }
      const perDecision = (performance.now() - t0) / decisions;
      expect(perDecision, tier + ' ms/decision').toBeLessThan(25);
    }
  });

  it('is deterministic for the same state on every difficulty', () => {
    for (const tier of TIERS) {
      const s = toTurn(newGame({ seed: 9 }), 3);
      expect(chooseAction(s, 'p1', tier)).toEqual(chooseAction(s, 'p1', tier));
    }
    expect(true).toBe(true);
  });
});
