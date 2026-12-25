// Animation Studio — Top-Level Admin Portal VFX Stage.
// Implements all 11 board-native whole-card VFX effects (ZERO cropped cards, strict 5:7 intact).
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { ArtImg } from './ProtectedArtCanvas';
import { CARDS, getCard, getCardForRuleset, JUMP_FESTA_27_SCAN_IDS, type CardData } from '../../../data/cards';
import { artOf, CARD_BACKS, CARD_SKIN_OPTIONS, summonArt, UNRELEASED_CARDS, useCustomCards } from '../lib/art';
import {
  BOARD_VFX_BY_ID,
  BOARD_VFX_SPECS,
  clearFxCanvas,
  runExWindCanvas,
  runKoShatterCanvas,
  runSmokePuffCanvas,
  type BoardVfxId,
  type StageRect,
} from '../vfx/boardVfx';
import { DefeatBurnController } from '../vfx/defeatBurnGl';
import '../styles/animation-studio.css';

interface CardEntry {
  artId: string;
  label: string;
  tag: string;
  color: string;
  role: 'LEADER' | 'EX' | 'JUTSU' | null;
  card?: CardData;
}

const DOT_COLORS: Record<string, string> = {
  red: '#ef4444',
  blue: '#3b82f6',
  green: '#22c55e',
  yellow: '#eab308',
  purple: '#a855f7',
};
const dotColor = (c: string) => DOT_COLORS[c] ?? '#94a3b8';

function roleOf(card: CardData | undefined): CardEntry['role'] {
  if (!card) return null;
  if (card.type === 'leader') return 'LEADER';
  if (card.type === 'ex_character') return 'EX';
  return card.support ? 'JUTSU' : null;
}

function buildEntries(custom: ReturnType<typeof useCustomCards>): CardEntry[] {
  const out = new Map<string, CardEntry>();
  const add = (artId: string, card: CardData | undefined, label: string, tag: string) => {
    if (card && !out.has(artId)) {
      out.set(artId, { artId, label, tag, color: card.color ?? 'none', role: roleOf(card), card });
    }
  };
  for (const c of UNRELEASED_CARDS) add(c.id, c, c.name.en || c.id, 'Unreleased');
  for (const c of CARDS) add(c.id, c, c.name.en || c.id, '');
  for (const [base, alts] of Object.entries(CARD_SKIN_OPTIONS)) {
    for (const v of alts) {
      const card = getCard(v) ?? getCard(base);
      add(v, card, card?.name.en || base, 'Alt Art');
    }
  }
  for (const id of JUMP_FESTA_27_SCAN_IDS) {
    const card = getCardForRuleset(id, 'jumpfesta27');
    add(id + '-JF27', card, card?.name.en || id, "Jump Festa '27");
  }
  for (const cc of custom) {
    if (!out.has(cc.id)) {
      out.set(cc.id, {
        artId: cc.id,
        label: cc.name,
        tag: cc.cardType === 'summon' ? 'Custom Summon' : 'Custom Chakra',
        color: 'none',
        role: null,
      });
    }
  }
  return [...out.values()];
}

const cardSrc = (artId: string) => artOf(artId) ?? summonArt(artId) ?? CARD_BACKS.character;

function getEffectCopy(entry: CardEntry): { tag: string; title: string; text: string } {
  const c = entry.card;
  if (c?.support?.text?.en) {
    return {
      tag: 'JUTSU / SUPPORT',
      title: c.support.name.en || entry.label,
      text: c.support.text.en,
    };
  }
  const skill = c?.skills?.find((s) => s.text.en);
  if (skill?.text.en) {
    return {
      tag: skill.labels[0]?.toUpperCase() || (c?.type === 'leader' ? 'LEADER EFFECT' : 'ON SUMMON'),
      title: entry.label,
      text: skill.text.en,
    };
  }
  return {
    tag: 'ON SUMMON',
    title: entry.label,
    text: 'Choose 1 opponent Character in the Battle Area and deal 3 damage.',
  };
}

interface ArrowGeom {
  id: string;
  d: string;
  tx: number;
  ty: number;
  delayMs: number;
}

interface FlySpec {
  artId: string;
  flipToBack: boolean;
  w: number;
  fx0: number;
  fy0: number;
  fx1: number;
  fy1: number;
  durationMs: number;
}

