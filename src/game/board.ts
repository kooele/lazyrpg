// The Adventurer Guild's quest board, shared by the player and the rival parties.
// Pure logic (no Phaser). Quests are posted daily; rivals take some (see guild.ts), the rest expire.
import { ENCOUNTER, ENEMIES, usualGroup } from '../data/enemies';
import { GUILD } from '../data/guild';
import { QUEST_SITES, tripDays } from '../data/region';
import { QUEST_TYPES, RANKS, type GameState, type Quest, type QuestType, type Rank } from '../data/types';
import { enemyTypesForStage } from './battle';
import { newId, type Rng } from './character';
import { collectNeeded, itemsName, treasureNeeded } from './objective';
import { randInt, randomName } from './people';
import { questFighters, questThreat, skullsOfThreat, strengthOfPower, threatOfSkulls, type QuestLike } from './power';

/**
 * Where quests are (the regional map's quest sites), how many days a quest there takes (there and back, including the
 * fight; 0 inside the city), and which main foes and quest types it takes (missing: any).
 */
export const PLACES: readonly { id: string; name: string; days: number; foes?: readonly string[]; types?: readonly QuestType[] }[] = QUEST_SITES.map((n) => ({
  id: n.id, name: n.name, days: tripDays(n.id), ...(n.foes ? { foes: n.foes } : {}), ...(n.types ? { types: n.types } : {}),
}));

const TRAVEL = GUILD.board.travel;
/** Days of a quest's journey (what the flat travel bonus pays for): 0 for a quest inside the city. */
const journeyDays = (q: { days?: number }) => Math.max(0, q.days ?? 1);
/** Days of the journey the percentage travel bonus pays for: counted from 0, so every day of it (none in the city). */
const extraDays = (q: { days?: number }) => journeyDays(q);

/** Quest rank whose stages contain `stage` (the lowest below them, the highest past them). */
export function rankForStage(stage: number): Rank {
  const tiers = RANKS.map((r) => ({ r, t: GUILD.quests[r] })).sort((a, b) => a.t.stages[0] - b.t.stages[0]);
  return (tiers.find(({ t }) => stage <= t.stages[1]) ?? tiers[tiers.length - 1]).r;
}

const S = GUILD.strength;


/**
 * A quest's strength, from the enemies it can be expected to field (src/game/power.ts): its value (the fighting
 * strength of its enemies, which grows with their number and their stats) and its par level (the level at which the
 * reference party, AI-played, would win strength.parWinRate of the time). Cached per enemy level, size and types.
 */
const cache = new Map<string, { threat: number }>();
function questPower(q: QuestLike): { threat: number } {
  const k = `${q.stage}|${q.count}|${(q.foes ?? []).join(',')}|${q.type ?? ''}`;
  let hit = cache.get(k);
  if (!hit) {
    hit = { threat: questThreat(q) };
    if (cache.size > 2000) cache.clear();
    cache.set(k, hit);
  }
  return hit;
}

/**
 * A quest's strength: the fighting power of its expected enemies (e^threat: groupPower against the four-member
 * reference party of matching strength, in strengthOfPower's units), so a group twice the size is about 3.4 times as
 * strong. Its gold and renown come from it (questRewardBase).
 */
export const questStrength = (q: QuestLike) => strengthOfPower(Math.exp(questPower(q).threat));

/** How many enemies a quest can be expected to field (power.ts questFighters; fractional on average). */
export const questUnits = (q: QuestLike) => questFighters(q).reduce((s, f) => s + (f.weight ?? 1), 0);

/** A quest's strength per enemy: its strength over its expected number of enemies. */
export function strengthPerUnit(q: QuestLike): number {
  const units = questUnits(q);
  return units > 0 ? questStrength(q) / units : 0;
}

/**
 * What a quest's gold and renown are measured in: its expected enemies x (strength per enemy)^rewardExponent, so it
 * pays for each enemy by how dangerous it is, and a quest of the same strength pays a little more for more enemies.
 */
export const questRewardBase = (q: QuestLike) =>
  questUnits(q) * strengthPerUnit(q) ** S.rewardExponent * (q.type ? GUILD.questTypes.rewardScale[q.type] ?? 1 : 1);

/**
 * Strength per enemy of a type at a level (its usual group alone, at a level within its range): what its drop or
 * bounty is worth (loot.ts).
 */
