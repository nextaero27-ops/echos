// Audio engine: two <audio> elements (current + preloaded next) for near-gapless
// transitions, optional Web Audio graph for real analysis and a 10-band EQ.
// "direct" engine = no Web Audio at all (best for iOS background playback).
import { isIOS } from './util.js';

export const EQ_BANDS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
export const EQ_PRESETS = {
  Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  Electronic: [5, 4, 1.5, 0, -1.5, 0, 1, 2, 3.5, 4],
  Ambient: [2, 1.5, 1, 0, -1, -1, 0, 1.5, 2.5, 3],
  Classical: [0, 0, 0, 0, 0, 0, -1, -1.5, -2, -3],
  'Bass emphasis': [6, 5, 3.5, 1.5, 0, 0, 0, 0, 0, 0],
  'Treble emphasis': [0, 0, 0, 0, 0, 0.5, 1.5, 3, 4.5, 5.5],
};

export class AudioGraph {
  constructor() {
    this.ctx = null; this.sources = new Map(); this.eq = { enabled: false, gains: [...EQ_PRESETS.Flat], preamp: 0, autoHeadroom: true, preset: 'Flat' };
  }
  get active() { return !!this.ctx; }
  ensure() {
    if (this.ctx) return this.ctx;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    // latencyHint "playback" lets the browser favour stability over latency.
    this.ctx = new AC({ latencyHint: 'playback' });
    const c = this.ctx;
    this.input = c.createGain();
    this.pre = c.createGain();
    this.filters = EQ_BANDS.map((f, i) => {
      const b = c.createBiquadFilter();
      b.type = i === 0 ? 'lowshelf' : i === EQ_BANDS.length - 1 ? 'highshelf' : 'peaking';
      b.frequency.value = f; b.Q.value = 1.1; b.gain.value = 0; return b;
    });
    this.out = c.createGain();
    this.analyser = c.createAnalyser(); this.analyser.fftSize = 4096; this.analyser.smoothingTimeConstant = 0.72;
    this.splitter = c.createChannelSplitter(2);
    this.aL = c.createAnalyser(); this.aR = c.createAnalyser(); this.aL.fftSize = this.aR.fftSize = 2048;
    this.out.connect(this.analyser); this.out.connect(this.splitter); this.splitter.connect(this.aL, 0); this.splitter.connect(this.aR, 1);
    this.out.connect(c.destination);
    let n = this.pre; for (const f of this.filters) { n.connect(f); n = f; } n.connect(this.out);
    this.route();
    return c;
  }
  attach(el) {
    if (!this.ensure() || this.sources.has(el)) return;
    const s = this.ctx.createMediaElementSource(el); s.connect(this.input); this.sources.set(el, s);
  }
  route() {
    if (!this.ctx) return;
    this.input.disconnect();
    if (this.eq.enabled) { this.input.connect(this.pre); this.applyEq(); } else this.input.connect(this.out);
  }
  headroom() {
    const maxBoost = Math.max(0, ...this.eq.gains);
    return this.eq.autoHeadroom ? -maxBoost : this.eq.preamp;
  }
  applyEq() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.filters.forEach((f, i) => f.gain.setTargetAtTime(this.eq.gains[i], t, 0.02));
    this.pre.gain.setTargetAtTime(10 ** (this.headroom() / 20), t, 0.02);
  }
  setEq(patch) { Object.assign(this.eq, patch); this.route(); }
  resume() { if (this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); }
}

export function defaultEngine() { return isIOS() ? 'direct' : 'analyzer'; }

// Codec support → choose original stream or a transcoded rendition.
const probeEl = document.createElement('audio');
const can = (t) => !!probeEl.canPlayType && probeEl.canPlayType(t) !== '';
export function playbackFormat(song) {
  const s = (song.suffix || '').toLowerCase();
  const map = {
    mp3: 'audio/mpeg', flac: 'audio/flac', wav: 'audio/wav', ogg: 'audio/ogg; codecs="vorbis"', oga: 'audio/ogg; codecs="vorbis"',
    opus: 'audio/ogg; codecs="opus"', aif: 'audio/aiff', aiff: 'audio/aiff', aac: 'audio/aac',
    m4a: song.bitDepth > 0 ? 'audio/mp4; codecs="alac"' : 'audio/mp4; codecs="mp4a.40.2"',
  };
  const type = map[s] || song.contentType;
  if (type && can(type)) return { mode: 'original', format: 'raw' };
  if (can('audio/flac') && (song.bitDepth > 0 || ['wav', 'aif', 'aiff', 'flac', 'm4a'].includes(s))) return { mode: 'transcoded', format: 'flac', label: 'FLAC (lossless transcode)' };
  return { mode: 'transcoded', format: 'aac', bitrate: 256, label: 'AAC 256 kbps' };
}
