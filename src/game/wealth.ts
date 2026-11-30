// Adventurers' personal wealth: the pay they receive is theirs, and each End Day in the city they spend it on
// upgrading their own gear at the Smithy, one quality at a time (guild.json wealth). Pure logic (no Phaser).
import { ARMORS, QUALITIES, SMITHY, WEAPONS } from '../data/content';
import { GUILD } from '../data/guild';
import { GEAR_KINDS, type Character, type GameState, type GearKind, type QualityId } from '../data/types';
import { newId } from './character';
import { gearName } from './gear';
import { personalGear } from './inventory';

/** Qualities a member upgrades through, worst first. Enemy-made gear (Goblin-Made and the like) comes before Crude. */
export const UPGRADE_LADDER: readonly QualityId[] = ['crude', 'common', 'fine', 'masterwork'];

/** A member's wealth in gold (0 if they have none). */
export const wealthOf = (c: Pick<Character, 'wealth'>) => c.wealth ?? 0;

/** Add gold to a member's wealth (pay they received). */
export function earn(c: Character, gold: number): void {
  if (gold > 0 && hasWealth(c)) c.wealth = wealthOf(c) + Math.round(gold);
}

/** What a free adventurer arrives in the guild hall with: wealth.startingPerLevel x level. */
export const startingWealth = (level: number) => Math.round(GUILD.wealth.startingPerLevel * level);

/** An upgrade a member could buy: one quality up on their own piece of a kind, at the Smithy's price for it. */
export interface Upgrade {
  kind: GearKind;
  type: string;
  quality: QualityId;
  price: number;
  /** Made to order (Fine and up): takes the Smithy's days of work. Otherwise bought on the spot. */
  ordered: boolean;
}

const makeable = (kind: GearKind, type: string) => {
  const def = kind === 'weapon' ? WEAPONS[type] : ARMORS[type];
  return !!def && !def.builtIn;
};

/** The next quality up from `quality`: Crude for enemy-made gear, null at Masterwork. */
function nextQuality(quality: QualityId): QualityId | null {
  const i = UPGRADE_LADDER.indexOf(quality);
  if (i < 0) return QUALITIES[quality]?.enemyOnly ? UPGRADE_LADDER[0] : null;
  return UPGRADE_LADDER[i + 1] ?? null;
}

/** The member's open order at the Smithy for their own gear, if any. */
export const pendingUpgrade = (state: GameState, c: Character) => state.smithyOrders.find((o) => o.owner === c.id) ?? null;

/**
 * The upgrade a member is saving for: the cheaper of their own weapon's and armor's next quality (weapon first on a
 * tie), for gear the Smithy makes. Null if neither can go higher (or they have no gear of their own).
 */
export function nextUpgrade(c: Character): Upgrade | null {
  let best: Upgrade | null = null;
  for (const kind of GEAR_KINDS) {
    const g = personalGear(c, kind);
    if (!g || !makeable(kind, g.type)) continue;
    const quality = nextQuality(g.quality);
    if (!quality) continue;
    const price = QUALITIES[quality].value;
    if (!best || price < best.price) best = { kind, type: g.type, quality, price, ordered: !SMITHY.buyQualities.includes(quality) };
  }
  return best;
}

/** Members who have personal wealth: everyone but the leader (the party's gold is theirs). */
export const hasWealth = (c: Character) => c.contract?.type !== 'main';

/** Members who spend their wealth on their own gear: everyone with wealth but mercenaries (who come as they are). */
const spends = (c: Character) => hasWealth(c) && c.contract?.type !== 'mercenary';

/**
 * End Day in the city: each member who can afford their next upgrade (and has none on order) buys it: Crude and
 * Common on the spot, Fine and up ordered from the Smithy (delivered to them, see smithyDay). Returns messages.
 */
export function wealthDay(state: GameState): string[] {
  const out: string[] = [];
  for (const c of state.party) {
    if (!spends(c) || pendingUpgrade(state, c)) continue;
    const u = nextUpgrade(c);
    if (!u || wealthOf(c) < u.price) continue;
    c.wealth = wealthOf(c) - u.price;
    const name = gearName({ type: u.type, quality: u.quality }, u.kind);
    if (u.ordered) {
      state.smithyOrders.push({ id: newId('o'), kind: u.kind, type: u.type, quality: u.quality, worked: 0, paid: u.price, day: state.day, owner: c.id });
      out.push(`${c.name} ordered a ${name} from the Smithy with their own money (${u.price} gold).`);
    } else {
      upgradeOwn(c, u.kind, u.type, u.quality);
      out.push(`${c.name} bought a ${name} at the Smithy with their own money (${u.price} gold).`);
    }
  }
  return out;
}

/** Replace a member's own piece of a kind with the upgraded one (worn, or in their pack). */
export function upgradeOwn(c: Character, kind: GearKind, type: string, quality: QualityId): void {
  const worn = c[kind];
  if (worn && !worn.issued) c[kind] = { type, quality };
  else if (c.ownGear?.[kind]) c.ownGear = { ...c.ownGear, [kind]: { type, quality } };
  else if (!worn) c[kind] = { type, quality };
  else c.ownGear = { ...c.ownGear, [kind]: { type, quality } };
}
