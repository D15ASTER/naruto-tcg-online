import { useEffect, useRef, useState } from 'react';
import type { GameState, PlayerId } from '../../engine';

export const TUTORIAL_KEY = 'naruto_tcg_tutorial_done_v1';
/** Seed 1, Team 10 (Naruto) vs The Taka (Sasuke), player first: opening hand Sakura, Naruto, Boruto + 2 EX, all Characters. */
export const TUTORIAL_SEED = 1;
export const markTutorialDone = () => { try { localStorage.setItem(TUTORIAL_KEY, '1'); } catch { /* private mode */ } };
export const tutorialDone = () => { try { return localStorage.getItem(TUTORIAL_KEY) === '1'; } catch { return false; } };

type Glow = 'keep' | 'hand' | 'summon' | 'end' | 'pass' | 'attacker' | 'attack' | 'target' | null;
export interface TutUi { peek: boolean; pop: boolean; targeting: boolean }

const q = (sel: string) => [...document.querySelectorAll<HTMLElement>('.app.duel ' + sel)];
const byText = (sel: string, t: string) => q(sel).filter((el) => el.textContent?.trim().startsWith(t));
const summonBtns = () => byText('.peek-acts .btn, .inspector .actions .btn', 'Summon').filter((el) => !el.textContent?.includes('EX'));

/** Strict guided lock: which tapped elements are allowed on steps 1–5 (everything else is swallowed). */
function allowed(step: number, ui: TutUi, el: Element): boolean {
  const hit = (sel: string) => !!el.closest(sel);
  const btn = (t: string) => byText('.cta-bar .btn', t).some((b) => b.contains(el));
  if (hit('.tut-card, .scrim .sheet, .scrim .inspector:not(:has(.actions)), .pause-menu')) return true; // coach, AI-forced choices, read-only views
  switch (step) {
    case 1: return btn('Keep');
    case 2: return summonBtns().some((b) => b.contains(el)) || (!ui.peek && hit('.hand .card.tut-summonable')) || hit('.peek-dismiss');
    case 3: return btn('End Turn');
    case 4: return btn('Pass') || hit('.side.you .supports .card.tut-counter') || byText('.popover .pop-btn, .inspector .actions .btn', 'Activate').some((b) => b.contains(el)) || hit('.pop-dismiss, .fx-targeting .tgt');
    case 5:
      if (ui.targeting) return hit('[data-atk-target]') || btn('Cancel');
      if (ui.pop) return byText('.pop-btn', 'Attack').some((b) => b.contains(el)) || hit('.pop-dismiss');
      if (ui.peek) return byText('.inspector .actions .btn', 'Attack').some((b) => b.contains(el)) || hit('.scrim');
      return hit('.side.you .tut-attacker, .center-leader.you .tut-attacker') || btn('Pass'); // Pass: response window during the opponent's turn
    default: return true;
  }
}

