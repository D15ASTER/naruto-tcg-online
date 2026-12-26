import jfN003 from '../assets/cards/N-003-JF27.webp';
import type React from 'react';
import jfN014 from '../assets/cards/N-014-JF27.webp';
import jfN005 from '../assets/cards/N-005-JF27.webp';
import jfN022 from '../assets/cards/N-022-JF27.webp';
import jfN009 from '../assets/cards/N-009-JF27.webp';
import jfN016 from '../assets/cards/N-016-JF27.webp';
import jfN011 from '../assets/cards/N-011-JF27.webp';
import jfN019 from '../assets/cards/N-019-JF27.webp';
import jfN021 from '../assets/cards/N-021-JF27.webp';
import jfN020 from '../assets/cards/N-020-JF27.webp';
import gaaraBaseArt from '../assets/cards/ST03-001-BASE.webp';
import { useEffect, useState } from 'react';
import { getCard, requireCard, JUMP_FESTA_27_SCAN_SET, type CardData, type Ruleset } from '../../../data/cards';
import { getCardOverride, type AccessRule } from './siteConfig';

export interface CustomAssetItem {
  id: string;
  kind: 'sleeve' | 'summon' | 'chakra' | 'holo_mask' | 'cover' | 'card_art';
  name: string;
  url: string;
  access?: AccessRule;
  createdAt?: number;
  artistProtected?: boolean;
  artistHandle?: string;
  tiles?: number[];
}

/** Admin-published custom Chakra / Summon cards (full framed 750x1050 renders from /api/custom-cards). */
export interface CustomCardItem { id: string; cardType: 'chakra' | 'summon'; name: string; imageUrl: string; createdAt?: string }
let customCards: CustomCardItem[] = [];
const customCardById = new Map<string, CustomCardItem>();
const cardListeners = new Set<() => void>();
export function setCustomCards(list: CustomCardItem[]): void {
  customCards = list.filter((c) => c && typeof c.id === 'string' && typeof c.imageUrl === 'string');
  customCardById.clear();
  for (const c of customCards) customCardById.set(c.id, c);
  for (const fn of cardListeners) fn();
}
export const getCustomCards = (type?: CustomCardItem['cardType']): CustomCardItem[] => (type ? customCards.filter((c) => c.cardType === type) : customCards);
export function subscribeCustomCards(fn: () => void): () => void { cardListeners.add(fn); return () => { cardListeners.delete(fn); }; }
/** React hook: re-renders the component whenever the published custom cards change. */
export function useCustomCards(): CustomCardItem[] {
  const [, bump] = useState(0);
  useEffect(() => subscribeCustomCards(() => bump((n) => n + 1)), []);
  return customCards;
}

let customAssets: CustomAssetItem[] = [];
const customById = new Map<string, CustomAssetItem>();

let rawAssets: CustomAssetItem[] = [];
let devViewer = false;
const DEV = 'd~';
/** Card Studio "Save for Dev": dev drafts are holo_mask assets named `d~<public name>` (no Worker change), visible only to admins.
 *  A dev draft replaces that art's public layer of the same kind in the admin view. Dev holo / base finish markers: `d~g~<code>~<artId>`, `d~b~<code>~<artId>`. */
export const devAssetName = (name: string) => DEV + name;
const isDevAsset = (a: CustomAssetItem) => a.kind === 'holo_mask' && a.name.startsWith(DEV);
const layerSlot = (n: string) => {
  const ci = CI_RE.exec(n); if (ci) return ci[1] + '|ci';
  if (n.includes('__frame__')) return n.split('__frame__')[0] + '|frame';
  if (n.includes('__eo_')) return n.split('__eo_')[0] + '|eo';
  return n;
};
function rebuildAssets(): void {
  if (!devViewer) customAssets = rawAssets.filter((a) => !isDevAsset(a));
  else {
    const dev = rawAssets.filter(isDevAsset).map((a) => ({ ...a, name: a.name.slice(DEV.length) }));
    const slots = new Set(dev.filter((a) => !/^[gb]~/.test(a.name)).map((a) => layerSlot(a.name)));
    customAssets = [...rawAssets.filter((a) => !isDevAsset(a) && !(a.kind === 'holo_mask' && slots.has(layerSlot(a.name)))), ...dev];
  }
  customById.clear();
  for (const item of rawAssets) customById.set(item.id, item);
  syncAltArtSkins();
}
/** Admin sessions render dev drafts; everyone else only sees published layers. Returns true when the view changed. */
export function setDevLayerViewer(on: boolean): boolean {
  if (devViewer === on) return false;
  devViewer = on;
  rebuildAssets();
  return true;
}
export function setCustomAssets(list: CustomAssetItem[]): void {
  rawAssets = list;
  rebuildAssets();
}

const rawHolo = () => rawAssets.filter((a) => a.kind === 'holo_mask');
const inSlot = (n: string, artId: string, slot: string) =>
  slot === 'mask' ? n === artId
  : slot === 'emboss' ? n === artId + '__emboss'
  : slot === 'ex' ? n === artId + '__ex'
  : slot === 'eo' ? n.startsWith(artId + '__eo_')
  : slot === 'frame' ? n.startsWith(artId + '__frame__')
  : slot === 'rainbow' ? n === artId + '__rainbow'
  : CI_RE.exec(n)?.[1] === artId;
/** Raw ids of one layer of an art id, dev drafts or public saves, for Card Studio dev-save bookkeeping. */
export const layerAssetIds = (artId: string, slot: 'mask' | 'emboss' | 'eo' | 'ex' | 'frame' | 'rainbow' | 'ci', dev: boolean): string[] =>
  rawHolo().filter((a) => a.name.startsWith(DEV) === dev && inSlot(dev ? a.name.slice(DEV.length) : a.name, artId, slot)).map((a) => a.id);
