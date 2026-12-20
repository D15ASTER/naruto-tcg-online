import { describe, expect, it } from 'vitest';
import { characterPower, characterAttackBlock, characterAbilityBlock, exPaymentOptions, leaderEffectBlock, slotSupportBlock, leaderAttackBlock } from '../engine';
import { CARD_EFFECTS } from '../effects';
import { CARDS } from '../../data/cards';
import { act, chars, charByCard, field, give, illegal, legal, newGame, passAll, setSupport, topDeck, toTurn, trash, RED_FILLER, BLUE_FILLER } from './helpers';

const atkLeader = (p: 'p1' | 'p2') => ({ type: 'DECLARE_ATTACK' as const, player: p, attackerKind: 'leader' as const, attackerUid: 'leader:' + p, targetKind: 'leader' as const, targetUid: null });
const atkWith = (p: 'p1' | 'p2', uid: string) => ({ type: 'DECLARE_ATTACK' as const, player: p, attackerKind: 'character' as const, attackerUid: uid, targetKind: 'leader' as const, targetUid: null });

describe('effect registry coverage', () => {
  it('every playable card with printed effect text has a registry entry; SAMPLE cards are vanilla', () => {
    for (const c of CARDS) {
      if (c.category === 'resource') continue;
      const printed = !!c.support || c.skills.some((s) => s.labels.length > 0 && !(s.labels.length === 1 && s.labels[0] === 'Recovery' && c.type !== 'leader'));
      if (c.category === 'sample') { expect(CARD_EFFECTS[c.id], c.id).toBeUndefined(); expect(printed, c.id).toBe(false); continue; }
      if (printed) expect(CARD_EFFECTS[c.id], c.id).toBeDefined();
    }
    for (const id of Object.keys(CARD_EFFECTS)) expect(CARDS.some((c) => c.id === id), id).toBe(true);
  });
  it('Support registry entries exist exactly for cards with a printed Support line', () => {
    for (const c of CARDS) expect(!!CARD_EFFECTS[c.id]?.support, c.id).toBe(!!c.support);
  });
});

describe('Leaders', () => {
  it('N-001 Naruto: flip 1 Chakra, +3 power to a Character; repeatable; cancel still spends the Chakra', () => {
    let s = newGame();
    expect(leaderEffectBlock(s, 'p1')).toBe('noTarget');
    const a = field(s, 'p1', RED_FILLER); field(s, 'p2', BLUE_FILLER);
    s = act(s, { type: 'LEADER_EFFECT', player: 'p1' });
    expect(s.pendingChoice?.effect).toBe('leaderBoost'); expect(s.pendingChoice?.cancellable).toBe(true);
    s = act(s, { type: 'RESOLVE_CHOICE', player: 'p1', key: a });
    expect(characterPower(charByCard(s, 'p1', RED_FILLER)!, s.turn)).toBe(9);
    expect(s.players.p1.chakra.filter((c) => c.faceUp)).toHaveLength(4);
    s = act(s, { type: 'LEADER_EFFECT', player: 'p1' });
    s = act(s, { type: 'RESOLVE_CHOICE', player: 'p1', key: null });
    expect(s.players.p1.chakra.filter((c) => c.faceUp)).toHaveLength(3);
    s.players.p1.chakra.forEach((c) => (c.faceUp = false));
    expect(leaderEffectBlock(s, 'p1')).toBe('noChakra');
  });
  it('N-012 Sasuke: draw 1, put 1 from hand on top of deck, once per turn', () => {
    let s = newGame({ p1Leader: 'N-012' });
    const hand = s.players.p1.hand.length;
    s = act(s, { type: 'LEADER_EFFECT', player: 'p1' });
    expect(s.players.p1.hand).toHaveLength(hand + 1);
    const pick = s.players.p1.hand[0].uid;
    s = act(s, { type: 'RESOLVE_CHOICE', player: 'p1', key: pick });
    expect(s.players.p1.deck[0].uid).toBe(pick); expect(s.players.p1.hand).toHaveLength(hand);
    expect(leaderEffectBlock(s, 'p1')).toBe('alreadyUsed');
  });
});

