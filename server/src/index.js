// ECHOS // ΗΧΟΣ server: authenticated gateway to Navidrome + ECHOS-owned data.
const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { Readable } = require('stream');
const Busboy = require('busboy');
const { open } = require('./db');
const { Navidrome } = require('./navidrome');
const media = require('./media');

const cfg = {
  port: parseInt(process.env.PORT || '8080', 10),
  ndUrl: process.env.ECHOS_ND_URL || 'http://navidrome:4533',
  musicDir: path.resolve(process.env.ECHOS_MUSIC_DIR || '/music'),
  dataDir: path.resolve(process.env.ECHOS_DATA_DIR || '/data'),
  originalsDir: path.resolve(process.env.ECHOS_ORIGINALS_DIR || '/data/originals'),
  webDir: path.resolve(process.env.ECHOS_WEB_DIR || path.join(__dirname, '../../web/dist')),
  secureCookies: process.env.ECHOS_SECURE_COOKIES !== 'false',
  sessionDays: parseInt(process.env.ECHOS_SESSION_DAYS || '90', 10),
  maxUploadBytes: parseInt(process.env.ECHOS_MAX_UPLOAD_MB || '2048', 10) * 1024 * 1024,
  accents: Object.fromEntries((process.env.ECHOS_PROFILE_ACCENTS || 'andrew:#0066FF,jade:#00B7A5')
    .split(',').map((p) => p.split(':').map((s) => s.trim())).filter((p) => p.length === 2)),
};
const stagingDir = path.join(cfg.dataDir, 'staging');
const vinylDir = path.join(cfg.dataDir, 'vinyl');
for (const d of [cfg.dataDir, stagingDir, vinylDir, cfg.originalsDir]) fs.mkdirSync(d, { recursive: true });

const db = open(cfg.dataDir);
const nd = new Navidrome(cfg.ndUrl, { user: process.env.ECHOS_ND_ADMIN_USER, password: process.env.ECHOS_ND_ADMIN_PASSWORD });
const now = () => Date.now();
const uid = () => crypto.randomUUID();
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 'loopback');

// ---------- security headers ----------
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy', [
    "default-src 'self'", "img-src 'self' data: blob:", "media-src 'self' blob:",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", "font-src 'self' https://fonts.gstatic.com",
    "connect-src 'self'", "worker-src 'self' blob:", "frame-ancestors 'none'", "base-uri 'none'", "form-action 'self'",
  ].join('; '));
  next();
});

// ---------- cookies & sessions ----------
function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('='); if (i < 0) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function setCookie(res, name, value, maxAgeSec) {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', 'SameSite=Strict', `Max-Age=${maxAgeSec}`];
  if (cfg.secureCookies) parts.push('Secure');
  const prev = res.getHeader('Set-Cookie');
  res.setHeader('Set-Cookie', [...(Array.isArray(prev) ? prev : prev ? [prev] : []), parts.join('; ')]);
}
const hashId = (id) => crypto.createHash('sha256').update(id).digest('hex');

function deviceId(req, res) {
  let d = parseCookies(req).echos_dev;
  if (!d || !/^[a-f0-9-]{36}$/.test(d)) { d = uid(); setCookie(res, 'echos_dev', d, 5 * 365 * 86400); }
  return d;
}

function auth(req, res, next) {
  const sid = parseCookies(req).echos_sid;
  if (!sid) return res.status(401).json({ error: 'not_signed_in' });
  const s = db.prepare('SELECT * FROM sessions WHERE id = ?').get(hashId(sid));
  if (!s || s.expires_at < now()) return res.status(401).json({ error: 'not_signed_in' });
  if (now() - s.last_seen > 60000) db.prepare('UPDATE sessions SET last_seen = ? WHERE id = ?').run(now(), s.id);
  // Multi-tab identity binding: a tab that loaded as one person sends that person's id; if another
  // person has since signed in on this device, the request is refused and nothing is written.
  const bound = req.get('x-echos-user');
  if (bound && bound !== s.nd_user_id) return res.status(409).json({ error: 'session_mismatch' });
  req.session = s; req.user = { id: s.nd_user_id, username: s.username, name: s.name, isAdmin: !!s.is_admin };
  next();
}

// CSRF: SameSite=Strict cookies plus a required custom header on every state-changing API call.
function csrf(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.get('x-echos') !== '1') return res.status(403).json({ error: 'missing_csrf_header' });
  next();
}

const loginAttempts = new Map();
function rateLimited(key) {
  const t = now(); const a = (loginAttempts.get(key) || []).filter((x) => t - x < 15 * 60000);
  a.push(t); loginAttempts.set(key, a); return a.length > 10;
}

