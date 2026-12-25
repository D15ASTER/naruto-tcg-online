// Procedural Web Audio engine: zero-KB SFX suite + subtle duel BGM loop.
// One lazy AudioContext, separate SFX/BGM buses, iOS Safari unlock, cached noise, per-cue cooldowns.
// Safe no-ops when muted, unsupported, or before the first user gesture.

const SFX_KEY = 'naruto-tcg:sfx:v1';
const SFX_VOL_KEY = 'naruto-tcg:sfxvol:v1';
const BGM_KEY = 'naruto-tcg:bgm:v1';
const BGM_VOL_KEY = 'naruto-tcg:bgmvol:v1';

const rd = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const wr = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

export const loadSfx = (): boolean => rd(SFX_KEY) !== 'off';
export const saveSfx = (on: boolean) => wr(SFX_KEY, on ? 'on' : 'off');
let sfxEnabled = loadSfx();

const savedSfxVol = rd(SFX_VOL_KEY);
let sfxVol = savedSfxVol === null || !Number.isFinite(Number(savedSfxVol)) ? 1 : Math.min(1, Math.max(0, Number(savedSfxVol)));
export const sfxVolume = () => sfxVol;
export const sfxOn = () => sfxEnabled;

let bgmEnabled = rd(BGM_KEY) !== 'off';
const savedBgmVol = rd(BGM_VOL_KEY);
let bgmVol = savedBgmVol === null || !Number.isFinite(Number(savedBgmVol)) ? 45 : Math.min(100, Math.max(0, Number(savedBgmVol)));
export const isBgmEnabled = () => bgmEnabled;
export const getBgmVolume = () => bgmVol;

// Perceptual curves. SFX keeps the previous 0..1 slider feel (v^1.4). BGM is stored 0..100.
const sfxAmp = () => (sfxVol <= 0 ? 0 : Math.pow(sfxVol, 1.4));
const bgmAmp = () => (bgmVol <= 0 ? 0 : Math.pow(bgmVol / 100, 1.15) * 0.72);

const RAMP = 0.022;

type WebkitWindow = Window & { webkitAudioContext?: typeof AudioContext };

let ctx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let sfxBus: GainNode | null = null;
let sfxGain: GainNode | null = null;
let bgmBus: GainNode | null = null;
let bgmDuckGain: GainNode | null = null;
let bgmGain: GainNode | null = null;
let unlocked = false;
let hiddenSuspend = false;
let white: AudioBuffer | null = null;
let pink: AudioBuffer | null = null;

function setPlaybackSession() {
  try {
    const nav = navigator as unknown as { audioSession?: { type: string } };
    if (nav.audioSession && nav.audioSession.type !== 'playback') nav.audioSession.type = 'playback';
  } catch { /* unsupported */ }
}

function ramp(param: AudioParam, value: number, tc = RAMP) {
  if (!ctx) return;
  const t = ctx.currentTime;
  try {
    param.cancelScheduledValues(t);
    param.setTargetAtTime(value, t, tc);
  } catch {
    param.value = value;
  }
}

function applySfxGain() {
  if (!sfxGain) return;
  ramp(sfxGain.gain, sfxEnabled ? sfxAmp() : 0);
}
function applyBgmGain() {
  if (!bgmGain) return;
  const live = bgmEnabled && bgmWanted && !bgmStopping ? bgmAmp() : 0;
  ramp(bgmGain.gain, live, bgmStopping ? 0.09 : 0.08);
}

function makeNoise(c: AudioContext, kind: 'white' | 'pink') {
  const len = Math.floor(c.sampleRate * 2);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  if (kind === 'white') {
    for (let i = 0; i < len; i += 1) d[i] = Math.random() * 2 - 1;
    return buf;
  }
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < len; i += 1) {
    const w = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.969 * b2 + w * 0.153852;
    b3 = 0.8665 * b3 + w * 0.3104856;
    b4 = 0.55 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.016898;
    d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
    b6 = w * 0.115926;
  }
  return buf;
}

function ensureGraph(c: AudioContext) {
  if (masterGain) return;
  masterGain = c.createGain();
  masterGain.gain.value = 0.9;
  masterGain.connect(c.destination);

  sfxBus = c.createGain();
  const comp = c.createDynamicsCompressor();
  comp.threshold.value = -10;
  comp.knee.value = 6;
  comp.ratio.value = 8;
  comp.attack.value = 0.003;
  comp.release.value = 0.08;
  sfxGain = c.createGain();
  sfxGain.gain.value = sfxEnabled ? sfxAmp() : 0;
  sfxBus.connect(comp).connect(sfxGain).connect(masterGain);

  bgmBus = c.createGain();
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 5800;
  lp.Q.value = 0.7;
  bgmDuckGain = c.createGain();
  bgmDuckGain.gain.value = 1;
  bgmGain = c.createGain();
  bgmGain.gain.value = 0;
  bgmBus.connect(lp).connect(bgmDuckGain).connect(bgmGain).connect(masterGain);

  white = makeNoise(c, 'white');
  pink = makeNoise(c, 'pink');
}

