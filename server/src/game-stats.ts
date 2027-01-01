import { authenticateRequest } from './auth';
import type { Env } from './cf-types';
import { addCount, type GameStatsData } from './game-counts';

export interface GameStatsReport {
  id: string;
  mode: 'solo' | 'pvp';
  result: string;
  difficulty: string | null;
  format: string | null;
  ruleset: string | null;
  stats: GameStatsData;
}

type Body = { status: number; body: Record<string, unknown> };
const limits = new Map<string, number[]>();
const WINDOW_MS = 10 * 60_000;
const MAX_REPORTS = 60;

const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown, max = 100): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= max && !/[\u0000-\u001f\u007f]/.test(v);
const count = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 100_000;
const optional = (v: unknown) => v === undefined || v === null;

function validMap(v: unknown, max: number): v is Record<string, number> {
  return obj(v) && Object.keys(v).length <= max && Object.entries(v).every(([k, n]) =>
    str(k) && k !== '__proto__' && k !== 'constructor' && k !== 'prototype' && count(n));
}

export async function readGameStatsRequest(request: Request): Promise<GameStatsReport | Body> {
  const ip = request.headers.get('CF-Connecting-IP') || 'anon';
  const now = Date.now();
  if (limits.size > 5000) {
    for (const [k, ts] of limits) if (!ts.length || now - ts[ts.length - 1] >= WINDOW_MS) limits.delete(k);
  }
  const recent = (limits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_REPORTS) return { status: 429, body: { error: 'Too many game reports' } };
  recent.push(now);
  limits.set(ip, recent);

  const bad: Body = { status: 400, body: { error: 'Invalid game report' } };
  if (Number(request.headers.get('Content-Length') || 0) > 16_384 || !request.body) return bad;
  let p: unknown;
  try {
    const reader = request.body.getReader();
    const decoder = new TextDecoder();
    let size = 0;
    let text = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 16_384) { await reader.cancel(); return bad; }
      text += decoder.decode(value, { stream: true });
    }
    p = JSON.parse(text + decoder.decode());
  } catch {
    return bad;
  }
  if (!obj(p) || !obj(p.stats)) return bad;
  const s = p.stats;
  if (!str(p.id, 80) || !/^[A-Za-z0-9_-]{8,80}$/.test(p.id)
    || (p.mode !== undefined && p.mode !== 'solo')
    || !['win', 'loss', 'forfeit'].includes(p.result as string)
    || !str(p.difficulty, 40) || !p.difficulty.trim()
    || (!optional(p.format) && !str(p.format, 40))
    || (!optional(p.ruleset) && !str(p.ruleset, 40))
    || !count(s.turns) || !count(s.cardsPlayed) || (s.finalBlows !== 0 && s.finalBlows !== 1)
    || !validMap(s.cards, 150) || !validMap(s.events, 40)
    || !Array.isArray(s.leaders) || s.leaders.length !== 2 || !s.leaders.every((l) => str(l))
    || (s.winner !== 'p1' && s.winner !== 'p2')) return bad;
  if ((p.result === 'win') !== (s.winner === 'p1')) return bad;

  return {
    id: p.id,
    mode: 'solo',
    result: p.result as string,
    difficulty: p.difficulty,
    format: (p.format as string | null | undefined) ?? null,
    ruleset: (p.ruleset as string | null | undefined) ?? null,
    stats: {
      cardsPlayed: s.cardsPlayed, cards: s.cards, events: s.events, turns: s.turns,
      finalBlows: s.finalBlows, leaders: [s.leaders[0], s.leaders[1]], winner: s.winner,
    },
  };
}

