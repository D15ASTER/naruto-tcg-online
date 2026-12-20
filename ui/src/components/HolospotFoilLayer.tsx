import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { Holo, type MaterialId } from '../lib/holospot/holo.js';

import { type HolospotFinish } from './holospotFinishes';
export type { HolospotFinish };

/** Exact material settings of the approved preview. */
const HOLOSPOT_FINISHES: Record<HolospotFinish, { material: MaterialId; settings: Record<string, string> }> = {
  'holospot-prism': { material: 'prism', settings: { 'prism.pattern': 'linear' } },
  'holospot-sunburst': { material: 'prism', settings: { 'prism.pattern': 'radial' } },
  'holospot-gold-shatter': { material: 'shatter', settings: { 'shatter.tint': 'longpass' } },
  'holospot-silver-shatter': { material: 'shatter', settings: { 'shatter.tint': 'clear' } },
  'holospot-nebula': { material: 'nebula', settings: {} },
  'holospot-sparkle': { material: 'sparkle', settings: {} },
  'holospot-vortex': { material: 'vortex', settings: {} },
};

// One shared WebGL context for the whole session (iOS caps live contexts); the canvas is moved between hosts.
let shared: { renderer: THREE.WebGLRenderer; holo: Holo; scene: THREE.Scene; camera: THREE.OrthographicCamera } | null = null;
let mesh: THREE.Mesh | null = null;
let meshFinish = '';
let chain: Promise<unknown> = Promise.resolve(); // serializes finish swaps across mounts
let owner: object | null = null;
const MARGIN = 0.14; // canvas extends past the card so glare is not clipped (as in the preview)

function getShared() {
  if (shared && !shared.renderer.getContext().isContextLost()) return shared;
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  const cv = renderer.domElement;
  cv.style.mixBlendMode = 'color-dodge';
  cv.style.opacity = '0.68';
  shared = { renderer, holo: new Holo(renderer, { lights: 'world', background: 'black', assets: import.meta.env.BASE_URL + 'assets/holospot/' }), scene: new THREE.Scene(), camera: new THREE.OrthographicCamera(-1, 1, 1, -1, 0.001, 10) };
  mesh = null; meshFinish = '';
  return shared;
}

function useFinish(finish: HolospotFinish) {
  const run = chain.then(() => swapFinish(finish));
  chain = run.catch(() => undefined);
  return run;
}
async function swapFinish(finish: HolospotFinish) {
  const s = getShared();
  if (mesh && meshFinish === finish) return;
  if (mesh) { s.holo.remove(mesh); s.scene.remove(mesh); mesh = null; }
  const f = HOLOSPOT_FINISHES[finish];
  const m = s.holo.card({ material: f.material, settings: { 'scene.print': 'none', 'card.wear': 0, ...f.settings } });
  s.scene.add(m);
  await s.holo.get(m)!.ready;
  mesh = m; meshFinish = finish;
}

/** Size the canvas (card + margin) and frame an orthographic camera so the flat card exactly fills the host. */
function layout(host: HTMLElement) {
  const { renderer, camera } = getShared();
  const cw = host.clientWidth, ch = host.clientHeight;
  if (!cw || !ch || !mesh) return;
  const w = Math.round(cw * (1 + 2 * MARGIN)), h = Math.round(ch * (1 + 2 * MARGIN * cw / ch));
  renderer.setSize(w, h, false);
  const cv = renderer.domElement;
  cv.style.width = w + 'px'; cv.style.height = h + 'px';
  mesh.rotation.set(0, 0, 0);
  mesh.updateMatrixWorld(true);
  const size = new THREE.Box3().setFromObject(mesh).getSize(new THREE.Vector3());
  const cwU = Math.max(size.x, 1e-6), chU = Math.max(size.y, 1e-6);
  const halfW = (cwU / 2) * (1 + 2 * MARGIN), halfH = (chU / 2) + MARGIN * cwU;
  camera.left = -halfW; camera.right = halfW; camera.top = halfH; camera.bottom = -halfH;
  camera.updateProjectionMatrix();
  cv.style.left = (-(w - w * cwU / (2 * halfW)) / 2) + 'px';
  cv.style.top = (-(h - h * chU / (2 * halfH)) / 2) + 'px';
}

