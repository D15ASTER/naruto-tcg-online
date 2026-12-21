// Duel VFX: play/attack card-art cut-in banner + procedural summon smoke poof. Pure UI; reads engine events only.
import { useEffect, useRef, useState } from 'react';
import { characterDamage, type GameState, type PlayerId } from '../../../engine';
import { getCard } from '../../../data/cards';
import '../duel-vfx.css';

export type CutIn = { key: number; word: string; art: string; color: string; mine: boolean };
type Puff = { a: number; d: number; r: number; delay: number; lobes: number; rot: number; spin: number };
type Mote = { a: number; v: number; r: number; drift: number };
type Burst = { x: number; y: number; s: number; t0: number; puffs: Puff[]; motes: Mote[] };
const SMOKE_MS = 950;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

function makeBurst(x: number, y: number, s: number): Burst {
  const ring = (n: number, d: number, r: number, delay: number) => Array.from({ length: n }, (_, i): Puff => ({
    a: (i / n) * Math.PI * 2 + rnd(-0.2, 0.2), d: rnd(d * 0.85, d * 1.15), r: rnd(r * 0.8, r * 1.2),
    delay: delay + rnd(0, 0.06), lobes: 7 + Math.floor(Math.random() * 3), rot: rnd(0, 6.3), spin: rnd(-0.6, 0.6) }));
  const core = Array.from({ length: 5 }, (_, i): Puff => ({ a: rnd(0, 6.3), d: i ? rnd(0.1, 0.3) : 0, r: rnd(0.5, 0.66),
    delay: 0, lobes: 8, rot: rnd(0, 6.3), spin: rnd(-0.4, 0.4) }));
  const motes = Array.from({ length: 20 }, (): Mote => ({ a: rnd(-Math.PI, 0), v: rnd(0.8, 1.8), r: rnd(0.025, 0.06), drift: rnd(-0.3, 0.3) }));
  return { x, y, s, t0: performance.now(), puffs: [...core, ...ring(11, 0.8, 0.46, 0.04), ...ring(8, 1.3, 0.36, 0.16)], motes };
}

function drawPuff(c: CanvasRenderingContext2D, p: Puff, b: Burst, t: number) {
  const lt = (t - p.delay) / (1 - p.delay);
  if (lt <= 0) return;
  const e = 1 - Math.pow(1 - Math.min(1, lt * 1.6), 3); // fast burst, then drift
  const dist = p.d * b.s * e, fade = lt < 0.55 ? 1 : 1 - (lt - 0.55) / 0.45;
  const x = b.x + Math.cos(p.a) * dist, y = b.y + Math.sin(p.a) * dist - lt * b.s * 0.18;
  const r = p.r * b.s * (0.35 + 0.65 * e) * (1 + lt * 0.25);
  c.save(); c.translate(x, y); c.rotate(p.rot + p.spin * lt); c.globalAlpha = Math.max(0, fade) * 0.95;
  c.beginPath();
  for (let i = 0; i < p.lobes; i++) { // scalloped cloud: quadratic lobe arcs around the rim
    const a0 = (i / p.lobes) * Math.PI * 2, a1 = ((i + 1) / p.lobes) * Math.PI * 2, am = (a0 + a1) / 2;
    if (!i) c.moveTo(Math.cos(a0) * r * 0.78, Math.sin(a0) * r * 0.78);
    c.quadraticCurveTo(Math.cos(am) * r * 1.28, Math.sin(am) * r * 1.28, Math.cos(a1) * r * 0.78, Math.sin(a1) * r * 0.78);
  }
  c.closePath();
  const g = c.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r * 1.15);
  g.addColorStop(0, '#fffdf6'); g.addColorStop(0.65, '#eceae4'); g.addColorStop(1, '#c8cdd6');
  c.fillStyle = g; c.fill();
  c.strokeStyle = 'rgba(120,126,140,.35)'; c.lineWidth = Math.max(1, r * 0.05); c.stroke();
  c.beginPath(); c.arc(r * 0.05, r * 0.1, r * 0.42, Math.PI * 0.15, Math.PI * 1.05); // inner anime curl shadow
  c.strokeStyle = 'rgba(140,146,160,.45)'; c.lineWidth = Math.max(1, r * 0.09); c.stroke();
  c.beginPath(); c.arc(-r * 0.08, -r * 0.08, r * 0.62, Math.PI * 1.05, Math.PI * 1.7); // top-left rim highlight
  c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = Math.max(1, r * 0.08); c.stroke();
  c.restore();
}

