// Solo AI: support-aware evaluation, budgeted beam-search turn planning, smart mulligan/counters,
// and Leader playstyles with seeded near-tie variety. Deterministic (seeded roll only).
import { requireCardForRuleset } from '../data/cards';
import { effectsOf } from './effects';
import { applyAction, characterDamage, characterHealth, characterPower, deciderOf, faceUpChakra, getLegalActions, opponentOf } from './engine';
import type { Action, GameState, PlayerId } from './types';

const WIN = 1e6;

export type AiDifficulty = 'casual' | 'standard' | 'jonin' | 'sannin' | 'kage';
const isTopTier = (d: AiDifficulty) => d === 'sannin' || d === 'kage';
const isAdvanced = (d: AiDifficulty) => d === 'jonin' || isTopTier(d);

interface Style { aggression: number; control: number; counterHold: number; ex: number }
const BALANCED: Style = { aggression: 1, control: 1, counterHold: 1, ex: 1 };
/** Leader playstyles: Naruto/Red tempo pressure, Sasuke/Blue control + counter discipline, Gaara EX/summon timing. */
const STYLES: Record<string, Style> = {
  'N-001': { aggression: 1.15, control: 0.95, counterHold: 0.9, ex: 1 },
  'N-012': { aggression: 0.9, control: 1.15, counterHold: 1.3, ex: 1 },
  'ST03-001': { aggression: 1, control: 1.05, counterHold: 1, ex: 1.25 },
};

const isReactive = (timing: string | undefined) => timing === 'counter' || timing === 'response';

export function evaluate(s: GameState, me: PlayerId): number {
  const op = opponentOf(me);
  if (s.winner === me) return WIN - s.turn;
  if (s.winner === op) return -WIN + s.turn;
  const style = STYLES[s.players[me].leaderId] ?? BALANCED;
  const side = (p: PlayerId) => {
    const pl = s.players[p];
    const foe = s.players[opponentOf(p)];
    const threatened = foe.characters.some(Boolean);
    const chars = pl.characters.filter((c) => c !== null);
    let v = pl.life * 4 + pl.hand.length * 1.2;
    // Open Chakra is kept for reactions; worth more while the opponent has threats.
    v += faceUpChakra(pl) * (threatened ? 1.25 : 0.9) * (p === me ? style.counterHold : 1);

    // Supports: a set card is a stored option, not board presence. Duplicates have steep diminishing returns.
    const seen = new Map<string, number>();
    for (const x of pl.supports) {
      if (!x) continue;
      const n = seen.get(x.cardId) ?? 0;
      seen.set(x.cardId, n + 1);
      const timing = requireCardForRuleset(x.cardId, s.ruleset).support?.timingKind;
      if (n === 0) v += x.revealed ? 0.2 : isReactive(timing) ? 0.9 : 0.5;
      else v -= 1.6 * n;
    }
    if (chars.length === 0 && pl.supports.some(Boolean) && pl.hand.some((h) => requireCardForRuleset(h.cardId, s.ruleset).type === 'character')) v -= 1.2;

    // Reactive cards held in hand are kept for later when the opponent has threats.
    const heldReactive = new Set<string>();
    for (const h of pl.hand) {
      const card = requireCardForRuleset(h.cardId, s.ruleset);
      if (card.support && isReactive(card.support.timingKind) && !heldReactive.has(h.cardId)) {
        heldReactive.add(h.cardId);
        if (threatened) v += 0.5 * (p === me ? style.counterHold : 1);
      }
    }

    for (const c of chars) {
      const card = requireCardForRuleset(c!.cardId, s.ruleset);
      const hp = Math.max(0, characterHealth(c!, s.ruleset) - c!.damage);
      const mine = p === me;
      v += 2 + (card.stats.power ?? 0) * 0.6 * (mine ? style.control : 1) + (card.stats.damage ?? 0) * 3 * (mine ? style.aggression : 1)
        + hp * 0.4 * (mine ? style.control : 1) - (c!.rested ? 0.5 : 0);
      if (mine && card.type === 'ex_character') v += 1.2 * (style.ex - 1) * 4;
    }
    if (p === me && style.aggression > 1 && !pl.leaderRested && threatened === false) v += 0.3;
    if (pl.deck.length < 6) v -= (6 - pl.deck.length) * 2; // avoid decking out
    return v;
  };
  return side(me) - side(op);
}

