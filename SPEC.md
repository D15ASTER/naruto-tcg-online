# Naruto TCG Simulator — SPEC (single source of truth)

Standalone project. V1 = **solo play** (vs AI / hotseat), **portrait mobile**, premium (Master Duel-grade) UI in Phase 2.
Rules baseline = narutocardgamesimulator.com's provisional engine (audited Dec 17 2026; official rulebook unpublished).
Card IDs = official exburst.dev numbers. Audit artifacts: `audit/` (git-ignored, never deleted).

## 1. Folder boundaries
| Folder | Owns | May import |
|---|---|---|
| `data/` | `cards.json`, `cards.ts` (types + lookup), `starter-decks.json`, `art-manifest.json`, `design-tokens.json`, `assets/cards/`, `assets/summon-alt-arts/` | nothing |
| `engine/` | pure deterministic rules engine, effect registry, legal moves, AI, tests | `data/` only. **Zero DOM/UI imports.** |
| `ui/` | Phase 2 presentation (portrait mobile) | `engine/` public API + `data/` (read-only) |
| `scripts/` | one-shot data/art build (`build_data.py`) | `audit/` |
`ponytail` applies to `ui/` only. Never to `data/`, `engine/`, `scripts/`.

## 2. Rules summary (simulator PROVISIONAL_RULES)
- **Deck**: Standard ("Vanilla") 50 cards + 1 Leader, max 4 copies. Classic 30 + Leader, max 3. Deck = Character/EX Character cards whose color = Leader color (colorless allowed). Chakra (5) and Summon card (1) are separate resources.
- **Setup**: Leader Life 20 (all Leaders; official reveal Dec 19 2026) · 5 Chakra face-up · 1 Summon card · shuffle (seeded) · draw 5 · first player random (seeded) or preset · **only the second player** may mulligan once (hand → deck, shuffle, redraw 5) before turn 1 starts.
- **Turn counter is global** (turn 1 = first player's first turn, turn 2 = second player's first turn).
- **Phases**: Refresh (un-rest active player's Characters/Leader/Summon card, reset attack/summon/ability counters; Chakra is **not** refreshed) → Draw (1 on global turn 1, else 2) → Main → End (all Characters on both sides lose damage and temporary power/damage bonuses; pass turn).
- **Chakra**: Support costs flip face-up Chakra face-down. **Recovery** (Leader skill, global turn ≥ 2, Leader standing, not Chakra-locked): rest Leader, flip all Chakra face-up.
- **Summoning**: 1 normal summon/turn (costs no Chakra, rests Summon card). EX Characters cannot be normal summoned; pay *Summon Requirements* by trashing exactly the required own Characters (power checks use current power). EX summons don't use the normal summon. No hard Character limit (5 slots shown).
- **Summoning sickness**: a Character can't attack the turn it was summoned unless it has Rush (printed, granted, or conditional e.g. Minato at ≥10 power).
- **Support**: a Character with a Support line can be **set** face-down in one of 5 slots (any time in your Main) or **played from hand on your own turn** (needs a free slot). Activating pays Chakra and adds a chain link. Timing kinds: `main` (your Main, no attack pending), `counter` (defender during opponent's attack), `quick` (your Main with empty chain, or any open window), `response` (chain non-empty). Defender can only use **set** Supports (hand play is own-turn only).
- **Windows & priority**: declaring an attack opens a counter step with priority to the defender; a normal/EX summon opens a window for the opponent. After a link is added, priority passes to the opponent if they are the active player or have any set Support; otherwise the adder keeps it only if they can still act; else the chain resolves. Two consecutive passes (or a pass with empty chain) resolve the chain LIFO, then the pending attack.
- **Negate** (Kakashi / Shisui): removes and trashes the chain link directly below it.
- **Combat**: Characters and the Leader attack (1/turn each, attacking rests attacker). **No attacks on global turns 1–2.** Targets: enemy Leader, or an enemy Character **only if rested**. No blocking. Leader hit = attacker **Damage**; Character hit = attacker **Power**; attacker takes no damage. Character K.O.'d when damage ≥ Health. Leader attacker uses printed stats.
- **Win**: opponent Leader at 0 Life; a player who must draw from an empty deck, or whose deck is empty at a state check, loses; Kakashi's self-damage can lose you the game.

## 3. State shape (engine/types.ts)
```
GameState { format, turn, activePlayer, phase: refresh|draw|main|end, step: normal|counter,
  players: {p1,p2: PlayerState}, pendingAttack, pendingChoice, queuedChoices, owedSummonWindow,
  chain: ChainLink[], resolvingSupport, priority, consecutivePasses, awaitingMulligan,
  winner, winReason, rng (uint32 seed state), events: GameEvent[], eventSeq }
PlayerState { id, leaderId, summonCardId, life, leaderRested, leaderAttacksUsed, leaderUsedThisTurn,
  leaderCannotAttackUntilTurn, deck/hand/trash: CardInstance[], characters: (CharacterState|null)[],
  supports: (SupportSlot|null)[5], chakra: {uid,faceUp}[5], summonRested, summonsUsedThisTurn,
  mulliganDone, chakraLockedUntilTurn }
CharacterState { uid, cardId, rested, damage, summonedOnTurn, powerBonus, damageBonus, attacksUsed,
  cannotAttackUntilTurn, rushUntilTurn, activatedThisTurn, powerDoubledUntilTurn,
  supportImmuneUntilTurn, supportImmuneFrom, effectsNegated }
```
State is never mutated: `applyAction(state, action)` returns a new state (or the same reference if illegal). Determinism: mulberry32 PRNG + Fisher–Yates; same seed + same actions ⇒ identical state/events.

## 4. Action model
`MULLIGAN{keep}` · `SUMMON{handUid}` · `SUMMON_EX{handUid, payment: uid[]}` · `SET_SUPPORT{handUid}` · `ACTIVATE_SUPPORT{slot, targets?}` · `ACTIVATE_SUPPORT_FROM_HAND{handUid, targets?}` · `ACTIVATE_CHARACTER{uid}` · `LEADER_EFFECT` · `RECOVERY` · `DECLARE_ATTACK{attackerKind, attackerUid, targetKind, targetUid}` · `PASS` · `RESOLVE_CHOICE{key|null}` · `END_TURN`
All carry `player`. `getLegalActions(state, player)` enumerates every legal action (incl. EX payment sets and Support target sets); `deciderOf(state)` says who must act.

## 5. Event / VFX hook stream
Every transition appends typed `GameEvent`s (`{seq, turn, type, player, cardId?, characterName?, ...}`) to `state.events`; `step()` returns just the new ones. Types: `game_start, mulligan, turn_start, phase, draw, summon, ex_summon, summon_requirement_paid, set_support, support_activated, chain_resolve, negate, leader_effect, character_ability, power_change, recovery, attack_declared, attack_interrupted, damage, life_change, ko, bounce, reveal, freeze, choice_requested, support_no_effect, chakra_lock, deck_out, win`.
Phase 2 maps `type` + `cardId`/`characterName` to character-specific VFX (finishing-touches phase).

## 6. Card schema (data/cards.json)
`{ id (official), simId, name{en,fr,ja}, type: leader|character|ex_character|chakra|summon, color: red|blue|green|null, rarity, printedRarity, stats{damage,power,health,life}, traits[], skills[{labels[], text{en,fr,ja}}], support{cost,name{},timing,timingKind,text{}}|null, keywords[], artist, category: playable|sample|resource, variantOf, setCode, art: assets path }`
Effects are **not** data-driven text: `engine/effects.ts` is a registry keyed by official ID (mirrors the simulator's hardcoded-by-ID logic).

## 7. Ruling edge cases (flagged — mirror the simulator for now; confirm when the official rulebook lands)
1. **Deck-out**: a player with an empty deck at any state check loses — including right after drawing their last card — not only on a failed draw (simulator `checkDeaths`).
2. **Support targets lock at activation** ("Choose …:"). "Up to" Supports may lock 0 targets and then do nothing (the simulator would re-prompt at resolution). Locked targets are not re-checked for "rested" at resolution (simulator parity); a target that left the field = no effect.
3. **Defender can only use Supports already set**; playing a Support from hand is own-turn only. So counter cards must be set in advance.
4. A **summon window opens after every normal/EX summon** even if the opponent has nothing to play (they must PASS) — Phase 2 UI may auto-pass when `getLegalActions` is only PASS.
5. **Chakra never refreshes on its own**; only Recovery. Recovery rests the Leader (no Leader attack after); attacking rests the Leader (no Recovery after).
6. **N-001 Leader effect has no Once-Per-Turn label** → repeatable while you have face-up Chakra; cancelling the target still spends the Chakra; it may target either side's Character.
7. **Leader attackers use printed stats** (bonuses only apply to Characters).
8. **Interrupted attacks** (Shikamaru) still spend the attacker's attack and leave it rested.
9. **Shisui's lock only blocks Recovery** (the engine's only face-up effect); lasts through the end of the Shisui player's next turn.
10. **N-003 Naruto EX search** includes EX and SAMPLE "Naruto Uzumaki" cards; the deck is not shuffled afterwards (simulator parity).
11. **N-014 On Summon K.O.** is mandatory if any target exists and may hit your own Characters (incl. itself).
12. **No hard Character limit** (5 slots shown; extra slots are appended).
13. **No attacks on global turns 1–2** (neither player attacks on their first turn); only global turn 1 draws 1.
14. **Itachi freeze** = "cannot attack through global turn+1" (exactly the opponent's next turn when summoned on your turn).
15. **Suigetsu immunity** applies only to the opponent's Support effects while a chain resolves; it doesn't protect Suigetsu itself.
16. **Double power** = 2 × printed power + bonuses (`doublePowerUsesPrintedPower`). Life can exceed 20 (Karin).
17. **SAMPLE-10 Tsunade is green** — there is no green Leader yet, so it can't be in a legal deck (works in sandbox/skipValidation).
18. **EX payment** is chosen in one action (`SUMMON_EX{payment}`) instead of the simulator's step-by-step prompt; legality (exact match, current power) is identical.
19. **Solo AI** is a greedy 1-ply evaluator with chain/choice rollout: it rarely uses N-001/N-012 Leader effects or Ino's team boost (no lookahead). Fine for V1; upgrade later.

## 8. Data facts (Milestone 2)
- 46 catalog entries: 34 gameplay cards (2 Leaders, 16 Characters, 4 EX, 12 SAMPLE vanilla Characters incl. exburst-only SAMPLE-11/12) + 12 resource cards (Chakra/Summon incl. promo variants).
- Art: per card, larger pixel area wins (`data/art-manifest.json` records source, URL, both sizes). 36 kept from the simulator, 5 upgraded from exburst.dev (PCC0-C-002..005, PCC0-S-001), 5 exburst-only entries. exburst "hd" tier is 600 px wide, so most simulator art (744–880 px) is better.
- Summon alt arts (`data/assets/summon-alt-arts/`): 7 artwork-only promos SAMPLE-19..25 + printed Summon variants PCC0-S-001, SP-001 = 9.
- Chakra promo variants (PCC0-C-001..005, CP-001, CP-001-YANKEES, CP-001-CON) are cosmetic Chakra arts.

## 9. Commands
`npm test` (Vitest) · `npm run typecheck` (tsc --noEmit) · `npm run data:build` (rebuild data/ from audit/ + exburst art pass).
