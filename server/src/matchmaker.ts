// FIFO Quick Match queue (pure, testable) + thin Cloudflare Durable Object wrapper.
import type { Format, Ruleset } from '../../engine/types';
import { createWebSocketPair, webSocketResponse, type CfDurableObjectState, type CfWebSocket, type Env } from './cf-types';
import { resolveAndValidateDeck } from './deck';
import type { ClientMessage, ServerMessage } from './protocol';
import type { QueueEntry as _QE } from './matchmaker';

// Excludes ambiguous characters O/0/I/1 for easy voice & Twitter sharing.
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(rng: () => number = Math.random): string {
  let code = '';
  for (let i = 0; i < 4; i += 1) {
    const idx = Math.floor(rng() * ROOM_CODE_ALPHABET.length) % ROOM_CODE_ALPHABET.length;
    code += ROOM_CODE_ALPHABET[idx];
  }
  return code;
}

export function normalizeRoomCode(raw: string): string | null {
  const clean = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return clean.length === 4 ? clean : null;
}

export interface QueueEntry {
  id: string;
  clientId: string;
  format: Format;
  ruleset?: Ruleset;
  send: (msg: ServerMessage) => void;
  /** Public lobby info (filled by MatchmakerDO from the authenticated upgrade headers). */
  userId?: string;
  username?: string;
  isDev?: boolean;
  elo?: number;
  queuedAt?: number;
  alive?: () => boolean;
}

export interface OpenQueueEntry {
  id: string;
  username: string;
  role: 'admin' | 'player';
  isDev: boolean;
  elo: number;
  format: 'vanilla' | 'classic';
  rulings: Ruleset;
  queuedAt: number;
}

type QueueKey = `${Format}:${Ruleset}`;
const QUEUE_KEYS: readonly QueueKey[] = ['standard:gencon26', 'classic:gencon26', 'standard:jumpfesta27', 'classic:jumpfesta27'];

export class MatchmakerQueue {
  private queues: Record<QueueKey, QueueEntry[]> = {
    'standard:gencon26': [], 'classic:gencon26': [], 'standard:jumpfesta27': [], 'classic:jumpfesta27': [],
  };
  private readonly codeFn: () => string;

  constructor(codeFn: () => string = generateRoomCode) {
    this.codeFn = codeFn;
  }

  private keyOf(format: Format, ruleset: Ruleset = 'gencon26'): QueueKey {
    return `${format}:${ruleset}`;
  }

  waitingCount(format: Format, ruleset: Ruleset = 'gencon26'): number {
    return this.queues[this.keyOf(format, ruleset)].length;
  }

  enqueue(entry: QueueEntry): { matched: true; roomCode: string } | { matched: false; waiting: number } {
    // Remove any stale entry for the same socket id or clientId so a player never matches themselves.
    this.remove(entry.id, false);
    for (const k of QUEUE_KEYS) {
      const idx = this.queues[k].findIndex((e) => e.clientId === entry.clientId);
      if (idx >= 0) this.queues[k].splice(idx, 1);
    }

    const key = this.keyOf(entry.format, entry.ruleset ?? 'gencon26');
    const q = this.queues[key];
    if (q.length > 0) {
      const opp = q.shift()!;
      const roomCode = this.codeFn();
      opp.send({ type: 'matched', roomCode });
      entry.send({ type: 'matched', roomCode });
      this.broadcastWaiting(key);
      return { matched: true, roomCode };
    }

    q.push(entry);
    this.broadcastWaiting(key);
    return { matched: false, waiting: q.length };
  }

  remove(id: string, notify = true): boolean {
    for (const k of QUEUE_KEYS) {
      const idx = this.queues[k].findIndex((e) => e.id === id);
      if (idx >= 0) {
        this.queues[k].splice(idx, 1);
        if (notify) this.broadcastWaiting(k);
        return true;
      }
    }
    return false;
  }

  /** Removes entries whose socket is no longer open. */
  prune(): void {
    for (const k of QUEUE_KEYS) {
      this.queues[k] = this.queues[k].filter((e) => !e.alive || e.alive());
    }
  }

  listOpen(exceptUserId?: string): OpenQueueEntry[] {
    this.prune();
    return QUEUE_KEYS.flatMap((k) => this.queues[k])
      .filter((e) => !exceptUserId || e.userId !== exceptUserId)
      .sort((a, b) => (a.queuedAt ?? 0) - (b.queuedAt ?? 0))
      .map((e) => ({
        id: e.id,
        username: e.username ?? 'Shinobi',
        role: e.isDev ? 'admin' : 'player',
        isDev: e.isDev === true,
        elo: e.elo ?? 1000,
        format: e.format === 'classic' ? 'classic' : 'vanilla',
        rulings: e.ruleset ?? 'gencon26',
        queuedAt: e.queuedAt ?? 0,
      }));
  }

