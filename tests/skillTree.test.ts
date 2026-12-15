// Skill trees in play: ranks (a skill point each), upgrades that replace a skill, pick-one choices, and the battle
// using each unit's rank.
import { describe, expect, it } from 'vitest';
import { SKILLS } from '../src/data/content';
import { STAT_CONFIG } from '../src/data/stats';
import type { Character } from '../src/data/types';
import { Battle, makeUnit } from '../src/game/battle';
import {
  allSkills, createCharacter, freePoints, makeRng, pointsUsed, rankOf, rankedSkill, sanitizeLoadout, skillBarLayout, skillPoints, swapBarSlots,
} from '../src/game/character';
import type { BattleMap, Terrain } from '../src/game/grid';
import { randomAdventurer } from '../src/game/people';
import { learnBlock, learnSkill, nodeState, unlearnBlock, unlearnSkill } from '../src/game/skillTree';
import { parseSave, serializeSave } from '../src/game/save';
import { newCampaign } from '../src/game/city';

const NO_FOG = { ...STAT_CONFIG, vision: { enabled: false } };
const openMap = (w = 10, h = 7): BattleMap => ({ width: w, height: h, tiles: Array.from({ length: h }, () => Array<Terrain>(w).fill('grass')) });

function hero(level = 10, skillIds: string[] = []): Character {
  const c = createCharacter('H', '#3d7be0', 'sword_shield');
  c.level = level;
  c.skillIds = skillIds;
  return c;
}

describe('ranks', () => {
  it('each rank costs a skill point, up to the max rank', () => {
    const c = hero(10);
    expect(learnSkill(c, 'charge')).toBe(true);
    expect(learnSkill(c, 'charge')).toBe(true);
    expect(rankOf(c, 'charge')).toBe(2);
    expect(c.skillRanks).toEqual({ charge: 2 });
    expect(pointsUsed(c)).toBe(2);
    expect(learnSkill(c, 'charge')).toBe(true);
    expect(learnBlock(c, 'charge')).toMatch(/max rank/);
    expect(learnSkill(c, 'charge')).toBe(false);
    expect(nodeState(c, 'charge')).toBe('maxed');
    expect(freePoints(c)).toBe(skillPoints(c) - 3);
  });

  it('a skill plays at the rank its user has', () => {
    const c = hero(10, ['kick']);
    expect(rankedSkill(c, 'kick').hits![0].pAtk).toBe(0.4);
    learnSkill(c, 'kick');
    learnSkill(c, 'kick');
    expect(rankedSkill(c, 'kick').hits![0].pAtk).toBe(0.8);
    expect(rankedSkill(c, 'kick').mana).toBe(25);
    const foe = createCharacter('F', '#aa3333', 'sword_shield');
    const battle = new Battle(openMap(), [makeUnit(c, 'player', { x: 1, y: 1 }), makeUnit(foe, 'enemy', { x: 2, y: 1 })], makeRng(1), NO_FOG);
    const u = battle.units[0];
    expect(battle.skillMana(u, battle.def(u, 'kick'))).toBe(25);
    expect(battle.skillFor(u, SKILLS.kick).hits![0].pAtk).toBe(0.8);
  });

  it('heal uses grow with its rank', () => {
    const c = hero(10, ['heal']);
    learnSkill(c, 'heal');
    const battle = new Battle(openMap(), [makeUnit(c, 'player', { x: 1, y: 1 })], makeRng(1), NO_FOG);
    expect(battle.usesLeft(battle.units[0], 'heal')).toBe(SKILLS.heal.higherRanks![0].uses);
  });
});

