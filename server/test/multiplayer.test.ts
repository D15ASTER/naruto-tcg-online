import { describe, expect, it } from 'vitest';
import { STARTER_DECKS, expandCounts } from '../../data/starter-decks';
import { applyAction, createGame, deciderOf, getLegalActions } from '../../engine/engine';
import { resolveAndValidateDeck } from '../src/deck';
import { MatchmakerQueue, generateRoomCode, normalizeRoomCode } from '../src/matchmaker';
import { REDACTED_CARD_ID, type ServerMessage } from '../src/protocol';
import { RECONNECT_GRACE_MS, RPS_TIMEOUT_MS, TURN_LIMIT_MS, RoomEngine } from '../src/room';
import { redactStateForSeat } from '../src/sanitize';

const narutoStarter = STARTER_DECKS.find((d) => d.format === 'standard')!;
const sasukeStarter = STARTER_DECKS.find((d) => d.format === 'standard' && d.key !== narutoStarter.key) ?? narutoStarter;
const classicStarter = STARTER_DECKS.find((d) => d.format === 'classic')!;

describe('MatchmakerQueue', () => {
  it('pairs two waiting players in FIFO order and updates queue counts', () => {
    let seq = 0;
    const codes = ['ABCD', 'EFGH'];
    const q = new MatchmakerQueue(() => codes[seq++]);
    const aMsgs: ServerMessage[] = [];
    const bMsgs: ServerMessage[] = [];

    const r1 = q.enqueue({ id: 's1', clientId: 'c1', format: 'standard', send: (m) => aMsgs.push(m) });
    expect(r1).toEqual({ matched: false, waiting: 1 });
    expect(aMsgs).toEqual([{ type: 'queued', waiting: 1 }]);

    const r2 = q.enqueue({ id: 's2', clientId: 'c2', format: 'standard', send: (m) => bMsgs.push(m) });
    expect(r2).toEqual({ matched: true, roomCode: 'ABCD' });
    expect(aMsgs[aMsgs.length - 1]).toEqual({ type: 'matched', roomCode: 'ABCD' });
    expect(bMsgs[bMsgs.length - 1]).toEqual({ type: 'matched', roomCode: 'ABCD' });
    expect(q.waitingCount('standard')).toBe(0);
  });

  it('removes disconnected waiter before match and does not pair with stale socket', () => {
    const q = new MatchmakerQueue(() => 'WXYZ');
    const aMsgs: ServerMessage[] = [];
    const bMsgs: ServerMessage[] = [];

    q.enqueue({ id: 's1', clientId: 'c1', format: 'standard', send: (m) => aMsgs.push(m) });
    expect(q.remove('s1')).toBe(true);
    expect(q.waitingCount('standard')).toBe(0);

    const r2 = q.enqueue({ id: 's2', clientId: 'c2', format: 'standard', send: (m) => bMsgs.push(m) });
    expect(r2).toEqual({ matched: false, waiting: 1 });
    expect(aMsgs.some((m) => m.type === 'matched')).toBe(false);
  });

  it('lists open queues and directly joins a chosen waiting player, rejecting mismatches and self-joins', () => {
    const q = new MatchmakerQueue(() => 'PQRS');
    const aMsgs: ServerMessage[] = [];
    const bMsgs: ServerMessage[] = [];
    const cMsgs: ServerMessage[] = [];
    let staleOpen = true;

    q.enqueue({ id: 'q-1', clientId: 'c1', userId: 'u1', username: 'Collin', isDev: true, elo: 1000, format: 'standard', ruleset: 'gencon26', queuedAt: 100, send: (m) => aMsgs.push(m) });
    q.enqueue({ id: 'q-2', clientId: 'c2', userId: 'u2', username: 'Gaara', elo: 1120, format: 'classic', ruleset: 'jumpfesta27', queuedAt: 200, send: (m) => bMsgs.push(m) });
    q.enqueue({ id: 'q-3', clientId: 'c3', userId: 'u3', username: 'Gone', format: 'classic', ruleset: 'gencon26', queuedAt: 300, alive: () => staleOpen, send: () => {} });
    staleOpen = false;

    expect(q.listOpen()).toEqual([
      { id: 'q-1', username: 'Collin', role: 'admin', isDev: true, elo: 1000, format: 'vanilla', rulings: 'gencon26', queuedAt: 100 },
      { id: 'q-2', username: 'Gaara', role: 'player', isDev: false, elo: 1120, format: 'classic', rulings: 'jumpfesta27', queuedAt: 200 },
    ]);
    expect(q.listOpen('u1').map((e) => e.id)).toEqual(['q-2']);

    const joiner = (clientId: string, userId: string, format: 'standard' | 'classic', ruleset: 'gencon26' | 'jumpfesta27') =>
      ({ id: 'q-9', clientId, userId, format, ruleset, send: (m: ServerMessage) => cMsgs.push(m) });

    expect(q.joinTarget(joiner('c4', 'u4', 'standard', 'jumpfesta27'), 'q-1')).toEqual({ ok: false, error: 'Format and Rulings must match to join this game' });
    expect(q.joinTarget(joiner('c4', 'u4', 'classic', 'gencon26'), 'q-1')).toMatchObject({ ok: false });
    expect(q.joinTarget(joiner('c1', 'u1', 'standard', 'gencon26'), 'q-1')).toEqual({ ok: false, error: 'You cannot join your own queue' });
    expect(q.joinTarget(joiner('c4', 'u4', 'standard', 'gencon26'), 'q-3')).toEqual({ ok: false, error: 'That player is no longer waiting in the queue' });
    expect(q.listOpen().map((e) => e.id)).toEqual(['q-1', 'q-2']);

    expect(q.joinTarget(joiner('c4', 'u4', 'standard', 'gencon26'), 'q-1')).toEqual({ ok: true, roomCode: 'PQRS' });
    expect(aMsgs[aMsgs.length - 1]).toEqual({ type: 'matched', roomCode: 'PQRS' });
    expect(cMsgs[cMsgs.length - 1]).toEqual({ type: 'matched', roomCode: 'PQRS' });
    expect(q.listOpen().map((e) => e.id)).toEqual(['q-2']);
  });

  it('generates unambiguous 4-char codes and normalizes user input', () => {
    for (let i = 0; i < 40; i += 1) {
      const code = generateRoomCode();
      expect(code).toMatch(/^[A-HJ-NP-Z2-9]{4}$/);
    }
    expect(normalizeRoomCode(' ab2c ')).toBe('AB2C');
    expect(normalizeRoomCode('too-long')).toBeNull();
  });
});

