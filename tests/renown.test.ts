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
import { deploymentTiles } from '../src/game/battle';
import { advanceDay, advanceDays, battleInjuries, newCampaign, resolveQuest } from '../src/game/city';
import { healthLoss, healthOf } from '../src/game/condition';
import { isPartyMember } from '../src/game/contracts';
import { OPPOSITE, depthFrom, fromSide, generateArenaMap, generateMap, passable, reachableTiles } from '../src/game/grid';
import { createGuild, leaderboard } from '../src/game/guild';
import { claimBlock, claimCost, claimSpecialQuest, huntersGuildDay, makeSpecialQuest } from '../src/game/huntersGuild';
import { OBJECTIVES, applyFoeTraits, bountyTarget, chestValue, treasureNeeded } from '../src/game/objective';
import { parseSave, serializeSave } from '../src/game/save';
import { commissionBlock, commissionRecruit, scoutCost, scoutDays, scoutingDay, startingTalents, stepsCost } from '../src/game/scouting';
import { resolveShowmatch, showmatchBet, showmatchBlock, showmatchCheck, showmatchFighters, showmatchRank, wouldAccept } from '../src/game/showmatch';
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

describe("the Hunter's Guild", () => {
  it('starts a campaign with a few special quests, adds one a day up to the cap and drops expired ones; never on the board', () => {
    const s = start();
    const H = GUILD.huntersGuild;
    expect(s.specialQuests).toHaveLength(H.startOffers);
    expect(s.specialQuests!.every((q) => SPECIAL_QUEST_TYPES.includes(q.type))).toBe(true);
    // Their last days are spread out, the last one staysDays away.
    expect(new Set(s.specialQuests!.map((q) => q.expires)).size).toBe(H.startOffers);
    expect(Math.max(...s.specialQuests!.map((q) => q.expires))).toBe(s.day + H.staysDays);
    for (let i = 0; i < 300; i++) expect(SPECIAL_QUEST_TYPES).not.toContain(rollQuestType('D', makeRng(i)));
    const day0 = s.day;
    s.specialQuests![0].expires = day0;
    s.day = day0 + H.newEveryDays;
    huntersGuildDay(s, makeRng(1));
    expect(s.specialQuests).toHaveLength(H.startOffers);
    expect(s.specialQuests!.every((q) => q.expires >= s.day)).toBe(true);
    // Never more than the cap.
    for (let d = 1; d <= 40; d++) {
      s.day += 1;
      huntersGuildDay(s, makeRng(100 + d));
      expect(s.specialQuests!.length).toBeLessThanOrEqual(H.offers);
    }
    expect(s.specialQuests).toHaveLength(H.offers);
  });

  it('hands a quest over for its renown', () => {
    const s = start();
    const q = s.specialQuests![0];
    const cost = claimCost(q);
    expect(cost).toBe(Math.max(1, Math.ceil(q.renown * GUILD.huntersGuild.claimRenownShare)));
    s.renown = cost - 1;
    expect(claimBlock(s, q.id)).toMatch(/Not enough renown/);
    s.renown = cost + 5;
    expect(claimSpecialQuest(s, q.id)).toBeNull();
    expect(s.quest).toBe(q);
    expect(s.renown).toBe(5);
    expect(s.specialQuests).not.toContain(q);
    expect(s.specialQuests).toHaveLength(GUILD.huntersGuild.startOffers - 1);
  });

  it('special quests earn no renown, even in full', () => {
    const s = start();
    s.renown = 50;
    s.quest = { ...makeSpecialQuest('D', 1, makeRng(5), 'treasure'), days: 1 };
    const lines = resolveQuest(s, 'victory', makeRng(2), [], [], { killed: [], total: 2 }, 4, 1);
    expect(s.renown).toBe(50);
    expect(s.questReport!.success).toBe(true);
    expect(s.questReport!.renown).toBe(0);
    expect(s.questReport!.fullRenown).toBe(0);
    expect(lines.join(' ')).not.toMatch(/Renown \+/);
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

describe('rival parties', () => {
  it('mostly start with at least the members expected for their rank', () => {
    const S = GUILD.simulation;
    let full = 0;
    let all = 0;
    for (let seed = 1; seed <= 20; seed++) {
      for (const p of createGuild(makeRng(seed)).rivals) {
        all += 1;
        if (p.members.length >= S.rankPartySize[p.rank]) full += 1;
        expect(p.members.length).toBeLessThanOrEqual(Math.max(S.partySize[1], S.rankPartySize[p.rank]));
      }
    }
    expect(full / all).toBeGreaterThanOrEqual(S.fullPartyShare - 0.05);
  });
});

describe('showmatches', () => {
  /** A campaign with the player in the middle of the C-rank-and-up rivals on the leaderboard, and a near rival and a far one. */
  const setup = () => {
    const s = start();
    const rivals = leaderboard(s).filter((e) => !e.isPlayer && showmatchRank(e.rank));
    // Put the party just above the middle one.
    const mid = rivals[Math.floor(rivals.length / 2)];
    s.renown = mid.renown + 1;
    s.rank = mid.rank;
    const near = leaderboard(s).find((e) => !e.isPlayer && wouldAccept(s, e.id))!;
    const far = leaderboard(s).find((e) => !e.isPlayer && showmatchRank(e.rank) && !wouldAccept(s, e.id))!;
    return { s, near: s.guild.rivals.find((p) => p.id === near.id)!, far };
  };

  it('only rivals near the party accept, once a week', () => {
    const { s, near, far } = setup();
    expect(far).toBeDefined();
    expect(showmatchBlock(s, far.id)).toMatch(/won't accept/);
    near.lastDay = 0;
    expect(showmatchBlock(s, near.id)).toBeNull();
    const fighters = showmatchFighters(s, near.id);
    expect(fighters.length).toBe(Math.min(GUILD.showmatch.fighters, near.members.length));
    expect(fighters.every((c) => c.health === 100 && !c.contract)).toBe(true);
    expect(fighters[0]).not.toBe(near.members[0].character);
  });

  it('are for C-rank parties and up, on both sides', () => {
    const { s, near } = setup();
    near.lastDay = 0;
    expect(GUILD.showmatch.minRank).toBe('C');
    expect(showmatchRank('C')).toBe(true);
    expect(showmatchRank('D')).toBe(false);
    s.rank = 'D';
    expect(wouldAccept(s, near.id)).toBe(false);
    expect(showmatchCheck(s, near.id)).toEqual({ why: expect.stringMatching(/C-rank parties and up/), short: 'Requires C Rank' });
    s.rank = near.rank;
    const rank = near.rank;
    near.rank = 'D';
    expect(showmatchCheck(s, near.id)?.short).toBe('Rival Is D Rank');
    near.rank = rank;
    expect(showmatchCheck(s, near.id)).toBeNull();
  });

  it('each side bets a tenth of its renown and the winner takes the loser\'s bet; the day is spent', () => {
    const { s, near } = setup();
    near.lastDay = 0;
    const theirs = near.renown;
    const mine = s.renown;
    expect(showmatchBet(1000)).toBe(100);
    resolveShowmatch(s, near.id, true, [], 4);
    expect(near.renown).toBe(theirs - showmatchBet(theirs));
    expect(s.renown).toBe(mine + gainFor(s, showmatchBet(theirs)));
    expect(s.showmatch).toMatchObject({ won: 1, lost: 0 });
    expect(s.lastQuestDay).toBe(s.day);
    expect(showmatchBlock(s, near.id)).toMatch(/already went out today/);
    s.day += 1;
    expect(showmatchBlock(s, near.id)).toMatch(/accept again on Day/);
    s.day += GUILD.showmatch.cooldownDays;
    s.renown = mine;
    near.lastDay = 0;
    const before = near.renown;
    resolveShowmatch(s, near.id, false, [], 2);
    expect(s.renown).toBe(mine - showmatchBet(mine));
    expect(near.renown).toBe(before + showmatchBet(mine));
    expect(s.showmatch).toMatchObject({ won: 1, lost: 1 });
  });

  it('are fought on a walled tournament ground, the same on both halves, with room for both sides', () => {
    const { mapWidth: W, mapHeight: H, fighters } = GUILD.showmatch;
    for (let seed = 1; seed <= 30; seed++) {
      for (const entry of ['W', 'E', 'N', 'S'] as const) {
        const m = generateArenaMap(makeRng(seed), W, H, entry);
        expect(m.arena).toBe(true);
        expect([m.width, m.height]).toEqual([W, H]);
        expect(m.tiles.flat().every((t) => t === 'sand' || t === 'wall' || t === 'barricade')).toBe(true);
        // Walled corners, mirrored from one end to the other.
        expect(m.tiles[0][0]).toBe('wall');
        const deep = depthFrom(m, entry);
        const across = deep === W ? H : W;
        for (let d = 0; d < deep; d++) {
          for (let l = 0; l < across; l++) {
            const a = fromSide(m, entry, d, l);
            const b = fromSide(m, OPPOSITE[entry], d, across - 1 - l);
            expect(m.tiles[a.y][a.x]).toBe(m.tiles[b.y][b.x]);
          }
        }
        const mine = deploymentTiles(m, 'player', fighters);
        expect(mine).toHaveLength(fighters);
        expect(deploymentTiles(m, 'enemy', fighters)).toHaveLength(fighters);
        let open = 0;
        for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) if (passable(m, x, y)) open++;
        expect(reachableTiles(m, mine[0]).size).toBe(open);
      }
    }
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
  it("keeps the search, the sponsor, the Hunter's Guild's offers and the showmatch record", () => {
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
    expect(r.state.specialQuests!.at(-1)!.target).toBeTruthy();
    // A sponsor no longer in the game is dropped.
    const raw = JSON.parse(serializeSave(s));
    raw.sponsor.id = 'nobody';
    const r2 = parseSave(JSON.stringify(raw));
    if (!r2.ok) throw new Error(r2.error);
    expect(r2.state.sponsor).toBeUndefined();
  });
});
