// The Adventurer Guild's quest board, shared by the player and the rival parties.
// Pure logic (no Phaser). Quests are posted daily; rivals take some (see guild.ts), the rest expire.
//
// A quest's enemies are an encounter group (enemies.json groups) found where the quest is (enemies.json locations,
// with weights): its skulls are rolled in its rank's range, then a location whose trip fits the rank's days and that
// has a group fitting those skulls, then a group there by weight, then one of the group's mixes that fits.
import { QUALITIES } from '../data/content';
import { ELITE_TYPES, ENCOUNTER, ENEMIES, ENEMY_GROUPS, LOCATION_GROUPS, POSTING, lairOf, leaderOf } from '../data/enemies';
import { GUILD } from '../data/guild';
import { QUEST_SITES, tripDays } from '../data/region';
import { QUEST_TYPES, RANKS, SPECIAL_QUEST_TYPES, type GameState, type GearKind, type Quest, type QuestType, type Rank } from '../data/types';
import { newId, type Rng } from './character';
import { humanGearQuality, resaleValue } from './gear';
import { collectNeeded, itemsName, treasureNeeded } from './objective';
import { randInt, randomName } from './people';
import { questLevel, questSkulls, questStrength as strengthOfQuest, questUnits as unitsOf, type QuestLike } from './power';

/**
 * Where quests are (the regional map's quest sites), how many days a quest there takes (there and back, including the
 * fight; 0 inside the city), and which quest types it takes (missing: any).
 */
export const PLACES: readonly { id: string; name: string; days: number; types?: readonly QuestType[] }[] = QUEST_SITES.map((n) => ({
  id: n.id, name: n.name, days: tripDays(n.id), ...(n.types ? { types: n.types } : {}),
}));

const TRAVEL = GUILD.board.travel;
/** Days of a quest's journey (what the flat travel bonus pays for): 0 for a quest inside the city. */
const journeyDays = (q: { days?: number }) => Math.max(0, q.days ?? 1);
/** Days of the journey the percentage travel bonus pays for: counted from 0, so every day of it (none in the city). */
const extraDays = (q: { days?: number }) => journeyDays(q);

const S = GUILD.strength;

/** A quest's strength (power.ts questStrength): what its gold and renown come from (questRewardBase). */
export const questStrength = strengthOfQuest;

/** How many enemies a quest sends. */
export const questUnits = unitsOf;

/** A quest's strength per enemy: its strength over its number of enemies. */
export function strengthPerUnit(q: QuestLike): number {
  const units = questUnits(q);
  return units > 0 ? questStrength(q) / units : 0;
}

/**
 * What a quest's gold and renown are measured in: its enemies x (strength per enemy)^rewardExponent, so it pays for
 * each enemy by how dangerous it is, and a quest of the same strength pays a little more for more enemies.
 */
export const questRewardBase = (q: QuestLike) =>
  questUnits(q) * strengthPerUnit(q) ** S.rewardExponent * (q.type ? GUILD.questTypes.rewardScale[q.type] ?? 1 : 1);

/** Strength of one enemy of a type on its own: what its drop or bounty is worth (loot.ts). */
export const typeStrength = (type: string): number => (ENEMIES[type] ? questStrength({ mix: { [type]: 1 } }) : 0);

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

/** How many enemies a quest sends (at most encounter.maxEnemies). */
export function expectedEnemies(q: Pick<Quest, 'mix'>): number {
  return Math.max(1, Math.min(ENCOUNTER.maxEnemies, questUnits(q)));
}

/** How hard a quest is: its skulls, unrounded (for sorting; see dangerRating). */
export const questDifficulty = (q: QuestLike) => questSkulls(q);

/** Skulls per tier on a quest card: white (0.5-5), red laid over them (5.5-10), then black (10.5-15, S rank). */
export const SKULL_TIER = 5;

/**
 * Danger, shown as skulls: from 0.5 in half steps, by the party a quest takes (power.ts questSkulls), on one fixed
 * scale for the whole game: half a skull is a quest three level-1 recruits nearly always come out of well, ten one
 * that five level-20 Adventurers come out of well half the time. No top: S-rank quests go past ten. Cards show 0.5-5
 * as white skulls, 5.5-10 as red skulls laid over them and 10.5-15 as black skulls over those.
 */
export function dangerRating(q: QuestLike): number {
  return roundSkulls(questDifficulty(q));
}

/** Skulls in half steps, from 0.5. */
export const roundSkulls = (skulls: number) => Math.max(0.5, Math.round(skulls * 2) / 2);

