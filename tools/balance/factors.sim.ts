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
//     Folds every out/factors-*.json into enemies.json: each type's `power`, then its Armor and Resist as designed
//     (design.json) and the Health that keeps its designed strength (health.ts): a human an even match for an adventurer of
//     its level (its duel level is its level), a monster a typical quest for the level it's meant for (design.json quest).
//     Lists those whose Health would leave its range. Run measure and apply twice: a factor moves a little with the stats it was measured at.
//     KEEP_POWER=1: power as it is (after changing design.json, or the party). TYPES=a,b: only these, the rest as they are.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { test } from 'vitest';
import { ENEMIES, WORTH_UNIT } from '../../src/data/enemies';
import { SKILLS } from '../../src/data/content';
import { STAT_KEYS, type Character, type EnemyDef, type Stats } from '../../src/data/types';
import { runAiTurn } from '../../src/game/ai';
import { Battle, deploymentTiles, makeEnemy, makeUnit } from '../../src/game/battle';
import { deriveStats, makeRng, type Rng } from '../../src/game/character';
import { generateMap } from '../../src/game/maps';
import { POWER, duelLevel, fighterValue, duelSkillFactor, referenceGearOdds, typicalLevel, worth, type Fighter } from '../../src/game/power';
import { buildCharacter } from '../../src/game/reference';
import { DESIGN, report, solveHealth, writeEnemies } from './health';
import { ROUND_CAP } from './sim';

const DUEL_BUILDS = POWER.referenceParty.slice(0, 4);
/** The two middle builds' factors this far apart (or more) don't agree on how strong a type is. */
const SPLIT = 1.6;
/** The highest level an enemy can have. */
const MAX_LEVEL = POWER.range[1];
const N = Number(process.env.N ?? 24);
const STEPS = Number(process.env.STEPS ?? 9);

type Make = (rng: Rng) => Character;

/** Does side A win at least half of n seeded one-on-one battles on random maps? (Stops as soon as the rest can't change the answer.) */
function winsHalf(a: Make, b: Make, n: number, seed0: number): boolean {
  let wins = 0;
  for (let s = 0; s < n && 2 * wins < n && 2 * (wins + n - s) >= n; s++) {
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
  return 2 * wins >= n;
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
        if (withSummonsScaled(id, Math.exp(x), () => winsHalf(make, (rng) => makeEnemy(tid, 1, rng), N, 9000))) lo = x;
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

test.skipIf(process.env.PART !== 'apply')('apply', () => {
  const factors: Record<string, number> = {};
  for (const f of process.env.KEEP_POWER ? [] : readdirSync('tools/balance/out').filter((x) => /^factors-.*\.json$/.test(x))) Object.assign(factors, JSON.parse(readFileSync(`tools/balance/out/${f}`, 'utf8')));
  const next: Record<string, { power: number; stats: Stats; level?: number; worth?: number }> = {};
  const notes: Record<string, string> = {};
  const powerOf = (id: string) => factors[id] ?? ENEMIES[id].power;
  const solve = (d: EnemyDef, strength: (s: Stats, power: number) => number, want: number) => {
    const power = powerOf(d.id);
    const { stats, note } = solveHealth(d.id, d.stats, (s) => strength(s, power), want);
    next[d.id] = { power, stats };
    if (note) notes[d.id] = note;
  };
  for (const d of Object.values(ENEMIES)) {
    const quest = DESIGN[d.id].quest;
    if (quest) solve(d, (s, factor) => typicalLevel([{ stats: s, factor, weight: quest[0] }]), quest[1]);
    else solve(d, (s, factor) => duelLevel([{ stats: s, factor }]), d.level);
  }
  // What comes of it for a monster: the level of adventurer it's an even match for (shown on it), and how many Renegades it's worth.
  const unit = { stats: next[WORTH_UNIT].stats, factor: next[WORTH_UNIT].power };
  for (const d of Object.values(ENEMIES)) if (!d.adventurer) {
    const f = { stats: next[d.id].stats, factor: next[d.id].power };
    next[d.id].level = Math.max(1, Math.min(MAX_LEVEL, Math.round(duelLevel([f]))));
    next[d.id].worth = Math.round(worth(f, unit) * 100) / 100;
  }
  // TYPES: only these (one settled by hand), the rest as they are.
  const only = process.env.TYPES?.split(',');
  const picked = <T>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).filter(([id]) => !only || only.includes(id)));
  process.stdout.write(writeEnemies(picked(next)).join('\n') + report(picked(notes)));
});
