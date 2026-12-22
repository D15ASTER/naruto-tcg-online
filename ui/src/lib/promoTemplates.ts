export type PromoTemplateId =
  | 'bg-1-naruto-orange'
  | 'bg-2-site-obsidian'
  | 'bg-3-red-vs-blue-duel'
  | 'bg-4-gold-holo-prestige'
  | 'bg-5-crimson-ember'
  | 'bg-6-midnight-chakra'
  | 'bg-7-card-green'
  | 'bg-8-card-white'
  | 'bg-9-card-black';

export interface PromoTemplate {
  id: PromoTemplateId;
  label: string;
  swatch: string;
  isLight: boolean;
  stageBg: string;
  hasFrame: boolean;
  frameBorder: string;
  frameWidth: number;
  frameInsetShadow?: string;
  logoTop: number;
  logoWidth: number;
  logoFilter: string;
  sideColor: string;
  xBadgeLeft: number;
  xBadgeColor: string;
  xSvgFill: string;
  legalRight: number;
  legalBottom: number;
  legalColor: string;
}

export const STAGE_W = 1080;
export const STAGE_H = 1350;

export const X_LOGO_PATH =
  'M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z';

export const PROMO_TEMPLATES: PromoTemplate[] = [
  {
    id: 'bg-2-site-obsidian',
    label: 'Obsidian',
    swatch: 'linear-gradient(180deg, #2a180d, #120c08 55%, #0d0907)',
    isLight: false,
    stageBg:
      'radial-gradient(110% 45% at 50% 0%, rgba(235,97,1,.18), transparent 62%), radial-gradient(110% 45% at 50% 100%, rgba(235,97,1,.20), transparent 60%), linear-gradient(180deg, #17100b 0%, #120c08 48%, #0d0907 100%)',
    hasFrame: true,
    frameBorder: 'rgba(255,214,170,.14)',
    frameWidth: 1,
    logoTop: 36,
    logoWidth: 320,
    logoFilter: 'drop-shadow(0 6px 18px rgba(235,97,1,.28))',
    sideColor: 'rgba(217,196,174,.45)',
    xBadgeLeft: 52,
    xBadgeColor: '#d9c4ae',
    xSvgFill: '#ffd86a',
    legalRight: 52,
    legalBottom: 36,
    legalColor: '#8f7a66',
  },
  {
    id: 'bg-1-naruto-orange',
    label: 'Naruto Orange',
    swatch: 'linear-gradient(145deg, #fb6003 55%, #f68c47 80%, #f1f1f1)',
    isLight: false,
    stageBg: '#fb6003',
    hasFrame: false,
    frameBorder: 'transparent',
    frameWidth: 0,
    logoTop: 42,
    logoWidth: 350,
    logoFilter: 'none',
    sideColor: 'rgba(255,255,255,.92)',
    xBadgeLeft: 60,
    xBadgeColor: '#ffffff',
    xSvgFill: '#ffffff',
    legalRight: 34,
    legalBottom: 34,
    legalColor: '#4a4a4a',
  },
  {
    id: 'bg-3-red-vs-blue-duel',
    label: 'Red vs Blue',
    swatch: 'linear-gradient(135deg, #6e1539 0%, #0e0b11 50%, #064e63 100%)',
    isLight: false,
    stageBg:
      'radial-gradient(70% 60% at 15% 42%, rgba(227,59,122,.28), transparent 68%), radial-gradient(70% 60% at 85% 42%, rgba(1,206,235,.26), transparent 68%), radial-gradient(90% 40% at 50% 100%, rgba(235,97,1,.14), transparent 65%), linear-gradient(135deg, #1a0910 0%, #0e0b11 50%, #07141d 100%)',
    hasFrame: true,
    frameBorder: 'rgba(255,255,255,.11)',
    frameWidth: 1,
    logoTop: 36,
    logoWidth: 320,
    logoFilter: 'drop-shadow(0 6px 20px rgba(0,0,0,.55))',
    sideColor: 'rgba(255,246,236,.42)',
    xBadgeLeft: 52,
    xBadgeColor: '#e2d9d0',
    xSvgFill: '#fff6ec',
    legalRight: 52,
    legalBottom: 36,
    legalColor: '#8f96a3',
  },
  {
    id: 'bg-4-gold-holo-prestige',
    label: 'Gold Prestige',
    swatch: 'linear-gradient(135deg, #2b200d 0%, #5e4414 48%, #120d06 100%)',
    isLight: false,
    stageBg:
      'linear-gradient(128deg, transparent 22%, rgba(255,216,106,.09) 34%, rgba(255,236,168,.16) 38%, rgba(193,99,3,.06) 44%, transparent 56%), radial-gradient(95% 48% at 50% 0%, rgba(255,216,106,.16), transparent 62%), radial-gradient(95% 48% at 50% 100%, rgba(215,100,34,.18), transparent 62%), linear-gradient(180deg, #161108 0%, #0d0a05 52%, #090704 100%)',
    hasFrame: true,
    frameBorder: 'rgba(255,216,106,.28)',
    frameWidth: 1.5,
    frameInsetShadow: 'inset 0 0 0 6px rgba(255,216,106,.04)',
    logoTop: 36,
    logoWidth: 320,
    logoFilter: 'drop-shadow(0 6px 22px rgba(255,216,106,.30))',
    sideColor: 'rgba(255,216,106,.48)',
    xBadgeLeft: 52,
    xBadgeColor: '#f5deb3',
    xSvgFill: '#ffd86a',
    legalRight: 52,
    legalBottom: 36,
    legalColor: '#9a8560',
  },
  {
    id: 'bg-5-crimson-ember',
    label: 'Card Red',
    swatch: 'linear-gradient(180deg, #7d193d, #2a0814)',
    isLight: false,
    stageBg:
      'radial-gradient(95% 55% at 50% 18%, rgba(227,59,122,.42), transparent 64%), radial-gradient(95% 55% at 50% 92%, rgba(198,53,66,.40), transparent 64%), linear-gradient(180deg, #4b1025 0%, #2a0814 50%, #19050c 100%)',
    hasFrame: true,
    frameBorder: 'rgba(246,97,159,.30)',
    frameWidth: 1.5,
    logoTop: 36,
    logoWidth: 320,
    logoFilter: 'drop-shadow(0 6px 22px rgba(227,59,122,.45))',
    sideColor: 'rgba(255,205,222,.55)',
    xBadgeLeft: 52,
    xBadgeColor: '#ffe2ec',
    xSvgFill: '#f6619f',
    legalRight: 52,
    legalBottom: 36,
    legalColor: '#d194aa',
  },
  {
    id: 'bg-6-midnight-chakra',
    label: 'Card Blue',
    swatch: 'linear-gradient(180deg, #0a6380, #04212e)',
    isLight: false,
    stageBg:
      'radial-gradient(95% 55% at 50% 18%, rgba(1,206,235,.38), transparent 64%), radial-gradient(95% 55% at 50% 92%, rgba(0,175,216,.38), transparent 64%), linear-gradient(180deg, #06394c 0%, #04212e 50%, #03141d 100%)',
    hasFrame: true,
    frameBorder: 'rgba(1,206,235,.32)',
    frameWidth: 1.5,
    logoTop: 36,
    logoWidth: 320,
    logoFilter: 'drop-shadow(0 6px 22px rgba(1,206,235,.42))',
    sideColor: 'rgba(190,242,252,.55)',
    xBadgeLeft: 52,
    xBadgeColor: '#dff9ff',
    xSvgFill: '#01ceeb',
    legalRight: 52,
    legalBottom: 36,
    legalColor: '#86c5d6',
  },
  {
    id: 'bg-7-card-green',
    label: 'Card Green',
    swatch: 'linear-gradient(180deg, #0f6e5c, #04221c)',
    isLight: false,
    stageBg:
      'radial-gradient(95% 55% at 50% 18%, rgba(25,155,140,.42), transparent 64%), radial-gradient(95% 55% at 50% 92%, rgba(13,158,80,.36), transparent 64%), linear-gradient(180deg, #07382e 0%, #04221c 50%, #031411 100%)',
    hasFrame: true,
    frameBorder: 'rgba(25,155,140,.35)',
    frameWidth: 1.5,
    logoTop: 36,
    logoWidth: 320,
    logoFilter: 'drop-shadow(0 6px 22px rgba(25,155,140,.44))',
    sideColor: 'rgba(190,245,232,.55)',
    xBadgeLeft: 52,
    xBadgeColor: '#dffbf3',
    xSvgFill: '#26c6a8',
    legalRight: 52,
    legalBottom: 36,
    legalColor: '#82c2b2',
  },
  {
    id: 'bg-8-card-white',
    label: 'Card White',
    swatch: 'linear-gradient(180deg, #ffffff, #cbd5e1)',
    isLight: true,
    stageBg:
      'radial-gradient(95% 55% at 50% 18%, rgba(255,255,255,.95), transparent 64%), radial-gradient(95% 55% at 50% 92%, rgba(203,213,225,.55), transparent 64%), linear-gradient(180deg, #f8fafc 0%, #eef2f6 50%, #e2e8f0 100%)',
    hasFrame: true,
    frameBorder: 'rgba(15,23,42,.15)',
    frameWidth: 1.5,
    logoTop: 36,
    logoWidth: 320,
    logoFilter: 'brightness(0) opacity(.92) drop-shadow(0 4px 12px rgba(15,23,42,.10))',
    sideColor: 'rgba(30,41,59,.48)',
    xBadgeLeft: 52,
    xBadgeColor: '#0f172a',
    xSvgFill: '#0f172a',
    legalRight: 52,
    legalBottom: 36,
    legalColor: '#475569',
  },
  {
    id: 'bg-9-card-black',
    label: 'Card Black',
    swatch: 'linear-gradient(180deg, #272b35, #060709)',
    isLight: false,
    stageBg:
      'radial-gradient(95% 55% at 50% 18%, rgba(160,170,188,.18), transparent 64%), radial-gradient(95% 55% at 50% 92%, rgba(110,120,138,.20), transparent 64%), linear-gradient(180deg, #1a1c22 0%, #0e0f13 50%, #060709 100%)',
    hasFrame: true,
    frameBorder: 'rgba(226,232,240,.20)',
    frameWidth: 1.5,
    logoTop: 36,
    logoWidth: 320,
    logoFilter: 'drop-shadow(0 6px 20px rgba(255,255,255,.16))',
    sideColor: 'rgba(218,224,234,.46)',
    xBadgeLeft: 52,
    xBadgeColor: '#f1f5f9',
    xSvgFill: '#cbd5e1',
    legalRight: 52,
    legalBottom: 36,
    legalColor: '#94a3b8',
  },
];

