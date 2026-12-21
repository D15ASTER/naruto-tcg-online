// Authoritative PvP Room engine (pure, testable) + thin Cloudflare Durable Object wrapper.
import { applyAction, createGame, deciderOf, getLegalActions, opponentOf } from '../../engine/engine';
import type { Action, DeckList, Format, GameState, PlayerId, Ruleset } from '../../engine/types';
import { recordCompletedMatch, type CompletedMatchInput } from './admin';
import { createWebSocketPair, webSocketResponse, type CfDurableObjectState, type CfWebSocket, type Env } from './cf-types';
import { resolveAndValidateDeck, sanitizeCosmetics, sanitizeName } from './deck';
import { playerToSeat, seatToPlayer, type ClientMessage, type DeckPayload, type PlayerCosmetics, type Seat, type ServerMessage } from './protocol';
import { redactStateForSeat } from './sanitize';

export const RECONNECT_GRACE_MS = 60_000;
export const RPS_TIMEOUT_MS = 20_000;

export interface SeatRecord {
  seat: Seat;
  clientId: string;
  userId?: string;
  name: string;
  isDev?: boolean;
  deck: DeckList;
  format: Format;
  ruleset: Ruleset;
  cosmetics: PlayerCosmetics;
  connected: boolean;
  disconnectedAt: number | null;
  send: (msg: ServerMessage) => void;
}

export interface JoinInput {
  clientId: string;
  userId?: string;
  name?: string;
  isDev?: boolean;
  deck: DeckPayload;
  cosmetics?: PlayerCosmetics;
  send: (msg: ServerMessage) => void;
}

export interface RoomEngineOptions {
  seedFn?: () => number;
  firstFn?: () => PlayerId;
  rps?: boolean;
  onMatchEnd?: (result: CompletedMatchInput) => void;
}

function randomSeed(): number {
  const buf = new Uint32Array(1);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(buf);
    return (buf[0] & 0x7fffffff) || 1;
  }
  return Math.floor(Math.random() * 0x7ffffffe) + 1;
}

function randomFirst(): PlayerId {
  const buf = new Uint32Array(1);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(buf);
    return (buf[0] & 1) === 0 ? 'p1' : 'p2';
  }
  return Math.random() < 0.5 ? 'p1' : 'p2';
}

function arrEq(a?: readonly string[], b?: readonly string[], unordered = false): boolean {
  const x = a ?? [];
  const y = b ?? [];
  if (x.length !== y.length) return false;
  if (!unordered) return x.every((v, i) => v === y[i]);
  const sx = [...x].sort();
  const sy = [...y].sort();
  return sx.every((v, i) => v === sy[i]);
}

export function actionsEqual(a: Action, b: Action): boolean {
  if (a.type !== b.type || a.player !== b.player) return false;
  switch (a.type) {
    case 'RPS_PICK': return b.type === 'RPS_PICK' && a.choice === b.choice;
    case 'CHOOSE_TURN_ORDER': return b.type === 'CHOOSE_TURN_ORDER' && a.first === b.first;
    case 'MULLIGAN': return b.type === 'MULLIGAN' && a.keep === b.keep;
    case 'SUMMON': return b.type === 'SUMMON' && a.handUid === b.handUid;
    case 'SUMMON_EX': return b.type === 'SUMMON_EX' && a.handUid === b.handUid && arrEq(a.payment, b.payment, true);
    case 'SET_SUPPORT': return b.type === 'SET_SUPPORT' && a.handUid === b.handUid;
    case 'ACTIVATE_SUPPORT': return b.type === 'ACTIVATE_SUPPORT' && a.slot === b.slot && arrEq(a.targets, b.targets);
    case 'ACTIVATE_SUPPORT_FROM_HAND': return b.type === 'ACTIVATE_SUPPORT_FROM_HAND' && a.handUid === b.handUid && arrEq(a.targets, b.targets);
    case 'ACTIVATE_CHARACTER': return b.type === 'ACTIVATE_CHARACTER' && a.uid === b.uid;
    case 'DECLARE_ATTACK':
      return b.type === 'DECLARE_ATTACK'
        && a.attackerKind === b.attackerKind
        && a.attackerUid === b.attackerUid
        && a.targetKind === b.targetKind
        && a.targetUid === b.targetUid;
    case 'RESOLVE_CHOICE': return b.type === 'RESOLVE_CHOICE' && a.key === b.key;
    case 'LEADER_EFFECT':
    case 'RECOVERY':
    case 'PASS':
    case 'END_TURN':
      return true;
  }
}

export class RoomEngine {
  readonly roomCode: string;
  private seats: [SeatRecord | null, SeatRecord | null] = [null, null];
  private state: GameState | null = null;
  private matchRecorded = false;
  private rematchVotes = new Set<Seat>();
  private readonly seedFn: () => number;
  private readonly firstFn: () => PlayerId;
  private readonly useRps: boolean;
  private rpsStartedAt: number | null = null;
  private readonly onMatchEnd?: (result: CompletedMatchInput) => void;

