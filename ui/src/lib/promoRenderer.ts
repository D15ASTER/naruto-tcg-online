import { CARDS, getCard, getCardForRuleset, JUMP_FESTA_27_SCAN_IDS, type CardData } from '../../../data/cards';
import {
  artOf,
  CARD_SKIN_OPTIONS,
  getHoloEmbossUrl,
  getHoloGlossOverride,
  getHoloMaskUrl,
  getSavedFrameFoil,
  hasRainbowRare,
  isGoldHoloId,
  UNRELEASED_CARDS,
  type CustomCardItem,
} from './art';
import { buildUnifiedEmboss } from './embossEdgeStroke';
import { CHROME_STORAGE_TO_COLORWAY, resolveHoloRarity } from '../components/NarutoHoloCard';
import { drawPromoBackground, STAGE_H, STAGE_W, type PromoTemplateId } from './promoTemplates';

export type PromoFontWeight = 300 | 400 | 800;

interface PromoItemBase {
  id: string;
  label: string;
  x: number; // center X in 1080x1350 stage space
  y: number; // center Y in 1080x1350 stage space
  width: number;
  height: number;
  rotation: number; // degrees
  lockedTo?: string | null; // symmetric 2-item pair partner ID
  tiltY?: number; // non-card items: 3D left/right tilt (follows linked card)
  tiltX?: number; // non-card items: 3D up/down tilt (follows linked card)
}

export interface PromoCardItem extends PromoItemBase {
  kind: 'card';
  cardKey: string;
  foilTiltX: number; // -1..1
  foilTiltY: number; // -1..1
  showFoil: boolean;
  tiltY: number; // -30..30 deg, 3D left/right perspective
  tiltX: number; // -25..25 deg, 3D up/down perspective
}

export interface PromoCaptionItem extends PromoItemBase {
  kind: 'caption';
  topText: string;
  highlightText: string;
  accentText: string;
  accentColor: string;
  fontWeight: PromoFontWeight;
  fontSize: number;
}

export interface PromoTextItem extends PromoItemBase {
  kind: 'text';
  text: string;
  fontWeight: PromoFontWeight;
  fontSize: number;
  color: string;
  letterSpacing: number;
  uppercase: boolean;
}

export interface PromoCtaItem extends PromoItemBase {
  kind: 'cta';
  text: string;
  fontWeight: PromoFontWeight;
  fontSize: number;
  bgColor: string;
  textColor: string;
}

export type PromoItem = PromoCardItem | PromoCaptionItem | PromoTextItem | PromoCtaItem;

export interface PromoDoc {
  templateId: PromoTemplateId;
  items: PromoItem[];
}

export interface PromoCardEntry {
  artId: string;
  card: CardData;
  label: string;
  tag: string;
  artUrl: string;
}

export const CARD_ASPECT = 88 / 63; // official Naruto TCG portrait ratio

/** Full catalog of every card + Alt Art / Custom / Gold Holo / JF27 / Unreleased / Custom card in the game. */
export function getPromoCardCatalog(customCards: CustomCardItem[] = []): PromoCardEntry[] {
  const out = new Map<string, PromoCardEntry>();
  const add = (artId: string, card: CardData, label: string, tag: string) => {
    const url = artOf(artId);
    if (!url || out.has(artId)) return;
    out.set(artId, { artId, card, label, tag, artUrl: url });
  };

  // Put featured Leaders & variants near the top for instant access
  for (const [base, alts] of Object.entries(CARD_SKIN_OPTIONS)) {
    const baseCard = getCard(base);
    if (baseCard) add(base, baseCard, baseCard.name.en || base, baseCard.type === 'leader' ? 'Leader' : 'Base');
    for (const v of alts) {
      const card = getCard(v) ?? baseCard;
      if (!card) continue;
      const tag = v.endsWith('-GOLD')
        ? 'Gold Holo'
        : v.endsWith('-CUSTOM')
          ? 'Custom Alt'
          : v.endsWith('-ALT') || v.startsWith('ST')
            ? 'Alt Art'
            : 'Alt Art';
      add(v, card, card.name.en || base, tag);
    }
  }
  for (const c of CARDS) {
    add(c.id, c, c.name.en || c.id, c.type === 'leader' ? 'Leader' : c.rarity || '');
  }
  for (const id of JUMP_FESTA_27_SCAN_IDS) {
    const card = getCardForRuleset(id, 'jumpfesta27');
    if (card) add(id + '-JF27', card, card.name.en || id, "Jump Festa '27");
  }
  for (const c of UNRELEASED_CARDS) {
    add(c.id, c, c.name.en || c.id, 'Unreleased');
  }
  for (const cc of customCards) {
    const base = getCard(cc.cardType === 'summon' ? 'S-001' : 'C-001');
    if (base) add(cc.id, { ...base, id: cc.id }, cc.name, cc.cardType === 'summon' ? 'Custom Summon' : 'Custom Chakra');
  }
  return [...out.values()];
}

