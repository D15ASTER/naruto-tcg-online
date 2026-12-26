// Sample-backed Web Audio engine for Naruto TCG Online.
// 4-bus mix architecture (UI / SFX -> Limiter, Music -> Duck -> MusicGain -> Master),
// squared perceptual volume curves, iOS Safari unlock & lifecycle handling,
// real CC0 Kenney foley/impact samples (bell-free, natural card/wood cues),
// Collin's Main Menu BGM and Battle BGM with guarded crossfades.

const SFX_KEY = 'naruto-tcg:sfx:v1';
const VOL_KEY = 'naruto-tcg:sfx-vol:v1';
const BGM_KEY = 'naruto-tcg:bgm:v1';
const BGM_VOL_KEY = 'naruto-tcg:bgm-vol:v1';

const rd = (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } };
const wr = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const dbToGain = (db: number) => Math.pow(10, db / 20);
// Squared perceptual slider curve (gamedev-skills/audio-design): 50% feels half as loud, 0% mutes cleanly.
const sliderGain = (v01: number) => (v01 <= 0.001 ? 0 : v01 * v01);

export const loadSfx = (): boolean => rd(SFX_KEY) !== 'off';
export const saveSfx = (on: boolean) => wr(SFX_KEY, on ? 'on' : 'off');

let sfxEnabled = loadSfx();
let sfxVol = (() => { const n = Number(rd(VOL_KEY)); return Number.isFinite(n) && rd(VOL_KEY) !== null ? clamp(n, 0, 1) : 0.85; })();
let bgmEnabled = rd(BGM_KEY) !== 'off';
let bgmVol = (() => { const n = Number(rd(BGM_VOL_KEY)); return Number.isFinite(n) && rd(BGM_VOL_KEY) !== null ? clamp(n, 0, 100) : 45; })();

export const sfxVolume = () => sfxVol;
export const sfxOn = () => sfxEnabled;
export const isBgmEnabled = () => bgmEnabled;
export const getBgmVolume = () => bgmVol;

// ---------- Asset manifest (resolved relative to baseURI so / and /pr-preview/pr-N/ both work) ----------
const POOLS = {
  uiTap: ['sfx/ui-tap-1.mp3', 'sfx/ui-tap-2.mp3'],
  uiConfirm: ['sfx/ui-confirm.mp3'],
  uiBack: ['sfx/ui-back.mp3'],
  uiToggleOn: ['sfx/ui-toggle-on.mp3'],
  uiToggleOff: ['sfx/ui-toggle-off.mp3'],
  cardDraw: ['sfx/card-draw-1.mp3', 'sfx/card-draw-2.mp3', 'sfx/card-draw-3.mp3'],
  cardPlace: ['sfx/card-place-1.mp3', 'sfx/card-place-2.mp3', 'sfx/card-place-3.mp3'],
  cardShove: ['sfx/card-shove-1.mp3', 'sfx/card-shove-2.mp3'],
  cardSelect: ['sfx/card-select.mp3'],
  cardShuffle: ['sfx/card-shuffle.mp3'],
  // Regular attacks / light hits: Collin's hit candidates 1–4 and 9–13.
  attack: ['sfx/hit-candidate-01.mp3', 'sfx/hit-candidate-02.mp3', 'sfx/hit-candidate-03.mp3', 'sfx/hit-candidate-04.mp3', 'sfx/hit-candidate-09.mp3', 'sfx/hit-candidate-10.mp3', 'sfx/hit-candidate-11.mp3', 'sfx/hit-candidate-12.mp3', 'sfx/hit-candidate-13.mp3'],
  hitLight: ['sfx/hit-candidate-01.mp3', 'sfx/hit-candidate-02.mp3', 'sfx/hit-candidate-03.mp3', 'sfx/hit-candidate-04.mp3', 'sfx/hit-candidate-09.mp3', 'sfx/hit-candidate-10.mp3', 'sfx/hit-candidate-11.mp3', 'sfx/hit-candidate-12.mp3', 'sfx/hit-candidate-13.mp3'],
  // Heavy hits: Collin's hit candidates 5–8.
  hitHeavy: ['sfx/hit-candidate-05.mp3', 'sfx/hit-candidate-06.mp3', 'sfx/hit-candidate-07.mp3', 'sfx/hit-candidate-08.mp3'],
  cardFan: ['sfx/card-select.mp3', 'sfx/card-fan-2.mp3'],
  summonThud: ['sfx/summon-thud-1.mp3', 'sfx/summon-thud-2.mp3'],
  woodTap: ['sfx/wood-tap-1.mp3', 'sfx/wood-tap-2.mp3'],
  woodDrum: ['sfx/wood-drum-1.mp3', 'sfx/wood-drum-2.mp3'],
  koImpact: ['sfx/ko-impact.mp3'],
  koTear: ['sfx/ko-tear.mp3'],
} as const;

// Collin's uploaded Sasuke leader-ability clip (played alone, no generic card/wood/wind layer on top).
const SASUKE_LEADER_SFX = 'sfx/sasuke-leader-effect.mp3';
// Collin's uploaded Sasuke attack-connect clip (plays on the damage/hit moment instead of the generic hit).
const SASUKE_ATTACK_HIT_SFX = 'sfx/sasuke-attack-hit.mp3';
// Collin's uploaded forfeit clip.
const FORFEIT_SFX = 'sfx/forfeit.mp3';
// Collin's uploaded Itachi ability clip (played alone, no generic ability/leader layer on top).
const ITACHI_ABILITY_SFX = 'sfx/itachi-ability.mp3';
// Collin's uploaded duel-start clip (plays once when Rock-Paper-Scissors ends and the duel begins).
const DUEL_START_SFX = 'sfx/duel-start.mp3';
// Collin's uploaded Defeat Burn clip (plays when the end-of-match Defeat Burn starts).
const DEFEAT_BURN_SFX = 'sfx/defeat-burn.mp3';
// Collin's uploaded online-opponent connect clip.
const PVP_CONNECT_SFX = 'sfx/pvp-connect.mp3';
// Collin's uploaded Shisui effect clip (played alone, no generic support/ability layer on top).
const SHISUI_EFFECT_SFX = 'sfx/shisui-effect.mp3';
// Collin's uploaded Sasuke final-blow clip (lethal leader hit by Sasuke Leader only; replaces sasuke-attack-hit on that hit).
const SASUKE_FINAL_BLOW_SFX = 'sfx/sasuke-final-blow.mp3';
// Collin's uploaded Naruto Leader final-blow clip (first 7s; lethal leader hit by Naruto Leader only).
const NARUTO_FINAL_BLOW_SFX = 'sfx/naruto-final-blow.mp3';
// Collin's uploaded Naruto Leader effect clip (plays on Naruto Leader effect activation).
const NARUTO_LEADER_SFX = 'sfx/naruto-leader-effect.mp3';
// Collin's uploaded regular-attack clip for Naruto Leader only (characters, EX, and Minato use the shuffle pool).
const NARUTO_MINATO_ATTACK_SFX = 'sfx/naruto-minato-attack.mp3';
// Collin's uploaded Restore Chakra clip (replaces the old breath/wood cue).
const RESTORE_CHAKRA_SFX = 'sfx/restore-chakra.mp3';
// Collin's uploaded character-defeated clip (replaces the Kenney KO impact/tear/wood composite).
const CHARACTER_DEFEATED_SFX = 'sfx/character-defeated.mp3';
// Collin's uploaded default card-effect clip (any effect activation without a unique character SFX).
const CARD_EFFECT_SFX = 'sfx/card-effect.mp3';
// Collin's uploaded Deck Builder Save Deck / Delete Deck clips.
const DECK_SAVE_SFX = 'sfx/deck-save.mp3';
const DECK_DELETE_SFX = 'sfx/deck-delete.mp3';
// Shisui Uchiha: N-016 (Support "Koto Amatsukami").
const SHISUI_CARD_IDS = new Set(['N-016']);
// Itachi Uchiha: N-013 (On Summon freeze) and SAMPLE-6 / N-reveal-06.
const ITACHI_CARD_IDS = new Set(['N-013', 'SAMPLE-6', 'N-reveal-06']);

