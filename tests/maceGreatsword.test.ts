// The Mace's and the Greatsword's skills: Sunder, Concuss, Concussive Slam, Deep Dents and Earthshaker; Cleave, Wind Up, Room to Swing and
// Whirlwind.
import { describe, expect, it } from 'vitest';
import { SKILLS, skillStatText } from '../src/data/content';
import { STAT_CONFIG } from '../src/data/stats';
import type { Character } from '../src/data/types';
import { bestAction, runAiTurn } from '../src/game/ai';
import { Battle, makeUnit, type Team, type Unit } from '../src/game/battle';
import { allSkills, createCharacter, makeRng, skillBarLayout } from '../src/game/character';
import type { BattleMap, Point, Terrain } from '../src/game/grid';

// No spacing but where it's what's tested, and no random resists.
STAT_CONFIG.spacing.attackPenalty = 0;
const SPACING = { ...STAT_CONFIG, spacing: { ...STAT_CONFIG.spacing, attackPenalty: 0.1 }, vision: { enabled: false } };
const NO_FOG = { ...STAT_CONFIG, vision: { enabled: false } };

const openMap = (w = 10, h = 7): BattleMap => ({ width: w, height: h, tiles: Array.from({ length: h }, () => Array<Terrain>(w).fill('grass')) });

function hero(weapon = 'mace', skillIds: string[] = [], level = 12): Character {
  const c = createCharacter('H', '#3d7be0', weapon);
  Object.assign(c, { skillIds, level, morale: 100 });
  return c;
}

function setup(specs: [Character, Team, number, number][], rules = NO_FOG) {
  const units = specs.map(([c, team, x, y]) => makeUnit(c, team, { x, y }));
  for (const u of units) Object.assign(u.stats, { resist: 0, health: 5000 });
  for (const u of units) u.hp = 5000;
  return { battle: new Battle(openMap(), units, makeRng(1), rules), units };
}

const hits = (events: ReturnType<Battle['perform']>) => events.flatMap((e) => (e.type === 'damage' ? [e.target] : []));
const has = (u: Unit, id: string) => u.statuses.find((s) => s.id === id);

