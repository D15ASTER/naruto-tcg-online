// Solo AI: greedy 1-ply search with chain/choice rollout and a material evaluation. Deterministic.
import { requireCard } from '../data/cards';
import { applyAction, characterHealth, deciderOf, faceUpChakra, getLegalActions, opponentOf } from './engine';
import type { Action, GameState, PlayerId } from './types';

const WIN = 1e6;

export function evaluate(s: GameState, me: PlayerId): number {
  const op = opponentOf(me);
  if (s.winner === me) return WIN - s.turn;
  if (s.winner === op) return -WIN + s.turn;
  const side = (p: PlayerId) => {
    const pl = s.players[p];
    let v = pl.life * 4 + pl.hand.length * 1.2 + pl.supports.filter(Boolean).length * 2 + faceUpChakra(pl) * 0.9;
    for (const c of pl.characters) {
      if (!c) continue;
      const card = requireCard(c.cardId);
      const hp = Math.max(0, characterHealth(c) - c.damage);
      v += 2 + (card.stats.power ?? 0) * 0.6 + (card.stats.damage ?? 0) * 3 + hp * 0.4 - (c.rested ? 0.5 : 0);
    }
    if (pl.deck.length < 6) v -= (6 - pl.deck.length) * 2; // avoid decking out
    return v;
  };
  return side(me) - side(op);
}

/** Advance through windows/choices with simple defaults so an action's consequences are visible. */
function rollout(s: GameState, me: PlayerId, depth = 0): GameState {
  let cur = s;
  for (let i = 0; i < 40 && !cur.winner; i += 1) {
    const who = deciderOf(cur);
    if (!who) break;
    if (cur.pendingChoice) {
      const opts = getLegalActions(cur, who);
      if (opts.length === 0) break;
      const pick = depth === 0 ? bestBy(opts, (a) => sign(who, me) * evaluate(rollout(applyAction(cur, a), me, 1), me)) : opts[0];
      cur = applyAction(cur, pick);
      continue;
    }
    if (cur.step === 'counter') { cur = applyAction(cur, { type: 'PASS', player: who }); continue; }
    break;
  }
  return cur;
}
const sign = (who: PlayerId, me: PlayerId) => (who === me ? 1 : -1);
function bestBy<T>(xs: T[], f: (x: T) => number): T {
  let best = xs[0], bv = -Infinity;
  for (const x of xs) { const v = f(x); if (v > bv) { bv = v; best = x; } }
  return best;
}

export function chooseAction(s: GameState, me: PlayerId): Action {
  const legal = getLegalActions(s, me);
  if (legal.length === 0) throw new Error('AI asked to act with no legal actions');
  if (legal.length === 1) return legal[0];
  if (s.awaitingMulligan === me) return legal.find((a) => a.type === 'MULLIGAN' && a.keep)!;
  const score = (a: Action) => evaluate(rollout(applyAction(s, a), me), me);
  if (s.pendingChoice) return bestBy(legal, score);
  const fallback = legal.find((a) => a.type === 'PASS' || a.type === 'END_TURN')!;
  const base = fallback.type === 'PASS' ? score(fallback) : evaluate(s, me);
  let best: Action = fallback, bv = base + 0.05; // only act when it clearly helps
  for (const a of legal) {
    if (a === fallback) continue;
    const v = score(a);
    if (v > bv) { bv = v; best = a; }
  }
  return best;
}
