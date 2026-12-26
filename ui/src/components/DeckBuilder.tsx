import { t as tr, useI18n, matchesCardQuery, type MessageKey } from '../i18n';
import { useEffect, useMemo, useRef, useState } from 'react';
import { DECK_CARDS, LEADERS, requireCard, type CardData } from '../../../data/cards';
import { FORMATS } from '../../../engine';
import { type StarterDeck } from '../../../data/starter-decks';
import { deckCount, exportDeckCode, exportDeckText, importDeckText, isCustomKey, newDeckKey, validateDeck, type CustomDeck } from '../lib/decks';
import {
  ALT_LEADER_SKINS, CARD_SKIN_OPTIONS, CUSTOM_ALT_LEADER_SKINS, WIN_REWARD_LEADER_SKINS,
  artOf, cardDisplayId, deckCoverArt, deckCosmetics, isDevOnlySkin, isGoldHoloId, setDeckCosmetics, type Cosmetics,
} from '../lib/art';
import { canUseAltLeaders, canUseCustomNaruto, canUseCustomSasuke, canUseGoldLeaders, type AuthUser } from '../lib/auth';
import { getLockedEventRewards, rewardKey, type GameEvent } from '../lib/events';
import { getCardDisplayName, getSiteData } from '../lib/siteConfig';
import { playDeckSave, playDeckDelete } from '../lib/sfx';
import { chaseFoil } from '../RarityDemo';
import { ArtImg } from './ProtectedArtCanvas';
import { NarutoHoloCard } from './NarutoHoloCard';
import {
  CheckIcon, ChevronDownIcon, ChevronLeftIcon, CloseIcon, CopyIcon, InfoIcon, MoreIcon,
  PencilIcon, PlusIcon, SearchIcon, TrashIcon,
} from './Icons';

const fmt = (f: StarterDeck['format']) => (f === 'standard' ? tr('format.vanilla50') : tr('format.classic30'));
const shownId = (id: string) => (id.startsWith('SAMPLE-') || id.startsWith('UNRELEASED-') ? '' : id);
const cloneDeck = (d: StarterDeck): CustomDeck => ({ ...d, counts: { ...d.counts }, chakraIds: [...d.chakraIds] });
const sameDeck = (a: CustomDeck, b: CustomDeck) =>
  a.key === b.key && a.name === b.name && a.format === b.format && a.leaderId === b.leaderId
  && a.summonCardId === b.summonCardId && a.chakraIds.join() === b.chakraIds.join()
  && JSON.stringify(a.counts) === JSON.stringify(b.counts);

type ColorFilter = 'all' | 'red' | 'blue' | 'green';
type TypeFilter = 'all' | 'character' | 'ex_character' | 'support';
type SortOption = 'default' | 'cost' | 'power' | 'name';
type CostFilter = 'all' | '1' | '2' | 'none';
type RarityFilter = 'all' | 'C' | 'R' | 'SR' | 'SB';
type SetFilter = 'all' | 'DD01' | 'DD02' | 'SAMPLE';
type MobilePane = 'pool' | 'deck';
type LeaderArt = { id: string; label: string };

const TYPE_CHIPS: readonly (readonly [TypeFilter, string])[] = [['all', 'common.all'], ['character', 'common.characters'], ['ex_character', 'common.ex'], ['support', 'common.supports']];
const SORT_CHIPS: readonly (readonly [SortOption, string])[] = [['default', 'common.default'], ['cost', 'db.cost'], ['power', 'common.power'], ['name', 'common.name']];
const COLOR_CHIPS: readonly ColorFilter[] = ['all', 'red', 'blue', 'green'];
const COST_CHIPS: readonly (readonly [CostFilter, string])[] = [['all', 'db.anyCost'], ['1', 'cost1'], ['2', 'cost2'], ['none', 'db.noSupport']];
const RARITY_CHIPS: readonly RarityFilter[] = ['all', 'C', 'R', 'SR', 'SB'];
const SET_CHIPS: readonly (readonly [SetFilter, string])[] = [['all', 'db.allSets'], ['DD01', 'DD01'], ['DD02', 'DD02'], ['SAMPLE', 'db.sample']];

function costOf(c: CardData) { return c.support?.cost ?? null; }

/** Compact disambiguation badge for cards that share a display name (e.g. multiple Naruto Uzumaki / Sasuke Uchiha). */
function disambigBadge(c: CardData): string {
  const id = shownId(c.id);
  if (id) return c.type === 'ex_character' ? id + ' · EX' : id;
  if (c.type === 'ex_character') return tr('common.ex');
  if (c.support) return tr('common.sup', { n: c.support.cost });
  return tr('common.pwr', { n: c.stats?.power ?? 0 });
}

function artLabel(id: string, base: string) {
  if (id === base) return tr('common.default');
  if (WIN_REWARD_LEADER_SKINS.has(id) || CUSTOM_ALT_LEADER_SKINS.has(id)) return tr('common.custom');
  if (isGoldHoloId(id)) return tr('common.goldHolo');
  return tr('common.altArt');
}

