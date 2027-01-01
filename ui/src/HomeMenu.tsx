import {
  t as tr,
  useI18n,
  getCardSkillText,
  getCardSupportText,
  getCardSkillLabel,
  getCardSupportTiming,
  getCardTrait,
  matchesCardQuery,
  type MessageKey,
} from './i18n';
import { LanguageSelect } from './i18n/LanguageSelect';
import { tutorialDone, markTutorialDone } from './TutorialOverlay';
import { ArtImg, getProtectedArt } from './components/ProtectedArtCanvas';
import { Suspense, useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { CARDS, getCardForRuleset, requireCard, JUMP_FESTA_27_SCAN_SET, JUMP_FESTA_27_CHANGED_SET, type CardData, type Ruleset } from '../../data/cards';
import { type AiDifficulty } from '../../engine';
import { loadSfx, setSfx, sfxVolume, setSfxVolume, previewSfxVolume, isBgmEnabled, setBgmEnabled, getBgmVolume, setBgmVolume, loadAutoPass, saveAutoPass, loadCallouts, saveCallouts, loadAiDiff, saveAiDiff, fastDuel, saveFastDuel, loadFx, setFx, resetGameSettings } from './lib/sfx';
import { type StarterDeck } from '../../data/starter-decks';
import { allDecks, validateDeck, deckCount, type CustomDeck } from './lib/decks';
import { chaseTier, chaseFoil } from './RarityDemo';
import { NarutoHoloCard } from './components/NarutoHoloCard';
import { FlipCardArt } from './components/FlipCardArt';
import { SheetHead, EmblemIcon, SettingsIcon, SwordsIcon, PvpClashIcon, LayersIcon, GridIcon, ScrollIcon, PencilIcon, ChevronLeftIcon, ChevronRightIcon, RefreshIcon, XLogoIcon, GitHubIcon, CloseIcon, GlobeIcon, CopyIcon, CheckIcon, UserIcon, ShieldIcon, AlertIcon, BugIcon, NewsIcon, HeartIcon, KofiIcon, ShareIcon, PhoneAppIcon, SearchIcon } from './components/Icons';
import { DeckBuilder } from './components/DeckBuilder';
import { AuthSheet } from './components/AuthSheet';
import { LeaderboardModal } from './components/LeaderboardModal';
import { CookieConsentModal } from './components/CookieConsentModal';
import { getCookieConsent } from './lib/cookieConsent';
import { EventRewardModal, eventLaunchKey, eventUnlockKey } from './components/EventRewardModal';
import { conditionSummary, evaluateEventProgress, getLiveEvents, getLockedEventRewards, loadLiveEvents, rewardKey, subscribeEvents, type GameEvent, type LockedReward } from './lib/events';
import { WinRewardModal, winRewardLaunchKey, winRewardSeenKey, type WinRewardId } from './components/WinRewardModal';
import { apiFetch, deleteAccount, fetchCurrentUser, canUseAltLeaders, canUseGoldLeaders, canUseCustomNaruto, canUseCustomSasuke, copyText, inviteLink, type AuthUser } from './lib/auth';
import { checkAccessRule, getSiteData, getCardDisplayName, getCardOverride, refreshSiteData, resolveCardOverride, subscribeSiteData, type AccessRule, type NewsAnnouncement, type NewsPost, type PublicSiteData } from './lib/siteConfig';
import { isPvpConfigured, loadPlayerName, savePlayerName, inviteUrl, createPrivateRoom, fetchLobby, type OpenQueue, type PvpSession } from './lib/pvp';
import { artOf, rulesetArtId, skinColor, summonArt, sleeveArt, sleeveName, deckCoverArt, deckCosmetics, setDeckCosmetics, getAllSleeves, getCustomAssets, getCustomCovers, assetDisplayName, isSummonCover, SUMMON_ALTS, CARD_SKIN_OPTIONS, getAltArt, getAltArts, PLAYMATS, useCustomCards, UNRELEASED_CARDS, WIN_REWARD_LEADER_SKINS, resolveUnreleasedCard, ALT_LEADER_SKINS, LEADER_ALT_BASE, isGoldHoloId, isDevOnlySkin, CUSTOM_ALT_LEADER_SKINS, type Cosmetics } from './lib/art';
import { lazyWithRetry, AdminChunkBoundary, AdminLoadFallback } from './lib/lazyWithRetry';
const AdminPortal = lazyWithRetry(() => import('./components/AdminPortal').then((m) => ({ default: m.AdminPortal })));

export type TurnOrderPref = 'rps' | 'first' | 'second';
export interface DuelSetup { you: string; ai: string; aiDifficulty?: AiDifficulty; turnOrder?: TurnOrderPref; ruleset?: Ruleset; tutorial?: boolean }
const RULESET_KEY = 'naruto_tcg_ruleset_v1';
const loadRuleset = (): Ruleset => { try { return localStorage.getItem(RULESET_KEY) === 'jumpfesta27' ? 'jumpfesta27' : 'gencon26'; } catch { return 'gencon26'; } };
const saveRuleset = (r: Ruleset) => { try { localStorage.setItem(RULESET_KEY, r); } catch { /* ignore */ } };
type View = 'main' | 'decks' | 'gallery';
type DeckFormat = StarterDeck['format'];
const FORMAT_KEY = 'naruto_tcg_format_v1';
const loadFormat = (): DeckFormat => { try { return localStorage.getItem(FORMAT_KEY) === 'classic' ? 'classic' : 'standard'; } catch { return 'standard'; } };
const saveFormat = (f: DeckFormat) => { try { localStorage.setItem(FORMAT_KEY, f); } catch { /* ignore */ } };
const fmtName = (f: DeckFormat) => (f === 'standard' ? tr('format.vanilla') : tr('format.classic'));
const rsName = (r: Ruleset) => (r === 'jumpfesta27' ? "Jump Festa '27" : "GenCon '26");
/** 30-card decks play only Classic, 50-card decks play only Vanilla. */
const inFormat = (d: StarterDeck, f: DeckFormat) => d.format === f && deckCount(d) === (f === 'classic' ? 30 : 50);
const noDeckMsg = (f: DeckFormat) => tr(f === 'classic' ? 'format.noDecksClassic' : 'format.noDecksVanilla');
const isFoil = (c: CardData) => c.type === 'ex_character' || ['L', 'SR', 'R'].includes(c.rarity ?? '');
const fmt = (f: string) => (f === 'standard' ? tr('format.vanilla50') : tr('format.classic30'));
const Icon = ({ n, className }: { n: 'emblem' | 'gear' | 'duel'; className?: string }) => {
  const C = { emblem: EmblemIcon, gear: SettingsIcon, duel: SwordsIcon }[n];
  return <C className={className ?? 'hm-ico'} />;
};
const TileIcon = ({ v }: { v: 'decks' | 'gallery' }) => {
  const C = { decks: LayersIcon, gallery: GridIcon, rules: ScrollIcon }[v];
  return <C />;
};

export function HomeMenu({ customDecks, onCustomDecks, setup, canResume, resumeLeaderColor, cosmetics, onCosmetics, onStart, onResume, onSelectDeck, pvp, initialRoomCode, onPvpQuickMatch, onPvpJoinRoom, onPvpCancel, authUser, onAuthUser, siteData, onWatchReplay }:
  { customDecks: CustomDeck[]; onCustomDecks: (d: CustomDeck[]) => void; setup: DuelSetup; onSelectDeck: (you: string) => void; canResume: boolean; resumeLeaderColor?: string | null; cosmetics: Cosmetics; onCosmetics: (c: Cosmetics) => void; onStart: (o: DuelSetup) => void; onResume: () => void;
    pvp: PvpSession; initialRoomCode?: string | null; onPvpQuickMatch: (name: string, ruleset: Ruleset, targetQueueId?: string) => void; onPvpJoinRoom: (code: string, name: string, ruleset: Ruleset) => void; onPvpCancel: () => void;
    authUser: AuthUser | null; onAuthUser: (u: AuthUser | null) => void; siteData: PublicSiteData; onWatchReplay?: (replayId: string) => void }) {
  useI18n();
  const [view, setView] = useState<View>('main');
  const [modal, setModal] = useState<'setup' | 'prebattle' | 'settings' | 'rules' | 'swap' | 'pvp' | 'auth' | 'news' | 'pwa' | 'bug' | 'support' | 'welcome' | 'refPromo' | 'inviteRemind' | 'tutorial' | 'leaderboard' | null>(initialRoomCode ? (authUser ? 'prebattle' : 'auth') : null);
  const [battleMode, setBattleMode] = useState<'setup' | 'pvp'>('pvp');
  const [battleFormat, setBattleFormat] = useState<DeckFormat>(loadFormat);
  const [battleRuleset, setBattleRuleset] = useState<Ruleset>(loadRuleset);
  const [preFromBattle, setPreFromBattle] = useState(false);
  const [authPrompt, setAuthPrompt] = useState<string | null>(initialRoomCode && !authUser ? tr('home.roomSignInPrompt', { code: initialRoomCode }) : null);
  const [pendingPvp, setPendingPvp] = useState<boolean>(Boolean(initialRoomCode && !authUser));
  const [showAdmin, setShowAdmin] = useState(false);
  const [installEvt, setInstallEvt] = useState<{ prompt: () => Promise<void> } | null>(null);
  const [seenNewsId, setSeenNewsId] = useState<string | null>(() => { try { return localStorage.getItem('ntcgo_seen_news_id'); } catch { return null; } });
  const [welcomeDismissedFor, setWelcomeDismissedFor] = useState<string | null>(null);
  const [refPromoDismissedFor, setRefPromoDismissedFor] = useState<string | null>(null);
  const needsRefPromo = Boolean(authUser && refPromoDismissedFor !== authUser.id && (() => { try { return !localStorage.getItem('ntcgo_ref_promo_seen_v1:' + authUser.id); } catch { return false; } })());
  const needsWelcome = Boolean(authUser && welcomeDismissedFor !== authUser.id && (() => { try { return !localStorage.getItem('ntcgo_welcome_seen_v1:' + authUser.id); } catch { return false; } })());

  const donationUrl = siteData.donationUrl || siteData.config.donation_url || '';
  const latestNewsId = siteData.newsPosts?.[0]?.id || siteData.news?.id || null;
  const hasUnreadNews = Boolean(latestNewsId && seenNewsId !== latestNewsId);

  // Capture Android/Chrome beforeinstallprompt for the Add to Home Screen modal
  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallEvt(e as unknown as { prompt: () => Promise<void> });
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);

  // Cookie consent: first visit on Home asks once; while undecided it owns the visit's single auto-popup slot.
  const [cookieOpen, setCookieOpen] = useState<'required' | 'prefs' | null>(null);
  const cookiePendingRef = useRef(getCookieConsent() === null);

  // Cap non-critical auto-popups to at most 1 per visit/session so modals never chain back-to-back.
  const autoPopupShownRef = useRef<boolean>((() => { try { return Boolean(sessionStorage.getItem('ntcgo_auto_popup_shown')); } catch { return false; } })());
  const claimAutoPopup = (): boolean => {
    if (autoPopupShownRef.current) return false;
    autoPopupShownRef.current = true;
    try { sessionStorage.setItem('ntcgo_auto_popup_shown', '1'); } catch { /* ignore */ }
    return true;
  };

  // Auto-pop at most one intro/news/PWA modal per session in priority order.
  useEffect(() => {
    if (view !== 'main' || modal !== null || showAdmin || cookieOpen) return;
    if (cookiePendingRef.current) {
      claimAutoPopup();
      cookiePendingRef.current = false;
      setCookieOpen('required');
      return;
    }
    if (autoPopupShownRef.current) return;
    if (!tutorialDone()) { if (claimAutoPopup()) setModal('tutorial'); return; }
    if (needsWelcome) {
      if (claimAutoPopup()) setModal('welcome');
      return;
    }
    if (needsRefPromo) {
      if (claimAutoPopup()) setModal('refPromo');
      return;
    }
    if (hasUnreadNews) {
      if (claimAutoPopup()) setModal('news');
      return;
    }
    const isStandalone = window.matchMedia?.('(display-mode: standalone)').matches || Boolean((navigator as unknown as { standalone?: boolean }).standalone);
    let dismissed = false;
    let snoozed = false;
    try {
      dismissed = Boolean(localStorage.getItem('ntcgo_pwa_prompt_dismissed'));
      snoozed = Boolean(sessionStorage.getItem('ntcgo_pwa_prompt_snoozed'));
    } catch { /* private mode */ }
    if (!isStandalone && !dismissed && !snoozed) {
      const t = window.setTimeout(() => {
        if (claimAutoPopup()) setModal((cur) => (cur === null ? 'pwa' : cur));
      }, 450);
      return () => window.clearTimeout(t);
    }
  }, [view, modal, showAdmin, needsWelcome, needsRefPromo, hasUnreadNews, cookieOpen]);

  const markWelcomeSeen = () => {
    if (authUser) {
      try { localStorage.setItem('ntcgo_welcome_seen_v1:' + authUser.id, '1'); } catch { /* ignore */ }
      setWelcomeDismissedFor(authUser.id);
    }
  };
  // Online Win Reward reveal: show once per earned Custom Leader (5+ Red / Blue Online PvP wins), after the intro pop-ups.
  const [winReward, setWinReward] = useState<WinRewardId | null>(null);
  const [winRewardLaunch, setWinRewardLaunch] = useState(false);
  // 'launch' = announce once when Win Rewards go live; otherwise the earned card to celebrate (once each).
  const unseenReward = ((): { id: WinRewardId; launch: boolean } | null => {
    if (!authUser || authUser.role === 'admin' || siteData.config.win_rewards_live !== true) return null;
    const seen = (k: string) => { try { return Boolean(localStorage.getItem(k)); } catch { return true; } };
    const earned: [WinRewardId, number][] = [['ST01-001-CUSTOM', authUser.redWins ?? 0], ['ST02-001-CUSTOM', authUser.blueWins ?? 0]];
    if (!seen(winRewardLaunchKey(authUser.id))) return { id: earned.find(([, w]) => w >= 5)?.[0] ?? 'ST01-001-CUSTOM', launch: true };
    for (const [id, wins] of earned) if (wins >= 5 && !seen(winRewardSeenKey(id, authUser.id))) return { id, launch: false };
    return null;
  })();
  const unseenKey = unseenReward ? unseenReward.id + unseenReward.launch : '';
  useEffect(() => {
    if (unseenReward && view === 'main' && modal === null && !cookieOpen && !showAdmin && !winReward && tutorialDone() && claimAutoPopup()) { setWinRewardLaunch(unseenReward.launch); setWinReward(unseenReward.id); }
  }, [unseenKey, view, modal, showAdmin, winReward]); // eslint-disable-line react-hooks/exhaustive-deps

  // Admin-created events: auto-show one unseen pop-up (unlock celebration first, then launch announcement), after the intro/win-reward pop-ups.
  const [liveEvents, setLiveEventsState] = useState<GameEvent[]>(getLiveEvents);
  useEffect(() => { const off = subscribeEvents(() => setLiveEventsState(getLiveEvents())); void loadLiveEvents(); return off; }, []);
  const [newsWin, setNewsWin] = useState(false);
  const [newsEvent, setNewsEvent] = useState<GameEvent | null>(null);
  const [newsInvite, setNewsInvite] = useState(false);
  const [eventPopup, setEventPopup] = useState<{ ev: GameEvent; unlock: boolean } | null>(null);
  const eventUserKey = authUser?.id ?? 'guest';
  const unseenEvent = ((): { ev: GameEvent; unlock: boolean } | null => {
    const seen = (k: string) => { try { return Boolean(localStorage.getItem(k)); } catch { return true; } };
    const pool = liveEvents.filter((ev) => ev.showPopup && evaluateEventProgress(ev, authUser).active);
    const unlock = pool.find((ev) => authUser && evaluateEventProgress(ev, authUser).earned && !seen(eventUnlockKey(ev.id, eventUserKey)));
    if (unlock) return { ev: unlock, unlock: true };
    const launch = pool.find((ev) => !seen(eventLaunchKey(ev.id, eventUserKey)));
    return launch ? { ev: launch, unlock: false } : null;
  })();
  const unseenEventKey = unseenEvent ? unseenEvent.ev.id + unseenEvent.unlock : '';
  useEffect(() => {
    if (unseenEvent && view === 'main' && modal === null && !cookieOpen && !showAdmin && !winReward && !eventPopup && tutorialDone() && claimAutoPopup()) setEventPopup(unseenEvent);
  }, [unseenEventKey, view, modal, showAdmin, winReward]); // eslint-disable-line react-hooks/exhaustive-deps

  // Invite Rewards reminder: gentle, per-user cadence (every 3 days on Home, or 24h+ after a finished duel), never on top of another pop-up.
  const inviteGate = useRef(false);
  inviteGate.current = view === 'main' && modal === null && !cookieOpen && !showAdmin && !winReward && !eventPopup
    && tutorialDone() && !needsWelcome && !needsRefPromo && !hasUnreadNews && !unseenReward && !unseenEvent && pvp.status === 'idle';
  const inviteUserId = authUser?.id ?? '';
  const inviteRefs = authUser?.referralCount ?? 0;
  const inviteAdmin = authUser?.role === 'admin';
  useEffect(() => {
    if (!inviteUserId) return;
    const key = 'ntcgo_invite_remind_v1:' + inviteUserId;
    const adminKey = 'ntcgo_invite_reminder_admin_v1';
    const read = (): { firstSeenAt?: number; lastShownAt?: number; optedOut?: boolean } => { try { return JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch { return {}; } };
    const st = read();
    const now = Date.now();
    if (!st.firstSeenAt) { st.firstSeenAt = now; try { localStorage.setItem(key, JSON.stringify(st)); } catch { /* ignore */ } }
    const H = 3600000;
    const due = () => {
      if (inviteAdmin) { try { if (!localStorage.getItem(adminKey)) return true; } catch { /* ignore */ } }
      if (inviteRefs >= 5 || st.optedOut) return false;
      let afterDuel = false;
      try { afterDuel = Boolean(sessionStorage.getItem('ntcgo_invite_after_duel')); } catch { /* ignore */ }
      if (!st.lastShownAt) return afterDuel || now - (st.firstSeenAt ?? now) >= 24 * H;
      const since = now - st.lastShownAt;
      return since >= 72 * H || (afterDuel && since >= 24 * H);
    };
    if (!due()) return;
    const pwaPending = () => {
      const standalone = window.matchMedia?.('(display-mode: standalone)').matches || Boolean((navigator as unknown as { standalone?: boolean }).standalone);
      try { return !standalone && !localStorage.getItem('ntcgo_pwa_prompt_dismissed') && !sessionStorage.getItem('ntcgo_pwa_prompt_snoozed'); } catch { return false; }
    };
    const t = window.setTimeout(() => {
      if (!inviteGate.current || pwaPending() || !due() || !claimAutoPopup()) return;
      try { sessionStorage.removeItem('ntcgo_invite_after_duel'); } catch { /* ignore */ }
      if (inviteAdmin) { try { localStorage.setItem(adminKey, '1'); } catch { /* ignore */ } }
      setModal('inviteRemind');
    }, 1100);
    return () => window.clearTimeout(t);
  }, [inviteUserId, inviteRefs, inviteAdmin, modal, view]); // eslint-disable-line react-hooks/exhaustive-deps

  // Refresh win counts when returning from an Online PvP match.
  const wasPvp = useRef(false);
  const signedIn = Boolean(authUser);
  useEffect(() => {
    if (pvp.status === 'playing') wasPvp.current = true;
    else if (pvp.status === 'idle' && wasPvp.current) {
      wasPvp.current = false;
      if (signedIn) void fetchCurrentUser().then((u) => { if (u) onAuthUser(u); });
    }
  }, [pvp.status, signedIn]); // eslint-disable-line react-hooks/exhaustive-deps

  const markRefPromoSeen = () => {
    if (authUser) {
      try { localStorage.setItem('ntcgo_ref_promo_seen_v1:' + authUser.id, '1'); } catch { /* ignore */ }
      setRefPromoDismissedFor(authUser.id);
    }
    setModal(null);
  };
  const markNewsSeen = () => {
    if (latestNewsId) {
      try { localStorage.setItem('ntcgo_seen_news_id', latestNewsId); } catch { /* ignore */ }
      setSeenNewsId(latestNewsId);
    }
  };
  const openPvp = () => {
    if (!authUser) {
      setAuthPrompt(tr('home.pvpSignInPrompt'));
      setPendingPvp(true);
      setModal('auth');
      return;
    }
    setBattleMode('pvp'); setPreFromBattle(false);
    setModal('prebattle');
  };
  const [inspect, setInspect] = useState<{ card: CardData; art: string; sleeve?: string } | null>(null);
  const [coverFor, setCoverFor] = useState<string | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (cookieOpen) { if (cookieOpen === 'prefs') setCookieOpen(null); return; }
      if (inspect) { setInspect(null); return; }
      if (coverFor) { setCoverFor(null); return; }
      if (newsWin) { setNewsWin(false); return; }
      if (newsEvent) { setNewsEvent(null); return; }
      if (newsInvite) { setNewsInvite(false); return; }
      if (winReward) { setWinReward(null); return; }
      if (eventPopup) { setEventPopup(null); return; }
      if (!modal) return;
      if (modal === 'pwa') { try { sessionStorage.setItem('ntcgo_pwa_prompt_snoozed', '1'); } catch { /* ignore */ } }
      else if (modal === 'news') markNewsSeen();
      else if (modal === 'welcome') markWelcomeSeen();
      else if (modal === 'refPromo') markRefPromoSeen();
      else if (modal === 'tutorial') markTutorialDone();
      else if (modal === 'pvp' && pvp.status !== 'idle') onPvpCancel();
      setModal(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modal, inspect, coverFor, newsWin, newsEvent, newsInvite, winReward, eventPopup, pvp.status, cookieOpen]);
  inviteGate.current = inviteGate.current && !coverFor && !inspect;
  const DECKS = allDecks(customDecks);
  const PLAYABLE = allDecks(customDecks.filter((d) => validateDeck(d).ok));
  const deck = DECKS.find((d) => d.key === setup.you) ?? DECKS[0];
  const leader = requireCard(deck.leaderId);

  return (
    <div className="app"><main className={'frame home' + (view === 'main' ? ' lobby' : '') + (view === 'decks' ? ' db-stage' : '') + (view === 'gallery' ? ' gal-stage' : '') + ' lc-' + (leader.color ?? 'red')}>
      {view === 'main' ? <>
        <svg className="hm-seal" viewBox="0 0 200 200" fill="none" stroke="currentColor" strokeWidth="1" aria-hidden="true">
          <circle cx="100" cy="100" r="96" /><circle cx="100" cy="100" r="86" strokeDasharray="3 5" /><circle cx="100" cy="100" r="62" />
          <circle cx="100" cy="100" r="30" /><path d="M100 4v192M4 100h192M32 32l136 136M168 32L32 168" opacity=".5" />
          <path d="M100 14l74 43v86l-74 43-74-43V57z" /><path d="M100 38l54 31v62l-54 31-54-31V69z" strokeDasharray="6 4" />
        </svg>
        <header className="hm-head">
          <div className="hm-hud-left">
            <button type="button" className={'hm-acct' + (authUser ? ' on' : '')} onClick={() => { setAuthPrompt(null); setPendingPvp(false); setModal('auth'); }} aria-label={authUser ? tr('home.accountAria', { name: authUser.username }) : tr('common.signIn')}>
              <UserIcon />
              {!authUser && <span>{tr('common.signIn')}</span>}
            </button>
            {authUser?.role === 'admin' && (
              <button type="button" className="hm-admin-ico" aria-label={tr('home.adminPortal')} title={tr('home.adminPortal')} onClick={() => setShowAdmin(true)}><ShieldIcon /></button>
            )}
          </div>
          <img className="hm-logo" src={import.meta.env.BASE_URL + 'assets/ntcgo-logo.png'} alt="NARUTO CARD GAME" />
          <div className="hm-hud-right">
            <button type="button" className="hm-reload" aria-label={tr('home.reloadApp')} title={tr('home.reload')} onClick={() => window.location.reload()}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                <polyline points="21 3 21 9 15 9" />
              </svg>
            </button>
            <button type="button" className="hm-gear" aria-label={tr('common.settings')} onClick={() => setModal('settings')}><Icon n="gear" /></button>
          </div>
        </header>
        {siteData.config.announcement_enabled && siteData.config.announcement_text && (
          <div className={'hm-banner t-' + siteData.config.announcement_type} role="status">
            <AlertIcon />
            <span>{siteData.config.announcement_text}</span>
          </div>
        )}
        <section className="hm-hero">
          <ArtImg className="hm-hero-art cover" src={deckCoverArt(deck.key, leader.id, cosmetics)} alt="" />
        </section>
        <div className="hm-front">
          <div className="hm-plate">
            <small><i className="hm-dot" />{leader.color}  {tr('common.leader')}</small>
            <h2>{getCardDisplayName(leader)}</h2>
            <p>{deck.name} <em>· {fmt(deck.format)}</em></p>
            <div className="hm-hero-acts">
              <button type="button" className="hm-swap" aria-label={tr('home.swapAria')} onClick={() => setModal('swap')}>{tr('home.swap')} <ChevronRightIcon /></button>
              <button type="button" className="hm-swap hm-hero-edit" aria-label={tr('home.customizeAria', { name: deck.name })} onClick={() => setCoverFor(deck.key)}><PencilIcon />{tr('home.customize')}</button>
            </div>
          </div>
        <div className="hm-cta">
          <div className="hm-cta-row">
            <button type="button" className="hm-solo" onClick={() => { setBattleMode('setup'); setPreFromBattle(false); setModal('prebattle'); }}><Icon n="duel" /><span>{tr('home.soloDuel')}</span><ChevronRightIcon className="hm-chev" /></button>
            <button type="button" className="hm-pvp" onClick={openPvp}><PvpClashIcon className="hm-ico" /><span>{tr('home.onlinePvp')}</span><ChevronRightIcon className="hm-chev" /></button>
          </div>
          {canResume && <button type="button" className="hm-resume" data-leader-color={resumeLeaderColor ?? leader.color ?? undefined} onClick={onResume}><ChevronRightIcon />  {tr('home.resume')}</button>}
        </div>
        <nav className="hm-grid" aria-label={tr('home.menu')}>
          <button type="button" className={'hm-tile t-news' + (hasUnreadNews ? ' unread' : '')} onClick={() => setModal('news')}>
            <span className="hm-badge"><NewsIcon /></span>
            <b>{tr('home.news')}</b>
            <span className="hm-news-preview">
              <strong>{siteData.newsPosts?.[0]?.title ?? liveEvents[0]?.title ?? siteData.news?.title ?? tr('home.newsFallbackTitle')}</strong>
              <span>{siteData.newsPosts?.[0]?.body ?? liveEvents[0]?.description ?? siteData.news?.body ?? tr('home.newsFallbackBody')}</span>
            </span>
            <ChevronRightIcon className="hm-chev" />
          </button>
          {([['decks', tr('home.deckBuilder')], ['gallery', tr('home.cardGallery')]] as const).map(([v, t]) => (
            <button type="button" key={v} className={'hm-tile t-' + v} onClick={() => setView(v)}>
              <span className="hm-badge"><TileIcon v={v} /></span>
              <b>{t}</b>
              <ChevronRightIcon className="hm-chev" />
            </button>
          ))}
          <button type="button" className="hm-tile hm-tab" onClick={() => setModal('rules')}>
            <span className="hm-badge"><ScrollIcon /></span><b>{tr('home.rules')}</b>
          </button>
          <button type="button" className="hm-tile hm-tab" onClick={() => setModal('settings')}>
            <span className="hm-badge"><SettingsIcon /></span><b>{tr('common.settings')}</b>
          </button>
          <a className="hm-tile hm-tab" href={siteData.config.x_url || 'https://x.com/NarutoTCGOnline'} target="_blank" rel="noopener noreferrer" aria-label={tr('home.socialsAria')}>
            <span className="hm-badge"><XLogoIcon /></span><b>{tr('home.socials')}</b>
          </a>
          {donationUrl && (
            <a className="hm-tile hm-tab t-donate" href={donationUrl} target="_blank" rel="noopener noreferrer">
              <span className="hm-badge"><KofiIcon /></span><b>{tr('home.donate')}</b>
            </a>
          )}
          <button type="button" className="hm-tile hm-tab" onClick={() => setModal('bug')}>
            <span className="hm-badge"><BugIcon /></span><b>{tr('home.reportBug')}</b>
          </button>
          <a className="hm-tile hm-tab" href={siteData.config.github_url || 'https://github.com/D15ASTER/naruto-tcg-online'} target="_blank" rel="noopener noreferrer" aria-label={tr('home.githubAria')}>
            <span className="hm-badge"><GitHubIcon /></span><b>GitHub</b>
          </a>
        </nav>
        <footer className="hm-foot">
          {siteData.config.site_tagline && <p className="hm-tagline">{siteData.config.site_tagline}</p>}
          <div className="hm-legal-links">
            <a className="hm-privacy" href="/privacy">{tr('home.privacy')}</a>
            <a className="hm-privacy" href="/acceptable-use/">{tr('home.acceptableUse')}</a>
            <button type="button" className="hm-privacy" onClick={() => setCookieOpen('prefs')}>{tr('cookie.short')}</button>
          </div>
          <p className="hm-legal">{tr('home.legal')}</p>
        </footer>
        </div>
      </> : view === 'decks' ? (
        <DeckBuilder decks={DECKS} cosmetics={cosmetics} authUser={authUser} liveEvents={liveEvents} onCosmetics={onCosmetics} onEditCover={setCoverFor}
          onSave={(d) => onCustomDecks(customDecks.some((x) => x.key === d.key) ? customDecks.map((x) => (x.key === d.key ? d : x)) : [...customDecks, d])}
          onDelete={(k) => { onCustomDecks(customDecks.filter((d) => d.key !== k)); if (setup.you === k) onSelectDeck(PLAYABLE[0].key); }}
          onInspect={(card, art, sleeve) => setInspect({ card, art, sleeve })}
          onHome={() => setView('main')} />
      ) : (
        <Gallery authUser={authUser} liveEvents={liveEvents} isAdmin={authUser?.role === 'admin'} cosmetics={cosmetics} onHome={() => setView('main')} />
      )}

      {modal === 'prebattle' && (
        <PreBattleSheet mode={battleMode} format={battleFormat} ruleset={battleRuleset}
          onContinue={(f, r) => { saveFormat(f); saveRuleset(r); setBattleFormat(f); setBattleRuleset(r); setModal(battleMode); }}
          onClose={() => setModal(preFromBattle ? battleMode : null)} />
      )}
      {modal === 'setup' && <SetupSheet decks={PLAYABLE} setup={setup} cosmetics={cosmetics} format={battleFormat} ruleset={battleRuleset} onChangeFormat={() => { setPreFromBattle(true); setModal('prebattle'); }} onStart={onStart} onClose={() => setModal(null)} />}
      {modal === 'pvp' && <PvpSheet deck={deck} decks={PLAYABLE} format={battleFormat} ruleset={battleRuleset} onSelectDeck={onSelectDeck} cosmetics={cosmetics} onChangeFormat={() => { setPreFromBattle(true); setModal('prebattle'); }} pvp={pvp} authUser={authUser} initialCode={initialRoomCode} onOpenLeaderboard={() => setModal('leaderboard')} onQuickMatch={onPvpQuickMatch} onJoinRoom={onPvpJoinRoom} onCancel={onPvpCancel} onClose={() => { if (pvp.status !== 'idle') onPvpCancel(); setModal(null); }} />}
      {modal === 'auth' && (
        <AuthSheet
          user={authUser}
          prompt={authPrompt}
          onAuth={(u) => {
            onAuthUser(u);
            if (u && pendingPvp) {
              setPendingPvp(false);
              setAuthPrompt(null);
              setModal('prebattle');
            } else if (u) {
              setModal(null);
            }
          }}
          onOpenAdmin={authUser?.role === 'admin' ? () => setShowAdmin(true) : undefined}
          onOpenLeaderboard={() => setModal('leaderboard')}
          onClose={() => { setPendingPvp(false); setAuthPrompt(null); setModal(null); }}
        />
      )}
      {showAdmin && authUser?.role === 'admin' && <AdminChunkBoundary onClose={() => setShowAdmin(false)}><Suspense fallback={<AdminLoadFallback />}><AdminPortal currentUser={authUser} onWatchReplay={onWatchReplay} onClose={() => setShowAdmin(false)} /></Suspense></AdminChunkBoundary>}
      {modal === 'swap' && (
        <div className="scrim hm-scrim" onClick={() => setModal(null)}>
          <div className="hm-sheet" role="dialog" aria-label={tr('home.swapAria')} onClick={(e) => e.stopPropagation()}>
            <SheetHead title={tr('home.activeDeck')} onClose={() => setModal(null)} />
            <DeckPicker decks={PLAYABLE} label={tr('home.activeDeckLabel')} value={deck.key} cosmetics={cosmetics} onPick={(you) => { onSelectDeck(you); setModal(null); }} />
            <button type="button" className="btn ghost" onClick={() => setModal(null)}>{tr('common.close')}</button>
          </div>
        </div>
      )}
      {modal === 'settings' && (
        <SettingsSheet
          authUser={authUser}
          onAuthUser={onAuthUser}
          hasNews={Boolean(siteData.news || (siteData.newsPosts && siteData.newsPosts.length > 0))}
          donationUrl={donationUrl}
          onOpenAuth={() => { setAuthPrompt(null); setPendingPvp(false); setModal('auth'); }}
          onOpenAdmin={() => { setModal(null); setShowAdmin(true); }}
          onOpenNews={() => setModal('news')}
          onOpenPwa={() => setModal('pwa')}
          onOpenBug={() => setModal('bug')}
          onOpenSupport={() => setModal('support')}
          onClose={() => setModal(null)}
        />
      )}
      {modal === 'tutorial' && (
        <div className="scrim hm-scrim" onClick={() => { markTutorialDone(); setModal(null); }}>
          <div className="hm-sheet tut-welcome" role="dialog" aria-modal="true" aria-label={tr('welcome.title')} onClick={(e) => e.stopPropagation()}>
            <h3>{tr('welcome.title')}</h3>
            <p>{tr('welcome.tutorialBody')}</p>
            <button type="button" className="btn" onClick={() => { setModal(null); onStart({ ...setup, you: 'teamTen', ai: 'theTaka', aiDifficulty: 'casual', turnOrder: 'first', ruleset: 'gencon26', tutorial: true }); }}>{tr('welcome.startTutorial')}</button>
            <button type="button" className="btn ghost" onClick={() => { markTutorialDone(); setModal(null); }}>{tr('common.skip')}</button>
          </div>
        </div>
      )}
      {modal === 'welcome' && (
        <div className="scrim hm-scrim" onClick={() => { markWelcomeSeen(); setModal(null); }}>
          <div className="hm-sheet" role="dialog" aria-label={tr('welcome.title')} onClick={(e) => e.stopPropagation()}>
            <SheetHead title={tr('welcome.title')} onClose={() => { markWelcomeSeen(); setModal(null); }} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 13.5, lineHeight: 1.55, color: 'var(--surface-textSecondary)' }}>
              <p style={{ margin: 0 }}>{tr('welcome.body1')}</p>
              <p style={{ margin: 0 }}>{tr('welcome.body2a')} <strong style={{ color: 'var(--surface-textPrimary)' }}>{tr('home.reportBug')}</strong>  {tr('welcome.body2b')}</p>
              <p style={{ margin: 0, color: 'var(--surface-textPrimary)' }}>{tr('welcome.body3')}</p>
            </div>
            <button type="button" className="btn primary" style={{ marginTop: 6 }} onClick={() => { markWelcomeSeen(); setModal(null); }}>{tr('welcome.letsPlay')}</button>
          </div>
        </div>
      )}
      {eventPopup && !winReward && (
        <EventRewardModal event={eventPopup.ev} authUser={authUser} reward={eventPopup.unlock} onClose={() => {
          try {
            localStorage.setItem(eventLaunchKey(eventPopup.ev.id, eventUserKey), '1');
            if (eventPopup.unlock || evaluateEventProgress(eventPopup.ev, authUser).earned) localStorage.setItem(eventUnlockKey(eventPopup.ev.id, eventUserKey), '1');
          } catch { /* ignore */ }
          setEventPopup(null);
        }} />
      )}
      {modal === 'inviteRemind' && authUser && (
        <InviteRewardsReminder authUser={authUser} onClose={(optOut) => {
          try {
            const key = 'ntcgo_invite_remind_v1:' + authUser.id;
            const st = JSON.parse(localStorage.getItem(key) || '{}') || {};
            st.lastShownAt = Date.now();
            if (optOut) st.optedOut = true;
            localStorage.setItem(key, JSON.stringify(st));
          } catch { /* ignore */ }
          setModal(null);
        }} />
      )}
      {modal === 'refPromo' && authUser && (
        <ReferralPreviewModal authUser={authUser} firstLogin onClose={markRefPromoSeen} />
      )}
      {winReward && authUser && (
        <WinRewardModal authUser={authUser} cardId={winReward} reward onClose={() => {
          if (winRewardLaunch) { try { localStorage.setItem(winRewardLaunchKey(authUser.id), '1'); } catch { /* ignore */ } }
          for (const [id, wins] of [['ST01-001-CUSTOM', authUser.redWins ?? 0], ['ST02-001-CUSTOM', authUser.blueWins ?? 0]] as [WinRewardId, number][])
            if (wins >= 5 && (winRewardLaunch || id === winReward)) { try { localStorage.setItem(winRewardSeenKey(id, authUser.id), '1'); } catch { /* ignore */ } }
          setWinReward(null);
        }} />
      )}
      {modal === 'news' && (
        <NewsModal news={siteData.news} posts={siteData.newsPosts ?? []} winLive={siteData.config.win_rewards_live === true}
          events={liveEvents.filter((ev) => evaluateEventProgress(ev, authUser).active)}
          onOpenWin={() => setNewsWin(true)} onOpenEvent={setNewsEvent}
          onOpenInvite={() => setNewsInvite(true)} onClose={() => { markNewsSeen(); setNewsWin(false); setNewsEvent(null); setNewsInvite(false); setModal(null); }} />
      )}
      {modal === 'news' && newsWin && <WinRewardModal authUser={authUser} cardId={((authUser?.blueWins ?? 0) > (authUser?.redWins ?? 0)) ? 'ST02-001-CUSTOM' : 'ST01-001-CUSTOM'} onClose={() => setNewsWin(false)} />}
      {modal === 'news' && newsEvent && <EventRewardModal event={newsEvent} authUser={authUser} onClose={() => setNewsEvent(null)} />}
      {modal === 'news' && newsInvite && (
        <InviteRewardsReminder authUser={authUser} manual onSignIn={() => { setNewsInvite(false); setAuthPrompt(tr('home.inviteSignInPrompt')); setModal('auth'); }} onClose={() => setNewsInvite(false)} />
      )}
      {modal === 'pwa' && (
        <PwaInstallModal
          installEvt={installEvt}
          onSnooze={() => { try { sessionStorage.setItem('ntcgo_pwa_prompt_snoozed', '1'); } catch { /* ignore */ } setModal(null); }}
          onDismissForever={() => { try { localStorage.setItem('ntcgo_pwa_prompt_dismissed', '1'); } catch { /* ignore */ } setModal(null); }}
        />
      )}
      {modal === 'rules' && (
        <div className="scrim hm-scrim" onClick={() => setModal(null)}>
          <div className="hm-sheet set-sheet" role="dialog" aria-modal="true" aria-label={tr('home.rules')} onClick={(e) => e.stopPropagation()}>
            <SheetHead title={tr('home.rules')} onClose={() => setModal(null)} />
            <div className="set-body">
              <Rules onTutorial={() => { setModal(null); onStart({ ...setup, you: 'teamTen', ai: 'theTaka', aiDifficulty: 'casual', turnOrder: 'first', ruleset: 'gencon26', tutorial: true }); }} />
            </div>
          </div>
        </div>
      )}
      {modal === 'bug' && (
        <BugReportModal authUser={authUser} screen={view} onClose={() => setModal(null)} />
      )}
      {modal === 'support' && (
        <SupportModal isAdmin={authUser?.role === 'admin'} onOpenAdmin={() => { setModal(null); setShowAdmin(true); }} onClose={() => setModal(null)} />
      )}
      {modal === 'leaderboard' && (
        <LeaderboardModal
          authUser={authUser}
          onSignIn={() => { setAuthPrompt(tr('home.historySignInPrompt')); setModal('auth'); }}
          onWatchReplay={onWatchReplay}
          onClose={() => setModal(null)}
        />
      )}
      {coverFor && <CoverSheet decks={DECKS} deckKey={coverFor} cosmetics={cosmetics} onCosmetics={onCosmetics} authUser={authUser} onClose={() => setCoverFor(null)} />}
      {inspect && <CardInspector card={inspect.card} shown={inspect.art} sleeve={inspect.sleeve} isAdmin={authUser?.role === 'admin'} onClose={() => setInspect(null)} />}
      {cookieOpen && <CookieConsentModal required={cookieOpen === 'required'} onClose={() => setCookieOpen(null)} />}
    </main></div>
  );
}

