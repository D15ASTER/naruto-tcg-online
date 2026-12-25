// Modular 7-Archetype Cut-In VFX Stage (Canvas 2D back + bespoke DOM silhouette + Canvas 2D front + z40 safe nameplate).
import { useEffect, useRef, type CSSProperties } from 'react';
import { ArtImg } from '../components/ProtectedArtCanvas';
import { CUTIN_DEFAULT, cutInCropStyle, getCutInCrop } from '../lib/art';
import { drawCutInCanvas } from './cutInCanvas';
import { getChakraPalette, type CutInPayload } from './cutInTypes';
import './cutin-vfx.css';

export interface CutInStageProps {
  cut: CutInPayload | null;
  reduced: boolean;
  /** Optional deterministic progress in [0..1] for scrub/screenshot verification; omit for live 60fps playback. */
  pausedAt?: number;
}

export function CutInStage({ cut, reduced, pausedAt }: CutInStageProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const backRef = useRef<HTMLCanvasElement>(null);
  const frontRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef(0);

  // Resize back + front canvases strictly on container resize, DPR capped at 2 for 60fps iPhone 16 Safari.
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const syncSize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(el.clientWidth * dpr));
      const h = Math.max(1, Math.round(el.clientHeight * dpr));
      for (const cv of [backRef.current, frontRef.current]) {
        if (!cv) continue;
        if (cv.width !== w || cv.height !== h) {
          cv.width = w;
          cv.height = h;
        }
      }
    };
    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Run deterministic Canvas 2D rAF loop strictly while a cut-in is active (and not reduced motion).
  useEffect(() => {
    const clearBoth = () => {
      for (const cv of [backRef.current, frontRef.current]) {
        const ctx = cv?.getContext('2d');
        if (cv && ctx) {
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.clearRect(0, 0, cv.width, cv.height);
        }
      }
    };

    cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    clearBoth();

    if (!cut || reduced) return;

    if (typeof pausedAt === 'number') {
      const el = rootRef.current;
      const bCv = backRef.current;
      const fCv = frontRef.current;
      if (el && bCv && fCv) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = el.clientWidth;
        const h = el.clientHeight;
        const bCtx = bCv.getContext('2d');
        const fCtx = fCv.getContext('2d');
        if (bCtx) { bCtx.setTransform(dpr, 0, 0, dpr, 0, 0); bCtx.clearRect(0, 0, w, h); drawCutInCanvas(bCtx, 'back', cut, pausedAt, w, h); }
        if (fCtx) { fCtx.setTransform(dpr, 0, 0, dpr, 0, 0); fCtx.clearRect(0, 0, w, h); drawCutInCanvas(fCtx, 'front', cut, pausedAt, w, h); }
      }
      return;
    }

    const t0 = performance.now();
    const tick = (now: number) => {
      const el = rootRef.current;
      const bCv = backRef.current;
      const fCv = frontRef.current;
      if (!el || !bCv || !fCv) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = el.clientWidth;
      const h = el.clientHeight;
      const elapsed = now - t0;
      const p = Math.min(1, elapsed / Math.max(1, cut.ms));

      const bCtx = bCv.getContext('2d');
      const fCtx = fCv.getContext('2d');
      if (bCtx) {
        bCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        bCtx.clearRect(0, 0, w, h);
        drawCutInCanvas(bCtx, 'back', cut, p, w, h);
      }
      if (fCtx) {
        fCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        fCtx.clearRect(0, 0, w, h);
        drawCutInCanvas(fCtx, 'front', cut, p, w, h);
      }

      if (elapsed < cut.ms) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        rafRef.current = 0;
        clearBoth();
      }
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
      clearBoth();
    };
  }, [cut, reduced, pausedAt]);

  const pal = getChakraPalette(cut?.color ?? 'none');
  const crop = cut ? getCutInCrop(cut.artId) : null;
  const cropVars = cutInCropStyle(crop ?? CUTIN_DEFAULT);
  const artSrc = crop?.imageUrl ?? cut?.art ?? '';
  const artId = crop?.imageUrl ? undefined : cut?.artId;
  const sideCls = cut?.mine ? '' : ' theirs';

  const rootStyle = {
    ...cropVars,
    ['--cut-ms' as string]: (cut?.ms ?? 760) + 'ms',
    ['--ci-mid' as string]: pal.mid,
    ['--ci-bright' as string]: pal.bright,
    ['--ci-hot' as string]: pal.hot,
    ['--ci-dark' as string]: pal.dark,
    ['--ci-rgb' as string]: pal.rgb,
  } as CSSProperties;

  const renderArt = () => (
    <ArtImg className="vfx-art" artId={artId} src={artSrc} alt="" draggable={false} style={cropVars} />
  );

  return (
    <div
      ref={rootRef}
      className={'vfx-stage-root' + (reduced ? ' is-reduced' : '')}
      style={rootStyle}
      aria-hidden="true"
    >
      <canvas ref={backRef} className="vfx-canvas-back" />

      {cut && (
        <div key={cut.key} className="vfx-dom-layer">
          {cut.action === 'summon' && (
            <div className={'vfx-summon-frame' + sideCls}>{renderArt()}</div>
          )}

          {cut.action === 'attack' && (
            <div className={'vfx-attack-wedge' + sideCls}>{renderArt()}</div>
          )}

          {cut.action === 'ability' && (
            <div className={'vfx-ability-wrap' + sideCls}>
              <div className="vfx-ability-rim" />
              <div className="vfx-ability-oct">{renderArt()}</div>
            </div>
          )}

          {cut.action === 'leader' && (
            <div className="vfx-leader-crest">{renderArt()}</div>
          )}

          {cut.action === 'ex_summon' && (
            <div className={'vfx-ex-triptych' + sideCls}>
              <div className="vfx-ex-shard vfx-ex-shard--1">{renderArt()}</div>
              <div className="vfx-ex-shard vfx-ex-shard--2">{renderArt()}</div>
              <div className="vfx-ex-shard vfx-ex-shard--3">{renderArt()}</div>
            </div>
          )}

          {cut.action === 'jutsu' && (
            <div className={'vfx-jutsu-panel' + sideCls}>{renderArt()}</div>
          )}

          {cut.action === 'final_attack' && (
            <>
              <div className="vfx-final-scrim" />
              <div className="vfx-final-lock">{renderArt()}</div>
              <div className={'vfx-final-split' + sideCls}>
                <div className="vfx-final-half vfx-final-half--top">{renderArt()}</div>
                <div className="vfx-final-half vfx-final-half--bot">{renderArt()}</div>
              </div>
            </>
          )}
        </div>
      )}

      <canvas ref={frontRef} className="vfx-canvas-front" />

      {cut && cut.action === 'leader' && (
        <div key={'bars-' + cut.key} className="vfx-leader-bars-layer">
          <div className="vfx-leader-bar vfx-leader-bar--top" />
          <div className="vfx-leader-bar vfx-leader-bar--bot" />
        </div>
      )}

      {cut && (
        <div key={'copy-' + cut.key} className="vfx-copy-layer">
          {cut.action === 'summon' && (
            <div className={'vfx-summon-plate' + sideCls}>
              <span className="vfx-eyebrow vfx-eyebrow--gold">{cut.label}</span>
              <strong className="vfx-title">{cut.title}</strong>
            </div>
          )}

          {cut.action === 'attack' && (
            <div className={'vfx-attack-plate' + sideCls}>
              <span className="vfx-eyebrow">{cut.label}</span>
              <strong className="vfx-title">{cut.title}</strong>
            </div>
          )}

          {cut.action === 'ability' && (
            <div className="vfx-ability-plate">
              <span className="vfx-ability-pill">{cut.label}</span>
              <strong className="vfx-title">{cut.title}</strong>
            </div>
          )}

          {cut.action === 'leader' && (
            <div className="vfx-leader-plate">
              <span className="vfx-eyebrow vfx-eyebrow--gold">{cut.label}</span>
              <strong className="vfx-title">{cut.title}</strong>
            </div>
          )}

          {cut.action === 'ex_summon' && (
            <div className={'vfx-ex-plate' + sideCls}>
              <span className="vfx-eyebrow vfx-eyebrow--gold">{cut.label}</span>
              <strong className="vfx-title">{cut.title}</strong>
            </div>
          )}

          {cut.action === 'jutsu' && (
            <div className={'vfx-jutsu-plate' + sideCls}>
              <span className="vfx-eyebrow">{cut.label}</span>
              <strong className="vfx-title">{cut.title}</strong>
            </div>
          )}

          {cut.action === 'final_attack' && (
            <div className="vfx-final-plate">
              <span className="vfx-eyebrow vfx-eyebrow--gold">{cut.label}</span>
              <strong className="vfx-title">{cut.title}</strong>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
