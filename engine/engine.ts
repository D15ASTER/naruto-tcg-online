// Headless deterministic rules engine. Zero DOM/UI imports. Mirrors the simulator's applyAction/legalActions.
import { getCard, requireCardForRuleset, type CardData, type Ruleset } from '../data/cards';
import { RULES, FORMATS } from './rules';
import { random, shuffle } from './rng';
import { effectsOf, type SummonRequirement, type TargetSpec } from './effects';
import type {
  Action, CardInstance, ChainLink, CharacterState, ChoiceOption, DeckList, Format, GameEvent, GameEventType,
  GameState, PendingChoice, PlayerId, PlayerState, RpsChoice,
} from './types';

export type BlockReason = 'noTarget' | 'noChakra' | 'noSlot' | 'alreadyUsed' | 'conditionUnmet' | 'timing'
  | 'notYourTurn' | 'tooEarly' | 'rested' | 'summoningSickness' | 'noAttackLeft' | 'frozen' | 'chakraLocked';

// ---------- helpers ----------
export const opponentOf = (p: PlayerId): PlayerId => (p === 'p1' ? 'p2' : 'p1');
const PLAYERS: PlayerId[] = ['p1', 'p2'];
const cardOf = (x: { cardId: string }, ruleset: Ruleset = 'gencon26'): CardData => requireCardForRuleset(x.cardId, ruleset);
const leaderKey = (p: PlayerId) => 'leader:' + p;

function newCharacter(uid: string, cardId: string, turn: number): CharacterState {
  return { uid, cardId, rested: false, damage: 0, summonedOnTurn: turn, powerBonus: 0, damageBonus: 0, attacksUsed: 0,
    cannotAttackUntilTurn: 0, rushUntilTurn: 0, activatedThisTurn: false, powerDoubledUntilTurn: 0,
    supportImmuneUntilTurn: 0, supportImmuneFrom: null, effectsNegated: false };
}

export function characterPower(ch: CharacterState, turn: number = Number.MAX_SAFE_INTEGER, ruleset: Ruleset = 'gencon26'): number {
  const base = cardOf(ch, ruleset).stats.power ?? 0;
  if (ch.powerDoubledUntilTurn >= turn) return RULES.doublePowerUsesPrintedPower ? 2 * base + ch.powerBonus : (base + ch.powerBonus) * 2;
  return base + ch.powerBonus;
}
export const characterDamage = (ch: CharacterState, ruleset: Ruleset = 'gencon26') => (cardOf(ch, ruleset).stats.damage ?? 0) + ch.damageBonus;
export const characterHealth = (ch: CharacterState, ruleset: Ruleset = 'gencon26') => cardOf(ch, ruleset).stats.health ?? 0;
export const faceUpChakra = (p: PlayerState) => p.chakra.filter((c) => c.faceUp).length;

function emit(s: GameState, type: GameEventType, player: PlayerId | 'system', extra: Partial<GameEvent> = {}) {
  s.eventSeq += 1;
  const ev: GameEvent = { seq: s.eventSeq, turn: s.turn, type, player, ...extra };
  if (ev.cardId && !ev.characterName) ev.characterName = getCard(ev.cardId)?.name.en ?? undefined;
  s.events.push(ev);
}

function clonePlayer(p: PlayerState): PlayerState {
  return { ...p, deck: [...p.deck], hand: [...p.hand], trash: [...p.trash], exclusion: [...p.exclusion],
    characters: p.characters.map((c) => (c ? { ...c } : null)), supports: p.supports.map((c) => (c ? { ...c } : null)),
    chakra: p.chakra.map((c) => ({ ...c })) };
}
const cloneChoice = (c: PendingChoice): PendingChoice => ({ ...c, options: c.options.map((o) => ({ ...o })), taken: [...c.taken] });
export function cloneState(s: GameState): GameState {
  return { ...s, players: { p1: clonePlayer(s.players.p1), p2: clonePlayer(s.players.p2) },
    rps: s.rps ? { round: s.rps.round, picks: { ...s.rps.picks }, lastPicks: s.rps.lastPicks ? { ...s.rps.lastPicks } : null, winner: s.rps.winner } : null,
    pendingAttack: s.pendingAttack ? { ...s.pendingAttack } : null,
    pendingChoice: s.pendingChoice ? cloneChoice(s.pendingChoice) : null,
    queuedChoices: s.queuedChoices.map(cloneChoice),
    chain: s.chain.map((l) => ({ ...l, targets: l.targets ? [...l.targets] : undefined })),
    resolvingSupport: s.resolvingSupport ? { ...s.resolvingSupport } : null, events: [] };
}

function findCharacter(s: GameState, uid: string): { owner: PlayerId; index: number; ch: CharacterState } | null {
  for (const p of PLAYERS) {
    const i = s.players[p].characters.findIndex((c) => c?.uid === uid);
    if (i >= 0) return { owner: p, index: i, ch: s.players[p].characters[i]! };
  }
  return null;
}
const hasCharacterRoom = (s: GameState, p: PlayerId) =>
  RULES.characterLimit === null || s.players[p].characters.filter(Boolean).length < RULES.characterLimit;
function nextSlot(s: GameState, p: PlayerId): number | null {
  if (!hasCharacterRoom(s, p)) return null;
  const chars = s.players[p].characters;
  const i = chars.findIndex((c) => c === null);
  if (i >= 0) return i;
  chars.push(null);
  return chars.length - 1;
}
function placeCharacter(s: GameState, p: PlayerId, inst: CardInstance): number | null {
  const i = nextSlot(s, p);
  if (i === null) return null;
  s.players[p].characters[i] = newCharacter(inst.uid, inst.cardId, s.turn);
  return i;
}
function boardOptions(s: GameState, players: PlayerId[]): ChoiceOption[] {
  const out: ChoiceOption[] = [];
  for (const p of players) for (const c of s.players[p].characters) if (c) out.push({ key: c.uid, zone: 'character', owner: p, cardId: c.cardId });
  return out;
}
const freeSupportSlot = (s: GameState, p: PlayerId) => { const i = s.players[p].supports.findIndex((x) => x === null); return i >= 0 ? i : null; };

/** Support immunity (Suigetsu) — only while a Support is resolving or a chain is open. */
function isImmune(s: GameState, ch: CharacterState, acting: PlayerId, owner: PlayerId): boolean {
  return (s.resolvingSupport !== null || s.chain.length > 0) && !(ch.supportImmuneUntilTurn < s.turn)
    && (ch.supportImmuneFrom ? ch.supportImmuneFrom === acting : acting !== owner);
}
function targetableBySupport(s: GameState, acting: PlayerId, spec?: Partial<TargetSpec>): ChoiceOption[] {
  return boardOptions(s, PLAYERS).filter((o) => {
    const ch = findCharacter(s, o.key)!.ch;
    return !isImmune(s, ch, acting, o.owner) && (!spec?.restedOnly || ch.rested) && (!spec?.nonEx || cardOf(ch, s.ruleset).type !== 'ex_character');
  });
}
/** Activation-time target list (ignores immunity, like the simulator's lock-target step). */
export function supportTargetOptions(s: GameState, spec: TargetSpec): ChoiceOption[] {
  return boardOptions(s, PLAYERS).filter((o) => {
    const ch = findCharacter(s, o.key)!.ch;
    return (!spec.restedOnly || ch.rested) && (!spec.nonEx || cardOf(ch, s.ruleset).type !== 'ex_character');
  });
}

