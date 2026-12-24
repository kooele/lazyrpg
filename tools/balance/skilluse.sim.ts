// Do enemies use their skills? For every enemy type, in battles of its groups against the expected party: how often each
// active skill was ready with something to use it on, how often it was used then, and what AP it left unspent that a
// skill could have used.
//
//   [TYPES=a,b] [SEEDS=4] [MIXES=3] [SHARD=0 SHARDS=4] [NAME=x] npx vitest run --config tools/balance/vitest.config.ts tools/balance/skilluse.sim.ts
//     Prints a line a skill and writes out/skilluse-NAME.json. PART=report NAMES=a,b adds up several shards' files.
//   A skill under LOW (5%) of its chances is marked "<<". Not always a fault: a self-buff has a chance every turn.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { test } from 'vitest';
import { ENEMIES, ENEMY_GROUPS, LOCATION_GROUPS } from '../../src/data/enemies';
import { SKILLS, hasTag } from '../../src/data/content';
import { runAiTurn } from '../../src/game/ai';
import { Battle, deploymentTiles, generateMix, makeUnit, type Unit } from '../../src/game/battle';
import { groupMixes, mixOf } from '../../src/game/board';
import { makeRng } from '../../src/game/character';
import type { Point } from '../../src/game/grid';
import { generateMap } from '../../src/game/maps';
import { questLevel } from '../../src/game/power';
import { ROUND_CAP, buildParty } from './sim';
import { actingOrder, partyTactics } from './tactics';

/** Per skill: turns it was ready, turns it had something to be used on, times used; per type: its turns, and those ended with AP a skill could have used. */
interface Use { ready: number; chance: number; used: number; usedOff: number }
interface TypeUse { battles: number; turns: number; wasted: number; wastedOn: Record<string, number>; skills: Record<string, Use> }
type Report = Record<string, TypeUse>;

const LOW = 0.05;

/** Could `u` use the skill on someone from one of `from` (a foe for attacks and debuffs, anyone on its side for support)? */
function hasUse(b: Battle, u: Unit, id: string, from: Point[]): boolean {
  const skill = b.def(u, id);
  if (!b.isUsable(u, id) || !b.canPay(u, skill)) return false;
  if (skill.toggleStatus) return true;
  if (skill.summon) return b.summonCount(u, skill.summon) > 0;
  const foes = b.knownFoes(u).map((f) => f.foe);
  if (!foes.length) return false;
  if (skill.cone && !skill.cone.attack) return true;
  if (skill.zone) return foes.some((f) => from.some((p) => Math.hypot(f.x - p.x, f.y - p.y) <= 8));
  if (skill.affects === 'ally') return !skill.heal || u.hp < u.stats.health * 0.75;
  return from.some((p) => (skill.target === 'self' ? [p] : foes).some((aim) => b.canAim(u, skill, aim, p) && b.targetsOf(u, skill, aim, p).some((t) => t.team !== u.team && !b.hiddenFrom(u, t))));
}

const actives = (b: Battle, u: Unit) => b.skillIds(u).filter((id) => { const s = SKILLS[id]; return s && s.target !== 'passive' && s.target !== 'move' && !s.stabilize && id !== 'overwatch' && !s.switchMode; });

