import { LOCALES, LOCALE_NAMES, useI18n, type Locale } from './index';

/** Compact language picker for the Settings sheet. Uses the existing settings row + input styles. */
export function LanguageSelect() {
  const { locale, setLocale, t } = useI18n();
  return (
    <div className="set-row">
      <label className="set-label" htmlFor="set-lang">{t('settings.language')}<small>{t('settings.languageHint')}</small></label>
      <select id="set-lang" className="pvp-input set-name" value={locale} onChange={(e) => setLocale(e.target.value as Locale)}>
        {LOCALES.map((l) => <option key={l} value={l}>{LOCALE_NAMES[l]}</option>)}
      </select>
    </div>
  );
}