  /** Pairs `entry` directly with the waiting entry `targetId`. Never falls back to normal FIFO matching. */
  joinTarget(entry: QueueEntry, targetId: string): { ok: true; roomCode: string } | { ok: false; error: string } {
    this.prune();
    let target: QueueEntry | undefined;
    for (const k of QUEUE_KEYS) target ??= this.queues[k].find((e) => e.id === targetId);
    if (!target) return { ok: false, error: 'That player is no longer waiting in the queue' };
    if (target.id === entry.id || target.clientId === entry.clientId || (entry.userId && target.userId === entry.userId)) {
      return { ok: false, error: 'You cannot join your own queue' };
    }
    if (target.format !== entry.format || (target.ruleset ?? 'gencon26') !== (entry.ruleset ?? 'gencon26')) {
      return { ok: false, error: 'Format and Rulings must match to join this game' };
    }
    this.remove(entry.id, false);
    for (const k of QUEUE_KEYS) {
      const idx = this.queues[k].findIndex((e) => e.clientId === entry.clientId);
      if (idx >= 0) this.queues[k].splice(idx, 1);
    }
    this.remove(target.id, false);
    const roomCode = this.codeFn();
    target.send({ type: 'matched', roomCode });
    entry.send({ type: 'matched', roomCode });
    return { ok: true, roomCode };
  }

  getWaitingCount(): number {
    return QUEUE_KEYS.reduce((n, k) => n + this.queues[k].length, 0);
  }

  private broadcastWaiting(key: QueueKey): void {
    const q = this.queues[key];
    for (const e of q) e.send({ type: 'queued', waiting: q.length });
  }
}

/** Thin Cloudflare Durable Object wrapper around MatchmakerQueue. */
export class MatchmakerDO {
  private readonly queue = new MatchmakerQueue();
  private nextId = 1;

  constructor(_state: CfDurableObjectState, _env: Env) {}

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === 'GET' && url.pathname === '/internal/stats') {
      return new Response(JSON.stringify({ queueWaiting: this.queue.getWaitingCount() }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (request.method === 'GET' && url.pathname === '/internal/queues') {
      return new Response(JSON.stringify({ queues: this.queue.listOpen(url.searchParams.get('except') ?? undefined), queuedCount: this.queue.getWaitingCount() }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }

    const [client, server] = createWebSocketPair();
    server.accept();
    const id = 'q-' + this.nextId++;
    const eloHeader = Number(request.headers.get('X-User-Elo'));
    let open = true;
    const profile = {
      userId: request.headers.get('X-User-Id') || undefined,
      username: request.headers.get('X-User-Name') || undefined,
      isDev: request.headers.get('X-User-Dev') === '1',
      elo: Number.isFinite(eloHeader) && request.headers.get('X-User-Elo') ? eloHeader : 1000,
    };
    const send = (msg: ServerMessage) => {
      try { server.send(JSON.stringify(msg)); } catch { /* socket closed */ }
    };

    server.addEventListener('message', (ev) => {
      if (typeof ev.data !== 'string') return;
      let msg: ClientMessage;
      try { msg = JSON.parse(ev.data) as ClientMessage; }
      catch { send({ type: 'error', message: 'Invalid JSON' }); return; }

      if (msg.type === 'ping') { send({ type: 'pong' }); return; }
      if (msg.type === 'leave_queue') { this.queue.remove(id); return; }
      if (msg.type === 'join_queue') {
        const clientId = typeof msg.clientId === 'string' ? msg.clientId.trim().slice(0, 64) : '';
        if (!clientId) { send({ type: 'error', message: 'Missing clientId' }); return; }
        const check = resolveAndValidateDeck(msg.deck);
        if (!check.ok) { send({ type: 'error', message: 'Invalid deck: ' + check.errors[0] }); return; }
        const entry: QueueEntry = {
          id, clientId, format: check.format, ruleset: check.ruleset, send, ...profile,
          queuedAt: Date.now(), alive: () => open,
        };
        const target = typeof msg.targetQueueId === 'string' ? msg.targetQueueId.trim().slice(0, 32) : '';
        if (target) {
          const res = this.queue.joinTarget(entry, target);
          if (!res.ok) send({ type: 'error', message: res.error });
          return;
        }
        this.queue.enqueue(entry);
      }
    });

    const onClose = () => { open = false; this.queue.remove(id); };
    server.addEventListener('close', onClose);
    server.addEventListener('error', onClose);

    return webSocketResponse(client);
  }
}
