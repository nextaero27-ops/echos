// UPLOAD — SELECT FILES → EXTRACT METADATA → REVIEW → UPLOAD → ADD TO LIBRARY
import { parseBlob } from 'music-metadata';
import { api } from '../api.js';
import { html, raw, esc, $, $$, fmtBytes, fmtTime, fmtKHz, toast } from '../util.js';
import { icon, chIcon } from '../icons.js';
import { header, go } from '../ui.js';
import { playbackFormat } from '../audio.js';

const EXT = ['flac', 'wav', 'aif', 'aiff', 'm4a', 'mp4', 'alac', 'mp3', 'aac', 'ogg', 'oga', 'opus'];
const STEPS = ['SELECT', 'EXTRACT', 'REVIEW', 'UPLOAD', 'ADD TO LIBRARY'];
let state = null;

const stepsBar = (n) => `<div class="steps" aria-label="Upload steps">${STEPS.map((s, i) => `<span class="${i === n ? 'on' : i < n ? 'done' : ''}" ${i === n ? 'aria-current="step"' : ''}>${i < n ? '✓ ' : ''}${s}</span>`).join('')}</div>`;

export async function uploadView(view) {
  state = { files: [], albums: [], storage: null, busy: false };
  view.innerHTML = `${header('Upload Music').toString()}<div id="up"></div>`;
  selectStep();
  api.get('/api/storage').then((s) => { state.storage = s; }).catch(() => {});
}

function selectStep() {
  const up = $('#up');
  up.innerHTML = `${stepsBar(0)}<div class="drop" id="drop">${chIcon('upload')}<h3>Add tracks or albums</h3>
    <p>FLAC, ALAC, WAV, AIFF, MP3, AAC/M4A, Ogg Vorbis and Opus. Original files are kept exactly as uploaded.</p>
    <div class="row-btns" style="justify-content:center"><label class="gl">${icon('plus')}Choose files<input type="file" id="fi" multiple accept=".${EXT.join(',.')},audio/*" class="sr"></label>
    <label class="pc">${icon('folder')}Choose a folder<input type="file" id="fd" webkitdirectory multiple class="sr"></label></div></div>
    <p class="mut small" style="margin:12px var(--pad)">Tip: one folder per album keeps discs and track order together. Cover images in the folder (cover.jpg, folder.jpg) are used as album art.</p>`;
  const take = (list) => { const files = [...list]; if (files.length) extractStep(files); };
  $('#fi').onchange = (e) => take(e.target.files); $('#fd').onchange = (e) => take(e.target.files);
  const d = $('#drop');
  d.addEventListener('dragover', (e) => { e.preventDefault(); d.classList.add('over'); });
  d.addEventListener('dragleave', () => d.classList.remove('over'));
  d.addEventListener('drop', (e) => { e.preventDefault(); d.classList.remove('over'); take(e.dataTransfer.files); });
}

