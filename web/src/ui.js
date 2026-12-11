// Shared UI: routing, artwork, rows, sheets, dialogs, track/album menus.
import { html, raw, esc, $, $$, fmtTime, toast, codecLabel, isLossless, fmtKHz, channelsLabel } from './util.js';
import { icon } from './icons.js';
import { sub, coverUrl } from './api.js';
import { player } from './player.js';

export const ctx = { me: null, prefs: {}, profiles: [], routes: [], render: null };

// ---------- routing ----------
export function go(path, { replace = false } = {}) {
  if (path === location.pathname + location.search) return ctx.render?.();
  history[replace ? 'replaceState' : 'pushState']({}, '', path);
  ctx.render?.();
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="/"]');
  if (!a || a.target || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault(); go(a.getAttribute('href'));
});

// ---------- artwork ----------
export function art(coverArt, size = 300, extra = '') {
  if (!coverArt) return raw(`<span class="art blank ${extra}">${icon('disc')}</span>`);
  return raw(`<span class="art ${extra}"><img loading="lazy" decoding="async" alt="" src="${esc(coverUrl(coverArt, size))}"></span>`);
}
export function mosaic(ids, size = 200) {
  const u = [...new Set(ids.filter(Boolean))].slice(0, 4);
  if (u.length < 4) return art(u[0], size * 2);
  return raw(`<span class="art mosaic">${u.map((id) => `<img loading="lazy" alt="" src="${esc(coverUrl(id, size))}">`).join('')}</span>`);
}
export const albumCard = (a) => html`<a href="/album/${a.id}" class="cap">${art(a.coverArt, 300)}<b>${a.name}</b><small>${a.artist}${a.year ? ` · ${a.year}` : ''}</small></a>`;

export function header(title, { back = true, right = '' } = {}) {
  return html`<header class="tbar">${back ? raw(`<button class="ibtn" data-back aria-label="Back">${icon('back')}</button>`) : raw('<span></span>')}<h1>${title}</h1>${raw(right || '<span></span>')}</header>`;
}
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-back]')) { if (history.length > 1) history.back(); else go('/'); }
});

// ---------- segmented control with sliding pill ----------
export function segmented(name, options, value, cls = '') {
  return html`<div class="seg ${cls}" role="group" data-seg="${name}"><span class="pill"></span>${options.map(([v, l]) => html`<button type="button" data-v="${v}" aria-pressed="${v === value}">${l}</button>`)}</div>`;
}
export function placePills(root = document) {
  for (const s of $$('.seg', root)) {
    const on = s.querySelector('button[aria-pressed=true]'); const p = s.querySelector('.pill'); if (!on || !p) continue;
    p.style.left = `${on.offsetLeft}px`; p.style.width = `${on.offsetWidth}px`;
  }
}
window.addEventListener('resize', () => placePills());

// ---------- track rows ----------
export function trackRow(s, i, { showArt = false, num = null, cur = false, handle = false } = {}) {
  const lead = showArt ? art(s.coverArt, 100) : raw(`<span class="n">${esc(num ?? s.track ?? '')}</span>`);
  return html`<div class="trk ${cur ? 'cur' : ''}" style="${showArt ? 'grid-template-columns:48px minmax(0,1fr) auto 44px' : ''}" data-i="${i}" role="button" tabindex="0">
    ${lead}<span><b>${s.title}</b><small>${s.artist}${showArt && s.album ? ` · ${s.album}` : ''}</small></span>
    <span class="d">${fmtTime(s.duration)}</span>
    ${handle ? raw(`<span class="handle" data-handle aria-label="Drag to reorder">${icon('grip')}</span>`) : raw(`<button class="mbtn" data-menu="${i}" aria-label="More for ${esc(s.title)}">${icon('more')}</button>`)}
  </div>`;
}

// ---------- quality ----------
export function qualityBadges(s, playback) {
  if (!s) return [];
  const b = [];
  b.push(html`<span class="badge">${codecLabel(s)}</span>`);
  if (s.samplingRate) b.push(html`<span class="badge">${fmtKHz(s.samplingRate)}</span>`);
  if (s.bitDepth) b.push(html`<span class="badge">${s.bitDepth}-bit</span>`);
  else if (s.bitRate && !isLossless(s)) b.push(html`<span class="badge">${s.bitRate} kbps</span>`);
  if (channelsLabel(s.channelCount)) b.push(html`<span class="badge">${channelsLabel(s.channelCount)}</span>`);
  if (playback?.mode === 'transcoded') b.push(html`<span class="badge warn">Transcoded · ${playback.label}</span>`);
  else if (playback) b.push(html`<span class="badge ok">Original file</span>`);
  return b;
}

