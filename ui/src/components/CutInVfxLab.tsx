// Dev-only Cut-In VFX Lab (Admin Portal > Card Studio).
// Mounts the 7-archetype CutInStage engine inside Art Director's Liquid Glass lab shell;
// live duels keep DuelVfxOverlay untouched until Collin approves the new archetypes.
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArtImg } from './ProtectedArtCanvas';
import { CARDS, getCard, getCardForRuleset, JUMP_FESTA_27_SCAN_IDS, type CardData } from '../../../data/cards';
import { artOf, summonArt, CARD_SKIN_OPTIONS, UNRELEASED_CARDS, useCustomCards, getCutInCrop } from '../lib/art';
import { CutInStage } from '../vfx/CutInStage';
import {
  ACTION_SPECS,
  REDUCED_CUTIN_MS,
  TIER_RANK,
  type CutInAction,
  type CutInPayload,
} from '../vfx/cutInTypes';
import '../styles/cutin-vfx-lab.css';

interface Entry {
  artId: string;
  label: string;
  tag: string;
  color: string;
  role: 'LEADER' | 'EX' | 'JUTSU' | null;
  card?: CardData;
}

const DOT: Record<string, string> = {
  red: '#ef4444',
  blue: '#3b82f6',
  green: '#22c55e',
  yellow: '#eab308',
  purple: '#a855f7',
};
const dot = (color: string) => DOT[color] ?? '#94a3b8';

function roleOf(card: CardData | undefined): Entry['role'] {
  if (!card) return null;
  if (card.type === 'leader') return 'LEADER';
  if (card.type === 'ex_character') return 'EX';
  return card.support ? 'JUTSU' : null;
}

