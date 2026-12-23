// Memos that arrive on the desk. Each is a picture, a line or two, and sometimes a choice.
// They fire when the thing they explain is actually happening in front of you.
import { el, svg, drawDoubling, drawTree, drawFlatten } from "./ui.js";
import { sized, fmt, fmtFull } from "./render.js";
import { currentR, MEASURES } from "./engine.js";

const say = (...p) => p;

export const LESSONS = [
  {
    id: "start", when: g => g.st.day === 1,
    title: () => "Nobody has noticed yet",
    draw: (cv, g) => drawDoubling(cv, 0, g.doubling),
    text: g => say(`A new illness arrived at ${g.gateCity}. Fourteen people have it. Nothing shows on any report.`,
      "You are in the chair. Your map will always be behind the virus."),
    choices: [{ label: "Begin", do: () => {} }]
  },
  {
    id: "doubling", when: g => g.st.tally.infections > 2000 && g.st.day > 10,
    title: () => "Small numbers, briefly",
    draw: (cv, g) => drawDoubling(cv, 30, g.doubling),
    text: g => say(`It is doubling about every ${g.doubling.toFixed(1)} days. Each dot above is a thousand people.`,
      `Left alone for a month, the ${fmt(g.st.tally.infections)} infections today become ${fmt(g.st.tally.infections * 2 ** (30 / g.doubling))}.`),
    source: "People reliably underestimate this: Lammers, Crusius and Gast, PNAS 2020.",
    choices: [{ label: "Understood", do: () => {} }]
  },
  {
    id: "blind", when: g => g.st.tally.cases > 25,
    title: () => "The paper is behind",
    draw: (cv, g) => {
      const { g: c, w, h } = sized(cv);
      c.fillStyle = "#f3ecdb"; c.fillRect(0, 0, w, h);
      const lag = g.lagDays(), n = 44;
      const curve = (off, colour, dash) => {
        c.strokeStyle = colour; c.lineWidth = 2; c.setLineDash(dash); c.beginPath();
        for (let i = 0; i < n; i++) { const v = Math.exp((i - off) / 7) / Math.exp(n / 7); const x = 14 + i / (n - 1) * (w - 28), y = h - 16 - v * (h - 32); i ? c.lineTo(x, y) : c.moveTo(x, y); }
        c.stroke(); c.setLineDash([]);
      };
      curve(0, "#c4362a", [5, 4]); curve(lag, "#1d231f", []);
      c.fillStyle = "#1d231f10"; c.fillRect(w - 28 - lag / n * (w - 28), 10, lag / n * (w - 28), h - 26);
      c.fillStyle = "#5c6a60"; c.font = `600 ${Math.round(h / 12)}px ${getComputedStyle(document.body).fontFamily}`;
      c.fillText("what is happening", 16, 20); c.fillStyle = "#1d231f"; c.fillText("what you are told", 16, 20 + h / 10);
    },
    text: g => say(`Someone catches it, feels ill days later, is tested later still. Your figures are about ${g.lagDays()} days old.`,
      "Testing harder shortens that gap. It is the only thing that does."),
    choices: [
      { label: "Test much harder", do: g => { g.setDial("testing", 0.6); } },
      { label: "Leave testing as it is", do: () => {}, sec: true }
    ]
  },
  {
    id: "R", when: g => g.rEstimate() && g.st.tally.cases > 300,
    title: () => "One person, then how many",
    draw: (cv, g) => drawTree(cv, Math.max(1, g.rEstimate().mean), g.st.virus.k, g.st.day),
    text: g => {
      const r = g.rEstimate();
      return say(`Each person with it is passing it to about ${r.mean.toFixed(1)} others. The paper cannot pin it down better than ${r.lo.toFixed(1)} to ${r.hi.toFixed(1)}.`,
        "Below one, the outbreak shrinks. Above one, it grows. Everything you do is aimed at that one number.");
    },
    source: "Estimated the way health agencies did it: Cori et al., American Journal of Epidemiology 2013.",
    choices: [{ label: "Understood", do: () => {} }]
  },
  {
    id: "flatten", when: g => g.bedLoad() > 0.45,
    title: () => "The line that cannot move",
    draw: (cv, g) => drawFlatten(cv, Math.min(0.6, 1 - currentR(g.st) / g.st.R0)),
    text: g => say(`Hospitals in the worst state are ${Math.round(g.bedLoad() * 100)}% full of this illness alone. Beds cannot be conjured.`,
      "Slowing the spread does not save everyone. It spreads the same illness over more weeks, so there is a bed when it is your turn."),
    source: "Where hospitals were overwhelmed, the same patient was far likelier to die: Kadri et al., Annals of Internal Medicine 2021.",
    choices: [{ label: "Understood", do: () => {} }]
  },
  {
    id: "tired", when: g => g.st.fatigue > 0.45,
    title: () => "People are tired",
    draw: (cv, g) => {
      const { g: c, w, h } = sized(cv);
      c.fillStyle = "#f3ecdb"; c.fillRect(0, 0, w, h);
      for (let i = 0; i < 30; i++) {
        const x = 16 + i / 29 * (w - 32), drop = i / 29 * g.st.fatigue;
        c.fillStyle = `rgba(29,35,31,${1 - drop})`;
        c.beginPath(); c.arc(x, h / 2 + drop * h / 4, 5 - drop * 2, 0, 7); c.fill();
      }
      c.fillStyle = "#5c6a60"; c.font = `600 ${Math.round(h / 11)}px ${getComputedStyle(document.body).fontFamily}`;
      c.fillText("week 1", 14, h - 10); c.textAlign = "right"; c.fillText("now", w - 14, h - 10); c.textAlign = "left";
    },
    text: g => say("The rules are the same. What people do with them is not. Your measures are losing about a third of their bite.",
      "Easing something on purpose buys back willingness for later."),
    source: "Adherence fell almost everywhere as months passed: Petherick et al., Nature Human Behaviour 2021.",
    choices: [{ label: "Understood", do: () => {} }]
  },
  {
    id: "vaccine", when: g => g.st.day >= g.st.vaccineDay && !g.st.vaccineChosen,
    title: () => "Doses, and not enough of them",
    draw: (cv, g) => {
      const { g: c, w, h } = sized(cv);
      c.fillStyle = "#f3ecdb"; c.fillRect(0, 0, w, h);
      const bars = [["65 and over", 0.92, "#c4362a"], ["25 to 55", 0.38, "#2f6ea8"]];
      bars.forEach(([lab, v, col], i) => {
        const y = 18 + i * (h - 30) / 2;
        c.fillStyle = "#cdbfa8"; c.fillRect(90, y, w - 110, 16);
        c.fillStyle = col; c.fillRect(90, y, (w - 110) * v, 16);
        c.fillStyle = "#1d231f"; c.font = `600 ${Math.round(h / 13)}px ${getComputedStyle(document.body).fontFamily}`;
        c.fillText(lab, 10, y + 13);
      });
      c.fillStyle = "#5c6a60"; c.font = `${Math.round(h / 14)}px ${getComputedStyle(document.body).fontFamily}`;
      c.fillText("share of this illness's deaths  /  share of its spreading", 10, h - 6);
    },
    text: () => say("The old die of it. The middle-aged spread it. There are not enough doses for both.",
      "Give them to the old and you save more lives now. Give them to the spreaders and you can stop the outbreak sooner, if it is moving slowly enough."),
    source: "Bubar et al., Science 2021, found the old first saves more lives whenever spread is fast.",
    choices: [
      { label: "Oldest first", do: g => { g.st.vaccinePlan = "old"; g.st.vaccineChosen = 1; } },
      { label: "Spreaders first", do: g => { g.st.vaccinePlan = "spreaders"; g.st.vaccineChosen = 1; }, sec: true },
      { label: "Worst places first", do: g => { g.st.vaccinePlan = "hot"; g.st.vaccineChosen = 1; }, sec: true }
    ]
  },
  {
    id: "variant", when: g => g.st.variantOn && !g.seen.has("variant"),
    title: () => "It has changed",
    draw: (cv) => drawTree(cv, 3, 1e9, 9),
    text: () => say("A version that spreads half again as fast is now the common one. Every number you had is out of date.",
      "What was just holding will not hold."),
    choices: [{ label: "Understood", do: () => {} }]
  },
  {
    id: "herd", when: g => g.everShare() > 0.35,
    title: () => "Running out of people",
    draw: (cv, g) => {
      const { g: c, w, h } = sized(cv);
      c.fillStyle = "#f3ecdb"; c.fillRect(0, 0, w, h);
      const n = 180, lit = Math.round(g.everShare() * n), cols = 20;
      for (let i = 0; i < n; i++) {
        const x = 16 + (i % cols) * (w - 32) / cols, y = 16 + ((i / cols) | 0) * (h - 32) / (n / cols);
        c.fillStyle = i < lit ? "#a2b9c9" : "#9db3a6";
        c.beginPath(); c.arc(x, y, 4, 0, 7); c.fill();
      }
      c.fillStyle = "#1d231f"; c.font = `700 ${Math.round(h / 9)}px ${getComputedStyle(document.body).fontFamily}`;
      c.textAlign = "right"; c.fillText(Math.round(g.everShare() * 100) + "% already had it", w - 14, h - 10); c.textAlign = "left";
    },
    text: g => say(`About ${Math.round(g.everShare() * 100)} in every 100 people have had it. Each new case now meets fewer people it can pass to.`,
      "This is how an outbreak ends without anything being done. The price is counted in the graveyard, not in the ledger."),
    choices: [{ label: "Understood", do: () => {} }]
  }
];
