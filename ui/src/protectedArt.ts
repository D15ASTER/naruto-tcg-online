// Protected Artist Card: downscale to screen-only resolution, optionally bake a "DIGITAL ONLY" stamp,
// and scramble into a 4x4 shuffled tile sheet before upload. Only the scrambled sheet is ever stored or served.
// tiles[i] = the source tile index that sits at sheet position i.

export interface ProtectedArt { scrambledDataUrl: string; tiles: number[]; width: number; height: number; artistHandle: string; bakeStamp: boolean }

const MAX_W = 420, MAX_H = 588, N = 4;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error('Could not load image'));
    im.src = src;
  });
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('Could not read file'));
    r.readAsDataURL(file);
  });
}

function randomPermutation(): number[] {
  const t = Array.from({ length: N * N }, (_, i) => i);
  const rnd = new Uint32Array(N * N);
  crypto.getRandomValues(rnd);
  for (let i = t.length - 1; i > 0; i--) { const j = rnd[i] % (i + 1); [t[i], t[j]] = [t[j], t[i]]; }
  if (t.every((v, i) => v === i)) [t[0], t[1]] = [t[1], t[0]]; // never ship an unscrambled "scramble"
  return t;
}

/** Tile edges as integer pixel boundaries so tiles never leave gaps or overlap. */
const edge = (i: number, total: number) => Math.round((i * total) / N);

function bakeStamp(ctx: CanvasRenderingContext2D, w: number, h: number, handle: string) {
  const text = 'DIGITAL ONLY \u00b7 ' + (handle || 'NARUTOTCGONLINE.COM');
  const size = Math.max(7, Math.round(w * 0.024));
  ctx.save();
  ctx.font = '600 ' + size + 'px Poppins, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const y = h - size * 1.1;
  ctx.lineWidth = Math.max(1, size * 0.18);
  ctx.strokeStyle = 'rgba(0,0,0,0.38)';
  ctx.strokeText(text, w / 2, y);
  ctx.fillStyle = 'rgba(255,255,255,0.42)';
  ctx.fillText(text, w / 2, y);
  ctx.restore();
}

export async function prepareProtectedArt(fileOrDataUrl: File | string, opts: { artistHandle?: string; bakeStamp?: boolean } = {}): Promise<ProtectedArt> {
  const artistHandle = (opts.artistHandle ?? '').trim().slice(0, 40);
  const stamp = opts.bakeStamp !== false;
  const src = typeof fileOrDataUrl === 'string' ? fileOrDataUrl : await fileToDataUrl(fileOrDataUrl);
  const img = await loadImage(src);
  const k = Math.min(1, MAX_W / img.naturalWidth, MAX_H / img.naturalHeight);
  const width = Math.max(N, Math.round(img.naturalWidth * k)), height = Math.max(N, Math.round(img.naturalHeight * k));

  const base = document.createElement('canvas');
  base.width = width; base.height = height;
  const bctx = base.getContext('2d')!;
  bctx.imageSmoothingQuality = 'high';
  bctx.drawImage(img, 0, 0, width, height);
  if (stamp) bakeStamp(bctx, width, height, artistHandle);

  const tiles = randomPermutation();
  const sheet = document.createElement('canvas');
  sheet.width = width; sheet.height = height;
  const sctx = sheet.getContext('2d')!;
  for (let i = 0; i < N * N; i++) {
    const s = tiles[i];
    const sx = edge(s % N, width), sy = edge(Math.floor(s / N), height);
    const dx = edge(i % N, width), dy = edge(Math.floor(i / N), height);
    sctx.drawImage(base, sx, sy, edge(s % N + 1, width) - sx, edge(Math.floor(s / N) + 1, height) - sy,
      dx, dy, edge(i % N + 1, width) - dx, edge(Math.floor(i / N) + 1, height) - dy);
  }
  let scrambledDataUrl = sheet.toDataURL('image/webp', 0.78);
  if (!scrambledDataUrl.startsWith('data:image/webp')) scrambledDataUrl = sheet.toDataURL('image/png');
  return { scrambledDataUrl, tiles, width, height, artistHandle, bakeStamp: stamp };
}

// In-memory cache: each scrambled sheet is fetched once, never per render.
const sheets = new Map<string, Promise<HTMLImageElement>>();
const sheetsReady = new Map<string, HTMLImageElement>();
function loadSheet(src: string): Promise<HTMLImageElement> {
  let p = sheets.get(src);
  if (!p) {
    p = (async () => {
      if (/^(data|blob):/.test(src)) return loadImage(src);
      const res = await fetch(src, { mode: 'cors', credentials: 'omit' });
      if (!res.ok) throw new Error('Protected art unavailable (' + res.status + ')');
      return loadImage(URL.createObjectURL(await res.blob()));
    })();
    p.catch(() => { sheets.delete(src); sheetsReady.delete(src); });
    sheets.set(src, p);
  }
  return p;
}

function parsePos(pos: string | undefined): [number, number] {
  const m = (pos ?? '').match(/(-?[\d.]+)%\s+(-?[\d.]+)%/);
  return m ? [+m[1] / 100, +m[2] / 100] : [0.5, 0.5];
}

/** Reassemble the 4x4 sheet in memory and paint it onto the target canvas (cover-fit when objectPosition is given, else stretch-fill like the holo card <img>). */
export async function unscrambleToCanvas(canvas: HTMLCanvasElement, imgSrc: string, tiles: number[], objectPosition?: string): Promise<void> {
  const cached = sheetsReady.get(imgSrc);
  // Cached sheets paint synchronously so a freshly mounted canvas is never blank for a frame.
  const img = cached ?? await loadSheet(imgSrc);
  sheetsReady.set(imgSrc, img);
  const iw = img.naturalWidth, ih = img.naturalHeight;
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const cw = Math.max(1, Math.round((rect.width || iw) * dpr)), ch = Math.max(1, Math.round((rect.height || ih) * dpr));
  if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.imageSmoothingQuality = 'high';
  ctx.clearRect(0, 0, cw, ch);
  let scaleX = cw / iw, scaleY = ch / ih, offX = 0, offY = 0;
  if (objectPosition) { // object-fit: cover
    const s = Math.max(cw / iw, ch / ih);
    scaleX = scaleY = s;
    const [px, py] = parsePos(objectPosition);
    offX = (cw - iw * s) * px; offY = (ch - ih * s) * py;
  }
  for (let i = 0; i < N * N; i++) {
    const s = tiles[i];
    if (!(s >= 0 && s < N * N)) continue;
    const sx = edge(i % N, iw), sy = edge(Math.floor(i / N), ih);
    const sw = edge(i % N + 1, iw) - sx, sh = edge(Math.floor(i / N) + 1, ih) - sy;
    const tx = edge(s % N, iw), ty = edge(Math.floor(s / N), ih);
    const tw = edge(s % N + 1, iw) - tx, th = edge(Math.floor(s / N) + 1, ih) - ty;
    // 0.5px bleed hides hairline seams between tiles
    ctx.drawImage(img, sx, sy, sw, sh, offX + tx * scaleX - 0.5, offY + ty * scaleY - 0.5, tw * scaleX + 1, th * scaleY + 1);
  }
}