// ---------- deck validation ----------
export function validateDeck(deck: DeckList, format: Format = 'standard'): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  const f = FORMATS[format];
  const leader = getCard(deck.leaderId);
  if (!leader || leader.type !== 'leader') errors.push('Leader must be a Leader card: ' + deck.leaderId);
  if (deck.cardIds.length !== f.deckSize) errors.push('Deck must have exactly ' + f.deckSize + ' cards (has ' + deck.cardIds.length + ')');
  const counts = new Map<string, number>();
  for (const id of deck.cardIds) {
    counts.set(id, (counts.get(id) ?? 0) + 1);
    const c = getCard(id);
    if (!c) { errors.push('Unknown card: ' + id); continue; }
    if (c.type !== 'character' && c.type !== 'ex_character') errors.push('Only Character/EX Character cards go in the deck: ' + id);
    else if (leader && c.color !== null && c.color !== leader.color) errors.push('Color mismatch with Leader: ' + id);
  }
  for (const [id, n] of counts) if (n > f.maxCopies) errors.push('Max ' + f.maxCopies + ' copies: ' + id + ' x' + n);
  if (deck.summonCardId && getCard(deck.summonCardId)?.type !== 'summon') errors.push('Invalid Summon card');
  if (deck.chakraIds && (deck.chakraIds.length !== RULES.chakraCount || deck.chakraIds.some((c) => getCard(c)?.type !== 'chakra')))
    errors.push('Exactly ' + RULES.chakraCount + ' Chakra cards required');
  return { ok: errors.length === 0, errors: [...new Set(errors)] };
}

// ---------- setup ----------
export interface CreateGameOptions {
  seed?: number; decks: Record<PlayerId, DeckList>; format?: Format; ruleset?: Ruleset; first?: PlayerId; rps?: boolean;
  names?: Record<PlayerId, string>; skipValidation?: boolean;
}
function createPlayer(id: PlayerId, name: string, deck: DeckList, seed: number): { player: PlayerState; seed: number } {
  const sh = shuffle(deck.cardIds.map((cardId, i) => ({ uid: id + '-' + i + '-' + cardId, cardId })), seed);
  const chakraIds = deck.chakraIds ?? Array(RULES.chakraCount).fill('C-001');
  // Leaders use their printed Life: all Leaders have 20 Life (official reveal, Dec 19 2026).
  const baseLife = getCard(deck.leaderId)?.stats.life ?? RULES.leaderLife;
  const player: PlayerState = { id, name, leaderId: deck.leaderId, summonCardId: deck.summonCardId ?? 'S-001', life: baseLife, maxLife: baseLife,
    leaderRested: false, leaderAttacksUsed: 0, leaderCannotAttackUntilTurn: 0, leaderUsedThisTurn: false,
    deck: sh.items, hand: [], trash: [], exclusion: [], characters: Array(RULES.characterSlotsShown).fill(null),
    supports: Array(RULES.supportSlots).fill(null),
    chakra: chakraIds.map((cardId, i) => ({ uid: id + '-chakra-' + i, cardId, faceUp: true })),
    summonRested: false, summonsUsedThisTurn: 0, mulliganDone: false, chakraLockedUntilTurn: 0 };
  for (let i = 0; i < RULES.openingHand; i += 1) { const c = player.deck.shift(); if (c) player.hand.push(c); }
  return { player, seed: sh.seed };
}

export function createGame(o: CreateGameOptions): GameState {
  const format = o.format ?? 'standard';
  const ruleset: Ruleset = o.ruleset ?? 'gencon26';
  if (!o.skipValidation) for (const p of PLAYERS) {
    const v = validateDeck(o.decks[p], format);
    if (!v.ok) throw new Error('Invalid deck for ' + p + ': ' + v.errors.join('; '));
  }
  let seed = o.seed ?? RULES.defaultSeed;
  seed = random(seed).seed; // simulator consumes one roll for its default matchup
  const a = createPlayer('p1', o.names?.p1 ?? 'Player 1', o.decks.p1, seed); seed = a.seed;
  const b = createPlayer('p2', o.names?.p2 ?? 'Player 2', o.decks.p2, seed); seed = b.seed;
  const h = random(seed); seed = h.seed;
  const useRps = Boolean(o.rps);
  const first: PlayerId = o.first ?? (h.value < 0.5 ? 'p1' : 'p2');
  const s: GameState = { format, ruleset, turn: 1, activePlayer: first, phase: 'refresh', step: 'normal', players: { p1: a.player, p2: b.player },
    pendingAttack: null, pendingChoice: null, queuedChoices: [], owedSummonWindow: null, chain: [], resolvingSupport: null,
    priority: null, consecutivePasses: 0,
    rps: useRps ? { round: 1, picks: {}, lastPicks: null, winner: null } : null,
    awaitingMulligan: useRps ? null : (RULES.mulliganForBothPlayers ? first : (RULES.mulliganForSecondPlayer ? opponentOf(first) : null)),
    winner: null, winReason: null, rng: seed, events: [], eventSeq: 0 };
  if (!useRps) {
    const second = opponentOf(first);
    s.players[second].life += RULES.secondPlayerLifeBonus;
    s.players[second].maxLife += RULES.secondPlayerLifeBonus;
  }
  emit(s, 'game_start', 'system', { detail: useRps ? 'rps' : first });
  if (!useRps && !s.awaitingMulligan) startTurn(s);
  return s;
}

// ---------- turn flow ----------
function drawCards(s: GameState, p: PlayerId, n: number) {
  const pl = s.players[p];
  for (let i = 0; i < n; i += 1) {
    const c = pl.deck.shift();
    if (!c) {
      if (RULES.deckOutLoses && !s.winner) { s.winner = opponentOf(p); s.winReason = 'deck_out'; emit(s, 'deck_out', p); emit(s, 'win', s.winner); }
      return;
    }
    pl.hand.push(c);
  }
  emit(s, 'draw', p, { amount: n });
}

function startTurn(s: GameState) {
  const p = s.players[s.activePlayer];
  for (const c of p.characters) if (c) { c.rested = false; c.attacksUsed = 0; c.activatedThisTurn = false; }
  p.leaderRested = false; p.leaderAttacksUsed = 0; p.summonRested = false; p.summonsUsedThisTurn = 0; p.leaderUsedThisTurn = false;
  s.phase = 'draw';
  emit(s, 'phase', s.activePlayer, { detail: 'draw' });
  drawCards(s, s.activePlayer, s.turn === 1 ? RULES.firstTurnDraw : RULES.normalDraw);
  s.phase = 'main';
  emit(s, 'phase', s.activePlayer, { detail: 'main' });
}

function endTurn(s: GameState) {
  s.phase = 'end';
  emit(s, 'phase', s.activePlayer, { detail: 'end' });
  if (RULES.damageWipesAtEndOfTurn) for (const p of PLAYERS) for (const c of s.players[p].characters) if (c) { c.damage = 0; c.powerBonus = 0; c.damageBonus = 0; }
  s.activePlayer = opponentOf(s.activePlayer);
  s.turn += 1;
  s.phase = 'refresh';
  emit(s, 'turn_start', s.activePlayer, { amount: s.turn });
  startTurn(s);
}

/** State-based checks: K.O. by damage, then deck-out (simulator checkDeaths). */
function checkState(s: GameState) {
  for (const p of PLAYERS) {
    const pl = s.players[p];
    pl.characters.forEach((c, i) => {
      if (c && c.damage >= characterHealth(c, s.ruleset)) {
        pl.characters[i] = null; pl.trash.push({ uid: c.uid, cardId: c.cardId });
        emit(s, 'ko', p, { cardId: c.cardId, detail: 'damage' });
      }
    });
  }
  if (!s.winner && !s.pendingChoice && !s.resolvingSupport) {
    for (const p of PLAYERS) if (s.players[p].deck.length === 0) {
      s.winner = opponentOf(p); s.winReason = 'deck_out'; emit(s, 'deck_out', p); emit(s, 'win', s.winner);
      return;
    }
  }
}

/** Move a card instance into a player's Exclusion Area (除外エリア). */
export function excludeCard(s: GameState, p: PlayerId, card: CardInstance, detail?: string): void {
  s.players[p].exclusion.push({ uid: card.uid, cardId: card.cardId });
  emit(s, 'exclude', p, { cardId: card.cardId, ...(detail ? { detail } : {}) });
}

function rpsWinner(p1: RpsChoice, p2: RpsChoice): PlayerId | null {
  if (p1 === p2) return null;
  if ((p1 === 'rock' && p2 === 'scissors') || (p1 === 'scissors' && p2 === 'paper') || (p1 === 'paper' && p2 === 'rock')) return 'p1';
  return 'p2';
}

