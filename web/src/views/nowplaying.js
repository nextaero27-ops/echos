// NOW PLAYING — deep optical-blue instrument. Every indicator reads real player state.
import { html, raw, esc, $, $$, fmtTime, fmtKHz, codecLabel, isLossless, channelsLabel, debounce, toast } from '../util.js';
import { icon } from '../icons.js';
import { api, coverUrl } from '../api.js';
import { player } from '../player.js';
import { EQ_BANDS, EQ_PRESETS } from '../audio.js';
import { Visualizer, VIZ_MODES } from '../visualizer.js';
import { ctx, art, qualityBadges, toggleStar, trackMenu, openSheet, closeSheet, trackRow, dragReorder, go } from '../ui.js';

let root; let spec = null; let isOpen = false; let seeking = false;
const ORBIT = `<svg class="orbit" viewBox="0 0 200 200" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="og" x1="0" x2="1"><stop offset="0" stop-color="#00E5FF" stop-opacity="0"/><stop offset=".3" stop-color="#00E5FF" stop-opacity=".9"/><stop offset=".65" stop-color="#B8F9FF" stop-opacity=".6"/><stop offset="1" stop-color="#0066FF" stop-opacity="0"/></linearGradient></defs><ellipse cx="100" cy="104" rx="96" ry="92" fill="none" stroke="url(#og)" stroke-width="1.4"/><path d="M10 150 C 40 196, 160 200, 192 120" fill="none" stroke="#00E5FF" stroke-width="2.4" stroke-linecap="round" opacity=".55"/></svg>`;

export function initNowPlaying() {
  root = document.getElementById('np-root');
  root.innerHTML = `<section class="np" id="np" role="dialog" aria-modal="true" aria-label="Now Playing" hidden>
    <div class="wrap">
      <div class="top"><button class="ibtn ghost" id="np-close" aria-label="Close Now Playing">${icon('down')}</button>
        <div class="r"><button class="ibtn ghost" id="np-air" aria-label="AirPlay" hidden>${icon('airplay')}</button><button class="ibtn ghost" id="np-more" aria-label="Track options">${icon('more')}</button></div></div>
      <div class="stage">${ORBIT}<span id="np-art"></span></div>
      <div class="meta"><div><h2 id="np-t"></h2><p id="np-a"></p><p id="np-al"></p></div><button class="heart" id="np-fav" aria-label="Favorite"></button></div>
      <div class="slider"><div class="trk2"></div><div class="buf" id="np-buf"></div><div class="fill" id="np-fill"></div>
        <input type="range" id="np-seek" min="0" max="1000" step="1" value="0" aria-label="Seek"><span class="knob" id="np-knob"></span></div>
      <div class="times"><span id="np-cur">0:00</span><span id="np-dur">0:00</span></div>
      <div class="transport">
        <button class="tbtn sm" id="np-shuf" aria-label="Shuffle">${icon('shuffle')}</button>
        <button class="tbtn" id="np-prev" aria-label="Previous track">${icon('prev')}</button>
        <button class="bigpp" id="np-pp" aria-label="Play">${icon('play')}</button>
        <button class="tbtn" id="np-next" aria-label="Next track">${icon('next')}</button>
        <button class="tbtn sm" id="np-rep" aria-label="Repeat">${icon('repeat')}</button>
      </div>
      <div class="spec"><canvas id="np-spec" aria-label="Real-time frequency spectrum"></canvas><div class="why" id="np-why" hidden></div></div>
      <div class="npq" id="np-q"></div>
      <div class="npbar">
        <button id="b-queue">${icon('queue')}Queue</button><button id="b-eq">${icon('eq')}EQ</button>
        <button id="b-viz">${icon('viz')}Visualizer</button><button id="b-det">${icon('info')}Details</button></div>
      <div class="grab"></div>
    </div></section>`;
  const np = $('#np');
  $('#np-close').onclick = closeNowPlaying;
  $('#np-pp').onclick = () => player.toggle();
  $('#np-prev').onclick = () => player.prev(); $('#np-next').onclick = () => player.next();
  $('#np-shuf').onclick = () => { player.toggleShuffle(); updState(); };
  $('#np-rep').onclick = () => { player.cycleRepeat(); };
  $('#np-fav').onclick = (e) => player.current && toggleStar(player.current, e.currentTarget);
  $('#np-more').onclick = () => player.current && trackMenu(player.current);
  $('#np-air').onclick = () => player.airplay();
  $('#b-queue').onclick = queueSheet; $('#b-eq').onclick = eqSheet; $('#b-viz').onclick = vizFullscreen; $('#b-det').onclick = detailsSheet;
  const seek = $('#np-seek');
  seek.addEventListener('input', () => { seeking = true; const t = (seek.value / 1000) * player.duration; $('#np-cur').textContent = fmtTime(t); paintBar(seek.value / 10); });
  seek.addEventListener('change', () => { player.seek((seek.value / 1000) * player.duration); seeking = false; });
  seek.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); player.seek(player.position + (e.key === 'ArrowRight' ? 5 : -5)); } });
  // swipe down to close
  let y0 = null; np.addEventListener('touchstart', (e) => { if (e.target.closest('.slider,.spec')) return; y0 = e.touches[0].clientY; }, { passive: true });
  np.addEventListener('touchend', (e) => { if (y0 != null && e.changedTouches[0].clientY - y0 > 110 && np.querySelector('.wrap').scrollTop <= 0) closeNowPlaying(); y0 = null; });
  document.addEventListener('keydown', (e) => { if (isOpen && e.key === 'Escape' && !document.querySelector('.sheet.on,.vizfs')) closeNowPlaying(); });
  player.addEventListener('track', updTrack); player.addEventListener('restored', updTrack);
  player.addEventListener('state', updState); player.addEventListener('time', updTime); player.addEventListener('star', updFav);
  player.addEventListener('buffering', (e) => $('#np-pp').classList.toggle('load', e.detail));
  player.addEventListener('engine', setupSpec);
  ctx.closeNP = closeNowPlaying;
  window.addEventListener('popstate', () => { if (isOpen && history.state?.np !== true) closeNowPlaying(true); });
}

