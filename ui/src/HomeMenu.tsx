import { tutorialDone, markTutorialDone } from './TutorialOverlay';
import { ArtImg, getProtectedArt } from './components/ProtectedArtCanvas';
import { lazy, Suspense, useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { CARDS, DECK_CARDS, LEADERS, getCardForRuleset, requireCard, JUMP_FESTA_27_SCAN_SET, JUMP_FESTA_27_CHANGED_SET, type CardData, type Ruleset } from '../../data/cards';
import { FORMATS, type AiDifficulty } from '../../engine';
import { loadSfx, setSfx, sfxVolume, setSfxVolume, loadAutoPass, saveAutoPass, loadCallouts, saveCallouts, loadAiDiff, saveAiDiff, fastDuel, saveFastDuel, loadFx, setFx, resetGameSettings } from './lib/sfx';
import { type StarterDeck } from '../../data/starter-decks';
import { allDecks, isCustomKey, newDeckKey, validateDeck, deckCount, type CustomDeck } from './lib/decks';
import { chaseTier, chaseFoil } from './RarityDemo';
import { NarutoHoloCard } from './components/NarutoHoloCard';
import { SheetHead, EmblemIcon, SettingsIcon, SwordsIcon, PvpClashIcon, LayersIcon, GridIcon, ScrollIcon, PencilIcon, ChevronLeftIcon, ChevronRightIcon, ChevronDownIcon, RefreshIcon, XLogoIcon, GitHubIcon, PlusIcon, CloseIcon, GlobeIcon, CopyIcon, CheckIcon, UserIcon, ShieldIcon, AlertIcon, BugIcon, NewsIcon, HeartIcon, KofiIcon, ShareIcon, PhoneAppIcon } from './components/Icons';
import { AuthSheet } from './components/AuthSheet';
import { EventRewardModal, eventLaunchKey, eventUnlockKey } from './components/EventRewardModal';
import { conditionSummary, evaluateEventProgress, getLiveEvents, getLockedEventRewards, loadLiveEvents, rewardKey, subscribeEvents, type GameEvent, type LockedReward } from './lib/events';
import { WinRewardModal, winRewardLaunchKey, winRewardSeenKey, type WinRewardId } from './components/WinRewardModal';
const AdminPortal = lazy(() => import('./components/AdminPortal').then((m) => ({ default: m.AdminPortal })));
import { apiFetch, deleteAccount, fetchCurrentUser, canUseAltLeaders, canUseGoldLeaders, canUseCustomNaruto, canUseCustomSasuke, copyText, inviteLink, type AuthUser } from './lib/auth';
import { checkAccessRule, getSiteData, getCardDisplayName, getCardOverride, refreshSiteData, resolveCardOverride, subscribeSiteData, type AccessRule, type NewsAnnouncement, type NewsPost, type PublicSiteData } from './lib/siteConfig';
import { isPvpConfigured, loadPlayerName, savePlayerName, inviteUrl, createPrivateRoom, fetchLobby, type OpenQueue, type PvpSession } from './lib/pvp';
import { artOf, rulesetArtId, skinColor, summonArt, sleeveArt, sleeveName, deckCoverArt, deckCosmetics, setDeckCosmetics, getAllSleeves, getCustomAssets, getCustomCovers, assetDisplayName, isSummonCover, SUMMON_ALTS, CARD_SKIN_OPTIONS, getAltArt, getAltArts, PLAYMATS, useCustomCards, UNRELEASED_CARDS, WIN_REWARD_LEADER_SKINS, resolveUnreleasedCard, ALT_LEADER_SKINS, LEADER_ALT_BASE, isGoldHoloId, isDevOnlySkin, CUSTOM_ALT_LEADER_SKINS, type Cosmetics } from './lib/art';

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
const fmtName = (f: DeckFormat) => (f === 'standard' ? 'Vanilla' : 'Classic');
const rsName = (r: Ruleset) => (r === 'jumpfesta27' ? "Jump Festa '27" : "GenCon '26");
/** 30-card decks play only Classic, 50-card decks play only Vanilla. */
const inFormat = (d: StarterDeck, f: DeckFormat) => d.format === f && deckCount(d) === (f === 'classic' ? 30 : 50);
const noDeckMsg = (f: DeckFormat) => 'No ' + (f === 'classic' ? '30-card Classic' : '50-card Vanilla') + ' decks';
const isFoil = (c: CardData) => c.type === 'ex_character' || ['L', 'SR', 'R'].includes(c.rarity ?? '');
const fmt = (f: string) => (f === 'standard' ? 'Vanilla · 50' : 'Classic · 30');
const Icon = ({ n, className }: { n: 'emblem' | 'gear' | 'duel'; className?: string }) => {
  const C = { emblem: EmblemIcon, gear: SettingsIcon, duel: SwordsIcon }[n];
  return <C className={className ?? 'hm-ico'} />;
};
const TileIcon = ({ v }: { v: 'decks' | 'gallery' }) => {
  const C = { decks: LayersIcon, gallery: GridIcon, rules: ScrollIcon }[v];
  return <C />;
};

export function HomeMenu({ customDecks, onCustomDecks, setup, canResume, cosmetics, onCosmetics, onStart, onResume, onSelectDeck, pvp, initialRoomCode, onPvpQuickMatch, onPvpJoinRoom, onPvpCancel, authUser, onAuthUser, siteData }:
  { customDecks: CustomDeck[]; onCustomDecks: (d: CustomDeck[]) => void; setup: DuelSetup; onSelectDeck: (you: string) => void; canResume: boolean; cosmetics: Cosmetics; onCosmetics: (c: Cosmetics) => void; onStart: (o: DuelSetup) => void; onResume: () => void;
    pvp: PvpSession; initialRoomCode?: string | null; onPvpQuickMatch: (name: string, ruleset: Ruleset, targetQueueId?: string) => void; onPvpJoinRoom: (code: string, name: string, ruleset: Ruleset) => void; onPvpCancel: () => void;
    authUser: AuthUser | null; onAuthUser: (u: AuthUser | null) => void; siteData: PublicSiteData }) {
  const [view, setView] = useState<View>('main');
  const [modal, setModal] = useState<'setup' | 'prebattle' | 'settings' | 'rules' | 'swap' | 'pvp' | 'auth' | 'news' | 'pwa' | 'bug' | 'support' | 'welcome' | 'refPromo' | 'inviteRemind' | 'tutorial' | null>(initialRoomCode ? (authUser ? 'prebattle' : 'auth') : null);
  const [battleMode, setBattleMode] = useState<'setup' | 'pvp'>('pvp');
  const [battleFormat, setBattleFormat] = useState<DeckFormat>(loadFormat);
  const [battleRuleset, setBattleRuleset] = useState<Ruleset>(loadRuleset);
  const [preFromBattle, setPreFromBattle] = useState(false);
  const [authPrompt, setAuthPrompt] = useState<string | null>(initialRoomCode && !authUser ? 'Sign in or create a free account to join room ' + initialRoomCode + ' — Solo Duel is always open for guests.' : null);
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

  // Auto-pop first-login Welcome first, then unread News, then Add to Home Screen once if not standalone/dismissed
  useEffect(() => {
    if (view !== 'main' || modal !== null || showAdmin) return;
    if (!tutorialDone()) { setModal('tutorial'); return; }
    if (needsWelcome) {
      setModal('welcome');
      return;
    }
    if (needsRefPromo) { // referral Leader rewards promo: after Welcome, before News / Add to Home Screen (admin included)
      setModal('refPromo');
      return;
    }
    if (hasUnreadNews) {
      setModal('news');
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
        setModal((cur) => (cur === null ? 'pwa' : cur));
      }, 450);
      return () => window.clearTimeout(t);
    }
  }, [view, modal, showAdmin, needsWelcome, needsRefPromo, hasUnreadNews]);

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
    if (unseenReward && view === 'main' && modal === null && !showAdmin && !winReward && tutorialDone()) { setWinRewardLaunch(unseenReward.launch); setWinReward(unseenReward.id); }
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
    if (unseenEvent && view === 'main' && modal === null && !showAdmin && !winReward && !eventPopup && tutorialDone()) setEventPopup(unseenEvent);
  }, [unseenEventKey, view, modal, showAdmin, winReward]); // eslint-disable-line react-hooks/exhaustive-deps

  // Invite Rewards reminder: gentle, per-user cadence (every 3 days on Home, or 24h+ after a finished duel), never on top of another pop-up.
  const inviteGate = useRef(false);
  inviteGate.current = view === 'main' && modal === null && !showAdmin && !winReward && !eventPopup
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
      if (!inviteGate.current || pwaPending() || !due()) return;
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
      setAuthPrompt('Sign in or create a free account to play Online PvP — Solo Duel is always open for guests.');
      setPendingPvp(true);
      setModal('auth');
      return;
    }
    setBattleMode('pvp'); setPreFromBattle(false);
    setModal('prebattle');
  };
  const [inspect, setInspect] = useState<{ card: CardData; art: string } | null>(null);
  const [coverFor, setCoverFor] = useState<string | null>(null);
  const [editing, setEditing] = useState<CustomDeck | null>(null);
  inviteGate.current = inviteGate.current && !coverFor && !inspect && !editing;
  const DECKS = allDecks(customDecks);
  const PLAYABLE = allDecks(customDecks.filter((d) => validateDeck(d).ok));
  const deck = DECKS.find((d) => d.key === setup.you) ?? DECKS[0];
  const leader = requireCard(deck.leaderId);

  return (
    <div className="app"><main className={'frame home' + (view === 'main' ? ' lobby' : '') + ' lc-' + (leader.color ?? 'red')}>
      {view === 'main' ? <>
        <svg className="hm-seal" viewBox="0 0 200 200" fill="none" stroke="currentColor" strokeWidth="1" aria-hidden="true">
          <circle cx="100" cy="100" r="96" /><circle cx="100" cy="100" r="86" strokeDasharray="3 5" /><circle cx="100" cy="100" r="62" />
          <circle cx="100" cy="100" r="30" /><path d="M100 4v192M4 100h192M32 32l136 136M168 32L32 168" opacity=".5" />
          <path d="M100 14l74 43v86l-74 43-74-43V57z" /><path d="M100 38l54 31v62l-54 31-54-31V69z" strokeDasharray="6 4" />
        </svg>
        <header className="hm-head">
          <div className="hm-hud-left">
            <button type="button" className={'hm-acct' + (authUser ? ' on' : '')} onClick={() => { setAuthPrompt(null); setPendingPvp(false); setModal('auth'); }} aria-label={authUser ? 'Account (@' + authUser.username + ')' : 'Sign In'}>
              <UserIcon />
              {!authUser && <span>Sign In</span>}
            </button>
            {authUser?.role === 'admin' && (
              <button type="button" className="hm-admin-ico" aria-label="Admin Portal" title="Admin Portal" onClick={() => setShowAdmin(true)}><ShieldIcon /></button>
            )}
          </div>
          <img className="hm-logo" src={import.meta.env.BASE_URL + 'assets/ntcgo-logo.png'} alt="NARUTO CARD GAME" />
          <div className="hm-hud-right">
            <button type="button" className="hm-reload" aria-label="Reload app" title="Reload" onClick={() => window.location.reload()}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                <polyline points="21 3 21 9 15 9" />
              </svg>
            </button>
            <button type="button" className="hm-gear" aria-label="Settings" onClick={() => setModal('settings')}><Icon n="gear" /></button>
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
            <small><i className="hm-dot" />{leader.color} Leader</small>
            <h2>{getCardDisplayName(leader)}</h2>
            <p>{deck.name} <em>· {fmt(deck.format)}</em></p>
            <div className="hm-hero-acts">
              <button type="button" className="hm-swap" aria-label="Swap active deck" onClick={() => setModal('swap')}>Swap <ChevronRightIcon /></button>
              <button type="button" className="hm-swap hm-hero-edit" aria-label={'Customize deck ' + deck.name} onClick={() => setCoverFor(deck.key)}><PencilIcon />Customize</button>
            </div>
          </div>
        <div className="hm-cta">
          <div className="hm-cta-row">
            <button type="button" className="hm-solo" onClick={() => { setBattleMode('setup'); setPreFromBattle(false); setModal('prebattle'); }}><Icon n="duel" /><span>Solo Duel</span><ChevronRightIcon className="hm-chev" /></button>
            <button type="button" className="hm-pvp" onClick={openPvp}><PvpClashIcon className="hm-ico" /><span>Online PvP</span><ChevronRightIcon className="hm-chev" /></button>
          </div>
          {canResume && <button type="button" className="hm-resume" onClick={onResume}><ChevronRightIcon /> Resume Duel · Turn in progress</button>}
        </div>
        <nav className="hm-grid" aria-label="Menu">
          <button type="button" className={'hm-tile t-news' + (hasUnreadNews ? ' unread' : '')} onClick={() => setModal('news')}>
            <span className="hm-badge"><NewsIcon /></span>
            <b>News &amp; Announcements</b>
            <ChevronRightIcon className="hm-chev" />
          </button>
          {([['decks', 'Deck Builder'], ['gallery', 'Card Gallery']] as const).map(([v, t]) => (
            <button type="button" key={v} className={'hm-tile t-' + v} onClick={() => setView(v)}>
              <span className="hm-badge"><TileIcon v={v} /></span>
              <b>{t}</b>
              <ChevronRightIcon className="hm-chev" />
            </button>
          ))}
          <button type="button" className="hm-tile hm-tab" onClick={() => setModal('rules')}>
            <span className="hm-badge"><ScrollIcon /></span><b>How to Play / Rules</b>
          </button>
          <button type="button" className="hm-tile hm-tab" onClick={() => setModal('settings')}>
            <span className="hm-badge"><SettingsIcon /></span><b>Settings</b>
          </button>
          <a className="hm-tile hm-tab" href={siteData.config.x_url || 'https://x.com/NarutoTCGOnline'} target="_blank" rel="noopener noreferrer" aria-label="Socials: Naruto TCG Online on X">
            <span className="hm-badge"><XLogoIcon /></span><b>Socials</b>
          </a>
          {donationUrl ? (
            <a className="hm-tile hm-tab t-donate" href={donationUrl} target="_blank" rel="noopener noreferrer">
              <span className="hm-badge"><KofiIcon /></span><b>Donate</b>
            </a>
          ) : (
            <button type="button" className="hm-tile hm-tab t-donate" onClick={() => setModal('support')}>
              <span className="hm-badge"><KofiIcon /></span><b>Donate</b>
            </button>
          )}
          <button type="button" className="hm-tile hm-tab" onClick={() => setModal('bug')}>
            <span className="hm-badge"><BugIcon /></span><b>Report a Bug</b>
          </button>
          <a className="hm-tile hm-tab" href={siteData.config.github_url || 'https://github.com/D15ASTER/naruto-tcg-online'} target="_blank" rel="noopener noreferrer" aria-label="Source code on GitHub">
            <span className="hm-badge"><GitHubIcon /></span><b>GitHub</b>
          </a>
        </nav>
        <footer className="hm-foot">
          {siteData.config.site_tagline && <p className="hm-tagline">{siteData.config.site_tagline}</p>}
          <a className="hm-privacy" href="/privacy">Privacy Policy</a>
          <p className="hm-legal">Unofficial fan-made simulator. Not affiliated with Bandai, Masashi Kishimoto, Shueisha, TV Tokyo, or Studio Pierrot. All rights belong to their respective owners.</p>
        </footer>
        </div>
      </> : <>
        <header className="hm-head sub">
          <button type="button" className="hm-back" onClick={() => (view === 'decks' && editing ? setEditing(null) : setView('main'))}><ChevronLeftIcon />{view === 'decks' && editing ? 'Decks' : 'Home'}</button>
          <h1>{view === 'decks' && editing ? 'Deck Editor' : { decks: 'Deck Builder', gallery: 'Card Gallery' }[view]}</h1>
        </header>
        <div className="hm-scroll">
          {view === 'decks' && (editing
            ? <DeckEditor deck={editing} onCancel={() => setEditing(null)} onSave={(d) => { onCustomDecks(customDecks.some((x) => x.key === d.key) ? customDecks.map((x) => (x.key === d.key ? d : x)) : [...customDecks, d]); setEditing(null); }} />
            : <DeckBuilder decks={DECKS} cosmetics={cosmetics} onEditCover={setCoverFor} onEdit={setEditing}
                onDuplicate={(d) => setEditing({ ...d, key: newDeckKey(), name: d.name + ' Copy', counts: { ...d.counts }, chakraIds: [...d.chakraIds] })} onNew={() => setEditing({ key: newDeckKey(), name: 'New Deck', format: 'standard', leaderId: 'N-001', summonCardId: 'S-001', chakraIds: Array(5).fill('C-001'), counts: {} })}
                onDelete={(k) => { onCustomDecks(customDecks.filter((d) => d.key !== k)); if (setup.you === k) onSelectDeck(PLAYABLE[0].key); }} />)}
          {view === 'gallery' && <Gallery authUser={authUser} liveEvents={liveEvents} isAdmin={authUser?.role === 'admin'} onInspect={(card, art) => setInspect({ card, art })} />}
        </div>
      </>}

      {modal === 'prebattle' && (
        <PreBattleSheet mode={battleMode} format={battleFormat} ruleset={battleRuleset}
          onContinue={(f, r) => { saveFormat(f); saveRuleset(r); setBattleFormat(f); setBattleRuleset(r); setModal(battleMode); }}
          onClose={() => setModal(preFromBattle ? battleMode : null)} />
      )}
      {modal === 'setup' && <SetupSheet decks={PLAYABLE} setup={setup} cosmetics={cosmetics} format={battleFormat} ruleset={battleRuleset} onChangeFormat={() => { setPreFromBattle(true); setModal('prebattle'); }} onStart={onStart} onClose={() => setModal(null)} />}
      {modal === 'pvp' && <PvpSheet deck={deck} decks={PLAYABLE} format={battleFormat} ruleset={battleRuleset} onSelectDeck={onSelectDeck} cosmetics={cosmetics} onChangeFormat={() => { setPreFromBattle(true); setModal('prebattle'); }} pvp={pvp} authUser={authUser} initialCode={initialRoomCode} onQuickMatch={onPvpQuickMatch} onJoinRoom={onPvpJoinRoom} onCancel={onPvpCancel} onClose={() => { if (pvp.status !== 'idle') onPvpCancel(); setModal(null); }} />}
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
          onClose={() => { setPendingPvp(false); setAuthPrompt(null); setModal(null); }}
        />
      )}
      {showAdmin && authUser?.role === 'admin' && <Suspense fallback={null}><AdminPortal currentUser={authUser} onClose={() => setShowAdmin(false)} /></Suspense>}
      {modal === 'swap' && (
        <div className="scrim hm-scrim" onClick={() => setModal(null)}>
          <div className="hm-sheet" role="dialog" aria-label="Swap active deck" onClick={(e) => e.stopPropagation()}>
            <SheetHead title="Active Deck" onClose={() => setModal(null)} />
            <DeckPicker decks={PLAYABLE} label="Active deck" value={deck.key} cosmetics={cosmetics} onPick={(you) => { onSelectDeck(you); setModal(null); }} />
            <button type="button" className="btn ghost" onClick={() => setModal(null)}>Close</button>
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
          <div className="hm-sheet tut-welcome" role="dialog" aria-modal="true" aria-label="Welcome to Naruto TCG Online" onClick={(e) => e.stopPropagation()}>
            <h3>Welcome to Naruto TCG Online</h3>
            <p>Hey, I’m Collin, and I built this solo. New here? Try a quick interactive tutorial duel and I’ll walk you through how to play, step by step. Or skip and jump straight in.</p>
            <button type="button" className="btn" onClick={() => { setModal(null); onStart({ ...setup, you: 'teamTen', ai: 'theTaka', aiDifficulty: 'casual', turnOrder: 'first', ruleset: 'gencon26', tutorial: true }); }}>Start Tutorial</button>
            <button type="button" className="btn ghost" onClick={() => { markTutorialDone(); setModal(null); }}>Skip</button>
          </div>
        </div>
      )}
      {modal === 'welcome' && (
        <div className="scrim hm-scrim" onClick={() => { markWelcomeSeen(); setModal(null); }}>
          <div className="hm-sheet" role="dialog" aria-label="Welcome to Naruto TCG Online" onClick={(e) => e.stopPropagation()}>
            <SheetHead title="Welcome to Naruto TCG Online" onClose={() => { markWelcomeSeen(); setModal(null); }} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 13.5, lineHeight: 1.55, color: 'var(--surface-textSecondary)' }}>
              <p style={{ margin: 0 }}>Hey, thanks for checking out the site. I’m building this solo because I wanted a clean, fast way to actually play the Naruto Card Game online — especially on mobile — with Solo Duel, live PvP, custom decks, and full holo/cosmetic customization.</p>
              <p style={{ margin: 0 }}>Everything here is still being improved as new cards and rulings drop. If something breaks, looks off, or you have ideas for what to add next, hit <strong style={{ color: 'var(--surface-textPrimary)' }}>Report a Bug</strong> on the home screen — I read every single one.</p>
              <p style={{ margin: 0, color: 'var(--surface-textPrimary)' }}>Appreciate you being here early. Have fun and good luck in your matches.</p>
            </div>
            <button type="button" className="btn primary" style={{ marginTop: 6 }} onClick={() => { markWelcomeSeen(); setModal(null); }}>Let’s Play</button>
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
        <InviteRewardsReminder authUser={authUser} manual onSignIn={() => { setNewsInvite(false); setAuthPrompt('Sign in or create a free account to get your invite link and earn referral rewards.'); setModal('auth'); }} onClose={() => setNewsInvite(false)} />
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
          <div className="hm-sheet set-sheet" role="dialog" aria-modal="true" aria-label="How to Play / Rules" onClick={(e) => e.stopPropagation()}>
            <SheetHead title="How to Play / Rules" onClose={() => setModal(null)} />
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
      {coverFor && <CoverSheet decks={DECKS} deckKey={coverFor} cosmetics={cosmetics} onCosmetics={onCosmetics} authUser={authUser} onClose={() => setCoverFor(null)} />}
      {inspect && <CardInspector card={inspect.card} shown={inspect.art} isAdmin={authUser?.role === 'admin'} onClose={() => setInspect(null)} />}
    </main></div>
  );
}

