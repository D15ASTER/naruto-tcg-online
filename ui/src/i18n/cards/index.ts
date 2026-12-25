import { getCard, getCardForRuleset, type CardData } from '../../../../data/cards';
import type { Locale } from '../index';
import type { CardLocalePack } from './types';

export type { CardLocalePack, CardTextEntry } from './types';

const cardLoaders: Record<Exclude<Locale, 'en'>, () => Promise<{ default: CardLocalePack }>> = {
  es: () => import('./es'),
  'pt-BR': () => import('./pt-BR'),
  fr: () => import('./fr'),
  ja: () => import('./ja'),
};

const cardCache: Partial<Record<Exclude<Locale, 'en'>, CardLocalePack>> = {};
let activePack: CardLocalePack | null = null;

/** Lazy-load and activate the card text pack for a locale (called by setLocale). */
export async function loadCardLocale(locale: Locale): Promise<CardLocalePack | null> {
  if (locale === 'en') return null;
  if (cardCache[locale]) return cardCache[locale]!;
  const mod = await cardLoaders[locale]();
  cardCache[locale] = mod.default;
  return mod.default;
}

export function setActiveCardPack(pack: CardLocalePack | null): void {
  activePack = pack;
}

/** Localized card name with automatic English fallback. */
export function getCardName(card: { id: string; name: { en: string | null } }): string {
  const en = card.name.en || card.id;
  if (!activePack) return en;
  const base = getCard(card.id);
  // Respect live admin renames or custom cards whose English name differs from the base catalog.
  if (base && base.name.en && card.name.en && card.name.en !== base.name.en) return en;
  return activePack.cards[card.id]?.name || en;
}

/** Localized card skill text at `index`, supporting Jump Festa '27 diffs and admin overrides. */
export function getCardSkillText(card: CardData, index: number): string {
  const en = card.skills[index]?.text.en ?? '';
  if (!activePack || !en) return en;
  const entry = activePack.cards[card.id];
  if (!entry) return en;
  const baseEn = getCard(card.id)?.skills[index]?.text.en ?? null;
  const jfEn = getCardForRuleset(card.id, 'jumpfesta27')?.skills[index]?.text.en ?? null;
  if (entry.jf27?.skills?.[index] && jfEn === en && baseEn !== en) {
    return entry.jf27.skills[index];
  }
  if (entry.skills?.[index] && baseEn === en) {
    return entry.skills[index];
  }
  return en;
}

/** Localized card support name with automatic English fallback. */
export function getCardSupportName(card: CardData): string {
  const en = card.support?.name.en ?? '';
  if (!activePack || !en) return en;
  return activePack.cards[card.id]?.supportName || en;
}

/** Localized card support effect text, supporting Jump Festa '27 diffs and admin overrides. */
export function getCardSupportText(card: CardData): string {
  const en = card.support?.text.en ?? '';
  if (!activePack || !en) return en;
  const entry = activePack.cards[card.id];
  if (!entry) return en;
  const baseEn = getCard(card.id)?.support?.text.en ?? null;
  const jfEn = getCardForRuleset(card.id, 'jumpfesta27')?.support?.text.en ?? null;
  if (entry.jf27?.supportText && jfEn === en && baseEn !== en) {
    return entry.jf27.supportText;
  }
  if (entry.supportText && baseEn === en) {
    return entry.supportText;
  }
  return en;
}

/** Combined effect summary (support + skills) for compact previews like the hand-peek bar. */
export function getCardEffectSummary(card: CardData): string {
  return [
    card.support ? getCardSupportText(card) : '',
    ...card.skills.map((_, i) => getCardSkillText(card, i)),
  ].filter(Boolean).join(' ');
}

export function getCardSkillLabel(label: string): string {
  return activePack?.labels[label] || label;
}

export function getCardSupportTiming(timing: string): string {
  return activePack?.timings[timing] || timing;
}

export function getCardTrait(trait: string): string {
  return activePack?.traits[trait] || trait;
}

/** Match a search query against both localized and English card names (plus card ID). */
export function matchesCardQuery(
  card: { id: string; name: { en: string | null } },
  query: string,
  extraName?: string | null,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (card.id.toLowerCase().includes(q)) return true;
  if ((card.name.en ?? '').toLowerCase().includes(q)) return true;
  if (getCardName(card).toLowerCase().includes(q)) return true;
  if (extraName && extraName.toLowerCase().includes(q)) return true;
  return false;
}