// ---------- sheets ----------
let sheetClose = null;
export function openSheet(title, body, { dark = false, onOpen, onClose } = {}) {
  closeSheet();
  const root = document.getElementById('sheet-root');
  root.innerHTML = `<div class="sheetbg"></div><section class="sheet ${dark ? 'dark' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <div class="sh"><h3>${esc(title)}</h3><button class="ibtn ${dark ? 'ghost' : ''}" data-sclose aria-label="Close">${icon('close')}</button></div>
    <div class="sb">${body}</div></section>`;
  const bg = root.querySelector('.sheetbg'); const sh = root.querySelector('.sheet');
  requestAnimationFrame(() => { bg.classList.add('on'); sh.classList.add('on'); });
  const close = () => { bg.classList.remove('on'); sh.classList.remove('on'); setTimeout(() => { if (root.contains(sh)) root.innerHTML = ''; }, 240); sheetClose = null; onClose?.(); document.removeEventListener('keydown', esc_); };
  const esc_ = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', esc_);
  bg.onclick = close; sh.querySelector('[data-sclose]').onclick = close;
  sheetClose = close; onOpen?.(sh.querySelector('.sb'), close);
  setTimeout(() => sh.querySelector('[data-sclose]').focus(), 50);
  return { el: sh, body: sh.querySelector('.sb'), close };
}
export function closeSheet() { sheetClose?.(); }

export function confirmDialog(title, text, okLabel = 'Delete') {
  return new Promise((resolve) => {
    const d = document.createElement('div'); d.className = 'dialog';
    d.innerHTML = `<div class="card" role="alertdialog" aria-modal="true"><h3>${esc(title)}</h3><p>${esc(text)}</p><div class="row-btns"><button class="pc" data-no>Cancel</button><button class="pc red" data-ok>${esc(okLabel)}</button></div></div>`;
    document.body.appendChild(d);
    const done = (v) => { d.remove(); resolve(v); };
    d.querySelector('[data-no]').onclick = () => done(false); d.querySelector('[data-ok]').onclick = () => done(true);
    d.onclick = (e) => { if (e.target === d) done(false); };
    d.querySelector('[data-no]').focus();
  });
}
export function promptDialog(title, label, value = '') {
  return new Promise((resolve) => {
    const d = document.createElement('div'); d.className = 'dialog';
    d.innerHTML = `<form class="card"><h3>${esc(title)}</h3><label class="lab">${esc(label)}<input class="field" name="v" maxlength="120" value="${esc(value)}" required></label><div class="row-btns" style="margin-top:14px"><button type="button" class="pc" data-no>Cancel</button><button class="pc on">Save</button></div></form>`;
    document.body.appendChild(d);
    const f = d.querySelector('form'); const done = (v) => { d.remove(); resolve(v); };
    f.onsubmit = (e) => { e.preventDefault(); done(f.v.value.trim() || null); };
    d.querySelector('[data-no]').onclick = () => done(null);
    f.v.focus(); f.v.select();
  });
}

// ---------- actions ----------
export async function toggleStar(song, btn) {
  const on = !song.starred;
  try {
    await sub(on ? 'star' : 'unstar', { id: song.id });
    song.starred = on ? new Date().toISOString() : undefined;
    for (const q of player.queue) if (q.id === song.id) q.starred = song.starred;
    if (btn) { btn.classList.toggle('on', on); btn.innerHTML = icon(on ? 'heartf' : 'heart'); btn.setAttribute('aria-pressed', on); }
    toast(on ? 'Added to Favorites' : 'Removed from Favorites');
    player.emit('star');
  } catch { toast('Could not update Favorites'); }
}

