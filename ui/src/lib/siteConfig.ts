// Live public site config, custom art assets, and card name overrides hydrated from Cloudflare D1.
import { getApiBaseUrl } from './auth';
import { setCustomAssets, setCustomCards, type CustomCardItem, setHoloGlossOverrides, setHoloSecondaryGlossOverrides, type CustomAssetItem } from './art';

export interface NewsAnnouncement {
  id: string;
  title: string;
  body: string;
  tag?: string;
  updatedAt: string;
}

export interface SiteConfig {
  announcement_text: string;
  announcement_type: 'info' | 'warning' | 'maintenance';
  announcement_enabled: boolean;
  maintenance_mode: boolean;
  site_tagline: string;
  x_url: string;
  github_url: string;
  donation_url: string;
  win_rewards_live?: boolean;
}

export interface CardOverride {
  displayName: string;
  subtitle?: string;
  notes?: string;
}

export interface PublicSiteData {
  winRewardsLive?: boolean;
  config: SiteConfig;
  assets: CustomAssetItem[];
  cardOverrides: Record<string, CardOverride>;
  holoGlossOverrides?: Record<string, string>;
  holoSecondaryGlossOverrides?: Record<string, string>;
  news?: NewsAnnouncement | null;
  donationUrl?: string;
}

export const DEFAULT_SITE_DATA: PublicSiteData = {
  config: {
    announcement_text: '',
    announcement_type: 'info',
    announcement_enabled: false,
    maintenance_mode: false,
    site_tagline: '',
    x_url: 'https://x.com/NarutoTCGOnline',
    github_url: 'https://github.com/D15ASTER/naruto-tcg-online',
    donation_url: '',
  },
  assets: [],
  cardOverrides: {},
  news: null,
  donationUrl: '',
};

let currentData: PublicSiteData = DEFAULT_SITE_DATA;
const listeners = new Set<(d: PublicSiteData) => void>();

export function getSiteData(): PublicSiteData {
  return currentData;
}

export function subscribeSiteData(fn: (d: PublicSiteData) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function applySiteData(next: PublicSiteData): void {
  const cfg = { ...DEFAULT_SITE_DATA.config, ...(next.config ?? {}) };
  currentData = {
    config: cfg,
    assets: Array.isArray(next.assets) ? next.assets : [],
    cardOverrides: next.cardOverrides ?? {},
    news: next.news ?? null,
    donationUrl: typeof next.donationUrl === 'string' ? next.donationUrl : (cfg.donation_url || ''),
    winRewardsLive: cfg.win_rewards_live === true,
  };
  setCustomAssets(currentData.assets);
  setHoloGlossOverrides(next.holoGlossOverrides);
  setHoloSecondaryGlossOverrides(next.holoSecondaryGlossOverrides);
  for (const fn of listeners) fn(currentData);
}

export async function refreshSiteData(bustCache = false): Promise<PublicSiteData> {
  try {
    const url = getApiBaseUrl() + '/api/public/config' + (bustCache ? '?t=' + Date.now() : '');
    const res = await fetch(url, { cache: 'no-store' }); // always pick up the latest admin masks / gloss
    if (!res.ok) return currentData;
    const data = (await res.json()) as PublicSiteData;
    applySiteData(data);
  } catch { /* offline / fallback to defaults */ }
  void refreshCustomCards(); // published custom Chakra / Summon cards (non-blocking)
  return currentData;
}

/** Display name for a card, applying any live Admin override without mutating data/. */
export function getCardDisplayName(card: { id: string; name: { en: string | null } }): string {
  return currentData.cardOverrides[card.id]?.displayName || card.name.en || card.id;
}

export function getCardOverride(cardId: string): CardOverride | undefined {
  return currentData.cardOverrides[cardId];
}

/** Fetch admin-published custom Chakra / Summon cards into the art registry. */
export async function refreshCustomCards(): Promise<void> {
  try {
    const res = await fetch(getApiBaseUrl() + '/api/custom-cards', { cache: 'no-store' });
    if (!res.ok) return;
    const data = (await res.json()) as { cards?: CustomCardItem[] };
    setCustomCards(Array.isArray(data.cards) ? data.cards : []);
  } catch { /* offline */ }
}