function ac(): AudioContext | null {
  try {
    setPlaybackSession();
    if (!ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as WebkitWindow).webkitAudioContext;
      if (!Ctor) return null;
      ctx = new Ctor();
    }
    ensureGraph(ctx);
    if (unlocked && (ctx.state === 'suspended' || (ctx.state as string) === 'interrupted')) void ctx.resume().catch(() => {});
    return ctx;
  } catch { return null; }
}

function unlockFromGesture() {
  setPlaybackSession();
  const c = ac();
  if (!c) return;
  const already = unlocked && c.state === 'running';
  unlocked = true;
  if (c.state !== 'running') {
    void c.resume().then(() => { if (bgmWanted && bgmEnabled) startScheduler(); }).catch(() => {});
  }
  if (!already) {
    try {
      const s = c.createBufferSource();
      s.buffer = c.createBuffer(1, 1, c.sampleRate);
      s.connect(c.destination);
      s.start(0);
    } catch { /* ignore */ }
  }
  if (bgmWanted && bgmEnabled) startScheduler();
}

if (typeof window !== 'undefined') {
  setPlaybackSession();
  const opts: AddEventListenerOptions = { capture: true, passive: true };
  for (const ev of ['pointerdown', 'touchstart', 'click', 'keydown']) window.addEventListener(ev, unlockFromGesture, opts);

  const hide = () => {
    if (!ctx || ctx.state !== 'running') return;
    hiddenSuspend = true;
    void ctx.suspend().catch(() => {});
  };
  const show = () => {
    if (!hiddenSuspend || !ctx) return;
    hiddenSuspend = false;
    if (!unlocked) return;
    void ctx.resume().then(() => {
      if (bgmWanted && bgmEnabled && !bgmStopping) startScheduler();
    }).catch(() => {});
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) hide(); else show(); });
  window.addEventListener('pagehide', hide);
  window.addEventListener('pageshow', show);
}

const lastCue = new Map<string, number>();
function cooled(name: string, ms: number) {
  const now = performance.now();
  const prev = lastCue.get(name) ?? -1e9;
  if (now - prev < ms) return false;
  lastCue.set(name, now);
  return true;
}
const vary = (pct = 0.04) => 1 + (Math.random() - 0.5) * 2 * pct;

function canSfx() {
  if (!sfxEnabled || sfxAmp() <= 0 || !unlocked) return null;
  const c = ac();
  if (!c || !sfxBus || c.state !== 'running') return null;
  return c;
}

function envGain(g: GainNode, t: number, peak: number, attack: number, dur: number) {
  const p = Math.max(0.0001, peak);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(p, t + Math.max(0.001, attack));
  g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(attack + 0.004, dur));
}

function noiseVoice(o: {
  dur: number; gain: number; type?: BiquadFilterType; from: number; to?: number; q?: number;
  attack?: number; delay?: number; pink?: boolean; pan?: number; dest?: AudioNode; rate?: number;
}) {
  const c = ctx;
  const dest = o.dest ?? sfxBus;
  if (!c || !dest || !white || !pink) return;
  try {
    const t = c.currentTime + (o.delay ?? 0);
    const src = c.createBufferSource();
    const f = c.createBiquadFilter();
    const g = c.createGain();
    src.buffer = o.pink ? pink : white;
    src.loop = true;
    src.playbackRate.value = o.rate ?? 1;
    f.type = o.type ?? 'bandpass';
    f.Q.value = o.q ?? 1.1;
    const pv = o.rate ?? 1;
    f.frequency.setValueAtTime(Math.max(40, o.from * pv), t);
    if (o.to) f.frequency.exponentialRampToValueAtTime(Math.max(40, o.to * pv), t + o.dur);
    envGain(g, t, o.gain, o.attack ?? 0.002, o.dur);
    src.connect(f).connect(g);
    let tail: AudioNode = g;
    if (o.pan && typeof c.createStereoPanner === 'function') {
      const pan = c.createStereoPanner();
      pan.pan.value = Math.max(-1, Math.min(1, o.pan));
      g.connect(pan);
      tail = pan;
    }
    tail.connect(dest);
    src.start(t, Math.random() * 1.2);
    src.stop(t + o.dur + 0.03);
    src.onended = () => { try { src.disconnect(); f.disconnect(); g.disconnect(); tail.disconnect(); } catch { /* */ } };
  } catch { /* ignore */ }
}

