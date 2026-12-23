// Pandemic Room. Built by Amogh Sai Krishnan.
import { loadWorldData, MapView, StripChart, fmt, fmtFull, sized } from "./render.js";
import { makeWorld, makeTown } from "./world.js";
import { drawVirus, VIRUS_ORDER, VIRUSES } from "./viruses.js";
import { createOutbreak, seedOutbreak, step, currentR, policyEffect, MEASURES, MEASURE_ORDER, vaccinatedShare } from "./engine.js";
import { discrSI, estimateR } from "./maths.js";
import { el, svg, ICONS, drawGauge } from "./ui.js";
import { LESSONS } from "./lessons.js";
import { runShifts } from "./shifts.js";
import { checkScreen } from "./checkscreen.js";

const app = document.getElementById("app");
let DATA = null;

/** The dot and the name tuck away while the room is running, and come back on the quiet screens. */
const tuck = on => window.Amogh?.tuck(!!on);

/** A link that hands this exact outbreak to somebody else. */
function shareLink(seed, short = false) {
  const u = new URL(location.href);
  u.search = "?seed=" + seed; u.hash = "";
  return short ? u.host + u.pathname + u.search : u.href;
}

/* ------------------------------------------------------------------ title */
function titleScreen() {
  const cv = el("canvas"), over = el("canvas");
  const start = el("button", { class: "big", onclick: () => startGame() }, "Take the chair");
  const screen = el("div", { class: "screen" },
    el("div", { class: "title" },
      cv, over, el("div", { class: "veil" }),
      el("div", { class: "mid" },
        el("h1", {}, "Pandemic", el("b", {}, "Room")),
        el("p", { class: "sub" }, "Take the chair. Your map is always a week behind the virus.")),
      el("div", { class: "ways" }, start,
        el("button", { class: "ghost", onclick: () => runShifts(app, DATA, titleScreen) }, "Learn the instruments first"),
        el("button", { class: "ghost", onclick: () => startGame({ demo: true }) }, "Watch one unfold")),
      el("div", { class: "foot" },
        el("button", { class: "linky", onclick: () => checkScreen(app, DATA, titleScreen) }, "Check the model against published results"))));
  app.replaceChildren(screen);
  tuck(false);
  // the map behind the words runs an outbreak of its own, slowly
  const world = makeWorld(DATA.data, "IND");
  const view = new MapView(cv, over, DATA);
  const st = createOutbreak(world, drawVirus(Date.now() & 1023, "corona"), { seed: 7 });
  seedOutbreak(st, 40);
  let alive = true, acc = 0, last = performance.now();
  const tick = now => {
    if (!alive || !cv.isConnected) return;
    acc += Math.min(200, now - last); last = now;
    while (acc > 110) { acc -= 110; if (st.day < 360) step(st); }
    view.update(st); view.paint();
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  addEventListener("resize", () => cv.isConnected && view.resize(), { passive: true });
  return () => { alive = false; };
}

/* ------------------------------------------------------------------- room */
function startGame(opts = {}) {
  const seed = opts.seed ?? (Math.random() * 1e6) | 0;
  const world = makeWorld(DATA.data, "IND");
  const kind = opts.kind ?? null;
  const virus = drawVirus(seed, kind);
  const st = createOutbreak(world, virus, { seed });
  st.vaccineDay = 250 + Math.floor(120 * ((seed % 97) / 97));
  st.dailyDoses = world.N * 0.0022;
  const gate = world.gates[Math.floor(((seed >> 3) % 1000) / 1000 * world.gates.length)] || world.gates[0];
  seedOutbreak(st, 14);

  const cv = el("canvas"), over = el("canvas"), hover = el("div", { class: "hover" });
  const chartCv = el("canvas"), memo = el("div", { class: "memo plate" });
  const stage = el("div", { class: "stage" }, cv, over, hover);
  const readout = el("div", { class: "readout" });
  const dayEl = el("div", { class: "clock" });
  const deck = el("div", { class: "deck" });
  const room = el("div", { class: "room" },
    el("div", { class: "topbar" }, dayEl,
      el("div", { class: "spacer" }, el("span", { class: "seedtag", title: "Share this number and a friend gets the same outbreak" }, "outbreak #" + seed)), readout,
      el("button", { class: "ghost", style: "padding:.4rem .7rem;font-size:.78rem", onclick: () => { G.stop(); titleScreen(); } }, "Leave")),
    stage, el("div", { class: "side" },
      el("div", { class: "chartwrap" }, chartCv,
        el("div", { class: "legend" },
          el("span", {}, el("i", { style: "background:#1d231f" }), "reported cases"),
          el("span", {}, el("i", { style: "background:#2f6ea8" }), "in hospital"),
          el("span", {}, el("i", { style: "background:#d79a20" }), "beds"))),
      memo), deck);
  app.replaceChildren(room);
  tuck(true);

  const view = new MapView(cv, over, DATA), chart = new StripChart(chartCv);
  const hospital = [];
  const G = {
    st, world, view, chart, speed: 1, seen: new Set(), seed, hospital, gateCity: gate.city, demo: !!opts.demo, pendingLesson: null,
    doubling: 0, over: false,
    everShare: () => st.tally.infections / world.N,
    bedLoad: () => { let m = 0; for (let s = 0; s < world.S; s++) { const f = world.beds[s] * (0.32 + 0.45 * st.care); if (f > 0) m = Math.max(m, st.bedsUsed[s] / f); } return m; },
    lagDays: () => Math.round(st.giMean + 2.5 - 1.6 * st.testing + st.virus.incubation[0] * 0.6),
    rEstimate: () => {
      const cases = st.log.map(d => d.cases);
      if (cases.length < 20) return null;
      const si = discrSI(24, Math.max(1.5, st.giMean), Math.max(1, st.giMean * 0.55));
      const out = estimateR(cases, si, { window: 7 });
      return out.length ? out[out.length - 1] : null;
    },
    setDial: (k, v) => { st[k] = v; drawDeck(); },
    stop: () => { G.alive = false; },
    alive: true
  };

  /* ---- the switch deck ---- */
  function drawDeck() {
    const e = policyEffect(st);
    const sw = MEASURE_ORDER.map(k => {
      const on = st.policy[k];
      return el("button", {
        class: "switch" + (on ? " on" : ""), title: MEASURES[k].label,
        onclick: () => { st.policy[k] = !st.policy[k]; st.policyAt[k] ??= st.day; drawDeck(); }
      }, el("span", { class: "led" }), el("span", { class: "ic", html: ICONS[k] }),
        el("span", { class: "nm" }, MEASURES[k].label),
        el("span", { class: "cost" }, MEASURES[k].cost ? "−" + MEASURES[k].cost.toFixed(1) : ""));
    });
    const dial = (key, label, icon) => {
      const input = el("input", { type: "range", min: 0, max: 100, value: Math.round(st[key] * 100), oninput: ev => { st[key] = +ev.target.value / 100; out.textContent = ev.target.value + "%"; } });
      const out = el("span", {}, Math.round(st[key] * 100) + "%");
      return el("div", { class: "dial" }, el("label", {}, el("span", { html: icon + " " + label }), out), input);
    };
    const play = el("button", { class: "go", title: "Run the days", onclick: () => { G.speed = G.speed ? 0 : 1; drawDeck(); }, html: G.speed ? svg('<rect x="7" y="5" width="3.5" height="14" fill="currentColor" stroke="none"/><rect x="13.5" y="5" width="3.5" height="14" fill="currentColor" stroke="none"/>') : svg('<path d="M7 4.5 19 12 7 19.5z" fill="currentColor" stroke="none"/>') });
    const fast = el("button", { class: G.speed > 1 ? "on" : "", title: "Faster", onclick: () => { G.speed = G.speed > 1 ? 1 : 4; drawDeck(); }, html: svg('<path d="M4 5.5 12 12 4 18.5zM13 5.5 21 12l-8 6.5z" fill="currentColor" stroke="none"/>') });
    deck.replaceChildren(...sw,
      el("div", { class: "dials" }, dial("testing", "Testing", ICONS.test), dial("tracing", "Tracing", ICONS.trace), dial("care", "Hospitals", ICONS.care)),
      el("div", { class: "transport" }, play, fast));
  }

  /* ---- readouts ---- */
  function drawTop() {
    const r = G.rEstimate(), e = policyEffect(st), load = G.bedLoad();
    const d0 = new Date(2027, 0, 6); d0.setDate(d0.getDate() + st.day);
    dayEl.replaceChildren(el("div", { class: "d" }, "Day " + st.day), el("div", { class: "w" }, d0.toLocaleDateString("en-IN", { day: "numeric", month: "short" })));
    const last = st.log.at(-1) || { cases: 0, deaths: 0 };
    const cell = (k, v, cls = "") => el("div", { class: "cell " + cls }, el("div", { class: "k" }, k), el("div", { class: "v" }, v));
    readout.replaceChildren(
      cell("cases today", fmt(last.cases)),
      cell("deaths reported", fmt(st.tally.deaths * 0.78), "red"),
      cell("R, as measured", r ? r.mean.toFixed(2) : "—", r && r.mean > 1 ? "red" : ""),
      cell("hospitals", Math.round(load * 100) + "%", load > 0.9 ? "red" : load > 0.6 ? "amber" : ""),
      cell("vaccinated", Math.round(vaccinatedShare(st) * 100) + "%", "blue"),
      cell("cost so far", (st.tally.economy / 30).toFixed(1) + " mo", "amber"));
  }

  /* ---- the memo pad ---- */
  function showMemo(l) {
    G.speed = 0; drawDeck();
    const cv2 = el("canvas", { "data-h": 150 });
    const card = el("div", { class: "card plate" },
      el("h2", {}, l.title(G)), cv2,
      ...l.text(G).map(t => el("p", {}, t)),
      l.source ? el("p", { class: "src" }, l.source) : null,
      el("div", { class: "row" }, l.choices.map((c, i) => el("button", {
        class: c.sec ? "sec" : "", onclick: () => { c.do(G); sheet.remove(); G.speed = 1; drawDeck(); drawDeck(); }
      }, c.label))));
    const sheet = el("div", { class: "sheet" }, card);
    stage.append(sheet);
    requestAnimationFrame(() => { if (l.draw) l.draw(cv2, G); });
  }
  function sideNote() {
    const r = G.rEstimate(), gauge = el("canvas", { "data-h": 86 });
    const worst = [];
    for (let p = 0; p < world.P; p++) worst.push([p, st.inHospital[p] / world.pop[p]]);
    worst.sort((a, b) => b[1] - a[1]);
    const top = worst[0][1] || 1;
    memo.replaceChildren(
      el("h3", {}, "What the room knows"),
      gauge,
      el("p", {}, `Reported cases are about ${G.lagDays()} days behind the infections behind them.`),
      el("p", {}, r ? `Each case is passing it to about ${r.mean.toFixed(2)} people, give or take.` : "Not enough reports yet to measure the spread."),
      el("p", {}, st.day >= st.vaccineDay ? `${Math.round(vaccinatedShare(st) * 100)}% of people are vaccinated.` : `A vaccine is expected around day ${st.vaccineDay}.`),
      el("h3", { style: "font-size:.8rem;margin-top:.6rem" }, "Worst hit right now"),
      el("div", { class: "worst" }, worst.slice(0, 6).map(([p, v]) => el("div", { class: "r" },
        el("span", {}, DATA.data.districts.name[p]),
        el("span", { class: "b" }, el("i", { style: `width:${Math.round(v / top * 100)}%` }))))),
      el("p", { class: "src" }, "Red dots are ill now. Pale blue have had it and are over it. Near black are deaths, brown are vaccinated."));
    requestAnimationFrame(() => drawGauge(gauge, G.bedLoad(), "hospital beds in use"));
  }

  /* ---- the loop ---- */
  let acc = 0, last = performance.now(), paintAt = 0;
  function frame(now) {
    if (!G.alive || !cv.isConnected) return;
    const dt = Math.min(250, now - last); last = now;
    if (G.speed) {
      acc += dt;
      const per = G.speed > 1 ? 70 : 240;
      while (acc > per && G.speed) {
        acc -= per;
        const o = step(st);
        hospital.push(o.hosp);
        if (st.day > 20) G.doubling = Math.log(2) / Math.max(0.005, Math.log(Math.max(1.0001, st.tally.infections / Math.max(1, st.log.at(-14)?.infections ? st.tally.infections - st.log.slice(-14).reduce((s, x) => s + x.infections, 0) : 1))) / 14);
        const dbl = Math.log(2) / Math.max(1e-3, Math.log(1 + Math.max(0, o.R - 1) / st.giMean * 1));
        G.doubling = Math.max(1.2, Math.min(40, st.giMean * Math.log(2) / Math.max(0.05, Math.log(Math.max(1.02, o.R)))));
        if (G.demo) autoPlay(G, o);
        for (const l of LESSONS) if (!G.seen.has(l.id) && l.when(G)) { G.seen.add(l.id); if (!G.demo) { showMemo(l); break; } }
        if (st.day >= 730 || (st.day > 120 && o.infections < 1 && st.tally.infections > 0)) { endGame(G); return; }
      }
    }
    if (now - paintAt > 60) {
      paintAt = now;
      view.update(st); view.paint();
      chart.draw(st.log, { lag: G.lagDays(), beds: bedsLine(), hospital });
      drawTop();
    }
    requestAnimationFrame(frame);
  }
  const bedsLine = () => { let b = 0; for (let s = 0; s < world.S; s++) b += world.beds[s] * (0.32 + 0.45 * st.care); return b / 2.4; };

  stage.addEventListener("pointermove", ev => {
    const r = cv.getBoundingClientRect(), sx = (ev.clientX - r.left) * view.w / r.width, sy = (ev.clientY - r.top) * view.h / r.height;
    const p = view.districtAt(sx, sy);
    view.focus = p;
    if (p < 0) { hover.style.opacity = 0; return; }
    const d = DATA.data.districts, pop = world.pop[p];
    let s = 0; for (let a = 0; a < world.A; a++) s += st.S[p * world.A + a];
    hover.style.opacity = 1;
    hover.style.left = (ev.clientX - r.left) + "px"; hover.style.top = (ev.clientY - r.top) + "px";
    hover.replaceChildren(el("b", {}, d.name[p]), el("span", {}, `${fmt(pop)} people · ${Math.round((1 - s / pop) * 100)}% have had it`));
  });
  stage.addEventListener("pointerleave", () => { hover.style.opacity = 0; view.focus = -1; });
  addEventListener("resize", () => { if (cv.isConnected) { view.resize(); chart.resize(); } }, { passive: true });
  addEventListener("keydown", ev => { if (!cv.isConnected) return; if (ev.key === " ") { ev.preventDefault(); G.speed = G.speed ? 0 : 1; drawDeck(); } });

  drawDeck(); drawTop(); sideNote();
  setInterval(() => cv.isConnected && sideNote(), 4000);
  requestAnimationFrame(frame);
  window.__game = G;
  return G;
}

/** The demo plays itself, the way a cautious government would. */
function autoPlay(G, o) {
  const st = G.st, r = G.rEstimate();
  if (st.day === 20) st.testing = 0.45;
  if (o.cases > 400 && !st.policy.masks) { st.policy.masks = st.policy.gather = true; st.tracing = 0.5; }
  if (G.bedLoad() > 0.6 && !st.policy.shops) { st.policy.shops = st.policy.schools = true; }
  if (G.bedLoad() > 0.95) st.policy.stayHome = true;
  if (G.bedLoad() < 0.35 && st.policy.stayHome) st.policy.stayHome = false;
  if (st.day >= st.vaccineDay) { st.vaccinePlan = "old"; st.vaccineChosen = 1; }
}

/* --------------------------------------------------------------- inquiry */
async function endGame(G) {
  G.alive = false;
  const { st, world } = G;
  const mine = { name: "You", deaths: st.tally.deaths, cost: st.tally.economy / 30, infected: st.tally.infections / world.N, you: true };
  const screen = el("div", { class: "screen" }, el("div", { class: "scroller" },
    el("div", { class: "inq" },
      el("h2", {}, "The inquiry"),
      el("p", { class: "lede" }, "Two years on. Here is what was actually happening while you were deciding."),
      el("p", { class: "src" }, "This was outbreak ", el("b", {}, "#" + G.seed),
        ". Anyone opening ", el("a", { href: shareLink(G.seed) }, shareLink(G.seed, true)),
        " gets the same virus arriving in the same place on the same day, down to the same luck."),
      el("div", { class: "verdict" },
        box("people who caught it", Math.round(mine.infected * 100) + "%"),
        box("deaths", fmt(st.tally.deaths)),
        box("because hospitals were full", fmt(st.tally.turnedAway * 0.1)),
        box("cost", mine.cost.toFixed(1) + " months", "sm"),
        box("schools shut", st.tally.schoolDays + " days")),
      el("h3", {}, "What you saw, and what was true"),
      truthCanvas(st),
      el("p", {}, `You were told about ${fmt(st.tally.cases)} cases. ${fmt(st.tally.infections)} people were actually infected: one in every ${Math.max(1, Math.round(st.tally.infections / Math.max(1, st.tally.cases)))}. India's own antibody surveys in 2020 found exactly this sort of gap, about one case found for every 27 infections.`),
      el("h3", {}, "The virus, unmasked"),
      virusCard(st),
      el("h3", {}, "The same outbreak, governed differently"),
      el("p", {}, "Five other governments were handed your exact outbreak, down to the same luck: the same people infected on the same days, until their choices changed things."),
      el("div", { id: "frontier" }, el("p", {}, "Re-running…")),
      el("h3", {}, "Deaths by age"),
      ageCanvas(st),
      el("div", { class: "row", style: "display:flex;gap:.5rem;margin:1.4rem 0" },
        el("button", { class: "big", onclick: () => startGame() }, "Run another outbreak"),
        el("button", { class: "ghost", onclick: () => startGame({ seed: G.seed, kind: st.virus.id }) }, "Same outbreak, new decisions"),
        el("button", { class: "ghost", onclick: () => titleScreen() }, "Back")),
      el("now-you-know", {},
        el("p", {}, "An outbreak is never where your map says it is. Every number you govern by was true about a week ago."),
        el("p", {}, `Most arrivals of a new virus come to nothing. The one that does not looks exactly the same on day one.`),
        el("p", {}, "Slowing a wave does not change the illness. It changes how much of it arrives on a day when there is still a bed.")))));
  app.replaceChildren(screen);
  tuck(false);
  requestAnimationFrame(() => drawAll(st));
  setTimeout(() => {
    const others = compare(G);
    document.getElementById("frontier").replaceChildren(frontierCanvas([mine, ...others]));
    requestAnimationFrame(() => drawFrontier([mine, ...others]));
  }, 60);
}
const box = (k, v, cls = "") => el("div", {}, el("div", { class: "k" }, k), el("div", { class: "v " + cls }, v));

let _canvases = [];
function truthCanvas(st) { const c = el("canvas", { "data-h": 190 }); _canvases.push(["truth", c, st]); return c; }
function ageCanvas(st) { const c = el("canvas", { "data-h": 150 }); _canvases.push(["age", c, st]); return c; }
function frontierCanvas(rows) { const c = el("canvas", { "data-h": 240 }); _canvases.push(["frontier", c, rows]); return c; }
function virusCard(st) {
  const v = st.virus, pre = Math.round(st.presympt * 100);
  return el("div", { class: "verdict" },
    box("it was", v.name, "sm"), box("each case passed it to", st.R0.toFixed(1) + " people", "sm"),
    box("spread before symptoms", pre + "%"),
    box("deaths per 1000 infected", (st.tally.deaths / Math.max(1, st.tally.infections) * 1000).toFixed(1)),
    box("the tell", v.tell, "sm"));
}
function drawAll(st) {
  for (const [kind, cv, payload] of _canvases) {
    if (kind === "truth") drawTruth(cv, payload);
    if (kind === "age") drawAge(cv, payload);
  }
}
function drawTruth(cv, st) {
  const { g, w, h } = sized(cv);
  g.fillStyle = "#f3ecdb"; g.fillRect(0, 0, w, h);
  const n = st.log.length, top = Math.max(...st.log.map(d => d.infections)) * 1.1 || 1;
  const X = i => 10 + i / (n - 1) * (w - 20), Y = v => h - 18 - v / top * (h - 28);
  g.fillStyle = "#c4362a22"; g.beginPath(); g.moveTo(X(0), Y(0));
  st.log.forEach((d, i) => g.lineTo(X(i), Y(d.infections))); g.lineTo(X(n - 1), Y(0)); g.fill();
  g.strokeStyle = "#c4362a"; g.lineWidth = 1.6; g.beginPath(); st.log.forEach((d, i) => i ? g.lineTo(X(i), Y(d.infections)) : g.moveTo(X(i), Y(d.infections))); g.stroke();
  g.strokeStyle = "#1d231f"; g.lineWidth = 1.6; g.beginPath(); st.log.forEach((d, i) => i ? g.lineTo(X(i), Y(d.cases)) : g.moveTo(X(i), Y(d.cases))); g.stroke();
  g.font = `600 12px ${getComputedStyle(document.body).fontFamily}`;
  g.fillStyle = "#c4362a"; g.fillText("infections (nobody could see this)", 14, 18);
  g.fillStyle = "#1d231f"; g.fillText("reported cases (what you had)", 14, 34);
}
function drawAge(cv, st) {
  const { g, w, h } = sized(cv);
  g.fillStyle = "#f3ecdb"; g.fillRect(0, 0, w, h);
  const labels = st.world.groups.map(([a, b]) => b > 100 ? a + "+" : a + "–" + (b - 1));
  const max = Math.max(...st.deathsAge) || 1;
  st.deathsAge.forEach((v, i) => {
    const bw = (w - 20) / st.deathsAge.length, x = 10 + i * bw;
    g.fillStyle = "#c4362a"; g.fillRect(x + 2, h - 20 - v / max * (h - 36), bw - 4, v / max * (h - 36));
    g.fillStyle = "#5c6a60"; g.font = `10px ${getComputedStyle(document.body).fontFamily}`;
    g.textAlign = "center"; g.fillText(labels[i], x + bw / 2, h - 6);
    g.fillStyle = "#1d231f"; g.font = `600 10px ${getComputedStyle(document.body).fontFamily}`;
    if (v > max * 0.06) g.fillText(fmt(v), x + bw / 2, h - 24 - v / max * (h - 36));
  });
  g.textAlign = "left";
}
function drawFrontier(rows) {
  const cv = _canvases.find(c => c[0] === "frontier")?.[1];
  if (!cv) return;
  const { g, w, h } = sized(cv);
  g.fillStyle = "#f3ecdb"; g.fillRect(0, 0, w, h);
  const maxD = Math.max(...rows.map(r => r.deaths)) * 1.15 || 1, maxC = Math.max(...rows.map(r => r.cost)) * 1.2 || 1;
  const X = d => 44 + d / maxD * (w - 150), Y = c => h - 30 - c / maxC * (h - 50);
  g.strokeStyle = "#1d231f33"; g.lineWidth = 1;
  g.beginPath(); g.moveTo(44, 14); g.lineTo(44, h - 30); g.lineTo(w - 100, h - 30); g.stroke();
  g.fillStyle = "#5c6a60"; g.font = `11px ${getComputedStyle(document.body).fontFamily}`;
  g.fillText("deaths →", w - 150, h - 12); g.save(); g.translate(13, h - 40); g.rotate(-Math.PI / 2); g.fillText("months of income lost →", 0, 0); g.restore();
  rows.forEach(r => {
    g.fillStyle = r.you ? "#c4362a" : "#2f6ea8";
    g.beginPath(); g.arc(X(r.deaths), Y(r.cost), r.you ? 7 : 4.5, 0, 7); g.fill();
    g.fillStyle = r.you ? "#c4362a" : "#1d231f"; g.font = `${r.you ? 700 : 400} 11px ${getComputedStyle(document.body).fontFamily}`;
    g.fillText(r.name, X(r.deaths) + 9, Y(r.cost) + 4);
  });
}

/** Run the same outbreak under five standing doctrines, with the same luck. */
function compare(G) {
  const seed = G.seed, kind = G.st.virus.id, days = G.st.day;
  const plans = {
    "Did nothing": s => {},
    "Locked down late": s => { if (G2load(s) > 0.8) { s.policy.stayHome = s.policy.schools = s.policy.shops = true; } else if (G2load(s) < 0.3) s.policy.stayHome = false; },
    "Early and light": s => { if (s.day === 25) { s.policy.masks = s.policy.gather = true; s.testing = 0.6; s.tracing = 0.6; } },
    "Found every case": s => { if (s.day === 15) { s.testing = 0.9; s.tracing = 0.9; } },
    "Shielded the old": s => { if (s.day === 25) { s.policy.shield = s.policy.masks = true; s.testing = 0.5; } }
  };
  const out = [];
  for (const [name, play] of Object.entries(plans)) {
    const world = makeWorld(DATA.data, "IND");
    const st = createOutbreak(world, drawVirus(seed, kind), { seed });
    st.vaccineDay = G.st.vaccineDay; st.dailyDoses = G.st.dailyDoses; st.vaccinePlan = "old";
    seedOutbreak(st, 14);
    for (let d = 0; d < days; d++) { play(st); step(st); }
    out.push({ name, deaths: st.tally.deaths, cost: st.tally.economy / 30, infected: st.tally.infections / world.N });
  }
  return out;
}
const G2load = s => { let m = 0; for (let i = 0; i < s.world.S; i++) { const f = s.world.beds[i] * 0.32; if (f > 0) m = Math.max(m, s.bedsUsed[i] / f); } return m; };

/* ---------------------------------------------------------------- start */
(async function boot() {
  app.replaceChildren(el("div", { class: "screen" }, el("div", { style: "margin:auto;text-align:center" },
    el("p", { class: "tag" }, "Pandemic Room"), el("p", {}, "Drawing 286,000 dots…"))));
  try {
    DATA = await loadWorldData();
    const asked = new URLSearchParams(location.search);
    const seed = parseInt(asked.get("seed"), 10);
    if (Number.isFinite(seed)) startGame({ seed, kind: asked.get("virus") || null, demo: asked.has("demo") });
    else titleScreen();
  } catch (err) {
    app.replaceChildren(el("div", { class: "screen" }, el("div", { style: "margin:auto;padding:2rem;max-width:30rem" },
      el("h2", {}, "The map did not load"), el("p", {}, String(err)),
      el("p", {}, "Pandemic Room needs its data files, so open it from a web address rather than a file on disk."))));
  }
})();
export { startGame, titleScreen };
