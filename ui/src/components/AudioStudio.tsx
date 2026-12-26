import { useEffect, useRef, useState } from 'react';
import {
  duckBgm, getBgmTrack, getMenuBgmFile, playMenuBgmSong, HIT_CANDIDATES, getBgmVolume, isBgmEnabled, playAttack, playCardDestroyed, playCardDraw, playCardEffect,
  playCardPlay, playCardSelect, playDeckDelete, playDeckSave, playDefeat, playDefeatBurn, playDuelStart, playForfeit, playHit, playItachiAbility,
  playHitCandidate, playLeaderEffect, playPvpConnect, playRestoreChakra, playSetSupport, playShuffle, playShisuiEffect, playSummon,
  playTap, playTurn, playUiBack, playUiConfirm, playUiToggle, playVictory, setBgmEnabled, setBgmTrack, setBgmVolume,
  setSfx, setSfxVolume, setStudioBypassCooldown, sfxOn, sfxVolume, stopAllStudioAudio, stopDefeatBurn, type BgmTrack,
} from '../lib/audio';
import '../styles/audio-studio.css';

type Cat = 'Signatures' | 'Combat' | 'Match' | 'Cards' | 'UI';
interface Pad { id: string; cat: Cat; name: string; sub: string; duck?: boolean; play: () => void; stopBurn?: boolean }

