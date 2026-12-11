// PLAYLISTS — personal and shared mixtapes, auto mixes, drag-to-reorder.
import { sub } from '../api.js';
import { html, raw, esc, $, fmtTime, fmtDuration, toast } from '../util.js';
import { icon, chIcon } from '../icons.js';
import { player } from '../player.js';
import { ctx, art, header, mosaic, trackRow, wireTracks, dragReorder, promptDialog, confirmDialog, go, emptyState, openSheet } from '../ui.js';

const AUTO = {
  favorites: ['Favorites', 'Tracks you hearted'],
  recent: ['Recently Played', 'Albums you played lately'],
  frequent: ['Most Played', 'Your most-played albums'],
  newest: ['Recently Added', 'Newest albums in the library'],
};

async function coverIds(pl) {
  try { const r = await sub('getPlaylist', { id: pl.id }); return (r.playlist.entry || []).map((e) => e.coverArt); } catch { return []; }
}

export async function playlistsBody(body) {
  const r = await sub('getPlaylists');
  const all = r.playlists?.playlist || []; const me = ctx.me.profile.username;
  const mine = all.filter((p) => p.owner === me); const shared = all.filter((p) => p.owner !== me);
  const covers = await Promise.all(all.map(coverIds)); const cmap = new Map(all.map((p, i) => [p.id, covers[i]]));
  const card = (p) => html`<a href="/playlist/${p.id}" class="cap">${mosaic(cmap.get(p.id) || [], 150)}<b>${p.name}</b><small>${p.public ? (p.owner === me ? 'Shared · ' : `${p.owner} · `) : ''}${p.songCount} tracks</small></a>`;
  body.innerHTML = html`
    <div class="actions"><button class="gl" id="newpl">${raw(icon('plus'))}New Mixtape</button><span></span></div>
    <div class="sec"><h2>Auto mixes</h2></div>
    <div class="strip">${Object.entries(AUTO).map(([k, [t, d]]) => html`<a href="/mix/${k}" class="cap"><span class="art" style="display:grid;place-items:center;background:linear-gradient(160deg,#fff,#D6F6FF)">${raw(chIcon(k === 'favorites' ? 'playlists' : k === 'frequent' ? 'stats' : k === 'newest' ? 'upload' : 'albums'))}</span><b>${t}</b><small>${d}</small></a>`)}</div>
    <div class="sec"><h2>My mixtapes (${mine.length})</h2></div>
    ${mine.length ? html`<div class="grid">${mine.map(card)}</div>` : html`<p class="mut" style="margin:0 var(--pad)">No mixtapes yet. Make one and add tracks from any album.</p>`}
    ${shared.length ? html`<div class="sec"><h2>Shared in the household (${shared.length})</h2></div><div class="grid">${shared.map(card)}</div>` : ''}`.toString();
  $('#newpl').onclick = async () => {
    const name = await promptDialog('New mixtape', 'Name'); if (!name) return;
    const c = await sub('createPlaylist', { name }); go(`/playlist/${c.playlist.id}`);
  };
}

export async function playlistsView(view) {
  view.innerHTML = html`${header('Playlists', { back: false })}<div id="plb"></div>`.toString();
  await playlistsBody($('#plb'));
}