describe('Mace', () => {
  it('Sunder: 100 / 115 / 130% of the basic attack, and Sundered for 2 turns', () => {
    const ranks = [SKILLS.mace_sunder, ...SKILLS.mace_sunder.higherRanks!];
    expect(ranks.map((s) => [s.basicAttackDamage?.[0] ?? 1, s.mana, s.cooldown, s.ap])).toEqual([[1, 20, 2, 2], [1.15, 30, 2, 2], [1.3, 40, 2, 2]]);
    const { battle, units: [u, e] } = setup([[hero('mace', ['mace_sunder']), 'player', 3, 3], [hero('spear'), 'enemy', 4, 3]]);
    const basic = battle.previewHits(u, battle.basicAttack(u), e)[0];
    const def = battle.stat(e, 'defense');
    battle.perform(u, 'mace_sunder', e);
    expect(5000 - e.hp).toBe(basic); // it keeps the mace's penetration, and lands before the armor gives
    expect(e.engagedWith).toBe(u.uid);
    expect(has(e, 'sundered')).toMatchObject({ turns: 2 });
    expect(battle.stat(e, 'defense')).toBe(Math.round(def * 0.7));
  });

  it('Concuss: 40% for 1 AP, and Staggers only an enemy that was Sundered already', () => {
    const fight = () => setup([[hero('mace', ['mace_sunder', 'concuss']), 'player', 3, 3], [hero('spear'), 'enemy', 4, 3]]);
    const plain = fight();
    plain.battle.perform(plain.units[0], 'concuss', plain.units[1]);
    expect(has(plain.units[1], 'staggered')).toBeUndefined();
    expect(plain.units[0].ap).toBe(2);
    const { battle, units: [u, e] } = fight();
    battle.perform(u, 'mace_sunder', e);
    battle.perform(u, 'concuss', e);
    expect(u.ap).toBe(0);
    expect(has(e, 'staggered')).toBeDefined();
    battle.endPhase();
    expect([e.ap, e.moved]).toEqual([2, true]);
    expect(skillStatText(SKILLS.concuss)).toContain('Staggered (1 turn, only with Sundered)');
  });

  it('Sundered is as deep as the rank of Sunder: 30 / 35 / 40% of the Armor, and the deeper one stays', () => {
    const c = (rank: number) => Object.assign(hero('mace', ['mace_sunder']), { skillRanks: { mace_sunder: rank } });
    for (const [rank, share, text] of [[1, 0.7, '-30% Armor'], [2, 0.65, '-35% Armor'], [3, 0.6, '-40% Armor']] as const) {
      const { battle, units: [u, e] } = setup([[c(rank), 'player', 3, 3], [hero('spear'), 'enemy', 4, 3]]);
      const armor = battle.stat(e, 'defense');
      battle.perform(u, 'mace_sunder', e);
      expect(battle.stat(e, 'defense')).toBe(Math.round(armor * share));
      expect(skillStatText(battle.def(u, 'mace_sunder'))).toContain(`Sundered (${text}, 2 turns)`);
    }
    const { battle, units: [weak, strong, e] } = setup([[c(1), 'player', 3, 3], [c(3), 'player', 5, 3], [hero('spear'), 'enemy', 4, 3]]);
    const armor = battle.stat(e, 'defense');
    for (const u of [strong, weak]) {
      for (const x of [strong, weak, e]) x.engagedWith = null;
      battle.perform(u, 'mace_sunder', e);
      expect(battle.stat(e, 'defense')).toBe(Math.round(armor * 0.6));
    }
    expect(e.statuses.filter((s) => s.id === 'sundered')).toHaveLength(1);
  });

  it('Deep Dents: every attack leaves the enemy Sundered for a turn, and Sunder for 3, as deep as the rank of Sunder', () => {
    const c = (skills: string[], rank?: number) => Object.assign(hero('mace', skills), rank ? { skillRanks: { mace_sunder: rank } } : {});
    for (const [skills, rank, use, share] of [
      [['deep_dents'], undefined, 'basic_attack', 0.7], [['deep_dents', 'mace_sunder'], 3, 'basic_attack', 0.6], [['deep_dents', 'mace_sunder'], 2, 'mace_sunder', 0.65],
      [['deep_dents', 'kick'], undefined, 'kick', 0.7],
    ] as const) {
      const { battle, units: [u, e] } = setup([[c([...skills], rank), 'player', 3, 3], [hero('spear'), 'enemy', 4, 3]]);
      const armor = battle.stat(e, 'defense');
      const want = battle.previewHits(u, battle.def(u, use), e)[0];
      battle.perform(u, use, e);
      expect(5000 - e.hp, use).toBe(want); // the blow itself meets the Armor as it was
      expect([battle.stat(e, 'defense'), has(e, 'sundered')?.turns, e.statuses.length], use).toEqual([Math.round(armor * share), use === 'mace_sunder' ? 3 : 1, 1]);
      // The longest of them stays, whichever came last.
      if (use !== 'mace_sunder') continue;
      Object.assign(u, { ap: 3, cooldowns: {} });
      battle.perform(u, 'basic_attack', e);
      expect(has(e, 'sundered')?.turns).toBe(3);
    }
    // Free attacks too, and not on its own side.
    const { battle, units: [u, e, ally] } = setup([[hero('mace', ['deep_dents', 'earthshaker']), 'player', 3, 3], [hero('spear'), 'enemy', 4, 3], [hero('spear'), 'player', 3, 4]]);
    u.engagedWith = e.uid;
    e.engagedWith = u.uid;
    battle.endPhase();
    battle.disengage(e);
    expect(has(e, 'sundered')?.turns).toBe(1);
    battle.endPhase();
    battle.perform(u, 'earthshaker', u);
    expect([ally.hp < 5000, !!has(ally, 'sundered')]).toEqual([true, false]);
    // It's always on, takes no passive slot and isn't on the skill bar.
    expect(battle.passives(u).map((s) => s.id)).toEqual(['deep_dents']);
    expect(u.character.passiveIds).toBeUndefined();
    expect(skillBarLayout(u.character)).not.toContain('deep_dents');
  });

  it('Concussive Slam: 50%, and the enemy starts its next turn with 1 AP', () => {
    const { battle, units: [u, e] } = setup([[hero('mace', ['concussive_slam', 'earthshaker']), 'player', 3, 3], [hero('spear'), 'enemy', 4, 3]]);
    expect([SKILLS.concussive_slam.ap, SKILLS.concussive_slam.mana, SKILLS.concussive_slam.cooldown, SKILLS.concussive_slam.level]).toEqual([2, 30, 3, 5]);
    expect(skillStatText(SKILLS.concussive_slam)).toContain('Staggered (-2 AP, 1 turn)');
    const want = battle.hitDamage(u, e, { pAtk: 0.5 });
    battle.perform(u, 'concussive_slam', e);
    expect(5000 - e.hp).toBe(want);
    // A plain Stagger on top adds nothing.
    u.ap = 3;
    battle.perform(u, 'earthshaker', u);
    battle.endPhase();
    expect([e.ap, e.moved]).toEqual([1, true]);
    battle.endPhase();
    battle.endPhase();
    expect(e.ap).toBe(3);
  });

  it('Earthshaker: 130% to everyone within 2 tiles, allies too, and Staggers them', () => {
    const { battle, units: [u, near, far2, ally, out] } = setup([
      [hero('mace', ['earthshaker']), 'player', 3, 3], [hero('spear'), 'enemy', 4, 3], [hero('spear'), 'enemy', 3, 5], [hero('spear'), 'player', 2, 2], [hero('spear'), 'enemy', 6, 3],
    ]);
    const want = battle.hitDamage(u, near, { pAtk: 1.3 });
    const events = battle.perform(u, 'earthshaker', u);
    expect(new Set(hits(events))).toEqual(new Set([near.uid, far2.uid, ally.uid]));
    expect(5000 - near.hp).toBe(want);
    expect([near, far2, ally, out, u].map((x) => !!has(x, 'staggered'))).toEqual([true, true, true, false, false]);
    expect([u.ap, SKILLS.earthshaker.mana, SKILLS.earthshaker.cooldown]).toEqual([0, 70, 5]);
  });
});

