import { createRoot } from 'react-dom/client';
import tokens from '../../data/design-tokens.json';
import { App } from './App';
import { I18nProvider, initI18n } from './i18n';
import './styles.css';
import './styles/holo-card.css';
import './playmats.css';
import './styles/obsidian-ember.css';
import './styles/motion.css';
import './styles/deck-builder.css';
import './styles/gallery-news.css';
import './styles/pause-menu.css';
import './styles/desktop.css';
import './styles/glassmorphism.css';
import { loadFx } from './lib/sfx';
import { installUiSounds } from './lib/uiSounds';
import { captureRefCode } from './lib/auth';
import { isChunkLoadError, reloadForStaleChunk } from './lib/lazyWithRetry';

window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  reloadForStaleChunk();
});
window.addEventListener('unhandledrejection', (event) => {
  if (isChunkLoadError(event.reason)) reloadForStaleChunk();
});

captureRefCode();
installUiSounds();

if (!loadFx()) document.documentElement.classList.add('reduced-fx');

// Design tokens -> CSS custom properties (--brand-primary, --surface-bg, --state-life, --red ...).
const root = document.documentElement.style;
for (const [group, values] of Object.entries({ brand: tokens.brand, surface: tokens.surface, state: tokens.state }))
  for (const [k, v] of Object.entries(values)) if (k !== 'note') root.setProperty(`--${group}-${k}`, v as string);
for (const color of ['red', 'blue', 'green'] as const) root.setProperty('--' + color, tokens.cardColors[color].frame);

void initI18n().finally(() => {
  createRoot(document.getElementById('root')!).render(<I18nProvider><App /></I18nProvider>);
});

// iPhone landscape letterboxes the page (no viewport-fit=cover), which offsets touch hit-testing.
// Enable cover only for short phone landscape so portrait stays unchanged.
const viewportMeta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
const viewportBase = 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no';
const phoneLandscape = window.matchMedia('(orientation: landscape) and (min-width: 640px) and (max-height: 540px)');
function syncViewportFit() {
  if (!viewportMeta) return;
  const next = phoneLandscape.matches ? viewportBase + ', viewport-fit=cover' : viewportBase;
  if (viewportMeta.content !== next) viewportMeta.content = next;
  if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
}
phoneLandscape.addEventListener('change', syncViewportFit);
window.addEventListener('orientationchange', () => { syncViewportFit(); window.setTimeout(syncViewportFit, 300); });
syncViewportFit();