export function typeStrengthPerUnit(type: string, level: number): number {
  const d = ENEMIES[type];
  if (!d) return 0;
  const L = Math.max(d.levels[0], Math.min(d.levels[1], level));
  return strengthPerUnit({ stage: L, count: usualGroup(type, L), foes: [type] });
}

/** The usual gold for a quest: its reward base x goldPerReward (before the board's pay roll). */
export const fairReward = (q: QuestLike) => questRewardBase(q) * S.goldPerReward;

/**
 * Renown for completing a quest: its reward base x renownPerReward, then x (1 + renownPayFactor x (1 - pay)), so a
 * quest that pays below the usual rate earns more renown and one that pays above it earns less, then the travel bonus
 * (board.travel): renownShare and a flat renown for each day of the journey (none for a quest in the city). `pay` is the quest's pay roll (1 = usual).
 */
export function questRenown(q: QuestLike & { days?: number }, pay = 1): number {
  const base = questRewardBase(q) * S.renownPerReward * Math.max(0, 1 + S.renownPayFactor * (1 - pay));
  return Math.max(1, Math.round(base * (1 + TRAVEL.renownShare * extraDays(q)) + TRAVEL.renown * journeyDays(q)));
}

/**
 * About how many enemies a quest sends: its group size over the average threat of its enemy types
 * (rats are 0.5 each, so a group of 4 is about 8 of them), at most encounter.maxEnemies.
 */
export function expectedEnemies(q: Pick<Quest, 'count' | 'foes'>): number {
  const types = (q.foes ?? []).filter((f) => ENEMIES[f]);
  const each = types.length ? types.reduce((sum, f) => sum + ENEMIES[f].threat, 0) / types.length : 1;
  return Math.max(1, Math.min(ENCOUNTER.maxEnemies, Math.ceil(q.count / each - 1e-9)));
}

/** How hard a quest is: its skulls, unrounded (for sorting; see dangerRating). */
export const questDifficulty = (q: QuestLike) => skullsOfThreat(questPower(q).threat);

/** Skulls per tier on a quest card: white (0.5-5), red laid over them (5.5-10), then black (10.5-15, S rank). */
export const SKULL_TIER = 5;

/**
 * Danger, shown as skulls: from 0.5 in half steps, from the quest's threat (the power of its enemies, power.ts) on
 * one fixed scale for the whole game: half a skull is a quest three level-1 recruits nearly always come out of well,
 * ten one that five level-20 Adventurers come out of well half the time. No top: S-rank quests go past ten.
 * Cards show 0.5-5 as white skulls, 5.5-10 as red skulls laid over them and 10.5-15 as black skulls over those.
 */
export function dangerRating(q: QuestLike): number {
  return roundSkulls(questDifficulty(q));
}

/** Skulls in half steps, from 0.5. */
export const roundSkulls = (skulls: number) => Math.max(0.5, Math.round(skulls * 2) / 2);

/** The threat a number of skulls stands for (power.ts). */
export const skullThreat = threatOfSkulls;

const roll = ([lo, hi]: [number, number], rng: Rng) => lo + rng() * (hi - lo);
const round5 = (v: number) => Math.max(5, Math.round(v / 5) * 5);

/** How well a quest pays for its danger: reward / the usual reward for its strength (1 = fair). */
export function payRatio(q: Quest): number {
  return (q.reward - TRAVEL.gold * journeyDays(q)) / (fairReward(q) * (1 + TRAVEL.goldShare * extraDays(q)));
}

/**
 * A quest's reward: its usual gold x the pay roll, plus the travel bonus (board.travel): goldShare and a flat gold for
 * each day of the journey (none for a quest in the city).
 */
export function questReward(q: QuestLike & { days?: number }, pay = 1): number {
  return round5(fairReward(q) * pay * (1 + TRAVEL.goldShare * extraDays(q)) + TRAVEL.gold * journeyDays(q));
}

/** "generous", "fair" or "poor" pay for the danger. */
export function payRating(q: Quest): 'generous' | 'fair' | 'poor' {
  const r = payRatio(q);
  return r >= 1.15 ? 'generous' : r <= 0.87 ? 'poor' : 'fair';
}

