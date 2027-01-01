// Enemy power factors, measured in battle with the game's own enemy types (src/data/enemies.json), then applied.
//
//   PART=measure [TYPES=a,b] [NAME=shard] npx vitest run --config tools/balance/vitest.config.ts tools/balance/factors.sim.ts
//     For each type: against each of the four duel builds (Guardian, Caster, Archer, Cleric) at about its duel level,
//     bisect for the multiple of its Health and attacks at which the adventurer wins half its one-on-one battles, and
//     compare it with the multiple the model calls even. The type's factor (its `power`) times that ratio (the median
//     over the builds) is how much stronger than its stats it fights with its abilities; what it summons is scaled
//     with it. Writes
//     out/factors-NAME.json.
//   PART=apply npx vitest run ... tools/balance/factors.sim.ts
//     Folds every out/factors-*.json into enemies.json: each type's `power`, then its stats scaled (Health and attacks
//     together) so it keeps its designed strength: a human an even match for an adventurer of its level (its duel
//     level is its level), a monster with a `worth` that many Renegades. Casters keep their adventurer's stats instead
//     (their skills carry them: apply prints their duel level, to tune their kits by). Run measure and apply twice: a
//     factor moves a little with the stats it was measured at.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { test } from 'vitest';
import { ENEMIES, WORTH_UNIT } from '../../src/data/enemies';
import { SKILLS } from '../../src/data/content';
import { STAT_KEYS, type Character, type EnemyDef, type Stats } from '../../src/data/types';
import { runAiTurn } from '../../src/game/ai';
import { Battle, deploymentTiles, makeEnemy, makeUnit } from '../../src/game/battle';
import { deriveStats, makeRng, type Rng } from '../../src/game/character';
import { generateMap } from '../../src/game/maps';
import { POWER, duelLevel, fighterValue, duelSkillFactor, referenceGearOdds, worth, type Fighter } from '../../src/game/power';
import { buildCharacter } from '../../src/game/reference';
import { gear } from '../../src/game/gear';
import { ROUND_CAP } from './sim';

const DUEL_BUILDS = POWER.referenceParty.slice(0, 4);
/** The two middle builds' factors this far apart (or more) don't agree on how strong a type is. */
const SPLIT = 1.6;
const N = Number(process.env.N ?? 24);
const STEPS = Number(process.env.STEPS ?? 9);

type Make = (rng: Rng) => Character;

/** Side A's win rate over n seeded one-on-one battles on random maps. */
function winRate(a: Make, b: Make, n: number, seed0: number): number {
  let wins = 0;
  for (let s = 0; s < n; s++) {
    const rng = makeRng(seed0 + s);
    const map = generateMap(rng);
    const pa = deploymentTiles(map, 'player', 1), pb = deploymentTiles(map, 'enemy', 1);
    const bt = new Battle(map, [makeUnit(a(rng), 'player', pa[0]), makeUnit(b(rng), 'enemy', pb[0])], rng);
    while (!bt.outcome() && bt.round <= ROUND_CAP) {
      for (const u of [...bt.readyUnits()]) if (u.alive && !bt.outcome()) runAiTurn(bt, u);
      if (bt.outcome()) break;
      bt.endPhase();
    }
    if (bt.outcome() === 'victory') wins++;
  }
  return wins / n;
}

const likelyTier = (L: number) => {
  const o = referenceGearOdds(L);
  return (Object.keys(o) as (keyof typeof o)[]).reduce((a, b) => (o[b] > o[a] ? b : a));
};
const reference = (build: string, L: number): Character => buildCharacter(build, L, 'profile', likelyTier(L));

/** A type's stats with Health, P.Atk and M.Atk times `m`. */
const scaled = (s: Stats, m: number): Stats => Object.fromEntries(STAT_KEYS.map((k) => [k, ['health', 'pAtk', 'mAtk'].includes(k) ? Math.round(s[k] * m) : s[k]])) as Stats;

let serial = 0;
/** A copy of an enemy type with scaled stats, registered under a new id (same skills, loadouts and passives). */
function scaledType(type: string, m: number): string {
  const id = `${type}__x${serial++}`;
  (ENEMIES as Record<string, EnemyDef>)[id] = { ...ENEMIES[type], id, stats: scaled(ENEMIES[type].stats, m) };
  return id;
}

