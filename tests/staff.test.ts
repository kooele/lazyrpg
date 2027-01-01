// The Staff's skills: Magic Bolt, Focus, Meditate, Quick Cast (from the Arcane tree) and Gentle Hand.
import { describe, expect, it } from 'vitest';
import { SKILLS, SKILL_TREES, skillStatText } from '../src/data/content';
import { STAT_CONFIG } from '../src/data/stats';
import type { Character } from '../src/data/types';
import { bestAction, runAiTurn } from '../src/game/ai';
import { Battle, makeUnit, type Team, type Unit } from '../src/game/battle';
import { allSkills, createCharacter, makeRng } from '../src/game/character';
import type { BattleMap, Terrain } from '../src/game/grid';
import { learnBlock, learnSkill } from '../src/game/skillTree';

// No spacing, and no random resists.
STAT_CONFIG.spacing.attackPenalty = 0;
const NO_FOG = { ...STAT_CONFIG, vision: { enabled: false } };

const openMap = (w = 12, h = 7): BattleMap => ({ width: w, height: h, tiles: Array.from({ length: h }, () => Array<Terrain>(w).fill('grass')) });

function hero(weapon = 'staff', skillIds: string[] = [], level = 12): Character {
  const c = createCharacter('H', '#3d7be0', weapon);
  Object.assign(c, { skillIds, level, morale: 100 });
  return c;
}

function setup(specs: [Character, Team, number, number][]) {
  const units = specs.map(([c, team, x, y]) => makeUnit(c, team, { x, y }));
  for (const u of units) Object.assign(u.stats, { resist: 0, health: 5000, mana: 1000, defense: 100 });
  for (const u of units) Object.assign(u, { hp: 5000, mp: 1000 });
  return { battle: new Battle(openMap(), units, makeRng(1), NO_FOG), units };
}

const has = (u: Unit, id: string) => u.statuses.find((s) => s.id === id);