// ---------- simulation budget ----------
interface Budget { left: number; difficulty: AiDifficulty }
const newBudget = (difficulty: AiDifficulty, left: number): Budget => ({ left, difficulty });
function sim(b: Budget, s: GameState, a: Action): GameState {
  b.left -= 1;
  return applyAction(s, a);
}

/** Advance through windows/choices with simple defaults so an action's consequences are visible. */
function rollout(s: GameState, me: PlayerId, b: Budget, depth = 0): GameState {
  let cur = s;
  for (let i = 0; i < 40 && !cur.winner && b.left > 0; i += 1) {
    const who = deciderOf(cur);
    if (!who) break;
    if (cur.pendingChoice) {
      const opts = boostTargets(cur, who, getLegalActions(cur, who));
      if (opts.length === 0) break;
      let pick = opts[0];
      if (depth === 0 && opts.length > 1) {
        let bv = -Infinity;
        for (const a of opts) {
          if (b.left <= 0) break;
          const nx = sim(b, cur, a);
          if (nx === cur) continue;
          const v = sign(who, me) * evaluate(rollout(nx, me, b, 1), me);
          if (v > bv) { bv = v; pick = a; }
        }
      }
      const nx = sim(b, cur, pick);
      if (nx === cur) break;
      cur = nx;
      continue;
    }
    if (cur.step === 'counter') {
      let pick: Action = { type: 'PASS', player: who };
      // Jonin: the opponent is assumed to use a counter when it clearly helps them.
      // Top tiers also let us answer a lethal attack with our own set counter.
      if (isAdvanced(b.difficulty) && depth === 0 && (who !== me || (isTopTier(b.difficulty) && lethalIfPassed(cur, who, b)))) {
        const opts = getLegalActions(cur, who).filter((a) => a.type !== 'PASS').slice(0, b.difficulty === 'kage' ? 8 : b.difficulty === 'sannin' ? 6 : 4);
        if (opts.length) {
          const passV = evaluate(passThrough(cur, b), me);
          const margin = b.difficulty === 'kage' ? 0.25 : b.difficulty === 'sannin' ? 0.5 : 1.0;
          let bestV = who === me ? passV + margin : passV - margin;
          for (const a of opts) {
            if (b.left <= 0) break;
            const nx = sim(b, cur, a);
            if (nx === cur) continue;
            const v = evaluate(rollout(nx, me, b, 1), me);
            if (who === me ? v > bestV : v < bestV) { bestV = v; pick = a; }
          }
        }
      }
      const nx = sim(b, cur, pick);
      if (nx === cur) break;
      cur = nx;
      continue;
    }
    break;
  }
  return cur;
}
/** Resolve pending counter windows with passes only (cheap baseline). */
function passThrough(s: GameState, b: Budget): GameState {
  let cur = s;
  for (let i = 0; i < 10 && cur.step === 'counter' && !cur.pendingChoice && cur.priority && !cur.winner && b.left > 0; i += 1) {
    const nx = sim(b, cur, { type: 'PASS', player: cur.priority });
    if (nx === cur) break;
    cur = nx;
  }
  return cur;
}
const sign = (who: PlayerId, me: PlayerId) => (who === me ? 1 : -1);

interface Scored { a: Action; v: number; after: GameState }

function scoreAction(s: GameState, a: Action, me: PlayerId, difficulty: AiDifficulty, b: Budget): Scored {
  const after = rollout(sim(b, s, a), me, b);
  let v = evaluate(after, me) + gaaraWaste(s, a, me);
  if (isAdvanced(difficulty)) v += joninBonus(s, a, me, after);
  if (isTopTier(difficulty)) v += metaBonus(s, a, me, after, difficulty);
  return { a, v, after };
}

