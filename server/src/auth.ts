import { isUsernameBlocked, type ProfanityRules } from './profanity';
import { ensureMatchReplaysTable } from './replays';
// Player authentication, password hashing (Web Crypto PBKDF2-SHA256), and session management.
import type { CfD1Database, Env } from './cf-types';
import { getSignals, samePlayer, saveSignals, SIGNUP_WINDOW_MS } from './anti-alt';

export type UserRole = 'player' | 'mod' | 'admin';

export interface UserRow {
  id: string;
  username: string;
  username_lower: string;
  email: string | null;
  email_lower: string | null;
  password_hash: string;
  role: UserRole;
  banned: number;
  ban_reason: string | null;
  wins: number;
  losses: number;
  elo: number;
  created_at: number;
  last_seen_at: number;
  referral_count?: number;
  alt_leaders_unlocked?: number;
  username_changes?: number;
  red_wins?: number;
  blue_wins?: number;
}

export interface PublicUser {
  id: string;
  username: string;
  email: string | null;
  role: UserRole;
  banned: boolean;
  banReason: string | null;
  wins: number;
  losses: number;
  elo: number;
  createdAt: number;
  lastSeenAt: number;
  referralCount: number;
  altLeadersUnlocked: boolean;
  usernameChanges: number;
  redWins: number;
  blueWins: number;
}

export const DEFAULT_ADMIN_EMAIL = 'collinsellsinternet@gmail.com';
export const PBKDF2_ITERATIONS = 100_000;
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

const USERNAME_RE = /^[a-zA-Z0-9_-]{3,18}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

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

function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits'],
  );
  const derived = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    keyMaterial,
    256,
  );
  return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${bytesToBase64(salt)}$${bytesToBase64(new Uint8Array(derived))}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256') return false;
  const iterations = Number.parseInt(parts[1], 10);
  if (!Number.isFinite(iterations) || iterations < 10_000 || iterations > 1_000_000) return false;
  let salt: Uint8Array<ArrayBuffer>;
  let expected: Uint8Array<ArrayBuffer>;
  try {
    salt = base64ToBytes(parts[2]);
    expected = base64ToBytes(parts[3]);
  } catch {
    return false;
  }
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits'],
  );
  const derived = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    keyMaterial,
    expected.length * 8,
  );
  return timingSafeEqual(new Uint8Array(derived), expected);
}

export function generateSessionToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return bytesToHex(new Uint8Array(digest));
}

export function validateUsername(raw: unknown, opts?: { allowReserved?: boolean; customRules?: ProfanityRules }): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') return { ok: false, error: 'Username is required' };
  const trimmed = raw.trim();
  if (!USERNAME_RE.test(trimmed)) {
    return { ok: false, error: 'Username must be 3-18 characters (letters, numbers, _ or -)' };
  }
  if (isUsernameBlocked(trimmed, opts, opts?.customRules)) {
    return { ok: false, error: 'That username is not allowed. Please choose another.' };
  }
  return { ok: true, value: trimmed };
}

/** Loads the live admin-managed profanity rules; empty rules if unset or unreadable. */
export async function loadProfanityRules(db: CfD1Database): Promise<ProfanityRules> {
  const row = await db.prepare("SELECT value FROM site_config WHERE key = 'profanity_config'").first<{ value: string }>().catch(() => null);
  try {
    const v = JSON.parse(row?.value ?? '{}') as Partial<ProfanityRules>;
    const list = (a: unknown) => (Array.isArray(a) ? a.filter((x): x is string => typeof x === 'string') : []);
    return { extraBlocked: list(v.extraBlocked), extraAllowed: list(v.extraAllowed) };
  } catch {
    return { extraBlocked: [], extraAllowed: [] };
  }
}

export function validateEmail(raw: unknown): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') return { ok: false, error: 'Email is required' };
  const trimmed = raw.trim();
  if (trimmed.length > 120 || !EMAIL_RE.test(trimmed)) {
    return { ok: false, error: 'Please enter a valid email address' };
  }
  return { ok: true, value: trimmed };
}