function unlockedLeaderArts(leaderId: string, authUser: AuthUser | null, liveEvents: GameEvent[]): LeaderArt[] {
  const isAdmin = authUser?.role === 'admin';
  const rewardsLive = getSiteData().config.win_rewards_live === true;
  const altOk = canUseAltLeaders(authUser);
  const goldOk = canUseGoldLeaders(authUser);
  const customNarutoOk = isAdmin || (rewardsLive && canUseCustomNaruto(authUser));
  const customSasukeOk = isAdmin || (rewardsLive && canUseCustomSasuke(authUser));
  const eventLocks = getLockedEventRewards(liveEvents, authUser);
  const locked = (id: string) => {
    if (isAdmin) return false;
    if (isDevOnlySkin(id)) return true;
    if (CUSTOM_ALT_LEADER_SKINS.has(id) && !WIN_REWARD_LEADER_SKINS.has(id)) return true;
    if (WIN_REWARD_LEADER_SKINS.has(id) && !(id === 'ST02-001-CUSTOM' ? customSasukeOk : customNarutoOk)) return true;
    if (!goldOk && isGoldHoloId(id)) return true;
    if (!altOk && ALT_LEADER_SKINS.includes(id)) return true;
    return Boolean(eventLocks.get(rewardKey('leader_skin', id)));
  };
  return [leaderId, ...(CARD_SKIN_OPTIONS[leaderId] ?? [])]
    .filter((id) => id === leaderId || !locked(id))
    .map((id) => ({ id, label: artLabel(id, leaderId) }));
}

function shownLeaderArt(leaderId: string, deckKey: string, cosmetics: Cosmetics, authUser: AuthUser | null, liveEvents: GameEvent[]) {
  const saved = cardDisplayId(leaderId, deckCosmetics(deckKey, cosmetics));
  return unlockedLeaderArts(leaderId, authUser, liveEvents).some((a) => a.id === saved) ? saved : leaderId;
}

function LeaderFace({ card, artId }: { card: CardData; artId: string }) {
  return (
    <span className={'card db-leader-face' + chaseFoil(artId) + ' el-' + (card.color ?? 'red')}>
      <NarutoHoloCard card={card} artId={artId}>
        <ArtImg artId={artId} src={artOf(artId)} alt="" />
      </NarutoHoloCard>
    </span>
  );
}