function setupSpec() {
  spec?.destroy(); spec = null;
  const why = $('#np-why'); const c = $('#np-spec'); if (!c) return;
  if (player.engine !== 'analyzer' || !player.graph.active) {
    why.hidden = false;
    why.innerHTML = `<span>Spectrum is off in Direct mode, which keeps playback going in the background on iPhone.<br><button id="np-en">Turn on Analyzer mode</button></span>`;
    $('#np-en').onclick = async () => { player.setEngine('analyzer'); await savePref({ engine: 'analyzer' }); toast('Analyzer mode on'); };
    return;
  }
  why.hidden = true; spec = new Visualizer(c, player.graph, { mode: 'spectrum', compact: true });
  if (isOpen) spec.start();
}
async function savePref(patch) { Object.assign(ctx.prefs, patch); try { await api.put('/api/prefs', ctx.prefs); } catch {} }

export function openNowPlaying() {
  if (!player.current) return;
  const np = $('#np'); np.hidden = false; isOpen = true;
  history.pushState({ ...(history.state || {}), np: true }, '');
  requestAnimationFrame(() => np.classList.add('open'));
  updTrack(); updState(); updTime(); if (!spec) setupSpec(); spec?.start();
  $('#np-air').hidden = !player.canAirPlay;
  setTimeout(() => $('#np-pp').focus(), 280);
}
export function closeNowPlaying(fromPop = false) {
  if (!isOpen) return; isOpen = false; closeSheet();
  const np = $('#np'); np.classList.remove('open'); spec?.stop();
  setTimeout(() => { if (!isOpen) np.hidden = true; }, 270);
  if (!fromPop && history.state?.np) history.back();
}

