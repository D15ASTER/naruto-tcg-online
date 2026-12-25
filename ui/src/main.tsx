import { createRoot } from 'react-dom/client';
import tokens from '../../data/design-tokens.json';
import { App } from './App';
import './styles.css';
import './styles/holo-card.css';
import './playmats.css';
import './styles/obsidian-ember.css';
import './styles/motion.css';
import './styles/deck-builder.css';
import './styles/gallery-news.css';
import './styles/pause-menu.css';
import './styles/desktop.css';
import { loadFx } from './lib/sfx';
import { captureRefCode } from './lib/auth';

captureRefCode();

if (!loadFx()) document.documentElement.classList.add('reduced-fx');

// Design tokens -> CSS custom properties (--brand-primary, --surface-bg, --state-life, --red ...).
const root = document.documentElement.style;
for (const [group, values] of Object.entries({ brand: tokens.brand, surface: tokens.surface, state: tokens.state }))
  for (const [k, v] of Object.entries(values)) if (k !== 'note') root.setProperty(`--${group}-${k}`, v as string);
for (const color of ['red', 'blue', 'green'] as const) root.setProperty('--' + color, tokens.cardColors[color].frame);

createRoot(document.getElementById('root')!).render(<App />);