export function createPreset(kind: 'one-card' | 'two-card' | 'three-card'): PromoDoc {
  if (kind === 'one-card') {
    const w = 420;
    const h = Math.round(w * CARD_ASPECT);
    return {
      templateId: 'bg-4-gold-holo-prestige',
      items: [
        {
          id: 'txt-top',
          kind: 'text',
          label: 'Top Headline',
          x: 540,
          y: 196,
          width: 880,
          height: 76,
          rotation: 0,
          text: 'NEW FEATURED CARD',
          fontWeight: 800,
          fontSize: 54,
          color: '#ffffff',
          letterSpacing: 3,
          uppercase: true,
        },
        {
          id: 'card-1',
          kind: 'card',
          label: 'Card 1',
          x: 540,
          y: 546,
          width: w,
          height: h,
          rotation: 0,
          lockedTo: 'cap-1',
          cardKey: 'ST01-001-GOLD',
          foilTiltX: 0.25,
          foilTiltY: -0.2,
          showFoil: true,
          tiltY: 0,
          tiltX: 0,
        },
        {
          id: 'cap-1',
          kind: 'caption',
          label: 'Box 1',
          x: 540,
          y: 938,
          width: 560,
          height: 146,
          rotation: 0,
          lockedTo: 'card-1',
          topText: 'Unlock this Gold Holo Leader\nby completing the special event',
          highlightText: 'LIMITED GOLD HOLO',
          accentText: 'NARUTO',
          accentColor: '#ffd86a',
          fontWeight: 400,
          fontSize: 22,
        },
        {
          id: 'cta-1',
          kind: 'cta',
          label: 'CTA Pill',
          x: 540,
          y: 1178,
          width: 430,
          height: 76,
          rotation: 0,
          text: 'narutotcgonline.com',
          fontWeight: 800,
          fontSize: 29,
          bgColor: '#e86a0c',
          textColor: '#ffffff',
        },
      ],
    };
  }

  if (kind === 'three-card') {
    const w = 292;
    const h = Math.round(w * CARD_ASPECT);
    return {
      templateId: 'bg-3-red-vs-blue-duel',
      items: [
        {
          id: 'txt-top',
          kind: 'text',
          label: 'Top Headline',
          x: 540,
          y: 204,
          width: 900,
          height: 78,
          rotation: 0,
          text: 'CHOOSE YOUR LEADER',
          fontWeight: 800,
          fontSize: 54,
          color: '#ffffff',
          letterSpacing: 3,
          uppercase: true,
        },
        {
          id: 'card-1',
          kind: 'card',
          label: 'Card 1',
          x: 214,
          y: 590,
          width: w,
          height: h,
          rotation: -4,
          cardKey: 'ST01-001-CUSTOM',
          foilTiltX: -0.25,
          foilTiltY: -0.15,
          showFoil: true,
          tiltY: 0,
          tiltX: 0,
        },
        {
          id: 'card-2',
          kind: 'card',
          label: 'Card 2',
          x: 540,
          y: 566,
          width: w + 18,
          height: Math.round((w + 18) * CARD_ASPECT),
          rotation: 0,
          cardKey: 'ST02-001-CUSTOM',
          foilTiltX: 0.15,
          foilTiltY: -0.2,
          showFoil: true,
          tiltY: 0,
          tiltX: 0,
        },
        {
          id: 'card-3',
          kind: 'card',
          label: 'Card 3',
          x: 866,
          y: 590,
          width: w,
          height: h,
          rotation: 4,
          cardKey: 'ST03-001-CUSTOM',
          foilTiltX: 0.3,
          foilTiltY: -0.15,
          showFoil: true,
          tiltY: 0,
          tiltX: 0,
        },
        {
          id: 'txt-bot',
          kind: 'text',
          label: 'Bottom Headline',
          x: 540,
          y: 1020,
          width: 820,
          height: 96,
          rotation: 0,
          text: 'PLAY NOW',
          fontWeight: 800,
          fontSize: 80,
          color: '#ffffff',
          letterSpacing: 4,
          uppercase: true,
        },
        {
          id: 'cta-1',
          kind: 'cta',
          label: 'CTA Pill',
          x: 540,
          y: 1152,
          width: 430,
          height: 76,
          rotation: 0,
          text: 'narutotcgonline.com',
          fontWeight: 800,
          fontSize: 29,
          bgColor: '#e86a0c',
          textColor: '#ffffff',
        },
      ],
    };
  }

  // Default: 'two-card' — matches Collin's reference poster with both Card+Box pairs pre-linked
  const w = 392;
  const h = Math.round(w * CARD_ASPECT);
  return {
    templateId: 'bg-2-site-obsidian',
    items: [
      {
        id: 'txt-top',
        kind: 'text',
        label: 'Top Headline',
        x: 540,
        y: 196,
        width: 900,
        height: 76,
        rotation: 0,
        text: 'LIMITED TIME EVENT',
        fontWeight: 800,
        fontSize: 56,
        color: '#ffffff',
        letterSpacing: 3,
        uppercase: true,
      },
      {
        id: 'card-1',
        kind: 'card',
        label: 'Card 1',
        x: 304,
        y: 542,
        width: w,
        height: h,
        rotation: -1.5,
        lockedTo: 'cap-1',
        cardKey: 'ST01-001-CUSTOM',
        foilTiltX: -0.22,
        foilTiltY: -0.18,
        showFoil: true,
        tiltY: 10,
        tiltX: 0,
      },
      {
        id: 'card-2',
        kind: 'card',
        label: 'Card 2',
        x: 776,
        y: 542,
        width: w,
        height: h,
        rotation: 1.5,
        lockedTo: 'cap-2',
        cardKey: 'ST02-001-CUSTOM',
        foilTiltX: 0.22,
        foilTiltY: -0.18,
        showFoil: true,
        tiltY: -10,
        tiltX: 0,
      },
      {
        id: 'cap-1',
        kind: 'caption',
        label: 'Box 1',
        x: 304,
        y: 912,
        width: 416,
        height: 146,
        rotation: -1.5,
        lockedTo: 'card-1',
        tiltY: 10,
        tiltX: 0,
        topText: 'Win 5 Online Matches\nusing Naruto as your Leader',
        highlightText: 'UNLOCK SUPER ALT ART',
        accentText: 'NARUTO',
        accentColor: '#ef4444',
        fontWeight: 400,
        fontSize: 21,
      },
      {
        id: 'cap-2',
        kind: 'caption',
        label: 'Box 2',
        x: 776,
        y: 912,
        width: 416,
        height: 146,
        rotation: 1.5,
        lockedTo: 'card-2',
        tiltY: -10,
        tiltX: 0,
        topText: 'Win 5 Online Matches\nusing Sasuke as your Leader',
        highlightText: 'UNLOCK SUPER ALT ART',
        accentText: 'SASUKE',
        accentColor: '#38bdf8',
        fontWeight: 400,
        fontSize: 21,
      },
      {
        id: 'txt-bot',
        kind: 'text',
        label: 'Bottom Headline',
        x: 540,
        y: 1086,
        width: 820,
        height: 94,
        rotation: 0,
        text: 'PLAY NOW',
        fontWeight: 800,
        fontSize: 80,
        color: '#ffffff',
        letterSpacing: 4,
        uppercase: true,
      },
      {
        id: 'cta-1',
        kind: 'cta',
        label: 'CTA Pill',
        x: 540,
        y: 1196,
        width: 430,
        height: 76,
        rotation: 0,
        text: 'narutotcgonline.com',
        fontWeight: 800,
        fontSize: 29,
        bgColor: '#e86a0c',
        textColor: '#ffffff',
      },
    ],
  };
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

/** Loads an image cleanly via fetch -> blob URL so cross-origin card/mask assets never taint the export canvas. */
async function loadImageSafe(src: string): Promise<HTMLImageElement | null> {
  if (!src) return null;
  let objUrl: string | null = null;
  let target = src;
  if (!src.startsWith('data:') && !src.startsWith('blob:')) {
    try {
      const res = await fetch(src, { mode: 'cors' });
      if (res.ok) {
        objUrl = URL.createObjectURL(await res.blob());
        target = objUrl;
      }
    } catch {
      /* fall back to direct Image load */
    }
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (objUrl) URL.revokeObjectURL(objUrl);
      resolve(img);
    };
    img.onerror = () => {
      if (objUrl) URL.revokeObjectURL(objUrl);
      resolve(null);
    };
    img.src = target;
  });
}

