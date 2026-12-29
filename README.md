<p align="center">
  <img src="./public/favicon.svg" alt="Letterdash logo" width="96" height="96" />
</p>

<h1 align="center">Letterdash</h1>

<p align="center">
  A modern, mobile-first multiplayer Scattergories-style word party game built for phones, laptops, and living-room game nights.
</p>

---

## Overview

**Letterdash** lets friends and family scan a QR code (or type a 4-character room code) to jump straight into a live, synchronized game room—no accounts, downloads, or sign-ups required.

The first player to join automatically becomes the **Admin** and plays alongside everyone else. The Admin sets the timer, number of rounds, and category pack, rolls the letter die, starts each round, and guides the group through scoring player by player.

## Features

- **Instant QR & Room Code Joining**: Players join from any browser via a scannable QR code (`?room=CODE`) or a 4-character code.
- **Admin Controls (Player-Host)**: The first player in the room plays and manages round settings, letter rolls, early round ends, and scoring navigation. If the Admin disconnects, host control automatically transfers after a 15-second grace period.
- **Flexible Round Setup**:
  - Timer presets (`60s–180s`) plus custom durations (`15s–600s`)
  - Configurable round count and categories per round (`6`, `8`, `10`, or `12`)
  - Animated letter die with **Classic 20** (excludes `Q, U, V, X, Y, Z`) or **All 26** letters and optional **No Repeats**
- **Built-in & Custom Category Packs**: Includes 5 built-in packs (94 categories total) plus a custom pack manager saved in your browser's `localStorage` (create, edit, rename, delete).
- **Real-Time Synchronized Play**:
  - Server-synced countdown clock across all connected devices
  - Free navigation between any category via a numbered jump strip and **Focus** / **List** view toggle
  - Auto-saving answers with live letter and alliteration hints
  - Synthesized Web Audio cues: louder countdown beeps in the final 10 seconds and a chime + spoken *"One minute remaining"* alert (plus a brief 5-second banner) for rounds longer than 90 seconds
- **Guided Self-Scoring & Auto-Flagging**:
  - The Admin advances player by player in a scoring spotlight
  - Duplicate answers are automatically normalized (ignoring case, punctuation, accents, and leading articles like `a`, `an`, `the`) and flagged
  - Multi-word alliteration automatically awards **+1 per matching significant word** (ignoring filler words), with an unbounded `-` / `+` bonus stepper and Admin override
  - One-tap **Confirm All Auto-Scores** for fast rounds
- **Leaderboards & Themes**: Between-round standings, a final winner podium with round-by-round breakdown, and a persistent **Light / Dark** mode toggle (keeping the QR code quiet zone bright white for reliable scanning).

## Built-in Category Packs

| Pack | Categories | Description |
| --- | :---: | --- |
| Classic Game Night | 24 | Crowd-pleasing staples for mixed groups and fast rounds |
| Pop Culture & Media | 18 | Movies, music, games, viral moments, and fictional worlds |
| Food & Travel | 18 | Dishes, drinks, destinations, and adventures on the road |
| Everyday Life | 18 | Things around the house, errands, hobbies, and office banter |
| Wildcard Party | 16 | Playful prompts that reward clever wordplay and alliteration |

## Scoring Rules

- **Unique valid answer**: `+1` point
- **Duplicate answer**: `0` points (auto-detected after stripping case, punctuation, diacritics, and leading `a` / `an` / `the`)
- **Alliteration bonus**: `+1` point for each matching word in multi-word answers (ignoring common filler words: `a`, `an`, `the`, `of`, `in`, `on`, `at`, `to`, `for`, `with`, `and`, `or`, `by`, `from`, `as`, `into`, `over`, `vs`, `de`, `la`, `le`, `del`)
- Players score their own spotlighted answers, and the Admin can adjust any score before advancing.

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Lucide icons
- **Backend**: Node.js, Express, WebSockets (`ws`)
- **Utilities**: `qrcode` (local QR generation), Web Audio API, Web Speech API (`speechSynthesis`)

## Running Locally

### Prerequisites

- **Node.js 20+** (Node 22 recommended)
- `npm`

### Setup

```bash
npm install
npm run dev
```

By default the server listens on port `3000` (`http://localhost:3000`). If port `3000` is already in use on your machine, start it on another port:

```bash
PORT=3001 npm run dev
```

To let phones on your local Wi-Fi join, open the URL using your computer's local LAN IP address (e.g., `http://192.168.1.x:3001`) so the generated QR code points to an address other devices on the network can reach.

### Useful Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Runs the Express + WebSocket + Vite dev server (`tsx server.ts`) |
| `npm run build` | Builds the frontend bundle into `dist/` |
| `npm run lint` | Runs TypeScript type-checking (`tsc --noEmit`) |
| `npx tsx --test src/game/rules.test.ts` | Runs unit tests for scoring, normalization, letters, and audio cues |

## Deploying for Friends & Family

Because **Letterdash** uses a live Express + WebSocket (`/ws`) server to synchronize rooms and timers, deploy it to a **Node.js host that supports WebSockets** rather than a static-only host like GitHub Pages.

Compatible options include **Render**, **Railway**, **Fly.io**, and **Google Cloud Run**.

### Production Build & Start Settings

- **Build command**: `npm install && npm run build`
- **Start command**: `NODE_ENV=production npx tsx server.ts`
- **Environment variables**: See `.env.example` below

> **Note on scaling**: Active game rooms are stored in memory on the server process. Run a single server instance (no multi-instance autoscaling without a shared store) so every player in a room connects to the same game state.

### Environment Variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | Port the HTTP/WebSocket server listens on (hosts like Render/Railway/Cloud Run set this automatically) |
| `APP_URL` | *(optional)* | Optional public base URL reported by `/api/info` |
| `GEMINI_API_KEY` | *(unused)* | Included by the starter template; not used by Letterdash gameplay |

Once deployed, open the live URL—the lobby QR code and **Copy / Share** links automatically use your live site's origin.

## Project Structure

```text
├── public/                 # Favicon, SVG logo, and Apple touch icon
├── src/
│   ├── components/         # Lobby, QR card, die roller, play, scoring, leaderboard UI
│   ├── game/               # Shared types, built-in packs, pure game rules & unit tests
│   ├── hooks/              # WebSocket client hook with reconnect and clock sync
│   ├── utils/              # Web Audio sound effects & 1-minute speech alert
│   ├── App.tsx             # App shell, routing by phase, and light/dark theme toggle
│   └── index.css           # Tailwind v4 setup, theme variables, and animations
├── server.ts               # Express + WebSocket authoritative room server
├── index.html              # HTML entry point, metadata, and fonts
├── PRIVACY.md              # Privacy policy for players and hosts
└── .env.example            # Example environment variables
```

## Privacy

**Letterdash** does not require accounts, passwords, or email addresses, and does not use analytics or advertising trackers. See [PRIVACY.md](./PRIVACY.md) for full details on temporary in-memory game data and local browser storage.