/** Types a type's skills bring onto the field (Spawn Brood's spiders, Raise Dead's skeletons). */
const summonsOf = (type: string) => [...new Set([...ENEMIES[type].skills, ...ENEMIES[type].loadouts.flatMap((l) => l.skills)]
  .map((id) => SKILLS[id]?.summon?.type).filter((t): t is string => !!t))];

/** Run `f` with the types `type` summons scaled by `m` too (so its brood is as strong, relatively, as it is). */
function withSummonsScaled<T>(type: string, m: number, f: () => T): T {
  const saved = summonsOf(type).map((t) => [t, ENEMIES[t].stats] as const);
  for (const [t, st] of saved) ENEMIES[t].stats = scaled(st, m);
  try {
    return f();
  } finally {
    for (const [t, st] of saved) ENEMIES[t].stats = st;
  }
}

/** The middle of a list (the mean of the two middle values): one build that can't get at a type (a Statue) doesn't skew it. */
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : Math.sqrt(s[s.length / 2 - 1] * s[s.length / 2]);
};

const fighterOf = (def: EnemyDef, stats = def.stats, factor = def.power): Fighter => ({ stats, factor });

test.skipIf(process.env.PART !== 'measure')('measure', () => {
  const t0 = Date.now();
  const only = process.env.TYPES?.split(',');
  const out: Record<string, number> = {};
  for (const [id, def] of Object.entries(ENEMIES)) {
    if (only && !only.includes(id)) continue;
    const f = fighterOf(def);
    const L = Math.max(1, Math.min(25, Math.round(duelLevel([f]))));
    const qs = DUEL_BUILDS.map((b) => {
      const make = () => reference(b, L);
      const st = deriveStats(make());
      const even = fighterValue({ stats: st, factor: duelSkillFactor(b, L) }, f.stats.defense) / fighterValue(f, st.defense);
      let lo = Math.log(0.02), hi = Math.log(20);
      for (let i = 0; i < STEPS; i++) {
        const x = (lo + hi) / 2;
        const tid = scaledType(id, Math.exp(x));
        if (withSummonsScaled(id, Math.exp(x), () => winRate(make, (rng) => makeEnemy(tid, 1, rng), N, 9000)) >= 0.5) lo = x;
        else hi = x;
      }
      return even / Math.exp((lo + hi) / 2);
    });
    const q = median(qs);
    const sorted = [...qs].sort((a, b) => a - b);
    // Half the builds find it far stronger than the other half (a slow Stone Golem never catches an archer, and crushes
    // a fighter): the middle of that says nothing, so its power and stats stay as they are, for groupfit to correct.
    if (sorted.length === 4 && sorted[2] / sorted[1] > SPLIT) {
      process.stdout.write(`${id.padEnd(20)} L${String(L).padEnd(3)} ${qs.map((x) => x.toFixed(2)).join(' ')} -> the builds are split: kept\n`);
      continue;
    }
    out[id] = Math.round(def.power * q * 100) / 100;
    process.stdout.write(`${id.padEnd(20)} L${String(L).padEnd(3)} ${qs.map((x) => x.toFixed(2)).join(' ')} -> x${q.toFixed(2)}, power ${def.power} -> ${out[id]}  (${((Date.now() - t0) / 1000).toFixed(0)}s)\n`);
  }
  mkdirSync('tools/balance/out', { recursive: true });
  writeFileSync(`tools/balance/out/factors-${process.env.NAME ?? 'all'}.json`, JSON.stringify(out));
}, 7_200_000);

/** The multiple of `def`'s Health and attacks at which `score(stats)` hits `want` (score rising with the multiple). */
function solveScale(def: EnemyDef, score: (s: Stats) => number, want: number): number {
  let lo = Math.log(0.05), hi = Math.log(20);
  for (let i = 0; i < 60; i++) {
    const x = (lo + hi) / 2;
    if (score(scaled(def.stats, Math.exp(x))) < want) lo = x;
    else hi = x;
  }
  return Math.exp((lo + hi) / 2);
}

/** Casters (human types written as a Caster or Cleric): they keep the adventurer's stats (see apply). */
const isCaster = (d: EnemyDef) => !!d.adventurer && ['caster', 'cleric'].includes(d.adventurer.build);