const GLOSS_CODES: Record<string, string> = { auto: 'a', common: 'c', rare: 'r', 'super-rare': 's', 'secret-rare': 'x', 'gold-holo': 'h', 'rainbow-rare': 'w', 'cosmos-holo': 'q', 'holospot-prism': 'p', 'holospot-sunburst': 'u', 'holospot-gold-shatter': 'o', 'holospot-silver-shatter': 'v', 'holospot-nebula': 'n', 'holospot-sparkle': 'k', 'holospot-vortex': 't' };
const codeOf = (m: Record<string, string>, c: string | undefined) => Object.keys(m).find((k) => m[k] === c);
const devMarker = (kind: 'g' | 'b', artId: string): string | undefined =>
  rawHolo().filter((a) => a.name.startsWith(DEV + kind + '~') && a.name.slice(6) === artId).sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))[0]?.name[4];
export const devGlossName = (artId: string, gloss: string) => `${DEV}g~${GLOSS_CODES[gloss] ?? 'a'}~${artId}`;
export const devFinishName = (artId: string, bf: string) => `${DEV}b~${({ matte: 'm', satin: 's', gloss: 'g', none: 'n' } as Record<string, string>)[bf] ?? 'm'}~${artId}`;
export const devGlossIds = (artId: string): string[] => rawHolo().filter((a) => a.name.startsWith(DEV + 'g~') && a.name.slice(6) === artId).map((a) => a.id);
export const devFinishIds = (artId: string): string[] => rawHolo().filter((a) => a.name.startsWith(DEV + 'b~') && a.name.slice(6) === artId).map((a) => a.id);
/** Dev draft holo choice for an art id (admin view only), e.g. 'secret-rare', 'rainbow-rare', or 'auto'. */
export const getDevGloss = (artId: string): string | undefined => { if (!devViewer) return undefined; const c = devMarker('g', artId); return c ? codeOf(GLOSS_CODES, c) : undefined; };
const getDevFinish = (artId: string): BaseFinish | undefined => { if (!devViewer) return undefined; const c = devMarker('b', artId); return c ? (codeOf({ matte: 'm', satin: 's', gloss: 'g', none: 'n' }, c) as BaseFinish) : undefined; };
/** True when an art has any dev-only draft layer (Dev badge in Card Studio). */
export const hasDevDraft = (artId: string): boolean => rawHolo().some((a) => {
  if (!a.name.startsWith(DEV)) return false;
  const n = a.name.slice(DEV.length);
  if (/^[gb]~/.test(n)) return n.slice(2) === artId;
  const slot = layerSlot(n);
  return slot === artId || slot.startsWith(artId + '|') || slot === artId + '__emboss' || slot === artId + '__ex' || slot === artId + '__rainbow' || slot === artId + '__cosmos';
});
/** Remembered Card Studio save target. */
export const readSaveForDev = (): boolean => { try { return localStorage.getItem('ntcgo_card_studio_save_dev') === '1'; } catch { return false; } };
export const writeSaveForDev = (v: boolean): void => { try { localStorage.setItem('ntcgo_card_studio_save_dev', v ? '1' : '0'); } catch { /* ignore */ } };

export const getCustomAssets = (kind?: CustomAssetItem['kind']): CustomAssetItem[] =>
  kind ? customAssets.filter((a) => a.kind === kind) : customAssets;

/** Static background-only shine masks shipped with the site (ui/public/holo-masks), keyed by displayed art id. */
const STATIC_HOLO_MASKS: Record<string, string> = { 'ST01-001': `${import.meta.env.BASE_URL}holo-masks/ST01-001.webp` };
/** Holo shine mask for a displayed art id: an admin-saved 'holo_mask' asset (name = art id) wins over the static default. */
export function getHoloMaskUrl(artId: string): string | undefined {
  if (!artId) return undefined;
  const keys = isGoldHoloId(artId) ? [artId, artId.slice(0, -5)] : [artId];
  for (const key of keys) {
    let best: CustomAssetItem | undefined;
    for (const a of customAssets) if (a.kind === 'holo_mask' && a.name === key && (!best || (a.createdAt ?? 0) >= (best.createdAt ?? 0))) best = a;
    const rel = best?.url ?? STATIC_HOLO_MASKS[key];
    if (rel) return new URL(rel, typeof document !== 'undefined' ? document.baseURI : 'http://localhost/').href;
  }
  return undefined;
}
/** Admin-saved mask asset ids for an art id (used by the Mask Editor's Remove button). */
/** Admin per-card Gloss/Holo overrides (art id -> holo tier), hydrated from /api/public/config. */
let holoGloss: Record<string, string> = {};
export function setHoloGlossOverrides(m: unknown): void {
  holoGloss = m && typeof m === 'object' ? (m as Record<string, string>) : {};
}
export const getHoloGlossOverride = (artId: string): string | undefined => {
  const dev = getDevGloss(artId);
  if (dev !== undefined) return dev === 'auto' || dev === 'rainbow-rare' || dev === 'cosmos-holo' ? undefined : dev;
  return holoGloss[artId];
};

/** Admin per-card secondary gloss for the excluded (cut-out) mask area, hydrated from /api/public/config. */
let holoSecondaryGloss: Record<string, string> = {};
export function setHoloSecondaryGlossOverrides(m: unknown): void {
  holoSecondaryGloss = m && typeof m === 'object' ? (m as Record<string, string>) : {};
}
export const getHoloSecondaryGlossOverride = (artId: string): string | undefined => holoSecondaryGloss[artId];

/** Base Card Finish is stored in the existing secondaryGloss field, whose server whitelist is rare/super-rare/secret-rare/gold-holo.
 *  Unset and legacy secondary 'rare' read as the default Matte. Legacy super-rare/secret-rare excluded foils now read as Gloss/None. */
