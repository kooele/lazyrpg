// Strategic Layer condition of party members: Health (0-100, separate from battle HP) and Morale (0-100).
// Pure logic (no Phaser).
import { SKILLS, passiveSlotsForLevel } from '../data/content';
import { GUILD, LODGING_QUALITY, foodQuality, isResidence, oddJobsGold, type Activity, type CityLodging, type FoodTier, type Lodging, type Schedule } from '../data/guild';
import { itemsPerDay } from './marketplace';
import { asKnown, revealAll, revealTrait, traitMult, traitsWith, traitValueOf } from './traits';
import type { Character, GameState, TraitId } from '../data/types';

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

/**
 * Total share of every battle stat a party member loses: injury, Morale (half for a Professional) and Obedience, multiplied
 * together. For what the party sees, pass asKnown(c).
 */
export function combatPenalty(c: Character): number {
  const morale = moralePenalty(c) * traitMult(c, 'moralePenalty');
  return 1 - (1 - injuryPenalty(c)) * (1 - morale) * (1 - obediencePenalty(c));
}

/**
 * A trait effect for a member: every trait's multiplier, multiplied together (1 without traits). For what the party
 * sees (tooltips), pass asKnown(c) so hidden traits stay hidden.
 */
export const traitFactor = (c: Pick<Character, 'traits'>, key: 'healthRecovery' | 'moraleGain' | 'moraleLoss') => traitMult(c, key);

/**
 * Change Health. Recovery (a gain) is multiplied by traits (Hardy: x1.5); a hidden one that made a difference is
 * revealed, unless the party isn't there to see it (`seen` false: someone in the guild hall).
 */
export function changeHealth(c: Character, delta: number, seen = true): void {
  const was = healthOf(c);
  const d = delta > 0 ? delta * traitFactor(c, 'healthRecovery') : delta;
  c.health = Math.round(clamp(was + d, MAX_HEALTH));
  if (seen && delta > 0 && c.health !== Math.round(clamp(was + delta, MAX_HEALTH))) revealAll(c, traitsWith(c, 'healthRecovery'));
}

/**
 * Change Morale, after traits: gains x moraleGain (Apathetic x0.75), losses x moraleLoss (Apathetic
 * x0.75). A hidden trait that made a difference is revealed (if `seen`, see changeHealth).
 */
export function changeMorale(c: Character, delta: number, seen = true): void {
  const was = moraleOf(c);
  const key = delta > 0 ? 'moraleGain' : 'moraleLoss';
  const d = delta * traitMult(c, key);
  c.morale = Math.round(clamp(was + d, MAX_MORALE));
  if (seen && delta && c.morale !== Math.round(clamp(was + delta, MAX_MORALE))) revealAll(c, traitsWith(c, key));
}

/**
 * Morale each member who went loses for a quest (before injuries): moralePerTurn per round of the battle, and
 * moraleFailedQuest more for a failed quest, scaled by how far it fell short (see failShortfall: 1 = nothing done).
 */
export const questMoraleLoss = (turns: number, shortfall = 0, roundShare = 1) =>
  Math.max(0, turns) * GUILD.condition.moralePerTurn * roundShare + Math.round(Math.max(0, Math.min(1, shortfall)) * GUILD.condition.moraleFailedQuest);

/** How a member came out of a battle: the lowest HP they were taken down to (0-1 of max) and whether they fell. */
export interface BattleCondition {
  id: string;
  lowestHp: number;
  fell: boolean;
  /** Enemies they killed (Glory Hound). Missing = not counted. */
  kills?: number;
  /** Health they lost bleeding out, on top of the fall's. */
  bled?: number;
  /**
   * What became of someone who fell (see Battle.conditions). They die if they bled out in the battle, were still
   * bleeding when it ended (leftBleeding), or were stabilized but left behind by a party that fled, and unlucky
   * (leftBehind); gotAway: left behind the same way, and they made it home. Missing: stabilized, and brought home.
   */
  fate?: 'bledOut' | 'leftBleeding' | 'leftBehind' | 'gotAway';
}

