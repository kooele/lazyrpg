import { describe, expect, it } from 'vitest';
import guildJson from '../src/data/guild.json';
import { FOOD_TIERS, GUILD, LODGING_QUALITY, RINGS, foodOfQuality, foodQuality, oddJobsGold, parseGuildConfig, trainingXp } from '../src/data/guild';
import { TRAITS } from '../src/data/traits';
import type { Character, GameState, Quest } from '../src/data/types';
import { createCharacter, deriveStats, freePoints, makeRng } from '../src/game/character';
import { skillPointsForLevel } from '../src/data/content';
import { makeEnemy, makeUnit } from '../src/game/battle';
import {
  acceptQuest, tonight, leaderAwayBlock, recruitBlock, advanceDay, advanceDays, askingPrice, buyDrinks, drinkers, drinksCost, drinksSkipped, isShipmentDay, marketBuyPrice, marketDay, sellSlave, turnInPrisoner, buyResidence, buySlave, makeQuest, sellResidence, endDay, setLodging, boarders, lodgingCost, residents, canTakeQuest, dailyUpkeep, foodCost, departBlock, lineupMembers, mainCharacter, moveMember,
  newCampaign, failedQuestRelationship, lodgingPrice, memberFoodCost, questMoraleLoss, questXpPool, questXpShares, registerPrisoner, canEnslave, prisonerWanted, resolveQuest, rewardShares, toggleLineup, weeklyTaxes, setLineupSlot, benchMember, releaseContractMember, moraleDepartures, relationshipDepartures, quitRenown, renewContract, weeklyWages, forecastNight, fightObedience, worksToday, loanTerms, loanWeeksLeft, residenceSaleGold, finances,
} from '../src/game/city';
import { activityOf, canDoActivity, defaultActivity, lodgingOf, lodgingMorale, combatPenalty, expectedQuality, foodMorale, healthOf, isInjured, moraleOf, moralePenalty, obediencePenalty } from '../src/game/condition';
import { parseSave, serializeSave } from '../src/game/save';
import { attackBlock, hourOf, makeCamp, questSite, setOut, travelToward } from '../src/game/travel';
import { collectNeeded, itemsName, objectiveOf, payoutShare, resourceOf } from '../src/game/objective';
import { itemValue } from '../src/game/inventory';
import { blessingBonus, donate, heal, healBlock, healCooldown } from '../src/game/church';
import {
  memberContract, contractDemand, counterMarkup, contractExpectations, evaluateOffer, joinParty, offerValue, openingTerms, driftObedience, obedienceAfterDay, slaveRelationship, marketObedience, marketSlaveLevel, slaveContract, slavePrice, registrationFee, slaveTax, slaveValue, leaveParty, isContractMember, releaseCost, proratedWages, wagesBetween,
} from '../src/game/contracts';
import { DEMO_LEVELS, autoMultiplier, demoMix, newDemo, partyChanged, resolveDemoBattle, setDemoLevel } from '../src/game/demo';
import { ENCOUNTER, ENEMIES, ENEMY_GROUPS, LAIR_GROUPS, LOCATION_GROUPS } from '../src/data/enemies';
import { RANKS } from '../src/data/types';
import { questSkulls, skullsAtLevel } from '../src/game/power';
import { bounty } from '../src/game/loot';
import { CITY_NODE, hoursFromCity } from '../src/data/region';
import { PLACES, dangerRating, isEliteMix, pickEncounter, questReward, expectedEnemies, fairReward, payRatio, questRenown, questRewardBase, questStrength, questUnits, roundSkulls, usualQuest } from '../src/game/board';
import { adventurerCount, adventurerRank, newcomerLevel, deathFactor, leaderboard, promotionReady, questDifficulty, rivalPickQuest, rivalQuestChance, rankCounts, simulateGuildDay } from '../src/game/guild';

/** Everyone the party houses lodges at `where`, then `n` days end in the city (what stayAtInn and friends used to do). */
const nightsAt = (s: GameState, where: Parameters<typeof setLodging>[2], n: number, rng = makeRng(1)): string[] => {
  for (const c of boarders(s)) {
    const err = setLodging(s, c.id, where);
    if (err) throw new Error(err);
  }
  const out: string[] = [];
  for (let i = 0; i < n; i++) out.push(...endDay(s, rng));
  return out;
};
/** Set out on the accepted quest, travel to it (camping at dusk), fight it, and travel home. */
const goOnQuest = (s: GameState, outcome: 'victory' | 'defeat', rng = makeRng(3)): string[] => {
  const r = setOut(s);
  if (!r.ok) throw new Error(r.reason);
  const out: string[] = [];
  const go = (to: string) => {
    for (let i = 0; i < 20 && !travelToward(s, to).arrived; i++) out.push(...makeCamp(s, rng));
  };
  go(questSite(s.quest!));
  if (attackBlock(s)) out.push(...makeCamp(s, rng));
  out.push(...resolveQuest(s, outcome, rng));
  if (hourOf(s) >= 20) out.push(...makeCamp(s, rng));
  go('city');
  return out;
};
const start = (seed = 1): GameState => newCampaign(createCharacter('Main', '#3d7be0', 'sword_shield'), 'Testers', makeRng(seed));
/** Feed everyone exactly what they expect, so food doesn't move Morale (for tests about something else). */
const neutralFood = (s: GameState) => {
  for (const c of s.party) s.food[c.id] = foodOfQuality(expectedQuality(c));
};

describe('guild.json', () => {
  it('names the field when a number is wrong', () => {
    const bad = JSON.parse(JSON.stringify(guildJson));
    bad.quests.C.skulls = [6, 3];
    expect(() => parseGuildConfig(bad)).toThrow(/quests\.C\.skulls\[1\]/);
    const shares = JSON.parse(JSON.stringify(guildJson));
    shares.partyRankWeights = { S: 0, A: 0, B: 0, C: 0, D: 0 };
    expect(() => parseGuildConfig(shares)).toThrow(/partyRankWeights.*above 0/);
    const posts = JSON.parse(JSON.stringify(guildJson));
    posts.board.rankWeights = { S: 0, A: 0, B: 0, C: 0, D: 0 };
    expect(() => parseGuildConfig(posts)).toThrow(/board\.rankWeights.*above 0/);
  });
});

