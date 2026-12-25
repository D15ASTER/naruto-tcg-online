import { t as tr, useI18n } from './i18n';
import { useEffect, useRef, useState } from 'react';
import type { Action, GameState, PlayerId } from '../../engine';

export const TUTORIAL_KEY = 'naruto_tcg_tutorial_done_v1';
/** Seed 8, Team 10 (Naruto) vs The Taka (Sasuke), player first: opening hand has Choji (Quick Support), Minato, Boruto, Naruto, and Gamabunta (EX). */
export const TUTORIAL_SEED = 8;
export const markTutorialDone = () => { try { localStorage.setItem(TUTORIAL_KEY, '1'); } catch { /* private mode */ } };
export const tutorialDone = () => { try { return localStorage.getItem(TUTORIAL_KEY) === '1'; } catch { return false; } };

type Glow =
  | 'keep' | 'hand' | 'summon' | 'handSup' | 'setSup' | 'end' | 'pass'
  | 'boardSup' | 'actSup' | 'fxTarget'
  | 'attacker' | 'attack' | 'target'
  | 'handEx' | 'summonEx' | 'exTarget'
  | 'leader' | 'recover' | null;

export interface TutUi { peek: boolean; pop: boolean; targeting: boolean; fxOn?: boolean; exOn?: boolean }

const q = (sel: string) => [...document.querySelectorAll<HTMLElement>('.app.duel ' + sel)];
/** Match controls by stable data-tut tags so the guided tutorial keeps working after UI labels are translated. */
const byTut = (sel: string, ...tags: string[]) => q(sel).filter((el) => tags.includes(el.getAttribute('data-tut') ?? ''));
const summonBtns = () => byTut('.peek-acts .btn, .inspector .actions .btn', 'summon');
const setSupBtns = () => byTut('.peek-acts .btn, .inspector .actions .btn', 'set-support');
const actSupBtns = () => byTut('.pop-btn, .inspector .actions .btn', 'activate', 'play-support');
const exBtns = () => byTut('.peek-acts .btn, .inspector .actions .btn', 'ex-summon');
const recBtns = () => byTut('.pop-btn, .inspector .actions .btn', 'recover');

/** Strict guided lock: which tapped elements are allowed on steps 1–9 (everything else is swallowed). */
function allowed(step: number, ui: TutUi, el: Element): boolean {
  const hit = (sel: string) => !!el.closest(sel);
  const btn = (tag: string) => byTut('.cta-bar .btn', tag).some((b) => b.contains(el));
  if (hit('.tut-card, .scrim .sheet, .scrim .inspector:not(:has(.actions)), .pause-menu')) return true;
  switch (step) {
    case 1: return btn('keep');
    case 2: return summonBtns().some((b) => b.contains(el)) || (!ui.peek && hit('.hand .card.tut-summonable')) || hit('.peek-dismiss');
    case 3: return setSupBtns().some((b) => b.contains(el)) || (!ui.peek && hit('.hand .card.tut-support-hand')) || hit('.peek-dismiss');
    case 4: return btn('end');
    case 5: return btn('pass') || hit('.side.you .supports .card.tut-counter') || actSupBtns().some((b) => b.contains(el)) || hit('.pop-dismiss, .fx-targeting .tgt');
    case 6:
      if (ui.fxOn) return hit('.tgt') || btn('confirm') || btn('cancel');
      if (ui.pop || ui.peek) return actSupBtns().some((b) => b.contains(el)) || hit('.pop-dismiss, .scrim');
      return hit('.side.you .supports .card.tut-counter') || btn('pass');
    case 7:
      if (ui.targeting) return hit('[data-atk-target]') || btn('cancel');
      if (ui.pop) return byTut('.pop-btn', 'attack').some((b) => b.contains(el)) || hit('.pop-dismiss');
      if (ui.peek) return byTut('.inspector .actions .btn', 'attack').some((b) => b.contains(el)) || hit('.scrim');
      return hit('.side.you .tut-attacker') || btn('pass');
    case 8:
      if (ui.exOn) return hit('.tgt') || btn('cancel');
      if (ui.peek) return exBtns().some((b) => b.contains(el)) || hit('.peek-dismiss, .scrim');
      return hit('.hand .card.tut-ex-hand') || btn('pass');
    case 9:
      if (ui.pop || ui.peek) return recBtns().some((b) => b.contains(el)) || hit('.pop-dismiss, .scrim');
      return hit('.center-leader.you .tut-leader-rec') || btn('pass');
    default: return true;
  }
}

