// Eight short shifts. Each hands you one instrument and lets you break it.
// Nothing here is read-only: every picture moves when you move something.
import { el, svg, drawDoubling, drawTree, drawFlatten } from "./ui.js";
import { sized, fmt } from "./render.js";
import { makeTown, makeCity } from "./world.js";
import { drawVirus } from "./viruses.js";
import { createOutbreak, seedOutbreak, step, currentR } from "./engine.js";
import { dice, negBinQ } from "./maths.js";

const font = () => getComputedStyle(document.body).fontFamily;
/** Short label on a narrow screen, long one where there is room. */
const say2 = (w, short, long) => (w < 560 ? short : long);

/** Runs a well-mixed town and returns the daily numbers. */
function town(kind, over = {}, days = 240, people = 2e6, play = null) {
  const st = createOutbreak(makeTown(people, over.beds ?? Infinity), { ...drawVirus(4, kind), variantDay: Infinity, ...over.virus }, { seed: over.seed ?? 5, variation: 0 });
  Object.assign(st, over.set || {});
  seedOutbreak(st, over.seed0 ?? 60);
  const log = [];
  for (let d = 0; d < days; d++) { play?.(st, d); log.push(step(st)); }
  return { st, log };
}

let DATA_REF = null;

/** One city with real age groups: for the shifts where who you protect is the whole question. */
function city(over = {}, days = 300, people = 2e6) {
  const st = createOutbreak(makeCity(DATA_REF.data, people, over.beds ?? Infinity),
    { ...drawVirus(4, over.kind || "corona"), variantDay: Infinity, ...over.virus },
    { seed: over.seed ?? 5, variation: 0 });
  Object.assign(st, over.set || {});
  seedOutbreak(st, over.seed0 ?? 60);
  const log = [];
  for (let d = 0; d < days; d++) log.push(step(st));
  return { st, log };
}

function curve(g, w, h, series, { top = 0, colours = ["#c4362a"], fill = true, beds = 0, labels = [], spill = false } = {}) {
  g.fillStyle = "#f3ecdb"; g.fillRect(0, 0, w, h);
  const n = Math.max(...series.map(s => s.length));
  top = top || Math.max(1, ...series.flat()) * 1.12;
  const X = i => 12 + i / (n - 1) * (w - 24), Y = v => h - 18 - Math.min(1, v / top) * (h - 30);
  if (beds && spill) {
    // the part of the wave that has no bed waiting for it
    g.save(); g.beginPath(); g.rect(12, 0, w - 24, Y(beds)); g.clip();
    g.beginPath(); series[0].forEach((v, i) => i ? g.lineTo(X(i), Y(v)) : g.moveTo(X(i), Y(v)));
    g.lineTo(X(series[0].length - 1), Y(0)); g.lineTo(X(0), Y(0));
    g.fillStyle = "#c4362a55"; g.fill(); g.restore();
  }
  if (beds) {
    const y = Y(beds);
    g.strokeStyle = "#d79a20"; g.setLineDash([6, 4]); g.lineWidth = 1.4;
    g.beginPath(); g.moveTo(12, y); g.lineTo(w - 12, y); g.stroke(); g.setLineDash([]);
    g.fillStyle = "#8a6a10"; g.font = `600 11px ${font()}`; g.fillText("beds", w - 44, y - 5);
  }
  series.forEach((s, k) => {
    g.beginPath(); s.forEach((v, i) => i ? g.lineTo(X(i), Y(v)) : g.moveTo(X(i), Y(v)));
    if (fill && k === 0) { const p = new Path2D(); g.lineTo(X(s.length - 1), Y(0)); g.lineTo(X(0), Y(0)); g.fillStyle = colours[k] + "22"; g.fill(); g.beginPath(); s.forEach((v, i) => i ? g.lineTo(X(i), Y(v)) : g.moveTo(X(i), Y(v))); }
    g.strokeStyle = colours[k]; g.lineWidth = 1.8; g.stroke();
  });
  labels.forEach((t, i) => { g.fillStyle = colours[i]; g.font = `600 11px ${font()}`; g.fillText(t, 16, 16 + i * 15); });
  return top;
}

