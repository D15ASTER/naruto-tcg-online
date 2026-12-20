import { describe, expect, it } from 'vitest';
import { applyAction, createGame, getLegalActions, validateDeck, replay, characterPower, recoveryBlock, characterAttackBlock, leaderAttackBlock, handSupportBlock, slotSupportBlock , cloneState, excludeCard, opponentOf } from '../engine';
import { random, shuffle } from '../rng';
import { STARTER_DECKS, expandCounts } from '../../data/starter-decks';
import { LEADERS } from '../../data/cards';
import { RULES } from '../rules';
import { act, chars, field, give, illegal, legal, newGame, passAll, setSupport, toTurn, RED_FILLER, BLUE_FILLER } from './helpers';

const deck = (key: string) => { const d = STARTER_DECKS.find((x) => x.key === key)!; return { leaderId: d.leaderId, cardIds: expandCounts(d.counts), summonCardId: d.summonCardId, chakraIds: d.chakraIds }; };

describe('deck validation', () => {
  it('all starter decks are legal in their format', () => {
    for (const d of STARTER_DECKS) expect(validateDeck(deck(d.key), d.format).errors).toEqual([]);
  });
  it('enforces size, copy limit, colors, leader and card types', () => {
    const ok = deck('teamTen');
    expect(validateDeck({ ...ok, cardIds: [...ok.cardIds, 'SAMPLE-2'] }).ok).toBe(false);
    expect(validateDeck({ ...ok, cardIds: [...ok.cardIds.slice(0, 45), ...Array(5).fill('N-004')] }).errors.some((e) => e.includes('Max 4'))).toBe(true);
    expect(validateDeck({ ...ok, cardIds: [...ok.cardIds.slice(1), 'N-013'] }).errors.some((e) => e.includes('Color'))).toBe(true);
    expect(validateDeck({ ...ok, cardIds: [...ok.cardIds.slice(1), 'SAMPLE-10'] }).errors.some((e) => e.includes('Color'))).toBe(true); // green Tsunade
    expect(validateDeck({ ...ok, leaderId: 'N-004' }).ok).toBe(false);
    expect(validateDeck({ ...ok, cardIds: [...ok.cardIds.slice(1), 'C-001'] }).ok).toBe(false);
    const classic = deck('classic-red');
    expect(validateDeck(classic, 'classic').ok).toBe(true);
    expect(validateDeck(classic, 'standard').ok).toBe(false);
    expect(validateDeck({ ...classic, cardIds: [...classic.cardIds.slice(1), classic.cardIds[3]] }, 'classic').errors.some((e) => e.includes('Max 3'))).toBe(true);
  });
  it('30-card decks play Classic only, 50-card decks play Vanilla (standard) only; no cross-format duels', () => {
    const c30 = deck('classic-red'), v50 = deck('teamTen');
    expect(c30.cardIds.length).toBe(30);
    expect(v50.cardIds.length).toBe(50);
    expect(validateDeck(c30, 'classic').ok).toBe(true);
    expect(validateDeck(c30, 'standard').ok).toBe(false); // 30 cards rejected in Vanilla
    expect(validateDeck(v50, 'standard').ok).toBe(true);
    expect(validateDeck(v50, 'classic').ok).toBe(false); // 50 cards rejected in Classic
    expect(() => createGame({ seed: 1, format: 'classic', decks: { p1: c30, p2: v50 } })).toThrow(); // cross-format duel
    expect(() => createGame({ seed: 1, format: 'standard', decks: { p1: c30, p2: v50 } })).toThrow();
    expect(() => createGame({ seed: 1, format: 'standard', decks: { p1: c30, p2: c30 } })).toThrow(); // wrong format launch
    expect(createGame({ seed: 1, format: 'classic', decks: { p1: c30, p2: c30 } }).format).toBe('classic');
    expect(createGame({ seed: 1, format: 'standard', decks: { p1: v50, p2: v50 } }).format).toBe('standard');
  });
  it('createGame rejects illegal decks unless skipValidation', () => {
    expect(() => createGame({ seed: 1, decks: { p1: { leaderId: 'N-001', cardIds: ['SAMPLE-2'] }, p2: deck('theTaka') } })).toThrow();
  });
});

