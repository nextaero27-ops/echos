// Player: queue, shuffle/repeat, persistence, Media Session, listen tracking.
import { sub, api, coverUrl, streamUrl } from './api.js';
import { AudioGraph, playbackFormat, defaultEngine } from './audio.js';
import { store, uuid, localDay, debounce } from './util.js';

const slim = (s) => ({
  id: s.id, title: s.title, artist: s.artist, artistId: s.artistId, album: s.album, albumId: s.albumId, coverArt: s.coverArt,
  duration: s.duration, track: s.track, discNumber: s.discNumber, year: s.year, genre: s.genre, suffix: s.suffix, contentType: s.contentType,
  bitRate: s.bitRate, bitDepth: s.bitDepth, samplingRate: s.samplingRate, channelCount: s.channelCount, starred: s.starred, size: s.size,
  displayAlbumArtist: s.displayAlbumArtist,
});

class Player extends EventTarget {
  constructor() {
    super();
    this.graph = new AudioGraph();
    this.queue = []; this.order = []; this.pos = -1; // pos indexes into order
    this.shuffle = false; this.repeat = 'off';
    this.offset = 0; // seconds offset for transcoded streams started with timeOffset
    this.userKey = null; this.engine = 'direct';
    this.listen = null; this.lastTick = 0;
    this.els = []; this.cur = 0; // index into els
    this.pendingSeek = null; this.playback = null;
    this.saveRemote = debounce(() => this._saveRemote(), 8000);
  }

  // ---------- setup ----------
  init(userKey, prefs) {
    this.userKey = userKey;
    this.engine = prefs?.engine && prefs.engine !== 'auto' ? prefs.engine : defaultEngine();
    if (prefs?.eq) Object.assign(this.graph.eq, prefs.eq);
    this.buildElements();
    this.restore();
    this.setupMediaSession();
    window.addEventListener('pagehide', () => { this.flushListen(true); this.saveLocal(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) { this.flushListen(true); this.saveLocal(); this._saveRemote(); } });
  }

  buildElements() {
    const prev = this.els[this.cur];
    const state = prev ? { src: prev.getAttribute('src'), t: prev.currentTime, playing: !prev.paused } : null;
    for (const e of this.els) { e.pause(); e.removeAttribute('src'); e.load(); e.remove(); }
    this.els = [0, 1].map(() => {
      const a = new Audio(); a.preload = 'auto'; a.setAttribute('playsinline', ''); a.setAttribute('x-webkit-airplay', 'allow');
      document.body.appendChild(a); a.hidden = true;
      this.bind(a); return a;
    });
    this.cur = 0;
    if (this.engine === 'analyzer') { this.graph.ensure(); this.els.forEach((e) => this.graph.attach(e)); }
    if (state?.src) {
      const a = this.el; a.src = state.src; this.pendingSeek = state.t;
      if (state.playing) this.play();
    }
    this.emit('engine');
  }

  setEngine(engine) {
    const e = engine === 'auto' ? defaultEngine() : engine;
    if (e === this.engine) return;
    // A media element routed into Web Audio cannot be un-routed; rebuild both elements.
    if (this.engine === 'analyzer' && e === 'direct') { this.graph.ctx?.close(); this.graph = Object.assign(new AudioGraph(), { eq: this.graph.eq }); }
    this.engine = e; this.buildElements();
  }

