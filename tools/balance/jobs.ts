// Balance jobs: the cross product of party and quest settings, each cell fought over the same seeds
// (common random numbers, so neighbouring cells compare on the same maps; plans whose quests are averaged give each quest
// maps of its own: shard.sim.ts).
import { ENCOUNTER, ENEMIES, ENEMY_GROUPS, LOCATION_GROUPS } from '../../src/data/enemies';
import { QUALITIES } from '../../src/data/content';
import { GUILD } from '../../src/data/guild';
import { partyFighters, powerRatio, questFighters, questLevel, questSkulls, referenceGearMultiplier, referenceParty, referenceSize, skullsAtLevel, typicalScore, duelLevel, enemyFighter } from '../../src/game/power';
import { QUEST_TYPES, RANKS, type QuestType } from '../../src/data/types';
import { fieldedMix, groupMixes, makeQuest, mixOf, pickEncounter, rollQuestType } from '../../src/game/board';
import { adventurerRank } from '../../src/game/guild';
import { makeRng } from '../../src/game/character';
import { buildParty, type PartySpec, type QuestSpec } from './sim';

export interface Cell {
  id: string;
  party: PartySpec;
  quest: QuestSpec;
}

export interface JobArgs {
  name: string;
  seeds: number;
  /** First seed index (so a job can be extended with more seeds later). */
  seedStart?: number;
  level?: number[];
  /** Plans 'board' and 'groups': the party's level relative to the quest's typical level. */
  levelOffset?: number[];
  talent?: string[];
  quality?: string[];
  size?: number[];
  builds?: string[];
  /** Plans 'skulls' and 'foeskulls': the quests' skulls. */
  skulls?: number[];
  /** The default plan: how many of each of `foes`; the other plans: how many quests per cell group. */
  count?: number[];
  /** The default plan: the enemy types of the quest; 'types': the types to test; 'questtypes': the quest types. */
  foes?: string[];
  /** A preset in place of the cross product: 'types', 'levels', 'ranks', 'skulls', 'board', 'questtypes', 'foeskulls', 'groups'. */
  plan?: string;
  /** Random-recruit parties (buildParty's `random` seeds) instead of the reference builds. */
  random?: number[];
  /** Plans 'foeskulls', 'groups' and 'levels': fight as this quest type. */
  qtype?: string[];
  /** Plan 'levels': the first of its quests to fight (the rest follow), for quests no earlier report has had. */
  questStart?: number[];
  /** For plan 'types': target power ratios (party / quest). */
  ratio?: number[];
}

/** The player quality closest to the reference gear at a level. */
export function referenceQuality(level: number): string {
  const m = referenceGearMultiplier(level);
  return Object.values(QUALITIES).filter((q) => !q.enemyOnly)
    .reduce((a, b) => (Math.abs(Math.log(b.baseMultiplier / m)) < Math.abs(Math.log(a.baseMultiplier / m)) ? b : a)).id;
}

const fighters = (party: PartySpec) => (party.quality === 'expected' ? referenceParty(party.level, party.size ?? referenceSize(party.level)) : partyFighters(buildParty(party)));

/** How many of `type` give `party` the power ratio `ratio` (whole enemies, 1 to the encounter cap). */
export function countFor(party: PartySpec, type: string, ratio: number): number {
  const p = fighters(party);
  let best = 1;
  for (let n = 1; n <= ENCOUNTER.maxEnemies; n++) if (powerRatio(p, questFighters({ mix: { [type]: n } })) >= ratio) best = n;
  return best;
}

/** The power ratio at which the game's curve (strength.winCurve) gives a level's typical score. */
function targetRatio(level: number): number {
  const p = typicalScore(level);
  const { a, b } = GUILD.strength.winCurve;
  return Math.exp((Math.log(p / (1 - p)) - a) / b);
}

