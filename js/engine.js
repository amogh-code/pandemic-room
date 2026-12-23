// The outbreak itself: one day at a time, on the renewal equation of Kermack and McKendrick (1927).
import { dice, negBinQ, poissonQ, gammaCdf, lognormalCdf, daily, spectral, clamp } from "./maths.js";
import { nextGen, SETTINGS } from "./world.js";

const GI_DAYS = 24, DELAY_DAYS = 60;

/** Everything the player can switch on, with how it changes the days ahead. */
export const MEASURES = {
  masks:    { label: "Masks indoors",        cost: 0.4, drop: { home: 0.02, work: 0.15, school: 0.15, others: 0.2 } },
  distance: { label: "Keep your distance",   cost: 1.2, drop: { home: 0, work: 0.2, school: 0.1, others: 0.4 } },
  schools:  { label: "Close the schools",    cost: 2.6, drop: { home: -0.15, work: 0.05, school: 0.95, others: 0 } },
  gather:   { label: "No big gatherings",    cost: 1.6, drop: { home: 0, work: 0.05, school: 0, others: 0.5 } },
  shops:    { label: "Shut what isn't vital",cost: 3.4, drop: { home: -0.1, work: 0.4, school: 0, others: 0.25 } },
  stayHome: { label: "Everybody stays home", cost: 7.0, drop: { home: -0.2, work: 0.75, school: 0.95, others: 0.75 } },
  travel:   { label: "Stop travel between districts", cost: 1.6, travel: 0.72 },
  shield:   { label: "Shield the over-65s",  cost: 1.1, shield: 0.55 }
};
export const MEASURE_ORDER = Object.keys(MEASURES);

const g2 = (p, [m, s]) => gammaCdf(p, m, s);

export function createOutbreak(world, virus, opts = {}) {
  const { P, A, N } = world, seed = opts.seed | 0;
  // People differ in how much they mix. The keenest mixers catch it first and stop passing it on,
  // so an outbreak runs out of fuel earlier than a model with everyone alike would say.
  // 0 is everyone alike (the textbook case). Around 1 matches India's antibody surveys.
  const variation = opts.variation ?? world.variation ?? 0;
  const st = {
    world, virus, seed, variation, day: 0, over: false,
    S: new Float64Array(P * A), newInf: new Float64Array(P * A * GI_DAYS), infT: 0,
    infected: new Float64Array(P), deaths: new Float64Array(P), everInf: new Float64Array(P),
    deathsAge: new Float64Array(A), infAge: new Float64Array(A),
    admitQ: new Float64Array(P * DELAY_DAYS), deathQ: new Float64Array(DELAY_DAYS * A), reportQ: new Float64Array(P * DELAY_DAYS),
    inHospital: new Float64Array(P), inCritical: 0, bedsUsed: new Float64Array(world.S),
    policy: Object.fromEntries(MEASURE_ORDER.map(k => [k, false])), policyAt: {},
    testing: 0, tracing: 0, vaccinePlan: "old", vaccinated: new Float64Array(P * A), vaccineDay: Infinity, dailyDoses: 0, care: 0,
    log: [], fatigue: 0, knownVirus: false, variantOn: false,
    tally: { infections: 0, deaths: 0, cases: 0, admissions: 0, turnedAway: 0, economy: 0, days: 0, peakHosp: 0, schoolDays: 0, homeDays: 0 }
  };
  for (let p = 0; p < P; p++) for (let a = 0; a < A; a++) st.S[p * A + a] = world.pop[p] * world.ageShare[a];
  st.popAge = Float64Array.from(st.S);

  // How infectious a person is on each day after they were infected.
  const giMean = virus.incubation[0] - virus.shift + virus.onsetTo[0];
  const giSd = Math.hypot(virus.incubation[1], virus.onsetTo[1]);
  st.gi = daily(x => gammaCdf(x, giMean, giSd), GI_DAYS - 1);
  st.giMean = giMean;
  // Share of spreading that happens before the spreader feels ill: the mass of the
  // infectiousness profile that falls in the `shift` days before symptoms start.
  st.presympt = gammaCdf(virus.shift, ...virus.onsetTo);
  st.toSymptom = daily(x => g2(x, virus.incubation), 28);
  st.toAdmit = daily(x => g2(x, virus.toHospital), DELAY_DAYS - 1);
  st.toDeath = daily(x => lognormalCdf(x, ...virus.toDeath), DELAY_DAYS - 1);

  st.suscept = world.byAge(virus.suscept);
  st.ifr = world.byAge(virus.ifr);
  st.pHosp = world.byAge(a => virus.hosp(a) * virus.sympt);
  st.pCrit = world.byAge(virus.crit);
  st.q = virus.R0 / spectral(nextGen(world, st.suscept), A);  // per-contact chance, set so R0 comes out right
  st.R0 = virus.R0;
  return st;
}

