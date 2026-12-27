/**
 * Leader attack clips with mix-blend-mode: screen.
 * Naruto Rasengan bursts open at 650ms and runs ~2.09s, matching naruto-minato-attack.mp3.
 * Sasuke Chidori is a continuous crackle, ~1.83s, matching sasuke-attack-hit.mp3.
 * Mounted on the board host (not inside .dvfx-root) so the blend sees the cards.
 */

export type LeaderAttackVfx = 'naruto' | 'sasuke';

/** Flip to true to show Leader Naruto / Sasuke attack clips in live Solo and Online duels. */
export const LIVE_LEADER_ATTACK_VFX = true;

const CLIPS: Record<LeaderAttackVfx, { src: string; strikeMs: number; clipMs: number; syncRate: boolean }> = {
  naruto: { src: import.meta.env.BASE_URL + 'vfx/naruto-rasengan.mp4', strikeMs: 650, clipMs: 2090, syncRate: true },
  // Play Chidori at 1x so its fade-in/out stay on the Sasuke attack audio.
  sasuke: { src: import.meta.env.BASE_URL + 'vfx/sasuke-chidori.mp4', strikeMs: 490, clipMs: 1830, syncRate: false },
};
// Leader Naruto Final Blow clip: Rasenshuriken blades are formed by ~4800ms, holds bright through ~6000ms, fades by ~6470ms.
const NARUTO_FINALE = { src: import.meta.env.BASE_URL + 'vfx/naruto-final-blow.mp4', strikeMs: 4800, clipMs: 6470 };
const TRAVEL_MS = 180;

export interface RasenganRect { x: number; y: number; w: number; h: number }

const preloadEls: Partial<Record<LeaderAttackVfx, HTMLVideoElement>> = {};
let finalePreload: HTMLVideoElement | null = null;
let active: HTMLVideoElement | null = null;
let startTimer = 0;
let endTimer = 0;
let rateTimer = 0;

function makeVideo(who: LeaderAttackVfx, src = CLIPS[who].src): HTMLVideoElement {
  const v = document.createElement('video');
  v.src = src;
  v.muted = true;
  v.defaultMuted = true;
  v.playsInline = true;
  v.setAttribute('playsinline', '');
  v.setAttribute('webkit-playsinline', '');
  v.preload = 'auto';
  v.controls = false;
  v.disablePictureInPicture = true;
  v.setAttribute('aria-hidden', 'true');
  return v;
}

export function preloadRasengan(): void {
  if (typeof document === 'undefined') return;
  for (const who of ['naruto', 'sasuke'] as const) {
    if (preloadEls[who]) continue;
    const v = makeVideo(who);
    v.className = 'rasengan-vfx rasengan-vfx--preload';
    document.body.appendChild(v);
    v.load();
    preloadEls[who] = v;
  }
  if (!finalePreload) {
    finalePreload = makeVideo('naruto', NARUTO_FINALE.src);
    finalePreload.className = 'rasengan-vfx rasengan-vfx--preload';
    document.body.appendChild(finalePreload);
    finalePreload.load();
  }
}

export function stopRasengan(): void {
  if (startTimer) window.clearTimeout(startTimer);
  if (endTimer) window.clearTimeout(endTimer);
  if (rateTimer) window.clearTimeout(rateTimer);
  startTimer = 0;
  endTimer = 0;
  rateTimer = 0;
  if (active) {
    active.pause();
    active.remove();
    active = null;
  }
}

function pose(x: number, y: number, scale: number): string {
  return 'translate(' + x.toFixed(1) + 'px, ' + y.toFixed(1) + 'px) translate(-50%, -50%) scale(' + scale.toFixed(3) + ')';
}

