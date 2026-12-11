// Dimensional channel illustrations + line UI icons, injected once as an SVG sprite.
const defs = `
<linearGradient id="g-cobalt" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7FD8FF"/><stop offset=".45" stop-color="#1F8BFF"/><stop offset="1" stop-color="#0047C2"/></linearGradient>
<linearGradient id="g-cyan" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E6FDFF"/><stop offset=".35" stop-color="#6BEAFF"/><stop offset="1" stop-color="#00A8E8"/></linearGradient>
<linearGradient id="g-chrome" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".35" stop-color="#C5CFDC"/><stop offset=".55" stop-color="#fff"/><stop offset=".8" stop-color="#8A99AE"/><stop offset="1" stop-color="#E5E8F0"/></linearGradient>
<linearGradient id="g-gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFF4B8"/><stop offset=".4" stop-color="#FFD23A"/><stop offset="1" stop-color="#E89A00"/></linearGradient>
<radialGradient id="g-vinyl" cx=".4" cy=".35" r=".75"><stop offset="0" stop-color="#3A4250"/><stop offset=".5" stop-color="#11151C"/><stop offset="1" stop-color="#05070A"/></radialGradient>
<linearGradient id="g-gloss" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".9"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<linearGradient id="g-uv" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#C9C2FF"/><stop offset=".5" stop-color="#7768FF"/><stop offset="1" stop-color="#4B3CE0"/></linearGradient>
<linearGradient id="g-sleeve2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#B8F9FF"/><stop offset="1" stop-color="#2BB8F0"/></linearGradient>
<linearGradient id="g-sleeve3" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#E5E8F0"/><stop offset="1" stop-color="#9AA8BC"/></linearGradient>
<filter id="f-soft" x="-20%" y="-20%" width="140%" height="150%"><feGaussianBlur stdDeviation="2.2"/></filter>`;

