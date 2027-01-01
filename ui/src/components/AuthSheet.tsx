import { t as tr, useI18n } from '../i18n';
import { useState, type CSSProperties, type FormEvent } from 'react';
import { changeUsername, loginAccount, logoutAccount, registerAccount, canUseAltLeaders, canUseGoldLeaders, copyText, inviteLink, REF_CODE_KEY, type AuthUser } from '../lib/auth';
import { savePlayerName } from '../lib/pvp';
import { LogOutIcon, ShieldIcon, SheetHead, UserIcon } from './Icons';

/** Completed years since the birth date, by the device's local date. */
function ageOn(y: number, m: number, d: number, now = new Date()): number {
  let age = now.getFullYear() - y;
  const tm = now.getMonth() + 1;
  if (tm < m || (tm === m && now.getDate() < d)) age--;
  return age;
}

function daysInMonth(y: number, m: number): number {
  return m ? new Date(y || 2000, m, 0).getDate() : 31;
}

/** Keep optional analytics off for an underage visitor without depending on the consent module. */
function disableOptionalAnalytics() {
  try {
    localStorage.setItem('naruto_tcg_cookie_consent_v1', JSON.stringify({ version: 1, essential: true, analytics: false, decidedAt: new Date().toISOString() }));
    window.dispatchEvent(new CustomEvent('naruto-tcg:consent-changed'));
  } catch { /* private mode */ }
}

