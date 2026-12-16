# Eggverse

A free, retro 3D egg-building game platform. Play as an **Eggo** (a 6-block figure with an egg for a head) in a world of studded bricks.

Everything here is original: the Eggverse name, the Eggo, the art, the maps and the **Shell Engine** (our own small WebGL1 engine with a Canvas 2D fallback).

## What's inside

| Folder | What it is | Where it runs |
|---|---|---|
| `site/` | Website + browser game + installable mobile app (PWA). Plain HTML/CSS/JS, no build step. | Vercel (or any static host) |
| `server/` | Game server: accounts, Crumbs, catalog purchases, real-time multiplayer (WebSocket), SQLite database. | Your VPS |
| `desktop/` | Desktop client (Tauri 2) for Windows, macOS and Linux. | Built by GitHub Actions |
| `.github/workflows/desktop.yml` | Builds the desktop installers and publishes them on GitHub Releases. | GitHub |

## Nests (games)

- **Sunny Baseplate** – build with bricks (Build / Paint / Delete tools, undo, saved builds)
- **Lava Leap** – obby over animated lava, moving platforms, checkpoints, golden finish
- **Meadow Egg Hunt** – 30 hidden eggs, 3-minute timer
- **Survive the Sky** – rounds of Brick Rain, Meteor Eggs, Flood and Gusty Wind
- **Yolkton Town** – hangout town with shops and a fountain

Health bar, hotbar, chat with bubbles and filter, emotes (`/e wave`, `/e dance`, `/e cheer`), Egg Toss, player list, shift-lock camera, touch joystick + pinch zoom on phones, practice bots when offline.

## Quick start

```bash
# website only (offline mode, no server)
cd site && python3 -m http.server 8000     # open http://localhost:8000

# game server (needs Node 18+; Node 22.5+ uses built-in SQLite)
cd server && npm install && npm test && npm start
```

Then put the server's public **https** address in `site/js/config.js` (`server: 'https://...'`).

See **COMO-PUBLICAR.md** for the full deploy guide (Vercel + VPS + desktop client).

## Engine notes (Shell Engine 0.2)

- WebGL1 only (GLSL ES 1.00, no VAOs, no required extensions), so it runs on old GPUs and browsers without WebGL2.
- Static world is batched into a few big buffers; studs come from a procedural mip-mapped texture; sky clouds and lava use a procedural noise texture.
- `?renderer=canvas` forces the Canvas 2D fallback (painter's algorithm, flat shading).
- Primitive meshes: cube, egg, sphere, cylinder, cone, disc, wedge. Catalog items are described as primitives in `site/data/catalog.json`.