export const SHIFTS = [
  { /* 1 */
    id: "doubling", title: "Two becomes four becomes eight",
    control: { kind: "slider", label: "days gone by", min: 0, max: 60, value: 0 },
    say: v => v < 12 ? `Fourteen people on day one. On day ${Math.round(v)}, <b>${fmt(14 * 2 ** (v / 3.2))}</b>. Still nothing anyone would notice.`
      : `Day ${Math.round(v)}: <b>${fmt(14 * 2 ** (v / 3.2))}</b> people have it. The line did not change its habits. Only the scale did.`,
    draw: (cv, v) => drawDoubling(cv, v, 3.2, 14),
    note: "Nothing about this is fast at the start, which is why it is always noticed late.",
    done: v => v >= 55
  },
  { /* 2 */
    id: "R", title: "One person, then how many",
    control: { kind: "slider", label: "people each case infects", min: 40, max: 320, value: 280, scale: 100 },
    say: v => v < 1 ? `At <b>${v.toFixed(1)}</b> the chain dies out on its own.` : `At <b>${v.toFixed(1)}</b>, three rounds of spreading turn one case into about <b>${Math.round(v ** 3)}</b>.`,
    draw: (cv, v) => drawTree(cv, v, 1e9, 3),
    note: "Every measure in the room, all of them together, exist to drag this number under one.",
    done: v => v < 1
  },
  { /* 3 */
    id: "blind", title: "Your map is days old",
    control: { kind: "slider", label: "how hard you test", min: 0, max: 100, value: 10 },
    say: (v, s) => `Testing at ${Math.round(v)}%, you are told about <b>one case for every ${s.ratio}</b> infections, about <b>${s.lag} days</b> late.`,
    draw: (cv, v, s) => {
      const { g, w, h } = sized(cv);
      const t = town("corona", { set: { testing: v / 100 } }, 150);
      s.ratio = Math.max(1, Math.round(t.st.tally.infections / Math.max(1, t.st.tally.cases)));
      s.lag = Math.round(t.st.giMean + 2.5 - 1.6 * v / 100 + t.st.virus.incubation[0] * 0.6);
      curve(g, w, h, [t.log.map(d => d.infections), t.log.map(d => d.cases)], { colours: ["#c4362a", "#1d231f"], labels: ["infections, really", "cases, reported"] });
    },
    note: "You never act on today. You act on a photograph of last week.",
    done: v => v > 60
  },
  { /* 4 */
    id: "luck", title: "Most sparks go out",
    control: { kind: "button", label: "Let one case loose" },
    say: (v, s) => s.tries ? `<b>${s.out} of your ${s.tries}</b> went out on their own. The rest became something. Same virus, same town, every time.` : "One person walks in with it. Press, and watch what that one person does.",
    draw: (cv, v, s) => {
      const { g, w, h } = sized(cv);
      g.fillStyle = "#f3ecdb"; g.fillRect(0, 0, w, h);
      const cols = Math.max(4, Math.min(14, Math.round(w / 54)));
      const runs = (s.runs || []).slice(-cols), slots = Math.min(cols, Math.max(6, runs.length)), cw = (w - 28) / slots;
      g.strokeStyle = "#1d231f22"; g.lineWidth = 1;
      g.beginPath(); g.moveTo(14, h - 26); g.lineTo(w - 14, h - 26); g.stroke();
      runs.forEach((n, i) => {
        const x = 14 + i * cw + cw / 2, tall = Math.min(1, Math.log10(Math.max(1, n)) / 5.2);
        const dots = Math.max(1, Math.round(tall * ((h - 60) / 11)));
        for (let k = 0; k < dots; k++) {
          g.fillStyle = n < 50 ? "#9db3a6" : "#c4362a";
          g.beginPath(); g.arc(x, h - 34 - k * 11, 4.2, 0, 7); g.fill();
        }
        g.fillStyle = n < 50 ? "#5c6a60" : "#c4362a"; g.font = `600 10px ${font()}`;
        g.textAlign = "center"; g.fillText(fmt(n), x, h - 10); g.textAlign = "left";
      });
      g.fillStyle = "#5c6a60"; g.font = `600 11px ${font()}`;
      g.fillText(say2(w, "each column is one person arriving", "each column is one person arriving. the number is how many caught it in the end."), 14, 18);
    },
    press: (s) => {
      s.tries = (s.tries || 0) + 1;
      const t = town("corona", { seed: 800 + s.tries * 37, seed0: 1, virus: { k: 0.3 } }, 150, 4e5);
      const n = t.st.tally.infections;
      (s.runs ??= []).push(n);
      if (n < 50) s.out = (s.out || 0) + 1;
    },
    note: "A few people do most of the spreading. That is why an outbreak can look like nothing, again and again, and then not.",
    source: "Lloyd-Smith et al., Nature 2005.",
    done: (v, s) => (s.tries || 0) >= 4
  },
  { /* 5 */
    id: "find", title: "Finding cases, and when it is enough",
    control: { kind: "choice", label: "which virus", options: ["sars", "corona"], names: ["spreads only once people feel ill", "spreads two days before that"] },
    say: (v, s) => `Isolating almost every case you find: R goes to <b>${s.r?.toFixed(2)}</b>. ${s.r < 1 ? "That is enough. This one can be chased down." : "Not enough. Too much of the spreading already happened."}`,
    draw: (cv, v, s) => {
      const { g, w, h } = sized(cv);
      g.fillStyle = "#f3ecdb"; g.fillRect(0, 0, w, h);
      const st = createOutbreak(makeTown(1e6), drawVirus(9, v), { seed: 2, variation: 0 });
      st.testing = 0.95; st.tracing = 0.3;
      s.r = currentR(st);
      const pre = st.presympt, m = 24, bw = w - m * 2, by = 44, bh = 36;
      g.fillStyle = "#5c6a60"; g.font = `600 11px ${font()}`;
      g.fillText(say2(w, "spreading that happens before they feel ill", "of all the spreading one person does, this much happens before they feel ill"), m, 26);
      g.fillStyle = "#cdbfa8"; g.fillRect(m, by, bw, bh);
      g.fillStyle = "#c4362a"; g.fillRect(m, by, bw * pre, bh);
      g.fillStyle = "#f3ecdb"; g.font = `700 15px ${font()}`;
      g.fillText(Math.round(pre * 100) + "%", m + 12, by + 24);
      g.fillStyle = "#5c6a60"; g.font = `600 11px ${font()}`;
      g.textAlign = "right"; g.fillText("after they feel ill", w - m - 10, by + 23);
      const cy = by + bh + (h - by - bh) / 2;
      g.textAlign = "center";
      g.fillStyle = s.r < 1 ? "#4e8c5a" : "#c4362a";
      g.font = `700 ${Math.round(Math.min(104, h / 3.4))}px ${font()}`;
      g.fillText("R " + s.r.toFixed(2), w / 2, cy + 8);
      g.fillStyle = "#5c6a60"; g.font = `600 13px ${font()}`;
      g.fillText(s.r < 1 ? "chasing cases down is enough" : say2(w, "chasing cases down is not enough", "chasing cases down is not enough on its own"), w / 2, cy + 44);
      g.textAlign = "left";
    },
    note: "What decides it is not how nasty the virus is. It is whether people pass it on before they know they have it.",
    source: "Fraser, Riley, Anderson and Ferguson, PNAS 2004.",
    done: (v, s) => s.switched
  },
  { /* 6 */
    id: "beds", title: "The same illness, spread over more weeks",
    control: { kind: "slider", label: "how much you slow it", min: 0, max: 45, value: 0 },
    say: (v, s) => `Peak day needs <b>${s.peak}</b> beds against <b>${s.bedCount}</b> that exist. ` +
      (s.over ? `<b>${s.away}</b> people need one and are turned away.` : "Everyone who needs a bed gets one."),
    draw: (cv, v, s) => {
      const { g, w, h } = sized(cv);
      const have = 9000 * 0.32;
      const t = town("corona", { beds: 9000, virus: { R0: 2.6 * (1 - v / 100) } }, 400, 2e6);
      let peak = 0; t.log.forEach(d => peak = Math.max(peak, d.hosp));
      s.peak = fmt(peak); s.bedCount = fmt(have); s.over = peak > have;
      s.away = fmt(t.st.tally.turnedAway);
      curve(g, w, h, [t.log.map(d => d.hosp)], { top: 8400, colours: ["#2f6ea8"], beds: have, spill: true, labels: ["people in hospital"] });
    },
    note: "Slowing it does not change the illness. It changes how much of the wave arrives on a day when there is still a bed.",
    done: (v, s) => !s.over
  },
  { /* 7 */
    id: "doses", title: "Not enough doses",
    control: { kind: "choice", label: "give them to", options: ["old", "spreaders"], names: ["the oldest first", "the busiest mixers first"] },
    say: (v, s) => `${v === "old" ? "Oldest first" : "Spreaders first"}: <b>${fmt(s.deaths)}</b> deaths, against ${fmt(s.other)} the other way.`,
    draw: (cv, v, s) => {
      const { g, w, h } = sized(cv);
      const run = plan => city({ set: { vaccinePlan: plan, vaccineDay: 60, dailyDoses: 2e6 * 0.002 } }, 300, 2e6).st.tally.deaths;
      s.deaths = Math.round(run(v)); s.other = Math.round(run(v === "old" ? "spreaders" : "old"));
      g.fillStyle = "#f3ecdb"; g.fillRect(0, 0, w, h);
      const max = Math.max(s.deaths, s.other), bh = Math.min(64, (h - 120) / 2), gap = 34;
      const top = (h - (bh * 2 + gap)) / 2;
      [["oldest first", v === "old" ? s.deaths : s.other], ["busiest mixers first", v === "old" ? s.other : s.deaths]].forEach(([lab, val], i) => {
        const y = top + i * (bh + gap), chosen = (i === 0) === (v === "old");
        g.fillStyle = "#1d231f"; g.font = `600 12px ${font()}`; g.fillText(lab, 24, y - 8);
        g.fillStyle = "#e4dbc6"; g.fillRect(24, y, w - 48, bh);
        g.fillStyle = chosen ? "#c4362a" : "#b1a894";
        g.fillRect(24, y, (w - 48) * val / max, bh);
        g.fillStyle = "#f3ecdb"; g.font = `700 ${Math.round(bh * 0.44)}px ${font()}`;
        g.fillText(fmt(Math.round(val)), 38, y + bh * 0.68);
        if (chosen) { g.fillStyle = "#c4362a"; g.font = `600 11px ${font()}`; g.textAlign = "right"; g.fillText("your choice", w - 26, y - 8); g.textAlign = "left"; }
      });
      g.fillStyle = "#5c6a60"; g.font = `11px ${font()}`;
      g.fillText(say2(w, "deaths, same outbreak, same doses", "deaths, same outbreak, same number of doses, doses start on day 60"), 24, h - 14);
    },
    note: "While spread is fast, the old first saves more lives. Only when it is already slow does vaccinating the spreaders win.",
    source: "Bubar et al., Science 2021.",
    done: (v, s) => s.switched
  },
  { /* 8 */
    id: "herd", title: "How it ends without you",
    control: { kind: "slider", label: "people each case infects", min: 110, max: 400, value: 250, scale: 100 },
    say: v => `It stops climbing once about <b>${Math.round((1 - 1 / v) * 100)}%</b> of people have had it or been vaccinated.`,
    draw: (cv, v) => {
      const { g, w, h } = sized(cv);
      g.fillStyle = "#f3ecdb"; g.fillRect(0, 0, w, h);
      const n = 260, lit = Math.round((1 - 1 / v) * n), cols = 26;
      for (let i = 0; i < n; i++) {
        const x = 16 + (i % cols) * (w - 32) / cols, y = 20 + ((i / cols) | 0) * (h - 44) / (n / cols);
        g.fillStyle = i < lit ? "#cdc3ae" : "#c4362a";
        g.beginPath(); g.arc(x, y, 4.2, 0, 7); g.fill();
      }
      g.fillStyle = "#1d231f"; g.font = `700 ${Math.round(h / 8)}px ${font()}`;
      g.textAlign = "right"; g.fillText(Math.round((1 - 1 / v) * 100) + "%", w - 16, h - 10); g.textAlign = "left";
      g.fillStyle = "#5c6a60"; g.font = `11px ${font()}`; g.fillText(say2(w, "pale: immune    red: can still catch it", "pale: already had it or been vaccinated     red: can still catch it"), 16, h - 10);
    },
    note: "Reaching that share by letting it happen costs lives. Reaching it with doses does not. Same arithmetic, different graveyard.",
    done: v => v > 3.4
  }
];