/** State-driven coach: picks the step from live game state + sticky milestones, so extra plays never deadlock it. */
export function TutorialOverlay({ s, you, ui, onSkip, onHome }: { s: GameState; you: PlayerId; ui: TutUi; onSkip: () => void; onHome: () => void }) {
  const opp: PlayerId = you === 'p1' ? 'p2' : 'p1';
  const m = useRef({ summoned: false, ended: false, responded: false, attacked: false });
  const [, bump] = useState(0);
  const [hidden, setHidden] = useState(false);
  const mine = s.players[you];
  if (mine.characters.some(Boolean) || mine.summonRested) m.current.summoned = true;
  if (s.turn >= 2) m.current.ended = true;
  if (s.turn >= 3) m.current.responded = true;
  if (s.players[opp].life < (s.players[opp].maxLife ?? 20) || [...mine.characters, ...s.players[opp].characters].some((c) => c && c.damage > 0)
    || s.events.some((e) => e.type === 'attack_declared' && e.player === you)) m.current.attacked = true;
  // Re-evaluate highlights after the DOM updates for this state.
  useEffect(() => { const t = requestAnimationFrame(() => bump((n) => n + 1)); return () => cancelAnimationFrame(t); }, [s, ui.peek, ui.pop, ui.targeting]);

  let step = 6, title = '', tip = '', glow: Glow = null;
  const responding = s.step === 'counter' && s.priority === you && !s.winner;
  if (s.winner) { step = 6; }
  else if (s.awaitingMulligan === you) {
    step = 1; title = 'Your Opening Hand'; glow = 'keep';
    tip = 'Goal: drop the enemy Leader from ' + (s.players[opp].maxLife ?? 20) + ' Life to 0. Tap Keep This Hand to start with these cards.';
  } else if (!m.current.ended && s.turn <= 1) {
    if (!m.current.summoned && s.activePlayer === you && s.priority !== opp) {
      step = 2; title = 'Summon a Character';
      if (ui.peek) { glow = 'summon'; tip = 'Tap Summon to put this Character on your battlefield. Normal Summons cost no Chakra (1 per turn).'; }
      else { glow = 'hand'; tip = 'Normal Summons cost no Chakra: you get 1 per turn. Tap a glowing Character in your hand to summon it.'; }
    } else {
      step = 3; title = 'Turn 1: No Attacks Yet'; glow = 'end';
      tip = 'Neither player can attack on turns 1–2, and a Character usually can’t attack the turn it was summoned. Tap End Turn when you’re done.';
    }
  } else if (!m.current.responded) {
    step = 4; title = 'Defending';
    tip = 'There is no blocking in this game. When the opponent attacks, respond with a Support you set face-down earlier, or Pass and take the hit. Hits on your Leader cost Life.';
    if (responding) glow = 'pass';
  } else if (!m.current.attacked) {
    step = 5; title = 'Attack!';
    if (s.activePlayer !== you) { tip = 'Watch the opponent’s turn. On your next turn, attack with your Characters and Leader.'; if (responding) glow = 'pass'; }
    else if (ui.targeting) { glow = 'target'; tip = 'Tap a glowing target: the enemy Leader, or an enemy Character that is rested.'; }
    else if (ui.pop || ui.peek) { glow = 'attack'; tip = 'Tap Attack, then choose a target.'; }
    else { glow = 'attacker'; tip = 'From turn 3 you can attack. Tap your standing Character (or Leader), tap Attack, then tap the enemy Leader to deal damage.'; }
  } else { step = 6; }
  const locked = !hidden && step < 6;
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

  // Glow the instructed target(s) and dim locked controls; re-run every render so it follows DOM swaps.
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
      : glow === 'attack' ? byText('.pop-btn, .inspector .actions .btn', 'Attack')
      : glow === 'attacker' ? q('.side.you .tut-attacker, .center-leader.you .tut-attacker')
      : glow === 'target' ? q('[data-atk-target]')
      : [];
    hits.forEach((el) => el.classList.add('tut-glow'));
    const lockSel = step === 2 || step === 5 ? '.cta-bar .btn' : step === 1 ? '.cta-bar .btn.ghost' : '';
    if (lockSel) q(lockSel).filter((el) => !el.classList.contains('tut-glow') && !(step === 5 && el.textContent?.trim() === 'Pass')).forEach((el) => el.classList.add('tut-lock'));
    if (step === 2) q('.peek-acts .btn, .inspector .actions .btn').filter((el) => !summonBtns().includes(el)).forEach((el) => el.classList.add('tut-lock'));
    if (step === 2) q('.hand .card:not(.tut-summonable)').forEach((el) => el.classList.add('tut-lock'));
    if (step === 5) q('.pop-btn, .inspector .actions .btn').filter((el) => !el.textContent?.trim().startsWith('Attack')).forEach((el) => el.classList.add('tut-lock'));
  });
  useEffect(() => () => { document.querySelectorAll('.tut-glow, .tut-lock').forEach((el) => el.classList.remove('tut-glow', 'tut-lock')); }, []);

  if (hidden) return null;
  const skip = () => { markTutorialDone(); onSkip(); };
  if (step === 6) return (
    <div className="tut-layer">
      <div className="tut-card tut-done" role="dialog" aria-label="Tutorial Complete">
        <span className="tut-pill">6 / 6</span>
        <b>Tutorial Complete!</b>
        <p>Supports: set them face-down, or play from hand on your turn, then pay Chakra to activate. Counter Supports answer enemy attacks.</p>
        <p>EX Summons: trash the Characters listed in the EX card’s Summon Requirements to bring out a boss Ninja.</p>
        <p>Chakra never refills on its own. From turn 2, tap your Leader and use Recover Chakra.</p>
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
        <div className="tut-top"><span className="tut-pill">{step} / 6</span>
          <button type="button" className="tut-skip" aria-label="Skip tutorial" onClick={skip}>Skip ×</button></div>
        <b>{title}</b>
        <p>{tip}</p>
      </div>
    </div>
  );
}
