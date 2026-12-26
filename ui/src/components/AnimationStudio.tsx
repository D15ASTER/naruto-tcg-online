// Animation Studio — Top-Level Admin Portal VFX Stage.
// Implements all 8 board-native whole-card VFX effects (ZERO cropped cards, strict 5:7 intact).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { ArtImg } from './ProtectedArtCanvas';
import { NarutoHoloCard } from './NarutoHoloCard';
import { CARDS, getCard, getCardForRuleset, JUMP_FESTA_27_SCAN_IDS, type CardData } from '../../../data/cards';
import { artOf, CARD_BACKS, CARD_SKIN_OPTIONS, summonArt, UNRELEASED_CARDS, useCustomCards } from '../lib/art';
import {
  BOARD_VFX_BY_ID,
  BOARD_VFX_SPECS,
  arcFlight,
  clearFxCanvas,
  runSmokePuffCanvas,
  type BoardVfxId,
  type StageRect,
} from '../vfx/boardVfx';
import { DefeatBurnController } from '../vfx/defeatBurnGl';
import {
  duckBgm, getBgmTrack, isItachiCard, isShisuiCard, playAttack, playCardDestroyed, playCardEffect, playDefeat, playDefeatBurn,
  playHit, playLeaderAttackClip, playItachiAbility, playLeaderEffect, playSetSupport, playShisuiEffect, playSummon, playTurn, playVictory,
  setBgmTrack, setStudioBypassCooldown, stopAllStudioAudio, stopDefeatBurn, type BgmTrack,
} from '../lib/sfx';
import {
  finalBlowTiming, finalBlowLeader, loadFinalBlowSync, saveFinalBlowSync, FINAL_BLOW_SYNC_DEFAULTS, FINAL_BLOW_CLIP_MS,
  type FinalBlowSync, type FinalBlowLeader,
  leaderAttackSync, loadLeaderAttackSync, saveLeaderAttackSync, LEADER_ATTACK_SYNC_DEFAULTS, LEADER_ATTACK_CLIP_MS,
  type LeaderAttackSync,
} from '../vfx/hooks';
import { playRasengan, preloadRasengan, stopRasengan } from '../vfx/rasenganAttack';
import '../duel-vfx.css';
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

interface KoFlySpec {
  artId: string;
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
const RESULT_LEADERS = ['N-001', 'N-012', 'ST03-001'] as const;
type StudioId = BoardVfxId | 'result_screen' | 'ex_summon' | 'final_blow' | 'leader_attack' | 'card_removed';

/** Effect Stage audio, routed exactly like App.tsx routes the matching engine event for the selected card. */
function playEffectStageSfx(card: CardData | undefined, artId: string) {
  const id = card?.id ?? artId;
  const itachi = isItachiCard(id) || isItachiCard(card?.name.en ?? undefined);
  const shisui = isShisuiCard(id) || isShisuiCard(card?.name.en ?? undefined);
  if (card?.type === 'leader') {
    if (itachi) playItachiAbility();
    else playLeaderEffect(id);
  } else if (!card || card.support) {
    if (shisui) playShisuiEffect();
    else if (itachi) playItachiAbility();
    else playCardEffect();
  } else if (itachi) playItachiAbility();
  else if (shisui) playShisuiEffect();
  else playCardEffect();
}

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
  const [activeId, setActiveId] = useState<StudioId | null>(null);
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
  const [lunge, setLunge] = useState<{ side: 'mine' | 'opp'; idx: number; lx: number; ly: number } | null>(null);
  const [showEffectStage, setShowEffectStage] = useState(false);
  const [koHidden, setKoHidden] = useState<{ side: 'mine' | 'opp'; idx: number } | null>(null);
  const [koFly, setKoFly] = useState<KoFlySpec | null>(null);
  const [koFlash, setKoFlash] = useState<{ side: 'mine' | 'opp'; idx: number } | null>(null);
  const [discardTop, setDiscardTop] = useState<{ side: 'mine' | 'opp'; artId: string } | null>(null);
  const [stageDim, setStageDim] = useState(false);
  const [defeatHalf, setDefeatHalf] = useState<'top' | 'bottom' | null>(null);
  const [resultLeader, setResultLeader] = useState<(typeof RESULT_LEADERS)[number]>('N-001');
  const [audioOn, setAudioOn] = useState(true);
  const audioOnRef = useRef(true);
  const [syncAll, setSyncAll] = useState(loadFinalBlowSync);
  const [syncOpen, setSyncOpen] = useState(false);
  const [syncSaved, setSyncSaved] = useState(false);
  const [laSyncAll, setLaSyncAll] = useState(loadLeaderAttackSync);
  const [laSyncSaved, setLaSyncSaved] = useState(false);
  const fbStartRef = useRef(0);
  const [playhead, setPlayhead] = useState<number | null>(null);
  const [finale, setFinale] = useState<{ ax: number; ay: number; tx: number; ty: number; buildup: number; strike: boolean; clip?: boolean } | null>(null);
  const finaleAnimsRef = useRef<Animation[]>([]);
  const [resultScale, setResultScale] = useState(1);
  const resultRef = useRef<HTMLDivElement | null>(null);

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

  // Studio audio: every cue goes through here so the Audio toggle can silence the tester without touching global settings.
  const cue = useCallback((fn: () => void) => { if (audioOnRef.current) fn(); }, []);
  const bgmBeforeRef = useRef<BgmTrack>('none');
  const stopStudioAudio = useCallback(() => {
    stopAllStudioAudio();
    setBgmTrack(bgmBeforeRef.current);
  }, []);