function buildEntries(custom: ReturnType<typeof useCustomCards>): Entry[] {
  const out = new Map<string, Entry>();
  const add = (artId: string, card: CardData | undefined, label: string, tag: string) => {
    if (card && !out.has(artId)) out.set(artId, { artId, label, tag, color: card.color ?? 'none', role: roleOf(card), card });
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

const thumb = (artId: string) => artOf(artId) ?? summonArt(artId);

function RolePill({ role }: { role: Entry['role'] }) {
  return role ? <span className={'civ-role civ-role--' + role.toLowerCase()}>{role}</span> : null;
}

export function CutInVfxLab({ verifyPausedAt }: { verifyPausedAt?: number } = {}) {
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
  const [picker, setPicker] = useState(false);
  const [query, setQuery] = useState('');
  const [cut, setCut] = useState<CutInPayload | null>(null);
  const [last, setLast] = useState<CutInPayload | null>(null);

  const current = useRef<CutInPayload | null>(null);
  const queued = useRef<CutInPayload | null>(null);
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

  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const id of pending) clearTimeout(id);
      pending.clear();
    };
  }, []);

  const later = (fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timers.current.delete(id);
      fn();
    }, ms);
    timers.current.add(id);
  };

  function show(next: CutInPayload, fromQueue: boolean) {
    const spec = ACTION_SPECS[next.action];
    const ms = reducedRef.current ? REDUCED_CUTIN_MS : fromQueue ? spec.queuedMs : spec.ms;
    const active: CutInPayload = { ...next, key: ++seq.current, ms };
    current.current = active;
    setCut(active);
    setLast(active);
  }

  function offer(next: CutInPayload) {
    const cur = current.current;
    if (!cur) {
      show(next, false);
      return;
    }
    if (TIER_RANK[next.tier] > TIER_RANK[cur.tier]) {
      queued.current = null;
      show(next, false);
      return;
    }
    queued.current = next;
  }

  function fire(action: CutInAction) {
    if (!sel) return;
    const spec = ACTION_SPECS[action];
    const name = sel.label;
    const jutsuTitle = sel.card?.support?.name?.en || name;
    const isJutsu = Boolean(sel.card?.support?.name?.en);
    const label = action === 'jutsu' ? (isJutsu ? 'JUTSU' : 'SUPPORT') : spec.defaultLabel;
    const title = action === 'jutsu' ? jutsuTitle : name;
    offer({
      key: 0,
      action,
      label,
      title,
      artId: sel.artId,
      art: thumb(sel.artId) ?? '',
      color: sel.color,
      mine,
      tier: spec.tier,
      ms: spec.ms,
      seed: 1337 + seq.current * 97,
    });
  }

  function preemptTest() {
    fire('summon');
    later(() => fire(sel?.card?.support ? 'jutsu' : 'ex_summon'), 220);
  }

  useEffect(() => {
    if (!cut || typeof verifyPausedAt === 'number') return;
    const t = window.setTimeout(() => {
      const q = queued.current;
      queued.current = null;
      if (q) show(q, true);
      else {
        current.current = null;
        setCut(null);
      }
    }, cut.ms);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cut, verifyPausedAt]);

  useEffect(() => {
    if (!picker) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPicker(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [picker]);

  const shown = cut ?? last;
  const readout = shown
    ? `${shown.label} · ${shown.ms}ms · ${reduced ? 'Reduced Fade' : ACTION_SPECS[shown.action].motif}`
    : 'READY · pick any of the 7 archetypes';
  const q = query.trim().toLowerCase();
  const list = entries.filter(
    (e) =>
      !q ||
      e.label.toLowerCase().includes(q) ||
      e.artId.toLowerCase().includes(q) ||
      e.tag.toLowerCase().includes(q),
  );
  const selCrop = sel ? getCutInCrop(sel.artId) : null;

  return (
    <div className="civ-root">
      <header className="civ-header">
        <h3>Cut-In VFX Lab</h3>
        <span className="civ-dev">DEV</span>
      </header>

      <div className="civ-stage">
        <CutInStage cut={cut} reduced={reduced} pausedAt={verifyPausedAt} />
        <div className="civ-readout" data-active={cut ? 'true' : 'false'} aria-live="polite">
          {readout}
        </div>
      </div>

      <div className="civ-controls">
        <button
          type="button"
          className="civ-card-trigger"
          onClick={() => {
            setQuery('');
            setPicker(true);
          }}
          aria-haspopup="dialog"
        >
          <span className="civ-thumb">
            {sel && <ArtImg artId={selCrop?.imageUrl ? undefined : sel.artId} src={selCrop?.imageUrl ?? thumb(sel.artId)} alt="" />}
          </span>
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
          <button
            type="button"
            className="civ-reduced"
            aria-pressed={reducedPref}
            onClick={() => setReducedPref((v) => !v)}
          >
            Reduced Motion <small>380ms</small>
          </button>
        </div>

        <section>
          <div className="civ-tier-label"><span>Standard Archetypes</span><span>680–860ms</span></div>
          <div className="civ-grid-2">
            <button type="button" className="civ-btn" data-action="summon" onClick={() => fire('summon')}>Summon</button>
            <button type="button" className="civ-btn" data-action="attack" onClick={() => fire('attack')}>Attack</button>
            <button type="button" className="civ-btn" data-action="ability" onClick={() => fire('ability')}>Ability</button>
            <button type="button" className="civ-btn" data-action="leader" onClick={() => fire('leader')}>Leader Effect</button>
          </div>
        </section>

        <section>
          <div className="civ-tier-label"><span>Heavy Archetypes</span><span>900–960ms</span></div>
          <div className="civ-grid-2">
            <button type="button" className="civ-btn civ-btn--heavy" data-action="ex_summon" onClick={() => fire('ex_summon')}>EX Summon</button>
            <button type="button" className="civ-btn civ-btn--heavy" data-action="jutsu" onClick={() => fire('jutsu')}>Jutsu / Support</button>
          </div>
        </section>

        <section>
          <div className="civ-tier-label"><span>Climax Archetype</span><span>1120ms</span></div>
          <button type="button" className="civ-btn civ-btn--climax" data-action="final_attack" onClick={() => fire('final_attack')}>Final Attack</button>
        </section>

        <button type="button" className="civ-btn civ-btn--utility" onClick={preemptTest}>
          Queue Preempt Test · Std → Heavy (+220ms)
        </button>
      </div>

      {picker &&
        createPortal(
          <div className="civ-modal-back" onClick={() => setPicker(false)}>
            <div className="civ-modal" role="dialog" aria-modal="true" aria-label="Pick a card" onClick={(e) => e.stopPropagation()}>
              <div className="civ-modal-head">
                <input
                  className="civ-search"
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search card name or ID…"
                  autoFocus
                />
                <button type="button" className="civ-modal-x" aria-label="Close card picker" onClick={() => setPicker(false)}>✕</button>
              </div>
              <div className="civ-list">
                {list.map((e) => (
                  <button
                    type="button"
                    key={e.artId}
                    className={'civ-list-row' + (e.artId === sel?.artId ? ' on' : '')}
                    onClick={() => {
                      setSelId(e.artId);
                      setPicker(false);
                    }}
                  >
                    <span className="civ-thumb"><ArtImg src={thumb(e.artId)} alt="" loading="lazy" /></span>
                    <span className="civ-card-name">
                      {e.label}
                      <small>{e.artId}{e.tag ? ' · ' + e.tag : ''}</small>
                    </span>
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
