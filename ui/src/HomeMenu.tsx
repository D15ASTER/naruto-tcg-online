import { useState, type PointerEvent } from 'react';
import { CARDS, requireCard, type CardData } from '../../data/cards';
import { STARTER_DECKS } from '../../data/starter-decks';
import { artOf, summonArt, SUMMON_ALTS, DEFAULT_COSMETICS, type Cosmetics } from './lib/art';

export interface DuelSetup { you: string; ai: string }
type View = 'main' | 'decks' | 'gallery' | 'cosmetics' | 'rules';
const isFoil = (c: CardData) => c.type === 'ex_character' || ['L', 'SR', 'R'].includes(c.rarity ?? '');
const fmt = (f: string) => (f === 'standard' ? 'Standard · 50' : 'Classic · 30');
const tilt = (e: PointerEvent<HTMLElement>) => {
  const r = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--mx', ((e.clientX - r.left) / r.width) * 100 + '%');
  e.currentTarget.style.setProperty('--my', ((e.clientY - r.top) / r.height) * 100 + '%');
};

export function HomeMenu({ setup, canResume, cosmetics, onCosmetics, onStart, onResume }:
  { setup: DuelSetup; canResume: boolean; cosmetics: Cosmetics; onCosmetics: (c: Cosmetics) => void; onStart: (o: DuelSetup) => void; onResume: () => void }) {
  const [view, setView] = useState<View>('main');
  const [modal, setModal] = useState<'setup' | 'settings' | null>(null);
  const [inspect, setInspect] = useState<CardData | null>(null);
  const deck = STARTER_DECKS.find((d) => d.key === setup.you) ?? STARTER_DECKS[0];
  const leader = requireCard(deck.leaderId);

  return (
    <div className="app"><main className="frame home">
      {view === 'main' ? <>
        <header className="hm-head">
          <h1>NARUTO TCG <small>SIMULATOR</small></h1>
          <button type="button" className="hm-gear" aria-label="Settings" onClick={() => setModal('settings')}>⚙</button>
        </header>
        <section className="hm-banner" style={{ backgroundImage: `linear-gradient(90deg, rgba(11,14,20,.96) 30%, rgba(11,14,20,.35)), url(${artOf(leader.id)})` }}>
          <small>{leader.color} Leader</small>
          <h2>{leader.name.en}</h2>
          <p>{deck.name} <em>{fmt(deck.format)}</em></p>
        </section>
        <div className="hm-cta">
          <button type="button" className="hm-solo" onClick={() => setModal('setup')}>⚔ Solo Duel</button>
          {canResume && <button type="button" className="hm-resume" onClick={onResume}>▶ Resume Duel · Turn in progress</button>}
        </div>
        <nav className="hm-grid" aria-label="Menu">
          {([['decks', 'Deck Builder', 'Inspect the 6 starter decks'], ['gallery', 'Card Gallery', 'Browse all ' + CARDS.length + ' cards'],
            ['cosmetics', 'Cosmetics', 'Summon & Chakra card art'], ['rules', 'Rules & Guide', 'Quick-reference cheat sheet']] as const).map(([v, t, d]) => (
            <button type="button" key={v} className={'hm-tile t-' + v} onClick={() => setView(v)}><b>{t}</b><small>{d}</small></button>
          ))}
        </nav>
      </> : <>
        <header className="hm-head sub">
          <button type="button" className="hm-back" onClick={() => setView('main')}>‹ Home</button>
          <h1>{{ decks: 'Deck Builder', gallery: 'Card Gallery', cosmetics: 'Cosmetics', rules: 'Rules & Guide' }[view]}</h1>
        </header>
        <div className="hm-scroll">
          {view === 'decks' && <DeckBuilder />}
          {view === 'gallery' && <Gallery onInspect={setInspect} />}
          {view === 'cosmetics' && <CosmeticsPicker value={cosmetics} onChange={onCosmetics} />}
          {view === 'rules' && <Rules />}
        </div>
      </>}

      {modal === 'setup' && <SetupSheet setup={setup} onStart={onStart} onClose={() => setModal(null)} />}
      {modal === 'settings' && (
        <div className="scrim hm-scrim" onClick={() => setModal(null)}>
          <div className="hm-sheet" role="dialog" aria-label="Settings" onClick={(e) => e.stopPropagation()}>
            <h3>Settings</h3>
            <div className="hm-kv"><span>Summon art</span><b>{cosmetics.summon}</b></div>
            <div className="hm-kv"><span>Chakra art</span><b>{cosmetics.chakra}</b></div>
            <button type="button" className="btn ghost" onClick={() => onCosmetics(DEFAULT_COSMETICS)}>Reset Cosmetics</button>
            <div className="hm-kv"><span>Version</span><b>0.1.0 · Home draft</b></div>
            <button type="button" className="btn" onClick={() => setModal(null)}>Close</button>
          </div>
        </div>
      )}
      {inspect && <CardInspector card={inspect} onClose={() => setInspect(null)} />}
    </main></div>
  );
}