/** Our turn continues if, after the action settles, we still decide in a normal main-phase step. */
const turnContinues = (after: GameState, me: PlayerId) =>
  !after.winner && !after.pendingChoice && after.step !== 'counter' && after.activePlayer === me && deciderOf(after) === me;

interface Plan { first: Scored; v: number; end?: GameState }

/** Budgeted beam search over our own turn; returns each root action with the best line value reachable from it. */
function beamPlan(s: GameState, me: PlayerId, difficulty: AiDifficulty, legal: Action[], b: Budget): Plan[] {
  const width = difficulty === 'kage' ? 10 : difficulty === 'sannin' ? 7 : difficulty === 'jonin' ? 5 : 3;
  const maxDepth = difficulty === 'kage' ? 7 : difficulty === 'sannin' ? 5 : difficulty === 'jonin' ? 4 : 3;
  const top = isTopTier(difficulty);
  const roots: Plan[] = [];
  let beam: { state: GameState; root: Plan; depth: number; v: number }[] = [];
  for (const a of legal) {
    if (b.left <= 0) break;
    const sc = scoreAction(s, a, me, difficulty, b);
    const root: Plan = { first: sc, v: sc.v };
    if (top) root.end = sc.after;
    roots.push(root);
    if (a.type !== 'END_TURN' && turnContinues(sc.after, me)) beam.push({ state: sc.after, root, depth: 1, v: sc.v });
  }
  for (let depth = 1; depth < maxDepth && beam.length && b.left > 0; depth += 1) {
    const next: typeof beam = [];
    if (top) beam.sort((x, y) => y.v - x.v);
    else beam.sort((x, y) => y.root.v - x.root.v);
    for (const node of beam.slice(0, width)) {
      for (const a of getLegalActions(node.state, me)) {
        if (b.left <= 0) break;
        if (a.type === 'END_TURN') continue;
        const sc = scoreAction(node.state, a, me, difficulty, b);
        if (sc.v > node.root.v) {
          node.root.v = sc.v;
          if (top) node.root.end = sc.after;
        }
        if (turnContinues(sc.after, me)) next.push({ state: sc.after, root: node.root, depth: depth + 1, v: sc.v });
      }
    }
    beam = next;
  }
  return roots;
}