/** Contact multipliers for each setting under the current policy, plus travel and shielding. */
export function policyEffect(st) {
  const m = { home: 1, work: 1, school: 1, others: 1 };
  let travel = 1, shield = 0, cost = 0;
  for (const k of MEASURE_ORDER) if (st.policy[k]) {
    const M = MEASURES[k];
    cost += M.cost;
    for (const s in M.drop ?? {}) m[s] *= 1 - M.drop[s];
    if (M.travel) travel *= 1 - M.travel;
    if (M.shield) shield = Math.max(shield, M.shield);
  }
  // People tire: measures lose up to a third of their bite after months of them.
  const tired = 1 - 0.33 * st.fatigue;
  for (const s in m) m[s] = 1 - (1 - m[s]) * (s === "home" ? 1 : tired);
  // Seeing a measure announced, people cut other contacts on their own: Goolsbee and Syverson
  // 2020 found most of the drop in going out was voluntary, not ordered.
  const fear = Math.min(0.42, 0.085 * cost) * tired;
  m.work *= 1 - fear; m.others *= 1 - fear * 1.1;
  // Finding and isolating cases cuts the spread that happens after symptoms show;
  // tracing reaches some of the spread that happens before them.
  const found = st.testing;
  const cut = found * (1 - st.presympt) + found * st.tracing * st.presympt * 0.6;
  return { m: [m.home, m.work, m.school, m.others], travel, shield, cost, isolate: 1 - cut, found, fear };
}

/** Average new infections per infected person right now, counting immunity and policy. */
export function currentR(st) {
  const e = policyEffect(st), { world } = st, M = nextGen(world, st.suscept, e.m);
  let imm = 0;
  for (let p = 0; p < st.world.P; p++) imm += st.everInf[p];
  const left = (1 - imm / world.N) ** (1 + st.variation) - vaccinatedShare(st) * 0.7;
  return st.q * spectral(M, world.A) * e.isolate * Math.max(0, left) * (st.variantOn ? 1.5 : 1);
}
export const vaccinatedShare = st => st.vaccinated.reduce((a, b) => a + b, 0) / st.world.N;

/** Seed the first infections at the airports. */
export function seedOutbreak(st, people = 14) {
  const { world } = st;
  let left = people;
  world.gates.forEach((g, i) => {
    const n = i === world.gates.length - 1 ? left : Math.min(left, poissonQ(dice(st.seed, 3, i), people * g.w));
    left -= n;
    for (let k = 0; k < n; k++) {
      const a = pickAge(st, dice(st.seed, 4, i * 97 + k), 18, 60);
      infect(st, g.p, a, 1, 0);
    }
  });
}
function pickAge(st, u, lo = 0, hi = 101) {
  const { groups, ageShare } = st.world;
  let tot = 0;
  for (let a = 0; a < groups.length; a++) if (groups[a][0] >= lo && groups[a][1] <= hi + 1) tot += ageShare[a];
  let r = u * tot;
  for (let a = 0; a < groups.length; a++) if (groups[a][0] >= lo && groups[a][1] <= hi + 1) { r -= ageShare[a]; if (r <= 0) return a; }
  return groups.length - 1;
}

function infect(st, p, a, n, slot) {
  const i = p * st.world.A + a;
  n = Math.min(n, st.S[i]);
  if (n <= 0) return;
  st.S[i] -= n;
  st.newInf[(st.infT % GI_DAYS) * st.world.P * st.world.A + i] += n;
  st.everInf[p] += n;
  st.infAge[a] += n;
  st.tally.infections += n;
  // Who will need a bed, and who will die, worked out now and queued for the right day.
  const vac = 1 - 0.85 * (st.vaccinated[i] / Math.max(1, st.popAge[i]));
  const e = policyEffect(st);
  const shieldAge = st.world.groups[a][0] >= 65 ? 1 - e.shield * 0.45 : 1;
  const hosp = n * st.pHosp[a] * vac * shieldAge;
  const die = n * st.ifr[a] * vac * shieldAge;
  for (let d = 1; d < DELAY_DAYS; d++) {
    if (st.toAdmit[d]) st.admitQ[p * DELAY_DAYS + (st.day + d) % DELAY_DAYS] += hosp * st.toAdmit[d];
    if (st.toDeath[d]) st.deathQ[((st.day + d) % DELAY_DAYS) * st.world.A + a] += die * st.toDeath[d];
  }
  // Reporting: only a share of infections is ever found, and only days later.
  // Even hard-working testing finds a minority of infections: India reported about one case for
  // every 27 infections in 2020 (ICMR serosurveys), which is testing at roughly a quarter strength.
  const detect = clamp(0.02 + 0.5 * st.testing ** 2, 0.015, 0.6) * st.virus.sympt;
  for (let d = 1; d < 28; d++) {
    const lag = Math.max(1, Math.round(d + 2.5 - 1.6 * st.testing));
    st.reportQ[p * DELAY_DAYS + (st.day + lag) % DELAY_DAYS] += n * detect * st.toSymptom[d];
  }
}