export function validatePassword(raw: unknown): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') return { ok: false, error: 'Password is required' };
  if (raw.length < 6) return { ok: false, error: 'Password must be at least 6 characters' };
  if (raw.length > 128) return { ok: false, error: 'Password is too long' };
  return { ok: true, value: raw };
}

export function computeEloDelta(winnerElo: number, loserElo: number, k = 24): { winnerNew: number; loserNew: number } {
  const expectedWinner = 1 / (1 + Math.pow(10, (loserElo - winnerElo) / 400));
  const delta = Math.max(1, Math.round(k * (1 - expectedWinner)));
  return {
    winnerNew: winnerElo + delta,
    loserNew: Math.max(100, loserElo - delta),
  };
}

let winColsReady: Promise<void> | null = null;
/** Adds users.red_wins / users.blue_wins (Online Win Rewards) if the live D1 has not been migrated yet. Runs once per isolate. */
export function ensureWinRewardColumns(db: CfD1Database): Promise<void> {
  winColsReady ??= (async () => {
    const info = await db.prepare('PRAGMA table_info(users)').all<{ name: string }>();
    const have = new Set((info.results ?? []).map((c) => c.name));
    for (const col of ['signup_ip_hash', 'device_id_hash', 'last_ip_hash', 'last_device_id_hash']) {
      if (!have.has(col)) await db.prepare('ALTER TABLE users ADD COLUMN ' + col + ' TEXT').run().catch(() => { /* added concurrently */ });
    }
    for (const col of ['red_wins', 'blue_wins']) {
      if (!have.has(col)) await db.prepare(`ALTER TABLE users ADD COLUMN ${col} INTEGER NOT NULL DEFAULT 0`).run().catch(() => { /* added concurrently */ });
    }
  })().catch(() => { winColsReady = null; });
  return winColsReady;
}

export function toPublicUser(row: UserRow): PublicUser {
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    role: row.role,
    banned: row.banned === 1,
    banReason: row.ban_reason ?? null,
    wins: row.wins,
    losses: row.losses,
    elo: row.elo,
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
    referralCount: row.referral_count ?? 0,
    altLeadersUnlocked: row.alt_leaders_unlocked === 1 || row.role === 'admin',
    usernameChanges: Number(row.username_changes ?? 0),
    redWins: Number(row.red_wins ?? 0),
    blueWins: Number(row.blue_wins ?? 0),
  };
}

export function extractBearerToken(request: Request, allowQueryToken = false): string | null {
  const auth = request.headers.get('Authorization');
  if (auth && auth.toLowerCase().startsWith('bearer ')) {
    const token = auth.slice(7).trim();
    if (token.length >= 16) return token;
  }
  if (allowQueryToken) {
    const url = new URL(request.url);
    const qToken = url.searchParams.get('token')?.trim() ?? '';
    if (qToken.length >= 16) return qToken;
  }
  return null;
}

export type AuthResult =
  | { ok: true; user: PublicUser; tokenHash: string }
  | { ok: false; status: 401 | 403; error: string };

export async function authenticateRequest(
  env: Env,
  request: Request,
  opts: { touchLastSeen?: boolean; allowQueryToken?: boolean } = {},
): Promise<AuthResult> {
  await ensureWinRewardColumns(env.DB);
  const token = extractBearerToken(request, opts.allowQueryToken === true);
  if (!token) return { ok: false, status: 401, error: 'Authentication required' };

  const tokenHash = await hashToken(token);
  const now = Date.now();

  const row = await env.DB.prepare(
    `SELECT u.id, u.username, u.username_lower, u.email, u.email_lower, u.password_hash,
            u.role, u.banned, u.ban_reason, u.wins, u.losses, u.elo, u.created_at, u.last_seen_at, u.referral_count, u.alt_leaders_unlocked, u.username_changes, u.red_wins, u.blue_wins,
            s.expires_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?`,
  )
    .bind(tokenHash)
    .first<UserRow & { expires_at: number }>();

  if (!row || row.expires_at <= now) {
    if (row) {
      await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
    }
    return { ok: false, status: 401, error: 'Session expired or invalid' };
  }

  if (row.banned === 1) {
    const reason = row.ban_reason ? `: ${row.ban_reason}` : '';
    return { ok: false, status: 403, error: `Account banned${reason}` };
  }

  if (opts.touchLastSeen !== false && now - row.last_seen_at > 30_000) {
    await env.DB.prepare('UPDATE users SET last_seen_at = ? WHERE id = ?').bind(now, row.id).run();
    row.last_seen_at = now;
  }

  return { ok: true, user: toPublicUser(row), tokenHash };
}

