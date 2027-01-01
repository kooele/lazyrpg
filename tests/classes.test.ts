// Classes: the builds the city's adventurers follow (src/data/classes.ts, src/game/classes.ts).
import { describe, expect, it } from 'vitest';
import { CLASSES, CLASS_IDS, type ClassId } from '../src/data/classes';
import { ARMORS, PASSIVE_LEVELS, PASSIVE_SKILLS, SKILLS, TREE_SKILLS, WEAPONS, WEAPON_TYPES, passiveSlotsForLevel, prerequisites } from '../src/data/content';
import type { Character } from '../src/data/types';
import { bodyStats, freePoints, makeRng, rankOf, sanitizeLoadout } from '../src/game/character';
import { classOf, className, rollClass } from '../src/game/classes';
import { autoSpendPoints, randomAdventurer } from '../src/game/people';
import { growthRate, rollTalents } from '../src/game/talent';

describe('class data', () => {
  it('names real weapons, armor, skills, passives and stats, with nothing past its max rank and prerequisites in order', () => {
    for (const id of CLASS_IDS) {
      const k = CLASSES[id];
      for (const w of k.weapons) expect(WEAPONS[w]?.builtIn, `${id}: ${w}`).toBe(false);
      for (const a of k.armors) expect(ARMORS[a]?.builtIn, `${id}: ${a}`).toBe(false);
      const ranks: Record<string, number> = {};
      for (const s of k.core) {
        expect(TREE_SKILLS, `${id}: ${s}`).toContain(s);
        ranks[s] = (ranks[s] ?? 0) + 1;
        expect(ranks[s], `${id}: ${s}`).toBeLessThanOrEqual(SKILLS[s].maxRank);
        for (const [o, r] of Object.entries(prerequisites(SKILLS, SKILLS[s]))) expect(ranks[o] ?? 0, `${id}: ${s} needs ${o}`).toBeGreaterThanOrEqual(r);
      }
      for (const s of k.extras) {
        expect(TREE_SKILLS, `${id}: ${s}`).toContain(s);
        expect(k.core, `${id}: ${s}`).not.toContain(s);
      }
      for (const p of k.passives) expect(PASSIVE_SKILLS, `${id}: ${p}`).toContain(p);
      // Enough passives for every slot, and a skill to start with at level 1.
      expect(new Set(k.passives).size, id).toBeGreaterThanOrEqual(PASSIVE_LEVELS.length);
      expect(SKILLS[k.core[0]].level, id).toBe(1);
      for (const s of k.body) expect(bodyStats(), id).toContain(s);
    }
    // Every weapon is somebody's.
    for (const w of WEAPON_TYPES) expect(CLASS_IDS.some((id) => CLASSES[id].weapons.includes(w)), w).toBe(true);
  });
});

describe('adventurers by class', () => {
  it('have their class\'s gear, skills and passives at every level, within the rules and with no points left over', () => {
    const rng = makeRng(3);
    for (const id of CLASS_IDS) {
      const k = CLASSES[id];
      for (let level = 1; level <= 25; level++) {
        const c = randomAdventurer(level, rng, { classId: id });
        const why = `${id} ${level}`;
        expect(k.weapons, why).toContain(c.weapon!.type);
        expect(k.armors, why).toContain(c.armor!.type);
        for (const s of c.skillIds) expect([...k.core, ...k.extras], why).toContain(s);
        for (const p of c.passiveIds ?? []) expect(k.passives, why).toContain(p);
        expect(c.passiveIds?.length ?? 0, why).toBe(passiveSlotsForLevel(level));
        if (c.passiveIds) expect(c.passiveIds[0], why).toBe(k.passives[0]);
        expect(rankOf(c, k.core[0]), why).toBeGreaterThan(0);
        expect(freePoints(c), why).toBe(0);
        const copy = JSON.parse(JSON.stringify(c)) as Character;
        sanitizeLoadout(copy);
        expect(copy.skillIds, why).toEqual(c.skillIds);
        expect(copy.passiveIds, why).toEqual(c.passiveIds);
        expect(copy.body, why).toEqual(c.body);
      }
    }
  });

  it('two of the same class still differ', () => {
    const rng = makeRng(8);
    const builds = Array.from({ length: 20 }, () => randomAdventurer(10, rng, { classId: 'rogue' })).map((c) => JSON.stringify([c.weapon!.type, c.skillIds, c.skillRanks, c.passiveIds, c.body]));
    expect(new Set(builds).size).toBeGreaterThan(15);
  });

  it('their class can be read back from their weapon and skills, even by someone with no weapon (a slave)', () => {
    const rng = makeRng(5);
    for (const unarmed of [false, true]) {
      let right = 0;
      let n = 0;
      for (const id of CLASS_IDS) {
        for (let level = 1; level <= 25; level++) {
          n++;
          if (classOf(randomAdventurer(level, rng, { classId: id, unarmed })) === id) right++;
        }
      }
      expect(right / n, unarmed ? 'unarmed' : 'armed').toBeGreaterThan(unarmed ? 0.85 : 0.95);
    }
    const prisoner = randomAdventurer(8, rng, { unarmed: true, unskilled: true });
    expect(classOf(prisoner)).toBeNull();
    expect(className(prisoner)).toBe('');
  });

  it('lean toward a class their talents suit', () => {
    const rng = makeRng(6);
    const gain = (ids: ClassId[], stat: 'mAtk' | 'pAtk') => {
      const rates: number[] = [];
      for (let i = 0; i < 4000; i++) {
        const t = rollTalents(rng);
        if (ids.includes(rollClass(rng, t))) rates.push(growthRate(t[stat]!));
      }
      return rates.reduce((a, b) => a + b, 0) / rates.length;
    };
    expect(gain(['elementalist', 'arcanist', 'cleric'], 'mAtk')).toBeGreaterThan(1.05);
    expect(gain(['bruiser', 'lancer', 'rogue', 'archer'], 'pAtk')).toBeGreaterThan(1.05);
  });

  it('keep to their class as they level up', () => {
    const rng = makeRng(9);
    for (const id of CLASS_IDS) {
      const c = randomAdventurer(6, rng, { classId: id });
      const was = classOf(c)!;
      for (let level = 7; level <= 20; level++) {
        c.level = level;
        autoSpendPoints(c, rng);
        expect(freePoints(c), id).toBe(0);
      }
      const allowed = [...CLASSES[id].core, ...CLASSES[id].extras, ...CLASSES[was].core, ...CLASSES[was].extras];
      for (const s of c.skillIds) expect(allowed, id).toContain(s);
      expect(c.passiveIds).toHaveLength(passiveSlotsForLevel(20));
    }
  });
});