/** "Small group", "" (usual) or "Large band": the group size against its main enemy type's usual group. */
export function groupLabel(q: QuestLike): string {
  const main = q.foes?.[0] ?? '';
  if (!ENEMIES[main]) return '';
  const usual = usualGroup(main, q.stage);
  const r = q.count / usual;
  return r < 0.88 ? 'Small group' : r > 1.15 ? 'Large band' : '';
}

/** A quest's group is GROUP_RANGE of its main type's usual group (largest / smallest = 1.33 / 0.75 = 1.77). */
export const GROUP_RANGE: [number, number] = [0.75, 4 / 3];

/** The threat of a type's usual group at a level (alone), cached. */
const typeThreats = new Map<string, number>();
function typeThreat(type: string, level: number): number {
  const k = `${type}@${level}`;
  let t = typeThreats.get(k);
  if (t === undefined) {
    t = questThreat({ stage: level, count: usualGroup(type, level), foes: [type] });
    typeThreats.set(k, t);
  }
  return t;
}

/** The other fitting types that fight like `main` at `level`, after it (pickFoes for a chosen main type). */
function companions(main: string, level: number): string[] {
  const fit = enemyTypesForStage(level).map((t) => t.type);
  return [main, ...fit.filter((t) => t !== main && ENEMIES[t].ai === ENEMIES[main].ai)];
}

/**
 * The group size (threat points) that gives `foes` at `level` the threat `target`, within GROUP_RANGE of the main
 * type's usual group. Power grows with size^numbersExponent, so a step or two of log-scaling lands it.
 */
function countForThreat(level: number, foes: string[], target: number): number {
  const usual = usualGroup(foes[0], level);
  const [lo, hi] = GROUP_RANGE.map((r) => r * usual);
  const k = GUILD.strength.numbersExponent;
  let c = usual;
  for (let i = 0; i < 2; i++) {
    const t = questThreat({ stage: level, count: c, foes });
    c = Math.min(hi, Math.max(lo, c * Math.exp((target - t) / k)));
  }
  return Math.round(c * 20) / 20;
}

/**
 * A quest's enemies for a target number of skulls: an enemy type (each type with a level whose usual group is
 * within GROUP_RANGE of the threat is as likely), the level of it whose usual group comes closest, its same-style
 * companions, and the group size that fits. With none in reach, the closest type and level. `scale` is how much more
 * power the quest type makes of the group (its threatScale, and its enemyScale's extra numbers), so the group is
 * picked for that much less.
 */
export function enemiesForSkulls(skulls: number, rng: Rng, scale = 1): { stage: number; count: number; foes: string[] } {
  const target = skullThreat(skulls) - Math.log(scale);
  const k = GUILD.strength.numbersExponent;
  const reach = [k * Math.log(GROUP_RANGE[0]), k * Math.log(GROUP_RANGE[1])];
  const options: { type: string; level: number; gap: number }[] = [];
  let closest: { type: string; level: number; gap: number } | null = null;
  for (const def of Object.values(ENEMIES)) {
    let best: { type: string; level: number; gap: number } | null = null;
    for (let L = def.levels[0]; L <= def.levels[1]; L++) {
      const gap = target - typeThreat(def.id, L);
      const o = { type: def.id, level: L, gap };
      if (!closest || Math.abs(gap) < Math.abs(closest.gap)) closest = o;
      if (gap >= reach[0] && gap <= reach[1] && (!best || Math.abs(gap) < Math.abs(best.gap))) best = o;
    }
    if (best) options.push(best);
  }
  const pick = options.length ? options[Math.floor(rng() * options.length)] : closest!;
  const foes = companions(pick.type, pick.level);
  return { stage: pick.level, count: countForThreat(pick.level, foes, target), foes };
}

/** A usual quest of a rank: the middle of its skulls (rival parties' promotion trials, Quick Battle). */
const usualQuests = new Map<Rank, { stage: number; count: number; foes: string[] }>();
export function usualQuest(rank: Rank): { stage: number; count: number; foes: string[] } {
  let q = usualQuests.get(rank);
  if (!q) {
    const [lo, hi] = GUILD.quests[rank].skulls;
    q = enemiesForSkulls((lo + hi) / 2, () => 0.5);
    usualQuests.set(rank, q);
  }
  return q;
}

/** The group size of a rank's usual quest (threat points). */
export const usualCount = (rank: Rank) => usualQuest(rank).count;

