import { getCard } from '../../../data/cards';

export const ART = import.meta.glob<string>('../../../data/assets/**/*.webp', { eager: true, query: '?url', import: 'default' });
export const artOf = (id: string) => { const a = getCard(id)?.art; return a ? ART['../../../data/' + a] : undefined; };
export const artPath = (p: string) => ART['../../../data/' + p];
/** Summon alt arts that live outside cards.json (SAMPLE-19..25); the card-backed alts are looked up via artOf. */
export const SUMMON_ALTS = Object.keys(ART).filter((k) => k.includes('/summon-alt-arts/') && !getCard(k.split('/').pop()!.replace('.webp', '')))
  .map((k) => k.split('/').pop()!.replace('.webp', '')).sort();

export interface Cosmetics { summon: string; chakra: string; sleeve?: string; deckCovers?: Record<string, string>; cardSkins?: Record<string, string> }
const KEY = 'naruto_tcg_cosmetics_v1';
export const DEFAULT_COSMETICS: Cosmetics = { summon: 'S-001', chakra: 'C-001', sleeve: 'default', deckCovers: {}, cardSkins: {} };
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

/** Manga (SAMPLE-3/4) and Alt Art chase variants equippable as live skins on matching playable cards. */
const NARUTO_SKINS = ['SAMPLE-4', 'SAMPLE-8', 'SAMPLE-12'], SASUKE_SKINS = ['SAMPLE-3', 'SAMPLE-7', 'SAMPLE-11'];
export const CARD_SKIN_OPTIONS: Record<string, string[]> = {
  'N-003': NARUTO_SKINS, 'N-004': NARUTO_SKINS, 'N-014': SASUKE_SKINS, 'N-015': SASUKE_SKINS,
  'N-013': ['SAMPLE-6'], 'N-006': ['SAMPLE-5'], 'N-017': ['SAMPLE-1'], 'N-020': ['SAMPLE-9'],
};
export const cardDisplayId = (cardId: string, c: Cosmetics) => c.cardSkins?.[cardId] ?? cardId;
export const cardArtFor = (cardId: string, c: Cosmetics) => artOf(cardDisplayId(cardId, c));