export type BgmTrack = 'menu' | 'duel' | 'victory' | 'defeat' | 'none';
// Collin's 3 uploaded menu songs; menu BGM shuffles through them (see menu shuffle bag below).
const MENU_BGM_FILES: readonly string[] = ['bgm-menu-1.mp3', 'bgm-menu-2.mp3', 'bgm-menu-3.mp3'];
const BGM_FILES: Record<Exclude<BgmTrack, 'none' | 'menu'>, string> = {
  duel: 'bgm-duel.mp3',
  victory: 'bgm-victory.mp3',
  defeat: 'bgm-defeat.mp3',
};

const CORE_PRELOAD: readonly string[] = [
  ...POOLS.uiTap, ...POOLS.uiConfirm, ...POOLS.uiBack,
  ...POOLS.uiToggleOn, ...POOLS.uiToggleOff,
  ...POOLS.cardDraw, ...POOLS.cardPlace, ...POOLS.cardShove,
  ...POOLS.cardSelect, ...POOLS.cardShuffle,
  ...POOLS.attack, ...POOLS.hitLight, ...POOLS.hitHeavy,
  ...POOLS.cardFan,
  ...POOLS.summonThud, ...POOLS.woodTap, ...POOLS.woodDrum,
  ...POOLS.koImpact, ...POOLS.koTear,
  SASUKE_LEADER_SFX,
  SASUKE_ATTACK_HIT_SFX,
  FORFEIT_SFX,
  ITACHI_ABILITY_SFX,
  DUEL_START_SFX,
  DEFEAT_BURN_SFX,
  PVP_CONNECT_SFX,
  SHISUI_EFFECT_SFX,
  CARD_EFFECT_SFX,
  SASUKE_FINAL_BLOW_SFX,
  NARUTO_FINAL_BLOW_SFX,
  NARUTO_LEADER_SFX,
  NARUTO_MINATO_ATTACK_SFX,
  RESTORE_CHAKRA_SFX,
  CHARACTER_DEFEATED_SFX,
  DECK_SAVE_SFX,
  DECK_DELETE_SFX,
];

// Bump when replacing an existing audio file so browsers skip the cached copy (Pages serves max-age=600).
const AUDIO_ASSET_VERSION = '2';

function resolveAudioUrl(relPath: string): string {
  try {
    const base = (typeof document !== 'undefined' && document.baseURI) || window.location.href;
    return new URL('./audio/' + relPath, base).href + '?v=' + AUDIO_ASSET_VERSION;
  } catch {
    return './audio/' + relPath + '?v=' + AUDIO_ASSET_VERSION;
  }
}

// ---------- Web Audio 4-Bus Graph ----------
type WebkitWindow = Window & { webkitAudioContext?: typeof AudioContext };
type AudioSessionNav = Navigator & { audioSession?: { type: string } };

let ctx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let limiter: DynamicsCompressorNode | null = null;
let uiBus: GainNode | null = null;
let sfxBus: GainNode | null = null;
let musicBus: GainNode | null = null;
let musicDuckGain: GainNode | null = null;
let musicGain: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;

let unlocked = false;
let preloaded = false;

const buffers = new Map<string, AudioBuffer>();
const inflight = new Map<string, Promise<AudioBuffer | null>>();
const lastPick = new Map<string, number>();
const lastCueAt = new Map<string, number>();

const RAMP = 0.025;
const BGM_MAX_GAIN = 0.06; // BGM output ceiling: old 50% slider (0.24 * 0.5^2) is the new 100%.
const SFX_MAX_GAIN = 0.16; // SFX/UI output ceiling: old 40% slider (0.4^2) is the new 100%.

function ramp(param: AudioParam, value: number, tc = RAMP) {
  if (!ctx) return;
  const now = ctx.currentTime;
  param.cancelScheduledValues(now);
  param.setTargetAtTime(Math.max(0, value), now, tc);
}

function makeAirNoise(c: AudioContext): AudioBuffer {
  const len = Math.floor(c.sampleRate * 0.6);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const ch = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    b0 = 0.997 * b0 + w * 0.029;
    b1 = 0.985 * b1 + w * 0.032;
    b2 = 0.950 * b2 + w * 0.048;
    ch[i] = (b0 + b1 + b2 + w * 0.12) * 0.45;
  }
  return buf;
}

function ensureGraph(c: AudioContext) {
  if (masterGain) return;
  masterGain = c.createGain();
  masterGain.gain.value = 1;
  masterGain.connect(c.destination);

  // Brickwall safety limiter on UI + SFX so layered combat impacts never clip mobile speakers.
  limiter = c.createDynamicsCompressor();
  limiter.threshold.value = -6;
  limiter.knee.value = 4;
  limiter.ratio.value = 10;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.06;
  limiter.connect(masterGain);

  const sfxG = sfxEnabled ? sliderGain(sfxVol) : 0;
  uiBus = c.createGain();
  uiBus.gain.value = sfxG * 0.78 * SFX_MAX_GAIN;
  uiBus.connect(limiter);

  sfxBus = c.createGain();
  sfxBus.gain.value = sfxG * SFX_MAX_GAIN;
  sfxBus.connect(limiter);

  // Music bus: musicBus (fade in/out) -> musicDuckGain (-6 dB ducking) -> musicGain (user slider) -> masterGain.
  musicGain = c.createGain();
  musicGain.gain.value = bgmEnabled ? sliderGain(bgmVol / 100) * BGM_MAX_GAIN : 0;
  musicGain.connect(masterGain);

  musicDuckGain = c.createGain();
  musicDuckGain.gain.value = 1;
  musicDuckGain.connect(musicGain);

  musicBus = c.createGain();
  musicBus.gain.value = 1; // Per-track voice gains handle fades/crossfades.
  musicBus.connect(musicDuckGain);

  noiseBuf = makeAirNoise(c);
}

function ac(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as WebkitWindow).webkitAudioContext;
    if (!Ctor) return null;
    try {
      ctx = new Ctor();
    } catch {
      return null;
    }
    ensureGraph(ctx);
    ctx.onstatechange = () => {
      if (ctx && ctx.state === 'running' && bgmTrack !== 'none' && !voiceFor(bgmTrack)) {
        void syncBgm();
      }
    };
  }
  return ctx;
}

function setIosAudioSession() {
  try {
    const nav = navigator as AudioSessionNav;
    if (nav.audioSession && nav.audioSession.type !== 'playback') {
      nav.audioSession.type = 'playback';
    }
  } catch { /* unsupported */ }
}

