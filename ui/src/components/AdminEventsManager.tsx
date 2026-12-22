import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import type { AuthUser } from '../lib/auth';
import {
  EVENT_CONDITIONS, EVENT_REWARD_TYPES, conditionSummary, createAdminEvent, deleteAdminEvent, eventWindow, fetchAdminEvents,
  getRewardOptions, isNumericCondition, publishAdminEvent, scheduleSummary, setLiveEvents, updateAdminEvent,
  type EventConditionType, type EventInput, type EventRewardType, type GameEvent,
} from '../lib/events';
import { EventRewardModal } from './EventRewardModal';

const toLocalInput = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso); if (Number.isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes());
};
const fromLocalInput = (v: string) => { const t = v ? new Date(v).getTime() : NaN; return Number.isNaN(t) ? null : new Date(t).toISOString(); };

interface FormState { title: string; description: string; rewardType: EventRewardType; rewardId: string; conditionType: EventConditionType; target: string; startsAt: string; endsAt: string; noEnd: boolean; showPopup: boolean }
const emptyForm = (): FormState => ({ title: '', description: '', rewardType: 'leader_skin', rewardId: '', conditionType: 'total_wins', target: '5', startsAt: '', endsAt: '', noEnd: true, showPopup: true });
const formFrom = (ev: GameEvent): FormState => ({
  title: ev.title, description: ev.description, rewardType: ev.rewardType, rewardId: ev.rewardId, conditionType: ev.conditionType,
  target: String(ev.conditionTarget || 1), startsAt: toLocalInput(ev.startsAt), endsAt: toLocalInput(ev.endsAt), noEnd: !ev.endsAt, showPopup: ev.showPopup,
});

