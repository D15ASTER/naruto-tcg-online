import { describe, expect, it } from 'vitest';
import { STARTER_DECKS } from '../../data/starter-decks';
import { RoomDO } from '../src/room';
import type { CfDurableObjectState } from '../src/cf-types';
// ---- Username-only accounts & self-serve deletion (in-memory SQLite standing in for D1) ----
// Loaded via process.getBuiltinModule so the root typecheck needs no @types/node.
const proc = (globalThis as unknown as { process: { getBuiltinModule(id: string): any } }).process;
const { DatabaseSync } = proc.getBuiltinModule('node:sqlite');
const SCHEMA = proc.getBuiltinModule("node:fs").readFileSync("server/schema.sql", "utf8") as string;
import worker from '../src/index';
import type { Env } from '../src/cf-types';

function memoryD1() {
  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA);
  const wrap = (sql: string, args: unknown[] = []): any => ({
    bind: (...values: unknown[]) => wrap(sql, values),
    first: async (col?: string) => {
      const row = db.prepare(sql).get(...(args as never[])) as Record<string, unknown> | undefined;
      if (!row) return null;
      return col ? row[col] : { ...row };
    },
    all: async () => ({ results: db.prepare(sql).all(...(args as never[])).map((r: Record<string, unknown>) => ({ ...r })), success: true }),
    run: async () => {
      db.prepare(sql).run(...(args as never[]));
      return { results: [], success: true };
    },
    _exec: () => db.prepare(sql).run(...(args as never[])),
  });
  return {
    raw: db,
    prepare: (sql: string) => wrap(sql),
    batch: async (stmts: { _exec: () => void }[]) => stmts.map((s) => { s._exec(); return { results: [], success: true }; }),
  };
}



