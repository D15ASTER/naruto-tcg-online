import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react';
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
    case 'bg-3-red-vs-blue-duel':
      return (
        <svg className="ps-bg-svg" viewBox="0 0 1080 1350" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="ps-duel-slash" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ff4d3d" stopOpacity="0" />
              <stop offset="35%" stopColor="#ffd86a" stopOpacity="0.7" />
              <stop offset="70%" stopColor="#01ceeb" stopOpacity="0.6" />
              <stop offset="100%" stopColor="#01ceeb" stopOpacity="0" />
            </linearGradient>
          </defs>
          <line x1="650" y1="0" x2="430" y2="1350" stroke="url(#ps-duel-slash)" strokeWidth="3" opacity="0.55" />
        </svg>
      );
    case 'bg-5-crimson-ember':
      return (
        <svg className="ps-bg-svg" viewBox="0 0 1080 1350" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 1020 L1080 720 L1080 1350 L0 1350 Z" fill="#e33b7a" opacity="0.14" />
          <path d="M0 1150 L1080 920 L1080 1350 L0 1350 Z" fill="#c63542" opacity="0.16" />
        </svg>
      );
    case 'bg-6-midnight-chakra':
      return (
        <svg className="ps-bg-svg" viewBox="0 0 1080 1350" preserveAspectRatio="none" aria-hidden="true">
          <path d="M1080 680 L0 1060 L0 1350 L1080 1350 Z" fill="#01ceeb" opacity="0.12" />
          <path d="M1080 900 L0 1180 L0 1350 L1080 1350 Z" fill="#00afd8" opacity="0.14" />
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

export function AdminPromoStudio() {
  const customCards = useCustomCards();
  const catalog = useMemo(() => getPromoCardCatalog(customCards), [customCards]);
  const catalogMap = useMemo(() => new Map(catalog.map((e) => [e.artId, e])), [catalog]);

  const [doc, setDoc] = useState<PromoDoc>(() => createPreset('two-card'));
  const [selectedId, setSelectedId] = useState<string | null>('card-1');
  const [snapMode, setSnapMode] = useState<boolean>(true);
  const [guides, setGuides] = useState<GuideLines>({ x: null, y: null });
  const [exporting, setExporting] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [cardQuery, setCardQuery] = useState('');
  const [cardFilter, setCardFilter] = useState<'featured' | 'leaders' | 'all'>('featured');

  // Responsive 4:5 stage scaling so 1080x1350 renders 1:1 with the exported PNG on iPhone 16
  const stageWrapRef = useRef<HTMLDivElement>(null);
  const [stageScale, setStageScale] = useState(0.32);
  useEffect(() => {
    const el = stageWrapRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      if (w > 0) setStageScale(w / STAGE_W);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const flashStatus = useCallback((msg: string) => {
    setStatus(msg);
    window.setTimeout(() => setStatus((cur) => (cur === msg ? null : cur)), 3200);
  }, []);

  const selected = useMemo(
    () => doc.items.find((it) => it.id === selectedId) ?? null,
    [doc.items, selectedId],
  );
  const partnerItem = useMemo(
    () => (selected?.lockedTo ? doc.items.find((it) => it.id === selected.lockedTo) ?? null : null),
    [doc.items, selected],
  );

  const updateItem = useCallback((id: string, patch: Partial<PromoItem>) => {
    setDoc((prev) => ({
      ...prev,
      items: prev.items.map((it) => (it.id === id ? ({ ...it, ...patch } as PromoItem) : it)),
    }));
  }, []);

  /** Symmetrically link two items so dragging either moves both together in line. */
  const linkPair = useCallback((idA: string, idB: string) => {
    if (idA === idB) return;
    setDoc((prev) => ({
      ...prev,
      items: prev.items.map((it) => {
        if (it.id === idA) return { ...it, lockedTo: idB };
        if (it.id === idB) return { ...it, lockedTo: idA };
        // Clear any stale links pointing to either A or B
        if (it.lockedTo === idA || it.lockedTo === idB) return { ...it, lockedTo: null };
        return it;
      }),
    }));
    flashStatus('Items locked together');
  }, [flashStatus]);

  const unlinkItem = useCallback((id: string) => {
    setDoc((prev) => ({
      ...prev,
      items: prev.items.map((it) => (it.id === id || it.lockedTo === id ? { ...it, lockedTo: null } : it)),
    }));
    flashStatus('Pair unlocked');
  }, [flashStatus]);

  /** Centers a caption box directly under a card and locks them together. */
  const alignAndLockUnder = useCallback((cardId: string, boxId: string) => {
    setDoc((prev) => {
      const card = prev.items.find((it) => it.id === cardId);
      const box = prev.items.find((it) => it.id === boxId);
      if (!card || !box) return prev;
      const targetY = clamp(Math.round(card.y + card.height / 2 + box.height / 2 + 24), 80, STAGE_H - 80);
      return {
        ...prev,
        items: prev.items.map((it) => {
          if (it.id === cardId) return { ...it, lockedTo: boxId };
          if (it.id === boxId) return { ...it, x: card.x, y: targetY, lockedTo: cardId };
          if (it.lockedTo === cardId || it.lockedTo === boxId) return { ...it, lockedTo: null };
          return it;
        }),
      };
    });
    flashStatus('Aligned & locked together');
  }, [flashStatus]);

  // Dragging with Snap / Free and symmetric locked-pair movement
  const dragRef = useRef<DragState | null>(null);
  const itemsRef = useRef(doc.items);
  itemsRef.current = doc.items;

  const onItemPointerDown = (e: RPointerEvent<HTMLDivElement>, item: PromoItem) => {
    e.stopPropagation();
    setSelectedId(item.id);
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
    };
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
    const rawDx = (e.clientX - d.startClientX) / stageScale;
    const rawDy = (e.clientY - d.startClientY) / stageScale;
    let nextX = d.startX + rawDx;
    let nextY = d.startY + rawDy;
    let guideX: number | null = null;
    let guideY: number | null = null;

    if (snapMode) {
      const moving = itemsRef.current.find((it) => it.id === d.itemId);
      if (moving) {
        const hw = moving.width / 2;
        const hh = moving.height / 2;
        const xTargets: number[] = [STAGE_W / 2];
        const yTargets: number[] = [STAGE_H / 2];

        for (const other of itemsRef.current) {
          if (other.id === d.itemId || other.id === d.partnerId) continue;
          xTargets.push(other.x - other.width / 2, other.x, other.x + other.width / 2);
          yTargets.push(other.y - other.height / 2, other.y, other.y + other.height / 2);
        }

        // Check left, center, right edges of moving item against every X target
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

        // Check top, middle, bottom edges of moving item against every Y target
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
    setDoc((prev) => ({
      ...prev,
      items: prev.items.map((it) => {
        if (it.id === d.itemId) return { ...it, x: Math.round(d.startX + finalDx), y: Math.round(d.startY + finalDy) };
        if (d.partnerId && it.id === d.partnerId) {
          return { ...it, x: Math.round(d.partnerStartX + finalDx), y: Math.round(d.partnerStartY + finalDy) };
        }
        return it;
      }),
    }));
  };

  const onItemPointerUp = (e: RPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setGuides({ x: null, y: null });
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  // Add / duplicate / reorder / delete items
  const addItem = (kind: PromoItem['kind']) => {
    const count = doc.items.filter((i) => i.kind === kind).length + 1;
    let item: PromoItem;
    if (kind === 'card') {
      const w = 360;
      item = {
        id: nextId('card'),
        kind: 'card',
        label: `Card ${count}`,
        x: 540,
        y: 560,
        width: w,
        height: Math.round(w * CARD_ASPECT),
        rotation: 0,
        cardKey: 'ST01-001-CUSTOM',
        foilTiltX: 0.2,
        foilTiltY: -0.2,
        showFoil: true,
      };
    } else if (kind === 'caption') {
      item = {
        id: nextId('cap'),
        kind: 'caption',
        label: `Box ${count}`,
        x: 540,
        y: 910,
        width: 440,
        height: 146,
        rotation: 0,
        topText: 'Win 5 Online Matches\nwith your Leader',
        highlightText: 'UNLOCK ALT ART',
        accentText: 'REWARD',
        accentColor: '#e86a0c',
        fontWeight: 400,
        fontSize: 21,
      };
    } else if (kind === 'cta') {
      item = {
        id: nextId('cta'),
        kind: 'cta',
        label: `CTA ${count}`,
        x: 540,
        y: 1185,
        width: 430,
        height: 76,
        rotation: 0,
        text: 'narutotcgonline.com',
        fontWeight: 800,
        fontSize: 29,
        bgColor: '#e86a0c',
        textColor: '#ffffff',
      };
    } else {
      item = {
        id: nextId('txt'),
        kind: 'text',
        label: `Text ${count}`,
        x: 540,
        y: 230,
        width: 860,
        height: 78,
        rotation: 0,
        text: 'NEW EVENT LIVE',
        fontWeight: 800,
        fontSize: 54,
        color: '#ffffff',
        letterSpacing: 3,
        uppercase: true,
      };
    }
    setDoc((prev) => ({ ...prev, items: [...prev.items, item] }));
    setSelectedId(item.id);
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
    setDoc((prev) => ({ ...prev, items: [...prev.items, copy] }));
    setSelectedId(copy.id);
  };

  const deleteSelected = () => {
    if (!selected) return;
    const id = selected.id;
    setDoc((prev) => ({
      ...prev,
      items: prev.items
        .filter((it) => it.id !== id)
        .map((it) => (it.lockedTo === id ? { ...it, lockedTo: null } : it)),
    }));
    setSelectedId(null);
  };

  const moveLayer = (dir: -1 | 1) => {
    if (!selected) return;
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

  const handleExport = async () => {
    setExporting(true);
    setStatus(null);
    try {
      const { blob, filename } = await exportPromoPosterPng(doc, logoWhiteUrl);
      const file = new File([blob], filename, { type: 'image/png' });
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      if (typeof nav.share === 'function' && nav.canShare?.({ files: [file] })) {
        try {
          await nav.share({ files: [file], title: 'Naruto TCG Online Promo' });
          flashStatus('Shared HQ 1080×1350 PNG');
          return;
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') return;
        }
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      flashStatus('Saved HQ 1080×1350 PNG');
    } catch (ex) {
      flashStatus(ex instanceof Error ? ex.message : 'Export failed');
    } finally {
      setExporting(false);
    }
  };

  const filteredCards = useMemo(() => {
    const q = cardQuery.trim().toLowerCase();
    return catalog.filter((entry) => {
      if (q) {
        return (
          entry.label.toLowerCase().includes(q) ||
          entry.artId.toLowerCase().includes(q) ||
          entry.tag.toLowerCase().includes(q)
        );
      }
      if (cardFilter === 'featured') {
        return ['Gold Holo', 'Custom Alt', 'Alt Art', 'Leader'].includes(entry.tag);
      }
      if (cardFilter === 'leaders') {
        return entry.card.type === 'leader';
      }
      return true;
    });
  }, [catalog, cardQuery, cardFilter]);

  const tpl = getPromoTemplate(doc.templateId);

  return (
    <div className="ps-wrap">
      {/* Top Toolbar: Snap/Free, Presets, Export */}
      <section className="adm-sec ps-bar">
        <div className="ps-bar-row">
          <div className="set-seg ps-snap-seg" role="radiogroup" aria-label="Placement mode">
            <button type="button" className={snapMode ? 'on' : ''} onClick={() => setSnapMode(true)}>Snap</button>
            <button type="button" className={!snapMode ? 'on' : ''} onClick={() => setSnapMode(false)}>Free</button>
          </div>

          <div className="ps-presets">
            <button type="button" className="hm-chip" onClick={() => { setDoc(createPreset('one-card')); setSelectedId('card-1'); }}>1-Card</button>
            <button type="button" className="hm-chip" onClick={() => { setDoc(createPreset('two-card')); setSelectedId('card-1'); }}>2-Card</button>
            <button type="button" className="hm-chip" onClick={() => { setDoc(createPreset('three-card')); setSelectedId('card-2'); }}>3-Card</button>
          </div>

          <button type="button" className="adm-btn primary ps-export-btn" disabled={exporting} onClick={() => void handleExport()}>
            <ShareSvg />
            <span>{exporting ? 'Rendering…' : 'Export HQ PNG'}</span>
          </button>
        </div>

        <div className="ps-add-row">
          <button type="button" className="adm-btn" onClick={() => addItem('card')}>+ Card</button>
          <button type="button" className="adm-btn" onClick={() => addItem('caption')}>+ Box</button>
          <button type="button" className="adm-btn" onClick={() => addItem('text')}>+ Text</button>
          <button type="button" className="adm-btn" onClick={() => addItem('cta')}>+ CTA</button>
          {status && <span className="ps-status">{status}</span>}
        </div>
      </section>

      {/* Live 1080x1350 Interactive Stage */}
      <div className="ps-stage-shell">
        <div
          ref={stageWrapRef}
          className="ps-stage-aspect"
          onPointerDown={() => setSelectedId(null)}
        >
          <div
            className="ps-stage"
            style={{
              width: STAGE_W,
              height: STAGE_H,
              transform: `scale(${stageScale})`,
              background: tpl.stageBg,
            }}
          >
            <BackgroundSvgOverlay templateId={tpl.id} />

            {tpl.hasFrame && (
              <div
                className="ps-frame"
                style={{
                  border: `${tpl.frameWidth}px solid ${tpl.frameBorder}`,
                  boxShadow: tpl.frameInsetShadow,
                }}
              />
            )}

            <img
              className="ps-logo"
              src={logoWhiteUrl}
              alt=""
              draggable={false}
              style={{ top: tpl.logoTop, width: tpl.logoWidth, filter: tpl.logoFilter }}
            />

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

            {/* Snap Alignment Guide Lines */}
            {guides.x !== null && <div className="ps-guide-v" style={{ left: guides.x }} />}
            {guides.y !== null && <div className="ps-guide-h" style={{ top: guides.y }} />}

            {/* Poster Items */}
            {doc.items.map((item) => {
              const isSel = item.id === selectedId;
              const isLinkedToSel = Boolean(selected?.lockedTo && selected.lockedTo === item.id);
              const itemStyle: CSSProperties = {
                left: item.x - item.width / 2,
                top: item.y - item.height / 2,
                width: item.width,
                height: item.height,
                transform: item.rotation ? `rotate(${item.rotation}deg)` : undefined,
              };

              return (
                <div
                  key={item.id}
                  className={`ps-item${isSel ? ' sel' : ''}${isLinkedToSel ? ' linked-peer' : ''}`}
                  style={itemStyle}
                  onPointerDown={(e) => onItemPointerDown(e, item)}
                  onPointerMove={onItemPointerMove}
                  onPointerUp={onItemPointerUp}
                  onPointerCancel={onItemPointerUp}
                >
                  {item.kind === 'card' && (() => {
                    const entry = catalogMap.get(item.cardKey);
                    const px = 50 + item.foilTiltX * 42;
                    const py = 50 + item.foilTiltY * 42;
                    const bgX = 37 + (px / 100) * 26;
                    const bgY = 37 + (py / 100) * 26;
                    const holoVars = {
                      '--pointer-x': `${px.toFixed(1)}%`,
                      '--pointer-y': `${py.toFixed(1)}%`,
                      '--background-x': `${bgX.toFixed(1)}%`,
                      '--background-y': `${bgY.toFixed(1)}%`,
                      '--pointer-from-center': Math.min(1, Math.hypot(item.foilTiltX, item.foilTiltY)).toFixed(3),
                      '--pointer-from-top': (py / 100).toFixed(3),
                      '--pointer-from-left': (px / 100).toFixed(3),
                      '--card-opacity': item.showFoil ? '1' : '0',
                    } as CSSProperties;
                    return (
                      <NarutoHoloCard
                        card={entry?.card}
                        artId={item.cardKey}
                        active={false}
                        glossOverride={item.showFoil ? undefined : 'common'}
                        className="ps-holo-card"
                        style={holoVars}
                      >
                        {entry?.artUrl && (
                          <img className="ps-card-img" src={entry.artUrl} alt={entry.label} draggable={false} />
                        )}
                      </NarutoHoloCard>
                    );
                  })()}

                  {item.kind === 'caption' && (
                    <div
                      className="ps-caption-box"
                      style={{
                        fontFamily: "'Poppins', sans-serif",
                        ['--ps-cap-accent' as string]: item.accentColor,
                      }}
                    >
                      <div
                        className="ps-cap-top"
                        style={{ fontWeight: item.fontWeight, fontSize: item.fontSize }}
                      >
                        {item.topText}
                      </div>
                      {(item.highlightText || item.accentText) && (
                        <div
                          className="ps-cap-bot"
                          style={{
                            fontWeight: item.fontWeight === 300 ? 400 : 800,
                            fontSize: Math.round(item.fontSize * 1.06),
                          }}
                        >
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
                      style={{
                        fontFamily: "'Poppins', sans-serif",
                        fontWeight: item.fontWeight,
                        fontSize: item.fontSize,
                        background: item.bgColor,
                        color: item.textColor,
                      }}
                    >
                      {item.text}
                    </div>
                  )}

                  {item.lockedTo && (
                    <span className="ps-link-dot" title="Locked pair" aria-hidden="true">
                      <LinkSvg />
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Background Template Swatch Strip (All 9 Social Media Manager Templates) */}
      <section className="adm-sec ps-bg-strip-sec">
        <h3>Background Template</h3>
        <div className="ps-bg-strip">
          {PROMO_TEMPLATES.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`ps-bg-chip${doc.templateId === t.id ? ' on' : ''}`}
              onClick={() => setDoc((prev) => ({ ...prev, templateId: t.id }))}
            >
              <i style={{ background: t.swatch }} />
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Selected Item Inspector */}
      {selected ? (
        <section className="adm-sec ps-inspector">
          <div className="ps-ins-head">
            <h3>{selected.label}</h3>
            <div className="ps-ins-actions">
              <button type="button" className="hm-chip" onClick={() => updateItem(selected.id, { x: STAGE_W / 2 })}>Center X</button>
              <button type="button" className="hm-chip" onClick={() => moveLayer(-1)}>Back</button>
              <button type="button" className="hm-chip" onClick={() => moveLayer(1)}>Front</button>
              <button type="button" className="hm-chip" onClick={duplicateSelected}>Copy</button>
              <button type="button" className="hm-chip set-danger" onClick={deleteSelected}>Delete</button>
            </div>
          </div>

          {/* Lock / Link Pair Control */}
          <div className="ps-lock-box">
            {partnerItem ? (
              <div className="ps-lock-row">
                <span className="ps-lock-pill"><LinkSvg /> Locked with <b>{partnerItem.label}</b></span>
                <button type="button" className="adm-btn" onClick={() => unlinkItem(selected.id)}><UnlinkSvg /> Unlink</button>
              </div>
            ) : (
              <div className="ps-lock-row">
                <label className="ps-lock-select-wrap">
                  <span>Lock Together With</span>
                  <select
                    className="pvp-input adm-select"
                    value=""
                    onChange={(e) => { if (e.target.value) linkPair(selected.id, e.target.value); }}
                  >
                    <option value="">Select item to lock…</option>
                    {doc.items
                      .filter((it) => it.id !== selected.id)
                      .map((it) => (
                        <option key={it.id} value={it.id}>
                          {it.label}{it.lockedTo ? ' (re-link)' : ''}
                        </option>
                      ))}
                  </select>
                </label>
                {selected.kind === 'caption' && doc.items.some((it) => it.kind === 'card') && (
                  <button
                    type="button"
                    className="adm-btn"
                    onClick={() => {
                      // Pick nearest card horizontally
                      const cards = doc.items.filter((it) => it.kind === 'card');
                      const nearest = cards.sort((a, b) => Math.abs(a.x - selected.x) - Math.abs(b.x - selected.x))[0];
                      if (nearest) alignAndLockUnder(nearest.id, selected.id);
                    }}
                  >
                    <LinkSvg /> Align &amp; Lock Under Card
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Transform Sliders */}
          <div className="ps-grid-2">
            <label className="ps-field">
              <span>Width ({Math.round(selected.width)}px)</span>
              <input
                type="range"
                min={selected.kind === 'card' ? 180 : 180}
                max={selected.kind === 'card' ? 680 : 1000}
                value={selected.width}
                onChange={(e) => {
                  const w = Number(e.target.value);
                  if (selected.kind === 'card') {
                    updateItem(selected.id, { width: w, height: Math.round(w * CARD_ASPECT) });
                  } else {
                    updateItem(selected.id, { width: w });
                  }
                }}
              />
            </label>

            <label className="ps-field">
              <span>
                Rotation ({selected.rotation}°)
                {selected.rotation !== 0 && (
                  <button type="button" className="ps-mini-reset" onClick={() => updateItem(selected.id, { rotation: 0 })}>0°</button>
                )}
              </span>
              <input
                type="range"
                min={-25}
                max={25}
                step={1}
                value={selected.rotation}
                onChange={(e) => updateItem(selected.id, { rotation: Number(e.target.value) })}
              />
            </label>
          </div>

          {/* Card-Specific Controls */}
          {selected.kind === 'card' && (
            <div className="ps-type-controls">
              <div className="ps-card-foil-row">
                <label className="evt-check">
                  <input
                    type="checkbox"
                    checked={selected.showFoil}
                    onChange={(e) => updateItem(selected.id, { showFoil: e.target.checked } as Partial<PromoCardItem>)}
                  />
                  <span>In-Game 4-Layer Holo Foil &amp; Emboss</span>
                </label>
              </div>

              {selected.showFoil && (
                <div className="ps-grid-2">
                  <label className="ps-field">
                    <span>Sheen Angle X ({Math.round(selected.foilTiltX * 100)}%)</span>
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.05}
                      value={selected.foilTiltX}
                      onChange={(e) => updateItem(selected.id, { foilTiltX: Number(e.target.value) } as Partial<PromoCardItem>)}
                    />
                  </label>
                  <label className="ps-field">
                    <span>Sheen Angle Y ({Math.round(selected.foilTiltY * 100)}%)</span>
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.05}
                      value={selected.foilTiltY}
                      onChange={(e) => updateItem(selected.id, { foilTiltY: Number(e.target.value) } as Partial<PromoCardItem>)}
                    />
                  </label>
                </div>
              )}

              <div className="ps-picker-head">
                <input
                  className="pvp-input"
                  type="search"
                  placeholder="Search card or variant (Naruto, Gold, Custom, ST01…)"
                  value={cardQuery}
                  onChange={(e) => setCardQuery(e.target.value)}
                />
                <div className="ps-filter-chips">
                  {(['featured', 'leaders', 'all'] as const).map((f) => (
                    <button key={f} type="button" className={`hm-chip${cardFilter === f ? ' on' : ''}`} onClick={() => setCardFilter(f)}>
                      {f === 'featured' ? 'Alts & Leaders' : f === 'leaders' ? 'Leaders' : 'All Cards'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="ps-card-grid">
                {filteredCards.slice(0, 48).map((entry) => (
                  <button
                    key={entry.artId}
                    type="button"
                    className={`ps-card-opt${selected.cardKey === entry.artId ? ' on' : ''}`}
                    onClick={() => updateItem(selected.id, { cardKey: entry.artId } as Partial<PromoCardItem>)}
                  >
                    <img src={entry.artUrl} alt={entry.label} loading="lazy" />
                    <span>{entry.label}</span>
                    {entry.tag && <small>{entry.tag}</small>}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Caption Box Controls */}
          {selected.kind === 'caption' && (
            <div className="ps-type-controls">
              <label className="ps-field">
                <span>Top Description (2 lines max looks cleanest)</span>
                <textarea
                  className="pvp-input"
                  rows={2}
                  value={selected.topText}
                  onChange={(e) => updateItem(selected.id, { topText: e.target.value } as Partial<PromoCaptionItem>)}
                />
              </label>

              <div className="ps-grid-2">
                <label className="ps-field">
                  <span>Bottom Highlight</span>
                  <input
                    className="pvp-input"
                    type="text"
                    value={selected.highlightText}
                    onChange={(e) => updateItem(selected.id, { highlightText: e.target.value } as Partial<PromoCaptionItem>)}
                  />
                </label>
                <label className="ps-field">
                  <span>Accent Word</span>
                  <input
                    className="pvp-input"
                    type="text"
                    value={selected.accentText}
                    onChange={(e) => updateItem(selected.id, { accentText: e.target.value } as Partial<PromoCaptionItem>)}
                  />
                </label>
              </div>

              <div className="ps-grid-2">
                <div className="ps-field">
                  <span>Poppins Weight</span>
                  <div className="set-seg" role="radiogroup" aria-label="Font weight">
                    {WEIGHT_OPTIONS.map(([w, lbl]) => (
                      <button
                        key={w}
                        type="button"
                        className={selected.fontWeight === w ? 'on' : ''}
                        onClick={() => updateItem(selected.id, { fontWeight: w } as Partial<PromoCaptionItem>)}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>
                <label className="ps-field">
                  <span>Font Size ({selected.fontSize}px)</span>
                  <input
                    type="range"
                    min={15}
                    max={34}
                    value={selected.fontSize}
                    onChange={(e) => updateItem(selected.id, { fontSize: Number(e.target.value) } as Partial<PromoCaptionItem>)}
                  />
                </label>
              </div>

              <div className="ps-grid-2">
                <label className="ps-field">
                  <span>Box Height ({Math.round(selected.height)}px)</span>
                  <input
                    type="range"
                    min={96}
                    max={260}
                    value={selected.height}
                    onChange={(e) => updateItem(selected.id, { height: Number(e.target.value) })}
                  />
                </label>
                <div className="ps-field">
                  <span>Accent Color</span>
                  <div className="ps-swatches">
                    {SWATCH_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        className={`ps-swatch${selected.accentColor === c ? ' on' : ''}`}
                        style={{ background: c }}
                        aria-label={c}
                        onClick={() => updateItem(selected.id, { accentColor: c } as Partial<PromoCaptionItem>)}
                      />
                    ))}
                    <input
                      type="color"
                      className="ps-color-input"
                      value={selected.accentColor}
                      onChange={(e) => updateItem(selected.id, { accentColor: e.target.value } as Partial<PromoCaptionItem>)}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Headline / Text Controls */}
          {selected.kind === 'text' && (
            <div className="ps-type-controls">
              <label className="ps-field">
                <span>Text</span>
                <textarea
                  className="pvp-input"
                  rows={2}
                  value={selected.text}
                  onChange={(e) => updateItem(selected.id, { text: e.target.value } as Partial<PromoTextItem>)}
                />
              </label>

              <div className="ps-grid-2">
                <div className="ps-field">
                  <span>Poppins Weight</span>
                  <div className="set-seg" role="radiogroup" aria-label="Font weight">
                    {WEIGHT_OPTIONS.map(([w, lbl]) => (
                      <button
                        key={w}
                        type="button"
                        className={selected.fontWeight === w ? 'on' : ''}
                        onClick={() => updateItem(selected.id, { fontWeight: w } as Partial<PromoTextItem>)}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>
                <label className="ps-field">
                  <span>Font Size ({selected.fontSize}px)</span>
                  <input
                    type="range"
                    min={20}
                    max={116}
                    value={selected.fontSize}
                    onChange={(e) => updateItem(selected.id, { fontSize: Number(e.target.value) } as Partial<PromoTextItem>)}
                  />
                </label>
              </div>

              <div className="ps-grid-2">
                <label className="ps-field">
                  <span>Letter Spacing ({selected.letterSpacing}px)</span>
                  <input
                    type="range"
                    min={0}
                    max={12}
                    step={0.5}
                    value={selected.letterSpacing}
                    onChange={(e) => updateItem(selected.id, { letterSpacing: Number(e.target.value) } as Partial<PromoTextItem>)}
                  />
                </label>
                <div className="ps-field">
                  <span>Style</span>
                  <label className="evt-check">
                    <input
                      type="checkbox"
                      checked={selected.uppercase}
                      onChange={(e) => updateItem(selected.id, { uppercase: e.target.checked } as Partial<PromoTextItem>)}
                    />
                    <span>Uppercase</span>
                  </label>
                </div>
              </div>

              <div className="ps-field">
                <span>Text Color</span>
                <div className="ps-swatches">
                  {SWATCH_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      className={`ps-swatch${selected.color === c ? ' on' : ''}`}
                      style={{ background: c }}
                      aria-label={c}
                      onClick={() => updateItem(selected.id, { color: c } as Partial<PromoTextItem>)}
                    />
                  ))}
                  <input
                    type="color"
                    className="ps-color-input"
                    value={selected.color}
                    onChange={(e) => updateItem(selected.id, { color: e.target.value } as Partial<PromoTextItem>)}
                  />
                </div>
              </div>
            </div>
          )}

          {/* CTA Pill Controls */}
          {selected.kind === 'cta' && (
            <div className="ps-type-controls">
              <label className="ps-field">
                <span>CTA Label</span>
                <input
                  className="pvp-input"
                  type="text"
                  value={selected.text}
                  onChange={(e) => updateItem(selected.id, { text: e.target.value } as Partial<PromoCtaItem>)}
                />
              </label>

              <div className="ps-grid-2">
                <div className="ps-field">
                  <span>Poppins Weight</span>
                  <div className="set-seg" role="radiogroup" aria-label="Font weight">
                    {WEIGHT_OPTIONS.map(([w, lbl]) => (
                      <button
                        key={w}
                        type="button"
                        className={selected.fontWeight === w ? 'on' : ''}
                        onClick={() => updateItem(selected.id, { fontWeight: w } as Partial<PromoCtaItem>)}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>
                <label className="ps-field">
                  <span>Font Size ({selected.fontSize}px)</span>
                  <input
                    type="range"
                    min={18}
                    max={44}
                    value={selected.fontSize}
                    onChange={(e) => updateItem(selected.id, { fontSize: Number(e.target.value) } as Partial<PromoCtaItem>)}
                  />
                </label>
              </div>

              <div className="ps-grid-2">
                <div className="ps-field">
                  <span>Pill Color</span>
                  <div className="ps-swatches">
                    {['#e86a0c', '#ef4444', '#0284c7', '#16a34a', '#ffd86a', '#ffffff', '#0f172a'].map((c) => (
                      <button
                        key={c}
                        type="button"
                        className={`ps-swatch${selected.bgColor === c ? ' on' : ''}`}
                        style={{ background: c }}
                        aria-label={c}
                        onClick={() => updateItem(selected.id, { bgColor: c } as Partial<PromoCtaItem>)}
                      />
                    ))}
                    <input
                      type="color"
                      className="ps-color-input"
                      value={selected.bgColor}
                      onChange={(e) => updateItem(selected.id, { bgColor: e.target.value } as Partial<PromoCtaItem>)}
                    />
                  </div>
                </div>
                <div className="ps-field">
                  <span>Text Color</span>
                  <div className="set-seg" role="radiogroup" aria-label="CTA text color">
                    <button
                      type="button"
                      className={selected.textColor === '#ffffff' ? 'on' : ''}
                      onClick={() => updateItem(selected.id, { textColor: '#ffffff' } as Partial<PromoCtaItem>)}
                    >
                      White
                    </button>
                    <button
                      type="button"
                      className={selected.textColor === '#0f172a' ? 'on' : ''}
                      onClick={() => updateItem(selected.id, { textColor: '#0f172a' } as Partial<PromoCtaItem>)}
                    >
                      Dark
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      ) : (
        <section className="adm-sec ps-empty-ins">
          <p className="hm-note">Tap any card, box, headline, or CTA on the poster to drag, resize, lock pairs, or edit its Poppins weight.</p>
        </section>
      )}
    </div>
  );
}