export type BaseFinish = 'matte' | 'satin' | 'gloss' | 'none';
export const BASE_FINISH_STORED: Record<BaseFinish, string> = { matte: '', satin: 'gold-holo', gloss: 'super-rare', none: 'secret-rare' };
export function getBaseFinish(artId: string): BaseFinish {
  const dev = getDevFinish(artId);
  if (dev) return dev;
  const v = holoSecondaryGloss[artId];
  return v === 'gold-holo' ? 'satin' : v === 'super-rare' ? 'gloss' : v === 'secret-rare' ? 'none' : 'matte';
}

export const getSavedHoloMaskIds = (artId: string): string[] => customAssets.filter((a) => a.kind === 'holo_mask' && a.name === artId).map((a) => a.id);
/** Micro-embossed foil plate asset for a displayed art id (stored under holo_mask with __emboss suffix). */
export function getHoloEmbossUrl(artId: string): string | undefined {
  if (!artId) return undefined;
  const keys = isGoldHoloId(artId) ? [artId + '__emboss', artId.slice(0, -5) + '__emboss'] : [artId + '__emboss'];
  for (const key of keys) {
    let best: CustomAssetItem | undefined;
    for (const a of customAssets) if (a.kind === 'holo_mask' && a.name === key && (!best || (a.createdAt ?? 0) >= (best.createdAt ?? 0))) best = a;
    if (best?.url) return new URL(best.url, typeof document !== 'undefined' ? document.baseURI : 'http://localhost/').href;
  }
  return undefined;
}
export const getSavedHoloEmbossIds = (artId: string): string[] => customAssets.filter((a) => a.kind === 'holo_mask' && a.name === artId + '__emboss').map((a) => a.id);
/** Emboss Studio extras, stored as holo_mask assets (no Worker change): eraser mask image named artId + '__ex', and a
 *  marker named artId + '__eo_' + flip + style chars holding the Flip Direction flag + generator settings (for Copy Style). */
export interface EmbossExtra { flip: boolean; opts: string; eraseUrl?: string }
const absUrl = (u: string) => new URL(u, typeof document !== 'undefined' ? document.baseURI : 'http://localhost/').href;
const embossKeys = (artId: string) => isGoldHoloId(artId) ? [artId, artId.slice(0, -5)] : [artId];
export function getEmbossExtra(artId: string): EmbossExtra {
  const out: EmbossExtra = { flip: false, opts: '' };
  if (!artId) return out;
  for (const key of embossKeys(artId)) {
    let eo: CustomAssetItem | undefined, ex: CustomAssetItem | undefined;
    for (const a of customAssets) {
      if (a.kind !== 'holo_mask') continue;
      if (a.name.startsWith(key + '__eo_') && (!eo || (a.createdAt ?? 0) >= (eo.createdAt ?? 0))) eo = a;
      if (a.name === key + '__ex' && (!ex || (a.createdAt ?? 0) >= (ex.createdAt ?? 0))) ex = a;
    }
    if (!eo && !ex) continue;
    if (eo) { out.flip = eo.name[key.length + 5] === '1'; out.opts = eo.name.slice(key.length + 6); }
    if (ex?.url) out.eraseUrl = absUrl(ex.url);
    break;
  }
  return out;
}
/** Ids of a card's own extras (not the gold fallback), for overwrite / removal. */
export const getEmbossExtraIds = (artId: string, part: 'eo' | 'ex'): string[] =>
  customAssets.filter((a) => a.kind === 'holo_mask' && (part === 'ex' ? a.name === artId + '__ex' : a.name.startsWith(artId + '__eo_'))).map((a) => a.id);
export const embossExtraName = (artId: string, flip: boolean, opts: string): string => (artId + '__eo_' + (flip ? '1' : '0') + opts).slice(0, 48);
/** Border Foil mask + color, stored as a holo_mask asset named `<artId>__frame__<hex>` (no Worker change; name max 48 chars). */
const framePrefix = (artId: string) => artId + '__frame__';
export function getSavedFrameFoil(artId: string): { ids: string[]; maskUrl: string; color: string; darkText: boolean } | undefined {
  if (!artId) return undefined;
  for (const key of isGoldHoloId(artId) ? [artId, artId.slice(0, -5)] : [artId]) {
    const pre = framePrefix(key);
    const mine = customAssets.filter((a) => a.kind === 'holo_mask' && a.name.startsWith(pre) && /^(?:[0-9a-f]{6}k?|none)$/i.test(a.name.slice(pre.length)));
    const best = mine.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))[0];
    if (best?.url) {
      const suf = best.name.slice(pre.length).toLowerCase();
      return { ids: mine.map((a) => a.id), maskUrl: new URL(best.url, typeof document !== 'undefined' ? document.baseURI : 'http://localhost/').href, color: suf === 'none' ? 'none' : '#' + suf.slice(0, 6), darkText: suf.endsWith('k') };
    }
  }
  return undefined;
}
// Trailing "k" = Black Text mode; names without it (all existing saves) stay White Text.
export const frameFoilName = (artId: string, color: string, darkText = false) => framePrefix(artId) + (color === 'none' ? 'none' : color.replace('#', '').toLowerCase() + (darkText ? 'k' : ''));
/** Named mask templates, stored as holo_mask assets named `template__mask__<Name>` / BT template__border__<Name> BT (name max 48 chars). */
export const maskTemplateName = (kind: 'mask' | 'border', name: string) => 'template__' + kind + '__' + name;
export function getMaskTemplates(kind: 'mask' | 'border'): Array<{ id: string; name: string; url: string }> {
  const pre = maskTemplateName(kind, '');
  return customAssets
    .filter((a) => a.kind === 'holo_mask' && a.name.startsWith(pre) && a.url)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((a) => ({ id: a.id, name: a.name.slice(pre.length), url: new URL(a.url, typeof document !== 'undefined' ? document.baseURI : 'http://localhost/').href }));
}