const PADS: Pad[] = [
  { id: 'sas-final', cat: 'Signatures', name: 'Sasuke Final Blow', sub: 'sasuke-final-blow.mp3', duck: true, play: () => playHit(true, 'N-012', true) },
  { id: 'nar-final', cat: 'Signatures', name: 'Naruto Final Blow', sub: 'naruto-final-blow.mp3', duck: true, play: () => playHit(true, 'N-001', true) },
  { id: 'sas-leader-hit', cat: 'Signatures', name: 'Sasuke Leader Hit', sub: 'sasuke-attack-hit.mp3', duck: true, play: () => playHit(true, 'N-012', false) },
  { id: 'nar-atk', cat: 'Signatures', name: 'Naruto Leader Attack', sub: 'naruto-minato-attack.mp3', duck: true, play: () => playHit(true, 'N-001', false) },
  { id: 'sas-leader-fx', cat: 'Signatures', name: 'Sasuke Leader FX', sub: 'sasuke-leader-effect.mp3', duck: true, play: () => playLeaderEffect('N-012') },
  { id: 'nar-leader-fx', cat: 'Signatures', name: 'Naruto Leader FX', sub: 'naruto-leader-effect.mp3', duck: true, play: () => playLeaderEffect('N-001') },
  { id: 'itachi', cat: 'Signatures', name: 'Itachi Ability', sub: 'itachi-ability.mp3', duck: true, play: () => playItachiAbility() },
  { id: 'shisui', cat: 'Signatures', name: 'Shisui Effect', sub: 'shisui-effect.mp3', duck: true, play: () => playShisuiEffect() },
  { id: 'ko', cat: 'Signatures', name: 'Character Defeated', sub: 'character-defeated.mp3', duck: true, play: () => playCardDestroyed() },
  { id: 'chakra', cat: 'Signatures', name: 'Restore Chakra', sub: 'restore-chakra.mp3', play: () => playRestoreChakra() },
  { id: 'effect', cat: 'Signatures', name: 'Card Effect', sub: 'card-effect.mp3', duck: true, play: () => playCardEffect() },
  { id: 'attack', cat: 'Combat', name: 'Attack', sub: 'candidates 1–4, 9–13 shuffle', play: () => playAttack() },
  { id: 'hit-light', cat: 'Combat', name: 'Light Hit', sub: 'candidates 1–4, 9–13 shuffle', play: () => playHit(false) },
  { id: 'hit-heavy', cat: 'Combat', name: 'Heavy Hit', sub: 'candidates 5–8 shuffle', duck: true, play: () => playHit(true) },
  { id: 'summon', cat: 'Combat', name: 'Summon', sub: 'card-place + summon-thud', play: () => playSummon(false) },
  { id: 'summon-ex', cat: 'Combat', name: 'EX Summon', sub: 'summon + wood-drum', duck: true, play: () => playSummon(true) },
  { id: 'duel-start', cat: 'Match', name: 'Duel Start', sub: 'duel-start.mp3', duck: true, play: () => playDuelStart() },
  { id: 'pvp', cat: 'Match', name: 'PvP Connect', sub: 'pvp-connect.mp3', duck: true, play: () => playPvpConnect() },
  { id: 'victory', cat: 'Match', name: 'Victory', sub: 'bgm-victory.mp3', play: () => playVictory() },
  { id: 'defeat', cat: 'Match', name: 'Defeat', sub: 'bgm-defeat.mp3', play: () => playDefeat() },
  { id: 'burn', cat: 'Match', name: 'Defeat Burn', sub: 'defeat-burn.mp3', duck: true, play: () => playDefeatBurn(), stopBurn: true },
  { id: 'forfeit', cat: 'Match', name: 'Forfeit', sub: 'forfeit.mp3', duck: true, play: () => playForfeit() },
  { id: 'turn-you', cat: 'Match', name: 'Your Turn', sub: 'card + wood-tap', play: () => playTurn(true) },
  { id: 'turn-enemy', cat: 'Match', name: 'Enemy Turn', sub: 'card-place + wood-tap', play: () => playTurn(false) },
  { id: 'draw', cat: 'Cards', name: 'Draw', sub: 'card-draw pool', play: () => playCardDraw() },
  { id: 'select', cat: 'Cards', name: 'Select', sub: 'card-select.mp3', play: () => playCardSelect() },
  { id: 'play', cat: 'Cards', name: 'Play / Snap', sub: 'card-place pool', play: () => playCardPlay() },
  { id: 'support', cat: 'Cards', name: 'Set Support', sub: 'card-shove pool', play: () => playSetSupport() },
  { id: 'shuffle', cat: 'Cards', name: 'Shuffle', sub: 'card-shuffle.mp3', play: () => playShuffle() },
  { id: 'tap', cat: 'UI', name: 'Tap', sub: 'ui-tap-1.mp3', play: () => playTap() },
  { id: 'confirm', cat: 'UI', name: 'Confirm', sub: 'ui-confirm.mp3', play: () => playUiConfirm() },
  { id: 'back', cat: 'UI', name: 'Back', sub: 'ui-back.mp3', play: () => playUiBack() },
  { id: 'toggle-on', cat: 'UI', name: 'Toggle On', sub: 'ui-toggle-on.mp3', play: () => playUiToggle(true) },
  { id: 'toggle-off', cat: 'UI', name: 'Toggle Off', sub: 'ui-toggle-off.mp3', play: () => playUiToggle(false) },
  { id: 'deck-save', cat: 'UI', name: 'Save Deck', sub: 'deck-save.mp3', play: () => playDeckSave() },
  { id: 'deck-delete', cat: 'UI', name: 'Delete Deck', sub: 'deck-delete.mp3', play: () => playDeckDelete() },
];
const CATS = ['All', 'Signatures', 'Combat', 'Match', 'Cards', 'UI', 'Hit Tests'] as const;
const REGULAR_HITS = [1, 2, 3, 4, 9, 10, 11, 12, 13];
const HEAVY_HITS = [5, 6, 7, 8];
type HitBag = { order: number[]; i: number; last: number | null };

// Same Fisher-Yates bag as live combat: each candidate once per cycle, no repeat across reshuffles.
function nextHitBag(bag: HitBag | undefined, ids: readonly number[]): [number, HitBag] {
  if (!bag || bag.i >= bag.order.length) {
    const order = [...ids];
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    if (bag?.last != null && order[0] === bag.last) {
      const swap = 1 + Math.floor(Math.random() * (order.length - 1));
      [order[0], order[swap]] = [order[swap], order[0]];
    }
    bag = { order, i: 0, last: null };
  }
  const id = bag.order[bag.i++];
  bag.last = id;
  return [id, bag];
}

