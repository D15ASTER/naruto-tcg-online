// Admin Portal moderation: live profanity rules + account scan, and the per-user Manage pop-up (rename, unlocks, audit, delete).
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { apiFetch } from '../lib/auth';

type Rules = { extraBlocked: string[]; extraAllowed: string[]; builtInCount: number };
type Flagged = { id: string; username: string; reason: string; banned: boolean; created_at: number };
type AuditUser = { id: string; username: string; role: string; banned: boolean; wins: number; losses: number; referralCount: number; altLeadersUnlocked: boolean; usernameChanges: number; redWins: number; blueWins: number };
type Audit = { user: AuditUser; referrer: { id: string; username: string } | null; referred: { id: string; username: string; created_at: number; wins: number; losses: number; banned: boolean }[] };

const msg = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);
const enc = encodeURIComponent;
const day = (t: number) => new Date(t).toLocaleDateString();

function WordList({ title, words, onChange, disabled }: { title: string; words: string[]; onChange: (w: string[]) => void; disabled: boolean }) {
  const [draft, setDraft] = useState('');
  const add = (e: FormEvent) => {
    e.preventDefault();
    const w = draft.trim().toLowerCase();
    if (w && !words.includes(w)) onChange([...words, w]);
    setDraft('');
  };
  return (
    <div className="adm-mod-words">
      <h4>{title} <small>({words.length})</small></h4>
      <form className="adm-search-row" onSubmit={add}>
        <input className="pvp-input" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Add a word…" maxLength={30} />
        <button type="submit" className="hm-chip on" disabled={disabled || !draft.trim()}>Add</button>
      </form>
      <div className="hm-chips">
        {words.map((w) => (
          <button key={w} type="button" className="hm-chip adm-word-chip" disabled={disabled} aria-label={'Remove ' + w} onClick={() => onChange(words.filter((x) => x !== w))}>{w} ×</button>
        ))}
        {words.length === 0 && <small className="hm-note">None yet.</small>}
      </div>
    </div>
  );
}

