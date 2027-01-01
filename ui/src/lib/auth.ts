// Client auth session & API helper for Naruto TCG Online accounts.
import { getPvpServerUrl } from './pvp';

export type UserRole = 'player' | 'mod' | 'admin';

export interface AuthUser {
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
  referralCount?: number;
  altLeadersUnlocked?: boolean;
  usernameChanges?: number;
  redWins?: number;
  blueWins?: number;
}

const SESSION_KEY = 'naruto_tcg_session_v1';
const FALLBACK_API_BASE = 'https://naruto-tcg-pvp.narutotcgonline.workers.dev';

const DEVICE_KEY = 'naruto_tcg_device_v1';
type DeviceSignals = { deviceId?: string; cookieDeviceId?: string };

export function getDeviceSignals(): DeviceSignals {
  const valid = (v: string | null | undefined): v is string => !!v && /^[A-Za-z0-9_-]{8,128}$/.test(v);
  let local: string | null = null;
  let cookie: string | null = null;
  try { local = localStorage.getItem(DEVICE_KEY); } catch { /* storage blocked */ }
  try { cookie = document.cookie.split('; ').find((c) => c.startsWith(DEVICE_KEY + '='))?.slice(DEVICE_KEY.length + 1) ?? null; } catch { /* cookies blocked */ }
  try {
    const id = valid(local) ? local : valid(cookie) ? cookie : crypto.randomUUID();
    try { localStorage.setItem(DEVICE_KEY, id); } catch { /* storage blocked */ }
    try { document.cookie = DEVICE_KEY + '=' + id + '; Path=/; Max-Age=34560000; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : ''); } catch { /* cookies blocked */ }
    return { deviceId: id, ...(valid(cookie) && cookie !== id ? { cookieDeviceId: cookie } : {}) };
  } catch {
    return {};
  }
}

export function deviceQuery(): string {
  const d = getDeviceSignals();
  return (d.deviceId ? 'device=' + encodeURIComponent(d.deviceId) : '') + (d.cookieDeviceId ? '&deviceCookie=' + encodeURIComponent(d.cookieDeviceId) : '');
}

export function getApiBaseUrl(): string {
  return getPvpServerUrl() || FALLBACK_API_BASE;
}

export function getSessionToken(): string | null {
  try {
    const t = localStorage.getItem(SESSION_KEY)?.trim();
    return t && t.length >= 16 ? t : null;
  } catch {
    return null;
  }
}

export function setSessionToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(SESSION_KEY, token);
    else localStorage.removeItem(SESSION_KEY);
  } catch { /* private mode */ }
}

