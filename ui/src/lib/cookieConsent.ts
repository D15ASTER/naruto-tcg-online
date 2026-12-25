export interface CookieConsent {
  version: 1;
  essential: true;
  analytics: boolean;
  decidedAt: string;
}

const KEY = 'naruto_tcg_cookie_consent_v1';
export const CONSENT_EVENT = 'naruto-tcg:consent-changed';

function isConsent(v: unknown): v is CookieConsent {
  return typeof v === 'object' && v !== null
    && 'version' in v && v.version === 1
    && 'essential' in v && v.essential === true
    && 'analytics' in v && typeof v.analytics === 'boolean'
    && 'decidedAt' in v && typeof v.decidedAt === 'string';
}

/** Saved choice, or null if the player hasn't decided yet. */
export function getCookieConsent(): CookieConsent | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isConsent(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function hasAnalyticsConsent(): boolean {
  return getCookieConsent()?.analytics === true;
}

export function saveCookieConsent(analytics: boolean): CookieConsent {
  const next: CookieConsent = { version: 1, essential: true, analytics, decidedAt: new Date().toISOString() };
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode */ }
  window.dispatchEvent(new CustomEvent<CookieConsent>(CONSENT_EVENT, { detail: next }));
  return next;
}
