# ECHOS // ΗΧΟΣ

**Your personal audio system.** Listen · Collect · Upload · Discover.

ECHOS is Andrew and Jade's private music library, hi-fi player and vinyl catalogue. It's the eighth app in the AERO//NEXT suite. It runs on a computer at home and is reached from phones over Tailscale.

```
 iPhone / browser ──HTTPS (Tailscale Serve)──▶ ECHOS server :8080 ──▶ Navidrome :4533 (internal)
   ECHOS web app (PWA)                          ├─ login gateway, Subsonic proxy (range streaming)
                                                ├─ uploads → /music (originals preserved)
                                                └─ SQLite: listens, vinyl, prefs, uploads
```

| Part | What it owns |
|---|---|
| **Navidrome** (open source music server) | Library scan and tags, album/artist/track ids, authenticated byte-range streaming, on-demand transcoding, and per-user favorites, ratings, playlists and play queue |
| **ECHOS server** (`server/`) | Session login, a proxy that keeps Navidrome credentials off the phone, the upload pipeline, listening sessions with real listened time, the vinyl catalogue, prefs, storage monitoring |
| **ECHOS web app** (`web/`) | Home channel, Library, Now Playing, mini player, EQ, visualizers, playlists, vinyl crate, stats, upload review |

- **Install on a MacBook Air, step by step: [docs/SETUP-MAC.md](docs/SETUP-MAC.md)**
- Setup on any home machine: [docs/SETUP.md](docs/SETUP.md)
- Architecture, storage, costs and decisions: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- API and integration contract for the rest of the suite: [docs/API.md](docs/API.md)
- Brand assets (logo, app icon, design tokens): [`brand/`](brand)

## Develop

```sh
cd web && npm install && npm run build      # → web/dist
cd ../server && npm install
ECHOS_ND_URL=http://localhost:4533 ECHOS_MUSIC_DIR=/path/to/music ECHOS_DATA_DIR=./data \
ECHOS_SECURE_COOKIES=false ECHOS_ND_ADMIN_USER=andrew ECHOS_ND_ADMIN_PASSWORD=… npm start
```
