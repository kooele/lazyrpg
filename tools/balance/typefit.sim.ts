// How dangerous each quest type makes its enemies (questTypes.threatScale in guild.json), and each enemy type's own
// part in it, from battles fought as each quest type:
//
//   for t in subjugation collect explore assault defense; do
//     npm run balance -- --name ty-$t --plan groups --qtype $t --count 1 --seeds 6; done
//   REPORTS=ty-subjugation,ty-collect,... npx vitest run --config tools/balance/vitest.config.ts tools/balance/typefit.sim.ts
//
// For each quest type, a ridge-regularised logistic fit on top of the game's model (its curve and power, fitted to
// plain battles first: groupfit.sim.ts): one scale shared by all, and each enemy type's own on top, weighted by its
// share of the quest's power. The ridge is the one that predicts best the battles it wasn't fitted to (seeds in 3
// folds), and the same test says what enemies' own scales are worth: the typical miss in score with the shared scale
// alone, and with their own. Prints both and writes out/typefit.json.
import { readFileSync, writeFileSync } from 'node:fs';
import { test } from 'vitest';
import { ENEMIES } from '../../src/data/enemies';
import { GUILD } from '../../src/data/guild';
import type { QuestType } from '../../src/data/types';
import { enemyFighter, fighterValue, groupDefense, powerRatio, referenceParty, referenceSize, type Fighter } from '../../src/game/power';

interface Cell { id: string; party: { level: number; size?: number }; quest: { mix: Record<string, number>; type: QuestType } }
interface Row { cell: Cell; x: number; shares: [string, number][]; scores: number[] }

const { a, b } = GUILD.strength.winCurve;
const k = GUILD.strength.numbersExponent;
const sig = (z: number) => 1 / (1 + Math.exp(-z));
const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length);

/** The shared log scale and each enemy type's own, for rows and which of their scores to use. */
function fit(rows: Row[], use: (i: number) => boolean, lambda: number): { shared: number; own: Record<string, number> } {
  const types = [...new Set(rows.flatMap((r) => r.shares.map(([t]) => t)))];
  const w = [0, ...types.map(() => 0)];
  const at = new Map(types.map((t, i) => [t, i + 1]));
  const data = rows.map((r) => ({ r, n: r.scores.filter((_, i) => use(i)).length, sum: r.scores.reduce((s, v, i) => s + (use(i) ? v : 0), 0) }));
  // Coordinate-wise Newton: each unknown in turn, until none moves.
  for (let it = 0; it < 200; it++) {
    let moved = 0;
    for (let j = 0; j < w.length; j++) {
      if (j && !Number.isFinite(lambda)) continue;
      let g = j ? -lambda * w[j] : 0;
      let h = j ? lambda : 1e-9;
      for (const { r, n, sum } of data) {
        const f = j ? r.shares.find(([t]) => at.get(t) === j)?.[1] ?? 0 : 1;
        if (!f || !n) continue;
        const p = sig(a + b * (r.x - w[0] - r.shares.reduce((s, [t, v]) => s + v * w[at.get(t)!], 0)));
        g -= b * f * (sum - n * p);
        h += (b * f) ** 2 * n * p * (1 - p);
      }
      const step = Math.max(-0.5, Math.min(0.5, g / h));
      w[j] += step;
      moved = Math.max(moved, Math.abs(step));
    }
    if (moved < 1e-5) break;
  }
  return { shared: w[0], own: Object.fromEntries(types.map((t, i) => [t, w[i + 1]])) };
}
const predict = (r: Row, f: ReturnType<typeof fit>) => sig(a + b * (r.x - f.shared - r.shares.reduce((s, [t, v]) => s + v * (f.own[t] ?? 0), 0)));

test('typefit', () => {
  const read: Row[] = (process.env.REPORTS ?? '').split(',').flatMap((n) => {
    const d = JSON.parse(readFileSync(`tools/balance/out/${n}.json`, 'utf8')) as { summary: Cell[]; runs: { score: number }[][] };
    return d.summary.map((cell, i) => {
      const party = referenceParty(cell.party.level, cell.party.size ?? referenceSize(cell.party.level));
      const foes: [string, Fighter][] = Object.entries(cell.quest.mix).filter(([, c]) => c > 0).map(([t, c]) => [t, { ...enemyFighter(t), weight: c }]);
      const parts = foes.map(([, f]) => (f.weight ?? 1) * fighterValue(f, groupDefense(party)) ** (2 / k));
      const total = parts.reduce((s, v) => s + v, 0);
      return { cell, x: Math.log(powerRatio(party, foes.map(([, f]) => f))), shares: foes.map(([t], j): [string, number] => [t, parts[j] / total]), scores: d.runs[i].map((r) => r.score) };
    });
  });
  // The same quest in several reports (more seeds of it): one row.
  const byId = new Map<string, Row>();
  for (const r of read) {
    const same = byId.get(r.cell.id);
    if (same) same.scores.push(...r.scores);
    else byId.set(r.cell.id, r);
  }
  const all = [...byId.values()];
  const out: Record<string, { shared: number; own: Record<string, number> }> = {};
  const FOLDS = 3;
  for (const type of [...new Set(all.map((r) => r.cell.quest.type))]) {
    const rows = all.filter((r) => r.cell.quest.type === type);
    // Out-of-fold: how far the held-out battles' average is from the prediction, cell by cell, less the battles' own noise.
    const miss = (lambda: number) => {
      let sq = 0, n = 0;
      for (let f = 0; f < FOLDS; f++) {
        const m = fit(rows, (i) => i % FOLDS !== f, lambda);
        for (const r of rows) {
          const held = r.scores.filter((_, i) => i % FOLDS === f);
          if (!held.length) continue;
          const v = mean(r.scores.map((s) => (s - mean(r.scores)) ** 2)) * (r.scores.length / Math.max(1, r.scores.length - 1));
          sq += (mean(held) - predict(r, m)) ** 2 - v / held.length;
          n++;
        }
      }
      return Math.sqrt(Math.max(0, sq / n));
    };
    const tries = [Infinity, 100, 40, 20, 10, 5, 2, 1].map((l) => ({ l, m: miss(l) }));
    const best = tries.reduce((x, y) => (y.m < x.m ? y : x));
    const one = fit(rows, () => true, Infinity);
    const f = fit(rows, () => true, best.l);
    out[type] = { shared: Math.exp(f.shared), own: Object.fromEntries(Object.entries(f.own).map(([t, v]) => [t, Math.exp(v)])) };
    const sorted = Object.entries(f.own).sort((x, y) => x[1] - y[1]).map(([t, v]) => `${t}${ENEMIES[t].lair ? '*' : ''} x${Math.exp(v).toFixed(2)}`);
    process.stdout.write(`${type}: ${rows.reduce((s, r) => s + r.scores.length, 0)} battles, shared scale ${Math.exp(one.shared).toFixed(2)} (now ${GUILD.questTypes.threatScale[type]})\n`
      + `  typical miss in score: ${(100 * tries[0].m).toFixed(1)} points with one scale, ${(100 * best.m).toFixed(1)} with enemies' own (ridge ${best.l}; ${tries.map((t) => `${t.l}: ${(100 * t.m).toFixed(1)}`).join(', ')})\n`
      + `  with their own, shared ${Math.exp(f.shared).toFixed(2)}; easiest ${sorted.slice(0, 12).join(', ')}\n  hardest ${sorted.slice(-14).join(', ')}\n`);
  }
  writeFileSync('tools/balance/out/typefit.json', JSON.stringify(out, null, 1));
});
