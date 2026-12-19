// FIFO Quick Match queue (pure, testable) + thin Cloudflare Durable Object wrapper.
import type { Format } from '../../engine/types';
import { createWebSocketPair, webSocketResponse, type CfDurableObjectState, type CfWebSocket, type Env } from './cf-types';
import { resolveAndValidateDeck } from './deck';
import type { ClientMessage, ServerMessage } from './protocol';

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
  send: (msg: ServerMessage) => void;
}

export class MatchmakerQueue {
  private queues: Record<Format, QueueEntry[]> = { standard: [], classic: [] };
  private readonly codeFn: () => string;

  constructor(codeFn: () => string = generateRoomCode) {
    this.codeFn = codeFn;
  }

  waitingCount(format: Format): number {
    return this.queues[format].length;
  }

  enqueue(entry: QueueEntry): { matched: true; roomCode: string } | { matched: false; waiting: number } {
    // Remove any stale entry for the same socket id or clientId so a player never matches themselves.
    this.remove(entry.id, false);
    for (const f of ['standard', 'classic'] as const) {
      const idx = this.queues[f].findIndex((e) => e.clientId === entry.clientId);
      if (idx >= 0) this.queues[f].splice(idx, 1);
    }

    const q = this.queues[entry.format];
    if (q.length > 0) {
      const opp = q.shift()!;
      const roomCode = this.codeFn();
      opp.send({ type: 'matched', roomCode });
      entry.send({ type: 'matched', roomCode });
      this.broadcastWaiting(entry.format);
      return { matched: true, roomCode };
    }

    q.push(entry);
    this.broadcastWaiting(entry.format);
    return { matched: false, waiting: q.length };
  }

  remove(id: string, notify = true): boolean {
    for (const f of ['standard', 'classic'] as const) {
      const idx = this.queues[f].findIndex((e) => e.id === id);
      if (idx >= 0) {
        this.queues[f].splice(idx, 1);
        if (notify) this.broadcastWaiting(f);
        return true;
      }
    }
    return false;
  }

  getWaitingCount(): number {
    return this.queues.standard.length + this.queues.classic.length;
  }

  private broadcastWaiting(format: Format): void {
    const q = this.queues[format];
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
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }

    const [client, server] = createWebSocketPair();
    server.accept();
    const id = 'q-' + this.nextId++;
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
        this.queue.enqueue({ id, clientId, format: check.format, send });
      }
    });

    const onClose = () => { this.queue.remove(id); };
    server.addEventListener('close', onClose);
    server.addEventListener('error', onClose);

    return webSocketResponse(client);
  }
}