describe('Greatsword', () => {
  const ring: Point[] = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]].map(([x, y]) => ({ x: 3 + x, y: 3 + y }));

  it('Cleave hits the three tiles in front, whichever of the 8 ways it goes', () => {
    const { battle, units: [u] } = setup([[hero('greatsword', ['greatsword_cleave']), 'player', 3, 3]]);
    ring.forEach((aim, i) => {
      const want = [ring[(i + 7) % 8], aim, ring[(i + 1) % 8]];
      const got = battle.areaTiles(u, SKILLS.greatsword_cleave, aim);
      expect(got).toHaveLength(3);
      expect(got).toEqual(expect.arrayContaining(want));
    });
    expect(battle.canAim(u, SKILLS.greatsword_cleave, { x: 5, y: 3 })).toBe(false);
    expect([SKILLS.greatsword_cleave, ...SKILLS.greatsword_cleave.higherRanks!].map((s) => [s.basicAttackDamage?.[0], s.mana])).toEqual([[undefined, 20], [1.15, 30], [1.3, 40]]);
    expect(skillStatText(SKILLS.greatsword_cleave)).toContain('The 3 tiles in front of you (allies too), Basic attack\n');
  });

  it('Cleave: a full basic attack to each of them, allies too, with enchantments, and no engaging', () => {
    const { battle, units: [u, a, b, ally, behind] } = setup([
      [hero('greatsword', ['greatsword_cleave', 'arcane_weapon']), 'player', 3, 3], [hero('spear'), 'enemy', 4, 2], [hero('spear'), 'enemy', 4, 4], [hero('spear'), 'player', 4, 3], [hero('spear'), 'enemy', 2, 3],
    ]);
    battle.perform(u, 'arcane_weapon', u);
    const want = battle.previewHits(u, SKILLS.greatsword_cleave, a);
    expect(want).toEqual([battle.hitDamage(u, a, { pAtk: 1 }), battle.hitDamage(u, a, { mAtk: 0.4 })]);
    const events = battle.perform(u, 'greatsword_cleave', { x: 4, y: 3 });
    expect(new Set(hits(events))).toEqual(new Set([a.uid, b.uid, ally.uid]));
    expect(5000 - a.hp).toBe(want[0] + want[1]);
    expect(behind.hp).toBe(5000);
    expect([u.engagedWith, a.engagedWith].some(Boolean)).toBe(false);
  });

  it('engaged, Cleave works as long as it hits the opponent', () => {
    const { battle, units: [u, opp, other] } = setup([[hero('greatsword', ['greatsword_cleave']), 'player', 3, 3], [hero('spear'), 'enemy', 4, 3], [hero('spear'), 'enemy', 4, 4]]);
    u.engagedWith = opp.uid;
    opp.engagedWith = u.uid;
    expect(battle.engagementBlock(u, SKILLS.greatsword_cleave, { x: 2, y: 3 })).toMatch(/Engaged with/);
    expect(battle.engagementBlock(u, SKILLS.greatsword_cleave, { x: 4, y: 4 })).toBeNull();
    battle.perform(u, 'greatsword_cleave', { x: 4, y: 4 });
    expect([opp.hp < 5000, other.hp < 5000]).toEqual([true, true]);
  });

  it('Wind Up: the next weapon attack this turn deals 20% more, then it is gone; anything else leaves it be', () => {
    const { battle, units: [u, e] } = setup([[hero('greatsword', ['wind_up', 'pocket_sand']), 'player', 3, 3], [hero('spear'), 'enemy', 4, 3]]);
    battle.perform(u, 'wind_up', u);
    expect([u.ap, has(u, 'wound_up')?.turns]).toEqual([2, 1]);
    battle.perform(u, 'pocket_sand', e);
    expect(has(u, 'wound_up')).toBeDefined();
    const want = battle.hitDamage(u, e, { pAtk: 1.2 });
    expect(battle.previewHits(u, battle.basicAttack(u), e)).toEqual([want]);
    battle.perform(u, 'basic_attack', e);
    expect(5000 - e.hp).toBe(want);
    expect(has(u, 'wound_up')).toBeUndefined();
    expect(battle.previewHits(u, battle.basicAttack(u), e)).toEqual([battle.hitDamage(u, e, { pAtk: 1 })]);
    // Unused, it's lost at the end of the turn.
    const idle = setup([[hero('greatsword', ['wind_up']), 'player', 3, 3], [hero('spear'), 'enemy', 8, 3]]);
    idle.battle.perform(idle.units[0], 'wind_up', idle.units[0]);
    idle.battle.endPhase();
    expect(has(idle.units[0], 'wound_up')).toBeUndefined();
  });

  it('Room to Swing: enemies beside you take nothing off your attack; allies and walls still do', () => {
    const attack = (skills: string[], beside: Team[], rock = false) => {
      const { battle, units } = setup([[hero('greatsword', skills), 'player', 3, 3], ...beside.map((t, i): [Character, Team, number, number] => [hero('spear'), t, [4, 2, 3][i], [3, 3, 4][i]])], SPACING);
      if (rock) battle.map.tiles[2][3] = 'rock';
      return battle.stat(units[0], 'pAtk') / units[0].stats.pAtk;
    };
    expect(attack([], ['enemy', 'enemy'])).toBeCloseTo(0.81, 2);
    expect(attack(['room_to_swing'], ['enemy', 'enemy', 'enemy'])).toBe(1);
    expect(attack(['room_to_swing'], ['enemy', 'player'])).toBeCloseTo(0.9, 2);
    expect(attack(['room_to_swing'], ['enemy'], true)).toBeCloseTo(0.9, 2);
  });

  it('Whirlwind: 140% to everyone next to you for the whole turn', () => {
    const { battle, units: [u, a, b, c, far] } = setup([
      [hero('greatsword', ['whirlwind']), 'player', 3, 3], [hero('spear'), 'enemy', 4, 3], [hero('spear'), 'enemy', 2, 2], [hero('spear'), 'player', 3, 4], [hero('spear'), 'enemy', 5, 3],
    ]);
    const want = battle.hitDamage(u, a, { pAtk: 1.4 });
    const events = battle.perform(u, 'whirlwind', u);
    expect(new Set(hits(events))).toEqual(new Set([a.uid, b.uid, c.uid]));
    expect([5000 - a.hp, far.hp, u.ap]).toEqual([want, 5000, 0]);
    expect(a.x).toBe(4); // no knockback
  });
});

