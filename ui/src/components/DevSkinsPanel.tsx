import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { CARDS, type CardData } from '../../../data/cards';
import { artOf, summonArt, SUMMON_ALTS, UNRELEASED_CARDS, CARD_SKIN_OPTIONS, isGoldHoloId, useCustomCards, CUSTOM_ALT_LEADER_SKINS } from '../lib/art';
import { getCardDisplayName } from '../lib/siteConfig';
import { DEV_SKIN_OPTIONS, getActiveDevSkin, setActiveDevSkin, subscribeDevSkin, type DevSkinId } from '../lib/devSkins';
import { NarutoHoloCard } from './NarutoHoloCard';
import { FlipCardArt } from './FlipCardArt';
import { CloseIcon } from './Icons';

type FilterTab = 'ALL' | 'LEADERS' | 'UNRELEASED' | 'CUSTOM' | 'CHARACTERS' | 'EX' | 'CHAKRA' | 'SUMMON';

interface PreviewItem {
  id: string;
  name: string;
  src: string;
  card?: CardData;
  cat: Exclude<FilterTab, 'ALL'>;
  color?: string;
}

export function DevSkinsPanel() {
  const [skin, setSkin] = useState<DevSkinId | null>(getActiveDevSkin);
  const [tab, setTab] = useState<FilterTab>('ALL');
  const [query, setQuery] = useState('');
  const [sel, setSel] = useState<PreviewItem | null>(null);
  const customCards = useCustomCards();

  useEffect(() => subscribeDevSkin(() => setSkin(getActiveDevSkin())), []);

  const items = useMemo<PreviewItem[]>(() => {
    const out: PreviewItem[] = [];
    const customLeaderEntries: typeof out = [];
    for (const c of CARDS) {
      const src = c.type === 'summon' ? summonArt(c.id) : artOf(c.id);
      if (!src) continue;
      const cat: PreviewItem['cat'] =
        c.type === 'leader' ? 'LEADERS'
        : c.type === 'character' ? 'CHARACTERS'
        : c.type === 'chakra' ? 'CHAKRA'
        : c.type === 'summon' ? 'SUMMON'
        : 'EX';
      const baseName = getCardDisplayName(c);
      out.push({ id: c.id, name: baseName, src, card: c, cat, color: c.color ?? undefined });
      for (const skinId of CARD_SKIN_OPTIONS[c.id] ?? []) {
        if (isGoldHoloId(skinId)) continue;
        const skinSrc = artOf(skinId);
        if (!skinSrc) continue;
        const entry = {
          id: skinId,
          name: CUSTOM_ALT_LEADER_SKINS.has(skinId) ? `${baseName} (Custom)` : `${baseName} (Alt Art)`,
          src: skinSrc,
          card: c,
          cat,
          color: c.color ?? undefined,
        };
        if (CUSTOM_ALT_LEADER_SKINS.has(skinId)) customLeaderEntries.push(entry);
        else out.push(entry);
      }
    }
    if (customLeaderEntries.length) {
      const lastLeaderIdx = out.reduce((idx, x, i) => (x.cat === 'LEADERS' ? i : idx), -1);
      if (lastLeaderIdx >= 0) out.splice(lastLeaderIdx + 1, 0, ...customLeaderEntries);
      else out.push(...customLeaderEntries);
    }
    const seen = new Set(out.map((x) => x.id));
    for (const u of UNRELEASED_CARDS) {
      if (seen.has(u.id)) continue;
      const src = artOf(u.id) ?? summonArt(u.id);
      if (!src) continue;
      seen.add(u.id);
      out.push({ id: u.id, name: getCardDisplayName(u), src, card: u, cat: 'UNRELEASED', color: u.color ?? undefined });
    }
    for (const cc of customCards) {
      if (seen.has(cc.id)) continue;
      const src = artOf(cc.id) ?? summonArt(cc.id);
      if (!src) continue;
      seen.add(cc.id);
      out.push({ id: cc.id, name: cc.name, src, cat: 'UNRELEASED' });
    }
    for (const sId of SUMMON_ALTS) {
      if (seen.has(sId)) continue;
      const src = summonArt(sId);
      if (src) out.push({ id: sId, name: sId.replace(/-/g, ' '), src, cat: 'SUMMON' });
    }
    return out;
  }, [customCards]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((it) => {
      if (tab === 'CUSTOM' ? !CUSTOM_ALT_LEADER_SKINS.has(it.id) : tab !== 'ALL' && it.cat !== tab) return false;
      if (q && !it.name.toLowerCase().includes(q) && !it.id.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [items, tab, query]);

  const activeLabel = DEV_SKIN_OPTIONS.find(([id]) => id === (skin ?? ''))?.[1] ?? 'Off (Normal Cards)';

  return (
    <section className="adm-sec">
      <div className="adm-sec-head">
        <h3>Exclusive Dev Skins</h3>
      </div>
      <p className="hm-note" style={{ marginTop: 0 }}>
        Equips a colored-chrome dev skin to all of your own cards in Solo &amp; Online PvP duels. The public Card Gallery stays unchanged for everyone else.
      </p>

      <div className="adm-form" style={{ marginBottom: 14 }}>
        <label className="adm-field">
          <span>Active In-Game Dev Skin</span>
          <select
            className="adm-input"
            value={skin ?? ''}
            onChange={(e) => setActiveDevSkin((e.target.value as DevSkinId) || '')}
          >
            {DEV_SKIN_OPTIONS.map(([id, label]) => (
              <option key={id || 'off'} value={id}>{label}</option>
            ))}
          </select>
        </label>
        <div className="hm-note" style={{ margin: 0 }}>
          Status: <strong>{skin ? `${activeLabel} — Equipped on all your cards in-game` : 'Off — Showing standard card finishes in-game'}</strong>
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
        {(['ALL', 'LEADERS', 'UNRELEASED', 'CUSTOM', 'CHARACTERS', 'EX', 'CHAKRA', 'SUMMON'] as const).map((t) => (
          <button
            key={t}
            type="button"
            className={'hm-chip' + (tab === t ? ' on' : '')}
            onClick={() => setTab(t)}
          >
            {t === 'SUMMON' ? 'SUMMON CARDS' : t}
          </button>
        ))}
      </div>

      <input
        type="search"
        className="adm-input"
        placeholder="Search cards to preview..."
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        style={{ marginBottom: 12, width: '100%' }}
      />

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
          gap: 10,
        }}
      >
        {filtered.map((it) => (
          <button
            key={it.id}
            type="button"
            className="hm-pick"
            style={{ padding: 0, background: 'none', border: 'none', textAlign: 'left', cursor: 'pointer' }}
            onClick={() => setSel(it)}
          >
            <div
              className="card"
              style={{
                width: '100%',
                aspectRatio: '63 / 88',
                position: 'relative',
                borderRadius: 10,
                '--cc': it.color ? 'var(--' + it.color + ')' : 'var(--brand-gold)',
              } as CSSProperties}
            >
              <NarutoHoloCard card={it.card} artId={it.id} chromeOverride={skin}>
                <img src={it.src} alt={it.name} loading="lazy" draggable={false} />
              </NarutoHoloCard>
            </div>
            <div style={{ fontSize: 11, marginTop: 4, opacity: 0.85, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {it.name}
            </div>
          </button>
        ))}
      </div>

      {sel && (
        <div className="scrim" style={{ zIndex: 10050 }} onClick={() => setSel(null)}>
          <div className="inspector" role="dialog" aria-label={sel.name} onClick={(e) => e.stopPropagation()}>
            <FlipCardArt
              cardKey={sel.id}
              type={sel.card?.type ?? sel.cat.toLowerCase()}
              className={'insp-art el-' + (sel.color ?? 'red')}
              style={{ '--cc': sel.color ? 'var(--' + sel.color + ')' : 'var(--brand-gold)' } as CSSProperties}
            >
              <NarutoHoloCard active card={sel.card} artId={sel.id} chromeOverride={skin}>
                <img src={sel.src} alt={sel.name} draggable={false} />
              </NarutoHoloCard>
            </FlipCardArt>
            <div className="insp-info">
              <div className="insp-head">
                <div>
                  <h3>{sel.name}</h3>
                  <small>{sel.id} · Preview: {activeLabel}</small>
                </div>
                <button type="button" className="sheet-x" aria-label="Close preview" onClick={() => setSel(null)}>
                  <CloseIcon />
                </button>
              </div>
              <div className="adm-form" style={{ marginTop: 8 }}>
                <select
                  className="adm-input"
                  value={skin ?? ''}
                  onChange={(e) => setActiveDevSkin((e.target.value as DevSkinId) || '')}
                >
                  {DEV_SKIN_OPTIONS.map(([id, label]) => (
                    <option key={id || 'off'} value={id}>{label}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
