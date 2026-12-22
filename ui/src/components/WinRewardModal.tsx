import { useState } from 'react';
import { requireCard } from '../../../data/cards';
import { chaseFoil } from '../RarityDemo';
import { summonArt, LEADER_ALT_BASE } from '../lib/art';
import { canUseCustomNaruto, canUseCustomSasuke, CUSTOM_LEADER_WIN_GOAL, type AuthUser } from '../lib/auth';
import { getCardDisplayName } from '../lib/siteConfig';
import { NarutoHoloCard } from './NarutoHoloCard';

export type WinRewardId = 'ST01-001-CUSTOM' | 'ST02-001-CUSTOM';
const REWARDS: readonly (readonly [WinRewardId, string, 'Red' | 'Blue'])[] = [['ST01-001-CUSTOM', 'Naruto', 'Red'], ['ST02-001-CUSTOM', 'Sasuke', 'Blue']];
export const winRewardLaunchKey = (userId: string) => 'naruto_tcg_win_reward_live_seen:' + userId;
export const winRewardSeenKey = (id: WinRewardId, userId: string) => 'naruto_tcg_win_reward_seen_' + id + ':' + userId;

/** Centered Online Win Reward pop-up for Custom Naruto / Custom Sasuke, styled like the Gold Holo Leader pop-up. */
export function WinRewardModal({ authUser, cardId, reward, preview, onClose }: { authUser: AuthUser | null; cardId?: string; reward?: boolean; preview?: boolean; onClose: () => void }) {
  const [pick, setPick] = useState<WinRewardId>(cardId === 'ST02-001-CUSTOM' ? 'ST02-001-CUSTOM' : 'ST01-001-CUSTOM');
  const id = pick;
  const color = id === 'ST02-001-CUSTOM' ? 'Blue' : 'Red';
  const wins = Math.min((id === 'ST02-001-CUSTOM' ? authUser?.blueWins : authUser?.redWins) ?? 0, CUSTOM_LEADER_WIN_GOAL);
  const unlocked = id === 'ST02-001-CUSTOM' ? canUseCustomSasuke(authUser) : canUseCustomNaruto(authUser);
  const card = requireCard(LEADER_ALT_BASE[id] ?? id);
  return (
    <div className={'scrim ref-prev-scrim' + (preview ? ' win-reward-preview' : '')} onClick={onClose}>
      <div className="inspector ref-prev" role="dialog" aria-modal="true" aria-label="Online Win Reward" onClick={(e) => e.stopPropagation()}>
        <h3 className="ref-prev-title">{reward || preview ? 'Online Win Reward' : 'Custom Leader Win Reward'}</h3>
        <div className="hm-chips ref-prev-toggle" role="tablist" aria-label="Custom Leader">
          {REWARDS.map(([rid, n]) => <button type="button" role="tab" aria-selected={pick === rid} key={rid} className={'hm-chip ' + (pick === rid ? 'on' : '')} onClick={() => setPick(rid)}>{n}</button>)}
        </div>
        <div className={'insp-art foil' + chaseFoil(id) + ' el-' + (card.color ?? 'red')}>
          <NarutoHoloCard card={card} artId={id} active><img src={summonArt(id)} alt={getCardDisplayName(card) ?? ''} /></NarutoHoloCard>
        </div>
        <div className="ref-prev-info">
          <b>{getCardDisplayName(card)} · Custom</b>
          <span className={'ref-prev-status' + (unlocked ? ' ok' : '')}>{unlocked ? 'Unlocked · ' + wins + '/' + CUSTOM_LEADER_WIN_GOAL + ' ' + color + ' Online Wins' : 'Locked · ' + wins + '/' + CUSTOM_LEADER_WIN_GOAL + ' ' + color + ' Online Wins'}</span>
          <div className="win-reward-bar" aria-hidden="true"><i style={{ width: (wins / CUSTOM_LEADER_WIN_GOAL) * 100 + '%' }} /></div>
          <small>{unlocked ? 'Equip it from Deck Cosmetics → Skins. Drag to tilt and see the foil.' : 'Win ' + CUSTOM_LEADER_WIN_GOAL + ' Online PvP matches with a ' + color + ' deck to unlock Custom ' + (color === 'Red' ? 'Naruto' : 'Sasuke') + '.'}</small>
          {!authUser && <small>Sign in to track your Online PvP wins</small>}
        </div>
        <button type="button" className="btn primary" onClick={onClose}>{reward ? 'Awesome!' : preview ? 'Close Preview' : 'Close'}</button>
      </div>
    </div>
  );
}


