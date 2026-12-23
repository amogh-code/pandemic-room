// Small building blocks: elements, switch faces, and the little drawings used to explain things.
import { sized, fmt } from "./render.js";

export function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") n.className = v;
    else if (k === "html") n.innerHTML = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (v !== null && v !== false && v !== undefined) n.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat()) if (c != null) n.append(c.nodeType ? c : document.createTextNode(c));
  return n;
}
export const svg = (body, size = 26) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

/** A face for each measure, so the deck reads as pictures first. */
export const ICONS = {
  masks: svg('<path d="M3 9.5c3-1 6-1.5 9-1.5s6 .5 9 1.5v2c0 3.6-3.6 6.5-9 6.5S3 15.1 3 11.5z"/><path d="M8 12h8M3 10 1 8m20 2 2-2"/>'),
  distance: svg('<circle cx="6" cy="7" r="2.4"/><circle cx="18" cy="7" r="2.4"/><path d="M3 19v-3a3 3 0 0 1 6 0v3M15 19v-3a3 3 0 0 1 6 0v3M12 6v12"/>'),
  schools: svg('<path d="M12 3 2 8l10 5 10-5z"/><path d="M6 11v5c0 1.7 2.7 3 6 3s6-1.3 6-3v-5"/><path d="m4 17 16-10" stroke="currentColor"/>'),
  gather: svg('<circle cx="7" cy="8" r="2"/><circle cx="12" cy="6" r="2"/><circle cx="17" cy="8" r="2"/><path d="M3 18c0-2.2 1.8-4 4-4M21 18c0-2.2-1.8-4-4-4M8 19c0-2.2 1.8-4 4-4s4 1.8 4 4"/><path d="m3 4 18 16"/>'),
  shops: svg('<path d="M4 9h16l-1 11H5z"/><path d="M8 9V6a4 4 0 0 1 8 0v3"/><path d="m5 5 14 14"/>'),
  stayHome: svg('<path d="m3 11 9-7 9 7"/><path d="M6 10v10h12V10"/><path d="M10 20v-5h4v5"/>'),
  travel: svg('<path d="M3 17h5l2-4 4 1 2-5 3 2"/><circle cx="7" cy="19" r="1.6"/><circle cx="17" cy="19" r="1.6"/><path d="m4 4 16 16"/>'),
  shield: svg('<path d="M12 3 5 6v5c0 4.2 2.9 8 7 10 4.1-2 7-5.8 7-10V6z"/><circle cx="12" cy="10" r="1.8"/><path d="M9 16c0-1.7 1.3-3 3-3s3 1.3 3 3"/>'),
  test: svg('<path d="M9 3h6M10 3v7L6 18a2.5 2.5 0 0 0 2.2 3.5h7.6A2.5 2.5 0 0 0 18 18l-4-8V3"/><path d="M7.5 15h9"/>'),
  trace: svg('<circle cx="5" cy="6" r="2"/><circle cx="19" cy="6" r="2"/><circle cx="12" cy="18" r="2"/><path d="M6.6 7.4 10.6 16M17.4 7.4 13.4 16M7 6h10"/>'),
  care: svg('<path d="M4 20V8l8-4 8 4v12"/><path d="M12 10v6M9 13h6"/>'),
  vaccine: svg('<path d="m14 3 7 7M18.5 5.5 12 12l-1 4-4 1 7-7"/><path d="m5 15 4 4M3 21l2-6 6-2"/>')
};

/** The exponential picture: flat, flat, flat, then through the roof.
 *  The curve is drawn on a plain axis that rescales, which is exactly why it fools people. */
