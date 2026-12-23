// Passive skills: their own tab with a slot at levels 7, 14 and 21 (a skill point each), and what each one does.
import { describe, expect, it } from 'vitest';
import { ARMORS, PASSIVE_LEVELS, PASSIVE_SKILLS, SKILLS, SKILL_TREES, WEAPONS, bounceScales, passiveSlotsForLevel } from '../src/data/content';
import { STAT_CONFIG } from '../src/data/stats';
import type { Character } from '../src/data/types';
import { shouldDisengage } from '../src/game/ai';
import { Battle, makeUnit, pctFactor, type Team } from '../src/game/battle';
import { allSkills, createCharacter, freePoints, makeRng, pointsUsed, sanitizeLoadout, skillPoints } from '../src/game/character';
import { healthLoss, injuryRatio } from '../src/game/condition';
import { newCampaign } from '../src/game/city';
import type { BattleMap, Point, Terrain } from '../src/game/grid';
import { buildCharacter } from '../src/game/reference';
import { parseSave, serializeSave } from '../src/game/save';

STAT_CONFIG.base.defense = 0;
STAT_CONFIG.base.resist = 0;
// Spacing is off here (neighbours would lower every number below); tactics.test.ts covers it.
STAT_CONFIG.spacing.attackPenalty = 0;
for (const w of Object.values(WEAPONS)) w.base = {};
ARMORS.none.modifiers = {};

const NO_FOG = { ...STAT_CONFIG, vision: { enabled: false } };
const openMap = (w = 10, h = 7): BattleMap => ({ width: w, height: h, tiles: Array.from({ length: h }, () => Array<Terrain>(w).fill('grass')) });

function hero(weapon = 'sword_shield', passiveIds: string[] = [], level = 7, skillIds: string[] = []): Character {
  const c = createCharacter('H', '#3d7be0', weapon, undefined, undefined, '');
  c.level = level;
  c.skillIds = skillIds;
  if (passiveIds.length) c.passiveIds = passiveIds;
  c.morale = 100;
  return c;
}

function setup(specs: { c: Character; team: Team; at: Point }[], map = openMap()) {
  const units = specs.map((s) => makeUnit(s.c, s.team, s.at));
  return { battle: new Battle(map, units, makeRng(1), NO_FOG), units };
}

