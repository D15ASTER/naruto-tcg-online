/**
 * Generates a crisp, uniform white-on-transparent raised edge stroke mask for cards with embossing:
 * - Hugs the silhouette of the excluded character artwork (cutout mask boundary)
 * - Traces the card's border frame (either the painted border-foil boundary or a standard inset frame)
 * Rendered through the same `.card__emboss--shadow` + `.card__emboss--ridge` layers so lighting and
 * tilt sheen match the rest of the micro-emboss relief identically.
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
      i.onerror = () => bad(new Error('mask load failed'));
      i.src = src;
    });
  } finally {
    if (objUrl) URL.revokeObjectURL(objUrl);
  }
}

/** Stamp a smooth anti-aliased stroke of radius `r` along every boundary pixel where `bin === targetVal` meets `!targetVal`. */
function stampBoundaryStroke(
  bin: Uint8Array,
  w: number,
  h: number,
  targetVal: 0 | 1,
  radius: number,
  alphaOut: Uint8Array,
) {
  const ir = Math.ceil(radius + 0.5);
  const kerSize = ir * 2 + 1;
  const ker = new Uint8Array(kerSize * kerSize);
  for (let dy = -ir; dy <= ir; dy++) {
    for (let dx = -ir; dx <= ir; dx++) {
      const d = Math.hypot(dx, dy);
      const a = Math.max(0, Math.min(1, (radius + 0.45 - d) * 1.15));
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

export function getCachedEmbossEdgeStroke(maskUrl?: string, borderMaskUrl?: string): string | undefined {
  return cache.get(`${maskUrl ?? ''}|${borderMaskUrl ?? ''}`);
}

export async function buildEmbossEdgeStroke(maskUrl?: string, borderMaskUrl?: string): Promise<string> {
  const key = `${maskUrl ?? ''}|${borderMaskUrl ?? ''}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const W = 630;
  const H = 880;
  const radius = 2.25; // ~3.6px smooth raised bevel at 630x880 card resolution
  const alphaOut = new Uint8Array(W * H);

  const scratch = document.createElement('canvas');
  scratch.width = W;
  scratch.height = H;
  const sctx = scratch.getContext('2d', { willReadFrequently: true })!;

  // 1. Excluded character artwork outline (boundary of cutout where alpha < 128 meets holo alpha >= 128)
  if (maskUrl) {
    try {
      const img = await loadImage(maskUrl);
      sctx.clearRect(0, 0, W, H);
      sctx.drawImage(img, 0, 0, W, H);
      const d = sctx.getImageData(0, 0, W, H).data;
      const bin = new Uint8Array(W * H);
      let hasZero = false;
      let hasOne = false;
      for (let i = 0, p = 0; i < d.length; i += 4, p++) {
        if (d[i + 3] >= 128) { bin[p] = 1; hasOne = true; }
        else { hasZero = true; }
      }
      if (hasZero && hasOne) {
        stampBoundaryStroke(bin, W, H, 0, radius, alphaOut);
      }
    } catch { /* ignore mask load errors */ }
  }

  // 2. Card border raised stroke: use the painted border foil mask's boundary if present, else a clean inset frame
  let drewBorderFromMask = false;
  if (borderMaskUrl) {
    try {
      const img = await loadImage(borderMaskUrl);
      sctx.clearRect(0, 0, W, H);
      sctx.drawImage(img, 0, 0, W, H);
      const d = sctx.getImageData(0, 0, W, H).data;
      const bin = new Uint8Array(W * H);
      let hasZero = false;
      let hasOne = false;
      for (let i = 0, p = 0; i < d.length; i += 4, p++) {
        if (d[i + 3] >= 128) { bin[p] = 1; hasOne = true; }
        else { hasZero = true; }
      }
      if (hasZero && hasOne) {
        stampBoundaryStroke(bin, W, H, 1, radius, alphaOut);
        drewBorderFromMask = true;
      }
    } catch { /* fall back to standard inset border frame */ }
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

  if (!drewBorderFromMask) {
    const insetX = Math.round(W * 0.032);
    const insetY = Math.round(H * 0.024);
    const cornerR = Math.round(W * 0.034);
    octx.strokeStyle = 'rgba(255,255,255,0.92)';
    octx.lineWidth = radius * 1.55;
    octx.beginPath();
    if (typeof octx.roundRect === 'function') {
      octx.roundRect(insetX, insetY, W - insetX * 2, H - insetY * 2, cornerR);
    } else {
      octx.rect(insetX, insetY, W - insetX * 2, H - insetY * 2);
    }
    octx.stroke();
  }

  const url = out.toDataURL('image/png');
  if (cache.size >= MAX_CACHE) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, url);
  return url;
}
