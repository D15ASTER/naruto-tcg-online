/** Chase tiers for the SAMPLE reveal cards (SAMPLE-3/4 are the Manga variants, SAMPLE-11/12 are base rarity, the rest are Alt Arts). */
export const chaseTier = (id: string): 'manga' | 'alt' | null =>
  id === 'SAMPLE-3' || id === 'SAMPLE-4' ? 'manga' : /^SAMPLE-(?:[1256789]|10)$/.test(id) || id === 'ST01-001' || id === 'ST02-001' || id === 'ST03-001-ALT' || id === 'ST01-001-GOLD' || id === 'ST02-001-GOLD' || id === 'ST03-001-GOLD' || id === 'ST02-001-SPIRAL' ? 'alt' : null;
export const chaseFoil = (id: string) => { const t = chaseTier(id); return t ? ' chase foil-' + t : ''; };
