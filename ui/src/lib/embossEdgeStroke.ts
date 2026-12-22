/**
 * Merges a card's emboss plate with a fine, micro-emboss-weight raised rim hugging the
 * excluded character artwork silhouette (cutout mask boundary).
 *
 * Output is ONE single unified white-on-transparent emboss plate so `.card__emboss--shadow` and
 * `.card__emboss--ridge` shade the pattern and character edge rim together with zero double-stacking.
 */

const cache = new Map<string, string>();
const MAX_CACHE = 96;

async function loadImage(url: string): Promise<HTMLImageElement> {
  let src = url;
  let objUrl: string | null = null;
  if (/^https?:/i.test(url)) {
    const res = await fetch(url, { mode: 'cors' });
    if (res.ok) {
      objUrl = URL.createObjectURL(await res.blob());
      src = objUrl;
    }
  }
  try {
    return await new Promise<HTMLImageElement>((ok, bad) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => bad(new Error('image load failed'));
      i.src = src;
    });
  } finally {
    if (objUrl) URL.revokeObjectURL(objUrl);
  }
}

/** Stamp a fine anti-aliased hairline ridge of radius `r` along boundary pixels where `bin === targetVal` meets `!targetVal`. */
function stampBoundaryStroke(
  bin: Uint8Array,
  w: number,
  h: number,
  targetVal: 0 | 1,
  radius: number,
  peakAlpha: number,
  alphaOut: Uint8Array,
) {
  const ir = Math.ceil(radius + 0.5);
  const kerSize = ir * 2 + 1;
  const ker = new Uint8Array(kerSize * kerSize);
  for (let dy = -ir; dy <= ir; dy++) {
    for (let dx = -ir; dx <= ir; dx++) {
      const d = Math.hypot(dx, dy);
      const a = Math.max(0, Math.min(1, (radius + 0.35 - d) * 1.25)) * peakAlpha;
      ker[(dy + ir) * kerSize + (dx + ir)] = Math.round(a * 255);
    }
  }

  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const p = row + x;
      if (bin[p] !== targetVal) continue;
      if (
        bin[p - 1] === targetVal &&
        bin[p + 1] === targetVal &&
        bin[p - w] === targetVal &&
        bin[p + w] === targetVal
      ) continue;

      const y0 = Math.max(0, y - ir);
      const y1 = Math.min(h - 1, y + ir);
      const x0 = Math.max(0, x - ir);
      const x1 = Math.min(w - 1, x + ir);
      for (let yy = y0; yy <= y1; yy++) {
        const kRow = (yy - y + ir) * kerSize;
        const oRow = yy * w;
        for (let xx = x0; xx <= x1; xx++) {
          const kv = ker[kRow + (xx - x + ir)];
          if (kv > alphaOut[oRow + xx]) alphaOut[oRow + xx] = kv;
        }
      }
    }
  }
}

export function getCachedUnifiedEmboss(embossUrl: string, maskUrl?: string, borderMaskUrl?: string): string | undefined {
  return cache.get(`${embossUrl}|${maskUrl ?? ''}|${borderMaskUrl ?? ''}`);
}

