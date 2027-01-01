import { getAdminGameStats } from './game-stats';
import { ensureMatchReplaysTable } from './replays';
// Public site config/assets hydration, match persistence, and Admin Portal API (/api/admin/*).
import { authenticateRequest, computeEloDelta, ensureWinRewardColumns, loadProfanityRules, toPublicUser, type PublicUser, type UserRole, type UserRow } from './auth';
import { handleAdminEvents } from './events';
import { handleCreateUserMessage } from './user-messages';
import { NO_CONTEST_SAME_PLAYER } from './anti-alt';
import { BUILT_IN_BLOCKED_COUNT, isUsernameBlocked, type ProfanityRules } from './profanity';
import type { CfD1Database, Env } from './cf-types';
import type { Format } from '../../engine/types';
import { getCard } from '../../data/cards';
import type { Seat } from './protocol';

export type AnnouncementType = 'info' | 'warning' | 'maintenance';
export type CustomAssetKind = 'sleeve' | 'summon' | 'chakra' | 'holo_mask' | 'cover' | 'card_art';
export type AccessRule = 'public' | 'referrals:1' | 'referrals:5' | 'wins:5' | 'admin';
export type NewsPostCategory = 'update' | 'event' | 'patch' | 'notice';

export interface NewsPost {
  id: string;
  title: string;
  category: NewsPostCategory;
  body: string;
  pinned?: boolean;
  createdAt: string;
}

export interface CardOverrideExtra {
  artAssetId?: string;
  artUrl?: string;
  objectPosition?: string;
  unlock?: AccessRule;
  effect?: string;
  traits?: string;
  genconNote?: string;
  jumpFestaNote?: string;
}

export interface CardStudioPreset {
  id: string;
  name: string;
  holo?: string;
  finish?: string;
  borderFoil?: { color: string; darkText?: boolean } | null;
  emboss?: { enabled: boolean; opts?: Record<string, unknown>; flip?: boolean } | null;
  updatedAt: string;
}

export interface NewsAnnouncement {
  id: string;
  title: string;
  body: string;
  tag?: string;
  updatedAt: string;
}

export interface BugReport {
  id: string;
  username: string | null;
  category: string;
  message: string;
  context: string | null;
  status: 'open' | 'resolved';
  createdAt: string;
}

export interface SiteConfig {
  announcement_text: string;
  announcement_type: AnnouncementType;
  announcement_enabled: boolean;
  maintenance_mode: boolean;
  site_tagline: string;
  x_url: string;
  discord_url: string;
  github_url: string;
  donation_url: string;
  win_rewards_live: boolean;
}

export const DEFAULT_SITE_CONFIG: SiteConfig = {
  announcement_text: '',
  announcement_type: 'info',
  announcement_enabled: false,
  maintenance_mode: false,
  site_tagline: '',
  x_url: 'https://x.com/NarutoTCGOnline',
  discord_url: '',
  github_url: 'https://github.com/D15ASTER/naruto-tcg-sim',
  donation_url: '',
  win_rewards_live: false,
};

export interface CompletedMatchInput {
  noContest?: boolean;
  roomCode: string;
  format: Format;
  p1UserId?: string | null;
  p1Name: string;
  p2UserId?: string | null;
  p2Name: string;
  winnerSeat: Seat;
  reason?: string;
  winnerLeaderId?: string | null;
}

/** Online Win Reward color for a Leader: 'red' (Naruto N-001 / red Leaders) or 'blue' (Sasuke N-012 / blue Leaders). */
export function leaderWinColor(leaderId?: string | null): 'red' | 'blue' | null {
  if (!leaderId) return null;
  if (leaderId === 'N-001') return 'red';
  if (leaderId === 'N-012') return 'blue';
  const color = getCard(leaderId)?.color;
  return color === 'red' || color === 'blue' ? color : null;
}

const MAX_UPLOAD_BYTES = 450 * 1024;
const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const ALLOWED_ASSET_KINDS = new Set<CustomAssetKind>(['sleeve', 'summon', 'chakra', 'holo_mask', 'cover', 'card_art']);
const ALLOWED_ACCESS_RULES = new Set<AccessRule>(['public', 'referrals:1', 'referrals:5', 'wins:5', 'admin']);
const ALLOWED_NEWS_CATS = new Set<NewsPostCategory>(['update', 'event', 'patch', 'notice']);
const ALLOWED_ROLES = new Set<UserRole>(['player', 'mod', 'admin']);

export function parseDataUrlImage(
  dataUrl: string,
): { ok: true; mimeType: string; dataB64: string; bytes: number } | { ok: false; error: string } {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return { ok: false, error: 'Invalid image data URL' };
  const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    return { ok: false, error: 'Unsupported image format (use PNG, JPEG, WebP, or GIF)' };
  }
  const dataB64 = match[2];
  const padding = dataB64.endsWith('==') ? 2 : dataB64.endsWith('=') ? 1 : 0;
  const approxBytes = Math.floor((dataB64.length * 3) / 4) - padding;
  if (approxBytes <= 0 || approxBytes > MAX_UPLOAD_BYTES) {
    return { ok: false, error: 'Image must be 450KB or smaller' };
  }
  return { ok: true, mimeType, dataB64, bytes: approxBytes };
}

export async function getSiteConfig(db: CfD1Database): Promise<SiteConfig> {
  const res = await db.prepare('SELECT key, value FROM site_config').all<{ key: string; value: string }>();
  const cfg: SiteConfig = { ...DEFAULT_SITE_CONFIG };
  for (const row of res.results ?? []) {
    switch (row.key) {
      case 'announcement_text':
        cfg.announcement_text = row.value;
        break;
      case 'announcement_type':
        if (row.value === 'info' || row.value === 'warning' || row.value === 'maintenance') {
          cfg.announcement_type = row.value;
        }
        break;
      case 'announcement_enabled':
        cfg.announcement_enabled = row.value === 'true' || row.value === '1';
        break;
      case 'maintenance_mode':
        cfg.maintenance_mode = row.value === 'true' || row.value === '1';
        break;
      case 'site_tagline':
        cfg.site_tagline = row.value;
        break;
      case 'x_url':
        if (row.value) cfg.x_url = row.value;
        break;
      case 'github_url':
        if (row.value) cfg.github_url = row.value;
        break;
      case 'donation_url':
        cfg.donation_url = row.value || '';
        break;
      case 'win_rewards_live':
        cfg.win_rewards_live = row.value === 'true' || row.value === '1';
        break;
    }
  }
  return cfg;
}

export async function isMaintenanceMode(db: CfD1Database): Promise<boolean> {
  const row = await db
    .prepare("SELECT value FROM site_config WHERE key = 'maintenance_mode'")
    .first<{ value: string }>();
  return row?.value === 'true' || row?.value === '1';
}

async function readGlossMap(db: CfD1Database, key: string): Promise<Record<string, string>> {
  try {
    const row = await db.prepare('SELECT value FROM site_config WHERE key = ?').bind(key).first<{ value: string }>();
    return row?.value ? (JSON.parse(row.value) as Record<string, string>) : {};
  } catch { return {}; }
}

async function writeGlossMap(db: CfD1Database, key: string, map: Record<string, string>): Promise<void> {
  await db.prepare(
    'INSERT INTO site_config (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
  ).bind(key, JSON.stringify(map), Date.now()).run();
}

async function readJsonConfig<T>(db: CfD1Database, key: string, fallback: T): Promise<T> {
  try {
    const row = await db.prepare('SELECT value FROM site_config WHERE key = ?').bind(key).first<{ value: string }>();
    if (!row?.value) return fallback;
    return JSON.parse(row.value) as T;
  } catch {
    return fallback;
  }
}

async function writeJsonConfig(db: CfD1Database, key: string, value: unknown): Promise<void> {
  await db.prepare(
    'INSERT INTO site_config (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
  ).bind(key, JSON.stringify(value), Date.now()).run();
}

function sanitizeAccessRule(v: unknown): AccessRule {
  return typeof v === 'string' && ALLOWED_ACCESS_RULES.has(v as AccessRule) ? (v as AccessRule) : 'public';
}