function ensureProfile(ndId, username, name) {
  let p = db.prepare('SELECT * FROM profiles WHERE nd_user_id = ?').get(ndId);
  if (!p) {
    const slug = String(username).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || ndId;
    let pid = `echos:profile:${slug}`;
    if (db.prepare('SELECT 1 FROM profiles WHERE profile_id = ?').get(pid)) pid = `echos:profile:${ndId}`;
    const accent = cfg.accents[username.toLowerCase()] || (db.prepare('SELECT COUNT(*) n FROM profiles').get().n ? '#7768FF' : '#0066FF');
    db.prepare('INSERT INTO profiles VALUES (?,?,?,?,?,?)').run(ndId, pid, username, name || username, accent, now());
    p = db.prepare('SELECT * FROM profiles WHERE nd_user_id = ?').get(ndId);
  }
  return p;
}
function readKeys(req) {
  try { const v = JSON.parse(Buffer.from(parseCookies(req).echos_keys || '', 'base64url').toString() || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; }
}
const profileOut = (p) => p && ({ id: p.profile_id, ndUserId: p.nd_user_id, username: p.username, name: p.display_name, accent: p.accent });

app.use('/api', express.json({ limit: '1mb' }), csrf);

app.post('/api/login', async (req, res) => {
  const { username, password } = req.body || {};
  if (typeof username !== 'string' || typeof password !== 'string' || !username || !password) return res.status(400).json({ error: 'missing_credentials' });
  if (rateLimited(`${req.ip}|${username.toLowerCase()}`)) return res.status(429).json({ error: 'too_many_attempts' });
  try {
    const r = await nd.login(username, password);
    if (!r) return res.status(401).json({ error: 'wrong_credentials' });
    const dev = deviceId(req, res);
    const sid = crypto.randomBytes(32).toString('base64url');
    const uname = r.username || username;
    db.prepare('DELETE FROM sessions WHERE device = ? AND nd_user_id = ?').run(dev, r.id);
    db.prepare('INSERT INTO sessions VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(hashId(sid), dev, r.id, uname, r.name || uname, r.isAdmin ? 1 : 0,
      r.subsonicSalt, r.subsonicToken, now(), now(), now() + cfg.sessionDays * 86400000);
    // Remember this device's sessions so household profiles can switch without re-entering passwords.
    setCookie(res, 'echos_sid', sid, cfg.sessionDays * 86400);
    const keep = readKeys(req);
    keep[r.id] = sid;
    setCookie(res, 'echos_keys', Buffer.from(JSON.stringify(keep)).toString('base64url'), cfg.sessionDays * 86400);
    res.json({ profile: profileOut(ensureProfile(r.id, uname, r.name)) });
  } catch (e) { console.error('login', e.message); res.status(502).json({ error: 'navidrome_unreachable' }); }
});

app.get('/api/profiles', (req, res) => {
  // Profiles signed in on this device (no secrets returned).
  const keys = readKeys(req);
  const active = parseCookies(req).echos_sid;
  const out = [];
  for (const [ndId, sid] of Object.entries(keys)) {
    const s = db.prepare('SELECT * FROM sessions WHERE id = ? AND expires_at > ?').get(hashId(sid), now());
    if (s) out.push({ ...profileOut(ensureProfile(s.nd_user_id, s.username, s.name)), active: sid === active });
  }
  res.json({ profiles: out, all: db.prepare('SELECT * FROM profiles ORDER BY created_at').all().map(profileOut) });
});

// Switching to another person needs that person's password (Andrew, 2026-12-11). Normal listening
// never asks again: the active session lasts cfg.sessionDays.
app.post('/api/switch', async (req, res) => {
  const keys = readKeys(req);
  const sid = keys[req.body?.ndUserId];
  const s = sid && db.prepare('SELECT * FROM sessions WHERE id = ? AND expires_at > ?').get(hashId(sid), now());
  if (!s) return res.status(404).json({ error: 'profile_not_signed_in_here' });
  const password = req.body?.password;
  if (typeof password !== 'string' || !password) return res.status(401).json({ error: 'password_required' });
  if (rateLimited(`${req.ip}|${s.username.toLowerCase()}`)) return res.status(429).json({ error: 'too_many_attempts' });
  try {
    const r = await nd.login(s.username, password);
    if (!r || r.id !== s.nd_user_id) return res.status(401).json({ error: 'wrong_credentials' });
  } catch (e) { console.error('switch', e.message); return res.status(502).json({ error: 'navidrome_unreachable' }); }
  setCookie(res, 'echos_sid', sid, cfg.sessionDays * 86400);
  res.json({ ok: true });
});

// Leave this profile signed in on the device but show the sign-in screen (to add another person).
app.post('/api/park', (req, res) => { setCookie(res, 'echos_sid', '', 0); res.json({ ok: true }); });

app.post('/api/logout', (req, res) => {
  const sid = parseCookies(req).echos_sid;
  if (sid) db.prepare('DELETE FROM sessions WHERE id = ?').run(hashId(sid));
  setCookie(res, 'echos_sid', '', 0);
  res.json({ ok: true });
});

app.use('/api', (req, res, next) => (req.path === '/health' ? next() : auth(req, res, next)));
app.get('/api/health', (req, res) => res.json({ ok: true }));

app.get('/api/me', (req, res) => {
  const p = ensureProfile(req.user.id, req.user.username, req.user.name);
  const pr = db.prepare('SELECT json FROM prefs WHERE nd_user_id = ?').get(req.user.id);
  res.json({ profile: profileOut(p), isAdmin: req.user.isAdmin, prefs: pr ? JSON.parse(pr.json) : {} });
});

app.put('/api/prefs', (req, res) => {
  const body = req.body; if (!body || typeof body !== 'object' || Array.isArray(body)) return res.status(400).json({ error: 'bad_prefs' });
  const json = JSON.stringify(body); if (json.length > 20000) return res.status(413).json({ error: 'too_large' });
  db.prepare('INSERT INTO prefs VALUES (?,?,?) ON CONFLICT(nd_user_id) DO UPDATE SET json=excluded.json, updated_at=excluded.updated_at').run(req.user.id, json, now());
  res.json({ ok: true });
});

// ---------- Subsonic proxy (authenticated, range-capable) ----------
const ALLOWED_METHODS = new Set(['ping', 'getLicense', 'getMusicFolders', 'getIndexes', 'getMusicDirectory', 'getGenres', 'getArtists', 'getArtist',
  'getAlbum', 'getSong', 'getArtistInfo2', 'getAlbumInfo2', 'getSimilarSongs2', 'getTopSongs', 'getAlbumList2', 'getRandomSongs', 'getSongsByGenre',
  'getNowPlaying', 'getStarred2', 'search3', 'getPlaylists', 'getPlaylist', 'createPlaylist', 'updatePlaylist', 'deletePlaylist', 'stream',
  'download', 'getCoverArt', 'getLyrics', 'getLyricsBySongId', 'star', 'unstar', 'setRating', 'scrobble', 'getPlayQueue', 'savePlayQueue',
  'getScanStatus', 'getOpenSubsonicExtensions', 'getUser']);
const PASS_REQ_HEADERS = ['range', 'if-none-match', 'if-modified-since', 'if-range'];
const PASS_RES_HEADERS = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'etag', 'last-modified', 'x-content-duration'];

