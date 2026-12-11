import './styles.css';
import { api, AuthError, bindUser } from './api.js';
import { injectSprite, icon } from './icons.js';
import { esc, $, fmtTime, toast } from './util.js';
import { player } from './player.js';
import { ctx, go, art, placePills } from './ui.js';
import { openNowPlaying, initNowPlaying } from './views/nowplaying.js';
import { homeView } from './views/home.js';
import { libraryView, albumView, artistView, genreView, albumsView, searchView } from './views/library.js';
import { playlistsView, playlistView, autoMixView } from './views/playlists.js';
import { meView } from './views/me.js';
import { statsView } from './views/stats.js';
import { uploadView } from './views/upload.js';
import { vinylView, vinylRecordView, vinylEditView } from './views/vinyl.js';

injectSprite();
const app = document.getElementById('app');

const routes = [
  [/^\/$/, homeView, 'home'],
  [/^\/library$/, libraryView, 'library'],
  [/^\/albums$/, albumsView, 'library'],
  [/^\/album\/([^/]+)$/, albumView, 'library'],
  [/^\/artist\/([^/]+)$/, artistView, 'library'],
  [/^\/genre\/(.+)$/, genreView, 'library'],
  [/^\/search$/, searchView, 'search'],
  [/^\/playlists$/, playlistsView, 'playlists'],
  [/^\/playlist\/([^/]+)$/, playlistView, 'playlists'],
  [/^\/mix\/([a-z-]+)$/, autoMixView, 'playlists'],
  [/^\/me$/, meView, 'me'],
  [/^\/stats$/, statsView, 'me'],
  [/^\/upload$/, uploadView, 'home'],
  [/^\/vinyl$/, vinylView, 'home'],
  [/^\/vinyl\/new$/, vinylEditView, 'home'],
  [/^\/vinyl\/([^/]+)\/edit$/, vinylEditView, 'home'],
  [/^\/vinyl\/([^/]+)$/, vinylRecordView, 'home'],
];

const DOCK = [['home', '/', 'home', 'Home'], ['library', '/library', 'library', 'Library'], ['search', '/search', 'search', 'Search'], ['playlists', '/playlists', 'note', 'Playlists'], ['me', '/me', 'me', 'Me']];

function shell() {
  app.innerHTML = `<main id="view"></main>
  <div class="dockwrap"><div class="dockin">
    <button class="mini" id="mini" hidden aria-label="Open Now Playing">
      <span id="mini-art"></span><span class="t"><b id="mini-t"></b><small id="mini-a"></small></span>
      <span class="pp" id="mini-pp" role="button" aria-label="Play">${icon('play')}</span>
      <span class="nx" id="mini-nx" role="button" aria-label="Next track">${icon('next')}</span>
      <span class="bar"><i id="mini-bar"></i></span>
    </button>
    <nav class="dock" aria-label="Main">${DOCK.map(([k, h, i, l]) => `<a href="${h}" data-k="${k}">${icon(i)}<span>${l}</span></a>`).join('')}</nav>
  </div></div>`;
  const mini = $('#mini');
  mini.onclick = (e) => {
    if (e.target.closest('#mini-pp')) { e.stopPropagation(); player.toggle(); return; }
    if (e.target.closest('#mini-nx')) { e.stopPropagation(); player.next(); return; }
    openNowPlaying();
  };
  const upd = () => {
    const s = player.current;
    mini.hidden = !s; app.classList.toggle('hasmini', !!s);
    if (!s) return;
    $('#mini-art').innerHTML = art(s.coverArt, 100).toString();
    $('#mini-t').textContent = s.title; $('#mini-a').textContent = `${s.artist} · ${s.album}`;
  };
  const updState = () => {
    const pp = $('#mini-pp'); pp.innerHTML = icon(player.playing ? 'pause' : 'play');
    pp.setAttribute('aria-label', player.playing ? 'Pause' : 'Play');
  };
  const updTime = () => { const d = player.duration; $('#mini-bar').style.width = `${d ? (player.position / d) * 100 : 0}%`; };
  player.addEventListener('track', upd); player.addEventListener('restored', upd); player.addEventListener('state', updState); player.addEventListener('time', updTime);
  player.addEventListener('blocked', () => toast('Tap play to start audio'));
  player.addEventListener('error', () => toast('This track could not be played'));
  upd(); updState();
}