export function SettingsSheet({ authUser, onAuthUser, hasNews, donationUrl, onOpenAuth, onOpenAdmin, onOpenNews, onOpenPwa, onOpenBug, onOpenSupport, onClose, reduced, onReduced }: { authUser: AuthUser | null; onAuthUser: (u: AuthUser | null) => void; hasNews: boolean; donationUrl: string; onOpenAuth: () => void; onOpenAdmin: () => void; onOpenNews: () => void; onOpenPwa: () => void; onOpenBug: () => void; onOpenSupport: () => void; onClose: () => void; reduced?: boolean; onReduced?: (v: boolean) => void }) {
  useI18n();
  const [, bump] = useState(0);
  const refresh = () => bump((n) => n + 1);
  const [name, setName] = useState(loadPlayerName);
  const [confirmReset, setConfirmReset] = useState(false);
  const [delOpen, setDelOpen] = useState(false);
  const [delPw, setDelPw] = useState('');
  const [delBusy, setDelBusy] = useState(false);
  const [delErr, setDelErr] = useState<string | null>(null);
  const [delDone, setDelDone] = useState(false);
  const [cookiePrefs, setCookiePrefs] = useState(false);
  const handleDeleteAccount = async () => {
    setDelBusy(true); setDelErr(null);
    try {
      await deleteAccount(delPw);
      onAuthUser(null); setDelOpen(false); setDelPw(''); setDelDone(true);
    } catch (e) {
      setDelErr(e instanceof Error ? e.message : tr('settings.deleteFailed'));
    } finally { setDelBusy(false); }
  };
  const sound = loadSfx(), vol = Math.round(sfxVolume() * 100), bgm = isBgmEnabled(), bgmVol = Math.round(getBgmVolume()), autoPass = loadAutoPass(), callouts = loadCallouts(), diff = loadAiDiff(), fast = fastDuel(), fx = loadFx();
  return (
    <div className="scrim hm-scrim" onClick={onClose}>
      <div className="hm-sheet set-sheet" role="dialog" aria-modal="true" aria-label={tr('common.settings')} onClick={(e) => e.stopPropagation()}>
        <SheetHead title={tr('common.settings')} onClose={onClose} />
        <div className="set-body">
          <section className="set-sec"><h4>{tr('settings.language')}</h4><div className="set-group"><LanguageSelect /></div></section>

          <section className="set-sec"><h4>{tr('settings.audio')}</h4><div className="set-group">
            <Switch label={tr('settings.sfx')} on={sound} onChange={(v) => { setSfx(v); refresh(); }} />
            <div className={'set-row set-vol' + (sound ? '' : ' off')}>
              <label htmlFor="set-vol">{tr('settings.sfxVolume')}</label>
              <input id="set-vol" type="range" min={0} max={100} step={5} value={vol} disabled={!sound} style={{ '--p': vol + '%' } as CSSProperties}
                onChange={(e) => { setSfxVolume(Number(e.target.value) / 100); refresh(); previewSfxVolume(); }} />
              <output htmlFor="set-vol">{vol}%</output>
            </div>
            <Switch label="Duel Music" on={bgm} onChange={(v) => { setBgmEnabled(v); refresh(); }} />
            <div className={'set-row set-vol' + (bgm ? '' : ' off')}>
              <label htmlFor="set-bgm-vol">BGM Volume</label>
              <input id="set-bgm-vol" type="range" min={0} max={100} step={5} value={bgmVol} disabled={!bgm} style={{ '--p': bgmVol + '%' } as CSSProperties}
                onChange={(e) => { setBgmVolume(Number(e.target.value)); refresh(); }} />
              <output htmlFor="set-bgm-vol">{bgmVol}%</output>
            </div>
            <p className="set-credit" style={{ margin: '6px 2px 2px', fontSize: 11, opacity: 0.62, lineHeight: 1.35 }}>SFX: Kenney (CC0)</p>
          </div></section>

          <section className="set-sec"><h4>{tr('settings.gameplay')}</h4><div className="set-group">
            <Switch label={tr('settings.autoPass')} hint={tr('settings.autoPassHint')} on={autoPass} onChange={(v) => { saveAutoPass(v); refresh(); }} />
            <Switch label={tr('settings.callouts')} hint={tr('settings.calloutsHint')} on={callouts} onChange={(v) => { saveCallouts(v); refresh(); }} />
            <Segment label={tr('settings.aiDifficulty')} value={diff} options={[['casual', tr('settings.casual')], ['standard', tr('settings.standard')], ['jonin', tr('settings.jonin')], ['sannin', tr('settings.sannin')], ['kage', tr('settings.kage')]]} onChange={(v) => { saveAiDiff(v); refresh(); }} />
            <Segment label={tr('settings.duelSpeed')} value={fast ? 'fast' : 'normal'} options={[['normal', tr('settings.normal')], ['fast', tr('settings.fast')]]} onChange={(v) => { saveFastDuel(v === 'fast'); refresh(); }} />
          </div></section>

          <section className="set-sec"><h4>{tr('settings.visuals')}</h4><div className="set-group">
            <Switch label={tr('settings.foil')} hint={tr('settings.foilHint')} on={fx} onChange={(v) => { setFx(v); refresh(); }} />
            {onReduced && <Switch label={tr('settings.reducedMotion')} hint={tr('settings.reducedMotionHint')} on={Boolean(reduced)} onChange={onReduced} />}
          </div></section>

          <section className="set-sec"><h4>{tr('settings.onlineProfile')}</h4><div className="set-group">
            <div className="set-row">
              <span className="set-label">{authUser ? '@' + authUser.username : tr('settings.guestMode')}<small>{authUser ? tr('settings.record', { elo: authUser.elo, wins: authUser.wins, losses: authUser.losses }) : tr('settings.guestHint')}</small></span>
              <button type="button" className="hm-chip on" onClick={onOpenAuth}>{authUser ? tr('common.account') : tr('common.signIn')}</button>
            </div>
            {authUser?.role === 'admin' && (
              <div className="set-row">
                <span className="set-label">{tr('home.adminPortal')}<small>{tr('settings.adminHint')}</small></span>
                <button type="button" className="hm-chip on" onClick={onOpenAdmin}><ShieldIcon />{tr('settings.open')}</button>
              </div>
            )}
            {authUser && (
              <div className="set-row set-del">
                <span className="set-label">{tr('settings.deleteAccount')}<small>{tr('settings.deleteHint')}</small></span>
                {!delOpen && <button type="button" className="hm-chip set-danger" onClick={() => { setDelOpen(true); setDelDone(false); }}>{tr('settings.delete')}</button>}
                {delOpen && (
                  <div className="set-del-confirm">
                    <p>{tr('settings.deleteWarn')}</p>
                    <input className="pvp-input" type="password" autoComplete="current-password" aria-label={tr('settings.deletePwAria')} placeholder={tr('settings.deletePwPlaceholder')} value={delPw} onChange={(e) => setDelPw(e.target.value)} />
                    {delErr && <p className="pvp-err" role="alert">{delErr}</p>}
                    <div className="set-del-acts">
                      <button type="button" className="hm-chip" disabled={delBusy} onClick={() => { setDelOpen(false); setDelPw(''); setDelErr(null); }}>{tr('common.cancel')}</button>
                      <button type="button" className="hm-chip set-danger solid" disabled={delBusy || !delPw} onClick={() => void handleDeleteAccount()}>{delBusy ? tr('settings.deleting') : tr('settings.deleteConfirm')}</button>
                    </div>
                  </div>
                )}
              </div>
            )}
            {delDone && !authUser && <div className="set-row" role="status"><span className="set-label">{tr('settings.deleted')}<small>{tr('settings.deletedHint')}</small></span></div>}
            {!authUser && (
              <div className="set-row">
                <label htmlFor="set-name">{tr('settings.soloName')}</label>
                <input id="set-name" className="pvp-input set-name" type="text" maxLength={18} value={name} autoComplete="off" spellCheck={false} enterKeyHint="done"
                  onChange={(e) => { setName(e.target.value); savePlayerName(e.target.value); }}
                  onBlur={() => setName(loadPlayerName())} />
              </div>
            )}
          </div></section>

          <section className="set-sec"><h4>{tr('settings.community')}</h4><div className="set-group">
            {hasNews && (
              <div className="set-row">
                <span className="set-label">{tr('settings.latestNews')}<small>{tr('settings.latestNewsHint')}</small></span>
                <button type="button" className="hm-chip" onClick={onOpenNews}><NewsIcon />{tr('settings.read')}</button>
              </div>
            )}
            <div className="set-row">
              <span className="set-label">{tr('home.reportBug')}<small>{tr('settings.bugHint')}</small></span>
              <button type="button" className="hm-chip" onClick={onOpenBug}><BugIcon />{tr('settings.report')}</button>
            </div>
            {donationUrl && (
              <div className="set-row">
                <span className="set-label">{tr('settings.supportProject')}<small>{tr('settings.supportHint')}</small></span>
                <a className="hm-chip on set-support-link" href={donationUrl} target="_blank" rel="noopener noreferrer"><HeartIcon />{tr('home.donate')}</a>
              </div>
            )}
          </div></section>

          <section className="set-sec"><h4>{tr('settings.appData')}</h4><div className="set-group">
            <div className="set-row">
              <span className="set-label">{tr('settings.installApp')}<small>{tr('settings.installHint')}</small></span>
              <button type="button" className="hm-chip" onClick={onOpenPwa}><PhoneAppIcon />{tr('settings.guide')}</button>
            </div>
            <div className="set-row">
              <span className="set-label">{tr('settings.refreshBuild')}<small>{tr('settings.refreshHint')}</small></span>
              <button type="button" className="hm-chip hm-refresh" onClick={refreshBuild}><RefreshIcon />{tr('settings.refreshBuild')}</button>
            </div>
            <div className="set-row">
              <span className="set-label">{tr('settings.reset')}<small>{tr('settings.resetHint')}</small></span>
              <button type="button" className={'hm-chip set-reset' + (confirmReset ? ' confirm' : '')}
                onClick={() => { if (!confirmReset) { setConfirmReset(true); return; } resetGameSettings(); setConfirmReset(false); refresh(); }}>
                {confirmReset ? tr('settings.tapAgain') : tr('settings.reset')}</button>
            </div>
            <a className="set-row set-link" href="/privacy" target="_blank" rel="noopener noreferrer">
              <span className="set-label">{tr('home.privacy')}<small>{tr('settings.privacyHint')}</small></span>
              <ChevronRightIcon />
            </a>
            <a className="set-row set-link" href="/acceptable-use/" target="_blank" rel="noopener noreferrer">
              <span className="set-label">{tr('home.acceptableUse')}<small>{tr('settings.acceptableUseHint')}</small></span>
              <ChevronRightIcon />
            </a>
            <button type="button" className="set-row set-link" onClick={() => setCookiePrefs(true)}>
              <span className="set-label">{tr('cookie.preferences')}<small>{tr('cookie.preferencesHint')}</small></span>
              <ChevronRightIcon />
            </button>
            <div className="set-row"><span className="set-label">{tr('settings.version')}</span><b className="set-ver">v1.0.0 · Online PvP</b></div>
          </div></section>
        </div>
      </div>
      {cookiePrefs && <CookieConsentModal onClose={() => setCookiePrefs(false)} />}
    </div>
  );
}