function updTrack() {
  const s = player.current; if (!s || !root) return;
  $('#np-art').innerHTML = art(s.coverArt, 800).toString();
  $('#np-t').textContent = s.title;
  $('#np-a').innerHTML = `<a href="/artist/${esc(s.artistId)}" data-npl>${esc(s.artist)}</a>`;
  $('#np-al').innerHTML = `<a href="/album/${esc(s.albumId)}" data-npl>${esc(s.album)}</a>${s.year ? ` · ${s.year}` : ''}`;
  for (const a of $$('[data-npl]')) a.addEventListener('click', () => closeNowPlaying(), { once: true });
  updFav();
  $('#np-q').innerHTML = qualityBadges(s, player.playback).join('');
  updTime();
}
function updFav() {
  const s = player.current; const b = $('#np-fav'); if (!s || !b) return;
  b.classList.toggle('on', !!s.starred); b.innerHTML = icon(s.starred ? 'heartf' : 'heart'); b.setAttribute('aria-pressed', !!s.starred);
  b.setAttribute('aria-label', s.starred ? 'Remove from Favorites' : 'Add to Favorites');
}
function updState() {
  if (!root) return;
  const pp = $('#np-pp'); pp.innerHTML = icon(player.playing ? 'pause' : 'play'); pp.setAttribute('aria-label', player.playing ? 'Pause' : 'Play');
  const sh = $('#np-shuf'); sh.classList.toggle('on', player.shuffle); sh.setAttribute('aria-pressed', player.shuffle);
  const rp = $('#np-rep'); rp.classList.toggle('on', player.repeat !== 'off');
  rp.innerHTML = icon('repeat') + (player.repeat === 'one' ? '<span class="one">1</span>' : '');
  rp.setAttribute('aria-label', `Repeat: ${player.repeat}`);
}
function paintBar(pct) { $('#np-fill').style.width = `${pct}%`; $('#np-knob').style.left = `${pct}%`; }
function updTime() {
  if (!isOpen || seeking) return;
  const d = player.duration; const p = player.position; const pct = d ? Math.min(100, (p / d) * 100) : 0;
  paintBar(pct); $('#np-seek').value = Math.round(pct * 10);
  $('#np-seek').setAttribute('aria-valuetext', `${fmtTime(p)} of ${fmtTime(d)}`);
  $('#np-cur').textContent = fmtTime(p); $('#np-dur').textContent = fmtTime(d);
  const el = player.el; let buf = 0;
  if (el?.buffered?.length && d) buf = ((player.offset + el.buffered.end(el.buffered.length - 1)) / d) * 100;
  $('#np-buf').style.width = `${Math.min(100, buf)}%`;
}

// ---------- Queue ----------
function queueSheet() {
  const draw = (body) => {
    const cur = player.current; const up = player.upcoming();
    body.innerHTML = html`${cur ? html`<div class="qlab">Now playing</div><div class="qnow"><div class="lrow" style="padding:0">${art(cur.coverArt, 100)}<span><b>${cur.title}</b><small>${cur.artist}</small></span><span class="small" style="color:#9EC9E6">${fmtTime(cur.duration)}</span></div></div>` : ''}
      <div class="qlab"><span>Up next (${up.length})${player.shuffle ? ' · shuffled' : ''}</span>${up.length ? raw('<button class="pc sm" id="qclear">Clear</button>') : ''}</div>
      ${up.length ? html`<div id="ql">${up.map((s, i) => html`<div class="trk" style="grid-template-columns:48px minmax(0,1fr) 44px 44px" data-i="${i}" role="button" tabindex="0">${art(s.coverArt, 100)}<span><b>${s.title}</b><small>${s.artist}</small></span><button class="mbtn" data-rm="${i}" aria-label="Remove ${s.title}">${raw(icon('close'))}</button><span class="handle" data-handle aria-label="Drag to reorder">${raw(icon('grip'))}</span></div>`)}</div>`
        : html`<p style="text-align:center;color:#9EC9E6;padding:16px">The queue ends after this track${player.repeat === 'all' ? ' and then repeats' : ''}.</p>`}`.toString();
    $('#qclear', body)?.addEventListener('click', () => { player.clearUpcoming(); draw(body); });
    const ql = $('#ql', body); if (!ql) return;
    ql.onclick = (e) => {
      const rm = e.target.closest('[data-rm]'); if (rm) { e.stopPropagation(); player.removeUpcoming(+rm.dataset.rm); draw(body); return; }
      const row = e.target.closest('.trk'); if (row && !e.target.closest('[data-handle]')) { player.jumpUpcoming(+row.dataset.i); draw(body); }
    };
    dragReorder(ql, (from, to) => { player.moveUpcoming(from, to); draw(body); });
  };
  openSheet('Queue', '', { dark: true, onOpen: (b) => draw(b) });
}