async function sha256(file) {
  if (!crypto.subtle || file.size > 1.5e9) return null;
  const buf = await file.arrayBuffer(); const h = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function extractStep(all) {
  const up = $('#up');
  const images = all.filter((f) => /\.(jpe?g|png)$/i.test(f.name));
  const audio = all.filter((f) => EXT.includes((f.name.split('.').pop() || '').toLowerCase()));
  const skipped = all.length - audio.length - images.length;
  if (!audio.length) { toast('No supported audio files found'); return; }
  up.innerHTML = `${stepsBar(1)}<div class="panel lit"><b>Reading metadata</b><div class="mut small" id="xs">0 of ${audio.length}</div><div class="pbar"><i id="xb" style="width:0%"></i></div></div>`;
  const files = [];
  for (let i = 0; i < audio.length; i++) {
    const f = audio[i]; const rec = { key: String(i), file: f, name: f.name, size: f.size, dir: (f.webkitRelativePath || '').split('/').slice(0, -1).join('/'), include: true };
    try {
      const mm = await parseBlob(f, { duration: true, skipCovers: false });
      const c = mm.common; const fm = mm.format;
      rec.meta = {
        title: c.title || f.name.replace(/\.[^.]+$/, ''), artist: c.artist || '', albumArtist: c.albumartist || '', album: c.album || '',
        track: c.track?.no || '', disc: c.disk?.no || '', year: c.year || (c.date ? String(c.date).slice(0, 4) : ''), genre: (c.genre || [])[0] || '', edition: '',
      };
      rec.tech = { codec: fm.codec || fm.container, container: fm.container, lossless: !!fm.lossless, sampleRate: fm.sampleRate, bitDepth: fm.bitsPerSample, channels: fm.numberOfChannels, bitrate: fm.bitrate ? Math.round(fm.bitrate / 1000) : null, duration: fm.duration };
      const pic = c.picture?.[0];
      if (pic) rec.cover = URL.createObjectURL(new Blob([pic.data], { type: pic.format }));
    } catch (e) {
      rec.meta = { title: f.name.replace(/\.[^.]+$/, ''), artist: '', albumArtist: '', album: '', track: '', disc: '', year: '', genre: '', edition: '' };
      rec.tech = {}; rec.warn = 'Could not read tags; please fill in the details.';
    }
    rec.sha = await sha256(f).catch(() => null);
    files.push(rec);
    $('#xs').textContent = `${i + 1} of ${audio.length}`; $('#xb').style.width = `${((i + 1) / audio.length) * 100}%`;
  }
  // Group into albums by album artist + album + year (+ folder for untagged files).
  const groups = new Map();
  for (const r of files) {
    const k = r.meta.album ? `${(r.meta.albumArtist || r.meta.artist).toLowerCase()}|${r.meta.album.toLowerCase()}|${r.meta.year}` : `dir|${r.dir}`;
    if (!groups.has(k)) groups.set(k, { key: k, files: [], cover: null, coverFile: null });
    const g = groups.get(k); g.files.push(r); if (!g.cover && r.cover) g.cover = r.cover;
  }
  for (const g of groups.values()) {
    g.files.sort((a, b) => (+a.meta.disc || 1) - (+b.meta.disc || 1) || (+a.meta.track || 0) - (+b.meta.track || 0) || a.name.localeCompare(b.name));
    const f0 = g.files[0].meta;
    g.meta = { album: f0.album, albumArtist: f0.albumArtist || f0.artist, year: f0.year, genre: f0.genre, edition: '' };
    const dirImg = images.find((im) => g.files[0].dir && im.webkitRelativePath?.startsWith(`${g.files[0].dir}/`) && /^(cover|folder|front)\./i.test(im.name));
    if (dirImg) { g.coverFile = dirImg; if (!g.cover) g.cover = URL.createObjectURL(dirImg); }
  }
  state.files = files; state.albums = [...groups.values()];
  // Duplicate check against the existing library.
  try {
    const r = await api.post('/api/uploads/check', { files: files.map((f) => ({ key: f.key, sha256: f.sha, size: f.size, title: f.meta.title, artist: f.meta.artist, albumArtist: f.meta.albumArtist, album: f.meta.album, duration: f.tech.duration })) });
    for (const x of r.files) { const f = files[+x.key]; f.dup = x; if (x.status === 'exact') f.include = false; }
  } catch {}
  state.skippedNonAudio = skipped;
  reviewStep();
}

function reviewStep() {
  const up = $('#up');
  const inc = state.files.filter((f) => f.include);
  const bytes = inc.reduce((t, f) => t + f.size, 0);
  const free = state.storage?.freeBytes;
  up.innerHTML = html`${raw(stepsBar(2))}
    <div class="panel lit"><b>${state.files.length} file${state.files.length === 1 ? '' : 's'} in ${state.albums.length} album${state.albums.length === 1 ? '' : 's'}</b>
      <div class="small mut" id="rsum">${inc.length} to upload · ${fmtBytes(bytes)} needed${free != null ? ` · ${fmtBytes(free)} free on the server` : ''}</div>
      ${free != null && bytes > free ? html`<div class="err">Not enough free space on the server.</div>` : ''}
      ${state.skippedNonAudio ? html`<div class="small mut">${state.skippedNonAudio} non-audio file(s) ignored.</div>` : ''}</div>
    <p class="mut small" style="margin:0 var(--pad) 12px">Check the details below. Changing anything here writes the corrected tags to the library copy; the untouched original is archived on the server. Different editions or remasters stay separate albums: give them an Edition name.</p>
    ${state.albums.map((g, gi) => html`<div class="ualb" data-g="${gi}">
      <div class="h"><label class="art" title="Change cover" style="cursor:pointer">${g.cover ? raw(`<img src="${esc(g.cover)}" alt="">`) : raw(`<span style="display:grid;place-items:center;height:100%;color:#7FB6D9">${icon('camera')}</span>`)}<input type="file" accept="image/jpeg,image/png" class="sr" data-cover="${gi}"></label>
        <div class="form" style="padding:0;gap:6px">
          <input class="field" data-ga="album" value="${g.meta.album}" placeholder="Album" aria-label="Album">
          <input class="field" data-ga="albumArtist" value="${g.meta.albumArtist}" placeholder="Album artist" aria-label="Album artist">
          <div class="g3"><input class="field" data-ga="year" value="${g.meta.year}" placeholder="Year" inputmode="numeric" aria-label="Release year"><input class="field" data-ga="genre" value="${g.meta.genre}" placeholder="Genre" aria-label="Genre"><input class="field" data-ga="edition" value="${g.meta.edition}" placeholder="Edition" aria-label="Edition or version, e.g. 2011 Remaster"></div>
        </div></div>
      ${g.files.map((f) => html`<div class="utr ${f.include ? '' : 'skip'}" data-k="${f.key}">
        <div class="g2" style="gap:4px"><input class="field" data-fa="disc" value="${f.meta.disc}" placeholder="D" aria-label="Disc" inputmode="numeric" style="padding:6px"><input class="field" data-fa="track" value="${f.meta.track}" placeholder="#" aria-label="Track number" inputmode="numeric" style="padding:6px"></div>
        <input class="field" data-fa="title" value="${f.meta.title}" aria-label="Title">
        <input class="field" data-fa="artist" value="${f.meta.artist}" placeholder="Artist" aria-label="Track artist">
        <div class="tech">${techBadges(f)}
          ${f.dup?.status === 'exact' ? html`<span class="badge warn">${raw(icon('warn'))} Exact copy already in library</span>` : ''}
          ${f.dup?.status === 'similar' ? html`<span class="badge warn">${raw(icon('warn'))} Same title exists: ${f.dup.similar.map((s) => `${s.album}${s.year ? ` (${s.year})` : ''} ${s.suffix?.toUpperCase() || ''}`).join('; ')}. It will be kept as a separate recording.</span>` : ''}
          ${f.warn ? html`<span class="badge warn">${f.warn}</span>` : ''}
          <label class="st" style="margin-left:auto;display:flex;align-items:center;gap:6px"><input type="checkbox" data-inc ${f.include ? 'checked' : ''}> Upload</label></div>
      </div>`)}
    </div>`)}
    <div style="padding:0 var(--pad) 20px;display:flex;gap:10px"><button class="pc" id="rback">Start over</button><button class="gl" id="go" style="flex:1" ${free != null && bytes > free ? 'disabled' : ''}>${raw(icon('upload'))}Upload ${inc.length}</button></div>`.toString();
  up.oninput = (e) => {
    const t = e.target;
    if (t.dataset.ga) { const g = state.albums[+t.closest('[data-g]').dataset.g]; g.meta[t.dataset.ga] = t.value; }
    if (t.dataset.fa) { const f = state.files[+t.closest('[data-k]').dataset.k]; f.meta[t.dataset.fa] = t.value; }
  };
  up.onchange = (e) => {
    const t = e.target;
    if (t.matches('[data-inc]')) { const f = state.files[+t.closest('[data-k]').dataset.k]; f.include = t.checked; t.closest('.utr').classList.toggle('skip', !t.checked); refreshSum(); }
    if (t.dataset.cover != null && t.files[0]) { const g = state.albums[+t.dataset.cover]; g.coverFile = t.files[0]; g.cover = URL.createObjectURL(t.files[0]); t.closest('.art').querySelector('img,span')?.replaceWith(Object.assign(new Image(), { src: g.cover, alt: '' })); }
  };
  $('#rback').onclick = () => { state = { ...state, files: [], albums: [] }; selectStep(); };
  $('#go').onclick = uploadStep;
}
function refreshSum() {
  const inc = state.files.filter((f) => f.include); const bytes = inc.reduce((t, f) => t + f.size, 0);
  $('#rsum').textContent = `${inc.length} to upload · ${fmtBytes(bytes)} needed${state.storage?.freeBytes != null ? ` · ${fmtBytes(state.storage.freeBytes)} free on the server` : ''}`;
  $('#go').innerHTML = `${icon('upload')}Upload ${inc.length}`; $('#go').disabled = !inc.length;
}
function techBadges(f) {
  const t = f.tech || {}; const b = [];
  const codec = (t.codec || '').replace(/MPEG 1 Layer 3/i, 'MP3').replace(/MPEG-4\/AAC/i, 'AAC');
  if (codec) b.push(html`<span class="badge">${codec}</span>`);
  if (t.sampleRate) b.push(html`<span class="badge">${fmtKHz(t.sampleRate)}</span>`);
  if (t.bitDepth && t.lossless) b.push(html`<span class="badge">${t.bitDepth}-bit</span>`);
  else if (t.bitrate) b.push(html`<span class="badge">${t.bitrate} kbps</span>`);
  if (t.duration) b.push(html`<span class="badge">${fmtTime(t.duration)}</span>`);
  b.push(html`<span class="badge">${fmtBytes(f.size)}</span>`);
  const ext = (f.name.split('.').pop() || '').toLowerCase();
  const pb = playbackFormat({ suffix: ext === 'aif' ? 'aiff' : ext, bitDepth: t.lossless ? t.bitDepth : 0 });
  b.push(html`<span class="badge ${pb.mode === 'original' ? 'ok' : 'warn'}">${pb.mode === 'original' ? 'Plays as original here' : `Plays here via ${pb.label}`}</span>`);
  return b;
}

function xhrUpload(url, form, onProgress) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest(); x.open('POST', url); x.setRequestHeader('x-echos', '1');
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded, e.total); };
    x.onload = () => { let j = {}; try { j = JSON.parse(x.responseText); } catch {} x.status < 300 ? resolve(j) : reject(Object.assign(new Error(j.error || `HTTP ${x.status}`), { status: x.status, body: j })); };
    x.onerror = () => reject(new Error('network_error')); x.send(form);
  });
}