export const customAssetUrl = (id?: string): string | undefined => (id ? customById.get(id)?.url : undefined);
/** Readable labels for full-art Extra Summon illustrations named by character. */
const SUMMON_ALT_NAMES: Record<string, string> = {
  'sakura-haruno': 'Sakura Haruno', tayuya: 'Tayuya', 'rock-lee': 'Rock Lee', tenten: 'Tenten', temari: 'Temari', 'neji-hyuga': 'Neji Hyuga',
  kankuro: 'Kankuro', sasori: 'Sasori', gamabunta: 'Gamabunta', 'tsunade-jiraiya': 'Tsunade & Jiraiya', 'hinata-hyuga': 'Hinata Hyuga',
  'minato-namikaze': 'Minato Namikaze', konan: 'Konan', 'naruto-ninetails': 'Naruto (Nine-Tails)', 'itachi-uchiha': 'Itachi Uchiha',
  'sasuke-kirin': 'Sasuke (Kirin)', 'gaara-sand': 'Gaara', 'team-7': 'Team 7',
  'SAMPLE-19': 'Naruto Uzumaki (Rasengan)', 'SAMPLE-20': 'Sasuke Curse Mark State 2', 'SAMPLE-21': 'Gaara (Sand)', 'SAMPLE-22': 'Naruto (Shadow Clone)',
  'SAMPLE-23': 'Sasuke (Curse Mark)', 'SAMPLE-24': 'Shikamaru Nara', 'SAMPLE-25': 'Deidara',
};
export const assetDisplayName = (id: string): string => customCardById.get(id)?.name ?? customById.get(id)?.name ?? SUMMON_ALT_NAMES[id] ?? id;

export const ART = import.meta.glob<string>('../../../data/assets/**/*.webp', { eager: true, query: '?url', import: 'default' });
/** Admin-only unreleased preview cards for private holo/render testing (never in cards.json or decks). */
const UNRELEASED_ART: Record<string, string> = {
  'UNRELEASED-SASUKE': import.meta.env.BASE_URL + 'assets/unreleased/UNRELEASED-SASUKE.jpg',
  'UNRELEASED-KONAN': import.meta.env.BASE_URL + 'assets/unreleased/UNRELEASED-KONAN.jpg?v=2',
  'UNRELEASED-SASORI': import.meta.env.BASE_URL + 'assets/unreleased/UNRELEASED-SASORI.jpg',
  'UNRELEASED-ITACHI': import.meta.env.BASE_URL + 'assets/unreleased/UNRELEASED-ITACHI.jpg',
  'UNRELEASED-NARUTO': import.meta.env.BASE_URL + 'assets/unreleased/UNRELEASED-NARUTO.jpg',
  'UNRELEASED-HINATA': import.meta.env.BASE_URL + 'assets/unreleased/UNRELEASED-HINATA.jpg',
};
const baseChar = requireCard('N-003');
export interface UnreleasedOverrideMeta {
  t?: CardData['type'];
  c?: 'red' | 'blue' | 'green';
  r?: string;
  d?: number | null;
  p?: number | null;
  h?: number | null;
  fx?: string;
}

export function resolveUnreleasedCard(card: CardData): CardData {
  if (!card.id.startsWith('UNRELEASED-')) return card;
  const ov = getCardOverride(card.id);
  if (!ov) return card;
  let meta: UnreleasedOverrideMeta = {};
  if (ov.notes && ov.notes.trim().startsWith('{')) {
    try { meta = JSON.parse(ov.notes) as UnreleasedOverrideMeta; } catch { /* ignore plain notes */ }
  }
  const traits = ov.subtitle ? ov.subtitle.split(/[·,]/).map((s: string) => s.trim()).filter(Boolean) : card.traits;
  const type = meta.t ?? card.type;
  const fx = typeof meta.fx === 'string' ? meta.fx.trim() : undefined;
  const skills = fx !== undefined
    ? (fx ? [{ labels: [], text: { en: fx, fr: null, ja: null } }] : [])
    : card.skills;
  return {
    ...card,
    type,
    color: meta.c ?? card.color,
    rarity: meta.r ?? card.rarity,
    name: { ...card.name, en: ov.displayName || card.name.en },
    traits,
    stats: {
      damage: meta.d !== undefined ? meta.d : card.stats.damage,
      power: meta.p !== undefined ? meta.p : card.stats.power,
      health: type === 'leader' ? null : (meta.h !== undefined ? meta.h : card.stats.health),
      life: type === 'leader' ? (meta.h !== undefined ? meta.h : (card.stats.life ?? 20)) : null,
    },
    skills,
  };
}

export const UNRELEASED_CARDS: CardData[] = [
  {
    ...baseChar,
    id: 'UNRELEASED-SASUKE', type: 'character', color: 'blue', rarity: 'SR',
    name: { en: 'Sasuke Uchiha', fr: null, ja: null },
    stats: { power: 6, damage: 3, health: 6, life: null },
    traits: ['Lightning', 'Uchiha Clan'], keywords: [], skills: [], support: null, art: '',
  },
  {
    ...baseChar,
    id: 'UNRELEASED-KONAN', type: 'character', color: 'green', rarity: 'L',
    name: { en: 'Konan', fr: null, ja: null },
    stats: { power: 6, damage: 3, health: 6, life: null },
    traits: ['Special', 'Akatsuki'], keywords: [], skills: [], support: null, art: '',
  },
  {
    ...baseChar,
    id: 'UNRELEASED-SASORI', type: 'character', color: 'red', rarity: 'L',
    name: { en: 'Sasori', fr: null, ja: null },
    stats: { power: 6, damage: 3, health: 6, life: null },
    traits: ['Special', 'Akatsuki'], keywords: [], skills: [], support: null, art: '',
  },
  {
    ...baseChar,
    id: 'UNRELEASED-ITACHI', type: 'character', color: 'red', rarity: 'L',
    name: { en: 'Itachi Uchiha', fr: null, ja: null },
    stats: { power: 6, damage: 3, health: 6, life: null },
    traits: ['Illusion', 'Uchiha Clan', 'Akatsuki'], keywords: [], skills: [], support: null, art: '',
  },
  {
    ...baseChar,
    id: 'UNRELEASED-NARUTO', type: 'character', color: 'red', rarity: 'L',
    name: { en: 'Naruto Uzumaki', fr: null, ja: null },
    stats: { power: 6, damage: 3, health: 6, life: null },
    traits: ['Special', 'Hidden Leaf Village'], keywords: [], skills: [], support: null, art: '',
  },
  {
    ...baseChar,
    id: 'UNRELEASED-HINATA', type: 'character', color: 'blue', rarity: 'L',
    name: { en: 'Hinata Hyuga', fr: null, ja: null },
    stats: { power: 6, damage: 3, health: 6, life: null },
    traits: ['Taijutsu', 'Hidden Leaf Village'], keywords: [], skills: [], support: null, art: '',
  },
];
/** Jump Festa 2027 HQ card scans, keyed by their independent -JF27 art IDs. */
export const JF27_ART: Record<string, string> = {
  'N-003-JF27': jfN003,
  'N-014-JF27': jfN014,
  'N-005-JF27': jfN005,
  'N-022-JF27': jfN022,
  'N-009-JF27': jfN009,
  'N-016-JF27': jfN016,
  'N-011-JF27': jfN011,
  'N-019-JF27': jfN019,
  'N-021-JF27': jfN021,
  'N-020-JF27': jfN020,
};
export const rulesetArtId = (cardId: string, ruleset: Ruleset = 'gencon26'): string =>
  ruleset === 'jumpfesta27' && JUMP_FESTA_27_SCAN_SET.has(cardId) ? cardId + '-JF27' : cardId;

