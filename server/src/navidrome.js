// Thin Subsonic/OpenSubsonic client for Navidrome. Credentials never reach the browser:
// the ECHOS server keeps each user's Subsonic salt+token (no plaintext password).
const API_VERSION = '1.16.1';
const CLIENT = 'echos';

class Navidrome {
  constructor(baseUrl, admin) { this.base = baseUrl.replace(/\/$/, ''); this.admin = admin; }

  authParams(a) { return { u: a.username, s: a.sub_s, t: a.sub_t, v: API_VERSION, c: CLIENT, f: 'json' }; }

  url(method, params, auth) {
    const u = new URL(`${this.base}/rest/${method}`);
    const all = { ...params, ...this.authParams(auth) };
    for (const [k, v] of Object.entries(all)) {
      if (Array.isArray(v)) v.forEach((x) => u.searchParams.append(k, String(x)));
      else if (v !== undefined && v !== null) u.searchParams.set(k, String(v));
    }
    return u;
  }

  async call(method, params, auth) {
    const r = await fetch(this.url(method, params, auth), { signal: AbortSignal.timeout(20000) });
    const j = await r.json();
    const s = j['subsonic-response'];
    if (!s || s.status !== 'ok') {
      const e = new Error(s?.error?.message || `Navidrome ${method} failed`);
      e.code = s?.error?.code; throw e;
    }
    return s;
  }

  async login(username, password) {
    const r = await fetch(`${this.base}/auth/login`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username, password }), signal: AbortSignal.timeout(15000),
    });
    if (r.status === 401) return null;
    if (!r.ok) throw new Error(`Navidrome login returned ${r.status}`);
    return r.json(); // {id,name,isAdmin,subsonicSalt,subsonicToken,token}
  }

  adminAuth() {
    if (!this._adminAuth) throw new Error('ECHOS_ND_ADMIN_USER/ECHOS_ND_ADMIN_PASSWORD are not configured');
    return this._adminAuth;
  }

  async initAdmin() {
    if (!this.admin?.user || !this.admin?.password) return false;
    const r = await this.login(this.admin.user, this.admin.password);
    if (!r || !r.isAdmin) throw new Error('Configured Navidrome admin account is not an admin or the password is wrong');
    this._adminAuth = { username: this.admin.user, sub_s: r.subsonicSalt, sub_t: r.subsonicToken };
    return true;
  }
}
module.exports = { Navidrome, API_VERSION };
