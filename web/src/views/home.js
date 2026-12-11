// HOME CHANNEL — wordmark, profile, current album, Resume Listening, six channels.
import { sub } from '../api.js';
import { html, raw, esc, fmtTime, $ } from '../util.js';
import { icon, chIcon } from '../icons.js';
import { player } from '../player.js';
import { ctx, art, go } from '../ui.js';
import { openNowPlaying } from './nowplaying.js';

const WAVE = `<svg class="wave" viewBox="0 0 400 22" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="wv" x1="0" x2="1"><stop offset="0" stop-color="#00E5FF" stop-opacity="0"/><stop offset=".35" stop-color="#00E5FF"/><stop offset=".7" stop-color="#0066FF" stop-opacity=".7"/><stop offset="1" stop-color="#7768FF" stop-opacity="0"/></linearGradient></defs><path d="M0 14 C 90 2, 170 22, 260 10 S 360 6, 400 12" fill="none" stroke="url(#wv)" stroke-width="2.5"/><path d="M0 18 C 110 8, 200 24, 300 14 S 380 12, 400 16" fill="none" stroke="#B8F9FF" stroke-width="1.5" opacity=".8"/></svg>`;

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Late night listening' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

export async function homeView(view) {
  const me = ctx.me.profile;
  view.innerHTML = html`
  <header class="hd"><div class="hdrow">
    <div class="brand"><img src="/mark.svg" alt=""><div><div class="wm">ECHOS</div><div class="gk">Η Χ Ο Σ</div></div></div>
    <a class="ibtn" href="/me" aria-label="Settings">${raw(icon('gear'))}</a>
  </div>${raw(WAVE)}</header>
  <div class="homegrid"><div>
  <div class="hello"><span class="orb" style="--accent:${me.accent}">${(me.name || '?')[0]}</span><span><b>${greeting()}, ${me.name}</b><small>Ready for some music?</small></span></div>
  <div id="nowcard"></div>
  </div><div>
  <div class="tiles" role="list">
    ${[['albums', 'Albums', '/albums'], ['artists', 'Artists', '/library?tab=artists'], ['upload', 'Upload Music', '/upload'], ['playlists', 'Playlists', '/playlists'], ['vinyl', 'Vinyl Collection', '/vinyl'], ['stats', 'Listening Stats', '/stats']]
      .map(([k, l, h]) => html`<a class="tile" role="listitem" href="${h}">${raw(chIcon(k))}<b>${l}</b></a>`)}
  </div></div></div>`;
  await renderNow();
  const onT = () => { if (!document.body.contains($('#nowcard'))) return off(); updProgress(); };
  const onTrack = () => { if (!document.body.contains($('#nowcard'))) return off(); renderNow(); };
  const off = () => { player.removeEventListener('time', onT); player.removeEventListener('track', onTrack); player.removeEventListener('restored', onTrack); player.removeEventListener('state', onT); };
  player.addEventListener('time', onT); player.addEventListener('track', onTrack); player.addEventListener('restored', onTrack); player.addEventListener('state', onT);
}

let albumCache = { id: null, songs: [] };
async function renderNow() {
  const box = $('#nowcard'); if (!box) return;
  const cur = player.current;
  if (cur) {
    if (albumCache.id !== cur.albumId) {
      try { const r = await sub('getAlbum', { id: cur.albumId }); albumCache = { id: cur.albumId, songs: r.album.song || [], album: r.album }; } catch { albumCache = { id: cur.albumId, songs: [], album: null }; }
    }
    const a = albumCache.album;
    box.innerHTML = html`<div class="panel lit"><div class="nowc">
      <button id="nc-art" aria-label="Open Now Playing">${art(cur.coverArt, 300)}</button>
      <div><div class="k" id="nc-k">${player.playing ? 'Now Playing' : 'Paused'}</div>
        <h3>${cur.album}</h3><div class="by">${cur.artist}${cur.year ? ` · ${cur.year}` : ''}</div>
        <div class="prog"><i id="nc-bar"></i></div><div class="meta" id="nc-meta"></div></div>
    </div></div>
    <button class="gl big" id="resume">${raw(icon(player.playing ? 'pause' : 'play'))}<span>${player.playing ? 'Pause' : 'Resume Listening'}</span></button>`.toString();
    $('#nc-art').onclick = openNowPlaying;
    $('#resume').onclick = () => player.toggle();
    updProgress();
    return;
  }
  // Nothing queued: offer the most recently played album, or the newest.
  let alb = null; let label = 'Recently played';
  try { alb = (await sub('getAlbumList2', { type: 'recent', size: 1 })).albumList2?.album?.[0]; } catch {}
  if (!alb) { try { alb = (await sub('getAlbumList2', { type: 'newest', size: 1 })).albumList2?.album?.[0]; label = 'Newest in your library'; } catch {} }
  if (!alb) {
    box.innerHTML = html`<div class="panel lit" style="text-align:center"><b style="font:900 italic 20px var(--fd)">Your library is empty</b>
      <p class="mut small" style="margin:6px 0 12px">Upload tracks or whole albums and they appear here.</p></div>
      <a class="gl big" href="/upload">${raw(icon('upload'))}<span>Upload Music</span></a>`.toString();
    return;
  }
  box.innerHTML = html`<div class="panel lit"><div class="nowc"><a href="/album/${alb.id}">${art(alb.coverArt, 300)}</a>
    <div><div class="k">${label}</div><h3>${alb.name}</h3><div class="by">${alb.artist}${alb.year ? ` · ${alb.year}` : ''}</div>
    <div class="prog"><i style="width:0%"></i></div><div class="meta">${alb.songCount} tracks · ${fmtTime(alb.duration)}</div></div></div></div>
    <button class="gl big" id="resume">${raw(icon('play'))}<span>Play Album</span></button>`.toString();
  $('#resume').onclick = async () => { const r = await sub('getAlbum', { id: alb.id }); player.setQueue(r.album.song || [], 0); };
}

function updProgress() {
  const cur = player.current; const bar = $('#nc-bar'); if (!cur || !bar) return;
  const songs = albumCache.songs; const idx = songs.findIndex((s) => s.id === cur.id);
  const k = $('#nc-k'); if (k) k.textContent = player.playing ? 'Now Playing' : 'Paused';
  const r = $('#resume'); if (r) { const p = player.playing; if (r.dataset.p !== String(p)) { r.dataset.p = p; r.innerHTML = `${icon(p ? 'pause' : 'play')}<span>${p ? 'Pause' : 'Resume Listening'}</span>`; } }
  if (idx < 0 || !songs.length) {
    const d = player.duration; bar.style.width = `${d ? (player.position / d) * 100 : 0}%`;
    $('#nc-meta').textContent = `${fmtTime(player.position)} / ${fmtTime(d)}`; return;
  }
  const total = songs.reduce((t, s) => t + (s.duration || 0), 0);
  const done = songs.slice(0, idx).reduce((t, s) => t + (s.duration || 0), 0) + player.position;
  const pct = total ? Math.min(100, (done / total) * 100) : 0;
  bar.style.width = `${pct}%`;
  $('#nc-meta').textContent = `${idx + 1} / ${songs.length} · ${fmtTime(done)} / ${fmtTime(total)} (${Math.round(pct)}%)`;
}
