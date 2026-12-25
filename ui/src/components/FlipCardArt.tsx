import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { t as tr } from '../i18n';
import { cardBackArt, type CardBackKind } from '../lib/art';

const backKind = (type: string): CardBackKind => (type === 'leader' || type === 'chakra' || type === 'summon' ? type : 'character');

/** Inspector card art with a See Back / See Front toggle. The flip rotates this wrapper, so the holo card's own tilt transform is untouched. */
export function FlipCardArt({ cardKey, type, sleeve, className, style, children }:
  { cardKey: string; type: string; sleeve?: string; className: string; style?: CSSProperties; children: ReactNode }) {
  const [back, setBack] = useState(false);
  useEffect(() => setBack(false), [cardKey]);
  const kind = backKind(type);
  return (
    <>
      <div className={'insp-flip' + (back ? ' flipped' : '')}>
        <div className="insp-flip-inner">
          <div className={'insp-flip-face ' + className} style={style} aria-hidden={back}>{children}</div>
          <div className="insp-flip-face insp-flip-back" aria-hidden={!back}>
            <img src={cardBackArt(kind, sleeve)} alt="" draggable={false} />
          </div>
        </div>
      </div>
      <button type="button" className={'insp-flip-btn' + (back ? ' on' : '')} aria-pressed={back} onClick={() => setBack((b) => !b)}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 9a8 8 0 0 1 14-3.5L20 7" /><path d="M20 3.5V7h-3.5" /><path d="M20 15a8 8 0 0 1-14 3.5L4 17" /><path d="M4 20.5V17h3.5" />
        </svg>
        <span>{tr(back ? 'insp.seeFront' : 'insp.seeBack')}</span>
      </button>
    </>
  );
}
