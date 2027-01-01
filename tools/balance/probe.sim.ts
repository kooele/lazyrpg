// One enemy type with other stats against the expected party, to tune by hand what the model can't reach (a lone boss beyond
// the highest level parties are measured at).
//   TYPE=ancient_dragon LEVEL=25 N=24 TRY='{"health":14000};{"pAtk":1500,"mAtk":1420}' QTYPES=subjugation,defense [SHARD=0 SHARDS=4]
//     npx vitest run --config tools/balance/vitest.config.ts tools/balance/probe.sim.ts
//   Writes a line a battle to out/probe-SHARD.jsonl.
import { mkdirSync, writeFileSync } from 'node:fs';
import { test } from 'vitest';
import { ENEMIES } from '../../src/data/enemies';
import type { QuestType } from '../../src/data/types';
import { seedOf } from './jobs';
import { runQuestBattle } from './questsim';

test.skipIf(!process.env.TYPE)('probe', () => {
  const type = process.env.TYPE!;
  const level = Number(process.env.LEVEL ?? ENEMIES[type].level);
  const [shard, shards, n] = [Number(process.env.SHARD ?? 0), Number(process.env.SHARDS ?? 1), Number(process.env.N ?? 24)];
  const mix = process.env.MIX ? (JSON.parse(process.env.MIX) as Record<string, number>) : { [type]: 1 };
  const was = ENEMIES[type].stats;
  const lines: string[] = [];
  for (const t of (process.env.TRY ?? '{}').split(';')) {
    ENEMIES[type].stats = { ...was, ...JSON.parse(t) };
    for (const q of (process.env.QTYPES ?? 'subjugation').split(',') as QuestType[]) for (let i = 0; i < n; i++) {
      if (i % shards !== shard) continue;
      const r = runQuestBattle({ level, talent: 'profile', quality: 'expected' }, { mix, type: q }, seedOf(70_000 + i));
      lines.push(JSON.stringify({ t, q, score: r.score, win: r.win, rounds: r.rounds }));
    }
  }
  mkdirSync('tools/balance/out', { recursive: true });
  writeFileSync(`tools/balance/out/probe-${shard}.jsonl`, `${lines.join('\n')}\n`);
}, 7_200_000);
