# Privacy Policy

**Last updated:** December 28, 2026

**Letterdash** is a casual, real-time multiplayer word game designed to be played with friends and family without creating accounts or sharing personal information. This policy explains what data is processed while playing and how it is stored.

---

## Summary

- **No accounts or sign-ins**: Letterdash does not ask for your email address, password, phone number, or legal name.
- **No database**: Active game state exists only in temporary server memory while a room is open.
- **No analytics or ads**: The app does not include advertising networks, tracking pixels, or third-party analytics scripts.
- **No AI or external answer processing**: Game answers and scoring run directly between players and the game server—your answers are not sent to external AI APIs.

---

## 1. Data Processed Temporarily on the Game Server

To synchronize multiplayer rooms over WebSockets (`/ws`), the server keeps the following data **in memory only**:

- A randomly generated **player ID** (to recognize your device if you briefly refresh or reconnect)
- The **display name** you type when creating or joining a room
- Your **room code**, **Admin status**, and connection status
- Active **round settings** and **category lists** (including any custom category list the Admin selects for that room)
- **Answers** submitted during a round and **scoring selections** during the scoring phase
- **Round scores and leaderboard history** for the active room

### Retention & Deletion

- There is no permanent server database.
- Rooms with **no connected players** are automatically removed from memory during periodic cleanup after **4 hours** of inactivity.
- Restarting or redeploying the server immediately clears all active rooms and gameplay data.

Because answers and display names are shared in real time with everyone in the same room, **do not enter sensitive personal, financial, or confidential information** in a game room.

---

## 2. Data Stored Locally in Your Browser

Letterdash uses your browser's `localStorage` purely for convenience and user preferences. This data stays on your device unless you actively join a room (which shares your display name and selected custom pack with that room).

| Key | Purpose |
| --- | --- |
| `letterdash.playerId.v1` | Random device identifier for reconnecting to an active room |
| `letterdash.playerName.v1` | Remembers your last-used display name |
| `letterdash.lastRoom.v1` | Helps rejoin your most recent room after a refresh |
| `letterdash.customPacks.v1` | Stores custom category packs you create or edit |
| `letterdash.muted.v1` | Remembers your sound mute preference |
| `letterdash.theme.v1` | Remembers your Light / Dark theme preference |

You can delete all locally stored data at any time by clearing site data for the app in your browser settings.

---

## 3. Browser Features & External Requests

- **QR Codes**: Generated locally inside your browser using the `qrcode` library. Room URLs are not sent to an external QR-code service.
- **Audio & Voice Alerts**: Countdown beeps are synthesized locally using the browser's **Web Audio API**, and the optional *"One minute remaining"* alert (for rounds longer than 90 seconds) uses the browser's built-in **Web Speech API** (`speechSynthesis`). Letterdash never requests microphone access or records audio.
- **Google Fonts**: The app loads typography (`Bricolage Grotesque`, `DM Sans`, and `JetBrains Mono`) from `fonts.googleapis.com` / `fonts.gstatic.com`. When your browser fetches these fonts, Google may receive standard HTTP request information (such as your IP address and browser user agent) subject to [Google's Privacy Policy](https://policies.google.com/privacy).

---

## 4. Hosting Provider Logs

If you play on a hosted instance (such as Render, Railway, Fly.io, Google Cloud Run, or another community-run server), that hosting provider may collect standard infrastructure logs (such as IP addresses, request timestamps, and connection metadata) to operate and secure the service. Those logs are governed by the hosting provider's and instance operator's own privacy practices.

---

## 5. Children's Privacy

Letterdash does not knowingly collect personal contact information from anyone, including children. Players should use nicknames or first names and avoid sharing personal details inside game rooms.

---

## 6. Changes & Contact

If this policy changes as the project evolves, the updated version will be published in this file with a revised **Last updated** date. For questions, bug reports, or privacy concerns about the open-source code, please open an issue in the project's public GitHub repository.
