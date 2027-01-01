import { apiFetch } from './auth';
import { collectGameCounts, finishGameCounts, newGameCounts, type GameCounts } from '../../../server/src/game-counts';
import type { GameState } from '../../../engine/types';

export interface SoloTracking {
  id: string;
  counts: GameCounts;
  reported: boolean;
}

export function newSoloTracking(): SoloTracking {
  const id = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
  return { id, counts: newGameCounts(), reported: false };
}

export function trackSolo(t: SoloTracking, prev: GameState, next: GameState): GameState {
  try { collectGameCounts(t.counts, prev, next); } catch { /* tracking must not affect the game */ }
  return next;
}

export function reportSoloGame(t: SoloTracking, s: GameState, difficulty: string): void {
  if (t.reported || !s.winner) return;
  t.reported = true;
  try {
    void apiFetch('/api/game-stats', {
      method: 'POST',
      keepalive: true,
      body: JSON.stringify({
        id: t.id, result: s.events.some((e) => e.type === 'win' && e.detail === 'forfeit') ? 'forfeit' : s.winner === 'p1' ? 'win' : 'loss',
        difficulty, format: s.format, ruleset: s.ruleset, stats: finishGameCounts(t.counts, s),
      }),
    }).catch(() => {});
  } catch { /* offline or unavailable */ }
}