async function readNewsAnnouncement(db: CfD1Database): Promise<NewsAnnouncement | null> {
  try {
    const row = await db.prepare("SELECT value FROM site_config WHERE key = 'news_announcement'").first<{ value: string }>();
    if (!row?.value) return null;
    const parsed = JSON.parse(row.value) as Partial<NewsAnnouncement>;
    if (!parsed || typeof parsed.id !== 'string' || typeof parsed.title !== 'string' || typeof parsed.body !== 'string') {
      return null;
    }
    return {
      id: parsed.id,
      title: parsed.title,
      body: parsed.body,
      ...(typeof parsed.tag === 'string' && parsed.tag ? { tag: parsed.tag } : {}),
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

// ---- Custom Chakra / Summon cards (Admin Portal Card Creator) ----
export interface CustomCard {
  id: string;
  cardType: 'chakra' | 'summon';
  name: string;
  imageUrl: string;
  createdAt: string;
}

const MAX_CUSTOM_CARD_CHARS = 1_300_000; // ~950KB decoded image

async function ensureCustomCardsTable(db: CfD1Database): Promise<void> {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS custom_cards (
        id TEXT PRIMARY KEY,
        card_type TEXT NOT NULL,
        name TEXT NOT NULL,
        image_data TEXT NOT NULL,
        created_by TEXT,
        created_at TEXT NOT NULL
      )`,
    )
    .run();
}

const customCardOut = (origin: string, r: { id: string; card_type: string; name: string; created_at: string }): CustomCard => ({
  id: r.id,
  cardType: r.card_type === 'summon' ? 'summon' : 'chakra',
  name: r.name,
  imageUrl: `${origin}/api/custom-cards/${encodeURIComponent(r.id)}/image`,
  createdAt: r.created_at,
});

/** GET /api/custom-cards (public) */
export async function handleListCustomCards(request: Request, env: Env): Promise<{ cards: CustomCard[] }> {
  await ensureCustomCardsTable(env.DB);
  const res = await env.DB.prepare('SELECT id, card_type, name, created_at FROM custom_cards ORDER BY created_at DESC')
    .all<{ id: string; card_type: string; name: string; created_at: string }>();
  const origin = new URL(request.url).origin;
  return { cards: (res.results ?? []).map((r) => customCardOut(origin, r)) };
}

/** GET /api/custom-cards/:id/image (public, CORS * so canvas / Holo Mask Editor never taint) */
export async function handleGetCustomCardImage(env: Env, id: string): Promise<Response> {
  await ensureCustomCardsTable(env.DB);
  const row = await env.DB.prepare('SELECT image_data FROM custom_cards WHERE id = ? LIMIT 1')
    .bind(id)
    .first<{ image_data: string }>();
  const m = row?.image_data.match(/^data:(image\/(?:webp|png|jpeg));base64,(.+)$/);
  if (!m) {
    return new Response(JSON.stringify({ error: 'Custom card not found' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    });
  }
  const bin = atob(m[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Response(bytes, {
    status: 200,
    headers: {
      'Content-Type': m[1],
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Access-Control-Allow-Origin': '*',
    },
  });
}

async function ensureBugReportsTable(db: CfD1Database): Promise<void> {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS bug_reports (
        id TEXT PRIMARY KEY,
        username TEXT,
        category TEXT NOT NULL,
        message TEXT NOT NULL,
        context TEXT,
        status TEXT NOT NULL DEFAULT 'open',
        created_at TEXT NOT NULL
      )`,
    )
    .run();
}

const bugRateLimits = new Map<string, number[]>();
const BUG_RATE_WINDOW_MS = 10 * 60 * 1000;
const BUG_RATE_MAX = 5;

export async function handleSubmitBug(request: Request, env: Env): Promise<{ status: number; body: Record<string, unknown> }> {
  let payload: Record<string, unknown>;
  try {
    payload = (await request.json()) as Record<string, unknown>;
  } catch {
    return { status: 400, body: { error: 'Invalid JSON' } };
  }

  const category = typeof payload.category === 'string' ? payload.category.trim().slice(0, 40) : 'Other';
  const message = typeof payload.message === 'string' ? payload.message.trim().slice(0, 1500) : '';
  const context = typeof payload.context === 'string' ? payload.context.trim().slice(0, 400) || null : null;

  if (message.length < 3) {
    return { status: 400, body: { error: 'Please describe the bug (at least 3 characters).' } };
  }

  let username: string | null = null;
  const auth = await authenticateRequest(env, request);
  if (auth.ok) username = auth.user.username;

  const ip = request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() || 'anon';
  const rateKey = username ? `u:${username}` : `ip:${ip}`;
  const nowMs = Date.now();
  const recent = (bugRateLimits.get(rateKey) ?? []).filter((t) => nowMs - t < BUG_RATE_WINDOW_MS);
  if (recent.length >= BUG_RATE_MAX) {
    return { status: 429, body: { error: 'Too many bug reports submitted recently. Please try again in a few minutes.' } };
  }
  recent.push(nowMs);
  bugRateLimits.set(rateKey, recent);

  await ensureBugReportsTable(env.DB);
  const id = `bug_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  const createdAt = new Date().toISOString();

  await env.DB.prepare(
    'INSERT INTO bug_reports (id, username, category, message, context, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(id, username, category || 'Other', message, context, 'open', createdAt)
    .run();

  return { status: 201, body: { ok: true, id, createdAt } };
}


// ---- Protected Artist Cards (scrambled 4x4 tile sheets stored privately in D1; metadata in site_config JSON) ----
export interface ProtectedArtMeta { assetId: string; artistHandle: string; tiles: number[] }
type ProtectedMap = Record<string, ProtectedArtMeta>;
const readProtected = (db: CfD1Database) => readJsonConfig<ProtectedMap>(db, 'protected_art', {});

function parseTiles(v: unknown): number[] | null {
  if (!Array.isArray(v) || v.length !== 16) return null;
  const t = v.map(Number);
  return t.every((n) => Number.isInteger(n) && n >= 0 && n < 16) && new Set(t).size === 16 ? t : null;
}
const cleanHandle = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 40) : '');
const protectedIds = (m: ProtectedMap) => new Set(Object.values(m).map((p) => p.assetId));

function allowedArtSource(request: Request): boolean {
  const src = request.headers.get('Origin') || request.headers.get('Referer') || '';
  try {
    const h = new URL(src).hostname.toLowerCase();
    return h === 'narutotcgonline.com' || h.endsWith('.narutotcgonline.com') || h === 'd15aster.github.io' || h === 'localhost' || h === '127.0.0.1';
  } catch { return false; }
}

/** GET /api/protected-art/:key — origin/referer locked; returns the scrambled tile sheet only. */
export async function handleGetProtectedArt(request: Request, env: Env, key: string): Promise<Response> {
  const deny = (status: number, error: string) => new Response(JSON.stringify({ error }), {
    status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, noimageindex' },
  });
  if (!allowedArtSource(request)) return deny(403, 'Forbidden');
  const map = await readProtected(env.DB);
  const meta = map[key] ?? Object.values(map).find((p) => p.assetId === key);
  if (!meta) return deny(404, 'Not found');
  const row = await env.DB.prepare('SELECT mime_type, data_b64 FROM custom_assets WHERE id = ? LIMIT 1')
    .bind(meta.assetId).first<{ mime_type: string; data_b64: string }>();
  if (!row?.data_b64) return deny(404, 'Not found');
  const bin = atob(row.data_b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const origin = request.headers.get('Origin') ?? '';
  return new Response(bytes, {
    status: 200,
    headers: {
      'Content-Type': row.mime_type || 'image/webp',
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex, noimageindex',
      'Content-Disposition': 'inline',
      'Access-Control-Allow-Origin': origin || 'https://narutotcgonline.com',
      'Vary': 'Origin',
    },
  });
}

export async function handlePublicConfig(
  request: Request,
  env: Env,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const origin = new URL(request.url).origin;
  const [config, assetsRes, overridesRes] = await Promise.all([
    getSiteConfig(env.DB),
    env.DB.prepare(
      'SELECT id, kind, name, image_url, created_at FROM custom_assets ORDER BY created_at DESC',
    ).all<{ id: string; kind: CustomAssetKind; name: string; image_url: string | null; created_at: number }>(),
    env.DB.prepare(
      'SELECT card_id, display_name, subtitle, notes, updated_at FROM card_overrides',
    ).all<{ card_id: string; display_name: string; subtitle: string | null; notes: string | null; updated_at: number }>(),
  ]);

  const protectedMap = await readProtected(env.DB);
  const protectedByAsset = new Map(Object.entries(protectedMap).map(([k, p]) => [p.assetId, { key: k, ...p }]));
  const assets = (assetsRes.results ?? []).map((a) => {
    const prot = protectedByAsset.get(a.id);
    if (prot) return { id: a.id, kind: a.kind, name: a.name, url: `${origin}/api/protected-art/${encodeURIComponent(prot.key)}`, createdAt: a.created_at, artistProtected: true, artistHandle: prot.artistHandle, tiles: prot.tiles };
    return ({
    id: a.id,
    kind: a.kind,
    name: a.name,
    url: a.image_url ? a.image_url : `${origin}/api/assets/${encodeURIComponent(a.id)}`,
    createdAt: a.created_at,
  }); });

  const cardOverrides: Record<string, { displayName: string; subtitle?: string; notes?: string }> = {};
  for (const ov of overridesRes.results ?? []) {
    cardOverrides[ov.card_id] = {
      displayName: ov.display_name,
      ...(ov.subtitle ? { subtitle: ov.subtitle } : {}),
      ...(ov.notes ? { notes: ov.notes } : {}),
    };
  }

  // Per-card admin Gloss/Holo overrides: { [artId]: 'common' | 'rare' | 'super-rare' | 'secret-rare' }.
  let holoGlossOverrides: Record<string, string> = {};
  try {
    const row = await env.DB.prepare("SELECT value FROM site_config WHERE key = 'holo_gloss_overrides'").first<{ value: string }>();
    if (row?.value) holoGlossOverrides = JSON.parse(row.value) as Record<string, string>;
  } catch { /* bad JSON -> no overrides */ }

  const [holoSecondaryGlossOverrides, news, newsPosts, cardExtras, cosmeticRules] = await Promise.all([
    readGlossMap(env.DB, 'holo_secondary_gloss_overrides'),
    readNewsAnnouncement(env.DB),
    readJsonConfig<NewsPost[]>(env.DB, 'news_posts', []),
    readJsonConfig<Record<string, CardOverrideExtra>>(env.DB, 'card_override_extras', {}),
    readJsonConfig<Record<string, AccessRule>>(env.DB, 'cosmetic_rules', {}),
  ]);

  const mergedCardOverrides: Record<string, Record<string, unknown>> = {};
  const allCardIds = new Set([...Object.keys(cardOverrides), ...Object.keys(cardExtras)]);
  for (const cid of allCardIds) {
    const base = cardOverrides[cid];
    const extra = cardExtras[cid];
    const prot = extra?.artAssetId ? protectedMap[cid] : undefined;
    const isProt = !!prot && prot.assetId === extra?.artAssetId;
    const artUrl = isProt
      ? `${origin}/api/protected-art/${encodeURIComponent(cid)}`
      : extra?.artAssetId
      ? `${origin}/api/assets/${encodeURIComponent(extra.artAssetId)}`
      : extra?.artUrl;
    mergedCardOverrides[cid] = {
      displayName: base?.displayName ?? '',
      ...(base?.subtitle ? { subtitle: base.subtitle } : {}),
      ...(base?.notes ? { notes: base.notes } : {}),
      ...(extra ? { ...extra, ...(artUrl ? { artUrl } : {}) } : {}),
      ...(isProt ? { artistProtected: true, artistHandle: prot!.artistHandle, tiles: prot!.tiles } : {}),
    };
  }

  const assetsWithAccess = assets.map((a) => ({
    ...a,
    ...(cosmeticRules[a.id] ? { access: cosmeticRules[a.id] } : {}),
  }));

  return {
    status: 200,
    body: {
      config,
      assets: assetsWithAccess,
      cardOverrides: mergedCardOverrides,
      holoGlossOverrides,
      holoSecondaryGlossOverrides,
      news,
      newsPosts: Array.isArray(newsPosts) ? newsPosts : [],
      cosmeticRules,
      donationUrl: config.donation_url || '',
      winRewardsLive: config.win_rewards_live === true,
    },
  };
}

export async function handleGetAsset(
  env: Env,
  assetId: string,
  corsHeaders: Record<string, string>,
): Promise<Response> {
  if (protectedIds(await readProtected(env.DB)).has(assetId)) {
    return new Response(JSON.stringify({ error: 'Protected artist card' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store', ...corsHeaders },
    });
  }
  const row = await env.DB.prepare(
    'SELECT mime_type, data_b64, image_url FROM custom_assets WHERE id = ? LIMIT 1',
  )
    .bind(assetId)
    .first<{ mime_type: string; data_b64: string; image_url: string | null }>();

  if (!row) {
    return new Response(JSON.stringify({ error: 'Asset not found' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json', ...corsHeaders },
    });
  }

  if (row.image_url) {
    return new Response(null, {
      status: 302,
      headers: { Location: row.image_url, ...corsHeaders },
    });
  }

  const bin = atob(row.data_b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);

  return new Response(bytes, {
    status: 200,
    headers: {
      'Content-Type': row.mime_type || 'application/octet-stream',
      'Cache-Control': 'public, max-age=31536000, immutable',
      ...corsHeaders,
    },
  });
}

export async function recordCompletedMatch(db: CfD1Database, input: CompletedMatchInput): Promise<string> {
  const id = crypto.randomUUID();
  const now = Date.now();
  const winnerUserId = input.winnerSeat === 0 ? (input.p1UserId ?? null) : (input.p2UserId ?? null);
  const loserUserId = input.winnerSeat === 0 ? (input.p2UserId ?? null) : (input.p1UserId ?? null);

  await db
    .prepare(
      `INSERT INTO matches
        (id, room_code, format, p1_user_id, p1_name, p2_user_id, p2_name, winner_seat, winner_user_id, reason, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      id,
      input.roomCode,
      input.format,
      input.p1UserId ?? null,
      input.p1Name,
      input.p2UserId ?? null,
      input.p2Name,
      input.noContest ? null : input.winnerSeat,
      input.noContest ? null : winnerUserId,
      input.noContest ? NO_CONTEST_SAME_PLAYER : input.reason ?? 'win',
      now,
    )
    .run();

  if (input.noContest) return id;

  if (winnerUserId && loserUserId && winnerUserId !== loserUserId) {
    const [wRow, lRow] = await Promise.all([
      db.prepare('SELECT elo FROM users WHERE id = ?').bind(winnerUserId).first<{ elo: number }>(),
      db.prepare('SELECT elo FROM users WHERE id = ?').bind(loserUserId).first<{ elo: number }>(),
    ]);
    if (wRow && lRow) {
      const { winnerNew, loserNew } = computeEloDelta(wRow.elo, lRow.elo);
      await db.batch([
        db.prepare('UPDATE users SET wins = wins + 1, elo = ?, last_seen_at = ? WHERE id = ?').bind(winnerNew, now, winnerUserId),
        db.prepare('UPDATE users SET losses = losses + 1, elo = ?, last_seen_at = ? WHERE id = ?').bind(loserNew, now, loserUserId),
      ]);
      // Online Win Reward progress: count this win toward the winner's Red / Blue Leader wins.
      const colorWin = leaderWinColor(input.winnerLeaderId);
      if (colorWin) {
        await ensureWinRewardColumns(db);
        await db.prepare(`UPDATE users SET ${colorWin}_wins = ${colorWin}_wins + 1 WHERE id = ?`).bind(winnerUserId).run().catch(() => { /* non-fatal */ });
      }
    }
  }
  return id;
}

async function requireAdmin(
  request: Request,
  env: Env,
): Promise<{ ok: true; admin: PublicUser } | { ok: false; status: number; body: Record<string, unknown> }> {
  const auth = await authenticateRequest(env, request, { touchLastSeen: true });
  if (!auth.ok) return { ok: false, status: auth.status, body: { error: auth.error } };
  if (auth.user.role !== 'admin') {
    return { ok: false, status: 403, body: { error: 'Admin access required' } };
  }
  return { ok: true, admin: auth.user };
}

export async function handleAdminRequest(
  request: Request,
  env: Env,
  pathname: string,
): Promise<{ status: number; body: Record<string, unknown> } | null> {
  if (!pathname.startsWith('/api/admin/')) return null;

  const guard = await requireAdmin(request, env);
  if (!guard.ok) return { status: guard.status, body: guard.body };
  const admin = guard.admin;

  const url = new URL(request.url);
  const method = request.method;

  if (pathname === '/api/admin/messages') {
    if (method !== 'POST') return { status: 405, body: { error: 'Method not allowed' } };
    return handleCreateUserMessage(request, env);
  }

  // Create & Manage Events (draft queue + one-way Send Live).
  const eventsRes = await handleAdminEvents(request, env, pathname);
  if (eventsRes) return eventsRes;

  if (method === 'GET' && pathname === '/api/admin/stats/games') {
    return getAdminGameStats(env);
  }

  // GET /api/admin/stats
  if (method === 'GET' && pathname === '/api/admin/stats') {
    const now = Date.now();
    const fiveMinAgo = now - 5 * 60 * 1000;
    const dayAgo = now - 24 * 60 * 60 * 1000;

    const [
      totalUsers,
      activeUsers5m,
      bannedUsers,
      totalMatches,
      matches24h,
      customAssetsCount,
      cardOverridesCount,
      queueStats,
    ] = await Promise.all([
      env.DB.prepare('SELECT COUNT(*) AS c FROM users').first<{ c: number }>(),
      env.DB.prepare('SELECT COUNT(*) AS c FROM users WHERE last_seen_at >= ?').bind(fiveMinAgo).first<{ c: number }>(),
      env.DB.prepare('SELECT COUNT(*) AS c FROM users WHERE banned = 1').first<{ c: number }>(),
      env.DB.prepare("SELECT COUNT(*) AS c FROM matches WHERE COALESCE(reason, '') <> 'no_contest_same_player'").first<{ c: number }>(),
      env.DB.prepare("SELECT COUNT(*) AS c FROM matches WHERE created_at >= ? AND COALESCE(reason, '') <> 'no_contest_same_player'").bind(dayAgo).first<{ c: number }>(),
      env.DB.prepare('SELECT COUNT(*) AS c FROM custom_assets').first<{ c: number }>(),
      env.DB.prepare('SELECT COUNT(*) AS c FROM card_overrides').first<{ c: number }>(),
      env.MATCHMAKER.get(env.MATCHMAKER.idFromName('global'))
        .fetch('https://internal/internal/stats')
        .then((r) => r.json() as Promise<{ queueWaiting?: number }>)
        .catch(() => ({ queueWaiting: 0 })),
    ]);

    return {
      status: 200,
      body: {
        totalUsers: Number(totalUsers?.c ?? 0),
        activeUsers5m: Number(activeUsers5m?.c ?? 0),
        bannedUsers: Number(bannedUsers?.c ?? 0),
        totalMatches: Number(totalMatches?.c ?? 0),
        matches24h: Number(matches24h?.c ?? 0),
        queueWaiting: Number(queueStats?.queueWaiting ?? 0),
        customAssetsCount: Number(customAssetsCount?.c ?? 0),
        cardOverridesCount: Number(cardOverridesCount?.c ?? 0),
      },
    };
  }

  // GET /api/admin/users?q=&limit=50&filter=all|newest|banned|flagged
  if (method === 'GET' && pathname === '/api/admin/users') {
    const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
    const filter = url.searchParams.get('filter') ?? 'all';
    const limitRaw = Number.parseInt(url.searchParams.get('limit') ?? '50', 10);
    const limit = Math.min(100, Math.max(1, Number.isFinite(limitRaw) ? limitRaw : 50));
    const cols = `id, username, username_lower, email, email_lower, password_hash,
                role, banned, ban_reason, wins, losses, elo, created_at, last_seen_at,
                referral_count, alt_leaders_unlocked, username_changes, red_wins, blue_wins`;
    const where: string[] = [];
    const binds: (string | number)[] = [];
    if (q) { where.push('(username_lower LIKE ? OR (email_lower IS NOT NULL AND email_lower LIKE ?))'); binds.push(`%${q}%`, `%${q}%`); }
    if (filter === 'banned') where.push('banned = 1');
    // flagged scans every match (no LIMIT) so older flagged accounts aren't hidden.
    const res = await env.DB.prepare(
      `SELECT ${cols} FROM users ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY created_at DESC${filter === 'flagged' ? '' : ' LIMIT ?'}`,
    ).bind(...binds, ...(filter === 'flagged' ? [] : [limit])).all<UserRow>();
    let rows = res.results ?? [];
    if (filter === 'flagged') {
      const rules = await loadProfanityRules(env.DB);
      rows = rows.filter((u) => isUsernameBlocked(u.username, { allowReserved: u.role === 'admin' }, rules));
    }
    return { status: 200, body: { users: rows.map(toPublicUser) } };
  }

  // POST /api/admin/users/:id/role
  const roleMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/role$/);
  if (method === 'POST' && roleMatch) {
    const userId = decodeURIComponent(roleMatch[1]);
    if (userId === admin.id) {
      return { status: 400, body: { error: 'Cannot change your own role' } };
    }
    let payload: { role?: string };
    try { payload = (await request.json()) as { role?: string }; }
    catch { return { status: 400, body: { error: 'Invalid JSON' } }; }
    if (!payload.role || !ALLOWED_ROLES.has(payload.role as UserRole)) {
      return { status: 400, body: { error: 'Role must be player, mod, or admin' } };
    }
    await env.DB.prepare('UPDATE users SET role = ? WHERE id = ?').bind(payload.role, userId).run();
    return { status: 200, body: { ok: true, id: userId, role: payload.role } };
  }

  // POST /api/admin/users/:id/ban
  const banMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/ban$/);
  if (method === 'POST' && banMatch) {
    const userId = decodeURIComponent(banMatch[1]);
    if (userId === admin.id) {
      return { status: 400, body: { error: 'Cannot ban your own account' } };
    }
    let payload: { banned?: boolean; reason?: string };
    try { payload = (await request.json()) as { banned?: boolean; reason?: string }; }
    catch { return { status: 400, body: { error: 'Invalid JSON' } }; }
    const banned = payload.banned === true;
    const reason = banned && typeof payload.reason === 'string' ? payload.reason.trim().slice(0, 200) || null : null;

    if (banned) {
      await env.DB.batch([
        env.DB.prepare('UPDATE users SET banned = 1, ban_reason = ? WHERE id = ?').bind(reason, userId),
        env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId),
      ]);
    } else {
      await env.DB.prepare('UPDATE users SET banned = 0, ban_reason = NULL WHERE id = ?').bind(userId).run();
    }
    return { status: 200, body: { ok: true, id: userId, banned, reason } };
  }

  // ---- Moderation: live profanity rules, account cleanup, rename/unlocks, referral & win audit ----
  const jsonBody = async (): Promise<Record<string, unknown> | null> => {
    try { const v = (await request.json()) as unknown; return v && typeof v === 'object' ? (v as Record<string, unknown>) : null; }
    catch { return null; }
  };
  const saveProfanity = (rules: ProfanityRules) =>
    env.DB.prepare('INSERT INTO site_config (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at')
      .bind('profanity_config', JSON.stringify(rules), Date.now()).run();
  const flaggedUsers = async () => {
    const rules = await loadProfanityRules(env.DB);
    const res = await env.DB.prepare('SELECT id, username, role, banned, created_at FROM users ORDER BY created_at DESC').all<UserRow>();
    return (res.results ?? [])
      .filter((u) => isUsernameBlocked(u.username, { allowReserved: u.role === 'admin' }, rules))
      .map((u) => ({ id: u.id, username: u.username, reason: 'Matches the blocked-word filter', banned: u.banned === 1, created_at: u.created_at }));
  };

  if (pathname === '/api/admin/profanity' && (method === 'GET' || method === 'PUT')) {
    if (method === 'GET') {
      return { status: 200, body: { ...(await loadProfanityRules(env.DB)), builtInCount: BUILT_IN_BLOCKED_COUNT } };
    }
    const p = await jsonBody();
    if (!p || !Array.isArray(p.extraBlocked) || !Array.isArray(p.extraAllowed)) {
      return { status: 400, body: { error: 'extraBlocked and extraAllowed must be arrays' } };
    }
    const clean = (a: unknown[]): string[] | null => {
      const out = new Set<string>();
      for (const w of a) {
        if (typeof w !== 'string') return null;
        const t = w.trim().toLowerCase();
        if (!t) continue;
        if (t.length > 30 || !/^[a-z0-9_\- ]+$/.test(t)) return null;
        out.add(t);
      }
      return out.size > 500 ? null : [...out];
    };
    const extraBlocked = clean(p.extraBlocked);
    const extraAllowed = clean(p.extraAllowed);
    if (!extraBlocked || !extraAllowed) return { status: 400, body: { error: 'Words must be 1-30 characters (letters, numbers, _ or -), max 500 per list' } };
    const rules = { extraBlocked, extraAllowed };
    await saveProfanity(rules);
    return { status: 200, body: { ...rules, builtInCount: BUILT_IN_BLOCKED_COUNT } };
  }

  if (method === 'GET' && pathname === '/api/admin/profanity/scan') {
    return { status: 200, body: { flagged: await flaggedUsers() } };
  }

  const userAct = pathname.match(/^\/api\/admin\/users\/([^/]+)\/(rename|unlocks|audit|adjust)$/);
  const userDel = method === 'DELETE' ? pathname.match(/^\/api\/admin\/users\/([^/]+)$/) : null;
  if (userAct || userDel) {
    const userId = decodeURIComponent((userAct ?? userDel)![1]);
    const target = await env.DB.prepare(
      `SELECT id, username, username_lower, role, banned, wins, losses, created_at, referred_by, referral_count, alt_leaders_unlocked, username_changes, red_wins, blue_wins
       FROM users WHERE id = ?`,
    ).bind(userId).first<UserRow & { referred_by: string | null }>();
    if (!target) return { status: 404, body: { error: 'User not found' } };
    const action = userAct ? userAct[2] : 'delete';
    const recount = (referrerId: string) =>
      env.DB.prepare('UPDATE users SET referral_count = (SELECT COUNT(*) FROM users WHERE referred_by = ?) WHERE id = ?').bind(referrerId, referrerId);

    if (action === 'delete') {
      if (userId === admin.id) return { status: 400, body: { error: 'Cannot delete your own account' } };
      if (target.role === 'admin') return { status: 400, body: { error: 'Admin accounts cannot be deleted' } };
      const stmts = [
        env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId),
        env.DB.prepare('UPDATE users SET referred_by = NULL WHERE referred_by = ?').bind(userId),
        env.DB.prepare('UPDATE game_stats SET user_id = NULL WHERE user_id = ?').bind(userId),
        env.DB.prepare('DELETE FROM users WHERE id = ?').bind(userId),
      ];
      if (target.referred_by) stmts.push(recount(target.referred_by));
      await env.DB.batch(stmts);
      return { status: 200, body: { ok: true, id: userId } };
    }

    if (action === 'audit' && method === 'GET') {
      const referrer = target.referred_by
        ? await env.DB.prepare('SELECT id, username FROM users WHERE id = ?').bind(target.referred_by).first<{ id: string; username: string }>()
        : null;
      const refs = await env.DB.prepare('SELECT id, username, created_at, wins, losses, banned FROM users WHERE referred_by = ? ORDER BY created_at DESC')
        .bind(userId).all<{ id: string; username: string; created_at: number; wins: number; losses: number; banned: number }>();
      return {
        status: 200,
        body: {
          user: {
            id: target.id, username: target.username, role: target.role, banned: target.banned === 1,
            wins: target.wins, losses: target.losses,
            referralCount: target.referral_count ?? 0,
            altLeadersUnlocked: target.alt_leaders_unlocked === 1 || target.role === 'admin',
            usernameChanges: Number(target.username_changes ?? 0),
            redWins: Number(target.red_wins ?? 0), blueWins: Number(target.blue_wins ?? 0),
          },
          referrer: referrer ?? null,
          referred: (refs.results ?? []).map((r) => ({ ...r, banned: r.banned === 1 })),
        },
      };
    }

    const p = await jsonBody();
    if (!p) return { status: 400, body: { error: 'Invalid JSON' } };

    if (action === 'rename' && method === 'POST') {
      const stmts = [];
      let username = target.username;
      if (p.username !== undefined && p.username !== null && String(p.username).trim() !== '') {
        if (typeof p.username !== 'string' || !/^[a-zA-Z0-9_-]{3,18}$/.test(p.username.trim())) {
          return { status: 400, body: { error: 'Username must be 3-18 characters (letters, numbers, _ or -)' } };
        }
        username = p.username.trim();
        const taken = await env.DB.prepare('SELECT id FROM users WHERE (username_lower = ? OR LOWER(username) = ?) AND id != ? LIMIT 1')
          .bind(username.toLowerCase(), username.toLowerCase(), userId).first<{ id: string }>();
        if (taken) return { status: 409, body: { error: 'That username is already taken' } };
        stmts.push(
          env.DB.prepare('UPDATE users SET username = ?, username_lower = ? WHERE id = ?').bind(username, username.toLowerCase(), userId),
          env.DB.prepare('UPDATE matches SET p1_name = ? WHERE p1_user_id = ?').bind(username, userId),
          env.DB.prepare('UPDATE matches SET p2_name = ? WHERE p2_user_id = ?').bind(username, userId),
        );
      }
      if (p.resetCooldown === true) stmts.push(env.DB.prepare('UPDATE users SET username_changes = 0 WHERE id = ?').bind(userId));
      if (!stmts.length) return { status: 400, body: { error: 'Provide a username or resetCooldown' } };
      await env.DB.batch(stmts);
      return { status: 200, body: { ok: true, id: userId, username } };
    }

    const nonNeg = (v: unknown) => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 1_000_000;

    if (action === 'unlocks' && method === 'POST') {
      const sets: string[] = [];
      const vals: number[] = [];
      // Gold Holo Leaders and event rewards are derived from referral_count / wins / red_wins / blue_wins, so grants set those counters to the goal.
      const fields: [string, string, number | null][] = [
        ['altLeadersUnlocked', 'alt_leaders_unlocked', null],
        ['goldHolo', 'referral_count', 5],
        ['customNaruto', 'red_wins', 5],
        ['customSasuke', 'blue_wins', 5],
      ];
      for (const [key, col, goal] of fields) {
        if (p[key] === undefined) continue;
        if (typeof p[key] !== 'boolean') return { status: 400, body: { error: key + ' must be true or false' } };
        if (goal === null) { sets.push(`${col} = ?`); vals.push(p[key] ? 1 : 0); }
        else if (p[key]) { sets.push(`${col} = MAX(COALESCE(${col}, 0), ${goal})`); }
        else { sets.push(`${col} = MIN(COALESCE(${col}, 0), ${goal - 1})`); }
      }
      if (!sets.length) return { status: 400, body: { error: 'Nothing to update' } };
      await env.DB.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).bind(...vals, userId).run();
      return { status: 200, body: { ok: true, id: userId } };
    }

    if (action === 'adjust' && method === 'POST') {
      const stmts = [];
      if (typeof p.revokeReferredUserId === 'string' && p.revokeReferredUserId) {
        const child = await env.DB.prepare('SELECT id FROM users WHERE id = ? AND referred_by = ?').bind(p.revokeReferredUserId, userId).first<{ id: string }>();
        if (!child) return { status: 404, body: { error: 'That account was not referred by this user' } };
        stmts.push(env.DB.prepare('UPDATE users SET referred_by = NULL WHERE id = ?').bind(child.id), recount(userId));
      }
      const sets: string[] = [];
      const vals: number[] = [];
      for (const [key, col] of [['wins', 'wins'], ['losses', 'losses'], ['referralCount', 'referral_count']] as const) {
        if (p[key] === undefined) continue;
        if (!nonNeg(p[key])) return { status: 400, body: { error: key + ' must be a non-negative whole number' } };
        sets.push(`${col} = ?`); vals.push(p[key] as number);
      }
      if (sets.length) stmts.push(env.DB.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).bind(...vals, userId));
      if (!stmts.length) return { status: 400, body: { error: 'Nothing to adjust' } };
      await env.DB.batch(stmts);
      const fresh = await env.DB.prepare('SELECT wins, losses, referral_count FROM users WHERE id = ?').bind(userId).first<{ wins: number; losses: number; referral_count: number }>();
      return { status: 200, body: { ok: true, id: userId, wins: fresh?.wins, losses: fresh?.losses, referralCount: fresh?.referral_count ?? 0 } };
    }
    return { status: 405, body: { error: 'Method not allowed' } };
  }

  // GET /api/admin/matches?limit=50
  if (method === 'GET' && pathname === '/api/admin/matches') {
    const limitRaw = Number.parseInt(url.searchParams.get('limit') ?? '50', 10);
    const limit = Math.min(100, Math.max(1, Number.isFinite(limitRaw) ? limitRaw : 50));
    await ensureMatchReplaysTable(env.DB);
    const [pvpRes, soloRes] = await Promise.all([
      env.DB.prepare(
        `SELECT m.id, m.room_code, m.format, m.p1_user_id, m.p1_name, m.p2_user_id, m.p2_name,
                m.winner_seat, m.winner_user_id, m.reason, m.created_at, r.id AS replay_id
         FROM matches m
         LEFT JOIN match_replays r ON r.match_id = m.id
         ORDER BY m.created_at DESC
         LIMIT ?`,
      )
        .bind(limit)
        .all<{
          id: string;
          room_code: string;
          format: string;
          p1_user_id: string | null;
          p1_name: string;
          p2_user_id: string | null;
          p2_name: string;
          winner_seat: number | null;
          winner_user_id: string | null;
          reason: string | null;
          created_at: number;
          replay_id: string | null;
        }>(),
      env.DB.prepare(
        `SELECT id, format, difficulty, p1_user_id, p1_name, p2_name,
                winner_seat, winner_user_id, reason, created_at
         FROM match_replays
         WHERE mode = 'solo'
         ORDER BY created_at DESC
         LIMIT ?`,
      )
        .bind(limit)
        .all<{
          id: string;
          format: string;
          difficulty: string | null;
          p1_user_id: string | null;
          p1_name: string;
          p2_name: string;
          winner_seat: number | null;
          winner_user_id: string | null;
          reason: string | null;
          created_at: number;
        }>(),
    ]);

    const combined = [
      ...(pvpRes.results ?? []).map((m) => ({
        id: m.id,
        mode: 'pvp' as const,
        difficulty: null as string | null,
        roomCode: m.room_code,
        format: m.format,
        p1UserId: m.p1_user_id,
        p1Name: m.p1_name,
        p2UserId: m.p2_user_id,
        p2Name: m.p2_name,
        winnerSeat: m.winner_seat,
        winnerUserId: m.winner_user_id,
        reason: m.reason,
        replayId: m.replay_id,
        createdAt: m.created_at,
      })),
      ...(soloRes.results ?? []).map((s) => ({
        id: 'solo:' + s.id,
        mode: 'solo' as const,
        difficulty: s.difficulty,
        roomCode: 'SOLO',
        format: s.format,
        p1UserId: s.p1_user_id,
        p1Name: s.p1_name,
        p2UserId: null,
        p2Name: s.p2_name,
        winnerSeat: s.winner_seat,
        winnerUserId: s.winner_user_id,
        reason: s.reason,
        replayId: s.id,
        createdAt: s.created_at,
      })),
    ]
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, limit);

    return { status: 200, body: { matches: combined } };
  }

  // DELETE /api/admin/matches/:id
  const matchDel = pathname.match(/^\/api\/admin\/matches\/([^/]+)$/);
  if (method === 'DELETE' && matchDel) {
    const matchId = decodeURIComponent(matchDel[1]);
    const existing = await env.DB.prepare(
      'SELECT p1_user_id, p2_user_id, winner_seat, winner_user_id FROM matches WHERE id = ? LIMIT 1',
    )
      .bind(matchId)
      .first<{ p1_user_id: string | null; p2_user_id: string | null; winner_seat: number | null; winner_user_id: string | null }>();

    if (!existing) return { status: 404, body: { error: 'Match not found' } };

    const stmts = [
      env.DB.prepare('DELETE FROM matches WHERE id = ?').bind(matchId),
      env.DB.prepare('DELETE FROM match_replays WHERE match_id = ?').bind(matchId),
    ];
    const loserUserId = existing.winner_seat === 0 ? existing.p2_user_id : existing.winner_seat === 1 ? existing.p1_user_id : null;
    if (existing.winner_user_id) {
      stmts.push(env.DB.prepare('UPDATE users SET wins = MAX(0, wins - 1) WHERE id = ?').bind(existing.winner_user_id));
    }
    if (loserUserId) {
      stmts.push(env.DB.prepare('UPDATE users SET losses = MAX(0, losses - 1) WHERE id = ?').bind(loserUserId));
    }
    await env.DB.batch(stmts);
    return { status: 200, body: { ok: true, id: matchId } };
  }

  // PUT /api/admin/config
  if (method === 'PUT' && pathname === '/api/admin/config') {
    let payload: Record<string, unknown>;
    try { payload = (await request.json()) as Record<string, unknown>; }
    catch { return { status: 400, body: { error: 'Invalid JSON' } }; }

    const now = Date.now();
    const updates: Array<[string, string]> = [];

    if (typeof payload.announcement_text === 'string') {
      updates.push(['announcement_text', payload.announcement_text.trim().slice(0, 300)]);
    }
    if (payload.announcement_type === 'info' || payload.announcement_type === 'warning' || payload.announcement_type === 'maintenance') {
      updates.push(['announcement_type', payload.announcement_type]);
    }
    if (typeof payload.announcement_enabled === 'boolean') {
      updates.push(['announcement_enabled', payload.announcement_enabled ? 'true' : 'false']);
    }
    // Online Win Rewards launch is one-way: admins can only set it live, never back off.
    if (payload.win_rewards_live === true) updates.push(['win_rewards_live', 'true']);
    if (typeof payload.maintenance_mode === 'boolean') {
      updates.push(['maintenance_mode', payload.maintenance_mode ? 'true' : 'false']);
    }
    if (typeof payload.site_tagline === 'string') {
      updates.push(['site_tagline', payload.site_tagline.trim().slice(0, 140)]);
    }
    if (typeof payload.x_url === 'string') {
      const v = payload.x_url.trim();
      if (!v || /^https:\/\//i.test(v)) updates.push(['x_url', v.slice(0, 200)]);
    }
    if (typeof payload.discord_url === 'string') {
      const v = payload.discord_url.trim();
      if (!v || /^https:\/\//i.test(v)) updates.push(['discord_url', v.slice(0, 200)]);
    }
    if (typeof payload.github_url === 'string') {
      const v = payload.github_url.trim();
      if (!v || /^https:\/\//i.test(v)) updates.push(['github_url', v.slice(0, 200)]);
    }
    if (typeof payload.donation_url === 'string') {
      const v = payload.donation_url.trim();
      if (v && !/^https:\/\//i.test(v)) {
        return { status: 400, body: { error: 'Donation link must start with https:// (or leave blank to clear)' } };
      }
      updates.push(['donation_url', v.slice(0, 200)]);
    }

    if (updates.length > 0) {
      await env.DB.batch(
        updates.map(([key, value]) =>
          env.DB.prepare(
            `INSERT INTO site_config (key, value, updated_at) VALUES (?, ?, ?)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
          ).bind(key, value, now),
        ),
      );
    }

    const config = await getSiteConfig(env.DB);
    return { status: 200, body: { ok: true, config } };
  }

  // PUT /api/admin/holo-gloss  { cardId, gloss?, secondaryGloss? }
  // Only provided fields change. gloss null/'' = Auto; secondaryGloss null/''/'none' = no secondary gloss.
  if (method === 'PUT' && pathname === '/api/admin/holo-gloss') {
    let payload: Record<string, unknown>;
    try { payload = (await request.json()) as Record<string, unknown>; }
    catch { return { status: 400, body: { error: 'Invalid JSON' } }; }
    const cardId = typeof payload.cardId === 'string' ? payload.cardId.trim().slice(0, 48) : '';
    if (!cardId) return { status: 400, body: { error: 'cardId is required' } };
    const body: Record<string, unknown> = { ok: true };
    if ('gloss' in payload) {
      const gloss = payload.gloss == null ? '' : String(payload.gloss);
      if (gloss && !['common', 'rare', 'super-rare', 'secret-rare', 'gold-holo', 'holospot-prism', 'holospot-sunburst', 'holospot-gold-shatter', 'holospot-silver-shatter', 'holospot-nebula', 'holospot-sparkle', 'holospot-vortex'].includes(gloss)) {
        return { status: 400, body: { error: 'gloss must be common, rare, super-rare, secret-rare, a holospot finish, or empty for Auto' } };
      }
      const map = await readGlossMap(env.DB, 'holo_gloss_overrides');
      if (gloss) map[cardId] = gloss; else delete map[cardId];
      await writeGlossMap(env.DB, 'holo_gloss_overrides', map);
      body.holoGlossOverrides = map;
    }
    if ('secondaryGloss' in payload) {
      let sec = payload.secondaryGloss == null ? '' : String(payload.secondaryGloss);
      if (sec === 'none') sec = '';
      if (sec && !['rare', 'super-rare', 'secret-rare', 'gold-holo'].includes(sec)) {
        return { status: 400, body: { error: 'secondaryGloss must be rare, super-rare, secret-rare, or empty for none' } };
      }
      const map = await readGlossMap(env.DB, 'holo_secondary_gloss_overrides');
      if (sec) map[cardId] = sec; else delete map[cardId];
      await writeGlossMap(env.DB, 'holo_secondary_gloss_overrides', map);
      body.holoSecondaryGlossOverrides = map;
    }
    return { status: 200, body };
  }

  // POST /api/admin/assets
  if (method === 'POST' && pathname === '/api/admin/assets') {
    let payload: Record<string, unknown>;
    try { payload = (await request.json()) as Record<string, unknown>; }
    catch { return { status: 400, body: { error: 'Invalid JSON' } }; }

    const kind = typeof payload.kind === 'string' ? payload.kind.trim().toLowerCase() : '';
    if (!ALLOWED_ASSET_KINDS.has(kind as CustomAssetKind)) {
      return { status: 400, body: { error: 'Kind must be sleeve, summon, chakra, or holo_mask' } };
    }
    const name = typeof payload.name === 'string' ? payload.name.trim().slice(0, 48) : '';
    if (!name) return { status: 400, body: { error: 'Asset name is required' } };

    const dataUrl = typeof payload.dataUrl === 'string' ? payload.dataUrl.trim() : '';
    const imageUrl = typeof payload.imageUrl === 'string' ? payload.imageUrl.trim() : '';

    let mimeType = 'text/url';
    let dataB64 = '';
    let storedImageUrl: string | null = null;

    if (dataUrl) {
      const parsed = parseDataUrlImage(dataUrl);
      if (!parsed.ok) return { status: 400, body: { error: parsed.error } };
      mimeType = parsed.mimeType;
      dataB64 = parsed.dataB64;
    } else if (imageUrl) {
      if (!/^https:\/\//i.test(imageUrl) || imageUrl.length > 500) {
        return { status: 400, body: { error: 'Image URL must be a valid https:// link' } };
      }
      storedImageUrl = imageUrl;
    } else {
      return { status: 400, body: { error: 'Provide either an uploaded image (dataUrl) or an https imageUrl' } };
    }

    // Holo masks are keyed by card/art id (stored in name): a new save replaces any earlier mask for that art.
    if (kind === 'holo_mask') {
      await env.DB.prepare("DELETE FROM custom_assets WHERE kind = 'holo_mask' AND name = ?").bind(name).run();
    }

    const wantsProtected = payload.artistProtected === true;
    const protTiles = wantsProtected ? parseTiles(payload.tiles) : null;
    if (wantsProtected && (!protTiles || !dataUrl || !name.startsWith('alt__'))) {
      return { status: 400, body: { error: 'Protected artist cards need an uploaded scrambled image and a valid 4x4 tile order' } };
    }
    const id = `asset_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const now = Date.now();
    await env.DB.prepare(
      `INSERT INTO custom_assets (id, kind, name, mime_type, data_b64, image_url, created_at, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(id, kind, name, mimeType, dataB64, storedImageUrl, now, admin.id)
      .run();
    if (wantsProtected && protTiles) {
      const pm = await readProtected(env.DB);
      pm[id] = { assetId: id, artistHandle: cleanHandle(payload.artistHandle), tiles: protTiles };
      await writeJsonConfig(env.DB, 'protected_art', pm);
    }

    const origin = url.origin;
    return {
      status: 201,
      body: {
        asset: {
          id,
          kind,
          name,
          url: storedImageUrl ?? `${origin}/api/assets/${encodeURIComponent(id)}`,
          createdAt: now,
        },
      },
    };
  }

  // DELETE /api/admin/assets/:id
  const assetDel = pathname.match(/^\/api\/admin\/assets\/([^/]+)$/);
  if (method === 'DELETE' && assetDel) {
    const assetId = decodeURIComponent(assetDel[1]);
    await env.DB.prepare('DELETE FROM custom_assets WHERE id = ?').bind(assetId).run();
    const pm = await readProtected(env.DB);
    const pk = Object.keys(pm).filter((k) => pm[k].assetId === assetId);
    if (pk.length) { for (const k of pk) delete pm[k]; await writeJsonConfig(env.DB, 'protected_art', pm); }
    return { status: 200, body: { ok: true, id: assetId } };
  }

  // PUT /api/admin/card-overrides/:cardId
  const ovMatch = pathname.match(/^\/api\/admin\/card-overrides\/([^/]+)$/);
  if (ovMatch && method === 'PUT') {
    const cardId = decodeURIComponent(ovMatch[1]).trim().slice(0, 40);
    if (!cardId) return { status: 400, body: { error: 'Invalid card ID' } };
    let payload: Record<string, unknown>;
    try { payload = (await request.json()) as Record<string, unknown>; }
    catch { return { status: 400, body: { error: 'Invalid JSON' } }; }

    const existingRow = await env.DB.prepare('SELECT display_name, subtitle, notes FROM card_overrides WHERE card_id = ?')
      .bind(cardId).first<{ display_name: string; subtitle: string | null; notes: string | null }>();
    const displayName = typeof payload.displayName === 'string' ? payload.displayName.trim().slice(0, 80) : (existingRow?.display_name ?? '');
    const subtitle = 'subtitle' in payload
      ? (typeof payload.subtitle === 'string' ? payload.subtitle.trim().slice(0, 120) || null : null)
      : (existingRow?.subtitle ?? null);
    const notes = 'notes' in payload
      ? (typeof payload.notes === 'string' ? payload.notes.trim().slice(0, 300) || null : null)
      : (existingRow?.notes ?? null);
    const now = Date.now();

    const extras = await readJsonConfig<Record<string, CardOverrideExtra>>(env.DB, 'card_override_extras', {});
    const prevExtra: CardOverrideExtra = { ...(extras[cardId] ?? {}) };
    const nextExtra: CardOverrideExtra = { ...prevExtra };

    if (payload.clearArt === true) {
      if (prevExtra.artAssetId) {
        await env.DB.prepare('DELETE FROM custom_assets WHERE id = ?').bind(prevExtra.artAssetId).run();
      }
      delete nextExtra.artAssetId;
      delete nextExtra.artUrl;
    } else if (typeof payload.artDataUrl === 'string' && payload.artDataUrl.trim()) {
      const parsed = parseDataUrlImage(payload.artDataUrl.trim());
      if (!parsed.ok) return { status: 400, body: { error: parsed.error } };
      if (prevExtra.artAssetId) {
        await env.DB.prepare('DELETE FROM custom_assets WHERE id = ?').bind(prevExtra.artAssetId).run();
      }
      const assetId = `asset_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
      await env.DB.prepare(
        'INSERT INTO custom_assets (id, kind, name, mime_type, data_b64, image_url, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      ).bind(assetId, 'card_art', cardId, parsed.mimeType, parsed.dataB64, null, now, admin.id).run();
      nextExtra.artAssetId = assetId;
      delete nextExtra.artUrl;
    } else if (typeof payload.artUrl === 'string') {
      const u = payload.artUrl.trim();
      if (u) {
        if (!/^https:\/\//i.test(u) || u.length > 500) return { status: 400, body: { error: 'Art URL must be a valid https:// link' } };
        if (prevExtra.artAssetId) {
          await env.DB.prepare('DELETE FROM custom_assets WHERE id = ?').bind(prevExtra.artAssetId).run();
        }
        delete nextExtra.artAssetId;
        nextExtra.artUrl = u;
      }
    }

    if ('artistProtected' in payload || nextExtra.artAssetId) {
      const pm = await readProtected(env.DB);
      const was = pm[cardId];
      if (payload.artistProtected === true) {
        if (!nextExtra.artAssetId) return { status: 400, body: { error: 'Protected artist cards need uploaded art (not an external URL)' } };
        const tiles = parseTiles(payload.tiles);
        if (tiles) {
          pm[cardId] = { assetId: nextExtra.artAssetId, artistHandle: cleanHandle(payload.artistHandle), tiles };
        } else if (was && was.assetId === nextExtra.artAssetId && !payload.artDataUrl) {
          pm[cardId] = { ...was, artistHandle: 'artistHandle' in payload ? cleanHandle(payload.artistHandle) : was.artistHandle };
        } else {
          return { status: 400, body: { error: 'Protected artist cards need a valid 4x4 tile order' } };
        }
        await writeJsonConfig(env.DB, 'protected_art', pm);
      } else if (was) {
        if (was.assetId === nextExtra.artAssetId && payload.artistProtected !== false && !payload.artDataUrl) {
          // protection untouched by an unrelated edit
        } else if (was.assetId === nextExtra.artAssetId) {
          return { status: 400, body: { error: 'Upload the original art again to turn protection off or replace protected art' } };
        } else {
          delete pm[cardId];
          await writeJsonConfig(env.DB, 'protected_art', pm);
        }
      }
    }

    if ('objectPosition' in payload) {
      const pos = typeof payload.objectPosition === 'string' ? payload.objectPosition.trim().slice(0, 32) : '';
      if (pos) nextExtra.objectPosition = pos; else delete nextExtra.objectPosition;
    }
    if ('unlock' in payload) {
      const u = sanitizeAccessRule(payload.unlock);
      if (u === 'public') delete nextExtra.unlock; else nextExtra.unlock = u;
    }
    if ('effect' in payload) {
      const v = typeof payload.effect === 'string' ? payload.effect.trim().slice(0, 800) : '';
      if (v) nextExtra.effect = v; else delete nextExtra.effect;
    }
    if ('traits' in payload) {
      const v = typeof payload.traits === 'string' ? payload.traits.trim().slice(0, 160) : '';
      if (v) nextExtra.traits = v; else delete nextExtra.traits;
    }
    if ('genconNote' in payload) {
      const v = typeof payload.genconNote === 'string' ? payload.genconNote.trim().slice(0, 500) : '';
      if (v) nextExtra.genconNote = v; else delete nextExtra.genconNote;
    }
    if ('jumpFestaNote' in payload) {
      const v = typeof payload.jumpFestaNote === 'string' ? payload.jumpFestaNote.trim().slice(0, 500) : '';
      if (v) nextExtra.jumpFestaNote = v; else delete nextExtra.jumpFestaNote;
    }

    const hasExtra = Object.keys(nextExtra).length > 0;
    if (!displayName && !subtitle && !notes && !hasExtra) {
      return { status: 400, body: { error: 'Provide at least one override field (name, art, crop, effect, traits, or ruling note)' } };
    }

    await env.DB.prepare(
      `INSERT INTO card_overrides (card_id, display_name, subtitle, notes, updated_at, updated_by)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(card_id) DO UPDATE SET
         display_name = excluded.display_name,
         subtitle = excluded.subtitle,
         notes = excluded.notes,
         updated_at = excluded.updated_at,
         updated_by = excluded.updated_by`,
    )
      .bind(cardId, displayName, subtitle, notes, now, admin.id)
      .run();

    if (hasExtra) extras[cardId] = nextExtra; else delete extras[cardId];
    await writeJsonConfig(env.DB, 'card_override_extras', extras);

    const artUrl = nextExtra.artAssetId
      ? `${url.origin}/api/assets/${encodeURIComponent(nextExtra.artAssetId)}`
      : nextExtra.artUrl;

    return {
      status: 200,
      body: {
        ok: true,
        cardId,
        override: {
          displayName,
          ...(subtitle ? { subtitle } : {}),
          ...(notes ? { notes } : {}),
          ...nextExtra,
          ...(artUrl ? { artUrl } : {}),
        },
      },
    };
  }

  // DELETE /api/admin/card-overrides/:cardId
  if (ovMatch && method === 'DELETE') {
    const cardId = decodeURIComponent(ovMatch[1]).trim();
    const extras = await readJsonConfig<Record<string, CardOverrideExtra>>(env.DB, 'card_override_extras', {});
    const prevAsset = extras[cardId]?.artAssetId;
    if (prevAsset) {
      await env.DB.prepare('DELETE FROM custom_assets WHERE id = ?').bind(prevAsset).run();
    }
    delete extras[cardId];
    const pmDel = await readProtected(env.DB);
    if (pmDel[cardId]) { delete pmDel[cardId]; await writeJsonConfig(env.DB, 'protected_art', pmDel); }
    await Promise.all([
      env.DB.prepare('DELETE FROM card_overrides WHERE card_id = ?').bind(cardId).run(),
      writeJsonConfig(env.DB, 'card_override_extras', extras),
    ]);
    return { status: 200, body: { ok: true, cardId } };
  }

  // GET / PUT /api/admin/presets  (Card Studio 4-Layer Presets — never stores masks or raw PNGs)
  if (pathname === '/api/admin/presets' && (method === 'GET' || method === 'PUT')) {
    if (method === 'GET') {
      const presets = await readJsonConfig<CardStudioPreset[]>(env.DB, 'card_studio_presets', []);
      return { status: 200, body: { presets: Array.isArray(presets) ? presets : [] } };
    }
    const body = await jsonBody();
    if (!body || !Array.isArray(body.presets)) return { status: 400, body: { error: 'presets array is required' } };
    const clean: CardStudioPreset[] = [];
    for (const raw of body.presets.slice(0, 40)) {
      if (!raw || typeof raw !== 'object') continue;
      const r = raw as Record<string, unknown>;
      const name = typeof r.name === 'string' ? r.name.trim().slice(0, 48) : '';
      if (!name) continue;
      const id = typeof r.id === 'string' && r.id.trim() ? r.id.trim().slice(0, 32) : `preset_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
      const preset: CardStudioPreset = {
        id,
        name,
        ...(typeof r.holo === 'string' ? { holo: r.holo.slice(0, 32) } : {}),
        ...(typeof r.finish === 'string' ? { finish: r.finish.slice(0, 16) } : {}),
        updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : new Date().toISOString(),
      };
      if (r.borderFoil && typeof r.borderFoil === 'object') {
        const bf = r.borderFoil as Record<string, unknown>;
        if (typeof bf.color === 'string') {
          preset.borderFoil = { color: bf.color.slice(0, 24), darkText: bf.darkText === true };
        }
      } else if (r.borderFoil === null) {
        preset.borderFoil = null;
      }
      if (r.emboss && typeof r.emboss === 'object') {
        const em = r.emboss as Record<string, unknown>;
        const opts = em.opts && typeof em.opts === 'object' ? (em.opts as Record<string, unknown>) : undefined;
        preset.emboss = {
          enabled: em.enabled !== false,
          ...(opts ? { opts } : {}),
          flip: em.flip === true,
        };
      } else if (r.emboss === null) {
        preset.emboss = null;
      }
      clean.push(preset);
    }
    await writeJsonConfig(env.DB, 'card_studio_presets', clean);
    return { status: 200, body: { ok: true, presets: clean } };
  }

  // GET / POST / PUT / DELETE /api/admin/cosmetics  (Sleeves & Deck Covers with access rules)
  if (pathname === '/api/admin/cosmetics' && method === 'GET') {
    const [rows, rules] = await Promise.all([
      env.DB.prepare("SELECT id, kind, name, image_url, created_at FROM custom_assets WHERE kind IN ('sleeve', 'cover') ORDER BY created_at DESC")
        .all<{ id: string; kind: 'sleeve' | 'cover'; name: string; image_url: string | null; created_at: number }>(),
      readJsonConfig<Record<string, AccessRule>>(env.DB, 'cosmetic_rules', {}),
    ]);
    const items = (rows.results ?? []).map((a) => ({
      id: a.id,
      kind: a.kind,
      name: a.name,
      url: a.image_url ? a.image_url : `${url.origin}/api/assets/${encodeURIComponent(a.id)}`,
      access: rules[a.id] ?? 'public',
      createdAt: a.created_at,
    }));
    return { status: 200, body: { items } };
  }

  if (pathname === '/api/admin/cosmetics' && method === 'POST') {
    const body = await jsonBody();
    if (!body) return { status: 400, body: { error: 'Invalid JSON' } };
    const kind = body.kind === 'cover' ? 'cover' : body.kind === 'sleeve' ? 'sleeve' : '';
    if (!kind) return { status: 400, body: { error: 'kind must be sleeve or cover' } };
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 48) : '';
    if (!name) return { status: 400, body: { error: 'Display name is required' } };
    const access = sanitizeAccessRule(body.access);
    const dataUrl = typeof body.dataUrl === 'string' ? body.dataUrl.trim() : '';
    const imageUrl = typeof body.imageUrl === 'string' ? body.imageUrl.trim() : '';

    let mimeType = 'text/url';
    let dataB64 = '';
    let storedImageUrl: string | null = null;
    if (dataUrl) {
      const parsed = parseDataUrlImage(dataUrl);
      if (!parsed.ok) return { status: 400, body: { error: parsed.error } };
      mimeType = parsed.mimeType;
      dataB64 = parsed.dataB64;
    } else if (imageUrl) {
      if (!/^https:\/\//i.test(imageUrl) || imageUrl.length > 500) return { status: 400, body: { error: 'Image URL must be a valid https:// link' } };
      storedImageUrl = imageUrl;
    } else {
      return { status: 400, body: { error: 'Upload an image or provide an https:// URL' } };
    }

    const id = `asset_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const now = Date.now();
    await env.DB.prepare(
      'INSERT INTO custom_assets (id, kind, name, mime_type, data_b64, image_url, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    ).bind(id, kind, name, mimeType, dataB64, storedImageUrl, now, admin.id).run();

    const rules = await readJsonConfig<Record<string, AccessRule>>(env.DB, 'cosmetic_rules', {});
    if (access === 'public') delete rules[id]; else rules[id] = access;
    await writeJsonConfig(env.DB, 'cosmetic_rules', rules);

    return {
      status: 201,
      body: {
        item: {
          id,
          kind,
          name,
          url: storedImageUrl ?? `${url.origin}/api/assets/${encodeURIComponent(id)}`,
          access,
          createdAt: now,
        },
      },
    };
  }

  const cosmMatch = pathname.match(/^\/api\/admin\/cosmetics\/([^/]+)$/);
  if (cosmMatch && method === 'PUT') {
    const id = decodeURIComponent(cosmMatch[1]);
    const body = await jsonBody();
    if (!body) return { status: 400, body: { error: 'Invalid JSON' } };
    const access = sanitizeAccessRule(body.access);
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 48) : '';
    if (name) {
      await env.DB.prepare('UPDATE custom_assets SET name = ? WHERE id = ?').bind(name, id).run();
    }
    const rules = await readJsonConfig<Record<string, AccessRule>>(env.DB, 'cosmetic_rules', {});
    if (access === 'public') delete rules[id]; else rules[id] = access;
    await writeJsonConfig(env.DB, 'cosmetic_rules', rules);
    return { status: 200, body: { ok: true, id, access, ...(name ? { name } : {}) } };
  }

  if (cosmMatch && method === 'DELETE') {
    const id = decodeURIComponent(cosmMatch[1]);
    const rules = await readJsonConfig<Record<string, AccessRule>>(env.DB, 'cosmetic_rules', {});
    delete rules[id];
    await Promise.all([
      env.DB.prepare('DELETE FROM custom_assets WHERE id = ?').bind(id).run(),
      writeJsonConfig(env.DB, 'cosmetic_rules', rules),
    ]);
    return { status: 200, body: { ok: true, id } };
  }

  // Multi-Post News & Patch Notes Publisher (/api/admin/news/posts)
  if (pathname === '/api/admin/news/posts' && method === 'GET') {
    const posts = await readJsonConfig<NewsPost[]>(env.DB, 'news_posts', []);
    return { status: 200, body: { posts: Array.isArray(posts) ? posts : [] } };
  }

  if (pathname === '/api/admin/news/posts' && method === 'POST') {
    const body = await jsonBody();
    if (!body) return { status: 400, body: { error: 'Invalid JSON' } };
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 100) : '';
    const text = typeof body.body === 'string' ? body.body.trim().slice(0, 3000) : '';
    const category: NewsPostCategory = typeof body.category === 'string' && ALLOWED_NEWS_CATS.has(body.category as NewsPostCategory)
      ? (body.category as NewsPostCategory) : 'update';
    const pinned = body.pinned === true;
    if (!title || !text) return { status: 400, body: { error: 'Title and body are required' } };
    const posts = await readJsonConfig<NewsPost[]>(env.DB, 'news_posts', []);
    const post: NewsPost = {
      id: `post_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
      title,
      category,
      body: text,
      ...(pinned ? { pinned: true } : {}),
      createdAt: new Date().toISOString(),
    };
    const next = [post, ...(Array.isArray(posts) ? posts : [])].slice(0, 50);
    await writeJsonConfig(env.DB, 'news_posts', next);
    return { status: 201, body: { ok: true, post, posts: next } };
  }

  const newsPostMatch = pathname.match(/^\/api\/admin\/news\/posts\/([^/]+)$/);
  if (newsPostMatch && method === 'PUT') {
    const id = decodeURIComponent(newsPostMatch[1]);
    const body = await jsonBody();
    if (!body) return { status: 400, body: { error: 'Invalid JSON' } };
    const posts = await readJsonConfig<NewsPost[]>(env.DB, 'news_posts', []);
    const idx = posts.findIndex((p) => p.id === id);
    if (idx < 0) return { status: 404, body: { error: 'Post not found' } };
    const cur = posts[idx];
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 100) : cur.title;
    const text = typeof body.body === 'string' ? body.body.trim().slice(0, 3000) : cur.body;
    const category: NewsPostCategory = typeof body.category === 'string' && ALLOWED_NEWS_CATS.has(body.category as NewsPostCategory)
      ? (body.category as NewsPostCategory) : cur.category;
    const pinned = typeof body.pinned === 'boolean' ? body.pinned : Boolean(cur.pinned);
    if (!title || !text) return { status: 400, body: { error: 'Title and body are required' } };
    const updated: NewsPost = { ...cur, title, category, body: text, ...(pinned ? { pinned: true } : { pinned: undefined }) };
    if (!pinned) delete updated.pinned;
    posts[idx] = updated;
    await writeJsonConfig(env.DB, 'news_posts', posts);
    return { status: 200, body: { ok: true, post: updated, posts } };
  }

  if (newsPostMatch && method === 'DELETE') {
    const id = decodeURIComponent(newsPostMatch[1]);
    const posts = await readJsonConfig<NewsPost[]>(env.DB, 'news_posts', []);
    const next = posts.filter((p) => p.id !== id);
    await writeJsonConfig(env.DB, 'news_posts', next);
    return { status: 200, body: { ok: true, id, posts: next } };
  }

  // PUT /api/admin/news  { title, body, tag? }
  if (method === 'PUT' && pathname === '/api/admin/news') {
    let payload: Record<string, unknown>;
    try { payload = (await request.json()) as Record<string, unknown>; }
    catch { return { status: 400, body: { error: 'Invalid JSON' } }; }

    const title = typeof payload.title === 'string' ? payload.title.trim().slice(0, 100) : '';
    const bodyText = typeof payload.body === 'string' ? payload.body.trim().slice(0, 2000) : '';
    const tag = typeof payload.tag === 'string' ? payload.tag.trim().slice(0, 24) : '';
    if (!title || !bodyText) {
      return { status: 400, body: { error: 'Title and message body are required' } };
    }

    const news: NewsAnnouncement = {
      id: `news_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
      title,
      body: bodyText,
      ...(tag ? { tag } : {}),
      updatedAt: new Date().toISOString(),
    };
    const now = Date.now();
    await env.DB.prepare(
      `INSERT INTO site_config (key, value, updated_at) VALUES ('news_announcement', ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    )
      .bind(JSON.stringify(news), now)
      .run();

    return { status: 200, body: { ok: true, news } };
  }

  // DELETE /api/admin/news
  if (method === 'DELETE' && pathname === '/api/admin/news') {
    await env.DB.prepare("DELETE FROM site_config WHERE key = 'news_announcement'").run();
    return { status: 200, body: { ok: true, news: null } };
  }

  // GET /api/admin/bugs
  if (method === 'GET' && pathname === '/api/admin/bugs') {
    await ensureBugReportsTable(env.DB);
    const statusFilter = url.searchParams.get('status');
    const query =
      statusFilter === 'open' || statusFilter === 'resolved'
        ? env.DB.prepare(
            'SELECT id, username, category, message, context, status, created_at FROM bug_reports WHERE status = ? ORDER BY created_at DESC LIMIT 100',
          ).bind(statusFilter)
        : env.DB.prepare(
            'SELECT id, username, category, message, context, status, created_at FROM bug_reports ORDER BY created_at DESC LIMIT 100',
          );
    const [res, openRes] = await Promise.all([
      query.all<{ id: string; username: string | null; category: string; message: string; context: string | null; status: 'open' | 'resolved'; created_at: string }>(),
      env.DB.prepare("SELECT COUNT(*) AS c FROM bug_reports WHERE status = 'open'").first<{ c: number }>(),
    ]);
    const bugs: BugReport[] = (res.results ?? []).map((r) => ({
      id: r.id,
      username: r.username,
      category: r.category,
      message: r.message,
      context: r.context,
      status: r.status === 'resolved' ? 'resolved' : 'open',
      createdAt: r.created_at,
    }));
    return { status: 200, body: { bugs, openCount: openRes?.c ?? 0 } };
  }

  // PATCH /api/admin/bugs/:id  { status: 'open' | 'resolved' }
  const bugMatch = pathname.match(/^\/api\/admin\/bugs\/([^/]+)$/);
  if (bugMatch && method === 'PATCH') {
    await ensureBugReportsTable(env.DB);
    const bugId = decodeURIComponent(bugMatch[1]);
    let payload: Record<string, unknown>;
    try { payload = (await request.json()) as Record<string, unknown>; }
    catch { return { status: 400, body: { error: 'Invalid JSON' } }; }
    const status = payload.status === 'resolved' ? 'resolved' : payload.status === 'open' ? 'open' : null;
    if (!status) return { status: 400, body: { error: "status must be 'open' or 'resolved'" } };
    await env.DB.prepare('UPDATE bug_reports SET status = ? WHERE id = ?').bind(status, bugId).run();
    return { status: 200, body: { ok: true, id: bugId, status } };
  }

  // DELETE /api/admin/bugs/:id
  if (bugMatch && method === 'DELETE') {
    await ensureBugReportsTable(env.DB);
    const bugId = decodeURIComponent(bugMatch[1]);
    await env.DB.prepare('DELETE FROM bug_reports WHERE id = ?').bind(bugId).run();
    return { status: 200, body: { ok: true, id: bugId } };
  }

  // GET /api/admin/custom-cards (admin list; same shape as public)
  if (method === 'GET' && pathname === '/api/admin/custom-cards') {
    return { status: 200, body: await handleListCustomCards(request, env) as unknown as Record<string, unknown> };
  }

  // POST /api/admin/custom-cards  { cardType: 'chakra' | 'summon', name, imageData }
  if (method === 'POST' && pathname === '/api/admin/custom-cards') {
    let payload: Record<string, unknown>;
    try { payload = (await request.json()) as Record<string, unknown>; }
    catch { return { status: 400, body: { error: 'Invalid JSON' } }; }
    const cardType = payload.cardType;
    if (cardType !== 'chakra' && cardType !== 'summon') return { status: 400, body: { error: "cardType must be 'chakra' or 'summon'" } };
    const name = typeof payload.name === 'string' ? payload.name.trim() : '';
    if (name.length < 1 || name.length > 60) return { status: 400, body: { error: 'Card name must be 1-60 characters' } };
    const imageData = typeof payload.imageData === 'string' ? payload.imageData.trim() : '';
    const im = imageData.match(/^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/);
    if (!im) return { status: 400, body: { error: 'imageData must be a WebP, PNG, or JPEG data URL' } };
    if (imageData.length > MAX_CUSTOM_CARD_CHARS) return { status: 413, body: { error: 'Card image is too large (max ~900KB)' } };
    await ensureCustomCardsTable(env.DB);
    const id = `cc_${Date.now().toString(36)}_${crypto.randomUUID().replace(/-/g, '').slice(0, 8)}`;
    const createdAt = new Date().toISOString();
    await env.DB.prepare(
      'INSERT INTO custom_cards (id, card_type, name, image_data, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).bind(id, cardType, name, imageData, admin.username, createdAt).run();
    return {
      status: 201,
      body: { card: customCardOut(url.origin, { id, card_type: cardType, name, created_at: createdAt }) },
    };
  }

  // DELETE /api/admin/custom-cards/:id
  const ccDel = pathname.match(/^\/api\/admin\/custom-cards\/([^/]+)$/);
  if (method === 'DELETE' && ccDel) {
    const cardId = decodeURIComponent(ccDel[1]);
    await ensureCustomCardsTable(env.DB);
    const stmts = [
      env.DB.prepare('DELETE FROM custom_cards WHERE id = ?').bind(cardId),
      env.DB.prepare("DELETE FROM custom_assets WHERE kind = 'holo_mask' AND name = ?").bind(cardId),
    ];
    await env.DB.batch(stmts);
    for (const key of ['holo_gloss_overrides', 'holo_secondary_gloss_overrides']) {
      const map = await readGlossMap(env.DB, key);
      if (cardId in map) { delete map[cardId]; await writeGlossMap(env.DB, key, map); }
    }
    return { status: 200, body: { ok: true, id: cardId } };
  }

  return { status: 404, body: { error: 'Admin endpoint not found' } };
}
