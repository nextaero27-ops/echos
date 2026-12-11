// Visualizers draw only from Web Audio AnalyserNode data. When no analyser is
// running (direct engine), they render nothing and say so — never fake motion.
import { reducedMotion } from './util.js';

export const VIZ_MODES = [
  ['spectrum', 'Spectrum'], ['scope', 'Oscilloscope'], ['vu', 'VU meters'], ['rings', 'Frequency rings'], ['landscape', 'Landscape'], ['vinyl', 'Vinyl'],
];

function logBins(analyser, n, minHz = 30, maxHz = 18000) {
  const sr = analyser.context.sampleRate; const bins = analyser.frequencyBinCount;
  const out = [];
  for (let i = 0; i <= n; i++) out.push(Math.min(bins - 1, Math.round((minHz * (maxHz / minHz) ** (i / n)) / (sr / 2) * bins)));
  return out;
}

export class Visualizer {
  constructor(canvas, graph, opts = {}) {
    this.c = canvas; this.g = graph; this.mode = opts.mode || 'spectrum'; this.compact = !!opts.compact;
    this.getState = opts.getState || (() => ({})); this.art = null; this.raf = 0; this.hist = null; this.peaks = null; this.angle = 0;
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(canvas); this.resize();
  }
  resize() {
    const dpr = Math.min(2, devicePixelRatio || 1); const r = this.c.getBoundingClientRect();
    this.w = Math.max(1, r.width); this.h = Math.max(1, r.height);
    this.c.width = Math.round(this.w * dpr); this.c.height = Math.round(this.h * dpr);
    this.ctx = this.c.getContext('2d'); this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0); this.hist = null;
  }
  setArt(url) { if (!url) { this.art = null; return; } const i = new Image(); i.onload = () => { this.art = i; }; i.src = url; }
  start() { if (!this.raf) { const loop = (t) => { this.raf = requestAnimationFrame(loop); this.frame(t); }; this.raf = requestAnimationFrame(loop); } }
  stop() { cancelAnimationFrame(this.raf); this.raf = 0; }
  destroy() { this.stop(); this.ro.disconnect(); }
  frame(t) {
    // Reduced motion: refresh at ~8 fps instead of 60.
    if (reducedMotion() && t - (this.lastT || 0) < 120) return; this.lastT = t;
    const { ctx: x, w, h } = this; x.clearRect(0, 0, w, h);
    const an = this.g.active ? this.g.analyser : null;
    if (!an) return;
    this[this.mode]?.(x, w, h, an);
  }
  spectrum(x, w, h, an) {
    const n = this.compact ? Math.max(24, Math.floor(w / 7)) : Math.max(32, Math.floor(w / 9));
    const data = new Uint8Array(an.frequencyBinCount); an.getByteFrequencyData(data);
    const edges = logBins(an, n); if (!this.peaks || this.peaks.length !== n) this.peaks = new Float32Array(n);
    const bw = w / n; const gap = Math.max(1.5, bw * 0.28);
    const grad = x.createLinearGradient(0, h, 0, 0); grad.addColorStop(0, '#0066FF'); grad.addColorStop(0.55, '#00E5FF'); grad.addColorStop(1, '#B8F9FF');
    x.fillStyle = grad;
    for (let i = 0; i < n; i++) {
      let m = 0; for (let b = edges[i]; b <= Math.max(edges[i], edges[i + 1] - 1); b++) m = Math.max(m, data[b]);
      const v = (m / 255) ** 1.6; const bh = Math.max(2, v * h);
      x.globalAlpha = 0.95; x.fillRect(i * bw + gap / 2, h - bh, bw - gap, bh);
      this.peaks[i] = Math.max(this.peaks[i] - h * 0.012, bh);
      x.globalAlpha = 0.85; x.fillStyle = '#E6FDFF'; x.fillRect(i * bw + gap / 2, h - this.peaks[i] - 2, bw - gap, 1.5); x.fillStyle = grad;
    }
    x.globalAlpha = 1;
  }
  scope(x, w, h) {
    const L = this.g.aL; const R = this.g.aR;
    const dl = new Float32Array(L.fftSize); const dr = new Float32Array(R.fftSize); L.getFloatTimeDomainData(dl); R.getFloatTimeDomainData(dr);
    x.lineWidth = 2; x.shadowBlur = 10;
    [[dl, '#00E5FF', h * 0.32], [dr, '#7768FF', h * 0.68]].forEach(([d, col, mid]) => {
      x.strokeStyle = col; x.shadowColor = col; x.beginPath();
      for (let i = 0; i < d.length; i += 2) { const px = (i / d.length) * w; const py = mid + d[i] * h * 0.28; i ? x.lineTo(px, py) : x.moveTo(px, py); }
      x.stroke();
    });
    x.shadowBlur = 0; x.fillStyle = 'rgba(184,249,255,.6)'; x.font = '700 12px "Nunito Sans",sans-serif'; x.fillText('L', 10, 18); x.fillText('R', 10, h / 2 + 18);
  }
  vu(x, w, h) {
    const lvl = (an) => { const d = new Float32Array(an.fftSize); an.getFloatTimeDomainData(d); let s = 0; let p = 0; for (const v of d) { s += v * v; p = Math.max(p, Math.abs(v)); } return { rms: Math.sqrt(s / d.length), peak: p }; };
    const toDb = (v) => (v > 0 ? 20 * Math.log10(v) : -Infinity);
    const chans = [['L', lvl(this.g.aL)], ['R', lvl(this.g.aR)]];
    const pad = 24; const barH = Math.min(46, (h - pad * 3) / 2); const segs = 40;
    chans.forEach(([lab, m], ci) => {
      const y = pad + ci * (barH + pad); const db = Math.max(-60, toDb(m.rms)); const pk = Math.max(-60, toDb(m.peak));
      const lit = Math.round(((db + 60) / 60) * segs); const pkSeg = Math.round(((pk + 60) / 60) * segs);
      const sw = (w - pad * 2 - 30) / segs;
      for (let i = 0; i < segs; i++) {
        const dbAt = -60 + (i / segs) * 60;
        x.fillStyle = i < lit || i === pkSeg - 1 ? (dbAt > -3 ? '#FF5A7A' : dbAt > -12 ? '#B8F9FF' : '#00E5FF') : 'rgba(184,249,255,.09)';
        x.fillRect(pad + 30 + i * sw, y, sw - 2, barH);
      }
      x.fillStyle = '#B8F9FF'; x.font = '800 14px "Nunito Sans",sans-serif'; x.fillText(lab, pad, y + barH / 2 + 5);
      x.font = '700 11px "Nunito Sans",sans-serif'; x.fillStyle = 'rgba(229,232,240,.75)';
      x.fillText(`${Number.isFinite(db) ? db.toFixed(1) : '−∞'} dBFS RMS · peak ${Number.isFinite(pk) ? pk.toFixed(1) : '−∞'}`, pad + 30, y + barH + 15);
    });
  }
  rings(x, w, h, an) {
    const data = new Uint8Array(an.frequencyBinCount); an.getByteFrequencyData(data);
    const cx = w / 2; const cy = h / 2; const base = Math.min(w, h) * 0.18; const n = 96; const edges = logBins(an, n);
    for (let ring = 0; ring < 3; ring++) {
      x.beginPath();
      for (let i = 0; i <= n; i++) {
        const k = i % n; let m = 0; for (let b = edges[k]; b <= Math.max(edges[k], edges[k + 1] - 1); b++) m = Math.max(m, data[b]);
        const r = base + ring * base * 0.55 + (m / 255) ** 1.5 * base * (0.9 - ring * 0.2);
        const a = (i / n) * Math.PI * 2 - Math.PI / 2; const px = cx + Math.cos(a) * r; const py = cy + Math.sin(a) * r;
        i ? x.lineTo(px, py) : x.moveTo(px, py);
      }
      x.closePath(); x.lineWidth = 2.5 - ring * 0.5; x.strokeStyle = ['#00E5FF', '#0066FF', '#7768FF'][ring]; x.shadowColor = x.strokeStyle; x.shadowBlur = 14; x.stroke();
    }
    x.shadowBlur = 0;
  }
  landscape(x, w, h, an) {
    const cols = 96; const rows = 48;
    const data = new Uint8Array(an.frequencyBinCount); an.getByteFrequencyData(data); const edges = logBins(an, cols);
    if (!this.hist) this.hist = [];
    const row = new Float32Array(cols);
    for (let i = 0; i < cols; i++) { let m = 0; for (let b = edges[i]; b <= Math.max(edges[i], edges[i + 1] - 1); b++) m = Math.max(m, data[b]); row[i] = m / 255; }
    this.hist.unshift(row); if (this.hist.length > rows) this.hist.pop();
    const horizon = h * 0.28;
    for (let r = this.hist.length - 1; r >= 0; r--) {
      const d = r / rows; const y0 = h - (h - horizon) * (1 - (1 - d) ** 0.9); const spread = 1 - d * 0.65; const amp = (h * 0.22) * (1 - d * 0.7);
      x.beginPath();
      for (let i = 0; i < cols; i++) { const px = w / 2 + (i / (cols - 1) - 0.5) * w * spread; const py = y0 - this.hist[r][i] ** 1.4 * amp; i ? x.lineTo(px, py) : x.moveTo(px, py); }
      x.strokeStyle = `rgba(${Math.round(0 + 119 * d)},${Math.round(229 - 125 * d)},255,${(1 - d) * 0.9})`; x.lineWidth = 1.4; x.stroke();
    }
  }
  vinyl(x, w, h, an) {
    const st = this.getState();
    const data = new Uint8Array(an.frequencyBinCount); an.getByteFrequencyData(data);
    let bass = 0; for (let i = 1; i < 12; i++) bass = Math.max(bass, data[i]);
    if (st.playing && !reducedMotion()) this.angle += (33.333 / 60) * 2 * Math.PI / 60;
    const cx = w / 2; const cy = h / 2; const r = Math.min(w, h) * 0.38;
    x.save(); x.translate(cx, cy); x.rotate(this.angle);
    const g = x.createRadialGradient(0, 0, r * 0.3, 0, 0, r); g.addColorStop(0, '#1b2230'); g.addColorStop(1, '#05070A');
    x.fillStyle = g; x.beginPath(); x.arc(0, 0, r, 0, Math.PI * 2); x.fill();
    x.strokeStyle = 'rgba(255,255,255,.05)'; for (let k = r * 0.42; k < r; k += 4) { x.beginPath(); x.arc(0, 0, k, 0, Math.PI * 2); x.stroke(); }
    if (this.art) { x.save(); x.beginPath(); x.arc(0, 0, r * 0.36, 0, Math.PI * 2); x.clip(); x.drawImage(this.art, -r * 0.36, -r * 0.36, r * 0.72, r * 0.72); x.restore(); }
    x.fillStyle = '#E5E8F0'; x.beginPath(); x.arc(0, 0, 4, 0, Math.PI * 2); x.fill();
    x.restore();
    // static light reflection + real bass-driven glow ring
    x.strokeStyle = `rgba(0,229,255,${0.15 + (bass / 255) * 0.6})`; x.lineWidth = 3; x.shadowColor = '#00E5FF'; x.shadowBlur = 20 * (bass / 255);
    x.beginPath(); x.arc(cx, cy, r + 8, 0, Math.PI * 2); x.stroke(); x.shadowBlur = 0;
    const sh = x.createLinearGradient(cx - r, cy - r, cx + r, cy + r); sh.addColorStop(0.3, 'rgba(255,255,255,0)'); sh.addColorStop(0.48, 'rgba(255,255,255,.08)'); sh.addColorStop(0.6, 'rgba(255,255,255,0)');
    x.fillStyle = sh; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill();
  }
}
