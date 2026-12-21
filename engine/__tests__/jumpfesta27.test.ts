import { describe, expect, it } from 'vitest';
import { getCardForRuleset } from '../../data/cards';
import {
  characterAbilityBlock, characterAttackBlock, characterDamage, characterHealth, characterPower,
  exPaymentOptions, leaderAttackBlock,
} from '../engine';
import { chooseAction } from '../ai';
import { act, charByCard, chars, field, give, illegal, newGame, passAll, setSupport, topDeck, toTurn, trash } from './helpers';

describe('Jump Festa 2027 ruleset vs GenCon 2026', () => {
  it('defaults to gencon26 and preserves original card stats & traits', () => {
    const gc = newGame();
    expect(gc.ruleset).toBe('gencon26');
    expect(getCardForRuleset('N-003', 'gencon26')?.stats.damage).toBe(3);
    expect(getCardForRuleset('N-014', 'gencon26')?.stats.damage).toBe(3);
    expect(getCardForRuleset('N-005', 'gencon26')?.stats.damage).toBe(2);
    expect(getCardForRuleset('N-005', 'gencon26')?.traits).toEqual(['Water', 'Toad', 'Mount Myoboku']);
    expect(getCardForRuleset('N-022', 'gencon26')?.stats.damage).toBe(2);
    expect(getCardForRuleset('N-011', 'gencon26')?.stats).toEqual({ damage: 2, power: 5, health: 8, life: null });
    expect(getCardForRuleset('N-019', 'gencon26')?.stats).toEqual({ damage: 2, power: 9, health: 7, life: null });
    expect(getCardForRuleset('N-007', 'gencon26')?.traits).toEqual(['Wind', 'Lightning', 'The Five Kage', 'Hidden Leaf Village']);
    expect(getCardForRuleset('N-018', 'gencon26')?.traits).toEqual(['Hyuga Clan', 'Hidden Leaf Village', 'Team 8']);
  });

  it('applies Jump Festa 27 stat and trait updates (including Minato N-007 & Hinata N-018)', () => {
    const jf = newGame({ ruleset: 'jumpfesta27' });
    expect(jf.ruleset).toBe('jumpfesta27');
    expect(getCardForRuleset('N-003', 'jumpfesta27')?.stats).toEqual({ damage: 4, power: 11, health: 10, life: null });
    expect(getCardForRuleset('N-014', 'jumpfesta27')?.stats).toEqual({ damage: 4, power: 10, health: 11, life: null });
    expect(getCardForRuleset('N-005', 'jumpfesta27')?.stats).toEqual({ damage: 3, power: 10, health: 8, life: null });
    expect(getCardForRuleset('N-005', 'jumpfesta27')?.traits).toEqual(['Water', 'Hidden Leaf Village', 'Toad']);
    expect(getCardForRuleset('N-022', 'jumpfesta27')?.stats).toEqual({ damage: 3, power: 8, health: 10, life: null });
    expect(getCardForRuleset('N-011', 'jumpfesta27')?.stats).toEqual({ damage: 3, power: 7, health: 7, life: null });
    expect(getCardForRuleset('N-011', 'jumpfesta27')?.skills).toEqual([]);
    expect(getCardForRuleset('N-019', 'jumpfesta27')?.stats).toEqual({ damage: 3, power: 7, health: 7, life: null });
    expect(getCardForRuleset('N-019', 'jumpfesta27')?.skills).toEqual([]);
    expect(getCardForRuleset('N-020', 'jumpfesta27')?.stats).toEqual({ damage: 1, power: 6, health: 4, life: null });
    expect(getCardForRuleset('N-007', 'jumpfesta27')?.traits).toEqual(['Special', 'The Five Kage', 'Hidden Leaf Village']);
    expect(getCardForRuleset('N-018', 'jumpfesta27')?.traits).toEqual(['Taijutsu', 'Hidden Leaf Village', 'Team 8']);
  });

  it('N-003 Naruto Uzumaki EX (JF27): requires 2x 10+ power, deals 4 DMG, summons only N-003 from deck/trash negated', () => {
    let s = toTurn(newGame({ ruleset: 'jumpfesta27' }), 3);
    const low = field(s, 'p1', 'N-004'); // power 5
    const hi1 = field(s, 'p1', 'N-005'); // power 10
    const hi2 = field(s, 'p1', 'N-007', { powerBonus: 2 }); // power 10
    const exHand = give(s, 'p1', 'N-003');

    // Low + Hi1 is NOT valid in JF27 (needs 2x 10+ power)
    const opts = exPaymentOptions(s, 'p1', 'N-003');
    expect(opts).toEqual([[hi1, hi2]]);
    illegal(s, { type: 'SUMMON_EX', player: 'p1', handUid: exHand, payment: [low, hi1] });

    // Put both N-004 (Naruto non-EX) and N-003 (Naruto EX) in deck/trash: ONLY N-003 should be eligible!
    const nonExDeck = topDeck(s, 'p1', 'N-004');
    const exTrash = trash(s, 'p1', 'N-003');

    s = act(s, { type: 'SUMMON_EX', player: 'p1', handUid: exHand, payment: [hi1, hi2] });
    expect(s.pendingChoice?.effect).toBe('searchSummon');
    expect(s.pendingChoice?.options.map((o) => o.key)).toEqual([exTrash]);
    expect(s.pendingChoice?.options.some((o) => o.key === nonExDeck)).toBe(false);

    s = act(s, { type: 'RESOLVE_CHOICE', player: 'p1', key: exTrash });
    s = passAll(s);

    const narutos = chars(s, 'p1').filter((c) => c.cardId === 'N-003');
    expect(narutos.length).toBe(2);
    const summonedCopy = narutos.find((c) => c.uid === exTrash)!;
    expect(summonedCopy.effectsNegated).toBe(true);
    expect(characterDamage(narutos[0], 'jumpfesta27')).toBe(4);

    // Original N-003 has Rush and deals 4 damage to Leader
    const original = narutos.find((c) => c.uid === exHand)!;
    const p2LifeBefore = s.players.p2.life;
    s = act(s, { type: 'DECLARE_ATTACK', player: 'p1', attackerKind: 'character', attackerUid: original.uid, targetKind: 'leader', targetUid: null });
    s = passAll(s);
    expect(s.players.p2.life).toBe(p2LifeBefore - 4);
  });

  it('N-014 Sasuke Uchiha EX (JF27): any 2 Characters payment, deals 4 DMG, freezes chosen Leader or Character for opp next turn', () => {
    let s = toTurn(newGame({ ruleset: 'jumpfesta27', p1Leader: 'N-012', p2Leader: 'N-001' }), 3);
    // Neither Sakura (N-020) nor Shisui (N-016) has The Taka trait — valid in JF27!
    const c1 = field(s, 'p1', 'N-020');
    const c2 = field(s, 'p1', 'N-016');
    const oppChar = field(s, 'p2', 'N-004');
    const exHand = give(s, 'p1', 'N-014');

    expect(exPaymentOptions(s, 'p1', 'N-014')).toEqual([[c1, c2]]);
    s = act(s, { type: 'SUMMON_EX', player: 'p1', handUid: exHand, payment: [c1, c2] });
    expect(s.pendingChoice?.effect).toBe('freezeTarget');

    // Freeze opponent's Leader (unconditional — no top-deck trait reveal required!)
    s = act(s, { type: 'RESOLVE_CHOICE', player: 'p1', key: 'leader:p2' });
    s = passAll(s);
    expect(s.players.p2.leaderCannotAttackUntilTurn).toBe(4);

    // Sasuke EX has Rush and deals 4 damage to Leader
    const p2LifeBefore = s.players.p2.life;
    s = act(s, { type: 'DECLARE_ATTACK', player: 'p1', attackerKind: 'character', attackerUid: exHand, targetKind: 'leader', targetUid: null });
    s = passAll(s);
    expect(s.players.p2.life).toBe(p2LifeBefore - 4);

    // Opponent's next turn (turn 4): Leader is frozen, character is not
    s = act(s, { type: 'END_TURN', player: 'p1' });
    expect(s.turn).toBe(4);
    expect(leaderAttackBlock(s, 'p2')).toBe('frozen');
    expect(characterAttackBlock(s, 'p2', oppChar)).toBeNull();

    // Test freezing an opponent's Character as well
    let s2 = toTurn(newGame({ ruleset: 'jumpfesta27', p1Leader: 'N-012', p2Leader: 'N-001' }), 3);
    const a1 = field(s2, 'p1', 'N-020');
    const a2 = field(s2, 'p1', 'N-016');
    const targetChar = field(s2, 'p2', 'N-004');
    const ex2 = give(s2, 'p1', 'N-014');
    s2 = act(s2, { type: 'SUMMON_EX', player: 'p1', handUid: ex2, payment: [a1, a2] });
    s2 = act(s2, { type: 'RESOLVE_CHOICE', player: 'p1', key: targetChar });
    s2 = passAll(s2);
    s2 = act(s2, { type: 'END_TURN', player: 'p1' });
    expect(characterAttackBlock(s2, 'p2', targetChar)).toBe('frozen');
  });

  it('N-005 Gamabunta EX (JF27): 3 DMG, summons up to 1 [Jiraiya] from deck or trash (not Naruto/Minato)', () => {
    let s = toTurn(newGame({ ruleset: 'jumpfesta27' }), 3);
    const pay = field(s, 'p1', 'N-007', { powerBonus: 2 }); // power 10
    const jiraiyaDeck = topDeck(s, 'p1', 'N-006');
    const narutoTrash = trash(s, 'p1', 'N-004');
    const minatoTrash = trash(s, 'p1', 'N-007');
    const gamaHand = give(s, 'p1', 'N-005');

    s = act(s, { type: 'SUMMON_EX', player: 'p1', handUid: gamaHand, payment: [pay] });
    expect(s.pendingChoice?.effect).toBe('searchSummon');
    expect(s.pendingChoice?.cancellable).toBe(true);
    expect(s.pendingChoice?.options.map((o) => o.key)).toEqual([jiraiyaDeck]);
    expect(s.pendingChoice?.options.some((o) => o.key === narutoTrash || o.key === minatoTrash)).toBe(false);

    s = act(s, { type: 'RESOLVE_CHOICE', player: 'p1', key: jiraiyaDeck });
    s = passAll(s);
    const jiraiya = charByCard(s, 'p1', 'N-006')!;
    expect(jiraiya).toBeDefined();
    expect(jiraiya.effectsNegated).toBe(false);
    const gama = charByCard(s, 'p1', 'N-005')!;
    expect(characterDamage(gama, 'jumpfesta27')).toBe(3);
  });

  it('N-022 Manda EX (JF27) deals 3 DMG and N-020 Sakura Haruno deals 1 DMG', () => {
    let s = toTurn(newGame({ ruleset: 'jumpfesta27', p1Leader: 'N-012' }), 3);
    const manda = field(s, 'p1', 'N-022');
    const sakura = field(s, 'p1', 'N-020');
    const life0 = s.players.p2.life;
    s = act(s, { type: 'DECLARE_ATTACK', player: 'p1', attackerKind: 'character', attackerUid: manda, targetKind: 'leader', targetUid: null });
    s = passAll(s);
    expect(s.players.p2.life).toBe(life0 - 3);

    s = act(s, { type: 'DECLARE_ATTACK', player: 'p1', attackerKind: 'character', attackerUid: sakura, targetKind: 'leader', targetUid: null });
    s = passAll(s);
    expect(s.players.p2.life).toBe(life0 - 4);
  });

  it('N-009 Kakashi & N-016 Shisui (JF27): negate top Support and reduce own life by 1 (no chakra lock on Shisui)', () => {
    // Kakashi (-1 life instead of -2)
    let s = toTurn(newGame({ ruleset: 'jumpfesta27' }), 3);
    const p1Slot = setSupport(s, 'p1', 'N-004');
    const p2Slot = setSupport(s, 'p2', 'N-009');
    const p2Life0 = s.players.p2.life;
    s = act(s, { type: 'ACTIVATE_SUPPORT', player: 'p1', slot: p1Slot });
    s = act(s, { type: 'ACTIVATE_SUPPORT', player: 'p2', slot: p2Slot });
    s = passAll(s);
    expect(s.players.p2.life).toBe(p2Life0 - 1);

    // Shisui (-1 life, NO chakra lock)
    let s2 = toTurn(newGame({ ruleset: 'jumpfesta27' }), 3);
    const aSlot = setSupport(s2, 'p1', 'N-004');
    const shisuiSlot = setSupport(s2, 'p2', 'N-016');
    const life0 = s2.players.p2.life;
    s2 = act(s2, { type: 'ACTIVATE_SUPPORT', player: 'p1', slot: aSlot });
    s2 = act(s2, { type: 'ACTIVATE_SUPPORT', player: 'p2', slot: shisuiSlot });
    s2 = passAll(s2);
    expect(s2.players.p2.life).toBe(life0 - 1);
    expect(s2.players.p2.chakraLockedUntilTurn).toBe(0);
  });

  it('N-011 Ino Yamanaka (JF27) & N-019 Jugo (JF27) are vanilla with updated stats', () => {
    let s = toTurn(newGame({ ruleset: 'jumpfesta27' }), 3);
    const ino = field(s, 'p1', 'N-011');
    field(s, 'p1', 'N-008'); // Shikamaru
    field(s, 'p1', 'N-002'); // Choji
    expect(characterAbilityBlock(s, 'p1', ino)).toBe('conditionUnmet');
    const inoCh = charByCard(s, 'p1', 'N-011')!;
    expect(characterPower(inoCh, s.turn, 'jumpfesta27')).toBe(7);
    expect(characterHealth(inoCh, 'jumpfesta27')).toBe(7);
    expect(characterDamage(inoCh, 'jumpfesta27')).toBe(3);

    let s2 = toTurn(newGame({ ruleset: 'jumpfesta27', p1Leader: 'N-012' }), 3);
    const jugo = field(s2, 'p1', 'N-019');
    topDeck(s2, 'p1', 'N-015'); // Sasuke Uchiha on top of deck
    const jugoCh = charByCard(s2, 'p1', 'N-019')!;
    expect(characterPower(jugoCh, s2.turn, 'jumpfesta27')).toBe(7);
    expect(characterHealth(jugoCh, 'jumpfesta27')).toBe(7);
    expect(characterDamage(jugoCh, 'jumpfesta27')).toBe(3);
    const deckBefore = s2.players.p1.deck.length;
    s2 = act(s2, { type: 'DECLARE_ATTACK', player: 'p1', attackerKind: 'character', attackerUid: jugo, targetKind: 'leader', targetUid: null });
    s2 = passAll(s2);
    // Vanilla: does NOT trigger revealSummon when attacking
    expect(s2.players.p1.deck.length).toBe(deckBefore);
    expect(chars(s2, 'p1').length).toBe(1);
  });

  it('N-021 Suigetsu Hozuki (JF27): Quick summon self + scry top of deck (top or bottom) and AI handles it cleanly', () => {
    let s = toTurn(newGame({ ruleset: 'jumpfesta27', p1Leader: 'N-012' }), 3);
    const slot = setSupport(s, 'p1', 'N-021');
    const topCard = topDeck(s, 'p1', 'N-014');
    // Activate with NO targets required
    s = act(s, { type: 'ACTIVATE_SUPPORT', player: 'p1', slot });
    s = passAll(s);

    expect(charByCard(s, 'p1', 'N-021')).toBeDefined();
    expect(s.pendingChoice?.effect).toBe('scryTop');
    expect(s.pendingChoice?.options.map((o) => o.key)).toEqual(['top', 'bottom']);
    expect(s.pendingChoice?.options[0].cardId).toBe('N-014');

    // Place on bottom
    s = act(s, { type: 'RESOLVE_CHOICE', player: 'p1', key: 'bottom' });
    expect(s.pendingChoice).toBeNull();
    expect(s.players.p1.deck[s.players.p1.deck.length - 1].uid).toBe(topCard);
    expect(s.players.p1.supports[slot]).toBeNull();

    // Place on top & verify AI can choose cleanly
    let s2 = toTurn(newGame({ ruleset: 'jumpfesta27', p1Leader: 'N-012' }), 3);
    const slot2 = setSupport(s2, 'p1', 'N-021');
    const topCard2 = topDeck(s2, 'p1', 'N-022');
    s2 = act(s2, { type: 'ACTIVATE_SUPPORT', player: 'p1', slot: slot2 });
    s2 = passAll(s2);
    expect(s2.pendingChoice?.effect).toBe('scryTop');
    const aiPick = chooseAction(s2, 'p1', 'standard');
    expect(aiPick.type).toBe('RESOLVE_CHOICE');
    s2 = act(s2, { type: 'RESOLVE_CHOICE', player: 'p1', key: 'top' });
    expect(s2.players.p1.deck[0].uid).toBe(topCard2);
  });
});
