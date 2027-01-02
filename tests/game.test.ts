import { describe, expect, it } from 'vitest';
import skillsJson from '../src/data/skills.json';
import equipmentJson from '../src/data/equipment.json';
import { ARMORS, BASIC_SKILLS, PASSIVE_SKILLS, SKILLS, SKILL_TREES, STATUSES, TREE_SKILLS, WEAPONS, hasTag, maxBodyRank, modeWithTag, parseContent, prerequisites, resolveWeaponSkill, skillEffect, skillPointsForLevel, skillStatText, skillStats, xpToNext } from '../src/data/content';
import enemiesJson from '../src/data/enemies.json';
import { ENCOUNTER, ENEMIES, ENEMY_GROUPS, parseEnemies } from '../src/data/enemies';
import { classic } from './classic';
import statsJson from '../src/data/stats.json';
import { STAT_CONFIG, parseStatConfig } from '../src/data/stats';
import type { Character, SkillDef } from '../src/data/types';
import { DEFEND_LEASH, RAID_ENGAGE, WANDER_PACE, aiTurn, takeStep, bestAction, defenderLeashed, inContact, raidsOn, holdFirmOdds, caution, fear, holdsFirm, planTurn, wanderStep, preferredMode, runAiTurn, shouldDisengage, shouldSurrender, sideStrength, threatAt, tribeRouted, wantsToFlee, watchesForOverwatch } from '../src/game/ai';
import { Battle, bundleTiles, wanderTiles, defenseMultiplier, resistChance, deploymentTiles, generateMix, makeEnemy, makeUnit, statEffectPct, statText, type Team, type Unit } from '../src/game/battle';
import { allSkills, bodyGain, skillBarLayout, swapBarSlots, bodyPoints as bodyPointsOf, bodyStats, createCharacter, deriveStats, enemyStats, freePoints, grantXp, isUnlocked, makeRng, pointsUsed, sanitizeLoadout } from '../src/game/character';
import { randomAdventurer } from '../src/game/people';
import { gear, weaponType } from '../src/game/gear';
import { DIRS, OPPOSITE, SIDES, coverBetween, depthOf, dist, hasLineOfSight, key, reachableTiles, passable, teamSide, withinRange, type BattleMap, type Point, type Side, type Terrain } from '../src/game/grid';
import { BUILDING_SPACE, generateHideoutMap, generateMap, generateVillageMap } from '../src/game/maps';
import { GAME_VERSION, parseSave, serializeSave, versionLine } from '../src/game/save';
import { skillShape } from '../src/game/reach';
import { advanceDays, newCampaign } from '../src/game/city';
import { demoMix, newDemo, resolveDemoBattle } from '../src/game/demo';
import { OBJECTIVES, fightsAtRange, hideoutPosts, payoutShare, raidSides, raidWaves } from '../src/game/objective';
import { GUILD } from '../src/data/guild';
import { makeQuest, questDifficulty, usualQuest } from '../src/game/board';

function openMap(w = 10, h = 7): BattleMap {
  return { width: w, height: h, tiles: Array.from({ length: h }, () => Array<Terrain>(w).fill('grass')) };
}

/** An Adventurer with a Crude weapon and no armor (gear is pinned below: see the note on the battle tests). */
function hero(weaponId = 'sword', skillIds: string[] = [], name = 'H'): Character {
  const c = createCharacter(name, '#3d7be0', weaponId, undefined, undefined, '');
  c.skillIds = skillIds;
  c.morale = 100; // full strength: the Morale penalty has its own tests
  return c;
}

/** A hero with a Crude Shield beside the sword. */
function shielded(): Character {
  return { ...hero('sword', ['shield_slam']), offhand: gear('shield') };
}

/** A level-6 Sword user: Health 750, Defense 63 (x0.613 damage), Resist 50. */
function tank(name = 'T'): Character {
  const c = hero('sword', [], name);
  c.level = 6;
  return c;
}

/** Rules with fog of war off: for tests of AI decisions that assume each side sees the whole map. */
const NO_FOG = { ...STAT_CONFIG, vision: { enabled: false } };

