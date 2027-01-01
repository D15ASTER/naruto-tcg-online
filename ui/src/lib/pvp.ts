// Online PvP WebSocket client for Cloudflare Workers + Durable Objects.
import type { Action, Ruleset } from '../../../engine';
import type { StarterDeck } from '../../../data/starter-decks';
import type { ClientMessage, DeckPayload, EmoteId, PlayerCosmetics, Seat, ServerMessage } from '../../../server/src/protocol';
import { EMOTE_IDS, REDACTED_CARD_ID, seatToPlayer } from '../../../server/src/protocol';
import type { Cosmetics } from './art';
import { deviceQuery, getSessionToken } from './auth';

export { EMOTE_IDS, REDACTED_CARD_ID, seatToPlayer, type EmoteId, type Seat, type PlayerCosmetics, type ServerMessage };

const NAME_KEY = 'naruto_tcg_player_name';
const CLIENT_ID_KEY = 'naruto_tcg_client_id';
const URL_OVERRIDE_KEY = 'naruto_tcg_pvp_url';
const ACTIVE_PVP_KEY = 'naruto_tcg_active_pvp_v1';
const ACTIVE_PVP_TTL_MS = 20 * 60_000;

export interface ActivePvpResume {
  roomCode: string;
  name: string;
  deck: DeckPayload;
  cosmetics: PlayerCosmetics;
  savedAt: number;
}

export function saveActivePvpSession(data: Omit<ActivePvpResume, 'savedAt'>): void {
  const payload = JSON.stringify({ ...data, savedAt: Date.now() });
  try { sessionStorage.setItem(ACTIVE_PVP_KEY, payload); } catch { /* private mode */ }
  try { localStorage.setItem(ACTIVE_PVP_KEY, payload); } catch { /* private mode */ }
}

export function loadActivePvpSession(): ActivePvpResume | null {
  for (const store of [() => sessionStorage.getItem(ACTIVE_PVP_KEY), () => localStorage.getItem(ACTIVE_PVP_KEY)]) {
    try {
      const raw = store();
      if (!raw) continue;
      const parsed = JSON.parse(raw) as ActivePvpResume;
      if (!parsed || typeof parsed.roomCode !== 'string' || parsed.roomCode.length !== 4 || !parsed.deck) continue;
      if (Date.now() - (parsed.savedAt ?? 0) > ACTIVE_PVP_TTL_MS) { clearActivePvpSession(); return null; }
      return parsed;
    } catch { /* ignore */ }
  }
  return null;
}

export function clearActivePvpSession(): void {
  try { sessionStorage.removeItem(ACTIVE_PVP_KEY); } catch { /* ignore */ }
  try { localStorage.removeItem(ACTIVE_PVP_KEY); } catch { /* ignore */ }
}

export type PvpStateMsg = Extract<ServerMessage, { type: 'state' }>;

export interface PvpEmoteEvent { from: string; seat: Seat; emoteId: EmoteId; at: number }

export interface PvpSession {
  status: 'idle' | 'queuing' | 'waiting_room' | 'connecting' | 'playing';
  roomCode: string | null;
  waiting: number;
  stateMsg: PvpStateMsg | null;
  error: string | null;
  lastEmote?: PvpEmoteEvent | null;
}

export const INITIAL_PVP_SESSION: PvpSession = {
  status: 'idle',
  roomCode: null,
  waiting: 0,
  stateMsg: null,
  error: null,
};

export function getPvpServerUrl(): string {
  try {
    const override = localStorage.getItem(URL_OVERRIDE_KEY)?.trim();
    if (override) return override.replace(/\/+$/, '');
  } catch { /* private mode */ }
  return (import.meta.env.VITE_PVP_SERVER_URL ?? '').trim().replace(/\/+$/, '');
}

export const isPvpConfigured = (): boolean => getPvpServerUrl().length > 0;

