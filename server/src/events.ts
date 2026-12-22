// Admin-created cosmetic reward events (Create & Manage Events) stored in D1 `events`.
import type { CfD1Database, Env } from './cf-types';

type Out = { status: number; body: Record<string, unknown> };

export const EVENT_REWARD_TYPES = ['leader_skin', 'sleeve', 'cover'] as const;
export const EVENT_CONDITION_TYPES = ['red_wins', 'blue_wins', 'total_wins', 'matches_played', 'referrals', 'new_player', 'free'] as const;
const NUMERIC_CONDITIONS = new Set(['red_wins', 'blue_wins', 'total_wins', 'matches_played', 'referrals']);

interface EventRow {
  id: string; title: string; description: string;
  reward_type: string; reward_id: string; reward_label: string;
  condition_type: string; condition_target: number;
  starts_at: string | null; ends_at: string | null;
  show_popup: number; status: string; pushed_at: string | null;
  created_at: string; updated_at: string;
}

const COLS = 'id, title, description, reward_type, reward_id, reward_label, condition_type, condition_target, starts_at, ends_at, show_popup, status, pushed_at, created_at, updated_at';

const eventOut = (r: EventRow) => ({
  id: r.id, title: r.title, description: r.description,
  rewardType: r.reward_type, rewardId: r.reward_id, rewardLabel: r.reward_label,
  conditionType: r.condition_type, conditionTarget: Number(r.condition_target ?? 0),
  startsAt: r.starts_at ?? null, endsAt: r.ends_at ?? null,
  showPopup: Number(r.show_popup) === 1, status: r.status === 'live' ? 'live' : 'draft',
  pushedAt: r.pushed_at ?? null, createdAt: r.created_at, updatedAt: r.updated_at,
});

let eventsReady: Promise<void> | null = null;
/** Creates the events table if the live D1 has not been migrated yet. Runs once per isolate. */
export function ensureEventsTable(db: CfD1Database): Promise<void> {
  eventsReady ??= db.prepare(`CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL,
    reward_type TEXT NOT NULL, reward_id TEXT NOT NULL, reward_label TEXT NOT NULL,
    condition_type TEXT NOT NULL, condition_target INTEGER NOT NULL DEFAULT 0,
    starts_at TEXT, ends_at TEXT, show_popup INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'draft', pushed_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`).run().then(() => undefined)
    .catch(() => { eventsReady = null; });
  return eventsReady;
}

const bad = (error: string, status = 400): Out => ({ status, body: { error } });

function isoOrNull(v: unknown, field: string): { ok: true; value: string | null } | { ok: false; error: string } {
  if (v === null || v === undefined || v === '') return { ok: true, value: null };
  if (typeof v !== 'string') return { ok: false, error: field + ' must be an ISO date or null' };
  const t = Date.parse(v);
  if (Number.isNaN(t)) return { ok: false, error: field + ' must be a valid date' };
  return { ok: true, value: new Date(t).toISOString() };
}

function text(v: unknown, field: string, max: number): { ok: true; value: string } | { ok: false; error: string } {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s) return { ok: false, error: field + ' is required' };
  if (s.length > max) return { ok: false, error: field + ' must be at most ' + max + ' characters' };
  return { ok: true, value: s };
}

/** Validates a create/edit payload into DB column values. */
function parseEvent(p: Record<string, unknown>): { ok: true; v: Omit<EventRow, 'id' | 'status' | 'pushed_at' | 'created_at' | 'updated_at'> } | { ok: false; error: string } {
  const title = text(p.title, 'Title', 80); if (!title.ok) return title;
  const description = text(p.description, 'Description', 600); if (!description.ok) return description;
  const rewardId = text(p.rewardId, 'Rewarded cosmetic', 80); if (!rewardId.ok) return rewardId;
  const rewardLabel = text(p.rewardLabel, 'Reward label', 120); if (!rewardLabel.ok) return rewardLabel;
  if (!(EVENT_REWARD_TYPES as readonly unknown[]).includes(p.rewardType)) return { ok: false, error: 'Reward type must be leader_skin, sleeve or cover' };
  if (!(EVENT_CONDITION_TYPES as readonly unknown[]).includes(p.conditionType)) return { ok: false, error: 'Unknown unlock condition' };
  const conditionType = p.conditionType as string;
  let target = 0;
  if (NUMERIC_CONDITIONS.has(conditionType)) {
    target = Number(p.conditionTarget);
    if (!Number.isInteger(target) || target < 1 || target > 100000) return { ok: false, error: 'Target count must be a whole number of 1 or more' };
  }
  const starts = isoOrNull(p.startsAt, 'Start date'); if (!starts.ok) return starts;
  const ends = isoOrNull(p.endsAt, 'End date'); if (!ends.ok) return ends;
  if (starts.value && ends.value && Date.parse(ends.value) <= Date.parse(starts.value)) return { ok: false, error: 'End date must be after the start date' };
  if (typeof p.showPopup !== 'boolean') return { ok: false, error: 'showPopup must be true or false' };
  return { ok: true, v: {
    title: title.value, description: description.value,
    reward_type: p.rewardType as string, reward_id: rewardId.value, reward_label: rewardLabel.value,
    condition_type: conditionType, condition_target: target,
    starts_at: starts.value, ends_at: ends.value, show_popup: p.showPopup ? 1 : 0,
  } };
}

