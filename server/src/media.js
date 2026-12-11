// Server-side verification and placement of uploaded audio. ffprobe is the source
// of truth for the "verified" audio-quality fields; the file's bytes are never
// re-encoded. If tags are corrected, the untouched original is archived first.
const { execFile } = require('child_process');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');

const LOSSLESS = new Set(['flac', 'alac', 'pcm_s16le', 'pcm_s24le', 'pcm_s32le', 'pcm_s16be', 'pcm_s24be', 'pcm_s32be', 'pcm_f32le', 'pcm_f32be', 'pcm_u8', 'pcm_s8']);
const ALLOWED_CODECS = new Set([...LOSSLESS, 'mp3', 'aac', 'vorbis', 'opus']);
const EXT_BY_FORMAT = { flac: '.flac', mp3: '.mp3', ogg: '.ogg', wav: '.wav', aiff: '.aiff', 'mov,mp4,m4a,3gp,3g2,mj2': '.m4a' };

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { maxBuffer: 8 * 1024 * 1024, timeout: opts.timeout || 120000 }, (err, stdout, stderr) => {
      if (err) { err.stderr = stderr; return reject(err); }
      resolve(stdout);
    });
  });
}

async function probe(file) {
  const out = await run('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file]);
  const j = JSON.parse(out);
  const a = (j.streams || []).find((s) => s.codec_type === 'audio');
  if (!a) return null;
  const fmt = j.format || {};
  let bitDepth = parseInt(a.bits_per_raw_sample || 0, 10) || 0;
  if (!bitDepth && /^pcm_[suf](\d+)/.test(a.codec_name)) bitDepth = parseInt(a.codec_name.match(/(\d+)/)[1], 10);
  const lossless = LOSSLESS.has(a.codec_name);
  const tags = {};
  for (const src of [fmt.tags || {}, a.tags || {}]) for (const [k, v] of Object.entries(src)) tags[k.toLowerCase()] = v;
  return {
    codec: a.codec_name, container: fmt.format_name, sampleRate: parseInt(a.sample_rate || 0, 10) || null,
    bitDepth: lossless ? (bitDepth || null) : null, channels: a.channels || null,
    channelLayout: a.channel_layout || null,
    bitrate: Math.round((parseInt(a.bit_rate || fmt.bit_rate || 0, 10) || 0) / 1000) || null,
    duration: parseFloat(fmt.duration || a.duration || 0) || null, lossless,
    hasArt: (j.streams || []).some((s) => s.disposition?.attached_pic), tags,
  };
}

const safe = (s, fallback) => {
  const v = String(s || '').normalize('NFC').replace(/[\/\\:*?"<>|\x00-\x1f]/g, '_').replace(/^\.+/, '').trim().slice(0, 120);
  return v || fallback;
};

function libraryRelPath(m, ext) {
  const albumArtist = safe(m.albumArtist || m.artist, 'Unknown Artist');
  let albumDir = safe(m.album, 'Unknown Album');
  if (m.year) albumDir += ` (${m.year})`;
  if (m.edition) albumDir += ` [${safe(m.edition, '')}]`;
  const disc = m.disc ? `${m.disc}-` : '';
  const trk = m.track ? `${String(m.track).padStart(2, '0')} - ` : '';
  const name = `${disc}${trk}${safe(m.title, 'Untitled')}${ext}`;
  return path.join(albumArtist, albumDir, name);
}

async function uniquePath(abs) {
  let p = abs; let i = 2;
  const { dir, name, ext } = path.parse(abs);
  while (true) {
    try { await fsp.access(p); p = path.join(dir, `${name} (${i++})${ext}`); } catch { return p; }
  }
}

// Writes corrected tags into a copy (stream copy, no re-encode).
async function retag(src, dest, m) {
  const meta = {
    title: m.title, artist: m.artist, album_artist: m.albumArtist, album: m.album, genre: m.genre,
    date: m.year ? String(m.year) : undefined, track: m.track ? String(m.track) : undefined,
    disc: m.disc ? String(m.disc) : undefined, albumversion: m.edition || undefined,
  };
  const args = ['-v', 'error', '-y', '-i', src, '-map', '0', '-c', 'copy', '-map_metadata', '0'];
  for (const [k, v] of Object.entries(meta)) if (v !== undefined && v !== null && v !== '') args.push('-metadata', `${k}=${v}`);
  const ext = path.extname(dest).toLowerCase();
  if (ext === '.wav' || ext === '.aiff' || ext === '.aif') args.push('-write_id3v2', '1');
  if (ext === '.m4a' || ext === '.mp4') args.push('-movflags', '+faststart');
  args.push(dest);
  await run('ffmpeg', args, { timeout: 600000 });
}

async function dirBytes(dir) {
  let total = 0; let files = 0;
  async function walk(d) {
    let ents; try { ents = await fsp.readdir(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) await walk(p);
      else if (e.isFile()) { try { total += (await fsp.stat(p)).size; files++; } catch {} }
    }
  }
  await walk(dir);
  return { bytes: total, files };
}

module.exports = { probe, libraryRelPath, uniquePath, retag, dirBytes, ALLOWED_CODECS, EXT_BY_FORMAT, safe };