async function createSession(db: CfD1Database, userId: string, now: number): Promise<string> {
  const token = generateSessionToken();
  const tokenHash = await hashToken(token);
  await db
    .prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
    .bind(tokenHash, userId, now + SESSION_TTL_MS, now)
    .run();
  return token;
}

const AGE_GATE_ERROR = 'Players must be 14 or older to create an account.';

function intField(v: unknown): number | null {
  if (typeof v === 'number' && Number.isInteger(v)) return v;
  if (typeof v === 'string' && /^\d{1,4}$/.test(v.trim())) return Number(v.trim());
  return null;
}

/** Age gate: true only for a real, non-future birth date of someone at least 14 today (UTC). The birth date is never stored. */
export function passesAgeGate(payload: Record<string, unknown>, now = new Date()): boolean {
  const y = intField(payload.birthYear);
  const m = intField(payload.birthMonth);
  const d = intField(payload.birthDay);
  if (y === null || m === null || d === null) return false;
  if (y < 1900 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const born = new Date(Date.UTC(y, m - 1, d));
  if (born.getUTCFullYear() !== y || born.getUTCMonth() !== m - 1 || born.getUTCDate() !== d) return false;
  const ty = now.getUTCFullYear();
  const tm = now.getUTCMonth() + 1;
  const td = now.getUTCDate();
  if (Date.UTC(y, m - 1, d) > Date.UTC(ty, tm - 1, td)) return false;
  let age = ty - y;
  if (tm < m || (tm === m && td < d)) age--;
  return age >= 14;
}

export async function handleRegister(
  request: Request,
  env: Env,
): Promise<{ status: number; body: Record<string, unknown> }> {
  await ensureWinRewardColumns(env.DB);
  let payload: Record<string, unknown>;
  try {
    payload = (await request.json()) as Record<string, unknown>;
  } catch {
    return { status: 400, body: { error: 'Invalid JSON body' } };
  }

  // Age gate runs before any other validation or DB access, so underage sign-ups are never processed or stored.
  if (typeof payload !== 'object' || payload === null || !passesAgeGate(payload)) return { status: 403, body: { error: AGE_GATE_ERROR } };

  const uCheck = validateUsername(payload.username, { customRules: await loadProfanityRules(env.DB) });
  if (!uCheck.ok) return { status: 400, body: { error: uCheck.error } };
  const pCheck = validatePassword(payload.password);
  if (!pCheck.ok) return { status: 400, body: { error: pCheck.error } };

  // Email is optional: missing, null, or blank stores NULL.
  let email: string | null = null;
  const rawEmail = payload.email;
  if (rawEmail !== undefined && rawEmail !== null && !(typeof rawEmail === 'string' && rawEmail.trim() === '')) {
    const eCheck = validateEmail(rawEmail);
    if (!eCheck.ok) return { status: 400, body: { error: eCheck.error } };
    email = eCheck.value;
  }

  const username = uCheck.value;
  const usernameLower = username.toLowerCase();
  const emailLower = email === null ? null : email.toLowerCase();

  const existing = await env.DB.prepare(
    'SELECT username_lower FROM users WHERE username_lower = ? OR (email_lower IS NOT NULL AND email_lower = ?) LIMIT 1',
  )
    .bind(usernameLower, emailLower)
    .first<{ username_lower: string }>();

  if (existing) {
    if (existing.username_lower === usernameLower) {
      return { status: 409, body: { error: 'That username is already taken' } };
    }
    return { status: 409, body: { error: 'An account with that email already exists' } };
  }

  const adminEmail = (env.ADMIN_EMAIL || DEFAULT_ADMIN_EMAIL).trim().toLowerCase();
  const role: UserRole = emailLower !== null && emailLower === adminEmail ? 'admin' : 'player';
  const id = crypto.randomUUID();
  const now = Date.now();
  const passwordHash = await hashPassword(pCheck.value);

  const signals = await getSignals(request, payload);
  const device = signals.deviceHashes[0] ?? null;

  // Admin Portal requests authenticated as an admin are exempt from the sign-up limit.
  let exempt = role === 'admin';
  if (!exempt && request.headers.has('Authorization')) {
    const caller = await authenticateRequest(env, request, { touchLastSeen: false });
    exempt = caller.ok && caller.user.role === 'admin';
  }

  // Optional referral: a matching existing username (case-insensitive) credits the referrer and unlocks their Alt Art Leaders.
  let referredBy: string | null = null;
  const ref = typeof payload.ref === 'string' ? payload.ref.trim().replace(/^@/, '') : '';
  if (ref && ref.toLowerCase() !== usernameLower) {
    const referrer = await env.DB.prepare('SELECT id, signup_ip_hash, last_ip_hash, device_id_hash, last_device_id_hash FROM users WHERE username_lower = ? LIMIT 1')
      .bind(ref.toLowerCase())
      .first<{ id: string; signup_ip_hash: string | null; last_ip_hash: string | null; device_id_hash: string | null; last_device_id_hash: string | null }>();
    if (referrer) {
      const devices = [referrer.device_id_hash, referrer.last_device_id_hash].filter((v): v is string => !!v);
      const self = samePlayer(signals, { ipHash: referrer.signup_ip_hash, deviceHashes: devices })
        || samePlayer(signals, { ipHash: referrer.last_ip_hash, deviceHashes: devices });
      referredBy = self ? null : referrer.id;
    }
  }

  const conditions: string[] = [];
  const conditionArgs: unknown[] = [];
  if (!exempt) {
    for (const d of signals.deviceHashes) {
      conditions.push('device_id_hash = ? OR last_device_id_hash = ?');
      conditionArgs.push(d, d);
    }
    if (signals.ipHash) {
      conditions.push('(signup_ip_hash = ? AND created_at > ?)');
      conditionArgs.push(signals.ipHash, now - SIGNUP_WINDOW_MS);
    }
  }

  // New accounts start locked (admins are always treated as unlocked). The conditional insert is atomic.
  await env.DB.prepare(
    'INSERT INTO users ' +
    '(id, username, username_lower, email, email_lower, password_hash, role, banned, ban_reason, wins, losses, elo, created_at, last_seen_at, referred_by, referral_count, alt_leaders_unlocked, signup_ip_hash, device_id_hash, last_ip_hash, last_device_id_hash) ' +
    'SELECT ?, ?, ?, ?, ?, ?, ?, 0, NULL, 0, 0, 1000, ?, ?, ?, 0, 0, ?, ?, ?, ?' +
    (conditions.length ? ' WHERE NOT EXISTS (SELECT 1 FROM users WHERE ' + conditions.join(' OR ') + ')' : ''),
  )
    .bind(id, username, usernameLower, email, emailLower, passwordHash, role, now, now, referredBy, signals.ipHash, device, signals.ipHash, device, ...conditionArgs)
    .run();

  if (conditions.length) {
    const created = await env.DB.prepare('SELECT id FROM users WHERE id = ?').bind(id).first<{ id: string }>();
    if (!created) {
      return { status: 429, body: { error: 'Only one account per player is allowed.', code: 'signup_limit' } };
    }
  }

  if (referredBy) {
    await env.DB.prepare('UPDATE users SET referral_count = referral_count + 1, alt_leaders_unlocked = 1 WHERE id = ?')
      .bind(referredBy)
      .run();
  }

  const token = await createSession(env.DB, id, now);
  const user: PublicUser = {
    id,
    username,
    email,
    role,
    banned: false,
    banReason: null,
    wins: 0,
    losses: 0,
    elo: 1000,
    createdAt: now,
    lastSeenAt: now,
    referralCount: 0,
    altLeadersUnlocked: role === 'admin',
    usernameChanges: 0,
    redWins: 0,
    blueWins: 0,
  };

  return { status: 201, body: { token, user } };
}

export async function handleLogin(
  request: Request,
  env: Env,
): Promise<{ status: number; body: Record<string, unknown> }> {
  await ensureWinRewardColumns(env.DB);
  let payload: Record<string, unknown>;
  try {
    payload = (await request.json()) as Record<string, unknown>;
  } catch {
    return { status: 400, body: { error: 'Invalid JSON body' } };
  }

  const rawIdentifier = typeof payload.identifier === 'string' ? payload.identifier.trim() : '';
  const rawPassword = typeof payload.password === 'string' ? payload.password : '';
  if (!rawIdentifier || !rawPassword) {
    return { status: 400, body: { error: 'Username/email and password are required' } };
  }

  const identLower = rawIdentifier.toLowerCase();
  const row = await env.DB.prepare(
    `SELECT id, username, username_lower, email, email_lower, password_hash,
            role, banned, ban_reason, wins, losses, elo, created_at, last_seen_at, referral_count, alt_leaders_unlocked, username_changes, red_wins, blue_wins
     FROM users
     WHERE username_lower = ? OR (email_lower IS NOT NULL AND email_lower = ?)
     LIMIT 1`,
  )
    .bind(identLower, identLower)
    .first<UserRow>();

  if (!row) {
    return { status: 401, body: { error: 'Invalid username/email or password' } };
  }

  const valid = await verifyPassword(rawPassword, row.password_hash);
  if (!valid) {
    return { status: 401, body: { error: 'Invalid username/email or password' } };
  }

  if (row.banned === 1) {
    const reason = row.ban_reason ? `: ${row.ban_reason}` : '';
    return { status: 403, body: { error: `Account banned${reason}` } };
  }

  const now = Date.now();
  await env.DB.prepare('UPDATE users SET last_seen_at = ? WHERE id = ?').bind(now, row.id).run();
  row.last_seen_at = now;
  await saveSignals(env.DB, row.id, await getSignals(request, payload));

  const token = await createSession(env.DB, row.id, now);
  return { status: 200, body: { token, user: toPublicUser(row) } };
}

export async function handleLogout(
  request: Request,
  env: Env,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const token = extractBearerToken(request);
  if (token) {
    const tokenHash = await hashToken(token);
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
  }
  return { status: 200, body: { ok: true } };
}

export async function handleDeleteMe(
  request: Request,
  env: Env,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const auth = await authenticateRequest(env, request, { touchLastSeen: false });
  if (!auth.ok) return { status: auth.status, body: { error: auth.error } };

  let payload: Record<string, unknown> = {};
  try {
    payload = (await request.json()) as Record<string, unknown>;
  } catch { /* missing body -> password required */ }
  const password = typeof payload?.password === 'string' ? payload.password : '';
  if (!password) return { status: 400, body: { error: 'Password is required to delete your account' } };

  const row = await env.DB.prepare('SELECT password_hash FROM users WHERE id = ?')
    .bind(auth.user.id)
    .first<{ password_hash: string }>();
  if (!row || !(await verifyPassword(password, row.password_hash))) {
    return { status: 401, body: { error: 'Incorrect password' } };
  }

  const id = auth.user.id;
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(id),
    env.DB.prepare("UPDATE matches SET p1_user_id = NULL, p1_name = 'Deleted Player' WHERE p1_user_id = ?").bind(id),
    env.DB.prepare("UPDATE matches SET p2_user_id = NULL, p2_name = 'Deleted Player' WHERE p2_user_id = ?").bind(id),
    env.DB.prepare('UPDATE matches SET winner_user_id = NULL WHERE winner_user_id = ?').bind(id),
    env.DB.prepare('UPDATE game_stats SET user_id = NULL WHERE user_id = ?').bind(id),
    env.DB.prepare("UPDATE match_replays SET p1_user_id = NULL, p1_name = 'Deleted Player' WHERE p1_user_id = ?").bind(id),
    env.DB.prepare("UPDATE match_replays SET p2_user_id = NULL, p2_name = 'Deleted Player' WHERE p2_user_id = ?").bind(id),
    env.DB.prepare('UPDATE match_replays SET winner_user_id = NULL WHERE winner_user_id = ?').bind(id),
    env.DB.prepare('DELETE FROM users WHERE id = ?').bind(id),
  ]);

  return { status: 200, body: { ok: true } };
}

