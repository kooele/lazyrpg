// Battles for the enemy rework (docs/plans/enemy-rework.md), AI on both sides, on random maps.
//
//   PART=factors npx vitest run --config tools/balance/vitest.config.ts tools/balance/bestiary-battles.sim.ts
//     Skill factors: how much stronger than its stats an adventurer fights, one on one against a generic monster (the
//     value of the monster it beats half the time over the value the model gives its even match). Each reference
//     build at levels 1 to 25, and each human type of the roster. Writes bestiary-battles.json (bestiary.ts reads it).
//     PLAIN=1 also measures the reference builds without their skills and passives (stats only), for comparison.
//     BUILDS=guardian,caster measures only those builds (no human types) into out/factors-NAME.json, to run in parallel.
//   PART=checks ...
//     Roleplay checks: fights the plan promises (a recruit against two wolves, a knight against a troll, a champion
//     against a squad of soldiers), with the roster's solved stats. Writes the plan's <!-- bestiary:battles --> table.
//     Monsters fight with their abilities that are existing skills (new skills and mechanics are left out); humans
//     fight as the adventurers they are written as, with their build's skills.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { test } from 'vitest';
import { ENEMIES } from '../../src/data/enemies';
import { SKILLS } from '../../src/data/content';
import { STAT_KEYS, type Character, type EnemyDef, type Stats } from '../../src/data/types';
import { runAiTurn } from '../../src/game/ai';
import { Battle, deploymentTiles, makeEnemy, makeUnit } from '../../src/game/battle';
import { deriveStats, makeRng, type Rng } from '../../src/game/character';
import { generateMap } from '../../src/game/maps';
import { POWER, referenceGearOdds } from '../../src/game/power';
import { buildCharacter } from '../../src/game/reference';
import { BATTLES, DOC, FACTORS, adventurerOf, buildFactor, duelLevel, loadRoster, replaceSection, value, type Roster } from './bestiary';
import { ROUND_CAP } from './sim';

// ---- battles -------------------------------------------------------------------------------------------------------

let serial = 0;
/** Battles a step when bisecting for an even match (N=12 for a quick look). */
const DUELS = Number(process.env.N ?? 24);
/** Register a test enemy type (level 1) and return its id. */
function addEnemy(st: Partial<Stats>, ai: string, skills: string[], name = 'test', weapon?: string): string {
  const id = `bb${serial++}`;
  const stats = Object.fromEntries(STAT_KEYS.map((k) => [k, st[k] ?? 0])) as Stats;
  if (!stats.vision) stats.vision = 6;
  (ENEMIES as Record<string, EnemyDef>)[id] = {
    id, name, category: 'monster', level: 1, power: 1, ai: ai as EnemyDef['ai'], abilities: [],
    art: { kind: 'wolf' }, stats, skills: weapon ? [] : skills,
    loadouts: weapon ? [{ name, weight: 1, weapon, skills }] : [], gearQuality: 'crude', tags: [], drops: [],
    weaponSkillUse: weapon ? 'basic' : 'all',
  } satisfies EnemyDef;
  return id;
}

/** The weapon a type that attacks with one fights with here: its first loadout's, or the one it is described with. */
const WEAPON: Record<string, string> = {
  kobold: 'spear', goblin: 'spear', hobgoblin: 'sword_shield', gnoll: 'mace_shield', orc: 'sword_shield', lizardfolk: 'spear',
  skeleton: 'sword_shield', death_knight: 'greatsword', hobgoblin_captain: 'sword_shield', orc_warchief: 'greatsword',
};

/**
 * A roster monster as a test enemy type: its solved stats (times `m` for Health and attacks), its ai, and its
 * abilities that are existing skills. A basic attack that isn't built yet is stood in by Maul (Spectral Touch for
 * types that hit harder with magic); types that attack with
 * a weapon fight with WEAPON's.
 */
function monsterDef(R: Roster, stats: Stats, type: string, m = 1): string {
  const t = R.types[type];
  const built = t.abilities.map((a) => a.skill).filter((x): x is string => !!x && !!SKILLS[x] && x !== 'basic_attack');
  const first = t.abilities[0].skill;
  const armed = !!t.loadouts || first === 'basic_attack';
  const weapon = armed ? WEAPON[type] : undefined;
  if (armed && !weapon) throw new Error(`${type}: no weapon to fight with`);
  const standIn = stats.mAtk > stats.pAtk ? 'spectral_touch' : 'maul';
  const skills = weapon || (first && SKILLS[first]) ? built : [standIn, ...built];
  const st = { ...stats, health: Math.round(stats.health * m), pAtk: Math.round(stats.pAtk * m), mAtk: Math.round(stats.mAtk * m) };
  return addEnemy(st, t.ai, skills, t.name, weapon);
}