/** The stats of the adventurer a human type is written as: its build at its level, talent C, its own gear. */
function adventurerStats(d: EnemyDef): Stats {
  const a = d.adventurer!;
  const c = buildCharacter(a.build, d.level, 'C', a.quality);
  c.weapon = gear(a.weapon, a.quality);
  c.offhand = a.offhand ? gear(a.offhand, a.quality) : null;
  c.armor = a.armor && a.armor !== 'none' ? gear(a.armor, a.quality) : null;
  const s = deriveStats(c);
  return Object.fromEntries(STAT_KEYS.map((k) => [k, Math.round(s[k])])) as Stats;
}

/** Stats rounded as enemies.json writes them: Health to 10, attacks to 5. */
const tidy = (s: Stats): Stats => ({ ...s, health: Math.round(s.health / 10) * 10, pAtk: Math.round(s.pAtk / 5) * 5, mAtk: Math.round(s.mAtk / 5) * 5 });

test.skipIf(process.env.PART !== 'apply')('apply', () => {
  const factors: Record<string, number> = {};
  for (const f of readdirSync('tools/balance/out').filter((x) => /^factors-.*\.json$/.test(x))) Object.assign(factors, JSON.parse(readFileSync(`tools/balance/out/${f}`, 'utf8')));
  const path = 'src/data/enemies.json';
  let text = readFileSync(path, 'utf8');
  const next: Record<string, { power: number; stats: Stats }> = {};
  const powerOf = (id: string) => factors[id] ?? ENEMIES[id].power;
  // Humans first (the Renegade is the unit monsters' worth is counted in): an even match for an adventurer of their
  // level. Casters keep the adventurer's stats: their skills carry them (tune their kits until the duel level fits).
  const humans = Object.values(ENEMIES).filter((d) => d.adventurer && !d.id.includes('__'));
  for (const d of humans) {
    const power = powerOf(d.id);
    if (isCaster(d)) {
      const stats = { ...adventurerStats(d), mana: 0 };
      next[d.id] = { power, stats };
      process.stdout.write(`CASTER ${d.id}: level ${d.level}, duel level ${duelLevel([{ stats, factor: power }]).toFixed(2)} at power ${power}\n`);
      continue;
    }
    const x = solveScale(d, (s) => duelLevel([{ stats: s, factor: power }]), d.level);
    next[d.id] = { power, stats: tidy(scaled(d.stats, x)) };
  }
  const unit = { stats: next[WORTH_UNIT]?.stats ?? ENEMIES[WORTH_UNIT].stats, factor: powerOf(WORTH_UNIT) };
  for (const d of Object.values(ENEMIES)) {
    if (d.adventurer || d.id.includes('__')) continue;
    const power = powerOf(d.id);
    // Not measured (the builds were split, or it was left out): as it is.
    const stats = d.worth === undefined || factors[d.id] === undefined ? d.stats : tidy(scaled(d.stats, solveScale(d, (s) => worth({ stats: s, factor: power }, unit), d.worth)));
    next[d.id] = { power, stats };
  }
  const lines: string[] = [];
  for (const [id, n] of Object.entries(next)) {
    const start = text.indexOf(`\n    "${id}": {\n`);
    if (start < 0) throw new Error(`no block for ${id}`);
    const end = text.indexOf('\n    }', start);
    let block = text.slice(start, end);
    block = block.replace(/"power": [0-9.]+/, `"power": ${n.power}`);
    const stats = `"stats": {${STAT_KEYS.filter((k) => n.stats[k] || ['health', 'pAtk', 'defense', 'resist', 'movement', 'vision'].includes(k)).map((k) => `"${k}": ${n.stats[k]}`).join(', ')}}`;
    block = block.replace(/"stats": \{[^}]*\}/, stats);
    text = text.slice(0, start) + block + text.slice(end);
    const d = ENEMIES[id];
    lines.push(`${id.padEnd(20)} power ${d.power} -> ${n.power}, Health ${d.stats.health} -> ${n.stats.health}, P.Atk ${d.stats.pAtk} -> ${n.stats.pAtk}, M.Atk ${d.stats.mAtk} -> ${n.stats.mAtk}`);
  }
  JSON.parse(text);
  writeFileSync(path, text);
  process.stdout.write(lines.join('\n') + '\n');
});