app.get('/rest/:method', auth, async (req, res) => {
  const method = req.params.method.replace(/\.view$/, '');
  if (!ALLOWED_METHODS.has(method)) return res.status(403).json({ error: 'method_not_allowed' });
  const params = {};
  for (const [k, v] of Object.entries(req.query)) if (!['u', 'p', 't', 's', 'c', 'v', 'f', 'apiKey'].includes(k)) params[k] = v;
  const url = nd.url(method, params, req.session);
  const ac = new AbortController(); req.on('close', () => ac.abort());
  try {
    const headers = { 'accept-encoding': 'identity' }; for (const h of PASS_REQ_HEADERS) if (req.headers[h]) headers[h] = req.headers[h];
    const r = await fetch(url, { headers, signal: ac.signal });
    res.status(r.status);
    for (const h of PASS_RES_HEADERS) { const v = r.headers.get(h); if (v) res.setHeader(h, v); }
    if (method === 'getCoverArt') res.setHeader('Cache-Control', 'private, max-age=604800');
    else if (method === 'stream' || method === 'download') res.setHeader('Cache-Control', 'private, no-store');
    else res.setHeader('Cache-Control', 'no-store');
    if (!r.body) return res.end();
    Readable.fromWeb(r.body).on('error', () => res.destroy()).pipe(res);
  } catch (e) {
    if (!res.headersSent) res.status(502).json({ error: 'navidrome_unreachable' }); else res.destroy();
  }
});

// ---------- listening sessions (real listened time) ----------
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
app.post('/api/listen', async (req, res) => {
  const b = req.body || {};
  if (typeof b.id !== 'string' || !/^[a-f0-9-]{36}$/.test(b.id) || typeof b.trackId !== 'string') return res.status(400).json({ error: 'bad_listen' });
  const delta = Math.max(0, Math.min(65, Number(b.delta) || 0));
  const pos = Math.max(0, Number(b.pos) || 0);
  let row = db.prepare('SELECT * FROM listens WHERE id = ?').get(b.id);
  if (row && row.nd_user_id !== req.user.id) return res.status(403).json({ error: 'not_yours' });
  if (!row) {
    const m = b.meta || {};
    const day = DAY_RE.test(b.localDay) ? b.localDay : new Date().toISOString().slice(0, 10);
    const s = (v, n = 300) => (v == null ? null : String(v).slice(0, n));
    db.prepare(`INSERT INTO listens (id,nd_user_id,track_id,title,artist,artist_id,album,album_id,genre,year,duration,started_at,last_at,listened,max_pos,local_day)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,0,0,?)`).run(b.id, req.user.id, b.trackId, s(m.title), s(m.artist), s(m.artistId, 64), s(m.album), s(m.albumId, 64),
      s(m.genre, 80), Number(m.year) || null, Number(m.duration) || null, now(), now(), day);
    row = db.prepare('SELECT * FROM listens WHERE id = ?').get(b.id);
  }
  const listened = row.listened + delta;
  const dur = row.duration || 0;
  const completed = dur > 0 && listened >= dur * 0.9 ? 1 : row.completed;
  db.prepare('UPDATE listens SET listened = ?, max_pos = MAX(max_pos, ?), completed = ?, last_at = ? WHERE id = ?').run(listened, pos, completed, now(), b.id);
  // Scrobble to Navidrome (drives its play counts / "frequent") only after real listening.
  const threshold = dur > 0 ? Math.min(dur / 2, 240) : 240;
  if (!row.scrobbled && listened >= threshold) {
    db.prepare('UPDATE listens SET scrobbled = 1 WHERE id = ?').run(b.id);
    nd.call('scrobble', { id: row.track_id, time: row.started_at, submission: true }, req.session).catch(() => {});
  }
  res.json({ listened, completed: !!completed });
});