const channels = {
  albums: `<symbol id="ch-albums" viewBox="0 0 64 64">
    <ellipse cx="32" cy="58" rx="22" ry="3" fill="#0B4FB5" opacity=".18" filter="url(#f-soft)"/>
    <g transform="rotate(-14 32 36)"><rect x="9" y="14" width="34" height="38" rx="3" fill="url(#g-sleeve3)" stroke="#fff" stroke-width="1"/></g>
    <g transform="rotate(-5 32 36)"><rect x="14" y="12" width="34" height="38" rx="3" fill="url(#g-sleeve2)" stroke="#fff" stroke-width="1"/></g>
    <circle cx="44" cy="31" r="15" fill="url(#g-vinyl)"/><circle cx="44" cy="31" r="5" fill="url(#g-cobalt)"/><circle cx="44" cy="31" r="1.2" fill="#fff"/>
    <rect x="18" y="12" width="30" height="38" rx="3" fill="url(#g-cobalt)" stroke="#fff" stroke-width="1.2" transform="rotate(4 32 36)"/>
    <path d="M22 18 h20 l-6 12 h-14z" fill="url(#g-gloss)" opacity=".55" transform="rotate(4 32 36)"/>
    <circle cx="32" cy="33" r="7" fill="none" stroke="#B8F9FF" stroke-width="1.6" opacity=".8" transform="rotate(4 32 36)"/></symbol>`,
  artists: `<symbol id="ch-artists" viewBox="0 0 64 64">
    <ellipse cx="32" cy="59" rx="20" ry="3" fill="#0B4FB5" opacity=".18" filter="url(#f-soft)"/>
    <path d="M12 38 C 10 18, 54 18, 52 38" fill="none" stroke="url(#g-chrome)" stroke-width="5.5" stroke-linecap="round"/>
    <path d="M14 34 C 14 20, 50 20, 50 34" fill="none" stroke="#fff" stroke-width="1.2" opacity=".9"/>
    <rect x="7" y="34" width="14" height="20" rx="6" fill="url(#g-cobalt)" stroke="url(#g-chrome)" stroke-width="2"/>
    <rect x="43" y="34" width="14" height="20" rx="6" fill="url(#g-cobalt)" stroke="url(#g-chrome)" stroke-width="2"/>
    <rect x="9.5" y="36.5" width="5" height="9" rx="2.5" fill="url(#g-gloss)" opacity=".75"/>
    <rect x="45.5" y="36.5" width="5" height="9" rx="2.5" fill="url(#g-gloss)" opacity=".75"/></symbol>`,
  upload: `<symbol id="ch-upload" viewBox="0 0 64 64">
    <ellipse cx="32" cy="58" rx="20" ry="3" fill="#0B4FB5" opacity=".18" filter="url(#f-soft)"/>
    <path d="M17 48 C 7 48, 6 34, 16 32 C 15 21, 29 16, 34 24 C 38 17, 52 19, 51 31 C 60 32, 60 48, 49 48 Z" fill="url(#g-cyan)" stroke="#fff" stroke-width="1.5"/>
    <path d="M16 32 C 16 24, 28 20, 33 27 C 37 21, 48 22, 49 30" fill="none" stroke="#fff" stroke-width="2" opacity=".85"/>
    <path d="M32 54 V 33 M24 40 l8 -8 l8 8" fill="none" stroke="#0066FF" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M32 54 V 33 M24 40 l8 -8 l8 8" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></symbol>`,
  playlists: `<symbol id="ch-playlists" viewBox="0 0 64 64">
    <ellipse cx="32" cy="58" rx="18" ry="3" fill="#B07000" opacity=".2" filter="url(#f-soft)"/>
    <path d="M32 6 l7.6 15.6 17.2 2.4 -12.4 12 3 17 -15.4 -8.2 -15.4 8.2 3 -17 -12.4 -12 17.2 -2.4z" fill="url(#g-gold)" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M32 11 l5.8 12 -5.8 3 -5.8 -3z" fill="#fff" opacity=".6"/>
    <path d="M18 26 l9 -1.4 5 4.6" fill="none" stroke="#fff" stroke-width="1.4" opacity=".7"/></symbol>`,
  vinyl: `<symbol id="ch-vinyl" viewBox="0 0 64 64">
    <ellipse cx="32" cy="58" rx="22" ry="3" fill="#000" opacity=".2" filter="url(#f-soft)"/>
    <circle cx="32" cy="32" r="25" fill="url(#g-vinyl)"/>
    <g fill="none" stroke="#fff" opacity=".08"><circle cx="32" cy="32" r="21"/><circle cx="32" cy="32" r="18"/><circle cx="32" cy="32" r="15"/><circle cx="32" cy="32" r="12.5"/></g>
    <path d="M14 20 A 22 22 0 0 1 36 9" fill="none" stroke="#fff" stroke-width="2.5" opacity=".45" stroke-linecap="round"/>
    <path d="M50 44 A 22 22 0 0 1 38 54" fill="none" stroke="#8EE9FF" stroke-width="2" opacity=".35" stroke-linecap="round"/>
    <circle cx="32" cy="32" r="8.5" fill="url(#g-cobalt)"/><circle cx="32" cy="32" r="1.6" fill="#E5E8F0"/></symbol>`,
  stats: `<symbol id="ch-stats" viewBox="0 0 64 64">
    <ellipse cx="32" cy="58" rx="22" ry="3" fill="#0B4FB5" opacity=".18" filter="url(#f-soft)"/>
    <rect x="9" y="34" width="12" height="20" rx="3" fill="url(#g-cyan)" stroke="#fff" stroke-width="1.2"/>
    <rect x="26" y="22" width="12" height="32" rx="3" fill="url(#g-cobalt)" stroke="#fff" stroke-width="1.2"/>
    <rect x="43" y="10" width="12" height="44" rx="3" fill="url(#g-cyan)" stroke="#fff" stroke-width="1.2"/>
    <rect x="11" y="36" width="3.5" height="14" rx="1.5" fill="#fff" opacity=".7"/><rect x="28" y="24" width="3.5" height="26" rx="1.5" fill="#fff" opacity=".6"/><rect x="45" y="12" width="3.5" height="38" rx="1.5" fill="#fff" opacity=".7"/></symbol>`,
};