export async function apiFetch<T = Record<string, unknown>>(
  path: string,
  init: RequestInit & { auth?: boolean } = {},
): Promise<T> {
  const { auth = true, headers: extraHeaders, ...rest } = init;
  const headers = new Headers(extraHeaders);
  if (rest.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (auth) {
    const token = getSessionToken();
    if (token) headers.set('Authorization', 'Bearer ' + token);
  }
  const res = await fetch(getApiBaseUrl() + path, { ...rest, headers });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const msg = typeof data.error === 'string' ? data.error : 'Request failed (' + res.status + ')';
    const err = new Error(msg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export const REF_CODE_KEY = 'ntcgo_ref_code';
export const canUseAltLeaders = (u: AuthUser | null | undefined) => Boolean(u && (u.altLeadersUnlocked || u.role === 'admin'));
export const GOLD_LEADER_REFERRAL_GOAL = 5;
/** Gold Holo Leaders: 5 referrals, or admin. No founder grandfathering (unlike Alt Art Leaders). */
export const canUseGoldLeaders = (u: AuthUser | null | undefined) => Boolean(u && (u.role === 'admin' || (u.referralCount ?? 0) >= GOLD_LEADER_REFERRAL_GOAL));
export const CUSTOM_LEADER_WIN_GOAL = 5;
/** Online Win Reward Leaders: 5 Online PvP wins with a Red (Custom Naruto) / Blue (Custom Sasuke) deck, or admin. */
export const canUseCustomNaruto = (u: AuthUser | null | undefined) => Boolean(u && (u.role === 'admin' || (u.redWins ?? 0) >= CUSTOM_LEADER_WIN_GOAL));
export const canUseCustomSasuke = (u: AuthUser | null | undefined) => Boolean(u && (u.role === 'admin' || (u.blueWins ?? 0) >= CUSTOM_LEADER_WIN_GOAL));
export const inviteLink = (username: string) => 'https://narutotcgonline.com/?ref=' + encodeURIComponent(username);
export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall back below */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch { return false; }
}
/** Stores ?ref=<username> from an invite link so Sign Up can prefill "Referred by". */
export function captureRefCode(): void {
  try {
    const url = new URL(location.href);
    const ref = url.searchParams.get('ref')?.trim();
    if (!ref) return;
    sessionStorage.setItem(REF_CODE_KEY, ref.replace(/^@/, '').slice(0, 18));
    url.searchParams.delete('ref');
    history.replaceState(history.state, '', url.pathname + url.search + url.hash);
  } catch { /* ignore */ }
}

export async function fetchCurrentUser(): Promise<AuthUser | null> {
  if (!getSessionToken()) return null;
  try {
    const data = await apiFetch<{ user: AuthUser }>('/api/auth/me?' + deviceQuery(), { method: 'GET' });
    return data.user ?? null;
  } catch (e) {
    const status = (e as { status?: number }).status;
    if (status === 401 || status === 403) setSessionToken(null);
    return null;
  }
}

export async function registerAccount(input: {
  username: string;
  email?: string;
  password: string;
  ref?: string;
  birthYear: number;
  birthMonth: number;
  birthDay: number;
}): Promise<AuthUser> {
  const data = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/register', {
    method: 'POST',
    auth: false,
    body: JSON.stringify({ ...input, ...getDeviceSignals() }),
  });
  setSessionToken(data.token);
  return data.user;
}

export async function loginAccount(input: {
  identifier: string;
  password: string;
}): Promise<AuthUser> {
  const data = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/login', {
    method: 'POST',
    auth: false,
    body: JSON.stringify({ ...input, ...getDeviceSignals() }),
  });
  setSessionToken(data.token);
  return data.user;
}

export async function deleteAccount(password: string): Promise<void> {
  await apiFetch('/api/auth/me', { method: 'DELETE', body: JSON.stringify({ password }) });
  setSessionToken(null);
}

export async function logoutAccount(): Promise<void> {
  try {
    await apiFetch('/api/auth/logout', { method: 'POST' });
  } catch { /* ignore network errors on logout */ }
  setSessionToken(null);
}

export async function changeUsername(username: string): Promise<AuthUser> {
  const data = await apiFetch<{ ok: boolean; user: AuthUser }>('/api/auth/username', {
    method: 'POST',
    body: JSON.stringify({ username }),
  });
  return data.user;
}

export interface LeaderboardEntry {
  id: string;
  username: string;
  role: 'user' | 'admin';
  isDev: boolean;
  wins: number;
  losses: number;
  elo: number;
  lastSeenAt: number;
}

export interface MatchHistoryEntry {
  id: string;
  mode?: 'pvp' | 'solo';
  difficulty?: string | null;
  roomCode: string;
  format: string;
  opponentName: string;
  opponentIsDev: boolean;
  result: 'win' | 'loss';
  reason: string;
  replayId?: string | null;
  createdAt: number;
}

export async function fetchLeaderboard(): Promise<LeaderboardEntry[]> {
  const res = await apiFetch('/api/leaderboard');
  const data = (res.json ?? {}) as { leaderboard?: LeaderboardEntry[]; error?: string };
  if (!res.ok) throw new Error(data.error || 'Could not load leaderboard');
  return data.leaderboard ?? [];
}

export async function fetchMyMatches(): Promise<MatchHistoryEntry[]> {
  const res = await apiFetch('/api/matches/me', { auth: true });
  const data = (res.json ?? {}) as { matches?: MatchHistoryEntry[]; error?: string };
  if (!res.ok) throw new Error(data.error || 'Could not load match history');
  return data.matches ?? [];
}
