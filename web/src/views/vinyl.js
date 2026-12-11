// VINYL COLLECTION — physical record catalogue with a record-crate browser.
import { api, sub, coverUrl } from '../api.js';
import { html, raw, esc, $, $$, toast, reducedMotion, store } from '../util.js';
import { icon, chIcon } from '../icons.js';
import { ctx, header, go, confirmDialog, emptyState, openSheet, art } from '../ui.js';
import { player } from '../player.js';

const GRADES = ['M', 'NM', 'VG+', 'VG', 'G+', 'G', 'F', 'P'];
const GRADE_NAMES = { M: 'Mint', NM: 'Near Mint', 'VG+': 'Very Good Plus', VG: 'Very Good', 'G+': 'Good Plus', G: 'Good', F: 'Fair', P: 'Poor' };
const SORTS = [['artist', 'Artist'], ['acquired', 'Recently acquired'], ['genre', 'Genre'], ['pressing', 'Pressing year'], ['rating', 'My rating']];
const photoUrl = (r, n) => `/api/vinyl/${encodeURIComponent(r.id)}/photos/${encodeURIComponent(n)}`;
const colorSwatch = (c) => {
  const m = { black: '#111', clear: 'rgba(220,240,255,.6)', white: '#f5f5f5', red: '#d33', blue: '#2563eb', green: '#16a34a', yellow: '#facc15', orange: '#f97316', pink: '#f472b6', purple: '#8b5cf6', gold: '#d4a017', silver: '#c0c7d0', grey: '#888', gray: '#888' };
  const k = String(c || '').toLowerCase().split(/[\s/,-]+/).find((w) => m[w]); return k ? m[k] : 'conic-gradient(#00E5FF,#7768FF,#0066FF,#00E5FF)';
};
function sleeveFace(r) {
  if (r.photos[0]) return `<img src="${esc(photoUrl(r, r.photos[0]))}" alt="" loading="lazy">`;
  if (r.digital_album_id) return `<img src="${esc(coverUrl(`al-${r.digital_album_id}`, 400))}" alt="" loading="lazy">`;
  return `<span class="txt">${esc(r.album)}<small>${esc(r.artist)}</small></span>`;
}