export function canAct(s: GameState, p: PlayerId): boolean {
  if (s.winner || s.pendingChoice) return false;
  if (s.rps) return s.rps.winner ? s.rps.winner === p : !s.rps.picks[p];
  if (s.awaitingMulligan) return s.awaitingMulligan === p;
  if (s.step === 'counter') return s.priority === p;
  return s.activePlayer === p && s.phase === 'main';
}
/** Who must act next (null when the game is over). */
export function deciderOf(s: GameState): PlayerId | null {
  if (s.winner) return null;
  if (s.pendingChoice) return s.pendingChoice.player;
  if (s.rps) {
    if (s.rps.winner) return s.rps.winner;
    if (!s.rps.picks.p1) return 'p1';
    if (!s.rps.picks.p2) return 'p2';
    return null;
  }
  if (s.awaitingMulligan) return s.awaitingMulligan;
  if (s.step === 'counter') return s.priority;
  return s.activePlayer;
}

// ---------- choices ----------
function queueChoice(s: GameState, c: PendingChoice) {
  if (c.options.length === 0) return;
  if (s.pendingChoice) { s.queuedChoices.push(c); return; }
  if (c.options.length === 1 && !c.cancellable && !c.alwaysAsk) { s.pendingChoice = c; applyChoice(s, c, c.options[0]); dequeueChoice(s); return; }
  s.pendingChoice = c;
  emit(s, 'choice_requested', c.player, { cardId: c.source, detail: c.effect });
}
function dequeueChoice(s: GameState) {
  if (s.pendingChoice || s.queuedChoices.length === 0) return;
  const [next, ...rest] = s.queuedChoices;
  s.queuedChoices = rest;
  queueChoice(s, next);
}
const choice = (effect: PendingChoice['effect'], source: string, player: PlayerId, options: ChoiceOption[], cancellable: boolean, alwaysAsk = false, remaining = 0): PendingChoice =>
  ({ effect, source, player, options, cancellable, alwaysAsk, remaining, taken: [] });

function applyChoice(s: GameState, c: PendingChoice, opt: ChoiceOption) {
  s.pendingChoice = null;
  const p = c.player;
  switch (c.effect) {
    case 'leaderBoost': {
      const f = findCharacter(s, opt.key);
      if (f) { f.ch.powerBonus += 3; emit(s, 'power_change', p, { cardId: f.ch.cardId, amount: 3, detail: 'leaderBoost' }); }
      return;
    }
    case 'leaderPutBack': {
      const pl = s.players[p]; const i = pl.hand.findIndex((h) => h.uid === opt.key);
      if (i < 0) return;
      const [card] = pl.hand.splice(i, 1); pl.deck.unshift(card); pl.leaderUsedThisTurn = true;
      if (RULES.leaderEffectRestsLeader) pl.leaderRested = true;
      emit(s, 'leader_effect', p, { cardId: pl.leaderId, detail: 'putBack' });
      return;
    }
    case 'reviveFromTrash': {
      const pl = s.players[p]; const i = pl.trash.findIndex((t) => t.uid === opt.key);
      if (i < 0) return;
      const slot = nextSlot(s, p);
      if (slot === null || pl.characters[slot]) return;
      const [card] = pl.trash.splice(i, 1);
      pl.characters[slot] = newCharacter(card.uid, card.cardId, s.turn);
      emit(s, 'summon', p, { cardId: card.cardId, detail: 'fromTrash' });
      runOnSummon(s, p, slot);
      return;
    }
    case 'freezeTarget': {
      const fx = effectsOf(c.source, s.ruleset).onSummon;
      if (fx?.kind === 'freezeTarget' && fx.trait) {
        const top = s.players[p].deck[0];
        emit(s, 'reveal', p, { cardId: top?.cardId });
        if (!top || !cardOf(top, s.ruleset).traits.includes(fx.trait)) { emit(s, 'support_no_effect', p, { cardId: c.source, detail: 'revealNoMatch' }); return; }
      }
      if (opt.zone === 'leader') {
        const owner = s.players[opt.owner]; owner.leaderCannotAttackUntilTurn = s.turn + 1;
        emit(s, 'freeze', p, { cardId: c.source, targetCardId: owner.leaderId });
        return;
      }
      const f = findCharacter(s, opt.key);
      if (f) { f.ch.cannotAttackUntilTurn = s.turn + 1; emit(s, 'freeze', p, { cardId: c.source, targetCardId: f.ch.cardId }); }
      return;
    }
    case 'koTarget': {
      koByEffect(s, p, opt.key);
      if (c.remaining <= 0) return;
      const taken = [...c.taken, opt.key];
      const rest = targetableBySupport(s, p).filter((o) => !taken.includes(o.key));
      queueChoice(s, { ...c, options: rest, cancellable: true, remaining: c.remaining - 1, taken });
      return;
    }
    case 'searchSummon': {
      const pl = s.players[p];
      const slot = nextSlot(s, p);
      if (slot === null || pl.characters[slot]) return;
      const zone = opt.zone === 'deck' ? pl.deck : pl.trash;
      const i = zone.findIndex((x) => x.uid === opt.key);
      if (i < 0) return;
      const [card] = zone.splice(i, 1);
      const ch = newCharacter(card.uid, card.cardId, s.turn);
      const onSummon = effectsOf(c.source, s.ruleset).onSummon;
      const negated = onSummon?.kind === 'searchSummonNegated';
      if (negated) ch.effectsNegated = true;
      pl.characters[slot] = ch;
      emit(s, 'summon', p, { cardId: card.cardId, detail: (negated ? 'negated:' : 'from:') + opt.zone });
      if (!negated) runOnSummon(s, p, slot);
      return;
    }
    case 'scryTop': {
      const pl = s.players[p];
      if (opt.key === 'bottom' && pl.deck.length > 1) {
        const [card] = pl.deck.splice(0, 1);
        pl.deck.push(card);
      }
      emit(s, 'scry', p, { cardId: opt.cardId, detail: opt.key === 'bottom' ? 'bottom' : 'top' });
      return;
    }
  }
}

function resolveChoice(s: GameState, p: PlayerId, key: string | null): boolean {
  const c = s.pendingChoice;
  if (!c || c.player !== p) return false;
  if (key === null) {
    if (!c.cancellable) return false;
    s.pendingChoice = null; emit(s, 'choice_cancelled', p, { cardId: c.source }); dequeueChoice(s);
    return true;
  }
  const opt = c.options.find((o) => o.key === key);
  if (!opt) return false;
  applyChoice(s, c, opt);
  dequeueChoice(s);
  return true;
}

// ---------- K.O. / bounce ----------
function koByEffect(s: GameState, acting: PlayerId, uid: string) {
  const f = findCharacter(s, uid);
  if (!f || isImmune(s, f.ch, acting, f.owner)) return;
  s.players[f.owner].characters[f.index] = null;
  s.players[f.owner].trash.push({ uid: f.ch.uid, cardId: f.ch.cardId });
  emit(s, 'ko', f.owner, { cardId: f.ch.cardId, detail: 'effect' });
}
function bounce(s: GameState, acting: PlayerId, uid: string) {
  const f = findCharacter(s, uid);
  if (!f || isImmune(s, f.ch, acting, f.owner)) return;
  s.players[f.owner].characters[f.index] = null;
  s.players[f.owner].hand.push({ uid: f.ch.uid, cardId: f.ch.cardId });
  emit(s, 'bounce', f.owner, { cardId: f.ch.cardId });
}

// ---------- triggered abilities ----------
function revealSummon(s: GameState, p: PlayerId, source: string, pred: (c: CardData) => boolean) {
  const pl = s.players[p]; const top = pl.deck[0];
  emit(s, 'reveal', p, { cardId: top?.cardId, detail: source });
  if (!top || !pred(cardOf(top, s.ruleset))) { emit(s, 'support_no_effect', p, { cardId: source, detail: 'revealNoMatch' }); return; }
  const slot = nextSlot(s, p);
  if (slot === null || pl.characters[slot]) return;
  const card = pl.deck.shift()!;
  pl.characters[slot] = newCharacter(card.uid, card.cardId, s.turn);
  emit(s, 'summon', p, { cardId: card.cardId, detail: 'reveal:' + source });
  runOnSummon(s, p, slot);
}