  useEffect(() => {
    bgmBeforeRef.current = getBgmTrack();
    setStudioBypassCooldown(true);
    return () => {
      setStudioBypassCooldown(false);
      stopAllStudioAudio();
      setBgmTrack(bgmBeforeRef.current);
    };
  }, []);

  useEffect(() => { preloadRasengan(); }, []);

  const stopAll = useCallback(() => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current.clear();
    for (const a of finaleAnimsRef.current) a.cancel();
    finaleAnimsRef.current = [];
    setFinale(null);
    stopStudioAudio();
    cancelFxRef.current?.();
    cancelFxRef.current = null;
    clearFxCanvas(fxCanvasRef.current);
    burnCtrlRef.current?.stop();

    setActiveId(null);
    setFlyCard(null);
    setSummonStamp(null);
    setLunge(null);
    stopRasengan();
    setShowEffectStage(false);
    setKoHidden(null);
    setKoFly(null);
    setKoFlash(null);
    setDiscardTop(null);
    setStageDim(false);
    setDefeatHalf(null);
    setLifeHitSide(null);
    setOppLife(20);
    setMineLife(20);
    setOppBattle(DEFAULT_OPP_BATTLE);
    setMineBattle(DEFAULT_MINE_BATTLE);
    setOppSupCount(1);
    setMineSupCount(1);
  }, [stopStudioAudio]);

  useEffect(() => () => stopAll(), [stopAll]);

  // Scale the result sheet down (never up) so the full Victory/Defeat screen fits the studio stage.
  useLayoutEffect(() => {
    const stage = stageRef.current;
    const sheet = resultRef.current;
    if (activeId !== 'result_screen' || !stage || !sheet) return;
    const fit = () => setResultScale(Math.min(1, (stage.clientWidth - 16) / sheet.offsetWidth, (stage.clientHeight - 16) / sheet.offsetHeight));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(stage);
    ro.observe(sheet);
    return () => ro.disconnect();
  }, [activeId, mine, resultLeader]);

  const measureInStage = useCallback((el: HTMLElement | null): StageRect | null => {
    const stage = stageRef.current;
    if (!stage || !el) return null;
    const sr = stage.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    return { x: er.left - sr.left, y: er.top - sr.top, w: er.width, h: er.height };
  }, []);

  const flyElRef = useRef<HTMLDivElement | null>(null);
  const koElRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const node = flyElRef.current;
    if (!node || !flyCard) return;
    const anim = arcFlight(
      node,
      { x: flyCard.fx0, y: flyCard.fy0, scale: 0.78, rot: -6 },
      { x: flyCard.fx1, y: flyCard.fy1, scale: 1, rot: 0 },
      flyCard.durationMs,
      18,
    );
    return () => anim.cancel();
  }, [flyCard]);

  useLayoutEffect(() => {
    const node = koElRef.current;
    if (!node || !koFly) return;
    // Morph in place; CSS handles the dissolve into the smoke.
    return undefined;
  }, [koFly]);

  const trigger = useCallback((id: BoardVfxId | 'ex_summon' | 'leader_attack' | 'card_removed') => {
    stopAll();
    setSyncOpen(false);
    const spec = BOARD_VFX_BY_ID[id === 'ex_summon' ? 'summon' : id === 'leader_attack' ? 'attack_lunge' : id === 'card_removed' ? 'ko_discard' : id];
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

    if (id === 'turn_banner' || id === 'deck_reveal') {
      if (id === 'turn_banner') cue(() => playTurn(mine));
      if (id === 'deck_reveal') setStageDim(true);
      finishAfter(dur);
      return;
    }

    if (id === 'set_support') {
      cue(playSetSupport);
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
          durationMs: 420,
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

    if (id === 'summon' || id === 'ex_summon') {
      cue(() => playSummon(id === 'ex_summon'));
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
          durationMs: 280,
        });
        schedule(landCard, 280);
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

    if (id === 'attack_lunge' || id === 'leader_attack') {
      const leaderAtk = id === 'leader_attack';
      const attackerId = leaderAtk ? resultLeader : ((side === 'mine' ? mineBattle[0] : oppBattle[0]) ?? 'N-009');
      // Character attacks use the standard pools; Leader attacks pass the Leader so Naruto/Sasuke skip the pool for their own sound.
      cue(() => playAttack(leaderAtk ? attackerId : undefined));
      const la = leaderAtk ? leaderAttackSync('leader', attackerId, laSyncAll[finalBlowLeader(attackerId)]) : null;
      if (leaderAtk) setSyncOpen(true);
      if (la) {
        if (la.audioStart) schedule(() => cue(() => playLeaderAttackClip(attackerId)), la.audioStart);
        else cue(() => playLeaderAttackClip(attackerId));
        fbStartRef.current = performance.now();
      }
      const atkKey = leaderAtk ? side + '-leader' : side === 'mine' ? 'mine-battle-0' : 'opp-battle-0';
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

        const leaderVfx = leaderAtk ? finalBlowLeader(attackerId) : 'default';
        if ((leaderVfx === 'naruto' || leaderVfx === 'sasuke') && stageRef.current) {
          const sync = laSyncAll[leaderVfx];
          playRasengan({
            host: stageRef.current,
            from: atkRect,
            to: tgtRect,
            audioStartMs: sync.audioStartMs,
            impactMs: sync.impactMs,
            reduced,
            who: leaderVfx,
          });
        }
        const lead = la ? la.lead : 0;
        if (lead > 0) schedule(() => setLunge({ side, idx: leaderAtk ? -1 : 0, lx, ly }), lead);
        else setLunge({ side, idx: leaderAtk ? -1 : 0, lx, ly });

        const impactAt = la ? la.impact : reduced ? 100 : 380;
        schedule(() => {
          // Leader target: App plays the heavy hit with the attacking card.
          if (!la) cue(() => playHit(true, leaderAtk ? attackerId : undefined, false));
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
      finishAfter(dur + 240 + (la ? la.lead : 0), () => {
        setLunge(null);
        setLifeHitSide(null);
        setOppLife(20);
        setMineLife(20);
      });
      return;
    }

    if (id === 'effect_stage') {
      cue(() => playEffectStageSfx(sel.card, sel.artId));
      setShowEffectStage(true);
      finishAfter(dur, () => setShowEffectStage(false));
      return;
    }

    if (id === 'ko_discard' || id === 'card_removed') {
      cue(playCardDestroyed);
      // The KO'd card belongs to the defending side and settles on that side's own Discard Pile.
      const tgtKey = foe === 'opp' ? 'opp-battle-1' : 'mine-battle-1';
      const pileKey = foe === 'opp' ? 'opp-discard' : 'mine-discard';
      const srcRect = measureInStage(slotRefs.current[tgtKey]);
      const pileRect = measureInStage(slotRefs.current[pileKey]);
      const artId = (foe === 'opp' ? oppBattle[1] : mineBattle[1]) ?? sel.artId;
      const flashMs = reduced ? 60 : 120;

      setKoFlash({ side: foe, idx: 1 });
      schedule(() => {
        setKoFlash(null);
        if (srcRect && pileRect && !reduced) {
          setKoHidden({ side: foe, idx: 1 });
          setKoFly({
            artId,
            w: srcRect.w,
            h: srcRect.h,
            x0: srcRect.x,
            y0: srcRect.y,
            dx: srcRect.x,
            dy: srcRect.y,
            scale: 1,
            rot: 0,
            durationMs: 920,
          });
          schedule(() => {
            setKoFly(null);
            setDiscardTop({ side: foe, artId });
          }, 940);
        } else {
          setKoHidden({ side: foe, idx: 1 });
          setDiscardTop({ side: foe, artId });
        }
      }, flashMs);

      finishAfter(dur + 520, () => {
        setKoFlash(null);
        setKoFly(null);
        setKoHidden(null);
        setDiscardTop(null);
      });
      return;
    }

    if (id === 'defeat_burn') {
      cue(playDefeatBurn);
      const half: 'top' | 'bottom' = mine ? 'top' : 'bottom';
      setStageDim(true);
      setDefeatHalf(half);
      if (!reduced) {
        burnCtrlRef.current?.start(half, dur, getCard(resultLeader)?.color);
      }
      // Keep activeId so the Leader color picker stays up for re-previewing.
      schedule(() => {
        burnCtrlRef.current?.stop();
        stopDefeatBurn();
        setDefeatHalf(null);
        setStageDim(false);
      }, dur);
    }
  }, [mine, reduced, sel, measureInStage, schedule, stopAll, resultLeader, cue, syncAll, laSyncAll]);

  // Final Blow cinematic: same beats as live duels (DuelVfxOverlay finale + App audio).
  // 0ms buildup charge -> buildup finishing strike + Final Blow SFX -> burnAt Defeat Burn + burn SFX
  // -> burn end +150ms stop burn, result sheet, Victory/Defeat music ducked -6dB for 3.5s.
  const triggerFinalBlow = useCallback(() => {
    stopAll();
    const side: 'mine' | 'opp' = mine ? 'mine' : 'opp';
    const foe: 'mine' | 'opp' = mine ? 'opp' : 'mine';
    const attackerId = resultLeader;
    const { audioStart, buildup, burnAt } = finalBlowTiming(reduced, attackerId, syncAll[finalBlowLeader(attackerId)]);
    const burnSpec = BOARD_VFX_BY_ID.defeat_burn;
    const burnMs = reduced ? burnSpec.reducedMs : burnSpec.durationMs;
    const half: 'top' | 'bottom' = mine ? 'top' : 'bottom';
    setSyncOpen(true);
    if (audioStart) schedule(() => cue(() => playHit(true, attackerId, true)), audioStart);
    else cue(() => playHit(true, attackerId, true));
    fbStartRef.current = performance.now();
    setActiveId('final_blow');
    setRunSeq((n) => n + 1);

    const atkEl = slotRefs.current[`${side}-leader`]?.querySelector<HTMLElement>('.as-card') ?? null;
    const atkRect = measureInStage(atkEl);
    const tgtRect = measureInStage(slotRefs.current[foe === 'opp' ? 'opp-leader' : 'mine-leader']);
    if (atkRect && tgtRect) {
      const a = { x: atkRect.x + atkRect.w * 0.5, y: atkRect.y + atkRect.h * 0.5 };
      const t = { x: tgtRect.x + tgtRect.w * 0.5, y: tgtRect.y + tgtRect.h * 0.5 };
      const fbWho = finalBlowLeader(attackerId);
      const fbClip = fbWho === 'naruto' || fbWho === 'sasuke';
      setFinale({ ax: a.x, ay: a.y, tx: t.x, ty: t.y, buildup, strike: false, clip: fbClip });
      if (fbClip && stageRef.current) {
        const sync = syncAll[fbWho];
        playRasengan({
          host: stageRef.current,
          from: atkRect,
          to: tgtRect,
          audioStartMs: sync.audioStartMs,
          impactMs: sync.impactMs,
          reduced,
          who: fbWho,
          finale: true,
          audioEndMs: Math.max(0, sync.audioStartMs) + FINAL_BLOW_CLIP_MS[fbWho],
        });
      }

      let wind: Animation | null = null;
      if (atkEl && !reduced) {
        wind = atkEl.animate(
          [
            { transform: 'translate3d(0, 0, 0) scale(1)' },
            { transform: `translate3d(${((a.x - t.x) * 0.06).toFixed(1)}px, ${((a.y - t.y) * 0.06).toFixed(1)}px, 0) scale(1.08)` },
          ],
          { duration: buildup, easing: 'cubic-bezier(0.3, 0, 0.2, 1)', composite: 'add', fill: 'forwards' },
        );
        finaleAnimsRef.current.push(wind);
      }

      const strikeMs = reduced ? 160 : 300;
      schedule(() => {
        setFinale((cur) => (cur ? { ...cur, strike: true } : cur));
        setLifeHitSide(foe);
        if (foe === 'opp') setOppLife(0);
        else setMineLife(0);
        if (fxCanvasRef.current && !reduced) {
          cancelFxRef.current = runSmokePuffCanvas(fxCanvasRef.current, t.x, t.y, 90, 'impact', 320);
        }
      }, buildup);
      schedule(() => {
        if (atkEl && !reduced) {
          const lx = (t.x - a.x) * 0.72;
          const ly = (t.y - a.y) * 0.72;
          const pose = (k: number, sc: number): Keyframe => ({
            transform: `translate3d(${(lx * k).toFixed(1)}px, ${(ly * k).toFixed(1)}px, 0) scale(${sc})`,
          });
          const hit = atkEl.animate(
            [
              { ...pose(0, 1.08), offset: 0 },
              { ...pose(1, 1.16), offset: 0.3 },
              { ...pose(0.96, 1.12), offset: 0.48 },
              { ...pose(0, 1), offset: 1 },
            ],
            { duration: strikeMs, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)', composite: 'add', fill: 'none' },
          );
          finaleAnimsRef.current.push(hit);
          hit.onfinish = hit.oncancel = () => wind?.cancel();
        }
      }, Math.max(0, buildup - strikeMs * 0.3));
      schedule(() => setFinale(null), buildup + strikeMs + 120);
    }

    // Defeat Burn only when the previewing player lost (Opponent delivered the Final Blow).
    const lost = !mine;
    if (lost) schedule(() => {
      setStageDim(true);
      setDefeatHalf(half);
      if (!reduced) burnCtrlRef.current?.start(half, burnMs, getCard(resultLeader)?.color);
      cue(playDefeatBurn);
    }, burnAt);
    schedule(() => {
      burnCtrlRef.current?.stop();
      stopDefeatBurn();
      setDefeatHalf(null);
      setStageDim(false);
      setLifeHitSide(null);
      setActiveId('result_screen');
      setRunSeq((n) => n + 1);
      cue(() => {
        if (mine) playVictory();
        else playDefeat();
        duckBgm(-6, 3500, 800);
      });
    }, lost ? burnAt + burnMs + 150 : burnAt);
  }, [mine, reduced, sel, measureInStage, schedule, stopAll, resultLeader, cue, syncAll]);

  useEffect(() => {
    if (!syncOpen || (activeId !== 'final_blow' && activeId !== 'leader_attack')) { setPlayhead(null); return; }
    let raf = 0;
    const tick = () => { setPlayhead(performance.now() - fbStartRef.current); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [syncOpen, activeId, runSeq]);

  const burnLeaderRef = useRef(resultLeader);
  useEffect(() => {
    if (burnLeaderRef.current === resultLeader) return;
    burnLeaderRef.current = resultLeader;
    if (activeId === 'defeat_burn') trigger('defeat_burn');
  }, [resultLeader, activeId, trigger]);

  const filteredEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((e) => e.label.toLowerCase().includes(q) || e.artId.toLowerCase().includes(q));
  }, [entries, query]);

  const effectCopy = useMemo(() => getEffectCopy(sel), [sel]);
  const specId = activeId === 'ex_summon' ? 'summon' : activeId === 'leader_attack' ? 'attack_lunge' : activeId === 'card_removed' ? 'ko_discard' : activeId === 'final_blow' ? 'defeat_burn' : activeId;
  const activeSpec = specId && specId !== 'result_screen' ? BOARD_VFX_BY_ID[specId] : null;
  const resultColor = getCard(resultLeader)?.color;
  const boardGroup = BOARD_VFX_SPECS.filter((s) => s.group === 'board');
  const combatGroup = BOARD_VFX_SPECS.filter((s) => s.group === 'combat');
  // The acting side's Leader is the picked Leader color; the other side gets the opposite default Leader.
  const otherLeader = resultLeader === 'N-012' ? 'N-001' : 'N-012';
  const mineLeaderArt = mine ? resultLeader : otherLeader;
  const oppLeaderArt = mine ? otherLeader : resultLeader;
  const climaxGroup = BOARD_VFX_SPECS.filter((s) => s.group === 'climax');

  const renderBattleCard = (side: 'mine' | 'opp', idx: number, artId: string | null) => {
    const key = `${side}-battle-${idx}`;
    const isHidden = koHidden?.side === side && koHidden.idx === idx;
    const isLunging = lunge?.side === side && lunge.idx === idx;
    const isKoFlash = koFlash?.side === side && koFlash.idx === idx;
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
              (isKoFlash ? ' as-card--ko-flash' : '')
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
        <div ref={stageRef} className={'as-stage' + (stageDim ? ' as-stage--dim' : '') + (reduced ? ' dvfx-root--reduced' : '')}>
          {/* Opponent Row (Top) */}
          <div className="as-row">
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
              <div
                ref={(el) => { slotRefs.current['opp-discard'] = el; }}
                className={'as-discard-slot' + (discardTop?.side === 'opp' ? ' as-discard-slot--filled' : '')}
                aria-label="Discard Pile"
              >
                {discardTop?.side === 'opp' ? (
                  <div className="as-card">
                    <ArtImg artId={discardTop.artId} src={cardSrc(discardTop.artId)} alt="Discarded card" draggable={false} />
                  </div>
                ) : (
                  <span className="as-discard-label" aria-hidden="true">KO</span>
                )}
              </div>
            </div>
          </div>


          {/* Center divider band: Enemy Leader left (180°), Player Leader right, like the live duel board. */}
          <div className="as-center">
            <div className="as-leader-col as-leader-col--center as-leader-col--opp">
              <div ref={(el) => { slotRefs.current['opp-leader'] = el; }} className="as-leader-slot">
                <div
                  className={'as-card as-card--opp-leader' + (lunge?.side === 'opp' && lunge.idx === -1 ? ' as-card--lunging as-card--lunging-opp' : '')}
                  style={lunge?.side === 'opp' && lunge.idx === -1 ? ({ '--lx': `${lunge.lx.toFixed(1)}px`, '--ly': `${lunge.ly.toFixed(1)}px`, '--lunge-ms': `${reduced ? 380 : 950}ms` } as CSSProperties) : undefined}
                >
                  <ArtImg artId={oppLeaderArt} src={cardSrc(oppLeaderArt)} alt="Opponent Leader" draggable={false} />
                </div>
              </div>
              <div className={'as-life-pill' + (lifeHitSide === 'opp' ? ' as-life-pill--hit' : '')}>
                <span>{oppLife}</span>
                <span className="as-life-heart" aria-hidden="true">❤</span>
                {lifeHitSide === 'opp' && <span className="as-dmg-pop">-3</span>}
              </div>
            </div>
          <div className={'as-telemetry' + (activeId === 'turn_banner' ? ' as-telemetry--dim' : '')}>
            <span className={'as-telemetry-chip' + (activeSpec ? ' as-telemetry-chip--active' : '')}>
              {activeSpec
                ? `${activeSpec.telemetry} · ${reduced ? activeSpec.reducedMs : activeSpec.durationMs}ms`
                : activeId === 'result_screen' ? (mine ? 'VICTORY SCREEN' : 'DEFEAT SCREEN') : 'STAGE READY'}
            </span>
          </div>
            <div className="as-leader-col as-leader-col--center">
              <div className={'as-life-pill as-life-pill--mine' + (lifeHitSide === 'mine' ? ' as-life-pill--hit' : '')}>
                <span>{mineLife}</span>
                <span className="as-life-heart" aria-hidden="true">❤</span>
                {lifeHitSide === 'mine' && <span className="as-dmg-pop">-3</span>}
              </div>
              <div ref={(el) => { slotRefs.current['mine-leader'] = el; }} className="as-leader-slot as-leader-slot--mine">
                <div
                  className={'as-card' + (lunge?.side === 'mine' && lunge.idx === -1 ? ' as-card--lunging' : '')}
                  style={lunge?.side === 'mine' && lunge.idx === -1 ? ({ '--lx': `${lunge.lx.toFixed(1)}px`, '--ly': `${lunge.ly.toFixed(1)}px`, '--lunge-ms': `${reduced ? 380 : 950}ms` } as CSSProperties) : undefined}
                >
                  <ArtImg artId={mineLeaderArt} src={cardSrc(mineLeaderArt)} alt="Player Leader" draggable={false} />
                </div>
              </div>
            </div>
          </div>

          {/* Player Row (Bottom) */}
          <div className="as-row">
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
              <div
                ref={(el) => { slotRefs.current['mine-discard'] = el; }}
                className={'as-discard-slot' + (discardTop?.side === 'mine' ? ' as-discard-slot--filled' : '')}
                aria-label="Discard Pile"
              >
                {discardTop?.side === 'mine' ? (
                  <div className="as-card">
                    <ArtImg artId={discardTop.artId} src={cardSrc(discardTop.artId)} alt="Discarded card" draggable={false} />
                  </div>
                ) : (
                  <span className="as-discard-label" aria-hidden="true">KO</span>
                )}
              </div>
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

          {/* z: 24 Flying Card (Summon / Set Support) */}
          {flyCard && (
            <div
              key={'fly-' + runSeq}
              ref={flyElRef}
              className="as-fly-card"
              style={{
                width: `${flyCard.w}px`,
                transform: `translate3d(${flyCard.fx0}px, ${flyCard.fy0}px, 0) scale(0.78) rotate(-6deg)`,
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

          {/* z: 24 KO card gliding intact from its Battle slot into its owner's Discard Pile */}
          {koFly && (
            <div
              key={'ko-' + runSeq}
              ref={koElRef}
              className="as-ko-fly dvfx-ko-fly--morph"
              style={{
                width: `${koFly.w}px`,
                transform: `translate3d(${koFly.x0}px, ${koFly.y0}px, 0)`,
                ['--mx' as string]: `${koFly.x0}px`,
                ['--my' as string]: `${koFly.y0}px`,
                height: `${koFly.h}px`,
                '--kx0': `${koFly.x0.toFixed(1)}px`,
                '--ky0': `${koFly.y0.toFixed(1)}px`,
                '--kx1': `${koFly.dx.toFixed(1)}px`,
                '--ky1': `${koFly.dy.toFixed(1)}px`,
                '--ks1': koFly.scale.toFixed(3),
                '--kr1': `${koFly.rot}deg`,
                '--ko-ms': `${koFly.durationMs}ms`,
              } as CSSProperties}
            >
              <div className="as-card">
                <ArtImg artId={koFly.artId} src={cardSrc(koFly.artId)} alt="" draggable={false} />
              </div>
            </div>
          )}
          {koFly && (() => {
            const sw = Math.max(koFly.w, koFly.h) * 1.55;
            const sh = sw * (207 / 220);
            return (
              <i
                key={'poof-' + runSeq}
                className="dvfx-remove-smoke"
                style={{
                  width: sw,
                  height: sh,
                  left: koFly.x0 + koFly.w * 0.5 - sw * 0.5,
                  top: koFly.y0 + koFly.h - sh * (202 / 207),
                  backgroundImage: 'url(' + import.meta.env.BASE_URL + 'vfx/card-remove-smoke.webp)',
                }}
              />
            );
          })()}

          {/* z: 25 Canvas 2D Procedural Layer (Smoke) */}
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

          {finale && (() => {
            // Attacker Leader color, as in live duels: Your Side is Naruto (red), Opponent is Sasuke (blue).
            const fbColor = getCard(mine ? 'N-001' : 'N-012')?.color;
            const dx = finale.tx - finale.ax;
            const dy = finale.ty - finale.ay;
            const vars = {
              '--fb-ms': finale.buildup + 'ms',
              '--fb': fbColor ? 'var(--' + fbColor + ', #e86a0c)' : '#e86a0c',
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
              <div key={'fb-' + runSeq} className={'dvfx-final' + (finale.strike ? ' dvfx-final--strike' : '')} style={vars}>
                <span className="dvfx-final-vignette" />
                {!finale.clip && <span className="dvfx-final-impact" />}
              </div>
            );
          })()}

          {/* z: 40 Center Overlays */}
          {activeId === 'turn_banner' && (
            <div key={'tb-' + runSeq} className="as-overlay-40">
              <div
                className={'as-turn-banner' + (!mine ? ' as-turn-banner--opp' : '')}
                data-leader-color={getCard(mine ? 'N-001' : 'N-012')?.color ?? undefined}
                style={{
                  ...(getCard(mine ? 'N-001' : 'N-012')?.color ? { '--tb': 'var(--' + getCard(mine ? 'N-001' : 'N-012')!.color + ', #e86a0c)' } : null),
                  '--tb-ms': `${reduced ? 420 : 900}ms` } as CSSProperties}
              >
                <span className="as-turn-label">{mine ? 'YOUR TURN' : "OPPONENT'S TURN"}</span>
              </div>
            </div>
          )}

          {activeId === 'deck_reveal' && (
            <div key={'rev-' + runSeq} className="as-overlay-40">
              <div className="as-reveal-wrap">
                <span className="as-reveal-pill">REVEALED TO BOTH PLAYERS</span>
                <div className="as-reveal-scene">
                <div className="as-reveal-card">
                  <div className="as-reveal-face as-reveal-face--front">
                    <ArtImg artId={sel.artId} src={cardSrc(sel.artId)} alt={sel.label} draggable={false} />
                  </div>
                  <div className="as-reveal-face as-reveal-face--back">
                    <img src={CARD_BACKS.character} alt="" draggable={false} />
                  </div>
                </div>
                </div>
              </div>
            </div>
          )}

          {activeId === 'result_screen' && (
            <div key={'rs-' + runSeq} className="scrim as-result-scrim">
              <div className="as-result-fit" style={{ '--as-rs-scale': resultScale } as CSSProperties}>
              <div
                ref={resultRef}
                className={'sheet result ' + (mine ? 'win' : 'lose')}
                role="dialog"
                aria-label={mine ? 'Victory' : 'Defeat'}
                data-leader-color={resultColor ?? undefined}
                style={{
                  ...(resultColor ? { '--rs': 'var(--' + resultColor + ', #e86a0c)' } : null),
                } as CSSProperties}
              >
                <div className="rs-hero">
                  <span className="rs-aura" aria-hidden="true" />
                  {mine && <span className="rs-embers" aria-hidden="true"><i /><i /><i /><i /><i /><i /></span>}
                  <button
                    type="button"
                    className="card foil rs-leader"
                    data-card-id={resultLeader}
                    aria-label={getCard(resultLeader)?.name.en ?? resultLeader}
                    style={{ '--cc': resultColor ? 'var(--' + resultColor + ')' : 'var(--brand-gold)' } as CSSProperties}
                  >
                    <NarutoHoloCard card={getCard(resultLeader)} artId={resultLeader}>
                      <ArtImg artId={resultLeader} src={cardSrc(resultLeader)} alt="" draggable={false} />
                    </NarutoHoloCard>
                  </button>
                </div>
                <div className="rs-banner"><h2>{mine ? 'Victory' : 'Defeat'}</h2></div>
                <div className="rs-meta"><span className="rs-reason">Leader Life reached 0</span><span className="rs-vs">vs. AI</span></div>
                <div className="rs-stats">
                  <div><small>Turns</small><b>9</b></div>
                  <div><small>Final Life</small><b>{mine ? '12 – 0' : '0 – 8'}</b></div>
                  <div><small>Enemy KOs</small><b>{mine ? 5 : 3}</b></div>
                </div>
                <div className="rs-actions">
                  <button type="button" className="btn" tabIndex={-1}>Rematch</button>
                  <div className="rs-sub">
                    <button type="button" className="btn ghost" tabIndex={-1}>Change Decks</button>
                    <button type="button" className="btn ghost" tabIndex={-1}>Home</button>
                  </div>
                </div>
              </div>
              </div>
            </div>
          )}

          {defeatHalf && (
            <div
              key={'def-' + runSeq}
              className={'as-defeat-stamp-wrap as-defeat-stamp-wrap--' + defeatHalf}
              data-leader-color={resultColor ?? undefined}
              style={resultColor ? ({ '--db': 'var(--' + resultColor + ')' } as CSSProperties) : undefined}
            >
              <span className="as-defeat-stamp">DEFEAT</span>
            </div>
          )}
        </div>
      </div>

      {/* Right / Bottom: Liquid Glass Control Sheet */}
      <aside className="as-controls" aria-label="Animation Studio Controls">
        {syncOpen && activeId === 'final_blow' && (() => {
          const leader = finalBlowLeader(sel.card?.id ?? sel.artId);
          const sync = syncAll[leader];
          const clipMs = FINAL_BLOW_CLIP_MS[leader];
          const span = Math.max(clipMs, sync.impactMs + sync.burnOffsetMs);
          const pct = (ms: number) => `${Math.max(0, Math.min(100, ((ms - sync.audioStartMs) / span) * 100)).toFixed(2)}%`;
          const names: Record<FinalBlowLeader, string> = { naruto: 'Red · Naruto', sasuke: 'Blue · Sasuke', default: 'Green · Gaara / Default' };
          const update = (patch: Partial<FinalBlowSync>) => {
            setSyncSaved(false);
            setSyncAll((cur) => ({ ...cur, [leader]: { ...cur[leader], ...patch } }));
          };
          const row = (label: string, field: keyof FinalBlowSync, min: number, max: number) => (
            <div className="as-sync-row">
              <span className="as-sync-label">{label}</span>
              <button type="button" className="as-sync-step" aria-label={`${label} minus 50 ms`} onClick={() => update({ [field]: Math.max(min, sync[field] - 50) })}>−50</button>
              <input
                type="range" min={min} max={max} step={50} value={sync[field]}
                aria-label={label}
                onChange={(e) => update({ [field]: Number(e.target.value) })}
              />
              <button type="button" className="as-sync-step" aria-label={`${label} plus 50 ms`} onClick={() => update({ [field]: Math.min(max, sync[field] + 50) })}>+50</button>
              <b className="as-sync-val">{sync[field]}</b>
            </div>
          );
          const setFromBar = (e: React.PointerEvent<HTMLDivElement>) => {
            const r = e.currentTarget.getBoundingClientRect();
            const ms = sync.audioStartMs + ((e.clientX - r.left) / r.width) * span;
            update({ impactMs: Math.max(200, Math.min(6500, Math.round(ms / 50) * 50)) });
          };
          return (
            <div className="as-sync" aria-label="Final Blow Audio Sync">
              <div className="as-sync-hd"><b>Audio Sync</b><span>{names[leader]}</span></div>
              <div
                className="as-sync-bar"
                onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setFromBar(e); }}
                onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) setFromBar(e); }}
              >
                <span className="as-sync-clip" style={{ width: `${((clipMs / span) * 100).toFixed(2)}%` }} />
                <span className="as-sync-mark as-sync-mark--impact" style={{ left: pct(sync.impactMs) }} />
                <span className="as-sync-mark as-sync-mark--burn" style={{ left: pct(sync.impactMs + sync.burnOffsetMs) }} />
                {playhead !== null && <span className="as-sync-head" style={{ left: pct(sync.audioStartMs + playhead) }} />}
              </div>
              <div className="as-sync-legend"><span><i className="as-sync-mark--impact" />Strike {sync.impactMs}ms</span><span><i className="as-sync-mark--burn" />Burn {sync.impactMs + sync.burnOffsetMs}ms</span><span>Clip {(clipMs / 1000).toFixed(1)}s</span></div>
              {row('Audio Start (ms)', 'audioStartMs', 0, 2000)}
              {row('Strike / Impact (ms)', 'impactMs', 200, 6500)}
              {row('Defeat Burn After Strike (ms)', 'burnOffsetMs', 200, 2000)}
              <div className="as-sync-actions">
                <button
                  type="button"
                  className="as-btn as-sync-mark-btn"
                  onClick={() => {
                    const ms = Math.round((performance.now() - fbStartRef.current) / 50) * 50;
                    update({ impactMs: Math.max(200, Math.min(6500, ms)) });
                  }}
                >
                  Tap to Mark Strike
                </button>
                <button type="button" className="as-btn" onClick={triggerFinalBlow}>Replay</button>
                <button type="button" className="as-btn" onClick={() => { setSyncSaved(false); setSyncAll((cur) => ({ ...cur, [leader]: { ...FINAL_BLOW_SYNC_DEFAULTS[leader] } })); }}>Reset Default</button>
                <button
                  type="button"
                  className="as-btn as-sync-save"
                  onClick={() => { saveFinalBlowSync(syncAll); setSyncSaved(true); }}
                >
                  {syncSaved ? 'Saved' : 'Save Live'}
                </button>
              </div>
              <p className="as-sync-note">Saved on this device. Tap Replay after changing a value to preview it.</p>
            </div>
          );
        })()}
        {syncOpen && activeId === 'leader_attack' && (() => {
          const leader = finalBlowLeader(resultLeader);
          const sync = laSyncAll[leader];
          const clipMs = LEADER_ATTACK_CLIP_MS[leader];
          const span = Math.max(clipMs, sync.impactMs + 300);
          const pct = (ms: number) => `${Math.max(0, Math.min(100, ((ms - sync.audioStartMs) / span) * 100)).toFixed(2)}%`;
          const names: Record<FinalBlowLeader, string> = { naruto: 'Red · Naruto', sasuke: 'Blue · Sasuke', default: 'Green · Gaara / Default' };
          const update = (patch: Partial<LeaderAttackSync>) => {
            setLaSyncSaved(false);
            setLaSyncAll((cur) => ({ ...cur, [leader]: { ...cur[leader], ...patch } }));
          };
          const row = (label: string, field: keyof LeaderAttackSync, min: number, max: number) => (
            <div className="as-sync-row">
              <span className="as-sync-label">{label}</span>
              <button type="button" className="as-sync-step" aria-label={`${label} minus 50 ms`} onClick={() => update({ [field]: Math.max(min, sync[field] - 50) })}>−50</button>
              <input
                type="range" min={min} max={max} step={50} value={sync[field]}
                aria-label={label}
                onChange={(e) => update({ [field]: Number(e.target.value) })}
              />
              <button type="button" className="as-sync-step" aria-label={`${label} plus 50 ms`} onClick={() => update({ [field]: Math.min(max, sync[field] + 50) })}>+50</button>
              <b className="as-sync-val">{sync[field]}</b>
            </div>
          );
          const setFromBar = (e: React.PointerEvent<HTMLDivElement>) => {
            const r = e.currentTarget.getBoundingClientRect();
            const ms = sync.audioStartMs + ((e.clientX - r.left) / r.width) * span;
            update({ impactMs: Math.max(200, Math.min(6500, Math.round(ms / 50) * 50)) });
          };
          return (
            <div className="as-sync" aria-label="Leader Attack Audio Sync">
              <div className="as-sync-hd"><b>Audio Sync</b><span>{names[leader]}</span></div>
              <div
                className="as-sync-bar"
                onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setFromBar(e); }}
                onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) setFromBar(e); }}
              >
                <span className="as-sync-clip" style={{ width: `${((clipMs / span) * 100).toFixed(2)}%` }} />
                <span className="as-sync-mark as-sync-mark--impact" style={{ left: pct(sync.impactMs) }} />
                {playhead !== null && <span className="as-sync-head" style={{ left: pct(sync.audioStartMs + playhead) }} />}
              </div>
              <div className="as-sync-legend"><span><i className="as-sync-mark--impact" />Strike {sync.impactMs}ms</span><span>Clip {(clipMs / 1000).toFixed(1)}s</span></div>
              {row('Audio Start (ms)', 'audioStartMs', 0, 2000)}
              {row('Strike / Impact (ms)', 'impactMs', 200, 6500)}
              <div className="as-sync-actions">
                <button
                  type="button"
                  className="as-btn as-sync-mark-btn"
                  onClick={() => {
                    const ms = Math.round((performance.now() - fbStartRef.current) / 50) * 50;
                    update({ impactMs: Math.max(200, Math.min(6500, ms)) });
                  }}
                >
                  Tap to Mark Strike
                </button>
                <button type="button" className="as-btn" onClick={() => trigger('leader_attack')}>Replay</button>
                <button type="button" className="as-btn" onClick={() => { setLaSyncSaved(false); setLaSyncAll((cur) => ({ ...cur, [leader]: { ...LEADER_ATTACK_SYNC_DEFAULTS[leader] } })); }}>Reset Default</button>
                <button
                  type="button"
                  className="as-btn as-sync-save"
                  onClick={() => { saveLeaderAttackSync(laSyncAll); setLaSyncSaved(true); }}
                >
                  {laSyncSaved ? 'Saved' : 'Save Live'}
                </button>
              </div>
              <p className="as-sync-note">Saved on this device. Tap Replay after changing a value to preview it.</p>
            </div>
          );
        })()}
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
            className={'as-rm-pill' + (audioOn ? ' on' : '')}
            aria-pressed={audioOn}
            onClick={() => {
              const next = !audioOn;
              audioOnRef.current = next;
              setAudioOn(next);
              if (!next) stopStudioAudio();
            }}
          >
            {audioOn ? 'Audio On' : 'Audio Off'}
          </button>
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
          <div className="as-grid-3">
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
            {combatGroup.map((s) => (
              <button
                key={s.id}
                type="button"
                className={
                  'as-btn as-btn--combat' +
                  (activeId === s.id ? ' as-btn--active' : '')
                }
                onClick={() => trigger(s.id)}
              >
                {s.label}
              </button>
            ))}
            <button
              type="button"
              className={'as-btn as-btn--combat' + (activeId === 'ex_summon' ? ' as-btn--active' : '')}
              onClick={() => trigger('ex_summon')}
            >
              EX Summon
            </button>
            <button
              type="button"
              className={'as-btn as-btn--combat' + (activeId === 'leader_attack' ? ' as-btn--active' : '')}
              onClick={() => trigger('leader_attack')}
            >
              Leader Attack
            </button>
            <button
              type="button"
              className={'as-btn as-btn--combat' + (activeId === 'card_removed' ? ' as-btn--active' : '')}
              onClick={() => trigger('card_removed')}
            >
              Card Removed
            </button>
          </div>
        </div>

        <div>
          <div className="as-group-hd">Climax / Finishers</div>
          <div className="as-grid-1">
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
            <button
              type="button"
              className={'as-btn as-btn--climax' + (activeId === 'final_blow' ? ' as-btn--active' : '')}
              onClick={triggerFinalBlow}
            >
              Leader Final Blow
            </button>
            <button
              type="button"
              className={'as-btn as-btn--climax' + (activeId === 'result_screen' ? ' as-btn--active' : '')}
              onClick={() => {
                stopAll();
                setActiveId('result_screen');
                setRunSeq((n) => n + 1);
                cue(() => (mine ? playVictory() : playDefeat()));
              }}
            >
              Victory Screen
            </button>
          </div>
          <div className="as-side-seg as-result-leaders" role="group" aria-label="Leader color">
            {RESULT_LEADERS.map((id) => (
              <button
                key={id}
                type="button"
                className={resultLeader === id ? 'on' : ''}
                aria-pressed={resultLeader === id}
                onClick={() => {
                  setResultLeader(id);
                  // Leader color picks the Leader card, so Effect Stage / attacks use that Leader's signature SFX.
                  setSelId(id);
                }}
              >
                <span className="as-dot" style={{ background: dotColor(getCard(id)?.color ?? '') }} /> {getCard(id)?.color}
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
