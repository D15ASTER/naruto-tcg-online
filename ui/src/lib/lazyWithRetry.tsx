import { Component, lazy, type ComponentType, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

const RELOAD_KEY = 'ntcgo_chunk_reload_at';
const RELOAD_GUARD_MS = 15000;

export function isChunkLoadError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk|Unable to preload CSS|Failed to load module script/i.test(msg);
}

/** Reload at most once per 15s so a genuinely offline/broken chunk can never loop. Returns false if guarded. */
export function reloadForStaleChunk(force = false): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
    if (!force && Date.now() - last < RELOAD_GUARD_MS) return false;
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    if (!force) return false;
  }
  const url = new URL(window.location.href);
  url.searchParams.set('_r', String(Date.now())); // bypass a cached index.html that points at deleted chunks
  window.location.replace(url.toString());
  return true;
}

/** React.lazy that reloads once when a deploy deleted the hashed chunk this page still references. */
export function lazyWithRetry<T extends ComponentType<any>>(factory: () => Promise<{ default: T }>) {
  return lazy(() =>
    factory().catch((err: unknown) => {
      if (isChunkLoadError(err) && reloadForStaleChunk()) return new Promise<{ default: T }>(() => {});
      throw err;
    }),
  );
}

export function AdminLoadFallback() {
  return createPortal(
    <div className="adm-overlay" role="status" aria-live="polite">
      <div className="adm-shell" style={{ display: 'grid', placeItems: 'center' }}>
        <p style={{ color: '#e86a0c', fontFamily: 'Poppins, sans-serif', fontWeight: 600 }}>Loading Admin Portal…</p>
      </div>
    </div>,
    document.body,
  );
}

export class AdminChunkBoundary extends Component<{ children: ReactNode; onClose: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return createPortal(
      <div className="adm-overlay" role="alertdialog" aria-label="Admin Portal failed to load">
        <div className="adm-shell" style={{ display: 'grid', placeItems: 'center', alignContent: 'center', gap: 14, padding: 24, textAlign: 'center', fontFamily: 'Poppins, sans-serif' }}>
          <p style={{ margin: 0, color: '#eef1f6', fontWeight: 600 }}>Admin Portal couldn't load.</p>
          <p style={{ margin: 0, color: '#9aa3b2', fontSize: 13 }}>A new version may have been deployed. Reload to get the latest.</p>
          <div style={{ display: 'flex', gap: 10 }}>
            <button type="button" className="adm-btn primary" onClick={() => reloadForStaleChunk(true)}>Reload App</button>
            <button type="button" className="adm-btn" onClick={this.props.onClose}>Close</button>
          </div>
        </div>
      </div>,
      document.body,
    );
  }
}
