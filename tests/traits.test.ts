import { describe, expect, it } from 'vitest';
import { GUILD } from '../src/data/guild';
import { MAX_TRAITS, TRAITS } from '../src/data/traits';
import type { Character } from '../src/data/types';
import type { BattleMap, Terrain } from '../src/game/grid';
import { Battle, makeUnit } from '../src/game/battle';
import { createCharacter, makeRng } from '../src/game/character';
import { lineupMembers, newCampaign } from '../src/game/city';
import { changeHealth, combatPenalty, expectedQuality, foodMorale } from '../src/game/condition';
import { talentPriceFactor } from '../src/game/contracts';
import { randomAdventurer } from '../src/game/people';
import { parseSave, serializeSave } from '../src/game/save';
import { commissionBlock, commissionRecruit, scoutCost, startingTalents, traitsCost } from '../src/game/scouting';
import {
  PICKABLE_TRAITS, asKnown, hiddenTraitCount, knownTraits, revealTrait, rollTraits, takeReveals, traitAddBlock,
  traitPickBlock, traitPriceFactor, traitXp, traitsClash,
} from '../src/game/traits';
import { travelSpeed } from '../src/game/travel';

const hero = (name = 'H', weapon = 'sword_shield'): Character => {
  const c = createCharacter(name, '#3d7be0', weapon, undefined, undefined, '');
  c.morale = 100;
  return c;
};
const start = () => newCampaign(hero('Main'), 'Testers', makeRng(1));
const openMap = (w = 10, h = 7): BattleMap => ({ width: w, height: h, tiles: Array.from({ length: h }, () => Array<Terrain>(w).fill('grass')) });

describe('rolling traits', () => {
  it('rolls 1 to 3 traits that fit together, never Protagonist', () => {
    const counts = [0, 0, 0, 0];
    for (let s = 1; s <= 400; s++) {
      const list = rollTraits(1 + (s % 12), makeRng(s));
      counts[list.length]++;
      expect(new Set(list).size).toBe(list.length);
      expect(list).not.toContain('protagonist');
      for (const a of list) for (const b of list) if (a !== b) expect(traitsClash(a, b)).toBe(false);
      if (list.includes('veteran')) expect(1 + (s % 12)).toBeGreaterThanOrEqual(8);
    }
    expect(counts[0]).toBe(0);
    // About 50% / 40% / 10%.
    expect(counts[1]).toBeGreaterThan(150);
    expect(counts[2]).toBeGreaterThan(110);
    expect(counts[3]).toBeGreaterThan(15);
    expect(counts[3]).toBeLessThan(counts[2]);
  });

  it('has 32 traits to roll or pick, each in a group with a rarity', () => {
    expect(PICKABLE_TRAITS).toHaveLength(32);
    expect(PICKABLE_TRAITS).not.toContain('protagonist');
    for (const t of PICKABLE_TRAITS) expect(TRAITS[t].rarity).toBeDefined();
  });

  it('a newly met adventurer has every trait hidden', () => {
    for (let s = 1; s <= 20; s++) {
      const a = randomAdventurer(5, makeRng(s));
      expect(a.traits!.length).toBeGreaterThan(0);
      expect(a.hiddenTraits).toEqual(a.traits);
      expect(knownTraits(a)).toEqual([]);
      expect(hiddenTraitCount(a)).toBe(a.traits!.length);
    }
  });
});

