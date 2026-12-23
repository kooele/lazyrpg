// The strength model: how strong a group of fighters is, on one ruler for parties and enemies alike, and what that
// means in skulls. Pure logic (no Phaser). Calibrated against AI-vs-AI battles (tools/balance).
//
// A fighter's value against a side is sqrt(Health x its damage per turn after that side's Defense) x its factor (an
// enemy type's power; an adventurer's skill factor, for the skills its stats don't show). Defense counts once: in the
// damage the other side gets through. A group's power is the sum of its members' worth, (sum of value^(2/k))^k, so a
// group twice the size of one kind is 2^k (about 3.4) times as strong, and weak members joining a strong one add to it.
//
// Skulls come from the party a group takes: the level it is a typical quest for (the level whose reference party is
// expected to score the usual score for a quest of its level against it), read through the skulls the typical quest
// of each level has always shown (strength.typicalSkulls).
import { ADVENTURER_GEAR, QUALITIES, SKILLS } from '../data/content';
import { ENEMIES } from '../data/enemies';
import { GUILD } from '../data/guild';
import { RANKS, type Character, type QuestType, type Stats } from '../data/types';
import { defenseMultiplier, makeUnit, penetrate } from './battle';
import { deriveStats } from './character';
import { gearOdds } from './gear';
import { BUILDS, buildCharacter } from './reference';

/** Model settings. */
export const POWER = {
  /** The reference party: build ids (reference.ts), the first referenceSize(level) of them. */
  referenceParty: ['guardian', 'caster', 'archer', 'cleric', 'bruiser'],
  /** Lowest and highest level the model reports. */
  range: [-5, 40] as [number, number],
};

/** What the model needs of a fighter: its battle stats and how much of it the value counts. */
export interface Fighter {
  stats: Stats;
  /** Multiplier on the fighter's value: an enemy type's power, an adventurer's skill factor. */
  factor?: number;
  /** How many of this fighter the group has (fractional for phased-in members); 1 = one. */
  weight?: number;
  /** Fights at range (bows, casters, monsters whose basic attack reaches 3+ tiles) rather than in melee. */
  ranged?: boolean;
}

/** Weapons whose users fight at range: bows and spellcasting focuses. */
const RANGED_WEAPONS = new Set(['shortbow', 'longbow', 'staff', 'crystal']);

/** Does this character fight at range? Its weapon (bows, staves, crystals), or for monsters, its basic attack's reach. */
export function isRanged(c: Character): boolean {
  if (c.weapon && RANGED_WEAPONS.has(c.weapon.type)) return true;
  if (c.enemyType && !ENEMIES[c.enemyType].loadouts.length) return (SKILLS[ENEMIES[c.enemyType].skills[0]]?.range ?? 0) >= 3;
  return false;
}

/** A fighter's damage per turn against `oppDefense`: its best attack stat, cut by that Defense after penetration. */
export function damagePerTurn(s: Stats, oppDefense: number): number {
  const phys = s.pAtk * defenseMultiplier(penetrate(oppDefense, s.pPenPct, s.pPen));
  const mag = s.mAtk * defenseMultiplier(penetrate(oppDefense, s.mPenPct, s.mPen));
  return Math.max(phys, mag);
}

/** A fighter's value against a side with `oppDefense`: sqrt(Health x damage per turn after that Defense) x its factor. */
export function fighterValue(f: Fighter, oppDefense: number): number {
  return Math.sqrt(Math.max(0, f.stats.health * damagePerTurn(f.stats, oppDefense))) * (f.factor ?? 1);
}

/** A group's Defense as the other side meets it: its members' Defense, weighted by their Health. */
export function groupDefense(g: Fighter[]): number {
  const w = g.reduce((s, f) => s + f.stats.health * (f.weight ?? 1), 0);
  return w ? g.reduce((s, f) => s + f.stats.defense * f.stats.health * (f.weight ?? 1), 0) / w : 0;
}

