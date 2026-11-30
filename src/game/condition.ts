// Strategic Layer condition of party members: Health (0-100, separate from battle HP) and Morale (0-100).
// Pure logic (no Phaser).
import { SKILLS, passiveSlotsForLevel } from '../data/content';
import { GUILD, LODGING_QUALITY, foodQuality, isResidence, oddJobsGold, type Activity, type CityLodging, type FoodTier, type Lodging } from '../data/guild';
import { TRAITS, type TraitDef } from '../data/traits';
import type { Character, GameState } from '../data/types';

export const MAX_HEALTH = 100;
export const MAX_MORALE = 100;

const clamp = (v: number, max: number) => Math.max(0, Math.min(max, v));

export const healthOf = (c: Character) => c.health ?? MAX_HEALTH;
export const moraleOf = (c: Character) => c.morale ?? GUILD.condition.startingMorale;
/** Below full Health: fights at a penalty (see injuryPenalty). */
export const isInjured = (c: Character) => healthOf(c) < MAX_HEALTH;

/** Share of every stat an injured member loses in battle: 1/3 of their missing Health (Health 70 = -10%). */
export const injuryPenalty = (c: Character) => (MAX_HEALTH - healthOf(c)) / 3 / 100;

/** Share lost: 1% for every full `step` points of a 0-100 value below 100. */
const perStep = (v: number, step: number) => Math.floor((100 - Math.max(0, Math.min(100, v))) / step + 1e-9) / 100;

/** Share of every stat a member loses in battle from low Morale: 1% per combat.moraleStep (5) below 100. */
export const moralePenalty = (c: Character) => perStep(moraleOf(c), GUILD.combat.moraleStep);

/** Slaves only: share of every stat lost from low Obedience, 1% per combat.obedienceStep (4) below 100. */
export const obediencePenalty = (c: Character) => (c.contract?.type === 'slave' ? perStep(c.contract.obedience, GUILD.combat.obedienceStep) : 0);

/** Total share of every battle stat a party member loses: injury, Morale and Obedience, multiplied together. */
export function combatPenalty(c: Character): number {
  return 1 - (1 - injuryPenalty(c)) * (1 - moralePenalty(c)) * (1 - obediencePenalty(c));
}

/** A trait effect for a member: every trait's multiplier, multiplied together (1 without traits). */
export const traitFactor = (c: Character, key: 'healthRecovery' | 'moraleGain') =>
  (c.traits ?? []).reduce((m, t) => m * (TRAITS[t] as TraitDef)[key], 1);

/** Change Health. Recovery (a gain) is multiplied by traits (Protagonist: x1.5). */
export function changeHealth(c: Character, delta: number): void {
  const d = delta > 0 ? delta * traitFactor(c, 'healthRecovery') : delta;
  c.health = Math.round(clamp(healthOf(c) + d, MAX_HEALTH));
}

/** Change Morale. Gains are multiplied by traits (Protagonist: x1.5); losses aren't. */
export function changeMorale(c: Character, delta: number): void {
  const d = delta > 0 ? delta * traitFactor(c, 'moraleGain') : delta;
  c.morale = Math.round(clamp(moraleOf(c) + d, MAX_MORALE));
}

/** How a member came out of a battle: the lowest HP they were taken down to (0-1 of max) and whether they fell. */
export interface BattleCondition {
  id: string;
  lowestHp: number;
  fell: boolean;
}

/**
 * Health a member loses after a battle: maxHealthLoss x the share of HP lost at the worst point (all of it if they
 * fell), x their injury ratio (Iron Will: half).
 */
export function healthLoss(lowestHp: number, fell = false, ratio = 1): number {
  return Math.round(GUILD.condition.maxHealthLoss * (fell ? 1 : 1 - clamp(lowestHp, 1)) * ratio);
}

/** Share of battle damage that turns into lost Health afterwards: 1, or less with a passive like Iron Will (0.5). */
export function injuryRatio(c: Character): number {
  return (c.passiveIds ?? []).slice(0, passiveSlotsForLevel(c.level)).reduce((r, id) => r * (SKILLS[id]?.injuryRatio ?? 1), 1);
}

/** The food and night quality a member expects: slaves lodging.slaveExpectedQuality, everyone else lodging.expectedQuality. */
export function expectedQuality(c: Pick<Character, 'contract'>): number {
  return c.contract?.type === 'slave' ? GUILD.lodging.slaveExpectedQuality : GUILD.lodging.expectedQuality;
}

/** Where a member sleeps when nobody has placed them: lodging.slaveDefault for slaves, lodging.adventurerDefault for everyone else. */
export function defaultLodging(c: Pick<Character, 'contract'>): CityLodging {
  return c.contract?.type === 'slave' ? GUILD.lodging.slaveDefault : GUILD.lodging.adventurerDefault;
}

/** What a night quality means, for the UI. */
export const QUALITY_TEXT = ['the stables', 'an inn or the Outer City House', 'a high-end inn or the Inner City Townhouse', 'a luxury inn or the Inner City Mansion'];

/** Name of a place to spend the night. */
export function lodgingName(l: Lodging): string {
  if (l === 'outside') return 'the stables';
  if (l === 'road') return 'on the road';
  return isResidence(l) ? `your ${GUILD.residences[l].name}` : GUILD.inns[l].name;
}

