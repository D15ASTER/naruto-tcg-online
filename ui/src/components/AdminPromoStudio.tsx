import { createPortal } from 'react-dom';
import { ArtImg, isProtectedArt } from './ProtectedArtCanvas';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type PointerEvent as RPointerEvent } from 'react';
import logoWhiteUrl from '../assets/ntcgo-logo-white.png';
import { useCustomCards } from '../lib/art';
import { NarutoHoloCard } from './NarutoHoloCard';
import {
  getPromoTemplate,
  PROMO_TEMPLATES,
  STAGE_H,
  STAGE_W,
  X_LOGO_PATH,
  type PromoTemplateId,
} from '../lib/promoTemplates';
import {
  CARD_ASPECT,
  createPreset,
  exportPromoPosterPng,
  getPromoCardCatalog,
  type PromoCardItem,
  type PromoCaptionItem,
  type PromoCtaItem,
  type PromoDoc,
  type PromoFontWeight,
  type PromoItem,
  type PromoTextItem,
} from '../lib/promoRenderer';

const SNAP_THRESHOLD = 12; // stage px in 1080x1350 space
const WEIGHT_OPTIONS: Array<[PromoFontWeight, string]> = [
  [300, 'Thin'],
  [400, 'Regular'],
  [800, 'Bold'],
];
const SWATCH_COLORS = ['#ffffff', '#e86a0c', '#ffd86a', '#ef4444', '#38bdf8', '#22c55e', '#c084fc', '#0f172a'];

interface GuideLines {
  x: number | null;
  y: number | null;
}

interface DragState {
  itemId: string;
  partnerId: string | null;
  startClientX: number;
  startClientY: number;
  startX: number;
  startY: number;
  partnerStartX: number;
  partnerStartY: number;
}

function nextId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function LinkSvg() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
    </svg>
  );
}

function UnlinkSvg() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18.84 12.25l1.72-1.71a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
      <path d="M5.17 11.75l-1.71 1.71a5 5 0 0 0 7.07 7.07l1.71-1.71" />
      <line x1="2" y1="2" x2="22" y2="22" />
    </svg>
  );
}

function ShareSvg() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3v12" />
      <path d="m7 8 5-5 5 5" />
      <path d="M20 15v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-4" />
    </svg>
  );
}

function UndoSvg({ redo = false }: { redo?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
      style={redo ? { transform: 'scaleX(-1)' } : undefined}>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </svg>
  );
}

function BackgroundSvgOverlay({ templateId }: { templateId: PromoTemplateId }) {
  switch (templateId) {
    case 'bg-1-naruto-orange':
      return (
        <svg className="ps-bg-svg" viewBox="0 0 1080 1350" preserveAspectRatio="none" aria-hidden="true">
          <path d="M1080 540 C 950 760, 790 1030, 440 1350 L1080 1350 Z" fill="#f68c47" />
          <path d="M1080 930 C 1010 1060, 920 1200, 760 1350 L1080 1350 Z" fill="#f1f1f1" />
          <path d="M0 1012 C 18 994, 36 964, 46 922 C 54 890, 56 862, 53 838 C 66 880, 62 934, 44 974 C 31 1000, 16 1022, 0 1036 Z" fill="#fff" />
        </svg>
      );
    case 'bg-5-crimson-ember':
      return (
        <svg className="ps-bg-svg" viewBox="0 0 1080 1350" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 1020 L1080 720 L1080 1350 L0 1350 Z" fill="#e00020" opacity="0.16" />
          <path d="M0 1150 L1080 920 L1080 1350 L0 1350 Z" fill="#d80018" opacity="0.18" />
        </svg>
      );
    case 'bg-6-midnight-chakra':
      return (
        <svg className="ps-bg-svg" viewBox="0 0 1080 1350" preserveAspectRatio="none" aria-hidden="true">
          <path d="M1080 680 L0 1060 L0 1350 L1080 1350 Z" fill="#00d0e8" opacity="0.14" />
          <path d="M1080 900 L0 1180 L0 1350 L1080 1350 Z" fill="#00a8d0" opacity="0.16" />
        </svg>
      );
    case 'bg-7-card-green':
      return (
        <svg className="ps-bg-svg" viewBox="0 0 1080 1350" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 1020 L1080 720 L1080 1350 L0 1350 Z" fill="#199b8c" opacity="0.14" />
          <path d="M0 1150 L1080 920 L1080 1350 L0 1350 Z" fill="#0d9e50" opacity="0.14" />
        </svg>
      );
    case 'bg-8-card-white':
      return (
        <svg className="ps-bg-svg" viewBox="0 0 1080 1350" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 1020 L1080 720 L1080 1350 L0 1350 Z" fill="#94a3b8" opacity="0.16" />
          <path d="M0 1150 L1080 920 L1080 1350 L0 1350 Z" fill="#64748b" opacity="0.14" />
        </svg>
      );
    case 'bg-9-card-black':
      return (
        <svg className="ps-bg-svg" viewBox="0 0 1080 1350" preserveAspectRatio="none" aria-hidden="true">
          <path d="M1080 680 L0 1060 L0 1350 L1080 1350 Z" fill="#94a3b8" opacity="0.09" />
          <path d="M1080 900 L0 1180 L0 1350 L1080 1350 Z" fill="#64748b" opacity="0.11" />
        </svg>
      );
    default:
      return null;
  }
}


type PopupKind = 'card' | 'text' | 'size' | 'link' | 'bg' | 'layout' | null;

function holoVarsFor(item: PromoCardItem): CSSProperties {
  const px = 50 + item.foilTiltX * 42;
  const py = 50 + item.foilTiltY * 42;
  return {
    '--pointer-x': px.toFixed(1) + '%',
    '--pointer-y': py.toFixed(1) + '%',
    '--background-x': (37 + (px / 100) * 26).toFixed(1) + '%',
    '--background-y': (37 + (py / 100) * 26).toFixed(1) + '%',
    '--pointer-from-center': Math.min(1, Math.hypot(item.foilTiltX, item.foilTiltY)).toFixed(3),
    '--pointer-from-top': (py / 100).toFixed(3),
    '--pointer-from-left': (px / 100).toFixed(3),
    '--card-opacity': item.showFoil ? '1' : '0',
  } as CSSProperties;
}

function DownloadSvg() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3v12m0 0 5-5m-5 5-5-5" />
      <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
    </svg>
  );
}

function XLogoSvg() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

