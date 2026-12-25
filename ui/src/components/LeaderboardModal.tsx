import { useEffect, useState } from 'react';
import { fetchLeaderboard, fetchMyMatches, type AuthUser, type LeaderboardEntry, type MatchHistoryEntry } from '../lib/auth';
import { SheetHead } from './Icons';

function shortDate(ts: number): string {
  const d = new Date(ts > 1e12 ? ts : ts * 1000);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function LeaderboardModal({
  authUser,
  initialTab = 'leaderboard',
  onSignIn,
  onClose,
}: {
  authUser: AuthUser | null;
  initialTab?: 'leaderboard' | 'history';
  onSignIn?: () => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'leaderboard' | 'history'>(initialTab);
  const [rows, setRows] = useState<LeaderboardEntry[]>([]);
  const [matches, setMatches] = useState<MatchHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    let alive = true;
    setErr(null);
    if (tab === 'leaderboard') {
      setLoading(true);
      void fetchLeaderboard()
        .then((list) => { if (alive) setRows(list); })
        .catch((e) => { if (alive) setErr(e instanceof Error ? e.message : 'Could not load leaderboard'); })
        .finally(() => { if (alive) setLoading(false); });
    } else if (authUser) {
      setLoading(true);
      void fetchMyMatches()
        .then((list) => { if (alive) setMatches(list); })
        .catch((e) => { if (alive) setErr(e instanceof Error ? e.message : 'Could not load match history'); })
        .finally(() => { if (alive) setLoading(false); });
    } else {
      setLoading(false);
    }
    return () => { alive = false; };
  }, [tab, authUser?.id]);

  return (
    <div className="scrim hm-scrim" onClick={onClose}>
      <div className="hm-sheet lb-sheet" role="dialog" aria-modal="true" aria-label="Leaderboard and Match History" onClick={(e) => e.stopPropagation()}>
        <SheetHead title="Rankings & History" onClose={onClose} />
        <div className="set-seg lb-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'leaderboard'} className={tab === 'leaderboard' ? 'on' : ''} onClick={() => setTab('leaderboard')}>Leaderboard</button>
          <button type="button" role="tab" aria-selected={tab === 'history'} className={tab === 'history' ? 'on' : ''} onClick={() => setTab('history')}>Match History</button>
        </div>
        {err && <p className="pvp-err" role="alert">{err}</p>}
        <div className="lb-list">
          {loading ? (
            <p className="lb-empty">Loading…</p>
          ) : tab === 'leaderboard' ? (
            rows.length === 0 ? (
              <p className="lb-empty">No ranked players yet.</p>
            ) : (
              rows.map((r, i) => (
                <div key={r.id} className={'lb-row' + (authUser?.id === r.id ? ' me' : '')}>
                  <span className="lb-rank">#{i + 1}</span>
                  <span className={'lb-name' + (r.isDev || r.role === 'admin' ? ' dev-gold-name' : '')}>{r.username}</span>
                  <span className="lb-wl">{r.wins}W-{r.losses}L</span>
                  <b className="lb-elo">{r.elo}</b>
                </div>
              ))
            )
          ) : !authUser ? (
            <div className="lb-empty">
              <p>Sign in to view your recent Online PvP match history.</p>
              {onSignIn && <button type="button" className="btn" onClick={onSignIn}>Sign In</button>}
            </div>
          ) : matches.length === 0 ? (
            <p className="lb-empty">No completed Online PvP matches yet.</p>
          ) : (
            matches.map((m) => (
              <div key={m.id} className="lb-row hist">
                <span className={'lb-res ' + m.result}>{m.result === 'win' ? 'WIN' : 'LOSS'}</span>
                <span className="lb-opp">
                  vs <b className={m.opponentIsDev ? 'dev-gold-name' : undefined}>{m.opponentName}</b>
                  <small>{m.format === 'classic' ? 'Classic' : 'Standard'}{m.reason === 'resign' ? ' · Concede' : ''}</small>
                </span>
                <span className="lb-date">{shortDate(m.createdAt)}</span>
              </div>
            ))
          )}
        </div>
        <button type="button" className="btn ghost" onClick={onClose}>Close</button>
      </div>
    </div>
  );
}