describe('deck validation', () => {
  it('accepts valid starter and custom decks', () => {
    const s = resolveAndValidateDeck({ starterKey: narutoStarter.key });
    expect(s.ok).toBe(true);

    const custom = resolveAndValidateDeck({
      format: narutoStarter.format,
      leaderId: narutoStarter.leaderId,
      cardIds: expandCounts(narutoStarter.counts),
      summonCardId: narutoStarter.summonCardId,
      chakraIds: narutoStarter.chakraIds,
    });
    expect(custom.ok).toBe(true);
  });

  it('rejects wrong deck size, >4 copies, off-color cards, and unknown IDs', () => {
    const ids = expandCounts(narutoStarter.counts);

    // Wrong deck size
    expect(resolveAndValidateDeck({ format: 'standard', leaderId: narutoStarter.leaderId, cardIds: ids.slice(0, 49) }).ok).toBe(false);

    // >4 copies of one card
    const tooMany = [...ids];
    const firstId = tooMany[0];
    for (let i = 0; i < 5; i += 1) tooMany[i] = firstId;
    expect(resolveAndValidateDeck({ format: 'standard', leaderId: narutoStarter.leaderId, cardIds: tooMany }).ok).toBe(false);

    // Unknown card ID
    const withUnknown = [...ids];
    withUnknown[0] = 'FAKE-999';
    expect(resolveAndValidateDeck({ format: 'standard', leaderId: narutoStarter.leaderId, cardIds: withUnknown }).ok).toBe(false);

    // Off-color card (Sasuke blue card inside Naruto red deck)
    const blueCard = expandCounts(sasukeStarter.counts)[0];
    if (narutoStarter.leaderId !== sasukeStarter.leaderId) {
      const offColor = [...ids];
      offColor[0] = blueCard;
      expect(resolveAndValidateDeck({ format: 'standard', leaderId: narutoStarter.leaderId, cardIds: offColor }).ok).toBe(false);
    }
  });
});