  constructor(roomCode: string, opts: RoomEngineOptions = {}) {
    this.roomCode = roomCode;
    this.seedFn = opts.seedFn ?? randomSeed;
    this.firstFn = opts.firstFn ?? randomFirst;
    this.useRps = opts.rps ?? !opts.firstFn;
    this.onMatchEnd = opts.onMatchEnd;
  }

  getState(): GameState | null {
    return this.state;
  }

  getSeat(seat: Seat): SeatRecord | null {
    return this.seats[seat];
  }

  join(input: JoinInput): { ok: true; seat: Seat } | { ok: false; error: string } {
    const clientId = typeof input.clientId === 'string' ? input.clientId.trim().slice(0, 64) : '';
    if (!clientId) {
      input.send({ type: 'error', message: 'Missing clientId' });
      return { ok: false, error: 'Missing clientId' };
    }

    // Reconnect to an existing seat if clientId or authenticated userId matches.
    for (const seat of [0, 1] as const) {
      const existing = this.seats[seat];
      if (existing && (existing.clientId === clientId || (input.userId && existing.userId === input.userId))) {
        existing.send = input.send;
        existing.connected = true;
        existing.disconnectedAt = null;
        if (input.isDev !== undefined) existing.isDev = input.isDev;
        if (this.state) {
          this.broadcastState();
        } else {
          existing.send({ type: 'room_waiting', roomCode: this.roomCode });
        }
        return { ok: true, seat };
      }
    }

    const validated = resolveAndValidateDeck(input.deck);
    if (!validated.ok) {
      const msg = 'Invalid deck: ' + validated.errors[0];
      input.send({ type: 'error', message: msg });
      return { ok: false, error: msg };
    }

    if (!this.seats[0]) {
      this.seats[0] = {
        seat: 0,
        clientId,
        userId: input.userId,
        name: sanitizeName(input.name, 'Shinobi 1'),
        isDev: input.isDev === true,
        deck: validated.deck,
        format: validated.format,
        ruleset: validated.ruleset,
        cosmetics: sanitizeCosmetics(input.cosmetics),
        connected: true,
        disconnectedAt: null,
        send: input.send,
      };
      this.seats[0].send({ type: 'room_waiting', roomCode: this.roomCode });
      return { ok: true, seat: 0 };
    }

    if (!this.seats[1]) {
      if (validated.format !== this.seats[0].format) {
        const expected = this.seats[0].format === 'standard' ? 'Vanilla (50 cards)' : 'Classic (30 cards)';
        const msg = 'Deck format mismatch — this room is ' + expected;
        input.send({ type: 'error', message: msg });
        return { ok: false, error: msg };
      }
      if (validated.ruleset !== this.seats[0].ruleset) {
        const expected = this.seats[0].ruleset === 'jumpfesta27' ? "Jump Festa '27" : "GenCon '26";
        const msg = 'Ruling system mismatch — this room is ' + expected;
        input.send({ type: 'error', message: msg });
        return { ok: false, error: msg };
      }
      this.seats[1] = {
        seat: 1,
        clientId,
        userId: input.userId,
        name: sanitizeName(input.name, 'Shinobi 2'),
        isDev: input.isDev === true,
        deck: validated.deck,
        format: validated.format,
        ruleset: validated.ruleset,
        cosmetics: sanitizeCosmetics(input.cosmetics),
        connected: true,
        disconnectedAt: null,
        send: input.send,
      };
      this.startMatch();
      return { ok: true, seat: 1 };
    }

    input.send({ type: 'error', message: 'Room is full' });
    return { ok: false, error: 'Room is full' };
  }

  private startMatch(): void {
    const s0 = this.seats[0];
    const s1 = this.seats[1];
    if (!s0 || !s1) return;
    this.rematchVotes.clear();
    this.matchRecorded = false;
    this.rpsStartedAt = this.useRps ? Date.now() : null;
    this.state = createGame({
      seed: this.seedFn(),
      format: s0.format,
      ruleset: s0.ruleset,
      ...(this.useRps ? { rps: true } : { first: this.firstFn() }),
      decks: { p1: s0.deck, p2: s1.deck },
      names: { p1: s0.name, p2: s1.name },
      skipValidation: true, // Already validated via resolveAndValidateDeck on join.
    });
    this.broadcastState();
  }