const line = {
  home: '<path d="M4 11 12 4l8 7v9a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z"/>',
  library: '<path d="M3 5.5C5.5 4 9 4 12 6c3-2 6.5-2 9-.5V19c-2.5-1.5-6-1.5-9 .5-3-2-6.5-2-9-.5z"/><path d="M12 6v13.5"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m20 20-4.8-4.8"/>',
  note: '<path d="M9 18V6l11-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  me: '<circle cx="9" cy="8" r="3.2"/><path d="M3 19c.6-3.4 3-5.2 6-5.2s5.4 1.8 6 5.2"/><circle cx="17" cy="9" r="2.6"/><path d="M16.5 13.9c2.4.1 4 1.6 4.5 4.3"/>',
  play: '<path d="M7 4.5v15l12.5-7.5z" fill="currentColor" stroke="none"/>',
  pause: '<rect x="6" y="4.5" width="4.2" height="15" rx="1.4" fill="currentColor" stroke="none"/><rect x="13.8" y="4.5" width="4.2" height="15" rx="1.4" fill="currentColor" stroke="none"/>',
  prev: '<path d="M6 5v14" stroke-width="2.6"/><path d="M19 5.5v13L8.5 12z" fill="currentColor" stroke="none"/>',
  next: '<path d="M18 5v14" stroke-width="2.6"/><path d="M5 5.5v13L15.5 12z" fill="currentColor" stroke="none"/>',
  shuffle: '<path d="M3 7h3.5c4.5 0 6.5 10 11 10H21"/><path d="M3 17h3.5c1.8 0 3-1.5 4.2-3.4M13.3 10.4C14.5 8.5 15.7 7 17.5 7H21"/><path d="m18 4 3 3-3 3M18 14l3 3-3 3"/>',
  repeat: '<path d="M4 11V9a3 3 0 0 1 3-3h13"/><path d="m17 3 3 3-3 3"/><path d="M20 13v2a3 3 0 0 1-3 3H4"/><path d="m7 21-3-3 3-3"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>',
  heartf: '<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z" fill="currentColor"/>',
  queue: '<path d="M3 6h11M3 11h11M3 16h7"/><path d="M17 18V8l4-1"/><circle cx="15.5" cy="18" r="1.8"/>',
  eq: '<path d="M6 3v18M12 3v18M18 3v18"/><rect x="3.5" y="13" width="5" height="3" rx="1" fill="currentColor"/><rect x="9.5" y="6" width="5" height="3" rx="1" fill="currentColor"/><rect x="15.5" y="11" width="5" height="3" rx="1" fill="currentColor"/>',
  viz: '<path d="M3 12v0M6.5 9v6M10 5v14M13.5 8v8M17 10.5v3M20.5 11.5v1"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/>',
  back: '<path d="m15 5-7 7 7 7"/>',
  more: '<circle cx="5.5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="18.5" cy="12" r="1.6" fill="currentColor"/>',
  gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  grip: '<path d="M8 7h.01M8 12h.01M8 17h.01M16 7h.01M16 12h.01M16 17h.01" stroke-width="3"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  star: '<path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8L3.5 9.7l5.9-.8z"/>',
  starf: '<path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8L3.5 9.7l5.9-.8z" fill="currentColor"/>',
  airplay: '<path d="M6 17H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-2"/><path d="m12 15 5 6H7z" fill="currentColor"/>',
  upload: '<path d="M12 16V4M6.5 9.5 12 4l5.5 5.5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>',
  vinyl: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/><path d="M12 12h.01"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>',
  disc: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  warn: '<path d="M12 4 2.8 20h18.4z"/><path d="M12 10v4.5M12 17.5v.01"/>',
  trash: '<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  camera: '<path d="M4 8h3l2-2.5h6L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  folder: '<path d="M3 7a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  switch: '<path d="M7 7h12l-3-3M17 17H5l3 3"/>',
};

export function injectSprite() {
  const sym = Object.entries(line).map(([k, v]) => `<symbol id="i-${k}" viewBox="0 0 24 24">${v}</symbol>`).join('');
  document.getElementById('sprite').innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" style="position:absolute"><defs>${defs}</defs>${Object.values(channels).join('')}${sym}</svg>`;
  document.getElementById('sprite').hidden = false;
}
export const icon = (name, cls = '') => `<svg class="ic ${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
export const chIcon = (name) => `<svg class="chi" viewBox="0 0 64 64" aria-hidden="true"><use href="#ch-${name}"/></svg>`;

export const LOGO = `<svg class="logo" viewBox="0 0 240 240" aria-hidden="true"><use href="#echos-mark"/></svg>`;
