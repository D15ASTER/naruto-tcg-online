// Live Duel Whole-Card Board VFX Overlay — wires all 8 approved Animation Studio effects into live duels.
// Whole-card 5:7 intact ArtImg only (zero cropped cut-in banners). Non-blocking (pointer-events: none).
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { ArtImg } from './ProtectedArtCanvas';
import type { GameState, PlayerId } from '../../../engine';
import { CARD_BACKS } from '../lib/art';
import {
  BOARD_VFX_BY_ID,
  clearFxCanvas,
  runSmokePuffCanvas,
  type StageRect,
} from '../vfx/boardVfx';
import { DefeatBurnController } from '../vfx/defeatBurnGl';
import { extractDuelVfx, type DuelVfxItem } from '../vfx/hooks';
import '../duel-vfx.css';

type OverlayVfxItem = Extract<
  DuelVfxItem,
  { kind: 'turn_banner' | 'deck_reveal' | 'effect_stage' | 'defeat_burn' }
>;

interface FlyCardState {
  id: number;
  artId: string | null;
  src: string | null;
  flipToBack: boolean;
  w: number;
  fx0: number;
  fy0: number;
  fx1: number;
  fy1: number;
  durationMs: number;
}

interface StatStampState {
  id: number;
  x: number;
  y: number;
  label: string;
}

interface KoFlyState {
  id: number;
  artId: string;
  src: string;
  w: number;
  h: number;
  x0: number;
  y0: number;
  dx: number;
  dy: number;
  scale: number;
  rot: number;
  durationMs: number;
}