describe('ranks and the leaderboard', () => {
  it('splits parties by weight: S 1, A 5, B 20, C 60, D 40 out of 126 (always at least one A)', () => {
    expect(rankCounts(21)).toEqual({ S: 0, A: 1, B: 3, C: 10, D: 7 });
    expect(rankCounts(20)).toEqual({ S: 0, A: 1, B: 3, C: 10, D: 6 });
    expect(rankCounts(126)).toEqual({ S: 1, A: 5, B: 20, C: 60, D: 40 });
    expect(rankCounts(4)).toMatchObject({ A: 1 });
  });

  it('a new game: about 100 adventurers in 20 parties, and the player starts at D rank', () => {
    const s = start();
    expect(s.guild.rivals).toHaveLength(20);
    expect(adventurerCount(s)).toBeGreaterThan(85);
    expect(adventurerCount(s)).toBeLessThan(120);
    expect(s.rank).toBe('D');
    const lb = leaderboard(s);
    expect(lb.at(-1)!.isPlayer).toBe(true);
    expect(lb.filter((e) => e.rank === 'A')).toHaveLength(rankCounts(GUILD.simulation.targetParties + 1).A);
  });

  it('stays near 100 adventurers and 20 parties over two years, with wipes and newcomers', () => {
    for (const seed of [1, 2, 3]) {
      const s = start(seed);
      const rng = makeRng(seed * 31);
      const counts: number[] = [];
      const parties: number[] = [];
      for (let d = 0; d < 730; d++) {
        s.day += 1;
        simulateGuildDay(s, rng);
        counts.push(adventurerCount(s));
        parties.push(s.guild.rivals.length);
      }
      const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
      expect(mean(counts)).toBeGreaterThan(85);
      expect(mean(counts)).toBeLessThan(120);
      expect(mean(parties)).toBeGreaterThan(16);
      expect(mean(parties)).toBeLessThan(25);
      expect(s.guild.news.some((n) => /registered|joined|arrived|wiped|lost|disbanded/.test(n.text))).toBe(true);
    }
  }, 15000); // a long simulation

  it('renown unlocks a promotion quest; passing it promotes the party', () => {
    const s = start(4);
    const rng = makeRng(9);
    let promoQuests = 0;
    for (let i = 0; i < 90 && s.rank === 'D'; i++) {
      const promo = s.guild.board.find((x) => x.promotion);
      if (promo) {
        expect(promo.rank).toBe('C');
        expect(s.renown).toBeGreaterThanOrEqual(GUILD.ranks.renown.C);
        promoQuests += 1;
      }
      const q = promo ?? s.guild.board.find((x) => canTakeQuest(s, x));
      if (q) {
        expect(acceptQuest(s, q.id)).toBeNull();
        resolveQuest(s, 'victory', rng);
      }
      nightsAt(s, 'standard', 1, rng); // a slow day: rivals took every quest the party could do
    }
    expect(promoQuests).toBe(1);
    expect(s.rank).toBe('C');
    expect(s.log.some((n) => /now C rank/.test(n.text))).toBe(true);
  });

  it('S rank: no promotion to S for now (highestPromotion A), even with the renown; S quests have level 21-25 foes', () => {
    const s = start();
    s.rank = 'A';
    s.renown = GUILD.ranks.renown.S;
    advanceDay(s, makeRng(5));
    expect(GUILD.ranks.highestPromotion).toBe('A');
    expect(s.guild.board.some((q) => q.promotion)).toBe(false);
    expect(promotionReady('A', GUILD.ranks.renown.S)).toBe(false);
    expect(promotionReady('B', GUILD.ranks.renown.A)).toBe(true);
    for (let i = 0; i < 20; i++) {
      const q = makeQuest('S', 1, makeRng(i), false, 'subjugation');
      // S quests sit at the top of the scale, past ten (black skulls), within a skull of S's range when no group fits
      // (a Subjugation: other types send a smaller or bigger share of the group).
      expect(dangerRating(q)).toBeGreaterThanOrEqual(GUILD.quests.S.skulls[0] - 1);
      expect(dangerRating(q)).toBeLessThanOrEqual(GUILD.quests.S.skulls[1]);
      expect(q.foes?.length).toBeGreaterThan(0);
    }
    s.rank = 'S';
    expect(canTakeQuest(s, makeQuest('D', 1, makeRng(1)))).toBe(true);
  });

  it('renown doesn\'t fade; failing and deaths cost renown; a full week below the threshold drops a rank', () => {
    const s = start();
    s.rank = 'C';
    s.renown = 120;
    s.gold = 10000;
    nightsAt(s, 'standard', 3, makeRng(1));
    expect(s.renown).toBe(120);
    const q = s.guild.board.find((x) => canTakeQuest(s, x) && x.rank === 'C')!;
    acceptQuest(s, q.id);
    s.quest!.days = 1;
    resolveQuest(s, 'defeat', makeRng(1));
    expect(s.renown).toBe(Math.max(0, 120 - q.renown * GUILD.ranks.failedQuestRenown));
    s.renown = GUILD.ranks.renown.C - 10; // below C's threshold
    s.belowRankSince = s.day; // ...from today
    for (let i = 0; i < GUILD.ranks.demotionDays; i++) {
      expect(s.rank).toBe('C');
      nightsAt(s, 'standard', 1, makeRng(1));
    }
    expect(s.rank).toBe('D');
    // Climbing back above the line in time resets the clock.
    s.rank = 'C';
    s.belowRankSince = 0;
    nightsAt(s, 'standard', 3, makeRng(1));
    s.renown = 150;
    nightsAt(s, 'standard', GUILD.ranks.demotionDays, makeRng(1));
    expect(s.rank).toBe('C');
  });

  it('high-level adventurers die less often, so A-rank parties keep their strength', () => {
    expect(deathFactor(1)).toBe(1);
    expect(deathFactor(18)).toBeLessThan(deathFactor(8));
    expect(deathFactor(8)).toBeLessThan(deathFactor(3));
    const levels: number[] = [];
    for (const seed of [1, 2, 3]) {
      const s = start(seed);
      const rng = makeRng(seed * 31);
      for (let d = 1; d <= 730; d++) {
        s.day += 1;
        simulateGuildDay(s, rng);
        if (d % 30 === 0) for (const p of s.guild.rivals.filter((x) => x.rank === 'A')) levels.push(p.members.reduce((a, m) => a + m.character.level, 0) / p.members.length);
      }
    }
    expect(levels.length).toBeGreaterThan(0);
    expect(levels.reduce((a, b) => a + b, 0) / levels.length).toBeGreaterThanOrEqual(15);
  }, 15000); // a long simulation

  it('adventurer ranks follow level; quests and new rival parties match them', () => {
    expect([1, 5, 6, 10, 11, 15, 16, 20, 21, 30].map(adventurerRank)).toEqual(['D', 'D', 'C', 'C', 'B', 'B', 'A', 'A', 'S', 'S']);
    const s = start();
    for (const p of s.guild.rivals) {
      const avgLevel = p.members.reduce((a, m) => a + m.character.level, 0) / p.members.length;
      expect(adventurerRank(Math.round(avgLevel))).toBe(p.rank);
    }
    // Quests are posted by skulls, so their enemies' level is near the rank's, not bound to it (within a rank).
    for (const r of ['D', 'C', 'B', 'A'] as const) {
      for (let i = 0; i < 20; i++) {
        const q = makeQuest(r, 1, makeRng(i));
        expect(Math.abs(RANKS.indexOf(adventurerRank(q.stage)) - RANKS.indexOf(r))).toBeLessThanOrEqual(1);
      }
    }
  });

  it('a quest sends a group mix; its strength sets gold, renown and difficulty', () => {
    const t = GUILD.strength;
    const q = (mix: Record<string, number>) => ({ mix });
    // Strength is power: it grows with the group's size^1.75 (about 3.4x for twice the size); stronger types are stronger.
    expect(questStrength(q({ grey_wolf: 6 })) / questStrength(q({ grey_wolf: 3 }))).toBeGreaterThan(2);
    expect(questStrength(q({ grey_wolf: 6 })) / questStrength(q({ grey_wolf: 3 }))).toBeLessThan(4.5);
    expect(questStrength(q({ troll: 1 }))).toBeGreaterThan(questStrength(q({ grey_wolf: 1 })));
    // Gold and renown: enemies x (strength per enemy)^rewardExponent; renown goes the opposite way to the pay roll.
    const units = questUnits(q({ bandit: 5 }));
    expect(units).toBe(5);
    const reward = units * (questStrength(q({ bandit: 5 })) / units) ** t.rewardExponent;
    expect(fairReward(q({ bandit: 5 }))).toBeCloseTo(reward * t.goldPerReward);
    const base = reward * t.renownPerReward;
    const tr = GUILD.board.travel; // a 1-day journey gets one day's travel renown (its share and the flat renown)
    const day1 = (r: number) => Math.round(r * (1 + tr.renownShare) + tr.renown);
    expect(questRenown(q({ bandit: 5 }))).toBe(day1(base));
    expect(questRenown(q({ bandit: 5 }), 0.75)).toBe(day1(base * (1 + t.renownPayFactor * (1 - 0.75)))); // poor pay: more renown
    expect(questRenown(q({ bandit: 5 }), 1.35)).toBe(day1(base * (1 + t.renownPayFactor * (1 - 1.35)))); // generous pay: less
    // Difficulty is skulls (unrounded): more enemies or stronger ones are harder.
    expect(questDifficulty(q({ grey_wolf: 6 }))).toBeGreaterThan(questDifficulty(q({ grey_wolf: 3 })));
    expect(questDifficulty(q({ troll: 1 }))).toBeGreaterThan(questDifficulty(q({ grey_wolf: 1 })));
    // Ranks get harder in order.
    for (const [easy, hard] of [['D', 'C'], ['C', 'B'], ['B', 'A']] as const) expect(questDifficulty(usualQuest(easy))).toBeLessThan(questDifficulty(usualQuest(hard)));
    // Posted quests: a mix of a group found where they are, within its ranges (as the quest type sends it), skulls
    // within their rank's range, fair pay x luck.
    for (const r of ['D', 'C', 'B', 'A'] as const) {
      const quests = Array.from({ length: 60 }, (_, seed) => makeQuest(r, 1, makeRng(seed)));
      const tier = GUILD.quests[r];
      for (const quest of quests) {
        expect(LOCATION_GROUPS[quest.place][quest.group]).toBeGreaterThan(0);
        const g = ENEMY_GROUPS[quest.group];
        const f = GUILD.questTypes.enemyScale[quest.type];
        for (const [type, n] of Object.entries(quest.mix)) {
          const max = g.members.filter((m) => m.type === type).reduce((t2, m) => t2 + m.max, 0);
          expect(n).toBeLessThanOrEqual(Math.max(1, Math.round(max * f)));
        }
        expect(quest.foes).toEqual(Object.keys(quest.mix));
        expect(quest.count).toBe(questUnits(quest));
        // Within its rank's skulls (a little outside where no mix fits exactly).
        expect(questDifficulty(quest)).toBeGreaterThan(tier.skulls[0] - 1);
        expect(questDifficulty(quest)).toBeLessThan(tier.skulls[1] + 1);
        // Renown moves opposite to the pay roll (board.pay), between the best- and worst-paid versions of the quest.
        const [lo, hi] = GUILD.board.pay;
        expect(quest.renown).toBeGreaterThanOrEqual(questRenown(quest, hi));
        expect(quest.renown).toBeLessThanOrEqual(questRenown(quest, lo));
        // Rewards are rounded to 5 gold (at least 5), which moves a small quest's pay ratio a little.
        const slack = 2.5 / fairReward(quest) + 0.01;
        if (quest.reward > 5) expect(payRatio(quest)).toBeGreaterThan(GUILD.board.pay[0] - slack);
        expect(payRatio(quest)).toBeLessThan(Math.max(GUILD.board.pay[1] + slack, 5 / fairReward(quest) + 0.01));
      }
      expect(new Set(quests.map((x) => x.count)).size).toBeGreaterThan(1);
      expect(new Set(quests.map((x) => x.group)).size).toBeGreaterThan(3);
    }
  });

  it('quest XP: a day of training each at their level, plus the pool over sqrt(party size), whatever the level gap', () => {
    const q = { mix: { bandit: 4 } };
    const pool = questXpPool(q);
    expect(questXpShares(q, [{ level: 8 }])).toEqual([Math.round(trainingXp(8) + pool)]);
    expect(questXpShares(q, [{ level: 8 }, { level: 8 }, { level: 8 }, { level: 8 }])).toEqual(Array(4).fill(Math.round(trainingXp(8) + pool / 2)));
    // No bonus or penalty for the level gap: only the training part depends on level (2 x level + 20).
    expect([1, 10, 25].map(trainingXp)).toEqual([22, 40, 70]);
    const [vet, mid, rookie] = questXpShares(q, [{ level: 20 }, { level: 8 }, { level: 1 }]);
    expect([vet, mid, rookie]).toEqual([20, 8, 1].map((l) => Math.round(trainingXp(l) + pool / Math.sqrt(3))));
    expect(questXpShares(q, [])).toEqual([]);
  });

  it('a failed quest (below half the reward): its share of the gold and XP, no renown, scaled penalties, no loot', () => {
    const s = start();
    const q = { ...makeQuest('D', s.day, makeRng(5), false, 'subjugation'), days: 1 }; // back the same day: no upkeep on the road
    s.guild.board.push(q);
    expect(acceptQuest(s, q.id)).toBeNull();
    const main = s.party[0];
    main.level = q.stage; // no level modifier
    main.xp = 0;
    const gold = s.gold;
    s.renown = 100;
    const foe = (level: number) => makeEnemy('grey_wolf', level, makeRng(level));
    // The party fell after killing 1 of 4: 25% done of the 80% that pays in full, a 31.25% share.
    const lines = resolveQuest(s, 'defeat', makeRng(1), [{ id: main.id, lowestHp: 0.5, fell: false }], [], { killed: [foe(q.stage)], total: 4 });
    const share = 0.25 / GUILD.questTypes.fullAt.subjugation;
    const shortfall = 1 - share / GUILD.questTypes.failBelow;
    expect(lines.join(' ')).toMatch(/Quest failed/);
    expect(s.gold).toBe(gold + Math.round(q.reward * share));
    expect(s.renown).toBeCloseTo(100 - q.renown * shortfall * GUILD.ranks.failedQuestRenown);
    expect(s.progress.defeats).toBe(1);
    expect(main.level * 1000 + main.xp).toBeGreaterThan(q.stage * 1000); // gained XP
    // Not driven off the field: nothing to loot, nobody captured.
    expect(s.inventory).toEqual([]);
    expect(lines.join(' ')).not.toMatch(/Trophies|Materials|Essences|Valuables|Gear:/);
    expect(s.prisoners).toHaveLength(0);
    expect(s.questReport).toMatchObject({ success: false, ending: 'defeat', completion: 0.25, gold: Math.round(q.reward * share), fullGold: q.reward });
    const xp = Math.round(trainingXp(q.stage) + questXpPool(q) * 0.75);
    expect(questXpShares(q, [{ level: q.stage }], 0.75)).toEqual([xp]);
    expect(questXpShares(q, [{ level: q.stage }], 0)).toEqual([trainingXp(q.stage)]); // nothing earned: training only
  });

  it('a Subjugation pays in full from its fullAt defeated, and partly below; a wipe is scored on what was done', () => {
    const s = start();
    const q = { ...makeQuest('D', s.day, makeRng(5), false, 'subjugation'), days: 1 };
    s.guild.board.push(q);
    acceptQuest(s, q.id);
    const gold = s.gold;
    const renown = s.renown;
    const foe = () => makeEnemy('grey_wolf', q.stage, makeRng(1));
    // The party fell, but had killed 3 of 4 (the last one counts as escaped): 75% of 80%, a pass at 94%.
    resolveQuest(s, 'defeat', makeRng(1), [], [], { killed: [foe(), foe(), foe()], total: 4 }, 0);
    const share = payoutShare('subjugation', 0.75);
    expect(s.questReport).toMatchObject({ success: true, share, gold: Math.round(q.reward * share) });
    expect(s.gold).toBe(gold + Math.round(q.reward * share));
    expect(s.renown).toBe(renown + Math.round(q.renown * share));
    expect(s.progress.victories).toBe(1);
    expect(s.inventory).toEqual([]); // a wipe brings back no loot
    // 4 of 5 killed and one escaped, the enemy driven off: paid by 80% done (in full at the usual fullAt), and every kill's loot.
    const q2 = { ...makeQuest('D', s.day, makeRng(6), false, 'subjugation'), days: 1 };
    s.guild.board.push(q2);
    s.lastQuestDay = 0;
    acceptQuest(s, q2.id);
    const g2 = s.gold;
    resolveQuest(s, 'victory', makeRng(1), [], [], { killed: [foe(), foe(), foe(), foe()], total: 5 });
    const share2 = payoutShare('subjugation', 0.8);
    expect(s.questReport).toMatchObject({ success: true, share: share2, completion: 0.8, gold: Math.round(q2.reward * share2) });
    expect(s.gold).toBe(g2 + Math.round(q2.reward * share2));
    expect(s.inventory.length).toBeGreaterThan(0);
  });

  it('quest types: posted by rank weight, Collect Resources mostly at C and D; promotions are Subjugations', () => {
    const tally = (r: 'D' | 'B') => {
      const qs = Array.from({ length: 300 }, (_, i) => makeQuest(r, 1, makeRng(i + 1)));
      return qs.filter((q) => q.type === 'collect').length / qs.length;
    };
    const w = (r: 'D' | 'B') => GUILD.questTypes.weights[r].collect / Object.values(GUILD.questTypes.weights[r]).reduce((a, b) => a + b, 0);
    expect(tally('D')).toBeCloseTo(w('D'), 1);
    expect(tally('B')).toBeCloseTo(w('B'), 1);
    expect(tally('D')).toBeGreaterThan(tally('B'));
    for (let i = 0; i < 30; i++) expect(makeQuest('C', 1, makeRng(i), true).type).toBe('subjugation');
    const c = makeQuest('D', 1, makeRng(3), false, 'collect');
    const r = resourceOf(c);
    expect(c.resource).toBe(r.id);
    expect(c.title).toMatch(new RegExp(`^Gather ${r.name} at `));
    expect(c.description).toContain(`Bring back ${collectNeeded()} ${itemsName(r, collectNeeded()).toLowerCase()} from`);
    expect(new Set(Array.from({ length: 60 }, (_, i) => makeQuest('D', 1, makeRng(i), false, 'collect').resource)).size).toBeGreaterThan(3);
    expect(makeQuest('D', 1, makeRng(3), false, 'subjugation').resource).toBeUndefined();
    expect(objectiveOf(c).name).toBe('Collect Resources');
    const e = makeQuest('D', 1, makeRng(3), false, 'explore');
    expect(e.title).toMatch(/^Survey /);
    expect(e.description).toContain('see 80% of the area');
    expect(objectiveOf(e).mapSize).toBe(GUILD.questTypes.explore.mapSize);
  });

  it('a Collect Resources quest pays by items brought back (8 of 10 in full); kills add nothing, but a won battle brings their loot', () => {
    const s = start();
    const q = { ...makeQuest('D', s.day, makeRng(5), false, 'collect'), days: 1 };
    s.guild.board.push(q);
    acceptQuest(s, q.id);
    const gold = s.gold;
    const foe = () => makeEnemy('grey_wolf', q.stage, makeRng(1));
    expect(collectNeeded()).toBe(8);
    expect(GUILD.questTypes.collect.onMap).toBe(10);
    // 5 of 10 items, and out by the edge: 5/8 of the reward, a pass. The two kills don't count, and bring no loot.
    resolveQuest(s, 'left', makeRng(1), [], [], { killed: [foe(), foe()], total: 4 }, 0, 5 / 10);
    expect(s.questReport).toMatchObject({ type: 'collect', success: true, completion: 0.5, share: 5 / 8, gold: Math.round(q.reward * 5 / 8) });
    expect(s.gold).toBe(gold + Math.round(q.reward * 5 / 8));
    expect(s.inventory).toEqual([]);
    // 3 of 8 is below half the reward: failed.
    const q2 = { ...makeQuest('D', s.day, makeRng(6), false, 'collect'), days: 1 };
    s.guild.board.push(q2);
    s.lastQuestDay = 0;
    acceptQuest(s, q2.id);
    resolveQuest(s, 'victory', makeRng(1), [], [], { killed: [foe(), foe()], total: 2 }, 0, 3 / 10);
    expect(s.questReport).toMatchObject({ success: false, completion: 0.3 });
    expect(s.inventory.length).toBeGreaterThan(0); // the enemy driven off: their loot comes home all the same
    expect(s.inventory.some((i) => i.kind === 'material' && i.name === resourceOf(q2).item)).toBe(false); // nothing extra
  });

  it('Collect Resources: items past the 8 needed come home as materials, unless the whole party falls', () => {
    const s = start();
    const run = (completion: number, outcome: 'left' | 'defeat', seed: number) => {
      const q = { ...makeQuest('D', s.day, makeRng(seed), false, 'collect'), days: 1 };
      s.guild.board.push(q);
      s.lastQuestDay = 0;
      s.inventory = [];
      acceptQuest(s, q.id);
      const lines = resolveQuest(s, outcome, makeRng(1), [], [], { killed: [], total: 3 }, 0, completion);
      return { q, lines, extras: s.inventory.filter((i) => i.kind === 'material' && i.name === resourceOf(q).item) };
    };
    const { q, lines, extras } = run(1, 'left', 7);
    expect(s.questReport).toMatchObject({ success: true, share: 1 });
    expect(extras).toHaveLength(2);
    const each = resourceOf(q).value;
    for (const i of extras) expect(itemValue(i)).toBe(each);
    expect(lines.join('\n')).toContain(`Extras kept: ${resourceOf(q).item} ×2, materials worth ${2 * each} gold`);
    expect(run(0.8, 'left', 8).extras).toHaveLength(0);
    expect(run(0.9, 'defeat', 9).extras).toHaveLength(0);
  });

  it('quest XP pool: xp.pool a x skulls^2 + b x skulls + c, from its shown skulls', () => {
    const { a, b, c } = GUILD.xp.pool;
    for (let i = 0; i < 100; i++) {
      const q = makeQuest((['D', 'C', 'B', 'A', 'S'] as const)[i % 5], 1, makeRng(i));
      const d = dangerRating(q);
      expect(questXpPool(q)).toBe(Math.round(a * d * d + b * d + c));
    }
  });

  it('quest cards: about how many foes to expect, and skulls (from 0.5, in halves) on one scale for the whole game', () => {
    // As many foes as the mix sends, at most the field's cap.
    expect(expectedEnemies({ mix: { bandit: 4 } })).toBe(4);
    expect(expectedEnemies({ mix: { goblin: 6, worg: 2 } })).toBe(8);
    expect(expectedEnemies({ mix: { giant_rat: 30 } })).toBe(ENCOUNTER.maxEnemies);
    // Skulls in half steps from 0.5, with no top (S rank goes past 10); the typical quest of a level shows its skulls.
    for (const [level, skulls] of GUILD.strength.typicalSkulls) expect(skullsAtLevel(level)).toBeCloseTo(skulls, 5);
    expect(roundSkulls(-5)).toBe(0.5);
    expect(roundSkulls(14.2)).toBe(14);
    for (const q of Array.from({ length: 200 }, (_, i) => makeQuest((['D', 'C', 'B', 'A'] as const)[i % 4], 1, makeRng(i)))) {
      expect((dangerRating(q) * 2) % 1).toBe(0); // whole or half skulls
    }
    // Harder ranks show more skulls on average; within a rank, a bigger group or higher level never shows fewer.
    const mean = (r: 'D' | 'C' | 'B' | 'A') => Array.from({ length: 100 }, (_, i) => dangerRating(makeQuest(r, 1, makeRng(i)))).reduce((a, b) => a + b, 0) / 100;
    expect(mean('D')).toBeLessThan(mean('C'));
    expect(mean('C')).toBeLessThan(mean('B'));
    expect(mean('B')).toBeLessThan(mean('A'));
    expect(dangerRating({ mix: { grey_wolf: 6 } })).toBeGreaterThanOrEqual(dangerRating({ mix: { grey_wolf: 3 } }));
  });

  it('journeys: places are fixed distances; each day of the journey pays 10 gold, 1 renown, 10% gold and renown and a day of training XP; none in the city', () => {
    const t = GUILD.board.travel;
    for (const r of ['D', 'C', 'B', 'A', 'S'] as const) {
      for (let i = 0; i < 30; i++) {
        const q = makeQuest(r, 1, makeRng(i));
        const place = PLACES.find((p) => q.description.includes(p.name))!;
        expect(q.days).toBe(place.days);
        expect(q.days).toBeGreaterThanOrEqual(GUILD.quests[r].days[0]);
        expect(q.days).toBeLessThanOrEqual(GUILD.quests[r].days[1]);
      }
    }
    const base = { mix: { bandit: 5 } };
    const gold = fairReward(base);
    expect(questReward({ ...base, days: 0 })).toBe(Math.max(5, Math.round(gold / 5) * 5));
    expect(questReward({ ...base, days: 1 })).toBe(Math.max(5, Math.round((gold * (1 + t.goldShare) + t.gold) / 5) * 5));
    expect(questReward({ ...base, days: 3 })).toBe(Math.max(5, Math.round((gold * (1 + 3 * t.goldShare) + 3 * t.gold) / 5) * 5));
    const renown = questRewardBase(base) * GUILD.strength.renownPerReward;
    expect(questRenown({ ...base, days: 0 })).toBe(Math.round(renown));
    expect(questRenown({ ...base, days: 3 })).toBe(Math.round(renown * (1 + 3 * t.renownShare) + 3 * t.renown));
    const pool = questXpPool(base);
    expect(questXpShares({ ...base, days: 3 }, [{ level: 8 }])).toEqual([Math.round(trainingXp(8) * 3 + pool)]);
    // A quest in the city still takes the day: one day's training XP.
    expect(questXpShares({ ...base, days: 0 }, [{ level: 8 }])).toEqual([Math.round(trainingXp(8) + pool)]);
  });

  it('newcomers: some fresh recruits, the rest at levels following the starting rank spread, tilting up over the years', () => {
    const levels = (day: number) => Array.from({ length: 4000 }, (_, i) => newcomerLevel(makeRng(i), day));
    const fresh = levels(1).filter((l) => l <= 3).length / 4000;
    expect(fresh).toBeGreaterThan(GUILD.simulation.freshRecruitShare);
    const high = (day: number) => levels(day).filter((l) => l >= 11).length;
    expect(high(3650)).toBeGreaterThan(high(1));
  });

  it("a quest type's threatScale picks the group, not the skulls: a harder type gets a weaker group for the same danger", () => {
    const sc = GUILD.questTypes.threatScale;
    expect(sc.subjugation).toBeGreaterThan(sc.assault);
    let typed = 0, raw = 0, n = 0;
    for (let i = 0; i < 60; i++) {
      const subj = makeQuest('B', 1, makeRng(900 + i), false, 'subjugation');
      const assault = makeQuest('B', 1, makeRng(900 + i), false, 'assault');
      const defense = makeQuest('B', 1, makeRng(900 + i), false, 'defense');
      // All within the B range (Defense's bigger wave too), give or take a group that can't quite fit...
      for (const q of [subj, assault, defense]) {
        expect(dangerRating(q)).toBeGreaterThanOrEqual(GUILD.quests.B.skulls[0] - 1);
        expect(dangerRating(q)).toBeLessThanOrEqual(GUILD.quests.B.skulls[1] + 1);
      }
      // (The great beasts' lairs have a scale of their own.)
      if (LAIR_GROUPS.has(assault.group)) continue;
      n++;
      typed += dangerRating(subj) - dangerRating(assault);
      // ...but fought edge to edge (no type), the Subjugation's group is the weaker one.
      raw += dangerRating({ ...subj, type: undefined }) - dangerRating({ ...assault, type: undefined });
    }
    // (Mixes come in steps, so the two land a little apart: within a skull on average.)
    expect(Math.abs(typed / n)).toBeLessThan(1);
    expect(raw / n).toBeLessThan(-1);
  });

  it('variety: every half skull up to 10 can draw on at least three groups, at more than one location; S rank goes up to the strongest group', () => {
    for (const r of RANKS) {
      const [lo, hi] = GUILD.quests[r].skulls;
      for (let skulls = lo; skulls <= hi; skulls += 0.5) {
        const picks = Array.from({ length: 60 }, (_, i) => pickEncounter(skulls, GUILD.quests[r].days, 'subjugation', makeRng(i * 31 + 7), undefined, { lairs: true }));
        const groups = new Set(picks.map((e) => e.group)), places = new Set(picks.map((e) => e.place));
        // Past 10 skulls only the greatest foes are left (dragons, giants, the dead of a Death Host).
        if (skulls <= 10) expect({ r, skulls, varied: groups.size >= 3 && places.size >= 2 }).toEqual({ r, skulls, varied: true });
        for (const e of picks) expect(Math.abs(questSkulls({ mix: e.mix, type: 'subjugation' }) - skulls)).toBeLessThanOrEqual(0.25 + 1e-9);
      }
    }
  });

  it('the great beasts keep to their lairs: a quest to face one is always an Assault', () => {
    expect(Object.values(ENEMIES).filter((e) => e.lair).map((e) => e.id).sort())
      .toEqual(['adult_dragon', 'ancient_dragon', 'fire_drake', 'hydra', 'wyvern', 'young_dragon']);
    expect([...LAIR_GROUPS].sort()).toEqual(['ancient_dragon', 'dragon_lair', 'fire_drakes', 'hydra', 'wyverns', 'young_dragon']);
    const strong = (q: Quest) => Object.keys(q.mix).some((t) => ENEMIES[t].lair);
    const titles = new Set<string>();
    let lairs = 0;
    for (const r of ['B', 'A', 'S'] as const) for (let i = 0; i < 250; i++) {
      const q = makeQuest(r, 1, makeRng(i));
      if (!strong(q)) continue;
      lairs++;
      expect(q.type).toBe('assault');
      titles.add(q.title.replace(/ at .*/, ''));
      const [lo, hi] = GUILD.quests[r].skulls;
      expect(dangerRating(q)).toBeGreaterThanOrEqual(lo - 1);
      expect(dangerRating(q)).toBeLessThanOrEqual(hi + 1);
    }
    expect(lairs).toBeGreaterThan(40);
    expect([...titles]).toEqual(expect.arrayContaining(['Clear the Young Dragon Lair', 'Clear the Wyvern Eyrie', 'Clear the Adult Dragon Lair']));
    // Not on promotion quests, nor the Hunter's Guild's.
    for (let i = 0; i < 80; i++) {
      expect(strong(makeQuest('S', 1, makeRng(i), true))).toBe(false);
      for (const type of ['bounty', 'treasure', 'subjugation'] as const) {
        const q = makeQuest('S', 1, makeRng(i), false, type);
        expect([q.type, strong(q)]).toEqual([type, false]);
      }
    }
  });

  it('elite humans (above the Bandit Chief) are rare outside Bounty Hunts and common in them', () => {
    let board = 0, hunts = 0;
    for (let i = 0; i < 300; i++) {
      if (isEliteMix(makeQuest('A', 1, makeRng(i)).mix)) board++;
      if (isEliteMix(makeQuest('A', 1, makeRng(i), false, 'bounty').mix)) hunts++;
    }
    expect(board).toBeLessThan(15);
    expect(hunts).toBeGreaterThan(board);
  });

  it('the board is shared and busy: plenty of quests across the ranks', () => {
    const s = start();
    expect(s.guild.board.length).toBeGreaterThanOrEqual(GUILD.boardSize);
    expect(new Set(s.guild.board.map((q) => q.rank)).size).toBeGreaterThan(2);
    for (const q of s.guild.board) {
      expect(LOCATION_GROUPS[q.place][q.group]).toBeGreaterThan(0);
      expect(q.count).toBe(questUnits(q));
      // Rewards are rounded to 5 gold (at least 5), which moves a small quest's pay ratio a little.
      const r = payRatio(q);
      const slack = 2.5 / fairReward(q) + 0.05;
      if (q.reward > 5) expect(r).toBeGreaterThan(GUILD.board.pay[0] - slack);
      expect(r).toBeLessThan(Math.max(GUILD.board.pay[1] + slack, 5 / fairReward(q) + 0.05));
    }
    // Rival parties take quests off the board (not just expiry).
    const rng = makeRng(2);
    let taken = 0;
    for (let d = 0; d < 20; d++) {
      const before = s.guild.board.filter((q) => q.expires > s.day);
      advanceDay(s, rng);
      taken += before.filter((q) => !s.guild.board.includes(q)).length;
    }
    expect(taken).toBeGreaterThan(20);
    expect(s.guild.news.some((n) => /completed "|failed "/.test(n.text)) || s.guild.rivals.some((p) => /completed "|failed "/.test(p.last))).toBe(true);
  });

  it('rivals take the best deal they can handle: good pay for the risk, never above their rank or too dangerous', () => {
    const s = start();
    const p = s.guild.rivals.find((r) => r.rank === 'C')!;
    p.members.forEach((m) => (m.character.level = 10));
    // C quests of a chosen danger (skulls), with their pay set by hand.
    const at = (skulls: number, o: Partial<Quest>): Quest => ({ ...makeQuest('C', s.day, makeRng(1)), ...pickEncounter(skulls, [0, 9], 'subjugation', () => 0.5), ...o });
    const cheap = at(3, { reward: 150 });
    const rich = at(3, { reward: 300 });
    const tooHard = at(9, { reward: 900 });
    const aboveRank = { ...makeQuest('B', s.day, makeRng(1)), reward: 2000 };
    expect(rivalPickQuest(p, [cheap, rich, tooHard, aboveRank])).toBe(rich);
    expect(rivalQuestChance(p, tooHard)).toBeLessThan(0.55);
    expect(rivalPickQuest(p, [tooHard, aboveRank])).toBeNull();
    // A safer quest can beat a slightly richer risky one.
    const safe = at(2.5, { reward: 250 });
    const risky = at(5, { reward: 270 });
    expect(rivalPickQuest(p, [risky, safe])).toBe(safe);
  });

  it('quests above the party rank are locked', () => {
    const s = start();
    s.guild.board.push({ id: 'q_hi', type: 'subjugation', title: 'Hard', rank: 'B', stage: 5, count: 4, group: 'bandit_gang', mix: { bandit: 4 }, reward: 400, renown: 70, days: 2, place: 'thornfield', expires: 99, description: '' });
    expect(acceptQuest(s, 'q_hi')).toMatch(/must be B rank/);
  });
});

