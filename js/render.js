// Everything you see: the dot map of India, the paper chart, and the little diagrams.
const C = {
  well: 0xff9db3a6 >>> 0, ill: 0xff2a36c4 >>> 0, over: 0xff5f70e0 >>> 0, past: 0xffe4dccf >>> 0,
  dead: 0xff1b1b20 >>> 0, jab: 0xffa86e2f >>> 0, dim: 0xff6d8075 >>> 0
};  // little-endian ABGR, so 0xffAABBGG RR reads backwards from CSS

const hash = i => { let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

export async function loadWorldData(base = "") {
  const [data, dots] = await Promise.all([
    fetch(base + "data/india.json").then(r => r.json()),
    fetch(base + "data/dots.bin").then(r => r.arrayBuffer())
  ]);
  return { data, dots: new Uint16Array(dots) };
}

/** The map: one dot for every five thousand people, in the place those people live. */
export class MapView {
  constructor(canvas, over, { data, dots }) {
    this.cv = canvas; this.over = over; this.data = data; this.src = dots;
    const d = data.districts, P = d.pop.length;
    this.P = P; this.offset = new Int32Array(P + 1);
    for (let p = 0; p < P; p++) this.offset[p + 1] = this.offset[p] + d.dots[p];
    this.n = this.offset[P];
    this.px = new Int32Array(this.n); this.py = new Int32Array(this.n);
    this.share = { ever: new Float64Array(P), now: new Float64Array(P), dead: new Float64Array(P), vac: new Float64Array(P) };
    this.focus = -1; this.dim = null;
    this.resize();
  }
  resize() {
    const r = this.cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    const w = Math.max(240, Math.round(r.width * dpr)), h = Math.max(240, Math.round(r.height * dpr));
    this.w = w; this.h = h;
    for (const c of [this.cv, this.over]) { c.width = w; c.height = h; }
    const [ex, ey] = this.data.extent;
    const pad = 10 * dpr;
    this.k = Math.min((w - 2 * pad) / ex, (h - 2 * pad) / ey);
    this.ox = (w - ex * this.k) / 2; this.oy = (h - ey * this.k) / 2;
    for (let i = 0; i < this.n; i++) {
      this.px[i] = Math.round(this.ox + this.src[i * 2] * this.k);
      this.py[i] = Math.round(this.oy + this.src[i * 2 + 1] * this.k);
    }
    this.ctx = this.cv.getContext("2d", { alpha: false });
    this.img = this.ctx.createImageData(w, h);
    this.buf = new Uint32Array(this.img.data.buffer);
    this.size = this.k * this.data.extent[0] > 900 ? 2 : 1;  // fatter dots on big screens
    this.grid = null;
    this.drawBorders();
    this.paint();
  }
  drawBorders() {
    const g = this.over.getContext("2d"), dpr = this.w / this.over.getBoundingClientRect().width;
    g.clearRect(0, 0, this.w, this.h);
    g.lineJoin = g.lineCap = "round";
    for (const pass of [0, 1]) {
      g.strokeStyle = pass ? "#f3ecdb55" : "#13201955";
      g.lineWidth = pass ? 0.8 * dpr : 1.9 * dpr;
      for (let a = 0; a < this.data.arcs.length; a++) {
        const outer = this.data.sides[a].length === 1;
        if (pass === 0 && !outer) continue;
        if (pass === 1 && outer) continue;
        const arc = this.data.arcs[a];
        g.beginPath();
        let x = 0, y = 0;
        for (let i = 0; i < arc.length; i += 2) {
          x += arc[i]; y += arc[i + 1];
          const sx = this.ox + x * this.k, sy = this.oy + y * this.k;
          i ? g.lineTo(sx, sy) : g.moveTo(sx, sy);
        }
        g.stroke();
      }
    }
    // the coastline and the frontier, heavier
    g.strokeStyle = "#f3ecdb"; g.lineWidth = 1.1 * dpr;
    for (let a = 0; a < this.data.arcs.length; a++) {
      if (this.data.sides[a].length !== 1) continue;
      const arc = this.data.arcs[a];
      g.beginPath(); let x = 0, y = 0;
      for (let i = 0; i < arc.length; i += 2) { x += arc[i]; y += arc[i + 1]; const sx = this.ox + x * this.k, sy = this.oy + y * this.k; i ? g.lineTo(sx, sy) : g.moveTo(sx, sy); }
      g.stroke();
    }
  }
  /** Read the live outbreak into per-district shares. */
  update(st) {
    const { world } = st, A = world.A;
    for (let p = 0; p < this.P; p++) {
      const pop = world.pop[p];
      let s = 0, v = 0;
      for (let a = 0; a < A; a++) { s += st.S[p * A + a]; v += st.vaccinated[p * A + a]; }
      const ever = (pop - s) / pop;
      this.share.ever[p] = ever;
      this.share.vac[p] = v / pop;
      this.share.dead[p] = st.deaths[p] / pop;
      // Who is ill right now: the infections of the last few days.
      let now = 0;
      for (let d = 1; d < 14; d++) {
        const row = ((st.infT - d + 48) % 24) * this.P * A;
        for (let a = 0; a < A; a++) now += st.newInf[row + p * A + a];
      }
      this.share.now[p] = Math.min(ever, now / pop);
    }
  }
  paint() {
    const buf = this.buf, w = this.w, h = this.h, s = this.size;
    buf.fill(0xff2e3c33 >>> 0);
    const { ever, now, dead, vac } = this.share;
    for (let p = 0; p < this.P; p++) {
      const o = this.offset[p], n = this.offset[p + 1] - o;
      if (!n) continue;
      const nEver = Math.round(ever[p] * n), nNow = Math.min(nEver, Math.round(now[p] * n));
      const dShare = ever[p] > 0 ? dead[p] / ever[p] : 0, vShare = vac[p];
      const faded = this.focus >= 0 && this.focus !== p;
      for (let i = 0; i < n; i++) {
        let col;
        if (i < nEver) col = i >= nEver - nNow ? C.ill : (hash(o + i) < dShare ? C.dead : C.past);
        else col = hash(o + i + 7777) < vShare ? C.jab : C.well;
        if (faded) col = C.dim;
        const x = this.px[o + i], y = this.py[o + i];
        if (x < 0 || y < 0 || x >= w - 1 || y >= h - 1) continue;
        const at = y * w + x;
        buf[at] = col;
        if (s > 1) { buf[at + 1] = col; buf[at + w] = col; buf[at + w + 1] = col; }
      }
    }
    this.ctx.putImageData(this.img, 0, 0);
  }
  /** Which district is under the pointer. Built once, from the dots themselves. */
  districtAt(cx, cy) {
    if (!this.grid) {
      const G = this.G = 160, gw = this.gw = Math.ceil(this.w / G) + 1;
      this.grid = new Int32Array(gw * (Math.ceil(this.h / G) + 1)).fill(-1);
      for (let p = 0; p < this.P; p++) for (let i = this.offset[p]; i < this.offset[p + 1]; i += 7) {
        this.grid[((this.py[i] / G) | 0) * gw + ((this.px[i] / G) | 0)] = p;
      }
    }
    let best = -1, bd = 1e18;
    const r = 46;
    for (let p = 0; p < this.P; p++) {
      const d = this.data.districts;
      const x = this.ox + d.x[p] * this.k, y = this.oy + d.y[p] * this.k;
      const q = (x - cx) ** 2 + (y - cy) ** 2;
      if (q < bd) { bd = q; best = p; }
    }
    return bd < (r * this.w / 600) ** 2 * 9 ? best : -1;
  }
}

/** The paper recorder. Today is the right-hand edge; the pen that draws reported cases
 *  sits days to the left of it, because a case takes days to become a number. */
export class StripChart {
  constructor(canvas) { this.cv = canvas; this.resize(); }
  resize() {
    const r = this.cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    this.cv.width = Math.max(200, r.width * dpr); this.cv.height = Math.max(90, r.height * dpr);
    this.dpr = dpr; this.g = this.cv.getContext("2d");
  }
  draw(log, { lag = 0, showTruth = false, window: win = 170, beds = 0, hospital = [] } = {}) {
    const g = this.g, w = this.cv.width, h = this.cv.height, dpr = this.dpr;
    const padL = 6 * dpr, padR = 6 * dpr, padT = 8 * dpr, padB = 16 * dpr;
    g.fillStyle = "#f3ecdb"; g.fillRect(0, 0, w, h);
    const n = log.length, from = Math.max(0, n - win), days = Math.max(win, n) - from;
    const X = i => padL + (i - from) / Math.max(1, days - 1) * (w - padL - padR);
    let top = 10;
    for (let i = from; i < n; i++) top = Math.max(top, log[i].cases, showTruth ? log[i].infections : 0);
    top *= 1.15;
    const Y = v => h - padB - (v / top) * (h - padT - padB);
    // ruled paper
    g.strokeStyle = "#0000001a"; g.lineWidth = dpr;
    for (let k = 1; k <= 4; k++) { const y = padT + (h - padT - padB) * k / 5; g.beginPath(); g.moveTo(padL, y); g.lineTo(w - padR, y); g.stroke(); }
    g.strokeStyle = "#c436221f";
    for (let d = Math.ceil(from / 30) * 30; d < n + 30; d += 30) { const x = X(d); g.beginPath(); g.moveTo(x, padT); g.lineTo(x, h - padB); g.stroke(); }
    const line = (key, colour, dash = []) => {
      g.strokeStyle = colour; g.lineWidth = 1.7 * dpr; g.setLineDash(dash.map(x => x * dpr)); g.beginPath();
      for (let i = from; i < n; i++) { const x = X(i), y = Y(log[i][key]); i === from ? g.moveTo(x, y) : g.lineTo(x, y); }
      g.stroke(); g.setLineDash([]);
    };
    if (showTruth) {
      g.fillStyle = "#c4362218"; g.beginPath(); g.moveTo(X(from), Y(0));
      for (let i = from; i < n; i++) g.lineTo(X(i), Y(log[i].infections));
      g.lineTo(X(n - 1), Y(0)); g.fill();
      line("infections", "#c4362288", [4, 3]);
    }
    // the blind spot: the days the paper cannot know about yet
    if (lag > 0 && n > 0) {
      const x0 = X(Math.max(from, n - 1 - lag));
      g.fillStyle = "#1d231f10"; g.fillRect(x0, padT, X(n - 1) - x0, h - padT - padB);
      g.strokeStyle = "#1d231f40"; g.setLineDash([3 * dpr, 3 * dpr]); g.lineWidth = dpr;
      g.beginPath(); g.moveTo(x0, padT); g.lineTo(x0, h - padB); g.stroke(); g.setLineDash([]);
      g.fillStyle = "#5c6a60"; g.font = `600 ${9 * dpr}px ${getComputedStyle(document.body).fontFamily}`;
      g.textAlign = "right";
      g.fillText("not known yet", w - padR - 2 * dpr, padT + 22 * dpr);
      g.textAlign = "left";
    }
    if (beds > 0) {
      const y = Y(beds);
      if (y > padT) { g.strokeStyle = "#d79a20"; g.setLineDash([6 * dpr, 4 * dpr]); g.lineWidth = 1.3 * dpr; g.beginPath(); g.moveTo(padL, y); g.lineTo(w - padR, y); g.stroke(); g.setLineDash([]); }
    }
    if (hospital.length) {
      g.strokeStyle = "#2f6ea8"; g.lineWidth = 1.4 * dpr; g.beginPath();
      for (let i = from; i < n; i++) { const x = X(i), y = Y(hospital[i] ?? 0); i === from ? g.moveTo(x, y) : g.lineTo(x, y); }
      g.stroke();
    }
    line("cases", "#1d231f");
    // the pen
    if (n > 0) {
      const i = n - 1, x = X(i), y = Y(log[i].cases);
      g.fillStyle = "#1d231f"; g.beginPath(); g.arc(x, y, 2.6 * dpr, 0, 7); g.fill();
    }
    g.fillStyle = "#5c6a60"; g.font = `${9 * dpr}px ${getComputedStyle(document.body).fontFamily}`;
    g.fillText("reported cases a day", padL + 2 * dpr, h - 4 * dpr);
    g.textAlign = "right"; g.fillText(fmt(top / 1.15), w - padR - 2 * dpr, padT + 9 * dpr); g.textAlign = "left";
  }
}

export const fmt = n => {
  n = Math.round(n);
  if (n >= 1e7) return (n / 1e7).toFixed(n < 1e8 ? 1 : 0) + " cr";
  if (n >= 1e5) return (n / 1e5).toFixed(n < 1e6 ? 1 : 0) + " lakh";
  if (n >= 1000) return (n / 1000).toFixed(n < 1e4 ? 1 : 0) + "k";
  return String(n);
};
export const fmtFull = n => Math.round(n).toLocaleString("en-IN");

/** A small canvas that draws itself: used by the training shifts and the inquiry. */
export function sized(canvas, ratio = 2.4) {
  const r = canvas.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
  const w = Math.max(200, r.width || 300);
  // On a narrow screen a wide picture would eat the whole page, so it gets flatter.
  const flat = w < 520 ? ratio * 1.3 : ratio;
  canvas.width = w * dpr; canvas.height = (canvas.dataset.h ? +canvas.dataset.h : w / flat) * dpr;
  if (!canvas.style.height) canvas.style.height = (canvas.height / dpr) + "px";
  const g = canvas.getContext("2d"); g.scale(dpr, dpr);
  return { g, w, h: canvas.height / dpr, dpr };
}