export const artOf = (id: string) => {
  const ovArt = getCardOverride(id)?.artUrl;
  if (ovArt) return ovArt;
  if (JF27_ART[id]) return JF27_ART[id];
  if (id === 'ST03-001') return gaaraBaseArt; // Base Gaara Leader (open to everyone, no referrals)
  if (id === 'ST03-001-GOLD') return LEADER_ALT_ART['ST03-001-ALT'];
  if (isGoldHoloId(id)) id = id.slice(0, -5); // Gold Holo Leaders reuse the Alt Art Leader image
  if (UNRELEASED_ART[id]) return UNRELEASED_ART[id];
  const custom = customCardById.get(id)?.imageUrl ?? customById.get(id)?.url;
  if (custom) return custom;
  const a = getCard(id)?.art;
  if (a) return ART['../../../data/' + a];
  // Super Alt Art Custom Leaders are Protected Artist Cards served from D1; until config loads, show the standard Alt Art.
  return LEADER_ALT_ART[id] ?? LEADER_ALT_ART[CUSTOM_FALLBACK[id]];
};
const CUSTOM_FALLBACK: Record<string, string> = { 'ST01-001-CUSTOM': 'ST01-001', 'ST02-001-CUSTOM': 'ST02-001', 'ST03-001-CUSTOM': 'ST03-001-ALT' };
/** Starter Deck Leader Alt Arts (ST01-001 Naruto, ST02-001 Sasuke, ST03-001-ALT Gaara): cosmetics only, not cards in cards.json. */
const LEADER_ALT_ART: Record<string, string | undefined> = {
  'ST01-001': ART['../../../data/assets/leader-alt-arts/ST01-001.webp'],
  'ST02-001': ART['../../../data/assets/leader-alt-arts/ST02-001.webp'],
  'ST03-001-ALT': ART['../../../data/assets/cards/ST03-001.webp'],
};
export const skinColor = (base: string) => getCard(base)?.color ?? 'red';
export const artPath = (p: string) => ART['../../../data/' + p];
/** Summon alt arts that live outside cards.json (SAMPLE-19..25); the card-backed alts are looked up via artOf. */
export const SUMMON_ALTS = Object.keys(ART).filter((k) => k.includes('/summon-alt-arts/') && !getCard(k.split('/').pop()!.replace('.webp', '')))
  .map((k) => k.split('/').pop()!.replace('.webp', '')).sort();

export interface Cosmetics { summon: string; chakra: string; sleeve?: string; deckCovers?: Record<string, string>; cardSkins?: Record<string, string>; playmat?: string; byDeck?: Record<string, DeckCosmetics> }
/** Per-deck cosmetic overrides; a missing field falls back to the legacy global value, then the default. */
export interface DeckCosmetics { summon?: string; chakra?: string; sleeve?: string; playmat?: string; cardSkins?: Record<string, string> }
const KEY = 'naruto_tcg_cosmetics_v1';
export const DEFAULT_COSMETICS: Cosmetics = { summon: 'S-001', chakra: 'C-001', sleeve: 'none', deckCovers: {}, cardSkins: {}, playmat: 'leaf' };
const isValidSleeveId = (id?: string) => id === 'none' || (!!id && (SLEEVES.some((s) => s.id === id) || id.startsWith('asset_')));
export function loadCosmetics(): Cosmetics {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Cosmetics;
    // Unset or unknown sleeves become 'none' (official card backs); per-deck picks fall back to the global value.
    if (saved.byDeck) saved.byDeck = Object.fromEntries(Object.entries(saved.byDeck).map(([k, d]) => [k, { ...d,
      sleeve: d.sleeve !== undefined && !isValidSleeveId(d.sleeve) ? undefined : d.sleeve,
      playmat: d.playmat !== undefined && !PLAYMATS.some((m) => m.id === d.playmat) ? undefined : d.playmat }]));
    const raw = { ...DEFAULT_COSMETICS, ...saved, sleeve: isValidSleeveId(saved.sleeve) ? saved.sleeve : 'none' } as Cosmetics;
    const cleanSkins: Record<string, string> = {};
    // Registered Alt Arts (asset_ ids) load from the server after this runs, so keep them; a deleted one falls back to base art in cardArtFor.
    for (const [k, v] of Object.entries(raw.cardSkins ?? {})) if (CARD_SKIN_OPTIONS[k]?.includes(v) || v.startsWith('asset_')) cleanSkins[k] = v;
    return { ...raw, cardSkins: cleanSkins, playmat: PLAYMATS.some((m) => m.id === raw.playmat) ? raw.playmat : 'leaf' };
  } catch { return DEFAULT_COSMETICS; }
}
export function saveCosmetics(c: Cosmetics) { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* private mode */ } }
/** Cosmetics resolved for one deck (flat Cosmetics shape so existing render helpers keep working). */
export function deckCosmetics(deckKey: string, c: Cosmetics): Cosmetics {
  const d = c.byDeck?.[deckKey];
  if (!d) return c;
  const own = Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined));
  return { ...c, ...own };
}
export const setDeckCosmetics = (c: Cosmetics, deckKey: string, patch: DeckCosmetics): Cosmetics =>
  ({ ...c, byDeck: { ...c.byDeck, [deckKey]: { ...c.byDeck?.[deckKey], ...patch } } });

