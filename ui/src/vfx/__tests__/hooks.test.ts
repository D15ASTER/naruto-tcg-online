import { describe, expect, it } from 'vitest';
import { extractDuelVfx } from '../hooks';
import { createGame, type GameState, type CharacterState } from '../../../../engine';

function baseState(): GameState {
  return createGame({
    decks: {
      p1: { leaderId: 'N-001', cardIds: Array(40).fill('N-004') },
      p2: { leaderId: 'N-012', cardIds: Array(40).fill('N-013') },
    },
    seed: 12345,
    skipValidation: true,
  });
}

function makeChar(uid: string, cardId: string): CharacterState {
  return {
    uid, cardId, rested: false, damage: 0, summonedOnTurn: 1,
    powerBonus: 0, damageBonus: 0, attacksUsed: 0, cannotAttackUntilTurn: 0,
    rushUntilTurn: 0, activatedThisTurn: false, powerDoubledUntilTurn: 0,
    supportImmuneUntilTurn: 0, supportImmuneFrom: null, effectsNegated: false,
  };
}

describe('extractDuelVfx (live-duel 8-effect extractor & replay guard)', () => {
  it('baselines initial mount / reconnect / hydration with zero stale VFX', () => {
    const s = baseState();
    s.eventSeq = 12;
    s.events = [{ seq: 12, turn: 2, type: 'turn_start', player: 'p1', amount: 2 }];
    const res = extractDuelVfx(null, s, 'p1', 0);
    expect(res.items).toEqual([]);
    expect(res.nextSeq).toBe(12);
    expect(res.reset).toBe(false);
  });

  it('suppresses duplicate snapshots with the same eventSeq', () => {
    const prev = baseState();
    prev.eventSeq = 20;
    const dup: GameState = { ...prev, events: [{ seq: 20, turn: 3, type: 'turn_start', player: 'p1', amount: 3 }] };
    const res = extractDuelVfx(prev, dup, 'p1', 20);
    expect(res.items).toEqual([]);
    expect(res.nextSeq).toBe(20);
    expect(res.reset).toBe(false);
  });

  it('resets cleanly when a new game starts (eventSeq decreases)', () => {
    const prev = baseState();
    prev.eventSeq = 45;
    const fresh = baseState();
    fresh.eventSeq = 1;
    const res = extractDuelVfx(prev, fresh, 'p1', 45);
    expect(res.reset).toBe(true);
    expect(res.items).toEqual([]);
    expect(res.nextSeq).toBe(1);
  });

  it('extracts all 8 approved VFX effects accurately', () => {
    const prev = baseState();
    prev.eventSeq = 10;
    prev.players.p2.characters[1] = makeChar('opp-ch-1', 'N-013');

    const next: GameState = structuredClone(prev);
    next.turn = 3;
    next.activePlayer = 'p1';
    next.players.p1.supports[0] = { uid: 'sup-1', cardId: 'N-006', revealed: false };
    next.players.p2.supports[0] = { uid: 'sup-2', cardId: 'N-015', revealed: false };
    next.players.p1.characters[0] = makeChar('my-ch-1', 'N-004');
    next.players.p2.characters[1] = null; // KO'd from slot 1
    next.pendingAttack = {
      attacker: 'p1', attackerKind: 'character', attackerUid: 'my-ch-1',
      targetKind: 'leader', targetUid: null,
    };
    next.winner = 'p1';
    next.eventSeq = 19;
    next.events = [
      { seq: 11, turn: 3, type: 'turn_start', player: 'p1', amount: 3 },
      { seq: 12, turn: 3, type: 'set_support', player: 'p1', amount: 1 },
      { seq: 13, turn: 3, type: 'set_support', player: 'p2', amount: 1 },
      { seq: 14, turn: 3, type: 'reveal', player: 'p1', cardId: 'N-004' },
      { seq: 15, turn: 3, type: 'summon', player: 'p1', cardId: 'N-004', detail: 'normal' },
      { seq: 16, turn: 3, type: 'attack_declared', player: 'p1', cardId: 'N-004', targetCardId: 'N-012', detail: 'leader' },
      { seq: 17, turn: 3, type: 'support_activated', player: 'p1', cardId: 'N-006', detail: 'Shadow Clone' },
      { seq: 18, turn: 3, type: 'ko', player: 'p2', cardId: 'N-013', detail: 'damage' },
      { seq: 19, turn: 3, type: 'win', player: 'p1' },
    ];

    const res = extractDuelVfx(prev, next, 'p1', 10);
    expect(res.nextSeq).toBe(19);
    expect(res.items.map((i) => i.kind)).toEqual([
      'turn_banner',
      'set_support',
      'set_support',
      'deck_reveal',
      'summon',
      'attack_lunge',
      'effect_stage',
      'ko_discard',
      'defeat_burn',
    ]);

    // Verify opponent set_support never leaks cardId while player's own set_support does
    const mySup = res.items[1];
    const oppSup = res.items[2];
    expect(mySup.kind === 'set_support' && mySup.cardId).toBe('N-006');
    expect(oppSup.kind === 'set_support' && oppSup.cardId).toBeNull();

    // Verify KO captures pre-KO slot index 1
    const ko = res.items[7];
    expect(ko.kind === 'ko_discard' && ko.slotIndex).toBe(1);

    // Verify Defeat Burn targets top half when opponent loses
    const burn = res.items[8];
    expect(burn.kind === 'defeat_burn' && burn.loserHalf).toBe('top');
  });
});
