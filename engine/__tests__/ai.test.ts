import { describe, expect, it } from 'vitest';
import { runAiMatch } from '../sim';
import { STARTER_DECKS, expandCounts } from '../../data/starter-decks';
import type { Format } from '../types';

const d = (key: string) => { const x = STARTER_DECKS.find((y) => y.key === key)!; return { leaderId: x.leaderId, cardIds: expandCounts(x.counts), summonCardId: x.summonCardId, chakraIds: x.chakraIds }; };
const standard = STARTER_DECKS.filter((x) => x.format === 'standard').map((x) => x.key);

describe('Solo AI full matches', () => {
  const pairs: [string, string, Format][] = [];
  for (const a of standard) for (const b of standard) pairs.push([a, b, 'standard']);
  pairs.push(['classic-red', 'classic-blue', 'classic'], ['classic-blue', 'classic-red', 'classic']);
  for (const [a, b, format] of pairs) {
    it(a + ' vs ' + b + ' completes cleanly over 5 seeds', () => {
      for (let seed = 1; seed <= 5; seed += 1) {
        const r = runAiMatch({ seed: seed * 7919, format, decks: { p1: d(a), p2: d(b) } });
        expect(r.state.winner).not.toBeNull();
        expect(['life', 'deck_out', 'self_damage']).toContain(r.state.winReason);
        expect(r.events.at(-1)?.type).toBe('win');
        expect(r.events.every((e, i) => i === 0 || e.seq === r.events[i - 1].seq + 1)).toBe(true);
      }
    });
  }
  it('AI matches are deterministic per seed', () => {
    const o = { seed: 2026, decks: { p1: d('teamTen'), p2: d('uchihaIllusion') } };
    const x = runAiMatch(o), y = runAiMatch(o);
    expect(x.actions).toEqual(y.actions);
    expect(x.state.winner).toBe(y.state.winner);
  });
  it('emits VFX hook events with card identity for every key transition', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 10; seed += 1) {
      const r = runAiMatch({ seed, decks: { p1: d('mountMyoboku'), p2: d('theTaka') } });
      for (const e of r.events) {
        seen.add(e.type);
        if (['summon', 'ex_summon', 'support_activated', 'attack_declared', 'ko'].includes(e.type)) {
          expect(e.cardId).toBeTruthy(); expect(e.characterName).toBeTruthy();
        }
      }
    }
    for (const t of ['draw', 'summon', 'attack_declared', 'damage', 'ko', 'win']) expect(seen.has(t), t).toBe(true);
  });
});