function SettingsSheet({ authUser, onAuthUser, hasNews, donationUrl, onOpenAuth, onOpenAdmin, onOpenNews, onOpenPwa, onOpenBug, onOpenSupport, onClose }: { authUser: AuthUser | null; onAuthUser: (u: AuthUser | null) => void; hasNews: boolean; donationUrl: string; onOpenAuth: () => void; onOpenAdmin: () => void; onOpenNews: () => void; onOpenPwa: () => void; onOpenBug: () => void; onOpenSupport: () => void; onClose: () => void }) {
  const [, bump] = useState(0);
  const refresh = () => bump((n) => n + 1);
  const [name, setName] = useState(loadPlayerName);
  const [confirmReset, setConfirmReset] = useState(false);
  const [delOpen, setDelOpen] = useState(false);
  const [delPw, setDelPw] = useState('');
  const [delBusy, setDelBusy] = useState(false);
  const [delErr, setDelErr] = useState<string | null>(null);
  const [delDone, setDelDone] = useState(false);
  const handleDeleteAccount = async () => {
    setDelBusy(true); setDelErr(null);
    try {
      await deleteAccount(delPw);
      onAuthUser(null); setDelOpen(false); setDelPw(''); setDelDone(true);
    } catch (e) {
      setDelErr(e instanceof Error ? e.message : 'Could not delete account');
    } finally { setDelBusy(false); }
  };
  const sound = loadSfx(), vol = Math.round(sfxVolume() * 100), autoPass = loadAutoPass(), callouts = loadCallouts(), diff = loadAiDiff(), fast = fastDuel(), fx = loadFx();
  return (
    <div className="scrim hm-scrim" onClick={onClose}>
      <div className="hm-sheet set-sheet" role="dialog" aria-modal="true" aria-label="Settings" onClick={(e) => e.stopPropagation()}>
        <SheetHead title="Settings" onClose={onClose} />
        <div className="set-body">
          <section className="set-sec"><h4>Audio</h4><div className="set-group">
            <Switch label="Sound Effects" on={sound} onChange={(v) => { setSfx(v); refresh(); }} />
            <div className={'set-row set-vol' + (sound ? '' : ' off')}>
              <label htmlFor="set-vol">SFX Volume</label>
              <input id="set-vol" type="range" min={0} max={100} step={5} value={vol} disabled={!sound} style={{ '--p': vol + '%' } as CSSProperties}
                onChange={(e) => { setSfxVolume(Number(e.target.value) / 100); refresh(); }} />
              <output htmlFor="set-vol">{vol}%</output>
            </div>
          </div></section>

          <section className="set-sec"><h4>Gameplay</h4><div className="set-group">
            <Switch label="Auto-Pass (No Moves)" hint="Automatically pass when no legal moves remain" on={autoPass} onChange={(v) => { saveAutoPass(v); refresh(); }} />
            <Switch label="Play Callouts" hint="Show opponent action banners during duels" on={callouts} onChange={(v) => { saveCallouts(v); refresh(); }} />
            <Segment label="AI Difficulty" value={diff} options={[['casual', 'Casual'], ['standard', 'Standard'], ['jonin', 'Jonin']]} onChange={(v) => { saveAiDiff(v); refresh(); }} />
            <Segment label="Duel Speed" value={fast ? 'fast' : 'normal'} options={[['normal', 'Normal'], ['fast', 'Fast']]} onChange={(v) => { saveFastDuel(v === 'fast'); refresh(); }} />
          </div></section>

          <section className="set-sec"><h4>Visuals</h4><div className="set-group">
            <Switch label="Foil & Glow Effects" hint="Animated foil shimmer and glow pulses" on={fx} onChange={(v) => { setFx(v); refresh(); }} />
          </div></section>

          <section className="set-sec"><h4>Online Profile</h4><div className="set-group">
            <div className="set-row">
              <span className="set-label">{authUser ? '@' + authUser.username : 'Guest Mode'}<small>{authUser ? `ELO ${authUser.elo} · ${authUser.wins}W-${authUser.losses}L` : 'Sign in to play Online PvP & track ELO'}</small></span>
              <button type="button" className="hm-chip on" onClick={onOpenAuth}>{authUser ? 'Account' : 'Sign In'}</button>
            </div>
            {authUser?.role === 'admin' && (
              <div className="set-row">
                <span className="set-label">Admin Portal<small>Manage site, players, maintenance, and card holo masks</small></span>
                <button type="button" className="hm-chip on" onClick={onOpenAdmin}><ShieldIcon />Open</button>
              </div>
            )}
            {authUser && (
              <div className="set-row set-del">
                <span className="set-label">Delete My Account<small>Permanently remove your account &amp; sessions</small></span>
                {!delOpen && <button type="button" className="hm-chip set-danger" onClick={() => { setDelOpen(true); setDelDone(false); }}>Delete</button>}
                {delOpen && (
                  <div className="set-del-confirm">
                    <p>Deletes your account, sessions, and anonymizes match history. This cannot be undone.</p>
                    <input className="pvp-input" type="password" autoComplete="current-password" aria-label="Confirm password to delete account" placeholder="Enter your password to confirm" value={delPw} onChange={(e) => setDelPw(e.target.value)} />
                    {delErr && <p className="pvp-err" role="alert">{delErr}</p>}
                    <div className="set-del-acts">
                      <button type="button" className="hm-chip" disabled={delBusy} onClick={() => { setDelOpen(false); setDelPw(''); setDelErr(null); }}>Cancel</button>
                      <button type="button" className="hm-chip set-danger solid" disabled={delBusy || !delPw} onClick={() => void handleDeleteAccount()}>{delBusy ? 'Deleting…' : 'Permanently Delete Account'}</button>
                    </div>
                  </div>
                )}
              </div>
            )}
            {delDone && !authUser && <div className="set-row" role="status"><span className="set-label">Account deleted<small>Your account and sessions were permanently removed.</small></span></div>}
            {!authUser && (
              <div className="set-row">
                <label htmlFor="set-name">Solo Display Name</label>
                <input id="set-name" className="pvp-input set-name" type="text" maxLength={18} value={name} autoComplete="off" spellCheck={false} enterKeyHint="done"
                  onChange={(e) => { setName(e.target.value); savePlayerName(e.target.value); }}
                  onBlur={() => setName(loadPlayerName())} />
              </div>
            )}
          </div></section>

          <section className="set-sec"><h4>Community &amp; Support</h4><div className="set-group">
            {hasNews && (
              <div className="set-row">
                <span className="set-label">Latest News<small>View the latest patch notes &amp; announcements</small></span>
                <button type="button" className="hm-chip" onClick={onOpenNews}><NewsIcon />Read</button>
              </div>
            )}
            <div className="set-row">
              <span className="set-label">Report a Bug<small>Send an issue directly to the developer</small></span>
              <button type="button" className="hm-chip" onClick={onOpenBug}><BugIcon />Report</button>
            </div>
            <div className="set-row">
              <span className="set-label">Support the Project<small>Help cover hosting &amp; development</small></span>
              {donationUrl ? (
                <a className="hm-chip on set-support-link" href={donationUrl} target="_blank" rel="noopener noreferrer"><HeartIcon />Donate</a>
              ) : (
                <button type="button" className="hm-chip on" onClick={onOpenSupport}><HeartIcon />Donate</button>
              )}
            </div>
          </div></section>

          <section className="set-sec"><h4>App &amp; Data</h4><div className="set-group">
            <div className="set-row">
              <span className="set-label">Install Web App<small>Add to Home Screen for fullscreen play &amp; smoother holo</small></span>
              <button type="button" className="hm-chip" onClick={onOpenPwa}><PhoneAppIcon />Guide</button>
            </div>
            <div className="set-row">
              <span className="set-label">Refresh Build<small>Force-reload the latest deploy on iPhone Home Screen</small></span>
              <button type="button" className="hm-chip hm-refresh" onClick={refreshBuild}><RefreshIcon />Refresh Build</button>
            </div>
            <div className="set-row">
              <span className="set-label">Reset Settings<small>Restores Audio, Gameplay and Visuals defaults</small></span>
              <button type="button" className={'hm-chip set-reset' + (confirmReset ? ' confirm' : '')}
                onClick={() => { if (!confirmReset) { setConfirmReset(true); return; } resetGameSettings(); setConfirmReset(false); refresh(); }}>
                {confirmReset ? 'Tap again to confirm' : 'Reset Settings'}</button>
            </div>
            <a className="set-row set-link" href="/privacy" target="_blank" rel="noopener noreferrer">
              <span className="set-label">Privacy Policy<small>How your data is handled</small></span>
              <ChevronRightIcon />
            </a>
            <div className="set-row"><span className="set-label">Version</span><b className="set-ver">v1.0.0 · Online PvP</b></div>
          </div></section>
        </div>
      </div>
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
  return (
    <div className="set-row set-seg-row">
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
    <button type="button" className="fr-summary" onClick={onClick} aria-label={'Format ' + fmtName(format) + ', rulings ' + rsName(ruleset) + '. Tap to change'}>
      <span>{fmtName(format)}</span><i>·</i><span>{rsName(ruleset)}</span><em>Change</em>
    </button>
  );
}

function PreBattleSheet({ mode, format, ruleset, onContinue, onClose }:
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
      <div className="hm-sheet fr-sheet" role="dialog" aria-modal="true" aria-label="Format and Rulings" onClick={(e) => e.stopPropagation()}>
        <SheetHead title={<span className="solo-head-title">{mode === 'setup' ? <SwordsIcon /> : <PvpClashIcon />}{mode === 'setup' ? 'Solo Duel' : 'Online PvP'}</span>} onClose={onClose} />
        {opts('Format', f, [['standard', 'Vanilla', '50-Card Decks'], ['classic', 'Classic', '30-Card Decks']] as const, setF)}
        {opts('Rulings', r, [['gencon26', "GenCon '26", 'Original Demo Rulings'], ['jumpfesta27', "Jump Festa '27", 'Updated Rulings']] as const, setR)}
        <button type="button" className="btn hm-start fr-continue" onClick={() => onContinue(f, r)}>Continue</button>
      </div>
    </div>
  );
}