/** Shown skulls as words: "½ Skull", "1 Skull", "2½ Skulls". */
export const skullText = (skulls: number) => `${skulls >= 1 ? Math.floor(skulls) : ''}${skulls % 1 ? '½' : ''} Skull${skulls === 1 || skulls === 0.5 ? '' : 's'}`;

const roll = ([lo, hi]: [number, number], rng: Rng) => lo + rng() * (hi - lo);
const round5 = (v: number) => Math.max(5, Math.round(v / 5) * 5);

/** The most one enemy of a type could leave: all of its drops, and the best gear it could have that the party would take. */
function mostFrom(type: string): number {
  const e = ENEMIES[type];
  if (!e) return 0;
  const quality = QUALITIES[e.adventurer ? humanGearQuality(e.level, 0) : e.gearQuality ?? ''];
  const worth = (kind: GearKind, type?: string) => (type && quality && !quality.enemyOnly ? resaleValue(kind, { type, quality: quality.id }) : 0);
  return e.drops.reduce((n, d) => n + d.count * d.value, 0)
    + Math.max(0, ...e.loadouts.map((l) => worth('weapon', l.weapon) + worth('offhand', l.offhand) + worth('armor', l.armor)));
}

/** The most loot a quest could bring home: everything its enemies could leave, and the items past those a Collect Resources quest needs. */
export function mostLoot(q: Pick<Quest, 'mix'> & { resource?: string }): number {
  const C = GUILD.questTypes.collect;
  return Object.entries(q.mix).reduce((n, [type, count]) => n + count * mostFrom(type), 0)
    + (q.resource ? (C.onMap - collectNeeded()) * (C.resources[q.resource]?.value ?? 0) : 0);
}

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

/** The usual gold (no pay roll) of a board quest like this one: the same journey, and enemies as dangerous. */
export function usualGold(q: QuestLike & { days?: number }): number {
  const scale = q.type ? GUILD.questTypes.rewardScale[q.type] ?? 1 : 1;
  return round5((fairReward(q) / scale) * (1 + TRAVEL.goldShare * extraDays(q)) + TRAVEL.gold * journeyDays(q));
}

/** "generous", "fair" or "poor" pay for the danger. */
export function payRating(q: Quest): 'generous' | 'fair' | 'poor' {
  const r = payRatio(q);
  return r >= 1.15 ? 'generous' : r <= 0.87 ? 'poor' : 'fair';
}

// ---- encounter groups and their mixes ------------------------------------------------------------------------------

/** Every mix a group allows (each member from its smallest to its largest count, at least one enemy), as counts. */
const mixCache = new Map<string, number[][]>();
export function groupMixes(gid: string): number[][] {
  let out = mixCache.get(gid);
  if (!out) {
    let mixes: number[][] = [[]];
    for (const m of ENEMY_GROUPS[gid].members) mixes = mixes.flatMap((x) => Array.from({ length: m.max - m.min + 1 }, (_, i) => [...x, m.min + i]));
    out = mixes.filter((x) => x.some((n) => n > 0));
    mixCache.set(gid, out);
  }
  return out;
}

/** A group's mix as how many of each type (its leader first). */
export function mixOf(gid: string, counts: number[]): Record<string, number> {
  const out: Record<string, number> = {};
  ENEMY_GROUPS[gid].members.forEach((m, i) => {
    if (counts[i] > 0) out[m.type] = (out[m.type] ?? 0) + counts[i];
  });
  return out;
}

/**
 * A mix as a quest type sends it: each count x its enemyScale (Defense sends more, Collect Resources fewer), rounded,
 * none below one if there was one, and at most encounter.maxEnemies in all (taken off the largest counts).
 */
export function fieldedMix(mix: Record<string, number>, type: QuestType): Record<string, number> {
  const f = GUILD.questTypes.enemyScale[type] ?? 1;
  const out: Record<string, number> = {};
  for (const [t, n] of Object.entries(mix)) if (n > 0) out[t] = Math.max(1, Math.round(n * f));
  let total = Object.values(out).reduce((a, b) => a + b, 0);
  while (total > ENCOUNTER.maxEnemies) {
    const top = Object.entries(out).sort((a, b) => b[1] - a[1])[0][0];
    out[top] -= 1;
    total -= 1;
  }
  return out;
}

/** Does a mix have an elite in it (a human above posting.eliteAbove)? Groups with one are mostly for Bounty Hunts. */
export const isEliteMix = (mix: Record<string, number>) => Object.entries(mix).some(([t, n]) => n > 0 && ELITE_TYPES.has(t));