function tone(o: {
  freq: number; to?: number; dur: number; gain: number; delay?: number; type?: OscillatorType;
  attack?: number; lp?: number; hp?: number; pan?: number; dest?: AudioNode; detune?: number;
}) {
  const c = ctx;
  const dest = o.dest ?? sfxBus;
  if (!c || !dest) return;
  try {
    const t = c.currentTime + (o.delay ?? 0);
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(Math.max(20, o.freq), t);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t + Math.min(o.dur, 0.12));
    if (o.detune) osc.detune.value = o.detune;
    envGain(g, t, o.gain, o.attack ?? 0.003, o.dur);
    let node: AudioNode = osc;
    if (o.lp) {
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = o.lp; lp.Q.value = 0.7;
      node.connect(lp); node = lp;
    }
    if (o.hp) {
      const hp = c.createBiquadFilter();
      hp.type = 'highpass'; hp.frequency.value = o.hp;
      node.connect(hp); node = hp;
    }
    node.connect(g);
    let tail: AudioNode = g;
    if (o.pan && typeof c.createStereoPanner === 'function') {
      const p = c.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, o.pan));
      g.connect(p);
      tail = p;
    }
    tail.connect(dest);
    osc.start(t);
    osc.stop(t + o.dur + 0.03);
    osc.onended = () => { try { osc.disconnect(); g.disconnect(); } catch { /* */ } };
  } catch { /* ignore */ }
}

// ---------- SFX cues ----------

export function playTap() {
  if (!cooled('tap', 28) || !canSfx()) return;
  const v = vary(0.04);
  noiseVoice({ dur: 0.018, gain: 0.16, from: 2800 * v, to: 1800 * v, q: 2.4, attack: 0.001 });
  tone({ freq: 960 * v, to: 620 * v, dur: 0.022, gain: 0.07, lp: 1800 });
}
export const playUiTap = playTap;

export function playUiConfirm() {
  if (!cooled('confirm', 40) || !canSfx()) return;
  const v = vary(0.03);
  tone({ freq: 587.33 * v, dur: 0.055, gain: 0.09, type: 'triangle', attack: 0.004, lp: 3200 });
  tone({ freq: 880 * v, dur: 0.05, gain: 0.055, type: 'sine', delay: 0.012, attack: 0.004, lp: 3600 });
  noiseVoice({ dur: 0.016, gain: 0.06, from: 2200, q: 2, attack: 0.001 });
}

export function playUiBack() {
  if (!cooled('back', 36) || !canSfx()) return;
  const v = vary(0.035);
  tone({ freq: 500 * v, to: 300 * v, dur: 0.028, gain: 0.08, lp: 1100 });
  noiseVoice({ dur: 0.02, gain: 0.07, type: 'lowpass', from: 1400, q: 0.8, attack: 0.001 });
}

export function playUiToggle(on: boolean) {
  if (!cooled('toggle', 36) || !canSfx()) return;
  const v = vary(0.03);
  if (on) {
    tone({ freq: 520 * v, to: 780 * v, dur: 0.04, gain: 0.07, type: 'triangle', lp: 2400 });
    noiseVoice({ dur: 0.014, gain: 0.08, from: 2600, q: 2.2, attack: 0.001 });
  } else {
    tone({ freq: 740 * v, to: 420 * v, dur: 0.04, gain: 0.065, type: 'triangle', lp: 2000 });
    noiseVoice({ dur: 0.014, gain: 0.07, from: 1800, q: 1.8, attack: 0.001 });
  }
}

export function playCardDraw() {
  if (!cooled('draw', 40) || !canSfx()) return;
  const v = vary(0.045);
  noiseVoice({ dur: 0.065, gain: 0.22, from: 1300 * v, to: 4200 * v, q: 1.1, attack: 0.008, pink: true });
  noiseVoice({ dur: 0.018, gain: 0.12, type: 'highpass', from: 2400 * v, q: 0.7, delay: 0.04, attack: 0.001 });
  tone({ freq: 420 * v, to: 260 * v, dur: 0.03, gain: 0.04, delay: 0.042, lp: 900 });
}

export function playCardSelect() {
  if (!cooled('select', 30) || !canSfx()) return;
  const v = vary(0.04);
  noiseVoice({ dur: 0.018, gain: 0.09, type: 'highpass', from: 2600 * v, q: 0.7, attack: 0.001 });
}

export function playCardPlay() {
  if (!cooled('snap', 32) || !canSfx()) return;
  const v = vary(0.04);
  tone({ freq: 150 * v, to: 55 * v, dur: 0.035, gain: 0.28, lp: 500 });
  noiseVoice({ dur: 0.026, gain: 0.2, from: 2400 * v, to: 1600 * v, q: 1.5, attack: 0.001 });
}
export const playSnap = playCardPlay;