function drawSpacedLine(ctx: CanvasRenderingContext2D, text: string, cx: number, cy: number, spacing: number) {
  if (!spacing) {
    ctx.fillText(text, cx, cy);
    return;
  }
  const chars = [...text];
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + spacing * Math.max(0, chars.length - 1);
  let cur = cx - total / 2;
  const prev = ctx.textAlign;
  ctx.textAlign = 'left';
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], cur, cy);
    cur += widths[i] + spacing;
  }
  ctx.textAlign = prev;
}

const CHROME_TINT: Record<string, [string, string]> = {
  platinum: ['#f8fafc', '#94a3b8'],
  'rose-gold': ['#fbcfe8', '#f59e0b'],
  'crimson-ruby': ['#fb7185', '#dc2626'],
  'rinnegan-violet': ['#d8b4fe', '#7c3aed'],
  'chidori-sapphire': ['#7dd3fc', '#0284c7'],
  'imperial-jade': ['#6ee7b7', '#059669'],
  'obsidian-black': ['#cbd5e1', '#1e293b'],
};

/** Renders a card onto a full-res offscreen canvas with its saved 4-layer Card Studio holo/mask/emboss/border data. */
async function renderCardOffscreen(item: PromoCardItem): Promise<HTMLCanvasElement> {
  const cw = Math.max(120, Math.round(item.width * 1.5)); // 1.5x supersampled for razor-sharp export
  const ch = Math.max(168, Math.round(item.height * 1.5));
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d')!;

  const artId = item.cardKey;
  const artUrl = artOf(artId) ?? '';
  const card = getCard(artId) ?? getCard(artId.replace(/-(GOLD|CUSTOM|ALT|JF27)$/, ''));
  const adminGloss = getHoloGlossOverride(artId);
  const chromeColorway = adminGloss && adminGloss !== 'auto' ? CHROME_STORAGE_TO_COLORWAY[adminGloss] : undefined;
  const isGold = !chromeColorway && (adminGloss === 'gold-holo' || ((!adminGloss || adminGloss === 'auto') && isGoldHoloId(artId)));
  const isRainbow = !chromeColorway && (adminGloss === 'rainbow-rare' || ((!adminGloss || adminGloss === 'auto') && hasRainbowRare(artId)));
  const tier =
    isGold || isRainbow || chromeColorway
      ? 'secret-rare'
      : adminGloss && ['common', 'rare', 'super-rare', 'secret-rare'].includes(adminGloss)
        ? adminGloss
        : resolveHoloRarity(card, artId);

  const maskUrl = item.showFoil ? getHoloMaskUrl(artId) : undefined;
  const embossUrl = item.showFoil ? getHoloEmbossUrl(artId) : undefined;
  const borderFoil = item.showFoil ? getSavedFrameFoil(artId) : undefined;

  // Build unified emboss (pattern + hairline cutout rim) if available
  const unifiedEmbossPromise =
    embossUrl
      ? buildUnifiedEmboss(embossUrl, maskUrl, borderFoil?.maskUrl).catch(() => embossUrl)
      : Promise.resolve(undefined);

  const [artImg, maskImg, borderMaskImg, unifiedUrl] = await Promise.all([
    loadImageSafe(artUrl),
    maskUrl ? loadImageSafe(maskUrl) : Promise.resolve(null),
    borderFoil && borderFoil.color !== 'none' ? loadImageSafe(borderFoil.maskUrl) : Promise.resolve(null),
    unifiedEmbossPromise,
  ]);
  const embossImg = unifiedUrl ? await loadImageSafe(unifiedUrl) : null;

  // Clip everything to official rounded card corners
  const radius = Math.round(cw * 0.046);
  ctx.save();
  roundRect(ctx, 0, 0, cw, ch, radius);
  ctx.clip();

  // Layer 1: Base full-res artwork
  if (artImg) {
    ctx.drawImage(artImg, 0, 0, cw, ch);
  } else {
    ctx.fillStyle = '#181c28';
    ctx.fillRect(0, 0, cw, ch);
  }

  // Layer 2: Holo foil / specular sheen (respecting saved holo mask cutout)
  const foilEnabled = item.showFoil && (isGold || isRainbow || !!chromeColorway || tier !== 'common');
  if (foilEnabled) {
    const px = 0.5 + item.foilTiltX * 0.42;
    const py = 0.5 + item.foilTiltY * 0.42;
    const foil = document.createElement('canvas');
    foil.width = cw;
    foil.height = ch;
    const fctx = foil.getContext('2d')!;

    // Directional prismatic / gold / chrome band driven by tilt angle
    const angle = Math.atan2(py - 0.5, px - 0.5) + Math.PI * 0.25;
    const dx = Math.cos(angle) * cw * 0.85;
    const dy = Math.sin(angle) * ch * 0.85;
    const g = fctx.createLinearGradient(cw * px - dx, ch * py - dy, cw * px + dx, ch * py + dy);

    if (isGold) {
      g.addColorStop(0, 'rgba(180,115,15,0.08)');
      g.addColorStop(0.28, 'rgba(255,214,98,0.28)');
      g.addColorStop(0.46, 'rgba(255,248,200,0.52)');
      g.addColorStop(0.62, 'rgba(232,158,34,0.32)');
      g.addColorStop(1, 'rgba(180,115,15,0.06)');
    } else if (isRainbow) {
      g.addColorStop(0.0, 'rgba(255,80,140,0.26)');
      g.addColorStop(0.22, 'rgba(255,215,70,0.30)');
      g.addColorStop(0.45, 'rgba(70,255,185,0.34)');
      g.addColorStop(0.68, 'rgba(70,185,255,0.34)');
      g.addColorStop(0.88, 'rgba(195,95,255,0.30)');
      g.addColorStop(1.0, 'rgba(255,80,140,0.20)');
    } else if (chromeColorway && CHROME_TINT[chromeColorway]) {
      const [c1, c2] = CHROME_TINT[chromeColorway];
      g.addColorStop(0, 'rgba(255,255,255,0.04)');
      g.addColorStop(0.35, c2 + '55');
      g.addColorStop(0.5, c1 + '99');
      g.addColorStop(0.65, c2 + '55');
      g.addColorStop(1, 'rgba(255,255,255,0.04)');
    } else if (tier === 'secret-rare') {
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.25, 'rgba(255,130,210,0.24)');
      g.addColorStop(0.45, 'rgba(110,235,255,0.32)');
      g.addColorStop(0.58, 'rgba(255,245,180,0.36)');
      g.addColorStop(0.75, 'rgba(160,130,255,0.22)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
    } else if (tier === 'super-rare') {
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.32, 'rgba(140,210,255,0.20)');
      g.addColorStop(0.5, 'rgba(255,255,255,0.34)');
      g.addColorStop(0.68, 'rgba(255,195,120,0.20)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
    } else {
      // rare
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.42, 'rgba(255,255,255,0.14)');
      g.addColorStop(0.5, 'rgba(255,255,255,0.26)');
      g.addColorStop(0.58, 'rgba(255,255,255,0.14)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
    }
    fctx.fillStyle = g;
    fctx.fillRect(0, 0, cw, ch);

    // Focused radial specular glare hotspot
    const glare = fctx.createRadialGradient(cw * px, ch * py, cw * 0.02, cw * px, ch * py, cw * 0.65);
    glare.addColorStop(0, isGold ? 'rgba(255,246,195,0.36)' : 'rgba(255,255,255,0.28)');
    glare.addColorStop(0.5, 'rgba(255,255,255,0.06)');
    glare.addColorStop(1, 'rgba(255,255,255,0)');
    fctx.fillStyle = glare;
    fctx.fillRect(0, 0, cw, ch);

    // Mask out excluded character region so foreground art stays clean/matte
    if (maskImg) {
      fctx.globalCompositeOperation = 'destination-in';
      fctx.drawImage(maskImg, 0, 0, cw, ch);
    }

    ctx.save();
    ctx.globalCompositeOperation = isGold ? 'soft-light' : 'screen';
    ctx.drawImage(foil, 0, 0);
    if (isGold || isRainbow) {
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = 0.55;
      ctx.drawImage(foil, 0, 0);
    }
    ctx.restore();
  }

  // Layer 3: Unified Emboss relief (shadow + bright hairline ridge)
  if (embossImg) {
    const emb = document.createElement('canvas');
    emb.width = cw;
    emb.height = ch;
    const ectx = emb.getContext('2d')!;
    // Dark shadow offset
    ectx.drawImage(embossImg, 1.5, 1.5, cw, ch);
    ectx.globalCompositeOperation = 'source-in';
    ectx.fillStyle = 'rgba(0,0,0,0.42)';
    ectx.fillRect(0, 0, cw, ch);
    ctx.drawImage(emb, 0, 0);

    // Bright metallic ridge offset
    ectx.globalCompositeOperation = 'source-over';
    ectx.clearRect(0, 0, cw, ch);
    ectx.drawImage(embossImg, -1, -1, cw, ch);
    ectx.globalCompositeOperation = 'source-in';
    ectx.fillStyle = isGold ? 'rgba(255,238,175,0.52)' : 'rgba(255,255,255,0.46)';
    ectx.fillRect(0, 0, cw, ch);
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.drawImage(emb, 0, 0);
    ctx.restore();
  }

  // Layer 4: Border Foil (top layer, tinted metallic sheen)
  if (borderFoil && borderFoil.color !== 'none' && borderMaskImg) {
    const bf = document.createElement('canvas');
    bf.width = cw;
    bf.height = ch;
    const bctx = bf.getContext('2d')!;
    const px = 0.5 + item.foilTiltX * 0.4;
    const py = 0.5 + item.foilTiltY * 0.4;
    bctx.fillStyle = borderFoil.color;
    bctx.fillRect(0, 0, cw, ch);
    const bg = bctx.createLinearGradient(0, 0, cw, ch);
    bg.addColorStop(0, 'rgba(255,255,255,0.08)');
    bg.addColorStop(Math.max(0.15, Math.min(0.85, (px + py) * 0.5)), 'rgba(255,255,255,0.55)');
    bg.addColorStop(1, 'rgba(0,0,0,0.18)');
    bctx.fillStyle = bg;
    bctx.fillRect(0, 0, cw, ch);
    bctx.globalCompositeOperation = 'destination-in';
    bctx.drawImage(borderMaskImg, 0, 0, cw, ch);

    ctx.save();
    ctx.globalCompositeOperation = borderFoil.darkText ? 'multiply' : 'screen';
    ctx.globalAlpha = 0.65;
    ctx.drawImage(bf, 0, 0);
    ctx.restore();
  }

  // Subtle inner hairline card edge for print-crisp definition
  roundRect(ctx, 1, 1, cw - 2, ch - 2, radius);
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.restore();
  return canvas;
}