// ---------- statistics (only from recorded listens) ----------
let libCache = { at: 0, data: null };
async function librarySize(session) {
  if (now() - libCache.at < 10 * 60000 && libCache.data) return libCache.data;
  const [scan, artists, store, orig] = await Promise.all([
    nd.call('getScanStatus', {}, session).catch(() => null),
    nd.call('getArtists', {}, session).catch(() => null),
    media.dirBytes(cfg.musicDir), media.dirBytes(cfg.originalsDir),
  ]);
  let albums = 0; let artistCount = 0;
  for (const idx of artists?.artists?.index || []) for (const a of idx.artist || []) { artistCount++; albums += a.albumCount || 0; }
  let free = null; try { const st = await fsp.statfs(cfg.musicDir); free = st.bavail * st.bsize; } catch {}
  libCache = { at: now(), data: { tracks: scan?.scanStatus?.count ?? null, albums, artists: artistCount, musicBytes: store.bytes, musicFiles: store.files, originalsBytes: orig.bytes, freeBytes: free } };
  return libCache.data;
}

app.get('/api/stats', async (req, res) => {
  const range = String(req.query.range || 'month');
  const scope = req.query.scope === 'household' ? 'household' : 'me';
  let from = 0; let to = Infinity; const t = new Date();
  const dayStr = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const daysAgo = (n) => { const d = new Date(t); d.setDate(d.getDate() - n); return dayStr(d); };
  let fromDay = '0000-00-00'; let toDay = '9999-99-99';
  if (range === 'week') fromDay = daysAgo(6); else if (range === 'month') fromDay = daysAgo(29);
  else if (range === 'year') fromDay = daysAgo(364);
  else if (/^\d{4}$/.test(range)) { fromDay = `${range}-01-01`; toDay = `${range}-12-31`; }
  const userClause = scope === 'me' ? 'AND nd_user_id = @u' : '';
  const P = { u: req.user.id, f: fromDay, t: toDay };
  const base = `FROM listens WHERE local_day >= @f AND local_day <= @t AND listened >= 1 ${userClause}`;
  const q = (sql) => db.prepare(sql).all(P);
  const one = (sql) => db.prepare(sql).get(P);
  // A "play" counts once someone listened to at least 30 s or half the track, whichever is shorter.
  const PLAY = 'listened >= MIN(30, COALESCE(duration, 60) / 2.0)';
  const totals = one(`SELECT COALESCE(SUM(listened),0) seconds, SUM(CASE WHEN ${PLAY} THEN 1 ELSE 0 END) plays, SUM(completed) completed,
    COUNT(DISTINCT track_id) tracks, COUNT(DISTINCT album_id) albums, COUNT(DISTINCT artist) artists, COUNT(DISTINCT local_day) days ${base}`);
  const byDay = q(`SELECT local_day day, nd_user_id user, SUM(listened) seconds ${base} GROUP BY local_day, nd_user_id ORDER BY local_day`);
  const topArtists = q(`SELECT artist name, MAX(artist_id) id, SUM(listened) seconds, SUM(CASE WHEN ${PLAY} THEN 1 ELSE 0 END) plays ${base} AND artist IS NOT NULL GROUP BY artist ORDER BY seconds DESC LIMIT 10`);
  const topAlbums = q(`SELECT album name, artist, album_id id, SUM(listened) seconds, SUM(CASE WHEN ${PLAY} THEN 1 ELSE 0 END) plays ${base} AND album_id IS NOT NULL GROUP BY album_id ORDER BY seconds DESC LIMIT 10`);
  const topTracks = q(`SELECT title name, artist, album_id albumId, track_id id, SUM(listened) seconds, SUM(CASE WHEN ${PLAY} THEN 1 ELSE 0 END) plays, SUM(completed) completed ${base} GROUP BY track_id ORDER BY plays DESC, seconds DESC LIMIT 10`);
  const genres = q(`SELECT COALESCE(NULLIF(genre,''),'Unknown') name, SUM(listened) seconds ${base} GROUP BY name ORDER BY seconds DESC LIMIT 12`);
  const calendar = db.prepare(`SELECT local_day day, SUM(listened) seconds FROM listens WHERE local_day >= @f ${userClause} GROUP BY local_day`).all({ u: req.user.id, f: daysAgo(370) });
  const years = db.prepare(`SELECT DISTINCT substr(local_day,1,4) y FROM listens WHERE listened >= 1 ${userClause} ORDER BY y DESC`).all({ u: req.user.id }).map((r) => r.y);
  const first = one(`SELECT MIN(local_day) d FROM listens WHERE listened >= 1 ${userClause}`);
  const users = db.prepare('SELECT nd_user_id id, display_name name, accent FROM profiles').all();
  let library = null; try { library = await librarySize(req.session); } catch {}
  const vinylCount = db.prepare('SELECT COUNT(*) n FROM vinyl WHERE deleted_at IS NULL').get().n;
  res.json({ range, scope, fromDay, toDay, totals, byDay, topArtists, topAlbums, topTracks, genres, calendar, years, firstDay: first?.d || null, users, library, vinylCount });
});