describe('setup & mulligan', () => {
  const g = () => createGame({ seed: 42, decks: { p1: deck('teamTen'), p2: deck('theTaka') } });
  it('P1 20 life, P2 22 life (+2 bonus), 5 face-up chakra, summon card, 5-card hand, 45-card deck, empty exclusion', () => {
    const s = g();
    const first = s.activePlayer;
    const second = opponentOf(first);
    expect(s.players[first].life).toBe(20);
    expect(s.players[first].maxLife).toBe(20);
    expect(s.players[second].life).toBe(22);
    expect(s.players[second].maxLife).toBe(22);
    for (const p of ['p1', 'p2'] as const) {
      const pl = s.players[p];
      expect(pl.chakra.filter((c) => c.faceUp)).toHaveLength(5);
      expect(pl.summonCardId).toBe('S-001'); expect(pl.hand).toHaveLength(5); expect(pl.deck).toHaveLength(45);
      expect(pl.supports).toHaveLength(5); expect(pl.exclusion).toEqual([]);
    }
    expect(s.turn).toBe(1); expect(s.phase).toBe('refresh');
  });
  it('all Leaders have printed Life 20; first starts at 20 Life and second starts at 22 Life (Standard and Classic)', () => {
    expect(RULES.leaderLife).toBe(20);
    expect(RULES.secondPlayerLifeBonus).toBe(2);
    expect(LEADERS.length).toBeGreaterThanOrEqual(3);
    for (const leader of LEADERS) {
      expect(leader.stats.life, leader.id).toBe(20);
      for (const format of ['standard', 'classic'] as const) {
        const s = createGame({ seed: 3, format, first: 'p1', skipValidation: true, decks: {
          p1: { leaderId: leader.id, cardIds: Array(30).fill(RED_FILLER) },
          p2: { leaderId: leader.id, cardIds: Array(30).fill(RED_FILLER) } } });
        expect(s.format).toBe(format);
        expect(s.players.p1.life, leader.id).toBe(20); expect(s.players.p1.maxLife, leader.id).toBe(20);
        expect(s.players.p2.life, leader.id).toBe(22); expect(s.players.p2.maxLife, leader.id).toBe(22);
      }
    }
  });
  it('both players may mulligan once during setup (first player then second player) before turn 1 starts', () => {
    const s = g();
    const first = s.activePlayer;
    const second = opponentOf(first);
    expect(s.awaitingMulligan).toBe(first);
    expect(getLegalActions(s, second)).toEqual([]);
    illegal(s, { type: 'MULLIGAN', player: second, keep: false });
    const m1 = act(s, { type: 'MULLIGAN', player: first, keep: false });
    expect(m1.players[first].hand).toHaveLength(5); expect(m1.players[first].deck).toHaveLength(45);
    expect(m1.players[first].hand.map((h) => h.uid)).not.toEqual(s.players[first].hand.map((h) => h.uid));
    expect(m1.awaitingMulligan).toBe(second); expect(m1.phase).toBe('refresh');
    illegal(m1, { type: 'MULLIGAN', player: first, keep: true });
    const m2 = act(m1, { type: 'MULLIGAN', player: second, keep: false });
    expect(m2.players[second].hand).toHaveLength(5); expect(m2.players[second].deck).toHaveLength(45);
    expect(m2.players[second].hand.map((h) => h.uid)).not.toEqual(m1.players[second].hand.map((h) => h.uid));
    expect(m2.awaitingMulligan).toBeNull(); expect(m2.phase).toBe('main');
    illegal(m2, { type: 'MULLIGAN', player: first, keep: true });
    illegal(m2, { type: 'MULLIGAN', player: second, keep: true });
    expect(m2.players[first].hand).toHaveLength(6); // first player drew 1 on turn 1
  });
  it('RPS turn-order flow: replays ties, winner chooses First or Second, second player gets +2 Life, then both mulligan', () => {
    let s = createGame({ seed: 42, rps: true, decks: { p1: deck('teamTen'), p2: deck('theTaka') } });
    expect(s.rps).toEqual({ round: 1, picks: {}, lastPicks: null, winner: null });
    expect(s.awaitingMulligan).toBeNull();
    expect(s.players.p1.life).toBe(20); expect(s.players.p2.life).toBe(20);
    // Tie round -> round increments and both throw again
    s = act(s, { type: 'RPS_PICK', player: 'p1', choice: 'rock' });
    illegal(s, { type: 'RPS_PICK', player: 'p1', choice: 'paper' }); // cannot pick twice in same round
    s = act(s, { type: 'RPS_PICK', player: 'p2', choice: 'rock' });
    expect(s.rps?.round).toBe(2);
    expect(s.rps?.winner).toBeNull();
    expect(s.rps?.lastPicks).toEqual({ p1: 'rock', p2: 'rock' });
    // Round 2: p2 wins with scissors vs paper
    s = act(s, { type: 'RPS_PICK', player: 'p1', choice: 'paper' });
    s = act(s, { type: 'RPS_PICK', player: 'p2', choice: 'scissors' });
    expect(s.rps?.winner).toBe('p2');
    illegal(s, { type: 'CHOOSE_TURN_ORDER', player: 'p1', first: 'p1' });
    // p2 chooses to go Second (p1 goes First)
    s = act(s, { type: 'CHOOSE_TURN_ORDER', player: 'p2', first: 'p1' });
    expect(s.rps).toBeNull();
    expect(s.activePlayer).toBe('p1');
    expect(s.players.p1.life).toBe(20); expect(s.players.p1.maxLife).toBe(20);
    expect(s.players.p2.life).toBe(22); expect(s.players.p2.maxLife).toBe(22);
    expect(s.awaitingMulligan).toBe('p1');
  });
  it('Exclusion Area (除外エリア) initializes empty, supports excludeCard, and clones cleanly across transitions', () => {
    const s = newGame();
    expect(s.players.p1.exclusion).toEqual([]);
    expect(s.players.p2.exclusion).toEqual([]);
    const copy = cloneState(s);
    const card = copy.players.p1.hand[0];
    excludeCard(copy, 'p1', card, 'test_effect');
    expect(copy.players.p1.exclusion).toEqual([{ uid: card.uid, cardId: card.cardId }]);
    expect(copy.events.some((e) => e.type === 'exclude' && e.cardId === card.cardId)).toBe(true);
    expect(s.players.p1.exclusion).toEqual([]); // original state untouched
    const next = act(copy, { type: 'END_TURN', player: 'p1' });
    expect(next.players.p1.exclusion).toEqual([{ uid: card.uid, cardId: card.cardId }]);
  });
  it('first player is seeded-random or preset', () => {
    const firsts = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((seed) => createGame({ seed, decks: { p1: deck('teamTen'), p2: deck('theTaka') } }).activePlayer));
    expect(firsts.size).toBe(2);
    expect(createGame({ seed: 1, first: 'p2', decks: { p1: deck('teamTen'), p2: deck('theTaka') } }).activePlayer).toBe('p2');
  });
});

