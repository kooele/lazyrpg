import { describe, expect, it } from 'vitest';
import { GUILD } from '../src/data/guild';
import { STAT_CONFIG } from '../src/data/stats';
import { MAX_TRAITS, TRAITS, traitCategory } from '../src/data/traits';
import { TRAIT_IDS, type Character } from '../src/data/types';
import type { BattleMap, Terrain } from '../src/game/grid';
import { Battle, makeEnemy, makeUnit } from '../src/game/battle';
import { createCharacter, makeRng } from '../src/game/character';
import { advanceDay, drinksCost, lineupMembers, newCampaign } from '../src/game/city';
import { changeHealth, changeMorale, combatPenalty, expectedQuality, foodMorale } from '../src/game/condition';
import { leaveParty, partyMemberContract, shiftRelationship, talentPriceFactor } from '../src/game/contracts';
import { randomAdventurer } from '../src/game/people';
import { parseSave, serializeSave } from '../src/game/save';
import { commissionBlock, commissionRecruit, scoutCost, startingTalents, traitsCost } from '../src/game/scouting';
import {
  asKnown, hiddenTraitCount, knownTraits, revealTrait, rollTraits, takeReveals, traitAddBlock,
  traitListBlock, traitPickBlock, traitPriceFactor, traitXp, traitsClash,
} from '../src/game/traits';
import { travelSpeed } from '../src/game/travel';
import { key } from '../src/game/grid';
import { SKILLS } from '../src/data/content';
import { CITY_NODE } from '../src/data/region';
import { getawayChance } from '../src/game/encounters';
import { buyGear, orderGear, smithyDay } from '../src/game/smithy';
import { expectedGift, giftRelationship, handOverText, type HandOver } from '../src/game/gifts';
import { gear, gearName, resaleValue } from '../src/game/gear';
import { cargoCapacity } from '../src/game/cargo';
import { eatSupplies, nightlySupplies } from '../src/game/supplies';
import { nextUpgrade, upgradeOf } from '../src/game/wealth';

// Spacing is off here (neighbours would lower every number below); tactics.test.ts covers it.
STAT_CONFIG.spacing.attackPenalty = 0;

const hero = (name = 'H', weapon = 'sword'): Character => {
  const c = createCharacter(name, '#3d7be0', weapon, undefined, undefined, '');
  c.morale = 100;
  return c;
};
const start = () => newCampaign(hero('Main'), 'Testers', makeRng(1));
const openMap = (w = 10, h = 7): BattleMap => ({ width: w, height: h, tiles: Array.from({ length: h }, () => Array<Terrain>(w).fill('grass')) });

