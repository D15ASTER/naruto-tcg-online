// Live Duel Whole-Card Board VFX Overlay — wires all 8 approved Animation Studio effects into live duels.
// Whole-card 5:7 intact ArtImg only (zero cropped cut-in banners). Non-blocking (pointer-events: none).
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { ArtImg } from './ProtectedArtCanvas';
import type { GameState, PlayerId } from '../../../engine';
import type { CardColor } from '../../../data/cards';
import { CARD_BACKS } from '../lib/art';
import { playCardDraw } from '../lib/sfx';
import {
  BOARD_VFX_BY_ID,
  arcFlight,
  clearFxCanvas,
  runSmokePuffCanvas,
  type StageRect,
} from '../vfx/boardVfx';
import { DefeatBurnController } from '../vfx/defeatBurnGl';
import { extractDuelVfx, isLethalFinalBlow, finalBlowTiming, finalBlowAttacker, finalBlowLeader, leaderAttackSync, loadLeaderAttackSync, loadFinalBlowSync, FINAL_BLOW_CLIP_MS, LIVE_CARD_REMOVAL_SMOKE_VFX, type DuelVfxItem } from '../vfx/hooks';
import { LIVE_LEADER_ATTACK_VFX, playRasengan, preloadRasengan, stopRasengan } from '../vfx/rasenganAttack';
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
  h: number;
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
  holdMs: number;
  durationMs: number;
}

const FLY_START_SCALE = 0.78;

type LungeKf = (x: number, y: number, sc: number, rot: number, offset: number) => Keyframe;

/** Anticipation -> strike -> short hit-stop -> settle, sampled densely with easing baked in so velocity never drops to zero at a keyframe. */
function lungeFrames(kf: LungeKf, lx: number, ly: number, dir: number): Keyframe[] {
  const poses = [
    { t: 0, x: 0, y: 0, s: 1, r: 0 },
    { t: 0.2, x: -lx * 0.08, y: -ly * 0.08 + dir * 4, s: 1.1, r: dir * 5 },
    { t: 0.46, x: lx, y: ly, s: 1.16, r: dir * -3 },
    { t: 0.56, x: lx * 0.96, y: ly * 0.96, s: 1.12, r: dir * -2 },
    { t: 1, x: 0, y: 0, s: 1, r: 0 },
  ];
  const ease = (u: number) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);
  const out: Keyframe[] = [];
  for (let i = 0; i < poses.length - 1; i++) {
    const a = poses[i];
    const b = poses[i + 1];
    const steps = 6;
    for (let k = 0; k < steps; k++) {
      const u = k / steps;
      const e = i === 2 ? u : ease(u);
      out.push(kf(
        a.x + (b.x - a.x) * e,
        a.y + (b.y - a.y) * e,
        a.s + (b.s - a.s) * e,
        a.r + (b.r - a.r) * e,
        a.t + (b.t - a.t) * u,
      ));
    }
  }
  const end = poses[poses.length - 1];
  out.push(kf(end.x, end.y, end.s, end.r, 1));
  return out;
}
const FLY_START_ROT = -6;

interface HandFly {
  id: number;
  kind: 'draw' | 'discard' | 'return';
  owner: PlayerId;
  artId: string | null;
  src: string | null;
  back: string;
  w: number;
  h: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  delayMs: number;
  durationMs: number;
  revealUid: string | null;
  /** Scale at the deck / trash end of the flight, relative to the hand-card-sized element. */
  pileScale: number;
}

