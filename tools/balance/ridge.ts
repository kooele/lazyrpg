// A ridge-regularised logistic fit, for the balance tools' models of battle scores (groupfit.sim.ts, typefit.sim.ts).

/** One quest's battles: score = sig(offset + sum of w[i] x value), `n` battles scoring `sum` in all. */
export interface FitRow {
  offset?: number;
  /** [which unknown, its value here]; unknowns left out are 0. */
  features: [number, number][];
  n: number;
  sum: number;
}

export const sig = (z: number) => 1 / (1 + Math.exp(-z));

/** Solve M x = y (Gaussian elimination with pivoting). */
function solve(M: number[][], y: number[]): number[] {
  const A = M.map((r, i) => [...r, y[i]]);
  const n = y.length;
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let k = i + 1; k < n; k++) if (Math.abs(A[k][i]) > Math.abs(A[p][i])) p = k;
    [A[i], A[p]] = [A[p], A[i]];
    for (let k = i + 1; k < n; k++) {
      const f = A[k][i] / A[i][i];
      if (f) for (let j = i; j <= n; j++) A[k][j] -= f * A[i][j];
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) x[i] = (A[i][n] - A[i].slice(i + 1, n).reduce((s, v, k) => s + v * x[i + 1 + k], 0)) / A[i][i];
  return x;
}

export const predict = (w: number[], r: Pick<FitRow, 'offset' | 'features'>) => sig((r.offset ?? 0) + r.features.reduce((s, [i, v]) => s + w[i] * v, 0));

/** The unknowns that fit the rows' scores best, each pulled toward 0 by its `ridge` (0: free), by Newton's method from `start`. */
export function ridgeLogit(rows: FitRow[], start: number[], ridge: number[]): number[] {
  const w = [...start];
  for (let it = 0; it < 60; it++) {
    const g = w.map((v, i) => -ridge[i] * v);
    const H = w.map((_, i) => w.map((__, j) => (i === j ? Math.max(1e-9, ridge[i]) : 0)));
    for (const r of rows) {
      if (!r.n) continue;
      const p = predict(w, r);
      const e = r.sum - r.n * p;
      const q = r.n * p * (1 - p);
      for (const [i, v] of r.features) {
        g[i] += e * v;
        for (const [j, u] of r.features) H[i][j] += q * v * u;
      }
    }
    const step = solve(H, g);
    step.forEach((s, i) => { w[i] += Math.max(-1, Math.min(1, s)); });
    if (Math.max(...step.map(Math.abs)) < 1e-7) break;
  }
  return w;
}

/** The levels the party's correction is given at, straight lines between: it grows by a step where a passive slot opens (5, 10, 15, 20). */
export const LEVELS = [1, 4, 5, 9, 10, 14, 15, 19, 20, 25];
/** A level's share of each of LEVELS: [index, share]. */
export function levelShares(L: number): [number, number][] {
  const j = LEVELS.findIndex((x) => x >= L);
  if (j <= 0) return [[j < 0 ? LEVELS.length - 1 : 0, 1]];
  const s = (L - LEVELS[j - 1]) / (LEVELS[j] - LEVELS[j - 1]);
  return [[j - 1, 1 - s], [j, s]];
}
/** Linear through [x, y] points, held at the ends. */
export const between = (pts: [number, number][], x: number) => {
  const j = pts.findIndex((p) => p[0] >= x);
  if (j <= 0) return pts[j < 0 ? pts.length - 1 : 0][1];
  const [[x0, y0], [x1, y1]] = [pts[j - 1], pts[j]];
  return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
};
