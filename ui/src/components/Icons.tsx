import type { ReactNode } from 'react';

// Uniform HUD icon set: 24-grid stroke icons, sized by CSS (1em-ish via width/height classes).
const I = ({ children, className }: { children: ReactNode; className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
type P = { className?: string };

// Crossed shinobi kunai with diamond blades and ring pommels (Solo Duel)
export const SwordsIcon = (p: P) => <I {...p}><path d="M4 4l9.5 3.5 1.5 4.5-4.5-1.5L4 4z" /><path d="M13.5 13.5l3.5 3.5" /><circle cx="18.7" cy="18.7" r="1.9" /><path d="M20 4l-9.5 3.5-1.5 4.5 4.5-1.5L20 4z" /><path d="M10.5 13.5L7 17" /><circle cx="5.3" cy="18.7" r="1.9" /></I>;
// Clashing 4-point shuriken with battle sparks (Online PvP)
export const PvpClashIcon = (p: P) => <I {...p}><path d="M12 2.5l2.3 6.2 6.2 2.3-6.2 2.3L12 19.5l-2.3-6.2L3.5 11l6.2-2.3L12 2.5z" /><circle cx="12" cy="11" r="1.8" /><path d="M5 4.5l1.8 1.8M19 4.5l-1.8 1.8M5 19.5l2-2M19 19.5l-2-2" /></I>;
// Fanned TCG deck cards with chakra spiral seal (Deck Builder)
export const LayersIcon = (p: P) => <I {...p}><path d="M6.5 6.5L4 7.2a1.3 1.3 0 0 0-.9 1.6l2.6 9.8a1.3 1.3 0 0 0 1.6.9l1.2-.3" /><path d="M17.5 6.5l2.5.7a1.3 1.3 0 0 1 .9 1.6l-2.6 9.8a1.3 1.3 0 0 1-1.6.9l-1.2-.3" /><rect x="7.5" y="4" width="9" height="14.5" rx="1.6" /><path d="M12 11.2a1.8 1.8 0 1 1 1.6-2.6 2.5 2.5 0 1 1-3.3 3.1" /></I>;
export const SparklesIcon = (p: P) => <I {...p}><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z" /><path d="M19 16l.7 1.8 1.8.7-1.8.7L19 21l-.7-1.8-1.8-.7 1.8-.7L19 16z" /></I>;
// Framed TCG card binder spread (Card Gallery)
export const GridIcon = (p: P) => <I {...p}><rect x="3.5" y="3" width="7" height="9" rx="1.2" /><path d="M5.2 8.2h3.6" /><rect x="13.5" y="3" width="7" height="9" rx="1.2" /><path d="M15.2 8.2h3.6" /><rect x="3.5" y="14" width="7" height="7" rx="1.2" /><rect x="13.5" y="14" width="7" height="7" rx="1.2" /></I>;
// Unrolled shinobi scroll with roller rods and rule lines (Rules & Guide)
export const ScrollIcon = (p: P) => <I {...p}><rect x="3" y="4" width="18" height="3.2" rx="1.6" /><rect x="3" y="16.8" width="18" height="3.2" rx="1.6" /><path d="M6 7.2v9.6M18 7.2v9.6" /><path d="M9 10.5h6M9 13.5h4.5" /></I>;
export const SettingsIcon = (p: P) => <I {...p}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></I>;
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
        <button type="button" className="sheet-x" aria-label="Close" onClick={onClose}><CloseIcon /></button>
      </div>
    </>
  );
}

// Brand marks (filled) for the Home footer social links.
export const XLogoIcon = ({ className }: P) => (
  <svg className={className} viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M18.24 2.25h3.31l-7.23 8.26 8.5 11.24h-6.66l-5.21-6.82-5.97 6.82H1.68l7.73-8.84L1.25 2.25h6.83l4.71 6.23 5.45-6.23zm-1.16 17.52h1.83L7.08 4.13H5.12l11.96 15.64z" /></svg>
);
export const GitHubIcon = ({ className }: P) => (
  <svg className={className} viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2.17c-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.56-.29-5.25-1.28-5.25-5.69 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11.1 11.1 0 0 1 5.79 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.24 2.76.12 3.05.74.81 1.18 1.83 1.18 3.09 0 4.42-2.69 5.39-5.26 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5z" /></svg>
);

export const UserIcon = (p: P) => <I {...p}><path d="M20 21a8 8 0 0 0-16 0" /><circle cx="12" cy="7" r="4" /></I>;
export const ShieldIcon = (p: P) => <I {...p}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></I>;
export const LogOutIcon = (p: P) => <I {...p}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="M16 17l5-5-5-5" /><path d="M21 12H9" /></I>;
export const UploadIcon = (p: P) => <I {...p}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="M17 8l-5-5-5 5" /><path d="M12 3v12" /></I>;
export const AlertIcon = (p: P) => <I {...p}><circle cx="12" cy="12" r="10" /><path d="M12 8v4" /><path d="M12 16h.01" /></I>;
export const BugIcon = (p: P) => <I {...p}><path d="M8 9a4 4 0 0 1 8 0v6a4 4 0 0 1-8 0V9z" /><path d="M9.5 5.2L8 3.5M14.5 5.2L16 3.5M4 10h4M16 10h4M4 14.5h4M16 14.5h4M6 18.5l2.2-1.5M18 18.5l-2.2-1.5" /></I>;
export const NewsIcon = (p: P) => <I {...p}><path d="M4 11v2a1 1 0 0 0 1 1h2.5l6.5 4V6L7.5 10H5a1 1 0 0 0-1 1z" /><path d="M18 9.2a4.5 4.5 0 0 1 0 5.6M20.2 7a7.5 7.5 0 0 1 0 10" /></I>;
export const HeartIcon = (p: P) => <I {...p}><path d="M12 20.5s-7-4.4-8.8-8.6A5 5 0 0 1 12 6.6a5 5 0 0 1 8.8 5.3C19 16.1 12 20.5 12 20.5z" /></I>;
export const ShareIcon = (p: P) => <I {...p}><path d="M12 3v12" /><path d="M8 7l4-4 4 4" /><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" /></I>;
export const PhoneAppIcon = (p: P) => <I {...p}><rect x="6" y="2.5" width="12" height="19" rx="2.5" /><path d="M10.5 18h3" /><path d="M12 8v5M9.5 10.5h5" /></I>;
