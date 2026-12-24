import { useEffect, useMemo, useRef, useState } from 'react';
import { DECK_CARDS, LEADERS, requireCard, type CardData } from '../../../data/cards';
import { FORMATS } from '../../../engine';
import { type StarterDeck } from '../../../data/starter-decks';
import { deckCount, isCustomKey, newDeckKey, validateDeck, type CustomDeck } from '../lib/decks';
import { artOf, deckCoverArt, type Cosmetics } from '../lib/art';
import { getCardDisplayName } from '../lib/siteConfig';
import { ArtImg } from './ProtectedArtCanvas';
import {
  CheckIcon, ChevronDownIcon, ChevronLeftIcon, CloseIcon, CopyIcon, InfoIcon, MoreIcon,
  PencilIcon, PlusIcon, SearchIcon, TrashIcon,
} from './Icons';

const fmt = (f: StarterDeck['format']) => (f === 'standard' ? 'Vanilla · 50' : 'Classic · 30');
const shownId = (id: string) => (id.startsWith('SAMPLE-') || id.startsWith('UNRELEASED-') ? '' : id);
const cloneDeck = (d: StarterDeck): CustomDeck => ({ ...d, counts: { ...d.counts }, chakraIds: [...d.chakraIds] });
const sameDeck = (a: CustomDeck, b: CustomDeck) =>
  a.key === b.key && a.name === b.name && a.format === b.format && a.leaderId === b.leaderId
  && a.summonCardId === b.summonCardId && a.chakraIds.join() === b.chakraIds.join()
  && JSON.stringify(a.counts) === JSON.stringify(b.counts);

type ColorFilter = 'all' | 'red' | 'blue' | 'green';
type TypeFilter = 'all' | 'character' | 'ex_character';
type CostFilter = 'all' | '1' | '2' | 'none';
type RarityFilter = 'all' | 'C' | 'R' | 'SR' | 'SB';
type SetFilter = 'all' | 'DD01' | 'DD02' | 'SAMPLE';
type MobilePane = 'pool' | 'deck';

const TYPE_CHIPS: readonly (readonly [TypeFilter, string])[] = [['all', 'All'], ['character', 'Characters'], ['ex_character', 'EX']];
const COLOR_CHIPS: readonly ColorFilter[] = ['all', 'red', 'blue', 'green'];
const COST_CHIPS: readonly (readonly [CostFilter, string])[] = [['all', 'Any cost'], ['1', 'Cost 1'], ['2', 'Cost 2'], ['none', 'No Support']];
const RARITY_CHIPS: readonly RarityFilter[] = ['all', 'C', 'R', 'SR', 'SB'];
const SET_CHIPS: readonly (readonly [SetFilter, string])[] = [['all', 'All sets'], ['DD01', 'DD01'], ['DD02', 'DD02'], ['SAMPLE', 'Sample']];

function costOf(c: CardData) { return c.support?.cost ?? null; }