function unlockNow() {
  setIosAudioSession();
  const c = ac();
  if (!c) return;
  if (!unlocked) {
    unlocked = true;
    try {
      const silent = c.createBuffer(1, 1, c.sampleRate);
      const src = c.createBufferSource();
      src.buffer = silent;
      src.connect(c.destination);
      src.start(0);
    } catch { /* ignore */ }
  }
  if (c.state === 'suspended' || (c.state as string) === 'interrupted') {
    c.resume().catch(() => {});
  }
  if (!preloaded) {
    preloaded = true;
    preloadCoreSamples();
  }
  if (bgmTrack !== 'none' && bgmEnabled && !voiceFor(bgmTrack)) {
    void syncBgm();
  }
  resumePausedMenuSongs();
}

if (typeof window !== 'undefined') {
  const gestureEvents = ['touchstart', 'touchend', 'pointerdown', 'click', 'keydown'] as const;
  for (const ev of gestureEvents) {
    window.addEventListener(ev, unlockNow, { passive: true, capture: true });
  }
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) {
      for (const v of bgmVoices) if (v.el && !v.stopping) v.el.pause();
      if (ctx.state === 'running') ctx.suspend().catch(() => {});
    } else if (unlocked) {
      ctx.resume().catch(() => {});
      resumePausedMenuSongs();
    }
  });
  window.addEventListener('pagehide', () => {
    for (const v of bgmVoices) if (v.el && !v.stopping) v.el.pause();
    if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {});
  });
  window.addEventListener('pageshow', () => {
    if (ctx && unlocked && !document.hidden && ctx.state !== 'running') {
      ctx.resume().catch(() => {});
    }
  });
}

// ---------- Sample Loading & Caching ----------
function loadBuffer(relPath: string): Promise<AudioBuffer | null> {
  const cached = buffers.get(relPath);
  if (cached) return Promise.resolve(cached);
  const existing = inflight.get(relPath);
  if (existing) return existing;

  const c = ac();
  if (!c) return Promise.resolve(null);

  const url = resolveAudioUrl(relPath);
  const promise = fetch(url)
    .then((res) => (res.ok ? res.arrayBuffer() : null))
    .then((ab) => (ab && ctx ? ctx.decodeAudioData(ab) : null))
    .then((decoded) => {
      if (decoded) buffers.set(relPath, decoded);
      inflight.delete(relPath);
      return decoded;
    })
    .catch(() => {
      inflight.delete(relPath);
      return null;
    });

  inflight.set(relPath, promise);
  return promise;
}

function preloadCoreSamples() {
  for (const path of CORE_PRELOAD) {
    void loadBuffer(path);
  }
}

// ---------- Sample Playback Helpers ----------
// Audio Studio only. Default false: live duel cooldown behavior is unchanged unless the studio turns it on.
let studioBypassCooldown = false;

function allowCue(key: string, cooldownMs: number): boolean {
  if (studioBypassCooldown) return true;
  const now = performance.now();
  const prev = lastCueAt.get(key) ?? 0;
  if (now - prev < cooldownMs) return false;
  lastCueAt.set(key, now);
  return true;
}

function pickTake(poolKey: string, list: readonly string[]): string {
  if (list.length === 1) return list[0];
  const prev = lastPick.get(poolKey) ?? -1;
  let idx = Math.floor(Math.random() * list.length);
  if (idx === prev) idx = (idx + 1 + Math.floor(Math.random() * (list.length - 1))) % list.length;
  lastPick.set(poolKey, idx);
  return list[idx];
}

// Fisher-Yates shuffle bags for the live hit-candidate pools. Each clip plays once before reshuffle,
// and a reshuffle never starts with the clip that just played.
const shuffleBags = new Map<string, { order: string[]; i: number; last: string | null }>();

function nextShuffleBag(bagKey: string, list: readonly string[]): string {
  if (list.length === 1) return list[0];
  let bag = shuffleBags.get(bagKey);
  if (!bag || bag.i >= bag.order.length) {
    const order = [...list];
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const last = bag?.last ?? null;
    if (last && order[0] === last) {
      const swap = 1 + Math.floor(Math.random() * (order.length - 1));
      [order[0], order[swap]] = [order[swap], order[0]];
    }
    bag = { order, i: 0, last };
    shuffleBags.set(bagKey, bag);
  }
  const path = bag.order[bag.i++];
  bag.last = path;
  return path;
}

interface PlayOpts {
  bus?: 'ui' | 'sfx';
  gain?: number;
  rate?: number;
  pitchVar?: number; // e.g. 0.03 => ±3%
  gainVarDb?: number; // e.g. 0.8 => ±0.8 dB
  delaySec?: number;
  maxDurSec?: number;
  leaderAttack?: boolean;
}

// One-shot SFX sources (sample voices + procedural accent layers), so the Audio Studio can stop long clips on demand.
// Tracking never changes playback; entries are removed in onended.
const activeOneShots = new Set<AudioBufferSourceNode>();
// Bumped by stopAllStudioAudio() so a sample still decoding when Stop is pressed doesn't start afterwards.
let oneShotStopGen = 0;

function trackOneShot(src: AudioBufferSourceNode) {
  activeOneShots.add(src);
  src.onended = () => {
    activeOneShots.delete(src);
    try { src.disconnect(); } catch { /* ignore */ }
  };
}

function triggerBuffer(buf: AudioBuffer, opts: PlayOpts = {}) {
  const c = ac();
  if (!c || !sfxBus || !uiBus) return;
  if (c.state === 'suspended' || (c.state as string) === 'interrupted') {
    c.resume().catch(() => {});
  }
  const dest = opts.bus === 'ui' ? uiBus : sfxBus;
  const now = c.currentTime + (opts.delaySec ?? 0);

  const src = c.createBufferSource();
  src.buffer = buf;

  const baseRate = opts.rate ?? 1;
  const pVar = opts.pitchVar ?? 0.03;
  const jitterRate = pVar > 0 ? 1 + (Math.random() * 2 - 1) * pVar : 1;
  src.playbackRate.setValueAtTime(clamp(baseRate * jitterRate, 0.5, 2.0), now);

  const gVarDb = opts.gainVarDb ?? 0.8;
  const jitterGain = gVarDb > 0 ? dbToGain((Math.random() * 2 - 1) * gVarDb) : 1;
  const peakGain = (opts.gain ?? 1) * jitterGain;

  const g = c.createGain();
  g.gain.setValueAtTime(peakGain, now);
  if (opts.maxDurSec && opts.maxDurSec < buf.duration) {
    const fadeStart = now + Math.max(0.02, opts.maxDurSec - 0.08);
    g.gain.setValueAtTime(peakGain, fadeStart);
    g.gain.linearRampToValueAtTime(0.0001, now + opts.maxDurSec);
  }

  src.connect(g);
  g.connect(dest);
  trackOneShot(src);
  if (opts.leaderAttack) leaderAttackVoice = { src, g };
  src.start(now);
  if (opts.maxDurSec && opts.maxDurSec < buf.duration) {
    src.stop(now + opts.maxDurSec + 0.015);
  }
}

function playPool(poolKey: keyof typeof POOLS, opts: PlayOpts = {}) {
  if (!sfxEnabled || sfxVol <= 0.001) return;
  const c = ac();
  if (!c) return;
  const path = poolKey === 'hitHeavy'
    ? nextShuffleBag('hitHeavy', POOLS.hitHeavy)
    : poolKey === 'attack' || poolKey === 'hitLight'
      ? nextShuffleBag('regularHit', POOLS[poolKey])
      : pickTake(poolKey, POOLS[poolKey]);
  const stopGen = oneShotStopGen;
  const cached = buffers.get(path);
  if (cached) {
    triggerBuffer(cached, opts);
    return;
  }
  const requestedAt = performance.now();
  void loadBuffer(path).then((buf) => {
    // Only play late-decoded sample if it arrived quickly so rapid gameplay never plays stale cues.
    if (buf && sfxEnabled && stopGen === oneShotStopGen && performance.now() - requestedAt < 260) {
      triggerBuffer(buf, opts);
    }
  });
}

