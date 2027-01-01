import {
  t as tr,
  useI18n,
  getCardSkillText,
  getCardSupportText,
  getCardEffectSummary,
  getCardSkillLabel,
  getCardSupportTiming,
  getCardTrait,
  type MessageKey,
} from './i18n';
import { Suspense, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { ArtImg } from './components/ProtectedArtCanvas';
import { handSupportBlock } from '../../engine/engine';
import {
  applyAction, characterDamage, characterHealth, characterPower, chooseAction, createGame, deciderOf, getLegalActions,
  type Action, type CharacterState, type GameEvent, type GameEventType, type GameState, type PlayerId, type RpsChoice,
} from '../../engine';
import { getCard, getCardForRuleset, requireCard, requireCardForRuleset, type CardData, type Ruleset } from '../../data/cards';
import { expandCounts, type StarterDeck } from '../../data/starter-decks';
import { loadCustomDecks, saveCustomDecks, allDecks, validateDeck, fetchRemoteCustomDecks, pushRemoteCustomDecks, mergeCustomDecks } from './lib/decks';
import { onCardActionVfx, battleCues, isLethalFinalBlow, finalBlowTiming, finalBlowAttacker, leaderAttackSync, type VfxKind, type BattleCue } from './vfx/hooks';
import { stopRasengan } from './vfx/rasenganAttack';
import { chaseFoil, chaseTier } from './RarityDemo';
import { NarutoHoloCard, type ChromeColorway } from './components/NarutoHoloCard';
import { FlipCardArt } from './components/FlipCardArt';
import { getActiveDevSkin, subscribeDevSkin, type DevSkinId } from './lib/devSkins';
import * as sfx from './lib/sfx';
import type { AiDifficulty } from '../../engine';

import { HomeMenu, InspectorInfo, SettingsSheet, SetupSheet, PreBattleSheet } from './HomeMenu';
import { TutorialOverlay, TUTORIAL_SEED } from './TutorialOverlay';
import { SheetHead, VolumeOnIcon, VolumeOffIcon, BoltIcon, ScrollIcon, HomeIcon, CloseIcon, SettingsIcon, ChevronRightIcon, LogOutIcon } from './components/Icons';
import { artOf, summonArt, hasSleeve, cardBackArt, cardArtFor, cardDisplayId, rulesetArtId, deckCosmetics, loadCosmetics, withoutAltLeaders, withoutGoldLeaders, withoutLockedCustomLeaders, withoutDevSkins, saveCosmetics, DEFAULT_COSMETICS, PLAYMATS, type Cosmetics } from './lib/art';
import { getLiveEvents, getLockedEventRewards, loadLiveEvents, subscribeEvents, withoutLockedEventRewards } from './lib/events';
import { PvpClient, INITIAL_PVP_SESSION, REDACTED_CARD_ID, EMOTE_IDS, seatToPlayer, deckToPayload, cosmeticsToPayload, initialRoomParam, loadActivePvpSession, clearActivePvpSession, type EmoteId, type PvpSession, type PvpStateMsg } from './lib/pvp';
import { fetchCurrentUser, getSessionToken, logoutAccount, canUseAltLeaders, canUseGoldLeaders, canUseCustomNaruto, canUseCustomSasuke, type AuthUser } from './lib/auth';
import { AuthSheet } from './components/AuthSheet';
import { CreatorMessages } from './components/CreatorMessages';
import { newSoloTracking, trackSolo, reportSoloGame, type SoloTracking } from './lib/gameStats';
import { buildReplayTimeline, fetchReplay, uploadSoloReplay, type LoadedReplay } from './lib/replays';
import type { DeckList } from '../../engine';
import { DuelVfxOverlay } from './components/DuelVfxOverlay';
import { BOARD_VFX_BY_ID } from './vfx/boardVfx';
import { getSiteData, refreshSiteData, subscribeSiteData, setSiteDevViewer, getCardDisplayName, type PublicSiteData } from './lib/siteConfig';
import { lazyWithRetry, AdminChunkBoundary, AdminLoadFallback } from './lib/lazyWithRetry';
const AdminPortal = lazyWithRetry(() => import('./components/AdminPortal').then((m) => ({ default: m.AdminPortal })));
const peekTier = (shown: string, c: CardData) => chaseTier(shown) ?? (c.type === 'ex_character' ? 'ex'
  : c.rarity === 'SR' ? 'sr' : c.rarity === 'R' ? 'r' : c.rarity === 'SB' ? 'sb' : 'base');
const isFoil = (c: CardData) => c.type === 'ex_character' || ['L', 'SR', 'R'].includes(c.rarity ?? '');
const SOLO_YOU: PlayerId = 'p1';
const SOLO_AI: PlayerId = 'p2';

type Zone = 'hand' | 'char' | 'support' | 'leader' | 'summon' | 'trash'; // 'trash': view-only inspect
interface Sel { owner: PlayerId; zone: Zone; cardId: string; uid?: string; slot?: number }
interface Setup { you: string; ai: string; seed: number; aiDifficulty?: AiDifficulty; turnOrder?: 'rps' | 'first' | 'second'; ruleset?: Ruleset; tutorial?: boolean }

const SOLO_RESUME_KEY = 'naruto_tcg_solo_resume_v1';
const SOLO_RESUME_TTL_MS = 24 * 60 * 60_000;
interface SoloResumePayload { state: GameState; setup: Setup; log: string[]; inDuel: boolean; savedAt: number; tracking?: SoloTracking }
function loadSoloResume(): SoloResumePayload | null {
  try {
    const raw = localStorage.getItem(SOLO_RESUME_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as SoloResumePayload;
    if (!p?.state?.players?.p1 || !p?.setup?.you || p.state.winner || p.setup.tutorial) return null;
    if (Date.now() - (p.savedAt ?? 0) > SOLO_RESUME_TTL_MS) { localStorage.removeItem(SOLO_RESUME_KEY); return null; }
    return p;
  } catch { return null; }
}
function saveSoloResume(data: SoloResumePayload) {
  try { localStorage.setItem(SOLO_RESUME_KEY, JSON.stringify(data)); } catch { /* private mode */ }
}
function clearSoloResume() {
  try { localStorage.removeItem(SOLO_RESUME_KEY); } catch { /* private mode */ }
}

const EMOTE_LABELS: Record<EmoteId, string> = {
  gg: 'GG!',
  nice: 'emote.nice',
  thinking: 'emote.thinking',
  rasengan: 'Rasengan!',
  ouch: 'emote.ouch',
  gl: 'emote.gl',
};


const emoteLabel = (id: string) => {
  const v = EMOTE_LABELS[id as EmoteId];
  if (!v) return id;
  return v.startsWith('emote.') ? tr(v as MessageKey) : v;
};
const rpsHand = (c?: string) => c === 'rock' ? tr('rps.rock') : c === 'paper' ? tr('rps.paper') : c === 'scissors' ? tr('rps.scissors') : '';
const phaseName = (phase: string) => phase === 'refresh' ? tr('duel.phaseRefresh') : phase === 'draw' ? tr('duel.phaseDraw') : phase === 'main' ? tr('duel.phaseMain') : phase === 'end' ? tr('duel.phaseEnd') : phase;
const zoneName = (zone: string) => zone === 'leader' ? tr('common.leader') : zone === 'character' ? tr('common.character') : zone === 'hand' ? tr('duel.hand') : zone === 'deck' ? tr('duel.deck') : zone === 'trash' ? tr('duel.trash') : zone;
const typeName = (type: string) => type === 'leader' ? tr('common.leader') : type === 'character' ? tr('common.character') : type === 'ex_character' ? tr('common.ex') : type === 'chakra' ? tr('common.chakra') : type === 'summon' ? tr('cosm.tabSummon') : type.replace('_', ' ');

const params = new URLSearchParams(location.search);
const randomSeed = () => Math.floor(Math.random() * 0x7fffffff);
let DECKS: StarterDeck[] = allDecks(loadCustomDecks().filter((d) => validateDeck(d).ok)); // starters + saved custom decks (refreshed by App)
const findDeck = (key: string) => DECKS.find((x) => x.key === key);
const deckList = (key: string) => {
  const d = findDeck(key) ?? DECKS[0];
  return { leaderId: d.leaderId, cardIds: expandCounts(d.counts), summonCardId: d.summonCardId, chakraIds: d.chakraIds };
};
const sameFormat = (key: string) => DECKS.filter((d) => d.format === (findDeck(key) ?? DECKS[0]).format);
function newGame(o: Setup): GameState {
  const order = o.turnOrder ?? 'rps';
  return createGame({ seed: o.seed, format: (findDeck(o.you) ?? DECKS[0]).format, ruleset: o.ruleset ?? 'gencon26',
    ...(order === 'rps' ? { rps: true } : { first: order === 'second' ? 'p2' : 'p1' }),
    decks: { p1: deckList(o.you), p2: deckList(o.ai) }, names: { p1: tr('duel.you'), p2: 'AI' } });
}

function nameOfUid(s: GameState, uid: string): string {
  if (uid.startsWith('leader:')) {
    const lc = getCard(s.players[uid.slice(7) as PlayerId].leaderId);
    return (lc ? getCardDisplayName(lc) : tr('common.leader')) + tr('duel.leaderSuffix');
  }
  for (const p of [s.players.p1, s.players.p2])
    for (const c of [...p.characters, ...p.hand, ...p.trash]) if (c?.uid === uid) {
      const card = getCard(c.cardId);
      return card ? getCardDisplayName(card) : uid;
    }
  return uid;
}
type ExAction = Extract<Action, { type: 'SUMMON_EX' }>;
type FxAction = Extract<Action, { type: 'ACTIVATE_SUPPORT' | 'ACTIVATE_SUPPORT_FROM_HAND' | 'ACTIVATE_CHARACTER' | 'LEADER_EFFECT' }>;
const isFx = (a: Action): a is FxAction => a.type === 'ACTIVATE_SUPPORT' || a.type === 'ACTIVATE_SUPPORT_FROM_HAND' || a.type === 'ACTIVATE_CHARACTER' || a.type === 'LEADER_EFFECT';
const fxTargets = (a: FxAction): string[] => ('targets' in a && a.targets) || [];
const handCardId = (s: GameState, uid: string, you: PlayerId) => s.players[you].hand.find((h) => h.uid === uid)?.cardId;

function actionsFor(s: GameState, legal: Action[], sel: Sel, you: PlayerId): Action[] {
  if (sel.owner !== you) return [];
  return legal.filter((a) => {
    switch (a.type) {
      case 'SUMMON': case 'SUMMON_EX': case 'SET_SUPPORT': case 'ACTIVATE_SUPPORT_FROM_HAND':
        return sel.zone === 'hand' && handCardId(s, a.handUid, you) === sel.cardId;
      case 'ACTIVATE_SUPPORT': return sel.zone === 'support' && a.slot === sel.slot;
      case 'ACTIVATE_CHARACTER': return sel.zone === 'char' && a.uid === sel.uid;
      case 'DECLARE_ATTACK': return a.attackerKind === 'leader' ? sel.zone === 'leader' : sel.zone === 'char' && a.attackerUid === sel.uid;
      case 'LEADER_EFFECT': case 'RECOVERY': return sel.zone === 'leader';
      default: return false;
    }
  });
}

const tutTag = (a: Action) => a.type === 'SUMMON' ? 'summon' : a.type === 'SET_SUPPORT' ? 'set-support' : (a.type === 'ACTIVATE_SUPPORT' || a.type === 'ACTIVATE_SUPPORT_FROM_HAND') ? 'play-support' : undefined;
function label(s: GameState, a: Action, you: PlayerId): string {
  const targets = 'targets' in a && a.targets?.length ? ' → ' + a.targets.map((t) => nameOfUid(s, t)).join(', ') : '';
  switch (a.type) {
    case 'SUMMON': return tr('duel.summon');
    case 'SUMMON_EX': return tr('duel.exSummonTrash', { names: a.payment.map((u) => nameOfUid(s, u)).join(' + ') });
    case 'SET_SUPPORT': return tr('duel.setSupport');
    case 'ACTIVATE_SUPPORT_FROM_HAND': case 'ACTIVATE_SUPPORT': {
      const id = a.type === 'ACTIVATE_SUPPORT' ? s.players[you].supports[a.slot]!.cardId : handCardId(s, a.handUid, you)!;
      return tr('duel.playSupport', { n: requireCard(id).support?.cost ?? 0 }) + targets;
    }
    case 'ACTIVATE_CHARACTER': return tr('duel.activateSkill');
    case 'DECLARE_ATTACK': return tr('duel.attackTo', { target: a.targetKind === 'leader' ? tr('common.leader') : nameOfUid(s, a.targetUid!) });
    case 'LEADER_EFFECT': return tr('duel.leaderEffect');
    case 'RECOVERY': return tr('duel.recoveryRefresh');
    default: return a.type;
  }
}

const VERB: Partial<Record<GameEventType, string>> = {
  summon: 'log.summoned', ex_summon: 'log.exSummoned', set_support: 'log.setSupport', support_activated: 'log.activated', negate: 'log.negated',
  attack_declared: 'log.attackedWith', ko: 'log.lost', leader_effect: 'log.used', character_ability: 'log.activated', recovery: 'log.recovery',
  mulligan: 'log.mulligan', keep_hand: 'log.keep', rps_tie: 'log.rpsTie', rps_win: 'log.rpsWin', turn_order_chosen: 'log.turnOrder', scry: 'log.scry', exclude: 'log.exclude', win: 'log.win',
};
function aiCallout(e: GameEvent, s: GameState, you: PlayerId, oppName: string): string | null {
  const card = e.cardId ? getCard(e.cardId) : undefined;
  const name = (card ? getCardDisplayName(card) : undefined) ?? e.characterName ?? '';
  switch (e.type) {
    case 'summon': return tr('call.summoned', { name: oppName, card: name });
    case 'ex_summon': return tr('call.exSummoned', { name: oppName, card: name });
    case 'set_support': return tr('call.setSupport', { name: oppName });
    case 'support_activated': return tr('call.activatedSupport', { name: oppName, card: name ? ': ' + name : '' });
    case 'leader_effect': return tr('call.leaderEffect', { name: oppName });
    case 'character_ability': return tr('call.activated', { name: oppName, card: name || tr('call.aCharacter') });
    case 'recovery': return tr('call.recovered', { name: oppName });
    case 'attack_declared': {
      const tgtCard = e.targetCardId ? getCard(e.targetCardId) : undefined;
      const tgt = tgtCard ? getCardDisplayName(tgtCard) : undefined;
      const leaderCard = getCard(s.players[you].leaderId);
      return tr('call.attacked', { name: oppName, target: tgt ?? (e.detail === 'leader' ? (leaderCard ? getCardDisplayName(leaderCard) : tr('common.leader')) : tr('call.yourCharacter')) });
    }
    default: return null;
  }
}

/** Renders text, painting each occurrence of a dev/admin username in gold. */
function devName(text: string, name: string, gold: boolean): ReactNode {
  if (!gold || !name || !text.includes(name)) return text;
  const parts = text.split(name);
  return parts.flatMap((p, i) => (i === 0 ? [p] : [<span key={i} className="dev-gold-name">{name}</span>, p]));
}

function eventText(e: GameEvent | undefined, you: PlayerId, oppName: string, turn?: number): string {
  const verbKey = e && VERB[e.type];
  const verb = verbKey ? tr(verbKey as MessageKey) : '';
  if (!e || !verb) return '';
  const who = e.player === you ? tr('duel.you') : e.player !== 'system' ? oppName : '';
  const evCard = e.cardId ? getCard(e.cardId) : undefined;
  const name = e.type === 'set_support' ? '' : (evCard ? getCardDisplayName(evCard) : e.characterName ?? ''); // set Supports stay hidden
  const amt = e.amount ? ' (' + e.amount + ')' : '';
  const prefix = turn ? 'T' + turn + ' · ' : '';
  return prefix + [who, verb, name].filter(Boolean).join(' ') + amt;
}

const TURN_LIMIT_MS = 240_000;

/** Online PvP only: live 240s countdown for whoever must act, synced to the server clock (local 240s fallback until the Worker sends turnDeadlineMs). */
/** Seconds left in the opponent's 60s reconnect window (server clock when the Worker sends it, else 60s from when this client noticed). */
function OppDropCountdown({ msg, name }: { msg: PvpStateMsg; name: string }) {
  const [, tick] = useState(0);
  const seen = useRef({ msg, at: Date.now() });
  if (seen.current.msg !== msg) seen.current = { msg, at: Date.now() };
  const localEnd = useRef(0);
  useEffect(() => { const id = setInterval(() => tick((n) => n + 1), 500); return () => clearInterval(id); }, []);
  let left: number;
  if (typeof msg.opponentDisconnectedAtMs === 'number' && typeof msg.serverNowMs === 'number') {
    left = msg.opponentDisconnectedAtMs + 60_000 - msg.serverNowMs - (Date.now() - seen.current.at);
  } else {
    if (!localEnd.current) localEnd.current = Date.now() + 60_000;
    left = localEnd.current - Date.now();
  }
  const sec = Math.max(0, Math.min(60, Math.ceil(left / 1000)));
  return <div className="pvp-pill pvp-conn opp" role="status">{name}  {tr('duel.disconnected')} {sec}s</div>;
}

function TurnClock({ msg, windowKey, mine, children }: { msg: PvpStateMsg; windowKey: string; mine: boolean; children: ReactNode }) {
  const [, tick] = useState(0);
  const seen = useRef({ msg, at: Date.now() });
  if (seen.current.msg !== msg) seen.current = { msg, at: Date.now() };
  const local = useRef({ key: '', deadline: 0 });
  useEffect(() => { const id = setInterval(() => tick((n) => n + 1), 250); return () => clearInterval(id); }, []);
  let left: number;
  if (typeof msg.turnDeadlineMs === 'number' && typeof msg.serverNowMs === 'number') {
    left = msg.turnDeadlineMs - msg.serverNowMs - (Date.now() - seen.current.at);
  } else {
    if (local.current.key !== windowKey) local.current = { key: windowKey, deadline: Date.now() + TURN_LIMIT_MS };
    left = local.current.deadline - Date.now();
  }
  const sec = Math.max(0, Math.min(240, Math.ceil(left / 1000)));
  const text = Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
  return (
    <div className={'turn-clock' + (sec <= 30 ? ' urgent' : sec <= 60 ? ' warn' : '') + (mine ? ' mine' : '')} role="timer" aria-label={tr('duel.timeLeft', { time: text })}>
      {children}
      <b>{text}</b>
      {msg.timerNotice && <small className="turn-notice">{msg.timerNotice}</small>}
    </div>
  );
}

function Card({ id, className = '', onClick, style, back, backSrc, src, skin, chromeOverride, children }:
  { id: string; className?: string; onClick?: (e: { currentTarget: Element }) => void; style?: CSSProperties; back?: boolean; backSrc?: string; src?: string; skin?: string; chromeOverride?: ChromeColorway | null; children?: ReactNode }) {
  const isHidden = back || id === REDACTED_CARD_ID;
  const c = isHidden ? undefined : getCard(id);
  return (
    <button type="button" data-card-id={isHidden ? undefined : id} data-card-art={isHidden ? undefined : (skin ?? id)} className={'card ' + (c && !isHidden && isFoil(c) ? 'foil ' : '') + (skin && !isHidden ? chaseFoil(skin) + ' el-' + (c?.color ?? 'red') + ' ' : '') + className} style={{ ...style, '--cc': c?.color ? 'var(--' + c.color + ')' : 'var(--brand-gold)' } as CSSProperties}
      onClick={onClick} aria-label={isHidden ? tr('duel.faceDown') : (c ? getCardDisplayName(c) : id)}>
      {isHidden ? <span className="back" style={{ backgroundImage: 'url(' + (backSrc ?? cardBackArt('character')) + ')', backgroundSize: 'cover', backgroundPosition: 'center' }} /> : <NarutoHoloCard card={c} artId={skin ?? id} chromeOverride={chromeOverride}><img src={src ?? artOf(id)} alt="" draggable={false} /></NarutoHoloCard>}
      {children}
    </button>
  );
}

const EQUIPPED_DECK_KEY = 'naruto_tcg_equipped_deck_v1';
const loadEquippedDeck = (): string | null => { try { return localStorage.getItem(EQUIPPED_DECK_KEY); } catch { return null; } };
const saveEquippedDeck = (key: string) => { try { localStorage.setItem(EQUIPPED_DECK_KEY, key); } catch { /* private mode */ } };

export function App() {
  useI18n();
  const initialSoloResume = useRef<SoloResumePayload | null>(null);
  if (initialSoloResume.current === null && !params.has('deck')) {
    initialSoloResume.current = loadSoloResume();
  }
  const [setup, setSetup] = useState<Setup>(() => {
    const initialPlayable = allDecks(loadCustomDecks().filter((d) => validateDeck(d).ok));
    DECKS = initialPlayable;
    if (initialSoloResume.current) return initialSoloResume.current.setup;
    const saved = loadEquippedDeck();
    const paramDeck = params.get('deck');
    const you = (paramDeck && initialPlayable.some((d) => d.key === paramDeck) ? paramDeck
      : saved && initialPlayable.some((d) => d.key === saved) ? saved
      : initialPlayable[0].key);
    return { you, ai: (params.get('ai') && sameFormat(you).some((d) => d.key === params.get('ai')) ? params.get('ai')! : sameFormat(you).find((d) => d.key !== you)!.key), seed: Number(params.get('seed') ?? randomSeed()) };
  });
  useEffect(() => { if (!setup.tutorial) saveEquippedDeck(setup.you); }, [setup.you, setup.tutorial]);
  const [soloS, setSoloS] = useState<GameState>(() => initialSoloResume.current?.state ?? newGame(setup));
  const soloTracking = useRef<SoloTracking | null>(null);
  if (!soloTracking.current) soloTracking.current = initialSoloResume.current?.tracking ?? newSoloTracking();
  const soloReplayRef = useRef<{ id: string; setup: Setup; decks: { p1: DeckList; p2: DeckList }; actions: Action[]; uploaded: boolean } | null>(null);
  if (!soloReplayRef.current && !initialSoloResume.current) {
    soloReplayRef.current = { id: crypto.randomUUID(), setup, decks: { p1: deckList(setup.you), p2: deckList(setup.ai) }, actions: [], uploaded: false };
  }
  const [mode, setMode] = useState<'solo' | 'pvp' | 'replay'>('solo');
  const [replayState, setReplayState] = useState<(LoadedReplay & { stepIndex: number; playing: boolean; speed: 1 | 2 | 4; suppressFx: boolean }) | null>(null);
  const [replayErr, setReplayErr] = useState<string | null>(null);
  const [hoveredCard, setHoveredCard] = useState<{ id: string; artId: string } | null>(null);
  const [pvp, setPvp] = useState<PvpSession>(INITIAL_PVP_SESSION);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [devSkin, setDevSkin] = useState<DevSkinId | null>(getActiveDevSkin);
  useEffect(() => subscribeDevSkin(() => setDevSkin(getActiveDevSkin())), []);
  const activeDevSkin: ChromeColorway | null = authUser?.role === 'admin' ? devSkin : null;
  const [siteData, setSiteData] = useState<PublicSiteData>(getSiteData);
  const [authReady, setAuthReady] = useState(() => !getSessionToken()); // guests resolve instantly
  const [lockAuth, setLockAuth] = useState(false);
  const [lockAdmin, setLockAdmin] = useState(false);
  useEffect(() => {
    const unsub = subscribeSiteData(setSiteData);
    void refreshSiteData();
    void fetchCurrentUser().then((u) => { if (u) setAuthUser(u); }).finally(() => setAuthReady(true));
    return unsub;
  }, []);
  const maint = siteData.config.maintenance_mode;
  const isAdmin = authUser?.role === 'admin';
  useEffect(() => { setSiteDevViewer(isAdmin); }, [isAdmin]);
  useEffect(() => { document.documentElement.classList.toggle('mnt-admin', maint && isAdmin); }, [maint, isAdmin]);
  const pvpRef = useRef<PvpClient | null>(null);
  const [initialRoomCode] = useState<string | null>(initialRoomParam);
  useEffect(() => {
    const client = new PvpClient((next) => setPvp(next));
    pvpRef.current = client;
    return () => { client.disconnect(false); pvpRef.current = null; };
  }, []);
  const isPvp = mode === 'pvp' && !!pvp.stateMsg;
  const isReplay = mode === 'replay' && !!replayState;
  const YOU: PlayerId = isReplay
    ? (authUser?.id && replayState.meta.p2UserId === authUser.id && replayState.meta.p1UserId !== authUser.id ? 'p2' : 'p1')
    : isPvp ? seatToPlayer(pvp.stateMsg!.seat) : SOLO_YOU;
  const AI: PlayerId = YOU === 'p1' ? 'p2' : 'p1';
  const oppName = isReplay ? replayState.replay.names[AI] : isPvp ? pvp.stateMsg!.opponentName : 'AI';
  const youName = isReplay ? replayState.replay.names[YOU] : (authUser?.username ?? tr('duel.you'));
  const oppDev = isPvp && pvp.stateMsg!.opponentIsDev === true;
  const oppLabel = (text: string) => devName(text, oppName, oppDev);
  const s = isReplay ? (replayState.states[replayState.stepIndex] ?? soloS) : isPvp ? pvp.stateMsg!.state : soloS;
  const [sel, setSel] = useState<Sel | null>(null);
  const [paused, setPaused] = useState(false);
  const [pauseSetup, setPauseSetup] = useState(false);
  const [duelSettings, setDuelSettings] = useState(false);
  const [duelAuth, setDuelAuth] = useState(false);
  const [tgt, setTgt] = useState<Sel | null>(null); // attacker in Attack Targeting Mode
  const [fxSel, setFxSel] = useState<{ acts: FxAction[]; picked: string[] } | null>(null); // effect-targeting mode: candidate actions + picked target uids
  const [exSel, setExSel] = useState<{ acts: ExAction[]; cardId: string; picked: string[] } | null>(null); // EX Summon: tap the sacrifice(s) on your board
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  // Hold the result sheet until the end-of-match Defeat Burn has played out.
  const [resultHeld, setResultHeld] = useState(false);
  // Opening-hand deal: hold the Mulligan / Keep buttons until the dealt cards have landed in hand.
  // Opening deal starts visually at 0 cards. Initialised synchronously so the first duel paint is already empty.
  const openingDealNow = (st: GameState) => !st.winner && (!!st.rps || st.awaitingMulligan !== null);
  const [mulliganDealHold, setMulliganDealHold] = useState(() => (params.has('deck') || initialSoloResume.current?.inDuel) && openingDealNow(soloS) && !matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [dealShown, setDealShown] = useState<Record<PlayerId, number>>({ p1: 0, p2: 0 });
  const [dealIntro, setDealIntro] = useState(() => (params.has('deck') || initialSoloResume.current?.inDuel) && openingDealNow(soloS) && !matchMedia('(prefers-reduced-motion: reduce)').matches);
  // Safety: never leave the Mulligan prompt hidden if the deal callback is missed. Paused during RPS, which can outlast it.
  useEffect(() => { if (!mulliganDealHold || s.rps) return; const t = window.setTimeout(() => setMulliganDealHold(false), 2500); return () => window.clearTimeout(t); }, [mulliganDealHold, s.rps]);
  const dealActive = mulliganDealHold && !reduced;
  const prevWinnerRef = useRef<string | null | undefined>(undefined);
  const prevScreenRef = useRef<string | undefined>(undefined);
  // Final-blow cinematic: delayed hit SFX / impact cues / Defeat Burn / result sheet timers, cleared on Rematch, Home, or unmount.
  // Synced Naruto / Sasuke Leader attack: clip started at declaration; its damage sound is skipped and Life hit waits for impactMs.
  const leaderAttackRef = useRef<{ at: number; impact: number; audioStart: number } | null>(null);
  const finalTimersRef = useRef<number[]>([]);
  const clearFinalTimers = () => { for (const id of finalTimersRef.current) window.clearTimeout(id); finalTimersRef.current = []; };
  const finalLater = (fn: () => void, ms: number) => { finalTimersRef.current.push(window.setTimeout(fn, ms)); };
  useEffect(() => clearFinalTimers, []);
  // Keeps duel BGM under the final-blow buildup + finishing strike; the result music starts with the result sheet.
  const [finalBgmHold, setFinalBgmHold] = useState(false);
  const [fx, setFx] = useState<{ kind: VfxKind; key: number } | null>(null);
  const [ticker, setTicker] = useState('');
  const [pop, setPop] = useState<{ sel: Sel; x: number; y: number; below: boolean } | null>(null); // compact inline menu anchored to a field card
  const [drag, setDrag] = useState<{ sel: Sel; x0: number; y0: number; x: number; y: number; ax: number; ay: number; moved: boolean; hover: string | null } | null>(null);
  const dragged = useRef(false); // swallow the click that follows a swipe
  const frameRef = useRef<HTMLElement>(null);
  const [screen, setScreen] = useState<'home' | 'duel'>(params.has('deck') || initialSoloResume.current?.inDuel ? 'duel' : 'home');
  const [started, setStarted] = useState(() => Boolean(initialSoloResume.current)); // a duel was started from the Home menu
  const [cosmeticsAll, setCosmeticsState] = useState<Cosmetics>(loadCosmetics);
  const [liveEvents, setLiveEventsState] = useState(getLiveEvents);
  useEffect(() => { const off = subscribeEvents(() => setLiveEventsState(getLiveEvents())); void loadLiveEvents(); return off; }, []);
  // Referral lock: Leader Alt Arts (ST01-001 / ST02-001) only render for unlocked accounts; saved picks are kept for when they unlock.
  const altLeadersOk = canUseAltLeaders(authUser) || (!authReady && Boolean(getSessionToken())); // keep saved skins while the session check is pending
  const goldLeadersOk = canUseGoldLeaders(authUser) || (!authReady && Boolean(getSessionToken()));
  const devOk = authUser?.role === 'admin' || (!authReady && Boolean(getSessionToken()));
  const baseShownCosmetics = goldLeadersOk ? cosmeticsAll : withoutGoldLeaders(altLeadersOk ? cosmeticsAll : withoutAltLeaders(cosmeticsAll), altLeadersOk);
  // Online Win Reward lock: un-earned Custom Naruto / Custom Sasuke never render or go out in PvP payloads.
  // Before launch (win_rewards_live off) only admins may use them; afterwards earned wins (or admin) unlock them.
  const rewardsLive = siteData.config.win_rewards_live === true;
  const customNarutoOk = authUser?.role === 'admin' || (rewardsLive && canUseCustomNaruto(authUser)) || (!authReady && Boolean(getSessionToken()));
  const customSasukeOk = authUser?.role === 'admin' || (rewardsLive && canUseCustomSasuke(authUser)) || (!authReady && Boolean(getSessionToken()));
  const rewardShownCosmetics = customNarutoOk && customSasukeOk ? baseShownCosmetics : withoutLockedCustomLeaders(baseShownCosmetics, customNarutoOk, customSasukeOk);
  const devShownCosmetics = devOk ? rewardShownCosmetics : withoutDevSkins(rewardShownCosmetics);
  // Admin event rewards: cosmetics governed by a live event stay hidden until the player earns them (saved picks are kept).
  const lockedEventRewards = getLockedEventRewards(liveEvents, authUser);
  const shownCosmeticsAll = withoutLockedEventRewards(devShownCosmetics, lockedEventRewards);
  const liveCosmetics = deckCosmetics(setup.you, shownCosmeticsAll); // the active deck's cosmetics
  const replayYouCos = isReplay && replayState.replay.cosmetics?.[YOU] ? { ...DEFAULT_COSMETICS, ...replayState.replay.cosmetics[YOU], cardSkins: replayState.replay.cosmetics[YOU]?.cardSkins ?? {} } : null;
  const cosmetics = replayYouCos ?? liveCosmetics;
  const [customDecks, setCustomDecksState] = useState(loadCustomDecks);
  DECKS = allDecks(customDecks.filter((d) => validateDeck(d).ok)); // only legal custom decks are playable
  const setCustomDecks = (d: typeof customDecks) => {
    setCustomDecksState(d);
    saveCustomDecks(d);
    if (getSessionToken()) void pushRemoteCustomDecks(d);
  };
  useEffect(() => {
    if (!authUser) return;
    let cancelled = false;
    void fetchRemoteCustomDecks().then((remote) => {
      if (cancelled || !remote) return;
      const local = loadCustomDecks();
      const merged = mergeCustomDecks(local, remote);
      setCustomDecksState(merged);
      saveCustomDecks(merged);
      if (merged.length > remote.length) void pushRemoteCustomDecks(merged);
    });
    return () => { cancelled = true; };
  }, [authUser?.id]);
  const [cues, setCues] = useState<BattleCue[]>([]);
  useEffect(() => {
    if (pvp.status === 'playing' && pvp.stateMsg) {
      if (mode !== 'pvp') { setLog([]); setJournal(false); setTrashView(null); setSel(null); setTgt(null); setPop(null); setPeek(null); setTicker(''); }
      setMode('pvp');
      setScreen('duel');
    }
  }, [pvp.status, pvp.stateMsg, mode]);
  const replayOppCos: Cosmetics | null = isReplay && replayState.replay.cosmetics?.[AI] ? { ...DEFAULT_COSMETICS, ...replayState.replay.cosmetics[AI], cardSkins: replayState.replay.cosmetics[AI]?.cardSkins ?? {} } : null;
  const oppCosmetics: Cosmetics | null = isReplay ? replayOppCos : isPvp && pvp.stateMsg ? { ...DEFAULT_COSMETICS, ...pvp.stateMsg.opponentCosmetics, cardSkins: pvp.stateMsg.opponentCosmetics.cardSkins ?? {} } : null;
  const youPlaymat = cosmetics.playmat ?? 'leaf';
  // Opponent half: PvP/Replay shows their synced playmat (older clients/removed mats -> leaf); Solo bot uses the standard mat.
  const oppPlaymat = (isPvp || isReplay) ? (PLAYMATS.some((m) => m.id === oppCosmetics?.playmat) ? oppCosmetics!.playmat! : 'leaf') : 'leaf';
  const skin = (id: string, owner: GameEvent['player']) => (owner === YOU ? cardDisplayId(id, cosmetics, s.ruleset) : oppCosmetics && owner === AI ? cardDisplayId(id, oppCosmetics, s.ruleset) : rulesetArtId(id, s.ruleset));
  const skinProps = (id: string, owner: PlayerId) => {
    const c = owner === YOU ? cosmetics : owner === AI ? oppCosmetics : null;
    const chrome = owner === YOU ? activeDevSkin : null;
    const shown = c ? cardDisplayId(id, c, s.ruleset) : rulesetArtId(id, s.ruleset);
    if (shown !== id) return { src: artOf(shown) ?? artOf(id), skin: shown, chromeOverride: chrome };
    return chrome ? { chromeOverride: chrome } : {};
  };
  const setCosmetics = (c: Cosmetics) => { setCosmeticsState(c); saveCosmetics(c); };
  useLayoutEffect(() => {
    const prev = prevWinnerRef.current;
    const prevScreen = prevScreenRef.current;
    prevWinnerRef.current = s.winner ?? null;
    prevScreenRef.current = screen;
    // Hold only for a live finish inside an already-open duel (the Defeat Burn plays then); replays and hydrated finishes never hold.
    if (screen !== 'duel' || !s.winner || isReplay) {
      // Rematch clears s.winner and Home leaves the duel: fade out a Defeat Burn SFX that is still playing.
      if (prev) sfx.stopDefeatBurn();
      clearFinalTimers();
      stopRasengan();
      setFinalBgmHold(false);
      setResultHeld(false);
      return;
    }
    if (prev !== null || prevScreen !== 'duel') return;
    // Live finish inside an open duel: the Defeat Burn starts now for the loser only (solo or PvP).
    // Final blow: hold the burn until the buildup + finishing strike (Final Blow SFX) have landed and had a short breath.
    const rm = reduced || matchMedia('(prefers-reduced-motion: reduce)').matches;
    const finale = isLethalFinalBlow(s);
    const burnAt = finale ? finalBlowTiming(rm, finalBlowAttacker(s)).burnAt : 0;
    // Defeat Burn plays only for the loser. The winner of a Final Blow still waits for the strike + short breath before Victory.
    const lost = s.winner !== YOU;
    if (finale) setFinalBgmHold(true);
    if (!lost) { /* winner: no Defeat Burn SFX */ }
    else if (burnAt) finalLater(() => sfx.playDefeatBurn(), burnAt);
    else sfx.playDefeatBurn();
    const spec = BOARD_VFX_BY_ID.defeat_burn;
    setResultHeld(true);
    const id = window.setTimeout(() => {
      // Result sheet appears now: cut the Defeat Burn SFX (the clip is ~17s, longer than the burn VFX).
      sfx.stopDefeatBurn();
      stopRasengan();
      setResultHeld(false);
      if (finale) {
        // Result music comes in now; duck it so the tail of a long Final Blow clip (Naruto Leader, 7s) still reads.
        setFinalBgmHold(false);
        sfx.duckBgm(-6, 3500, 800);
      }
    }, lost ? burnAt + (rm ? spec.reducedMs : spec.durationMs) + 150 : burnAt);
    finalTimersRef.current.push(id);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.winner, screen]);

  // Online opponent connected: first 'playing' state for a room (quick-match found, private room opponent joined,
  // or joining a room that already has the opponent). Remembered per room in sessionStorage so reconnects,
  // page-reload rejoins, duplicate state messages, and rematches in the same room never replay it.
  useEffect(() => {
    if (pvp.status !== 'playing' || !pvp.stateMsg) return;
    const key = 'ntcgo_pvp_connect_sfx:' + pvp.stateMsg.roomCode;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, '1');
    } catch { /* private mode: fall through to the cooldown guard in playPvpConnect */ }
    sfx.playPvpConnect();
  }, [pvp.status, pvp.stateMsg]);

  // Flag a finished duel so the Home Invite Rewards reminder can use its "after a duel" cadence.
  useEffect(() => {
    if (screen === 'duel' && s.winner && !isReplay) { try { sessionStorage.setItem('ntcgo_invite_after_duel', '1'); } catch { /* ignore */ } }
  }, [screen, s.winner, isReplay]);
  useEffect(() => {
    document.documentElement.classList.toggle('duel-lock', screen === 'duel');
    document.body.classList.toggle('duel-lock', screen === 'duel');
    return () => { document.documentElement.classList.remove('duel-lock'); document.body.classList.remove('duel-lock'); };
  }, [screen]);
  const [hd, setHd] = useState<{ uid: string; cardId: string; x0: number; y0: number; x: number; y: number; moved: boolean; zone: string | null } | null>(null);
  const [peek, setPeek] = useState<string | null>(null);
  const [peekHint, setPeekHint] = useState<string | null>(null);
  useEffect(() => { setPeekHint(null); }, [peek, sel]);
  useEffect(() => { if (!peekHint) return; const t = setTimeout(() => setPeekHint(null), 2200); return () => clearTimeout(t); }, [peekHint]);
  const [sound, setSound] = useState(sfx.sfxOn);
  const [bgm, setBgm] = useState(sfx.isBgmEnabled);
  const [autoPass, setAutoPass] = useState(sfx.loadAutoPass);
  useEffect(() => {
    // Menu music on Home, battle music during an active duel, defeat music on a loss, victory music on a win.
    // Rematch clears s.winner (-> duel) and Home sets screen 'home' (-> menu); setBgmTrack crossfades, so tracks never overlap.
    // No cleanup stop: setBgmTrack is idempotent, so re-runs never restart or overlap a track.
    if (screen === 'duel' && s.winner && finalBgmHold) return; // final blow: duel BGM stays until the result sheet
    if (screen === 'duel' && (isReplay || !s.winner)) sfx.setBgmTrack('duel');
    else if (screen === 'duel' && s.winner && s.winner !== YOU) sfx.setBgmTrack('defeat');
    else if (screen === 'duel' && s.winner === YOU) sfx.setBgmTrack('victory');
    else if (screen === 'home') sfx.setBgmTrack('menu');
    else sfx.setBgmTrack('none');
  }, [screen, s.winner, finalBgmHold]);
  const prevSelKey = useRef<string | null>(null);
  useEffect(() => {
    const key = sel ? (sel.uid ?? sel.cardId) : null;
    if (key && key !== prevSelKey.current) sfx.playCardSelect();
    prevSelKey.current = key;
  }, [sel]);
  const [log, setLog] = useState<string[]>(() => initialSoloResume.current?.log ?? []);
  const [journal, setJournal] = useState(false);
  const [emoteOpen, setEmoteOpen] = useState(false);
  const [emoteToast, setEmoteToast] = useState<{ from: string; text: string; key: number } | null>(null);
  const pvpAutoResumedRef = useRef(false);

  // Auto-rejoin an in-progress Online PvP room after page reload (not just ?room= links).
  useEffect(() => {
    if (!authReady || !authUser || pvpAutoResumedRef.current || pvp.status !== 'idle') return;
    pvpAutoResumedRef.current = true;
    const saved = loadActivePvpSession();
    if (!saved) return;
    setMode('pvp');
    pvpRef.current?.joinRoom(saved.roomCode, { name: saved.name, deck: saved.deck, cosmetics: saved.cosmetics });
  }, [authReady, authUser, pvp.status]);

  // Clear stale saved PvP session if room rejected or disconnected before playing.
  useEffect(() => {
    if (pvp.error && pvp.status === 'idle') clearActivePvpSession();
  }, [pvp.error, pvp.status]);

  // Show incoming/outgoing PvP quick emote toast.
  useEffect(() => {
    const ev = pvp.lastEmote;
    if (!ev) return;
    const labelText = emoteLabel(ev.emoteId);
    setEmoteToast({ from: ev.from, text: labelText, key: ev.at });
    const t = setTimeout(() => setEmoteToast((cur) => (cur?.key === ev.at ? null : cur)), 2600);
    return () => clearTimeout(t);
  }, [pvp.lastEmote]);
  const [trashView, setTrashView] = useState<PlayerId | null>(null);
  const [callout, setCallout] = useState<{ text: string; key: number } | null>(null); // non-blocking AI action pill // hand uid shown in the compact non-blocking strip

  // AI pacing: one action per natural beat so the player can watch it play (solo only).
  useEffect(() => {
    if (isPvp || isReplay || soloS.winner || deciderOf(soloS) !== SOLO_AI) return;
    const t = setTimeout(() => setSoloS((cur) => {
      if (cur !== soloS) return cur;
      const aiAct = chooseAction(soloS, SOLO_AI, tutOn ? 'casual' : sfx.loadAiDiff());
      const next = applyAction(soloS, aiAct);
      if (next !== soloS) soloReplayRef.current?.actions.push(aiAct);
      return trackSolo(soloTracking.current!, cur, next);
    }), (sfx.fastDuel() ? 160 : 450) + Math.random() * (sfx.fastDuel() ? 80 : 200));
    return () => clearTimeout(t);
  }, [isPvp, isReplay, soloS]);

  // Engine event stream -> VFX hooks, SFX, ticker (baselined on mount/reconnect to prevent stale replays).
  const lastEventSeqRef = useRef<number | null>(null);
  useEffect(() => {
    const prevSeq = lastEventSeqRef.current;
    lastEventSeqRef.current = s.eventSeq;
    if (isReplay && replayState.suppressFx) return;
    if (prevSeq === null || s.eventSeq <= prevSeq) return;
    const fresh = s.events.filter((e) => e.seq > prevSeq);
    const leaderCue = leaderAttackRef.current;
    // Final blow: the finishing impact (flash, shake, Final Blow SFX) waits for the buildup beat.
    const finale = isLethalFinalBlow(s);
    const finaleTiming = finale ? finalBlowTiming(reduced || matchMedia('(prefers-reduced-motion: reduce)').matches, finalBlowAttacker(s)) : null;
    const impactAt = finaleTiming ? finaleTiming.buildup : 0;
    const atImpact = (fn: () => void) => { if (impactAt) finalLater(fn, impactAt); else fn(); };
    for (const e of fresh) {
      const kind = onCardActionVfx(e);
      if (kind && kind !== 'summon' && kind !== 'ex_summon') {
        const laFxWait = leaderCue && kind === 'damage' && e.player !== 'system' && (e.cardId ?? e.characterName) === s.players[e.player].leaderId
          ? Math.max(0, leaderCue.impact - (performance.now() - leaderCue.at)) : 0;
        if (finale && (kind === 'damage' || kind === 'win')) atImpact(() => setFx({ kind, key: e.seq }));
        else if (laFxWait > 30) finalLater(() => setFx({ kind, key: e.seq }), laFxWait);
        else setFx({ kind, key: e.seq });
      }
      if (e.type === 'turn_start') sfx.playTurn(e.player === YOU);
      else if (e.type === 'draw') { /* draw SFX plays per card from DuelVfxOverlay as each card leaves the deck */ }
      else if (e.type === 'mulligan') sfx.playShuffle();
      else if (e.type === 'summon') sfx.playSummon(false);
      else if (e.type === 'ex_summon') sfx.playSummon(true);
      else if (e.type === 'set_support') sfx.playSetSupport();
      else if (e.type === 'attack_declared') {
        sfx.playAttack(e.cardId ?? e.characterName);
        // Synced Leader attack: start the Leader clip as the wind-up begins; the strike lands at impactMs.
        const atkId = e.cardId ?? e.characterName;
        const la = e.player !== 'system' && atkId === s.players[e.player].leaderId ? leaderAttackSync('leader', atkId) : null;
        if (la) {
          leaderAttackRef.current = { at: performance.now(), impact: la.impact, audioStart: la.audioStart };
          if (la.audioStart) finalLater(() => sfx.playLeaderAttackClip(atkId), la.audioStart);
          else sfx.playLeaderAttackClip(atkId);
        }
      }
      else if (e.type === 'damage' && e.amount) {
        // Final blow: a leader hit that drops the defending leader to 0 Life emits 'win' (winReason 'life') right after it, in the same batch.
        const finalBlow = finale && e.detail === 'leader' && s.winReason === 'life'
          && fresh.some((w) => w.type === 'win' && w.seq > e.seq && w.player === e.player);
        // Final Blow SFX starts as the charge-up begins (audioStart), so the strike can land on the attack name.
        const started = leaderAttackRef.current;
        const syncedHit = !!started && e.player !== 'system' && (e.cardId ?? e.characterName) === s.players[e.player].leaderId;
        if (syncedHit) leaderAttackRef.current = null;
        if (finalBlow) {
          if (syncedHit) sfx.stopLeaderAttackClip();
          const hit = () => sfx.playHit(e.amount! >= 2 || e.detail === 'leader', e.cardId ?? e.characterName, true); if (finaleTiming?.audioStart) finalLater(hit, finaleTiming.audioStart); else hit();
        }
        else if (!syncedHit) sfx.playHit(e.amount >= 2 || e.detail === 'leader', e.cardId ?? e.characterName, false);
      }
      else if (e.type === 'recovery') sfx.playRestoreChakra();
      else if (e.type === 'ko') sfx.playCardDestroyed();
      else if (e.type === 'leader_effect' && e.detail !== 'putBack') {
        if (sfx.isItachiCard(e.cardId) || sfx.isItachiCard(e.characterName)) sfx.playItachiAbility();
        else sfx.playLeaderEffect(e.cardId ?? e.characterName);
      }
      else if (e.type === 'turn_order_chosen') {
        // Rock-Paper-Scissors ends when the RPS winner picks turn order; the RPS sheet closes and the duel begins.
        // Same engine event for solo/AI and PvP. playDuelStart guards against double-firing.
        sfx.playDuelStart();
      }
      else if (e.type === 'support_activated') {
        // Support effect activation (incl. from hand). Shisui Uchiha (N-016, Koto Amatsukami) plays its unique clip alone.
        if (sfx.isShisuiCard(e.cardId) || sfx.isShisuiCard(e.characterName)) sfx.playShisuiEffect();
        else if (sfx.isItachiCard(e.cardId) || sfx.isItachiCard(e.characterName)) sfx.playItachiAbility();
        else sfx.playCardEffect();
      }
      else if (e.type === 'freeze' || e.type === 'support_no_effect' || e.type === 'character_ability') {
        // N-013 On Summon resolves as freeze (reveal matched) or support_no_effect (reveal missed).
        // Those events carry Itachi as cardId (the source). The preceding 'reveal' carries the revealed card, so it is ignored.
        if (sfx.isItachiCard(e.cardId) || sfx.isItachiCard(e.characterName)) sfx.playItachiAbility();
        else if (sfx.isShisuiCard(e.cardId) || sfx.isShisuiCard(e.characterName)) sfx.playShisuiEffect();
        // Other characters' activated abilities and On Summon freeze / reveal-miss resolutions get the default clip.
        // support_no_effect from a Support resolving is skipped: that Support already sounded on support_activated.
        else if (e.type === 'character_ability' || e.type === 'freeze' || e.detail === 'revealNoMatch') sfx.playCardEffect();
      }
      else if (e.type === 'win') {
        // Final blow: result music is started by the BGM effect when the result sheet appears (finalBgmHold clears).
        if (finale) { /* held */ }
        else if (e.player === YOU) sfx.playVictory();
        else sfx.playDefeat();
        if ((e.detail === 'forfeit' || e.detail === 'resign') && e.player !== YOU) sfx.playForfeit();
      }
      const call = e.player === AI ? aiCallout(e, s, YOU, oppName) : null;
      if (call) setCallout({ text: call, key: e.seq });
      const text = eventText(e, YOU, oppName, s.turn);
      if (text) { setTicker(text); setLog((l) => [...l, text].slice(-80)); }
    }
    // Skip effect life_change that duplicates a combat leader hit already reported as 'damage'.
    const leaderDamage = fresh.some((e) => e.type === 'damage' && e.amount && e.player !== 'system' && (e.cardId ?? e.characterName) === s.players[e.player].leaderId);
    const combatLeader = fresh.some((e) => e.type === 'damage' && e.detail === 'leader');
    const next = fresh.filter((e) => !(combatLeader && e.type === 'life_change')).flatMap((e) => battleCues(e));
    if (next.length) {
      const laStart = leaderDamage ? leaderCue : null;
      const laWait = laStart && !finale ? Math.max(0, laStart.impact - (performance.now() - laStart.at)) : 0;
      if (finale) finalLater(() => setCues((cur) => [...cur, ...next].slice(-8)), impactAt);
      else if (laWait > 30) finalLater(() => setCues((cur) => [...cur, ...next].slice(-8)), laWait);
      else setCues((cur) => [...cur, ...next].slice(-8));
    }
  }, [s]);
  useEffect(() => { if (!cues.length) return; const t = setTimeout(() => setCues([]), 900); return () => clearTimeout(t); }, [cues]);
  useEffect(() => { if (!callout) return; const t = setTimeout(() => setCallout(null), 1100); return () => clearTimeout(t); }, [callout]);

  const decider = deciderOf(s);
  const legal = isReplay ? [] : isPvp ? pvp.stateMsg!.legal : (decider === YOU ? getLegalActions(s, YOU) : []);
  const act = (a: Action) => {
    if (isReplay) return;
    setSel(null); setTgt(null); setPop(null); setPeek(null); setFxSel(null); setExSel(null);
    if (isPvp) pvpRef.current?.sendAction(a);
    else setSoloS((cur) => {
      const next = applyAction(cur, a);
      if (next !== cur) soloReplayRef.current?.actions.push(a);
      return trackSolo(soloTracking.current!, cur, next);
    });
  };
  // Auto-Pass: only when the human's sole legal action is a pure pass/skip (never Mulligan, choices with options, or any real move).
  const autoOnly = legal.length === 1 && !s.winner && !s.rps && !s.awaitingMulligan && (legal[0].type === 'END_TURN' || legal[0].type === 'PASS'
    || (legal[0].type === 'RESOLVE_CHOICE' && legal[0].key === null)) ? legal[0] : null;
  const autoFire = autoPass && screen === 'duel' && !!autoOnly && !paused && !journal && !trashView;
  useEffect(() => {
    if (!autoFire || !autoOnly) return;
    setCallout({ text: tr('duel.autoPassing'), key: Date.now() });
    const t = setTimeout(() => act(autoOnly), 500);
    return () => clearTimeout(t);
  }, [autoFire, s]);
  const [tutOn, setTutOn] = useState(false); const [tutKey, setTutKey] = useState(0); // guided tutorial duel active
  // Persist active Solo Duel state across reloads (skip tutorial; clear on winner).
  useEffect(() => {
    if (mode !== 'solo') return;
    if (!started || tutOn || soloS.winner) {
      if (soloS.winner) clearSoloResume();
      return;
    }
    saveSoloResume({ state: soloS, setup, log: log.slice(-40), inDuel: screen === 'duel', savedAt: Date.now(), tracking: soloTracking.current ?? undefined });
  }, [mode, started, tutOn, soloS, setup, log, screen]);
  useEffect(() => {
    const t = soloTracking.current;
    if (!soloS.winner || !t || t.reported) return;
    if (setup.tutorial || tutOn) { t.reported = true; return; }
    const diff = sfx.loadAiDiff();
    try { reportSoloGame(t, soloS, diff); } catch { /* tracking must not affect the game */ }
    const rec = soloReplayRef.current;
    if (rec && !rec.uploaded && authUser) {
      rec.uploaded = true;
      const winEv = soloS.events.find((e) => e.type === 'win');
      const endReason = winEv?.detail ?? soloS.winReason ?? 'win';
      const order = rec.setup.turnOrder ?? 'rps';
      void uploadSoloReplay({
        id: rec.id,
        format: soloS.format,
        ruleset: soloS.ruleset,
        seed: rec.setup.seed,
        rps: order === 'rps',
        ...(order !== 'rps' ? { first: order === 'second' ? 'p2' : 'p1' } : {}),
        difficulty: diff,
        decks: rec.decks,
        cosmetics: { p1: liveCosmetics },
        actions: rec.actions.slice(),
        winner: soloS.winner,
        endReason,
      });
    }
  }, [soloS, setup.tutorial, tutOn, authUser]);

  const openReplay = async (replayId: string) => {
    setReplayErr(null);
    try {
      const { meta, replay } = await fetchReplay(replayId);
      const loaded = buildReplayTimeline(meta, replay);
      if (loaded.states.length === 0) {
        setReplayErr('This replay was recorded on an older version and cannot be played.');
        return;
      }
      clearFinalTimers();
      setFx(null);
      setCues([]);
      setSel(null);
      setTgt(null);
      setPop(null);
      setPeek(null);
      setFxSel(null);
      setExSel(null);
      setPaused(false);
      setJournal(false);
      setTrashView(null);
      setDealIntro(false);
      setMulliganDealHold(false);
      lastEventSeqRef.current = loaded.states[0].eventSeq;
      setReplayState({ ...loaded, stepIndex: 0, playing: false, speed: 1, suppressFx: true });
      setMode('replay');
      setScreen('duel');
    } catch (e) {
      setReplayErr(e instanceof Error ? e.message : 'Could not load replay');
    }
  };

  const exitReplay = () => {
    clearFinalTimers();
    setFx(null);
    setCues([]);
    setSel(null);
    setReplayState(null);
    setMode('solo');
    setScreen('home');
  };

  const replayJump = (nextIdx: number) => {
    setReplayState((cur) => {
      if (!cur) return cur;
      const clamped = Math.max(0, Math.min(cur.states.length - 1, nextIdx));
      clearFinalTimers();
      setFx(null);
      setCues([]);
      lastEventSeqRef.current = cur.states[clamped].eventSeq;
      return { ...cur, stepIndex: clamped, playing: false, suppressFx: true };
    });
  };

  useEffect(() => {
    if (!isReplay || !replayState.playing) return;
    if (replayState.stepIndex >= replayState.states.length - 1) {
      setReplayState((cur) => (cur ? { ...cur, playing: false } : cur));
      return;
    }
    const delay = replayState.speed === 1 ? 900 : replayState.speed === 2 ? 420 : 180;
    const t = window.setTimeout(() => {
      setReplayState((cur) => {
        if (!cur || !cur.playing) return cur;
        const nextIdx = Math.min(cur.states.length - 1, cur.stepIndex + 1);
        const suppress = cur.speed > 1;
        if (suppress) {
          clearFinalTimers();
          setFx(null);
          setCues([]);
          lastEventSeqRef.current = cur.states[nextIdx].eventSeq;
        }
        return { ...cur, stepIndex: nextIdx, playing: nextIdx < cur.states.length - 1, suppressFx: suppress };
      });
    }, delay);
    return () => window.clearTimeout(t);
  }, [isReplay, replayState?.playing, replayState?.stepIndex, replayState?.speed, replayState?.states.length]);

  const start = (o: Setup) => { soloTracking.current = newSoloTracking(); soloReplayRef.current = { id: crypto.randomUUID(), setup: o, decks: { p1: deckList(o.you), p2: deckList(o.ai) }, actions: [], uploaded: false }; setReplayState(null); setTutOn(!!o.tutorial); if (o.tutorial) setTutKey((k) => k + 1); setMode('solo'); setLog([]); setJournal(false); setTrashView(null); setSetup(o); setSoloS(newGame(o)); setDealIntro(true); setMulliganDealHold(!matchMedia('(prefers-reduced-motion: reduce)').matches); setDealShown({ p1: 0, p2: 0 }); setSel(null); setTgt(null); setPop(null); setFxSel(null); setPaused(false); setPauseSetup(false); setTicker(''); setStarted(true); setScreen('duel'); };
  const leavePvp = () => {
    if (isPvp && !s.winner) {
      pvpRef.current?.sendResign();
      sfx.playForfeit(); // resigning an unfinished match, then straight to the menu
    }
    clearActivePvpSession();
    pvpRef.current?.disconnect();
    setEmoteOpen(false);
    setPaused(false);
    setPauseSetup(false);
    setMode('solo');
    setScreen('home');
  };
  const forfeit = () => {
    if (s.winner) return;
    sfx.playForfeit();
    if (isPvp) pvpRef.current?.sendResign(); // server ends the match; both players stay for the result screen
    else {
      clearSoloResume();
      setSoloS((cur) => cur.winner ? cur : trackSolo(soloTracking.current!, cur, { ...cur, winner: SOLO_AI, winReason: 'life', eventSeq: cur.eventSeq + 1,
        events: [{ seq: cur.eventSeq + 1, turn: cur.turn, type: 'win', player: SOLO_AI, detail: 'forfeit' }] }));
    }
    setPaused(false);
    setPauseSetup(false);
  };
  const hasActs = (q: Sel) => actionsFor(s, legal, q, YOU).length > 0;
  const EFFECT: Partial<Record<Zone, string>> = { hand: 'ACTIVATE_SUPPORT_FROM_HAND', support: 'ACTIVATE_SUPPORT', char: 'ACTIVATE_CHARACTER', leader: 'LEADER_EFFECT' };
  const effectReady = (q: Sel) => q.owner === YOU && actionsFor(s, legal, q, YOU).some((a) => a.type === EFFECT[q.zone]) ? ' effect-ready' : '';
  const atk = s.pendingAttack;
  const swiping = !!drag?.moved;
  const atkSel = swiping ? drag!.sel : tgt; // attacker: live swipe, or tap-to-target mode from a menu
  const attacks = atkSel ? actionsFor(s, legal, atkSel, YOU).filter((a): a is Extract<Action, { type: 'DECLARE_ATTACK' }> => a.type === 'DECLARE_ATTACK') : [];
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
  // Effect targeting: one "Activate Effect" button, then tap the target card(s) on the field.
  const fxActs = fxSel ? fxSel.acts.filter((a) => legal.some((l) => JSON.stringify(l) === JSON.stringify(a))) : [];
  const fxOn = fxActs.length > 0; // auto-exits if the effect stops being legal (turn change, state change)
  const onBoard = (uid: string) => [s.players.p1, s.players.p2].some((p) => p.characters.some((c) => c?.uid === uid));
  const fxList = fxOn && (fxActs.filter((a) => !fxTargets(a).length).length > 1 || fxActs.some((a) => fxTargets(a).some((t) => !onBoard(t)))); // non-board targets: compact chooser fallback
  const fxPicked = fxSel?.picked ?? [];
  const fxSup = (t: string[]) => fxPicked.every((x) => t.includes(x));
  const fxExact = fxOn ? fxActs.find((a) => fxTargets(a).length === fxPicked.length && fxSup(fxTargets(a))) : undefined;
  const fxMore = fxOn && fxActs.some((a) => fxTargets(a).length > fxPicked.length && fxSup(fxTargets(a)));
  const fxCanPick = (uid: string) => fxOn && !fxList && (fxPicked.includes(uid) || fxActs.some((a) => fxSup(fxTargets(a)) && fxTargets(a).includes(uid)));
  const startFx = (acts: Action[]) => {
    const list = acts.filter(isFx);
    setSel(null); setPop(null); setPeek(null);
    if (!list.length) return;
    if (list.length === 1 && !fxTargets(list[0]).length) return act(list[0]); // untargeted: fire right away
    setTgt(null); setFxSel({ acts: list, picked: [] });
  };
  const pickFx = (uid: string) => {
    if (!fxCanPick(uid)) return setFxSel(null); // tapping a non-target card cancels
    const picked = fxPicked.includes(uid) ? fxPicked.filter((x) => x !== uid) : [...fxPicked, uid];
    const exact = fxActs.find((a) => fxTargets(a).length === picked.length && picked.every((x) => fxTargets(a).includes(x)));
    const more = fxActs.some((a) => fxTargets(a).length > picked.length && picked.every((x) => fxTargets(a).includes(x)));
    if (exact && !more) return act(exact); // max targets reached (single-target effects land here)
    setFxSel({ acts: fxSel!.acts, picked });
  };
  useEffect(() => {
    if (!fxOn) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setFxSel(null);
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [fxOn]);
  // EX Summon targeting: one "EX Summon" button, then tap the sacrifice Character(s) on your field (same UX as effect targeting).
  const exActs = exSel ? exSel.acts.filter((a) => legal.some((l) => JSON.stringify(l) === JSON.stringify(a))) : [];
  const exOn = exActs.length > 0; // auto-exits if the EX summon stops being legal (turn/phase change)
  const exPicked = exSel?.picked ?? [];
  const exSup = (pay: string[]) => exPicked.every((x) => pay.includes(x));
  const exMore = exOn && exActs.some((a) => a.payment.length > exPicked.length && exSup(a.payment));
  const exCanPick = (uid: string) => exOn && (exPicked.includes(uid) || exActs.some((a) => exSup(a.payment) && a.payment.includes(uid)));
  const exName = exSel ? getCardDisplayName(requireCard(exSel.cardId)) : '';
  const startEx = (acts: Action[], cardId: string) => {
    const list = acts.filter((a): a is ExAction => a.type === 'SUMMON_EX');
    setSel(null); setPop(null); setPeek(null); setTgt(null); setFxSel(null);
    if (list.length) setExSel({ acts: list, cardId, picked: [] });
  };
  const pickEx = (uid: string) => {
    if (!exCanPick(uid)) return setExSel(null); // tapping a non-sacrifice card cancels
    const picked = exPicked.includes(uid) ? exPicked.filter((x) => x !== uid) : [...exPicked, uid];
    const done = exActs.find((a) => a.payment.length === picked.length && picked.every((x) => a.payment.includes(x)));
    const more = exActs.some((a) => a.payment.length > picked.length && picked.every((x) => a.payment.includes(x)));
    if (done && !more) return act(done);
    setExSel({ ...exSel!, picked });
  };
  useEffect(() => {
    if (!exOn) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setExSel(null);
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [exOn]);
  const isAttacker = (owner: PlayerId, zone: Zone, uid?: string) => targeting && owner === YOU && atkSel!.zone === zone && atkSel!.uid === uid;
  /** Board tap: execute the attack on a legal target, ignore everything else while targeting, else inspect. */
  /** Board tap: execute the attack on a legal target; your Leader / activatable field cards get a compact menu; else inspect. */
  const tap = (q: Sel, hit?: Action) => (e: { currentTarget: Element }) => {
    if (dragged.current) { dragged.current = false; return; }
    if (fxOn && !fxList) return q.zone === 'char' && q.uid ? pickFx(q.uid) : setFxSel(null);
    if (exOn) return q.owner === YOU && q.zone === 'char' && q.uid ? pickEx(q.uid) : setExSel(null);
    if (hit) return act(hit);
    if (targeting || fxOn || exOn) return;
    const acts = q.owner === YOU ? actionsFor(s, legal, q, YOU) : [];
    if (q.owner === YOU && (q.zone === 'leader' || ((q.zone === 'char' || q.zone === 'support') && acts.some((a) => a.type !== 'DECLARE_ATTACK')))) {
      const f = frameRef.current!.getBoundingClientRect(), r = e.currentTarget.getBoundingClientRect();
      const below = r.top - f.top < 230;
      setPop({ sel: q, x: Math.max(84, Math.min(f.width - 84, r.left + r.width / 2 - f.left)), y: (below ? r.bottom : r.top) - f.top + (below ? 6 : -6), below });
    } else setSel(q);
  };

  // Swipe-to-attack: press your standing Character/Leader, drag past 10px, release on a highlighted enemy.
  const swipeable = (q: Sel) => q.owner === YOU && (q.zone === 'char' || q.zone === 'leader') && !targeting && !fxOn && !exOn &&
    actionsFor(s, legal, q, YOU).some((a) => a.type === 'DECLARE_ATTACK');
  const hoverAt = (x: number, y: number) =>
    document.elementsFromPoint(x, y).map((el) => el.closest('[data-atk-target]')?.getAttribute('data-atk-target')).find(Boolean) ?? null;
  const swipe = (q: Sel) => !swipeable(q) ? {} : {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (e.button !== 0) return;
      dragged.current = false;
      const f = frameRef.current!.getBoundingClientRect(), r = e.currentTarget.getBoundingClientRect();
      setPop(null);
      setDrag({ sel: q, x0: e.clientX, y0: e.clientY, x: e.clientX - f.left, y: e.clientY - f.top, ax: r.left + r.width / 2 - f.left, ay: r.top + r.height / 2 - f.top, moved: false, hover: null });
    },
  };
  const dragRef = useRef(drag); dragRef.current = drag;
  const attacksRef = useRef(attacks); attacksRef.current = attacks;
  // Track the swipe on window: React may swap the pressed card's DOM node mid-drag, which drops element pointer capture.
  const dragging = !!drag;
  useEffect(() => {
    if (!dragging) return;
    const move = (e: globalThis.PointerEvent) => {
      const d = dragRef.current; if (!d) return;
      const f = frameRef.current!.getBoundingClientRect();
      const moved = d.moved || Math.hypot(e.clientX - d.x0, e.clientY - d.y0) > 10;
      setDrag({ ...d, x: e.clientX - f.left, y: e.clientY - f.top, moved, hover: moved ? hoverAt(e.clientX, e.clientY) : null });
    };
    const up = (e: globalThis.PointerEvent) => {
      const d = dragRef.current; setDrag(null);
      if (!d?.moved) return; // a quick tap: let the click open the menu / inspector
      dragged.current = true;
      setTimeout(() => { dragged.current = false; }, 0);
      if (e.type !== 'pointerup') return;
      const key = hoverAt(e.clientX, e.clientY);
      const a = key && attacksRef.current.find((x) => (x.targetKind === 'leader' ? key === 'leader' : x.targetUid === key));
      if (a) act(a);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
  }, [dragging]);
  const hoverKey = drag?.hover;

  // Drag from hand: lift a hand card, drop it on your Character row (summon) or Support row (set / play from hand).
  const handActs = (uid: string) => legal.filter((a) => 'handUid' in a && a.handUid === uid);
  const zoneOk = (uid: string, zone: string | null) => !!zone && handActs(uid).some((a) =>
    zone === 'char' ? a.type === 'SUMMON' || a.type === 'SUMMON_EX' : a.type === 'SET_SUPPORT' || a.type === 'ACTIVATE_SUPPORT_FROM_HAND');
  const dropAt = (x: number, y: number) =>
    document.elementsFromPoint(x, y).map((el) => el.closest('[data-drop-zone]')?.getAttribute('data-drop-zone')).find(Boolean) ?? null;
  const hdRef = useRef(hd); hdRef.current = hd;
  const dropRef = useRef({ zoneOk, legal, s }); dropRef.current = { zoneOk, legal, s };
  const handDragging = !!hd;
  useEffect(() => {
    if (!handDragging) return;
    const move = (e: globalThis.PointerEvent) => {
      const d = hdRef.current; if (!d) return;
      const moved = d.moved || Math.hypot(e.clientX - d.x0, e.clientY - d.y0) > 10;
      const z = moved ? dropAt(e.clientX, e.clientY) : null;
      setHd({ ...d, x: e.clientX, y: e.clientY, moved, zone: dropRef.current.zoneOk(d.uid, z) ? z : null });
    };
    const up = (e: globalThis.PointerEvent) => {
      const d = hdRef.current; setHd(null); anyDrag.current = !!dragRef.current;
      if (!d?.moved) return; // quick tap: the click opens the inspector
      dragged.current = true;
      setTimeout(() => { dragged.current = false; }, 0);
      if (e.type !== 'pointerup') return;
      const z = dropAt(e.clientX, e.clientY);
      const { zoneOk, legal, s } = dropRef.current;
      const fx = legal.filter((a) => a.type === 'ACTIVATE_SUPPORT_FROM_HAND' && a.handUid === d.uid);
      const dy = d.y - d.y0;
      if (fx.length && dy > 18) { // swipe down toward the bottom Activate Effect bar
        if (dy > 38 || document.elementsFromPoint(e.clientX, e.clientY).some((el) => el.closest('[data-fx-drop]'))) {
          if (fx.length === 1) act(fx[0]);
          else setSel({ owner: YOU, zone: 'hand', cardId: handCardId(s, d.uid, YOU) ?? d.cardId, uid: d.uid });
        }
        return;
      }
      if (!zoneOk(d.uid, z)) return;
      const mine = legal.filter((a) => 'handUid' in a && a.handUid === d.uid);
      const direct = mine.find((a) => a.type === (z === 'char' ? 'SUMMON' : 'SET_SUPPORT'));
      const opts = direct ? [direct] : mine.filter((a) => a.type === (z === 'char' ? 'SUMMON_EX' : 'ACTIVATE_SUPPORT_FROM_HAND'));
      if (opts.length === 1) act(opts[0]); // several EX payments / targets: let the player choose in the inspector
      else if (opts[0]?.type === 'SUMMON_EX') setExSel({ acts: opts as ExAction[], cardId: handCardId(s, d.uid, YOU) ?? d.cardId, picked: [] }); // several EX payments: pick the sacrifice on the board
      else setSel({ owner: YOU, zone: 'hand', cardId: handCardId(s, d.uid, YOU) ?? d.cardId, uid: d.uid });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
  }, [handDragging]);

  // iOS Safari: swallow touch scrolling/panning while any card drag is active.
  // Installed for the whole duel (not after React commits the drag state): on iOS a touchmove that lands before the
  // listener exists can start a native pan, which fires pointercancel and kills the drag.
  const anyDrag = useRef(false); anyDrag.current = dragging || handDragging;
  useEffect(() => {
    const block = (e: TouchEvent) => { if (anyDrag.current && e.cancelable) e.preventDefault(); };
    window.addEventListener('touchmove', block, { passive: false });
    return () => window.removeEventListener('touchmove', block);
  }, []);
  function dropCls(p: PlayerId, zone: 'char' | 'support') {
    if (p !== YOU) return '';
    const on = !!hd?.moved && zoneOk(hd.uid, zone);
    return ' drop-zone' + (on ? ' drop-ok' + (hd!.zone === zone ? ' drop-hover' : '') : '');
  }

  const leaderOf = (p: PlayerId) => {
    const pl = s.players[p];
    const q: Sel = { owner: p, zone: 'leader', cardId: pl.leaderId };
    const hit = targetAction(p, 'leader');
    return <span className={'leader-wrap ' + (swipeable(q) ? 'swipeable' : '')} data-vfx-leader={p} data-atk-target={hit ? 'leader' : undefined} {...swipe(q)}><Card id={pl.leaderId} {...skinProps(pl.leaderId, p)} onClick={tap(q, hit)}
      className={'leader ' + (p === YOU && actionsFor(s, legal, q, YOU).some((a) => a.type === 'DECLARE_ATTACK') ? 'tut-attacker ' : '') + (p === YOU && actionsFor(s, legal, q, YOU).some((a) => a.type === 'RECOVERY') ? 'tut-leader-rec ' : '') + (hit ? 'tgt ' + (hoverKey === 'leader' ? 'hover ' : '') : '') + (isAttacker(p, 'leader') ? 'attacker ' : '') + (pl.leaderRested ? 'rested ' : '') + (hasActs(q) ? 'legal ' : '') + effectReady(q) +
        (atk?.attackerUid === 'leader:' + p ? 'lunging ' : '') + (atk?.targetKind === 'leader' && atk.attacker !== p ? 'targeted' : '')} /></span>;
  };

  /** One compact resource row per side: Chakra + Summon | Deck (+sleeve for you) + Trash (+ AI hand) | (Life sits beside each Leader on the center band) */
  const lifeOf = (p: PlayerId) => {
    const pl = s.players[p];
    const maxLife = pl.maxLife ?? (requireCard(pl.leaderId)?.stats.life ?? 20);
    return <b key={pl.life} className={'life' + (pl.life <= maxLife / 4 ? ' low' : pl.life <= maxLife / 2 ? ' mid' : '')} aria-label={tr('duel.life', { n: pl.life })}>{pl.life}</b>;
  };
  const resbar = (p: PlayerId) => {
    const pl = s.players[p];
    const up = pl.chakra.filter((c) => c.faceUp).length;
    const pile = (n: number, label: string, inner?: ReactNode, mark?: Record<string, string>) => <span className="pile" {...mark}>{inner}<b>{n}</b><small>{label}</small></span>;
    return (
      <div className={'resbar ' + p + (s.activePlayer === p ? ' active' : '') + (cues.some((c) => c.kind === 'chakra' && c.side === p) ? ' chakra-burst' : '')}>
        <div className="chakra-strip" aria-label={tr('duel.chakraOf', { n: up, max: pl.chakra.length })}>
          {pl.chakra.map((c) => <Card key={c.uid} id={c.cardId} src={p === YOU ? artOf(cosmetics.chakra) : oppCosmetics?.chakra ? artOf(oppCosmetics.chakra) : undefined} chromeOverride={p === YOU ? activeDevSkin : null} back={!c.faceUp} backSrc={cardBackArt('chakra')} className={'chakra-card ' + (c.faceUp ? '' : 'spent')} />)}
        </div>
        <Card id={pl.summonCardId} src={p === YOU ? summonArt(cosmetics.summon) : oppCosmetics?.summon ? summonArt(oppCosmetics.summon) : undefined} chromeOverride={p === YOU ? activeDevSkin : null} className={'summon-card ' + (pl.summonRested ? 'rested' : '')} onClick={() => fxOn ? setFxSel(null) : exOn ? setExSel(null) : !targeting && setSel({ owner: p, zone: 'summon', cardId: pl.summonCardId })} />
        <div className="piles">
          {(() => {
            const sid = p === YOU ? cosmetics.sleeve : oppCosmetics?.sleeve;
            return pile(dealActive ? pl.deck.length + pl.hand.length - Math.min(dealShown[p], pl.hand.length) : pl.deck.length, tr('duel.deck'), <i className={'deck-stack' + (hasSleeve(sid) ? ' sleeved' : '')} style={{ backgroundImage: 'url(' + cardBackArt('character', sid) + ')' }} />, { 'data-vfx-deck': p });
          })()}
          <button type="button" data-vfx-trash={p} className={'pile trash-pile' + (pl.trash.length ? ' has' : '')} aria-label={tr('duel.trashAria', { who: p === YOU ? tr('duel.your') : tr('duel.opponent'), n: pl.trash.length })}
            onClick={() => { setPop(null); setPeek(null); setTrashView(p); }}><i className="trash-slot" /><b>{pl.trash.length}</b><small>{tr('duel.trash')}</small></button>
          {p === AI && pile(dealActive ? Math.min(dealShown[p], pl.hand.length) : pl.hand.length, tr('duel.hand'), <i className={"deck-stack" + (hasSleeve(oppCosmetics?.sleeve) ? " sleeved" : "")} style={{ backgroundImage: 'url(' + cardBackArt('character', oppCosmetics?.sleeve) + ')' }} />, { 'data-vfx-opp-hand': p })}
        </div>
      </div>
    );
  };

  const charRow = (p: PlayerId) => (
    <div className={'row chars ' + p + dropCls(p, 'char')} data-drop-zone={p === YOU ? 'char' : undefined}>
      {s.players[p].characters.map((c: CharacterState | null, i) => {
        if (!c) return <div key={'e' + i} data-vfx-char-slot={p + '-' + i} className="slot" />;
        const q: Sel = { owner: p, zone: 'char', cardId: c.cardId, uid: c.uid };
        const card = requireCard(c.cardId);
        const hp = characterHealth(c, s.ruleset) - c.damage;
        return (
          <div key={c.uid} data-vfx-char-slot={p + '-' + i} data-instance-id={c.uid} data-atk-target={targetAction(p, 'char', c.uid) ? c.uid : undefined} {...swipe(q)} className={'char ' + (swipeable(q) ? 'swipeable ' : '') + (targetAction(p, 'char', c.uid) || fxCanPick(c.uid) || (p === YOU && exCanPick(c.uid)) ? 'tgt ' + (hoverKey === c.uid ? 'hover ' : '') : '') + ((fxOn && fxPicked.includes(c.uid)) || (exOn && exPicked.includes(c.uid)) ? 'fx-picked ' : '') + (isAttacker(p, 'char', c.uid) ? 'attacker ' : '') + (card.type === 'ex_character' ? 'ex ' : '') + (atk?.attackerUid === c.uid ? 'lunging ' : '') + (atk?.targetUid === c.uid ? 'targeted' : '')}>
            <Card id={c.cardId} {...skinProps(c.cardId, p)} className={(p === YOU && actionsFor(s, legal, q, YOU).some((a) => a.type === 'DECLARE_ATTACK') ? 'tut-attacker ' : '') + (c.rested ? 'rested ' : '') + (hasActs(q) ? 'legal' : '') + effectReady(q)} onClick={tap(q, targetAction(p, 'char', c.uid))} />
            <span className="pw">{characterPower(c, s.turn, s.ruleset)}</span>
            <span className="dm">{characterDamage(c, s.ruleset)}</span>
            <span key={c.damage} className={'hp ' + (c.damage ? 'hurt' : '')}>{hp}</span>
          </div>
        );
      })}
    </div>
  );

  const supportRow = (p: PlayerId) => (
    <div className={'row supports' + dropCls(p, 'support')} data-vfx-support-row={p} data-drop-zone={p === YOU ? 'support' : undefined}>
      {s.players[p].supports.map((x, slot) => {
        if (!x) return <div key={'e' + slot} className="sslot" />;
        const hidden = !isReplay && p === AI && !x.revealed;
        const q: Sel = { owner: p, zone: 'support', cardId: x.cardId, slot };
        const backSleeve = p === YOU ? cosmetics.sleeve : oppCosmetics?.sleeve;
        const oppSleeve = hidden ? cardBackArt('character', backSleeve) : undefined;
        return <Card key={x.uid} id={x.cardId} back={hidden} backSrc={oppSleeve} {...(hidden ? {} : skinProps(x.cardId, p))} className={'set ' + (p === YOU && hasActs(q) ? 'tut-counter ' : '') + (!x.revealed && hasSleeve(backSleeve) ? 'sleeved ' : '') + (hasActs(q) ? 'legal' : '') + effectReady(q)} onClick={hidden ? undefined : fxOn && !fxList ? () => setFxSel(null) : exOn ? () => setExSel(null) : tap(q)} />;
      })}
    </div>
  );

  const hand = s.players[YOU].hand;
  const step = hand.length > 1 ? Math.max(44, Math.min(76, (374 - 100) / (hand.length - 1))) : 0; // >=44px visible per card; tray scrolls beyond that
  const legalHand = new Set(legal.flatMap((a) => ('handUid' in a ? [handCardId(s, a.handUid, YOU)] : [])));

  let prompt = isPvp ? tr('duel.waitingFor', { name: oppName }) : tr('duel.aiThinking');
  let cta: ReactNode = null;
  if (exOn) {
    prompt = tr(exMore && exPicked.length ? 'duel.sacrificeMore' : 'duel.sacrifice', { name: exName });
    cta = <button type="button" className="btn ghost" data-tut="cancel" onClick={() => setExSel(null)}>{tr('common.cancel')}</button>;
  } else if (fxOn) {
    prompt = fxList ? tr('duel.chooseTargets') : fxPicked.length ? tr('duel.moreTargets') : tr('duel.tapTarget');
    cta = <><button type="button" className="btn ghost" data-tut="cancel" onClick={() => setFxSel(null)}>{tr('common.cancel')}</button>
      {!fxList && fxExact && fxMore && <button type="button" className="btn" data-tut="confirm" onClick={() => act(fxExact)}>{tr('duel.confirmN', { n: fxPicked.length })}</button>}</>;
  } else if (targeting) {
    prompt = tr(swiping ? 'duel.releaseTarget' : 'duel.tapTargetFor', { name: getCardDisplayName(requireCard(atkSel!.cardId)) });
    cta = <button type="button" className="btn ghost" data-tut="cancel" onClick={() => setTgt(null)}>{tr('common.cancel')}</button>;
  } else if (s.winner || s.rps) prompt = '';
  else if (s.pendingChoice?.player === YOU) prompt = tr('duel.chooseCard');
  else if (s.awaitingMulligan === YOU) {
    prompt = tr('duel.keepOpening');
    cta = mulliganDealHold ? null : <><button type="button" className="btn ghost" onClick={() => act({ type: 'MULLIGAN', player: YOU, keep: false })}>{tr('duel.mulligan')}</button>
      <button type="button" className="btn" data-tut="keep" onClick={() => act({ type: 'MULLIGAN', player: YOU, keep: true })}>{tr('duel.keepHand')}</button></>;
  } else if (decider === YOU && s.step === 'counter') {
    prompt = tr('duel.respond');
    cta = <button type="button" className="btn" data-tut="pass" onClick={() => act({ type: 'PASS', player: YOU })}>{tr('duel.pass')}</button>;
  } else if (decider === YOU) {
    prompt = tr('duel.tapGlowing');
    cta = <button type="button" className="btn" data-tut="end" onClick={() => act({ type: 'END_TURN', player: YOU })}>{tr('duel.endTurn')}</button>;
  }

  const selCard = sel && requireCardForRuleset(sel.cardId, s.ruleset);
  const selActs = sel ? actionsFor(s, legal, sel, YOU) : [];

  const pvpDeckOpts = (name: string, ruleset: Ruleset = 'gencon26') => {
    const active = findDeck(setup.you) ?? DECKS[0];
    return { name, deck: deckToPayload(active, ruleset), cosmetics: cosmeticsToPayload(deckCosmetics(active.key, shownCosmeticsAll)) };
  };
  if (maint && !isAdmin) {
    if (!authReady) return <div className="app mnt" aria-busy="true" />; // hold until the session check settles
    return (
      <div className="app mnt">
        <main className="mnt-card" role="main">
          <img className="mnt-logo" src={import.meta.env.BASE_URL + 'assets/ntcgo-logo.png'} alt="NARUTO CARD GAME" />
          <h1>{tr('duel.maintenance')}</h1>
          <p>{siteData.config.announcement_text.trim() || tr('duel.maintenanceDefault')}</p>
          {authUser ? <>
            <small className="mnt-user">{tr('duel.signedInAs')}{authUser.username}</small>
            <button type="button" className="btn ghost" onClick={() => { void logoutAccount(); setAuthUser(null); }}>{tr('common.signOut')}</button>
          </> : <button type="button" className="btn" onClick={() => setLockAuth(true)}>{tr('common.signIn')}</button>}
        </main>
        {lockAuth && !authUser && <AuthSheet user={null} onAuth={(u) => { setAuthUser(u); if (u) setLockAuth(false); }} onClose={() => setLockAuth(false)} />}
      </div>
    );
  }
  const creatorMessages = authReady && authUser && <CreatorMessages key={authUser.id} />;
  const adminBar = maint && isAdmin && <>
    <div className="mnt-bar" role="status"><span>{tr('duel.maintenanceLock')}</span>
      <button type="button" onClick={() => setLockAdmin(true)}>{tr('home.adminPortal')}</button></div>
    {lockAdmin && <AdminChunkBoundary onClose={() => setLockAdmin(false)}><Suspense fallback={<AdminLoadFallback />}><AdminPortal currentUser={authUser!} onWatchReplay={(id) => { setLockAdmin(false); void openReplay(id); }} onClose={() => setLockAdmin(false)} /></Suspense></AdminChunkBoundary>}
  </>;

  const replayErrModal = replayErr && (
    <div className="scrim hm-scrim" onClick={() => setReplayErr(null)}>
      <div className="hm-sheet replay-err-modal" role="dialog" aria-modal="true" aria-label="Replay error" onClick={(e) => e.stopPropagation()}>
        <h3>Replay Unavailable</h3>
        <p className="hm-note">{replayErr}</p>
        <button type="button" className="btn" onClick={() => setReplayErr(null)}>{tr('common.close')}</button>
      </div>
    </div>
  );

  if (screen === 'home') return <>{adminBar}{creatorMessages}{replayErrModal}<HomeMenu customDecks={customDecks} onCustomDecks={setCustomDecks} setup={setup} canResume={started && !soloS.winner} resumeLeaderColor={getCard(soloS.players.p1.leaderId)?.color} cosmetics={cosmeticsAll} onCosmetics={setCosmetics}
    authUser={authUser} onAuthUser={setAuthUser} siteData={siteData} onWatchReplay={(id) => void openReplay(id)}
    onStart={(o) => start(o.tutorial ? { ...o, seed: TUTORIAL_SEED } : { ...o, seed: randomSeed() })} onResume={() => { setMode('solo'); setScreen('duel'); }}
    onSelectDeck={(you) => setSetup((p) => ({ ...p, you, ai: sameFormat(you).some((d) => d.key === p.ai) ? p.ai : sameFormat(you).find((d) => d.key !== you)!.key }))}
    pvp={pvp} initialRoomCode={initialRoomCode}
    onPvpQuickMatch={(name, ruleset, targetQueueId) => pvpRef.current?.joinQueue(pvpDeckOpts(name, ruleset), targetQueueId)}
    onPvpJoinRoom={(code, name, ruleset) => pvpRef.current?.joinRoom(code, pvpDeckOpts(name, ruleset))}
    onPvpCancel={() => pvpRef.current?.disconnect()} /></>;

  return (<>{adminBar}{creatorMessages}{replayErrModal}
    <div className={'app duel ' + (isReplay ? 'replay-mode ' : '') + (dealActive && dealIntro ? 'deal-pending ' : '') + (dealActive ? 'deal-running ' : '') + (reduced ? 'reduced ' : '') + (cues.some((c) => c.kind === 'hit' && c.amount >= 4) ? 'shake-lg ' : cues.some((c) => c.kind === 'hit') ? 'shake-md ' : '') + (targeting || exOn || (fxOn && !fxList) ? 'targeting' : '') + (exOn || (fxOn && !fxList) ? ' fx-targeting' : '')}>
      {(() => {
        const previewId = hoveredCard?.id ?? s.players[YOU].leaderId;
        const previewArt = hoveredCard?.artId ?? cardDisplayId(s.players[YOU].leaderId, cosmetics, s.ruleset);
        const pc = getCard(previewId);
        return (
          <aside className="duel-rail" aria-label={tr('duel.livePreviewAria')}>
            <div className="duel-rail-head">
              <span className="duel-rail-kicker">{hoveredCard ? tr('duel.livePreview') : tr('duel.yourLeader')}</span>
              <span className="duel-rail-turn">{tr('duel.turn')} {s.turn} · {phaseName(s.phase)}</span>
            </div>
            {pc && (
              <>
                <div className={'duel-rail-art ' + (isFoil(pc) ? 'foil' : '') + ' el-' + (pc.color ?? 'red')} style={{ '--cc': pc.color ? 'var(--' + pc.color + ')' : 'var(--brand-gold)' } as CSSProperties}>
                  <img src={artOf(previewArt) ?? artOf(pc.id)} alt={getCardDisplayName(pc) ?? pc.id} draggable={false} />
                </div>
                <div className="duel-rail-info">
                  <h3>{getCardDisplayName(pc)}</h3>
                  {pc.traits.length > 0 && <div className="duel-rail-traits">{pc.traits.map(getCardTrait).join(' · ')}</div>}
                  <div className="duel-rail-stats">
                    {pc.stats.damage != null && <span><small>DMG</small><b>{pc.stats.damage}</b></span>}
                    {pc.stats.power != null && <span><small>POW</small><b>{pc.stats.power}</b></span>}
                    {pc.type === 'leader' ? (pc.stats.life != null && <span><small>LIFE</small><b>{pc.stats.life}</b></span>) : (pc.stats.health != null && <span><small>HP</small><b>{pc.stats.health}</b></span>)}
                    {pc.support?.cost != null && <span><small>COST</small><b>{pc.support.cost}</b></span>}
                  </div>
                  {(pc.skills.length > 0 || pc.support) && (
                    <div className="duel-rail-fx">
                      {pc.skills.map((sk, i) => <p key={i}>{sk.labels.map((l) => <span key={l} className="insp-kw">{getCardSkillLabel(l)}</span>)}{getCardSkillText(pc, i)}</p>)}
                      {pc.support && <p><span className="insp-kw">{tr('common.support')}</span><span className="insp-kw">{getCardSupportTiming(pc.support.timing)}</span>{getCardSupportText(pc)}</p>}
                    </div>
                  )}
                </div>
              </>
            )}
            <div className="duel-rail-foot">{hoveredCard ? tr('duel.clickActions') : tr('duel.hoverInspect')}</div>
          </aside>
        );
      })()}
      <main className="frame" ref={frameRef}
        onMouseOver={(e) => { const el = (e.target as Element).closest('[data-card-id]'); if (el) { const id = el.getAttribute('data-card-id')!; const artId = el.getAttribute('data-card-art') || id; setHoveredCard((cur) => (cur?.id === id && cur.artId === artId ? cur : { id, artId })); } }}
        onMouseLeave={() => setHoveredCard(null)}
        onClick={(e) => { if ((fxOn || exOn) && !(e.target as Element).closest('.card, .char, button, .hand-peek, .popover, .sheet')) fxOn ? setFxSel(null) : setExSel(null); }}
        data-playmat={cosmetics.playmat ?? 'leaf'}>
        <section className={'side opp' + (s.activePlayer === AI ? ' active' : '')} data-playmat={oppPlaymat}>
          <div className="ai-tag">
            <span>{oppDev ? <span className="dev-gold-name">{oppName}</span> : oppName}{isReplay ? ' · ' + s.players[AI].hand.length + ' hand' : ''}</span>
            <div className="hud-acts">
              {isPvp && (
                <button type="button" className={'hud-btn' + (emoteOpen ? ' on' : '')} disabled={targeting || fxOn || exOn} aria-label={tr('duel.quickEmotes')} aria-expanded={emoteOpen} onClick={() => setEmoteOpen((o) => !o)}>
                  <span aria-hidden="true">💬</span>
                </button>
              )}
              {!isReplay && (
                <>
                  <button type="button" className="hud-btn" disabled={targeting || fxOn || exOn} aria-label={tr('duel.journalAria')} aria-haspopup="dialog" aria-expanded={journal} onClick={() => { setEmoteOpen(false); setJournal(true); }}>
                    <ScrollIcon />
                  </button>
                  <button type="button" className="menu-btn" disabled={targeting || fxOn || exOn} aria-label={tr('duel.matchMenu')} aria-haspopup="dialog" aria-expanded={paused} onClick={() => { setEmoteOpen(false); setPauseSetup(false); setPaused(true); }}><i /><i /><i /></button>
                </>
              )}
              {isReplay && <span className="replay-pill">REPLAY</span>}
            </div>
          </div>
          {isReplay && (
            <div className="replay-opp-hand" aria-label={oppName + ' hand'}>
              {s.players[AI].hand.length === 0 ? <span className="replay-hand-empty">No cards in hand</span> : s.players[AI].hand.map((h) => (
                <Card key={h.uid} id={h.cardId} {...skinProps(h.cardId, AI)} className="replay-mini-card" onClick={() => setSel({ owner: AI, zone: 'hand', cardId: h.cardId, uid: h.uid })} />
              ))}
            </div>
          )}
          {resbar(AI)}{supportRow(AI)}<div className="arena">{charRow(AI)}</div>
        </section>

        <section className={'center ' + (s.activePlayer === YOU ? 'mine' : 'theirs')} aria-live="polite">
          <div className="center-leader opp">{leaderOf(AI)}{lifeOf(AI)}</div>
          {(() => { const mid = !targeting && !fxOn && !exOn && (atk || s.chain.length > 0) ? (
            <div className="chain">
              {atk && <span className="atk">{nameOfUid(s, atk.attackerUid)} → {atk.targetKind === 'leader' ? tr('common.leader') : nameOfUid(s, atk.targetUid!)}</span>}
              {s.chain.map((l, i) => <ArtImg key={l.uid + i} src={artOf(l.cardId)} alt={getCardDisplayName(requireCard(l.cardId))} className={l.player} />)}
              <span className="prio">{s.priority === YOU ? tr('duel.yourPriority') : s.priority === AI ? tr('duel.aiPriority') : tr('duel.resolving')}</span>
            </div>
          ) : <span className={'phase-line' + (isPvp ? ' pvp' : '')}>{(() => {
              const who = targeting || fxOn || exOn ? prompt : s.awaitingMulligan === YOU ? tr('duel.keepOrDraw')
                : decider === YOU && s.step === 'counter' ? tr('duel.response')
                : s.pendingChoice?.player === YOU ? tr('duel.chooseCard')
                : s.activePlayer === YOU ? tr('duel.yourTurn') : tr('duel.enemyTurn');
              const phase = !targeting && !fxOn && !exOn && s.phase ? phaseName(s.phase) : '';
              // Stacked status lines (no middle dots): Solo = Turn / Who / Phase; PvP = Turn - Who / Phase (timer sits between).
              return isPvp ? <><span>{oppLabel(tr('duel.turnN', { n: s.turn }) + ' - ' + who)}</span>{phase && <span>{phase}</span>}</>
                : <><span>{tr('duel.turnN', { n: s.turn })}</span><span>{who}</span>{phase && <span>{phase}</span>}</>;
            })()}</span>;
            return isPvp && !s.winner ? <TurnClock msg={pvp.stateMsg!} mine={decider === YOU}
              windowKey={[s.turn, s.activePlayer, decider, s.step, s.awaitingMulligan, !!s.rps, s.pendingChoice?.player].join('|')}>{mid}</TurnClock> : mid;
          })()}
          <div className="center-leader you">{lifeOf(YOU)}{leaderOf(YOU)}</div>
        </section>

        <section className={'side you' + (s.activePlayer === YOU ? ' active' : '')} data-playmat={youPlaymat}><div className="arena">{charRow(YOU)}</div>{supportRow(YOU)}{resbar(YOU)}</section>

        <section className="hand" data-vfx-hand aria-label={tr('duel.yourHand')}>
          <div className="fan" style={{ width: `calc(${step * Math.max(0, hand.length - 1)}px + var(--hand-card-w))` }}>
            {hand.map((h, i) => {
              const off = i - (hand.length - 1) / 2;
              return <span key={h.uid} data-vfx-hand-card={h.uid} onPointerDown={(e) => { if (!isReplay && e.button === 0 && !targeting && !fxOn && !exOn) { anyDrag.current = true; setHd({ uid: h.uid, cardId: h.cardId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, moved: false, zone: null }); } }}><Card id={h.cardId} {...skinProps(h.cardId, YOU)} className={'in-hand ' + (legal.some((a) => a.type === 'SUMMON' && a.handUid === h.uid && (!tutOn || h.cardId !== 'N-002')) ? 'tut-summonable ' : '') + (legal.some((a) => a.type === 'SET_SUPPORT' && a.handUid === h.uid && (!tutOn || h.cardId === 'N-002')) ? 'tut-support-hand ' : '') + (legal.some((a) => a.type === 'SUMMON_EX' && a.handUid === h.uid) ? 'tut-ex-hand ' : '') + (legalHand.has(h.cardId) ? 'legal' : '') + effectReady({ owner: YOU, zone: 'hand', cardId: h.cardId }) + (hd?.moved && hd.uid === h.uid ? ' lifting' : '')}
                style={{ left: i * step, rotate: off * 2.5 + 'deg', translate: '0 ' + off * off * 2.2 + 'px', zIndex: i } as CSSProperties}
                onClick={() => { if (isReplay) { setSel({ owner: YOU, zone: 'hand', cardId: h.cardId, uid: h.uid }); return; } if (dragged.current) { dragged.current = false; return; } if (fxOn) setFxSel(null); else if (exOn) setExSel(null); else if (!targeting) { setPop(null); setPeek((v) => (v === h.uid ? null : h.uid)); } }} /></span>
            })}
          </div>
        </section>

        <div className="cta-bar">{cta}</div>

        {journal && (
          <div className="scrim" onClick={() => setJournal(false)}>
            <div className="sheet journal" role="dialog" aria-label={tr('duel.battleJournal')} onClick={(e) => e.stopPropagation()}>
              <SheetHead title={tr('duel.journal')} onClose={() => setJournal(false)} />
              <ol>{log.length ? log.map((t, i) => <li key={i}>{oppLabel(t)}</li>) : <li>{tr('duel.noActions')}</li>}</ol>
              <button type="button" className="btn ghost" onClick={() => setJournal(false)}>{tr('common.close')}</button>
            </div>
          </div>
        )}

        {trashView && (() => {
          const cards = [...s.players[trashView].trash].reverse(); // newest on top
          const title = (trashView === YOU ? tr('duel.yourTrash') : tr('duel.oppTrash')) + ' (' + cards.length + ')';
          return (
            <div className="scrim" onClick={() => setTrashView(null)}>
              <div className="sheet journal trash-view" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
                <SheetHead title={title} onClose={() => setTrashView(null)} />
                {cards.length ? <div className="trash-grid">{cards.map((t) => {
                  const c = requireCard(t.cardId);
                  const meta = [c.support && tr('duel.chakraCost', { n: c.support.cost }), c.stats.power != null && tr('duel.pwr', { n: c.stats.power }), typeName(c.type)].filter(Boolean).join(' · ');
                  return (
                    <div key={t.uid} className="trash-tile">
                      <Card id={t.cardId} {...skinProps(t.cardId, trashView)} onClick={() => setSel({ owner: trashView, zone: 'trash', cardId: t.cardId })} />
                      <b>{getCardDisplayName(c)}</b><small>{meta}</small>
                    </div>
                  );
                })}</div> : <p className="trash-empty">{tr('duel.noTrash')}</p>}
                <button type="button" className="btn ghost" onClick={() => setTrashView(null)}>{tr('common.done')}</button>
              </div>
            </div>
          );
        })()}

        {hd?.moved && <div className="hand-ghost" style={{ left: hd.x, top: hd.y }}><Card id={hd.cardId} {...skinProps(hd.cardId, YOU)} /></div>}
        {hd?.moved && hd.y - hd.y0 > 18 && legal.some((a) => a.type === 'ACTIVATE_SUPPORT_FROM_HAND' && a.handUid === hd.uid) &&
          <div className={'fx-drop' + (hd.y - hd.y0 > 38 ? ' armed' : '')} data-fx-drop>{tr('duel.activateEffect')}</div>}

        {peek && !hd?.moved && (() => {
          const h = hand.find((x) => x.uid === peek);
          if (!h) return null;
          const c = requireCard(h.cardId);
          const acts = actionsFor(s, legal, { owner: YOU, zone: 'hand', cardId: h.cardId, uid: h.uid }, YOU);
          const tier = peekTier(cardDisplayId(h.cardId, cosmetics, s.ruleset), c);
          const snip = getCardEffectSummary(c); // full effect, not just the first skill line
          return (
            <>
              <div className="peek-dismiss" onPointerDown={() => setPeek(null)} />
              <div className={'hand-peek peek pk-' + tier} role="toolbar" aria-label={getCardDisplayName(c)}>
                <div className="peek-head">
                  <b>{getCardDisplayName(c)}</b>
                  <small>{[c.stats.power != null && tr('duel.pwr', { n: c.stats.power }), c.stats.health != null && tr('duel.hp', { n: c.stats.health }), c.support && tr('duel.supportMeta', { n: c.support.cost })].filter(Boolean).join(' · ')}</small>
                </div>
                {snip && <p>{snip}</p>}
                {peekHint && <div className="peek-hint" role="status">{peekHint}</div>}
                <div className="peek-acts">
                  {acts.filter((a) => !isFx(a) && a.type !== 'SUMMON_EX').map((a, i) => <button type="button" key={i} className="btn" data-tut={tutTag(a)} onClick={() => act(a)}>{label(s, a, YOU)}</button>)}
                  {acts.some((a) => a.type === 'SUMMON_EX') && <button type="button" className="btn" data-tut="ex-summon" onClick={() => startEx(acts, h.cardId)}>{tr('duel.exSummon')}</button>}
                  {acts.some(isFx) ? <button type="button" className="btn" data-tut="activate" onClick={() => startFx(acts)}>{tr('duel.activateEffect')}</button>
                    : c.support && (() => {
                      const blk = handSupportBlock(s, YOU, h.uid);
                      if (blk !== 'noChakra' && blk !== 'noSlot' && blk !== 'noTarget') return null;
                      const msg = blk === 'noChakra' ? tr('duel.noChakra', { n: c.support!.cost }) : blk === 'noSlot' ? tr('duel.noSlot') : tr('duel.noTarget');
                      return <button type="button" className="btn dim" aria-disabled="true" data-tut="activate" onClick={() => setPeekHint(msg)}>{tr('duel.activateEffect')}</button>;
                    })()}
                  <button type="button" className="btn ghost" onClick={() => { setSel({ owner: YOU, zone: 'hand', cardId: h.cardId, uid: h.uid }); setPeek(null); }}>{tr('duel.inspect')}</button>
                </div>
              </div>
            </>
          );
        })()}

        {swiping && drag && (
          <svg className="swipe-line" aria-hidden="true">
            <defs><marker id="ah" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill={hoverKey ? '#ff4d3d' : '#ffd86a'} /></marker></defs>
            <line x1={drag.ax} y1={drag.ay} x2={drag.x} y2={drag.y} stroke={hoverKey ? '#ff4d3d' : '#ffd86a'} strokeWidth="3.5" strokeLinecap="round" markerEnd="url(#ah)" />
          </svg>
        )}

        {pop && (() => {
          const q = pop.sel;
          const acts = actionsFor(s, legal, q, YOU);
          const attack = acts.find((a) => a.type === 'DECLARE_ATTACK');
          const others = acts.filter((a) => a.type !== 'DECLARE_ATTACK' && a.type !== 'LEADER_EFFECT' && a.type !== 'RECOVERY');
          const why = s.turn <= 2 ? tr('duel.fromTurn3') : tr('duel.unavailable');
          const item = (text: string, a: Action | undefined, hint: string, run: () => void, tut?: string) =>
            <button type="button" className="pop-btn" data-tut={tut} disabled={!a} onClick={run}><span>{text}</span>{!a && <small>{hint}</small>}</button>;
          return (
            <>
              <div className="pop-dismiss" onPointerDown={() => setPop(null)} />
              <div className={'popover ' + (pop.below ? 'below' : 'above')} role="menu" style={{ left: pop.x, top: pop.y }} aria-label={getCardDisplayName(requireCard(q.cardId))}>
                {q.zone === 'leader' ? <>
                  {item(tr('duel.attack'), attack, why, () => { setTgt(q); setPop(null); }, 'attack')}
                  {item(tr('duel.activateEffect'), acts.find((a) => a.type === 'LEADER_EFFECT'), tr('duel.unavailable'), () => startFx(acts), 'activate')}
                  {item(tr('duel.recoverChakra'), acts.find((a) => a.type === 'RECOVERY'), s.players[YOU].leaderRested ? tr('duel.leaderRested') : tr('duel.unavailable'), () => act(acts.find((a) => a.type === 'RECOVERY')!), 'recover')}
                </> : <>
                  {attack && <button type="button" className="pop-btn" data-tut="attack" onClick={() => { setTgt(q); setPop(null); }}><span>{tr('duel.attack')}</span></button>}
                  {others.some(isFx) && <button type="button" className="pop-btn" data-tut="activate" onClick={() => startFx(others)}><span>{tr('duel.activateEffect')}</span></button>}
                </>}
                <button type="button" className="pop-btn inspect" onClick={() => { setSel(q); setPop(null); }}><span>{tr('duel.inspect')}</span></button>
              </div>
            </>
          );
        })()}

        {tutOn && !isPvp && <TutorialOverlay key={tutKey} s={s} you={YOU} legal={legal} ui={{ peek: !!peek || !!sel, pop: !!pop, targeting, fxOn, exOn }} onSkip={() => setTutOn(false)} onHome={() => { setTutOn(false); setScreen('home'); }} />}
        {isPvp && emoteOpen && (
          <>
            <div className="pop-dismiss" onPointerDown={() => setEmoteOpen(false)} />
            <div className="emote-pop" role="menu" aria-label={tr('duel.quickEmotes')}>
              {EMOTE_IDS.map((id) => (
                <button key={id} type="button" className="emote-opt" role="menuitem" onClick={() => { pvpRef.current?.sendEmote(id); setEmoteOpen(false); }}>
                  {emoteLabel(id)}
                </button>
              ))}
            </div>
          </>
        )}
        {isPvp && emoteToast && (
          <div key={emoteToast.key} className="emote-toast" role="status" aria-live="polite">
            <small>{emoteToast.from}</small>
            <b>{emoteToast.text}</b>
          </div>
        )}
        {isPvp && pvp.status === 'connecting' && <div className="pvp-pill pvp-conn lost" role="status">{tr('duel.connectionLost')}</div>}
        {isPvp && pvp.status !== 'connecting' && !pvp.stateMsg!.opponentConnected && !s.winner && <OppDropCountdown key={pvp.stateMsg!.opponentDisconnectedAtMs ?? 0} msg={pvp.stateMsg!} name={oppName} />}
        {callout && sfx.loadCallouts() && <div key={callout.key} className="ai-callout" role="status">{oppLabel(callout.text)}</div>}
        <DuelVfxOverlay s={s} you={YOU} reduced={reduced || (isReplay && replayState.suppressFx)} onOpeningDeal={(dealing) => { setMulliganDealHold(dealing); if (!dealing) setDealIntro(false); }} onDealStep={(owner, launched) => setDealShown((cur) => ({ ...cur, [owner]: launched }))} leaderColors={{ p1: getCard(s.players.p1.leaderId)?.color ?? null, p2: getCard(s.players.p2.leaderId)?.color ?? null }} artFor={(id, owner) => ({ src: skinProps(id, owner).src ?? artOf(id) ?? '', artId: skin(id, owner) })} />
        {fx && <div key={fx.key} className={'fx fx-' + fx.kind} />}
        {cues.map((c) => c.kind === 'hit' ? <span key={c.key}><i className={'impact-ring ' + c.side} aria-hidden="true" /><b className={'hit-pop ' + c.side} aria-hidden="true">-{c.amount}</b></span> : null)}

        {sel && selCard && (
          <div className="scrim" onClick={() => setSel(null)}>
            <div className="inspector" role="dialog" aria-label={getCardDisplayName(selCard)} onClick={(e) => e.stopPropagation()}>
              {(() => {
                const shownId = sel.zone === 'summon'
                  ? (sel.owner === YOU ? cosmetics.summon : oppCosmetics?.summon ?? selCard.id)
                  : sel.owner === YOU ? cardDisplayId(selCard.id, cosmetics, s.ruleset)
                  : oppCosmetics ? cardDisplayId(selCard.id, oppCosmetics, s.ruleset) : rulesetArtId(selCard.id, s.ruleset);
                const shownSrc = sel.zone === 'summon' ? summonArt(shownId) : (artOf(shownId) ?? artOf(selCard.id));
                return (
                  <FlipCardArt cardKey={sel.owner + ':' + sel.zone + ':' + (sel.uid ?? sel.cardId)} type={sel.zone === 'summon' ? 'summon' : selCard.type} sleeve={sel.owner === YOU ? cosmetics.sleeve : oppCosmetics?.sleeve}
                    className={'insp-art ' + (isFoil(selCard) ? 'foil' : '') + chaseFoil(shownId) + ' el-' + (selCard.color ?? 'red')} style={{ '--cc': selCard.color ? 'var(--' + selCard.color + ')' : 'var(--brand-gold)' } as CSSProperties}>
                    <NarutoHoloCard active card={selCard} chromeOverride={sel.owner === YOU ? activeDevSkin : null} artId={shownId}><img src={shownSrc} alt={getCardDisplayName(selCard)} /></NarutoHoloCard>
                  </FlipCardArt>
                );
              })()}
              <InspectorInfo card={selCard} onClose={() => setSel(null)}>
                {peekHint && <div className="peek-hint" role="status">{peekHint}</div>}
                {(selActs.length > 0 || (sel.zone === 'hand' && sel.owner === YOU && sel.uid && selCard.support && ['noChakra', 'noSlot', 'noTarget'].includes(handSupportBlock(s, YOU, sel.uid) ?? ''))) && <div className="actions">
                  {selActs.some((a) => a.type === 'DECLARE_ATTACK') && <button type="button" className="btn" data-tut="attack" onClick={() => { setTgt(sel); setSel(null); }}>{tr('duel.attack')}</button>}
                  {selActs.filter((a) => a.type !== 'DECLARE_ATTACK' && !isFx(a) && a.type !== 'SUMMON_EX').map((a, i) => <button type="button" key={i} className="btn" data-tut={tutTag(a)} onClick={() => act(a)}>{label(s, a, YOU)}</button>)}
                  {selActs.some((a) => a.type === 'SUMMON_EX') && <button type="button" className="btn" data-tut="ex-summon" onClick={() => startEx(selActs, sel!.cardId)}>{tr('duel.exSummon')}</button>}
                  {selActs.some(isFx) ? <button type="button" className="btn" data-tut="activate" onClick={() => startFx(selActs)}>{tr('duel.activateEffect')}</button>
                    : sel.zone === 'hand' && sel.owner === YOU && sel.uid && selCard.support && (() => {
                      const blk = handSupportBlock(s, YOU, sel.uid);
                      if (blk !== 'noChakra' && blk !== 'noSlot' && blk !== 'noTarget') return null;
                      const msg = blk === 'noChakra' ? tr('duel.noChakra', { n: selCard.support!.cost }) : blk === 'noSlot' ? tr('duel.noSlot') : tr('duel.noTarget');
                      return <button type="button" className="btn dim" aria-disabled="true" data-tut="activate" onClick={() => setPeekHint(msg)}>{tr('duel.activateEffect')}</button>;
                    })()}
                </div>}
              </InspectorInfo>
            </div>
          </div>
        )}

        {!isReplay && s.rps && !s.winner && (() => {
          const rps = s.rps;
          const myPick = rps.picks[YOU];
          const oppPicked = Boolean(rps.picks[AI]);
          const cap = (c?: string) => (c ? c[0].toUpperCase() + c.slice(1) : '');
          const rpsIcon = (c: RpsChoice) => c === 'rock'
            ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d="M6 12V7a2 2 0 0 1 4 0v2"/><path d="M10 9V6a2 2 0 0 1 4 0v3"/><path d="M14 9V7a2 2 0 0 1 4 0v6a6 6 0 0 1-6 6h-1a5 5 0 0 1-5-5v-2a2 2 0 0 1 4 0"/></svg>
            : c === 'paper'
            ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d="M6 13V5a1.5 1.5 0 0 1 3 0v5"/><path d="M9 10V4a1.5 1.5 0 0 1 3 0v6"/><path d="M12 10V5a1.5 1.5 0 0 1 3 0v6"/><path d="M15 11V7a1.5 1.5 0 0 1 3 0v7a6 6 0 0 1-6 6h-1a5 5 0 0 1-5-5v-2"/></svg>
            : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><circle cx="6.5" cy="17.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/><path d="M8.3 15.7 19 5"/><path d="M15.7 15.7 5 5"/></svg>;
          const lastSummary = rps.lastPicks
            ? (rps.lastPicks[YOU] === rps.lastPicks[AI]
              ? tr('rps.tie', { hand: rpsHand(rps.lastPicks[YOU]) })
              : tr('rps.youThrew', { you: rpsHand(rps.lastPicks[YOU]), name: oppName, them: rpsHand(rps.lastPicks[AI]) }))
            : null;
          return (
            <div className="scrim">
              <div className="sheet rps-modal" role="dialog" aria-label={tr('rps.aria')}>
                <span className="rps-kicker">{tr('rps.title', { n: rps.round })}</span>
                <h3>{rps.winner === YOU ? tr('rps.youWon') : rps.winner === AI ? oppLabel(tr('rps.oppWon', { name: oppName })) : tr('rps.prompt')}</h3>
                {lastSummary && <p className="rps-sub">{oppLabel(lastSummary)}</p>}
                {!rps.winner ? (
                  myPick ? (
                    <p className="rps-wait">{tr('rps.lockedIn')} <b>{rpsHand(myPick)}</b> {oppLabel(tr('rps.waitingFor', { name: oppName }))}</p>
                  ) : (
                    <div className="rps-choices">
                      {(['rock', 'paper', 'scissors'] as const).map((c) => (
                        <button type="button" key={c} className="rps-btn" onClick={() => act({ type: 'RPS_PICK', player: YOU, choice: c })}>
                          {rpsIcon(c)}<span>{rpsHand(c)}</span>
                        </button>
                      ))}
                    </div>
                  )
                ) : rps.winner === YOU ? (
                  <div className="rps-order">
                    <button type="button" className="btn" onClick={() => act({ type: 'CHOOSE_TURN_ORDER', player: YOU, first: YOU })}>
                      
                      {tr('rps.goFirst')} <small>{tr('rps.firstDetail')}</small>
                    </button>
                    <button type="button" className="btn ghost" onClick={() => act({ type: 'CHOOSE_TURN_ORDER', player: YOU, first: AI })}>
                      
                      {tr('rps.goSecond')} <small>{tr('rps.secondDetail')}</small>
                    </button>
                  </div>
                ) : (
                  <p className="rps-wait">{oppLabel(oppName)}  {tr('rps.choosing')}</p>
                )}
              </div>
            </div>
          );
        })()}

        {fxOn && fxList && (
          <div className="scrim" onClick={() => setFxSel(null)}>
            <div className="sheet" onClick={(e) => e.stopPropagation()}>
              <h3>{tr('choice.activate')}</h3>
              <div className="actions">
                {fxActs.map((a, i) => <button type="button" key={i} className="btn" onClick={() => act(a)}>{fxTargets(a).length ? fxTargets(a).map((t) => nameOfUid(s, t)).join(', ') : tr('choice.noTarget')}</button>)}
              </div>
              <button type="button" className="btn ghost" data-tut="cancel" onClick={() => setFxSel(null)}>{tr('common.cancel')}</button>
            </div>
          </div>
        )}

        {!isReplay && s.pendingChoice?.player === YOU && (
          <div className="scrim">
            <div className="sheet">
              {s.pendingChoice.effect === 'scryTop' && s.pendingChoice.options[0] ? (() => {
                const topId = s.pendingChoice.options[0].cardId;
                const topCard = getCardForRuleset(topId, s.ruleset) ?? requireCard(topId);
                return (
                  <>
                    <h3>{getCardDisplayName(requireCard(s.pendingChoice.source))}{tr('choice.topOfDeck')}</h3>
                    <div className="scry-preview">
                      <ArtImg src={artOf(rulesetArtId(topId, s.ruleset)) ?? artOf(topId)} alt={getCardDisplayName(topCard)} />
                      <b>{getCardDisplayName(topCard)}</b>
                    </div>
                    <div className="actions">
                      <button type="button" className="btn" onClick={() => act({ type: 'RESOLVE_CHOICE', player: YOU, key: 'top' })}>{tr('choice.placeTop')}</button>
                      <button type="button" className="btn ghost" onClick={() => act({ type: 'RESOLVE_CHOICE', player: YOU, key: 'bottom' })}>{tr('choice.placeBottom')}</button>
                    </div>
                  </>
                );
              })() : (
                <>
                  <h3>{getCardDisplayName(requireCard(s.pendingChoice.source))}{tr('choice.choose')}</h3>
                  {(() => {
                    const opts = s.pendingChoice.options;
                    const onBoard = (o: typeof opts[number]) => o.zone === 'character' || o.zone === 'leader';
                    const mine = opts.filter((o) => onBoard(o) && o.owner === YOU);
                    const theirs = opts.filter((o) => onBoard(o) && o.owner !== YOU);
                    const grid = (list: typeof opts) => (
                      <div className="choices">
                        {list.map((o) => (
                          <button type="button" key={o.key} className="choice" onClick={() => act({ type: 'RESOLVE_CHOICE', player: YOU, key: o.key })}>
                            <ArtImg src={artOf(rulesetArtId(o.cardId, s.ruleset)) ?? artOf(o.cardId)} alt="" /><span>{getCardDisplayName(requireCard(o.cardId))}<small>{o.owner === YOU ? tr('duel.your') : oppLabel(oppName)} {zoneName(o.zone)}</small></span>
                          </button>
                        ))}
                      </div>
                    );
                    if (!mine.length || !theirs.length || !opts.every(onBoard)) return grid(opts);
                    return (
                      <>
                        <section className="choice-side theirs"><h4>{oppLabel(tr('choice.oppBoard', { name: oppName }))}</h4>{grid(theirs)}</section>
                        <section className="choice-side mine"><h4>{tr('choice.yourBoard')}</h4>{grid(mine)}</section>
                      </>
                    );
                  })()}
                  {s.pendingChoice.cancellable && <button type="button" className="btn ghost" onClick={() => act({ type: 'RESOLVE_CHOICE', player: YOU, key: null })}>{tr('common.skip')}</button>}
                </>
              )}
            </div>
          </div>
        )}

        {!isReplay && s.winner && !resultHeld && (() => {
          const winEv = s.events.find((e) => e.type === 'win');
          const reason = winEv?.detail === 'resign' || winEv?.detail === 'forfeit' ? (s.winner === YOU ? tr('result.oppForfeited', { name: oppName }) : tr('result.youForfeited'))
            : winEv?.detail === 'disconnect' ? tr('result.oppDisconnected', { name: oppName })
            : winEv?.detail === 'timeout' ? (s.winner === YOU ? tr('result.oppTimeout', { name: oppName }) : tr('result.youTimeout'))
            : s.winReason === 'deck_out' ? tr('result.deckOut') : s.winReason === 'self_damage' ? tr('result.selfDamage') : tr('result.lifeZero');
          return (
            <div className="scrim">
              <div className={'sheet result ' + (s.winner === YOU ? 'win' : 'lose')} role="dialog" data-leader-color={getCard(s.players[s.winner!].leaderId)?.color ?? undefined} style={getCard(s.players[s.winner!].leaderId)?.color ? ({ '--rs': 'var(--' + getCard(s.players[s.winner!].leaderId)!.color + ', #e86a0c)' } as CSSProperties) : undefined} aria-label={s.winner === YOU ? tr('result.victory') : tr('result.defeat')}>
                <div className="rs-hero">
                  <span className="rs-aura" aria-hidden="true" />
                  {s.winner === YOU && <span className="rs-embers" aria-hidden="true"><i /><i /><i /><i /><i /><i /></span>}
                  <Card id={s.players[YOU].leaderId} {...skinProps(s.players[YOU].leaderId, YOU)} className="rs-leader" />
                </div>
                <div className="rs-banner"><h2>{s.winner === YOU ? tr('result.victory') : tr('result.defeat')}</h2></div>
                <div className="rs-meta"><span className="rs-reason">{oppLabel(reason)}</span><span className="rs-vs">{oppLabel(tr('result.vs', { name: oppName }))}</span></div>
                <div className="rs-stats">
                  <div><small>{tr('result.turns')}</small><b>{s.turn}</b></div>
                  <div><small>{tr('result.finalLife')}</small><b>{s.players[YOU].life} – {s.players[AI].life}</b></div>
                  <div><small>{tr('result.enemyKos')}</small><b>{s.events.filter((e) => e.type === 'ko' && e.player === AI).length}</b></div>
                </div>
                <div className="rs-actions">
                {isPvp ? <>
                  {!pvp.stateMsg!.opponentConnected ? <p className="rm-note" role="status">{tr('result.oppLeft')}</p>
                    : !pvp.stateMsg!.yourRematchVote && pvp.stateMsg!.rematchVotes > 0 ? <p className="rm-note" role="status">{oppLabel(tr('result.wantsRematch', { name: oppName }))}</p> : null}
                  <button type="button" className={'btn' + (pvp.stateMsg!.opponentConnected && !pvp.stateMsg!.yourRematchVote && pvp.stateMsg!.rematchVotes > 0 ? ' rm-accept' : '')}
                    disabled={!pvp.stateMsg!.opponentConnected || !!pvp.stateMsg!.yourRematchVote} onClick={() => pvpRef.current?.sendRematch()}>
                    {!pvp.stateMsg!.opponentConnected ? tr('result.rematch')
                      : pvp.stateMsg!.yourRematchVote ? tr('result.waitingOpp')
                      : pvp.stateMsg!.rematchVotes > 0 ? tr('result.acceptRematch') : tr('result.rematch')}
                  </button>
                  <button type="button" className="btn ghost" onClick={leavePvp}>{tr('result.leaveRoom')}</button>
                </> : <>
                  <button type="button" className="btn" onClick={() => start({ ...setup, tutorial: tutOn, seed: tutOn ? TUTORIAL_SEED : randomSeed() })}>{tr('result.rematch')}</button>
                  <div className="rs-sub">
                    <button type="button" className="btn ghost" onClick={() => { setPauseSetup(true); setPaused(true); }}>{tr('result.changeDecks')}</button>
                    <button type="button" className="btn ghost" onClick={() => setScreen('home')}>{tr('common.home')}</button>
                  </div>
                </>}
                </div>
              </div>
            </div>
          );
        })()}

        {paused && (
          <div className="scrim" onClick={() => { setPaused(false); setPauseSetup(false); }}>
            <PauseMenu
              setup={setup}
              cosmetics={cosmeticsAll}
              isPvp={isPvp}
              hasWinner={Boolean(s.winner)}
              onLeavePvp={leavePvp}
              canForfeit={!s.winner && (isPvp || !tutOn)}
              onForfeit={forfeit}
              onStart={start}
              onClose={() => { setPaused(false); setPauseSetup(false); }}
              startInSetup={pauseSetup}
              sound={sound}
              onSound={() => { sfx.setSfx(!sound); setSound(!sound); }}
              bgm={bgm}
              onBgm={() => { sfx.setBgmEnabled(!bgm); setBgm(!bgm); }}
              autoPass={autoPass}
              onAuto={() => { sfx.saveAutoPass(!autoPass); setAutoPass(!autoPass); }}
              onJournal={() => { setPaused(false); setPauseSetup(false); setJournal(true); }}
              onSettings={() => setDuelSettings(true)}
              onHome={() => { setPop(null); setPaused(false); setPauseSetup(false); setDuelSettings(false); setScreen('home'); }}
            />
          </div>
        )}
        {duelSettings && (
          <SettingsSheet
            authUser={authUser}
            onAuthUser={setAuthUser}
            hasNews={Boolean(siteData.news || (siteData.newsPosts && siteData.newsPosts.length > 0))}
            donationUrl={siteData.donationUrl || siteData.config.donation_url || ''}
            reduced={reduced}
            onReduced={setReduced}
            onOpenAuth={() => setDuelAuth(true)}
            onOpenAdmin={() => setLockAdmin(true)}
            onOpenNews={() => setDuelSettings(false)}
            onOpenPwa={() => setDuelSettings(false)}
            onOpenBug={() => setDuelSettings(false)}
            onOpenSupport={() => setDuelSettings(false)}
            onClose={() => {
              setDuelSettings(false);
              setSound(sfx.sfxOn());
              setBgm(sfx.isBgmEnabled());
              setAutoPass(sfx.loadAutoPass());
            }}
          />
        )}
        {duelAuth && <AuthSheet user={authUser} onAuth={(u) => { setAuthUser(u); if (u) setDuelAuth(false); }} onClose={() => setDuelAuth(false)} />}

        {isReplay && (replayState.divergedAt !== null || replayState.versionMismatch) && (
          <div className="replay-banner" role="status">
            {replayState.divergedAt !== null
              ? `This replay was recorded on an older version — stopped at move ${replayState.divergedAt}.`
              : `Recorded on engine ${replayState.replay.engineVersion}.`}
          </div>
        )}
        {isReplay && (() => {
          const maxStep = Math.max(0, replayState.states.length - 1);
          const atEnd = replayState.stepIndex >= maxStep;
          const winId = s.winner ?? (atEnd ? replayState.replay.winner : null);
          const winName = winId ? replayState.replay.names[winId] : null;
          const nextSpeed = (): 1 | 2 | 4 => (replayState.speed === 1 ? 2 : replayState.speed === 2 ? 4 : 1);
          return (
            <div className="replay-bar" role="region" aria-label="Replay controls">
              <div className="replay-top">
                <span className="replay-meta">
                  <b>T{s.turn}</b> · {replayState.stepIndex}/{maxStep}
                  {winName && atEnd ? <span className="replay-win-tag">Winner: {winName}{replayState.replay.endReason && replayState.replay.endReason !== 'life' && replayState.replay.endReason !== 'win' ? ` (${replayState.replay.endReason})` : ''}</span> : <span className="replay-names">{youName} vs {oppName}</span>}
                </span>
                <input
                  type="range"
                  className="replay-scrub"
                  aria-label="Replay progress"
                  min={0}
                  max={maxStep}
                  value={replayState.stepIndex}
                  onChange={(e) => replayJump(Number(e.target.value))}
                />
              </div>
              <div className="replay-btns">
                <button type="button" className="rp-btn" aria-label="Step back" disabled={replayState.stepIndex <= 0} onClick={() => replayJump(replayState.stepIndex - 1)}>◀</button>
                <button type="button" className="rp-btn play" aria-label={replayState.playing ? 'Pause' : 'Play'} onClick={() => {
                  setReplayState((cur) => {
                    if (!cur) return cur;
                    if (!cur.playing && cur.stepIndex >= cur.states.length - 1) {
                      lastEventSeqRef.current = cur.states[0].eventSeq;
                      return { ...cur, stepIndex: 0, playing: true, suppressFx: cur.speed > 1 };
                    }
                    return { ...cur, playing: !cur.playing, suppressFx: cur.speed > 1 };
                  });
                }}>{replayState.playing ? '❚❚' : '▶'}</button>
                <button type="button" className="rp-btn" aria-label="Step forward" disabled={atEnd} onClick={() => replayJump(replayState.stepIndex + 1)}>▶|</button>
                <button type="button" className="rp-btn speed" aria-label="Playback speed" onClick={() => setReplayState((cur) => (cur ? { ...cur, speed: nextSpeed() } : cur))}>{replayState.speed}x</button>
                <button type="button" className="rp-btn exit" onClick={exitReplay}>Exit</button>
              </div>
            </div>
          );
        })()}
      </main>
    </div>
  </>);
}

function PauseMenu({ setup, cosmetics, isPvp, hasWinner, onLeavePvp, canForfeit, onForfeit, onStart, onClose, startInSetup, sound, onSound, bgm, onBgm, autoPass, onAuto, onJournal, onSettings, onHome }:
  { setup: Setup; cosmetics: Cosmetics; isPvp: boolean; hasWinner: boolean; onLeavePvp: () => void; canForfeit: boolean; onForfeit: () => void; onStart: (o: Setup) => void; onClose: () => void; startInSetup: boolean;
    sound: boolean; onSound: () => void; bgm: boolean; onBgm: () => void; autoPass: boolean; onAuto: () => void; onJournal: () => void; onSettings: () => void; onHome: () => void }) {
  const [setupOpen, setSetupOpen] = useState(!isPvp && startInSetup);
  const [confirmConcede, setConfirmConcede] = useState(false);
  const [fmt, setFmt] = useState<'standard' | 'classic'>(() => (findDeck(setup.you)?.format === 'classic' ? 'classic' : 'standard'));
  const [rs, setRs] = useState<Ruleset>(setup.ruleset ?? 'gencon26');
  const [fmtOpen, setFmtOpen] = useState(false);
  if (setupOpen && !isPvp) return (
        <>
          <SetupSheet decks={DECKS} setup={setup} cosmetics={cosmetics} format={fmt} ruleset={rs} title={tr('setup.newMatch')} startLabel={tr('setup.startMatch')}
            onChangeFormat={() => setFmtOpen(true)} onClose={onClose} onBack={() => setSetupOpen(false)}
            onStart={(n) => onStart({ ...setup, ...n, tutorial: false, seed: randomSeed() })} />
          {fmtOpen && <PreBattleSheet mode="setup" format={fmt} ruleset={rs} onClose={() => setFmtOpen(false)}
            onContinue={(f, r) => {
              try { localStorage.setItem('naruto_tcg_format_v1', f); localStorage.setItem('naruto_tcg_ruleset_v1', r); } catch { /* private mode */ }
              setFmt(f); setRs(r); setFmtOpen(false);
            }} />}
        </>
  );
  return (
    <div className="pause-menu" role="dialog" aria-modal="true" aria-labelledby="pause-title" onClick={(e) => e.stopPropagation()}>
      <div className="sheet-head">
        <h3 id="pause-title">{isPvp ? tr('pause.matchMenu') : tr('pause.paused')}</h3>
        <button type="button" className="sheet-x" aria-label={tr('common.close')} onClick={onClose}><CloseIcon /></button>
      </div>
        <>
          <button type="button" className="btn pause-resume" onClick={onClose}>{tr('pause.resume')}</button>
          <div className="pause-toggles" role="group" aria-label={tr('pause.toggles')}>
            <button type="button" className={'pause-tile snd' + (sound ? ' on' : '')} aria-label={sound ? tr('pause.mute') : tr('pause.unmute')} aria-pressed={sound} onClick={onSound}>
              {sound ? <VolumeOnIcon /> : <VolumeOffIcon />}
              <span>{tr('pause.sfx')}</span>
              <b>{sound ? 'ON' : 'OFF'}</b>
            </button>
            <button type="button" className={'pause-tile snd' + (bgm ? ' on' : '')} aria-label={bgm ? 'Mute duel music' : 'Unmute duel music'} aria-pressed={bgm} onClick={onBgm}>
              {bgm ? <VolumeOnIcon /> : <VolumeOffIcon />}
              <span>BGM</span>
              <b>{bgm ? 'ON' : 'OFF'}</b>
            </button>
            <button type="button" className={'pause-tile auto' + (autoPass ? ' on' : '')} aria-pressed={autoPass} title={tr('pause.autoTitle')} onClick={onAuto}>
              <BoltIcon />
              <span>{tr('pause.auto')}</span>
              <b>{autoPass ? 'ON' : 'OFF'}</b>
            </button>
          </div>
          <div className="pause-rows">
            <button type="button" className="pause-row" onClick={onJournal}><ScrollIcon /><span>{tr('duel.journal')}</span><ChevronRightIcon /></button>
            <button type="button" className="pause-row" onClick={onSettings}><SettingsIcon /><span>{tr('common.settings')}</span><ChevronRightIcon /></button>
            {!isPvp && <button type="button" className="pause-row" onClick={() => setSetupOpen(true)}><BoltIcon /><span>{tr('setup.newMatch')}</span><ChevronRightIcon /></button>}
          </div>
          <i className="pause-div" aria-hidden="true" />
          {confirmConcede && canForfeit ? (
            <div className="pause-confirm">
              <p>{isPvp ? tr('pause.forfeitPvp') : tr('pause.forfeitSolo')}</p>
              <div className="pause-confirm-acts">
                <button type="button" className="btn ghost" onClick={() => setConfirmConcede(false)}>{tr('common.cancel')}</button>
                <button type="button" className="btn danger" onClick={onForfeit}>{tr('pause.confirmForfeit')}</button>
              </div>
            </div>
          ) : (<>
            {canForfeit && <button type="button" className="pause-row pause-home" onClick={() => setConfirmConcede(true)}><LogOutIcon /><span>{tr('pause.forfeit')}</span><ChevronRightIcon /></button>}
            {isPvp ? (
              hasWinner && <button type="button" className="pause-row pause-home" onClick={onLeavePvp}><HomeIcon /><span>{tr('result.leaveRoom')}</span><ChevronRightIcon /></button>
            ) : (
              <button type="button" className="pause-row pause-home" onClick={onHome}><HomeIcon /><span>{tr('pause.returnHome')}</span><ChevronRightIcon /></button>
            )}
          </>)}
        </>
    </div>
  );
}
