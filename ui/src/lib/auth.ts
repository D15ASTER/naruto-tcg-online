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
}

const SESSION_KEY = 'naruto_tcg_session_v1';
const FALLBACK_API_BASE = 'https://naruto-tcg-pvp.narutotcgonline.workers.dev';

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

export async function fetchCurrentUser(): Promise<AuthUser | null> {
  if (!getSessionToken()) return null;
  try {
    const data = await apiFetch<{ user: AuthUser }>('/api/auth/me', { method: 'GET' });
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
}): Promise<AuthUser> {
  const data = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/register', {
    method: 'POST',
    auth: false,
    body: JSON.stringify(input),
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
    body: JSON.stringify(input),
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
