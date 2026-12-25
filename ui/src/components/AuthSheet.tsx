import { useState, type FormEvent } from 'react';
import { changeUsername, loginAccount, logoutAccount, registerAccount, canUseAltLeaders, canUseGoldLeaders, copyText, inviteLink, REF_CODE_KEY, type AuthUser } from '../lib/auth';
import { savePlayerName } from '../lib/pvp';
import { LogOutIcon, ShieldIcon, SheetHead, UserIcon } from './Icons';

interface AuthSheetProps {
  user: AuthUser | null;
  prompt?: string | null;
  onAuth: (user: AuthUser | null) => void;
  onOpenAdmin?: () => void;
  onOpenLeaderboard?: () => void;
  onClose: () => void;
}

export function AuthSheet({ user, prompt, onAuth, onOpenAdmin, onOpenLeaderboard, onClose }: AuthSheetProps) {
  const [mode, setMode] = useState<'login' | 'register'>(() => { try { return sessionStorage.getItem(REF_CODE_KEY) ? 'register' : 'login'; } catch { return 'login'; } });
  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [showEmail, setShowEmail] = useState(false);
  const [ref, setRef] = useState(() => { try { return sessionStorage.getItem(REF_CODE_KEY) ?? ''; } catch { return ''; } });
  const [copied, setCopied] = useState(false);
  const [newName, setNewName] = useState(user?.username ?? '');
  const [renameBusy, setRenameBusy] = useState(false);
  const [renameErr, setRenameErr] = useState<string | null>(null);
  const [renameOk, setRenameOk] = useState(false);

  const isDevAcct = user?.role === 'admin';
  const canRename = Boolean(user && (isDevAcct || (user.usernameChanges ?? 0) < 1));
  const handleRename = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setRenameErr(null);
    setRenameOk(false);
    setRenameBusy(true);
    try {
      const next = await changeUsername(newName.trim());
      savePlayerName(next.username);
      onAuth(next);
      setNewName(next.username);
      setRenameOk(true);
    } catch (ex) {
      setRenameErr(ex instanceof Error ? ex.message : 'Could not change username');
    } finally {
      setRenameBusy(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    try {
      const nextUser =
        mode === 'login'
          ? await loginAccount({ identifier: identifier.trim(), password })
          : await registerAccount({ username: username.trim(), email: showEmail ? email.trim() || undefined : undefined, password, ref: ref.trim() || undefined });
      if (mode === 'register') { try { sessionStorage.removeItem(REF_CODE_KEY); } catch { /* ignore */ } }
      savePlayerName(nextUser.username);
      onAuth(nextUser);
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Authentication failed');
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    setBusy(true);
    try {
      await logoutAccount();
      onAuth(null);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="scrim hm-scrim" onClick={onClose}>
      <div className="hm-sheet auth-sheet" role="dialog" aria-label={user ? 'Account' : 'Sign In'} onClick={(e) => e.stopPropagation()}>
        <SheetHead title={user ? 'Account' : mode === 'login' ? 'Sign In' : 'Create Account'} onClose={onClose} />

        {user ? (
          <div className="auth-profile">
            <div className="auth-card">
              <div className="auth-avatar"><UserIcon /></div>
              <div className="auth-meta">
                <div className="auth-name-row">
                  <b className={isDevAcct ? 'dev-gold-name' : undefined}>@{user.username}</b>
                  {user.role !== 'player' && <span className={'auth-role r-' + user.role}>{user.role.toUpperCase()}</span>}
                </div>
                {user.email && <small>{user.email}</small>}
              </div>
            </div>
            <div className="auth-card acct-rename">
              <div className="auth-refer-head"><b>Change Username</b></div>
              {canRename ? (
                <form className="acct-rename" onSubmit={handleRename}>
                  <div className="acct-rename-row">
                    <input className="pvp-input" type="text" maxLength={18} value={newName} placeholder={user.username} autoComplete="off" spellCheck={false} aria-label="New username"
                      onChange={(e) => { setNewName(e.target.value); setRenameOk(false); }} />
                    <button type="submit" className="btn" disabled={renameBusy || !newName.trim() || newName.trim() === user.username}>{renameBusy ? 'Saving…' : 'Save'}</button>
                  </div>
                  <small>{isDevAcct ? 'Unlimited changes (Dev)' : '1 free username change available'}</small>
                  {renameErr && <p className="pvp-err" role="alert">{renameErr}</p>}
                  {renameOk && <small className="acct-rename-ok" role="status">Username updated.</small>}
                            {onOpenLeaderboard && (
              <button type="button" className="btn ghost" onClick={() => { onClose(); onOpenLeaderboard(); }}>Public Leaderboard</button>
            )}
          </form>
              ) : (
                <span className="acct-rename-used">Username change used (1/1)</span>
              )}
            </div>
            <div className="auth-stats">
              <div><small>ELO</small><b>{user.elo}</b></div>
              <div><small>WINS</small><b>{user.wins}</b></div>
              <div><small>LOSSES</small><b>{user.losses}</b></div>
            </div>
            {onOpenLeaderboard && (
              <button type="button" className="btn ghost" onClick={() => { onClose(); onOpenLeaderboard(); }}>Leaderboard &amp; Match History</button>
            )}
            {user.role === 'admin' && onOpenAdmin && (
              <button type="button" className="btn" onClick={() => { onClose(); onOpenAdmin(); }}>
                <ShieldIcon /> Open Admin Portal
              </button>
            )}
            <div className="auth-card auth-refer">
              <div className="auth-refer-head"><b>Refer a Friend</b><small>{inviteLink(user.username).replace('https://', '')}</small></div>
              <button type="button" className="btn ghost" onClick={async () => { if (await copyText(inviteLink(user.username))) { setCopied(true); setTimeout(() => setCopied(false), 1800); } }}>
                {copied ? 'Copied!' : 'Copy Invite Link'}
              </button>
              <p className="auth-foot-note auth-note-left">
                {canUseAltLeaders(user)
                  ? 'Alt Art Leaders unlocked' + ((user.referralCount ?? 0) > 0 ? ' · ' + user.referralCount + ' friend' + (user.referralCount === 1 ? '' : 's') + ' referred' : '')
                  : 'Refer 1 friend to unlock Alt Art Leaders (' + Math.min(user.referralCount ?? 0, 1) + '/1)'}
                <br />
                {canUseGoldLeaders(user) ? 'Gold Holo Leaders unlocked' : 'Gold Holo Leaders: ' + Math.min(user.referralCount ?? 0, 5) + '/5 referrals'}
              </p>
            </div>
            <button type="button" className="btn ghost" disabled={busy} onClick={handleLogout}>
              <LogOutIcon /> {busy ? 'Signing out…' : 'Sign Out'}
            </button>
          </div>
        ) : (
          <form key={mode} className="auth-form" onSubmit={handleSubmit}>
            {prompt && <p className="auth-prompt">{prompt}</p>}
            <div className="set-seg auth-tabs" role="tablist">
              <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'on' : ''} onClick={() => { setMode('login'); setErr(null); }}>Sign In</button>
              <button type="button" role="tab" aria-selected={mode === 'register'} className={mode === 'register' ? 'on' : ''} onClick={() => { setMode('register'); setErr(null); }}>Create Account</button>
            </div>

            {mode === 'login' ? (
              <label className="auth-field">
                <span>Username</span>
                <input type="text" autoComplete="username" required value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder="Username" />
              </label>
            ) : (
              <>
                <label className="auth-field">
                  <span>Username</span>
                  <input type="text" autoComplete="username" required minLength={3} maxLength={18} value={username} onChange={(e) => setUsername(e.target.value)} placeholder="3-18 chars (letters, numbers, _ -)" />
                </label>
                <p className="auth-foot-note auth-note-left">Username &amp; password only — no email required.</p>
                <label className="auth-field">
                  <span>Referred by (username, optional)</span>
                  <input type="text" autoComplete="off" maxLength={19} value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Friend's username" />
                </label>
                {showEmail ? (
                  <label className="auth-field">
                    <span>Email (optional)</span>
                    <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Optional email" />
                  </label>
                ) : (
                  <button type="button" className="auth-email-toggle" onClick={() => setShowEmail(true)}>Admin or optional email</button>
                )}
              </>
            )}

            <label className="auth-field">
              <span>Password</span>
              <input type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={6} maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 6 characters" />
            </label>

            {err && <p className="pvp-err" role="alert">{err}</p>}

            <button type="submit" className="btn" disabled={busy}>
              {busy ? 'Please wait…' : mode === 'login' ? 'Sign In' : 'Create Free Account'}
            </button>
            {mode === 'register' && <p className="auth-foot-note">By creating an account, you agree to our <a href="/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</a>.</p>}
            <p className="auth-foot-note">Solo Duel is always open to guests. Accounts unlock Online PvP, ELO tracking, and leaderboards.</p>
          </form>
        )}
      </div>
    </div>
  );
}
