import { useEffect, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import {
  applyAction, characterDamage, characterHealth, characterPower, chooseAction, createGame, deciderOf, getLegalActions,
  type Action, type CharacterState, type GameEvent, type GameEventType, type GameState, type PlayerId,
} from '../../engine';
import { getCard, requireCard, type CardData } from '../../data/cards';
import { STARTER_DECKS, expandCounts } from '../../data/starter-decks';
import { onCardActionVfx, type VfxKind } from './vfx/hooks';

const ART = import.meta.glob<string>('../../data/assets/**/*.webp', { eager: true, query: '?url', import: 'default' });
const artOf = (id: string) => { const a = getCard(id)?.art; return a ? ART['../../data/' + a] : undefined; };
const isFoil = (c: CardData) => c.type === 'ex_character' || ['L', 'SR', 'R'].includes(c.rarity ?? '');
const YOU: PlayerId = 'p1';
const AI: PlayerId = 'p2';
const PHASES = ['refresh', 'draw', 'main', 'end'] as const;

type Zone = 'hand' | 'char' | 'support' | 'leader' | 'summon';
interface Sel { owner: PlayerId; zone: Zone; cardId: string; uid?: string; slot?: number }
interface Setup { you: string; ai: string; seed: number }

const params = new URLSearchParams(location.search);
const randomSeed = () => Math.floor(Math.random() * 0x7fffffff);
const deckList = (key: string) => {
  const d = STARTER_DECKS.find((x) => x.key === key)!;
  return { leaderId: d.leaderId, cardIds: expandCounts(d.counts), summonCardId: d.summonCardId, chakraIds: d.chakraIds };
};
const sameFormat = (key: string) => STARTER_DECKS.filter((d) => d.format === STARTER_DECKS.find((x) => x.key === key)!.format);
function newGame(o: Setup): GameState {
  return createGame({ seed: o.seed, format: STARTER_DECKS.find((x) => x.key === o.you)!.format,
    decks: { p1: deckList(o.you), p2: deckList(o.ai) }, names: { p1: 'You', p2: 'AI' } });
}

function nameOfUid(s: GameState, uid: string): string {
  if (uid.startsWith('leader:')) return requireCard(s.players[uid.slice(7) as PlayerId].leaderId).name.en + ' (Leader)';
  for (const p of [s.players.p1, s.players.p2])
    for (const c of [...p.characters, ...p.hand, ...p.trash]) if (c?.uid === uid) return requireCard(c.cardId).name.en ?? uid;
  return uid;
}
const handCardId = (s: GameState, uid: string) => s.players[YOU].hand.find((h) => h.uid === uid)?.cardId;

function actionsFor(s: GameState, legal: Action[], sel: Sel): Action[] {
  if (sel.owner !== YOU) return [];
  return legal.filter((a) => {
    switch (a.type) {
      case 'SUMMON': case 'SUMMON_EX': case 'SET_SUPPORT': case 'ACTIVATE_SUPPORT_FROM_HAND':
        return sel.zone === 'hand' && handCardId(s, a.handUid) === sel.cardId;
      case 'ACTIVATE_SUPPORT': return sel.zone === 'support' && a.slot === sel.slot;
      case 'ACTIVATE_CHARACTER': return sel.zone === 'char' && a.uid === sel.uid;
      case 'DECLARE_ATTACK': return a.attackerKind === 'leader' ? sel.zone === 'leader' : sel.zone === 'char' && a.attackerUid === sel.uid;
      case 'LEADER_EFFECT': case 'RECOVERY': return sel.zone === 'leader';
      default: return false;
    }
  });
}

function label(s: GameState, a: Action): string {
  const targets = 'targets' in a && a.targets?.length ? ' → ' + a.targets.map((t) => nameOfUid(s, t)).join(', ') : '';
  switch (a.type) {
    case 'SUMMON': return 'Summon';
    case 'SUMMON_EX': return 'EX Summon · trash ' + a.payment.map((u) => nameOfUid(s, u)).join(' + ');
    case 'SET_SUPPORT': return 'Set Support';
    case 'ACTIVATE_SUPPORT_FROM_HAND': case 'ACTIVATE_SUPPORT': {
      const id = a.type === 'ACTIVATE_SUPPORT' ? s.players[YOU].supports[a.slot]!.cardId : handCardId(s, a.handUid)!;
      return 'Play Support (' + (requireCard(id).support?.cost ?? 0) + ' Chakra)' + targets;
    }
    case 'ACTIVATE_CHARACTER': return 'Activate Skill';
    case 'DECLARE_ATTACK': return 'Attack → ' + (a.targetKind === 'leader' ? 'Leader' : nameOfUid(s, a.targetUid!));
    case 'LEADER_EFFECT': return 'Leader Effect';
    case 'RECOVERY': return 'Recovery · refresh Chakra';
    default: return a.type;
  }
}

const VERB: Partial<Record<GameEventType, string>> = {
  summon: 'summoned', ex_summon: 'EX summoned', set_support: 'set a Support', support_activated: 'activated', negate: 'negated with',
  attack_declared: 'attacked with', ko: 'lost', leader_effect: 'used', character_ability: 'activated', recovery: 'used Recovery',
  mulligan: 'redrew the hand', keep_hand: 'kept the hand', win: 'won the match',
};
function eventText(e: GameEvent | undefined): string {
  const verb = e && VERB[e.type];
  if (!e || !verb) return '';
  const who = e.player === YOU ? 'You' : e.player === AI ? 'AI' : '';
  const name = e.type === 'set_support' ? '' : e.characterName ?? ''; // set Supports stay hidden
  return [who, verb, name].filter(Boolean).join(' ');
}

function Card({ id, className = '', onClick, style, back, children }:
  { id: string; className?: string; onClick?: () => void; style?: CSSProperties; back?: boolean; children?: ReactNode }) {
  const c = getCard(id);
  return (
    <button type="button" className={'card ' + (c && !back && isFoil(c) ? 'foil ' : '') + className} style={{ ...style, '--cc': c?.color ? 'var(--' + c.color + ')' : 'var(--brand-gold)' } as CSSProperties}
      onClick={onClick} aria-label={back ? 'Face-down card' : c?.name.en ?? id}>
      {back ? <span className="back" /> : <img src={artOf(id)} alt="" draggable={false} />}
      {children}
    </button>
  );
}

export function App() {
  const [setup, setSetup] = useState<Setup>(() => {
    const you = params.get('deck') ?? STARTER_DECKS[0].key;
    return { you, ai: params.get('ai') ?? sameFormat(you).find((d) => d.key !== you)!.key, seed: Number(params.get('seed') ?? randomSeed()) };
  });
  const [s, setS] = useState(() => newGame(setup));
  const [sel, setSel] = useState<Sel | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [tgt, setTgt] = useState<Sel | null>(null); // attacker in Attack Targeting Mode
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [fx, setFx] = useState<{ kind: VfxKind; key: number } | null>(null);
  const [banner, setBanner] = useState<{ text: string; key: number } | null>(null);
  const [ticker, setTicker] = useState('');

  // AI pacing: one action per natural beat so the player can watch it play.
  useEffect(() => {
    if (deciderOf(s) !== AI) return;
    const t = setTimeout(() => setS((cur) => (cur === s ? applyAction(s, chooseAction(s, AI)) : cur)), 450 + Math.random() * 200);
    return () => clearTimeout(t);
  }, [s]);

  // Engine event stream -> VFX hooks, default flashes, turn banner, ticker.
  useEffect(() => {
    for (const e of s.events) {
      const kind = onCardActionVfx(e);
      if (kind) setFx({ kind, key: e.seq });
      if (e.type === 'turn_start') setBanner({ text: s.activePlayer === YOU ? 'YOUR TURN' : 'OPPONENT TURN', key: e.seq });
      const text = eventText(e);
      if (text) setTicker(text);
    }
  }, [s]);
  useEffect(() => { if (!banner) return; const t = setTimeout(() => setBanner(null), 1300); return () => clearTimeout(t); }, [banner]);

  const decider = deciderOf(s);
  const legal = decider === YOU ? getLegalActions(s, YOU) : [];
  const act = (a: Action) => { setSel(null); setTgt(null); setS((cur) => applyAction(cur, a)); };
  const start = (o: Setup) => { setSetup(o); setS(newGame(o)); setSel(null); setTgt(null); setDrawer(false); setTicker(''); };
  const hasActs = (q: Sel) => actionsFor(s, legal, q).length > 0;
  const atk = s.pendingAttack;
  const attacks = tgt ? actionsFor(s, legal, tgt).filter((a): a is Extract<Action, { type: 'DECLARE_ATTACK' }> => a.type === 'DECLARE_ATTACK') : [];
  const targeting = attacks.length > 0; // auto-exits if the attacker loses its legal attacks
  useEffect(() => {
    if (!targeting) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setTgt(null);
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [targeting]);
  /** In targeting mode: the DECLARE_ATTACK that hits this opponent card, if legal. */
  const targetAction = (owner: PlayerId, zone: Zone, uid?: string) =>
    targeting && owner === AI ? attacks.find((a) => (zone === 'leader' ? a.targetKind === 'leader' : zone === 'char' && a.targetUid === uid)) : undefined;
  const isAttacker = (owner: PlayerId, zone: Zone, uid?: string) => targeting && owner === YOU && tgt!.zone === zone && tgt!.uid === uid;
  /** Board tap: execute the attack on a legal target, ignore everything else while targeting, else inspect. */
  const tap = (q: Sel, hit?: Action) => () => (hit ? act(hit) : targeting ? undefined : setSel(q));

  const leaderOf = (p: PlayerId) => {
    const pl = s.players[p];
    const q: Sel = { owner: p, zone: 'leader', cardId: pl.leaderId };
    const hit = targetAction(p, 'leader');
    return <Card id={pl.leaderId} onClick={tap(q, hit)}
      className={'leader ' + (hit ? 'tgt ' : '') + (isAttacker(p, 'leader') ? 'attacker ' : '') + (pl.leaderRested ? 'rested ' : '') + (hasActs(q) ? 'legal ' : '') +
        (atk?.attackerUid === 'leader:' + p ? 'lunging ' : '') + (atk?.targetKind === 'leader' && atk.attacker !== p ? 'targeted' : '')} />;
  };

  const hud = (p: PlayerId) => {
    const pl = s.players[p];
    return (
      <div className={'hud ' + (s.activePlayer === p ? 'active' : '')}>
        {leaderOf(p)}
        <div className="hud-info">
          <div className="hud-name">{pl.name}<small>{requireCard(pl.leaderId).name.en}</small></div>
          <div className="hud-stats">
            <span key={pl.life} className="life" aria-label={'Life ' + pl.life}>{pl.life}</span>
            <span className="chakra" aria-label={pl.chakra.filter((c) => c.faceUp).length + ' Chakra'}>
              {pl.chakra.map((c) => <i key={c.uid} className={c.faceUp ? 'on' : ''} />)}
            </span>
          </div>
        </div>
        <div className="piles">
          <span><b>{pl.hand.length}</b>Hand</span><span><b>{pl.deck.length}</b>Deck</span><span><b>{pl.trash.length}</b>Trash</span>
        </div>
        <Card id={pl.summonCardId} className={'summon ' + (pl.summonRested ? 'rested' : '')} onClick={() => !targeting && setSel({ owner: p, zone: 'summon', cardId: pl.summonCardId })} />
        {p === AI && <button type="button" className="menu-btn" disabled={targeting} aria-label="Match menu" onClick={() => setDrawer(true)}><i /><i /><i /></button>}
      </div>
    );
  };

  const charRow = (p: PlayerId) => (
    <div className={'row chars ' + p}>
      {s.players[p].characters.map((c: CharacterState | null, i) => {
        if (!c) return <div key={'e' + i} className="slot" />;
        const q: Sel = { owner: p, zone: 'char', cardId: c.cardId, uid: c.uid };
        const card = requireCard(c.cardId);
        const hp = characterHealth(c) - c.damage;
        return (
          <div key={c.uid} className={'char ' + (targetAction(p, 'char', c.uid) ? 'tgt ' : '') + (isAttacker(p, 'char', c.uid) ? 'attacker ' : '') + (card.type === 'ex_character' ? 'ex ' : '') + (atk?.attackerUid === c.uid ? 'lunging ' : '') + (atk?.targetUid === c.uid ? 'targeted' : '')}>
            <Card id={c.cardId} className={(c.rested ? 'rested ' : '') + (hasActs(q) ? 'legal' : '')} onClick={tap(q, targetAction(p, 'char', c.uid))} />
            <span className="pw">{characterPower(c, s.turn)}</span>
            <span className="dm">{characterDamage(c)}</span>
            <span key={c.damage} className={'hp ' + (c.damage ? 'hurt' : '')}>{hp}</span>
          </div>
        );
      })}
    </div>
  );

  const supportRow = (p: PlayerId) => (
    <div className="row supports">
      {s.players[p].supports.map((x, slot) => {
        if (!x) return <div key={'e' + slot} className="sslot" />;
        const hidden = p === AI && !x.revealed;
        const q: Sel = { owner: p, zone: 'support', cardId: x.cardId, slot };
        return <Card key={x.uid} id={x.cardId} back={hidden} className={'set ' + (hasActs(q) ? 'legal' : '')} onClick={hidden ? undefined : () => !targeting && setSel(q)} />;
      })}
    </div>
  );

  const hand = s.players[YOU].hand;
  const step = hand.length > 1 ? Math.max(44, Math.min(76, (374 - 100) / (hand.length - 1))) : 0; // >=44px visible per card; tray scrolls beyond that
  const legalHand = new Set(legal.flatMap((a) => ('handUid' in a ? [handCardId(s, a.handUid)] : [])));

  let prompt = 'AI is thinking…';
  let cta: ReactNode = null;
  if (targeting) {
    prompt = 'Tap a target for ' + (requireCard(tgt!.cardId).name.en ?? '');
    cta = <button type="button" className="btn ghost" onClick={() => setTgt(null)}>Cancel</button>;
  } else if (s.winner) prompt = '';
  else if (s.pendingChoice?.player === YOU) prompt = 'Choose a card for the effect';
  else if (s.awaitingMulligan === YOU) {
    prompt = 'Keep this opening hand?';
    cta = <><button type="button" className="btn ghost" onClick={() => act({ type: 'MULLIGAN', player: YOU, keep: false })}>Redraw</button>
      <button type="button" className="btn" onClick={() => act({ type: 'MULLIGAN', player: YOU, keep: true })}>Keep</button></>;
  } else if (decider === YOU && s.step === 'counter') {
    prompt = 'Respond with a set Support, or pass';
    cta = <button type="button" className="btn" onClick={() => act({ type: 'PASS', player: YOU })}>Pass</button>;
  } else if (decider === YOU) {
    prompt = 'Tap a glowing card to act';
    cta = <button type="button" className="btn" onClick={() => act({ type: 'END_TURN', player: YOU })}>End Turn</button>;
  }

  const selCard = sel && requireCard(sel.cardId);
  const selActs = sel ? actionsFor(s, legal, sel) : [];
  const tilt = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--mx', ((e.clientX - r.left) / r.width) * 100 + '%');
    e.currentTarget.style.setProperty('--my', ((e.clientY - r.top) / r.height) * 100 + '%');
  };

  return (
    <div className={'app ' + (reduced ? 'reduced ' : '') + (targeting ? 'targeting' : '')}>
      <main className="frame">
        <section className="side opp">{hud(AI)}{supportRow(AI)}{charRow(AI)}</section>

        <section className={'center ' + (s.activePlayer === YOU ? 'mine' : 'theirs')}>
          <div className="phasebar">
            <div className="turn"><b>{s.turn}</b><small>{s.activePlayer === YOU ? 'Your turn' : 'Opponent'}</small></div>
            <ol className="phases">{PHASES.map((p) => <li key={p} className={p === s.phase ? 'on' : ''}>{p}</li>)}</ol>
          </div>
          <div className="actionbar">
            <div className="status">
              {!targeting && (atk || s.chain.length > 0) ? (
                <div className="chain" aria-live="polite">
                  {atk && <span className="atk">⚔ {nameOfUid(s, atk.attackerUid)} → {atk.targetKind === 'leader' ? 'Leader' : nameOfUid(s, atk.targetUid!)}</span>}
                  {s.chain.map((l, i) => <img key={l.uid + i} src={artOf(l.cardId)} alt={requireCard(l.cardId).name.en ?? ''} className={l.player} />)}
                  <span className="prio">{s.priority === YOU ? 'Your priority' : s.priority === AI ? 'AI priority' : 'Resolving'}</span>
                </div>
              ) : <span className="prompt">{prompt}</span>}
              <span className="ticker">{ticker}</span>
            </div>
            <div className="cta">{cta}</div>
          </div>
        </section>

        <section className="side you">{charRow(YOU)}{supportRow(YOU)}{hud(YOU)}</section>

        <section className="hand" aria-label="Your hand">
          <div className="fan" style={{ width: step * Math.max(0, hand.length - 1) + 100 }}>
            {hand.map((h, i) => {
              const off = i - (hand.length - 1) / 2;
              return <Card key={h.uid} id={h.cardId} className={'in-hand ' + (legalHand.has(h.cardId) ? 'legal' : '')}
                style={{ left: i * step, rotate: off * 2.5 + 'deg', translate: '0 ' + off * off * 2.2 + 'px', zIndex: i } as CSSProperties}
                onClick={() => !targeting && setSel({ owner: YOU, zone: 'hand', cardId: h.cardId, uid: h.uid })} />;
            })}
          </div>
        </section>

        {banner && <div key={banner.key} className={'banner ' + (s.activePlayer === YOU ? 'mine' : 'theirs')}><span>{banner.text}</span><small>Turn {s.turn}</small></div>}
        {fx && <div key={fx.key} className={'fx fx-' + fx.kind} />}

        {sel && selCard && (
          <div className="scrim" onClick={() => setSel(null)}>
            <div className="inspector" role="dialog" aria-label={selCard.name.en ?? ''} onClick={(e) => e.stopPropagation()}>
              <div className={'insp-art ' + (isFoil(selCard) ? 'foil' : '')} onPointerMove={tilt} style={{ '--cc': selCard.color ? 'var(--' + selCard.color + ')' : 'var(--brand-gold)' } as CSSProperties}>
                <img src={artOf(selCard.id)} alt={selCard.name.en ?? ''} />
              </div>
              <div className="insp-body">
                <div className="insp-meta">{selCard.id} · {selCard.type.replace('_', ' ')}{selCard.rarity ? ' · ' + selCard.rarity : ''}{selCard.color ? ' · ' + selCard.color : ''}</div>
                <h2>{selCard.name.en}</h2>
                <div className="insp-stats">
                  {(['power', 'damage', 'health', 'life'] as const).map((k) => selCard.stats[k] != null && <span key={k} className={k}><small>{k}</small>{selCard.stats[k]}</span>)}
                </div>
                {selCard.traits.length > 0 && <div className="traits">{selCard.traits.join(' · ')}</div>}
                {selCard.skills.map((sk, i) => <p key={i}>{sk.labels.length > 0 && <b>{sk.labels.join(' · ')} </b>}{sk.text.en}</p>)}
                {selCard.support && <p className="support"><b>Support · {selCard.support.cost} Chakra · {selCard.support.timing} </b>{selCard.support.text.en}</p>}
                {selActs.length > 0 && <div className="actions">
                  {selActs.some((a) => a.type === 'DECLARE_ATTACK') && <button type="button" className="btn" onClick={() => { setTgt(sel); setSel(null); }}>Attack</button>}
                  {selActs.filter((a) => a.type !== 'DECLARE_ATTACK').map((a, i) => <button type="button" key={i} className="btn" onClick={() => act(a)}>{label(s, a)}</button>)}
                </div>}
              </div>
              <button type="button" className="close" aria-label="Close" onClick={() => setSel(null)}>×</button>
            </div>
          </div>
        )}

        {s.pendingChoice?.player === YOU && (
          <div className="scrim">
            <div className="sheet">
              <h3>{requireCard(s.pendingChoice.source).name.en}: choose</h3>
              <div className="choices">
                {s.pendingChoice.options.map((o) => (
                  <button type="button" key={o.key} className="choice" onClick={() => act({ type: 'RESOLVE_CHOICE', player: YOU, key: o.key })}>
                    <img src={artOf(o.cardId)} alt="" /><span>{requireCard(o.cardId).name.en}<small>{o.owner === YOU ? 'Your' : 'AI'} {o.zone}</small></span>
                  </button>
                ))}
              </div>
              {s.pendingChoice.cancellable && <button type="button" className="btn ghost" onClick={() => act({ type: 'RESOLVE_CHOICE', player: YOU, key: null })}>Skip</button>}
            </div>
          </div>
        )}

        {s.winner && (
          <div className="scrim">
            <div className={'sheet result ' + (s.winner === YOU ? 'win' : 'lose')}>
              <h2>{s.winner === YOU ? 'Victory' : 'Defeat'}</h2>
              <p>{s.winReason === 'deck_out' ? 'Deck out' : s.winReason === 'self_damage' ? 'Self damage' : 'Leader Life reached 0'} · Turn {s.turn}</p>
              <button type="button" className="btn" onClick={() => start({ ...setup, seed: randomSeed() })}>Rematch</button>
              <button type="button" className="btn ghost" onClick={() => setDrawer(true)}>Change decks</button>
            </div>
          </div>
        )}

        {drawer && (
          <div className="scrim" onClick={() => setDrawer(false)}>
            <MatchDrawer setup={setup} reduced={reduced} onReduced={setReduced} onStart={start} onClose={() => setDrawer(false)} />
          </div>
        )}
      </main>
    </div>
  );
}

function MatchDrawer({ setup, reduced, onReduced, onStart, onClose }:
  { setup: Setup; reduced: boolean; onReduced: (v: boolean) => void; onStart: (o: Setup) => void; onClose: () => void }) {
  const [o, setO] = useState(setup);
  const pickYou = (you: string) => setO((x) => ({ ...x, you, ai: sameFormat(you).some((d) => d.key === x.ai) ? x.ai : sameFormat(you).find((d) => d.key !== you)!.key }));
  return (
    <aside className="drawer" onClick={(e) => e.stopPropagation()} aria-label="Quick match">
      <h3>Quick Match</h3>
      <label>Your deck</label>
      <div className="decks">
        {STARTER_DECKS.map((d) => (
          <button type="button" key={d.key} className={'deck ' + (o.you === d.key ? 'on' : '')} onClick={() => pickYou(d.key)}>
            <img src={artOf(d.leaderId)} alt="" /><span>{d.name}<small>{d.format === 'standard' ? 'Standard · 50' : 'Classic · 30'}</small></span>
          </button>
        ))}
      </div>
      <label htmlFor="ai-deck">AI deck</label>
      <select id="ai-deck" value={o.ai} onChange={(e) => setO({ ...o, ai: e.target.value })}>
        {sameFormat(o.you).map((d) => <option key={d.key} value={d.key}>{d.name}</option>)}
      </select>
      <div className="seed"><span>Seed <b>{o.seed}</b></span><button type="button" className="btn ghost" onClick={() => setO({ ...o, seed: randomSeed() })}>New seed</button></div>
      <label className="toggle"><input type="checkbox" checked={reduced} onChange={(e) => onReduced(e.target.checked)} /> Reduced motion</label>
      <button type="button" className="btn" onClick={() => onStart(o)}>Start match</button>
      <button type="button" className="btn ghost" onClick={onClose}>Close</button>
    </aside>
  );
}