export async function handleChangeUsername(
  request: Request,
  env: Env,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const auth = await authenticateRequest(env, request, { touchLastSeen: false });
  if (!auth.ok) return { status: auth.status, body: { error: auth.error } };

  let payload: Record<string, unknown>;
  try {
    payload = (await request.json()) as Record<string, unknown>;
  } catch {
    return { status: 400, body: { error: 'Invalid JSON body' } };
  }

  const uCheck = validateUsername(payload?.username, { allowReserved: auth.user.role === 'admin', customRules: await loadProfanityRules(env.DB) });
  if (!uCheck.ok) return { status: 400, body: { error: uCheck.error } };
  const username = uCheck.value;
  const usernameLower = username.toLowerCase();
  const id = auth.user.id;

  const row = await env.DB.prepare(
    `SELECT id, username, username_lower, email, email_lower, password_hash,
            role, banned, ban_reason, wins, losses, elo, created_at, last_seen_at, referral_count, alt_leaders_unlocked, username_changes, red_wins, blue_wins
     FROM users WHERE id = ?`,
  ).bind(id).first<UserRow>();
  if (!row) return { status: 401, body: { error: 'Account not found' } };

  if (username === row.username) {
    return { status: 400, body: { error: 'That is already your username' } };
  }

  const taken = await env.DB.prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND id != ? LIMIT 1')
    .bind(username, id)
    .first<{ id: string }>();
  if (taken) return { status: 409, body: { error: 'That username is already taken' } };

  const changes = Number(row.username_changes ?? 0);
  if (row.role !== 'admin' && changes >= 1) {
    return { status: 403, body: { error: 'You have already used your one-time username change.' } };
  }

  // matches.p1_name/p2_name are denormalized snapshots; keep them in sync. Referrals join by user id (referred_by).
  // Guard non-admins in SQL too so concurrent requests cannot spend the change twice.
  const upd = await env.DB.prepare(
    "UPDATE users SET username = ?, username_lower = ?, username_changes = COALESCE(username_changes, 0) + 1 WHERE id = ? AND (role = 'admin' OR COALESCE(username_changes, 0) < 1)",
  ).bind(username, usernameLower, id).run();
  if (upd.meta && upd.meta.changes === 0) {
    return { status: 403, body: { error: 'You have already used your one-time username change.' } };
  }
  await env.DB.batch([
    env.DB.prepare('UPDATE matches SET p1_name = ? WHERE p1_user_id = ?').bind(username, id),
    env.DB.prepare('UPDATE matches SET p2_name = ? WHERE p2_user_id = ?').bind(username, id),
  ]);

  const fresh = await env.DB.prepare(
    `SELECT id, username, username_lower, email, email_lower, password_hash,
            role, banned, ban_reason, wins, losses, elo, created_at, last_seen_at, referral_count, alt_leaders_unlocked, username_changes, red_wins, blue_wins
     FROM users WHERE id = ?`,
  ).bind(id).first<UserRow>();
  return { status: 200, body: { ok: true, user: toPublicUser(fresh ?? { ...row, username, username_changes: changes + 1 }) } };
}