function StudioModal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return createPortal(
    <div className="ps-modal-backdrop" onPointerDown={onClose}>
      <div className="ps-modal" role="dialog" aria-modal="true" aria-label={title} onPointerDown={(e) => e.stopPropagation()}>
        <div className="ps-modal-head">
          <h3>{title}</h3>
          <button type="button" className="adm-btn primary ps-modal-done" onClick={onClose}>Done</button>
        </div>
        <div className="ps-modal-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

function Swatches({ value, onPick }: { value: string; onPick: (c: string) => void }) {
  return (
    <div className="ps-swatches">
      {SWATCH_COLORS.map((c) => (
        <button key={c} type="button" className={'ps-swatch' + (value === c ? ' on' : '')} style={{ background: c }} aria-label={c} onClick={() => onPick(c)} />
      ))}
      <input type="color" className="ps-color-input" value={value} onChange={(e) => onPick(e.target.value)} aria-label="Custom color" />
    </div>
  );
}

function WeightSeg({ value, onPick }: { value: PromoFontWeight; onPick: (w: PromoFontWeight) => void }) {
  return (
    <div className="set-seg" role="radiogroup" aria-label="Poppins weight">
      {WEIGHT_OPTIONS.map(([w, lbl]) => (
        <button key={w} type="button" className={value === w ? 'on' : ''} style={{ fontWeight: w }} onClick={() => onPick(w)}>{lbl}</button>
      ))}
    </div>
  );
}

function Slider({ label, min, max, step = 1, value, onChange, onReset, onGestureStart, onGestureEnd }: {
  label: string; min: number; max: number; step?: number; value: number; onChange: (v: number) => void; onReset?: () => void; onGestureStart?: () => void; onGestureEnd?: () => void;
}) {
  return (
    <label className="ps-field">
      <span>
        {label}
        {onReset && <button type="button" className="ps-mini-reset" onClick={onReset}>0°</button>}
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))}
        onPointerDown={onGestureStart} onKeyDown={onGestureStart} onPointerUp={onGestureEnd} onPointerCancel={onGestureEnd} onBlur={onGestureEnd} />
    </label>
  );
}