export function playShuffle() {
  if (!cooled('shuffle', 80) || !canSfx()) return;
  for (let i = 0; i < 5; i += 1) {
    const v = vary(0.05);
    const d = i * 0.028;
    noiseVoice({ dur: 0.022, gain: 0.11 - i * 0.008, from: 2100 * v, to: 1400 * v, q: 1.4, delay: d, attack: 0.001 });
    tone({ freq: 280 * v, to: 160 * v, dur: 0.02, gain: 0.05, delay: d, lp: 700 });
  }
}

export function playTurn(isPlayer = true) {
  if (!cooled('turn', 60) || !canSfx()) return;
  if (isPlayer) {
    tone({ freq: 587.33, dur: 0.16, gain: 0.09, type: 'triangle', attack: 0.004, lp: 2800 });
    tone({ freq: 880, dur: 0.18, gain: 0.07, type: 'triangle', delay: 0.07, attack: 0.004, lp: 3200 });
    tone({ freq: 1174.66, dur: 0.12, gain: 0.03, type: 'sine', delay: 0.07, attack: 0.006 });
    tone({ freq: 110, to: 62, dur: 0.12, gain: 0.12, lp: 280, attack: 0.004 });
  } else {
    tone({ freq: 440, to: 293.66, dur: 0.09, gain: 0.07, type: 'triangle', lp: 1400 });
    noiseVoice({ dur: 0.03, gain: 0.08, type: 'lowpass', from: 900, q: 0.8, attack: 0.001 });
    tone({ freq: 180, to: 110, dur: 0.06, gain: 0.08, lp: 420 });
  }
}

export function playSummon(isEx = false) {
  if (!cooled('summon', 50) || !canSfx()) return;
  tone({ freq: 115, to: 42, dur: 0.18, gain: isEx ? 0.42 : 0.34, lp: 420, attack: 0.003 });
  noiseVoice({ dur: 0.2, gain: 0.16, from: 1800, to: 420, q: 0.9, attack: 0.012, pink: true });
  tone({ freq: isEx ? 987.77 : 783.99, dur: 0.14, gain: 0.06, type: 'triangle', delay: 0.02, attack: 0.003, lp: 3600 });
  noiseVoice({ dur: 0.03, gain: 0.1, from: 3200, q: 2, attack: 0.001 });
  if (isEx) {
    tone({ freq: 587.33, dur: 0.38, gain: 0.055, type: 'sine', delay: 0.04, attack: 0.02 });
    tone({ freq: 880, dur: 0.36, gain: 0.04, type: 'triangle', delay: 0.06, attack: 0.025 });
    tone({ freq: 1174.66, dur: 0.32, gain: 0.025, type: 'sine', delay: 0.08, attack: 0.03 });
    duckBgm(-5, 220, 480);
  }
}

export function playSetSupport() {
  if (!cooled('support', 36) || !canSfx()) return;
  const v = vary(0.035);
  noiseVoice({ dur: 0.028, gain: 0.16, from: 2800 * v, to: 1700 * v, q: 1.6, attack: 0.001 });
  tone({ freq: 210 * v, to: 120 * v, dur: 0.04, gain: 0.12, lp: 600 });
  tone({ freq: 659.25 * v, dur: 0.09, gain: 0.035, type: 'sine', delay: 0.02, attack: 0.008, lp: 2400 });
}

export function playAttack() {
  if (!cooled('attack', 40) || !canSfx()) return;
  const c = canSfx();
  if (!c || !sfxBus || !white) return;
  try {
    const t = c.currentTime;
    const src = c.createBufferSource();
    const f = c.createBiquadFilter();
    const g = c.createGain();
    src.buffer = white;
    src.loop = true;
    f.type = 'bandpass';
    f.Q.value = 1.3;
    f.frequency.setValueAtTime(650, t);
    f.frequency.exponentialRampToValueAtTime(3600, t + 0.06);
    f.frequency.exponentialRampToValueAtTime(900, t + 0.14);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.2, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    src.connect(f).connect(g).connect(sfxBus);
    src.start(t, Math.random() * 0.8);
    src.stop(t + 0.17);
    src.onended = () => { try { src.disconnect(); f.disconnect(); g.disconnect(); } catch { /* */ } };
  } catch { /* */ }
  const v = vary(0.04);
  noiseVoice({ dur: 0.03, gain: 0.14, from: 1800 * v, q: 1.6, delay: 0.05, attack: 0.001 });
  tone({ freq: 190 * v, to: 90 * v, dur: 0.05, gain: 0.1, delay: 0.05, lp: 500 });
}

export function playHit(heavy = false) {
  if (!cooled('hit', 36) || !canSfx()) return;
  const v = vary(0.045);
  noiseVoice({ dur: 0.008, gain: heavy ? 0.22 : 0.16, from: 3500 * v, q: 1.2, attack: 0.001 });
  tone({ freq: (heavy ? 110 : 130) * v, to: (heavy ? 32 : 38) * v, dur: heavy ? 0.22 : 0.14, gain: heavy ? 0.46 : 0.34, lp: 380, attack: 0.002 });
  noiseVoice({ dur: heavy ? 0.09 : 0.055, gain: heavy ? 0.2 : 0.15, from: 1400 * v, to: 500, q: 0.9, attack: 0.001 });
}