function runOnSummon(s: GameState, p: PlayerId, slot: number) {
  const pl = s.players[p]; const ch = pl.characters[slot];
  if (!ch || ch.effectsNegated) return;
  const fx = effectsOf(ch.cardId, s.ruleset).onSummon;
  if (!fx) return;
  const src = ch.cardId;
  switch (fx.kind) {
    case 'freezeTarget': {
      const leaders: ChoiceOption[] = PLAYERS.map((o) => ({ key: leaderKey(o), zone: 'leader', owner: o, cardId: s.players[o].leaderId }));
      queueChoice(s, choice('freezeTarget', src, p, [...leaders, ...boardOptions(s, PLAYERS)], false));
      return;
    }
    case 'reviveFromTrash': {
      if (!hasCharacterRoom(s, p)) return;
      const opts = pl.trash.filter((t) => { const c = cardOf(t, s.ruleset); return c.type === 'character' && fx.names.includes(c.name.en ?? ''); })
        .map((t): ChoiceOption => ({ key: t.uid, zone: 'trash', owner: p, cardId: t.cardId }));
      queueChoice(s, choice('reviveFromTrash', src, p, opts, false));
      return;
    }
    case 'koTarget': {
      queueChoice(s, choice('koTarget', src, p, targetableBySupport(s, p), false, true, 0));
      return;
    }
    case 'searchSummonNegated': {
      if (!hasCharacterRoom(s, p)) return;
      const ok = (x: CardInstance) => {
        const c = cardOf(x, s.ruleset);
        if (c.type !== 'character' && c.type !== 'ex_character') return false;
        if (fx.cardIds) return fx.cardIds.includes(c.id);
        return !!fx.names && fx.names.includes(c.name.en ?? '');
      };
      const opts: ChoiceOption[] = [
        ...pl.deck.filter(ok).map((x): ChoiceOption => ({ key: x.uid, zone: 'deck', owner: p, cardId: x.cardId })),
        ...pl.trash.filter(ok).map((x): ChoiceOption => ({ key: x.uid, zone: 'trash', owner: p, cardId: x.cardId })),
      ];
      queueChoice(s, choice('searchSummon', src, p, opts, true));
      return;
    }
    case 'searchSummon': {
      if (!hasCharacterRoom(s, p)) return;
      const ok = (x: CardInstance) => {
        const c = cardOf(x, s.ruleset);
        return c.type === 'character' && fx.names.includes(c.name.en ?? '');
      };
      const opts: ChoiceOption[] = [
        ...pl.deck.filter(ok).map((x): ChoiceOption => ({ key: x.uid, zone: 'deck', owner: p, cardId: x.cardId })),
        ...pl.trash.filter(ok).map((x): ChoiceOption => ({ key: x.uid, zone: 'trash', owner: p, cardId: x.cardId })),
      ];
      queueChoice(s, choice('searchSummon', src, p, opts, true));
      return;
    }
    case 'revealSummon':
      revealSummon(s, p, src, (c) => c.type === 'character');
      return;
  }
}

function runWhenAttacking(s: GameState, p: PlayerId, uid: string) {
  const ch = s.players[p].characters.find((c) => c?.uid === uid);
  if (!ch || ch.effectsNegated) return;
  const fx = effectsOf(ch.cardId, s.ruleset).whenAttacking;
  if (!fx) return;
  revealSummon(s, p, ch.cardId, (c) => c.type === 'character' && (fx.names.includes(c.name.en ?? '') || fx.traits.some((t) => c.traits.includes(t))));
}

// ---------- Support: timing, activation, chain ----------
export function supportBlock(s: GameState, p: PlayerId, inst: CardInstance, ignorePriority = false): BlockReason | null {
  const card = cardOf(inst, s.ruleset); const fx = effectsOf(inst.cardId, s.ruleset).support;
  if (!card.support || !fx) return 'conditionUnmet';
  const kind = card.support.timingKind;
  const attackPending = s.step === 'counter' && s.pendingAttack !== null;
  const windowOpen = s.step === 'counter' || s.chain.length > 0;
  const isDefender = opponentOf(s.pendingAttack?.attacker ?? p) === p;
  if (!ignorePriority && s.step === 'counter' && s.priority !== null && s.priority !== p) return 'timing';
  if (kind === 'counter') { if (!attackPending || !isDefender) return 'timing'; }
  else if (kind === 'main') { if (attackPending || s.activePlayer !== p || s.phase !== 'main') return 'timing'; }
  else if (kind === 'quick') { if (!(!windowOpen && s.activePlayer === p && s.phase === 'main') && !windowOpen) return 'timing'; }
  else if (kind === 'response') { if (s.chain.length === 0) return 'timing'; }
  else return 'timing';
  if (faceUpChakra(s.players[p]) < card.support.cost) return 'noChakra';
  if (fx.ops.some((o) => o.op === 'summonSelf') && !hasCharacterRoom(s, p)) return 'noSlot';
  if (fx.target && !fx.target.upTo && supportTargetOptions(s, fx.target).length === 0) return 'noTarget';
  return null;
}
export function slotSupportBlock(s: GameState, p: PlayerId, slot: number, ignorePriority = false): BlockReason | null {
  const x = s.players[p].supports[slot];
  if (!x) return 'conditionUnmet';
  return x.revealed ? 'alreadyUsed' : supportBlock(s, p, x, ignorePriority);
}
export function handSupportBlock(s: GameState, p: PlayerId, handUid: string, ignorePriority = false): BlockReason | null {
  if (!RULES.supportFromHandOnYourTurn) return 'timing';
  const inst = s.players[p].hand.find((h) => h.uid === handUid);
  if (!inst || !cardOf(inst, s.ruleset).support) return 'conditionUnmet';
  if (s.activePlayer !== p) return 'timing';
  if (RULES.supportFromHandNeedsSlot && freeSupportSlot(s, p) === null) return 'noSlot';
  return supportBlock(s, p, inst, ignorePriority);
}
function hasActivatableSupport(s: GameState, p: PlayerId): boolean {
  const pl = s.players[p];
  return pl.supports.some((x, i) => x !== null && slotSupportBlock(s, p, i, true) === null) || pl.hand.some((h) => handSupportBlock(s, p, h.uid, true) === null);
}
function hasResponseSupport(s: GameState, p: PlayerId): boolean {
  if (s.chain.length === 0) return false;
  const pl = s.players[p];
  const isResp = (x: CardInstance) => cardOf(x, s.ruleset).support?.timingKind === 'response';
  return pl.supports.some((x, i) => x !== null && isResp(x) && slotSupportBlock(s, p, i, true) === null)
    || pl.hand.some((h) => isResp(h) && handSupportBlock(s, p, h.uid, true) === null);
}
/** Who receives priority after player r acts in a window (simulator nextPriority). */
function nextPriority(s: GameState, r: PlayerId): PlayerId | null {
  const t = opponentOf(r);
  if (s.activePlayer === t || s.players[t].supports.some((x) => x !== null)) return t;
  if ((s.step === 'counter' && hasActivatableSupport(s, r)) || (s.chain.length > 0 && hasResponseSupport(s, r))) return r;
  return null;
}
function afterChainAdd(s: GameState, r: PlayerId) {
  const t = nextPriority(s, r);
  if (t) { s.step = 'counter'; s.priority = t; return; }
  s.priority = null;
  resolveChain(s);
}

function validTargets(s: GameState, spec: TargetSpec | undefined, targets: string[] | undefined): boolean {
  const t = targets ?? [];
  if (!spec) return t.length === 0;
  const opts = supportTargetOptions(s, spec).map((o) => o.key);
  if (new Set(t).size !== t.length || t.some((k) => !opts.includes(k)) || t.length > spec.count) return false;
  if (!spec.upTo && t.length !== Math.min(spec.count, opts.length)) return false;
  return true;
}

function payChakra(pl: PlayerState, n: number): boolean {
  if (faceUpChakra(pl) < n) return false;
  let left = n;
  for (const c of pl.chakra) { if (left === 0) break; if (c.faceUp) { c.faceUp = false; left -= 1; } }
  return true;
}