const label = (mix: Record<string, number>) => Object.entries(mix).map(([t, n]) => `${t}x${n}`).join('+');
const expected = (level: number, a: JobArgs): PartySpec => ({ level, talent: 'profile', quality: 'expected', size: a.size?.[0] ?? referenceSize(level), ...(a.builds?.length ? { builds: a.builds } : {}) });

/**
 * Each enemy type alone against the reference builds at its duel level with the reference gear, in groups sized for
 * each target power ratio (by default around the level's typical score: x0.8, 1 and 1.25).
 */
function typeCells(a: JobArgs): Cell[] {
  const out: Cell[] = [];
  for (const type of a.foes?.length ? a.foes : Object.keys(ENEMIES)) {
    const level = Math.max(1, Math.round(duelLevel([enemyFighter(type)])));
    const party = expected(level, a);
    const want = targetRatio(level);
    const seen = new Set<number>();
    for (const ratio of a.ratio?.length ? a.ratio : [0.8, 1, 1.25].map((m) => Math.round(want * m * 1000) / 1000)) {
      const n = countFor(party, type, ratio);
      if (seen.has(n)) continue;
      seen.add(n);
      out.push({ id: `${type} L${level} r${ratio} x${n}`, party, quest: { mix: { [type]: n } } });
    }
  }
  return out;
}

const list = <T>(v: T[] | undefined, d: T[]): T[] => (v && v.length ? v : d);

/**
 * Real board quests: each rank gets `count[0]` (default 12) quests from makeQuest, fought by the expected party at
 * the quest's typical level (`levelOffset` moves it).
 */
function boardCells(a: JobArgs): Cell[] {
  const out: Cell[] = [];
  const per = a.count?.[0] ?? 12;
  for (const rank of RANKS) {
    for (let i = 0; i < per; i++) {
      const q = makeQuest(rank, 1, makeRng(1000 + i * 17 + RANKS.indexOf(rank)), false, 'subjugation');
      for (const off of list(a.levelOffset, [0])) {
        const level = Math.max(1, q.stage + off);
        out.push({ id: `${rank} ${q.group} ${label(q.mix)} St${q.stage} L${level}`, party: expected(level, a), quest: { mix: q.mix } });
      }
    }
  }
  return out;
}

/**
 * The campaign check: for each `level`, the expected party against `count[0]` (default 12) Subjugations posted for
 * its adventurer rank (makeQuest).
 */
function rankCells(a: JobArgs): Cell[] {
  const out: Cell[] = [];
  const per = a.count?.[0] ?? 12;
  for (const level of list(a.level, [1, 3, 5, 8, 10, 13, 15, 18, 20])) {
    const rank = adventurerRank(level);
    for (let i = 0; i < per; i++) {
      const q = makeQuest(rank, 1, makeRng(2000 + i * 13 + level), false, 'subjugation');
      out.push({ id: `L${level} ${rank} ${q.group} ${label(q.mix)} St${q.stage}`, party: expected(level, a), quest: { mix: q.mix } });
    }
  }
  return out;
}

/**
 * Quests at given `skulls`, `count[0]` (default 12) of each from pickEncounter, against the party of `level` /
 * `size` / `random` (random recruits) or the expected party.
 */
function skullCells(a: JobArgs): Cell[] {
  const out: Cell[] = [];
  const per = a.count?.[0] ?? 12;
  for (const skulls of list(a.skulls, [0.5]))
    for (const level of list(a.level, [1]))
      for (const random of a.random?.length ? a.random : [undefined])
        for (let i = 0; i < per; i++) {
          const q = pickEncounter(skulls, [0, 99], 'subjugation', makeRng(3000 + i * 17));
          const party: PartySpec = { level, talent: 'profile', quality: random !== undefined ? 'crude' : 'expected', size: a.size?.[0] ?? referenceSize(level), ...(random !== undefined ? { random } : {}) };
          out.push({ id: `${skulls} skulls L${level} ${random !== undefined ? `rand${random}` : 'ref'} ${q.group} ${label(q.mix)}`, party, quest: { mix: q.mix } });
        }
  return out;
}

