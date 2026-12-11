# ECHOS architecture

## Why a home server

The infrastructure audit on 2026-12-11 found:

- **Bibliotheke** and the other suite apps are Claude artifacts, which use artifact storage for uploads and data.
- **Artifact storage can't hold audio.** It rejects every audio format (mp3, flac, wav, m4a, ogg, opus), caps files at 32 MB, and doesn't let a page fetch from other hosts. Persistent music, authenticated streaming and byte-range delivery therefore need separate infrastructure.
- **KINEMA's media backend wasn't reachable** from this environment: no artifact or repository was found. When KINEMA's backend exists, ECHOS can share its storage host. The Navidrome + ECHOS-server split already keeps audio records separate from video records.

Andrew chose a home server running **Navidrome** (open source, Subsonic/OpenSubsonic API) behind an **ECHOS companion server**.

## Components and data ownership

| Data | Owner | Where it lives |
|---|---|---|
| Audio files (originals) | Music folder | `ECHOS_MUSIC_PATH`. Never re-encoded |
| Archived originals of re-tagged uploads | ECHOS | `data/echos/originals/<sha256>.<ext>` |
| Albums, artists, tracks, tags, ids | Navidrome | `data/navidrome/navidrome.db` (rebuilt from files) |
| Favorites, ratings, playlists, play queue (per person) | Navidrome | `data/navidrome` |
| Listening sessions (seconds actually heard) | ECHOS | `data/echos/echos.db` → `listens` |
| Vinyl catalogue, per-person record ratings, photos | ECHOS | `echos.db` → `vinyl`, `vinyl_ratings`; `data/echos/vinyl/<id>/` |
| Audio prefs (EQ, engine, visualizer), upload log | ECHOS | `echos.db` → `prefs`, `uploads` |
| Sessions (hashed ids + Subsonic salt/token, no passwords) | ECHOS | `echos.db` → `sessions` |

## Request flow and security

- Phones reach only ECHOS (`:8080`) through Tailscale Serve (HTTPS, tailnet members only). Navidrome listens on `127.0.0.1` and the internal Docker network.
- **Login.** The username and password go to Navidrome's `/auth/login`. ECHOS stores Navidrome's Subsonic salt+token pair server-side, never the password, and issues a random 256-bit session id. The cookie is `HttpOnly`, `SameSite=Strict` and `Secure`, and the database stores only a SHA-256 of it. Login attempts are rate-limited.
- **`/rest/*` proxy.** ECHOS checks each call against an allow-list of Subsonic methods, removes any credentials the client sent, injects the session's credentials, and forwards `Range` / `If-*` headers so streaming and seeking work without downloading whole files. Admin methods such as `createUser` are refused. **No media URL works without a session**, so private music is never exposed through a public link. Navidrome sharing is disabled.
- **CSRF.** Every state-changing `/api` call needs an `x-echos: 1` header on top of the SameSite cookie.
- **Headers.** CSP is `default-src 'self'` (plus Google Fonts), with `frame-ancestors 'none'`, `nosniff` and `Referrer-Policy: same-origin`.
- **Profiles.** Each device can hold sessions for both people, and *Me → Switch profile* changes only which session is active. Every per-person record is keyed by the Navidrome user id, so switching can't overwrite the other person's data.

## Upload pipeline

`SELECT FILES → EXTRACT METADATA → REVIEW → UPLOAD → ADD TO LIBRARY`

1. **Select.** Choose files, a folder, or drag and drop. Folder `cover.jpg`/`folder.jpg` images are picked up as album art.
2. **Extract.** `music-metadata` reads the tags and the embedded artwork in the browser. The browser also computes SHA-256 when it can (secure context, file under 1.5 GB).
3. **Review.** Files are grouped into albums. Every tag can be edited, and an **Edition** field keeps remasters and alternate releases apart: it becomes part of the folder name and the `albumversion` tag that Navidrome uses to split albums. The duplicate check comes back as either an *exact* match (same hash; unticked by default) or a *similar* title in another album, which is flagged but never merged. The screen shows the storage needed against the server's free space.
4. **Upload.** Files go up one at a time with real progress. The server re-hashes each file (and rejects any that changed in transit), runs `ffprobe` to verify that it really is audio (FLAC, ALAC, PCM WAV/AIFF, MP3, AAC, Vorbis, Opus) and records the verified codec, sample rate, bit depth, channels and bitrate.
   - **If nothing was corrected,** the file is moved into the library byte-for-byte.
   - **If tags were corrected,** the untouched original is archived and the library copy gets new tags through `ffmpeg -c copy`. That stream copy rewrites only the metadata; the audio data is not re-encoded.
5. **Add to library.** ECHOS starts a Navidrome scan and waits for it to finish.

## Playback

