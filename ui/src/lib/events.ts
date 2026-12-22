// Shared client event engine for Admin-created cosmetic reward events (Create & Manage Events).
import { apiFetch, type AuthUser } from './auth';
import type { Cosmetics } from './art';
import {
  CARD_SKIN_OPTIONS, CUSTOM_ALT_LEADER_SKINS, GOLD_LEADER_SKINS, SUMMON_ALTS, assetDisplayName, getAllSleeves, getAltArt, getAltArts, getCustomAssets,
} from './art';
import { getCard } from '../../../data/cards';

export type EventRewardType = 'leader_skin' | 'sleeve' | 'cover';
export type EventConditionType = 'red_wins' | 'blue_wins' | 'total_wins' | 'matches_played' | 'referrals' | 'new_player' | 'free';
export type EventStatus = 'draft' | 'live';

export interface GameEvent {
  id: string;
  title: string;
  description: string;
  rewardType: EventRewardType;
  rewardId: string;
  rewardLabel: string;
  conditionType: EventConditionType;
  conditionTarget: number;
  startsAt: string | null;
  endsAt: string | null;
  showPopup: boolean;
  status: EventStatus;
  pushedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type EventInput = Pick<GameEvent, 'title' | 'description' | 'rewardType' | 'rewardId' | 'rewardLabel' | 'conditionType' | 'conditionTarget' | 'startsAt' | 'endsAt' | 'showPopup'>;

export const EVENT_CONDITIONS: readonly (readonly [EventConditionType, string])[] = [
  ['red_wins', 'Online PvP Wins — Red Deck'],
  ['blue_wins', 'Online PvP Wins — Blue Deck'],
  ['total_wins', 'Online PvP Wins — Any Deck'],
  ['matches_played', 'Online PvP Matches Played'],
  ['referrals', 'Referrals Reached'],
  ['new_player', 'New Player Account (created in window)'],
  ['free', 'Free / Everyone (during event window)'],
];
export const EVENT_REWARD_TYPES: readonly (readonly [EventRewardType, string])[] = [
  ['leader_skin', 'Leader Skin / Variant'], ['sleeve', 'Card Sleeve'], ['cover', 'Deck Cover'],
];
export const isNumericCondition = (c: EventConditionType) => c !== 'new_player' && c !== 'free';

// ---- API ----
export async function fetchPublicEvents(): Promise<GameEvent[]> {
  const d = await apiFetch<{ events: GameEvent[] }>('/api/events', { method: 'GET', auth: false });
  return d.events ?? [];
}
export async function fetchAdminEvents(): Promise<GameEvent[]> {
  const d = await apiFetch<{ events: GameEvent[] }>('/api/admin/events', { method: 'GET' });
  return d.events ?? [];
}
export async function createAdminEvent(input: EventInput): Promise<GameEvent> {
  return (await apiFetch<{ event: GameEvent }>('/api/admin/events', { method: 'POST', body: JSON.stringify(input) })).event;
}
export async function updateAdminEvent(id: string, input: EventInput): Promise<GameEvent> {
  return (await apiFetch<{ event: GameEvent }>('/api/admin/events/' + encodeURIComponent(id), { method: 'PUT', body: JSON.stringify(input) })).event;
}
export async function deleteAdminEvent(id: string): Promise<void> {
  await apiFetch('/api/admin/events/' + encodeURIComponent(id), { method: 'DELETE' });
}
export async function publishAdminEvent(id: string): Promise<GameEvent> {
  return (await apiFetch<{ event: GameEvent }>('/api/admin/events/' + encodeURIComponent(id) + '/publish', { method: 'POST' })).event;
}

// ---- Cosmetic catalog (real sleeves, covers, Leader variants) ----
export interface RewardOption { id: string; label: string }
const LEADER_BASES = ['N-001', 'N-012', 'ST03-001'];
const leaderName = (base: string) => getCard(base)?.name ?? base;
function variantLabel(base: string, id: string): string {
  const n = leaderName(base);
  if (GOLD_LEADER_SKINS.has(id)) return n + ' · Gold Holo' + (id === 'ST03-001-GOLD' ? ' (Dev)' : '');
  if (CUSTOM_ALT_LEADER_SKINS.has(id)) return n + ' · Custom' + (id === 'ST03-001-CUSTOM' ? ' (Dev)' : '');
  return n + ' · ' + (getAltArt(id)?.label ?? 'Alt Art');
}
export function getRewardOptions(type: EventRewardType): RewardOption[] {
  if (type === 'sleeve') return getAllSleeves().filter((s) => s.id !== 'none').map((s) => ({ id: s.id, label: s.name + ' Sleeve' }));
  if (type === 'cover') return [...SUMMON_ALTS, ...getCustomAssets('summon').map((a) => a.id)].map((id) => ({ id, label: assetDisplayName(id) + ' Cover' }));
  const out: RewardOption[] = [];
  for (const base of LEADER_BASES) for (const id of CARD_SKIN_OPTIONS[base] ?? []) out.push({ id, label: variantLabel(base, id) });
  for (const a of getAltArts()) if (LEADER_BASES.includes(a.baseId) && !out.some((o) => o.id === a.id)) out.push({ id: a.id, label: leaderName(a.baseId) + ' · ' + a.label });
  return out;
}
/** Base Leader card id for a Leader skin (for holo rendering); null for sleeves/covers. */
export function leaderBaseForSkin(id: string): string | null {
  for (const base of LEADER_BASES) if ((CARD_SKIN_OPTIONS[base] ?? []).includes(id)) return base;
  const alt = getAltArt(id);
  return alt && LEADER_BASES.includes(alt.baseId) ? alt.baseId : null;
}

// ---- Evaluation ----
export interface EventProgress { unlocked: boolean; earned: boolean; current: number; target: number; label: string; active: boolean; upcoming: boolean; expired: boolean }

const ts = (iso: string | null | undefined) => { const t = iso ? Date.parse(iso) : NaN; return Number.isNaN(t) ? null : t; };

export function eventWindow(ev: GameEvent, now = Date.now()): { active: boolean; upcoming: boolean; expired: boolean } {
  const s = ts(ev.startsAt), e = ts(ev.endsAt);
  const upcoming = ev.status === 'live' && s !== null && now < s;
  const expired = ev.status === 'live' && e !== null && now > e;
  return { active: ev.status === 'live' && !upcoming && !expired, upcoming, expired };
}
export const isEventActiveWindow = (ev: GameEvent, now = Date.now()) => eventWindow(ev, now).active;

const UNIT: Record<string, string> = { red_wins: 'Red Online Wins', blue_wins: 'Blue Online Wins', total_wins: 'Online Wins', matches_played: 'Online Matches', referrals: 'Referrals' };

/** Condition progress for a player. `earned` is the real result; `unlocked` is also true for admins (preview/equip). */
export function evaluateEventProgress(ev: GameEvent, user: AuthUser | null | undefined, now = Date.now()): EventProgress {
  const w = eventWindow(ev, now);
  const target = Math.max(1, ev.conditionTarget || 1);
  let current = 0, t = target, earned = false, label = '';
  switch (ev.conditionType) {
    case 'red_wins': current = user?.redWins ?? 0; break;
    case 'blue_wins': current = user?.blueWins ?? 0; break;
    case 'total_wins': current = user?.wins ?? 0; break;
    case 'matches_played': current = (user?.wins ?? 0) + (user?.losses ?? 0); break;
    case 'referrals': current = user?.referralCount ?? 0; break;
    case 'new_player': {
      const from = ts(ev.startsAt) ?? ts(ev.pushedAt);
      const to = ts(ev.endsAt);
      const c = user ? Number(user.createdAt) : NaN;
      t = 1;
      earned = Boolean(user) && !Number.isNaN(c) && (from === null || c >= from) && (to === null || c <= to);
      current = earned ? 1 : 0;
      label = earned ? 'New Player Reward · Yours' : 'New Player Reward · accounts created during the event';
      break;
    }
    case 'free':
      t = 1; earned = w.active; current = earned ? 1 : 0;
      label = w.active ? 'Free for everyone during the event' : w.upcoming ? 'Free for everyone once the event starts' : 'Event ended';
      break;
  }
  if (isNumericCondition(ev.conditionType)) {
    current = Math.min(current, target);
    earned = Boolean(user) && current >= target && !w.upcoming;
    label = current + '/' + target + ' ' + UNIT[ev.conditionType];
  }
  const unlocked = earned || user?.role === 'admin';
  return { unlocked, earned, current, target: t, label, active: w.active, upcoming: w.upcoming, expired: w.expired };
}

export interface LockedReward { event: GameEvent; reason: string }
export const rewardKey = (type: EventRewardType, id: string) => type + ':' + id;

/** Cosmetics governed by a live event that `user` has not earned yet, keyed by rewardKey(type, id). */
export function getLockedEventRewards(events: GameEvent[], user: AuthUser | null | undefined, now = Date.now()): Map<string, LockedReward> {
  const locked = new Map<string, LockedReward>();
  if (user?.role === 'admin') return locked;
  const unlockedKeys = new Set<string>();
  for (const ev of events) {
    if (ev.status !== 'live') continue;
    const key = rewardKey(ev.rewardType, ev.rewardId);
    const p = evaluateEventProgress(ev, user, now);
    if (p.earned) { unlockedKeys.add(key); continue; }
    if (!locked.has(key)) {
      const reason = p.upcoming ? 'Event starts ' + formatEventDate(ev.startsAt) : p.expired && !isNumericCondition(ev.conditionType) ? 'Event ended' : ev.title + ' · ' + conditionSummary(ev);
      locked.set(key, { event: ev, reason });
    }
  }
  for (const k of unlockedKeys) locked.delete(k);
  return locked;
}

// ---- Formatting ----
export function formatEventDate(iso: string | null): string {
  const t = ts(iso);
  return t === null ? '' : new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}
export function conditionSummary(ev: Pick<GameEvent, 'conditionType' | 'conditionTarget'>): string {
  const n = ev.conditionTarget;
  switch (ev.conditionType) {
    case 'red_wins': return 'Win ' + n + ' Online PvP match' + (n === 1 ? '' : 'es') + ' with a Red deck';
    case 'blue_wins': return 'Win ' + n + ' Online PvP match' + (n === 1 ? '' : 'es') + ' with a Blue deck';
    case 'total_wins': return 'Win ' + n + ' Online PvP match' + (n === 1 ? '' : 'es');
    case 'matches_played': return 'Play ' + n + ' Online PvP match' + (n === 1 ? '' : 'es');
    case 'referrals': return 'Refer ' + n + ' friend' + (n === 1 ? '' : 's');
    case 'new_player': return 'New player accounts created during the event';
    default: return 'Free for everyone during the event';
  }
}
export function scheduleSummary(ev: Pick<GameEvent, 'startsAt' | 'endsAt' | 'pushedAt' | 'status'>): string {
  const start = ev.startsAt ? formatEventDate(ev.startsAt) : ev.status === 'live' && ev.pushedAt ? 'Sent live ' + formatEventDate(ev.pushedAt) : 'On Send Live';
  return start + ' → ' + (ev.endsAt ? formatEventDate(ev.endsAt) : 'No end date');
}

// ---- Live events store (shared by App, HomeMenu, Deck Cosmetics) ----
let liveEvents: GameEvent[] = [];
let loaded = false;
let inflight: Promise<void> | null = null;
const subs = new Set<() => void>();
export const getLiveEvents = () => liveEvents;
export function subscribeEvents(fn: () => void): () => void { subs.add(fn); return () => { subs.delete(fn); }; }
export function setLiveEvents(evs: GameEvent[]): void { liveEvents = evs; loaded = true; for (const f of subs) f(); }
export function loadLiveEvents(force = false): Promise<void> {
  if (loaded && !force) return Promise.resolve();
  inflight ??= fetchPublicEvents().then(setLiveEvents).catch(() => { /* keep last known */ }).finally(() => { inflight = null; });
  return inflight;
}

/** Copy of cosmetics with event-locked Leader skins, sleeves and deck covers unequipped (global + per-deck). Same object when nothing is locked. */
export function withoutLockedEventRewards(c: Cosmetics, locked: Map<string, LockedReward>): Cosmetics {
  if (locked.size === 0) return c;
  const skinLocked = (v: string) => locked.has(rewardKey('leader_skin', v));
  const strip = (skins?: Record<string, string>) => {
    if (!skins || !Object.values(skins).some(skinLocked)) return skins;
    return Object.fromEntries(Object.entries(skins).filter(([, v]) => !skinLocked(v)));
  };
  const sleeveLocked = (v?: string) => !!v && v !== 'none' && locked.has(rewardKey('sleeve', v));
  const cardSkins = strip(c.cardSkins);
  const sleeve = sleeveLocked(c.sleeve) ? 'none' : c.sleeve;
  let byDeck = c.byDeck;
  if (byDeck && Object.values(byDeck).some((d) => strip(d.cardSkins) !== d.cardSkins || sleeveLocked(d.sleeve)))
    byDeck = Object.fromEntries(Object.entries(byDeck).map(([k, d]) => [k, { ...d, cardSkins: strip(d.cardSkins), sleeve: sleeveLocked(d.sleeve) ? undefined : d.sleeve }]));
  let deckCovers = c.deckCovers;
  if (deckCovers && Object.values(deckCovers).some((v) => locked.has(rewardKey('cover', v))))
    deckCovers = Object.fromEntries(Object.entries(deckCovers).filter(([, v]) => !locked.has(rewardKey('cover', v))));
  return cardSkins === c.cardSkins && sleeve === c.sleeve && byDeck === c.byDeck && deckCovers === c.deckCovers ? c : { ...c, cardSkins, sleeve, byDeck, deckCovers };
}
