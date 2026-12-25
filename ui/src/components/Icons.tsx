import { t as tr, useI18n } from '../i18n';
import type { ReactNode } from 'react';

// Uniform HUD icon set: 24-grid stroke icons, sized by CSS (1em-ish via width/height classes).
const I = ({ children, className }: { children: ReactNode; className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
type P = { className?: string };

// Crossed shinobi kunai with diamond blades and ring pommels (Solo Duel)
export const SwordsIcon = (p: P) => <I {...p}><path d="M3.2 3.2 5.82 8.79 9.95 11.15 11.15 9.95 8.79 5.82Z" /><path d="M11.12 11.12 17.13 17.13" /><circle cx="18.47" cy="18.47" r="2.05" /><path d="M20.8 3.2 18.18 8.79 14.05 11.15 12.85 9.95 15.21 5.82Z" /><path d="M12.88 11.12 6.87 17.13" /><circle cx="5.53" cy="18.47" r="2.05" /></I>;
// Clashing 4-point shuriken with battle sparks (Online PvP)
export const PvpClashIcon = (p: P) => <I {...p}><path d="M18.58 5.42 15.5 12 18.58 18.58 12 15.5 5.42 18.58 8.5 12 5.42 5.42 12 8.5Z" /><circle cx="12" cy="12" r="1.7" /></I>;
// Stacked card layers (Card Studio emboss / alt art / assets)
export const StackIcon = (p: P) => <I {...p}><path d="M7.4 5.6 4.9 6.3a1.3 1.3 0 0 0-.9 1.6l2.3 8.9a1.3 1.3 0 0 0 1.6.9l.8-.2" /><path d="M16.6 5.6l2.5.7a1.3 1.3 0 0 1 .9 1.6l-2.3 8.9a1.3 1.3 0 0 1-1.6.9l-.8-.2" /><rect x="7.75" y="3.25" width="8.5" height="16.5" rx="1.5" /></I>;
// Fanned 3-card deck with a build mark on the upright hero card (Deck Builder)
export const LayersIcon = ({ className }: P) => (
  <svg className={className} viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="7.5" y="4.5" width="9" height="14.5" rx="2" />
    <path d="M7.5 6.8L4.9 7.6a1.6 1.6 0 0 0-1.1 2l2.3 8.2a1.6 1.6 0 0 0 1.4 1.2" />
    <path d="M16.5 6.8l2.6.8a1.6 1.6 0 0 1 1.1 2l-2.3 8.2a1.6 1.6 0 0 1-1.4 1.2" />
    <line x1="10" y1="11.75" x2="14" y2="11.75" />
    <line x1="12" y1="9.75" x2="12" y2="13.75" />
  </svg>
);
/** Card with a highlighted border frame (Border Foil tab). */
export const FrameIcon = (p: P) => <I {...p}><rect x="4.5" y="2.75" width="15" height="18.5" rx="2" /><rect x="7.75" y="6" width="8.5" height="8" rx="1" /><path d="M8 17.5h8" /></I>;
export const SparklesIcon = (p: P) => <I {...p}><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z" /><path d="M19 16l.7 1.8 1.8.7-1.8.7L19 21l-.7-1.8-1.8-.7 1.8-.7L19 16z" /></I>;
// Framed TCG card binder spread (Card Gallery)
export const GridIcon = (p: P) => <I {...p}><rect x="3.5" y="3.5" width="7.25" height="7.75" rx="1.25" /><rect x="13.25" y="3.5" width="7.25" height="7.75" rx="1.25" /><rect x="3.5" y="12.75" width="7.25" height="7.75" rx="1.25" /><rect x="13.25" y="12.75" width="7.25" height="7.75" rx="1.25" /></I>;
// Unrolled shinobi scroll with roller rods and rule lines (Rules & Guide)
export const ScrollIcon = (p: P) => <I {...p}><path d="M4.75 3.25h14.5a1.75 1.75 0 0 1 0 3.5H4.75a1.75 1.75 0 0 1 0-3.5Z" /><path d="M4.75 17.25h14.5a1.75 1.75 0 0 1 0 3.5H4.75a1.75 1.75 0 0 1 0-3.5Z" /><path d="M6.25 6.75v10.5M17.75 6.75v10.5" /><path d="M9.25 10.75h5.5M9.25 13.5h3.5" /></I>;
export const SettingsIcon = (p: P) => <I {...p}><path d="M9.9 5.22 10.41 2.74h3.18l.51 2.48 1.21.5 2.12-1.4 2.25 2.25-1.4 2.12.5 1.21 2.48.51v3.18l-2.48.51-.5 1.21 1.4 2.12-2.25 2.25-2.12-1.4-1.21.5-.51 2.48h-3.18l-.51-2.48-1.21-.5-2.12 1.4-2.25-2.25 1.4-2.12-.5-1.21-2.48-.51v-3.18l2.48-.51.5-1.21-1.4-2.12 2.25-2.25 2.12 1.4Z" /><circle cx="12" cy="12" r="3" /></I>;
export const VolumeOnIcon = (p: P) => <I {...p}><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4z" /><path d="M15.5 9a4.2 4.2 0 0 1 0 6" /><path d="M18 6.5a7.8 7.8 0 0 1 0 11" /></I>;
export const VolumeOffIcon = (p: P) => <I {...p}><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4z" /><path d="M16 9.5l5 5M21 9.5l-5 5" /></I>;
export const BoltIcon = (p: P) => <I {...p}><path d="M13 2.5L4.5 13.5H11l-1 8 8.5-11H12l1-8z" /></I>;
export const HomeIcon = (p: P) => <I {...p}><path d="M3.5 10.5L12 3.5l8.5 7" /><path d="M5.5 9v11h13V9" /><path d="M10 20v-5.5h4V20" /></I>;
export const RefreshIcon = (p: P) => <I {...p}><path d="M20 12a8 8 0 1 1-2.4-5.7" /><path d="M20 4v4.5h-4.5" /></I>;
export const CloseIcon = (p: P) => <I {...p}><path d="M6 6l12 12M18 6L6 18" /></I>;
export const ChevronLeftIcon = (p: P) => <I {...p}><path d="M14.5 5.5L8 12l6.5 6.5" /></I>;
export const ChevronRightIcon = (p: P) => <I {...p}><path d="M9.5 5.5L16 12l-6.5 6.5" /></I>;
export const ChevronDownIcon = (p: P) => <I {...p}><path d="M5.5 9.5L12 16l6.5-6.5" /></I>;
export const TrashIcon = (p: P) => <I {...p}><path d="M4 7h16" /><path d="M9.5 7V4.5h5V7" /><path d="M6.5 7l1 13h9l1-13" /><path d="M10 11v5.5M14 11v5.5" /></I>;
export const CheckIcon = (p: P) => <I {...p}><path d="M5 12.5l4.5 4.5L19 7.5" /></I>;
export const PencilIcon = (p: P) => <I {...p}><path d="M4 20h4L19 9l-4-4L4 16v4z" /><path d="M13.5 6.5l4 4" /></I>;
export const PlusIcon = (p: P) => <I {...p}><path d="M12 5v14M5 12h14" /></I>;
export const GlobeIcon = (p: P) => <I {...p}><circle cx="12" cy="12" r="9" /><path d="M3 12h18" /><path d="M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></I>;
export const CopyIcon = (p: P) => <I {...p}><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></I>;
export const EmblemIcon = (p: P) => <I {...p}><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5.5" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3M12 9.5c1.5 0 2.5 1 2.5 2.5s-1 2.5-2.5 2.5" /></I>;

// Bottom-sheet header: drag-handle pill + title left + 38px close button right.
export function SheetHead({ title, onClose }: { title: ReactNode; onClose: () => void }) {
  return (
    <>
      <i className="sheet-handle" aria-hidden="true" />
      <div className="sheet-head">
        <h3>{title}</h3>
        <button type="button" className="sheet-x" aria-label={tr('common.close')} onClick={onClose}><CloseIcon /></button>
      </div>
    </>
  );
}

// Brand marks (filled) for the Home footer social links.
export const XLogoIcon = ({ className }: P) => (
  <svg className={className} viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M18.24 2.25h3.31l-7.23 8.26 8.5 11.24h-6.66l-5.21-6.82-5.97 6.82H1.68l7.73-8.84L1.25 2.25h6.83l4.71 6.23 5.45-6.23zm-1.16 17.52h1.83L7.08 4.13H5.12l11.96 15.64z" /></svg>
);
export const GitHubIcon = (p: P) => (
  <I {...p}><path d="M9 19c-4.3 1.4-4.3-2.5-6-3" /><path d="M15 21v-3.2c0-.9.1-1.3-.4-1.9 2.6-.3 5.2-1.3 5.2-5.6a4.3 4.3 0 0 0-1.2-3 3.9 3.9 0 0 0-.1-3s-1-.3-3.3 1.2a11.4 11.4 0 0 0-5.8 0C6.1 3.9 5.1 4.2 5.1 4.2a3.9 3.9 0 0 0-.1 3 4.3 4.3 0 0 0-1.2 3c0 4.3 2.6 5.3 5.2 5.6-.5.6-.5 1.1-.4 1.9V21" /></I>
);

export const UserIcon = (p: P) => <I {...p}><path d="M20 21a8 8 0 0 0-16 0" /><circle cx="12" cy="7" r="4" /></I>;
export const ShieldIcon = (p: P) => <I {...p}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></I>;
export const LogOutIcon = (p: P) => <I {...p}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="M16 17l5-5-5-5" /><path d="M21 12H9" /></I>;
export const UploadIcon = (p: P) => <I {...p}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="M17 8l-5-5-5 5" /><path d="M12 3v12" /></I>;
export const AlertIcon = (p: P) => <I {...p}><circle cx="12" cy="12" r="10" /><path d="M12 8v4" /><path d="M12 16h.01" /></I>;
export const BugIcon = (p: P) => <I {...p}><path d="M8 9.5a4 4 0 0 1 8 0v5.5a4 4 0 0 1-8 0Z" /><path d="M9.5 6 8 4M14.5 6 16 4" /><path d="M8 10H4.5M8 14.5l-3.5 1M16 10h3.5M16 14.5l3.5 1" /><path d="M12 9.5v9.5" /></I>;
export const NewsIcon = (p: P) => <I {...p}><path d="M4 11v2a1 1 0 0 0 1 1h2.5l6.5 4V6L7.5 10H5a1 1 0 0 0-1 1z" /><path d="M18 9.2a4.5 4.5 0 0 1 0 5.6M20.2 7a7.5 7.5 0 0 1 0 10" /></I>;
export const HeartIcon = (p: P) => <I {...p}><path d="M12 20.5s-7-4.4-8.8-8.6A5 5 0 0 1 12 6.6a5 5 0 0 1 8.8 5.3C19 16.1 12 20.5 12 20.5z" /></I>;
export const ShareIcon = (p: P) => <I {...p}><path d="M12 3v12" /><path d="M8 7l4-4 4 4" /><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" /></I>;
export const PhoneAppIcon = (p: P) => <I {...p}><rect x="6" y="2.5" width="12" height="19" rx="2.5" /><path d="M10.5 18h3" /><path d="M12 8v5M9.5 10.5h5" /></I>;
export const SearchIcon = (p: P) => <I {...p}><circle cx="11" cy="11" r="6.25" /><path d="M16 16.5 20.25 20.75" /></I>;
export const MoreIcon = (p: P) => <I {...p}><circle cx="6" cy="12" r="1.35" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1.35" fill="currentColor" stroke="none" /><circle cx="18" cy="12" r="1.35" fill="currentColor" stroke="none" /></I>;
export const InfoIcon = (p: P) => <I {...p}><circle cx="12" cy="12" r="8.25" /><path d="M12 11v5.25" /><path d="M12 8h.01" /></I>;
// Ko-fi coffee cup with heart, same 24-grid 1.75 stroke as the rest of the set
export const KofiIcon = (p: P) => <I {...p}><path d="M3.75 8.25h12.5v6.25a4.5 4.5 0 0 1-4.5 4.5h-3.5a4.5 4.5 0 0 1-4.5-4.5Z" /><path d="M16.25 10h1.5a2.5 2.5 0 0 1 0 5h-1.5" /><path d="M10 15.6c-2.3-1.45-3.1-2.35-3.1-3.45a1.6 1.6 0 0 1 3.1-.6 1.6 1.6 0 0 1 3.1.6c0 1.1-.8 2-3.1 3.45Z" /><path d="M7.5 3.25v2.25M12.5 3.25v2.25" /></I>;

export const AnimStudioIcon = ({ className }: P) => (
  <svg className={className} viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="6" y="3" width="13" height="18" rx="2.5" />
    <polygon points="11,9 15.5,12 11,15" fill="currentColor" stroke="none" />
    <path d="M2.5 8h1.5M2 12h2M2.5 16h1.5" />
  </svg>
);
