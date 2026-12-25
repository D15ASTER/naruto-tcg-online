import { FORMATS, validateDeck as engineValidate } from '../../../engine';
import { DECK_CARDS, LEADERS, getCard } from '../../../data/cards';
import { STARTER_DECKS, expandCounts, type StarterDeck } from '../../../data/starter-decks';
import { getSessionToken } from './auth';
import { getPvpServerUrl } from './pvp';

/** Custom decks share the starter deck shape, so they launch through the same deckList() path. */
export type CustomDeck = StarterDeck;
const KEY = 'naruto-tcg:custom-decks:v1';
export const isCustomKey = (key: string) => key.startsWith('custom-');
export const newDeckKey = () => 'custom-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);

export function loadCustomDecks(): CustomDeck[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v.filter((d) => d && typeof d.key === 'string' && d.counts && isCustomKey(d.key)) : []; }
  catch { return []; }
}
export function saveCustomDecks(decks: CustomDeck[]) { try { localStorage.setItem(KEY, JSON.stringify(decks)); } catch { /* private mode */ } }
export const allDecks = (custom: CustomDeck[]): StarterDeck[] => [...STARTER_DECKS, ...custom];
export const deckCount = (d: StarterDeck) => Object.values(d.counts).reduce((a, b) => a + b, 0);
export const maxCopies = (format: StarterDeck['format']) => FORMATS[format].maxCopies;

/** Exact engine rules: leader is a Leader, 50/30 cards, max 4 (Standard) / 3 (Classic) copies, Character/EX only, leader color match. */
export function validateDeck(d: StarterDeck): { ok: boolean; errors: string[] } {
  return engineValidate({ leaderId: d.leaderId, cardIds: expandCounts(d.counts), summonCardId: d.summonCardId, chakraIds: d.chakraIds }, d.format);
}

/** Merge remote and local custom decks by key (remote wins on collision, local-only preserved). */
export function mergeCustomDecks(local: CustomDeck[], remote: CustomDeck[]): CustomDeck[] {
  const map = new Map<string, CustomDeck>();
  for (const d of local) map.set(d.key, d);
  for (const d of remote) map.set(d.key, d);
  return [...map.values()].slice(0, 50);
}