/** Admin Portal → Manage Events: Create Event form + Draft queue / Live events list (drafts are never auto-pushed). */
export function AdminEventsManager({ currentUser, onNotice }: { currentUser: AuthUser | null; onNotice: (msg: string) => void }) {
  const [events, setEvents] = useState<GameEvent[]>([]);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [f, setF] = useState<FormState>(emptyForm);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<GameEvent | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const list = await fetchAdminEvents();
      setEvents(list); setLoadErr(null);
      setLiveEvents(list.filter((e) => e.status === 'live'));
    } catch (ex) { setLoadErr(ex instanceof Error ? ex.message : 'Could not load events'); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  const options = getRewardOptions(f.rewardType);
  const set = (patch: Partial<FormState>) => setF((s) => ({ ...s, ...patch }));

  const buildInput = (): EventInput | string => {
    const title = f.title.trim(), description = f.description.trim();
    if (!title) return 'Add an event title';
    if (!description) return 'Add a player-facing description';
    const opt = options.find((o) => o.id === f.rewardId);
    if (!opt) return 'Pick the cosmetic to reward';
    const numeric = isNumericCondition(f.conditionType);
    const target = numeric ? Number(f.target) : 0;
    if (numeric && (!Number.isInteger(target) || target < 1)) return 'Target count must be a whole number of 1 or more';
    const startsAt = fromLocalInput(f.startsAt);
    const endsAt = f.noEnd ? null : fromLocalInput(f.endsAt);
    if (!f.noEnd && !endsAt) return 'Pick an end date or tick No End Date';
    if (endsAt && Date.parse(endsAt) <= (startsAt ? Date.parse(startsAt) : Date.now())) return 'End date must be after the start';
    return { title, description, rewardType: f.rewardType, rewardId: opt.id, rewardLabel: opt.label, conditionType: f.conditionType, conditionTarget: target, startsAt, endsAt, showPopup: f.showPopup };
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const input = buildInput();
    if (typeof input === 'string') { setFormErr(input); return; }
    setBusy(true); setFormErr(null);
    try {
      if (editingId) { await updateAdminEvent(editingId, input); onNotice('Draft updated'); }
      else { await createAdminEvent(input); onNotice('Event saved as a Draft — hit Send Live when you’re ready'); }
      setF(emptyForm()); setEditingId(null); setFormOpen(false);
      await reload();
    } catch (ex) { setFormErr(ex instanceof Error ? ex.message : 'Save failed'); }
    finally { setBusy(false); }
  };

  const edit = (ev: GameEvent) => { setF(formFrom(ev)); setEditingId(ev.id); setFormOpen(true); setFormErr(null); };
  const remove = async (id: string) => {
    setBusy(true);
    try { await deleteAdminEvent(id); setDeleteId(null); if (editingId === id) { setEditingId(null); setF(emptyForm()); } onNotice('Draft deleted'); await reload(); }
    catch (ex) { setLoadErr(ex instanceof Error ? ex.message : 'Delete failed'); }
    finally { setBusy(false); }
  };
  const publish = async (id: string) => {
    setBusy(true);
    try { await publishAdminEvent(id); setConfirmId(null); onNotice('Event is live for all players'); await reload(); }
    catch (ex) { setLoadErr(ex instanceof Error ? ex.message : 'Send Live failed'); }
    finally { setBusy(false); }
  };

  const drafts = events.filter((e) => e.status !== 'live');
  const live = events.filter((e) => e.status === 'live');
  const typeLabel = (t: EventRewardType) => EVENT_REWARD_TYPES.find(([k]) => k === t)?.[1] ?? t;

  const details = (ev: GameEvent) => (
    <div className="evt-details">
      <span><b className="evt-reward">{ev.rewardLabel}</b> <small>· {typeLabel(ev.rewardType)}</small></span>
      <span>{conditionSummary(ev)}</span>
      <span>{scheduleSummary(ev)}</span>
      <span className={'evt-pill' + (ev.showPopup ? ' on' : '')}>Pop-Up {ev.showPopup ? 'On' : 'Off'}</span>
    </div>
  );

  return (
    <>
      <section className="adm-sec evt-manager">
        <div className="adm-sec-head">
          <h3>Create Event</h3>
          <button type="button" className="adm-btn" onClick={() => { if (formOpen) { setEditingId(null); setF(emptyForm()); setFormErr(null); } setFormOpen(!formOpen); }}>{formOpen ? 'Close' : '+ New Event'}</button>
        </div>
        {formOpen && (
          <form className="adm-form evt-form" onSubmit={(e) => void save(e)}>
            <label className="evt-field"><span>Title</span>
              <input className="pvp-input" maxLength={80} value={f.title} onChange={(e) => set({ title: e.target.value })} placeholder="e.g. Holiday Sleeve Drop" /></label>
            <label className="evt-field"><span>Description <small>(shown to players)</small></span>
              <textarea className="pvp-input adm-textarea" rows={3} maxLength={600} value={f.description} onChange={(e) => set({ description: e.target.value })} placeholder="Tell players what they can earn and how." /></label>
            <label className="evt-field"><span>Reward Type</span>
              <select className="adm-select full" value={f.rewardType} onChange={(e) => set({ rewardType: e.target.value as EventRewardType, rewardId: '' })}>
                {EVENT_REWARD_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select></label>
            <label className="evt-field"><span>Rewarded Cosmetic</span>
              <select className="adm-select full" value={f.rewardId} onChange={(e) => set({ rewardId: e.target.value })}>
                <option value="">Choose a cosmetic…</option>
                {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                {f.rewardId && !options.some((o) => o.id === f.rewardId) && <option value={f.rewardId}>{f.rewardId}</option>}
              </select></label>
            <label className="evt-field"><span>Unlock Condition</span>
              <select className="adm-select full" value={f.conditionType} onChange={(e) => set({ conditionType: e.target.value as EventConditionType })}>
                {EVENT_CONDITIONS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select></label>
            {isNumericCondition(f.conditionType) && (
              <label className="evt-field"><span>Target Count</span>
                <input className="pvp-input" type="number" inputMode="numeric" min={1} step={1} value={f.target} onChange={(e) => set({ target: e.target.value })} /></label>
            )}
            <label className="evt-field"><span>Start Date &amp; Time <small>(optional — blank starts on Send Live)</small></span>
              <input className="pvp-input" type="datetime-local" value={f.startsAt} onChange={(e) => set({ startsAt: e.target.value })} /></label>
            <label className="evt-check"><input type="checkbox" checked={f.noEnd} onChange={(e) => set({ noEnd: e.target.checked, endsAt: e.target.checked ? '' : f.endsAt })} /> No End Date (Permanent)</label>
            {!f.noEnd && (
              <label className="evt-field"><span>End Date &amp; Time</span>
                <input className="pvp-input" type="datetime-local" value={f.endsAt} onChange={(e) => set({ endsAt: e.target.value })} /></label>
            )}
            <div className="evt-field"><span>Show Pop-Up</span>
              <div className="hm-chips" role="radiogroup" aria-label="Show pop-up">
                <button type="button" role="radio" aria-checked={f.showPopup} className={'hm-chip ' + (f.showPopup ? 'on' : '')} onClick={() => set({ showPopup: true })}>On</button>
                <button type="button" role="radio" aria-checked={!f.showPopup} className={'hm-chip ' + (!f.showPopup ? 'on' : '')} onClick={() => set({ showPopup: false })}>Off</button>
              </div>
            </div>
            {formErr && <p className="pvp-err" role="alert">{formErr}</p>}
            <div className="win-reward-launch-row">
              <button type="submit" className="adm-btn primary" disabled={busy}>{editingId ? 'Save Draft Changes' : 'Save as Draft'}</button>
              {editingId && <button type="button" className="adm-btn" onClick={() => { setEditingId(null); setF(emptyForm()); setFormErr(null); }}>Cancel Edit</button>}
            </div>
            <p className="hm-note">Saved events go to the Drafts list below. Nothing goes live until you hit Send Live.</p>
          </form>
        )}
      </section>

      <section className="adm-sec evt-manager">
        <div className="adm-sec-head"><h3>Drafts (Ready to Push)</h3><button type="button" className="adm-btn" onClick={() => void reload()}>Refresh</button></div>
        {loadErr && <p className="pvp-err" role="alert">{loadErr}</p>}
        {drafts.length === 0 && <p className="hm-note">No drafts yet. Create an event above and it’ll wait here until you send it live.</p>}
        {drafts.map((ev) => (
          <article key={ev.id} className="evt-card">
            <div className="evt-card-head"><b>{ev.title}</b><span className="evt-badge draft">Draft</span></div>
            {details(ev)}
            {confirmId === ev.id ? (
              <div className="win-reward-launch-row">
                <span>Once it’s live, it’s live — push this event to all players?</span>
                <button type="button" className="adm-btn primary" disabled={busy} onClick={() => void publish(ev.id)}>Confirm Send Live</button>
                <button type="button" className="adm-btn" onClick={() => setConfirmId(null)}>Cancel</button>
              </div>
            ) : deleteId === ev.id ? (
              <div className="win-reward-launch-row">
                <span>Delete this draft?</span>
                <button type="button" className="adm-btn danger" disabled={busy} onClick={() => void remove(ev.id)}>Confirm Delete</button>
                <button type="button" className="adm-btn" onClick={() => setDeleteId(null)}>Cancel</button>
              </div>
            ) : (
              <div className="win-reward-launch-row">
                <button type="button" className="adm-btn" onClick={() => setPreview(ev)}>Preview Pop-Up</button>
                <button type="button" className="adm-btn" onClick={() => edit(ev)}>Edit</button>
                <button type="button" className="adm-btn" onClick={() => setDeleteId(ev.id)}>Delete</button>
                <button type="button" className="adm-btn primary" onClick={() => { setConfirmId(ev.id); setDeleteId(null); }}>Send Live</button>
              </div>
            )}
          </article>
        ))}
      </section>

      <section className="adm-sec evt-manager">
        <h3>Live Events</h3>
        {live.length === 0 && <p className="hm-note">No live events yet.</p>}
        {live.map((ev) => {
          const w = eventWindow(ev);
          const state = w.upcoming ? 'scheduled' : w.expired ? 'ended' : 'live';
          return (
            <article key={ev.id} className="evt-card">
              <div className="evt-card-head"><b>{ev.title}</b><span className={'evt-badge ' + state}>{state === 'live' ? 'Live' : state === 'scheduled' ? 'Scheduled' : 'Ended'}</span></div>
              {details(ev)}
              {ev.pushedAt && <small className="hm-note">Pushed {new Date(ev.pushedAt).toLocaleString()}</small>}
              <div className="win-reward-launch-row"><button type="button" className="adm-btn" onClick={() => setPreview(ev)}>Preview Pop-Up</button></div>
            </article>
          );
        })}
      </section>
      {preview && createPortal(<EventRewardModal event={preview} authUser={currentUser} preview onClose={() => setPreview(null)} />, document.body)}
    </>
  );
}
