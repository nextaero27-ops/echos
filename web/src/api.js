// API client. All requests are same-origin; the server holds Navidrome credentials.
export class AuthError extends Error {}
// The person this tab loaded as. Sent with every request so an older tab can't act as whoever signed in later.
let boundUser = null;
export const bindUser = (id) => { boundUser = id || null; };
const mismatch = (r) => { if (r.status === 409) r.clone().json().then((j) => { if (j.error === 'session_mismatch') location.reload(); }).catch(() => {}); };
async function req(method, url, body, opts = {}) {
  const headers = { 'x-echos': '1' };
  if (boundUser) headers['x-echos-user'] = boundUser;
  if (body !== undefined && !(body instanceof FormData)) headers['content-type'] = 'application/json';
  const r = await fetch(url, { method, headers, body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body), credentials: 'same-origin', keepalive: !!opts.keepalive });
  mismatch(r);
  if (r.status === 401) throw new AuthError('not_signed_in');
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error || `HTTP ${r.status}`); e.status = r.status; e.body = j; throw e; }
  return j;
}
export const api = {
  get: (u) => req('GET', u), post: (u, b, o) => req('POST', u, b ?? {}, o), put: (u, b) => req('PUT', u, b), del: (u) => req('DELETE', u),
};
// Subsonic via the ECHOS proxy
export async function sub(method, params = {}) {
  const u = new URL(`/rest/${method}`, location.origin);
  for (const [k, v] of Object.entries(params)) {
    if (Array.isArray(v)) v.forEach((x) => u.searchParams.append(k, x)); else if (v != null) u.searchParams.set(k, v);
  }
  const r = await fetch(u, { credentials: 'same-origin', headers: boundUser ? { 'x-echos-user': boundUser } : {} });
  mismatch(r);
  if (r.status === 401) throw new AuthError('not_signed_in');
  const j = await r.json();
  const s = j['subsonic-response'];
  if (!s || s.status !== 'ok') throw new Error(s?.error?.message || `${method} failed`);
  return s;
}
export const coverUrl = (id, size = 300) => (id ? `/rest/getCoverArt?id=${encodeURIComponent(id)}&size=${size}` : null);
export const streamUrl = (id, fmt, extra = '') => `/rest/stream?id=${encodeURIComponent(id)}&format=${fmt}${extra}`;

// Fetch every album (paged) — used by the full collection grid.
export async function allAlbums(type = 'alphabeticalByName') {
  const out = []; let offset = 0;
  while (true) {
    const r = await sub('getAlbumList2', { type, size: 500, offset });
    const a = r.albumList2?.album || []; out.push(...a);
    if (a.length < 500) break; offset += 500;
  }
  return out;
}