/**
 * Health a member loses after a battle: maxHealthLoss x the share of HP lost at the worst point (all of it if they
 * fell), x their injury ratio (Iron Will: half).
 */
export function healthLoss(lowestHp: number, fell = false, ratio = 1): number {
  return Math.round(GUILD.condition.maxHealthLoss * (fell ? 1 : 1 - clamp(lowestHp, 1)) * ratio);
}

/** Share of battle damage that turns into lost Health afterwards: 1, less with a passive like Iron Will (0.5), more for a Frail member (x1.5). */
export function injuryRatio(c: Character): number {
  return (c.passiveIds ?? []).slice(0, passiveSlotsForLevel(c.level)).reduce((r, id) => r * (SKILLS[id]?.injuryRatio ?? 1), 1) * traitMult(c, 'injury');
}

/**
 * The food and night quality a member expects: slaves lodging.slaveExpectedQuality, everyone else
 * lodging.expectedQuality; an Ascetic only the poorest (0), a Highborn a step more (at most luxury, 3).
 */
export function expectedQuality(c: Pick<Character, 'contract' | 'traits'>): number {
  if (traitValueOf(c, 'expectsNothing')) return 0;
  const base = c.contract?.type === 'slave' ? GUILD.lodging.slaveExpectedQuality : GUILD.lodging.expectedQuality;
  return Math.min(3, base + (traitValueOf(c, 'expectsMore')?.value ?? 0));
}

/** An Ascetic gets no Morale from food or lodging better than they expect. */
const comfortCounts = (c: Pick<Character, 'traits'>) => !traitValueOf(c, 'expectsNothing');

/** Where a member sleeps when nobody has placed them: lodging.slaveDefault for slaves, lodging.adventurerDefault for everyone else. */
export function defaultLodging(c: Pick<Character, 'contract'>): CityLodging {
  return c.contract?.type === 'slave' ? GUILD.lodging.slaveDefault : GUILD.lodging.adventurerDefault;
}

/** What a night quality means, for the UI (0 to 3: what a member can expect; outside, -1, is below them all). */
export const QUALITY_TEXT = ['the stables', 'an inn or the Harbour Street or Riverside House', 'a high-end inn or the Park Lane Townhouse', 'a luxury inn or the Cathedral Square Mansion'];

/** Name of a place to spend the night. */
export function lodgingName(l: Lodging): string {
  if (l === 'stables') return 'the stables';
  if (l === 'outside') return 'outside';
  if (l === 'road') return 'on the road';
  return isResidence(l) ? `your ${GUILD.residences[l].name}` : `a ${GUILD.inns[l].name.toLowerCase()}`;
}

/**
 * Morale change for a night spent at `where` (better than expected: up; worse: down, per step), before traits:
 * changeMorale multiplies gains (Apathetic x0.75). See moraleGainOf for what the member actually gets.
 */
export function lodgingMorale(c: Character, where: CityLodging): number {
  const diff = LODGING_QUALITY[where] - expectedQuality(c);
  if (diff > 0) return comfortCounts(c) ? GUILD.lodging.moraleAbovePerStep * diff : 0;
  return diff < 0 ? -GUILD.lodging.moraleBelowPerStep * -diff : 0;
}

/** What a Morale change becomes for `c` once traits apply (Apathetic: x0.75, gains and losses alike). */
export const moraleGainOf = (c: Character, delta: number) => delta * traitFactor(c, delta > 0 ? 'moraleGain' : 'moraleLoss');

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

/**
 * Morale change for a day's food (better than they expect: up; worse: down, per step), before Morale gain traits (see
 * lodgingMorale). An Ascetic gains none. `better`: steps the food counts better than it is,
 * up to luxury (a Camp Cook on the road).
 */
