import { useState, type PointerEvent } from 'react';
import { CARDS, requireCard, type CardData } from '../../data/cards';
import { STARTER_DECKS } from '../../data/starter-decks';
import { RarityDemo, chaseTier, chaseFoil } from './RarityDemo';
import { artOf, summonArt, sleeveArt, deckCoverArt, SUMMON_ALTS, SLEEVE_ALTS, DEFAULT_COSMETICS, type Cosmetics } from './lib/art';

export interface DuelSetup { you: string; ai: string }
type View = 'main' | 'decks' | 'gallery' | 'cosmetics' | 'rules' | 'rarity';
const isFoil = (c: CardData) => c.type === 'ex_character' || ['L', 'SR', 'R'].includes(c.rarity ?? '');
const fmt = (f: string) => (f === 'standard' ? 'Standard · 50' : 'Classic · 30');
const ICON = {
  gear: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>,
  duel: <><path d="M4 3l11 11M3 4l1-1 3 3-1 1zM15 14l3 3M14 17l4-4 3 3-4 4z" /><path d="M20 3L9 14M21 4l-1-1-3 3 1 1zM9 14l-3 3M10 17l-4-4-3 3 4 4z" /></>,
  decks: <><rect x="4" y="3" width="13" height="18" rx="1.5" /><path d="M8 3v18M20 6v15" /><path d="M10.5 8h4M10.5 11h4" /></>,
  gallery: <><rect x="3" y="3" width="7.5" height="8" rx="1" /><rect x="13.5" y="3" width="7.5" height="8" rx="1" /><rect x="3" y="13" width="7.5" height="8" rx="1" /><rect x="13.5" y="13" width="7.5" height="8" rx="1" /></>,
  rules: <><path d="M6 4h12v16H6z" /><path d="M4 4h16M4 20h16" /><path d="M9 9h6M9 12h6M9 15h4" /></>,
  emblem: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5.5" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3M12 9.5c1.5 0 2.5 1 2.5 2.5s-1 2.5-2.5 2.5" /></>,
} as const;
const Icon = ({ n, className = 'hm-ico' }: { n: keyof typeof ICON; className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICON[n]}</svg>
);
const tilt = (e: PointerEvent<HTMLElement>) => {
  const r = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--mx', ((e.clientX - r.left) / r.width) * 100 + '%');
  e.currentTarget.style.setProperty('--my', ((e.clientY - r.top) / r.height) * 100 + '%');
};

