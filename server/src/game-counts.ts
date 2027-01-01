// Aggregate counters shared by solo client reports and authoritative PvP rooms.
import type { GameState } from '../../engine/types';

export interface GameCounts {
  cardsPlayed: number;
  cards: Record<string, number>;
  events: Record<string, number>;
}

export interface GameStatsData extends GameCounts {
  turns: number;
  finalBlows: number;
  leaders: [string, string];
  winner: 'p1' | 'p2';
}

const COUNTED = new Set([
  'draw', 'summon', 'ex_summon', 'set_support', 'support_activated', 'leader_effect', 'character_ability',
  'recovery', 'attack_declared', 'attack_interrupted', 'damage', 'ko', 'bounce', 'negate', 'mulligan', 'freeze', 'exclude',
]);

export const newGameCounts = (): GameCounts => ({ cardsPlayed: 0, cards: {}, events: {} });
export const addCount = (map: Record<string, number>, key: string, n = 1) => {
  if (key === '__proto__' || key === 'constructor' || key === 'prototype') return;
  map[key] = (map[key] ?? 0) + n;
};

// Engine state keeps only the latest action's events, so collect after every action.
export function collectGameCounts(c: GameCounts, prev: GameState | null, next: GameState): void {
  if (prev === next) return;
  for (const e of next.events) {
    if (COUNTED.has(e.type)) {
      const n = (e.type === 'draw' || e.type === 'damage') ? Math.max(0, Math.trunc(e.amount ?? 1)) : 1;
      addCount(c.events, e.type, n);
    }
    const p = e.player;
    let card: string | undefined;
    let played = false;
    if ((e.type === 'summon' && e.detail === 'normal') || e.type === 'ex_summon') {
      played = true;
      card = e.cardId;
    } else if (p !== 'system' && (e.type === 'set_support' || e.type === 'support_activated')) {
      const before = prev?.players[p];
      const after = next.players[p];
      if (e.type === 'set_support') {
        played = true;
        card = after.supports[(e.amount ?? 0) - 1]?.cardId
          ?? before?.hand.find((h) => !after.hand.some((x) => x.uid === h.uid))?.cardId;
      } else {
        const activatedSet = before?.supports.some((h) => h && h.cardId === e.cardId && !h.revealed
          && !after.supports.some((x) => x?.uid === h.uid && !x.revealed));
        if (!activatedSet) {
          played = true;
          card = e.cardId;
        }
      }
    }
    if (played) {
      c.cardsPlayed += 1;
      if (card) addCount(c.cards, card);
    }
  }
}

export function finishGameCounts(c: GameCounts, s: GameState): GameStatsData {
  let finalBlows = 0;
  if (s.winner && s.winReason === 'life') {
    const win = s.events.find((e) => e.type === 'win' && e.player === s.winner);
    if (win && !win.detail) {
      const leader = s.players[win.player as 'p1' | 'p2'].leaderId;
      const hit = [...s.events].reverse().find((e) => e.type === 'damage' && !!e.amount && e.detail === 'leader' && e.player === win.player && e.seq < win.seq);
      if (hit?.cardId === leader) finalBlows = 1;
    }
  }
  return {
    cardsPlayed: c.cardsPlayed, cards: { ...c.cards }, events: { ...c.events },
    turns: s.turn, finalBlows,
    leaders: [s.players.p1.leaderId, s.players.p2.leaderId],
    winner: s.winner ?? 'p1',
  };
}