function SetupSheet({ decks: STARTER_DECKS, setup, cosmetics, format, ruleset, onChangeFormat, onStart, onClose }:
  { decks: StarterDeck[]; setup: DuelSetup; cosmetics: Cosmetics; format: DeckFormat; ruleset: Ruleset; onChangeFormat: () => void; onStart: (o: DuelSetup) => void; onClose: () => void }) {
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
  const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
  const start = () => { if (youDeck && aiDeck) onStart({ ...o, turnOrder: 'rps', ruleset }); };
  return (
    <>
      <div className="scrim hm-scrim" onClick={onClose}>
        <div className="hm-sheet solo-sheet" role="dialog" aria-label="Solo Duel setup" onClick={(e) => e.stopPropagation()}>
          <SheetHead title={<span className="solo-head-title"><SwordsIcon />Solo Duel Setup</span>} onClose={onClose} />
          <FormatSummary format={format} ruleset={ruleset} onClick={onChangeFormat} />
          <div className="solo-match" aria-label="Selected matchup">
            <button type="button" className="solo-card" onClick={() => setSub('you')} aria-label={'Your deck: ' + (youDeck?.name ?? 'none') + '. Tap to change'}>
              <small>YOUR DECK</small>
              {youDeck ? <ArtImg src={deckCoverArt(youDeck.key, youDeck.leaderId, cosmetics)} alt="" /> : <span className="solo-nodeck" aria-hidden="true" />}
              <b>{youDeck?.name ?? 'No Deck'}</b>
              <span className="solo-pill">{fmtName(format)}</span>
              <em>Tap to change</em>
            </button>
            <span className="solo-vs-badge">VS</span>
            <button type="button" className="solo-card" onClick={() => setSub('ai')} aria-label={'AI opponent: ' + (aiDeck?.name ?? 'none') + ', ' + fmtName(format) + ', ' + diff + '. Tap to change'}>
              <small>AI OPPONENT</small>
              {aiDeck ? <ArtImg src={deckCoverArt(aiDeck.key, aiDeck.leaderId, cosmetics)} alt="" /> : <span className="solo-nodeck" aria-hidden="true" />}
              <b>{aiDeck?.name ?? 'No Deck'}</b>
              <span className="solo-pill">{fmtName(format)}</span>
              <em>Tap to change</em>
            </button>
          </div>
          {pool.length === 0 && <p className="fr-empty" role="status">{noDeckMsg(format)}. Build one in Deck Builder or change Format.</p>}
          <div className="solo-acts">
            <button type="button" className="btn hm-start" disabled={!ready} onClick={start}><SwordsIcon />Start Duel</button>
          </div>
        </div>
      </div>
      {sub && (
        <div className="scrim hm-scrim solo-sub" onClick={() => setSub(null)}>
          <div className="hm-sheet" role="dialog" aria-label={sub === 'you' ? 'Choose Your Deck' : 'Opponent & Difficulty'} onClick={(e) => e.stopPropagation()}>
            <SheetHead title={sub === 'you' ? 'Choose Your Deck' : 'Opponent & Difficulty'} onClose={() => setSub(null)} />
            {sub === 'ai' && (
              <div className="hm-chips" role="radiogroup" aria-label="AI Difficulty">
                {(['casual', 'standard', 'jonin'] as const).map((d) => (
                  <button type="button" role="radio" aria-checked={diff === d} key={d} className={'hm-chip ' + (diff === d ? 'on' : '')} onClick={() => { saveAiDiff(d); setO({ ...o, aiDifficulty: d }); }}>{cap(d)}</button>
                ))}
              </div>
            )}
            <div className="hm-scroll solo-pick">
              {sub === 'you'
                ? <DeckPicker decks={pool} only={format} label="Your deck" value={o.you} cosmetics={cosmetics} onPick={(you) => { setO({ ...o, you }); setSub(null); }} />
                : <DeckPicker decks={pool} only={format} label="Opponent deck" value={o.ai} cosmetics={cosmetics} onPick={(ai) => { setO({ ...o, ai }); setSub(null); }} />}
            </div>
            {sub === 'ai' && <button type="button" className="btn hm-start" onClick={() => setSub(null)}>Done</button>}
          </div>
        </div>
      )}
    </>
  );
}

