// Adventurers' personal wealth: the pay they receive is theirs, and each End Day in the city they may spend it on
// upgrading their own gear at the Smithy, one quality at a time (guild.json wealth). The number is hidden: the game
// shows only its tier (Destitute to Rich). Out of work in the guild hall, they live on Minor Quests and pay their own
// food and lodging, as their tier affords. Pure logic (no Phaser).
import { GEAR_DEFS, QUALITIES, SMITHY, WEAPONS } from '../data/content';
import { GUILD, minorQuestsPay, type WealthTier } from '../data/guild';
import { GEAR_KINDS, type Character, type FreeAdventurer, type GameState, type GearKind, type QualityId } from '../data/types';
import { newId, wear, type Rng } from './character';
import { ownActivity, spendDay } from './condition';
import { gearName, gearPrice } from './gear';
import { traitMult } from './traits';

/** Qualities a member upgrades through, worst first. Enemy-made gear (Goblin-Made and the like) comes before Crude. */
export const UPGRADE_LADDER: readonly QualityId[] = ['crude', 'common', 'fine', 'masterwork'];

/** A member's wealth in gold (0 if they have none). */
export const wealthOf = (c: Pick<Character, 'wealth'>) => c.wealth ?? 0;

/** Add gold to a member's wealth (pay they received). */
export function earn(c: Character, gold: number): void {
  if (gold > 0 && hasWealth(c)) c.wealth = wealthOf(c) + Math.round(gold);
}

/**
 * What a free adventurer arrives in the guild hall with: wealth.startingPerLevel x level, times a random factor in
 * wealth.startingSpread when given an rng (without one, the usual amount).
 */
export function startingWealth(level: number, rng?: Rng): number {
  const [lo, hi] = GUILD.wealth.startingSpread;
  const k = rng ? lo + rng() * (hi - lo) : 1;
  return Math.round(GUILD.wealth.startingPerLevel * level * k);
}

/** The wealth tier for an amount of gold (wealth.tiers). */
export const tierOfGold = (gold: number): WealthTier => GUILD.wealth.tiers.find((t) => gold < t.below) ?? GUILD.wealth.tiers[GUILD.wealth.tiers.length - 1];

/** An adventurer's wealth tier: what the game shows instead of their gold. */
export const wealthTier = (c: Pick<Character, 'wealth'>) => tierOfGold(wealthOf(c));

/** How an adventurer's wealth is shown: their tier's name ("Poor", "Comfortable"). */
export const wealthWord = (c: Pick<Character, 'wealth'>) => wealthTier(c).name;

/** How much an adventurer's wealth scales what they ask for a contract: the poor settle for less. */
export const wealthDemand = (c: Pick<Character, 'wealth'>) => wealthTier(c).demand;

/** What a day of Minor Quests brings in for `c`, before the campaign's cut (a Handy one earns double). */
export const minorQuestsGold = (c: Character) => Math.round(minorQuestsPay(c.level) * traitMult(c, 'minorQuests'));

/** A day's food and lodging for someone of a wealth tier, at the city's prices. */
export function livingCost(t: WealthTier): number {
  const night = t.lodging === 'stables' ? GUILD.lodging.stablesPerPerson : GUILD.inns[t.lodging].pricePerPerson;
  return GUILD.food[t.food].pricePerPerson + night;
}

/**
 * A day out of work in the guild hall: they recover, take a day off or do Minor Quests, as they see fit (ownActivity),
 * for the same Health, Morale and gold as a party member's day, then pay food and lodging from their own wealth, as
 * their tier lives (never below 0). The party isn't there to see it, so no hidden trait is revealed.
 */
export function hallDay(a: FreeAdventurer): void {
  const c = a.character;
  const act = ownActivity(c);
  spendDay(c, act, false);
  const gold = wealthOf(c) + (act === 'minorQuests' ? minorQuestsGold(c) : 0);
  c.wealth = Math.max(0, gold - livingCost(tierOfGold(gold)));
}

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
  const def = GEAR_DEFS[kind][type];
  return !!def && !def.builtIn;
};