export function playRestoreChakra() {
  if (!cooled('chakra', 80) || !canSfx()) return;
  const notes = [293.66, 329.63, 440, 587.33];
  notes.forEach((f, i) => {
    const d = i * 0.07;
    tone({ freq: f, dur: 0.28, gain: 0.07, type: 'triangle', delay: d, attack: 0.012, lp: 2800 });
    tone({ freq: f * 2, dur: 0.24, gain: 0.025, type: 'sine', delay: d + 0.01, attack: 0.02, detune: 7 });
    tone({ freq: f * 2, dur: 0.22, gain: 0.018, type: 'sine', delay: d + 0.01, attack: 0.02, detune: -8 });
  });
  noiseVoice({ dur: 0.32, gain: 0.05, from: 800, to: 2400, q: 1.4, attack: 0.08, pink: true });
}

export function playCardDestroyed() {
  if (!cooled('ko', 70) || !canSfx()) return;
  tone({ freq: 92, to: 36, dur: 0.28, gain: 0.48, lp: 320, attack: 0.003 });
  noiseVoice({ dur: 0.22, gain: 0.18, from: 2400, to: 280, q: 0.8, attack: 0.004, pink: true });
  tone({ freq: 196, dur: 0.46, gain: 0.06, type: 'sine', delay: 0.04, attack: 0.01, lp: 900 });
  tone({ freq: 392, dur: 0.4, gain: 0.035, type: 'triangle', delay: 0.05, attack: 0.012 });
  tone({ freq: 311, dur: 0.36, gain: 0.02, type: 'sine', delay: 0.06, attack: 0.014 });
  duckBgm(-5, 240, 500);
}

function leaderKind(idOrName?: string): 'naruto' | 'sasuke' | 'default' {
  const s = (idOrName ?? '').toLowerCase();
  if (s === 'n-001' || s.includes('naruto')) return 'naruto';
  if (s === 'n-012' || s.includes('sasuke')) return 'sasuke';
  return 'default';
}

export function playLeaderEffect(leaderIdOrName?: string) {
  if (!cooled('leader', 80) || !canSfx()) return;
  noiseVoice({ dur: 0.075, gain: 0.12, from: 400, to: 2200, q: 1.1, attack: 0.04, pink: true });
  tone({ freq: 140, to: 420, dur: 0.075, gain: 0.06, type: 'triangle', attack: 0.03, lp: 1600 });
  tone({ freq: 120, to: 38, dur: 0.2, gain: 0.42, delay: 0.07, lp: 360, attack: 0.002 });
  const kind = leaderKind(leaderIdOrName);
  if (kind === 'naruto') {
    noiseVoice({ dur: 0.28, gain: 0.16, from: 700, to: 1800, q: 1.6, delay: 0.08, attack: 0.03, pink: true });
    tone({ freq: 220, dur: 0.3, gain: 0.05, type: 'sawtooth', delay: 0.09, attack: 0.02, lp: 700, detune: 6 });
    tone({ freq: 330, dur: 0.26, gain: 0.04, type: 'triangle', delay: 0.11, attack: 0.02 });
    tone({ freq: 440, dur: 0.24, gain: 0.03, type: 'sine', delay: 0.13, attack: 0.02, detune: -5 });
  } else if (kind === 'sasuke') {
    noiseVoice({ dur: 0.16, gain: 0.14, type: 'highpass', from: 3200, q: 0.8, delay: 0.075, attack: 0.001 });
    tone({ freq: 1760, to: 2480, dur: 0.12, gain: 0.045, type: 'square', delay: 0.08, attack: 0.002, lp: 4200 });
    tone({ freq: 1320, to: 1980, dur: 0.1, gain: 0.03, type: 'sawtooth', delay: 0.1, attack: 0.002, lp: 3800 });
    noiseVoice({ dur: 0.05, gain: 0.1, from: 4800, q: 2.4, delay: 0.14, attack: 0.001 });
  } else {
    tone({ freq: 293.66, dur: 0.28, gain: 0.07, type: 'triangle', delay: 0.08, attack: 0.008 });
    tone({ freq: 440, dur: 0.26, gain: 0.055, type: 'triangle', delay: 0.09, attack: 0.01 });
    tone({ freq: 587.33, dur: 0.22, gain: 0.035, type: 'sine', delay: 0.1, attack: 0.012 });
  }
  duckBgm(-5, 260, 520);
}