const SUMMON_COVERS = ['S-001', ...CARDS.filter((c) => c.type === 'summon' && c.id !== 'S-001').map((c) => c.id), ...SUMMON_ALTS];
function DeckBuilder({ decks, cosmetics, onEditCover, onEdit, onDuplicate, onDelete, onNew }:
  { decks: StarterDeck[]; cosmetics: Cosmetics; onEditCover: (k: string) => void; onEdit: (d: CustomDeck) => void; onDuplicate: (d: StarterDeck) => void; onDelete: (k: string) => void; onNew: () => void }) {
  const [open, setOpen] = useState<string | null>(decks[0]?.key ?? null);
  return (
    <>
      <button type="button" className="btn db-new" onClick={onNew}><PlusIcon />New Deck</button>
      {decks.map((d) => {
        const total = deckCount(d);
        const custom = isCustomKey(d.key);
        const v = custom ? validateDeck(d) : { ok: true, errors: [] };
        return (
          <section key={d.key} className="hm-deck">
            <div className="hm-deck-row">
              <button type="button" className={'deck ' + (open === d.key ? 'on' : '')} aria-expanded={open === d.key} onClick={() => setOpen(open === d.key ? null : d.key)}>
                <ArtImg src={deckCoverArt(d.key, d.leaderId, cosmetics)} alt="" /><span>{d.name}<small>{fmt(d.format)} · Leader: {getCardDisplayName(requireCard(d.leaderId))}{custom ? (v.ok ? ' · Custom' : ' · Draft (illegal)') : ''}</small></span><i className={open === d.key ? 'open' : ''}>{open === d.key ? <ChevronDownIcon /> : <ChevronRightIcon />}</i>
              </button>
              <button type="button" className="hm-pencil" aria-label={'Customize deck ' + d.name} onClick={() => onEditCover(d.key)}><PencilIcon /></button>
            </div>
            {open === d.key && (
              <div className="db-acts">
                <button type="button" className="hm-edit-cover" onClick={() => onEditCover(d.key)}><PencilIcon /> Customize Deck</button>
                <button type="button" className="hm-edit-cover" onClick={() => onDuplicate(d)}>Duplicate</button>
                {custom && <button type="button" className="hm-edit-cover" onClick={() => onEdit(d as CustomDeck)}>Edit</button>}
                {custom && <button type="button" className="hm-edit-cover danger" onClick={() => { if (confirm('Delete ' + d.name + '?')) onDelete(d.key); }}>Delete</button>}
              </div>
            )}
            {open === d.key && custom && !v.ok && <p className="hm-note">Not legal for Solo Duel: {v.errors.join('; ')}</p>}
            {open === d.key && (
              <ul className="hm-list">
                <li className="lead"><ArtImg src={artOf(d.leaderId)} alt="" /><span>{getCardDisplayName(requireCard(d.leaderId))} <small>Leader</small></span><b>×1</b></li>
                {Object.entries(d.counts).map(([id, n]) => {
                  const c = requireCard(id);
                  return <li key={id}><ArtImg src={artOf(id)} alt="" /><span>{getCardDisplayName(c)} <small>{idPrefix(id)}{c.type.replace('_', ' ')}</small></span><b>×{n}</b></li>;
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

function DeckEditor({ deck, onSave, onCancel }: { deck: CustomDeck; onSave: (d: CustomDeck) => void; onCancel: () => void }) {
  const [d, setD] = useState(deck);
  const [color, setColor] = useState<'all' | 'red' | 'blue' | 'green'>('all');
  const v = validateDeck(d);
  const total = deckCount(d), size = FORMATS[d.format].deckSize, max = FORMATS[d.format].maxCopies;
  const leader = requireCard(d.leaderId);
  const setCount = (id: string, delta: number) => {
    const n = Math.max(0, Math.min(max, (d.counts[id] ?? 0) + delta));
    const counts = { ...d.counts };
    if (n) counts[id] = n; else delete counts[id];
    setD({ ...d, counts });
  };
  // Cards the engine allows with this Leader: Characters/EX (incl. SAMPLE reveals) of the Leader's color or colorless.
  const pool = DECK_CARDS.filter((c) => (c.color === null || c.color === leader.color) && (color === 'all' || c.color === color));
  const inDeck = Object.keys(d.counts).filter((id) => !pool.some((c) => c.id === id)); // off-color leftovers after a Leader swap
  return (
    <div className="db-editor">
      <label className="db-label" htmlFor="db-name">Deck name</label>
      <input id="db-name" className="db-name" value={d.name} maxLength={32} onChange={(e) => setD({ ...d, name: e.target.value })} />
      <div className="hm-chips">
        {(['standard', 'classic'] as const).map((f) => <button type="button" key={f} className={'hm-chip ' + (d.format === f ? 'on' : '')} onClick={() => setD({ ...d, format: f, counts: Object.fromEntries(Object.entries(d.counts).map(([id, n]) => [id, Math.min(n, FORMATS[f].maxCopies)])) })}>{fmt(f)}</button>)}
      </div>
      <div className="db-leaders" role="radiogroup" aria-label="Leader">
        {LEADERS.map((l) => (
          <button type="button" role="radio" aria-checked={d.leaderId === l.id} key={l.id} className={'db-leader ' + (d.leaderId === l.id ? 'on' : '')} onClick={() => setD({ ...d, leaderId: l.id })}>
            <span className="db-leader-art"><ArtImg src={artOf(l.id)} alt="" /></span><span>{getCardDisplayName(l)}<small>{l.color} Leader</small></span>
          </button>
        ))}
      </div>
      <div className={'db-pill ' + (v.ok ? 'ok' : 'bad')} role="status">{total}/{size} · {v.ok ? 'Legal' : 'Not legal'} <small>max {max} copies</small></div>
      {!v.ok && <p className="hm-note">{v.errors.join(' · ')}</p>}
      {inDeck.length > 0 && <p className="hm-note">Off-color cards in deck: {inDeck.map((id) => getCardDisplayName(requireCard(id)) + ' ×' + d.counts[id]).join(', ')}. Remove them below or switch Leader.</p>}
      <div className="hm-chips">{(['all', 'red', 'blue', 'green'] as const).map((k) => <button type="button" key={k} className={'hm-chip c-' + k + ' ' + (color === k ? 'on' : '')} onClick={() => setColor(k)}>{k}</button>)}</div>
      <ul className="hm-list db-pool">
        {[...inDeck.map(requireCard), ...pool].map((c) => {
          const n = d.counts[c.id] ?? 0;
          return (
            <li key={c.id} className={n ? 'has' : ''}>
              <ArtImg src={artOf(c.id)} alt="" loading="lazy" /><span>{getCardDisplayName(c)} <small>{idPrefix(c.id)}{c.type.replace('_', ' ')}</small></span>
              <span className="db-step">
                <button type="button" aria-label={'Remove ' + getCardDisplayName(c)} disabled={!n} onClick={() => setCount(c.id, -1)}>−</button>
                <b>{n}</b>
                <button type="button" aria-label={'Add ' + getCardDisplayName(c)} disabled={n >= max} onClick={() => setCount(c.id, 1)}>+</button>
              </span>
            </li>
          );
        })}
      </ul>
      <button type="button" className="btn" onClick={() => onSave({ ...d, name: d.name.trim() || 'Custom Deck' })}>Save Deck{v.ok ? '' : ' (Draft)'}</button>
      <button type="button" className="btn ghost" onClick={onCancel}>Cancel</button>
    </div>
  );
}

const TABS = [['cover', 'Cover'], ['summon', 'Summon'], ['chakra', 'Chakra'], ['sleeve', 'Sleeves'], ['playmat', 'Playmat'], ['skins', 'Skins']] as const;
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
          <span className={'card' + (label === 'Card sleeves' && id !== 'none' ? ' sleeved' : '')}><ArtImg src={src(id)} alt="" loading="lazy" decoding="async" /></span>
          <small>{name(id)}{isOn(id) ? ' · Equipped' : ''}</small>
        </button>
      ))}
    </div>
  );
  const isAdminUser = authUser?.role === 'admin';
  const skinBases = Object.keys(CARD_SKIN_OPTIONS).filter((b) => (b === cd.leaderId || cd.counts[b]) && CARD_SKIN_OPTIONS[b].some((id) => isAdminUser || !isDevOnlySkin(id)));
  return (<>
  <div className="scrim hm-scrim" onClick={onClose}>
    <div className="hm-sheet tall dc-sheet" role="dialog" aria-label={'Deck cosmetics for ' + cd.name} onClick={(e) => e.stopPropagation()}>
      <SheetHead title="Deck Cosmetics" onClose={onClose} />
      <p className="hm-note">{cd.name} · saved for this deck only</p>
      <div className="hm-chips dc-tabs" role="tablist" aria-label="Cosmetic type">
        {TABS.map(([k, t]) => <button type="button" role="tab" aria-selected={tab === k} key={k} className={'hm-chip ' + (tab === k ? 'on' : '')} onClick={() => setTab(k)}>{t}</button>)}
      </div>
      {tab === 'cover' && (() => { const allSummonIds = [...SUMMON_ALTS, ...getCustomAssets('summon').map((a) => a.id)]; const customCovers = getCustomCovers(); return <>
        <section className="hm-cover">
          <h3>Preview</h3>
          {eventLockNote && <p className="hm-note evt-lock-note">{eventLockNote}</p>}
          <div className="hm-covers" role="radiogroup" aria-label="Preview">
            {customCovers.map((cov) => {
              const acc = checkAccessRule(cov.access, authUser);
              if (acc.hidden) return null;
              if (!acc.unlocked) {
                return <button type="button" key={cov.id} className="hm-cover-opt cs-locked" onClick={() => setEventLockNote('Requires ' + acc.label + ' to unlock.')}><span className="hm-cover-img"><ArtImg src={cov.url} alt="" loading="lazy" /><i className="cs-lock">{acc.label}</i></span><small>{cov.name}</small></button>;
              }
              return tile(cov.id, cov.url, cov.name, cur === cov.id, () => { setEventLockNote(null); pickCover(cov.id); });
            })}
            {allSummonIds.map((id) => { const lk = evLock('cover', id); return lk
              ? <button type="button" key={id} className="hm-cover-opt cs-locked" onClick={() => setEventPreview(lk.event)}><span className="hm-cover-img"><ArtImg src={summonArt(id)} alt="" loading="lazy" /><i className="cs-lock">Locked</i></span><small>{assetDisplayName(id)}</small></button>
              : tile(id, summonArt(id), assetDisplayName(id), !evLock('cover', cur) && (isSummonCover(cur) ? cur === id : deckCoverArt(cd.key, cd.leaderId, cosmetics) === summonArt(id)), () => { setEventLockNote(null); pickCover(id); }); })}
          </div>
        </section>
      </>; })()}
      {tab === 'summon' && <section className="hm-cosm">
        <h3>Summon Card</h3>
        <p className="hm-note">Shown on this deck's Summon slot in Solo Duels.</p>
        {artGrid('Summon card art', [...SUMMON_COVERS, ...getCustomAssets('summon').map((a) => a.id), ...customCards.filter((c) => c.cardType === 'summon').map((c) => c.id)], (id) => dc.summon === id, (id) => set({ summon: id }), summonArt, assetDisplayName)}
      </section>}
      {tab === 'chakra' && <section className="hm-cosm">
        <h3>Chakra Card</h3>
        <p className="hm-note">Shown on this deck's face-up Chakra in Solo Duels. Spent Chakra flips to the standard back.</p>
        {artGrid('Chakra card art', [...CARDS.filter((c) => c.type === 'chakra').map((c) => c.id), ...getCustomAssets('chakra').map((a) => a.id), ...customCards.filter((c) => c.cardType === 'chakra').map((c) => c.id)], (id) => dc.chakra === id, (id) => set({ chakra: id }), artOf, assetDisplayName)}
      </section>}
      {tab === 'sleeve' && <section className="hm-cosm">
        <h3>Card Sleeves</h3>
        <p className="hm-note">Back of this deck's deck pile and face-down Supports.</p>
        {eventLockNote && <p className="hm-note evt-lock-note">{eventLockNote}</p>}
        <div className="hm-gallery" role="radiogroup" aria-label="Card sleeves">
          {getAllSleeves().map((sl) => {
            const id = sl.id;
            const acc = checkAccessRule('access' in sl ? (sl.access as AccessRule | undefined) : undefined, authUser);
            if (acc.hidden) return null;
            const lk = evLock('sleeve', id);
            const locked = Boolean(lk) || !acc.unlocked;
            const on = !locked && sleeveArt(evLock('sleeve', dc.sleeve ?? 'none') ? 'none' : dc.sleeve) === sleeveArt(id);
            return (
              <button type="button" role="radio" aria-checked={on} key={id} className={'hm-pick ' + (on ? 'on ' : '') + (locked ? 'cs-locked' : '')} onClick={() => { if (lk) { setEventLockNote(lk.reason); setEventPreview(lk.event); return; } if (!acc.unlocked) { setEventLockNote('Requires ' + acc.label + ' to unlock.'); return; } setEventLockNote(null); set({ sleeve: id }); }}>
                <span className={'card' + (id !== 'none' ? ' sleeved' : '')}><img src={sleeveArt(id)} alt="" loading="lazy" decoding="async" />{locked && <i className="cs-lock">{lk ? 'Locked' : acc.label}</i>}</span>
                <small>{sleeveName(id)}{on ? ' · Equipped' : ''}</small>
              </button>
            );
          })}
        </div>
      </section>}
      {tab === 'playmat' && <section className="hm-cosm">
        <h3>Battlefield / Playmat</h3>
        <div className="pm-grid">
          {PLAYMATS.map((m) => {
            const on = (dc.playmat ?? 'leaf') === m.id;
            return (
              <button type="button" key={m.id} className={'hm-pick pm-pick ' + (on ? 'on' : '')} aria-pressed={on} onClick={() => set({ playmat: m.id })}>
                <span className="pm-swatch" data-playmat={m.id} aria-hidden="true"><i /></span>
                <b>{m.name}</b>
                <small>{m.sub}{on ? ' · Equipped' : ''}</small>
              </button>
            );
          })}
        </div>
      </section>}
      {tab === 'skins' && <section className="hm-cosm">
        <h3>Card &amp; Leader Rarity Skins</h3>
        <p className="hm-note">Equip a Manga or Alt Art variant for this deck in Solo Duels. Visual only; rules are unchanged.</p>
        {skinBases.length === 0 && <p className="hm-note">No cards in this deck have Alt Art variants yet.</p>}
        {(!altLeadersOk || !goldLeadersOk) && skinBases.some((b) => CARD_SKIN_OPTIONS[b].some((id) => ALT_LEADER_SKINS.includes(id))) && (
          <div className="cs-lock-note">
            <span>{[!altLeadersOk && (authUser ? 'Refer 1 friend to unlock Alt Art Leaders' : 'Sign in & refer 1 friend to unlock Alt Art Leaders'),
              !goldLeadersOk && (authUser ? 'Refer 5 friends to unlock Gold Holo Leaders (' + Math.min(refs, 5) + '/5)' : 'Sign in & refer 5 friends to unlock Gold Holo Leaders')].filter(Boolean).join(' · ')}</span>
            {authUser && <button type="button" className="btn ghost" onClick={async () => { if (await copyText(inviteLink(authUser.username))) { setInviteCopied(true); setTimeout(() => setInviteCopied(false), 1800); } }}>{inviteCopied ? 'Copied!' : 'Copy Invite Link'}</button>}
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
              <span className={'card' + chaseFoil(id) + ' el-' + skinColor(base)}><NarutoHoloCard card={requireCard(base)} artId={id}><ArtImg src={artOf(id)} alt="" loading="lazy" decoding="async" /></NarutoHoloCard>{locked && <i className="cs-lock">{reward && rewardLocked(id) ? rewardWins(id) + '/5 ' + (id === 'ST02-001-CUSTOM' ? 'Blue' : 'Red') + ' Wins' : isGoldHoloId(id) ? '5 Refs' : 'Locked'}</i>}</span>
              <small>{label}{sel === id ? ' · Equipped' : ''}</small>
            </button>
            );
          };
          return (
            <div key={base} className="cs-row">
              <b>{getCardDisplayName(requireCard(base))} <small>{idPrefix(base)}{requireCard(base).type === 'leader' ? 'Leader' : requireCard(base).type === 'ex_character' ? 'EX' : requireCard(base).support ? 'Support' : 'Character'}</small></b>
              <div className="cs-opts">
                {opt(base, 'Default')}
                {CARD_SKIN_OPTIONS[base].filter((id) => isAdminUser || !isDevOnlySkin(id) || (rewardsLive && WIN_REWARD_LEADER_SKINS.has(id))).map((id) => opt(id, (WIN_REWARD_LEADER_SKINS.has(id) ? 'Custom' : isDevOnlySkin(id) ? (isGoldHoloId(id) ? 'Gold Holo · Dev' : CUSTOM_ALT_LEADER_SKINS.has(id) ? 'Custom' : 'Alt Art · Dev') : isGoldHoloId(id) ? 'Gold Holo' : chaseTier(id) === 'manga' ? 'Manga Alt Art' : getAltArt(id)?.label ?? 'Alt Art') + (shownId(id) ? ' · ' + id : '')))}
              </div>
            </div>
          );
        })}
      </section>}
      <button type="button" className="btn" onClick={onClose}>Done</button>
    </div>
  </div>
  {refPreview && <ReferralPreviewModal authUser={authUser} cardId={refPreview} onClose={() => setRefPreview(null)} />}
  {winPreview && <WinRewardModal authUser={authUser} cardId={winPreview} onClose={() => setWinPreview(null)} />}
  {eventPreview && <EventRewardModal event={eventPreview} authUser={authUser} onClose={() => setEventPreview(null)} />}
  </>);
}

const TYPES = [['all', 'All'], ['leader', 'Leaders'], ['character', 'Characters'], ['ex', 'EX'], ['chakra', 'Chakra'], ['summon', 'Summon Cards']] as const;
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
  return { key: id, card, base: card, art: id };
});
const UNRELEASED_GALLERY: GalleryEntry[] = UNRELEASED_CARDS.map((c) => ({ key: c.id, card: c, base: c, art: c.id }));
const GALLERY_SECTIONS: readonly (readonly [string, string])[] = [
  ['leader', 'Leaders'],
  ['character', 'Characters'],
  ['ex_character', 'EX'],
  ['support', 'Support'],
  ['chakra', 'Chakra'],
  ['summon', 'Summon Cards'],
];
function Gallery({ authUser, liveEvents, isAdmin, onInspect }: { authUser: AuthUser | null; liveEvents: GameEvent[]; isAdmin: boolean; onInspect: (c: CardData, art: string) => void }) {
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
        return { kind: 'win', badge: w + '/5 ' + (art === 'ST02-001-CUSTOM' ? 'Blue' : 'Red') + ' Wins' };
      }
    }
    if (!goldLeadersOk && isGoldHoloId(art)) return { kind: 'ref', badge: '5 Refs' };
    if (!altLeadersOk && ALT_LEADER_SKINS.includes(art)) return { kind: 'ref', badge: '1 Ref' };
    const ev = eventLocks.get(rewardKey('leader_skin', art)) ?? eventLocks.get(rewardKey('cover', art));
    if (ev) return { kind: 'event', badge: 'Locked', event: ev.event };
    return null;
  };
  const customCards = useCustomCards();
  const [type, setType] = useState<(typeof TYPES)[number][0] | 'unreleased' | 'custom'>('all');
  const [color, setColor] = useState<'all' | 'red' | 'blue' | 'green'>('all');
  const [sort, setSort] = useState<'default' | 'name' | 'color' | 'power' | 'damage'>('default');
  const [query, setQuery] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [openSec, setOpenSec] = useState<Record<string, boolean>>({});
  const [galleryRuleset, setGalleryRuleset] = useState<Ruleset>('gencon26');
  const toggleSec = (k: string) => setOpenSec((s) => ({ ...s, [k]: s[k] === false }));
  const activeType = !isAdmin && (type === 'unreleased' || type === 'custom') ? 'all' : type;
  const q = query.trim().toLowerCase();
  const activeFilters = (activeType !== 'all' ? 1 : 0) + (color !== 'all' ? 1 : 0) + (sort !== 'default' ? 1 : 0) + (q ? 1 : 0);
  // Admin-published custom Chakra / Summon cards, presented as their base card type.
  const customGallery: GalleryEntry[] = customCards.map((cc) => {
    const card = { ...requireCard(cc.cardType === 'summon' ? 'S-001' : 'C-001'), id: cc.id, name: { en: cc.name, fr: null, ja: null } };
    return { key: cc.id, card, base: card, art: cc.id };
  });
  const colorRank: Record<string, number> = { red: 0, blue: 1, green: 2 };
  const matchesQuery = ({ card, base, art }: GalleryEntry) => !q || (getCardDisplayName(card) ?? '').toLowerCase().includes(q) || base.id.toLowerCase().includes(q) || art.toLowerCase().includes(q);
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
    : [...gallery, ...(activeType === 'summon' ? SUMMON_ALT_GALLERY : []), ...customGallery].filter((e) => (isAdmin || (!isDevOnlySkin(e.art) && (!CUSTOM_ALT_LEADER_SKINS.has(e.art) || (rewardsLive && WIN_REWARD_LEADER_SKINS.has(e.art))))) &&
      (color === 'all' || e.base.color === color) &&
      (activeType === 'all' || (activeType === 'custom' ? CUSTOM_ALT_LEADER_SKINS.has(e.art) : activeType === 'ex' ? e.base.type === 'ex_character' : e.base.type === activeType)) &&
      matchesQuery(e));
  const list = sort === 'default' ? rawList : [...rawList].sort((a, b) => {
    if (sort === 'name') return (getCardDisplayName(a.card) ?? '').localeCompare(getCardDisplayName(b.card) ?? '');
    if (sort === 'color') return (colorRank[a.base.color ?? ''] ?? 9) - (colorRank[b.base.color ?? ''] ?? 9);
    if (sort === 'power') return (b.card.stats.power ?? -1) - (a.card.stats.power ?? -1);
    return (b.card.stats.damage ?? -1) - (a.card.stats.damage ?? -1);
  });
  const tabs: readonly (readonly [typeof type, string])[] = isAdmin ? [...TYPES, ['unreleased', 'Unreleased'] as const, ['custom', 'Custom'] as const] : TYPES;
  const sections: { id: string; label: string; items: GalleryEntry[] }[] = activeType === 'all'
    ? GALLERY_SECTIONS.map(([id, label]) => ({ id, label, items: list.filter(({ base }) => base.type === id) })).filter((s) => s.items.length > 0)
    : list.length > 0
      ? [{ id: activeType, label: tabs.find(([k]) => k === activeType)?.[1] ?? activeType, items: list }]
      : [];
  const renderCard = ({ key, card, base, art }: GalleryEntry) => {
    const isJf = galleryRuleset === 'jumpfesta27' && art === base.id && JUMP_FESTA_27_SCAN_SET.has(base.id);
    const shownCard = galleryRuleset === 'jumpfesta27' ? (getCardForRuleset(base.id, 'jumpfesta27') ?? card) : card;
    const shownArt = isJf ? rulesetArtId(base.id, 'jumpfesta27') : art;
    const tier = art !== base.id ? chaseTier(art) : null;
    const holo = tier;
    const lk = lockInfo(shownArt);
    const onTap = () => {
      if (lk) {
        if (lk.kind === 'win') setWinPreview(shownArt as WinRewardId);
        else if (lk.kind === 'event' && lk.event) setEventPreview(lk.event);
        else setRefPreview(shownArt);
        return;
      }
      onInspect(shownCard, shownArt);
    };
    return (
      <button type="button" key={key} className={'card ' + (isFoil(shownCard) ? 'foil' : '') + (holo ? chaseFoil(shownArt) + ' el-' + (base.color ?? 'red') : '') + (lk ? ' gal-locked' : '')} onClick={onTap} aria-label={(getCardDisplayName(shownCard) ?? key) + (isJf ? " Jump Festa '27" : tier ? ' ' + (tier === 'manga' ? 'Manga Alt Art' : 'Alt Art') : '') + (lk ? ' (Locked)' : '')}>
        <NarutoHoloCard card={shownCard} artId={shownArt}><img src={summonArt(shownArt)} alt="" loading="lazy" decoding="async" /></NarutoHoloCard>
        {lk && <i className="cs-lock">{lk.badge}</i>}
      </button>
    );
  };
  return (
    <>
      <div className="rs-seg gal-ver-seg" role="tablist" aria-label="Card Gallery Version">
        <button type="button" role="tab" aria-selected={galleryRuleset === 'gencon26'} className={'rs-btn' + (galleryRuleset === 'gencon26' ? ' on' : '')} onClick={() => setGalleryRuleset('gencon26')}>GenCon '26</button>
        <button type="button" role="tab" aria-selected={galleryRuleset === 'jumpfesta27'} className={'rs-btn' + (galleryRuleset === 'jumpfesta27' ? ' on' : '')} onClick={() => setGalleryRuleset('jumpfesta27')}>Jump Festa '27</button>
      </div>
      <div className="hm-sfs">
        <button type="button" className={'hm-sfs-toggle' + (menuOpen ? ' open' : '')} aria-expanded={menuOpen} onClick={() => setMenuOpen((v) => !v)}>
          <span className="hm-sfs-left"><i className="hme-chev">{menuOpen ? '▾' : '▸'}</i> Sort / Filter / Search</span>
          <span className="hm-sfs-right">{activeFilters > 0 && <b className="hm-sfs-badge">{activeFilters}</b>}{list.length} cards</span>
        </button>
        {menuOpen && (
          <div className="hm-sfs-panel">
            <input className="hm-sfs-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search card name or ID…" />
            <div className="hm-sfs-row">
              <label className="hm-sfs-field">
                <span>Filter Type</span>
                <select className="hm-sfs-select" value={activeType} onChange={(e) => setType(e.target.value as typeof type)}>
                  {tabs.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
                </select>
              </label>
              <label className="hm-sfs-field">
                <span>Sort By</span>
                <select className="hm-sfs-select" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
                  <option value="default">Default</option>
                  <option value="name">Name (A–Z)</option>
                  <option value="color">Color</option>
                  <option value="power">Power (High–Low)</option>
                  <option value="damage">Damage (High–Low)</option>
                </select>
              </label>
            </div>
            <div className="hm-sfs-foot">
              <div className="hm-chips">{(['all', 'red', 'blue', 'green'] as const).map((k) => <button type="button" key={k} className={'hm-chip c-' + k + ' ' + (color === k ? 'on' : '')} onClick={() => setColor(k)}>{k}</button>)}</div>
              {activeFilters > 0 && <button type="button" className="hm-sfs-reset" onClick={() => { setType('all'); setColor('all'); setSort('default'); setQuery(''); }}>Reset</button>}
            </div>
          </div>
        )}
      </div>
      <div className="hm-gallery-sections">
        {sections.map((sec) => {
          const open = openSec[sec.id] !== false;
          return (
            <div key={sec.id} className="hme-sec">
              <button type="button" className="hme-sec-head" aria-expanded={open} onClick={() => toggleSec(sec.id)}>
                <span><i className="hme-chev">{open ? '▾' : '▸'}</i> {sec.label}</span>
                <b>{sec.items.length}</b>
              </button>
              {open && <div className="hm-gallery">{sec.items.map(renderCard)}</div>}
            </div>
          );
        })}
      </div>
      {list.length === 0 && <p className="hm-note">No cards match these filters.</p>}
      {refPreview && <ReferralPreviewModal authUser={authUser} cardId={refPreview} onClose={() => setRefPreview(null)} />}
      {winPreview && <WinRewardModal authUser={authUser} cardId={winPreview} onClose={() => setWinPreview(null)} />}
      {eventPreview && <EventRewardModal event={eventPreview} authUser={authUser} onClose={() => setEventPreview(null)} />}
    </>
  );
}

