import { describe, expect, it } from 'vitest';
import { applyAction, chooseAction, deciderOf, getLegalActions, type AiDifficulty } from '../index';
import type { Action, GameState } from '../types';
import { field, newGame, toTurn } from './helpers';

const TIERS: AiDifficulty[] = ['casual', 'standard', 'jonin'];
const key = (a: unknown) => JSON.stringify(a);

describe('AI difficulty tiers', () => {
  it('casual, standard and jonin always return legal actions deterministically', () => {
    for (const tier of TIERS) {
      let s = toTurn(newGame({ seed: 11 }), 3);
      field(s, 'p1', 'SAMPLE-2'); field(s, 'p2', 'SAMPLE-1');
      for (let i = 0; i < 300 && !s.winner; i += 1) {
        const who = deciderOf(s)!;
        const a = chooseAction(s, who, tier);
        expect(getLegalActions(s, who).map(key)).toContain(key(a));
        expect(key(chooseAction(s, who, tier))).toBe(key(a));
        s = (step(s, a));
      }
    }
  });
  it('standard (default) is unchanged by the difficulty parameter', () => {
    let s = toTurn(newGame({ seed: 5 }), 3);
    for (let i = 0; i < 200 && !s.winner; i += 1) {
      const who = deciderOf(s)!;
      const a = chooseAction(s, who);
      expect(key(chooseAction(s, who, 'standard'))).toBe(key(a));
      s = step(s, a);
    }
  });
  it('casual sometimes deviates from standard play', () => {
    let diff = 0;
    for (let seed = 1; seed <= 12; seed += 1) {
      let s = toTurn(newGame({ seed }), 3);
      for (let i = 0; i < 150 && !s.winner; i += 1) {
        const who = deciderOf(s)!;
        if (key(chooseAction(s, who, 'casual')) !== key(chooseAction(s, who))) diff += 1;
        s = step(s, chooseAction(s, who));
      }
    }
    expect(diff).toBeGreaterThan(0);
  });
  it('jonin takes lethal on the Leader when available', () => {
    const s = toTurn(newGame(), 3);
    const atk = field(s, 'p1', 'SAMPLE-2'); // Damage 3
    s.players.p2.life = 2;
    const a = chooseAction(s, 'p1', 'jonin');
    expect(a).toMatchObject({ type: 'DECLARE_ATTACK', attackerUid: atk, targetKind: 'leader' });
  });
  it.each(['sannin', 'kage'] as const)('%s returns legal actions deterministically', (tier) => {
    let s = toTurn(newGame({ seed: 11 }), 3);
    field(s, 'p1', 'SAMPLE-2'); field(s, 'p2', 'SAMPLE-1');
    for (let i = 0; i < 60 && !s.winner; i += 1) {
      const who = deciderOf(s)!;
      const a = chooseAction(s, who, tier);
      expect(getLegalActions(s, who).map(key)).toContain(key(a));
      expect(key(chooseAction(s, who, tier))).toBe(key(a));
      s = step(s, a);
    }

    const lethal = toTurn(newGame(), 3);
    const atk = field(lethal, 'p1', 'SAMPLE-2');
    lethal.players.p2.life = 2;
    expect(chooseAction(lethal, 'p1', tier)).toMatchObject({ type: 'DECLARE_ATTACK', attackerUid: atk, targetKind: 'leader' });
  });
});

function step(s: GameState, a: Action): GameState { return applyAction(s, a); }