describe('Character abilities', () => {
  it('N-011 Ino: needs Shikamaru + Choji; Team 10 gets Rush, +5 power, +1 damage; once per turn', () => {
    let s = toTurn(newGame(), 3);
    const ino = field(s, 'p1', 'N-011'); field(s, 'p1', 'N-008');
    expect(characterAbilityBlock(s, 'p1', ino)).toBe('conditionUnmet');
    const h = give(s, 'p1', 'N-002');
    s = passAll(act(s, { type: 'SUMMON', player: 'p1', handUid: h }));
    expect(characterAttackBlock(s, 'p1', h)).toBe('summoningSickness');
    const bor = field(s, 'p1', RED_FILLER);
    s = act(s, { type: 'ACTIVATE_CHARACTER', player: 'p1', uid: ino });
    expect(characterPower(charByCard(s, 'p1', 'N-002')!, s.turn)).toBe(12);
    expect(charByCard(s, 'p1', 'N-008')!.damageBonus).toBe(1);
    expect(s.players.p1.characters.find((c) => c?.uid === bor)!.powerBonus).toBe(0);
    expect(characterAttackBlock(s, 'p1', h)).toBeNull(); // granted Rush
    expect(characterAbilityBlock(s, 'p1', ino)).toBe('alreadyUsed');
    s = passAll(act(s, atkWith('p1', h)));
    expect(s.players.p2.life).toBe(20); // P2 starts at 22; Choji damage 1 + 1
  });
  it('N-007 Minato gains Rush at 10+ power', () => {
    let s = toTurn(newGame(), 3);
    const h = give(s, 'p1', 'N-007');
    s = passAll(act(s, { type: 'SUMMON', player: 'p1', handUid: h }));
    expect(characterAttackBlock(s, 'p1', h)).toBe('summoningSickness');
    s = act(act(s, { type: 'LEADER_EFFECT', player: 'p1' }), { type: 'RESOLVE_CHOICE', player: 'p1', key: h });
    expect(characterAttackBlock(s, 'p1', h)).toBeNull();
  });
});

describe('On Summon / When Attacking', () => {
  it('N-013 Itachi: reveal top; Uchiha Clan => chosen Leader cannot attack next turn', () => {
    let s = toTurn(newGame({ p1Leader: 'N-012', p2Leader: 'N-012' }), 3);
    topDeck(s, 'p1', 'N-015');
    const it_ = give(s, 'p1', 'N-013');
    s = act(s, { type: 'SUMMON', player: 'p1', handUid: it_ });
    expect(s.pendingChoice?.effect).toBe('freezeTarget');
    expect(s.step).toBe('normal'); // summon window owed until the choice resolves
    s = act(s, { type: 'RESOLVE_CHOICE', player: 'p1', key: 'leader:p2' });
    expect(s.step).toBe('counter'); expect(s.priority).toBe('p2');
    s = toTurn(passAll(s), 4);
    expect(leaderAttackBlock(s, 'p2')).toBe('frozen');
  });
  it('N-013 Itachi: non-Uchiha reveal => no effect', () => {
    let s = toTurn(newGame({ p1Leader: 'N-012', p2Leader: 'N-012' }), 3);
    const it_ = give(s, 'p1', 'N-013');
    s = act(act(s, { type: 'SUMMON', player: 'p1', handUid: it_ }), { type: 'RESOLVE_CHOICE', player: 'p1', key: 'leader:p2' });
    expect(s.players.p2.leaderCannotAttackUntilTurn).toBe(0);
  });
  it('N-005 Gamabunta revives a non-EX Naruto/Jiraiya/Minato from trash', () => {
    let s = toTurn(newGame(), 3);
    trash(s, 'p1', 'N-007'); trash(s, 'p1', 'N-003'); trash(s, 'p1', 'N-008');
    const pay = field(s, 'p1', RED_FILLER, { powerBonus: 4 });
    const g = give(s, 'p1', 'N-005');
    expect(exPaymentOptions(s, 'p1', 'N-005')).toEqual([[pay]]);
    s = act(s, { type: 'SUMMON_EX', player: 'p1', handUid: g, payment: [pay] });
    expect(chars(s, 'p1').map((c) => c.cardId).sort()).toEqual(['N-005', 'N-007']); // single legal option auto-resolves
  });
  it('N-014 Sasuke EX: Rush + K.O. 1 Character on summon', () => {
    let s = toTurn(newGame({ p1Leader: 'N-012' }), 3);
    const a = field(s, 'p1', BLUE_FILLER), b = field(s, 'p1', 'N-021');
    const foe = field(s, 'p2', BLUE_FILLER);
    const ex = give(s, 'p1', 'N-014');
    s = act(s, { type: 'SUMMON_EX', player: 'p1', handUid: ex, payment: [a, b] });
    expect(s.pendingChoice?.effect).toBe('koTarget');
    s = act(s, { type: 'RESOLVE_CHOICE', player: 'p1', key: foe });
    expect(chars(s, 'p2')).toHaveLength(0);
    s = passAll(s);
    expect(characterAttackBlock(s, 'p1', ex)).toBeNull();
  });
  it('N-022 Manda: reveal top; non-EX Character is summoned (and its On Summon triggers)', () => {
    let s = toTurn(newGame({ p1Leader: 'N-012' }), 3);
    const pay = field(s, 'p1', BLUE_FILLER);
    topDeck(s, 'p1', 'N-013');
    const m = give(s, 'p1', 'N-022');
    s = act(s, { type: 'SUMMON_EX', player: 'p1', handUid: m, payment: [pay] });
    expect(chars(s, 'p1').map((c) => c.cardId).sort()).toEqual(['N-013', 'N-022']);
    expect(s.pendingChoice?.effect).toBe('freezeTarget');
  });
  it('N-022 Manda: EX on top is not summoned and stays on top', () => {
    let s = toTurn(newGame({ p1Leader: 'N-012' }), 3);
    const pay = field(s, 'p1', BLUE_FILLER);
    const top = topDeck(s, 'p1', 'N-014');
    s = act(s, { type: 'SUMMON_EX', player: 'p1', handUid: give(s, 'p1', 'N-022'), payment: [pay] });
    expect(chars(s, 'p1').map((c) => c.cardId)).toEqual(['N-022']);
    expect(s.players.p1.deck[0].uid).toBe(top);
  });
  it('N-003 Naruto EX: Rush; summon up to 1 Naruto from deck or trash with effects negated', () => {
    let s = toTurn(newGame(), 3);
    const a = field(s, 'p1', RED_FILLER), b = field(s, 'p1', RED_FILLER, { powerBonus: 4 });
    const inDeck = topDeck(s, 'p1', 'N-004'); trash(s, 'p1', 'SAMPLE-4');
    const ex = give(s, 'p1', 'N-003');
    s = act(s, { type: 'SUMMON_EX', player: 'p1', handUid: ex, payment: [a, b] });
    expect(s.pendingChoice?.effect).toBe('searchSummon'); expect(s.pendingChoice?.options).toHaveLength(2);
    s = act(s, { type: 'RESOLVE_CHOICE', player: 'p1', key: inDeck });
    const n = s.players.p1.characters.find((c) => c?.uid === inDeck)!;
    expect(n.effectsNegated).toBe(true);
    expect(characterAttackBlock(passAll(s), 'p1', ex)).toBeNull();
  });
  it('N-019 Jugo: when attacking, reveal top; Sasuke / The Taka non-EX is summoned', () => {
    let s = toTurn(newGame({ p1Leader: 'N-012' }), 3);
    const j = field(s, 'p1', 'N-019');
    topDeck(s, 'p1', 'N-015');
    s = act(s, atkWith('p1', j));
    expect(chars(s, 'p1').map((c) => c.cardId).sort()).toEqual(['N-015', 'N-019']);
    let t = toTurn(passAll(s), 5);
    const j2 = charByCard(t, 'p1', 'N-019')!.uid;
    topDeck(t, 'p1', BLUE_FILLER);
    t = act(t, atkWith('p1', j2));
    expect(chars(t, 'p1')).toHaveLength(2);
  });
});

