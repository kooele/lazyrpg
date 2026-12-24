// How hard each landscape is: the same quests, by the same parties, fought in every one of them, next to open country.
//   for i in 0 1 2 3; do SHARD=$i SHARDS=4 npx vitest run --config tools/balance/vitest.config.ts tools/balance/lands.sim.ts & done; wait
//   PART=report npx vitest run --config tools/balance/vitest.config.ts tools/balance/lands.sim.ts
// QUESTS (default 40): how many quests, spread over LEVELS (3,8,13,18) and the types fought on open maps. FROM: the
// first of them, for quests no earlier run has had. ONLY: just these landscapes (a comma list; open country is always in).
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { test } from 'vitest';
import { LANDS, type LandId } from '../../src/data/lands';
import type { QuestType } from '../../src/data/types';
import { pickEncounter } from '../../src/game/board';
import { makeRng } from '../../src/game/character';
import { DEMO_LANDS } from '../../src/game/demo';
import { skullsAtLevel } from '../../src/game/power';
import { seedOf } from './jobs';
import { runQuestBattle } from './questsim';

const env = process.env;
const out = 'tools/balance/out';
const TYPES: QuestType[] = ['subjugation', 'subjugation', 'collect', 'explore'];
const lands = env.ONLY ? (['meadow', ...env.ONLY.split(',')] as LandId[]) : DEMO_LANDS;

interface Row { land: LandId; quest: number; score: number; win: boolean; rounds: number }

test('lands', () => {
  if (env.PART === 'report') return report();
  const levels = (env.LEVELS ?? '3,8,13,18').split(',').map(Number);
  const [shard, shards] = [Number(env.SHARD ?? 0), Number(env.SHARDS ?? 1)];
  const from = Number(env.FROM ?? 0);
  const rows: Row[] = [];
  for (let q = from; q < from + Number(env.QUESTS ?? 40); q++) {
    if (q % shards !== shard) continue;
    const level = levels[q % levels.length];
    const type = TYPES[Math.floor(q / levels.length) % TYPES.length];
    const rng = makeRng(90_000 + q * 23);
    const { mix } = pickEncounter(Math.max(0.5, skullsAtLevel(level) - 0.25 + rng() * 0.5), [0, 99], type, rng);
    for (const land of lands) {
      const r = runQuestBattle({ level, quality: 'expected' }, { mix, type, look: land }, seedOf(70_000 + q));
      rows.push({ land, quest: q, score: r.score, win: r.win, rounds: r.rounds });
    }
  }
  mkdirSync(out, { recursive: true });
  writeFileSync(`${out}/lands.${from}.${shard}.json`, JSON.stringify(rows));
}, 24 * 3600 * 1000);

function report(): void {
  const rows = readdirSync(out).filter((f) => /^lands\.\d+\.\d+\.json$/.test(f)).flatMap((f) => JSON.parse(readFileSync(`${out}/${f}`, 'utf8')) as Row[]);
  const open = new Map(rows.filter((r) => r.land === 'meadow').map((r) => [r.quest, r]));
  const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / Math.max(1, v.length);
  const lines = DEMO_LANDS.map((land) => {
    const mine = rows.filter((r) => r.land === land);
    const diff = mine.map((r) => r.score - open.get(r.quest)!.score);
    const m = mean(diff);
    const se = Math.sqrt(mean(diff.map((d) => (d - m) ** 2)) / Math.max(1, diff.length - 1));
    return { m, text: `${LANDS[land].name.padEnd(16)} ${String(mine.length).padStart(4)} battles  score ${(mean(mine.map((r) => r.score)) * 100).toFixed(1)}%  next to open country ${m >= 0 ? '+' : ''}${(m * 100).toFixed(1)} ±${(se * 100).toFixed(1)}  won ${Math.round(mean(mine.map((r) => Number(r.win))) * 100)}%  rounds ${mean(mine.map((r) => r.rounds)).toFixed(1)}` };
  }).sort((a, b) => a.m - b.m).map((l) => l.text);
  writeFileSync(`${out}/lands.txt`, `${lines.join('\n')}\n`);
  console.log(lines.join('\n'));
}