/** One day. Returns what the player's dashboards see. */
export function step(st) {
  const { world, P, A } = { ...st, P: st.world.P, A: st.world.A };
  const e = policyEffect(st);
  st.day++;
  if (st.day >= st.virus.variantDay) st.variantOn = true;
  const variant = st.variantOn ? 1.5 : 1;

  // 1. infectious pressure each district puts out today
  const press = new Float64Array(P * A);
  for (let d = 1; d < GI_DAYS; d++) {
    const w = st.gi[d];
    if (!w) continue;
    const row = ((st.infT - d + 2 * GI_DAYS) % GI_DAYS) * P * A;
    for (let i = 0; i < P * A; i++) press[i] += w * st.newInf[row + i];
  }
  // 2. trips mix it between districts
  const mixed = new Float64Array(P * A), farPool = new Float64Array(A);
  for (let p = 0; p < P; p++) {
    const far = world.farOut[p] * e.travel, nearF = world.near * e.travel;
    for (let a = 0; a < A; a++) {
      const v = press[p * A + a];
      mixed[p * A + a] += v * (1 - far - nearF);
      farPool[a] += v * far;
      for (let k = 0; k < world.K; k++) {
        const q = world.nearId[p * world.K + k];
        if (q < 0) break;
        mixed[q * A + a] += v * nearF * world.nearW[p * world.K + k];
      }
    }
  }
  for (let p = 0; p < P; p++) for (let a = 0; a < A; a++) mixed[p * A + a] += farPool[a] * world.pull[p];

  // 3. new infections
  const beta = st.q * e.isolate * variant;
  let todayInf = 0;
  for (let p = 0; p < P; p++) {
    let any = 0;
    for (let a = 0; a < A; a++) any += mixed[p * A + a];
    if (any <= 0) continue;
    for (let a = 0; a < A; a++) {
      let f = 0;
      for (let b = 0; b < A; b++) {
        let c = 0;
        for (let s = 0; s < 4; s++) c += e.m[s] * world.C[s][a * A + b];
        f += c * mixed[p * A + b] / st.popAge[p * A + b];
      }
      const shieldAge = world.groups[a][0] >= 65 ? 1 - e.shield * 0.6 : 1;
      const vacFrac = st.vaccinated[p * A + a] / Math.max(1, st.popAge[p * A + a]);
      const left = st.S[p * A + a] / st.popAge[p * A + a];
      const pool = st.variation ? st.S[p * A + a] * left ** st.variation : st.S[p * A + a];
      const mean = beta * world.crowd[p] * st.suscept[a] * f * pool * shieldAge * (1 - 0.8 * vacFrac);
      if (mean <= 0) continue;
      // Luck matters while numbers are small: a few people spread to many, or to nobody.
      const n = mean < 900 ? negBinQ(dice(st.seed, st.day * 1711 + p, a, 7), mean, Math.max(0.02, st.virus.k * any)) : mean;
      if (n > 0) { infect(st, p, a, n, 0); todayInf += Math.min(n, st.S[p * A + a] + n); }
    }
  }
  st.infT++;
  const slot = st.infT % GI_DAYS;
  st.newInf.fill(0, slot * P * A, (slot + 1) * P * A);

  // 4. hospitals, then deaths; a full hospital kills more people
  let admitted = 0, turned = 0;
  for (let p = 0; p < P; p++) {
    const a = st.admitQ[p * DELAY_DAYS + st.day % DELAY_DAYS];
    st.admitQ[p * DELAY_DAYS + st.day % DELAY_DAYS] = 0;
    admitted += a;
    st.inHospital[p] += a - st.inHospital[p] / st.virus.stay;
  }
  st.bedsUsed.fill(0);
  for (let p = 0; p < P; p++) st.bedsUsed[world.state[p]] += st.inHospital[p];
  let strain = 0, weight = 0;
  for (let s = 0; s < world.S; s++) {
    const free = world.beds[s] * (0.32 + 0.45 * st.care);
    const over = free > 0 ? Math.max(0, st.bedsUsed[s] / free - 1) : (st.bedsUsed[s] > 0 ? 1 : 0);
    strain += over * st.bedsUsed[s];
    weight += st.bedsUsed[s];
    if (over > 0) turned += Math.min(st.bedsUsed[s], st.bedsUsed[s] * over / (1 + over));
  }
  const overload = weight > 0 ? strain / weight : 0;
  // Kadri et al. 2021: at the worst surges the risk of dying roughly doubled.
  const extra = 1 + Math.min(1.0, overload * 0.9) - 0.22 * st.care;
  let died = 0;
  for (let a = 0; a < A; a++) {
    const d = st.deathQ[(st.day % DELAY_DAYS) * A + a] * extra;
    st.deathQ[(st.day % DELAY_DAYS) * A + a] = 0;
    st.deathsAge[a] += d; died += d;
  }
  st.tally.deaths += died;
  st.tally.admissions += admitted;
  st.tally.turnedAway += turned;
  let hosp = 0;
  for (let p = 0; p < P; p++) hosp += st.inHospital[p];
  st.tally.peakHosp = Math.max(st.tally.peakHosp, hosp);

  // 5. what gets reported, days late
  let cases = 0;
  for (let p = 0; p < P; p++) { cases += st.reportQ[p * DELAY_DAYS + st.day % DELAY_DAYS]; st.reportQ[p * DELAY_DAYS + st.day % DELAY_DAYS] = 0; }
  st.tally.cases += cases;

  // 6. vaccination, costs, weariness
  if (st.day >= st.vaccineDay && st.dailyDoses > 0) vaccinate(st);
  st.tally.economy += e.cost;
  st.tally.days++;
  if (st.policy.schools || st.policy.stayHome) st.tally.schoolDays++;
  if (st.policy.stayHome) st.tally.homeDays++;
  const heavy = e.cost > 2.5 ? 1 : e.cost > 0.5 ? 0.45 : 0;
  st.fatigue = clamp(st.fatigue + (heavy ? 0.009 * heavy : -0.012), 0, 1);

  const out = { day: st.day, infections: todayInf, cases, deaths: died, admitted, hosp, overload, turned, cost: e.cost, R: currentR(st) };
  st.log.push(out);
  return out;
}