function drawCaptionItem(ctx: CanvasRenderingContext2D, item: PromoCaptionItem) {
  const { width: w, height: h, fontWeight, fontSize, accentColor } = item;
  const x = -w / 2;
  const y = -h / 2;

  ctx.save();
  // Drop shadow + dark glass body
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 12;
  roundRect(ctx, x, y, w, h, 20);
  ctx.fillStyle = 'rgba(15, 17, 24, 0.84)';
  ctx.fill();
  ctx.shadowColor = 'transparent';

  // Crisp subtle border
  roundRect(ctx, x, y, w, h, 20);
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Subtle colored bottom accent glow inside the glass card
  ctx.save();
  roundRect(ctx, x, y, w, h, 20);
  ctx.clip();
  const glow = ctx.createRadialGradient(0, h / 2 + 12, 8, 0, h / 2 + 12, w * 0.55);
  glow.addColorStop(0, accentColor + '33');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x, y, w, h);
  ctx.restore();

  // Top lines + bottom highlight line
  const topLines = item.topText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const hasBottom = Boolean(item.highlightText.trim() || item.accentText.trim());
  const topLh = Math.round(fontSize * 1.32);
  const botSize = Math.round(fontSize * 1.06);
  const totalTextH = topLines.length * topLh + (hasBottom ? botSize + 10 : 0);
  let curY = -totalTextH / 2 + topLh * 0.55;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#e5e7eb';
  ctx.font = `${fontWeight} ${fontSize}px "Poppins", sans-serif`;
  for (const line of topLines) {
    ctx.fillText(line, 0, curY);
    curY += topLh;
  }

  if (hasBottom) {
    curY += 6;
    const hText = item.highlightText.trim();
    const aText = item.accentText.trim();
    const botWeight = fontWeight === 300 ? 400 : 800;
    ctx.font = `${botWeight} ${botSize}px "Poppins", sans-serif`;
    if (hText && aText) {
      const gap = 8;
      const w1 = ctx.measureText(hText).width;
      const w2 = ctx.measureText(aText).width;
      const startX = -(w1 + gap + w2) / 2;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(hText, startX, curY);
      ctx.fillStyle = accentColor;
      ctx.fillText(aText, startX + w1 + gap, curY);
    } else {
      ctx.fillStyle = aText ? accentColor : '#ffffff';
      ctx.fillText(hText || aText, 0, curY);
    }
  }

  ctx.restore();
}

