import { createContext, createElement, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { en, type MessageKey, type Messages } from './locales/en';
import {
  loadCardLocale,
  setActiveCardPack,
  getCardName,
  getCardSkillText,
  getCardSupportName,
  getCardSupportText,
  getCardEffectSummary,
  getCardSkillLabel,
  getCardSupportTiming,
  getCardTrait,
  matchesCardQuery,
} from './cards';

export {
  getCardName,
  getCardSkillText,
  getCardSupportName,
  getCardSupportText,
  getCardEffectSummary,
  getCardSkillLabel,
  getCardSupportTiming,
  getCardTrait,
  matchesCardQuery,
};

export type { MessageKey };
export type Locale = 'en' | 'es' | 'pt-BR' | 'fr' | 'ja';
export const LOCALES: readonly Locale[] = ['en', 'es', 'pt-BR', 'fr', 'ja'];

/** Native language names for the switcher (never translated). */
export const LOCALE_NAMES: Record<Locale, string> = {
  en: 'English',
  es: 'Español',
  'pt-BR': 'Português (Brasil)',
  fr: 'Français',
  ja: '日本語',
};

export const LANG_STORAGE_KEY = 'ntcgo_lang';

type Dict = Partial<Messages>;

const loaders: Record<Exclude<Locale, 'en'>, () => Promise<{ default: Dict }>> = {
  es: () => import('./locales/es'),
  'pt-BR': () => import('./locales/pt-BR'),
  fr: () => import('./locales/fr'),
  ja: () => import('./locales/ja'),
};

const cache: Partial<Record<Locale, Dict>> = { en };
let active: Locale = 'en';
let dict: Dict = en;
let seq = 0;
const listeners = new Set<() => void>();

const isLocale = (v: unknown): v is Locale => typeof v === 'string' && (LOCALES as readonly string[]).includes(v);

function interpolate(template: string, params?: Record<string, string | number>): string {
  if (!params) return template;
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k: string) => (params[k] === undefined || params[k] === null ? m : String(params[k])));
}

/** Translate a key. Missing, empty, or not-yet-loaded translations fall back to English. Usable outside React. */
export function t(key: MessageKey, params?: Record<string, string | number>): string {
  const v = dict[key];
  const raw = v !== undefined ? v : en[key] ?? key;
  return interpolate(raw, params);
}

export function getLocale(): Locale {
  return active;
}

function applyLangAttr(locale: Locale) {
  if (typeof document !== 'undefined') document.documentElement.lang = locale;
}

/** Saved preference wins; otherwise match the browser languages; otherwise English. */
export function detectLocale(): Locale {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (isLocale(saved)) return saved;
  } catch { /* private mode */ }
  if (typeof navigator === 'undefined') return 'en';
  const list = [...(navigator.languages ?? []), navigator.language];
  for (const raw of list) {
    if (!raw) continue;
    const low = raw.toLowerCase();
    if (low.startsWith('pt')) return 'pt-BR';
    if (low.startsWith('es')) return 'es';
    if (low.startsWith('fr')) return 'fr';
    if (low.startsWith('ja')) return 'ja';
    if (low.startsWith('en')) return 'en';
  }
  return 'en';
}

async function loadDict(locale: Locale): Promise<Dict> {
  if (locale === 'en') return en;
  if (cache[locale]) return cache[locale]!;
  const mod = await loaders[locale]();
  cache[locale] = mod.default;
  return mod.default;
}

/** Switch locale (lazy-loads UI + card chunks in parallel), persist the choice, and update <html lang>. */
export async function setLocale(next: Locale, persist = true): Promise<void> {
  const id = ++seq;
  let loaded: Dict;
  let cardPack = null;
  try {
    [loaded, cardPack] = await Promise.all([loadDict(next), loadCardLocale(next)]);
  } catch {
    loaded = en; // chunk failed to load: stay readable in English
    cardPack = null;
    next = 'en';
  }
  if (id !== seq) return;
  dict = loaded;
  setActiveCardPack(cardPack);
  active = next;
  if (persist) { try { localStorage.setItem(LANG_STORAGE_KEY, next); } catch { /* private mode */ } }
  applyLangAttr(next);
  listeners.forEach((l) => l());
}

/** Resolve the initial locale before first paint so non-English users don't see an English flash. */
export async function initI18n(): Promise<void> {
  const want = detectLocale();
  applyLangAttr('en');
  if (want !== 'en') await setLocale(want, false);
}

interface I18nValue {
  locale: Locale;
  setLocale: (l: Locale) => void;
  t: typeof t;
}

const Ctx = createContext<I18nValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLoc] = useState<Locale>(active);
  useEffect(() => {
    const fn = () => setLoc(active);
    listeners.add(fn);
    fn();
    return () => { listeners.delete(fn); };
  }, []);
  const value = useMemo<I18nValue>(() => ({ locale, setLocale: (l) => { void setLocale(l); }, t }), [locale]);
  return createElement(Ctx.Provider, { value }, children);
}

export function useI18n(): I18nValue {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useI18n must be used inside <I18nProvider>');
  return ctx;
}

/** Reactive card-text helpers (re-renders when locale or card pack changes). */
export function useCardText() {
  const { locale } = useI18n();
  return useMemo(
    () => ({
      locale,
      getCardName,
      getCardSkillText,
      getCardSupportName,
      getCardSupportText,
      getCardEffectSummary,
      getCardSkillLabel,
      getCardSupportTiming,
      getCardTrait,
      matchesCardQuery,
    }),
    [locale],
  );
}
