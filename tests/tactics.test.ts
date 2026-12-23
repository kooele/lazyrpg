// Where units stand in battle: Spacing, Circling, Collisions, all-round Overwatch and the Danger Readout.
import { describe, expect, it } from 'vitest';
import { ARMORS, SKILLS, STATUSES, WEAPONS } from '../src/data/content';
import statsJson from '../src/data/stats.json';
import { STAT_CONFIG, parseStatConfig } from '../src/data/stats';
import type { Character } from '../src/data/types';
import { planTurn } from '../src/game/ai';
import { Battle, defenseMultiplier, makeEnemy, makeUnit, type BattleEvent, type Team, type Unit } from '../src/game/battle';
import { createCharacter, makeRng } from '../src/game/character';
import { dist, type BattleMap, type Point, type Terrain } from '../src/game/grid';

// Round numbers: 500 Health, 100 P.Atk and M.Atk, no Defense or Resist, and gear that adds nothing.
STAT_CONFIG.base.defense = 0;
STAT_CONFIG.base.resist = 0;
STAT_CONFIG.growthPerLevel.defense = 0;
STAT_CONFIG.growthPerLevel.resist = 0;
for (const w of Object.values(WEAPONS)) {
  w.base = {};
  w.modifiers = {};
}
ARMORS.none.modifiers = {};

const NO_FOG = { ...STAT_CONFIG, vision: { enabled: false } };
const openMap = (w = 12, h = 9): BattleMap => ({ width: w, height: h, tiles: Array.from({ length: h }, () => Array<Terrain>(w).fill('grass')) });

function hero(weapon = 'sword_shield', skillIds: string[] = [], level = 1): Character {
  const c = createCharacter('H', '#3d7be0', weapon, undefined, undefined, '');
  c.skillIds = skillIds;
  c.level = level;
  c.morale = 100;
  return c;
}

type Spec = { c?: Character; team?: Team; at: [number, number] };
function setup(specs: Spec[], map = openMap(), rules = NO_FOG) {
  const units = specs.map((s) => makeUnit(s.c ?? hero(), s.team ?? 'enemy', { x: s.at[0], y: s.at[1] }));
  return { battle: new Battle(map, units, makeRng(1), rules), units };
}

const lost = (events: BattleEvent[], u: Unit) => events.reduce((n, e) => n + (e.type === 'damage' && e.target === u.uid ? e.amount : 0), 0);
function engage(a: Unit, b: Unit) {
  a.engagedWith = b.uid;
  b.engagedWith = a.uid;
}

