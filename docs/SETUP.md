# Setting up ECHOS on the home server

Any always-on computer works: a Mac mini, an Intel NUC or other mini PC, a Linux box or a NAS that runs Docker. These steps take about 30 minutes.

## 1. Requirements

- Docker with Compose: Docker Desktop on macOS or Windows, or Docker Engine on Linux.
- A disk for music. See *Storage* in [ARCHITECTURE.md](ARCHITECTURE.md) to size it. Start with at least 2 TB if you're storing lossless files.
- [Tailscale](https://tailscale.com) on the server and on every phone or laptop that will use ECHOS.

## 2. Get the code and configure

```sh
git clone https://github.com/nextaero27-ops/echos.git && cd echos
cp .env.example .env            # then edit it
mkdir -p data/echos data/navidrome
```

In `.env`, set `ECHOS_MUSIC_PATH` to the music folder, and set `PUID`/`PGID` to the output of `id -u` and `id -g`. Leave the admin password for now. If you already have a music folder, point `ECHOS_MUSIC_PATH` at it and Navidrome will index it as it is. ECHOS uploads land in `Album Artist/Album (Year) [Edition]/`.

## 3. Start Navidrome and create the two accounts

```sh
docker compose up -d navidrome
```

On the server itself, open http://localhost:4533.

1. Create the first account, **andrew**. It becomes the admin.
2. Under *Settings → Users*, add **jade** as a regular user.

Then put Andrew's username and password into `.env` as `ECHOS_ND_ADMIN_USER` and `ECHOS_ND_ADMIN_PASSWORD`. ECHOS uses this account only to start a library scan after each upload.

## 4. Start ECHOS

```sh
docker compose up -d --build
docker compose logs -f echos     # expect: "Navidrome admin account ready for library scans"
```

## 5. Reach it securely from phones (Tailscale Serve)

On the server:

```sh
tailscale serve --bg 8080
tailscale serve status           # shows https://<machine>.<tailnet>.ts.net
```

That address only works for devices signed into your tailnet. Tailscale provides the HTTPS certificate, which ECHOS needs for Secure cookies, file hashing during upload, and Media Session. Install Tailscale on Andrew's and Jade's phones and sign both into the same tailnet. To give Jade a separate Tailscale login, use *Share* or invite Jade to the tailnet.

Don't use `tailscale funnel`: that would put ECHOS on the public internet.

## 6. Add to the iPhone Home Screen

Open the `https://…ts.net` address in Safari, tap Share, then **Add to Home Screen**. The icon is `web/public/icon-180.png`, made from the full-bleed artwork in `brand/echos-icon-1024.png`.

- **Audio engine.** On iPhone, ECHOS starts in **Direct** mode, which gives the most reliable lock-screen controls and background listening. **Analyzer** mode turns on the live spectrum, visualizers and EQ, but iOS may pause Web Audio when the screen locks. Switch between them under *Me*.
- **AirPlay and Bluetooth.** Both work through iOS's normal audio routing. In Safari, an AirPlay button appears in Now Playing when a target is available.

## Updating

```sh
git pull && docker compose up -d --build
```

## Backups

Back up three things: the music folder, `data/echos/` (listening history, vinyl catalogue and photos, archived originals) and `data/navidrome/` (favorites, ratings, playlists and play queues). For example, use a nightly `rsync` to a second drive, or Time Machine with Docker stopped.
