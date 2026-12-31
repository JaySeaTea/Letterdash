# Changelog

All notable changes to Letterdash are documented in this file.

This project follows [Semantic Versioning](https://semver.org/):
- **MAJOR** (`X.0.0`): Breaking protocol, WebSocket message, or room-state changes.
- **MINOR** (`x.Y.0`): Backward-compatible features and gameplay enhancements.
- **PATCH** (`x.y.Z`): Bug fixes, visual polish, and security/reliability hardening.

Keep `package.json` `"version"` and this file in sync on every release.

## [1.1.0] - 2026-12-31

### Added
- **Per-pack prompt exhaustion:** Rooms now track used prompts per category pack server-side and exhaust all unused prompts before reshuffling and repeating, with zero duplicate prompts within the same round. Used history clears only on game reset or new room creation.
- **Prompt-by-prompt, host-led scoring:** Replaced player-by-player spotlight scoring with a synchronized prompt-by-prompt vertical list keeping players in fixed join order. Admins control Previous/Next prompt navigation, validity toggles, bonus overrides, and Finish Round; non-admin players see a live read-only view synced to the active prompt.
- **Semantic versioning & API exposure:** Adopted SemVer starting at `1.1.0`, exposed `version` from `/api/info`, and added this changelog.

### Fixed
- **10-second countdown beep cadence:** Anchored countdown scheduling directly to exact `roundEndsAt` boundaries (1 beep/sec for `10s..4s`, 2 beeps/sec for `3s..1s`, single round-end buzzer at `0s`) and kept the audio context warm during the brief final countdown to eliminate irregular suspend/resume timing and double-beeps.