describe('turn structure', () => {
  it('Refresh -> Draw (1 on turn 1, 2 after) -> Main -> End; chakra is not refreshed', () => {
    let s = newGame();
    expect(s.turn).toBe(1); expect(s.phase).toBe('main'); expect(s.players.p1.hand).toHaveLength(6);
    s.players.p1.chakra[0].faceUp = false;
    s = act(s, { type: 'END_TURN', player: 'p1' });
    expect(s.turn).toBe(2); expect(s.activePlayer).toBe('p2'); expect(s.players.p2.hand).toHaveLength(7);
    expect(s.events.map((e) => e.type)).toEqual(expect.arrayContaining(['phase', 'turn_start', 'draw']));
    s = act(s, { type: 'END_TURN', player: 'p2' });
    expect(s.players.p1.hand).toHaveLength(8);
    expect(s.players.p1.chakra[0].faceUp).toBe(false);
  });
  it('refresh only un-rests the active player; end of turn wipes damage and bonuses', () => {
    let s = toTurn(newGame(), 3);
    const a = field(s, 'p1', RED_FILLER, { rested: true, attacksUsed: 1 });
    const b = field(s, 'p2', BLUE_FILLER, { rested: true, damage: 3, powerBonus: 3 });
    s = act(s, { type: 'END_TURN', player: 'p1' });
    const ca = s.players.p1.characters.find((c) => c?.uid === a)!, cb = s.players.p2.characters.find((c) => c?.uid === b)!;
    expect(ca.rested).toBe(true); expect(cb.rested).toBe(false); expect(cb.damage).toBe(0); expect(cb.powerBonus).toBe(0);
  });
  it('only the active player can end the turn, and not during a window', () => {
    let s = toTurn(newGame(), 3);
    illegal(s, { type: 'END_TURN', player: 'p2' });
    field(s, 'p1', RED_FILLER);
    s = act(s, { type: 'DECLARE_ATTACK', player: 'p1', attackerKind: 'leader', attackerUid: 'leader:p1', targetKind: 'leader', targetUid: null });
    illegal(s, { type: 'END_TURN', player: 'p1' });
  });
});