export function DuelVfxOverlay({
  s,
  you,
  reduced: reducedProp,
  artFor,
  leaderColors,
  onOpeningDeal,
  onDealStep,
}: {
  s: GameState;
  you: PlayerId;
  reduced: boolean;
  artFor: (cardId: string, owner: PlayerId) => { src: string; artId: string };
  leaderColors?: Record<PlayerId, CardColor>;
  /** Opening-hand deal gate: true while the deal plays (hold the Mulligan prompt), false when done. */
  onOpeningDeal?: (dealing: boolean) => void;
  /** Cards of owner that have launched toward hand so far during the opening deal / mulligan redraw. */
  onDealStep?: (owner: PlayerId, launched: number) => void;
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
  // Final-blow buildup: vignette + energy gathering on the attacker, then a finishing strike flash on the defending leader.
  const [finale, setFinale] = useState<{ key: number; ax: number; ay: number; tx: number; ty: number; color: CardColor | null; buildup: number; strike: boolean; clip?: boolean } | null>(null);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const fxCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const burnCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const burnCtrlRef = useRef<DefeatBurnController | null>(null);
  const flyEls = useRef(new Map<number, HTMLElement>());
  const koEls = useRef(new Map<number, HTMLElement>());
  const startedAnims = useRef(new WeakSet<HTMLElement>());

  const timersRef = useRef<Set<number>>(new Set());
  const cancelSmokeRef = useRef<(() => void) | null>(null);
  const lungeAnimsRef = useRef<Set<Animation>>(new Set());
  const hiddenElsRef = useRef<Set<HTMLElement>>(new Set());
  // Last laid-out rect of every live character, keyed by uid, so a KO'd card can be
  // re-shown at its exact pre-KO position even though React already removed it.
  const charRectsRef = useRef<Map<string, StageRect>>(new Map());
  const [handFlies, setHandFlies] = useState<HandFly[]>([]);
  const handEls = useRef(new Map<number, HTMLElement>());
  const handSeq = useRef(1);
  const dealtOpeningRef = useRef(false);
  const handRectsRef = useRef(new Map<string, StageRect>());
  const onOpeningDealRef = useRef(onOpeningDeal);
  onOpeningDealRef.current = onOpeningDeal;
  const onDealStepRef = useRef(onDealStep);
  onDealStepRef.current = onDealStep;
  const prevStateRef = useRef<GameState | null>(null);
  const lastSeqRef = useRef<number>(s.eventSeq);
  const artForRef = useRef(artFor);
  artForRef.current = artFor;
  const leaderColorsRef = useRef(leaderColors);
  leaderColorsRef.current = leaderColors;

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

  const revealAll = useCallback(() => {
    for (const el of hiddenElsRef.current) el.removeAttribute('data-vfx-hidden');
    hiddenElsRef.current.clear();
  }, []);

  const conceal = useCallback((el: HTMLElement | null) => {
    if (!el) return;
    el.setAttribute('data-vfx-hidden', '');
    // The board's own summon-in entrance would replay when the card is revealed; the flight replaces it.
    if (el.classList.contains('char')) el.style.animation = 'none';
    hiddenElsRef.current.add(el);
  }, []);

  const reveal = useCallback((el: HTMLElement | null) => {
    if (!el) return;
    el.removeAttribute('data-vfx-hidden');
    hiddenElsRef.current.delete(el);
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
    for (const anim of lungeAnimsRef.current) anim.cancel();
    lungeAnimsRef.current.clear();
    stopRasengan();
    revealAll();
    setActiveOverlay(null);
    setFlyCards([]);
    setStatStamps([]);
    setKoFlies([]);
    setHandFlies([]);
    setFinale(null);
  }, [revealAll]);

  useEffect(() => { if (LIVE_LEADER_ATTACK_VFX) preloadRasengan(); }, []);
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
        burnCtrlRef.current?.start(item.loserHalf, dur, leaderColorsRef.current?.[item.loser]);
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


  const cacheHandRects = useCallback(() => {
    const root = rootRef.current;
    const board = root?.parentElement;
    if (!root || !board) return;
    const rr = root.getBoundingClientRect();
    const next = new Map<string, StageRect>();
    board.querySelectorAll<HTMLElement>('[data-vfx-hand-card]').forEach((wrap) => {
      const uid = wrap.getAttribute('data-vfx-hand-card');
      // The wrapper span is an empty inline box (the card inside is position:absolute), so measure the card itself.
      const el = wrap.querySelector<HTMLElement>('.in-hand') ?? wrap;
      const er = el.getBoundingClientRect();
      if (uid && er.width > 0) next.set(uid, { x: er.left - rr.left, y: er.top - rr.top, w: er.width, h: er.height });
    });
    handRectsRef.current = next;
  }, []);

  // Draw (Deck -> Hand), Mulligan return (Hand -> Deck) and hand discard (Hand -> Discard) flights.
  useLayoutEffect(() => {
    const prev = prevStateRef.current;
    const root = rootRef.current;
    const board = root?.parentElement ?? null;
    const flights: HandFly[] = [];
    if (!root || !board) return;
    const q = (sel: string) => board.querySelector<HTMLElement>(sel);
    const backOf = (p: PlayerId) => {
      const stack = q('[data-vfx-deck="' + p + '"] .deck-stack');
      const bg = stack ? getComputedStyle(stack).backgroundImage : '';
      const m = /url\(["']?(.*?)["']?\)/.exec(bg);
      return m ? m[1] : CARD_BACKS.character;
    };
    // Always a single card-sized element. The hand wrapper span has a 0x0 box, and the .hand
    // section is a full-width strip, which used to size the flight as a giant box.
    const handSlot = (p: PlayerId, uid: string | null) => {
      if (p !== you) return q('[data-vfx-opp-hand="' + p + '"] .deck-stack') ?? q('[data-vfx-opp-hand="' + p + '"]');
      const span = uid ? q('[data-vfx-hand-card="' + CSS.escape(uid) + '"]') : null;
      return span?.querySelector<HTMLElement>('.in-hand') ?? q('[data-vfx-hand-card] .in-hand')
        ?? q('[data-vfx-deck="' + p + '"] .deck-stack');
    };
    const portrait = (r: StageRect | null): StageRect | null => {
      if (!r || r.w <= r.h * 0.8) return r;
      const w = r.h * 63 / 88;
      return { x: r.x + (r.w - w) / 2, y: r.y, w, h: r.h };
    };
    const fresh = prev ? s.events.filter((e) => e.seq > lastSeqRef.current) : [];
    const mulliganed = (p: PlayerId) => fresh.some((e) => e.type === 'mulligan' && e.player === p);
    const onBoard = (st: GameState, uid: string) =>
      (['p1', 'p2'] as const).some((pid) => st.players[pid].characters.some((c) => c && c.uid === uid));

    // Rematch / new game inside the same overlay: allow the opening deal again.
    if (prev && s.eventSeq < lastSeqRef.current) dealtOpeningRef.current = false;
    let gate = false;
    let redeal = false;
    for (const p of ['p1', 'p2'] as const) {
      const deck = measureInRoot(q('[data-vfx-deck="' + p + '"] .deck-stack') ?? q('[data-vfx-deck="' + p + '"]'));
      const deckEl = q('[data-vfx-deck="' + p + '"] .deck-stack');
      const hand = s.players[p].hand;
      const back = backOf(p);
      const opening = !dealtOpeningRef.current && !s.rps && !s.winner && (s.awaitingMulligan !== null || (s.turn <= 1 && !prev));
      let draws: { uid: string; cardId: string }[] = [];
      let returns: { uid: string; cardId: string }[] = [];
      let discards: { uid: string; cardId: string }[] = [];
      let base = 0;
      if (opening) {
        draws = hand;
        gate = true;
      } else if (prev && prev !== s) {
        const ph = prev.players[p].hand;
        if (mulliganed(p)) {
          returns = ph;
          draws = hand;
          base = reduced ? 0 : 280;
          redeal = true;
        } else if (p === you) {
          const prevUids = new Set(ph.map((c) => c.uid));
          draws = hand.filter((c) => !prevUids.has(c.uid) && !onBoard(prev, c.uid));
          const nextUids = new Set(hand.map((c) => c.uid));
          const prevTrash = new Set(prev.players[p].trash.map((c) => c.uid));
          const trashNew = new Set(s.players[p].trash.filter((c) => !prevTrash.has(c.uid)).map((c) => c.uid));
          discards = ph.filter((c) => !nextUids.has(c.uid) && trashNew.has(c.uid));
        } else {
          // Opponent hand uids are redacted per index online: compare counts, and trash uids for discards.
          const prevTrash = new Set(prev.players[p].trash.map((c) => c.uid));
          const prevChars = new Set(prev.players[p].characters.filter(Boolean).map((c) => c!.uid));
          discards = s.players[p].trash.filter((c) => !prevTrash.has(c.uid) && !prevChars.has(c.uid) && ph.some((h) => h.cardId === c.cardId || h.cardId === 'HIDDEN'));
          const delta = hand.length - ph.length;
          draws = delta > 0 ? hand.slice(hand.length - delta) : [];
        }
      }
      if (reduced) {
        draws = [];
        returns = [];
        discards = [];
      }
      const flyMs = 440;
      returns.forEach((c, i) => {
        const from = portrait(handRectsRef.current.get(c.uid) ?? measureInRoot(handSlot(p, null)));
        if (!deck || !from) return;
        const art = p === you ? artForRef.current(c.cardId, p) : null;
        flights.push({ id: handSeq.current++, kind: 'return', owner: p, artId: art?.artId ?? null, src: art?.src ?? null, back, w: from.w, h: from.h,
          x0: from.x, y0: from.y, x1: deck.x + (deck.w - from.w) / 2, y1: deck.y + (deck.h - from.h) / 2, delayMs: i * 40, durationMs: 320, revealUid: null,
          pileScale: Math.min(1, deck.w / from.w) });
      });
      discards.forEach((c, i) => {
        const from = portrait(handRectsRef.current.get(c.uid) ?? measureInRoot(handSlot(p, null)));
        const pile = measureInRoot(q('[data-vfx-trash="' + p + '"] .trash-slot') ?? q('[data-vfx-trash="' + p + '"]'));
        if (!from || !pile) return;
        const art = artForRef.current(c.cardId, p);
        const known = p === you || c.cardId !== 'HIDDEN';
        flights.push({ id: handSeq.current++, kind: 'discard', owner: p, artId: known ? art.artId : null, src: known ? art.src : null, back,
          w: from.w, h: from.h, x0: from.x, y0: from.y, x1: pile.x + (pile.w - from.w) / 2, y1: pile.y + (pile.h - from.h) / 2,
          delayMs: i * 80, durationMs: 380, revealUid: null, pileScale: Math.min(1, pile.w / from.w) });
      });
      draws.forEach((c, i) => {
        const slotEl = handSlot(p, c.uid);
        const to = portrait(measureInRoot(slotEl));
        if (!deck || !to) return;
        const step = opening || base > 0 ? 110 : 90;
        const delay = base + i * step;
        const art = p === you ? artForRef.current(c.cardId, p) : null;
        const wrap = p === you && c.uid ? q('[data-vfx-hand-card="' + CSS.escape(c.uid) + '"]') : null;
        if (wrap) conceal(wrap);
        flights.push({ id: handSeq.current++, kind: 'draw', owner: p, artId: art?.artId ?? null, src: art?.src ?? null, back,
          w: to.w, h: to.h, x0: deck.x + (deck.w - to.w) / 2, y0: deck.y + (deck.h - to.h) / 2, x1: to.x, y1: to.y,
          delayMs: delay, durationMs: flyMs, revealUid: wrap ? c.uid : null,
          pileScale: Math.min(1, deck.w / to.w) });
        if (deckEl) schedule(() => {
          deckEl.classList.remove('dvfx-deck-pull');
          void deckEl.offsetWidth;
          deckEl.classList.add('dvfx-deck-pull');
          schedule(() => deckEl.classList.remove('dvfx-deck-pull'), 160);
        }, delay);
        schedule(() => playCardDraw(), delay);
        if (opening || base > 0) schedule(() => onDealStepRef.current?.(p, i + 1), delay);
        if (wrap) schedule(() => {
          const el = q('[data-vfx-hand-card="' + CSS.escape(c.uid) + '"]');
          reveal(el);
          el?.setAttribute('data-deal-shown', '');
        }, delay + flyMs);
      });
    }
    if (redeal && !reduced && mulliganed(you)) {
      const handEl = q('[data-vfx-hand]');
      handEl?.setAttribute('data-deal-hide', '');
      handEl?.querySelectorAll('[data-deal-shown]').forEach((el) => el.removeAttribute('data-deal-shown'));
    }
    if (redeal && !reduced) {
      onOpeningDealRef.current?.(true);
      for (const p of ['p1', 'p2'] as const) if (mulliganed(p)) onDealStepRef.current?.(p, 0);
      const n = Math.max(s.players.p1.hand.length, s.players.p2.hand.length, 1);
      schedule(() => onOpeningDealRef.current?.(false), 280 + (n - 1) * 110 + 440 + 150);
    }
    if (gate && !reduced) {
      const handEl = q('[data-vfx-hand]');
      handEl?.setAttribute('data-deal-hide', '');
      handEl?.querySelectorAll('[data-deal-shown]').forEach((el) => el.removeAttribute('data-deal-shown'));
    }
    if (gate) {
      for (const p of ['p1', 'p2'] as const) onDealStepRef.current?.(p, 0);
      dealtOpeningRef.current = true;
      const n = Math.max(s.players.p1.hand.length, s.players.p2.hand.length, 1);
      const total = reduced ? 0 : (n - 1) * 110 + 440 + 150;
      onOpeningDealRef.current?.(true);
      schedule(() => onOpeningDealRef.current?.(false), total);
    }
    if (flights.length) setHandFlies((cur) => [...cur, ...flights]);
    for (const f of flights) {
      schedule(() => setHandFlies((cur) => cur.filter((x) => x.id !== f.id)), f.delayMs + f.durationMs + 40);
    }
    cacheHandRects();
    // Runs before the main VFX layout effect updates prevStateRef.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s]);

  // Layout effect: runs before paint, so destination cards are hidden and KO cards are
  // re-mounted on the very first frame of the new state (no 1-frame flash or vanish).
  useLayoutEffect(() => {
    const prev = prevStateRef.current;
    const { items, nextSeq, reset } = extractDuelVfx(prev, s, you, lastSeqRef.current);
    prevStateRef.current = s;
    lastSeqRef.current = nextSeq;

    const root = rootRef.current;
    const board = root?.parentElement ?? null;

    const cacheCharRects = () => {
      if (!board || !root) return;
      const rr = root.getBoundingClientRect();
      const next = new Map<string, StageRect>();
      board.querySelectorAll<HTMLElement>('[data-instance-id]').forEach((el) => {
        const uid = el.getAttribute('data-instance-id');
        const er = el.getBoundingClientRect();
        if (uid && er.width > 0 && er.height > 0) {
          next.set(uid, { x: er.left - rr.left, y: er.top - rr.top, w: er.width, h: er.height });
        }
      });
      charRectsRef.current = next;
    };

    if (reset) {
      clearAllFx();
      cacheCharRects();
      return;
    }
    if (!items.length || !root) {
      cacheCharRects();
      return;
    }

    const rr = root.getBoundingClientRect();
    const hasAttackInBatch = items.some((it) => it.kind === 'attack_lunge');
    const impactDelayMs = reduced ? 100 : 380;
    let koStaggerIdx = 0;
    const lethal = items.some((it) => it.kind === 'defeat_burn') && isLethalFinalBlow(s);
    const finaleTiming = finalBlowTiming(reduced, lethal ? finalBlowAttacker(s) : undefined);

    // Pass 1: read every rect before any style/attribute write.
    type Plan = { item: DuelVfxItem; el: HTMLElement | null; rect: StageRect | null; extra?: StageRect | null; hand?: StageRect | null };
    const plans: Plan[] = [];
    for (const item of items) {
      if (item.kind === 'set_support') {
        const supRow = board?.querySelector('[data-vfx-support-row="' + item.owner + '"]');
        const el = (supRow?.children[item.slot] as HTMLElement | undefined) ?? null;
        const hand = item.owner === you ? measureInRoot(board?.querySelector('[data-vfx-hand]') ?? null) : null;
        plans.push({ item, el, rect: measureInRoot(el), hand });
      } else if (item.kind === 'summon') {
        const el = board?.querySelector<HTMLElement>('[data-instance-id="' + CSS.escape(item.uid) + '"]') ?? null;
        const hand = item.owner === you ? measureInRoot(board?.querySelector('[data-vfx-hand]') ?? null) : null;
        plans.push({ item, el, rect: measureInRoot(el), hand });
      } else if (item.kind === 'attack_lunge') {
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
        plans.push({ item, el: atkEl, rect: measureInRoot(atkEl), extra: measureInRoot(tgtEl) });
      } else if (item.kind === 'ko_discard') {
        const slotEl =
          item.slotIndex !== null
            ? board?.querySelector('[data-vfx-char-slot="' + item.owner + '-' + item.slotIndex + '"]') ?? null
            : null;
        const pileEl = board?.querySelector('[data-vfx-trash="' + item.owner + '"]') ?? null;
        const cached = item.uid ? charRectsRef.current.get(item.uid) ?? null : null;
        plans.push({ item, el: null, rect: cached ?? measureInRoot(slotEl), extra: measureInRoot(pileEl) });
      } else {
        plans.push({ item, el: null, rect: null });
      }
    }

    // Pass 2: writes.
    for (const { item, el, rect, extra, hand } of plans) {
      if (
        item.kind === 'turn_banner' ||
        item.kind === 'deck_reveal' ||
        item.kind === 'effect_stage' ||
        item.kind === 'defeat_burn'
      ) {
        // Defeat Burn (and its DEFEAT stamp) plays only for the player who lost.
        if (item.kind === 'defeat_burn' && item.loser !== you) { /* winner: no burn */ }
        else if (item.kind === 'defeat_burn' && lethal) schedule(() => enqueueOverlay(item), finaleTiming.burnAt);
        else enqueueOverlay(item);
        continue;
      }

      if (item.kind === 'set_support') {
        if (reduced || !rect) continue;
        const fx0 = hand ? hand.x + hand.w * 0.5 - rect.w * 0.5 : rect.x - 28;
        const fy0 = hand ? hand.y + 8 : Math.max(-20, rect.y - 44);
        const art = item.cardId ? artForRef.current(item.cardId, item.owner) : null;
        // Land on the face the slot actually shows, so the handoff never swaps front/back.
        const landsBack = !el || !!el.querySelector('.back') || !art;
        conceal(el);
        const fly: FlyCardState = {
          id: item.key,
          artId: art?.artId ?? null,
          src: art?.src ?? null,
          flipToBack: landsBack && !!art,
          w: rect.w,
          h: rect.h,
          fx0,
          fy0,
          fx1: rect.x,
          fy1: rect.y,
          durationMs: landsBack && art ? 420 : 300,
        };
        setFlyCards((cur) => [...cur, fly]);
        schedule(() => {
          reveal(el);
          setFlyCards((cur) => cur.filter((f) => f.id !== fly.id));
        }, fly.durationMs);
        continue;
      }

      if (item.kind === 'summon') {
        const stampText = item.power + 'P / ' + item.health + 'H';
        const land = () => {
          reveal(el);
          setFlyCards((cur) => cur.filter((f) => f.id !== item.key));
          if (rect) {
            const stamp: StatStampState = {
              id: item.key,
              x: rect.x + rect.w * 0.5,
              y: rect.y + rect.h * 0.5,
              label: stampText,
            };
            setStatStamps((cur) => [...cur, stamp]);
            schedule(() => {
              setStatStamps((cur) => cur.filter((st) => st.id !== stamp.id));
            }, reduced ? 280 : 540);
            triggerSmoke(rect.x + rect.w * 0.5, rect.y + rect.h * 0.5, Math.max(rect.w, rect.h) * 0.82, 'summon', 380);
          }
        };

        if (rect && el && !reduced) {
          conceal(el);
          const fx0 = hand ? hand.x + hand.w * 0.5 - rect.w * 0.5 : rect.x;
          const fy0 = hand ? hand.y + 8 : Math.max(-24, rect.y - 46);
          const art = artForRef.current(item.cardId, item.owner);
          const fly: FlyCardState = {
            id: item.key,
            artId: art.artId,
            src: art.src,
            flipToBack: false,
            w: rect.w,
            h: rect.h,
            fx0,
            fy0,
            fx1: rect.x,
            fy1: rect.y,
            durationMs: 280,
          };
          setFlyCards((cur) => [...cur, fly]);
          schedule(land, fly.durationMs);
        } else {
          land();
        }
        continue;
      }

      if (item.kind === 'attack_lunge') {
        const atkRect = rect;
        const tgtRect = extra;
        if (el && atkRect && tgtRect) {
          const ax = atkRect.x + atkRect.w * 0.5;
          const ay = atkRect.y + atkRect.h * 0.5;
          const tx = tgtRect.x + tgtRect.w * 0.5;
          const ty = tgtRect.y + tgtRect.h * 0.5;
          const lx = (tx - ax) * 0.72;
          const ly = (ty - ay) * 0.72;
          const lungeMs = reduced ? BOARD_VFX_BY_ID.attack_lunge.reducedMs : BOARD_VFX_BY_ID.attack_lunge.durationMs;
          const dir = item.owner === you ? -1 : 1;

          // WAAPI with composite 'add' layers the lunge on top of whatever transform the
          // card already has (rested rotation, hover, selection) and survives React
          // re-rendering the element's className mid-lunge.
          const la = item.attackerKind === 'leader' ? leaderAttackSync('leader', item.attackerCardId) : null;
          const leaderVfx = item.attackerKind === 'leader' ? finalBlowLeader(item.attackerCardId) : 'default';
          if (LIVE_LEADER_ATTACK_VFX && (leaderVfx === 'naruto' || leaderVfx === 'sasuke')) {
            const host = rootRef.current?.parentElement;
            if (host) {
              const sync = loadLeaderAttackSync()[leaderVfx];
              playRasengan({
                host,
                from: atkRect,
                to: tgtRect,
                audioStartMs: sync.audioStartMs,
                impactMs: sync.impactMs,
                reduced,
                who: leaderVfx,
              });
            }
          }
          const contactMs = reduced ? 100 : impactDelayMs;
          const lead = la ? Math.max(0, la.impact - contactMs) : 0;
          const runLunge = () => {
          for (const old of el.getAnimations()) {
            if ((old as Animation & { id?: string }).id === 'dvfx-lunge') old.cancel();
          }
          const kf = (x: number, y: number, sc: number, rot: number, offset: number): Keyframe => ({
            transform: 'translate3d(' + x.toFixed(1) + 'px, ' + y.toFixed(1) + 'px, 0) scale(' + sc + ') rotate(' + rot + 'deg)',
            offset,
          });
          const anim = el.animate(
            reduced
              ? [kf(0, 0, 1, 0, 0), kf(lx * 0.3, ly * 0.3, 1.04, 0, 0.5), kf(0, 0, 1, 0, 1)]
              : lungeFrames(kf, lx, ly, dir),
            { duration: lungeMs, easing: 'linear', composite: 'add', fill: 'none' },
          );
          anim.id = 'dvfx-lunge';
          lungeAnimsRef.current.add(anim);
          anim.onfinish = () => lungeAnimsRef.current.delete(anim);
          anim.oncancel = () => lungeAnimsRef.current.delete(anim);

          };
          if (lead > 0) {
            // Wind back / charge until the Leader clip's strike, then lunge so contact lands at impactMs.
            if (!reduced) {
              const bx = ((ax - tx) * 0.06).toFixed(1);
              const by = ((ay - ty) * 0.06).toFixed(1);
              const wind = el.animate(
                [
                  { transform: 'translate3d(0, 0, 0) scale(1)' },
                  { transform: 'translate3d(' + bx + 'px, ' + by + 'px, 0) scale(1.08)' },
                ],
                { duration: la!.impact, easing: 'cubic-bezier(0.3, 0, 0.2, 1)', composite: 'add', fill: 'forwards' },
              );
              wind.id = 'dvfx-lunge';
              lungeAnimsRef.current.add(wind);
              wind.onfinish = wind.oncancel = () => lungeAnimsRef.current.delete(wind);
              schedule(() => { wind.cancel(); runLunge(); }, lead);
            } else schedule(runLunge, lead);
          } else runLunge();
          schedule(() => {
            triggerSmoke(tx, ty, Math.max(tgtRect.w, tgtRect.h) * 0.72, 'impact', 320);
          }, lead + impactDelayMs);
        }
        continue;
      }

      if (item.kind === 'ko_discard') {
        if (reduced) continue;
        const pileRect = extra;
        if (!pileRect) continue;
        const fallbackW = 72;
        const fallbackH = 100;
        const sRect: StageRect = rect ?? {
          x: rr.width * 0.5 - fallbackW * 0.5,
          y: item.owner === you ? rr.height * 0.58 : rr.height * 0.24,
          w: fallbackW,
          h: fallbackH,
        };
        const art = artForRef.current(item.cardId, item.owner);
        const dur = BOARD_VFX_BY_ID.ko_discard.durationMs;
        // Sit on the slot through the lunge, take the hit, then glide. Mounted at 0ms so it never vanishes.
        const holdMs = (hasAttackInBatch ? impactDelayMs : 0) + koStaggerIdx * 65;
        koStaggerIdx += 1;
        const fly: KoFlyState = {
          id: item.key,
          artId: art.artId,
          src: art.src,
          w: sRect.w,
          h: sRect.h,
          x0: sRect.x,
          y0: sRect.y,
          dx: LIVE_CARD_REMOVAL_SMOKE_VFX ? sRect.x : pileRect.x + (pileRect.w - sRect.w) * 0.5,
          dy: LIVE_CARD_REMOVAL_SMOKE_VFX ? sRect.y : pileRect.y + (pileRect.h - sRect.h) * 0.5,
          scale: LIVE_CARD_REMOVAL_SMOKE_VFX ? 1 : Math.max(0.28, Math.min(0.85, pileRect.w / Math.max(1, sRect.w))),
          rot: LIVE_CARD_REMOVAL_SMOKE_VFX ? 0 : item.owner === you ? -7 : 7,
          holdMs,
          durationMs: LIVE_CARD_REMOVAL_SMOKE_VFX ? 920 : dur,
        };
        setKoFlies((cur) => [...cur, fly]);
        schedule(() => {
          setKoFlies((cur) => cur.filter((k) => k.id !== fly.id));
        }, holdMs + (LIVE_CARD_REMOVAL_SMOKE_VFX ? 960 : dur + 30));
      }
    }

    if (lethal) {
      const dmg = [...s.events].reverse().find((e) => e.type === 'damage' && e.detail === 'leader' && e.player !== 'system');
      const attacker = dmg && dmg.player !== 'system' ? dmg.player : null;
      if (dmg && attacker) {
        const defender: PlayerId = attacker === 'p1' ? 'p2' : 'p1';
        const ch = dmg.cardId === s.players[attacker].leaderId ? null : s.players[attacker].characters.find((c) => c && c.cardId === dmg.cardId);
        const atkEl = ch
          ? board?.querySelector<HTMLElement>('[data-instance-id="' + CSS.escape(ch.uid) + '"]') ?? null
          : board?.querySelector<HTMLElement>('[data-vfx-leader="' + attacker + '"]') ?? null;
        const tgtEl = board?.querySelector<HTMLElement>('[data-vfx-leader="' + defender + '"]') ?? null;
        const center = (r: StageRect | null, fy: number) =>
          r ? { x: r.x + r.w * 0.5, y: r.y + r.h * 0.5 } : { x: rr.width * 0.5, y: rr.height * fy };
        const a = center(measureInRoot(atkEl), attacker === you ? 0.8 : 0.2);
        const t = center(measureInRoot(tgtEl), defender === you ? 0.8 : 0.2);
        const { buildup } = finaleTiming;
        const fbWho = finalBlowLeader(dmg.cardId ?? dmg.characterName);
        const fbClip = fbWho === 'naruto' || fbWho === 'sasuke';
        setFinale({ key: dmg.seq, ax: a.x, ay: a.y, tx: t.x, ty: t.y, color: leaderColorsRef.current?.[attacker] ?? null, buildup, strike: false, clip: fbClip });
        if (fbClip && LIVE_LEADER_ATTACK_VFX) {
          const host = rootRef.current?.parentElement;
          const from = measureInRoot(atkEl);
          const to = measureInRoot(tgtEl);
          if (host && from && to) {
            const sync = loadFinalBlowSync()[fbWho];
            playRasengan({
              host,
              from,
              to,
              audioStartMs: sync.audioStartMs,
              impactMs: sync.impactMs,
              reduced,
              who: fbWho,
              finale: true,
              audioEndMs: Math.max(0, sync.audioStartMs) + FINAL_BLOW_CLIP_MS[fbWho],
            });
          }
        }

        // Anticipation: the attacker winds back away from the target while energy gathers.
        let windRef: Animation | null = null;
        if (atkEl && !reduced) {
          const bx = ((a.x - t.x) * 0.06).toFixed(1);
          const by = ((a.y - t.y) * 0.06).toFixed(1);
          const wind = atkEl.animate(
            [
              { transform: 'translate3d(0, 0, 0) scale(1)' },
              { transform: 'translate3d(' + bx + 'px, ' + by + 'px, 0) scale(1.08)' },
            ],
            { duration: buildup, easing: 'cubic-bezier(0.3, 0, 0.2, 1)', composite: 'add', fill: 'forwards' },
          );
          lungeAnimsRef.current.add(wind);
          wind.onfinish = wind.oncancel = () => lungeAnimsRef.current.delete(wind);
          windRef = wind;
        }

        // Finishing strike: starts early so its contact (30% of strikeMs) lands when the buildup ends (the Final Blow SFX fires then in App).
        const strikeMs = reduced ? 160 : 300;
        schedule(() => {
          setFinale((cur) => (cur && cur.key === dmg.seq ? { ...cur, strike: true } : cur));
          triggerSmoke(t.x, t.y, 90, 'impact', 320);
        }, buildup);
        schedule(() => {
          if (atkEl && !reduced) {
            const lx = (t.x - a.x) * 0.72;
            const ly = (t.y - a.y) * 0.72;
            const pose = (k: number, sc: number, offset: number): Keyframe => ({
              transform: 'translate3d(' + (lx * k).toFixed(1) + 'px, ' + (ly * k).toFixed(1) + 'px, 0) scale(' + sc + ')',
              offset,
            });
            const hit = atkEl.animate(
              [pose(0, 1.08, 0), pose(1, 1.16, 0.3), pose(0.96, 1.12, 0.48), pose(0, 1, 1)],
              { duration: strikeMs, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)', composite: 'add', fill: 'none' },
            );
            lungeAnimsRef.current.add(hit);
            // Release the held wind-back once the strike has returned home, so the card never snaps mid-strike.
            hit.onfinish = hit.oncancel = () => { lungeAnimsRef.current.delete(hit); windRef?.cancel(); };
          }
        }, Math.max(0, buildup - strikeMs * 0.3));
        schedule(() => setFinale((cur) => (cur && cur.key === dmg.seq ? null : cur)), buildup + strikeMs + 120);
      }
    }

    cacheCharRects();
  }, [s, you, reduced, clearAllFx, enqueueOverlay, measureInRoot, schedule, triggerSmoke, conceal, reveal]);

  // Start flights once the overlay nodes exist, before paint.
  useLayoutEffect(() => {
    for (const fc of flyCards) {
      const node = flyEls.current.get(fc.id);
      if (!node || startedAnims.current.has(node)) continue;
      startedAnims.current.add(node);
      arcFlight(
        node,
        { x: fc.fx0, y: fc.fy0, scale: FLY_START_SCALE, rot: FLY_START_ROT },
        { x: fc.fx1, y: fc.fy1, scale: 1, rot: 0 },
        fc.durationMs,
        18,
      );
    }
    if (!LIVE_CARD_REMOVAL_SMOKE_VFX) {
      for (const kf of koFlies) {
        const node = koEls.current.get(kf.id);
        if (!node || startedAnims.current.has(node)) continue;
        startedAnims.current.add(node);
        arcFlight(
          node,
          { x: kf.x0, y: kf.y0, scale: 1, rot: 0 },
          { x: kf.dx, y: kf.dy, scale: kf.scale, rot: kf.rot },
          kf.durationMs,
          14,
          { holdMs: kf.holdMs, fadeOut: true },
        );
      }
    }
    for (const hf of handFlies) {
      const node = handEls.current.get(hf.id);
      if (!node || startedAnims.current.has(node)) continue;
      startedAnims.current.add(node);
      const pile = hf.pileScale;
      arcFlight(
        node,
        { x: hf.x0, y: hf.y0, scale: hf.kind === 'draw' ? pile : 1, rot: hf.kind === 'draw' ? -8 : 0 },
        { x: hf.x1, y: hf.y1, scale: hf.kind === 'draw' ? 1 : pile, rot: hf.kind === 'discard' ? (hf.owner === you ? -8 : 8) : 0 },
        hf.durationMs,
        hf.kind === 'draw' ? 34 : 14,
        { holdMs: hf.delayMs, fadeOut: hf.kind !== 'draw', hideDuringHold: true },
      );
    }
  }, [flyCards, koFlies, handFlies, you]);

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
          ref={(node) => {
            if (node) flyEls.current.set(fc.id, node);
            else flyEls.current.delete(fc.id);
          }}
          className="dvfx-fly-card"
          style={
            {
              width: fc.w + 'px',
              height: fc.h + 'px',
              transform:
                'translate3d(' + fc.fx0.toFixed(1) + 'px, ' + fc.fy0.toFixed(1) + 'px, 0) scale(' + FLY_START_SCALE + ') rotate(' + FLY_START_ROT + 'deg)',
              '--flip-ms': fc.durationMs + 'ms',
            } as CSSProperties
          }
        >
          {fc.flipToBack ? (
            <div className="dvfx-fly-flip">
              <div className="dvfx-fly-face dvfx-fly-face--front">
                {fc.artId && fc.src ? (
                  <ArtImg artId={fc.artId} src={fc.src} alt="" draggable={false} decoding="sync" />
                ) : (
                  <img src={CARD_BACKS.character} alt="" draggable={false} decoding="sync" />
                )}
              </div>
              <div className="dvfx-fly-face dvfx-fly-face--back">
                <img src={CARD_BACKS.character} alt="" draggable={false} decoding="sync" />
              </div>
            </div>
          ) : (
            <div className="dvfx-card">
              {fc.artId && fc.src ? (
                <ArtImg artId={fc.artId} src={fc.src} alt="" draggable={false} decoding="sync" />
              ) : (
                <img src={CARD_BACKS.character} alt="" draggable={false} decoding="sync" />
              )}
            </div>
          )}
        </div>
      ))}

      {handFlies.map((hf) => (
        <div
          key={'hand-' + hf.id}
          ref={(node) => {
            if (node) handEls.current.set(hf.id, node);
            else handEls.current.delete(hf.id);
          }}
          className={'dvfx-fly-card dvfx-hand-fly dvfx-hand-fly--' + hf.kind}
          style={{ width: hf.w + 'px', height: hf.h + 'px', transform: 'translate3d(' + hf.x0.toFixed(1) + 'px, ' + hf.y0.toFixed(1) + 'px, 0)', '--flip-ms': hf.durationMs + 'ms', '--flip-delay': hf.delayMs + 'ms' } as CSSProperties}
        >
          {hf.kind === 'draw' && hf.owner === you ? (
            <div className="dvfx-fly-flip dvfx-fly-flip--reveal">
              <div className="dvfx-fly-face dvfx-fly-face--front"><img src={hf.back} alt="" draggable={false} decoding="sync" /></div>
              <div className="dvfx-fly-face dvfx-fly-face--back">
                {hf.src ? <ArtImg artId={hf.artId ?? ''} src={hf.src} alt="" draggable={false} decoding="sync" /> : <img src={hf.back} alt="" draggable={false} decoding="sync" />}
              </div>
            </div>
          ) : hf.kind === 'discard' && hf.src ? (
            <div className="dvfx-card"><ArtImg artId={hf.artId ?? ''} src={hf.src} alt="" draggable={false} decoding="sync" /></div>
          ) : (
            <div className="dvfx-card"><img src={hf.back} alt="" draggable={false} decoding="sync" /></div>
          )}
        </div>
      ))}

      {koFlies.map((kf) => (
        <div
          key={'ko-' + kf.id}
          ref={(node) => {
            if (node) koEls.current.set(kf.id, node);
            else koEls.current.delete(kf.id);
          }}
          className={"dvfx-ko-fly" + (LIVE_CARD_REMOVAL_SMOKE_VFX ? " dvfx-ko-fly--morph" : "")}
          style={
            {
              width: kf.w + 'px',
              height: kf.h + 'px',
              transform: 'translate3d(' + kf.x0.toFixed(1) + 'px, ' + kf.y0.toFixed(1) + 'px, 0)',
              '--ko-hold': kf.holdMs + 'ms',
              '--mx': kf.x0.toFixed(1) + 'px',
              '--my': kf.y0.toFixed(1) + 'px',
            } as CSSProperties
          }
        >
          <div className="dvfx-card">
            <ArtImg artId={kf.artId} src={kf.src} alt="" draggable={false} decoding="sync" />
          </div>
          <i className="dvfx-ko-flash" />
        </div>
      ))}

      {LIVE_CARD_REMOVAL_SMOKE_VFX && koFlies.map((kf) => {
        const sw = Math.max(kf.w, kf.h) * 1.55;
        const sh = sw * (207 / 220);
        const cx = kf.x0 + kf.w * 0.5;
        const cy = kf.y0 + kf.h * 0.5;
        return (
          <i
            key={'poof-' + kf.id}
            className="dvfx-remove-smoke"
            style={{
              width: sw + 'px',
              height: sh + 'px',
              left: (cx - sw * 0.5) + 'px',
              top: (kf.y0 + kf.h - sh * (202 / 207)) + 'px',
              animationDelay: kf.holdMs + 'ms',
              backgroundImage: 'url(' + import.meta.env.BASE_URL + 'vfx/card-remove-smoke.webp)',
            }}
          />
        );
      })}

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
              <ArtImg artId={art.artId} src={art.src} alt="" draggable={false} decoding="sync" />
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

      {finale && (() => {
        const dx = finale.tx - finale.ax;
        const dy = finale.ty - finale.ay;
        const vars = {
          '--fb-ms': finale.buildup + 'ms',
          '--fb': finale.color ? 'var(--' + finale.color + ', #e86a0c)' : '#e86a0c',
          '--ax': finale.ax + 'px',
          '--ay': finale.ay + 'px',
          '--tx': finale.tx + 'px',
          '--ty': finale.ty + 'px',
          '--bx': finale.ax + dx * 0.18 + 'px',
          '--by': finale.ay + dy * 0.18 + 'px',
          '--blen': Math.hypot(dx, dy) * 0.82 + 'px',
          '--bang': (Math.atan2(dy, dx) * 180) / Math.PI + 'deg',
        } as CSSProperties;
        return (
          <div key={'fb-' + finale.key} className={'dvfx-final' + (finale.strike ? ' dvfx-final--strike' : '')} style={vars}>
            <span className="dvfx-final-vignette" />
            {!finale.clip && <span className="dvfx-final-impact" />}
          </div>
        );
      })()}

      {activeOverlay?.kind === 'turn_banner' && (
        <div key={'tb-' + activeOverlay.key} className="dvfx-overlay-center">
          <div
            className={'dvfx-turn-banner' + (!activeOverlay.mine ? ' dvfx-turn-banner--opp' : '')}
            data-leader-color={leaderColors?.[activeOverlay.mine ? you : you === 'p1' ? 'p2' : 'p1'] ?? undefined}
            style={
              {
                ...(leaderColors?.[activeOverlay.mine ? you : you === 'p1' ? 'p2' : 'p1']
                  ? { '--tb': 'var(--' + leaderColors[activeOverlay.mine ? you : you === 'p1' ? 'p2' : 'p1'] + ', #e86a0c)' }
                  : null),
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
                    <ArtImg artId={art.artId} src={art.src} alt="" draggable={false} decoding="sync" />
                  </div>
                  <div className="dvfx-reveal-face dvfx-reveal-face--back">
                    <img src={CARD_BACKS.character} alt="" draggable={false} decoding="sync" />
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
          data-leader-color={leaderColors?.[activeOverlay.loser] ?? undefined}
          style={leaderColors?.[activeOverlay.loser] ? ({ '--db': 'var(--' + leaderColors[activeOverlay.loser] + ')' } as CSSProperties) : undefined}
        >
          <span className="dvfx-defeat-stamp">DEFEAT</span>
        </div>
      )}
    </div>
  );
}
