// What enemies leave behind: humans their gear (often broken), everyone else a trophy and a junk item.
import { WEAPONS } from '../data/content';
import { ENEMIES, LOOT } from '../data/enemies';
import { GEAR_KINDS, type Character, type Item } from '../data/types';
import { typeStrengthPerUnit } from './board';
import type { Rng } from './character';
import { gearName } from './gear';
import { itemValue, makeItem, makeLoot } from './inventory';

/**
 * The loot from one defeated enemy (killed, or taken prisoner).
 *  - Humans: each piece of gear they carried, broken (junk: "Broken Crude Longbow", worth brokenValueShare of its
 *    value) with brokenChance.
 *  - Everyone else: their trophy and their junk item, worth lootValue ("{weapon}" in the junk name is their weapon:
 *    Goblin Spear). Enemy-made gear never drops as gear.
 */
/**
 * What a trophy or junk item from an enemy type at a level is worth: (strength per enemy)^exponent / divisor (x
 * evilShare for evil types, which never flee), rounded up; junk at least junkMin (enemies.json loot.value).
 */
export function lootValue(kind: 'trophy' | 'junk', type: string, level: number): number {
  const v = LOOT.value;
  const evil = ENEMIES[type]?.ai === 'evil' ? v.evilShare : 1;
  const worth = Math.ceil((typeStrengthPerUnit(type, level) ** v.exponent / v.divisor) * evil - 1e-9);
  return kind === 'junk' ? Math.max(v.junkMin, worth) : worth;
}

/** A prisoner's bounty at the city gate: bountyTrophies x the trophy of its type at its level (loot.value). */
export const bounty = (type: string, level: number) => LOOT.value.bountyTrophies * lootValue('trophy', type, level);

export function enemyLoot(foe: Character, rng: Rng): Item[] {
  const def = foe.enemyType ? ENEMIES[foe.enemyType] : undefined;
  if (!def) return [];
  const type = def.id;
  if (def.ai === 'human') {
    const out: Item[] = [];
    for (const kind of GEAR_KINDS) {
      const g = foe[kind];
      if (!g) continue;
      if (rng() < LOOT.brokenChance) out.push(makeLoot('junk', `Broken ${gearName(g, kind)}`, itemValue(g) * LOOT.brokenValueShare, 'broken'));
      else out.push(makeItem(kind, g));
    }
    return out;
  }
  if (!def.drops) return [];
  const weapon = foe.weapon ? WEAPONS[foe.weapon.type]?.name ?? '' : '';
  return [
    makeLoot('trophy', def.drops.trophy, lootValue('trophy', type, foe.level), type),
    makeLoot('junk', def.drops.junk.replace('{weapon}', weapon).trim(), lootValue('junk', type, foe.level), type),
  ];
}

/**
 * Everything the party brings home from a battle: from a win, all loot of the enemies killed and taken prisoner.
 * A defeat brings nothing: the battlefield can only be looted once the enemy is driven off.
 */
export function battleLoot(killed: Character[], captured: Character[], outcome: 'victory' | 'defeat', rng: Rng): Item[] {
  if (outcome !== 'victory') return [];
  return [...killed, ...captured].flatMap((f) => enemyLoot(f, rng));
}