  private notifyMatchEnd(reason?: string): void {
    if (this.matchRecorded || !this.state?.winner || !this.onMatchEnd) return;
    const s0 = this.seats[0];
    const s1 = this.seats[1];
    if (!s0 || !s1) return;
    this.matchRecorded = true;
    this.onMatchEnd({
      roomCode: this.roomCode,
      format: s0.format,
      p1UserId: s0.userId ?? null,
      p1Name: s0.name,
      p2UserId: s1.userId ?? null,
      p2Name: s1.name,
      winnerSeat: playerToSeat(this.state.winner),
      reason: reason ?? this.state.winReason ?? 'win',
    });
  }

  handleAction(seat: Seat, action: Action): { ok: true } | { ok: false; error: string } {
    const rec = this.seats[seat];
    if (!rec) return { ok: false, error: 'Unknown seat' };
    if (!this.state) {
      rec.send({ type: 'error', message: 'Match has not started yet' });
      return { ok: false, error: 'Match has not started yet' };
    }
    if (this.state.winner) {
      rec.send({ type: 'error', message: 'Match is already over' });
      return { ok: false, error: 'Match is already over' };
    }
    const player = seatToPlayer(seat);
    if (!action || typeof action !== 'object' || action.player !== player) {
      rec.send({ type: 'error', message: 'Action does not belong to your seat' });
      return { ok: false, error: 'Action does not belong to your seat' };
    }
    const simultaneousRps = Boolean(this.state.rps && !this.state.rps.winner && action.type === 'RPS_PICK');
    if (!simultaneousRps && deciderOf(this.state) !== player) {
      rec.send({ type: 'error', message: 'Not your turn to act' });
      return { ok: false, error: 'Not your turn to act' };
    }
    const legal = getLegalActions(this.state, player);
    const matched = legal.find((l) => actionsEqual(l, action));
    if (!matched) {
      rec.send({ type: 'error', message: 'Illegal action' });
      return { ok: false, error: 'Illegal action' };
    }
    this.state = applyAction(this.state, matched);
    if (!this.state.rps) this.rpsStartedAt = null;
    else this.rpsStartedAt = Date.now();
    this.broadcastState();
    if (this.state.winner) this.notifyMatchEnd(this.state.winReason ?? 'win');
    return { ok: true };
  }

  handleResign(seat: Seat): { ok: true } | { ok: false; error: string } {
    if (!this.state || this.state.winner) return { ok: false, error: 'No active match' };
    const loser = seatToPlayer(seat);
    const winner = opponentOf(loser);
    const nextSeq = this.state.eventSeq + 1;
    this.state = {
      ...this.state,
      winner,
      winReason: 'life',
      eventSeq: nextSeq,
      events: [{ seq: nextSeq, turn: this.state.turn, type: 'win', player: winner, detail: 'resign' }],
    };
    this.broadcastState();
    this.notifyMatchEnd('resign');
    return { ok: true };
  }

  handleRematch(seat: Seat): { ok: true; restarted: boolean } | { ok: false; error: string } {
    if (!this.state || !this.state.winner) return { ok: false, error: 'Match is not finished' };
    if (!this.seats[0] || !this.seats[1]) return { ok: false, error: 'Opponent is not in the room' };
    this.rematchVotes.add(seat);
    if (this.rematchVotes.size >= 2) {
      this.startMatch();
      return { ok: true, restarted: true };
    }
    this.broadcastState();
    return { ok: true, restarted: false };
  }

  handleDisconnect(seat: Seat, now = Date.now()): void {
    const rec = this.seats[seat];
    if (!rec) return;
    // If the host leaves before anyone joins, free the room cleanly.
    if (!this.state && seat === 0 && !this.seats[1]) {
      this.seats[0] = null;
      return;
    }
    rec.connected = false;
    rec.disconnectedAt = now;
    if (this.state) this.broadcastState();
  }

  checkDisconnectTimeout(now = Date.now()): boolean {
    if (!this.state || this.state.winner) return false;
    for (const seat of [0, 1] as const) {
      const rec = this.seats[seat];
      const opp = this.seats[seat === 0 ? 1 : 0];
      if (rec && !rec.connected && rec.disconnectedAt !== null && opp?.connected && now - rec.disconnectedAt >= RECONNECT_GRACE_MS) {
        const winner = seatToPlayer(opp.seat);
        const nextSeq = this.state.eventSeq + 1;
        this.state = {
          ...this.state,
          winner,
          winReason: 'life',
          eventSeq: nextSeq,
          events: [{ seq: nextSeq, turn: this.state.turn, type: 'win', player: winner, detail: 'disconnect' }],
        };
        this.broadcastState();
        this.notifyMatchEnd('disconnect');
        return true;
      }
    }
    return false;
  }