export function foodMorale(c: Character, tier: FoodTier, better = 0): number {
  const diff = Math.min(3, foodQuality(tier) + better) - expectedQuality(c);
  if (diff > 0) return comfortCounts(c) ? GUILD.food.moraleAbovePerStep * diff : 0;
  return diff < 0 ? -GUILD.food.moraleBelowPerStep * -diff : 0;
}

/**
 * Morale change for a night on the road, before Morale gain traits (see lodgingMorale): camped with supplies to eat (the
 * stables and travel.roadFood; `better`: a Camp Cook's steps), or at a settlement's inn (travel.innTier and innFood).
 */
export const campMorale = (c: Character, better = 0) => foodMorale(c, GUILD.travel.roadFood, better) + lodgingMorale(c, 'stables');
export const innMorale = (c: Character) => foodMorale(c, GUILD.travel.innFood) + lodgingMorale(c, GUILD.travel.innTier);

/** The best Camp Cook among those camping, and how many steps better they make the supplies count (undefined: none). */
export const campCook = (members: Character[]) =>
  members.flatMap((c) => { const t = traitValueOf(c, 'roadFood'); return t ? [{ c, ...t }] : []; }).sort((a, b) => b.value - a.value)[0];

/** What a food quality means for someone's expectations, for the UI. */
export const FOOD_EXPECT_TEXT = ['poor food', 'common food', 'fine food', 'luxury food'];

export const ACTIVITY_INFO: Record<Activity, { name: string; describe: () => string }> = {
  recover: {
    name: 'Recover',
    describe: () => `Rest up: recovers ${GUILD.schedule.recoverMultiplier * GUILD.condition.healthPerDay} Health a day instead of ${GUILD.condition.healthPerDay}.`,
  },
  training: { name: 'Training', describe: () => `Drills and sparring: +${GUILD.schedule.trainingXp.perLevel} XP per level +${GUILD.schedule.trainingXp.flat} a day.` },
  oddJobs: {
    name: 'Minor Quests',
    describe: () => `Small tasks around the city: ${oddJobsGold(1)} gold a day at level 1, and ${GUILD.schedule.oddJobsGold.perLevel} more per level. Costs ${GUILD.schedule.workMorale} Morale. Slaves need ${GUILD.slave.workObedience} Obedience.`,
  },
  dayOff: { name: 'Day Off', describe: () => `Take it easy: +${GUILD.schedule.dayOffMorale} Morale a day.` },
  marketplace: {
    name: 'Marketplace',
    describe: () => `Mind the party's stall: sells up to ${GUILD.schedule.marketplaceItemsPerDay} items a day from the Marketplace sale list. Costs ${GUILD.schedule.workMorale} Morale. Slaves need ${GUILD.slave.workObedience} Obedience.`,
  },
};

/** Work that pays (Minor Quests, the Marketplace stall): slaves need slave.workObedience Obedience for it. */
export const isWork = (a: Activity) => a === 'oddJobs' || a === 'marketplace';

/** Is this member obedient enough to work (isWork)? Everyone but a slave below slave.workObedience is. */
export const obedientEnoughToWork = (c: Character) => c.contract?.type !== 'slave' || c.contract.obedience >= GUILD.slave.workObedience;

/**
 * Can this member do this activity? A slave below slave.workObedience can't work (Minor Quests, the Marketplace). A schedule they can't keep falls back to Auto.
 */
export function canDoActivity(c: Character, a: Activity): boolean {
  return !isWork(a) || obedientEnoughToWork(c);
}

/**
 * Morale a day of `a` gives (Day Off) or costs (work: schedule.workMorale), before the traits on every Morale change
 * (see moraleGainOf). `trait`: the one that gives it a value of its own (Restless).
 */
export function activityMorale(c: Pick<Character, 'traits'>, a: Activity): { morale: number; trait?: TraitId } {
  const own = a === 'recover' ? null : traitValueOf(c, a === 'dayOff' ? 'dayOffMorale' : 'workMorale');
  if (own) return { morale: own.value, trait: own.id };
  return { morale: a === 'dayOff' ? GUILD.schedule.dayOffMorale : isWork(a) ? -GUILD.schedule.workMorale : 0 };
}