export function playRasengan(opts: {
  host: HTMLElement;
  from: RasenganRect;
  to: RasenganRect;
  audioStartMs: number;
  impactMs: number;
  reduced: boolean;
  who?: LeaderAttackVfx;
  /** Final Blow: stretch the clip so it covers the Final Blow audio, with the strike at impactMs. */
  finale?: boolean;
  /** End of the Final Blow audio, ms from the lethal hit (audioStart + clip length). */
  audioEndMs?: number;
}): void {
  stopRasengan();
  preloadRasengan();
  const who = opts.who ?? 'naruto';
  const narutoFinale = !!opts.finale && who === 'naruto';
  const sasukeFinale = !!opts.finale && who === 'sasuke';
  const clip = narutoFinale ? NARUTO_FINALE : CLIPS[who];
  const { host, from, to, reduced } = opts;
  const audioStart = Math.max(0, opts.audioStartMs);
  const impact = Math.max(audioStart + 80, opts.impactMs);
  const finale = !!opts.finale;
  const clampRate = (n: number) => Math.min(4, Math.max(0.1, n));
  const audioEnd = Math.max(impact + 200, opts.audioEndMs ?? impact + clip.clipMs);
  // Naruto finale: slow the inward spiral so the burst lands at impact, then play the spin out to the audio end.
  // Sasuke finale: one rate so the crackle and its encoded fade cover the whole Final Blow audio.
  let rate = finale
    ? (who === 'naruto'
      ? clampRate(clip.strikeMs / (impact - audioStart))
      : 1.15)
    : ('syncRate' in clip && clip.syncRate) ? Math.min(4, Math.max(0.25, clip.strikeMs / (impact - audioStart))) : 1;
  const size = Math.max(from.w, from.h, to.w, to.h) * (narutoFinale ? 3.8 : sasukeFinale ? 3.6 : who === 'sasuke' ? 2.15 : 1.7);
  const ax = from.x + from.w * 0.5;
  const ay = from.y + from.h * 0.5;
  const tx = to.x + to.w * 0.5;
  const ty = to.y + to.h * 0.5;

  const v = makeVideo(who, clip.src);
  if (sasukeFinale) v.loop = true;
  v.className = 'rasengan-vfx' + (who === 'sasuke' ? ' rasengan-vfx--sasuke' : '') + (narutoFinale ? ' rasengan-vfx--finale' : '');
  v.style.width = size.toFixed(1) + 'px';
  v.style.height = size.toFixed(1) + 'px';
  v.style.transform = pose(ax, ay, 0.35);
  host.appendChild(v);
  active = v;

  const run = () => {
    if (active !== v) return;

    const chargeEnd = Math.max(0, impact - audioStart);
    const travelMs = sasukeFinale ? 110 : TRAVEL_MS;
    const travel = reduced ? 0 : Math.min(travelMs, chargeEnd * 0.45);
    const travelStart = Math.max(0, chargeEnd - travel);
    // Speed the build-up so the Rasenshuriken is already formed when it leaves Naruto (travel start), not still an orb.
    if (narutoFinale) {
      const formedAt = reduced || travelStart <= 0 ? chargeEnd : travelStart;
      rate = clampRate(clip.strikeMs / Math.max(1, formedAt));
    }
    const applyRate = () => {
      v.defaultPlaybackRate = rate;
      v.playbackRate = rate;
    };
    applyRate();
    v.addEventListener('loadedmetadata', applyRate, { once: true });
    v.addEventListener('playing', applyRate);
    if (sasukeFinale) {
      v.addEventListener('timeupdate', () => {
        if (v.currentTime >= 1.42) v.currentTime = 0.14;
      });
    }
    const play = v.play();
    if (play) play.catch(() => { /* autoplay blocked: skip visual */ });
    const clipWall = finale && who !== 'naruto' ? Math.max(chargeEnd + 200, audioEnd - audioStart) : clip.clipMs / rate;
    const hit = narutoFinale ? 1.85 : sasukeFinale ? 2.05 : who === 'sasuke' ? 1.42 : 1.28;
    const settle = narutoFinale ? 1.42 : sasukeFinale ? 1.48 : who === 'sasuke' ? 1.12 : 1.18;
    const settleAt = chargeEnd + (who === 'sasuke' ? 140 : 220);
    const frames: Keyframe[] = reduced
      ? [
          { transform: pose(ax, ay, 0.7), offset: 0 },
          { transform: pose(tx, ty, 0.9), offset: Math.min(0.98, chargeEnd / clipWall) },
          { transform: pose(tx, ty, 0.9), offset: 1 },
        ]
      : [
          { transform: pose(ax, ay, sasukeFinale ? 0.48 : finale ? 0.45 : 0.32), opacity: 1, offset: 0 },
          { transform: pose(ax, ay, sasukeFinale ? 1.22 : finale ? 1.15 : 1), opacity: 1, offset: Math.min(0.95, travelStart / clipWall) },
          { transform: pose(tx, ty, hit), opacity: 1, offset: Math.min(0.96, chargeEnd / clipWall) },
          { transform: pose(tx, ty, settle), opacity: 1, offset: Math.min(0.97, settleAt / clipWall) },
          ...(sasukeFinale ? [{ transform: pose(tx, ty, 1.36), opacity: 1, offset: Math.min(0.98, Math.max(settleAt + 80, clipWall - 450) / clipWall) }] : []),
          { transform: pose(tx, ty, finale ? 1.32 : 1.12), opacity: sasukeFinale ? 0 : 1, offset: 1 },
        ];
    const clean = frames.filter((f, i) => i === 0 || (f.offset ?? 0) > (frames[i - 1].offset ?? 0) + 0.001);
    v.animate(clean, { duration: clipWall, easing: 'linear', fill: 'forwards' });
    endTimer = window.setTimeout(() => {
      if (active === v) stopRasengan();
    }, clipWall + 40);
  };

  if (audioStart > 0) startTimer = window.setTimeout(run, audioStart);
  else run();
}