describe('summoning', () => {
  it('1 normal summon per turn; it opens a Support window for the opponent', () => {
    let s = newGame();
    const a = give(s, 'p1', RED_FILLER), b = give(s, 'p1', 'SAMPLE-4');
    s = act(s, { type: 'SUMMON', player: 'p1', handUid: a });
    expect(s.players.p1.summonRested).toBe(true);
    expect(s.step).toBe('counter'); expect(s.priority).toBe('p2');
    expect(legal(s, 'p2')).toEqual([{ type: 'PASS', player: 'p2' }]);
    s = act(s, { type: 'PASS', player: 'p2' });
    expect(s.step).toBe('normal');
    illegal(s, { type: 'SUMMON', player: 'p1', handUid: b });
    expect(legal(s, 'p1').some((x) => x.type === 'SUMMON')).toBe(false);
  });
  it('EX Characters cannot be normal summoned and need exact Summon Requirements', () => {
    let s = toTurn(newGame({ p1Leader: 'N-012' }), 3);
    const ex = give(s, 'p1', 'N-014');
    illegal(s, { type: 'SUMMON', player: 'p1', handUid: ex });
    const v = field(s, 'p1', BLUE_FILLER);
    expect(legal(s, 'p1').some((x) => x.type === 'SUMMON_EX')).toBe(false);
    illegal(s, { type: 'SUMMON_EX', player: 'p1', handUid: ex, payment: [v] });
    const taka = field(s, 'p1', 'N-010');
    illegal(s, { type: 'SUMMON_EX', player: 'p1', handUid: ex, payment: [v, v] });
    s = act(s, { type: 'SUMMON_EX', player: 'p1', handUid: ex, payment: [v, taka] });
    expect(chars(s, 'p1').map((c) => c.cardId)).toEqual(['N-014']);
    expect(s.players.p1.trash.map((t) => t.cardId)).toEqual(expect.arrayContaining([BLUE_FILLER, 'N-010']));
    expect(s.players.p1.summonsUsedThisTurn).toBe(0); // EX summon does not use the normal summon
    expect(s.events.some((e) => e.type === 'ex_summon' && e.cardId === 'N-014' && e.characterName === 'Sasuke Uchiha')).toBe(true);
  });
  it('power requirements use current power (boosted Character can pay for Gamabunta)', () => {
    let s = toTurn(newGame(), 3);
    const g = give(s, 'p1', 'N-005');
    const m = field(s, 'p1', 'N-007'); // 8 power
    illegal(s, { type: 'SUMMON_EX', player: 'p1', handUid: g, payment: [m] });
    s = act(s, { type: 'LEADER_EFFECT', player: 'p1' });
    s = act(s, { type: 'RESOLVE_CHOICE', player: 'p1', key: m });
    expect(characterPower(s.players.p1.characters.find((c) => c?.uid === m)!, s.turn)).toBe(11);
    s = act(s, { type: 'SUMMON_EX', player: 'p1', handUid: g, payment: [m] });
    expect(chars(s, 'p1').map((c) => c.cardId)).toContain('N-005');
  });
});