type Make = (rng: Rng) => Character;

/** Side A's win rate over n seeded battles, A on the player's side. */
function winRate(a: Make[], b: Make[], n: number, seed0: number): number {
  let wins = 0;
  for (let s = 0; s < n; s++) {
    const rng = makeRng(seed0 + s);
    const map = generateMap(rng);
    const A = a.map((m) => m(rng)), B = b.map((m) => m(rng));
    const pa = deploymentTiles(map, 'player', A.length), pb = deploymentTiles(map, 'enemy', B.length);
    const units = [...A.slice(0, pa.length).map((c, i) => makeUnit(c, 'player', pa[i])), ...B.slice(0, pb.length).map((c, i) => makeUnit(c, 'enemy', pb[i]))];
    const bt = new Battle(map, units, rng);
    while (!bt.outcome() && bt.round <= ROUND_CAP) {
      for (const u of [...bt.readyUnits()]) {
        if (!u.alive || bt.outcome()) continue;
        runAiTurn(bt, u);
      }
      if (bt.outcome()) break;
      bt.endPhase();
    }
    if (bt.outcome() === 'victory') wins++;
  }
  return wins / n;
}

/** The gear tier a reference adventurer most likely has at a level. */
const likelyTier = (L: number) => {
  const o = referenceGearOdds(L);
  return (Object.keys(o) as (keyof typeof o)[]).reduce((a, b) => (o[b] > o[a] ? b : a));
};
const reference = (build: string, L: number, skills = true): Character => {
  const c = buildCharacter(build, L, 'profile', likelyTier(L));
  if (!skills) {
    c.skillIds = [];
    delete c.passiveIds;
  }
  return c;
};

// ---- skill factors -------------------------------------------------------------------------------------------------

/** The generic monster of the skill factors: a beast that mauls, scaled by Health and P.Atk together. */
const GENERIC: Partial<Stats> = { health: 1000, pAtk: 200, defense: 50, resist: 30, movement: 20, vision: 6 };
const genericStats = (m: number) => Object.fromEntries(STAT_KEYS.map((k) => [k, k === 'health' || k === 'pAtk' ? Math.round((GENERIC[k] ?? 0) * m) : GENERIC[k] ?? 0])) as Stats;

/**
 * An adventurer's skill factor: bisect for the generic monster it beats half the time (one on one, DUELS battles a
 * step), as a multiple of the one the model calls an even match for its stats.
 */
function skillFactor(make: () => Character): number {
  const st = deriveStats(make());
  const g1 = genericStats(1);
  const even = value({ stats: st }, g1.defense) / value({ stats: g1 }, st.defense);
  let lo = Math.log(0.25), hi = Math.log(6);
  for (let i = 0; i < 9; i++) {
    const x = (lo + hi) / 2;
    const id = addEnemy(genericStats(even * Math.exp(x)), 'beast', ['maul']);
    if (winRate([make], [(rng) => makeEnemy(id, 1, rng)], DUELS, 9000) >= 0.5) lo = x;
    else hi = x;
  }
  return Math.round(Math.exp((lo + hi) / 2) * 100) / 100;
}

const LEVELS = [1, 4, 8, 12, 16, 20, 25];

test.skipIf(process.env.PART !== 'factors')('factors', () => {
  const t0 = Date.now();
  const { R } = loadRoster();
  const builds: Record<string, Record<string, number>> = {};
  const plain: Record<string, Record<string, number>> = {};
  const only = process.env.BUILDS?.split(',');
  for (const b of only ?? POWER.referenceParty) {
    builds[b] = {};
    for (const L of LEVELS) builds[b][L] = skillFactor(() => reference(b, L));
    process.stdout.write(`${b.padEnd(9)} ${LEVELS.map((L) => `L${L} ${builds[b][L].toFixed(2)}`).join('  ')}  (${((Date.now() - t0) / 1000).toFixed(0)}s)\n`);
    if (process.env.PLAIN) {
      plain[b] = {};
      for (const L of LEVELS) plain[b][L] = skillFactor(() => reference(b, L, false));
      process.stdout.write(`${'  no skills'.padEnd(9)} ${LEVELS.map((L) => `L${L} ${plain[b][L].toFixed(2)}`).join('  ')}\n`);
    }
  }
  if (only) {
    mkdirSync('tools/balance/out', { recursive: true });
    writeFileSync(`tools/balance/out/factors-${process.env.NAME ?? only.join('-')}.json`, JSON.stringify(builds));
    return;
  }
  const types: Record<string, number> = Object.fromEntries(Object.entries(FACTORS.types).filter(([id]) => !R.types[id]?.adventurer));
  for (const [id, t] of Object.entries(R.types)) {
    if (!t.adventurer) continue;
    types[id] = skillFactor(() => adventurerOf(t.adventurer!));
    process.stdout.write(`${id.padEnd(18)} ${types[id].toFixed(2)}\n`);
  }
  const out = { _readme: 'Written by tools/balance/bestiary-battles.sim.ts (PART=factors). Skill factors: how much stronger than its stats an adventurer fights one on one (see that file).', builds, types, ...(process.env.PLAIN ? { plain } : FACTORS.plain ? { plain: FACTORS.plain } : {}) };
  writeFileSync(BATTLES, JSON.stringify(out, null, 1) + '\n');
});

