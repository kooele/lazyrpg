// What enemies leave behind: a trophy and a junk item each, humans included (their gear is never looted).
import { WEAPONS } from '../data/content';
import { ENEMIES, LOOT } from '../data/enemies';
import type { Character, Item } from '../data/types';
import { typeStrengthPerUnit } from './board';
import { makeLoot } from './inventory';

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

/**
 * The loot from one defeated enemy (killed, or taken prisoner): its type's trophy and junk item, worth lootValue
 * ("{weapon}" in the junk name is its weapon: Goblin Spear). Gear, enemy-made or not, never drops as gear.
 */
export function enemyLoot(foe: Character): Item[] {
  const def = foe.enemyType ? ENEMIES[foe.enemyType] : undefined;
  if (!def?.drops) return [];
  const type = def.id;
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
export function battleLoot(killed: Character[], captured: Character[], outcome: 'victory' | 'defeat'): Item[] {
  if (outcome !== 'victory') return [];
  return [...killed, ...captured].flatMap((f) => enemyLoot(f));
}