const n = new THREE.Vector3(), upv = new THREE.Vector3();
const q = new THREE.Quaternion(), eul = new THREE.Euler();
/** Camera-locked render: mesh takes the card's CSS tilt, camera looks straight down the card normal. */
function draw(rxDeg: number, ryDeg: number) {
  const { renderer, holo, scene, camera } = getShared();
  if (!mesh) return;
  const rx = THREE.MathUtils.degToRad(rxDeg), ry = THREE.MathUtils.degToRad(ryDeg);
  mesh.rotation.set(rx, ry, 0, 'XYZ');
  eul.set(rx, ry, 0, 'XYZ'); q.setFromEuler(eul);
  n.set(0, 0, 1).applyQuaternion(q);
  upv.set(0, 1, 0).applyQuaternion(q);
  camera.position.copy(n);
  camera.up.copy(upv);
  camera.lookAt(0, 0, 0);
  holo.render(scene, camera);
}

/** Live holospot foil for one hero card. Renders only while the card's tilt is changing (no idle loop, no auto-tilt). */
export default function HolospotFoilLayer({ finish, maskUrl }: { finish: HolospotFinish; maskUrl?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const wrap = ref.current!, card = wrap.parentElement as HTMLElement;
    const me = {};
    owner = me;
    let raf = 0, alive = true, ready = false, lastX = NaN, lastY = NaN, still = 0, holdUntil = 0;
    const readTilt = () => {
      const cs = getComputedStyle(card);
      return [parseFloat(cs.getPropertyValue('--rotate-x')) || 0, parseFloat(cs.getPropertyValue('--rotate-y')) || 0] as const;
    };
    const tick = () => {
      raf = 0;
      if (!alive || !ready || owner !== me) return;
      const [x, y] = readTilt();
      if (Math.abs(x - lastX) > 0.01 || Math.abs(y - lastY) > 0.01 || Number.isNaN(lastX)) {
        lastX = x; lastY = y; still = 0;
        draw(x, y);
      } else if (++still > 3 && performance.now() > holdUntil) return; // settled: stop the loop entirely
      // ponytail: samples every frame while held; tilt updates land a frame after the pointer event, so keep sampling briefly.
      raf = requestAnimationFrame(tick);
    };
    const kick = () => { still = 0; holdUntil = performance.now() + 150; if (!raf && alive && ready) raf = requestAnimationFrame(tick); };
    const kickSettle = () => { still = 0; holdUntil = performance.now() + 800; if (!raf && alive && ready) raf = requestAnimationFrame(tick); }; // 0.6s CSS return transition
    const setup = async () => {
      try {
        await useFinish(finish);
        if (!alive || owner !== me) return;
        wrap.appendChild(getShared().renderer.domElement);
        layout(wrap);
        ready = true;
        lastX = NaN;
        kick();
        card.classList.add('holospot-live');
      } catch { /* WebGL unavailable: CSS secret-rare fallback stays visible */ }
    };
    void setup();
    const ro = new ResizeObserver(() => { if (ready && owner === me) { layout(wrap); lastX = NaN; kick(); } });
    ro.observe(wrap);
    for (const ev of ['pointerdown', 'pointermove', 'pointerenter']) card.addEventListener(ev, kick, { passive: true });
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave', 'transitionrun']) card.addEventListener(ev, kickSettle, { passive: true });
    return () => {
      alive = false;
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      for (const ev of ['pointerdown', 'pointermove', 'pointerenter']) card.removeEventListener(ev, kick);
      for (const ev of ['pointerup', 'pointercancel', 'pointerleave', 'transitionrun']) card.removeEventListener(ev, kickSettle);
      card.classList.remove('holospot-live');
      if (owner === me) { owner = null; shared?.renderer.domElement.remove(); }
    };
  }, [finish]);

  return <div ref={ref} className="holospot-foil" aria-hidden="true"
    style={maskUrl ? { WebkitMaskImage: 'url("' + maskUrl + '")', maskImage: 'url("' + maskUrl + '")' } : undefined} />;
}