function drawTextItem(ctx: CanvasRenderingContext2D, item: PromoTextItem) {
  const raw = item.uppercase ? item.text.toUpperCase() : item.text;
  const lines = raw.split('\n');
  const lh = Math.round(item.fontSize * 1.16);
  const totalH = lines.length * lh;
  let curY = -totalH / 2 + lh / 2;

  ctx.save();
  ctx.font = `${item.fontWeight} ${item.fontSize}px "Poppins", sans-serif`;
  ctx.fillStyle = item.color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 4;
  for (const line of lines) {
    drawSpacedLine(ctx, line, 0, curY, item.letterSpacing);
    curY += lh;
  }
  ctx.restore();
}

function drawCtaItem(ctx: CanvasRenderingContext2D, item: PromoCtaItem) {
  const { width: w, height: h } = item;
  const x = -w / 2;
  const y = -h / 2;
  const r = h / 2;

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 10;
  roundRect(ctx, x, y, w, h, r);
  const grad = ctx.createLinearGradient(0, y, 0, y + h);
  grad.addColorStop(0, item.bgColor);
  grad.addColorStop(1, item.bgColor);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.shadowColor = 'transparent';

  // Subtle top highlight sheen on the pill
  const sheen = ctx.createLinearGradient(0, y, 0, y + h);
  sheen.addColorStop(0, 'rgba(255,255,255,0.22)');
  sheen.addColorStop(0.5, 'rgba(255,255,255,0)');
  sheen.addColorStop(1, 'rgba(0,0,0,0.18)');
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = sheen;
  ctx.fill();

  roundRect(ctx, x + 0.75, y + 0.75, w - 1.5, h - 1.5, r);
  ctx.strokeStyle = 'rgba(255,255,255,0.24)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.font = `${item.fontWeight} ${item.fontSize}px "Poppins", sans-serif`;
  ctx.fillStyle = item.textColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(item.text, 0, 1);
  ctx.restore();
}

