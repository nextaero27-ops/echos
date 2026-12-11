// MY LIBRARY — segmented All / Albums / Artists / Playlists, album & artist pages, search.
import { sub, allAlbums } from '../api.js';
import { html, raw, esc, $, $$, fmtTime, fmtDuration, debounce, store, codecLabel, fmtKHz, toast } from '../util.js';
import { icon, chIcon } from '../icons.js';
import { player } from '../player.js';
import { ctx, art, albumCard, header, segmented, placePills, trackRow, wireTracks, addToPlaylistSheet, toggleStar, go, emptyState, loading, mosaic } from '../ui.js';
import { playlistsBody } from './playlists.js';

const strip = (albums) => html`<div class="strip">${albums.map(albumCard)}</div>`;
const sec = (title, href) => html`<div class="sec"><h2>${title}</h2>${href ? raw(`<a class="more" href="${esc(href)}" aria-label="See all ${esc(title)}">${icon('back')}</a>`) : ''}</div>`;

export async function libraryView(view) {
  const tab = new URLSearchParams(location.search).get('tab') || 'all';
  view.innerHTML = html`${header('My Library', { right: `<a class="ibtn" href="/upload" aria-label="Upload music">${icon('plus')}</a>` })}
    ${segmented('lib', [['all', 'All'], ['albums', 'Albums'], ['artists', 'Artists'], ['playlists', 'Playlists']], tab)}<div id="libbody">${raw(loading())}</div>`.toString();
  placePills(view);
  view.querySelector('[data-seg=lib]').onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    history.replaceState({ keepScroll: true }, '', b.dataset.v === 'all' ? '/library' : `/library?tab=${b.dataset.v}`);
    $$('button', e.currentTarget).forEach((x) => x.setAttribute('aria-pressed', x === b)); placePills(view); loadTab(b.dataset.v);
  };
  await loadTab(tab);
}

async function loadTab(tab) {
  const body = $('#libbody'); if (!body) return;
  body.innerHTML = loading();
  if (tab === 'all') {
    const [newest, all, recent, starred, genres] = await Promise.all([
      sub('getAlbumList2', { type: 'newest', size: 20 }), sub('getAlbumList2', { type: 'alphabeticalByName', size: 30 }),
      sub('getAlbumList2', { type: 'recent', size: 20 }), sub('getStarred2'), sub('getGenres'),
    ]);
    const n = newest.albumList2?.album || []; const a = all.albumList2?.album || [];
    let total = null; try { total = (await sub('getArtists')).artists.index.reduce((t, i) => t + i.artist.reduce((x, y) => x + (y.albumCount || 0), 0), 0); } catch {}
    if (!a.length) { body.innerHTML = emptyState(chIcon('upload'), 'No music yet', 'Upload your albums and tracks to start your collection.', `<a class="gl" href="/upload">${icon('upload')}Upload Music</a>`); return; }
    const fav = starred.starred2 || {}; const g = (genres.genres?.genre || []).sort((x, y) => y.albumCount - x.albumCount);
    body.innerHTML = html`
      ${sec(`Recently Added (${n.length})`, '/albums?sort=newest')}${strip(n)}
      ${sec(`Your Albums${total != null ? ` (${total})` : ''}`, '/albums')}${strip(a)}
      ${(recent.albumList2?.album || []).length ? html`${sec('Recently Played', '/albums?sort=recent')}${strip(recent.albumList2.album)}` : ''}
      ${(fav.album || []).length ? html`${sec('Favorite Albums', '/albums?sort=starred')}${strip(fav.album)}` : ''}
      ${(fav.song || []).length ? html`${sec(`Favorite Tracks (${fav.song.length})`, '/mix/favorites')}` : ''}
      ${g.length ? html`${sec('Genres')}<div class="chips">${g.map((x) => html`<a class="chip" href="/genre/${encodeURIComponent(x.value)}">${x.value} <span class="mut">${x.albumCount}</span></a>`)}</div>` : ''}`.toString();
  } else if (tab === 'albums') {
    await albumsBody(body);
  } else if (tab === 'artists') {
    const r = await sub('getArtists');
    const list = (r.artists?.index || []).flatMap((i) => i.artist);
    body.innerHTML = list.length ? html`<div class="search">${raw(icon('search'))}<input id="af" placeholder="Filter artists" aria-label="Filter artists"></div>
      <div id="alist">${list.map((a) => html`<a class="lrow round" href="/artist/${a.id}" data-n="${(a.name || '').toLowerCase()}">${art(a.coverArt, 100)}<span><b>${a.name}</b><small>${a.albumCount} album${a.albumCount === 1 ? '' : 's'}</small></span>${raw(icon('back', 'flip'))}</a>`)}</div>`.toString()
      : emptyState(chIcon('artists'), 'No artists yet', 'Artists appear once you upload music.');
    $('#af')?.addEventListener('input', (e) => { const q = e.target.value.toLowerCase(); $$('#alist .lrow').forEach((r) => { r.hidden = q && !r.dataset.n.includes(q); }); });
    $$('#alist svg.flip').forEach((s) => { s.style.transform = 'rotate(180deg)'; s.style.color = '#9AB0C2'; });
  } else if (tab === 'playlists') {
    await playlistsBody(body);
  }
}

