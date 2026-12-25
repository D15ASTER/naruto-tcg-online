import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ImgHTMLAttributes } from 'react';
import { subscribeSiteData, getSiteData, getCardObjectPosition } from '../lib/siteConfig';
import { unscrambleToCanvas } from '../protectedArt';

export interface ProtectedInfo { url: string; tiles: number[]; artistHandle?: string }

/** Protected artist art lookup by art id (card id for overrides, asset_ id for registered Alt Arts) or by its served URL. */
export function getProtectedArt(idOrSrc?: string | null): ProtectedInfo | undefined {
  if (!idOrSrc) return undefined;
  const data = getSiteData();
  const ov = data.cardOverrides[idOrSrc];
  if (ov?.artistProtected && ov.artUrl && ov.tiles) return { url: ov.artUrl, tiles: ov.tiles, artistHandle: ov.artistHandle };
  for (const a of data.assets) {
    if (a.artistProtected && a.tiles && (a.id === idOrSrc || a.url === idOrSrc)) return { url: a.url, tiles: a.tiles, artistHandle: a.artistHandle };
  }
  if (idOrSrc.includes('/api/protected-art/')) {
    for (const o of Object.values(data.cardOverrides)) if (o.artistProtected && o.tiles && o.artUrl === idOrSrc) return { url: o.artUrl, tiles: o.tiles, artistHandle: o.artistHandle };
  }
  return undefined;
}

export const isProtectedArt = (...ids: (string | null | undefined)[]) => ids.some((id) => !!getProtectedArt(id));

function useSiteTick() {
  const [, bump] = useState(0);
  useEffect(() => subscribeSiteData(() => bump((n) => n + 1)), []);
}

export function ProtectedArtCanvas({ info, artId, objectPosition, className, style, alt }:
  { info: ProtectedInfo; artId?: string; objectPosition?: string; className?: string; style?: CSSProperties; alt?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  // Layout effect so an already-decoded sheet paints before the first frame (no blank VFX cards).
  useLayoutEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    let alive = true;
    const pos = objectPosition ?? getCardObjectPosition(artId);
    const paint = () => { if (alive) unscrambleToCanvas(cv, info.url, info.tiles, pos).catch(() => {}); };
    paint();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(paint) : null;
    ro?.observe(cv);
    return () => { alive = false; ro?.disconnect(); };
  }, [info.url, info.tiles, artId, objectPosition]);
  return (
    <canvas ref={ref} className={'protected-art' + (className ? ' ' + className : '')} style={style} role="img" aria-label={alt || ''}
      onContextMenu={(e) => e.preventDefault()} />
  );
}

/** Drop-in <img> replacement: renders a canvas when the art (by artId or src) is a Protected Artist Card, else a plain <img>. */
export function ArtImg({ artId, ...props }: ImgHTMLAttributes<HTMLImageElement> & { artId?: string }) {
  useSiteTick();
  const info = getProtectedArt(artId) ?? getProtectedArt(typeof props.src === 'string' ? props.src : undefined);
  if (!info) return <img {...props} />;
  const pos = typeof props.style?.objectPosition === 'string' ? props.style.objectPosition : undefined;
  return <ProtectedArtCanvas info={info} artId={artId} objectPosition={pos} className={props.className} style={props.style} alt={props.alt} />;
}
