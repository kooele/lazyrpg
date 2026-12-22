// The campaign's pace: the expected party (3 members at D rank's levels, 4 at C, 5 from B) takes quests of its rank, one after
// another, each the one of a few that suits its level best (pace.ts: the nearest to its level's typical skulls), and gains XP (a day of training plus the quest's XP pool over the square root of its size) as the game pays it. This fits the
// XP pool (xp.pool: a x skulls^2 + b x skulls + c) so each rank ends near the next adventurer rank's first level
// after QUESTS of its quests, and the renown thresholds (ranks.renown) so promotions come after the same counts.
// Prints the fit, the gold and renown of each rank's quests, and the level reached quest by quest.
//   npx vitest run --config tools/balance/vitest.config.ts tools/balance/campaign.sim.ts
import { test } from 'vitest';
import { xpToNext } from '../../src/data/content';
import { GUILD, trainingXp } from '../../src/data/guild';
import { RANKS, type Rank } from '../../src/data/types';
import { dangerRating, makeQuest, questRenown, questReward } from '../../src/game/board';
import { makeRng } from '../../src/game/character';
import { referenceSize } from '../../src/game/power';
import { CHOICES, nearestForLevel } from './pace';

/** Quests the party takes at each rank before it's promoted (D at least 4, each rank more; 29 to A), and the level it should reach. */
const QUESTS: Record<Exclude<Rank, 'S'>, number> = { D: 5, C: 9, B: 15, A: 20 };
const END_LEVEL: Record<Exclude<Rank, 'S'>, number> = { D: 6, C: 11, B: 16, A: 20 };
const PATH = ['D', 'C', 'B', 'A'] as const;

test('campaign', () => {
  const out: string[] = [];
  // Each rank's quests: their skulls, gold and renown (at usual pay), from 400 generated ones.
  const stats = Object.fromEntries(RANKS.map((r) => {
    const qs = Array.from({ length: 400 }, (_, i) => makeQuest(r, 1, makeRng(4000 + i)));
    const avg = (f: (q: (typeof qs)[number]) => number) => qs.reduce((t, q) => t + f(q), 0) / qs.length;
    return [r, { skulls: avg((q) => dangerRating(q)), gold: avg((q) => questReward(q)), renown: avg((q) => questRenown(q)), days: avg((q) => q.days), list: qs.map((q) => ({ skulls: dangerRating(q), days: q.days, renown: questRenown(q) })) }];
  })) as Record<Rank, { skulls: number; gold: number; renown: number; days: number; list: { skulls: number; days: number; renown: number }[] }>;
  for (const r of [...RANKS].reverse()) out.push(`${r}: skulls ${stats[r].skulls.toFixed(2)} on average, ${stats[r].days.toFixed(1)} days, usual gold ${stats[r].gold.toFixed(0)} (travel included), renown ${stats[r].renown.toFixed(1)}`);

  // Walk the campaign with an XP pool; returns the level (fractional) at the end of each rank and the path.
  const walk = (pool: (s: number) => number) => {
    let level = 1;
    let xp = 0;
    let n = 0;
    const ends: Record<string, number> = {};
    const renown: Record<string, number> = {};
    const trail: string[] = [];
    for (const rank of PATH) {
      renown[rank] = 0;
      for (let i = 0; i < QUESTS[rank]; i++) {
        const list = stats[rank].list;
        const start = (n * 7 * CHOICES) % list.length;
        const q = nearestForLevel(Array.from({ length: CHOICES }, (_, k) => list[(start + k) % list.length]), level, (x) => x.skulls);
        renown[rank] += q.renown;
        xp += trainingXp(level) * Math.max(1, q.days) + pool(q.skulls) / Math.sqrt(referenceSize(level));
        while (xp >= xpToNext(level) && level < 25) {
          xp -= xpToNext(level);
          level++;
        }
        n++;
        if (n % 5 === 0) trail.push(`#${n} L${level}`);
      }
      ends[rank] = level + xp / xpToNext(level);
    }
    return { ends, trail, renown };
  };
  // Fit pool = a s^2 + b s + c by a coarse search.
  let best = { a: 0, b: 0, c: 0, err: Infinity };
  for (let a = 0; a <= 40; a += 2)
    for (let b = 0; b <= 400; b += 10)
      for (let c = 0; c <= 400; c += 20) {
        const { ends } = walk((s) => a * s * s + b * s + c);
        const err = PATH.reduce((t, r) => t + (ends[r] - END_LEVEL[r]) ** 2, 0);
        if (err < best.err) best = { a, b, c, err };
      }
  const fit = walk((s) => best.a * s * s + best.b * s + best.c);
  out.push(`XP pool fit: ${best.a} x skulls^2 + ${best.b} x skulls + ${best.c}; levels at the end of each rank: ${PATH.map((r) => `${r} ${fit.ends[r].toFixed(1)} (want ${END_LEVEL[r]})`).join(', ')}`);
  out.push(`path: ${fit.trail.join(', ')}`);
  // Renown thresholds: promotion after QUESTS[rank] of the quests the party took at the rank (with the fitted pool).
  let total = 0;
  const thresholds: string[] = [];
  for (const rank of PATH) {
    total += fit.renown[rank];
    const up = RANKS[RANKS.indexOf(rank) - 1];
    thresholds.push(`${up} ${Math.round(total / 5) * 5}`);
  }
  out.push(`renown thresholds: ${thresholds.join(', ')} (now ${JSON.stringify(GUILD.ranks.renown)})`);
  process.stdout.write(out.join('\n') + '\n');
}, 600000);
