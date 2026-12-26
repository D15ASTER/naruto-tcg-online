/**
 * Leader Naruto attack: screen-blended Rasengan clip.
 * The encoded clip bursts open at 650ms and runs ~2.09s, matching naruto-minato-attack.mp3.
 * Mounted on the board host (not inside .dvfx-root) so mix-blend-mode: screen sees the cards.
 */

const SRC = import.meta.env.BASE_URL + 'vfx/naruto-rasengan.mp4';
const BURST_MS = 650;
const CLIP_MS = 2090;
const TRAVEL_MS = 180;

export interface RasenganRect { x: number; y: number; w: number; h: number }

let preloadEl: HTMLVideoElement | null = null;
let active: HTMLVideoElement | null = null;
let startTimer = 0;
let endTimer = 0;

function makeVideo(): HTMLVideoElement {
  const v = document.createElement('video');
  v.src = SRC;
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
  if (preloadEl || typeof document === 'undefined') return;
  preloadEl = makeVideo();
  preloadEl.className = 'rasengan-vfx rasengan-vfx--preload';
  document.body.appendChild(preloadEl);
  preloadEl.load();
}

export function stopRasengan(): void {
  if (startTimer) window.clearTimeout(startTimer);
  if (endTimer) window.clearTimeout(endTimer);
  startTimer = 0;
  endTimer = 0;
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
}): void {
  stopRasengan();
  preloadRasengan();
  const { host, from, to, reduced } = opts;
  const audioStart = Math.max(0, opts.audioStartMs);
  const impact = Math.max(audioStart + 80, opts.impactMs);
  const rate = Math.min(4, Math.max(0.25, BURST_MS / (impact - audioStart)));
  const size = Math.max(from.w, from.h, to.w, to.h) * 1.7;
  const ax = from.x + from.w * 0.5;
  const ay = from.y + from.h * 0.5;
  const tx = to.x + to.w * 0.5;
  const ty = to.y + to.h * 0.5;

  const v = makeVideo();
  v.className = 'rasengan-vfx';
  v.style.width = size.toFixed(1) + 'px';
  v.style.height = size.toFixed(1) + 'px';
  v.style.transform = pose(ax, ay, 0.35);
  host.appendChild(v);
  active = v;

  const run = () => {
    if (active !== v) return;
    v.playbackRate = rate;
    const play = v.play();
    if (play) play.catch(() => { /* autoplay blocked: skip visual */ });

    const chargeEnd = Math.max(0, impact - audioStart);
    const travel = reduced ? 0 : Math.min(TRAVEL_MS, chargeEnd * 0.45);
    const travelStart = Math.max(0, chargeEnd - travel);
    const clipWall = CLIP_MS / rate;
    const frames: Keyframe[] = reduced
      ? [
          { transform: pose(ax, ay, 0.7), offset: 0 },
          { transform: pose(tx, ty, 0.9), offset: Math.min(0.98, chargeEnd / clipWall) },
          { transform: pose(tx, ty, 0.9), offset: 1 },
        ]
      : [
          { transform: pose(ax, ay, 0.32), offset: 0 },
          { transform: pose(ax, ay, 1), offset: Math.min(0.98, travelStart / clipWall) },
          { transform: pose(tx, ty, 1.28), offset: Math.min(0.99, chargeEnd / clipWall) },
          { transform: pose(tx, ty, 1.18), offset: Math.min(1, (chargeEnd + 220) / clipWall) },
          { transform: pose(tx, ty, 1.12), offset: 1 },
        ];
    // Drop duplicate offsets so WAAPI accepts the list.
    const clean = frames.filter((f, i) => i === 0 || (f.offset ?? 0) > (frames[i - 1].offset ?? 0) + 0.001);
    v.animate(clean, { duration: clipWall, easing: 'linear', fill: 'forwards' });
    endTimer = window.setTimeout(() => {
      if (active === v) stopRasengan();
    }, clipWall + 40);
  };

  if (audioStart > 0) startTimer = window.setTimeout(run, audioStart);
  else run();
}