export function getClientId(): string {
  try {
    const existing = sessionStorage.getItem(CLIENT_ID_KEY);
    if (existing) return existing;
    const id = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : 'c-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
    sessionStorage.setItem(CLIENT_ID_KEY, id);
    return id;
  } catch {
    return 'c-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }
}

export function loadPlayerName(): string {
  try {
    const v = localStorage.getItem(NAME_KEY)?.trim();
    return v && v.length > 0 ? v.slice(0, 24) : 'Shinobi';
  } catch { return 'Shinobi'; }
}

export function savePlayerName(name: string): void {
  try { localStorage.setItem(NAME_KEY, name.trim().slice(0, 24) || 'Shinobi'); } catch { /* private mode */ }
}

export function deckToPayload(d: StarterDeck, ruleset: Ruleset = 'gencon26'): DeckPayload {
  return { format: d.format, ruleset, leaderId: d.leaderId, counts: d.counts, summonCardId: d.summonCardId, chakraIds: d.chakraIds };
}

export function cosmeticsToPayload(c: Cosmetics): PlayerCosmetics {
  return { summon: c.summon, chakra: c.chakra, sleeve: c.sleeve, cardSkins: c.cardSkins, playmat: c.playmat };
}

export function inviteUrl(code: string): string {
  const u = new URL(location.href);
  u.search = '?room=' + encodeURIComponent(code.toUpperCase());
  u.hash = '';
  return u.toString();
}

export function initialRoomParam(): string | null {
  const raw = new URLSearchParams(location.search).get('room')?.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return raw && raw.length === 4 ? raw : null;
}

function toWsBase(httpBase: string): string {
  if (httpBase.startsWith('https://')) return 'wss://' + httpBase.slice(8);
  if (httpBase.startsWith('http://')) return 'ws://' + httpBase.slice(7);
  return httpBase;
}

export async function createPrivateRoom(): Promise<string> {
  const base = getPvpServerUrl();
  if (!base) throw new Error('Online PvP server is not configured yet');
  const token = getSessionToken();
  if (!token) throw new Error('Sign in to create a Private Room');
  const res = await fetch(base + '/api/rooms', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token },
  });
  const data = (await res.json().catch(() => ({}))) as { code?: string; error?: string };
  if (!res.ok) throw new Error(data.error || 'Could not create room (' + res.status + ')');
  if (!data.code) throw new Error('Invalid room response');
  return data.code;
}

interface JoinOpts { name: string; deck: DeckPayload; cosmetics: PlayerCosmetics }

export interface OpenQueue {
  id: string;
  username: string;
  role?: string;
  isDev?: boolean;
  elo: number;
  format: 'vanilla' | 'classic';
  rulings: Ruleset;
  queuedAt: number;
}

export interface LobbyInfo { queues: OpenQueue[]; queuedCount: number | null; onlineCount: number | null }

/** Open Queues plus live counts, from the one existing /api/queues poll. Empty/null when the Worker is older or unreachable. */
export async function fetchLobby(): Promise<LobbyInfo> {
  const empty: LobbyInfo = { queues: [], queuedCount: null, onlineCount: null };
  const base = getPvpServerUrl();
  const token = getSessionToken();
  if (!base || !token) return empty;
  try {
    const res = await fetch(base + '/api/queues', { headers: { Authorization: 'Bearer ' + token }, cache: 'no-store' });
    if (!res.ok) return empty;
    const data = (await res.json()) as { queues?: OpenQueue[]; queuedCount?: number; onlineCount?: number };
    const queues = Array.isArray(data.queues) ? data.queues : [];
    return {
      queues,
      queuedCount: typeof data.queuedCount === 'number' ? data.queuedCount : queues.length,
      onlineCount: typeof data.onlineCount === 'number' ? data.onlineCount : null,
    };
  } catch {
    return empty;
  }
}

export class PvpClient {
  private ws: WebSocket | null = null;
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private reconnectAttempts = 0;
  private intentionalClose = false;
  private lastRoom: { code: string; opts: JoinOpts } | null = null;
  private session: PvpSession = { ...INITIAL_PVP_SESSION };
  private readonly onChange: (s: PvpSession) => void;

  constructor(onChange: (s: PvpSession) => void) {
    this.onChange = onChange;
  }

  private emit(patch: Partial<PvpSession>): void {
    this.session = { ...this.session, ...patch };
    this.onChange(this.session);
  }

  private clearTimers(): void {
    if (this.pingTimer !== null) { clearInterval(this.pingTimer); this.pingTimer = null; }
    if (this.reconnectTimer !== null) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
  }