function Switch({ label, hint, on, onChange }: { label: string; hint?: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="set-row">
      <span className="set-label">{label}{hint && <small>{hint}</small>}</span>
      <button type="button" role="switch" aria-checked={on} aria-label={label} className={'set-switch' + (on ? ' on' : '')} onClick={() => onChange(!on)}><i /></button>
    </div>
  );
}

function Segment<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  const multi = options.length > 3;
  return (
    <div className={'set-row set-seg-row' + (multi ? ' set-seg-multi' : '')}>
      <span className="set-label">{label}</span>
      <div className="set-seg" role="radiogroup" aria-label={label}>
        {options.map(([k, t]) => <button type="button" role="radio" aria-checked={value === k} key={k} className={value === k ? 'on' : ''} onClick={() => onChange(k)}>{t}</button>)}
      </div>
    </div>
  );
}

function DeckPicker({ decks, value, onPick, label, only, cosmetics }: { decks: StarterDeck[]; value: string; onPick: (k: string) => void; label: string; only?: DeckFormat; cosmetics: Cosmetics }) {
  const shown = decks.filter((d) => !only || inFormat(d, only));
  if (only && shown.length === 0) return <p className="fr-empty" role="status">{noDeckMsg(only)}</p>;
  return (
    <div className="decks" role="radiogroup" aria-label={label}>
      {shown.map((d) => (
        <button type="button" role="radio" aria-checked={value === d.key} key={d.key} className={'deck ' + (value === d.key ? 'on' : '')} onClick={() => onPick(d.key)}>
          <ArtImg src={deckCoverArt(d.key, d.leaderId, cosmetics)} alt="" /><span>{d.name}<small>{fmt(d.format)} · {getCardDisplayName(requireCard(d.leaderId))}</small></span>
        </button>
      ))}
    </div>
  );
}