const TRACKS: [BgmTrack, string][] = [['none', 'Off'], ['menu', 'Menu'], ['duel', 'Duel'], ['victory', 'Victory'], ['defeat', 'Defeat']];

export function AudioStudio() {
  const [cat, setCat] = useState<(typeof CATS)[number]>('All');
  const [firing, setFiring] = useState<string | null>(null);
  const [now, setNow] = useState<{ name: string; sub: string } | null>(null);
  const [track, setTrack] = useState<BgmTrack>(getBgmTrack);
  const [burn, setBurn] = useState(false);
  const [sfxMuted, setSfxMuted] = useState(() => !sfxOn());
  const [bgmMuted, setBgmMuted] = useState(() => !isBgmEnabled());
  const [sfxVol, setSfxVol] = useState(() => Math.round(sfxVolume() * 100));
  const [bgmVol, setBgmVol] = useState(() => Math.round(getBgmVolume()));
  const [menuSong, setMenuSong] = useState('');
  const hitBags = useRef<{ regular?: HitBag; heavy?: HitBag }>({});
  const timers = useRef<number[]>([]);
  const later = (fn: () => void, ms: number) => { timers.current.push(window.setTimeout(fn, ms)); };

  useEffect(() => {
    setStudioBypassCooldown(true);
    return () => {
      setStudioBypassCooldown(false);
      timers.current.forEach(clearTimeout);
      stopDefeatBurn();
    };
  }, []);

  const pulse = (id: string, name: string, sub: string) => {
    setFiring(id);
    setNow({ name, sub });
    later(() => setFiring((f) => (f === id ? null : f)), 450);
  };

  const fire = (p: Pad) => {
    p.play();
    if (p.stopBurn) setBurn(true);
    pulse(p.id, p.name, p.sub);
    // Victory and Defeat switch to their result tracks inside the engine.
    setTrack(getBgmTrack());
  };

  const pickTrack = (t: BgmTrack) => { setBgmTrack(t); setTrack(t); setMenuSong(t === 'menu' ? getMenuBgmFile() : ''); };
  const pickMenuSong = (n: number) => { playMenuBgmSong(n); setTrack('menu'); setMenuSong(getMenuBgmFile()); };

  const stopAll = () => {
    stopAllStudioAudio();
    setTrack('none');
    setBurn(false);
    setNow(null);
    setFiring(null);
  };

  const auditionRandom = (key: 'regular' | 'heavy', ids: readonly number[]) => {
    const [id, bag] = nextHitBag(hitBags.current[key], ids);
    hitBags.current[key] = bag;
    const c = HIT_CANDIDATES.find((h) => h.id === id);
    if (!c) return;
    playHitCandidate(c.id);
    pulse(`hit-cand-${c.id}`, c.label, `${c.path.split('/').pop()} · ${c.durationMs}ms`);
  };

  const eqOn = firing !== null || burn || (track !== 'none' && !bgmMuted && bgmVol > 0);
  const shown = cat === 'All' ? PADS : PADS.filter((p) => p.cat === cat);
  const showHits = cat === 'All' || cat === 'Hit Tests';

  return (
    <div className="aud-root">
      <section className="aud-deck" aria-label="Live Mixer Deck">
        <div className="aud-now">
          <span className={'aud-eq' + (eqOn ? ' aud-eq--on' : '')} aria-hidden="true"><i /><i /><i /></span>
          <div className="aud-now-text">
            <b>{now ? now.name : 'Idle'}</b>
            <small>{now ? now.sub : track === 'menu' && menuSong ? menuSong : track !== 'none' ? `bgm-${track}.mp3` : 'No cue playing'}</small>
          </div>
          <button type="button" className="aud-pill" onClick={stopAll}>Stop All</button>
        </div>

        <div className="aud-seg" role="group" aria-label="BGM track">
          {TRACKS.map(([t, label]) => (
            <button key={t} type="button" className={track === t ? 'on' : ''} aria-pressed={track === t} onClick={() => pickTrack(t)}>{label}</button>
          ))}
        </div>
        {track === 'menu' && (
          <div className="aud-seg aud-seg--menu" role="group" aria-label="Menu song">
            {[1, 2, 3].map((n) => (
              <button key={n} type="button" className={menuSong === `bgm-menu-${n}.mp3` ? 'on' : ''} aria-pressed={menuSong === `bgm-menu-${n}.mp3`} onClick={() => pickMenuSong(n)}>Menu {n}</button>
            ))}
          </div>
        )}

        <div className="aud-vols">
          <div className="aud-vol">
            <button type="button" className={'aud-mute' + (sfxMuted ? ' off' : '')} aria-pressed={sfxMuted} aria-label={sfxMuted ? 'Unmute SFX' : 'Mute SFX'}
              onClick={() => { setSfx(sfxMuted); setSfxMuted(!sfxMuted); }}>SFX</button>
            <input type="range" min={0} max={100} value={sfxVol} aria-label="SFX volume"
              onChange={(e) => { const v = Number(e.target.value); setSfxVol(v); setSfxVolume(v / 100); }} />
            <span>{sfxVol}</span>
          </div>
          <div className="aud-vol">
            <button type="button" className={'aud-mute' + (bgmMuted ? ' off' : '')} aria-pressed={bgmMuted} aria-label={bgmMuted ? 'Unmute BGM' : 'Mute BGM'}
              onClick={() => { setBgmEnabled(bgmMuted); setBgmMuted(!bgmMuted); }}>BGM</button>
            <input type="range" min={0} max={100} value={bgmVol} aria-label="BGM volume"
              onChange={(e) => { const v = Number(e.target.value); setBgmVol(v); setBgmVolume(v); }} />
            <span>{bgmVol}</span>
          </div>
          <button type="button" className="aud-chip" onClick={() => { duckBgm(-6, 400, 480); pulse('duck', 'Test Duck', '-6 dB · 400 ms'); }}>Test -6dB Duck</button>
        </div>
      </section>

      <section className="aud-sheet" aria-label="FX Pad Sheet">
        <div className="aud-cats" role="group" aria-label="FX category">
          {CATS.map((c) => (
            <button key={c} type="button" className={cat === c ? 'on' : ''} aria-pressed={cat === c} onClick={() => setCat(c)}>{c}</button>
          ))}
        </div>
        {shown.length > 0 && <div className="aud-grid">
          {shown.map((p) => (
            <div key={p.id} className={`aud-pad${p.cat === 'Signatures' ? ' aud-pad--sig' : ''}${firing === p.id ? ' aud-pad--firing' : ''}`}>
              <button type="button" className="aud-pad-hit" onClick={() => fire(p)}>
                <b>{p.name}{p.duck && <em className="aud-badge">DUCK</em>}</b>
                <small>{p.sub}</small>
              </button>
              {p.stopBurn && (
                <button type="button" className="aud-stop" onClick={() => { stopDefeatBurn(); setBurn(false); if (now?.name === 'Defeat Burn') setNow(null); }}>Stop Burn</button>
              )}
            </div>
          ))}
        </div>}
        {showHits && (
          <>
            <div className="aud-sec-head">
              <h3 className="aud-sec-title">Potential Hit SFX (1–13)</h3>
              <button type="button" className="aud-rand" onClick={() => auditionRandom('regular', REGULAR_HITS)}>Random Regular</button>
              <button type="button" className="aud-rand" onClick={() => auditionRandom('heavy', HEAVY_HITS)}>Random Heavy</button>
            </div>
            <div className="aud-grid">
              {HIT_CANDIDATES.map((c) => {
                const id = `hit-cand-${c.id}`;
                const sub = `${c.path.split('/').pop()} · ${c.durationMs}ms`;
                return (
                  <div key={id} className={'aud-pad' + (firing === id ? ' aud-pad--firing' : '')}>
                    <button type="button" className="aud-pad-hit" onClick={() => { playHitCandidate(c.id); pulse(id, c.label, sub); }}>
                      <b>{c.label}</b>
                      <small>{sub}</small>
                    </button>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