// ---------- uploads ----------
app.get('/api/storage', async (req, res) => { libCache.at = 0; res.json(await librarySize(req.session)); });

app.post('/api/uploads/check', async (req, res) => {
  const files = Array.isArray(req.body?.files) ? req.body.files.slice(0, 500) : [];
  const out = [];
  for (const f of files) {
    const r = { key: f.key, status: 'new', exact: null, similar: [] };
    if (typeof f.sha256 === 'string' && /^[a-f0-9]{64}$/.test(f.sha256)) {
      const ex = db.prepare('SELECT library_path, album, artist, created_at FROM uploads WHERE sha256 = ? ORDER BY created_at LIMIT 1').get(f.sha256);
      if (ex) { r.status = 'exact'; r.exact = ex; }
    }
    if (r.status === 'new' && f.title) {
      try {
        const s = await nd.call('search3', { query: String(f.title).slice(0, 100), songCount: 30, albumCount: 0, artistCount: 0 }, req.session);
        const norm = (x) => String(x || '').toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
        for (const song of s.searchResult3?.song || []) {
          if (norm(song.title) !== norm(f.title)) continue;
          if (f.artist && norm(song.artist) !== norm(f.artist) && norm(song.displayAlbumArtist) !== norm(f.albumArtist || f.artist)) continue;
          r.similar.push({ id: song.id, album: song.album, albumId: song.albumId, year: song.year, duration: song.duration, suffix: song.suffix,
            bitDepth: song.bitDepth, samplingRate: song.samplingRate, sameAlbum: norm(song.album) === norm(f.album),
            durationDiff: f.duration ? Math.abs((song.duration || 0) - f.duration) : null });
        }
        if (r.similar.length) r.status = 'similar';
      } catch {}
    }
    out.push(r);
  }
  res.json({ files: out });
});

const META_FIELDS = ['title', 'artist', 'albumArtist', 'album', 'genre', 'edition'];
function cleanMeta(m) {
  const o = {};
  for (const k of META_FIELDS) o[k] = m?.[k] == null ? '' : String(m[k]).trim().slice(0, 300);
  for (const k of ['track', 'disc', 'year']) { const n = parseInt(m?.[k], 10); o[k] = Number.isFinite(n) && n > 0 && n < 10000 ? n : null; }
  return o;
}

