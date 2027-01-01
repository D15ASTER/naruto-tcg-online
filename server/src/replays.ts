import type { Action, DeckList, Format, PlayerId, Ruleset } from '../../engine';
import type { CfD1Database, Env } from './cf-types';
import { authenticateRequest } from './auth';
import type { PlayerCosmetics } from './protocol';

export const ENGINE_VERSION = 'af948fe';
const MAX_REPLAY_JSON_BYTES = 131_072; // 128 KB uncompressed cap
const MAX_REPLAY_ACTIONS = 1000;
const VALID_DIFFICULTIES = new Set(['casual', 'standard', 'jonin', 'sannin', 'kage']);

export interface ReplayData {
  v: 1;
  engineVersion: string;
  mode: 'pvp' | 'solo';
  format: Format;
  ruleset: Ruleset;
  seed: number;
  rps: boolean;
  first?: PlayerId;
  difficulty?: string | null;
  names: { p1: string; p2: string };
  decks: { p1: DeckList; p2: DeckList };
  cosmetics?: { p1?: Partial<PlayerCosmetics>; p2?: Partial<PlayerCosmetics> };
  actions: Action[];
  winner?: PlayerId | null;
  endReason?: string | null;
}

let replaysTableReady = false;
export async function ensureMatchReplaysTable(db: CfD1Database): Promise<void> {
  if (replaysTableReady) return;
  await db.batch([
    db.prepare(
      `CREATE TABLE IF NOT EXISTS match_replays (
        id TEXT PRIMARY KEY,
        match_id TEXT UNIQUE,
        mode TEXT NOT NULL,
        format TEXT NOT NULL,
        ruleset TEXT NOT NULL,
        difficulty TEXT,
        p1_user_id TEXT,
        p1_name TEXT NOT NULL,
        p2_user_id TEXT,
        p2_name TEXT NOT NULL,
        winner_seat INTEGER,
        winner_user_id TEXT,
        reason TEXT,
        engine_version TEXT NOT NULL,
        action_count INTEGER NOT NULL DEFAULT 0,
        encoding TEXT NOT NULL DEFAULT 'json',
        payload TEXT NOT NULL,
        size_bytes INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      )`,
    ),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_match_replays_p1 ON match_replays(p1_user_id, created_at DESC)'),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_match_replays_p2 ON match_replays(p2_user_id, created_at DESC)'),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_match_replays_match ON match_replays(match_id)'),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_match_replays_created ON match_replays(created_at DESC)'),
  ]);
  replaysTableReady = true;
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function encodeReplayPayload(rawJson: string): Promise<{ encoding: 'gzip-b64' | 'json'; payload: string; sizeBytes: number }> {
  if (typeof CompressionStream === 'function') {
    try {
      const cs = new CompressionStream('gzip');
      const writer = cs.writable.getWriter();
      await writer.write(new TextEncoder().encode(rawJson));
      await writer.close();
      const buf = await new Response(cs.readable).arrayBuffer();
      const b64 = bytesToBase64(new Uint8Array(buf));
      return { encoding: 'gzip-b64', payload: b64, sizeBytes: b64.length };
    } catch { /* fall back to plain JSON */ }
  }
  return { encoding: 'json', payload: rawJson, sizeBytes: rawJson.length };
}

export async function decodeReplayPayload(encoding: string, payload: string): Promise<ReplayData> {
  if (encoding === 'gzip-b64') {
    const ds = new DecompressionStream('gzip');
    const writer = ds.writable.getWriter();
    await writer.write(base64ToBytes(payload));
    await writer.close();
    const text = await new Response(ds.readable).text();
    return JSON.parse(text) as ReplayData;
  }
  return JSON.parse(payload) as ReplayData;
}

function sanitizeDeck(raw: unknown): DeckList | null {
  if (!raw || typeof raw !== 'object') return null;
  const d = raw as Record<string, unknown>;
  if (typeof d.leaderId !== 'string' || d.leaderId.length === 0 || d.leaderId.length > 32) return null;
  if (!Array.isArray(d.cardIds) || d.cardIds.length < 10 || d.cardIds.length > 60) return null;
  const cardIds: string[] = [];
  for (const id of d.cardIds) {
    if (typeof id !== 'string' || id.length === 0 || id.length > 32) return null;
    cardIds.push(id);
  }
  const summonCardId = typeof d.summonCardId === 'string' && d.summonCardId.length <= 32 ? d.summonCardId : 'S-001';
  const chakraIds = Array.isArray(d.chakraIds)
    ? d.chakraIds.filter((c): c is string => typeof c === 'string' && c.length <= 32).slice(0, 10)
    : undefined;
  return { leaderId: d.leaderId, cardIds, summonCardId, ...(chakraIds?.length ? { chakraIds } : {}) };
}