/** Estimate the damage the opponent can do with their strongest follow-up actions. */
function opponentLoss(state: GameState, me: PlayerId, b: Budget, steps: number, finishTurn: boolean): number {
  if (state.winner || b.left <= 0) return 0;
  const op = opponentOf(me);
  let cur = state;
  if (finishTurn && turnContinues(cur, me)) {
    const end = sim(b, cur, { type: 'END_TURN', player: me });
    if (end === cur) return 0;
    cur = rollout(end, me, b);
  }
  const initial = evaluate(cur, me);
  let value = initial;
  for (let step = 0; step < steps && !cur.winner && b.left > 0; step += 1) {
    if (cur.activePlayer !== op || deciderOf(cur) !== op || cur.step === 'counter' || cur.pendingChoice) break;
    let next: GameState | null = null;
    let nextV = value - 0.01;
    for (const a of getLegalActions(cur, op)) {
      if (b.left <= 0) break;
      if (a.type === 'END_TURN' || a.type === 'PASS') continue;
      const nx = rollout(sim(b, cur, a), me, b);
      const v = evaluate(nx, me);
      if (v < nextV) { next = nx; nextV = v; }
    }
    if (!next) break;
    cur = next;
    value = nextV;
  }
  return Math.min(0, value - initial);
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
  if (s.awaitingMulligan === me) return legal.find((a) => a.type === 'MULLIGAN' && a.keep === !shouldMulligan(s, me))!;
  const b = newBudget(difficulty, difficulty === 'kage' ? 1800 : difficulty === 'sannin' ? 900 : difficulty === 'jonin' ? 420 : difficulty === 'standard' ? 260 : 80);

  if (s.pendingChoice) {
    const choices = boostTargets(s, me, legal);
    let best = choices[0], bv = -Infinity;
    for (const a of choices) { const v = scoreAction(s, a, me, difficulty, b).v; if (v > bv) { bv = v; best = a; } }
    return best;
  }
  if (s.step === 'counter') return counterChoice(s, me, difficulty, legal, b);

  if (difficulty === 'casual') {
    const pick = casualPick(s, me, legal);
    if (pick) return pick;
  }
  const fallback = legal.find((a) => a.type === 'PASS' || a.type === 'END_TURN')!;
  let plans: Plan[];
  if (difficulty === 'casual') {
    plans = legal.filter((a) => a !== fallback).map((a) => { const sc = scoreAction(s, a, me, difficulty, b); return { first: sc, v: sc.v }; });
  } else {
    plans = beamPlan(s, me, difficulty, legal.filter((a) => a !== fallback), b);
  }
  // An action that wins right now beats any longer line that also wins later.
  const instantWin = plans.filter((p) => p.first.after.winner === me).sort((x, y) => y.first.v - x.first.v)[0];
  if (instantWin) return instantWin.first.a;
  const base = evaluate(s, me);
  let best: Plan | null = null;
  for (const p of plans) if (p.v > base + 0.05 && (!best || p.v > best.v)) best = p;
  if (!best) return fallback;
  if (difficulty === 'casual') return best.first.a;
  if (isTopTier(difficulty)) {
    const kage = difficulty === 'kage';
    const candidates = plans.filter((p) => p.v > base + 0.05).sort((x, y) => y.v - x.v).slice(0, kage ? 7 : 4);
    const quota = kage ? 140 : 110;
    const steps = kage ? 3 : 2;
    let chosen = best;
    let chosenV = -Infinity;
    for (const p of candidates) {
      const v = p.v + 1.0 * opponentLoss(p.end ?? p.first.after, me, newBudget(difficulty, quota), steps, true);
      if (v > chosenV) { chosen = p; chosenV = v; }
    }
    // Ending the turn can be safer when every promising move exposes the board.
    if (fallback.type === 'END_TURN' && chosenV < WIN / 2) {
      const safe = base + 1.0 * opponentLoss(s, me, newBudget(difficulty, quota), steps, true);
      if (chosenV <= safe + 0.05) return fallback;
    }
    return chosen.first.a;
  }
  return nearTiePick(s, me, difficulty, plans, best, base);
}

/** Near-tie variety: among lines close to the best (and not giving up a win/big swing), pick by seeded weighted roll. */
function nearTiePick(s: GameState, me: PlayerId, difficulty: AiDifficulty, plans: Plan[], best: Plan, base: number): Action {
  if (best.first.after.winner === me || best.v - base >= 12) return best.first.a;
  const margin = difficulty === 'jonin' ? 0.15 : 0.45;
  // Only vary among lines that are also close on their immediate result, so variety never trades away real tempo.
  const ties = plans.filter((p) => best.v - p.v <= margin && best.first.v - p.first.v <= margin && p.first.after.winner !== opponentOf(me));
  if (ties.length <= 1) return best.first.a;
  ties.sort((x, y) => y.v - x.v);
  const weights = ties.map((p) => Math.exp(-(best.v - p.v) / (margin / 2)));
  let r = roll(s, me, 53) * weights.reduce((x, y) => x + y, 0);
  for (let i = 0; i < ties.length; i += 1) { r -= weights[i]; if (r <= 0) return ties[i].first.a; }
  return best.first.a;
}

