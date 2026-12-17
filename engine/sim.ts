// Headless match runner (AI vs AI or scripted), used by tests and solo mode.
import { applyAction, createGame, deciderOf, getLegalActions, type CreateGameOptions } from './engine';
import { chooseAction } from './ai';
import type { Action, GameEvent, GameState } from './types';

export interface MatchResult { state: GameState; actions: Action[]; events: GameEvent[]; steps: number }

export function runAiMatch(o: CreateGameOptions, maxSteps = 5000): MatchResult {
  let s = createGame(o);
  const actions: Action[] = []; const events: GameEvent[] = [...s.events];
  let steps = 0;
  while (!s.winner) {
    if (steps >= maxSteps) throw new Error('Match exceeded ' + maxSteps + ' steps (seed ' + o.seed + ')');
    const who = deciderOf(s);
    if (!who) throw new Error('No decider in a live game');
    const a = chooseAction(s, who);
    const legal = getLegalActions(s, who);
    if (!legal.some((x) => JSON.stringify(x) === JSON.stringify(a))) throw new Error('AI chose an illegal action: ' + JSON.stringify(a));
    const n = applyAction(s, a);
    if (n === s) throw new Error('Legal action rejected by applyAction: ' + JSON.stringify(a));
    s = n; actions.push(a); events.push(...n.events); steps += 1;
  }
  return { state: s, actions, events, steps };
}