export async function vinylView(view) {
  const { records } = await api.get('/api/vinyl');
  let sort = store.get('echos:vinylsort', 'artist'); let q = ''; let mode = store.get('echos:vinylmode', 'crate');
  view.innerHTML = html`${header('Vinyl Collection', { right: `<a class="ibtn" href="/vinyl/new" aria-label="Add a record">${icon('plus')}</a>` })}
    ${records.length ? html`<div class="search">${raw(icon('search'))}<input id="vq" placeholder="Search artist, album, label, catalogue no." aria-label="Search records"></div>
    <div class="chips" id="vs">${SORTS.map(([k, l]) => html`<button class="chip" data-s="${k}" aria-pressed="${k === sort}">${l}</button>`)}<button class="chip" id="vm" aria-label="Switch crate or grid view">${raw(icon(mode === 'crate' ? 'grid' : 'vinyl'))}</button></div>` : ''}
    <div id="vb"></div>`.toString();
  if (!records.length) {
    $('#vb').innerHTML = emptyState(chIcon('vinyl'), 'Start your crate', 'Catalogue each physical pressing: label, catalogue number, condition, colour, photos and what you paid.', `<a class="gl" href="/vinyl/new">${icon('plus')}Add a record</a>`);
    return;
  }
  const sorted = () => {
    const f = q ? records.filter((r) => [r.artist, r.album, r.label, r.catalog_no, r.edition, r.genre].join(' ').toLowerCase().includes(q)) : [...records];
    const by = {
      artist: (a, b) => a.artist.localeCompare(b.artist) || (a.original_year || 0) - (b.original_year || 0),
      acquired: (a, b) => (b.acquired_on || '').localeCompare(a.acquired_on || '') || b.created_at - a.created_at,
      genre: (a, b) => (a.genre || '~').localeCompare(b.genre || '~') || a.artist.localeCompare(b.artist),
      pressing: (a, b) => (a.pressing_year || 9999) - (b.pressing_year || 9999),
      rating: (a, b) => b.myRating - a.myRating || a.artist.localeCompare(b.artist),
    }[sort];
    return f.sort(by);
  };
  const draw = () => {
    const list = sorted(); const vb = $('#vb');
    if (!list.length) { vb.innerHTML = '<p class="mut" style="text-align:center;padding:20px">No records match.</p>'; return; }
    if (mode === 'grid') {
      vb.innerHTML = `<div class="grid">${list.map((r) => `<a href="/vinyl/${esc(r.id)}" class="cap"><span class="art" style="border-radius:6px;background:linear-gradient(150deg,#1B2A3C,#0A1220)">${sleeveFace(r)}</span><b>${esc(r.album)}</b><small>${esc(r.artist)}${r.pressing_year ? ` · ${r.pressing_year} pressing` : ''}</small></a>`).join('')}</div>`;
      return;
    }
    vb.innerHTML = `<div class="crate-env"><div class="crate" id="crate" tabindex="0" aria-label="Record crate. Use arrow keys to flip.">${list.map((r) => `<a class="sleeve" href="/vinyl/${esc(r.id)}" aria-label="${esc(r.album)} by ${esc(r.artist)}"><span class="sv">${sleeveFace(r)}</span>
      <span class="cap" style="display:block"><b>${esc(r.album)}</b><small>${esc(r.artist)}</small><small>${[r.label, r.catalog_no].filter(Boolean).map(esc).join(' · ')}</small>
      <span style="display:flex;gap:6px;justify-content:center;margin-top:6px;flex-wrap:wrap">${r.color ? `<span class="vtag"><i style="background:${colorSwatch(r.color)}"></i>${esc(r.color)}</span>` : ''}${r.record_condition ? `<span class="vtag">${esc(r.record_condition)}</span>` : ''}</span></span></a>`).join('')}</div>
      <div class="row-btns" style="justify-content:center;padding:0 0 8px"><button class="pc sm" id="cprev" aria-label="Previous record">${icon('back')}</button><span class="mut small" id="ccount" style="align-self:center"></span><button class="pc sm" id="cnext" aria-label="Next record"><span style="display:inline-flex;transform:rotate(180deg)">${icon('back')}</span></button></div></div>`;
    const crate = $('#crate'); const sleeves = $$('.sleeve', crate);
    const tilt = () => {
      const mid = crate.scrollLeft + crate.clientWidth / 2; let best = 0; let bd = Infinity;
      sleeves.forEach((s, i) => {
        const c = s.offsetLeft + s.offsetWidth / 2; const d = (c - mid) / s.offsetWidth;
        if (Math.abs(d) < bd) { bd = Math.abs(d); best = i; }
        if (!reducedMotion()) s.style.transform = `rotateY(${Math.max(-55, Math.min(55, -d * 38))}deg) translateZ(${-Math.min(1, Math.abs(d)) * 60}px)`;
        s.style.zIndex = String(100 - Math.round(Math.abs(d) * 10));
      });
      sleeves.forEach((s, i) => s.classList.toggle('center', i === best));
      $('#ccount').textContent = `${best + 1} / ${sleeves.length}`; crate.dataset.i = best;
    };
    let raf = 0; crate.addEventListener('scroll', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(tilt); }, { passive: true });
    const step = (n) => { const i = Math.max(0, Math.min(sleeves.length - 1, +crate.dataset.i + n)); sleeves[i].scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', inline: 'center', block: 'nearest' }); };
    $('#cprev').onclick = () => step(-1); $('#cnext').onclick = () => step(1);
    crate.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') { e.preventDefault(); step(1); } if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); } });
    requestAnimationFrame(tilt);
  };
  $('#vq').addEventListener('input', (e) => { q = e.target.value.trim().toLowerCase(); draw(); });
  $('#vs').onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'vm') { mode = mode === 'crate' ? 'grid' : 'crate'; store.set('echos:vinylmode', mode); b.innerHTML = icon(mode === 'crate' ? 'grid' : 'vinyl'); draw(); return; }
    sort = b.dataset.s; store.set('echos:vinylsort', sort); $$('#vs [data-s]').forEach((x) => x.setAttribute('aria-pressed', x === b)); draw();
  };
  draw();
}

