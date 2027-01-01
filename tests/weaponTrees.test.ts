// The weapons' own skill trees: what each teaches, and what happens to it when the weapon changes.
import { describe, expect, it } from 'vitest';
import equipmentJson from '../src/data/equipment.json';
import skillsJson from '../src/data/skills.json';
import { SKILLS, SKILL_TREES, TREE_SKILLS, WEAPON_SKILLS, WEAPON_TREES, parseContent } from '../src/data/content';
import type { Character } from '../src/data/types';
import { choiceWith, createCharacter, freePoints, makeRng, pointsUsed, rankOf, sanitizeLoadout, skillPoints, skillShift, takeOff, wear } from '../src/game/character';
import { newCampaign } from '../src/game/city';
import { classOf } from '../src/game/classes';
import { gear } from '../src/game/gear';
import { equipItem, addItem, takeGear } from '../src/game/inventory';
import { handOverText, type HandOver } from '../src/game/gifts';
import { randomAdventurer } from '../src/game/people';
import { parseSave, serializeSave } from '../src/game/save';
import { learnBlock, learnSkill, nodeState } from '../src/game/skillTree';
import { buyGear } from '../src/game/smithy';

function hero(weapon: string, level = 12, offhand = ''): Character {
  const c = createCharacter('H', '#3d7be0', weapon, undefined, undefined, 'leather', offhand);
  c.level = level;
  return c;
}
/** Learn these in order (a skill listed again is its next rank); each must work. */
const learn = (c: Character, ...ids: string[]) => ids.forEach((id) => expect(learnSkill(c, id), `${id}: ${learnBlock(c, id)}`).toBe(true));