const DEFAULT_OPP_BATTLE: [string | null, string | null, string | null] = ['N-013', 'N-015', null];
const DEFAULT_MINE_BATTLE: [string | null, string | null, string | null] = ['N-004', 'N-009', null];
const HAND_CARDS = ['N-006', 'N-007', 'N-008'] as const;

export function AnimationStudio() {
  const customCards = useCustomCards();
  const entries = useMemo(() => buildEntries(customCards), [customCards]);
  const [selId, setSelId] = useState('N-004');
  const sel = entries.find((e) => e.artId === selId) ?? entries[0];

  const [mine, setMine] = useState(true);
  const [reducedPref, setReducedPref] = useState(false);
  const [sysReduced, setSysReduced] = useState(
    () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const reduced = reducedPref || sysReduced;

  const [pickerOpen, setPickerOpen] = useState(false);
  const [query, setQuery] = useState('');

  // Live Mini-Board State
  const [activeId, setActiveId] = useState<BoardVfxId | null>(null);
  const [runSeq, setRunSeq] = useState(0);
  const [oppLife, setOppLife] = useState(20);
  const [mineLife, setMineLife] = useState(20);
  const [lifeHitSide, setLifeHitSide] = useState<'opp' | 'mine' | null>(null);
  const [oppBattle, setOppBattle] = useState<[string | null, string | null, string | null]>(DEFAULT_OPP_BATTLE);
  const [mineBattle, setMineBattle] = useState<[string | null, string | null, string | null]>(DEFAULT_MINE_BATTLE);
  const [oppSupCount, setOppSupCount] = useState(1);
  const [mineSupCount, setMineSupCount] = useState(1);

  // Transient VFX overlay states
  const [flyCard, setFlyCard] = useState<FlySpec | null>(null);
  const [summonStamp, setSummonStamp] = useState<{ side: 'mine' | 'opp'; idx: number; label: string } | null>(null);
  const [lunge, setLunge] = useState<{ side: 'mine' | 'opp'; idx: number; lx: number; ly: number; line: { x1: number; y1: number; x2: number; y2: number } } | null>(null);
  const [showEffectStage, setShowEffectStage] = useState(false);
  const [arrows, setArrows] = useState<ArrowGeom[]>([]);
  const [hitTargets, setHitTargets] = useState<Set<string>>(new Set());
  const [koHidden, setKoHidden] = useState<{ side: 'mine' | 'opp'; idx: number } | null>(null);
  const [stageDim, setStageDim] = useState(false);
  const [defeatHalf, setDefeatHalf] = useState<'top' | 'bottom' | null>(null);

  // Refs for real coordinate measurement & strict cleanup
  const stageRef = useRef<HTMLDivElement | null>(null);
  const fxCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const burnCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const burnCtrlRef = useRef<DefeatBurnController | null>(null);
  const slotRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const handMidRef = useRef<HTMLDivElement | null>(null);

  const timersRef = useRef<Set<number>>(new Set());
  const cancelFxRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setSysReduced(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  // Initialize single reusable WebGL DefeatBurnController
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
  }, []);

  const stopAll = useCallback(() => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current.clear();
    cancelFxRef.current?.();
    cancelFxRef.current = null;
    clearFxCanvas(fxCanvasRef.current);
    burnCtrlRef.current?.stop();

    setActiveId(null);
    setFlyCard(null);
    setSummonStamp(null);
    setLunge(null);
    setShowEffectStage(false);
    setArrows([]);
    setHitTargets(new Set());
    setKoHidden(null);
    setStageDim(false);
    setDefeatHalf(null);
    setLifeHitSide(null);
    setOppLife(20);
    setMineLife(20);
    setOppBattle(DEFAULT_OPP_BATTLE);
    setMineBattle(DEFAULT_MINE_BATTLE);
    setOppSupCount(1);
    setMineSupCount(1);
  }, []);

  useEffect(() => () => stopAll(), [stopAll]);

  const measureInStage = useCallback((el: HTMLElement | null): StageRect | null => {
    const stage = stageRef.current;
    if (!stage || !el) return null;
    const sr = stage.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    return { x: er.left - sr.left, y: er.top - sr.top, w: er.width, h: er.height };
  }, []);

  const trigger = useCallback((id: BoardVfxId) => {
    stopAll();
    const spec = BOARD_VFX_BY_ID[id];
    const dur = reduced ? spec.reducedMs : spec.durationMs;
    const side: 'mine' | 'opp' = mine ? 'mine' : 'opp';
    const foe: 'mine' | 'opp' = mine ? 'opp' : 'mine';

    setActiveId(id);
    setRunSeq((n) => n + 1);

    const finishAfter = (ms: number, extraReset?: () => void) => {
      schedule(() => {
        extraReset?.();
        setActiveId(null);
        setStageDim(false);
      }, ms);
    };

    if (id === 'turn_banner' || id === 'kunai_coin' || id === 'deck_reveal') {
      if (id === 'deck_reveal' || id === 'kunai_coin') setStageDim(true);
      finishAfter(dur);
      return;
    }

    if (id === 'set_support') {
      const origin = measureInStage(handMidRef.current);
      const targetKey = side === 'mine' ? 'mine-sup-1' : 'opp-sup-1';
      const target = measureInStage(slotRefs.current[targetKey]);
      if (origin && target && !reduced) {
        const startX = side === 'mine' ? origin.x : target.x - 40;
        const startY = side === 'mine' ? origin.y : -14;
        setFlyCard({
          artId: sel.artId,
          flipToBack: true,
          w: target.w,
          fx0: startX,
          fy0: startY,
          fx1: target.x,
          fy1: target.y,
          durationMs: 220,
        });
        schedule(() => {
          setFlyCard(null);
          if (side === 'mine') setMineSupCount(2);
          else setOppSupCount(2);
        }, 420);
      } else {
        if (side === 'mine') setMineSupCount(2);
        else setOppSupCount(2);
      }
      finishAfter(dur + 260, () => {
        setMineSupCount(1);
        setOppSupCount(1);
      });
      return;
    }

    if (id === 'summon') {
      const origin = measureInStage(handMidRef.current);
      const targetKey = side === 'mine' ? 'mine-battle-2' : 'opp-battle-2';
      const target = measureInStage(slotRefs.current[targetKey]);
      const power = sel.card?.stats.power ?? 6;
      const health = sel.card?.stats.health ?? 5;
      const stampText = `${power}P / ${health}H`;

      const landCard = () => {
        setFlyCard(null);
        if (side === 'mine') setMineBattle(['N-004', 'N-009', sel.artId]);
        else setOppBattle(['N-013', 'N-015', sel.artId]);
        setSummonStamp({ side, idx: 2, label: stampText });
        if (target && fxCanvasRef.current && !reduced) {
          cancelFxRef.current = runSmokePuffCanvas(
            fxCanvasRef.current,
            target.x + target.w * 0.5,
            target.y + target.h * 0.5,
            Math.max(target.w, target.h) * 0.82,
            'summon',
            380,
          );
        }
      };

      if (origin && target && !reduced) {
        const startX = side === 'mine' ? origin.x : target.x;
        const startY = side === 'mine' ? origin.y : -24;
        setFlyCard({
          artId: sel.artId,
          flipToBack: false,
          w: target.w,
          fx0: startX,
          fy0: startY,
          fx1: target.x,
          fy1: target.y,
          durationMs: 200,
        });
        schedule(landCard, 200);
      } else {
        landCard();
      }

      finishAfter(dur + 480, () => {
        setSummonStamp(null);
        setMineBattle(DEFAULT_MINE_BATTLE);
        setOppBattle(DEFAULT_OPP_BATTLE);
      });
      return;
    }

    if (id === 'attack_lunge') {
      const atkKey = side === 'mine' ? 'mine-battle-0' : 'opp-battle-0';
      const leaderKey = foe === 'opp' ? 'opp-leader' : 'mine-leader';
      const atkRect = measureInStage(slotRefs.current[atkKey]);
      const tgtRect = measureInStage(slotRefs.current[leaderKey]);
      if (atkRect && tgtRect) {
        const ax = atkRect.x + atkRect.w * 0.5;
        const ay = atkRect.y + atkRect.h * 0.5;
        const tx = tgtRect.x + tgtRect.w * 0.5;
        const ty = tgtRect.y + tgtRect.h * 0.5;
        const lx = (tx - ax) * 0.72;
        const ly = (ty - ay) * 0.72;

        setLunge({ side, idx: 0, lx, ly, line: { x1: ax, y1: ay, x2: tx, y2: ty } });

        const impactAt = reduced ? 100 : 380;
        schedule(() => {
          setLifeHitSide(foe);
          if (foe === 'opp') setOppLife(17);
          else setMineLife(17);
          if (fxCanvasRef.current && !reduced) {
            cancelFxRef.current = runSmokePuffCanvas(
              fxCanvasRef.current,
              tx,
              ty,
              Math.max(tgtRect.w, tgtRect.h) * 0.72,
              'impact',
              320,
            );
          }
        }, impactAt);
      }
      finishAfter(dur + 240, () => {
        setLunge(null);
        setLifeHitSide(null);
        setOppLife(20);
        setMineLife(20);
      });
      return;
    }

    if (id === 'effect_stage') {
      setShowEffectStage(true);
      finishAfter(dur, () => setShowEffectStage(false));
      return;
    }

    if (id === 'jutsu_arrows') {
      setShowEffectStage(true);
      const stageRect = stageRef.current?.getBoundingClientRect();
      const targetKeys = foe === 'opp'
        ? ['opp-battle-0', 'opp-battle-1', 'opp-leader']
        : ['mine-battle-0', 'mine-battle-1', 'mine-leader'];

      if (stageRect) {
        const originX = stageRect.width * 0.22;
        const originY = stageRect.height - 46;
        const built: ArrowGeom[] = [];
        targetKeys.forEach((key, idx) => {
          const r = measureInStage(slotRefs.current[key]);
          if (!r) return;
          const tx = r.x + r.w * 0.5;
          const ty = r.y + r.h * 0.5;
          const cx = (originX + tx) * 0.5 + (idx - 1) * 26;
          const cy = (originY + ty) * 0.5 - 18;
          built.push({
            id: key,
            d: `M ${originX.toFixed(1)} ${originY.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${tx.toFixed(1)} ${ty.toFixed(1)}`,
            tx,
            ty,
            delayMs: reduced ? 0 : 160 + idx * 120,
          });
        });

        schedule(() => setArrows(built), reduced ? 40 : 160);
        built.forEach((a) => {
          schedule(() => {
            setHitTargets((prev) => new Set(prev).add(a.id));
          }, a.delayMs + (reduced ? 60 : 230));
        });
      }

      finishAfter(dur, () => {
        setShowEffectStage(false);
        setArrows([]);
        setHitTargets(new Set());
      });
      return;
    }

    if (id === 'ko_shatter') {
      const tgtKey = foe === 'opp' ? 'opp-battle-1' : 'mine-battle-1';
      const slotEl = slotRefs.current[tgtKey];
      const tgtRect = measureInStage(slotEl);
      if (tgtRect && fxCanvasRef.current && !reduced) {
        const imgEl = slotEl?.querySelector('img') ?? null;
        cancelFxRef.current = runKoShatterCanvas(
          fxCanvasRef.current,
          tgtRect,
          imgEl,
          foe === 'opp' ? 'right' : 'left',
          dur,
          () => setKoHidden({ side: foe, idx: 1 }),
          () => {
            schedule(() => setKoHidden(null), 260);
          },
        );
      } else {
        setKoHidden({ side: foe, idx: 1 });
        schedule(() => setKoHidden(null), dur);
      }
      finishAfter(dur + 300, () => setKoHidden(null));
      return;
    }

    if (id === 'ex_invocation') {
      setStageDim(true);
      if (fxCanvasRef.current && !reduced) {
        cancelFxRef.current = runExWindCanvas(
          fxCanvasRef.current,
          mine ? '#e86a0c' : '#38bdf8',
          dur,
        );
      }
      finishAfter(dur);
      return;
    }

    if (id === 'defeat_burn') {
      const half: 'top' | 'bottom' = mine ? 'top' : 'bottom';
      setStageDim(true);
      setDefeatHalf(half);
      if (!reduced) {
        burnCtrlRef.current?.start(half, dur);
      }
      finishAfter(dur, () => {
        burnCtrlRef.current?.stop();
        setDefeatHalf(null);
      });
    }
  }, [mine, reduced, sel, measureInStage, schedule, stopAll]);

  const filteredEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((e) => e.label.toLowerCase().includes(q) || e.artId.toLowerCase().includes(q));
  }, [entries, query]);

  const effectCopy = useMemo(() => getEffectCopy(sel), [sel]);
  const activeSpec = activeId ? BOARD_VFX_BY_ID[activeId] : null;
  const boardGroup = BOARD_VFX_SPECS.filter((s) => s.group === 'board');
  const combatGroup = BOARD_VFX_SPECS.filter((s) => s.group === 'combat');
  const climaxGroup = BOARD_VFX_SPECS.filter((s) => s.group === 'climax');

  const renderBattleCard = (side: 'mine' | 'opp', idx: number, artId: string | null) => {
    const key = `${side}-battle-${idx}`;
    const isHidden = koHidden?.side === side && koHidden.idx === idx;
    const isLunging = lunge?.side === side && lunge.idx === idx;
    const isHit = hitTargets.has(key);
    const stamp = summonStamp?.side === side && summonStamp.idx === idx ? summonStamp.label : null;

    const lungeStyle: CSSProperties | undefined = isLunging
      ? ({
          '--lx': `${lunge.lx.toFixed(1)}px`,
          '--ly': `${lunge.ly.toFixed(1)}px`,
          '--lunge-ms': `${reduced ? 380 : 950}ms`,
        } as CSSProperties)
      : undefined;

    return (
      <div
        key={key}
        ref={(el) => { slotRefs.current[key] = el; }}
        className="as-slot"
      >
        {artId && (
          <div
            className={
              'as-card' +
              (isHidden ? ' as-card--hidden' : '') +
              (isLunging ? ' as-card--lunging' + (side === 'opp' ? ' as-card--lunging-opp' : '') : '') +
              (isHit ? ' as-card--target-hit' : '')
            }
            style={lungeStyle}
          >
            <ArtImg artId={artId} src={cardSrc(artId)} alt={artId} draggable={false} />
          </div>
        )}
        {stamp && <span className="as-stat-stamp">{stamp}</span>}
      </div>
    );
  };

  return (
    <div className={'as-root' + (reduced ? ' as-root--reduced' : '')}>
      {/* Left / Top: Interactive Mini-Board Stage */}
      <div className="as-stage-wrap">
        <div ref={stageRef} className={'as-stage' + (stageDim ? ' as-stage--dim' : '')}>
          {/* Opponent Row (Top) */}
          <div className="as-row">
            <div className="as-leader-col">
              <div
                ref={(el) => { slotRefs.current['opp-leader'] = el; }}
                className="as-leader-slot"
              >
                <div className={'as-card' + (hitTargets.has('opp-leader') ? ' as-card--target-hit' : '')}>
                  <ArtImg artId="N-012" src={cardSrc('N-012')} alt="Opponent Leader" draggable={false} />
                </div>
              </div>
              <div className={'as-life-pill' + (lifeHitSide === 'opp' ? ' as-life-pill--hit' : '')}>
                <span>{oppLife}</span>
                <span className="as-life-heart" aria-hidden="true">❤</span>
                {lifeHitSide === 'opp' && <span className="as-dmg-pop">-3</span>}
              </div>
            </div>

            <div className="as-battle">
              {oppBattle.map((artId, idx) => renderBattleCard('opp', idx, artId))}
            </div>

            <div className="as-supports">
              {[0, 1].map((idx) => (
                <div
                  key={'opp-sup-' + idx}
                  ref={(el) => { slotRefs.current[`opp-sup-${idx}`] = el; }}
                  className="as-sup-slot"
                >
                  {idx < oppSupCount && (
                    <div className="as-card">
                      <img src={CARD_BACKS.character} alt="Set Support" draggable={false} />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Center Telemetry Line (22px) */}
          <div className={'as-telemetry' + (activeId === 'turn_banner' ? ' as-telemetry--dim' : '')}>
            <span className={'as-telemetry-chip' + (activeSpec ? ' as-telemetry-chip--active' : '')}>
              {activeSpec
                ? `${activeSpec.telemetry} · ${reduced ? activeSpec.reducedMs : activeSpec.durationMs}ms`
                : 'STAGE READY'}
            </span>
          </div>

          {/* Player Row (Bottom) */}
          <div className="as-row">
            <div className="as-leader-col">
              <div
                ref={(el) => { slotRefs.current['mine-leader'] = el; }}
                className="as-leader-slot as-leader-slot--mine"
              >
                <div className={'as-card' + (hitTargets.has('mine-leader') ? ' as-card--target-hit' : '')}>
                  <ArtImg artId="N-001" src={cardSrc('N-001')} alt="Player Leader" draggable={false} />
                </div>
              </div>
              <div className={'as-life-pill as-life-pill--mine' + (lifeHitSide === 'mine' ? ' as-life-pill--hit' : '')}>
                <span>{mineLife}</span>
                <span className="as-life-heart" aria-hidden="true">❤</span>
                {lifeHitSide === 'mine' && <span className="as-dmg-pop">-3</span>}
              </div>
            </div>

            <div className="as-battle">
              {mineBattle.map((artId, idx) => renderBattleCard('mine', idx, artId))}
            </div>

            <div className="as-supports">
              {[0, 1].map((idx) => (
                <div
                  key={'mine-sup-' + idx}
                  ref={(el) => { slotRefs.current[`mine-sup-${idx}`] = el; }}
                  className="as-sup-slot"
                >
                  {idx < mineSupCount && (
                    <div className="as-card">
                      <img src={CARD_BACKS.character} alt="Set Support" draggable={false} />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Compact 3-card Fanned Hand peeking at bottom */}
          <div className="as-hand" aria-hidden="true">
            {HAND_CARDS.map((id, i) => (
              <div key={id} ref={i === 1 ? handMidRef : undefined} className="as-hand-card">
                <ArtImg artId={id} src={cardSrc(id)} alt="" draggable={false} />
              </div>
            ))}
          </div>

          {/* z: 20 SVG Targeting Arrow & Attack Line Overlay */}
          <svg className="as-svg-layer" aria-hidden="true">
            <defs>
              <marker id="as-arrowhead-ember" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto">
                <path d="M1,1 L7,4 L1,7 Z" fill="#ffb86c" />
              </marker>
              <marker id="as-arrowhead-cyan" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto">
                <path d="M1,1 L7,4 L1,7 Z" fill="#67e8f9" />
              </marker>
            </defs>

            {lunge && (
              <line
                x1={lunge.line.x1}
                y1={lunge.line.y1}
                x2={lunge.line.x2}
                y2={lunge.line.y2}
                stroke={mine ? 'rgba(245, 158, 11, 0.72)' : 'rgba(56, 189, 248, 0.72)'}
                strokeWidth="2"
                strokeDasharray="6 5"
              />
            )}

            {arrows.map((a) => {
              const stroke = mine ? '#38bdf8' : '#f97316';
              const marker = mine ? 'url(#as-arrowhead-cyan)' : 'url(#as-arrowhead-ember)';
              return (
                <g key={a.id + '-' + runSeq}>
                  <path
                    d={a.d}
                    className="as-arrow-glow"
                    stroke={stroke}
                    strokeWidth="7"
                    style={{ animationDelay: `${a.delayMs}ms` }}
                  />
                  <path
                    d={a.d}
                    className="as-arrow-path"
                    stroke={stroke}
                    strokeWidth="2.8"
                    markerEnd={marker}
                    style={{ animationDelay: `${a.delayMs}ms` }}
                  />
                  {hitTargets.has(a.id) && (
                    <circle
                      cx={a.tx}
                      cy={a.ty}
                      r="20"
                      className="as-target-ring"
                      stroke={stroke}
                    />
                  )}
                </g>
              );
            })}
          </svg>

          {/* z: 24 Flying Card (Summon / Set Support) */}
          {flyCard && (
            <div
              key={'fly-' + runSeq}
              className="as-fly-card"
              style={{
                width: `${flyCard.w}px`,
                '--fx0': `${flyCard.fx0}px`,
                '--fy0': `${flyCard.fy0}px`,
                '--fx1': `${flyCard.fx1}px`,
                '--fy1': `${flyCard.fy1}px`,
                '--fly-ms': `${flyCard.durationMs}ms`,
              } as CSSProperties}
            >
              {flyCard.flipToBack ? (
                <div className="as-fly-flip">
                  <div className="as-fly-face">
                    <ArtImg artId={flyCard.artId} src={cardSrc(flyCard.artId)} alt="" draggable={false} />
                  </div>
                  <div className="as-fly-face as-fly-face--back">
                    <img src={CARD_BACKS.character} alt="" draggable={false} />
                  </div>
                </div>
              ) : (
                <div className="as-card">
                  <ArtImg artId={flyCard.artId} src={cardSrc(flyCard.artId)} alt="" draggable={false} />
                </div>
              )}
            </div>
          )}

          {/* z: 25 Canvas 2D Procedural Layer (Smoke, KO Shatter, EX Wind) */}
          <canvas ref={fxCanvasRef} className="as-fx-canvas" aria-hidden="true" />

          {/* z: 30 Bottom Full-Card Effect Stage */}
          {showEffectStage && (
            <div
              key={'eff-' + runSeq}
              className={'as-effect-stage' + (!mine ? ' as-effect-stage--opp' : '')}
            >
              <div className="as-effect-card">
                <ArtImg artId={sel.artId} src={cardSrc(sel.artId)} alt={sel.label} draggable={false} />
              </div>
              <div className="as-effect-copy">
                <span className="as-effect-tag">{effectCopy.tag}</span>
                <b className="as-effect-name">{effectCopy.title}</b>
                <p className="as-effect-text">{effectCopy.text}</p>
              </div>
            </div>
          )}

          {/* z: 38 WebGL Defeat Burn Shader Canvas */}
          <canvas ref={burnCanvasRef} className="as-burn-canvas" aria-hidden="true" />

          {/* z: 40 Center Overlays */}
          {activeId === 'turn_banner' && (
            <div key={'tb-' + runSeq} className="as-overlay-40">
              <div
                className={'as-turn-banner' + (!mine ? ' as-turn-banner--opp' : '')}
                style={{ '--tb-ms': `${reduced ? 420 : 900}ms` } as CSSProperties}
              >
                <span className="as-turn-label">{mine ? 'YOUR TURN' : "OPPONENT'S TURN"}</span>
              </div>
            </div>
          )}

          {activeId === 'kunai_coin' && (
            <div key={'coin-' + runSeq} className="as-overlay-40">
              <div className="as-coin-wrap">
                <div className={'as-coin-disc' + (!mine ? ' as-coin-disc--opp' : '')}>
                  <svg viewBox="0 0 64 64" width="50" height="50" fill="none" aria-hidden="true">
                    <path d="M49 15 L37 37 L27 27 Z" fill="#fffbeb" stroke="#7c2d12" strokeWidth="2.2" strokeLinejoin="round" />
                    <path d="M32 32 L21 43" stroke="#fffbeb" strokeWidth="4" strokeLinecap="round" />
                    <circle cx="16.5" cy="47.5" r="5" stroke="#fffbeb" strokeWidth="3" />
                  </svg>
                </div>
                <span className="as-coin-badge">{mine ? 'GOING FIRST' : 'GOING SECOND'}</span>
              </div>
            </div>
          )}

          {activeId === 'deck_reveal' && (
            <div key={'rev-' + runSeq} className="as-overlay-40">
              <div className="as-reveal-wrap">
                <span className="as-reveal-pill">REVEALED TO BOTH PLAYERS</span>
                <div className="as-reveal-card">
                  <div className="as-reveal-face">
                    <ArtImg artId={sel.artId} src={cardSrc(sel.artId)} alt={sel.label} draggable={false} />
                  </div>
                  <div className="as-reveal-face as-reveal-face--back">
                    <img src={CARD_BACKS.character} alt="" draggable={false} />
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeId === 'ex_invocation' && (
            <div key={'ex-' + runSeq} className="as-overlay-40">
              <div className="as-ex-wrap">
                <div className="as-ex-card">
                  <ArtImg artId={sel.artId} src={cardSrc(sel.artId)} alt={sel.label} draggable={false} />
                  {!reduced && <div className="as-ex-sheen" />}
                </div>
                <span className="as-ex-tag">EX INVOCATION</span>
              </div>
            </div>
          )}

          {defeatHalf && (
            <div
              key={'def-' + runSeq}
              className={'as-defeat-stamp-wrap as-defeat-stamp-wrap--' + defeatHalf}
            >
              <span className="as-defeat-stamp">DEFEAT</span>
            </div>
          )}
        </div>
      </div>

      {/* Right / Bottom: Liquid Glass Control Sheet */}
      <aside className="as-controls" aria-label="Animation Studio Controls">
        {/* 1. Card Selector Pill (48px) */}
        <button type="button" className="as-card-pill" onClick={() => setPickerOpen(true)}>
          <span className="as-pill-thumb">
            <ArtImg artId={sel.artId} src={cardSrc(sel.artId)} alt="" draggable={false} />
          </span>
          <span className="as-pill-meta">
            <span className="as-dot" style={{ background: dotColor(sel.color) }} />
            <span className="as-pill-name">{sel.label}</span>
            {sel.role && <span className={'as-role as-role--' + sel.role.toLowerCase()}>{sel.role}</span>}
          </span>
          <span className="as-pill-caret" aria-hidden="true">⌄</span>
        </button>

        {/* 2. Playback Row */}
        <div className="as-play-row">
          <div className="as-side-seg" role="group" aria-label="Acting side">
            <button type="button" className={mine ? 'on' : ''} aria-pressed={mine} onClick={() => setMine(true)}>
              Your Side
            </button>
            <button type="button" className={!mine ? 'on' : ''} aria-pressed={!mine} onClick={() => setMine(false)}>
              Opponent
            </button>
          </div>
          <button
            type="button"
            className={'as-rm-pill' + (reduced ? ' on' : '')}
            aria-pressed={reduced}
            onClick={() => setReducedPref((v) => !v)}
          >
            Reduced Motion
          </button>
        </div>

        {/* 3. Grouped Trigger Deck */}
        <div>
          <div className="as-group-hd">Board &amp; Turn</div>
          <div className="as-grid-2">
            {boardGroup.map((s) => (
              <button
                key={s.id}
                type="button"
                className={'as-btn' + (activeId === s.id ? ' as-btn--active' : '')}
                onClick={() => trigger(s.id)}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="as-group-hd">Combat</div>
          <div className="as-grid-2">
            {combatGroup.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                className={
                  'as-btn as-btn--combat' +
                  (idx === combatGroup.length - 1 ? ' as-btn--span2' : '') +
                  (activeId === s.id ? ' as-btn--active' : '')
                }
                onClick={() => trigger(s.id)}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="as-group-hd">Climax / Finishers</div>
          <div className="as-grid-2">
            {climaxGroup.map((s) => (
              <button
                key={s.id}
                type="button"
                className={'as-btn as-btn--climax' + (activeId === s.id ? ' as-btn--active' : '')}
                onClick={() => trigger(s.id)}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
      </aside>

      {/* Centered Liquid Glass Card Picker Modal */}
      {pickerOpen && createPortal(
        <div className="as-modal-back" onClick={() => setPickerOpen(false)}>
          <div className="as-modal" role="dialog" aria-label="Select Card" onClick={(e) => e.stopPropagation()}>
            <div className="as-modal-head">
              <input
                type="search"
                className="as-search"
                placeholder="Search cards by name or ID…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                autoFocus
              />
              <button type="button" className="as-modal-x" aria-label="Close" onClick={() => setPickerOpen(false)}>✕</button>
            </div>
            <div className="as-list">
              {filteredEntries.map((e) => (
                <button
                  key={e.artId}
                  type="button"
                  className={'as-list-row' + (e.artId === sel.artId ? ' on' : '')}
                  onClick={() => {
                    setSelId(e.artId);
                    setPickerOpen(false);
                  }}
                >
                  <span className="as-pill-thumb">
                    <ArtImg artId={e.artId} src={cardSrc(e.artId)} alt="" draggable={false} />
                  </span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span className="as-dot" style={{ background: dotColor(e.color) }} />
                      <span className="as-pill-name">{e.label}</span>
                      {e.role && <span className={'as-role as-role--' + e.role.toLowerCase()}>{e.role}</span>}
                    </div>
                    <div className="as-list-sub">{e.artId}{e.tag ? ` · ${e.tag}` : ''}</div>
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
