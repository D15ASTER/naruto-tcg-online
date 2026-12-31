import { useEffect, useState } from 'react';
import { apiFetch, getApiBaseUrl } from '../lib/auth';

interface IpaData {
  ipa: { version: string; build: string; builtAt: string; notes: string[]; filename: string } | null;
  downloadPath?: string;
}

export function IpaBetaPanel() {
  const [data, setData] = useState<IpaData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = () => {
      apiFetch<IpaData>('/api/admin/ipa')
        .then((next) => { if (active) { setData(next); setError(null); } })
        .catch((e) => { if (active) setError(e instanceof Error ? e.message : 'Could not load IPA'); });
    };
    load();
    // Refresh the latest build and renew the short-lived download link.
    const timer = window.setInterval(load, 10 * 60_000);
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const ipa = data?.ipa;
  return (
    <section className="ipa-beta">
      <style>{`
        .ipa-beta { font-family: Poppins, sans-serif; font-weight: 400; color: #f5f5f5; background: #111827; border: 1px solid rgba(255,255,255,.08); border-radius: 10px; padding: 18px; display: flex; flex-direction: column; gap: 16px; overflow-wrap: anywhere; }
        .ipa-beta h3 { margin: 0; font: 800 24px/1.2 Poppins, sans-serif; color: #fff; }
        .ipa-beta h4 { margin: 0 0 10px; font: 800 16px/1.3 Poppins, sans-serif; color: #fff; }
        .ipa-beta p { margin: 0; font-weight: 400; line-height: 1.5; color: #cbd5e1; }
        .ipa-beta .ipa-version { margin-top: 8px; font-variant-numeric: tabular-nums; color: #e86a0c; }
        .ipa-beta a { display: flex; align-items: center; justify-content: center; gap: 8px; min-height: 48px; padding: 10px 16px; border-radius: 10px; background: #e86a0c; color: #fff; font-weight: 600; text-decoration: none; }
        .ipa-beta a:active { transform: scale(.97); }
        .ipa-beta a:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
        .ipa-beta ul { margin: 0; padding-left: 20px; display: grid; gap: 8px; font-weight: 400; line-height: 1.5; color: #cbd5e1; }
      `}</style>
      <div>
        <h3>IPA Beta</h3>
        {ipa && <p className="ipa-version">Version {ipa.version} · Build {ipa.build}</p>}
      </div>
      {error && <p role="alert">{error}</p>}
      {!data && !error && <p>Loading…</p>}
      {data && !ipa && <p>No IPA build available yet.</p>}
      {ipa && data?.downloadPath && (
        <>
          <p>Built {new Date(ipa.builtAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</p>
          <a href={getApiBaseUrl() + data.downloadPath} download={ipa.filename} rel="noreferrer">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3v12m-5-5 5 5 5-5M5 16v4h14v-4" />
            </svg>
            Download IPA
          </a>
          <div>
            <h4>Recent changes</h4>
            {ipa.notes.length > 0 ? <ul>{ipa.notes.map((note, i) => <li key={i}>{note}</li>)}</ul> : <p>No change notes available.</p>}
          </div>
        </>
      )}
    </section>
  );
}