app.post('/api/uploads', (req, res) => {
  let bb;
  try { bb = Busboy({ headers: req.headers, limits: { files: 1, fileSize: cfg.maxUploadBytes, fields: 10, fieldSize: 64 * 1024 } }); }
  catch { return res.status(400).json({ error: 'bad_multipart' }); }
  const fields = {}; let staged = null; let hash = null; let size = 0; let origName = ''; let tooBig = false; let fileDone = null;
  bb.on('field', (k, v) => { fields[k] = v; });
  bb.on('file', (name, stream, info) => {
    origName = String(info.filename || 'upload').slice(0, 255);
    staged = path.join(stagingDir, `${uid()}${path.extname(origName).toLowerCase().replace(/[^.a-z0-9]/g, '').slice(0, 6)}`);
    const h = crypto.createHash('sha256'); const ws = fs.createWriteStream(staged, { flags: 'wx' });
    stream.on('data', (c) => { h.update(c); size += c.length; });
    stream.on('limit', () => { tooBig = true; });
    fileDone = new Promise((resolve, reject) => { ws.on('finish', resolve); ws.on('error', reject); });
    stream.pipe(ws);
    stream.on('end', () => { hash = h.digest('hex'); });
  });
  bb.on('error', () => { if (!res.headersSent) res.status(400).json({ error: 'upload_failed' }); });
  bb.on('close', async () => {
    const cleanup = async () => { if (staged) await fsp.rm(staged, { force: true }); };
    try {
      if (!staged || !fileDone) return res.status(400).json({ error: 'no_file' });
      await fileDone;
      if (tooBig) { await cleanup(); return res.status(413).json({ error: 'file_too_large', limitMb: cfg.maxUploadBytes / 1048576 }); }
      if (fields.sha256 && fields.sha256 !== hash) { await cleanup(); return res.status(422).json({ error: 'checksum_mismatch' }); }
      const pr = await media.probe(staged).catch(() => null);
      if (!pr || !media.ALLOWED_CODECS.has(pr.codec)) { await cleanup(); return res.status(415).json({ error: 'unsupported_audio', codec: pr?.codec || null }); }
      if (fields.allowDuplicate !== '1') {
        const ex = db.prepare('SELECT library_path FROM uploads WHERE sha256 = ?').get(hash);
        if (ex) { await cleanup(); return res.status(409).json({ error: 'exact_duplicate', existing: ex.library_path }); }
      }
      let meta; try { meta = cleanMeta(JSON.parse(fields.meta || '{}')); } catch { meta = cleanMeta({}); }
      const tg = pr.tags;
      const embedded = cleanMeta({ title: tg.title, artist: tg.artist, albumArtist: tg.album_artist || tg.albumartist, album: tg.album, genre: tg.genre,
        edition: tg.albumversion || tg.version, track: (tg.track || '').split('/')[0], disc: (tg.disc || '').split('/')[0], year: (tg.date || tg.year || '').slice(0, 4) });
      for (const k of [...META_FIELDS, 'track', 'disc', 'year']) if (meta[k] === '' || meta[k] === null) meta[k] = embedded[k];
      const changed = [...META_FIELDS, 'track', 'disc', 'year'].some((k) => (meta[k] || '') !== (embedded[k] || '') && !(k === 'albumArtist' && !embedded.albumArtist && meta.albumArtist === meta.artist));
      const ext = (() => {
        const e = path.extname(origName).toLowerCase();
        if (['.flac', '.mp3', '.m4a', '.mp4', '.aac', '.ogg', '.oga', '.opus', '.wav', '.aif', '.aiff'].includes(e)) return e;
        return media.EXT_BY_FORMAT[pr.container] || '.bin';
      })();
      const rel = media.libraryRelPath(meta, ext);
      const dest = await media.uniquePath(path.join(cfg.musicDir, rel));
      if (!dest.startsWith(cfg.musicDir + path.sep)) throw new Error('path_escape');
      await fsp.mkdir(path.dirname(dest), { recursive: true });
      let originalPath = null;
      if (changed) {
        originalPath = path.join(cfg.originalsDir, `${hash}${ext}`);
        await fsp.rename(staged, originalPath).catch(async () => { await fsp.copyFile(staged, originalPath); await fsp.rm(staged, { force: true }); });
        await media.retag(originalPath, dest, meta);
      } else {
        await fsp.rename(staged, dest).catch(async () => { await fsp.copyFile(staged, dest); await fsp.rm(staged, { force: true }); });
      }
      const id = uid();
      db.prepare(`INSERT INTO uploads (id,nd_user_id,sha256,original_name,size,library_path,original_path,retagged,codec,sample_rate,bit_depth,channels,bitrate,duration,
        title,artist,album_artist,album,edition,disc,track,year,genre,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        id, req.user.id, hash, origName, size, path.relative(cfg.musicDir, dest), originalPath ? path.relative(cfg.dataDir, originalPath) : null, changed ? 1 : 0,
        pr.codec, pr.sampleRate, pr.bitDepth, pr.channels, pr.bitrate, pr.duration, meta.title, meta.artist, meta.albumArtist || meta.artist, meta.album,
        meta.edition || null, meta.disc, meta.track, meta.year, meta.genre, now());
      libCache.at = 0;
      res.json({ id, sha256: hash, size, path: path.relative(cfg.musicDir, dest), folder: path.relative(cfg.musicDir, path.dirname(dest)), retagged: changed,
        originalPreserved: changed ? 'archived untouched; library copy has corrected tags (audio stream copied, not re-encoded)' : 'library file is the original, byte for byte',
        verified: { codec: pr.codec, lossless: pr.lossless, sampleRate: pr.sampleRate, bitDepth: pr.bitDepth, channels: pr.channels, bitrate: pr.bitrate, duration: pr.duration } });
    } catch (e) {
      console.error('upload', e); await cleanup();
      if (!res.headersSent) res.status(500).json({ error: 'processing_failed' });
    }
  });
  req.pipe(bb);
});

// Album cover image placed beside uploaded tracks (only in folders this user uploaded into).
app.post('/api/uploads/cover', (req, res) => {
  const folder = String(req.query.folder || '');
  const owns = db.prepare("SELECT 1 FROM uploads WHERE nd_user_id = ? AND library_path LIKE ? ESCAPE '\\' LIMIT 1")
    .get(req.user.id, folder.replace(/[\\%_]/g, (c) => `\\${c}`) + path.sep + '%');
  const abs = path.resolve(cfg.musicDir, folder);
  if (!owns || !abs.startsWith(cfg.musicDir + path.sep)) return res.status(403).json({ error: 'not_your_upload_folder' });
  const bb = Busboy({ headers: req.headers, limits: { files: 1, fileSize: 20 * 1024 * 1024 } });
  let done = null; let tooBig = false; let ok = false;
  bb.on('file', (n, stream, info) => {
    const ext = info.mimeType === 'image/png' ? 'png' : info.mimeType === 'image/jpeg' ? 'jpg' : null;
    if (!ext) { stream.resume(); return; }
    ok = true; const tmp = path.join(abs, `.cover-${uid()}.${ext}`);
    stream.on('limit', () => { tooBig = true; });
    done = new Promise((r, j) => { const ws = fs.createWriteStream(tmp); ws.on('finish', () => r(tmp)); ws.on('error', j); stream.pipe(ws); });
  });
  bb.on('close', async () => {
    if (!ok || !done) return res.status(415).json({ error: 'jpeg_or_png_only' });
    const tmp = await done;
    if (tooBig) { await fsp.rm(tmp, { force: true }); return res.status(413).json({ error: 'image_too_large' }); }
    for (const f of ['cover.jpg', 'cover.png']) await fsp.rm(path.join(abs, f), { force: true });
    await fsp.rename(tmp, path.join(abs, `cover.${path.extname(tmp).slice(1)}`));
    res.json({ ok: true });
  });
  req.pipe(bb);
});

app.post('/api/uploads/scan', async (req, res) => {
  try { const s = await nd.call('startScan', { fullScan: false }, nd.adminAuth()); res.json(s.scanStatus); }
  catch (e) { res.status(503).json({ error: 'scan_unavailable', detail: e.message }); }
});
app.get('/api/uploads/scan', async (req, res) => {
  try { const s = await nd.call('getScanStatus', {}, req.session); res.json(s.scanStatus); } catch { res.status(502).json({ error: 'navidrome_unreachable' }); }
});
app.get('/api/uploads', (req, res) => {
  res.json({ uploads: db.prepare('SELECT id,original_name,size,library_path,retagged,codec,sample_rate,bit_depth,channels,bitrate,duration,title,artist,album,created_at FROM uploads ORDER BY created_at DESC LIMIT 200').all() });
});

// ---------- vinyl catalogue ----------
const VINYL_FIELDS = ['artist', 'album', 'original_year', 'pressing_year', 'label', 'catalog_no', 'edition', 'color', 'record_condition', 'sleeve_condition',
  'genre', 'price_cents', 'currency', 'acquired_on', 'notes', 'digital_album_id'];
const GRADES = ['M', 'NM', 'VG+', 'VG', 'G+', 'G', 'F', 'P'];
function cleanVinyl(b) {
  const o = {};
  for (const k of VINYL_FIELDS) {
    let v = b?.[k];
    if (['original_year', 'pressing_year', 'price_cents'].includes(k)) { v = parseInt(v, 10); v = Number.isFinite(v) && v >= 0 ? v : null; }
    else v = v == null || v === '' ? null : String(v).trim().slice(0, k === 'notes' ? 4000 : 200);
    o[k] = v;
  }
  if (o.record_condition && !GRADES.includes(o.record_condition)) o.record_condition = null;
  if (o.sleeve_condition && !GRADES.includes(o.sleeve_condition)) o.sleeve_condition = null;
  if (o.acquired_on && !DAY_RE.test(o.acquired_on)) o.acquired_on = null;
  return o;
}
const vinylOut = (r, userId) => {
  const ratings = db.prepare('SELECT nd_user_id, rating FROM vinyl_ratings WHERE vinyl_id = ?').all(r.id);
  return { ...r, photos: JSON.parse(r.photos), myRating: ratings.find((x) => x.nd_user_id === userId)?.rating || 0, ratings };
};
app.get('/api/vinyl', (req, res) => res.json({ records: db.prepare('SELECT * FROM vinyl WHERE deleted_at IS NULL ORDER BY artist COLLATE NOCASE, original_year').all().map((r) => vinylOut(r, req.user.id)) }));
app.get('/api/vinyl/:id', (req, res) => {
  const r = db.prepare('SELECT * FROM vinyl WHERE id = ? AND deleted_at IS NULL').get(req.params.id); if (!r) return res.status(404).json({ error: 'not_found' });
  res.json(vinylOut(r, req.user.id));
});
app.post('/api/vinyl', (req, res) => {
  const v = cleanVinyl(req.body); if (!v.artist || !v.album) return res.status(400).json({ error: 'artist_and_album_required' });
  const id = uid();
  db.prepare(`INSERT INTO vinyl (id,${VINYL_FIELDS.join(',')},photos,added_by,created_at,updated_at) VALUES (?,${VINYL_FIELDS.map(() => '?').join(',')},'[]',?,?,?)`)
    .run(id, ...VINYL_FIELDS.map((k) => v[k]), req.user.id, now(), now());
  res.json(vinylOut(db.prepare('SELECT * FROM vinyl WHERE id = ?').get(id), req.user.id));
});
app.put('/api/vinyl/:id', (req, res) => {
  const v = cleanVinyl(req.body); if (!v.artist || !v.album) return res.status(400).json({ error: 'artist_and_album_required' });
  const r = db.prepare(`UPDATE vinyl SET ${VINYL_FIELDS.map((k) => `${k}=?`).join(',')}, updated_at=? WHERE id=? AND deleted_at IS NULL`).run(...VINYL_FIELDS.map((k) => v[k]), now(), req.params.id);
  if (!r.changes) return res.status(404).json({ error: 'not_found' });
  res.json(vinylOut(db.prepare('SELECT * FROM vinyl WHERE id = ?').get(req.params.id), req.user.id));
});
// Recoverable deletion (Andrew, 2026-12-11): the record, its ratings and its photos stay; it is only
// hidden. GET /api/vinyl-deleted lists them, POST /api/vinyl/:id/restore brings one back.
app.delete('/api/vinyl/:id', (req, res) => {
  db.prepare('UPDATE vinyl SET deleted_at = ?, deleted_by = ? WHERE id = ? AND deleted_at IS NULL').run(now(), req.user.id, req.params.id);
  res.json({ ok: true });
});
app.get('/api/vinyl-deleted', (req, res) => res.json({ records: db.prepare('SELECT * FROM vinyl WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC').all().map((r) => vinylOut(r, req.user.id)) }));
app.post('/api/vinyl/:id/restore', (req, res) => {
  const r = db.prepare('UPDATE vinyl SET deleted_at = NULL, deleted_by = NULL, updated_at = ? WHERE id = ? AND deleted_at IS NOT NULL').run(now(), req.params.id);
  if (!r.changes) return res.status(404).json({ error: 'not_found' });
  res.json(vinylOut(db.prepare('SELECT * FROM vinyl WHERE id = ?').get(req.params.id), req.user.id));
});
app.put('/api/vinyl/:id/rating', (req, res) => {
  const n = parseInt(req.body?.rating, 10);
  if (!db.prepare('SELECT 1 FROM vinyl WHERE id = ? AND deleted_at IS NULL').get(req.params.id)) return res.status(404).json({ error: 'not_found' });
  if (!n) db.prepare('DELETE FROM vinyl_ratings WHERE vinyl_id = ? AND nd_user_id = ?').run(req.params.id, req.user.id);
  else db.prepare('INSERT INTO vinyl_ratings VALUES (?,?,?) ON CONFLICT DO UPDATE SET rating = excluded.rating').run(req.params.id, req.user.id, Math.max(1, Math.min(5, n)));
  res.json({ ok: true });
});
app.post('/api/vinyl/:id/photos', (req, res) => {
  const rec = db.prepare('SELECT * FROM vinyl WHERE id = ? AND deleted_at IS NULL').get(req.params.id); if (!rec) return res.status(404).json({ error: 'not_found' });
  const dir = path.join(vinylDir, rec.id); fs.mkdirSync(dir, { recursive: true });
  const bb = Busboy({ headers: req.headers, limits: { files: 1, fileSize: 20 * 1024 * 1024 } });
  let job = null; let tooBig = false;
  bb.on('file', (n, stream, info) => {
    const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[info.mimeType];
    if (!ext) { stream.resume(); return; }
    const name = `${uid()}.${ext}`; stream.on('limit', () => { tooBig = true; });
    job = new Promise((r, j) => { const ws = fs.createWriteStream(path.join(dir, name)); ws.on('finish', () => r(name)); ws.on('error', j); stream.pipe(ws); });
  });
  bb.on('close', async () => {
    if (!job) return res.status(415).json({ error: 'jpeg_png_webp_only' });
    const name = await job;
    if (tooBig) { await fsp.rm(path.join(dir, name), { force: true }); return res.status(413).json({ error: 'image_too_large' }); }
    const cur = JSON.parse(db.prepare('SELECT photos FROM vinyl WHERE id = ?').get(rec.id).photos); cur.push(name);
    db.prepare('UPDATE vinyl SET photos = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(cur), now(), rec.id);
    res.json({ photos: cur });
  });
  req.pipe(bb);
});
app.delete('/api/vinyl/:id/photos/:name', async (req, res) => {
  const rec = db.prepare('SELECT * FROM vinyl WHERE id = ? AND deleted_at IS NULL').get(req.params.id); if (!rec) return res.status(404).json({ error: 'not_found' });
  const cur = JSON.parse(rec.photos).filter((p) => p !== req.params.name);
  if (/^[a-f0-9-]{36}\.(jpg|png|webp)$/.test(req.params.name)) await fsp.rm(path.join(vinylDir, rec.id, req.params.name), { force: true });
  db.prepare('UPDATE vinyl SET photos = ? WHERE id = ?').run(JSON.stringify(cur), rec.id);
  res.json({ photos: cur });
});
app.get('/api/vinyl/:id/photos/:name', (req, res) => {
  if (!/^[a-f0-9-]{36}$/.test(req.params.id) || !/^[a-f0-9-]{36}\.(jpg|png|webp)$/.test(req.params.name)) return res.status(404).end();
  res.setHeader('Cache-Control', 'private, max-age=604800');
  res.sendFile(path.join(vinylDir, req.params.id, req.params.name), (e) => { if (e && !res.headersSent) res.status(404).end(); });
});

app.use('/api', (req, res) => res.status(404).json({ error: 'not_found' }));

// ---------- web app ----------
app.use(express.static(cfg.webDir, {
  index: false,
  setHeaders: (res, p) => res.setHeader('Cache-Control', /\/assets\//.test(p) ? 'public, max-age=31536000, immutable' : 'no-cache'),
}));
app.get(/^\/(?!rest\/|api\/).*/, (req, res) => { res.setHeader('Cache-Control', 'no-cache'); res.sendFile(path.join(cfg.webDir, 'index.html')); });

// Clean stale staging files and expired sessions.
setInterval(async () => {
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now());
  for (const f of await fsp.readdir(stagingDir).catch(() => [])) {
    const p = path.join(stagingDir, f); const st = await fsp.stat(p).catch(() => null);
    if (st && now() - st.mtimeMs > 24 * 3600000) await fsp.rm(p, { force: true });
  }
}, 3600000).unref();

nd.initAdmin().then((ok) => console.log(ok ? 'Navidrome admin account ready for library scans' : 'No Navidrome admin configured: uploads will need a manual scan'))
  .catch((e) => console.error('Navidrome admin init failed:', e.message));
app.listen(cfg.port, () => console.log(`ECHOS listening on :${cfg.port}`));
