// Character VFX hook points & live-duel whole-card VFX event extraction.
// Pure UI/event logic — reads engine state & events only, never mutates game state.
import { characterDamage, characterHealth, characterPower, type GameEvent, type GameEventType, type GameState, type PlayerId } from '../../../engine';
import { getCardForRuleset } from '../../../data/cards';
import { getCardName, getCardSkillLabel, getCardSkillText, getCardSupportName, getCardSupportText } from '../i18n/cards';

export type VfxKind = 'summon' | 'ex_summon' | 'attack' | 'damage' | 'support' | 'ko' | 'win';
export type CharacterVfx = (kind: VfxKind, event: GameEvent) => void;

const KIND: Partial<Record<GameEventType, VfxKind>> = {
  summon: 'summon', ex_summon: 'ex_summon', attack_declared: 'attack', damage: 'damage',
  support_activated: 'support', negate: 'support', ko: 'ko', win: 'win',
};
const registry = new Map<string, CharacterVfx>();

export function registerCharacterVfx(cardId: string, fx: CharacterVfx): void { registry.set(cardId, fx); }

/** Runs the card's registered VFX (if any) and returns the default feedback kind for the board (null = none). */
export function onCardActionVfx(event: GameEvent): VfxKind | null {
  const kind = KIND[event.type] ?? null;
  if (kind && event.cardId) registry.get(event.cardId)?.(kind, event);
  return kind;
}

export type BattleCue =
  | { key: number; kind: 'hit'; side: PlayerId; amount: number }
  | { key: number; kind: 'chakra'; side: PlayerId };

/** Non-blocking HUD cues for one engine event (attack visuals are handled by Attack Lunge in DuelVfxOverlay). */
export function battleCues(e: GameEvent): BattleCue[] {
  const foe: PlayerId = e.player === 'p1' ? 'p2' : 'p1';
  if (e.type === 'damage' && e.amount) return [{ key: e.seq, kind: 'hit', side: foe, amount: e.amount }];
  // life_change from effects; combat leader damage already arrives as a 'damage' event.
  if (e.type === 'life_change' && e.amount && e.amount < 0 && e.player !== 'system' && e.detail !== 'combat')
    return [{ key: e.seq, kind: 'hit', side: e.player, amount: -e.amount }];
  if (e.type === 'recovery' && e.player !== 'system') return [{ key: e.seq, kind: 'chakra', side: e.player }];
  return [];
}

export type DuelVfxItem =
  | { kind: 'turn_banner'; key: number; mine: boolean; turn: number }
  | { kind: 'set_support'; key: number; owner: PlayerId; slot: number; cardId: string | null }
  | { kind: 'deck_reveal'; key: number; owner: PlayerId; cardId: string }
  | { kind: 'summon'; key: number; owner: PlayerId; uid: string; cardId: string; power: number; health: number; isEx: boolean }
  | {
      kind: 'attack_lunge';
      key: number;
      owner: PlayerId;
      attackerKind: 'leader' | 'character';
      attackerUid: string;
      attackerCardId: string;
      targetKind: 'leader' | 'character';
      targetUid: string | null;
      targetOwner: PlayerId;
    }
  | { kind: 'effect_stage'; key: number; owner: PlayerId; cardId: string; tag: string; title: string; text: string }
  | { kind: 'ko_discard'; key: number; owner: PlayerId; uid: string | null; cardId: string; slotIndex: number | null }
  | { kind: 'defeat_burn'; key: number; loser: PlayerId; loserHalf: 'top' | 'bottom' };

/**
 * Final blow: a leader hit that drops the defending leader to 0 Life emits 'win' (winReason 'life') right after it.
 * Forfeits / resigns / timeouts carry a win detail and never count.
 */
export function isLethalFinalBlow(s: Pick<GameState, 'winner' | 'winReason' | 'events'>): boolean {
  if (!s.winner || s.winReason !== 'life') return false;
  const win = s.events.find((e) => e.type === 'win' && e.player === s.winner);
  if (!win || win.detail) return false;
  return s.events.some((e) => e.type === 'damage' && !!e.amount && e.detail === 'leader' && e.player === win.player && e.seq < win.seq);
}

