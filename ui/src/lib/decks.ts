import { FORMATS, validateDeck as engineValidate } from '../../../engine';
import { STARTER_DECKS, expandCounts, type StarterDeck } from '../../../data/starter-decks';

/** Custom decks share the starter deck shape, so they launch through the same deckList() path. */
export type CustomDeck = StarterDeck;
const KEY = 'naruto-tcg:custom-decks:v1';
export const isCustomKey = (key: string) => key.startsWith('custom-');
export const newDeckKey = () => 'custom-' + Date.now().toString(36);

export function loadCustomDecks(): CustomDeck[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v.filter((d) => d && typeof d.key === 'string' && d.counts && isCustomKey(d.key)) : []; }
  catch { return []; }
}
export function saveCustomDecks(decks: CustomDeck[]) { try { localStorage.setItem(KEY, JSON.stringify(decks)); } catch { /* private mode */ } }
export const allDecks = (custom: CustomDeck[]): StarterDeck[] => [...STARTER_DECKS, ...custom];
export const deckCount = (d: StarterDeck) => Object.values(d.counts).reduce((a, b) => a + b, 0);
export const maxCopies = (format: StarterDeck['format']) => FORMATS[format].maxCopies;

/** Exact engine rules: leader is a Leader, 50/30 cards, max 4 (Standard) / 3 (Classic) copies, Character/EX only, leader color match. */
export function validateDeck(d: StarterDeck): { ok: boolean; errors: string[] } {
  return engineValidate({ leaderId: d.leaderId, cardIds: expandCounts(d.counts), summonCardId: d.summonCardId, chakraIds: d.chakraIds }, d.format);
}