describe('Staff', () => {
  it('costs and choices; Magic Bolt is learned now, and Quick Cast left the Arcane tree', () => {
    const costs = (id: string) => [SKILLS[id].ap, SKILLS[id].mana, SKILLS[id].cooldown, SKILLS[id].level];
    expect(['magic_bolt', 'focus', 'meditate', 'quick_cast'].map(costs)).toEqual([[2, 20, 1, 1], [1, 0, 2, 3], [2, 0, 0, 5], [0, 30, 2, 5]]);
    const ranks = [SKILLS.magic_bolt, ...SKILLS.magic_bolt.higherRanks!];
    expect(ranks.map((s) => [s.hits, s.mana])).toEqual([[[{ pAtk: 0.5, mAtk: 0.5 }], 20], [[{ pAtk: 0.6, mAtk: 0.6 }], 30], [[{ pAtk: 0.7, mAtk: 0.7 }], 40]]);
    expect([SKILLS.magic_bolt.range, SKILLS.meditate.uses, SKILLS.gentle_hand.level]).toEqual([5, 4, 9]);
    expect(allSkills(hero())).not.toContain('magic_bolt');
    expect(SKILL_TREES.some((t) => t.skills.includes('quick_cast'))).toBe(false);
    expect(SKILL_TREES.filter((t) => t.tab === 'mage').map((t) => [t.id, t.name])).toEqual([['arcane', 'Arcane'], ['elemental', 'Elemental'], ['holy', 'Holy']]);
    const c = hero();
    expect(learnSkill(c, 'meditate')).toBe(true);
    expect(learnBlock(c, 'quick_cast')).toMatch(/choice with Meditate/);
    expect(learnBlock(hero('sword'), 'quick_cast')).toBe('Quick Cast needs a Staff.');
  });

  it('Focus: the next attack this turn ignores half the Armor, whatever it is, and then it is gone', () => {
    const { battle, units: [u, e, e2] } = setup([[hero('staff', ['focus', 'arcane_bolt', 'magic_bolt', 'ignite']), 'player', 1, 3], [hero('sword'), 'enemy', 5, 3], [hero('sword'), 'enemy', 2, 3]]);
    // 100 Armor halves damage; 50 takes a third off.
    const atk = battle.stat(u, 'mAtk');
    battle.perform(u, 'focus', u);
    expect([u.ap, u.mp, has(u, 'focused')?.turns]).toEqual([2, 1000, 1]);
    expect(battle.previewHits(u, SKILLS.arcane_bolt, e)).toEqual([Math.round(atk / 1.5)]);
    battle.perform(u, 'arcane_bolt', e);
    expect([5000 - e.hp, has(u, 'focused')]).toEqual([Math.round(atk / 1.5), undefined]);
    u.ap = 2;
    battle.perform(u, 'basic_attack', e2); // the staff itself
    expect(5000 - e2.hp).toBe(battle.hitDamage(u, e2, { pAtk: 1 }));
    // Unused, it goes with the turn.
    const idle = setup([[hero('staff', ['focus']), 'player', 1, 3], [hero('sword'), 'enemy', 9, 3]]);
    idle.battle.perform(idle.units[0], 'focus', idle.units[0]);
    idle.battle.endPhase();
    expect(has(idle.units[0], 'focused')).toBeUndefined();
  });

  it('Focus goes into spells that land later or go on for turns', () => {
    for (const id of ['lightning_strike', 'firestorm'] as const) {
      const hurt = (focus: boolean) => {
        const { battle, units: [u, e] } = setup([[hero('staff', ['focus', id]), 'player', 1, 3], [hero('sword'), 'enemy', 5, 3]]);
        if (focus) battle.perform(u, 'focus', u);
        u.ap = 3;
        battle.perform(u, id, e);
        expect(has(u, 'focused')).toBeUndefined();
        const hits: number[] = [];
        const note = (events: ReturnType<Battle['endPhase']>) => hits.push(...events.flatMap((x) => (x.type === 'damage' && x.cause === 'zone' ? [x.amount] : [])));
        note(battle.endPhase());
        note(battle.endPhase());
        return hits;
      };
      const [plain, focused] = [hurt(false), hurt(true)];
      expect(plain.length, id).toBeGreaterThan(0);
      expect(focused, id).toEqual(plain.map((n) => expect.closeTo(n * (200 / 150), -0.5)));
    }
  });

  it('Meditate: 20% of max mana back for 2 AP, 4 times a battle', () => {
    const { battle, units: [u] } = setup([[hero('staff', ['meditate']), 'player', 1, 3], [hero('sword'), 'enemy', 9, 3]]);
    u.mp = 50;
    expect(battle.perform(u, 'meditate', u)).toContainEqual({ type: 'passive', target: u.uid, name: 'Meditate', text: '+200 MP' });
    expect([u.mp, u.ap, battle.usesLeft(u, 'meditate')]).toEqual([250, 1, 3]);
    for (const mp of [450, 650]) {
      u.ap = 2;
      battle.perform(u, 'meditate', u); // no cooldown
      expect(u.mp).toBe(mp);
    }
    u.ap = 2;
    u.mp = 900;
    battle.perform(u, 'meditate', u);
    expect(u.mp).toBe(1000); // never past the max
    u.ap = 2;
    expect(battle.canUseSkill(u, 'meditate')).toBe(false);
    expect(skillStatText(SKILLS.meditate)).toBe('Effect: 20% of your max mana back\nAP: 2 AP\nUses: 4 per Battle');
  });

  it('Gentle Hand: half damage to your own side, full to the enemy', () => {
    const blast = (skills: string[]) => {
      const { battle, units: [u, ally, foe] } = setup([[hero('staff', ['smite', ...skills]), 'player', 1, 3], [hero('sword'), 'player', 5, 3], [hero('sword'), 'enemy', 5, 4]]);
      battle.perform(u, 'smite', ally);
      return [5000 - ally.hp, 5000 - foe.hp];
    };
    const plain = blast([]);
    expect(plain[0]).toBe(plain[1]);
    expect(blast(['gentle_hand'])).toEqual([expect.closeTo(plain[0] / 2, -0.5), plain[1]]);
  });

  it('the AI focuses before a spell, and meditates only once it is out of mana', () => {
    const cast = setup([[hero('staff', ['focus', 'arcane_bolt']), 'player', 1, 3], [hero('sword'), 'enemy', 5, 3]]);
    cast.units[0].moved = true;
    expect(bestAction(cast.battle, cast.units[0])?.id).toBe('focus');
    runAiTurn(cast.battle, cast.units[0]);
    expect(5000 - cast.units[1].hp).toBe(Math.round(cast.battle.stat(cast.units[0], 'mAtk') / 1.5));
    const { battle, units: [u] } = setup([[hero('staff', ['meditate', 'arcane_bolt']), 'player', 1, 3], [hero('sword'), 'enemy', 5, 3]]);
    expect(bestAction(battle, u)?.id).toBe('arcane_bolt');
    u.mp = 10;
    expect(bestAction(battle, u)?.id).toBe('meditate');
  });
});
