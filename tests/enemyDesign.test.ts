import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { WEAPONS } from '../src/data/content';
import { ENEMIES } from '../src/data/enemies';
import { defenseMultiplier, penetrate } from '../src/game/battle';

interface Design { armor: number; resist: number; health: [number, number]; quest?: [number, number]; why: string }
const DESIGN = (JSON.parse(readFileSync('tools/balance/design.json', 'utf8')) as { enemies: Record<string, Design> }).enemies;

describe('enemy design (tools/balance/design.json)', () => {
  it('every enemy has Armor from 0 to 600, Resist from 0 to 200, and Health in its range', () => {
    expect(Object.keys(DESIGN).sort()).toEqual(Object.keys(ENEMIES).sort());
    for (const [id, e] of Object.entries(ENEMIES)) {
      const d = DESIGN[id];
      expect(e.stats.defense, id).toBeGreaterThanOrEqual(0);
      expect(e.stats.defense, id).toBeLessThanOrEqual(600);
      expect(e.stats.resist, id).toBe(d.resist);
      expect(d.resist, id).toBeLessThanOrEqual(200);
      expect(e.stats.health, id).toBeGreaterThanOrEqual(d.health[0]);
      expect(e.stats.health, id).toBeLessThanOrEqual(d.health[1]);
      // Its Armor is the one it was designed with, unless its Health had to stop at a limit.
      if (e.stats.defense !== d.armor) expect(d.health, id).toContain(e.stats.health);
      expect(!!d.quest, id).toBe(!e.adventurer);
    }
  });

  it('a Mace is the answer to shells, bones, stone and plate, and daggers to soft targets', () => {
    const armor = (id: string) => ENEMIES[id].stats.defense;
    /** A Mace's damage next to a Sword's: less P.Atk, half the Armor. */
    const mace = (id: string) => (WEAPONS.mace.modifiers.pAtk! * defenseMultiplier(penetrate(armor(id), WEAPONS.mace.modifiers.pPenPct!, 0))) / defenseMultiplier(armor(id));
    for (const id of ['giant_crab', 'skeleton', 'gargoyle', 'stone_golem', 'death_knight', 'black_knight', 'ancient_dragon']) expect(mace(id), id).toBeGreaterThan(1.1);
    for (const id of ['mountain_lion', 'harpy', 'imp', 'cultist', 'outcast_witch', 'ghoul', 'kobold']) {
      expect(mace(id), id).toBeLessThan(1);
      // 10 P.Pen: a pair of Common daggers.
      expect(defenseMultiplier(penetrate(armor(id), 0, 10)) / defenseMultiplier(armor(id)), id).toBeGreaterThan(1.07);
    }
  });

  it('leaders and elites are better armored than those they lead', () => {
    for (const [boss, pack] of [['hobgoblin_captain', 'hobgoblin'], ['orc_warchief', 'orc'], ['renegade_captain', 'renegade'], ['bandit_chief', 'bandit'], ['warlord', 'renegade'], ['vampire', 'vampire_spawn'], ['ancient_dragon', 'young_dragon'], ['wight', 'skeleton']]) {
      expect(ENEMIES[boss].stats.defense, boss).toBeGreaterThan(ENEMIES[pack].stats.defense);
      expect(ENEMIES[boss].stats.resist, boss).toBeGreaterThan(ENEMIES[pack].stats.resist);
      expect(ENEMIES[boss].stats.health, boss).toBeGreaterThan(ENEMIES[pack].stats.health);
    }
  });
});