function InviteRewardsReminder({ authUser, manual, onSignIn, onClose }: { authUser: AuthUser | null; manual?: boolean; onSignIn?: () => void; onClose: (optOut: boolean) => void }) {
  const [copied, setCopied] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const refs = authUser?.referralCount ?? 0;
  const mini = (id: string, name: string, kind: string) => {
    const base = LEADER_ALT_BASE[id.replace(/-GOLD$/, '')] ?? id;
    return (
      <button type="button" className="inv-remind-card" onClick={() => setPreview(id)} aria-label={'Preview ' + kind + ' ' + name}>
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
  const share = () => { navigator.share({ title: 'Naruto TCG Online', text: 'Come play Naruto TCG Online with me! Sign up with my invite link:', url: link }).catch(() => { /* cancelled */ }); };
  return (
    <>
    <div className="scrim ref-prev-scrim" onClick={() => onClose(false)}>
      <div className="inspector ref-prev inv-remind" role="dialog" aria-modal="true" aria-label="Invite Rewards" onClick={(e) => e.stopPropagation()}>
        <h3 className="ref-prev-title">Invite Friends, Unlock Exclusive Leaders</h3>
        <p className="inv-remind-sub">{authUser ? 'Share your invite link. Every friend who signs up counts toward your referral rewards.' : 'Sign in or create a free account to get your invite link and start earning referral rewards.'}</p>
        <div className="inv-remind-rows">
          <div className={'inv-remind-row' + (altOk ? ' ok' : '')}>
            <span className="inv-remind-badge">1 Referral</span>
            <div className="inv-remind-txt"><b>Alt Art Leaders</b><small>Naruto &amp; Sasuke</small></div>
            <span className="inv-remind-prog">{altOk ? <><CheckIcon /> Unlocked</> : Math.min(refs, 1) + ' / 1'}</span>
            <div className="inv-remind-cards">
              {mini('ST01-001', 'Naruto', 'Alt Art')}
              {mini('ST02-001', 'Sasuke', 'Alt Art')}
              <small className="inv-remind-tap">Tap a card<br />to preview</small>
            </div>
          </div>
          <div className={'inv-remind-row' + (goldOk ? ' ok' : '')}>
            <span className="inv-remind-badge gold">5 Referrals</span>
            <div className="inv-remind-txt"><b>Gold Holo Leaders</b><small>24k Gold Naruto &amp; Sasuke</small>
              <span className="win-reward-bar inv-remind-bar"><i style={{ width: Math.min(refs, 5) * 20 + '%' }} /></span>
            </div>
            <span className="inv-remind-prog">{goldOk ? <><CheckIcon /> Unlocked</> : Math.min(refs, 5) + ' / 5'}</span>
            <div className="inv-remind-cards">
              {mini('ST01-001-GOLD', 'Naruto', 'Gold Holo')}
              {mini('ST02-001-GOLD', 'Sasuke', 'Gold Holo')}
              <small className="inv-remind-tap">Tap a card<br />to preview</small>
            </div>
          </div>
        </div>
        {authUser ? (
          <button type="button" className="btn primary inv-remind-copy" onClick={copy}>{copied ? 'Copied!' : 'Copy Invite Link'}</button>
        ) : (
          <button type="button" className="btn primary inv-remind-copy" onClick={onSignIn}>Sign In / Create Account</button>
        )}
        {authUser && canShare && <button type="button" className="btn ghost" onClick={share}><ShareIcon /> Share Invite</button>}
        <button type="button" className="btn ghost" onClick={() => onClose(false)}>{manual ? 'Close' : 'Maybe Later'}</button>
        {!manual && <button type="button" className="inv-remind-optout" onClick={() => onClose(true)}>Don’t remind me again</button>}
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
      <div className="inspector ref-prev" role="dialog" aria-modal="true" aria-label="Referral Leader preview" onClick={(e) => e.stopPropagation()}>
        <h3 className="ref-prev-title">{firstLogin ? 'Referral Leader Rewards' : gold ? 'Gold Holo Leader' : 'Alt Art Leader'}</h3>
        {firstLogin && (
          <div className="hm-chips ref-prev-toggle" role="tablist" aria-label="Gold Holo Leader">
            {[['ST01-001-GOLD', 'Naruto'], ['ST02-001-GOLD', 'Sasuke']].map(([gid, n]) => <button type="button" role="tab" aria-selected={pick === gid} key={gid} className={'hm-chip ' + (pick === gid ? 'on' : '')} onClick={() => setPick(gid)}>{n}</button>)}
          </div>
        )}
        <div className={'insp-art foil' + chaseFoil(id) + ' el-' + (card.color ?? 'red')}>
          <NarutoHoloCard card={card} artId={id} active><img src={summonArt(id)} alt={getCardDisplayName(card) ?? ''} /></NarutoHoloCard>
        </div>
        <div className="ref-prev-info">
          <b>{getCardDisplayName(card)} · {gold ? 'Gold Holo' : 'Alt Art'}</b>
          <span className={'ref-prev-status' + (unlocked ? ' ok' : '')}>{unlocked ? (firstLogin && gold && refs < 5 ? '5-Referral Reward' : 'Unlocked · ' + refs + '/' + need + ' Referrals') : 'Locked · ' + refs + '/' + need + ' Referral' + (need > 1 ? 's' : '')}</span>
          <small>Drag to tilt and see the foil · Preview only{firstLogin ? '' : ' · ' + need + ' referral' + (need > 1 ? 's' : '') + ' to unlock'}</small>
          {firstLogin && <small>Refer 1 friend for Alt Art Leaders · 5 friends for Gold Holo Leaders</small>}
        </div>
        {authUser ? (
          <div className="ref-prev-box">
            <button type="button" className="ref-prev-code" onClick={() => copy('code', authUser.username)} aria-label="Copy referral code"><small>Your referral code</small><b>{copied === 'code' ? 'Copied!' : authUser.username}</b></button>
            <button type="button" className="btn ghost" onClick={() => copy('link', inviteLink(authUser.username))}>{copied === 'link' ? 'Copied!' : 'Copy Invite Link'}</button>
          </div>
        ) : <p className="hm-note">Sign in to get your referral code &amp; invite link</p>}
        <button type="button" className="btn primary" onClick={onClose}>{firstLogin ? 'Got It' : 'Close'}</button>
      </div>
    </div>
  );
}

function CardInspector({ card: rawCard, shown, isAdmin, onClose }: { card: CardData; shown: string; isAdmin?: boolean; onClose: () => void }) {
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
    if (!name.trim()) { setErr('Name is required'); return; }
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
      setErr(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="scrim hm-full" onClick={onClose}>
      <div className="inspector" role="dialog" aria-label={getCardDisplayName(card) ?? ''} onClick={(e) => e.stopPropagation()}>
        {canToggleRuleset && (
          <div className="rs-seg insp-ver-seg" role="radiogroup" aria-label="Card version">
            <button type="button" role="radio" aria-checked={ver === 'gencon26'} className={'rs-btn' + (ver === 'gencon26' ? ' on' : '')} onClick={() => setVer('gencon26')}>GenCon '26</button>
            <button type="button" role="radio" aria-checked={ver === 'jumpfesta27'} className={'rs-btn' + (ver === 'jumpfesta27' ? ' on' : '')} onClick={() => setVer('jumpfesta27')}>Jump Festa '27</button>
          </div>
        )}
        <div className={'insp-art ' + (isFoil(card) || (card.type === 'leader' && chaseTier(displayArt)) ? 'foil' : '') + chaseFoil(displayArt) + ' el-' + (card.color ?? 'red')}>
          <NarutoHoloCard card={card} artId={displayArt} active><img src={summonArt(displayArt)} alt={getCardDisplayName(card) ?? ''} /></NarutoHoloCard>
        </div>
        {editing ? (
          <div className="insp-body insp-edit">
            <div className="insp-head">
              <h2>Edit Unreleased</h2>
              <button type="button" className="sheet-x" aria-label="Cancel edit" onClick={() => setEditing(false)}><CloseIcon /></button>
            </div>
            <label className="insp-fld"><span>Name</span><input className="pvp-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></label>
            <div className="insp-row3">
              <label className="insp-fld"><span>Type</span>
                <select className="pvp-input" value={type} onChange={(e) => setType(e.target.value as CardData['type'])}>
                  <option value="character">Character</option>
                  <option value="ex_character">EX</option>
                  <option value="leader">Leader</option>
                </select>
              </label>
              <label className="insp-fld"><span>Color</span>
                <select className="pvp-input" value={color} onChange={(e) => setColor(e.target.value as 'red' | 'blue' | 'green')}>
                  <option value="red">Red</option>
                  <option value="blue">Blue</option>
                  <option value="green">Green</option>
                </select>
              </label>
              <label className="insp-fld"><span>Rarity</span>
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
            <label className="insp-fld"><span>Traits</span><input className="pvp-input" value={traits} onChange={(e) => setTraits(e.target.value)} placeholder="Lightning · Uchiha Clan" maxLength={120} /></label>
            <label className="insp-fld"><span>Effect</span><textarea className="pvp-input insp-ta" rows={2} value={fx} onChange={(e) => setFx(e.target.value)} maxLength={180} placeholder="Card effect text…" /></label>
            {err && <p className="pvp-err">{err}</p>}
            <div className="insp-edit-acts">
              <button type="button" className="hm-chip" onClick={() => setEditing(false)}>Cancel</button>
              <button type="button" className="btn primary" disabled={saving} onClick={() => void saveEdit()}>{saving ? 'Saving…' : 'Save'}</button>
            </div>
          </div>
        ) : (
          <InspectorInfo card={card} onClose={onClose} onEdit={isAdmin && isUnreleased ? openEdit : undefined} showStats={isUnreleased} />
        )}
      </div>
    </div>
  );
}


const RULES: [string, string[]][] = [
  ['Formats', ['30-card decks play in Classic Format only; 50-card decks play in Vanilla Format only. Both players must use the same format.']],
  ['Setup & Mulligan', ['Play Rock-Paper-Scissors before setup; the winner chooses whether to go First or Second.', 'Each player: 1 Leader (20 base Life; second player starts with +2 Life, i.e., 22 Life), 5 Chakra face-up, 1 Summon card, shuffled deck, draw 5.', 'Both players may mulligan once during setup: shuffle the hand back and redraw 5.']],
  ['Turn Phases', ['Refresh: ready your rested Characters, Leader and Summon card (Chakra does not refresh).', 'Draw: 1 card on global turn 1, otherwise 2.', 'Main: summon, set or play Supports, use effects, attack.', 'End: all Characters lose damage and temporary bonuses; turn passes.']],
  ['Chakra & Recovery', ['Playing Supports flips face-up Chakra face-down to pay their cost.', 'Recovery (Leader skill, from turn 2): rest your standing Leader to flip all your Chakra face-up.']],
  ['Normal vs EX Summoning', ['Normal Summon: 1 per turn, no Chakra cost, rests your Summon card.', 'EX Summon: EX Characters can’t be normal summoned; trash the required own Characters to pay their Summon Requirements.', 'Summoning sickness: Characters can’t attack the turn they are summoned unless they have Rush.']],
  ['Support Timing & Chains', ['Set a Support face-down in 1 of 5 slots, or play it from hand on your turn.', 'Activating pays Chakra and adds a chain link. Timings: Main, Counter (during an attack), Quick, Response (chain not empty).', 'Links resolve last-in, first-out after both players pass. Negate effects remove the link below them.']],
  ['Combat, Zones & Winning', ['Characters and Leaders attack once per turn; no attacks on turns 1–2. Attacking rests the attacker.', 'Target the enemy Leader, or an enemy Character only if it is rested. No blocking.', 'Leader hit deals the attacker’s Damage; Character hit deals its Power. A Character is K.O.’d at damage ≥ Health.', 'Exclusion Area: cards excluded by effects go to the public Exclusion Area (separate from Trash).', 'Win: enemy Leader at 0 Life, or the opponent must draw from an empty deck.']],
];
function Rules({ onTutorial }: { onTutorial: () => void }) {
  return <><button type="button" className="btn tut-replay" onClick={onTutorial}>Play Interactive Tutorial</button>{RULES.map(([t, lines]) => <section key={t} className="hm-rule"><h3>{t}</h3><ul>{lines.map((l) => <li key={l}>{l}</li>)}</ul></section>)}</>;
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
          {(() => { const pa = getProtectedArt(card.id); return pa?.artistHandle ? <p className="insp-sub insp-artist">Art by {pa.artistHandle}</p> : null; })()}
        </div>
        <div className="insp-head-acts">
          {onEdit && <button type="button" className="sheet-x insp-edit-btn" aria-label="Edit card details" onClick={onEdit}><PencilIcon /></button>}
          <button type="button" className="sheet-x" aria-label="Close" onClick={onClose}><CloseIcon /></button>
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
      {card.traits.length > 0 && <div className="traits">{card.traits.join(' · ')}</div>}
      {(card.skills.length > 0 || card.support) && <div className="insp-fx">
        {card.skills.map((sk, i) => <p key={i}>{sk.labels.map((l) => <span key={l} className="insp-kw">{l}</span>)}{sk.text.en}</p>)}
        {card.support && <p><span className="insp-kw">Support</span><span className="insp-kw">{card.support.timing}</span>{card.support.text.en}</p>}
      </div>}
      {children}
    </div>
  );
}

function PvpSheet({ deck, decks, format, ruleset, onSelectDeck, cosmetics, onChangeFormat, pvp, authUser, initialCode, onQuickMatch, onJoinRoom, onCancel, onClose }:
  { deck: StarterDeck; decks: StarterDeck[]; format: DeckFormat; ruleset: Ruleset; onSelectDeck: (you: string) => void; cosmetics: Cosmetics; onChangeFormat: () => void; pvp: PvpSession; authUser: AuthUser | null; initialCode?: string | null; onQuickMatch: (name: string, ruleset: Ruleset, targetQueueId?: string) => void; onJoinRoom: (code: string, name: string, ruleset: Ruleset) => void; onCancel: () => void; onClose: () => void }) {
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
      setLocalErr(e instanceof Error ? e.message : 'Could not create room');
    } finally {
      setCreating(false);
    }
  };
  const handleJoin = () => {
    if (!deckOk) return;
    setLocalErr(null);
    const clean = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (clean.length !== 4) { setLocalErr('Enter a 4-character room code'); return; }
    onJoinRoom(clean, name, ruleset);
  };

  return (
    <div className="scrim hm-scrim" onClick={onClose}>
      <div className="hm-sheet pvp-sheet" role="dialog" aria-label="Online PvP" onClick={(e) => e.stopPropagation()}>
        <SheetHead title={<span className="pvp-head-title">Online PvP{configured && live.queued !== null && (
          <span className="pvp-live" role="status"><i aria-hidden="true" />{live.online !== null ? live.online + ' online · ' : ''}{live.queued} in queue</span>
        )}</span>} onClose={onClose} />
        <FormatSummary format={format} ruleset={ruleset} onClick={onChangeFormat} />
        <button type="button" className="hm-kv fr-deck" onClick={() => setPickDeck(true)} aria-label="Your deck. Tap to change">
          <span>Your Deck</span>
          <b>{deckOk ? deck.name + ' · ' + fmt(deck.format) : noDeckMsg(format)}<em>Change</em></b>
        </button>
        {!deckOk && <p className="fr-empty" role="status">{noDeckMsg(format)}. Build one in Deck Builder or change Format.</p>}
        <div className="hm-kv pvp-acct">
          <span>Account</span>
          <b><span className={authUser?.role === 'admin' ? 'dev-gold-name' : undefined}>@{name}</span>{authUser ? ` · ELO ${authUser.elo}` : ''}</b>
        </div>

        {!configured && (
          <p className="pvp-notice" role="status">Online PvP server is not connected yet. Deploy the Cloudflare Worker and set <code>VITE_PVP_SERVER_URL</code> to enable live battles.</p>
        )}
        {err && <p className="pvp-err" role="alert">{err}</p>}

        {pvp.status === 'queuing' ? (
          <div className="pvp-card pvp-active">
            <b>Searching for opponent…</b>
            <small>{fmt(deck.format)} · {ruleset === 'jumpfesta27' ? "Jump Festa '27" : "GenCon '26"} · {pvp.waiting} in queue</small>
            <button type="button" className="btn ghost" onClick={onCancel}>Cancel Search</button>
          </div>
        ) : pvp.status === 'waiting_room' && pvp.roomCode ? (
          <div className="pvp-card pvp-active">
            <small>Private Room Code (tap to copy)</small>
            <button type="button" className="pvp-code-big" onClick={() => copyText(pvp.roomCode!, 'code')} aria-label={'Copy room code ' + pvp.roomCode}>
              {pvp.roomCode}
              <span>{copied === 'code' ? <><CheckIcon /> Copied</> : <><CopyIcon /> Copy</>}</span>
            </button>
            <button type="button" className="btn" onClick={() => copyText(inviteUrl(pvp.roomCode!), 'link')}>
              {copied === 'link' ? <><CheckIcon /> Invite Link Copied</> : <><CopyIcon /> Copy Invite Link</>}
            </button>
            <small>Waiting for opponent to join…</small>
            <button type="button" className="btn ghost" onClick={onCancel}>Cancel Room</button>
          </div>
        ) : (
          <>
            <div className="pvp-card">
              <div className="pvp-card-head"><b>Random Battle</b><small>Quick Match · {fmtName(format)} · {rsShort(ruleset)}</small></div>
              <button type="button" className="btn" disabled={!configured || busy || !deckOk} onClick={() => { if (!deckOk) return; setLocalErr(null); onQuickMatch(name, ruleset); }}>
                <GlobeIcon /> {pvp.status === 'connecting' ? 'Connecting…' : 'Find Match'}
              </button>
            </div>

            <div className="pvp-card pvp-queues">
              <div className="pvp-card-head">
                <b>Open Queues</b>
                <span className="pvp-q-tools">
                  <small>{queues.length} waiting</small>
                  <button type="button" className="pvp-q-refresh" onClick={refreshQueues} disabled={!configured} aria-label="Refresh open queues"><RefreshIcon /></button>
                </span>
              </div>
              {queues.length === 0 ? (
                <p className="pvp-q-empty">No open queues right now — tap Find Match to open one.</p>
              ) : queues.map((q) => {
                const match = deckOk && (q.format === 'classic' ? 'classic' : 'standard') === format && q.rulings === ruleset;
                return (
                  <div key={q.id} className={'pvp-q-row' + (match ? '' : ' off')}>
                    <div className="pvp-q-who">
                      <b className={q.isDev || q.role === 'admin' ? 'dev-gold-name' : undefined}>@{q.username}</b>
                      <small>ELO {q.elo}</small>
                    </div>
                    <span className="pvp-q-badge">{q.format === 'classic' ? 'Classic' : 'Vanilla'} · {rsShort(q.rulings)}</span>
                    {match ? (
                      <button type="button" className="btn pvp-q-join" disabled={busy} onClick={() => { setLocalErr(null); onQuickMatch(name, ruleset, q.id); }}>Join</button>
                    ) : (
                      <span className="pvp-q-mismatch" title="Needs matching Format, Rulings and deck">No match</span>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="pvp-card">
              <div className="pvp-card-head"><b>Private Room</b><small>Play a friend with a 4-letter code</small></div>
              <button type="button" className="btn ghost" disabled={!configured || busy || !deckOk} onClick={handleCreate}>
                {creating ? 'Creating Room…' : 'Create Private Room'}
              </button>
              <div className="pvp-join-row">
                <input className="pvp-input pvp-code-in" type="text" maxLength={4} value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4))}
                  placeholder="CODE" aria-label="4-letter room code" disabled={!configured || busy || !deckOk} onKeyDown={(e) => { if (e.key === 'Enter') handleJoin(); }} />
                <button type="button" className="btn" disabled={!configured || busy || !deckOk || code.length !== 4} onClick={handleJoin}>Join</button>
              </div>
            </div>
          </>
        )}
      </div>
      {pickDeck && (
        <div className="scrim hm-scrim solo-sub" onClick={() => setPickDeck(false)}>
          <div className="hm-sheet" role="dialog" aria-label="Choose Your Deck" onClick={(e) => e.stopPropagation()}>
            <SheetHead title="Choose Your Deck" onClose={() => setPickDeck(false)} />
            <div className="hm-scroll solo-pick">
              <DeckPicker decks={pool} only={format} label="Your deck" value={deck.key} cosmetics={cosmetics} onPick={(k) => { onSelectDeck(k); setPickDeck(false); }} />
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
  const eventCount = (winLive ? 1 : 0) + events.length + 1; // + ongoing Invite Rewards
  const showEvents = tab !== 'news';
  const showNews = tab !== 'events' && (Boolean(news) || sortedPosts.length > 0);
  const empty = tab === 'news' && !showNews;
  return (
    <div className="scrim hm-scrim" onClick={onClose}>
      <div className="hm-sheet news-hub" role="dialog" aria-modal="true" aria-label="News & Announcements" onClick={(e) => e.stopPropagation()}>
        <SheetHead title="News & Announcements" onClose={onClose} />
        <div className="nh-tabs" role="tablist" aria-label="News categories">
          {([['all', 'All'], ['events', 'Events'], ['news', 'News']] as const).map(([k, label]) => (
            <button type="button" role="tab" key={k} aria-selected={tab === k} className={'nh-tab' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}>
              {label}
              {k === 'events' && eventCount > 0 && <i className="nh-dot" aria-label={eventCount + ' live'} />}
            </button>
          ))}
        </div>
        <div className="nh-list">
          {showEvents && winLive && (
            <button type="button" className="nh-card live" onClick={onOpenWin}>
              <span className="nh-top"><span className="nh-badge ev">EVENT</span><b>5-Win Custom Leader Event</b></span>
              <span className="nh-body">Win 5 Online PvP matches with a Red or Blue deck to unlock the Custom Naruto or Custom Sasuke Leader.</span>
              <span className="nh-foot"><small>LIVE NOW</small><em>Check Progress ›</em></span>
            </button>
          )}
          {showEvents && events.map((ev) => (
            <button type="button" key={ev.id} className="nh-card live" onClick={() => onOpenEvent(ev)}>
              <span className="nh-top"><span className="nh-badge ev">EVENT</span><b>{ev.title}</b></span>
              <span className="nh-body">{ev.description?.trim() || conditionSummary(ev) + ' to earn ' + (ev.rewardLabel || 'the event reward') + '.'}</span>
              <span className="nh-foot"><small>{ev.endsAt ? 'LIVE · Ends ' + newsDate(ev.endsAt) : 'LIVE NOW'}</small><em>View Event ›</em></span>
            </button>
          ))}
          {showEvents && (
            <button type="button" className="nh-card live" onClick={onOpenInvite}>
              <span className="nh-top"><span className="nh-badge ev">EVENT</span><b>Invite Friends — Unlock Alt Art &amp; Gold Leaders</b></span>
              <span className="nh-body">Refer 1 friend for Alt Art Leaders and 5 friends for 24k Gold Holo Leaders.</span>
              <span className="nh-foot"><small>ONGOING</small><em>View Rewards ›</em></span>
            </button>
          )}
          {showNews && sortedPosts.map((p) => {
            const isOpen = Boolean(openPostIds[p.id]);
            const catLabel = p.category === 'patch' ? 'PATCH' : p.category.toUpperCase();
            return (
              <button type="button" key={p.id} className={'nh-card' + (p.pinned ? ' live' : '')} aria-expanded={isOpen} onClick={() => setOpenPostIds((prev) => ({ ...prev, [p.id]: !prev[p.id] }))}>
                <span className="nh-top">
                  <span className={'nh-badge' + (p.category === 'event' ? ' ev' : '')}>{p.pinned ? 'PINNED · ' : ''}{catLabel}</span>
                  <b>{p.title}</b>
                </span>
                <span className={'nh-body' + (isOpen ? '' : ' clamp')}>{p.body}</span>
                <span className="nh-foot"><small>{newsDate(p.createdAt)}</small>{p.body.length > 140 && <em className="muted">{isOpen ? 'Show Less ‹' : 'Read More ›'}</em>}</span>
              </button>
            );
          })}
          {showNews && news && (
            <button type="button" className="nh-card" aria-expanded={openNews} onClick={() => setOpenNews((o) => !o)}>
              <span className="nh-top"><span className="nh-badge">{news.tag || 'NEWS'}</span><b>{news.title}</b></span>
              <span className={'nh-body' + (openNews ? '' : ' clamp')}>{news.body}</span>
              <span className="nh-foot"><small>{newsDate(news.updatedAt)}</small>{news.body.length > 140 && <em className="muted">{openNews ? 'Show Less ‹' : 'Read More ›'}</em>}</span>
            </button>
          )}
          {empty && <p className="nh-empty">No news posts right now.</p>}
        </div>
        <button type="button" className="nh-close" onClick={onClose}>Close</button>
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
      <div className="hm-sheet pwa-sheet" role="dialog" aria-modal="true" aria-label="Install as Web App" onClick={(e) => e.stopPropagation()}>
        <SheetHead title={<span className="solo-head-title"><PhoneAppIcon />Play as a Web App</span>} onClose={onSnooze} />
        <p className="pwa-lead">Naruto TCG Online runs best installed on your Home Screen — fullscreen duel arena, smoother holo tilt, and instant launch.</p>
        {installEvt ? (
          <button type="button" className="btn" onClick={() => void handleInstall()}><PhoneAppIcon />Install Web App</button>
        ) : isIos ? (
          <ol className="pwa-steps">
            <li><span className="pwa-num">1</span><span>Tap the <b>Share</b> button <span className="pwa-ico-pill"><ShareIcon /></span> in Safari&apos;s toolbar</span></li>
            <li><span className="pwa-num">2</span><span>Scroll down and tap <b>Add to Home Screen</b></span></li>
          </ol>
        ) : (
          <ol className="pwa-steps">
            <li><span className="pwa-num">1</span><span>Open your browser menu (<b>⋮</b> or <b>Share</b>)</span></li>
            <li><span className="pwa-num">2</span><span>Tap <b>Install App</b> or <b>Add to Home Screen</b></span></li>
          </ol>
        )}
        <div className="pwa-acts">
          <button type="button" className="btn" onClick={onSnooze}>Got It</button>
          <button type="button" className="btn ghost" onClick={onDismissForever}>Don&apos;t Show Again</button>
        </div>
      </div>
    </div>
  );
}

const BUG_CATS = ['Gameplay / Rules', 'Visual / Holo', 'Online PvP', 'Account / Deck', 'Other'] as const;

function BugReportModal({ authUser, screen, onClose }: { authUser: AuthUser | null; screen: string; onClose: () => void }) {
  const [category, setCategory] = useState<string>(BUG_CATS[0]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const isStandalone = window.matchMedia?.('(display-mode: standalone)').matches || Boolean((navigator as unknown as { standalone?: boolean }).standalone);
  const contextStr = `screen=${screen} · ${window.innerWidth}x${window.innerHeight} · ${isStandalone ? 'pwa' : 'browser'} · ${navigator.userAgent.slice(0, 140)}`;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (message.trim().length < 3) { setErr('Please describe what happened.'); return; }
    setBusy(true); setErr(null);
    try {
      await apiFetch('/api/bugs', {
        method: 'POST',
        body: JSON.stringify({ category, message: message.trim(), context: contextStr }),
      });
      setSent(true);
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Could not send report');
    } finally { setBusy(false); }
  };

  return (
    <div className="scrim hm-scrim" onClick={onClose}>
      <div className="hm-sheet bug-sheet" role="dialog" aria-modal="true" aria-label="Report a Bug" onClick={(e) => e.stopPropagation()}>
        <SheetHead title={<span className="solo-head-title"><BugIcon />Report a Bug</span>} onClose={onClose} />
        {sent ? (
          <div className="bug-done">
            <span className="bug-check"><CheckIcon /></span>
            <b>Report Sent!</b>
            <p className="hm-note">Thanks for helping polish Naruto TCG Online. Your report has been routed directly to the admin dashboard.</p>
            <button type="button" className="btn" onClick={onClose}>Done</button>
          </div>
        ) : (
          <form className="bug-form" onSubmit={submit}>
            <label>Category</label>
            <div className="hm-chips">
              {BUG_CATS.map((c) => (
                <button key={c} type="button" className={'hm-chip ' + (category === c ? 'on' : '')} onClick={() => setCategory(c)}>{c}</button>
              ))}
            </div>
            <label htmlFor="bug-msg">What happened?</label>
            <textarea id="bug-msg" className="pvp-input adm-textarea" rows={4} maxLength={1500} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Describe the bug, which card or screen you were on, and how to reproduce it…" />
            <p className="hm-note bug-ctx">Auto-attached: {authUser ? '@' + authUser.username : 'Guest'} · {window.innerWidth}×{window.innerHeight} · {isStandalone ? 'Web App' : 'Browser'}</p>
            {err && <p className="pvp-err" role="alert">{err}</p>}
            <button type="submit" className="btn" disabled={busy || message.trim().length < 3}>{busy ? 'Sending…' : 'Submit Bug Report'}</button>
          </form>
        )}
      </div>
    </div>
  );
}

function SupportModal({ isAdmin, onOpenAdmin, onClose }: { isAdmin: boolean; onOpenAdmin: () => void; onClose: () => void }) {
  return (
    <div className="scrim hm-scrim" onClick={onClose}>
      <div className="hm-sheet support-sheet" role="dialog" aria-modal="true" aria-label="Support the Project" onClick={(e) => e.stopPropagation()}>
        <SheetHead title={<span className="solo-head-title"><HeartIcon />Support the Project</span>} onClose={onClose} />
        <p className="pwa-lead">Naruto TCG Online is a free, fan-made simulator with no paywalls. Support links are coming soon to help cover server hosting and ongoing updates.</p>
        {isAdmin && (
          <p className="auth-prompt">Admin tip: paste your Ko-fi, Buy Me a Coffee, or PayPal URL in <b>Admin Portal → Site</b> to activate direct donations globally.</p>
        )}
        <div className="pwa-acts">
          {isAdmin && <button type="button" className="btn" onClick={onOpenAdmin}>Open Admin → Site</button>}
          <button type="button" className={isAdmin ? 'btn ghost' : 'btn'} onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