export function getPromoTemplate(id: PromoTemplateId): PromoTemplate {
  return PROMO_TEMPLATES.find((t) => t.id === id) ?? PROMO_TEMPLATES[0];
}

function drawEllipticalRadial(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  color: string,
  stopFade = 0.64,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(rx, ry);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, color);
  g.addColorStop(stopFade, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(-2, -2, 4, 4);
  ctx.restore();
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawLinearStops(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  stops: Array<[number, string]>,
) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [p, c] of stops) g.addColorStop(p, c);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, STAGE_W, STAGE_H);
}

/** Draws spaced text cleanly on 2D canvas without relying on experimental ctx.letterSpacing. */
function fillSpacedText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, spacing: number) {
  if (!spacing) {
    ctx.fillText(text, x, y);
    return;
  }
  const chars = [...text];
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + spacing * Math.max(0, chars.length - 1);
  let cur = ctx.textAlign === 'center' ? x - total / 2 : ctx.textAlign === 'right' ? x - total : x;
  const prevAlign = ctx.textAlign;
  ctx.textAlign = 'left';
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], cur, y);
    cur += widths[i] + spacing;
  }
  ctx.textAlign = prevAlign;
}

/** Renders the exact 1080x1350 background template, frame, logo, side labels, X handle, and legal mark. */
export function drawPromoBackground(
  ctx: CanvasRenderingContext2D,
  templateId: PromoTemplateId,
  logoImg: HTMLImageElement | null,
): void {
  const tpl = getPromoTemplate(templateId);

  // 1. Base gradients & glows
  switch (templateId) {
    case 'bg-1-naruto-orange': {
      ctx.fillStyle = '#fb6003';
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);
      ctx.fillStyle = '#f68c47';
      ctx.fill(new Path2D('M1080 540 C 950 760, 790 1030, 440 1350 L1080 1350 Z'));
      ctx.fillStyle = '#f1f1f1';
      ctx.fill(new Path2D('M1080 930 C 1010 1060, 920 1200, 760 1350 L1080 1350 Z'));
      ctx.fillStyle = '#ffffff';
      ctx.fill(new Path2D('M0 1012 C 18 994, 36 964, 46 922 C 54 890, 56 862, 53 838 C 66 880, 62 934, 44 974 C 31 1000, 16 1022, 0 1036 Z'));
      break;
    }
    case 'bg-2-site-obsidian': {
      drawLinearStops(ctx, 0, 0, 0, STAGE_H, [[0, '#17100b'], [0.48, '#120c08'], [1, '#0d0907']]);
      drawEllipticalRadial(ctx, STAGE_W * 0.5, 0, STAGE_W * 1.1, STAGE_H * 0.45, 'rgba(235,97,1,0.18)', 0.62);
      drawEllipticalRadial(ctx, STAGE_W * 0.5, STAGE_H, STAGE_W * 1.1, STAGE_H * 0.45, 'rgba(235,97,1,0.20)', 0.60);
      break;
    }
    case 'bg-3-red-vs-blue-duel': {
      drawLinearStops(ctx, 0, 0, STAGE_W, STAGE_H, [[0, '#1a0910'], [0.5, '#0e0b11'], [1, '#07141d']]);
      drawEllipticalRadial(ctx, STAGE_W * 0.15, STAGE_H * 0.42, STAGE_W * 0.7, STAGE_H * 0.6, 'rgba(227,59,122,0.28)', 0.68);
      drawEllipticalRadial(ctx, STAGE_W * 0.85, STAGE_H * 0.42, STAGE_W * 0.7, STAGE_H * 0.6, 'rgba(1,206,235,0.26)', 0.68);
      drawEllipticalRadial(ctx, STAGE_W * 0.5, STAGE_H, STAGE_W * 0.9, STAGE_H * 0.4, 'rgba(235,97,1,0.14)', 0.65);
      ctx.save();
      const slash = ctx.createLinearGradient(0, 0, 0, STAGE_H);
      slash.addColorStop(0, 'rgba(255,77,61,0)');
      slash.addColorStop(0.35, 'rgba(255,216,106,0.7)');
      slash.addColorStop(0.7, 'rgba(1,206,235,0.6)');
      slash.addColorStop(1, 'rgba(1,206,235,0)');
      ctx.globalAlpha = 0.55;
      ctx.strokeStyle = slash;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(650, 0);
      ctx.lineTo(430, STAGE_H);
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'bg-4-gold-holo-prestige': {
      drawLinearStops(ctx, 0, 0, 0, STAGE_H, [[0, '#161108'], [0.52, '#0d0a05'], [1, '#090704']]);
      drawEllipticalRadial(ctx, STAGE_W * 0.5, 0, STAGE_W * 0.95, STAGE_H * 0.48, 'rgba(255,216,106,0.16)', 0.62);
      drawEllipticalRadial(ctx, STAGE_W * 0.5, STAGE_H, STAGE_W * 0.95, STAGE_H * 0.48, 'rgba(215,100,34,0.18)', 0.62);
      drawLinearStops(ctx, 0, 0, STAGE_W * 0.78, STAGE_H * 0.98, [
        [0.22, 'rgba(255,216,106,0)'],
        [0.34, 'rgba(255,216,106,0.09)'],
        [0.38, 'rgba(255,236,168,0.16)'],
        [0.44, 'rgba(193,99,3,0.06)'],
        [0.56, 'rgba(193,99,3,0)'],
      ]);
      break;
    }
    case 'bg-5-crimson-ember': {
      drawLinearStops(ctx, 0, 0, 0, STAGE_H, [[0, '#4b1025'], [0.5, '#2a0814'], [1, '#19050c']]);
      drawEllipticalRadial(ctx, STAGE_W * 0.5, STAGE_H * 0.18, STAGE_W * 0.95, STAGE_H * 0.55, 'rgba(227,59,122,0.42)', 0.64);
      drawEllipticalRadial(ctx, STAGE_W * 0.5, STAGE_H * 0.92, STAGE_W * 0.95, STAGE_H * 0.55, 'rgba(198,53,66,0.40)', 0.64);
      ctx.save();
      ctx.globalAlpha = 0.14;
      ctx.fillStyle = '#e33b7a';
      ctx.fill(new Path2D('M0 1020 L1080 720 L1080 1350 L0 1350 Z'));
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = '#c63542';
      ctx.fill(new Path2D('M0 1150 L1080 920 L1080 1350 L0 1350 Z'));
      ctx.restore();
      break;
    }
    case 'bg-6-midnight-chakra': {
      drawLinearStops(ctx, 0, 0, 0, STAGE_H, [[0, '#06394c'], [0.5, '#04212e'], [1, '#03141d']]);
      drawEllipticalRadial(ctx, STAGE_W * 0.5, STAGE_H * 0.18, STAGE_W * 0.95, STAGE_H * 0.55, 'rgba(1,206,235,0.38)', 0.64);
      drawEllipticalRadial(ctx, STAGE_W * 0.5, STAGE_H * 0.92, STAGE_W * 0.95, STAGE_H * 0.55, 'rgba(0,175,216,0.38)', 0.64);
      ctx.save();
      ctx.globalAlpha = 0.12;
      ctx.fillStyle = '#01ceeb';
      ctx.fill(new Path2D('M1080 680 L0 1060 L0 1350 L1080 1350 Z'));
      ctx.globalAlpha = 0.14;
      ctx.fillStyle = '#00afd8';
      ctx.fill(new Path2D('M1080 900 L0 1180 L0 1350 L1080 1350 Z'));
      ctx.restore();
      break;
    }
    case 'bg-7-card-green': {
      drawLinearStops(ctx, 0, 0, 0, STAGE_H, [[0, '#07382e'], [0.5, '#04221c'], [1, '#031411']]);
      drawEllipticalRadial(ctx, STAGE_W * 0.5, STAGE_H * 0.18, STAGE_W * 0.95, STAGE_H * 0.55, 'rgba(25,155,140,0.42)', 0.64);
      drawEllipticalRadial(ctx, STAGE_W * 0.5, STAGE_H * 0.92, STAGE_W * 0.95, STAGE_H * 0.55, 'rgba(13,158,80,0.36)', 0.64);
      ctx.save();
      ctx.globalAlpha = 0.14;
      ctx.fillStyle = '#199b8c';
      ctx.fill(new Path2D('M0 1020 L1080 720 L1080 1350 L0 1350 Z'));
      ctx.fillStyle = '#0d9e50';
      ctx.fill(new Path2D('M0 1150 L1080 920 L1080 1350 L0 1350 Z'));
      ctx.restore();
      break;
    }
    case 'bg-8-card-white': {
      drawLinearStops(ctx, 0, 0, 0, STAGE_H, [[0, '#f8fafc'], [0.5, '#eef2f6'], [1, '#e2e8f0']]);
      drawEllipticalRadial(ctx, STAGE_W * 0.5, STAGE_H * 0.18, STAGE_W * 0.95, STAGE_H * 0.55, 'rgba(255,255,255,0.95)', 0.64);
      drawEllipticalRadial(ctx, STAGE_W * 0.5, STAGE_H * 0.92, STAGE_W * 0.95, STAGE_H * 0.55, 'rgba(203,213,225,0.55)', 0.64);
      ctx.save();
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = '#94a3b8';
      ctx.fill(new Path2D('M0 1020 L1080 720 L1080 1350 L0 1350 Z'));
      ctx.globalAlpha = 0.14;
      ctx.fillStyle = '#64748b';
      ctx.fill(new Path2D('M0 1150 L1080 920 L1080 1350 L0 1350 Z'));
      ctx.restore();
      break;
    }
    case 'bg-9-card-black': {
      drawLinearStops(ctx, 0, 0, 0, STAGE_H, [[0, '#1a1c22'], [0.5, '#0e0f13'], [1, '#060709']]);
      drawEllipticalRadial(ctx, STAGE_W * 0.5, STAGE_H * 0.18, STAGE_W * 0.95, STAGE_H * 0.55, 'rgba(160,170,188,0.18)', 0.64);
      drawEllipticalRadial(ctx, STAGE_W * 0.5, STAGE_H * 0.92, STAGE_W * 0.95, STAGE_H * 0.55, 'rgba(110,120,138,0.20)', 0.64);
      ctx.save();
      ctx.globalAlpha = 0.09;
      ctx.fillStyle = '#94a3b8';
      ctx.fill(new Path2D('M1080 680 L0 1060 L0 1350 L1080 1350 Z'));
      ctx.globalAlpha = 0.11;
      ctx.fillStyle = '#64748b';
      ctx.fill(new Path2D('M1080 900 L0 1180 L0 1350 L1080 1350 Z'));
      ctx.restore();
      break;
    }
  }

  // 2. Rounded frame border
  if (tpl.hasFrame) {
    ctx.save();
    roundRectPath(ctx, 18, 18, STAGE_W - 36, STAGE_H - 36, 24);
    ctx.strokeStyle = tpl.frameBorder;
    ctx.lineWidth = tpl.frameWidth;
    ctx.stroke();
    if (templateId === 'bg-4-gold-holo-prestige') {
      roundRectPath(ctx, 21, 21, STAGE_W - 42, STAGE_H - 42, 21);
      ctx.strokeStyle = 'rgba(255,216,106,0.04)';
      ctx.lineWidth = 6;
      ctx.stroke();
    }
    ctx.restore();
  }

  // 3. NTCGO Logo at top center
  if (logoImg && logoImg.naturalWidth > 0) {
    const w = tpl.logoWidth;
    const h = Math.round((logoImg.naturalHeight / logoImg.naturalWidth) * w);
    const lx = Math.round((STAGE_W - w) / 2);
    const ly = tpl.logoTop;
    ctx.save();
    if (tpl.isLight) {
      // Tint white logo to dark slate on Card White without relying on ctx.filter (iOS Safari safe)
      const off = document.createElement('canvas');
      off.width = w;
      off.height = h;
      const octx = off.getContext('2d');
      if (octx) {
        octx.drawImage(logoImg, 0, 0, w, h);
        octx.globalCompositeOperation = 'source-in';
        octx.fillStyle = 'rgba(15, 23, 42, 0.92)';
        octx.fillRect(0, 0, w, h);
        ctx.shadowColor = 'rgba(15,23,42,0.12)';
        ctx.shadowBlur = 12;
        ctx.shadowOffsetY = 4;
        ctx.drawImage(off, lx, ly);
      }
    } else {
      if (templateId !== 'bg-1-naruto-orange') {
        ctx.shadowColor =
          templateId === 'bg-4-gold-holo-prestige'
            ? 'rgba(255,216,106,0.30)'
            : templateId === 'bg-2-site-obsidian'
              ? 'rgba(235,97,1,0.28)'
              : 'rgba(0,0,0,0.45)';
        ctx.shadowBlur = 20;
        ctx.shadowOffsetY = 6;
      }
      ctx.drawImage(logoImg, lx, ly, w, h);
    }
    ctx.restore();
  }

  // 4. Vertical side labels ("NARUTO TCG ONLINE")
  ctx.save();
  ctx.font = '600 14px "Barlow Semi Condensed", "Poppins", sans-serif';
  ctx.fillStyle = tpl.sideColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.save();
  ctx.translate(34, 560);
  ctx.rotate(-Math.PI / 2);
  fillSpacedText(ctx, 'NARUTO TCG ONLINE', 0, 0, 3.6);
  ctx.restore();
  ctx.save();
  ctx.translate(STAGE_W - 34, 560);
  ctx.rotate(Math.PI / 2);
  fillSpacedText(ctx, 'NARUTO TCG ONLINE', 0, 0, 3.6);
  ctx.restore();
  ctx.restore();

  // 5. Bottom-left X badge (@NarutoTCGOnline)
  ctx.save();
  const xIconSize = 23;
  const xY = STAGE_H - 38 - xIconSize;
  ctx.save();
  ctx.translate(tpl.xBadgeLeft, xY);
  ctx.scale(xIconSize / 24, xIconSize / 24);
  ctx.fillStyle = tpl.xSvgFill;
  ctx.fill(new Path2D(X_LOGO_PATH));
  ctx.restore();
  ctx.font = '700 24px "Poppins", sans-serif';
  ctx.fillStyle = tpl.xBadgeColor;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('@NarutoTCGOnline', tpl.xBadgeLeft + xIconSize + 10, xY + xIconSize / 2 + 1);
  ctx.restore();

  // 6. Bottom-right legal mark
  ctx.save();
  ctx.font = '600 19px "Barlow Semi Condensed", "Poppins", sans-serif';
  ctx.fillStyle = tpl.legalColor;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  const rx = STAGE_W - tpl.legalRight;
  const by = STAGE_H - tpl.legalBottom;
  ctx.fillText('Unofficial Fan-Made', rx, by - 24);
  ctx.fillText('Simulator', rx, by);
  ctx.restore();
}