  checkRpsTimeout(now = Date.now()): boolean {
    if (!this.state || !this.state.rps || this.rpsStartedAt === null) return false;
    if (now - this.rpsStartedAt < RPS_TIMEOUT_MS) return false;
    const winner: PlayerId = this.state.rps.winner
      ?? (this.state.rps.picks.p1 && !this.state.rps.picks.p2 ? 'p1'
        : this.state.rps.picks.p2 && !this.state.rps.picks.p1 ? 'p2'
        : this.firstFn());
    const withWinner: GameState = this.state.rps.winner
      ? this.state
      : { ...this.state, rps: { ...this.state.rps, picks: {}, winner } };
    this.state = applyAction(withWinner, { type: 'CHOOSE_TURN_ORDER', player: winner, first: winner });
    this.rpsStartedAt = null;
    this.broadcastState();
    return true;
  }

  private broadcastState(): void {
    if (!this.state) return;
    const decider = deciderOf(this.state);
    const simultaneousRps = Boolean(this.state.rps && !this.state.rps.winner);
    for (const seat of [0, 1] as const) {
      const rec = this.seats[seat];
      const opp = this.seats[seat === 0 ? 1 : 0];
      if (!rec || !rec.connected) continue;
      const player = seatToPlayer(seat);
      const legal = !this.state.winner && (simultaneousRps || decider === player) ? getLegalActions(this.state, player) : [];
      rec.send({
        type: 'state',
        roomCode: this.roomCode,
        seat,
        state: redactStateForSeat(this.state, seat),
        legal,
        opponentName: opp?.name ?? 'Opponent',
        opponentIsDev: opp?.isDev === true,
        youIsDev: rec.isDev === true,
        opponentCosmetics: opp?.cosmetics ?? {},
        opponentConnected: opp?.connected ?? false,
        rematchVotes: this.rematchVotes.size,
        yourRematchVote: this.rematchVotes.has(seat),
      });
    }
  }
}

/** Thin Cloudflare Durable Object wrapper around RoomEngine. */
export class RoomDO {
  private readonly doState: CfDurableObjectState;
  private readonly env: Env;
  private engine: RoomEngine | null = null;
  private socketSeat = new Map<CfWebSocket, Seat>();

  constructor(state: CfDurableObjectState, env: Env) {
    this.doState = state;
    this.env = env;
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }
    const url = new URL(request.url);
    const code = (request.headers.get('X-Room-Code') ?? url.pathname.split('/').pop() ?? 'ROOM').toUpperCase();
    const authUserId = request.headers.get('X-User-Id') || undefined;
    const authUserName = request.headers.get('X-User-Name') || undefined;
    const devHeader = request.headers.get('X-User-Dev');
    const authUserIsDev = devHeader === null ? undefined : devHeader === '1';

    if (!this.engine) {
      this.engine = new RoomEngine(code, {
        onMatchEnd: (result) => {
          if (this.env?.DB) {
            void recordCompletedMatch(this.env.DB, result).catch(() => { /* non-fatal */ });
          }
        },
      });
    }

    const [client, server] = createWebSocketPair();
    server.accept();
    const send = (msg: ServerMessage) => {
      try { server.send(JSON.stringify(msg)); } catch { /* socket closed */ }
    };

    server.addEventListener('message', (ev) => {
      if (typeof ev.data !== 'string') return;
      let msg: ClientMessage;
      try { msg = JSON.parse(ev.data) as ClientMessage; }
      catch { send({ type: 'error', message: 'Invalid JSON' }); return; }

      if (msg.type === 'ping') { send({ type: 'pong' }); return; }

      if (msg.type === 'join_room') {
        const res = this.engine!.join({
          clientId: msg.clientId,
          userId: authUserId,
          name: authUserName ?? msg.name,
          isDev: authUserIsDev,
          deck: msg.deck,
          cosmetics: msg.cosmetics,
          send,
        });
        if (res.ok) {
          this.socketSeat.set(server, res.seat);
          if (this.engine!.getState()?.rps) void this.doState.storage?.setAlarm?.(Date.now() + RPS_TIMEOUT_MS + 500);
        }
        return;
      }

      const seat = this.socketSeat.get(server);
      if (seat === undefined) {
        send({ type: 'error', message: 'Join a room first' });
        return;
      }
      if (msg.type === 'action') this.engine!.handleAction(seat, msg.action);
      else if (msg.type === 'resign') this.engine!.handleResign(seat);
      else if (msg.type === 'rematch') this.engine!.handleRematch(seat);
    });

    const onClose = () => {
      const seat = this.socketSeat.get(server);
      this.socketSeat.delete(server);
      if (seat !== undefined && this.engine) {
        this.engine.handleDisconnect(seat);
        void this.doState.storage?.setAlarm?.(Date.now() + RECONNECT_GRACE_MS + 1000);
      }
    };
    server.addEventListener('close', onClose);
    server.addEventListener('error', onClose);

    return webSocketResponse(client);
  }

  async alarm(): Promise<void> {
    this.engine?.checkRpsTimeout(Date.now());
    this.engine?.checkDisconnectTimeout(Date.now());
  }
}

export { playerToSeat, seatToPlayer };