function FormatSummary({ format, ruleset, onClick }: { format: DeckFormat; ruleset: Ruleset; onClick: () => void }) {
  return (
    <button type="button" className="fr-summary" onClick={onClick} aria-label={tr('format.summaryAria', { format: fmtName(format), rulings: rsName(ruleset) })}>
      <span>{fmtName(format)}</span><i>·</i><span>{rsName(ruleset)}</span><em>{tr('common.change')}</em>
    </button>
  );
}

export function PreBattleSheet({ mode, format, ruleset, onContinue, onClose }:
  { mode: 'setup' | 'pvp'; format: DeckFormat; ruleset: Ruleset; onContinue: (f: DeckFormat, r: Ruleset) => void; onClose: () => void }) {
  const [f, setF] = useState<DeckFormat>(format);
  const [r, setR] = useState<Ruleset>(ruleset);
  const opts = <T extends string>(label: string, value: T, list: readonly (readonly [T, string, string])[], pick: (v: T) => void) => (
    <div className="fr-group" role="radiogroup" aria-label={label}>
      <span className="rs-label">{label}</span>
      <div className="fr-opts">
        {list.map(([k, t, d]) => (
          <button type="button" role="radio" aria-checked={value === k} key={k} className={'fr-opt' + (value === k ? ' on' : '')} onClick={() => pick(k)}><b>{t}</b><small>{d}</small></button>
        ))}
      </div>
    </div>
  );
  return (
    <div className="scrim hm-scrim fr-scrim" onClick={onClose}>
      <div className="hm-sheet fr-sheet" role="dialog" aria-modal="true" aria-label={tr('format.andRulings')} onClick={(e) => e.stopPropagation()}>
        <SheetHead title={<span className="solo-head-title">{mode === 'setup' ? <SwordsIcon /> : <PvpClashIcon />}{mode === 'setup' ? tr('home.soloDuel') : tr('home.onlinePvp')}</span>} onClose={onClose} />
        {opts(tr('format.label'), f, [['standard', tr('format.vanilla'), tr('format.vanillaDecks')], ['classic', tr('format.classic'), tr('format.classicDecks')]] as const, setF)}
        {opts(tr('format.rulings'), r, [['gencon26', "GenCon '26", tr('format.originalDemo')], ['jumpfesta27', "Jump Festa '27", tr('format.updated')]] as const, setR)}
        <button type="button" className="btn hm-start fr-continue" onClick={() => onContinue(f, r)}>{tr('setup.continue')}</button>
      </div>
    </div>
  );
}

export function SetupSheet({ decks: STARTER_DECKS, setup, cosmetics, format, ruleset, onChangeFormat, onStart, onClose, title = tr('setup.title'), startLabel = tr('setup.startDuel'), onBack }:
  { decks: StarterDeck[]; setup: DuelSetup; cosmetics: Cosmetics; format: DeckFormat; ruleset: Ruleset; onChangeFormat: () => void; onStart: (o: DuelSetup) => void; onClose: () => void; title?: string; startLabel?: string; onBack?: () => void }) {
  const pool = STARTER_DECKS.filter((d) => inFormat(d, format));
  const [o, setO] = useState(() => ({ ...setup, aiDifficulty: loadAiDiff(), turnOrder: 'rps' as TurnOrderPref }));
  const [sub, setSub] = useState<'you' | 'ai' | null>(null);
  // Keep both picks on decks that match the chosen Format (first match, or none).
  useEffect(() => {
    setO((p) => ({ ...p, you: pool.some((d) => d.key === p.you) ? p.you : (pool[0]?.key ?? ''), ai: pool.some((d) => d.key === p.ai) ? p.ai : (pool[0]?.key ?? '') }));
  }, [format]); // eslint-disable-line react-hooks/exhaustive-deps
  const youDeck = pool.find((d) => d.key === o.you);
  const aiDeck = pool.find((d) => d.key === o.ai);
  const ready = Boolean(youDeck && aiDeck);
  const diff = o.aiDifficulty ?? 'standard';
  const start = () => { if (youDeck && aiDeck) onStart({ ...o, turnOrder: 'rps', ruleset }); };
  return (
    <>
      <div className="scrim hm-scrim" onClick={onClose}>
        <div className="hm-sheet solo-sheet" role="dialog" aria-label={tr('setup.aria')} onClick={(e) => e.stopPropagation()}>
          <SheetHead title={<span className="solo-head-title"><SwordsIcon />{title}</span>} onClose={onClose} />
          <FormatSummary format={format} ruleset={ruleset} onClick={onChangeFormat} />
          <div className="solo-match" aria-label={tr('setup.matchupAria')}>
            <button type="button" className="solo-card" onClick={() => setSub('you')} aria-label={tr('setup.yourDeckAria', { name: youDeck?.name ?? tr('setup.none') })}>
              <small>{tr('setup.yourDeck')}</small>
              {youDeck ? <ArtImg src={deckCoverArt(youDeck.key, youDeck.leaderId, cosmetics)} alt="" /> : <span className="solo-nodeck" aria-hidden="true" />}
              <b>{youDeck?.name ?? tr('setup.noDeck')}</b>
              <span className="solo-pill">{fmtName(format)}</span>
              <em>{tr('setup.tapToChange')}</em>
            </button>
            <span className="solo-vs-badge">{tr('common.vs')}</span>
            <button type="button" className="solo-card" onClick={() => setSub('ai')} aria-label={tr('setup.aiAria', { name: aiDeck?.name ?? tr('setup.none'), format: fmtName(format), diff })}>
              <small>{tr('setup.aiOpponent')}</small>
              {aiDeck ? <ArtImg src={deckCoverArt(aiDeck.key, aiDeck.leaderId, cosmetics)} alt="" /> : <span className="solo-nodeck" aria-hidden="true" />}
              <b>{aiDeck?.name ?? tr('setup.noDeck')}</b>
              <span className="solo-pill">{fmtName(format)}</span>
              <em>{tr('setup.tapToChange')}</em>
            </button>
          </div>
          {pool.length === 0 && <p className="fr-empty" role="status">{noDeckMsg(format)}{tr('format.buildOrChange')}</p>}
          <div className="solo-acts">
            <button type="button" className="btn hm-start" disabled={!ready} onClick={start}><SwordsIcon />{startLabel}</button>
            {onBack && <button type="button" className="btn ghost" onClick={onBack}>{tr('common.back')}</button>}
          </div>
        </div>
      </div>
      {sub && (
        <div className="scrim hm-scrim solo-sub" onClick={() => setSub(null)}>
          <div className="hm-sheet" role="dialog" aria-label={sub === 'you' ? tr('setup.chooseDeck') : tr('setup.opponentDiff')} onClick={(e) => e.stopPropagation()}>
            <SheetHead title={sub === 'you' ? tr('setup.chooseDeck') : tr('setup.opponentDiff')} onClose={() => setSub(null)} />
            {sub === 'ai' && (
              <div className="hm-chips hm-diff-chips" role="radiogroup" aria-label={tr('settings.aiDifficulty')}>
                {(['casual', 'standard', 'jonin', 'sannin', 'kage'] as const).map((d) => (
                  <button type="button" role="radio" aria-checked={diff === d} key={d} className={'hm-chip ' + (diff === d ? 'on' : '')} onClick={() => { saveAiDiff(d); setO({ ...o, aiDifficulty: d }); }}>{tr(`settings.${d}`)}</button>
                ))}
              </div>
            )}
            <div className="hm-scroll solo-pick">
              {sub === 'you'
                ? <DeckPicker decks={pool} only={format} label={tr('setup.yourDeckLabel')} value={o.you} cosmetics={cosmetics} onPick={(you) => { setO({ ...o, you }); setSub(null); }} />
                : <DeckPicker decks={pool} only={format} label={tr('setup.opponentDeckLabel')} value={o.ai} cosmetics={cosmetics} onPick={(ai) => { setO({ ...o, ai }); setSub(null); }} />}
            </div>
            {sub === 'ai' && <button type="button" className="btn hm-start" onClick={() => setSub(null)}>{tr('common.done')}</button>}
          </div>
        </div>
      )}
    </>
  );
}

const SUMMON_COVERS = ['S-001', ...CARDS.filter((c) => c.type === 'summon' && c.id !== 'S-001').map((c) => c.id), ...SUMMON_ALTS];

