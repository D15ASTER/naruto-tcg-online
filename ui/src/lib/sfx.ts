// Duel SFX: tactile, tabletop-grounded Web Audio synthesis (filtered noise transients + damped wood/paper bodies,
// no raw synth bleeps) plus Collin's 4 uploaded clips. All voices share one master bus + gentle limiter. Safe no-ops when muted or unsupported.
const KEY = 'naruto-tcg:sfx:v1';
export const loadSfx = (): boolean => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } };
export const saveSfx = (on: boolean) => { try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* private mode */ } };
let on = loadSfx();
// Perceptual slider: square the 0..1 value, true silence at 0. Repeated cues get +/-4% pitch so they don't sound robotic.
const amp = () => (vol <= 0 ? 0 : Math.pow(vol, 1.4));
const vary = () => 1 + (Math.random() - 0.5) * 0.08;
export const setSfx = (v: boolean) => { on = v; saveSfx(v); if (v) ac(); };
export const sfxOn = () => on;

let ctx: AudioContext | null = null;
let bus: AudioNode | null = null;
function setPlaybackSession() {
  try {
    const nav = navigator as unknown as { audioSession?: { type: string } };
    if (nav.audioSession && nav.audioSession.type !== 'playback') nav.audioSession.type = 'playback';
  } catch { /* unsupported browser */ }
}
function ac(): AudioContext | null {
  try {
    setPlaybackSession();
    ctx ??= new (window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    if (ctx.state === 'suspended' || (ctx.state as string) === 'interrupted') void ctx.resume().catch(() => {});
    if (!bus) {
      // Master bus -> gentle safety limiter only on true peaks so phone speakers stay loud and clear.
      const g = ctx.createGain(), lim = ctx.createDynamicsCompressor();
      g.gain.value = 1.0;
      lim.threshold.value = -3; lim.knee.value = 6; lim.ratio.value = 6; lim.attack.value = 0.002; lim.release.value = 0.1;
      g.connect(lim).connect(ctx.destination);
      bus = g;
    }
    return ctx;
  } catch { return null; }
}
// iOS Safari unlocks Web Audio only inside a direct user gesture; use touchstart + touchend + click and set audioSession playback.
if (typeof window !== 'undefined') {
  setPlaybackSession();
  const unlock = () => {
    if (!on) return;
    const c = ac(); if (!c) return;
    if (c.state === 'running') return;
    void c.resume().catch(() => {});
    try { const s = c.createBufferSource(); s.buffer = c.createBuffer(1, 1, c.sampleRate); s.connect(c.destination); s.start(0); } catch { /* ignore */ }
  };
  for (const ev of ['touchstart', 'touchend', 'pointerdown', 'click', 'keydown']) window.addEventListener(ev, unlock, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ctx && ctx.state !== 'running') void ctx.resume().catch(() => {}); });
}

