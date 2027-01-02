// What the expected party's skills that hit an area catch: enemies hit a use, and the share of the party's damage each skill deals, in
// quests typical of each level (plain battles). The AI places people less cleverly than a player would: where an area skill
// catches fewer than PLAYER enemies a use, the difference is what the party is stronger by in a player's hands.
//
//   [LEVELS=3,8,13,18,23] [QUESTS=8] [SHARD=0 SHARDS=4] npx vitest run --config tools/balance/vitest.config.ts tools/balance/areause.sim.ts
//   PART=report SHARDS=4 ...: adds the shards up, and prints each level's correction.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { test } from 'vitest';
import { SKILLS, hasTag } from '../../src/data/content';
import { ENEMY_GROUPS } from '../../src/data/enemies';
import { runAiTurn } from '../../src/game/ai';
import { Battle, deploymentTiles, generateMix, makeUnit } from '../../src/game/battle';
import { groupMixes, mixOf } from '../../src/game/board';
import { makeRng } from '../../src/game/character';
import { generateMap } from '../../src/game/maps';
import { questLevel, questUnits } from '../../src/game/power';
import { ROUND_CAP, buildParty } from './sim';
import { actingOrder, partyTactics } from './tactics';

/** Enemies a player's area skill catches a use: 2 to 3 (the owner's reckoning). */
const PLAYER = 2.5;
const LEVELS = (process.env.LEVELS ?? '3,8,13,18,23').split(',').map(Number);
interface Use { uses: number; hits: number; damage: number }
type Report = Record<string, Record<string, Use>>;

/** A weapon's area skill (Cleave, Whirlwind, Blitz, Scatter...): one that ever caught more than one enemy. Spells are aimed at any tile, so the AI already gets the most out of them. */
const isArea = (id: string, x: Use) => !!SKILLS[id] && hasTag(SKILLS[id], 'weapon') && x.hits > x.uses;

test.skipIf(!!process.env.PART)('area use', () => {
  const quests = Number(process.env.QUESTS ?? 8);
  const [shard, shards] = [Number(process.env.SHARD ?? 0), Number(process.env.SHARDS ?? 1)];
  const report: Report = {};
  const all = Object.keys(ENEMY_GROUPS).flatMap((g) => groupMixes(g).map((c) => mixOf(g, c))).map((mix) => ({ mix, level: questLevel({ mix }) }));
  for (const L of LEVELS) {
    const use: Record<string, Use> = report[L] = {};
    // Groups (an area skill is for more than one or two), about typical of the level.
    const near = all.filter((q) => Math.abs(q.level - L) < 1.5 && questUnits(q) >= 3);
    for (let i = 0; i < quests * shards; i++) {
      if (i % shards !== shard) continue;
      const rng = makeRng(81_000 + L * 1000 + i);
      const { mix } = near[Math.floor(rng() * near.length)];
      const map = generateMap(rng);
      const members = buildParty({ level: L, quality: 'expected' }, rng);
      const foes = generateMix(mix, rng);
      const p = deploymentTiles(map, 'player', members.length), e = deploymentTiles(map, 'enemy', foes.length);
      const b = new Battle(map, [...members.map((c, j) => makeUnit(c, 'player', p[j])), ...foes.slice(0, e.length).map((c, j) => makeUnit(c, 'enemy', e[j]))], rng);
      const tactics = partyTactics(b);
      const perform = b.perform.bind(b);
      b.perform = (u, id, tile, aim2) => {
        const events = perform(u, id, tile, aim2);
        if (u.team === 'player') {
          const x = (use[id] ??= { uses: 0, hits: 0, damage: 0 });
          const hit = new Set<string>();
          for (const ev of events) if (ev.type === 'damage') {
            const t = b.units.find((q) => q.uid === ev.target);
            if (t?.team === 'enemy') { hit.add(t.uid); x.damage += ev.amount; }
          }
          if (hit.size) { x.uses++; x.hits += hit.size; }
        }
        return events;
      };
      while (!b.outcome() && b.round <= ROUND_CAP) {
        for (const u of actingOrder(b, b.readyUnits())) {
          if (!u.alive || b.outcome()) continue;
          if (u.team === 'player') tactics.turn(u);
          runAiTurn(b, u);
        }
        if (b.outcome()) break;
        b.endPhase();
      }
    }
  }
  mkdirSync('tools/balance/out', { recursive: true });
  writeFileSync(`tools/balance/out/areause-${shard}.json`, JSON.stringify(report));
});

test.skipIf(process.env.PART !== 'report')('report', () => {
  const sum: Report = {};
  for (let s = 0; s < Number(process.env.SHARDS ?? 1); s++) {
    for (const [L, r] of Object.entries(JSON.parse(readFileSync(`tools/balance/out/areause-${s}.json`, 'utf8')) as Report)) for (const [id, x] of Object.entries(r)) {
      const y = ((sum[L] ??= {})[id] ??= { uses: 0, hits: 0, damage: 0 });
      y.uses += x.uses; y.hits += x.hits; y.damage += x.damage;
    }
  }
  for (const [L, r] of Object.entries(sum)) {
    const total = Object.values(r).reduce((t, x) => t + x.damage, 0);
    const area = Object.entries(r).filter(([id, x]) => isArea(id, x));
    // Value is the root of the damage: twice the damage is 1.41 times the value.
    const more = area.reduce((t, [, x]) => t + (x.damage / total) * (Math.max(1, PLAYER / (x.hits / x.uses)) - 1), 0);
    process.stdout.write(`level ${L}: x${Math.sqrt(1 + more).toFixed(3)} in a player's hands; ${area.map(([id, x]) => `${id} ${(x.hits / x.uses).toFixed(1)} a use (${x.uses}), ${Math.round((100 * x.damage) / total)}% of damage`).join('; ')}\n`);
  }
});
