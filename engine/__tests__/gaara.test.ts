import { describe, expect, it } from 'vitest';
import { leaderEffectBlock, recoveryBlock } from '../engine';
import { requireCard } from '../../data/cards';
import { act, field, give, illegal, legal, newGame, toTurn, GREEN_FILLER } from './helpers';

const gaara = () => newGame({ p1Leader: 'ST03-001' });
const LE = { type: 'LEADER_EFFECT' as const, player: 'p1' as const };
const faceUp = (s: ReturnType<typeof gaara>) => s.players.p1.chakra.filter((c) => c.faceUp).length;

describe('ST03-001 Gaara Leader', () => {
  it('is a green Leader with printed Life 20 and starts at 20 Life (P1) / 22 Life (P2 +2 bonus)', () => {
    const c = requireCard('ST03-001');
    expect(c.type).toBe('leader'); expect(c.color).toBe('green'); expect(c.stats.life).toBe(20);
    const s = gaara();
    expect(s.players.p1.life).toBe(20); expect(s.players.p1.maxLife).toBe(20);
    expect(s.players.p2.life).toBe(22); expect(s.players.p2.maxLife).toBe(22);
  });

  it('flips 1 Chakra face-down and readies a rested Summon card when you have 0 or 1 Characters', () => {
    for (const n of [0, 1]) {
      const s = gaara();
      if (n === 1) field(s, 'p1', GREEN_FILLER);
      s.players.p1.summonRested = true; s.players.p1.summonsUsedThisTurn = 1;
      const before = faceUp(s);
      const nx = act(s, LE);
      expect(faceUp(nx)).toBe(before - 1);
      expect(nx.players.p1.summonRested).toBe(false);
      expect(nx.players.p1.summonsUsedThisTurn).toBe(0);
      // the readied Summon card allows another normal summon this turn
      give(nx, 'p1', GREEN_FILLER);
      expect(legal(nx, 'p1').some((a) => a.type === 'SUMMON')).toBe(true);
    }
  });

  it('with 2+ Characters the cost is still paid but the Summon card stays rested', () => {
    const s = gaara();
    field(s, 'p1', GREEN_FILLER); field(s, 'p1', GREEN_FILLER);
    s.players.p1.summonRested = true; s.players.p1.summonsUsedThisTurn = 1;
    const before = faceUp(s);
    const nx = act(s, LE);
    expect(faceUp(nx)).toBe(before - 1);
    expect(nx.players.p1.summonRested).toBe(true);
    expect(nx.players.p1.summonsUsedThisTurn).toBe(1);
  });

  it('is Once Per Turn and needs a face-up Chakra; usable again next turn', () => {
    let s = gaara();
    s = act(s, LE);
    expect(leaderEffectBlock(s, 'p1')).toBe('alreadyUsed');
    illegal(s, LE);
    s = toTurn(s, 3);
    expect(s.activePlayer).toBe('p1');
    expect(leaderEffectBlock(s, 'p1')).toBe(null);
    for (const c of s.players.p1.chakra) c.faceUp = false;
    expect(leaderEffectBlock(s, 'p1')).toBe('noChakra');
  });

  it('Recovery: not on turn 1; from turn 2 rests the Leader and flips all Chakra face-up', () => {
    let s = gaara();
    for (const c of s.players.p1.chakra) c.faceUp = false;
    expect(recoveryBlock(s, 'p1')).toBe('tooEarly');
    s = toTurn(s, 3);
    for (const c of s.players.p1.chakra) c.faceUp = false;
    s = act(s, { type: 'RECOVERY', player: 'p1' });
    expect(s.players.p1.leaderRested).toBe(true);
    expect(faceUp(s)).toBe(5);
  });
});