// One shared noise buffer, reused by every noise voice.
let nb: AudioBuffer | null = null;
function noiseBuf(c: AudioContext) {
  if (!nb) { nb = c.createBuffer(1, c.sampleRate, c.sampleRate); const d = nb.getChannelData(0); for (let i = 0; i < d.length; i += 1) d[i] = Math.random() * 2 - 1; }
  return nb;
}
type Filt = BiquadFilterType;
// Filtered-noise transient/whoosh with an anti-click attack and exponential decay.
function nz(o: { dur: number; gain: number; type?: Filt; from: number; to?: number; q?: number; attack?: number; peak?: number; delay?: number; hp?: number }) {
  if (amp() <= 0) return;
  const c = on ? ac() : null; if (!c || !bus) return;
  try {
    const t = c.currentTime + (o.delay ?? 0), pv = vary(), src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    src.buffer = noiseBuf(c); src.loop = true;
    f.type = o.type ?? 'bandpass'; f.Q.value = o.q ?? 1.2;
    f.frequency.setValueAtTime(o.from * pv, t);
    if (o.to) f.frequency.exponentialRampToValueAtTime(o.to * pv, t + o.dur);
    const a = o.attack ?? 0.002, pk = o.peak ?? a, lvl = Math.max(0.001, o.gain * amp());
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(lvl, t + a);
    if (pk > a) g.gain.setValueAtTime(lvl, t + pk);
    g.gain.exponentialRampToValueAtTime(0.001, t + o.dur);
    let head: AudioNode = f;
    if (o.hp) { const h = c.createBiquadFilter(); h.type = 'highpass'; h.frequency.value = o.hp; f.connect(h); head = h; }
    src.connect(f); head.connect(g).connect(bus);
    src.start(t, Math.random() * 0.5); src.stop(t + o.dur + 0.02);
    src.onended = () => { src.disconnect(); f.disconnect(); head.disconnect(); g.disconnect(); };
  } catch { /* ignore audio errors */ }
}
// Damped resonant body (wood / lacquer / card stock "thock"): sine with a fast pitch drop, low-passed to stay warm.
function body(o: { freq: number; to?: number; dur: number; gain: number; delay?: number; lp?: number; attack?: number }) {
  if (amp() <= 0) return;
  const c = on ? ac() : null; if (!c || !bus) return;
  try {
    const t = c.currentTime + (o.delay ?? 0), v = vary(), osc = c.createOscillator(), lp = c.createBiquadFilter(), g = c.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(o.freq * v, t);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to * v, t + Math.min(o.dur, 0.08));
    lp.type = 'lowpass'; lp.frequency.value = o.lp ?? 1200; lp.Q.value = 0.7;
    const lvl = Math.max(0.001, o.gain * amp());
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(lvl, t + (o.attack ?? 0.002));
    g.gain.exponentialRampToValueAtTime(0.001, t + o.dur);
    osc.connect(lp).connect(g).connect(bus);
    osc.start(t); osc.stop(t + o.dur + 0.02);
    osc.onended = () => { osc.disconnect(); lp.disconnect(); g.disconnect(); };
  } catch { /* ignore audio errors */ }
}
// Soft bell-like partial (FM-ish shimmer) for chakra/chase accents: triangle through a low-pass, slow-ish attack.
function shimmer(freq: number, dur: number, gain: number, delay = 0) {
  if (amp() <= 0) return;
  const c = on ? ac() : null; if (!c || !bus) return;
  try {
    const t = c.currentTime + delay, o = c.createOscillator(), lp = c.createBiquadFilter(), g = c.createGain();
    o.type = 'triangle'; o.frequency.value = freq * vary();
    lp.type = 'lowpass'; lp.frequency.value = freq * 2.2;
    const lvl = Math.max(0.001, gain * amp());
    g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(lvl, t + 0.012); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(lp).connect(g).connect(bus); o.start(t); o.stop(t + dur + 0.02);
    o.onended = () => { o.disconnect(); lp.disconnect(); g.disconnect(); };
  } catch { /* ignore audio errors */ }
}

// Support set face-down: crisp card-stock "tsk" + soft table contact.
export const playSnap = () => {
  nz({ dur: 0.04, gain: 0.55, from: 3200, to: 1800, q: 1.4 });
  body({ freq: 240, to: 150, dur: 0.065, gain: 0.38 });
};
// Summon: card laid onto the lacquered mat — paper slap, low wooden thock; chase cards add a restrained airy shimmer.
export const playSummon = (chase?: 'manga' | 'alt') => {
  nz({ dur: 0.055, gain: 0.65, from: 2600, to: 900, q: 1.0 });
  body({ freq: 165, to: 75, dur: 0.16, gain: 0.72, lp: 850 });
  body({ freq: 440, to: 300, dur: 0.055, gain: 0.24, delay: 0.004 });
  if (chase) {
    nz({ dur: 0.18, gain: 0.22, from: 2500, to: 6000, q: 2, attack: 0.03, peak: 0.06, delay: 0.03 });
    shimmer(chase === 'manga' ? 1245 : 988, 0.32, 0.12, 0.06);
    shimmer(chase === 'manga' ? 1868 : 1480, 0.26, 0.08, 0.12);
  }
};
// Attack: blade/cloth whoosh — band-passed noise sweeping down, swelling then cutting.
export const playAttack = () => nz({ dur: 0.16, gain: 0.62, from: 4500, to: 700, q: 1.2, attack: 0.025, peak: 0.05 });
// Hit: dull impact — low thump with a short mid knock, no buzzy tone.
export const playHit = () => {
  body({ freq: 125, to: 52, dur: 0.18, gain: 0.8, lp: 650 });
  nz({ dur: 0.065, gain: 0.55, type: 'lowpass', from: 1600, to: 350, q: 0.8 });
};
// Fallback chakra cue (used only if the restore-chakra clip fails to load): warm rising breath + soft partials.
export const playChakra = () => {
  nz({ dur: 0.3, gain: 0.28, from: 600, to: 2400, q: 1.8, attack: 0.12, peak: 0.15 });
  shimmer(659, 0.3, 0.18, 0.04); shimmer(988, 0.34, 0.14, 0.1);
};
// Turn change: quiet paper slide across the mat.
export const playTurn = () => nz({ dur: 0.2, gain: 0.34, from: 700, to: 2200, q: 0.9, attack: 0.06, peak: 0.09 });
// Subtle UI tap: tiny lacquer tick (available for buttons; not wired globally to stay unobtrusive).
export const playTap = () => { nz({ dur: 0.025, gain: 0.12, from: 2400, q: 3 }); body({ freq: 900, to: 600, dur: 0.02, gain: 0.04 }); };

