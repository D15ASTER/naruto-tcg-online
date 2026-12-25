// Dev-only Cut-In VFX Lab (Admin Portal > Card Studio). Previews the v2 tiered cut-in engine on a stage;
// live duels keep the shipped DuelVfxOverlay until the v2 look is approved.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { ArtImg } from './ProtectedArtCanvas';
import { CARDS, getCard, getCardForRuleset, JUMP_FESTA_27_SCAN_IDS, type CardData } from '../../../data/cards';
import { artOf, summonArt, CARD_SKIN_OPTIONS, UNRELEASED_CARDS, useCustomCards, getCutInCrop, cutInCropStyle, CUTIN_DEFAULT } from '../lib/art';
import '../styles/cutin-vfx-lab.css';

type Tier = 'standard' | 'heavy' | 'climax';
const RANK: Record<Tier, number> = { standard: 1, heavy: 2, climax: 3 };
const TIER_MS: Record<Tier, number> = { standard: 740, heavy: 880, climax: 980 };
const QUEUED_STANDARD_MS = 640;
const REDUCED_MS = 380;
const SPARKS: Record<Tier, string> = { standard: '0pt', heavy: '18–22pt', climax: '28–32pt' };
type CutIn = { key: number; word: string; title: string; artId: string; art: string; color: string; mine: boolean; tier: Tier; ms: number };
type Kind = 'summon' | 'attack' | 'ability' | 'leader' | 'ex' | 'jutsu' | 'final';

type Spark = { a: number; v: number; len: number; w: number; delay: number };
type Fx = { x: number; y: number; s: number; t0: number; color: string; ring: boolean; sparks: Spark[] };
const FX_MS = 520;
const CHAKRA: Record<string, string> = { red: '#e23a2e', blue: '#2a7fd6', green: '#3aa64a' };
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

function makeFx(tier: Tier, mine: boolean, color: string, w: number, h: number): Fx {
  const n = tier === 'climax' ? 28 + Math.floor(Math.random() * 5) : 18 + Math.floor(Math.random() * 5);
  const axis = (-6 * Math.PI) / 180 + (mine ? 0 : Math.PI);
  const sparks = Array.from({ length: n }, (_, i): Spark => ({
    a: axis + (i % 2 ? 1 : -1) * rnd(0.04, 0.42) + (Math.random() < 0.18 ? Math.PI : 0),
    v: rnd(0.55, 1.35),
    len: rnd(0.10, 0.26),
    w: rnd(1.4, 3.2),
    delay: rnd(0, 0.08),
  }));
  return { x: w / 2, y: h / 2, s: Math.min(w, 520), t0: performance.now(), color: CHAKRA[color] ?? '#e86a0c', ring: tier === 'climax', sparks };
}

function drawFx(c: CanvasRenderingContext2D, f: Fx, now: number) {
  const t = (now - f.t0) / FX_MS;
  if (f.ring) {
    const e = 1 - Math.pow(1 - Math.min(1, t * 1.6), 3);
    c.strokeStyle = '#fff4d6';
    c.globalAlpha = Math.max(0, 1 - t) * 0.85;
    c.lineWidth = Math.max(1.5, 7 * (1 - t));
    c.beginPath(); c.arc(f.x, f.y, f.s * (0.08 + 0.62 * e), 0, Math.PI * 2); c.stroke();
    c.strokeStyle = '#e86a0c';
    c.globalAlpha = Math.max(0, 1 - t * 1.3) * 0.7;
    c.lineWidth = Math.max(1, 3 * (1 - t));
    c.beginPath(); c.arc(f.x, f.y, f.s * (0.04 + 0.46 * e), 0, Math.PI * 2); c.stroke();
  }
  c.lineCap = 'round';
  for (const p of f.sparks) {
    const lt = (t - p.delay) / (1 - p.delay);
    if (lt <= 0) continue;
    const e = 1 - Math.pow(1 - Math.min(1, lt), 3);
    const head = p.v * f.s * 0.7 * e;
    const tail = Math.max(0, head - p.len * f.s * (1 - lt * 0.6));
    const cx = Math.cos(p.a), cy = Math.sin(p.a);
    c.globalAlpha = Math.max(0, 1 - lt) * 0.95;
    c.strokeStyle = lt < 0.35 ? '#ffffff' : f.color;
    c.lineWidth = p.w * (1 - lt * 0.5);
    c.beginPath();
    c.moveTo(f.x + cx * tail, f.y + cy * tail);
    c.lineTo(f.x + cx * head, f.y + cy * head);
    c.stroke();
  }
  c.globalAlpha = 1;
}

