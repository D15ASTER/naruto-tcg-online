import raw from './starter-decks.json';
export interface StarterDeck { key: string; name: string; format: 'standard' | 'classic'; leaderId: string; summonCardId: string; chakraIds: string[]; counts: Record<string, number> }
export const STARTER_DECKS: readonly StarterDeck[] = (raw as unknown as { decks: StarterDeck[] }).decks;
export function expandCounts(counts: Record<string, number>): string[] {
  return Object.entries(counts).flatMap(([id, n]) => Array.from({ length: n }, () => id));
}