test.skipIf(!!process.env.PART)('skill use', () => {
  const only = process.env.TYPES?.split(',');
  const seeds = Number(process.env.SEEDS ?? 4);
  const [shard, shards] = [Number(process.env.SHARD ?? 0), Number(process.env.SHARDS ?? 1)];
  const report: Report = {};
  Object.keys(ENEMIES).filter((t) => !only || only.includes(t)).filter((_, i) => i % shards === shard).forEach((type) => {
    // Up to three quests of its groups: a weak, a middling and a strong mix that has it (MIXES=1: the middling one).
    const quests = Object.keys(ENEMY_GROUPS).filter((g) => Object.values(LOCATION_GROUPS).some((w) => w[g]))
      .flatMap((g) => groupMixes(g).map((c) => mixOf(g, c))).filter((m) => m[type] > 0)
      .map((mix) => ({ mix, level: questLevel({ mix }) })).filter((q) => q.level <= 28).sort((x, y) => x.level - y.level);
    const picks = quests.length ? (process.env.MIXES === '1' ? [0.5] : [0.15, 0.5, 0.85]).map((f) => quests[Math.floor(f * (quests.length - 1))]) : [{ mix: { [type]: 1 }, level: Math.min(25, ENEMIES[type].level) }];
    if (!picks.length) return;
    const tu: TypeUse = report[type] = { battles: 0, turns: 0, wasted: 0, wastedOn: {}, skills: {} };
    const use = (id: string) => (tu.skills[id] ??= { ready: 0, chance: 0, used: 0, usedOff: 0 });
    for (const { mix, level } of picks) for (let s = 0; s < seeds; s++) {
      const rng = makeRng(70_000 + s * 101 + level);
      const map = generateMap(rng);
      const members = buildParty({ level: Math.max(1, Math.min(25, Math.round(level))), quality: 'expected' }, rng);
      const foes = generateMix(mix, rng);
      const p = deploymentTiles(map, 'player', members.length), e = deploymentTiles(map, 'enemy', foes.length);
      const b = new Battle(map, [...members.map((c, i) => makeUnit(c, 'player', p[i])), ...foes.slice(0, e.length).map((c, i) => makeUnit(c, 'enemy', e[i]))], rng);
      const tactics = partyTactics(b);
      tu.battles++;
      let now: { u: Unit; chances: Set<string> } | null = null;
      const perform = b.perform.bind(b);
      b.perform = (u, id, tile, aim2) => {
        if (now?.u === u && SKILLS[id] && id !== 'overwatch') {
          const x = use(id);
          x.used++;
          if (!now.chances.has(id)) x.usedOff++;
        }
        return perform(u, id, tile, aim2);
      };
      while (!b.outcome() && b.round <= ROUND_CAP) {
        for (const u of actingOrder(b, b.readyUnits())) {
          if (!u.alive || b.outcome()) continue;
          if (u.team === 'player') tactics.turn(u);
          if (u.team !== 'enemy' || u.character.enemyType !== type) { runAiTurn(b, u); continue; }
          const from: Point[] = b.canMove(u) ? [...b.reachable(u).keys()].map((k) => { const [x, y] = k.split(',').map(Number); return { x, y }; }) : [{ x: u.x, y: u.y }];
          tu.turns++;
          const chances = new Set<string>();
          for (const id of actives(b, u)) {
            if (!b.isUsable(u, id)) { use(id); continue; }
            use(id).ready++;
            if (hasUse(b, u, id, from)) { use(id).chance++; chances.add(id); }
          }
          now = { u, chances };
          runAiTurn(b, u);
          now = null;
          if (u.alive && !b.outcome() && u.ap > 0 && !u.bonusMove && !u.overwatch) {
            // `wait` ends the turn with AP left: only a fault if a skill still had a use from here.
            const acted = u.acted;
            u.acted = false;
            const could = actives(b, u).filter((id) => !SKILLS[id].toggleStatus && b.def(u, id).ap !== 0 && b.def(u, id).affects === 'enemy' && hasUse(b, u, id, [{ x: u.x, y: u.y }]));
            u.acted = acted;
            if (could.length) { tu.wasted++; for (const id of could) tu.wastedOn[id] = (tu.wastedOn[id] ?? 0) + 1; }
          }
        }
        if (b.outcome()) break;
        b.endPhase();
      }
    }
  });
  mkdirSync('tools/balance/out', { recursive: true });
  writeFileSync(`tools/balance/out/skilluse-${process.env.NAME ?? shard}.json`, JSON.stringify(report));
  if (shards === 1) print(report);
});

function print(report: Report): void {
  const out: string[] = [];
  for (const type of Object.keys(ENEMIES).filter((t) => report[t])) {
    const r = report[type];
    out.push(`${ENEMIES[type].name} (${type}, level ${ENEMIES[type].level}, ${ENEMIES[type].ai}): ${r.turns} turns in ${r.battles} battles${r.wasted ? `; ${r.wasted} turns ended with AP to spare for ${Object.entries(r.wastedOn).map(([k, v]) => `${k} ${v}`).join(', ')}` : ''}`);
    for (const [id, x] of Object.entries(r.skills)) {
      out.push(`    ${id.padEnd(22)} ready ${String(x.ready).padStart(5)}  chances ${String(x.chance).padStart(5)}  used ${String(x.used).padStart(5)}  ${(x.chance ? `${Math.round((100 * x.used) / x.chance)}%` : '-').padStart(5)}${x.used < LOW * x.chance || !x.used ? ' <<' : ''}${hasTag(SKILLS[id], 'free') ? ' (free)' : ''}`);
    }
  }
  process.stdout.write(`${out.join('\n')}\n`);
}

test.skipIf(process.env.PART !== 'report')('report', () => {
  const all: Report = {};
  for (const n of (process.env.NAMES ?? '0,1,2,3').split(',')) Object.assign(all, JSON.parse(readFileSync(`tools/balance/out/skilluse-${n}.json`, 'utf8')));
  print(all);
});