/** Counter windows: compare each counter with passing; save counters/Chakra against trivial pokes. */
function counterChoice(s: GameState, me: PlayerId, difficulty: AiDifficulty, legal: Action[], b: Budget): Action {
  const pass = legal.find((a) => a.type === 'PASS') ?? legal[0];
  const passed = rollout(sim(b, s, pass), me, b);
  if (passed.winner === me) return pass;
  const passV = evaluate(passed, me);
  const threat = incomingThreat(s, me, passed);
  let best = pass, bv = passV + 0.05 + (threat.trivial ? 1.5 : 0);
  const top = isTopTier(difficulty);
  const counters: Scored[] = [];
  for (const a of legal) {
    if (a === pass || b.left <= 0) continue;
    const after = rollout(sim(b, s, a), me, b);
    let v = evaluate(after, me);
    if (passed.winner === opponentOf(me) && after.winner !== opponentOf(me)) v += 50; // stop lethal
    if (top) counters.push({ a, v, after });
    else if (v > bv) { bv = v; best = a; }
  }
  if (top && counters.length) {
    const kage = difficulty === 'kage';
    const steps = kage ? 3 : 2;
    const quota = kage ? 100 : 70;
    const adjusted = (state: GameState, v: number) => {
      const score = v + opponentLoss(state, me, newBudget(difficulty, quota), steps, false);
      const danger = !state.winner && state.players[me].life <= 6 ? Math.max(0, s.players[me].life - state.players[me].life) * 2 : 0;
      return score - danger;
    };
    bv = adjusted(passed, passV) + 0.05 + (threat.trivial ? 1.5 : 0);
    for (const c of counters.sort((x, y) => y.v - x.v).slice(0, kage ? 8 : 5)) {
      const v = adjusted(c.after, c.v) + counterPreference(s, c.a, me);
      if (v > bv) { bv = v; best = c.a; }
    }
  }
  return best;
}

/** How bad passing is: lethal, a Character K.O., or a trivial poke (<=1 damage to a safe Leader). */
function incomingThreat(s: GameState, me: PlayerId, passed: GameState): { trivial: boolean } {
  const pa = s.pendingAttack;
  if (!pa || passed.winner) return { trivial: false };
  const lostChar = s.players[me].characters.filter(Boolean).length > passed.players[me].characters.filter(Boolean).length;
  if (lostChar) return { trivial: false };
  if (pa.targetKind !== 'leader') return { trivial: false };
  const lost = s.players[me].life - passed.players[me].life;
  return { trivial: lost <= 1 && passed.players[me].life > 4 };
}