describe('Support timing, chain & priority', () => {
  it('counter Supports only for the defender during an attack; hand play only on your own turn', () => {
    let s = toTurn(newGame({ p2Leader: 'N-001' }), 3);
    const slot = setSupport(s, 'p2', 'N-006');
    const h = give(s, 'p2', 'N-006');
    field(s, 'p1', RED_FILLER);
    expect(slotSupportBlock(s, 'p2', slot, true)).toBe('timing');
    s = act(s, { type: 'DECLARE_ATTACK', player: 'p1', attackerKind: 'leader', attackerUid: 'leader:p1', targetKind: 'leader', targetUid: null });
    expect(s.priority).toBe('p2');
    expect(slotSupportBlock(s, 'p2', slot)).toBeNull();
    expect(handSupportBlock(s, 'p2', h)).toBe('timing');
  });
  it('main-timing Supports only in your own Main; Chakra cost is enforced', () => {
    let s = toTurn(newGame(), 3);
    const r = give(s, 'p1', 'N-004');
    for (const c of s.players.p1.chakra.slice(0, 4)) c.faceUp = false;
    expect(handSupportBlock(s, 'p1', r)).toBe('noChakra');
    s.players.p1.chakra[0].faceUp = true;
    expect(handSupportBlock(s, 'p1', r)).toBeNull();
    s = act(s, { type: 'END_TURN', player: 'p1' });
    const slot = setSupport(s, 'p1', 'N-004');
    expect(slotSupportBlock(s, 'p1', slot, true)).toBe('timing');
  });
  it('defender counter (Jiraiya) K.O.s the rested attacker and the attack fizzles', () => {
    let s = toTurn(newGame({ p1Leader: 'N-012', p2Leader: 'N-001' }), 3);
    const atk = field(s, 'p1', BLUE_FILLER);
    const slot = setSupport(s, 'p2', 'N-006');
    s = act(s, { type: 'DECLARE_ATTACK', player: 'p1', attackerKind: 'character', attackerUid: atk, targetKind: 'leader', targetUid: null });
    expect(legal(s, 'p2')).toEqual(expect.arrayContaining([{ type: 'ACTIVATE_SUPPORT', player: 'p2', slot, targets: [] }, { type: 'ACTIVATE_SUPPORT', player: 'p2', slot, targets: [atk] }]));
    s = act(s, { type: 'ACTIVATE_SUPPORT', player: 'p2', slot, targets: [atk] });
    expect(s.players.p2.chakra.filter((c) => c.faceUp)).toHaveLength(3);
    expect(s.priority).toBe('p1'); // active player gets priority back
    s = act(s, { type: 'PASS', player: 'p1' });
    expect(s.priority).toBe('p2');
    s = act(s, { type: 'PASS', player: 'p2' });
    expect(chars(s, 'p1')).toHaveLength(0);
    expect(s.players.p2.life).toBe(22);
    expect(s.players.p2.trash.map((t) => t.cardId)).toContain('N-006');
    expect(s.step).toBe('normal'); expect(s.pendingAttack).toBeNull();
  });
  it('response negate (Kakashi from hand) resolves first (LIFO): negates Jiraiya, costs 2 Life, attack lands', () => {
    let s = toTurn(newGame({ p1Leader: 'N-001', p2Leader: 'N-001' }), 3);
    const atk = field(s, 'p1', RED_FILLER);
    const kak = give(s, 'p1', 'N-009');
    const slot = setSupport(s, 'p2', 'N-006');
    s = act(s, { type: 'DECLARE_ATTACK', player: 'p1', attackerKind: 'character', attackerUid: atk, targetKind: 'leader', targetUid: null });
    s = act(s, { type: 'ACTIVATE_SUPPORT', player: 'p2', slot, targets: [atk] });
    s = act(s, { type: 'ACTIVATE_SUPPORT_FROM_HAND', player: 'p1', handUid: kak });
    expect(s.chain.map((l) => l.cardId)).toEqual(['N-006', 'N-009']);
    expect(s.priority).toBe('p2');
    s = act(s, { type: 'PASS', player: 'p2' });
    s = act(s, { type: 'PASS', player: 'p1' });
    expect(s.events.some((e) => e.type === 'negate' && e.targetCardId === 'N-006')).toBe(true);
    expect(chars(s, 'p1')).toHaveLength(1);
    expect(s.players.p1.life).toBe(18);
    expect(s.players.p2.life).toBe(19); // P2 starts at 22; Boruto SAMPLE-2 Damage 3
  });
  it('Shisui negates and locks the controller from Recovery until the end of their next turn', () => {
    let s = toTurn(newGame({ p1Leader: 'N-012', p2Leader: 'N-012' }), 3);
    const mine = field(s, 'p1', BLUE_FILLER); field(s, 'p2', BLUE_FILLER);
    const chidori = give(s, 'p1', 'N-015');
    const slot = setSupport(s, 'p2', 'N-016');
    s = act(s, { type: 'ACTIVATE_SUPPORT_FROM_HAND', player: 'p1', handUid: chidori });
    expect(s.priority).toBe('p2');
    s = act(s, { type: 'ACTIVATE_SUPPORT', player: 'p2', slot });
    s = passAll(s);
    expect(chars(s, 'p1').map((c) => c.uid)).toEqual([mine]);
    expect(chars(s, 'p2')).toHaveLength(1);
    expect(s.players.p1.trash.map((t) => t.cardId)).toContain('N-015');
    expect(s.players.p2.chakraLockedUntilTurn).toBe(5);
    s = toTurn(s, 4);
    expect(recoveryBlock(s, 'p2')).toBe('chakraLocked');
    s = toTurn(s, 6);
    expect(recoveryBlock(s, 'p2')).toBeNull();
  });
  it('with no opposing Supports the chain resolves immediately (Rasengan K.O.s all Characters)', () => {
    let s = newGame();
    field(s, 'p1', RED_FILLER); field(s, 'p2', BLUE_FILLER); field(s, 'p2', BLUE_FILLER);
    const r = give(s, 'p1', 'N-004');
    s = act(s, { type: 'ACTIVATE_SUPPORT_FROM_HAND', player: 'p1', handUid: r });
    expect(s.step).toBe('normal');
    expect(chars(s, 'p1')).toHaveLength(0); expect(chars(s, 'p2')).toHaveLength(0);
    expect(s.players.p1.trash.map((t) => t.cardId)).toContain('N-004');
    expect(s.players.p1.supports.every((x) => x === null)).toBe(true);
    expect(s.events.filter((e) => e.type === 'ko')).toHaveLength(3);
  });
});