describe('Support effects', () => {
  it('N-008 Shikamaru: interrupt the attack and summon itself', () => {
    let s = toTurn(newGame({ p2Leader: 'N-001' }), 3);
    const a = field(s, 'p1', RED_FILLER);
    const slot = setSupport(s, 'p2', 'N-008');
    s = passAll(act(act(s, atkWith('p1', a)), { type: 'ACTIVATE_SUPPORT', player: 'p2', slot }));
    expect(s.players.p2.life).toBe(22);
    expect(charByCard(s, 'p2', 'N-008')).toBeDefined();
    expect(s.players.p2.trash).toHaveLength(0);
    expect(s.players.p1.characters.find((c) => c?.uid === a)!.rested).toBe(true); // attack is spent
    expect(s.events.some((e) => e.type === 'attack_interrupted')).toBe(true);
  });
  it('N-010 Karin: gain 2 Life and summon itself (attack still lands)', () => {
    let s = toTurn(newGame({ p1Leader: 'N-012', p2Leader: 'N-012' }), 3);
    const slot = setSupport(s, 'p2', 'N-010');
    s = passAll(act(act(s, atkLeader('p1')), { type: 'ACTIVATE_SUPPORT', player: 'p2', slot }));
    expect(s.players.p2.life).toBe(23); // 22 + 2 heal - 1 leader damage
    expect(charByCard(s, 'p2', 'N-010')).toBeDefined();
  });
  it('N-002 Choji (Quick): double printed power + bonuses, then summon itself', () => {
    let s = toTurn(newGame(), 3);
    const a = field(s, 'p1', RED_FILLER, { powerBonus: 3 });
    const c = give(s, 'p1', 'N-002');
    s = act(s, { type: 'ACTIVATE_SUPPORT_FROM_HAND', player: 'p1', handUid: c, targets: [a] });
    expect(characterPower(s.players.p1.characters.find((x) => x?.uid === a)!, s.turn)).toBe(15);
    expect(charByCard(s, 'p1', 'N-002')).toBeDefined();
    s = toTurn(s, 4);
    expect(characterPower(s.players.p1.characters.find((x) => x?.uid === a)!, s.turn)).toBe(6);
  });
  it('N-002 Choji (Quick) can answer an opponent summon window from a set slot', () => {
    let s = newGame();
    field(s, 'p2', RED_FILLER);
    const slot = setSupport(s, 'p2', 'N-002');
    s = act(s, { type: 'SUMMON', player: 'p1', handUid: give(s, 'p1', RED_FILLER) });
    expect(legal(s, 'p2').some((x) => x.type === 'ACTIVATE_SUPPORT' && x.slot === slot)).toBe(true);
  });
  it('N-021 Suigetsu: chosen Character is unaffected by opponent Support effects this turn', () => {
    let s = toTurn(newGame({ p1Leader: 'N-012', p2Leader: 'N-001' }), 4);
    const keep = field(s, 'p1', BLUE_FILLER); field(s, 'p2', RED_FILLER);
    const slot = setSupport(s, 'p1', 'N-021');
    const r = give(s, 'p2', 'N-004');
    s = act(s, { type: 'ACTIVATE_SUPPORT_FROM_HAND', player: 'p2', handUid: r });
    expect(s.priority).toBe('p1');
    s = act(s, { type: 'ACTIVATE_SUPPORT', player: 'p1', slot, targets: [keep] });
    s = passAll(s);
    expect(chars(s, 'p1').map((c) => c.uid)).toEqual([keep]); // Suigetsu itself was K.O.'d by Rasengan
    expect(chars(s, 'p2')).toHaveLength(0);
  });
  it('N-018 Hinata: only non-EX Characters can be chosen', () => {
    let s = toTurn(newGame({ p1Leader: 'N-012', p2Leader: 'N-001' }), 3);
    const ex = field(s, 'p1', 'N-014');
    const slot = setSupport(s, 'p2', 'N-018');
    s = act(s, atkWith('p1', ex));
    expect(slotSupportBlock(s, 'p2', slot)).toBe('noTarget');
    const v = field(s, 'p2', RED_FILLER);
    const opts = legal(s, 'p2').filter((x) => x.type === 'ACTIVATE_SUPPORT');
    expect(opts).toEqual([{ type: 'ACTIVATE_SUPPORT', player: 'p2', slot, targets: [v] }]);
  });
  it('N-020 Sakura: return the chosen Character to its owner hand (attack fizzles)', () => {
    let s = toTurn(newGame({ p1Leader: 'N-001', p2Leader: 'N-012' }), 3);
    const a = field(s, 'p1', RED_FILLER);
    const slot = setSupport(s, 'p2', 'N-020');
    s = passAll(act(act(s, atkWith('p1', a)), { type: 'ACTIVATE_SUPPORT', player: 'p2', slot, targets: [a] }));
    expect(chars(s, 'p1')).toHaveLength(0);
    expect(s.players.p1.hand.some((h) => h.uid === a)).toBe(true);
    expect(s.players.p2.life).toBe(22);
  });
  it('N-017 Orochimaru: K.O. up to 2 rested Characters; standing ones are not legal targets', () => {
    let s = toTurn(newGame({ p1Leader: 'N-001', p2Leader: 'N-012' }), 3);
    const a = field(s, 'p1', RED_FILLER), b = field(s, 'p1', RED_FILLER, { rested: true }); field(s, 'p1', RED_FILLER);
    const slot = setSupport(s, 'p2', 'N-017');
    s = act(s, atkWith('p1', a));
    const sets = legal(s, 'p2').filter((x) => x.type === 'ACTIVATE_SUPPORT').map((x) => (x as { targets: string[] }).targets);
    expect(sets).toHaveLength(4); // [], [a], [b], [a,b]
    s = passAll(act(s, { type: 'ACTIVATE_SUPPORT', player: 'p2', slot, targets: [a, b] }));
    expect(chars(s, 'p1')).toHaveLength(1);
  });
  it('a set Support cannot be activated twice; illegal targets are rejected', () => {
    let s = toTurn(newGame({ p1Leader: 'N-001', p2Leader: 'N-012' }), 3);
    const a = field(s, 'p1', RED_FILLER);
    const standing = field(s, 'p1', RED_FILLER);
    const slot = setSupport(s, 'p2', 'N-017');
    s = act(s, atkWith('p1', a));
    illegal(s, { type: 'ACTIVATE_SUPPORT', player: 'p2', slot, targets: [standing] });
    s = act(s, { type: 'ACTIVATE_SUPPORT', player: 'p2', slot, targets: [a] });
    expect(slotSupportBlock(s, 'p2', slot, true)).toBe('alreadyUsed');
  });
});
