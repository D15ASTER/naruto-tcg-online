import { describe, expect, it } from 'vitest';
import { applyAction, chooseAction, deciderOf, getLegalActions, type AiDifficulty } from '../index';
import type { Action, GameState, PlayerId } from '../types';
import { field, give, newGame, setSupport, toTurn } from './helpers';

const ADV: AiDifficulty[] = ['jonin', 'sannin', 'kage'];
const ALL: AiDifficulty[] = ['casual', 'standard', 'jonin', 'sannin', 'kage'];
const TOP: AiDifficulty[] = ['sannin', 'kage'];

function base(active: 'human' | 'ai', aiLeader = 'N-001', ruleset: 'gencon26' | 'jumpfesta27' = 'gencon26') {
  const s = toTurn(newGame({ p1Leader: 'N-001', p2Leader: aiLeader, seed: 7, ruleset }), active === 'human' ? 3 : 4);
  for (const p of ['p1', 'p2'] as PlayerId[]) {
    s.players[p].hand = [];
    s.players[p].summonsUsedThisTurn = 1;
    s.players[p].chakra.forEach((c) => { c.faceUp = true; });
  }
  return s;
}

function playAiTurn(start: GameState, tier: AiDifficulty): { actions: Action[]; s: GameState } {
  let s = start;
  const actions: Action[] = [];
  for (let i = 0; i < 24 && !s.winner; i += 1) {
    const who = deciderOf(s);
    if (!who) break;
    if (who === 'p1' && s.activePlayer === 'p2' && s.step !== 'counter' && !s.pendingChoice) break;
    if (s.activePlayer !== 'p2' && who === 'p1' && s.step !== 'counter' && !s.pendingChoice) break;
    if (who === 'p1') {
      const pass = getLegalActions(s, 'p1').find((a) => a.type === 'PASS') ?? getLegalActions(s, 'p1')[0];
      s = applyAction(s, pass);
      continue;
    }
    const a = chooseAction(s, 'p2', tier);
    actions.push(a);
    const n = applyAction(s, a);
    expect(n).not.toBe(s);
    s = n;
    if (a.type === 'END_TURN') break;
  }
  return { actions, s };
}

describe('AI bug fixes', () => {
  it('sets an affordable Counter when the board can kill next turn', () => {
    for (const tier of ADV) {
      const s = base('ai');
      s.players.p2.life = 3;
      field(s, 'p1', 'SAMPLE-2');
      give(s, 'p2', 'N-008');
      s.players.p2.leaderRested = true;
      const { actions } = playAiTurn(s, tier);
      expect(actions.some((a) => a.type === 'SET_SUPPORT'), tier + ' ' + JSON.stringify(actions)).toBe(true);
    }
  });

  it('does not boost the opponent Character', () => {
    for (const tier of ALL) {
      const s = base('ai');
      const own = field(s, 'p2', 'N-007');
      const foe = field(s, 'p1', 'SAMPLE-2');
      s.players.p2.summonsUsedThisTurn = 1;
      let cur = applyAction(s, { type: 'LEADER_EFFECT', player: 'p2' });
      expect(cur.pendingChoice?.effect).toBe('leaderBoost');
      const pick = chooseAction(cur, 'p2', tier);
      expect(pick.type).toBe('RESOLVE_CHOICE');
      if (pick.type === 'RESOLVE_CHOICE') {
        expect(pick.key, tier).not.toBe(foe);
        if (pick.key !== null) expect(pick.key, tier).toBe(own);
      }
    }
  });

  it('cancels Naruto boost when no own Character can still attack', () => {
    for (const tier of ALL) {
      const s = base('ai');
      field(s, 'p2', 'N-011', { rested: true, attacksUsed: 1 });
      field(s, 'p1', 'SAMPLE-2');
      const cur = applyAction(s, { type: 'LEADER_EFFECT', player: 'p2' });
      if (!cur.pendingChoice) continue;
      const pick = chooseAction(cur, 'p2', tier);
      expect(pick, tier).toMatchObject({ type: 'RESOLVE_CHOICE', key: null });
    }
  });
});

describe('AI meta combos', () => {
  it('prefers boosting Minato so it can Rush', () => {
    for (const tier of TOP) {
      const s = base('ai');
      const minato = field(s, 'p2', 'N-007', { summonedOnTurn: s.turn });
      field(s, 'p1', 'SAMPLE-2');
      const cur = applyAction(s, { type: 'LEADER_EFFECT', player: 'p2' });
      expect(cur.pendingChoice?.effect, tier).toBe('leaderBoost');
      expect(chooseAction(cur, 'p2', tier), tier).toMatchObject({ type: 'RESOLVE_CHOICE', key: minato });
    }
  });

  it('puts an Uchiha card on top for Itachi', () => {
    for (const tier of TOP) {
      for (const ruleset of ['gencon26', 'jumpfesta27'] as const) {
        const s = base('ai', 'N-012', ruleset);
        give(s, 'p2', 'N-013');
        give(s, 'p2', 'SAMPLE-1');
        const cur = applyAction(s, { type: 'LEADER_EFFECT', player: 'p2' });
        expect(cur.pendingChoice?.effect).toBe('leaderPutBack');
        const pick = chooseAction(cur, 'p2', tier);
        const opt = cur.pendingChoice?.options.find((o) => pick.type === 'RESOLVE_CHOICE' && o.key === pick.key);
        expect(opt?.cardId, tier + ' ' + ruleset).toBe('N-013');
      }
    }
  });
});