- **Original first.** The browser asks for `format=raw` (the original file, byte-range) whenever it can decode the codec (`canPlayType`). Otherwise Navidrome transcodes on the fly, to FLAC for lossless sources (ALAC or AIFF in Chrome, for example) or to AAC 256. Transcoded playback is labelled **Transcoded** in Now Playing and Details, and seeking past the buffer restarts the stream with `timeOffset`.
- **Near-gapless.** Two `<audio>` elements alternate: the next track preloads about 25 s before the current one ends and starts on `ended`. This is near-gapless, not sample-accurate. True gapless needs decoded-buffer scheduling, which doesn't work with streamed files of this size.
- **Engines.** *Direct* is the plain media element: nothing processes the audio, and iOS background playback is most reliable. *Analyzer* routes audio through Web Audio for the AnalyserNodes (spectrum, oscilloscope, VU meters, rings, landscape, vinyl) and the 10-band EQ. When the EQ is off it is fully bypassed. Auto headroom sets the preamp to minus your largest boost, and a clip LED reads the real post-EQ peak. Visualizers draw only analyser data and show nothing when no analyser is running.
- **Honest labels.** ECHOS never calls playback "bit-perfect". Details shows the Web Audio context's sample rate, because the browser may resample.
- **Continuity.** Media Session provides lock-screen metadata, play/pause/next/previous/seek and position state. The queue and position are saved locally and with Navidrome's `savePlayQueue`, so they survive reloads and carry across devices. Autoplay rules are respected: after a reload ECHOS restores to *paused* and waits for a tap.

## Listening analytics

The player measures real played time (wall-clock while unpaused and not seeking, capped per tick) and reports it every 15 s and on pause, track change and page hide.

- A **play** counts from 30 s or half the track, whichever is shorter.
- **Completed** means at least 90% heard.
- ECHOS scrobbles to Navidrome, which drives *Most played*, only after at least half the track or 4 minutes has actually been heard.
- Stats query `listens` only. Nothing is imported, estimated or backfilled, and days are the listener's local calendar days.

## Storage

These are typical sizes; actual sizes vary with the music:

| Format | Per track (4 min) | Per album (~12 tracks) | 1,000 albums |
|---|---|---|---|
| MP3 320 / AAC 256 | ~9 MB | ~100 MB | ~100 GB |
| FLAC 16-bit/44.1 kHz | ~25–35 MB | ~300–400 MB | ~350 GB |
| FLAC 24-bit/96 kHz | ~80–110 MB | ~1–1.3 GB | ~1.2 TB |
| WAV/AIFF 16/44.1 (uncompressed) | ~40 MB | ~500 MB | ~500 GB |

Re-tagged uploads use twice their size, because the original and the library copy are both kept. Vinyl photos are about 2–5 MB each. `GET /api/storage` and *Me → Storage* report the actual bytes and the free space.

## Operating costs

- **Software:** Navidrome, ECHOS and Tailscale's free Personal plan cost nothing. Check Tailscale's current plan limits.
- **Electricity:** a mini PC or Mac mini idling at about 10–15 W uses roughly 90–130 kWh a year. At $0.15–0.30 per kWh that's about $15–40 a year.
- **Disks:** a one-time purchase. A 4 TB external drive costs roughly $90–130, and a second one for backups is strongly recommended.
- **No cloud egress or storage fees.** Streaming goes over your own connection; remote listening uses your home upload bandwidth (FLAC 16/44.1 averages about 0.9 Mbps).

## Decisions

1. **Navidrome instead of a custom media server.** It's mature, handles range streaming, transcoding, tag parsing and per-user state, and exposes the stable Subsonic API that the suite can reuse.
2. **A companion server instead of exposing Navidrome.** It hides credentials from the browser, enforces an allow-list, and owns the data Navidrome has no place for (real listening time, vinyl, uploads).
3. **Tailscale Serve instead of a public port.** This gives private access with a real certificate and no port forwarding.
4. **SQLite** for ECHOS's data. It's a single file, easy to back up, and well within household scale.
5. **A vanilla-JS web app built with esbuild.** It's small, fast on phones, and has no framework lock-in before the suite-wide integration.
6. **No Discogs integration yet.** Their API needs a personal token and attribution. It's a clean addition later on the vinyl form, through `GET /api/vinyl/:id` and `PUT /api/vinyl/:id`.

## Known limitations

- Gapless playback is near-gapless (preloaded element swap), not sample-accurate.
- On iOS, Analyzer mode (spectrum, EQ) can be paused by the system when the screen locks. Direct mode is the default on iPhone for that reason.
- Playlists shared with the household are Navidrome *public* playlists: both people can play them, but only the owner can edit them.
- Duplicate detection matches on exact file hashes and on titles. It doesn't do acoustic fingerprinting.
- The ECHOS server keeps the Navidrome admin password in `.env`, only to start scans.
