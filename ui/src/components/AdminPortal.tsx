import { createPortal } from 'react-dom';
import { ArtImg } from './ProtectedArtCanvas';
import { WinRewardModal } from './WinRewardModal';
import { AdminEventsManager } from './AdminEventsManager';
import { ProfanityPanel, UserManageModal } from './AdminModeration';
import { CardEditorPanel, CosmeticsManagerPanel, NewsPublisherPanel, ProtectedArtPanel, protectedArtCount } from './AdminContentTools';
import { UNRELEASED_CARDS } from '../lib/art';
import { Suspense, useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { CARDS } from '../../../data/cards';
import { apiFetch, type AuthUser, type UserRole } from '../lib/auth';
import { getSiteData, refreshSiteData, type PublicSiteData, type SiteConfig } from '../lib/siteConfig';
import { HoloMaskEditor, type HoloEditorMode } from './HoloMaskEditor';
import { CustomCardCreator } from './CustomCardCreator';
import { DevSkinsPanel } from './DevSkinsPanel';
import { CutInEditor } from './CutInEditor';
import { AnimationStudio } from './AnimationStudio';
import { AudioStudio } from './AudioStudio';
import { AltArtRegistrar } from './AltArtRegistrar';
import { AnimStudioIcon, BugIcon, ChevronLeftIcon, CloseIcon, GlobeIcon, NewsIcon, PencilIcon, RefreshIcon, ScrollIcon, FrameIcon, ShieldIcon, SparklesIcon, StackIcon, SwordsIcon, TrashIcon, UploadIcon, UserIcon } from './Icons';
import { lazyWithRetry } from '../lib/lazyWithRetry';
import { IpaBetaPanel } from './IpaBetaPanel';
import { GameStatsPanel } from './GameStatsPanel';
import { SendUserMessage } from './CreatorMessages';
const AdminPromoStudio = lazyWithRetry(() => import('./AdminPromoStudio').then((m) => ({ default: m.AdminPromoStudio })));

const AudioStudioIcon = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="4" width="18" height="16" rx="4" fill="none" /><path d="M7 13v-2M10 15V9M13 17V7M16 14v-4M19 12" />
  </svg>
);

type Tab = 'overview' | 'users' | 'matches' | 'assets' | 'cards' | 'holo' | 'masks' | 'emboss' | 'border' | 'devskins' | 'cutin' | 'animstudio' | 'audiostudio' | 'altart' | 'news' | 'bugs' | 'site' | 'events' | 'promo' | 'profanity' | 'cardeditor' | 'cosmetics' | 'protected' | 'ipa' | 'stats';

interface AdminBugReport {
  id: string;
  username: string | null;
  category: string;
  message: string;
  context: string | null;
  status: 'open' | 'resolved';
  createdAt: string;
}

interface AdminStats {
  totalUsers: number;
  activeUsers5m: number;
  bannedUsers: number;
  totalMatches: number;
  matches24h: number;
  queueWaiting: number;
  customAssetsCount: number;
  cardOverridesCount: number;
}

interface AdminMatch {
  id: string;
  mode?: 'pvp' | 'solo';
  difficulty?: string | null;
  roomCode: string;
  format: string;
  p1Name: string;
  p2Name: string;
  winnerSeat: number | null;
  reason: string | null;
  replayId?: string | null;
  createdAt: number;
}

interface LeaderboardRow {
  id: string;
  username: string;
  role: UserRole;
  wins: number;
  losses: number;
  elo: number;
}

/** Compress an uploaded image file on-device via canvas so mobile photos stay well under 300KB. */
async function compressImageToDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const maxDim = 720;
  const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  let dataUrl = canvas.toDataURL('image/webp', 0.82);
  if (!dataUrl.startsWith('data:image/webp')) {
    dataUrl = canvas.toDataURL('image/jpeg', 0.82);
  }
  if (dataUrl.length > 580_000) {
    dataUrl = canvas.toDataURL('image/jpeg', 0.68);
  }
  return dataUrl;
}