describe('Spacing', () => {
  it('stats.json: 10% a neighbour, 70% of that diagonally', () => {
    expect(parseStatConfig(statsJson).spacing).toEqual({ attackPenalty: 0.1, diagonal: 0.7 });
    expect(() => parseStatConfig({ ...statsJson, spacing: { attackPenalty: 2 } })).toThrow(/spacing.attackPenalty/);
  });

  it('every neighbour, friend or foe, takes its share of what is left of P.Atk and M.Atk', () => {
    const attack = (around: Spec[]) => {
      const { battle, units: [u] } = setup([{ team: 'player', at: [5, 4] }, ...around]);
      expect(battle.stat(u, 'mAtk')).toBe(battle.stat(u, 'pAtk'));
      expect(battle.stat(u, 'defense')).toBe(0);
      return battle.stat(u, 'pAtk');
    };
    expect(attack([])).toBe(100);
    expect(attack([{ at: [7, 4] }])).toBe(100); // two tiles away
    expect(attack([{ at: [6, 4] }])).toBe(90); // a foe straight beside it
    expect(attack([{ team: 'player', at: [4, 4] }])).toBe(90); // a friend is no different
    expect(attack([{ at: [6, 5] }])).toBe(93); // diagonal
    expect(attack([{ at: [6, 4] }, { team: 'player', at: [4, 4] }])).toBe(81);
    const ring: Spec[] = [[4, 3], [5, 3], [6, 3], [4, 4], [6, 4], [4, 5], [5, 5], [6, 5]].map((at) => ({ at: at as [number, number] }));
    expect(attack(ring)).toBe(Math.round(100 * 0.9 ** 4 * 0.93 ** 4)); // about half
  });

  it("leaves out the fallen, those who left, and Stealthed foes (it would give them away), but not one's own Stealthed friends", () => {
    const { battle, units: [u, foe, friend] } = setup([{ team: 'player', at: [5, 4] }, { at: [6, 4] }, { team: 'player', at: [4, 4] }]);
    const hide = (x: Unit) => x.statuses.push({ id: 'stealth', name: 'Stealthed', debuff: false, stacks: 1, amount: 0, turns: 2, tick: 'start' });
    hide(friend);
    expect(battle.stat(u, 'pAtk')).toBe(81);
    hide(foe);
    expect(battle.stat(u, 'pAtk')).toBe(90);
    expect(battle.stat(foe, 'pAtk')).toBe(90); // the Stealthed one is still crowded itself
    friend.exited = true;
    expect(battle.stat(u, 'pAtk')).toBe(100);
    friend.exited = undefined;
    friend.alive = false;
    expect(battle.stat(u, 'pAtk')).toBe(100);
  });

  it('weakens heals and shields too, which go by M.Atk', () => {
    const { battle, units: [cleric, ally] } = setup([{ c: hero('crystal', ['heal', 'barrier'], 5), team: 'player', at: [5, 4] }, { team: 'player', at: [8, 4] }]);
    const free = battle.healAmount(cleric, SKILLS.heal, ally);
    const shield = battle.shieldAmount(cleric, SKILLS.barrier, ally);
    ally.x = 6;
    expect(battle.healAmount(cleric, SKILLS.heal, ally)).toBeCloseTo(free * 0.9, -0.5);
    expect(battle.shieldAmount(cleric, SKILLS.barrier, ally)).toBeLessThan(shield);
  });

  it('previews a move or a charge as if the unit already stood there, and changes nothing', () => {
    const { battle, units: [u, foe] } = setup([{ c: hero('sword_shield', ['charge'], 5), team: 'player', at: [2, 4] }, { at: [5, 4] }, { at: [5, 5] }]);
    const free = battle.stat(u, 'pAtk');
    expect(battle.asIfAt(u, { x: 4, y: 4 }, () => battle.stat(u, 'pAtk'))).toBe(Math.round(free * 0.9 * 0.93));
    expect(battle.asIfAt(u, { x: 4, y: 4 }, () => battle.stat(foe, 'pAtk'))).toBe(81); // the foe it would stand next to
    expect(battle.stat(u, 'pAtk')).toBe(free);
    const land = battle.strikesFrom(u, SKILLS.charge, foe);
    expect(dist(land, foe)).toBeLessThanOrEqual(1.5);
    const [shown] = battle.asIfAt(u, land, () => battle.previewHits(u, SKILLS.charge, foe));
    expect(lost(battle.perform(u, 'charge', foe), foe)).toBe(shown);
  });

  it('a skill keeps the crowd it landed in for every hit, whoever falls', () => {
    const { battle, units: [u, a, b, c] } = setup([{ c: hero('greatsword'), team: 'player', at: [5, 4] }, { at: [6, 4] }, { at: [4, 4] }, { at: [5, 5] }]);
    a.hp = 1;
    const shown = [b, c].map((t) => battle.previewHits(u, SKILLS.circle_swing, t)[0]);
    const events = battle.perform(u, 'circle_swing', { x: 5, y: 4 });
    expect(a.alive).toBe(false);
    expect([b, c].map((t) => lost(events, t))).toEqual(shown);
    expect(shown).toEqual([73, 73]); // 100 x 0.9^3
    // Afterwards it goes by who is still there: the others were knocked back.
    expect(battle.stat(u, 'pAtk')).toBe(100);
  });

  it('the AI fights from where it is less crowded, given the choice', () => {
    // A bandit in reach of a hero: beside its friend, or on the open side.
    const { battle, units: [bandit, friend] } = setup([
      { c: makeEnemy('bandit_chief', 10, makeRng(1)), at: [8, 4] }, { c: makeEnemy('bandit_chief', 10, makeRng(2)), at: [6, 3] }, { team: 'player', at: [5, 3] },
    ]);
    battle.endPhase();
    const { moveTo } = planTurn(battle, bandit);
    expect(dist(moveTo, { x: 5, y: 3 })).toBeLessThanOrEqual(1.5);
    expect(dist(moveTo, friend)).toBeGreaterThan(1);
  });
});
void STATUSES; void defenseMultiplier; void engage; void (null as unknown as Point);