// ---------- Subtle Organic Accent Layers (used ONLY to add anime weight under real recorded impacts) ----------
function subPunch(startHz = 92, endHz = 42, durSec = 0.12, gain = 0.24, delaySec = 0) {
  const c = ac();
  if (!c || !sfxBus) return;
  const now = c.currentTime + delaySec;
  const osc = c.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(startHz, now);
  osc.frequency.exponentialRampToValueAtTime(endHz, now + durSec);

  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(gain, now + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, now + durSec);

  osc.connect(g);
  g.connect(sfxBus);
  osc.start(now);
  osc.stop(now + durSec + 0.01);
}

function airWhoosh(fromHz: number, toHz: number, durSec: number, gain: number, q = 1.4, delaySec = 0) {
  const c = ac();
  if (!c || !sfxBus || !noiseBuf) return;
  const now = c.currentTime + delaySec;
  const src = c.createBufferSource();
  src.buffer = noiseBuf;

  const bp = c.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = q;
  bp.frequency.setValueAtTime(fromHz, now);
  bp.frequency.exponentialRampToValueAtTime(toHz, now + durSec);

  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(gain, now + durSec * 0.28);
  g.gain.exponentialRampToValueAtTime(0.0001, now + durSec);

  src.connect(bp);
  bp.connect(g);
  g.connect(sfxBus);
  trackOneShot(src);
  src.start(now);
  src.stop(now + durSec + 0.02);
}

// Soft symmetric swell (fade in, fade out) for breathy cloth/wind movement.
function airSwell(fromHz: number, toHz: number, durSec: number, gain: number, delaySec = 0) {
  const c = ac();
  if (!c || !sfxBus || !noiseBuf) return;
  const now = c.currentTime + delaySec;
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  const bp = c.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 0.8;
  bp.frequency.setValueAtTime(fromHz, now);
  bp.frequency.exponentialRampToValueAtTime(toHz, now + durSec);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(gain, now + durSec * 0.45);
  g.gain.linearRampToValueAtTime(0.0001, now + durSec);
  src.connect(bp);
  bp.connect(g);
  g.connect(sfxBus);
  trackOneShot(src);
  src.start(now);
  src.stop(now + durSec + 0.02);
}

// Wind sweep that rises then falls (e.g. 500 -> 1600 -> 400 Hz), smooth envelope.
function airSweep(fromHz: number, peakHz: number, toHz: number, durSec: number, gain: number, delaySec = 0) {
  const c = ac();
  if (!c || !sfxBus || !noiseBuf) return;
  const now = c.currentTime + delaySec;
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  const bp = c.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 0.9;
  bp.frequency.setValueAtTime(fromHz, now);
  bp.frequency.exponentialRampToValueAtTime(peakHz, now + durSec * 0.42);
  bp.frequency.exponentialRampToValueAtTime(toHz, now + durSec);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(gain, now + durSec * 0.35);
  g.gain.linearRampToValueAtTime(0.0001, now + durSec);
  src.connect(bp);
  bp.connect(g);
  g.connect(sfxBus);
  trackOneShot(src);
  src.start(now);
  src.stop(now + durSec + 0.02);
}

// Soft broadband air rush for EX summons, low-passed so it stays warm.
function airRush(durSec: number, gain: number, delaySec = 0) {
  const c = ac();
  if (!c || !sfxBus || !noiseBuf) return;
  const now = c.currentTime + delaySec;
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(1800, now);
  lp.frequency.exponentialRampToValueAtTime(500, now + durSec);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(gain, now + 0.05);
  g.gain.exponentialRampToValueAtTime(0.0001, now + durSec);
  src.connect(lp);
  lp.connect(g);
  g.connect(sfxBus);
  trackOneShot(src);
  src.start(now);
  src.stop(now + durSec + 0.02);
}

// ---------- Public SFX Cues ----------

// UI Foley (100% pure Kenney Interface recorded clicks)
export function playTap() {
  if (!allowCue('uiTap', 28)) return;
  playPool('uiTap', { bus: 'ui', gain: 0.19, pitchVar: 0.03, gainVarDb: 0.6 });
}
export const playUiTap = playTap;

export function playUiConfirm() {
  if (!allowCue('uiConfirm', 35)) return;
  playPool('uiConfirm', { bus: 'ui', gain: 0.14, pitchVar: 0.02, gainVarDb: 0.5 });
}

export function playDeckSave() {
  if (!allowCue('deck-save', 120)) return;
  playSample(DECK_SAVE_SFX, { bus: 'ui', gain: 0.11, pitchVar: 0, gainVarDb: 0 });
}

export function playDeckDelete() {
  if (!allowCue('deck-delete', 120)) return;
  playSample(DECK_DELETE_SFX, { bus: 'ui', gain: 0.11, pitchVar: 0, gainVarDb: 0 });
}

export function playUiBack() {
  if (!allowCue('uiBack', 35)) return;
  playPool('uiBack', { bus: 'ui', gain: 0.2, pitchVar: 0.02, gainVarDb: 0.5 });
}

export function playUiToggle(on: boolean) {
  if (!allowCue('uiToggle', 30)) return;
  playPool(on ? 'uiToggleOn' : 'uiToggleOff', { bus: 'ui', gain: on ? 0.14 : 0.13, pitchVar: 0.02, gainVarDb: 0.4 });
}

// Card Foley (100% pure Kenney Casino recorded playing cards)
export function playCardDraw() {
  if (!allowCue('cardDraw', 40)) return;
  playPool('cardDraw', { bus: 'sfx', gain: 0.95, pitchVar: 0.035, gainVarDb: 0.8 });
}

export function playCardSelect() {
  if (!allowCue('cardSelect', 32)) return;
  playPool('cardSelect', { bus: 'sfx', gain: 0.72, rate: 1.06, pitchVar: 0.03, gainVarDb: 0.6, maxDurSec: 0.24 });
}

export function playCardPlay() {
  if (!allowCue('cardPlay', 35)) return;
  playPool('cardPlace', { bus: 'sfx', gain: 1.0, pitchVar: 0.035, gainVarDb: 0.8 });
}
export const playSnap = playCardPlay;

export function playSetSupport() {
  if (!allowCue('setSupport', 40)) return;
  playPool('cardShove', { bus: 'sfx', gain: 0.95, pitchVar: 0.03, gainVarDb: 0.7 });
}

export function playShuffle() {
  if (!allowCue('shuffle', 180)) return;
  playPool('cardShuffle', { bus: 'sfx', gain: 0.9, pitchVar: 0.02, gainVarDb: 0.5 });
}