/** Mulligan bricked opening hands: no playable Character, or overloaded with duplicate/excess Supports. */
function shouldMulligan(s: GameState, me: PlayerId): boolean {
  const hand = s.players[me].hand;
  if (hand.length === 0) return false;
  const cards = hand.map((h) => requireCardForRuleset(h.cardId, s.ruleset));
  const playable = cards.filter((c) => c.type === 'character' && !effectsOf(c.id, s.ruleset).cannotNormalSummon).length;
  const supports = cards.filter((c) => c.support);
  const distinct = new Set(supports.map((c) => c.id)).size;
  const dupes = supports.length - distinct;
  if (playable === 0) return true;
  if (supports.length >= 4 && playable <= 2) return true;
  if (dupes >= 2 && supports.length >= 3) return true;
  return false;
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
function joninBonus(s: GameState, a: Action, me: PlayerId, after: GameState): number {
  const op = opponentOf(me);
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
  // Set an affordable Counter before ending the turn when the opponent's board can kill us next turn.
  if (a.type === 'SET_SUPPORT' && shouldSetCounter(s, a, me)) b += 3;
  // Naruto's boost only helps our own Characters that can still attack (or gain Rush from it).
  if (a.type === 'LEADER_EFFECT' && s.players[me].leaderId === 'N-001' && !hasBoostTarget(s, me)) b -= 3;
  return b;
}


// ---------- bug fixes: boost targets, setting a Counter before lethal ----------
const charsOf = (s: GameState, p: PlayerId) => s.players[p].characters.filter((c) => c !== null);

function hasRushNow(ch: NonNullable<GameState['players'][PlayerId]['characters'][number]>, s: GameState, extraPower = 0): boolean {
  if (ch.rushUntilTurn >= s.turn) return true;
  if (ch.effectsNegated) return false;
  const fx = effectsOf(ch.cardId, s.ruleset);
  return !!fx.rush || (fx.rushIfPowerAtLeast !== undefined && characterPower(ch, s.turn, s.ruleset) + extraPower >= fx.rushIfPowerAtLeast);
}

/** Standing, unfrozen Character that can still attack, or a fresh Minato that the +3 boost would give Rush. */
function canStillAttack(s: GameState, p: PlayerId, uid: string, boost = 0): boolean {
  if (s.turn <= 2) return false;
  const ch = s.players[p].characters.find((c) => c?.uid === uid);
  if (!ch || ch.rested || ch.attacksUsed >= 1 || s.turn <= ch.cannotAttackUntilTurn) return false;
  if (ch.summonedOnTurn === s.turn && !hasRushNow(ch, s, boost)) return false;
  return true;
}

function hasBoostTarget(s: GameState, me: PlayerId): boolean {
  return charsOf(s, me).some((c) => canStillAttack(s, me, c!.uid) || canStillAttack(s, me, c!.uid, 3));
}

/** leaderBoost: only our own Characters that can still use the power; otherwise cancel. */
function boostTargets(s: GameState, who: PlayerId, legal: Action[]): Action[] {
  if (s.pendingChoice?.effect !== 'leaderBoost') return legal;
  const own = legal.filter((a) => {
    if (a.type !== 'RESOLVE_CHOICE' || a.key === null) return false;
    const opt = s.pendingChoice!.options.find((o) => o.key === a.key);
    return !!opt && opt.owner === who && (canStillAttack(s, who, opt.key) || canStillAttack(s, who, opt.key, 3));
  });
  if (own.length) return own;
  const cancel = legal.find((a) => a.type === 'RESOLVE_CHOICE' && a.key === null);
  return cancel ? [cancel] : legal;
}

const isCounterCard = (cardId: string, s: GameState) => requireCardForRuleset(cardId, s.ruleset).support?.timingKind === 'counter';

function unusedCounterSet(s: GameState, me: PlayerId): boolean {
  return s.players[me].supports.some((x) => x && !x.revealed && isCounterCard(x.cardId, s));
}

/** Damage the opponent's current board can deal to our Leader on their next turn. */
function nextTurnThreat(s: GameState, me: PlayerId): number {
  const op = opponentOf(me);
  const next = s.turn + (s.activePlayer === me ? 1 : 0);
  let dmg = 0;
  for (const c of charsOf(s, op)) {
    if (next <= c!.cannotAttackUntilTurn) continue;
    dmg += characterDamage(c!, s.ruleset);
  }
  if (next > s.players[op].leaderCannotAttackUntilTurn) dmg += requireCardForRuleset(s.players[op].leaderId, s.ruleset).stats.damage ?? 0;
  return dmg;
}

function counterAffordable(s: GameState, me: PlayerId, cardId: string): boolean {
  const cost = requireCardForRuleset(cardId, s.ruleset).support?.cost ?? 99;
  const open = faceUpChakra(s.players[me]);
  if (open >= cost) return true;
  const pl = s.players[me];
  const canRecover = s.turn >= 2 && !pl.leaderRested && pl.chakraLockedUntilTurn < s.turn;
  return canRecover && pl.chakra.length >= cost;
}

function shouldSetCounter(s: GameState, a: Action, me: PlayerId): boolean {
  if (a.type !== 'SET_SUPPORT' || s.activePlayer !== me) return false;
  const card = s.players[me].hand.find((h) => h.uid === a.handUid);
  if (!card || !isCounterCard(card.cardId, s) || !counterAffordable(s, me, card.cardId)) return false;
  if (unusedCounterSet(s, me)) return false;
  return nextTurnThreat(s, me) >= s.players[me].life;
}

function lethalIfPassed(s: GameState, who: PlayerId, b: Budget): boolean {
  const pa = s.pendingAttack;
  if (!pa || pa.targetKind !== 'leader' || pa.attacker === who) return false;
  const passed = passThrough(s, b);
  return passed.winner === opponentOf(who);
}

// ---------- meta knowledge (Sannin / Kage) ----------
const META = {
  cap: 3,
  scale: { sannin: 0.6, kage: 1 } as Record<string, number>,
  counters: new Set(['N-008', 'N-018', 'N-006', 'N-010', 'N-020', 'N-017']),
};

function metaBonus(s: GameState, a: Action, me: PlayerId, after: GameState, difficulty: AiDifficulty): number {
  if (s.winner || after.winner) return 0;
  const scale = META.scale[difficulty] ?? 0;
  if (!scale) return 0;
  const raw = metaScore(s, a, me, after);
  return Math.max(-META.cap, Math.min(META.cap, raw)) * scale;
}

function metaScore(s: GameState, a: Action, me: PlayerId, after: GameState): number {
  const op = opponentOf(me);
  const jf = s.ruleset === 'jumpfesta27';
  let b = 0;
  const mine = charsOf(s, me);
  const theirs = charsOf(s, op);

  if (a.type === 'SUMMON') {
    const card = s.players[me].hand.find((h) => h.uid === a.handUid)?.cardId;
    if (card === 'N-007' && s.players[me].leaderId === 'N-001') b += 0.8;
    if (card === 'N-011' && effectsOf('N-011', s.ruleset).activateMain && s.turn <= 6) b += 0.6;
  }

  if (a.type === 'ACTIVATE_CHARACTER') {
    const ch = mine.find((c) => c!.uid === a.uid);
    if (ch && ch.cardId === 'N-011' && effectsOf('N-011', s.ruleset).activateMain) b += 1.4;
  }

  if (a.type === 'LEADER_EFFECT' && s.players[me].leaderId === 'N-012') {
    const wantsReveal = s.players[me].hand.some((h) => h.cardId === 'N-013' || h.cardId === 'N-022' || (!jf && h.cardId === 'N-019' && !!effectsOf('N-019', s.ruleset).whenAttacking));
    if (wantsReveal) b += 0.5;
  }

  if (a.type === 'RESOLVE_CHOICE' && a.key && s.pendingChoice?.player === me) {
    const opt = s.pendingChoice.options.find((o) => o.key === a.key);
    if (s.pendingChoice.effect === 'leaderBoost' && opt?.owner === me) {
      const ch = mine.find((c) => c!.uid === opt.key);
      if (ch?.cardId === 'N-007') b += 1.2;
      else b += 0.4;
    }
    if (s.pendingChoice.effect === 'leaderPutBack' && opt) {
      const placed = requireCardForRuleset(opt.cardId, s.ruleset);
      const hand = s.players[me].hand;
      const uchiha = placed.traits.includes('Uchiha Clan');
      const nonEx = placed.type === 'character';
      const taka = placed.name.en === 'Sasuke Uchiha' || placed.traits.includes('The Taka');
      if (hand.some((h) => h.cardId === 'N-013') && uchiha) b += 1.2;
      else if (hand.some((h) => h.cardId === 'N-022') && nonEx) b += 1.0;
      else if (!jf && effectsOf('N-019', s.ruleset).whenAttacking && mine.some((c) => c!.cardId === 'N-019') && taka && nonEx) b += 1.0;
    }
  }

  if (a.type === 'SUMMON_EX') {
    const paid = a.payment.map((uid) => mine.find((c) => c!.uid === uid)).filter(Boolean);
    const unused = paid.filter((c) => c && !c.rested && c.attacksUsed < 1 && !(c.summonedOnTurn === s.turn && !hasRushNow(c, s)) && s.turn > c.cannotAttackUntilTurn);
    const oppSet = s.players[op].supports.some((x) => x && !x.revealed);
    const oppChakra = faceUpChakra(s.players[op]) >= 1;
    if (paid.length && unused.length === 0) b += 0.8;
    else if (unused.length && !(oppSet && oppChakra)) b -= 1;
  }

  if (a.type === 'DECLARE_ATTACK' && a.attackerKind === 'character') {
    const atk = mine.find((c) => c!.uid === a.attackerUid);
    const atkDmg = atk ? characterDamage(atk, s.ruleset) : 0;
    const ready = mine.filter((c) => canStillAttack(s, me, c!.uid));
    const maxDmg = Math.max(0, ...ready.map((c) => characterDamage(c!, s.ruleset)));
    if (a.targetKind === 'character' && a.targetUid) {
      const target = theirs.find((c) => c!.uid === a.targetUid);
      const gone = target && !after.players[op].characters.some((c) => c?.uid === a.targetUid);
      if (gone && atkDmg < maxDmg) b += 0.6;
      if (gone && target) {
        const strongest = Math.max(0, ...theirs.map((c) => characterDamage(c!, s.ruleset)));
        const losing = nextTurnThreat(s, me) >= s.players[me].life || theirs.reduce((n, c) => n + characterDamage(c!, s.ruleset), 0) > mine.reduce((n, c) => n + characterDamage(c!, s.ruleset), 0);
        if (losing && characterDamage(target, s.ruleset) >= strongest) b += 0.8;
      }
    } else if (a.targetKind === 'leader') {
      const hidden = s.players[op].supports.some((x) => x && !x.revealed) && faceUpChakra(s.players[op]) >= 2;
      const attackedAlready = mine.some((c) => c!.rested && c!.attacksUsed >= 1);
      if (hidden && !attackedAlready && atkDmg >= maxDmg && maxDmg > 1) b += 0.4;
    }
  }

  if (a.type === 'SET_SUPPORT') {
    const card = s.players[me].hand.find((h) => h.uid === a.handUid)?.cardId;
    if (card && META.counters.has(card) && isCounterCard(card, s) && theirs.length > 0) {
      const already = s.players[me].supports.some((x) => x && x.cardId === card);
      const openAfter = faceUpChakra(after.players[me]);
      const cost = requireCardForRuleset(card, s.ruleset).support?.cost ?? 1;
      if (!already && openAfter >= cost && s.players[op].life > 4) b += 0.5;
    }
    if (card === 'N-008' && !jf && effectsOf('N-011', s.ruleset).activateMain && mine.some((c) => c!.cardId === 'N-011')) b += 0.4;
  }

  if (a.type === 'ACTIVATE_SUPPORT' || a.type === 'ACTIVATE_SUPPORT_FROM_HAND') {
    const id = a.type === 'ACTIVATE_SUPPORT' ? s.players[me].supports[a.slot]?.cardId : s.players[me].hand.find((h) => h.uid === a.handUid)?.cardId;
    if (id === 'N-004' || id === 'N-015') {
      b += theirs.length >= mine.length + 2 ? 1 : -0.8;
    }
  }
  return b;
}

/** Top-tier counter preferences: interrupt that develops, survive, bounce EX, double removal. */
function counterPreference(s: GameState, a: Action, me: PlayerId): number {
  if (a.type !== 'ACTIVATE_SUPPORT') return 0;
  const id = s.players[me].supports[a.slot]?.cardId;
  if (!id) return 0;
  const pa = s.pendingAttack;
  let b = 0;
  if (id === 'N-008') b += 0.8;
  if (id === 'N-010' && s.players[me].life <= 8) b += 0.6;
  if (id === 'N-020' && pa?.attackerKind === 'character') {
    const atk = charsOf(s, opponentOf(me)).find((c) => c!.uid === pa.attackerUid);
    if (atk && requireCardForRuleset(atk.cardId, s.ruleset).type === 'ex_character') b += 0.8;
  }
  if ((id === 'N-006' || id === 'N-017') && charsOf(s, opponentOf(me)).filter((c) => c!.rested).length >= 2) b += 0.8;
  return b;
}
