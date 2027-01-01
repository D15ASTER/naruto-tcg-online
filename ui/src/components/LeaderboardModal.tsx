import { t as tr, useI18n } from '../i18n';
import { useEffect, useState } from 'react';
import { fetchLeaderboard, fetchMyMatches, type AuthUser, type LeaderboardEntry, type MatchHistoryEntry } from '../lib/auth';
import { SheetHead } from './Icons';

function shortDate(ts: number): string {
  const d = new Date(ts > 1e12 ? ts : ts * 1000);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function diffLabel(d?: string | null): string {
  if (!d) return '';
  return d.charAt(0).toUpperCase() + d.slice(1);
}

export function LeaderboardModal({
  authUser,
  initialTab = 'leaderboard',
  onSignIn,
  onWatchReplay,
  onClose,
}: {
  authUser: AuthUser | null;
  initialTab?: 'leaderboard' | 'history';
  onSignIn?: () => void;
  onWatchReplay?: (replayId: string) => void;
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
        .catch((e) => { if (alive) setErr(e instanceof Error ? e.message : tr('lb.loadFailed')); })
        .finally(() => { if (alive) setLoading(false); });
    } else if (authUser) {
      setLoading(true);
      void fetchMyMatches()
        .then((list) => { if (alive) setMatches(list); })
        .catch((e) => { if (alive) setErr(e instanceof Error ? e.message : tr('lb.historyFailed')); })
        .finally(() => { if (alive) setLoading(false); });
    } else {
      setLoading(false);
    }
    return () => { alive = false; };
  }, [tab, authUser?.id]);

  return (
    <div className="scrim hm-scrim" onClick={onClose}>
      <div className="hm-sheet lb-sheet" role="dialog" aria-modal="true" aria-label={tr('pvp.rankingsAria')} onClick={(e) => e.stopPropagation()}>
        <SheetHead title={tr('lb.title')} onClose={onClose} />
        <div className="set-seg lb-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'leaderboard'} className={tab === 'leaderboard' ? 'on' : ''} onClick={() => setTab('leaderboard')}>{tr('lb.leaderboard')}</button>
          <button type="button" role="tab" aria-selected={tab === 'history'} className={tab === 'history' ? 'on' : ''} onClick={() => setTab('history')}>{tr('lb.history')}</button>
        </div>
        {err && <p className="pvp-err" role="alert">{err}</p>}
        <div className="lb-list">
          {loading ? (
            <p className="lb-empty">{tr('common.loading')}</p>
          ) : tab === 'leaderboard' ? (
            rows.length === 0 ? (
              <p className="lb-empty">{tr('lb.noRanked')}</p>
            ) : (
              rows.map((r, i) => (
                <div key={r.id} className={'lb-row' + (authUser?.id === r.id ? ' me' : '')}>
                  <span className="lb-rank">#{i + 1}</span>
                  <span className={'lb-name' + (r.isDev || r.role === 'admin' ? ' dev-gold-name' : '')}>{r.username}</span>
                  <span className="lb-wl">{tr('lb.record', { w: r.wins, l: r.losses })}</span>
                  <b className="lb-elo">{r.elo}</b>
                </div>
              ))
            )
          ) : !authUser ? (
            <div className="lb-empty">
              <p>{tr('lb.signInHistory')}</p>
              {onSignIn && <button type="button" className="btn" onClick={onSignIn}>{tr('common.signIn')}</button>}
            </div>
          ) : matches.length === 0 ? (
            <p className="lb-empty">{tr('lb.noMatches')}</p>
          ) : (
            matches.map((m) => (
              <div key={m.id} className="lb-row hist">
                <span className={'lb-res ' + m.result}>{m.result === 'win' ? tr('lb.win') : tr('lb.loss')}</span>
                <span className="lb-opp">
                  {m.mode === 'solo' ? (
                    <>Solo vs <b>AI</b>{m.difficulty ? <span className="lb-diff">{diffLabel(m.difficulty)}</span> : null}</>
                  ) : (
                    <>{tr('lb.vs')} <b className={m.opponentIsDev ? 'dev-gold-name' : undefined}>{m.opponentName}</b></>
                  )}
                  <small>{m.format === 'classic' ? tr('format.classic') : tr('settings.standard')}{m.reason === 'resign' || m.reason === 'forfeit' ? tr('lb.concede') : ''}</small>
                </span>
                <span className="lb-right">
                  <span className="lb-date">{shortDate(m.createdAt)}</span>
                  {m.replayId && onWatchReplay && (
                    <button type="button" className="lb-replay-btn" onClick={() => { onClose(); onWatchReplay(m.replayId!); }}>
                      Replay
                    </button>
                  )}
                </span>
              </div>
            ))
          )}
        </div>
        <button type="button" className="btn ghost" onClick={onClose}>{tr('common.close')}</button>
      </div>
    </div>
  );
}
