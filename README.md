<p align="center">
  <img src="ui/public/naruto-logo.png" alt="Naruto Card Game" width="320" />
</p>

<h1 align="center">Naruto TCG Simulator</h1>

<p align="center">
  An unofficial, fan-made simulator for the Naruto Card Game, built mobile-first with online PvP.
</p>

<p align="center">
  <a href="https://narutotcgonline.com"><strong>Play Live</strong></a> &nbsp;·&nbsp;
  <a href="https://x.com/NarutoTCGOnline">X: @NarutoTCGOnline</a> &nbsp;·&nbsp;
  <a href="https://narutotcgonline.com/privacy">Privacy Policy</a> &nbsp;·&nbsp;
  Unofficial Fan-Made Simulator
</p>

---

## Features

- **Online PvP** on Cloudflare Workers + Durable Objects: random Quick Match queue and 4-letter Private Room codes, with reconnect support and server-enforced hidden-info redaction (hands and decks stay private).
- **Solo Duel vs AI** with three difficulty tiers (`Casual`, `Standard`, `Jonin`) and adjustable Duel Speed.
- **Deck Builder & Per-Deck Cosmetics**: customizable deck covers, Summon/Chakra cards, official card sleeves, playmats, and holo/Alt Art card skins.
- **Deterministic Rules Engine** backed by 89 automated unit and multiplayer tests.
- **Mobile-first PWA** built for portrait play on iPhone and desktop browsers.

## Project Structure

| Path | Purpose |
| --- | --- |
| `data/` | Card catalog, starter decks, art manifest, design tokens, and card art |
| `engine/` | Pure deterministic TypeScript rules engine and AI (no DOM/UI imports) |
| `server/` | Cloudflare Workers + Durable Objects multiplayer server (matchmaking, rooms, redaction) |
| `ui/` | React + Vite presentation layer and PWA assets |

## Local Development

```bash
npm install
npm test          # run engine + server tests
npm run dev       # start the Vite dev server
npm run build     # production build of the UI
```

## Credits & AI Development

- **Collin ([@D15ASTER](https://github.com/D15ASTER) / [@NarutoTCGOnline](https://x.com/NarutoTCGOnline))**: product direction, rules verification, and design.
- **AI-assisted coding (Grok Bot)**: writing and implementing the codebase.

## Disclaimer

Unofficial, non-commercial fan-made simulator. Not affiliated with, endorsed, or sponsored by Bandai Co., Ltd., Masashi Kishimoto, Shueisha, TV Tokyo, or Studio Pierrot. All Naruto characters, card artwork, names, and trademarks belong to their respective owners.