export async function handleMe(
  request: Request,
  env: Env,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const auth = await authenticateRequest(env, request, { touchLastSeen: true });
  if (!auth.ok) return { status: auth.status, body: { error: auth.error } };
  await saveSignals(env.DB, auth.user.id, await getSignals(request));
  return { status: 200, body: { user: auth.user } };
}

export async function handleLeaderboard(
  env: Env,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await env.DB.prepare(
    `SELECT id, username, role, wins, losses, elo, last_seen_at
     FROM users
     WHERE banned = 0
     ORDER BY elo DESC, wins DESC, created_at ASC
     LIMIT 50`,
  ).all<{
    id: string;
    username: string;
    role: UserRole;
    wins: number;
    losses: number;
    elo: number;
    last_seen_at: number;
  }>();

  return {
    status: 200,
    body: {
      leaderboard: (res.results ?? []).map((r) => ({
        id: r.id,
        username: r.username,
        role: r.role,
        isDev: r.role === 'admin',
        wins: r.wins,
        losses: r.losses,
        elo: r.elo,
        lastSeenAt: r.last_seen_at,
      })),
    },
  };
}

export async function handleMyMatches(
  request: Request,
  env: Env,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const auth = await authenticateRequest(env, request);
  if (!auth.ok) return { status: auth.status, body: { error: auth.error } };
  const uid = auth.user.id;
  await ensureMatchReplaysTable(env.DB);
  const [pvpRes, soloRes] = await Promise.all([
    env.DB.prepare(
      `SELECT m.id, m.room_code, m.format, m.p1_user_id, m.p1_name, m.p2_user_id, m.p2_name,
              m.winner_seat, m.winner_user_id, m.reason, m.created_at,
              u1.role AS p1_role, u2.role AS p2_role, r.id AS replay_id
       FROM matches m
       LEFT JOIN users u1 ON u1.id = m.p1_user_id
       LEFT JOIN users u2 ON u2.id = m.p2_user_id
       LEFT JOIN match_replays r ON r.match_id = m.id
       WHERE (m.p1_user_id = ? OR m.p2_user_id = ?) AND COALESCE(m.reason, '') <> 'no_contest_same_player'
       ORDER BY m.created_at DESC
       LIMIT 30`,
    )
      .bind(uid, uid)
      .all<{
        id: string;
        room_code: string;
        format: string;
        p1_user_id: string | null;
        p1_name: string;
        p2_user_id: string | null;
        p2_name: string;
        winner_seat: number | string | null;
        winner_user_id: string | null;
        reason: string;
        created_at: number;
        p1_role: UserRole | null;
        p2_role: UserRole | null;
        replay_id: string | null;
      }>(),
    env.DB.prepare(
      `SELECT id, format, difficulty, p2_name, winner_seat, reason, created_at
       FROM match_replays
       WHERE mode = 'solo' AND p1_user_id = ?
       ORDER BY created_at DESC
       LIMIT 30`,
    )
      .bind(uid)
      .all<{
        id: string;
        format: string;
        difficulty: string | null;
        p2_name: string;
        winner_seat: number | null;
        reason: string | null;
        created_at: number;
      }>(),
  ]);

  const pvpList = (pvpRes.results ?? []).map((r) => {
    const isP1 = r.p1_user_id === uid;
    const opponentName = isP1 ? r.p2_name : r.p1_name;
    const opponentRole = isP1 ? r.p2_role : r.p1_role;
    const result = r.winner_user_id
      ? r.winner_user_id === uid ? 'win' : 'loss'
      : (r.winner_seat === (isP1 ? 0 : 1) || r.winner_seat === (isP1 ? 'p1' : 'p2')) ? 'win' : 'loss';
    return {
      id: r.id,
      mode: 'pvp' as const,
      difficulty: null as string | null,
      roomCode: r.room_code,
      format: r.format,
      opponentName,
      opponentIsDev: opponentRole === 'admin',
      result,
      reason: r.reason,
      replayId: r.replay_id,
      createdAt: r.created_at,
    };
  });

  const soloList = (soloRes.results ?? []).map((s) => ({
    id: 'solo:' + s.id,
    mode: 'solo' as const,
    difficulty: s.difficulty,
    roomCode: 'SOLO',
    format: s.format,
    opponentName: s.p2_name || 'AI',
    opponentIsDev: false,
    result: s.winner_seat === 0 ? ('win' as const) : ('loss' as const),
    reason: s.reason ?? 'win',
    replayId: s.id,
    createdAt: s.created_at,
  }));

  const merged = [...pvpList, ...soloList]
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 40);

  return { status: 200, body: { matches: merged } };
}