  get el() { return this.els[this.cur]; }
  get standby() { return this.els[1 - this.cur]; }
  get current() { return this.pos >= 0 ? this.queue[this.order[this.pos]] : null; }
  get position() { return this.offset + (this.el?.currentTime || 0); }
  get duration() { return this.current?.duration || this.el?.duration || 0; }
  get playing() { return !!this.el && !this.el.paused; }
  emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }

  bind(a) {
    a.addEventListener('timeupdate', () => { if (a !== this.el) return; this.tickListen(); this.emit('time'); this.maybePreload(); this.updatePositionState(); });
    a.addEventListener('play', () => { if (a === this.el) { this.lastTick = performance.now(); this.emit('state'); this.mediaState(); } });
    a.addEventListener('pause', () => { if (a === this.el) { this.flushListen(); this.emit('state'); this.mediaState(); this.saveLocal(); this._saveRemote(); } });
    a.addEventListener('ended', () => { if (a === this.el) this.onEnded(); });
    a.addEventListener('loadedmetadata', () => {
      if (a !== this.el) return;
      if (this.pendingSeek != null) { try { a.currentTime = this.pendingSeek; } catch {} this.pendingSeek = null; }
      this.emit('time');
    });
    a.addEventListener('waiting', () => { if (a === this.el) this.emit('buffering', true); });
    a.addEventListener('playing', () => { if (a === this.el) this.emit('buffering', false); });
    a.addEventListener('error', () => { if (a === this.el && a.getAttribute('src')) this.emit('error', a.error); });
    a.addEventListener('seeking', () => { this.lastTick = performance.now(); });
  }

  // ---------- queue ----------
  setQueue(songs, startIndex = 0, { shuffle = false, autoplay = true } = {}) {
    this.flushListen();
    this.queue = songs.map(slim);
    this.shuffle = shuffle;
    this.order = this.queue.map((_, i) => i);
    if (shuffle) { this.shuffleOrder(startIndex); this.pos = 0; } else this.pos = Math.min(Math.max(0, startIndex), this.queue.length - 1);
    this.load(autoplay);
  }
  shuffleOrder(keepFirst) {
    const rest = this.order.filter((i) => i !== keepFirst);
    for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
    this.order = keepFirst == null || keepFirst < 0 ? rest : [keepFirst, ...rest];
  }
  toggleShuffle() {
    const curIdx = this.order[this.pos];
    this.shuffle = !this.shuffle;
    if (this.shuffle) { this.order = this.queue.map((_, i) => i); this.shuffleOrder(curIdx); this.pos = 0; }
    else { this.order = this.queue.map((_, i) => i); this.pos = Math.max(0, curIdx); }
    this.resetStandby(); this.emit('queue'); this.saveLocal(); this.saveRemote();
  }
  cycleRepeat() { this.repeat = { off: 'all', all: 'one', one: 'off' }[this.repeat]; this.emit('state'); this.saveLocal(); }
  upcoming() { return this.order.slice(this.pos + 1).map((i) => this.queue[i]); }
  history() { return this.order.slice(0, Math.max(0, this.pos)).map((i) => this.queue[i]); }
  playNext(songs) { this.insert(songs, this.pos + 1); }
  addToQueue(songs) { this.insert(songs, this.order.length); }
  insert(songs, at) {
    if (!songs.length) return;
    const wasEmpty = !this.queue.length;
    const base = this.queue.length; this.queue.push(...songs.map(slim));
    const idx = songs.map((_, i) => base + i);
    this.order.splice(Math.max(0, at), 0, ...idx);
    if (wasEmpty) { this.pos = 0; this.load(false); } else { this.resetStandby(); this.emit('queue'); this.saveLocal(); this.saveRemote(); }
  }
  // Move within upcoming list: from/to are offsets in upcoming()
  moveUpcoming(from, to) {
    const a = this.pos + 1 + from; const b = this.pos + 1 + to;
    const [x] = this.order.splice(a, 1); this.order.splice(b, 0, x);
    this.resetStandby(); this.emit('queue'); this.saveLocal(); this.saveRemote();
  }
  removeUpcoming(i) { this.order.splice(this.pos + 1 + i, 1); this.resetStandby(); this.emit('queue'); this.saveLocal(); this.saveRemote(); }
  jumpUpcoming(i) { this.flushListen(); this.pos = this.pos + 1 + i; this.load(true); }
  clearUpcoming() { this.order.splice(this.pos + 1); this.resetStandby(); this.emit('queue'); this.saveLocal(); this.saveRemote(); }

  // ---------- transport ----------
  srcFor(song, startAt = 0) {
    const pb = playbackFormat(song);
    let extra = '';
    if (pb.mode === 'transcoded') { if (pb.bitrate) extra += `&maxBitRate=${pb.bitrate}`; if (startAt > 0) extra += `&timeOffset=${Math.floor(startAt)}`; }
    return { url: streamUrl(song.id, pb.format, extra), pb };
  }
  load(autoplay, startAt = 0) {
    const song = this.current; if (!song) { this.emit('track'); return; }
    this.flushListen();
    const { url, pb } = this.srcFor(song, startAt);
    this.playback = pb;
    this.offset = pb.mode === 'transcoded' ? Math.floor(startAt) : 0;
    const a = this.el;
    a.src = url; this.pendingSeek = pb.mode === 'original' && startAt > 0 ? startAt : null;
    this.resetStandby();
    this.listen = null;
    this.emit('track'); this.emit('queue'); this.mediaMeta(); this.saveLocal(); this.saveRemote();
    if (autoplay) this.play();
    sub('scrobble', { id: song.id, submission: false }).catch(() => {}); // "now playing"
  }
  async play() {
    if (!this.current) return;
    this.graph.resume();
    try { await this.el.play(); } catch (e) { if (e.name !== 'AbortError') this.emit('blocked', e); }
  }
  pause() { this.el?.pause(); }
  toggle() { this.playing ? this.pause() : this.play(); }
  next() {
    if (!this.queue.length) return;
    if (this.pos < this.order.length - 1) this.pos++;
    else if (this.repeat === 'all') this.pos = 0;
    else return;
    this.load(true);
  }
  prev() {
    if (this.position > 3 || this.pos <= 0) { this.seek(0); return; }
    this.pos--; this.load(true);
  }
  seek(t) {
    const song = this.current; if (!song) return;
    t = Math.max(0, Math.min(t, (song.duration || this.el.duration || 0) - 0.25));
    if (this.playback?.mode === 'transcoded') {
      const rel = t - this.offset; const s = this.el.seekable;
      const inRange = s.length && rel >= 0 && rel <= s.end(s.length - 1);
      if (inRange) this.el.currentTime = rel;
      else { const was = this.playing; this.flushListen(); const keep = this.listen; this.load(was, t); this.listen = keep; }
    } else if (this.el.readyState >= 1) this.el.currentTime = t; else this.pendingSeek = t;
    this.lastTick = performance.now(); this.emit('time'); this.updatePositionState();
  }

  maybePreload() {
    const nextIdx = this.repeat === 'one' ? null : this.pos < this.order.length - 1 ? this.order[this.pos + 1] : this.repeat === 'all' ? this.order[0] : null;
    if (nextIdx == null) return;
    const remain = this.duration - this.position;
    if (remain > 25 || this._preloadedFor === nextIdx) return;
    const { url } = this.srcFor(this.queue[nextIdx]);
    this.standby.src = url; this.standby.load(); this._preloadedFor = nextIdx;
  }
  resetStandby() { this._preloadedFor = null; if (this.standby?.getAttribute('src')) { this.standby.removeAttribute('src'); this.standby.load(); } }
  onEnded() {
    this.flushListen(true);
    if (this.repeat === 'one') { this.listen = null; this.el.currentTime = 0; this.play(); return; }
    const atEnd = this.pos >= this.order.length - 1;
    if (atEnd && this.repeat !== 'all') { this.listen = null; this.emit('state'); return; }
    const nextPos = atEnd ? 0 : this.pos + 1; const nextIdx = this.order[nextPos];
    if (this._preloadedFor === nextIdx && this.standby.getAttribute('src')) {
      // Near-gapless: the next track is already buffered in the standby element.
      this.cur = 1 - this.cur; this.pos = nextPos; this._preloadedFor = null; this.offset = 0; this.listen = null;
      this.playback = playbackFormat(this.current);
      this.play(); this.els[1 - this.cur].removeAttribute('src');
      this.emit('track'); this.emit('queue'); this.mediaMeta(); this.saveLocal(); this.saveRemote();
      sub('scrobble', { id: this.current.id, submission: false }).catch(() => {});
    } else { this.pos = nextPos; this.load(true); }
  }

  // ---------- listening record (actual time heard) ----------
  tickListen() {
    const nowT = performance.now();
    if (!this.playing || this.el.seeking) { this.lastTick = nowT; return; }
    const dt = Math.min(1.5, (nowT - (this.lastTick || nowT)) / 1000) * (this.el.playbackRate || 1);
    this.lastTick = nowT;
    if (dt <= 0) return;
    const song = this.current; if (!song) return;
    if (!this.listen || this.listen.trackId !== song.id) this.listen = { id: uuid(), trackId: song.id, pending: 0, day: localDay() };
    this.listen.pending += dt;
    if (this.listen.pending >= 15) this.flushListen();
  }
  flushListen(keepalive = false) {
    const l = this.listen; if (!l || l.pending < 0.5) return;
    const song = this.queue.find((s) => s.id === l.trackId) || this.current;
    const delta = l.pending; l.pending = 0;
    api.post('/api/listen', {
      id: l.id, trackId: l.trackId, delta, pos: this.position, localDay: l.day,
      meta: song && { title: song.title, artist: song.artist, artistId: song.artistId, album: song.album, albumId: song.albumId, genre: song.genre, year: song.year, duration: song.duration },
    }, { keepalive }).catch(() => { l.pending += delta; });
  }

  // ---------- persistence ----------
  saveLocal() {
    if (!this.userKey) return;
    store.set(`echos:queue:${this.userKey}`, { queue: this.queue, order: this.order, pos: this.pos, t: this.position, shuffle: this.shuffle, repeat: this.repeat, savedAt: Date.now() });
  }
  _saveRemote() {
    if (!this.current) return;
    const ids = this.order.map((i) => this.queue[i].id);
    sub('savePlayQueue', { id: ids.slice(0, 1000), current: this.current.id, position: Math.floor(this.position * 1000) }).catch(() => {});
  }
  async restore() {
    const loc = store.get(`echos:queue:${this.userKey}`, null);
    let used = false;
    if (loc?.queue?.length) {
      this.queue = loc.queue; this.order = loc.order; this.pos = loc.pos; this.shuffle = loc.shuffle; this.repeat = loc.repeat || 'off';
      this.load(false, loc.t || 0); used = true;
    }
    try {
      const r = await sub('getPlayQueue');
      const q = r.playQueue;
      if (q?.entry?.length && (!used || new Date(q.changed).getTime() > (loc?.savedAt || 0) + 5000)) {
        const idx = Math.max(0, q.entry.findIndex((e) => e.id === q.current));
        this.queue = q.entry.map(slim); this.order = this.queue.map((_, i) => i); this.pos = idx; this.shuffle = false;
        this.load(false, (q.position || 0) / 1000);
      }
    } catch {}
    this.emit('restored');
  }

  // ---------- Media Session ----------
  setupMediaSession() {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    const h = (a, f) => { try { ms.setActionHandler(a, f); } catch {} };
    h('play', () => this.play()); h('pause', () => this.pause());
    h('previoustrack', () => this.prev()); h('nexttrack', () => this.next());
    h('seekto', (d) => this.seek(d.seekTime)); h('seekbackward', (d) => this.seek(this.position - (d.seekOffset || 10)));
    h('seekforward', (d) => this.seek(this.position + (d.seekOffset || 10)));
  }
  mediaMeta() {
    if (!('mediaSession' in navigator) || !this.current) return;
    const s = this.current;
    const art = s.coverArt ? [96, 256, 512].map((n) => ({ src: new URL(coverUrl(s.coverArt, n), location.origin).href, sizes: `${n}x${n}`, type: 'image/jpeg' })) : [];
    navigator.mediaSession.metadata = new MediaMetadata({ title: s.title, artist: s.artist, album: s.album, artwork: art });
  }
  mediaState() { if ('mediaSession' in navigator) navigator.mediaSession.playbackState = this.playing ? 'playing' : 'paused'; }
  updatePositionState() {
    if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return;
    const now = performance.now(); if (now - (this._ps || 0) < 1000) return; this._ps = now;
    const d = this.duration; if (!d) return;
    try { navigator.mediaSession.setPositionState({ duration: d, position: Math.min(this.position, d), playbackRate: this.el.playbackRate || 1 }); } catch {}
  }

  // AirPlay (Safari only)
  get canAirPlay() { return !!window.WebKitPlaybackTargetAvailabilityEvent && !!this.el?.webkitShowPlaybackTargetPicker; }
  airplay() { try { this.el.webkitShowPlaybackTargetPicker(); } catch {} }
}

export const player = new Player();
