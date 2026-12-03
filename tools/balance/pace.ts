// Which quest a party takes, for the pacing probes (campaign.sim.ts, xprenown.sim.ts): not a random one of its rank,
// but the one that suits its level: of a handful on the board, the one whose skulls are nearest the typical quest of
// its level (a level-1 party takes the easiest D quests, a level-5 one the hardest).
import { GUILD } from '../../src/data/guild';
import type { Quest, Rank } from '../../src/data/types';
import { dangerRating, makeQuest } from '../../src/game/board';
import type { Rng } from '../../src/game/character';

/**
 * The typical quest's skulls at a party level: the skull scale's own anchors (skulls.sim.ts: about 0.7 at level 1,
 * 2.5 at 5, 5 at 10, 7.5 at 15, 10 at 20, 11.6 at 25), straight between them.
 */
const TYPICAL: [number, number][] = [[1, 0.7], [5, 2.5], [10, 5], [15, 7.5], [20, 10], [25, 11.6]];
export function typicalSkulls(level: number): number {
  const t = TYPICAL;
  if (level <= t[0][0]) return t[0][1];
  for (let i = 1; i < t.length; i++) if (level <= t[i][0]) return t[i - 1][1] + ((t[i][1] - t[i - 1][1]) * (level - t[i - 1][0])) / (t[i][0] - t[i - 1][0]);
  return t[t.length - 1][1];
}

/** How many quests of its rank the party chooses from (about what the board shows at a rank). */
export const CHOICES = 6;

/** Of `list`, the one whose skulls (skullsOf) are nearest the typical quest of `level`. */
export function nearestForLevel<T>(list: T[], level: number, skullsOf: (q: T) => number): T {
  const want = typicalSkulls(level);
  return list.reduce((a, b) => (Math.abs(skullsOf(b) - want) < Math.abs(skullsOf(a) - want) ? b : a));
}

/** The quest a party of `level` takes at `rank`: the best fit of CHOICES posted ones (a promotion quest as posted). */
export function pickQuest(rank: Rank, level: number, day: number, rng: Rng, promotion = false): Quest {
  if (promotion) return makeQuest(rank, day, rng, true);
  const list = Array.from({ length: CHOICES }, () => makeQuest(rank, day, rng));
  return nearestForLevel(list, level, (q) => dangerRating(q));
}

/** The rank's skull range, for reports. */
export const rankSkulls = (rank: Rank) => GUILD.quests[rank].skulls;
