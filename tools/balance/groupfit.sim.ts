// The strength model fitted to group battles, from balance reports (npm run balance; plans groups and levels):
//
//   REPORTS=g1,lv1 PART=fit npx vitest run --config tools/balance/vitest.config.ts tools/balance/groupfit.sim.ts
//     All at once (a ridge-regularised logistic fit to every battle's score): the win curve (strength.winCurve); the
//     expected party's correction by level (strength.skillGroupCorrection: what the one-on-one skill factors miss in a
//     party's battles); and each enemy type's power as it fights in groups (one-on-one factors miss what area attacks
//     do to a party, and what a party's area attacks do to a crowd). Tempo: each type's share-weighted battle length
//     against the target length for the party's level (8 rounds at level 1 to 15 at 20). Writes out/groupfit.json.
//     LAMBDA (20) pulls the types' corrections toward none, LEVEL_LAMBDA (4) the levels'.
//   PART=apply (MIN_BATTLES=8, MAX_STEP=0.35, TEMPO_SHORT=0.75, TEMPO_LONG=1.33, DAMP=1, MIN_TEMPO_BATTLES=MIN_BATTLES)
//     Folds out/groupfit.json into enemies.json and guild.json: the curve, the levels' correction, power times its
//     correction (types seen in enough battles, at most e^MAX_STEP either way), and for types whose fights run too
//     long or too short (tempo above TEMPO_LONG or below TEMPO_SHORT: the lengths in between are left alone), Health
//     divided and attacks multiplied by the same t (at most 1.5 either way), which keeps their value (and so their
//     worth and skulls) and brings their fights back to the nearest length allowed. Casters keep the stats of the
//     adventurer they're written as.
//   Reports fought before a change can be pooled with new ones once remeta.sim.ts has brought their model columns up to
//   date (TEMPO_REPORTS: the ones to take fight lengths from).
import { readFileSync, writeFileSync } from 'node:fs';
import { test } from 'vitest';
import { ENEMIES } from '../../src/data/enemies';
import { GUILD } from '../../src/data/guild';
import { STAT_KEYS, type Stats } from '../../src/data/types';
import { fighterValue, groupDefense, questFighters, referenceParty, referenceSize } from '../../src/game/power';

interface Cell { quest: { mix: Record<string, number>; type?: string }; party: { level: number; size?: number }; ratio: number }
interface Run { score: number; rounds: number }

const OUT = 'tools/balance/out/groupfit.json';
/** The battle length aimed at for a party level: 8 rounds at level 1, 15 at 20 (and on). */
const targetRounds = (L: number) => 8 + (7 * (Math.min(20, L) - 1)) / 19;

/** The levels the party's correction is given at (as strength.skillFactors), straight lines between. */
const LEVELS = [1, 4, 8, 12, 16, 20, 25];
/** A level's share of each of LEVELS: [index, share]. */
function levelShares(L: number): [number, number][] {
  const j = LEVELS.findIndex((x) => x >= L);
  if (j <= 0) return [[j < 0 ? LEVELS.length - 1 : 0, 1]];
  const s = (L - LEVELS[j - 1]) / (LEVELS[j] - LEVELS[j - 1]);
  return [[j - 1, 1 - s], [j, s]];
}
/** Linear through [x, y] points, held at the ends. */
const between = (pts: [number, number][], x: number) => {
  const j = pts.findIndex((p) => p[0] >= x);
  if (j <= 0) return pts[j < 0 ? pts.length - 1 : 0][1];
  const [[x0, y0], [x1, y1]] = [pts[j - 1], pts[j]];
  return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
};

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

