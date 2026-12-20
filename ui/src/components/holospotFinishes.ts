/** Holospot WebGL finish keys (kept apart from the lazy layer so importing them never pulls in three). */
export const HOLOSPOT_FINISH_OPTIONS = [
  ['holospot-prism', 'Holospot: Prism Rainbow'],
  ['holospot-sunburst', 'Holospot: Prism Sunburst'],
  ['holospot-gold-shatter', 'Holospot: Gold Shatter'],
  ['holospot-silver-shatter', 'Holospot: Silver Shatter'],
  ['holospot-nebula', 'Holospot: Nebula Glitter'],
  ['holospot-sparkle', 'Holospot: Sky Sparkle'],
  ['holospot-vortex', 'Holospot: Gilded Vortex'],
] as const;
export type HolospotFinish = (typeof HOLOSPOT_FINISH_OPTIONS)[number][0];
export const isHolospotFinish = (v: unknown): v is HolospotFinish => HOLOSPOT_FINISH_OPTIONS.some(([k]) => k === v);