// ---------- EQ ----------
function eqSheet() {
  const g = player.graph; const eq = g.eq; const usable = player.engine === 'analyzer';
  const save = debounce(() => savePref({ eq: { ...eq } }), 600);
  const body = html`<div class="eq ${eq.enabled ? '' : 'off'}" id="eqp">
    ${!usable ? html`<div class="note warn" style="margin:0 0 12px">The equalizer needs Analyzer mode. In Direct mode the browser plays the file with no processing. <button class="pc sm" id="eq-en" style="margin-top:6px">Turn on Analyzer mode</button></div>` : ''}
    <div class="eqtop"><div><b style="font:900 italic 18px var(--fd)">10-band EQ</b><div class="small" style="color:#9EC9E6">${eq.enabled ? 'Processing on' : 'Bypassed: no processing'}</div></div>
      <span style="display:flex;align-items:center;gap:10px"><span class="small" style="color:#9EC9E6">Clip</span><span class="led" id="clip"></span>
      <button class="sw" role="switch" id="eq-sw" aria-checked="${eq.enabled}" aria-label="Equalizer on" ${usable ? '' : 'disabled'}><i></i></button></span></div>
    <div class="chips" style="padding:0 0 12px" id="eq-pre">${[...Object.keys(EQ_PRESETS), 'Custom'].map((p) => html`<button class="chip" data-p="${p}" aria-pressed="${eq.preset === p}">${p}</button>`)}</div>
    <div class="bands"><div class="scale"><span>+12</span><span>+6</span><span>0</span><span>−6</span><span>−12</span></div>
      ${EQ_BANDS.map((f, i) => html`<div class="band"><output id="o${i}">${fmtDb(eq.gains[i])}</output><div class="vs"><span class="zero"></span><input type="range" min="-12" max="12" step="0.5" value="${eq.gains[i]}" data-b="${i}" aria-label="${f < 1000 ? f : `${f / 1000}k`} Hz gain" ${usable ? '' : 'disabled'}></div><label>${f < 1000 ? f : `${f / 1000}k`}</label></div>`)}</div>
    <div class="eqrow"><label style="display:flex;align-items:center;gap:8px"><button class="sw" role="switch" id="hr-sw" aria-checked="${eq.autoHeadroom}" aria-label="Automatic headroom"><i></i></button>Auto headroom</label>
      <span>Preamp <b id="pre-v">${fmtDb(g.headroom())}</b></span></div>
    <div class="eqrow" id="pre-row" ${eq.autoHeadroom ? 'hidden' : ''}><input type="range" id="pre" min="-12" max="6" step="0.5" value="${eq.preamp}" aria-label="Preamp"></div>
    <p class="small" style="color:#9EC9E6;margin:12px 0 0">Auto headroom lowers the preamp by your largest boost so boosted bands don't clip. Turn the EQ off and audio goes straight to the output, unprocessed.</p>
  </div>`.toString();
  openSheet('Equalizer', body, {
    dark: true,
    onOpen: (b, close) => {
      const sync = () => {
        $('#pre-v', b).textContent = fmtDb(g.headroom());
        $$('[data-p]', b).forEach((x) => x.setAttribute('aria-pressed', x.dataset.p === eq.preset));
        $$('input[data-b]', b).forEach((x) => { x.value = eq.gains[+x.dataset.b]; $(`#o${x.dataset.b}`, b).textContent = fmtDb(eq.gains[+x.dataset.b]); });
        b.querySelector('#eqp').classList.toggle('off', !eq.enabled);
        b.querySelector('.eqtop .small').textContent = eq.enabled ? 'Processing on' : 'Bypassed: no processing';
      };
      $('#eq-en', b)?.addEventListener('click', async () => { player.setEngine('analyzer'); await savePref({ engine: 'analyzer' }); close(); setTimeout(eqSheet, 260); });
      $('#eq-sw', b).onclick = (e) => { const on = !eq.enabled; g.setEq({ enabled: on }); e.currentTarget.setAttribute('aria-checked', on); sync(); save(); };
      $('#hr-sw', b).onclick = (e) => { const on = !eq.autoHeadroom; g.setEq({ autoHeadroom: on }); e.currentTarget.setAttribute('aria-checked', on); $('#pre-row', b).hidden = on; sync(); save(); };
      $('#pre', b).oninput = (e) => { g.setEq({ preamp: +e.target.value }); sync(); save(); };
      $('#eq-pre', b).onclick = (e) => {
        const p = e.target.closest('[data-p]')?.dataset.p; if (!p) return;
        if (p !== 'Custom') g.setEq({ preset: p, gains: [...EQ_PRESETS[p]], enabled: true }); else g.setEq({ preset: 'Custom', gains: [...(ctx.prefs.eqCustom || eq.gains)], enabled: true });
        $('#eq-sw', b).setAttribute('aria-checked', true); sync(); save();
      };
      b.addEventListener('input', (e) => {
        const i = e.target.dataset.b; if (i == null) return;
        const gains = [...eq.gains]; gains[+i] = +e.target.value;
        g.setEq({ gains, preset: 'Custom', enabled: true }); ctx.prefs.eqCustom = gains;
        $('#eq-sw', b).setAttribute('aria-checked', true); sync(); save();
      });
      // Real clip detection from the post-EQ signal.
      let raf; const buf = new Float32Array(2048);
      const tick = () => { raf = requestAnimationFrame(tick); if (!g.active) return; g.analyser.getFloatTimeDomainData(buf); let pk = 0; for (const v of buf) pk = Math.max(pk, Math.abs(v)); $('#clip', b)?.classList.toggle('on', pk >= 0.999); };
      if (g.active) tick();
      b.closest('.sheet').addEventListener('transitionend', () => { if (!b.isConnected) cancelAnimationFrame(raf); });
      const obs = new MutationObserver(() => { if (!b.isConnected) { cancelAnimationFrame(raf); obs.disconnect(); } }); obs.observe(document.getElementById('sheet-root'), { childList: true });
    },
  });
}
const fmtDb = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}`;

// ---------- Visualizer ----------
function vizFullscreen() {
  const d = document.createElement('div'); d.className = 'vizfs'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Visualizer');
  const mode = ctx.prefs.vizMode || 'spectrum';
  d.innerHTML = `<div class="vtop"><b id="vz-t"></b><button class="ibtn ghost" aria-label="Close visualizer">${icon('close')}</button></div><canvas></canvas>
    <div class="chips" role="group" aria-label="Visualizer mode">${VIZ_MODES.map(([k, l]) => `<button class="chip" data-m="${k}" aria-pressed="${k === mode}">${l}</button>`).join('')}</div>`;
  document.body.appendChild(d);
  const s = player.current; d.querySelector('#vz-t').textContent = s ? `${s.title} — ${s.artist}` : '';
  const close = () => { v?.destroy(); d.remove(); document.removeEventListener('keydown', k); };
  const k = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', k);
  d.querySelector('.vtop button').onclick = close;
  let v = null;
  if (player.engine !== 'analyzer' || !player.graph.active) {
    d.querySelector('canvas').replaceWith(Object.assign(document.createElement('div'), { style: 'flex:1;display:grid;place-items:center;padding:24px;text-align:center;color:#9EC9E6', innerHTML: 'Visualizers read the live signal, which needs Analyzer mode.<br><button class="pc sm" style="margin-top:12px">Turn on Analyzer mode</button>' }));
    d.querySelector('.pc').onclick = async () => { player.setEngine('analyzer'); await savePref({ engine: 'analyzer' }); close(); vizFullscreen(); };
    return;
  }
  v = new Visualizer(d.querySelector('canvas'), player.graph, { mode, getState: () => ({ playing: player.playing }) });
  v.setArt(s?.coverArt ? coverUrl(s.coverArt, 400) : null); v.start();
  d.querySelector('.chips').onclick = (e) => {
    const m = e.target.closest('[data-m]')?.dataset.m; if (!m) return;
    v.mode = m; v.hist = null; $$('[data-m]', d).forEach((x) => x.setAttribute('aria-pressed', x.dataset.m === m)); savePref({ vizMode: m });
  };
}

// ---------- Details ----------
function detailsSheet() {
  const s = player.current; if (!s) return;
  const pb = player.playback; const g = player.graph;
  const rows = [
    ['Title', s.title], ['Artist', s.artist], ['Album artist', s.displayAlbumArtist], ['Album', s.album], ['Year', s.year], ['Genre', s.genre],
    ['Track', [s.discNumber && `Disc ${s.discNumber}`, s.track && `Track ${s.track}`].filter(Boolean).join(', ')],
    ['Codec', codecLabel(s)], ['Lossless', isLossless(s) ? 'Yes' : 'No'], ['Sample rate', fmtKHz(s.samplingRate)], ['Bit depth', s.bitDepth ? `${s.bitDepth}-bit` : (isLossless(s) ? 'Not reported' : 'n/a (lossy)')],
    ['Bitrate', s.bitRate ? `${s.bitRate} kbps` : null], ['Channels', channelsLabel(s.channelCount)], ['File size', s.size ? `${(s.size / 1e6).toFixed(1)} MB` : null],
    ['Stream', pb?.mode === 'transcoded' ? `Transcoded for this browser: ${pb.label}` : 'Original file, byte-range streamed'],
    ['Output path', player.engine === 'analyzer' ? `Web Audio at ${g.ctx ? `${(g.ctx.sampleRate / 1000).toFixed(1)} kHz` : '—'} (the browser may resample)${g.eq.enabled ? ', EQ on' : ', EQ bypassed'}` : 'Direct to the browser media player, no Web Audio processing'],
  ].filter(([, v]) => v);
  openSheet('Details', `<div style="padding:4px 20px 8px"><dl class="kv">${rows.map(([k, v]) => `<dt style="color:#9EC9E6">${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
    <p class="small" style="color:#9EC9E6;margin-top:14px">Format details come from the file's own headers, read on the server. ECHOS doesn't claim bit-perfect output: the browser and your device's audio system control the final sample rate.</p></div>`, { dark: true });
}
