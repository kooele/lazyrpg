// The Renown Expansion: custom recruits, sponsors, the guild master's special quests (Bounty Hunts and Treasure
// Hunts) and showmatches against rival parties. (Rush orders are in smithy.test.ts.)
import { describe, expect, it } from 'vitest';
import { LOOT } from '../src/data/enemies';
import { GUILD } from '../src/data/guild';
import { QUEST_TYPES, SPECIAL_QUEST_TYPES, isGearItem, type Character, type GameState, type Talents } from '../src/data/types';
import { Battle, makeEnemy, makeUnit } from '../src/game/battle';
import { rollQuestType } from '../src/game/board';
import { gainFor, incomeFor } from '../src/game/campaign';
import { cloneCharacter, createCharacter, makeRng } from '../src/game/character';
import { advanceDay, advanceDays, battleInjuries, newCampaign, resolveQuest } from '../src/game/city';
import { healthLoss, healthOf } from '../src/game/condition';
import { isPartyMember } from '../src/game/contracts';
import { generateMap } from '../src/game/grid';
import { leaderboard } from '../src/game/guild';
import { claimBlock, claimCost, claimSpecialQuest, guildMasterDay, makeSpecialQuest } from '../src/game/guildMaster';
import { OBJECTIVES, applyFoeTraits, bountyTarget, chestValue, treasureNeeded } from '../src/game/objective';
import { parseSave, serializeSave } from '../src/game/save';
import { commissionBlock, commissionRecruit, scoutCost, scoutDays, scoutingDay, startingTalents, stepsCost } from '../src/game/scouting';
import { resolveShowmatch, showmatchBlock, showmatchFee, showmatchFighters, showmatchStake, wouldAccept } from '../src/game/showmatch';
import {
  SPONSORS, endSponsorship, signBlock, signSponsor, sponsorDef, sponsorPayout, sponsorQuestPay, sponsorWithdrawal,
} from '../src/game/sponsors';
import { talentStats } from '../src/game/talent';

const start = (): GameState => newCampaign(createCharacter('Main', '#3d7be0', 'sword_shield'), 'Testers', makeRng(1));

/** Talents with the first `s` growing stats at S and the rest at D. */
function grades(s: number): Talents {
  const t = startingTalents();
  talentStats().slice(0, s).forEach((k) => (t[k] = 'S'));
  return t;
}

describe('custom recruits', () => {
  it('cost n^2 renown for the nth step up from D: SSSDDD 650, SSSSSS 4900; a day of searching per 100 renown', () => {
    expect(talentStats()).toHaveLength(6);
    expect(Object.values(startingTalents())).toEqual(['D', 'D', 'D', 'D', 'D', 'D']);
    expect(stepsCost(1)).toBe(1);
    expect(stepsCost(2)).toBe(5);
    expect(scoutCost({ talents: startingTalents() })).toBe(0);
    expect(scoutCost({ talents: grades(3) })).toBe(650);
    expect(scoutCost({ talents: grades(6) })).toBe(4900);
    expect(scoutCost({ talents: { ...startingTalents(), health: 'C' } })).toBe(1);
    expect(scoutDays(0)).toBe(1);
    expect(scoutDays(650)).toBe(7);
    expect(scoutDays(4900)).toBe(49);
  });

  it('the renown is paid up front; the recruit joins as a level-1 Party Member when found', () => {
    const s = start();
    const c = createCharacter('Wanted Hero', '#aa3333', 'longbow', undefined, grades(3));
    c.level = 7;
    expect(commissionBlock(s, c)).toMatch(/Not enough renown/);
    s.renown = 700;
    expect(commissionBlock(s, { talents: { ...grades(3), health: 'F' } })).toMatch(/below D/);
    expect(commissionRecruit(s, c)).toBeNull();
    expect(s.renown).toBe(50);
    expect(s.scouting).toMatchObject({ cost: 650, readyDay: s.day + 7 });
    expect(s.scouting!.character.level).toBe(1);
    expect(commissionRecruit(s, createCharacter('Another'))).toMatch(/already looking/);
    advanceDays(s, 6, makeRng(2));
    expect(s.party.some((m) => m.name === 'Wanted Hero')).toBe(false);
    advanceDay(s, makeRng(3));
    const joined = s.party.find((m) => m.name === 'Wanted Hero')!;
    expect(joined).toBeDefined();
    expect(isPartyMember(joined)).toBe(true);
    expect(joined.level).toBe(1);
    expect(joined.talents).toEqual(grades(3));
    expect(s.lineup).toContain(joined.id);
    expect(s.scouting).toBeUndefined();
  });

  it('a full party makes them wait at the guild until there is room', () => {
    const s = start();
    s.renown = 10;
    expect(commissionRecruit(s, createCharacter('Late', undefined, undefined, undefined, startingTalents()))).toBeNull();
    while (s.party.length < GUILD.maxRoster) s.party.push({ ...cloneCharacter(s.party[0]), id: `x${s.party.length}`, contract: undefined });
    s.day = s.scouting!.readyDay;
    expect(scoutingDay(s, makeRng(1))[0]).toMatch(/party is full/);
    s.day += 1;
    expect(scoutingDay(s, makeRng(1))).toEqual([]);
    s.party.pop();
    expect(scoutingDay(s, makeRng(1))[0]).toMatch(/joined the party/);
    expect(s.party.at(-1)!.name).toBe('Late');
  });
});