export function DeckBuilder({ decks, cosmetics, authUser, liveEvents, onCosmetics, onEditCover, onSave, onDelete, onInspect, onHome }: {
  decks: StarterDeck[]; cosmetics: Cosmetics; authUser: AuthUser | null; liveEvents: GameEvent[];
  onCosmetics: (c: Cosmetics) => void; onEditCover: (k: string) => void;
  onSave: (d: CustomDeck) => void; onDelete: (k: string) => void;
  onInspect: (card: CardData, art: string, sleeve?: string) => void; onHome: () => void;
}) {
  const [selectedKey, setSelectedKey] = useState(decks[0]?.key ?? '');
  const [draft, setDraft] = useState<CustomDeck | null>(null);
  const [baseline, setBaseline] = useState<CustomDeck | null>(null);
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [type, setType] = useState<TypeFilter>('all');
  const [color, setColor] = useState<ColorFilter>('all');
  const [cost, setCost] = useState<CostFilter>('all');
  const [rarity, setRarity] = useState<RarityFilter>('all');
  const [setCode, setSetCode] = useState<SetFilter>('all');
  const [sort, setSort] = useState<SortOption>('default');
  const [pane, setPane] = useState<MobilePane>('pool');
  const [deckOpen, setDeckOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [picker, setPicker] = useState<'decks' | 'leaders' | 'arts' | 'rename' | 'io' | null>(null);
  const [importText, setImportText] = useState('');
  const [importErr, setImportErr] = useState<string | null>(null);
  const [copiedMode, setCopiedMode] = useState<'code' | 'text' | null>(null);
  const [pendingLeader, setPendingLeader] = useState<string | null>(null);
  const [rename, setRename] = useState('');
  const menuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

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
    if (searchOpen) searchRef.current?.focus();
  }, [searchOpen]);

  useEffect(() => {
    if (selectedKey && !decks.some((d) => d.key === selectedKey) && !draft) setSelectedKey(decks[0]?.key ?? '');
  }, [decks, selectedKey, draft]);

  const confirmLeave = () => !dirty || confirm(tr('db.discardConfirm'));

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
    setPendingLeader(null);
    setMenuOpen(false);
    setPane('pool');
  };

  const startDraft = (d: CustomDeck) => {
    if (!confirmLeave()) return;
    setDraft(d);
    setBaseline(cloneDeck(d));
    setSelectedKey(d.key);
    setPicker(null);
    setPendingLeader(null);
    setMenuOpen(false);
    setPane('pool');
  };

  const onNew = () => startDraft({
    key: newDeckKey(), name: tr('db.newDeck'), format: 'standard', leaderId: 'N-001',
    summonCardId: 'S-001', chakraIds: Array(5).fill('C-001'), counts: {},
  });

  const onDuplicate = (d: StarterDeck) => startDraft({
    ...cloneDeck(d), key: newDeckKey(), name: d.name + tr('db.copySuffix'),
  });

  const ensureDraft = (): CustomDeck | null => {
    if (draft) return draft;
    if (!working || !confirmLeave()) return null;
    if (isCustomKey(working.key)) {
      const copy = cloneDeck(working);
      setDraft(copy);
      setBaseline(cloneDeck(working));
      return copy;
    }
    const copy = { ...cloneDeck(working), key: newDeckKey(), name: working.name + tr('db.copySuffix') };
    setDraft(copy);
    setBaseline(cloneDeck(copy));
    setSelectedKey(copy.key);
    return copy;
  };

  const save = () => {
    if (!draft) return;
    const next = { ...draft, name: draft.name.trim() || tr('db.customDeck') };
    onSave(next);
    playDeckSave();
    setDraft(next);
    setBaseline(cloneDeck(next));
    setSelectedKey(next.key);
  };

  const saveAndExit = () => {
    if (draft) {
      const next = { ...draft, name: draft.name.trim() || tr('db.customDeck') };
      onSave(next);
      playDeckSave();
    } else if (!confirmLeave()) return;
    onHome();
  };

  const goHome = () => { if (confirmLeave()) onHome(); };

  if (!working) {
    return (
      <div className="db-shell">
        <header className="db-head">
          <button type="button" className="db-back" onClick={onHome}><ChevronLeftIcon />{tr('common.home')}</button>
          <h1>{tr('home.deckBuilder')}</h1>
        </header>
        <p className="db-empty">{tr('db.noDecks')}</p>
        <button type="button" className="db-save" onClick={onNew}><PlusIcon />{tr('db.newDeck')}</button>
      </div>
    );
  }

  const leader = requireCard(working.leaderId);
  const leaderArt = shownLeaderArt(working.leaderId, working.key, cosmetics, authUser, liveEvents);
  const v = validateDeck(working);
  const total = deckCount(working);
  const size = FORMATS[working.format].deckSize;
  const max = FORMATS[working.format].maxCopies;
  const custom = isCustomKey(working.key);
  const persisted = decks.some((d) => d.key === working.key);
  const artChoices = pendingLeader ? unlockedLeaderArts(pendingLeader, authUser, liveEvents) : [];

  const setCount = (id: string, delta: number) => {
    if (!draft) return;
    const n = Math.max(0, Math.min(max, (draft.counts[id] ?? 0) + delta));
    const counts = { ...draft.counts };
    if (n) counts[id] = n; else delete counts[id];
    setDraft({ ...draft, counts });
  };

  const openLeaders = () => {
    setPendingLeader(null);
    setPicker('leaders');
    setMenuOpen(false);
  };

  const pickLeader = (id: string) => {
    const arts = unlockedLeaderArts(id, authUser, liveEvents);
    if (arts.length <= 1) { applyLeader(id, id); return; }
    setPendingLeader(id);
    setPicker('arts');
  };

  const applyLeader = (leaderId: string, artId: string) => {
    // Starter decks keep their Leader: an artwork-only pick saves straight to the starter's own deck cosmetics.
    const artOnlyStarter = !draft && !!working && !isCustomKey(working.key) && leaderId === working.leaderId;
    const d = artOnlyStarter ? (working as CustomDeck) : draft ?? ensureDraft();
    if (!d) return;
    if (!artOnlyStarter) {
      const next = { ...d, leaderId };
      setDraft(next);
      onSave(next); // persist the Leader right away, like the artwork
      setBaseline(cloneDeck(next));
      setSelectedKey(next.key);
    }
    const skins = { ...(deckCosmetics(d.key, cosmetics).cardSkins ?? {}), [leaderId]: artId };
    onCosmetics(setDeckCosmetics(cosmetics, d.key, { cardSkins: skins }));
    setPicker(null);
    setPendingLeader(null);
  };

  const { locale } = useI18n();
  const q = query.trim().toLowerCase();
  const matches = (c: CardData) => {
    if (q && !matchesCardQuery(c, q, getCardDisplayName(c))) return false;
    if (type === 'support' && !c.support) return false;
    if (type !== 'all' && type !== 'support' && c.type !== type) return false;
    if (color !== 'all' && c.color !== color) return false;
    if (cost === 'none' && c.support) return false;
    if (cost !== 'all' && cost !== 'none' && String(costOf(c) ?? '') !== cost) return false;
    if (rarity !== 'all' && c.rarity !== rarity) return false;
    if (setCode !== 'all' && c.setCode !== setCode) return false;
    return true;
  };
  const legalPool = DECK_CARDS.filter((c) => c.color === null || c.color === leader.color);
  const offColor = Object.keys(working.counts).filter((id) => !legalPool.some((c) => c.id === id));
  const rawPool = [...offColor.map(requireCard), ...legalPool.filter((c) => !offColor.includes(c.id))].filter(matches);
  const pool = sort === 'default' ? rawPool : [...rawPool].sort((a, b) => {
    if (sort === 'name') return (getCardDisplayName(a) ?? '').localeCompare(getCardDisplayName(b) ?? '');
    if (sort === 'power') return (b.stats?.power ?? -1) - (a.stats?.power ?? -1);
    return (costOf(a) ?? 0) - (costOf(b) ?? 0) || (getCardDisplayName(a) ?? '').localeCompare(getCardDisplayName(b) ?? '');
  });
  const dupNames = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of DECK_CARDS) {
      const n = (getCardDisplayName(c) ?? '').toLowerCase();
      if (n) counts.set(n, (counts.get(n) ?? 0) + 1);
    }
    return new Set([...counts.entries()].filter(([, n]) => n > 1).map(([k]) => k));
  }, [locale]);
  const filtersOn = Boolean(q) || type !== 'all' || color !== 'all' || cost !== 'all' || rarity !== 'all' || setCode !== 'all' || sort !== 'default';
  const clearFilters = () => { setQuery(''); setType('all'); setColor('all'); setCost('all'); setRarity('all'); setSetCode('all'); setSort('default'); };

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
  const costCurve = rows.reduce((acc, { card, n }) => {
    const k = costOf(card) ?? 0;
    const bucket = k >= 5 ? 5 : Math.max(0, k);
    acc[bucket] += n;
    return acc;
  }, [0, 0, 0, 0, 0, 0]);

  const inspect = (c: CardData) => onInspect(c, c.id === working.leaderId ? leaderArt : c.id, deckCosmetics(working.key, cosmetics).sleeve);

  return (
    <div className={'db-shell' + (pane === 'deck' ? ' show-deck' : '') + (deckOpen ? ' deck-open' : '')}>
      <header className="db-head">
        <button type="button" className="db-back" onClick={goHome} aria-label={tr('common.back')}><ChevronLeftIcon /></button>
        <button type="button" className="db-deck-pick" aria-haspopup="dialog" aria-expanded={picker === 'decks'} onClick={() => setPicker('decks')}>
          <ArtImg src={deckCoverArt(working.key, working.leaderId, cosmetics)} alt="" />
          <span>
            <b>{working.name}</b>
            <small>{fmt(working.format)} · {getCardDisplayName(leader)}{custom ? (v.ok ? tr('db.custom') : tr('db.draft')) : tr('db.starter')}</small>
          </span>
          <ChevronDownIcon />
        </button>
        <div className="db-head-acts" ref={menuRef}>
          <button type="button" className="db-icon-btn" aria-label={tr('db.actions')} aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)}><MoreIcon /></button>
          {menuOpen && (
            <div className="db-menu" role="menu">
              <button type="button" role="menuitem" onClick={onNew}><PlusIcon />{tr('db.newDeck')}</button>
              {editing && <button type="button" role="menuitem" onClick={() => { setRename(working.name); setPicker('rename'); setMenuOpen(false); }}><PencilIcon />{tr('db.rename')}</button>}
              <button type="button" role="menuitem" onClick={() => onDuplicate(working)}><CopyIcon />{tr('db.duplicate')}</button>
              <button type="button" role="menuitem" onClick={() => { setImportText(''); setImportErr(null); setCopiedMode(null); setPicker('io'); setMenuOpen(false); }}><CopyIcon />{tr('db.importExport')}</button>
              {persisted && <button type="button" role="menuitem" onClick={() => { onEditCover(working.key); setMenuOpen(false); }}><PencilIcon />{tr('home.customize')}</button>}
              {custom && persisted && <button type="button" role="menuitem" className="danger" data-sfx="none" onClick={() => { if (confirm(tr('db.deleteConfirm', { name: working.name }))) { onDelete(working.key); playDeckDelete(); setDraft(null); setBaseline(null); setSelectedKey(decks.find((d) => d.key !== working.key)?.key ?? ''); } setMenuOpen(false); }}><TrashIcon />{tr('settings.delete')}</button>}
            </div>
          )}
        </div>
      </header>

      <div className="db-split">
        <button type="button" className="db-leader-preview" onClick={openLeaders} aria-label={tr('db.changeLeaderAria', { name: getCardDisplayName(leader) ?? leader.id })}>
          <LeaderFace card={leader} artId={leaderArt} />
          <small>{getCardDisplayName(leader)}</small>
        </button>
        <div className="db-acts">
          <div className={'db-count' + (v.ok ? ' ok' : ' bad')} role="status">{total}/{size}<small>{v.ok ? tr('db.legal') : tr('db.incomplete')}</small></div>
          <button type="button" className="db-act" onClick={openLeaders}>{tr('db.changeLeader')}</button>
          {editing ? (
            <button type="button" className="db-save" data-sfx="none" onClick={save}><CheckIcon />{tr('common.save')}</button>
          ) : (
            <button type="button" className="db-save" onClick={() => onDuplicate(working)}><CopyIcon />{tr('db.duplicate')}</button>
          )}
          <button type="button" className="db-act" data-sfx="none" onClick={saveAndExit}>{tr('db.saveExit')}</button>
        </div>
      </div>

      <div className="db-tools">
        <div className="db-chips-wrap">
          <div className="db-chips" role="toolbar" aria-label={tr('db.filters')}>
            <button type="button" className={'db-chip db-search-btn' + (searchOpen || q ? ' on' : '')} aria-label={tr('common.searchCards')} aria-expanded={searchOpen} onClick={() => setSearchOpen((o) => !o)}><SearchIcon /></button>
            {TYPE_CHIPS.map(([k, t]) => <button type="button" key={k} className={'db-chip' + (type === k ? ' on' : '')} onClick={() => setType(k)}>{tr(t as MessageKey)}</button>)}
            {COLOR_CHIPS.map((k) => <button type="button" key={k} className={'db-chip c-' + k + (color === k ? ' on' : '')} onClick={() => setColor(k)}>{k === 'all' ? tr('common.all') : k === 'red' ? tr('common.red') : k === 'blue' ? tr('common.blue') : tr('common.green')}</button>)}
            {SORT_CHIPS.map(([k, t]) => <button type="button" key={'s-' + k} className={'db-chip' + (sort === k ? ' on' : '')} onClick={() => setSort(k)}>{tr('db.sort')} {tr(t as MessageKey)}</button>)}
            {COST_CHIPS.map(([k, t]) => <button type="button" key={k} className={'db-chip' + (cost === k ? ' on' : '')} onClick={() => setCost(k)}>{t === 'cost1' ? tr('db.costN', { n: 1 }) : t === 'cost2' ? tr('db.costN', { n: 2 }) : tr(t as MessageKey)}</button>)}
            {RARITY_CHIPS.map((k) => <button type="button" key={k} className={'db-chip' + (rarity === k ? ' on' : '')} onClick={() => setRarity(k)}>{k === 'all' ? tr('db.anyRarity') : k}</button>)}
            {SET_CHIPS.map(([k, t]) => <button type="button" key={k} className={'db-chip' + (setCode === k ? ' on' : '')} onClick={() => setSetCode(k)}>{t === 'DD01' || t === 'DD02' ? t : tr(t as MessageKey)}</button>)}
            {filtersOn && <button type="button" className="db-chip clear" onClick={clearFilters}>{tr('common.clear')}</button>}
          </div>
        </div>
        <div className={'db-search-wrap' + (searchOpen ? ' open' : '')} aria-hidden={!searchOpen}>
          <div className="db-search-inner">
            <label className="db-search">
              <SearchIcon />
              <input ref={searchRef} type="search" tabIndex={searchOpen ? 0 : -1} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tr('common.searchCards')} aria-label={tr('common.searchCards')} />
              <button type="button" className="db-search-x" tabIndex={searchOpen ? 0 : -1} aria-label={tr('db.closeSearch')} onClick={() => { setQuery(''); setSearchOpen(false); }}><CloseIcon /></button>
            </label>
          </div>
        </div>
      </div>

      <div className="db-seg" role="tablist" aria-label={tr('db.views')}>
        <button type="button" role="tab" aria-selected={pane === 'pool'} className={pane === 'pool' ? 'on' : ''} onClick={() => setPane('pool')}>{tr('db.cardPool')}</button>
        <button type="button" role="tab" aria-selected={pane === 'deck'} className={pane === 'deck' ? 'on' : ''} onClick={() => setPane('deck')}>{tr('db.yourDeckCount')} {total}/{size}</button>
      </div>

      <div className="db-body">
        <section className="db-pool" aria-label={tr('db.cardPool')}>
          {!editing && (
            <div className="db-readonly-banner" role="status">
              <span><b>{tr('db.starterReadonly')}</b><small>{tr('db.dupToEdit')}</small></span>
              <button type="button" className="db-save" onClick={() => onDuplicate(working)}><CopyIcon />{tr('db.duplicateToEdit')}</button>
            </div>
          )}
          {offColor.length > 0 && <p className="db-note">{tr('db.offColor')} {offColor.map((id) => getCardDisplayName(requireCard(id)) + ' ×' + working.counts[id]).join(', ')}{tr('db.offColorFix')}</p>}
          {!v.ok && editing && <p className="db-note">{v.errors.join(' · ')}</p>}
          {custom && !editing && !v.ok && <p className="db-note">{tr('db.notLegal')} {v.errors.join('; ')}</p>}
          <div className="db-grid">
            {pool.map((c) => {
              const n = working.counts[c.id] ?? 0;
              const atMax = n >= max;
              const off = offColor.includes(c.id);
              return (
                <article key={c.id} className={'db-tile' + (n ? ' has' : '') + (atMax ? ' maxed' : '') + (off ? ' off' : '')}>
                  <button type="button" className="db-tile-art" aria-label={tr(editing ? 'db.addCard' : 'db.inspectCard', { name: getCardDisplayName(c) ?? c.id })} disabled={editing && atMax && n === 0} onClick={() => (editing && !atMax ? setCount(c.id, 1) : inspect(c))}>
                    <ArtImg src={artOf(c.id)} alt="" />
                    {n > 0 && <b className="db-qty">×{n}</b>}
                    {costOf(c) != null && <i className="db-cost">{costOf(c)}</i>}
                  </button>
                  <div className="db-tile-meta">
                    <span className="db-tile-name">
                      <em>{getCardDisplayName(c)}</em>
                      {dupNames.has((getCardDisplayName(c) ?? '').toLowerCase()) && <small className="db-dup-id">{disambigBadge(c)}</small>}
                    </span>
                    <button type="button" className="db-inspect" aria-label={tr('db.inspectCard', { name: getCardDisplayName(c) ?? c.id })} onClick={() => inspect(c)}><InfoIcon /></button>
                  </div>
                  {editing && (
                    <div className="db-step">
                      <button type="button" aria-label={tr('db.removeCard', { name: getCardDisplayName(c) ?? c.id })} disabled={!n} onClick={() => setCount(c.id, -1)}>−</button>
                      <b>{n}</b>
                      <button type="button" aria-label={tr('db.addCard', { name: getCardDisplayName(c) ?? c.id })} disabled={atMax} onClick={() => setCount(c.id, 1)}>+</button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
          {pool.length === 0 && <p className="db-empty">{tr('gallery.noMatch')}</p>}
        </section>

        <aside className="db-panel" aria-label={tr('setup.yourDeckLabel')}>
          <DeckPanel
            deck={working} editing={editing} total={total} size={size} max={max}
            typeCounts={typeCounts} costCounts={costCounts} costCurve={costCurve} validation={v} leader={leader} leaderArt={leaderArt}
            onFormat={(f) => draft && setDraft({ ...draft, format: f, counts: Object.fromEntries(Object.entries(draft.counts).map(([id, n]) => [id, Math.min(n, FORMATS[f].maxCopies)])) })}
            onDuplicate={() => onDuplicate(working)}
            onOpenIo={() => { setImportText(''); setImportErr(null); setCopiedMode(null); setPicker('io'); }}
            onInspect={inspect} onCount={setCount}
          />
        </aside>
      </div>

      <div className="db-dock">
        <button type="button" className="db-dock-bar" aria-expanded={deckOpen || pane === 'deck'} onClick={() => { setDeckOpen((o) => !o); setPane((p) => (p === 'deck' ? 'pool' : 'deck')); }}>
          <span>
            <b>{tr('pvp.yourDeck')}</b>
            <small>{typeCounts.ch}  {tr('db.charactersCount')} {typeCounts.ex}  {tr('db.exCost')} {costCounts.c1}/{costCounts.c2}</small>
          </span>
          <i className={'db-count' + (v.ok ? ' ok' : ' bad')}>{total}/{size}</i>
          <ChevronDownIcon />
        </button>
      </div>

      {picker === 'decks' && (
        <div className="db-scrim" onClick={() => setPicker(null)}>
          <div className="db-sheet" role="dialog" aria-label={tr('db.chooseDeck')} onClick={(e) => e.stopPropagation()}>
            <div className="db-sheet-head"><h2>{tr('db.yourDecks')}</h2><button type="button" className="db-icon-btn" aria-label={tr('common.close')} onClick={() => setPicker(null)}><CloseIcon /></button></div>
            <button type="button" className="db-save wide" onClick={onNew}><PlusIcon />{tr('db.newDeck')}</button>
            <div className="db-deck-list">
              {decks.map((d) => {
                const dv = isCustomKey(d.key) ? validateDeck(d) : { ok: true, errors: [] };
                return (
                  <button type="button" key={d.key} className={'db-deck-row' + (d.key === working.key && !unsavedNew ? ' on' : '')} onClick={() => loadDeck(d.key)}>
                    <ArtImg src={deckCoverArt(d.key, d.leaderId, cosmetics)} alt="" />
                    <span><b>{d.name}</b><small>{fmt(d.format)} · {getCardDisplayName(requireCard(d.leaderId))}{isCustomKey(d.key) ? (dv.ok ? tr('db.custom') : tr('db.draft')) : tr('db.starter')}</small></span>
                    <em>{deckCount(d)}</em>
                  </button>
                );
              })}
              {unsavedNew && draft && (
                <div className="db-deck-row on">
                  <ArtImg src={deckCoverArt(draft.key, draft.leaderId, cosmetics)} alt="" />
                  <span><b>{draft.name}</b><small>{tr('db.unsavedDraft')}</small></span>
                  <em>{deckCount(draft)}</em>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {picker === 'leaders' && (
        <div className="db-scrim" onClick={() => { setPicker(null); setPendingLeader(null); }}>
          <div className="db-sheet" role="dialog" aria-label={tr('db.chooseLeader')} onClick={(e) => e.stopPropagation()}>
            <div className="db-sheet-head"><h2>{tr('common.leader')}</h2><button type="button" className="db-icon-btn" aria-label={tr('common.close')} onClick={() => { setPicker(null); setPendingLeader(null); }}><CloseIcon /></button></div>
            <div className="db-leaders" role="radiogroup" aria-label={tr('common.leader')}>
              {LEADERS.map((l) => (
                <button type="button" role="radio" aria-checked={working.leaderId === l.id} key={l.id} className={'db-leader' + (working.leaderId === l.id ? ' on' : '')} onClick={() => pickLeader(l.id)}>
                  <span className="db-leader-art"><ArtImg artId={l.id} src={artOf(l.id)} alt="" /></span>
                  <span>{getCardDisplayName(l)}<small>{l.color}  {tr('common.leader')}</small></span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {picker === 'arts' && pendingLeader && (
        <div className="db-scrim" onClick={() => setPicker('leaders')}>
          <div className="db-sheet" role="dialog" aria-label={tr('db.chooseLeaderArt')} onClick={(e) => e.stopPropagation()}>
            <div className="db-sheet-head">
              <button type="button" className="db-icon-btn" aria-label={tr('db.backToLeaders')} onClick={() => setPicker('leaders')}><ChevronLeftIcon /></button>
              <h2>{getCardDisplayName(requireCard(pendingLeader))}</h2>
              <button type="button" className="db-icon-btn" aria-label={tr('common.close')} onClick={() => { setPicker(null); setPendingLeader(null); }}><CloseIcon /></button>
            </div>
            <p className="db-note">{tr('db.chooseArtNote')}</p>
            <div className="db-arts" role="listbox" aria-label={tr('db.unlockedArt')}>
              {artChoices.map((opt) => {
                const on = working.leaderId === pendingLeader && leaderArt === opt.id;
                return (
                  <button type="button" role="option" aria-selected={on} key={opt.id} className={'db-art-opt' + (on ? ' on' : '')} onClick={() => applyLeader(pendingLeader, opt.id)}>
                    <LeaderFace card={requireCard(pendingLeader)} artId={opt.id} />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {picker === 'rename' && draft && (
        <div className="db-scrim centered" onClick={() => setPicker(null)}>
          <form className="db-sheet centered" role="dialog" aria-label={tr('db.renameAria')} onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); setDraft({ ...draft, name: rename.trim() || tr('db.customDeck') }); setPicker(null); }}>
            <div className="db-sheet-head"><h2>{tr('db.renameDeck')}</h2><button type="button" className="db-icon-btn" aria-label={tr('common.close')} onClick={() => setPicker(null)}><CloseIcon /></button></div>
            <label className="db-label" htmlFor="db-rename">{tr('db.deckName')}</label>
            <input id="db-rename" className="db-name" value={rename} maxLength={32} onChange={(e) => setRename(e.target.value)} autoFocus />
            <button type="submit" className="db-save wide">{tr('db.saveName')}</button>
          </form>
        </div>
      )}

      {picker === 'io' && (
        <div className="db-scrim centered" onClick={() => setPicker(null)}>
          <div className="db-sheet centered db-io" role="dialog" aria-modal="true" aria-label={tr('db.ioAria')} onClick={(e) => e.stopPropagation()}>
            <div className="db-sheet-head">
              <h2>{tr('db.importExport')}</h2>
              <button type="button" className="db-icon-btn" aria-label={tr('common.close')} onClick={() => setPicker(null)}><CloseIcon /></button>
            </div>
            <label className="db-label">Export "{working.name}"</label>
            <div className="db-io-copy">
              <button type="button" className="db-act" onClick={() => { navigator.clipboard?.writeText(exportDeckCode(working)).catch(() => {}); setCopiedMode('code'); }}>
                <CopyIcon />{copiedMode === 'code' ? tr('db.copiedCode') : tr('db.copyCode')}
              </button>
              <button type="button" className="db-act" onClick={() => { navigator.clipboard?.writeText(exportDeckText(working)).catch(() => {}); setCopiedMode('text'); }}>
                <CopyIcon />{copiedMode === 'text' ? tr('db.copiedList') : tr('db.copyList')}
              </button>
            </div>
            <textarea className="db-io-box" readOnly rows={2} value={exportDeckCode(working)} aria-label={tr('db.exportCodeAria')} onFocus={(e) => e.currentTarget.select()} />
            <label className="db-label" htmlFor="db-import-in">{tr('db.importLabel')}</label>
            <textarea
              id="db-import-in"
              className="db-io-box"
              rows={4}
              placeholder={tr('db.importPlaceholder')}
              value={importText}
              onChange={(e) => { setImportText(e.target.value); setImportErr(null); }}
            />
            {importErr && <p className="db-note">{importErr}</p>}
            <button
              type="button"
              className="db-save wide"
              data-sfx="none"
              onClick={() => {
                const res = importDeckText(importText);
                if (!res.ok) { setImportErr(res.error); return; }
                onSave(res.deck);
                playDeckSave();
                setDraft(res.deck);
                setBaseline(cloneDeck(res.deck));
                setSelectedKey(res.deck.key);
                setPicker(null);
              }}
            >
              <CheckIcon />{tr('db.importAs')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function DeckPanel({ deck, editing, total, size, max, typeCounts, costCounts, costCurve, validation, leader, leaderArt, onFormat, onDuplicate, onOpenIo, onInspect, onCount }: {
  deck: StarterDeck; editing: boolean; total: number; size: number; max: number;
  typeCounts: { ch: number; ex: number }; costCounts: { c1: number; c2: number; none: number }; costCurve: number[];
  validation: { ok: boolean; errors: string[] }; leader: CardData; leaderArt: string;
  onFormat: (f: StarterDeck['format']) => void; onDuplicate: () => void; onOpenIo: () => void;
  onInspect: (c: CardData) => void; onCount: (id: string, delta: number) => void;
}) {
  const curveMax = Math.max(1, ...costCurve);
  const curveLabels = ['0', '1', '2', '3', '4', '5+'];
  const rows = useMemo(() => Object.entries(deck.counts).map(([id, n]) => ({ card: requireCard(id), n })), [deck.counts]);
  return (
    <div className="db-panel-inner">
      {editing && (
        <div className="db-format" role="radiogroup" aria-label={tr('format.label')}>
          {(['standard', 'classic'] as const).map((f) => (
            <button type="button" role="radio" aria-checked={deck.format === f} key={f} className={deck.format === f ? 'on' : ''} onClick={() => onFormat(f)}>{fmt(f)}</button>
          ))}
        </div>
      )}
      {!editing && (
        <div className="db-readonly-banner compact" role="status">
          <span><b>{tr('db.starterReadonly')}</b><small>{tr('db.dupToEditShort')}</small></span>
          <button type="button" className="db-save" onClick={onDuplicate}><CopyIcon />{tr('db.duplicateToEdit')}</button>
        </div>
      )}
      <div className="db-panel-io">
        <button type="button" className="db-act" onClick={onOpenIo}><CopyIcon />{tr('db.importExport')}</button>
      </div>
      <div className="db-break" aria-label={tr('db.breakdown')}>
        <span style={{ flexGrow: Math.max(typeCounts.ch, 1) }}>{tr('common.characters')} {typeCounts.ch}</span>
        <span className="ex" style={{ flexGrow: Math.max(typeCounts.ex, 1) }}>{tr('common.ex')} {typeCounts.ex}</span>
      </div>
      <div className="db-curve" aria-label={tr('db.costCurve')}>
        {costCurve.map((count, i) => (
          <div key={curveLabels[i]} className="db-curve-col">
            <small>{count}</small>
            <div className="db-curve-track">
              <i style={{ height: count > 0 ? Math.max(14, Math.round((count / curveMax) * 100)) + '%' : '0%' }} />
            </div>
            <b>{curveLabels[i]}</b>
          </div>
        ))}
      </div>
      <p className="db-break-meta">{tr('db.cost1')} {costCounts.c1} &nbsp; {tr('db.cost2')} {costCounts.c2} &nbsp; {tr('db.noSupportDot')} {costCounts.none} &nbsp; {tr('db.max')} {max}  {tr('db.copies')}</p>
      {!validation.ok && <p className="db-note">{validation.errors.join(' · ')}</p>}
      <ul className="db-rows">
        <li className="lead">
          <button type="button" className="db-row-art" onClick={() => onInspect(leader)}><ArtImg artId={leaderArt} src={artOf(leaderArt)} alt="" /></button>
          <span>{getCardDisplayName(leader)}<small>{tr('common.leader')}</small></span>
          <b>×1</b>
        </li>
        {rows.map(({ card, n }) => (
          <li key={card.id}>
            <button type="button" className="db-row-art" onClick={() => onInspect(card)}><ArtImg src={artOf(card.id)} alt="" /></button>
            <span>{getCardDisplayName(card)}<small>{shownId(card.id) ? card.id + ' · ' : ''}{card.type === 'ex_character' ? tr('common.ex') : tr('common.character')}{costOf(card) != null ? tr('db.costSuffix', { n: costOf(card)! }) : ''}</small></span>
            {editing ? (
              <span className="db-step compact">
                <button type="button" aria-label={tr('db.removeCard', { name: getCardDisplayName(card) ?? card.id })} disabled={!n} onClick={() => onCount(card.id, -1)}>−</button>
                <b>{n}</b>
                <button type="button" aria-label={tr('db.addCard', { name: getCardDisplayName(card) ?? card.id })} disabled={n >= max} onClick={() => onCount(card.id, 1)}>+</button>
              </span>
            ) : <b>×{n}</b>}
          </li>
        ))}
        {rows.length === 0 && <li className="empty">{tr('db.emptyDeck')}</li>}
        <li className="tot"><span>{tr('db.mainDeck')}</span><b>{total}/{size}</b></li>
      </ul>
    </div>
  );
}
