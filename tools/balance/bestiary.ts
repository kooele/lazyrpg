// The enemy rework's strength model and draft roster (docs/plans/enemy-rework.json), shared by bestiary.sim.ts (the
// plan's tables) and bestiary-battles.sim.ts (skill factors and battle checks).
//
// The model is power.ts's, with three changes (see the plan, "Changes to the Strength Model"):
//  - Defense counts once. A fighter's value against a side is sqrt(Health x its damage per turn after that side's
//    Defense); power.ts's value uses effective Health (Health stretched by the fighter's own Defense) as well, which
//    counts Defense a second time. In AI battles, foes of equal Health-through-Defense scored the same whatever their
//    Defense (0 to 300); power.ts's model swung from 0.96 to 0.46 on them.
//  - Adventurers fight with their skills: each reference build's value is multiplied by its skill factor, measured in
//    battle (bestiary-battles.sim.ts, written to bestiary-battles.json): how much stronger than its stats it fights
//    one on one. Human types are adventurers too and fight with their build's skills, so they take their own factor.
//  - A group's power is the sum of its members' worth: (sum of value^(2/k))^k. For a group of one kind it is
//    N^k x value^2, as in power.ts.
// The plan has been carried out: the game's model (src/game/power.ts) is this one, with the win curve, typical scores
// and typical skulls in guild.json (strength), and the roster lives in src/data/enemies.json. This file and
// bestiary-battles.sim.ts stay for measuring factors again (PART=factors) and for the plan's roleplay checks, which read
// the draft roster in docs/plans/enemy-rework.json.
import { existsSync, readFileSync } from 'node:fs';
import { GUILD } from '../../src/data/guild';
import { STAT_KEYS, type Character, type Stats } from '../../src/data/types';
import { deriveStats } from '../../src/game/character';
import { gear } from '../../src/game/gear';
import { POWER, damagePerTurn, groupDefense, referenceParty, skullsAtLevel as gameSkullsAtLevel, type Fighter } from '../../src/game/power';
import { buildCharacter } from '../../src/game/reference';

export const DATA = 'docs/plans/enemy-rework.json';
export const DOC = 'docs/plans/enemy-rework.md';
export const WORLD_DOC = 'docs/plans/world-rework.md';
export const BATTLES = 'tools/balance/bestiary-battles.json';

/**
 * The score wanted of a party of a level against its typical quest: skulls.sim.ts TARGET (99% at level 1, 70% at 5,
 * 60% at 10, 50% at 20), copied: importing skulls.sim.ts would run its test, which rewrites guild.json.
 */
const TARGET: [number, number][] = [[1, 0.99], [5, 0.7], [10, 0.6], [20, 0.5]];
export function target(L: number): number {
  if (L <= TARGET[0][0]) return TARGET[0][1];
  for (let i = 1; i < TARGET.length; i++) if (L <= TARGET[i][0]) return TARGET[i - 1][1] + ((TARGET[i][1] - TARGET[i - 1][1]) * (L - TARGET[i - 1][0])) / (TARGET[i][0] - TARGET[i - 1][0]);
  return TARGET[TARGET.length - 1][1];
}

export interface Ability { name: string; does: string; skill?: string; new?: boolean; mechanic?: string }
export interface AdventurerSpec { level: number; build: string; weapon: string; armor: string; quality: string }
export interface TypeDef {
  name: string; cat: string; ai: string; art: string; size?: string; power?: number; tags?: string[]; loadouts?: string; worth?: number;
  stats?: Partial<Stats>;
  adventurer?: AdventurerSpec;
  abilities: Ability[];
}
export interface GroupDef { name: string; members: [string, number, number][] }
/**
 * How groups are posted: a group with an elite (a human above eliteAbove's level) is posted at eliteWeight outside
 * Bounty Hunts and at eliteBountyWeight in them (where its leader is the wanted target); every other group at 1.
 */
export interface Posting { eliteAbove: string; eliteWeight: number; eliteBountyWeight: number }
export interface Roster {
  unit: string; posting: Posting; categories: Record<string, string>; types: Record<string, TypeDef>; groups: Record<string, GroupDef>;
  /** Each quest site's group weights (by src/data/region.ts id), besides a _readme. */
  locations: Record<string, Record<string, number> | string>;
}

/** A roster's location weights, without the _readme. */
export const locationWeights = (R: Roster): Record<string, Record<string, number>> =>
  Object.fromEntries(Object.entries(R.locations).filter((e): e is [string, Record<string, number>] => typeof e[1] === 'object'));