describe('sanitize (hidden information redaction)', () => {
  it('redacts opponent hand, both decks, rng, and opponent unrevealed supports while keeping public info', () => {
    const d1 = { leaderId: narutoStarter.leaderId, cardIds: expandCounts(narutoStarter.counts) };
    const d2 = { leaderId: sasukeStarter.leaderId, cardIds: expandCounts(sasukeStarter.counts) };
    let state = createGame({ seed: 42, first: 'p1', decks: { p1: d1, p2: d2 } });

    // Resolve both players' mulligans so game enters main phase.
    while (state.awaitingMulligan) {
      state = applyAction(state, { type: 'MULLIGAN', player: state.awaitingMulligan, keep: true });
    }
    // Have p1 set a support if legal, then check redaction from p2's perspective.
    const p1Set = getLegalActions(state, 'p1').find((a) => a.type === 'SET_SUPPORT');
    expect(p1Set).toBeDefined();
    state = applyAction(state, p1Set!);

    const forP2 = redactStateForSeat(state, 1);
    expect(forP2.rng).toBe(0);

    // Opponent (p1) hand is completely redacted (both cardId and uid).
    expect(forP2.players.p1.hand.length).toBe(state.players.p1.hand.length);
    for (const c of forP2.players.p1.hand) {
      expect(c.cardId).toBe(REDACTED_CARD_ID);
      expect(c.uid).not.toContain('-N-');
    }

    // Both decks are completely redacted.
    for (const p of ['p1', 'p2'] as const) {
      expect(forP2.players[p].deck.length).toBe(state.players[p].deck.length);
      for (const c of forP2.players[p].deck) {
        expect(c.cardId).toBe(REDACTED_CARD_ID);
        expect(c.uid.startsWith('hidden-deck-')).toBe(true);
      }
    }

    // Opponent (p1) unrevealed support is redacted, while p2's own hand stays intact.
    const setSlot = forP2.players.p1.supports.find((x) => x !== null)!;
    expect(setSlot.revealed).toBe(false);
    expect(setSlot.cardId).toBe(REDACTED_CARD_ID);
    expect(setSlot.uid).toMatch(/^hidden-support-/);
    expect(forP2.players.p2.hand.every((c) => c.cardId !== REDACTED_CARD_ID)).toBe(true);

    // Public info (leaders, life, chakra, summon) remains intact.
    expect(forP2.players.p1.leaderId).toBe(state.players.p1.leaderId);
    expect(forP2.players.p1.life).toBe(state.players.p1.life);

    // set_support event for opponent strips cardId / characterName.
    const setEv = forP2.events.find((e) => e.type === 'set_support');
    expect(setEv?.cardId).toBeUndefined();
    expect(setEv?.characterName).toBeUndefined();
  });
});