export function ProfanityPanel({ currentUserId, onManage, flash, fail }: { currentUserId: string; onManage: (id: string, username: string) => void; flash: (m: string) => void; fail: (m: string) => void }) {
  const [rules, setRules] = useState<Rules | null>(null);
  const [flagged, setFlagged] = useState<Flagged[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<Rules>('/api/admin/profanity').then(setRules).catch((e) => fail(msg(e, 'Failed to load word lists')));
  }, [fail]);

  const save = async (next: Pick<Rules, 'extraBlocked' | 'extraAllowed'>) => {
    setBusy(true);
    try {
      setRules(await apiFetch<Rules>('/api/admin/profanity', { method: 'PUT', body: JSON.stringify(next) }));
      flash('Word lists saved live');
    } catch (e) { fail(msg(e, 'Save failed')); }
    finally { setBusy(false); }
  };

  const scan = async () => {
    setBusy(true);
    try { setFlagged((await apiFetch<{ flagged: Flagged[] }>('/api/admin/profanity/scan')).flagged ?? []); }
    catch (e) { fail(msg(e, 'Scan failed')); }
    finally { setBusy(false); }
  };

  const ban = async (f: Flagged) => {
    try {
      await apiFetch('/api/admin/users/' + enc(f.id) + '/ban', { method: 'POST', body: JSON.stringify({ banned: !f.banned, reason: f.banned ? undefined : 'Username violates site rules' }) });
      setFlagged((prev) => prev?.map((x) => (x.id === f.id ? { ...x, banned: !f.banned } : x)) ?? null);
      flash((f.banned ? 'Unbanned @' : 'Banned @') + f.username);
    } catch (e) { fail(msg(e, 'Ban failed')); }
  };

  const del = async (f: Flagged) => {
    try {
      await apiFetch('/api/admin/users/' + enc(f.id), { method: 'DELETE' });
      setFlagged((prev) => prev?.filter((x) => x.id !== f.id) ?? null);
      setConfirmDel(null);
      flash('Deleted @' + f.username);
    } catch (e) { fail(msg(e, 'Delete failed')); }
  };

  return (
    <>
      <section className="adm-sec">
        <h3>Live Blocked-Word Lists</h3>
        <p className="hm-note">{rules ? rules.builtInCount + ' built-in blocked words are always active.' : 'Loading…'} Changes apply to new sign-ups and renames immediately.</p>
        {rules && (
          <>
            <WordList title="Extra Blocked Words" words={rules.extraBlocked} disabled={busy} onChange={(w) => void save({ extraBlocked: w, extraAllowed: rules.extraAllowed })} />
            <WordList title="Allowlist Exceptions" words={rules.extraAllowed} disabled={busy} onChange={(w) => void save({ extraBlocked: rules.extraBlocked, extraAllowed: w })} />
          </>
        )}
      </section>
      <section className="adm-sec">
        <div className="adm-sec-head">
          <h3>Scan Accounts</h3>
          <button type="button" className="adm-btn primary" disabled={busy} onClick={() => void scan()}>Scan Accounts</button>
        </div>
        {flagged && <p className="hm-note">{flagged.length === 0 ? 'No flagged usernames found.' : flagged.length + ' flagged username' + (flagged.length === 1 ? '' : 's') + '.'}</p>}
        <div className="adm-list">
          {flagged?.map((f) => (
            <div key={f.id} className={'adm-row' + (f.banned ? ' banned' : '')}>
              <div className="adm-row-main">
                <b>@{f.username} {f.banned && <span className="adm-tag bad">BANNED</span>}</b>
                <small>{f.reason} · joined {day(f.created_at)}</small>
              </div>
              <div className="adm-row-acts">
                {confirmDel === f.id ? (
                  <>
                    <button type="button" className="hm-chip danger" onClick={() => void del(f)}>Confirm Delete</button>
                    <button type="button" className="hm-chip" onClick={() => setConfirmDel(null)}>Cancel</button>
                  </>
                ) : (
                  <>
                    <button type="button" className="hm-chip" onClick={() => onManage(f.id, f.username)}>Rename</button>
                    <button type="button" className={'hm-chip' + (f.banned ? '' : ' danger')} disabled={f.id === currentUserId} onClick={() => void ban(f)}>{f.banned ? 'Unban' : 'Ban'}</button>
                    <button type="button" className="hm-chip danger" disabled={f.id === currentUserId} onClick={() => setConfirmDel(f.id)}>Delete</button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

export function UserManageModal({ userId, isSelf, onClose, onChanged, flash }: { userId: string; isSelf: boolean; onClose: () => void; onChanged: () => void; flash: (m: string) => void }) {
  const [audit, setAudit] = useState<Audit | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const [wins, setWins] = useState('');
  const [losses, setLosses] = useState('');
  const [refs, setRefs] = useState('');
  const [confirmDel, setConfirmDel] = useState(false);
  const base = '/api/admin/users/' + enc(userId);

  const load = useCallback(async () => {
    try {
      const a = await apiFetch<Audit>(base + '/audit');
      setAudit(a);
      setWins(String(a.user.wins)); setLosses(String(a.user.losses)); setRefs(String(a.user.referralCount));
    } catch (e) { setErr(msg(e, 'Failed to load user')); }
  }, [base]);
  useEffect(() => { void load(); }, [load]);

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true); setErr(null);
    try { await fn(); await load(); onChanged(); flash(ok); }
    catch (e) { setErr(msg(e, 'Update failed')); }
    finally { setBusy(false); }
  };
  const post = (path: string, body: unknown) => apiFetch(base + path, { method: 'POST', body: JSON.stringify(body) });
  const u = audit?.user;
  const num = (s: string) => Math.max(0, Math.floor(Number(s) || 0));

  const unlocks: [string, string, boolean][] = u ? [
    ['altLeadersUnlocked', 'Alt Art Leaders', u.altLeadersUnlocked],
    ['goldHolo', '24k Gold Holo Leaders (5 referrals)', u.referralCount >= 5],
    ['customNaruto', 'Custom Naruto (5 Red wins)', u.redWins >= 5],
    ['customSasuke', 'Custom Sasuke (5 Blue wins)', u.blueWins >= 5],
  ] : [];

  return createPortal(
    <div className="adm-manage-backdrop" role="dialog" aria-modal="true" aria-label="Manage user" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="adm-manage">
        <div className="adm-sec-head">
          <h3>Manage {u ? '@' + u.username : 'User'}</h3>
          <button type="button" className="hm-chip" onClick={onClose}>Close</button>
        </div>
        {err && <p className="pvp-err" role="alert">{err}</p>}
        {!u && !err && <p className="hm-note">Loading…</p>}
        {u && audit && (
          <>
            <h4>Force Rename</h4>
            <form className="adm-search-row" onSubmit={(e) => { e.preventDefault(); if (name.trim()) void run(() => post('/rename', { username: name.trim() }), 'Renamed to @' + name.trim()).then(() => setName('')); }}>
              <input className="pvp-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="New username" maxLength={18} />
              <button type="submit" className="hm-chip on" disabled={busy || !name.trim()}>Rename</button>
            </form>
            <div className="adm-manage-line">
              <small>1-time rename: {u.usernameChanges >= 1 ? 'used' : 'available'}</small>
              <button type="button" className="hm-chip" disabled={busy || u.usernameChanges < 1} onClick={() => void run(() => post('/rename', { resetCooldown: true }), 'Rename reset')}>Reset 1-Time Rename</button>
            </div>

            <h4>Unlocks & Rewards</h4>
            {unlocks.map(([key, label, on]) => (
              <div key={key} className="adm-manage-line">
                <small>{label}</small>
                <button type="button" className={'hm-chip' + (on ? ' on' : '')} disabled={busy || u.role === 'admin'} onClick={() => void run(() => post('/unlocks', { [key]: !on }), (on ? 'Revoked ' : 'Granted ') + label)}>{on ? 'Unlocked · Revoke' : 'Locked · Grant'}</button>
              </div>
            ))}

            <h4>Referrals & Wins Audit</h4>
            <small className="hm-note">Referred by: {audit.referrer ? '@' + audit.referrer.username : 'nobody'}</small>
            <div className="adm-list">
              {audit.referred.map((r) => (
                <div key={r.id} className="adm-row compact">
                  <div className="adm-row-main"><b>@{r.username}{r.banned ? ' (banned)' : ''}</b><small>{r.wins}W-{r.losses}L · joined {day(r.created_at)}</small></div>
                  <button type="button" className="hm-chip danger" disabled={busy} onClick={() => void run(() => post('/adjust', { revokeReferredUserId: r.id }), 'Revoked referral @' + r.username)}>Revoke</button>
                </div>
              ))}
              {audit.referred.length === 0 && <small className="hm-note">No referred accounts.</small>}
            </div>
            <div className="adm-manage-nums">
              <label>Wins<input className="pvp-input" type="number" min={0} inputMode="numeric" value={wins} onChange={(e) => setWins(e.target.value)} /></label>
              <label>Losses<input className="pvp-input" type="number" min={0} inputMode="numeric" value={losses} onChange={(e) => setLosses(e.target.value)} /></label>
              <label>Referrals<input className="pvp-input" type="number" min={0} inputMode="numeric" value={refs} onChange={(e) => setRefs(e.target.value)} /></label>
            </div>
            <button type="button" className="adm-btn primary" disabled={busy} onClick={() => void run(() => post('/adjust', { wins: num(wins), losses: num(losses), referralCount: num(refs) }), 'Stats saved')}>Save Wins / Losses / Referrals</button>

            <h4>Danger Zone</h4>
            {confirmDel ? (
              <div className="adm-manage-line">
                <small>Permanently delete @{u.username}?</small>
                <button type="button" className="hm-chip danger" disabled={busy} onClick={() => { setBusy(true); apiFetch(base, { method: 'DELETE' }).then(() => { onChanged(); flash('Deleted @' + u.username); onClose(); }).catch((e) => setErr(msg(e, 'Delete failed'))).finally(() => setBusy(false)); }}>Confirm Delete</button>
                <button type="button" className="hm-chip" onClick={() => setConfirmDel(false)}>Cancel</button>
              </div>
            ) : (
              <button type="button" className="hm-chip danger" disabled={isSelf || u.role === 'admin'} onClick={() => setConfirmDel(true)}>Delete Account</button>
            )}
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
