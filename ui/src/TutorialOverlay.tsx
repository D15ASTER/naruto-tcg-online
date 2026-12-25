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
const byText = (sel: string, t: string) => q(sel).filter((el) => el.textContent?.trim().startsWith(t));
const summonBtns = () => byText('.peek-acts .btn, .inspector .actions .btn', 'Summon').filter((el) => !el.textContent?.includes('EX'));
const setSupBtns = () => byText('.peek-acts .btn, .inspector .actions .btn', 'Set Support');
const actSupBtns = () => byText('.pop-btn, .inspector .actions .btn', 'Activate Effect').concat(byText('.pop-btn, .inspector .actions .btn', 'Play Support'));
const exBtns = () => byText('.peek-acts .btn, .inspector .actions .btn', 'EX Summon');
const recBtns = () => byText('.pop-btn, .inspector .actions .btn', 'Recover Chakra').concat(byText('.pop-btn, .inspector .actions .btn', 'Recovery'));

/** Strict guided lock: which tapped elements are allowed on steps 1–9 (everything else is swallowed). */
function allowed(step: number, ui: TutUi, el: Element): boolean {
  const hit = (sel: string) => !!el.closest(sel);
  const btn = (t: string) => byText('.cta-bar .btn', t).some((b) => b.contains(el));
  if (hit('.tut-card, .scrim .sheet, .scrim .inspector:not(:has(.actions)), .pause-menu')) return true;
  switch (step) {
    case 1: return btn('Keep');
    case 2: return summonBtns().some((b) => b.contains(el)) || (!ui.peek && hit('.hand .card.tut-summonable')) || hit('.peek-dismiss');
    case 3: return setSupBtns().some((b) => b.contains(el)) || (!ui.peek && hit('.hand .card.tut-support-hand')) || hit('.peek-dismiss');
    case 4: return btn('End Turn');
    case 5: return btn('Pass') || hit('.side.you .supports .card.tut-counter') || actSupBtns().some((b) => b.contains(el)) || hit('.pop-dismiss, .fx-targeting .tgt');
    case 6:
      if (ui.fxOn) return hit('.tgt') || btn('Confirm') || btn('Cancel');
      if (ui.pop || ui.peek) return actSupBtns().some((b) => b.contains(el)) || hit('.pop-dismiss, .scrim');
      return hit('.side.you .supports .card.tut-counter') || btn('Pass');
    case 7:
      if (ui.targeting) return hit('[data-atk-target]') || btn('Cancel');
      if (ui.pop) return byText('.pop-btn', 'Attack').some((b) => b.contains(el)) || hit('.pop-dismiss');
      if (ui.peek) return byText('.inspector .actions .btn', 'Attack').some((b) => b.contains(el)) || hit('.scrim');
      return hit('.side.you .tut-attacker') || btn('Pass');
    case 8:
      if (ui.exOn) return hit('.tgt') || btn('Cancel');
      if (ui.peek) return exBtns().some((b) => b.contains(el)) || hit('.peek-dismiss, .scrim');
      return hit('.hand .card.tut-ex-hand') || btn('Pass');
    case 9:
      if (ui.pop || ui.peek) return recBtns().some((b) => b.contains(el)) || hit('.pop-dismiss, .scrim');
      return hit('.center-leader.you .tut-leader-rec') || btn('Pass');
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
    step = 1; title = 'Your Opening Hand'; glow = 'keep';
    tip = 'Goal: drop the enemy Leader from ' + (s.players[opp].maxLife ?? 20) + ' Life to 0. Tap Keep This Hand to start with these cards.';
  } else if (!m.current.ended && s.turn <= 1) {
    if (!m.current.summoned && s.activePlayer === you && s.priority !== opp) {
      step = 2; title = 'Summon a Character';
      if (ui.peek) { glow = 'summon'; tip = 'Tap Summon to place this Character on your battlefield. Normal Summons cost no Chakra (1 per turn).'; }
      else { glow = 'hand'; tip = 'Normal Summons cost no Chakra: you get 1 per turn. Tap a glowing Character in your hand to summon it.'; }
    } else if (!m.current.setSupport && s.activePlayer === you && s.priority !== opp && legal.some((a) => a.type === 'SET_SUPPORT')) {
      step = 3; title = 'Set a Support';
      if (ui.peek) { glow = 'setSup'; tip = 'Tap Set Support to place Choji face-down in your Support zone. You can trigger it later for 1 Chakra.'; }
      else { glow = 'handSup'; tip = 'Cards with Support skills can be set face-down for free. Tap glowing Choji in your hand to set it.'; }
    } else {
      step = 4; title = 'Turn 1: No Attacks Yet'; glow = 'end';
      tip = 'Neither player can attack on turns 1–2, and a Character usually can’t attack the turn it was summoned. Tap End Turn.';
    }
  } else if (!m.current.responded) {
    step = 5; title = 'Defending';
    tip = 'There is no blocking in this game. On your opponent’s turn, respond with a set Support or Pass to move on.';
    if (responding) glow = 'pass';
  } else if (!m.current.activatedSupport) {
    step = 6; title = 'Activate Your Support';
    if (s.activePlayer !== you) { tip = 'Wait for your turn to trigger your Support.'; if (responding) glow = 'pass'; }
    else if (ui.fxOn) { glow = 'fxTarget'; tip = 'Tap your glowing Character to double its Power to 10+ and summon Choji!'; }
    else if (ui.pop || ui.peek) { glow = 'actSup'; tip = 'Tap Activate Effect to pay 1 Chakra and trigger Expansion Jutsu.'; }
    else { glow = 'boardSup'; tip = 'Tap your glowing set Support on the field to pay 1 Chakra, summon Choji, and double your Character’s Power.'; }
  } else if (!m.current.attacked) {
    step = 7; title = 'Attack!';
    if (s.activePlayer !== you) { tip = 'Wait for your turn to attack.'; if (responding) glow = 'pass'; }
    else if (ui.targeting) { glow = 'target'; tip = 'Tap a glowing target: the enemy Leader, or a rested enemy Character.'; }
    else if (ui.pop || ui.peek) { glow = 'attack'; tip = 'Tap Attack, then choose a target.'; }
    else { glow = 'attacker'; tip = 'Your boosted Character is ready! Tap your glowing Character on the field and attack the enemy Leader.'; }
  } else if (!m.current.exSummoned) {
    step = 8; title = 'EX Summon!';
    if (s.activePlayer !== you) { tip = 'Wait for your turn to EX Summon.'; if (responding) glow = 'pass'; }
    else if (ui.exOn) { glow = 'exTarget'; tip = 'Tap your glowing 10+ Power Character to trash it as Gamabunta’s Summon Requirement.'; }
    else if (ui.peek) { glow = 'summonEx'; tip = 'Tap EX Summon, then pick your 10+ Power Character on the field to sacrifice.'; }
    else { glow = 'handEx'; tip = 'EX Ninjas enter by trashing required Characters. Tap glowing Gamabunta in your hand to EX Summon!'; }
  } else if (!m.current.recovered) {
    step = 9; title = 'Recover Chakra';
    if (s.activePlayer !== you) { tip = 'Wait for your turn to Recover Chakra.'; if (responding) glow = 'pass'; }
    else if (ui.pop || ui.peek) { glow = 'recover'; tip = 'Tap Recover Chakra to flip your spent Chakra face-up again.'; }
    else { glow = 'leader'; tip = 'Chakra never refills on its own! From turn 2, tap your standing Leader and use Recover Chakra.'; }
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
    const hits = glow === 'keep' ? byText('.cta-bar .btn', 'Keep')
      : glow === 'end' ? byText('.cta-bar .btn', 'End Turn')
      : glow === 'pass' ? byText('.cta-bar .btn', 'Pass')
      : glow === 'hand' ? q('.hand .card.tut-summonable')
      : glow === 'summon' ? summonBtns()
      : glow === 'handSup' ? q('.hand .card.tut-support-hand')
      : glow === 'setSup' ? setSupBtns()
      : glow === 'boardSup' ? q('.side.you .supports .card.tut-counter')
      : glow === 'actSup' ? actSupBtns()
      : glow === 'fxTarget' ? q('.tgt')
      : glow === 'attack' ? byText('.pop-btn, .inspector .actions .btn', 'Attack')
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
    if (lockSel) q(lockSel).filter((el) => !el.classList.contains('tut-glow') && !['Pass', 'Cancel', 'Confirm'].some((k) => el.textContent?.trim().startsWith(k))).forEach((el) => el.classList.add('tut-lock'));
    if (step === 2) {
      q('.peek-acts .btn, .inspector .actions .btn').filter((el) => !summonBtns().includes(el)).forEach((el) => el.classList.add('tut-lock'));
      q('.hand .card:not(.tut-summonable)').forEach((el) => el.classList.add('tut-lock'));
    }
    if (step === 3) {
      q('.peek-acts .btn, .inspector .actions .btn').filter((el) => !setSupBtns().includes(el)).forEach((el) => el.classList.add('tut-lock'));
      q('.hand .card:not(.tut-support-hand)').forEach((el) => el.classList.add('tut-lock'));
    }
    if (step === 6) q('.pop-btn, .inspector .actions .btn').filter((el) => !actSupBtns().includes(el)).forEach((el) => el.classList.add('tut-lock'));
    if (step === 7) q('.pop-btn, .inspector .actions .btn').filter((el) => !el.textContent?.trim().startsWith('Attack')).forEach((el) => el.classList.add('tut-lock'));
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
      <div className="tut-card tut-done" role="dialog" aria-label="Tutorial Complete">
        <span className="tut-pill">Complete</span>
        <b>Tutorial Complete!</b>
        <p>You’ve mastered Normal Summons, Support triggers, Attacks, EX Summons, and Chakra Recovery. Finish this duel or head back to Home!</p>
        <div className="tut-btns">
          <button type="button" className="btn" onClick={() => { markTutorialDone(); setHidden(true); }}>Keep Playing</button>
          <button type="button" className="btn ghost" onClick={() => { markTutorialDone(); onHome(); }}>Back to Home</button>
        </div>
      </div>
    </div>
  );
  return (
    <div className="tut-layer">
      <div className="tut-card" role="status" aria-live="polite">
        <div className="tut-top"><span className="tut-pill">{step} / {TOTAL_STEPS}</span>
          <button type="button" className="tut-skip" aria-label="Skip tutorial" onClick={skip}>Skip ×</button></div>
        <b>{title}</b>
        <p>{tip}</p>
      </div>
    </div>
  );
}
