// The Adventurer Guild of Arch City: rival parties, the leaderboard and ranks, and the
// day-by-day simulation of the other adventurers. Pure logic (no Phaser).
import { GUILD } from '../data/guild';
import { RANKS, type AdventurerRank, type FreeAdventurer, type GameState, type GuildState, type Quest, type QuestType, type Rank, type RivalMember, type RivalParty } from '../data/types';
import { postQuests, questDifficulty, questRenown, questReward, usualQuest } from './board';
import { partyFighters, powerRatio, questFighters, winChance } from './power';
import { backInHall, hallOf, isSlave, slaveContract, slavePrice, slaveRelationship } from './contracts';
import { MAX_PARTY_SIZE } from '../data/content';

export { questDifficulty };
import { newId, type Rng } from './character';
import { autoSpendPoints, randInt, randomAdventurer, randomPartyName, rollGreed, shuffle } from './people';
import { breakUp, endow, extrasDrawn, fitToQuest, leaderOf, mourn, rivalDay, rivalHiring, rivalLineup, rivalOf, rollToll, seatLeader, shareReward, takeToll } from './rivals';
import { hallDay, startingWealth } from './wealth';

const SIM = GUILD.simulation;
export const PLAYER_ID = 'player';

// ---- ranks -----------------------------------------------------------------------------------------

/** Renown a party needs to hold `rank` (D: none). */
export const rankThreshold = (rank: Rank): number => (rank === 'D' ? 0 : GUILD.ranks.renown[rank]);

/** The rank above (null for S). */
export const nextRank = (rank: Rank): Rank | null => (rank === 'S' ? null : RANKS[RANKS.indexOf(rank) - 1]);

/** The rank below (null for D). */
export const lowerRank = (rank: Rank): Rank | null => (rank === 'D' ? null : RANKS[RANKS.indexOf(rank) + 1]);

/** An adventurer's own rank from their level: D 1-5, C 6-10, B 11-15, A 16-20, S 21+ (adventurerRanks in guild.json). */
export function adventurerRank(level: number): AdventurerRank {
  const r = GUILD.adventurerRanks;
  return level >= r.S ? 'S' : level >= r.A ? 'A' : level >= r.B ? 'B' : level >= r.C ? 'C' : 'D';
}

/** Can a party with this renown take its next rank's promotion quest? Never past ranks.highestPromotion. */
export const promotionReady = (rank: Rank, renown: number) => {
  const up = nextRank(rank);
  return !!up && RANKS.indexOf(up) >= RANKS.indexOf(GUILD.ranks.highestPromotion) && renown >= rankThreshold(up);
};

/**
 * Demotion clock: a party below its rank's renown for `ranks.demotionDays` days in a row drops a rank.
 * Returns the new rank (or the same one) and the updated start of the stretch below (0 = not below).
 */
export function demotionCheck(rank: Rank, renown: number, belowSince: number, day: number): { rank: Rank; belowSince: number } {
  if (renown >= rankThreshold(rank)) return { rank, belowSince: 0 };
  const since = belowSince || day;
  if (day - since < GUILD.ranks.demotionDays) return { rank, belowSince: since };
  const down = lowerRank(rank) ?? rank;
  return { rank: down, belowSince: renown >= rankThreshold(down) ? 0 : day };
}

/** How many of `n` parties start at each rank (partyRankWeights: S 1, A 5, B 20, C 60, D 40 out of 126 by default; always at least one A). */
export function rankCounts(n: number): Record<Rank, number> {
  const w = GUILD.partyRankWeights;
  const total = RANKS.reduce((t, r) => t + w[r], 0);
  const s = { S: w.S / total, A: w.A / total, B: w.B / total, D: w.D / total };
  const S = Math.min(n, Math.round(n * s.S));
  const A = n > S ? Math.max(1, Math.min(n - S, Math.round(n * s.A))) : 0;
  const B = Math.min(n - S - A, Math.round(n * s.B));
  const D = Math.min(n - S - A - B, Math.round(n * s.D));
  return { S, A, B, C: n - S - A - B - D, D };
}