test.skipIf(process.env.PART !== 'fit')('fit', () => {
  const names = (process.env.REPORTS ?? 'lv1,lv2,bd1').split(',');
  const { a, b } = GUILD.strength.winCurve;
  const k = GUILD.strength.numbersExponent;
  // Several rounds can be pooled for power; fight lengths go by TEMPO_REPORTS (the latest ones: default all).
  const forTempo = (process.env.TEMPO_REPORTS ?? names.join(',')).split(',');
  type Row = { x: number; shares: [string, number][]; runs: Run[]; L: number; tempo: boolean };
  const rows: Row[] = [];
  for (const n of names) {
    const r = JSON.parse(readFileSync(`tools/balance/out/${n}.json`, 'utf8')) as { summary: Cell[]; runs: Run[][] };
    r.summary.forEach((s, i) => {
      const party = referenceParty(s.party.level, s.party.size ?? referenceSize(s.party.level));
      const q = questFighters({ mix: s.quest.mix, type: s.quest.type as never });
      const def = groupDefense(party);
      const parts = q.map((f) => (f.weight ?? 1) * fighterValue(f, def) ** (2 / k));
      const total = parts.reduce((t, x) => t + x, 0);
      const types = Object.keys(s.quest.mix).filter((t) => s.quest.mix[t] > 0);
      rows.push({ x: Math.log(s.ratio), shares: types.map((t, j) => [t, parts[j] / total]), runs: r.runs[i], L: s.party.level, tempo: forTempo.includes(n) });
    });
  }
  const types = [...new Set(rows.flatMap((r) => r.shares.map(([t]) => t)))].sort();
  // score = sig(A + B x + C(level) - sum of share x D(type)): D = 2 b ln(power correction), C = 2 b ln(level correction).
  const T0 = 2 + LEVELS.length;
  const lambda = Number(process.env.LAMBDA ?? 20) / (4 * b * b);
  const levelLambda = Number(process.env.LEVEL_LAMBDA ?? 4) / (4 * b * b);
  const w = [a, b, ...LEVELS.map(() => 0), ...types.map(() => 0)];
  const features = rows.map((r) => {
    const f: [number, number][] = [[0, 1], [1, r.x], ...levelShares(r.L).map(([i, s]): [number, number] => [2 + i, s])];
    for (const [t, s] of r.shares) f.push([T0 + types.indexOf(t), -s]);
    return f;
  });
  const sig = (z: number) => 1 / (1 + Math.exp(-z));
  for (let it = 0; it < 40; it++) {
    const g = w.map((v, i) => (i < 2 ? 0 : -(i < T0 ? levelLambda : lambda) * v));
    const H = w.map((_, i) => w.map((__, j) => (i === j ? (i < 2 ? 1e-9 : i < T0 ? levelLambda : lambda) : 0)));
    rows.forEach((r, k) => {
      const p = sig(features[k].reduce((s, [i, v]) => s + w[i] * v, 0));
      const e = r.runs.reduce((s, run) => s + run.score - p, 0);
      const q = r.runs.length * p * (1 - p);
      for (const [i, v] of features[k]) {
        g[i] += e * v;
        for (const [j, u] of features[k]) H[i][j] += q * v * u;
      }
    });
    const step = solve(H, g);
    step.forEach((s, i) => { w[i] += Math.max(-1, Math.min(1, s)); });
    if (Math.max(...step.map(Math.abs)) < 1e-7) break;
  }
  const [A, B] = w;
  const d = Object.fromEntries(types.map((t, i) => [t, w[T0 + i] / (2 * B)]));
  const now = GUILD.strength.skillGroupCorrection;
  const levels = LEVELS.map((L, i): [number, number] => [L, between(now, L) * Math.exp(w[2 + i] / (2 * B))]);
  const out: Record<string, { power: number; battles: number; tempo: number }> = {};
  for (const t of types) {
    let n = 0, w = 0, tempo = 0;
    for (const r of rows) {
      const sh = r.shares.find(([x]) => x === t)?.[1] ?? 0;
      if (!sh) continue;
      n += r.runs.length * sh;
      if (r.tempo) for (const run of r.runs) {
        w += sh;
        tempo += sh * (run.rounds / targetRounds(r.L));
      }
    }
    out[t] = { power: Math.exp(d[t]), battles: Math.round(n), tempo: w ? tempo / w : 1 };
  }
  writeFileSync(OUT, JSON.stringify({ winCurve: { a: A, b: B }, levels, types: out }, null, 1));
  process.stdout.write(`winCurve a ${A.toFixed(3)} b ${B.toFixed(3)} (now ${a}, ${b}); correction by level ${levels.map(([L, c]) => `${L}: ${c.toFixed(3)}`).join(', ')}\n`);
  const lines = types.map((t) => `${t.padEnd(20)} power x${out[t].power.toFixed(2)}  battles ${String(out[t].battles).padStart(5)}  tempo ${out[t].tempo.toFixed(2)}`);
  process.stdout.write(lines.join('\n') + '\n');
});