/** A group's types, its leader first, with how many of each: "6 Grey Wolves and 1 Dire Wolf". */
export function describeMix(mix: Record<string, number>): string {
  const parts = Object.entries(mix).filter(([, n]) => n > 0).map(([t, n]) => `${n} ${n === 1 ? ENEMIES[t].name : pluralName(t)}`);
  return parts.length > 2 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts.join(' and ');
}

/** A type's name in the plural ("Grey Wolves", "Renegades", "Lizardfolk"). */
export function pluralName(type: string): string {
  const n = ENEMIES[type]?.name ?? type;
  if (/folk$/.test(n)) return n;
  if (/f$/.test(n)) return `${n.slice(0, -1)}ves`;
  if (/[^aeiou]y$/.test(n)) return `${n.slice(0, -1)}ies`;
  if (/(s|sh|ch|x)$/.test(n)) return `${n}es`;
  return `${n}s`;
}

/** "Small group", "" (usual) or "Large band": where the mix falls in its group's range of sizes. */
export function groupLabel(q: Pick<Quest, 'group' | 'mix'>): string {
  const g = ENEMY_GROUPS[q.group];
  if (!g) return '';
  const lo = g.members.reduce((t, m) => t + m.min, 0), hi = g.members.reduce((t, m) => t + m.max, 0);
  if (hi - lo < 3) return '';
  const r = (questUnits(q) - lo) / (hi - lo);
  return r < 0.25 ? 'Small group' : r > 0.75 ? 'Large band' : '';
}

/** One way a quest can go: a location, a group there and one of its mixes, as the quest type fields it. */
interface Option { place: string; group: string; mix: Record<string, number>; elite: boolean; weight: number }

/** A group's mix as a quest type fields it, with its skulls. */
interface Fielded { mix: Record<string, number>; skulls: number; elite: boolean }

/** Every mix of a group as a quest type fields it (none: as it is, for a plain fight), by skulls (lowest first), cached: quest picking only looks them up. */
const fieldedCache = new Map<string, Fielded[]>();
function fieldedMixes(gid: string, type?: QuestType): Fielded[] {
  const key = `${gid}|${type ?? ''}`;
  let out = fieldedCache.get(key);
  if (!out) {
    out = groupMixes(gid).map((counts) => {
      const mix = type ? fieldedMix(mixOf(gid, counts), type) : mixOf(gid, counts);
      return { mix, skulls: questSkulls({ mix, type }), elite: isEliteMix(mix) };
    }).filter((x) => type !== 'bounty' || Object.entries(x.mix).every(([t, n]) => !n || ENEMIES[t].ai === 'human')).sort((a, b) => a.skulls - b.skulls);
    fieldedCache.set(key, out);
  }
  return out;
}

/** The most dangerous a quest of a type can be: the skulls of the strongest band it could send. */
export const mostSkulls = (type: QuestType) =>
  Math.max(...[...new Set(Object.values(LOCATION_GROUPS).flatMap((g) => Object.keys(g)))].map((gid) => fieldedMixes(gid, type).at(-1)?.skulls ?? 0));

/** The mixes of a group, as a quest type fields them (undefined: a plain fight, as on the road), with skulls from `lo` to `hi`. */
export function mixesWithin(gid: string, type: QuestType | undefined, lo: number, hi: number): Fielded[] {
  const list = fieldedMixes(gid, type);
  let a = 0, b = list.length;
  while (a < b) {
    const m = (a + b) >> 1;
    if (list[m].skulls < lo) a = m + 1;
    else b = m;
  }
  let e = a;
  while (e < list.length && list[e].skulls <= hi) e++;
  return list.slice(a, e);
}

/**
 * The enemies for a quest: at `skulls` (within `tol`, widening until something fits), at a location whose trip is
 * within `days` (any, if none is) that takes the quest type, a location with a common group that fits (a Bounty Hunt:
 * any group of humans, who can surrender), each such location alike, then a group there by its weight (elites at posting.eliteWeight of theirs, or
 * eliteBountyWeight in a Bounty Hunt), then one of its fitting mixes. `onlyPlace`: only there.
 */
