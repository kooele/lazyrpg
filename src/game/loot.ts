// What enemies leave behind: each type's drops (enemies.json), whatever of it is worth something, and the gear of those who
// fight with it. Materials, valuables, gear and essences are sold at the marketplace (or an essence is used on a member for
// XP), trophies turned in at the city gate. Humans who surrender also pay as prisoners (bounty).
import { QUALITIES } from '../data/content';
import { ENEMIES, LOOT } from '../data/enemies';
import { GUILD } from '../data/guild';
import { GEAR_KINDS, type Character, type Item } from '../data/types';
import { typeStrength } from './board';
import type { Rng } from './character';
import { makeItem, makeLoot, slotOf } from './inventory';

/**
 * A prisoner's bounty at the city gate: its type's (loot.bounty: factor x the strength of one alone ^exponent, rounded up,
 * at least min) x wanted^exponent (loot.wanted).
 */
export function bounty(type: string, wanted: number): number {
  const b = LOOT.bounty;
  const base = Math.max(b.min, Math.ceil(typeStrength(type) ** b.exponent * b.factor - 1e-9));
  return Math.round(base * wanted ** LOOT.wanted.exponent);
}

/** The wanted level of a prisoner from a Bounty Hunt: its target's, or anyone else's of the band. */
export const huntWanted = (target: boolean) => GUILD.questTypes.bounty.wanted[target ? 'target' : 'band'];

/** What a Bounty Hunt's band is worth with everyone who can surrender (humans) taken prisoner. Its target is the highest level, the first of them. */
export function bandBounty(mix: Record<string, number>): number {
  const types = Object.keys(mix).filter((t) => mix[t] > 0 && ENEMIES[t]);
  const lead = types.length ? types.reduce((a, b) => (ENEMIES[b].level > ENEMIES[a].level ? b : a)) : '';
  return types.filter((t) => ENEMIES[t].ai === 'human').reduce((n, t) => n + (mix[t] - (t === lead ? 1 : 0)) * bounty(t, huntWanted(false)) + (t === lead ? bounty(t, huntWanted(true)) : 0), 0);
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

/**
 * What one defeated enemy (killed, or taken prisoner) leaves behind: the weapon and armor it fought with, unless they're of
 * a quality only enemies use (nobody would take them), and everything in its type's drops.
 */
export function enemyLoot(foe: Character): Item[] {
  const def = foe.enemyType ? ENEMIES[foe.enemyType] : undefined;
  if (!def) return [];
  const gear = GEAR_KINDS.flatMap((kind) => {
    const g = foe[slotOf(kind)];
    return g && !QUALITIES[g.quality]?.enemyOnly ? [makeItem(kind, g)] : [];
  });
  return [...gear, ...def.drops.flatMap((d) => Array.from({ length: d.count }, () => makeLoot(d.kind, d.name, d.value, def.id)))];
}

/**
 * Everything the party brings home from a battle: from a win, what the enemies killed and taken prisoner leave behind.
 * A defeat brings nothing: the battlefield can only be looted once the enemy is driven off.
 */
export function battleLoot(killed: Character[], captured: Character[], outcome: 'victory' | 'defeat'): Item[] {
  if (outcome !== 'victory') return [];
  return [...killed, ...captured].flatMap((f) => enemyLoot(f));
}