describe('sponsors', () => {
  it('sign when the renown is there, one at a time, with a cooldown after ending one', () => {
    const s = start();
    const cheap = SPONSORS[0];
    const next = SPONSORS[1];
    expect(signBlock(s, cheap.id)).toMatch(/only sponsors a party with/);
    s.renown = next.minRenown;
    expect(signSponsor(s, cheap.id)).toBeNull();
    expect(signBlock(s, next.id)).toMatch(/only one sponsor at a time/);
    expect(endSponsorship(s)).toBeNull();
    expect(signBlock(s, next.id)).toMatch(/no sponsor signs before Day/);
    s.day += GUILD.sponsors.cooldownDays;
    expect(signSponsor(s, next.id)).toBeNull();
  });

  it('pay on their terms, more at a higher rank, less the campaign cut', () => {
    const s = start();
    s.renown = 10000;
    const payday = SPONSORS.find((d) => d.pays === 'payday')!;
    expect(sponsorPayout(s, payday)).toBe(incomeFor(s, payday.gold * GUILD.sponsors.rankScale.D));
    s.rank = 'B';
    expect(sponsorPayout(s, payday)).toBe(incomeFor(s, payday.gold * GUILD.sponsors.rankScale.B));
    s.rank = 'D';
    signSponsor(s, payday.id);
    s.day = 6; // payday is day 7
    const gold = s.gold;
    const out = advanceDay(s, makeRng(1));
    expect(out.join(' ')).toMatch(new RegExp(`${payday.name} pays ${sponsorPayout(s, payday)} gold`));
    expect(s.sponsor!.paid).toBe(sponsorPayout(s, payday));
    expect(gold).toBeGreaterThan(0);

    endSponsorship(s);
    s.sponsorFreeDay = 0;
    const kills = SPONSORS.find((d) => d.pays === 'kill' && d.ai === 'beast')!;
    signSponsor(s, kills.id);
    const wolves = [makeEnemy('wolf', 3, makeRng(1)), makeEnemy('wolf', 3, makeRng(2)), makeEnemy('bandit', 3, makeRng(3))];
    expect(sponsorQuestPay(s, 'subjugation', false, wolves)[0]).toMatch(/2 kills/);

    endSponsorship(s);
    s.sponsorFreeDay = 0;
    const quests = SPONSORS.find((d) => d.pays === 'quest' && d.types)!;
    signSponsor(s, quests.id);
    expect(sponsorQuestPay(s, quests.types![0], true, [])).toHaveLength(1);
    expect(sponsorQuestPay(s, quests.types![0], false, [])).toEqual([]);
    expect(sponsorQuestPay(s, QUEST_TYPES.find((t) => !quests.types!.includes(t))!, true, [])).toEqual([]);
  });

  it('withdraw when the party falls below their renown', () => {
    const s = start();
    const d = sponsorDef('fenwick')!;
    s.renown = d.minRenown;
    signSponsor(s, d.id);
    expect(sponsorWithdrawal(s)).toEqual([]);
    s.renown = d.minRenown - 1;
    expect(sponsorWithdrawal(s)[0]).toMatch(/ended the sponsorship/);
    expect(s.sponsor).toBeUndefined();
  });
});

describe('the guild master', () => {
  it('starts a campaign with a special quest, adds one every few days and drops expired ones; never on the board', () => {
    const s = start();
    expect(s.specialQuests).toHaveLength(1);
    expect(SPECIAL_QUEST_TYPES).toContain(s.specialQuests![0].type);
    for (let i = 0; i < 300; i++) expect(SPECIAL_QUEST_TYPES).not.toContain(rollQuestType('D', makeRng(i)));
    const G = GUILD.guildMaster;
    s.day = G.newEveryDays;
    s.specialQuests![0].expires = s.day;
    guildMasterDay(s, makeRng(1));
    expect(s.specialQuests).toHaveLength(2);
    s.day = 2 * G.newEveryDays;
    guildMasterDay(s, makeRng(2));
    expect(s.specialQuests!.length).toBeLessThanOrEqual(G.offers);
    expect(s.specialQuests!.every((q) => q.expires >= s.day)).toBe(true);
  });

  it('hands a quest over for its renown', () => {
    const s = start();
    const q = s.specialQuests![0];
    const cost = claimCost(q);
    expect(cost).toBe(Math.max(1, Math.ceil(q.renown * GUILD.guildMaster.claimRenownShare)));
    s.renown = cost - 1;
    expect(claimBlock(s, q.id)).toMatch(/Not enough renown/);
    s.renown = cost + 5;
    expect(claimSpecialQuest(s, q.id)).toBeNull();
    expect(s.quest).toBe(q);
    expect(s.renown).toBe(5);
    expect(s.specialQuests).toEqual([]);
  });
});