/** What a Collect Resources quest gathers (its title and description). */
/** A quest type for a rank, by its posting weights (questTypes.weights in guild.json). */
export function rollQuestType(rank: Rank, rng: Rng): QuestType {
  const w = GUILD.questTypes.weights[rank];
  const total = QUEST_TYPES.reduce((sum, t) => sum + w[t], 0);
  let x = rng() * total;
  for (const t of QUEST_TYPES) {
    x -= w[t];
    if (x < 0) return t;
  }
  return 'subjugation';
}

/** Names for a wanted monster (a Bounty Hunt's target that isn't human). */
const MONSTER_NAMES = ['Grimfang', 'Old One-Eye', 'Bloodmaw', 'Nightclaw', 'Ashjaw', 'Gutripper', 'the Widowmaker', 'Mother Rot', 'Skullsplitter',
  'the Grey Ghost', 'Blackhide', 'Ironjaw', 'the Hollow King', 'Redeye', 'Bonegnaw', 'the Butcher of the Fens'];
/** Bynames for a wanted outlaw (a human target). */
const OUTLAW_BYNAMES = ['the Knife', 'Redhand', 'the Butcher', 'Blackwater', 'One-Eye', 'the Fox', 'Crowfeather', 'the Hangman', 'Silvertongue', 'the Wolf'];

/** A Bounty Hunt target's name: an outlaw's name and byname ("Mara the Fox"), or a monster's ("Grimfang"). */
export function bountyName(type: string, rng: Rng): string {
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(rng() * xs.length)];
  if (ENEMIES[type]?.ai !== 'human') return pick(MONSTER_NAMES);
  return `${randomName(rng() < 0.5 ? 'male' : 'female', rng)} ${pick(OUTLAW_BYNAMES)}`;
}