/** True when id is a full-art Deck Cover artwork (built-in alt art or admin-uploaded summon asset); the 3 card-backed Summon cards are not covers. */
export const isSummonCover = (id?: string): boolean =>
  !!id && (SUMMON_ALTS.includes(id) || customById.get(id)?.kind === 'summon');
/** Per-deck cover: always a full-art Extra Summon option. A chosen full-art cover wins; otherwise (none chosen, or a legacy card cover incl. S-001/PCC0-S-001/SP-001) a Leader-matched default. */
export const getCustomCovers = () => customAssets.filter((a) => a.kind === 'cover');
export const deckCoverArt = (deckKey: string, leaderId: string, c: Cosmetics) => {
  const customCover = c.deckCovers?.[deckKey];
  if (customCover && customById.get(customCover)?.kind === 'cover') return customById.get(customCover)!.url;
  const id = c.deckCovers?.[deckKey];
  if (isSummonCover(id)) return summonArt(id!);
  const base = LEADER_ALT_BASE[leaderId] ?? leaderId;
  return summonArt(base === 'N-001' ? 'naruto-ninetails' : base === 'N-012' ? 'sasuke-kirin' : base === 'ST03-001' ? 'gaara-sand' : 'team-7');
};
/** Base Leader id for a Leader Alt Art cover (ST01-001 -> N-001), used for holo color. */
export const LEADER_ALT_BASE: Record<string, string> = { 'ST01-001': 'N-001', 'ST02-001': 'N-012', 'ST03-001-ALT': 'ST03-001', 'ST02-001-CUSTOM': 'N-012', 'ST01-001-CUSTOM': 'N-001', 'ST03-001-CUSTOM': 'ST03-001' };
export const summonArt = (id: string) => customCardById.get(id)?.imageUrl ?? customAssetUrl(id) ?? artOf(id) ?? artPath('assets/summon-alt-arts/' + id + '.webp');
/** Official card sleeve designs (ui/public/sleeves). */
export const SLEEVES = ['naruto', 'jiraiya', 'sakura', 'shikamaru', 'deidara', 'orochimaru'].map((id) => ({ id, name: id[0].toUpperCase() + id.slice(1), src: import.meta.env.BASE_URL + 'sleeves/' + id + '.webp' }));
export const getAllSleeves = () => [
  { id: 'none', name: 'None (Official Backs)', src: CARD_BACKS.character },
  ...SLEEVES,
  ...customAssets.filter((a) => a.kind === 'sleeve').map((a) => ({ id: a.id, name: a.name, src: a.url, access: a.access })),
];
/** True when a real sleeve is equipped ('none', unset or unknown ids mean no sleeve). */
export const hasSleeve = (id?: string) => !!id && id !== 'none' && getAllSleeves().some((s) => s.id === id);
/** Equipped sleeve art; no sleeve or unknown id shows the official Character back. */
export const sleeveArt = (id?: string) => (hasSleeve(id) ? getAllSleeves().find((s) => s.id === id)! : getAllSleeves()[0]).src;
export const sleeveName = (id?: string) => (hasSleeve(id) ? getAllSleeves().find((s) => s.id === id)! : getAllSleeves()[0]).name;

/** Official Naruto Card Game backs (ui/public/card-backs), shown whenever no sleeve is attached. */
export type CardBackKind = 'leader' | 'character' | 'chakra' | 'summon';
export const CARD_BACKS: Record<CardBackKind, string> = Object.fromEntries(
  ['leader', 'character', 'chakra', 'summon'].map((k) => [k, import.meta.env.BASE_URL + 'card-backs/' + k + '.webp']),
) as Record<CardBackKind, string>;
/** Back art for a card type: Main Deck (character) cards wear the equipped sleeve; otherwise the official back for that type. */
export const cardBackArt = (kind: CardBackKind, sleeveId?: string) => (kind === 'character' && hasSleeve(sleeveId) ? sleeveArt(sleeveId) : CARD_BACKS[kind]);