export function playVictory() {
  if (!cooled('victory', 400) || !canSfx()) return;
  const notes = [293.66, 349.23, 440, 587.33];
  notes.forEach((f, i) => {
    const d = i * 0.22;
    tone({ freq: f, dur: 0.42, gain: 0.1, type: 'triangle', delay: d, attack: 0.006, lp: 3400 });
    tone({ freq: f * 2, dur: 0.28, gain: 0.03, type: 'sine', delay: d, attack: 0.008 });
    tone({ freq: i === 3 ? 73.42 : 98, to: 46, dur: 0.18, gain: 0.22, delay: d, lp: 280, attack: 0.003 });
  });
  duckBgm(-8, 900, 500);
  window.setTimeout(() => stopBgm(), 280);
}

export function playDefeat() {
  if (!cooled('defeat', 400) || !canSfx()) return;
  const notes = [440, 349.23, 293.66, 220];
  notes.forEach((f, i) => {
    const d = i * 0.24;
    tone({ freq: f, dur: 0.46, gain: 0.075, type: 'triangle', delay: d, attack: 0.01, lp: 1800 });
    tone({ freq: f * 1.5, dur: 0.3, gain: 0.02, type: 'sine', delay: d + 0.01, attack: 0.012 });
  });
  tone({ freq: 80, to: 36, dur: 0.32, gain: 0.28, delay: 0.72, lp: 240, attack: 0.004 });
  duckBgm(-8, 800, 500);
  window.setTimeout(() => stopBgm(), 260);
}

let previewTimer: number | null = null;
export function previewSfxVolume() {
  if (!sfxEnabled) return;
  if (previewTimer !== null) window.clearTimeout(previewTimer);
  previewTimer = window.setTimeout(() => { previewTimer = null; playTap(); }, 70);
}

// ---------- ducking ----------

export function duckBgm(amountDb = -5, holdMs = 180, releaseMs = 450) {
  if (!ctx || !bgmDuckGain || !bgmEnabled) return;
  try {
    const t = ctx.currentTime;
    const ducked = Math.pow(10, amountDb / 20);
    const g = bgmDuckGain.gain;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(ducked, t, 0.02);
    g.setTargetAtTime(1, t + holdMs / 1000, Math.max(0.03, releaseMs / 1000 / 3));
  } catch { /* ignore */ }
}

// ---------- BGM ----------

const BPM = 96;
const STEP = 60 / BPM / 4; // 16th
const LOOKAHEAD = 0.1;
let bgmWanted = false;
let bgmStopping = false;
let schedTimer: number | null = null;
let nextStepTime = 0;
let stepIndex = 0;
let stopTimer: number | null = null;
let padNodes: { stop: (when: number) => void } | null = null;
let delayIn: GainNode | null = null;

// D minor pentatonic: D F G A C
const D2 = 73.42, A2 = 110;
const D3 = 146.83, F3 = 174.61, G3 = 196.0, A3 = 220.0, C4 = 261.63;
const D4 = 293.66, F4 = 349.23, A4 = 440.0, C5 = 523.25;

function ensureDelay(c: AudioContext) {
  if (delayIn || !bgmBus) return;
  delayIn = c.createGain();
  const delay = c.createDelay(1.2);
  delay.delayTime.value = 0.46875; // dotted 8th at 96 BPM
  const fb = c.createGain();
  fb.gain.value = 0.22;
  const wet = c.createGain();
  wet.gain.value = 0.16;
  const damp = c.createBiquadFilter();
  damp.type = 'lowpass';
  damp.frequency.value = 2400;
  delayIn.connect(delay);
  delay.connect(damp).connect(fb).connect(delay);
  damp.connect(wet).connect(bgmBus);
}

function startPad(c: AudioContext) {
  if (padNodes || !bgmBus) return;
  const g = c.createGain();
  g.gain.value = 0.0001;
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 620;
  lp.Q.value = 0.6;
  const o1 = c.createOscillator();
  const o2 = c.createOscillator();
  o1.type = 'triangle'; o2.type = 'triangle';
  o1.frequency.value = D2; o2.frequency.value = A2;
  o2.detune.value = 4;
  const lfo = c.createOscillator();
  const lfoG = c.createGain();
  lfo.frequency.value = 0.07;
  lfoG.gain.value = 180;
  lfo.connect(lfoG).connect(lp.frequency);
  o1.connect(lp); o2.connect(lp); lp.connect(g).connect(bgmBus);
  const t = c.currentTime;
  g.gain.setTargetAtTime(0.045, t, 0.18);
  o1.start(t); o2.start(t); lfo.start(t);
  padNodes = {
    stop: (when: number) => {
      try {
        g.gain.setTargetAtTime(0.0001, when, 0.08);
        o1.stop(when + 0.4); o2.stop(when + 0.4); lfo.stop(when + 0.4);
      } catch { /* */ }
      padNodes = null;
    },
  };
}