// Turn & Combat Cues (natural cardstock + wood only; no bells, chimes, or metallic rings)
export function playTurn(isPlayer = true) {
  if (!allowCue('turn', 120)) return;
  if (isPlayer) {
    // Crisp double cardstock flick + bright wooden tap.
    playPool('cardShove', { bus: 'sfx', gain: 0.78, rate: 1.08, pitchVar: 0.025, gainVarDb: 0.5, maxDurSec: 0.32 });
    playPool('cardPlace', { bus: 'sfx', gain: 0.5, rate: 1.12, pitchVar: 0.02, delaySec: 0.07, maxDurSec: 0.26 });
    playPool('woodTap', { bus: 'sfx', gain: 0.42, rate: 1.1, pitchVar: 0.02, delaySec: 0.075 });
  } else {
    // Softer, lower card placement + muted wood tap for the opponent.
    playPool('cardPlace', { bus: 'sfx', gain: 0.62, rate: 0.92, pitchVar: 0.02, maxDurSec: 0.34 });
    playPool('woodTap', { bus: 'sfx', gain: 0.32, rate: 0.88, pitchVar: 0.02, delaySec: 0.06 });
  }
}

export function playAttack(attackerIdOrName?: string) {
  // Naruto / Sasuke Leaders have their own attack sounds (played on the hit); skip the regular attack pool for them. Gaara Leader still uses it.
  if (isNarutoLeader(attackerIdOrName) || isSasukeLeader(attackerIdOrName)) return;
  if (!allowCue('attack', 45)) return;
  playPool('attack', { bus: 'sfx', gain: 0.96, pitchVar: 0.04, gainVarDb: 0.8 });
}

/** Naruto Leader only: N-001 plus its cosmetic alt/gold/custom ids (ST01-001*). Never Naruto character cards (N-003/N-004/SAMPLE-*). */
function isNarutoLeader(idOrName?: string): boolean {
  if (!idOrName) return false;
  return idOrName === 'N-001' || /^N-001-/i.test(idOrName) || /^ST01-001(?:-|$)/i.test(idOrName);
}

/** attackerIdOrName: the damage event's cardId (attacker's card) so Sasuke's hits use Collin's clip. */
/** Naruto / Sasuke Leader regular attack clip, started at attack declaration (wind-up). */
export function playLeaderAttackClip(attackerIdOrName?: string) {
  if (isNarutoLeader(attackerIdOrName)) playSample(NARUTO_MINATO_ATTACK_SFX, { bus: 'sfx', gain: 1, pitchVar: 0, gainVarDb: 0, leaderAttack: true });
  else if (isSasukeLeader(attackerIdOrName)) playSample(SASUKE_ATTACK_HIT_SFX, { bus: 'sfx', gain: 1, pitchVar: 0, gainVarDb: 0, leaderAttack: true });
}

export function playHit(heavy = false, attackerIdOrName?: string, finalBlow = false) {
  if (!allowCue('hit', 42)) return;
  if (finalBlow && isNarutoLeader(attackerIdOrName)) {
    // Lethal leader hit by Naruto Leader: final-blow clip INSTEAD of the generic hit, never both.
    playSample(NARUTO_FINAL_BLOW_SFX, { bus: 'sfx', gain: 1, pitchVar: 0, gainVarDb: 0 });
    duckBgm(-6, 2800, 600);
    return;
  }
  if (finalBlow && isSasukeLeader(attackerIdOrName)) {
    // Lethal leader hit by Sasuke Leader only: final-blow clip INSTEAD of sasuke-attack-hit, never both.
    playSample(SASUKE_FINAL_BLOW_SFX, { bus: 'sfx', gain: 1, pitchVar: 0, gainVarDb: 0 });
    duckBgm(-6, 2800, 600);
    return;
  }
  if (isNarutoLeader(attackerIdOrName)) {
    // Regular hits by Naruto Leader only: Collin's clip INSTEAD of the shuffle pools.
    playSample(NARUTO_MINATO_ATTACK_SFX, { bus: 'sfx', gain: 1, pitchVar: 0, gainVarDb: 0 });
    duckBgm(-3, 120, 320);
    return;
  }
  if (isSasukeLeader(attackerIdOrName)) {
    // Sasuke Leader only; Sasuke characters / EX fall through to the standard hit pools.
    playSample(SASUKE_ATTACK_HIT_SFX, { bus: 'sfx', gain: 1, pitchVar: 0, gainVarDb: 0 });
    duckBgm(-3, 120, 320);
    return;
  }
  if (heavy) {
    playPool('hitHeavy', { bus: 'sfx', gain: 1.0, pitchVar: 0.035, gainVarDb: 0.8 });
    subPunch(85, 38, 0.11, 0.2, 0);
    duckBgm(-3, 120, 320);
  } else {
    playPool('hitLight', { bus: 'sfx', gain: 0.92, pitchVar: 0.04, gainVarDb: 0.8 });
  }
}

export function playSummon(isEx = false) {
  if (!allowCue('summon', 60)) return;
  // Firm card slam + dry wood/taiko thud + very subtle low air breath.
  playPool('cardPlace', { bus: 'sfx', gain: isEx ? 0.95 : 0.85, rate: isEx ? 0.94 : 1.0, pitchVar: 0.025, gainVarDb: 0.5 });
  playPool('summonThud', { bus: 'sfx', gain: isEx ? 0.95 : 0.82, rate: isEx ? 0.9 : 1.0, pitchVar: 0.025, gainVarDb: 0.5, delaySec: 0.012 });
  airWhoosh(350, 180, isEx ? 0.26 : 0.2, isEx ? 0.07 : 0.05, 0.9, 0.01);
  if (isEx) {
    playPool('woodDrum', { bus: 'sfx', gain: 0.8, rate: 0.82, pitchVar: 0.015, delaySec: 0.05 });
    airRush(0.32, 0.08, 0.04);
    duckBgm(-5, 240, 550);
  }
}

export function playRestoreChakra() {
  if (!allowCue('chakra', 70)) return;
  // Collin's Restore Chakra clip alone on the SFX bus (old breath/wood cue removed, no synth layer).
  playSample(RESTORE_CHAKRA_SFX, { bus: 'sfx', gain: 1, pitchVar: 0, gainVarDb: 0 });
}

export function playCardDestroyed() {
  if (!allowCue('ko', 70)) return;
  // Collin's character-defeated clip alone on the SFX bus (old KO impact/tear/wood/sub composite removed).
  playSample(CHARACTER_DEFEATED_SFX, { bus: 'sfx', gain: 1, pitchVar: 0, gainVarDb: 0 });
  duckBgm(-5, 900, 500);
}

/** Sasuke Leader only: N-012 plus its cosmetic alt/gold/custom ids (ST02-001*). Never Sasuke character / EX cards. */
function isSasukeLeader(idOrName?: string): boolean {
  if (!idOrName) return false;
  return idOrName === 'N-012' || /^N-012-/i.test(idOrName) || /^ST02-001(?:-|$)/i.test(idOrName);
}

let leaderAttackVoice: { src: AudioBufferSourceNode; g: GainNode } | null = null;

/** Fade out a Leader attack clip that started at declaration when that attack turns out to be the lethal Final Blow. */
export function stopLeaderAttackClip() {
  const v = leaderAttackVoice;
  leaderAttackVoice = null;
  if (!v) return;
  const c = ac();
  if (!c) return;
  try {
    v.g.gain.cancelScheduledValues(c.currentTime);
    v.g.gain.setTargetAtTime(0.0001, c.currentTime, 0.03);
    v.src.stop(c.currentTime + 0.15);
  } catch { /* already ended */ }
}