export function drawDoubling(canvas, days, period = 3.2, start = 14) {
  const { g, w, h } = sized(canvas);
  const F = Math.min(1, h / 260);
  g.fillStyle = "#f3ecdb"; g.fillRect(0, 0, w, h);
  const at = d => start * 2 ** (d / period);
  const now = at(days), span = 60;
  const padL = 46 * F, padB = 26 * F, padT = 16 * F, half = h * 0.52;
  const top = Math.max(at(Math.max(6, days)), 20);
  const X = d => padL + d / span * (w - padL - 14 * F);
  const Y = v => half - padB - Math.min(1, v / top) * (half - padB - padT);
  g.strokeStyle = "#1d231f22"; g.lineWidth = 1;
  g.beginPath(); g.moveTo(padL, padT); g.lineTo(padL, half - padB); g.lineTo(w - 14 * F, half - padB); g.stroke();
  g.fillStyle = "#c4362a22"; g.beginPath(); g.moveTo(X(0), Y(0));
  for (let d = 0; d <= days; d += 0.5) g.lineTo(X(d), Y(at(d)));
  g.lineTo(X(days), Y(0)); g.fill();
  g.strokeStyle = "#c4362a"; g.lineWidth = 2 * F; g.beginPath();
  for (let d = 0; d <= days; d += 0.5) d ? g.lineTo(X(d), Y(at(d))) : g.moveTo(X(d), Y(at(d)));
  g.stroke();
  g.fillStyle = "#c4362a"; g.beginPath(); g.arc(X(days), Y(now), 4 * F, 0, 7); g.fill();
  g.fillStyle = "#5c6a60"; g.font = `${11 * F}px ${getComputedStyle(document.body).fontFamily}`;
  g.fillText(fmt(top), 6 * F, Y(top) + 4 * F); g.fillText("0", 6 * F, Y(0) + 4 * F);
  g.fillText("day 0", padL, half - 8 * F); g.textAlign = "right"; g.fillText("day 60", w - 14 * F, half - 8 * F); g.textAlign = "left";
  // the same number as people, one dot at a time, until there are too many to draw
  const cols = 42, rows = Math.max(4, Math.floor((h - half - 28 * F) / (12 * F)));
  const cells = cols * rows, per = Math.max(1, 10 ** Math.floor(Math.log10(Math.max(1, now / (cells * 0.8)))));
  const lit = Math.min(cells, Math.round(now / per));
  const cw = (w - 28 * F) / cols, ch = Math.min(12 * F, (h - half - 24 * F) / rows);
  for (let i = 0; i < cells; i++) {
    g.fillStyle = i < lit ? "#c4362a" : "#cdbfa8";
    g.beginPath(); g.arc(14 * F + (i % cols) * cw + cw / 2, half + 6 * F + ((i / cols) | 0) * ch + ch / 2, Math.min(cw, ch) * 0.3, 0, 7); g.fill();
  }
  g.fillStyle = "#5c6a60"; g.font = `${10 * F}px ${getComputedStyle(document.body).fontFamily}`;
  g.fillText(per === 1 ? "one dot, one person" : `one dot, ${fmt(per)} people`, 14 * F, h - 6 * F);
  g.fillStyle = "#1d231f"; g.font = `700 ${26 * F}px ${getComputedStyle(document.body).fontFamily}`;
  g.textAlign = "right"; g.fillText(fmt(now), w - 14 * F, h - 6 * F); g.textAlign = "left";
}

/** One person, the people they pass it to, and the people those pass it to. */
export function drawTree(canvas, R, k = 1e9, seed = 1) {
  const { g, w, h } = sized(canvas);
  g.fillStyle = "#f3ecdb"; g.fillRect(0, 0, w, h);
  const rand = (i) => { let x = Math.sin(seed * 374 + i * 91.7) * 43758.5; return x - Math.floor(x); };
  const levels = [[{ x: w / 2, y: 20 }]];
  let idx = 0;
  for (let L = 1; L <= 2; L++) {
    const row = [];
    for (const parent of levels[L - 1]) {
      let kids = R;
      if (k < 100) { // a few spread to many, most to nobody
        const u = rand(idx++); kids = u < Math.exp(-k * Math.log1p(R / k)) ? 0 : Math.max(1, Math.round(R * (1 + (rand(idx++) - 0.3) * 2.6)));
      } else kids = rand(idx++) < R % 1 ? Math.ceil(R) : Math.floor(R);
      for (let i = 0; i < Math.min(kids, 9); i++) row.push({ x: 0, y: 20 + L * (h - 40) / 2, from: parent });
    }
    row.forEach((p, i) => p.x = (i + 1) / (row.length + 1) * w);
    levels.push(row);
  }
  g.strokeStyle = "#1d231f40"; g.lineWidth = 1;
  for (const row of levels.slice(1)) for (const p of row) { g.beginPath(); g.moveTo(p.from.x, p.from.y); g.lineTo(p.x, p.y); g.stroke(); }
  levels.forEach((row, L) => row.forEach(p => {
    g.fillStyle = L === 0 ? "#1d231f" : L === 1 ? "#c4362a" : "#e0705f";
    g.beginPath(); g.arc(p.x, p.y, L === 0 ? 7 : 5.5, 0, 7); g.fill();
  }));
  g.fillStyle = "#5c6a60"; g.font = `600 ${Math.round(h / 12)}px ${getComputedStyle(document.body).fontFamily}`;
  const a = levels[1].length, b = levels[2].length;
  g.fillText(a === 0 ? "the chain stops with the first person"
    : `${a} ${a === 1 ? "person" : "people"}, then ${b}`, 8, h - 6);
}