describe('RoomEngine', () => {
  it('runs private room flow: join, legal move, reject illegal/out-of-turn, reconnect, resign, mutual rematch', () => {
    let seed = 100;
    const room = new RoomEngine('TEST', { seedFn: () => ++seed, firstFn: () => 'p1' });
    const p1Msgs: ServerMessage[] = [];
    const p2Msgs: ServerMessage[] = [];

    // Seat 0 joins -> waiting
    const j0 = room.join({
      clientId: 'client-a',
      name: 'NarutoFan',
      deck: { starterKey: narutoStarter.key },
      cosmetics: { sleeve: 'naruto', summon: 'S-001' },
      send: (m) => p1Msgs.push(m),
    });
    expect(j0).toEqual({ ok: true, seat: 0 });
    expect(p1Msgs[0]).toEqual({ type: 'room_waiting', roomCode: 'TEST' });

    // Format mismatch rejected cleanly
    const badFmt = room.join({
      clientId: 'client-classic',
      deck: { starterKey: classicStarter.key },
      send: () => {},
    });
    expect(badFmt.ok).toBe(false);

    // Seat 1 joins -> match starts and both get redacted state
    const j1 = room.join({
      clientId: 'client-b',
      name: 'SasukeFan',
      deck: { starterKey: sasukeStarter.key },
      cosmetics: { sleeve: 'deidara', summon: 'S-002' },
      send: (m) => p2Msgs.push(m),
    });
    expect(j1).toEqual({ ok: true, seat: 1 });

    const lastState = (msgs: ServerMessage[]) => {
      const s = [...msgs].reverse().find((m): m is Extract<ServerMessage, { type: 'state' }> => m.type === 'state');
      if (!s) throw new Error('No state message');
      return s;
    };

    const s0 = lastState(p1Msgs);
    const s1 = lastState(p2Msgs);
    expect(s0.seat).toBe(0);
    expect(s0.opponentName).toBe('SasukeFan');
    expect(s0.opponentCosmetics.sleeve).toBe('deidara');
    expect(s1.seat).toBe(1);
    expect(s1.opponentName).toBe('NarutoFan');

    // Out-of-turn action is rejected (p2 must mulligan first when p1 goes first)
    const decider = deciderOf(room.getState()!);
    const waitingSeat = decider === 'p1' ? 1 : 0;
    const activeSeat = decider === 'p1' ? 0 : 1;
    const outOfTurn = room.handleAction(waitingSeat, { type: 'END_TURN', player: waitingSeat === 0 ? 'p1' : 'p2' });
    expect(outOfTurn.ok).toBe(false);

    // Legal action succeeds and updates both seats
    const activeMsg = activeSeat === 0 ? s0 : s1;
    const legalAct = activeMsg.legal[0];
    expect(legalAct).toBeDefined();
    expect(room.handleAction(activeSeat, legalAct)).toEqual({ ok: true });

    // Disconnect & reconnect by clientId restores seat and notifies opponent
    room.handleDisconnect(1, 1_000);
    expect(lastState(p1Msgs).opponentConnected).toBe(false);

    const p2ReconnectMsgs: ServerMessage[] = [];
    const rj = room.join({
      clientId: 'client-b',
      deck: { starterKey: sasukeStarter.key },
      send: (m) => p2ReconnectMsgs.push(m),
    });
    expect(rj).toEqual({ ok: true, seat: 1 });
    expect(lastState(p2ReconnectMsgs).seat).toBe(1);
    expect(lastState(p1Msgs).opponentConnected).toBe(true);

    // Resign ends the match cleanly
    expect(room.handleResign(0)).toEqual({ ok: true });
    expect(lastState(p1Msgs).state.winner).toBe('p2');
    expect(lastState(p2ReconnectMsgs).state.winner).toBe('p2');

    // Mutual rematch: 1 vote -> waiting (1/2), 2nd vote -> fresh game
    const rm1 = room.handleRematch(0);
    expect(rm1).toEqual({ ok: true, restarted: false });
    expect(lastState(p1Msgs).rematchVotes).toBe(1);

    const rm2 = room.handleRematch(1);
    expect(rm2).toEqual({ ok: true, restarted: true });
    expect(lastState(p1Msgs).state.winner).toBeNull();
    expect(lastState(p1Msgs).rematchVotes).toBe(0);

    // Disconnect timeout forfeits after grace period
    room.handleDisconnect(1, 10_000);
    expect(room.checkDisconnectTimeout(10_000 + RECONNECT_GRACE_MS - 1)).toBe(false);
    expect(room.checkDisconnectTimeout(10_000 + RECONNECT_GRACE_MS)).toBe(true);
    expect(lastState(p1Msgs).state.winner).toBe('p1');
  });
});

