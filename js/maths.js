// Small, dependency-free probability toolkit.

/** Counter-based random numbers: the same (seed, a, b, c) always gives the same number,
 *  so two runs that differ in one decision still share every other roll of the dice. */
export function dice(seed, a, b = 0, c = 0) {
  let h = seed | 0;
  h = Math.imul(h ^ Math.imul(a + 0x9e3779b9, 0x85ebca6b), 0xc2b2ae35); h ^= h >>> 15;
  h = Math.imul(h ^ Math.imul(b + 0x7f4a7c15, 0x27d4eb2f), 0x165667b1); h ^= h >>> 13;
  h = Math.imul(h ^ Math.imul(c + 0x5bd1e995, 0x9e3779b1), 0x85ebca6b); h ^= h >>> 16;
  h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 14;
  return ((h >>> 0) + 0.5) / 4294967296;
}

/** Inverse normal CDF (Acklam). */
export function normalQ(p) {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  if (p < 0.02425) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  if (p > 0.97575) return -normalQ(1 - p);
  const q = p - 0.5, r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

/** Poisson count for uniform u. */
export function poissonQ(u, m) {
  if (m <= 0) return 0;
  if (m > 60) return Math.max(0, Math.round(m + Math.sqrt(m) * normalQ(u) + (normalQ(u) ** 2 - 1) / 6));
  let p = Math.exp(-m), s = p, k = 0;
  while (u > s && k < 400) { k++; p *= m / k; s += p; if (p < 1e-17 && k > m) break; }
  return k;
}

/** Negative binomial count (mean m, dispersion r) for uniform u. Small r means superspreading. */
export function negBinQ(u, m, r) {
  if (m <= 0) return 0;
  if (r > 1e6) return poissonQ(u, m);
  if (m > 60 && r > 8) { // Wilson-Hilferty on the matching gamma
    const g = 1 / (1 / m + 1 / r), z = normalQ(u), t = 1 - 1 / (9 * g) + z / (3 * Math.sqrt(g));
    return Math.max(0, Math.round(m * t * t * t));
  }
  const q = m / (m + r);
  let p = Math.exp(-r * Math.log1p(m / r)), s = p, k = 0;
  while (u > s && k < 20000) { p *= (k + r) / (k + 1) * q; k++; s += p; if (p < 1e-16 && k > m) break; }
  return k;
}

const LG = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.001208650973866179, -0.000005395239384953];
export function logGamma(x) {
  let y = x, t = x + 5.5; t -= (x + 0.5) * Math.log(t);
  let s = 1.000000000190015;
  for (const c of LG) s += c / ++y;
  return -t + Math.log(2.5066282746310005 * s / x);
}

/** Regularised lower incomplete gamma P(a, x). */
export function gammaP(a, x) {
  if (x <= 0) return 0;
  const f = Math.exp(-x + a * Math.log(x) - logGamma(a));
  if (x < a + 1) { let s = 1 / a, t = s; for (let n = 1; n < 2000; n++) { t *= x / (a + n); s += t; if (t < s * 1e-15) break; } return s * f; }
  let b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
  for (let i = 1; i < 2000; i++) { const an = -i * (i - a); b += 2; d = 1 / (an * d + b || 1e-300); c = b + an / c || 1e-300; const e = d * c; h *= e; if (Math.abs(e - 1) < 1e-15) break; }
  return 1 - f * h;
}
export const gammaCdf = (x, mean, sd) => { const v = sd * sd, k = mean * mean / v; return gammaP(k, x * mean / v); };
export function gammaQ(p, shape, scale) {
  let lo = 0, hi = shape + 10 * Math.sqrt(shape) + 10;
  for (let i = 0; i < 200 && hi - lo > 1e-13 * hi; i++) { const m = (lo + hi) / 2; gammaP(shape, m) < p ? lo = m : hi = m; }
  return (lo + hi) / 2 * scale;
}
/** erf-based normal CDF through the incomplete gamma, good to about 1e-10. */
export const normalCdf = z => z < 0 ? 0.5 * (1 - gammaP(0.5, z * z / 2)) : 0.5 * (1 + gammaP(0.5, z * z / 2));
export function lognormalCdf(x, mean, sd) {
  if (x <= 0) return 0;
  const s2 = Math.log(1 + sd * sd / (mean * mean)), mu = Math.log(mean) - s2 / 2;
  return normalCdf((Math.log(x) - mu) / Math.sqrt(s2));
}

/** Share of a delay falling on each day 1..n (day 0 mass goes to day 1), summing to 1. */
export function daily(cdf, n) {
  const w = new Float64Array(n + 1); let s = 0;
  for (let d = 1; d <= n; d++) s += w[d] = cdf(d + 0.5) - (d === 1 ? 0 : cdf(d - 0.5));
  for (let d = 1; d <= n; d++) w[d] /= s;
  return w;
}

/** Largest eigenvalue of a non-negative n x n matrix (flat array). */
export function spectral(M, n) {
  let v = new Float64Array(n).fill(1), e = 0;
  for (let it = 0; it < 300; it++) {
    const w = new Float64Array(n); let s = 0;
    for (let i = 0; i < n; i++) { let t = 0; for (let j = 0; j < n; j++) t += M[i * n + j] * v[j]; w[i] = t; s = Math.max(s, t); }
    if (!s) return 0;
    for (let i = 0; i < n; i++) w[i] /= s;
    v = w; if (Math.abs(s - e) < 1e-13 * s) return s; e = s;
  }
  return e;
}
export const clamp = (x, a, b) => x < a ? a : x > b ? b : x;

/** Discretised serial interval of Cori et al. (2013), as EpiEstim's discr_si computes it.
 *  mu and sd are in days; w[0] is always 0 because a case cannot infect on the day it starts. */
export function discrSI(n, mu, sd) {
  const a = ((mu - 1) / sd) ** 2, b = sd * sd / (mu - 1);
  const F = (x, shape) => x <= 0 ? 0 : gammaP(shape, x / b);
  const w = new Float64Array(n + 1);
  for (let k = 1; k <= n; k++) {
    w[k] = k * F(k, a) + (k - 2) * F(k - 2, a) - 2 * (k - 1) * F(k - 1, a)
      + a * b * (2 * F(k - 1, a + 1) - F(k - 2, a + 1) - F(k, a + 1));
    if (w[k] < 0) w[k] = 0;
  }
  const s = w.reduce((x, y) => x + y, 0);
  for (let k = 0; k <= n; k++) w[k] /= s;
  return w;
}

/** How many people each case is passing it on to, read off the reported curve.
 *  The method of Cori et al. (2013): the same one health agencies used through 2020.
 *  Returns one estimate per sliding window, with the window's last day. */
export function estimateR(cases, si, { window = 7, priorMean = 5, priorSd = 5 } = {}) {
  const a = (priorMean / priorSd) ** 2, b = priorSd * priorSd / priorMean, out = [];
  const lam = new Float64Array(cases.length);
  for (let t = 0; t < cases.length; t++) { let s = 0; for (let k = 1; k < si.length && k <= t; k++) s += si[k] * cases[t - k]; lam[t] = s; }
  for (let end = window; end < cases.length; end++) {
    let I = 0, L = 0;
    for (let t = end - window + 1; t <= end; t++) { I += cases[t]; L += lam[t]; }
    const shape = a + I, scale = 1 / (1 / b + L);
    out.push({ day: end, mean: shape * scale, sd: Math.sqrt(shape) * scale, lo: gammaQ(0.025, shape, scale), hi: gammaQ(0.975, shape, scale) });
  }
  return out;
}