/** Two curves under one line: the same number of people ill, spread over different lengths of time. */
export function drawFlatten(canvas, cut = 0, beds = 0.42) {
  const { g, w, h } = sized(canvas);
  g.fillStyle = "#f3ecdb"; g.fillRect(0, 0, w, h);
  const pad = 14;
  const curve = (R, colour, fill) => {
    const pts = [];
    let s = 1, i = 1e-5;
    for (let d = 0; d < 400; d++) { const n = R / 6 * s * i; s -= n; i += n - i / 6; pts.push(i); }
    const top = 0.33, X = d => pad + d / 399 * (w - pad * 2), Y = v => h - pad - Math.min(1, v / top) * (h - pad * 2);
    g.beginPath(); pts.forEach((v, d) => d ? g.lineTo(X(d), Y(v)) : g.moveTo(X(d), Y(v)));
    if (fill) { g.lineTo(X(399), Y(0)); g.lineTo(X(0), Y(0)); g.fillStyle = fill; g.fill(); }
    g.strokeStyle = colour; g.lineWidth = 2; g.stroke();
    return Math.max(...pts) / top;
  };
  curve(2.6, "#1d231f33", "#1d231f10");
  const peak = curve(2.6 * (1 - cut), "#c4362a", "#c4362a22");
  const y = h - pad - beds * (h - pad * 2);
  g.strokeStyle = "#d79a20"; g.setLineDash([6, 4]); g.lineWidth = 1.5;
  g.beginPath(); g.moveTo(pad, y); g.lineTo(w - pad, y); g.stroke(); g.setLineDash([]);
  g.fillStyle = "#8a6a10"; g.font = `600 ${Math.round(h / 13)}px ${getComputedStyle(document.body).fontFamily}`;
  g.fillText("beds", w - pad - 30, y - 5);
  g.fillStyle = peak > beds ? "#c4362a" : "#4e8c5a";
  g.font = `700 ${Math.round(h / 9)}px ${getComputedStyle(document.body).fontFamily}`;
  g.fillText(peak > beds ? "over" : "under", pad + 4, pad + h / 9);
  return peak;
}

/** A gauge: how full the hospitals are. */
export function drawGauge(canvas, value, label) {
  const { g, w, h } = sized(canvas);
  g.clearRect(0, 0, w, h);
  const r = Math.min(w / 2, h) - 8, cx = w / 2, cy = h - 6;
  g.lineWidth = 9; g.lineCap = "butt";
  g.strokeStyle = "#1b241e"; g.beginPath(); g.arc(cx, cy, r, Math.PI, 2 * Math.PI); g.stroke();
  const v = Math.min(1.35, value);
  g.strokeStyle = v > 1 ? "#c4362a" : v > 0.8 ? "#d79a20" : "#4e8c5a";
  g.beginPath(); g.arc(cx, cy, r, Math.PI, Math.PI + Math.PI * Math.min(1, v / 1.35)); g.stroke();
  g.fillStyle = "#f3ecdb"; g.font = `700 ${Math.round(r / 2)}px ${getComputedStyle(document.body).fontFamily}`;
  g.textAlign = "center"; g.fillText(Math.round(value * 100) + "%", cx, cy - 4);
  g.font = `600 ${Math.round(r / 4)}px ${getComputedStyle(document.body).fontFamily}`; g.fillStyle = "#ffffff9c";
  g.fillText(label, cx, cy - r - 2); g.textAlign = "left";
}
