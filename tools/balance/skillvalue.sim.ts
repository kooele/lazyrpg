// What each enemy skill is worth for its AP: in battles of each type's groups against the expected party, every time one of
// them acts, what each of its skills would be worth from where it stands, next to its basic attack (100%). Damage is what
// gets through to everyone it catches; debuffs and buffs count for what the AI reckons they save or add (ai.ts), poison and
// burning for what they'd take. How a skill should come out: docs/plans/enemy-skills.md.
//
//   [TYPES=a,b] [SEEDS=3] [SHARD=0 SHARDS=4] npx vitest run --config tools/balance/vitest.config.ts tools/balance/skillvalue.sim.ts
//   PART=report [SHARDS=4] [JSON=1]: a line a skill: AP, cooldown, its worth (damage + the rest), enemies caught, and how often it
//   was used when it could be.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { test } from 'vitest';
import { SKILLS, STATUSES } from '../../src/data/content';
import { ENEMIES, ENEMY_GROUPS, LOCATION_GROUPS } from '../../src/data/enemies';
import type { SkillDef } from '../../src/data/types';
import { aimPoints, buffValue, debuffWorth, runAiTurn } from '../../src/game/ai';
import { Battle, deploymentTiles, generateMix, makeUnit, type Unit } from '../../src/game/battle';
import { groupMixes, mixOf } from '../../src/game/board';
import { makeRng } from '../../src/game/character';
import { generateMap } from '../../src/game/maps';
import { questLevel } from '../../src/game/power';
import { ROUND_CAP, buildParty } from './sim';
import { actingOrder, partyTactics } from './tactics';

interface Use { ap: number; cooldown: number; chances: number; used: number; damage: number; rest: number; basic: number; caught: number }
type Report = Record<string, Record<string, Use>>;

/** What a skill is worth from where `u` stands, at its best aim: damage dealt, and what its statuses, healing and shields come to. */
function worthNow(b: Battle, u: Unit, skill: SkillDef): { damage: number; rest: number; caught: number } | null {
  const from = { x: u.x, y: u.y };
  let best: { damage: number; rest: number; caught: number } | null = null;
  for (const aim of aimPoints(b, u, skill, from)) {
    if (!b.canAim(u, skill, aim, from)) continue;
    let damage = 0, rest = 0, caught = 0;
    const targets = b.targetsOf(u, skill, aim, from);
    const more = skill.extraTargets && targets.length ? b.extraTargets(u, skill, targets, from) : [];
    for (const t of [...targets, ...more]) {
      if (t.team !== u.team && b.hiddenFrom(u, t)) continue;
      const hits = more.includes(t) && skill.extraTargets?.hits ? { ...skill, hits: skill.extraTargets.hits } : skill;
      const dealt = skill.hits?.length ? b.previewHits(u, hits, t).reduce((x, y) => x + y, 0) : 0;
      if (t.team !== u.team) { damage += dealt; caught++; } else damage -= dealt;
      for (const a of skill.applyStatus ?? []) {
        const def = STATUSES[a.status];
        const n = a.stacks ?? 1;
        if (t.team !== u.team && def.debuff) {
          const lands = 1 - b.resistChance(t, u) / 100;
          rest += lands * t.stats.health * (def.damagePctMaxHpPerStack ?? 0) * b.statusDamageShare(t, def.mitigated) * (def.decay ? n : n * a.turns);
          rest += lands * debuffWorth(b, u, t, a.status, a.turns, n, a.strength);
        } else if (t.team === u.team && !def.debuff) rest += buffValue(b, u, skill, from, t, a.status, a.turns);
      }
      if (skill.lifeSteal && b.healsLeft(u, skill) > 0) rest += Math.min(u.stats.health - u.hp, dealt * skill.lifeSteal) * 0.5;
      if (skill.heal && t === u) rest += Math.min(u.stats.health - u.hp, b.healAmount(u, skill, u));
      if (skill.shield && t === u) rest += b.shieldAmount(u, skill, u) * 0.5;
    }
    if (!best || damage + rest > best.damage + best.rest) best = { damage, rest, caught };
  }
  return best;
}