  private closeSocket(): void {
    this.clearTimers();
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onclose = null;
      this.ws.onerror = null;
      try { this.ws.close(); } catch { /* ignore */ }
      this.ws = null;
    }
  }

  private send(msg: ClientMessage): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  private startHeartbeat(): void {
    this.pingTimer = window.setInterval(() => this.send({ type: 'ping' }), 25_000);
  }

  joinQueue(opts: JoinOpts, targetQueueId?: string): void {
    const base = getPvpServerUrl();
    if (!base) { this.emit({ error: 'Online PvP server is not configured yet' }); return; }
    this.disconnect(false);
    this.intentionalClose = false;
    this.lastRoom = null;
    this.emit({ status: 'queuing', roomCode: null, waiting: 1, stateMsg: null, error: null });

    const token = getSessionToken();
    if (!token) { this.emit({ status: 'idle', error: 'Sign in required for Online PvP' }); return; }
    const ws = new WebSocket(toWsBase(base) + '/ws/queue?token=' + encodeURIComponent(token) + '&' + deviceQuery());
    this.ws = ws;
    ws.onopen = () => {
      this.startHeartbeat();
      this.send({ type: 'join_queue', name: opts.name, deck: opts.deck, cosmetics: opts.cosmetics, clientId: getClientId(), targetQueueId });
    };
    ws.onmessage = (ev) => {
      const msg = this.parse(ev.data);
      if (!msg) return;
      if (msg.type === 'queued') this.emit({ status: 'queuing', waiting: msg.waiting, error: null });
      else if (msg.type === 'matched') this.joinRoom(msg.roomCode, opts);
      else if (msg.type === 'error') this.emit({ status: 'idle', error: msg.message });
    };
    ws.onerror = () => {
      if (!this.intentionalClose) this.emit({ status: 'idle', error: 'Could not reach PvP server' });
    };
    ws.onclose = () => {
      this.clearTimers();
      if (!this.intentionalClose && this.session.status === 'queuing') {
        this.emit({ status: 'idle', error: 'Disconnected from matchmaking queue' });
      }
    };
  }

  leaveQueue(): void {
    this.send({ type: 'leave_queue' });
    this.disconnect();
  }

  joinRoom(rawCode: string, opts: JoinOpts): void {
    const base = getPvpServerUrl();
    if (!base) { this.emit({ error: 'Online PvP server is not configured yet' }); return; }
    const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length !== 4) { this.emit({ error: 'Enter a 4-character room code' }); return; }

    this.closeSocket();
    this.intentionalClose = false;
    this.lastRoom = { code, opts };
    this.emit({ status: 'connecting', roomCode: code, error: null });

    const token = getSessionToken();
    if (!token) { this.emit({ status: 'idle', error: 'Sign in required for Online PvP' }); return; }
    const ws = new WebSocket(toWsBase(base) + '/ws/room/' + encodeURIComponent(code) + '?token=' + encodeURIComponent(token) + '&' + deviceQuery());
    this.ws = ws;
    ws.onopen = () => {
      this.reconnectAttempts = 0;
      this.startHeartbeat();
      this.send({ type: 'join_room', code, name: opts.name, deck: opts.deck, cosmetics: opts.cosmetics, clientId: getClientId() });
    };
    ws.onmessage = (ev) => {
      const msg = this.parse(ev.data);
      if (!msg) return;
      if (msg.type === 'room_waiting') {
        if (this.lastRoom) saveActivePvpSession({ roomCode: msg.roomCode, ...this.lastRoom.opts });
        this.emit({ status: 'waiting_room', roomCode: msg.roomCode, error: null });
      } else if (msg.type === 'state') {
        if (this.lastRoom) saveActivePvpSession({ roomCode: msg.roomCode, ...this.lastRoom.opts });
        this.emit({ status: 'playing', roomCode: msg.roomCode, stateMsg: msg, error: null });
      } else if (msg.type === 'emote') {
        this.emit({ lastEmote: { from: msg.from, seat: msg.seat, emoteId: msg.emoteId, at: Date.now() } });
      } else if (msg.type === 'error') {
        this.emit({ error: msg.message, ...(this.session.status === 'connecting' ? { status: 'idle' } : {}) });
      }
    };
    ws.onerror = () => {
      if (!this.intentionalClose && !this.session.stateMsg) {
        this.emit({ status: 'idle', error: 'Could not connect to room ' + code });
      }
    };
    ws.onclose = () => {
      this.clearTimers();
      if (this.intentionalClose || !this.lastRoom) return;
      // Auto-reconnect on transient mobile drops (e.g. Safari app switch).
      if (this.session.stateMsg && this.reconnectAttempts < 5) {
        this.reconnectAttempts += 1;
        const delay = Math.min(4000, 600 * this.reconnectAttempts);
        const target = this.lastRoom;
        this.reconnectTimer = window.setTimeout(() => this.joinRoom(target.code, target.opts), delay);
      } else if (this.session.status === 'connecting' || this.session.status === 'waiting_room') {
        this.emit({ status: 'idle', error: 'Disconnected from room' });
      }
    };
  }

  sendAction(action: Action): void { this.send({ type: 'action', action }); }
  /** Sends the original 'rematch' type so rematch keeps working even before the Worker (which also accepts 'request_rematch') is redeployed. */
  sendRematch(): void { this.send({ type: 'rematch' }); }
  sendResign(): void { this.send({ type: 'resign' }); }
  sendEmote(emoteId: EmoteId): void { this.send({ type: 'emote', emoteId }); }

  disconnect(reset = true): void {
    this.intentionalClose = true;
    this.lastRoom = null;
    this.reconnectAttempts = 0;
    this.closeSocket();
    if (reset) {
      this.session = { ...INITIAL_PVP_SESSION };
      this.onChange(this.session);
    }
  }

  private parse(data: unknown): ServerMessage | null {
    if (typeof data !== 'string') return null;
    try { return JSON.parse(data) as ServerMessage; }
    catch { return null; }
  }
}
