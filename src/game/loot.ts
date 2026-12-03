// What enemies leave behind, by their AI type: tribal enemies a trophy (gold at the city gate), wildlife a material
// (sold at the marketplace), evil enemies a crystal (XP for a member). Humans leave nothing: their gear is never looted,
// and they only pay as prisoners (bounty).
import { WEAPONS } from '../data/content';
import { DROP_OF, ENEMIES, LOOT } from '../data/enemies';
import type { Character, LootItem } from '../data/types';
import { typeStrengthPerUnit } from './board';
import type { Rng } from './character';
import { makeLoot } from './inventory';

/** What a tribal trophy of an enemy type at a level is worth in gold: trophyFactor x the base (enemies.json loot.value). */
export function trophyWorth(type: string, level: number): number {
  const v = LOOT.value;
  return Math.ceil((typeStrengthPerUnit(type, level) ** v.exponent / v.divisor) * v.trophyFactor - 1e-9);
}

/**
 * What a drop of an enemy type at a level is worth: a trophy its gold (trophyWorth), a material materialFactor x that
 * + materialBonus (rounded up), a crystal crystalTrophies x it in XP.
 */
export function lootValue(kind: LootItem['kind'], type: string, level: number): number {
  const v = LOOT.value;
  const trophy = trophyWorth(type, level);
  if (kind === 'material') return Math.ceil(trophy * v.materialFactor + v.materialBonus - 1e-9);
  if (kind === 'crystal') return Math.round(trophy * v.crystalTrophies);
  return trophy;
}

/** A prisoner's bounty at the city gate: the trophy its type and level would be x wanted^exponent (loot.wanted). */
export const bounty = (type: string, level: number, wanted: number) => Math.round(trophyWorth(type, level) * wanted ** LOOT.wanted.exponent);

/** A new prisoner's wanted level, 1 to loot.wanted.levels (lower ones likelier: loot.wanted.chances). */
export function rollWanted(rng: Rng): number {
  const chances = LOOT.wanted.chances;
  let roll = rng();
  for (let i = 0; i < chances.length; i++) if ((roll -= chances[i]) < 0) return i + 1;
  return chances.length;
}

/** May a prisoner of this wanted level be registered as the party's slave (loot.wanted.slaveFrom and up)? */
export const enslavable = (wanted: number) => wanted >= LOOT.wanted.slaveFrom;

/**
 * The loot from one defeated enemy (killed, or taken prisoner): its type's drop for its AI type, worth lootValue
 * ("{weapon}" in the name is its weapon). Humans drop nothing. Gear, enemy-made or not, never drops as gear.
 */
export function enemyLoot(foe: Character): LootItem[] {
  const def = foe.enemyType ? ENEMIES[foe.enemyType] : undefined;
  const kind = def ? DROP_OF[def.ai] : null;
  const name = kind ? def?.drops?.[kind] : undefined;
  if (!def || !kind || !name) return [];
  const weapon = foe.weapon ? WEAPONS[foe.weapon.type]?.name ?? '' : '';
  return [makeLoot(kind, name.replace('{weapon}', weapon).trim(), lootValue(kind, def.id, foe.level), def.id)];
}

/**
 * Everything the party brings home from a battle: from a win, the drops of the enemies killed and taken prisoner.
 * A defeat brings nothing: the battlefield can only be looted once the enemy is driven off.
 */
export function battleLoot(killed: Character[], captured: Character[], outcome: 'victory' | 'defeat'): LootItem[] {
  if (outcome !== 'victory') return [];
  return [...killed, ...captured].flatMap((f) => enemyLoot(f));
}