export function DeckBuilder({ decks, cosmetics, onEditCover, onSave, onDelete, onInspect, onHome }: {
  decks: StarterDeck[]; cosmetics: Cosmetics; onEditCover: (k: string) => void;
  onSave: (d: CustomDeck) => void; onDelete: (k: string) => void;
  onInspect: (card: CardData, art: string) => void; onHome: () => void;
}) {
  const [selectedKey, setSelectedKey] = useState(decks[0]?.key ?? '');
  const [draft, setDraft] = useState<CustomDeck | null>(null);
  const [baseline, setBaseline] = useState<CustomDeck | null>(null);
  const [query, setQuery] = useState('');
  const [type, setType] = useState<TypeFilter>('all');
  const [color, setColor] = useState<ColorFilter>('all');
  const [cost, setCost] = useState<CostFilter>('all');
  const [rarity, setRarity] = useState<RarityFilter>('all');
  const [setCode, setSetCode] = useState<SetFilter>('all');
  const [pane, setPane] = useState<MobilePane>('pool');
  const [deckOpen, setDeckOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [picker, setPicker] = useState<'decks' | 'leaders' | 'rename' | null>(null);
  const [rename, setRename] = useState('');
  const menuRef = useRef<HTMLDivElement>(null);

  const selected = decks.find((d) => d.key === selectedKey) ?? decks[0];
  const working: StarterDeck | CustomDeck | undefined = draft ?? selected;
  const editing = Boolean(draft);
  const dirty = Boolean(draft && baseline && !sameDeck(draft, baseline));
  const unsavedNew = Boolean(draft && !decks.some((d) => d.key === draft.key));

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false); };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [menuOpen]);

  useEffect(() => {
    if (selectedKey && !decks.some((d) => d.key === selectedKey) && !draft) setSelectedKey(decks[0]?.key ?? '');
  }, [decks, selectedKey, draft]);

  const confirmLeave = () => !dirty || confirm('Discard unsaved changes to this deck?');

  const loadDeck = (key: string) => {
    if (!confirmLeave()) return;
    const next = decks.find((d) => d.key === key);
    if (!next) return;
    setSelectedKey(key);
    if (isCustomKey(key)) {
      const copy = cloneDeck(next);
      setDraft(copy);
      setBaseline(cloneDeck(next));
    } else {
      setDraft(null);
      setBaseline(null);
    }
    setPicker(null);
    setMenuOpen(false);
    setPane('pool');
  };

  const startDraft = (d: CustomDeck) => {
    if (!confirmLeave()) return;
    setDraft(d);
    setBaseline(cloneDeck(d));
    setSelectedKey(d.key);
    setPicker(null);
    setMenuOpen(false);
    setPane('pool');
  };

  const onNew = () => startDraft({
    key: newDeckKey(), name: 'New Deck', format: 'standard', leaderId: 'N-001',
    summonCardId: 'S-001', chakraIds: Array(5).fill('C-001'), counts: {},
  });

  const onDuplicate = (d: StarterDeck) => startDraft({
    ...cloneDeck(d), key: newDeckKey(), name: d.name + ' Copy',
  });

  const save = () => {
    if (!draft) return;
    const next = { ...draft, name: draft.name.trim() || 'Custom Deck' };
    onSave(next);
    setDraft(next);
    setBaseline(cloneDeck(next));
    setSelectedKey(next.key);
  };

  const goHome = () => { if (confirmLeave()) onHome(); };

  if (!working) {
    return (
      <div className="db-shell">
        <header className="db-head">
          <button type="button" className="db-back" onClick={onHome}><ChevronLeftIcon />Home</button>
          <h1>Deck Builder</h1>
        </header>
        <p className="db-empty">No decks yet. Create one to start building.</p>
        <button type="button" className="db-save" onClick={onNew}><PlusIcon />New Deck</button>
      </div>
    );
  }

  const leader = requireCard(working.leaderId);
  const v = validateDeck(working);
  const total = deckCount(working);
  const size = FORMATS[working.format].deckSize;
  const max = FORMATS[working.format].maxCopies;
  const custom = isCustomKey(working.key);
  const persisted = decks.some((d) => d.key === working.key);

  const setCount = (id: string, delta: number) => {
    if (!draft) return;
    const n = Math.max(0, Math.min(max, (draft.counts[id] ?? 0) + delta));
    const counts = { ...draft.counts };
    if (n) counts[id] = n; else delete counts[id];
    setDraft({ ...draft, counts });
  };

  const q = query.trim().toLowerCase();
  const matches = (c: CardData) => {
    if (q && !(getCardDisplayName(c) ?? '').toLowerCase().includes(q) && !c.id.toLowerCase().includes(q)) return false;
    if (type !== 'all' && c.type !== type) return false;
    if (color !== 'all' && c.color !== color) return false;
    if (cost === 'none' && c.support) return false;
    if (cost !== 'all' && cost !== 'none' && String(costOf(c) ?? '') !== cost) return false;
    if (rarity !== 'all' && c.rarity !== rarity) return false;
    if (setCode !== 'all' && c.setCode !== setCode) return false;
    return true;
  };
  const legalPool = DECK_CARDS.filter((c) => c.color === null || c.color === leader.color);
  const offColor = Object.keys(working.counts).filter((id) => !legalPool.some((c) => c.id === id));
  const pool = [...offColor.map(requireCard), ...legalPool.filter((c) => !offColor.includes(c.id))].filter(matches);
  const filtersOn = Boolean(q) || type !== 'all' || color !== 'all' || cost !== 'all' || rarity !== 'all' || setCode !== 'all';
  const clearFilters = () => { setQuery(''); setType('all'); setColor('all'); setCost('all'); setRarity('all'); setSetCode('all'); };

  const rows = Object.entries(working.counts).map(([id, n]) => ({ card: requireCard(id), n }));
  const typeCounts = rows.reduce((acc, { card, n }) => {
    acc[card.type === 'ex_character' ? 'ex' : 'ch'] += n;
    return acc;
  }, { ch: 0, ex: 0 });
  const costCounts = rows.reduce((acc, { card, n }) => {
    const k = costOf(card);
    if (k === 1) acc.c1 += n; else if (k === 2) acc.c2 += n; else acc.none += n;
    return acc;
  }, { c1: 0, c2: 0, none: 0 });

  const inspect = (c: CardData) => onInspect(c, artOf(c.id) ?? c.id);

  return (
    <div className={'db-shell' + (pane === 'deck' ? ' show-deck' : '') + (deckOpen ? ' deck-open' : '')}>
      <header className="db-head">
        <button type="button" className="db-back" onClick={goHome}><ChevronLeftIcon /><span>Home</span></button>
        <button type="button" className="db-deck-pick" aria-haspopup="dialog" aria-expanded={picker === 'decks'} onClick={() => setPicker('decks')}>
          <ArtImg src={deckCoverArt(working.key, working.leaderId, cosmetics)} alt="" />
          <span>
            <b>{working.name}</b>
            <small>{fmt(working.format)} · {getCardDisplayName(leader)}{custom ? (v.ok ? ' · Custom' : ' · Draft') : ' · Starter'}</small>
          </span>
          <ChevronDownIcon />
        </button>
        <div className={'db-count' + (v.ok ? ' ok' : ' bad')} role="status">{total}/{size}<small>{v.ok ? 'Legal' : 'Incomplete'}</small></div>
        <div className="db-head-acts" ref={menuRef}>
          <button type="button" className="db-icon-btn" aria-label="Deck actions" aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)}><MoreIcon /></button>
          {menuOpen && (
            <div className="db-menu" role="menu">
              <button type="button" role="menuitem" onClick={onNew}><PlusIcon />New Deck</button>
              {editing && <button type="button" role="menuitem" onClick={() => { setRename(working.name); setPicker('rename'); setMenuOpen(false); }}><PencilIcon />Rename</button>}
              <button type="button" role="menuitem" onClick={() => onDuplicate(working)}><CopyIcon />Duplicate</button>
              {persisted && <button type="button" role="menuitem" onClick={() => { onEditCover(working.key); setMenuOpen(false); }}><PencilIcon />Customize</button>}
              {custom && persisted && <button type="button" role="menuitem" className="danger" onClick={() => { if (confirm('Delete ' + working.name + '?')) { onDelete(working.key); setDraft(null); setBaseline(null); setSelectedKey(decks.find((d) => d.key !== working.key)?.key ?? ''); } setMenuOpen(false); }}><TrashIcon />Delete</button>}
            </div>
          )}
        </div>
        {editing ? (
          <button type="button" className="db-save" onClick={save}><CheckIcon />SAVE</button>
        ) : (
          <button type="button" className="db-save" onClick={() => onDuplicate(working)}><CopyIcon />Duplicate</button>
        )}
      </header>

      <div className="db-tools">
        <label className="db-search">
          <SearchIcon />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search cards" aria-label="Search cards" />
        </label>
        <div className="db-chips" role="toolbar" aria-label="Card filters">
          {TYPE_CHIPS.map(([k, t]) => <button type="button" key={k} className={'db-chip' + (type === k ? ' on' : '')} onClick={() => setType(k)}>{t}</button>)}
          {COLOR_CHIPS.map((k) => <button type="button" key={k} className={'db-chip c-' + k + (color === k ? ' on' : '')} onClick={() => setColor(k)}>{k}</button>)}
          {COST_CHIPS.map(([k, t]) => <button type="button" key={k} className={'db-chip' + (cost === k ? ' on' : '')} onClick={() => setCost(k)}>{t}</button>)}
          {RARITY_CHIPS.map((k) => <button type="button" key={k} className={'db-chip' + (rarity === k ? ' on' : '')} onClick={() => setRarity(k)}>{k === 'all' ? 'Any rarity' : k}</button>)}
          {SET_CHIPS.map(([k, t]) => <button type="button" key={k} className={'db-chip' + (setCode === k ? ' on' : '')} onClick={() => setSetCode(k)}>{t}</button>)}
          {filtersOn && <button type="button" className="db-chip clear" onClick={clearFilters}>Clear</button>}
        </div>
      </div>

      <div className="db-seg" role="tablist" aria-label="Deck Builder views">
        <button type="button" role="tab" aria-selected={pane === 'pool'} className={pane === 'pool' ? 'on' : ''} onClick={() => setPane('pool')}>Card Pool</button>
        <button type="button" role="tab" aria-selected={pane === 'deck'} className={pane === 'deck' ? 'on' : ''} onClick={() => setPane('deck')}>Your Deck · {total}/{size}</button>
      </div>

      <div className="db-body">
        <section className="db-pool" aria-label="Card pool">
          {offColor.length > 0 && <p className="db-note">Off-color cards in deck: {offColor.map((id) => getCardDisplayName(requireCard(id)) + ' ×' + working.counts[id]).join(', ')}. Remove them or switch Leader.</p>}
          {!v.ok && editing && <p className="db-note">{v.errors.join(' · ')}</p>}
          {custom && !editing && !v.ok && <p className="db-note">Not legal for Solo Duel: {v.errors.join('; ')}</p>}
          <div className="db-grid">
            {pool.map((c) => {
              const n = working.counts[c.id] ?? 0;
              const atMax = n >= max;
              const off = offColor.includes(c.id);
              return (
                <article key={c.id} className={'db-tile' + (n ? ' has' : '') + (atMax ? ' maxed' : '') + (off ? ' off' : '')}>
                  <button type="button" className="db-tile-art" aria-label={(editing ? 'Add ' : 'Inspect ') + (getCardDisplayName(c) ?? c.id)} disabled={editing && atMax && n === 0} onClick={() => (editing && !atMax ? setCount(c.id, 1) : inspect(c))}>
                    <ArtImg src={artOf(c.id)} alt="" loading="lazy" />
                    {n > 0 && <b className="db-qty">×{n}</b>}
                    {costOf(c) != null && <i className="db-cost">{costOf(c)}</i>}
                  </button>
                  <div className="db-tile-meta">
                    <span>{getCardDisplayName(c)}</span>
                    <button type="button" className="db-inspect" aria-label={'Inspect ' + (getCardDisplayName(c) ?? c.id)} onClick={() => inspect(c)}><InfoIcon /></button>
                  </div>
                  {editing && (
                    <div className="db-step">
                      <button type="button" aria-label={'Remove ' + getCardDisplayName(c)} disabled={!n} onClick={() => setCount(c.id, -1)}>−</button>
                      <b>{n}</b>
                      <button type="button" aria-label={'Add ' + getCardDisplayName(c)} disabled={atMax} onClick={() => setCount(c.id, 1)}>+</button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
          {pool.length === 0 && <p className="db-empty">No cards match these filters.</p>}
        </section>

        <aside className="db-panel" aria-label="Your deck">
          <DeckPanel
            deck={working} editing={editing} total={total} size={size} max={max}
            typeCounts={typeCounts} costCounts={costCounts} validation={v} leader={leader}
            onLeader={() => editing && setPicker('leaders')}
            onFormat={(f) => draft && setDraft({ ...draft, format: f, counts: Object.fromEntries(Object.entries(draft.counts).map(([id, n]) => [id, Math.min(n, FORMATS[f].maxCopies)])) })}
            onInspect={inspect} onCount={setCount}
          />
        </aside>
      </div>

      <div className="db-dock">
        <button type="button" className="db-dock-bar" aria-expanded={deckOpen || pane === 'deck'} onClick={() => { setDeckOpen((o) => !o); setPane((p) => (p === 'deck' ? 'pool' : 'deck')); }}>
          <span>
            <b>Your Deck</b>
            <small>{typeCounts.ch} Characters · {typeCounts.ex} EX · Cost {costCounts.c1}/{costCounts.c2}</small>
          </span>
          <i className={'db-count' + (v.ok ? ' ok' : ' bad')}>{total}/{size}</i>
          <ChevronDownIcon />
        </button>
      </div>

      {picker === 'decks' && (
        <div className="db-scrim" onClick={() => setPicker(null)}>
          <div className="db-sheet" role="dialog" aria-label="Choose deck" onClick={(e) => e.stopPropagation()}>
            <div className="db-sheet-head"><h2>Your Decks</h2><button type="button" className="db-icon-btn" aria-label="Close" onClick={() => setPicker(null)}><CloseIcon /></button></div>
            <button type="button" className="db-save wide" onClick={onNew}><PlusIcon />New Deck</button>
            <div className="db-deck-list">
              {decks.map((d) => {
                const dv = isCustomKey(d.key) ? validateDeck(d) : { ok: true, errors: [] };
                return (
                  <button type="button" key={d.key} className={'db-deck-row' + (d.key === working.key && !unsavedNew ? ' on' : '')} onClick={() => loadDeck(d.key)}>
                    <ArtImg src={deckCoverArt(d.key, d.leaderId, cosmetics)} alt="" />
                    <span><b>{d.name}</b><small>{fmt(d.format)} · {getCardDisplayName(requireCard(d.leaderId))}{isCustomKey(d.key) ? (dv.ok ? ' · Custom' : ' · Draft') : ' · Starter'}</small></span>
                    <em>{deckCount(d)}</em>
                  </button>
                );
              })}
              {unsavedNew && draft && (
                <div className="db-deck-row on">
                  <ArtImg src={deckCoverArt(draft.key, draft.leaderId, cosmetics)} alt="" />
                  <span><b>{draft.name}</b><small>Unsaved draft</small></span>
                  <em>{deckCount(draft)}</em>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {picker === 'leaders' && draft && (
        <div className="db-scrim" onClick={() => setPicker(null)}>
          <div className="db-sheet" role="dialog" aria-label="Choose Leader" onClick={(e) => e.stopPropagation()}>
            <div className="db-sheet-head"><h2>Leader</h2><button type="button" className="db-icon-btn" aria-label="Close" onClick={() => setPicker(null)}><CloseIcon /></button></div>
            <div className="db-leaders" role="radiogroup" aria-label="Leader">
              {LEADERS.map((l) => (
                <button type="button" role="radio" aria-checked={draft.leaderId === l.id} key={l.id} className={'db-leader' + (draft.leaderId === l.id ? ' on' : '')} onClick={() => { setDraft({ ...draft, leaderId: l.id }); setPicker(null); }}>
                  <span className="db-leader-art"><ArtImg src={artOf(l.id)} alt="" /></span>
                  <span>{getCardDisplayName(l)}<small>{l.color} Leader</small></span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {picker === 'rename' && draft && (
        <div className="db-scrim" onClick={() => setPicker(null)}>
          <form className="db-sheet" role="dialog" aria-label="Rename deck" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); setDraft({ ...draft, name: rename.trim() || 'Custom Deck' }); setPicker(null); }}>
            <div className="db-sheet-head"><h2>Rename Deck</h2><button type="button" className="db-icon-btn" aria-label="Close" onClick={() => setPicker(null)}><CloseIcon /></button></div>
            <label className="db-label" htmlFor="db-rename">Deck name</label>
            <input id="db-rename" className="db-name" value={rename} maxLength={32} onChange={(e) => setRename(e.target.value)} autoFocus />
            <button type="submit" className="db-save wide">Save Name</button>
          </form>
        </div>
      )}
    </div>
  );
}

function DeckPanel({ deck, editing, total, size, max, typeCounts, costCounts, validation, leader, onLeader, onFormat, onInspect, onCount }: {
  deck: StarterDeck; editing: boolean; total: number; size: number; max: number;
  typeCounts: { ch: number; ex: number }; costCounts: { c1: number; c2: number; none: number };
  validation: { ok: boolean; errors: string[] }; leader: CardData;
  onLeader: () => void; onFormat: (f: StarterDeck['format']) => void;
  onInspect: (c: CardData) => void; onCount: (id: string, delta: number) => void;
}) {
  const rows = useMemo(() => Object.entries(deck.counts).map(([id, n]) => ({ card: requireCard(id), n })), [deck.counts]);
  return (
    <div className="db-panel-inner">
      <button type="button" className={'db-leader-slot' + (editing ? '' : ' locked')} onClick={onLeader} disabled={!editing}>
        <ArtImg src={artOf(deck.leaderId)} alt="" />
        <span>
          <small>Leader</small>
          <b>{getCardDisplayName(leader)}</b>
          <em>{leader.color} · {fmt(deck.format)}</em>
        </span>
      </button>
      {editing && (
        <div className="db-format" role="radiogroup" aria-label="Format">
          {(['standard', 'classic'] as const).map((f) => (
            <button type="button" role="radio" aria-checked={deck.format === f} key={f} className={deck.format === f ? 'on' : ''} onClick={() => onFormat(f)}>{fmt(f)}</button>
          ))}
        </div>
      )}
      <div className="db-break" aria-label="Deck breakdown">
        <span style={{ flexGrow: Math.max(typeCounts.ch, 1) }}>Characters {typeCounts.ch}</span>
        <span className="ex" style={{ flexGrow: Math.max(typeCounts.ex, 1) }}>EX {typeCounts.ex}</span>
      </div>
      <p className="db-break-meta">Cost 1 · {costCounts.c1} &nbsp; Cost 2 · {costCounts.c2} &nbsp; No Support · {costCounts.none} &nbsp; Max {max} copies</p>
      {!validation.ok && <p className="db-note">{validation.errors.join(' · ')}</p>}
      <ul className="db-rows">
        <li className="lead">
          <button type="button" className="db-row-art" onClick={() => onInspect(leader)}><ArtImg src={artOf(deck.leaderId)} alt="" /></button>
          <span>{getCardDisplayName(leader)}<small>Leader</small></span>
          <b>×1</b>
        </li>
        {rows.map(({ card, n }) => (
          <li key={card.id}>
            <button type="button" className="db-row-art" onClick={() => onInspect(card)}><ArtImg src={artOf(card.id)} alt="" /></button>
            <span>{getCardDisplayName(card)}<small>{shownId(card.id) ? card.id + ' · ' : ''}{card.type === 'ex_character' ? 'EX' : 'Character'}{costOf(card) != null ? ' · Cost ' + costOf(card) : ''}</small></span>
            {editing ? (
              <span className="db-step compact">
                <button type="button" aria-label={'Remove ' + getCardDisplayName(card)} disabled={!n} onClick={() => onCount(card.id, -1)}>−</button>
                <b>{n}</b>
                <button type="button" aria-label={'Add ' + getCardDisplayName(card)} disabled={n >= max} onClick={() => onCount(card.id, 1)}>+</button>
              </span>
            ) : <b>×{n}</b>}
          </li>
        ))}
        {rows.length === 0 && <li className="empty">No cards in this deck yet.</li>}
        <li className="tot"><span>Main deck</span><b>{total}/{size}</b></li>
      </ul>
    </div>
  );
}