function clearSupportSlot(s: GameState, p: PlayerId, uid: string) {
  const sl = s.players[p].supports;
  for (let i = 0; i < sl.length; i += 1) if (sl[i]?.uid === uid) sl[i] = null;
}
function finishLink(s: GameState, link: ChainLink, keepsCard: boolean) {
  clearSupportSlot(s, link.player, link.uid);
  if (!keepsCard) s.players[link.player].trash.push({ uid: link.uid, cardId: link.cardId });
}

function summonSelf(s: GameState, p: PlayerId, link: ChainLink): boolean {
  const slot = placeCharacter(s, p, link);
  if (slot === null) return false;
  emit(s, 'summon', p, { cardId: link.cardId, detail: 'support' });
  runOnSummon(s, p, slot);
  return true;
}

function runSupport(s: GameState, a: PlayerId, link: ChainLink): { keepsCard: boolean } {
  const fx = effectsOf(link.cardId, s.ruleset).support;
  if (!fx) return { keepsCard: false };
  emit(s, 'chain_resolve', a, { cardId: link.cardId, detail: cardOf(link, s.ruleset).support?.name.en ?? '' });
  let keepsCard = false;
  for (const op of fx.ops) {
    switch (op.op) {
      case 'negateTop': {
        const top = s.chain[s.chain.length - 1];
        if (top) {
          s.chain = s.chain.slice(0, -1);
          clearSupportSlot(s, top.player, top.uid);
          s.players[top.player].trash.push({ uid: top.uid, cardId: top.cardId });
          emit(s, 'negate', a, { cardId: link.cardId, targetCardId: top.cardId });
        }
        break;
      }
      case 'loseLife': {
        const pl = s.players[a]; pl.life = Math.max(0, pl.life - op.amount);
        emit(s, 'life_change', a, { cardId: link.cardId, amount: -op.amount });
        if (pl.life === 0 && !s.winner) { s.winner = opponentOf(a); s.winReason = 'self_damage'; emit(s, 'win', s.winner); }
        break;
      }
      case 'chakraLock': {
        const until = s.turn + (s.activePlayer === a ? 2 : 1);
        s.players[a].chakraLockedUntilTurn = until + 1;
        emit(s, 'chakra_lock', a, { cardId: link.cardId, amount: until });
        break;
      }
      case 'interruptAttack': {
        const pa = s.pendingAttack;
        if (s.step !== 'counter' || !pa) break;
        if (pa.attackerKind === 'character') {
          const f = findCharacter(s, pa.attackerUid);
          if (f && isImmune(s, f.ch, a, f.owner)) { emit(s, 'support_no_effect', a, { cardId: link.cardId }); break; }
        }
        // interruptedAttackUsesAttacker: the attacker stays rested / its attack is spent
        s.pendingAttack = null;
        emit(s, 'attack_interrupted', a, { cardId: link.cardId });
        break;
      }
      case 'gainLife':
        s.players[a].life += op.amount;
        emit(s, 'life_change', a, { cardId: link.cardId, amount: op.amount });
        break;
      case 'doublePower':
      case 'supportImmune': {
        const f = link.targets?.[0] ? findCharacter(s, link.targets[0]) : null;
        if (!f || isImmune(s, f.ch, a, f.owner)) { emit(s, 'support_no_effect', a, { cardId: link.cardId }); break; }
        if (op.op === 'doublePower') { f.ch.powerDoubledUntilTurn = s.turn; emit(s, 'power_change', a, { cardId: f.ch.cardId, detail: 'doubled' }); }
        else { f.ch.supportImmuneUntilTurn = s.turn; f.ch.supportImmuneFrom = opponentOf(a); emit(s, 'support_immune', a, { cardId: f.ch.cardId }); }
        break;
      }
      case 'summonSelf':
        keepsCard = summonSelf(s, a, link);
        break;
      case 'scryTop': {
        const top = s.players[a].deck[0];
        if (!top) break;
        const opts: ChoiceOption[] = [
          { key: 'top', zone: 'deck', owner: a, cardId: top.cardId },
          { key: 'bottom', zone: 'deck', owner: a, cardId: top.cardId },
        ];
        queueChoice(s, choice('scryTop', link.cardId, a, opts, false, true));
        break;
      }
      case 'koAll':
        for (const p of PLAYERS) s.players[p].characters.forEach((c, i) => {
          if (!c || isImmune(s, c, a, p)) return;
          s.players[p].characters[i] = null; s.players[p].trash.push({ uid: c.uid, cardId: c.cardId });
          emit(s, 'ko', p, { cardId: c.cardId, detail: 'koAll' });
        });
        break;
      case 'koTargets':
        for (const t of link.targets ?? []) {
          if (!findCharacter(s, t)) { emit(s, 'support_no_effect', a, { cardId: link.cardId }); continue; }
          koByEffect(s, a, t);
        }
        break;
      case 'bounceTarget': {
        const t = link.targets?.[0];
        if (t && findCharacter(s, t)) bounce(s, a, t); else emit(s, 'support_no_effect', a, { cardId: link.cardId });
        break;
      }
    }
  }
  return { keepsCard };
}

function resolveChain(s: GameState) {
  while (s.chain.length > 0) {
    const link = s.chain[s.chain.length - 1];
    s.chain = s.chain.slice(0, -1);
    s.resolvingSupport = { ...link, keepsCard: false };
    const res = runSupport(s, link.player, link);
    if (s.pendingChoice) { s.resolvingSupport = { ...link, keepsCard: res.keepsCard }; checkState(s); return; }
    s.resolvingSupport = null;
    finishLink(s, link, res.keepsCard);
    checkState(s);
  }
  s.priority = null; s.consecutivePasses = 0;
  if (s.pendingAttack) { s.step = 'normal'; resolveAttack(s); return; }
  s.step = 'normal';
}

function openSummonWindow(s: GameState, r: PlayerId) {
  if (!RULES.summonOpensSupportWindow || s.step === 'counter' || s.chain.length > 0 || s.pendingAttack) return;
  s.step = 'counter'; s.priority = opponentOf(r); s.consecutivePasses = 0;
}
function owedSummonWindow(s: GameState, r: PlayerId) {
  if (s.pendingChoice || s.queuedChoices.length > 0) { s.owedSummonWindow = r; return; }
  s.owedSummonWindow = null; openSummonWindow(s, r);
}
function flushOwedWindow(s: GameState) {
  const r = s.owedSummonWindow;
  if (!r || s.pendingChoice || s.queuedChoices.length > 0) return;
  s.owedSummonWindow = null;
  if (!s.winner) openSummonWindow(s, r);
}

// ---------- combat ----------
function hasRush(ch: CharacterState, turn: number, ruleset: Ruleset = 'gencon26'): boolean {
  if (ch.rushUntilTurn >= turn) return true;
  if (ch.effectsNegated) return false;
  const fx = effectsOf(ch.cardId, ruleset);
  return !!fx.rush || (fx.rushIfPowerAtLeast !== undefined && characterPower(ch, turn, ruleset) >= fx.rushIfPowerAtLeast);
}
export function characterAttackBlock(s: GameState, p: PlayerId, uid: string): BlockReason | null {
  if (!canAct(s, p) || s.step === 'counter' || s.activePlayer !== p) return 'notYourTurn';
  if (RULES.noAttackOnFirstTurn && s.turn <= 2) return 'tooEarly';
  const f = findCharacter(s, uid);
  if (!f || f.owner !== p) return 'notYourTurn';
  const ch = f.ch;
  if (ch.rested) return 'rested';
  if (ch.summonedOnTurn === s.turn && !hasRush(ch, s.turn, s.ruleset)) return 'summoningSickness';
  if (ch.attacksUsed >= RULES.attacksPerCharacter) return 'noAttackLeft';
  if (s.turn <= ch.cannotAttackUntilTurn) return 'frozen';
  return null;
}
export function leaderAttackBlock(s: GameState, p: PlayerId): BlockReason | null {
  if (!RULES.leaderCanAttack) return 'noAttackLeft';
  if (!canAct(s, p) || s.step === 'counter' || s.activePlayer !== p) return 'notYourTurn';
  if (RULES.noAttackOnFirstTurn && s.turn <= 2) return 'tooEarly';
  const pl = s.players[p];
  if (pl.leaderRested) return 'rested';
  if (pl.leaderAttacksUsed >= RULES.leaderAttacksPerTurn) return 'noAttackLeft';
  if (s.turn <= pl.leaderCannotAttackUntilTurn) return 'frozen';
  return null;
}
export function canBeAttacked(s: GameState, uid: string): boolean {
  const f = findCharacter(s, uid);
  return !!f && (RULES.canAttackStandingCharacter || f.ch.rested);
}

