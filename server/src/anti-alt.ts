// Hashed device and network signals used to limit alternate accounts.
import type { CfD1Database } from './cf-types';

export const NO_CONTEST_SAME_PLAYER = 'no_contest_same_player';
export const SIGNUP_WINDOW_MS = 24 * 60 * 60 * 1000;

export interface Signals {
  ipHash: string | null;
  deviceHashes: string[];
}

async function hash(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function getSignals(request: Request, payload?: Record<string, unknown> | null): Promise<Signals> {
  const signals: Signals = { ipHash: null, deviceHashes: [] };
  try {
    const url = new URL(request.url);
    const ip = request.headers.get('CF-Connecting-IP')?.trim();
    if (ip) signals.ipHash = await hash('naruto-tcg:ip:' + ip);
    const cookie = (request.headers.get('Cookie') ?? '').split(';')
      .map((c) => c.trim()).find((c) => c.startsWith('naruto_tcg_device_v1='))?.split('=')[1];
    const ids = [payload?.deviceId, payload?.cookieDeviceId, url.searchParams.get('device'), url.searchParams.get('deviceCookie'), cookie];
    const valid = new Set(ids.filter((v): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{8,128}$/.test(v)));
    signals.deviceHashes = await Promise.all([...valid].map((id) => hash('naruto-tcg:device:' + id)));
  } catch { /* Missing signals must not prevent play. */ }
  return signals;
}

export function samePlayer(a?: Signals, b?: Signals): boolean {
  if (!a || !b) return false;
  return (!!a.ipHash && a.ipHash === b.ipHash) || a.deviceHashes.some((d) => b.deviceHashes.includes(d));
}

export async function saveSignals(db: CfD1Database, userId: string, signals: Signals): Promise<void> {
  const device = signals.deviceHashes[0] ?? null;
  if (!device && !signals.ipHash) return;
  try {
    await db.prepare(
      'UPDATE users SET device_id_hash = COALESCE(device_id_hash, ?), last_device_id_hash = COALESCE(?, last_device_id_hash), last_ip_hash = COALESCE(?, last_ip_hash) WHERE id = ?',
    ).bind(device, device, signals.ipHash, userId).run();
  } catch { /* Tracking must not prevent login or play. */ }
}