// Complete collection with search, sort, grid/list.
async function albumsBody(body, initialSort) {
  const params = new URLSearchParams(location.search);
  let sort = initialSort || params.get('sort') || 'name'; let mode = store.get('echos:albumview', 'grid'); let q = '';
  const typeFor = { name: 'alphabeticalByName', artist: 'alphabeticalByArtist', newest: 'newest', recent: 'recent', frequent: 'frequent', year: 'byYear', starred: 'starred' };
  body.innerHTML = html`<div class="search">${raw(icon('search'))}<input id="albf" placeholder="Search albums or artists" aria-label="Search albums"></div>
    <div class="chips" id="sorts">${[['name', 'A–Z'], ['artist', 'Artist'], ['year', 'Year'], ['newest', 'Recently added'], ['recent', 'Recently played'], ['frequent', 'Most played'], ['starred', 'Favorites']].map(([k, l]) => html`<button class="chip" data-s="${k}" aria-pressed="${k === sort}">${l}</button>`)}
    <button class="chip" id="vmode" aria-label="Toggle list view">${raw(icon(mode === 'grid' ? 'list' : 'grid'))}</button></div><div id="albs">${raw(loading())}</div>`.toString();
  let albums = [];
  const draw = () => {
    const box = $('#albs'); if (!box) return;
    const f = q ? albums.filter((a) => `${a.name} ${a.artist}`.toLowerCase().includes(q)) : albums;
    if (!f.length) { box.innerHTML = `<p class="mut" style="text-align:center;padding:20px">${albums.length ? 'No matching albums.' : 'Nothing here yet.'}</p>`; return; }
    box.innerHTML = mode === 'grid' ? html`<div class="grid">${f.map(albumCard)}</div>`.toString()
      : f.map((a) => html`<a class="lrow" href="/album/${a.id}">${art(a.coverArt, 100)}<span><b>${a.name}</b><small>${a.artist}${a.year ? ` · ${a.year}` : ''} · ${a.songCount} tracks</small></span><span class="mut small">${fmtTime(a.duration)}</span></a>`).join('');
  };
  const load = async () => {
    $('#albs').innerHTML = loading();
    if (sort === 'year') { albums = []; let off = 0; while (true) { const r = await sub('getAlbumList2', { type: 'byYear', fromYear: 0, toYear: 3000, size: 500, offset: off }); const a = r.albumList2?.album || []; albums.push(...a); if (a.length < 500) break; off += 500; } }
    else albums = await allAlbums(typeFor[sort]);
    draw();
  };
  $('#albf').addEventListener('input', debounce((e) => { q = e.target.value.trim().toLowerCase(); draw(); }, 120));
  $('#sorts').onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'vmode') { mode = mode === 'grid' ? 'list' : 'grid'; store.set('echos:albumview', mode); b.innerHTML = icon(mode === 'grid' ? 'list' : 'grid'); draw(); return; }
    sort = b.dataset.s; $$('#sorts [data-s]').forEach((x) => x.setAttribute('aria-pressed', x === b)); load();
  };
  await load();
}

