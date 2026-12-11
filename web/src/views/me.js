// ME — profile, switching, audio preferences, storage.
import { api } from '../api.js';
import { html, raw, esc, $, fmtBytes, toast, isIOS } from '../util.js';
import { icon, chIcon } from '../icons.js';
import { player } from '../player.js';
import { ctx, header, go, confirmDialog } from '../ui.js';
import { defaultEngine } from '../audio.js';

export async function meView(view) {
  const me = ctx.me.profile; const prefs = ctx.prefs;
  const [profiles, storage] = await Promise.all([api.get('/api/profiles').catch(() => ({ profiles: [], all: [] })), api.get('/api/storage').catch(() => null)]);
  const others = profiles.profiles.filter((p) => !p.active);
  const engine = prefs.engine || 'auto';
  view.innerHTML = html`${header('Me', { back: false })}
  <div class="panel lit" style="display:flex;align-items:center;gap:14px"><span class="orb" style="--accent:${me.accent}">${(me.name || '?')[0]}</span>
    <div style="flex:1;min-width:0"><b style="font:900 italic 22px var(--fd)">${me.name}</b><div class="small mut">Profile ID <code>${me.id}</code></div></div></div>
  <div class="tiles" style="grid-template-columns:repeat(3,minmax(0,1fr));margin-bottom:12px">
    <a class="tile" href="/stats">${raw(chIcon('stats'))}<b>My Stats</b></a>
    <a class="tile" href="/mix/favorites">${raw(chIcon('playlists'))}<b>Favorites</b></a>
    <a class="tile" href="/upload">${raw(chIcon('upload'))}<b>Upload</b></a></div>
  <div class="panel"><b>Switch profile</b>
    <p class="small mut" style="margin:4px 0 10px">Each person has their own history, favorites, playlists, queue, EQ and ratings. Switching never changes the other person's data.</p>
    <div class="row-btns">${others.map((p) => html`<button class="pc" data-sw="${p.ndUserId}"><span class="orb sm" style="--accent:${p.accent}">${(p.name || '?')[0]}</span>${p.name}</button>`)}
      <button class="pc" id="addp">${raw(icon('plus'))}Sign in another person</button></div></div>
  <div class="panel"><b>Audio engine</b>
    <p class="small mut" style="margin:4px 0 10px">Direct sends the file to the browser's player with no processing; on iPhone it's the most reliable for lock-screen and background listening. Analyzer runs audio through Web Audio so the spectrum, visualizers and EQ can work. Auto uses ${defaultEngine() === 'direct' ? 'Direct on this device' : 'Analyzer on this device'}.</p>
    <div class="chips" style="padding:0" id="eng">${[['auto', 'Auto'], ['direct', 'Direct'], ['analyzer', 'Analyzer']].map(([k, l]) => html`<button class="chip" data-e="${k}" aria-pressed="${k === engine}">${l}</button>`)}</div>
    ${isIOS() ? html`<p class="small mut" style="margin:10px 0 0">On iPhone, add ECHOS to the Home Screen from Safari's Share menu. iOS may pause Web Audio when the screen locks, so Analyzer mode can stop in the background.</p>` : ''}</div>
  <div class="panel" style="display:flex;align-items:center;justify-content:space-between;gap:12px"><span><b>Interface sounds</b><div class="small mut">Soft clicks on taps, mixed quietly. Off by default.</div></span>
    <button class="sw" role="switch" id="uis" aria-checked="${!!prefs.uiSounds}" aria-label="Interface sounds"><i></i></button></div>
  ${storage ? html`<div class="panel"><b>Storage</b><dl class="kv" style="margin-top:8px">
    <dt>Music library</dt><dd>${fmtBytes(storage.musicBytes)} · ${storage.musicFiles} files</dd>
    <dt>Archived originals</dt><dd>${fmtBytes(storage.originalsBytes)}</dd>
    <dt>Free space</dt><dd>${fmtBytes(storage.freeBytes)}</dd>
    <dt>Library</dt><dd>${storage.tracks ?? '—'} tracks · ${storage.albums} albums · ${storage.artists} artists</dd></dl></div>` : ''}
  <div style="padding:0 var(--pad) 20px"><button class="pc red" id="out">Sign out of ${me.name}</button></div>`.toString();
  view.onclick = async (e) => {
    const sw = e.target.closest('[data-sw]');
    // Switching person needs that person's password: go to the existing sign-in screen.
    if (sw) { player.pause(); player.saveLocal(); await api.post('/api/park'); location.replace('/'); return; }
    if (e.target.closest('#addp')) { player.pause(); player.saveLocal(); await api.post('/api/park'); location.replace('/'); return; }
    const en = e.target.closest('[data-e]');
    if (en) {
      ctx.prefs.engine = en.dataset.e; player.setEngine(en.dataset.e);
      $('#eng').querySelectorAll('[data-e]').forEach((x) => x.setAttribute('aria-pressed', x === en));
      await api.put('/api/prefs', ctx.prefs).catch(() => {}); toast(`Audio engine: ${en.textContent}`); return;
    }
    if (e.target.closest('#uis')) { const on = !ctx.prefs.uiSounds; ctx.prefs.uiSounds = on; e.target.closest('#uis').setAttribute('aria-checked', on); await api.put('/api/prefs', ctx.prefs).catch(() => {}); return; }
    if (e.target.closest('#out') && await confirmDialog('Sign out?', 'You will need the password to sign in again on this device.', 'Sign out')) {
      player.pause(); player.saveLocal(); await api.post('/api/logout'); location.replace('/');
    }
  };
}
