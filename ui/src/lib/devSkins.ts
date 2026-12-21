import type { ChromeColorway } from '../components/NarutoHoloCard';

export type DevSkinId = ChromeColorway;

export const DEV_SKIN_OPTIONS: ReadonlyArray<readonly [DevSkinId | '', string]> = [
  ['', 'Off (Normal Cards)'],
  ['platinum', 'Platinum Chrome'],
  ['rose-gold', 'Rose Gold Chrome'],
  ['crimson-ruby', 'Crimson Ruby Chrome'],
  ['rinnegan-violet', 'Rinnegan Violet Chrome'],
  ['chidori-sapphire', 'Chidori Sapphire Chrome'],
  ['imperial-jade', 'Imperial Jade Chrome'],
  ['obsidian-black', 'Obsidian Black Pearl Chrome'],
];

const VALID_DEV_SKINS = new Set<string>(DEV_SKIN_OPTIONS.map(([id]) => id).filter(Boolean));
const STORAGE_KEY = 'ntcg.devSkin';

const listeners = new Set<() => void>();

export function getActiveDevSkin(): DevSkinId | null {
  try {
    const v = window.localStorage.getItem(STORAGE_KEY) ?? '';
    return VALID_DEV_SKINS.has(v) ? (v as DevSkinId) : null;
  } catch {
    return null;
  }
}

export function setActiveDevSkin(skin: DevSkinId | '' | null): void {
  try {
    if (skin && VALID_DEV_SKINS.has(skin)) window.localStorage.setItem(STORAGE_KEY, skin);
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch { /* ignore storage errors */ }
  for (const fn of listeners) fn();
}

export function subscribeDevSkin(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