// ---- monster factors -----------------------------------------------------------------------------------------------

/** The builds the Duel column averages (bestiary.ts duelLevel): the first four of the reference party. */
const DUEL_BUILDS = POWER.referenceParty.slice(0, 4);

/**
 * A monster's factor: against each duel build at (about) its Duel level, bisect for the multiple of its Health and
 * attacks at which the adventurer wins half the time, and compare it with the multiple the model calls even. The
 * factor (geometric mean over the builds) times the current one is how much stronger than its stats it fights with
 * its built abilities. Results go to out/monsters-NAME.json; PART=merge folds them into bestiary-battles.json.
 */
test.skipIf(process.env.PART !== 'monsters')('monsters', () => {
  const t0 = Date.now();
  const { R, fighter } = loadRoster();
  const only = process.env.TYPES?.split(',');
  const out: Record<string, number> = {};
  for (const [id, t] of Object.entries(R.types)) {
    if (t.adventurer || (only && !only.includes(id))) continue;
    const f = fighter(id);
    const L = Math.max(1, Math.min(25, Math.round(duelLevel([f]))));
    // The battle leaves out abilities that aren't built, so compare with the measured factor alone (not power).
    const fm = { ...f, factor: FACTORS.types[id] ?? 1 };
    const qs = DUEL_BUILDS.map((b) => {
      const make = () => reference(b, L);
      const st = deriveStats(make());
      const even = value({ stats: st, factor: buildFactor(b, L) }, f.stats.defense) / value(fm, st.defense);
      let lo = Math.log(0.1), hi = Math.log(10);
      for (let i = 0; i < 9; i++) {
        const x = (lo + hi) / 2;
        const tid = monsterDef(R, f.stats, id, Math.exp(x));
        if (winRate([make], [(rng) => makeEnemy(tid, 1, rng)], DUELS, 9000) >= 0.5) lo = x;
        else hi = x;
      }
      return even / Math.exp((lo + hi) / 2);
    });
    const q = Math.exp(qs.reduce((a, b) => a + Math.log(b), 0) / qs.length);
    out[id] = Math.round((FACTORS.types[id] ?? 1) * q * 100) / 100;
    process.stdout.write(`${id.padEnd(20)} at L${L}: ${qs.map((x) => x.toFixed(2)).join(' ')} -> x${q.toFixed(2)}, factor ${out[id]}  (${((Date.now() - t0) / 1000).toFixed(0)}s)\n`);
  }
  mkdirSync('tools/balance/out', { recursive: true });
  writeFileSync(`tools/balance/out/monsters-${process.env.NAME ?? 'all'}.json`, JSON.stringify(out));
});

test.skipIf(process.env.PART !== 'merge')('merge', () => {
  const types = { ...FACTORS.types };
  for (const f of readdirSync('tools/balance/out').filter((x) => /^monsters-.*\.json$/.test(x))) Object.assign(types, JSON.parse(readFileSync(`tools/balance/out/${f}`, 'utf8')));
  writeFileSync(BATTLES, JSON.stringify({ ...FACTORS, types }, null, 1) + '\n');
});

// ---- roleplay checks -----------------------------------------------------------------------------------------------

/** One side of a check: some of a roster type, or one reference adventurer of a level (each build in turn). */
type Side = { type: string; n?: number } | { level: number };
interface Check { a: Side; b: Side; note: string }

