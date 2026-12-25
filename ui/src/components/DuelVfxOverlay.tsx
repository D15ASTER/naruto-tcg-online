// Duel VFX: play/attack card-art cut-in banner + procedural summon smoke poof. Pure UI; reads engine events only.
import { useEffect, useRef, useState } from 'react';
import { ArtImg } from './ProtectedArtCanvas';
import { characterDamage, type GameState, type PlayerId } from '../../../engine';
import { getCard } from '../../../data/cards';
import { getCutInCrop, cutInCropStyle, CUTIN_DEFAULT } from '../lib/art';
import '../duel-vfx.css';

export type CutIn = { key: number; word: string; art: string; artId: string; color: string; mine: boolean };
type Lobe = { a: number; r: number; peak: number };
type Puff = { a: number; d: number; r: number; delay: number; rot: number; spin: number; lobes: Lobe[]; layer: 0 | 1 | 2; swirl: number };
type Mote = { a: number; v: number; r: number; drift: number };
type Burst = { x: number; y: number; s: number; t0: number; puffs: Puff[]; motes: Mote[] };
const SMOKE_MS = 1050;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

function makeLobes(n: number): Lobe[] {
  const step = (Math.PI * 2) / n;
  return Array.from({ length: n }, (_, i) => ({
    a: i * step + rnd(-step * 0.14, step * 0.14),
    r: rnd(0.84, 0.96),
    peak: rnd(1.06, 1.26),
  }));
}

function makeBurst(x: number, y: number, s: number): Burst {
  const mk = (n: number, d0: number, d1: number, r0: number, r1: number, delay: number, layer: 0 | 1 | 2): Puff[] =>
    Array.from({ length: n }, (_, i) => ({
      a: (i / n) * Math.PI * 2 + rnd(-0.22, 0.22),
      d: rnd(d0, d1),
      r: rnd(r0, r1),
      delay: delay + rnd(0, 0.05),
      rot: rnd(0, Math.PI * 2),
      spin: rnd(-0.45, 0.45),
      lobes: makeLobes(5 + Math.floor(Math.random() * 3)),
      layer,
      swirl: Math.random() < 0.5 ? 1 : -1,
    }));
  // Back outer billow -> main dense ring -> fast-clearing center puffs so the card peeks through
  const puffs = [
    ...mk(10, 0.72, 1.02, 0.34, 0.46, 0.08, 0),
    ...mk(12, 0.44, 0.74, 0.42, 0.58, 0.02, 1),
    ...mk(5, 0.05, 0.24, 0.46, 0.60, 0, 2),
  ];
  const motes = Array.from({ length: 16 }, (): Mote => ({
    a: rnd(0, Math.PI * 2), v: rnd(0.65, 1.25), r: rnd(0.022, 0.048), drift: rnd(-0.2, 0.2),
  }));
  return { x, y, s, t0: performance.now(), puffs, motes };
}