type Pt = { x: number; y: number };

/** Projects a flat card point through CSS-style `perspective(900px) rotateY(tiltY) rotateX(tiltX) rotateZ(rotation)`. */
function projectCardPoint(x: number, y: number, tiltX: number, tiltY: number, rot: number, pivot: Pt = { x: 0, y: 0 }): Pt {
  if (pivot.x || pivot.y) {
    // Rotate/tilt around a shared pivot (e.g. the linked card's center), then shift back.
    const p = projectCardPoint(x - pivot.x, y - pivot.y, tiltX, tiltY, rot);
    return { x: p.x + pivot.x, y: p.y + pivot.y };
  }
  const d = Math.PI / 180;
  const rz = rot * d;
  const rx = tiltX * d;
  const ry = tiltY * d;
  // rotateZ
  const x1 = x * Math.cos(rz) - y * Math.sin(rz);
  const y1 = x * Math.sin(rz) + y * Math.cos(rz);
  // rotateX
  const y2 = y1 * Math.cos(rx);
  const z2 = y1 * Math.sin(rx);
  // rotateY
  const x3 = x1 * Math.cos(ry) + z2 * Math.sin(ry);
  const z3 = -x1 * Math.sin(ry) + z2 * Math.cos(ry);
  const w = 1 - z3 / 900;
  return { x: x3 / w, y: y2 / w };
}