const TOTAL_STEPS = 9;

/** State-driven coach: walks the player hands-on through Summon, Support set/trigger, Attack, EX Summon, and Recover Chakra. */
export function TutorialOverlay({ s, you, legal, ui, onSkip, onHome }: {
  s: GameState; you: PlayerId; legal: Action[]; ui: TutUi; onSkip: () => void; onHome: () => void;
}) {
  const opp: PlayerId = you === 'p1' ? 'p2' : 'p1';
  const m = useRef({
    summoned: false,
    setSupport: false,
    ended: false,
    responded: false,
    activatedSupport: false,
    attacked: false,
    exSummoned: false,
    recovered: false,
  });
  const [, bump] = useState(0);
  const [hidden, setHidden] = useState(false);
  const mine = s.players[you];

  if (mine.characters.some(Boolean) || mine.summonRested) m.current.summoned = true;
  if (mine.supports.some(Boolean) || s.events.some((e) => e.type === 'set_support' && e.player === you)) m.current.setSupport = true;
  if (s.turn >= 2) m.current.ended = true;
  if (s.turn >= 3) m.current.responded = true;
  if (s.events.some((e) => e.type === 'support_activated' && e.player === you)) m.current.activatedSupport = true;
  if (s.players[opp].life < (s.players[opp].maxLife ?? 20) || [...mine.characters, ...s.players[opp].characters].some((c) => c && c.damage > 0)
    || s.events.some((e) => e.type === 'attack_declared' && e.player === you)) m.current.attacked = true;
  if (s.events.some((e) => e.type === 'ex_summon' && e.player === you)) m.current.exSummoned = true;
  if (s.events.some((e) => e.type === 'recovery' && e.player === you)) m.current.recovered = true;

  // Anti-softlock guards on your Turn 3+ main phase: if a prerequisite was somehow missed, skip that step cleanly.
  const myMain = s.activePlayer === you && s.step !== 'counter' && !s.pendingChoice && !s.winner;
  if (myMain && s.turn >= 3) {
    if (!m.current.activatedSupport && !legal.some((a) => a.type === 'ACTIVATE_SUPPORT')) m.current.activatedSupport = true;
    if (m.current.activatedSupport && m.current.attacked && !m.current.exSummoned && !legal.some((a) => a.type === 'SUMMON_EX')) m.current.exSummoned = true;
    if (m.current.exSummoned && !m.current.recovered && !legal.some((a) => a.type === 'RECOVERY')) m.current.recovered = true;
  }

  useEffect(() => { const t = requestAnimationFrame(() => bump((n) => n + 1)); return () => cancelAnimationFrame(t); }, [s, ui.peek, ui.pop, ui.targeting, ui.fxOn, ui.exOn]);

  let step = TOTAL_STEPS + 1, title = '', tip = '', glow: Glow = null;
  const responding = s.step === 'counter' && s.priority === you && !s.winner;

  if (s.winner) {
    step = TOTAL_STEPS + 1;
  } else if (s.awaitingMulligan === you) {
    step = 1; title = tr('tut.openingTitle'); glow = 'keep';
    tip = tr('tut.openingTip', { life: s.players[opp].maxLife ?? 20 });
  } else if (!m.current.ended && s.turn <= 1) {
    if (!m.current.summoned && s.activePlayer === you && s.priority !== opp) {
      step = 2; title = tr('tut.summonTitle');
      if (ui.peek) { glow = 'summon'; tip = tr('tut.summonPeek'); }
      else { glow = 'hand'; tip = tr('tut.summonHand'); }
    } else if (!m.current.setSupport && s.activePlayer === you && s.priority !== opp && legal.some((a) => a.type === 'SET_SUPPORT')) {
      step = 3; title = tr('tut.setTitle');
      if (ui.peek) { glow = 'setSup'; tip = tr('tut.setPeek'); }
      else { glow = 'handSup'; tip = tr('tut.setHand'); }
    } else {
      step = 4; title = tr('tut.noAttackTitle'); glow = 'end';
      tip = tr('tut.noAttackTip');
    }
  } else if (!m.current.responded) {
    step = 5; title = tr('tut.defendTitle');
    tip = tr('tut.defendTip');
    if (responding) glow = 'pass';
  } else if (!m.current.activatedSupport) {
    step = 6; title = tr('tut.actTitle');
    if (s.activePlayer !== you) { tip = tr('tut.actWait'); if (responding) glow = 'pass'; }
    else if (ui.fxOn) { glow = 'fxTarget'; tip = tr('tut.actTarget'); }
    else if (ui.pop || ui.peek) { glow = 'actSup'; tip = tr('tut.actButton'); }
    else { glow = 'boardSup'; tip = tr('tut.actBoard'); }
  } else if (!m.current.attacked) {
    step = 7; title = tr('tut.attackTitle');
    if (s.activePlayer !== you) { tip = tr('tut.attackWait'); if (responding) glow = 'pass'; }
    else if (ui.targeting) { glow = 'target'; tip = tr('tut.attackTarget'); }
    else if (ui.pop || ui.peek) { glow = 'attack'; tip = tr('tut.attackButton'); }
    else { glow = 'attacker'; tip = tr('tut.attackBoard'); }
  } else if (!m.current.exSummoned) {
    step = 8; title = tr('tut.exTitle');
    if (s.activePlayer !== you) { tip = tr('tut.exWait'); if (responding) glow = 'pass'; }
    else if (ui.exOn) { glow = 'exTarget'; tip = tr('tut.exTarget'); }
    else if (ui.peek) { glow = 'summonEx'; tip = tr('tut.exButton'); }
    else { glow = 'handEx'; tip = tr('tut.exHand'); }
  } else if (!m.current.recovered) {
    step = 9; title = tr('duel.recoverChakra');
    if (s.activePlayer !== you) { tip = tr('tut.recWait'); if (responding) glow = 'pass'; }
    else if (ui.pop || ui.peek) { glow = 'recover'; tip = tr('tut.recButton'); }
    else { glow = 'leader'; tip = tr('tut.recBoard'); }
  } else {
    step = TOTAL_STEPS + 1;
  }

  const locked = !hidden && step <= TOTAL_STEPS;
  const lockRef = useRef({ step, ui, locked }); lockRef.current = { step, ui, locked };

  // Swallow taps/drags on anything the current step doesn't ask for (capture phase, before React handlers).
  useEffect(() => {
    const block = (e: Event) => {
      const { step, ui, locked } = lockRef.current;
      const el = e.target as Element | null;
      if (!locked || !el || !el.closest?.('.app.duel') || allowed(step, ui, el)) return;
      e.stopPropagation(); e.preventDefault();
    };
    const types = ['pointerdown', 'pointerup', 'click', 'touchstart'];
    types.forEach((t) => window.addEventListener(t, block, { capture: true, passive: false }));
    return () => types.forEach((t) => window.removeEventListener(t, block, { capture: true }));
  }, []);

  // Glow the instructed target(s) and dim locked controls.
  useEffect(() => {
    const root = document.querySelector('.app.duel');
    if (!root) return;
    root.querySelectorAll('.tut-glow, .tut-lock').forEach((el) => el.classList.remove('tut-glow', 'tut-lock'));
    if (!locked) return;
    const hits = glow === 'keep' ? byTut('.cta-bar .btn', 'keep')
      : glow === 'end' ? byTut('.cta-bar .btn', 'end')
      : glow === 'pass' ? byTut('.cta-bar .btn', 'pass')
      : glow === 'hand' ? q('.hand .card.tut-summonable')
      : glow === 'summon' ? summonBtns()
      : glow === 'handSup' ? q('.hand .card.tut-support-hand')
      : glow === 'setSup' ? setSupBtns()
      : glow === 'boardSup' ? q('.side.you .supports .card.tut-counter')
      : glow === 'actSup' ? actSupBtns()
      : glow === 'fxTarget' ? q('.tgt')
      : glow === 'attack' ? byTut('.pop-btn, .inspector .actions .btn', 'attack')
      : glow === 'attacker' ? q('.side.you .tut-attacker')
      : glow === 'target' ? q('[data-atk-target]')
      : glow === 'handEx' ? q('.hand .card.tut-ex-hand')
      : glow === 'summonEx' ? exBtns()
      : glow === 'exTarget' ? q('.tgt')
      : glow === 'leader' ? q('.center-leader.you .tut-leader-rec')
      : glow === 'recover' ? recBtns()
      : [];
    hits.forEach((el) => el.classList.add('tut-glow'));
    const lockSel = (step === 2 || step === 3 || step === 6 || step === 7 || step === 8 || step === 9) ? '.cta-bar .btn' : step === 1 ? '.cta-bar .btn.ghost' : '';
    if (lockSel) q(lockSel).filter((el) => !el.classList.contains('tut-glow') && !['pass', 'cancel', 'confirm'].includes(el.getAttribute('data-tut') ?? '')).forEach((el) => el.classList.add('tut-lock'));
    if (step === 2) {
      q('.peek-acts .btn, .inspector .actions .btn').filter((el) => !summonBtns().includes(el)).forEach((el) => el.classList.add('tut-lock'));
      q('.hand .card:not(.tut-summonable)').forEach((el) => el.classList.add('tut-lock'));
    }
    if (step === 3) {
      q('.peek-acts .btn, .inspector .actions .btn').filter((el) => !setSupBtns().includes(el)).forEach((el) => el.classList.add('tut-lock'));
      q('.hand .card:not(.tut-support-hand)').forEach((el) => el.classList.add('tut-lock'));
    }
    if (step === 6) q('.pop-btn, .inspector .actions .btn').filter((el) => !actSupBtns().includes(el)).forEach((el) => el.classList.add('tut-lock'));
    if (step === 7) q('.pop-btn, .inspector .actions .btn').filter((el) => el.getAttribute('data-tut') !== 'attack').forEach((el) => el.classList.add('tut-lock'));
    if (step === 8) {
      q('.peek-acts .btn, .inspector .actions .btn').filter((el) => !exBtns().includes(el)).forEach((el) => el.classList.add('tut-lock'));
      q('.hand .card:not(.tut-ex-hand)').forEach((el) => el.classList.add('tut-lock'));
    }
    if (step === 9) q('.pop-btn, .inspector .actions .btn').filter((el) => !recBtns().includes(el)).forEach((el) => el.classList.add('tut-lock'));
  });
  useEffect(() => () => { document.querySelectorAll('.tut-glow, .tut-lock').forEach((el) => el.classList.remove('tut-glow', 'tut-lock')); }, []);

  if (hidden) return null;
  const skip = () => { markTutorialDone(); onSkip(); };
  if (step > TOTAL_STEPS) return (
    <div className="tut-layer">
      <div className="tut-card tut-done" role="dialog" aria-label={tr('tut.completeAria')}>
        <span className="tut-pill">{tr('tut.completePill')}</span>
        <b>{tr('tut.completeTitle')}</b>
        <p>{tr('tut.completeBody')}</p>
        <div className="tut-btns">
          <button type="button" className="btn" onClick={() => { markTutorialDone(); setHidden(true); }}>{tr('tut.keepPlaying')}</button>
          <button type="button" className="btn ghost" onClick={() => { markTutorialDone(); onHome(); }}>{tr('tut.backHome')}</button>
        </div>
      </div>
    </div>
  );
  return (
    <div className="tut-layer">
      <div className="tut-card" role="status" aria-live="polite">
        <div className="tut-top"><span className="tut-pill">{step} / {TOTAL_STEPS}</span>
          <button type="button" className="tut-skip" aria-label={tr('tut.skipAria')} onClick={skip}>{tr('tut.skip')}</button></div>
        <b>{title}</b>
        <p>{tip}</p>
      </div>
    </div>
  );
}
