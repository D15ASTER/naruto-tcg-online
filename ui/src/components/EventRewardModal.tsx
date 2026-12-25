import { t as tr, useI18n } from '../i18n';
import { useRef, useState, type PointerEvent } from 'react';
import { ArtImg } from './ProtectedArtCanvas';
import { requireCard } from '../../../data/cards';
import { chaseFoil } from '../RarityDemo';
import { summonArt, sleeveArt, LEADER_ALT_BASE } from '../lib/art';
import type { AuthUser } from '../lib/auth';
import { getCardDisplayName } from '../lib/siteConfig';
import { conditionSummary, evaluateEventProgress, formatEventDate, isNumericCondition, leaderBaseForSkin, type GameEvent } from '../lib/events';
import { NarutoHoloCard } from './NarutoHoloCard';

export const eventLaunchKey = (eventId: string, userId: string) => 'naruto_tcg_event_launch_seen:' + eventId + ':' + userId;
export const eventUnlockKey = (eventId: string, userId: string) => 'naruto_tcg_event_unlock_seen:' + eventId + ':' + userId;

/** Centered event reward pop-up in the Gold-style language of WinRewardModal: Leader card, Sleeve or Deck Cover with drag-to-tilt. */
export function EventRewardModal({ event, authUser, preview, reward, onClose }: { event: GameEvent; authUser: AuthUser | null; preview?: boolean; reward?: boolean; onClose: () => void }) {
  const p = evaluateEventProgress(event, authUser);
  const unlocked = authUser?.role === 'admin' && preview ? p.earned : p.unlocked;
  const art = useRef<HTMLDivElement>(null);
  const [tilt, setTilt] = useState('');
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const el = art.current; if (!el) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    setTilt('perspective(700px) rotateY(' + (x * 22).toFixed(1) + 'deg) rotateX(' + (-y * 22).toFixed(1) + 'deg)');
  };
  const leader = event.rewardType === 'leader_skin';
  const base = leader ? leaderBaseForSkin(event.rewardId) : null;
  const card = base ? requireCard(LEADER_ALT_BASE[event.rewardId] ?? base) : null;
  const pct = Math.max(0, Math.min(100, (p.current / Math.max(1, p.target)) * 100));
  const windowNote = event.startsAt || event.endsAt
    ? (p.upcoming && event.startsAt ? tr('reward.starts', { date: formatEventDate(event.startsAt) }) : event.startsAt ? tr('reward.started', { date: formatEventDate(event.startsAt) }) : '') +
      (event.endsAt ? (event.startsAt || p.upcoming ? ' · ' : '') + (p.expired ? tr('reward.ended', { date: formatEventDate(event.endsAt) }) : tr('reward.ends', { date: formatEventDate(event.endsAt) })) : tr('reward.noEnd'))
    : '';
  const where = leader ? tr('reward.pathSkins') : event.rewardType === 'sleeve' ? tr('reward.pathSleeves') : tr('reward.pathCover');
  return (
    <div className={'scrim ref-prev-scrim' + (preview ? ' win-reward-preview' : ' event-reward-scrim')} onClick={onClose}>
      <div className="inspector ref-prev" role="dialog" aria-modal="true" aria-label={event.title} onClick={(e) => e.stopPropagation()}>
        <h3 className="ref-prev-title">{event.title}</h3>
        {leader && card ? (
          <div className={'insp-art foil' + chaseFoil(event.rewardId) + ' el-' + (card.color ?? 'red')}>
            <NarutoHoloCard card={card} artId={event.rewardId} active><img src={summonArt(event.rewardId)} alt={getCardDisplayName(card) ?? ''} /></NarutoHoloCard>
          </div>
        ) : (
          <div ref={art} className={'insp-art event-reward-art' + (event.rewardType === 'sleeve' ? ' sleeved' : '')} style={{ transform: tilt || undefined }}
            onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setTilt('')} onPointerUp={() => setTilt('')}>
            <ArtImg src={event.rewardType === 'sleeve' ? sleeveArt(event.rewardId) : summonArt(event.rewardId)} alt={event.rewardLabel} draggable={false} />
          </div>
        )}
        <div className="ref-prev-info">
          <b>{event.rewardLabel}</b>
          {event.description && <small className="event-reward-desc">{event.description}</small>}
          <span className={'ref-prev-status' + (unlocked ? ' ok' : '')}>{(unlocked ? tr('reward.unlockedDot') : tr('reward.lockedDot')) + p.label}</span>
          {isNumericCondition(event.conditionType) && <div className="win-reward-bar" aria-hidden="true"><i style={{ width: pct + '%' }} /></div>}
          <small>{unlocked ? tr('reward.equipFrom', { path: where }) : tr('reward.toUnlock', { cond: conditionSummary(event), reward: event.rewardLabel }) + '.'}</small>
          {windowNote && <small className="event-reward-window">{windowNote}</small>}
          {!authUser && <small>{tr('reward.signInProgress')}</small>}
          {preview && !event.showPopup && <small>{tr('reward.popupOff')}</small>}
        </div>
        <button type="button" className="btn primary" onClick={onClose}>{reward ? tr('reward.awesome') : preview ? tr('reward.closePreview') : tr('common.close')}</button>
      </div>
    </div>
  );
}