export async function buildUnifiedEmboss(embossUrl: string, maskUrl?: string, borderMaskUrl?: string): Promise<string> {
  const key = `${embossUrl}|${maskUrl ?? ''}|${borderMaskUrl ?? ''}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const running = pending.get(key);
  if (running) return running;
  const job = build(embossUrl, maskUrl, borderMaskUrl, key).finally(() => pending.delete(key));
  pending.set(key, job);
  return job;
}

const pending = new Map<string, Promise<string>>();

async function build(embossUrl: string, maskUrl: string | undefined, borderMaskUrl: string | undefined, key: string): Promise<string> {

  const W = 630;
  const H = 880;
  const radius = 1.1; // fine ~2px hairline ridge matching the micro-emboss line weight
  const peakAlpha = 0.88;

  const scratch = document.createElement('canvas');
  scratch.width = W;
  scratch.height = H;
  const sctx = scratch.getContext('2d', { willReadFrequently: true })!;

  // 1. Start from the card's existing emboss plate alpha
  const alphaOut = new Uint8Array(W * H);
  try {
    const embImg = await loadImage(embossUrl);
    sctx.clearRect(0, 0, W, H);
    sctx.drawImage(embImg, 0, 0, W, H);
    const ed = sctx.getImageData(0, 0, W, H).data;
    for (let i = 0, p = 0; i < ed.length; i += 4, p++) alphaOut[p] = ed[i + 3];
  } catch {
    return embossUrl;
  }

  // 2. Excluded character artwork hairline rim (max-blended into the exact same single emboss plate)
  if (maskUrl) {
    try {
      const mImg = await loadImage(maskUrl);
      sctx.clearRect(0, 0, W, H);
      sctx.drawImage(mImg, 0, 0, W, H);
      const md = sctx.getImageData(0, 0, W, H).data;
      const mBin = new Uint8Array(W * H);
      let hasZero = false;
      let hasOne = false;
      for (let i = 0, p = 0; i < md.length; i += 4, p++) {
        if (md[i + 3] >= 128) { mBin[p] = 1; hasOne = true; }
        else { hasZero = true; }
      }
      if (hasZero && hasOne) {
        stampBoundaryStroke(mBin, W, H, 0, radius, peakAlpha, alphaOut);
      }
    } catch { /* ignore mask load error */ }
  }

  // 3. If a border-foil mask exists, subtract its area (dilated ~2px to cover the 1px offset shadow fringe)
  //    so no emboss bleeds onto the card border, including in No Glow mode where no foil covers it.
  if (borderMaskUrl) {
    try {
      const bImg = await loadImage(borderMaskUrl);
      sctx.clearRect(0, 0, W, H);
      sctx.drawImage(bImg, 0, 0, W, H);
      const bd = sctx.getImageData(0, 0, W, H).data;
      const cut = new Uint8Array(W * H);
      for (let i = 0, p = 0; i < bd.length; i += 4, p++) cut[p] = bd[i + 3];
      const R = 2;
      const dil = new Uint8Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { // separable max filter
        let m = 0;
        for (let k = -R; k <= R; k++) m = Math.max(m, cut[y * W + Math.max(0, Math.min(W - 1, x + k))]);
        dil[y * W + x] = m;
      }
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        let m = 0;
        for (let k = -R; k <= R; k++) m = Math.max(m, dil[Math.max(0, Math.min(H - 1, y + k)) * W + x]);
        if (m > 0) alphaOut[y * W + x] = Math.round(alphaOut[y * W + x] * (1 - m / 255));
      }
    } catch { /* ignore border mask load error */ }
  }

  const out = document.createElement('canvas');
  out.width = W;
  out.height = H;
  const octx = out.getContext('2d')!;
  const imgData = octx.createImageData(W, H);
  const px = imgData.data;
  for (let p = 0, i = 0; p < alphaOut.length; p++, i += 4) {
    const a = alphaOut[p];
    if (a > 0) {
      px[i] = 255;
      px[i + 1] = 255;
      px[i + 2] = 255;
      px[i + 3] = a;
    }
  }
  octx.putImageData(imgData, 0, 0);

  // Blob URLs instead of huge base64 data URLs: iOS Safari re-parses/decodes big data: mask-images slowly.
  const blob = await new Promise<Blob | null>((ok) => out.toBlob(ok, 'image/webp', 0.92));
  const url = blob && blob.type === 'image/webp' ? URL.createObjectURL(blob)
    : await new Promise<string>((ok) => out.toBlob((b) => ok(b ? URL.createObjectURL(b) : out.toDataURL('image/png')), 'image/png'));
  if (cache.size >= MAX_CACHE) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, url);
  return url;
}

/**
 * Pre-bakes (art foil mask) minus (border foil mask) into ONE mask image, so the art foil layers use a single
 * -webkit-mask-image instead of two masks + -webkit-mask-composite: source-out on every tilt frame.
 * Same 630x880 grid as the unified emboss plate. No art mask = full card minus the border.
 */
const cutCache = new Map<string, string>();
const cutPending = new Map<string, Promise<string | undefined>>();

export function getCachedArtMaskMinusBorder(maskUrl: string | undefined, borderMaskUrl: string): string | undefined {
  return cutCache.get(`${maskUrl ?? ''}|${borderMaskUrl}`);
}

export function buildArtMaskMinusBorder(maskUrl: string | undefined, borderMaskUrl: string): Promise<string | undefined> {
  const key = `${maskUrl ?? ''}|${borderMaskUrl}`;
  const hit = cutCache.get(key);
  if (hit) return Promise.resolve(hit);
  let job = cutPending.get(key);
  if (!job) {
    job = (async () => {
      const W = 630, H = 880;
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const ctx = c.getContext('2d', { willReadFrequently: true })!;
      try {
        let art: Uint8ClampedArray | null = null;
        if (maskUrl) {
          ctx.drawImage(await loadImage(maskUrl), 0, 0, W, H);
          art = ctx.getImageData(0, 0, W, H).data;
        }
        ctx.clearRect(0, 0, W, H);
        ctx.drawImage(await loadImage(borderMaskUrl), 0, 0, W, H);
        const border = ctx.getImageData(0, 0, W, H).data;
        const out = ctx.createImageData(W, H);
        for (let i = 0; i < out.data.length; i += 4) {
          out.data[i] = 255; out.data[i + 1] = 255; out.data[i + 2] = 255;
          out.data[i + 3] = Math.round((art ? art[i + 3] : 255) * (1 - border[i + 3] / 255));
        }
        ctx.putImageData(out, 0, 0);
        const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'));
        const url = blob ? URL.createObjectURL(blob) : c.toDataURL('image/png');
        if (cutCache.size >= MAX_CACHE) { const oldest = cutCache.keys().next().value; if (oldest !== undefined) cutCache.delete(oldest); }
        cutCache.set(key, url);
        return url;
      } catch {
        return undefined; // keep the original two-mask composite
      } finally {
        cutPending.delete(key);
      }
    })();
    cutPending.set(key, job);
  }
  return job;
}