const ERR = {
  exact_duplicate: 'Already in the library (identical file)', unsupported_audio: 'Not a supported audio format', file_too_large: 'File is larger than the server allows',
  checksum_mismatch: 'File changed or was corrupted in transit', processing_failed: 'Server could not process this file', network_error: 'Connection dropped',
};

async function uploadStep() {
  const up = $('#up'); const jobs = []; const folders = new Map();
  for (const g of state.albums) for (const f of g.files) if (f.include) jobs.push({ f, g });
  const totalBytes = jobs.reduce((t, j) => t + j.f.size, 0); let doneBytes = 0; const t0 = performance.now();
  up.innerHTML = html`${raw(stepsBar(3))}<div class="panel lit"><b id="ut">Uploading 0 of ${jobs.length}</b><div class="small mut" id="us">${fmtBytes(totalBytes)}</div><div class="pbar"><i id="ub" style="width:0%"></i></div></div>
    <div class="ualb">${jobs.map(({ f }, i) => html`<div class="utr" style="grid-template-columns:minmax(0,1fr) auto" id="j${i}"><span><b style="font-size:14px">${f.meta.title}</b><div class="pbar"><i style="width:0%"></i></div></span><span class="st">Waiting</span></div>`)}</div>`.toString();
  const results = [];
  for (let i = 0; i < jobs.length; i++) {
    const { f, g } = jobs[i]; const row = $(`#j${i}`); const st = row.querySelector('.st'); const bar = row.querySelector('i');
    st.textContent = 'Uploading';
    const meta = { ...f.meta, album: g.meta.album, albumArtist: g.meta.albumArtist, year: g.meta.year, genre: g.meta.genre || f.meta.genre, edition: g.meta.edition };
    const form = new FormData(); form.append('meta', JSON.stringify(meta)); if (f.sha) form.append('sha256', f.sha);
    if (f.dup?.status === 'exact') form.append('allowDuplicate', '1');
    form.append('file', f.file, f.name);
    try {
      const r = await xhrUpload('/api/uploads', form, (l, t) => {
        bar.style.width = `${(l / t) * 100}%`; if (l === t) st.textContent = 'Verifying';
        const all = doneBytes + l * (f.size / t); $('#ub').style.width = `${(all / totalBytes) * 100}%`;
        const secs = (performance.now() - t0) / 1000; $('#us').textContent = `${fmtBytes(all)} of ${fmtBytes(totalBytes)} · ${fmtBytes(all / Math.max(secs, 0.1))}/s`;
      });
      st.innerHTML = `${icon('check')} ${esc(r.verified.codec.toUpperCase())}${r.verified.bitDepth ? ` ${r.verified.bitDepth}-bit` : ''}${r.verified.sampleRate ? ` ${fmtKHz(r.verified.sampleRate)}` : ''}`;
      st.style.color = '#047C6E'; results.push({ ok: true, f, r }); folders.set(r.folder, g);
    } catch (e) {
      st.textContent = ERR[e.message] || 'Failed'; st.style.color = '#C2264B'; bar.style.background = '#F3B6C3'; results.push({ ok: false, f, e });
    }
    doneBytes += f.size; $('#ut').textContent = `Uploading ${i + 1} of ${jobs.length}`;
  }
  // Album covers chosen during review (or found in the folder).
  for (const [folder, g] of folders) {
    if (!g.coverFile) continue;
    const form = new FormData(); form.append('file', g.coverFile, g.coverFile.name);
    await xhrUpload(`/api/uploads/cover?folder=${encodeURIComponent(folder)}`, form, () => {}).catch(() => {});
  }
  await addStep(results);
}