/**
 * Final-blow cinematic timing, per attacking Leader. All ms are from the moment the lethal hit lands in state.
 * audioStartMs: Final Blow SFX starts (0 = as the charge-up begins). impactMs: finishing strike lands.
 * burnOffsetMs: Defeat Burn starts this long after impact. Collin tunes these in Animation Studio > Final Blow > Audio Sync.
 */
export interface FinalBlowSync { audioStartMs: number; impactMs: number; burnOffsetMs: number }
export type FinalBlowLeader = 'naruto' | 'sasuke' | 'default';
export const FINAL_BLOW_SYNC_KEY = 'naruto_tcg_final_blow_timing_v1';
// Defaults from the clips: Naruto Leader shouts the attack name from ~4.1s; Sasuke Leader's replacement final-strike clip hits at ~4.82s.
export const FINAL_BLOW_SYNC_DEFAULTS: Record<FinalBlowLeader, FinalBlowSync> = {
  naruto: { audioStartMs: 0, impactMs: 4100, burnOffsetMs: 620 },
  sasuke: { audioStartMs: 0, impactMs: 4820, burnOffsetMs: 620 },
  default: { audioStartMs: 0, impactMs: 600, burnOffsetMs: 620 },
};
export const FINAL_BLOW_CLIP_MS: Record<FinalBlowLeader, number> = { naruto: 7030, sasuke: 7180, default: 3000 };

export function finalBlowLeader(idOrName?: string): FinalBlowLeader {
  if (!idOrName) return 'default';
  if (idOrName === 'N-001' || /^N-001-/i.test(idOrName) || /^ST01-001(?:-|$)/i.test(idOrName)) return 'naruto';
  if (idOrName === 'N-012' || /^N-012-/i.test(idOrName) || /^ST02-001(?:-|$)/i.test(idOrName)) return 'sasuke';
  return 'default';
}

export function loadFinalBlowSync(): Record<FinalBlowLeader, FinalBlowSync> {
  const out = structuredClone(FINAL_BLOW_SYNC_DEFAULTS);
  try {
    const saved = JSON.parse(localStorage.getItem(FINAL_BLOW_SYNC_KEY) || '{}') as Partial<Record<FinalBlowLeader, Partial<FinalBlowSync>>> & { sasukeRev?: number };
    // Sasuke Final Blow audio was replaced; drop timing saved against the old clip, keep Naruto.
    if (saved.sasuke && saved.sasukeRev !== 2) delete saved.sasuke;
    for (const k of ['naruto', 'sasuke', 'default'] as const) {
      for (const f of ['audioStartMs', 'impactMs', 'burnOffsetMs'] as const) {
        const v = saved[k]?.[f];
        if (typeof v === 'number' && Number.isFinite(v)) out[k][f] = v;
      }
    }
  } catch { /* private mode or bad JSON: defaults */ }
  return out;
}

export function saveFinalBlowSync(all: Record<FinalBlowLeader, FinalBlowSync>): void {
  try { localStorage.setItem(FINAL_BLOW_SYNC_KEY, JSON.stringify({ ...all, sasukeRev: 2 })); } catch { /* private mode */ }
}

/** Attacker card of the lethal leader hit (for per-Leader timing). */
export function finalBlowAttacker(s: Pick<GameState, 'winner' | 'events'>): string | undefined {
  const e = [...s.events].reverse().find((ev) => ev.type === 'damage' && ev.detail === 'leader' && ev.player === s.winner);
  return e?.cardId ?? e?.characterName;
}

export function finalBlowTiming(reduced: boolean, attackerIdOrName?: string, sync?: FinalBlowSync) {
  const t = sync ?? loadFinalBlowSync()[finalBlowLeader(attackerIdOrName)];
  // Reduced motion keeps the same beats so the strike still lands on the voice line; only movement is simplified.
  void reduced;
  const buildup = Math.max(0, t.impactMs);
  return { audioStart: Math.max(0, Math.min(t.audioStartMs, buildup)), buildup, burnAt: buildup + Math.max(0, t.burnOffsetMs) };
}

/**
 * Leader Attack timing (regular, non-lethal Leader attacks), per attacking Leader.
 * audioStartMs: Leader attack clip starts, from the attack declaration (0 = as the wind-up begins).
 * impactMs: the lunge contact, impact smoke and Life hit land here, on the clip's strike peak.
 */
