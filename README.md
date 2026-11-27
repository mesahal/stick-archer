# 🏹 Stick Archer

A 1v1 physics archery duel with a Cricket League-style collection economy, built with
**TypeScript + Phaser 3**. Runs in the browser today; Android/iOS packaging comes later.

## Run it

```bash
cd phaser-game
npm install
npm run dev        # http://localhost:5173
```

Commands, controls and code layout: [`phaser-game/README.md`](phaser-game/README.md).

## Repository

| Path | What's there |
|---|---|
| [`phaser-game/`](phaser-game/) | The game: source, tests, art (`public/assets`), Firestore rules |
| [`phaser-game/docs/`](phaser-game/docs/) | Economy design, online duels and accounts |
| [`Documentation/`](Documentation/) | Status matrix and rules (`PROJECT_DOCUMENTATION.md`), decision log, Cricket League study, art prompts |
| [`designs/`](designs/) | UI mockups (`*.svg`, open `index.html`), screen specs, raw generated art |
| `AGENTS.md` | Instructions for AI coding agents (`CLAUDE.md` links to it) |

**Status:** [`Documentation/PROJECT_DOCUMENTATION.md` §3](Documentation/PROJECT_DOCUMENTATION.md#3-implementation-status-matrix).

The original Unity version was removed on 2026-11-27 (see `Documentation/DECISIONS.md`
"Unity project removed"); it is in git history before that commit.

## License

[MIT](LICENSE)