/** Plays the shifts one after another, then hands over to whatever comes next. */
export function runShifts(app, DATA, onDone, index = 0) {
  if (index >= SHIFTS.length) { onDone(); return; }
  DATA_REF = DATA;
  window.Amogh?.tuck(true);
  const sh = SHIFTS[index], state = { switched: false };
  const cv = el("canvas");
  const say = el("p", { class: "say" });
  const note = el("p", { class: "src credit", style: "margin:.2rem 0 .8rem" }, sh.note + (sh.source ? "  " + sh.source : ""));
  let value = sh.control.kind === "slider" ? sh.control.value / (sh.control.scale || 1)
    : sh.control.kind === "choice" ? sh.control.options[0] : 0;
  const next = el("button", { class: "big", onclick: () => runShifts(app, DATA, onDone, index + 1) }, index === SHIFTS.length - 1 ? "Take the chair" : "Next");
  next.style.opacity = .45; next.disabled = true;

  const refresh = () => {
    sh.draw(cv, value, state);
    say.innerHTML = sh.say(value, state);
    const ok = sh.done ? sh.done(value, state) : true;
    next.disabled = !ok; next.style.opacity = ok ? 1 : .45;
  };
  let control;
  if (sh.control.kind === "slider") {
    const input = el("input", { type: "range", min: sh.control.min, max: sh.control.max, value: sh.control.value, oninput: ev => { value = +ev.target.value / (sh.control.scale || 1); refresh(); } });
    control = el("div", { class: "dial", style: "max-width:30rem;margin:0 auto" }, el("label", {}, el("span", {}, sh.control.label), el("span", {}, "drag")), input);
  } else if (sh.control.kind === "button") {
    control = el("div", { style: "text-align:center" }, el("button", { class: "ghost", onclick: () => { sh.press(state); refresh(); } }, sh.control.label));
  } else {
    const mk = () => sh.control.options.map((o, i) => el("button", {
      class: "ghost", style: value === o ? "background:#ffffff33" : "",
      onclick: () => { if (value !== o) state.switched = true; value = o; control.replaceChildren(...mk()); refresh(); }
    }, sh.control.names[i]));
    control = el("div", { style: "display:flex;gap:.5rem;justify-content:center;flex-wrap:wrap" }, ...mk());
  }

  const screen = el("div", { class: "screen" }, el("div", { class: "shift" },
    el("div", { class: "head" }, el("div", { class: "n" }, `Shift ${index + 1} of ${SHIFTS.length}`), el("h2", {}, sh.title)),
    el("div", { class: "steps" }, SHIFTS.map((_, i) => el("i", { class: i < index ? "done" : i === index ? "now" : "" }))),
    el("div", { class: "play" }, cv),
    el("div", { class: "bottom" }, say, note, control,
      el("div", { class: "acts" },
        next, el("button", { class: "ghost", onclick: () => onDone() }, "Skip to the room")))));
  app.replaceChildren(screen);
  const fit = () => {
    const box = cv.parentElement;
    box.style.alignSelf = "stretch"; box.style.height = "";
    const room = box.getBoundingClientRect().height || 200;
    const hh = Math.min(430, Math.max(150, room));
    box.style.height = hh + "px"; box.style.alignSelf = "center";
    cv.dataset.h = hh; cv.style.height = hh + "px";
    refresh();
  };
  requestAnimationFrame(fit);
  addEventListener("resize", () => cv.isConnected && fit(), { passive: true, once: true });
}
