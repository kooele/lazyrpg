// Each great beast's threat in its lair (enemies.json lair.threatScale), from Assault battles (plan 'lairs'):
//
//   npm run balance -- --name lairs --plan lairs --seeds 20
//   REPORTS=lairs npx vitest run --config tools/balance/vitest.config.ts tools/balance/lairfit.sim.ts
//
// A beast's scale is the one at which the game's model (strength.winCurve on the power ratio) expects, over all its
// battles, the score they got. Its followers keep the Assault's own scale (questTypes.threatScale), and a beast that
// comes with another (an Adult Dragon's young) is fitted after it, with the other's new scale. Prints each beast's
// scale with a 90% range (its battles resampled), and what its groups scored against the model before and after; the
// values go into enemies.json by hand. A new scale moves the levels a beast is fought at, so run both again until
// they settle. REPORTS takes several reports, pooled.
import { readFileSync } from 'node:fs';
import { test } from 'vitest';
import { ENEMIES } from '../../src/data/enemies';
import { makeRng } from '../../src/game/character';
import { powerRatio, questFighters, questSkulls, referenceParty, referenceSize, winChance } from '../../src/game/power';

interface Cell { id: string; party: { level: number; size?: number }; quest: { mix: Record<string, number>; type: 'assault' } }
interface Row { cell: Cell; scores: number[] }

const beastsOf = (c: Cell) => Object.keys(c.quest.mix).filter((t) => c.quest.mix[t] > 0 && ENEMIES[t].lair);
const model = (c: Cell) => winChance(powerRatio(referenceParty(c.party.level, c.party.size ?? referenceSize(c.party.level)), questFighters(c.quest)));
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);

/** The scale (0.05 to 50) at which the model expects the rows' total score. */
function solve(type: string, rows: Row[], scores = rows.map((r) => r.scores)): number {
  const lair = ENEMIES[type].lair!;
  const saved = lair.threatScale;
  const got = scores.reduce((t, s) => t + s.reduce((a, b) => a + b, 0), 0);
  let lo = Math.log(0.05), hi = Math.log(50);
  for (let i = 0; i < 30; i++) {
    lair.threatScale = Math.exp((lo + hi) / 2);
    if (rows.reduce((t, r) => t + model(r.cell) * r.scores.length, 0) > got) lo = Math.log(lair.threatScale);
    else hi = Math.log(lair.threatScale);
  }
  lair.threatScale = saved;
  return Math.exp((lo + hi) / 2);
}

test('lairfit', () => {
  const rows: Row[] = (process.env.REPORTS ?? 'lairs').split(',').flatMap((n) => {
    const r = JSON.parse(readFileSync(`tools/balance/out/${n}.json`, 'utf8')) as { summary: Cell[]; runs: { score: number }[][] };
    return r.summary.map((cell, i) => ({ cell, scores: r.runs[i].map((x) => x.score) }));
  });
  const before = new Map(rows.map((r) => [r, model(r.cell)]));
  // The beasts that come alone first, then those that bring others along.
  const types = Object.values(ENEMIES).filter((e) => e.lair && rows.some((r) => beastsOf(r.cell).includes(e.id))).map((e) => e.id);
  const leads = (t: string) => rows.filter((r) => beastsOf(r.cell)[0] === t);
  types.sort((x, y) => Math.max(0, ...leads(x).map((r) => beastsOf(r.cell).length)) - Math.max(0, ...leads(y).map((r) => beastsOf(r.cell).length)));
  const out: string[] = [];
  const rng = makeRng(1);
  for (const t of types) {
    const mine = leads(t);
    if (!mine.length) continue;
    const old = ENEMIES[t].lair!.threatScale;
    const s = solve(t, mine);
    const boot = Array.from({ length: 60 }, () => solve(t, mine, mine.map((r) => r.scores.map(() => r.scores[Math.floor(rng() * r.scores.length)])))).sort((a, b) => a - b);
    ENEMIES[t].lair!.threatScale = s;
    out.push(`${t.padEnd(16)} threatScale ${old} -> ${s.toFixed(2)}  (90%: ${boot[3].toFixed(2)} to ${boot[56].toFixed(2)}; ${mine.reduce((n, r) => n + r.scores.length, 0)} battles)`);
  }
  for (const r of rows) out.push(`  ${r.cell.id.padEnd(58)} score ${(100 * mean(r.scores)).toFixed(0).padStart(3)}%  model ${(100 * before.get(r)!).toFixed(0).padStart(3)}% -> ${(100 * model(r.cell)).toFixed(0).padStart(3)}%  skulls as fitted ${questSkulls(r.cell.quest).toFixed(1)}`);
  process.stdout.write(out.join('\n') + '\n');
});