function drawBurst(c: CanvasRenderingContext2D, b: Burst, t: number) {
  for (const p of b.puffs) drawPuff(c, p, b, t);
  for (const m of b.motes) {
    const k = Math.min(1, t * 1.1); if (t > 0.9) c.globalAlpha = (1 - t) / 0.1; else c.globalAlpha = 0.9;
    c.fillStyle = t < 0.4 ? '#fff6d8' : '#d9dde5';
    c.beginPath(); c.arc(b.x + Math.cos(m.a) * m.v * b.s * k + m.drift * b.s * t, b.y + Math.sin(m.a) * m.v * b.s * k - t * b.s * 0.3 + t * t * b.s * 0.5, m.r * b.s * (1 - t * 0.5), 0, Math.PI * 2); c.fill();
  }
  c.globalAlpha = 1;
}

export function DuelVfxOverlay({ s, you, reduced, artFor }:
  { s: GameState; you: PlayerId; reduced: boolean; artFor: (cardId: string, owner: PlayerId) => string }) {
  const [cut, setCut] = useState<CutIn | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const bursts = useRef<Burst[]>([]);
  const raf = useRef(0);
  const seen = useRef<GameState | null>(null);

  useEffect(() => {
    const prev = seen.current; seen.current = s;
    if (reduced || !prev || prev === s) return;
    const onField = (st: GameState) => new Set(Object.values(st.players).flatMap((p) => p.characters.flatMap((c) => (c ? [c.uid] : []))));
    const before = onField(prev);

    // Summon smoke + pop-in for every Character that newly entered either field.
    for (const p of Object.values(s.players)) for (const ch of p.characters) {
      if (!ch || before.has(ch.uid)) continue;
      const el = document.querySelector<HTMLElement>('[data-instance-id="' + CSS.escape(ch.uid) + '"]');
      if (!el) continue;
      el.classList.remove('summon-pop'); void el.offsetWidth; el.classList.add('summon-pop');
      setTimeout(() => el.classList.remove('summon-pop'), 480);
      const r = el.getBoundingClientRect();
      bursts.current.push(makeBurst(r.left + r.width / 2, r.top + r.height / 2, Math.max(r.width, r.height * 0.72)));
    }
    if (bursts.current.length && !raf.current) raf.current = requestAnimationFrame(frame);

    // Cut-in: last qualifying event of this update wins (no backlog).
    let next: CutIn | null = null;
    for (const e of s.events) {
      if (!e.cardId || e.player === 'system') continue;
      let word = '';
      if (e.type === 'summon' && !e.detail?.startsWith('negated')) word = 'SUMMON';
      else if (e.type === 'ex_summon') word = 'EX SUMMON';
      else if (e.type === 'support_activated') word = 'SUPPORT';
      else if (e.type === 'leader_effect' && e.detail !== 'putBack') word = 'EFFECT';
      else if (e.type === 'character_ability') word = 'EFFECT';
      else if (e.type === 'attack_declared') {
        word = 'ATTACK';
        const pa = s.pendingAttack;
        if (e.detail === 'leader' && pa && pa.attacker === e.player) {
          const me = s.players[pa.attacker];
          const atk = pa.attackerKind === 'leader' ? null : me.characters.find((c) => c?.uid === pa.attackerUid);
          const dmg = pa.attackerKind === 'leader' ? getCard(me.leaderId)?.stats.damage ?? 0 : atk ? characterDamage(atk) : 0;
          if (dmg >= s.players[pa.attacker === 'p1' ? 'p2' : 'p1'].life) word = 'FINAL ATTACK';
        }
      }
      if (word) next = { key: e.seq, word, art: artFor(e.cardId, e.player), color: getCard(e.cardId)?.color ?? 'none', mine: e.player === you };
    }
    if (next) setCut(next);
  }, [s, reduced]);

  function frame(now: number) {
    const cv = canvas.current, c = cv?.getContext('2d');
    raf.current = 0;
    if (!cv || !c) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (cv.width !== Math.round(innerWidth * dpr) || cv.height !== Math.round(innerHeight * dpr)) {
      cv.width = Math.round(innerWidth * dpr); cv.height = Math.round(innerHeight * dpr);
    }
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, innerWidth, innerHeight);
    bursts.current = bursts.current.filter((b) => now - b.t0 < SMOKE_MS);
    for (const b of bursts.current) drawBurst(c, b, (now - b.t0) / SMOKE_MS);
    if (bursts.current.length) raf.current = requestAnimationFrame(frame);
  }
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  useEffect(() => { if (!cut) return; const t = setTimeout(() => setCut(null), 740); return () => clearTimeout(t); }, [cut]);

  return <>
    <canvas ref={canvas} className="smoke-canvas" aria-hidden="true" />
    {cut && !reduced && (
      <div key={cut.key} className={'cutin cutin-' + cut.color + (cut.mine ? '' : ' theirs')} aria-hidden="true">
        <img src={cut.art} alt="" draggable={false} />
        <b>{cut.word}</b>
      </div>
    )}
  </>;
}