async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  try { const b = (await request.json()) as unknown; return b && typeof b === 'object' ? (b as Record<string, unknown>) : {}; }
  catch { return null; }
}

const getEvent = (db: CfD1Database, id: string) => db.prepare(`SELECT ${COLS} FROM events WHERE id = ?`).bind(id).first<EventRow>();

/** GET /api/events (public): live events, newest push first. */
export async function handlePublicEvents(env: Env): Promise<Out> {
  await ensureEventsTable(env.DB);
  const res = await env.DB.prepare(`SELECT ${COLS} FROM events WHERE status = 'live' ORDER BY pushed_at DESC`).all<EventRow>();
  return { status: 200, body: { events: (res.results ?? []).map(eventOut) } };
}

/** Admin event routes under /api/admin/events (caller already verified as admin). Returns null when not an events route. */
export async function handleAdminEvents(request: Request, env: Env, pathname: string): Promise<Out | null> {
  if (pathname !== '/api/admin/events' && !pathname.startsWith('/api/admin/events/')) return null;
  const db = env.DB;
  const method = request.method;
  await ensureEventsTable(db);

  if (pathname === '/api/admin/events') {
    if (method === 'GET') {
      const res = await db.prepare(`SELECT ${COLS} FROM events`).all<EventRow>();
      const rows = res.results ?? [];
      const drafts = rows.filter((r) => r.status !== 'live').sort((a, b) => b.updated_at.localeCompare(a.updated_at));
      const live = rows.filter((r) => r.status === 'live').sort((a, b) => (b.pushed_at ?? '').localeCompare(a.pushed_at ?? ''));
      return { status: 200, body: { events: [...drafts, ...live].map(eventOut) } };
    }
    if (method === 'POST') {
      const p = await readJson(request);
      if (!p) return bad('Invalid JSON');
      const parsed = parseEvent(p);
      if (!parsed.ok) return bad(parsed.error);
      const id = 'evt_' + Date.now().toString(36) + '_' + crypto.randomUUID().replace(/-/g, '').slice(0, 8);
      const now = new Date().toISOString();
      const v = parsed.v;
      await db.prepare(`INSERT INTO events (${COLS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', NULL, ?, ?)`)
        .bind(id, v.title, v.description, v.reward_type, v.reward_id, v.reward_label, v.condition_type, v.condition_target, v.starts_at, v.ends_at, v.show_popup, now, now).run();
      const row = await getEvent(db, id);
      return { status: 201, body: { event: row ? eventOut(row) : null } };
    }
    return bad('Method not allowed', 405);
  }

  const m = pathname.match(/^\/api\/admin\/events\/([^/]+)(\/publish)?$/);
  if (!m) return bad('Admin endpoint not found', 404);
  const id = decodeURIComponent(m[1]);
  const row = await getEvent(db, id);
  if (!row) return bad('Event not found', 404);

  if (m[2]) {
    if (method !== 'POST') return bad('Method not allowed', 405);
    if (row.status === 'live') return bad("This event is already live — once it's live, it's live");
    const now = new Date().toISOString();
    await db.prepare("UPDATE events SET status = 'live', pushed_at = ?, updated_at = ? WHERE id = ? AND status = 'draft'").bind(now, now, id).run();
    const fresh = await getEvent(db, id);
    return { status: 200, body: { event: fresh ? eventOut(fresh) : null } };
  }

  if (method === 'PUT') {
    if (row.status === 'live') return bad("Live events can't be edited — once it's live, it's live");
    const p = await readJson(request);
    if (!p) return bad('Invalid JSON');
    const parsed = parseEvent(p);
    if (!parsed.ok) return bad(parsed.error);
    const v = parsed.v;
    await db.prepare(`UPDATE events SET title = ?, description = ?, reward_type = ?, reward_id = ?, reward_label = ?, condition_type = ?, condition_target = ?, starts_at = ?, ends_at = ?, show_popup = ?, updated_at = ? WHERE id = ? AND status = 'draft'`)
      .bind(v.title, v.description, v.reward_type, v.reward_id, v.reward_label, v.condition_type, v.condition_target, v.starts_at, v.ends_at, v.show_popup, new Date().toISOString(), id).run();
    const fresh = await getEvent(db, id);
    return { status: 200, body: { event: fresh ? eventOut(fresh) : null } };
  }

  if (method === 'DELETE') {
    if (row.status === 'live') return bad("Live events can't be deleted — once it's live, it's live");
    await db.prepare("DELETE FROM events WHERE id = ? AND status = 'draft'").bind(id).run();
    return { status: 200, body: { ok: true, id } };
  }

  return bad('Method not allowed', 405);
}
