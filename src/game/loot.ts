// What enemies leave behind: each type's drops (enemies.json), the parts and belongings of it that are worth something.
// Materials and valuables are sold at the marketplace, trophies turned in at the city gate, crystals used on a member for
// XP. Humans' gear is never looted: they pay as prisoners (bounty).
import { ENEMIES, LOOT } from '../data/enemies';
import type { Character, LootItem } from '../data/types';
import { typeStrength } from './board';
import type { Rng } from './character';
import { makeLoot } from './inventory';

/**
 * A prisoner's bounty at the city gate: its type's (loot.bounty: factor x the strength of one alone ^exponent, rounded up,
 * at least min) x wanted^exponent (loot.wanted).
 */
export function bounty(type: string, wanted: number): number {
  const b = LOOT.bounty;
  const base = Math.max(b.min, Math.ceil(typeStrength(type) ** b.exponent * b.factor - 1e-9));
  return Math.round(base * wanted ** LOOT.wanted.exponent);
}

/** A new prisoner's wanted level, 1 to loot.wanted.levels (lower ones likelier: loot.wanted.chances). */
export function rollWanted(rng: Rng): number {
  const chances = LOOT.wanted.chances;
  let roll = rng();
  for (let i = 0; i < chances.length; i++) if ((roll -= chances[i]) < 0) return i + 1;
  return chances.length;
}

/** May a prisoner of this wanted level be registered as the party's slave (loot.wanted.slaveFrom and up)? */
export const enslavable = (wanted: number) => wanted >= LOOT.wanted.slaveFrom;

/** What one defeated enemy (killed, or taken prisoner) leaves behind: everything in its type's drops. */
export function enemyLoot(foe: Character): LootItem[] {
  const def = foe.enemyType ? ENEMIES[foe.enemyType] : undefined;
  return (def?.drops ?? []).flatMap((d) => Array.from({ length: d.count }, () => makeLoot(d.kind, d.name, d.value, def!.id)));
}

/**
 * Everything the party brings home from a battle: from a win, the drops of the enemies killed and taken prisoner.
 * A defeat brings nothing: the battlefield can only be looted once the enemy is driven off.
 */
export function battleLoot(killed: Character[], captured: Character[], outcome: 'victory' | 'defeat'): LootItem[] {
  if (outcome !== 'victory') return [];
  return [...killed, ...captured].flatMap((f) => enemyLoot(f));
}