describe('the AI with them', () => {
  const turn = (c: Character, foes: [number, number][], friends: [number, number][] = []) => {
    const { battle, units } = setup([[hero('spear'), 'player', 9, 6], [c, 'enemy', 3, 3], ...foes.map(([x, y]): [Character, Team, number, number] => [hero('spear'), 'player', x, y]), ...friends.map(([x, y]): [Character, Team, number, number] => [hero('spear'), 'enemy', x, y])]);
    battle.endPhase();
    return { battle, me: units[1], foes: units.slice(2, 2 + foes.length) };
  };

  it('swings a Cleave where it catches most, even at an empty tile between two foes, and not through friends', () => {
    const c = hero('greatsword', ['greatsword_cleave']);
    const two = turn(c, [[4, 2], [4, 4]]);
    expect(bestAction(two.battle, two.me)).toEqual({ id: 'greatsword_cleave', target: { x: 4, y: 3 } });
    const friend = turn(c, [[4, 3]], [[4, 2], [4, 4]]);
    expect(bestAction(friend.battle, friend.me)?.id).not.toBe('greatsword_cleave');
  });

  it('winds up first when it can then strike, and never with nothing in reach', () => {
    const c = hero('greatsword', ['wind_up']);
    const near = turn(c, [[4, 3]]);
    expect(bestAction(near.battle, near.me)?.id).toBe('wind_up');
    runAiTurn(near.battle, near.me);
    expect(5000 - near.foes[0].hp).toBe(near.battle.hitDamage(near.me, near.foes[0], { pAtk: 1.2 }));
    const far = turn(c, [[8, 3]]);
    expect(bestAction(far.battle, far.me)?.id).not.toBe('wind_up');
  });

  it('sunders before it concusses', () => {
    const { battle, me, foes: [foe] } = turn(hero('mace', ['concuss', 'mace_sunder']), [[4, 3]]);
    expect(bestAction(battle, me)?.id).toBe('mace_sunder');
    runAiTurn(battle, me);
    expect([!!has(foe, 'sundered'), !!has(foe, 'staggered')]).toEqual([true, true]);
  });
});

it('masteries are in the weapon trees, with their own tag, and say so', () => {
  for (const id of ['deep_dents', 'room_to_swing']) {
    expect(SKILLS[id]).toMatchObject({ target: 'passive', level: 9 });
    expect(skillStatText(SKILLS[id])).toMatch(/^Effect: Mastery: /);
  }
  expect(allSkills(hero('mace', ['deep_dents']))).toContain('deep_dents');
});