describe('passive slots', () => {
  it('passives are their own list, not in any skill tree, and have no level requirement', () => {
    expect(PASSIVE_LEVELS).toEqual([7, 14, 21]);
    const treeSkills = SKILL_TREES.flatMap((t) => t.skills);
    for (const id of PASSIVE_SKILLS) {
      expect(SKILLS[id].target).toBe('passive');
      expect(SKILLS[id].level).toBe(1);
      expect(treeSkills).not.toContain(id);
    }
    expect(PASSIVE_SKILLS).toEqual(expect.arrayContaining(['scout', 'mana_core', 'assassin', 'bloodlust', 'serial', 'soul_reaper', 'mana_burn', 'iron_will', 'lockdown', 'afflictor', 'surge']));
  });

  it('one slot at each of levels 7, 14 and 21; only that many passives are in effect, and each costs a skill point', () => {
    expect([1, 6, 7, 13, 14, 20, 21, 30].map(passiveSlotsForLevel)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
    const c = hero('sword_shield', ['bloodlust', 'serial', 'scout', 'iron_will'], 14);
    expect(allSkills(c).filter((id) => SKILLS[id].target === 'passive')).toEqual(['bloodlust', 'serial']);
    sanitizeLoadout(c);
    expect(c.passiveIds).toEqual(['bloodlust', 'serial']);
    expect(pointsUsed(c)).toBe(2);
    expect(freePoints(c)).toBe(skillPoints(c) - 2);
    // No points left for a passive: it's dropped (tree skills keep theirs).
    const full = hero('sword_shield', ['bloodlust'], 7, ['kick', 'engage', 'charge', 'tough_it_out', 'blitz', 'double_strike', 'pocket_sand', 'sucker_punch']);
    sanitizeLoadout(full);
    expect(full.skillIds.length).toBe(8);
    expect(full.passiveIds).toBeUndefined();
    c.level = 6;
    sanitizeLoadout(c);
    expect(c.passiveIds).toBeUndefined();
  });

  it('reference builds fill their passive slots by level', () => {
    expect(buildCharacter('guardian', 6, 'C', 'common').passiveIds).toBeUndefined();
    const g = buildCharacter('guardian', 14, 'C', 'common');
    expect(g.passiveIds).toEqual(['fighting_spirit', 'tooth_for_tooth']);
    expect(pointsUsed(g)).toBe(skillPoints(g));
  });
});

describe('passive effects', () => {
  it('Scout: +4 Movement (and +2 Vision) while Stealthed', () => {
    const { battle, units: [s, e] } = setup([
      { c: hero('dagger', ['scout']), team: 'player', at: { x: 1, y: 3 } },
      { c: hero(), team: 'enemy', at: { x: 8, y: 3 } },
    ]);
    const plain = makeUnit(hero('dagger'), 'player', { x: 1, y: 1 });
    expect(battle.isStealthed(s)).toBe(true);
    expect(battle.stat(s, 'movement')).toBe(battle.stat(plain, 'movement') + 4);
    s.statuses = [];
    expect(battle.stat(s, 'movement')).toBe(battle.stat(plain, 'movement'));
    expect(e.alive).toBe(true);
  });

  it('Mana Core: regenerates 10% of missing mana at the start of each turn', () => {
    const { battle, units: [m] } = setup([
      { c: hero('staff', ['mana_core']), team: 'player', at: { x: 1, y: 3 } },
      { c: hero(), team: 'enemy', at: { x: 8, y: 3 } },
    ]);
    m.mp = m.stats.mana - 100;
    battle.endPhase();
    const events = battle.endPhase();
    expect(m.mp).toBe(m.stats.mana - 90);
    expect(events).toContainEqual(expect.objectContaining({ type: 'passive', target: m.uid, name: 'Mana Core', text: '+10 MP' }));
  });

  it('Assassin: a kill leaves you Stealthed for a turn (the attack gives the old Stealth away, not the new one)', () => {
    const { battle, units: [a, e] } = setup([
      { c: hero('dagger', ['assassin']), team: 'player', at: { x: 3, y: 3 } },
      { c: hero(), team: 'enemy', at: { x: 4, y: 3 } },
      { c: hero(), team: 'enemy', at: { x: 8, y: 3 } },
    ]);
    e.hp = 1;
    battle.perform(a, 'basic_attack', e);
    expect(e.alive).toBe(false);
    expect(battle.isStealthed(a)).toBe(true);
    battle.endPhase();
    expect(battle.isStealthed(a)).toBe(true); // through the enemy turn
    battle.endPhase();
    expect(battle.isStealthed(a)).toBe(false);
  });

  it('Bloodlust: a kill heals 10% of max Health (not past full), and no mana', () => {
    const { battle, units: [b, e] } = setup([
      { c: hero('sword_shield', ['bloodlust']), team: 'player', at: { x: 3, y: 3 } },
      { c: hero(), team: 'enemy', at: { x: 4, y: 3 } },
      { c: hero(), team: 'enemy', at: { x: 8, y: 3 } },
    ]);
    const heal = Math.round(b.stats.health * 0.1);
    b.hp = b.stats.health - heal - 50;
    b.mp = b.stats.mana - 40;
    e.hp = 1;
    battle.perform(b, 'basic_attack', e);
    expect(b.hp).toBe(b.stats.health - 50);
    expect(b.mp).toBe(b.stats.mana - 40);
  });

  it('Serial: each kill on your turn gives an extra basic attack, even after a turn-ending one', () => {
    const { battle, units: [s, e1, e2, e3] } = setup([
      { c: hero('sword_shield', ['serial']), team: 'player', at: { x: 3, y: 3 } },
      { c: hero(), team: 'enemy', at: { x: 4, y: 3 } },
      { c: hero(), team: 'enemy', at: { x: 3, y: 4 } },
      { c: hero(), team: 'enemy', at: { x: 2, y: 3 } },
    ]);
    for (const e of [e1, e2]) e.hp = 1;
    battle.perform(s, 'basic_attack', e1);
    expect(e1.alive).toBe(false);
    expect(battle.canUseSkill(s, 'basic_attack')).toBe(true);
    expect(battle.apCost(s, SKILLS.basic_attack)).toBe(0);
    battle.perform(s, 'basic_attack', e2); // the extra attack kills again: another one
    expect(e2.alive).toBe(false);
    expect(battle.canUseSkill(s, 'basic_attack')).toBe(true);
    battle.perform(s, 'basic_attack', e3); // no kill: that's the last
    expect(e3.alive).toBe(true);
    expect(battle.canUseSkill(s, 'basic_attack')).toBe(false);
  });

  it('Serial: each extra attack in a turn deals 20% less (80%, 60%, 40%, 20%); none comes once it would deal nothing', () => {
    const { battle, units: [s, ...foes] } = setup([
      { c: hero('sword_shield', ['serial']), team: 'player', at: { x: 3, y: 3 } },
      ...[0, 1, 2, 3, 4, 5].map((i) => ({ c: hero(), team: 'enemy' as Team, at: { x: 9, y: i } })),
    ]);
    const full = battle.previewHits(s, SKILLS.basic_attack, foes[5])[0];
    const dealt: number[] = [];
    for (const f of foes.slice(0, 5)) {
      if (!battle.canUseSkill(s, 'basic_attack')) break;
      f.x = 4;
      f.y = 3;
      f.hp = 1; // every hit kills; the damage event still shows the full hit
      const free = battle.freeAttack(s, SKILLS.basic_attack);
      if (free) expect(battle.previewHits(s, SKILLS.basic_attack, { ...f, hp: 999 })[0]).toBe(Math.round(full * free.scale));
      const events = battle.perform(s, 'basic_attack', f);
      dealt.push(events.reduce((a, e) => a + (e.type === 'damage' && e.target === f.uid ? e.amount : 0), 0));
      expect(f.alive).toBe(false);
    }
    expect(dealt).toEqual([full, Math.round(full * 0.8), Math.round(full * 0.6), Math.round(full * 0.4), Math.round(full * 0.2)]);
    // The 4th extra attack (20%) killed too, but a 5th would deal 0%: none comes.
    expect(battle.canUseSkill(s, 'basic_attack')).toBe(false);
    // A new turn starts over at 80%.
    battle.endPhase();
    battle.endPhase();
    s.statuses.push({ id: 'serial', name: 'Serial', debuff: false, stacks: 1, amount: 0, turns: 1, tick: 'end' });
    expect(battle.freeAttack(s, SKILLS.basic_attack)).toEqual({ name: 'Serial', scale: 0.8 });
  });

  it('Soul Reaper: +10% P.Atk and M.Atk per kill for the battle, up to +50%', () => {
    const { battle, units: [r, ...foes] } = setup([
      { c: hero('sword_shield', ['soul_reaper']), team: 'player', at: { x: 3, y: 3 } },
      ...[0, 1, 2, 3, 4, 5].map((i) => ({ c: hero(), team: 'enemy' as Team, at: { x: 9, y: i } })),
    ]);
    const base = battle.stat(r, 'pAtk');
    foes[0].hp = 1;
    foes[0].x = 4;
    foes[0].y = 3;
    battle.perform(r, 'basic_attack', foes[0]);
    expect(battle.stat(r, 'pAtk')).toBe(Math.round(base * 1.1));
    for (const f of foes.slice(1)) {
      battle.endPhase();
      battle.endPhase();
      f.hp = 1;
      f.x = 4;
      f.y = 3;
      battle.perform(r, 'basic_attack', f);
    }
    expect(battle.stat(r, 'pAtk')).toBe(Math.round(base * 1.5));
    expect(battle.stat(r, 'mAtk')).toBe(Math.round(r.stats.mAtk * 1.5));
  });

  it('Amplify: mana costs +50% (rounded up), +25% M.Atk', () => {
    const { battle, units: [m, e] } = setup([
      { c: hero('staff', ['mana_burn'], 7, ['arcane_bolt']), team: 'player', at: { x: 3, y: 3 } },
      { c: hero(), team: 'enemy', at: { x: 5, y: 3 } },
    ]);
    const cost = SKILLS.arcane_bolt.mana;
    expect(battle.skillMana(m, SKILLS.arcane_bolt)).toBe(Math.ceil(cost * 1.5));
    expect(battle.stat(m, 'mAtk')).toBe(Math.round(m.stats.mAtk * 1.25));
    const before = m.mp;
    battle.perform(m, 'arcane_bolt', e);
    expect(before - m.mp).toBe(Math.ceil(cost * 1.5));
  });

  it('Iron Will: +1% of base Defense per 1% missing Health (flat, before percentages), and half the injury after a battle', () => {
    const { battle, units: [w] } = setup([
      { c: hero('sword_shield', ['iron_will']), team: 'player', at: { x: 3, y: 3 } },
      { c: hero(), team: 'enemy', at: { x: 8, y: 3 } },
    ]);
    w.stats.defense = 100;
    expect(battle.stat(w, 'defense')).toBe(100);
    w.hp = Math.round(w.stats.health * 0.6);
    const bonus = 100 * (1 - w.hp / w.stats.health);
    expect(battle.stat(w, 'defense')).toBe(Math.round(100 + bonus));
    // Heroic Guard (+20% per stack) applies to base and bonus alike; Exposed still leaves none.
    w.statuses.push({ id: 'heroic_guard', name: 'Heroic Guard', debuff: false, stacks: 2, amount: 0, turns: 1, tick: 'start' });
    expect(battle.stat(w, 'defense')).toBe(Math.round((100 + bonus) * 1.4));
    w.statuses = [{ id: 'exposed', name: 'Exposed', debuff: true, stacks: 1, amount: 0, turns: 1, tick: 'start' }];
    expect(battle.stat(w, 'defense')).toBe(0);
    expect(injuryRatio(w.character)).toBe(0.5);
    expect(injuryRatio(hero())).toBe(1);
    expect(healthLoss(0.5, false, 0.5)).toBe(Math.round(healthLoss(0.5) / 2));
    expect(healthLoss(0, true, 0.5)).toBe(Math.round(healthLoss(0, true) / 2));
  });
});

/** A Lockdown holder (3,3) engaged with an enemy (4,3), on the enemy's turn. */
function locked(passives: string[] = ['lockdown'], resist = 0) {
  const { battle, units: [l, e] } = setup([
    { c: hero('sword_shield', passives), team: 'player', at: { x: 3, y: 3 } },
    { c: hero(), team: 'enemy', at: { x: 4, y: 3 } },
  ]);
  e.stats.resist = resist;
  battle.perform(l, 'basic_attack', e);
  expect(e.engagedWith).toBe(l.uid);
  battle.endPhase();
  return { battle, l, e };
}

describe('Lockdown', () => {
  it('an opportunity attack takes the movement AP, stops the unit there and Staggers it for its next turn', () => {
    const { battle, l, e } = locked();
    const events = battle.disengage(e);
    expect(events).toContainEqual(expect.objectContaining({ type: 'passive', target: l.uid, name: 'Lockdown' }));
    expect(e.engagedWith).toBeNull();
    expect(e).toMatchObject({ ap: 1, moved: true });
    expect(battle.canMove(e)).toBe(false);
    expect(battle.canUseSkill(e, 'basic_attack')).toBe(true); // it still has its action
    battle.endPhase();
    battle.endPhase();
    expect(e).toMatchObject({ ap: 1, moved: true }); // Staggered: another AP gone
    battle.endPhase();
    battle.endPhase();
    expect(e.ap).toBe(2);
  });

  it('without a movement AP left nothing more is taken, and Resist only stops the Stagger', () => {
    const { battle, e } = locked(['lockdown'], 1e9);
    e.moved = true;
    e.ap = 1;
    battle.disengage(e);
    expect(e.ap).toBe(1);
    expect(e.statuses.some((s) => s.id === 'staggered')).toBe(false);
    const again = locked(['lockdown'], 1e9);
    again.battle.disengage(again.e);
    expect(again.e).toMatchObject({ ap: 1, moved: true });
  });

  it('without it, a unit that breaks away can still move', () => {
    const { battle, e } = locked([]);
    battle.disengage(e);
    expect(battle.canMove(e)).toBe(true);
    expect(e.statuses).toEqual([]);
  });

  it('stops a push at the first tile', () => {
    for (const [passives, x] of [[['lockdown'], 5], [[], 6]] as const) {
      const { battle, units: [l, e, m] } = setup([
        { c: hero('sword_shield', [...passives]), team: 'player', at: { x: 3, y: 3 } },
        { c: hero(), team: 'enemy', at: { x: 4, y: 3 } },
        { c: hero('staff', [], 7, ['sonic_boom']), team: 'player', at: { x: 4, y: 1 } },
      ]);
      battle.perform(l, 'basic_attack', e);
      expect(battle.pushEnd(e, { x: 1, y: 0 }, 2, m).path).toHaveLength(x - 4);
      battle.perform(m, 'sonic_boom', e, { x: 5, y: 3 });
      expect(e.x).toBe(x);
      expect(e.engagedWith).toBeNull();
      expect(e.statuses.some((s) => s.id === 'staggered')).toBe(passives.length > 0);
    }
  });

  it('enemies held by it don\'t break away just to be stopped', () => {
    for (const passives of [['lockdown'], []]) {
      const { battle, e } = locked(passives);
      const bow = hero('longbow');
      e.character.weapon = bow.weapon;
      expect(shouldDisengage(battle, e)).toBe(!passives.length);
    }
  });
});

describe('Afflictor', () => {
  /** Kicks sand at an enemy with 50% Resist, with these rolls. */
  const blind = (passives: string[], rolls: number[], team: Team = 'enemy') => {
    const units = [makeUnit(hero('sword_shield', passives, 7, ['pocket_sand']), 'player', { x: 3, y: 3 }), makeUnit(hero(), team, { x: 4, y: 3 }), makeUnit(hero(), 'enemy', { x: 9, y: 6 })];
    units[1].stats.resist = 100;
    const battle = new Battle(openMap(), units, () => rolls.shift() ?? 0.99, NO_FOG);
    return { battle, u: units[0], t: units[1], events: () => battle.perform(units[0], 'pocket_sand', units[1]) };
  };
  const blinded = (x: ReturnType<typeof blind>) => {
    x.events();
    return x.t.statuses.some((s) => s.id === 'blind');
  };

  it('a resisted debuff rolls once more', () => {
    expect(blinded(blind([], [0.1, 0.9]))).toBe(false);
    expect(blinded(blind(['afflictor'], [0.1, 0.9]))).toBe(true);
    expect(blinded(blind(['afflictor'], [0.1, 0.1, 0.9]))).toBe(false); // only once
  });

  it('the shown chance to resist counts both rolls', () => {
    const { battle, u, t } = blind(['afflictor'], []);
    expect(battle.resistChance(t)).toBe(50);
    expect(battle.resistChance(t, u)).toBe(25);
  });

  it('a weapon enchantment\'s missed chance rolls again too', () => {
    const shot = (passives: string[]) => {
      const units = [makeUnit(hero('longbow', passives, 7, ['fire_weapon']), 'player', { x: 1, y: 3 }), makeUnit(hero(), 'enemy', { x: 5, y: 3 })];
      const rolls = [0.95, 0.5];
      const battle = new Battle(openMap(), units, () => rolls.shift() ?? 0.99, NO_FOG);
      battle.perform(units[0], 'fire_weapon', units[0]);
      battle.perform(units[0], 'bow_attack', units[1]);
      return units[1].statuses.some((s) => s.id === 'burn');
    };
    expect(shot([])).toBe(false);
    expect(shot(['afflictor'])).toBe(true);
  });
});

describe('Surge', () => {
  const pair = (passives = ['surge'], skills = ['heal', 'barrier']) => setup([
    { c: hero('staff', passives, 7, skills), team: 'player', at: { x: 3, y: 3 } },
    { c: hero(), team: 'player', at: { x: 5, y: 3 } },
    { c: hero(), team: 'enemy', at: { x: 9, y: 6 } },
  ]);

  it('a spell on an ally gives them +4 Movement this turn and a shield of 20% M.Atk for one', () => {
    const { battle, units: [m, a] } = pair();
    const move = battle.stat(a, 'movement');
    battle.perform(m, 'heal', a);
    expect(battle.stat(a, 'movement')).toBe(move + 4);
    expect(battle.shieldOf(a)).toBe(Math.round(battle.stat(m, 'mAtk') * 0.2));
    battle.endPhase();
    expect(battle.stat(a, 'movement')).toBe(move);
    expect(battle.shieldOf(a)).toBeGreaterThan(0); // it covers the enemy's turn
    battle.endPhase();
    expect(battle.shieldOf(a)).toBe(0);
  });

  it('adds to a Barrier, replaces its own shield, and does nothing for the caster', () => {
    const { battle, units: [m, a] } = pair();
    const extra = Math.round(battle.stat(m, 'mAtk') * 0.2);
    const barrier = battle.shieldAmount(m, battle.def(m, 'barrier'), a);
    battle.perform(m, 'barrier', a);
    expect(battle.shieldOf(a)).toBe(barrier + extra);
    m.acted = false;
    m.ap = 2;
    battle.perform(m, 'heal', a);
    expect(battle.shieldOf(a)).toBe(barrier + extra);
    const self = pair();
    self.battle.perform(self.units[0], 'heal', self.units[0]);
    expect(self.units[0].statuses).toEqual([]);
    const without = pair([]);
    without.battle.perform(without.units[0], 'heal', without.units[1]);
    expect(without.units[1].statuses).toEqual([]);
  });
});

describe('the order of percentages', () => {
  it('bonuses add up, then penalties multiply', () => {
    expect(pctFactor([])).toBe(1);
    expect(pctFactor([0.25, 0.25])).toBeCloseTo(1.5);
    expect(pctFactor([-0.25, -0.25])).toBeCloseTo(0.5625);
    expect(pctFactor([0.5, -0.25, 0.5])).toBeCloseTo(1.5);
    expect(pctFactor([-0.25, 0.5, 0.5])).toBeCloseTo(1.5); // the same in any order
    expect(pctFactor([1, -1])).toBe(0);
  });

  it('Amplify and Soul Ignition: +50% M.Atk; Blinded takes 30% off what that makes', () => {
    const { battle, units: [m] } = setup([
      { c: hero('staff', ['mana_burn'], 7), team: 'player', at: { x: 3, y: 3 } },
      { c: hero(), team: 'enemy', at: { x: 9, y: 6 } },
    ]);
    m.stats.mAtk = 1000;
    const on = (id: string) => m.statuses.push({ id, name: id, debuff: false, stacks: 1, amount: 0, turns: 1, tick: 'start' });
    on('soul_ignition');
    expect(battle.stat(m, 'mAtk')).toBe(1500);
    on('blind');
    expect(battle.stat(m, 'mAtk')).toBe(1050);
  });

  it('a blessing and traits add to each other, and to what the battle brings', () => {
    const c = hero('staff', ['mana_burn'], 7);
    c.traits = ['bookworm']; // +5% M.Atk, -5% P.Atk
    const base = makeUnit(hero('staff', [], 7), 'player', { x: 0, y: 0 }).stats;
    const m = makeUnit(c, 'player', { x: 3, y: 3 }, 0.1);
    expect(m.stats.mAtk).toBe(Math.round(base.mAtk * 1.15));
    expect(m.stats.pAtk).toBe(Math.round(base.pAtk * 1.1 * 0.95));
    const battle = new Battle(openMap(), [m, makeUnit(hero(), 'enemy', { x: 9, y: 6 })], makeRng(1), NO_FOG);
    m.stats.mAtk = 1150;
    expect(battle.stat(m, 'mAtk')).toBe(1400); // 1000 x (1 + 0.1 + 0.05 + 0.25)
  });
});

describe('skill adjustments', () => {
  it('Arcane Flux: 100% M.Atk, then bounces to the nearest other enemy within 2 tiles, 20% less of the full hit each time, until none', () => {
    expect(SKILLS.arcane_flux).toMatchObject({ ap: 'end', mana: 60, cooldown: 3, level: 4, range: 5, hits: [{ mAtk: 1 }] });
    expect(bounceScales(0.2)).toEqual([0.8, 0.6, 0.4, 0.2]);
    expect(SKILL_TREES.find((t) => t.id === 'arcanist')!.skills).toEqual(expect.arrayContaining(['arcane_flux', 'explosion_spell']));
    // A line of enemies 2 tiles apart: the first hit and 4 bounces; the 6th is never reached. One off to the side is too far.
    const { battle, units: [m, ...foes] } = setup([
      { c: hero('staff', [], 4, ['arcane_flux']), team: 'player', at: { x: 0, y: 3 } },
      ...[1, 3, 5, 7, 9, 11].map((x) => ({ c: hero(), team: 'enemy' as Team, at: { x, y: 3 } })),
      { c: hero(), team: 'enemy' as Team, at: { x: 2, y: 6 } },
    ], openMap(13, 7));
    const dmg = (u: typeof m) => u.stats.health - u.hp;
    const events = battle.perform(m, 'arcane_flux', foes[0]);
    expect(events.filter((ev) => ev.type === 'bounce').map((ev) => ev.type === 'bounce' && ev.target)).toEqual(foes.slice(1, 5).map((f) => f.uid));
    const full = dmg(foes[0]);
    expect(full).toBeGreaterThan(0);
    [0.8, 0.6, 0.4, 0.2].forEach((k, i) => expect(Math.abs(dmg(foes[i + 1]) - full * k)).toBeLessThanOrEqual(1));
    expect(dmg(foes[5])).toBe(0);
    expect(dmg(foes[6])).toBe(0);
    expect(m.acted).toBe(true);
  });

  it('Stealth: ends the turn, Stealthed until the start of your turn after next', () => {
    expect(SKILLS.stealth).toMatchObject({ ap: 'end', mana: 30, cooldown: 4, level: 1 });
    expect(SKILL_TREES.find((t) => t.id === 'assassin')!.skills).toContain('stealth');
    const { battle, units: [a] } = setup([
      { c: hero('dagger', [], 1, ['stealth']), team: 'player', at: { x: 1, y: 3 } },
      { c: hero(), team: 'enemy', at: { x: 8, y: 3 } },
    ]);
    battle.perform(a, 'stealth', a);
    expect(a.acted).toBe(true);
    expect(battle.isStealthed(a)).toBe(true);
    battle.endPhase(); // enemy turn
    battle.endPhase(); // your next turn: still hidden
    expect(battle.isStealthed(a)).toBe(true);
    battle.endPhase();
    expect(battle.isStealthed(a)).toBe(true);
    battle.endPhase(); // the turn after next: gone at its start
    expect(battle.isStealthed(a)).toBe(false);
  });

  it('no skill points past level 25: saves over the cap get points back, Body first', () => {
    const s = newCampaign(createCharacter('Main', '#3d7be0', 'sword_shield'), 'Testers', makeRng(1));
    const main = s.party[0];
    main.level = 30;
    main.skillIds = ['kick'];
    main.body = { health: 10, pAtk: 10, defense: 10 }; // 31 points: 5 over the cap's 26
    const r = parseSave(serializeSave(s));
    if (!r.ok) throw new Error(r.error);
    const loaded = r.state.party[0];
    expect(loaded.skillIds).toEqual(['kick']);
    expect(pointsUsed(loaded)).toBe(26);
    expect(skillPoints(loaded)).toBe(26);
  });
});
