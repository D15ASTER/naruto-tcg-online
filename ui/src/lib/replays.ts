import { applyAction, createGame, type Action, type DeckList, type Format, type GameState, type PlayerId, type Ruleset } from '../../../engine';
import { apiFetch, getSessionToken } from './auth';
import type { Cosmetics } from '../lib/art';

export const ENGINE_VERSION = 'af948fe';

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
  cosmetics?: { p1?: Partial<Cosmetics>; p2?: Partial<Cosmetics> };
  actions: Action[];
  winner?: PlayerId | null;
  endReason?: string | null;
}

export interface ReplayMeta {
  id: string;
  matchId: string | null;
  mode: 'pvp' | 'solo';
  format: Format;
  ruleset: Ruleset;
  difficulty: string | null;
  p1UserId: string | null;
  p1Name: string;
  p2UserId: string | null;
  p2Name: string;
  winnerSeat: number | null;
  winnerUserId: string | null;
  reason: string | null;
  engineVersion: string;
  actionCount: number;
  sizeBytes: number;
  createdAt: number;
}

export interface LoadedReplay {
  meta: ReplayMeta;
  replay: ReplayData;
  states: GameState[];
  divergedAt: number | null;
  versionMismatch: boolean;
}

export async function uploadSoloReplay(payload: {
  id: string;
  format: Format;
  ruleset: Ruleset;
  seed: number;
  rps: boolean;
  first?: PlayerId;
  difficulty: string;
  decks: { p1: DeckList; p2: DeckList };
  cosmetics?: { p1?: Partial<Cosmetics> };
  actions: Action[];
  winner: PlayerId | null;
  endReason: string;
}): Promise<void> {
  if (!getSessionToken()) return;
  try {
    await apiFetch('/api/replays/solo', {
      method: 'POST',
      auth: true,
      body: JSON.stringify({ ...payload, engineVersion: ENGINE_VERSION }),
    });
  } catch { /* non-fatal: never interrupt gameplay */ }
}

export async function fetchReplay(replayId: string): Promise<{ meta: ReplayMeta; replay: ReplayData }> {
  const res = await apiFetch('/api/replays/' + encodeURIComponent(replayId), { auth: true });
  const data = (res.json ?? {}) as { meta?: ReplayMeta; replay?: ReplayData; error?: string };
  if (!res.ok || !data.replay || !data.meta) {
    throw new Error(data.error || 'Could not load replay');
  }
  return { meta: data.meta, replay: data.replay };
}

export function buildReplayTimeline(meta: ReplayMeta, replay: ReplayData): LoadedReplay {
  const versionMismatch = replay.engineVersion !== ENGINE_VERSION;
  let initial: GameState;
  try {
    initial = createGame({
      seed: replay.seed,
      format: replay.format,
      ruleset: replay.ruleset,
      ...(replay.rps ? { rps: true } : { first: replay.first ?? 'p1' }),
      decks: replay.decks,
      names: replay.names,
      skipValidation: true,
    });
  } catch {
    return { meta, replay, states: [], divergedAt: 0, versionMismatch: true };
  }

  const states: GameState[] = [initial];
  let cur = initial;
  let divergedAt: number | null = null;
  for (let i = 0; i < replay.actions.length; i++) {
    const next = applyAction(cur, replay.actions[i]);
    if (next === cur) {
      divergedAt = i;
      break;
    }
    cur = next;
    states.push(cur);
  }
  return { meta, replay, states, divergedAt, versionMismatch };
}