function resolveAttack(s: GameState) {
  const a = s.pendingAttack;
  if (!a) return;
  s.pendingAttack = null;
  let dmg = 0, pow = 0, src = '';
  if (a.attackerKind === 'leader') {
    const l = requireCardForRuleset(s.players[a.attacker].leaderId, s.ruleset);
    dmg = l.stats.damage ?? 0; pow = l.stats.power ?? 0; src = l.id;
  } else {
    const f = findCharacter(s, a.attackerUid);
    if (!f) return; // attacker left the field: attack fizzles
    dmg = characterDamage(f.ch, s.ruleset); pow = characterPower(f.ch, s.turn, s.ruleset); src = f.ch.cardId;
  }
  if (a.targetKind === 'leader') {
    const d = opponentOf(a.attacker); const def = s.players[d];
    const amount = RULES.damageToLeaderUses === 'damage' ? dmg : pow;
    def.life = Math.max(0, def.life - amount);
    emit(s, 'damage', a.attacker, { cardId: src, targetCardId: def.leaderId, amount, detail: 'leader' });
    emit(s, 'life_change', d, { cardId: def.leaderId, amount: -amount });
    if (def.life === 0 && !s.winner) { s.winner = a.attacker; s.winReason = 'life'; emit(s, 'win', a.attacker); }
    return;
  }
  const t = findCharacter(s, a.targetUid ?? '');
  if (!t) return;
  const amount = RULES.damageToCharacterUses === 'power' ? pow : dmg;
  t.ch.damage += amount;
  emit(s, 'damage', a.attacker, { cardId: src, targetCardId: t.ch.cardId, amount, detail: 'character' });
  checkState(s);
}

// ---------- leader / character abilities ----------
export function leaderEffectBlock(s: GameState, p: PlayerId): BlockReason | null {
  const pl = s.players[p];
  const fx = effectsOf(pl.leaderId, s.ruleset).leader;
  if (!fx) return 'conditionUnmet';
  if (fx.oncePerTurn && pl.leaderUsedThisTurn) return 'alreadyUsed';
  if (fx.kind === 'chakraBoost') {
    if (faceUpChakra(pl) === 0) return 'noChakra';
    if (boardOptions(s, PLAYERS).length === 0) return 'noTarget';
  }
  if (fx.kind === 'readySummon' && faceUpChakra(pl) === 0) return 'noChakra'; // cost must be payable; the <=1 Character check is resolved on use
  return null;
}
function runLeaderEffect(s: GameState, p: PlayerId): boolean {
  if (leaderEffectBlock(s, p) !== null) return false;
  const pl = s.players[p]; const fx = effectsOf(pl.leaderId, s.ruleset).leader!;
  if (fx.kind === 'chakraBoost') {
    const c = pl.chakra.find((x) => x.faceUp)!;
    c.faceUp = false; pl.leaderUsedThisTurn = true;
    if (RULES.leaderEffectRestsLeader) pl.leaderRested = true;
    emit(s, 'leader_effect', p, { cardId: pl.leaderId, detail: 'chakraBoost' });
    queueChoice(s, choice('leaderBoost', pl.leaderId, p, boardOptions(s, PLAYERS), true));
    return true;
  }
  if (fx.kind === 'readySummon') {
    pl.chakra.find((x) => x.faceUp)!.faceUp = false; pl.leaderUsedThisTurn = true;
    if (RULES.leaderEffectRestsLeader) pl.leaderRested = true;
    emit(s, 'leader_effect', p, { cardId: pl.leaderId, detail: 'readySummon' });
    if (pl.characters.filter(Boolean).length <= fx.maxCharacters) {
      pl.summonRested = false; pl.summonsUsedThisTurn = 0; // Summon card active again: another normal summon this turn
    }
    return true;
  }
  const top = pl.deck.shift();
  if (top) { pl.hand.push(top); emit(s, 'draw', p, { amount: 1, detail: 'leader' }); }
  emit(s, 'leader_effect', p, { cardId: pl.leaderId, detail: 'drawPutBack' });
  const opts = pl.hand.map((h): ChoiceOption => ({ key: h.uid, zone: 'hand', owner: p, cardId: h.cardId }));
  if (opts.length === 0) { pl.leaderUsedThisTurn = true; if (RULES.leaderEffectRestsLeader) pl.leaderRested = true; }
  else queueChoice(s, choice('leaderPutBack', pl.leaderId, p, opts, false));
  return true;
}

export function characterAbilityBlock(s: GameState, p: PlayerId, uid: string): BlockReason | null {
  const pl = s.players[p];
  const ch = pl.characters.find((c) => c?.uid === uid);
  const fx = ch ? effectsOf(ch.cardId, s.ruleset).activateMain : undefined;
  if (!ch || ch.effectsNegated || !fx) return 'conditionUnmet';
  if (fx.oncePerTurn && ch.activatedThisTurn) return 'alreadyUsed';
  const names = pl.characters.filter(Boolean).map((c) => cardOf(c!, s.ruleset).name.en ?? '');
  return fx.requires.every((n) => names.includes(n)) ? null : 'conditionUnmet';
}
function runCharacterAbility(s: GameState, p: PlayerId, uid: string) {
  const pl = s.players[p];
  const ch = pl.characters.find((c) => c?.uid === uid)!;
  const fx = effectsOf(ch.cardId, s.ruleset).activateMain!;
  ch.activatedThisTurn = true;
  emit(s, 'character_ability', p, { cardId: ch.cardId, detail: fx.kind });
  for (const c of pl.characters) {
    if (!c || !fx.names.includes(cardOf(c, s.ruleset).name.en ?? '')) continue;
    c.powerBonus += fx.power; c.damageBonus += fx.damage; c.rushUntilTurn = s.turn;
    emit(s, 'power_change', p, { cardId: c.cardId, amount: fx.power, detail: 'teamBoost' });
  }
}

export function recoveryBlock(s: GameState, p: PlayerId): BlockReason | null {
  if (!canAct(s, p) || s.step === 'counter' || s.activePlayer !== p) return 'notYourTurn';
  if (!effectsOf(s.players[p].leaderId, s.ruleset).recovery) return 'conditionUnmet';
  if (s.turn < RULES.recoveryFromTurn) return 'tooEarly';
  if (s.players[p].leaderRested) return 'rested';
  if (s.turn < s.players[p].chakraLockedUntilTurn) return 'chakraLocked';
  return null;
}

// ---------- EX summon requirements ----------
function meets(s: GameState, ch: CharacterState, r: SummonRequirement): boolean {
  if (r.minPower !== undefined && characterPower(ch, s.turn, s.ruleset) < r.minPower) return false;
  if (r.trait !== undefined && !cardOf(ch, s.ruleset).traits.includes(r.trait)) return false;
  return true;
}
/** Exact-match check: each requirement gets a distinct payment Character (backtracking). */
export function paymentSatisfies(s: GameState, p: PlayerId, reqs: SummonRequirement[], payment: string[]): boolean {
  if (payment.length !== reqs.length || new Set(payment).size !== payment.length) return false;
  const chars = payment.map((uid) => s.players[p].characters.find((c) => c?.uid === uid) ?? null);
  if (chars.some((c) => !c)) return false;
  const used = new Array(chars.length).fill(false);
  const go = (i: number): boolean => {
    if (i === reqs.length) return true;
    for (let j = 0; j < chars.length; j += 1) {
      if (used[j] || !meets(s, chars[j]!, reqs[i])) continue;
      used[j] = true; if (go(i + 1)) return true; used[j] = false;
    }
    return false;
  };
  return go(0);
}
function combinations<T>(arr: T[], k: number): T[][] {
  if (k === 0) return [[]];
  const out: T[][] = [];
  arr.forEach((x, i) => { for (const rest of combinations(arr.slice(i + 1), k - 1)) out.push([x, ...rest]); });
  return out;
}
export function exPaymentOptions(s: GameState, p: PlayerId, cardId: string): string[][] {
  const reqs = effectsOf(cardId, s.ruleset).summonRequirements;
  if (!reqs || reqs.length === 0) return [];
  const uids = s.players[p].characters.filter(Boolean).map((c) => c!.uid);
  return combinations(uids, reqs.length).filter((pay) => paymentSatisfies(s, p, reqs, pay));
}

