import { describe, expect, it } from 'vitest';
import { STARTER_DECKS } from '../../data/starter-decks';
import { parseDataUrlImage, type CompletedMatchInput } from '../src/admin';
import {
  computeEloDelta,
  generateSessionToken,
  hashPassword,
  hashToken,
  validateEmail,
  validatePassword,
  validateUsername,
  verifyPassword,
} from '../src/auth';
import { RoomEngine } from '../src/room';
import type { ServerMessage } from '../src/protocol';

describe('Auth crypto & validation', () => {
  it('hashes and verifies passwords with PBKDF2-SHA256', async () => {
    const hash = await hashPassword('ShadowClone123!');
    expect(hash.startsWith('pbkdf2_sha256$100000$')).toBe(true);
    expect(await verifyPassword('ShadowClone123!', hash)).toBe(true);
    expect(await verifyPassword('WrongPassword', hash)).toBe(false);
    // Unique salt each call
    const hash2 = await hashPassword('ShadowClone123!');
    expect(hash2).not.toBe(hash);
  });

  it('generates unique 32-byte tokens and deterministic SHA-256 hashes', async () => {
    const t1 = generateSessionToken();
    const t2 = generateSessionToken();
    expect(t1.length).toBeGreaterThanOrEqual(40);
    expect(t1).not.toBe(t2);
    const h1 = await hashToken(t1);
    const h1b = await hashToken(t1);
    expect(h1).toHaveLength(64);
    expect(h1).toBe(h1b);
  });

  it('validates usernames, emails, and passwords', () => {
    expect(validateUsername('Naruto_7').ok).toBe(true);
    expect(validateUsername('ab').ok).toBe(false);
    expect(validateUsername('bad name!').ok).toBe(false);

    expect(validateEmail('test@example.com').ok).toBe(true);
    expect(validateEmail('not-an-email').ok).toBe(false);

    expect(validatePassword('123456').ok).toBe(true);
    expect(validatePassword('12345').ok).toBe(false);
  });

  it('computes Elo updates cleanly', () => {
    const even = computeEloDelta(1000, 1000);
    expect(even.winnerNew).toBe(1012);
    expect(even.loserNew).toBe(988);

    const upset = computeEloDelta(800, 1200);
    expect(upset.winnerNew - 800).toBeGreaterThan(18);
  });
});

describe('Admin asset validation & RoomEngine match end callback', () => {
  it('validates image data URLs and rejects oversized or invalid payloads', () => {
    // 1x1 transparent PNG
    const validPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
    const ok = parseDataUrlImage(validPng);
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.mimeType).toBe('image/png');
      expect(ok.bytes).toBeGreaterThan(0);
    }

    expect(parseDataUrlImage('data:text/html;base64,PHNjcmlwdD4=').ok).toBe(false);
    expect(parseDataUrlImage('not-a-data-url').ok).toBe(false);
  });

  it('fires onMatchEnd once on resign with userIds and resets on rematch', () => {
    const ended: CompletedMatchInput[] = [];
    const room = new RoomEngine('TEST', {
      seedFn: () => 42,
      firstFn: () => 'p1',
      onMatchEnd: (r) => ended.push(r),
    });
    const starter = STARTER_DECKS[0];
    const m1: ServerMessage[] = [];
    const m2: ServerMessage[] = [];
    room.join({ clientId: 'c1', userId: 'u1', name: 'Naruto', deck: { starterKey: starter.key }, send: (m) => m1.push(m) });
    room.join({ clientId: 'c2', userId: 'u2', name: 'Sasuke', deck: { starterKey: starter.key }, send: (m) => m2.push(m) });

    expect(room.handleResign(0)).toEqual({ ok: true });
    expect(ended).toHaveLength(1);
    expect(ended[0]).toMatchObject({
      roomCode: 'TEST',
      p1UserId: 'u1',
      p1Name: 'Naruto',
      p2UserId: 'u2',
      p2Name: 'Sasuke',
      winnerSeat: 1,
      reason: 'resign',
    });

    // Rematch resets matchRecorded
    room.handleRematch(0);
    room.handleRematch(1);
    expect(room.handleResign(1)).toEqual({ ok: true });
    expect(ended).toHaveLength(2);
    expect(ended[1].winnerSeat).toBe(0);
  });
});