describe('upgrades and choices', () => {
  it('an upgrade needs the skill it replaces, and replaces it on the bar and in battle', () => {
    const c = hero(10);
    expect(learnBlock(c, 'blitz')).toMatch(/needs Charge/);
    expect(nodeState(c, 'blitz')).toBe('skillLocked');
    learnSkill(c, 'charge');
    const slot = skillBarLayout(c).indexOf('charge');
    swapBarSlots(c, slot, slot); // the player's own layout is saved
    expect(learnSkill(c, 'blitz')).toBe(true);
    expect(allSkills(c)).toContain('blitz');
    expect(allSkills(c)).not.toContain('charge');
    expect(skillBarLayout(c)[slot]).toBe('blitz');
    expect(nodeState(c, 'charge')).toBe('replaced');
    // The original's points stay spent.
    expect(pointsUsed(c)).toBe(2);
  });

  it('an upgrade takes what it inherits from the rank of the skill it replaces', () => {
    const c = hero(10, ['charge', 'blitz']);
    expect(rankedSkill(c, 'blitz').mana).toBe(SKILLS.charge.mana + 20);
    c.skillRanks = { charge: 3 };
    const charge3 = SKILLS.charge.higherRanks![1];
    expect(rankedSkill(c, 'blitz').mana).toBe(charge3.mana + 20);
    expect(rankedSkill(c, 'blitz').rangeScale).toBe(charge3.rangeScale);
    expect(rankedSkill(c, 'blitz').hits).toEqual(charge3.hits);
  });

  it('a pick-one choice locks the other until it is unlearned', () => {
    const c = hero(10, ['charge', 'blitz']);
    expect(nodeState(c, 'heroic_leap')).toBe('notChosen');
    expect(learnBlock(c, 'heroic_leap')).toMatch(/choice with Blitz/);
    expect(unlearnSkill(c, 'blitz')).toBe(true);
    expect(learnSkill(c, 'heroic_leap')).toBe(true);
  });

  it("unlearning keeps the tree legal: a skill can't go while an upgrade needs it", () => {
    const c = hero(10, ['charge', 'blitz']);
    c.skillRanks = { charge: 2 };
    expect(unlearnSkill(c, 'charge')).toBe(true); // rank 2 → 1: Blitz needs any rank
    expect(rankOf(c, 'charge')).toBe(1);
    expect(unlearnBlock(c, 'charge')).toMatch(/Blitz needs Charge/);
    expect(unlearnSkill(c, 'charge')).toBe(false);
    unlearnSkill(c, 'blitz');
    expect(unlearnSkill(c, 'charge')).toBe(true);
    expect(c.skillIds).toEqual([]);
    expect(c.skillRanks).toBeUndefined();
  });

  it('level rows gate skills', () => {
    const c = hero(4, ['charge']);
    expect(nodeState(c, 'blitz')).toBe('levelLocked');
    expect(learnBlock(c, 'blitz')).toMatch(/level 5/);
  });
});

describe('keeping loadouts legal', () => {
  it('sanitizing drops broken picks: a second choice, an upgrade without its original, ranks over the max or the budget', () => {
    const c = hero(10, ['blitz', 'charge', 'heroic_leap', 'kick']);
    c.skillRanks = { kick: 9 };
    sanitizeLoadout(c);
    // Blitz and Heroic Leap are a choice: the first learned stays.
    expect(c.skillIds).toEqual(['blitz', 'charge', 'kick']);
    expect(c.skillRanks).toEqual({ kick: 3 });
    c.level = 2; // 3 points: Kick gives back its ranks first (last learned)
    sanitizeLoadout(c);
    expect(c.skillIds).toEqual(['charge', 'kick']);
    expect(pointsUsed(c)).toBeLessThanOrEqual(skillPoints(c));
  });

  it('saves keep ranks and load them back', () => {
    const c = hero(10, ['charge', 'kick']);
    c.skillRanks = { charge: 3 };
    const state = newCampaign(c, 'P', makeRng(2));
    const r = parseSave(serializeSave(state));
    if (!r.ok) throw new Error(r.error);
    const back = r.state.party[0];
    expect(back.skillRanks).toEqual({ charge: 3 });
    expect(rankOf(back, 'charge')).toBe(3);
  });

  it('random adventurers follow the rules (no two picks of one choice, upgrades after their skill)', () => {
    const rng = makeRng(7);
    for (let i = 0; i < 200; i++) {
      const c = randomAdventurer(1 + (i % 25), rng);
      const copy = JSON.parse(JSON.stringify(c)) as Character;
      sanitizeLoadout(copy);
      expect(copy.skillIds).toEqual(c.skillIds);
      expect(copy.skillRanks).toEqual(c.skillRanks);
      expect(pointsUsed(c)).toBeLessThanOrEqual(skillPoints(c));
    }
  });
});