function bgmTone(time: number, freq: number, dur: number, gain: number, pan: number, send: number) {
  const c = ctx;
  if (!c || !bgmBus) return;
  try {
    const osc = c.createOscillator();
    const harm = c.createOscillator();
    const g = c.createGain();
    const lp = c.createBiquadFilter();
    osc.type = 'triangle';
    harm.type = 'sine';
    osc.frequency.setValueAtTime(freq, time);
    harm.frequency.setValueAtTime(freq * 2, time);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(freq * 4.2, time);
    lp.frequency.exponentialRampToValueAtTime(Math.max(180, freq * 1.3), time + dur);
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(gain, time + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    const hg = c.createGain();
    hg.gain.value = 0.28;
    osc.connect(lp);
    harm.connect(hg).connect(lp);
    lp.connect(g);
    let tail: AudioNode = g;
    if (typeof c.createStereoPanner === 'function') {
      const p = c.createStereoPanner();
      p.pan.value = pan;
      g.connect(p);
      tail = p;
    }
    tail.connect(bgmBus);
    if (send > 0 && delayIn) {
      const sg = c.createGain();
      sg.gain.value = send;
      tail.connect(sg).connect(delayIn);
    }
    osc.start(time); harm.start(time);
    osc.stop(time + dur + 0.03); harm.stop(time + dur + 0.03);
  } catch { /* */ }
}

function bgmDrum(time: number, gain: number, freq: number, wood: boolean) {
  const c = ctx;
  if (!c || !bgmBus || !pink) return;
  try {
    const osc = c.createOscillator();
    const g = c.createGain();
    const lp = c.createBiquadFilter();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, time);
    osc.frequency.exponentialRampToValueAtTime(Math.max(36, freq * 0.55), time + 0.08);
    lp.type = 'lowpass';
    lp.frequency.value = wood ? 1400 : 420;
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(gain, time + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, time + (wood ? 0.06 : 0.14));
    osc.connect(lp).connect(g).connect(bgmBus);
    osc.start(time); osc.stop(time + 0.18);

    const src = c.createBufferSource();
    const nf = c.createBiquadFilter();
    const ng = c.createGain();
    src.buffer = pink;
    src.loop = true;
    nf.type = 'lowpass';
    nf.frequency.value = wood ? 1800 : 700;
    ng.gain.setValueAtTime(0.0001, time);
    ng.gain.exponentialRampToValueAtTime(gain * (wood ? 0.55 : 0.28), time + 0.002);
    ng.gain.exponentialRampToValueAtTime(0.0001, time + (wood ? 0.035 : 0.07));
    src.connect(nf).connect(ng).connect(bgmBus);
    src.start(time, Math.random());
    src.stop(time + 0.1);
  } catch { /* */ }
}

// 64-step, 4-bar phrase. Velocity 0 = rest.
const TAIKO = [
  0.9, 0, 0.22, 0, 0.55, 0, 0.18, 0.28, 0.8, 0, 0.2, 0, 0.5, 0, 0.16, 0,
  0.88, 0, 0.2, 0, 0.52, 0, 0.18, 0.24, 0.78, 0, 0.18, 0, 0.48, 0.16, 0.22, 0,
  0.9, 0, 0.22, 0, 0.55, 0, 0.16, 0.26, 0.82, 0, 0.2, 0, 0.5, 0, 0.18, 0,
  0.86, 0, 0.18, 0, 0.5, 0, 0.2, 0, 0.7, 0.22, 0.28, 0.18, 0.42, 0, 0.34, 0.2,
];
const WOOD = [
  0, 0, 0.35, 0, 0, 0.2, 0, 0, 0, 0, 0.32, 0, 0, 0.18, 0, 0.12,
  0, 0, 0.34, 0, 0, 0.18, 0, 0, 0, 0, 0.3, 0, 0, 0.16, 0, 0.14,
  0, 0, 0.35, 0, 0, 0.2, 0, 0, 0, 0, 0.32, 0, 0, 0.18, 0, 0.12,
  0, 0, 0.3, 0, 0, 0.16, 0, 0.22, 0, 0.18, 0, 0.26, 0, 0.2, 0.16, 0.24,
];
const PLUCK: Array<number | 0> = [
  D4, 0, 0, 0, 0, 0, A3, 0, 0, 0, C4, 0, 0, D4, 0, 0,
  0, 0, F3, 0, 0, 0, 0, A3, 0, 0, 0, 0, G3, 0, 0, 0,
  D4, 0, 0, 0, C4, 0, 0, 0, A3, 0, 0, F4, 0, 0, 0, 0,
  0, A3, 0, 0, G3, 0, 0, F3, 0, 0, D3, 0, A3, 0, C4, 0,
];

