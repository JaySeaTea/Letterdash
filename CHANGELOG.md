# Changelog

All notable changes to Letterdash are documented in this file.

This project follows [Semantic Versioning](https://semver.org/):
- **MAJOR** (`X.0.0`): Breaking protocol, WebSocket message, or room-state changes.
- **MINOR** (`x.Y.0`): Backward-compatible features and gameplay enhancements.
- **PATCH** (`x.y.Z`): Bug fixes, visual polish, and security/reliability hardening.

Keep `package.json` `"version"` and this file in sync on every release.

## [1.2.0] - 2027-01-01

### Added
- **Unified Party Game Hub (`games.tnjunction.net`):** Refactored into a single Express + WebSocket container with a shared `RoomManager`, pluggable `GameEngine` contract, and live in-room game switching (`hub:select_game`, `game:action`, `hub:state`) preserving player rosters and server-side session tokens.
- **6-Character Unambiguous Room Codes:** Upgraded code generation, validation, QR/invite links, URL deep-linking, and reconnect storage keys to 6 uppercase characters (`ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, excluding `0/O/1/I`) with cross-room collision avoidance.
- **5 New Server-Authoritative Games:** Added **10,000 (5 Dice / Farkle)**, **Shut the Box**, **Left Center Right (LCR)**, **Yahtzee** (shared 13-category scorecard, upper +35 bonus, Yahtzee +100 bonus & joker handling), and **War** (2–4 seat 52-card battle with even round-robin dealing, multi-way war tie-breakers, hidden server decks, and spectator queue).
- **Custom Hub & Per-Game Icons:** Added a dedicated **TN Junction Games** hub icon (`public/icons/hub.svg`) plus matching icons for **10,000**, **Shut the Box**, **LCR**, **Yahtzee**, and **War** alongside the existing **Letterdash** icon.
- **Hub API Catalog:** `/api/info` now includes the list of active `games` alongside `version: "1.2.0"`.

### Changed
- Preserved all existing WebSocket security controls (timing-safe server-only `sessionTokens`, Origin/Host/X-Forwarded-Host checks, 16 KB payload limit, 30 msg/s sliding-window rate limits, structured logs with zero tokens or raw answer dumps, and `noServer` `/ws` upgrades), backward-compatible Letterdash messages, and Docker deployment configuration.

## [1.1.0] - 2026-12-31

### Added
- **Per-pack prompt exhaustion:** Rooms now track used prompts per category pack server-side and exhaust all unused prompts before reshuffling and repeating, with zero duplicate prompts within the same round. Used history clears only on game reset or new room creation.
- **Prompt-by-prompt, host-led scoring:** Replaced player-by-player spotlight scoring with a synchronized prompt-by-prompt vertical list keeping players in fixed join order. Admins control Previous/Next prompt navigation, validity toggles, bonus overrides, and Finish Round; non-admin players see a live read-only view synced to the active prompt.
- **Semantic versioning & API exposure:** Adopted SemVer starting at `1.1.0`, exposed `version` from `/api/info`, and added this changelog.

### Fixed
- **10-second countdown beep cadence:** Anchored countdown scheduling directly to exact `roundEndsAt` boundaries (1 beep/sec for `10s..4s`, 2 beeps/sec for `3s..1s`, single round-end buzzer at `0s`) and kept the audio context warm during the brief final countdown to eliminate irregular suspend/resume timing and double-beeps.