/**
 * What a day does to someone's Health and Morale: a night's recovery (faster on Recover) and the activity's Morale
 * (activityMorale). `a` null: out on a quest, so only the night counts. `seen`: see changeHealth.
 */
export function spendDay(c: Character, a: Activity | null, seen = true): void {
  changeHealth(c, GUILD.condition.healthPerDay * (a === 'recover' ? GUILD.schedule.recoverMultiplier : 1), seen);
  if (!a) return;
  const { morale, trait } = activityMorale(c, a);
  if (morale) changeMorale(c, morale, seen);
  if (trait && seen) revealTrait(c, trait);
}

/** The battle penalty (combatPenalty) `c` would be left with after a day of `a`. */
function penaltyAfter(c: Character, a: Activity): number {
  const next = { ...c };
  spendDay(next, a, false);
  return combatPenalty(next);
}

/** The better way to rest: Recover if it would cut their battle penalty more than a Day Off, else a Day Off. */
export const restActivity = (c: Character): 'recover' | 'dayOff' =>
  (penaltyAfter(c, 'recover') < penaltyAfter(c, 'dayOff') - 1e-9 ? 'recover' : 'dayOff');

/**
 * How an adventurer left to themselves spends a day (the guild hall, rival parties, and Auto in the party): Recover if
 * it does more for them than a Day Off (restActivity), a Day Off at schedule.autoDayOffMorale Morale or less (or if they
 * can't work), Minor Quests otherwise.
 */
export function ownActivity(c: Character): 'recover' | 'dayOff' | 'oddJobs' {
  if (restActivity(c) === 'recover') return 'recover';
  return moraleOf(c) <= GUILD.schedule.autoDayOffMorale || !canDoActivity(c, 'oddJobs') ? 'dayOff' : 'oddJobs';
}

/** Members who follow their schedule today: everyone not out on the road (`away`), or on or just back from a quest. */
export function scheduledMembers(state: GameState, away: string[] = state.travel?.members ?? []): Character[] {
  const busy = new Set([...away, ...(state.lastQuestDay === state.day ? state.questMembers : [])]);
  return state.party.filter((c) => !busy.has(c.id));
}

/**
 * Is there anything left on the sale list for `c` to sell today? Members set to Marketplace duty take their share
 * first (itemsPerDay), then those on Auto who work today, in the party's order.
 */
function stallNeeds(state: GameState, c: Character, away?: string[]): boolean {
  const others = scheduledMembers(state, away).filter((m) => m.id !== c.id);
  const at = state.party.findIndex((m) => m.id === c.id);
  const ahead = others.filter((m) => {
    const s = scheduleOf(state, m);
    if (s === 'marketplace') return canDoActivity(m, s);
    return s === 'auto' && state.party.indexOf(m) < at && ownActivity(asKnown(m)) === 'oddJobs';
  });
  return state.marketplace.length > ahead.reduce((n, m) => n + itemsPerDay(asKnown(m)), 0);
}

/**
 * What a member on Auto does today: as ownActivity, but they mind the Marketplace stall instead of doing Minor Quests
 * while there's something for them to sell. Goes by the traits the party knows, so a hidden one isn't given away.
 */
export function autoActivity(state: GameState, c: Character, away?: string[]): Activity {
  const a = ownActivity(asKnown(c));
  return a === 'oddJobs' && stallNeeds(state, c, away) ? 'marketplace' : a;
}

/** A member's schedule: as the player set it, else Auto. */
export const scheduleOf = (state: GameState, c: Pick<Character, 'id'>): Schedule => state.schedule[c.id] ?? 'auto';

/** What a member does on days they aren't on a quest: as scheduled, or as they pick on Auto (autoActivity) or when they can't keep their schedule. */
export function activityOf(state: GameState, c: Character, away?: string[]): Activity {
  const s = scheduleOf(state, c);
  return s !== 'auto' && canDoActivity(c, s) ? s : autoActivity(state, c, away);
}
