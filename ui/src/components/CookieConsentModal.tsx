import { useEffect, useState } from 'react';
import { t as tr, useI18n } from '../i18n';
import { getCookieConsent, saveCookieConsent } from '../lib/cookieConsent';

/** Centered Cookie & Storage consent dialog. `required` = first visit: must pick an option (no dismiss). */
export function CookieConsentModal({ required, onClose }: { required?: boolean; onClose: () => void }) {
  useI18n();
  const [manage, setManage] = useState(false);
  const [analytics, setAnalytics] = useState(() => getCookieConsent()?.analytics ?? false);

  useEffect(() => {
    if (required) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [required, onClose]);

  const decide = (allowAnalytics: boolean) => { saveCookieConsent(allowAnalytics); onClose(); };

  return (
    <div className="scrim hm-scrim cc-scrim" onClick={(e) => { e.stopPropagation(); if (!required) onClose(); }}>
      <div className="hm-sheet cc-sheet" role="dialog" aria-modal="true" aria-labelledby="cc-title" onClick={(e) => e.stopPropagation()}>
        <h3 id="cc-title">{tr('cookie.title')}</h3>
        <p className="cc-body">{tr('cookie.body')}</p>
        {manage && (
          <div className="set-group cc-prefs">
            <div className="set-row">
              <span className="set-label">{tr('cookie.essential')}<small>{tr('cookie.alwaysActive')}</small></span>
              <button type="button" role="switch" aria-checked="true" aria-label={tr('cookie.essential')} className="set-switch on" disabled><i /></button>
            </div>
            <div className="set-row">
              <span className="set-label">{tr('cookie.analytics')}</span>
              <button type="button" role="switch" aria-checked={analytics} aria-label={tr('cookie.analytics')} className={'set-switch' + (analytics ? ' on' : '')} onClick={() => setAnalytics((v) => !v)}><i /></button>
            </div>
          </div>
        )}
        <div className="cc-acts">
          {manage
            ? <button type="button" className="btn" onClick={() => decide(analytics)}>{tr('cookie.save')}</button>
            : <>
              <button type="button" className="btn" onClick={() => decide(true)}>{tr('cookie.acceptAll')}</button>
              <button type="button" className="btn ghost" onClick={() => decide(false)}>{tr('cookie.essentialOnly')}</button>
            </>}
          {!manage && <button type="button" className="cc-manage" onClick={() => setManage(true)}>{tr('cookie.manage')}</button>}
        </div>
        <p className="cc-links">
          <a href="/privacy/" target="_blank" rel="noopener noreferrer">{tr('home.privacy')}</a>
          <a href="/acceptable-use/" target="_blank" rel="noopener noreferrer">{tr('home.acceptableUse')}</a>
        </p>
      </div>
    </div>
  );
}