test.skipIf(process.env.PART !== 'apply')('apply', () => {
  const { winCurve, levels, types: fit } = JSON.parse(readFileSync(OUT, 'utf8')) as { winCurve: { a: number; b: number }; levels: [number, number][]; types: Record<string, { power: number; battles: number; tempo: number }> };
  const minBattles = Number(process.env.MIN_BATTLES ?? 8);
  const maxStep = Number(process.env.MAX_STEP ?? 0.35);
  const tempoShort = Number(process.env.TEMPO_SHORT ?? 0.75);
  const tempoLong = Number(process.env.TEMPO_LONG ?? 1.33);
  // DAMP < 1 takes part of each correction (half-steps settle a second round that would otherwise swing back).
  const damp = Number(process.env.DAMP ?? 1);
  const minTempo = Number(process.env.MIN_TEMPO_BATTLES ?? minBattles);
  const path = 'src/data/enemies.json';
  let text = readFileSync(path, 'utf8');
  const lines: string[] = [];
  for (const [id, f] of Object.entries(fit)) {
    const def = ENEMIES[id];
    if (!def) continue;
    const m = f.battles >= minBattles ? Math.exp(Math.max(-maxStep, Math.min(maxStep, damp * Math.log(f.power)))) : 1;
    const power = Math.round(def.power * m * 100) / 100;
    // Casters keep the stats of the adventurer they're written as (factors.sim.ts).
    const caster = !!def.adventurer && ['caster', 'cleric'].includes(def.adventurer.build);
    const t = f.battles < minTempo || caster ? 1 : f.tempo > tempoLong ? Math.min(1.5, f.tempo / tempoLong) : f.tempo < tempoShort ? Math.max(1 / 1.5, f.tempo / tempoShort) : 1;
    const st: Stats = { ...def.stats };
    if (t !== 1) {
      st.health = Math.round(st.health / t / 10) * 10;
      st.pAtk = Math.round((st.pAtk * t) / 5) * 5;
      st.mAtk = Math.round((st.mAtk * t) / 5) * 5;
    }
    if (power === def.power && t === 1) continue;
    const start = text.indexOf(`\n    "${id}": {\n`);
    const end = text.indexOf('\n    }', start);
    let block = text.slice(start, end);
    block = block.replace(/"power": [0-9.]+/, `"power": ${power}`);
    const stats = `"stats": {${STAT_KEYS.filter((k) => st[k] || ['health', 'pAtk', 'defense', 'resist', 'movement', 'vision'].includes(k)).map((k) => `"${k}": ${st[k]}`).join(', ')}}`;
    block = block.replace(/"stats": \{[^}]*\}/, stats);
    text = text.slice(0, start) + block + text.slice(end);
    lines.push(`${id.padEnd(20)} power ${def.power} -> ${power}${t !== 1 ? `, tempo x${t.toFixed(2)}: Health ${def.stats.health} -> ${st.health}, P.Atk ${def.stats.pAtk} -> ${st.pAtk}, M.Atk ${def.stats.mAtk} -> ${st.mAtk}` : ''}`);
  }
  JSON.parse(text);
  writeFileSync(path, text);
  const round = (v: number, k: number) => Math.round(v * k) / k;
  let guild = readFileSync('src/data/guild.json', 'utf8');
  guild = guild.replace(/"winCurve": \{[^}]*\}/, `"winCurve": {"a": ${round(winCurve.a, 1000)}, "b": ${round(winCurve.b, 1000)}}`);
  guild = guild.replace(/"skillGroupCorrection": \[\[.*?\]\]/, `"skillGroupCorrection": [${levels.map(([L, c]) => `[${L}, ${round(c, 100)}]`).join(', ')}]`);
  JSON.parse(guild);
  writeFileSync('src/data/guild.json', guild);
  process.stdout.write(lines.join('\n') + '\n');
});