// ---- Custom Deck Cloud Sync ----
let userDecksTableReady = false;
async function ensureUserDecksTable(db: CfD1Database): Promise<void> {
  if (userDecksTableReady) return;
  await db.prepare(
    'CREATE TABLE IF NOT EXISTS user_decks (user_id TEXT PRIMARY KEY, decks_json TEXT NOT NULL, updated_at TEXT NOT NULL)'
  ).run();
  userDecksTableReady = true;
}

const MAX_DECKS_BYTES = 100_000;
const MAX_DECKS_COUNT = 50;

function sanitizeDeckList(raw: unknown): { ok: true; decks: Record<string, unknown>[] } | { ok: false; error: string } {
  if (!Array.isArray(raw)) return { ok: false, error: 'decks must be an array' };
  if (raw.length > MAX_DECKS_COUNT) return { ok: false, error: `Maximum ${MAX_DECKS_COUNT} custom decks allowed` };
  const cleaned: Record<string, unknown>[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const d = item as Record<string, unknown>;
    if (typeof d.key !== 'string' || !d.key.startsWith('custom-') || d.key.length > 64) continue;
    const name = typeof d.name === 'string' ? d.name.trim().slice(0, 40) || 'Custom Deck' : 'Custom Deck';
    const format = d.format === 'classic' ? 'classic' : 'standard';
    if (typeof d.leaderId !== 'string' || d.leaderId.length > 32) continue;
    const summonCardId = typeof d.summonCardId === 'string' ? d.summonCardId.slice(0, 32) : 'S-001';
    const chakraIds = Array.isArray(d.chakraIds)
      ? d.chakraIds.filter((c): c is string => typeof c === 'string' && c.length <= 32).slice(0, 10)
      : Array(5).fill('C-001');
    const counts: Record<string, number> = {};
    if (d.counts && typeof d.counts === 'object' && !Array.isArray(d.counts)) {
      for (const [k, v] of Object.entries(d.counts as Record<string, unknown>)) {
        if (typeof k === 'string' && k.length <= 32 && typeof v === 'number' && Number.isInteger(v) && v > 0 && v <= 4) {
          counts[k] = v;
        }
      }
    }
    cleaned.push({ key: d.key, name, format, leaderId: d.leaderId, summonCardId, chakraIds, counts });
  }
  const serialized = JSON.stringify(cleaned);
  if (serialized.length > MAX_DECKS_BYTES) return { ok: false, error: 'Custom decks payload exceeds 100KB limit' };
  return { ok: true, decks: cleaned };
}