/** A group's fighting power against a side with `oppDefense`: the sum of its members' worth, (sum of value^(2/k))^k. */
export function groupPower(g: Fighter[], oppDefense: number): number {
  const k = GUILD.strength.numbersExponent;
  return g.reduce((t, f) => t + (f.weight ?? 1) * fighterValue(f, oppDefense) ** (2 / k), 0) ** k;
}

/** How much stronger `a` is than `b`: the ratio of their powers, each against the other's Defense. 1 = even. */
export function powerRatio(a: Fighter[], b: Fighter[]): number {
  const pa = groupPower(a, groupDefense(b));
  const pb = groupPower(b, groupDefense(a));
  return pb > 0 ? pa / pb : Infinity;
}

/** Linear through rising [x, y] points, extended past the ends along the first and last segments. */
function through(pts: readonly (readonly [number, number])[], x: number): number {
  let i = 1;
  while (i < pts.length - 1 && x > pts[i][0]) i++;
  const [x0, y0] = pts[i - 1];
  const [x1, y1] = pts[i];
  return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
}

/** Linear through [x, y] points, held at the ends. */
function between(pts: readonly (readonly [number, number])[], x: number): number {
  if (x <= pts[0][0]) return pts[0][1];
  if (x >= pts[pts.length - 1][0]) return pts[pts.length - 1][1];
  return through(pts, x);
}

// ---- the reference party -------------------------------------------------------------------------------------

/** The chances a reference piece of gear is Crude, Common, Fine or Masterwork at a level (as hall adventurers': adventurerGear). */
export function referenceGearOdds(level: number): Record<'crude' | 'common' | 'fine' | 'masterwork', number> {
  return gearOdds(ADVENTURER_GEAR.chancePerLevel, level);
}

/** The reference gear's average base-stat multiplier at a level (about 1.2 at level 1, 2.1 at 5, 3.3 at 10, 4.6 at 20). */
export function referenceGearMultiplier(level: number): number {
  const odds = referenceGearOdds(level);
  return (Object.keys(odds) as (keyof typeof odds)[]).reduce((t, q) => t + odds[q] * (QUALITIES[q]?.baseMultiplier ?? 1), 0);
}

/** Qualities players can own, by base multiplier (Crude 1 ... Masterwork 7). */
const PLAYER_QUALITIES = Object.values(QUALITIES).filter((q) => !q.enemyOnly).sort((a, b) => a.baseMultiplier - b.baseMultiplier);

const lerpStats = (a: Stats, b: Stats, t: number): Stats =>
  Object.fromEntries(Object.keys(a).map((k) => [k, a[k as keyof Stats] + (b[k as keyof Stats] - a[k as keyof Stats]) * t])) as Stats;

/** A build's stats per whole level and quality (they never change during a game). */
const buildCache = new Map<string, Stats>();
/** A reference build's stats at a whole level and a gear multiplier (between the qualities around it). */
function buildStats(build: string, level: number, mult: number): Stats {
  const lo = [...PLAYER_QUALITIES].reverse().find((q) => q.baseMultiplier <= mult) ?? PLAYER_QUALITIES[0];
  const hi = PLAYER_QUALITIES.find((q) => q.baseMultiplier >= mult) ?? PLAYER_QUALITIES[PLAYER_QUALITIES.length - 1];
  const at = (q: string) => {
    const k = `${build}@${level}@${q}`;
    let s = buildCache.get(k);
    if (!s) {
      s = deriveStats(buildCharacter(build, level, 'profile', q));
      buildCache.set(k, s);
    }
    return s;
  };
  if (lo === hi) return at(lo.id);
  return lerpStats(at(lo.id), at(hi.id), (mult - lo.baseMultiplier) / (hi.baseMultiplier - lo.baseMultiplier));
}