describe('Anti-alt protections', () => {
  it('limits sign-ups, ignores self-referrals, and records same-player matches as no contest', async () => {
    const d1 = memoryD1();
    const env = { DB: d1 } as unknown as Env;
    class Socket {
      listeners: Record<string, ((ev: any) => void)[]> = {};
      sent: any[] = [];
      accept() {}
      send(data: string) { this.sent.push(JSON.parse(data)); }
      close() {}
      addEventListener(type: string, fn: (ev: any) => void) { (this.listeners[type] ??= []).push(fn); }
      emit(msg: unknown) { for (const fn of this.listeners.message ?? []) fn({ data: JSON.stringify(msg) }); }
    }
    const g = globalThis as any;
    const sockets: Socket[] = [];
    g.WebSocketPair = class { 0 = new Socket(); 1; constructor() { this[1] = new Socket(); sockets.push(this[1]); } };
    const rooms = new Map<string, RoomDO>();
    (env as any).ROOMS = {
      idFromName: (name: string) => name,
      get: (name: string) => ({
        fetch: (req: Request) => {
          if (!rooms.has(name)) rooms.set(name, new RoomDO({ id: name } as unknown as CfDurableObjectState, env));
          return rooms.get(name)!.fetch(req);
        },
      }),
    };
    const originalResponse = globalThis.Response;
    g.Response = class extends originalResponse {
      constructor(body?: any, init?: ResponseInit) {
        super(body, init?.status === 101 ? { ...init, status: 200 } : init);
      }
    };
    const tick = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0)); };
    const headers = (ip?: string, token?: string) => {
      const h: Record<string,string> = { 'Content-Type': 'application/json' };
      if (ip) h['CF-Connecting-IP'] = ip;
      if (token) h.Authorization = 'Bearer ' + token;
      return h;
    };
    const call = async (path: string, opts: { ip?: string; token?: string; body?: unknown } = {}) => {
      const res = await worker.fetch(new Request('https://api.test' + path, {
        method: opts.body === undefined ? 'GET' : 'POST',
        headers: headers(opts.ip, opts.token),
        body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      }), env);
      return { status: res.status, body: await res.json() as Record<string, any> };
    };
    const reg = (username: string, ip?: string, deviceId?: string, ref?: string, extra = {}) =>
      call('/api/auth/register', { ip, body: { username, password: 'abcdef', birthYear: 2000, birthMonth: 1, birthDay: 1, deviceId, ref, ...extra } });
    const user = (name: string) => ({ ...d1.raw.prepare('SELECT * FROM users WHERE username = ?').get(name) }) as Record<string, any>;
    const age = () => d1.raw.prepare('UPDATE users SET created_at = created_at - ?').run(25 * 60 * 60 * 1000);

    try {
      const naruto = await reg('Naruto', '192.0.2.1', 'device-naruto');
      expect(naruto.status).toBe(201);
      const stored = user('Naruto');
      expect(stored.signup_ip_hash).toMatch(/^[a-f0-9]{64}$/);
      expect(stored.device_id_hash).toMatch(/^[a-f0-9]{64}$/);
      expect(stored.last_ip_hash).toBe(stored.signup_ip_hash);
      expect(JSON.stringify(stored)).not.toContain('192.0.2.1');

      const sameDevice = await reg('SameDevice', '192.0.2.2', 'device-naruto');
      expect(sameDevice.status).toBe(429);
      expect(sameDevice.body.code).toBe('signup_limit');
      const cookieOnly = await reg('CookieOnly', '192.0.2.2', 'device-other', undefined, { cookieDeviceId: 'device-naruto' });
      expect(cookieOnly.status).toBe(429);
      expect((await reg('SameIP', '192.0.2.1', 'device-other')).status).toBe(429);

      age();
      expect((await reg('SameDevice', '192.0.2.2', 'device-naruto')).status).toBe(429);

      const sasuke = await reg('Sasuke', '192.0.2.2', 'device-sasuke', 'Naruto');
      expect(sasuke.status).toBe(201);
      expect(user('Naruto').referral_count).toBe(1);
      expect(user('Naruto').alt_leaders_unlocked).toBe(1);

      const ipAlt = await reg('IpAlt', '192.0.2.1', undefined, 'Naruto');
      expect(ipAlt.status).toBe(201);
      expect(user('IpAlt').referred_by).toBeNull();

      expect((await call('/api/auth/login', { ip: '192.0.2.3', body: { identifier: 'Sasuke', password: 'abcdef', deviceId: 'device-sasuke2' } })).status).toBe(200);
      expect((await reg('LoginAlt', '192.0.2.3', 'device-login', 'Sasuke')).status).toBe(201);
      expect(user('LoginAlt').referred_by).toBeNull();
      expect((await reg('DevAlt', '192.0.2.4', 'device-sasuke', 'Sasuke')).status).toBe(429);

      expect((await call('/api/auth/me?device=device-kakashi', { ip: '192.0.2.20', token: sasuke.body.token })).status).toBe(200);
      expect(user('Sasuke').last_device_id_hash).not.toBe(user('Sasuke').device_id_hash);
      expect((await reg('LastIpAlt', '192.0.2.20', 'device-lastip', 'Sasuke')).status).toBe(201);
      expect(user('LastIpAlt').referred_by).toBeNull();
      expect(user('Sasuke').referral_count).toBe(0);

      const missing1 = await reg('Missing1');
      const missing2 = await reg('Missing2', undefined, undefined, 'Naruto');
      expect(missing1.status).toBe(201);
      expect(missing2.status).toBe(201);
      expect(user('Naruto').referral_count).toBe(2);

      const play = async (code: string, p1: { token: string; ip?: string; device?: string }, p2: { token: string; ip?: string; device?: string }) => {
        const connected: Socket[] = [];
        for (const p of [p1, p2]) {
          const query = '?token=' + encodeURIComponent(p.token) + (p.device ? '&device=' + p.device : '');
          await worker.fetch(new Request('https://api.test/ws/room/' + code + query, {
            headers: { ...headers(p.ip), Upgrade: 'websocket' },
          }), env);
          const ws = sockets[sockets.length - 1];
          connected.push(ws);
          ws.emit({ type: 'join_room', clientId: code + connected.length, deck: { starterKey: STARTER_DECKS[0].key } });
        }
        connected[0].emit({ type: 'resign' });
        await tick();
      };

      await play('AAAA', { token: naruto.body.token, ip: '192.0.2.1', device: 'device-naruto' }, { token: sasuke.body.token, ip: '192.0.2.1', device: 'device-sasuke' });
      await play('BBBB', { token: naruto.body.token, ip: '192.0.2.1', device: 'device-naruto' }, { token: sasuke.body.token, ip: '192.0.2.9', device: 'device-naruto' });
      const nc = d1.raw.prepare('SELECT reason, winner_seat, winner_user_id FROM matches ORDER BY room_code').all().map((r: any) => ({ ...r }));
      expect(nc).toEqual([
        { reason: 'no_contest_same_player', winner_seat: null, winner_user_id: null },
        { reason: 'no_contest_same_player', winner_seat: null, winner_user_id: null },
      ]);
      for (const name of ['Naruto', 'Sasuke']) {
        expect(user(name)).toMatchObject({ wins: 0, losses: 0, elo: 1000, red_wins: 0, blue_wins: 0 });
      }
      expect((d1.raw.prepare('SELECT COUNT(*) c FROM game_stats').get() as any).c).toBe(0);

      await play('CCCC', { token: naruto.body.token, ip: '192.0.2.1', device: 'device-naruto' }, { token: sasuke.body.token, ip: '192.0.2.9', device: 'device-sasuke' });
      expect(user('Sasuke').wins).toBe(1);
      expect(user('Naruto').losses).toBe(1);
      expect(user('Sasuke').elo).toBeGreaterThan(1000);
      expect((d1.raw.prepare('SELECT COUNT(*) c FROM game_stats').get() as any).c).toBe(1);

      await play('DDDD', { token: missing1.body.token }, { token: missing2.body.token });
      expect(user('Missing2').wins).toBe(1);
    } finally {
      g.Response = originalResponse;
      delete g.WebSocketPair;
    }
  });
});