describe('weapon tree data', () => {
  it('each weapon teaches skills of its own; Weapon Master is gone', () => {
    expect(Object.fromEntries(Object.entries(WEAPON_TREES).map(([w, t]) => [w, t!.skills]))).toEqual({
      sword: ['double_strike', 'parry', 'execute', 'lunge', 'blade_dance', 'single_combat'],
      mace: ['mace_sunder', 'concuss', 'brutalize', 'concussive_slam', 'earthshaker', 'deep_dents'],
      dagger: ['backstab', 'sidestep', 'life_risking_strike', 'dagger_poisoned_blade', 'in_the_zone', 'rhythm'],
      greatsword: ['greatsword_cleave', 'wind_up', 'execute', 'life_risking_strike', 'brutalize', 'whirlwind', 'room_to_swing'],
      spear: ['power_strike', 'butt_strike', 'spear_set_spear', 'hook', 'circle_swing_spear', 'impale', 'keep_away'],
      bow: ['double_strike', 'snap_shot', 'aim', 'scatter', 'piercing_shot', 'in_the_zone', 'light_feet', 'steady'],
      staff: ['magic_bolt', 'focus', 'shared_light', 'magic_shield', 'meditate', 'quick_cast', 'gentle_hand', 'manaflow'],
    });
    // A row each: level 1, 3, 5 (a pick-one), 7 (the finisher) and 9 (the mastery). The Staff helps other magic along, and has no finisher.
    for (const [w, t] of Object.entries(WEAPON_TREES)) expect([...new Set(t!.skills.map((id) => SKILLS[id].level))], w).toEqual(w === 'staff' ? [1, 3, 5, 9] : [1, 3, 5, 7, 9]);
    for (const t of Object.values(WEAPON_TREES)) for (const id of t!.skills) expect(SKILLS[id].tags.includes('mastery'), id).toBe(SKILLS[id].level === 9);
    expect(SKILL_TREES.filter((t) => t.tab === 'warrior').map((t) => [t.name, t.skills.length])).toEqual([['Vanguard', 4], ['Infighter', 4], ['Assassin', 4]]);
    for (const id of Object.keys(WEAPON_SKILLS)) expect(TREE_SKILLS).toContain(id);
  });

  it('broken trees are rejected', () => {
    const bad = (edit: (d: Record<string, any>) => void, eq: unknown = equipmentJson) => {
      const d = JSON.parse(JSON.stringify(skillsJson));
      edit(d);
      return () => parseContent(d, eq);
    };
    expect(bad((d) => { d.weaponTrees.halberd = { skills: ['execute'] }; })).toThrow(/weaponTrees.halberd.*not a weapon/);
    expect(bad((d) => { d.weaponTrees.spear.skills.push('flying_kick'); })).toThrow(/weaponTrees.spear.skills\[7\]/);
    expect(bad((d) => { d.weaponTrees.spear.skills.push('charge'); })).toThrow(/"charge" is already in "skillTrees"/);
    expect(bad((d) => { d.weaponTrees.sword.choices = [['execute']]; })).toThrow(/needs at least two/);
    expect(bad((d) => { d.weaponTrees.sword.choices = [['execute', 'brutalize']]; })).toThrow(/not in this weapon's skills/);
    const free = JSON.parse(JSON.stringify(equipmentJson));
    free.offhands.shield.skills.push('execute');
    expect(bad(() => undefined, free)).toThrow(/learned in a weapon tree/);
  });
});

describe('learning from a weapon', () => {
  it('takes that weapon in hand, its level and a point a rank', () => {
    const c = hero('sword', 4);
    expect(learnBlock(c, 'power_strike')).toBe('Power Strike needs a Spear.');
    expect(learnBlock(c, 'brutalize')).toBe('Brutalize needs a Mace or Greatsword.');
    expect(learnBlock(c, 'execute')).toMatch(/unlocks at level 5/);
    learn(c, 'double_strike', 'double_strike', 'double_strike');
    expect([rankOf(c, 'double_strike'), pointsUsed(c)]).toEqual([3, 3]);
    expect(learnBlock(hero('staff'), 'double_strike')).toMatch(/needs a Sword or Bow/);
    expect(learnBlock(hero(''), 'double_strike')).toMatch(/needs a Sword or Bow/);
  });

  it('each weapon has pick-ones of its own', () => {
    expect(choiceWith(hero('sword'), 'execute')).toEqual(['lunge']);
    expect(choiceWith(hero('spear'), 'circle_swing_spear')).toEqual(['spear_set_spear', 'hook']);
    expect(choiceWith(hero('bow'), 'aim')).toEqual(['snap_shot']);
    expect(choiceWith(hero('staff'), 'meditate')).toEqual(['quick_cast']);
    expect(choiceWith(hero('greatsword'), 'execute')).toEqual(['life_risking_strike', 'brutalize']);
    expect(choiceWith(hero('dagger'), 'life_risking_strike')).toEqual(['dagger_poisoned_blade']);
    const c = hero('greatsword');
    learn(c, 'execute');
    expect(nodeState(c, 'brutalize')).toBe('notChosen');
    expect(learnBlock(c, 'brutalize')).toMatch(/choice with Execute/);
  });
});

describe('changing weapon', () => {
  it('gives back what only the old one teaches, keeps what both do, and remembers the rest for next time', () => {
    const c = hero('sword');
    learn(c, 'charge', 'double_strike', 'double_strike', 'execute');
    const before = { ...c };
    wear(c, 'weapon', gear('bow'));
    expect(c.skillIds).toEqual(['charge', 'double_strike']);
    expect([rankOf(c, 'double_strike'), pointsUsed(c)]).toEqual([2, 3]);
    expect(skillShift(before, c)).toEqual(['Unlearned: Execute (1 skill point back)']);
    const bow = { ...c };
    wear(c, 'weapon', gear('spear'));
    expect(c.skillIds).toEqual(['charge']);
    expect(skillShift(bow, c)).toEqual(['Unlearned: Double Strike (2 skill points back)']);
    learn(c, 'power_strike');
    // Back to the sword: what it had taught is learned again.
    const spear = { ...c };
    wear(c, 'weapon', gear('sword', 'fine'));
    expect([c.skillIds, c.skillRanks]).toEqual([['charge', 'double_strike', 'execute'], { double_strike: 2 }]);
    expect(skillShift(spear, c)).toEqual(['Unlearned: Power Strike (1 skill point back)', 'Learned again: Double Strike, Execute']);
    expect(c.weaponSkills).toEqual({ bow: { double_strike: 2 }, spear: { power_strike: 1 } });
  });

  it('a better one of the same weapon, or another off hand, changes nothing', () => {
    const c = hero('sword', 12, 'shield');
    learn(c, 'double_strike', 'execute');
    wear(c, 'weapon', gear('sword', 'masterwork'));
    wear(c, 'offhand', gear('dagger'));
    expect([c.skillIds, c.weaponSkills]).toEqual([['double_strike', 'execute'], undefined]);
  });

  it('only as much is learned again as there are points for', () => {
    const c = hero('sword', 3); // 4 points
    learn(c, 'double_strike', 'double_strike', 'double_strike');
    wear(c, 'weapon', gear('mace'));
    learn(c, 'charge', 'charge');
    expect(freePoints(c)).toBe(2);
    wear(c, 'weapon', gear('sword'));
    expect([rankOf(c, 'charge'), rankOf(c, 'double_strike'), freePoints(c)]).toEqual([2, 2, 0]);
  });

  it("the original isn't touched when trying a weapon on a copy", () => {
    const c = hero('sword');
    learn(c, 'double_strike', 'double_strike');
    const was = JSON.stringify(c);
    wear({ ...c }, 'weapon', gear('spear'));
    expect(JSON.stringify(c)).toBe(was);
  });

  it('hand-overs and the stash say what it did', () => {
    const s = newCampaign(hero('sword'), 'Testers', makeRng(1));
    const main = s.party[0];
    s.gold = 1000;
    learn(main, 'double_strike');
    const r = buyGear(s, main.id, 'weapon', 'spear', 'crude') as HandOver;
    expect(handOverText(main, r)).toBe('The Crude Sword it replaces is in the stash. Unlearned: Double Strike (1 skill point back).');
    expect(equipItem(s, main.id, s.inventory[0].id)).toBeNull();
    expect(main.skillIds).toEqual(['double_strike']);
    addItem(s, 'armor', gear('mail'), main.id);
    takeGear(s, main);
    expect([main.weapon, main.skillIds]).toEqual([null, []]);
    expect(main.weaponSkills).toEqual({ sword: { double_strike: 1 } });
  });
});

describe('saves and slaves', () => {
  it('a save keeps what other weapons had taught, and drops what no longer fits', () => {
    const c = hero('sword');
    learn(c, 'double_strike', 'double_strike');
    wear(c, 'weapon', gear('spear'));
    learn(c, 'power_strike');
    const state = newCampaign(c, 'P', makeRng(2));
    const r = parseSave(serializeSave(state));
    if (!r.ok) throw new Error(r.error);
    expect(r.state.party[0]).toEqual(state.party[0]);
    // A skill the weapon doesn't teach (saved before the weapons had trees) is unlearned, its points back.
    const old = JSON.parse(serializeSave(state));
    old.party[0].skillIds = ['charge', 'double_strike', 'in_the_zone', 'power_strike'];
    old.party[0].skillRanks = { double_strike: 3 };
    old.party[0].weaponSkills = { sword: { double_strike: 9, charge: 1, nonsense: 1 }, halberd: { execute: 1 }, mace: {} };
    const r2 = parseSave(JSON.stringify(old));
    if (!r2.ok) throw new Error(r2.error);
    const back = r2.state.party[0];
    expect([back.skillIds, back.skillRanks, back.weaponSkills]).toEqual([['charge', 'power_strike'], undefined, { sword: { double_strike: 3 } }]);
    expect(freePoints(back)).toBe(skillPoints(back) - 2);
  });

  it('a slave comes without their weapon and its skills, and knows them again with one in hand', () => {
    const rng = makeRng(4);
    for (let i = 0; i < 40; i++) {
      const c = randomAdventurer(8, rng, { classId: 'rogue', unarmed: true });
      expect(c.skillIds.some((id) => WEAPON_SKILLS[id])).toBe(false);
      expect(classOf(c)).toBe('rogue');
      const free = freePoints(c);
      const knew = c.weaponSkills!.dagger;
      expect(free).toBe(Object.values(knew).reduce((a, b) => a + b, 0));
      wear(c, 'weapon', gear('dagger'));
      expect(Object.fromEntries(Object.keys(knew).map((id) => [id, rankOf(c, id)]))).toEqual(knew);
      expect(freePoints(c)).toBe(0);
      const copy = JSON.parse(JSON.stringify(c)) as Character;
      sanitizeLoadout(copy);
      expect(copy).toEqual(c);
      expect(takeOff(c, 'weapon')).toEqual(gear('dagger'));
      expect(freePoints(c)).toBe(free);
    }
  });
});
