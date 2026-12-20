import { useState, type FormEvent } from 'react';
import { loginAccount, logoutAccount, registerAccount, type AuthUser } from '../lib/auth';
import { savePlayerName } from '../lib/pvp';
import { LogOutIcon, ShieldIcon, SheetHead, UserIcon } from './Icons';

interface AuthSheetProps {
  user: AuthUser | null;
  prompt?: string | null;
  onAuth: (user: AuthUser | null) => void;
  onOpenAdmin?: () => void;
  onClose: () => void;
}

export function AuthSheet({ user, prompt, onAuth, onOpenAdmin, onClose }: AuthSheetProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [showEmail, setShowEmail] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    try {
      const nextUser =
        mode === 'login'
          ? await loginAccount({ identifier: identifier.trim(), password })
          : await registerAccount({ username: username.trim(), email: showEmail ? email.trim() || undefined : undefined, password });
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
                  <b>@{user.username}</b>
                  {user.role !== 'player' && <span className={'auth-role r-' + user.role}>{user.role.toUpperCase()}</span>}
                </div>
                {user.email && <small>{user.email}</small>}
              </div>
            </div>
            <div className="auth-stats">
              <div><small>ELO</small><b>{user.elo}</b></div>
              <div><small>WINS</small><b>{user.wins}</b></div>
              <div><small>LOSSES</small><b>{user.losses}</b></div>
            </div>
            {user.role === 'admin' && onOpenAdmin && (
              <button type="button" className="btn" onClick={() => { onClose(); onOpenAdmin(); }}>
                <ShieldIcon /> Open Admin Portal
              </button>
            )}
            <button type="button" className="btn ghost" disabled={busy} onClick={handleLogout}>
              <LogOutIcon /> {busy ? 'Signing out…' : 'Sign Out'}
            </button>
          </div>
        ) : (
          <form className="auth-form" onSubmit={handleSubmit}>
            {prompt && <p className="auth-prompt">{prompt}</p>}
            <div className="set-seg auth-tabs" role="tablist">
              <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'on' : ''} onClick={() => { setMode('login'); setErr(null); }}>Sign In</button>
              <button type="button" role="tab" aria-selected={mode === 'register'} className={mode === 'register' ? 'on' : ''} onClick={() => { setMode('register'); setErr(null); }}>Create Account</button>
            </div>

            {mode === 'login' ? (
              <label className="auth-field">
                <span>Username</span>
                <input type="text" autoComplete="username" required value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder="Username (or admin email)" />
              </label>
            ) : (
              <>
                <label className="auth-field">
                  <span>Username</span>
                  <input type="text" autoComplete="username" required minLength={3} maxLength={18} value={username} onChange={(e) => setUsername(e.target.value)} placeholder="3-18 chars (letters, numbers, _ -)" />
                </label>
                <p className="auth-foot-note auth-note-left">Username &amp; password only — no email required.</p>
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
