// Solo AI: greedy 1-ply search with chain/choice rollout and a material evaluation. Deterministic.
import { requireCardForRuleset } from '../data/cards';
import { applyAction, characterHealth, deciderOf, faceUpChakra, getLegalActions, opponentOf } from './engine';
import type { Action, GameState, PlayerId } from './types';

const WIN = 1e6;

export type AiDifficulty = 'casual' | 'standard' | 'jonin';

export function evaluate(s: GameState, me: PlayerId): number {
  const op = opponentOf(me);
  if (s.winner === me) return WIN - s.turn;
  if (s.winner === op) return -WIN + s.turn;
  const side = (p: PlayerId) => {
    const pl = s.players[p];
    let v = pl.life * 4 + pl.hand.length * 1.2 + pl.supports.filter(Boolean).length * 2 + faceUpChakra(pl) * 0.9;
    for (const c of pl.characters) {
      if (!c) continue;
      const card = requireCardForRuleset(c.cardId, s.ruleset);
      const hp = Math.max(0, characterHealth(c, s.ruleset) - c.damage);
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

export function chooseAction(s: GameState, me: PlayerId, difficulty: AiDifficulty = 'standard'): Action {
  const legal = getLegalActions(s, me);
  if (legal.length === 0) throw new Error('AI asked to act with no legal actions');
  if (legal.length === 1) return legal[0];
  if (s.rps) {
    if (s.rps.winner === me) {
      const goFirst = roll(s, me, 97) < 0.55 ? me : opponentOf(me);
      return legal.find((a) => a.type === 'CHOOSE_TURN_ORDER' && a.first === goFirst) ?? legal[0];
    }
    const idx = Math.floor(roll(s, me, 31 * s.rps.round) * legal.length) % legal.length;
    return legal[idx];
  }
  if (s.awaitingMulligan === me) return legal.find((a) => a.type === 'MULLIGAN' && a.keep)!;
  const score = difficulty === 'jonin'
    ? (a: Action) => evaluate(rollout(applyAction(s, a), me), me) + joninBonus(s, a, me) + gaaraWaste(s, a, me)
    : (a: Action) => evaluate(rollout(applyAction(s, a), me), me) + gaaraWaste(s, a, me);
  if (difficulty === 'casual') {
    const pick = casualPick(s, me, legal);
    if (pick) return pick;
  }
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

/** Deterministic 0..1 hash of the decision point (state rng, turn, event counter, decider). */
function roll(s: GameState, me: PlayerId, salt: number): number {
  let h = (s.rng ^ Math.imul(s.turn + 1, 0x9e3779b1) ^ Math.imul(s.eventSeq + 1, 0x85ebca6b) ^ salt ^ (me === 'p2' ? 0x27d4eb2f : 0)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** Casual: sometimes ends the turn early while ahead, sometimes plays a random legal action instead of the greedy best. */
function casualPick(s: GameState, me: PlayerId, legal: Action[]): Action | null {
  if (s.pendingChoice || s.awaitingMulligan) return null;
  const r = roll(s, me, 1);
  const end = legal.find((a) => a.type === 'END_TURN');
  if (end && r < 0.3 && evaluate(s, me) > 0) return end;
  if (r < 0.55) {
    const pool = legal.filter((a) => a.type !== 'PASS' || legal.length === 1);
    return pool[Math.floor(roll(s, me, 2) * pool.length) % pool.length] ?? legal[0];
  }
  return null; // otherwise play like standard
}

/** Gaara (ST03-001): penalize a Leader effect that cannot ready the Summon card (applied on every difficulty). */
function gaaraWaste(s: GameState, a: Action, me: PlayerId): number {
  if (a.type !== 'LEADER_EFFECT' || s.players[me].leaderId !== 'ST03-001') return 0;
  const pl = s.players[me];
  return (!pl.summonRested && pl.summonsUsedThisTurn === 0) || pl.characters.filter(Boolean).length > 1 ? -5 : 0;
}

/** Jonin: reward lethal Leader hits, favorable K.O. trades, EX summons, and resting the Leader for Recovery only when Chakra is spent. */
function joninBonus(s: GameState, a: Action, me: PlayerId): number {
  const op = opponentOf(me);
  const after = rollout(applyAction(s, a), me);
  let b = 0;
  if (a.type === 'DECLARE_ATTACK') {
    if (after.winner === me) b += 1000;
    else if (a.targetKind === 'leader') b += Math.max(0, s.players[op].life - after.players[op].life) * 0.8;
    else if (a.targetUid) {
      const before = s.players[op].characters.some((c) => c?.uid === a.targetUid);
      const still = after.players[op].characters.some((c) => c?.uid === a.targetUid);
      const lostOwn = s.players[me].characters.filter(Boolean).length > after.players[me].characters.filter(Boolean).length;
      if (before && !still && !lostOwn) b += 3;
    }
  }
  if (a.type === 'SUMMON_EX') b += 1.5;
  if (a.type === 'RECOVERY') {
    const ch = s.players[me].chakra;
    const spent = ch.filter((c) => !c.faceUp).length;
    b += spent >= Math.max(2, Math.ceil(ch.length / 2)) ? 0.6 : -1.2; // keep the Leader standing to attack otherwise
  }
  return b;
}
