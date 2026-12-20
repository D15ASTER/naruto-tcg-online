import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { CARDS } from '../../../data/cards';
import { apiFetch, type AuthUser, type UserRole } from '../lib/auth';
import { getSiteData, refreshSiteData, type PublicSiteData, type SiteConfig } from '../lib/siteConfig';
import { HoloMaskEditor } from './HoloMaskEditor';
import { CloseIcon, RefreshIcon, ShieldIcon, TrashIcon, UploadIcon } from './Icons';

type Tab = 'overview' | 'users' | 'matches' | 'assets' | 'masks' | 'site';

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
  roomCode: string;
  format: string;
  p1Name: string;
  p2Name: string;
  winnerSeat: number | null;
  reason: string | null;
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

export function AdminPortal({ currentUser, onClose }: { currentUser: AuthUser; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('overview');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Overview
  const [stats, setStats] = useState<AdminStats | null>(null);
  // Users
  const [userQuery, setUserQuery] = useState('');
  const [users, setUsers] = useState<AuthUser[]>([]);
  // Matches & Leaderboard
  const [matches, setMatches] = useState<AdminMatch[]>([]);
  const [leaders, setLeaders] = useState<LeaderboardRow[]>([]);
  // Site data (Assets, Card Overrides, Config)
  const [siteData, setSiteData] = useState<PublicSiteData>(getSiteData);
  const [cfg, setCfg] = useState<SiteConfig>(getSiteData().config);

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
      const data = await apiFetch<{ users: AuthUser[] }>('/api/admin/users?limit=50&q=' + encodeURIComponent(q));
      setUsers(data.users ?? []);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Failed to load users'); }
    finally { setBusy(false); }
  }, []);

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

  useEffect(() => {
    if (tab === 'overview') void loadOverview();
    else if (tab === 'users') void loadUsers(userQuery);
    else if (tab === 'matches') void loadMatches();
    else if (tab === 'assets' || tab === 'site' || tab === 'masks') void loadSite();
  }, [tab, loadOverview, loadUsers, loadMatches, loadSite]);

  // Sync card override editor when selected card changes
  useEffect(() => {
    const ov = siteData.cardOverrides[selectedCardId];
    const base = CARDS.find((c) => c.id === selectedCardId);
    setOverrideName(ov?.displayName ?? base?.name.en ?? '');
    setOverrideSubtitle(ov?.subtitle ?? '');
  }, [selectedCardId, siteData.cardOverrides]);

  const filteredCards = useMemo(() => {
    const q = cardSearch.trim().toLowerCase();
    if (!q) return CARDS.slice(0, 40);
    return CARDS.filter((c) => c.id.toLowerCase().includes(q) || (c.name.en ?? '').toLowerCase().includes(q)).slice(0, 40);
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

  const TABS: readonly [Tab, string][] = [
    ['overview', 'Overview'],
    ['users', 'Users'],
    ['matches', 'Matches'],
    ['assets', 'Assets & Cards'],
    ['masks', 'Holo Masks'],
    ['site', 'Site'],
  ];

  return (
    <div className="adm-overlay" role="dialog" aria-label="Admin Portal">
      <div className="adm-shell">
        <header className="adm-head">
          <div className="adm-title">
            <ShieldIcon />
            <div>
              <h2>Site Management / Admin Portal</h2>
              <small>@{currentUser.username} · narutotcgonline.com</small>
            </div>
          </div>
          <button type="button" className="sheet-x" aria-label="Close Admin Portal" onClick={onClose}><CloseIcon /></button>
        </header>

        <nav className="adm-tabs" role="tablist">
          {TABS.map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
              {label}
            </button>
          ))}
        </nav>

        {err && <p className="pvp-err adm-msg" role="alert">{err}</p>}
        {notice && <p className="adm-ok adm-msg" role="status">{notice}</p>}

        <div className="adm-body">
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
              <form className="adm-search-row" onSubmit={(e) => { e.preventDefault(); void loadUsers(userQuery); }}>
                <input className="pvp-input" type="search" value={userQuery} onChange={(e) => setUserQuery(e.target.value)} placeholder="Search username or email…" />
                <button type="submit" className="hm-chip on" disabled={busy}>Search</button>
              </form>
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
                    </div>
                  </div>
                ))}
                {!busy && users.length === 0 && <p className="hm-note">No users found.</p>}
              </div>
            </section>
          )}

          {tab === 'matches' && (
            <section className="adm-sec">
              <div className="adm-sec-head">
                <h3>Top Leaderboard</h3>
                <button type="button" className="hm-chip" disabled={busy} onClick={() => void loadMatches()}><RefreshIcon /> Refresh</button>
              </div>
              <div className="adm-list">
                {leaders.map((r, i) => (
                  <div key={r.id} className="adm-row compact">
                    <b>#{i + 1} @{r.username}</b>
                    <span className="adm-nums">ELO {r.elo} · {r.wins}W-{r.losses}L</span>
                  </div>
                ))}
                {leaders.length === 0 && <p className="hm-note">No ranked players yet.</p>}
              </div>

              <h3 className="adm-subhead">Recent PvP Matches</h3>
              <div className="adm-list">
                {matches.map((m) => (
                  <div key={m.id} className="adm-row">
                    <div className="adm-row-main">
                      <b>{m.p1Name} vs {m.p2Name}</b>
                      <small>Room {m.roomCode} · {m.format} · Winner: {m.winnerSeat === 0 ? m.p1Name : m.winnerSeat === 1 ? m.p2Name : '—'} ({m.reason ?? 'win'})</small>
                    </div>
                    <button type="button" className="hm-chip danger" aria-label="Void match" onClick={() => void handleVoidMatch(m.id)}>
                      <TrashIcon /> Void
                    </button>
                  </div>
                ))}
                {!busy && matches.length === 0 && <p className="hm-note">No completed PvP matches recorded yet.</p>}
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
                    <img src={a.url} alt={a.name} loading="lazy" />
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

          {tab === 'masks' && <HoloMaskEditor />}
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
                  <span>GitHub Repo URL</span>
                  <input className="pvp-input" type="url" value={cfg.github_url} onChange={(e) => setCfg({ ...cfg, github_url: e.target.value })} />
                </label>

                <button type="submit" className="btn" disabled={busy}>Save Site Settings</button>
              </form>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