test.skipIf(!!process.env.PART)('skill value', () => {
  const only = process.env.TYPES?.split(',');
  const seeds = Number(process.env.SEEDS ?? 3);
  const [shard, shards] = [Number(process.env.SHARD ?? 0), Number(process.env.SHARDS ?? 1)];
  const report: Report = {};
  Object.keys(ENEMIES).filter((t) => !only || only.includes(t)).filter((_, i) => i % shards === shard).forEach((type) => {
    const quests = Object.keys(ENEMY_GROUPS).filter((g) => Object.values(LOCATION_GROUPS).some((w) => w[g]))
      .flatMap((g) => groupMixes(g).map((c) => mixOf(g, c))).filter((m) => m[type] > 0)
      .map((mix) => ({ mix, level: questLevel({ mix }) })).filter((q) => q.level <= 27).sort((x, y) => x.level - y.level);
    const picks = quests.length ? [0.3, 0.6, 0.9].map((f) => quests[Math.floor(f * (quests.length - 1))]) : [{ mix: { [type]: 1 }, level: 25 }];
    const mine: Record<string, Use> = report[type] = {};
    for (const { mix, level } of picks) for (let s = 0; s < seeds; s++) {
      const rng = makeRng(90_000 + s * 101 + Math.round(level * 10));
      const map = generateMap(rng);
      const members = buildParty({ level: Math.max(1, Math.min(25, Math.round(level))), quality: 'expected' }, rng);
      const foes = generateMix(mix, rng);
      const p = deploymentTiles(map, 'player', members.length), e = deploymentTiles(map, 'enemy', foes.length);
      const b = new Battle(map, [...members.map((c, i) => makeUnit(c, 'player', p[i])), ...foes.slice(0, e.length).map((c, i) => makeUnit(c, 'enemy', e[i]))], rng);
      const tactics = partyTactics(b);
      const perform = b.perform.bind(b);
      b.perform = (u, id, tile, aim2) => {
        if (u.character.enemyType === type && SKILLS[id] && id !== 'overwatch') {
          const basic = b.basicAttack(u);
          const plain = worthNow(b, u, basic);
          for (const sid of b.skillIds(u)) {
            const skill = b.def(u, sid);
            if (!SKILLS[sid] || skill.target === 'passive' || skill.target === 'move' || skill.stabilize || sid === 'overwatch' || skill.switchMode || skill.zone?.hidden || (skill.cone && !skill.cone.attack)) continue;
            const x = (mine[sid] ??= { ap: b.apCost(u, skill), cooldown: skill.cooldown, chances: 0, used: 0, damage: 0, rest: 0, basic: 0, caught: 0 });
            if (sid === id) x.used++;
            if (!b.isUsable(u, sid)) continue;
            const w = worthNow(b, u, skill);
            if (!w || (!w.caught && skill.affects !== 'ally')) continue;
            // Next to the basic attack from the same tile, or (out of its reach) what it would do to the nearest foe.
            const near = b.knownFoes(u).map((f) => f.foe).sort((m, n) => Math.hypot(m.x - u.x, m.y - u.y) - Math.hypot(n.x - u.x, n.y - u.y))[0];
            const ref = plain && plain.caught ? plain.damage + plain.rest : near ? b.previewHits(u, basic, near).reduce((m, n) => m + n, 0) : 0;
            if (!ref) continue;
            x.chances++;
            x.damage += w.damage; x.rest += w.rest; x.basic += ref; x.caught += w.caught;
          }
        }
        return perform(u, id, tile, aim2);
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
  });
  mkdirSync('tools/balance/out', { recursive: true });
  writeFileSync(`tools/balance/out/skillvalue-${shard}.json`, JSON.stringify(report));
});

test.skipIf(process.env.PART !== 'report')('report', () => {
  const all: Report = {};
  for (let s = 0; s < Number(process.env.SHARDS ?? 1); s++) Object.assign(all, JSON.parse(readFileSync(`tools/balance/out/skillvalue-${s}.json`, 'utf8')));
  const pct = (v: number) => `${Math.round(100 * v)}%`.padStart(5);
  for (const type of Object.keys(ENEMIES).filter((t) => all[t]).sort((a, b) => ENEMIES[a].level - ENEMIES[b].level)) {
    process.stdout.write(`${ENEMIES[type].name} (L${ENEMIES[type].level}, ${type})\n`);
    for (const [id, x] of Object.entries(all[type])) {
      process.stdout.write(x.chances ? `  ${id.padEnd(24)} ${x.ap} AP cd ${x.cooldown}  worth ${pct((x.damage + x.rest) / x.basic)} (${pct(x.damage / x.basic)} +${pct(x.rest / x.basic)})  catches ${(x.caught / x.chances).toFixed(1)}  used ${x.used}/${x.chances}\n` : `  ${id.padEnd(24)} ${x.ap} AP cd ${x.cooldown}  no chance  used ${x.used}\n`);
    }
  }
});
