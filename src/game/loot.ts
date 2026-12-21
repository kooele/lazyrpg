// What enemies leave behind, by their AI type: tribal enemies a trophy (gold at the city gate), wildlife a material
// (sold at the marketplace), evil enemies a crystal (XP for a member). Humans leave none of these: their gear is never
// looted, and they pay as prisoners (bounty). Every enemy, humans too, also leaves a junk item (sold at the marketplace).
import { DROP_OF, ENEMIES, LOOT } from '../data/enemies';
import type { Character, LootItem } from '../data/types';
import { typeStrength } from './board';
import type { Rng } from './character';
import { makeLoot } from './inventory';

/**
 * What a tribal trophy of an enemy type is worth in gold: trophyFactor x (the strength of one alone)^exponent, rounded
 * up, at least minTrophy (enemies.json loot.value).
 */
export function trophyWorth(type: string): number {
  const v = LOOT.value;
  return Math.max(v.minTrophy, Math.ceil(typeStrength(type) ** v.exponent * v.trophyFactor - 1e-9));
}

/**
 * What a drop of an enemy type is worth: a trophy its gold (trophyWorth), a material materialFactor x that +
 * materialBonus (rounded up), a crystal crystalTrophies x it in XP, junk junkFactor x it (rounded up, at least minJunk).
 */
export function lootValue(kind: LootItem['kind'], type: string): number {
  const v = LOOT.value;
  const trophy = trophyWorth(type);
  if (kind === 'material') return Math.ceil(trophy * v.materialFactor + v.materialBonus - 1e-9);
  if (kind === 'crystal') return Math.round(trophy * v.crystalTrophies);
  if (kind === 'junk') return Math.max(v.minJunk, Math.ceil(trophy * v.junkFactor - 1e-9));
  return trophy;
}

/** A prisoner's bounty at the city gate: the trophy its type would be x wanted^exponent (loot.wanted). */
export const bounty = (type: string, wanted: number) => Math.round(trophyWorth(type) * wanted ** LOOT.wanted.exponent);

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
 * The loot from one defeated enemy (killed, or taken prisoner): its type's drop for its AI type (humans have none) and its
 * junk, each worth lootValue. Gear, enemy-made or not, never drops as gear.
 */
export function enemyLoot(foe: Character): LootItem[] {
  const def = foe.enemyType ? ENEMIES[foe.enemyType] : undefined;
  if (!def) return [];
  return ([DROP_OF[def.ai], 'junk'] as const).flatMap((kind) => {
    const drop = kind && def.drops[kind];
    return drop ? [makeLoot(kind, drop.name, lootValue(kind, def.id), def.id)] : [];
  });
}

/**
 * Everything the party brings home from a battle: from a win, the drops of the enemies killed and taken prisoner.
 * A defeat brings nothing: the battlefield can only be looted once the enemy is driven off.
 */
export function battleLoot(killed: Character[], captured: Character[], outcome: 'victory' | 'defeat'): LootItem[] {
  if (outcome !== 'victory') return [];
  return [...killed, ...captured].flatMap((f) => enemyLoot(f));
}
