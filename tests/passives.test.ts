// Passive skills: their own tab with a slot at levels 7, 14 and 21 (a skill point each), and what each one does.
import { describe, expect, it } from 'vitest';
import { ARMORS, PASSIVE_LEVELS, PASSIVE_SKILLS, SKILLS, SKILL_TREES, WEAPONS, bounceScales, passiveSlotsForLevel } from '../src/data/content';
import { STAT_CONFIG } from '../src/data/stats';
import type { Character } from '../src/data/types';
import { Battle, makeUnit, type Team } from '../src/game/battle';
import { allSkills, createCharacter, freePoints, makeRng, pointsUsed, sanitizeLoadout, skillPoints } from '../src/game/character';
import { healthLoss, injuryRatio } from '../src/game/condition';
import { newCampaign } from '../src/game/city';
import type { BattleMap, Point, Terrain } from '../src/game/grid';
import { buildCharacter } from '../src/game/reference';
import { parseSave, serializeSave } from '../src/game/save';

STAT_CONFIG.base.defense = 0;
STAT_CONFIG.base.resist = 0;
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
    expect(PASSIVE_SKILLS).toEqual(expect.arrayContaining(['scout', 'mana_core', 'assassin', 'berserk', 'serial', 'soul_reaper', 'mana_burn', 'iron_will']));
  });

  it('one slot at each of levels 7, 14 and 21; only that many passives are in effect, and each costs a skill point', () => {
    expect([1, 6, 7, 13, 14, 20, 21, 30].map(passiveSlotsForLevel)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
    const c = hero('sword_shield', ['berserk', 'serial', 'scout', 'iron_will'], 14);
    expect(allSkills(c).filter((id) => SKILLS[id].target === 'passive')).toEqual(['berserk', 'serial']);
    sanitizeLoadout(c);
    expect(c.passiveIds).toEqual(['berserk', 'serial']);
    expect(pointsUsed(c)).toBe(2);
    expect(freePoints(c)).toBe(skillPoints(c) - 2);
    // No points left for a passive: it's dropped (tree skills keep theirs).
    const full = hero('sword_shield', ['berserk'], 7, ['kick', 'engage', 'charge', 'tough_it_out', 'blitz', 'heroic_leap', 'pocket_sand', 'sucker_punch']);
    sanitizeLoadout(full);
    expect(full.skillIds.length).toBe(8);
    expect(full.passiveIds).toBeUndefined();
    c.level = 6;
    sanitizeLoadout(c);
    expect(c.passiveIds).toBeUndefined();
  });

  it('older saves: passives learned in the trees move to the Passives tab (keeping their point) while slots last', () => {
    const s = newCampaign(createCharacter('Main', '#3d7be0', 'sword_shield'), 'Testers', makeRng(1));
    const main = s.party[0];
    main.level = 7;
    main.skillIds = ['kick', 'fighting_spirit', 'scout'];
    const r = parseSave(serializeSave(s));
    if (!r.ok) throw new Error(r.error);
    const loaded = r.state.party[0];
    expect(loaded.skillIds).toEqual(['kick']);
    expect(loaded.passiveIds).toEqual(['fighting_spirit']);
    expect(pointsUsed(loaded)).toBe(2); // Scout had no slot: unlearned, its point back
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

  it('Berserk: a kill restores 25% of missing Health and mana', () => {
    const { battle, units: [b, e] } = setup([
      { c: hero('sword_shield', ['berserk']), team: 'player', at: { x: 3, y: 3 } },
      { c: hero(), team: 'enemy', at: { x: 4, y: 3 } },
      { c: hero(), team: 'enemy', at: { x: 8, y: 3 } },
    ]);
    b.hp = b.stats.health - 100;
    b.mp = b.stats.mana - 40;
    e.hp = 1;
    battle.perform(b, 'basic_attack', e);
    expect(b.hp).toBe(b.stats.health - 75);
    expect(b.mp).toBe(b.stats.mana - 30);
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

  it('Mana Burn: mana costs +50% (rounded up), +25% M.Atk', () => {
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

describe('skill adjustments', () => {
  it('Flux: 100% M.Atk, then bounces to the nearest other enemy within 2 tiles, 20% less of the full hit each time, until none', () => {
    expect(SKILLS.flux).toMatchObject({ ap: 'end', mana: 60, cooldown: 3, level: 4, range: 5, hits: [{ mAtk: 1 }] });
    expect(bounceScales(0.2)).toEqual([0.8, 0.6, 0.4, 0.2]);
    expect(SKILL_TREES.find((t) => t.id === 'arcanist')!.skills).toEqual(expect.arrayContaining(['flux', 'explosion_spell']));
    // A line of enemies 2 tiles apart: the first hit and 4 bounces; the 6th is never reached. One off to the side is too far.
    const { battle, units: [m, ...foes] } = setup([
      { c: hero('staff', [], 4, ['flux']), team: 'player', at: { x: 0, y: 3 } },
      ...[1, 3, 5, 7, 9, 11].map((x) => ({ c: hero(), team: 'enemy' as Team, at: { x, y: 3 } })),
      { c: hero(), team: 'enemy' as Team, at: { x: 2, y: 6 } },
    ], openMap(13, 7));
    const dmg = (u: typeof m) => u.stats.health - u.hp;
    const events = battle.perform(m, 'flux', foes[0]);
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

  it('no skill points past level 25: older saves over the cap get points back, Body first', () => {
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