describe('rolling traits', () => {
  it('rolls 1 to 3 traits that fit together', () => {
    const counts = [0, 0, 0, 0];
    let firstBattle = 0;
    for (let s = 1; s <= 400; s++) {
      const list = rollTraits(1 + (s % 12), makeRng(s));
      counts[list.length]++;
      expect(new Set(list).size).toBe(list.length);
      for (const a of list) for (const b of list) if (a !== b) expect(traitsClash(a, b)).toBe(false);
      if (list.includes('veteran')) expect(1 + (s % 12)).toBeGreaterThanOrEqual(8);
      // The first two are one battle and one non-battle trait.
      if (list.length >= 2) expect(traitCategory(list[0])).not.toBe(traitCategory(list[1]));
      firstBattle += list.length && traitCategory(list[0]) === 'battle' ? 1 : 0;
    }
    // The first trait is battle or non-battle alike.
    expect(firstBattle).toBeGreaterThan(160);
    expect(firstBattle).toBeLessThan(240);
    expect(counts[0]).toBe(0);
    // About 50% / 40% / 10%.
    expect(counts[1]).toBeGreaterThan(150);
    expect(counts[2]).toBeGreaterThan(110);
    expect(counts[3]).toBeGreaterThan(15);
    expect(counts[3]).toBeLessThan(counts[2]);
  });

  it('has 46 traits to roll or pick, half battle and half non-battle, each with a rarity', () => {
    expect(TRAIT_IDS).toHaveLength(46);
    for (const t of TRAIT_IDS) expect(TRAITS[t].rarity).toBeDefined();
    expect(TRAIT_IDS.filter((t) => traitCategory(t) === 'battle')).toHaveLength(23);
    // Battle traits for builds.
    for (const g of ['tank', 'physical', 'mage', 'assassin']) expect(TRAIT_IDS.filter((t) => TRAITS[t].group === g).length).toBeGreaterThanOrEqual(2);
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
    expect(traitAddBlock(['hardy', 'professional', 'haggler'], 'hulking')).toMatch(/At most 3/);
    expect(traitAddBlock(['hardy'], 'frail')).toMatch(/Doesn't go with Hardy/);
    expect(traitAddBlock(['frail'], 'hardy')).toMatch(/Doesn't go with Frail/);
    expect(traitAddBlock(['hardy', 'professional'], 'haggler')).toBeNull();
    // The first two are one of each; a third can be either.
    expect(traitAddBlock(['hardy'], 'handy')).toMatch(/has to be a battle one/);
    expect(traitAddBlock(['professional'], 'hulking')).toMatch(/has to be a non-battle one/);
    expect(traitAddBlock(['professional', 'hardy'], 'hulking')).toBeNull();
    expect(traitAddBlock(['professional', 'hardy'], 'handy')).toBeNull();
    expect(traitListBlock(['professional', 'hulking'])).toMatch(/need a non-battle one/);
    expect(traitListBlock(['professional', 'hulking', 'hardy'])).toBeNull();
    expect(traitPickBlock([], 'veteran', 1)).toMatch(/level 8/);
    expect(traitPickBlock([], 'veteran', 8)).toBeNull();
  });

  it("the main character keeps the picked traits and no others, none hidden", () => {
    const main = hero('Main');
    main.traits = ['professional', 'glutton'];
    const s = newCampaign(main, 'Testers', makeRng(1));
    expect(s.party[0].traits).toEqual(['professional', 'glutton']);
    expect(s.party[0].hiddenTraits).toBeUndefined();
  });
});

describe('hidden traits', () => {
  it('previews and prices go by the known traits only', () => {
    const c = hero();
    c.traits = ['hardy', 'professional'];
    c.hiddenTraits = ['professional'];
    expect(asKnown(c).traits).toEqual(['hardy']);
    expect(asKnown(c).hiddenTraits).toBeUndefined();
    expect(c.traits).toEqual(['hardy', 'professional']);
    expect(traitPriceFactor(c)).toBeCloseTo(1.1);
    // Professional is rare: x1.2 once it's known.
    revealTrait(c, 'professional');
    expect(traitPriceFactor(c)).toBeCloseTo(1.1 * 1.2);
    const bad = hero();
    bad.traits = ['frail'];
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
    expect(traitXp(c, 100)).toBe(110);
    expect(c.hiddenTraits).toBeUndefined();
    expect(takeReveals()).toHaveLength(1);
    const v = hero();
    v.traits = ['veteran'];
    expect(traitXp(v, 100)).toBe(90);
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

  it("Professional halves Morale's effect on battle stats (not the injury's)", () => {
    const c = hero();
    c.morale = 50;
    const plain = combatPenalty(c);
    expect(plain).toBeGreaterThan(0);
    c.traits = ['professional'];
    expect(combatPenalty(c)).toBeCloseTo(plain / 2);
    c.morale = 100;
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
    c.traits = ['handy', 'wayfinder', 'professional'];
    expect(traitsCost(c)).toBe(R.common + R.uncommon + R.rare);
    c.traits = ['hulking', 'frail'];
    expect(traitsCost(c)).toBe(0);
    c.traits = ['hulking', 'professional'];
    expect(scoutCost(c)).toBe(R.rare);
  });

  it('keeps the traits picked, none hidden, and refuses a set that clashes', () => {
    const s = start();
    s.renown = 1000;
    const c = hero('Ada');
    c.talents = startingTalents();
    c.traits = ['hardy', 'frail'];
    expect(commissionBlock(s, c)).toMatch(/don't go together/);
    c.traits = ['hardy', 'apathetic'];
    expect(commissionBlock(s, c)).toMatch(/need a battle one/);
    c.traits = ['hardy', 'hulking'];
    c.hiddenTraits = ['hulking'];
    expect(commissionRecruit(s, c)).toBeNull();
    expect(s.renown).toBe(1000 - GUILD.scouting.traitRenown[TRAITS.hardy.rarity!]);
    expect(s.scouting!.character.traits).toEqual(['hardy', 'hulking']);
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
    expect(u.stats.health).toBe(Math.round(plain.stats.health * 1.1));
    expect(u.stats.movement).toBe(plain.stats.movement - 2);
    expect(c.hiddenTraits).toEqual(['hulking']);
    const e = makeUnit(hero('E'), 'enemy', { x: 6, y: 1 });
    const b = new Battle(openMap(), [u, e], makeRng(1));
    expect(b.takeOpening()).toEqual([{ type: 'trait', target: u.uid, trait: 'hulking' }]);
    expect(c.hiddenTraits).toBeUndefined();
    expect(b.takeOpening()).toEqual([]);
  });

  it('Northerner resists Chilled more often, and shows itself when that made the difference', () => {
    const c = hero('North');
    c.traits = ['northerner'];
    c.hiddenTraits = ['northerner'];
    const u = makeUnit(c, 'player', { x: 1, y: 1 });
    u.stats.resist = 400;
    const e = makeUnit(hero('E'), 'enemy', { x: 2, y: 1 });
    let roll = 0;
    const b = new Battle(openMap(), [u, e], () => roll);
    const plain = b.resistChance(u) / 100;
    // A roll a plain adventurer would fail, but within a fifth more.
    roll = Math.min(0.99, plain * 1.1);
    const events = b['applyStatus'](e, u, 'chilled', 2, 1);
    expect(events[0]).toMatchObject({ type: 'resist' });
    expect(events).toContainEqual({ type: 'trait', target: u.uid, trait: 'northerner' });
    expect(u.statuses.some((s) => s.id === 'chilled')).toBe(false);
    expect(c.hiddenTraits).toBeUndefined();
  });

});

describe('saves', () => {
  it('keep hidden traits and nights in the city', () => {
    const s = start();
    const a = s.party[0];
    a.traits = ['wanderlust', 'glutton'];
    a.hiddenTraits = ['glutton'];
    a.cityNights = 2;
    const r = parseSave(serializeSave(s));
    if (!r.ok) throw new Error(r.error);
    const back = r.state.party.find((c) => c.id === a.id)!;
    expect(back.traits).toEqual(['wanderlust', 'glutton']);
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

describe('build traits', () => {
  const at = (c: Character, x = 1, y = 1, team: 'player' | 'enemy' = 'player') => makeUnit(c, team, { x, y });
  const withTraits = (...traits: NonNullable<Character['traits']>) => {
    const c = hero();
    c.traits = [...traits];
    return c;
  };

  it('Brawny and Bookworm shift attack one way or the other', () => {
    const plain = at(hero()).stats;
    const brawny = at(withTraits('brawny')).stats;
    expect(brawny.pAtk).toBe(Math.round(plain.pAtk * 1.05));
    expect(brawny.mAtk).toBe(Math.round(plain.mAtk * 0.95));
    expect(at(withTraits('bookworm')).stats.mAtk).toBe(Math.round(plain.mAtk * 1.05));
  });

  it('Hot-Headed: steps toward the enemy cost 25% less; Cowardly: steps away', () => {
    const map = openMap(16, 7);
    const foe = () => at(hero('E'), 14, 3, 'enemy');
    const cost = (traits: NonNullable<Character['traits']>, x: number) => {
      const u = at(withTraits(...traits), 7, 3);
      const b = new Battle(map, [u, foe()], makeRng(1));
      return b.reachable(u).get(key(x, 3))?.cost;
    };
    const step = cost([], 8)!;
    expect(cost(['hot_headed'], 8)).toBeCloseTo(step * 0.75);
    expect(cost(['hot_headed'], 6)).toBeCloseTo(step);
    expect(cost(['cowardly'], 6)).toBeCloseTo(step * 0.75);
    expect(cost(['cowardly'], 8)).toBeCloseTo(step);
  });

  it('Slow to Anger: -5% attack at first, +5% for each enemy attack, up to 3', () => {
    const c = withTraits('slow_to_anger');
    const u = at(c);
    const e = at(hero('E'), 2, 1, 'enemy');
    const b = new Battle(openMap(), [u, e], makeRng(1));
    const base = at(hero()).stats.pAtk;
    expect(b.stat(u, 'pAtk')).toBe(Math.round(base * 0.95));
    const attack = () => {
      b['actionSeq'] += 1;
      b['rile'](e, u, []);
    };
    attack();
    b['rile'](e, u, []); // a second hit of the same attack counts once
    expect(b.stat(u, 'pAtk')).toBe(base);
    for (let i = 0; i < 5; i++) attack();
    expect(b.stat(u, 'pAtk')).toBe(Math.round(base * 1.1));
  });

  it('Shieldmate: +5% Defense and Resist with an ally next to them', () => {
    const u = at(withTraits('shieldmate'), 1, 1);
    const ally = at(hero('A'), 4, 4);
    const b = new Battle(openMap(), [u, ally, at(hero('E'), 8, 5, 'enemy')], makeRng(1));
    const alone = b.stat(u, 'defense');
    ally.x = 2;
    ally.y = 2;
    expect(b.stat(u, 'defense')).toBe(Math.round(alone * 1.05));
  });

  it('Manslayer deals 10% more to humans and takes 10% less from them; a Hunter hits wild animals harder', () => {
    const m = at(withTraits('manslayer'));
    const h = at(withTraits('hunter'), 1, 3);
    const bandit = at(makeEnemy('bandit', 3, makeRng(1)), 3, 1, 'enemy');
    const wolf = at(makeEnemy('grey_wolf', 3, makeRng(2)), 4, 1, 'enemy');
    const rival = at(hero('R'), 5, 1, 'enemy');
    const b = new Battle(openMap(), [m, h, bandit, wolf, rival], makeRng(1));
    expect(b.traitDamageMult(m, bandit)).toBeCloseTo(1.1);
    expect(b.traitDamageMult(m, rival)).toBeCloseTo(1.1);
    expect(b.traitDamageMult(bandit, m)).toBeCloseTo(0.9);
    expect(b.traitDamageMult(m, wolf)).toBe(1);
    expect(b.traitDamageMult(wolf, m)).toBe(1);
    expect(b.traitDamageMult(h, wolf)).toBeCloseTo(1.1);
    expect(h.stats.vision).toBe(at(hero('P')).stats.vision + 1);
  });

  it('Duelist: better against the foe they are engaged with, worse against everyone else', () => {
    const d = at(withTraits('duelist'));
    const e = at(hero('E'), 2, 1, 'enemy');
    const f = at(hero('F'), 8, 5, 'enemy');
    const b = new Battle(openMap(), [d, e, f], makeRng(1));
    expect(b.traitDamageMult(d, e)).toBe(1);
    expect(b.traitDamageMult(f, d)).toBe(1);
    d.engagedWith = e.uid;
    e.engagedWith = d.uid;
    expect(b.traitDamageMult(d, e)).toBeCloseTo(1.1);
    expect(b.traitDamageMult(e, d)).toBeCloseTo(0.9);
    expect(b.traitDamageMult(f, d)).toBeCloseTo(1.1);
  });

  it('Predator: +10% damage against an enemy on its own', () => {
    const k = at(withTraits('predator'));
    const e = at(hero('E'), 2, 1, 'enemy');
    const f = at(hero('F'), 8, 5, 'enemy');
    const b = new Battle(openMap(), [k, e, f], makeRng(1));
    expect(b.traitDamageMult(k, e)).toBeCloseTo(1.1);
    f.x = 3;
    f.y = 1;
    expect(b.traitDamageMult(k, e)).toBe(1);
  });

  it('Hedge Witch: their statuses ignore 15% of the Resist, and it shows when that made the difference', () => {
    const c = withTraits('hedge_witch');
    c.hiddenTraits = ['hedge_witch'];
    const w = at(c);
    const e = at(hero('E'), 2, 1, 'enemy');
    e.stats.resist = 400;
    let roll = 0;
    const b = new Battle(openMap(), [w, e], () => roll);
    const base = b.resistChance(e) / 100;
    const cursed = b.resistChance(e, w) / 100;
    e.stats.resist = 340;
    expect(cursed).toBeCloseTo(b.resistChance(e) / 100, 2);
    e.stats.resist = 400;
    expect(b.resistChance(e, w, true)).toBe(b.resistChance(e));
    roll = (base + cursed) / 2;
    const events = b['applyStatus'](w, e, 'slow', 2, 1);
    expect(e.statuses.some((x) => x.id === 'slow')).toBe(true);
    expect(events).toContainEqual({ type: 'trait', target: w.uid, trait: 'hedge_witch' });
    expect(c.hiddenTraits).toBeUndefined();
  });

  it('Mender: heals restore 5% more', () => {
    const plain = at(hero('P', 'staff'));
    const healer = at(Object.assign(hero('M', 'staff'), { traits: ['mender'] }));
    const b = new Battle(openMap(), [plain, healer, at(hero('E'), 8, 5, 'enemy')], makeRng(1));
    expect(Math.abs(b.healAmount(healer, SKILLS.heal) - b.healAmount(plain, SKILLS.heal) * 1.05)).toBeLessThanOrEqual(1);
  });

  it('Nimble: 30% less damage from opportunity attacks', () => {
    const plain = at(hero('P'), 1, 1);
    const nimble = at(withTraits('nimble'), 1, 3);
    const e = at(hero('E'), 2, 2, 'enemy');
    const b = new Battle(openMap(), [plain, nimble, e], makeRng(1));
    const part = SKILLS.basic_attack.hits![0];
    const hurt = (v: typeof plain) => b['dealHit'](e, v, part, 'opportunity').reduce((n, x) => n + (x.type === 'damage' ? x.amount : 0), 0);
    expect(Math.abs(hurt(nimble) - hurt(plain) * 0.7)).toBeLessThanOrEqual(1);
  });

  it('Manhunter: a 50% roll to catch an escaped human, one a battle each', () => {
    const setup = (hunters: number, bandits: number) => {
      const us = Array.from({ length: hunters }, (_, i) => at(withTraits('manhunter'), 1, 1 + i));
      const prey = Array.from({ length: bandits }, (_, i) => at(makeEnemy('bandit', 3, makeRng(i + 1)), 5, 1 + i, 'enemy'));
      const wolf = at(makeEnemy('grey_wolf', 3, makeRng(9)), 6, 5, 'enemy');
      for (const x of [...prey, wolf]) {
        x.alive = false;
        x.escaped = true;
      }
      return { b: new Battle(openMap(), [...us, ...prey, wolf], makeRng(1)), prey };
    };
    const one = setup(1, 2);
    expect(one.b.catchEscapees(() => 0.6).caught).toEqual([]);
    // Every roll succeeds, but one Manhunter catches only one; the wolf isn't human.
    expect(one.b.catchEscapees(() => 0.4).caught).toEqual([one.prey[0]]);
    // Two Manhunters: the first misses the first bandit and the second catches it; the first then catches the other.
    const two = setup(2, 2);
    const rolls = [0.6, 0.4, 0.4];
    expect(two.b.catchEscapees(() => rolls.shift()!).caught).toEqual(two.prey);
    takeReveals();
  });

  it('Hedge Witch lowers the Resist stat like penetration, not the chance', () => {
    const w = at(withTraits('hedge_witch'));
    const e = at(hero('E'), 2, 1, 'enemy');
    e.stats.resist = 200;
    const b = new Battle(openMap(), [w, e], makeRng(1));
    const cursed = b.resistChance(e, w);
    e.stats.resist = 170;
    expect(cursed).toBe(b.resistChance(e));
  });

  it('battle traits stay small next to passives', () => {
    // Passives give about +20-25% (Pack Tactics, Amplify, Stony Hide) or 4 Movement (Scout).
    for (const t of TRAIT_IDS.filter((x) => traitCategory(x) === 'battle')) {
      const d = TRAITS[t];
      const pcts = [
        ...Object.values(d.statPct ?? {}), ...Object.values(d.withLeader ?? {}), ...Object.values(d.withAlly ?? {}),
        ...Object.values(d.alone?.statPct ?? {}), d.vsTag?.pct ?? 0, d.vsCategory?.pct ?? 0, d.fromCategory?.pct ?? 0,
        d.vsIsolated?.pct ?? 0, d.duel?.dealt ?? 0, d.duel?.taken ?? 0, d.duel?.others ?? 0,
        d.riled ? d.riled.perAttack * d.riled.max + d.riled.start : 0, (d.healing ?? 1) - 1, (d.statusDamage?.mult ?? 1) - 1,
      ];
      for (const p of pcts) expect(Math.abs(p), t).toBeLessThanOrEqual(0.1 + 1e-9);
      expect(Math.abs((d.resistMore?.mult ?? 1) - 1), t).toBeLessThanOrEqual(0.2 + 1e-9);
      for (const f of Object.values(d.statFlat ?? {})) expect(Math.abs(f), t).toBeLessThanOrEqual(2);
    }
  });
});

describe('road traits', () => {
  it('a Glutton eats 2 supplies a night camped, and a Forager saves 2', () => {
    const s = start();
    const g = withHidden(randomAdventurer(3, makeRng(2)), 'glutton');
    const f = withHidden(randomAdventurer(3, makeRng(3)), 'forager');
    s.pack = { supplies: 10 };
    expect(eatSupplies(s, [s.party[0], g]).fed).toHaveLength(2);
    expect(s.pack.supplies).toBe(7);
    expect(g.hiddenTraits).toBeUndefined();
    const r = eatSupplies(s, [s.party[0], g, f]);
    expect(r.foraged).toBe(2);
    expect(s.pack.supplies).toBe(5);
    expect(f.hiddenTraits).toBeUndefined();
    // Out of supplies: who can't get all they need goes hungry.
    s.pack = { supplies: 1 };
    const none = eatSupplies(s, [g]);
    expect(none.hungry).toEqual([g]);
    expect(s.pack.supplies).toBe(0);
    takeReveals();
  });

  it("the trip's supplies go by the appetites the party knows", () => {
    const g = withHidden(randomAdventurer(3, makeRng(2)), 'glutton');
    expect(nightlySupplies([hero(), g])).toBe(2);
    revealTrait(g, 'glutton');
    expect(nightlySupplies([hero(), g])).toBe(3);
    takeReveals();
  });

  it('Watchful makes getting away likelier; a Strong Back carries more cargo, once known', () => {
    const s = start();
    const w = withHidden(randomAdventurer(3, makeRng(5)), 'watchful', 'strong_back');
    w.contract = partyMemberContract(w, 1, 1);
    s.party.push(w);
    s.lineup.push(w.id);
    const per = GUILD.travel.cargo.perMember;
    expect(cargoCapacity(s)).toBe(2 * per);
    revealTrait(w, 'strong_back');
    // They carry twice as much as anyone else.
    expect(cargoCapacity(s)).toBe(per + 2 * per);
    s.travel = { at: CITY_NODE, members: [s.party[0].id, w.id] };
    expect(getawayChance(s)).toBe(0.75);
    expect(getawayChance(s, true)).toBe(GUILD.travel.encounters.getawayChance);
    takeReveals();
  });
});

describe('gifts', () => {
  const member = (s: ReturnType<typeof start>, seed = 4) => {
    const c = randomAdventurer(3, makeRng(seed));
    c.traits = [];
    delete c.hiddenTraits;
    c.contract = partyMemberContract(c, s.day, 1);
    c.wealth = 0;
    c.relationship = 20;
    s.party.push(c);
    return c;
  };

  it('gear the Smithy makes for a member is a gift: worn, the old piece sold, relationship up', () => {
    const s = start();
    s.gold = 5000;
    const c = member(s);
    c.offhand = null;
    c.skillIds = []; // (no weapon skills to unlearn)
    const old = c.weapon!;
    expect(orderGear(s, c.id, 'weapon', 'bow', 'fine')).toBeNull();
    expect(c.relationship).toBe(20); // only once it's handed over
    let lines: string[] = [];
    for (let i = 0; i < 5; i++) lines = smithyDay(s);
    const sold = resaleValue('weapon', old);
    expect(lines).toEqual([`The Smithy finished ${c.name}'s Fine Bow. ${c.name}'s relationship +25. They sold their old ${gearName(old, 'weapon')} (${sold} gold).`]);
    expect(c.weapon).toEqual({ type: 'bow', quality: 'fine' });
    expect([s.inventory, c.wealth, c.relationship]).toEqual([[], sold, 20 + 25]);
    // Their target gear is now the gift's type.
    expect(upgradeOf(c, 'weapon')).toMatchObject({ type: 'bow', quality: 'masterwork' });
    // It goes with them if they leave.
    leaveParty(s, c);
    expect(s.inventory).toEqual([]);
  });

  it('gifts are worth their price / 20 if better than the piece they had, / 50 if not; gear for yourself is no gift', () => {
    expect(GUILD.gift.goldPerRelationship).toEqual({ upgrade: 20, other: 50 });
    const s = start();
    s.gold = 5000;
    const c = member(s);
    const armor = (quality: string, type = 'mail') => {
      const expected = expectedGift(c, 'armor', type, quality);
      const r = buyGear(s, c.id, 'armor', type, quality) as HandOver;
      expect(r.relationship).toBeCloseTo(expected);
      return r;
    };
    // Nothing on before: even Crude is better. Then a better piece, the same again in another type, and a worse one.
    c.armor = null;
    expect(armor('crude')).toMatchObject({ given: 'Crude Mail', relationship: 1, sold: null });
    expect(armor('common')).toMatchObject({ relationship: 5, sold: { name: 'Crude Mail', gold: 10 }, kept: null, next: { type: 'mail', quality: 'fine' } });
    expect(armor('common', 'plate').relationship).toBeCloseTo(2);
    const worse = armor('crude');
    expect(worse.relationship).toBeCloseTo(0.4);
    expect(handOverText(c, worse)).toContain('relationship +0.4.');
    expect(c.relationship).toBeCloseTo(20 + 1 + 5 + 2 + 0.4);
    // Masterwork: 125, up to the limit of 100.
    expect([giftRelationship(500, true), giftRelationship(500, false), giftRelationship(2500, true), giftRelationship(2500, false)]).toEqual([25, 10, 125, 50]);
    expect(expectedGift(c, 'armor', 'mail', 'masterwork')).toBeCloseTo(100 - 28.4);
    expect(orderGear(s, c.id, 'armor', 'mail', 'masterwork')).toBeNull();
    for (let i = 0; i < 25; i++) smithyDay(s);
    expect(c.relationship).toBe(100);
    expect(buyGear(s, s.mainId, 'armor', 'mail', 'common')).toMatchObject({ given: 'Common Mail', relationship: 0, sold: null, next: null });
  });

  it('one-handed weapons and off hands are smaller gifts, and a two-handed weapon has them sell both they had', () => {
    const s = start();
    s.gold = 5000;
    const c = member(s);
    Object.assign(c, { weapon: gear('sword'), offhand: null });
    expect(expectedGift(c, 'weapon', 'sword', 'fine')).toBe(15); // 300 gold
    expect(expectedGift(c, 'offhand', 'shield', 'fine')).toBe(10); // 200 gold
    c.weapon = gear('sword', 'fine');
    c.offhand = gear('shield');
    c.armor = null;
    expect(nextUpgrade(c)).toMatchObject({ kind: 'offhand', type: 'shield', quality: 'common', price: 40 });
    const had = c.wealth ?? 0;
    const r = buyGear(s, c.id, 'weapon', 'spear', 'common') as HandOver;
    expect(r.sold).toEqual({ name: 'Fine Sword and Crude Shield', gold: 150 + 4 });
    expect(handOverText(c, r)).toContain('They sold their old Fine Sword and Crude Shield (154 gold).');
    expect([c.weapon, c.offhand, c.wealth]).toEqual([gear('spear', 'common'), null, had + 154]);
  });

  it('Materialistic members value gifts double, and the rest half', () => {
    const s = start();
    s.gold = 1000;
    const c = member(s);
    c.traits = ['materialistic'];
    c.weapon = gear('spear', 'crude');
    c.hiddenTraits = ['materialistic'];
    expect(expectedGift(c, 'weapon', 'spear', 'common')).toBe(5); // the party doesn't know yet
    buyGear(s, c.id, 'weapon', 'spear', 'common');
    expect(c.relationship).toBe(20 + 2 * 5);
    expect(c.hiddenTraits).toBeUndefined();
    const was = c.relationship!;
    shiftRelationship(c, 4);
    expect(c.relationship).toBe(was + 2);
    takeReveals();
  });
});

function withHidden(c: Character, ...traits: NonNullable<Character['traits']>): Character {
  c.traits = [...traits];
  c.hiddenTraits = [...traits];
  return c;
}

describe('non-battle traits', () => {
  const member = (s: ReturnType<typeof start>, seed: number, ...traits: NonNullable<Character['traits']>) => {
    const c = randomAdventurer(3, makeRng(seed));
    c.traits = [...traits];
    delete c.hiddenTraits;
    c.contract = partyMemberContract(c, s.day, 1);
    c.health = 50;
    c.morale = 50;
    s.party.push(c);
    return c;
  };

  it('Apathetic: every Morale change is 25% smaller', () => {
    const c = hero();
    c.traits = ['apathetic'];
    c.morale = 50;
    changeMorale(c, 8);
    expect(c.morale).toBe(56);
    changeMorale(c, -8);
    expect(c.morale).toBe(50);
  });

  it('a Glutton recovers 3 Health a day they eat; a Homesick member gains Morale in the city', () => {
    const s = start();
    s.gold = 5000;
    const plain = member(s, 3);
    const glutton = member(s, 4, 'glutton');
    const homesick = member(s, 5, 'homesick');
    advanceDay(s, makeRng(1), 'city');
    expect(glutton.health! - plain.health!).toBe(3);
    expect(homesick.morale! - plain.morale!).toBe(1);
  });

  it('a Heavy Drinker drinks twice as much: their share of a round costs double', () => {
    const s = start();
    const a = member(s, 3);
    const d = member(s, 4, 'heavy_drinker');
    s.lastQuestDay = s.day;
    s.questMembers = [a.id];
    const one = drinksCost(s, 'standard');
    s.questMembers = [a.id, d.id];
    expect(drinksCost(s, 'standard')).toBe(3 * one);
  });

  it('Materialistic: relationship changes from gifts doubled, from anything else halved', () => {
    const c = hero();
    c.traits = ['materialistic'];
    c.relationship = 50;
    shiftRelationship(c, -4);
    expect(c.relationship).toBe(48);
    shiftRelationship(c, 4, true);
    expect(c.relationship).toBe(56);
    takeReveals();
  });
});