function scheduleStep(step: number, time: number) {
  const i = step % 64;
  const tv = TAIKO[i];
  if (tv > 0) bgmDrum(time, 0.11 * tv, tv > 0.6 ? 78 : 92, false);
  const wv = WOOD[i];
  if (wv > 0) bgmDrum(time, 0.045 * wv, 420, true);
  const note = PLUCK[i];
  if (note) {
    const pan = (Math.floor(step / 2) % 2 === 0) ? -0.35 : 0.35;
    bgmTone(time, note, 0.28, 0.055, pan, 0.35);
  }
}

function schedulerTick() {
  const c = ctx;
  if (!c || c.state !== 'running' || !bgmWanted || bgmStopping || !bgmEnabled) return;
  while (nextStepTime < c.currentTime + LOOKAHEAD) {
    scheduleStep(stepIndex, nextStepTime);
    nextStepTime += STEP;
    stepIndex = (stepIndex + 1) % 64;
  }
}

function startScheduler() {
  const c = ac();
  if (!c || !unlocked || !bgmEnabled || !bgmWanted) return;
  if (c.state !== 'running') return;
  bgmStopping = false;
  if (stopTimer !== null) { window.clearTimeout(stopTimer); stopTimer = null; }
  ensureDelay(c);
  startPad(c);
  if (bgmGain) {
    const t = c.currentTime;
    bgmGain.gain.cancelScheduledValues(t);
    bgmGain.gain.setTargetAtTime(bgmAmp(), t, 0.12); // ~350 ms fade-in
  }
  if (schedTimer === null) {
    nextStepTime = c.currentTime + 0.06;
    schedTimer = window.setInterval(schedulerTick, 25);
  }
}

function haltScheduler() {
  if (schedTimer !== null) { window.clearInterval(schedTimer); schedTimer = null; }
  if (ctx && padNodes) padNodes.stop(ctx.currentTime);
}

export function startBgm() {
  bgmWanted = true;
  bgmStopping = false;
  if (!bgmEnabled) return;
  startScheduler();
}

export function stopBgm() {
  bgmWanted = false;
  if (!ctx || !bgmGain) { haltScheduler(); return; }
  bgmStopping = true;
  const t = ctx.currentTime;
  try {
    bgmGain.gain.cancelScheduledValues(t);
    bgmGain.gain.setTargetAtTime(0, t, 0.09); // ~300 ms fade-out
  } catch { /* */ }
  if (stopTimer !== null) window.clearTimeout(stopTimer);
  stopTimer = window.setTimeout(() => {
    stopTimer = null;
    if (!bgmWanted) haltScheduler();
    bgmStopping = false;
  }, 340);
}

export function setBgmEnabled(on: boolean) {
  bgmEnabled = on;
  wr(BGM_KEY, on ? 'on' : 'off');
  if (!on) {
    if (bgmGain && ctx) ramp(bgmGain.gain, 0, 0.04);
    haltScheduler();
  } else if (bgmWanted) startScheduler();
}

export function setBgmVolume(v: number) {
  bgmVol = Math.min(100, Math.max(0, v));
  wr(BGM_VOL_KEY, String(bgmVol));
  if (bgmGain && bgmEnabled && bgmWanted && !bgmStopping) ramp(bgmGain.gain, bgmAmp(), 0.02);
}

export const setSfx = (v: boolean) => {
  sfxEnabled = v;
  saveSfx(v);
  if (v) { unlocked = unlocked || false; ac(); }
  applySfxGain();
};

export const setSfxVolume = (v: number) => {
  sfxVol = Math.min(1, Math.max(0, v));
  wr(SFX_VOL_KEY, String(sfxVol));
  applySfxGain();
};

export function resetAudioSettings() {
  setSfx(true);
  setSfxVolume(1);
  setBgmEnabled(true);
  setBgmVolume(45);
}

// Delegated UI feedback. Buttons only, so card drags and sliders stay quiet.
// Switch-like controls get the toggle cue; close/back get the back cue; primary confirms get the confirm chime.
if (typeof window !== 'undefined') {
  window.addEventListener('click', (e) => {
    const t = e.target;
    if (!(t instanceof Element)) return;
    if (t.closest('input, textarea, select')) return;
    const el = t.closest('button, [role="button"], [role="switch"]');
    if (!el || (el as HTMLButtonElement).disabled) return;
    const role = el.getAttribute('role');
    if (role === 'switch' || el.classList.contains('set-switch') || el.classList.contains('pause-tile')) {
      const checked = el.getAttribute('aria-checked') ?? el.getAttribute('aria-pressed');
      // click fires after React toggles in most cases; read the resulting state.
      playUiToggle(checked !== 'true');
      return;
    }
    const label = ((el.getAttribute('aria-label') || '') + ' ' + (el.textContent || '')).toLowerCase();
    if (el.classList.contains('sheet-x') || /\b(close|back)\b/.test(label)) { playUiBack(); return; }
    if (/\b(confirm|start match|resume)\b/.test(label)) { playUiConfirm(); return; }
    playTap();
  }, true);
}
