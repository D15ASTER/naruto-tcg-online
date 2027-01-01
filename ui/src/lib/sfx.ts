// Settings + audio facade. Sample-backed Web Audio SFX/BGM live in ./audio; non-audio preferences stay here.
export {
  loadSfx, saveSfx, setSfx, sfxOn, sfxVolume, setSfxVolume,
  playTap, playUiTap, playUiConfirm, playUiBack, playUiToggle, playDeckSave, playDeckDelete,
  playCardDraw, playCardSelect, playSnap, playCardPlay, playShuffle,
  playTurn, playSummon, playSetSupport, playAttack, playHit, playLeaderAttackClip, stopLeaderAttackClip,
  playRestoreChakra, playCardDestroyed, playLeaderEffect,
  playVictory, playDefeat, playForfeit, playItachiAbility, isItachiCard, previewSfxVolume, duckBgm,
  playDuelStart, playDefeatBurn, stopDefeatBurn, playPvpConnect, playShisuiEffect, isShisuiCard, playCardEffect,
  startBgm, stopBgm, setBgmTrack, startMenuBgm, startDuelBgm, isBgmEnabled, setBgmEnabled, getBgmVolume, setBgmVolume,
  resetAudioSettings,
  resetStudioCooldowns, setStudioBypassCooldown, getBgmTrack, stopAllStudioAudio,
  HIT_CANDIDATES, playHitCandidate,
} from './audio';
export type { BgmTrack, HitCandidate } from './audio';

import { resetAudioSettings } from './audio';

// Auto-Pass (No Moves) preference: opt-in, default off.
const AP_KEY = 'naruto-tcg:autopass:v1';
export const loadAutoPass = (): boolean => { try { return localStorage.getItem(AP_KEY) === 'on'; } catch { return false; } };
export const saveAutoPass = (v: boolean) => { try { localStorage.setItem(AP_KEY, v ? 'on' : 'off'); } catch { /* private mode */ } };

// General game preferences (Settings sheet). Each is read where it takes effect, so no cross-component sync is needed.
const rd = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const wr = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };
const CALLOUT_KEY = 'naruto-tcg:callouts:v1';
export const loadCallouts = () => rd(CALLOUT_KEY) !== 'off';
export const saveCallouts = (v: boolean) => wr(CALLOUT_KEY, v ? 'on' : 'off');
const DIFF_KEY = 'naruto-tcg:aidiff:v1';
export type AiDiff = 'casual' | 'standard' | 'jonin' | 'sannin' | 'kage';
export const loadAiDiff = (): AiDiff => { const v = rd(DIFF_KEY); return v === 'casual' || v === 'jonin' || v === 'sannin' || v === 'kage' ? v : 'standard'; };
export const saveAiDiff = (v: AiDiff) => wr(DIFF_KEY, v);
const SPEED_KEY = 'naruto-tcg:speed:v1';
export const fastDuel = () => rd(SPEED_KEY) === 'fast';
export const saveFastDuel = (v: boolean) => wr(SPEED_KEY, v ? 'fast' : 'normal');
const FX_KEY = 'naruto-tcg:fx:v1';
export const loadFx = () => rd(FX_KEY) !== 'off';
export const setFx = (v: boolean) => { wr(FX_KEY, v ? 'on' : 'off'); document.documentElement.classList.toggle('reduced-fx', !v); };
export function resetGameSettings() {
  resetAudioSettings(); saveAutoPass(false); saveCallouts(true); saveAiDiff('standard'); saveFastDuel(false); setFx(true);
}
