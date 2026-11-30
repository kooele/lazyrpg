// XP vs renown pace for a fixed-size party: it takes quests of its rank one after another (all won), gains XP as the
// game pays it (questXpShares: a day of training per journey day + its share of the XP pool) and renown (the quest's
// renown, pay roll included), and takes its promotion quest as soon as it has the next rank's renown. Prints, per
// party size, the level reached at each promotion (vs the level the next rank's quests are for), quests and days.
//   npx vitest run --config tools/balance/vitest.config.ts tools/balance/xprenown.sim.ts
// PARTY=4 (default "1,2,3,4,5") picks the sizes; TRACE=4 prints quest-by-quest for that size (one run).
// SPLIT=sqrt tries splitting the XP pool as pool / sqrt(size) instead of the game's pool / size (SCALE=0.5 scales that pool).
import { test } from 'vitest';
import { xpToNext } from '../../src/data/content';
import { GUILD, trainingXp } from '../../src/data/guild';
import { RANKS, type Rank } from '../../src/data/types';
import { makeQuest } from '../../src/game/board';
import { makeRng } from '../../src/game/character';
import { questXpPool, questXpShares } from '../../src/game/city';

const PATH: Rank[] = ['D', 'C', 'B', 'A'];
const RUNS = 300;
const MAX_LEVEL = 25;
const next = (r: Rank) => RANKS[RANKS.indexOf(r) - 1];
const threshold = (r: Rank) => (GUILD.ranks.renown as Record<string, number>)[r];

interface Promo { rank: Rank; quest: number; day: number; level: number; renown: number }

function campaign(size: number, seed: number, trace?: string[]): Promo[] {
  const rng = makeRng(seed);
  let rank: Rank = 'D';
  let level = 1;
  let xp = 0;
  let renown = 0;
  let day = 1;
  let n = 0;
  const promos: Promo[] = [];
  while (rank !== 'A' && n < 500) {
    const up = next(rank);
    const promotion = renown >= threshold(up);
    const q = makeQuest(promotion ? up : rank, day, rng, promotion);
    const gain = process.env.SPLIT === 'sqrt'
      ? Math.round(trainingXp(level) * Math.max(1, q.days) + questXpPool(q) * Number(process.env.SCALE ?? 1) / Math.sqrt(size))
      : questXpShares(q, Array.from({ length: size }, () => ({ level })))[0];
    xp += gain;
    const before = level;
    while (level < MAX_LEVEL && xp >= xpToNext(level)) { xp -= xpToNext(level); level++; }
    renown += q.renown;
    day += q.days;
    n++;
    trace?.push(`#${String(n).padStart(3)} ${promotion ? `${up} promo` : `${rank}      `} day ${String(day).padStart(3)}  +${String(gain).padStart(4)} XP  L${String(before).padStart(2)}→L${String(level).padStart(2)}  +${String(q.renown).padStart(3)} renown = ${renown}`);
    if (promotion) {
      rank = up;
      promos.push({ rank, quest: n, day, level: level + xp / xpToNext(level), renown });
    }
  }
  return promos;
}

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
const pct = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor((s.length - 1) * p)]; };

test('xp vs renown', () => {
  const out: string[] = [];
  out.push(`Renown thresholds: ${JSON.stringify(GUILD.ranks.renown)}; XP pool: ${JSON.stringify(GUILD.xp.pool)} split ${process.env.SPLIT === 'sqrt' ? '/ sqrt(size)' : '/ size'}; ${RUNS} runs each, all quests won.`);
  out.push(`Level shown is when the promotion quest is done (fractional); "for" is the level range that rank's quests are made for.\n`);
  const sizes = (process.env.PARTY ?? '1,2,3,4,5').split(',').map(Number);
  for (const size of sizes) {
    const runs = Array.from({ length: RUNS }, (_, i) => campaign(size, 9000 + i));
    out.push(`Party of ${size}:`);
    for (const r of ['C', 'B', 'A'] as Rank[]) {
      const ps = runs.map((ps) => ps.find((p) => p.rank === r)!).filter(Boolean);
      const lv = ps.map((p) => p.level);
      const stages = GUILD.quests[r].stages;
      out.push(`  → ${r}: level ${median(lv).toFixed(1)} (10–90%: ${pct(lv, 0.1).toFixed(1)}–${pct(lv, 0.9).toFixed(1)}; for ${stages[0]}–${stages[1]})`
        + `  after ${median(ps.map((p) => p.quest))} quests, day ${median(ps.map((p) => p.day))}`);
    }
  }
  const t = Number(process.env.TRACE ?? 0);
  if (t) {
    const trace: string[] = [];
    campaign(t, 9000, trace);
    out.push(`\nQuest by quest, party of ${t} (seed 9000):`, ...trace);
  }
  process.stdout.write(out.join('\n') + '\n');
}, 600000);
