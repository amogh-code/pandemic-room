// Turns the data file into the arrays the engine runs on.
import { spectral } from "./maths.js";

export const SETTINGS = ["home", "work", "school", "others"];

/** How much one contact in each place carries the virus onward, relative to a contact outside.
 *  A household contact is close and long, but it is the same few people every day: once they are
 *  infected or immune, the rest of those contacts are spent on nobody. Household models since
 *  Ball (1986) show this saturation, so home contacts count for less than their number suggests. */
export const INTENSITY = { home: 0.5, work: 1, school: 1, others: 1 };

/** Hospital beds by state: Kapoor et al. 2020 (CDDEP). Ladakh is inside the Jammu and Kashmir figure. */
const BEDS = { "Lakshadweep": 426, "Dadra and Nagar Haveli and Daman and Diu": 2191, "Andaman and Nicobar Islands": 1294, "Manipur": 1790, "Sikkim": 1952, "Mizoram": 2496, "Nagaland": 2561, "Arunachal Pradesh": 2624, "Goa": 4584, "Tripura": 4667, "Puducherry": 5172, "Meghalaya": 5244, "Chandigarh": 5631, "Jammu and Kashmir": 7795, "Ladakh": 200, "Himachal Pradesh": 16040, "Chhattisgarh": 17430, "Uttarakhand": 23843, "Assam": 24178, "Odisha": 25650, "Jharkhand": 26496, "Bihar": 30857, "Haryana": 36141, "Delhi": 39455, "Punjab": 60997, "Gujarat": 64862, "Madhya Pradesh": 64939, "Andhra Pradesh": 83230, "Rajasthan": 93176, "Kerala": 99227, "Telangana": 99919, "West Bengal": 113535, "Tamil Nadu": 155375, "Maharashtra": 231739, "Karnataka": 262109, "Uttar Pradesh": 281402 };

/** Airports where a new virus can land, with a rough share of international arrivals. */
export const GATES = [["Delhi", "New Delhi", 0.28], ["Mumbai", "Mumbai", 0.22], ["Chennai", "Chennai", 0.1], ["Kochi", "Ernakulam", 0.09], ["Bengaluru", "Bengaluru Urban", 0.09], ["Hyderabad", "Hyderabad", 0.08], ["Kolkata", "Kolkata", 0.06], ["Ahmedabad", "Ahmedabad", 0.05], ["Kozhikode", "Kozhikode", 0.03]];

const weighted = (age5, lo, hi, f) => {
  let n = 0, s = 0;
  for (let i = 0; i < age5.length; i++) if (i * 5 >= lo && i * 5 < hi) { n += age5[i]; s += age5[i] * f(i * 5 + 2.5); }
  return s / n;
};

export function makeWorld(data, country = "IND") {
  const d = data.districts, P = d.pop.length, A = data.groups.length;
  const age5 = data.age5[country], ageShare = Float64Array.from(data.groups, ([lo, hi]) => age5.reduce((s, x, i) => s + (i * 5 >= lo && i * 5 < hi ? x : 0), 0));
  const C = SETTINGS.map(s => Float64Array.from(data.contacts[country][s].flat(), x => x * INTENSITY[s]));
  const pop = Float64Array.from(d.pop), N = pop.reduce((a, b) => a + b, 0);
  // Crowding: people in dense places meet more people. Exponent is small and checked against the serosurveys.
  const crowd = Float64Array.from(d.density, x => Math.min(1.35, Math.max(0.72, (x / 5200) ** 0.09)));
  const mean = crowd.reduce((s, x, p) => s + x * pop[p], 0) / N;
  for (let p = 0; p < P; p++) crowd[p] /= mean;
  // Short trips: a gravity law with the exponents and 82 km range of Balcan et al. 2009.
  const near = [], km = 1 / data.scale;
  for (let p = 0; p < P; p++) {
    const w = [];
    for (let q = 0; q < P; q++) if (q !== p) {
      const r = Math.hypot(d.x[p] - d.x[q], d.y[p] - d.y[q]) * km;
      if (r < 420) w.push([q, pop[q] ** 0.64 * Math.exp(-r / 82)]);
    }
    w.sort((a, b) => b[1] - a[1]); w.length = Math.min(w.length, 14);
    const s = w.reduce((t, x) => t + x[1], 0) || 1;
    near.push(w.map(([q, x]) => [q, x / s]));
  }
  const K = Math.max(...near.map(w => w.length)), nearId = new Int32Array(P * K).fill(-1), nearW = new Float64Array(P * K);
  near.forEach((w, p) => w.forEach(([q, x], i) => { nearId[p * K + i] = q; nearW[p * K + i] = x; }));
  // Long trips by rail and air run between cities, whatever the distance.
  const pull = Float64Array.from(pop, (n, p) => n * Math.min(6, (d.density[p] / 5200)) ** 0.9), pullSum = pull.reduce((a, b) => a + b, 0);
  const farOut = Float64Array.from(d.density, x => 0.004 * Math.min(3, (x / 5200) ** 0.5));
  const S = data.states.length, state = Int32Array.from(d.state), statePop = new Float64Array(S);
  for (let p = 0; p < P; p++) statePop[state[p]] += pop[p];
  return {
    P, A, S, N, pop, ageShare, age5, groups: data.groups, C, crowd, nearId, nearW, K, near: 0.03, farOut, pull: pull.map(x => x / pullSum), state, statePop,
    beds: Float64Array.from(data.states, s => BEDS[s] ?? 0), names: d.name, stateNames: data.states, variation: 0.8,
    gates: GATES.map(([city, dist, w]) => ({ city, p: d.name.indexOf(dist), w })).filter(g => g.p >= 0),
    byAge: f => Float64Array.from(data.groups, ([lo, hi]) => weighted(age5, lo, hi, f))
  };
}

