// Shared types, deterministic timing helpers, and 3-value chakra palettes for the 7-archetype Cut-In VFX engine.

export type CutInAction =
  | 'summon'
  | 'attack'
  | 'ability'
  | 'leader'
  | 'ex_summon'
  | 'jutsu'
  | 'final_attack';

export type CutInTier = 'standard' | 'heavy' | 'climax';

export interface CutInPayload {
  key: number;
  action: CutInAction;
  label: string;
  title: string;
  artId: string;
  art: string;
  color: string;
  mine: boolean;
  tier: CutInTier;
  ms: number;
  seed: number;
}

export interface ActionSpec {
  tier: CutInTier;
  ms: number;
  queuedMs: number;
  defaultLabel: string;
  motif: string;
  peakFrac: number;
}

export const TIER_RANK: Record<CutInTier, number> = {
  standard: 1,
  heavy: 2,
  climax: 3,
};

export const REDUCED_CUTIN_MS = 380;

export const ACTION_SPECS: Record<CutInAction, ActionSpec> = {
  summon: {
    tier: 'standard',
    ms: 760,
    queuedMs: 640,
    defaultLabel: 'SUMMON',
    motif: 'Torii Seal',
    peakFrac: 0.34,
  },
  attack: {
    tier: 'standard',
    ms: 680,
    queuedMs: 580,
    defaultLabel: 'ATTACK',
    motif: 'Eye-Slit Slash',
    peakFrac: 0.28,
  },
  ability: {
    tier: 'standard',
    ms: 780,
    queuedMs: 650,
    defaultLabel: 'ABILITY',
    motif: 'Chakra Octagon',
    peakFrac: 0.36,
  },
  leader: {
    tier: 'standard',
    ms: 860,
    queuedMs: 720,
    defaultLabel: 'LEADER EFFECT',
    motif: 'Cinemascope',
    peakFrac: 0.38,
  },
  ex_summon: {
    tier: 'heavy',
    ms: 960,
    queuedMs: 840,
    defaultLabel: 'EX SUMMON',
    motif: '3-Shard Triptych',
    peakFrac: 0.30,
  },
  jutsu: {
    tier: 'heavy',
    ms: 900,
    queuedMs: 780,
    defaultLabel: 'JUTSU',
    motif: 'Elemental Burst',
    peakFrac: 0.34,
  },
  final_attack: {
    tier: 'climax',
    ms: 1120,
    queuedMs: 1020,
    defaultLabel: 'FINAL ATTACK',
    motif: 'Dimension Cut',
    peakFrac: 0.24,
  },
};

export interface ChakraPalette {
  dark: string;
  mid: string;
  bright: string;
  hot: string;
  rgb: string;
}

const PALETTES: Record<string, ChakraPalette> = {
  red: {
    dark: '#7f1d1d',
    mid: '#ef4444',
    bright: '#fb923c',
    hot: '#fef08a',
    rgb: '239, 68, 68',
  },
  blue: {
    dark: '#0c4a6e',
    mid: '#38bdf8',
    bright: '#7dd3fc',
    hot: '#f0f9ff',
    rgb: '56, 189, 248',
  },
  green: {
    dark: '#064e3b',
    mid: '#10b981',
    bright: '#6ee7b7',
    hot: '#ecfdf5',
    rgb: '16, 185, 129',
  },
  yellow: {
    dark: '#713f12',
    mid: '#eab308',
    bright: '#fde047',
    hot: '#fefce8',
    rgb: '234, 179, 8',
  },
  purple: {
    dark: '#4c1d95',
    mid: '#a855f7',
    bright: '#d8b4fe',
    hot: '#faf5ff',
    rgb: '168, 85, 247',
  },
};

const DEFAULT_PALETTE: ChakraPalette = {
  dark: '#7c2d12',
  mid: '#e86a0c',
  bright: '#fb923c',
  hot: '#fff7ed',
  rgb: '232, 106, 12',
};

export function getChakraPalette(color: string): ChakraPalette {
  return PALETTES[color] ?? DEFAULT_PALETTE;
}

// Deterministic math & timing helpers (adapted from VfxTimeline)
export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export const remap = (x: number, inMin: number, inMax: number): number =>
  inMax === inMin ? (x >= inMax ? 1 : 0) : clamp01((x - inMin) / (inMax - inMin));

export const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = remap(x, e0, e1);
  return t * t * (3 - 2 * t);
};

export const easeOutCubic = (t: number): number => {
  const c = 1 - clamp01(t);
  return 1 - c * c * c;
};

export const easeOutExpo = (t: number): number => {
  const c = clamp01(t);
  return c >= 1 ? 1 : 1 - Math.pow(2, -10 * c);
};

export const easeOutBack = (t: number): number => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const x = clamp01(t) - 1;
  return 1 + c3 * x * x * x + c1 * x * x;
};

export function pulseEnvelope(
  t: number,
  start: number,
  peakStart: number,
  peakEnd: number,
  end: number,
): number {
  if (t <= start || t >= end) return 0;
  if (t < peakStart) return smoothstep(start, peakStart, t);
  if (t > peakEnd) return 1 - smoothstep(peakEnd, end, t);
  return 1;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