function setup(map: BattleMap, specs: { c: Character; team: Team; at: Point }[], rules = STAT_CONFIG) {
  const units = specs.map((s) => makeUnit(s.c, s.team, s.at));
  return { battle: new Battle(map, units, makeRng(1), rules), units };
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

// The battle tests below pin base Defense and Resist to 0 so their damage numbers don't move whenever armor is
// rebalanced in stats.json (the real values are checked in the first test), and their growth to +10 a level. Level-1 numbers used below: base Health
// 500, P.Atk 100, M.Atk 100, Defense 0 and Resist 0 (both +10 a level), so level-1 Adventurers take full damage. Sword: P.Atk 100, M.Atk 80. Where a test needs Defense, it uses a level-6
// Sword user (tank()): Health 750, Defense 50 x 1.25 = 63 (x0.613 damage), Resist 50.

STAT_CONFIG.base.defense = 0;
STAT_CONFIG.base.resist = 0;
STAT_CONFIG.growthPerLevel.defense = 10;
STAT_CONFIG.growthPerLevel.resist = 10;
// Spacing is off here (neighbours would lower every number below); tactics.test.ts covers it.
STAT_CONFIG.spacing.attackPenalty = 0;

// Gear is pinned the same way: no base stats and no No Armor penalty, and the weapons these tests use keep the
// multipliers they were written with (Sword x1.25 Def, Staff x0.6 P.Atk / x1.2 M.Atk / x0.8 Def, Bow
// range 5 and x0.8 Def). The real equipment numbers are checked in gear.test.ts.
for (const w of Object.values(WEAPONS)) w.base = {};
ARMORS.none.modifiers = {};
WEAPONS.sword.modifiers = { mAtk: 0.8, defense: 1.25 };
WEAPONS.staff.modifiers = { pAtk: 0.6, mAtk: 1.2, defense: 0.8 };
WEAPONS.bow.modifiers = { mAtk: 0.8, defense: 0.8 };
WEAPONS.bow.range = 5;

/** A unit's Movement before Injury slows it (stats.json injury): what statuses and the like make of it. */
const uninjured = (b: Battle, u: Unit) => Math.round((b.stat(u, 'movement') / (1 - b.injury(u))) * 2) / 2;

describe('stats and content files', () => {
  it('loads the base stats from stats.json', () => {
    expect(parseStatConfig(statsJson).base).toMatchObject({ health: 500, pAtk: 100, mAtk: 100, mana: 200, defense: 20, resist: 20, movement: 16 });
    expect(parseStatConfig(statsJson).growthPerLevel).toMatchObject({ health: 50, mana: 20, pAtk: 10, mAtk: 10, defense: 2, resist: 2 });
    expect(STAT_CONFIG.base).toMatchObject({ health: 500, pAtk: 100, mAtk: 100, defense: 0, resist: 0, movement: 16 }); // pinned above
    expect(STAT_CONFIG.growthPerLevel).toMatchObject({ health: 50, defense: 10, resist: 10 }); // pinned above
  });

  it('rejects a broken stats config with a clear message', () => {
    expect(() => parseStatConfig({ base: { health: 'lots' }, growthPerLevel: {}, defenseScale: 100 })).toThrow(/base.health/);
  });

  it('weapons multiply base stats; level growth is automatic', () => {
    const c = hero('sword');
    expect(deriveStats(c)).toMatchObject({ health: 500, pAtk: 100, mAtk: 80, defense: 0, movement: 16 }); // 0 x 1.25
    c.weapon = gear('staff');
    expect(deriveStats(c)).toMatchObject({ pAtk: 60, mAtk: 120, defense: 0 });
    c.weapon = gear('bow');
    expect(deriveStats(c)).toMatchObject({ pAtk: 100, mAtk: 80, defense: 0 });
    grantXp(c, 270);
    expect(c.level).toBe(3);
    expect(deriveStats(c).health).toBe(600);
    // Level 6: Defense and Resist 0 + 5 x 10 = 50; a shield makes Defense x1.25.
    expect(deriveStats(tank())).toMatchObject({ health: 750, defense: 63, resist: 50 });
  });

  it('defense: 100 points = double effective health', () => {
    expect(defenseMultiplier(0)).toBe(1);
    expect(defenseMultiplier(100)).toBe(0.5);
  });

  it('skills.json and equipment.json are validated with precise errors', () => {
    const bad = clone(skillsJson) as Record<string, any>;
    bad.skills.kick.tags.push('flying');
    expect(() => parseContent(bad, equipmentJson)).toThrow(/skills.kick.tags\[3\].*"flying" is not defined/);
    const bad2 = clone(skillsJson) as Record<string, any>;
    bad2.skills.fireball.applyStatus[0].status = 'toxin';
    expect(() => parseContent(bad2, equipmentJson)).toThrow(/fireball.applyStatus\[0\].status/);
    const badW = clone(equipmentJson) as Record<string, any>;
    badW.weapons.bow.modifiers.luck = 2;
    expect(() => parseContent(skillsJson, badW)).toThrow(/weapons.bow.modifiers.luck/);
    const badA = clone(equipmentJson) as Record<string, any>;
    badA.armors.leather.builtIn = true;
    expect(() => parseContent(skillsJson, badA)).toThrow(/armors.*exactly one "builtIn"/);
  });

  describe('skill ranks, prerequisites, upgrades and choices', () => {
    /** skills.json with some skills changed (each a partial skill merged over the real one, or a whole new skill). */
    const withSkills = (changes: Record<string, Record<string, unknown>>, trees?: (t: { id: string; skills: string[] }[]) => void) => {
      const d = clone(skillsJson) as Record<string, any>;
      for (const [id, c] of Object.entries(changes)) d.skills[id] = { ...(d.skills[id] ?? {}), ...c };
      trees?.(d.skillTrees);
      return d;
    };
    const tree = (ts: { id: string; skills: string[] }[], id: string) => ts.find((t) => t.id === id)!;

    it('Double Strike, Power Strike, Charge, Kick and Tough It Out ranks; Blitz and Heroic Leap upgrade Charge at any rank, one or the other', () => {
      const ds = [SKILLS.double_strike, ...SKILLS.double_strike.higherRanks!];
      expect(ds.map((r) => [r.basicAttackDamage, r.cooldown, r.mana])).toEqual([[[1, 0.4], 2, 20], [[1, 0.6], 2, 30], [[1, 0.8], 2, 40]]);
      const ps = [SKILLS.power_strike, ...SKILLS.power_strike.higherRanks!];
      expect(ps.map((r) => [r.basicAttackDamage, r.pierce, r.cooldown, r.mana])).toEqual([[[1.2], 0.6, 2, 20], [[1.3], 0.65, 2, 30], [[1.4], 0.7, 2, 40]]);
      const ch = [SKILLS.charge, ...SKILLS.charge.higherRanks!];
      expect(ch.map((r) => [r.rangeScale, r.hits![0].pAtk, r.mana])).toEqual([[0.75, 0.8, 20], [1, 1, 30], [1.25, 1.2, 40]]);
      expect([SKILLS.execute.maxRank, SKILLS.execute.missingHpBonus!.max, SKILLS.execute.mana]).toEqual([1, 2, 30]);
      const tio = [SKILLS.tough_it_out, ...SKILLS.tough_it_out.higherRanks!];
      expect(tio.map((r) => [r.shield!.maxHpPct, r.shield!.missingHpPct, r.mana])).toEqual([[0.1, 0.1, 30], [0.15, 0.15, 45]]);
      expect(SKILL_TREES.find((t) => t.id === 'infighter')!.skills).toContain('tough_it_out');
      expect(SKILL_TREES.find((t) => t.id === 'vanguard')!.skills).not.toContain('tough_it_out');
      expect([SKILLS.flicker_strike.level, SKILLS.hit_and_run.level, SKILLS.arcane_shift.level]).toEqual([2, 3, 2]);
      expect(SKILLS.arcane_flux.name).toBe('Arcane Flux');
      const kick = [SKILLS.kick, ...SKILLS.kick.higherRanks!];
      expect(kick.map((r) => [r.hits![0].pAtk, r.mana])).toEqual([[0.4, 15], [0.6, 20], [0.8, 25]]);
      // Blitz costs Charge's mana + 20; both take Charge's reach and force.
      expect(SKILLS.blitz.maxRank).toBe(1);
      expect(SKILLS.blitz.mana).toBe(40);
      expect([SKILLS.heroic_leap.rangeScale, SKILLS.heroic_leap.hits, SKILLS.heroic_leap.mana]).toEqual([0.75, [{ pAtk: 0.8 }], 50]); // Charge's mana + 30
      expect(SKILLS.heroic_leap.upgradeOf).toBe('charge');
      expect(SKILLS.heroic_leap.choice).toBe(SKILLS.blitz.choice);
      expect([SKILLS.charge.cooldown, SKILLS.heroic_leap.cooldown]).toEqual([3, 3]);
      expect(() => parseContent(withSkills({ blitz: { inheritBonus: { cooldown: 1 } } }), equipmentJson)).toThrow(/inheritBonus.cooldown.*list "cooldown" in "inherits"/);
      expect(SKILLS.blitz.upgradeOf).toBe('charge');
      expect(prerequisites(SKILLS, SKILLS.blitz)).toEqual({ charge: 1 });
      expect(() => parseContent(withSkills({ blitz: { inherits: ['heal'] } }), equipmentJson)).toThrow(/inherits/);
    });

    it('ranks list only what changes, each over the rank before', () => {
      const c = parseContent(withSkills({ charge: { ranks: [{ range: 4, mana: 25 }, { range: 5 }] } }), equipmentJson);
      const charge = c.skills.charge;
      expect(charge.maxRank).toBe(3);
      expect(charge.higherRanks!.map((s) => [s.range, s.mana])).toEqual([[4, 25], [5, 25]]);
      expect(c.skills.engage.maxRank).toBe(1);
      expect(() => parseContent(withSkills({ charge: { ranks: [{ level: 4 }] } }), equipmentJson)).toThrow(/charge.ranks\[0\].level.*can't change between ranks/);
      expect(() => parseContent(withSkills({ charge: { ranks: [{ range: 'far' }] } }), equipmentJson)).toThrow(/charge.ranks\[0\].range/);
    });

    it('requires and upgradeOf name tree skills, at ranks they have, with no loops', () => {
      const ok = parseContent(withSkills({
        charge: { ranks: [{ range: 4 }] },
        blitz: { requires: { engage: 1, charge: 'max' } },
        kick_ii: { ...skillsJson.skills.kick, name: 'Kick II', level: 10, upgradeOf: 'kick' },
      }, (ts) => tree(ts, 'infighter').skills.push('kick_ii')), equipmentJson);
      expect(prerequisites(ok.skills, ok.skills.blitz)).toEqual({ engage: 1, charge: 2 });
      expect(prerequisites(ok.skills, ok.skills.kick_ii)).toEqual({ kick: 1 }); // an upgrade needs any rank
      const atMax = parseContent(withSkills({ kick_ii: { ...skillsJson.skills.kick, name: 'Kick II', level: 10, upgradeOf: 'kick', requires: { kick: 'max' } } }, (ts) => tree(ts, 'infighter').skills.push('kick_ii')), equipmentJson);
      expect(prerequisites(atMax.skills, atMax.skills.kick_ii)).toEqual({ kick: 3 }); // unless it asks for more
      expect(() => parseContent(withSkills({ blitz: { requires: { engage: 2 } } }), equipmentJson)).toThrow(/blitz.requires.engage.*asks for rank 2, but "engage" has 1/);
      expect(() => parseContent(withSkills({ blitz: { requires: { fireball: 1 } } }), equipmentJson)).not.toThrow();
      expect(() => parseContent(withSkills({ blitz: { requires: { overwatch: 1 } } }), equipmentJson)).toThrow(/not a skill-tree skill/);
      expect(() => parseContent(withSkills({ blitz: { upgradeOf: 'kick' } }), equipmentJson)).toThrow(/blitz.upgradeOf.*same tree/);
      expect(() => parseContent(withSkills({ engage: { requires: { blitz: 1 } }, blitz: { requires: { engage: 1 } } }), equipmentJson)).toThrow(/loops back to itself/);
      expect(() => parseContent(withSkills({ fighting_spirit: { choice: 'x' } }), equipmentJson)).toThrow(/doesn't go with passives/);
    });

    it('a choice needs two or more skills, none needing another; several upgrades of a skill must be a choice', () => {
      expect(() => parseContent(withSkills({ engage: { choice: 'opener' }, tough_it_out: { choice: 'opener' } }), equipmentJson)).not.toThrow();
      expect(() => parseContent(withSkills({ engage: { choice: 'opener' } }), equipmentJson)).toThrow(/"opener" needs at least two skills/);
      expect(() => parseContent(withSkills({ engage: { choice: 'opener' }, blitz: { choice: 'opener', requires: { engage: 1 } } }), equipmentJson)).toThrow(/same choice/);
      expect(() => parseContent(withSkills({ pocket_sand: { upgradeOf: 'kick' }, sucker_punch: { upgradeOf: 'kick' } }), equipmentJson)).toThrow(/several upgrades/);
      expect(() => parseContent(withSkills({ pocket_sand: { upgradeOf: 'kick', choice: 'ds' }, sucker_punch: { upgradeOf: 'kick', choice: 'ds' } }), equipmentJson)).not.toThrow();
    });
  });

  it('every weapon grants defined skills; formulas are generated from the data', () => {
    for (const w of Object.values(WEAPONS)) for (const s of w.skills) expect(SKILLS[s]).toBeDefined();
    expect(skillEffect(SKILLS.execute)).toBe("Basic attack, x1 to x2 damage by the target's missing Health (x2 at 25% Health or less)");
    expect(skillEffect(SKILLS.double_strike)).toBe('Basic attack x2 (100%, then 40% damage)');
    expect(skillEffect(SKILLS.life_risking_strike)).toBe('250% P.Atk, +40% P.Pen, You: Exposed (1 turn), 100% P.Atk recoil if the target survives');
  });

  it('skill info shows Effect, Tags, AP, Mana and Cooldown, leaving out a 0 mana cost or no cooldown', () => {
    for (const [id, s] of Object.entries(SKILLS)) {
      const labels = skillStats(s).map((r) => r.label);
      const c = s.modes ? SKILLS[s.modes[0]] : s;
      // Passives are never used: no AP, mana or cooldown.
      const want = ['Effect', ...(s.tags.length ? ['Tags'] : []), ...(c.target === 'passive' ? [] : ['AP', ...(c.mana ? ['Mana'] : []), ...(c.cooldown > 0 ? ['Cooldown'] : []), ...(c.uses ? ['Uses'] : [])])];
      expect(labels, id).toEqual(want);
    }
    expect(skillStatText(SKILLS.fireball)).toBe(
      'Effect: 120% M.Atk, a stack of Burn\nTags: Projectile, Debuff, Magical\nAP: 2 AP\nMana: 40\nCooldown: 2 Turns');
    expect(skillStatText(SKILLS.ignite)).toBe(
      'Effect: 20% M.Atk, 2 stacks of Burn (each resisted separately)\nTags: Debuff, Magical\nAP: 1 AP\nMana: 30\nCooldown: 1 Turn');
    expect(skillStats(SKILLS.arcane_weapon)[0].value).toBe('Toggle: Weapon attacks +40% M.Atk per hit (10 mana each)');
    expect(skillStatText(SKILLS.basic_attack)).toBe('Effect: 100% P.Atk, Engages an adjacent target\nTags: Melee, Physical\nAP: 2 AP\nCooldown: 1 Turn');
    expect(SKILLS.bow_attack.name).toBe('Basic Attack');
    expect(skillStats(SKILLS.engage)[0].value).toBe("Steals the target's engagement with someone else");
    expect(skillStats(SKILLS.bow_attack)[0].value).toBe("Attacks based on the bow's mode.");
    expect(skillStats(SKILLS.protection)[0].value).toBe('Armor +25% M.Atk (3 turns)');
    expect(skillStats(SKILLS.barrier)[0].value).toBe('Shield 80% M.Atk (1 turn)');
    expect(skillStatText(SKILLS.shield_slam)).toBe('Effect: 60% P.Atk + 120% Armor\nTags: Weapon, Melee, Engage, Physical, Smashing\nAP: 2 AP\nMana: 30\nCooldown: 2 Turns');
    expect(skillStatText(SKILLS.quick_attack)).toBe('Effect: Basic attack (50% damage)\nTags: Weapon\nAP: 1 AP\nMana: 20\nCooldown: 3 Turns');
  });
});

describe('save files', () => {
  const campaign = () => newCampaign(hero('bow', ['ignite', 'kick'], 'Main'), 'Testers', makeRng(5));

  it('round-trips through human-readable JSON', () => {
    const state = campaign();
    advanceDays(state, 10, makeRng(2));
    const parsed = parseSave(serializeSave(state));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.state).toEqual(state);
  });

  it('points at the exact field when a hand edit is wrong', () => {
    const file = JSON.parse(serializeSave(campaign()));
    file.party[0].appearance.look.hair = 'mohawk';
    const r = parseSave(JSON.stringify(file));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/party\[0\]\.appearance\.look\.hair must be one of: /);
    const file2 = JSON.parse(serializeSave(campaign()));
    file2.mainId = 'nobody';
    const r2 = parseSave(JSON.stringify(file2));
    expect(!r2.ok && r2.error).toMatch(/mainId "nobody" is not in the party/);
  });

  it('loads only saves from the same major version (the first two numbers: 0.3, 1.1), with a clear message', () => {
    expect(versionLine('0.3.0.7')).toBe('0.3');
    expect(versionLine('1.2.0.0')).toBe('1.2');
    expect(versionLine('1.1.4.9')).not.toBe(versionLine('1.2.0.0'));
    // Saves from before 0.3 had a whole-number version.
    for (const version of [3, 4]) {
      const r = parseSave(JSON.stringify({ format: 'lazyrpg-save', version, savedAt: '', party: [] }));
      expect(!r.ok && r.error).toMatch(/from before version 0\.\d+ of the game/);
    }
    const [major, minor] = GAME_VERSION.split('.').map(Number);
    const other = `${major}.${minor + 1}.0.0`;
    const r = parseSave(JSON.stringify({ format: 'lazyrpg-save', version: other, savedAt: '', party: [] }));
    expect(!r.ok && r.error).toMatch(/same major version/);
  });
});

describe('ranges, lines and tags', () => {
  it('uses Euclidean range: 1.5 reaches diagonals, 1 does not', () => {
    const { battle, units: [a] } = setup(openMap(), [
      { c: hero('sword'), team: 'player', at: { x: 3, y: 3 } },
      { c: hero(), team: 'enemy', at: { x: 9, y: 6 } },
    ]);
    expect(battle.canTarget(a, SKILLS.basic_attack, { x: 4, y: 4 })).toBe(true);
    expect(battle.canTarget(a, SKILLS.kick, { x: 4, y: 4 })).toBe(true);
    expect(withinRange(Math.SQRT2, 1)).toBe(false);
  });

  it('attacks aimed straight at an ally hit them; a reach attack passes allies it is not aimed at', () => {
    const { battle, units: [a, ally, foe] } = setup(openMap(), [
      { c: hero('spear'), team: 'player', at: { x: 3, y: 3 } },
      { c: hero(), team: 'player', at: { x: 4, y: 3 } },
      { c: hero(), team: 'enemy', at: { x: 5, y: 3 } },
    ]);
    expect(battle.targetsOf(a, SKILLS.basic_attack, { x: 5, y: 3 })).toEqual([foe]);
    expect(battle.targetsOf(a, SKILLS.basic_attack, { x: 4, y: 3 })).toEqual([ally]);
    battle.perform(a, 'basic_attack', { x: 4, y: 3 });
    expect(ally.hp).toBeLessThan(ally.stats.health);
    expect(ally.engagedWith).toBeNull();
  });

  it('ranges of 2+ use rounded distance; 1 and 1.5 stay exact', () => {
    const count = (r: number) => {
      let n = 0;
      for (let x = -8; x <= 8; x++) for (let y = -8; y <= 8; y++) if ((x || y) && withinRange(Math.hypot(x, y), r)) n++;
      return n;
    };
    expect([count(1), count(1.5), count(2), count(5)]).toEqual([4, 8, 20, 96]);
  });

  it('direct shot needs line of sight; the line-of-fire rule (units block) is still available', () => {
    const map = openMap();
    const { battle, units: [archer] } = setup(map, [
      { c: hero('bow'), team: 'player', at: { x: 1, y: 3 } },
      { c: hero(), team: 'player', at: { x: 3, y: 3 } },
      { c: hero(), team: 'enemy', at: { x: 5, y: 3 } },
    ]);
    expect(SKILLS.direct_shot.los).toBe('sight');
    expect(battle.canTarget(archer, SKILLS.direct_shot, { x: 5, y: 3 })).toBe(true); // units don't block sight
    const lineOfFire = { ...SKILLS.direct_shot, los: 'fire' as const };
    expect(battle.canTarget(archer, lineOfFire, { x: 5, y: 3 })).toBe(false);
    expect(battle.blockedTiles(archer, lineOfFire)).toContainEqual({ x: 5, y: 3 });
    map.tiles[3][3] = 'grass';
    map.tiles[2][3] = 'rock';
    expect(battle.canTarget(archer, SKILLS.direct_shot, { x: 5, y: 1 })).toBe(false); // rock blocks sight
  });

  it('projectile spells need line of sight; Freeze, heal and cleanse do not', () => {
    const map = openMap();
    map.tiles[3][3] = 'rock';
    const { battle, units: [m] } = setup(map, [
      { c: hero('staff', ['fireball', 'freeze']), team: 'player', at: { x: 1, y: 3 } },
      { c: hero(), team: 'enemy', at: { x: 5, y: 3 } },
    ]);
    for (const id of ['magic_bolt', 'arcane_bolt', 'arcane_pulse', 'fireball']) expect(battle.canTarget(m, SKILLS[id], { x: 5, y: 3 })).toBe(false);
    for (const id of ['freeze', 'heal', 'cleanse']) expect(battle.canTarget(m, SKILLS[id], { x: 5, y: 3 })).toBe(true);
    expect(hasLineOfSight(map, { x: 1, y: 3 }, { x: 5, y: 3 })).toBe(false);
  });

  it('Movement tag: Charge range = Movement (Chilled shrinks it); Arcane Shift is a fixed range 3', () => {
    const { battle, units: [m, e] } = setup(openMap(), [
      { c: hero('staff', ['arcane_shift', 'charge']), team: 'player', at: { x: 1, y: 1 } },
      { c: hero('staff', ['freeze']), team: 'enemy', at: { x: 6, y: 1 } },
    ]);
    expect(battle.skillRange(m, SKILLS.charge)).toBe(3); // rank 1: 75% of Movement 16 = 12, / 4 per tile
    expect(battle.skillRange(m, SKILLS.arcane_shift)).toBe(3);
    expect(battle.canTarget(m, SKILLS.arcane_shift, { x: 3, y: 3 })).toBe(true); // 2.83 rounds to 3
    expect(battle.canTarget(m, SKILLS.arcane_shift, { x: 4, y: 3 })).toBe(false); // 3.61 rounds to 4
    battle.wait(m);
    battle.endPhase();
    battle.perform(e, 'freeze', { x: 1, y: 1 });
    battle.endPhase();
    expect(uninjured(battle, m)).toBe(12);
    expect(battle.skillRange(m, SKILLS.charge)).toBe(2); // 75% of Movement 12 = 9, / 4 per tile, rounded down
    expect(battle.skillRange(m, SKILLS.arcane_shift)).toBe(3);
  });

  it('Weapon tag: Execute uses the weapon range and needs a usable weapon', () => {
    const { battle, units: [archer, fighter] } = setup(openMap(), [
      { c: hero('bow', ['execute']), team: 'player', at: { x: 1, y: 1 } },
      { c: hero('sword', ['execute']), team: 'player', at: { x: 1, y: 4 } },
      { c: hero(), team: 'enemy', at: { x: 5, y: 1 } },
    ]);
    expect(battle.canTarget(archer, SKILLS.execute, { x: 5, y: 1 })).toBe(true); // bow range 5
    expect(battle.skillRange(fighter, SKILLS.execute)).toBe(1.5);
    archer.weaponDisabled = true;
    expect(battle.isUsable(archer, 'execute')).toBe(false);
  });

  it('single-target skills need a unit: empty tiles and Stealthed enemies are in range but not aimable', () => {
    const { battle, units: [m, e] } = setup(openMap(), [
      { c: hero('staff', ['magic_bolt', 'charge']), team: 'player', at: { x: 0, y: 0 } },
      { c: hero(), team: 'enemy', at: { x: 3, y: 1 } },
    ]);
    // Still part of the range box...
    expect(battle.canTarget(m, SKILLS.magic_bolt, { x: 3, y: 0 })).toBe(true);
    // ...but can't be aimed at.
    expect(battle.canAim(m, SKILLS.magic_bolt, { x: 3, y: 0 })).toBe(false);
    expect(battle.targetError(m, SKILLS.magic_bolt, { x: 3, y: 0 })).toBe('Magic Bolt needs a unit to target.');
    expect(() => battle.perform(m, 'magic_bolt', { x: 3, y: 0 })).toThrow('needs a unit');
    expect(battle.canAim(m, SKILLS.charge, { x: 2, y: 0 })).toBe(false); // no charging at empty ground
    expect(battle.canAim(m, SKILLS.magic_bolt, { x: 3, y: 1 })).toBe(true);
    e.statuses.push({ id: 'stealth', name: 'Stealthed', debuff: false, stacks: 1, amount: 0, turns: 1, tick: 'start' });
    expect(battle.canAim(m, SKILLS.magic_bolt, { x: 3, y: 1 })).toBe(false);
    expect(m.acted).toBe(false);
  });

  it('cleric skills only work on your own side', () => {
    const { battle, units: [c, ally, e] } = setup(openMap(), [
      { c: hero('staff', ['heal', 'cleanse', 'protection', 'barrier']), team: 'player', at: { x: 1, y: 1 } },
      { c: hero('sword', [], 'Ally'), team: 'player', at: { x: 2, y: 1 } },
      { c: hero(), team: 'enemy', at: { x: 3, y: 1 } },
    ]);
    for (const id of ['heal', 'cleanse', 'protection', 'barrier']) {
      expect(battle.canAim(c, SKILLS[id], { x: 3, y: 1 }), id).toBe(false);
      expect(battle.canAim(c, SKILLS[id], { x: 2, y: 1 }), id).toBe(true);
      expect(battle.canAim(c, SKILLS[id], { x: 1, y: 1 }), id).toBe(true); // yourself
    }
    expect(battle.targetError(c, SKILLS.heal, { x: 3, y: 1 })).toBe('Heal only works on your own side.');
    expect(() => battle.perform(c, 'heal', { x: 3, y: 1 })).toThrow('own side');
    expect([ally.hp, e.hp]).toEqual([ally.stats.health, e.stats.health]);
  });
});

describe('skills', () => {
  it('sword slash: 100% P.Atk reduced by Defense', () => {
    const { battle, units: [a, e] } = setup(openMap(), [
      { c: hero('sword'), team: 'player', at: { x: 1, y: 1 } },
      { c: tank(), team: 'enemy', at: { x: 2, y: 2 } },
    ]);
    battle.perform(a, 'basic_attack', { x: 2, y: 2 });
    expect(e.hp).toBe(750 - 61); // 100 x 100/163
  });

  it('double strike hits with the weapon basic attack twice (second at 40%), at the weapon range', () => {
    const { battle, units: [a, e] } = setup(openMap(), [
      { c: hero('sword', ['double_strike']), team: 'player', at: { x: 1, y: 1 } },
      { c: hero('bow'), team: 'enemy', at: { x: 2, y: 1 } },
    ]);
    const events = battle.perform(a, 'double_strike', { x: 2, y: 1 });
    // Sword Slash on a level-1 bow user (no Armor): 100, then 40% of that
    expect(events.filter((ev) => ev.type === 'damage').map((ev) => ev.type === 'damage' && ev.amount)).toEqual([100, 40]);
    expect(e.hp).toBe(500 - 140);
    // With a bow it reaches as far as the bow.
    const archer = setup(openMap(), [{ c: hero('bow', ['double_strike']), team: 'player', at: { x: 1, y: 1 } }]);
    expect(archer.battle.skillRange(archer.units[0], SKILLS.double_strike)).toBe(5);
  });

  it('double strike engages an adjacent target like the basic attack does (spear too), not one 2 tiles away', () => {
    const near = setup(openMap(), [
      { c: hero('spear', ['double_strike']), team: 'player', at: { x: 1, y: 1 } },
      { c: hero('bow'), team: 'enemy', at: { x: 2, y: 1 } },
    ]);
    near.battle.perform(near.units[0], 'double_strike', { x: 2, y: 1 });
    expect(near.units[0].engagedWith).toBe(near.units[1].uid);
    const far = setup(openMap(), [
      { c: hero('spear', ['double_strike']), team: 'player', at: { x: 1, y: 1 } },
      { c: hero('bow'), team: 'enemy', at: { x: 3, y: 1 } },
    ]);
    far.battle.perform(far.units[0], 'double_strike', { x: 3, y: 1 });
    expect(far.units[0].engagedWith).toBeNull();
  });

  it("a bear's Rend engages", () => {
    expect(SKILLS.rend.tags).toContain('engage');
  });

  it('cooldown 1 means the skill cannot be used on the next turn', () => {
    const { battle, units: [a] } = setup(openMap(), [
      { c: shielded(), team: 'player', at: { x: 1, y: 1 } },
      { c: hero('bow'), team: 'enemy', at: { x: 8, y: 5 } },
    ]);
    a.x = 7;
    a.y = 5;
    battle.perform(a, 'shield_slam', { x: 8, y: 5 }); // cooldown 2
    battle.endPhase();
    battle.endPhase();
    expect(battle.isReady(a, 'shield_slam')).toBe(false);
    battle.endPhase();
    battle.endPhase();
    expect(battle.isReady(a, 'shield_slam')).toBe(true);
  });

  it('shields absorb damage first', () => {
    const { battle, units: [a, e] } = setup(openMap(), [
      { c: hero('staff', ['barrier']), team: 'player', at: { x: 1, y: 1 } },
      { c: hero('bow'), team: 'enemy', at: { x: 5, y: 1 } },
    ]);
    battle.perform(a, 'barrier', { x: 1, y: 1 }); // 80% of the staff's 120 M.Atk = 96
    battle.endPhase();
    e.stats.pAtk = 125;
    battle.perform(e, 'bow_attack', { x: 1, y: 1 }); // Direct mode: 80% of 125 = 100 (Def 0)
    expect(battle.shieldOf(a)).toBe(0); // the 96-point shield takes 96...
    expect(a.hp).toBe(500 - 4); // ...and the rest gets through
  });

  it("a spear's Basic Attack reaches 2 tiles (rounded), past anyone in the way, and doesn't push", () => {
    const { battle, units: [s, near, far] } = setup(openMap(), [
      { c: hero('spear'), team: 'player', at: { x: 3, y: 3 } },
      { c: hero('bow'), team: 'enemy', at: { x: 4, y: 3 } },
      { c: hero('bow'), team: 'enemy', at: { x: 5, y: 3 } },
    ]);
    expect(battle.skillRange(s, SKILLS.basic_attack)).toBe(2);
    expect(battle.rangeTiles(s, SKILLS.basic_attack)).toHaveLength(20);
    expect(battle.canTarget(s, SKILLS.basic_attack, { x: 5, y: 2 })).toBe(true); // 2-over-1
    expect(battle.canTarget(s, SKILLS.basic_attack, { x: 5, y: 1 })).toBe(false); // diagonal 2.83
    battle.perform(s, 'basic_attack', { x: 5, y: 3 }); // over the near one
    expect(far.hp).toBe(500 - 100); // 100% P.Atk, Def 0
    expect(far).toMatchObject({ x: 5, y: 3 });
    expect(near.hp).toBe(500);
  });

  it('Basic Attack engages an adjacent target, but not one 2 tiles away', () => {
    const far = setup(openMap(), [
      { c: hero('spear'), team: 'player', at: { x: 1, y: 3 } },
      { c: hero('bow'), team: 'enemy', at: { x: 3, y: 3 } },
    ]);
    far.battle.perform(far.units[0], 'basic_attack', { x: 3, y: 3 });
    expect(far.units[0].engagedWith).toBeNull();
    for (const at of [{ x: 2, y: 3 }, { x: 2, y: 2 }]) {
      const { battle, units: [s, e] } = setup(openMap(), [
        { c: hero('spear'), team: 'player', at: { x: 1, y: 3 } },
        { c: hero('bow'), team: 'enemy', at },
      ]);
      const events = battle.perform(s, 'basic_attack', at);
      expect(s.engagedWith).toBe(e.uid);
      expect(e.engagedWith).toBe(s.uid);
      expect(events.some((ev) => ev.type === 'engage')).toBe(true);
    }
    expect(skillEffect(SKILLS.basic_attack)).toBe('100% P.Atk, Engages an adjacent target');
  });

  it('every weapon (and Unarmed) attacks with the one Basic Attack at its own range', () => {
    for (const w of Object.values(WEAPONS)) {
      const id = w.skills[0];
      expect(SKILLS[id].name, w.id).toBe('Basic Attack');
      const { battle, units: [u] } = setup(openMap(), [{ c: hero(w.id === 'unarmed' ? 'sword' : w.id), team: 'player', at: { x: 3, y: 3 } }]);
      if (w.id === 'unarmed') u.character.weapon = null;
      expect(battle.skillRange(u, SKILLS[allSkills(u.character)[0]]), w.id).toBe(w.range);
    }
  });

  it('a melee swing (Whirlwind) with a bow shows the melee reach in the skill diagram', () => {
    const bow = WEAPONS.bow;
    const raw = SKILLS[bow.skills[0]];
    const ctx = { movement: 16, basic: resolveWeaponSkill(raw, bow), basicMode: (tag: string) => { const m = modeWithTag(raw, tag); return m && resolveWeaponSkill(m, bow); } };
    const shape = skillShape(SKILLS.whirlwind, ctx);
    expect(shape.kind).toBe('area');
    expect(shape.tiles).toHaveLength(8); // the 8 tiles around you, not the bow's long range
  });

  it('arcane pulse knocks back 2 tiles', () => {
    const { battle, units: [m, e] } = setup(openMap(), [
      { c: hero('staff', ['arcane_pulse']), team: 'player', at: { x: 2, y: 3 } },
      { c: hero('bow'), team: 'enemy', at: { x: 3, y: 3 } },
    ]);
    expect(battle.canTarget(m, SKILLS.arcane_pulse, { x: 4, y: 3 })).toBe(false); // range 1.5
    battle.perform(m, 'arcane_pulse', { x: 3, y: 3 });
    expect(e).toMatchObject({ x: 5, y: 3 });
    expect(e.hp).toBe(500 - 120); // 100% of the staff's 120 M.Atk, Def 0
  });

  it('circle swing hits every unit within 1.5 tiles (allies too) and pushes them', () => {
    const { battle, units: [s, ally, foe, far] } = setup(openMap(), [
      { c: hero('spear', ['circle_swing']), team: 'player', at: { x: 4, y: 3 } },
      { c: hero('bow'), team: 'player', at: { x: 5, y: 4 } },
      { c: hero('bow'), team: 'enemy', at: { x: 3, y: 3 } },
      { c: hero('bow'), team: 'enemy', at: { x: 7, y: 3 } },
    ]);
    battle.perform(s, 'circle_swing', { x: 4, y: 3 });
    expect(ally.hp).toBeLessThan(500); // allies included
    expect(ally).toMatchObject({ x: 6, y: 5 });
    expect(foe.hp).toBe(500 - 125); // 125% of the Basic Attack's 100% P.Atk, no Armor
    expect(foe).toMatchObject({ x: 2, y: 3 });
    expect(far.hp).toBe(500); // 3 tiles away: Circle Swing reaches 1.5, whatever the weapon
  });

  it('Overwatch (basic ability): 60° arc to weapon range (and all around: tactics.test.ts), fires the basic attack without stopping; 2 AP, and it ends if the watcher moves', () => {
    const { battle: b2, units: [archer, runner] } = setup(openMap(), [
      { c: hero('bow'), team: 'player', at: { x: 1, y: 3 } },
      { c: hero('sword'), team: 'enemy', at: { x: 8, y: 3 } },
    ]);
    expect(WEAPONS.bow.skills).not.toContain('overwatch');
    expect(b2.skillIds(archer)).toContain('overwatch');
    b2.perform(archer, 'overwatch', { x: 5, y: 3 });
    expect(archer).toMatchObject({ acted: false, ap: 1 });
    expect(archer.overwatch!.tiles.has('6,3')).toBe(true); // Direct Shot range 5
    expect(archer.overwatch!.tiles.has('7,3')).toBe(false);
    b2.endPhase();
    const r2 = b2.move(runner, { x: 5, y: 3 });
    expect(r2.interrupted).toBe(false);
    expect(r2.triggers).toHaveLength(1);
    expect(runner).toMatchObject({ x: 5, y: 3, hp: 500 - 80 }); // Direct Shot: 80% of 100 P.Atk, Def 0

    // A spear's watch reaches as far as its Basic Attack (2).
    const { battle, units: [spear] } = setup(openMap(), [
      { c: hero('spear'), team: 'player', at: { x: 5, y: 3 } },
      { c: hero('sword'), team: 'enemy', at: { x: 9, y: 3 } },
    ]);
    battle.perform(spear, 'overwatch', { x: 7, y: 3 });
    expect([...spear.overwatch!.tiles].filter((k) => k.startsWith('7')).sort()).toEqual(['7,2', '7,3', '7,4']); // range 2 rounds: 2-over-1-up is inside the arc
    // Walking off ends the watch.
    Object.assign(spear, { ap: 2 });
    battle.dash(spear, { x: 5, y: 1 });
    expect(spear).toMatchObject({ ap: 0, overwatch: null });
  });

  it('an attack leaves the turn open: free actions and 1 AP skills still work, and a unit with nothing left to do is done', () => {
    const { battle, units: [k] } = setup(openMap(), [
      { c: hero('sword', ['pocket_sand']), team: 'player', at: { x: 1, y: 1 } },
      { c: hero('bow'), team: 'enemy', at: { x: 2, y: 1 } },
    ]);
    battle.perform(k, 'basic_attack', { x: 2, y: 1 });
    expect(k).toMatchObject({ ap: 1, moved: true, acted: false });
    expect(battle.usableFreeActions(k)).toEqual(['pocket_sand']);
    expect(battle.commandableUnits()).toEqual([k]);
    battle.perform(k, 'pocket_sand', { x: 2, y: 1 });
    // An AP left over, but no 1 AP skill to spend it on.
    expect(k.ap).toBe(1);
    expect(battle.canDoMore(k)).toBe(false);
    expect(battle.commandableUnits()).toEqual([]);
    // With two it could still Dash, once it's free of the engagement.
    k.ap = 2;
    expect(battle.canDash(k)).toBe(false);
    battle.disengage(k);
    expect(battle.canDash(k)).toBe(true);
    expect(battle.canDoMore(k)).toBe(true);
  });

  it('cleric skills work on allies and yourself, never on enemies', () => {
    const { battle, units: [h, , a] } = setup(openMap(), [
      { c: hero('staff', ['heal', 'cleanse']), team: 'player', at: { x: 1, y: 1 } },
      { c: hero('bow'), team: 'enemy', at: { x: 4, y: 1 } },
      { c: hero('sword', [], 'Ally'), team: 'player', at: { x: 1, y: 3 } },
    ]);
    for (const id of ['heal', 'cleanse', 'protection', 'barrier']) {
      expect(SKILLS[id].affects).toBe('ally');
      expect(battle.targetsOf(h, SKILLS[id], { x: 4, y: 1 })).toEqual([]);
      expect(battle.targetsOf(h, SKILLS[id], { x: 1, y: 3 })).toEqual([a]);
      expect(battle.targetsOf(h, SKILLS[id], { x: 1, y: 1 })).toEqual([h]);
    }
    a.hp = 300;
    battle.perform(h, 'heal', { x: 1, y: 3 });
    expect(a.hp).toBe(300 + 96); // 80% of 120 M.Atk
    battle.endPhase();
    battle.endPhase();
    h.statuses.push({ id: 'burn', name: 'Burn', debuff: true, stacks: 1, amount: 0, turns: Infinity, tick: 'end' });
    battle.perform(h, 'cleanse', { x: 1, y: 1 });
    expect(h.statuses).toEqual([]);
  });

  it("Protection adds Defense from the caster's M.Atk; Barrier shields for 80% M.Atk with a 2-turn cooldown; Protection lasts 3 turns", () => {
    const { battle, units: [c, ally] } = setup(openMap(), [
      { c: hero('staff', ['protection', 'barrier']), team: 'player', at: { x: 1, y: 1 } },
      { c: hero('sword', [], 'Ally'), team: 'player', at: { x: 3, y: 1 } },
    ]);
    const def = battle.stat(ally, 'defense');
    battle.perform(c, 'protection', { x: 3, y: 1 });
    expect(battle.stat(ally, 'defense')).toBe(def + 30); // 25% of 120 M.Atk
    expect(battle.isReady(c, 'protection')).toBe(false); // cooldown 1: not again this turn
    battle.endPhase();
    battle.endPhase();
    expect(battle.isReady(c, 'protection')).toBe(true);
    battle.perform(c, 'barrier', { x: 3, y: 1 });
    expect(battle.shieldOf(ally)).toBe(96); // 80% of 120 M.Atk
    expect(battle.isReady(c, 'barrier')).toBe(false);
    battle.endPhase();
    battle.endPhase();
    expect(battle.isReady(c, 'barrier')).toBe(false); // cooldown 2: skips the next turn
    // Protected lasts 3 of the ally's turns: still on after 2...
    expect(battle.stat(ally, 'defense')).toBe(def + 30);
    battle.endPhase();
    battle.endPhase();
    expect(battle.isReady(c, 'barrier')).toBe(true);
    expect(battle.stat(ally, 'defense')).toBe(def); // ...gone after the 3rd
    expect(SKILLS.heal.cooldown).toBe(1);
  });

  it('Burn: 5% of max health (whatever the stacks) at the end of the burning unit\'s turn, reduced by Defense and shields, then a stack drops off', () => {
    const { battle, units: [m, e, cleric] } = setup(openMap(), [
      { c: hero('staff', ['ignite']), team: 'player', at: { x: 1, y: 1 } },
      { c: tank(), team: 'enemy', at: { x: 4, y: 1 } },
      { c: hero('staff', ['cleanse']), team: 'enemy', at: { x: 6, y: 1 } },
    ]);
    battle.perform(m, 'ignite', { x: 4, y: 1 });
    e.statuses.find((st) => st.id === 'burn')!.stacks = 2;
    const hp = e.hp;
    battle.endPhase(); // the enemy's turn starts: no damage yet, it gets to act first
    expect(e.hp).toBe(hp);
    const events = battle.endPhase(); // ...and burns as it ends
    // 2 stacks burn as hard as 1: 5% of 750 = 37.5, x 100/163 for Def 63 = 23.
    expect(events[0]).toMatchObject({ type: 'damage', cause: 'status', amount: 23, target: e.uid });
    expect(e.hp).toBe(hp - 23);
    expect(e.statuses.find((st) => st.id === 'burn')?.stacks).toBe(1);
    // A shield soaks the next tick (1 stack: 37.5 x 100/163 = 23), then Burn is gone.
    e.statuses.push({ id: 'shield', name: 'Shield', debuff: false, stacks: 0, amount: 100, turns: 2, tick: 'start' });
    battle.endPhase();
    const tick = battle.endPhase();
    expect(tick[0]).toMatchObject({ type: 'damage', cause: 'status', amount: 0, absorbed: 23 });
    expect(e.statuses.some((st) => st.id === 'burn')).toBe(false);
    // On its own turn, the burning team can Cleanse it before it ever ticks.
    battle.perform(m, 'ignite', { x: 4, y: 1 });
    battle.endPhase();
    battle.perform(cleric, 'cleanse', { x: 4, y: 1 });
    expect(e.statuses.some((st) => st.id === 'burn')).toBe(false);
    expect(battle.endPhase().some((ev) => ev.type === 'damage' && ev.cause === 'status')).toBe(false);
  });

  it('freeze puts 2 stacks of Chilled on the target, which drop off one a turn at the end of its turns', () => {
    const { battle, units: [m, e] } = setup(openMap(), [
      { c: hero('staff', ['freeze']), team: 'player', at: { x: 1, y: 1 } },
      { c: hero('bow'), team: 'enemy', at: { x: 5, y: 1 } },
    ]);
    battle.perform(m, 'freeze', { x: 5, y: 1 });
    const moveOnEnemyTurns: number[] = [];
    for (let i = 0; i < 3; i++) {
      battle.endPhase(); // enemy turn
      moveOnEnemyTurns.push(uninjured(battle, e));
      battle.endPhase(); // player turn
    }
    expect(moveOnEnemyTurns).toEqual([12, 12, 16]);
  });

  it('charge dashes next to an enemy within Movement and strikes for 80% P.Atk, 2 AP, 20 mana (cooldown 3)', () => {
    const { battle, units: [v, e] } = setup(openMap(), [
      { c: hero('sword', ['charge']), team: 'player', at: { x: 1, y: 3 } },
      { c: hero('bow'), team: 'enemy', at: { x: 4, y: 3 } },
    ]);
    battle.perform(v, 'charge', { x: 4, y: 3 });
    expect(Math.hypot(v.x - 4, v.y - 3)).toBeLessThanOrEqual(1.5);
    expect(e.hp).toBe(500 - 80); // 80% P.Atk on Def 0
    expect(v.mp).toBe(v.stats.mana - 20);
    expect(v.ap).toBe(1);
    expect(SKILLS.charge.cooldown).toBe(3);
  });

  it('charges run their path like a walk: enemy overwatch fires on the way; teleports slip past', () => {
    // A watching archer at (1,3) covers (4,3); the charger starts outside the arc and lands there.
    const watched = (charger: Character, skillId: string, startX = 7) => {
      const { battle, units: [archer, target, u] } = setup(openMap(12, 7), [
        { c: hero('bow'), team: 'player', at: { x: 1, y: 3 } },
        { c: hero('sword'), team: 'player', at: { x: 3, y: 3 } },
        { c: charger, team: 'enemy', at: { x: startX, y: 3 } },
      ]);
      battle.perform(archer, 'overwatch', { x: 5, y: 3 });
      expect(archer.overwatch!.tiles.has('4,3')).toBe(true);
      battle.endPhase();
      const hp = u.hp;
      const targetHp = target.hp;
      const events = battle.perform(u, skillId, { x: 3, y: 3 });
      return { battle, archer, target, u, events, shot: hp - u.hp, struck: targetHp - target.hp };
    };

    // Monster Pounce (a Leap) from outside the arc (7,3): shot as it flies through, still lands next to its prey and strikes.
    const pounce = watched(makeEnemy('grey_wolf', 1, makeRng(3)), 'pounce');
    expect(pounce.shot).toBeGreaterThan(0);
    expect(pounce.archer.overwatch).toBeNull(); // the watch is spent
    expect(pounce.u).toMatchObject({ x: 4, y: 3 });
    expect(pounce.struck).toBeGreaterThan(0);
    // One leap, with the overwatch shot it flew through right after.
    const kinds = pounce.events.map((e) => (e.type === 'damage' ? `damage:${e.cause}` : e.type));
    expect(kinds.slice(0, 2)).toEqual(['move', 'damage:overwatch']);
    expect(pounce.events[0]).toMatchObject({ type: 'move', kind: 'leap', from: { x: 7, y: 3 }, to: { x: 4, y: 3 } });

    // The player's Charge works the same way.
    const charge = watched(hero('sword', ['charge']), 'charge', 6); // range 3
    expect(charge.shot).toBe(80); // Direct Shot: 80% of 100 P.Atk on Def 0
    expect(charge.struck).toBeGreaterThan(0);

    // Teleport strikes don't cross the ground in between: no overwatch.
    const flicker = watched(hero('sword', ['flicker_strike']), 'flicker_strike', 5); // range 2
    expect(flicker.u).toMatchObject({ x: 4, y: 3 }); // appeared inside the arc
    expect(flicker.shot).toBe(0);
    expect(flicker.archer.overwatch).not.toBeNull();

    // An interrupting watch stops the charge short: no strike if it no longer reaches.
    const { battle, units: [archer, target, u] } = setup(openMap(12, 7), [
      { c: hero('bow'), team: 'player', at: { x: 1, y: 3 } },
      { c: hero('sword'), team: 'player', at: { x: 3, y: 3 } },
      { c: hero('sword', ['charge']), team: 'enemy', at: { x: 6, y: 3 } },
    ]);
    battle.perform(archer, 'overwatch', { x: 5, y: 3 });
    archer.overwatch!.interrupt = true; // no watch interrupts yet; the rules support it
    battle.endPhase();
    battle.perform(u, 'charge', { x: 3, y: 3 });
    expect(u).toMatchObject({ x: 5, y: 3 }); // stopped at its first step, short of (4,3)
    expect(target.hp).toBe(500);
    expect(u.cooldowns.charge).toBeGreaterThan(0); // the charge is still spent
  });

  it('kick costs 1 AP: the unit can still act afterwards, but not move', () => {
    const { battle, units: [k] } = setup(openMap(), [
      { c: hero('sword', ['kick']), team: 'player', at: { x: 1, y: 1 } },
      { c: hero('bow'), team: 'enemy', at: { x: 2, y: 1 } },
    ]);
    battle.perform(k, 'kick', { x: 2, y: 1 });
    expect(k).toMatchObject({ ap: 2, moved: true, acted: false });
    battle.perform(k, 'basic_attack', { x: 2, y: 1 });
    expect(k.ap).toBe(0);
  });

  it('execute: the basic attack x1 at full Health, growing smoothly to x2 at 25% Health (from Health before the hit)', () => {
    const duelAt = (weapon: string, hp: number) => {
      const { battle, units: [a, e] } = setup(openMap(), [
        { c: hero(weapon, ['execute']), team: 'player', at: { x: 1, y: 1 } },
        { c: hero('bow'), team: 'enemy', at: { x: 2, y: 1 } },
      ]);
      e.hp = hp;
      return { battle, a, e };
    };
    // Sword Slash is 100 P.Atk on a Def 0, 500-Health target.
    for (const [hp, dmg] of [[500, 100], [350, 140], [200, 180], [125, 200], [100, 200]]) {
      const { battle, a, e } = duelAt('sword', hp);
      expect(battle.missingHpMultiplier(SKILLS.execute, e)).toBeCloseTo(dmg / 100);
      expect(battle.previewHits(a, SKILLS.execute, e), `${hp} HP`).toEqual([dmg]);
      battle.perform(a, 'execute', { x: 2, y: 1 });
      expect(e.hp).toBe(Math.max(0, hp - dmg));
    }
    // It follows the weapon: an Indirect bow shot is 60%, so at most 120%.
    const bow = duelAt('bow', 100);
    bow.battle.perform(bow.a, 'switch_mode', { x: 1, y: 1 });
    expect(bow.battle.previewHits(bow.a, SKILLS.execute, bow.e)).toEqual([Math.round(0.6 * bow.battle.stat(bow.a, 'pAtk') * 2)]);
    // Staff: both parts of Empowered Strike are doubled.
    const staff = duelAt('staff', 100);
    const base = staff.battle.previewHits(staff.a, staff.battle.basicAttack(staff.a), staff.e).reduce((x, y) => x + y, 0);
    const exec = staff.battle.previewHits(staff.a, SKILLS.execute, staff.e).reduce((x, y) => x + y, 0);
    expect(Math.abs(exec - 2 * base)).toBeLessThanOrEqual(1); // rounding per damage type
  });

  it("execute doesn't multiply Arcane Weapon's extra hit", () => {
    const c = hero('sword', ['execute', 'arcane_weapon']);
    c.level = 3;
    const a = makeUnit(c, 'player', { x: 1, y: 1 });
    const e = makeUnit(hero('bow'), 'enemy', { x: 2, y: 1 });
    const battle = new Battle(openMap(), [a, e], () => 0.99);
    battle.perform(a, 'arcane_weapon', a);
    const plain = battle.previewHits(a, SKILLS.basic_attack, e);
    e.hp = 100; // 20% Health: x2
    const exec = battle.previewHits(a, SKILLS.execute, e);
    expect(exec).toEqual([plain[0] * 2, plain[1]]);
  });
});

describe('engagement', () => {
  it('an engaged beast attacks its opponent even when another foe is closer', () => {
    const bear = makeEnemy('brown_bear', 9, makeRng(1));
    const { battle, units: [b, opp, near] } = setup(openMap(), [
      { c: bear, team: 'enemy', at: { x: 4, y: 3 } },
      { c: tank('Opp'), team: 'player', at: { x: 5, y: 4 } }, // diagonal: 1.41 away
      { c: tank('Near'), team: 'player', at: { x: 3, y: 3 } }, // orthogonal: 1 away, nearer
    ]);
    b.engagedWith = opp.uid;
    opp.engagedWith = b.uid;
    b.cooldowns = { roar: 3 }; // (it would roar first)
    battle.endPhase(); // enemy turn
    const action = bestAction(battle, b);
    expect(action).not.toBeNull();
    expect(action!.target).toEqual({ x: opp.x, y: opp.y });
    expect(near.hp).toBe(near.stats.health);
  });

  function duel() {
    return setup(openMap(), [
      { c: tank('A'), team: 'player', at: { x: 3, y: 3 } }, // Defense 63
      { c: hero('sword'), team: 'enemy', at: { x: 4, y: 3 } },
      { c: hero('bow'), team: 'enemy', at: { x: 3, y: 5 } },
      { c: hero('sword'), team: 'player', at: { x: 2, y: 5 } },
    ]);
  }

  it('an Engage hit locks both units together', () => {
    const { battle, units: [a, e] } = duel();
    const events = battle.perform(a, 'basic_attack', { x: 4, y: 3 });
    expect(events).toContainEqual({ type: 'engage', source: a.uid, target: e.uid });
    expect(a.engagedWith).toBe(e.uid);
    expect(e.engagedWith).toBe(a.uid);
  });

  it('Engage costs 1 AP, and does nothing once the user is engaged', () => {
    const { battle, units: [a, e] } = duel();
    a.character.skillIds = ['engage'];
    a.character.level = 3;
    expect(SKILLS.engage).toMatchObject({ ap: 1, mana: 15, cooldown: 2, level: 3 });
    battle.perform(a, 'engage', { x: 4, y: 3 });
    expect(a.engagedWith).toBe(e.uid);
    expect(a.ap).toBe(2);
    expect(a.moved).toBe(true);
    expect(battle.targetsOf(a, SKILLS.engage, { x: 4, y: 3 })).toEqual([]);
  });

  it('Engage steals an enemy\'s engagement with someone else (no opportunity attack)', () => {
    const { battle, units: [a, e, , b] } = duel();
    battle.perform(a, 'basic_attack', { x: 4, y: 3 }); // a and e engaged
    b.character.skillIds = ['engage'];
    b.character.level = 3;
    battle.move(b, { x: 4, y: 4 });
    const hp = b.hp;
    const events = battle.perform(b, 'engage', { x: 4, y: 3 });
    expect(events).toContainEqual(expect.objectContaining({ type: 'disengage', source: e.uid, target: a.uid, reason: 'stolen' }));
    expect(e.engagedWith).toBe(b.uid);
    expect(b.engagedWith).toBe(e.uid);
    expect(a.engagedWith).toBeNull();
    expect(b.hp).toBe(hp);
    expect(events.some((ev) => ev.type === 'damage')).toBe(false);
  });

  it('engagement does not change Defense or damage', () => {
    const { battle, units: [a, e] } = duel();
    battle.perform(a, 'basic_attack', { x: 4, y: 3 });
    expect(battle.stat(a, 'defense')).toBe(63);
    battle.endPhase();
    const before = a.hp;
    battle.perform(e, 'basic_attack', { x: 3, y: 3 });
    expect(before - a.hp).toBe(61); // 100 x 100/163, same as unengaged
  });

  it("engaged units can only circle, and can't attack anyone else; others can't steal the engagement", () => {
    const { battle, units: [a, e, archer, b] } = duel();
    battle.perform(a, 'basic_attack', { x: 4, y: 3 });
    battle.endPhase();
    battle.endPhase();
    expect([...battle.reachable(a).keys()].every((k) => k === '3,3' || dist(e, { x: Number(k.split(',')[0]), y: Number(k.split(',')[1]) }) < 1.5)).toBe(true); // see tactics.test.ts
    expect(battle.canTarget(a, SKILLS.basic_attack, { x: 4, y: 3 })).toBe(true);
    expect(battle.engagementBlock(a, SKILLS.basic_attack, { x: 3, y: 5 })).toMatch(/can't target anyone else/);
    // b attacks the already-engaged enemy: no new engagement.
    battle.move(b, { x: 4, y: 4 });
    battle.perform(b, 'basic_attack', { x: 4, y: 3 });
    expect(e.engagedWith).toBe(a.uid);
    expect(b.engagedWith).toBeNull();
    expect(archer.engagedWith).toBeNull();
  });

  it('disengaging gives the opponent a free basic attack, then the unit can move', () => {
    const { battle, units: [a, e] } = duel();
    battle.perform(a, 'basic_attack', { x: 4, y: 3 });
    battle.endPhase();
    battle.endPhase();
    const before = a.hp;
    const events = battle.disengage(a);
    expect(events[0]).toMatchObject({ type: 'disengage', reason: 'disengage' });
    expect(events[1]).toMatchObject({ type: 'damage', cause: 'opportunity', source: e.uid, amount: 61 });
    expect(a.hp).toBe(before - 61);
    expect(a.engagedWith).toBeNull();
    expect(e.engagedWith).toBeNull();
    expect(battle.canMove(a)).toBe(true);
  });

  it('a successful push breaks the engagement, even if the units stay adjacent', () => {
    const { units: [a, e] } = duel();
    const spear = makeUnit(hero('spear', ['circle_swing'], 'S'), 'player', { x: 5, y: 4 });
    const b2 = new Battle(openMap(), [a, e, spear], makeRng(2));
    b2.perform(a, 'basic_attack', { x: 4, y: 3 });
    const events = b2.perform(spear, 'circle_swing', { x: 5, y: 4 }); // pushes the enemy to (3,2)
    expect(e).toMatchObject({ x: 3, y: 2 });
    expect(Math.hypot(e.x - a.x, e.y - a.y)).toBeLessThanOrEqual(1.5); // still next to each other
    expect(events).toContainEqual(expect.objectContaining({ type: 'disengage', reason: 'displaced' }));
    // Being pushed out counts as breaking away: the old opponent gets a free basic attack.
    expect(events).toContainEqual(expect.objectContaining({ type: 'damage', cause: 'opportunity', source: a.uid, target: e.uid }));
    expect(a.engagedWith).toBeNull();
    expect(e.engagedWith).toBeNull();
  });

  it('Arcane Shift escapes an engagement with no opportunity attack', () => {
    const { battle, units: [a, e] } = duel();
    a.character.skillIds = ['arcane_shift'];
    battle.perform(a, 'basic_attack', { x: 4, y: 3 });
    battle.endPhase();
    battle.endPhase();
    const hp = a.hp;
    const events = battle.perform(a, 'arcane_shift', { x: 1, y: 3 });
    expect(events).toContainEqual(expect.objectContaining({ type: 'disengage', reason: 'escaped' }));
    expect(events.some((ev) => ev.type === 'damage')).toBe(false);
    expect(a.hp).toBe(hp);
    expect(a.engagedWith).toBeNull();
    expect(e.engagedWith).toBeNull();
    expect(a).toMatchObject({ x: 1, y: 3 });
    // 1 AP: the escapee can still act.
    expect(a).toMatchObject({ ap: 2, acted: false });
  });

  it('engaged spears can Basic Attack and Circle Swing their opponent, incl. diagonally', () => {
    for (const opp of [{ x: 4, y: 3 }, { x: 4, y: 4 }]) {
      const { battle, units: [a, e] } = setup(openMap(), [
        { c: hero('spear', ['circle_swing']), team: 'player', at: { x: 3, y: 3 } },
        { c: hero(), team: 'enemy', at: opp },
        { c: hero(), team: 'enemy', at: { x: 2, y: 3 } },
      ]);
      a.engagedWith = e.uid;
      e.engagedWith = a.uid;
      expect(battle.canTarget(a, SKILLS.basic_attack, opp)).toBe(true);
      expect(battle.canTarget(a, SKILLS.basic_attack, { x: 2, y: 3 })).toBe(false);
      expect(battle.canTarget(a, SKILLS.circle_swing, { x: 3, y: 3 })).toBe(true); // also hits the other enemy
    }
    const { battle, units: [a, e] } = setup(openMap(), [
      { c: hero('spear'), team: 'player', at: { x: 3, y: 3 } },
      { c: hero(), team: 'enemy', at: { x: 4, y: 3 } },
    ]);
    a.engagedWith = e.uid;
    e.engagedWith = a.uid;
    expect(battle.canTarget(a, SKILLS.basic_attack, { x: 4, y: 3 })).toBe(true);
    expect(battle.canTarget(a, SKILLS.basic_attack, { x: 5, y: 3 })).toBe(false); // in range 2, but not the opponent
  });

  it('an engaged unit can Charge its opponent but nobody else', () => {
    const { battle, units: [a, e] } = setup(openMap(), [
      { c: hero('sword', ['charge']), team: 'player', at: { x: 3, y: 3 } },
      { c: hero(), team: 'enemy', at: { x: 4, y: 4 } },
      { c: hero(), team: 'enemy', at: { x: 6, y: 3 } },
    ]);
    a.character.level = 5;
    a.engagedWith = e.uid;
    e.engagedWith = a.uid;
    expect(battle.canTarget(a, SKILLS.charge, { x: 4, y: 4 })).toBe(true);
    expect(battle.canTarget(a, SKILLS.charge, { x: 6, y: 3 })).toBe(false);
    expect(battle.canTarget(a, SKILLS.charge, { x: 3, y: 5 })).toBe(false);
    const hp = e.hp;
    battle.perform(a, 'charge', { x: 4, y: 4 });
    expect(e.hp).toBeLessThan(hp);
    expect(a).toMatchObject({ x: 3, y: 3 });
  });

  it('engaged units can heal and cleanse themselves but no one else', () => {
    const { battle, units: [a, e, , ally] } = duel();
    a.character.weapon = gear('staff');
    a.character.skillIds = ['heal', 'cleanse'];
    battle.perform(a, 'basic_attack', { x: 4, y: 3 });
    battle.endPhase();
    battle.endPhase();
    battle.endPhase();
    battle.endPhase();
    expect(a.engagedWith).toBe(e.uid);
    expect(battle.canTarget(a, SKILLS.heal, { x: ally.x, y: ally.y })).toBe(false);
    expect(battle.engagementBlock(a, SKILLS.heal, { x: ally.x, y: ally.y })).toMatch(/can't target anyone else/);
    expect(battle.canTarget(a, SKILLS.heal, { x: 3, y: 3 })).toBe(true);
    expect(battle.canTarget(a, SKILLS.cleanse, { x: ally.x, y: ally.y })).toBe(false);
    expect(battle.engagementBlock(a, SKILLS.cleanse, { x: ally.x, y: ally.y })).toMatch(/can't target anyone else/);
    expect(battle.canTarget(a, SKILLS.cleanse, { x: 3, y: 3 })).toBe(true);
  });

  it('a blocked push keeps the engagement', () => {
    const { units: [a, e] } = duel();
    const mage = makeUnit(hero('staff', ['arcane_pulse'], 'M'), 'player', { x: 5, y: 3 });
    const b2 = new Battle(openMap(), [a, e, mage], makeRng(2));
    b2.perform(a, 'basic_attack', { x: 4, y: 3 });
    b2.perform(mage, 'arcane_pulse', { x: 4, y: 3 }); // pushed toward (3,3), where `a` stands
    expect(e).toMatchObject({ x: 4, y: 3 });
    expect(e.engagedWith).toBe(a.uid);
  });

  it('the AI breaks away with ranged units but holds the line with melee', () => {
    const { battle, units: [a, e, archer] } = duel();
    archer.x = 3; archer.y = 4;
    battle.perform(a, 'basic_attack', { x: 3, y: 4 });
    battle.endPhase();
    expect(shouldDisengage(battle, archer)).toBe(true);
    expect(shouldDisengage(battle, e)).toBe(false);
  });
});

describe('vision (fog of war)', () => {
  const withRules = (patch: Partial<typeof STAT_CONFIG>) => ({ ...STAT_CONFIG, ...patch });

  it('vision: disabled = see everything; enabled (the default) = vision range + line of sight', () => {
    expect(STAT_CONFIG.vision.enabled).toBe(true);
    expect(STAT_CONFIG.base.vision).toBe(6);
    // Each type sees as its kind would: a slime 4 tiles, people 6, wolves 7, dragons up to 10.
    for (const e of Object.values(ENEMIES)) expect(e.stats.vision >= 4 && e.stats.vision <= 10, e.id).toBe(true);
    expect([ENEMIES.green_slime.stats.vision, ENEMIES.bandit.stats.vision, ENEMIES.grey_wolf.stats.vision, ENEMIES.ancient_dragon.stats.vision]).toEqual([4, 6, 7, 10]);
    const map = openMap(12, 3);
    map.tiles[1][6] = 'rock';
    const a = makeUnit(hero(), 'player', { x: 0, y: 1 });
    const near = makeUnit(hero(), 'enemy', { x: 4, y: 1 });
    const behindRock = makeUnit(hero(), 'enemy', { x: 7, y: 1 });
    const far = makeUnit(hero(), 'enemy', { x: 11, y: 0 });
    const off = new Battle(map, [a, near, behindRock, far], makeRng(1), withRules({ vision: { enabled: false } }));
    expect([near, behindRock, far].every((u) => off.canSee('player', u))).toBe(true);
    const on = new Battle(map, [a, near, behindRock, far], makeRng(1), withRules({ vision: { enabled: true } }));
    expect(on.canSee('player', near)).toBe(true);
    expect(on.canSee('player', behindRock)).toBe(false);
    expect(on.canSee('player', far)).toBe(false);
  });

  it('a single rock at the corner between diagonal neighbors (or on a line through a corner) does not block sight; two do', () => {
    // (1,1) and (2,2) are the two corner tiles between (1,2) and (2,1); try a rock in each on its own.
    for (const corner of [{ x: 1, y: 1 }, { x: 2, y: 2 }]) {
      const map = openMap(6, 6);
      map.tiles[corner.y][corner.x] = 'rock';
      for (const [a, b] of [[{ x: 1, y: 2 }, { x: 2, y: 1 }], [{ x: 2, y: 1 }, { x: 1, y: 2 }], [{ x: 0, y: 3 }, { x: 2, y: 1 }], [{ x: 3, y: 0 }, { x: 1, y: 2 }]]) {
        expect(hasLineOfSight(map, a, b), `rock at ${corner.x},${corner.y}: ${a.x},${a.y} → ${b.x},${b.y}`).toBe(true);
      }
    }
    const map = openMap(6, 6);
    map.tiles[1][1] = 'rock';
    map.tiles[2][2] = 'rock'; // both corners: a closed gap
    expect(hasLineOfSight(map, { x: 1, y: 2 }, { x: 2, y: 1 })).toBe(false);
  });

  it('a unit always sees the foe it is engaged with, even through a closed diagonal gap', () => {
    const map = openMap(6, 6);
    map.tiles[1][1] = 'rock';
    map.tiles[2][2] = 'rock';
    const a = makeUnit(hero(), 'player', { x: 1, y: 2 });
    const e = makeUnit(hero(), 'enemy', { x: 2, y: 1 });
    const battle = new Battle(map, [a, e], makeRng(1), { ...STAT_CONFIG, vision: { enabled: true } });
    expect(battle.canSee('player', e)).toBe(false);
    a.engagedWith = e.uid;
    e.engagedWith = a.uid;
    expect(battle.canSee('player', e)).toBe(true);
    expect(battle.canSee('enemy', a)).toBe(true);
  });
});

function randomParty(size: number, level: number, rng: () => number): Character[] {
  const weapons = Object.keys(WEAPONS);
  return Array.from({ length: size }, (_, i) => {
    const c = hero(weapons[Math.floor(rng() * weapons.length)], [], `P${i}`);
    c.level = level;
    const pool = [...TREE_SKILLS];
    while (c.skillIds.length < 2) c.skillIds.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
    return c;
  });
}

describe('enemies', () => {
  it('enemy types have fixed stats and skills from enemies.json, whatever level they are made at', () => {
    const r = ENEMIES.giant_rat;
    for (const level of [1, 5, 20]) expect(deriveStats(makeEnemy('giant_rat', level, makeRng(1)))).toMatchObject({ health: r.stats.health, pAtk: r.stats.pAtk, movement: r.stats.movement });
    expect(enemyStats('giant_rat')).toEqual(r.stats);
    expect(allSkills(makeEnemy('giant_rat', 1, makeRng(1)))).toEqual(['gnaw', 'filth_fever']);
    expect(allSkills(makeEnemy('green_slime', 1, makeRng(1)))).toEqual(['slam', 'sticky_spit', 'split']);
    // Gear is for show and loot: a human foe's stats are its type's alone.
    for (let seed = 0; seed < 5; seed++) expect(deriveStats(makeEnemy('bandit', 3, makeRng(seed)))).toMatchObject({ health: ENEMIES.bandit.stats.health, defense: ENEMIES.bandit.stats.defense });
  });

  it('every type has 1 to 4 abilities that a player can read', () => {
    for (const e of Object.values(ENEMIES)) {
      expect(e.abilities.length, e.id).toBeGreaterThanOrEqual(1);
      expect(e.abilities.length, e.id).toBeLessThanOrEqual(4);
      for (const x of e.abilities) expect(x.name && x.does, e.id).toBeTruthy();
    }
  });

  it("a quest's enemies are its group's mix: each type as many times as it sends, the leader first, capped", () => {
    const foes = generateMix({ bandit_chief: 1, bandit: 3, poacher: 2 }, makeRng(1));
    expect(foes.map((c) => c.enemyType)).toEqual(['bandit_chief', 'bandit', 'bandit', 'bandit', 'poacher', 'poacher']);
    expect(foes.every((c) => c.level === ENEMIES[c.enemyType!].level)).toBe(true);
    // No crowd of more than 20.
    expect(ENCOUNTER.maxEnemies).toBe(20);
    expect(generateMix({ giant_rat: 30 }, makeRng(1))).toHaveLength(ENCOUNTER.maxEnemies);
    expect(generateMix({ goblin: 6 }, makeRng(1), 4)).toHaveLength(4);
    // Every group fits the cap, and every type of a group is a type.
    for (const g of Object.values(ENEMY_GROUPS)) {
      expect(g.members.reduce((a, m) => a + m.max, 0), g.id).toBeLessThanOrEqual(ENCOUNTER.maxEnemies);
      for (const m of g.members) expect(ENEMIES[m.type], `${g.id}: ${m.type}`).toBeDefined();
    }
  });

  it('human foes use their own body models; monsters have monster art', () => {
    for (let i = 0; i < 20; i++) expect(['b1', 'b2', 'b3', 'b4']).toContain(makeEnemy('bandit', 3, makeRng(i)).appearance.model);
    expect(parseEnemies(enemiesJson).enemies.grey_wolf.art).toMatchObject({ kind: 'wolf' });
    const bad = clone(enemiesJson);
    bad.enemies.bandit.art.models = ['zz'];
    expect(() => parseEnemies(bad)).toThrow(/enemies\.bandit\.art\.models\[0\]/);
  });

  it('Slime: Slam engages; Sticky Spit slows', () => {
    const slime = makeUnit(makeEnemy('green_slime', 1, makeRng(1)), 'enemy', { x: 5, y: 3 });
    const a = makeUnit(hero('spear'), 'player', { x: 3, y: 3 });
    const b = makeUnit(hero('spear'), 'player', { x: 4, y: 4 });
    b.stats.health = b.hp = 99999; // survives the Slam, so it stays engaged
    const battle = new Battle(openMap(), [a, b, slime], makeRng(1));
    battle.endPhase();
    a.stats.resist = 0; // no chance to shrug it off
    battle.perform(slime, 'sticky_spit', { x: 3, y: 3 });
    expect(a.statuses.map((s) => ({ id: s.id, stacks: s.stacks, turns: s.turns }))).toEqual([{ id: 'slow', stacks: 1, turns: 1 }]); // -25% Movement for a turn
    expect(SKILLS.sticky_spit.cooldown).toBe(3);
    battle.endPhase();
    battle.endPhase();
    battle.perform(slime, 'slam', { x: 4, y: 4 });
    expect(slime.engagedWith).toBe(b.uid);
    expect(allSkills(makeEnemy('grey_wolf', 2, makeRng(1)))).toEqual(['bite', 'hamstring_bite', 'pounce']);
  });

  it("Howl and War Cry go by each ally's own P.Atk, so they grow with the band; together they add up", () => {
    const band = setup(openMap(), [
      { c: makeEnemy('orc_warchief', 15, makeRng(1)), team: 'enemy', at: { x: 5, y: 3 } }, { c: makeEnemy('worg', 7, makeRng(1)), team: 'enemy', at: { x: 7, y: 3 } },
      { c: makeEnemy('goblin', 1, makeRng(1)), team: 'enemy', at: { x: 5, y: 5 } }, { c: hero(), team: 'player', at: { x: 0, y: 0 } },
    ]);
    const [chief, worg, goblin] = band.units;
    const atk = [chief, worg, goblin].map((u) => u.stats.pAtk);
    const now = () => [chief, worg, goblin].map((u) => band.battle.stat(u, 'pAtk'));
    band.battle.endPhase();
    band.battle.perform(worg, 'howl', worg);
    expect(now()).toEqual(atk.map((a) => Math.round(a * 1.15)));
    band.battle.perform(chief, 'war_cry', chief);
    expect(now()).toEqual(atk.map((a) => Math.round(a * 1.4)));
  });

  it('enemies of the first three levels keep to weak skills: nothing a party that young has no answer to', () => {
    for (const e of Object.values(ENEMIES)) {
      if (e.level > 3) continue;
      for (const id of new Set([...e.skills, ...e.loadouts.flatMap((l) => l.skills)])) {
        const s = SKILLS[id];
        const why = `${e.id}: ${id}`;
        const puts = (s.applyStatus ?? []).map((a) => a.status);
        // No lost turns, failing actions or weaker blows; damage over time only every third turn.
        for (const st of ['staggered', 'shocked', 'blind', 'exposed', 'stone', 'taunted']) expect(puts, why).not.toContain(st);
        if (puts.includes('poison') || puts.includes('burn')) expect(s.cooldown, why).toBeGreaterThanOrEqual(3);
        // Nothing that rouses or shields the whole group, no free attacks, and no hiding or slipping away for nothing.
        expect(s.affects === 'ally' && !!s.aoeRadius, why).toBe(false);
        expect(!!s.hits?.length && s.ap === 0, why).toBe(false);
        expect(!!s.startStealth || !!s.onKillStatus, why).toBe(false);
        if (s.selfStatus?.some((a) => STATUSES[a.status].stealth)) expect(s.ap, why).toBeGreaterThanOrEqual(2);
        // A free move every turn is a short one.
        if (s.turnStatus) expect((s.turnStatus.every ?? 1) >= 3 || (STATUSES[s.turnStatus.status].bonusMoveShare ?? 1) <= 0.5, why).toBe(true);
      }
    }
  });

  it("human foes fight with their own skills: their weapon's basic attack, then skills no adventurer has", () => {
    const names = new Set<string>();
    for (let seed = 0; seed < 30; seed++) {
      const b = makeEnemy('bandit', 3, makeRng(seed));
      const w = WEAPONS[weaponType(b)];
      expect(w && !w.builtIn).toBe(true);
      expect(['shoddy', 'crude']).toContain(b.weapon?.quality);
      // Only the weapon's basic attack (and free toggles: Switch Mode, the Hand Bow) from the weapon.
      expect(allSkills(b)[0]).toBe(w.skills[0]);
      expect(allSkills(b)).toContain('throw_knife');
      expect(b.name).toMatch(/^Bandit /);
      names.add(b.name);
      if (w.id === 'sword') expect(allSkills(b)).toContain('shove');
      if (w.id === 'staff') expect(allSkills(b)).toContain('hex');
    }
    expect(names.size).toBeGreaterThanOrEqual(4); // thugs, lancers, archers, hexers, cutthroats
    // Enemy skills cost an enemy no Mana: an Outcast Witch's Witchfire is always ready.
    const witch = makeUnit(makeEnemy('outcast_witch', 6, makeRng(1)), 'enemy', { x: 6, y: 3 });
    const a = makeUnit(hero(), 'player', { x: 2, y: 3 });
    const battle = new Battle(openMap(), [a, witch], makeRng(1));
    battle.endPhase();
    expect(battle.isUsable(witch, 'witchfire')).toBe(true);
    expect(allSkills(witch.character)).not.toContain('fireball');
  });

  it("no enemy uses an adventurer's skill: skill-tree skills, passives and mana-costing weapon skills are the adventurers' alone", () => {
    const adventurers = new Set([...SKILL_TREES.flatMap((t) => t.skills), ...BASIC_SKILLS, ...PASSIVE_SKILLS]);
    for (const w of Object.values(WEAPONS)) for (const id of w.skills) if (SKILLS[id].mana || SKILLS[id].higherRanks) adventurers.add(id);
    for (const e of Object.values(ENEMIES)) {
      expect(e.weaponSkillUse === 'basic' || !e.loadouts.length, e.id).toBe(true);
      for (let seed = 0; seed < 6; seed++) {
        for (const id of allSkills(makeEnemy(e.id, e.level, makeRng(seed)))) {
          expect(adventurers.has(id), `${e.id}: ${id}`).toBe(false);
          expect(SKILLS[id].mana ?? 0, `${e.id}: ${id}`).toBe(0);
        }
      }
    }
  });

  it("monsters and tribes fight with the skills their abilities name (a stand-in basic attack where theirs isn't built), never a skill-tree skill", () => {
    const tree = new Set([...SKILL_TREES.flatMap((t) => t.skills), ...BASIC_SKILLS]);
    for (const w of Object.values(WEAPONS)) for (const id of w.skills) if (SKILLS[id].mana || SKILLS[id].higherRanks) tree.add(id);
    for (const e of Object.values(ENEMIES)) {
      if (e.adventurer) continue;
      const named = new Set(e.abilities.map((x) => x.skill).filter(Boolean));
      e.skills.forEach((id, i) => {
        expect(tree.has(id), `${e.id}: ${id}`).toBe(false);
        expect(named.has(id) || (i === 0 && ['maul', 'spectral_touch'].includes(id)), `${e.id}: ${id}`).toBe(true);
      });
      for (const l of e.loadouts) for (const id of l.skills) expect(tree.has(id) && !named.has(id), `${e.id}: ${id}`).toBe(false);
      if (e.loadouts.length) expect(e.weaponSkillUse, e.id).toBe('basic');
    }
  });

  it('harder ranks bring more dangerous groups', () => {
    expect(questDifficulty(usualQuest('A'))).toBeGreaterThan(questDifficulty(usualQuest('B')));
    expect(questDifficulty(usualQuest('B'))).toBeGreaterThan(questDifficulty(usualQuest('C')));
    expect(questDifficulty(usualQuest('C'))).toBeGreaterThan(questDifficulty(usualQuest('D')));
  });

  it('enemies.json is validated with precise errors', () => {
    const bad = JSON.parse(JSON.stringify(enemiesJson));
    bad.enemies.giant_rat.skills = ['laser_eyes'];
    expect(() => parseEnemies(bad)).toThrow(/enemies.giant_rat.skills\[0\].*laser_eyes/);
  });

  it("humanoid enemies' own skills work in battle: Ride Down, Shove, Death Mark, Grim Harvest, Shield Wall", () => {
    const knight = (skillIds: string[]) => { const c = makeEnemy('death_knight', 19, makeRng(1)); c.skillIds = skillIds; return c; };
    const fight = (skills: string[], heroAt: Point, foeAt: Point, more: { c: Character; team: Team; at: Point }[] = []) => {
      const { battle, units } = setup(openMap(), [{ c: tank(), team: 'player', at: heroAt }, { c: knight(skills), team: 'enemy', at: foeAt }, ...more]);
      battle.endPhase();
      return { battle, a: units[0], k: units[1], units };
    };

    // Ride Down: dashes next to the target, strikes and knocks it back a tile (no engagement).
    const ride = fight(['ride_down'], { x: 3, y: 3 }, { x: 6, y: 3 });
    ride.a.stats.health = ride.a.hp = 5000;
    ride.battle.perform(ride.k, 'ride_down', { x: 3, y: 3 });
    expect(ride.k).toMatchObject({ x: 4, y: 3 });
    expect(ride.a).toMatchObject({ x: 2, y: 3 });
    expect(ride.a.hp).toBeLessThan(5000);
    expect(ride.a.engagedWith).toBeFalsy();

    // Shove: 1 AP, pushes the target 2 tiles.
    const shove = fight(['shove'], { x: 4, y: 3 }, { x: 5, y: 3 });
    shove.battle.perform(shove.k, 'shove', { x: 4, y: 3 });
    expect(shove.a).toMatchObject({ x: 2, y: 3 });
    expect(shove.k.ap).toBe(2);

    // Death Mark: no Defense until the target's turn after next.
    const mark = fight(['death_mark'], { x: 2, y: 3 }, { x: 5, y: 3 });
    expect(mark.battle.stat(mark.a, 'defense')).toBeGreaterThan(0);
    mark.battle.perform(mark.k, 'death_mark', { x: 2, y: 3 });
    expect(mark.battle.stat(mark.a, 'defense')).toBe(0);

    // Grim Harvest: hits harder the more Health the target has lost.
    const harvest = (hp: number) => {
      const h = fight(['grim_harvest'], { x: 4, y: 3 }, { x: 5, y: 3 });
      h.a.stats.health = 20000;
      h.a.hp = hp;
      h.battle.perform(h.k, 'grim_harvest', { x: 4, y: 3 });
      return hp - h.a.hp;
    };
    expect(harvest(5000)).toBeGreaterThan(harvest(20000));

    // Shield Wall: the knight and the allies around it are Braced (+50% Armor).
    const wall = fight(['shield_wall'], { x: 1, y: 1 }, { x: 5, y: 3 }, [{ c: knight([]), team: 'enemy', at: { x: 6, y: 3 } }, { c: knight([]), team: 'enemy', at: { x: 8, y: 3 } }]);
    const [, , near, far] = wall.units;
    const before = wall.battle.stat(near, 'defense');
    wall.battle.perform(wall.k, 'shield_wall', wall.k);
    expect(wall.battle.stat(near, 'defense')).toBe(Math.round(before * 1.5));
    expect(wall.battle.stat(far, 'defense')).toBe(before);
  });

  it('monsters fight with their own basic attack and use their skills in battle', () => {
    const wolf = makeUnit(makeEnemy('grey_wolf', 2, makeRng(1)), 'enemy', { x: 5, y: 3 });
    const a = makeUnit(hero(), 'player', { x: 1, y: 3 });
    const battle = new Battle(openMap(), [a, wolf], makeRng(1));
    expect(battle.basicAttack(wolf).id).toBe('bite');
    battle.endPhase();
    battle.perform(wolf, 'pounce', { x: 1, y: 3 }); // leaps 3 tiles (80% of Movement 24 / 4 = 4 max)
    expect(a.hp).toBeLessThan(500);
    expect(a.engagedWith).toBe(wolf.uid);
  });
});

describe('progression and enemy behaviour', () => {
  it('XP to the next level: 5 x L² + 15 x L + 100 (120, 150, 190 ...)', () => {
    expect([1, 2, 3, 10, 25].map(xpToNext)).toEqual([120, 150, 190, 750, 3600]);
    const c = hero();
    expect(grantXp(c, 120 + 150 + 10)).toBe(2); // two levels, and the rest carries over
    expect([c.level, c.xp]).toEqual([3, 10]);
  });

  it('Quick Battle: victories don\'t change the chosen level', () => {
    const d = newDemo();
    d.party.push(hero(), hero());
    resolveDemoBattle(d, 'victory');
    resolveDemoBattle(d, 'victory');
    expect(d.party.map((c) => c.level)).toEqual([1, 1]);
  });

  it('badly hurt enemies retreat instead of trading blows; healthy ones attack', () => {
    const map = openMap(16, 7);
    const make = () => {
      const archer = classic(makeUnit(makeEnemy('bandit', 4, makeRng(5)), 'enemy', { x: 9, y: 3 }));
      archer.character.weapon = gear('bow');
      const friend = classic(makeUnit(makeEnemy('bandit', 4, makeRng(6)), 'enemy', { x: 15, y: 3 })); // a healthy ally to fall back on
      const knights = [2, 3, 4].map((y) => makeUnit(hero('sword', ['charge'], `K${y}`), 'player', { x: 2, y }));
      const battle = new Battle(map, [archer, friend, ...knights], makeRng(1), NO_FOG);
      battle.endPhase(); // enemy turn
      return { battle, archer };
    };
    const healthy = make();
    const plan = planTurn(healthy.battle, healthy.archer);
    expect(plan.action).toBeDefined(); // shoots
    const hurt = make();
    hurt.archer.hp = Math.round(hurt.archer.stats.health * 0.2);
    const before = threatAt(hurt.battle, hurt.archer, hurt.archer);
    const flee = planTurn(hurt.battle, hurt.archer);
    expect(threatAt(hurt.battle, hurt.archer, flee.moveTo)).toBeLessThan(before);
    expect(flee.moveTo.x).toBeGreaterThan(9); // backs away toward its friend
  });

  it('human: a badly hurt enemy that can\'t escape death surrenders', () => {
    const map = openMap(30, 21);
    const archer = classic(makeUnit(makeEnemy('bandit', 4, makeRng(5)), 'enemy', { x: 15, y: 10 }));
    archer.character.weapon = gear('bow');
    const knights = [9, 10, 11].map((y) => makeUnit(hero('sword', ['charge'], `K${y}`), 'player', { x: 12, y }));
    const battle = new Battle(map, [archer, ...knights], makeRng(1));
    battle.endPhase();
    archer.hp = Math.round(archer.stats.health * 0.2);
    expect(shouldSurrender(battle, archer)).toBe(true);
    runAiTurn(battle, archer);
    expect(archer.surrendered).toBe(true);
    expect(archer.alive).toBe(false);
    expect(battle.outcome()).toBe('victory');
  });

  it('human: holds firm while its friends fight on and the odds are fair; gives up once the fight is lost', () => {
    const map = openMap(30, 21);
    const make = (friendsHp: number) => {
      const archer = classic(makeUnit(makeEnemy('bandit', 4, makeRng(5)), 'enemy', { x: 15, y: 10 }));
      archer.character.weapon = gear('bow');
      const friends = [8, 12, 14].map((y, i) => classic(makeUnit(makeEnemy('bandit', 4, makeRng(10 + i)), 'enemy', { x: 25, y })));
      const knights = [9, 10, 11].map((y) => makeUnit(hero('sword', ['charge'], `K${y}`), 'player', { x: 12, y }));
      const battle = new Battle(map, [archer, ...friends, ...knights], makeRng(1));
      battle.endPhase();
      archer.hp = Math.round(archer.stats.health * 0.2);
      for (const f of friends) f.hp = Math.max(1, Math.round(f.stats.health * friendsHp));
      return { battle, archer };
    };
    // Three healthy friends: an even fight, so the cornered archer fights on (falling back to them) instead of surrendering.
    const even = make(1);
    expect(holdsFirm(even.battle, even.archer)).toBe(true);
    expect(wantsToFlee(even.battle, even.archer)).toBe(false);
    expect(shouldSurrender(even.battle, even.archer)).toBe(false);
    runAiTurn(even.battle, even.archer);
    expect(even.archer.surrendered).toBeFalsy();
    // Friends nearly dead: the fight is lost, and the cornered archer gives up.
    const lost = make(0.05);
    expect(sideStrength(lost.battle, 'enemy')).toBeLessThan(holdFirmOdds(lost.battle, lost.archer) * sideStrength(lost.battle, 'player'));
    expect(holdsFirm(lost.battle, lost.archer)).toBe(false);
    expect(shouldSurrender(lost.battle, lost.archer)).toBe(true);
  });

  it('human: fear is a sliding scale; more hurt or more foes that could kill it asks for better odds to hold firm', () => {
    const map = openMap(30, 21);
    const make = (hpShare: number, knightCount: number, friendsHp: number) => {
      const bandit = classic(makeUnit(makeEnemy('bandit', 4, makeRng(5)), 'enemy', { x: 15, y: 10 }));
      const friends = [8, 12].map((y, i) => classic(makeUnit(makeEnemy('bandit', 4, makeRng(10 + i)), 'enemy', { x: 25, y })));
      const knights = [9, 10, 11, 12].slice(0, knightCount).map((y) => makeUnit(hero('sword', [], `K${y}`), 'player', { x: 13, y }));
      const battle = new Battle(map, [bandit, ...friends, ...knights], makeRng(1));
      battle.endPhase();
      bandit.hp = Math.max(1, Math.round(bandit.stats.health * hpShare));
      for (const f of friends) f.hp = Math.max(1, Math.round(f.stats.health * friendsHp));
      return { battle, bandit };
    };
    const odds = (hpShare: number, knights: number) => {
      const { battle, bandit } = make(hpShare, knights, 1);
      return holdFirmOdds(battle, bandit);
    };
    // Unhurt and out of danger: never afraid.
    expect(holdFirmOdds(make(1, 1, 1).battle, make(1, 1, 1).bandit)).toBe(0);
    // Lower Health asks for better odds, and so does each extra foe in reach.
    expect(odds(0.3, 2)).toBeGreaterThan(odds(0.5, 2));
    expect(odds(0.5, 2)).toBeGreaterThan(odds(0.7, 2));
    expect(odds(0.3, 3)).toBeGreaterThan(odds(0.3, 2));
    expect(odds(0.3, 2)).toBeGreaterThan(odds(0.3, 1));
    // The two interact: with the same weakened friends, a bandit at half Health holds firm, a badly hurt one doesn't.
    const light = make(0.5, 2, 0.15);
    const heavy = make(0.15, 2, 0.15);
    expect(wantsToFlee(light.battle, light.bandit)).toBe(false);
    expect(wantsToFlee(heavy.battle, heavy.bandit)).toBe(true);
  });

  it('human: a hurt enemy that isn\'t in mortal danger runs for the edge instead of surrendering', () => {
    const map = openMap(30, 21);
    const bandit = classic(makeUnit(makeEnemy('bandit', 4, makeRng(5)), 'enemy', { x: 15, y: 10 }));
    const far = makeUnit(hero('sword', [], 'Far'), 'player', { x: 3, y: 10 });
    const battle = new Battle(map, [bandit, far], makeRng(1));
    battle.endPhase();
    bandit.hp = Math.round(bandit.stats.health * 0.2);
    expect(shouldSurrender(battle, bandit)).toBe(false);
    const before = Math.min(bandit.x, bandit.y, map.width - 1 - bandit.x, map.height - 1 - bandit.y);
    runAiTurn(battle, bandit);
    const after = Math.min(bandit.x, bandit.y, map.width - 1 - bandit.x, map.height - 1 - bandit.y);
    expect(after).toBeLessThan(before);
    expect(far.hp).toBe(far.stats.health);
  });

  it('only humans surrender; beasts and evil never do', () => {
    const map = openMap(30, 21);
    for (const type of ['grey_wolf', 'skeleton', 'goblin']) {
      const foe = makeUnit(makeEnemy(type, 6, makeRng(5)), 'enemy', { x: 15, y: 10 });
      const knights = [9, 10, 11].map((y) => makeUnit(hero('sword', ['charge'], `K${y}`), 'player', { x: 12, y }));
      const battle = new Battle(map, [foe, ...knights], makeRng(1));
      battle.endPhase();
      foe.hp = Math.round(foe.stats.health * 0.1);
      expect(shouldSurrender(battle, foe)).toBe(false);
    }
  });

  it('beast: goes for the nearest target, even when a weaker one is in reach', () => {
    const wolf = makeUnit(makeEnemy('grey_wolf', 3, makeRng(1)), 'enemy', { x: 5, y: 3 });
    const near = makeUnit(hero('sword', [], 'Near'), 'player', { x: 6, y: 3 });
    const weak = makeUnit(hero('staff', [], 'Weak'), 'player', { x: 4, y: 4 });
    const battle = new Battle(openMap(), [wolf, near, weak], makeRng(1));
    battle.endPhase();
    weak.hp = 40; // a human or evil foe would finish this one off
    runAiTurn(battle, wolf);
    expect(near.hp).toBeLessThan(near.stats.health);
    expect(weak.hp).toBe(40);
    // A bandit in the same spot takes the kill.
    // Level 4: before Kick (whose push could carry the target out of reach first).
    const bandit = makeUnit(makeEnemy('bandit', 4, makeRng(3)), 'enemy', { x: 5, y: 3 });
    bandit.character.weapon = gear('sword');
    bandit.character.skillIds = []; // a plain swordsman, whatever loadout it rolled
    const n2 = makeUnit(hero('sword', [], 'Near'), 'player', { x: 6, y: 3 });
    const w2 = makeUnit(hero('staff', [], 'Weak'), 'player', { x: 4, y: 4 });
    const b2 = new Battle(openMap(), [bandit, n2, w2], makeRng(1));
    b2.endPhase();
    w2.hp = 40;
    runAiTurn(b2, bandit);
    expect(w2.alive).toBe(false);
  });

  it('humans and tribal fighters weigh overwatch before charging through it; beasts and evil charge anyway', () => {
    // A deadly watch (boosted archer at (1,3)) covers the route to the target at (3,3); the charger starts at (6,3).
    const choice = (make: () => Character, watched: boolean) => {
      const { battle, units: [archer, , u] } = setup(openMap(12, 7), [
        { c: hero('bow'), team: 'player', at: { x: 1, y: 3 } },
        { c: hero('sword'), team: 'player', at: { x: 3, y: 3 } },
        { c: make(), team: 'enemy', at: { x: 6, y: 3 } },
      ]);
      if (watched) {
        battle.perform(archer, 'overwatch', { x: 5, y: 3 });
        archer.stats.pAtk = 5000;
      }
      battle.endPhase();
      [u.ap, u.moved] = [2, true];
      return bestAction(battle, u)?.id;
    };
    const withCharge = (type: string) => () => {
      const c = makeEnemy(type, 3, makeRng(1));
      c.weapon = gear('spear'); // the Bandit Lancer's kit; no tribal kit has a charge yet, so lend the orc one
      c.skillIds = ['charge'];
      return c;
    };
    for (const type of ['bandit', 'orc']) { // human, tribal
      expect(choice(withCharge(type), false)).toBe('charge');
      expect(choice(withCharge(type), true)).not.toBe('charge');
    }
    expect(choice(() => makeEnemy('grey_wolf', 3, makeRng(1)), true)).toBe('pounce'); // beast
    expect(choice(() => makeEnemy('demon', 8, makeRng(1)), true)).toBe(choice(() => makeEnemy('demon', 8, makeRng(1)), false)); // evil: the watch changes nothing
  });

  it('humans and tribal fighters walk around an overwatch arc when they can; beasts walk straight through', () => {
    // The straight way west to the knight at (2,0) runs through the watched arc; there's a way around through row 0.
    const route = (make: () => Character) => {
      const map = openMap(12, 7);
      const { battle, units: [archer, , u] } = setup(map, [
        { c: hero('bow'), team: 'player', at: { x: 1, y: 3 } },
        { c: hero('sword'), team: 'player', at: { x: 2, y: 0 } },
        { c: make(), team: 'enemy', at: { x: 7, y: 3 } },
      ]);
      battle.perform(archer, 'overwatch', { x: 5, y: 3 });
      archer.stats.pAtk = 5000;
      battle.endPhase();
      const plan = planTurn(battle, u);
      const path = battle.routeTo(u, plan.moveTo, watchesForOverwatch(u)); // the route move() will take
      battle.move(u, plan.moveTo, watchesForOverwatch(u));
      return { shot: archer.overwatch ? 0 : 1, risk: battle.overwatchDanger(u, path), advanced: 7 - plan.moveTo.x };
    };
    for (const type of ['bandit', 'orc']) { // human, tribal: still advance, but around the arc
      const r = route(() => makeEnemy(type, 3, makeRng(1)));
      expect(r).toMatchObject({ shot: 0, risk: 0 });
      expect(r.advanced).toBeGreaterThan(0);
    }
    expect(route(() => makeEnemy('grey_wolf', 3, makeRng(1))).shot).toBe(1); // beast: straight through, shot
  });

  it("a group isn't pinned down by one overwatch: someone walks into it so the rest can follow (every tribal and human type)", () => {
    // A pass (rock above and below) watched by an archer: no way around. Alone, a unit holds back at the edge of the
    // arc; in a group they used to all wait for each other, forever. Now one goes in and draws the shot.
    const run = (type: string, count: number) => {
      const map = openMap(16, 5);
      for (let x = 4; x < 16; x++) {
        map.tiles[0][x] = 'rock';
        map.tiles[4][x] = 'rock';
      }
      const { battle, units } = setup(map, [
        { c: hero('bow'), team: 'player', at: { x: 1, y: 2 } },
        ...Array.from({ length: count }, (_, i) => ({ c: makeEnemy(type, ENEMIES[type].level, makeRng(i + 1)), team: 'enemy' as Team, at: { x: 12, y: 1 + i } })),
      ], { ...STAT_CONFIG, vision: { enabled: false } }); // they see the archer's watch
      const archer = units[0];
      const group = units.slice(1);
      // The odds a lone unit weighs: humans at their pre-balance strength (see classic.ts), as the test was set up.
      if (ENEMIES[type].ai === 'human') group.forEach(classic);
      // A shot worth about a third of a member's Health: enough to fear, not enough to stop one from taking it.
      battle.perform(archer, 'overwatch', { x: 5, y: 2 });
      const hit = archer.overwatch!.hits.reduce((sum, part) => sum + battle.hitDamage(archer, group[0], part, archer.overwatch!.how), 0);
      archer.stats.pAtk *= (group[0].stats.health * 0.35) / hit;
      let fired = false;
      for (let round = 0; round < 4 && !fired; round++) {
        if (!archer.overwatch && battle.canUseSkill(archer, 'overwatch')) battle.perform(archer, 'overwatch', { x: 5, y: 2 });
        battle.endPhase();
        for (const o of group) if (o.alive) runAiTurn(battle, o);
        fired = !archer.overwatch;
        battle.endPhase();
      }
      return fired;
    };
    for (const type of ['goblin', 'orc', 'troll', 'orc_warchief', 'bandit']) {
      expect(ENEMIES[type].ai === 'tribal' || ENEMIES[type].ai === 'human').toBe(true);
      expect({ type, fired: run(type, 3) }).toEqual({ type, fired: true });
      // Alone, it's fine to hold back.
      expect({ type, fired: run(type, 1) }).toEqual({ type, fired: false });
    }
  });

  it('beast: once below 40% health it runs if its side is too weak for how hurt it is', () => {
    const make = (health: number, heroes: number, pack = 0) => {
      const wolf = makeUnit(makeEnemy('grey_wolf', 3, makeRng(1)), 'enemy', { x: 10, y: 6 });
      const mates = Array.from({ length: pack }, (_, i) => makeUnit(makeEnemy('grey_wolf', 3, makeRng(i + 2)), 'enemy', { x: 14, y: 2 + i * 2 }));
      const party = Array.from({ length: heroes }, (_, i) => makeUnit(hero('sword', [], `H${i}`), 'player', { x: 3, y: 2 + i * 2 }));
      const battle = new Battle(openMap(20, 13), [wolf, ...mates, ...party], makeRng(1));
      battle.endPhase();
      wolf.hp = Math.round(wolf.stats.health * health);
      return wantsToFlee(battle, wolf);
    };
    // Four against one: it runs once it's hurt, not before.
    expect([0.45, 0.38, 0.1].map((h) => make(h, 4))).toEqual([false, true, true]);
    // Still a match for one: it fights on until it's nearly dead.
    expect([0.38, 0.25, 0.05].map((h) => make(h, 1))).toEqual([false, false, true]);
    // A strong pack keeps it in the fight.
    expect([make(0.2, 4), make(0.2, 4, 4)]).toEqual([true, false]);
    // It doesn't see danger coming: only its own wounds frighten it.
    const wolf = makeUnit(makeEnemy('grey_wolf', 3, makeRng(1)), 'enemy', { x: 10, y: 6 });
    const near = new Battle(openMap(20, 13), [wolf, ...[5, 6, 7].map((y) => makeUnit(hero('sword', [], `N${y}`), 'player', { x: 8, y }))], makeRng(1));
    wolf.hp = Math.round(wolf.stats.health * 0.3);
    expect(fear(near, wolf)).toBeCloseTo(0.7, 2);
  });

  it('a fleeing wolf doesn\'t Pounce back in when its run ends within reach', () => {
    const map = openMap(41, 41);
    const wolf = makeUnit(makeEnemy('grey_wolf', 3, makeRng(1)), 'enemy', { x: 20, y: 20 });
    const h = makeUnit(hero('sword'), 'player', { x: 17, y: 20 });
    const battle = new Battle(map, [wolf, h], makeRng(1));
    battle.endPhase();
    // Its run is spent (cut short) with the hero in Pounce's reach.
    battle.move(wolf, { x: 20, y: 21 });
    expect(battle.canAim(wolf, SKILLS.pounce, h)).toBe(true);
    expect(bestAction(battle, wolf)?.id).toBe('pounce'); // unhurt, it would
    wolf.hp = Math.round(wolf.stats.health * 0.05);
    expect(wantsToFlee(battle, wolf)).toBe(true);
    expect(bestAction(battle, wolf)?.id).not.toBe('pounce');
  });

  it('evil: never flees, ignores danger, and goes for the most hurt target', () => {
    const map = openMap(20, 13);
    const skel = makeUnit(makeEnemy('skeleton', 6, makeRng(1)), 'enemy', { x: 0, y: 6 }); // on the edge
    skel.character.weapon = gear('sword');
    const a = makeUnit(hero('sword', [], 'Healthy'), 'player', { x: 1, y: 6 });
    const b = makeUnit(hero('sword', [], 'Hurt'), 'player', { x: 1, y: 7 });
    for (const h of [a, b]) h.stats.health = h.hp = 5000; // neither can be killed in one blow
    const battle = new Battle(map, [skel, a, b], makeRng(1));
    battle.endPhase();
    skel.hp = Math.round(skel.stats.health * 0.05);
    b.hp = Math.round(b.stats.health * 0.45); // can't be killed in one blow, but hurt
    expect(wantsToFlee(battle, skel)).toBe(false);
    expect(caution(battle, skel)).toBe(0);
    runAiTurn(battle, skel);
    expect(skel.escaped).toBeFalsy();
    expect(skel.surrendered).toBeFalsy();
    expect(a.hp).toBe(a.stats.health);
    expect(b.hp).toBeLessThan(Math.round(b.stats.health * 0.45));
  });

  it('tribal: the whole group breaks and runs once only a third of it is left', () => {
    const map = openMap(20, 13);
    const goblins = [4, 5, 6, 7].map((y) => makeUnit(makeEnemy('goblin', 4, makeRng(y)), 'enemy', { x: 14, y }));
    const heroes = [5, 6, 7].map((y) => makeUnit(hero('sword', [], `H${y}`), 'player', { x: 3, y }));
    const battle = new Battle(map, [...goblins, ...heroes], makeRng(1));
    battle.endPhase();
    expect(tribeRouted(battle, 'enemy')).toBe(false);
    expect(wantsToFlee(battle, goblins[2])).toBe(false);
    goblins[0].alive = false;
    goblins[1].alive = false;
    expect(tribeRouted(battle, 'enemy')).toBe(false); // half gone: they hold
    goblins[3].alive = false;
    expect(tribeRouted(battle, 'enemy')).toBe(true); // 1 of 4 left: broken
    // Even an unhurt goblin runs now.
    expect(goblins[2].hp).toBe(goblins[2].stats.health);
    expect(wantsToFlee(battle, goblins[2])).toBe(true);
    const plan = planTurn(battle, goblins[2]);
    expect(plan.moveTo.x).toBeGreaterThan(goblins[2].x - 1); // away from the heroes on the left, toward the edge
  });

  it('tribal: a depleted group fights on, all of it, while its side is still strong enough', () => {
    const make = (type: string, count: number, heroes: number, extra: string[] = []) => {
      const group = Array.from({ length: count }, (_, i) => makeUnit(makeEnemy(type, 4, makeRng(i + 1)), 'enemy', { x: 14, y: 1 + i * 2 }));
      const others = extra.map((t, i) => makeUnit(makeEnemy(t, 4, makeRng(i + 1)), 'enemy', { x: 17, y: 1 + i * 2 }));
      const party = Array.from({ length: heroes }, (_, i) => makeUnit(hero('sword', [], `H${i}`), 'player', { x: 3, y: 1 + i * 2 }));
      const battle = new Battle(openMap(20, 13), [...group, ...others, ...party], makeRng(1));
      battle.endPhase();
      for (const g of group.slice(1)) g.alive = false;
      return { battle, last: group[0], party };
    };
    // One of three left, unhurt: a goblin runs from four heroes, a hill giant is still a match for them.
    expect(wantsToFlee(make('goblin', 3, 4).battle, make('goblin', 3, 4).last)).toBe(true);
    const giant = make('hill_giant', 3, 4);
    expect(tribeRouted(giant.battle, 'enemy')).toBe(false);
    expect(wantsToFlee(giant.battle, giant.last)).toBe(false);
    // Strong company counts too: the last goblin stays beside three worgs.
    expect(tribeRouted(make('goblin', 3, 4, ['worg', 'worg', 'worg']).battle, 'enemy')).toBe(false);
    // Once broken, a group runs for good, even if its foes fall.
    const routed = make('goblin', 3, 4);
    expect(tribeRouted(routed.battle, 'enemy')).toBe(true);
    for (const p of routed.party.slice(1)) p.alive = false;
    expect(tribeRouted(routed.battle, 'enemy')).toBe(true);
  });
  it('tribal: a fighter out ahead of its group waits for the others instead of charging alone', () => {
    const map = openMap(30, 13);
    const lead = makeUnit(makeEnemy('goblin', 4, makeRng(1)), 'enemy', { x: 20, y: 6 });
    const rear = makeUnit(makeEnemy('goblin', 4, makeRng(2)), 'enemy', { x: 27, y: 6 });
    const foe = makeUnit(hero('sword'), 'player', { x: 2, y: 6 });
    lead.character.weapon = gear('spear');
    const battle = new Battle(map, [lead, rear, foe], makeRng(1));
    battle.endPhase();
    const plan = planTurn(battle, lead);
    expect(dist(plan.moveTo, rear)).toBeLessThanOrEqual(dist(lead, rear));
    // A lone beast just goes.
    const wolf = makeUnit(makeEnemy('grey_wolf', 4, makeRng(1)), 'enemy', { x: 20, y: 6 });
    const wolf2 = makeUnit(makeEnemy('grey_wolf', 4, makeRng(2)), 'enemy', { x: 27, y: 6 });
    const b2 = new Battle(map, [wolf, wolf2, makeUnit(hero('sword'), 'player', { x: 2, y: 6 })], makeRng(1));
    b2.endPhase();
    expect(planTurn(b2, wolf).moveTo.x).toBeLessThan(20);
  });

  it('a badly hurt enemy that can reach the map edge flees the battle', () => {
    const rat = makeUnit(makeEnemy('giant_rat', 1, makeRng(2)), 'enemy', { x: 2, y: 3 });
    const a = makeUnit(hero(), 'player', { x: 5, y: 3 });
    const battle = new Battle(openMap(), [rat, a], makeRng(1));
    battle.endPhase();
    rat.hp = Math.round(rat.stats.health * 0.2);
    runAiTurn(battle, rat);
    expect(rat.alive).toBe(false);
    expect(rat.escaped).toBe(true);
    expect(battle.outcome()).toBe('victory');
  });

  it('healthy weak enemies keep advancing even into a crowd', () => {
    const map = openMap(20, 7);
    const rat = makeUnit(makeEnemy('giant_rat', 1, makeRng(2)), 'enemy', { x: 17, y: 3 });
    const heroes = [2, 3, 4].map((y) => makeUnit(hero('bow', [], `B${y}`), 'player', { x: 6, y }));
    const battle = new Battle(map, [rat, ...heroes], makeRng(1));
    battle.endPhase();
    runAiTurn(battle, rat);
    expect(rat.x).toBeLessThan(17);
  });

  it('a badly hurt melee unit breaks out of an engagement to flee', () => {
    const wolf = makeUnit(makeEnemy('grey_wolf', 3, makeRng(2)), 'enemy', { x: 5, y: 3 });
    const a = makeUnit(hero(), 'player', { x: 4, y: 3 });
    const friends = [1, 3, 5].map((y) => makeUnit(hero('sword', [], `F${y}`), 'player', { x: 0, y }));
    const battle = new Battle(openMap(), [a, ...friends, wolf], makeRng(1));
    battle.perform(a, 'basic_attack', { x: 5, y: 3 });
    battle.endPhase();
    expect(shouldDisengage(battle, wolf)).toBe(false); // healthy: holds on
    wolf.hp = Math.round(wolf.stats.health * 0.3);
    expect(shouldDisengage(battle, wolf)).toBe(true);
  });

  it("doesn't break away when it can't get away (Frozen or boxed in): that only gives a free attack, then it re-engages", () => {
    // A wolf: enough Health that the free hit for breaking away wouldn't kill it, and outnumbered enough to run.
    const wolf = makeUnit(makeEnemy('grey_wolf', 3, makeRng(2)), 'enemy', { x: 5, y: 3 });
    const a = makeUnit(hero(), 'player', { x: 4, y: 3 });
    const friends = [1, 3, 5].map((y) => makeUnit(hero('sword', [], `F${y}`), 'player', { x: 0, y }));
    const battle = new Battle(openMap(), [a, ...friends, wolf], makeRng(1));
    battle.perform(a, 'basic_attack', { x: 5, y: 3 });
    battle.endPhase();
    wolf.hp = Math.round(wolf.stats.health * 0.3);
    expect(wantsToFlee(battle, wolf)).toBe(true);
    expect(shouldDisengage(battle, wolf)).toBe(true);
    // Frozen: it can't move, so it stays and fights.
    wolf.statuses.push({ id: 'frozen', name: 'Frozen', debuff: true, stacks: 1, turns: 2 } as never);
    expect(shouldDisengage(battle, wolf)).toBe(false);
    const hp = wolf.hp;
    runAiTurn(battle, wolf);
    expect(wolf.hp).toBe(hp); // no opportunity attack taken
    expect(battle.opponentOf(wolf)).toBe(a);
  });

  it("doesn't break away when its best turn would stay next to its opponent anyway", () => {
    // A healthy bandit archer would rather shoot point-blank (then Kick, re-engaging) than walk off:
    // breaking away first would only hand the hero a free attack.
    for (let seed = 1; seed < 60; seed++) {
      const b = classic(makeUnit(makeEnemy('bandit', 6, makeRng(seed)), 'enemy', { x: 5, y: 3 }));
      if (!['bow', 'bow', 'spear'].includes(weaponType(b.character))) continue;
      const a = makeUnit(hero(), 'player', { x: 4, y: 3 });
      const battle = new Battle(openMap(), [a, b], makeRng(1));
      battle.perform(a, 'basic_attack', { x: 5, y: 3 });
      battle.endPhase();
      const hp = b.hp;
      const wants = shouldDisengage(battle, b);
      runAiTurn(battle, b);
      // Either it never broke away (no free hit taken), or it really got away.
      if (wants) expect(dist(a, b)).toBeGreaterThan(1.5);
      else expect(b.hp).toBe(hp);
      expect(battle.opponentOf(b) === a).toBe(!wants);
    }
  });

  it("doesn't break away when every tile it could reach is still next to its opponent", () => {
    // Heroes on every side: the slime can't walk anywhere.
    const slime = makeUnit(makeEnemy('green_slime', 3, makeRng(2)), 'enemy', { x: 5, y: 3 });
    const a = makeUnit(hero(), 'player', { x: 4, y: 3 });
    const walls = [{ x: 6, y: 3 }, { x: 5, y: 2 }, { x: 5, y: 4 }].map((at, i) => makeUnit(hero('sword', [], `W${i}`), 'player', at));
    const battle = new Battle(openMap(), [a, ...walls, slime], makeRng(1));
    battle.perform(a, 'basic_attack', { x: 5, y: 3 });
    battle.endPhase();
    slime.hp = Math.round(slime.stats.health * 0.3);
    expect(wantsToFlee(battle, slime)).toBe(true);
    expect(shouldDisengage(battle, slime)).toBe(false);
  });
});

describe('buffs (War Cry, Howl)', () => {
  const foe = (type: string, at: Point, seed = 1) => makeUnit(makeEnemy(type, ENEMIES[type].level, makeRng(seed)), 'enemy', at);
  const map = () => openMap(12, 8);

  it('a hobgoblin captain fights rather than War Cry when the cry would only rouse itself and one far-off ally', () => {
    // War Cry ends its turn, so its own Frenzy only covers its next turn: worth less than an attack now.
    const a = makeUnit(hero(), 'player', { x: 4, y: 3 });
    const captain = foe('hobgoblin_captain', { x: 5, y: 3 });
    const bandit = foe('bandit', { x: 11, y: 0 }, 8);
    const battle = new Battle(map(), [a, captain, bandit], makeRng(1));
    battle.endPhase();
    expect(bestAction(battle, captain)?.id).not.toBe('war_cry');
  });

  it('War Cry is worth it when a pack is about to charge', () => {
    const heroes = [3, 4, 5].map((y) => makeUnit(hero(), 'player', { x: 2, y }));
    const captain = foe('hobgoblin_captain', { x: 8, y: 4 });
    const pack = [3, 4, 5, 6].map((y, i) => foe('hobgoblin', { x: 7, y }, i + 1));
    const battle = new Battle(map(), [...heroes, captain, ...pack], makeRng(1));
    battle.endPhase();
    captain.cooldowns = { shield_wall: 3 }; // (1 AP, so it would come first)
    expect(bestAction(battle, captain)?.id).toBe('war_cry');
  });
});

describe('battles', () => {
  it('a move can only be undone until a teammate does something', () => {
    const make = () => setup(openMap(), [
      { c: hero(), team: 'player', at: { x: 1, y: 1 } },
      { c: hero('staff', ['arcane_pulse', 'magic_bolt']), team: 'player', at: { x: 1, y: 3 } },
      { c: hero(), team: 'enemy', at: { x: 9, y: 6 } },
    ], NO_FOG); // (fog of war has its own undo rules: see skills.test.ts)
    // An ally moving locks it in (no stepping aside to let it through, then stepping back).
    const moved = make();
    const [a, b] = moved.units;
    moved.battle.move(a, { x: 3, y: 1 });
    expect(moved.battle.canUndoMove(a)).toBe(true);
    moved.battle.move(b, { x: 1, y: 2 });
    expect(moved.battle.canUndoMove(a)).toBe(false);
    expect(() => moved.battle.undoMove(a)).toThrow();
    expect(moved.battle.canUndoMove(b)).toBe(true); // the last one to act can still take its own move back
    // So does an ally's skill (no stepping out of its area attack, then back).
    const cast = make();
    cast.battle.move(cast.units[0], { x: 3, y: 1 });
    cast.battle.perform(cast.units[1], 'magic_bolt', { x: 3, y: 1 });
    expect(cast.battle.canUndoMove(cast.units[0])).toBe(false);
    // Next turn starts fresh.
    cast.battle.endPhase();
    cast.battle.endPhase();
    cast.battle.move(cast.units[0], { x: 4, y: 1 });
    expect(cast.battle.canUndoMove(cast.units[0])).toBe(true);
  });

  it('teams alternate turns; every unit moves and acts once per turn', () => {
    const { battle, units: [a, b, e] } = setup(openMap(), [
      { c: hero(), team: 'player', at: { x: 0, y: 0 } },
      { c: hero('bow'), team: 'player', at: { x: 0, y: 2 } },
      { c: hero(), team: 'enemy', at: { x: 9, y: 6 } },
    ], NO_FOG);
    expect(battle.canAct(e)).toBe(false);
    battle.move(b, { x: 2, y: 2 });
    battle.undoMove(b);
    battle.move(a, { x: 1, y: 0 });
    battle.wait(a);
    battle.wait(b);
    expect(battle.readyUnits()).toEqual([]);
    battle.endPhase();
    expect(battle.canAct(e)).toBe(true);
    battle.endPhase();
    expect(battle.round).toBe(2);
  });

  it('AI vs AI battles always finish', () => {
    for (let seed = 0; seed < 16; seed++) {
      const rng = makeRng(seed);
      const map = generateMap(rng);
      const party = randomParty(4, 1 + (seed % 3), rng);
      const foes = generateMix(makeQuest((['D', 'C', 'B'] as const)[seed % 3], 1, rng).mix, rng, 4);
      const pd = deploymentTiles(map, 'player', party.length);
      const ed = deploymentTiles(map, 'enemy', foes.length);
      const battle = new Battle(map, [
        ...party.map((c, i) => makeUnit(c, 'player', pd[i])),
        ...foes.map((c, i) => makeUnit(c, 'enemy', ed[i])),
      ], rng);
      while (!battle.outcome() && battle.round < 150) {
        for (const u of battle.readyUnits()) {
          if (u.alive && !battle.outcome()) runAiTurn(battle, u);
        }
        if (!battle.outcome()) battle.endPhase();
      }
      expect(battle.outcome()).not.toBeNull();
    }
  }, 15000); // a long simulation

  it('movement costs: grass 4, undergrowth 6, shallow water 8 points (Movement 16)', () => {
    const map = openMap(12, 3);
    map.tiles[1][2] = 'undergrowth';
    map.tiles[1][3] = 'river';
    const { battle, units: [u] } = setup(map, [
      { c: hero(), team: 'player', at: { x: 0, y: 1 } },
      { c: hero(), team: 'enemy', at: { x: 11, y: 0 } },
    ]);
    const reach = battle.reachable(u);
    expect(reach.get('1,1')?.cost).toBe(4);
    expect(reach.get('2,1')?.cost).toBe(10); // + undergrowth 6
    expect(reach.get('1,0')?.cost).toBeCloseTo(4 * 1.414); // a diagonal step: 1.414x
    expect(reach.get('3,0')?.cost).toBeCloseTo(4 * 1.414 + 8); // diagonal, then two grass tiles
    expect(reach.has('3,1')).toBe(false); // river: 4 + 6 + 8 = 18 > 16, and no cheaper way round
    expect(battle.pathTo(reach, { x: 3, y: 0 })).toHaveLength(3);
  });

  it('units block walking and dashes, friend or foe; leaps fly over them', () => {
    const { battle, units: [v, , , wolf] } = setup(openMap(10, 1), [
      { c: hero('sword', ['charge']), team: 'player', at: { x: 0, y: 0 } },
      { c: hero(), team: 'player', at: { x: 1, y: 0 } },
      { c: hero(), team: 'enemy', at: { x: 4, y: 0 } },
      { c: makeEnemy('grey_wolf', 1, makeRng(3)), team: 'enemy', at: { x: 5, y: 0 } },
    ]);
    expect([...battle.reachable(v).keys()]).toEqual(['0,0']); // the ally in the way can't be walked through
    expect(battle.chargeDestination(v, { x: 4, y: 0 }, v, SKILLS.charge)).toBeNull(); // nor dashed through
    battle.endPhase();
    expect([...battle.reachable(wolf).keys()].sort()).toEqual(['5,0', '6,0', '7,0', '8,0', '9,0']); // its friend blocks the way west
    battle.perform(wolf, 'pounce', { x: 1, y: 0 }); // but a leap flies over it
    expect(wolf).toMatchObject({ x: 2, y: 0 });
  });

  it('movement is fractional and rounds up the Movement left for a step (3.5 left allows a 4-cost step)', () => {
    const { battle, units: [u] } = setup(openMap(12, 5), [
      { c: hero(), team: 'player', at: { x: 0, y: 2 } },
      { c: hero(), team: 'enemy', at: { x: 11, y: 0 } },
    ]);
    u.stats.movement = 15.5;
    expect(battle.stat(u, 'movement')).toBe(15.5);
    let reach = battle.reachable(u);
    expect(reach.get('4,2')?.cost).toBe(16); // 12 spent, 3.5 left: the 4th step still fits
    expect(reach.has('5,2')).toBe(false);
    // Two diagonals (11.3) leave 4.2, rounded up to 5: one more grass step, not a diagonal (5.66).
    u.stats.movement = 16;
    reach = battle.reachable(u);
    expect(reach.get('3,4')?.cost).toBeCloseTo(2 * 4 * 1.414 + 4);
    expect(reach.has('4,4')).toBe(false);
    expect(reach.has('4,3')).toBe(false); // 3 grass (12) leaves 4: not enough for a diagonal (5.66)
  });

  it("diagonal steps can't cut the corner of rock or an enemy", () => {
    const map = openMap(8, 5);
    map.tiles[1][1] = 'rock';
    const { battle, units: [u] } = setup(map, [
      { c: hero(), team: 'player', at: { x: 1, y: 2 } },
      { c: hero(), team: 'enemy', at: { x: 2, y: 3 } },
    ]);
    const reach = battle.reachable(u);
    expect(reach.get('2,1')?.cost).toBe(8); // not diagonally past the rock: right, then up
    expect(reach.get('3,2')?.cost).toBe(8);
    expect(reach.get('1,3')?.cost).toBe(4);
    expect(reach.get('2,4')?.cost).toBeGreaterThan(4 * 1.414 * 2 - 0.01); // not squeezing past the enemy at 2,3
  });

  it('maps can face any side: the party deploys on its entry side and the enemy across from it', () => {
    for (const entry of SIDES) {
      for (let seed = 0; seed < 10; seed++) {
        const map = generateMap(makeRng(seed), 18, 18, entry);
        expect(map.entry).toBe(entry);
        expect(teamSide(map, 'enemy')).toBe(OPPOSITE[entry]);
        const party = deploymentTiles(map, 'player', 5);
        const foes = deploymentTiles(map, 'enemy', 8);
        expect(party).toHaveLength(5);
        expect(foes).toHaveLength(8);
        for (const p of [...party, ...foes]) expect(passable(map, p.x, p.y)).toBe(true);
        // Within 3 tiles of their own edge.
        const depth = (p: Point, side: string) => (side === 'W' ? p.x : side === 'E' ? 17 - p.x : side === 'N' ? p.y : 17 - p.y);
        expect(party.every((p) => depth(p, entry) <= 2)).toBe(true);
        expect(foes.every((p) => depth(p, OPPOSITE[entry]) <= 2)).toBe(true);
      }
    }
  });

  it('a map turned to face another side is the west-facing layout rotated', () => {
    const west = generateMap(makeRng(7), 18, 12, 'W');
    const north = generateMap(makeRng(7), 12, 18, 'N');
    // North-facing: x runs along the party's edge, y away from it (west-facing: the other way round).
    for (let d = 0; d < 18; d++) for (let l = 0; l < 12; l++) expect(north.tiles[d][l]).toBe(west.tiles[l][d]);
  });

  it('generated maps use the configured size and keep deployment zones open', () => {
    for (let seed = 0; seed < 30; seed++) {
      const map = generateMap(makeRng(seed));
      expect([map.width, map.height]).toEqual([STAT_CONFIG.map.width, STAT_CONFIG.map.height]);
      for (const p of deploymentTiles(map, 'enemy', 6)) expect(passable(map, p.x, p.y)).toBe(true);
    }
  });
});

describe('resist', () => {
  it('uses the Defense curve: 50 = 33%, 100 = 50%, 0 or less = never', () => {
    expect(STAT_CONFIG.base.resist).toBe(0);
    expect(STAT_CONFIG.growthPerLevel.resist).toBe(10);
    expect(resistChance(50)).toBeCloseTo(1 / 3);
    expect(resistChance(100)).toBe(0.5);
    expect(resistChance(0)).toBe(0);
    expect(resistChance(-20)).toBe(0);
    expect(deriveStats(hero()).resist).toBe(0); // level 1: never resists
    expect(deriveStats(tank()).resist).toBe(50); // level 6: 33%
  });

  it('debuffs are sometimes shrugged off (a resist event, no status); buffs and damage are not', () => {
    const a = makeUnit(hero('staff', ['fireball']), 'player', { x: 1, y: 3 });
    const e = makeUnit(hero(), 'enemy', { x: 4, y: 3 });
    const battle = new Battle(openMap(), [a, e], makeRng(5));
    e.stats.resist = 100000; // ~100%
    const events = battle.perform(a, 'fireball', { x: 4, y: 3 });
    expect(events.some((ev) => ev.type === 'damage')).toBe(true);
    expect(events).toContainEqual(expect.objectContaining({ type: 'resist', name: 'Burn', chance: 100 }));
    expect(e.statuses).toHaveLength(0);
    expect(battle.resistChance(e)).toBe(100);
  });

  it('resists about as often as the chance says', () => {
    let resisted = 0;
    const n = 3000;
    for (let i = 0; i < n; i++) {
      const a = makeUnit(hero('staff', ['fireball']), 'player', { x: 1, y: 3 });
      const e = makeUnit(tank(), 'enemy', { x: 4, y: 3 }); // Resist 50: 33%
      e.hp = 1e9;
      const battle = new Battle(openMap(), [a, e], makeRng(i + 1));
      if (battle.perform(a, 'fireball', { x: 4, y: 3 }).some((ev) => ev.type === 'resist')) resisted += 1;
    }
    expect(resisted / n).toBeCloseTo(1 / 3, 1);
  });
});

describe('enemy threat (click an enemy in battle)', () => {
  it("shows a rat's move tiles and where its bite reaches from them", () => {
    const rat = makeUnit(makeEnemy('giant_rat', 1, makeRng(1)), 'enemy', { x: 9, y: 6 });
    const hero1 = makeUnit(hero('bow'), 'player', { x: 1, y: 1 });
    const battle = new Battle(openMap(18, 13), [hero1, rat], makeRng(1));
    const t = battle.threat(rat);
    const has = (list: Point[], x: number, y: number) => list.some((p) => p.x === x && p.y === y);
    // Movement 20 on grass (cost 4) = 5 tiles; Gnaw reaches 1.5 (diagonals included).
    expect(t.skill?.id).toBe('gnaw');
    expect(has(t.move, 14, 6)).toBe(true);
    expect(has(t.move, 15, 6)).toBe(false);
    expect(has(t.attack, 15, 6)).toBe(true);
    expect(has(t.attack, 15, 7)).toBe(true);
    expect(has(t.attack, 16, 6)).toBe(false);
  });

  it('uses the longest-ranged hostile skill that is ready next turn', () => {
    const wolf = makeUnit(makeEnemy('grey_wolf', 3, makeRng(1)), 'enemy', { x: 9, y: 6 });
    const battle = new Battle(openMap(18, 13), [makeUnit(hero(), 'player', { x: 1, y: 1 }), wolf], makeRng(1));
    expect(battle.threat(wolf).skill?.id).toBe('pounce');
    // Pounce used last enemy turn (cooldown 2 + 1): still 2 turns away on the player's turn -> not ready.
    wolf.cooldowns.pounce = 3;
    expect(battle.threat(wolf).skill?.id).toBe('bite');
    // One turn left: it ticks down at the start of the wolf's turn, so it's ready.
    wolf.cooldowns.pounce = 1;
    expect(battle.threat(wolf).skill?.id).toBe('pounce');
  });

  it('an engaged enemy only circles its opponent', () => {
    const rat = makeUnit(makeEnemy('giant_rat', 1, makeRng(1)), 'enemy', { x: 5, y: 3 });
    const h = makeUnit(hero(), 'player', { x: 4, y: 3 });
    const battle = new Battle(openMap(), [h, rat], makeRng(1));
    rat.engagedWith = h.uid;
    h.engagedWith = rat.uid;
    expect(battle.threat(rat).move.every((p) => dist(p, h) < 1.5 && dist(p, h) > 0)).toBe(true);
    expect(battle.threat(rat).move.length).toBeGreaterThan(1);
  });
});

describe('skill points and the Body tab', () => {
  it('a skill point every level: 2 at level 1, +1 per level', () => {
    expect([1, 2, 3, 6, 10, 25, 26, 40].map(skillPointsForLevel)).toEqual([2, 3, 4, 7, 11, 26, 26, 26]);
  });

  it('each Body point adds 2x the base growth, before weapon multipliers and regardless of talent', () => {
    const c = createCharacter('B', '#3d7be0', 'sword', undefined, { health: 'S', mana: 'F' }, '');
    c.body = { health: 2, mana: 1 };
    expect(bodyGain('health')).toBe(100);
    expect([bodyGain('mana'), bodyGain('pAtk'), bodyGain('mAtk')]).toEqual([40, 20, 20]);
    expect(bodyStats()).toEqual(['health', 'mana', 'pAtk', 'mAtk']); // Armor and Resist can't be trained
    // Level 1: 500 + 2 x 100, 200 + 40.
    expect(deriveStats(c)).toMatchObject({ health: 700, mana: 240 });
    expect(pointsUsed(c)).toBe(3);
    expect(freePoints(c)).toBe(-1); // level 1 has 2 points
    sanitizeLoadout(c);
    expect(freePoints(c)).toBe(0);
    expect(bodyPointsOf(c)).toBe(2);
  });

  it('saves keep Body points and reject over-spending', () => {
    const c = createCharacter('Main', '#3d7be0', 'bow');
    c.level = 4;
    c.skillIds = ['fireball'];
    c.body = { pAtk: 2, mana: 1 };
    const state = newCampaign(c, 'Testers', makeRng(2));
    const r = parseSave(serializeSave(state));
    expect(r.ok && r.state.party[0].body).toEqual({ pAtk: 2, mana: 1 });
    const file = JSON.parse(serializeSave(state));
    file.party[0].body.pAtk = 5;
    const bad = parseSave(JSON.stringify(file));
    expect(!bad.ok && bad.error).toMatch(/skill points/);
    file.party[0].body = { luck: 1 };
    const bad2 = parseSave(JSON.stringify(file));
    expect(!bad2.ok && bad2.error).toMatch(/body.luck/);
    // Points and talents in stats that have none are dropped (the points are free again).
    file.party[0].body = { pAtk: 1, defense: 1 };
    file.party[0].talents = { health: 'A', resist: 'S' };
    const old = parseSave(JSON.stringify(file));
    expect(old.ok && [old.state.party[0].body, old.state.party[0].talents]).toEqual([{ pAtk: 1 }, { health: 'A' }]);
  });

  it('Body ranks per stat are capped at level / 3, rounded up', () => {
    expect([1, 2, 3, 4, 6, 7, 10].map(maxBodyRank)).toEqual([1, 1, 1, 2, 2, 3, 4]);
    const c = createCharacter('B', '#3d7be0', 'sword');
    c.level = 4;
    c.body = { health: 4 };
    sanitizeLoadout(c);
    expect(c.body).toEqual({ health: 2 });
    // Saves with ranks over the cap get the extra points back.
    const state = newCampaign(c, 'Testers', makeRng(2));
    const file = JSON.parse(serializeSave(state));
    file.party[0].body = { health: 4 };
    const r = parseSave(JSON.stringify(file));
    expect(r.ok && r.state.party[0].body).toEqual({ health: 2 });
    for (let s = 1; s < 30; s++) {
      const a = randomAdventurer(1 + (s % 9), makeRng(s));
      for (const n of Object.values(a.body ?? {})) expect(n).toBeLessThanOrEqual(maxBodyRank(a.level));
    }
  });

  it('random adventurers spend all their points', () => {
    for (let s = 1; s < 20; s++) {
      const a = randomAdventurer(6, makeRng(s));
      expect(pointsUsed(a)).toBe(7);
    }
  });
});

describe('action points, mana and Dash', () => {
  const skill = (id: string, patch: Partial<SkillDef>) => ({ ...SKILLS[id], ...patch });

  it('3 AP a turn: moving uses the movement AP, an attack the other two; an attack first leaves one AP but no move', () => {
    const { battle, units: [a] } = setup(openMap(), [
      { c: hero('bow'), team: 'player', at: { x: 1, y: 1 } },
      { c: hero(), team: 'enemy', at: { x: 5, y: 1 } },
    ]);
    expect(a).toMatchObject({ ap: 3, moved: false });
    battle.move(a, { x: 2, y: 1 });
    expect(a).toMatchObject({ ap: 2, moved: true, acted: false });
    expect(battle.canMove(a)).toBe(false);
    battle.perform(a, 'bow_attack', { x: 5, y: 1 });
    expect(a.ap).toBe(0);
    expect(battle.canDoMore(a)).toBe(false);
    battle.endPhase();
    battle.endPhase();
    expect(a).toMatchObject({ ap: 3, moved: false, acted: false });
    battle.perform(a, 'bow_attack', { x: 5, y: 1 });
    expect(a).toMatchObject({ ap: 1, moved: true, acted: false }); // the movement AP went first
    expect(battle.canMove(a)).toBe(false);
    expect(battle.canDash(a)).toBe(false); // nor the 2 AP for a Dash
  });

  it('1 AP uses the movement AP first; 3 AP uses everything, so it cannot follow a move; free actions always work', () => {
    const { battle, units: [a] } = setup(openMap(), [
      { c: hero('bow', ['pocket_sand']), team: 'player', at: { x: 1, y: 1 } },
      { c: hero(), team: 'enemy', at: { x: 2, y: 1 } },
    ]);
    const original = { ...SKILLS.bow_attack };
    try {
      Object.assign(SKILLS.bow_attack, skill('bow_attack', { ap: 1, cooldown: 0 }));
      battle.perform(a, 'bow_attack', { x: 2, y: 1 });
      expect(a).toMatchObject({ ap: 2, moved: true, acted: false }); // the movement AP went first
      expect(battle.canMove(a)).toBe(false);
      battle.perform(a, 'bow_attack', { x: 2, y: 1 });
      battle.perform(a, 'bow_attack', { x: 2, y: 1 });
      expect(a).toMatchObject({ ap: 0, acted: false });
      expect(battle.canUseSkill(a, 'bow_attack')).toBe(false);
      expect(battle.canUseSkill(a, 'pocket_sand')).toBe(true); // still a free action
      battle.endPhase();
      battle.endPhase();
      Object.assign(SKILLS.bow_attack, skill('bow_attack', { ap: 3 }));
      battle.move(a, { x: 1, y: 2 });
      expect(battle.canUseSkill(a, 'bow_attack')).toBe(false); // needs all three AP
      battle.undoMove(a);
      expect(a.ap).toBe(3);
      battle.perform(a, 'bow_attack', { x: 2, y: 1 });
      expect(a).toMatchObject({ ap: 0, acted: false });
      expect(battle.canUseSkill(a, 'pocket_sand')).toBe(true);
    } finally {
      Object.assign(SKILLS.bow_attack, original);
    }
  });

  it('skills cost mana; without enough mana they are unusable', () => {
    expect(SKILLS.arcane_pulse.mana).toBe(40);
    expect(SKILLS.kick).toMatchObject({ mana: 15, ap: 1 });
    const { battle, units: [a] } = setup(openMap(), [
      { c: hero('staff', ['arcane_bolt']), team: 'player', at: { x: 1, y: 1 } },
      { c: hero(), team: 'enemy', at: { x: 4, y: 1 } },
    ]);
    expect(a.mp).toBe(200);
    battle.perform(a, 'arcane_bolt', { x: 4, y: 1 });
    expect(a.mp).toBe(170);
    battle.endPhase();
    battle.endPhase();
    a.mp = 29;
    expect(battle.canUseSkill(a, 'arcane_bolt')).toBe(false);
    expect(() => battle.perform(a, 'arcane_bolt', { x: 4, y: 1 })).toThrow(/mana/);
  });

  it('Dash: a second move for 2 AP, no mana and no cooldown, once the movement AP is spent', () => {
    const { battle, units: [a] } = setup(openMap(18, 13), [
      { c: hero('bow'), team: 'player', at: { x: 1, y: 1 } },
      { c: hero(), team: 'enemy', at: { x: 16, y: 11 } },
    ]);
    expect(battle.skillIds(a)).toContain('dash');
    expect(battle.canUseSkill(a, 'dash')).toBe(false); // regular move first
    battle.move(a, { x: 5, y: 1 });
    expect(battle.canUseSkill(a, 'dash')).toBe(true);
    expect(battle.canTarget(a, SKILLS.dash, { x: 9, y: 1 })).toBe(true);
    expect(battle.canTarget(a, SKILLS.dash, { x: 10, y: 1 })).toBe(false); // Movement 16 = 4 tiles
    battle.dash(a, { x: 9, y: 1 });
    expect(a).toMatchObject({ x: 9, y: 1, ap: 0, mp: a.stats.mana, acted: false });
    battle.endPhase();
    battle.endPhase();
    battle.move(a, { x: 9, y: 2 });
    expect(battle.canDash(a)).toBe(true); // every turn
    // After a skill for 1 AP (the movement AP goes first), the other two still walk.
    battle.endPhase();
    battle.endPhase();
    Object.assign(a, { ap: 2, moved: true });
    expect(battle.canDash(a)).toBe(true);
    a.ap = 1;
    expect(battle.canDash(a)).toBe(false);
  });

  it('a double move: tiles past one move are reached by a move and then a Dash; the way there, and both undone at once', () => {
    const { battle, units: [a] } = setup(openMap(18, 13), [
      { c: hero('bow'), team: 'player', at: { x: 1, y: 1 } },
      { c: hero(), team: 'enemy', at: { x: 16, y: 11 } },
    ]);
    const reach = battle.reachable(a);
    const far = battle.dashReach(a);
    for (const k of far.keys()) expect(reach.has(k)).toBe(false);
    expect(reach.has('5,1') && far.has('6,1') && far.has('9,1')).toBe(true);
    expect(far.has('10,1')).toBe(false); // two moves of 4 tiles
    const d = far.get('9,1')!;
    expect(d.path).toHaveLength(8);
    expect(d.path.at(-1)).toEqual({ x: 9, y: 1 });
    expect(reach.has(`${d.via!.x},${d.via!.y}`)).toBe(true);
    battle.move(a, d.via!);
    // Now only the Dash is left: one move from here.
    expect(battle.dashReach(a).get('9,1')!.via).toBeUndefined();
    battle.dash(a, { x: 9, y: 1 });
    expect(a).toMatchObject({ x: 9, y: 1, ap: 0, undoBlock: 'scouted' }); // (that far, it sees too much new ground to take back)
    Object.assign(a, { locked: false, undoBlock: undefined });
    expect(battle.canUndoMove(a)).toBe(true);
    battle.undoMove(a);
    expect(a).toMatchObject({ x: 1, y: 1, ap: 3, moved: false, walked: false });
    // Not with an AP gone, while engaged, or Pinned.
    a.ap = 2;
    expect(battle.dashReach(a).size).toBe(0);
  });

  it('enemies Dash too: on toward a party out of reach, but not into the first blow of one they can get at next turn', () => {
    const run = (x: number) => {
      const { battle, units: [, e] } = setup(openMap(30, 9), [
        { c: hero('sword'), team: 'player', at: { x: 1, y: 4 } },
        { c: hero('sword', [], 'E'), team: 'enemy', at: { x, y: 4 } },
      ]);
      battle.endPhase();
      const steps = [];
      for (const s of aiTurn(battle, e)) {
        steps.push(s.do);
        takeStep(battle, e, s);
      }
      return { steps, walked: x - e.x };
    };
    const far = run(25);
    expect(far.steps).toEqual(['move', 'dash']);
    expect(far.walked).toBeGreaterThan(6);
    const near = run(11); // 10 tiles off: after one move (4) it can strike next turn
    expect(near.steps).not.toContain('dash');
    expect(run(5).steps).toContain('use');
  });
});

describe('skill bar', () => {
  it('defaults to basic attack, Overwatch, then the rest (no Dash: it is picked on the map); padded to pages of 10', () => {
    const c = hero('bow', ['kick', 'execute']);
    expect(skillBarLayout(c).slice(0, 6)).toEqual(['bow_attack', 'overwatch', 'switch_mode', 'kick', 'execute', null]);
    expect(skillBarLayout(c)).toHaveLength(10);
  });

  it('keeps the player layout; lost skills leave a gap and new ones go after the last used slot', () => {
    const c = hero('bow', ['kick']);
    swapBarSlots(c, 0, 7); // basic attack to slot 8
    expect(skillBarLayout(c)[7]).toBe('bow_attack');
    expect(skillBarLayout(c)[0]).toBeNull();
    c.level = 3;
    c.skillIds = ['execute']; // Kick unlearned, Execute learned
    const bar = skillBarLayout(c);
    expect(bar.indexOf('kick')).toBe(-1);
    expect(bar.indexOf('execute')).toBe(8); // after the last used slot (8)
    expect(bar.filter(Boolean)).toHaveLength(4);
  });

  it('more than 10 skills (or a drop past page 1) adds pages', () => {
    const c = hero('staff', ['magic_bolt', 'arcane_bolt', 'arcane_pulse', 'arcane_shift', 'fireball', 'freeze', 'heal', 'cleanse', 'ignite']);
    c.level = 7;
    expect(skillBarLayout(c)).toHaveLength(20); // 1 weapon + 9 tree + 1 basic = 11
    const d = hero('bow');
    swapBarSlots(d, 1, 23);
    expect(skillBarLayout(d)).toHaveLength(30);
    expect(skillBarLayout(d)[23]).toBe('overwatch');
  });

  it('the layout is saved; unknown skills in a save become empty slots', () => {
    const c = createCharacter('Main', '#3d7be0', 'bow');
    swapBarSlots(c, 0, 4);
    const file = JSON.parse(serializeSave(newCampaign(c, 'Testers', makeRng(2))));
    expect(file.party[0].skillBar[4]).toBe('bow_attack');
    file.party[0].skillBar[1] = 'old_skill';
    const r = parseSave(JSON.stringify(file));
    expect(r.ok && r.state.party[0].skillBar![1]).toBeNull();
    expect(r.ok && skillBarLayout(r.state.party[0])[4]).toBe('bow_attack');
  });
});

describe('skill-sheet systems: level locks, Disengage and the new skills', () => {
  it('tree skills can need a minimum level: locked picks are dropped, NPCs only pick unlocked ones', () => {
    const c = hero('sword', ['kick', 'engage']);
    expect(isUnlocked(c, 'kick')).toBe(true);
    expect(isUnlocked(c, 'engage')).toBe(false); // level 3
    sanitizeLoadout(c);
    expect(c.skillIds).toEqual(['kick']);
    const c3 = hero('sword', ['kick', 'engage']);
    c3.level = 3;
    sanitizeLoadout(c3);
    expect(c3.skillIds).toEqual(['kick', 'engage']);
    for (let seed = 0; seed < 30; seed++) {
      for (const s of randomAdventurer(1, makeRng(seed)).skillIds) expect(SKILLS[s].level).toBe(1);
    }
  });

  it('saves with a skill above the character level load with that skill unlearned', () => {
    const state = newCampaign(hero('staff', ['ignite', 'fireball', 'arcane_pulse'], 'Main'), 'Testers', makeRng(5));
    const parsed = parseSave(serializeSave(state));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.state.party[0].skillIds).toEqual(['ignite']); // Fireball and Arcane Pulse need level 3
  });

  it('Engage locks onto an enemy without hitting it, for 1 AP', () => {
    const { battle, units: [a, e] } = setup(openMap(), [
      { c: hero('sword', ['engage']), team: 'player', at: { x: 3, y: 3 } },
      { c: hero('bow'), team: 'enemy', at: { x: 4, y: 4 } },
    ]);
    const events = battle.perform(a, 'engage', { x: 4, y: 4 });
    expect(events.some((ev) => ev.type === 'damage')).toBe(false);
    expect(a.engagedWith).toBe(e.uid);
    expect(e.engagedWith).toBe(a.uid);
    expect(a.acted).toBe(false);
    expect(a.mp).toBe(a.stats.mana - 15);
  });

  it('Disengage skills work while engaged, on anyone, and end the engagement with no free attack', () => {
    const { battle, units: [a, e] } = setup(openMap(), [
      { c: hero('staff', ['arcane_shift']), team: 'player', at: { x: 3, y: 3 } },
      { c: hero('sword'), team: 'enemy', at: { x: 4, y: 3 } },
    ]);
    a.engagedWith = e.uid;
    e.engagedWith = a.uid;
    expect(battle.canTarget(a, SKILLS.arcane_shift, { x: 2, y: 2 })).toBe(true);
    const hp = a.hp;
    const events = battle.perform(a, 'arcane_shift', { x: 2, y: 2 });
    expect(events).toContainEqual(expect.objectContaining({ type: 'disengage', reason: 'escaped' }));
    expect(events.some((ev) => ev.type === 'damage' && ev.cause === 'opportunity')).toBe(false);
    expect(a.hp).toBe(hp);
    expect(a.engagedWith).toBeNull();
    expect(e.engagedWith).toBeNull();
  });

  it("Arcane Pulse on an engaged enemy that it can't push (rock or unit behind it) keeps the engagement, with no free hit", () => {
    const pulse = (behind: 'rock' | 'unit' | 'one tile') => {
      const map = openMap();
      if (behind === 'rock') map.tiles[4][4] = 'rock';
      if (behind === 'one tile') map.tiles[5][4] = 'rock';
      const a = makeUnit(hero('staff', ['arcane_pulse']), 'player', { x: 4, y: 2 });
      const k = makeUnit(hero('sword', [], 'K'), 'player', { x: 3, y: 3 });
      const e = makeUnit(hero('sword'), 'enemy', { x: 4, y: 3 });
      const units = [a, k, e];
      if (behind === 'unit') units.push(makeUnit(hero('bow', [], 'B'), 'enemy', { x: 4, y: 4 }));
      const battle = new Battle(map, units, makeRng(1));
      k.engagedWith = e.uid;
      e.engagedWith = k.uid;
      const events = battle.perform(a, 'arcane_pulse', { x: 4, y: 3 });
      return { k, e, events };
    };
    for (const behind of ['rock', 'unit'] as const) {
      const { k, e, events } = pulse(behind);
      expect(e, behind).toMatchObject({ x: 4, y: 3 });
      expect(k.engagedWith, behind).toBe(e.uid);
      expect(e.engagedWith, behind).toBe(k.uid);
      expect(events.some((ev) => ev.type === 'disengage'), behind).toBe(false);
      expect(events.some((ev) => ev.type === 'damage' && ev.cause === 'opportunity'), behind).toBe(false);
    }
    // Pushed only 1 of its 2 tiles: it still moved, so the engagement breaks (with the free hit from its opponent).
    const { k, e, events } = pulse('one tile');
    expect(e).toMatchObject({ x: 4, y: 4 });
    expect(k.engagedWith).toBeNull();
    expect(events).toContainEqual(expect.objectContaining({ type: 'damage', cause: 'opportunity', source: k.uid, target: e.uid }));
  });

  it('engaged, only Melee attacks or the weapon: Kick, the basic attack and Double Strike yes; spells and bow shots no; buffs and Disengage skills still work', () => {
    const { battle, units: [a, e] } = setup(openMap(), [
      { c: hero('bow', ['kick', 'double_strike', 'arcane_bolt', 'arcane_shift', 'tough_it_out', 'arcane_weapon']), team: 'player', at: { x: 3, y: 3 } },
      { c: hero('sword'), team: 'enemy', at: { x: 4, y: 3 } },
    ]);
    a.engagedWith = e.uid;
    e.engagedWith = a.uid;
    for (const id of ['kick', 'double_strike', 'bow_attack']) expect(battle.canTarget(a, SKILLS[id], e), id).toBe(true);
    expect(battle.skillFor(a, SKILLS.bow_attack).id).toBe('bow_strike'); // engaged, the bow fights in Melee mode
    expect(battle.engagementBlock(a, SKILLS.arcane_bolt, e)).toMatch(/only Melee attacks/);
    for (const id of ['tough_it_out', 'arcane_weapon']) expect(battle.engagementBlock(a, SKILLS[id], a), id).toBeNull();
    expect(battle.engagementBlock(a, SKILLS.arcane_shift, { x: 1, y: 3 })).toBeNull();
  });

  it('Arcane Pulse is Melee, not a disengage: engaged, it only hits the opponent, and the push gives the caster a free hit', () => {
    const { battle, units: [a, e, f] } = setup(openMap(), [
      { c: hero('staff', ['arcane_pulse']), team: 'player', at: { x: 3, y: 3 } },
      { c: hero('sword'), team: 'enemy', at: { x: 4, y: 3 } },
      { c: hero('bow'), team: 'enemy', at: { x: 2, y: 3 } },
    ]);
    a.engagedWith = e.uid;
    e.engagedWith = a.uid;
    expect(battle.canTarget(a, SKILLS.arcane_pulse, { x: 2, y: 3 })).toBe(false); // not the opponent
    expect(battle.canTarget(a, SKILLS.arcane_pulse, { x: 4, y: 3 })).toBe(true);
    const hp = a.hp;
    const events = battle.perform(a, 'arcane_pulse', { x: 4, y: 3 });
    expect(events.some((ev) => ev.type === 'disengage' && ev.reason === 'escaped')).toBe(false);
    expect(events).toContainEqual(expect.objectContaining({ type: 'disengage', reason: 'displaced', source: e.uid, target: a.uid }));
    // The pushed opponent takes the caster's free basic attack; the caster takes none.
    expect(events).toContainEqual(expect.objectContaining({ type: 'damage', cause: 'opportunity', source: a.uid, target: e.uid }));
    expect(a.hp).toBe(hp);
    expect(e).toMatchObject({ x: 6, y: 3 });
    expect(a.engagedWith).toBeNull();
    expect(e.engagedWith).toBeNull();
    expect(f).toMatchObject({ x: 2, y: 3 });
  });

  it('Pocket Sand blinds an adjacent enemy (Melee): -30% P.Atk and M.Atk through the enemy turn', () => {
    const map = openMap();
    const a = makeUnit(hero('sword', ['pocket_sand']), 'player', { x: 3, y: 3 });
    const e = makeUnit(hero('bow'), 'enemy', { x: 4, y: 3 });
    const battle = new Battle(map, [a, e], () => 0.99); // never resisted
    const before = battle.stat(e, 'pAtk');
    expect(battle.canTarget(a, SKILLS.pocket_sand, { x: 5, y: 3 })).toBe(false); // range 1.5
    expect(hasTag(SKILLS.pocket_sand, 'melee')).toBe(true);
    battle.perform(a, 'pocket_sand', { x: 4, y: 3 });
    expect(battle.stat(e, 'pAtk')).toBe(Math.round(before * 0.7));
    expect(a.acted).toBe(false); // 1 AP
    battle.endPhase(); // enemy turn: still blinded
    expect(battle.stat(e, 'pAtk')).toBe(Math.round(before * 0.7));
    battle.endPhase(); // the enemy's turn ended: gone
    expect(battle.stat(e, 'pAtk')).toBe(before);
  });

  it('Shadow Step slips out of an engagement and Stealths you until your next turn', () => {
    const { battle, units: [a, e, archer] } = setup(openMap(), [
      { c: hero('sword', ['shadow_step']), team: 'player', at: { x: 3, y: 3 } },
      { c: hero('sword'), team: 'enemy', at: { x: 4, y: 3 } },
      { c: hero('bow'), team: 'enemy', at: { x: 8, y: 3 } },
    ]);
    a.engagedWith = e.uid;
    e.engagedWith = a.uid;
    expect(battle.canTarget(a, SKILLS.shadow_step, { x: 1, y: 3 })).toBe(false); // 2 tiles: too far
    const events = battle.perform(a, 'shadow_step', { x: 2, y: 2 });
    expect(events.some((ev) => ev.type === 'damage')).toBe(false);
    expect(a).toMatchObject({ x: 2, y: 2, engagedWith: null, acted: false });
    expect(battle.isStealthed(a)).toBe(true);
    battle.endPhase();
    expect(battle.targetsOf(archer, SKILLS.bow_attack, { x: 2, y: 2 })).toEqual([]);
    battle.endPhase();
    expect(battle.isStealthed(a)).toBe(false);
  });

  it('attacking ends Stealth early', () => {
    const { battle, units: [a] } = setup(openMap(), [
      { c: hero('sword', ['shadow_step']), team: 'player', at: { x: 3, y: 3 } },
      { c: hero('bow'), team: 'enemy', at: { x: 5, y: 3 } },
    ]);
    battle.perform(a, 'shadow_step', { x: 4, y: 3 });
    expect(battle.isStealthed(a)).toBe(true);
    battle.perform(a, 'basic_attack', { x: 5, y: 3 });
    expect(battle.isStealthed(a)).toBe(false);
  });

  it('Flicker Strike teleports next to an enemy up to 2 tiles away and strikes for 40% (1 AP, no engage)', () => {
    const { battle, units: [a, e] } = setup(openMap(), [
      { c: hero('sword', ['flicker_strike']), team: 'player', at: { x: 2, y: 3 } },
      { c: hero('bow'), team: 'enemy', at: { x: 4, y: 3 } },
      { c: hero('bow'), team: 'enemy', at: { x: 5, y: 1 } },
    ]);
    expect(battle.canTarget(a, SKILLS.flicker_strike, { x: 5, y: 1 })).toBe(false); // 3.6 tiles
    expect(battle.canTarget(a, SKILLS.flicker_strike, { x: 3, y: 1 })).toBe(false); // nobody there
    const events = battle.perform(a, 'flicker_strike', { x: 4, y: 3 });
    expect(events).toContainEqual(expect.objectContaining({ type: 'move', kind: 'teleport' }));
    expect(a).toMatchObject({ x: 3, y: 3 });
    expect(e.hp).toBe(500 - 40);
    expect(a.engagedWith).toBeNull();
    expect(a).toMatchObject({ ap: 2, acted: false });
  });

  it('Life-Risking Strike: 250% P.Atk with no Defense until your next turn; costs you if the target survives', () => {
    const { battle, units: [a, e] } = setup(openMap(), [
      { c: (() => { const c = tank('A'); c.skillIds = ['life_risking_strike']; return c; })(), team: 'player', at: { x: 3, y: 3 } },
      { c: tank('E'), team: 'enemy', at: { x: 4, y: 3 } },
    ]);
    battle.perform(a, 'life_risking_strike', { x: 4, y: 3 });
    expect(e.hp).toBe(750 - 272); // 250% of 150 P.Atk x 100/(100 + 63 x 60%): +40% P.Pen
    expect(battle.stat(a, 'defense')).toBe(0);
    expect(a.hp).toBe(750 - 150); // 100% of own P.Atk, no Defense
    battle.endPhase();
    battle.endPhase();
    expect(battle.stat(a, 'defense')).toBe(63);

    const kill = setup(openMap(), [
      { c: hero('sword', ['life_risking_strike']), team: 'player', at: { x: 3, y: 3 } },
      { c: hero('bow'), team: 'enemy', at: { x: 4, y: 3 } },
    ]);
    kill.units[1].hp = 50;
    kill.battle.perform(kill.units[0], 'life_risking_strike', { x: 4, y: 3 });
    expect(kill.units[1].alive).toBe(false);
    expect(kill.units[0].hp).toBe(500);
  });
});

describe('bow modes and damage types', () => {
  it('Switch Mode cycles the bow Direct -> Indirect -> Melee for free; the basic attack follows', () => {
    const map = openMap(14, 7);
    const { battle, units: [a, e] } = setup(map, [
      { c: hero('bow'), team: 'player', at: { x: 1, y: 3 } },
      { c: hero('sword'), team: 'enemy', at: { x: 7, y: 3 } },
    ]);
    expect(battle.modeName(a)).toBe('Direct');
    expect(battle.skillRange(a, SKILLS.bow_attack)).toBe(5);
    expect(battle.canTarget(a, SKILLS.bow_attack, { x: 7, y: 3 })).toBe(false); // 6 tiles
    const ev = battle.perform(a, 'switch_mode', { x: 1, y: 3 });
    expect(ev).toContainEqual({ type: 'mode', target: a.uid, name: 'Indirect' });
    expect(a).toMatchObject({ ap: 3, acted: false }); // free
    expect(battle.skillRange(a, SKILLS.bow_attack)).toBe(7.5); // weapon range 5 x 1.5
    expect(battle.skillLos(a, SKILLS.bow_attack)).toBeUndefined(); // arcs over cover
    battle.perform(a, 'bow_attack', { x: 7, y: 3 });
    expect(e.hp).toBe(500 - 60); // 60% of 100 P.Atk, Def 0
    battle.endPhase();
    battle.endPhase();
    battle.perform(a, 'switch_mode', { x: 1, y: 3 });
    expect(battle.modeName(a)).toBe('Melee');
    expect(battle.skillRange(a, SKILLS.bow_attack)).toBe(1.5);
    expect(battle.previewHits(a, SKILLS.bow_attack, e)).toEqual([80]); // the Bow's Melee: 80% of 100, Def 0
    battle.perform(a, 'switch_mode', { x: 1, y: 3 });
    expect(battle.modeName(a)).toBe('Direct');
    // Switch Mode never keeps a turn open on its own.
    expect(battle.usableFreeActions(a)).toEqual([]);
  });

  it('Overwatch and Weapon skills use the current bow mode; Melee ones (Whirlwind) always swing in Melee mode', () => {
    const { battle, units: [a, foe] } = setup(openMap(14, 7), [
      { c: hero('bow', ['execute', 'whirlwind']), team: 'player', at: { x: 3, y: 3 } },
      { c: hero('sword'), team: 'enemy', at: { x: 4, y: 4 } },
      { c: hero('sword'), team: 'enemy', at: { x: 6, y: 3 } },
    ]);
    expect(battle.coneRadius(a, SKILLS.overwatch)).toBe(5);
    expect(battle.skillRange(a, SKILLS.execute)).toBe(5);
    battle.perform(a, 'switch_mode', { x: 3, y: 3 }); // Indirect
    expect(battle.coneRadius(a, SKILLS.overwatch)).toBe(7.5);
    expect(battle.skillRange(a, SKILLS.execute)).toBe(7.5);
    // Whirlwind in Indirect mode still uses Melee: 1.5 tiles, 140% of 80% P.Atk.
    expect(battle.areaTiles(a, SKILLS.whirlwind, a)).toHaveLength(8);
    const events = battle.perform(a, 'whirlwind', { x: 3, y: 3 });
    expect(events.filter((ev) => ev.type === 'damage')).toEqual([expect.objectContaining({ target: foe.uid, amount: 112, damageType: 'physical' })]);
    expect(battle.modeName(a)).toBe('Indirect'); // the selected mode is kept
  });

  it('hits are split into Physical (P.Atk, Armor, missing HP) and Magical (M.Atk) damage', () => {
    const { battle, units: [m, e] } = setup(openMap(), [
      { c: hero('staff', ['magic_bolt', 'fireball']), team: 'player', at: { x: 1, y: 3 } },
      { c: hero('sword'), team: 'enemy', at: { x: 3, y: 3 } },
    ]);
    const bolt = battle.perform(m, 'magic_bolt', { x: 3, y: 3 }).filter((ev) => ev.type === 'damage');
    // 50% of 60 P.Atk and 50% of 120 M.Atk (Def 0)
    expect(bolt).toEqual([
      expect.objectContaining({ damageType: 'physical', amount: 30 }),
      expect.objectContaining({ damageType: 'magical', amount: 60 }),
    ]);
    expect(battle.previewHits(m, SKILLS.magic_bolt, e)).toEqual([90]);
    battle.endPhase();
    battle.endPhase();
    const fire = battle.perform(m, 'fireball', { x: 3, y: 3 }).filter((ev) => ev.type === 'damage');
    expect(fire.every((ev) => ev.type === 'damage' && ev.damageType === 'magical')).toBe(true);
  });

  it('skills are tagged Physical / Magical to match the damage their hits deal', () => {
    for (const s of Object.values(SKILLS)) {
      const onHit = s.toggleStatus ? STATUSES[s.toggleStatus].weaponOnHit : undefined;
      const hits = [...(s.hits ?? []), ...(s.recoilIfSurvives ? [s.recoilIfSurvives] : []), ...(s.zone?.hit ? [s.zone.hit] : []), ...(onHit ? [onHit] : [])];
      const physical = hits.some((h) => h.pAtk || h.def || h.missingHp);
      const magical = hits.some((h) => h.mAtk);
      expect([s.id, s.tags.includes('physical')]).toEqual([s.id, physical]);
      expect([s.id, s.tags.includes('magical')]).toEqual([s.id, magical]);
    }
  });
});

describe('zones (Firestorm, Blizzard), Chilled stacks and Frozen', () => {
  const zoned = (skill: string) => {
    const { battle, units: [m, e] } = setup(openMap(), [
      { c: hero('staff', [skill]), team: 'player', at: { x: 2, y: 3 } },
      { c: hero('bow', [], 'Foe'), team: 'enemy', at: { x: 6, y: 0 } },
    ]);
    e.stats.resist = 0; // no lucky resists
    return { battle, m, e };
  };

  it('Blizzard: each tile walked through hits and chills; the 3rd Chilled stack Freezes and stops the walk', () => {
    const { battle, m, e } = zoned('blizzard');
    battle.perform(m, 'blizzard', { x: 6, y: 3 });
    expect(battle.zonesAt({ x: 7, y: 4 })).toHaveLength(1);
    expect(battle.zonesAt({ x: 8, y: 3 })).toHaveLength(0);
    battle.endPhase();
    const result = battle.move(e, { x: 6, y: 4 });
    const zoneHits = result.triggers.flatMap((t) => t.events).filter((ev) => ev.type === 'zoneHit');
    expect(zoneHits).toHaveLength(3);
    expect(battle.isFrozen(e)).toBe(true);
    expect(e.statuses.find((st) => st.id === 'chilled')).toBeUndefined(); // the stacks became Frozen
    expect(result.interrupted).toBe(true);
    expect(battle.canMove(e)).toBe(false);
    // Frozen lasts one turn: this one. Ending the turn inside: 2 more hits (2 new Chilled stacks) that carry over.
    const end = battle.endPhase();
    expect(end.filter((ev) => ev.type === 'zoneHit')).toHaveLength(2);
    expect(battle.isFrozen(e)).toBe(false);
    // Steeled from the Freeze (+100 Resist): one of the two new Chills is shrugged off.
    expect(e.statuses.find((st) => st.id === 'steeled')).toBeDefined();
    expect(end.filter((ev) => ev.type === 'resist')).toHaveLength(1);
    expect(e.statuses.find((st) => st.id === 'chilled')?.stacks).toBe(1);
    // Next own turn: free to move again, at -25% (2 stacks slow no more than 1; one drops off as it ends).
    battle.endPhase();
    expect(e.ap).toBe(3);
    expect(battle.canMove(e)).toBe(true);
    expect(uninjured(battle, e)).toBe(12);
  });

  it('a 3rd Chilled stack from a skill Freezes the target for exactly its next turn', () => {
    const m = makeUnit(hero('staff', ['freeze']), 'player', { x: 1, y: 3 });
    const e = makeUnit(hero('bow'), 'enemy', { x: 4, y: 3 });
    const battle = new Battle(openMap(), [m, e], () => 0.99); // never resisted
    e.statuses.push({ id: 'chilled', name: 'Chilled', debuff: true, stacks: 2, amount: 0, turns: Infinity, tick: 'end' });
    battle.perform(m, 'freeze', { x: 4, y: 3 });
    // Freeze's 1st stack Freezes (Steeled: +100 Resist for 2 turns); its 2nd, rolled on its own, starts a new Chill.
    expect(e.statuses.map((st) => [st.id, st.turns])).toEqual([['frozen', 1], ['steeled', 2], ['chilled', Infinity]]);
    battle.endPhase(); // the enemy's turn: Frozen, movement AP gone
    expect(battle.isFrozen(e)).toBe(true);
    expect(e.ap).toBe(2);
    expect(battle.canMove(e)).toBe(false);
    battle.endPhase(); // it wears off as that turn ends
    expect(battle.isFrozen(e)).toBe(false);
    battle.endPhase(); // the enemy's next turn: back to normal
    expect(e.ap).toBe(3);
    expect(battle.canMove(e)).toBe(true);
  });

  it("Firestorm: one hit on cast, ending a turn inside hits twice (2 Burn stacks); it lasts 3 of the caster's turns", () => {
    const { battle, m, e } = zoned('firestorm');
    e.x = 6;
    e.y = 3;
    const hp0 = e.hp;
    const cast = battle.perform(m, 'firestorm', { x: 6, y: 3 }).filter((ev) => ev.type === 'damage' && ev.cause === 'zone');
    expect(cast).toHaveLength(1);
    expect(hp0 - e.hp).toBe(cast[0].type === 'damage' ? cast[0].amount : 0);
    expect(e.statuses.find((st) => st.id === 'burn')?.stacks).toBe(1);
    e.statuses = e.statuses.filter((st) => st.id !== 'burn');
    battle.endPhase();
    const hp = e.hp;
    const end = battle.endPhase(); // the enemy ends its turn standing in the fire
    const dmg = end.filter((ev) => ev.type === 'damage' && ev.cause === 'zone');
    expect(dmg).toHaveLength(2);
    expect(e.statuses.find((st) => st.id === 'burn')?.stacks).toBe(2);
    expect(hp - e.hp).toBe(dmg.reduce((a, ev) => a + (ev.type === 'damage' ? ev.amount : 0), 0));
    // (Burn's 3rd stack Explodes and leaves Burning Ground: count the Firestorm alone.)
    const storms = () => battle.zones.filter((z) => z.skillId === 'firestorm');
    expect(storms()).toHaveLength(1);
    battle.endPhase();
    battle.endPhase();
    expect(storms()).toHaveLength(1);
    battle.endPhase();
    battle.endPhase();
    expect(storms()).toHaveLength(0);
  });

  it('paths go around zones when that costs no extra movement', () => {
    const { battle, m } = zoned('firestorm');
    battle.perform(m, 'firestorm', { x: 5, y: 3 }); // covers x 4-6, y 2-4
    const u = makeUnit(hero('bow'), 'player', { x: 4, y: 1 });
    battle.units.push(u);
    expect(battle.pathTo(battle.reachable(u), { x: 6, y: 2 })).toEqual([{ x: 5, y: 1 }, { x: 6, y: 2 }]);
  });

  it('Chilled is -25% Movement however many stacks; 2 stacks just last a turn longer', () => {
    const { battle, m, e } = zoned('freeze');
    const base = battle.stat(e, 'movement');
    e.x = 6;
    e.y = 3;
    battle.perform(m, 'freeze', { x: 6, y: 3 });
    expect(uninjured(battle, e)).toBe(base * 0.75);
    e.statuses.find((st) => st.id === 'chilled')!.stacks = 2;
    expect(uninjured(battle, e)).toBe(base * 0.75);
    battle.endPhase(); // enemy turn: still chilled
    battle.endPhase(); // it ends: down to 1 stack, not gone
    expect(e.statuses.find((st) => st.id === 'chilled')?.stacks).toBe(1);
    expect(uninjured(battle, e)).toBe(base * 0.75);
    expect(skillEffect(SKILLS.firestorm)).toBe('3x3 zone for 3 turns. When cast: 1 hit on anyone inside. Each tile entered: 50% M.Atk, a stack of Burn. Ending a turn inside: 2 hits. Leaves Burning Ground for 2 turns: a stack of Burn per tile entered, 2x that for ending a turn there');
  });

  it('Slow (Web, Sticky Spit) is -25% Movement for 1 turn, renews instead of stacking, and never Freezes', () => {
    expect(SKILLS.web.applyStatus).toEqual([{ status: 'slow', turns: 1 }]);
    for (const id of ['freeze', 'iceblast', 'chill_touch']) expect(SKILLS[id].applyStatus?.[0].status, id).toBe('chilled');
    expect(SKILLS.blizzard.zone?.applyStatus?.[0].status).toBe('chilled');
    const spider = makeUnit(makeEnemy('giant_spider', 6, makeRng(1)), 'enemy', { x: 4, y: 3 });
    const h = makeUnit(hero('bow'), 'player', { x: 1, y: 3 });
    const battle = new Battle(openMap(), [h, spider], () => 0.99); // never resisted
    battle.endPhase();
    for (let i = 0; i < 3; i++) {
      battle.perform(spider, 'web', { x: 1, y: 3 });
      spider.cooldowns = {};
      spider.ap = 2;
      spider.acted = false;
      spider.locked = false;
    }
    expect(h.statuses.map((st) => [st.id, st.stacks, st.turns])).toEqual([['slow', 1, 1]]);
    expect(battle.isFrozen(h)).toBe(false);
    battle.endPhase(); // the player's turn: slowed
    expect(uninjured(battle, h)).toBe(12);
    battle.endPhase(); // worn off as it ended
    expect(h.statuses).toEqual([]);
  });

  it('Injury: a unit loses up to 50% of its Movement, with the square of the HP it is missing, and healing gives it back', () => {
    const { battle, units: [u, e] } = setup(openMap(), [
      { c: hero('sword', ['charge']), team: 'player', at: { x: 1, y: 3 } },
      { c: makeEnemy('grey_wolf', 2, makeRng(1)), team: 'enemy', at: { x: 9, y: 3 } },
    ]);
    const at = (x: Unit, share: number) => {
      x.hp = Math.round(x.stats.health * share);
      return battle.stat(x, 'movement') / x.stats.movement;
    };
    for (const x of [u, e]) {
      expect(at(x, 1)).toBe(1);
      expect(at(x, 0.75)).toBeCloseTo(0.969, 1);
      expect(at(x, 0.5)).toBeCloseTo(0.875, 1);
      expect(at(x, 0.25)).toBeCloseTo(0.719, 1);
      expect(at(x, 0.001)).toBeCloseTo(0.5, 1);
    }
    // It walks and charges less far, and is as quick as ever once healed.
    const tiles = () => battle.reachable(u).size;
    at(u, 1);
    const [far, charge] = [tiles(), battle.skillRange(u, SKILLS.charge)];
    at(u, 0.2);
    expect(tiles()).toBeLessThan(far);
    expect(battle.skillRange(u, SKILLS.charge)).toBeLessThan(charge);
    at(u, 1);
    expect(tiles()).toBe(far);
    // Percentages multiply: Slow on a unit at half HP leaves 75% x 87.5%.
    u.statuses.push({ id: 'slow', name: 'Slow', debuff: true, stacks: 1, amount: 0, turns: 1, tick: 'end' });
    expect(at(u, 0.5)).toBeCloseTo(0.656, 1);
  });

  it('Slow and Chilled are separate and multiply: 75% x 75% of Movement', () => {
    const { battle, e } = zoned('freeze');
    e.statuses.push({ id: 'slow', name: 'Slow', debuff: true, stacks: 1, amount: 0, turns: 1, tick: 'end' });
    e.statuses.push({ id: 'chilled', name: 'Chilled', debuff: true, stacks: 2, amount: 0, turns: Infinity, tick: 'end' });
    expect(battle.stat(e, 'movement')).toBe(Math.round(16 * 0.75 * 0.75)); // 9
  });

  it('Poison still hits harder per stack', () => {
    const { battle, e } = zoned('freeze');
    e.statuses.push({ id: 'poison', name: 'Poison', debuff: true, stacks: 2, amount: 0, turns: 3, tick: 'start' });
    battle.endPhase(); // the enemy's turn starts: Poison ticks, ignoring Defense
    expect(e.stats.health - e.hp).toBe(Math.round(e.stats.health * 0.06));
  });
});

describe('bow mode memory, engagement and enemy archers', () => {
  it('the bow keeps its selected mode between battles (and in saves)', () => {
    const c = hero('bow');
    const first = setup(openMap(), [{ c, team: 'player', at: { x: 1, y: 1 } }]);
    first.battle.perform(first.units[0], 'switch_mode', { x: 1, y: 1 });
    expect(c.weaponMode).toBe('indirect_shot');
    const second = setup(openMap(), [{ c, team: 'player', at: { x: 1, y: 1 } }]);
    expect(second.battle.modeName(second.units[0])).toBe('Indirect');
    const state = newCampaign(c, 'Testers', makeRng(5));
    const parsed = parseSave(serializeSave(state));
    expect(parsed.ok && parsed.state.party[0].weaponMode).toBe('indirect_shot');
  });

  it('an engaged bow user fights in Melee mode, keeping its selection for later; Bow Strike engages', () => {
    const { battle, units: [a, e] } = setup(openMap(), [
      { c: hero('bow'), team: 'player', at: { x: 3, y: 3 } },
      { c: hero('sword'), team: 'enemy', at: { x: 4, y: 3 } },
      { c: hero('sword'), team: 'enemy', at: { x: 7, y: 3 } },
    ]);
    // Melee mode, not engaged: Bow Strike engages.
    battle.setWeaponMode(a, 2);
    battle.perform(a, 'bow_attack', { x: 4, y: 3 });
    expect(a.engagedWith).toBe(e.uid);
    battle.endPhase();
    battle.endPhase();
    battle.setWeaponMode(a, 0); // select Direct...
    expect(battle.modeName(a)).toBe('Direct');
    expect(battle.skillFor(a, SKILLS.bow_attack).name).toBe('Bow Strike'); // ...but engaged: Melee
    expect(battle.skillRange(a, SKILLS.bow_attack)).toBe(1.5);
    expect(battle.canTarget(a, SKILLS.bow_attack, { x: 7, y: 3 })).toBe(false);
    battle.disengage(a);
    expect(battle.skillFor(a, SKILLS.bow_attack).name).toBe('Direct Shot');
  });

  it('enemy archers play at range: Indirect behind cover, Direct in the open, never Melee by choice', () => {
    const walled = openMap(12, 7);
    for (let y = 0; y < 7; y++) walled.tiles[y][4] = 'rock';
    const covered = setup(walled, [
      { c: hero('sword'), team: 'player', at: { x: 7, y: 3 } },
      { c: hero('bow'), team: 'enemy', at: { x: 1, y: 3 } },
    ], NO_FOG);
    covered.battle.endPhase();
    expect(preferredMode(covered.battle, covered.units[1])).toBe(1); // Indirect: arcs over the wall

    const open = setup(openMap(12, 7), [
      { c: hero('sword'), team: 'player', at: { x: 6, y: 3 } },
      { c: hero('bow'), team: 'enemy', at: { x: 1, y: 3 } },
    ]);
    open.battle.endPhase();
    const archer = open.units[1];
    archer.weaponMode = 2; // left in Melee mode
    expect(preferredMode(open.battle, archer)).toBe(0); // back to Direct (100% beats 70%)
    archer.weaponMode = 0;
    expect(preferredMode(open.battle, archer)).toBeNull();
    // Engaged: no choice to make; it fights in Melee.
    archer.engagedWith = open.units[0].uid;
    open.units[0].engagedWith = archer.uid;
    expect(preferredMode(open.battle, archer)).toBeNull();
    expect(open.battle.skillFor(archer, SKILLS.bow_attack).name).toBe('Bow Strike');
  });
});

describe('quick battle difficulty', () => {
  it('the enemy count multiplier scales the encounter, and big ones deploy further in', () => {
    const d = newDemo();
    d.level = 5;
    // Over many encounters: some groups are a single beast, which stays one whatever the multiplier.
    const battles = (multiplier: number) => {
      d.mobMultiplier = multiplier;
      return [...Array(30)].map((_, i) => generateMix(demoMix(d, makeRng(i), 40), makeRng(i)));
    };
    const base = battles(1), fives = battles(5);
    const count = (list: unknown[][]) => list.reduce((n, l) => n + l.length, 0);
    expect(count(fives)).toBeGreaterThan(count(base) * 2);
    fives.forEach((l, i) => expect(l.length).toBeGreaterThanOrEqual(base[i].length));
    const five = fives.reduce((x, y) => (y.length > x.length ? y : x));
    expect(five.length).toBeLessThanOrEqual(ENCOUNTER.maxEnemies);
    const map = generateMap(makeRng(3));
    const spots = deploymentTiles(map, 'enemy', five.length);
    expect(spots).toHaveLength(five.length);
    expect(new Set(spots.map((p) => `${p.x},${p.y}`)).size).toBe(spots.length);
    expect(spots.every((p) => p.x >= Math.floor(map.width / 2) && passable(map, p.x, p.y))).toBe(true);
    // Normal encounters still use only the three edge columns.
    expect(deploymentTiles(map, 'enemy', 4).every((p) => p.x >= map.width - 3)).toBe(true);
  });
});

describe('Elementalist rework: Ignite, Freeze, Fireball, Iceblast and Burn explosions', () => {
  /** A caster and a target; `() => 0.99` never rolls a Resist. */
  const duelOf = (skills: string[]) => {
    const m = makeUnit(hero('staff', skills), 'player', { x: 1, y: 3 });
    const e = makeUnit(tank(), 'enemy', { x: 4, y: 3 }); // Health 750, Defense 63
    return { battle: new Battle(openMap(), [m, e], () => 0.99), m, e };
  };

  it('Ignite: 1 AP, 30 mana, 1-turn cooldown, 20% M.Atk and two Burn stacks; Freeze does the same with Chilled', () => {
    expect(SKILLS.ignite).toMatchObject({ ap: 1, mana: 30, cooldown: 1, level: 1, hits: [{ mAtk: 0.2 }] });
    expect(SKILLS.freeze).toMatchObject({ ap: 1, mana: 30, cooldown: 1, level: 1, hits: [{ mAtk: 0.2 }] });
    const { battle, m, e } = duelOf(['ignite', 'freeze']);
    battle.perform(m, 'ignite', { x: 4, y: 3 });
    expect(e.hp).toBe(750 - 15); // 24 M.Atk x 100/163
    expect(e.statuses.find((s) => s.id === 'burn')?.stacks).toBe(2);
    expect(m).toMatchObject({ acted: false, mp: m.stats.mana - 30 }); // 1 AP: the turn goes on
    battle.perform(m, 'freeze', { x: 4, y: 3 });
    expect(e.statuses.find((s) => s.id === 'chilled')?.stacks).toBe(2);
    expect(m.ap).toBe(1); // two of its three AP spent
  });

  it('Fireball and Iceblast are level 2 and hit for 120% M.Atk', () => {
    expect(SKILLS.fireball).toMatchObject({ level: 2, hits: [{ mAtk: 1.2 }] });
    expect(SKILLS.iceblast).toMatchObject({ level: 2, los: 'sight', hits: [{ mAtk: 1.2 }], applyStatus: [{ status: 'chilled', stacks: 1 }] });
    const { battle, m, e } = duelOf(['iceblast']);
    battle.perform(m, 'iceblast', { x: 4, y: 3 });
    expect(e.hp).toBe(750 - 88); // 144 M.Atk x 100/163
    expect(e.statuses.find((s) => s.id === 'chilled')?.stacks).toBe(1);
  });

  it('Burn stacks to 2; a 3rd stack Explodes: Burn is gone and the unit takes 15% of max Health, reduced by Defense', () => {
    const { battle, m, e } = duelOf(['ignite']);
    e.statuses.push({ id: 'burn', name: 'Burn', debuff: true, stacks: 2, amount: 0, turns: Infinity, tick: 'end' });
    const events = battle.perform(m, 'ignite', { x: 4, y: 3 });
    expect(events).toContainEqual(expect.objectContaining({ type: 'status', name: 'Explosion' }));
    // 15% of 750 = 112.5, x 100/163 for Def 63 = 69; plus Ignite's own 15.
    expect(events).toContainEqual(expect.objectContaining({ type: 'damage', cause: 'status', amount: 69 }));
    expect(e.hp).toBe(750 - 15 - 69);
    expect(e.statuses.some((s) => s.id === 'explosion')).toBe(false);
    // Ignite's 2nd stack, rolled on its own after the Explosion, starts a new Burn.
    expect(e.statuses.find((s) => s.id === 'burn')?.stacks).toBe(1);
    // Shields absorb it too.
    const b = duelOf(['ignite']);
    b.e.statuses.push({ id: 'burn', name: 'Burn', debuff: true, stacks: 2, amount: 0, turns: Infinity, tick: 'end' });
    b.e.statuses.push({ id: 'shield', name: 'Shield', debuff: false, stacks: 0, amount: 999, turns: 2, tick: 'start' });
    b.battle.perform(b.m, 'ignite', { x: 4, y: 3 });
    expect(b.e.hp).toBe(750);
  });

  it('Wraiths attack with Spectral Touch; Chill Touch (Chilled) has a 2-turn cooldown', () => {
    expect(SKILLS.chill_touch.cooldown).toBe(2);
    const w = classic(makeUnit(makeEnemy('wraith', 12, makeRng(1)), 'enemy', { x: 4, y: 3 }));
    const h = makeUnit(hero(), 'player', { x: 3, y: 3 });
    const battle = new Battle(openMap(), [h, w], () => 0.99);
    expect(battle.basicAttack(w).id).toBe('spectral_touch');
    battle.endPhase();
    battle.perform(w, 'chill_touch', { x: 3, y: 3 });
    expect(h.statuses.find((s) => s.id === 'chilled')?.stacks).toBe(1);
    battle.endPhase();
    battle.endPhase();
    expect(battle.isReady(w, 'chill_touch')).toBe(false); // next turn: Spectral Touch only
    expect(battle.canUseSkill(w, 'spectral_touch')).toBe(true);
  });
});

describe('Arcane Weapon (toggle)', () => {
  const setupAw = (weapon = 'sword', skills: string[] = ['arcane_weapon']) => {
    const c = hero(weapon, skills);
    c.level = 3; // Arcane Weapon is a level-3 skill (and 3 skills need 3 points)
    const a = makeUnit(c, 'player', { x: 3, y: 3 });
    const e = makeUnit(hero('bow'), 'enemy', { x: 4, y: 3 });
    return { battle: new Battle(openMap(), [a, e], () => 0.99), a, e };
  };

  it('switches on for free as a free action, adds 40% M.Atk to each weapon attack for 10 mana a hit, and off again for free', () => {
    expect(SKILLS.arcane_weapon).toMatchObject({ ap: 0, mana: 0, level: 3, toggleStatus: 'arcane_weapon' });
    const { battle, a, e } = setupAw();
    const mp = a.mp;
    const on = battle.perform(a, 'arcane_weapon', { x: 3, y: 3 });
    expect(on).toContainEqual({ type: 'toggle', target: a.uid, name: 'Arcane Weapon', on: true });
    expect(a).toMatchObject({ mp, ap: 3, acted: false });
    expect(battle.usableFreeActions(a)).not.toContain('arcane_weapon'); // never keeps the turn open
    // Level 3: Sword Slash 120 P.Atk (Physical), then 40% of 96 M.Atk = 38 (Magical), on a level-1 bow user (Def 0).
    expect(battle.previewHits(a, SKILLS.basic_attack, e)).toEqual([120, 38]);
    const hit = battle.perform(a, 'basic_attack', { x: 4, y: 3 }).filter((ev) => ev.type === 'damage');
    expect(hit).toEqual([
      expect.objectContaining({ amount: 120, damageType: 'physical' }),
      expect.objectContaining({ amount: 38, damageType: 'magical' }),
    ]);
    expect(a.mp).toBe(mp - 10);
    // Next turn: no upkeep for keeping it on; switching off is free.
    battle.endPhase();
    battle.endPhase();
    expect(a.mp).toBe(mp - 10);
    expect(battle.isToggledOn(a, 'arcane_weapon')).toBe(true);
    const off = battle.perform(a, 'arcane_weapon', { x: 3, y: 3 });
    expect(off).toContainEqual({ type: 'toggle', target: a.uid, name: 'Arcane Weapon', on: false });
    expect(a.mp).toBe(mp - 10);
    expect(battle.isToggledOn(a, 'arcane_weapon')).toBe(false);
  });

  it('procs once per swing (Double Strike twice), on opportunity attacks, and not on spells', () => {
    const { battle, a, e } = setupAw('sword', ['arcane_weapon', 'double_strike', 'arcane_bolt']);
    battle.perform(a, 'arcane_weapon', { x: 3, y: 3 });
    const ds = battle.perform(a, 'double_strike', { x: 4, y: 3 }).filter((ev) => ev.type === 'damage' && ev.damageType === 'magical');
    expect(ds).toHaveLength(2);
    battle.endPhase();
    battle.endPhase();
    const mp = a.mp;
    a.engagedWith = null; // Double Strike engaged them; a spell needs no engagement
    e.engagedWith = null;
    battle.perform(a, 'arcane_bolt', { x: 4, y: 3 });
    expect(a.mp).toBe(mp - SKILLS.arcane_bolt.mana); // a spell: no proc
    // Engaged foe breaks away: the opportunity attack procs too.
    battle.endPhase();
    a.engagedWith = e.uid;
    e.engagedWith = a.uid;
    const opp = battle.disengage(e).filter((ev) => ev.type === 'damage');
    expect(opp.map((ev) => ev.type === 'damage' && ev.damageType)).toEqual(['physical', 'magical']);
  });

  it('costs 10 mana a hit with a 100% weapon, whatever the skill: Double Strike pays 10 + 10, Circle Swing once per target hit', () => {
    const ds = setupAw('sword', ['arcane_weapon', 'double_strike']);
    ds.battle.perform(ds.a, 'arcane_weapon', { x: 3, y: 3 });
    let mp = ds.a.mp;
    ds.battle.perform(ds.a, 'double_strike', { x: 4, y: 3 });
    expect(ds.a.mp).toBe(mp - SKILLS.double_strike.mana - 10 - 10); // the second swing's half damage doesn't matter
    const c = hero('sword', ['arcane_weapon', 'circle_swing']);
    c.level = 5;
    const a = makeUnit(c, 'player', { x: 3, y: 3 });
    const foes = [{ x: 4, y: 3 }, { x: 2, y: 3 }, { x: 3, y: 4 }].map((p) => makeUnit(hero('bow'), 'enemy', p));
    const battle = new Battle(openMap(), [a, ...foes], () => 0.99);
    battle.perform(a, 'arcane_weapon', { x: 3, y: 3 });
    mp = a.mp;
    const hits = battle.perform(a, 'circle_swing', { x: 3, y: 3 }).filter((ev) => ev.type === 'damage' && ev.damageType === 'magical');
    expect(hits).toHaveLength(3);
    expect(a.mp).toBe(mp - SKILLS.circle_swing.mana - 3 * 10);
    // Not enough for every target: it pays for what it can, never goes below 0, then switches off.
    const b2 = new Battle(openMap(), [makeUnit(c, 'player', { x: 3, y: 3 }), ...[{ x: 4, y: 3 }, { x: 2, y: 3 }, { x: 3, y: 4 }].map((p) => makeUnit(hero('bow'), 'enemy', p))], () => 0.99);
    const a2 = b2.units[0];
    b2.perform(a2, 'arcane_weapon', { x: 3, y: 3 });
    a2.mp = SKILLS.circle_swing.mana + 15;
    const ev = b2.perform(a2, 'circle_swing', { x: 3, y: 3 });
    expect(ev.filter((x) => x.type === 'damage' && x.damageType === 'magical')).toHaveLength(1);
    expect(a2.mp).toBe(5);
    expect(b2.isToggledOn(a2, 'arcane_weapon')).toBe(false);
  });

  it('Power Strike (150%) and a half-strength counter both pay 10 mana and add 40% M.Atk (the weapon\'s ratio, not the skill\'s)', () => {
    const c = hero('sword', ['arcane_weapon', 'power_strike', 'tooth_for_tooth']);
    c.level = 5;
    const a = makeUnit(c, 'player', { x: 3, y: 3 });
    const e = makeUnit(hero('sword'), 'enemy', { x: 4, y: 3 });
    const battle = new Battle(openMap(), [a, e], () => 0.99);
    battle.perform(a, 'arcane_weapon', { x: 3, y: 3 });
    let mp = a.mp;
    const ps = battle.perform(a, 'power_strike', { x: 4, y: 3 }).filter((ev) => ev.type === 'damage' && ev.damageType === 'magical');
    expect(ps).toHaveLength(1);
    expect(a.mp).toBe(mp - SKILLS.power_strike.mana - 10);
    a.engagedWith = e.uid;
    e.engagedWith = a.uid;
    battle.endPhase();
    mp = a.mp;
    const tft = battle.perform(e, 'basic_attack', a);
    expect(tft).toContainEqual(expect.objectContaining({ type: 'counter', name: 'Tooth for Tooth' }));
    expect(a.mp).toBe(mp - 10);
    // The extra hits are the same: 40% M.Atk on both.
    const counterMagic = tft.filter((ev) => ev.type === 'damage' && ev.target === e.uid && ev.damageType === 'magical');
    expect(counterMagic).toHaveLength(1);
    expect(counterMagic[0].type === 'damage' && counterMagic[0].amount).toBe(ps[0].type === 'damage' && ps[0].amount);
  });

  it('switches off when it runs out of mana for a hit, and has no upkeep', () => {
    const { battle, a } = setupAw();
    battle.perform(a, 'arcane_weapon', { x: 3, y: 3 });
    a.mp = 5;
    const events = battle.perform(a, 'basic_attack', { x: 4, y: 3 });
    expect(events).toContainEqual({ type: 'toggle', target: a.uid, name: 'Arcane Weapon', on: false, reason: 'mana' });
    expect(events.filter((ev) => ev.type === 'damage')).toHaveLength(1); // no extra hit
    expect(a.mp).toBe(5);
    // No upkeep: it stays on through turns even with no mana, until a hit needs paying for.
    const b = setupAw();
    b.battle.perform(b.a, 'arcane_weapon', { x: 3, y: 3 });
    b.a.mp = 0;
    b.battle.endPhase();
    const start = b.battle.endPhase();
    expect(start).not.toContainEqual(expect.objectContaining({ type: 'toggle' }));
    expect(b.a.mp).toBe(0);
    expect(b.battle.isToggledOn(b.a, 'arcane_weapon')).toBe(true);
  });
});

describe('stat display', () => {
  it('shows Defense and Resist as amount and effective percent, other stats as the amount', () => {
    const scale = STAT_CONFIG.defenseScale;
    expect(statText('defense', scale)).toBe(`${scale} (50%)`); // half the damage
    expect(statText('resist', scale)).toBe(`${scale} (50%)`); // half the debuffs shrugged off
    expect(statText('defense', 0)).toBe('0 (0%)');
    expect(statEffectPct('defense', -scale)).toBe(-50); // takes 50% more damage
    expect(statText('pAtk', 95)).toBe('95');
    expect(statEffectPct('movement', 16)).toBeNull();
  });
});

describe('new skills: Emergency Heal, Soul Ignition, Heroic Leap, Brutalize, Hit and Run, Scout vision', () => {
  it('Emergency Heal is free and heals 80% M.Atk + 20% of the missing HP', () => {
    const { battle, units: [cleric, ally] } = setup(openMap(), [
      { c: hero('staff', ['emergency_heal']), team: 'player', at: { x: 1, y: 1 } },
      { c: hero('sword'), team: 'player', at: { x: 3, y: 1 } },
    ]);
    ally.hp = 100;
    const expected = Math.round(0.8 * battle.stat(cleric, 'mAtk') + 0.2 * (ally.stats.health - 100));
    battle.perform(cleric, 'emergency_heal', { x: 3, y: 1 });
    expect(ally.hp).toBe(100 + expected);
    expect(cleric.ap).toBe(3); // 0 AP
    expect(cleric.cooldowns.emergency_heal).toBe(3);
    expect(skillEffect(SKILLS.emergency_heal)).toBe("Heal 80% M.Atk + 20% of target's missing HP");
  });

  it('Heal has 4 / 7 / 10 uses a battle by rank; Emergency Heal has 2 and a 3-turn cooldown', () => {
    const { battle, units: [c, ally] } = setup(openMap(), [
      { c: hero('staff', ['heal', 'emergency_heal']), team: 'player', at: { x: 1, y: 1 } },
      { c: hero('sword'), team: 'player', at: { x: 3, y: 1 } },
    ]);
    expect(SKILLS.heal.uses).toBe(4);
    expect(SKILLS.heal.higherRanks!.map((r) => r.uses)).toEqual([7, 10]);
    expect(SKILLS.emergency_heal.uses).toBe(2);
    expect(SKILLS.emergency_heal.cooldown).toBe(3);
    expect(skillStatText(SKILLS.heal)).toContain('Uses: 4 per Battle');
    const ready = () => { c.ap = 2; c.acted = false; c.mp = 999; c.cooldowns = {}; };
    for (let i = 0; i < 4; i++) {
      expect(battle.usesLeft(c, 'heal')).toBe(4 - i);
      ready();
      ally.hp = 100;
      battle.perform(c, 'heal', { x: 3, y: 1 });
      expect(ally.hp).toBeGreaterThan(100);
    }
    ready();
    expect(battle.usesLeft(c, 'heal')).toBe(0);
    expect(battle.isUsable(c, 'heal')).toBe(false);
    expect(() => battle.perform(c, 'heal', { x: 3, y: 1 })).toThrow('Heal has no uses left this battle');
    for (let i = 0; i < 2; i++) { ready(); battle.perform(c, 'emergency_heal', { x: 3, y: 1 }); }
    ready();
    expect(battle.isUsable(c, 'emergency_heal')).toBe(false);
    expect(battle.usesLeft(c, 'basic_attack')).toBeUndefined();
  });

  it('Quick Cleanse and Deep Cleanse replace Cleanse at Lv 4: 1 AP, or +100 Resist for 2 turns, both 30 mana', () => {
    for (const id of ['quick_cleanse', 'deep_cleanse']) {
      expect(SKILLS[id]).toMatchObject({ upgradeOf: 'cleanse', choice: 'cleanse_upgrade', level: 4, mana: 30, cleanse: true });
      expect(SKILL_TREES.find((t) => t.id === 'holy')!.skills).toContain(id);
    }
    expect(SKILLS.quick_cleanse.ap).toBe(1);
    expect(SKILLS.deep_cleanse.ap).toBe(2);
    const { battle, units: [c, ally] } = setup(openMap(), [
      { c: hero('staff', ['quick_cleanse', 'deep_cleanse']), team: 'player', at: { x: 1, y: 1 } },
      { c: hero('sword'), team: 'player', at: { x: 3, y: 1 } },
    ]);
    const burn = () => ally.statuses.push({ id: 'burn', name: 'Burn', debuff: true, stacks: 1, amount: 0, turns: Infinity, tick: 'end' });
    burn();
    battle.perform(c, 'quick_cleanse', { x: 3, y: 1 });
    expect(ally.statuses).toEqual([]);
    expect(c.ap).toBe(2);
    burn();
    const resist = battle.stat(ally, 'resist');
    battle.perform(c, 'deep_cleanse', { x: 3, y: 1 });
    expect(ally.statuses.map((x) => x.id)).toEqual(['purified']);
    expect(ally.statuses[0].turns).toBe(2);
    expect(battle.stat(ally, 'resist')).toBe(resist + 100);
  });

  it('Soul Ignition costs HP and mana on and every turn, buffs Movement and M.Atk, and its cooldown starts when it goes off', () => {
    const { battle, units: [u] } = setup(openMap(), [
      { c: hero('staff', ['soul_ignition']), team: 'player', at: { x: 1, y: 1 } },
      { c: hero(), team: 'enemy', at: { x: 8, y: 5 } },
    ]);
    const move = battle.stat(u, 'movement');
    const mAtk = battle.stat(u, 'mAtk');
    const cost = Math.round(u.stats.health * 0.1);
    battle.perform(u, 'soul_ignition', { x: 1, y: 1 });
    expect(u.hp).toBe(u.stats.health - cost);
    expect(u.mp).toBe(u.stats.mana - 25);
    expect(uninjured(battle, u)).toBe(Math.round(move * 1.5));
    expect(battle.stat(u, 'mAtk')).toBe(Math.round(mAtk * 1.25));
    expect(u.cooldowns.soul_ignition ?? 0).toBe(0); // no cooldown while it's on
    battle.endPhase();
    battle.endPhase();
    expect(u.hp).toBe(u.stats.health - 2 * cost);
    expect(u.mp).toBe(u.stats.mana - 50);
    battle.perform(u, 'soul_ignition', { x: 1, y: 1 }); // off
    expect(battle.isToggledOn(u, 'soul_ignition')).toBe(false);
    expect(u.cooldowns.soul_ignition).toBe(3);
    // Not enough HP: it can't be switched on, and it switches off by itself.
    u.cooldowns = {};
    u.hp = cost;
    expect(battle.isUsable(u, 'soul_ignition')).toBe(false);
    u.hp = cost + 1;
    battle.perform(u, 'soul_ignition', { x: 1, y: 1 });
    expect(u.hp).toBe(1);
    battle.endPhase();
    const events = battle.endPhase();
    expect(events).toContainEqual(expect.objectContaining({ type: 'toggle', name: 'Soul Ignition', on: false, reason: 'health' }));
    expect(u.hp).toBe(1);
    expect(u.cooldowns.soul_ignition).toBe(3);
  });

  it('Heroic Leap flies over rocks, slams everyone around the landing (allies too) and gives +20% Def per unit hit', () => {
    const map = openMap();
    for (let y = 0; y < map.height; y++) map.tiles[y][3] = 'rock'; // a wall nobody can walk through
    const { battle, units: [u, ally, e1, e2] } = setup(map, [
      { c: hero('sword', ['heroic_leap']), team: 'player', at: { x: 2, y: 3 } },
      { c: hero('bow'), team: 'player', at: { x: 5, y: 2 } },
      { c: hero('bow'), team: 'enemy', at: { x: 5, y: 4 } },
      { c: hero('bow'), team: 'enemy', at: { x: 6, y: 3 } },
    ]);
    // Charge's reach and force (rank 1: 75% of Movement, 80% P.Atk).
    expect(battle.skillRange(u, SKILLS.heroic_leap)).toBe(battle.skillRange(u, SKILLS.charge));
    expect(battle.skillRange(u, SKILLS.heroic_leap)).toBe(3);
    const def = battle.stat(u, 'defense');
    const events = battle.perform(u, 'heroic_leap', { x: 5, y: 3 });
    expect(u).toMatchObject({ x: 5, y: 3, ap: 1 });
    expect(events[0]).toMatchObject({ type: 'move', kind: 'leap', to: { x: 5, y: 3 } });
    for (const t of [ally, e1, e2]) expect(t.hp).toBeLessThan(t.stats.health);
    expect(u.statuses.find((s) => s.id === 'heroic_guard')?.stacks).toBe(3); // the ally counts too
    expect(battle.stat(u, 'defense')).toBe(Math.round(def * 1.6));
    expect(u.mp).toBe(u.stats.mana - 50); // Charge's 20 + 30
  });

  it("Heroic Leap can't be used while engaged, and enemy overwatch fires as it flies past", () => {
    const { battle, units: [archer, u, e] } = setup(openMap(12, 7), [
      { c: hero('bow'), team: 'enemy', at: { x: 5, y: 0 } },
      { c: hero('sword', ['heroic_leap']), team: 'player', at: { x: 2, y: 3 } },
      { c: hero('bow'), team: 'enemy', at: { x: 10, y: 6 } },
    ]);
    archer.overwatch = { skillId: 'overwatch', tiles: new Set(['3,3']), interrupt: true, hits: [{ pAtk: 1 }] };
    const hp = u.hp;
    battle.perform(u, 'heroic_leap', { x: 5, y: 3 });
    expect(u.hp).toBe(hp - 100); // shot in the air (and an interrupting watch doesn't stop a leap)
    expect(u).toMatchObject({ x: 5, y: 3 });
    const b2 = setup(openMap(), [
      { c: hero('sword', ['heroic_leap']), team: 'player', at: { x: 1, y: 3 } },
      { c: hero('bow'), team: 'enemy', at: { x: 2, y: 3 } },
    ]);
    b2.units[0].engagedWith = b2.units[1].uid;
    b2.units[1].engagedWith = b2.units[0].uid;
    expect(b2.battle.engagementBlock(b2.units[0], SKILLS.heroic_leap, { x: 4, y: 3 })).toMatch(/disengage before moving/);
    void e;
  });

  it('Brutalize lands at the start of your next turn on anyone still on the tile; engaged enemies break away from it', () => {
    const { battle, units: [u, e] } = setup(openMap(), [
      { c: hero('sword', ['brutalize']), team: 'player', at: { x: 1, y: 3 } },
      { c: hero('bow'), team: 'enemy', at: { x: 2, y: 3 } },
    ]);
    u.engagedWith = e.uid;
    e.engagedWith = u.uid;
    battle.perform(u, 'brutalize', { x: 2, y: 3 });
    expect(u.ap).toBe(1);
    expect(e.hp).toBe(e.stats.health); // nothing yet
    // The engaged foe would rather take the free hit than the blow.
    battle.endPhase();
    expect(shouldDisengage(battle, e)).toBe(true);
    // It stays: the blow lands as the party's turn begins (250% of 100 P.Atk on Def 0), and the wind-up is gone.
    const events = battle.endPhase();
    expect(e.hp).toBe(e.stats.health - 250);
    expect(events).toContainEqual(expect.objectContaining({ type: 'zoneHit', name: 'Brutalize' }));
    expect(battle.zones).toHaveLength(0);
    // Stepping off in time: nothing.
    const b2 = setup(openMap(), [
      { c: hero('sword', ['brutalize']), team: 'player', at: { x: 1, y: 3 } },
      { c: hero('bow'), team: 'enemy', at: { x: 2, y: 3 } },
    ]);
    b2.battle.perform(b2.units[0], 'brutalize', { x: 2, y: 3 });
    expect(b2.battle.zoneDanger(b2.units[1], [])).toBe(250);
    b2.battle.endPhase();
    b2.battle.move(b2.units[1], { x: 4, y: 3 });
    b2.battle.endPhase();
    expect(b2.units[1].hp).toBe(b2.units[1].stats.health);
    // Anyone on the tile gets hit, allies included.
    const b3 = setup(openMap(), [
      { c: hero('sword', ['brutalize']), team: 'player', at: { x: 1, y: 3 } },
      { c: hero('bow'), team: 'player', at: { x: 2, y: 3 } },
    ]);
    b3.battle.perform(b3.units[0], 'brutalize', { x: 2, y: 3 });
    b3.battle.endPhase();
    b3.battle.endPhase();
    expect(b3.units[1].hp).toBe(b3.units[1].stats.health - 250);
  });

  it('Hit and Run: an attack (2 AP or more, or the last AP) gives one free movement action (walk or a movement skill only)', () => {
    const rogue = hero('sword', ['hit_and_run', 'shadow_step', 'kick']);
    rogue.level = 5; // enough skill points for all three
    const { battle, units: [u, e] } = setup(openMap(), [
      { c: rogue, team: 'player', at: { x: 1, y: 3 } },
      { c: tank(), team: 'enemy', at: { x: 2, y: 3 } },
    ]);
    battle.perform(u, 'hit_and_run', { x: 1, y: 3 });
    expect(u.ap).toBe(3);
    const events = battle.perform(u, 'basic_attack', { x: 2, y: 3 });
    expect(events).toContainEqual({ type: 'bonusMove', target: u.uid });
    expect(u).toMatchObject({ acted: false, ap: 2, bonusMove: true }); // the free move, and the AP it had left
    // Engaged by the basic attack: it can walk around the opponent, not off; a disengage teleport works.
    expect(battle.canMove(u)).toBe(true);
    expect([...battle.reachable(u).keys()].every((k) => dist({ x: Number(k.split(',')[0]), y: Number(k.split(',')[1]) }, e) <= 1.5)).toBe(true);
    expect(() => battle.move(u, { x: 0, y: 3 })).toThrow(/not reachable/);
    // The AP it had left is good for a Kick, and the free move is still there; that one is for moving only.
    battle.perform(u, 'kick', { x: 2, y: 3 });
    expect(u).toMatchObject({ ap: 1, bonusMove: true, moved: false });
    u.cooldowns = {};
    expect(battle.canUseSkill(u, 'kick')).toBe(false);
    expect(() => battle.perform(u, 'kick', { x: 2, y: 3 })).toThrow(/moving only/);
    expect(battle.canUseSkill(u, 'shadow_step')).toBe(true);
    battle.perform(u, 'shadow_step', { x: 1, y: 2 });
    expect(u).toMatchObject({ x: 1, y: 2, ap: 0 });
    expect(u.statuses.some((s) => s.id === 'hit_and_run')).toBe(false);
    // Walking: move, then two 1 AP skills reach 0 AP, and the free move lets it walk again.
    const b2 = setup(openMap(), [
      { c: hero('sword', ['hit_and_run', 'ignite', 'freeze']), team: 'player', at: { x: 1, y: 3 } },
      { c: tank(), team: 'enemy', at: { x: 4, y: 3 } },
    ]);
    const w = b2.units[0];
    b2.battle.perform(w, 'hit_and_run', { x: 1, y: 3 });
    b2.battle.move(w, { x: 2, y: 3 });
    expect(w.ap).toBe(2);
    b2.battle.perform(w, 'ignite', { x: 4, y: 3 }); // 1 AP: one left
    expect(w).toMatchObject({ ap: 1, moved: true });
    expect(w.bonusMove).toBeFalsy();
    b2.battle.perform(w, 'freeze', { x: 4, y: 3 }); // the last one
    expect(w).toMatchObject({ ap: 1, bonusMove: true });
    expect(b2.battle.canMove(w)).toBe(true);
    b2.battle.move(w, { x: 1, y: 1 });
    expect(w).toMatchObject({ x: 1, y: 1, ap: 0 });
    expect(b2.battle.canUndoMove(w)).toBe(false);
    // Wait and Overwatch don't count: the turn ends with it unused, and its mana and cooldown come back.
    for (const end of ['wait', 'overwatch'] as const) {
      const b3 = setup(openMap(), [{ c: hero('sword', ['hit_and_run']), team: 'player', at: { x: 1, y: 3 } }]);
      const r = b3.units[0];
      b3.battle.perform(r, 'hit_and_run', { x: 1, y: 3 });
      expect(r.mp).toBe(r.stats.mana - 20);
      if (end === 'wait') b3.battle.wait(r);
      else b3.battle.perform(r, 'overwatch', { x: 2, y: 3 });
      expect(r.bonusMove).toBeFalsy();
      const events = b3.battle.endPhase();
      expect(events).toContainEqual({ type: 'toggle', target: r.uid, name: 'Hit and Run', on: false, reason: 'turn' });
      expect(r.mp).toBe(r.stats.mana);
      expect(r.cooldowns.hit_and_run ?? 0).toBe(0);
    }
    // Used: no refund.
    expect(w.cooldowns.hit_and_run).toBe(3);
  });

  it('Scout sees 2 tiles further while Stealthed', () => {
    const { battle, units: [s, other] } = setup(openMap(), [
      { c: hero('sword', ['scout']), team: 'player', at: { x: 1, y: 3 } },
      { c: hero('sword'), team: 'player', at: { x: 1, y: 5 } },
    ]);
    expect(battle.isStealthed(s)).toBe(true);
    expect(battle.stat(s, 'vision')).toBe(battle.stat(other, 'vision') + 2);
    s.statuses = [];
    expect(battle.stat(s, 'vision')).toBe(battle.stat(other, 'vision'));
  });
});

describe('quest battles: leaving the map and idle camps', () => {
  const camp = (map: BattleMap, partyAt: Point[], foesAt: Point[], options = { partyCanExit: true, enemyKnowsDeployment: false }) => {
    const units = [
      ...partyAt.map((at, i) => makeUnit(hero('sword', [], `H${i}`), 'player', at)),
      ...foesAt.map((at) => makeUnit(makeEnemy('grey_wolf', 1, makeRng(at.x * 31 + at.y)), 'enemy', at)),
    ];
    for (const u of units) if (u.team === 'enemy') u.posture = 'idle';
    return { battle: new Battle(map, units, makeRng(1), STAT_CONFIG, options), units };
  };

  it('party members leave from the edge (1 AP, not engaged); the battle ends as left once all are out', () => {
    const { battle, units } = camp(openMap(18, 18), [{ x: 0, y: 5 }, { x: 3, y: 5 }], [{ x: 15, y: 9 }]);
    const [a, b] = units;
    expect(battle.canExit(a)).toBe(true);
    expect(battle.canExit(b)).toBe(false); // not on the edge
    battle.exit(a);
    expect(a.exited).toBe(true);
    expect(a.alive).toBe(false);
    expect(battle.outcome()).toBeNull(); // b is still here
    battle.move(b, { x: 0, y: 6 });
    expect(battle.canExit(b)).toBe(true);
    battle.exit(b);
    expect(battle.outcome()).toBe('left');
    // Without partyCanExit (Quick Battle), nobody can leave.
    const quick = camp(openMap(18, 18), [{ x: 0, y: 5 }], [{ x: 15, y: 9 }], { partyCanExit: false, enemyKnowsDeployment: true });
    expect(quick.battle.canExit(quick.units[0])).toBe(false);
  });

  it('Sight Overlay: the tiles unalerted enemies the party can see are watching (rocks block it)', () => {
    const map = openMap(30, 18);
    map.tiles[5][7] = 'rock';
    const { battle, units: [, wolf, hidden] } = camp(map, [{ x: 0, y: 5 }], [{ x: 6, y: 5 }, { x: 28, y: 15 }]);
    const r = Math.floor(battle.stat(wolf, 'vision'));
    expect(battle.canSee('player', wolf)).toBe(true);
    expect(battle.canSee('player', hidden)).toBe(false);
    const sight = battle.calmSight();
    expect(sight.has('6,5')).toBe(true);
    expect(sight.has(`6,${5 + r}`)).toBe(true); // as far as its Vision reaches
    expect(sight.has(`6,${5 + r + 1}`)).toBe(false);
    expect(sight.has('8,5')).toBe(false); // behind the rock
    expect([...sight].some((k) => k.startsWith('28,') || k.startsWith('27,'))).toBe(false); // an enemy the party can't see shows nothing
    wolf.posture = 'hunt';
    expect(battle.calmSight().size).toBe(0); // alerted: no longer shown
  });

  it('a party that falls with nobody out is defeated; an empty enemy side is a victory', () => {
    const { battle, units } = camp(openMap(18, 18), [{ x: 0, y: 5 }], [{ x: 15, y: 9 }]);
    units[0].alive = false;
    expect(battle.outcome()).toBe('defeat');
    units[0].alive = true;
    units[1].alive = false;
    units[1].escaped = true;
    expect(battle.outcome()).toBe('victory');
  });

  it('an idle camp waits; one that spots the party shouts, and the word spreads a step a turn', () => {
    // A line of wolves 6 tiles apart: the first can see the party, the rest only hear about it.
    const { battle, units } = camp(openMap(30, 9), [{ x: 0, y: 4 }], [{ x: 5, y: 4 }, { x: 12, y: 4 }, { x: 19, y: 4 }, { x: 27, y: 4 }]);
    const [, w1, w2, w3, w4] = units;
    battle.wait(units[0]);
    const events = battle.endPhase();
    // w1 sees the party (Vision 6) and shouts at once: w2 (7 tiles away) hears it; w3 and w4 don't yet.
    expect(events.filter((e) => e.type === 'alert').map((e) => e.target)).toEqual([w1.uid, w2.uid]);
    expect([w1, w2, w3, w4].map((u) => u.posture)).toEqual(['hunt', 'hunt', 'idle', 'idle']);
    for (const u of [w3, w4]) {
      runAiTurn(battle, u);
      expect([u.x, u.y]).toEqual(u === w3 ? [19, 4] : [27, 4]); // idle: stays put
    }
    for (const u of battle.readyUnits()) battle.wait(u);
    battle.endPhase(); // the party's turn
    for (const u of battle.readyUnits()) battle.wait(u);
    // Next enemy turn: w2 passes the word to w3 (7 tiles), and w3 will pass it to w4 the turn after.
    battle.endPhase();
    expect([w3.posture, w4.posture]).toEqual(['hunt', 'idle']);
  });

  it('a calm enemy that sees a party member mid-move is alerted at once, and the move cannot be undone', () => {
    const { battle, units } = camp(openMap(30, 9), [{ x: 0, y: 4 }], [{ x: 9, y: 4 }, { x: 16, y: 4 }]);
    const [a, w1, w2] = units;
    expect(w1.posture).toBe('idle');
    const result = battle.move(a, { x: 3, y: 4 }); // 6 tiles from w1: within its Vision
    expect(result.triggers.flatMap((t) => t.events)).toContainEqual({ type: 'alert', target: w1.uid, why: 'spotted' });
    expect(w1.posture).toBe('hunt');
    expect(w2.posture).toBe('idle'); // the shout comes at the start of the enemy's turn
    expect(battle.canUndoMove(a)).toBe(false);
    // Stepping back out of sight doesn't calm it down; it passes the word on as its turn starts.
    battle.dash(a, { x: 0, y: 4 });
    const events = battle.endPhase();
    expect(events).toContainEqual({ type: 'alert', target: w2.uid, why: 'shout' });
  });

  it('an idle enemy that gets hurt is alerted', () => {
    const { battle, units } = camp(openMap(30, 9), [{ x: 0, y: 4 }], [{ x: 20, y: 4 }]);
    expect(battle.lastSeen.enemy.size).toBe(0); // out of sight, the camp doesn't know the party is coming
    units[1].hp -= 1;
    battle.wait(units[0]);
    const events = battle.endPhase();
    expect(events).toContainEqual({ type: 'alert', target: units[1].uid, why: 'hurt' });
  });

  it('a Subjugation: a 20x20 map, the enemies patrolling in 2-3 groups on the far two-thirds, unaware of the party', () => {
    const S = OBJECTIVES.subjugation;
    expect(S.mapSize).toBe(GUILD.questTypes.subjugation.mapSize);
    expect(OBJECTIVES.collect.mapSize).toBe(GUILD.questTypes.collect.mapSize);
    for (const entry of SIDES) {
      const n = S.mapSize!;
      const map = generateMap(makeRng(4), n, n, entry);
      const setup = S.setup(map, 4, 9, makeRng(7));
      expect(setup.foes).toHaveLength(9);
      expect(setup.posture).toBe('wander');
      expect(setup.options.enemyKnowsDeployment).toBe(false);
      const groups = new Set(setup.traits!.map((t) => t.group));
      expect(groups.size).toBeGreaterThanOrEqual(GUILD.questTypes.subjugation.groups.min);
      expect(groups.size).toBeLessThanOrEqual(GUILD.questTypes.subjugation.groups.max);
      const fromParty = (p: Point) => (entry === 'W' ? p.x : entry === 'E' ? n - 1 - p.x : entry === 'N' ? p.y : n - 1 - p.y);
      for (const p of setup.foes) {
        expect(passable(map, p.x, p.y)).toBe(true);
        expect(fromParty(p)).toBeGreaterThanOrEqual(Math.floor(n / 3) - 1);
      }
    }
  });

  it('a Subjugation: an enemy that escaped counts as half of a defeated one, one still on the map as none', () => {
    const S = OBJECTIVES.subjugation;
    const foes = [1, 2, 3, 4].map((i) => makeUnit(makeEnemy('grey_wolf', 1, makeRng(i)), 'enemy', { x: 17, y: 4 + i }));
    const battle = new Battle(openMap(18, 18), [makeUnit(hero('sword'), 'player', { x: 1, y: 8 }), ...foes], makeRng(1));
    expect(S.completion(battle)).toBe(0);
    foes[0].alive = false;
    expect(S.completion(battle)).toBeCloseTo(0.25);
    battle.escape(foes[1]);
    expect(foes[1].escaped).toBe(true);
    expect(S.completion(battle)).toBeCloseTo((1 + GUILD.questTypes.subjugation.escapedShare) / 4);
    expect(S.status(battle)).toContain('Defeated 1/4, 1 Escaped');
    // A lone enemy that gets away: driven off, which is enough to complete the quest but not for its full reward.
    const lone = makeUnit(makeEnemy('grey_wolf', 1, makeRng(9)), 'enemy', { x: 17, y: 8 });
    const chase = new Battle(openMap(18, 18), [makeUnit(hero('sword'), 'player', { x: 1, y: 8 }), lone], makeRng(1));
    chase.escape(lone);
    const share = payoutShare('subjugation', S.completion(chase));
    expect(share).toBeGreaterThanOrEqual(GUILD.questTypes.failBelow);
    expect(share).toBeLessThan(1);
  });
});

describe('Collect Resources: bundles and wandering enemies', () => {
  const field = (bundles: Point[], foesAt: Point[] = [{ x: 16, y: 16 }], partyAt: Point[] = [{ x: 1, y: 8 }]) => {
    const units = [
      ...partyAt.map((at, i) => makeUnit(hero('sword', [], `H${i}`), 'player', at)),
      ...foesAt.map((at) => makeUnit(makeEnemy('grey_wolf', 1, makeRng(at.x * 31 + at.y)), 'enemy', at)),
    ];
    for (const u of units) if (u.team === 'enemy') u.posture = 'wander';
    const battle = new Battle(openMap(18, 18), units, makeRng(1), STAT_CONFIG, { partyCanExit: true, enemyKnowsDeployment: false, bundles });
    return { battle, units };
  };

  it('a party member picks up bundles by walking over them, without stopping; it can\'t be undone', () => {
    const { battle, units: [h] } = field([{ x: 2, y: 8 }, { x: 10, y: 10 }]);
    expect([battle.bundleCount, battle.collected]).toEqual([2, 0]);
    const r = battle.move(h, { x: 3, y: 8 });
    expect([h.x, h.y]).toEqual([3, 8]); // walked on past it
    expect(r.pickups).toEqual([0]);
    expect(battle.collected).toBe(1);
    expect(battle.bundles.has('2,8')).toBe(false);
    expect(battle.canUndoMove(h)).toBe(false);
    // Enemies walk over bundles without taking them.
    const w = battle.units[1];
    Object.assign(w, { x: 10, y: 11 });
    battle.wait(h);
    battle.endPhase();
    battle.move(w, { x: 10, y: 9 });
    expect(battle.bundles.has('10,10')).toBe(true);
    expect(OBJECTIVES.collect.completion(battle)).toBe(0.5);
    expect(OBJECTIVES.collect.done(battle)).toBe(false);
    expect(OBJECTIVES.collect.status(battle, { ...makeQuest('D', 1, makeRng(1), false, 'collect'), resource: 'salt' })).toBe('Sacks of Salt 1/2');
  });

  it('wanderers roam at half pace and wake like a camp; a cleared field is only done once every bundle is in', () => {
    const { battle, units: [h, w] } = field([{ x: 9, y: 9 }], [{ x: 16, y: 16 }]);
    battle.wait(h);
    battle.endPhase();
    const to = wanderStep(battle, w)!;
    expect(to).not.toBeNull();
    const cost = battle.reachable(w).get(`${to.x},${to.y}`)!.cost;
    expect(cost).toBeLessThanOrEqual(battle.stat(w, 'movement') * WANDER_PACE + 1e-6);
    runAiTurn(battle, w);
    expect(w.posture).toBe('wander'); // nothing seen: still calm
    // Hurt: alerted at the start of its next turn, then it hunts.
    battle.endPhase();
    w.hp -= 1;
    battle.wait(h);
    battle.endPhase();
    expect(w.posture).toBe('hunt');
    // No enemy left: the battle is won, but the job isn't done until the last bundle is in.
    w.alive = false;
    expect(battle.outcome()).toBe('victory');
    expect(OBJECTIVES.collect.done(battle)).toBe(false);
    battle.bundles.clear();
    expect(OBJECTIVES.collect.done(battle)).toBe(true);
  });

  it('bundles lie away from the party and apart; wanderers start in the far two-thirds of the map', () => {
    const map = openMap(18, 18);
    map.entry = 'W';
    const away = deploymentTiles(map, 'player', 12);
    for (let seed = 1; seed <= 5; seed++) {
      const bundles = bundleTiles(map, 8, away, makeRng(seed));
      expect(bundles).toHaveLength(8);
      for (const b of bundles) expect(Math.min(...away.map((a) => dist(a, b)))).toBeGreaterThanOrEqual(5);
      for (const a of bundles) for (const b of bundles) if (a !== b) expect(dist(a, b)).toBeGreaterThanOrEqual(3);
      const foes = wanderTiles(map, 6, makeRng(seed), bundles);
      expect(foes).toHaveLength(6);
      for (const f of foes) {
        expect(f.x).toBeGreaterThanOrEqual(6);
        expect(bundles.some((b) => b.x === f.x && b.y === f.y)).toBe(false);
      }
    }
    const setup = OBJECTIVES.collect.setup(map, 3, 4, makeRng(2));
    expect(setup.posture).toBe('wander');
    expect(setup.options.bundles).toHaveLength(GUILD.questTypes.collect.onMap);
  });
});

describe('Explore: mapping the area, wandering groups', () => {
  const field = (size = 25, foesAt: Point[] = [{ x: 22, y: 22 }]) => {
    const units = [
      makeUnit(hero('sword', [], 'H'), 'player', { x: 1, y: 12 }),
      ...foesAt.map((at) => makeUnit(makeEnemy('grey_wolf', 1, makeRng(at.x * 31 + at.y)), 'enemy', at)),
    ];
    for (const u of units) if (u.team === 'enemy') u.posture = 'wander';
    const map = openMap(size, size);
    map.tiles[0][size - 1] = 'rock'; // walled off: not part of the area
    map.tiles[1][size - 2] = 'rock';
    map.tiles[0][size - 2] = 'rock';
    map.tiles[1][size - 1] = 'grass';
    map.tiles[2][size - 1] = 'rock';
    const battle = new Battle(map, units, makeRng(1), STAT_CONFIG, { partyCanExit: true, enemyKnowsDeployment: false, explore: true });
    return { battle, units };
  };

  it('Map Area (2 AP) maps what the unit sees, out of the passable tiles the party can reach; seeing alone does not', () => {
    const { battle, units: [h] } = field();
    // 25x25 less 4 rock tiles and the pocket they wall off (24,1).
    expect(battle.mappable.size).toBe(25 * 25 - 5);
    expect(battle.mappable.has('24,1')).toBe(false);
    expect(battle.mapped.size).toBe(0);
    battle.move(h, { x: 4, y: 12 });
    expect(battle.mapped.size).toBe(0);
    expect(OBJECTIVES.explore.status(battle)).toBe('Mapped 0% · 80% needed');
    // After a move it has just the AP for it. It maps its own sight, all of it that counts.
    const near = battle.newToMap(h);
    expect(new Set(near)).toEqual(new Set([...battle.visibleTiles('player')].filter((k) => battle.mappable.has(k))));
    expect(battle.canUseSkill(h, 'map_area')).toBe(true);
    const events = battle.perform(h, 'map_area', h);
    expect(events).toContainEqual({ type: 'mapped', source: h.uid, tiles: near.length, done: near.length / battle.mappable.size });
    expect(h).toMatchObject({ ap: 0, mp: h.stats.mana });
    expect(battle.mapped).toEqual(new Set(near));
    expect(OBJECTIVES.explore.completion(battle)).toBeCloseTo(near.length / battle.mappable.size);
    expect(battle.canUndoMove(h)).toBe(false);
    // Nothing new to see from here: no use. A step on, there's a little more.
    battle.endPhase();
    battle.endPhase();
    expect(battle.canUseSkill(h, 'map_area')).toBe(false);
    expect(() => battle.perform(h, 'map_area', h)).toThrow(/Nothing new to map/);
    expect(battle.asIfAt(h, { x: 6, y: 12 }, () => battle.canUseSkill(h, 'map_area'))).toBe(true);
    // All of it mapped: done.
    for (const k of battle.mappable) battle.mapped.add(k);
    expect(OBJECTIVES.explore.completion(battle)).toBe(1);
    expect(OBJECTIVES.explore.done(battle)).toBe(true);
  });

  it('Map Area is every adventurer\'s, off the skill bar, and only for Explore quests', () => {
    const c = hero('bow');
    expect(allSkills(c)).toContain('map_area');
    expect(skillBarLayout(c)).not.toContain('map_area');
    const { battle, units: [a] } = setup(openMap(), [{ c, team: 'player', at: { x: 1, y: 1 } }, { c: hero(), team: 'enemy', at: { x: 8, y: 1 } }]);
    expect(battle.canUseSkill(a, 'map_area')).toBe(false);
  });

  it('enemies start in 2-3 groups in the far two-thirds, and a group roams together', () => {
    const map = openMap(25, 25);
    map.entry = 'W';
    for (let seed = 1; seed <= 5; seed++) {
      const setup = OBJECTIVES.explore.setup(map, 3, 9, makeRng(seed));
      expect(setup.posture).toBe('wander');
      expect(setup.options.explore).toBe(true);
      expect(setup.foes).toHaveLength(9);
      const groups = new Set(setup.traits!.map((t) => t.group));
      expect(groups.size).toBeGreaterThanOrEqual(GUILD.questTypes.explore.groups.min);
      expect(groups.size).toBeLessThanOrEqual(GUILD.questTypes.explore.groups.max);
      for (const f of setup.foes) expect(f.x).toBeGreaterThanOrEqual(8);
      // Groupmates start close together.
      for (const g of groups) {
        const mates = setup.foes.filter((_, i) => setup.traits![i].group === g);
        for (const a of mates) for (const b of mates) expect(dist(a, b)).toBeLessThan(6);
      }
    }
    // A group of 3 wandering for 12 rounds stays loosely together.
    const { battle, units } = field(25, [{ x: 18, y: 12 }, { x: 19, y: 13 }, { x: 18, y: 14 }]);
    const foes = units.filter((u) => u.team === 'enemy');
    for (const f of foes) f.group = 0;
    const start = { x: 18.3, y: 13 };
    let moved = 0;
    for (let r = 0; r < 12; r++) {
      battle.wait(units[0]);
      battle.endPhase();
      for (const f of foes) {
        const to = wanderStep(battle, f);
        if (to) { battle.move(f, to); moved++; }
        if (battle.canAct(f)) battle.wait(f);
      }
      battle.endPhase();
      units[0].x = 1; // the hero stays out of sight
    }
    expect(moved).toBeGreaterThan(5);
    expect(foes.every((f) => f.posture === 'wander')).toBe(true);
    for (const a of foes) for (const b of foes) expect(dist(a, b)).toBeLessThan(9);
    expect(foes.some((f) => dist(f, start) > 0.5)).toBe(true);
  });
});

describe('Assault: the hideout, its posts and defenders', () => {
  it('a hideout is long and walled, with one 3-tile entrance, chokepoints across, and every floor tile connected', () => {
    for (const entry of SIDES) {
      for (let seed = 1; seed <= 6; seed++) {
        const { map, exits } = generateHideoutMap(makeRng(seed), 30, 10, entry);
        const across = entry === 'N' || entry === 'S';
        expect([map.width, map.height]).toEqual(across ? [10, 30] : [30, 10]);
        expect(map.entry).toBe(entry);
        expect(exits.size).toBe(3);
        let floor = 0;
        for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) {
          const edge = x === 0 || y === 0 || x === map.width - 1 || y === map.height - 1;
          if (passable(map, x, y)) floor++;
          // The only open tiles on the outer edge are the entrance's, at the entry end.
          if (edge) expect(passable(map, x, y)).toBe(exits.has(key(x, y)));
        }
        for (const k of exits) {
          const [x, y] = k.split(',').map(Number);
          expect(depthOf(map, entry, { x, y })).toBe(0);
        }
        const [ex, ey] = [...exits][1].split(',').map(Number);
        expect(reachableTiles(map, { x: ex, y: ey }).size).toBe(floor);
        // Walls across with a 2-tile gap: at least 2 lines deep in where only 2 tiles are open.
        let cuts = 0;
        for (let d = 4; d < 28; d++) {
          let open = 0;
          for (let l = 0; l < 10; l++) {
            const p = across ? { x: l, y: entry === 'N' ? d : 29 - d } : { x: entry === 'W' ? d : 29 - d, y: l };
            if (passable(map, p.x, p.y)) open++;
          }
          if (open === 2) cuts++;
        }
        expect(cuts).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('the enemies hold three posts: ranged and high levels at the back, the lowest as sentries, each falling back to the next', () => {
    const { map } = generateHideoutMap(makeRng(3), 30, 10, 'W');
    const levels = [5, 5, 6, 5, 7, 5, 5, 6, 5, 5];
    const ranged = [false, true, false, false, false, false, true, false, false, false];
    const placed = hideoutPosts(map, levels.map((level) => ({ level })), ranged);
    expect(placed).toHaveLength(10);
    const posts = [...new Set(placed.map((p) => key(p.post.x, p.post.y)))].map((k) => k.split(',').map(Number)).map(([x, y]) => ({ x, y }));
    expect(posts).toHaveLength(3);
    posts.sort((a, b) => a.x - b.x);
    const postIndex = (p: { post: Point }) => posts.findIndex((q) => q.x === p.post.x && q.y === p.post.y);
    // 3 at the back: both archers and the level 7.
    expect(placed.filter((p) => postIndex(p) === 2)).toHaveLength(3);
    for (const i of [1, 4, 6]) expect(postIndex(placed[i])).toBe(2);
    // Sentries (a quarter, rounded): the lowest levels, at the first post.
    expect(placed.filter((p) => postIndex(p) === 0).length).toBe(3);
    for (const p of placed) {
      expect(passable(map, p.at.x, p.at.y)).toBe(true);
      expect(p.at.x).toBeGreaterThanOrEqual(3); // never at the entrance
      expect(dist(p.at, p.post)).toBeLessThan(5);
      const i = postIndex(p);
      expect(p.fallbackPosts).toEqual(posts.slice(i + 1));
    }
    expect(new Set(placed.map((p) => key(p.at.x, p.at.y))).size).toBe(10);
    expect(fightsAtRange(hero('bow'))).toBe(true);
    expect(fightsAtRange(hero('sword'))).toBe(false);
  });

  it('defenders hold their post until contact, chase while in contact, go back when they lose it, and fall back when hurt', () => {
    const map = openMap(30, 10);
    map.entry = 'W';
    const exits = new Set(['0,4', '0,5', '0,6']);
    const h = makeUnit(hero('sword'), 'player', { x: 1, y: 5 });
    // (No leaping skills: an attack that carries it forward, like a wolf's Pounce, may take it past its leash for a turn.)
    const d = makeUnit(hero('sword', [], 'D'), 'enemy', { x: 16, y: 5 });
    Object.assign(d, { posture: 'defend', post: { x: 16, y: 5 }, fallbackPosts: [{ x: 26, y: 5 }] });
    const battle = new Battle(map, [h, d], makeRng(1), STAT_CONFIG, { partyCanExit: true, enemyKnowsDeployment: true, exits });
    expect(battle.canExitAt({ x: 0, y: 5 })).toBe(true);
    expect(battle.canExitAt({ x: 0, y: 1 })).toBe(false);
    expect(battle.canExitAt({ x: 29, y: 5 })).toBe(false);
    const enemyTurn = () => {
      battle.wait(h);
      battle.endPhase();
      battle.updateSightings();
      runAiTurn(battle, d);
      battle.endPhase();
    };
    // Out of its sight (though its side knows where the party came in): it holds its post.
    expect(inContact(battle, d)).toBe(false);
    expect(defenderLeashed(battle, d)).toBe(true);
    enemyTurn();
    expect(dist(d, { x: 16, y: 5 })).toBeLessThanOrEqual(DEFEND_LEASH + 1e-9);
    // In sight: contact. It leaves its post and goes for the hero.
    Object.assign(d, { x: 16, y: 5 });
    Object.assign(h, { x: 16 - battle.stat(d, 'vision') + 1, y: 5 });
    d.post = { x: 20, y: 5 }; // already at the edge of its leash: any step toward the hero takes it further
    expect(inContact(battle, d)).toBe(true);
    expect(defenderLeashed(battle, d)).toBe(false);
    enemyTurn();
    expect(dist(d, d.post)).toBeGreaterThan(4 + 1e-9);
    // Contact lost (the hero is gone from its sight): it heads back to its post.
    Object.assign(h, { x: 1, y: 5 });
    d.engagedWith = null;
    h.engagedWith = null;
    const away = dist(d, d.post);
    expect(inContact(battle, d)).toBe(false);
    enemyTurn();
    expect(dist(d, d.post)).toBeLessThan(away);
    // Badly hurt: it falls back to the next post, and holds that one even with the hero in sight. (Further than it gets in a
    // turn, a Dash included.)
    Object.assign(d, { x: 12, y: 5 });
    Object.assign(h, { x: d.x - 3, y: 5 });
    d.hp = Math.floor(d.stats.health * 0.4);
    const before = dist(d, { x: 26, y: 5 });
    expect(inContact(battle, d)).toBe(true);
    enemyTurn();
    expect(d.post).toEqual({ x: 26, y: 5 });
    expect(d.fallbackPosts).toEqual([]);
    expect(d.fellBack).toBe(true);
    Object.assign(h, { x: d.x - 3, y: 5 });
    expect(inContact(battle, d)).toBe(true);
    expect(dist(d, { x: 26, y: 5 })).toBeLessThan(before);
    expect(defenderLeashed(battle, d)).toBe(true); // on its way: it keeps going even in contact
    // At the new post it joins the group there: in contact, it fights with them.
    Object.assign(d, { x: 25, y: 5 });
    Object.assign(h, { x: 22, y: 5 });
    planTurn(battle, d);
    expect(d.fellBack).toBe(false);
    expect(d.fallBackAt).toBe(d.hp * 0.5);
    expect(defenderLeashed(battle, d)).toBe(false);
  });

  it('a defender falls back post by post: it joins each group, and falls back again after losing half of what it arrived with', () => {
    const map = openMap(30, 10);
    const h = makeUnit(hero('sword'), 'player', { x: 1, y: 5 });
    const d = makeUnit(hero('sword', [], 'D'), 'enemy', { x: 10, y: 5 });
    const [main, back] = [{ x: 18, y: 5 }, { x: 26, y: 5 }];
    Object.assign(d, { posture: 'defend', post: { x: 10, y: 5 }, fallbackPosts: [main, back] });
    const battle = new Battle(map, [h, d], makeRng(1), STAT_CONFIG, { enemyKnowsDeployment: false });
    d.hp = Math.floor(d.stats.health * 0.45);
    planTurn(battle, d);
    expect(d.post).toEqual(main);
    expect(d.fallbackPosts).toEqual([back]);
    // Joins the main group.
    Object.assign(d, { x: 18, y: 6 });
    planTurn(battle, d);
    expect(d.fellBack).toBe(false);
    const arrived = d.hp;
    // A little more hurt: it stays with them; below half of what it arrived with, it falls back again.
    d.hp = Math.ceil(arrived * 0.6);
    planTurn(battle, d);
    expect(d.post).toEqual(main);
    d.hp = Math.floor(arrived * 0.45);
    planTurn(battle, d);
    expect(d.post).toEqual(back);
    expect(d.fellBack).toBe(true);
    expect(d.fallbackPosts).toEqual([]);
  });

  it('Assault quests: C rank and up, titled by lair, scored on everyone killed or captured', () => {
    expect(GUILD.questTypes.weights.D.assault).toBe(0);
    for (let i = 0; i < 40; i++) expect(makeQuest('D', 1, makeRng(i)).type).not.toBe('assault');
    const q = makeQuest('B', 1, makeRng(2), false, 'assault');
    expect(q.title).toMatch(/^(Clear|Cleanse) the .+ (Hideout|Den|Crypt) at /);
    expect(q.description).toContain('The entrance is the only way in or out.');
    const o = OBJECTIVES.assault;
    expect(o.fullAt).toBe(1);
    const map = o.makeMap!(makeRng(5), 'E');
    expect(map.width).toBe(GUILD.questTypes.assault.length);
    const setup = o.setup(map, 4, 6, makeRng(1), Array.from({ length: 6 }, (_, i) => makeEnemy('bandit', 5, makeRng(i))));
    expect(setup.posture).toBe('defend');
    expect(setup.options.exits!.size).toBe(3);
    expect(setup.party).toHaveLength(4);
    for (const p of setup.party) expect(depthOf(map, 'E', p)).toBeLessThanOrEqual(2);
    expect(setup.traits!.every((t) => t.post)).toBe(true);
  });
});

describe('Defense: the village, raiders and plunder', () => {
  it('a village map: a 10x10 fenced yard in the middle of 25x25, a gap on each side, 2-4 spaced houses, all connected', () => {
    const sides = new Set<Side>();
    for (let seed = 1; seed <= 12; seed++) {
      const map = generateVillageMap(makeRng(seed), 25, 10);
      expect([map.width, map.height]).toEqual([25, 25]);
      const village = map.village!;
      expect(village.length).toBeGreaterThan(60);
      for (const p of village) {
        expect(['grass', 'road']).toContain(map.tiles[p.y][p.x]);
        expect(Math.abs(p.x - 11.5)).toBeLessThan(5);
        expect(Math.abs(p.y - 11.5)).toBeLessThan(5);
      }
      const count = (t: Terrain) => map.tiles.flat().filter((x) => x === t).length;
      // The fence stands on the edge of the yard, not on tiles of its own: most of its 40 tiles' length but the gaps.
      const inYard = (p: Point) => p.x >= 7 && p.x <= 16 && p.y >= 7 && p.y <= 16;
      let fence = 0;
      for (const p of village) for (const d of DIRS) {
        const out = { x: p.x + d.x, y: p.y + d.y };
        const cover = coverBetween(map, p, out);
        if (!inYard(out)) fence += cover ? 1 : 0;
        else expect(cover).toBeUndefined();
      }
      expect(fence).toBeGreaterThan(20);
      expect(fence).toBeLessThanOrEqual(32);
      // Houses: whole rectangles, BUILDING_SPACE tiles of yard from the fence (at 6 and 17) and from each other.
      const houses = map.buildings!;
      expect(houses.length).toBeGreaterThanOrEqual(2);
      expect(houses.length).toBeLessThanOrEqual(4);
      expect(count('building')).toBe(houses.reduce((n, b) => n + b.w * b.h, 0));
      for (const b of houses) {
        expect(b.x - 6 - 1).toBeGreaterThanOrEqual(BUILDING_SPACE);
        expect(17 - (b.x + b.w)).toBeGreaterThanOrEqual(BUILDING_SPACE);
        expect(b.y - 6 - 1).toBeGreaterThanOrEqual(BUILDING_SPACE);
        expect(17 - (b.y + b.h)).toBeGreaterThanOrEqual(BUILDING_SPACE);
        for (const o of houses) {
          if (o === b) continue;
          const apart = Math.max(o.x - (b.x + b.w), b.x - (o.x + o.w), o.y - (b.y + b.h), b.y - (o.y + o.h));
          expect(apart).toBeGreaterThanOrEqual(BUILDING_SPACE);
        }
      }
      let total = 0;
      for (let y = 0; y < 25; y++) for (let x = 0; x < 25; x++) if (passable(map, x, y)) total++;
      expect(reachableTiles(map, village[0]).size).toBe(total);
      // The road: 2 tiles wide, from the edge on its side to the middle of the yard, never under a house.
      const side = map.road!;
      const roads = [];
      for (let y = 0; y < 25; y++) for (let x = 0; x < 25; x++) if (map.tiles[y][x] === 'road') roads.push({ x, y });
      expect(roads).toHaveLength(2 * 13);
      const onEdge = roads.filter((p) => (side === 'N' ? p.y === 0 : side === 'S' ? p.y === 24 : side === 'W' ? p.x === 0 : p.x === 24));
      expect(onEdge).toHaveLength(2);
      expect(roads.some((p) => Math.abs(p.x - 12) <= 1 && Math.abs(p.y - 12) <= 1)).toBe(true);
      sides.add(side);
    }
    expect(sides.size).toBeGreaterThan(1);
  });

  it('the quest\'s village: 9x9, moved 2 tiles off the middle away from the road', () => {
    const d = GUILD.questTypes.defense;
    expect([d.villageSize, d.villageShift]).toEqual([9, 2]);
    for (let seed = 1; seed <= 8; seed++) {
      const map = OBJECTIVES.defense.makeMap!(makeRng(seed), 'W');
      const v = map.village!;
      const xs = v.map((p) => p.x);
      const ys = v.map((p) => p.y);
      expect(Math.max(...xs) - Math.min(...xs) + 1).toBe(9);
      expect(Math.max(...ys) - Math.min(...ys) + 1).toBe(9);
      // Unshifted, the yard runs 8-16 both ways.
      const away = { N: [0, 2], S: [0, -2], W: [2, 0], E: [-2, 0] }[map.road!];
      expect([Math.min(...xs) - 8, Math.min(...ys) - 8]).toEqual(away);
      const setup = OBJECTIVES.defense.setup(map, 4, 9, makeRng(seed));
      const inVillage = new Set(v.map((p) => key(p.x, p.y)));
      for (const p of setup.party) expect(inVillage.has(key(p.x, p.y))).toBe(true);
    }
  });

  it('the raid comes down the road and from the two sides next to it, never the far side', () => {
    const map = generateVillageMap(makeRng(3), 25, 10);
    for (let seed = 1; seed <= 10; seed++) {
      const from = raidSides(map, makeRng(seed));
      expect(from[0]).toBe(map.road);
      expect(from).toHaveLength(3);
      expect(from).not.toContain(OPPOSITE[map.road!]);
      expect(new Set(from).size).toBe(3);
    }
    const setup = OBJECTIVES.defense.setup(map, 2, 9, makeRng(1));
    const far = OPPOSITE[map.road!];
    const onFar = (p: Point) => (far === 'N' ? p.y <= 2 : far === 'S' ? p.y >= 22 : far === 'W' ? p.x <= 2 : p.x >= 22);
    expect(setup.foes.some(onFar)).toBe(false);
  });

  const field = (raiderAt: Point, heroAt: Point) => {
    const map = openMap(18, 18);
    const village: Point[] = [];
    for (let y = 7; y <= 10; y++) for (let x = 7; x <= 10; x++) village.push({ x, y });
    const h = makeUnit(hero('sword'), 'player', heroAt);
    const r = makeUnit(hero('sword', [], 'R'), 'enemy', raiderAt);
    r.posture = 'raid';
    const battle = new Battle(map, [h, r], makeRng(1), STAT_CONFIG, { partyCanExit: true, village, plunderPerRaider: 0.1 });
    return { battle, h, r };
  };

  it('raiders in the village plunder it at the end of each round, but only while no party member stands in it', () => {
    const { battle, h, r } = field({ x: 8, y: 8 }, { x: 9, y: 9 });
    expect(battle.villageHeld()).toBe(true);
    battle.wait(h);
    battle.endPhase();
    battle.wait(r);
    expect(battle.endPhase().some((e) => e.type === 'plunder')).toBe(false);
    expect(battle.plundered).toBe(0);
    // The hero steps out: the raider plunders.
    Object.assign(h, { x: 1, y: 1 });
    battle.wait(h);
    battle.endPhase();
    battle.wait(r);
    const ev = battle.endPhase().find((e) => e.type === 'plunder');
    expect(ev).toMatchObject({ type: 'plunder', raiders: [r.uid], amount: 0.1 });
    expect(battle.plundered).toBeCloseTo(0.1);
    expect(OBJECTIVES.defense.completion(battle)).toBeCloseTo(0.9);
    expect(OBJECTIVES.defense.status(battle)).toBe('Village 90% · undefended');
  });

  it('the raid comes in waves: as even as they can be, the strongest last', () => {
    const waves = raidWaves([1, 5, 1, 3, 1, 1, 3], 3);
    expect([0, 1, 2].map((w) => waves.filter((x) => x === w).length)).toEqual([2, 2, 3]);
    expect(waves[1]).toBe(2);
    // A small raid comes in fewer waves, two raiders in each at least.
    expect(raidWaves([4, 4, 4, 4], 3)).toEqual([1, 0, 1, 0]);
    expect(raidWaves([4, 4, 4], 3)).toEqual([0, 0, 0]);
    expect(raidWaves([9], 3)).toEqual([0]);
  });

  it('the next wave comes when it is due, or soon after the last raider is gone; the battle goes on until the last one', () => {
    const raid = () => {
      const h = makeUnit(hero('sword'), 'player', { x: 9, y: 9 });
      const rs = [0, 1, 2].map((wave) => Object.assign(makeUnit(hero('sword', [], `R${wave}`), 'enemy', { x: 0, y: 2 + wave }), { posture: 'raid', wave }));
      const battle = new Battle(openMap(18, 18), [h, ...rs], makeRng(1), STAT_CONFIG, { partyCanExit: true, village: [{ x: 9, y: 9 }], plunderPerRaider: 0.1, waves: { every: 5, rest: 2 } });
      const round = () => {
        battle.endPhase();
        return battle.endPhase();
      };
      return { battle, h, rs, round };
    };
    const { battle, rs, round } = raid();
    expect(battle.units).toHaveLength(2);
    expect(battle.waiting).toEqual([rs[1], rs[2]]);
    expect([battle.waveCount, battle.wavesCome, battle.nextWaveAt]).toEqual([3, 1, 6]);
    expect(OBJECTIVES.defense.status(battle)).toBe('Village 100% · Wave 1/3');
    expect(OBJECTIVES.defense.coming!(battle)).toBe('Next Wave in 5');
    for (let r = 1; r < 5; r++) expect(round().some((e) => e.type === 'wave')).toBe(false);
    expect(round()).toContainEqual({ type: 'wave', raiders: [rs[1].uid], n: 2, of: 3 }); // round 6
    expect(battle.units).toContain(rs[1]);
    expect(battle.round).toBe(6);
    // Both gone: the last wave comes 2 rounds later, not in 5. Until it does, the battle isn't won.
    rs[0].alive = rs[1].alive = false;
    expect(battle.outcome()).toBeNull();
    expect(OBJECTIVES.defense.finalCompletion!(battle, 'left')).toBe(0);
    expect(round().some((e) => e.type === 'wave')).toBe(false);
    expect(OBJECTIVES.defense.status(battle)).toBe('Village 100% · Wave 2/3');
    expect(OBJECTIVES.defense.coming!(battle)).toBe('Next Wave in 1');
    expect(round()).toContainEqual({ type: 'wave', raiders: [rs[2].uid], n: 3, of: 3 });
    expect(battle.waiting).toEqual([]);
    expect(OBJECTIVES.defense.coming!(battle)).toBeNull();
    expect(battle.outcome()).toBeNull();
    rs[2].alive = false;
    expect(battle.outcome()).toBe('victory');
    // The raiders on the map know the others are coming: their side is as strong as all of them.
    const all = raid();
    const hp = all.rs.reduce((n, u) => n + u.hp, 0);
    expect(sideStrength(all.battle, 'enemy')).toBe(hp * all.rs.reduce((n, u) => n + Math.max(u.stats.pAtk, u.stats.mAtk), 0));
  });

  it('a raider heads for the village until a party member comes near, then fights', () => {
    const { battle, h, r } = field({ x: 1, y: 8 }, { x: 16, y: 16 });
    battle.wait(h);
    battle.endPhase();
    expect(raidsOn(battle, r)).toBe(true);
    const before = Math.min(...[...battle.village].map((k) => k.split(',').map(Number)).map(([x, y]) => dist(r, { x, y })));
    runAiTurn(battle, r);
    const after = Math.min(...[...battle.village].map((k) => k.split(',').map(Number)).map(([x, y]) => dist(r, { x, y })));
    expect(after).toBeLessThan(before);
    // A party member within reach: it fights instead.
    Object.assign(h, { x: r.x + RAID_ENGAGE - 1, y: r.y });
    battle.updateSightings();
    expect(raidsOn(battle, r)).toBe(false);
    // With the village plundered bare, it turns on the party wherever it is.
    Object.assign(h, { x: 16, y: 16 });
    battle.updateSightings();
    expect(raidsOn(battle, r)).toBe(true);
    battle.plundered = 1;
    expect(raidsOn(battle, r)).toBe(false);
  });

  it('a raider in the village fights for it while a party member it knows of holds it, rather than waiting', () => {
    const { battle, h, r } = field({ x: 7, y: 7 }, { x: 10, y: 10 });
    battle.wait(h);
    battle.endPhase();
    expect(raidsOn(battle, r)).toBe(false);
    const before = dist(r, h);
    runAiTurn(battle, r);
    expect(dist(r, h)).toBeLessThan(before);
    // With the party out of the village, it stays to plunder.
    const out = field({ x: 7, y: 7 }, { x: 16, y: 16 });
    expect(raidsOn(out.battle, out.r)).toBe(true);
  });

  it('scoring: what is left of the village; leaving or falling loses it unless every raider left is running', () => {
    const { battle, r } = field({ x: 8, y: 8 }, { x: 9, y: 9 });
    battle.plundered = 0.3;
    const o = OBJECTIVES.defense;
    expect(o.fullAt).toBe(1);
    expect(o.finalCompletion!(battle, 'left')).toBe(0);
    expect(o.finalCompletion!(battle, 'defeat')).toBe(0);
    r.alive = false;
    expect(o.finalCompletion!(battle, 'victory')).toBeCloseTo(0.7);
    expect(o.finalCompletion!(battle, 'left')).toBeCloseTo(0.7); // nobody left to plunder
  });

  it('setup: the party in the village, the raiders from three sides', () => {
    const o = OBJECTIVES.defense;
    const map = o.makeMap!(makeRng(4), 'W');
    const setup = o.setup(map, 4, 9, makeRng(2));
    expect(setup.posture).toBe('raid');
    const village = new Set(map.village!.map((p) => key(p.x, p.y)));
    for (const p of setup.party) expect(village.has(key(p.x, p.y))).toBe(true);
    expect(setup.foes).toHaveLength(9);
    expect(map.width).toBe(GUILD.questTypes.defense.mapSize);
    const far = map.width - 3;
    const sideOf = (p: Point) => (p.x <= 2 ? 'W' : p.x >= far ? 'E' : p.y <= 2 ? 'N' : p.y >= far ? 'S' : '?');
    expect(new Set(setup.foes.map(sideOf)).size).toBe(3);
    expect(setup.foes.some((p) => sideOf(p) === '?')).toBe(false);
    const q = makeQuest('B', 1, makeRng(2), false, 'defense');
    expect(q.title).toMatch(/^Defend the Village at /);
    expect(GUILD.questTypes.weights.D.defense).toBe(0);
  });
});