/** Draws one source triangle of `src` onto the destination triangle via an affine transform + clip. */
function drawTriangle(
  ctx: CanvasRenderingContext2D,
  src: HTMLCanvasElement,
  s: [Pt, Pt, Pt],
  t: [Pt, Pt, Pt],
) {
  const [s0, s1, s2] = s;
  const [d0, d1, d2] = t;
  const den = s0.x * (s1.y - s2.y) + s1.x * (s2.y - s0.y) + s2.x * (s0.y - s1.y);
  if (Math.abs(den) < 1e-9) return;
  const a = (d0.x * (s1.y - s2.y) + d1.x * (s2.y - s0.y) + d2.x * (s0.y - s1.y)) / den;
  const c = (d0.x * (s2.x - s1.x) + d1.x * (s0.x - s2.x) + d2.x * (s1.x - s0.x)) / den;
  const e = (d0.x * (s1.x * s2.y - s2.x * s1.y) + d1.x * (s2.x * s0.y - s0.x * s2.y) + d2.x * (s0.x * s1.y - s1.x * s0.y)) / den;
  const b = (d0.y * (s1.y - s2.y) + d1.y * (s2.y - s0.y) + d2.y * (s0.y - s1.y)) / den;
  const dd = (d0.y * (s2.x - s1.x) + d1.y * (s0.x - s2.x) + d2.y * (s1.x - s0.x)) / den;
  const f = (d0.y * (s1.x * s2.y - s2.x * s1.y) + d1.y * (s2.x * s0.y - s0.x * s2.y) + d2.y * (s0.x * s1.y - s1.x * s0.y)) / den;

  // Expand the clip ~0.7px outward from the centroid to hide hairline seams between triangles.
  const cx = (d0.x + d1.x + d2.x) / 3;
  const cy = (d0.y + d1.y + d2.y) / 3;
  const grow = (p: Pt): Pt => {
    const vx = p.x - cx;
    const vy = p.y - cy;
    const len = Math.hypot(vx, vy) || 1;
    return { x: p.x + (vx / len) * 0.7, y: p.y + (vy / len) * 0.7 };
  };
  const [g0, g1, g2] = [grow(d0), grow(d1), grow(d2)];
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(g0.x, g0.y);
  ctx.lineTo(g1.x, g1.y);
  ctx.lineTo(g2.x, g2.y);
  ctx.closePath();
  ctx.clip();
  ctx.transform(a, b, c, dd, e, f);
  ctx.drawImage(src, 0, 0);
  ctx.restore();
}

/** Warps a rendered card with true 3D perspective into a padded canvas centered on the item. */
function warpCardPerspective(
  src: HTMLCanvasElement,
  item: PromoItem,
  srcPad = 0, // srcPad: transparent padding (in item px) baked around the item in src
  pivot: Pt = { x: 0, y: 0 }, // shared 3D pivot in item-local px (linked card's center)
  angles: { rotation: number; tiltX: number; tiltY: number } = { rotation: item.rotation || 0, tiltX: item.tiltX || 0, tiltY: item.tiltY || 0 },
): { canvas: HTMLCanvasElement; dx: number; dy: number } {
  const W = item.width + srcPad * 2;
  const H = item.height + srcPad * 2;
  const N = 48; // mesh density (perspective is near-linear inside each small cell)
  const grid: Pt[][] = [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let j = 0; j <= N; j++) {
    const row: Pt[] = [];
    for (let i = 0; i <= N; i++) {
      const p = projectCardPoint((i / N - 0.5) * W, (j / N - 0.5) * H, angles.tiltX, angles.tiltY, angles.rotation, pivot);
      row.push(p);
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
    grid.push(row);
  }
  const pad = 60; // room for the soft drop shadow
  const dx = Math.floor(minX) - pad;
  const dy = Math.floor(minY) - pad;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(maxX) - dx + pad;
  canvas.height = Math.ceil(maxY) - dy + pad;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(-dx, -dy);
  const sw = src.width / N;
  const sh = src.height / N;
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const s00 = { x: i * sw, y: j * sh };
      const s10 = { x: (i + 1) * sw, y: j * sh };
      const s01 = { x: i * sw, y: (j + 1) * sh };
      const s11 = { x: (i + 1) * sw, y: (j + 1) * sh };
      drawTriangle(ctx, src, [s00, s10, s11], [grid[j][i], grid[j][i + 1], grid[j + 1][i + 1]]);
      drawTriangle(ctx, src, [s00, s11, s01], [grid[j][i], grid[j + 1][i + 1], grid[j + 1][i]]);
    }
  }
  return { canvas, dx, dy };
}