describe('contracts', () => {
  const contractMember = (s: GameState, level = 2): Character => {
    const a = s.guild.pool[0];
    a.character.level = level;
    a.character.skillIds = [];
    a.character.traits = []; // nothing that changes what they eat, heal or feel
    delete a.character.body;
    return joinParty(s, a, memberContract(openingTerms(level, 1), s.day, 1));
  };

  it('candidates want more at higher levels, more for long terms, and less from friends', () => {
    expect(contractDemand(5, 1, 4)).toBeGreaterThan(contractDemand(1, 1, 4));
    expect(contractDemand(3, 1, 6)).toBeGreaterThan(contractDemand(3, 1, 2));
    // Term multipliers: 2 weeks x1.0, 4 weeks x1.1, 6 weeks x1.2.
    expect(contractDemand(3, 1, 2)).toBeCloseTo(60);
    expect(contractDemand(3, 1, 4)).toBeCloseTo(66);
    expect(contractDemand(3, 1, 6)).toBeCloseTo(72);
    expect(contractDemand(3, 1, 4, 100)).toBeCloseTo(contractDemand(3, 1, 4) * (1 - GUILD.contract.renewalDiscountAtMax));
  });

  it('candidates expect a quarter of their worth as pay and the same loot cut at any level', () => {
    // Level 10, average talent and greed, 2 weeks: worth 200, so 50 gold a week (no flat base); the cut is cutPct at any level.
    const e = contractExpectations(10, 1, 2);
    expect(e.pay).toBeCloseTo(5 * 10);
    expect(e.cutPct).toBeCloseTo(GUILD.contract.cutPct);
    expect(contractExpectations(1, 1, 2).cutPct).toBeCloseTo(e.cutPct);
    expect(contractExpectations(25, 1, 2, 0, 1.6).cutPct).toBeCloseTo(e.cutPct);
    // Greed, term, relationship and the renown premium scale it like the pay.
    expect(contractExpectations(10, 1.2, 6, 0, 1, 0.5).cutPct).toBeCloseTo(GUILD.contract.cutPct * 1.2 * 1.2 * 1.5);
    expect(contractExpectations(10, 1, 2, 100).cutPct).toBeCloseTo(GUILD.contract.cutPct * (1 - GUILD.contract.renewalDiscountAtMax));
  });

  it('a fair offer is accepted, a close one countered, a low one rejected, and patience runs out', () => {
    const who = { name: 'Wren', level: 3, greed: 1, patience: 3 };
    const want = contractExpectations(3, 1, 4);
    const fair = { basePay: Math.ceil(want.pay), lootPct: Math.ceil(want.cutPct), termWeeks: 4 };
    expect(evaluateOffer(who, fair).verdict).toBe('accept');
    const close = { ...fair, basePay: Math.round(fair.basePay * 0.9) };
    const r = evaluateOffer(who, close);
    expect(r.verdict).toBe('counter');
    expect(evaluateOffer(who, { ...close, basePay: r.counterPay!, lootPct: r.counterCut! }).verdict).toBe('accept');
    expect(evaluateOffer(who, { ...fair, basePay: 5 }).verdict).toBe('reject');
    expect(evaluateOffer({ ...who, patience: 1 }, close).verdict).toBe('walkout');
    expect(evaluateOffer({ ...who, patience: 1 }, close).message).toMatch(/the pay is a little low/);
  });

  it('they say which term falls short, and counter even an insult, usually above what they would take', () => {
    const who = { name: 'Wren', level: 10, greed: 1, patience: 3 };
    const want = contractExpectations(10, 1, 4);
    const fair = { basePay: Math.ceil(want.pay), lootPct: Math.ceil(want.cutPct), termWeeks: 4 };
    // An insulting pay with a fine cut: they complain about the pay only, and still name their price.
    const insult = evaluateOffer(who, { ...fair, basePay: 5 }, () => 0.5);
    expect(insult.verdict).toBe('reject');
    expect(insult.short).toEqual({ pay: true, cut: false });
    expect(insult.message).toMatch(/pay is an insult/);
    expect(insult.message).not.toMatch(/cut/);
    expect(insult.counterCut).toBe(fair.lootPct);
    // The markup: counterMarkupPerGreed x greed at the middle of the random spread.
    const k = 1 + GUILD.contract.counterMarkupPerGreed;
    expect(insult.counterPay).toBe(Math.ceil((want.pay * k) / 5) * 5);
    expect(evaluateOffer(who, { ...fair, basePay: insult.counterPay! }).verdict).toBe('accept');
    // A short cut only: the complaint is the cut.
    expect(evaluateOffer(who, { ...fair, lootPct: Math.floor(want.cutPct * 0.9) }).message).toMatch(/cut is a little small/);
    // Never below what they'd take, even at the low end of the spread; greedier adventurers ask more.
    for (const r of [0, 0.5, 0.999]) expect(evaluateOffer({ ...who, greed: 0.8 }, { ...fair, basePay: 5 }, () => r).counterPay!).toBeGreaterThanOrEqual(contractExpectations(10, 0.8, 4).pay);
    expect(counterMarkup(1.25, () => 0.5)).toBeGreaterThan(counterMarkup(0.8, () => 0.5));
  });

  it('the poor ask for less', () => {
    const poor = contractExpectations(10, 1, 2, 0, 1, 0, 0.75);
    const rich = contractExpectations(10, 1, 2, 0, 1, 0, 1);
    expect(poor.pay).toBeCloseTo(contractExpectations(10, 1, 2).pay * 0.75);
    expect(poor.cutPct).toBeLessThan(rich.cutPct);
  });

  it('pay and cut are separate: more of one does not make up for less of the other', () => {
    const who = { name: 'Wren', level: 3, greed: 1, patience: 3 };
    const want = contractExpectations(3, 1, 4);
    const fair = { basePay: Math.ceil(want.pay), lootPct: Math.ceil(want.cutPct), termWeeks: 4 };
    expect(evaluateOffer(who, { ...fair, basePay: fair.basePay * 10, lootPct: 0 }).verdict).toBe('reject');
    expect(evaluateOffer(who, { ...fair, basePay: 0, lootPct: 100 }).verdict).toBe('reject');
    // A short cut gets a counter asking for the cut, keeping the generous pay.
    const r = evaluateOffer(who, { ...fair, basePay: fair.basePay * 2, lootPct: Math.floor(want.cutPct * 0.9) }, () => 0);
    expect(r.verdict).toBe('counter');
    expect(r.counterPay).toBe(fair.basePay * 2);
    expect(r.counterCut).toBe(Math.ceil(want.cutPct * (1 + GUILD.contract.counterMarkupPerGreed - GUILD.contract.counterMarkupSpread / 2)));
  });

  it('opening terms are a little under the pay they expect, the usual cut, on the shortest term', () => {
    const t = openingTerms(5, 1);
    const want = contractExpectations(5, 1, GUILD.contract.terms[0]);
    expect(t.termWeeks).toBe(GUILD.contract.terms[0]);
    expect(t.basePay).toBeLessThan(want.pay);
    expect(t.lootPct).toBe(15);
  });

  it('a loot cut is worth more to a candidate when the party is higher ranked', () => {
    const t = { basePay: 0, lootPct: 10, termWeeks: 4 };
    expect(offerValue(t, 'B')).toBeGreaterThan(offerValue(t, 'D'));
    expect(offerValue({ basePay: 50, lootPct: 0 }, 'D')).toBe(50);
  });

  it('wages are paid every 7th day; unpaid contract members sour and quit', () => {
    const s = start();
    const c = contractMember(s);
    if (c.contract?.type !== 'contract') throw new Error('not a contract member');
    c.contract.basePay = 50;
    s.gold = 1000;
    advanceDays(s, 6 - s.day + 1, makeRng(1)); // to day 7
    expect(s.day).toBe(7);
    // Hired on day 1: the first payday pays 6 of the week's 7 days.
    expect(s.log.some((n) => n.text.includes(`Payday: ${Math.round((50 * 6) / 7)} gold`))).toBe(true);
    advanceDays(s, 7, makeRng(1)); // a full week
    expect(s.log.some((n) => /Payday: 50 gold/.test(n.text))).toBe(true);
    // No gold: they go without food and sleep outside (Morale, not relationship), then miss a payday.
    c.relationship = -GUILD.contract.relationshipUnpaid;
    c.morale = 100;
    c.contract.endDay = 100;
    s.gold = 0;
    advanceDays(s, 6, makeRng(1));
    expect(c.relationship).toBe(-GUILD.contract.relationshipUnpaid);
    expect(c.morale).toBeLessThan(100);
    advanceDay(s, makeRng(1));
    expect(s.party.find((m) => m.id === c.id)).toBeUndefined();
    expect(s.log.some((n) => n.text.includes(`${c.name} quits over unpaid wages`))).toBe(true);
    // Where they end up afterwards (the guild hall, a rival party, a rival's fallen) is up to the guild simulation.
  });

  it('a member who leaves the party goes back to the guild hall', () => {
    const s = start();
    const c = contractMember(s);
    leaveParty(s, c);
    expect(s.party.some((m) => m.id === c.id)).toBe(false);
    expect(s.guild.pool.some((a) => a.character.id === c.id && !('contract' in a.character))).toBe(true);
  });

  it('a lapsed contract benches the contract member, then they leave after the grace days', () => {
    const s = start();
    const c = contractMember(s);
    s.gold = 5000;
    toggleLineup(s, c.id);
    expect(lineupMembers(s).map((m) => m.id)).toContain(c.id);
    if (c.contract?.type !== 'contract') throw new Error('not a contract member');
    c.contract.endDay = s.day + 1;
    advanceDay(s, makeRng(1));
    expect(lineupMembers(s).map((m) => m.id)).not.toContain(c.id);
    advanceDays(s, GUILD.contract.graceDays - 1, makeRng(1));
    expect(s.party.some((m) => m.id === c.id)).toBe(true);
    advanceDays(s, 2, makeRng(1));
    expect(s.party.some((m) => m.id === c.id)).toBe(false);
  });

  it('food and lodging: the main character, slaves, and contract members (always included)', () => {
    const s = start();
    const meal = GUILD.food[GUILD.food.default].pricePerPerson;
    expect(dailyUpkeep(s)).toBe(meal); // a night on the road is free: food only
    s.gold = 10000;
    s.market.slaves[0].character.traits = [];
    expect(buySlave(s, s.market.slaves[0].character.id)).toBeNull();
    expect(dailyUpkeep(s)).toBe(2 * meal);
    contractMember(s);
    expect(dailyUpkeep(s)).toBe(3 * meal);
  });

  it('food: each fed member eats at their own quality, which costs gold and moves Morale like lodging', () => {
    const s = start();
    const main = mainCharacter(s);
    const c = contractMember(s);
    if (c.contract?.type !== 'contract') throw new Error('not a contract member');
    c.contract.endDay = 100;
    c.relationship = 50;
    // Morale above lowMorale, so relationship doesn't move; Training, so Day Off adds nothing.
    c.morale = 60;
    main.morale = 60;
    s.schedule[c.id] = 'training';
    s.schedule[s.mainId] = 'training';
    s.gold = 1000;
    s.food[s.mainId] = 'poor';
    s.food[c.id] = 'luxury';
    const F = GUILD.food;
    expect(foodCost(s)).toBe(F.poor.pricePerPerson + F.luxury.pricePerPerson);
    expect(foodMorale(c, 'luxury')).toBe(2 * F.moraleAbovePerStep); // two tiers above
    expect(foodMorale(c, 'fine')).toBe(F.moraleAbovePerStep);
    expect(foodMorale(c, 'common')).toBe(0);
    expect(foodMorale(c, 'poor')).toBe(-F.moraleBelowPerStep);
    nightsAt(s, 'standard', 1, makeRng(1));
    expect(s.gold).toBe(1000 - 2 * GUILD.inns.standard.pricePerPerson - foodCost(s));
    expect(c.morale).toBe(60 + 2 * F.moraleAbovePerStep);
    expect(main.morale).toBe(60 - F.moraleBelowPerStep); // the main character minds poor food too (losses aren't doubled)
    expect(c.relationship).toBe(50); // food no longer touches relationship
    s.food[c.id] = 'poor';
    nightsAt(s, 'standard', 1, makeRng(1));
    expect(c.morale).toBe(60 + 2 * F.moraleAbovePerStep - F.moraleBelowPerStep);
    // Food choices survive a save; members who leave are forgotten.
    const r = parseSave(serializeSave(s));
    if (!r.ok) throw new Error(r.error);
    expect(r.state.food).toEqual({ [s.mainId]: 'poor', [c.id]: 'poor' });
  });

  it('a night at an inn costs its price per person; everyone housed compares it with what they expect', () => {
    const s = start();
    const main = mainCharacter(s);
    const c = contractMember(s);
    if (c.contract?.type !== 'contract') throw new Error('not a contract member');
    c.contract.endDay = 100;
    neutralFood(s);
    s.schedule[c.id] = 'training';
    s.schedule[s.mainId] = 'training';
    c.morale = 60;
    main.morale = 60;
    s.gold = 1000;
    const food = foodCost(s);
    const A = GUILD.lodging.moraleAbovePerStep;
    nightsAt(s, 'standard', 1, makeRng(1));
    expect(s.gold).toBe(1000 - 2 * GUILD.inns.standard.pricePerPerson - food);
    expect(c.morale).toBe(60);
    nightsAt(s, 'luxury', 2, makeRng(1));
    expect(s.gold).toBe(1000 - 2 * GUILD.inns.standard.pricePerPerson - 4 * GUILD.inns.luxury.pricePerPerson - 3 * food);
    expect(c.morale).toBe(60 + 2 * 2 * A); // two nights, two tiers above
    expect(main.morale).toBe(Math.round(60 + 2 * 2 * A * TRAITS.protagonist.moraleGain!)); // the Protagonist gains more
    expect(s.day).toBe(4);
  });

  it('expectations: adventurers want an inn and common food, whatever their level; slaves poor food and the stables', () => {
    const s = start();
    const c = contractMember(s);
    if (c.contract?.type !== 'contract') throw new Error('not a contract member');
    c.contract.endDay = 100;
    s.gold = 100000;
    s.schedule[c.id] = 'training';
    const B = GUILD.lodging.moraleBelowPerStep;
    const A = GUILD.lodging.moraleAbovePerStep;
    expect(expectedQuality(c)).toBe(GUILD.lodging.expectedQuality);
    expect(GUILD.lodging.expectedQuality).toBe(1);
    expect(expectedQuality({ ...c, contract: slaveContract('market', 100, 60) })).toBe(0);
    const night = (level: number, go: () => void) => {
      c.level = level;
      neutralFood(s);
      c.morale = 60;
      go();
      return c.morale - 60;
    };
    expect(night(3, () => nightsAt(s, 'stables', 1, makeRng(1)))).toBe(-B);
    expect(night(3, () => nightsAt(s, 'standard', 1, makeRng(1)))).toBe(0);
    expect(night(22, () => nightsAt(s, 'standard', 1, makeRng(1)))).toBe(0);
    expect(night(22, () => nightsAt(s, 'stables', 1, makeRng(1)))).toBe(-B);
    expect(night(12, () => nightsAt(s, 'highEnd', 1, makeRng(1)))).toBe(A);
    expect(night(18, () => nightsAt(s, 'luxury', 1, makeRng(1)))).toBe(2 * A);
  });

  it('residences: bought per ring, free nights that count like that ring\'s inn', () => {
    const s = start();
    const c = contractMember(s);
    if (c.contract?.type !== 'contract') throw new Error('not a contract member');
    c.contract.endDay = 100;
    c.relationship = 50;
    s.schedule[c.id] = 'training';
    s.schedule[s.mainId] = 'training';
    const [outer, middle] = [GUILD.residences.outer.price, GUILD.residences.middle.price];
    s.gold = outer - 1;
    expect(buyResidence(s, 'outer')).toMatch(/Not enough gold/);
    s.gold = outer + middle;
    expect(buyResidence(s, 'outer')).toBeNull();
    expect(buyResidence(s, 'outer')).toMatch(/already own/);
    expect(buyResidence(s, 'middle')).toBeNull();
    expect(s.gold).toBe(0);
    expect(setLodging(s, c.id, 'inner')).toMatch(/don't own/);
    c.level = 12; // expects an inn: the Harbour Street House is as good, the Park Lane Townhouse better
    neutralFood(s);
    c.morale = 60;
    s.gold = 100;
    nightsAt(s, 'middle', 1, makeRng(1));
    expect(c.morale).toBe(60 + GUILD.lodging.moraleAbovePerStep);
    nightsAt(s, 'outer', 1, makeRng(1));
    expect(c.morale).toBe(60 + GUILD.lodging.moraleAbovePerStep);
    expect(s.gold).toBe(100 - 2 * foodCost(s)); // free nights, but food still costs
    const r = parseSave(serializeSave(s));
    expect(r.ok && r.state.residences).toEqual(['outer', 'middle']);
    // The Estate Office buys them back for part of the price.
    // Its residents go back to their default lodging until they're moved: an inn for adventurers.
    expect(sellResidence(s, 'outer')).toBe(Math.round(outer * GUILD.residences.sellShare));
    expect(s.residences).toEqual(['middle']);
    expect(lodgingOf(s, c)).toBe(GUILD.lodging.adventurerDefault);
    expect(sellResidence(s, 'outer')).toBe(0);
    expect(setLodging(s, c.id, 'outer')).toMatch(/don't own/);
  });

  it('residences can be bought with a loan: 20% now, then 150% of the rest over 52 paydays', () => {
    expect(GUILD.residences.loan).toEqual({ downShare: 0.2, repayShare: 1.5, weeks: 52 });
    expect(loanTerms('outer')).toEqual({ down: 2000, owed: 12000, payment: 231 });
    expect(loanTerms('middle')).toEqual({ down: 4000, owed: 24000, payment: 462 });
    expect(loanTerms('inner')).toEqual({ down: 8000, owed: 48000, payment: 924 });
    for (const r of RINGS) expect(loanWeeksLeft(loanTerms(r))).toBe(52);
    const s = start();
    s.gold = 1999;
    expect(buyResidence(s, 'outer', true)).toMatch(/Not enough gold \(2000/);
    s.gold = 2000;
    expect(buyResidence(s, 'outer', true)).toBeNull();
    expect(s.gold).toBe(0);
    expect(s.residences).toEqual(['outer']);
    expect(s.loans).toEqual({ outer: { owed: 12000, payment: 231 } });
    expect(buyResidence(s, 'outer')).toMatch(/already own/);
    // It's theirs to live in from the first night, and the loan is saved with it.
    expect(setLodging(s, s.mainId, 'outer')).toBeNull();
    const r = parseSave(serializeSave(s));
    if (!r.ok) throw new Error(r.error);
    expect(r.state.loans).toEqual(s.loans);
    // A loan on a residence the party doesn't own is dropped.
    const odd = parseSave(serializeSave({ ...s, residences: [], loans: { outer: { owed: 10, payment: 5 } } }));
    expect(odd.ok && odd.state.loans).toBeUndefined();
    // A payment every payday and on no other day; the last one is what's left.
    s.day = 5;
    s.food[s.mainId] = 'none';
    s.schedule[s.mainId] = 'training';
    s.gold = 10000;
    endDay(s, makeRng(1));
    expect([s.day, s.gold]).toEqual([6, 10000]);
    expect(forecastNight(s)).toMatchObject({ payday: true, loans: 231, repossessed: [], total: 231, shortfall: 0 });
    expect(finances(s).weekly.find((l) => l.label === 'Loans')).toEqual({ label: 'Loans', detail: '1 residence', amount: -231 });
    endDay(s, makeRng(1));
    expect([s.day, s.gold, s.loans!.outer!.owed]).toEqual([7, 10000 - 231, 12000 - 231]);
    let paydays = 1;
    let paid = 231;
    while (s.loans) {
      s.day = (paydays + 1) * 7 - 1;
      s.gold = 10000;
      mainCharacter(s).morale = 100;
      endDay(s, makeRng(paydays));
      paid += 10000 - s.gold;
      paydays++;
    }
    expect([paydays, paid]).toEqual([52, 12000]);
    expect(s.log.some((n) => /loan on the Harbour Street House is paid off/.test(n.text))).toBe(true);
    expect(residenceSaleGold(s, 'outer')).toBe(7000); // theirs outright: the full buy-back price
    expect(forecastNight({ ...s, day: 6 }).loans).toBe(0);
  });

  it('a missed loan payment, or a sale, gives the residence back for its price less what is still owed', () => {
    const buy = (owed: number) => {
      const s = start();
      s.gold = 2000;
      buyResidence(s, 'outer', true);
      s.loans!.outer!.owed = owed;
      setLodging(s, s.mainId, 'outer');
      s.food[s.mainId] = 'none';
      s.schedule[s.mainId] = 'training';
      s.day = 6;
      return s;
    };
    // Owing more than the 7000 the office pays: it goes back for nothing. Owing less: they get the difference.
    for (const [owed, back] of [[12000, 0], [7000, 0], [1000, 6000]] as const) {
      const sold = buy(owed);
      expect(residenceSaleGold(sold, 'outer')).toBe(back);
      expect(sellResidence(sold, 'outer')).toBe(back);
      expect([sold.gold, sold.residences, sold.loans]).toEqual([back, [], undefined]);

      const missed = buy(owed);
      missed.gold = 230;
      expect(forecastNight(missed)).toMatchObject({ loans: 231, shortfall: 1, repossessed: [{ ring: 'outer', name: 'Harbour Street House', due: 231, back }] });
      const lines = endDay(missed, makeRng(1));
      expect([missed.gold, missed.residences, missed.loans]).toEqual([230 + back, [], undefined]);
      expect(lines.some((l) => /couldn't make the loan payment on the Harbour Street House \(231 gold\)/.test(l))).toBe(true);
      expect(lodgingOf(missed, mainCharacter(missed))).toBe(GUILD.lodging.adventurerDefault);
    }
    // One gold more and the payment is made. Two loans: the first is paid, the second can't be.
    const s = buy(12000);
    s.gold = 231;
    endDay(s, makeRng(1));
    expect([s.gold, s.residences]).toEqual([0, ['outer']]);
    const two = buy(12000);
    two.gold = 2000;
    expect(buyResidence(two, 'outer2', true)).toBeNull();
    two.gold = 240;
    expect(forecastNight(two)).toMatchObject({ loans: 462, repossessed: [{ ring: 'outer2' }] });
    endDay(two, makeRng(1));
    expect([two.gold, two.residences, Object.keys(two.loans!)]).toEqual([9, ['outer'], ['outer']]);
  });

  it('lodging is set per member: each pays their own night, residences hold at most 6', () => {
    const s = start();
    const cap = GUILD.residences.capacity;
    expect(cap).toBe(6);
    expect([GUILD.inns.standard.pricePerPerson, GUILD.inns.highEnd.pricePerPerson, GUILD.inns.luxury.pricePerPerson]).toEqual([8, 16, 32]);
    expect(FOOD_TIERS.map((t) => GUILD.food[t].pricePerPerson)).toEqual([0, 2, 4, 8, 16]);
    expect([GUILD.residences.outer.price, GUILD.residences.middle.price, GUILD.residences.inner.price]).toEqual([10000, 20000, 40000]);
    const main = mainCharacter(s);
    const slaves = Array.from({ length: cap }, (_, i) => {
      const c = createCharacter(`S${i}`);
      c.contract = slaveContract('market', 100, 60);
      s.party.push(c);
      return c;
    });
    // Until placed, adventurers lodge at a standard inn and slaves in the stables (defaults aren't stored).
    expect(GUILD.lodging.adventurerDefault).toBe('standard');
    expect(GUILD.lodging.slaveDefault).toBe('stables');
    expect(lodgingOf(s, main)).toBe('standard');
    expect(slaves.map((c) => lodgingOf(s, c))).toEqual(Array(cap).fill('stables'));
    expect(s.lodging).toEqual({});
    const stables = GUILD.lodging.stablesPerPerson;
    expect(lodgingCost(s, 'city')).toBe(8 + slaves.length * stables);
    // Choosing someone's default clears it; anything else is stored, the stables included for an adventurer.
    expect(setLodging(s, main.id, 'stables')).toBeNull();
    expect(s.lodging[main.id]).toBe('stables');
    expect(setLodging(s, main.id, 'standard')).toBeNull();
    expect(s.lodging[main.id]).toBeUndefined();
    // Each member pays for their own inn.
    setLodging(s, main.id, 'luxury');
    setLodging(s, slaves[0].id, 'standard');
    expect(lodgingCost(s, 'city')).toBe(32 + 8 + (slaves.length - 1) * stables);
    expect(lodgingCost(s, 'road')).toBe(0);
    // A residence: free, but only 6 residents, whatever its tier.
    s.residences = ['outer'];
    for (const c of slaves) expect(setLodging(s, c.id, 'outer')).toBeNull();
    expect(residents(s, 'outer')).toHaveLength(cap);
    expect(setLodging(s, main.id, 'outer')).toMatch(/full/);
    expect(setLodging(s, slaves[0].id, 'outer')).toBeNull(); // already living there
    expect(lodgingCost(s, 'city')).toBe(32);
    // The Riverside House is the same as the Harbour Street House: its own 6 rooms, free nights of quality 1.
    expect(GUILD.residences.outer2.price).toBe(GUILD.residences.outer.price);
    expect(LODGING_QUALITY.outer2).toBe(LODGING_QUALITY.outer);
    expect(setLodging(s, main.id, 'outer2')).toMatch(/don't own/);
    s.residences = ['outer', 'outer2'];
    expect(setLodging(s, main.id, 'outer2')).toBeNull();
    expect(residents(s, 'outer2')).toEqual([main]);
    expect(lodgingCost(s, 'city')).toBe(0);
    expect(setLodging(s, main.id, 'luxury')).toBeNull();
    // End Day charges each member's night, and saves keep where everyone lodges.
    s.gold = 1000;
    const before = s.gold;
    const food = foodCost(s);
    endDay(s, makeRng(1));
    expect(s.gold).toBe(before - 32 - food);
    const r = parseSave(serializeSave(s));
    if (!r.ok) throw new Error(r.error);
    expect(r.state.lodging).toEqual(s.lodging);
    expect(lodgingOf(r.state, main)).toBe('luxury');
  });

  it('a quest is a journey on the regional map: there, the battle, and back; set out again at once', () => {
    const s = start();
    const q = s.guild.board.find((x) => canTakeQuest(s, x))!;
    acceptQuest(s, q.id);
    s.quest!.place = 'saltings';
    const day = s.day;
    goOnQuest(s, 'victory');
    // The Saltings are a 1-day quest: there in the morning, the battle, and back by dusk the same day.
    expect(s.day).toBe(day);
    expect(s.travel).toBeUndefined();
    expect(s.lastQuestDay).toBe(s.day);
    expect(hourOf(s)).toBeCloseTo(6 + hoursFromCity('saltings') * 2 + 2, 1);
    // No rest needed: the next quest can set out at once, even after dusk.
    acceptQuest(s, s.guild.board.find((x) => canTakeQuest(s, x))!.id);
    expect(departBlock(s)).toBeNull();
    s.hour = 21;
    expect(departBlock(s)).toBeNull();
    nightsAt(s, 'standard', 1, makeRng(1));
    expect(departBlock(s)).toBeNull();
    // A 3-day quest: two nights on the road, back on the third day.
    s.quest!.place = 'fallowCross';
    goOnQuest(s, 'victory');
    expect(s.day).toBe(day + 3);
    expect(s.lastQuestDay).toBe(s.day);
  });

  it('battle injuries lower Health; the injured still fight, with every stat down by 1/3 of the missing Health', () => {
    const s = start();
    const c = contractMember(s);
    if (c.contract?.type !== 'contract') throw new Error('not a contract member');
    c.contract.endDay = 100;
    s.gold = 1000;
    toggleLineup(s, c.id);
    acceptQuest(s, s.guild.board.find((x) => canTakeQuest(s, x))!.id);
    s.quest!.days = 1;
    resolveQuest(s, 'victory', makeRng(3), [{ id: s.mainId, lowestHp: 1, fell: false }, { id: c.id, lowestHp: 0.5, fell: false }]);
    expect(healthOf(c)).toBe(100 - GUILD.condition.maxHealthLoss / 2); // 70
    expect(healthOf(mainCharacter(s))).toBe(100);
    expect(isInjured(c)).toBe(true);
    expect(lineupMembers(s).map((m) => m.id)).toEqual([s.mainId, c.id]);
    // Health 70: 30 missing, so -10% to every stat in battle.
    c.morale = 100; // only the injury here (Morale has its own test)
    const full = deriveStats(c);
    const unit = makeUnit(c, 'player', { x: 0, y: 0 });
    expect(unit.stats.health).toBe(Math.round(full.health * 0.9));
    expect(unit.stats.pAtk).toBe(Math.round(full.pAtk * 0.9));
    expect(unit.hp).toBe(unit.stats.health);
    // Everyone recovers each night; Recover multiplies it (not on the quest day itself, which they spent on the quest).
    s.schedule[c.id] = 'recover';
    const h = healthOf(c);
    nightsAt(s, 'standard', 1, makeRng(1));
    expect(healthOf(c)).toBe(h + GUILD.condition.healthPerDay);
    nightsAt(s, 'standard', 1, makeRng(1));
    expect(healthOf(c)).toBe(Math.min(100, h + (1 + GUILD.schedule.recoverMultiplier) * GUILD.condition.healthPerDay));
    // An injured leader can still set out.
    mainCharacter(s).health = 90;
    acceptQuest(s, s.guild.board.find((x) => canTakeQuest(s, x))!.id);
    expect(departBlock(s)).toBeNull();
  });

  it('an injured member who falls again can reach 0 Health and die', () => {
    const s = start();
    const c = contractMember(s);
    if (c.contract?.type !== 'contract') throw new Error('not a contract member');
    c.contract.endDay = 100;
    c.health = GUILD.condition.maxHealthLoss;
    toggleLineup(s, c.id);
    acceptQuest(s, s.guild.board.find((x) => canTakeQuest(s, x))!.id);
    s.quest!.days = 1;
    const renown = s.renown = 50;
    const q = s.quest!;
    resolveQuest(s, 'victory', makeRng(1), [{ id: c.id, lowestHp: 0, fell: true }]);
    expect(s.party.includes(c)).toBe(false);
    expect(s.renown).toBeCloseTo(renown + q.renown - q.renown * GUILD.ranks.deathRenown);
  });

  it('a quest costs Morale per turn of battle, not a flat amount', () => {
    const C = GUILD.condition;
    expect(questMoraleLoss(0)).toBe(0);
    expect(questMoraleLoss(9)).toBe(9 * C.moralePerTurn);
    expect(questMoraleLoss(3, 1)).toBe(3 * C.moralePerTurn + C.moraleFailedQuest);
    // A failure's Morale is scaled by how far it fell short.
    expect(questMoraleLoss(3, 0.5)).toBe(3 * C.moralePerTurn + Math.round(C.moraleFailedQuest / 2));
    const s = start();
    acceptQuest(s, s.guild.board.find((x) => canTakeQuest(s, x))!.id);
    s.quest!.days = 1;
    const lines = resolveQuest(s, 'victory', makeRng(3), [], [], undefined, 12);
    expect(moraleOf(mainCharacter(s))).toBe(C.startingMorale - 12 * C.moralePerTurn);
    expect(lines.join('\n')).toMatch(new RegExp(`Morale -${12 * C.moralePerTurn} \\(12 rounds of battle\\)`));
  });

  it('morale: quests, failures, injuries and deaths lower it; drinks and days off raise it', () => {
    const s = start();
    const C = GUILD.condition;
    const c = contractMember(s);
    if (c.contract?.type !== 'contract') throw new Error('not a contract member');
    c.contract.endDay = 100;
    s.gold = 1000;
    const main = mainCharacter(s);
    expect(moraleOf(main)).toBe(C.startingMorale);
    toggleLineup(s, c.id);
    acceptQuest(s, s.guild.board.find((x) => canTakeQuest(s, x))!.id);
    s.quest!.days = 1;
    // A 6-turn battle: 6 x moralePerTurn each, plus the failed quest and injuries.
    resolveQuest(s, 'defeat', makeRng(3), [{ id: main.id, lowestHp: 0.5, fell: false }, { id: c.id, lowestHp: 1, fell: false }], [], undefined, 6);
    const loss = C.maxHealthLoss / 2;
    expect(moraleOf(c)).toBe(C.startingMorale - 6 * C.moralePerTurn - C.moraleFailedQuest);
    expect(moraleOf(main)).toBe(C.startingMorale - 6 * C.moralePerTurn - C.moraleFailedQuest - Math.round(loss * C.moralePerHealthLost));
    const before = moraleOf(main);
    const cBefore = moraleOf(c);
    expect(buyDrinks(s, 'standard')).toBeNull();
    expect(moraleOf(c)).toBe(cBefore + GUILD.inns.standard.drinksMorale);
    expect(moraleOf(main)).toBe(Math.round(before + TRAITS.protagonist.moraleGain! * GUILD.inns.standard.drinksMorale)); // Protagonist: bigger gains
    expect(buyDrinks(s, 'standard')).toMatch(/already/);
    // Day off the next day (the quest day itself doesn't count for those who went).
    nightsAt(s, 'standard', 1, makeRng(1));
    s.schedule[c.id] = 'dayOff';
    const m = moraleOf(c);
    nightsAt(s, 'standard', 1, makeRng(1));
    expect(moraleOf(c)).toBe(m + GUILD.schedule.dayOffMorale);
  });

  it('drinks: only after a quest, only for the members who went; End Day warns if skipped', () => {
    const s = start();
    const c = contractMember(s);
    if (c.contract?.type !== 'contract') throw new Error('not a contract member');
    c.contract.endDay = 100;
    s.gold = 1000;
    // No quest today: no drinks.
    expect(drinkers(s)).toEqual([]);
    expect(buyDrinks(s, 'standard')).toMatch(/after one/);
    expect(drinksSkipped(s)).toBe(false);
    // The main character goes alone; the contract member stays home.
    benchMember(s, c.id);
    acceptQuest(s, s.guild.board.find((x) => canTakeQuest(s, x))!.id);
    s.quest!.days = 1;
    resolveQuest(s, 'victory', makeRng(3), [], [], undefined, 0);
    const main = mainCharacter(s);
    expect(drinkers(s).map((m) => m.id)).toEqual([main.id]);
    expect(drinksSkipped(s)).toBe(true);
    expect(drinksCost(s, 'standard')).toBe(GUILD.inns.standard.drinksPerPerson);
    const cBefore = moraleOf(c);
    const gold = s.gold;
    expect(buyDrinks(s, 'standard')).toBeNull();
    expect(s.gold).toBe(gold - GUILD.inns.standard.drinksPerPerson);
    expect(moraleOf(c)).toBe(cBefore);
    expect(drinksSkipped(s)).toBe(false);
    expect(buyDrinks(s, 'standard')).toMatch(/already/);
  });

  it('a member whose Health reaches 0 dies; everyone else loses morale. The main character pulls through at 1', () => {
    const s = start();
    const c = contractMember(s);
    if (c.contract?.type !== 'contract') throw new Error('not a contract member');
    c.contract.endDay = 100;
    const other = contractMember(s);
    toggleLineup(s, c.id);
    acceptQuest(s, s.guild.board.find((x) => canTakeQuest(s, x))!.id);
    s.quest!.days = 1;
    // With maxHealthLoss at 100, falling takes a fully healthy member to 0 Health.
    const max = GUILD.condition.maxHealthLoss;
    GUILD.condition.maxHealthLoss = 100;
    const lines = resolveQuest(s, 'defeat', makeRng(1), [{ id: s.mainId, lowestHp: 0, fell: true }, { id: c.id, lowestHp: 0, fell: true }]);
    GUILD.condition.maxHealthLoss = max;
    expect(s.party.some((m) => m.id === c.id)).toBe(false);
    expect(lines.some((l) => /did not survive/.test(l))).toBe(true);
    expect(healthOf(mainCharacter(s))).toBe(1);
    expect(moraleOf(other)).toBe(GUILD.condition.startingMorale - GUILD.condition.moraleMemberDied);
  });

  it('a fall from full Health costs maxHealthLoss but is not fatal while that is below 100', () => {
    const s = start();
    const c = contractMember(s);
    if (c.contract?.type !== 'contract') throw new Error('not a contract member');
    c.contract.endDay = 100;
    toggleLineup(s, c.id);
    acceptQuest(s, s.guild.board.find((x) => canTakeQuest(s, x))!.id);
    s.quest!.days = 1;
    resolveQuest(s, 'victory', makeRng(1), [{ id: c.id, lowestHp: 0, fell: true }]);
    expect(healthOf(c)).toBe(Math.max(0, 100 - GUILD.condition.maxHealthLoss));
    expect(s.party.includes(c)).toBe(GUILD.condition.maxHealthLoss < 100);
  });

  it('high Morale doesn\'t raise relationship', () => {
    const s = start();
    const c = contractMember(s);
    if (c.contract?.type !== 'contract') throw new Error('not a contract member');
    Object.assign(c.contract, { endDay: 100 });
    c.relationship = 50;
    neutralFood(s);
    s.gold = 1000;
    s.schedule[c.id] = 'training';
    c.morale = 100;
    nightsAt(s, 'standard', 1, makeRng(1));
    expect(c.relationship).toBe(50);
  });

  it('below 50 morale contract members lose relationship daily; at 0 morale members leave (not the main character)', () => {
    const s = start();
    const C = GUILD.condition;
    const c = contractMember(s);
    if (c.contract?.type !== 'contract') throw new Error('not a contract member');
    c.contract.endDay = 100;
    c.relationship = 50;
    neutralFood(s);
    s.gold = 1000;
    s.schedule[c.id] = 'training';
    c.morale = C.lowMorale - 1;
    nightsAt(s, 'standard', 1, makeRng(1));
    expect(c.relationship).toBe(50 - C.lowMoraleRelationshipPerDay);
    c.morale = C.lowMorale;
    nightsAt(s, 'standard', 1, makeRng(1));
    expect(c.relationship).toBe(50 - C.lowMoraleRelationshipPerDay);
    c.morale = 0;
    mainCharacter(s).morale = 0;
    const msgs = nightsAt(s, 'standard', 1, makeRng(1));
    expect(s.party.some((m) => m.id === c.id)).toBe(false);
    expect(s.guild.pool.some((a) => a.character.id === c.id)).toBe(true);
    expect(msgs.some((m) => /left the party/.test(m))).toBe(true);
    expect(s.party.some((m) => m.id === s.mainId)).toBe(true);
  });

  it('schedule: training gives XP, odd jobs gold; members on the quest skip it that day', () => {
    const s = start();
    const c = contractMember(s);
    if (c.contract?.type !== 'contract') throw new Error('not a contract member');
    c.contract.endDay = 100;
    s.schedule[c.id] = 'training';
    s.schedule[s.mainId] = 'oddJobs';
    s.gold = 1000;
    const xp = c.xp;
    const train = trainingXp(c.level);
    nightsAt(s, 'standard', 1, makeRng(1));
    expect(c.xp).toBe(xp + train);
    expect(oddJobsGold(mainCharacter(s).level)).toBe(10);
    // The contract member lodges at the inn too (food & lodging is always included).
    expect(s.gold).toBe(1000 + oddJobsGold(mainCharacter(s).level) - 2 * GUILD.inns.standard.pricePerPerson - foodCost(s));
    // The main character goes on a quest: no odd jobs for them that day, but the contract member still trains.
    acceptQuest(s, s.guild.board.find((x) => canTakeQuest(s, x))!.id);
    s.quest!.days = 1;
    s.quest!.reward = 0;
    resolveQuest(s, 'victory', makeRng(3));
    const gold = s.gold;
    nightsAt(s, 'standard', 1, makeRng(1));
    expect(s.gold).toBe(gold - 2 * GUILD.inns.standard.pricePerPerson - foodCost(s));
    expect(c.xp).toBe(xp + 2 * train);
    expect(activityOf(s, mainCharacter(s))).toBe('oddJobs');
  });

  it('quests keep their group size and type through a save', () => {
    const s = start();
    const r = parseSave(serializeSave(s));
    if (!r.ok) throw new Error(r.error);
    expect(r.state.guild.board.map((q) => [q.count, q.type])).toEqual(s.guild.board.map((q) => [q.count, q.type]));
    const raw = JSON.parse(serializeSave(s));
    raw.guild.board[0].type = 'heist';
    const bad = parseSave(JSON.stringify(raw));
    expect(!bad.ok && bad.error).toMatch(/guild\.board\[0\]\.type/);
  });

  it('health, morale and the schedule survive a save', () => {
    const s = start();
    const c = contractMember(s);
    c.health = 70;
    c.morale = 40;
    s.schedule[c.id] = 'recover';
    s.lastQuestDay = s.day;
    s.questMembers = [s.mainId];
    const r = parseSave(serializeSave(s));
    if (!r.ok) throw new Error(r.error);
    const back = r.state.party.find((m) => m.id === c.id)!;
    expect([back.health, back.morale]).toEqual([70, 40]);
    expect(r.state.schedule[c.id]).toBe('recover');
    expect(r.state.lastQuestDay).toBe(s.day);
  });

  it('rewards are split with contract members with a loot cut', () => {
    const s = start();
    const comp = contractMember(s);
    if (comp.contract?.type !== 'contract') throw new Error('not a contract member');
    comp.contract.lootPct = 10;
    toggleLineup(s, comp.id);
    // The leader takes no cut.
    expect(rewardShares(lineupMembers(s), 100)).toEqual([{ id: comp.id, name: comp.name, amount: 10 }]);
    const q = s.guild.board.find((x) => canTakeQuest(s, x))!;
    const gold = s.gold;
    acceptQuest(s, q.id);
    s.quest!.days = 1; // no nights on the road (food moves relationship too)
    const relBefore = comp.relationship ?? 0;
    resolveQuest(s, 'victory', makeRng(3));
    expect(comp.relationship).toBe(relBefore + GUILD.contract.relationshipPerQuest);
    expect(s.gold).toBeGreaterThan(gold);
  });

  it('enemies who surrendered are taken prisoner after a win (keeping their level, but not their gear)', () => {
    const s = start();
    acceptQuest(s, s.guild.board.find((x) => canTakeQuest(s, x))!.id);
    s.quest!.days = 1;
    const foe = makeEnemy('bandit', 9, makeRng(3));
    const lines = resolveQuest(s, 'victory', makeRng(3), [], [foe]);
    expect(s.prisoners).toHaveLength(1);
    expect(lines.some((l) => /city gate/.test(l))).toBe(true);
    expect(foe.weapon).toBeTruthy();
    expect(s.prisoners[0].character).toMatchObject({ level: 9, weapon: null, armor: null });
    expect(s.prisoners[0].character.enemyType).toBeUndefined();
    expect(lines.some((l) => /surrendered and was taken prisoner/.test(l))).toBe(true);
    // No prisoners from a lost battle.
    acceptQuest(s, s.guild.board.find((x) => canTakeQuest(s, x))!.id);
    s.quest!.days = 1;
    resolveQuest(s, 'defeat', makeRng(3), [], [makeEnemy('bandit', 5, makeRng(4))]);
    expect(s.prisoners).toHaveLength(1);
  });

  it('the slave market holds 10-30 slaves, sells a few daily, gets shipments twice a week, and prices follow supply', () => {
    const s = start();
    const rng = makeRng(7);
    const M = GUILD.market;
    const low: number[] = [];
    const high: number[] = [];
    let shipments = 0;
    for (let d = 0; d < 365; d++) {
      s.day += 1;
      const before = s.market.slaves.length;
      marketDay(s, rng);
      const n = s.market.slaves.length;
      expect(n).toBeGreaterThanOrEqual(M.stock[0]);
      expect(n).toBeLessThanOrEqual(M.stock[1]);
      if (n > before) {
        expect(isShipmentDay(s.day)).toBe(true);
        shipments++;
      }
      expect(s.market.priceIndex).toBeGreaterThanOrEqual(M.priceIndex[0]);
      expect(s.market.priceIndex).toBeLessThanOrEqual(M.priceIndex[1]);
      (n <= 15 ? low : n >= 25 ? high : []).push(s.market.priceIndex);
    }
    expect(shipments).toBeGreaterThan(80); // about twice a week
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(low.length && high.length).toBeTruthy();
    expect(mean(low)).toBeGreaterThan(mean(high)); // scarce slaves cost more
    // Asking prices follow the index.
    const o = s.market.slaves[0];
    s.market.priceIndex = 1.2;
    expect(askingPrice(s, o)).toBe(Math.max(5, Math.round((slavePrice(o.character, o.obedience!) * 1.2) / 5) * 5));
  });

  it('a slave costs exactly their price at their Obedience x the price index, the same value Manage Party shows once bought', () => {
    const s = start();
    s.gold = 1e6;
    s.market.priceIndex = 1;
    for (const o of [...s.market.slaves]) {
      const paid = askingPrice(s, o);
      expect(paid).toBe(Math.max(5, Math.round(slavePrice(o.character, o.obedience!) / 5) * 5));
      if (s.party.length < GUILD.maxRoster) {
        expect(buySlave(s, o.character.id)).toBeNull();
        const k = s.party.at(-1)!.contract;
        if (k?.type !== 'slave') throw new Error('not a slave');
        expect(k.obedience).toBe(o.obedience); // they keep the Obedience they were offered with
        expect(Math.round(slavePrice(s.party.at(-1)!, k.obedience) / 5) * 5).toBe(paid);
      }
    }
    // An offer saved with a different price still asks the slave's price.
    const o = s.market.slaves[0] ?? { character: s.party[s.party.length - 1], price: 1, obedience: 50 };
    expect(askingPrice(s, { ...o, price: 1 })).toBe(Math.max(5, Math.round(slavePrice(o.character, o.obedience!) / 5) * 5));
    // An offer without an Obedience (hand-edited) counts as 50.
    expect(askingPrice(s, { character: o.character, price: 1 })).toBe(Math.max(5, Math.round(slavePrice(o.character, 50) / 5) * 5));
  });

  it('price drops 0.5% per point of missing Obedience: half price at 0', () => {
    const c = createCharacter('P', '#3d7be0', 'sword_shield');
    expect(slavePrice(c, 100)).toBe(slaveValue(c));
    expect(slavePrice(c, 0)).toBe(slaveValue(c) / 2);
    expect(slavePrice(c, 60)).toBeCloseTo(slaveValue(c) * 0.8);
    // The market pays for a slave at their Obedience; a sold slave keeps it on the market.
    const s = start();
    s.market.priceIndex = 1;
    const slave = { ...s.guild.pool[0].character, contract: slaveContract('market', 100, 30) };
    s.party.push(slave);
    expect(marketBuyPrice(s, slave)).toBe(Math.round(Math.round(slavePrice(slave, 30) / 5) * 5 * 0.8));
    sellSlave(s, slave.id);
    expect(s.market.slaves.at(-1)).toMatchObject({ obedience: 30 });
    // Tax stays on the full value, whatever the Obedience.
    expect(slaveTax(slave)).toBe(Math.round(slaveValue(slave) * GUILD.slave.weeklyTaxShare));
  });

  it('there is no limit on prisoners; each has a wanted level and is turned in for its bounty', () => {
    const s = start();
    acceptQuest(s, s.guild.board.find((x) => canTakeQuest(s, x))!.id);
    s.quest!.days = 1;
    const foes = Array.from({ length: 10 }, (_, i) => makeEnemy('bandit', 5, makeRng(10 + i)));
    resolveQuest(s, 'victory', makeRng(3), [], foes);
    expect(s.prisoners).toHaveLength(10);
    for (const o of s.prisoners) {
      expect(o.wanted).toBeGreaterThanOrEqual(1);
      expect(o.wanted).toBeLessThanOrEqual(5);
      expect(o.price).toBe(bounty('bandit', o.wanted!));
    }
    const gold = s.gold;
    const p = s.prisoners.find((o) => o.wanted! < 3) ?? s.prisoners[0];
    expect(p.wanted).toBeLessThan(3);
    const stock = s.market.slaves.length;
    expect(turnInPrisoner(s, p.character.id)).toBe(p.price);
    expect(s.gold).toBe(gold + p.price);
    expect(s.prisoners).toHaveLength(9);
    // Below wanted level 3: off to prison, not to the market.
    expect(s.market.slaves).toHaveLength(stock);
  });

  it('only prisoners of wanted level 3 and up may be enslaved; those turned in go to the slave market', () => {
    const s = start();
    s.gold = 100000;
    const [a, b] = [s.guild.pool[0].character, s.guild.pool[1].character];
    s.prisoners.push({ character: a, price: bounty('bandit', 2), wanted: 2 }, { character: b, price: bounty('bandit', 3), wanted: 3 });
    expect(registerPrisoner(s, a.id)).toMatch(/wanted level 3 and up/);
    expect(canEnslave(s.prisoners[0])).toBe(false);
    expect(canEnslave(s.prisoners[1])).toBe(true);
    const stock = s.market.slaves.length;
    turnInPrisoner(s, b.id);
    expect(s.market.slaves).toHaveLength(stock + 1);
    expect(s.market.slaves.at(-1)).toMatchObject({ character: b, obedience: 0 });
    // A prisoner from an older save (no wanted level) may still be enslaved.
    expect(prisonerWanted({ character: a, price: 10 })).toBe(3);
  });

  it('the slave market buys your slaves for 80% of the current price', () => {
    const s = start();
    s.gold = 10000;
    expect(buySlave(s, s.market.slaves[0].character.id)).toBeNull();
    const slave = s.party.at(-1)!;
    const stock = s.market.slaves.length;
    const gold = s.gold;
    const pay = marketBuyPrice(s, slave);
    expect(GUILD.slave.sellBackShare).toBe(0.8);
    expect(sellSlave(s, slave.id)).toBe(pay);
    expect(s.gold).toBe(gold + pay);
    expect(s.market.slaves).toHaveLength(stock + 1);
  });

  it('prisoners can be registered as slaves for a fee: their price at Obedience 0 (half value) minus bounty', () => {
    const s = start();
    const c = s.guild.pool[0].character;
    const p = { character: c, price: bounty('bandit', 3), wanted: 3 };
    s.prisoners.push(p);
    const fee = registrationFee(p);
    // Enslaving (worth half its normal market value at Obedience 0) and turning in come to the same, give or take rounding.
    expect(Math.abs(slaveValue(c) / 2 - fee - p.price)).toBeLessThanOrEqual(2.5);
    s.gold = fee - 1;
    expect(registerPrisoner(s, c.id)).toMatch(/fee/);
    s.gold = fee;
    expect(registerPrisoner(s, c.id)).toBeNull();
    const k = s.party.at(-1)!.contract;
    expect(k).toMatchObject({ type: 'slave', price: fee, origin: 'prisoner' });
    expect(s.party.at(-1)!.relationship).toBe(slaveRelationship({})); // no personality given: average
    if (k?.type !== 'slave') throw new Error('not a slave');
    expect(k.obedience).toBe(0);
    expect(s.gold).toBe(0);
    // Enslaved, they start over: no skills, passives or Body points, every skill point free to spend.
    const slave = s.party.at(-1)!;
    expect(slave.skillIds).toEqual([]);
    expect(slave.passiveIds).toBeUndefined();
    expect(slave.body).toBeUndefined();
    expect(freePoints(slave)).toBe(skillPointsForLevel(slave.level));
  });

  it('a surrendered foe comes as a prisoner with no skills: an enemy fights with its own, which it leaves behind', () => {
    const s = start();
    const rng = makeRng(4);
    acceptQuest(s, s.guild.board.find((q) => canTakeQuest(s, q))!.id);
    s.quest!.days = 1;
    const foe = makeEnemy('bandit_chief', 10, rng);
    resolveQuest(s, 'victory', rng, [], [foe]);
    const p = s.prisoners.at(-1)!.character;
    expect(p.level).toBe(10);
    expect(p.skillIds).toEqual([]);
    expect(p.passiveIds).toBeUndefined();
    expect(freePoints(p)).toBe(skillPointsForLevel(10));
  });

  it('slaves are taxed every payday; one whose tax goes unpaid is seized for the market', () => {
    const s = start();
    s.day = 6; // tomorrow is payday
    const c = s.guild.pool[0].character;
    s.party.push({ ...c, contract: slaveContract('market', 100, 60) });
    const tax = slaveTax(c);
    expect(tax).toBe(Math.round(slaveValue(c) * GUILD.slave.weeklyTaxShare));
    expect(weeklyTaxes(s)).toBe(tax);
    s.gold = 10000;
    const stock = s.market.slaves.length;
    const msgs = advanceDay(s, makeRng(2));
    expect(msgs.join(' ')).toContain(`Slave property tax: ${tax} gold`);
    expect(s.party.some((m) => m.id === c.id)).toBe(true);
    // Broke on the next payday: the city takes the slave.
    for (let d = 0; d < 6; d++) advanceDay(s, makeRng(3 + d));
    s.gold = 0;
    // Keep the market at its minimum stock so the day's sales can't sell the seized slave straight away.
    s.market.slaves = s.market.slaves.slice(0, GUILD.market.stock[0] - 1);
    advanceDay(s, makeRng(10));
    expect(s.party.some((m) => m.id === c.id)).toBe(false);
    expect(s.market.slaves.some((o) => o.character.id === c.id)).toBe(true);
    expect(s.market.slaves.length).toBeGreaterThanOrEqual(Math.min(stock, GUILD.market.stock[0]));
  });

  it('forecastNight predicts the End Day bill and what goes unpaid', () => {
    const s = start();
    s.day = 6; // tomorrow is payday
    const k = s.guild.pool[0];
    const comp = joinParty(s, k, memberContract({ basePay: 70, lootPct: 0, termWeeks: 4 }, 0, 1));
    const slave = s.guild.pool[0].character;
    comp.relationship = 10;
    s.party.push({ ...slave, contract: slaveContract('market', 100, 60) });
    s.guild.pool = s.guild.pool.filter((a) => a.character.id !== slave.id);
    for (const c of s.party) s.schedule[c.id] = 'training';
    // Plenty of gold: everything is paid, nothing short.
    s.gold = 10000;
    let f = forecastNight(s);
    expect(f.payday).toBe(true);
    expect(f.upkeep).toBe(dailyUpkeep(s, 'city'));
    expect(f.wages).toBe(70); // a full week: hired on day 0
    expect(f.taxes).toBe(slaveTax(slave));
    expect(f.total).toBe(f.upkeep + f.wages + f.taxes);
    expect(f.shortfall).toBe(0);
    expect(f.unpaid).toEqual([]);
    expect(f.seized).toEqual([]);
    // Enough for food and lodging only: the contract member goes unpaid (and quits at relationship 10), the slave is seized.
    s.gold = f.upkeep;
    f = forecastNight(s);
    expect(f.unfed).toBe(false);
    expect(f.shortfall).toBe(f.wages + f.taxes);
    expect(f.unpaid.map((u) => [u.id, u.quits])).toEqual([[comp.id, true]]);
    expect(f.seized.map((x) => x.id)).toEqual([slave.id]);
    s.market.slaves = s.market.slaves.slice(0, GUILD.market.stock[0] - 1);
    endDay(s, makeRng(2));
    expect(s.party.some((m) => m.id === comp.id)).toBe(false);
    expect(s.party.some((m) => m.id === slave.id)).toBe(false);
    // Odd jobs come in before the bills.
    const t = start();
    t.schedule[t.mainId] = 'oddJobs';
    t.gold = 0;
    f = forecastNight(t);
    const jobs = oddJobsGold(mainCharacter(t).level);
    expect(f.income).toBe(jobs);
    expect(f.unfed).toBe(f.upkeep > jobs);
    expect(f.shortfall).toBe(Math.max(0, f.upkeep - jobs));
  });

  it('market slaves come with a bell curve of Obedience around 50 (the average of 3 rolls); captives start at 0', () => {
    const rng = makeRng(5);
    const rolls = Array.from({ length: 4000 }, () => marketObedience(rng));
    const share = (f: (v: number) => boolean) => rolls.filter(f).length / rolls.length;
    expect(Math.min(...rolls)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...rolls)).toBeLessThanOrEqual(100);
    expect(rolls.reduce((a, b) => a + b, 0) / rolls.length).toBeCloseTo(50, 0);
    expect(share((v) => v >= 33 && v <= 67)).toBeGreaterThan(0.6); // most in the middle third...
    expect(share((v) => v < 10 || v > 90)).toBeLessThan(0.04); // ...few at the extremes
    expect(share((v) => v < 25)).toBeGreaterThan(0.03); // but some too unruly to work
    expect(slaveContract('prisoner', 60).obedience).toBe(0);
    // Every market offer carries one.
    expect(start().market.slaves.every((o) => typeof o.obedience === 'number')).toBe(true);
  });

  it('battle stats drop 1% per 5 Morale below 100 and, for slaves, 1% per 4 Obedience below 100; all multiply', () => {
    const c = createCharacter('M', '#3d7be0', 'sword_shield');
    c.morale = 100;
    expect(combatPenalty(c)).toBe(0);
    c.morale = 50;
    expect(moralePenalty(c)).toBeCloseTo(0.1);
    c.morale = 52; // only full steps of 5 count
    expect(moralePenalty(c)).toBeCloseTo(0.09);
    c.morale = 50;
    c.health = 70; // injury -10%
    expect(combatPenalty(c)).toBeCloseTo(1 - 0.9 * 0.9);
    expect(obediencePenalty(c)).toBe(0); // not a slave
    const sk = { type: 'slave' as const, price: 1, origin: 'market' as const, obedience: 60 };
    c.contract = sk;
    c.relationship = 40;
    expect(obediencePenalty(c)).toBeCloseTo(0.1);
    sk.obedience = 58.75; // only full steps of 4 count
    expect(obediencePenalty(c)).toBeCloseTo(0.1);
    sk.obedience = 0;
    expect(obediencePenalty(c)).toBeCloseTo(0.25);
    sk.obedience = 60;
    expect(combatPenalty(c)).toBeCloseTo(1 - 0.9 * 0.9 * 0.9);
    const full = deriveStats(c);
    const unit = makeUnit(c, 'player', { x: 0, y: 0 });
    expect(unit.stats.pAtk).toBe(Math.round(full.pAtk * 0.9 * 0.9 * 0.9));
  });

  it('obedience moves 10% of the way toward the relationship a day, at least 0.25, never past it', () => {
    expect(driftObedience(50, 70)).toBe(52);
    expect(driftObedience(50, 30)).toBe(48);
    expect(driftObedience(50, 51)).toBe(50.25); // 10% would be 0.1: at least 0.25
    expect(driftObedience(50, 49)).toBe(49.75);
    expect(driftObedience(50, 50.5)).toBe(50.25);
    expect(driftObedience(50, 50.1)).toBe(50.1); // never past it: within a step, it settles there
    expect(driftObedience(50, 63)).toBe(51.25); // 1.3, in quarter points
    expect(driftObedience(60, 60)).toBe(60);
    expect(driftObedience(0, 100)).toBe(10);
    const s = start();
    s.gold = 10000;
    const a = s.guild.pool[0];
    a.character.level = 2; // slaves expect the stables
    s.market.slaves.push({ character: a.character, price: 10, obedience: 50 });
    expect(buySlave(s, a.character.id)).toBeNull();
    const slave = s.party.at(-1)!;
    if (slave.contract?.type !== 'slave') throw new Error('not a slave');
    neutralFood(s);
    const k = slave.contract;
    // Morale above lowMorale, so it doesn't move relationship; Training, so Day Off doesn't raise it.
    slave.morale = 60;
    s.schedule[slave.id] = 'training';
    expect(k.obedience).toBe(50);
    slave.relationship = 80;
    nightsAt(s, 'stables', 1, makeRng(1));
    expect(k.obedience).toBe(53);
    // Over time it settles at the relationship.
    for (let i = 0; i < 60; i++) nightsAt(s, 'stables', 1, makeRng(1));
    expect(k.obedience).toBe(80);
    expect(slave.relationship).toBe(80);
  });

  it('slaves below 25 Obedience can\'t do Odd Jobs or the Marketplace; their schedule waits for them', () => {
    const s = start();
    const slave = { ...s.guild.pool[0].character, contract: slaveContract('market', 100, 24.75) };
    s.party.push(slave);
    s.schedule[slave.id] = 'oddJobs';
    expect(canDoActivity(slave, 'oddJobs')).toBe(false);
    expect(canDoActivity(slave, 'marketplace')).toBe(false);
    expect(canDoActivity(slave, 'training')).toBe(true);
    expect(activityOf(s, slave)).toBe(defaultActivity(slave));
    expect(s.schedule[slave.id]).toBe('oddJobs');
    slave.contract.obedience = 25;
    expect(activityOf(s, slave)).toBe('oddJobs');
    expect(canDoActivity(slave, 'marketplace')).toBe(true);
    // Not slaves: no Obedience needed.
    expect(canDoActivity(mainCharacter(s), 'oddJobs')).toBe(true);
  });

  it('new slaves start between 40 and 60 relationship by personality; signing a contract raises it to 25', () => {
    expect(GUILD.slave.startingRelationship).toEqual([40, 60]);
    expect(slaveRelationship({}, 0.8)).toBe(60); // the most modest
    expect(slaveRelationship({}, 1.25)).toBe(40); // the greediest
    expect(slaveRelationship({}, 1.03)).toBe(50);
    expect(slaveRelationship({}, 0.1)).toBe(60);
    expect(slaveRelationship({}, 5)).toBe(40);
    expect(slaveRelationship({ relationship: 7 }, 0.8)).toBe(7); // one they already have is kept
    // Market slaves come with a personality, keep it (and so does a save), and take it back to the market.
    const s = start();
    s.gold = 100000;
    const offer = s.market.slaves[0];
    expect(offer.greed).toBeGreaterThanOrEqual(0.8);
    expect(offer.greed).toBeLessThanOrEqual(1.25);
    offer.greed = 0.8;
    const saved = parseSave(serializeSave(s));
    if (!saved.ok) throw new Error(saved.error);
    expect(saved.state.market.slaves[0].greed).toBe(0.8);
    const id = offer.character.id;
    expect(buySlave(s, id)).toBeNull();
    const slave = s.party.at(-1)!;
    expect(slave.relationship).toBe(60);
    expect(slave.contract).toMatchObject({ greed: 0.8 });
    const again = parseSave(serializeSave(s));
    if (!again.ok) throw new Error(again.error);
    expect(again.state.party.at(-1)!.contract).toEqual(slave.contract);
    sellSlave(s, id);
    expect(s.market.slaves.find((o) => o.character.id === id)!.greed).toBe(0.8);
    // Contracts: up to 25, never down to it.
    expect(GUILD.contract.startingRelationship).toBe(25);
    const [a, b] = s.guild.pool;
    delete a.character.relationship;
    b.character.relationship = 40;
    expect(joinParty(s, a, memberContract(openingTerms(1, 1), s.day, 1)).relationship).toBe(25);
    expect(joinParty(s, b, memberContract(openingTerms(1, 1), s.day, 1)).relationship).toBe(40);
  });

  it('work and fighting wear a slave\'s Obedience down, on top of the daily drift', () => {
    expect(GUILD.slave).toMatchObject({ obediencePerFight: 1, obediencePerWorkDay: 0.5 });
    expect(obedienceAfterDay(50, 50, false)).toBe(50);
    expect(obedienceAfterDay(50, 50, true)).toBe(49.75); // -0.5, then +0.25 back toward 50
    expect(obedienceAfterDay(50, 70, true)).toBe(51.5); // 49.5, then +2.05 in quarter points
    expect(obedienceAfterDay(0, 0, true)).toBe(0);
    const s = start();
    s.gold = 100000;
    const slave = { ...s.guild.pool[0].character, relationship: 50, morale: 60, traits: [], contract: slaveContract('market', 100, 50) };
    s.party.push(slave);
    neutralFood(s);
    for (const [act, after] of [['oddJobs', 49.75], ['marketplace', 49.75], ['training', 50], ['dayOff', 50]] as const) {
      slave.contract.obedience = 50;
      slave.morale = 60;
      s.schedule[slave.id] = act;
      expect(worksToday(s, slave)).toBe(act === 'oddJobs' || act === 'marketplace');
      nightsAt(s, 'stables', 1, makeRng(1));
      expect(slave.contract.obedience, act).toBe(after);
    }
    // A day's work that takes them below 25 says so once, at the end of the day.
    slave.contract.obedience = 25;
    slave.relationship = 25;
    slave.morale = 60;
    s.schedule[slave.id] = 'oddJobs';
    const logged = s.log.length;
    nightsAt(s, 'stables', 1, makeRng(1));
    expect(slave.contract.obedience).toBe(24.75);
    expect(s.log.slice(logged).filter((n) => /too unruly/.test(n.text))).toHaveLength(1);
    // A quest's battle, won or lost: 1 for each slave who went (nobody else), never below 0.
    slave.relationship = 50;
    toggleLineup(s, slave.id);
    for (const [outcome, from, to] of [['victory', 50, 49], ['defeat', 25, 24], ['defeat', 0.5, 0]] as const) {
      slave.contract.obedience = from;
      slave.morale = 90;
      s.quest = { ...s.guild.board[0], days: 1 };
      const lines = resolveQuest(s, outcome, makeRng(1));
      expect(slave.contract.obedience).toBe(to);
      expect(lines.filter((l) => l.startsWith('Obedience -1 for fighting'))).toHaveLength(1);
      expect(lines.some((l) => /too unruly/.test(l))).toBe(from === 25);
      // The quest took the day: no work on top.
      s.schedule[slave.id] = 'oddJobs';
      expect(worksToday(s, slave)).toBe(false);
    }
    expect(fightObedience([mainCharacter(s)])).toEqual([]);
  });

  it('slaves have a relationship that moves like a contract member\'s (quests; not high Morale)', () => {
    const s = start();
    s.gold = 10000;
    const a = s.guild.pool[0];
    a.character.level = 8; // slaves expect the stables, whatever their level: an inn pleases them
    s.market.slaves.push({ character: a.character, price: 10 });
    buySlave(s, a.character.id);
    const slave = s.party.at(-1)!;
    if (slave.contract?.type !== 'slave') throw new Error('not a slave');
    neutralFood(s);
    s.schedule[slave.id] = 'training';
    slave.morale = 60;
    const rel = slave.relationship ?? 0;
    nightsAt(s, 'standard', 1, makeRng(1));
    expect(slave.morale).toBe(60 + GUILD.lodging.moraleAbovePerStep); // an inn is better than the stables they expect
    expect(slave.relationship).toBe(rel);
    slave.morale = 100;
    nightsAt(s, 'standard', 1, makeRng(1));
    expect(slave.relationship).toBe(rel); // high Morale doesn't warm them
    toggleLineup(s, slave.id);
    acceptQuest(s, s.guild.board.find((x) => canTakeQuest(s, x))!.id);
    s.quest!.days = 1;
    resolveQuest(s, 'victory', makeRng(1));
    expect(GUILD.contract.relationshipPerQuest).toBe(3);
    expect(slave.relationship).toBe(rel + GUILD.contract.relationshipPerQuest);
  });

  it('the main character is the Protagonist: 1.5x injury recovery and 1.5x Morale gains', () => {
    expect(TRAITS.protagonist).toMatchObject({ healthRecovery: 1.5, moraleGain: 1.5 });
    const s = start();
    const main = mainCharacter(s);
    expect(main.traits).toEqual(['protagonist']);
    const c = contractMember(s);
    if (c.contract?.type !== 'contract') throw new Error('not a contract member');
    c.contract.endDay = 100;
    // A member with no traits of their own to compare with.
    delete c.traits;
    delete c.hiddenTraits;
    s.gold = 1000;
    for (const m of [main, c]) {
      m.health = 50;
      m.morale = 50;
      s.schedule[m.id] = 'dayOff';
    }
    neutralFood(s);
    nightsAt(s, 'standard', 1, makeRng(1)); // an inn, as adventurers expect: lodging doesn't move Morale
    expect(main.health).toBe(Math.round(50 + 1.5 * GUILD.condition.healthPerDay));
    expect(c.health).toBe(50 + GUILD.condition.healthPerDay);
    expect(main.morale).toBe(Math.round(50 + 1.5 * GUILD.schedule.dayOffMorale));
    expect(c.morale).toBe(50 + GUILD.schedule.dayOffMorale);
    // Losses aren't multiplied.
    const before = main.morale!;
    acceptQuest(s, s.guild.board.find((x) => canTakeQuest(s, x))!.id);
    s.quest!.days = 1;
    resolveQuest(s, 'victory', makeRng(3), [], [], undefined, 4);
    expect(main.morale).toBe(before - 4 * GUILD.condition.moralePerTurn);
    // Saves keep it, and a main character without it doesn't load.
    const r = parseSave(serializeSave(s));
    if (!r.ok) throw new Error(r.error);
    expect(r.state.party.find((m) => m.id === s.mainId)!.traits).toEqual(['protagonist']);
    expect(r.state.party.find((m) => m.id === c.id)!.traits).toBeUndefined();
    delete main.traits;
    const bad = parseSave(serializeSave(s));
    expect(!bad.ok && bad.error).toMatch(/protagonist/);
  });

  it('the main character can be benched to recover while the others go on quests', () => {
    const s = start();
    const main = mainCharacter(s);
    const c = contractMember(s);
    if (c.contract?.type === 'contract') c.contract.endDay = 100;
    expect(toggleLineup(s, c.id)).toBeNull();
    expect(toggleLineup(s, s.mainId)).toBeNull();
    expect(lineupMembers(s).map((m) => m.id)).toEqual([c.id]);
    main.health = 40;
    s.schedule[main.id] = 'recover';
    // Food and lodging as expected, so staying home doesn't move Morale either way.
    neutralFood(s);
    setLodging(s, main.id, 'standard');
    s.gold = 1000;
    acceptQuest(s, s.guild.board.find((x) => canTakeQuest(s, x))!.id);
    s.quest!.days = 2;
    s.quest!.place = 'fallowCross';
    expect(departBlock(s)).toBeNull();
    const before = moraleOf(main);
    const xp = main.xp;
    goOnQuest(s, 'victory');
    // The main character stayed home: no quest Morale loss or XP, and the night on the road was spent recovering.
    expect(moraleOf(main)).toBeGreaterThanOrEqual(before);
    expect(main.xp).toBe(xp);
    expect(healthOf(main)).toBeGreaterThan(40);
    expect(s.questMembers).toEqual([c.id]);
    // The lineup stays as it was: the main character is still benched.
    expect(lineupMembers(s).map((m) => m.id)).toEqual([c.id]);
  });

  it('a party cannot set out with nobody in the lineup', () => {
    const s = start();
    toggleLineup(s, s.mainId);
    acceptQuest(s, s.guild.board.find((x) => canTakeQuest(s, x))!.id);
    expect(departBlock(s)).toMatch(/No adventurers in the lineup/);
    expect(toggleLineup(s, s.mainId)).toBeNull();
    expect(departBlock(s)).toBeNull();
  });

  it('unscheduled members take a Day Off unless Health would take longer to heal than Morale to fill', () => {
    const s = start();
    const c = contractMember(s);
    const H = GUILD.condition.healthPerDay;
    const M = GUILD.schedule.dayOffMorale;
    c.health = 100;
    c.morale = 50;
    expect(defaultActivity(c)).toBe('dayOff');
    expect(activityOf(s, c)).toBe('dayOff');
    // Health 3 days from full, Morale 2 days: Recover.
    c.health = 100 - 3 * H;
    c.morale = 100 - 2 * M;
    expect(defaultActivity(c)).toBe('recover');
    // Morale further off than Health: Day Off, even though they're injured.
    c.morale = 100 - 4 * M;
    expect(defaultActivity(c)).toBe('dayOff');
    s.schedule[c.id] = 'training';
    expect(activityOf(s, c)).toBe('training');
  });

  it('on a multi-day quest, members at home pay for and feel their city lodging; the questers camp on their supplies', () => {
    const s = start();
    const home = contractMember(s);
    if (!isContractMember(home)) throw new Error('not a contract member');
    Object.assign(home.contract, { endDay: 100 });
    home.relationship = 50;
    home.level = 7; // expects an inn
    home.morale = 60;
    s.schedule[home.id] = 'training';
    neutralFood(s);
    setLodging(s, s.mainId, 'luxury');
    setLodging(s, home.id, 'stables');
    s.gold = 1000;
    // The main character is on the road: no gold for their food (they eat supplies), only for the member at home.
    const food = foodCost(s, 'road', [s.mainId]);
    expect(food).toBeLessThan(foodCost(s));
    expect(lodgingCost(s, 'road', [s.mainId])).toBe(GUILD.lodging.stablesPerPerson);
    advanceDay(s, makeRng(1), 'road', [s.mainId]);
    expect(s.gold).toBe(1000 - food - GUILD.lodging.stablesPerPerson);
    expect(home.morale).toBe(60 - GUILD.lodging.moraleBelowPerStep);
  });

  it('camping together with everyone fed raises contract members\' and slaves\' relationship; not alone, hungry or at an inn', () => {
    const s = start();
    const c = contractMember(s);
    if (!isContractMember(c)) throw new Error('not a contract member');
    Object.assign(c.contract, { endDay: 100 });
    c.traits = [];
    c.relationship = 50;
    c.morale = 100; // stays above lowMorale throughout
    s.gold = 1000;
    const R = GUILD.travel.campRelationship;
    expect(R).toBe(1);
    const both = [s.mainId, c.id];
    s.pack = { supplies: 10 };
    const log = advanceDay(s, makeRng(1), 'road', both);
    expect(c.relationship).toBe(50 + R);
    expect(log.some((t) => t.includes(`Camped together, everyone fed: ${c.name} +${R} relationship`))).toBe(true);
    // Someone goes hungry: nobody gains.
    s.pack = { supplies: 1 };
    advanceDay(s, makeRng(1), 'road', both);
    expect(c.relationship).toBe(50 + R);
    // Camping alone, or a night at a settlement's inn: none either.
    s.pack = { supplies: 10 };
    advanceDay(s, makeRng(1), 'road', [c.id]);
    expect(c.relationship).toBe(50 + R);
    advanceDay(s, makeRng(1), 'road', both, { inn: true });
    expect(c.relationship).toBe(50 + R);
  });

  it('when the party can\'t pay for food and lodging, nothing is paid: everyone in the city goes without food and sleeps outside', () => {
    const s = start();
    const c = contractMember(s);
    if (!isContractMember(c)) throw new Error('not a contract member');
    Object.assign(c.contract, { endDay: 100 });
    c.traits = [];
    c.relationship = 50;
    c.morale = 80;
    s.schedule[c.id] = 'training';
    s.schedule[s.mainId] = 'training';
    neutralFood(s);
    s.gold = 1;
    expect(forecastNight(s).unfed).toBe(true);
    const morale = foodMorale(c, 'none') + lodgingMorale(c, 'outside');
    expect(morale).toBe(-2 * GUILD.food.moraleBelowPerStep - 2 * GUILD.lodging.moraleBelowPerStep);
    const log = endDay(s, makeRng(1));
    expect(s.gold).toBe(1);
    expect(c.morale).toBe(80 + morale);
    expect(c.relationship).toBe(50); // no longer costs relationship directly
    expect(log.some((t) => t.includes('everyone in the city goes without food and sleeps outside'))).toBe(true);
    // What they were set to is kept for the next night.
    expect(lodgingOf(s, c)).toBe(GUILD.lodging.adventurerDefault);
    expect(s.food[c.id]).toBe(foodOfQuality(expectedQuality(c)));
  });

  it('No Food and No Lodging: free, a step below poor food and the stables', () => {
    const s = start();
    const main = mainCharacter(s);
    expect([foodQuality('none'), foodQuality('poor'), LODGING_QUALITY.outside, LODGING_QUALITY.stables]).toEqual([-1, 0, -1, 0]);
    expect(GUILD.food.none.name).toBe('No Food');
    s.food[s.mainId] = 'none';
    expect(setLodging(s, s.mainId, 'outside')).toBeNull();
    expect(memberFoodCost(s, main)).toBe(0);
    expect(lodgingPrice('outside')).toBe(0);
    s.schedule[s.mainId] = 'training';
    main.morale = 60;
    s.gold = 1000;
    const bill = dailyUpkeep(s, 'city');
    endDay(s, makeRng(1));
    expect(s.gold).toBe(1000 - bill);
    expect(main.morale).toBe(60 + foodMorale(main, 'none') + lodgingMorale(main, 'outside'));
    expect(foodMorale(main, 'none')).toBe(foodMorale(main, 'poor') - GUILD.food.moraleBelowPerStep);
    expect(lodgingMorale(main, 'outside')).toBe(lodgingMorale(main, 'stables') - GUILD.lodging.moraleBelowPerStep);
    // Saves keep both.
    const r = parseSave(serializeSave(s));
    if (!r.ok) throw new Error(r.error);
    expect([r.state.food[s.mainId], r.state.lodging[s.mainId]]).toEqual(['none', 'outside']);
  });

  it('a failed quest costs relationship: 1, plus up to 2 more the further short it fell', () => {
    expect([failedQuestRelationship(0.01), failedQuestRelationship(0.5), failedQuestRelationship(1)]).toEqual([1, 2, 3]);
    const s = start();
    const c = contractMember(s);
    if (!isContractMember(c)) throw new Error('not a contract member');
    Object.assign(c.contract, { endDay: 100 });
    c.traits = [];
    c.relationship = 50;
    toggleLineup(s, c.id);
    acceptQuest(s, s.guild.board.find((x) => canTakeQuest(s, x))!.id);
    s.quest!.days = 1;
    resolveQuest(s, 'defeat', makeRng(1));
    expect(c.relationship).toBe(50 - failedQuestRelationship(1));
  });

  it('a set schedule stays, except Recover goes back to Day Off once Health is full', () => {
    const s = start();
    const c = contractMember(s);
    s.gold = 10000;
    c.health = 100 - GUILD.condition.healthPerDay * GUILD.schedule.recoverMultiplier;
    c.morale = 100;
    s.schedule[c.id] = 'recover';
    advanceDay(s, makeRng(1));
    expect(healthOf(c)).toBe(100);
    expect(s.schedule[c.id]).toBe('dayOff');
    // Other choices are kept whatever Health and Morale do.
    s.schedule[c.id] = 'training';
    c.health = 10;
    advanceDay(s, makeRng(1));
    expect(s.schedule[c.id]).toBe('training');
  });

  it('moving a member reorders the party but not the lineup', () => {
    const s = start();
    const a = contractMember(s);
    const b = contractMember(s);
    for (const m of [a, b]) if (m.contract?.type === 'contract') m.contract.endDay = 100;
    toggleLineup(s, a.id);
    toggleLineup(s, b.id);
    expect(lineupMembers(s).map((m) => m.id)).toEqual([s.mainId, a.id, b.id]);
    moveMember(s, b.id, 0);
    expect(s.party.map((m) => m.id)).toEqual([b.id, s.mainId, a.id]);
    expect(lineupMembers(s).map((m) => m.id)).toEqual([s.mainId, a.id, b.id]);
    moveMember(s, b.id, 99);
    expect(s.party.map((m) => m.id)).toEqual([s.mainId, a.id, b.id]);
  });

  it('dragging members into lineup slots places, swaps, replaces and benches them', () => {
    const s = start();
    const a = contractMember(s);
    const b = contractMember(s);
    for (const m of [a, b]) if (m.contract?.type === 'contract') m.contract.endDay = 100;
    // An empty slot past the end appends.
    expect(setLineupSlot(s, a.id, 4)).toBeNull();
    expect(s.lineup).toEqual([s.mainId, a.id]);
    // A benched member dropped on a filled slot takes it; the holder is benched.
    expect(setLineupSlot(s, b.id, 0)).toBeNull();
    expect(s.lineup).toEqual([b.id, a.id]);
    // A lineup member dropped on another filled slot swaps with it.
    expect(setLineupSlot(s, a.id, 0)).toBeNull();
    expect(lineupMembers(s).map((m) => m.id)).toEqual([a.id, b.id]);
    benchMember(s, a.id);
    expect(s.lineup).toEqual([b.id]);
    // Lapsed contracts can't be placed.
    if (a.contract?.type === 'contract') a.contract.endDay = s.day;
    expect(setLineupSlot(s, a.id, 1)).toMatch(/run out/);
  });

  it('releasing a contract member early pays half the rest of the term, at most a week', () => {
    const s = start();
    const c = contractMember(s);
    if (!isContractMember(c)) throw new Error('not a contract member');
    const weekly = offerValue(c.contract, s.rank);
    const r5 = (v: number) => Math.max(0, Math.round(v / 5) * 5);
    c.contract.endDay = s.day + 56;
    expect(releaseCost(c, s.day, s.rank)).toBe(r5(weekly));
    c.contract.endDay = s.day + 7;
    expect(releaseCost(c, s.day, s.rank)).toBe(r5(weekly / 2));
    c.contract.endDay = s.day;
    expect(releaseCost(c, s.day, s.rank)).toBe(0);
    c.contract.endDay = s.day + 28;
    const cost = releaseCost(c, s.day, s.rank);
    s.gold = cost - 1;
    expect(releaseContractMember(s, c.id)).toMatch(/Not enough gold/);
    s.gold = cost;
    const renown = s.renown;
    expect(releaseContractMember(s, c.id)).toBeNull();
    expect(s.gold).toBe(0);
    expect(s.renown).toBe(renown);
    expect(s.party.some((m) => m.id === c.id)).toBe(false);
  });

  it('renewing midweek carries the old wages over to the next payday, with the new pay from the renewal day', () => {
    const s = start();
    const c = contractMember(s);
    if (!isContractMember(c)) throw new Error('not a contract member');
    Object.assign(c.contract, { basePay: 70, startDay: 0, endDay: 12 });
    s.day = 10;
    s.gold = 1000;
    const rel = c.relationship;
    renewContract(s, c.id, { basePay: 140, lootPct: 5, termWeeks: 4 });
    expect(s.gold).toBe(1000); // nothing paid now
    expect(c.contract).toMatchObject({ basePay: 140, startDay: 10, endDay: 38, carriedWages: 30 }); // days 8-10 at 70 a week
    expect(wagesBetween(c, 7, 14)).toBe(80); // days 11-14 at 140 a week
    expect(c.relationship).toBe(rel);
    expect(weeklyWages(s)).toBe(110);
    expect(proratedWages(c, s.day)).toBe(30); // what releasing them now would pay
    // Renewing again before payday keeps what's owed under both earlier terms.
    s.day = 12;
    renewContract(s, c.id, { basePay: 70, lootPct: 5, termWeeks: 4 });
    expect(c.contract.carriedWages).toBe(70); // 30 + days 11-12 at 140
    expect(weeklyWages(s)).toBe(90); // + days 13-14 at 70
    expect(forecastNight(s).wages).toBe(0); // not payday yet
    s.day = 13;
    expect(forecastNight(s).wages).toBe(90);
    endDay(s, makeRng(1));
    expect(s.log.some((n) => n.text.includes('Payday: 90 gold in wages'))).toBe(true);
    expect(c.contract.carriedWages).toBeUndefined();
  });

  it('from the road, Arch City still works, but hiring and buying slaves need the leader there, and drinks the questers', () => {
    const s = start();
    s.gold = 100000;
    const other = contractMember(s);
    // The leader stays home while another member is out: taking people on is fine.
    s.travel = { at: CITY_NODE, members: [other.id] };
    expect(leaderAwayBlock(s)).toBeNull();
    // The leader goes out on the road: no hiring and no buying slaves until they're back.
    s.travel = { at: CITY_NODE, members: [s.mainId] };
    expect(leaderAwayBlock(s)).toMatch(/out on the road/);
    expect(buySlave(s, s.market.slaves[0].character.id)).toMatch(/out on the road/);
    expect(recruitBlock(s, s.guild.pool[0].character.id)).toMatch(/out on the road/);
    // Selling still works, and so does the rest of the city.
    expect(buyResidence(s, 'outer')).toBeNull();
    // A round of drinks after a quest: only for those who went and are in the city.
    s.lastQuestDay = s.day;
    s.questMembers = [s.mainId, other.id];
    expect(drinkers(s).map((c) => c.id)).toEqual([other.id]);
    // The church can't heal someone out on the road.
    mainCharacter(s).health = 50;
    expect(healBlock(s, 'church', mainCharacter(s))).toMatch(/out on the road/);
    delete s.travel;
    expect(leaderAwayBlock(s)).toBeNull();
    expect(drinkers(s)).toHaveLength(2);
    expect(healBlock(s, 'church', mainCharacter(s))).toBeNull();
  });

  it('End Day on the road is the same as in the city: food, lodging and payday are paid that night', () => {
    const s = start();
    const c = contractMember(s);
    if (!isContractMember(c)) throw new Error('not a contract member');
    Object.assign(c.contract, { basePay: 70, startDay: 0, endDay: 60 });
    const slave = s.guild.pool[0].character;
    s.party.push({ ...slave, contract: slaveContract('market', 100, 60) });
    s.guild.pool = s.guild.pool.filter((a) => a.character.id !== slave.id);
    s.day = 5;
    s.gold = 10000;
    // The main character is out on the road: they camp for free, everyone else lodges in the city as usual.
    s.travel = { at: CITY_NODE, members: [s.mainId] };
    expect(tonight(s)).toEqual({ night: 'road', away: [s.mainId] });
    const upkeep = dailyUpkeep(s, 'road', [s.mainId]);
    expect(upkeep).toBeLessThan(dailyUpkeep(s, 'city'));
    // Two nights, into payday (day 7): each is charged on the spot, exactly as forecast.
    for (let i = 0; i < 2; i++) {
      const f = forecastNight(s);
      expect(f.upkeep).toBe(upkeep);
      const before = s.gold;
      endDay(s, makeRng(i));
      expect(before + f.income - s.gold).toBe(f.total);
    }
    expect(s.day).toBe(7);
    expect(s.log.some((n) => n.text.includes('Payday: 70 gold in wages'))).toBe(true);
    expect(s.log.some((n) => n.text.includes(`Slave property tax: ${slaveTax(slave)} gold`))).toBe(true);
    // Nothing is left owing once the party is home.
    delete s.travel;
    expect(forecastNight(s).total).toBe(dailyUpkeep(s, 'city'));
  });

  it('can\'t pay on the road: the usual consequences, that night (unpaid wages, seized slaves)', () => {
    const s = start();
    const c = contractMember(s);
    if (!isContractMember(c)) throw new Error('not a contract member');
    Object.assign(c.contract, { basePay: 70, startDay: 0, endDay: 60 });
    c.relationship = 10;
    const slave = s.guild.pool[0].character;
    s.party.push({ ...slave, contract: slaveContract('market', 100, 60) });
    s.guild.pool = s.guild.pool.filter((a) => a.character.id !== slave.id);
    s.day = 6;
    s.travel = { at: CITY_NODE, members: [s.mainId] };
    s.gold = dailyUpkeep(s, 'road', [s.mainId]);
    const f = forecastNight(s);
    expect(f.unpaid.map((u) => [u.id, u.quits])).toEqual([[c.id, true]]);
    expect(f.seized.map((x) => x.id)).toEqual([slave.id]);
    s.market.slaves = s.market.slaves.slice(0, GUILD.market.stock[0] - 1);
    endDay(s, makeRng(5));
    expect(s.party.some((m) => m.id === c.id)).toBe(false);
    expect(s.party.some((m) => m.id === slave.id)).toBe(false);
  });

  it('contracts lapse at End Day, in the city or on the road, with their final wages in the bill', () => {
    const s = start();
    const c = contractMember(s, 4);
    if (!isContractMember(c)) throw new Error('not a contract member');
    Object.assign(c.contract, { basePay: 70, startDay: 0, endDay: 15 });
    s.day = 18; // grace ends on day 18: the contract lapses as day 19 begins
    // Out on the road too: the term since payday (day 14) ran to day 15, a day of wages.
    s.travel = { at: CITY_NODE, members: [s.mainId] };
    let f = forecastNight(s);
    expect(f.lapses).toEqual([{ id: c.id, name: c.name, owed: 10 }]);
    expect(f.total).toBe(dailyUpkeep(s, 'road', [s.mainId]) + 10);
    s.gold = f.total;
    endDay(s, makeRng(2));
    expect(s.party.some((m) => m.id === c.id)).toBe(false);
    expect(s.gold).toBe(0);
    expect(s.log.some((n) => n.text.includes(`${c.name} left the party: their contract was not renewed. Final wages: 10 gold.`))).toBe(true);
    // Can't pay the final wages: they leave without them, and it costs renown.
    const t = start();
    const d = contractMember(t, 4);
    if (!isContractMember(d)) throw new Error('not a contract member');
    Object.assign(d.contract, { basePay: 70, startDay: 0, endDay: 15 });
    t.day = 18;
    t.renown = 100;
    t.gold = dailyUpkeep(t, 'city');
    f = forecastNight(t);
    expect(f.unpaidFinal).toEqual([{ id: d.id, name: d.name, owed: 10, renown: quitRenown(d) }]);
    expect(f.shortfall).toBe(10);
    endDay(t, makeRng(3));
    expect(t.party.some((m) => m.id === d.id)).toBe(false);
    expect(t.renown).toBe(100 - quitRenown(d));
  });

  it('releasing a contract member also pays the wages earned since payday, by the day', () => {
    const s = start();
    const c = contractMember(s);
    if (!isContractMember(c)) throw new Error('not a contract member');
    c.contract.basePay = 70;
    c.contract.startDay = 0;
    c.contract.endDay = 60;
    s.day = 10; // payday was day 7
    expect(proratedWages(c, s.day)).toBe(30);
    s.day = 14; // paid today
    expect(proratedWages(c, s.day)).toBe(0);
    c.contract.endDay = 16;
    s.day = 19; // term ended on day 16: only days 14-16 are owed
    expect(proratedWages(c, s.day)).toBe(20);
    expect(releaseCost(c, s.day, s.rank)).toBe(0);
    s.gold = 25;
    expect(releaseContractMember(s, c.id)).toBeNull();
    expect(s.gold).toBe(5);
  });

  it('members who quit cost no gold but lose renown by their level', () => {
    const s = start();
    const c = contractMember(s, 4);
    s.renown = 100;
    s.gold = 500;
    c.morale = 0;
    const msgs = moraleDepartures(s);
    expect(s.party.some((m) => m.id === c.id)).toBe(false);
    expect(s.gold).toBe(500);
    expect(s.renown).toBe(100 - quitRenown(c));
    expect(quitRenown(c)).toBe(GUILD.ranks.quitRenownPerLevel * 4);
    expect(msgs[0]).toMatch(/Renown -/);
  });

  it('contract members at 0 relationship quit at the end of the day, whatever brought them there', () => {
    const s = start();
    const c = contractMember(s, 4);
    s.renown = 100;
    if (c.contract?.type !== 'contract') throw new Error('expected a contract member');
    c.relationship = 0;
    c.morale = 60; // no overnight relationship loss from low Morale
    expect(s.party.some((m) => m.id === c.id)).toBe(true); // nothing happens until the day ends
    advanceDays(s, 1, makeRng(1));
    expect(s.party.some((m) => m.id === c.id)).toBe(false);
    expect(s.renown).toBe(100 - quitRenown(c));
    expect(s.log.some((n) => n.text.includes(`${c.name} has had enough of the party (relationship 0)`))).toBe(true);
    expect(relationshipDepartures(s)).toEqual([]);
  });
});

describe('quick battle (demo)', () => {
  it('the party fights at a chosen level (1 to 10); results only count, they don\'t level anyone up', () => {
    const d = newDemo();
    d.party.push(createCharacter('A'));
    setDemoLevel(d, 7);
    expect(d.party[0]).toMatchObject({ level: 7, xp: 0 });
    resolveDemoBattle(d, 'defeat');
    resolveDemoBattle(d, 'victory');
    expect(d).toMatchObject({ victories: 1, defeats: 1, level: 7 });
    expect(d.party[0].level).toBe(7);
    setDemoLevel(d, 99);
    expect(d.level).toBe(DEMO_LEVELS.max);
    setDemoLevel(d, 0);
    expect(d.level).toBe(DEMO_LEVELS.min);
  });

  it('lowering the level unlearns skills above it and refunds points past the new total', () => {
    const d = newDemo();
    const c = createCharacter('A');
    d.party.push(c);
    setDemoLevel(d, 7);
    c.skillIds = ['heal', 'cleanse', 'firestorm', 'smite']; // Firestorm needs level 6, Smite level 5
    c.body = { health: 2 };
    setDemoLevel(d, 3); // 4 points: Firestorm and Smite go, Heal + Cleanse + 2 Body fit
    expect(c.skillIds).toEqual(['heal', 'cleanse']);
    expect(c.body).toEqual({ health: 1 }); // Body capped at level / 3 rounded up = 1
  });

  it('the Enemies slider follows the party size: 1x per Adventurer, 1x to 4x', () => {
    const d = newDemo();
    expect(autoMultiplier(d)).toBe(1);
    for (let i = 1; i <= 4; i++) {
      d.party.push(createCharacter(`A${i}`));
      partyChanged(d);
      expect(d.mobMultiplier).toBe(i);
    }
    d.mobMultiplier = 5; // moved by hand...
    d.party.pop();
    partyChanged(d); // ...until the party changes again
    expect(d.mobMultiplier).toBe(3);
  });

  it('1x on the Enemies slider is a quarter of a typical group for the level: a full party at 4x meets one', () => {
    const d = newDemo();
    setDemoLevel(d, 6);
    d.mobMultiplier = 4;
    const full = demoMix(d, makeRng(3), 24);
    d.mobMultiplier = 1;
    const quarter = demoMix(d, makeRng(3), 24);
    const n = (m: Record<string, number>) => Object.values(m).reduce((a, b) => a + b, 0);
    expect(n(quarter)).toBeLessThanOrEqual(n(full));
    expect(Object.keys(quarter)).toEqual(Object.keys(full)); // the same group, fewer of them
    expect(n(demoMix({ ...d, mobMultiplier: 5 }, makeRng(3), 3))).toBeLessThanOrEqual(3); // at most the cap
  });
});

describe('negotiation patience and hall gear', () => {
  it('a candidate has 1 more patience per 30 relationship', async () => {
    const { maxPatience } = await import('../src/game/contracts');
    const base = GUILD.contract.patience;
    expect(maxPatience(0)).toBe(base);
    expect(maxPatience(29)).toBe(base);
    expect(maxPatience(30)).toBe(base + 1);
    expect(maxPatience(95)).toBe(base + 3);
  });

  it('candidates want renown: refuse below a quarter of their rank threshold, ask a premium up to it', async () => {
    const { renownWanted, renownRequired, renownPremium, hirePatience, contractDemand } = await import('../src/game/contracts');
    // D-rank adventurers join anyone.
    expect(renownWanted(3)).toBe(0);
    expect(renownPremium(3, 0)).toBe(0);
    // A B-rank adventurer (level 11) wants the B threshold; below a quarter of it, no.
    const want = GUILD.ranks.renown.B;
    const need = renownRequired(11);
    expect(renownWanted(11)).toBe(want);
    expect(need).toBe(Math.round(want * GUILD.hiring.hardShare / 5) * 5);
    expect(renownPremium(11, need - 1)).toBeNull();
    expect(renownPremium(11, need)).toBeCloseTo(GUILD.hiring.maxPremium);
    expect(renownPremium(11, (need + want) / 2)).toBeCloseTo(GUILD.hiring.maxPremium / 2);
    expect(renownPremium(11, want)).toBe(0);
    expect(renownPremium(11, want * 3)).toBe(0);
    // The premium raises the demand.
    expect(contractDemand(11, 1, 4, 0, 1, 0.5)).toBeCloseTo(contractDemand(11, 1, 4) * 1.5);
    // One fewer offer for an adventurer above the party's rank.
    expect(hirePatience(11, 'C')).toBe(GUILD.contract.patience - GUILD.hiring.patienceAboveRank);
    expect(hirePatience(11, 'B')).toBe(GUILD.contract.patience);
    expect(hirePatience(3, 'D')).toBe(GUILD.contract.patience);
  });

  it('guild hall adventurers bring better gear at higher levels (10% / 4% / 1.6% a level for Common / Fine / Masterwork)', async () => {
    const { randomAdventurer } = await import('../src/game/people');
    const rng = makeRng(4);
    const share = (level: number, q: (quality: string) => boolean) => {
      let n = 0;
      for (let i = 0; i < 400; i++) {
        const c = randomAdventurer(level, rng);
        n += +q(c.weapon!.quality) + +q(c.armor!.quality);
      }
      return n / 800;
    };
    expect(Math.abs(share(1, (q) => q !== 'crude') - 0.1)).toBeLessThan(0.04);
    expect(share(10, (q) => q !== 'crude')).toBe(1);
    expect(Math.abs(share(10, (q) => q === 'masterwork') - 0.16)).toBeLessThan(0.05);
    expect(Math.abs(share(10, (q) => q === 'fine' || q === 'masterwork') - 0.4)).toBeLessThan(0.06);
  });
});

describe('churches', () => {
  it('donations bless the party for the next quest: bigger replaces smaller, and it fades when the quest ends', () => {
    const s = start();
    s.gold = 1000;
    expect(donate(s, 'church', 0)).toBeNull();
    expect(s.blessing).toBe(2);
    expect(s.gold).toBe(980);
    expect(donate(s, 'church', 0)).toMatch(/already/);
    expect(donate(s, 'central', 2)).toBeNull();
    expect(s.blessing).toBe(12);
    expect(blessingBonus(s)).toBeCloseTo(0.12);
    expect(donate(s, 'church', 2)).toMatch(/already/);
    // Every stat but penetration goes up by the blessing.
    const main = mainCharacter(s);
    const plain = makeUnit(main, 'player', { x: 0, y: 0 });
    const blessed = makeUnit(main, 'player', { x: 0, y: 0 }, blessingBonus(s));
    expect(blessed.stats.health).toBe(Math.round(plain.stats.health * 1.12));
    const q = s.guild.board[0];
    s.quest = q;
    resolveQuest(s, 'victory', makeRng(1));
    expect(s.blessing).toBeUndefined();
  });

  it('refuses a donation the party can\'t afford', () => {
    const s = start();
    s.gold = 100;
    expect(donate(s, 'central', 0)).toMatch(/Not enough gold/);
    expect(s.blessing).toBeUndefined();
  });

  it('healing restores Health at once, with a cooldown shared by both churches', () => {
    const s = start();
    s.gold = 1000;
    const main = mainCharacter(s);
    expect(heal(s, 'church', main.id)).toMatch(/full Health/);
    main.health = 50;
    expect(heal(s, 'church', main.id)).toBeNull();
    expect(healthOf(main)).toBe(50 + GUILD.churches.church.heal.health); // not multiplied by the Protagonist trait
    expect(s.gold).toBe(1000 - GUILD.churches.church.heal.gold);
    expect(healCooldown(s, main)).toBe(GUILD.churches.healCooldownDays);
    expect(heal(s, 'central', main.id)).toMatch(/healed recently/);
    s.day += GUILD.churches.healCooldownDays - 1;
    expect(heal(s, 'central', main.id)).toMatch(/again in 1 day\./);
    s.day += 1;
    main.health = 40;
    expect(heal(s, 'central', main.id)).toBeNull();
    expect(healthOf(main)).toBe(40 + GUILD.churches.central.heal.health);
    main.health = 95;
    s.day += GUILD.churches.healCooldownDays;
    expect(heal(s, 'central', main.id)).toBeNull();
    expect(healthOf(main)).toBe(100); // capped
  });

  it('saves the blessing and heal cooldowns', () => {
    const s = start();
    s.gold = 1000;
    mainCharacter(s).health = 50;
    donate(s, 'church', 1);
    heal(s, 'church', s.mainId);
    const r = parseSave(serializeSave(s));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.blessing).toBe(4);
    expect(r.state.healedDay).toEqual({ [s.mainId]: s.day });
  });
});

describe('slave market levels', () => {
  it('are mostly level 1, each level rarer, about 1% above level 10, whatever the rank', () => {
    const rng = makeRng(7);
    const n = 20000;
    const levels = Array.from({ length: n }, () => marketSlaveLevel(rng));
    const share = (f: (l: number) => boolean) => levels.filter(f).length / n;
    expect(share((l) => l === 1)).toBeGreaterThan(0.33);
    expect(share((l) => l === 1)).toBeLessThan(0.41);
    expect(share((l) => l === 2)).toBeLessThan(share((l) => l === 1));
    expect(share((l) => l === 3)).toBeLessThan(share((l) => l === 2));
    expect(share((l) => l > 10)).toBeGreaterThan(0.006);
    expect(share((l) => l > 10)).toBeLessThan(0.015);
    expect(Math.max(...levels)).toBeLessThanOrEqual(25);
  });
});

