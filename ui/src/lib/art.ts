import { getCard } from '../../../data/cards';

export const ART = import.meta.glob<string>('../../../data/assets/**/*.webp', { eager: true, query: '?url', import: 'default' });
export const artOf = (id: string) => { const a = getCard(id)?.art; return a ? ART['../../../data/' + a] : undefined; };
export const artPath = (p: string) => ART['../../../data/' + p];
/** Summon alt arts that live outside cards.json (SAMPLE-19..25); the card-backed alts are looked up via artOf. */
export const SUMMON_ALTS = Object.keys(ART).filter((k) => k.includes('/summon-alt-arts/') && !getCard(k.split('/').pop()!.replace('.webp', '')))
  .map((k) => k.split('/').pop()!.replace('.webp', '')).sort();

export interface Cosmetics { summon: string; chakra: string; sleeve?: string; deckCovers?: Record<string, string> }
const KEY = 'naruto_tcg_cosmetics_v1';
export const DEFAULT_COSMETICS: Cosmetics = { summon: 'S-001', chakra: 'C-001', sleeve: 'default', deckCovers: {} };
export function loadCosmetics(): Cosmetics {
  try { return { ...DEFAULT_COSMETICS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return DEFAULT_COSMETICS; }
}
export function saveCosmetics(c: Cosmetics) { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* private mode */ } }
/** Per-deck cover: a chosen Summon art or any card id, else the deck's Leader art. */
export const deckCoverArt = (deckKey: string, leaderId: string, c: Cosmetics) =>
  (c.deckCovers?.[deckKey] && summonArt(c.deckCovers[deckKey])) || artOf(leaderId);
export const summonArt = (id: string) => artOf(id) ?? artPath('assets/summon-alt-arts/' + id + '.webp');
/** Sleeve options: the extra promo Summon cards already offered as deck covers. */
export const SLEEVE_ALTS = ['S-001', 'PCC0-S-001', 'SP-001', ...SUMMON_ALTS];
/** Equipped sleeve art, or null for the standard dark shinobi back. */
export const sleeveArt = (id?: string) => (id && id !== 'default' ? summonArt(id) ?? null : null);