const dobSelect: CSSProperties = { height: 42, minWidth: 0, padding: '0 8px', borderRadius: 10, border: '1px solid rgba(255,255,255,.12)', background: 'rgba(8,12,24,.9)', color: 'var(--surface-textPrimary)', font: "500 14px 'Poppins', sans-serif", outline: 'none' };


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
  const [birthMonth, setBirthMonth] = useState('');
  const [birthDay, setBirthDay] = useState('');
  const [birthYear, setBirthYear] = useState('');
  const [ageBlocked, setAgeBlocked] = useState(false);
  const { locale } = useI18n();
  const thisYear = new Date().getFullYear();
  const monthNames = Array.from({ length: 12 }, (_, i) => new Intl.DateTimeFormat(locale, { month: 'short' }).format(new Date(2000, i, 1)));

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
      setRenameErr(ex instanceof Error ? ex.message : tr('auth.changeFailed'));
    } finally {
      setRenameBusy(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    const dob = { y: Number(birthYear), m: Number(birthMonth), d: Number(birthDay) };
    if (mode === 'register') {
      if (!dob.y || !dob.m || !dob.d) { setErr(tr('auth.dobRequired')); return; }
      if (ageOn(dob.y, dob.m, dob.d) < 14) {
        // 13 and under: send nothing and drop everything typed in this form.
        disableOptionalAnalytics();
        setUsername(''); setEmail(''); setPassword(''); setRef('');
        setBirthMonth(''); setBirthDay(''); setBirthYear('');
        setAgeBlocked(true);
        return;
      }
    }
    setBusy(true);
    try {
      const nextUser =
        mode === 'login'
          ? await loginAccount({ identifier: identifier.trim(), password })
          : await registerAccount({ username: username.trim(), email: showEmail ? email.trim() || undefined : undefined, password, ref: ref.trim() || undefined, birthYear: dob.y, birthMonth: dob.m, birthDay: dob.d });
      if (mode === 'register') { try { sessionStorage.removeItem(REF_CODE_KEY); } catch { /* ignore */ } }
      savePlayerName(nextUser.username);
      onAuth(nextUser);
    } catch (ex) {
      setErr(ex instanceof Error ? (ex.message === 'Only one account per player is allowed.' ? tr('auth.signupLimit') : ex.message) : tr('auth.failed'));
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
      <div className="hm-sheet auth-sheet" role="dialog" aria-label={user ? tr('common.account') : tr('common.signIn')} onClick={(e) => e.stopPropagation()}>
        <SheetHead title={user ? tr('common.account') : mode === 'login' ? tr('common.signIn') : tr('auth.createAccount')} onClose={onClose} />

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
              <div className="auth-refer-head"><b>{tr('auth.changeUsername')}</b></div>
              {canRename ? (
                <form className="acct-rename" onSubmit={handleRename}>
                  <div className="acct-rename-row">
                    <input className="pvp-input" type="text" maxLength={18} value={newName} placeholder={user.username} autoComplete="off" spellCheck={false} aria-label={tr('auth.newUsername')}
                      onChange={(e) => { setNewName(e.target.value); setRenameOk(false); }} />
                    <button type="submit" className="btn" disabled={renameBusy || !newName.trim() || newName.trim() === user.username}>{renameBusy ? tr('common.saving') : tr('common.save')}</button>
                  </div>
                  <small>{isDevAcct ? tr('auth.unlimitedDev') : tr('auth.oneChange')}</small>
                  {renameErr && <p className="pvp-err" role="alert">{renameErr}</p>}
                  {renameOk && <small className="acct-rename-ok" role="status">{tr('auth.usernameUpdated')}</small>}
                            {onOpenLeaderboard && (
              <button type="button" className="btn ghost" onClick={() => { onClose(); onOpenLeaderboard(); }}>{tr('auth.publicLb')}</button>
            )}
          </form>
              ) : (
                <span className="acct-rename-used">{tr('auth.changeUsed')}</span>
              )}
            </div>
            <div className="auth-stats">
              <div><small>ELO</small><b>{user.elo}</b></div>
              <div><small>{tr('auth.wins')}</small><b>{user.wins}</b></div>
              <div><small>{tr('auth.losses')}</small><b>{user.losses}</b></div>
            </div>
            {onOpenLeaderboard && (
              <button type="button" className="btn ghost" onClick={() => { onClose(); onOpenLeaderboard(); }}>{tr('auth.lbHistory')}</button>
            )}
            {user.role === 'admin' && onOpenAdmin && (
              <button type="button" className="btn" onClick={() => { onClose(); onOpenAdmin(); }}>
                <ShieldIcon />  {tr('auth.openAdmin')}
              </button>
            )}
            <div className="auth-card auth-refer">
              <div className="auth-refer-head"><b>{tr('auth.referFriend')}</b><small>{inviteLink(user.username).replace('https://', '')}</small></div>
              <button type="button" className="btn ghost" onClick={async () => { if (await copyText(inviteLink(user.username))) { setCopied(true); setTimeout(() => setCopied(false), 1800); } }}>
                {copied ? tr('common.copied') : tr('common.copyInvite')}
              </button>
              <p className="auth-foot-note auth-note-left">
                {canUseAltLeaders(user)
                  ? tr('auth.altUnlocked') + ((user.referralCount ?? 0) > 0 ? ' · ' + ((user.referralCount ?? 0) === 1 ? tr('auth.referred', { n: user.referralCount ?? 0 }) : tr('auth.referredPlural', { n: user.referralCount ?? 0 })) : '')
                  : tr('auth.referAltProgress', { n: Math.min(user.referralCount ?? 0, 1) })}
                <br />
                {canUseGoldLeaders(user) ? tr('auth.goldUnlocked') : tr('auth.goldProgress', { n: Math.min(user.referralCount ?? 0, 5) })}
              </p>
            </div>
            <button type="button" className="btn ghost" disabled={busy} onClick={handleLogout}>
              <LogOutIcon /> {busy ? tr('auth.signingOut') : tr('common.signOut')}
            </button>
          </div>
        ) : ageBlocked ? (
            <div className="auth-form" role="alert">
              <p className="auth-prompt">{tr('auth.ageBlocked')}</p>
              <button type="button" className="btn" onClick={onClose}>{tr('common.close')}</button>
            </div>
          ) : (
          <form key={mode} className="auth-form" onSubmit={handleSubmit}>
            {prompt && <p className="auth-prompt">{prompt}</p>}
            <div className="set-seg auth-tabs" role="tablist">
              <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'on' : ''} onClick={() => { setMode('login'); setErr(null); }}>{tr('common.signIn')}</button>
              <button type="button" role="tab" aria-selected={mode === 'register'} className={mode === 'register' ? 'on' : ''} onClick={() => { setMode('register'); setErr(null); }}>{tr('auth.createAccount')}</button>
            </div>

            {mode === 'login' ? (
              <label className="auth-field">
                <span>{tr('auth.username')}</span>
                <input type="text" autoComplete="username" required value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder={tr('auth.username')} />
              </label>
            ) : (
              <>
                <label className="auth-field">
                  <span>{tr('auth.username')}</span>
                  <input type="text" autoComplete="username" required minLength={3} maxLength={18} value={username} onChange={(e) => setUsername(e.target.value)} placeholder={tr('auth.usernameHint')} />
                </label>
                <p className="auth-foot-note auth-note-left">{tr('auth.noEmail')}</p>
                <label className="auth-field">
                  <span>{tr('auth.referredBy')}</span>
                  <input type="text" autoComplete="off" maxLength={19} value={ref} onChange={(e) => setRef(e.target.value)} placeholder={tr('auth.friendUsername')} />
                </label>
                {showEmail ? (
                  <label className="auth-field">
                    <span>{tr('auth.emailOptional')}</span>
                    <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={tr('auth.optionalEmail')} />
                  </label>
                ) : (
                  <button type="button" className="auth-email-toggle" onClick={() => setShowEmail(true)}>{tr('auth.adminEmail')}</button>
                )}
              </>
            )}

            {mode === 'register' && (
              <div className="auth-field" role="group" aria-label={tr('auth.dob')}>
                <span>{tr('auth.dob')}</span>
                <div style={{ display: 'grid', gridTemplateColumns: '1.3fr .8fr 1fr', gap: 8 }}>
                  <select aria-label={tr('auth.dobMonth')} required style={dobSelect} value={birthMonth} onChange={(e) => { setBirthMonth(e.target.value); if (Number(birthDay) > daysInMonth(Number(birthYear), Number(e.target.value))) setBirthDay(''); }}>
                    <option value="">{tr('auth.dobMonth')}</option>
                    {monthNames.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}
                  </select>
                  <select aria-label={tr('auth.dobDay')} required style={dobSelect} value={birthDay} onChange={(e) => setBirthDay(e.target.value)}>
                    <option value="">{tr('auth.dobDay')}</option>
                    {Array.from({ length: daysInMonth(Number(birthYear), Number(birthMonth)) }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
                  </select>
                  <select aria-label={tr('auth.dobYear')} required style={dobSelect} value={birthYear} onChange={(e) => { setBirthYear(e.target.value); if (Number(birthDay) > daysInMonth(Number(e.target.value), Number(birthMonth))) setBirthDay(''); }}>
                    <option value="">{tr('auth.dobYear')}</option>
                    {Array.from({ length: 121 }, (_, i) => <option key={i} value={thisYear - i}>{thisYear - i}</option>)}
                  </select>
                </div>
              </div>
            )}

            <label className="auth-field">
              <span>{tr('auth.password')}</span>
              <input type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={6} maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} placeholder={tr('auth.passwordHint')} />
            </label>

            {err && <p className="pvp-err" role="alert">{err}</p>}

            <button type="submit" className="btn" disabled={busy}>
              {busy ? tr('auth.pleaseWait') : mode === 'login' ? tr('common.signIn') : tr('auth.createFree')}
            </button>
            {mode === 'register' && <p className="auth-foot-note">{tr('auth.agree')} <a href="/privacy" target="_blank" rel="noopener noreferrer">{tr('home.privacy')}</a>.</p>}
            <p className="auth-foot-note">{tr('auth.guestNote')}</p>
          </form>
        )}
      </div>
    </div>
  );
}