let renderSeq = 0;
async function render() {
  const path = location.pathname;
  const view = $('#view'); if (!view) return;
  let match = null;
  for (const [re, fn, tab] of routes) { const m = path.match(re); if (m) { match = { fn, tab, args: m.slice(1).map(decodeURIComponent) }; break; } }
  if (!match) { go('/', { replace: true }); return; }
  for (const a of document.querySelectorAll('.dock a')) { if (a.dataset.k === match.tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  const seq = ++renderSeq;
  view.className = 'view'; void view.offsetWidth;
  try {
    const out = await match.fn(view, ...match.args);
    if (seq !== renderSeq) return;
    if (typeof out === 'string') view.innerHTML = out;
    placePills(view);
    if (!history.state?.keepScroll) window.scrollTo(0, 0);
  } catch (e) {
    if (e instanceof AuthError) return showLogin();
    console.error(e);
    if (seq === renderSeq) view.innerHTML = `<div class="tbar"><button class="ibtn" data-back aria-label="Back">${icon('back')}</button><h1>ECHOS</h1><span></span></div><div class="note warn">Something went wrong loading this screen (${esc(e.message)}). Check that the ECHOS server can reach Navidrome.</div>`;
  }
}
ctx.render = render;
window.addEventListener('popstate', render);

function showLogin(err = '') {
  document.getElementById('np-root').innerHTML = '';
  app.className = 'app';
  app.innerHTML = `<div class="login"><div class="card">
    <img src="/mark.svg" alt="">
    <div class="wm big">ECHOS</div><div class="gk">Η Χ Ο Σ</div>
    <div class="sub">YOUR PERSONAL AUDIO SYSTEM</div><div class="tag">LISTEN · COLLECT · UPLOAD · DISCOVER</div>
    <form class="panel lit" style="margin:0">
      <label class="lab">Name<input class="field" name="u" autocomplete="username" autocapitalize="none" required></label>
      <label class="lab">Password<input class="field" name="p" type="password" autocomplete="current-password" required></label>
      <p class="err" role="alert">${esc(err)}</p>
      <button class="gl full">${icon('play')}Enter</button>
    </form></div></div>`;
  const f = app.querySelector('form');
  f.onsubmit = async (e) => {
    e.preventDefault(); const btn = f.querySelector('button'); btn.disabled = true;
    try { await api.post('/api/login', { username: f.u.value.trim(), password: f.p.value }); location.replace('/'); }
    catch (er) {
      btn.disabled = false;
      f.querySelector('.err').textContent = er.message === 'wrong_credentials' ? 'That name and password did not match.' : er.message === 'too_many_attempts' ? 'Too many attempts. Wait a few minutes.' : 'The ECHOS server could not reach Navidrome.';
    }
  };
}

async function boot() {
  try {
    ctx.me = await api.get('/api/me');
  } catch (e) { if (e instanceof AuthError) return showLogin(); app.innerHTML = '<div class="note warn" style="margin-top:40px">ECHOS server unreachable.</div>'; return; }
  bindUser(ctx.me.profile.ndUserId);
  ctx.prefs = ctx.me.prefs || {};
  api.get('/api/profiles').then((p) => { ctx.profiles = p.all; }).catch(() => {});
  document.documentElement.style.setProperty('--accent', ctx.me.profile.accent || '#0066FF');
  shell();
  initNowPlaying();
  player.init(ctx.me.profile.ndUserId, ctx.prefs);
  render();
}
boot();

// Optional interface sounds: off by default, quiet, never pause or duck music.
let uiCtx = null;
document.addEventListener('pointerdown', (e) => {
  if (!ctx.prefs?.uiSounds || !e.target.closest('.tile,.gl,.pc,.dock a,.chip,.seg button')) return;
  const c = player.graph.ctx || (uiCtx ||= new (window.AudioContext || window.webkitAudioContext)());
  const o = c.createOscillator(); const g = c.createGain(); const t = c.currentTime;
  o.type = 'sine'; o.frequency.setValueAtTime(1320, t); o.frequency.exponentialRampToValueAtTime(880, t + 0.05);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.035, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
  o.connect(g).connect(c.destination); o.start(t); o.stop(t + 0.08);
}, { passive: true });
