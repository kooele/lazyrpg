// Party Members (permanent contract members) and relationships remembered across the guild.
import { describe, expect, it } from 'vitest';
import { GUILD } from '../src/data/guild';
import type { Character, GameState } from '../src/data/types';
import { createCharacter, makeRng } from '../src/game/character';
import {
  advanceDay, firePartyMember, newCampaign, promoteBlock, promoteToPartyMember, recruitBlock, recruitPartyMember, releaseContractMember,
} from '../src/game/city';
import {
  memberContract, contractExpectations, daysLeft, isPartyMember, joinParty, leaveParty, partyMemberRequirement, partyMemberTerms,
  releaseCost, renownForLevel, wagesBetween,
} from '../src/game/contracts';
import { simulateGuildDay } from '../src/game/guild';
import { parseSave, serializeSave } from '../src/game/save';

const start = (): GameState => newCampaign(createCharacter('Main', '#3d7be0', 'sword'), 'Testers', makeRng(1));

/** A contract member at a level, greed and relationship. */
function member(s: GameState, level = 5, greed = 1, relationship = 50): Character & { contract: Extract<Character['contract'], { type: 'contract' }> } {
  const a = s.guild.pool[0];
  Object.assign(a.character, { level, skillIds: [], skillRanks: undefined, passiveIds: undefined, body: undefined });
  a.character.talents = undefined;
  const c = joinParty(s, a, memberContract({ basePay: 70, lootPct: 10, termWeeks: 4 }, s.day, greed));
  c.relationship = relationship;
  return c as never;
}

describe('Party Members', () => {
  it('renown expected at a level runs smoothly through the rank thresholds', () => {
    const R = GUILD.ranks.renown;
    const L = GUILD.adventurerRanks;
    expect(renownForLevel(L.C)).toBeCloseTo(R.C);
    expect(renownForLevel(L.B)).toBeCloseTo(R.B);
    expect(renownForLevel(L.A)).toBeCloseTo(R.A);
    expect(renownForLevel(L.S)).toBeCloseTo(R.S);
    for (let l = 1; l < 25; l++) expect(renownForLevel(l + 1)).toBeGreaterThan(renownForLevel(l));
    expect(Math.round(renownForLevel(10))).toBe(346);
  });

  it('the relationship needed: 80, less 20 per doubling of renown over their level\'s, plus 40 x (greed - 1); no limits', () => {
    const at = renownForLevel(10);
    expect(partyMemberRequirement(10, 1, at)).toBeCloseTo(80);
    expect(partyMemberRequirement(10, 1, at * 2)).toBeCloseTo(60);
    expect(partyMemberRequirement(10, 1, at * 8)).toBeCloseTo(20);
    expect(partyMemberRequirement(10, 1, at / 2)).toBeCloseTo(100);
    expect(partyMemberRequirement(10, 1, at / 4)).toBeCloseTo(120);
    expect(partyMemberRequirement(10, 1.25, at)).toBeCloseTo(90);
    expect(partyMemberRequirement(10, 0.8, at)).toBeCloseTo(72);
  });

  it('Party Member terms are the least anyone at their level takes', () => {
    const want = contractExpectations(10, GUILD.partyMember.minGreed, GUILD.contract.terms[0], 100);
    expect(partyMemberTerms(10)).toEqual({ basePay: Math.round(want.pay), lootPct: Math.round(want.cutPct) });
    expect(partyMemberTerms(10)).toEqual({ basePay: 28, lootPct: 8 });
  });

  it('a contract member with enough relationship becomes one: permanent, no buyout, wages carried over', () => {
    const s = start();
    const c = member(s, 5, 1, 50);
    s.renown = renownForLevel(5); // needs 80
    expect(promoteBlock(s, c.id)).toMatch(/relationship of 80/);
    c.relationship = 80;
    s.day += 3;
    expect(promoteToPartyMember(s, c.id)).toBeNull();
    expect(isPartyMember(c)).toBe(true);
    expect(c.contract).toMatchObject({ ...partyMemberTerms(5), permanent: true, carriedWages: 30 });
    expect(c.relationship).toBe(80);
    expect(daysLeft(c.contract, s.day + 1000)).toBe(Infinity);
    expect(releaseCost(c, s.day, s.rank)).toBe(0);
    expect(wagesBetween(c, s.day, s.day + 700)).toBe(c.contract.basePay * 100);
    expect(releaseContractMember(s, c.id)).toMatch(/fire them/);
  });

  it('not yet when the relationship needed is over 100', () => {
    const s = start();
    const c = member(s, 10, 1, 100);
    s.renown = 0;
    expect(promoteBlock(s, c.id)).toMatch(/more renown/);
  });

  it('their pay follows their level, and their contract never lapses', () => {
    const s = start();
    const c = member(s, 5, 1, 100);
    s.renown = 1000;
    s.gold = 100000;
    expect(promoteToPartyMember(s, c.id)).toBeNull();
    c.level = 10;
    for (let i = 0; i < 40; i++) advanceDay(s, makeRng(i), 'city');
    expect(s.party.includes(c)).toBe(true);
    expect(c.contract.basePay).toBe(partyMemberTerms(10).basePay);
  });

  it('firing one costs 20% of renown and halves their relationship, which the guild hall remembers', () => {
    const s = start();
    const c = member(s, 5, 1, 90);
    s.renown = 500;
    s.gold = 1000;
    expect(promoteToPartyMember(s, c.id)).toBeNull();
    expect(firePartyMember(s, c.id)).toBeNull();
    expect(s.renown).toBeCloseTo(400);
    expect(s.party.includes(c)).toBe(false);
    const back = s.guild.pool.find((a) => a.character.id === c.id)!;
    expect(back.character.relationship).toBe(45);
    // Saves keep it.
    const r = parseSave(serializeSave(s));
    if (!r.ok) throw new Error(r.error);
    expect(r.state.guild.pool.find((a) => a.character.id === c.id)!.character.relationship).toBe(45);
  });

  it('someone in the guild hall who remembers the party well can be recruited straight in', () => {
    const s = start();
    const c = member(s, 5, 1, 85);
    leaveParty(s, c, 1);
    const a = s.guild.pool.find((p) => p.character.id === c.id)!;
    expect(a.character.relationship).toBe(85);
    s.renown = renownForLevel(5) / 2; // needs 100
    expect(recruitBlock(s, c.id)).toMatch(/relationship of 100/);
    s.renown = renownForLevel(5); // needs 80
    expect(recruitPartyMember(s, c.id)).toBeNull();
    const back = s.party.find((m) => m.id === c.id)!;
    expect(isPartyMember(back)).toBe(true);
    expect(back.relationship).toBe(85);
  });

  it('rival parties take hall adventurers as they are (relationship, wealth, greed), and saves keep them', () => {
    const s = start();
    for (const a of s.guild.pool) a.character.relationship = 33;
    const ids = new Set(s.guild.pool.map((a) => a.character.id));
    const joined = () => s.guild.rivals.flatMap((p) => p.members).find((m) => ids.has(m.character.id));
    for (let i = 0; i < 200 && !joined(); i++) simulateGuildDay(s, makeRng(i));
    const m = joined()!;
    expect(m.character.relationship).toBe(33);
    expect(m.greed).toBeGreaterThan(0);
    const r = parseSave(serializeSave(s));
    if (!r.ok) throw new Error(r.error);
    expect(r.state.guild.rivals.flatMap((p) => p.members).find((x) => x.character.id === m.character.id)).toEqual(m);
  });
});