function drawPuff(c: CanvasRenderingContext2D, p: Puff, b: Burst, t: number) {
  const lt = (t - p.delay) / (1 - p.delay);
  if (lt <= 0) return;
  const e = 1 - Math.pow(1 - Math.min(1, lt * 1.75), 3);
  const fadeStart = p.layer === 2 ? 0.22 : p.layer === 0 ? 0.48 : 0.56;
  const fade = lt < fadeStart ? Math.min(1, lt * 6) : Math.max(0, 1 - (lt - fadeStart) / (1 - fadeStart));
  if (fade <= 0.01) return;

  const dist = p.d * b.s * (0.28 + 0.72 * e);
  const x = b.x + Math.cos(p.a) * dist;
  const y = b.y + Math.sin(p.a) * dist - lt * b.s * 0.14;
  const r = p.r * b.s * (0.42 + 0.58 * e) * (1 + lt * 0.18);

  c.save();
  c.translate(x, y);
  c.rotate(p.rot + p.spin * lt);
  c.globalAlpha = fade * (p.layer === 0 ? 0.9 : 0.97);

  // Organic asymmetric anime cloud silhouette (shallow valleys, wide billowing domes)
  const L = p.lobes, n = L.length;
  c.beginPath();
  for (let i = 0; i < n; i++) {
    const a0 = L[i].a, r0 = L[i].r * r;
    const nxt = L[(i + 1) % n];
    const a1 = i === n - 1 ? nxt.a + Math.PI * 2 : nxt.a;
    const r1 = nxt.r * r;
    const am = (a0 + a1) * 0.5;
    const span = (a1 - a0) * 0.34;
    const pk = L[i].peak * r;
    if (!i) c.moveTo(Math.cos(a0) * r0, Math.sin(a0) * r0);
    c.bezierCurveTo(
      Math.cos(am - span) * pk, Math.sin(am - span) * pk,
      Math.cos(am + span) * pk, Math.sin(am + span) * pk,
      Math.cos(a1) * r1, Math.sin(a1) * r1,
    );
  }
  c.closePath();

  // Soft warm-white to warm-taupe volumetric shading (top-left lit)
  const g = c.createRadialGradient(-r * 0.32, -r * 0.36, r * 0.08, r * 0.12, r * 0.16, r * 1.18);
  if (p.layer === 0) {
    g.addColorStop(0, "#f9f7f2");
    g.addColorStop(0.58, "#e6e1d8");
    g.addColorStop(1, "#bfb8ad");
  } else {
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.55, "#f3f0ea");
    g.addColorStop(0.84, "#dcd6cc");
    g.addColorStop(1, "#c2bbb0");
  }
  c.fillStyle = g;
  c.fill();

  // Subtle warm-gray manga cloud edge
  c.strokeStyle = "rgba(138, 130, 120, 0.42)";
  c.lineWidth = Math.max(1, r * 0.038);
  c.stroke();

  // Tapered anime smoke swirl crescent inside the cloud (not a uniform C-arc)
  c.save();
  c.scale(p.swirl, 1);
  c.beginPath();
  c.moveTo(-r * 0.34, r * 0.24);
  c.bezierCurveTo(-r * 0.05, r * 0.52, r * 0.44, r * 0.34, r * 0.34, -r * 0.06);
  c.bezierCurveTo(r * 0.28, -r * 0.26, r * 0.04, -r * 0.24, r * 0.04, -r * 0.08);
  c.bezierCurveTo(r * 0.20, -r * 0.10, r * 0.22, r * 0.14, r * 0.02, r * 0.22);
  c.bezierCurveTo(-r * 0.14, r * 0.28, -r * 0.26, r * 0.20, -r * 0.34, r * 0.24);
  c.closePath();
  c.fillStyle = "rgba(176, 168, 156, 0.38)";
  c.fill();
  c.restore();

  // Soft top-left highlight bloom
  const hl = c.createRadialGradient(-r * 0.36, -r * 0.38, 0, -r * 0.36, -r * 0.38, r * 0.55);
  hl.addColorStop(0, "rgba(255, 255, 255, 0.85)");
  hl.addColorStop(1, "rgba(255, 255, 255, 0)");
  c.fillStyle = hl;
  c.beginPath();
  c.arc(-r * 0.36, -r * 0.38, r * 0.55, 0, Math.PI * 2);
  c.fill();

  c.restore();
}

function drawBurst(c: CanvasRenderingContext2D, b: Burst, t: number) {
  for (const p of b.puffs) drawPuff(c, p, b, t);
  for (const m of b.motes) {
    const k = Math.min(1, t * 1.25);
    c.globalAlpha = t > 0.78 ? Math.max(0, (1 - t) / 0.22) * 0.75 : 0.75;
    c.fillStyle = t < 0.35 ? "#fff9ec" : "#e3dfd6";
    c.beginPath();
    c.arc(
      b.x + Math.cos(m.a) * m.v * b.s * k + m.drift * b.s * t,
      b.y + Math.sin(m.a) * m.v * b.s * k - t * b.s * 0.22,
      m.r * b.s * (1 - t * 0.45),
      0,
      Math.PI * 2,
    );
    c.fill();
  }
  c.globalAlpha = 1;
}

export function DuelVfxOverlay({ s, you, reduced, artFor }:
  { s: GameState; you: PlayerId; reduced: boolean; artFor: (cardId: string, owner: PlayerId) => { src: string; artId: string } }) {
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
      if (word) next = { key: e.seq, word, art: artFor(e.cardId, e.player).src, artId: artFor(e.cardId, e.player).artId, color: getCard(e.cardId)?.color ?? 'none', mine: e.player === you };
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
        {(() => { const crop = getCutInCrop(cut.artId); return <ArtImg artId={crop?.imageUrl ? undefined : cut.artId} src={crop?.imageUrl ?? cut.art} alt="" draggable={false} style={cutInCropStyle(crop ?? CUTIN_DEFAULT)} />; })()}
        <b>{cut.word}</b>
      </div>
    )}
  </>;
}