export async function albumsView(view) {
  view.innerHTML = html`${header('Albums')}<div id="libbody"></div>`.toString();
  await albumsBody($('#libbody'));
}

export async function albumView(view, id) {
  const r = await sub('getAlbum', { id });
  const a = r.album; const songs = a.song || [];
  const total = songs.reduce((t, s) => t + (s.duration || 0), 0);
  const discs = [...new Set(songs.map((s) => s.discNumber || 1))];
  const discTitle = (n) => (a.discTitles || []).find((d) => d.disc === n)?.title;
  // Verified quality summary across the album's actual files.
  const qset = [...new Set(songs.map((s) => [codecLabel(s), s.samplingRate ? fmtKHz(s.samplingRate) : '', s.bitDepth ? `${s.bitDepth}-bit` : (s.bitRate ? `${s.bitRate} kbps` : '')].filter(Boolean).join(' · ')))];
  const artistsDiffer = songs.some((s) => s.artist !== a.artist);
  view.innerHTML = html`${header('', { right: `<button class="ibtn" id="amore" aria-label="More">${icon('more')}</button>` })}
  <div class="ahead">${art(a.coverArt, 600)}
    <div><h1>${a.name}${a.version ? html` <span class="mut" style="font-size:.6em">(${a.version})</span>` : ''}</h1>
    <a class="by" href="/artist/${a.artistId}">${a.displayArtist || a.artist}</a>
    <div class="facts">${[a.year || (a.originalReleaseDate?.year), a.genre, `${songs.length} tracks`, fmtDuration(total), discs.length > 1 ? `${discs.length} discs` : ''].filter(Boolean).join(' · ')}</div>
    ${(a.recordLabels || []).length ? html`<div class="facts">${a.recordLabels.map((l) => l.name).join(', ')}</div>` : ''}
    <div class="qual" style="margin-top:8px">${qset.map((q) => html`<span class="badge">${q}</span>`)}</div></div>
  </div>
  <div class="actions"><button class="gl" id="pa">${raw(icon('play'))}Play Album</button><button class="pc" id="sa" style="min-height:48px">${raw(icon('shuffle'))}Shuffle</button></div>
  <div class="actions2"><button class="pc sm" id="aq">${raw(icon('queue'))}Add to Queue</button><button class="pc sm" id="ap">${raw(icon('note'))}Add to Playlist</button>
    <button class="pc sm ${a.starred ? 'on' : ''}" id="af" aria-pressed="${!!a.starred}">${raw(icon(a.starred ? 'heartf' : 'heart'))}Favorite</button></div>
  <div id="tl">${discs.map((d) => html`${discs.length > 1 ? html`<div class="disc">Disc ${d}${discTitle(d) ? ` · ${discTitle(d)}` : ''}</div>` : html`<div style="height:12px"></div>`}
    <div class="tracks">${songs.map((s, i) => ((s.discNumber || 1) === d ? trackRow(artistsDiffer ? s : { ...s, artist: [s.samplingRate && fmtKHz(s.samplingRate), s.bitDepth && `${s.bitDepth}-bit`].filter(Boolean).join(' · ') || codecLabel(s) }, i, { cur: player.current?.id === s.id }) : ''))}</div>`)}</div>
  <p class="mut small" style="text-align:center;margin:14px var(--pad)">Quality shown is read from each file's headers by the server. Playback uses the original file whenever this browser supports its codec.</p>`.toString();
  wireTracks($('#tl'), songs);
  $('#pa').onclick = () => player.setQueue(songs, 0);
  $('#sa').onclick = () => player.setQueue(songs, Math.floor(Math.random() * songs.length), { shuffle: true });
  $('#aq').onclick = () => { player.addToQueue(songs); toast(`Added ${songs.length} tracks to queue`); };
  $('#ap').onclick = () => addToPlaylistSheet(songs);
  $('#af').onclick = async (e) => {
    const b = e.currentTarget; const on = !a.starred;
    try { await sub(on ? 'star' : 'unstar', { albumId: a.id }); a.starred = on || undefined; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.innerHTML = `${icon(on ? 'heartf' : 'heart')}Favorite`; toast(on ? 'Album added to Favorites' : 'Album removed from Favorites'); }
    catch { toast('Could not update Favorites'); }
  };
  $('#amore').onclick = () => { player.playNext(songs); toast('Album will play next'); };
  $('#amore').setAttribute('aria-label', 'Play album next');
  $('#amore').innerHTML = icon('queue');
}