const TABS = [['cover', 'cosm.tabCover'], ['summon', 'cosm.tabSummon'], ['chakra', 'common.chakra'], ['sleeve', 'cosm.tabSleeves'], ['playmat', 'cosm.tabPlaymat'], ['skins', 'cosm.tabSkins']] as const;
/** Per-deck cosmetics sheet: cover, Summon card art, Chakra card art, sleeves, playmat, rarity skins. Visual only. */
function CoverSheet({ decks, deckKey, cosmetics, onCosmetics, authUser, onClose }: { deckKey: string; decks: StarterDeck[]; cosmetics: Cosmetics; onCosmetics: (c: Cosmetics) => void; authUser: AuthUser | null; onClose: () => void }) {
  const [inviteCopied, setInviteCopied] = useState(false);
  const [refPreview, setRefPreview] = useState<string | null>(null);
  const [winPreview, setWinPreview] = useState<WinRewardId | null>(null);
  const [eventPreview, setEventPreview] = useState<GameEvent | null>(null);
  const [eventLockNote, setEventLockNote] = useState<string | null>(null);
  const [coverEvents, setCoverEvents] = useState<GameEvent[]>(getLiveEvents);
  useEffect(() => { const off = subscribeEvents(() => setCoverEvents(getLiveEvents())); void loadLiveEvents(); return off; }, []);
  const eventLocks = getLockedEventRewards(coverEvents, authUser);
  const evLock = (type: 'leader_skin' | 'sleeve' | 'cover', id: string): LockedReward | undefined => eventLocks.get(rewardKey(type, id));
  const rewardsLive = getSiteData().config.win_rewards_live === true;
  const customNarutoOk = authUser?.role === 'admin' || (rewardsLive && canUseCustomNaruto(authUser));
  const customSasukeOk = authUser?.role === 'admin' || (rewardsLive && canUseCustomSasuke(authUser));
  const rewardLocked = (id: string) => (id === 'ST01-001-CUSTOM' && !customNarutoOk) || (id === 'ST02-001-CUSTOM' && !customSasukeOk);
  const rewardWins = (id: string) => Math.min((id === 'ST02-001-CUSTOM' ? authUser?.blueWins : authUser?.redWins) ?? 0, 5);
  const altLeadersOk = canUseAltLeaders(authUser);
  const goldLeadersOk = canUseGoldLeaders(authUser);
  const refs = authUser?.referralCount ?? 0;
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('cover');
  const cd = decks.find((d) => d.key === deckKey)!;
  const customCards = useCustomCards();
  const [, bumpSite] = useState(0);
  useEffect(() => subscribeSiteData(() => bumpSite((n) => n + 1)), []);
  const dc = deckCosmetics(cd.key, cosmetics);
  const set = (patch: Parameters<typeof setDeckCosmetics>[2]) => onCosmetics(setDeckCosmetics(cosmetics, cd.key, patch));
  const cur = cosmetics.deckCovers?.[cd.key] ?? '';
  const pickCover = (id: string) => onCosmetics({ ...cosmetics, deckCovers: { ...cosmetics.deckCovers, [cd.key]: id } });
  const tile = (id: string, src: string | undefined, label: string, on: boolean, onPick: () => void, holo?: string) => (
    <button type="button" role="radio" aria-checked={on} key={id || 'leader'} className={'hm-cover-opt ' + (on ? 'on' : '')} onClick={onPick}>
      <span className={'hm-cover-img' + (holo ? ' chase foil-alt el-' + holo : '')}><ArtImg src={src} alt="" loading="lazy" /></span><small>{label}</small>
    </button>
  );
  // Full-card picker (portrait art) shared by Summon, Chakra and Sleeve tabs.
  const artGrid = (label: string, ids: string[], isOn: (id: string) => boolean, onPick: (id: string) => void, src: (id: string) => string | undefined, name: (id: string) => string = (id) => id) => (
    <div className="hm-gallery" role="radiogroup" aria-label={label}>
      {ids.map((id) => (
        <button type="button" role="radio" aria-checked={isOn(id)} key={id} className={'hm-pick ' + (isOn(id) ? 'on' : '')} onClick={() => onPick(id)}>
          <span className={'card' + (label === tr('cosm.sleevesAria') && id !== 'none' ? ' sleeved' : '')}><ArtImg src={src(id)} alt="" loading="lazy" decoding="async" /></span>
          <small>{name(id)}{isOn(id) ? tr('common.equipped') : ''}</small>
        </button>
      ))}
    </div>
  );
  const isAdminUser = authUser?.role === 'admin';
  const skinBases = Object.keys(CARD_SKIN_OPTIONS).filter((b) => (b === cd.leaderId || cd.counts[b]) && CARD_SKIN_OPTIONS[b].some((id) => isAdminUser || !isDevOnlySkin(id)));
  return (<>
  <div className="scrim hm-scrim" onClick={onClose}>
    <div className="hm-sheet tall dc-sheet" role="dialog" aria-label={tr('cosm.aria', { name: cd.name })} onClick={(e) => e.stopPropagation()}>
      <SheetHead title={tr('cosm.title')} onClose={onClose} />
      <p className="hm-note">{cd.name}{tr('cosm.savedForDeck')}</p>
      <div className="hm-chips dc-tabs" role="tablist" aria-label={tr('cosm.typeAria')}>
        {TABS.map(([k, t]) => <button type="button" role="tab" aria-selected={tab === k} key={k} className={'hm-chip ' + (tab === k ? 'on' : '')} onClick={() => setTab(k)}>{tr(t)}</button>)}
      </div>
      {tab === 'cover' && (() => { const allSummonIds = [...SUMMON_ALTS, ...getCustomAssets('summon').map((a) => a.id)]; const customCovers = getCustomCovers(); return <>
        <section className="hm-cover">
          <h3>{tr('cosm.preview')}</h3>
          {eventLockNote && <p className="hm-note evt-lock-note">{eventLockNote}</p>}
          <div className="hm-covers" role="radiogroup" aria-label={tr('cosm.preview')}>
            {customCovers.map((cov) => {
              const acc = checkAccessRule(cov.access, authUser);
              if (acc.hidden) return null;
              if (!acc.unlocked) {
                return <button type="button" key={cov.id} className="hm-cover-opt cs-locked" onClick={() => setEventLockNote(tr('cosm.requires', { label: acc.label }))}><span className="hm-cover-img"><ArtImg src={cov.url} alt="" loading="lazy" /><i className="cs-lock">{acc.label}</i></span><small>{cov.name}</small></button>;
              }
              return tile(cov.id, cov.url, cov.name, cur === cov.id, () => { setEventLockNote(null); pickCover(cov.id); });
            })}
            {allSummonIds.map((id) => { const lk = evLock('cover', id); return lk
              ? <button type="button" key={id} className="hm-cover-opt cs-locked" onClick={() => setEventPreview(lk.event)}><span className="hm-cover-img"><ArtImg src={summonArt(id)} alt="" loading="lazy" /><i className="cs-lock">{tr('common.locked')}</i></span><small>{assetDisplayName(id)}</small></button>
              : tile(id, summonArt(id), assetDisplayName(id), !evLock('cover', cur) && (isSummonCover(cur) ? cur === id : deckCoverArt(cd.key, cd.leaderId, cosmetics) === summonArt(id)), () => { setEventLockNote(null); pickCover(id); }); })}
          </div>
        </section>
      </>; })()}
      {tab === 'summon' && <section className="hm-cosm">
        <h3>{tr('cosm.summonCard')}</h3>
        <p className="hm-note">{tr('cosm.summonNote')}</p>
        {artGrid(tr('cosm.summonArt'), [...SUMMON_COVERS, ...getCustomAssets('summon').map((a) => a.id), ...customCards.filter((c) => c.cardType === 'summon').map((c) => c.id)], (id) => dc.summon === id, (id) => set({ summon: id }), summonArt, assetDisplayName)}
      </section>}
      {tab === 'chakra' && <section className="hm-cosm">
        <h3>{tr('cosm.chakraCard')}</h3>
        <p className="hm-note">{tr('cosm.chakraNote')}</p>
        {artGrid(tr('cosm.chakraArt'), [...CARDS.filter((c) => c.type === 'chakra').map((c) => c.id), ...getCustomAssets('chakra').map((a) => a.id), ...customCards.filter((c) => c.cardType === 'chakra').map((c) => c.id)], (id) => dc.chakra === id, (id) => set({ chakra: id }), artOf, assetDisplayName)}
      </section>}
      {tab === 'sleeve' && <section className="hm-cosm">
        <h3>{tr('cosm.sleeves')}</h3>
        <p className="hm-note">{tr('cosm.sleevesNote')}</p>
        {eventLockNote && <p className="hm-note evt-lock-note">{eventLockNote}</p>}
        <div className="hm-gallery" role="radiogroup" aria-label={tr('cosm.sleevesAria')}>
          {getAllSleeves().map((sl) => {
            const id = sl.id;
            const acc = checkAccessRule('access' in sl ? (sl.access as AccessRule | undefined) : undefined, authUser);
            if (acc.hidden) return null;
            const lk = evLock('sleeve', id);
            const locked = Boolean(lk) || !acc.unlocked;
            const on = !locked && sleeveArt(evLock('sleeve', dc.sleeve ?? 'none') ? 'none' : dc.sleeve) === sleeveArt(id);
            return (
              <button type="button" role="radio" aria-checked={on} key={id} className={'hm-pick ' + (on ? 'on ' : '') + (locked ? 'cs-locked' : '')} onClick={() => { if (lk) { setEventLockNote(lk.reason); setEventPreview(lk.event); return; } if (!acc.unlocked) { setEventLockNote(tr('cosm.requires', { label: acc.label })); return; } setEventLockNote(null); set({ sleeve: id }); }}>
                <span className={'card' + (id !== 'none' ? ' sleeved' : '')}><img src={sleeveArt(id)} alt="" loading="lazy" decoding="async" />{locked && <i className="cs-lock">{lk ? tr('common.locked') : acc.label}</i>}</span>
                <small>{sleeveName(id)}{on ? tr('common.equipped') : ''}</small>
              </button>
            );
          })}
        </div>
      </section>}
      {tab === 'playmat' && <section className="hm-cosm">
        <h3>{tr('cosm.playmat')}</h3>
        <div className="pm-grid">
          {PLAYMATS.map((m) => {
            const on = (dc.playmat ?? 'leaf') === m.id;
            return (
              <button type="button" key={m.id} className={'hm-pick pm-pick ' + (on ? 'on' : '')} aria-pressed={on} onClick={() => set({ playmat: m.id })}>
                <span className="pm-swatch" data-playmat={m.id} aria-hidden="true"><i /></span>
                <b>{m.name}</b>
                <small>{m.sub}{on ? tr('common.equipped') : ''}</small>
              </button>
            );
          })}
        </div>
      </section>}
      {tab === 'skins' && <section className="hm-cosm">
        <h3>{tr('cosm.skins')}</h3>
        <p className="hm-note">{tr('cosm.skinsNote')}</p>
        {skinBases.length === 0 && <p className="hm-note">{tr('cosm.noAlt')}</p>}
        {(!altLeadersOk || !goldLeadersOk) && skinBases.some((b) => CARD_SKIN_OPTIONS[b].some((id) => ALT_LEADER_SKINS.includes(id))) && (
          <div className="cs-lock-note">
            <span>{[!altLeadersOk && (authUser ? tr('cosm.referAlt') : tr('cosm.signInReferAlt')),
              !goldLeadersOk && (authUser ? tr('cosm.referGold', { n: Math.min(refs, 5) }) : tr('cosm.signInReferGold'))].filter(Boolean).join(' · ')}</span>
            {authUser && <button type="button" className="btn ghost" onClick={async () => { if (await copyText(inviteLink(authUser.username))) { setInviteCopied(true); setTimeout(() => setInviteCopied(false), 1800); } }}>{inviteCopied ? tr('common.copied') : tr('common.copyInvite')}</button>}
          </div>
        )}
        {skinBases.map((base) => {
          const saved = dc.cardSkins?.[base] ?? base;
          let shown = saved; // locked picks render as the best unlocked tier; the saved preference is kept
          if (!goldLeadersOk && isGoldHoloId(shown)) shown = altLeadersOk ? shown.slice(0, -5) : base;
          if (!altLeadersOk && ALT_LEADER_SKINS.includes(shown)) shown = base;
          if (rewardLocked(shown) || evLock('leader_skin', shown)) shown = base;
          const sel = shown;
          const opt = (id: string, label: string) => {
            const reward = WIN_REWARD_LEADER_SKINS.has(id);
            const evLk = evLock('leader_skin', id);
            const locked = (!altLeadersOk && ALT_LEADER_SKINS.includes(id)) || (!goldLeadersOk && isGoldHoloId(id)) || rewardLocked(id) || Boolean(evLk);
            return (
            <button type="button" key={id} className={'hm-pick ' + (sel === id ? 'on' : '') + (locked ? ' cs-locked' : '')} aria-pressed={sel === id} onClick={() => { if (locked) { if (rewardLocked(id) && reward) setWinPreview(id as WinRewardId); else if (evLk) setEventPreview(evLk.event); else setRefPreview(id); return; } set({ cardSkins: { ...(dc.cardSkins ?? {}), [base]: id } }); }}>
              <span className={'card' + chaseFoil(id) + ' el-' + skinColor(base)}><NarutoHoloCard card={requireCard(base)} artId={id}><ArtImg src={artOf(id)} alt="" loading="lazy" decoding="async" /></NarutoHoloCard>{locked && <i className="cs-lock">{reward && rewardLocked(id) ? tr('cosm.winsLock', { n: rewardWins(id), color: id === 'ST02-001-CUSTOM' ? tr('common.blue') : tr('common.red') }) : isGoldHoloId(id) ? tr('cosm.refs5') : tr('common.locked')}</i>}</span>
              <small>{label}{sel === id ? tr('common.equipped') : ''}</small>
            </button>
            );
          };
          return (
            <div key={base} className="cs-row">
              <b>{getCardDisplayName(requireCard(base))} <small>{idPrefix(base)}{requireCard(base).type === 'leader' ? tr('common.leader') : requireCard(base).type === 'ex_character' ? tr('common.ex') : requireCard(base).support ? tr('common.support') : tr('common.character')}</small></b>
              <div className="cs-opts">
                {opt(base, tr('common.default'))}
                {CARD_SKIN_OPTIONS[base].filter((id) => isAdminUser || !isDevOnlySkin(id) || (rewardsLive && WIN_REWARD_LEADER_SKINS.has(id))).map((id) => opt(id, (WIN_REWARD_LEADER_SKINS.has(id) ? tr('common.custom') : isDevOnlySkin(id) ? (isGoldHoloId(id) ? tr('cosm.goldDev') : CUSTOM_ALT_LEADER_SKINS.has(id) ? tr('common.custom') : tr('cosm.altDev')) : isGoldHoloId(id) ? tr('common.goldHolo') : chaseTier(id) === 'manga' ? tr('common.mangaAltArt') : getAltArt(id)?.label ?? tr('common.altArt')) + (shownId(id) ? ' · ' + id : '')))}
              </div>
            </div>
          );
        })}
      </section>}
      <button type="button" className="btn" onClick={onClose}>{tr('common.done')}</button>
    </div>
  </div>
  {refPreview && <ReferralPreviewModal authUser={authUser} cardId={refPreview} onClose={() => setRefPreview(null)} />}
  {winPreview && <WinRewardModal authUser={authUser} cardId={winPreview} onClose={() => setWinPreview(null)} />}
  {eventPreview && <EventRewardModal event={eventPreview} authUser={authUser} onClose={() => setEventPreview(null)} />}
  </>);
}

const TYPES = [['all', 'common.all'], ['leader', 'gallery.leaders'], ['character', 'common.characters'], ['ex', 'common.ex'], ['chakra', 'common.chakra'], ['summon', 'gallery.summonCards']] as const;
/** Card id for display; temporary SAMPLE-* ids are hidden from users until official scans arrive. */
const shownId = (id: string) => (id.startsWith('SAMPLE-') || !CARDS.some((c) => c.id === id) ? '' : id);
const idPrefix = (id: string) => (shownId(id) ? id + ' · ' : '');
const ALT_OF = Object.fromEntries(Object.entries(CARD_SKIN_OPTIONS).flatMap(([base, alts]) => alts.map((a) => [a, base])));
/** Gallery entries: each card followed immediately by its Alt Art / Manga Alt Art variants (moved, never duplicated). */
type GalleryEntry = { key: string; card: CardData; base: CardData; art: string };
const GALLERY: GalleryEntry[] = (() => {
  const customLeaders: GalleryEntry[] = [];
  const entries = CARDS.filter((c) => !ALT_OF[c.id]).flatMap((c) => {
    const skins = (CARD_SKIN_OPTIONS[c.id] ?? []).map((v) => ({ key: v, card: CARDS.find((x) => x.id === v) ?? c, base: c, art: v }));
    customLeaders.push(...skins.filter((s) => CUSTOM_ALT_LEADER_SKINS.has(s.art)));
    return [{ key: c.id, card: c, base: c, art: c.id }, ...skins.filter((s) => !CUSTOM_ALT_LEADER_SKINS.has(s.art))];
  });
  const lastLeaderIdx = entries.reduce((idx, e, i) => (e.base.type === 'leader' ? i : idx), -1);
  if (lastLeaderIdx >= 0 && customLeaders.length) entries.splice(lastLeaderIdx + 1, 0, ...customLeaders);
  else entries.push(...customLeaders);
  return entries;
})();
/** Full-art Extra Summon illustrations (not in cards.json) shown under Summon Cards, presented as the base Summon card. */
const SUMMON_ALT_GALLERY: GalleryEntry[] = SUMMON_ALTS.map((id) => {
  const card = { ...requireCard('S-001'), id, name: { en: assetDisplayName(id), fr: null, ja: null } };
  return { key: id, card, base: requireCard('S-001'), art: id };
});
type GalleryArt = { id: string; label: string; locked: boolean; badge?: string };
const artLabel = (art: string, baseId: string) => {
  if (art === baseId) return tr('common.default');
  if (isGoldHoloId(art)) return tr('common.goldHolo');
  if (CUSTOM_ALT_LEADER_SKINS.has(art)) return tr('common.custom');
  if (chaseTier(art) === 'manga') return tr('common.mangaAltArt');
  return getAltArt(art)?.label ?? (SUMMON_ALTS.includes(art) ? assetDisplayName(art) : tr('common.altArt'));
};
const UNRELEASED_GALLERY: GalleryEntry[] = UNRELEASED_CARDS.map((c) => ({ key: c.id, card: c, base: c, art: c.id }));
const GALLERY_SECTIONS: readonly (readonly [string, MessageKey])[] = [
  ['leader', 'gallery.leaders'],
  ['character', 'common.characters'],
  ['ex_character', 'common.ex'],
  ['support', 'common.support'],
  ['chakra', 'common.chakra'],
  ['summon', 'gallery.summonCards'],
];
function Gallery({ authUser, liveEvents, isAdmin, cosmetics, onHome }: { authUser: AuthUser | null; liveEvents: GameEvent[]; isAdmin: boolean; cosmetics: Cosmetics; onHome: () => void }) {
  const [refPreview, setRefPreview] = useState<string | null>(null);
  const [winPreview, setWinPreview] = useState<WinRewardId | null>(null);
  const [eventPreview, setEventPreview] = useState<GameEvent | null>(null);
  const rewardsLive = getSiteData().config.win_rewards_live === true;
  const altLeadersOk = canUseAltLeaders(authUser);
  const goldLeadersOk = canUseGoldLeaders(authUser);
  const customNarutoOk = isAdmin || (rewardsLive && canUseCustomNaruto(authUser));
  const customSasukeOk = isAdmin || (rewardsLive && canUseCustomSasuke(authUser));
  const eventLocks = getLockedEventRewards(liveEvents, authUser);
  const lockInfo = (art: string): { kind: 'ref' | 'win' | 'event'; badge: string; event?: GameEvent } | null => {
    if (isAdmin) return null;
    if (WIN_REWARD_LEADER_SKINS.has(art)) {
      const ok = art === 'ST02-001-CUSTOM' ? customSasukeOk : customNarutoOk;
      if (!ok) {
        const w = Math.min((art === 'ST02-001-CUSTOM' ? authUser?.blueWins : authUser?.redWins) ?? 0, 5);
        return { kind: 'win', badge: tr('cosm.winsLock', { n: w, color: art === 'ST02-001-CUSTOM' ? tr('common.blue') : tr('common.red') }) };
      }
    }
    if (!goldLeadersOk && isGoldHoloId(art)) return { kind: 'ref', badge: tr('cosm.refs5') };
    if (!altLeadersOk && ALT_LEADER_SKINS.includes(art)) return { kind: 'ref', badge: tr('cosm.ref1') };
    const ev = eventLocks.get(rewardKey('leader_skin', art)) ?? eventLocks.get(rewardKey('cover', art));
    if (ev) return { kind: 'event', badge: tr('common.locked'), event: ev.event };
    return null;
  };
  const customCards = useCustomCards();
  const [type, setType] = useState<(typeof TYPES)[number][0] | 'unreleased' | 'custom'>('all');
  const [color, setColor] = useState<'all' | 'red' | 'blue' | 'green'>('all');
  const [sort, setSort] = useState<'default' | 'name' | 'color' | 'power' | 'damage'>('default');
  const [query, setQuery] = useState('');
  const [galleryRuleset, setGalleryRuleset] = useState<Ruleset>('gencon26');
  const [inspect, setInspect] = useState<{ card: CardData; art: string; arts: GalleryArt[] } | null>(null);
  const activeType = !isAdmin && (type === 'unreleased' || type === 'custom') ? 'all' : type;
  const q = query.trim().toLowerCase();
  const filtersOn = activeType !== 'all' || color !== 'all' || sort !== 'default' || Boolean(q);
  // Admin-published custom Chakra / Summon cards, presented as their base card type.
  const customGallery: GalleryEntry[] = customCards.map((cc) => {
    const card = { ...requireCard(cc.cardType === 'summon' ? 'S-001' : 'C-001'), id: cc.id, name: { en: cc.name, fr: null, ja: null } };
    return { key: cc.id, card, base: card, art: cc.id };
  });
  const colorRank: Record<string, number> = { red: 0, blue: 1, green: 2 };
  const matchesQuery = ({ card, base, art }: GalleryEntry) => !q || matchesCardQuery(card, q, getCardDisplayName(card)) || base.id.toLowerCase().includes(q) || art.toLowerCase().includes(q);
  // Registered Alt Arts are listed right after their one base card (and its official variants).
  const alts = getAltArts();
  const placed = new Set<string>();
  const gallery = alts.length ? GALLERY.flatMap((e, i) => {
    if (GALLERY[i + 1]?.base.id === e.base.id || placed.has(e.base.id)) return [e];
    placed.add(e.base.id);
    return [e, ...alts.filter((a) => a.baseId === e.base.id).map((a) => ({ key: a.id, card: e.base, base: e.base, art: a.id }))];
  }) : GALLERY;
  const rawList = activeType === 'unreleased'
    ? UNRELEASED_CARDS.map((raw) => { const c = resolveUnreleasedCard(raw); return { key: c.id, card: c, base: c, art: c.id }; }).filter((e) => (color === 'all' || e.base.color === color) && matchesQuery(e))
    : [...gallery, ...(activeType === 'summon' || activeType === 'all' ? SUMMON_ALT_GALLERY : []), ...customGallery].filter((e) => (isAdmin || (!isDevOnlySkin(e.art) && (!CUSTOM_ALT_LEADER_SKINS.has(e.art) || (rewardsLive && WIN_REWARD_LEADER_SKINS.has(e.art))))) &&
      (color === 'all' || e.base.color === color) &&
      (activeType === 'all' || (activeType === 'custom' ? CUSTOM_ALT_LEADER_SKINS.has(e.art) : activeType === 'ex' ? e.base.type === 'ex_character' : e.base.type === activeType || (activeType === 'summon' && e.base.type === 'summon'))) &&
      matchesQuery(e));
  const list = sort === 'default' ? rawList : [...rawList].sort((a, b) => {
    if (sort === 'name') return (getCardDisplayName(a.card) ?? '').localeCompare(getCardDisplayName(b.card) ?? '');
    if (sort === 'color') return (colorRank[a.base.color ?? ''] ?? 9) - (colorRank[b.base.color ?? ''] ?? 9);
    if (sort === 'power') return (b.card.stats.power ?? -1) - (a.card.stats.power ?? -1);
    return (b.card.stats.damage ?? -1) - (a.card.stats.damage ?? -1);
  });
  const tabs: readonly (readonly [typeof type, string])[] = isAdmin ? [...TYPES, ['unreleased', 'gallery.unreleased'] as const, ['custom', 'common.custom'] as const] : TYPES;
  const grouped = (() => {
    const order: string[] = [];
    const byBase = new Map<string, GalleryEntry[]>();
    for (const e of list) {
      const id = e.base.id;
      if (!byBase.has(id)) { byBase.set(id, []); order.push(id); }
      byBase.get(id)!.push(e);
    }
    return order.map((id) => {
      const variants = byBase.get(id)!;
      const arts: GalleryArt[] = variants.map((v) => {
        const lk = lockInfo(v.art);
        return { id: v.art, label: artLabel(v.art, id), locked: Boolean(lk), badge: lk?.badge };
      });
      const unlocked = arts.filter((a) => !a.locked);
      const equipped = cosmetics.cardSkins?.[id] ?? Object.values(cosmetics.byDeck ?? {}).map((d) => d.cardSkins?.[id]).find(Boolean);
      const preferred = unlocked.find((a) => a.id === equipped)?.id ?? unlocked.find((a) => a.id === id)?.id ?? unlocked[0]?.id ?? variants[0].art;
      const entry = variants.find((v) => v.art === preferred) ?? variants[0];
      return { entry, arts, unlockedCount: unlocked.length };
    });
  })();
  const sections: { id: string; label: string; items: typeof grouped }[] = activeType === 'all'
    ? GALLERY_SECTIONS.map(([id, label]) => ({ id, label: tr(label), items: grouped.filter(({ entry }) => entry.base.type === id) })).filter((s) => s.items.length > 0)
    : grouped.length > 0
      ? [{ id: activeType, label: tabs.find(([k]) => k === activeType)?.[1] ?? activeType, items: grouped }]
      : [];
  const openLock = (art: string) => {
    const lk = lockInfo(art);
    if (!lk) return;
    if (lk.kind === 'win') setWinPreview(art as WinRewardId);
    else if (lk.kind === 'event' && lk.event) setEventPreview(lk.event);
    else setRefPreview(art);
  };
  const dupGalleryNames = (() => {
    const counts = new Map<string, number>();
    for (const { entry } of grouped) {
      const n = (getCardDisplayName(entry.card) ?? '').toLowerCase();
      if (n) counts.set(n, (counts.get(n) ?? 0) + 1);
    }
    return new Set([...counts.entries()].filter(([, n]) => n > 1).map(([k]) => k));
  })();
  const renderCard = ({ entry, arts, unlockedCount }: (typeof grouped)[number]) => {
    const { card, base, art } = entry;
    const isJf = galleryRuleset === 'jumpfesta27' && art === base.id && JUMP_FESTA_27_SCAN_SET.has(base.id);
    const shownCard = galleryRuleset === 'jumpfesta27' ? (getCardForRuleset(base.id, 'jumpfesta27') ?? card) : card;
    const shownArt = isJf ? rulesetArtId(base.id, 'jumpfesta27') : art;
    const tier = art !== base.id ? chaseTier(art) : null;
    const isDup = dupGalleryNames.has((getCardDisplayName(shownCard) ?? '').toLowerCase());
    const dupTag = !base.id.startsWith('SAMPLE-') && !base.id.startsWith('UNRELEASED-')
      ? (shownCard.type === 'ex_character' ? base.id + ' · EX' : shownCard.type === 'leader' ? base.id + ' · L' : base.id)
      : (shownCard.type === 'ex_character' ? tr('common.ex') : shownCard.support ? tr('common.sup', { n: shownCard.support.cost }) : tr('common.pwr', { n: shownCard.stats?.power ?? 0 }));
    return (
      <button type="button" key={base.id} className={'card gal-tile' + (isFoil(shownCard) ? ' foil' : '') + (tier ? chaseFoil(shownArt) + ' el-' + (base.color ?? 'red') : '')} onClick={() => setInspect({ card: shownCard, art: shownArt, arts })} aria-label={(getCardDisplayName(shownCard) ?? base.id) + (unlockedCount > 1 ? tr('gallery.artsSuffix', { n: unlockedCount }) : '')}>
        <NarutoHoloCard card={shownCard} artId={shownArt}><img src={summonArt(shownArt)} alt="" /></NarutoHoloCard>
        {isDup && <i className="gal-dup">{dupTag}</i>}
        {unlockedCount > 1 && <i className="gal-arts">{unlockedCount}  {tr('gallery.arts')}</i>}
      </button>
    );
  };
  return (
    <div className="gal-shell">
      <header className="gal-head">
        <button type="button" className="gal-back" onClick={onHome}><ChevronLeftIcon /><span>{tr('common.home')}</span></button>
        <h1>{tr('home.cardGallery')}</h1>
        <b className="gal-count">{grouped.length}</b>
      </header>
      <div className="rs-seg gal-ver-seg" role="tablist" aria-label={tr('gallery.versionAria')}>
        <button type="button" role="tab" aria-selected={galleryRuleset === 'gencon26'} className={'rs-btn' + (galleryRuleset === 'gencon26' ? ' on' : '')} onClick={() => setGalleryRuleset('gencon26')}>GenCon '26</button>
        <button type="button" role="tab" aria-selected={galleryRuleset === 'jumpfesta27'} className={'rs-btn' + (galleryRuleset === 'jumpfesta27' ? ' on' : '')} onClick={() => setGalleryRuleset('jumpfesta27')}>Jump Festa '27</button>
      </div>
      <label className="gal-search">
        <SearchIcon />
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tr('common.searchCards')} aria-label={tr('common.searchCards')} />
      </label>
      <div className="gal-chips-wrap"><div className="gal-chips" role="toolbar" aria-label={tr('gallery.filtersAria')}>
        <span className="gal-chip-grp">{tr('common.type')}</span>
        {tabs.map(([k, t]) => <button type="button" key={k} className={'gal-chip' + (activeType === k ? ' on' : '')} onClick={() => setType(k)}>{tr(t as MessageKey)}</button>)}
        <span className="gal-chip-grp">{tr('common.color')}</span>
        {(['all', 'red', 'blue', 'green'] as const).map((k) => <button type="button" key={k} className={'gal-chip c-' + k + (color === k ? ' on' : '')} onClick={() => setColor(k)}>{k === 'all' ? tr('common.all') : k === 'red' ? tr('common.red') : k === 'blue' ? tr('common.blue') : tr('common.green')}</button>)}
        <span className="gal-chip-grp">{tr('gallery.sort')}</span>
        {([['default', tr('common.default')], ['name', tr('common.name')], ['color', tr('common.color')], ['power', tr('common.power')], ['damage', tr('common.damage')]] as const).map(([k, t]) => (
          <button type="button" key={k} className={'gal-chip' + (sort === k ? ' on' : '')} onClick={() => setSort(k)}>{t}</button>
        ))}
        {filtersOn && <button type="button" className="gal-chip clear" onClick={() => { setType('all'); setColor('all'); setSort('default'); setQuery(''); }}>{tr('common.clear')}</button>}
      </div></div>
      <div className="gal-scroll" key={galleryRuleset}>
        {sections.map((sec) => (
          <section key={sec.id} className="gal-sec">
            <h2>{sec.label}<small>{sec.items.length}</small></h2>
            <div className="hm-gallery">{sec.items.map(renderCard)}</div>
          </section>
        ))}
        {grouped.length === 0 && <p className="hm-note">{tr('gallery.noMatch')}</p>}
      </div>
      {inspect && (
        <CardInspector card={inspect.card} shown={inspect.art} arts={inspect.arts} isAdmin={isAdmin} sleeve={cosmetics.sleeve}
          onArt={(art) => setInspect({ ...inspect, art })}
          onLockedArt={openLock}
          onClose={() => setInspect(null)} />
      )}
      {refPreview && <ReferralPreviewModal authUser={authUser} cardId={refPreview} onClose={() => setRefPreview(null)} />}
      {winPreview && <WinRewardModal authUser={authUser} cardId={winPreview} onClose={() => setWinPreview(null)} />}
      {eventPreview && <EventRewardModal event={eventPreview} authUser={authUser} onClose={() => setEventPreview(null)} />}
    </div>
  );
}