export async function handleGetDecks(
  request: Request,
  env: Env,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const auth = await authenticateRequest(env, request);
  if (!auth.ok) return { status: auth.status, body: { error: auth.error } };
  await ensureUserDecksTable(env.DB);
  const row = await env.DB.prepare('SELECT decks_json, updated_at FROM user_decks WHERE user_id = ?')
    .bind(auth.user.id)
    .first<{ decks_json: string; updated_at: string }>();
  if (!row) return { status: 200, body: { decks: [], updatedAt: null } };
  try {
    const parsed = JSON.parse(row.decks_json);
    return { status: 200, body: { decks: Array.isArray(parsed) ? parsed : [], updatedAt: row.updated_at } };
  } catch {
    return { status: 200, body: { decks: [], updatedAt: row.updated_at } };
  }
}

export async function handlePutDecks(
  request: Request,
  env: Env,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const auth = await authenticateRequest(env, request);
  if (!auth.ok) return { status: auth.status, body: { error: auth.error } };
  let rawText = '';
  try { rawText = await request.text(); } catch { return { status: 400, body: { error: 'Invalid request body' } }; }
  if (rawText.length > MAX_DECKS_BYTES + 1024) return { status: 413, body: { error: 'Payload too large (max 100KB)' } };
  let parsed: unknown;
  try { parsed = JSON.parse(rawText); } catch { return { status: 400, body: { error: 'Invalid JSON' } }; }
  const rawDecks = Array.isArray(parsed) ? parsed : (parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>).decks : null);
  const check = sanitizeDeckList(rawDecks);
  if (!check.ok) return { status: 400, body: { error: check.error } };
  await ensureUserDecksTable(env.DB);
  const now = new Date().toISOString();
  await env.DB.prepare(
    'INSERT INTO user_decks (user_id, decks_json, updated_at) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET decks_json = excluded.decks_json, updated_at = excluded.updated_at'
  ).bind(auth.user.id, JSON.stringify(check.decks), now).run();
  return { status: 200, body: { ok: true, count: check.decks.length, updatedAt: now } };
}
