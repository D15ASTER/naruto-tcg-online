# ui/ — Phase 2 placeholder

Presentation layer only (portrait mobile, Master Duel feel, orange accent).

Rules for this folder:
- Consume read-only `GameState` snapshots and the `GameEvent[]` stream from `engine/`.
- Dispatch typed `Action`s via `applyAction`; never mutate state or re-implement rules here.
- Read colors/fonts from `data/design-tokens.json`, art paths from `data/art-manifest.json`.
- `ponytail` (frontend minimal-diff discipline) applies here and only here.