/** The next quality up from `quality`: Crude for enemy-made gear, null at Masterwork. */
function nextQuality(quality: QualityId): QualityId | null {
  const i = UPGRADE_LADDER.indexOf(quality);
  if (i < 0) return QUALITIES[quality]?.enemyOnly ? UPGRADE_LADDER[0] : null;
  return UPGRADE_LADDER[i + 1] ?? null;
}

/** The order at the Smithy a member pays for with their own money, if any. */
export const pendingUpgrade = (state: GameState, c: Character) => state.smithyOrders.find((o) => o.owner === c.id) ?? null;

/**
 * The upgrade a member is saving for: the cheapest of their own pieces' next quality (weapon, off hand, then armor on a
 * tie), for gear the Smithy makes. Null if none can go higher (or they have none). `skip`: kinds the party already has
 * one on order of for them.
 */
export function nextUpgrade(c: Character, skip: GearKind[] = []): Upgrade | null {
  let best: Upgrade | null = null;
  for (const kind of GEAR_KINDS) {
    const u = skip.includes(kind) ? null : upgradeOf(c, kind);
    if (u && (!best || u.price < best.price)) best = u;
  }
  return best;
}

/** Kinds of gear the party has on order for a member (the off hand counts too if what's coming takes both hands). */
export const onOrder = (state: GameState, c: Character): GearKind[] => state.smithyOrders.filter((o) => o.for === c.id)
  .flatMap((o): GearKind[] => (o.kind === 'weapon' && WEAPONS[o.type].hands === 2 ? ['weapon', 'offhand'] : [o.kind]));

/** The next quality up on the member's piece of `kind` (null at Masterwork, for gear the Smithy doesn't make, or none). */
export function upgradeOf(c: Character, kind: GearKind): Upgrade | null {
  const g = c[kind];
  if (!g || !makeable(kind, g.type)) return null;
  const quality = nextQuality(g.quality);
  if (!quality) return null;
  return { kind, type: g.type, quality, price: gearPrice(kind, g.type, quality), ordered: !SMITHY.buyQualities.includes(quality) };
}

/** Members who have personal wealth: everyone but the leader (the party's gold is theirs). */
export const hasWealth = (c: Character) => c.contract?.type !== 'main';

/** Members who spend their wealth on their own gear: everyone with wealth. */
const spends = hasWealth;

/**
 * The chance a day that someone buys an upgrade: (1 - price / wealth) ^ wealth.upgradeChanceExponent. The less of
 * their wealth it takes, the likelier; 0 if they can't afford it (or it would take all they have).
 */
export function upgradeChance(price: number, wealth: number): number {
  if (wealth <= 0 || price >= wealth) return 0;
  return (1 - price / wealth) ** GUILD.wealth.upgradeChanceExponent;
}

/** Does someone buy this upgrade today? A roll against upgradeChance. */
export const decidesToBuy = (u: Upgrade, c: Pick<Character, 'wealth'>, rng: () => number) => rng() < upgradeChance(u.price, wealthOf(c));

/**
 * End Day in the city: each member who has no upgrade on order may buy their next one (upgradeChance): Crude and
 * Common on the spot, Fine and up ordered from the Smithy (delivered to them, see smithyDay). Returns messages.
 */
export function wealthDay(state: GameState, rng: () => number, away: string[] = []): string[] {
  const out: string[] = [];
  for (const c of state.party) {
    // Out on the road, a member can't get to the Smithy.
    if (!spends(c) || pendingUpgrade(state, c) || away.includes(c.id)) continue;
    const u = nextUpgrade(c, onOrder(state, c));
    if (!u || !decidesToBuy(u, c, rng)) continue;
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

/** Replace a member's piece of a kind with the upgraded one. */
export function upgradeOwn(c: Character, kind: GearKind, type: string, quality: QualityId): void {
  wear(c, kind, { type, quality });
}