/**
 * The score curve check: for each `level`, the expected party against `count[0]` (default 12) quests within a
 * quarter skull of the level's typical skulls, as a player would pick quests that suit the party. Each is of a type
 * the board posts at the level's rank, as often as it does, and fought as that type (`qtype[0]`: all as this one).
 */
function levelCells(a: JobArgs): Cell[] {
  const out: Cell[] = [];
  const per = a.count?.[0] ?? 12;
  for (const level of list(a.level, [1, 3, 5, 8, 10, 13, 15, 18, 20])) {
    const s = skullsAtLevel(level);
    const from = a.questStart?.[0] ?? 0;
    for (let i = from; i < from + per; i++) {
      const rng = makeRng(5000 + i * 19 + level);
      const type = (a.qtype?.[0] as QuestType | undefined) ?? rollQuestType(adventurerRank(level), rng);
      const q = pickEncounter(Math.max(0.5, s - 0.25 + rng() * 0.5), [0, 99], type, rng);
      out.push({ id: `L${level} ${type} ${q.group} ${label(q.mix)} #${i}`, party: expected(level, a), quest: { mix: q.mix, type, place: q.place } });
    }
  }
  return out;
}

/**
 * Quest types: for each `level`, `count[0]` (default 10) Subjugations posted for its adventurer rank, each fought as
 * every quest type (`foes` narrows the types; 'plain': edge to edge, untyped), with the type's share of the group
 * (fieldedMix). The same base quests and seeds for every type, so the types compare like for like.
 */
function questTypeCells(a: JobArgs): Cell[] {
  const out: Cell[] = [];
  const per = a.count?.[0] ?? 10;
  const types = (a.foes?.length ? a.foes : QUEST_TYPES) as QuestType[];
  for (const level of list(a.level, [2, 5, 8, 11, 14, 17, 20])) {
    const rank = adventurerRank(level);
    for (let i = 0; i < per; i++) {
      const q = makeQuest(rank, 1, makeRng(7000 + i * 31 + level), false, 'subjugation');
      const party = expected(level, a);
      for (const type of types) {
        if ((type as string) === 'plain') out.push({ id: `L${level} ${rank} q${i} plain ${label(q.mix)}`, party, quest: { mix: q.mix } });
        else {
          const mix = fieldedMix(q.mix, type);
          out.push({ id: `L${level} ${rank} q${i} ${type} ${label(mix)}`, party, quest: { mix, type, place: q.place } });
        }
      }
    }
  }
  return out;
}

/** The quest sites a group is found at, the likeliest first: battles against it are fought in their landscapes. */
const placesOf = (gid: string) => Object.entries(LOCATION_GROUPS).filter(([, w]) => w[gid]).sort(([, a], [, b]) => b[gid] - a[gid]).map(([id]) => id);

/**
 * Every group that can be posted at the same skulls, side by side: `skulls[i]` against the expected party of
 * `level[i]` (the lists are zipped). Each group fields its mix nearest the skulls. `foes` narrows the groups;
 * `qtype[0]` fights them as that quest type (default: plain edge-to-edge battles).
 */
function foeSkullCells(a: JobArgs): Cell[] {
  const out: Cell[] = [];
  const levels = list(a.level, [6]);
  list(a.skulls, [3]).forEach((sk, i) => {
    const level = levels[Math.min(i, levels.length - 1)];
    const qtype = a.qtype?.[0] as QuestType | undefined;
    for (const gid of Object.keys(ENEMY_GROUPS)) {
      if (!Object.values(LOCATION_GROUPS).some((w) => w[gid])) continue;
      if (a.foes?.length && !a.foes.includes(gid)) continue;
      let best: Record<string, number> | null = null;
      let gap = Infinity;
      for (const counts of groupMixes(gid)) {
        const mix = qtype ? fieldedMix(mixOf(gid, counts), qtype) : mixOf(gid, counts);
        const d = Math.abs(questSkulls({ mix, type: qtype }) - sk);
        if (d < gap) { gap = d; best = mix; }
      }
      if (best && gap <= 0.25) out.push({ id: `${sk}sk L${level} ${gid} ${label(best)}`, party: expected(level, a), quest: { mix: best, ...(qtype ? { type: qtype, place: placesOf(gid)[0] } : {}) } });
    }
  });
  return out;
}