/** One well-mixed city with real age groups and real contact patterns, but no map:
 *  used by the training shifts where age is the whole point. */
export function makeCity(data, people, beds = Infinity, country = "IND") {
  const A = data.groups.length, one = new Float64Array([1]);
  const age5 = data.age5[country];
  const ageShare = Float64Array.from(data.groups, ([lo, hi]) => age5.reduce((s, x, i) => s + (i * 5 >= lo && i * 5 < hi ? x : 0), 0));
  const C = SETTINGS.map(s => Float64Array.from(data.contacts[country][s].flat(), x => x * INTENSITY[s]));
  return {
    P: 1, A, S: 1, N: people, pop: new Float64Array([people]), ageShare, age5, groups: data.groups, C,
    crowd: one, nearId: new Int32Array([-1]), nearW: new Float64Array(1), K: 1, near: 0, farOut: new Float64Array(1),
    pull: one, state: new Int32Array(1), statePop: new Float64Array([people]), beds: new Float64Array([beds]),
    names: ["City"], stateNames: ["City"], gates: [{ city: "City", p: 0, w: 1 }],
    byAge: f => Float64Array.from(data.groups, ([lo, hi]) => weighted(age5, lo, hi, f))
  };
}

/** One well-mixed town: the textbook case, used by the training shifts and the checks. */
export function makeTown(people, beds = Infinity) {
  const one = new Float64Array([1]);
  return {
    P: 1, A: 1, S: 1, N: people, pop: new Float64Array([people]), ageShare: one, age5: [1], groups: [[0, 101]], C: [new Float64Array([0.25 * INTENSITY.home]), new Float64Array([0.25]), new Float64Array([0.2]), new Float64Array([0.3])],
    crowd: one, nearId: new Int32Array([-1]), nearW: new Float64Array(1), K: 1, near: 0, farOut: new Float64Array(1), pull: one, state: new Int32Array(1), statePop: new Float64Array([people]),
    beds: new Float64Array([beds]), names: ["Town"], stateNames: ["Town"], gates: [{ city: "Town", p: 0, w: 1 }], byAge: f => new Float64Array([f(35)])
  };
}

/** Next-generation matrix for setting multipliers m: who infects whom, over one whole infection. */
export function nextGen(world, suscept, m = [1, 1, 1, 1]) {
  const { A, C, ageShare: n } = world, M = new Float64Array(A * A);
  for (let i = 0; i < A; i++) for (let j = 0; j < A; j++) for (let s = 0; s < 4; s++) M[i * A + j] += m[s] * suscept[i] * C[s][i * A + j] * n[i] / n[j];
  return M;
}
export const growthOf = (world, suscept, m) => spectral(nextGen(world, suscept, m), world.A);