/** True same-card Character alt-art & Manga Alt Art variants only (never cross-mapped onto EX or Support cards). */
export const CARD_SKIN_OPTIONS: Record<string, string[]> = {
  'SAMPLE-12': ['SAMPLE-8', 'SAMPLE-4'],
  'SAMPLE-11': ['SAMPLE-7', 'SAMPLE-3'],
  'N-001': ['ST01-001', 'ST01-001-GOLD', 'ST01-001-CUSTOM'],
  'N-012': ['ST02-001', 'ST02-001-GOLD', 'ST02-001-CUSTOM'],
  'ST03-001': ['ST03-001-ALT', 'ST03-001-GOLD', 'ST03-001-CUSTOM'],
};
/** Referral-locked Leader Alt Arts (ST01-001 Naruto, ST02-001 Sasuke). Character SAMPLE-* skins are never locked. */
export const ALT_LEADER_SKINS = ['ST01-001', 'ST02-001'];
/** 5-referral Gold Holo Leader variants (+ dev-only Gold Gaara). */
export const GOLD_LEADER_SKINS = new Set(['ST01-001-GOLD', 'ST02-001-GOLD', 'ST03-001-GOLD']);
export const isGoldHoloId = (id?: string): boolean => !!id && GOLD_LEADER_SKINS.has(id);
/** Dev/admin-only Leader variants (never shown or unlockable for regular accounts). */
/** Dev-only Custom Alt Art Leaders (own Custom tab). */
export const CUSTOM_ALT_LEADER_SKINS = new Set(['ST01-001-CUSTOM', 'ST02-001-CUSTOM', 'ST03-001-CUSTOM']);
/** Online Win Reward Custom Leaders, unlocked by 5 Online PvP wins with a Red / Blue deck. */
export const WIN_REWARD_LEADER_SKINS = new Set(['ST01-001-CUSTOM', 'ST02-001-CUSTOM']);
/** Admin-only skins: Gold Gaara + Custom Gaara (Custom Naruto / Sasuke are Online Win Rewards). */
export const DEV_ONLY_SKINS = new Set(['ST03-001-GOLD', 'ST03-001-CUSTOM']);
export const isDevOnlySkin = (id?: string): boolean => !!id && DEV_ONLY_SKINS.has(id);
/** Copy of cosmetics with dev-only skins stripped for non-admin accounts. */
export function withoutDevSkins(c: Cosmetics): Cosmetics {
  const strip = (skins?: Record<string, string>) => {
    if (!skins || !Object.values(skins).some(isDevOnlySkin)) return skins;
    return Object.fromEntries(Object.entries(skins).filter(([, v]) => !isDevOnlySkin(v)));
  };
  const cardSkins = strip(c.cardSkins);
  let byDeck = c.byDeck;
  if (byDeck && Object.values(byDeck).some((d) => strip(d.cardSkins) !== d.cardSkins))
    byDeck = Object.fromEntries(Object.entries(byDeck).map(([k, d]) => [k, { ...d, cardSkins: strip(d.cardSkins) }]));
  return cardSkins === c.cardSkins && byDeck === c.byDeck ? c : { ...c, cardSkins, byDeck };
}
/** Copy of cosmetics with locked Leader Alt Art skins unequipped (global + every per-deck entry). Returns the same object when nothing is locked. */
export function withoutAltLeaders(c: Cosmetics): Cosmetics {
  const strip = (skins?: Record<string, string>) => {
    if (!skins || !Object.values(skins).some((v) => ALT_LEADER_SKINS.includes(v))) return skins;
    return Object.fromEntries(Object.entries(skins).filter(([, v]) => !ALT_LEADER_SKINS.includes(v)));
  };
  const cardSkins = strip(c.cardSkins);
  let byDeck = c.byDeck;
  if (byDeck && Object.values(byDeck).some((d) => strip(d.cardSkins) !== d.cardSkins))
    byDeck = Object.fromEntries(Object.entries(byDeck).map(([k, d]) => [k, { ...d, cardSkins: strip(d.cardSkins) }]));
  return cardSkins === c.cardSkins && byDeck === c.byDeck ? c : { ...c, cardSkins, byDeck };
}
/** Copy of cosmetics with Gold Holo Leader skins swapped for the Alt Art Leader (keepAlt) or removed (Default). Saved picks are untouched. */
export function withoutGoldLeaders(c: Cosmetics, keepAlt: boolean): Cosmetics {
  const fix = (skins?: Record<string, string>) => {
    if (!skins || !Object.values(skins).some(isGoldHoloId)) return skins;
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(skins)) { if (!isGoldHoloId(v)) out[k] = v; else if (keepAlt) out[k] = v.slice(0, -5); }
    return out;
  };
  const cardSkins = fix(c.cardSkins);
  let byDeck = c.byDeck;
  if (byDeck && Object.values(byDeck).some((d) => fix(d.cardSkins) !== d.cardSkins))
    byDeck = Object.fromEntries(Object.entries(byDeck).map(([k, d]) => [k, { ...d, cardSkins: fix(d.cardSkins) }]));
  return cardSkins === c.cardSkins && byDeck === c.byDeck ? c : { ...c, cardSkins, byDeck };
}
/** Copy of cosmetics with un-earned Online Win Reward Custom Leaders (ST01-001-CUSTOM / ST02-001-CUSTOM) unequipped. */
export function withoutLockedCustomLeaders(c: Cosmetics, keepNaruto: boolean, keepSasuke: boolean): Cosmetics {
  const locked = (v: string) => (v === 'ST01-001-CUSTOM' && !keepNaruto) || (v === 'ST02-001-CUSTOM' && !keepSasuke);
  const strip = (skins?: Record<string, string>) => {
    if (!skins || !Object.values(skins).some(locked)) return skins;
    return Object.fromEntries(Object.entries(skins).filter(([, v]) => !locked(v)));
  };
  const cardSkins = strip(c.cardSkins);
  let byDeck = c.byDeck;
  if (byDeck && Object.values(byDeck).some((d) => strip(d.cardSkins) !== d.cardSkins))
    byDeck = Object.fromEntries(Object.entries(byDeck).map(([k, d]) => [k, { ...d, cardSkins: strip(d.cardSkins) }]));
  return cardSkins === c.cardSkins && byDeck === c.byDeck ? c : { ...c, cardSkins, byDeck };
}
export const cardDisplayId = (cardId: string, c: Cosmetics, ruleset: Ruleset = 'gencon26') => c.cardSkins?.[cardId] ?? rulesetArtId(cardId, ruleset);
export const cardArtFor = (cardId: string, c: Cosmetics, ruleset: Ruleset = 'gencon26') => {
  const shown = cardDisplayId(cardId, c, ruleset);
  // A deleted registered Alt Art falls back to the base card art.
  return artOf(shown) ?? (shown.startsWith('asset_') ? artOf(rulesetArtId(cardId, ruleset)) : undefined) ?? artOf(cardId);
};
/** Equipped Leader Alt Art skin for a Leader id (null when Default or not a Leader with skins). */
export const leaderSkin = (leaderId: string, c: Cosmetics) => (getCard(leaderId)?.type === 'leader' && c.cardSkins?.[leaderId]) || null;