function playSample(path: string, opts: PlayOpts = {}) {
  if (!sfxEnabled || sfxVol <= 0.001) return;
  const stopGen = oneShotStopGen;
  const cached = buffers.get(path);
  if (cached) {
    triggerBuffer(cached, opts);
    return;
  }
  const requestedAt = performance.now();
  void loadBuffer(path).then((buf) => {
    if (buf && sfxEnabled && stopGen === oneShotStopGen && performance.now() - requestedAt < 260) triggerBuffer(buf, opts);
  });
}

export function playLeaderEffect(leaderIdOrName?: string) {
  if (!allowCue('leader', 120)) return;
  if (isSasukeLeader(leaderIdOrName)) {
    // Collin's Sasuke clip only, at natural pitch/level, on the SFX bus.
    playSample(SASUKE_LEADER_SFX, { bus: 'sfx', gain: 1, pitchVar: 0, gainVarDb: 0 });
    duckBgm(-5, 280, 600);
    return;
  }
  if (isNarutoLeader(leaderIdOrName)) {
    // Collin's Naruto Leader clip only, at natural pitch/level, on the SFX bus.
    playSample(NARUTO_LEADER_SFX, { bus: 'sfx', gain: 1, pitchVar: 0, gainVarDb: 0 });
    duckBgm(-5, 280, 600);
    return;
  }
  // Other leaders use the default card-effect clip (old wood/wind fallback removed).
  playCardEffect();
}

export function playVictory() {
  if (!allowCue('victory', 300)) return;
  // Collin's victory track replaces the old wood-drum cadence; crossfade duel BGM -> victory BGM.
  // The screen effect in App.tsx owns the switch back to 'duel' (Rematch) or 'menu' (Home).
  setBgmTrack('victory');
}

export function playForfeit() {
  if (!allowCue('forfeit', 1200)) return;
  // Collin's forfeit clip at natural pitch/level, on the SFX bus.
  playSample(FORFEIT_SFX, { bus: 'sfx', gain: 1, pitchVar: 0, gainVarDb: 0 });
  duckBgm(-5, 700, 500);
}

export function isItachiCard(idOrName?: string): boolean {
  if (!idOrName) return false;
  return ITACHI_CARD_IDS.has(idOrName) || /itachi/i.test(idOrName);
}

export function playItachiAbility() {
  if (!allowCue('itachi-ability', 180)) return;
  // Collin's Itachi clip only, at natural pitch/level, on the SFX bus.
  playSample(ITACHI_ABILITY_SFX, { bus: 'sfx', gain: 1, pitchVar: 0, gainVarDb: 0 });
  duckBgm(-5, 500, 500);
}

export function playDefeat() {
  if (!allowCue('defeat', 300)) return;
  // Collin's defeat track replaces the old 2-hit wood cadence; crossfade duel BGM -> defeat BGM.
  // The screen effect in App.tsx owns the switch back to 'duel' (Rematch) or 'menu' (Home).
  setBgmTrack('defeat');
}

export function playDuelStart() {
  // Once per match start: RPS ties/re-renders and duplicate event batches can't retrigger it.
  if (!allowCue('duel-start', 4000)) return;
  playSample(DUEL_START_SFX, { bus: 'sfx', gain: 1, pitchVar: 0, gainVarDb: 0 });
  // Hold the duck for the clip (~6.2 s) so it punches cleanly as the duel BGM sits underneath.
  duckBgm(-5, 6000, 600);
}

// ---------- Defeat Burn voice (stoppable on Rematch / Home) ----------
let defeatBurnSrc: AudioBufferSourceNode | null = null;
let defeatBurnGain: GainNode | null = null;
let defeatBurnGen = 0;
let defeatBurnActive = false;

function startDefeatBurnVoice(buf: AudioBuffer) {
  const c = ac();
  if (!c || !sfxBus) return;
  if (c.state === 'suspended' || (c.state as string) === 'interrupted') c.resume().catch(() => {});
  stopDefeatBurnVoice(0);
  const src = c.createBufferSource();
  src.buffer = buf;
  const g = c.createGain();
  g.gain.setValueAtTime(1, c.currentTime);
  src.connect(g);
  g.connect(sfxBus);
  src.onended = () => {
    if (defeatBurnSrc === src) { defeatBurnSrc = null; defeatBurnGain = null; }
  };
  src.start();
  defeatBurnSrc = src;
  defeatBurnGain = g;
}

function stopDefeatBurnVoice(fadeSec = 0.15) {
  const src = defeatBurnSrc;
  const g = defeatBurnGain;
  defeatBurnSrc = null;
  defeatBurnGain = null;
  if (!src || !ctx) return;
  try {
    if (g && fadeSec > 0) {
      const now = ctx.currentTime;
      g.gain.cancelScheduledValues(now);
      g.gain.setValueAtTime(g.gain.value, now);
      g.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
      src.stop(now + fadeSec + 0.02);
    } else {
      src.stop();
    }
  } catch { /* already stopped */ }
}

export function playDefeatBurn() {
  // One trigger per defeat: stays latched until the burn is stopped (Rematch / Home).
  // Studio bypass skips the latch so a re-tap can restart the clip (startDefeatBurnVoice stops the previous voice).
  if (defeatBurnActive && !studioBypassCooldown) return;
  if (!allowCue('defeat-burn', 1500)) return;
  defeatBurnActive = true;
  const gen = ++defeatBurnGen;
  duckBgm(-5, 3200, 600);
  if (!sfxEnabled || sfxVol <= 0.001) return;
  const cached = buffers.get(DEFEAT_BURN_SFX);
  if (cached) { startDefeatBurnVoice(cached); return; }
  void loadBuffer(DEFEAT_BURN_SFX).then((buf) => {
    if (buf && gen === defeatBurnGen && defeatBurnActive && sfxEnabled) startDefeatBurnVoice(buf);
  });
}

export function stopDefeatBurn() {
  defeatBurnGen += 1; // cancel a decode that hasn't started playing yet
  defeatBurnActive = false;
  stopDefeatBurnVoice(0.15);
}

export function playPvpConnect() {
  if (!allowCue('pvp-connect', 3000)) return;
  playSample(PVP_CONNECT_SFX, { bus: 'sfx', gain: 1, pitchVar: 0, gainVarDb: 0 });
  duckBgm(-4, 900, 450);
}

export function isShisuiCard(idOrName?: string): boolean {
  if (!idOrName) return false;
  return SHISUI_CARD_IDS.has(idOrName) || /shisui/i.test(idOrName);
}

export function playShisuiEffect() {
  if (!allowCue('shisui-effect', 180)) return;
  // Collin's Shisui clip only, at natural pitch/level, on the SFX bus.
  playSample(SHISUI_EFFECT_SFX, { bus: 'sfx', gain: 1, pitchVar: 0, gainVarDb: 0 });
  duckBgm(-5, 1400, 500);
}

export function playCardEffect() {
  // Default effect-activation cue. 320 ms cooldown collapses multi-step resolution of one effect
  // (e.g. support_activated -> chain_resolve -> negate, reveal -> support_no_effect) into one play.
  if (!allowCue('card-effect', 320)) return;
  playSample(CARD_EFFECT_SFX, { bus: 'sfx', gain: 1, pitchVar: 0.02, gainVarDb: 0 });
  duckBgm(-3, 900, 450);
}

export function previewSfxVolume() {
  if (!allowCue('preview', 110)) return;
  playPool('cardPlace', { bus: 'sfx', gain: 0.9, pitchVar: 0.02, gainVarDb: 0 });
}

