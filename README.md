<p align="center">
  <img src="ui/public/assets/ntcgo-logo.png" alt="Naruto TCG Online (NTCGO)" width="340" />
</p>

<h1 align="center">Naruto TCG Online (NTCGO) — Naruto TCG Simulator</h1>

<p align="center">
  Free, mobile-first browser simulator for the Naruto Trading Card Game with Solo AI and Online PvP.
</p>

<p align="center">
  <a href="https://narutotcgonline.com/"><strong>Play Free Now</strong></a> &nbsp;·&nbsp;
  <a href="https://narutotcgonline.com/how-to-play/">How to Play &amp; Rules</a> &nbsp;·&nbsp;
  <a href="https://narutotcgonline.com/cards/">Card List</a> &nbsp;·&nbsp;
  <a href="https://narutotcgonline.com/faq/">FAQ</a> &nbsp;·&nbsp;
  <a href="https://x.com/NarutoTCGOnline">X: @NarutoTCGOnline</a> &nbsp;·&nbsp;
  <a href="https://narutotcgonline.com/privacy/">Privacy Policy</a>
</p>

---

## Play Online

Play directly in your browser on iPhone, Android, or desktop with no download required at **[narutotcgonline.com](https://narutotcgonline.com/)**.

## Features

- **Online PvP Multiplayer** powered by Cloudflare Workers + Durable Objects: random Quick Match queue and 4-letter Private Room codes, reconnect support, and server-enforced hidden-information redaction (hands and decks stay private).
- **Solo Duel vs. AI** with three difficulty tiers (`Casual`, `Standard`, `Jonin`), Rock-Paper-Scissors turn order, and adjustable Duel Speed.
- **Classic & Vanilla Formats**: build and play **30-card Classic** or **50-card Vanilla** decks with 20-Life Leaders.
- **Deck Builder & Cosmetics**: per-deck covers, Summon and Chakra cards, official card sleeves, playmats, and interactive holo/Alt Art/Gold Holo foil cards.
- **Deterministic Rules Engine** backed by 104 automated unit and multiplayer tests.
- **Mobile-First PWA** designed for portrait play on iPhone and desktop browsers.

## Guides & Resources

- **[How to Play & Rules](https://narutotcgonline.com/how-to-play/)** — Turn structure, 20-Life Leaders, Chakra & Recovery, and Classic vs. Vanilla format rules.
- **[Card Database](https://narutotcgonline.com/cards/)** — Released Leaders, Characters, EX, Chakra, and Summon cards with stats and effects.
- **[Frequently Asked Questions](https://narutotcgonline.com/faq/)** — Mobile support, Online PvP, accounts, and deck customization.

## Project Structure

| Path | Purpose |
| --- | --- |
| `data/` | Card catalog, starter decks, art manifest, design tokens, and card art |
| `engine/` | Pure deterministic TypeScript rules engine and AI (no DOM/UI imports) |
| `server/` | Cloudflare Workers + Durable Objects multiplayer server (matchmaking, rooms, redaction) |
| `ui/` | React + Vite presentation layer, static SEO pages, and PWA assets |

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