// ---------- applyAction ----------
const mainGate = (s: GameState, p: PlayerId) => canAct(s, p) && s.step !== 'counter' && !s.rps && !s.awaitingMulligan;

/** Pure transition: returns a NEW state, or the SAME reference when the action is illegal. */
export function applyAction(state: GameState, action: Action): GameState {
  if (state.winner) return state;
  if (state.pendingChoice && action.type !== 'RESOLVE_CHOICE') return state;
  const s = cloneState(state);
  const p = action.player;
  const pl = s.players[p];
  switch (action.type) {
    case 'RPS_PICK': {
      if (!s.rps || s.rps.winner || s.rps.picks[p]) return state;
      if (action.choice !== 'rock' && action.choice !== 'paper' && action.choice !== 'scissors') return state;
      s.rps.picks[p] = action.choice;
      const p1c = s.rps.picks.p1;
      const p2c = s.rps.picks.p2;
      if (p1c && p2c && p1c !== 'hidden' && p2c !== 'hidden') {
        s.rps.lastPicks = { p1: p1c, p2: p2c };
        s.rps.picks = {};
        const win = rpsWinner(p1c, p2c);
        if (!win) {
          s.rps.round += 1;
          emit(s, 'rps_tie', 'system', { detail: p1c });
        } else {
          s.rps.winner = win;
          emit(s, 'rps_win', win, { detail: p1c + '_vs_' + p2c });
        }
      }
      return s;
    }
    case 'CHOOSE_TURN_ORDER': {
      if (!s.rps || s.rps.winner !== p) return state;
      if (action.first !== 'p1' && action.first !== 'p2') return state;
      const first = action.first;
      const second = opponentOf(first);
      s.activePlayer = first;
      s.rps = null;
      s.players[second].life += RULES.secondPlayerLifeBonus;
      s.players[second].maxLife += RULES.secondPlayerLifeBonus;
      emit(s, 'turn_order_chosen', p, { detail: first });
      s.awaitingMulligan = RULES.mulliganForBothPlayers ? first : (RULES.mulliganForSecondPlayer ? second : null);
      if (!s.awaitingMulligan) startTurn(s);
      return s;
    }
    case 'MULLIGAN': {
      if (s.awaitingMulligan !== p) return state;
      if (action.keep) emit(s, 'keep_hand', p);
      else {
        const sh = shuffle([...pl.hand, ...pl.deck], s.rng);
        pl.deck = sh.items; s.rng = sh.seed; pl.hand = [];
        for (let i = 0; i < RULES.openingHand; i += 1) { const c = pl.deck.shift(); if (c) pl.hand.push(c); }
        emit(s, 'mulligan', p);
      }
      pl.mulliganDone = true;
      const other = opponentOf(p);
      if (RULES.mulliganForBothPlayers && !s.players[other].mulliganDone) {
        s.awaitingMulligan = other;
      } else {
        s.awaitingMulligan = null;
        startTurn(s);
      }
      return s;
    }
    case 'SUMMON': {
      if (!mainGate(s, p)) return state;
      const i = pl.hand.findIndex((h) => h.uid === action.handUid);
      if (i < 0) return state;
      const inst = pl.hand[i]; const card = cardOf(inst, s.ruleset);
      if (card.type !== 'character' || effectsOf(card.id, s.ruleset).cannotNormalSummon) return state;
      if (pl.summonsUsedThisTurn >= RULES.normalSummonsPerTurn) return state;
      const slot = nextSlot(s, p);
      if (slot === null) return state;
      pl.summonsUsedThisTurn += 1; pl.summonRested = true; pl.hand.splice(i, 1);
      pl.characters[slot] = newCharacter(inst.uid, inst.cardId, s.turn);
      emit(s, 'summon', p, { cardId: inst.cardId, detail: 'normal' });
      runOnSummon(s, p, slot); checkState(s); owedSummonWindow(s, p);
      return s;
    }
    case 'SUMMON_EX': {
      if (!mainGate(s, p)) return state;
      const i = pl.hand.findIndex((h) => h.uid === action.handUid);
      if (i < 0) return state;
      const inst = pl.hand[i]; const card = cardOf(inst, s.ruleset); const reqs = effectsOf(card.id, s.ruleset).summonRequirements;
      if (card.type !== 'ex_character' || !reqs || !paymentSatisfies(s, p, reqs, action.payment)) return state;
      for (const uid of action.payment) {
        const f = findCharacter(s, uid)!;
        pl.characters[f.index] = null; pl.trash.push({ uid: f.ch.uid, cardId: f.ch.cardId });
        emit(s, 'summon_requirement_paid', p, { cardId: f.ch.cardId, targetCardId: card.id });
      }
      const slot = nextSlot(s, p);
      if (slot === null) return state;
      pl.hand.splice(i, 1);
      pl.characters[slot] = newCharacter(inst.uid, inst.cardId, s.turn);
      emit(s, 'ex_summon', p, { cardId: inst.cardId });
      runOnSummon(s, p, slot); checkState(s); owedSummonWindow(s, p);
      return s;
    }
    case 'SET_SUPPORT': {
      if (!mainGate(s, p)) return state;
      const i = pl.hand.findIndex((h) => h.uid === action.handUid);
      if (i < 0 || !cardOf(pl.hand[i], s.ruleset).support) return state;
      const slot = freeSupportSlot(s, p);
      if (slot === null) return state;
      const [inst] = pl.hand.splice(i, 1);
      pl.supports[slot] = { ...inst, revealed: false };
      emit(s, 'set_support', p, { amount: slot + 1 }); // face-down: no cardId leaked
      return s;
    }
    case 'ACTIVATE_SUPPORT':
    case 'ACTIVATE_SUPPORT_FROM_HAND': {
      if (s.rps || s.awaitingMulligan) return state;
      let inst: CardInstance;
      if (action.type === 'ACTIVATE_SUPPORT') {
        if (slotSupportBlock(s, p, action.slot) !== null) return state;
        inst = pl.supports[action.slot]!;
      } else {
        if (handSupportBlock(s, p, action.handUid) !== null) return state;
        inst = pl.hand.find((h) => h.uid === action.handUid)!;
      }
      const card = cardOf(inst, s.ruleset); const fx = effectsOf(card.id, s.ruleset).support!;
      if (!validTargets(s, fx.target, action.targets)) return state;
      if (!payChakra(pl, card.support!.cost)) return state;
      if (action.type === 'ACTIVATE_SUPPORT') pl.supports[action.slot] = { ...inst, revealed: true };
      else {
        pl.hand.splice(pl.hand.findIndex((h) => h.uid === inst.uid), 1);
        const slot = freeSupportSlot(s, p);
        if (slot !== null) pl.supports[slot] = { ...inst, revealed: true };
      }
      s.chain = [...s.chain, { player: p, uid: inst.uid, cardId: inst.cardId, targets: fx.target ? [...(action.targets ?? [])] : undefined }];
      s.consecutivePasses = 0;
      emit(s, 'support_activated', p, { cardId: inst.cardId, amount: s.chain.length, detail: card.support!.name.en ?? '' });
      afterChainAdd(s, p);
      return s;
    }
    case 'ACTIVATE_CHARACTER':
      if (!mainGate(s, p) || characterAbilityBlock(s, p, action.uid) !== null) return state;
      runCharacterAbility(s, p, action.uid);
      return s;
    case 'LEADER_EFFECT':
      if (!mainGate(s, p) || !runLeaderEffect(s, p)) return state;
      checkState(s);
      return s;
    case 'RECOVERY':
      if (recoveryBlock(s, p) !== null) return state;
      pl.leaderRested = true; for (const c of pl.chakra) c.faceUp = true;
      emit(s, 'recovery', p, { cardId: pl.leaderId });
      return s;
    case 'DECLARE_ATTACK': {
      const block = action.attackerKind === 'leader' ? leaderAttackBlock(s, p) : characterAttackBlock(s, p, action.attackerUid);
      if (block !== null) return state;
      if (action.targetKind === 'character') {
        const t = findCharacter(s, action.targetUid ?? '');
        if (!t || t.owner === p || !canBeAttacked(s, action.targetUid ?? '')) return state;
      }
      let attackerCard: string;
      if (action.attackerKind === 'leader') {
        pl.leaderAttacksUsed += 1; if (RULES.attackingRestsAttacker) pl.leaderRested = true; attackerCard = pl.leaderId;
      } else {
        const f = findCharacter(s, action.attackerUid)!;
        f.ch.attacksUsed += 1; if (RULES.attackingRestsAttacker) f.ch.rested = true; attackerCard = f.ch.cardId;
      }
      s.pendingAttack = { attacker: p, attackerKind: action.attackerKind,
        attackerUid: action.attackerKind === 'leader' ? leaderKey(p) : action.attackerUid,
        targetKind: action.targetKind, targetUid: action.targetKind === 'leader' ? null : action.targetUid };
      s.step = 'counter'; s.chain = []; s.consecutivePasses = 0; s.priority = opponentOf(p);
      const targetCardId = action.targetKind === 'leader' ? s.players[opponentOf(p)].leaderId : findCharacter(s, action.targetUid ?? '')!.ch.cardId;
      emit(s, 'attack_declared', p, { cardId: attackerCard, targetCardId, detail: action.targetKind });
      if (action.attackerKind === 'character') { runWhenAttacking(s, p, action.attackerUid); checkState(s); }
      return s;
    }
    case 'PASS': {
      if (s.step !== 'counter' || s.priority !== p) return state;
      s.consecutivePasses += 1;
      emit(s, 'pass', p);
      if (s.chain.length > 0 && s.consecutivePasses < 2) {
        const e = nextPriority(s, p);
        if (e && e !== p) { s.priority = e; return s; }
      }
      s.priority = null;
      resolveChain(s);
      return s;
    }
    case 'RESOLVE_CHOICE': {
      if (!resolveChoice(s, p, action.key)) return state;
      checkState(s);
      if (!s.pendingChoice) {
        if (s.resolvingSupport) {
          const { keepsCard, ...link } = s.resolvingSupport;
          s.resolvingSupport = null; finishLink(s, link, keepsCard); checkState(s);
        }
        if (s.chain.length > 0 || (s.step === 'counter' && s.priority === null)) resolveChain(s);
        flushOwedWindow(s);
      }
      return s;
    }
    case 'END_TURN':
      if (s.activePlayer !== p || s.step === 'counter' || s.rps || s.awaitingMulligan) return state;
      endTurn(s); checkState(s);
      return s;
    default:
      return state;
  }
}