export async function recordGameStats(env: Env, r: GameStatsReport, userId: string | null = null): Promise<void> {
  await env.DB.prepare(
    'INSERT OR IGNORE INTO game_stats (id, mode, result, difficulty, format, ruleset, user_id, stats, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  ).bind(r.id, r.mode, r.result, r.difficulty, r.format, r.ruleset, userId, JSON.stringify(r.stats), Date.now()).run();
}

export async function handleGameStatsReport(request: Request, env: Env): Promise<Body> {
  const r = await readGameStatsRequest(request);
  if ('status' in r) return r;
  let userId: string | null = null;
  if (request.headers.has('Authorization')) {
    const auth = await authenticateRequest(env, request, { touchLastSeen: false });
    if (auth.ok) userId = auth.user.id;
    else if (auth.status === 403) return { status: 403, body: { error: auth.error } };
  }
  await recordGameStats(env, r, userId);
  return { status: 201, body: { ok: true } };
}

interface Row {
  mode: string; result: string; difficulty: string | null; format: string | null; ruleset: string | null;
  stats: string; created_at: number;
}

interface LeaderCount { played: number; wins: number }

function summarize(rows: { row: Row; s: GameStatsData }[]) {
  const modes: Record<string, number> = {};
  const difficulty: Record<string, { total: number; playerWins: number; aiWins: number; forfeits: number }> = {};
  const formats: Record<string, number> = {};
  const rulesets: Record<string, number> = {};
  const leaders: Record<string, LeaderCount> = {};
  const cards: Record<string, number> = {};
  const events: Record<string, number> = {};
  let forfeited = 0, playerWins = 0, aiWins = 0, pvpP1Wins = 0, pvpP2Wins = 0;
  let turns = 0, cardsPlayed = 0, finalBlows = 0;

  for (const { row, s } of rows) {
    addCount(modes, row.mode);
    addCount(formats, row.format ?? 'unknown');
    addCount(rulesets, row.ruleset ?? 'unknown');
    const forfeit = row.result === 'forfeit';
    if (forfeit) forfeited++;
    if (row.mode === 'solo') {
      if (s.winner === 'p1') playerWins++; else aiWins++;
      const d = row.difficulty ?? 'unknown';
      const item = Object.prototype.hasOwnProperty.call(difficulty, d) ? difficulty[d] : (difficulty[d] = { total: 0, playerWins: 0, aiWins: 0, forfeits: 0 });
      item.total++;
      if (s.winner === 'p1') item.playerWins++; else item.aiWins++;
      if (forfeit) item.forfeits++;
    } else if (row.mode === 'pvp') {
      if (s.winner === 'p1') pvpP1Wins++; else pvpP2Wins++;
    }
    turns += s.turns;
    cardsPlayed += s.cardsPlayed;
    finalBlows += s.finalBlows;
    for (const [k, n] of Object.entries(s.cards)) addCount(cards, k, n);
    for (const [k, n] of Object.entries(s.events)) addCount(events, k, n);
    s.leaders.forEach((l, i) => {
      const item = Object.prototype.hasOwnProperty.call(leaders, l) ? leaders[l] : (leaders[l] = { played: 0, wins: 0 });
      item.played++;
      if ((i === 0 ? 'p1' : 'p2') === s.winner) item.wins++;
    });
  }
  return {
    total: rows.length, modes, finished: rows.length - forfeited, forfeited,
    playerWins, aiWins, pvpP1Wins, pvpP2Wins, turns, cardsPlayed, finalBlows,
    attacks: events.attack_declared ?? 0, events, difficulty, formats, rulesets,
    leaders: Object.entries(leaders).map(([id, v]) => ({ id, ...v })).sort((a, b) => b.played - a.played),
    topCards: Object.entries(cards).map(([id, plays]) => ({ id, plays })).sort((a, b) => b.plays - a.plays).slice(0, 10),
  };
}

export type GameStatsSummary = ReturnType<typeof summarize>;

function startOfToday(now: number): number {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', second: 'numeric',
  });
  const parts = (t: number) => {
    const out: Record<string, number> = {};
    for (const p of f.formatToParts(t)) if (p.type !== 'literal') out[p.type] = Number(p.value);
    return out;
  };
  const offset = (t: number) => {
    const p = parts(t);
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(t / 1000) * 1000;
  };
  const p = parts(now);
  const midnight = Date.UTC(p.year, p.month - 1, p.day);
  const guess = midnight - offset(now);
  return midnight - offset(guess);
}

// Called only after handleAdminRequest has checked admin access.
export async function getAdminGameStats(env: Env): Promise<Body> {
  const now = Date.now();
  const today = startOfToday(now);
  const week = now - 7 * 24 * 60 * 60_000;
  const [data, since, pvp] = await env.DB.batch([
    env.DB.prepare('SELECT mode, result, difficulty, format, ruleset, stats, created_at FROM game_stats'),
    env.DB.prepare("SELECT value FROM site_config WHERE key = 'game_stats_tracking_since'"),
    env.DB.prepare("SELECT COUNT(*) AS c FROM matches WHERE COALESCE(reason, '') <> 'no_contest_same_player'"),
  ]);
  const rows = (data.results as unknown as Row[]).map((row) => ({ row, s: JSON.parse(row.stats) as GameStatsData }));
  const sinceValue = (since.results[0] as { value?: string } | undefined)?.value;
  return {
    status: 200,
    body: {
      trackingSince: sinceValue ? Number(sinceValue) : (rows.length ? Math.min(...rows.map((r) => r.row.created_at)) : now),
      allTime: summarize(rows),
      today: summarize(rows.filter((r) => r.row.created_at >= today)),
      last7Days: summarize(rows.filter((r) => r.row.created_at >= week)),
      recordedPvpMatches: Number((pvp.results[0] as { c?: number } | undefined)?.c ?? 0),
    },
  };
}