/** Give out today's doses by the chosen rule. */
function vaccinate(st) {
  const { world, P, A } = { ...st, P: st.world.P, A: st.world.A };
  let doses = st.dailyDoses;
  const order = st.vaccinePlan === "old" ? [7, 6, 5, 4, 3, 2, 1, 0] : st.vaccinePlan === "spreaders" ? [3, 2, 4, 1, 5, 6, 7, 0] : null;
  const give = (p, a, n) => { const i = p * A + a; const room = st.popAge[i] * 0.85 - st.vaccinated[i]; const g = Math.max(0, Math.min(n, room)); st.vaccinated[i] += g; return g; };
  if (order) {
    for (const a of order) {
      let want = 0;
      for (let p = 0; p < P; p++) want += Math.max(0, st.popAge[p * A + a] * 0.85 - st.vaccinated[p * A + a]);
      if (want <= 0) continue;
      const use = Math.min(doses, want);
      for (let p = 0; p < P; p++) give(p, a, use * st.popAge[p * A + a] / Math.max(1, want) * (st.popAge[p * A + a] ? 1 : 0));
      doses -= use;
      if (doses <= 0) break;
    }
  } else { // wherever the outbreak is worst
    let hot = 0;
    for (let p = 0; p < P; p++) hot += st.inHospital[p] + 1;
    for (let p = 0; p < P; p++) { const sh = (st.inHospital[p] + 1) / hot; for (let a = A - 1; a >= 0; a--) give(p, a, doses * sh * world.ageShare[a]); }
  }
}

/** True infections that the player can never see directly, for the inquiry at the end. */
export const truth = st => ({ infected: st.tally.infections, share: st.tally.infections / st.world.N, deaths: st.tally.deaths, cases: st.tally.cases });
export { GI_DAYS, SETTINGS };