function sanitizeCosmeticsObj(raw: unknown): Partial<PlayerCosmetics> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const c = raw as Record<string, unknown>;
  const out: Partial<PlayerCosmetics> = {};
  for (const k of ['sleeve', 'playmat', 'summon', 'chakra'] as const) {
    if (typeof c[k] === 'string' && c[k].length <= 64) out[k] = c[k] as string;
  }
  if (c.cardSkins && typeof c.cardSkins === 'object' && !Array.isArray(c.cardSkins)) {
    const skins: Record<string, string> = {};
    let n = 0;
    for (const [k, v] of Object.entries(c.cardSkins as Record<string, unknown>)) {
      if (n >= 40) break;
      if (typeof k === 'string' && k.length <= 32 && typeof v === 'string' && v.length <= 64) {
        skins[k] = v;
        n++;
      }
    }
    if (n > 0) out.cardSkins = skins;
  }
  return Object.keys(out).length ? out : undefined;
}

export async function recordMatchReplay(
  db: CfD1Database,
  opts: {
    id?: string;
    matchId: string | null;
    p1UserId: string | null;
    p2UserId: string | null;
    winnerSeat: number | null;
    winnerUserId: string | null;
    reason: string | null;
    replay: ReplayData;
  },
): Promise<{ id: string; sizeBytes: number } | null> {
  const rawJson = JSON.stringify(opts.replay);
  if (rawJson.length > MAX_REPLAY_JSON_BYTES || opts.replay.actions.length > MAX_REPLAY_ACTIONS) return null;
  await ensureMatchReplaysTable(db);
  const { encoding, payload, sizeBytes } = await encodeReplayPayload(rawJson);
  const id = opts.id || crypto.randomUUID();
  const now = Date.now();
  await db
    .prepare(
      `INSERT OR IGNORE INTO match_replays
        (id, match_id, mode, format, ruleset, difficulty, p1_user_id, p1_name, p2_user_id, p2_name,
         winner_seat, winner_user_id, reason, engine_version, action_count, encoding, payload, size_bytes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      id,
      opts.matchId,
      opts.replay.mode,
      opts.replay.format,
      opts.replay.ruleset,
      opts.replay.difficulty ?? null,
      opts.p1UserId,
      opts.replay.names.p1.slice(0, 32),
      opts.p2UserId,
      opts.replay.names.p2.slice(0, 32),
      opts.winnerSeat,
      opts.winnerUserId,
      opts.reason,
      opts.replay.engineVersion.slice(0, 32),
      opts.replay.actions.length,
      encoding,
      payload,
      sizeBytes,
      now,
    )
    .run();
  return { id, sizeBytes };
}

export async function handleSaveSoloReplay(
  request: Request,
  env: Env,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const auth = await authenticateRequest(env, request, { touchLastSeen: false });
  if (!auth.ok) return { status: auth.status, body: { error: auth.error } };

  const lenHeader = Number(request.headers.get('content-length') ?? '0');
  if (lenHeader > MAX_REPLAY_JSON_BYTES + 4096) {
    return { status: 413, body: { error: 'Replay payload too large' } };
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return { status: 400, body: { error: 'Invalid JSON body' } };
  }

  const id = typeof body.id === 'string' && /^[a-zA-Z0-9_-]{8,64}$/.test(body.id) ? body.id : crypto.randomUUID();
  const format: Format = body.format === 'classic' ? 'classic' : body.format === 'standard' ? 'standard' : 'standard';
  const ruleset: Ruleset = body.ruleset === 'jumpfesta27' ? 'jumpfesta27' : 'gencon26';
  const seed = typeof body.seed === 'number' && Number.isFinite(body.seed) ? Math.floor(body.seed) : null;
  if (seed === null) return { status: 400, body: { error: 'Invalid seed' } };
  const rps = body.rps === true;
  const first: PlayerId | undefined = body.first === 'p1' || body.first === 'p2' ? body.first : undefined;
  const difficulty = typeof body.difficulty === 'string' && VALID_DIFFICULTIES.has(body.difficulty) ? body.difficulty : 'standard';
  const decksRaw = body.decks as Record<string, unknown> | undefined;
  const p1Deck = sanitizeDeck(decksRaw?.p1);
  const p2Deck = sanitizeDeck(decksRaw?.p2);
  if (!p1Deck || !p2Deck) return { status: 400, body: { error: 'Invalid decks' } };

  if (!Array.isArray(body.actions) || body.actions.length > MAX_REPLAY_ACTIONS) {
    return { status: 400, body: { error: 'Invalid actions list' } };
  }
  const actions: Action[] = [];
  for (const a of body.actions) {
    if (!a || typeof a !== 'object' || typeof (a as Record<string, unknown>).type !== 'string') {
      return { status: 400, body: { error: 'Invalid action entry' } };
    }
    actions.push(a as Action);
  }

  const winner: PlayerId | null = body.winner === 'p1' || body.winner === 'p2' ? body.winner : null;
  const endReason = typeof body.endReason === 'string' ? body.endReason.slice(0, 32) : 'win';
  const engineVersion = typeof body.engineVersion === 'string' && body.engineVersion.length <= 32 ? body.engineVersion : ENGINE_VERSION;
  const cosRaw = body.cosmetics as Record<string, unknown> | undefined;
  const p1Cos = sanitizeCosmeticsObj(cosRaw?.p1);
  const p2Cos = sanitizeCosmeticsObj(cosRaw?.p2);

  const replay: ReplayData = {
    v: 1,
    engineVersion,
    mode: 'solo',
    format,
    ruleset,
    seed,
    rps,
    ...(first ? { first } : {}),
    difficulty,
    names: { p1: auth.user.username, p2: 'AI' },
    decks: { p1: p1Deck, p2: p2Deck },
    ...(p1Cos || p2Cos ? { cosmetics: { ...(p1Cos ? { p1: p1Cos } : {}), ...(p2Cos ? { p2: p2Cos } : {}) } } : {}),
    actions,
    winner,
    endReason,
  };

  const rawJson = JSON.stringify(replay);
  if (rawJson.length > MAX_REPLAY_JSON_BYTES) {
    return { status: 413, body: { error: 'Replay payload exceeds size limit' } };
  }

  const saved = await recordMatchReplay(env.DB, {
    id,
    matchId: null,
    p1UserId: auth.user.id,
    p2UserId: null,
    winnerSeat: winner === 'p1' ? 0 : winner === 'p2' ? 1 : null,
    winnerUserId: winner === 'p1' ? auth.user.id : null,
    reason: endReason,
    replay,
  });

  if (!saved) return { status: 413, body: { error: 'Replay payload exceeds size limit' } };
  return { status: 201, body: { ok: true, id: saved.id, sizeBytes: saved.sizeBytes } };
}

export async function handleGetReplay(
  request: Request,
  env: Env,
  replayId: string,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const auth = await authenticateRequest(env, request, { touchLastSeen: false });
  if (!auth.ok) return { status: auth.status, body: { error: auth.error } };
  if (!replayId || replayId.length > 80) return { status: 400, body: { error: 'Invalid replay id' } };

  await ensureMatchReplaysTable(env.DB);
  const row = await env.DB.prepare(
    `SELECT id, match_id, mode, format, ruleset, difficulty, p1_user_id, p1_name, p2_user_id, p2_name,
            winner_seat, winner_user_id, reason, engine_version, action_count, encoding, payload, size_bytes, created_at
     FROM match_replays
     WHERE id = ? OR match_id = ?
     LIMIT 1`,
  )
    .bind(replayId, replayId)
    .first<{
      id: string;
      match_id: string | null;
      mode: 'pvp' | 'solo';
      format: Format;
      ruleset: Ruleset;
      difficulty: string | null;
      p1_user_id: string | null;
      p1_name: string;
      p2_user_id: string | null;
      p2_name: string;
      winner_seat: number | null;
      winner_user_id: string | null;
      reason: string | null;
      engine_version: string;
      action_count: number;
      encoding: string;
      payload: string;
      size_bytes: number;
      created_at: number;
    }>();

  if (!row) return { status: 404, body: { error: 'Replay not found' } };

  const isAdmin = auth.user.role === 'admin';
  const isParticipant = row.p1_user_id === auth.user.id || row.p2_user_id === auth.user.id;
  if (!isAdmin && !isParticipant) {
    return { status: 403, body: { error: 'You can only view replays of matches you played' } };
  }

  let replay: ReplayData;
  try {
    replay = await decodeReplayPayload(row.encoding, row.payload);
  } catch {
    return { status: 500, body: { error: 'Failed to decode replay payload' } };
  }

  return {
    status: 200,
    body: {
      meta: {
        id: row.id,
        matchId: row.match_id,
        mode: row.mode,
        format: row.format,
        ruleset: row.ruleset,
        difficulty: row.difficulty,
        p1UserId: row.p1_user_id,
        p1Name: row.p1_name,
        p2UserId: row.p2_user_id,
        p2Name: row.p2_name,
        winnerSeat: row.winner_seat,
        winnerUserId: row.winner_user_id,
        reason: row.reason,
        engineVersion: row.engine_version,
        actionCount: row.action_count,
        sizeBytes: row.size_bytes,
        createdAt: row.created_at,
      },
      replay,
    },
  };
}