export function pickEncounter(skulls: number, days: [number, number], type: QuestType, rng: Rng, onlyPlace?: string): { place: string; group: string; mix: Record<string, number> } {
  const bounty = type === 'bounty';
  const places = PLACES.filter((p) => (onlyPlace ? p.id === onlyPlace : p.days >= days[0] && p.days <= days[1]) && (!p.types || p.types.includes(type)));
  const pool = places.length ? places : PLACES.filter((p) => !p.types || p.types.includes(type));
  for (let tol = 0.25; ; tol *= 2) {
    const byPlace = new Map<string, Option[]>();
    for (const p of pool) {
      const opts: Option[] = [];
      for (const [gid, w] of Object.entries(LOCATION_GROUPS[p.id] ?? {})) {
        for (const { mix, elite } of mixesWithin(gid, type, skulls - tol, skulls + tol)) {
          opts.push({ place: p.id, group: gid, mix, elite, weight: w * (elite ? (bounty ? POSTING.eliteBountyWeight : POSTING.eliteWeight) : 1) });
        }
      }
      if (opts.some((o) => bounty || !o.elite)) byPlace.set(p.id, opts);
    }
    if (!byPlace.size && tol < 16) continue;
    if (!byPlace.size) {
      // Nothing anywhere (shouldn't happen): the place's first group, smallest mix.
      const p = pool[0].id;
      const gid = Object.keys(LOCATION_GROUPS[p])[0];
      return { place: p, group: gid, mix: fieldedMix(mixOf(gid, groupMixes(gid)[0]), type) };
    }
    const placeIds = [...byPlace.keys()];
    const place = placeIds[Math.floor(rng() * placeIds.length)];
    const opts = byPlace.get(place)!;
    // The group by weight (each group once, whatever its number of fitting mixes), then one of its mixes.
    const groups = new Map<string, Option[]>();
    for (const o of opts) groups.set(o.group, [...(groups.get(o.group) ?? []), o]);
    const weights = [...groups.entries()].map(([gid, os]) => ({ gid, os, w: Math.max(...os.map((o) => o.weight)) }));
    let x = rng() * weights.reduce((t, g) => t + g.w, 0);
    const pick = weights.find((g) => (x -= g.w) < 0) ?? weights[weights.length - 1];
    const mix = pick.os[Math.floor(rng() * pick.os.length)].mix;
    return { place, group: pick.gid, mix };
  }
}

/** A usual quest of a rank: a mix as near the middle of its skulls as there is (rival parties' promotion trials and pay), cached. */
const usualQuests = new Map<Rank, QuestLike & { group: string }>();
const USUAL_PICKS = 21;
export function usualQuest(rank: Rank): QuestLike & { group: string } {
  let q = usualQuests.get(rank);
  if (!q) {
    const [lo, hi] = GUILD.quests[rank].skulls;
    // The nearest of a spread of picks: any one of them may be a quarter skull off, which is a lot for a promotion trial.
    const off = (x: QuestLike) => Math.abs(questSkulls(x) - (lo + hi) / 2);
    q = Array.from({ length: USUAL_PICKS }, (_, i) => {
      const e = pickEncounter((lo + hi) / 2, GUILD.quests[rank].days, 'subjugation', () => (i + 0.5) / USUAL_PICKS);
      return { mix: e.mix, group: e.group, type: 'subjugation' as const };
    }).reduce((x, y) => (off(y) < off(x) ? y : x));
    usualQuests.set(rank, q);
  }
  return q;
}

/** The party level a quest's enemies are a typical quest for, as a whole level (its stage, for sorting and show). */
export const questStage = (q: QuestLike) => Math.max(1, Math.round(questLevel(q)));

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

/** Names for a ringleader that isn't human. */
const MONSTER_NAMES = ['Grimfang', 'Old One-Eye', 'Bloodmaw', 'Nightclaw', 'Ashjaw', 'Gutripper', 'the Widowmaker', 'Mother Rot', 'Skullsplitter',
  'the Grey Ghost', 'Blackhide', 'Ironjaw', 'the Hollow King', 'Redeye', 'Bonegnaw', 'the Butcher of the Fens'];
/** Bynames for an outlaw. */
const OUTLAW_BYNAMES = ['the Knife', 'Redhand', 'the Butcher', 'Blackwater', 'One-Eye', 'the Fox', 'Crowfeather', 'the Hangman', 'Silvertongue', 'the Wolf'];

/** A Bounty Hunt's ringleader's name: an outlaw's name and byname ("Mara the Fox"), or a monster's ("Grimfang"). */
export function bountyName(type: string, rng: Rng): string {
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(rng() * xs.length)];
  if (ENEMIES[type]?.ai !== 'human') return pick(MONSTER_NAMES);
  return `${randomName(rng() < 0.5 ? 'male' : 'female', rng)} ${pick(OUTLAW_BYNAMES)}`;
}

/**
 * A quest at `rank`: a promotion trial, or one of the type asked for (`forceType`) or rolled for the rank. `danger` sets
 * its skulls whatever the rank's (the Hunter's Guild's, at any distance).
 */