export function DuelVfxOverlay({
  s,
  you,
  reduced: reducedProp,
  artFor,
}: {
  s: GameState;
  you: PlayerId;
  reduced: boolean;
  artFor: (cardId: string, owner: PlayerId) => { src: string; artId: string };
}) {
  const [sysReduced, setSysReduced] = useState(
    () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const reduced = reducedProp || sysReduced;

  const [activeOverlay, setActiveOverlay] = useState<OverlayVfxItem | null>(null);
  const queueRef = useRef<OverlayVfxItem[]>([]);
  const overlayTimerRef = useRef<number>(0);

  const [flyCards, setFlyCards] = useState<FlyCardState[]>([]);
  const [statStamps, setStatStamps] = useState<StatStampState[]>([]);
  const [koFlies, setKoFlies] = useState<KoFlyState[]>([]);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const fxCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const burnCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const burnCtrlRef = useRef<DefeatBurnController | null>(null);

  const timersRef = useRef<Set<number>>(new Set());
  const cancelSmokeRef = useRef<(() => void) | null>(null);
  const lungeCleanupsRef = useRef<Set<() => void>>(new Set());
  const prevStateRef = useRef<GameState | null>(null);
  const lastSeqRef = useRef<number>(s.eventSeq);
  const artForRef = useRef(artFor);
  artForRef.current = artFor;

  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setSysReduced(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  useEffect(() => {
    if (burnCanvasRef.current) {
      burnCtrlRef.current = new DefeatBurnController(burnCanvasRef.current);
    }
    return () => {
      burnCtrlRef.current?.dispose();
      burnCtrlRef.current = null;
    };
  }, []);

  const schedule = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timersRef.current.delete(id);
      fn();
    }, ms);
    timersRef.current.add(id);
    return id;
  }, []);

  const clearAllFx = useCallback(() => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current.clear();
    if (overlayTimerRef.current) {
      window.clearTimeout(overlayTimerRef.current);
      overlayTimerRef.current = 0;
    }
    queueRef.current = [];
    cancelSmokeRef.current?.();
    cancelSmokeRef.current = null;
    clearFxCanvas(fxCanvasRef.current);
    burnCtrlRef.current?.stop();
    for (const cleanup of lungeCleanupsRef.current) cleanup();
    lungeCleanupsRef.current.clear();
    setActiveOverlay(null);
    setFlyCards([]);
    setStatStamps([]);
    setKoFlies([]);
  }, []);

  useEffect(() => () => clearAllFx(), [clearAllFx]);

  const measureInRoot = useCallback((el: Element | null): StageRect | null => {
    const root = rootRef.current;
    if (!root || !el) return null;
    const rr = root.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    if (er.width <= 0 || er.height <= 0) return null;
    return { x: er.left - rr.left, y: er.top - rr.top, w: er.width, h: er.height };
  }, []);

  const advanceQueue = useCallback(
    (nextItem?: OverlayVfxItem) => {
      if (overlayTimerRef.current) {
        window.clearTimeout(overlayTimerRef.current);
        overlayTimerRef.current = 0;
      }
      const item = nextItem ?? queueRef.current.shift() ?? null;
      setActiveOverlay(item);
      if (!item) {
        burnCtrlRef.current?.stop();
        return;
      }

      const spec = BOARD_VFX_BY_ID[item.kind];
      const baseDur = reduced ? spec.reducedMs : spec.durationMs;
      const dur =
        item.kind === 'effect_stage' && queueRef.current.length > 0
          ? Math.min(baseDur, reduced ? 420 : 850)
          : baseDur;

      if (item.kind === 'defeat_burn' && !reduced) {
        burnCtrlRef.current?.start(item.loserHalf, dur);
      }

      overlayTimerRef.current = window.setTimeout(() => {
        overlayTimerRef.current = 0;
        if (item.kind === 'defeat_burn') {
          burnCtrlRef.current?.stop();
        }
        advanceQueue();
      }, dur);
    },
    [reduced],
  );

  const enqueueOverlay = useCallback(
    (item: OverlayVfxItem) => {
      if (item.kind === 'defeat_burn') {
        queueRef.current = [];
        advanceQueue(item);
        return;
      }

      setActiveOverlay((current) => {
        if (!current) {
          advanceQueue(item);
          return item;
        }
        if (current.kind === 'effect_stage' && item.kind === 'effect_stage') {
          advanceQueue(item);
          return item;
        }
        if (queueRef.current.length >= 3) {
          queueRef.current.shift();
        }
        queueRef.current.push(item);
        return current;
      });
    },
    [advanceQueue],
  );

  const triggerSmoke = useCallback(
    (cx: number, cy: number, radius: number, style: 'summon' | 'impact', durationMs: number) => {
      if (reduced || !fxCanvasRef.current) return;
      cancelSmokeRef.current?.();
      cancelSmokeRef.current = runSmokePuffCanvas(
        fxCanvasRef.current,
        cx,
        cy,
        radius,
        style,
        durationMs,
        () => {
          cancelSmokeRef.current = null;
        },
      );
    },
    [reduced],
  );

  useEffect(() => {
    const prev = prevStateRef.current;
    const { items, nextSeq, reset } = extractDuelVfx(prev, s, you, lastSeqRef.current);
    prevStateRef.current = s;
    lastSeqRef.current = nextSeq;

    if (reset) {
      clearAllFx();
      return;
    }
    if (!items.length) return;

    const root = rootRef.current;
    if (!root) return;
    const board = root.parentElement;
    const rr = root.getBoundingClientRect();
    const hasAttackInBatch = items.some((it) => it.kind === 'attack_lunge');
    const impactDelayMs = reduced ? 100 : 380;
    let koStaggerIdx = 0;

    for (const item of items) {
      if (
        item.kind === 'turn_banner' ||
        item.kind === 'deck_reveal' ||
        item.kind === 'effect_stage' ||
        item.kind === 'defeat_burn'
      ) {
        enqueueOverlay(item);
        continue;
      }

      if (item.kind === 'set_support') {
        if (reduced) continue;
        const supRow = board?.querySelector('[data-vfx-support-row="' + item.owner + '"]');
        const targetEl = supRow?.children[item.slot] ?? null;
        const target = measureInRoot(targetEl);
        if (!target) continue;

        const handRect = item.owner === you ? measureInRoot(board?.querySelector('[data-vfx-hand]') ?? null) : null;
        const fx0 = handRect ? handRect.x + handRect.w * 0.5 - target.w * 0.5 : target.x - 28;
        const fy0 = handRect ? handRect.y + 8 : Math.max(-20, target.y - 44);
        const art = item.cardId ? artForRef.current(item.cardId, item.owner) : null;

        const fly: FlyCardState = {
          id: item.key,
          artId: art?.artId ?? null,
          src: art?.src ?? null,
          flipToBack: true,
          w: target.w,
          fx0,
          fy0,
          fx1: target.x,
          fy1: target.y,
          durationMs: 220,
        };
        setFlyCards((cur) => [...cur, fly]);
        schedule(() => {
          setFlyCards((cur) => cur.filter((f) => f.id !== fly.id));
        }, BOARD_VFX_BY_ID.set_support.durationMs);
        continue;
      }

      if (item.kind === 'summon') {
        const el = board?.querySelector<HTMLElement>('[data-instance-id="' + CSS.escape(item.uid) + '"]') ?? null;
        const target = measureInRoot(el);
        const stampText = item.power + 'P / ' + item.health + 'H';

        const land = () => {
          setFlyCards((cur) => cur.filter((f) => f.id !== item.key));
          if (el) {
            el.classList.remove('summon-pop');
            void el.offsetWidth;
            el.classList.add('summon-pop');
            schedule(() => el.classList.remove('summon-pop'), 460);
          }
          if (target) {
            const stamp: StatStampState = {
              id: item.key,
              x: target.x + target.w * 0.5,
              y: target.y + target.h * 0.5,
              label: stampText,
            };
            setStatStamps((cur) => [...cur, stamp]);
            schedule(() => {
              setStatStamps((cur) => cur.filter((st) => st.id !== stamp.id));
            }, reduced ? 280 : 540);
            triggerSmoke(
              target.x + target.w * 0.5,
              target.y + target.h * 0.5,
              Math.max(target.w, target.h) * 0.82,
              'summon',
              380,
            );
          }
        };

        if (target && !reduced) {
          const handRect = item.owner === you ? measureInRoot(board?.querySelector('[data-vfx-hand]') ?? null) : null;
          const fx0 = handRect ? handRect.x + handRect.w * 0.5 - target.w * 0.5 : target.x;
          const fy0 = handRect ? handRect.y + 8 : Math.max(-24, target.y - 46);
          const art = artForRef.current(item.cardId, item.owner);
          const fly: FlyCardState = {
            id: item.key,
            artId: art.artId,
            src: art.src,
            flipToBack: false,
            w: target.w,
            fx0,
            fy0,
            fx1: target.x,
            fy1: target.y,
            durationMs: 200,
          };
          setFlyCards((cur) => [...cur, fly]);
          schedule(land, 200);
        } else {
          land();
        }
        continue;
      }

      if (item.kind === 'attack_lunge') {
        const atkEl =
          item.attackerKind === 'leader'
            ? board?.querySelector<HTMLElement>('[data-vfx-leader="' + item.owner + '"]') ?? null
            : item.attackerUid
              ? board?.querySelector<HTMLElement>('[data-instance-id="' + CSS.escape(item.attackerUid) + '"]') ?? null
              : null;
        const tgtEl =
          item.targetKind === 'leader'
            ? board?.querySelector<HTMLElement>('[data-vfx-leader="' + item.targetOwner + '"]') ?? null
            : item.targetUid
              ? board?.querySelector<HTMLElement>('[data-instance-id="' + CSS.escape(item.targetUid) + '"]') ?? null
              : null;

        const atkRect = measureInRoot(atkEl);
        const tgtRect = measureInRoot(tgtEl);
        if (atkEl && atkRect && tgtRect) {
          const ax = atkRect.x + atkRect.w * 0.5;
          const ay = atkRect.y + atkRect.h * 0.5;
          const tx = tgtRect.x + tgtRect.w * 0.5;
          const ty = tgtRect.y + tgtRect.h * 0.5;
          const lx = (tx - ax) * 0.72;
          const ly = (ty - ay) * 0.72;
          const lungeMs = reduced ? BOARD_VFX_BY_ID.attack_lunge.reducedMs : BOARD_VFX_BY_ID.attack_lunge.durationMs;

          atkEl.style.setProperty('--lx', lx.toFixed(1) + 'px');
          atkEl.style.setProperty('--ly', ly.toFixed(1) + 'px');
          atkEl.style.setProperty('--lunge-ms', lungeMs + 'ms');
          atkEl.classList.remove('dvfx-lunging', 'dvfx-lunging--opp');
          void atkEl.offsetWidth;
          atkEl.classList.add('dvfx-lunging');
          if (item.owner !== you) atkEl.classList.add('dvfx-lunging--opp');

          const cleanup = () => {
            atkEl.classList.remove('dvfx-lunging', 'dvfx-lunging--opp');
            atkEl.style.removeProperty('--lx');
            atkEl.style.removeProperty('--ly');
            atkEl.style.removeProperty('--lunge-ms');
            lungeCleanupsRef.current.delete(cleanup);
          };
          lungeCleanupsRef.current.add(cleanup);
          schedule(cleanup, lungeMs + 40);

          schedule(() => {
            triggerSmoke(tx, ty, Math.max(tgtRect.w, tgtRect.h) * 0.72, 'impact', 320);
          }, impactDelayMs);
        }
        continue;
      }

      if (item.kind === 'ko_discard') {
        if (reduced) continue;
        const srcEl =
          item.slotIndex !== null
            ? board?.querySelector('[data-vfx-char-slot="' + item.owner + '-' + item.slotIndex + '"]') ?? null
            : null;
        const pileEl = board?.querySelector('[data-vfx-trash="' + item.owner + '"]') ?? null;
        const srcRect = measureInRoot(srcEl);
        const pileRect = measureInRoot(pileEl);

        const fallbackW = 72;
        const fallbackH = 100;
        const sRect: StageRect = srcRect ?? {
          x: rr.width * 0.5 - fallbackW * 0.5,
          y: item.owner === you ? rr.height * 0.58 : rr.height * 0.24,
          w: fallbackW,
          h: fallbackH,
        };
        if (!pileRect) continue;

        const art = artForRef.current(item.cardId, item.owner);
        const dur = BOARD_VFX_BY_ID.ko_discard.durationMs;
        const startDelay = (hasAttackInBatch ? impactDelayMs : 0) + koStaggerIdx * 65;
        koStaggerIdx += 1;

        const launchKo = () => {
          const fly: KoFlyState = {
            id: item.key,
            artId: art.artId,
            src: art.src,
            w: sRect.w,
            h: sRect.h,
            x0: sRect.x,
            y0: sRect.y,
            dx: pileRect.x + (pileRect.w - sRect.w) * 0.5,
            dy: pileRect.y + (pileRect.h - sRect.h) * 0.5,
            scale: Math.max(0.28, Math.min(0.85, pileRect.w / Math.max(1, sRect.w))),
            rot: item.owner === you ? -7 : 7,
            durationMs: dur,
          };
          setKoFlies((cur) => [...cur, fly]);
          schedule(() => {
            setKoFlies((cur) => cur.filter((k) => k.id !== fly.id));
          }, dur + 30);
        };

        if (startDelay > 0) schedule(launchKo, startDelay);
        else launchKo();
      }
    }
  }, [s, you, reduced, clearAllFx, enqueueOverlay, measureInRoot, schedule, triggerSmoke]);

  const stageDim = activeOverlay?.kind === 'deck_reveal' || activeOverlay?.kind === 'defeat_burn';

  return (
    <div
      ref={rootRef}
      className={
        'dvfx-root' +
        (reduced ? ' dvfx-root--reduced' : '') +
        (stageDim ? ' dvfx-root--dim' : '')
      }
      aria-hidden="true"
    >
      {flyCards.map((fc) => (
        <div
          key={'fly-' + fc.id}
          className="dvfx-fly-card"
          style={
            {
              width: fc.w + 'px',
              '--fx0': fc.fx0.toFixed(1) + 'px',
              '--fy0': fc.fy0.toFixed(1) + 'px',
              '--fx1': fc.fx1.toFixed(1) + 'px',
              '--fy1': fc.fy1.toFixed(1) + 'px',
              '--fly-ms': fc.durationMs + 'ms',
            } as CSSProperties
          }
        >
          {fc.flipToBack ? (
            <div className="dvfx-fly-flip">
              <div className="dvfx-fly-face dvfx-fly-face--front">
                {fc.artId && fc.src ? (
                  <ArtImg artId={fc.artId} src={fc.src} alt="" draggable={false} />
                ) : (
                  <img src={CARD_BACKS.character} alt="" draggable={false} />
                )}
              </div>
              <div className="dvfx-fly-face dvfx-fly-face--back">
                <img src={CARD_BACKS.character} alt="" draggable={false} />
              </div>
            </div>
          ) : (
            <div className="dvfx-card">
              {fc.artId && fc.src ? (
                <ArtImg artId={fc.artId} src={fc.src} alt="" draggable={false} />
              ) : (
                <img src={CARD_BACKS.character} alt="" draggable={false} />
              )}
            </div>
          )}
        </div>
      ))}

      {koFlies.map((kf) => (
        <div
          key={'ko-' + kf.id}
          className="dvfx-ko-fly"
          style={
            {
              width: kf.w + 'px',
              height: kf.h + 'px',
              '--kx0': kf.x0.toFixed(1) + 'px',
              '--ky0': kf.y0.toFixed(1) + 'px',
              '--kx1': kf.dx.toFixed(1) + 'px',
              '--ky1': kf.dy.toFixed(1) + 'px',
              '--ks1': kf.scale.toFixed(3),
              '--kr1': kf.rot + 'deg',
              '--ko-ms': kf.durationMs + 'ms',
            } as CSSProperties
          }
        >
          <div className="dvfx-card">
            <ArtImg artId={kf.artId} src={kf.src} alt="" draggable={false} />
          </div>
        </div>
      ))}

      {statStamps.map((st) => (
        <span
          key={'st-' + st.id}
          className="dvfx-stat-stamp"
          style={{ left: st.x.toFixed(1) + 'px', top: st.y.toFixed(1) + 'px' }}
        >
          {st.label}
        </span>
      ))}

      <canvas ref={fxCanvasRef} className="dvfx-fx-canvas" />

      {activeOverlay?.kind === 'effect_stage' && (() => {
        const art = artFor(activeOverlay.cardId, activeOverlay.owner);
        return (
          <div
            key={'eff-' + activeOverlay.key}
            className={'dvfx-effect-stage' + (activeOverlay.owner !== you ? ' dvfx-effect-stage--opp' : '')}
          >
            <div className="dvfx-effect-card">
              <ArtImg artId={art.artId} src={art.src} alt="" draggable={false} />
            </div>
            <div className="dvfx-effect-copy">
              <span className="dvfx-effect-tag">{activeOverlay.tag}</span>
              <b className="dvfx-effect-name">{activeOverlay.title}</b>
              <p className="dvfx-effect-text">{activeOverlay.text}</p>
            </div>
          </div>
        );
      })()}

      <canvas ref={burnCanvasRef} className="dvfx-burn-canvas" />

      {activeOverlay?.kind === 'turn_banner' && (
        <div key={'tb-' + activeOverlay.key} className="dvfx-overlay-center">
          <div
            className={'dvfx-turn-banner' + (!activeOverlay.mine ? ' dvfx-turn-banner--opp' : '')}
            style={
              {
                '--tb-ms': (reduced ? BOARD_VFX_BY_ID.turn_banner.reducedMs : BOARD_VFX_BY_ID.turn_banner.durationMs) + 'ms',
              } as CSSProperties
            }
          >
            <span className="dvfx-turn-label">
              {activeOverlay.mine ? 'YOUR TURN' : "OPPONENT'S TURN"}
            </span>
          </div>
        </div>
      )}

      {activeOverlay?.kind === 'deck_reveal' && (() => {
        const art = artFor(activeOverlay.cardId, activeOverlay.owner);
        const revMs = reduced ? BOARD_VFX_BY_ID.deck_reveal.reducedMs : BOARD_VFX_BY_ID.deck_reveal.durationMs;
        return (
          <div key={'rev-' + activeOverlay.key} className="dvfx-overlay-center">
            <div className="dvfx-reveal-wrap">
              <span className="dvfx-reveal-pill">REVEALED TO BOTH PLAYERS</span>
              <div className="dvfx-reveal-scene" style={{ '--rev-ms': revMs + 'ms' } as CSSProperties}>
                <div className="dvfx-reveal-card">
                  <div className="dvfx-reveal-face dvfx-reveal-face--front">
                    <ArtImg artId={art.artId} src={art.src} alt="" draggable={false} />
                  </div>
                  <div className="dvfx-reveal-face dvfx-reveal-face--back">
                    <img src={CARD_BACKS.character} alt="" draggable={false} />
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {activeOverlay?.kind === 'defeat_burn' && (
        <div
          key={'def-' + activeOverlay.key}
          className={'dvfx-defeat-stamp-wrap dvfx-defeat-stamp-wrap--' + activeOverlay.loserHalf}
        >
          <span className="dvfx-defeat-stamp">DEFEAT</span>
        </div>
      )}
    </div>
  );
}