describe('RoomEngine PvP rematch', () => {
  const lastState = (msgs: ServerMessage[]) => {
    const m = [...msgs].reverse().find((x): x is Extract<ServerMessage, { type: 'state' }> => x.type === 'state');
    if (!m) throw new Error('No state message');
    return m;
  };
  const finishedRoom = () => {
    let seed = 500;
    const room = new RoomEngine('RMT1', { seedFn: () => ++seed, firstFn: () => 'p1' });
    const a: ServerMessage[] = [];
    const b: ServerMessage[] = [];
    room.join({ clientId: 'ra', name: 'NarutoFan', deck: { starterKey: narutoStarter.key }, send: (m) => a.push(m) });
    room.join({ clientId: 'rb', name: 'SasukeFan', deck: { starterKey: sasukeStarter.key }, send: (m) => b.push(m) });
    return { room, a, b };
  };

  it('starts a fresh game in the same room once both players accept the rematch', () => {
    const { room, a, b } = finishedRoom();
    expect(room.handleRematch(0).ok).toBe(false); // not allowed before the match ends
    room.handleResign(1);
    const seedBefore = room.getState()!.rng;
    expect(room.handleRematch(0)).toEqual({ ok: true, restarted: false });
    expect(lastState(a).yourRematchVote).toBe(true);
    expect(lastState(b).rematchVotes).toBe(1);
    expect(lastState(b).yourRematchVote).toBe(false);
    expect(room.handleRematch(1)).toEqual({ ok: true, restarted: true });
    const fresh = lastState(a);
    expect(fresh.state.winner).toBeNull();
    expect(room.getState()!.rng).not.toBe(seedBefore); // fresh shuffle
    expect(fresh.state.turn).toBe(room.getState()!.turn);
    expect(fresh.roomCode).toBe('RMT1');
    expect(fresh.rematchVotes).toBe(0);
    expect(lastState(b).state.eventSeq).toBe(fresh.state.eventSeq);
  });

  it('voids a pending rematch when the opponent disconnects and rejects rematch until they return', () => {
    const { room, a } = finishedRoom();
    room.handleResign(0);
    expect(room.handleRematch(0)).toEqual({ ok: true, restarted: false });
    room.handleDisconnect(1, 5_000);
    expect(lastState(a).opponentConnected).toBe(false);
    expect(lastState(a).opponentDisconnectedAtMs).toBe(5_000);
    expect(lastState(a).rematchVotes).toBe(0);
    expect(room.handleRematch(0)).toEqual({ ok: false, error: 'Opponent left' });
    room.join({ clientId: 'rb', deck: { starterKey: sasukeStarter.key }, send: () => {} });
    expect(lastState(a).opponentConnected).toBe(true);
    expect(room.handleRematch(0)).toEqual({ ok: true, restarted: false });
  });
});

describe('RoomEngine RPS & Exclusion', () => {
  it('runs simultaneous RPS with hidden opponent pick, resolves turn order +2 Life, and handles RPS timeout fallback', () => {
    const room = new RoomEngine('RPS1', { seedFn: () => 99 });
    const p1Msgs: ServerMessage[] = [];
    const p2Msgs: ServerMessage[] = [];
    room.join({ clientId: 'c1', name: 'P1', deck: { starterKey: narutoStarter.key }, send: (m) => p1Msgs.push(m) });
    room.join({ clientId: 'c2', name: 'P2', deck: { starterKey: sasukeStarter.key }, send: (m) => p2Msgs.push(m) });

    const lastState = (msgs: ServerMessage[]) => [...msgs].reverse().find((m): m is Extract<ServerMessage, { type: 'state' }> => m.type === 'state')!;
    expect(lastState(p1Msgs).state.rps?.round).toBe(1);
    expect(lastState(p1Msgs).legal.map((a) => a.type)).toEqual(['RPS_PICK', 'RPS_PICK', 'RPS_PICK']);
    expect(lastState(p2Msgs).legal.map((a) => a.type)).toEqual(['RPS_PICK', 'RPS_PICK', 'RPS_PICK']);
    expect(lastState(p1Msgs).state.players.p1.exclusion).toEqual([]);

    // Seat 1 submits first (simultaneous RPS allowed); Seat 0 sees 'hidden' for opponent pick
    expect(room.handleAction(1, { type: 'RPS_PICK', player: 'p2', choice: 'rock' })).toEqual({ ok: true });
    expect(lastState(p1Msgs).state.rps?.picks.p2).toBe('hidden');
    expect(lastState(p2Msgs).state.rps?.picks.p2).toBe('rock');

    // Seat 0 picks paper -> p1 wins RPS and chooses p2 to go first (so p1 gets +2 Life!)
    expect(room.handleAction(0, { type: 'RPS_PICK', player: 'p1', choice: 'paper' })).toEqual({ ok: true });
    expect(lastState(p1Msgs).state.rps?.winner).toBe('p1');
    expect(room.handleAction(0, { type: 'CHOOSE_TURN_ORDER', player: 'p1', first: 'p2' })).toEqual({ ok: true });
    const afterOrder = lastState(p1Msgs).state;
    expect(afterOrder.rps).toBeNull();
    expect(afterOrder.activePlayer).toBe('p2');
    expect(afterOrder.players.p2.life).toBe(20);
    expect(afterOrder.players.p1.life).toBe(22);
    expect(afterOrder.awaitingMulligan).toBe('p2');

    // Timeout fallback test on a second room
    const room2 = new RoomEngine('RPS2', { seedFn: () => 101 });
    const q1: ServerMessage[] = [];
    const q2: ServerMessage[] = [];
    room2.join({ clientId: 'd1', name: 'P1', deck: { starterKey: narutoStarter.key }, send: (m) => q1.push(m) });
    room2.join({ clientId: 'd2', name: 'P2', deck: { starterKey: sasukeStarter.key }, send: (m) => q2.push(m) });
    expect(room2.handleAction(0, { type: 'RPS_PICK', player: 'p1', choice: 'scissors' })).toEqual({ ok: true });
    expect(room2.checkRpsTimeout(Date.now() + RPS_TIMEOUT_MS + 1000)).toBe(true);
    expect(lastState(q1).state.rps).toBeNull();
    expect(lastState(q1).state.activePlayer).toBe('p1');
  });
});