export function makeQuest(rank: Rank, day: number, rng: Rng, promotion = false, forceType?: QuestType, danger?: number): Quest {
  const tier = GUILD.quests[rank];
  // A promotion quest is always a Subjugation.
  const type = promotion ? 'subjugation' : forceType ?? rollQuestType(rank, rng);
  // Its danger first: anywhere in the rank's skulls; a promotion quest is a fair test, in the easier half, usual pay.
  const [lo, hi] = tier.skulls;
  const skulls = danger ?? (promotion ? lo + rng() * ((hi - lo) / 2) : lo + rng() * (hi - lo));
  // The enemies: a group found at a location the rank sends parties to, as the type fields it (Defense sends more,
  // Collect Resources fewer), fitting the skulls. Skulls, gold and renown follow what it sends.
  const enc = pickEncounter(skulls, danger === undefined ? tier.days : [0, Infinity], type, rng);
  const { mix, group } = enc;
  const foes = Object.keys(mix);
  const count = questUnits({ mix });
  const stage = questStage({ mix, type });
  // A special quest pays no gold: its reward is the prisoners or the treasure (huntersGuild.ts huntWorth).
  const special = SPECIAL_QUEST_TYPES.includes(type);
  const pay = promotion || special ? 1 : roll(GUILD.board.pay, rng);
  const { id: placeId, name: place, days } = PLACES.find((p) => p.id === enc.place)!;
  const resources = Object.values(GUILD.questTypes.collect.resources);
  const picked = resources[Math.floor(rng() * resources.length)];
  const resource = type === 'collect' ? picked : undefined;
  // Assault: the main foe's lair.
  const main = ENEMIES[foes[0]];
  const lair = lairOf(mix);
  // A Bounty Hunt: the band's ringleader has a name (it's the only one when the hunt is for a single outlaw).
  const leader = leaderOf(mix) ?? foes[0];
  const target = type === 'bounty' ? bountyName(leader, rng) : undefined;
  const title = resource ? `Gather ${resource.name} at ${place}`
    : type === 'bounty' ? `Bounty: ${count > 1 ? ENEMY_GROUPS[group].name : target} at ${place}`
    : type === 'treasure' ? `Treasure Hunt at ${place}`
    : type === 'explore' ? `Survey ${place}`
      : type === 'assault' ? `${lair === 'Crypt' ? 'Cleanse' : 'Clear'} the ${main.name} ${lair} at ${place}`
        : type === 'defense' ? `Defend the Village at ${place}`
        : `${ENEMY_GROUPS[group].name} at ${place}`;
  const label = groupLabel({ group, mix });
  const size = label === 'Small group' ? ' A small group.' : label === 'Large band' ? ' A large band: expect many of them.' : '';
  const who = describeMix(mix);
  const what = type === 'bounty'
    ? `Wanted: ${target}, ${/^[aeiou]/i.test(ENEMIES[leader].name) ? 'an' : 'a'} ${ENEMIES[leader].name} (Lv ${ENEMIES[leader].level})${count > 1 ? `, and ${describeMix({ ...mix, [leader]: mix[leader] - 1 })}` : ''}. Track ${count > 1 ? 'the whole band' : 'the outlaw'} down at ${place}. The city gate pays for every prisoner you bring back.${size}`
    : type === 'treasure'
      ? `An old map shows ${GUILD.questTypes.treasure.chests} treasure chests hidden at ${place}. ${who} roam the area in groups. Nobody pays you for it: what's in the chests is yours. Every chest holds a valuable to sell, and ${treasureNeeded()} of them lead to the hunt's relic.${size}`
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
    // It pays at least the most loot it could bring home, so its gold is always the bigger part of what it's worth.
    reward: special ? 0 : Math.max(questReward({ mix, days, type }, pay), Math.ceil(mostLoot({ mix, resource: resource?.id }) / 5) * 5),
    renown: questRenown({ mix, days, type }, pay),
    days,
    place: placeId,
    expires: day + (promotion ? 365 : randInt(4, 8, rng)),
    description: `${promotion ? `The guild's ${rank}-rank trial. ` : ''}${what}`,
    ...(promotion ? { promotion: true } : {}),
    ...(target ? { target } : {}),
    foes,
    count,
    group,
    mix,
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

/** The party's quest has been fought and waits to be completed: the party is on its way home with it. */
export const questFought = (state: GameState) => !!state.quest && !!state.travel?.fought && !!state.questReport?.pending;

/** Why the party can't take on another quest (null if it can): one at a time, until it's completed. */
export function questBlock(state: GameState): string | null {
  if (!state.quest) return null;
  return questFought(state) ? `Your quest isn't completed until the party is back in ${GUILD.city}.` : 'You already have a quest. Finish it first.';
}