/**
 * Every group that can be posted (`foes` narrows them), each in up to `count[0]` (default 3) of its mixes, spread from
 * the weakest to the strongest that is a typical quest for a level from 1 to 25, against the expected party of that
 * level, moved by each `levelOffset` (default 0). `qtype[0]` fights them as that quest type (default: plain
 * edge-to-edge battles). Posted quests rarely bring the rare groups; this gives each the same share of the battles.
 */
function groupCells(a: JobArgs): Cell[] {
  const out: Cell[] = [];
  const per = a.count?.[0] ?? 3;
  const type = a.qtype?.[0] as QuestType | undefined;
  for (const gid of Object.keys(ENEMY_GROUPS)) {
    if (!Object.values(LOCATION_GROUPS).some((w) => w[gid]) || (a.foes?.length && !a.foes.includes(gid))) continue;
    const places = placesOf(gid);
    const quests = groupMixes(gid).map((counts, i) => ({ mix: mixOf(gid, counts), ...(type ? { type, place: places[i % places.length] } : {}) }))
      .map((quest) => ({ quest, level: questLevel(quest) })).sort((x, y) => x.level - y.level);
    const fits = quests.filter((q) => q.level >= 1 && q.level <= 25);
    const from = fits.length ? fits : [quests[quests[0].level > 25 ? 0 : quests.length - 1]];
    const picks = new Set(Array.from({ length: per }, (_, i) => Math.round((per > 1 ? i / (per - 1) : 0.5) * (from.length - 1))));
    for (const { quest, level } of [...picks].map((i) => from[i])) {
      const levels = new Set(list(a.levelOffset, [0]).map((off) => Math.max(1, Math.min(25, Math.round(level) + off))));
      for (const L of levels) out.push({ id: `${gid} ${label(quest.mix)}${type ? ` ${type}` : ''} L${L}`, party: expected(L, a), quest });
    }
  }
  return out;
}

export function cells(a: JobArgs): Cell[] {
  if (a.plan === 'groups') return groupCells(a);
  if (a.plan === 'foeskulls') return foeSkullCells(a);
  if (a.plan === 'questtypes') return questTypeCells(a);
  if (a.plan === 'types') return typeCells(a);
  if (a.plan === 'levels') return levelCells(a);
  if (a.plan === 'ranks') return rankCells(a);
  if (a.plan === 'skulls') return skullCells(a);
  if (a.plan === 'board') return boardCells(a);
  const out: Cell[] = [];
  const builds = a.builds?.length ? a.builds : undefined;
  const foes = list(a.foes, ['bandit']);
  for (const level of list(a.level, [5]))
    for (const talent of list(a.talent, ['profile']))
      for (const quality of list(a.quality, ['crude']))
        for (const size of a.size?.length ? a.size : [referenceSize(level)])
          for (const random of a.random?.length ? a.random : [undefined])
            for (const count of list(a.count, [4])) {
              const party: PartySpec = { level, talent: talent as PartySpec['talent'], quality, size, ...(builds ? { builds } : {}), ...(random !== undefined ? { random } : {}) };
              const quest: QuestSpec = { mix: Object.fromEntries(foes.map((t) => [t, count])) };
              out.push({ id: `L${level} ${random !== undefined ? `rand${random}` : talent} ${quality} x${size} | ${label(quest.mix)}`, party, quest });
            }
  return out;
}

export const seedOf = (i: number) => i * 1000003 + 7;