export async function fetchRemoteCustomDecks(): Promise<CustomDeck[] | null> {
  const base = getPvpServerUrl();
  const token = getSessionToken();
  if (!base || !token) return null;
  try {
    const res = await fetch(base + '/api/decks', {
      headers: { Authorization: 'Bearer ' + token },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { decks?: unknown };
    if (!Array.isArray(data.decks)) return [];
    return data.decks.filter((d): d is CustomDeck => Boolean(d && typeof (d as CustomDeck).key === 'string' && isCustomKey((d as CustomDeck).key) && (d as CustomDeck).counts));
  } catch {
    return null;
  }
}

export async function pushRemoteCustomDecks(decks: CustomDeck[]): Promise<boolean> {
  const base = getPvpServerUrl();
  const token = getSessionToken();
  if (!base || !token) return false;
  try {
    const res = await fetch(base + '/api/decks', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ decks }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** Compact shareable deck code (NTCG1:<base64url>). */
export function exportDeckCode(d: StarterDeck): string {
  const payload = {
    n: d.name.slice(0, 32),
    f: d.format === 'classic' ? 'c' : 's',
    l: d.leaderId,
    c: d.counts,
  };
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  const b64 = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return 'NTCG1:' + b64;
}

/** Human-readable decklist export (also accepted by importDeckText). */
export function exportDeckText(d: StarterDeck): string {
  const lines = [
    '# ' + d.name,
    'Format: ' + (d.format === 'classic' ? 'classic' : 'standard'),
    'Leader: ' + d.leaderId,
  ];
  for (const [id, n] of Object.entries(d.counts)) {
    if (n > 0) {
      const card = getCard(id);
      lines.push(`${n}x ${id}${card?.name?.en ? ' ' + card.name.en : ''}`);
    }
  }
  return lines.join('\n');
}

const VALID_LEADER_IDS = new Set(LEADERS.map((l) => l.id));
const VALID_DECK_CARD_IDS = new Set(DECK_CARDS.map((c) => c.id));

/** Imports either an NTCG1:... deck code or a readable decklist into a new CustomDeck. */
export function importDeckText(raw: string): { ok: true; deck: CustomDeck } | { ok: false; error: string } {
  const text = raw.trim();
  if (!text) return { ok: false, error: 'Paste a deck code (NTCG1:...) or decklist first.' };

  if (text.startsWith('NTCG1:')) {
    try {
      const b64 = text.slice(6).replace(/-/g, '+').replace(/_/g, '/');
      const pad = b64.length % 4 ? '='.repeat(4 - (b64.length % 4)) : '';
      const bin = atob(b64 + pad);
      const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
      const data = JSON.parse(new TextDecoder().decode(bytes)) as { n?: string; f?: string; l?: string; c?: Record<string, number> };
      const format: StarterDeck['format'] = data.f === 'c' || data.f === 'classic' ? 'classic' : 'standard';
      const leaderId = typeof data.l === 'string' && VALID_LEADER_IDS.has(data.l) ? data.l : 'N-001';
      const max = maxCopies(format);
      const counts: Record<string, number> = {};
      if (data.c && typeof data.c === 'object') {
        for (const [id, n] of Object.entries(data.c)) {
          if (VALID_DECK_CARD_IDS.has(id) && typeof n === 'number' && n > 0) {
            counts[id] = Math.min(max, Math.floor(n));
          }
        }
      }
      if (Object.keys(counts).length === 0) return { ok: false, error: 'Deck code contains no recognized cards.' };
      return {
        ok: true,
        deck: {
          key: newDeckKey(),
          name: (typeof data.n === 'string' ? data.n.trim().slice(0, 32) : '') || 'Imported Deck',
          format,
          leaderId,
          summonCardId: 'S-001',
          chakraIds: Array(5).fill('C-001'),
          counts,
        },
      };
    } catch {
      return { ok: false, error: 'Invalid NTCG1 deck code. Check that the full code was copied.' };
    }
  }

  // Parse readable text decklist
  let name = 'Imported Deck';
  let format: StarterDeck['format'] = 'standard';
  let leaderId = 'N-001';
  const counts: Record<string, number> = {};
  const unknown: string[] = [];

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith('#')) {
      const n = line.replace(/^#+\s*/, '').trim().slice(0, 32);
      if (n) name = n;
      continue;
    }
    const fmtM = line.match(/^format\s*:\s*(classic|standard|vanilla)/i);
    if (fmtM) {
      format = fmtM[1].toLowerCase() === 'classic' ? 'classic' : 'standard';
      continue;
    }
    const leadM = line.match(/^leader\s*:\s*([A-Z0-9-]+)/i);
    if (leadM) {
      const lid = leadM[1].toUpperCase();
      if (VALID_LEADER_IDS.has(lid)) leaderId = lid;
      continue;
    }
    const cardM = line.match(/^(\d+)\s*x?\s+([A-Z0-9-]+)/i);
    if (cardM) {
      const qty = Math.max(1, parseInt(cardM[1], 10));
      const id = cardM[2].toUpperCase();
      if (VALID_DECK_CARD_IDS.has(id)) {
        counts[id] = (counts[id] ?? 0) + qty;
      } else {
        unknown.push(id);
      }
    }
  }

  const max = maxCopies(format);
  for (const id of Object.keys(counts)) counts[id] = Math.min(max, counts[id]);
  if (Object.keys(counts).length === 0) {
    return {
      ok: false,
      error: unknown.length ? 'No valid card IDs found (unknown: ' + unknown.slice(0, 3).join(', ') + ').' : 'Could not parse decklist. Use lines like "4x N-002" or an NTCG1: code.',
    };
  }
  return {
    ok: true,
    deck: { key: newDeckKey(), name, format, leaderId, summonCardId: 'S-001', chakraIds: Array(5).fill('C-001'), counts },
  };
}
