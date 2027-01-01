// The weapons' own skill trees: what each teaches, and what happens to it when the weapon changes.
import { describe, expect, it } from 'vitest';
import equipmentJson from '../src/data/equipment.json';
import skillsJson from '../src/data/skills.json';
import { SKILLS, SKILL_TREES, TREE_SKILLS, WEAPON_SKILLS, WEAPON_TREES, parseContent } from '../src/data/content';
import type { Character } from '../src/data/types';
import { allSkills, choiceWith, createCharacter, freePoints, makeRng, pointsUsed, rankOf, sanitizeLoadout, skillPoints, skillShift, takeOff, wear } from '../src/game/character';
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
  it('each weapon but the Staff teaches skills of its own; Weapon Master is gone', () => {
    expect(Object.fromEntries(Object.entries(WEAPON_TREES).map(([w, t]) => [w, t!.skills]))).toEqual({
      sword: ['double_strike', 'parry', 'execute', 'shield_slam', 'single_combat', 'blade_dance'],
      mace: ['mace_sunder', 'concuss', 'brutalize', 'shield_slam', 'deep_dents', 'earthshaker'],
      dagger: ['backstab', 'sidestep', 'life_risking_strike', 'dagger_poisoned_blade', 'rhythm', 'in_the_zone'],
      greatsword: ['greatsword_cleave', 'wind_up', 'execute', 'life_risking_strike', 'brutalize', 'room_to_swing', 'whirlwind'],
      spear: ['power_strike', 'butt_strike', 'spear_set_spear', 'hook', 'keep_away', 'impale'],
      bow: ['double_strike', 'snap_shot', 'scatter', 'piercing_shot', 'light_feet', 'steady', 'in_the_zone'],
    });
    expect(SKILL_TREES.filter((t) => t.tab === 'warrior').map((t) => [t.name, t.skills.length])).toEqual([['Vanguard', 4], ['Infighter', 4], ['Assassin', 4]]);
    for (const id of Object.keys(WEAPON_SKILLS)) expect(TREE_SKILLS).toContain(id);
    expect(['double_strike', 'power_strike', 'backstab', 'execute', 'shield_slam', 'brutalize', 'life_risking_strike', 'in_the_zone'].map((id) => SKILLS[id].level)).toEqual([1, 1, 1, 5, 5, 5, 5, 12]);
  });

  it('broken trees are rejected', () => {
    const bad = (edit: (d: Record<string, any>) => void, eq: unknown = equipmentJson) => {
      const d = JSON.parse(JSON.stringify(skillsJson));
      edit(d);
      return () => parseContent(d, eq);
    };
    expect(bad((d) => { d.weaponTrees.halberd = { skills: ['execute'] }; })).toThrow(/weaponTrees.halberd.*not a weapon/);
    expect(bad((d) => { d.weaponTrees.spear.skills.push('flying_kick'); })).toThrow(/weaponTrees.spear.skills\[6\]/);
    expect(bad((d) => { d.weaponTrees.spear.skills.push('charge'); })).toThrow(/"charge" is already in "skillTrees"/);
    expect(bad((d) => { d.weaponTrees.sword.choices = [['execute']]; })).toThrow(/needs at least two/);
    expect(bad((d) => { d.weaponTrees.sword.choices = [['execute', 'brutalize']]; })).toThrow(/not in this weapon's skills/);
    expect(bad((d) => { d.skills.shield_slam.needsOffhand = 'buckler'; })).toThrow(/needsOffhand.*not an off hand/);
    const free = JSON.parse(JSON.stringify(equipmentJson));
    free.offhands.shield.skills.push('shield_slam');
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
    expect(choiceWith(hero('sword'), 'execute')).toEqual(['shield_slam']);
    expect(choiceWith(hero('greatsword'), 'execute')).toEqual(['life_risking_strike', 'brutalize']);
    expect(choiceWith(hero('dagger'), 'life_risking_strike')).toEqual(['dagger_poisoned_blade']);
    const c = hero('greatsword');
    learn(c, 'execute');
    expect(nodeState(c, 'brutalize')).toBe('notChosen');
    expect(learnBlock(c, 'brutalize')).toMatch(/choice with Execute/);
  });

  it('Shield Slam takes a shield to learn and to use; without one it is kept but out of reach', () => {
    const c = hero('sword');
    expect(learnBlock(c, 'shield_slam')).toBe('Shield Slam needs a Shield in the other hand.');
    expect(nodeState(c, 'shield_slam')).toBe('skillLocked');
    wear(c, 'offhand', gear('shield'));
    learn(c, 'shield_slam');
    expect(allSkills(c)).toContain('shield_slam');
    wear(c, 'offhand', gear('dagger'));
    expect(c.skillIds).toEqual(['shield_slam']);
    expect(allSkills(c)).not.toContain('shield_slam');
    wear(c, 'weapon', gear('mace'));
    expect(c.skillIds).toEqual(['shield_slam']); // the Mace teaches it too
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
    learn(c, 'double_strike', 'shield_slam');
    wear(c, 'weapon', gear('sword', 'masterwork'));
    wear(c, 'offhand', gear('dagger'));
    expect([c.skillIds, c.weaponSkills]).toEqual([['double_strike', 'shield_slam'], undefined]);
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