/** Battlefield playmats (pure CSS surfaces; styles live in styles.css under [data-playmat]). */
export const PLAYMATS = [
  { id: 'leaf', name: 'Standard', sub: 'Default battlefield' },
];

/** Rainbow Rare holo choice. The server gloss whitelist rejects new keys, so it is saved as a tiny holo_mask marker asset named artId + '__rainbow' (no Worker change). */
export const getRainbowRareIds = (artId: string): string[] => customAssets.filter((a) => a.kind === 'holo_mask' && a.name === artId + '__rainbow').map((a) => a.id);
export const hasRainbowRare = (artId: string): boolean => { const dev = getDevGloss(artId); return dev !== undefined ? dev === 'rainbow-rare' : !!artId && getRainbowRareIds(artId).length > 0; };
/** Cosmos Holo choice. Stored like Rainbow Rare as a holo_mask marker named artId + '__cosmos' (server gloss whitelist rejects new keys). */
export const getCosmosHoloIds = (artId: string): string[] => customAssets.filter((a) => a.kind === 'holo_mask' && a.name === artId + '__cosmos').map((a) => a.id);
export const hasCosmosHolo = (artId: string): boolean => { const dev = getDevGloss(artId); return dev !== undefined ? dev === 'cosmos-holo' : !!artId && getCosmosHoloIds(artId).length > 0; };
export const RAINBOW_MARKER_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

/** Per-artwork cut-in crop, stored as a holo_mask marker asset named `<artId>__ci__<x>_<y>_<zoom>` (no Worker change; name max 48 chars). */
export interface CutInCrop { x: number; y: number; zoom: number }
export const CUTIN_DEFAULT: CutInCrop = { x: 50, y: 22, zoom: 100 };
const CI_RE = /^(.+)__ci(img)?__(\d{1,3})_(\d{1,3})_(\d{1,3})$/;
const cutInRecords = (artId: string) => customAssets.filter((a) => a.kind === 'holo_mask' && CI_RE.exec(a.name)?.[1] === artId);
export const getSavedCutInIds = (artId: string): string[] => cutInRecords(artId).map((a) => a.id);
export const hasCutInImage = (artId: string): boolean => cutInRecords(artId).some((a) => a.name.includes('__ciimg__'));
export const cutInName = (artId: string, c: CutInCrop, customImage = false) => `${artId}__ci${customImage ? 'img' : ''}__${Math.round(c.x)}_${Math.round(c.y)}_${Math.round(c.zoom)}`;
export function getCutInCrop(artId: string): (CutInCrop & { imageUrl?: string }) | null {
  if (!artId) return null;
  const keys = [artId, ...(isGoldHoloId(artId) ? [artId.slice(0, -5)] : []), ...(artId.endsWith('-JF27') ? [artId.slice(0, -5)] : [])];
  for (const key of keys) {
    const best = cutInRecords(key).sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))[0];
    if (best) {
      const m = CI_RE.exec(best.name)!;
      return { x: +m[3], y: +m[4], zoom: +m[5], ...(m[2] && best.url ? { imageUrl: new URL(best.url, typeof document !== 'undefined' ? document.baseURI : 'http://localhost/').href } : {}) };
    }
  }
  return null;
}
/** Framing shared by the in-game cut-in and the Admin preview (CSS vars read by .cutin img). */
export const cutInCropStyle = (c: CutInCrop | null): React.CSSProperties | undefined =>
  c ? ({ '--ci-x': c.x + '%', '--ci-y': c.y + '%', '--ci-z': c.zoom / 100, objectPosition: c.x + '% ' + c.y + '%' } as React.CSSProperties) : undefined;

/** Registered Alt Arts: admin-uploaded card images stored as holo_mask assets named `alt__<baseCardId>__<label>~<rand>` (no Worker change).
 *  The asset id (asset_<12-hex>) is the skin/art id; it maps only to the one base card encoded in its name. */
export interface AltArt { id: string; baseId: string; label: string; url: string }
const ALT_RE = /^alt__(.+?)__(.*?)(?:~[a-z0-9]{4})?$/;
export function getAltArts(): AltArt[] {
  return customAssets.filter((a) => a.kind === 'holo_mask' && a.name.startsWith('alt__') && a.url).flatMap((a) => {
    const m = ALT_RE.exec(a.name);
    return m && getCard(m[1]) ? [{ id: a.id, baseId: m[1], label: m[2] || 'Alt Art', url: new URL(a.url, typeof document !== 'undefined' ? document.baseURI : 'http://localhost/').href }] : [];
  });
}
export const getAltArt = (id?: string): AltArt | undefined => (id?.startsWith('asset_') ? getAltArts().find((a) => a.id === id) : undefined);
export function altArtName(baseId: string, label: string): string {
  const clean = (label.trim() || 'Alt Art').replace(/[_~]+/g, ' ').trim().slice(0, Math.max(1, 48 - 5 - baseId.length - 2 - 5));
  return `alt__${baseId}__${clean}~${Math.random().toString(36).slice(2, 6).padEnd(4, '0')}`;
}
const STATIC_SKINS: Record<string, string[]> = Object.fromEntries(Object.entries(CARD_SKIN_OPTIONS).map(([k, v]) => [k, [...v]]));
/** Mirror registered Alt Arts into CARD_SKIN_OPTIONS so every skin/gallery/studio list picks them up. */
function syncAltArtSkins(): void {
  for (const k of Object.keys(CARD_SKIN_OPTIONS)) { if (STATIC_SKINS[k]) CARD_SKIN_OPTIONS[k] = [...STATIC_SKINS[k]]; else delete CARD_SKIN_OPTIONS[k]; }
  for (const a of getAltArts()) (CARD_SKIN_OPTIONS[a.baseId] ??= []).push(a.id);
}