/**
 * Morale change for a night spent at `where` (better than expected: up; worse: down, per step), before traits:
 * changeMorale multiplies gains (Protagonist x1.5). See moraleGainOf for what the member actually gets.
 */
export function lodgingMorale(c: Character, where: CityLodging): number {
  const diff = LODGING_QUALITY[where] - expectedQuality(c);
  if (diff > 0) return GUILD.lodging.moraleAbovePerStep * diff;
  return diff < 0 ? -GUILD.lodging.moraleBelowPerStep * -diff : 0;
}

/** What a Morale change becomes for `c` once traits apply (gains are multiplied, losses aren't). */
export const moraleGainOf = (c: Character, delta: number) => (delta > 0 ? delta * traitFactor(c, 'moraleGain') : delta);

/**
 * Where a member sleeps in the city: as set in Manage Party, else their default lodging (see defaultLodging),
 * which is also where they go when the party no longer owns the residence they were placed in.
 */
export function lodgingOf(state: GameState, c: Pick<Character, 'id' | 'contract'>): CityLodging {
  const l = state.lodging?.[c.id];
  return !l || (isResidence(l) && !state.residences.includes(l)) ? defaultLodging(c) : l;
}

/** The food a member gets each day: as set in Manage Party, else food.default. */
export const foodOf = (state: GameState, c: Character): FoodTier => state.food[c.id] ?? GUILD.food.default;

/** Morale change for a day's food (better than they expect: up; worse: down, per step), before traits (see lodgingMorale). */
export function foodMorale(c: Character, tier: FoodTier): number {
  const diff = foodQuality(tier) - expectedQuality(c);
  if (diff > 0) return GUILD.food.moraleAbovePerStep * diff;
  return diff < 0 ? -GUILD.food.moraleBelowPerStep * -diff : 0;
}

/** What a food quality means for someone's expectations, for the UI. */
export const FOOD_EXPECT_TEXT = ['poor food', 'common food', 'fine food', 'luxury food'];

export const ACTIVITY_INFO: Record<Activity, { name: string; describe: () => string }> = {
  recover: {
    name: 'Recover',
    describe: () => `Rest up: recovers ${GUILD.schedule.recoverMultiplier * GUILD.condition.healthPerDay} Health a day instead of ${GUILD.condition.healthPerDay}.`,
  },
  training: { name: 'Training', describe: () => `Drills and sparring: +${GUILD.schedule.trainingXp.perLevel} XP per level +${GUILD.schedule.trainingXp.flat} a day.` },
  oddJobs: {
    name: 'Odd Jobs',
    describe: () => `Work around the city: ${Math.round(GUILD.schedule.oddJobsShare * 100)}% of a day of training's XP, in gold (${oddJobsGold(1)} at level 1, ${oddJobsGold(25)} at level 25). Slaves need ${GUILD.slave.workObedience} Obedience.`,
  },
  dayOff: { name: 'Day Off', describe: () => `Take it easy: +${GUILD.schedule.dayOffMorale} Morale a day.` },
  marketplace: {
    name: 'Marketplace',
    describe: () => `Mind the party's stall: sells up to ${GUILD.schedule.marketplaceItemsPerDay} items a day from the Marketplace sale list. Slaves need ${GUILD.slave.workObedience} Obedience.`,
  },
};

/** Work that pays (Odd Jobs, the Marketplace stall): slaves need slave.workObedience Obedience for it. */
export const isWork = (a: Activity) => a === 'oddJobs' || a === 'marketplace';

/** Is this member obedient enough to work (isWork)? Everyone but a slave below slave.workObedience is. */
export const obedientEnoughToWork = (c: Character) => c.contract?.type !== 'slave' || c.contract.obedience >= GUILD.slave.workObedience;

/**
 * Can this member do this activity? Anyone but a mercenary can mind the Marketplace stall, and a slave below
 * slave.workObedience can't work (Odd Jobs, the Marketplace). A schedule they can't keep falls back to the default.
 */
export function canDoActivity(c: Character, a: Activity): boolean {
  if (a === 'marketplace' && c.contract?.type === 'mercenary') return false;
  return !isWork(a) || obedientEnoughToWork(c);
}

/**
 * What an unscheduled member does: Day Off, unless their Health would take longer to heal (at the normal rate) than
 * their Morale takes to fill on Day Off; then Recover, since Health is what holds them back.
 */
export function defaultActivity(c: Character): Activity {
  const healthDays = (100 - healthOf(c)) / (GUILD.condition.healthPerDay * traitFactor(c, 'healthRecovery'));
  const moraleDays = (100 - moraleOf(c)) / (GUILD.schedule.dayOffMorale * traitFactor(c, 'moraleGain'));
  return healthDays > moraleDays ? 'recover' : 'dayOff';
}

/** What a member does on days they aren't on a quest: as scheduled, else the default (defaultActivity). */
export function activityOf(state: GameState, c: Character): Activity {
  const a = state.schedule[c.id];
  return a && canDoActivity(c, a) ? a : defaultActivity(c);
}