describe('Bounty Hunts', () => {
  const setup = () => {
    const q = makeSpecialQuest('C', 1, makeRng(4), 'bounty');
    const rng = makeRng(9);
    const map = generateMap(rng, 20, 20);
    const foes = [makeEnemy('bandit', 5, makeRng(1)), makeEnemy('bandit', 8, makeRng(2)), makeEnemy('bandit', 5, makeRng(3))];
    const s = OBJECTIVES.bounty.setup(map, 1, foes.length, rng, foes);
    const units = [
      makeUnit(createCharacter('Hero'), 'player', s.party[0]),
      ...foes.map((c, i) => makeUnit(c, 'enemy', s.foes[i])),
    ];
    units.filter((u) => u.team === 'enemy').forEach((u, i) => applyFoeTraits(u, s.traits?.[i], q));
    return { q, b: new Battle(map, units, rng, undefined, s.options), foes };
  };

  it('name a target: the strongest of the band, boosted and named on the quest', () => {
    const { q, b, foes } = setup();
    expect(q.target).toBeTruthy();
    expect(q.title).toContain(q.target!);
    const t = bountyTarget(b)!;
    expect(t.character.level).toBe(8);
    expect(t.character.name).toBe(q.target);
    const plain = makeUnit(cloneCharacter(foes[1]), 'enemy', { x: 0, y: 0 });
    expect(t.stats.health).toBe(Math.round(plain.stats.health * (1 + GUILD.questTypes.bounty.targetBoost)));
  });

  it('pay in full only for the target; the rest of the band is worth a little', () => {
    const { b } = setup();
    const o = OBJECTIVES.bounty;
    const others = b.units.filter((u) => u.team === 'enemy' && !u.bountyTarget);
    others.forEach((u) => (u.alive = false));
    expect(o.completion(b)).toBeCloseTo(GUILD.questTypes.bounty.partialShare);
    expect(o.completion(b)).toBeLessThan(GUILD.questTypes.failBelow * o.fullAt);
    bountyTarget(b)!.alive = false;
    expect(o.completion(b)).toBe(1);
    expect(o.status(b)).toMatch(/Killed/);
  });

  it('a captured target is a prisoner of the highest wanted level', () => {
    const s = start();
    const q = { ...makeSpecialQuest('D', 1, makeRng(7), 'bounty'), days: 1 };
    s.quest = q;
    const target = makeEnemy('bandit', q.stage, makeRng(1));
    target.name = q.target!;
    resolveQuest(s, 'victory', makeRng(1), [], [target], { killed: [], total: 1 }, 3, 1);
    expect(s.prisoners).toHaveLength(1);
    expect(s.prisoners[0].character.name).toBe(q.target);
    expect(s.prisoners[0].wanted).toBe(LOOT.wanted.levels);
  });
});

describe('Treasure Hunts', () => {
  it('bring home a valuable per chest opened, and the prize at the full reward', () => {
    const q = makeSpecialQuest('B', 1, makeRng(3), 'treasure');
    const T = GUILD.questTypes.treasure;
    const o = OBJECTIVES.treasure;
    expect(treasureNeeded()).toBe(Math.round(T.chests * GUILD.questTypes.fullAt.treasure));
    const full = o.haul!(q, 1, 'victory', makeRng(1));
    expect(full.filter((i) => i.kind === 'material')).toHaveLength(T.chests);
    expect(full.every((i) => isGearItem(i) || i.value === chestValue(q))).toBe(true);
    const prize = full.filter((i) => i.kind !== 'material');
    expect(prize).toHaveLength(1);
    expect(isGearItem(prize[0]) && prize[0].quality).toBe(T.prize.B);
    const part = o.haul!(q, 2 / T.chests, 'left', makeRng(1));
    expect(part).toHaveLength(2);
    expect(o.haul!(q, 1, 'defeat', makeRng(1))).toEqual([]);
  });

  it('resolveQuest stashes the finds', () => {
    const s = start();
    s.quest = { ...makeSpecialQuest('D', 1, makeRng(5), 'treasure'), days: 1 };
    const lines = resolveQuest(s, 'victory', makeRng(2), [], [], { killed: [], total: 2 }, 4, 1);
    expect(lines.join(' ')).toMatch(/Found: .*materials worth/);
    expect(lines.join(' ')).toMatch(/The prize: /);
    expect(s.inventory.filter((i) => i.kind !== 'material')).toHaveLength(1);
  });
});