export function AdminPortal({ currentUser, onWatchReplay, onClose }: { currentUser: AuthUser; onWatchReplay?: (replayId: string) => void; onClose: () => void }) {
  const [tab, setTab] = useState<Tab | null>(null); // null = menu
  const [hub, setHub] = useState<'mod' | 'studio' | 'anim' | 'audio' | 'ipa' | null>(null); // null = hub choice
  const [rewardPreview, setRewardPreview] = useState(false);

  const [maskArtId, setMaskArtId] = useState<string | undefined>();
  const failMsg = useCallback((m: string) => { setErr(m); setNotice(null); }, []);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Overview
  const [stats, setStats] = useState<AdminStats | null>(null);
  // Users
  const [userQuery, setUserQuery] = useState('');
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [userFilter, setUserFilter] = useState<'all' | 'newest' | 'banned' | 'flagged'>('all');
  const [manageUser, setManageUser] = useState<string | null>(null);
  // Matches & Leaderboard
  const [matches, setMatches] = useState<AdminMatch[]>([]);
  const [leaders, setLeaders] = useState<LeaderboardRow[]>([]);
  // Site data (Assets, Card Overrides, Config)
  const [siteData, setSiteData] = useState<PublicSiteData>(getSiteData);
  const [rewardConfirm, setRewardConfirm] = useState(false);
  const rewardsLive = siteData.config.win_rewards_live === true;
  const launchRewards = async () => {
    setBusy(true); setErr(null);
    try {
      await apiFetch('/api/admin/config', { method: 'PUT', body: JSON.stringify({ win_rewards_live: true }) });
      const fresh = await refreshSiteData(true);
      setSiteData(fresh); setCfg(fresh.config); setRewardConfirm(false);
      flash('Custom Leader Win Rewards are live for everyone');
    } catch (ex) { setErr(ex instanceof Error ? ex.message : 'Launch failed'); }
    finally { setBusy(false); }
  };  const [cfg, setCfg] = useState<SiteConfig>(getSiteData().config);

  // News broadcast
  const [newsTag, setNewsTag] = useState('UPDATE');
  const [newsTitle, setNewsTitle] = useState('');
  const [newsBody, setNewsBody] = useState('');

  // Bug reports
  const [bugs, setBugs] = useState<AdminBugReport[]>([]);
  const [bugFilter, setBugFilter] = useState<'open' | 'resolved' | 'all'>('open');
  const [openBugCount, setOpenBugCount] = useState(0);

  // Add Asset form
  const [assetKind, setAssetKind] = useState<'sleeve' | 'summon' | 'chakra'>('sleeve');
  const [assetName, setAssetName] = useState('');
  const [assetUrl, setAssetUrl] = useState('');
  const [assetDataUrl, setAssetDataUrl] = useState<string | null>(null);

  // Card Override form
  const [cardSearch, setCardSearch] = useState('');
  const [selectedCardId, setSelectedCardId] = useState(CARDS[0]?.id ?? 'N-001');
  const [overrideName, setOverrideName] = useState('');
  const [overrideSubtitle, setOverrideSubtitle] = useState('');

  const flash = (msg: string) => { setNotice(msg); setErr(null); window.setTimeout(() => setNotice((m) => (m === msg ? null : m)), 3000); };

  const loadOverview = useCallback(async () => {
    setBusy(true); setErr(null);
    try {
      const s = await apiFetch<AdminStats>('/api/admin/stats');
      setStats(s);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Failed to load stats'); }
    finally { setBusy(false); }
  }, []);

  const loadUsers = useCallback(async (q = '') => {
    setBusy(true); setErr(null);
    try {
      const data = await apiFetch<{ users: AuthUser[] }>('/api/admin/users?limit=' + (userFilter === 'flagged' ? 100 : 50) + '&filter=' + userFilter + '&q=' + encodeURIComponent(q));
      setUsers(data.users ?? []);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Failed to load users'); }
    finally { setBusy(false); }
  }, [userFilter]);

  const loadMatches = useCallback(async () => {
    setBusy(true); setErr(null);
    try {
      const [mRes, lRes] = await Promise.all([
        apiFetch<{ matches: AdminMatch[] }>('/api/admin/matches?limit=50'),
        apiFetch<{ leaderboard: LeaderboardRow[] }>('/api/leaderboard', { auth: false }),
      ]);
      setMatches(mRes.matches ?? []);
      setLeaders((lRes.leaderboard ?? []).slice(0, 10));
    } catch (e) { setErr(e instanceof Error ? e.message : 'Failed to load matches'); }
    finally { setBusy(false); }
  }, []);

  const loadSite = useCallback(async () => {
    setBusy(true); setErr(null);
    try {
      const fresh = await refreshSiteData(true);
      setSiteData(fresh);
      setCfg(fresh.config);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Failed to load site config'); }
    finally { setBusy(false); }
  }, []);

  const loadBugs = useCallback(async (filter: 'open' | 'resolved' | 'all' = bugFilter) => {
    setBusy(true); setErr(null);
    try {
      const qs = filter === 'all' ? '' : '?status=' + filter;
      const res = await apiFetch<{ bugs: AdminBugReport[]; openCount: number }>('/api/admin/bugs' + qs);
      setBugs(res.bugs ?? []);
      setOpenBugCount(res.openCount ?? 0);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Failed to load bug reports'); }
    finally { setBusy(false); }
  }, [bugFilter]);

  useEffect(() => {
    // Load open bug count badge once on portal open
    apiFetch<{ openCount: number }>('/api/admin/bugs?status=open')
      .then((res) => setOpenBugCount(res.openCount ?? 0))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (tab === 'overview') void loadOverview();
    else if (tab === 'users') void loadUsers(userQuery);
    else if (tab === 'matches') void loadMatches();
    else if (tab === 'bugs') void loadBugs(bugFilter);
    else if (tab === 'assets' || tab === 'site' || tab === 'masks' || tab === 'holo' || tab === 'emboss' || tab === 'border' || tab === 'cutin' || tab === 'animstudio' || tab === 'news' || tab === 'events' || tab === 'promo' || tab === 'protected' || hub === 'studio') void loadSite();
  }, [tab, hub, loadOverview, loadUsers, loadMatches, loadSite, loadBugs, bugFilter]);

  // Sync card override editor when selected card changes
  useEffect(() => {
    const ov = siteData.cardOverrides[selectedCardId];
    const base = [...CARDS, ...UNRELEASED_CARDS].find((c) => c.id === selectedCardId);
    setOverrideName(ov?.displayName ?? base?.name.en ?? '');
    setOverrideSubtitle(ov?.subtitle ?? '');
  }, [selectedCardId, siteData.cardOverrides]);

  const filteredCards = useMemo(() => {
    const all = [...UNRELEASED_CARDS, ...CARDS];
    const q = cardSearch.trim().toLowerCase();
    if (!q) return all.slice(0, 40);
    return all.filter((c) => c.id.toLowerCase().includes(q) || (c.name.en ?? '').toLowerCase().includes(q)).slice(0, 40);
  }, [cardSearch]);

  const handleRoleChange = async (userId: string, role: UserRole) => {
    try {
      await apiFetch('/api/admin/users/' + encodeURIComponent(userId) + '/role', {
        method: 'POST',
        body: JSON.stringify({ role }),
      });
      setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, role } : u)));
      flash('Updated role');
    } catch (e) { setErr(e instanceof Error ? e.message : 'Role update failed'); }
  };

  const handleBanToggle = async (u: AuthUser) => {
    const nextBanned = !u.banned;
    let reason: string | undefined;
    if (nextBanned) {
      const input = window.prompt('Ban reason for @' + u.username + ' (optional):', '');
      if (input === null) return;
      reason = input.trim() || undefined;
    }
    try {
      await apiFetch('/api/admin/users/' + encodeURIComponent(u.id) + '/ban', {
        method: 'POST',
        body: JSON.stringify({ banned: nextBanned, reason }),
      });
      setUsers((prev) => prev.map((x) => (x.id === u.id ? { ...x, banned: nextBanned, banReason: reason ?? null } : x)));
      flash(nextBanned ? 'Banned @' + u.username : 'Unbanned @' + u.username);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Ban update failed'); }
  };

  const handleVoidMatch = async (matchId: string) => {
    if (!window.confirm('Void and delete this match record?')) return;
    try {
      await apiFetch('/api/admin/matches/' + encodeURIComponent(matchId), { method: 'DELETE' });
      setMatches((prev) => prev.filter((m) => m.id !== matchId));
      flash('Match voided');
    } catch (e) { setErr(e instanceof Error ? e.message : 'Delete failed'); }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErr(null);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setAssetDataUrl(dataUrl);
      setAssetUrl('');
      if (!assetName.trim()) {
        setAssetName(file.name.replace(/\.[^.]+$/, '').slice(0, 32));
      }
    } catch {
      setErr('Could not read that image file');
    }
  };

  const handleAddAsset = async (e: FormEvent) => {
    e.preventDefault();
    if (!assetName.trim()) { setErr('Enter an asset label'); return; }
    if (!assetDataUrl && !assetUrl.trim()) { setErr('Upload an image or paste an https:// URL'); return; }
    setBusy(true); setErr(null);
    try {
      await apiFetch('/api/admin/assets', {
        method: 'POST',
        body: JSON.stringify({
          kind: assetKind,
          name: assetName.trim(),
          ...(assetDataUrl ? { dataUrl: assetDataUrl } : { imageUrl: assetUrl.trim() }),
        }),
      });
      setAssetName('');
      setAssetUrl('');
      setAssetDataUrl(null);
      const fresh = await refreshSiteData(true);
      setSiteData(fresh);
      flash('Custom ' + assetKind + ' added live');
    } catch (ex) { setErr(ex instanceof Error ? ex.message : 'Upload failed'); }
    finally { setBusy(false); }
  };

  const handleDeleteAsset = async (id: string) => {
    if (!window.confirm('Remove this custom art asset?')) return;
    try {
      await apiFetch('/api/admin/assets/' + encodeURIComponent(id), { method: 'DELETE' });
      const fresh = await refreshSiteData(true);
      setSiteData(fresh);
      flash('Asset removed');
    } catch (ex) { setErr(ex instanceof Error ? ex.message : 'Delete failed'); }
  };

  const handleSaveOverride = async (e: FormEvent) => {
    e.preventDefault();
    if (!overrideName.trim()) { setErr('Display name is required'); return; }
    setBusy(true); setErr(null);
    try {
      await apiFetch('/api/admin/card-overrides/' + encodeURIComponent(selectedCardId), {
        method: 'PUT',
        body: JSON.stringify({
          displayName: overrideName.trim(),
          subtitle: overrideSubtitle.trim() || undefined,
        }),
      });
      const fresh = await refreshSiteData(true);
      setSiteData(fresh);
      flash('Saved card rename for ' + (CARDS.find((c) => c.id === selectedCardId)?.name.en ?? selectedCardId));
    } catch (ex) { setErr(ex instanceof Error ? ex.message : 'Save failed'); }
    finally { setBusy(false); }
  };

  const handleResetOverride = async (cardId: string) => {
    setBusy(true); setErr(null);
    try {
      await apiFetch('/api/admin/card-overrides/' + encodeURIComponent(cardId), { method: 'DELETE' });
      const fresh = await refreshSiteData(true);
      setSiteData(fresh);
      flash('Restored default name for ' + (CARDS.find((c) => c.id === cardId)?.name.en ?? cardId));
    } catch (ex) { setErr(ex instanceof Error ? ex.message : 'Reset failed'); }
    finally { setBusy(false); }
  };

  const handleSaveSiteConfig = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(null);
    try {
      await apiFetch('/api/admin/config', {
        method: 'PUT',
        body: JSON.stringify(cfg),
      });
      const fresh = await refreshSiteData(true);
      setSiteData(fresh);
      setCfg(fresh.config);
      flash('Site settings saved live');
    } catch (ex) { setErr(ex instanceof Error ? ex.message : 'Save failed'); }
    finally { setBusy(false); }
  };

  const handlePublishNews = async (e: FormEvent) => {
    e.preventDefault();
    if (!newsTitle.trim() || !newsBody.trim()) { setErr('Title and message body are required.'); return; }
    setBusy(true); setErr(null);
    try {
      await apiFetch('/api/admin/news', {
        method: 'PUT',
        body: JSON.stringify({ title: newsTitle.trim(), body: newsBody.trim(), tag: newsTag }),
      });
      const fresh = await refreshSiteData(true);
      setSiteData(fresh);
      setNewsTitle('');
      setNewsBody('');
      flash('News announcement published globally — players will see it on next load/login');
    } catch (ex) { setErr(ex instanceof Error ? ex.message : 'Publish failed'); }
    finally { setBusy(false); }
  };

  const handleClearNews = async () => {
    setBusy(true); setErr(null);
    try {
      await apiFetch('/api/admin/news', { method: 'DELETE' });
      const fresh = await refreshSiteData(true);
      setSiteData(fresh);
      flash('Active news announcement cleared');
    } catch (ex) { setErr(ex instanceof Error ? ex.message : 'Clear failed'); }
    finally { setBusy(false); }
  };

  const handleBugStatus = async (id: string, status: 'open' | 'resolved') => {
    setBusy(true); setErr(null);
    try {
      await apiFetch('/api/admin/bugs/' + encodeURIComponent(id), {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadBugs(bugFilter);
      flash(status === 'resolved' ? 'Marked bug as resolved' : 'Reopened bug report');
    } catch (ex) { setErr(ex instanceof Error ? ex.message : 'Update failed'); }
    finally { setBusy(false); }
  };

  const handleDeleteBug = async (id: string) => {
    setBusy(true); setErr(null);
    try {
      await apiFetch('/api/admin/bugs/' + encodeURIComponent(id), { method: 'DELETE' });
      await loadBugs(bugFilter);
      flash('Deleted bug report');
    } catch (ex) { setErr(ex instanceof Error ? ex.message : 'Delete failed'); }
    finally { setBusy(false); }
  };

  const GROUPS = [
    ['mod', 'Moderation', [['overview', 'Overview', ShieldIcon], ['stats', 'Stats', StackIcon], ['users', 'Users', UserIcon], ['profanity', 'Profanity', ShieldIcon], ['matches', 'Matches', SwordsIcon], ['bugs', 'Bugs', BugIcon], ['news', 'News & Links', NewsIcon], ['events', 'Manage Events', SparklesIcon], ['promo', 'Promo Studio', FrameIcon], ['site', 'Site', GlobeIcon]]],
    ['studio', 'Card Studio', [['holo', 'Holo Effects', SparklesIcon], ['masks', 'Masking', PencilIcon], ['border', 'Border Foil', FrameIcon], ['emboss', 'Embossing', StackIcon], ['cutin', 'Cut-In', FrameIcon], ['cardeditor', 'Card Editor', PencilIcon], ['cosmetics', 'Cosmetics', SparklesIcon], ['altart', 'Register Alt Art', StackIcon], ['protected', 'Protected Art', ShieldIcon], ['cards', 'Custom Cards', ScrollIcon], ['devskins', 'Dev Skins', SparklesIcon], ['assets', 'Assets & Cards', StackIcon]]],
    ['anim', 'Animation Studio', [['animstudio', 'Animation Studio', AnimStudioIcon]]],
    ['audio', 'Audio Studio', [['audiostudio', 'Audio Studio', AudioStudioIcon]]],
    ['ipa', 'IPA Beta', [['ipa', 'IPA Beta', ScrollIcon]]],
  ] as const;
  const hubItems = GROUPS.find(([id]) => id === hub)?.[2] ?? [];

  return createPortal(
    <div className="adm-overlay" role="dialog" aria-label="Admin Portal">
      <div className="adm-shell">
        <header className="adm-head">
          {tab === null && hub === null ? (
            <div className="adm-title">
              <ShieldIcon />
              <div>
                <h2>Admin Portal</h2>
                <small>@{currentUser.username} · narutotcgonline.com</small>
              </div>
            </div>
          ) : (
            <>
              <button type="button" className="adm-back" onClick={() => { setMaskArtId(undefined); if (tab === null || hub === 'anim' || hub === 'audio' || hub === 'ipa') { setHub(null); setTab(null); } else setTab(null); setErr(null); setNotice(null); }}><ChevronLeftIcon /> Menu</button>
            </>
          )}
          {hub !== null && hub !== 'ipa' && (
            <div className="adm-hub-seg" role="group" aria-label="Admin section">
              {GROUPS.filter(([id]) => id !== 'ipa').map(([id, name]) => <button key={id} type="button" className={hub === id ? 'on' : ''} aria-pressed={hub === id}
                onClick={() => { if (hub !== id) { setMaskArtId(undefined); setHub(id); setTab(id === 'anim' ? 'animstudio' : id === 'audio' ? 'audiostudio' : id === 'ipa' ? 'ipa' : null); setErr(null); setNotice(null); } }}>{id === 'anim' || id === 'audio' ? <><span className="adm-seg-full">{name}</span><span className="adm-seg-short">{id === 'anim' ? 'Anim Studio' : 'Audio'}</span></> : name}</button>)}
            </div>
          )}
          <button type="button" className="sheet-x" aria-label="Close Admin Portal" onClick={onClose}><CloseIcon /></button>
        </header>

        {tab === null && hub === null && (
          <div className="adm-body adm-hub">
            {GROUPS.map(([id, name, items]) => (
              <button key={id} type="button" className="adm-hub-card" onClick={() => { setHub(id); setTab(id === 'anim' ? 'animstudio' : id === 'audio' ? 'audiostudio' : id === 'ipa' ? 'ipa' : null); }}>
                {id === 'mod' ? <ShieldIcon /> : id === 'anim' ? <AnimStudioIcon /> : id === 'audio' ? <AudioStudioIcon /> : <SparklesIcon />}
                <b>{name}</b>
                <small>{id === 'anim' ? 'Mini-Board Stage · Summon · Combat · Climax VFX' : id === 'audio' ? 'Live FX Pad · BGM · Ducking · Signatures' : id === 'ipa' ? 'Download the latest iOS build' : items.map(([, label]) => label).join(' · ')}</small>
                {id === 'mod' && openBugCount > 0 && <em className="adm-menu-badge">{openBugCount} open</em>}
                {(id === 'anim' || id === 'audio') && <em className="adm-menu-badge">DEV</em>}
              </button>
            ))}
          </div>
        )}
        {tab === null && hub !== null && (
          <div className="adm-body adm-menu">
            <div className="adm-menu-grid">
              {hubItems.map(([k, label, Icon]) => (
                <button key={k} type="button" className="adm-menu-tile" onClick={() => setTab(k)}>
                  <Icon />
                  <span>{label}</span>
                  {k === 'bugs' && openBugCount > 0 && <b className="adm-menu-badge">{openBugCount}</b>}
                  {k === 'protected' && <b className="adm-menu-badge">{protectedArtCount(siteData)}</b>}
                </button>
              ))}
            </div>
          </div>
        )}
        {manageUser && <UserManageModal userId={manageUser} isSelf={manageUser === currentUser.id} onClose={() => setManageUser(null)} onChanged={() => { if (tab === 'users') void loadUsers(userQuery); }} flash={flash} />}
        {rewardPreview && createPortal(<WinRewardModal authUser={currentUser} preview onClose={() => setRewardPreview(false)} />, document.body)}


        {err && <p className="pvp-err adm-msg" role="alert">{err}</p>}
        {notice && <p className="adm-ok adm-msg" role="status">{notice}</p>}

        {tab !== null && <div key={tab} className={'adm-body' + (tab === 'promo' || tab === 'animstudio' || tab === 'audiostudio' ? ' adm-body--fixed' : '')}>
          {tab === 'events' && (
            <section className="adm-sec win-reward-launch">
              <h3>Custom Leader Win Rewards {rewardsLive && <b className="win-reward-live">Live</b>}</h3>
              <p className="hm-note">{rewardsLive ? 'Live for everyone: Custom Naruto (5 Red Online Wins) and Custom Sasuke (5 Blue Online Wins).' : 'Hidden from players until you send it live. Online wins are already being counted.'}</p>
              {!rewardsLive && rewardConfirm ? (
                <div className="win-reward-launch-row">
                  <span>Send live for everyone? This can’t be undone.</span>
                  <button type="button" className="adm-btn primary" disabled={busy} onClick={() => void launchRewards()}>Confirm Send Live</button>
                  <button type="button" className="adm-btn" onClick={() => setRewardConfirm(false)}>Cancel</button>
                </div>
              ) : (
                <div className="win-reward-launch-row">
                  <button type="button" className="adm-btn" onClick={() => setRewardPreview(true)}>Preview Pop-Up</button>
                  {!rewardsLive && <button type="button" className="adm-btn primary" onClick={() => setRewardConfirm(true)}>Send Live</button>}
                </div>
              )}
            </section>
          )}
          {tab === 'events' && <AdminEventsManager currentUser={currentUser} onNotice={flash} />}
          {tab === 'promo' && (
            <Suspense fallback={<p className="hm-note">Loading Promo Studio…</p>}>
              <AdminPromoStudio />
            </Suspense>
          )}
          {tab === 'devskins' && <DevSkinsPanel />}

          {tab === 'overview' && (
            <section className="adm-sec">
              <div className="adm-sec-head">
                <h3>Live Telemetry</h3>
                <button type="button" className="hm-chip" disabled={busy} onClick={() => void loadOverview()}><RefreshIcon /> Refresh</button>
              </div>
              <div className="adm-kpis">
                <div className="adm-kpi"><small>Total Users</small><b>{stats?.totalUsers ?? '—'}</b></div>
                <div className="adm-kpi"><small>Active (5m)</small><b>{stats?.activeUsers5m ?? '—'}</b></div>
                <div className="adm-kpi"><small>Total Matches</small><b>{stats?.totalMatches ?? '—'}</b></div>
                <div className="adm-kpi"><small>Matches (24h)</small><b>{stats?.matches24h ?? '—'}</b></div>
                <div className="adm-kpi"><small>In Queue</small><b>{stats?.queueWaiting ?? '—'}</b></div>
                <div className="adm-kpi"><small>Banned</small><b>{stats?.bannedUsers ?? '—'}</b></div>
                <div className="adm-kpi"><small>Custom Assets</small><b>{stats?.customAssetsCount ?? '—'}</b></div>
                <div className="adm-kpi"><small>Card Renames</small><b>{stats?.cardOverridesCount ?? '—'}</b></div>
              </div>
            </section>
          )}

          {tab === 'users' && (
            <section className="adm-sec">
              <SendUserMessage />
              <form className="adm-search-row" onSubmit={(e) => { e.preventDefault(); void loadUsers(userQuery); }}>
                <input className="pvp-input" type="search" value={userQuery} onChange={(e) => setUserQuery(e.target.value)} placeholder="Search username or email…" />
                <button type="submit" className="hm-chip on" disabled={busy}>Search</button>
              </form>
              <div className="hm-chips adm-user-filters">
                {(['all', 'newest', 'banned', 'flagged'] as const).map((f) => (
                  <button key={f} type="button" className={'hm-chip' + (userFilter === f ? ' on' : '')} onClick={() => setUserFilter(f)}>{f[0].toUpperCase() + f.slice(1)}</button>
                ))}
              </div>
              <div className="adm-list">
                {users.map((u) => (
                  <div key={u.id} className={'adm-row' + (u.banned ? ' banned' : '')}>
                    <div className="adm-row-main">
                      <b>@{u.username} {u.banned && <span className="adm-tag bad">BANNED</span>}</b>
                      <small>{u.email || 'Username-only'}</small>
                      <small className="adm-nums">ELO {u.elo} · {u.wins}W-{u.losses}L{u.banReason ? ' · ' + u.banReason : ''}</small>
                    </div>
                    <div className="adm-row-acts">
                      <select
                        aria-label={'Role for ' + u.username}
                        className="adm-select"
                        disabled={u.id === currentUser.id}
                        value={u.role}
                        onChange={(e) => void handleRoleChange(u.id, e.target.value as UserRole)}
                      >
                        <option value="player">player</option>
                        <option value="mod">mod</option>
                        <option value="admin">admin</option>
                      </select>
                      <button
                        type="button"
                        className={'hm-chip' + (u.banned ? '' : ' danger')}
                        disabled={u.id === currentUser.id}
                        onClick={() => void handleBanToggle(u)}
                      >
                        {u.banned ? 'Unban' : 'Ban'}
                      </button>
                      <button type="button" className="hm-chip" onClick={() => setManageUser(u.id)}>Manage</button>
                    </div>
                  </div>
                ))}
                {!busy && users.length === 0 && <p className="hm-note">No users found.</p>}
              </div>
            </section>
          )}

          {tab === 'profanity' && <ProfanityPanel currentUserId={currentUser.id} flash={flash} fail={failMsg} onManage={(id) => setManageUser(id)} />}

          {tab === 'matches' && (
            <section className="adm-sec">
              <div className="adm-sec-head">
                <h3>Top Leaderboard</h3>
                <button type="button" className="hm-chip" disabled={busy} onClick={() => void loadMatches()}><RefreshIcon /> Refresh</button>
              </div>
              <div className="adm-list">
                {leaders.map((r, i) => (
                  <div key={r.id} className="adm-row compact">
                    <b>#{i + 1} <span className={r.role === 'admin' ? 'dev-gold-name' : undefined}>@{r.username}</span></b>
                    <span className="adm-nums">ELO {r.elo} · {r.wins}W-{r.losses}L</span>
                  </div>
                ))}
                {leaders.length === 0 && <p className="hm-note">No ranked players yet.</p>}
              </div>

              <h3 className="adm-subhead">Recent Matches (PvP & Solo)</h3>
              <div className="adm-list">
                {matches.map((m) => (
                  <div key={m.id} className="adm-row">
                    <div className="adm-row-main">
                      <b>{m.p1Name} vs {m.p2Name}{m.mode === 'solo' && m.difficulty ? ` (${m.difficulty.charAt(0).toUpperCase() + m.difficulty.slice(1)})` : ''}</b>
                      <small>{m.mode === 'solo' ? 'Solo vs AI' : 'Room ' + m.roomCode} · {m.format} · Winner: {m.winnerSeat === 0 ? m.p1Name : m.winnerSeat === 1 ? m.p2Name : '—'} ({m.reason ?? 'win'})</small>
                    </div>
                    <div className="adm-row-acts">
                      {m.replayId && onWatchReplay && (
                        <button type="button" className="hm-chip on" onClick={() => { onClose(); onWatchReplay(m.replayId!); }}>
                          Replay
                        </button>
                      )}
                      {m.mode !== 'solo' && (
                        <button type="button" className="hm-chip danger" aria-label="Void match" onClick={() => void handleVoidMatch(m.id)}>
                          <TrashIcon /> Void
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                {!busy && matches.length === 0 && <p className="hm-note">No completed matches recorded yet.</p>}
              </div>
            </section>
          )}

          {tab === 'assets' && (
            <section className="adm-sec">
              <h3>Add Custom Art (Sleeves / Summon / Chakra)</h3>
              <form className="adm-form" onSubmit={handleAddAsset}>
                <div className="set-seg" role="radiogroup" aria-label="Asset type">
                  {(['sleeve', 'summon', 'chakra'] as const).map((k) => (
                    <button key={k} type="button" className={assetKind === k ? 'on' : ''} onClick={() => setAssetKind(k)}>
                      {k === 'sleeve' ? 'Sleeve' : k === 'summon' ? 'Summon Art' : 'Chakra Art'}
                    </button>
                  ))}
                </div>
                <input className="pvp-input" type="text" maxLength={48} value={assetName} onChange={(e) => setAssetName(e.target.value)} placeholder="Display label (e.g. Akatsuki Red Sleeve)" />
                <div className="adm-upload-row">
                  <label className="hm-chip on adm-file-btn">
                    <UploadIcon /> Upload Image
                    <input type="file" accept="image/*" onChange={(e) => void handleFileChange(e)} />
                  </label>
                  <span className="hm-note">{assetDataUrl ? 'Image ready (compressed)' : 'or paste https:// URL below'}</span>
                </div>
                {assetDataUrl && <img className="adm-preview" src={assetDataUrl} alt="Upload preview" />}
                <input className="pvp-input" type="url" value={assetUrl} onChange={(e) => { setAssetUrl(e.target.value); setAssetDataUrl(null); }} placeholder="https://... (optional if uploaded)" />
                <button type="submit" className="btn" disabled={busy}>Add Custom Art Live</button>
              </form>

              <h3 className="adm-subhead">Live Custom Assets ({siteData.assets.length})</h3>
              <div className="adm-asset-grid">
                {siteData.assets.map((a) => (
                  <div key={a.id} className="adm-asset-card">
                    <ArtImg src={a.url} alt={a.name} loading="lazy" />
                    <div className="adm-asset-info">
                      <b>{a.name}</b>
                      <small>{a.kind}</small>
                    </div>
                    <button type="button" className="hm-chip danger" onClick={() => void handleDeleteAsset(a.id)}><TrashIcon /></button>
                  </div>
                ))}
                {siteData.assets.length === 0 && <p className="hm-note">No custom assets uploaded yet.</p>}
              </div>

              <h3 className="adm-subhead">Rename Cards (Live Overrides)</h3>
              <form className="adm-form" onSubmit={handleSaveOverride}>
                <input className="pvp-input" type="search" value={cardSearch} onChange={(e) => setCardSearch(e.target.value)} placeholder="Filter cards by ID or name…" />
                <select className="adm-select full" value={selectedCardId} onChange={(e) => setSelectedCardId(e.target.value)}>
                  {filteredCards.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.id.startsWith('SAMPLE-') ? '' : c.id + ' — '}{siteData.cardOverrides[c.id]?.displayName || c.name.en}
                    </option>
                  ))}
                </select>
                <input className="pvp-input" type="text" maxLength={80} value={overrideName} onChange={(e) => setOverrideName(e.target.value)} placeholder="Custom display name" />
                <input className="pvp-input" type="text" maxLength={120} value={overrideSubtitle} onChange={(e) => setOverrideSubtitle(e.target.value)} placeholder="Optional subtitle / note" />
                <div className="adm-btn-row">
                  <button type="submit" className="btn" disabled={busy}>Save Card Name</button>
                  {siteData.cardOverrides[selectedCardId] && (
                    <button type="button" className="btn ghost" disabled={busy} onClick={() => void handleResetOverride(selectedCardId)}>Reset Default</button>
                  )}
                </div>
              </form>

              {Object.keys(siteData.cardOverrides).length > 0 && (
                <div className="adm-list">
                  {Object.entries(siteData.cardOverrides).map(([cid, ov]) => (
                    <div key={cid} className="adm-row compact">
                      <span><b>{cid}</b> → {ov.displayName}</span>
                      <button type="button" className="hm-chip danger" onClick={() => void handleResetOverride(cid)}>Reset</button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {(tab === 'masks' || tab === 'holo' || tab === 'emboss' || tab === 'border') && (
            <HoloMaskEditor
              key={tab}
              mode={tab === 'masks' ? 'mask' : tab}
              initialArtId={maskArtId}
              onSwitchMode={(next: HoloEditorMode, artId?: string) => {
                setMaskArtId(artId);
                setTab(next === 'mask' ? 'masks' : next);
              }}
            />
          )}

          {tab === 'cutin' && <CutInEditor />}
          {tab === 'animstudio' && <AnimationStudio />}
          {tab === 'ipa' && <IpaBetaPanel />}
          {tab === 'stats' && <GameStatsPanel />}
          {tab === 'audiostudio' && <AudioStudio />}
          {tab === 'altart' && <AltArtRegistrar />}
          {tab === 'cardeditor' && <CardEditorPanel siteData={siteData} flash={flash} fail={failMsg} />}
          {tab === 'protected' && <ProtectedArtPanel flash={flash} fail={failMsg} />}
          {tab === 'cosmetics' && <CosmeticsManagerPanel flash={flash} fail={failMsg} />}
          {tab === 'cards' && <CustomCardCreator fail={failMsg} flash={(m) => { setNotice(m); setErr(null); }} onEditMask={(id) => { setMaskArtId(id); setTab('masks'); }} />}
          {tab === 'site' && (
            <section className="adm-sec">
              <form className="adm-form" onSubmit={handleSaveSiteConfig}>
                <div className="set-row">
                  <span className="set-label">Announcement Banner<small>Show a live banner at the top of Home</small></span>
                  <button type="button" role="switch" aria-checked={cfg.announcement_enabled} className={'set-switch' + (cfg.announcement_enabled ? ' on' : '')} onClick={() => setCfg({ ...cfg, announcement_enabled: !cfg.announcement_enabled })}><i /></button>
                </div>
                <div className="set-seg" role="radiogroup" aria-label="Banner style">
                  {(['info', 'warning', 'maintenance'] as const).map((t) => (
                    <button key={t} type="button" className={cfg.announcement_type === t ? 'on' : ''} onClick={() => setCfg({ ...cfg, announcement_type: t })}>{t}</button>
                  ))}
                </div>
                <input className="pvp-input" type="text" maxLength={300} value={cfg.announcement_text} onChange={(e) => setCfg({ ...cfg, announcement_text: e.target.value })} placeholder="Announcement text…" />

                <div className="set-row">
                  <span className="set-label">Lock Site for Maintenance<small>Locks the entire site for everyone except admins (non-admins see a maintenance screen with standard Sign In).</small></span>
                  <button type="button" role="switch" aria-checked={cfg.maintenance_mode} className={'set-switch' + (cfg.maintenance_mode ? ' on' : '')} onClick={() => setCfg({ ...cfg, maintenance_mode: !cfg.maintenance_mode })}><i /></button>
                </div>

                <label className="auth-field">
                  <span>Site Tagline (optional)</span>
                  <input className="pvp-input" type="text" maxLength={140} value={cfg.site_tagline} onChange={(e) => setCfg({ ...cfg, site_tagline: e.target.value })} placeholder="Shown in footer when set" />
                </label>
                <label className="auth-field">
                  <span>X Profile URL</span>
                  <input className="pvp-input" type="url" value={cfg.x_url} onChange={(e) => setCfg({ ...cfg, x_url: e.target.value })} />
                </label>
                <label className="auth-field">
                  <span>Discord Invite URL (optional)</span>
                  <input className="pvp-input" type="url" value={cfg.discord_url ?? ''} onChange={(e) => setCfg({ ...cfg, discord_url: e.target.value })} placeholder="https://discord.gg/..." />
                </label>
                <label className="auth-field">
                  <span>GitHub Repo URL</span>
                  <input className="pvp-input" type="url" value={cfg.github_url} onChange={(e) => setCfg({ ...cfg, github_url: e.target.value })} />
                </label>
                <label className="auth-field">
                  <span>Donation / Support Link (optional)</span>
                  <input className="pvp-input" type="url" value={cfg.donation_url} onChange={(e) => setCfg({ ...cfg, donation_url: e.target.value })} placeholder="https://ko-fi.com/yourname" />
                  <small className="adm-hint">Ko-fi is 0% platform fee and supports Apple Pay, PayPal, and cards — paste your link here to activate the Support button globally.</small>
                </label>

                <button type="submit" className="btn" disabled={busy}>Save Site Settings</button>
              </form>
            </section>
          )}

          {tab === 'news' && (
            <NewsPublisherPanel
              siteData={siteData}
              cfg={cfg}
              setCfg={setCfg}
              onSaveLinks={handleSaveSiteConfig}
              onPublishBanner={handlePublishNews}
              onClearBanner={handleClearNews}
              newsTag={newsTag}
              setNewsTag={setNewsTag}
              newsTitle={newsTitle}
              setNewsTitle={setNewsTitle}
              newsBody={newsBody}
              setNewsBody={setNewsBody}
              busy={busy}
              flash={flash}
              fail={failMsg}
            />
          )}

          {tab === 'bugs' && (
            <section className="adm-sec">
              <div className="adm-sec-head">
                <h3>Player Bug Reports</h3>
                <button type="button" className="hm-chip" disabled={busy} onClick={() => void loadBugs(bugFilter)}><RefreshIcon /> Refresh</button>
              </div>
              <div className="hm-chips">
                {(['open', 'resolved', 'all'] as const).map((f) => (
                  <button key={f} type="button" className={'hm-chip ' + (bugFilter === f ? 'on' : '')} onClick={() => setBugFilter(f)}>
                    {f === 'open' ? `Open (${openBugCount})` : f === 'resolved' ? 'Resolved' : 'All'}
                  </button>
                ))}
              </div>
              {bugs.length === 0 ? (
                <p className="hm-note">No {bugFilter === 'all' ? '' : bugFilter + ' '}bug reports.</p>
              ) : (
                <div className="adm-list">
                  {bugs.map((b) => (
                    <div key={b.id} className={'adm-row adm-bug' + (b.status === 'resolved' ? ' resolved' : '')}>
                      <div className="adm-row-main">
                        <div className="adm-bug-meta">
                          <span className={'adm-tag' + (b.status === 'open' ? ' warn' : ' ok')}>{b.status.toUpperCase()}</span>
                          <span className="adm-tag">{b.category}</span>
                          <b>{b.username ? '@' + b.username : 'Guest'}</b>
                          <small>{new Date(b.createdAt).toLocaleString()}</small>
                        </div>
                        <p className="adm-bug-msg">{b.message}</p>
                        {b.context && <small className="adm-bug-ctx">{b.context}</small>}
                      </div>
                      <div className="adm-row-acts">
                        <button type="button" className="hm-chip on" disabled={busy} onClick={() => void handleBugStatus(b.id, b.status === 'open' ? 'resolved' : 'open')}>
                          {b.status === 'open' ? 'Resolve' : 'Reopen'}
                        </button>
                        <button type="button" className="hm-chip set-danger" aria-label="Delete bug report" disabled={busy} onClick={() => void handleDeleteBug(b.id)}>
                          <TrashIcon />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>}
      </div>
    </div>,
    document.body
  );
}
