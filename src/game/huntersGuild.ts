// The Hunter's Guild's special quests (Bounty Hunts and Treasure Hunts): never posted on the Adventurer Guild's board,
// offered to the party for renown, and they earn none (guild.json huntersGuild). Pure logic (no Phaser).
import { GUILD } from '../data/guild';
import { RANKS, SPECIAL_QUEST_TYPES, type GameState, type Quest, type QuestType, type Rank } from '../data/types';
import { makeQuest } from './board';
import type { Rng } from './character';

/** The Hunter's Guild's offers to the party. */
export const specialOffers = (state: GameState): Quest[] => state.specialQuests ?? [];

/**
 * Renown it costs to claim a special quest: huntersGuild.claimRenownShare of its renown (what a board quest like it
 * would earn), rounded up (at least 1).
 */
export const claimCost = (q: Pick<Quest, 'renown'>) => Math.max(1, Math.ceil(q.renown * GUILD.huntersGuild.claimRenownShare - 1e-9));

/** A special quest type by the Hunter's Guild's weights. */
function rollSpecialType(rng: Rng): QuestType {
  const w = GUILD.huntersGuild.weights;
  const total = SPECIAL_QUEST_TYPES.reduce((s, t) => s + w[t], 0);
  let x = rng() * total;
  for (const t of SPECIAL_QUEST_TYPES) {
    x -= w[t];
    if (x < 0) return t;
  }
  return SPECIAL_QUEST_TYPES[0];
}

/**
 * A new special quest at `rank`: a Bounty Hunt or Treasure Hunt, on offer for `stays` days (huntersGuild.staysDays
 * by default).
 */
export function makeSpecialQuest(rank: Rank, day: number, rng: Rng, type: QuestType = rollSpecialType(rng), stays = GUILD.huntersGuild.staysDays): Quest {
  return { ...makeQuest(rank, day, rng, false, type), expires: day + stays };
}

/** A new campaign's offers: huntersGuild.startOffers of them, leaving on different days (the last after staysDays). */
export function startingOffers(rank: Rank, day: number, rng: Rng): Quest[] {
  const H = GUILD.huntersGuild;
  return Array.from({ length: H.startOffers }, (_, i) =>
    makeSpecialQuest(rank, day, rng, undefined, Math.max(1, Math.round((H.staysDays * (i + 1)) / H.startOffers))));
}

/**
 * The Hunter's Guild's day (as a new day begins): offers past their last day go, and every huntersGuild.newEveryDays
 * days a new one at the party's rank joins them while there are fewer than huntersGuild.offers.
 */
export function huntersGuildDay(state: GameState, rng: Rng): void {
  const H = GUILD.huntersGuild;
  state.specialQuests = specialOffers(state).filter((q) => q.expires >= state.day);
  if (state.day % H.newEveryDays !== 0 || state.specialQuests.length >= H.offers) return;
  state.specialQuests.push(makeSpecialQuest(state.rank, state.day, rng));
}

/** Why the party can't claim this special quest now (null if it can). */
export function claimBlock(state: GameState, id: string): string | null {
  const q = specialOffers(state).find((x) => x.id === id);
  if (!q) return "The Hunter's Guild no longer offers that quest.";
  if (state.quest) return 'You already have a quest. Finish it first.';
  if (RANKS.indexOf(q.rank) < RANKS.indexOf(state.rank)) return `Your party must be ${q.rank} rank or higher for this quest.`;
  const cost = claimCost(q);
  if (state.renown < cost) return `Not enough renown (${cost} needed, you have ${Math.floor(state.renown)}).`;
  return null;
}

/** Claim a special quest: pay its renown; it becomes the party's accepted quest. Returns an error or null. */
export function claimSpecialQuest(state: GameState, id: string): string | null {
  const err = claimBlock(state, id);
  if (err) return err;
  const q = specialOffers(state).find((x) => x.id === id)!;
  const cost = claimCost(q);
  state.renown -= cost;
  state.specialQuests = specialOffers(state).filter((x) => x !== q);
  state.quest = q;
  state.log.push({ day: state.day, text: `The Hunter's Guild gave you "${q.title}" for ${cost} renown.` });
  state.log = state.log.slice(-60);
  return null;
}
