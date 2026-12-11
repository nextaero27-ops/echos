// Small rendering helpers. Every interpolated value is escaped unless wrapped in raw().
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = (s) => new Raw(String(s));
export function html(strings, ...vals) {
  let out = strings[0];
  vals.forEach((v, i) => {
    if (v instanceof Raw) out += v.s;
    else if (Array.isArray(v)) out += v.map((x) => (x instanceof Raw ? x.s : esc(x))).join('');
    else if (v === false || v === null || v === undefined) out += '';
    else out += esc(v);
    out += strings[i + 1];
  });
  return raw(out);
}
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function fmtTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  sec = Math.floor(sec);
  const h = Math.floor(sec / 3600); const m = Math.floor((sec % 3600) / 60); const s = sec % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}
export function fmtDuration(sec) {
  sec = Math.round(sec || 0);
  const h = Math.floor(sec / 3600); const m = Math.round((sec % 3600) / 60);
  if (h) return `${h} hr ${m} min`;
  return `${Math.max(m, sec ? 1 : 0)} min`;
}
export function fmtHours(sec) {
  const h = (sec || 0) / 3600;
  if (h >= 100) return Math.round(h).toLocaleString();
  if (h >= 10) return h.toFixed(1);
  return h.toFixed(h ? 2 : 0);
}
export function fmtBytes(b) {
  if (b == null) return '—';
  const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; let v = b;
  while (v >= 1000 && i < u.length - 1) { v /= 1000; i++; }
  return `${v >= 100 || i === 0 ? Math.round(v) : v.toFixed(1)} ${u[i]}`;
}
export const fmtKHz = (hz) => (hz ? `${(hz / 1000).toFixed(hz % 1000 ? 1 : 0)} kHz` : null);
export const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
  const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
}));
export const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
let toastT;
export function toast(msg) {
  const t = document.getElementById('toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2600);
}
const LOSSLESS = new Set(['flac', 'alac', 'wav', 'aiff', 'aif', 'pcm']);
export function codecLabel(song) {
  const s = (song?.suffix || '').toLowerCase(); const ct = song?.contentType || '';
  if (s === 'm4a' || s === 'mp4') return song?.bitDepth ? 'ALAC' : 'AAC';
  return ({ flac: 'FLAC', mp3: 'MP3', ogg: 'Vorbis', oga: 'Vorbis', opus: 'Opus', wav: 'WAV', aif: 'AIFF', aiff: 'AIFF', aac: 'AAC' })[s] || (s || ct).toUpperCase();
}
export const isLossless = (song) => LOSSLESS.has((song?.suffix || '').toLowerCase()) || ((song?.suffix === 'm4a') && song?.bitDepth > 0);
export const channelsLabel = (n) => (n === 1 ? 'Mono' : n === 2 ? 'Stereo' : n ? `${n} ch` : null);
