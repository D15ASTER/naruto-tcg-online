// Lightweight synthesized SFX (Web Audio, zero audio files). Safe no-ops when muted or unsupported.
const KEY = 'naruto-tcg:sfx:v1';
export const loadSfx = (): boolean => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } };
export const saveSfx = (on: boolean) => { try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* private mode */ } };
let on = loadSfx();
// Perceptual slider: square the 0..1 value, true silence at 0. Repeated cues get +/-4% pitch so they don't sound robotic.
const amp = () => vol * vol;
const vary = () => 1 + (Math.random() - 0.5) * 0.08;
export const setSfx = (v: boolean) => { on = v; saveSfx(v); };
export const sfxOn = () => on;

let ctx: AudioContext | null = null;
function ac(): AudioContext | null {
  try {
    ctx ??= new (window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
    return ctx;
  } catch { return null; }
}
// iOS unlocks audio only inside a user gesture; warm the context on the first tap.
if (typeof window !== 'undefined') window.addEventListener('pointerdown', () => { if (on) ac(); }, { once: true, passive: true });

function tone(freq: number, dur: number, type: OscillatorType, gain: number, slideTo?: number, delay = 0) {
  if (amp() <= 0) return;
  const c = on ? ac() : null; if (!c) return;
  try {
    const t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type;
    const v = vary(); o.frequency.setValueAtTime(freq * v, t); if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo * v, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain * amp() || 0.0001, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + dur + 0.02);
  } catch { /* ignore audio errors */ }
}
function noise(dur: number, gain: number, from: number, to: number) {
  if (amp() <= 0) return;
  const c = on ? ac() : null; if (!c) return;
  try {
    const t = c.currentTime, pv = vary(), buf = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i += 1) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    src.buffer = buf; f.type = 'bandpass'; f.frequency.setValueAtTime(from * pv, t); f.frequency.exponentialRampToValueAtTime(to * pv, t + dur);
    g.gain.setValueAtTime(gain * amp() || 0.0001, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(c.destination); src.start(t);
  } catch { /* ignore audio errors */ }
}

export const playSnap = () => { noise(0.05, 0.18, 2400, 900); tone(180, 0.06, 'triangle', 0.08); };
export const playSummon = (chase?: 'manga' | 'alt') => {
  tone(110, 0.18, 'sine', 0.22, 55); tone(chase ? 880 : 660, 0.22, 'triangle', 0.07, undefined, 0.04);
  if (chase) { tone(1320, 0.3, 'sine', 0.05, undefined, 0.1); if (chase === 'manga') noise(0.12, 0.08, 3000, 6000); }
};
export const playAttack = () => noise(0.14, 0.16, 6000, 800);
export const playHit = () => { tone(90, 0.16, 'sine', 0.25, 40); noise(0.08, 0.12, 900, 200); };
export const playChakra = () => { tone(740, 0.25, 'sine', 0.07); tone(1110, 0.3, 'sine', 0.05, undefined, 0.06); };
export const playTurn = () => noise(0.22, 0.06, 400, 2600);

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
function playClip(name: string, fallback: () => void) {
  if (amp() <= 0) return;
  const c = on ? ac() : null; if (!c) return;
  void clip(name, c).then((buf) => {
    if (!buf) { fallback(); return; }
    if (!on || amp() <= 0) return;
    try { const src = c.createBufferSource(), g = c.createGain(); src.buffer = buf; g.gain.value = 0.42 * amp(); src.connect(g).connect(c.destination); src.start(); }
    catch { /* ignore audio errors */ }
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