export async function addToPlaylistSheet(songs) {
  const r = await sub('getPlaylists');
  const mine = (r.playlists?.playlist || []).filter((p) => p.owner === ctx.me.profile.username);
  const s = openSheet('Add to playlist', `<div class="menu">
    <button data-new>${icon('plus')}New mixtape…</button>
    ${mine.map((p) => `<button data-pl="${esc(p.id)}">${icon('note')}<span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(p.name)}</span><small class="mut">${p.songCount}</small></button>`).join('')}
  </div>`);
  s.body.onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    try {
      if (b.dataset.new != null) {
        const name = await promptDialog('New mixtape', 'Name'); if (!name) return;
        await sub('createPlaylist', { name, songId: songs.map((x) => x.id) });
        toast(`Created “${name}”`);
      } else {
        await sub('updatePlaylist', { playlistId: b.dataset.pl, songIdToAdd: songs.map((x) => x.id) });
        toast(`Added ${songs.length === 1 ? 'track' : `${songs.length} tracks`}`);
      }
      s.close();
    } catch { toast('Could not update the playlist'); }
  };
}

export function trackMenu(song, extra = []) {
  const items = [
    ['next', 'Play next', 'queue'], ['queue', 'Add to queue', 'plus'], ['pl', 'Add to playlist…', 'note'],
    ['fav', song.starred ? 'Remove from Favorites' : 'Add to Favorites', song.starred ? 'heartf' : 'heart'],
    ['album', 'Go to album', 'disc'], ['artist', 'Go to artist', 'me'], ...extra,
  ];
  const s = openSheet(song.title, `<div class="menu">${items.map(([k, l, i]) => `<button data-a="${k}">${icon(i)}${esc(l)}</button>`).join('')}</div>`);
  s.body.onclick = (e) => {
    const k = e.target.closest('button')?.dataset.a; if (!k) return;
    s.close();
    if (k === 'next') { player.playNext([song]); toast('Playing next'); }
    else if (k === 'queue') { player.addToQueue([song]); toast('Added to queue'); }
    else if (k === 'pl') addToPlaylistSheet([song]);
    else if (k === 'fav') toggleStar(song);
    else if (k === 'album') { closeNowPlaying(); go(`/album/${song.albumId}`); }
    else if (k === 'artist') { closeNowPlaying(); go(`/artist/${song.artistId}`); }
    else extra.find((x) => x[0] === k)?.[3]?.();
  };
}
export function closeNowPlaying() { ctx.closeNP?.(); }

// Wire a list of .trk rows: tap plays list from index, ⋯ opens menu.
export function wireTracks(root, songs, { onPlay } = {}) {
  root.addEventListener('click', (e) => {
    const m = e.target.closest('[data-menu]');
    if (m) { e.stopPropagation(); trackMenu(songs[+m.dataset.menu]); return; }
    const row = e.target.closest('.trk[data-i]'); if (!row || e.target.closest('[data-handle]')) return;
    const i = +row.dataset.i; (onPlay || ((idx) => player.setQueue(songs, idx)))(i);
  });
  root.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('.trk')) e.target.click(); });
}

// Pointer-driven drag-to-reorder on rows that have [data-handle].
export function dragReorder(list, onMove) {
  list.addEventListener('pointerdown', (e) => {
    const h = e.target.closest('[data-handle]'); if (!h) return;
    const row = h.closest('.trk'); const rows = [...list.querySelectorAll('.trk')];
    const from = rows.indexOf(row); if (from < 0) return;
    e.preventDefault(); h.setPointerCapture(e.pointerId);
    const startY = e.clientY; const rh = row.getBoundingClientRect().height; let to = from;
    row.classList.add('drag');
    const move = (ev) => {
      const dy = ev.clientY - startY; row.style.transform = `translateY(${dy}px)`;
      to = Math.max(0, Math.min(rows.length - 1, from + Math.round(dy / rh)));
      rows.forEach((r, i) => { if (r === row) return; let off = 0; if (from < to && i > from && i <= to) off = -rh; if (from > to && i < from && i >= to) off = rh; r.style.transform = off ? `translateY(${off}px)` : ''; r.style.transition = 'transform 120ms'; });
    };
    const up = () => {
      h.removeEventListener('pointermove', move); h.removeEventListener('pointerup', up); h.removeEventListener('pointercancel', up);
      rows.forEach((r) => { r.style.transform = ''; r.style.transition = ''; }); row.classList.remove('drag');
      if (to !== from) onMove(from, to);
    };
    h.addEventListener('pointermove', move); h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
  });
}

export function emptyState(chi, title, text, action = '') {
  return `<div class="empty">${chi}<h3>${esc(title)}</h3><p>${esc(text)}</p>${action}</div>`;
}
export const loading = () => '<div class="note" style="text-align:center">Loading…</div>';