function InviteRewardsReminder({ authUser, manual, onSignIn, onClose }: { authUser: AuthUser | null; manual?: boolean; onSignIn?: () => void; onClose: (optOut: boolean) => void }) {
  const [copied, setCopied] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const refs = authUser?.referralCount ?? 0;
  const mini = (id: string, name: string, kind: string) => {
    const base = LEADER_ALT_BASE[id.replace(/-GOLD$/, '')] ?? id;
    return (
      <button type="button" className="inv-remind-card" onClick={() => setPreview(id)} aria-label={tr('invite.previewAria', { kind, name })}>
        <span className={'card' + chaseFoil(id) + ' el-' + skinColor(base)}><NarutoHoloCard card={requireCard(base)} artId={id}><img src={summonArt(id)} alt="" loading="lazy" decoding="async" /></NarutoHoloCard></span>
        <small>{name}</small>
      </button>
    );
  };
  const altOk = Boolean(authUser) && (canUseAltLeaders(authUser) || refs >= 1);
  const goldOk = refs >= 5;
  const link = authUser ? inviteLink(authUser.username) : '';
  const canShare = Boolean(authUser) && typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const copy = async () => { if (await copyText(link)) { setCopied(true); setTimeout(() => setCopied(false), 1800); } };
  const share = () => { navigator.share({ title: 'Naruto TCG Online', text: tr('invite.shareText'), url: link }).catch(() => { /* cancelled */ }); };
  return (
    <>
    <div className="scrim ref-prev-scrim" onClick={() => onClose(false)}>
      <div className="inspector ref-prev inv-remind" role="dialog" aria-modal="true" aria-label={tr('invite.title')} onClick={(e) => e.stopPropagation()}>
        <h3 className="ref-prev-title">{tr('invite.heading')}</h3>
        <p className="inv-remind-sub">{authUser ? tr('invite.body') : tr('invite.bodyGuest')}</p>
        <div className="inv-remind-rows">
          <div className={'inv-remind-row' + (altOk ? ' ok' : '')}>
            <span className="inv-remind-badge">{tr('invite.oneReferral')}</span>
            <div className="inv-remind-txt"><b>{tr('invite.altLeaders')}</b><small>Naruto &amp; Sasuke</small></div>
            <span className="inv-remind-prog">{altOk ? <><CheckIcon />  {tr('common.unlocked')}</> : Math.min(refs, 1) + ' / 1'}</span>
            <div className="inv-remind-cards">
              {mini('ST01-001', 'Naruto', tr('common.altArt'))}
              {mini('ST02-001', 'Sasuke', tr('common.altArt'))}
              <small className="inv-remind-tap">{tr('invite.tapPreview1')}<br />{tr('invite.tapPreview2')}</small>
            </div>
          </div>
          <div className={'inv-remind-row' + (goldOk ? ' ok' : '')}>
            <span className="inv-remind-badge gold">{tr('invite.fiveReferrals')}</span>
            <div className="inv-remind-txt"><b>{tr('invite.goldLeaders')}</b><small>24k Gold Naruto &amp; Sasuke</small>
              <span className="win-reward-bar inv-remind-bar"><i style={{ width: Math.min(refs, 5) * 20 + '%' }} /></span>
            </div>
            <span className="inv-remind-prog">{goldOk ? <><CheckIcon />  {tr('common.unlocked')}</> : Math.min(refs, 5) + ' / 5'}</span>
            <div className="inv-remind-cards">
              {mini('ST01-001-GOLD', 'Naruto', tr('common.goldHolo'))}
              {mini('ST02-001-GOLD', 'Sasuke', tr('common.goldHolo'))}
              <small className="inv-remind-tap">{tr('invite.tapPreview1')}<br />{tr('invite.tapPreview2')}</small>
            </div>
          </div>
        </div>
        {authUser ? (
          <button type="button" className="btn primary inv-remind-copy" onClick={copy}>{copied ? tr('common.copied') : tr('common.copyInvite')}</button>
        ) : (
          <button type="button" className="btn primary inv-remind-copy" onClick={onSignIn}>{tr('invite.signInCreate')}</button>
        )}
        {authUser && canShare && <button type="button" className="btn ghost" onClick={share}><ShareIcon />  {tr('invite.share')}</button>}
        <button type="button" className="btn ghost" onClick={() => onClose(false)}>{manual ? tr('common.close') : tr('invite.maybeLater')}</button>
        {!manual && <button type="button" className="inv-remind-optout" onClick={() => onClose(true)}>{tr('invite.dontRemind')}</button>}
      </div>
    </div>
    {preview && <ReferralPreviewModal authUser={authUser} cardId={preview} onClose={() => setPreview(null)} />}
    </>
  );
}

function ReferralPreviewModal({ authUser, cardId, firstLogin, onClose }: { authUser: AuthUser | null; cardId?: string; firstLogin?: boolean; onClose: () => void }) {
  const [pick, setPick] = useState(cardId ?? 'ST01-001-GOLD');
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const id = firstLogin ? pick : (cardId ?? pick);
  const altId = id.replace(/-GOLD$/, '');
  const base = LEADER_ALT_BASE[altId] ?? altId;
  const gold = isGoldHoloId(id);
  const need = gold ? 5 : 1;
  const refs = authUser?.referralCount ?? 0;
  const unlocked = gold ? canUseGoldLeaders(authUser) : canUseAltLeaders(authUser);
  const card = requireCard(base);
  const copy = async (what: 'code' | 'link', text: string) => { if (await copyText(text)) { setCopied(what); setTimeout(() => setCopied(null), 1800); } };
  return (
    <div className="scrim ref-prev-scrim" onClick={onClose}>
      <div className="inspector ref-prev" role="dialog" aria-modal="true" aria-label={tr('ref.previewAria')} onClick={(e) => e.stopPropagation()}>
        <h3 className="ref-prev-title">{firstLogin ? tr('ref.rewards') : gold ? tr('ref.goldLeader') : tr('ref.altLeader')}</h3>
        {firstLogin && (
          <div className="hm-chips ref-prev-toggle" role="tablist" aria-label={tr('ref.goldLeader')}>
            {[['ST01-001-GOLD', 'Naruto'], ['ST02-001-GOLD', 'Sasuke']].map(([gid, n]) => <button type="button" role="tab" aria-selected={pick === gid} key={gid} className={'hm-chip ' + (pick === gid ? 'on' : '')} onClick={() => setPick(gid)}>{n}</button>)}
          </div>
        )}
        <div className={'insp-art foil' + chaseFoil(id) + ' el-' + (card.color ?? 'red')}>
          <NarutoHoloCard card={card} artId={id} active><img src={summonArt(id)} alt={getCardDisplayName(card) ?? ''} /></NarutoHoloCard>
        </div>
        <div className="ref-prev-info">
          <b>{getCardDisplayName(card)} · {gold ? tr('common.goldHolo') : tr('common.altArt')}</b>
          <span className={'ref-prev-status' + (unlocked ? ' ok' : '')}>{unlocked ? (firstLogin && gold && refs < 5 ? tr('ref.fiveReward') : tr('ref.unlockedN', { n: refs })) : tr('ref.lockedN', { n: refs })}</span>
          <small>{tr('ref.dragFoil')}{firstLogin ? '' : ' · ' + (need > 1 ? tr('ref.toUnlockPlural', { n: need }) : tr('ref.toUnlock', { n: need }))}</small>
          {firstLogin && <small>{tr('ref.summary')}</small>}
        </div>
        {authUser ? (
          <div className="ref-prev-box">
            <button type="button" className="ref-prev-code" onClick={() => copy('code', authUser.username)} aria-label={tr('ref.copyCode')}><small>{tr('ref.yourCode')}</small><b>{copied === 'code' ? tr('common.copied') : authUser.username}</b></button>
            <button type="button" className="btn ghost" onClick={() => copy('link', inviteLink(authUser.username))}>{copied === 'link' ? tr('common.copied') : tr('common.copyInvite')}</button>
          </div>
        ) : <p className="hm-note">{tr('ref.signInCode')}</p>}
        <button type="button" className="btn primary" onClick={onClose}>{firstLogin ? tr('common.gotIt') : tr('common.close')}</button>
      </div>
    </div>
  );
}

