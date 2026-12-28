/* Audio engine: plays decoded parts in order, draws the visualizer, exports WAV. */
export class Player {
  constructor(canvas) { this.cv = canvas; this.ctx = null; this.analyser = null; this.onProgress = () => {}; this.reset(); this.loop = this.loop.bind(this); requestAnimationFrame(this.loop); }
  reset() {
    this.gen = (this.gen || 0) + 1;
    this.buffers = []; this.cursor = 0; this.busy = false; this.total = 0;
    this.onProgress(0);
    this.onNow = () => {}; this.onEnd = () => {};
    if (this.src) { try { this.src.onended = null; this.src.stop(); } catch {} this.src = null; }
  }
  async ensure() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.analyser = this.ctx.createAnalyser(); this.analyser.fftSize = 256; this.analyser.smoothingTimeConstant = 0.82;
      this.analyser.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") await this.ctx.resume();
  }
  start(total, onNow, onEnd) { this.reset(); this.total = total; this.onNow = onNow; this.onEnd = onEnd; return this.gen; }
  async add(gen, i, b64) {
    const bin = atob(b64), u = new Uint8Array(bin.length);
    for (let k = 0; k < bin.length; k++) u[k] = bin.charCodeAt(k);
    const buf = await this.ctx.decodeAudioData(u.buffer);
    if (gen !== this.gen) return;
    this.buffers[i] = buf; this.pump();
  }
  pump() {
    if (this.busy) return;
    const b = this.buffers[this.cursor]; if (!b) return;
    this.busy = true; const gen = this.gen, i = this.cursor;
    this.onNow(i);
    const s = this.ctx.createBufferSource(); s.buffer = b; s.connect(this.analyser); this.src = s;
    s.onended = () => {
      if (gen !== this.gen) return;
      this.busy = false; this.cursor++;
      if (this.cursor >= this.total) { this.onNow(-1); this.onEnd(); } else this.pump();
    };
    this.startedAt = this.ctx.currentTime;
    s.start();
  }
  get ready() { return this.buffers.filter(Boolean).length; }
  toggle() { if (!this.ctx) return null; if (this.ctx.state === "running") { this.ctx.suspend(); return "paused"; } this.ctx.resume(); return "playing"; }
  stop() { this.reset(); if (this.ctx && this.ctx.state === "suspended") this.ctx.resume(); }
  wav() {
    const bs = this.buffers.filter(Boolean); if (!bs.length) return null;
    const sr = bs[0].sampleRate, gap = Math.floor(sr * 0.18), total = bs.reduce((a, b) => a + b.length + gap, 0), pcm = new Int16Array(total);
    let o = 0;
    for (const b of bs) { const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) pcm[o++] = Math.max(-1, Math.min(1, d[i])) * 32767; o += gap; }
    const h = new ArrayBuffer(44), v = new DataView(h), w = (p, s) => [...s].forEach((c, i) => v.setUint8(p + i, c.charCodeAt(0)));
    w(0, "RIFF"); v.setUint32(4, 36 + pcm.length * 2, true); w(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, pcm.length * 2, true);
    return new Blob([h, pcm], { type: "audio/wav" });
  }
  loop() {
    if (this.total) {
      const current = this.buffers[this.cursor];
      const fraction = this.busy && current ? Math.min(1, (this.ctx.currentTime - this.startedAt) / current.duration) : 0;
      this.onProgress(Math.min(1, (this.cursor + fraction) / this.total));
    }
    const cv = this.cv, g = cv.getContext("2d"), dpr = devicePixelRatio || 1;
    const W = cv.width = cv.clientWidth * dpr, H = cv.height = cv.clientHeight * dpr;
    g.clearRect(0, 0, W, H);
    const n = 72, data = new Uint8Array(this.analyser ? this.analyser.frequencyBinCount : n);
    if (this.analyser) this.analyser.getByteFrequencyData(data);
    const bw = W / n, t = performance.now() / 1000;
    for (let i = 0; i < n; i++) {
      const m = (i < n / 2 ? n / 2 - i : i - n / 2) / (n / 2);
      const v = (data[Math.floor(m * 44)] || 0) / 255;
      const idle = 0.04 + 0.035 * Math.sin(t * 1.6 + i * 0.35);
      const h = Math.max(idle, v) * H * 0.84, x = i * bw + bw * 0.2;
      const gr = g.createLinearGradient(0, H / 2 - h / 2, 0, H / 2 + h / 2);
      gr.addColorStop(0, "rgba(155,142,225,.95)"); gr.addColorStop(.5, "rgba(98,83,181,.9)"); gr.addColorStop(1, "rgba(155,142,225,.75)");
      g.fillStyle = gr; g.beginPath(); g.roundRect(x, H / 2 - h / 2, bw * 0.6, h, bw * 0.3); g.fill();
    }
    requestAnimationFrame(this.loop);
  }
}
