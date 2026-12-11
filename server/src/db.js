// ECHOS data store. Navidrome owns the music library, per-user favorites, ratings,
// playlists and play queues. ECHOS owns what Navidrome cannot hold: sessions,
// listening sessions with real listened time, the vinyl catalogue, uploads and prefs.
const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

function open(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const db = new Database(path.join(dataDir, 'echos.db'));
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(`
  CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT);
  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY, device TEXT NOT NULL, nd_user_id TEXT NOT NULL, username TEXT NOT NULL,
    name TEXT, is_admin INTEGER NOT NULL DEFAULT 0, sub_s TEXT NOT NULL, sub_t TEXT NOT NULL,
    created_at INTEGER NOT NULL, last_seen INTEGER NOT NULL, expires_at INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS sessions_device ON sessions(device);
  CREATE TABLE IF NOT EXISTS profiles (
    nd_user_id TEXT PRIMARY KEY, profile_id TEXT UNIQUE NOT NULL, username TEXT NOT NULL,
    display_name TEXT, accent TEXT, created_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS prefs (nd_user_id TEXT PRIMARY KEY, json TEXT NOT NULL, updated_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS listens (
    id TEXT PRIMARY KEY, nd_user_id TEXT NOT NULL, track_id TEXT NOT NULL, title TEXT, artist TEXT,
    artist_id TEXT, album TEXT, album_id TEXT, genre TEXT, year INTEGER, duration REAL,
    started_at INTEGER NOT NULL, last_at INTEGER NOT NULL, listened REAL NOT NULL DEFAULT 0,
    max_pos REAL NOT NULL DEFAULT 0, completed INTEGER NOT NULL DEFAULT 0, scrobbled INTEGER NOT NULL DEFAULT 0,
    local_day TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS listens_user_time ON listens(nd_user_id, started_at);
  CREATE INDEX IF NOT EXISTS listens_day ON listens(local_day);
  CREATE TABLE IF NOT EXISTS uploads (
    id TEXT PRIMARY KEY, nd_user_id TEXT NOT NULL, sha256 TEXT NOT NULL, original_name TEXT,
    size INTEGER, library_path TEXT, original_path TEXT, retagged INTEGER NOT NULL DEFAULT 0,
    codec TEXT, sample_rate INTEGER, bit_depth INTEGER, channels INTEGER, bitrate INTEGER, duration REAL,
    title TEXT, artist TEXT, album_artist TEXT, album TEXT, edition TEXT, disc INTEGER, track INTEGER,
    year INTEGER, genre TEXT, created_at INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS uploads_sha ON uploads(sha256);
  CREATE TABLE IF NOT EXISTS vinyl (
    id TEXT PRIMARY KEY, artist TEXT NOT NULL, album TEXT NOT NULL, original_year INTEGER, pressing_year INTEGER,
    label TEXT, catalog_no TEXT, edition TEXT, color TEXT, record_condition TEXT, sleeve_condition TEXT,
    genre TEXT, price_cents INTEGER, currency TEXT, acquired_on TEXT, notes TEXT, digital_album_id TEXT,
    photos TEXT NOT NULL DEFAULT '[]', added_by TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS vinyl_ratings (
    vinyl_id TEXT NOT NULL REFERENCES vinyl(id) ON DELETE CASCADE, nd_user_id TEXT NOT NULL,
    rating INTEGER NOT NULL, PRIMARY KEY (vinyl_id, nd_user_id));
  `);
  // Additive migration: recoverable vinyl deletion. Existing rows are untouched.
  const cols = db.prepare('PRAGMA table_info(vinyl)').all().map((c) => c.name);
  if (!cols.includes('deleted_at')) db.exec('ALTER TABLE vinyl ADD COLUMN deleted_at INTEGER');
  if (!cols.includes('deleted_by')) db.exec('ALTER TABLE vinyl ADD COLUMN deleted_by TEXT');
  return db;
}
module.exports = { open };
