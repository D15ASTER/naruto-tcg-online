// Server-side deck & cosmetics validation using the authoritative engine + card catalog.
import { getCard } from '../../data/cards';
import { STARTER_DECKS, expandCounts } from '../../data/starter-decks';
import { validateDeck } from '../../engine/engine';
import { RULES } from '../../engine/rules';
import type { DeckList, Format, Ruleset } from '../../engine/types';
import type { DeckPayload, PlayerCosmetics } from './protocol';

export type DeckValidationResult =
  | { ok: true; format: Format; ruleset: Ruleset; deck: DeckList }
  | { ok: false; errors: string[] };

const DEFAULT_SUMMON_ID = 'S-001';
const DEFAULT_CHAKRA_ID = 'C-001';

export function resolveAndValidateDeck(payload: DeckPayload | undefined | null): DeckValidationResult {
  if (!payload || typeof payload !== 'object') {
    return { ok: false, errors: ['Missing deck payload'] };
  }

  let format: Format = payload.format === 'classic' ? 'classic' : 'standard';
  if (payload.ruleset !== undefined && payload.ruleset !== 'gencon26' && payload.ruleset !== 'jumpfesta27') {
    return { ok: false, errors: ['Invalid ruleset: ' + String(payload.ruleset)] };
  }
  const ruleset: Ruleset = payload.ruleset === 'jumpfesta27' ? 'jumpfesta27' : 'gencon26';
  let deck: DeckList;

  if (typeof payload.starterKey === 'string' && payload.starterKey.length > 0 && !payload.cardIds && !payload.counts) {
    const starter = STARTER_DECKS.find((d) => d.key === payload.starterKey);
    if (!starter) return { ok: false, errors: ['Unknown starter deck: ' + payload.starterKey] };
    format = starter.format;
    deck = {
      leaderId: starter.leaderId,
      cardIds: expandCounts(starter.counts),
      summonCardId: starter.summonCardId,
      chakraIds: [...starter.chakraIds],
    };
  } else {
    if (payload.format !== undefined && payload.format !== 'standard' && payload.format !== 'classic') {
      return { ok: false, errors: ['Invalid format: ' + String(payload.format)] };
    }
    if (typeof payload.leaderId !== 'string' || !payload.leaderId) {
      return { ok: false, errors: ['Missing leaderId'] };
    }

    let cardIds: string[] = [];
    if (Array.isArray(payload.cardIds)) {
      if (!payload.cardIds.every((id) => typeof id === 'string')) {
        return { ok: false, errors: ['cardIds must be an array of strings'] };
      }
      cardIds = [...payload.cardIds];
    } else if (payload.counts && typeof payload.counts === 'object') {
      const counts: Record<string, number> = {};
      for (const [id, n] of Object.entries(payload.counts)) {
        if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > 60) {
          return { ok: false, errors: ['Invalid card count for ' + id] };
        }
        if (n > 0) counts[id] = n;
      }
      cardIds = expandCounts(counts);
    } else {
      return { ok: false, errors: ['Deck must include cardIds, counts, or starterKey'] };
    }

    const errors: string[] = [];
    let summonCardId = DEFAULT_SUMMON_ID;
    if (payload.summonCardId !== undefined) {
      const sc = typeof payload.summonCardId === 'string' ? getCard(payload.summonCardId) : undefined;
      if (!sc || sc.type !== 'summon') {
        errors.push('Invalid summonCardId: ' + String(payload.summonCardId));
      } else {
        summonCardId = sc.id;
      }
    }

    let chakraIds = Array<string>(RULES.chakraCount).fill(DEFAULT_CHAKRA_ID);
    if (payload.chakraIds !== undefined) {
      if (!Array.isArray(payload.chakraIds) || payload.chakraIds.length !== RULES.chakraCount) {
        errors.push('chakraIds must have exactly ' + RULES.chakraCount + ' cards');
      } else {
        const validChakra: string[] = [];
        for (const cid of payload.chakraIds) {
          const cc = typeof cid === 'string' ? getCard(cid) : undefined;
          if (!cc || cc.type !== 'chakra') errors.push('Invalid chakra card: ' + String(cid));
          else validChakra.push(cc.id);
        }
        if (validChakra.length === RULES.chakraCount) chakraIds = validChakra;
      }
    }

    if (errors.length > 0) return { ok: false, errors };
    deck = { leaderId: payload.leaderId, cardIds, summonCardId, chakraIds };
  }

  const check = validateDeck(deck, format);
  if (!check.ok) return { ok: false, errors: check.errors };
  return { ok: true, format, ruleset, deck };
}

export function sanitizeName(name: unknown, fallback: string): string {
  if (typeof name !== 'string') return fallback;
  const trimmed = name.trim().replace(/[\r\n\t]+/g, ' ').slice(0, 24);
  return trimmed.length > 0 ? trimmed : fallback;
}

export function sanitizeCosmetics(raw: unknown): PlayerCosmetics {
  if (!raw || typeof raw !== 'object') return {};
  const obj = raw as Record<string, unknown>;
  const out: PlayerCosmetics = {};
  if (typeof obj.summon === 'string' && obj.summon.length <= 32) out.summon = obj.summon;
  if (typeof obj.chakra === 'string' && obj.chakra.length <= 32) out.chakra = obj.chakra;
  if (typeof obj.sleeve === 'string' && obj.sleeve.length <= 32) out.sleeve = obj.sleeve;
  if (typeof obj.playmat === 'string' && obj.playmat.length <= 32) out.playmat = obj.playmat;
  if (obj.cardSkins && typeof obj.cardSkins === 'object' && !Array.isArray(obj.cardSkins)) {
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(obj.cardSkins as Record<string, unknown>)) {
      if (typeof k === 'string' && typeof v === 'string' && k.length <= 32 && v.length <= 32) {
        clean[k] = v;
      }
    }
    if (Object.keys(clean).length > 0) out.cardSkins = clean;
  }
  return out;
}
