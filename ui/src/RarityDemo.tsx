import { useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { requireCard } from '../../data/cards';
import { artOf } from './lib/art';

/** Chase tiers for the SAMPLE reveal cards (SAMPLE-3/4 are the Manga variants, SAMPLE-11/12 are base rarity, the rest are Alt Arts). */
export const chaseTier = (id: string): 'manga' | 'alt' | null =>
  id === 'SAMPLE-3' || id === 'SAMPLE-4' ? 'manga' : /^SAMPLE-(?:[1256789]|10)$/.test(id) || id === 'ST01-001' || id === 'ST02-001' || id === 'ST03-001' ? 'alt' : null;
export const chaseFoil = (id: string) => { const t = chaseTier(id); return t ? ' chase foil-' + t : ''; };
const elem = (id: string) => ' el-' + (requireCard(id).color ?? 'red');
const TIER = { manga: ['SAMPLE-4', 'SAMPLE-3'], alt: ['SAMPLE-8', 'SAMPLE-7', 'SAMPLE-1', 'SAMPLE-2', 'SAMPLE-5', 'SAMPLE-6', 'SAMPLE-9', 'SAMPLE-10'] };
const LABEL = { manga: 'Manga Alt Art', alt: 'Alt Art' };

export function RarityDemo() {
  const [id, setId] = useState('SAMPLE-4');
  const [fx, setFx] = useState(0);
  const tilt = useRef<HTMLDivElement>(null);
  const lastTap = useRef(0);
  const down = useRef(false);
  const tier = chaseTier(id) ?? 'alt';
  const card = requireCard(id);
  const play = () => setFx((n) => n + 1);

  const set = (rx: number, ry: number, mx: number, my: number) => {
    const s = tilt.current?.style;
    if (!s) return;
    s.setProperty('--rx', rx + 'deg'); s.setProperty('--ry', ry + 'deg');
    s.setProperty('--mx', mx + '%'); s.setProperty('--my', my + '%');
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    down.current = true;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    tilt.current?.classList.add('dragging');
    set((0.5 - y) * 28, (x - 0.5) * 28, x * 100, y * 100);
  };
  const release = (e: PointerEvent<HTMLDivElement>) => {
    down.current = false;
    tilt.current?.classList.remove('dragging');
    set(0, 0, 50, 40);
    if (e.type !== 'pointerup') return;
    const now = performance.now();
    if (now - lastTap.current < 300) { play(); lastTap.current = 0; } else lastTap.current = now;
  };

  return (
    <div className={'rd ' + tier + elem(id)}>
      <div className="rd-tiers" role="tablist" aria-label="Rarity tier">
        {(['manga', 'alt'] as const).map((t) => (
          <button type="button" role="tab" key={t} aria-selected={tier === t} className={'rd-tier ' + (tier === t ? 'on' : '')} onClick={() => setId(TIER[t][0])}>
            {t === 'manga' ? 'Manga' : 'Alt Art'}
          </button>
        ))}
      </div>
      <div className="rd-pills">
        {TIER[tier].map((cid, i) => (
          <button type="button" key={cid} aria-pressed={id === cid} className={'rd-pill' + (tier === 'alt' && i >= 4 ? ' mini' : '') + (id === cid ? ' on' : '')} onClick={() => setId(cid)}>
            {requireCard(cid).name.en?.split(' ')[0]}<small>{cid.replace('SAMPLE-', 'S')}</small>
          </button>
        ))}
      </div>

      <div className="rd-stage">
        {fx > 0 && (
          <div key={fx} className="rd-fx" aria-hidden="true">
            <i className="rd-dim" />
            {tier === 'manga' ? <><i className="rd-rays" /><i className="rd-ring" /><i className="rd-slash" /></>
              : <><i className="rd-pring" /><svg className="rd-arcs" viewBox="0 0 200 200">
                  {card.color === 'blue'
                    ? <><path d="M100 20l-14 34 18-6-16 40 22-10-8 30" /><path d="M176 120l-36-8 10 14-40-6 16 20-28 4" /><path d="M24 130l34-14-6 16 38-10-14 24 26 2" /></>
                    : <><path d="M30 120c30-40 110-40 140 0" /><path d="M40 80c30 30 90 30 120 0" /><path d="M60 150c20-20 60-20 80 0" /></>}
                </svg></>}
            {tier === 'alt' && card.color !== 'blue' && [0, 1, 2, 3, 4, 5].map((i) => <i key={i} className="rd-ember" style={{ '--i': i } as CSSProperties} />)}
          </div>
        )}
        <div key={fx} className={'rd-slam' + (fx ? ' go' : '')}>
          <div ref={tilt} className={'rd-tilt chase foil-' + tier + elem(id)} onPointerDown={move} onPointerMove={(e) => down.current && move(e)}
            onPointerUp={release} onPointerCancel={release} onPointerLeave={release}>
            <img src={artOf(id)} alt={card.name.en ?? id} draggable={false} />
            {tier !== 'manga' && <i className="rd-glint" aria-hidden="true" />}
          </div>
        </div>
      </div>

      <div className={'rd-badge ' + tier}>{LABEL[tier]}</div>
      <p className="rd-name">{card.name.en} <small>{id}</small></p>
      <button type="button" className="rd-cta" onClick={play}>Trigger Summon FX</button>
      <p className="rd-help">Drag across card to tilt foil · Tap below to preview summon FX</p>
    </div>
  );
}