export async function artistView(view, id) {
  const r = await sub('getArtist', { id }); const ar = r.artist;
  const albums = (ar.album || []).sort((x, y) => (y.year || 0) - (x.year || 0));
  view.innerHTML = html`${header(ar.name)}
    <div class="actions"><button class="gl" id="pall">${raw(icon('play'))}Play All</button><button class="pc" id="shall" style="min-height:48px">${raw(icon('shuffle'))}Shuffle</button></div>
    ${sec(`Albums (${albums.length})`)}<div class="grid">${albums.map(albumCard)}</div>`.toString();
  const songsOf = async () => (await Promise.all(albums.map((a) => sub('getAlbum', { id: a.id })))).flatMap((x) => x.album.song || []);
  $('#pall').onclick = async () => player.setQueue(await songsOf(), 0);
  $('#shall').onclick = async () => { const s = await songsOf(); player.setQueue(s, Math.floor(Math.random() * s.length), { shuffle: true }); };
}

export async function genreView(view, genre) {
  const out = []; let off = 0;
  while (true) { const r = await sub('getAlbumList2', { type: 'byGenre', genre, size: 500, offset: off }); const a = r.albumList2?.album || []; out.push(...a); if (a.length < 500) break; off += 500; }
  view.innerHTML = html`${header(genre)}<div class="actions"><button class="gl" id="gsh">${raw(icon('shuffle'))}Shuffle ${genre}</button><span></span></div><div class="grid">${out.map(albumCard)}</div>`.toString();
  $('#gsh').onclick = async () => { const r = await sub('getSongsByGenre', { genre, count: 500 }); const s = r.songsByGenre?.song || []; if (s.length) player.setQueue(s, Math.floor(Math.random() * s.length), { shuffle: true }); };
}

export async function searchView(view) {
  const q0 = new URLSearchParams(location.search).get('q') || '';
  view.innerHTML = html`${header('Search', { back: false })}<div class="search">${raw(icon('search'))}<input id="sq" type="search" placeholder="Artists, albums, tracks" aria-label="Search" value="${q0}" autocomplete="off"></div><div id="sr"></div>`.toString();
  const input = $('#sq');
  const run = async () => {
    const q = input.value.trim(); history.replaceState({ keepScroll: true }, '', q ? `/search?q=${encodeURIComponent(q)}` : '/search');
    const box = $('#sr'); if (!q) { box.innerHTML = '<p class="mut" style="text-align:center;padding:24px">Search your whole collection.</p>'; return; }
    const r = await sub('search3', { query: q, artistCount: 10, albumCount: 20, songCount: 40 });
    const s = r.searchResult3 || {}; const songs = s.song || [];
    if (input.value.trim() !== q) return;
    box.innerHTML = html`
      ${(s.artist || []).length ? html`${sec('Artists')}${s.artist.map((a) => html`<a class="lrow round" href="/artist/${a.id}">${art(a.coverArt, 100)}<span><b>${a.name}</b><small>${a.albumCount} albums</small></span><span></span></a>`)}` : ''}
      ${(s.album || []).length ? html`${sec('Albums')}${strip(s.album)}` : ''}
      ${songs.length ? html`${sec('Tracks')}<div class="tracks" id="srt">${songs.map((x, i) => trackRow(x, i, { showArt: true }))}</div>` : ''}
      ${!(s.artist || []).length && !(s.album || []).length && !songs.length ? html`<p class="mut" style="text-align:center;padding:24px">Nothing matches “${q}”.</p>` : ''}`.toString();
    const t = $('#srt'); if (t) wireTracks(t, songs);
  };
  input.addEventListener('input', debounce(run, 220));
  run(); setTimeout(() => input.focus(), 60);
}