describe('RoomEngine 240s turn timer', () => {
  it('sends turn timer metadata, auto-ends an AFK turn, and forfeits on a 2nd consecutive timeout', () => {
    const room = new RoomEngine('TIMER', { seedFn: () => 7, firstFn: () => 'p1' });
    const p1Msgs: ServerMessage[] = [];
    const p2Msgs: ServerMessage[] = [];
    room.join({ clientId: 't1', name: 'Naruto', deck: { starterKey: narutoStarter.key }, send: (m) => p1Msgs.push(m) });
    room.join({ clientId: 't2', name: 'Sasuke', deck: { starterKey: sasukeStarter.key }, send: (m) => p2Msgs.push(m) });
    const last = (msgs: ServerMessage[]) => [...msgs].reverse().find((m): m is Extract<ServerMessage, { type: 'state' }> => m.type === 'state')!;

    const m1 = last(p1Msgs);
    expect(m1.turnDurationMs).toBe(TURN_LIMIT_MS);
    expect(typeof m1.turnDeadlineMs).toBe('number');
    expect(m1.turnDeadlineMs).toBe(last(p2Msgs).turnDeadlineMs);
    expect(m1.turnDeadlineMs! - m1.serverNowMs!).toBeLessThanOrEqual(TURN_LIMIT_MS);
    expect(room.nextAlarmAt()).toBeLessThanOrEqual(m1.turnDeadlineMs! + 250);

    for (let i = 0; i < 4 && room.getState()!.awaitingMulligan; i++) {
      const p = room.getState()!.awaitingMulligan!;
      expect(room.handleAction(p === 'p1' ? 0 : 1, { type: 'MULLIGAN', player: p, keep: true }).ok).toBe(true);
    }
    expect(room.getState()!.awaitingMulligan).toBeNull();
    const active = room.getState()!.activePlayer;

    expect(room.checkTurnTimeout(Date.now() + TURN_LIMIT_MS - 5_000)).toBe(false);

    expect(room.checkTurnTimeout(Date.now() + TURN_LIMIT_MS + 1_000)).toBe(true);
    expect(room.getState()!.winner).toBeNull();
    expect(room.getState()!.activePlayer).not.toBe(active);
    expect(last(p1Msgs).timerNotice).toContain('ran out of time');
    expect(last(p2Msgs).timerNotice).toBe(last(p1Msgs).timerNotice);

    expect(room.checkTurnTimeout(Date.now() + 2 * TURN_LIMIT_MS + 2_000)).toBe(true);
    expect(room.getState()!.activePlayer).toBe(active);

    expect(room.checkTurnTimeout(Date.now() + 3 * TURN_LIMIT_MS + 3_000)).toBe(true);
    const end = room.getState()!;
    expect(end.winner).toBe(active === 'p1' ? 'p2' : 'p1');
    expect(end.events.find((e) => e.type === 'win')?.detail).toBe('timeout');
    expect(last(p1Msgs).timerNotice).toContain('forfeited');
    expect(last(p1Msgs).turnDeadlineMs).toBeNull();
  });
});