/** The elite types: humans of a higher level than posting.eliteAbove. */
export function eliteTypes(R: Roster): Set<string> {
  const top = R.types[R.posting.eliteAbove]?.adventurer?.level;
  if (top === undefined) throw new Error(`posting.eliteAbove: ${R.posting.eliteAbove} is not a human type`);
  return new Set(Object.entries(R.types).filter(([, t]) => (t.adventurer?.level ?? 0) > top).map(([id]) => id));
}

export const K = GUILD.strength.numbersExponent;
const CURVE_B = GUILD.strength.winCurve.b;
/** The win curve's intercept (strength.winCurve.a). */
export const curve = { a: GUILD.strength.winCurve.a };

// ---- skill factors (measured in battle) ----------------------------------------------------------------------------

/**
 * bestiary-battles.json: each reference build's skill factor by level, and each human type's. A skill factor is the
 * value of the generic monster the adventurer beats half the time one on one, over the value the model gives an
 * even match from their stats alone.
 */
export interface Factors { builds: Record<string, Record<string, number>>; types: Record<string, number>; plain?: Record<string, Record<string, number>> }
export const FACTORS: Factors = existsSync(BATTLES) ? JSON.parse(readFileSync(BATTLES, 'utf8')) : { builds: {}, types: {} };

/** A build's skill factor at a level: interpolated between the measured levels (held at the ends); 1 if unmeasured. */
export function buildFactor(build: string, L: number, table: Record<string, Record<string, number>> = FACTORS.builds): number {
  const m = table[build];
  if (!m) return 1;
  const pts = Object.entries(m).map(([l, f]) => [Number(l), f] as [number, number]).sort((a, b) => a[0] - b[0]);
  if (L <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (L <= pts[i][0]) {
    const [l0, f0] = pts[i - 1], [l1, f1] = pts[i];
    return f0 * (f1 / f0) ** ((L - l0) / (l1 - l0));
  }
  return pts[pts.length - 1][1];
}

// ---- the model -----------------------------------------------------------------------------------------------------

/** A fighter's value against a side with `oppDefense`: sqrt(Health x damage per turn after that Defense). */
export const value = (f: Fighter, oppDefense: number) => Math.sqrt(Math.max(0, f.stats.health * damagePerTurn(f.stats, oppDefense))) * (f.factor ?? 1);

/** A group's power: the sum of its members' worth, (sum of weight x value^(2/k))^k. */
export const power = (g: Fighter[], oppDefense: number) => g.reduce((t, f) => t + (f.weight ?? 1) * value(f, oppDefense) ** (2 / K), 0) ** K;

/** How much stronger `a` is than `b` (1 = even). */
export const ratio = (a: Fighter[], b: Fighter[]) => power(a, groupDefense(b)) / Math.max(1e-12, power(b, groupDefense(a)));

/** The expected score of a side at a power ratio. */
export const score = (r: number) => 1 / (1 + Math.exp(-(curve.a + CURVE_B * Math.log(Math.max(1e-12, r)))));

/** The reference builds at a level (the first `size` of POWER.referenceParty), with their skill factors. */
const refs = (L: number, size: number): Fighter[] =>
  referenceParty(L, size).map((f, i) => ({ ...f, factor: buildFactor(POWER.referenceParty[i], L) }));

/**
 * The reference party at a level, its 4th and 5th members phased in (levels 6 to 8 and 11 to 13) so that it grows
 * smoothly where power.ts's jumps from 3 to 4 and 4 to 5 members.
 */
export function party(L: number): Fighter[] {
  const ramp = (a: number, b: number) => Math.max(0, Math.min(1, (L - a) / (b - a)));
  const w = [1, 1, 1, ramp(6, 8), ramp(11, 13)];
  return refs(L, 5).map((f, i) => ({ ...f, weight: w[i] })).filter((f) => (f.weight ?? 1) > 0);
}

/** Bisection for the level (-5 to 40) where `f` crosses 0, f rising with the level. */
export function solveLevel(f: (L: number) => number): number {
  let lo = -5, hi = 40;
  if (f(lo) >= 0) return lo;
  if (f(hi) <= 0) return hi;
  for (let i = 0; i < 30; i++) {
    const m = (lo + hi) / 2;
    if (f(m) < 0) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}

/** The level a group is a typical quest for: the reference party's expected score against it is target(level). */
export const typicalLevel = (g: Fighter[]) => solveLevel((L) => score(ratio(party(L), g)) - target(L));

/** The skulls of the typical quest of a party level: the game's (strength.typicalSkulls in guild.json). */
export const skullsAtLevel = gameSkullsAtLevel;

/** Skulls: today's skulls of the typical quest of the level the group is a typical quest for. */
export const skullsOf = (g: Fighter[]) => skullsAtLevel(typicalLevel(g));

/** The level of one adventurer who is an even match for `foe` (the Guardian, Caster, Archer and Cleric, averaged). */
export const duelLevel = (foe: Fighter[]) => solveLevel((L) => {
  const p = refs(L, 4);
  return p.reduce((s, f) => s + Math.log(ratio([f], foe)), 0) / p.length;
});

/** How many `unit` fighters `f` is worth: n with n^k x v_unit^2 = v_f^2, each valued against the other's Defense. */
export const worth = (f: Fighter, unit: Fighter) => (value(f, unit.stats.defense) / value(unit, f.stats.defense)) ** (2 / K);

// ---- the roster ----------------------------------------------------------------------------------------------------

/** The adventurer a human type is written as: its build at its level, talent C, with its own gear, skills included. */
export function adventurerOf(a: AdventurerSpec): Character {
  const c = buildCharacter(a.build, a.level, 'C', a.quality as never);
  c.weapon = gear(a.weapon, a.quality as never);
  c.armor = a.armor === 'none' ? null : gear(a.armor, a.quality as never);
  return c;
}

/** A type's stats: its own, or those of the adventurer it is written as. */
export function statsOf(t: TypeDef): Stats {
  if (t.adventurer) {
    const s = deriveStats(adventurerOf(t.adventurer));
    return Object.fromEntries(STAT_KEYS.map((k) => [k, Math.round(s[k])])) as Stats;
  }
  return Object.fromEntries(STAT_KEYS.map((k) => [k, t.stats?.[k] ?? 0])) as Stats;
}

/**
 * A type's value factor: its factor measured in battle (bestiary-battles.json: a human's skill factor, a monster's for
 * its built abilities) times its power (the roster's estimate for abilities not built yet).
 */
export function typeFactor(id: string, t: TypeDef): number {
  const measured = FACTORS.types[id] ?? (t.adventurer ? buildFactor(t.adventurer.build, t.adventurer.level) : 1);
  return (t.power ?? 1) * measured;
}

export interface LoadedRoster {
  R: Roster;
  unit: Fighter;
  /** Stats of the types with a worth, solved for it. */
  solved: Record<string, Stats>;
  fighter: (id: string) => Fighter;
}

/** The roster, with the stats of types with a worth scaled (Health, P.Atk and M.Atk together) until they are worth it. */
export function loadRoster(): LoadedRoster {
  const R: Roster = JSON.parse(readFileSync(DATA, 'utf8'));
  const unitDef = R.types[R.unit];
  if (!unitDef?.adventurer) throw new Error(`The unit type ${R.unit} must be written as an adventurer`);
  const unit: Fighter = { stats: statsOf(unitDef), factor: typeFactor(R.unit, unitDef) };
  const solved: Record<string, Stats> = {};
  const scaled = (t: TypeDef, x: number): Stats => {
    const s = statsOf(t);
    return { ...s, health: Math.round((s.health * x) / 10) * 10, pAtk: Math.round((s.pAtk * x) / 5) * 5, mAtk: Math.round((s.mAtk * x) / 5) * 5 };
  };
  for (const [id, t] of Object.entries(R.types)) {
    if (t.adventurer || t.worth === undefined) continue;
    const w = (x: number) => worth({ stats: scaled(t, x), factor: typeFactor(id, t) }, unit);
    let lo = 0.02, hi = 50;
    for (let i = 0; i < 50; i++) {
      const m = Math.sqrt(lo * hi);
      if (w(m) < t.worth) lo = m;
      else hi = m;
    }
    solved[id] = scaled(t, Math.sqrt(lo * hi));
  }
  const fighter = (id: string): Fighter => {
    const t = R.types[id];
    if (!t) throw new Error(`Unknown type ${id}`);
    return { stats: solved[id] ?? statsOf(t), factor: typeFactor(id, t) };
  };
  return { R, unit, solved, fighter };
}

/** Replace the generated section NAME of the plan (between <!-- bestiary:NAME --> and <!-- /bestiary:NAME -->). */
export function replaceSection(doc: string, name: string, body: string, inline = false): string {
  const re = new RegExp(`(<!-- bestiary:${name} -->)[\\s\\S]*?(<!-- /bestiary:${name} -->)`);
  if (!re.test(doc)) throw new Error(`no <!-- bestiary:${name} --> section`);
  return doc.replace(re, inline ? `$1${body}$2` : `$1\n${body.trim()}\n$2`);
}