function CardInspector({ card: rawCard, shown, isAdmin, arts, onArt, onLockedArt, onClose, sleeve }: { card: CardData; shown: string; isAdmin?: boolean; sleeve?: string; arts?: GalleryArt[]; onArt?: (art: string) => void; onLockedArt?: (art: string) => void; onClose: () => void }) {
  const [, bump] = useState(0);
  useEffect(() => subscribeSiteData(() => bump((n) => n + 1)), []);
  const canToggleRuleset = JUMP_FESTA_27_CHANGED_SET.has(rawCard.id) && (shown === rawCard.id || shown === rawCard.id + '-JF27');
  const [ver, setVer] = useState<Ruleset>(() => (shown.endsWith('-JF27') ? 'jumpfesta27' : 'gencon26'));
  const displayCard = canToggleRuleset ? (getCardForRuleset(rawCard.id, ver) ?? rawCard) : rawCard;
  const displayArt = canToggleRuleset ? rulesetArtId(rawCard.id, ver) : shown;
  const isUnreleased = rawCard.id.startsWith('UNRELEASED-');
  const card = isUnreleased ? resolveUnreleasedCard(displayCard) : displayCard;
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(card.name.en || '');
  const [type, setType] = useState<CardData['type']>(card.type);
  const [color, setColor] = useState<'red' | 'blue' | 'green'>((card.color as 'red' | 'blue' | 'green') || 'red');
  const [rarity, setRarity] = useState(card.rarity || 'SR');
  const [dmg, setDmg] = useState(card.stats.damage != null ? String(card.stats.damage) : '');
  const [pow, setPow] = useState(card.stats.power != null ? String(card.stats.power) : '');
  const [hp, setHp] = useState((card.type === 'leader' ? card.stats.life : card.stats.health) != null ? String(card.type === 'leader' ? card.stats.life : card.stats.health) : '');
  const [traits, setTraits] = useState(card.traits.join(' · '));
  const [fx, setFx] = useState(card.skills.map((s) => s.text.en).filter(Boolean).join(' '));
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const openEdit = () => {
    setName(card.name.en || '');
    setType(card.type);
    setColor(((card.color as 'red' | 'blue' | 'green') || 'red'));
    setRarity(card.rarity || 'SR');
    setDmg(card.stats.damage != null ? String(card.stats.damage) : '');
    setPow(card.stats.power != null ? String(card.stats.power) : '');
    setHp((card.type === 'leader' ? card.stats.life : card.stats.health) != null ? String(card.type === 'leader' ? card.stats.life : card.stats.health) : '');
    setTraits(card.traits.join(' · '));
    setFx(card.skills.map((s) => s.text.en).filter(Boolean).join(' '));
    setErr(null);
    setEditing(true);
  };

  const saveEdit = async () => {
    if (!name.trim()) { setErr(tr('insp.nameRequired')); return; }
    setSaving(true); setErr(null);
    try {
      const num = (v: string) => (v.trim() === '' ? null : Number(v));
      const meta = {
        t: type,
        c: color,
        r: rarity.trim() || 'SR',
        d: num(dmg),
        p: num(pow),
        h: num(hp),
        fx: fx.trim().slice(0, 180),
      };
      await apiFetch('/api/admin/card-overrides/' + encodeURIComponent(card.id), {
        method: 'PUT',
        body: JSON.stringify({
          displayName: name.trim().slice(0, 80),
          subtitle: traits.trim().slice(0, 120),
          notes: JSON.stringify(meta).slice(0, 300),
        }),
      });
      await refreshSiteData(true);
      setEditing(false);
    } catch (e) {
      setErr(e instanceof Error ? e.message : tr('insp.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="scrim hm-full" onClick={onClose}>
      <div className="inspector" role="dialog" aria-label={getCardDisplayName(card) ?? ''} onClick={(e) => e.stopPropagation()}>
        {canToggleRuleset && (
          <div className="rs-seg insp-ver-seg" role="radiogroup" aria-label={tr('insp.cardVersion')}>
            <button type="button" role="radio" aria-checked={ver === 'gencon26'} className={'rs-btn' + (ver === 'gencon26' ? ' on' : '')} onClick={() => setVer('gencon26')}>GenCon '26</button>
            <button type="button" role="radio" aria-checked={ver === 'jumpfesta27'} className={'rs-btn' + (ver === 'jumpfesta27' ? ' on' : '')} onClick={() => setVer('jumpfesta27')}>Jump Festa '27</button>
          </div>
        )}
        <FlipCardArt cardKey={rawCard.id} type={card.type} sleeve={sleeve} className={'insp-art ' + (isFoil(card) || (card.type === 'leader' && chaseTier(displayArt)) ? 'foil' : '') + chaseFoil(displayArt) + ' el-' + (card.color ?? 'red')}>
          <NarutoHoloCard card={card} artId={displayArt} active><img src={summonArt(displayArt)} alt={getCardDisplayName(card) ?? ''} /></NarutoHoloCard>
        </FlipCardArt>
        {arts && arts.length > 1 && (
          <div className="gal-art-switch" role="listbox" aria-label={tr('insp.artOptions')}>
            {arts.map((opt) => (
              <button type="button" role="option" aria-selected={shown === opt.id || displayArt === opt.id} key={opt.id} className={'gal-art-opt' + ((shown === opt.id || displayArt === opt.id) ? ' on' : '') + (opt.locked ? ' locked' : '')} onClick={() => { if (opt.locked) onLockedArt?.(opt.id); else onArt?.(opt.id); }}>
                <ArtImg artId={opt.id} src={summonArt(opt.id)} alt="" />
                <span>{opt.label}{opt.locked && opt.badge ? ' · ' + opt.badge : ''}</span>
              </button>
            ))}
          </div>
        )}
        {editing ? (
          <div className="insp-body insp-edit">
            <div className="insp-head">
              <h2>{tr('insp.editUnreleased')}</h2>
              <button type="button" className="sheet-x" aria-label={tr('insp.cancelEdit')} onClick={() => setEditing(false)}><CloseIcon /></button>
            </div>
            <label className="insp-fld"><span>{tr('common.name')}</span><input className="pvp-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></label>
            <div className="insp-row3">
              <label className="insp-fld"><span>{tr('common.type')}</span>
                <select className="pvp-input" value={type} onChange={(e) => setType(e.target.value as CardData['type'])}>
                  <option value="character">{tr('common.character')}</option>
                  <option value="ex_character">{tr('common.ex')}</option>
                  <option value="leader">{tr('common.leader')}</option>
                </select>
              </label>
              <label className="insp-fld"><span>{tr('common.color')}</span>
                <select className="pvp-input" value={color} onChange={(e) => setColor(e.target.value as 'red' | 'blue' | 'green')}>
                  <option value="red">{tr('common.red')}</option>
                  <option value="blue">{tr('common.blue')}</option>
                  <option value="green">{tr('common.green')}</option>
                </select>
              </label>
              <label className="insp-fld"><span>{tr('insp.rarity')}</span>
                <select className="pvp-input" value={rarity} onChange={(e) => setRarity(e.target.value)}>
                  <option value="L">L</option>
                  <option value="SR">SR</option>
                  <option value="R">R</option>
                  <option value="C">C</option>
                  <option value="P">P</option>
                </select>
              </label>
            </div>
            <div className="insp-row3">
              <label className="insp-fld"><span>DMG</span><input className="pvp-input" type="number" inputMode="numeric" value={dmg} onChange={(e) => setDmg(e.target.value)} /></label>
              <label className="insp-fld"><span>POW</span><input className="pvp-input" type="number" inputMode="numeric" value={pow} onChange={(e) => setPow(e.target.value)} /></label>
              <label className="insp-fld"><span>{type === 'leader' ? 'LIFE' : 'HP'}</span><input className="pvp-input" type="number" inputMode="numeric" value={hp} onChange={(e) => setHp(e.target.value)} /></label>
            </div>
            <label className="insp-fld"><span>{tr('insp.traits')}</span><input className="pvp-input" value={traits} onChange={(e) => setTraits(e.target.value)} placeholder="Lightning · Uchiha Clan" maxLength={120} /></label>
            <label className="insp-fld"><span>{tr('insp.effect')}</span><textarea className="pvp-input insp-ta" rows={2} value={fx} onChange={(e) => setFx(e.target.value)} maxLength={180} placeholder="Card effect text…" /></label>
            {err && <p className="pvp-err">{err}</p>}
            <div className="insp-edit-acts">
              <button type="button" className="hm-chip" onClick={() => setEditing(false)}>{tr('common.cancel')}</button>
              <button type="button" className="btn primary" disabled={saving} onClick={() => void saveEdit()}>{saving ? tr('common.saving') : tr('common.save')}</button>
            </div>
          </div>
        ) : (
          <InspectorInfo card={card} onClose={onClose} onEdit={isAdmin && isUnreleased ? openEdit : undefined} showStats={isUnreleased} />
        )}
      </div>
    </div>
  );
}


const RULES = [
  ['rules.formats', ['rules.formats1']],
  ['rules.setup', ['rules.setup1', 'rules.setup2', 'rules.setup3']],
  ['rules.phases', ['rules.phases1', 'rules.phases2', 'rules.phases3', 'rules.phases4']],
  ['rules.chakra', ['rules.chakra1', 'rules.chakra2']],
  ['rules.summon', ['rules.summon1', 'rules.summon2', 'rules.summon3']],
  ['rules.support', ['rules.support1', 'rules.support2', 'rules.support3']],
  ['rules.combat', ['rules.combat1', 'rules.combat2', 'rules.combat3', 'rules.combat4', 'rules.combat5']],
] as const;
function Rules({ onTutorial }: { onTutorial: () => void }) {
  return <><button type="button" className="btn tut-replay" onClick={onTutorial}>{tr('rules.playTutorial')}</button>{RULES.map(([t, lines]) => <section key={t} className="hm-rule"><h3>{tr(t)}</h3><ul>{lines.map((l) => <li key={l}>{tr(l)}</li>)}</ul></section>)}</>;
}

async function refreshBuild() {
  try { if ('caches' in window) await Promise.all((await caches.keys()).map((k) => caches.delete(k))); } catch { /* best effort */ }
  window.location.replace(window.location.origin + window.location.pathname + '?v=' + Date.now());
}

/** Shared Card Inspector detail panel (Gallery + Duel): name + close, traits, keyword-tagged effects. */
export function InspectorInfo({ card: rawCard, onClose, onEdit, showStats, children }: { card: CardData; onClose: () => void; onEdit?: () => void; showStats?: boolean; children?: ReactNode }) {
  const isUnreleased = rawCard.id.startsWith('UNRELEASED-');
  const card = isUnreleased ? rawCard : resolveCardOverride(rawCard);
  const ov = getCardOverride(card.id);
  return (
    <div className="insp-body">
      <div className="insp-head">
        <div>
          <h2>{getCardDisplayName(card)}</h2>
          {!isUnreleased && getCardOverride(card.id)?.subtitle && <p className="insp-sub">{getCardOverride(card.id)!.subtitle}</p>}
          {(() => { const pa = getProtectedArt(card.id); return pa?.artistHandle ? <p className="insp-sub insp-artist">{tr('insp.artBy')} {pa.artistHandle}</p> : null; })()}
        </div>
        <div className="insp-head-acts">
          {onEdit && <button type="button" className="sheet-x insp-edit-btn" aria-label={tr('insp.editCard')} onClick={onEdit}><PencilIcon /></button>}
          <button type="button" className="sheet-x" aria-label={tr('common.close')} onClick={onClose}><CloseIcon /></button>
        </div>
      </div>
      {showStats && (
        <div className="insp-stats">
          {card.stats.damage != null && <span>DMG <b>{card.stats.damage}</b></span>}
          {card.stats.power != null && <span>POW <b>{card.stats.power}</b></span>}
          {card.type === 'leader' ? (card.stats.life != null && <span>LIFE <b>{card.stats.life}</b></span>) : (card.stats.health != null && <span>HP <b>{card.stats.health}</b></span>)}
          {card.rarity && <span><b>{card.rarity}</b></span>}
        </div>
      )}
      {card.traits.length > 0 && <div className="traits">{card.traits.map(getCardTrait).join(' · ')}</div>}
      {(card.skills.length > 0 || card.support) && <div className="insp-fx">
        {card.skills.map((sk, i) => <p key={i}>{sk.labels.map((l) => <span key={l} className="insp-kw">{getCardSkillLabel(l)}</span>)}{getCardSkillText(card, i)}</p>)}
        {card.support && <p><span className="insp-kw">{tr('common.support')}</span><span className="insp-kw">{getCardSupportTiming(card.support.timing)}</span>{getCardSupportText(card)}</p>}
      </div>}
      {children}
    </div>
  );
}

function PvpSheet({ deck, decks, format, ruleset, onSelectDeck, cosmetics, onChangeFormat, pvp, authUser, initialCode, onOpenLeaderboard, onQuickMatch, onJoinRoom, onCancel, onClose }:
  { deck: StarterDeck; decks: StarterDeck[]; format: DeckFormat; ruleset: Ruleset; onSelectDeck: (you: string) => void; cosmetics: Cosmetics; onChangeFormat: () => void; pvp: PvpSession; authUser: AuthUser | null; initialCode?: string | null; onOpenLeaderboard: () => void; onQuickMatch: (name: string, ruleset: Ruleset, targetQueueId?: string) => void; onJoinRoom: (code: string, name: string, ruleset: Ruleset) => void; onCancel: () => void; onClose: () => void }) {
  const name = authUser?.username ?? loadPlayerName();
  const [code, setCode] = useState(() => initialCode ?? '');
  const [pickDeck, setPickDeck] = useState(false);
  const pool = decks.filter((d) => inFormat(d, format));
  const deckOk = inFormat(deck, format);
  // Active deck must match the chosen Format: switch to the first match, or block play.
  useEffect(() => { if (!deckOk && pool[0]) onSelectDeck(pool[0].key); }, [format, deck.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const [creating, setCreating] = useState(false);
  const [localErr, setLocalErr] = useState<string | null>(null);
  const [copied, setCopied] = useState<'link' | 'code' | null>(null);
  const configured = isPvpConfigured();
  const busy = pvp.status === 'queuing' || pvp.status === 'waiting_room' || pvp.status === 'connecting' || creating;
  const err = localErr ?? pvp.error;
  const [queues, setQueues] = useState<OpenQueue[]>([]);
  const [live, setLive] = useState<{ queued: number | null; online: number | null }>({ queued: null, online: null });
  const idle = configured && pvp.status === 'idle' && !creating;
  const refreshQueues = () => { void fetchLobby().then((l) => { setQueues(l.queues); setLive({ queued: l.queuedCount, online: l.onlineCount }); }); };
  // Live Open Queues: poll every 4s only while this modal is idle (paused while searching / in a room).
  useEffect(() => {
    if (!idle) return;
    refreshQueues();
    const t = window.setInterval(refreshQueues, 4000);
    return () => window.clearInterval(t);
  }, [idle]); // eslint-disable-line react-hooks/exhaustive-deps
  const rsShort = (r: Ruleset) => (r === 'jumpfesta27' ? "JF '27" : "GC '26");


  const copyText = (text: string, kind: 'link' | 'code') => {
    void navigator.clipboard?.writeText(text).then(() => { setCopied(kind); setTimeout(() => setCopied((c) => (c === kind ? null : c)), 1800); }).catch(() => {});
  };
  const handleCreate = async () => {
    if (!deckOk) return;
    setLocalErr(null);
    setCreating(true);
    try {
      const roomCode = await createPrivateRoom();
      onJoinRoom(roomCode, name, ruleset);
    } catch (e) {
      setLocalErr(e instanceof Error ? e.message : tr('pvp.couldNotCreate'));
    } finally {
      setCreating(false);
    }
  };
  const handleJoin = () => {
    if (!deckOk) return;
    setLocalErr(null);
    const clean = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (clean.length !== 4) { setLocalErr(tr('pvp.enterCode')); return; }
    onJoinRoom(clean, name, ruleset);
  };

  return (
    <div className="scrim hm-scrim" onClick={onClose}>
      <div className="hm-sheet pvp-sheet" role="dialog" aria-label={tr('home.onlinePvp')} onClick={(e) => e.stopPropagation()}>
        <SheetHead title={<span className="pvp-head-title">{tr('home.onlinePvp')}{configured && live.queued !== null && (
          <span className="pvp-live" role="status"><i aria-hidden="true" />{live.online !== null ? tr('pvp.online', { n: live.online }) : ''}{live.queued}  {tr('pvp.inQueue')}</span>
        )}</span>} onClose={onClose} />
        <FormatSummary format={format} ruleset={ruleset} onClick={onChangeFormat} />
        <button type="button" className="hm-kv fr-deck" onClick={() => setPickDeck(true)} aria-label={tr('pvp.yourDeckAria')}>
          <span>{tr('pvp.yourDeck')}</span>
          <b>{deckOk ? deck.name + ' · ' + fmt(deck.format) : noDeckMsg(format)}<em>{tr('common.change')}</em></b>
        </button>
        {!deckOk && <p className="fr-empty" role="status">{noDeckMsg(format)}{tr('format.buildOrChange')}</p>}
        <button type="button" className="hm-kv fr-deck pvp-acct" onClick={onOpenLeaderboard} aria-label={tr('pvp.rankingsAria')}>
          <span>{tr('common.account')}</span>
          <b><span className={authUser?.role === 'admin' ? 'dev-gold-name' : undefined}>@{name}</span>{authUser ? ` · ELO ${authUser.elo}` : ''}<em>{tr('pvp.rankings')}</em></b>
        </button>

        {!configured && (
          <p className="pvp-notice" role="status">{tr('pvp.notConnected')} <code>VITE_PVP_SERVER_URL</code>  {tr('pvp.notConnected2')}</p>
        )}
        {err && <p className="pvp-err" role="alert">{err}</p>}

        {pvp.status === 'queuing' ? (
          <div className="pvp-card pvp-active">
            <b>{tr('pvp.searching')}</b>
            <small>{fmt(deck.format)} · {ruleset === 'jumpfesta27' ? "Jump Festa '27" : "GenCon '26"} · {pvp.waiting}  {tr('pvp.inQueue')}</small>
            <button type="button" className="btn ghost" onClick={onCancel}>{tr('pvp.cancelSearch')}</button>
          </div>
        ) : pvp.status === 'waiting_room' && pvp.roomCode ? (
          <div className="pvp-card pvp-active">
            <small>{tr('pvp.roomCodeTap')}</small>
            <button type="button" className="pvp-code-big" onClick={() => copyText(pvp.roomCode!, 'code')} aria-label={tr('pvp.copyRoomAria', { code: pvp.roomCode ?? '' })}>
              {pvp.roomCode}
              <span>{copied === 'code' ? <><CheckIcon /> {tr('common.copied')}</> : <><CopyIcon />  {tr('common.copy')}</>}</span>
            </button>
            <button type="button" className="btn" onClick={() => copyText(inviteUrl(pvp.roomCode!), 'link')}>
              {copied === 'link' ? <><CheckIcon />  {tr('pvp.inviteCopied')}</> : <><CopyIcon />  {tr('common.copyInvite')}</>}
            </button>
            <small>{tr('pvp.waitingJoin')}</small>
            <button type="button" className="btn ghost" onClick={onCancel}>{tr('pvp.cancelRoom')}</button>
          </div>
        ) : (
          <>
            <div className="pvp-card">
              <div className="pvp-card-head"><b>{tr('pvp.randomBattle')}</b><small>{tr('pvp.quickMatch')} {fmtName(format)} · {rsShort(ruleset)}</small></div>
              <button type="button" className="btn" disabled={!configured || busy || !deckOk} onClick={() => { if (!deckOk) return; setLocalErr(null); onQuickMatch(name, ruleset); }}>
                <GlobeIcon /> {pvp.status === 'connecting' ? tr('pvp.connecting') : tr('pvp.findMatch')}
              </button>
            </div>

            <div className="pvp-card pvp-queues">
              <div className="pvp-card-head">
                <b>{tr('pvp.openQueues')}</b>
                <span className="pvp-q-tools">
                  <small>{queues.length}  {tr('pvp.waiting')}</small>
                  <button type="button" className="pvp-q-refresh" onClick={refreshQueues} disabled={!configured} aria-label={tr('pvp.refreshQueues')}><RefreshIcon /></button>
                </span>
              </div>
              {queues.length === 0 ? (
                <p className="pvp-q-empty">{tr('pvp.noQueues')}</p>
              ) : queues.map((q) => {
                const match = deckOk && (q.format === 'classic' ? 'classic' : 'standard') === format && q.rulings === ruleset;
                return (
                  <div key={q.id} className={'pvp-q-row' + (match ? '' : ' off')}>
                    <div className="pvp-q-who">
                      <b className={q.isDev || q.role === 'admin' ? 'dev-gold-name' : undefined}>@{q.username}</b>
                      <small>ELO {q.elo}</small>
                    </div>
                    <span className="pvp-q-badge">{q.format === 'classic' ? tr('format.classic') : tr('format.vanilla')} · {rsShort(q.rulings)}</span>
                    {match ? (
                      <button type="button" className="btn pvp-q-join" disabled={busy} onClick={() => { setLocalErr(null); onQuickMatch(name, ruleset, q.id); }}>{tr('pvp.join')}</button>
                    ) : (
                      <span className="pvp-q-mismatch" title={tr('pvp.needsMatch')}>{tr('pvp.noMatch')}</span>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="pvp-card">
              <div className="pvp-card-head"><b>{tr('pvp.privateRoom')}</b><small>{tr('pvp.privateHint')}</small></div>
              <button type="button" className="btn ghost" disabled={!configured || busy || !deckOk} onClick={handleCreate}>
                {creating ? tr('pvp.creatingRoom') : tr('pvp.createRoom')}
              </button>
              <div className="pvp-join-row">
                <input className="pvp-input pvp-code-in" type="text" maxLength={4} value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4))}
                  placeholder={tr('pvp.codePlaceholder')} aria-label={tr('pvp.codeAria')} disabled={!configured || busy || !deckOk} onKeyDown={(e) => { if (e.key === 'Enter') handleJoin(); }} />
                <button type="button" className="btn" disabled={!configured || busy || !deckOk || code.length !== 4} onClick={handleJoin}>{tr('pvp.join')}</button>
              </div>
            </div>
          </>
        )}
      </div>
      {pickDeck && (
        <div className="scrim hm-scrim solo-sub" onClick={() => setPickDeck(false)}>
          <div className="hm-sheet" role="dialog" aria-label={tr('setup.chooseDeck')} onClick={(e) => e.stopPropagation()}>
            <SheetHead title={tr('setup.chooseDeck')} onClose={() => setPickDeck(false)} />
            <div className="hm-scroll solo-pick">
              <DeckPicker decks={pool} only={format} label={tr('setup.yourDeckLabel')} value={deck.key} cosmetics={cosmetics} onPick={(k) => { onSelectDeck(k); setPickDeck(false); }} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

type NewsTab = 'all' | 'events' | 'news';
const newsDate = (iso: string | null | undefined) => { const d = iso ? new Date(iso) : null; return d && !Number.isNaN(d.getTime()) ? (d.getMonth() + 1) + '/' + d.getDate() + '/' + d.getFullYear() : ''; };

/** Centered News & Announcements pop-up: All / Events / News tabs with framed text-only entry cards (no pictures). */
function NewsModal({ news, posts = [], winLive, events, onOpenWin, onOpenEvent, onOpenInvite, onClose }: {
  news: NewsAnnouncement | null | undefined; posts?: NewsPost[]; winLive: boolean; events: GameEvent[];
  onOpenWin: () => void; onOpenEvent: (ev: GameEvent) => void; onOpenInvite: () => void; onClose: () => void;
}) {
  const [tab, setTab] = useState<NewsTab>('all');
  const [openNews, setOpenNews] = useState(false);
  const [openPostIds, setOpenPostIds] = useState<Record<string, boolean>>({});
  const sortedPosts = [...posts].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || (b.createdAt > a.createdAt ? 1 : -1));
  const latestPatch = posts.reduce<NewsPost | undefined>((latest, p) => p.category === 'patch' && (!latest || p.createdAt > latest.createdAt) ? p : latest, undefined);
  const legacyIsPatch = news?.tag === 'PATCH NOTES';
  const legacyIsLatest = Boolean(legacyIsPatch && news && (!latestPatch || news.updatedAt > latestPatch.createdAt));
  const visiblePosts = tab === 'all'
    ? sortedPosts.filter((p) => p.category !== 'patch' || (!legacyIsLatest && p.id === latestPatch?.id))
    : sortedPosts;
  const eventCount = (winLive ? 1 : 0) + events.length + 1; // + ongoing Invite Rewards
  const showEvents = tab !== 'news';
  const showNews = tab !== 'events' && (Boolean(news) || sortedPosts.length > 0);
  const empty = tab === 'news' && !showNews;
  return (
    <div className="scrim hm-scrim" onClick={onClose}>
      <div className="hm-sheet news-hub" role="dialog" aria-modal="true" aria-label={tr('home.news')} onClick={(e) => e.stopPropagation()}>
        <SheetHead title={tr('home.news')} onClose={onClose} />
        <div className="nh-tabs" role="tablist" aria-label={tr('news.categories')} style={{ '--nh-i': tab === 'all' ? 0 : tab === 'events' ? 1 : 2 } as React.CSSProperties}>
          <span className="nh-glide" aria-hidden="true" />
          {([['all', tr('common.all')], ['events', tr('news.events')], ['news', tr('news.news')]] as const).map(([k, label]) => (
            <button type="button" role="tab" key={k} aria-selected={tab === k} className={'nh-tab' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}>
              {label}
              {k === 'events' && eventCount > 0 && <i className="nh-dot" aria-label={eventCount + ' live'} />}
            </button>
          ))}
        </div>
        <div className="nh-feed">
        <div className="nh-list" key={tab}>
          {showEvents && winLive && (
            <button type="button" className="nh-card live" onClick={onOpenWin}>
              <span className="nh-top"><span className="nh-badge ev">{tr('news.event')}</span><b>{tr('news.winEventTitle')}</b></span>
              <span className="nh-body">{tr('news.winEventBody')}</span>
              <span className="nh-foot"><small>{tr('news.liveNow')}</small><em>{tr('news.checkProgress')}</em></span>
            </button>
          )}
          {showEvents && events.map((ev) => (
            <button type="button" key={ev.id} className="nh-card live" onClick={() => onOpenEvent(ev)}>
              <span className="nh-top"><span className="nh-badge ev">{tr('news.event')}</span><b>{ev.title}</b></span>
              <span className="nh-body">{ev.description?.trim() || tr('news.earn', { cond: conditionSummary(ev), reward: ev.rewardLabel || tr('news.eventReward') }) + '.'}</span>
              <span className="nh-foot"><small>{ev.endsAt ? tr('news.liveEnds', { date: newsDate(ev.endsAt) }) : tr('news.liveNow')}</small><em>{tr('news.viewEvent')}</em></span>
            </button>
          ))}
          {showEvents && (
            <button type="button" className="nh-card live" onClick={onOpenInvite}>
              <span className="nh-top"><span className="nh-badge ev">{tr('news.event')}</span><b>{tr('news.inviteTitle')}</b></span>
              <span className="nh-body">{tr('news.inviteBody')}</span>
              <span className="nh-foot"><small>{tr('news.ongoing')}</small><em>{tr('news.viewRewards')}</em></span>
            </button>
          )}
          {showNews && visiblePosts.map((p) => {
            const isOpen = Boolean(openPostIds[p.id]);
            const catLabel = p.category === 'patch' ? 'PATCH' : p.category.toUpperCase();
            return (
              <button type="button" key={p.id} className={'nh-card' + (p.pinned ? ' live' : '')} aria-expanded={isOpen} onClick={() => setOpenPostIds((prev) => ({ ...prev, [p.id]: !prev[p.id] }))}>
                <span className="nh-top">
                  <span className={'nh-badge' + (p.category === 'event' ? ' ev' : '')}>{p.pinned ? tr('news.pinned') : ''}{catLabel}</span>
                  <b>{p.title}</b>
                </span>
                <span className={'nh-body' + (isOpen ? '' : ' clamp')}>{p.body}</span>
                <span className="nh-foot"><small>{newsDate(p.createdAt)}</small>{p.body.length > 140 && <em className="muted">{isOpen ? tr('news.showLess') : tr('news.readMore')}</em>}</span>
              </button>
            );
          })}
          {showNews && news && (tab !== 'all' || !legacyIsPatch || legacyIsLatest) && (
            <button type="button" className="nh-card" aria-expanded={openNews} onClick={() => setOpenNews((o) => !o)}>
              <span className="nh-top"><span className="nh-badge">{news.tag || 'NEWS'}</span><b>{news.title}</b></span>
              <span className={'nh-body' + (openNews ? '' : ' clamp')}>{news.body}</span>
              <span className="nh-foot"><small>{newsDate(news.updatedAt)}</small>{news.body.length > 140 && <em className="muted">{openNews ? tr('news.showLess') : tr('news.readMore')}</em>}</span>
            </button>
          )}
          {empty && <p className="nh-empty">{tr('news.empty')}</p>}
        </div>
        </div>
        <button type="button" className="nh-close" onClick={onClose}>{tr('common.close')}</button>
      </div>
    </div>
  );
}

function PwaInstallModal({ installEvt, onSnooze, onDismissForever }: { installEvt: { prompt: () => Promise<void> } | null; onSnooze: () => void; onDismissForever: () => void }) {
  const isIos = /iPad|iPhone|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const handleInstall = async () => {
    if (!installEvt) return;
    try { await installEvt.prompt(); } catch { /* dismissed */ }
    onSnooze();
  };
  return (
    <div className="scrim hm-scrim" onClick={onSnooze}>
      <div className="hm-sheet pwa-sheet" role="dialog" aria-modal="true" aria-label={tr('pwa.aria')} onClick={(e) => e.stopPropagation()}>
        <SheetHead title={<span className="solo-head-title"><PhoneAppIcon />{tr('pwa.title')}</span>} onClose={onSnooze} />
        <p className="pwa-lead">{tr('pwa.body')}</p>
        {installEvt ? (
          <button type="button" className="btn" onClick={() => void handleInstall()}><PhoneAppIcon />{tr('settings.installApp')}</button>
        ) : isIos ? (
          <ol className="pwa-steps">
            <li><span className="pwa-num">1</span><span>{tr('pwa.tapThe')} <b>{tr('pwa.share')}</b>  {tr('pwa.button')} <span className="pwa-ico-pill"><ShareIcon /></span>  {tr('pwa.inSafari')}</span></li>
            <li><span className="pwa-num">2</span><span>{tr('pwa.scrollTap')} <b>{tr('pwa.addHome')}</b></span></li>
          </ol>
        ) : (
          <ol className="pwa-steps">
            <li><span className="pwa-num">1</span><span>{tr('pwa.openMenu')}<b>⋮</b>  {tr('pwa.or')} <b>{tr('pwa.share')}</b>)</span></li>
            <li><span className="pwa-num">2</span><span>{tr('pwa.tap')} <b>{tr('pwa.installApp')}</b>  {tr('pwa.or')} <b>{tr('pwa.addHome')}</b></span></li>
          </ol>
        )}
        <div className="pwa-acts">
          <button type="button" className="btn" onClick={onSnooze}>{tr('common.gotIt')}</button>
          <button type="button" className="btn ghost" onClick={onDismissForever}>{tr('pwa.dontShow')}</button>
        </div>
      </div>
    </div>
  );
}

const BUG_CATS = [['Gameplay / Rules', 'bug.gameplay'], ['Visual / Holo', 'bug.visual'], ['Online PvP', 'home.onlinePvp'], ['Account / Deck', 'bug.accountDeck'], ['Other', 'bug.other']] as const;

function BugReportModal({ authUser, screen, onClose }: { authUser: AuthUser | null; screen: string; onClose: () => void }) {
  const [category, setCategory] = useState<string>(BUG_CATS[0][0]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const isStandalone = window.matchMedia?.('(display-mode: standalone)').matches || Boolean((navigator as unknown as { standalone?: boolean }).standalone);
  const contextStr = `screen=${screen} · ${window.innerWidth}x${window.innerHeight} · ${isStandalone ? 'pwa' : 'browser'} · ${navigator.userAgent.slice(0, 140)}`;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (message.trim().length < 3) { setErr(tr('bug.describe')); return; }
    setBusy(true); setErr(null);
    try {
      await apiFetch('/api/bugs', {
        method: 'POST',
        body: JSON.stringify({ category, message: message.trim(), context: contextStr }),
      });
      setSent(true);
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : tr('bug.sendFailed'));
    } finally { setBusy(false); }
  };

  return (
    <div className="scrim hm-scrim" onClick={onClose}>
      <div className="hm-sheet bug-sheet" role="dialog" aria-modal="true" aria-label={tr('home.reportBug')} onClick={(e) => e.stopPropagation()}>
        <SheetHead title={<span className="solo-head-title"><BugIcon />{tr('home.reportBug')}</span>} onClose={onClose} />
        {sent ? (
          <div className="bug-done">
            <span className="bug-check"><CheckIcon /></span>
            <b>{tr('bug.sent')}</b>
            <p className="hm-note">{tr('bug.thanks')}</p>
            <button type="button" className="btn" onClick={onClose}>{tr('common.done')}</button>
          </div>
        ) : (
          <form className="bug-form" onSubmit={submit}>
            <label>{tr('bug.category')}</label>
            <div className="hm-chips">
              {BUG_CATS.map(([c, key]) => (
                <button key={c} type="button" className={'hm-chip ' + (category === c ? 'on' : '')} onClick={() => setCategory(c)}>{tr(key)}</button>
              ))}
            </div>
            <label htmlFor="bug-msg">{tr('bug.whatHappened')}</label>
            <textarea id="bug-msg" className="pvp-input adm-textarea" rows={4} maxLength={1500} value={message} onChange={(e) => setMessage(e.target.value)} placeholder={tr('bug.placeholder')} />
            <p className="hm-note bug-ctx">{tr('bug.autoAttached')} {authUser ? '@' + authUser.username : tr('bug.guest')} · {window.innerWidth}×{window.innerHeight} · {isStandalone ? tr('bug.webApp') : tr('bug.browser')}</p>
            {err && <p className="pvp-err" role="alert">{err}</p>}
            <button type="submit" className="btn" disabled={busy || message.trim().length < 3}>{busy ? tr('bug.sending') : tr('bug.submit')}</button>
          </form>
        )}
      </div>
    </div>
  );
}

function SupportModal({ isAdmin, onOpenAdmin, onClose }: { isAdmin: boolean; onOpenAdmin: () => void; onClose: () => void }) {
  return (
    <div className="scrim hm-scrim" onClick={onClose}>
      <div className="hm-sheet support-sheet" role="dialog" aria-modal="true" aria-label={tr('settings.supportProject')} onClick={(e) => e.stopPropagation()}>
        <SheetHead title={<span className="solo-head-title"><HeartIcon />{tr('settings.supportProject')}</span>} onClose={onClose} />
        <p className="pwa-lead">{tr('support.body')}</p>
        {isAdmin && (
          <p className="auth-prompt">Admin tip: paste your Ko-fi, Buy Me a Coffee, or PayPal URL in <b>Admin Portal → Site</b> to activate direct donations globally.</p>
        )}
        <div className="pwa-acts">
          {isAdmin && <button type="button" className="btn" onClick={onOpenAdmin}>Open Admin → Site</button>}
          <button type="button" className={isAdmin ? 'btn ghost' : 'btn'} onClick={onClose}>{tr('common.close')}</button>
        </div>
      </div>
    </div>
  );
}