const CHECKS: Check[] = [
  { a: { type: 'thug' }, b: { type: 'grey_wolf' }, note: 'a wolf beats someone with no training' },
  { a: { level: 1 }, b: { type: 'grey_wolf' }, note: 'and is about even for a level-1 adventurer' },
  { a: { level: 1 }, b: { type: 'grey_wolf', n: 2 }, note: 'two wolves beat any level-1 adventurer' },
  { a: { type: 'thug' }, b: { type: 'feral_dog' }, note: 'a feral dog is weaker than a man' },
  { a: { type: 'thug' }, b: { type: 'giant_rat', n: 2 }, note: 'it takes two giant rats to beat one' },
  { a: { type: 'renegade' }, b: { type: 'thug', n: 4 }, note: 'a trained soldier beats four untrained thugs' },
  { a: { type: 'renegade' }, b: { type: 'grey_wolf', n: 3 }, note: 'and fights off three wolves' },
  { a: { type: 'renegade' }, b: { type: 'grey_wolf', n: 5 }, note: 'but not a pack of five' },
  { a: { type: 'renegade' }, b: { type: 'brown_bear' }, note: 'a bear is too much for a trained soldier' },
  { a: { level: 12 }, b: { type: 'brown_bear' }, note: 'a veteran in plate beats one; a mage alone does not' },
  { a: { type: 'black_knight' }, b: { type: 'troll' }, note: 'a troll is more than a knight can handle' },
  { a: { level: 20 }, b: { type: 'troll' }, note: 'heroes in armor beat one' },
  { a: { type: 'black_knight' }, b: { type: 'renegade', n: 4 }, note: 'a knight beats four trained soldiers' },
  { a: { type: 'warlord' }, b: { type: 'renegade', n: 5 }, note: 'a champion, five' },
  { a: { type: 'warlord' }, b: { type: 'renegade', n: 6 }, note: 'but not six' },
  { a: { type: 'warlord' }, b: { type: 'wyvern' }, note: 'no human of the roster stands against a wyvern' },
  { a: { type: 'warlord' }, b: { type: 'hill_giant' }, note: 'or a giant' },
  { a: { level: 25 }, b: { type: 'wyvern' }, note: 'only the greatest heroes in armor do' },
];

test.skipIf(process.env.PART !== 'checks')('checks', () => {
  const N = Number(process.env.N ?? 40);
  const { R, fighter } = loadRoster();
  // Monsters as test enemy types: solved stats, ai, and the abilities that are existing skills (the first is the basic attack).
  const ids: Record<string, string> = {};
  const makerOf = (type: string): Make => {
    const t = R.types[type];
    if (t.adventurer) return () => adventurerOf(t.adventurer!);
    ids[type] ??= monsterDef(R, fighter(type).stats, type);
    const id = ids[type];
    return (rng) => makeEnemy(id, 1, rng);
  };
  const plural = (w: string) => (w.endsWith('f') ? `${w.slice(0, -1)}ves` : /[^aeiou]y$/.test(w) ? `${w.slice(0, -1)}ies` : `${w}s`);
  const label = (s: Side) => ('level' in s ? `Level-${s.level} Adventurer` : (s.n ?? 1) > 1 ? `${s.n} ${plural(R.types[s.type].name)}` : R.types[s.type].name);
  const sideMakers = (s: Side): Make[][] => ('level' in s
    ? POWER.referenceParty.map((b) => [() => reference(b, s.level)])
    : [Array.from({ length: s.n ?? 1 }, () => makerOf(s.type))]);
  const rows: string[] = [];
  CHECKS.forEach((c, i) => {
    const as = sideMakers(c.a), bs = sideMakers(c.b);
    const rates = as.flatMap((a) => bs.map((b) => winRate(a, b, N, 20000 + 100 * i)));
    const avg = rates.reduce((x, y) => x + y, 0) / rates.length;
    const pct = (x: number) => `${Math.round(x * 100)}%`;
    const spread = rates.length > 1 ? ` (${POWER.referenceParty.map((b, j) => `${b[0].toUpperCase() + b.slice(1)} ${pct(rates[j])}`).join(', ')})` : '';
    const line = `| ${label(c.a)} | ${label(c.b)} | ${pct(avg)}${spread} | ${c.note} |`;
    rows.push(line);
    process.stdout.write(line + '\n');
  });
  const md = '| Fighter | Against | Fighter Wins | Meant to Show |\n|---|---|---|---|\n' + rows.join('\n');
  if (process.env.BESTIARY_WRITE !== '0') writeFileSync(DOC, replaceSection(readFileSync(DOC, 'utf8'), 'battles', md));
});
