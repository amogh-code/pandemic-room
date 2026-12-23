// Every claim this room makes about how an outbreak behaves is checked here against a number
// somebody else published. The same file runs in the browser (the "Check the model" screen) and
// on the command line (node test/engine.test.mjs), so what you see on screen is what is tested.
import { makeTown, makeWorld } from "./world.js";
import { drawVirus, levin } from "./viruses.js";
import { createOutbreak, seedOutbreak, step, currentR, MEASURES } from "./engine.js";
import { gammaCdf, spectral, negBinQ, poissonQ, normalCdf, daily, discrSI, estimateR } from "./maths.js";

const near = (name, got, want, tol, shown = null) => ({
  name, got: shown ?? (+got).toPrecision(4), want: `${want} ± ${tol}`,
  ok: Math.abs(got - want) <= tol, value: +got, target: +want, tol
});
const yes = (name, ok, got, want) => ({ name, got, want, ok });
const note = (name, got) => ({ name, got, want: "", ok: null });

/** Each group is one published result, and the rows under it are what this engine gives. */
export const CHECKS = [
  {
    id: "final",
    title: "How many people catch it in the end",
    source: "Kermack and McKendrick, Proceedings of the Royal Society A, 1927",
    why: "The oldest result in the subject: the share who end up infected solves 1 − z = e^(−R₀z). Nothing about the map, the ages or the measures should break it.",
    run(data) {
      const out = [];
      for (const R0 of [1.5, 2.5, 3.5]) {
        let z = 0.5;
        for (let i = 0; i < 400; i++) z = 1 - Math.exp(-R0 * z);
        const w = makeTown(2e6), v = { ...drawVirus(1, "corona"), R0, k: 1e9, variantDay: Infinity };
        const st = createOutbreak(w, v, { seed: 11 });
        seedOutbreak(st, 400);
        for (let d = 0; d < 900; d++) step(st);
        out.push(near(`share infected at R₀ ${R0}`, st.tally.infections / 2e6, z.toFixed(3), 0.015));
      }
      return out;
    }
  },
  {
    id: "growth",
    title: "How fast it grows, and what that says about R",
    source: "Wallinga and Lipsitch, Proceedings of the Royal Society B, 2007",
    why: "Given how long it takes one case to pass it on, the rate the curve climbs fixes R exactly. Run the engine at R₀ 2.5, read the climb, and the sum should give 2.5 back.",
    run() {
      const w = makeTown(4e7), v = { ...drawVirus(2, "corona"), R0: 2.5, k: 1e9, variantDay: Infinity };
      const st = createOutbreak(w, v, { seed: 3 });
      seedOutbreak(st, 2000);
      const h = [];
      for (let d = 0; d < 60; d++) h.push(step(st).infections);
      const r = Math.log(h[40] / h[25]) / 15;
      let m = 0;
      for (let d = 1; d < st.gi.length; d++) m += st.gi[d] * Math.exp(-r * d);
      return [
        near("R read back from the climb", 1 / m, 2.5, 0.07),
        near("days for cases to double", Math.log(2) / r, 4.6, 0.9)
      ];
    }
  },
  {
    id: "luck",
    title: "How often one case comes to nothing",
    source: "Lloyd-Smith, Schreiber, Kopp and Getz, Nature, 2005",
    why: "A few people do most of the spreading, so most arrivals fizzle out even when R is above one. For SARS (R 1.63, k 0.16) the published chance of extinction is about 85%. Here, 600 arrivals, one at a time.",
    run() {
      let outTotal = 0; const n = 600;
      for (let i = 0; i < n; i++) {
        const w = makeTown(3e5), v = { ...drawVirus(5, "sars"), R0: 1.63, k: 0.16, variantDay: Infinity };
        const st = createOutbreak(w, v, { seed: 1000 + i });
        seedOutbreak(st, 1);
        for (let d = 0; d < 120 && st.tally.infections < 150; d++) step(st);
        if (st.tally.infections < 20) outTotal++;
      }
      return [near("share of single cases that go out on their own", outTotal / n, 0.85, 0.1)];
    }
  },
  {
    id: "isolate",
    title: "When finding and isolating cases is enough on its own",
    source: "Fraser, Riley, Anderson and Ferguson, PNAS, 2004",
    why: "Isolation alone can stop an outbreak only when the share of spreading that happens before symptoms is under 1/R₀. SARS passes that test. A 2019-like coronavirus does not, which is why 2020 went the way it did.",
    run() {
      const out = [];
      for (const [kind, want] of [["sars", true], ["corona", false]]) {
        const st = createOutbreak(makeTown(1e6), drawVirus(9, kind), { seed: 4 });
        st.testing = 0.95; st.tracing = 0;
        const r = currentR(st);
        out.push(yes(`${kind === "sars" ? "a SARS-like virus" : "a 2019-like coronavirus"}, almost every case isolated`,
          (r < 1) === want, `R = ${r.toFixed(2)}`, want ? "under 1" : "still above 1"));
      }
      return out;
    }
  },
  {
    id: "measures",
    title: "How much each measure actually cut spread",
    source: "Brauner et al., Science, 2021",
    why: "They worked backwards from cases and deaths in 41 countries to how much each measure cut R. These are their numbers, against what the switches in this room do.",
    run(data) {
      const w = makeWorld(data, "GBR"), st = createOutbreak(w, drawVirus(1, "corona"), { seed: 2 });
      const base = currentR(st), want = { schools: 0.38, gather: 0.42, shops: 0.27 };
      const out = [];
      for (const k of ["schools", "gather", "shops"]) {
        st.policy = Object.fromEntries(Object.keys(MEASURES).map(x => [x, false]));
        st.policy[k] = true;
        out.push(near(MEASURES[k].label.toLowerCase() + " cuts spread by", 1 - currentR(st) / base, want[k], 0.16));
      }
      st.policy = Object.fromEntries(Object.keys(MEASURES).map(x => [x, true]));
      out.push(near("every switch at once cuts spread by", 1 - currentR(st) / base, 0.77, 0.12));
      return out;
    }
  },
  {
    id: "report9",
    title: "Britain, if nobody had done anything",
    source: "Ferguson et al., Imperial College COVID-19 Response Team, Report 9, 16 March 2020",
    why: "The report that changed policy in Britain and the United States: 81% of the country infected and about 510,000 deaths with no measures at all. Report 9 assumed people differ little in how much they mix, so this check turns that assumption on too.",
    run(data) {
      const w0 = makeWorld(data, "GBR"), scale = 66.8e6 / w0.N;
      const w = { ...w0, N: 66.8e6, pop: w0.pop.map(x => x * scale), statePop: w0.statePop.map(x => x * scale), beds: w0.beds.map(x => x * 2) };
      const v = { ...drawVirus(1, "corona"), R0: 2.4, ifr: levin, suscept: () => 1, variantDay: Infinity };
      const st = createOutbreak(w, v, { seed: 21, variation: 0 });
      seedOutbreak(st, 600);
      for (let d = 0; d < 420; d++) step(st);
      return [
        near("share of Britain infected", st.tally.infections / 66.8e6, 0.81, 0.07),
        near("deaths, in thousands", st.tally.deaths / 1000, 510, 170)
      ];
    }
  },
  {
    id: "india",
    title: "India through 2020, against the blood surveys",
    source: "ICMR national serosurveys, rounds 1 to 3 (Murhekar et al., 2020–21)",
    why: "Testing blood for antibodies says how many people really had it, not how many were counted. The third round found 24.1% by January 2021, about 27 infections for every case reported. This run uses India's real course: a hard lockdown from day 55, eased from day 120.",
    run(data) {
      const w = makeWorld(data, "IND");
      const v = { ...drawVirus(1, "corona"), R0: 2.4, variantDay: Infinity };
      const st = createOutbreak(w, v, { seed: 31 });
      st.testing = 0.25; st.tracing = 0.2;
      seedOutbreak(st, 30);
      for (let d = 0; d < 330; d++) {
        if (d === 55) { st.policy.stayHome = st.policy.schools = st.policy.travel = st.policy.masks = true; }
        if (d === 120) { st.policy.stayHome = false; st.policy.shops = true; }
        if (d === 175) { st.policy.shops = false; st.policy.travel = false; st.policy.gather = true; }
        step(st);
      }
      const ratio = st.tally.infections / Math.max(1, st.tally.cases);
      return [
        near("share of India infected by January 2021", st.tally.infections / w.N, 0.241, 0.08),
        note("infections for every case reported", `${ratio.toFixed(0)} (the surveys found 27)`)
      ];
    }
  },
  {
    id: "epiestim",
    title: "Reading R off a case curve",
    source: "Cori, Ferguson, Fraser and Cauchemez, American Journal of Epidemiology, 2013 (the EpiEstim package)",
    why: "Health agencies read R from case counts with this method. Same school flu outbreak, same serial interval, same window: the numbers printed in the package's own documentation should come back digit for digit.",
    run() {
      const I = [1, 1, 0, 2, 5, 3, 3, 3, 6, 2, 5, 9, 13, 12, 13, 11, 12, 6, 6, 6, 3, 1, 0, 2, 0, 0, 0, 0, 2, 0, 2, 0];
      const got = estimateR(I, discrSI(30, 2.6, 1.5), { window: 7 });
      const want = [1.735798, 1.749168, 1.537058, 1.431839, 1.422725, 1.635373];
      const out = want.map((v, i) => near(`R on day ${got[i].day + 1}`, got[i].mean, v, 0.002));
      out.push(near("the lower end of its range", got[0].lo, 1.028744, 0.004));
      out.push(near("the upper end of its range", got[0].hi, 2.624781, 0.01));
      return out;
    }
  },
  {
    id: "maths",
    title: "The arithmetic underneath",
    source: "standard results",
    why: "The distributions and the eigenvalue the engine leans on, checked against their textbook values.",
    run() {
      const w = daily(x => gammaCdf(x, 5, 2), 20);
      return [
        near("negative binomial becomes Poisson when luck stops mattering", negBinQ(0.5, 10, 1e9), poissonQ(0.5, 10), 0.5),
        near("normal distribution at 1.96", normalCdf(1.96), 0.975, 0.0005),
        near("gamma distribution", gammaCdf(6.5, 6.5, 4), 0.57, 0.03),
        near("the daily shares add to one", w.reduce((a, b) => a + b, 0), 1, 1e-9),
        near("largest eigenvalue of [[2,1],[1,2]]", spectral(new Float64Array([2, 1, 1, 2]), 2), 3, 1e-9)
      ];
    }
  }
];

/** Runs every group, handing each result back as it arrives. */
export function runChecks(data, onGroup) {
  const all = [];
  for (const group of CHECKS) {
    const rows = group.run(data);
    all.push({ group, rows });
    onGroup?.(group, rows);
  }
  return all;
}

export const tally = all => {
  let pass = 0, fail = 0;
  for (const { rows } of all) for (const r of rows) if (r.ok === true) pass++; else if (r.ok === false) fail++;
  return { pass, fail };
};