// ---------- BGM Ducking ----------
let duckTimer: number | null = null;

export function duckBgm(amountDb = -6, holdMs = 200, releaseMs = 480) {
  if (!ctx || !musicDuckGain || !bgmEnabled) return;
  const target = clamp(dbToGain(amountDb), 0.15, 1);
  const now = ctx.currentTime;
  const g = musicDuckGain.gain;
  g.cancelScheduledValues(now);
  g.setValueAtTime(g.value, now);
  g.linearRampToValueAtTime(target, now + 0.035);
  if (duckTimer !== null) window.clearTimeout(duckTimer);
  duckTimer = window.setTimeout(() => {
    duckTimer = null;
    if (!ctx || !musicDuckGain) return;
    const t = ctx.currentTime;
    musicDuckGain.gain.cancelScheduledValues(t);
    musicDuckGain.gain.setValueAtTime(musicDuckGain.gain.value, t);
    musicDuckGain.gain.linearRampToValueAtTime(1, t + releaseMs / 1000);
  }, holdMs);
}

// ---------- BGM: Main Menu + Battle + Victory + Defeat, singleton voices + generation token ----------
interface BgmVoice {
  track: Exclude<BgmTrack, 'none'>;
  src: AudioBufferSourceNode | null; // null for streamed menu songs
  el: HTMLAudioElement | null; // menu songs stream through an <audio> element (no full decode in memory)
  node: MediaElementAudioSourceNode | null;
  file: string;
  gain: GainNode;
  stopping: boolean;
}

// Menu shuffle bag: each song once per cycle, never the same song twice in a row across reshuffles.
let menuBag: number[] = [];
let lastMenuSong = -1;
let menuFile = '';

function nextMenuSong(): string {
  if (!menuBag.length) {
    menuBag = MENU_BGM_FILES.map((_, i) => i);
    for (let i = menuBag.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [menuBag[i], menuBag[j]] = [menuBag[j], menuBag[i]];
    }
    const end = menuBag.length - 1; // bag plays from the end
    if (menuBag[end] === lastMenuSong && end > 0) [menuBag[end], menuBag[0]] = [menuBag[0], menuBag[end]];
  }
  const i = menuBag.pop()!;
  lastMenuSong = i;
  return MENU_BGM_FILES[i];
}

let bgmTrack: BgmTrack = 'none';
let bgmGen = 0;
const bgmVoices: BgmVoice[] = [];

function voiceFor(track: BgmTrack): BgmVoice | undefined {
  return bgmVoices.find((v) => v.track === track && !v.stopping);
}

function fadeOutVoice(v: BgmVoice, fadeSec: number) {
  if (v.stopping) return;
  v.stopping = true;
  if (!ctx) return;
  const now = ctx.currentTime;
  const g = v.gain.gain;
  g.cancelScheduledValues(now);
  g.setValueAtTime(Math.max(0.0001, g.value), now);
  g.linearRampToValueAtTime(0.0001, now + fadeSec);
  if (v.src) {
    try { v.src.stop(now + fadeSec + 0.03); } catch { /* already stopped */ }
  } else if (v.el) {
    const el = v.el;
    window.setTimeout(() => { el.pause(); el.removeAttribute('src'); el.load(); }, (fadeSec + 0.05) * 1000);
  }
}

/** Menu songs paused by a blocked autoplay or by leaving the tab pick up again on the next gesture / return. */
function resumePausedMenuSongs() {
  if (!unlocked || !bgmEnabled || bgmVol <= 0 || bgmTrack !== 'menu' || document.hidden) return;
  for (const v of bgmVoices) if (v.el && !v.stopping && v.el.paused && !v.el.ended) v.el.play()?.catch(() => {});
}

function dropVoice(voice: BgmVoice) {
  const i = bgmVoices.indexOf(voice);
  if (i >= 0) bgmVoices.splice(i, 1);
  try { voice.src?.disconnect(); voice.node?.disconnect(); voice.gain.disconnect(); } catch { /* ignore */ }
}

/** Streams one menu song; when it ends while still on the menu, the next shuffled song starts. */
function startMenuVoice(c: AudioContext, hadOthers: boolean, forceFile?: string) {
  const file = forceFile ?? nextMenuSong();
  menuFile = file;
  const el = new Audio();
  el.preload = 'auto';
  el.src = resolveAudioUrl(file);
  const node = c.createMediaElementSource(el);
  const g = c.createGain();
  const now = c.currentTime;
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(1, now + (hadOthers ? 0.4 : 0.5));
  node.connect(g);
  g.connect(musicBus!);
  const voice: BgmVoice = { track: 'menu', src: null, el, node, file, gain: g, stopping: false };
  bgmVoices.push(voice);
  el.onended = () => {
    dropVoice(voice);
    if (!voice.stopping && bgmTrack === 'menu') void syncBgm();
  };
  el.play()?.catch(() => { /* autoplay blocked: the next user gesture retries via unlockNow */ });
}

function fadeOutAll(fadeSec: number) {
  for (const v of bgmVoices) fadeOutVoice(v, fadeSec);
}

async function syncBgm() {
  const want = bgmTrack;
  if (want === 'none' || !bgmEnabled || bgmVol <= 0) {
    bgmGen++;
    fadeOutAll(0.3);
    return;
  }
  if (!unlocked) return; // Wait for the first user gesture (iOS Safari autoplay policy).
  const existing = voiceFor(want);
  if (existing) {
    for (const v of bgmVoices) if (v !== existing) fadeOutVoice(v, 0.3);
    return;
  }
  const c = ac();
  if (!c || !musicBus) return;
  if (c.state === 'suspended' || (c.state as string) === 'interrupted') {
    c.resume().catch(() => {});
  }
  const gen = ++bgmGen;
  if (want === 'menu') {
    const hadMenuOthers = bgmVoices.some((v) => !v.stopping);
    fadeOutAll(0.3);
    startMenuVoice(c, hadMenuOthers);
    return;
  }
  const buf = await loadBuffer(BGM_FILES[want]);
  if (!buf || gen !== bgmGen || bgmTrack !== want || !bgmEnabled || bgmVol <= 0 || !ctx || !musicBus) return;
  if (voiceFor(want)) return;

  const hadOthers = bgmVoices.some((v) => !v.stopping);
  fadeOutAll(0.3);

  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = want !== 'defeat' && want !== 'victory'; // Result themes play once and end on their natural fade-out.
  const g = ctx.createGain();
  const now = ctx.currentTime;
  const fadeIn = hadOthers ? 0.4 : 0.5;
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(1, now + fadeIn);
  src.connect(g);
  g.connect(musicBus);
  const voice: BgmVoice = { track: want, src, el: null, node: null, file: BGM_FILES[want], gain: g, stopping: false };
  bgmVoices.push(voice);
  src.onended = () => dropVoice(voice);
  src.start(now);
}

export function setBgmTrack(track: BgmTrack) {
  if (track === bgmTrack) {
    if (track !== 'none' && unlocked && bgmEnabled && bgmVol > 0 && !voiceFor(track)) void syncBgm();
    return;
  }
  bgmTrack = track;
  void syncBgm();
}

export function startMenuBgm() { setBgmTrack('menu'); }
export function startDuelBgm() { setBgmTrack('duel'); }
/** Back-compat: duel music. */
export function startBgm() { setBgmTrack('duel'); }

export function stopBgm() {
  bgmTrack = 'none';
  bgmGen++;
  fadeOutAll(0.35);
}