/** Exports the full 1080x1350 HQ PNG Blob directly from a 2D canvas (iOS Safari safe, zero blur). */
export async function exportPromoPosterPng(
  doc: PromoDoc,
  logoSrc: string,
): Promise<{ blob: Blob; filename: string }> {
  // Guarantee Poppins 300/400/800 and Barlow Semi Condensed 600 are loaded before drawing
  if (typeof document !== 'undefined' && document.fonts) {
    await Promise.allSettled([
      document.fonts.load('300 48px "Poppins"'),
      document.fonts.load('400 48px "Poppins"'),
      document.fonts.load('700 48px "Poppins"'),
      document.fonts.load('800 48px "Poppins"'),
      document.fonts.load('600 18px "Barlow Semi Condensed"'),
    ]);
    await document.fonts.ready;
  }

  const canvas = document.createElement('canvas');
  canvas.width = STAGE_W;
  canvas.height = STAGE_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  const logoImg = await loadImageSafe(logoSrc);
  drawPromoBackground(ctx, doc.templateId, logoImg);

  for (const item of doc.items) {
    ctx.save();
    ctx.translate(item.x, item.y);
    if (item.rotation) ctx.rotate((item.rotation * Math.PI) / 180);

    if (item.kind === 'card') {
      const cardCanvas = await renderCardOffscreen(item);
      ctx.shadowColor = 'rgba(0,0,0,0.62)';
      ctx.shadowBlur = 34;
      ctx.shadowOffsetY = 16;
      const tilted = Math.abs(item.tiltY || 0) > 0.2 || Math.abs(item.tiltX || 0) > 0.2;
      if (tilted) {
        // Warp bakes in rotateZ itself, so undo the flat 2D rotation applied above.
        if (item.rotation) ctx.rotate((-item.rotation * Math.PI) / 180);
        ctx.shadowOffsetX = -(item.tiltY || 0) * 0.9;
        const warped = warpCardPerspective(cardCanvas, item);
        ctx.drawImage(warped.canvas, warped.dx, warped.dy);
      } else {
        ctx.drawImage(cardCanvas, -item.width / 2, -item.height / 2, item.width, item.height);
      }
    } else {
      // Card-linked text/box/CTA shares its card's rotation + 3D tilt and pivots around the card's center.
      const linked = item.lockedTo ? doc.items.find((c) => c.id === item.lockedTo && c.kind === 'card') : undefined;
      const ang = linked ? { rotation: linked.rotation || 0, tiltX: linked.tiltX || 0, tiltY: linked.tiltY || 0 }
        : { rotation: item.rotation || 0, tiltX: item.tiltX || 0, tiltY: item.tiltY || 0 };
      const pivot = linked ? { x: linked.x - item.x, y: linked.y - item.y } : { x: 0, y: 0 };
      const tilted = Math.abs(ang.tiltY) > 0.2 || Math.abs(ang.tiltX) > 0.2;
      if (linked && (tilted || Math.abs(ang.rotation) > 0.01)) {
        const pad = 60;
        const scale = 1.5;
        const flat = document.createElement('canvas');
        flat.width = Math.ceil((item.width + pad * 2) * scale);
        flat.height = Math.ceil((item.height + pad * 2) * scale);
        const fctx = flat.getContext('2d')!;
        fctx.scale(scale, scale);
        fctx.translate(item.width / 2 + pad, item.height / 2 + pad);
        if (item.kind === 'caption') drawCaptionItem(fctx, item);
        else if (item.kind === 'text') drawTextItem(fctx, item);
        else drawCtaItem(fctx, item);
        // Undo the item's own flat rotation; the mesh applies the card's rotation around the shared pivot.
        if (item.rotation) ctx.rotate((-item.rotation * Math.PI) / 180);
        const warped = warpCardPerspective(flat, item, pad, pivot, ang);
        ctx.drawImage(warped.canvas, warped.dx, warped.dy);
      } else if (tilted) {
        const pad = 60;
        const scale = 1.5;
        const flat = document.createElement('canvas');
        flat.width = Math.ceil((item.width + pad * 2) * scale);
        flat.height = Math.ceil((item.height + pad * 2) * scale);
        const fctx = flat.getContext('2d')!;
        fctx.scale(scale, scale);
        fctx.translate(item.width / 2 + pad, item.height / 2 + pad);
        if (item.kind === 'caption') drawCaptionItem(fctx, item);
        else if (item.kind === 'text') drawTextItem(fctx, item);
        else drawCtaItem(fctx, item);
        if (item.rotation) ctx.rotate((-item.rotation * Math.PI) / 180); // warp bakes in rotateZ
        const warped = warpCardPerspective(flat, item, pad);
        ctx.drawImage(warped.canvas, warped.dx, warped.dy);
      } else if (item.kind === 'caption') {
        drawCaptionItem(ctx, item);
      } else if (item.kind === 'text') {
        drawTextItem(ctx, item);
      } else if (item.kind === 'cta') {
        drawCtaItem(ctx, item);
      }
    }

    ctx.restore();
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG export failed'))), 'image/png');
  });
  const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  return { blob, filename: `ntcgo-promo-${ts}.png` };
}