describe('showmatches', () => {
  /** A campaign with the player in the middle of the leaderboard, and a near rival and a far one. */
  const setup = () => {
    const s = start();
    const board = leaderboard(s);
    const rivals = board.filter((e) => !e.isPlayer);
    // Put the party just above the middle rival.
    const mid = rivals[Math.floor(rivals.length / 2)];
    s.renown = mid.renown + 1;
    s.rank = mid.rank;
    const near = leaderboard(s).find((e) => !e.isPlayer && wouldAccept(s, e.id))!;
    const far = leaderboard(s).find((e) => !e.isPlayer && !wouldAccept(s, e.id))!;
    return { s, near: s.guild.rivals.find((p) => p.id === near.id)!, far };
  };

  it('only rivals near the party accept, once a week, and it costs a little renown', () => {
    const { s, near, far } = setup();
    expect(far).toBeDefined();
    expect(showmatchBlock(s, far.id)).toMatch(/won't accept/);
    near.lastDay = 0;
    expect(showmatchBlock(s, near.id)).toBeNull();
    expect(showmatchFee(s)).toBe(Math.max(GUILD.showmatch.minFee, Math.ceil(s.renown * GUILD.showmatch.feeShare)));
    const fighters = showmatchFighters(s, near.id);
    expect(fighters.length).toBe(Math.min(GUILD.showmatch.fighters, near.members.length));
    expect(fighters.every((c) => c.health === 100 && !c.contract)).toBe(true);
    expect(fighters[0]).not.toBe(near.members[0].character);
  });

  it('the winner takes a tenth of the loser\'s renown; the day is spent', () => {
    const { s, near } = setup();
    near.lastDay = 0;
    const theirs = near.renown;
    const mine = s.renown;
    const fee = showmatchFee(s);
    const stake = showmatchStake(theirs);
    resolveShowmatch(s, near.id, true, [], 4);
    expect(near.renown).toBe(theirs - stake);
    expect(s.renown).toBe(mine - fee + gainFor(s, stake));
    expect(s.showmatch).toMatchObject({ won: 1, lost: 0 });
    expect(s.lastQuestDay).toBe(s.day);
    expect(showmatchBlock(s, near.id)).toMatch(/already went out today/);
    s.day += 1;
    expect(showmatchBlock(s, near.id)).toMatch(/accept again on Day/);
    s.day += GUILD.showmatch.cooldownDays;
    s.renown = mine;
    near.lastDay = 0;
    const before = s.renown;
    resolveShowmatch(s, near.id, false, [], 2);
    const after = before - showmatchFee({ ...s, renown: before });
    expect(s.renown).toBe(after - showmatchStake(after));
    expect(s.showmatch).toMatchObject({ won: 1, lost: 1 });
  });

  it('injuries are half a quest\'s', () => {
    const s = start();
    const c = s.party[0];
    const cond = [{ id: c.id, lowestHp: 0.1, fell: false }];
    const before = healthOf(c);
    battleInjuries(s, [c], cond, 'in a test', GUILD.showmatch.injuryShare);
    expect(before - healthOf(c)).toBe(Math.round(healthLoss(0.1) * GUILD.showmatch.injuryShare));
  });
});

describe('saving', () => {
  it('keeps the search, the sponsor, the guild master\'s offers and the showmatch record', () => {
    const s = start();
    s.renown = 5000;
    commissionRecruit(s, createCharacter('Saved', '#123456', 'longbow', undefined, grades(2)) as Character);
    signSponsor(s, SPONSORS[0].id);
    s.showmatch = { last: { [s.guild.rivals[0].id]: 1 }, won: 2, lost: 1 };
    s.sponsorFreeDay = 4;
    s.specialQuests!.push(makeSpecialQuest('D', 1, makeRng(8), 'bounty'));
    const r = parseSave(serializeSave(s));
    if (!r.ok) throw new Error(r.error);
    expect(r.state.scouting).toEqual(s.scouting);
    expect(r.state.sponsor).toEqual(s.sponsor);
    expect(r.state.showmatch).toEqual(s.showmatch);
    expect(r.state.sponsorFreeDay).toBe(4);
    expect(r.state.specialQuests).toEqual(s.specialQuests);
    expect(r.state.specialQuests![1].target).toBeTruthy();
    // A sponsor no longer in the game is dropped.
    const raw = JSON.parse(serializeSave(s));
    raw.sponsor.id = 'nobody';
    const r2 = parseSave(JSON.stringify(raw));
    if (!r2.ok) throw new Error(r2.error);
    expect(r2.state.sponsor).toBeUndefined();
  });
});
