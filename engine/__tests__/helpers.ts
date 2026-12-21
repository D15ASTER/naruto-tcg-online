import { expect } from 'vitest';
import { applyAction, createGame, deciderOf, getLegalActions } from '../engine';
import type { Action, CharacterState, GameState, PlayerId, Ruleset } from '../types';

export const RED_FILLER = 'SAMPLE-2'; // Boruto Uzumaki, vanilla D3 P6 H6 (red)
export const BLUE_FILLER = 'SAMPLE-1'; // Orochimaru, vanilla D3 P6 H6 (blue)
export const GREEN_FILLER = 'SAMPLE-10'; // Tsunade, vanilla D3 P6 H6 (green)
let n = 0;
export const uid = (tag: string) => 't' + ++n + '-' + tag;

export function newGame(o: { p1Leader?: string; p2Leader?: string; seed?: number; first?: PlayerId; ruleset?: Ruleset } = {}): GameState {
  const p1Leader = o.p1Leader ?? 'N-001', p2Leader = o.p2Leader ?? 'N-012';
  const filler = (l: string) => (l === 'N-001' ? RED_FILLER : l === 'ST03-001' ? GREEN_FILLER : BLUE_FILLER);
  let s = createGame({ seed: o.seed ?? 7, first: o.first ?? 'p1', ruleset: o.ruleset ?? 'gencon26', skipValidation: true, decks: {
    p1: { leaderId: p1Leader, cardIds: Array(50).fill(filler(p1Leader)) },
    p2: { leaderId: p2Leader, cardIds: Array(50).fill(filler(p2Leader)) } } });
  while (s.awaitingMulligan) s = applyAction(s, { type: 'MULLIGAN', player: s.awaitingMulligan, keep: true });
  return s;
}
export function give(s: GameState, p: PlayerId, cardId: string): string {
  const id = uid(cardId); s.players[p].hand.push({ uid: id, cardId }); return id;
}
export function field(s: GameState, p: PlayerId, cardId: string, patch: Partial<CharacterState> = {}): string {
  const id = uid(cardId);
  const ch: CharacterState = { uid: id, cardId, rested: false, damage: 0, summonedOnTurn: 0, powerBonus: 0, damageBonus: 0,
    attacksUsed: 0, cannotAttackUntilTurn: 0, rushUntilTurn: 0, activatedThisTurn: false, powerDoubledUntilTurn: 0,
    supportImmuneUntilTurn: 0, supportImmuneFrom: null, effectsNegated: false, ...patch };
  const chars = s.players[p].characters; const i = chars.findIndex((c) => c === null);
  if (i >= 0) chars[i] = ch; else chars.push(ch);
  return id;
}
export function setSupport(s: GameState, p: PlayerId, cardId: string): number {
  const slot = s.players[p].supports.findIndex((x) => x === null);
  s.players[p].supports[slot] = { uid: uid(cardId), cardId, revealed: false };
  return slot;
}
export function topDeck(s: GameState, p: PlayerId, cardId: string): string {
  const id = uid(cardId); s.players[p].deck.unshift({ uid: id, cardId }); return id;
}
export function trash(s: GameState, p: PlayerId, cardId: string): string {
  const id = uid(cardId); s.players[p].trash.push({ uid: id, cardId }); return id;
}
export function act(s: GameState, a: Action): GameState {
  const nx = applyAction(s, a);
  expect(nx, 'expected legal: ' + JSON.stringify(a)).not.toBe(s);
  return nx;
}
export function illegal(s: GameState, a: Action) { expect(applyAction(s, a)).toBe(s); }
export function passAll(s: GameState): GameState {
  let cur = s;
  for (let i = 0; i < 10 && cur.step === 'counter' && !cur.pendingChoice && cur.priority; i += 1) cur = act(cur, { type: 'PASS', player: cur.priority });
  return cur;
}
export function toTurn(s: GameState, turn: number): GameState {
  let cur = s;
  while (cur.turn < turn && !cur.winner) {
    if (cur.pendingChoice) { cur = act(cur, getLegalActions(cur, deciderOf(cur)!)[0]); continue; }
    if (cur.step === 'counter') { cur = passAll(cur); continue; }
    cur = act(cur, { type: 'END_TURN', player: cur.activePlayer });
  }
  return cur;
}
export const chars = (s: GameState, p: PlayerId) => s.players[p].characters.filter(Boolean) as CharacterState[];
export const charByCard = (s: GameState, p: PlayerId, cardId: string) => chars(s, p).find((c) => c.cardId === cardId);
export const legal = (s: GameState, p: PlayerId) => getLegalActions(s, p);