export function AdminPromoStudio() {
  const customCards = useCustomCards();
  const catalog = useMemo(() => getPromoCardCatalog(customCards), [customCards]);
  const catalogMap = useMemo(() => new Map(catalog.map((e) => [e.artId, e])), [catalog]);

  const [doc, setDoc] = useState<PromoDoc>(() => createPreset('two-card'));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [snapMode, setSnapMode] = useState<boolean>(true);
  const [guides, setGuides] = useState<GuideLines>({ x: null, y: null });
  const [exporting, setExporting] = useState(false);
  const [shareOut, setShareOut] = useState<{ file: File; url: string; canNativeShare: boolean } | null>(null);
  const shareUrlRef = useRef<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [cardQuery, setCardQuery] = useState('');
  const [cardFilter, setCardFilter] = useState<'featured' | 'leaders' | 'all'>('featured');
  const [popup, setPopup] = useState<PopupKind>(null);
  const [mirror, setMirror] = useState(false);
  const [, setHistVer] = useState(0);
  const pastRef = useRef<PromoDoc[]>([]);
  const futureRef = useRef<PromoDoc[]>([]);

  // Stage fits BOTH available width and height (4:5) so the whole poster is always visible.
  const stageWrapRef = useRef<HTMLDivElement>(null);
  const [stageScale, setStageScale] = useState(0.32);
  useEffect(() => {
    const el = stageWrapRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0 && h > 0) setStageScale(Math.min(w / STAGE_W, h / STAGE_H));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Revoke the Quick Share preview URL on unmount.
  useEffect(() => {
    shareUrlRef.current = shareOut?.url ?? null;
  }, [shareOut]);
  useEffect(() => () => { if (shareUrlRef.current) URL.revokeObjectURL(shareUrlRef.current); }, []);

  const flashStatus = useCallback((msg: string) => {
    setStatus(msg);
    window.setTimeout(() => setStatus((cur) => (cur === msg ? null : cur)), 3200);
  }, []);

  const selected = useMemo(() => doc.items.find((it) => it.id === selectedId) ?? null, [doc.items, selectedId]);
  const partnerItem = useMemo(
    () => (selected?.lockedTo ? doc.items.find((it) => it.id === selected.lockedTo) ?? null : null),
    [doc.items, selected],
  );

  /** A non-card item linked to a card takes that card's rotation and 3D tilt 1:1. */
  const followCardTilt = (items: PromoItem[]): PromoItem[] =>
    items.map((it) => {
      const card = it.kind !== 'card' && it.lockedTo ? items.find((c) => c.id === it.lockedTo && c.kind === 'card') : undefined;
      return card && card.kind === 'card' ? { ...it, rotation: card.rotation || 0, tiltY: card.tiltY || 0, tiltX: card.tiltX || 0 } : it;
    });

  const updateItem = useCallback((id: string, patch: Partial<PromoItem>) => {
    setDoc((prev) => {
      let items = prev.items.map((it) => (it.id === id ? ({ ...it, ...patch } as PromoItem) : it));
      if ('tiltY' in patch || 'tiltX' in patch || 'rotation' in patch) items = followCardTilt(items);
      const next = { ...prev, items };
      return mirrorRef.current ? mirrorFrom(next, id) : next;
    });
  }, []);

  // One history snapshot per gesture / discrete action (capped at 50).
  const docRef = useRef(doc);
  docRef.current = doc;
  const pushHistory = useCallback((snap: PromoDoc = docRef.current) => {
    pastRef.current = [...pastRef.current.slice(-49), snap];
    futureRef.current = [];
    setHistVer((v) => v + 1);
  }, []);
  const gestureRef = useRef(false); // slider / typing session already snapshotted
  const beginGesture = () => {
    if (!gestureRef.current) pushHistory();
    gestureRef.current = true;
  };
  const endGesture = () => { gestureRef.current = false; };
  const textEditProps = { onFocus: endGesture, onBlur: endGesture, onChangeCapture: beginGesture };

  const restore = (d: PromoDoc) => {
    setDoc(d);
    setSelectedId((id) => (id && d.items.some((it) => it.id === id) ? id : null));
  };
  const undo = useCallback(() => {
    const prev = pastRef.current.pop();
    if (!prev) return;
    futureRef.current.push(docRef.current);
    restore(prev);
    setPopup(null);
    setHistVer((v) => v + 1);
  }, []);
  const redo = useCallback(() => {
    const next = futureRef.current.pop();
    if (!next) return;
    pastRef.current.push(docRef.current);
    restore(next);
    setPopup(null);
    setHistVer((v) => v + 1);
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (!(e.metaKey || e.ctrlKey) || t?.closest('textarea, select, [contenteditable], input:not([type=range]):not([type=checkbox]):not([type=color])')) return;
      const k = e.key.toLowerCase();
      if (k === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if (k === 'y') { e.preventDefault(); redo(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  const cardCount = doc.items.filter((it) => it.kind === 'card').length;
  const mirrorRef = useRef(false);
  mirrorRef.current = mirror && cardCount === 2;

  /** Source card = the card being edited, or the card a linked box belongs to, else Card 1. */
  const mirrorFrom = (d: PromoDoc, sourceId: string | null, fallbackFirst = false): PromoDoc => {
    const cards = d.items.filter((it): it is PromoCardItem => it.kind === 'card');
    if (cards.length !== 2) return d;
    const srcItem = d.items.find((it) => it.id === sourceId);
    const src = (srcItem?.kind === 'card' ? srcItem : cards.find((c) => c.id === srcItem?.lockedTo)) ?? (fallbackFirst ? cards[0] : undefined);
    if (!src) return d; // editing an unlinked text/box/CTA never re-syncs the cards
    const dst = cards.find((c) => c.id !== src.id)!;
    const srcBox = src.lockedTo ? d.items.find((it) => it.id === src.lockedTo) : undefined;
    const dstBox = dst.lockedTo ? d.items.find((it) => it.id === dst.lockedTo) : undefined;
    return {
      ...d,
      items: d.items.map((it) => {
        if (it.id === dst.id) {
          return { ...it, x: STAGE_W - src.x, y: src.y, width: src.width, height: src.height, rotation: -src.rotation,
            tiltY: -(src.tiltY || 0), tiltX: src.tiltX || 0, showFoil: src.showFoil, foilTiltX: -src.foilTiltX, foilTiltY: src.foilTiltY } as PromoItem;
        }
        if (srcBox && dstBox && it.id === dstBox.id) {
          const m = { ...it, x: STAGE_W - srcBox.x, y: srcBox.y, width: srcBox.width, height: srcBox.height,
            rotation: dstBox.kind === 'card' ? dstBox.rotation : -(src.rotation || 0),
            tiltY: dstBox.kind === 'card' ? dstBox.tiltY : -(src.tiltY || 0), tiltX: dstBox.kind === 'card' ? dstBox.tiltX : src.tiltX || 0 };
          return ('fontSize' in srcBox && 'fontSize' in m ? { ...m, fontSize: srcBox.fontSize } : m) as PromoItem;
        }
        return it;
      }),
    };
  };

  const toggleMirror = () => {
    if (mirror) { setMirror(false); return; }
    setMirror(true);
    if (cardCount !== 2) return;
    pushHistory();
    setDoc((prev) => { const m = mirrorFrom(prev, selectedId, true); return { ...m, items: followCardTilt(m.items) }; });
    flashStatus('Mirror on: cards synced symmetrically');
  };

  const linkPair = useCallback((idA: string, idB: string) => {
    if (idA === idB) return;
    pushHistory();
    setDoc((prev) => {
      const next = {
        ...prev,
        items: followCardTilt(prev.items.map((it) => {
          if (it.id === idA) return { ...it, lockedTo: idB };
          if (it.id === idB) return { ...it, lockedTo: idA };
          if (it.lockedTo === idA || it.lockedTo === idB) return { ...it, lockedTo: null };
          return it;
        })),
      };
      return mirrorRef.current ? mirrorFrom(next, idA) : next;
    });
    flashStatus('Items locked together');
  }, [flashStatus]);

  const unlinkItem = useCallback((id: string) => {
    pushHistory();
    setDoc((prev) => ({
      ...prev,
      items: prev.items.map((it) => (it.id === id || it.lockedTo === id ? { ...it, lockedTo: null } : it)),
    }));
    flashStatus('Pair unlocked');
  }, [flashStatus]);

  const alignAndLockUnder = useCallback((cardId: string, boxId: string) => {
    pushHistory();
    setDoc((prev) => {
      const card = prev.items.find((it) => it.id === cardId);
      const box = prev.items.find((it) => it.id === boxId);
      if (!card || !box) return prev;
      const targetY = clamp(Math.round(card.y + card.height / 2 + box.height / 2 + 24), 80, STAGE_H - 80);
      return {
        ...prev,
        items: followCardTilt(prev.items.map((it) => {
          if (it.id === cardId) return { ...it, lockedTo: boxId };
          if (it.id === boxId) return { ...it, x: card.x, y: targetY, lockedTo: cardId };
          if (it.lockedTo === cardId || it.lockedTo === boxId) return { ...it, lockedTo: null };
          return it;
        })),
      };
    });
    flashStatus('Aligned & locked together');
  }, [flashStatus]);

  // Dragging with Snap / Free, locked-pair movement, and tap-vs-drag detection
  const dragRef = useRef<(DragState & { moved: boolean; wasSelected: boolean }) | null>(null);
  const itemsRef = useRef(doc.items);
  itemsRef.current = doc.items;
  const lastTapRef = useRef<{ id: string; t: number }>({ id: '', t: 0 });

  const onItemPointerDown = (e: RPointerEvent<HTMLDivElement>, item: PromoItem) => {
    e.stopPropagation();
    const partner = item.lockedTo ? itemsRef.current.find((it) => it.id === item.lockedTo) : null;
    dragRef.current = {
      itemId: item.id,
      partnerId: partner ? partner.id : null,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startX: item.x,
      startY: item.y,
      partnerStartX: partner?.x ?? 0,
      partnerStartY: partner?.y ?? 0,
      moved: false,
      wasSelected: item.id === selectedId,
    };
    setSelectedId(item.id);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  const onItemPointerMove = (e: RPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d) return;
    e.stopPropagation();
    if (!d.moved) {
      if (Math.hypot(e.clientX - d.startClientX, e.clientY - d.startClientY) <= 6) return;
      d.moved = true;
      pushHistory();
    }
    const rawDx = (e.clientX - d.startClientX) / stageScale;
    const rawDy = (e.clientY - d.startClientY) / stageScale;
    let nextX = d.startX + rawDx;
    let nextY = d.startY + rawDy;
    let guideX: number | null = null;
    let guideY: number | null = null;

    if (snapMode) {
      const moving = itemsRef.current.find((it) => it.id === d.itemId);
      if (moving) {
        const rad = ((moving.rotation || 0) * Math.PI) / 180;
        const ac = Math.abs(Math.cos(rad));
        const as = Math.abs(Math.sin(rad));
        const hw = (moving.width / 2) * ac + (moving.height / 2) * as;
        const hh = (moving.width / 2) * as + (moving.height / 2) * ac;
        const xTargets: number[] = [STAGE_W / 2];
        const yTargets: number[] = [STAGE_H / 2];
        for (const other of itemsRef.current) {
          if (other.id === d.itemId || other.id === d.partnerId) continue;
          const r2 = ((other.rotation || 0) * Math.PI) / 180;
          const c2 = Math.abs(Math.cos(r2));
          const s2 = Math.abs(Math.sin(r2));
          const ow = (other.width / 2) * c2 + (other.height / 2) * s2;
          const oh = (other.width / 2) * s2 + (other.height / 2) * c2;
          xTargets.push(other.x - ow, other.x, other.x + ow);
          yTargets.push(other.y - oh, other.y, other.y + oh);
        }
        let bestXDist = SNAP_THRESHOLD + 1;
        for (const target of xTargets) {
          for (const offset of [-hw, 0, hw]) {
            const dist = Math.abs(nextX + offset - target);
            if (dist < bestXDist) {
              bestXDist = dist;
              nextX = target - offset;
              guideX = target;
            }
          }
        }
        if (bestXDist > SNAP_THRESHOLD) guideX = null;
        let bestYDist = SNAP_THRESHOLD + 1;
        for (const target of yTargets) {
          for (const offset of [-hh, 0, hh]) {
            const dist = Math.abs(nextY + offset - target);
            if (dist < bestYDist) {
              bestYDist = dist;
              nextY = target - offset;
              guideY = target;
            }
          }
        }
        if (bestYDist > SNAP_THRESHOLD) guideY = null;
      }
    }

    const finalDx = Math.round(nextX - d.startX);
    const finalDy = Math.round(nextY - d.startY);
    setGuides({ x: guideX, y: guideY });
    setDoc((prev) => {
      const next = {
        ...prev,
        items: prev.items.map((it) => {
          if (it.id === d.itemId) return { ...it, x: Math.round(d.startX + finalDx), y: Math.round(d.startY + finalDy) };
          if (d.partnerId && it.id === d.partnerId) {
            return { ...it, x: Math.round(d.partnerStartX + finalDx), y: Math.round(d.partnerStartY + finalDy) };
          }
          return it;
        }),
      };
      return mirrorRef.current ? mirrorFrom(next, d.itemId) : next;
    });
  };

  const onItemPointerUp = (e: RPointerEvent<HTMLDivElement>, item: PromoItem) => {
    const d = dragRef.current;
    if (!d) return;
    dragRef.current = null;
    setGuides({ x: null, y: null });
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (d.moved || e.type === 'pointercancel') return;
    // Tap
    if (item.kind === 'card') {
      setPopup('card');
      return;
    }
    const now = Date.now();
    if (d.wasSelected && lastTapRef.current.id === item.id && now - lastTapRef.current.t < 350) setPopup('text');
    lastTapRef.current = { id: item.id, t: now };
  };

  const addItem = (kind: PromoItem['kind']) => {
    const count = doc.items.filter((i) => i.kind === kind).length + 1;
    let item: PromoItem;
    if (kind === 'card') {
      const w = 360;
      item = {
        id: nextId('card'), kind: 'card', label: 'Card ' + count, x: 540, y: 560, width: w, height: Math.round(w * CARD_ASPECT),
        rotation: 0, cardKey: 'ST01-001-CUSTOM', foilTiltX: 0.2, foilTiltY: -0.2, showFoil: true, tiltY: 0, tiltX: 0,
      };
    } else if (kind === 'caption') {
      item = {
        id: nextId('cap'), kind: 'caption', label: 'Box ' + count, x: 540, y: 910, width: 440, height: 146, rotation: 0,
        topText: 'Win 5 Online Matches\nwith your Leader', highlightText: 'UNLOCK ALT ART', accentText: 'REWARD',
        accentColor: '#e86a0c', fontWeight: 400, fontSize: 21,
      };
    } else if (kind === 'cta') {
      item = {
        id: nextId('cta'), kind: 'cta', label: 'CTA ' + count, x: 540, y: 1185, width: 430, height: 76, rotation: 0,
        text: 'narutotcgonline.com', fontWeight: 800, fontSize: 29, bgColor: '#e86a0c', textColor: '#ffffff',
      };
    } else {
      item = {
        id: nextId('txt'), kind: 'text', label: 'Text ' + count, x: 540, y: 230, width: 860, height: 78, rotation: 0,
        text: 'NEW EVENT LIVE', fontWeight: 800, fontSize: 54, color: '#ffffff', letterSpacing: 3, uppercase: true,
      };
    }
    pushHistory();
    setDoc((prev) => ({ ...prev, items: [...prev.items, item] }));
    setSelectedId(item.id);
    setPopup(kind === 'card' ? 'card' : null);
  };

  const duplicateSelected = () => {
    if (!selected) return;
    const copy: PromoItem = {
      ...selected,
      id: nextId(selected.kind),
      label: selected.label + ' Copy',
      x: clamp(selected.x + 28, 80, STAGE_W - 80),
      y: clamp(selected.y + 28, 80, STAGE_H - 80),
      lockedTo: null,
    };
    pushHistory();
    setDoc((prev) => ({ ...prev, items: [...prev.items, copy] }));
    setSelectedId(copy.id);
  };

  const deleteSelected = () => {
    if (!selected) return;
    pushHistory();
    const id = selected.id;
    setDoc((prev) => ({
      ...prev,
      items: prev.items.filter((it) => it.id !== id).map((it) => (it.lockedTo === id ? { ...it, lockedTo: null } : it)),
    }));
    setSelectedId(null);
    setPopup(null);
  };

  const moveLayer = (dir: -1 | 1) => {
    if (!selected) return;
    pushHistory();
    setDoc((prev) => {
      const idx = prev.items.findIndex((it) => it.id === selected.id);
      const next = idx + dir;
      if (idx < 0 || next < 0 || next >= prev.items.length) return prev;
      const items = [...prev.items];
      const [moved] = items.splice(idx, 1);
      items.splice(next, 0, moved);
      return { ...prev, items };
    });
  };

  const hasProtectedArt = doc.items.some((it) => it.kind === 'card' && isProtectedArt((it as PromoCardItem).cardKey));

  const handleExport = async () => {
    if (hasProtectedArt) { flashStatus('Protected artist card — PNG export disabled'); return; }
    setExporting(true);
    setStatus(null);
    try {
      const { blob, filename } = await exportPromoPosterPng(doc, logoWhiteUrl);
      const file = new File([blob], filename, { type: 'image/png' });
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      const canNativeShare = typeof nav.share === 'function' && !!nav.canShare?.({ files: [file] });
      setShareOut({ file, url: URL.createObjectURL(blob), canNativeShare });
    } catch (ex) {
      flashStatus(ex instanceof Error ? ex.message : 'Export failed');
    } finally {
      setExporting(false);
    }
  };

  const closeShare = useCallback(() => {
    setShareOut((cur) => {
      if (cur) URL.revokeObjectURL(cur.url);
      return null;
    });
  }, []);

  const downloadShare = () => {
    if (!shareOut) return;
    const a = document.createElement('a');
    a.href = shareOut.url;
    a.download = shareOut.file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    flashStatus('Saved HQ 1080×1350 PNG');
  };

  const nativeShare = async () => {
    if (!shareOut) return;
    try {
      await navigator.share({ files: [shareOut.file], title: 'Naruto TCG Online Promo' });
    } catch (err) {
      if (!(err instanceof Error && err.name === 'AbortError')) flashStatus('Share unavailable, use Download');
    }
  };

  const openX = () => {
    window.open('https://x.com/compose/post', '_blank', 'noopener,noreferrer');
  };

  const filteredCards = useMemo(() => {
    const q = cardQuery.trim().toLowerCase();
    return catalog.filter((entry) => {
      if (q) return entry.label.toLowerCase().includes(q) || entry.artId.toLowerCase().includes(q) || entry.tag.toLowerCase().includes(q);
      if (cardFilter === 'featured') return ['Gold Holo', 'Custom Alt', 'Alt Art', 'Leader'].includes(entry.tag);
      if (cardFilter === 'leaders') return entry.card.type === 'leader';
      return true;
    });
  }, [catalog, cardQuery, cardFilter]);

  const applyPreset = (kind: 'one-card' | 'two-card' | 'three-card') => {
    pushHistory();
    setDoc(createPreset(kind));
    setSelectedId(null);
    setPopup(null);
  };

  const tpl = getPromoTemplate(doc.templateId);
  const selCard = selected?.kind === 'card' ? selected : null;
  const closePopup = () => setPopup(null);

  return (
    <div className="ps-wrap ps-studio">
      {/* 1. Top utility bar */}
      <div className="ps-topbar">
        <div className="set-seg ps-snap-seg" role="radiogroup" aria-label="Placement mode">
          <button type="button" className={snapMode ? 'on' : ''} onClick={() => setSnapMode(true)}>Snap</button>
          <button type="button" className={!snapMode ? 'on' : ''} onClick={() => setSnapMode(false)}>Free</button>
        </div>
        <button type="button" className="adm-btn ps-top-btn" onClick={() => setPopup('bg')}>BG</button>
        <button type="button" className="adm-btn ps-top-btn" onClick={() => setPopup('layout')}>Layout</button>
        {cardCount === 2 && (
          <button type="button" className={'adm-btn ps-top-btn ps-mirror-btn' + (mirror ? ' on' : '')} aria-pressed={mirror} onClick={toggleMirror}>Mirror</button>
        )}
        <button type="button" className="adm-btn ps-top-btn ps-hist-btn" aria-label="Undo" title="Undo" disabled={!pastRef.current.length} onClick={undo}><UndoSvg /></button>
        <button type="button" className="adm-btn ps-top-btn ps-hist-btn" aria-label="Redo" title="Redo" disabled={!futureRef.current.length} onClick={redo}><UndoSvg redo /></button>
        {status && <span className="ps-status">{status}</span>}
        <button type="button" className="adm-btn primary ps-top-btn ps-export-btn" disabled={exporting || hasProtectedArt} onClick={() => void handleExport()}>
          <ShareSvg />
          <span>{exporting ? 'Rendering…' : 'Export'}</span>
        </button>
        {hasProtectedArt && <span className="ps-status">Protected artist card — PNG export disabled</span>}
      </div>

      {/* 2. Centered poster stage */}
      <div className="ps-stage-shell" ref={stageWrapRef}>
        <div
          className="ps-stage-aspect"
          style={{ width: STAGE_W * stageScale, height: STAGE_H * stageScale }}
          onPointerDown={() => setSelectedId(null)}
        >
          <div className="ps-stage" style={{ width: STAGE_W, height: STAGE_H, transform: 'scale(' + stageScale + ')', background: tpl.stageBg }}>
            <BackgroundSvgOverlay templateId={tpl.id} />
            {tpl.hasFrame && (
              <div className="ps-frame" style={{ border: tpl.frameWidth + 'px solid ' + tpl.frameBorder, boxShadow: tpl.frameInsetShadow }} />
            )}
            <img className="ps-logo" src={logoWhiteUrl} alt="" draggable={false} style={{ top: tpl.logoTop, width: tpl.logoWidth, filter: tpl.logoFilter }} />
            <div className="ps-side ps-side-l" style={{ color: tpl.sideColor }}>Naruto TCG Online</div>
            <div className="ps-side ps-side-r" style={{ color: tpl.sideColor }}>Naruto TCG Online</div>
            <div className="ps-x-badge" style={{ left: tpl.xBadgeLeft, color: tpl.xBadgeColor }}>
              <svg viewBox="0 0 24 24" width="23" height="23" aria-hidden="true">
                <path d={X_LOGO_PATH} fill={tpl.xSvgFill} />
              </svg>
              <span>@NarutoTCGOnline</span>
            </div>
            <div className="ps-legal" style={{ right: tpl.legalRight, bottom: tpl.legalBottom, color: tpl.legalColor }}>
              Unofficial Fan-Made<br />Simulator
            </div>

            {guides.x !== null && <div className="ps-guide-v" style={{ left: guides.x }} />}
            {guides.y !== null && <div className="ps-guide-h" style={{ top: guides.y }} />}

            {doc.items.map((item) => {
              const isSel = item.id === selectedId;
              const isLinkedToSel = Boolean(selected?.lockedTo && selected.lockedTo === item.id);
              const isCard = item.kind === 'card';
              const linkedCard = !isCard && item.lockedTo ? doc.items.find((c) => c.id === item.lockedTo && c.kind === 'card') : undefined;
              const ang = linkedCard ?? item;
              const itemStyle: CSSProperties = {
                left: item.x - item.width / 2,
                top: item.y - item.height / 2,
                width: item.width,
                height: item.height,
                transform: isCard || linkedCard || item.tiltY || item.tiltX
                  ? 'perspective(900px) rotateY(' + (ang.tiltY || 0) + 'deg) rotateX(' + (ang.tiltX || 0) + 'deg) rotateZ(' + (ang.rotation || 0) + 'deg)'
                  : item.rotation ? 'rotate(' + item.rotation + 'deg)' : undefined,
                // Pivot at the linked card's center so card + box move as one rigid 3D plane.
                transformOrigin: linkedCard
                  ? 50 + ((linkedCard.x - item.x) / item.width) * 100 + '% ' + (50 + ((linkedCard.y - item.y) / item.height) * 100) + '%'
                  : undefined,
              };
              return (
                <div
                  key={item.id}
                  className={'ps-item' + (isSel ? ' sel' : '') + (isLinkedToSel ? ' linked-peer' : '')}
                  style={itemStyle}
                  onPointerDown={(e) => onItemPointerDown(e, item)}
                  onPointerMove={onItemPointerMove}
                  onPointerUp={(e) => onItemPointerUp(e, item)}
                  onPointerCancel={(e) => onItemPointerUp(e, item)}
                >
                  {item.kind === 'card' && (() => {
                    const entry = catalogMap.get(item.cardKey);
                    return (
                      <NarutoHoloCard
                        card={entry?.card}
                        artId={item.cardKey}
                        active={false}
                        glossOverride={item.showFoil ? undefined : 'common'}
                        className="ps-holo-card"
                        style={holoVarsFor(item)}
                      >
                        {entry?.artUrl && <ArtImg className="ps-card-img" src={entry.artUrl} alt={entry.label} draggable={false} />}
                      </NarutoHoloCard>
                    );
                  })()}

                  {item.kind === 'caption' && (
                    <div className="ps-caption-box" style={{ fontFamily: "'Poppins', sans-serif", ['--ps-cap-accent' as string]: item.accentColor }}>
                      <div className="ps-cap-top" style={{ fontWeight: item.fontWeight, fontSize: item.fontSize }}>{item.topText}</div>
                      {(item.highlightText || item.accentText) && (
                        <div className="ps-cap-bot" style={{ fontWeight: item.fontWeight === 300 ? 400 : 800, fontSize: Math.round(item.fontSize * 1.06) }}>
                          {item.highlightText && <span>{item.highlightText} </span>}
                          {item.accentText && <span style={{ color: item.accentColor }}>{item.accentText}</span>}
                        </div>
                      )}
                    </div>
                  )}

                  {item.kind === 'text' && (
                    <div
                      className="ps-text-el"
                      style={{
                        fontFamily: "'Poppins', sans-serif",
                        fontWeight: item.fontWeight,
                        fontSize: item.fontSize,
                        color: item.color,
                        letterSpacing: item.letterSpacing,
                        textTransform: item.uppercase ? 'uppercase' : 'none',
                      }}
                    >
                      {item.text}
                    </div>
                  )}

                  {item.kind === 'cta' && (
                    <div
                      className="ps-cta-pill"
                      style={{ fontFamily: "'Poppins', sans-serif", fontWeight: item.fontWeight, fontSize: item.fontSize, background: item.bgColor, color: item.textColor }}
                    >
                      {item.text}
                    </div>
                  )}

                  {item.lockedTo && (
                    <span className="ps-link-dot" title="Locked pair" aria-hidden="true"><LinkSvg /></span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* 3. Bottom tool dock */}
      <div className="ps-dock">
        {selected ? (
          <>
            <span className="ps-dock-name">{selected.label}{partnerItem ? ' 🔗' : ''}</span>
            <div className="ps-dock-actions">
              {selCard ? (
                <button type="button" className="adm-btn primary" onClick={() => setPopup('card')}>Card &amp; Shine</button>
              ) : (
                <button type="button" className="adm-btn primary" onClick={() => setPopup('text')}>Edit Text</button>
              )}
              <button type="button" className="adm-btn" onClick={() => setPopup('size')}>{selCard ? 'Size' : 'Size/Tilt'}</button>
              <button type="button" className="adm-btn" onClick={() => setPopup('link')}><LinkSvg /> Link</button>
              <button type="button" className="adm-btn" onClick={() => moveLayer(1)}>Order</button>
              <button type="button" className="adm-btn ps-danger" onClick={deleteSelected}>Delete</button>
            </div>
          </>
        ) : (
          <span className="ps-dock-hint">Tap any item to edit · Drag to move</span>
        )}
      </div>

      {/* Card, 3D Tilt & Shine pop-up */}
      {popup === 'card' && selCard && (
        <StudioModal title={selCard.label + ' · 3D Tilt & Shine'} onClose={closePopup}>
          <div className="ps-mini-stage">
            <div
              className="ps-mini-card"
              style={{ transform: 'perspective(900px) rotateY(' + (selCard.tiltY || 0) + 'deg) rotateX(' + (selCard.tiltX || 0) + 'deg) rotateZ(' + selCard.rotation + 'deg)' }}
            >
              {(() => {
                const entry = catalogMap.get(selCard.cardKey);
                return (
                  <NarutoHoloCard
                    card={entry?.card}
                    artId={selCard.cardKey}
                    active={false}
                    glossOverride={selCard.showFoil ? undefined : 'common'}
                    className="ps-holo-card"
                    style={holoVarsFor(selCard)}
                  >
                    {entry?.artUrl && <ArtImg className="ps-card-img" src={entry.artUrl} alt={entry.label} draggable={false} />}
                  </NarutoHoloCard>
                );
              })()}
            </div>
          </div>

          {cardCount === 2 && (
            <button type="button" className={'adm-btn ps-mirror-btn' + (mirror ? ' on' : '')} aria-pressed={mirror} onClick={toggleMirror}>
              {mirror ? 'Mirror: ON · other card follows symmetrically' : 'Mirror: OFF · tap to sync both cards'}
            </button>
          )}

          <div className="ps-tilt-presets">
            <button type="button" className="adm-btn" onClick={() => { pushHistory(); updateItem(selCard.id, { tiltY: -18 } as Partial<PromoCardItem>); }}>Tilt Left ↙</button>
            <button type="button" className={'adm-btn' + (!selCard.tiltY && !selCard.tiltX ? ' on' : '')} onClick={() => { pushHistory(); updateItem(selCard.id, { tiltY: 0, tiltX: 0 } as Partial<PromoCardItem>); }}>Flat</button>
            <button type="button" className="adm-btn" onClick={() => { pushHistory(); updateItem(selCard.id, { tiltY: 18 } as Partial<PromoCardItem>); }}>Tilt Right ↘</button>
          </div>

          <Slider onGestureStart={beginGesture} onGestureEnd={endGesture} label={'3D Tilt Inward / Outward (' + (selCard.tiltY || 0) + '°)'} min={-30} max={30} value={selCard.tiltY || 0}
            onChange={(v) => updateItem(selCard.id, { tiltY: v } as Partial<PromoCardItem>)} />
          <Slider onGestureStart={beginGesture} onGestureEnd={endGesture} label={'3D Tilt Up / Down (' + (selCard.tiltX || 0) + '°)'} min={-25} max={25} value={selCard.tiltX || 0}
            onChange={(v) => updateItem(selCard.id, { tiltX: v } as Partial<PromoCardItem>)} />
          <Slider onGestureStart={beginGesture} onGestureEnd={endGesture} label={'2D Spin (' + selCard.rotation + '°)'} min={-25} max={25} value={selCard.rotation}
            onChange={(v) => updateItem(selCard.id, { rotation: v })} />
          <Slider onGestureStart={beginGesture} onGestureEnd={endGesture} label={'Card Size (' + Math.round(selCard.width) + 'px)'} min={180} max={680} value={selCard.width}
            onChange={(w) => updateItem(selCard.id, { width: w, height: Math.round(w * CARD_ASPECT) })} />

          <label className="evt-check ps-foil-check">
            <input type="checkbox" checked={selCard.showFoil} onChange={(e) => { pushHistory(); updateItem(selCard.id, { showFoil: e.target.checked } as Partial<PromoCardItem>); }} />
            <span>In-Game 4-Layer Holo Foil &amp; Emboss</span>
          </label>
          {selCard.showFoil && (
            <div className="ps-grid-2">
              <Slider onGestureStart={beginGesture} onGestureEnd={endGesture} label={'Sheen Angle X (' + Math.round(selCard.foilTiltX * 100) + '%)'} min={-1} max={1} step={0.05} value={selCard.foilTiltX}
                onChange={(v) => updateItem(selCard.id, { foilTiltX: v } as Partial<PromoCardItem>)} />
              <Slider onGestureStart={beginGesture} onGestureEnd={endGesture} label={'Sheen Angle Y (' + Math.round(selCard.foilTiltY * 100) + '%)'} min={-1} max={1} step={0.05} value={selCard.foilTiltY}
                onChange={(v) => updateItem(selCard.id, { foilTiltY: v } as Partial<PromoCardItem>)} />
            </div>
          )}

          <div className="ps-picker-head">
            <span className="ps-sub-title">Change Card / Variant</span>
            <input className="pvp-input" type="search" placeholder="Search card or variant (Naruto, Gold, Custom, ST01…)" value={cardQuery} onChange={(e) => setCardQuery(e.target.value)} />
            <div className="ps-filter-chips">
              {(['featured', 'leaders', 'all'] as const).map((f) => (
                <button key={f} type="button" className={'hm-chip' + (cardFilter === f ? ' on' : '')} onClick={() => setCardFilter(f)}>
                  {f === 'featured' ? 'Alts & Leaders' : f === 'leaders' ? 'Leaders' : 'All Cards'}
                </button>
              ))}
            </div>
          </div>
          <div className="ps-card-grid">
            {filteredCards.slice(0, 48).map((entry) => (
              <button key={entry.artId} type="button" className={'ps-card-opt' + (selCard.cardKey === entry.artId ? ' on' : '')}
                onClick={() => { pushHistory(); updateItem(selCard.id, { cardKey: entry.artId } as Partial<PromoCardItem>); }}>
                <ArtImg src={entry.artUrl} alt={entry.label} loading="lazy" />
                <span>{entry.label}</span>
                {entry.tag && <small>{entry.tag}</small>}
              </button>
            ))}
          </div>
        </StudioModal>
      )}

      {/* Edit Text / Box / CTA pop-up */}
      {popup === 'text' && selected && selected.kind !== 'card' && (
        <StudioModal title={'Edit ' + selected.label} onClose={closePopup}>
          {selected.kind === 'caption' && (
            <>
              <label className="ps-field">
                <span>Top Description</span>
                <textarea {...textEditProps} className="pvp-input" rows={2} value={selected.topText} onChange={(e) => updateItem(selected.id, { topText: e.target.value } as Partial<PromoCaptionItem>)} />
              </label>
              <div className="ps-grid-2">
                <label className="ps-field">
                  <span>Bottom Highlight</span>
                  <input {...textEditProps} className="pvp-input" type="text" value={selected.highlightText} onChange={(e) => updateItem(selected.id, { highlightText: e.target.value } as Partial<PromoCaptionItem>)} />
                </label>
                <label className="ps-field">
                  <span>Accent Word</span>
                  <input {...textEditProps} className="pvp-input" type="text" value={selected.accentText} onChange={(e) => updateItem(selected.id, { accentText: e.target.value } as Partial<PromoCaptionItem>)} />
                </label>
              </div>
            </>
          )}
          {selected.kind !== 'caption' && (
            <label className="ps-field">
              <span>Text</span>
              <input {...textEditProps} className="pvp-input" type="text" value={selected.text} onChange={(e) => updateItem(selected.id, { text: e.target.value } as Partial<PromoTextItem>)} />
            </label>
          )}
          <div className="ps-grid-2">
            <div className="ps-field">
              <span>Poppins Weight</span>
              <WeightSeg value={selected.fontWeight} onPick={(w) => { pushHistory(); updateItem(selected.id, { fontWeight: w } as Partial<PromoTextItem>); }} />
            </div>
            <Slider onGestureStart={beginGesture} onGestureEnd={endGesture} label={'Font Size (' + selected.fontSize + 'px)'} min={selected.kind === 'text' ? 20 : 14} max={selected.kind === 'text' ? 110 : 44}
              value={selected.fontSize} onChange={(v) => updateItem(selected.id, { fontSize: v } as Partial<PromoTextItem>)} />
          </div>
          {selected.kind === 'caption' && (
            <div className="ps-field"><span>Accent Color</span><Swatches value={selected.accentColor} onPick={(c) => { pushHistory(); updateItem(selected.id, { accentColor: c } as Partial<PromoCaptionItem>); }} /></div>
          )}
          {selected.kind === 'text' && (
            <>
              <div className="ps-field"><span>Color</span><Swatches value={selected.color} onPick={(c) => { pushHistory(); updateItem(selected.id, { color: c } as Partial<PromoTextItem>); }} /></div>
              <label className="evt-check">
                <input type="checkbox" checked={selected.uppercase} onChange={(e) => { pushHistory(); updateItem(selected.id, { uppercase: e.target.checked } as Partial<PromoTextItem>); }} />
                <span>UPPERCASE</span>
              </label>
            </>
          )}
          {partnerItem?.kind === 'card' ? (
            <span className="ps-dock-hint">Rotation &amp; 3D tilt locked 1:1 to linked {partnerItem.label} ({partnerItem.rotation || 0}°)</span>
          ) : (
            <>
          <Slider onGestureStart={beginGesture} onGestureEnd={endGesture} label={'Rotation (' + selected.rotation + '°)'} min={-45} max={45} value={selected.rotation}
            onChange={(v) => updateItem(selected.id, { rotation: v })}
            onReset={() => { if (selected.rotation !== 0) { pushHistory(); updateItem(selected.id, { rotation: 0 }); } }} />
            <div className="ps-grid-2">
              <Slider onGestureStart={beginGesture} onGestureEnd={endGesture} label={'3D Tilt Left / Right (' + (selected.tiltY || 0) + '°)'} min={-30} max={30} value={selected.tiltY || 0}
                onChange={(v) => updateItem(selected.id, { tiltY: v })} />
              <Slider onGestureStart={beginGesture} onGestureEnd={endGesture} label={'3D Tilt Up / Down (' + (selected.tiltX || 0) + '°)'} min={-25} max={25} value={selected.tiltX || 0}
                onChange={(v) => updateItem(selected.id, { tiltX: v })} />
            </div>
            </>
          )}

          {selected.kind === 'cta' && (
            <>
              <div className="ps-field"><span>Pill Color</span><Swatches value={selected.bgColor} onPick={(c) => { pushHistory(); updateItem(selected.id, { bgColor: c } as Partial<PromoCtaItem>); }} /></div>
              <div className="ps-field">
                <span>Text Color</span>
                <div className="set-seg" role="radiogroup" aria-label="CTA text color">
                  <button type="button" className={selected.textColor === '#ffffff' ? 'on' : ''} onClick={() => { pushHistory(); updateItem(selected.id, { textColor: '#ffffff' } as Partial<PromoCtaItem>); }}>White</button>
                  <button type="button" className={selected.textColor === '#0f172a' ? 'on' : ''} onClick={() => { pushHistory(); updateItem(selected.id, { textColor: '#0f172a' } as Partial<PromoCtaItem>); }}>Dark</button>
                </div>
              </div>
            </>
          )}
        </StudioModal>
      )}

      {/* Size / Tilt pop-up */}
      {popup === 'size' && selected && (
        <StudioModal title={selected.label + ' · Size'} onClose={closePopup}>
          <Slider onGestureStart={beginGesture} onGestureEnd={endGesture} label={'Width (' + Math.round(selected.width) + 'px)'} min={120} max={selected.kind === 'card' ? 680 : 1000} value={selected.width}
            onChange={(w) => updateItem(selected.id, selected.kind === 'card' ? { width: w, height: Math.round(w * CARD_ASPECT) } : { width: w })} />
          {selected.kind === 'caption' && (
            <Slider onGestureStart={beginGesture} onGestureEnd={endGesture} label={'Box Height (' + Math.round(selected.height) + 'px)'} min={96} max={260} value={selected.height} onChange={(h) => updateItem(selected.id, { height: h })} />
          )}
          {selected.kind !== 'card' && partnerItem?.kind === 'card' ? (
            <span className="ps-dock-hint">Rotation &amp; 3D tilt locked 1:1 to linked {partnerItem.label} ({partnerItem.rotation || 0}°)</span>
          ) : (
            <Slider onGestureStart={beginGesture} onGestureEnd={endGesture} label={'Rotation (' + selected.rotation + '°)'} min={selected.kind === 'card' ? -25 : -45} max={selected.kind === 'card' ? 25 : 45} value={selected.rotation} onChange={(v) => updateItem(selected.id, { rotation: v })}
              onReset={() => { if (selected.rotation !== 0) { pushHistory(); updateItem(selected.id, { rotation: 0 }); } }} />
          )}
        </StudioModal>
      )}

      {/* Link / Lock Together pop-up */}
      {popup === 'link' && selected && (
        <StudioModal title={selected.label + ' · Lock Together'} onClose={closePopup}>
          {partnerItem ? (
            <div className="ps-lock-row">
              <span className="ps-lock-pill"><LinkSvg /> Locked with <b>{partnerItem.label}</b></span>
              <button type="button" className="adm-btn" onClick={() => unlinkItem(selected.id)}><UnlinkSvg /> Unlink</button>
            </div>
          ) : (
            <>
              <label className="ps-lock-select-wrap">
                <span>Lock Together With</span>
                <select className="pvp-input adm-select" value="" onChange={(e) => { if (e.target.value) linkPair(selected.id, e.target.value); }}>
                  <option value="">Select item to lock…</option>
                  {doc.items.filter((it) => it.id !== selected.id).map((it) => (
                    <option key={it.id} value={it.id}>{it.label}{it.lockedTo ? ' (re-link)' : ''}</option>
                  ))}
                </select>
              </label>
              {selected.kind === 'caption' && doc.items.some((it) => it.kind === 'card') && (
                <button type="button" className="adm-btn" onClick={() => {
                  const cards = doc.items.filter((it) => it.kind === 'card');
                  const nearest = cards.sort((a, b) => Math.abs(a.x - selected.x) - Math.abs(b.x - selected.x))[0];
                  if (nearest) alignAndLockUnder(nearest.id, selected.id);
                }}><LinkSvg /> Align &amp; Lock Under Card</button>
              )}
              {selected.kind === 'card' && doc.items.some((it) => it.kind === 'caption') && (
                <button type="button" className="adm-btn" onClick={() => {
                  const boxes = doc.items.filter((it) => it.kind === 'caption');
                  const nearest = boxes.sort((a, b) => Math.abs(a.x - selected.x) - Math.abs(b.x - selected.x))[0];
                  if (nearest) alignAndLockUnder(selected.id, nearest.id);
                }}><LinkSvg /> Align &amp; Lock Box Under This Card</button>
              )}
            </>
          )}
          <div className="ps-modal-actions">
            <button type="button" className="adm-btn" onClick={() => { pushHistory(); updateItem(selected.id, { x: STAGE_W / 2 }); }}>Center X</button>
            <button type="button" className="adm-btn" onClick={() => moveLayer(1)}>Front</button>
            <button type="button" className="adm-btn" onClick={() => moveLayer(-1)}>Back</button>
            <button type="button" className="adm-btn" onClick={() => { duplicateSelected(); closePopup(); }}>Duplicate</button>
          </div>
        </StudioModal>
      )}

      {/* Backgrounds pop-up */}
      {popup === 'bg' && (
        <StudioModal title="Backgrounds" onClose={closePopup}>
          <div className="ps-bg-grid">
            {PROMO_TEMPLATES.map((t) => (
              <button key={t.id} type="button" className={'ps-bg-tile' + (doc.templateId === t.id ? ' on' : '')}
                onClick={() => { if (doc.templateId !== t.id) pushHistory(); setDoc((prev) => ({ ...prev, templateId: t.id })); }}>
                <i style={{ background: t.stageBg }}><b style={{ background: t.swatch }} /></i>
                <span>{t.label}</span>
              </button>
            ))}
          </div>
        </StudioModal>
      )}

      {/* Quick Share pop-up (after Export renders the PNG) */}
      {shareOut && (
        <StudioModal title="Quick Share" onClose={closeShare}>
          <div className="ps-share-preview">
            <img src={shareOut.url} alt="Exported promo poster preview" />
          </div>
          <span className="ps-share-sub">1080 × 1350 PNG</span>
          <button type="button" className="adm-btn ps-share-btn ps-share-download" onClick={downloadShare}>
            <DownloadSvg />
            <span>Download</span>
          </button>
          {shareOut.canNativeShare && (
            <button type="button" className="adm-btn ps-share-btn" onClick={() => void nativeShare()}>
              <ShareSvg />
              <span>Share / Save to Photos</span>
            </button>
          )}
          <button type="button" className="adm-btn ps-share-btn ps-share-x" onClick={openX}>
            <XLogoSvg />
            <span>Open X</span>
          </button>
          {shareOut.canNativeShare && <p className="ps-share-hint">Tip: use Share / Save to Photos to send the image straight to the X app, or download it and attach it in X.</p>}
        </StudioModal>
      )}

      {/* Layout & Add pop-up */}
      {popup === 'layout' && (
        <StudioModal title="Presets & Add Item" onClose={closePopup}>
          <span className="ps-sub-title">Layout Presets</span>
          <div className="ps-modal-actions">
            <button type="button" className="adm-btn" onClick={() => applyPreset('one-card')}>1-Card</button>
            <button type="button" className="adm-btn" onClick={() => applyPreset('two-card')}>2-Card</button>
            <button type="button" className="adm-btn" onClick={() => applyPreset('three-card')}>3-Card</button>
          </div>
          <span className="ps-sub-title">Add Item</span>
          <div className="ps-modal-actions">
            {([['card', '+ Card'], ['caption', '+ Box'], ['text', '+ Text'], ['cta', '+ CTA']] as const).map(([k, lbl]) => (
              <button key={k} type="button" className="adm-btn" onClick={() => { addItem(k); if (k !== 'card') setPopup(null); }}>{lbl}</button>
            ))}
          </div>
        </StudioModal>
      )}
    </div>
  );
}
