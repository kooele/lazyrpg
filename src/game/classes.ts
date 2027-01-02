// What the city's adventurers make of their class (src/data/classes.ts): which one they take up, and how they spend their
// skill points, when they're made and as they level. Nothing is stored: a class is read off an adventurer's weapon
// and skills (classOf), so a member who leaves the party for the hall has one too.
import { CLASSES, CLASS_IDS, type ClassId } from '../data/classes';
import { WEAPONS, maxBodyRank, passiveSlotsForLevel } from '../data/content';
import { GEAR_KINDS, type Character, type QualityId, type StatKey, type Talents } from '../data/types';
import { bodyStats, freePoints, rankOf, wear, type Rng } from './character';
import { gear } from './gear';
import { learnBlock, learnSkill } from './skillTree';
import { growthRate, talentOf } from './talent';

const pick = <T>(list: readonly T[], rng: Rng): T => list[Math.floor(rng() * list.length)];

/** One class by weight. */
function anyClass(rng: Rng): ClassId {
  let r = rng() * CLASS_IDS.reduce((n, id) => n + CLASSES[id].weight, 0);
  for (const id of CLASS_IDS) if ((r -= CLASSES[id].weight) < 0) return id;
  return CLASS_IDS[CLASS_IDS.length - 1];
}

/** How well talents suit a class: the growth of the two stats it trains first, the first counting double. */
const fit = (id: ClassId, talents: Talents) => 2 * growthRate(talentOf({ talents }, CLASSES[id].body[0])) + growthRate(talentOf({ talents }, CLASSES[id].body[1]));

/** The class someone with these talents takes up: of two drawn at random, the one that suits them better. */
export function rollClass(rng: Rng, talents: Talents): ClassId {
  const [a, b] = [anyClass(rng), anyClass(rng)];
  return fit(b, talents) > fit(a, talents) ? b : a;
}

/**
 * The class an adventurer is closest to, going by their skills, passives and weapon (and, for someone without one, what they
 * had learned with theirs: a slave's); null for someone who has learned nothing.
 */
export function classOf(c: Pick<Character, 'skillIds' | 'passiveIds' | 'weapon' | 'weaponSkills'>): ClassId | null {
  const weapons = c.weapon ? [c.weapon.type] : Object.keys(c.weaponSkills ?? {});
  const skillIds = c.weapon ? c.skillIds : [...new Set([...c.skillIds, ...weapons.flatMap((w) => Object.keys(c.weaponSkills![w]))])];
  if (!skillIds.length) return null;
  const match = (id: ClassId) => {
    const k = CLASSES[id];
    const skills = skillIds.reduce((n, s) => n + (k.core.includes(s) ? 2 : k.extras.includes(s) ? 1 : -1), 0);
    // The skill a class learns first says the most about someone who has few.
    return skills + (skillIds.includes(k.core[0]) ? 1 : 0) + (c.passiveIds ?? []).reduce((n, p) => n + (p === k.passives[0] ? 2 : k.passives.includes(p) ? 1 : 0), 0)
      + (weapons.some((w) => k.weapons.includes(w)) ? 3 : 0);
  };
  return CLASS_IDS.reduce((best, id) => (match(id) > match(best) ? id : best));
}

/** The class's name for a list ("Guardian"), or '' for someone without one. */
export const className = (c: Parameters<typeof classOf>[0]): string => {
  const id = classOf(c);
  return id ? CLASSES[id].name : '';
};

/** "Level 5 Guardian", or "Level 5" for someone without a class. */
export const levelClass = (c: Pick<Character, 'level'> & Parameters<typeof classOf>[0]): string => [`Level ${c.level}`, className(c)].filter(Boolean).join(' ');

/** Put a class's gear on someone without any (classGear). */
export function equipAs(c: Character, id: ClassId, rng: Rng, quality: () => QualityId): void {
  const g = classGear(id, rng, quality);
  for (const kind of GEAR_KINDS) if (g[kind]) wear(c, kind, g[kind]);
}

/** A class's gear: a weapon, an off hand if that leaves a hand free, and armor, each of a quality of its own. */
export function classGear(id: ClassId, rng: Rng, quality: () => QualityId): Pick<Character, 'weapon' | 'offhand' | 'armor'> {
  const k = CLASSES[id];
  const weapon = pick(k.weapons, rng);
  const offhand = WEAPONS[weapon].hands === 1 && k.offhands ? pick(k.offhands, rng) : null;
  return { weapon: gear(weapon, quality()), offhand: offhand ? gear(offhand, quality()) : null, armor: gear(pick(k.armors, rng), quality()) };
}

/** How often a pick is one of the class's extras instead of its next core skill. */
const EXTRA_CHANCE = 0.25;
/** How often a skill point goes into a skill rather than Body (while there's something to learn). */
const SKILL_SHARE = 0.6;

/** The next skill (or rank) in the class's order the character can learn now (what another weapon of the class teaches is passed over). */
function nextCore(c: Character, id: ClassId): string | undefined {
  const listed: Record<string, number> = {};
  return CLASSES[id].core.find((s) => {
    listed[s] = (listed[s] ?? 0) + 1;
    return rankOf(c, s) < listed[s] && !learnBlock(c, s);
  });
}

/** What the class learns next: mostly its core skills in order, now and then an extra, then further ranks of what it has. */
function nextPick(c: Character, id: ClassId, rng: Rng): string | undefined {
  const extras = CLASSES[id].extras.filter((s) => !rankOf(c, s) && !learnBlock(c, s));
  const core = nextCore(c, id);
  // (Their first skill is the one their class starts with.)
  if (extras.length && (!core || (c.skillIds.length && rng() < EXTRA_CHANCE))) return pick(extras, rng);
  if (core) return core;
  const ranks = c.skillIds.filter((s) => !learnBlock(c, s));
  return ranks.length ? pick(ranks, rng) : undefined;
}

/**
 * Spend an NPC adventurer's free skill points the way their class does: a passive for each open slot, then mostly skills,
 * now and then a Body point in a stat that suits the class. `skillsFirst`: this many points go into skills for sure.
 */
export function spendPoints(c: Character, id: ClassId, rng: Rng, skillsFirst = 0): void {
  const k = CLASSES[id];
  while ((c.passiveIds?.length ?? 0) < passiveSlotsForLevel(c.level) && freePoints(c) > 0) {
    const left = k.passives.filter((p) => !c.passiveIds?.includes(p));
    if (!left.length) break;
    c.passiveIds = [...(c.passiveIds ?? []), left[0] === k.passives[0] ? left[0] : pick(left, rng)];
  }
  const cap = maxBodyRank(c.level);
  for (let n = 0; freePoints(c) > 0 && n < 100; n++) {
    const trainable = (stats: readonly StatKey[]) => stats.filter((s) => (c.body?.[s] ?? 0) < cap);
    const suited = trainable(k.body);
    const body = suited.length ? suited : trainable(bodyStats());
    const skill = nextPick(c, id, rng);
    if (skill && (n < skillsFirst || rng() < SKILL_SHARE || !body.length)) learnSkill(c, skill);
    else if (body.length) {
      const s = pick(body, rng);
      c.body = { ...(c.body ?? {}), [s]: (c.body?.[s] ?? 0) + 1 };
    } else break;
  }
}
