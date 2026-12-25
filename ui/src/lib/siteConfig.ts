// Live public site config, custom art assets, card overrides, cosmetics, and news posts hydrated from Cloudflare D1.
import type { CardData } from '../../../data/cards';
import { getApiBaseUrl } from './auth';
import { getCardName } from '../i18n/cards';
import { setCustomAssets, setCustomCards, type CustomCardItem, setHoloGlossOverrides, setHoloSecondaryGlossOverrides, setDevLayerViewer, type CustomAssetItem } from './art';

export type AccessRule = 'public' | 'referrals:1' | 'referrals:5' | 'wins:5' | 'admin';
export type NewsPostCategory = 'update' | 'event' | 'patch' | 'notice';

export interface NewsAnnouncement {
  id: string;
  title: string;
  body: string;
  tag?: string;
  updatedAt: string;
}

export interface NewsPost {
  id: string;
  title: string;
  category: NewsPostCategory;
  body: string;
  pinned?: boolean;
  createdAt: string;
}

export interface CardStudioPreset {
  id: string;
  name: string;
  holo?: string;
  finish?: string;
  borderFoil?: { color: string; darkText?: boolean } | null;
  emboss?: { enabled: boolean; opts?: Record<string, unknown>; flip?: boolean } | null;
  updatedAt: string;
}

export interface SiteConfig {
  announcement_text: string;
  announcement_type: 'info' | 'warning' | 'maintenance';
  announcement_enabled: boolean;
  maintenance_mode: boolean;
  site_tagline: string;
  x_url: string;
  discord_url?: string;
  github_url: string;
  donation_url: string;
  win_rewards_live?: boolean;
}

export interface CardOverride {
  displayName: string;
  subtitle?: string;
  notes?: string;
  artAssetId?: string;
  artUrl?: string;
  objectPosition?: string;
  unlock?: AccessRule;
  effect?: string;
  traits?: string;
  genconNote?: string;
  jumpFestaNote?: string;
  artistProtected?: boolean;
  artistHandle?: string;
  tiles?: number[];
}

export interface PublicSiteData {
  winRewardsLive?: boolean;
  config: SiteConfig;
  assets: CustomAssetItem[];
  cardOverrides: Record<string, CardOverride>;
  holoGlossOverrides?: Record<string, string>;
  holoSecondaryGlossOverrides?: Record<string, string>;
  news?: NewsAnnouncement | null;
  newsPosts?: NewsPost[];
  cosmeticRules?: Record<string, AccessRule>;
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
    discord_url: '',
    github_url: 'https://github.com/D15ASTER/naruto-tcg-online',
    donation_url: '',
  },
  assets: [],
  cardOverrides: {},
  news: null,
  newsPosts: [],
  cosmeticRules: {},
  donationUrl: '',
};

let currentData: PublicSiteData = DEFAULT_SITE_DATA;
const listeners = new Set<(d: PublicSiteData) => void>();

export function getSiteData(): PublicSiteData {
  return currentData;
}

/** Admin sessions render Card Studio dev drafts; re-renders subscribers when it changes. */
export function setSiteDevViewer(on: boolean): void {
  if (setDevLayerViewer(on)) for (const fn of listeners) fn(currentData);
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
    newsPosts: Array.isArray(next.newsPosts) ? next.newsPosts : [],
    cosmeticRules: next.cosmeticRules ?? {},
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

/** Display name for a card, applying any live Admin override without mutating data/, else localized card name. */
export function getCardDisplayName(card: { id: string; name: { en: string | null } }): string {
  return currentData.cardOverrides[card.id]?.displayName || getCardName(card);
}

export function getCardOverride(cardId: string): CardOverride | undefined {
  return currentData.cardOverrides[cardId];
}

export function getCardObjectPosition(cardId?: string): string | undefined {
  return cardId ? currentData.cardOverrides[cardId]?.objectPosition : undefined;
}

/** Apply live Admin card details/errata overrides to a CardData at render time without mutating data/. */
export function resolveCardOverride(card: CardData): CardData {
  const ov = currentData.cardOverrides[card.id];
  if (!ov) return card;
  const traits = ov.traits ? ov.traits.split(/[·,]/).map((s) => s.trim()).filter(Boolean) : card.traits;
  const skills = ov.effect
    ? [{ labels: [], text: { en: ov.effect, fr: null, ja: null } }]
    : card.skills;
  return {
    ...card,
    name: { ...card.name, en: ov.displayName || card.name.en },
    traits,
    skills,
  };
}

/** Evaluate an Admin access rule against the current player. */
export function checkAccessRule(
  rule: AccessRule | undefined,
  user: { role?: string; referralCount?: number; wins?: number; redWins?: number; blueWins?: number } | null | undefined,
): { unlocked: boolean; hidden: boolean; label: string } {
  if (!rule || rule === 'public') return { unlocked: true, hidden: false, label: 'Public' };
  const isAdmin = user?.role === 'admin';
  if (rule === 'admin') return { unlocked: isAdmin, hidden: !isAdmin, label: 'Admin Only' };
  if (isAdmin) return { unlocked: true, hidden: false, label: rule };
  const refs = user?.referralCount ?? 0;
  const totalWins = Math.max(user?.wins ?? 0, (user?.redWins ?? 0) + (user?.blueWins ?? 0));
  if (rule === 'referrals:1') return { unlocked: refs >= 1, hidden: false, label: '1+ Referral' };
  if (rule === 'referrals:5') return { unlocked: refs >= 5, hidden: false, label: '5+ Referrals' };
  if (rule === 'wins:5') return { unlocked: totalWins >= 5, hidden: false, label: '5+ Online Wins' };
  return { unlocked: true, hidden: false, label: 'Public' };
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
