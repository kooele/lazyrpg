// The Staff's skills: Magic Bolt, Focus and Shared Light, Meditate and Quick Cast (from the Arcane tree), Flashpoint and
// Double Cast, Gentle Hand and Manaflow.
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
    expect(['shared_light', 'flashpoint', 'double_cast', 'manaflow'].map(costs)).toEqual([[1, 20, 2, 3], [3, 70, 5, 7], [1, 50, 4, 7], [2, 0, 0, 9]]);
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

  it('Focus halves Resist for the debuffs too, those of a spell that lands later included', () => {
    const { battle, units: [u, e] } = setup([[hero('staff', ['focus', 'ignite', 'lightning_strike', 'pocket_sand']), 'player', 1, 3], [hero('sword'), 'enemy', 5, 3]]);
    e.stats.resist = 100; // 50%; at 50, a third
    expect(battle.resistChance(e, u)).toBe(50);
    battle.perform(u, 'focus', u);
    expect(battle.resistChance(e, u)).toBe(33);
    battle.perform(u, 'ignite', e);
    expect([has(u, 'focused'), battle.resistChance(e, u)]).toEqual([undefined, 50]);
    // How often Lightning Strike shocks, cast with it or not.
    const shocks = (focus: boolean) => Array.from({ length: 300 }, (_, i) => {
      const units = [makeUnit(hero('staff', ['focus', 'lightning_strike']), 'player', { x: 1, y: 3 }), makeUnit(hero('sword'), 'enemy', { x: 5, y: 3 })];
      for (const x of units) Object.assign(x.stats, { resist: 100, health: 5000 });
      for (const x of units) x.hp = 5000;
      const b = new Battle(openMap(), units, makeRng(i + 1), NO_FOG);
      if (focus) b.perform(units[0], 'focus', units[0]);
      b.perform(units[0], 'lightning_strike', units[1]);
      b.endPhase();
      b.endPhase();
      return has(units[1], 'shocked') ? 1 : 0;
    }).reduce((n: number, x) => n + x, 0) / 300;
    expect(shocks(false)).toBeCloseTo(0.5, 0.7);
    expect(shocks(true)).toBeCloseTo(0.667, 0.7);
    expect(shocks(true)).toBeGreaterThan(shocks(false) + 0.08);
  });

  it('Shared Light: the next heal or shield also goes, at half, to the friend nearest its target', () => {
    const { battle, units: [u, a, near, far] } = setup([
      [hero('staff', ['shared_light', 'heal', 'barrier', 'magic_bolt']), 'player', 1, 3], [hero('sword'), 'player', 4, 3], [hero('sword'), 'player', 5, 3], [hero('sword'), 'player', 4, 6], [hero('sword'), 'enemy', 11, 3],
    ]);
    for (const x of [u, a, near, far]) x.hp = 1000;
    const amount = battle.healAmount(u, SKILLS.heal, a);
    battle.perform(u, 'shared_light', u);
    expect([u.ap, battle.sharedWith(a)]).toEqual([2, near]);
    battle.perform(u, 'heal', a);
    expect([a, near, far, u].map((x) => x.hp - 1000)).toEqual([amount, expect.closeTo(amount / 2, -0.5), 0, 0]);
    expect(has(u, 'shared_light')).toBeUndefined();
    // A shield the same way; the caster counts as a friend, and an attack leaves it be.
    Object.assign(u, { ap: 3, cooldowns: {} });
    battle.perform(u, 'shared_light', u);
    const shield = battle.shieldAmount(u, SKILLS.barrier, near);
    Object.assign(near, { x: 2, y: 3 });
    battle.perform(u, 'barrier', near);
    expect([near, u, a].map((x) => battle.shieldOf(x))).toEqual([shield, expect.closeTo(shield / 2, -0.5), 0]);
  });

  it('Flashpoint: every Burning enemy explodes and every Chilled one freezes, wherever they are, Resist or not', () => {
    const { battle, units: [u, burning, chilled, both, plain, friend] } = setup([
      [hero('staff', ['flashpoint']), 'player', 0, 0], [hero('sword'), 'enemy', 11, 6], [hero('sword'), 'enemy', 11, 0], [hero('sword'), 'enemy', 5, 6], [hero('sword'), 'enemy', 5, 0], [hero('sword'), 'player', 0, 5],
    ]);
    const give = (x: Unit, id: string, name: string) => x.statuses.push({ id, name, debuff: true, stacks: 1, amount: 0, turns: Infinity, tick: 'end' });
    give(burning, 'burn', 'Burn');
    give(chilled, 'chilled', 'Chilled');
    give(both, 'burn', 'Burn');
    give(both, 'chilled', 'Chilled');
    give(friend, 'burn', 'Burn');
    for (const x of [burning, chilled, both]) x.stats.resist = 100000;
    battle.perform(u, 'flashpoint', u);
    const boom = Math.round(5000 * 0.15 / 2); // through 100 Armor
    expect([burning, chilled, both, plain, friend].map((x) => 5000 - x.hp)).toEqual([boom, 0, boom, 0, 0]);
    expect([burning, chilled, both, plain].map((x) => [!!has(x, 'burn'), !!has(x, 'chilled'), !!has(x, 'frozen')])).toEqual([[false, false, false], [false, false, true], [false, false, true], [false, false, false]]);
    expect([!!has(friend, 'burn'), u.ap]).toEqual([true, 0]);
    // A spell like any other to someone engaged: not now.
    Object.assign(u, { ap: 3, cooldowns: {}, engagedWith: plain.uid });
    plain.engagedWith = u.uid;
    expect(battle.engagementBlock(u, SKILLS.flashpoint, u)).toMatch(/only Melee/);
  });

  it('Double Cast: the next spell strikes the same target again next turn, for free and at full strength', () => {
    const { battle, units: [u, e] } = setup([[hero('staff', ['double_cast', 'arcane_bolt', 'magic_bolt']), 'player', 1, 3], [hero('sword'), 'enemy', 5, 3]]);
    battle.perform(u, 'double_cast', u);
    battle.perform(u, 'arcane_bolt', e);
    const once = 5000 - e.hp;
    expect([u.echo?.target, has(u, 'double_cast'), u.mp, u.ap]).toEqual([e.uid, undefined, 920, 0]);
    battle.endPhase();
    battle.move(e, { x: 8, y: 3 }); // out of range: it finds its target all the same
    const events = battle.endPhase();
    expect(events).toContainEqual({ type: 'again', source: u.uid, name: 'Arcane Bolt' });
    expect([5000 - e.hp, u.mp, u.ap, u.echo]).toEqual([once * 2, 920, 3, undefined]);
    battle.endPhase();
    battle.endPhase();
    expect(5000 - e.hp).toBe(once * 2); // once only
  });

  it('Double Cast waits for a spell, also for Magic Bolt, and keeps what Focus gave the first', () => {
    const { battle, units: [u, e] } = setup([[hero('staff', ['double_cast', 'focus', 'magic_bolt', 'arcane_shift']), 'player', 1, 3], [hero('sword'), 'enemy', 5, 3]]);
    battle.perform(u, 'double_cast', u);
    battle.perform(u, 'arcane_shift', { x: 1, y: 4 }); // a teleport doesn't use it up
    battle.endPhase();
    battle.endPhase();
    expect(has(u, 'double_cast')).toBeDefined();
    battle.perform(u, 'focus', u);
    battle.perform(u, 'magic_bolt', e);
    const once = 5000 - e.hp;
    battle.endPhase();
    battle.endPhase();
    expect(5000 - e.hp).toBe(once * 2);
  });

  it('Double Cast on an area hits the same tiles again; one that lands a turn later lands twice, a turn apart', () => {
    const area = setup([[hero('staff', ['double_cast', 'smite']), 'player', 1, 3], [hero('sword'), 'enemy', 5, 3], [hero('sword'), 'enemy', 9, 3]]);
    const [u, gone, comes] = area.units;
    area.battle.perform(u, 'double_cast', u);
    area.battle.perform(u, 'smite', gone);
    const once = 5000 - gone.hp;
    Object.assign(gone, { x: 9, y: 6 });
    Object.assign(comes, { x: 5, y: 3 });
    area.battle.endPhase();
    area.battle.endPhase();
    expect([5000 - gone.hp, 5000 - comes.hp]).toEqual([once, once]);
    const late = setup([[hero('staff', ['double_cast', 'lightning_strike']), 'player', 1, 3], [hero('sword'), 'enemy', 5, 3]]);
    late.battle.perform(late.units[0], 'double_cast', late.units[0]);
    late.battle.perform(late.units[0], 'lightning_strike', late.units[1]);
    const turns = [1, 2, 3].map(() => {
      const before = late.units[1].hp;
      late.battle.endPhase();
      late.battle.endPhase();
      return before - late.units[1].hp;
    });
    expect([turns[0] > 0, turns[1] === turns[0], turns[2]]).toEqual([true, true, 0]);
  });

  it('a spell strikes again only if its target and its caster still stand', () => {
    for (const falls of [0, 1]) {
      const { battle, units } = setup([[hero('staff', ['double_cast', 'arcane_bolt']), 'player', 1, 3], [hero('sword'), 'enemy', 5, 3], [hero('sword'), 'player', 1, 6], [hero('sword'), 'enemy', 11, 6]]);
      battle.perform(units[0], 'double_cast', units[0]);
      battle.perform(units[0], 'arcane_bolt', units[1]);
      units[falls].alive = false;
      battle.endPhase();
      expect(battle.endPhase().some((e) => e.type === 'again')).toBe(false);
    }
  });

  it('Manaflow: the first spell after moving costs 25% less, and taking the move back takes that back', () => {
    const { battle, units: [u, e] } = setup([[hero('staff', ['manaflow', 'arcane_bolt', 'ignite', 'focus']), 'player', 1, 3], [hero('sword'), 'enemy', 6, 3]]);
    const cost = (id: string) => battle.skillMana(u, SKILLS[id]);
    expect([cost('arcane_bolt'), cost('ignite')]).toEqual([30, 30]);
    expect(battle.asIfAt(u, { x: 2, y: 3 }, () => cost('arcane_bolt'))).toBe(23); // what a planned move would make it
    battle.move(u, { x: 2, y: 3 });
    expect(cost('arcane_bolt')).toBe(23);
    battle.undoMove(u);
    expect(cost('arcane_bolt')).toBe(30);
    battle.move(u, { x: 2, y: 3 });
    battle.perform(u, 'ignite', e);
    expect([u.mp, cost('arcane_bolt')]).toEqual([977, 30]);
    // Pushed isn't moving; with Amplify the two go together; without the mastery nothing changes.
    Object.assign(u.character, { passiveIds: ['amplify'] });
    Object.assign(u.character, { skillIds: [...u.character.skillIds] });
    u.flow = true;
    expect(battle.passives(u).map((p) => p.id).sort()).toEqual(['amplify', 'manaflow']);
    expect(cost('arcane_bolt')).toBe(Math.ceil(30 * 1.5 * 0.75));
    const plain = setup([[hero('staff', ['arcane_bolt']), 'player', 1, 3], [hero('sword'), 'enemy', 6, 3]]);
    plain.battle.move(plain.units[0], { x: 2, y: 3 });
    expect(plain.battle.skillMana(plain.units[0], SKILLS.arcane_bolt)).toBe(30);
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

  it('the AI sets off what burns and freezes, casts a spell twice, and shares a heal', () => {
    const boom = setup([[hero('staff', ['flashpoint', 'magic_bolt']), 'player', 1, 3], [hero('sword'), 'enemy', 9, 1], [hero('sword'), 'enemy', 9, 3], [hero('sword'), 'enemy', 9, 5]]);
    for (const e of boom.units.slice(1)) e.statuses.push({ id: 'burn', name: 'Burn', debuff: true, stacks: 1, amount: 0, turns: Infinity, tick: 'end' });
    expect(bestAction(boom.battle, boom.units[0])?.id).toBe('flashpoint');
    const twice = setup([[hero('staff', ['double_cast', 'arcane_bolt']), 'player', 1, 3], [hero('sword'), 'enemy', 5, 3]]);
    expect(bestAction(twice.battle, twice.units[0])?.id).toBe('double_cast');
    runAiTurn(twice.battle, twice.units[0]);
    expect(twice.units[0].echo?.skillId).toBe('arcane_bolt');
    const light = setup([[hero('staff', ['shared_light', 'heal']), 'player', 1, 3], [hero('sword'), 'player', 4, 3], [hero('sword'), 'player', 5, 3], [hero('sword'), 'enemy', 11, 6]]);
    for (const x of light.units.slice(1, 3)) x.hp = 2000;
    expect(bestAction(light.battle, light.units[0])?.id).toBe('shared_light');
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