describe('combat', () => {
  it('no attacks on global turns 1 and 2', () => {
    let s = newGame();
    const a = field(s, 'p1', RED_FILLER);
    expect(characterAttackBlock(s, 'p1', a)).toBe('tooEarly'); expect(leaderAttackBlock(s, 'p1')).toBe('tooEarly');
    s = act(s, { type: 'END_TURN', player: 'p1' });
    field(s, 'p2', BLUE_FILLER);
    expect(leaderAttackBlock(s, 'p2')).toBe('tooEarly');
    s = toTurn(s, 3);
    expect(characterAttackBlock(s, 'p1', a)).toBeNull();
  });
  it('Leader hits use Damage; only rested Characters can be attacked; Character hits use Power; no blocking', () => {
    let s = toTurn(newGame(), 3);
    const a = field(s, 'p1', RED_FILLER);
    const standing = field(s, 'p2', BLUE_FILLER), rested = field(s, 'p2', BLUE_FILLER, { rested: true });
    illegal(s, { type: 'DECLARE_ATTACK', player: 'p1', attackerKind: 'character', attackerUid: a, targetKind: 'character', targetUid: standing });
    const targets = legal(s, 'p1').filter((x) => x.type === 'DECLARE_ATTACK' && x.attackerUid === a).map((x) => (x as { targetUid: string | null }).targetUid);
    expect(targets).toEqual([null, rested]);
    let t = act(s, { type: 'DECLARE_ATTACK', player: 'p1', attackerKind: 'character', attackerUid: a, targetKind: 'character', targetUid: rested });
    t = passAll(t);
    expect(chars(t, 'p2').map((c) => c.uid)).toEqual([standing]); // 6 power >= 6 health -> K.O.
    expect(t.players.p1.characters.find((c) => c?.uid === a)!.damage).toBe(0); // attacker takes no damage
    expect(t.players.p1.characters.find((c) => c?.uid === a)!.rested).toBe(true);
    let l = act(s, { type: 'DECLARE_ATTACK', player: 'p1', attackerKind: 'leader', attackerUid: 'leader:p1', targetKind: 'character', targetUid: rested });
    l = passAll(l);
    expect(l.players.p2.characters.find((c) => c?.uid === rested)!.damage).toBe(3); // leader power 3, survives
    l = act(l, { type: 'DECLARE_ATTACK', player: 'p1', attackerKind: 'character', attackerUid: a, targetKind: 'leader', targetUid: null });
    l = passAll(l);
    expect(l.players.p2.life).toBe(19); // P2 starts at 22; Damage 3
    illegal(l, { type: 'DECLARE_ATTACK', player: 'p1', attackerKind: 'character', attackerUid: a, targetKind: 'leader', targetUid: null });
  });
  it('summoning sickness unless Rush', () => {
    let s = toTurn(newGame(), 3);
    const h = give(s, 'p1', RED_FILLER);
    s = passAll(act(s, { type: 'SUMMON', player: 'p1', handUid: h }));
    expect(characterAttackBlock(s, 'p1', h)).toBe('summoningSickness');
  });
});