/** How many members the reference party has at a level: what a party of its adventurer rank is expected to have (simulation.rankPartySize). */
export function referenceSize(level: number): number {
  const rank = RANKS.find((r) => r !== 'D' && level >= GUILD.adventurerRanks[r]) ?? 'D';
  return GUILD.simulation.rankPartySize[rank];
}

/** A reference build's skill factor one on one, as measured (strength.skillFactors, interpolated, held at the ends; 1 if none). */
export function duelSkillFactor(build: string, level: number): number {
  const pts = GUILD.strength.skillFactors[build];
  return pts ? between(pts, level) : 1;
}

/**
 * A reference build's skill factor in the model: one on one, times the correction the expected party's group battles
 * call for (strength.skillGroupCorrection): ranked skills count for more over a long fight with a party.
 */
export function skillFactor(build: string, level: number): number {
  return duelSkillFactor(build, level) * between(GUILD.strength.skillGroupCorrection, level);
}

/** An adventurer's skill factor at a level, whatever their build: the reference builds' (geometric) average. */
export function adventurerFactor(level: number): number {
  let f = factorCache.get(level);
  if (f === undefined) {
    const fs = POWER.referenceParty.map((b) => skillFactor(b, level));
    f = Math.exp(fs.reduce((t, x) => t + Math.log(x), 0) / fs.length);
    factorCache.set(level, f);
  }
  return f;
}
/** adventurerFactor by level (adventurers' levels are whole and few): rival parties ask for it all the time. */
const factorCache = new Map<number, number>();

const refCache = new Map<string, Fighter[]>();

/** The reference party at a level, with its skill factors (fractional levels blend the whole levels around them). */
export function referenceParty(level: number, size = referenceSize(level)): Fighter[] {
  const L = Math.round(level * 100) / 100;
  const key = `${L}x${size}`;
  const hit = refCache.get(key);
  if (hit) return hit;
  const lo = Math.floor(L);
  const t = L - lo;
  const mult = referenceGearMultiplier(L);
  // Below level 1 the stats keep falling at the level-1 to level-2 rate.
  const whole = (l: number, b: string) => buildStats(b, Math.max(1, l), mult);
  const out = POWER.referenceParty.slice(0, size).map((b) => {
    const stats = lo < 1 ? lerpStats(whole(1, b), whole(2, b), L - 1) : t ? lerpStats(whole(lo, b), whole(lo + 1, b), t) : whole(lo, b);
    return { stats, factor: skillFactor(b, L), ranged: RANGED_WEAPONS.has(BUILDS[b].weapon) };
  });
  if (refCache.size > 5000) refCache.clear();
  refCache.set(key, out);
  return out;
}

/** The level each reference build joins the reference party at (referenceSize; -Infinity: there from the start). */
let joinLevels: number[] | null = null;
const joins = () => (joinLevels ??= POWER.referenceParty.map((_, i) => {
  if (referenceSize(1) > i) return -Infinity;
  let level = 1;
  while (level < POWER.range[1] && referenceSize(level) <= i) level++;
  return level;
}));

/** How much of each reference build counts at a level when the party grows smoothly: a later member is phased in from the level before they join to the one after. */
export const phasedWeights = (level: number): number[] => joins().map((at) => Math.max(0, Math.min(1, (level - at + 1) / 2)));

/** The reference party skulls are measured with: later members phased in (phasedWeights), so it grows smoothly where referenceParty's size jumps. */
export function rulerParty(level: number): Fighter[] {
  const w = phasedWeights(level);
  return referenceParty(level, POWER.referenceParty.length).map((f, i) => ({ ...f, weight: w[i] })).filter((f) => (f.weight ?? 1) > 0);
}