function DeckPicker({ value, onPick, label, only }: { value: string; onPick: (k: string) => void; label: string; only?: string }) {
  return (
    <div className="decks" role="radiogroup" aria-label={label}>
      {STARTER_DECKS.filter((d) => !only || d.format === only).map((d) => (
        <button type="button" role="radio" aria-checked={value === d.key} key={d.key} className={'deck ' + (value === d.key ? 'on' : '')} onClick={() => onPick(d.key)}>
          <img src={artOf(d.leaderId)} alt="" /><span>{d.name}<small>{fmt(d.format)} · {requireCard(d.leaderId).name.en}</small></span>
        </button>
      ))}
    </div>
  );
}

function SetupSheet({ setup, onStart, onClose }: { setup: DuelSetup; onStart: (o: DuelSetup) => void; onClose: () => void }) {
  const [o, setO] = useState(setup);
  const [mode, setMode] = useState<'auto' | 'standard' | 'classic'>('auto');
  const fmtOf = (k: string) => STARTER_DECKS.find((d) => d.key === k)!.format;
  const youFmt = fmtOf(o.you);
  const match = mode === 'auto' ? youFmt : mode;
  const pickYou = (you: string) => setO({ you, ai: mode !== 'auto' || fmtOf(o.ai) === fmtOf(you) ? o.ai : STARTER_DECKS.find((d) => d.format === fmtOf(you) && d.key !== you)!.key });
  const pickMode = (m: typeof mode) => {
    setMode(m);
    const f = m === 'auto' ? youFmt : m;
    if (fmtOf(o.ai) !== f) setO({ ...o, ai: STARTER_DECKS.find((d) => d.format === f && d.key !== o.you)?.key ?? STARTER_DECKS.find((d) => d.format === f)!.key });
  };
  return (
    <div className="scrim hm-scrim" onClick={onClose}>
      <div className="hm-sheet tall" role="dialog" aria-label="Solo Duel setup" onClick={(e) => e.stopPropagation()}>
        <h3>Solo Duel Setup</h3>
        <label>Your deck</label>
        <DeckPicker label="Your deck" value={o.you} onPick={pickYou} />
        <label>Opponent deck (AI)</label>
        <DeckPicker label="Opponent deck" value={o.ai} onPick={(ai) => setO({ ...o, ai })} only={match} />
        <label>Format</label>
        <div className="hm-chips">
          <button type="button" className={'hm-chip ' + (mode === 'auto' ? 'on' : '')} onClick={() => pickMode('auto')}>Auto ({youFmt})</button>
          {(['standard', 'classic'] as const).map((f) => (
            <button type="button" key={f} className={'hm-chip ' + (mode === f ? 'on' : '')} onClick={() => pickMode(f)}>{f}</button>
          ))}
        </div>
        {youFmt !== fmtOf(o.ai) && <p className="hm-note">⚠ Cross-format match: The duel runs under your deck's {youFmt} rules.</p>}
        <button type="button" className="btn hm-start" onClick={() => onStart(o)}>Start Duel</button>
        <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
      </div>
    </div>
  );
}

function DeckBuilder() {
  const [open, setOpen] = useState<string | null>(STARTER_DECKS[0].key);
  return (
    <>
      <p className="hm-banner-note">Custom Deck Editing — Coming in Phase 3</p>
      {STARTER_DECKS.map((d) => {
        const total = Object.values(d.counts).reduce((a, b) => a + b, 0);
        return (
          <section key={d.key} className="hm-deck">
            <button type="button" className={'deck ' + (open === d.key ? 'on' : '')} aria-expanded={open === d.key} onClick={() => setOpen(open === d.key ? null : d.key)}>
              <img src={artOf(d.leaderId)} alt="" /><span>{d.name}<small>{fmt(d.format)} · Leader: {requireCard(d.leaderId).name.en}</small></span><i>{open === d.key ? '▾' : '▸'}</i>
            </button>
            {open === d.key && (
              <ul className="hm-list">
                <li className="lead"><img src={artOf(d.leaderId)} alt="" /><span>{requireCard(d.leaderId).name.en} <small>Leader</small></span><b>×1</b></li>
                {Object.entries(d.counts).map(([id, n]) => {
                  const c = requireCard(id);
                  return <li key={id}><img src={artOf(id)} alt="" /><span>{c.name.en} <small>{id} · {c.type.replace('_', ' ')}</small></span><b>×{n}</b></li>;
                })}
                <li className="tot"><span>Main deck</span><b>{total} cards</b></li>
              </ul>
            )}
          </section>
        );
      })}
    </>
  );
}

const TYPES = [['all', 'All'], ['leader', 'Leader'], ['character', 'Character'], ['ex', 'EX'], ['sample', 'Sample'], ['resource', 'Resource']] as const;
function Gallery({ onInspect }: { onInspect: (c: CardData) => void }) {
  const [type, setType] = useState<(typeof TYPES)[number][0]>('all');
  const [color, setColor] = useState<'all' | 'red' | 'blue' | 'green'>('all');
  const list = CARDS.filter((c) =>
    (color === 'all' || c.color === color) &&
    (type === 'all' || (type === 'ex' ? c.type === 'ex_character' : type === 'sample' ? c.category === 'sample' : type === 'resource' ? c.category === 'resource'
      : type === 'character' ? c.type === 'character' && c.category !== 'sample' : c.type === type)));
  return (
    <>
      <div className="hm-chips">{TYPES.map(([k, t]) => <button type="button" key={k} className={'hm-chip ' + (type === k ? 'on' : '')} onClick={() => setType(k)}>{t}</button>)}</div>
      <div className="hm-chips">{(['all', 'red', 'blue', 'green'] as const).map((k) => <button type="button" key={k} className={'hm-chip c-' + k + ' ' + (color === k ? 'on' : '')} onClick={() => setColor(k)}>{k}</button>)}</div>
      <p className="hm-count">{list.length} cards</p>
      <div className="hm-gallery">
        {list.map((c) => (
          <button type="button" key={c.id} className={'card ' + (isFoil(c) ? 'foil' : '')} onClick={() => onInspect(c)} aria-label={c.name.en ?? c.id}>
            <img src={artOf(c.id)} alt="" loading="lazy" />
          </button>
        ))}
      </div>
      {list.length === 0 && <p className="hm-note">No cards match these filters.</p>}
    </>
  );
}

function CardInspector({ card, onClose }: { card: CardData; onClose: () => void }) {
  return (
    <div className="scrim hm-full" onClick={onClose}>
      <div className="inspector" role="dialog" aria-label={card.name.en ?? ''} onClick={(e) => e.stopPropagation()}>
        <div className={'insp-art ' + (isFoil(card) ? 'foil' : '')} onPointerMove={tilt}>
          <img src={artOf(card.id)} alt={card.name.en ?? ''} />
        </div>
        <div className="insp-body">
          <div className="insp-meta">{card.id} · {card.type.replace('_', ' ')}{card.rarity ? ' · ' + card.rarity : ''}{card.color ? ' · ' + card.color : ''}</div>
          <h2>{card.name.en}</h2>
          <div className="insp-stats">
            {(['power', 'damage', 'health', 'life'] as const).map((k) => card.stats[k] != null && <span key={k} className={k}><small>{k}</small>{card.stats[k]}</span>)}
          </div>
          {card.traits.length > 0 && <div className="traits">{card.traits.join(' · ')}</div>}
          {card.skills.map((sk, i) => <p key={i}>{sk.labels.length > 0 && <b>{sk.labels.join(' · ')} </b>}{sk.text.en}</p>)}
          {card.support && <p className="support"><b>Support · {card.support.cost} Chakra · {card.support.timing} </b>{card.support.text.en}</p>}
          <button type="button" className="btn ghost" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}

function CosmeticsPicker({ value, onChange }: { value: Cosmetics; onChange: (c: Cosmetics) => void }) {
  const summons = ['S-001', ...CARDS.filter((c) => c.type === 'summon' && c.id !== 'S-001').map((c) => c.id), ...SUMMON_ALTS];
  const chakras = CARDS.filter((c) => c.type === 'chakra').map((c) => c.id);
  const row = (title: string, ids: string[], key: keyof Cosmetics, src: (id: string) => string | undefined) => (
    <section className="hm-cosm">
      <h3>{title}</h3>
      <div className="hm-gallery">
        {ids.map((id) => (
          <button type="button" key={id} className={'hm-pick ' + (value[key] === id ? 'on' : '')} aria-pressed={value[key] === id} onClick={() => onChange({ ...value, [key]: id })}>
            <span className="card"><img src={src(id)} alt="" loading="lazy" /></span><small>{id}{value[key] === id ? ' ✓' : ''}</small>
          </button>
        ))}
      </div>
    </section>
  );
  return (
    <>
      <p className="hm-note">Your picks apply to your Chakra and Summon cards on the battlefield and are saved on this device.</p>
      {row('Summon Card Art', summons, 'summon', summonArt)}
      {row('Chakra Card Art', chakras, 'chakra', artOf)}
      <button type="button" className="btn ghost" onClick={() => onChange(DEFAULT_COSMETICS)}>Reset Cosmetics</button>
    </>
  );
}

const RULES: [string, string[]][] = [
  ['Setup & Mulligan', ['Each player: 1 Leader (15 Life), 5 Chakra face-up, 1 Summon card, shuffled deck, draw 5.', 'Only the second player may mulligan once: shuffle the hand back and redraw 5.']],
  ['Turn Phases', ['Refresh: ready your rested Characters, Leader and Summon card (Chakra does not refresh).', 'Draw: 1 card on global turn 1, otherwise 2.', 'Main: summon, set or play Supports, use effects, attack.', 'End: all Characters lose damage and temporary bonuses; turn passes.']],
  ['Chakra & Recovery', ['Playing Supports flips face-up Chakra face-down to pay their cost.', 'Recovery (Leader skill, from turn 2): rest your standing Leader to flip all your Chakra face-up.']],
  ['Normal vs EX Summoning', ['Normal Summon: 1 per turn, no Chakra cost, rests your Summon card.', 'EX Summon: EX Characters can’t be normal summoned; trash the required own Characters to pay their Summon Requirements.', 'Summoning sickness: Characters can’t attack the turn they are summoned unless they have Rush.']],
  ['Support Timing & Chains', ['Set a Support face-down in 1 of 5 slots, or play it from hand on your turn.', 'Activating pays Chakra and adds a chain link. Timings: Main, Counter (during an attack), Quick, Response (chain not empty).', 'Links resolve last-in, first-out after both players pass. Negate effects remove the link below them.']],
  ['Combat & Winning', ['Characters and Leaders attack once per turn; no attacks on turns 1–2. Attacking rests the attacker.', 'Target the enemy Leader, or an enemy Character only if it is rested. No blocking.', 'Leader hit deals the attacker’s Damage; Character hit deals its Power. A Character is K.O.’d at damage ≥ Health.', 'Win: enemy Leader at 0 Life, or the opponent must draw from an empty deck.']],
];
function Rules() {
  return <>{RULES.map(([t, lines]) => <section key={t} className="hm-rule"><h3>{t}</h3><ul>{lines.map((l) => <li key={l}>{l}</li>)}</ul></section>)}</>;
}
