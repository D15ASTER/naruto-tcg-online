// Typed access to the card catalog. Pure data, no game logic.
import catalog from './cards.json';

export type CardType = 'leader' | 'character' | 'ex_character' | 'chakra' | 'summon';
export type CardColor = 'red' | 'blue' | 'green' | null;
export type TimingKind = 'main' | 'counter' | 'quick' | 'response' | 'unknown';
export type CardCategory = 'playable' | 'sample' | 'resource';
export interface LocalizedText { en: string | null; fr: string | null; ja: string | null }
export interface CardStats { damage: number | null; power: number | null; health: number | null; life: number | null }
export interface CardSkill { labels: string[]; text: LocalizedText }
export interface CardSupport { cost: number; name: LocalizedText; timing: string; timingKind: TimingKind; text: LocalizedText }
export interface CardData {
  id: string; simId: string | null; name: LocalizedText; type: CardType; color: CardColor;
  rarity: string | null; printedRarity: string | null; stats: CardStats; traits: string[];
  skills: CardSkill[]; support: CardSupport | null; keywords: string[]; artist: string | null;
  category: CardCategory; variantOf: string | null; setCode: string | null; art: string | null;
}

export const CARDS: readonly CardData[] = (catalog as unknown as { cards: CardData[] }).cards;
const BY_ID = new Map(CARDS.map((c) => [c.id, c]));

export function getCard(id: string): CardData | undefined { return BY_ID.get(id); }
export function requireCard(id: string): CardData {
  const c = BY_ID.get(id);
  if (!c) throw new Error('Unknown card id: ' + id);
  return c;
}
/** Cards that can be put in a deck (Characters / EX Characters, incl. SAMPLE reveals). */
export const DECK_CARDS = CARDS.filter((c) => c.type === 'character' || c.type === 'ex_character');
export const LEADERS = CARDS.filter((c) => c.type === 'leader');
