// The five kinds of virus a game can start with. Every number has a source in README.md.
import { dice, normalQ, clamp } from "./maths.js";

/** Death risk per infection (fraction) at a given age, piecewise log-linear through (age, percent) points. */
const curve = pts => age => {
  if (age <= pts[0][0]) return pts[0][1] / 100;
  for (let i = 1; i < pts.length; i++) if (age <= pts[i][0]) {
    const [a, x] = pts[i - 1], [b, y] = pts[i];
    return Math.exp(Math.log(x) + (Math.log(y) - Math.log(x)) * (age - a) / (b - a)) / 100;
  }
  return pts.at(-1)[1] / 100;
};
/** Levin et al. 2020: 0.002% at 10, 0.01% at 25, 0.4% at 55, 1.4% at 65, 4.6% at 75, 15% at 85. */
export const levin = age => Math.min(0.3, 10 ** (-3.27 + 0.0524 * age) / 100);
/** Ferguson et al. 2020 (Report 9), table 1. Hospital is per symptomatic case, critical per hospital case. */
const R9 = { ifr: [0.002, 0.006, 0.03, 0.08, 0.15, 0.6, 2.2, 5.1, 9.3], hosp: [0.1, 0.3, 1.2, 3.2, 4.9, 10.2, 16.6, 24.3, 27.3], crit: [5, 5, 5, 5, 6.3, 12.2, 27.4, 43.2, 70.9] };
const band = (k, age) => R9[k][Math.min(8, Math.floor(age / 10))] / 100;
export const report9 = { ifr: a => band("ifr", a), hosp: a => band("hosp", a) * 2 / 3, crit: a => band("crit", a) };

const one = () => 1;
export const VIRUSES = {
  corona: {
    name: "A coronavirus like 2019's", year: "2019", R0: 2.8, sprd: 0.08, k: 0.3,
    incubation: [5.5, 2.4], shift: 3.2, onsetTo: [3.7, 2.4], sympt: 0.67, asymRel: 0.5,
    ifr: levin, hosp: a => band("hosp", a) * 0.67, crit: a => band("crit", a),
    suscept: a => a < 20 ? 0.5 : 1, toHospital: [12, 5], toDeath: [23, 9], stay: 10, variant: true, tell: "It spreads for two days before anyone feels ill."
  },
  flu1918: {
    name: "A flu like 1918's", year: "1918", R0: 2.2, sprd: 0.07, k: 0.94,
    incubation: [1.7, 0.7], shift: 1, onsetTo: [2.3, 1.3], sympt: 0.67, asymRel: 0.5,
    // W-shaped: infants, young adults and the old. Halved for antibiotics and oxygen.
    ifr: curve([[1, 1.1], [5, 0.3], [11, 0.15], [20, 0.6], [30, 1.1], [42, 0.65], [58, 0.5], [70, 1.1], [85, 2.4]]),
    hosp: a => 4.2 * curve([[1, 1.1], [5, 0.3], [11, 0.15], [20, 0.6], [30, 1.1], [42, 0.65], [58, 0.5], [70, 1.1], [85, 2.4]])(a), crit: () => 0.3,
    suscept: one, toHospital: [5, 2], toDeath: [11, 4.5], stay: 8, tell: "It doubles every three days and kills the young."
  },
  flu2009: {
    name: "A mild flu like 2009's", year: "2009", R0: 1.5, sprd: 0.05, k: 1.5,
    incubation: [1.7, 0.7], shift: 1, onsetTo: [2.3, 1.3], sympt: 0.6, asymRel: 0.5,
    ifr: curve([[1, 0.02], [10, 0.006], [30, 0.018], [50, 0.03], [65, 0.03], [85, 0.06]]),
    hosp: curve([[1, 0.4], [10, 0.1], [30, 0.18], [50, 0.25], [85, 0.4]]), crit: () => 0.2,
    suscept: a => a < 20 ? 1.4 : a > 60 ? 0.35 : 1, toHospital: [5, 2], toDeath: [12, 5], stay: 5, tell: "It was mild all along. Doing little was right."
  },
  sars: {
    name: "A SARS like 2003's", year: "2003", R0: 2.9, sprd: 0.08, k: 0.16,
    incubation: [4.8, 2.6], shift: 0, onsetTo: [4.4, 2.5], sympt: 0.95, asymRel: 0.2,
    ifr: curve([[1, 0.5], [15, 1], [30, 5], [50, 13], [65, 35], [80, 50]]),
    hosp: curve([[1, 15], [15, 20], [30, 40], [50, 55], [80, 85]]), crit: () => 0.3,
    suscept: one, toHospital: [9, 3], toDeath: [26, 10], stay: 18, tell: "Nobody spreads it before feeling ill. Finding cases fast was enough."
  },
  novel: {
    name: "Something never seen before", year: "new", R0: 3, sprd: 0.18, k: 0.4,
    incubation: [4, 1.8], shift: 1.8, onsetTo: [3.2, 2], sympt: 0.75, asymRel: 0.5,
    ifr: curve([[1, 1.2], [6, 0.8], [14, 0.4], [25, 0.15], [45, 0.25], [65, 0.9], [85, 3]]),
    hosp: a => 5 * curve([[1, 1.2], [6, 0.8], [14, 0.4], [25, 0.15], [45, 0.25], [65, 0.9], [85, 3]])(a), crit: () => 0.25,
    suscept: a => a < 15 ? 1.3 : 1, toHospital: [8, 3], toDeath: [17, 6], stay: 9, tell: "It was hardest on small children."
  }
};
export const VIRUS_ORDER = ["corona", "flu1918", "sars", "flu2009", "novel"];

/** The virus for a seed: a kind, nudged a little so it can't be recognised by numbers alone. */
export function drawVirus(seed, kind) {
  const id = kind || VIRUS_ORDER[Math.floor(dice(seed, 1, 1) * 1.0 * VIRUS_ORDER.length)];
  const v = VIRUSES[id], z = i => clamp(normalQ(dice(seed, 2, i)), -1.7, 1.7);
  const sev = Math.exp(0.22 * z(2)), slow = Math.exp(0.07 * z(3));
  return {
    ...v, id, R0: v.R0 * Math.exp(v.sprd * z(1)), incubation: v.incubation.map(x => x * slow), onsetTo: v.onsetTo.map(x => x * slow), shift: v.shift * slow,
    ifr: a => Math.min(0.7, v.ifr(a) * sev), hosp: a => Math.min(0.95, v.hosp(a) * sev),
    variantDay: v.variant ? 170 + Math.floor(140 * dice(seed, 2, 9)) : Infinity
  };
}