async function addStep(results) {
  const up = $('#up'); const ok = results.filter((r) => r.ok); const bad = results.filter((r) => !r.ok);
  up.innerHTML = html`${raw(stepsBar(4))}<div class="panel lit"><b id="sc">Adding to library…</b><div class="small mut" id="sd">Navidrome is scanning the new files.</div><div class="pbar"><i id="sb" style="width:15%"></i></div></div>`.toString();
  let scanned = false;
  if (ok.length) {
    try {
      await api.post('/api/uploads/scan');
      for (let i = 0; i < 60; i++) {
        await new Promise((r) => setTimeout(r, 1500));
        const s = await api.get('/api/uploads/scan'); $('#sb').style.width = `${Math.min(95, 15 + i * 5)}%`;
        if (!s.scanning) { scanned = true; break; }
      }
    } catch { /* scan unavailable: falls through to message */ }
  }
  const archived = ok.filter((r) => r.r.retagged).length;
  up.innerHTML = html`${raw(stepsBar(5))}<div class="empty">${raw(chIcon(bad.length && !ok.length ? 'upload' : 'albums'))}
    <h3>${ok.length ? `${ok.length} track${ok.length === 1 ? '' : 's'} added` : 'Nothing was added'}</h3>
    <p>${scanned ? 'They are in your library now.' : ok.length ? 'Files are stored. The library scan did not report back yet; they will appear after the next scan.' : ''}
    ${archived ? ` ${archived} file(s) had corrected tags: originals are archived untouched.` : ''}</p>
    ${bad.length ? html`<div class="note warn" style="text-align:left;margin:0 0 12px">${bad.map((b) => html`<div>${b.f.name}: ${ERR[b.e.message] || b.e.message}</div>`)}</div>` : ''}
    <div class="row-btns" style="justify-content:center"><a class="gl" href="/library?tab=all">${raw(icon('library'))}Open Library</a><button class="pc" id="more">Upload more</button></div></div>`.toString();
  $('#more').onclick = () => uploadView(document.getElementById('view'));
}