describe('win conditions', () => {
  it('Leader at 0 Life loses', () => {
    let s = toTurn(newGame(), 3);
    s.players.p2.life = 1;
    s = passAll(act(s, { type: 'DECLARE_ATTACK', player: 'p1', attackerKind: 'leader', attackerUid: 'leader:p1', targetKind: 'leader', targetUid: null }));
    expect(s.winner).toBe('p1'); expect(s.winReason).toBe('life');
    expect(getLegalActions(s, 'p1')).toEqual([]);
    expect(s.events.at(-1)?.type).toBe('win');
  });
  it('failing to draw loses (deck-out)', () => {
    let s = newGame();
    s.players.p2.deck = s.players.p2.deck.slice(0, 1);
    s = act(s, { type: 'END_TURN', player: 'p1' });
    expect(s.winner).toBe('p1'); expect(s.winReason).toBe('deck_out');
  });
  it('an empty deck at a state check also loses (simulator checkDeaths) — flagged in SPEC', () => {
    let s = newGame();
    s.players.p2.deck = s.players.p2.deck.slice(0, 2);
    s = act(s, { type: 'END_TURN', player: 'p1' });
    expect(s.players.p2.deck).toHaveLength(0);
    expect(s.winner).toBe('p1');
  });
  it("Kakashi's Life cost can lose you the game", () => {
    let s = toTurn(newGame({ p1Leader: 'N-001', p2Leader: 'N-001' }), 3);
    const atk = field(s, 'p1', RED_FILLER);
    const kak = give(s, 'p1', 'N-009');
    const slot = setSupport(s, 'p2', 'N-006');
    s.players.p1.life = 2;
    s = act(s, { type: 'DECLARE_ATTACK', player: 'p1', attackerKind: 'character', attackerUid: atk, targetKind: 'leader', targetUid: null });
    s = act(s, { type: 'ACTIVATE_SUPPORT', player: 'p2', slot, targets: [atk] });
    s = act(s, { type: 'ACTIVATE_SUPPORT_FROM_HAND', player: 'p1', handUid: kak });
    s = passAll(s);
    expect(s.winner).toBe('p2'); expect(s.winReason).toBe('self_damage');
  });
});