function Slash({ cross }: { cross?: boolean }) {
  const y1 = cross ? -6 : 108, y2 = cross ? 106 : -8;
  return (
    <svg className={'cutin-slash' + (cross ? ' cross' : '')} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <line className="glow" x1="-4" y1={y1} x2="104" y2={y2} pathLength={1} vectorEffect="non-scaling-stroke" />
      <line className="core" x1="-4" y1={y1} x2="104" y2={y2} pathLength={1} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

interface Entry { artId: string; label: string; tag: string; color: string; role: 'LEADER' | 'EX' | 'JUTSU' | null; card?: CardData }
const DOT: Record<string, string> = { red: '#ef4444', blue: '#3b82f6', green: '#22c55e', yellow: '#eab308', purple: '#a855f7' };
const dot = (color: string) => DOT[color] ?? '#94a3b8';
function roleOf(card: CardData | undefined): Entry['role'] {
  if (!card) return null;
  if (card.type === 'leader') return 'LEADER';
  if (card.type === 'ex_character') return 'EX';
  return card.support ? 'JUTSU' : null;
}
/** Same card list as the Cut-In editor: every card, Alt Arts, JF27 scans, unreleased, and custom cards. */
function buildEntries(custom: ReturnType<typeof useCustomCards>): Entry[] {
  const out = new Map<string, Entry>();
  const add = (artId: string, card: CardData | undefined, label: string, tag: string) => {
    if (card && !out.has(artId)) out.set(artId, { artId, label, tag, color: card.color ?? 'none', role: roleOf(card), card });
  };
  for (const c of UNRELEASED_CARDS) add(c.id, c, c.name.en || c.id, 'Unreleased');
  for (const c of CARDS) add(c.id, c, c.name.en || c.id, '');
  for (const [base, alts] of Object.entries(CARD_SKIN_OPTIONS)) for (const v of alts) { const card = getCard(v) ?? getCard(base); add(v, card, card?.name.en || base, 'Alt Art'); }
  for (const id of JUMP_FESTA_27_SCAN_IDS) { const card = getCardForRuleset(id, 'jumpfesta27'); add(id + '-JF27', card, card?.name.en || id, "Jump Festa '27"); }
  for (const cc of custom) {
    if (!out.has(cc.id)) out.set(cc.id, { artId: cc.id, label: cc.name, tag: cc.cardType === 'summon' ? 'Custom Summon' : 'Custom Chakra', color: 'none', role: null });
  }
  return [...out.values()];
}

const thumb = (artId: string) => artOf(artId) ?? summonArt(artId);

function RolePill({ role }: { role: Entry['role'] }) {
  return role ? <span className={'civ-role civ-role--' + role.toLowerCase()}>{role}</span> : null;
}

export function CutInVfxLab() {
  const customCards = useCustomCards();
  const entries = useMemo(() => buildEntries(customCards), [customCards]);
  const [selId, setSelId] = useState('N-004'); // Naruto Uzumaki (Rasengan) so every trigger reads well immediately
  const sel = entries.find((e) => e.artId === selId) ?? entries[0];
  const [mine, setMine] = useState(true);
  const [reducedPref, setReducedPref] = useState(false);
  const [sysReduced, setSysReduced] = useState(() => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const reduced = reducedPref || sysReduced;
  const [picker, setPicker] = useState(false);
  const [query, setQuery] = useState('');
  const [cut, setCut] = useState<CutIn | null>(null);
  const [last, setLast] = useState<CutIn | null>(null);

  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const fx = useRef<Fx[]>([]);
  const raf = useRef(0);
  const current = useRef<CutIn | null>(null);
  const queued = useRef<CutIn | null>(null);
  const timers = useRef(new Set<number>());
  const seq = useRef(0);
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;

  useEffect(() => {
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setSysReduced(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  const later = (fn: () => void, ms: number) => {
    const id = window.setTimeout(() => { timers.current.delete(id); fn(); }, ms);
    timers.current.add(id);
  };

  function show(item: CutIn, wasQueued: boolean) {
    const ms = reducedRef.current ? REDUCED_MS : wasQueued && item.tier === 'standard' ? QUEUED_STANDARD_MS : TIER_MS[item.tier];
    const next = { ...item, ms, key: ++seq.current };
    current.current = next;
    setCut(next);
    setLast(next);
  }
  function offer(item: CutIn) {
    const cur = current.current;
    if (!cur) { show(item, false); return; }
    if (RANK[item.tier] > RANK[cur.tier]) { show(item, false); return; } // hype moment preempts a lower tier
    const q = queued.current;
    if (!q || RANK[item.tier] >= RANK[q.tier]) queued.current = item;
  }

  function fire(kind: Kind) {
    if (!sel) return;
    const name = sel.label;
    const card = sel.card;
    const jutsu = card?.support?.name.en || 'Rasengan';
    const isJutsu = !card || card.type === 'character' || card.type === 'ex_character';
    const spec: Record<Kind, { word: string; title: string; tier: Tier }> = {
      summon: { word: 'SUMMON', title: name, tier: 'standard' },
      attack: { word: 'ATTACK', title: name, tier: 'standard' },
      ability: { word: 'ABILITY', title: name, tier: 'standard' },
      leader: { word: 'LEADER EFFECT', title: name, tier: 'standard' },
      ex: { word: 'EX SUMMON', title: name, tier: 'heavy' },
      jutsu: { word: isJutsu ? 'JUTSU' : 'SUPPORT', title: jutsu, tier: 'heavy' },
      final: { word: 'FINAL ATTACK', title: name, tier: 'climax' },
    };
    const d = spec[kind];
    offer({ key: 0, word: d.word, title: d.title, artId: sel.artId, art: thumb(sel.artId) ?? '', color: sel.color, mine, tier: d.tier, ms: TIER_MS[d.tier] });
  }
  function preemptTest() {
    fire('summon');
    later(() => fire(sel?.card?.support ? 'jutsu' : 'ex'), 220);
  }

  function sizeCanvas() {
    const cv = canvas.current, st = stage.current;
    if (!cv || !st) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(st.clientWidth * dpr); cv.height = Math.round(st.clientHeight * dpr);
  }
  function frame(now: number) {
    const cv = canvas.current, st = stage.current, c = cv?.getContext('2d');
    raf.current = 0;
    if (!cv || !st || !c) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = st.clientWidth, h = st.clientHeight;
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
    fx.current = fx.current.filter((f) => now - f.t0 < FX_MS);
    for (const f of fx.current) drawFx(c, f, now);
    if (fx.current.length) raf.current = requestAnimationFrame(frame);
  }

  useEffect(() => {
    sizeCanvas();
    const ro = new ResizeObserver(sizeCanvas);
    if (stage.current) ro.observe(stage.current);
    const pending = timers.current;
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf.current);
      raf.current = 0;
      for (const id of pending) clearTimeout(id);
      pending.clear();
    };
  }, []);

  useEffect(() => {
    if (!cut) return;
    const t = window.setTimeout(() => {
      const q = queued.current;
      queued.current = null;
      if (q) show(q, true);
      else { current.current = null; setCut(null); }
    }, cut.ms);
    let spark = 0;
    if (!reduced && cut.tier !== 'standard') {
      spark = window.setTimeout(() => {
        const st = stage.current;
        if (!st) return;
        fx.current.push(makeFx(cut.tier, cut.mine, cut.color, st.clientWidth, st.clientHeight));
        if (!raf.current) raf.current = requestAnimationFrame(frame);
      }, cut.tier === 'climax' ? 200 : 180);
    }
    return () => { clearTimeout(t); clearTimeout(spark); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cut, reduced]);

  useEffect(() => {
    if (!picker) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setPicker(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [picker]);

  const crop = cut ? getCutInCrop(cut.artId) : null;
  const shown = cut ?? last;
  const readout = shown
    ? shown.tier.toUpperCase() + ' · ' + shown.ms + 'ms · ' + (reduced ? 'fade' : 'spring') + ' · ' + (reduced ? '0pt' : SPARKS[shown.tier])
    : 'READY · pick a trigger';
  const q = query.trim().toLowerCase();
  const list = entries.filter((e) => !q || e.label.toLowerCase().includes(q) || e.artId.toLowerCase().includes(q) || e.tag.toLowerCase().includes(q));
  const selCrop = sel ? getCutInCrop(sel.artId) : null;

  return (
    <div className="civ-root">
      <header className="civ-header">
        <h3>Cut-In VFX Lab</h3>
        <span className="civ-dev">DEV</span>
      </header>

      <div className="civ-stage" ref={stage}>
        <canvas ref={canvas} className="civ-canvas" aria-hidden="true" />
        {cut && (
          <div className="cutin-layer" aria-hidden="true">
            {cut.tier === 'climax' && !reduced && <div key={'scrim' + cut.key} className="cutin-scrim" style={{ animationDuration: cut.ms + 'ms', ['--cut-ms' as string]: cut.ms + 'ms' }} />}
            <div key={cut.key} className={'cutin cutin-live tier-' + cut.tier + ' cutin-' + cut.color + (cut.mine ? '' : ' theirs') + (reduced ? ' cutin-reduced' : '')}
              style={{ ...cutInCropStyle(crop ?? CUTIN_DEFAULT), animationDuration: cut.ms + 'ms', ['--cut-ms' as string]: cut.ms + 'ms' } as CSSProperties}>
              <ArtImg artId={crop?.imageUrl ? undefined : cut.artId} src={crop?.imageUrl ?? cut.art} alt="" draggable={false} style={cutInCropStyle(crop ?? CUTIN_DEFAULT)} />
              {cut.tier !== 'standard' && !reduced && <Slash />}
              {cut.tier === 'climax' && !reduced && <Slash cross />}
              {!reduced && <i className="cutin-razor" />}
              {!reduced && cut.tier !== 'standard' && <i className="cutin-lines2" />}
              {!reduced && cut.tier !== 'standard' && <i className="cutin-flash" />}
              <div className="cutin-copy">
                <span className="cutin-eyebrow">{cut.word}</span>
                {cut.title && <strong className="cutin-title">{cut.title}</strong>}
              </div>
            </div>
          </div>
        )}
        <div className="civ-readout" data-active={cut ? 'true' : 'false'} aria-live="polite">{readout}</div>
      </div>

      <div className="civ-controls">
        <button type="button" className="civ-card-trigger" onClick={() => { setQuery(''); setPicker(true); }} aria-haspopup="dialog">
          <span className="civ-thumb">{sel && <ArtImg artId={selCrop?.imageUrl ? undefined : sel.artId} src={selCrop?.imageUrl ?? thumb(sel.artId)} alt="" />}</span>
          <span className="civ-card-name">{sel?.label ?? 'Pick a card'}</span>
          {sel && <i className="civ-dot" style={{ background: dot(sel.color) }} />}
          <RolePill role={sel?.role ?? null} />
          <span className="civ-chev" aria-hidden="true">⌄</span>
        </button>

        <div className="civ-playback-row">
          <div className="civ-seg" role="group" aria-label="Side">
            <button type="button" aria-pressed={mine} onClick={() => setMine(true)}>Your Side</button>
            <button type="button" aria-pressed={!mine} onClick={() => setMine(false)}>Opponent</button>
          </div>
          <button type="button" className="civ-reduced" aria-pressed={reducedPref} onClick={() => setReducedPref((v) => !v)}>
            Reduced Motion <small>380ms</small>
          </button>
        </div>

        <section>
          <div className="civ-tier-label"><span>Standard</span><span>740ms</span></div>
          <div className="civ-grid-2">
            <button type="button" className="civ-btn" onClick={() => fire('summon')}>Summon</button>
            <button type="button" className="civ-btn" onClick={() => fire('attack')}>Attack</button>
            <button type="button" className="civ-btn" onClick={() => fire('ability')}>Ability</button>
            <button type="button" className="civ-btn" onClick={() => fire('leader')}>Leader Effect</button>
          </div>
        </section>
        <section>
          <div className="civ-tier-label"><span>Heavy</span><span>880ms</span></div>
          <div className="civ-grid-2">
            <button type="button" className="civ-btn civ-btn--heavy" onClick={() => fire('ex')}>EX Summon</button>
            <button type="button" className="civ-btn civ-btn--heavy" onClick={() => fire('jutsu')}>Jutsu / Support</button>
          </div>
        </section>
        <section>
          <div className="civ-tier-label"><span>Climax</span><span>980ms</span></div>
          <button type="button" className="civ-btn civ-btn--climax" onClick={() => fire('final')}>Final Attack</button>
        </section>
        <button type="button" className="civ-btn civ-btn--utility" onClick={preemptTest}>Queue Preempt Test · Std → Heavy (+220ms)</button>
      </div>

      {picker && createPortal(
        <div className="civ-modal-back" onClick={() => setPicker(false)}>
          <div className="civ-modal" role="dialog" aria-modal="true" aria-label="Pick a card" onClick={(e) => e.stopPropagation()}>
            <div className="civ-modal-head">
              <input className="civ-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search card name or ID…" autoFocus />
              <button type="button" className="civ-modal-x" aria-label="Close card picker" onClick={() => setPicker(false)}>✕</button>
            </div>
            <div className="civ-list">
              {list.map((e) => (
                <button type="button" key={e.artId} className={'civ-list-row' + (e.artId === sel?.artId ? ' on' : '')} onClick={() => { setSelId(e.artId); setPicker(false); }}>
                  <span className="civ-thumb"><ArtImg src={thumb(e.artId)} alt="" loading="lazy" /></span>
                  <span className="civ-card-name">{e.label}<small>{e.artId}{e.tag ? ' · ' + e.tag : ''}</small></span>
                  <i className="civ-dot" style={{ background: dot(e.color) }} />
                  <RolePill role={e.role} />
                </button>
              ))}
              {list.length === 0 && <p className="civ-empty">No cards match.</p>}
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
