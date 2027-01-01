import { useEffect, useState } from 'react';
import { getCard } from '../../../data/cards';
import type { GameStatsSummary } from '../../../server/src/game-stats';
import { apiFetch } from '../lib/auth';

type Period = 'allTime' | 'today' | 'last7Days';
interface StatsData {
  trackingSince: number;
  allTime: GameStatsSummary;
  today: GameStatsSummary;
  last7Days: GameStatsSummary;
  recordedPvpMatches: number;
}

const periods: [Period, string][] = [['allTime', 'All time'], ['today', 'Today (CT)'], ['last7Days', 'Last 7 days']];
const labels: Record<string, string> = {
  solo: 'Solo vs AI', pvp: 'Online PvP', classic: 'Classic (30 cards)', standard: 'Vanilla (50 cards)',
  gencon26: "GenCon '26", jumpfesta27: "Jump Festa '27", draw: 'Cards drawn', damage: 'Damage dealt',
  ko: 'Knockouts', ex_summon: 'EX summons',
};
const label = (k: string) => {
  if (Object.prototype.hasOwnProperty.call(labels, k)) return labels[k];
  const text = k.replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};
const cardName = (id: string) => {
  const name = getCard(id)?.name;
  return name ? (typeof name === 'string' ? name : name.en) : id;
};
const n = (v: number) => v.toLocaleString();

export function GameStatsPanel() {
  const [data, setData] = useState<StatsData | null>(null);
  const [period, setPeriod] = useState<Period>('allTime');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = () => {
    setLoading(true);
    apiFetch<StatsData>('/api/admin/stats/games')
      .then((next) => { setData(next); setError(null); })
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load stats'))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const s = data?.[period];
  const rows = (entries: [string, string | number][]) => entries.length
    ? <div className="gs-list">{entries.map(([k, v]) => <div className="gs-row" key={k}><span>{k}</span><b>{typeof v === 'number' ? n(v) : v}</b></div>)}</div>
    : <p>No games recorded.</p>;

  return (
    <section className="game-stats">
      <style>{`
        .game-stats { display: grid; gap: 12px; min-width: 0; font-family: Poppins, sans-serif; color: #e2e8f0; }
        .game-stats h3 { margin: 0; font: 800 24px/1.2 Poppins, sans-serif; color: #fff; }
        .game-stats h4 { margin: 12px 0 0; font: 800 16px/1.3 Poppins, sans-serif; color: #fff; }
        .game-stats p { margin: 0; font: 400 14px/1.5 Poppins, sans-serif; color: #cbd5e1; }
        .game-stats .gs-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
        .game-stats button { min-height: 44px; padding: 8px 12px; border: 1px solid rgba(255,255,255,.16); border-radius: 10px; background: #171717; color: #fff; font: 600 13px/1.2 Poppins, sans-serif; cursor: pointer; }
        .game-stats button[aria-pressed="true"] { background: #e86a0c; border-color: #e86a0c; }
        .game-stats button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
        .game-stats button:disabled { opacity: .6; cursor: default; }
        .game-stats .gs-periods { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
        .game-stats .gs-periods b { display: block; margin-top: 4px; font: 800 22px/1.2 Poppins, sans-serif; font-variant-numeric: tabular-nums; }
        .game-stats .gs-kpis { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
        .game-stats .gs-kpis div { padding: 12px; border-radius: 10px; background: #171717; border: 1px solid rgba(255,255,255,.08); }
        .game-stats .gs-kpis small { display: block; font-size: 12px; font-weight: 400; color: #cbd5e1; }
        .game-stats .gs-kpis b { display: block; margin-top: 4px; font: 800 22px/1.2 Poppins, sans-serif; font-variant-numeric: tabular-nums; }
        .game-stats .gs-list { border: 1px solid rgba(255,255,255,.08); border-radius: 10px; background: #171717; }
        .game-stats .gs-row { display: flex; justify-content: space-between; gap: 12px; padding: 10px 12px; font-size: 14px; font-weight: 400; overflow-wrap: anywhere; }
        .game-stats .gs-row + .gs-row { border-top: 1px solid rgba(255,255,255,.08); }
        .game-stats .gs-row b { flex-shrink: 0; text-align: right; font-weight: 600; font-variant-numeric: tabular-nums; }
        .game-stats .gs-row.diff b { flex-shrink: 1; max-width: 60%; }
        @media (min-width: 700px) { .game-stats .gs-kpis { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
      `}</style>
      <div className="gs-head">
        <h3>Stats</h3>
        <button type="button" disabled={loading} onClick={load}>{loading ? 'Loading…' : 'Refresh'}</button>
      </div>
      {data && <p>Tracking since {new Date(data.trackingSince).toLocaleDateString(undefined, { dateStyle: 'medium', timeZone: 'America/Chicago' })}</p>}
      {error && <p role="alert">{error}</p>}
      {data && s && <>
        <div className="gs-periods" role="group" aria-label="Time period">
          {periods.map(([key, name]) => <button type="button" key={key} aria-pressed={period === key} onClick={() => setPeriod(key)}>{name}<b>{n(data[key].total)}</b></button>)}
        </div>
        <div className="gs-kpis">
          {([
            ['Solo vs AI', s.modes.solo ?? 0],
            ['Online PvP', s.modes.pvp ?? 0],
            ['Finished normally', s.finished],
            ['Forfeited', s.forfeited],
            ['Player wins vs AI', s.playerWins],
            ['AI wins', s.aiWins],
            ['Total turns', s.turns],
            ['Cards played', s.cardsPlayed],
            ['Attacks', s.attacks],
            ['Final Blows', s.finalBlows],
          ] as [string, number][]).map(([k, v]) => <div key={k}><small>{k}</small><b>{n(v)}</b></div>)}
        </div>
        <p>AI wins include player forfeits. Online PvP wins: seat 1 — {n(s.pvpP1Wins)}, seat 2 — {n(s.pvpP2Wins)}. All recorded online PvP matches, including before tracking: {n(data.recordedPvpMatches)}.</p>

        <h4>Most-played cards</h4>
        {rows(s.topCards.map((c, i) => [`${i + 1}. ${cardName(c.id)} (${c.id})`, c.plays]))}

        <h4>AI difficulty</h4>
        {Object.keys(s.difficulty).length
          ? <div className="gs-list">{Object.entries(s.difficulty).sort((a, b) => b[1].total - a[1].total).map(([d, v]) =>
            <div className="gs-row diff" key={d}><span>{label(d)} · {n(v.total)}</span><b>{n(v.playerWins)} player wins · {n(v.aiWins)} AI wins{v.forfeits ? ` · ${n(v.forfeits)} forfeits` : ''}</b></div>)}</div>
          : <p>No games recorded.</p>}

        <h4>Rulesets</h4>
        {rows(Object.entries(s.rulesets).map(([k, v]) => [label(k), v]))}
        <h4>Formats</h4>
        {rows(Object.entries(s.formats).map(([k, v]) => [label(k), v]))}
        <h4>Leaders</h4>
        {rows(s.leaders.map((l) => [`${cardName(l.id)} (${l.id})`, `${n(l.played)} games · ${n(l.wins)} wins`] as [string, string]))}
        <h4>Other activity</h4>
        {rows(Object.entries(s.events).filter(([k]) => !['attack_declared'].includes(k)).map(([k, v]) => [label(k), v]))}
      </>}
    </section>
  );
}