export function makeQuest(rank: Rank, day: number, rng: Rng, promotion = false, forceType?: QuestType): Quest {
  const tier = GUILD.quests[rank];
  // A promotion quest is always a Subjugation.
  const type = promotion ? 'subjugation' : forceType ?? rollQuestType(rank, rng);
  // Its danger first: anywhere in the rank's skulls; a promotion quest is a fair test, in the easier half, usual pay.
  const [lo, hi] = tier.skulls;
  const skulls = promotion ? lo + rng() * ((hi - lo) / 2) : lo + rng() * (hi - lo);
  // The group is picked to fit the skulls as the type sends it: for its threatScale (a Subjugation's patrols are
  // smaller than an Assault's hideout for the same skulls) and its enemyScale (Defense sends more of them, Collect
  // Resources fewer), so every type's skulls land in the rank's range. Skulls, gold and renown follow what it sends.
  const T = GUILD.questTypes;
  const scale = T.threatScale[type] * T.enemyScale[type] ** GUILD.strength.numbersExponent;
  const rolled = enemiesForSkulls(skulls, rng, scale);
  const { stage, foes } = rolled;
  const count = Math.max(0.5, Math.round(rolled.count * T.enemyScale[type] * 20) / 20);
  const pay = promotion ? 1 : roll(GUILD.board.pay, rng);
  // The journey: a place that takes the quest (its main foe and type), whose distance is within the rank's days (the
  // nearest distance if none is). A roll of 0 days with no city site for these foes rolls again among the rest.
  const fits = PLACES.filter((p) => (!p.foes || p.foes.includes(foes[0])) && (!p.types || p.types.includes(type)));
  let dayRoll = randInt(tier.days[0], tier.days[1], rng);
  if (dayRoll === 0 && !fits.some((p) => p.days === 0)) dayRoll = randInt(1, Math.max(1, tier.days[1]), rng);
  const near = Math.min(...fits.map((p) => Math.abs(p.days - dayRoll)));
  const places = fits.filter((p) => Math.abs(p.days - dayRoll) === near);
  const { id: placeId, name: place, days } = places[Math.floor(rng() * places.length)];
  const resources = Object.values(GUILD.questTypes.collect.resources);
  const picked = resources[Math.floor(rng() * resources.length)];
  const resource = type === 'collect' ? picked : undefined;
  // Assault: the main foe's lair, by kind (beasts keep a den, the dead a crypt, everyone else a hideout).
  const main = ENEMIES[foes[0]];
  const lair = main.ai === 'beast' ? 'Den' : main.ai === 'evil' ? 'Crypt' : 'Hideout';
  const target = type === 'bounty' ? bountyName(foes[0], rng) : undefined;
  const title = resource ? `Gather ${resource.name} at ${place}`
    : type === 'bounty' ? `Bounty: ${target} at ${place}`
    : type === 'treasure' ? `Treasure Hunt at ${place}`
    : type === 'explore' ? `Survey ${place}`
      : type === 'assault' ? `${lair === 'Crypt' ? 'Cleanse' : 'Clear'} the ${main.name} ${lair} at ${place}`
        : type === 'defense' ? `Defend the Village at ${place}`
        : `${main.questTitle} at ${place}`;
  const names = foes.map((t) => `${ENEMIES[t].name.replace(/f$/, 've')}s (Lv ${stage})`);
  const group = groupLabel({ stage, count, foes });
  const size = group === 'Small group' ? ' A small group.' : group === 'Large band' ? ' A large band: expect many of them.' : '';
  const who = names.length > 2 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names.join(' and ');
  const others = foes.length > 1 || count / ENEMIES[foes[0]].threat > 1.5;
  const what = type === 'bounty'
    ? `Wanted: ${target}, ${/^[aeiou]/i.test(main.name) ? 'an' : 'a'} ${main.name} (Lv ${stage}) tougher than the rest${others ? `, with ${who}` : ''}. Track them down at ${place} and take them down, dead${main.ai === 'human' ? ' or alive (alive, they go to the city gate as a prisoner)' : ''}. If they get away, the bounty is lost.${size}`
    : type === 'treasure'
      ? `An old map shows ${T.treasure.chests} treasure chests hidden at ${place}. ${who} roam the area in groups. Open ${treasureNeeded()} for the full reward and the hunt's prize; every chest holds a valuable to sell.${size}`
    : resource
    ? `Bring back ${collectNeeded()} ${itemsName(resource, collectNeeded()).toLowerCase()} from ${place} (${GUILD.questTypes.collect.onMap} are out there; keep any extras). ${who} roam the area.${size}`
    : type === 'defense'
      ? `${who} are coming to raid the village at ${place}, down the road and from both sides of it. Hold it: while none of you stands in it, every raider inside carries off ${Math.round(GUILD.questTypes.defense.plunderPerRaider * 100)}% of it.${size}`
      : type === 'assault'
      ? `Clear out the ${main.name.toLowerCase()} ${lair.toLowerCase()} at ${place}: ${who} hold it. The entrance is the only way in or out.${size}`
      : type === 'explore'
      ? `Map ${place} for the guild: see ${Math.round(GUILD.questTypes.fullAt.explore * 100)}% of the area. ${who} roam it in groups.${size}`
      : `${who} reported at ${place}.${size}`;
  return {
    id: newId('q'),
    type,
    ...(resource ? { resource: resource.id } : {}),
    title: promotion ? `Promotion: ${title}` : title,
    rank,
    stage,
    reward: questReward({ stage, count, foes, days, type }, pay),
    renown: questRenown({ stage, count, foes, days, type }, pay),
    days,
    place: placeId,
    expires: day + (promotion ? 365 : randInt(4, 8, rng)),
    description: `${promotion ? `The guild's ${rank}-rank trial. ` : ''}${what}`,
    ...(promotion ? { promotion: true } : {}),
    ...(target ? { target } : {}),
    foes,
    count,
  };
}

/** A rank picked by the board's posting weights (board.rankWeights: S 1, A 7, B 20, C 60, D 40 out of 128). */
function postedRank(rng: Rng): Rank {
  const w = GUILD.board.rankWeights;
  const total = RANKS.reduce((s, r) => s + w[r], 0);
  let x = rng() * total;
  for (const r of RANKS) {
    x -= w[r];
    if (x < 0) return r;
  }
  return 'D';
}

/**
 * The day's postings: expired quests come down, up to board.maxPostsPerDay new ones go up (until the board holds
 * boardSize; `maxPosts` overrides that, e.g. to fill a new game's board). Nothing is kept back for the player:
 * rivals can take every quest at the player's rank.
 */
export function postQuests(state: GameState, rng: Rng, maxPosts = GUILD.board.maxPostsPerDay): void {
  const g = state.guild;
  g.board = g.board.filter((q) => q.expires >= state.day);
  const regular = () => g.board.filter((q) => !q.promotion).length;
  for (let i = 0; i < maxPosts && regular() < GUILD.boardSize; i++) g.board.push(makeQuest(postedRank(rng), state.day, rng));
}
