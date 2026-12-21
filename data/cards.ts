// Typed access to the card catalog. Pure data, no game logic.
import catalog from './cards.json';

export type CardType = 'leader' | 'character' | 'ex_character' | 'chakra' | 'summon';
export type CardColor = 'red' | 'blue' | 'green' | null;
export type TimingKind = 'main' | 'counter' | 'quick' | 'response' | 'unknown';
export type CardCategory = 'playable' | 'sample' | 'resource';
export type Ruleset = 'gencon26' | 'jumpfesta27';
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

/** The 10 cards with updated Jump Festa 2027 HQ scans (-JF27 art IDs). */
export const JUMP_FESTA_27_SCAN_IDS: readonly string[] = [
  'N-003', 'N-014', 'N-005', 'N-022', 'N-009', 'N-016', 'N-011', 'N-019', 'N-021', 'N-020',
];
export const JUMP_FESTA_27_SCAN_SET: ReadonlySet<string> = new Set(JUMP_FESTA_27_SCAN_IDS);
/** All cards whose stats, skills, support, or traits differ in Jump Festa 2027 (includes Minato & Hinata trait updates). */
export const JUMP_FESTA_27_CHANGED_SET: ReadonlySet<string> = new Set([...JUMP_FESTA_27_SCAN_IDS, 'N-007', 'N-018']);

const enText = (en: string): LocalizedText => ({ en, fr: null, ja: null });

function buildJumpFesta27Catalog(): Map<string, CardData> {
  const m = new Map<string, CardData>();
  const patch = (id: string, fn: (base: CardData) => CardData) => {
    const base = BY_ID.get(id);
    if (base) m.set(id, fn(base));
  };

  patch('N-003', (b) => ({
    ...b,
    stats: { ...b.stats, damage: 4 },
    skills: [
      { labels: [], text: enText('Cannot be summoned normally.') },
      { labels: ['Summon Requirements'], text: enText('Place 2 of your Characters with 10 or more power in your trash.') },
      { labels: ['Rush'], text: enText('(This card can attack on the turn in which it is played.)') },
      { labels: ['On Summon'], text: enText('Summon up to 1 copy of this card from your deck or trash with its effects negated.') },
    ],
  }));

  patch('N-014', (b) => ({
    ...b,
    stats: { ...b.stats, damage: 4 },
    skills: [
      { labels: [], text: enText('Cannot be summoned normally.') },
      { labels: ['Summon Requirements'], text: enText('Place 2 of your Characters in your trash.') },
      { labels: ['Rush'], text: enText('(This card can attack on the turn in which it is summoned.)') },
      { labels: ['On Summon'], text: enText("Choose 1 Leader or Character: The chosen card cannot attack during your opponent's next turn.") },
    ],
  }));

  patch('N-005', (b) => ({
    ...b,
    stats: { ...b.stats, damage: 3 },
    traits: ['Water', 'Hidden Leaf Village', 'Toad'],
    skills: [
      { labels: [], text: enText('Cannot be summoned normally.') },
      { labels: ['Summon Requirements'], text: enText('Place 1 of your Characters with 10 or more power in your trash.') },
      { labels: ['On Summon'], text: enText('Summon up to 1 [Jiraiya] from your deck or trash.') },
    ],
  }));

  patch('N-022', (b) => ({
    ...b,
    stats: { ...b.stats, damage: 3 },
  }));

  patch('N-009', (b) => ({
    ...b,
    support: b.support ? { ...b.support, text: { ...b.support.text, en: 'Negate that card. Then, reduce your life by 1.' } } : null,
  }));

  patch('N-016', (b) => ({
    ...b,
    support: b.support ? { ...b.support, text: { ...b.support.text, en: 'Negate that card. Then, reduce your life by 1.' } } : null,
  }));

  patch('N-011', (b) => ({
    ...b,
    stats: { ...b.stats, damage: 3, power: 7, health: 7 },
    skills: [],
  }));

  patch('N-019', (b) => ({
    ...b,
    stats: { ...b.stats, damage: 3, power: 7 },
    skills: [],
  }));

  patch('N-021', (b) => ({
    ...b,
    support: b.support
      ? {
          ...b.support,
          text: {
            ...b.support.text,
            en: 'Summon this card. Then, look at the top card of your deck and place it on the top or bottom of your deck.',
          },
        }
      : null,
  }));

  patch('N-020', (b) => ({
    ...b,
    stats: { ...b.stats, damage: 1 },
  }));

  patch('N-007', (b) => ({
    ...b,
    traits: ['Special', 'The Five Kage', 'Hidden Leaf Village'],
  }));

  patch('N-018', (b) => ({
    ...b,
    traits: ['Taijutsu', 'Hidden Leaf Village', 'Team 8'],
  }));

  return m;
}

const JF27_BY_ID = buildJumpFesta27Catalog();

export function getCard(id: string): CardData | undefined { return BY_ID.get(id); }
export function requireCard(id: string): CardData {
  const c = BY_ID.get(id);
  if (!c) throw new Error('Unknown card id: ' + id);
  return c;
}
export function getCardForRuleset(id: string, ruleset: Ruleset = 'gencon26'): CardData | undefined {
  if (ruleset === 'jumpfesta27') return JF27_BY_ID.get(id) ?? BY_ID.get(id);
  return BY_ID.get(id);
}
export function requireCardForRuleset(id: string, ruleset: Ruleset = 'gencon26'): CardData {
  const c = getCardForRuleset(id, ruleset);
  if (!c) throw new Error('Unknown card id: ' + id);
  return c;
}
/** Cards that can be put in a deck (Characters / EX Characters, incl. SAMPLE reveals). */
export const DECK_CARDS = CARDS.filter((c) => c.type === 'character' || c.type === 'ex_character');
export const LEADERS = CARDS.filter((c) => c.type === 'leader');