export interface LeaderAttackSync { audioStartMs: number; impactMs: number }
export const LEADER_ATTACK_SYNC_KEY = 'naruto_tcg_leader_attack_timing_v1';
export const LEADER_ATTACK_CONTACT_MS = 380;
// Measured strike transients: naruto-minato-attack.mp3 (trimmed to 2.09s) jumps at ~650ms; sasuke-attack-hit.mp3 hits at ~490ms (peak ~560ms).
export const LEADER_ATTACK_SYNC_DEFAULTS: Record<FinalBlowLeader, LeaderAttackSync> = {
  naruto: { audioStartMs: 0, impactMs: 650 },
  sasuke: { audioStartMs: 0, impactMs: 490 },
  default: { audioStartMs: 0, impactMs: 380 },
};
export const LEADER_ATTACK_CLIP_MS: Record<FinalBlowLeader, number> = { naruto: 2090, sasuke: 1830, default: 1200 };

export function loadLeaderAttackSync(): Record<FinalBlowLeader, LeaderAttackSync> {
  const out = structuredClone(LEADER_ATTACK_SYNC_DEFAULTS);
  try {
    const saved = JSON.parse(localStorage.getItem(LEADER_ATTACK_SYNC_KEY) || '{}') as Partial<Record<FinalBlowLeader, Partial<LeaderAttackSync>>>;
    for (const k of ['naruto', 'sasuke', 'default'] as const) {
      for (const f of ['audioStartMs', 'impactMs'] as const) {
        const v = saved[k]?.[f];
        if (typeof v === 'number' && Number.isFinite(v)) out[k][f] = v;
      }
    }
  } catch { /* private mode or bad JSON: defaults */ }
  return out;
}

export function saveLeaderAttackSync(all: Record<FinalBlowLeader, LeaderAttackSync>): void {
  try { localStorage.setItem(LEADER_ATTACK_SYNC_KEY, JSON.stringify(all)); } catch { /* private mode */ }
}

/**
 * Synced Leader attack: Naruto / Sasuke Leader whose impact is later than the regular 380ms contact.
 * Returns null for characters, Gaara / default Leaders, or timing at or before the regular contact.
 */
export function leaderAttackSync(attackerKind: 'leader' | 'character' | undefined, attackerIdOrName?: string, sync?: LeaderAttackSync) {
  if (attackerKind !== 'leader') return null;
  const who = finalBlowLeader(attackerIdOrName);
  if (who === 'default') return null;
  const t = sync ?? loadLeaderAttackSync()[who];
  if (!(t.impactMs > LEADER_ATTACK_CONTACT_MS)) return null;
  return { who, audioStart: Math.max(0, t.audioStartMs), impact: t.impactMs, lead: t.impactMs - LEADER_ATTACK_CONTACT_MS };
}

/** Flip to true to use the smoke poof + card morph in live Solo and Online duels. */
export const LIVE_CARD_REMOVAL_SMOKE_VFX = true;

export interface ExtractDuelVfxResult {
  items: DuelVfxItem[];
  nextSeq: number;
  reset: boolean;
}

function effectCopyForEvent(e: GameEvent, ruleset: GameState['ruleset']): { tag: string; title: string; text: string } {
  const card = e.cardId ? getCardForRuleset(e.cardId, ruleset) : undefined;
  const fallbackName = (card ? getCardName(card) : undefined) || e.cardId || 'Effect';

  if (e.type === 'support_activated') {
    return {
      tag: 'JUTSU / SUPPORT',
      title: (card ? getCardSupportName(card) : '') || e.detail || fallbackName,
      text: (card ? getCardSupportText(card) : '') || e.detail || 'Support effect activated.',
    };
  }

  if (e.type === 'leader_effect') {
    const idx = card ? card.skills.findIndex((sk) => sk.text.en) : -1;
    return {
      tag: 'LEADER EFFECT',
      title: fallbackName,
      text: (card && idx >= 0 ? getCardSkillText(card, idx) : '') || 'Leader effect activated.',
    };
  }

  const idx = card ? card.skills.findIndex((sk) => sk.text.en) : -1;
  const skill = card && idx >= 0 ? card.skills[idx] : undefined;
  return {
    tag: (skill?.labels[0] ? getCardSkillLabel(skill.labels[0]).toUpperCase() : '') || 'ABILITY',
    title: fallbackName,
    text: (card && idx >= 0 ? getCardSkillText(card, idx) : '') || 'Character ability activated.',
  };
}