export async function playlistView(view, id) {
  const r = await sub('getPlaylist', { id }); const p = r.playlist; let songs = p.entry || [];
  const mine = p.owner === ctx.me.profile.username;
  const draw = () => {
    const total = songs.reduce((t, s) => t + (s.duration || 0), 0);
    view.innerHTML = html`${header('', { right: mine ? `<button class="ibtn" id="plm" aria-label="Playlist options">${icon('more')}</button>` : '' })}
    <div class="ahead">${mosaic(songs.map((s) => s.coverArt), 300)}<div><h1>${p.name}</h1>
      <div class="facts">${mine ? (p.public ? 'Shared with the household' : 'Private to you') : `Shared by ${p.owner}`} · ${songs.length} tracks · ${fmtDuration(total)}</div>
      ${p.comment ? html`<div class="facts">${p.comment}</div>` : ''}</div></div>
    <div class="actions"><button class="gl" id="pp" ${songs.length ? '' : 'disabled'}>${raw(icon('play'))}Play</button><button class="pc" id="ps" style="min-height:48px" ${songs.length ? '' : 'disabled'}>${raw(icon('shuffle'))}Shuffle</button></div>
    ${mine && songs.length > 1 ? html`<p class="mut small" style="text-align:center;margin:4px var(--pad)">Drag ${raw(icon('grip'))} to reorder</p>` : ''}
    <div style="height:10px"></div>
    ${songs.length ? html`<div class="tracks" id="pt">${songs.map((s, i) => trackRow(s, i, { showArt: true, handle: mine, cur: player.current?.id === s.id }))}</div>`
      : raw(emptyState(chIcon('playlists'), 'Empty mixtape', 'Open any album and use Add to Playlist, or the ⋯ menu on a track.'))}`.toString();
    if (!songs.length) return;
    $('#pp').onclick = () => player.setQueue(songs, 0);
    $('#ps').onclick = () => player.setQueue(songs, Math.floor(Math.random() * songs.length), { shuffle: true });
    const list = $('#pt');
    wireTracks(list, songs);
    if (mine) {
      // Handles replace the ⋯ button, so tapping the row plays; long-press-free removal lives in the options sheet.
      dragReorder(list, async (from, to) => {
        const next = [...songs]; const [x] = next.splice(from, 1); next.splice(to, 0, x);
        try { await sub('createPlaylist', { playlistId: p.id, songId: next.map((s) => s.id) }); songs = next; draw(); }
        catch { toast('Could not reorder'); draw(); }
      });
    }
  };
  draw();
  view.addEventListener('click', async (e) => {
    if (!e.target.closest('#plm')) return;
    const s = openSheet(p.name, `<div class="menu">
      <button data-a="rename">${icon('edit')}Rename</button>
      <button data-a="share">${icon('me')}${p.public ? 'Make private' : 'Share with the household'}</button>
      <button data-a="remove">${icon('close')}Remove tracks…</button>
      <button data-a="delete">${icon('trash')}Delete mixtape</button></div>`);
    s.body.onclick = async (ev) => {
      const a = ev.target.closest('button')?.dataset.a; if (!a) return; s.close();
      try {
        if (a === 'rename') { const n = await promptDialog('Rename', 'Name', p.name); if (n) { await sub('updatePlaylist', { playlistId: p.id, name: n }); p.name = n; draw(); } }
        if (a === 'share') { await sub('updatePlaylist', { playlistId: p.id, public: !p.public }); p.public = !p.public; draw(); toast(p.public ? 'Shared with the household' : 'Now private'); }
        if (a === 'delete' && await confirmDialog('Delete mixtape?', `“${p.name}” will be removed. The music stays in your library.`)) { await sub('deletePlaylist', { id: p.id }); go('/playlists', { replace: true }); }
        if (a === 'remove') {
          const rs = openSheet('Remove tracks', `<div class="menu">${songs.map((x, i) => `<button data-i="${i}">${icon('close')}<span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(x.title)}</span></button>`).join('')}</div>`);
          rs.body.onclick = async (ev2) => {
            const b = ev2.target.closest('button[data-i]'); if (!b) return; const i = +b.dataset.i;
            await sub('updatePlaylist', { playlistId: p.id, songIndexToRemove: i }); songs.splice(i, 1); rs.close(); draw(); toast('Removed');
          };
        }
      } catch { toast('That change did not save'); }
    };
  });
}

export async function autoMixView(view, kind) {
  const [title, desc] = AUTO[kind] || ['Mix', ''];
  let songs = []; let albums = [];
  if (kind === 'favorites') songs = (await sub('getStarred2')).starred2?.song || [];
  else albums = (await sub('getAlbumList2', { type: kind, size: 40 })).albumList2?.album || [];
  view.innerHTML = html`${header(title)}<p class="mut" style="text-align:center;margin:-4px var(--pad) 12px">${desc}</p>
    ${songs.length ? html`<div class="actions"><button class="gl" id="mp">${raw(icon('play'))}Play</button><button class="pc" id="ms" style="min-height:48px">${raw(icon('shuffle'))}Shuffle</button></div><div style="height:10px"></div><div class="tracks" id="mt">${songs.map((s, i) => trackRow(s, i, { showArt: true }))}</div>` : ''}
    ${albums.length ? html`<div class="grid">${albums.map((a) => html`<a href="/album/${a.id}" class="cap">${art(a.coverArt, 300)}<b>${a.name}</b><small>${a.artist}${kind === 'frequent' && a.playCount ? ` · ${a.playCount} plays` : ''}</small></a>`)}</div>` : ''}
    ${!songs.length && !albums.length ? raw(emptyState(chIcon('playlists'), 'Nothing here yet', kind === 'favorites' ? 'Tap the heart on any track to collect it here.' : 'This fills in as you listen.')) : ''}`.toString();
  if (songs.length) {
    wireTracks($('#mt'), songs);
    $('#mp').onclick = () => player.setQueue(songs, 0);
    $('#ms').onclick = () => player.setQueue(songs, Math.floor(Math.random() * songs.length), { shuffle: true });
  }
}