// Uploaded duel clips (loudness-matched to -18 LUFS), decoded once and cached. Base gain 0.42 keeps them moderate at the default slider.
const clips = new Map<string, Promise<AudioBuffer | null>>();
function clip(name: string, c: AudioContext) {
  let p = clips.get(name);
  if (!p) {
    p = fetch(import.meta.env.BASE_URL + 'sfx/' + name + '.mp3').then((r) => r.arrayBuffer()).then((b) => c.decodeAudioData(b)).catch(() => null);
    clips.set(name, p);
  }
  return p;
}
let primed = false;
function playClip(name: string, fallback: () => void) {
  if (amp() <= 0) return;
  const c = on ? ac() : null; if (!c) return;
  if (!primed) { primed = true; for (const n of ['card-destroyed', 'restore-chakra', 'naruto-leader-effect', 'sasuke-leader-effect']) void clip(n, c); }
  void clip(name, c).then((buf) => {
    if (!buf) { fallback(); return; }
    if (!on || amp() <= 0 || !bus) return;
    try {
      const src = c.createBufferSource(), g = c.createGain(), t = c.currentTime;
      src.buffer = buf; g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(0.24 * amp(), t + 0.004);
      src.connect(g).connect(bus); src.start(t);
      src.onended = () => { src.disconnect(); g.disconnect(); };
    } catch { /* ignore audio errors */ }
  });
}
export const playRestoreChakra = () => playClip('restore-chakra', playChakra);
export const playCardDestroyed = () => playClip('card-destroyed', playHit);
export const playLeaderEffect = (cardId?: string) => {
  if (cardId === 'N-012') playClip('sasuke-leader-effect', () => {});
  else if (cardId === 'N-001') playClip('naruto-leader-effect', () => {});
};

// Auto-Pass (No Moves) preference: opt-in, default off.
const AP_KEY = 'naruto-tcg:autopass:v1';
export const loadAutoPass = (): boolean => { try { return localStorage.getItem(AP_KEY) === 'on'; } catch { return false; } };
export const saveAutoPass = (v: boolean) => { try { localStorage.setItem(AP_KEY, v ? 'on' : 'off'); } catch { /* private mode */ } };

// General game preferences (Settings sheet). Each is read where it takes effect, so no cross-component sync is needed.
const rd = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const wr = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };
const VOL_KEY = 'naruto-tcg:sfxvol:v1';
const savedVol = rd(VOL_KEY);
let vol = savedVol === null || !Number.isFinite(Number(savedVol)) ? 1 : Math.min(1, Math.max(0, Number(savedVol)));
export const sfxVolume = () => vol;
export const setSfxVolume = (v: number) => { vol = Math.min(1, Math.max(0, v)); wr(VOL_KEY, String(vol)); };
const CALLOUT_KEY = 'naruto-tcg:callouts:v1';
export const loadCallouts = () => rd(CALLOUT_KEY) !== 'off';
export const saveCallouts = (v: boolean) => wr(CALLOUT_KEY, v ? 'on' : 'off');
const DIFF_KEY = 'naruto-tcg:aidiff:v1';
export type AiDiff = 'casual' | 'standard' | 'jonin';
export const loadAiDiff = (): AiDiff => { const v = rd(DIFF_KEY); return v === 'casual' || v === 'jonin' ? v : 'standard'; };
export const saveAiDiff = (v: AiDiff) => wr(DIFF_KEY, v);
const SPEED_KEY = 'naruto-tcg:speed:v1';
export const fastDuel = () => rd(SPEED_KEY) === 'fast';
export const saveFastDuel = (v: boolean) => wr(SPEED_KEY, v ? 'fast' : 'normal');
const FX_KEY = 'naruto-tcg:fx:v1';
export const loadFx = () => rd(FX_KEY) !== 'off';
export const setFx = (v: boolean) => { wr(FX_KEY, v ? 'on' : 'off'); document.documentElement.classList.toggle('reduced-fx', !v); };
export function resetGameSettings() {
  setSfx(true); setSfxVolume(1); saveAutoPass(false); saveCallouts(true); saveAiDiff('standard'); saveFastDuel(false); setFx(true);
}