describe('picking traits', () => {
  it(`allows at most ${MAX_TRAITS}, none twice, none that clash, and Veteran only from level 8`, () => {
    expect(traitAddBlock(['hardy'], 'hardy')).toMatch(/Already has Hardy/);
    expect(traitAddBlock(['hardy', 'handy', 'haggler'], 'brave')).toMatch(/At most 3/);
    expect(traitAddBlock(['hardy'], 'frail')).toMatch(/Doesn't go with Hardy/);
    expect(traitAddBlock(['frail'], 'hardy')).toMatch(/Doesn't go with Frail/);
    expect(traitAddBlock([], 'protagonist')).toMatch(/can't be picked/);
    // Protagonist doesn't count toward the three.
    expect(traitAddBlock(['protagonist', 'hardy', 'handy'], 'haggler')).toBeNull();
    expect(traitPickBlock([], 'veteran', 1)).toMatch(/level 8/);
    expect(traitPickBlock([], 'veteran', 8)).toBeNull();
  });

  it("the main character keeps the picked traits, plus Protagonist, none hidden", () => {
    const main = hero('Main');
    main.traits = ['brave', 'glutton'];
    const s = newCampaign(main, 'Testers', makeRng(1));
    expect(s.party[0].traits).toEqual(['brave', 'glutton', 'protagonist']);
    expect(s.party[0].hiddenTraits).toBeUndefined();
  });
});

describe('hidden traits', () => {
  it('previews and prices go by the known traits only', () => {
    const c = hero();
    c.traits = ['hardy', 'brave'];
    c.hiddenTraits = ['brave'];
    expect(asKnown(c).traits).toEqual(['hardy']);
    expect(asKnown(c).hiddenTraits).toBeUndefined();
    expect(c.traits).toEqual(['hardy', 'brave']);
    expect(traitPriceFactor(c)).toBeCloseTo(1.1);
    // Brave is rare: x1.2 once it's known.
    revealTrait(c, 'brave');
    expect(traitPriceFactor(c)).toBeCloseTo(1.1 * 1.2);
    const bad = hero();
    bad.traits = ['gloomy'];
    expect(traitPriceFactor(bad)).toBeCloseTo(0.9);
    expect(talentPriceFactor({ ...bad, talents: undefined })).toBeCloseTo(talentPriceFactor({ talents: undefined }) * 0.9);
    takeReveals();
  });

  it('a hidden trait shows itself the first time it takes effect, once', () => {
    takeReveals();
    const c = hero('Bram');
    c.traits = ['hardy'];
    c.hiddenTraits = ['hardy'];
    c.health = 50;
    changeHealth(c, 10);
    expect(c.health).toBe(65);
    expect(c.hiddenTraits).toBeUndefined();
    expect(takeReveals()).toEqual([`Bram shows a hidden trait: Hardy. ${TRAITS.hardy.description}`]);
    changeHealth(c, 10);
    expect(takeReveals()).toEqual([]);
  });

  it("a hidden trait that changes nothing stays hidden (Hardy at full Health)", () => {
    takeReveals();
    const c = hero();
    c.traits = ['hardy'];
    c.hiddenTraits = ['hardy'];
    c.health = 100;
    changeHealth(c, 10);
    expect(c.hiddenTraits).toEqual(['hardy']);
    expect(takeReveals()).toEqual([]);
  });

  it('XP traits scale XP and show themselves', () => {
    takeReveals();
    const c = hero();
    c.traits = ['quick_learner'];
    c.hiddenTraits = ['quick_learner'];
    expect(traitXp(c, 100)).toBe(125);
    expect(c.hiddenTraits).toBeUndefined();
    expect(takeReveals()).toHaveLength(1);
    const v = hero();
    v.traits = ['veteran'];
    expect(traitXp(v, 100)).toBe(75);
  });
});

describe('Strategic Layer traits', () => {
  it('Ascetic and Highborn change the food and lodging they expect', () => {
    const c = hero();
    c.contract = { type: 'main' };
    const base = expectedQuality(c);
    expect(expectedQuality({ ...c, traits: ['ascetic'] })).toBe(0);
    expect(expectedQuality({ ...c, traits: ['highborn'] })).toBe(Math.min(3, base + 1));
    // Ascetic: no Morale from better food.
    const a = { ...hero(), contract: { type: 'main' as const }, traits: ['ascetic' as const] };
    expect(foodMorale(a, 'luxury')).toBe(0);
    expect(foodMorale({ ...a, traits: [] }, 'luxury')).toBeGreaterThan(0);
  });

  it("Brave ignores the Morale penalty in battle (not the injury)", () => {
    const c = hero();
    c.morale = 50;
    const plain = combatPenalty(c);
    expect(plain).toBeGreaterThan(0);
    c.traits = ['brave'];
    expect(combatPenalty(c)).toBe(0);
    c.health = 70;
    expect(combatPenalty(c)).toBeGreaterThan(0);
  });

  it('a Wayfinder in the lineup speeds up travel; a hidden one only once found out', () => {
    const s = start();
    expect(travelSpeed(s)).toBe(1);
    const w = randomAdventurer(3, makeRng(4));
    w.traits = ['wayfinder'];
    w.hiddenTraits = ['wayfinder'];
    s.party.push(w);
    s.lineup.push(w.id);
    expect(lineupMembers(s)).toContain(w);
    expect(travelSpeed(s)).toBeCloseTo(TRAITS.wayfinder.travelSpeed!);
    expect(travelSpeed(s, true)).toBe(1);
  });
});

describe('custom recruits', () => {
  it('good traits cost renown by rarity; mixed and bad ones are free', () => {
    const c = hero();
    c.talents = startingTalents();
    const R = GUILD.scouting.traitRenown;
    expect(scoutCost(c)).toBe(0);
    c.traits = ['handy'];
    expect(traitsCost(c)).toBe(R.common);
    c.traits = ['handy', 'wayfinder', 'brave'];
    expect(traitsCost(c)).toBe(R.common + R.uncommon + R.rare);
    c.traits = ['hulking', 'gloomy'];
    expect(traitsCost(c)).toBe(0);
    c.traits = ['hulking', 'brave'];
    expect(scoutCost(c)).toBe(R.rare);
  });

  it('keeps the traits picked, none hidden, and refuses a set that clashes', () => {
    const s = start();
    s.renown = 1000;
    const c = hero('Ada');
    c.talents = startingTalents();
    c.traits = ['hardy', 'frail'];
    expect(commissionBlock(s, c)).toMatch(/don't go together/);
    c.traits = ['hardy', 'gloomy'];
    c.hiddenTraits = ['gloomy'];
    expect(commissionRecruit(s, c)).toBeNull();
    expect(s.renown).toBe(1000 - GUILD.scouting.traitRenown[TRAITS.hardy.rarity!]);
    expect(s.scouting!.character.traits).toEqual(['hardy', 'gloomy']);
    expect(s.scouting!.character.hiddenTraits).toBeUndefined();
  });
});

describe('battle traits', () => {
  it('Hulking: more Health, less Movement, shown at the start of the battle', () => {
    const plain = makeUnit(hero(), 'player', { x: 1, y: 1 });
    const c = hero('Big');
    c.traits = ['hulking'];
    c.hiddenTraits = ['hulking'];
    const u = makeUnit(c, 'player', { x: 1, y: 1 });
    expect(u.stats.health).toBe(Math.round(plain.stats.health * 1.2));
    expect(u.stats.movement).toBe(plain.stats.movement - 4);
    expect(c.hiddenTraits).toEqual(['hulking']);
    const e = makeUnit(hero('E'), 'enemy', { x: 6, y: 1 });
    const b = new Battle(openMap(), [u, e], makeRng(1));
    expect(b.takeOpening()).toEqual([{ type: 'trait', target: u.uid, trait: 'hulking' }]);
    expect(c.hiddenTraits).toBeUndefined();
    expect(b.takeOpening()).toEqual([]);
  });

  it("Northerner can't be Chilled, and shows itself when it shrugs it off", () => {
    const c = hero('North');
    c.traits = ['northerner'];
    c.hiddenTraits = ['northerner'];
    const u = makeUnit(c, 'player', { x: 1, y: 1 });
    const e = makeUnit(hero('E'), 'enemy', { x: 2, y: 1 });
    const b = new Battle(openMap(), [u, e], makeRng(1));
    const events = b['applyStatus'](e, u, 'chilled', 2, 1);
    expect(events[0]).toMatchObject({ type: 'resist', immune: true });
    expect(events).toContainEqual({ type: 'trait', target: u.uid, trait: 'northerner' });
    expect(u.statuses.some((s) => s.id === 'chilled')).toBe(false);
    expect(c.hiddenTraits).toBeUndefined();
  });

  it('Eagle-Eyed adds Vision', () => {
    const plain = makeUnit(hero(), 'player', { x: 1, y: 1 });
    const c = hero();
    c.traits = ['eagle_eyed'];
    expect(makeUnit(c, 'player', { x: 1, y: 1 }).stats.vision).toBe(plain.stats.vision + 2);
  });
});

describe('saves', () => {
  it('keep hidden traits and nights in the city', () => {
    const s = start();
    const a = s.party[0];
    a.traits = ['wanderlust', 'glutton', 'protagonist'];
    a.hiddenTraits = ['glutton'];
    a.cityNights = 2;
    const r = parseSave(serializeSave(s));
    if (!r.ok) throw new Error(r.error);
    const back = r.state.party.find((c) => c.id === a.id)!;
    expect(back.traits).toEqual(['wanderlust', 'glutton', 'protagonist']);
    expect(back.hiddenTraits).toEqual(['glutton']);
    expect(back.cityNights).toBe(2);
  });

  it('drop a hidden trait the adventurer does not have', () => {
    const s = start();
    const file = JSON.parse(serializeSave(s));
    file.party[0].hiddenTraits = ['glutton'];
    const r = parseSave(JSON.stringify(file));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.state.party[0].hiddenTraits).toBeUndefined();
  });
});
