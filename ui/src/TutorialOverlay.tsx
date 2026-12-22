import { useEffect, useRef, useState } from 'react';
import type { GameState, PlayerId } from '../../engine';

export const TUTORIAL_KEY = 'naruto_tcg_tutorial_done_v1';
/** Seed 1, Team 10 (Naruto) vs The Taka (Sasuke), player first: opening hand Sakura, Naruto, Boruto + 2 EX, all Characters. */
export const TUTORIAL_SEED = 1;
export const markTutorialDone = () => { try { localStorage.setItem(TUTORIAL_KEY, '1'); } catch { /* private mode */ } };
export const tutorialDone = () => { try { return localStorage.getItem(TUTORIAL_KEY) === '1'; } catch { return false; } };

type Glow = 'keep' | 'hand' | 'summon' | 'end' | 'pass' | 'support' | 'attacker' | 'attack' | 'target' | null;
export interface TutUi { peek: boolean; pop: boolean; targeting: boolean }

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

  const me = (p: PlayerId | null | undefined) => p === you;
  let step = 6, title = '', tip = '', glow: Glow = null;
  const responding = s.step === 'counter' && s.priority === you && !s.winner;
  if (s.winner) { step = 6; }
  else if (me(s.awaitingMulligan)) {
    step = 1; title = 'Your Opening Hand'; glow = 'keep';
    tip = 'Goal: drop the enemy Leader from ' + (s.players[opp].maxLife ?? 20) + ' Life to 0. Keep this hand, or Mulligan once to shuffle it back and draw 5 new cards.';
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
    else if (ui.pop) { glow = 'attack'; tip = 'Tap Attack, then choose a target.'; }
    else { glow = 'attacker'; tip = 'From turn 3 you can attack. Tap your standing Character (or Leader), tap Attack, then tap the enemy Leader to deal damage.'; }
  } else { step = 6; }

  // Apply the pulsing glow to live targets; re-run every render so it follows DOM swaps.
  useEffect(() => {
    const root = document.querySelector('.app.duel');
    if (!root) return;
    root.querySelectorAll('.tut-glow').forEach((el) => el.classList.remove('tut-glow'));
    if (hidden || !glow) return;
    const q = (sel: string) => [...root.querySelectorAll(sel)];
    const byText = (sel: string, t: string) => q(sel).filter((el) => el.textContent?.trim().startsWith(t));
    const hits = glow === 'keep' ? byText('.cta-bar .btn', 'Keep')
      : glow === 'end' ? byText('.cta-bar .btn', 'End Turn')
      : glow === 'pass' ? byText('.cta-bar .btn', 'Pass')
      : glow === 'hand' ? q('.hand .card.legal')
      : glow === 'summon' ? byText('.peek-acts .btn, .inspector .actions .btn', 'Summon').filter((el) => !el.textContent?.includes('EX'))
      : glow === 'attack' ? byText('.pop-btn', 'Attack')
      : glow === 'attacker' ? q('.side.you .char .card.legal, .center-leader.you .leader.legal')
      : glow === 'target' ? q('[data-atk-target]')
      : [];
    hits.forEach((el) => el.classList.add('tut-glow'));
  });
  useEffect(() => () => { document.querySelectorAll('.tut-glow').forEach((el) => el.classList.remove('tut-glow')); }, []);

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