export async function vinylRecordView(view, id) {
  const r = await api.get(`/api/vinyl/${encodeURIComponent(id)}`);
  let linked = null;
  if (r.digital_album_id) { try { linked = (await sub('getAlbum', { id: r.digital_album_id })).album; } catch {} }
  const others = r.ratings.filter((x) => x.nd_user_id !== ctx.me.profile.ndUserId);
  const rows = [
    ['Artist', r.artist], ['Album', r.album], ['Original release', r.original_year], ['Pressing year', r.pressing_year], ['Label', r.label], ['Catalogue no.', r.catalog_no],
    ['Edition', r.edition], ['Vinyl colour', r.color], ['Record condition', r.record_condition && `${r.record_condition} · ${GRADE_NAMES[r.record_condition]}`],
    ['Sleeve condition', r.sleeve_condition && `${r.sleeve_condition} · ${GRADE_NAMES[r.sleeve_condition]}`], ['Genre', r.genre],
    ['Purchase price', r.price_cents != null ? new Intl.NumberFormat(undefined, { style: 'currency', currency: r.currency || 'USD' }).format(r.price_cents / 100) : null],
    ['Acquired', r.acquired_on],
  ].filter(([, v]) => v != null && v !== '');
  const stars = (n) => [1, 2, 3, 4, 5].map((i) => `<button data-star="${i}" aria-label="${i} star${i > 1 ? 's' : ''}" aria-pressed="${i <= n}">${icon(i <= n ? 'starf' : 'star')}</button>`).join('');
  view.innerHTML = html`${header('', { right: `<a class="ibtn" href="/vinyl/${esc(r.id)}/edit" aria-label="Edit record">${icon('edit')}</a>` })}
    ${r.photos.length ? html`<div class="photos">${r.photos.map((p) => html`<figure><img src="${photoUrl(r, p)}" alt="Photo of ${r.album}"><button class="ibtn" data-delp="${p}" aria-label="Delete photo">${raw(icon('trash'))}</button></figure>`)}</div>`
      : html`<div class="ahead"><span class="art" style="border-radius:8px;background:linear-gradient(150deg,#1B2A3C,#0A1220);width:min(64vw,260px);margin:0 auto">${raw(sleeveFace(r))}</span></div>`}
    <div class="ahead" style="margin-top:6px"><div><h1>${r.album}</h1><div class="by">${r.artist}</div>
      <div class="facts">${[r.pressing_year && `${r.pressing_year} pressing`, r.label, r.catalog_no].filter(Boolean).join(' · ')}</div></div></div>
    <div class="actions2"><label class="pc sm">${raw(icon('camera'))}Add photo<input type="file" accept="image/jpeg,image/png,image/webp" class="sr" id="ph"></label></div>
    <div class="panel" style="text-align:center"><div class="small mut">My rating</div><div class="stars" id="stars">${raw(stars(r.myRating))}</div>
      ${others.length ? html`<div class="small mut">${others.map((o) => { const p = ctx.profiles?.find?.((x) => x.ndUserId === o.nd_user_id); return `${p?.name || 'Household'}: ${'★'.repeat(o.rating)}`; }).join(' · ')}</div>` : ''}</div>
    <div class="panel"><dl class="kv">${rows.map(([k, v]) => html`<dt>${k}</dt><dd>${v}</dd>`)}</dl>
      ${r.notes ? html`<p style="white-space:pre-wrap;margin:14px 0 0">${r.notes}</p>` : ''}</div>
    <div class="panel">${linked ? html`<div class="lrow" style="padding:0">${art(linked.coverArt, 100)}<span><b>Digital album in library</b><small>${linked.name} · ${linked.songCount} tracks</small></span><button class="pc sm" id="playdig">${raw(icon('play'))}Play</button></div>`
      : html`<div class="small mut">Physical record only. No digital copy is linked, and owning the record doesn't add one to the library.</div>`}
      <div class="row-btns" style="margin-top:10px"><button class="pc sm" id="link">${raw(icon('link'))}${linked ? 'Change linked album' : 'Link a digital album'}</button>${linked ? raw('<button class="pc sm" id="unlink">Unlink</button>') : ''}</div></div>
    <div style="padding:0 var(--pad) 20px"><button class="pc red" id="del">${raw(icon('trash'))}Remove from collection</button></div>`.toString();
  $('#stars').onclick = async (e) => {
    const b = e.target.closest('[data-star]'); if (!b) return; const n = +b.dataset.star === r.myRating ? 0 : +b.dataset.star;
    await api.put(`/api/vinyl/${r.id}/rating`, { rating: n }); r.myRating = n; $('#stars').innerHTML = stars(n);
  };
  $('#ph').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return; const fd = new FormData(); fd.append('file', f, f.name);
    try { await api.post(`/api/vinyl/${r.id}/photos`, fd); vinylRecordView(view, id); } catch (er) { toast(er.message === 'image_too_large' ? 'Photo is over 20 MB' : 'Photo upload failed'); }
  };
  view.querySelectorAll('[data-delp]').forEach((b) => { b.onclick = async () => { if (await confirmDialog('Delete photo?', 'This photo will be removed.')) { await api.del(`/api/vinyl/${r.id}/photos/${encodeURIComponent(b.dataset.delp)}`); vinylRecordView(view, id); } }; });
  $('#playdig')?.addEventListener('click', () => player.setQueue(linked.song || [], 0));
  $('#unlink')?.addEventListener('click', async () => { await api.put(`/api/vinyl/${r.id}`, { ...r, digital_album_id: null }); vinylRecordView(view, id); });
  $('#link').onclick = () => linkPicker(r.artist, r.album, async (albumId) => { await api.put(`/api/vinyl/${r.id}`, { ...r, digital_album_id: albumId }); vinylRecordView(view, id); });
  $('#del').onclick = async () => { if (await confirmDialog('Remove record?', `${r.album} and its photos will be removed from the catalogue.`, 'Remove')) { await api.del(`/api/vinyl/${r.id}`); go('/vinyl', { replace: true }); } };
}

function linkPicker(artist, album, onPick) {
  const s = openSheet('Link a digital album', `<div class="search" style="margin-top:4px">${icon('search')}<input id="lq" value="${esc(`${album}`)}" aria-label="Search albums"></div><div id="lr"></div>`);
  const run = async () => {
    const q = $('#lq', s.el).value.trim(); if (!q) return;
    const r = await sub('search3', { query: q, albumCount: 20, artistCount: 0, songCount: 0 });
    const al = r.searchResult3?.album || [];
    $('#lr', s.el).innerHTML = al.length ? al.map((a) => `<button class="lrow" data-id="${esc(a.id)}">${art(a.coverArt, 100)}<span><b>${esc(a.name)}</b><small>${esc(a.artist)}${a.year ? ` · ${a.year}` : ''}${a.version ? ` · ${esc(a.version)}` : ''}</small></span><span></span></button>`).join('') : '<p class="mut" style="text-align:center">No matching albums in the library.</p>';
  };
  $('#lq', s.el).addEventListener('input', () => { clearTimeout(s.t); s.t = setTimeout(run, 250); });
  $('#lr', s.el).onclick = (e) => { const b = e.target.closest('[data-id]'); if (b) { s.close(); onPick(b.dataset.id); } };
  run();
}

export async function vinylEditView(view, id) {
  const r = id ? await api.get(`/api/vinyl/${encodeURIComponent(id)}`) : { currency: store.get('echos:currency', 'USD') };
  const f = (k, label, attrs = '') => html`<label class="lab">${label}<input class="field" name="${k}" value="${r[k] ?? ''}" ${raw(attrs)}></label>`;
  const g = (k, label) => html`<label class="lab">${label}<select class="field" name="${k}"><option value="">—</option>${GRADES.map((x) => html`<option value="${x}" ${r[k] === x ? 'selected' : ''}>${x} · ${GRADE_NAMES[x]}</option>`)}</select></label>`;
  view.innerHTML = html`${header(id ? 'Edit record' : 'Add a record')}
    <form class="form" id="vf" novalidate>
      ${f('artist', 'Artist *', 'required maxlength="200"')}${f('album', 'Album *', 'required maxlength="200"')}
      <div class="g2">${f('original_year', 'Original release year', 'inputmode="numeric" maxlength="4"')}${f('pressing_year', 'Pressing year', 'inputmode="numeric" maxlength="4"')}</div>
      <div class="g2">${f('label', 'Record label')}${f('catalog_no', 'Catalogue number')}</div>
      <div class="g2">${f('edition', 'Edition / pressing', 'placeholder="e.g. 2016 180g reissue"')}${f('color', 'Vinyl colour', 'placeholder="Black, clear, blue marble…"')}</div>
      <div class="g2">${g('record_condition', 'Record condition')}${g('sleeve_condition', 'Sleeve condition')}</div>
      <div class="g2">${f('genre', 'Genre')}${f('acquired_on', 'Acquired on', 'type="date"')}</div>
      <div class="g2"><label class="lab">Purchase price<input class="field" name="price" inputmode="decimal" value="${r.price_cents != null ? (r.price_cents / 100).toFixed(2) : ''}"></label>${f('currency', 'Currency', 'maxlength="3" style="text-transform:uppercase"')}</div>
      <label class="lab">Notes<textarea class="field" name="notes" maxlength="4000">${r.notes || ''}</textarea></label>
      <p class="err" id="ferr" role="alert"></p>
      <button class="gl full">${raw(icon('check'))}${id ? 'Save changes' : 'Add to collection'}</button>
      <p class="mut small">You can add photos and link a digital album once the record is saved.</p>
    </form>`.toString();
  $('#vf').onsubmit = async (e) => {
    e.preventDefault(); const fd = new FormData(e.target); const o = Object.fromEntries(fd.entries());
    if (!o.artist.trim() || !o.album.trim()) { $('#ferr').textContent = 'Artist and album are required.'; return; }
    const price = parseFloat(String(o.price).replace(',', '.'));
    o.price_cents = Number.isFinite(price) ? Math.round(price * 100) : null; delete o.price;
    o.currency = (o.currency || 'USD').toUpperCase(); store.set('echos:currency', o.currency);
    o.digital_album_id = r.digital_album_id || null;
    try { const saved = id ? await api.put(`/api/vinyl/${id}`, o) : await api.post('/api/vinyl', o); go(`/vinyl/${saved.id}`, { replace: true }); }
    catch { $('#ferr').textContent = 'Could not save. Check the fields and try again.'; }
  };
}