// ---------- Settings Mutators ----------
export function setBgmEnabled(on: boolean) {
  bgmEnabled = on;
  wr(BGM_KEY, on ? 'on' : 'off');
  if (musicGain) ramp(musicGain.gain, on ? sliderGain(bgmVol / 100) * BGM_MAX_GAIN : 0, 0.04);
  if (on && bgmTrack !== 'none') {
    void syncBgm();
  } else if (!on) {
    bgmGen++;
    fadeOutAll(0.15);
  }
}

export function setBgmVolume(v: number) {
  bgmVol = clamp(v, 0, 100);
  wr(BGM_VOL_KEY, String(bgmVol));
  if (musicGain && bgmEnabled) {
    ramp(musicGain.gain, sliderGain(bgmVol / 100) * BGM_MAX_GAIN, 0.03);
  }
  if (bgmVol > 0 && bgmEnabled && bgmTrack !== 'none' && !voiceFor(bgmTrack)) {
    void syncBgm();
  }
}

export const setSfx = (v: boolean) => {
  sfxEnabled = v;
  saveSfx(v);
  const g = v ? sliderGain(sfxVol) : 0;
  if (sfxBus) ramp(sfxBus.gain, g * SFX_MAX_GAIN);
  if (uiBus) ramp(uiBus.gain, g * 0.78 * SFX_MAX_GAIN);
};

export const setSfxVolume = (v: number) => {
  sfxVol = clamp(v, 0, 1);
  wr(VOL_KEY, String(sfxVol));
  const g = sfxEnabled ? sliderGain(sfxVol) : 0;
  if (sfxBus) ramp(sfxBus.gain, g * SFX_MAX_GAIN);
  if (uiBus) ramp(uiBus.gain, g * 0.78 * SFX_MAX_GAIN);
};

export function resetAudioSettings() {
  setSfx(true);
  setSfxVolume(0.85);
  setBgmEnabled(true);
  setBgmVolume(45);
}

// ---------- Audio Studio helpers (admin audition only; no-ops for live duels unless the studio calls them) ----------
/** Clears every SFX cooldown timestamp, plus the Defeat Burn re-trigger latch, so rapid studio re-taps always play. */
export function resetStudioCooldowns(): void {
  lastCueAt.clear();
  defeatBurnActive = false;
}

/** When true, cooldown guards (and the Defeat Burn latch) are skipped. Default false. Studio unmount should set false. */
export function setStudioBypassCooldown(enabled: boolean): void {
  studioBypassCooldown = enabled;
}

/** Currently selected BGM track ('menu' | 'duel' | 'victory' | 'defeat' | 'none'). */
export function getBgmTrack(): BgmTrack {
  return bgmTrack;
}

/** File name of the menu song currently picked (Audio Studio display). */
export function getMenuBgmFile(): string {
  return menuFile;
}

/** Audio Studio: jump straight to menu song 1-3 (the shuffle continues from there). */
export function playMenuBgmSong(n: number): void {
  const file = MENU_BGM_FILES[n - 1];
  if (!file) return;
  menuBag = menuBag.filter((i) => i !== n - 1);
  lastMenuSong = n - 1;
  bgmTrack = 'menu';
  bgmGen++;
  if (!unlocked || !bgmEnabled || bgmVol <= 0) { menuFile = file; return; }
  const c = ac();
  if (!c || !musicBus) { menuFile = file; return; }
  const hadOthers = bgmVoices.some((v) => !v.stopping);
  fadeOutAll(0.3);
  startMenuVoice(c, hadOthers, file);
}

/** Stops BGM, the Defeat Burn voice, and every active one-shot SFX (including clips scheduled with a delay). */
export function stopAllStudioAudio(): void {
  oneShotStopGen++;
  setBgmTrack('none');
  stopDefeatBurn();
  for (const src of activeOneShots) {
    try { src.stop(); } catch { /* not started yet, or already stopped */ }
    // A source scheduled in the future throws if stopped before start; disconnecting keeps it silent when it does start.
    try { src.disconnect(); } catch { /* ignore */ }
  }
  activeOneShots.clear();
}

// ---------- Hit SFX candidates: live combat pools above, plus Audio Studio audition ----------
export interface HitCandidate {
  id: number;
  label: string;
  path: string;
  durationMs: number;
}

/** Collin's 13 hit uploads, mastered to about -15 LUFS. Live pools use 5–8 for heavy hits and the rest for regular attacks / light hits. */
export const HIT_CANDIDATES: readonly HitCandidate[] = [
  { id: 1, label: 'Hit Candidate #1', path: 'audio/sfx/hit-candidate-01.mp3', durationMs: 1045 },
  { id: 2, label: 'Hit Candidate #2', path: 'audio/sfx/hit-candidate-02.mp3', durationMs: 1045 },
  { id: 3, label: 'Hit Candidate #3', path: 'audio/sfx/hit-candidate-03.mp3', durationMs: 287 },
  { id: 4, label: 'Hit Candidate #4', path: 'audio/sfx/hit-candidate-04.mp3', durationMs: 183 },
  { id: 5, label: 'Hit Candidate #5', path: 'audio/sfx/hit-candidate-05.mp3', durationMs: 679 },
  { id: 6, label: 'Hit Candidate #6', path: 'audio/sfx/hit-candidate-06.mp3', durationMs: 1123 },
  { id: 7, label: 'Hit Candidate #7', path: 'audio/sfx/hit-candidate-07.mp3', durationMs: 1176 },
  { id: 8, label: 'Hit Candidate #8', path: 'audio/sfx/hit-candidate-08.mp3', durationMs: 1907 },
  { id: 9, label: 'Hit Candidate #9', path: 'audio/sfx/hit-candidate-09.mp3', durationMs: 522 },
  { id: 10, label: 'Hit Candidate #10', path: 'audio/sfx/hit-candidate-10.mp3', durationMs: 287 },
  { id: 11, label: 'Hit Candidate #11', path: 'audio/sfx/hit-candidate-11.mp3', durationMs: 209 },
  { id: 12, label: 'Hit Candidate #12', path: 'audio/sfx/hit-candidate-12.mp3', durationMs: 235 },
  { id: 13, label: 'Hit Candidate #13', path: 'audio/sfx/hit-candidate-13.mp3', durationMs: 705 },
];

/**
 * Plays one hit candidate (id 1..13) on the SFX bus for Audio Studio audition.
 * Respects the SFX mute/volume settings and stopAllStudioAudio(). No cooldown, so rapid re-taps always play.
 * Unlike gameplay cues, a first tap still plays if decoding takes longer than 260 ms.
 */
export function playHitCandidate(id: number): void {
  const cand = HIT_CANDIDATES.find((c) => c.id === id);
  if (!cand) return;
  if (!sfxEnabled || sfxVol <= 0.001) return;
  // Manifest paths are stored as 'audio/sfx/...'; the loader resolves relative to 'audio/'.
  const rel = cand.path.replace(/^audio\//, '');
  const opts: PlayOpts = { bus: 'sfx', gain: 1, pitchVar: 0, gainVarDb: 0 };
  const stopGen = oneShotStopGen;
  const cached = buffers.get(rel);
  if (cached) {
    triggerBuffer(cached, opts);
    return;
  }
  void loadBuffer(rel).then((buf) => {
    if (buf && sfxEnabled && sfxVol > 0.001 && stopGen === oneShotStopGen) triggerBuffer(buf, opts);
  });
}