export interface BoardEntry {
  id: string;
  name: string;
  renown: number;
  rank: Rank;
  members: number;
  avgLevel: number;
  wins: number;
  losses: number;
  last: string;
  isPlayer: boolean;
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/** All parties (the player's included), by rank, then renown. */
export function leaderboard(state: GameState): BoardEntry[] {
  const fighters = state.party;
  const entries: BoardEntry[] = [
    ...state.guild.rivals.map((p) => ({
      id: p.id, name: p.name, renown: p.renown, rank: p.rank, members: p.members.length, avgLevel: avg(p.members.map((m) => m.character.level)),
      wins: p.wins, losses: p.losses, last: p.last, isPlayer: false,
    })),
    {
      id: PLAYER_ID, name: state.partyName, renown: state.renown, rank: state.rank, members: fighters.length, avgLevel: avg(fighters.map((c) => c.level)),
      wins: state.progress.victories, losses: state.progress.defeats, last: '', isPlayer: true,
    },
  ];
  // Ties go to the player's rivals (the guild trusts a known name), then by name for stability.
  return entries.sort((a, b) => RANKS.indexOf(a.rank) - RANKS.indexOf(b.rank) || b.renown - a.renown
    || Number(a.isPlayer) - Number(b.isPlayer) || a.name.localeCompare(b.name));
}

/** The day's demotion check for every party. Returns the player's rank change and news about rivals. */
export function updateRanks(state: GameState): { player?: { from: Rank; to: Rank }; news: string[] } {
  const news: string[] = [];
  let player: { from: Rank; to: Rank } | undefined;
  const me = demotionCheck(state.rank, state.renown, state.belowRankSince, state.day);
  if (me.rank !== state.rank) player = { from: state.rank, to: me.rank };
  state.rank = me.rank;
  state.belowRankSince = me.belowSince;
  for (const p of state.guild.rivals) {
    const r = demotionCheck(p.rank, p.renown, p.belowSince ?? 0, state.day);
    if (r.rank !== p.rank && (p.rank === 'S' || p.rank === 'A' || p.rank === 'B')) news.push(`${p.name} dropped to ${r.rank} rank.`);
    p.rank = r.rank;
    p.belowSince = r.belowSince;
  }
  return { player, news };
}

/** Typical member level of a party at each rank when the world is made (adventurers of about that rank). */
const LEVELS_BY_RANK: Record<Rank, [number, number]> = { S: [21, 24], A: [16, 19], B: [11, 14], C: [6, 9], D: [1, 4] };
/** Starting renown of a rival at `rank`: above its own threshold, short of the next one (S: up to 40% past its threshold). */
function startingRenown(rank: Rank): [number, number] {
  const lo = rankThreshold(rank);
  const up = nextRank(rank);
  return [Math.round(lo * 1.05), Math.round(up ? rankThreshold(up) * 0.9 : lo * 1.4)];
}

/** A new rival party member: a full adventurer of a level, with their starting wealth and a personality. */
function rivalMember(level: number, rng: Rng, avoid: Set<string>): RivalMember {
  const character = { ...randomAdventurer(level, rng, { avoidNames: avoid }), wealth: startingWealth(level, rng) };
  avoid.add(character.name);
  return { character, greed: rollGreed(rng) };
}

/**
 * A new party's size at `rank`: most have 4-5 members, and most (simulation.fullPartyShare) at least as many as a
 * party of their rank is expected to have (simulation.rankPartySize).
 */
function partySizeRoll(rng: Rng, rank: Rank): number {
  const [lo, hi] = SIM.partySize;
  const n = Math.max(lo, Math.min(hi, Math.round((lo + hi) / 2 + (rng() + rng() - 1) * (hi - lo) / 2)));
  return rng() < SIM.fullPartyShare ? Math.max(n, SIM.rankPartySize[rank]) : n;
}

/** Make a rival member a slave of their party: no money of their own, and as obedient as their relationship makes them. */
function enslave(m: RivalMember): void {
  delete m.character.wealth;
  const obedience = slaveRelationship({}, m.greed);
  m.character.contract = slaveContract('market', Math.round(slavePrice(m.character, obedience)), obedience, m.greed);
}

function freeAdventurer(level: number, rng: Rng, avoid?: Set<string>): FreeAdventurer {
  return {
    character: { ...randomAdventurer(level, rng, { avoidNames: avoid }), wealth: startingWealth(level, rng) },
    greed: rollGreed(rng),
    patience: GUILD.contract.patience,
    refusedUntil: 0,
  };
}

/**
 * Level of a newcomer to the guild. A share (simulation.freshRecruitShare) are fresh recruits (levels 1-3); the rest
 * are adventurers from elsewhere at a level drawn from the parties' starting rank spread (partyRankWeights), tilted a
 * little more toward the higher ranks each year (simulation.arrivalGrowthPerYear: each rank above D counts that much
 * more per year), so the guild keeps its shape, or slowly grows stronger, without high-ranked parties appearing
 * from nowhere: newcomers join parties near their level, or form new D-rank ones.
 */
export function newcomerLevel(rng: Rng, day = 1): number {
  if (rng() < SIM.freshRecruitShare) return randInt(1, 3, rng);
  const w = GUILD.partyRankWeights;
  const years = Math.max(0, day) / 365;
  const ranks = [...RANKS].reverse(); // D first
  const weights = ranks.map((r, i) => w[r] * (1 + SIM.arrivalGrowthPerYear * years) ** i);
  const total = weights.reduce((a, b) => a + b, 0);
  let x = rng() * total;
  const rank = ranks.find((_, i) => (x -= weights[i]) < 0) ?? 'D';
  const [lo, hi] = LEVELS_BY_RANK[rank];
  return randInt(lo, hi, rng);
}

/**
 * Debug: replace everyone in the guild hall with a new crowd, as many as a new game starts with (fresh recruits
 * and a few veterans), named apart from the rival parties and the player's party.
 */
export function refreshHall(state: GameState, rng: Rng): void {
  const avoid = new Set<string>([...state.guild.rivals.flatMap((p) => p.members.map((m) => m.character.name)), ...state.party.map((c) => c.name)]);
  state.guild.pool = Array.from({ length: SIM.poolTarget }, () => {
    const a = freeAdventurer(rng() < 0.85 ? randInt(1, 3, rng) : randInt(4, 10, rng), rng, avoid);
    avoid.add(a.character.name);
    return a;
  });
}

/** A fresh guild: rival parties spread over the ranks (the player fills a D slot), and free adventurers. */
export function createGuild(rng: Rng, day = 1): GuildState {
  const n = SIM.targetParties;
  const counts = rankCounts(n + 1);
  counts.D -= 1; // the player's party starts at the bottom
  const names = new Set<string>();
  const people = new Set<string>();
  const rivals: RivalParty[] = [];
  for (const rank of RANKS) {
    for (let k = 0; k < counts[rank]; k++) {
      const name = randomPartyName(rng, names);
      names.add(name);
      const [lo, hi] = LEVELS_BY_RANK[rank];
      const [r0, r1] = startingRenown(rank);
      const renown = randInt(r0, r1, rng);
      // A full lineup may already have members past it, as many as its renown draws.
      const base = rng() < SIM.fullPartyShare ? MAX_PARTY_SIZE : partySizeRoll(rng, rank);
      const size = base + (base >= MAX_PARTY_SIZE ? randInt(0, extrasDrawn(renown), rng) : 0);
      const p: RivalParty = {
        id: newId('p'), name, rank, renown,
        members: Array.from({ length: size }, () => rivalMember(randInt(lo, hi, rng), rng, people)),
        founded: day - randInt(30, 400, rng), wins: randInt(3, 30, rng), losses: randInt(0, 8, rng), lastDay: 0, last: '',
      };
      endow(p, rng);
      // In a party that keeps slaves, up to half its members are.
      if (p.slavers) for (let i = 1; i < p.members.length; i += 2) if (rng() < 0.7) enslave(p.members[i]);
      seatLeader(p);
      rivals.push(p);
    }
  }
  // The hall starts with fresh recruits and a few veterans (a new player's first hires).
  const pool = Array.from({ length: SIM.poolTarget }, () => freeAdventurer(rng() < 0.85 ? randInt(1, 3, rng) : randInt(4, 10, rng), rng, people));
  return { rivals, pool, board: [], news: [] };
}

export function adventurerCount(state: GameState): number {
  return state.guild.rivals.reduce((s, p) => s + p.members.length, 0) + state.guild.pool.length
    + state.party.length;
}

/** How much less likely an adventurer of this level is to die on a quest than a fresh recruit (1 at level 1). */
export function deathFactor(level: number): number {
  return Math.max(SIM.minDeathFactor, SIM.deathLevelFalloff ** (Math.max(1, level) - 1));
}

/** A rival party as the strength model sees it: the members it would send, as they are (level, talents, skills, gear, condition; src/game/power.ts). */
export const rivalFighters = (p: RivalParty) => partyFighters(rivalLineup(p).map((m) => m.character));

/** A rival party's chance to complete a quest: the AI win curve (strength.winCurve) on its power ratio against it. */
export function rivalQuestChance(p: RivalParty, q: Pick<Quest, 'mix'> & { type?: QuestType }, fighters = rivalFighters(p)): number {
  if (!p.members.length) return 0;
  return Math.max(SIM.minSuccess, Math.min(SIM.maxSuccess, winChance(powerRatio(fighters, questFighters(q)))));
}

/** A rival party's chance to complete a usual quest of a rank. */
export const rivalSuccessChance = (p: RivalParty, rank: Rank) => rivalQuestChance(p, usualQuest(rank));

/**
 * The board quest a rival party takes: at its rank or below (never promotion quests), at least a 55% chance,
 * and the best expected value: chance x (gold + renown) minus what a failure costs. Null if nothing suits it.
 */
export function rivalPickQuest(p: RivalParty, board: Quest[]): Quest | null {
  const own = RANKS.indexOf(p.rank);
  let best: Quest | null = null;
  let bestScore = 0;
  const fighters = rivalFighters(p);
  for (const q of board) {
    if (q.promotion || RANKS.indexOf(q.rank) < own) continue;
    const chance = rivalQuestChance(p, q, fighters);
    if (chance < 0.55) continue;
    const prize = q.reward + q.renown * 5;
    const score = chance * prize - (1 - chance) * prize;
    if (score > bestScore) {
      bestScore = score;
      best = q;
    }
  }
  return best;
}

/** Expected adventurers lost today across all parties (used to pace new arrivals). */
export function expectedDailyLosses(state: GameState): number {
  let e = 0;
  for (const p of state.guild.rivals) {
    const size = Math.min(MAX_PARTY_SIZE, p.members.length);
    const rank = p.rank;
    const ps = rivalSuccessChance(p, rank);
    const k = deathFactor(avg(p.members.map((m) => m.character.level)));
    const wipe = SIM.wipeChanceOnFailure * k;
    const fail = (1 - ps) * (wipe * size + (1 - wipe) * SIM.lossChanceOnFailure * k * size);
    e += SIM.questChancePerDay * (ps * SIM.lossChanceOnSuccess * k * size + fail) + SIM.retireChancePerDay * size;
  }
  return e;
}

function poisson(mean: number, rng: Rng): number {
  const L = Math.exp(-mean);
  let k = 0;
  let p = 1;
  do {
    k++;
    p *= rng();
  } while (p > L && k < 50);
  return k - 1;
}

const QUEST_WORDS: Record<Rank, string> = { S: 'an S-rank', A: 'an A-rank', B: 'a B-rank', C: 'a C-rank', D: 'a D-rank' };

/**
 * Renown lost: a failed quest, and each member who died on it. `failed`: true for a failure, or how far it fell short
 * (0-1, see objective.ts failShortfall): the failure's loss is scaled by it.
 */
export function renownLoss(questRenown: number, failed: boolean | number, deaths: number): number {
  const shortfall = typeof failed === 'number' ? Math.max(0, Math.min(1, failed)) : failed ? 1 : 0;
  return questRenown * (shortfall * GUILD.ranks.failedQuestRenown + deaths * GUILD.ranks.deathRenown);
}

/**
 * A rival party's quest for the day, if it finds one that suits it: its lineup goes (rivalLineup), wins or fails, and
 * comes back the worse for it (takeToll), or doesn't. Returns who went.
 */
function rivalQuest(state: GameState, p: RivalParty, rng: Rng, news: (text: string) => void): RivalMember[] {
  const g = state.guild;
  const day = state.day;
  // With enough renown, a party tries its promotion quest once it's fairly sure of it;
  // otherwise it takes the best deal it can handle from the board (or rests if there's none).
  const up = nextRank(p.rank);
  const promo = !!up && promotionReady(p.rank, p.renown) && rivalSuccessChance(p, up) >= SIM.promotionChance;
  const q = promo ? null : rivalPickQuest(p, g.board);
  if (!promo && !q) return [];
  if (q) g.board = g.board.filter((x) => x !== q);
  const rank = q ? q.rank : up!;
  const chance = q ? rivalQuestChance(p, q) : rivalSuccessChance(p, rank);
  const renown = q ? q.renown : questRenown(usualQuest(rank));
  const what = q ? `"${q.title}"` : `${QUEST_WORDS[rank]} promotion quest`;
  const went = rivalLineup(p);
  const rounds = randInt(SIM.battleRounds[0], SIM.battleRounds[1], rng);
  /** Those who died are gone and mourned; the others who went bear the battle's marks. */
  const aftermath = (lost: RivalMember[], won: boolean) => {
    p.members = p.members.filter((m) => !lost.includes(m));
    for (const m of went) if (!lost.includes(m)) takeToll(m, rollToll(chance, won, won ? 0 : 1, rounds, rng));
    mourn(p, lost.length);
  };
  const names = (ms: RivalMember[], sep = ' and ') => ms.map((m) => m.character.name).join(sep);
  p.lastDay = day;
  if (rng() < chance) {
    // How much of the quest it got done: the surer the win, the closer to all of it (a share from the chance up
    // to 1; quest types score partial completion). A promotion quest is all or nothing.
    const share = promo ? 1 : chance + (1 - chance) * rng();
    p.renown += renown * share * (0.8 + rng() * 0.4);
    shareReward(p, went, (q ? q.reward : questReward({ ...usualQuest(rank), days: 1 })) * share);
    p.wins += 1;
    p.last = `Day ${day}: completed ${what}`;
    if (promo) {
      p.rank = rank;
      p.belowSince = 0;
      p.last = `Day ${day}: promoted to ${rank} rank`;
      if (rank === 'S' || rank === 'A' || rank === 'B') news(`${p.name} passed their promotion quest and rose to ${rank} rank.`);
    }
    for (const { character: c } of went) {
      if (c.level < SIM.maxLevel && rng() < SIM.levelUpChanceOnSuccess * SIM.levelUpFalloff ** (c.level - 1)) {
        c.level += 1;
        autoSpendPoints(c, rng);
      }
    }
    const lost = went.filter((m) => rng() < SIM.lossChanceOnSuccess * deathFactor(m.character.level));
    aftermath(lost, true);
    if (lost.length) {
      p.renown = Math.max(0, p.renown - renownLoss(renown, false, lost.length));
      news(`${p.name} completed ${what}, but ${names(lost)} did not come back.`);
    }
    return went;
  }
  p.losses += 1;
  // How badly it was outmatched: 0 at an even chance, about a level's worth per 12% below it.
  const outmatched = Math.max(0, (0.5 - chance) * 8);
  if (rng() < SIM.wipeChanceOnFailure * deathFactor(avg(went.map((m) => m.character.level))) * (1 + outmatched * 0.5)) {
    news(`${p.name} were wiped out on ${what}. (${names(went, ', ')})`);
    aftermath(went, false);
    // Those who stayed at home carry on, for the renown that's left.
    p.renown = Math.max(0, p.renown - renownLoss(renown, true, went.length));
    p.last = `Day ${day}: wiped out on ${what}`;
    return went;
  }
  const lost = went.filter((m) => rng() < SIM.lossChanceOnFailure * deathFactor(m.character.level) * (1 + outmatched * 0.5));
  aftermath(lost, false);
  p.renown = Math.max(0, p.renown - renownLoss(renown, true, lost.length));
  p.last = `Day ${day}: failed ${what}`;
  news(lost.length ? `${p.name} failed ${what} and lost ${names(lost)}.` : `${p.name} failed ${what} and limped home.`);
  return went;
}

/** One day in the life of the guild's other adventurers. Adds news to the guild. */
export function simulateGuildDay(state: GameState, rng: Rng): void {
  const g = state.guild;
  const day = state.day;
  const news = (text: string) => g.news.push({ day, text });
  const people = new Set<string>([...g.rivals.flatMap((p) => p.members.map((m) => m.character.name)), ...g.pool.map((a) => a.character.name)]);
  const expected = expectedDailyLosses(state);
  // New postings go up before the parties pick their quests.
  postQuests(state, rng);

  // Parties of a 0.4 save from before rivals had gold of their own.
  for (const p of g.rivals) if (p.gold === undefined) endow(p, rng);
  // A different party gets first pick of the board each day.
  const order = [...g.rivals].map((p) => ({ p, k: rng() })).sort((a, b) => a.k - b.k).map((x) => x.p);
  for (const p of order) {
    // Retirement (not for slaves, nor the leader).
    const lead = leaderOf(p);
    p.members = p.members.filter((m) => {
      if (m === lead || isSlave(m.character) || rng() >= SIM.retireChancePerDay) return true;
      news(`${m.character.name} of ${p.name} retired from adventuring.`);
      return false;
    });
    const went = rng() < SIM.questChancePerDay && fitToQuest(p) ? rivalQuest(state, p, rng, news) : [];
    // Its leader may have fallen: another takes over, or, with nobody left who can, that's the end of it.
    if (breakUp(state, p, news)) continue;
    seatLeader(p, news);
    rivalHiring(state, p, rng, news);
    rivalDay(state, p, new Set(went.map((m) => m.character.id)), rng, news);
  }

  // Newcomers arrive at about the rate adventurers are lost, nudged toward the target headcount.
  const total = adventurerCount(state);
  const nudge = Math.max(0.1, Math.min(4, (SIM.targetAdventurers / Math.max(1, total)) ** 4));
  const arrivals = poisson(expected * nudge, rng);
  for (let i = 0; i < arrivals; i++) {
    const a = freeAdventurer(newcomerLevel(rng, day), rng, people);
    people.add(a.character.name);
    g.pool.push(a);
    if (a.character.level >= 4) news(`${a.character.name}, a level ${a.character.level} veteran, arrived in ${GUILD.city}.`);
  }

  // Crowded halls form new parties (and there are fewer parties than usual).
  const hall = hallOf(state);
  const formChance = g.rivals.length < SIM.targetParties - 1 ? 0.5
    : hall.length > SIM.poolTarget * 1.5 && g.rivals.length < SIM.targetParties + 1 ? 0.2 : 0;
  if (hall.length >= SIM.poolTarget * 0.6 + 3 && rng() < formChance) {
    const size = Math.min(partySizeRoll(rng, 'D'), hall.length - 3);
    if (size >= SIM.partySize[0]) {
      const founders = shuffle(hall, rng).slice(0, size);
      g.pool = g.pool.filter((a) => !founders.includes(a));
      const name = randomPartyName(rng, new Set(g.rivals.map((p) => p.name)));
      const p: RivalParty = {
        id: newId('p'), name, rank: 'D', renown: 0, founded: day, wins: 0, losses: 0, lastDay: 0, last: `Day ${day}: formed`,
        members: founders.map(rivalOf),
      };
      endow(p, rng);
      seatLeader(p);
      g.rivals.push(p);
      news(`A new party registered: ${name} (${founders.map((a) => a.character.name).join(', ')}).`);
    }
  }
  // An overfull hall drifts away to other cities.
  const crowd = hallOf(state);
  while (crowd.length > SIM.poolTarget * 1.5) {
    const [gone] = crowd.splice(Math.floor(rng() * crowd.length), 1);
    g.pool = g.pool.filter((a) => a !== gone);
  }

  // Out of work, the hall (and whoever is lying low) rests or does Minor Quests, and pays its own food and lodging.
  // Patience recovers overnight.
  for (const a of g.pool) {
    hallDay(a);
    backInHall(a);
    a.patience = Math.min(GUILD.contract.patience, a.patience + 1);
  }
  g.news = g.news.slice(-80);
}