export function HomeMenu({ setup, canResume, cosmetics, onCosmetics, onStart, onResume, onSelectDeck }:
  { setup: DuelSetup; onSelectDeck: (you: string) => void; canResume: boolean; cosmetics: Cosmetics; onCosmetics: (c: Cosmetics) => void; onStart: (o: DuelSetup) => void; onResume: () => void }) {
  const [view, setView] = useState<View>('main');
  const [modal, setModal] = useState<'setup' | 'settings' | 'swap' | null>(null);
  const [inspect, setInspect] = useState<CardData | null>(null);
  const [coverFor, setCoverFor] = useState<string | null>(null);
  const deck = STARTER_DECKS.find((d) => d.key === setup.you) ?? STARTER_DECKS[0];
  const leader = requireCard(deck.leaderId);

  return (
    <div className="app"><main className={'frame home lc-' + (leader.color ?? 'red')}>
      {view === 'main' ? <>
        <svg className="hm-seal" viewBox="0 0 200 200" fill="none" stroke="currentColor" strokeWidth="1" aria-hidden="true">
          <circle cx="100" cy="100" r="96" /><circle cx="100" cy="100" r="86" strokeDasharray="3 5" /><circle cx="100" cy="100" r="62" />
          <circle cx="100" cy="100" r="30" /><path d="M100 4v192M4 100h192M32 32l136 136M168 32L32 168" opacity=".5" />
          <path d="M100 14l74 43v86l-74 43-74-43V57z" /><path d="M100 38l54 31v62l-54 31-54-31V69z" strokeDasharray="6 4" />
        </svg>
        <header className="hm-head">
          <h1><Icon n="emblem" className="hm-emblem" />NARUTO TCG <small>SIMULATOR</small></h1>
          <div className="hm-hud-right">
            <span className="hm-fmt">{deck.format === 'standard' ? 'STD 50' : 'CLS 30'}</span>
            <button type="button" className="hm-gear" aria-label="Settings" onClick={() => setModal('settings')}><Icon n="gear" /></button>
          </div>
        </header>
        <section className="hm-hero">
          <img className={'hm-hero-art' + (cosmetics.deckCovers?.[deck.key] ? ' cover' : '')} src={deckCoverArt(deck.key, leader.id, cosmetics)} alt="" />
          <div className="hm-plate">
            <small><i className="hm-dot" />{leader.color} Leader</small>
            <h2>{leader.name.en}</h2>
            <p>{deck.name} <em>{fmt(deck.format)}</em></p>
          </div>
          <button type="button" className="hm-swap" aria-label="Swap active deck" onClick={() => setModal('swap')}>Swap <span aria-hidden="true">&#9656;</span></button>
        </section>
        <div className="hm-cta">
          <button type="button" className="hm-solo" onClick={() => setModal('setup')}><Icon n="duel" /> Solo Duel</button>
          {canResume && <button type="button" className="hm-resume" onClick={onResume}><span aria-hidden="true">&#9656;</span> Resume Duel · Turn in progress</button>}
        </div>
        <nav className="hm-grid" aria-label="Menu">
          {([['decks', 'Deck Builder', STARTER_DECKS.length + ' starter decks'], ['gallery', 'Card Gallery', CARDS.length + ' cards'],
            ['cosmetics', 'Cosmetics', 'Summon & Chakra art'], ['rules', 'Rules & Guide', 'Cheat sheet']] as const).map(([v, t, d]) => (
            <button type="button" key={v} className={'hm-tile t-' + v} onClick={() => setView(v)}>
              {v === 'cosmetics'
                ? <span className="hm-mini" aria-hidden="true"><img src={summonArt(cosmetics.summon)} alt="" /><img src={artOf(cosmetics.chakra)} alt="" /></span>
                : <Icon n={v} className="hm-ico hm-tile-ico" />}
              <b>{t}</b><small>{d}</small>
            </button>
          ))}
        </nav>
      </> : <>
        <header className="hm-head sub">
          <button type="button" className="hm-back" onClick={() => setView(view === 'rarity' ? 'gallery' : 'main')}>{view === 'rarity' ? '‹ Gallery' : '‹ Home'}</button>
          <h1>{{ decks: 'Deck Builder', gallery: 'Card Gallery', cosmetics: 'Cosmetics', rules: 'Rules & Guide', rarity: 'Rarity FX Demo' }[view]}</h1>
        </header>
        {view === 'rarity' ? <RarityDemo /> : <div className="hm-scroll">
          {view === 'decks' && <DeckBuilder cosmetics={cosmetics} onEditCover={setCoverFor} />}
          {view === 'gallery' && <Gallery onInspect={setInspect} onDemo={() => setView('rarity')} />}
          {view === 'cosmetics' && <CosmeticsPicker value={cosmetics} onChange={onCosmetics} />}
          {view === 'rules' && <Rules />}
        </div>}
      </>}

      {modal === 'setup' && <SetupSheet setup={setup} cosmetics={cosmetics} onStart={onStart} onClose={() => setModal(null)} />}
      {modal === 'swap' && (
        <div className="scrim hm-scrim" onClick={() => setModal(null)}>
          <div className="hm-sheet" role="dialog" aria-label="Swap active deck" onClick={(e) => e.stopPropagation()}>
            <h3>Active Deck</h3>
            <DeckPicker label="Active deck" value={deck.key} cosmetics={cosmetics} onPick={(you) => { onSelectDeck(you); setModal(null); }} />
            <button type="button" className="btn ghost" onClick={() => setModal(null)}>Close</button>
          </div>
        </div>
      )}
      {modal === 'settings' && (
        <div className="scrim hm-scrim" onClick={() => setModal(null)}>
          <div className="hm-sheet" role="dialog" aria-label="Settings" onClick={(e) => e.stopPropagation()}>
            <h3>Settings</h3>
            <div className="hm-kv"><span>Summon art</span><b>{cosmetics.summon}</b></div>
            <div className="hm-kv"><span>Chakra art</span><b>{cosmetics.chakra}</b></div>
            <div className="hm-kv"><span>Card sleeve</span><b>{!cosmetics.sleeve || cosmetics.sleeve === 'default' ? 'Default Back' : cosmetics.sleeve}</b></div>
            <button type="button" className="btn ghost" onClick={() => onCosmetics(DEFAULT_COSMETICS)}>Reset Cosmetics</button>
            <div className="hm-kv"><span>Version</span><b>0.1.0 · Home draft</b></div>
            <button type="button" className="btn" onClick={() => setModal(null)}>Close</button>
          </div>
        </div>
      )}
      {coverFor && <CoverSheet deckKey={coverFor} cosmetics={cosmetics} onCosmetics={onCosmetics} onClose={() => setCoverFor(null)} />}
      {inspect && <CardInspector card={inspect} onClose={() => setInspect(null)} />}
    </main></div>
  );
}

function DeckPicker({ value, onPick, label, only, cosmetics }: { value: string; onPick: (k: string) => void; label: string; only?: string; cosmetics: Cosmetics }) {
  return (
    <div className="decks" role="radiogroup" aria-label={label}>
      {STARTER_DECKS.filter((d) => !only || d.format === only).map((d) => (
        <button type="button" role="radio" aria-checked={value === d.key} key={d.key} className={'deck ' + (value === d.key ? 'on' : '')} onClick={() => onPick(d.key)}>
          <img src={deckCoverArt(d.key, d.leaderId, cosmetics)} alt="" /><span>{d.name}<small>{fmt(d.format)} · {requireCard(d.leaderId).name.en}</small></span>
        </button>
      ))}
    </div>
  );
}

function SetupSheet({ setup, cosmetics, onStart, onClose }: { setup: DuelSetup; cosmetics: Cosmetics; onStart: (o: DuelSetup) => void; onClose: () => void }) {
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
        <DeckPicker label="Your deck" value={o.you} cosmetics={cosmetics} onPick={pickYou} />
        <label>Opponent deck (AI)</label>
        <DeckPicker label="Opponent deck" value={o.ai} cosmetics={cosmetics} onPick={(ai) => setO({ ...o, ai })} only={match} />
        <label>Format</label>
        <div className="hm-chips">
          <button type="button" className={'hm-chip ' + (mode === 'auto' ? 'on' : '')} onClick={() => pickMode('auto')}>Auto ({youFmt})</button>
          {(['standard', 'classic'] as const).map((f) => (
            <button type="button" key={f} className={'hm-chip ' + (mode === f ? 'on' : '')} onClick={() => pickMode(f)}>{f}</button>
          ))}
        </div>
        {youFmt !== fmtOf(o.ai) && <p className="hm-note">Cross-format match: The duel runs under your deck's {youFmt} rules.</p>}
        <button type="button" className="btn hm-start" onClick={() => onStart(o)}>Start Duel</button>
        <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
      </div>
    </div>
  );
}

const SUMMON_COVERS = ['S-001', ...CARDS.filter((c) => c.type === 'summon' && c.id !== 'S-001').map((c) => c.id), ...SUMMON_ALTS];
const Pencil = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 20h4L19 9l-4-4L4 16v4z" /><path d="M13.5 6.5l4 4" />
  </svg>
);
function DeckBuilder({ cosmetics, onEditCover }: { cosmetics: Cosmetics; onEditCover: (k: string) => void }) {
  const [open, setOpen] = useState<string | null>(STARTER_DECKS[0].key);
  return (
    <>
      <p className="hm-banner-note">Custom Deck Editing — Coming in Phase 3</p>
      {STARTER_DECKS.map((d) => {
        const total = Object.values(d.counts).reduce((a, b) => a + b, 0);
        return (
          <section key={d.key} className="hm-deck">
            <div className="hm-deck-row">
              <button type="button" className={'deck ' + (open === d.key ? 'on' : '')} aria-expanded={open === d.key} onClick={() => setOpen(open === d.key ? null : d.key)}>
                <img src={deckCoverArt(d.key, d.leaderId, cosmetics)} alt="" /><span>{d.name}<small>{fmt(d.format)} · Leader: {requireCard(d.leaderId).name.en}</small></span><i>{open === d.key ? '▾' : '▸'}</i>
              </button>
              <button type="button" className="hm-pencil" aria-label={'Edit cover for ' + d.name} onClick={() => onEditCover(d.key)}><Pencil /></button>
            </div>
            {open === d.key && (
              <button type="button" className="hm-edit-cover" onClick={() => onEditCover(d.key)}><Pencil /> Edit Cover</button>
            )}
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


function CoverSheet({ deckKey, cosmetics, onCosmetics, onClose }: { deckKey: string; cosmetics: Cosmetics; onCosmetics: (c: Cosmetics) => void; onClose: () => void }) {
  const cd = STARTER_DECKS.find((d) => d.key === deckKey)!;
  const cur = cosmetics.deckCovers?.[cd.key] ?? '';
  const pick = (id: string) => { onCosmetics({ ...cosmetics, deckCovers: { ...cosmetics.deckCovers, [cd.key]: id } }); onClose(); };
  const tile = (id: string, src: string | undefined, label: string, on: boolean) => (
    <button type="button" role="radio" aria-checked={on} key={id || 'leader'} className={'hm-cover-opt ' + (on ? 'on' : '')} onClick={() => pick(id)}>
      <img src={src} alt="" loading="lazy" /><small>{label}</small>
    </button>
  );
  return (
  <div className="scrim hm-scrim" onClick={onClose}>
    <div className="hm-sheet tall" role="dialog" aria-label={'Choose deck cover for ' + cd.name} onClick={(e) => e.stopPropagation()}>
      <h3>Choose Deck Cover</h3>
      <p className="hm-note">{cd.name}</p>
      <section className="hm-cover">
        <h3>Cards in this Deck</h3>
        <div className="hm-covers" role="radiogroup" aria-label="Cards in this deck">
          {tile('', artOf(cd.leaderId), 'Leader (Default)', !cur || cur === cd.leaderId)}
          {Object.keys(cd.counts).filter((id) => id !== cd.leaderId).map((id) => tile(id, artOf(id), requireCard(id).name.en ?? id, cur === id))}
        </div>
      </section>
      <section className="hm-cover">
        <h3>Extra Summon Cards</h3>
        <div className="hm-covers" role="radiogroup" aria-label="Extra Summon cards">
          {SUMMON_COVERS.map((id) => tile(id, summonArt(id), id, cur === id))}
        </div>
      </section>
      <button type="button" className="btn ghost" onClick={onClose}>Close</button>
    </div>
  </div>
  );
}

const TYPES = [['all', 'All'], ['leader', 'Leader'], ['character', 'Character'], ['ex', 'EX'], ['sample', 'Sample'], ['resource', 'Resource']] as const;
function Gallery({ onInspect, onDemo }: { onInspect: (c: CardData) => void; onDemo: () => void }) {
  const [type, setType] = useState<(typeof TYPES)[number][0]>('all');
  const [color, setColor] = useState<'all' | 'red' | 'blue' | 'green'>('all');
  const list = CARDS.filter((c) =>
    (color === 'all' || c.color === color) &&
    (type === 'all' || (type === 'ex' ? c.type === 'ex_character' : type === 'sample' ? c.category === 'sample' : type === 'resource' ? c.category === 'resource'
      : type === 'character' ? c.type === 'character' && c.category !== 'sample' : c.type === type)));
  return (
    <>
      <button type="button" className="hm-fx-banner" onClick={onDemo}>
        <span className="hm-fx-gem" aria-hidden="true" />
        <span><b>Rarity FX Demo</b><small>Manga &amp; Alt Art foils · Summon cut-ins</small></span>
        <i aria-hidden="true">&#9656;</i>
      </button>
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
        <div className={'insp-art ' + (isFoil(card) ? 'foil' : '') + chaseFoil(card.id)} onPointerMove={tilt}>
          <img src={artOf(card.id)} alt={card.name.en ?? ''} />
        </div>
        <div className="insp-body">
          <div className="insp-meta">{card.id} · {card.type.replace('_', ' ')}{card.rarity ? ' · ' + card.rarity : ''}{chaseTier(card.id) ? ' · ' + (chaseTier(card.id) === 'manga' ? 'Manga Rare' : 'Alt Art') : ''}{card.color ? ' · ' + card.color : ''}</div>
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
            <span className="card"><img src={src(id)} alt="" loading="lazy" /></span><small>{id}{value[key] === id ? ' · Equipped' : ''}</small>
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
      <section className="hm-cosm">
        <h3>Card Sleeves</h3>
        <div className="hm-gallery">
          {['default', ...SLEEVE_ALTS].map((id) => {
            const on = (value.sleeve ?? 'default') === id;
            return (
              <button type="button" key={id} className={'hm-pick ' + (on ? 'on' : '')} aria-pressed={on} onClick={() => onChange({ ...value, sleeve: id })}>
                <span className="card sleeved">{id === 'default' ? <span className="back" /> : <img src={sleeveArt(id) ?? undefined} alt="" loading="lazy" />}</span>
                <small>{id === 'default' ? 'Default Back' : id}{on ? ' · Equipped' : ''}</small>
              </button>
            );
          })}
        </div>
      </section>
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