/** Bisection for the level (POWER.range) where `f` crosses 0, f rising with the level. */
function solveLevel(f: (L: number) => number): number {
  let [lo, hi] = POWER.range;
  if (f(lo) >= 0) return lo;
  if (f(hi) <= 0) return hi;
  for (let i = 0; i < 26; i++) {
    const m = (lo + hi) / 2;
    if (f(m) < 0) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}

/** The level at which the reference party's power ratio against `g` is `ratio` (1: an even match). */
export function strengthAt(g: Fighter[], ratio = 1, size?: number): number {
  return solveLevel((L) => powerRatio(referenceParty(L, size ?? referenceSize(L)), g) - ratio);
}

// ---- parties ----------------------------------------------------------------------------------------------------

/** Party members as fighters, as they would fight (injuries, Morale and a blessing included), with their skills. */
export function partyFighters(members: Character[], blessing = 0): Fighter[] {
  return members.map((c) => ({ stats: makeUnit(c, 'player', { x: 0, y: 0 }, blessing).stats, factor: adventurerFactor(c.level), ranged: isRanged(c) }));
}

/** A party's strength in levels: the level of the reference party that would be its even match. */
export const partyStrength = (members: Character[], blessing = 0) => strengthAt(partyFighters(members, blessing));

// ---- win chances and skulls -------------------------------------------------------------------------------------

/** A party's expected score at a power ratio against a group (strength.winCurve). */
export function winChance(ratio: number): number {
  const { a, b } = GUILD.strength.winCurve;
  return 1 / (1 + Math.exp(-(a + b * Math.log(Math.max(1e-9, ratio)))));
}

/** The score a typical quest of a level expects from the reference party (strength.typicalScores). */
export const typicalScore = (level: number) => between(GUILD.strength.typicalScores, level);

/** The level a group is a typical quest for: the reference party's expected score against it is typicalScore(level). */
export const typicalLevel = (g: Fighter[]) => solveLevel((L) => winChance(powerRatio(rulerParty(L), g)) - typicalScore(L));

/** The skulls of the typical quest of a party level (strength.typicalSkulls, linear between and past the ends). */
export const skullsAtLevel = (level: number) => through(GUILD.strength.typicalSkulls, level);

/** The party level whose typical quest has these skulls. */
export const levelOfSkulls = (skulls: number) => through(GUILD.strength.typicalSkulls.map(([l, s]) => [s, l] as [number, number]), skulls);

/** A group's skulls, unrounded: the skulls of the typical quest of the level it is a typical quest for. Not clamped. */
export const skullsOf = (g: Fighter[]) => skullsAtLevel(typicalLevel(g));

/** The level of one adventurer who is an even match for `foe` (the Guardian, Caster, Archer and Cleric, averaged). */
export const duelLevel = (foe: Fighter[]) => solveLevel((L) => {
  const p = referenceParty(L, 4);
  return p.reduce((s, f) => s + Math.log(powerRatio([f], foe)), 0) / p.length;
});

/** How many `unit` fighters `f` is worth: n with n^k x v_unit^2 = v_f^2, each valued against the other's Defense. */
export const worth = (f: Fighter, unit: Fighter) =>
  (fighterValue(f, unit.stats.defense) / fighterValue(unit, f.stats.defense)) ** (2 / GUILD.strength.numbersExponent);

// ---- enemies and quests -----------------------------------------------------------------------------------------

/** One enemy of a type as a fighter: its stats and power (enemies' gear never changes their stats). */
const enemyCache = new Map<string, Fighter>();
export function enemyFighter(type: string): Fighter {
  let f = enemyCache.get(type);
  if (!f) {
    const def = ENEMIES[type];
    const basic = def.loadouts.length ? def.loadouts[0].weapon : '';
    f = { stats: def.stats, factor: def.power, ranged: RANGED_WEAPONS.has(basic) || (!def.loadouts.length && (SKILLS[def.skills[0]]?.range ?? 0) >= 3) };
    enemyCache.set(type, f);
  }
  return f;
}

/** What a quest's strength needs: its enemies (how many of each type), and its quest type. */
export interface QuestLike {
  mix: Record<string, number>;
  /** Its quest type: questTypes.threatScale in guild.json scales its power (missing: a plain fight edge to edge, 1). */
  type?: QuestType;
}

/** Against what Defense a mixed band's members are weighed against each other in splitUp (a party's in mid-game). */
const SPLIT_DEFENSE = 100;

/**
 * What meeting a group a part at a time makes of its power (an Assault's posts): numbers count by the exponent `e` instead
 * of the model's own (strength.numbersExponent). 1 for a lone enemy, about 0.57 for four of a kind at 1.35.
 */
export function splitUp(g: Fighter[], e: number): number {
  const at = (x: number) => g.reduce((t, f) => t + (f.weight ?? 1) * fighterValue(f, SPLIT_DEFENSE) ** (2 / x), 0) ** x;
  const whole = at(GUILD.strength.numbersExponent);
  return whole > 0 ? at(e) / whole : 1;
}

/** How dangerous an enemy type is in a quest type next to a plain fight: its own number (EnemyDef.threat), or the quest type's average. */
export const threatIn = (enemy: string, quest: QuestType): number => ENEMIES[enemy].threat?.[quest] ?? GUILD.questTypes.threatScale[quest];

/**
 * A quest's enemies as fighters: each type in its mix, as many as it sends, its power times how dangerous it is in the
 * quest's type (threatIn). In an Assault the group is met a post at a time as well, so its numbers count for less
 * (questTypes.numbersExponent). No quest type is a plain fight edge to edge, which the model is fitted to: 1.
 */
export function questFighters(q: QuestLike): Fighter[] {
  const mix = Object.entries(q.mix).filter(([, n]) => n > 0);
  const foes = mix.map(([type, n]) => ({ ...enemyFighter(type), weight: n }));
  const quest = q.type;
  if (!quest) return foes;
  const numbers = GUILD.questTypes.numbersExponent[quest];
  const split = numbers ? splitUp(foes, numbers) : 1;
  return foes.map((f, i) => ({ ...f, factor: (f.factor ?? 1) * Math.sqrt(threatIn(mix[i][0], quest) * split) }));
}

const skullCache = new Map<string, number>();
const mixKey = (q: QuestLike) => `${Object.entries(q.mix).filter(([, n]) => n > 0).map(([t, n]) => `${t}:${n}`).sort().join(',')}|${q.type ?? ''}`;

/** A quest's skulls, unrounded (skullsOf its fighters), cached. */
export function questSkulls(q: QuestLike): number {
  const k = mixKey(q);
  let s = skullCache.get(k);
  if (s === undefined) {
    s = skullsOf(questFighters(q));
    if (skullCache.size > 20000) skullCache.clear();
    skullCache.set(k, s);
  }
  return s;
}

/** The party level a quest is a typical quest for. */
export const questLevel = (q: QuestLike) => levelOfSkulls(questSkulls(q));

/** How many enemies a quest sends. */
export const questUnits = (q: QuestLike) => Object.values(q.mix).reduce((a, b) => a + b, 0);

// ---- rewards: the old scale of power ---------------------------------------------------------------------------

/**
 * Strength in the game's own units: a power scaled down by STRENGTH_UNIT^2 so the numbers stay readable. Twice the
 * enemies is 2^1.75 (about 3.4) times the strength.
 */
export const STRENGTH_UNIT = 100;
export const strengthOfPower = (power: number) => power / STRENGTH_UNIT ** 2;

/** The old skull scale: the log of power (threat) a number of skulls stood for (strength.skulls), for rewards. */
export function threatOfSkulls(skulls: number): number {
  return through(GUILD.strength.skulls.map(([t, s]) => [s, t] as [number, number]), skulls);
}

/** A quest's strength, in the old units its skulls stand for: what its gold and renown are measured in. */
export const questStrength = (q: QuestLike) => strengthOfPower(Math.exp(threatOfSkulls(questSkulls(q))));