/**
 * Pure diff + event extractor for live-duel VFX.
 * - Initial mount / reconnect / spectator hydration (prev === null) returns empty items and baselines nextSeq.
 * - Duplicate state snapshots with no new eventSeq return empty items.
 * - New game (next.eventSeq < lastSeq) resets baseline cleanly so no stale VFX replay.
 */
export function extractDuelVfx(
  prev: GameState | null,
  next: GameState,
  you: PlayerId,
  lastSeq: number,
): ExtractDuelVfxResult {
  if (!prev) {
    return { items: [], nextSeq: next.eventSeq, reset: false };
  }
  if (next === prev) {
    return { items: [], nextSeq: lastSeq, reset: false };
  }
  // New game / fresh state with lower eventSeq: reset baseline and clear in-flight VFX.
  if (next.eventSeq < lastSeq) {
    return { items: [], nextSeq: next.eventSeq, reset: true };
  }
  // Reconnect / duplicate hydration with no new events.
  if (next.eventSeq === lastSeq && next.winner === prev.winner) {
    return { items: [], nextSeq: lastSeq, reset: false };
  }

  const freshEvents = next.events.filter((e) => e.seq > lastSeq);
  const items: DuelVfxItem[] = [];
  const nextSeq = Math.max(lastSeq, next.eventSeq);

  // Track newly entered characters by owner for accurate uid/slot targeting on Summon.
  const prevUids = new Set<string>();
  for (const pid of ['p1', 'p2'] as const) {
    for (const ch of prev.players[pid].characters) {
      if (ch) prevUids.add(ch.uid);
    }
  }
  const claimedSummonUids = new Set<string>();

  // Track removed characters by owner+slotIndex for accurate pre-KO slot targeting.
  const nextUids = new Set<string>();
  for (const pid of ['p1', 'p2'] as const) {
    for (const ch of next.players[pid].characters) {
      if (ch) nextUids.add(ch.uid);
    }
  }
  const removedChars: { owner: PlayerId; uid: string; cardId: string; slotIndex: number; claimed: boolean }[] = [];
  for (const pid of ['p1', 'p2'] as const) {
    prev.players[pid].characters.forEach((ch, idx) => {
      if (ch && !nextUids.has(ch.uid)) {
        removedChars.push({ owner: pid, uid: ch.uid, cardId: ch.cardId, slotIndex: idx, claimed: false });
      }
    });
  }

  let sawWinEvent = false;

  for (const e of freshEvents) {
    if (e.type === 'turn_start') {
      const active = e.player === 'system' ? next.activePlayer : e.player;
      items.push({
        kind: 'turn_banner',
        key: e.seq,
        mine: active === you,
        turn: e.amount ?? next.turn,
      });
      continue;
    }

    if (e.type === 'set_support' && e.player !== 'system') {
      const slot = Math.max(0, (e.amount ?? 1) - 1);
      // Only reveal cardId on the flying card for your own set support; opponent's stays hidden.
      const cardId = e.player === you ? (next.players[e.player].supports[slot]?.cardId ?? null) : null;
      items.push({ kind: 'set_support', key: e.seq, owner: e.player, slot, cardId });
      continue;
    }

    if (e.type === 'reveal' && e.cardId && e.player !== 'system') {
      items.push({ kind: 'deck_reveal', key: e.seq, owner: e.player, cardId: e.cardId });
      continue;
    }

    if ((e.type === 'summon' && !e.detail?.startsWith('negated')) || e.type === 'ex_summon') {
      if (e.player !== 'system') {
        const ch = next.players[e.player].characters.find(
          (c) => c && !prevUids.has(c.uid) && !claimedSummonUids.has(c.uid) && (!e.cardId || c.cardId === e.cardId),
        );
        if (ch) {
          claimedSummonUids.add(ch.uid);
          items.push({
            kind: 'summon',
            key: e.seq,
            owner: e.player,
            uid: ch.uid,
            cardId: ch.cardId,
            power: characterPower(ch, next.turn, next.ruleset),
            health: characterHealth(ch, next.ruleset),
            isEx: e.type === 'ex_summon',
          });
        }
      }
      continue;
    }

    if (e.type === 'attack_declared' && e.player !== 'system') {
      const pa = next.pendingAttack;
      const foe: PlayerId = e.player === 'p1' ? 'p2' : 'p1';
      const attackerKind = pa && pa.attacker === e.player ? pa.attackerKind : (e.cardId === next.players[e.player].leaderId ? 'leader' : 'character');
      const attackerUid = pa && pa.attacker === e.player
        ? pa.attackerUid
        : attackerKind === 'leader'
          ? 'leader:' + e.player
          : (next.players[e.player].characters.find((c) => c && c.cardId === e.cardId)?.uid ?? '');
      const targetKind = pa && pa.attacker === e.player ? pa.targetKind : (e.detail === 'character' ? 'character' : 'leader');
      const targetUid = pa && pa.attacker === e.player
        ? pa.targetUid
        : targetKind === 'character'
          ? (next.players[foe].characters.find((c) => c && c.cardId === e.targetCardId)?.uid ?? null)
          : null;

      // A lethal Leader hit plays only the Final Blow (charge, then one strike). Skip the regular lunge
      // that would otherwise tap the Leader first, both when the win is already in this batch and when
      // the declared Leader attack will drop the defending Leader to 0 Life.
      const lethalNow = next.winner !== null && next.winReason === 'life';
      let lethalSoon = false;
      if (targetKind === 'leader') {
        const foeLife = next.players[foe].life;
        let amount = 0;
        if (attackerKind === 'leader') {
          amount = getCardForRuleset(next.players[e.player].leaderId, next.ruleset)?.stats.damage ?? 0;
        } else {
          const ch = next.players[e.player].characters.find((c) => c && c.uid === attackerUid);
          amount = ch ? characterDamage(ch, next.ruleset) : 0;
        }
        lethalSoon = amount > 0 && foeLife <= amount;
      }
      if (lethalNow || lethalSoon) continue;
      items.push({
        kind: 'attack_lunge',
        key: e.seq,
        owner: e.player,
        attackerKind,
        attackerUid,
        attackerCardId: e.cardId ?? next.players[e.player].leaderId,
        targetKind,
        targetUid,
        targetOwner: foe,
      });
      continue;
    }

    if (
      e.player !== 'system' &&
      e.cardId &&
      (e.type === 'support_activated' ||
        e.type === 'character_ability' ||
        (e.type === 'leader_effect' && e.detail !== 'putBack'))
    ) {
      const copy = effectCopyForEvent(e, next.ruleset);
      items.push({
        kind: 'effect_stage',
        key: e.seq,
        owner: e.player,
        cardId: e.cardId,
        ...copy,
      });
      continue;
    }

    if (e.type === 'ko' && e.player !== 'system' && e.cardId) {
      const match = removedChars.find((r) => !r.claimed && r.owner === e.player && r.cardId === e.cardId)
        ?? removedChars.find((r) => !r.claimed && r.owner === e.player);
      if (match) match.claimed = true;
      items.push({
        kind: 'ko_discard',
        key: e.seq,
        owner: e.player,
        uid: match?.uid ?? null,
        cardId: e.cardId,
        slotIndex: match?.slotIndex ?? null,
      });
      continue;
    }

    if (e.type === 'win' && e.player !== 'system') {
      sawWinEvent = true;
      const loser: PlayerId = e.player === 'p1' ? 'p2' : 'p1';
      items.push({
        kind: 'defeat_burn',
        key: e.seq,
        loser,
        loserHalf: loser === you ? 'bottom' : 'top',
      });
    }
  }

  // Characters that left the field without a 'ko' event (bounce, EX Summon payment) still poof.
  // Off in live duels until LIVE_CARD_REMOVAL_SMOKE_VFX is enabled.
  if (LIVE_CARD_REMOVAL_SMOKE_VFX) removedChars.forEach((r, i) => {
    if (r.claimed) return;
    items.push({
      kind: 'ko_discard',
      key: nextSeq * 32 + i + 1,
      owner: r.owner,
      uid: r.uid,
      cardId: r.cardId,
      slotIndex: r.slotIndex,
    });
  });

  // Fallback if winner transitioned (e.g., PvP resign) without an engine 'win' event.
  if (!sawWinEvent && !prev.winner && next.winner) {
    const loser: PlayerId = next.winner === 'p1' ? 'p2' : 'p1';
    items.push({
      kind: 'defeat_burn',
      key: nextSeq + 1,
      loser,
      loserHalf: loser === you ? 'bottom' : 'top',
    });
  }

  return { items, nextSeq, reset: false };
}
