// The screen that runs the model checks in front of you. Nothing is pre-recorded: every number
// on this page is computed by the same engine the game runs on, while you watch.
import { el } from "./ui.js";
import { CHECKS, tally } from "./checks.js";

/** One row: where the engine landed inside the window the published result allows. */
function gauge(r) {
  if (r.ok === null || !isFinite(r.target) || !isFinite(r.tol) || r.tol <= 0) return el("div", { class: "gline" });
  const lo = r.target - r.tol, hi = r.target + r.tol, span = hi - lo;
  const at = Math.max(0, Math.min(1, (r.value - lo) / span));
  const out = r.value < lo || r.value > hi;
  return el("div", { class: "gline" },
    el("div", { class: "gband" }),
    el("i", { class: "gmid", style: `left:${((r.target - lo) / span) * 100}%` }),
    el("i", { class: out ? "gpin bad" : "gpin", style: `left:${at * 100}%` }));
}

function rowEl(r) {
  return el("div", { class: "crow" + (r.ok === false ? " bad" : r.ok === null ? " note" : "") },
    el("div", { class: "cmark" }, r.ok === null ? "·" : r.ok ? "✓" : "✕"),
    el("div", { class: "cname" }, r.name),
    gauge(r),
    el("div", { class: "cgot" }, String(r.got)),
    el("div", { class: "cwant" }, r.want ? "published: " + r.want : ""));
}

export function checkScreen(app, DATA, onBack) {
  const count = el("div", { class: "ctally" }, "running…");
  const list = el("div", { class: "clist" });
  const screen = el("div", { class: "screen scroll" },
    el("div", { class: "cwrap" },
      el("div", { class: "chead" },
        el("h2", {}, "Check the model"),
        el("p", {}, "A model you cannot check is a story. Every number below is computed in your browser, right now, by the same engine the room runs on, and set against a number somebody else published first. Where it misses, it says so."),
        count,
        el("p", { class: "clegend" }, "In every row the bar is the range the published result allows, the faint line is the published number itself, and the dot is what this engine gives."),
        el("div", { class: "ways" },
          el("button", { class: "ghost", onclick: () => onBack() }, "Back"))),
      list));
  app.replaceChildren(screen);

  // Run one published result at a time, so the page stays alive while it works.
  const done = [];
  let i = 0;
  const run = () => {
    if (!screen.isConnected) return;
    if (i >= CHECKS.length) {
      const { pass, fail } = tally(done);
      count.textContent = fail ? `${pass} checks pass, ${fail} do not` : `All ${pass} checks pass`;
      count.classList.toggle("bad", !!fail);
      return;
    }
    const group = CHECKS[i++];
    const card = el("div", { class: "ccard" },
      el("h3", {}, group.title),
      el("p", { class: "csrc" }, group.source),
      el("p", { class: "cwhy" }, group.why),
      el("div", { class: "crows" }, el("div", { class: "crow note" }, el("div", { class: "cmark" }, "·"), el("div", { class: "cname" }, "working…"))));
    list.append(card);
    count.textContent = `running ${i} of ${CHECKS.length}…`;
    requestAnimationFrame(() => setTimeout(() => {
      let rows;
      try { rows = group.run(DATA.data); }
      catch (e) { rows = [{ name: "this check could not run", got: String(e.message || e), want: "", ok: false }]; }
      done.push({ group, rows });
      card.lastChild.replaceChildren(...rows.map(rowEl));
      run();
    }, 0));
  };
  run();
}