/** applyAction + the events it produced. */
export function step(state: GameState, action: Action): { state: GameState; events: GameEvent[]; ok: boolean } {
  const next = applyAction(state, action);
  return { state: next, events: next === state ? [] : next.events, ok: next !== state };
}

// ---------- legal moves ----------
function targetSets(s: GameState, spec: TargetSpec | undefined): (string[] | undefined)[] {
  if (!spec) return [undefined];
  const keys = supportTargetOptions(s, spec).map((o) => o.key);
  if (!spec.upTo) return combinations(keys, Math.min(spec.count, keys.length));
  const out: string[][] = [];
  for (let k = 0; k <= Math.min(spec.count, keys.length); k += 1) out.push(...combinations(keys, k));
  return out;
}

export function getLegalActions(s: GameState, p: PlayerId): Action[] {
  if (s.winner) return [];
  if (s.rps) {
    if (s.rps.winner) {
      return s.rps.winner === p
        ? [{ type: 'CHOOSE_TURN_ORDER', player: p, first: p }, { type: 'CHOOSE_TURN_ORDER', player: p, first: opponentOf(p) }]
        : [];
    }
    return !s.rps.picks[p]
      ? (['rock', 'paper', 'scissors'] as const).map((choice) => ({ type: 'RPS_PICK', player: p, choice }))
      : [];
  }
  if (deciderOf(s) !== p) return [];
  if (s.pendingChoice) {
    const out: Action[] = s.pendingChoice.options.map((o) => ({ type: 'RESOLVE_CHOICE', player: p, key: o.key }));
    if (s.pendingChoice.cancellable) out.push({ type: 'RESOLVE_CHOICE', player: p, key: null });
    return out;
  }
  if (s.awaitingMulligan) return [{ type: 'MULLIGAN', player: p, keep: true }, { type: 'MULLIGAN', player: p, keep: false }];
  const pl = s.players[p];
  const out: Action[] = [];
  const supportActions = () => {
    pl.supports.forEach((x, slot) => {
      if (x && slotSupportBlock(s, p, slot) === null)
        for (const targets of targetSets(s, effectsOf(x.cardId, s.ruleset).support?.target)) out.push({ type: 'ACTIVATE_SUPPORT', player: p, slot, ...(targets ? { targets } : {}) });
    });
  };
  const seenHand = new Set<string>();
  const handSupport = (h: CardInstance) => {
    if (handSupportBlock(s, p, h.uid) !== null) return;
    for (const targets of targetSets(s, effectsOf(h.cardId, s.ruleset).support?.target)) out.push({ type: 'ACTIVATE_SUPPORT_FROM_HAND', player: p, handUid: h.uid, ...(targets ? { targets } : {}) });
  };
  if (s.step === 'counter') {
    supportActions();
    for (const h of pl.hand) if (!seenHand.has(h.cardId)) { seenHand.add(h.cardId); handSupport(h); }
    out.push({ type: 'PASS', player: p });
    return out;
  }
  if (!canAct(s, p)) return [];
  for (const h of pl.hand) {
    if (seenHand.has(h.cardId)) continue; // identical copies produce identical actions
    seenHand.add(h.cardId);
    const c = cardOf(h, s.ruleset);
    if (hasCharacterRoom(s, p)) {
      if (c.type === 'character' && !effectsOf(c.id, s.ruleset).cannotNormalSummon && pl.summonsUsedThisTurn < RULES.normalSummonsPerTurn)
        out.push({ type: 'SUMMON', player: p, handUid: h.uid });
      if (c.type === 'ex_character') for (const payment of exPaymentOptions(s, p, c.id)) out.push({ type: 'SUMMON_EX', player: p, handUid: h.uid, payment });
    }
    if (c.support) {
      if (freeSupportSlot(s, p) !== null) out.push({ type: 'SET_SUPPORT', player: p, handUid: h.uid });
      handSupport(h);
    }
  }
  supportActions();
  for (const c of pl.characters) if (c && characterAbilityBlock(s, p, c.uid) === null) out.push({ type: 'ACTIVATE_CHARACTER', player: p, uid: c.uid });
  const targets: { targetKind: 'leader' | 'character'; targetUid: string | null }[] = [{ targetKind: 'leader', targetUid: null }];
  for (const c of s.players[opponentOf(p)].characters) if (c && canBeAttacked(s, c.uid)) targets.push({ targetKind: 'character', targetUid: c.uid });
  for (const c of pl.characters) if (c && characterAttackBlock(s, p, c.uid) === null)
    for (const t of targets) out.push({ type: 'DECLARE_ATTACK', player: p, attackerKind: 'character', attackerUid: c.uid, ...t });
  if (leaderAttackBlock(s, p) === null) for (const t of targets) out.push({ type: 'DECLARE_ATTACK', player: p, attackerKind: 'leader', attackerUid: leaderKey(p), ...t });
  if (leaderEffectBlock(s, p) === null) out.push({ type: 'LEADER_EFFECT', player: p });
  if (recoveryBlock(s, p) === null) out.push({ type: 'RECOVERY', player: p });
  out.push({ type: 'END_TURN', player: p });
  return out;
}

/** Replay a match from seed + action list (deterministic). */
export function replay(o: CreateGameOptions, actions: Action[]): GameState {
  let s = createGame(o);
  for (const a of actions) {
    const n = applyAction(s, a);
    if (n === s) throw new Error('Illegal action during replay: ' + JSON.stringify(a));
    s = n;
  }
  return s;
}