describe('Recovery', () => {
  it('from global turn 2; rests the Leader and flips all Chakra face-up', () => {
    let s = newGame();
    expect(recoveryBlock(s, 'p1')).toBe('tooEarly');
    s = toTurn(s, 3);
    s.players.p1.chakra.forEach((c) => (c.faceUp = false));
    s = act(s, { type: 'RECOVERY', player: 'p1' });
    expect(s.players.p1.chakra.every((c) => c.faceUp)).toBe(true);
    expect(s.players.p1.leaderRested).toBe(true);
    expect(recoveryBlock(s, 'p1')).toBe('rested');
    expect(leaderAttackBlock(s, 'p1')).toBe('rested');
  });
});

describe('determinism', () => {
  const o = { seed: 1234, decks: { p1: deck('mountMyoboku'), p2: deck('uchihaIllusion') } };
  it('PRNG and shuffle are stable', () => {
    expect(random(1)).toEqual(random(1));
    expect(random(1).value).toBeGreaterThanOrEqual(0); expect(random(1).value).toBeLessThan(1);
    expect(shuffle([1, 2, 3, 4, 5, 6], 99)).toEqual(shuffle([1, 2, 3, 4, 5, 6], 99));
    expect(shuffle([1, 2, 3, 4, 5, 6], 99).items.slice().sort()).toEqual([1, 2, 3, 4, 5, 6]);
  });
  it('same seed => identical game; different seed => different hands', () => {
    expect(JSON.stringify(createGame(o))).toBe(JSON.stringify(createGame(o)));
    expect(createGame(o).players.p1.hand).not.toEqual(createGame({ ...o, seed: 999 }).players.p1.hand);
  });
  it('replaying an action list reproduces the exact final state', () => {
    let s = createGame(o);
    const actions = [] as Parameters<typeof applyAction>[1][];
    for (let i = 0; i < 60 && !s.winner; i += 1) {
      const p = s.pendingChoice?.player ?? s.awaitingMulligan ?? (s.step === 'counter' ? s.priority! : s.activePlayer);
      const opts = getLegalActions(s, p);
      const a = opts[(i * 7) % opts.length];
      actions.push(a); s = applyAction(s, a);
    }
    const r = replay(o, actions);
    expect({ ...r, events: [] }).toEqual({ ...s, events: [] });
  });
  it('applyAction never mutates its input', () => {
    const s = newGame();
    const before = JSON.stringify(s);
    const h = give(s, 'p1', RED_FILLER);
    const snap = JSON.stringify(s);
    applyAction(s, { type: 'SUMMON', player: 'p1', handUid: h });
    expect(JSON.stringify(s)).toBe(snap);
    expect(before).not.toBe(snap);
  });
});
