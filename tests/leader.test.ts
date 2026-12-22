// The party's leader can die: another member takes over, or the game is over (src/game/leader.ts).
import { describe, expect, it } from 'vitest';
import type { Character, GameState } from '../src/data/types';
import { createCharacter, makeRng } from '../src/game/character';
import { acceptQuest, canTakeQuest, leaderAwayBlock, newCampaign, resolveQuest } from '../src/game/city';
import { memberContract, slaveContract } from '../src/game/contracts';
import { isGameOver, leaderTerms, nameLeader, needsLeader } from '../src/game/leader';
import { randomAdventurer } from '../src/game/people';
import { parseSave, serializeSave } from '../src/game/save';
import { questSite, returnHome, setOut, travelToward, travellers } from '../src/game/travel';

const start = (): GameState => newCampaign(createCharacter('Main', '#3d7be0', 'sword_shield'), 'Testers', makeRng(1));
function join(s: GameState, slave = false): Character {
  const c = randomAdventurer(4, makeRng(s.party.length + 5));
  c.traits = ['hardy'];
  c.hiddenTraits = ['hardy'];
  c.relationship = 40;
  c.contract = slave ? slaveContract('market', 100, 60) : memberContract({ basePay: 20, lootPct: 10, termWeeks: 4 }, s.day, 1);
  s.party.push(c);
  return c;
}
/** The party at its quest site, everyone in the lineup along. */
function atQuest(s: GameState): void {
  acceptQuest(s, s.guild.board.find((x) => canTakeQuest(s, x))!.id);
  s.quest!.place = 'holm';
  setOut(s);
  travelToward(s, questSite(s.quest!));
}
const died = (c: { id: string }) => ({ id: c.id, lowestHp: 0, fell: true, fate: 'bledOut' as const });
const fine = (c: { id: string }) => ({ id: c.id, lowestHp: 1, fell: false });

describe('the party leader', () => {
  it('dies like anyone else; a member named in their place leads, their contract over and their savings the party\'s', () => {
    const s = start();
    const c = join(s);
    c.wealth = 70;
    s.lineup = [s.mainId, c.id];
    s.smithyOrders.push({ id: 'o1', kind: 'weapon', type: 'spear', quality: 'fine', worked: 0, paid: 500, day: 1, owner: c.id });
    expect(needsLeader(s)).toBe(false);
    expect(nameLeader(s, c.id)).toMatch(/has a leader/);
    atQuest(s);
    resolveQuest(s, 'victory', makeRng(3), [died(s.party[0]), fine(c)], [], undefined, 2, 1);
    expect(s.party.map((m) => m.id)).toEqual([c.id]);
    expect([needsLeader(s), isGameOver(s)]).toEqual([true, false]);
    // A save made just then loads, still waiting for a leader.
    const r = parseSave(serializeSave(s));
    if (!r.ok) throw new Error(r.error);
    expect(needsLeader(r.state)).toBe(true);
    const gold = s.gold;
    expect(leaderTerms(c)).toMatch(/contract ends/);
    expect(nameLeader(s, 'nobody')).toMatch(/No such/);
    expect(nameLeader(s, c.id)).toBeNull();
    expect(s.mainId).toBe(c.id);
    expect(s.gold).toBe(gold + 70);
    expect(c).toMatchObject({ contract: { type: 'main' }, traits: ['hardy'] });
    expect([c.wealth, c.relationship, c.hiddenTraits]).toEqual([undefined, undefined, undefined]);
    expect(s.smithyOrders[0]).toMatchObject({ for: c.id });
    expect(s.smithyOrders[0].owner).toBeUndefined();
    // The leader now: hiring waits for them, and they take no cut of the quest they bring home.
    expect(leaderAwayBlock(s)).toMatch(new RegExp(c.name));
    expect(returnHome(s).join(' ')).not.toMatch(/takes/);
    const saved = parseSave(serializeSave(s));
    if (!saved.ok) throw new Error(saved.error);
    expect(saved.state.mainId).toBe(c.id);
  });

  it('a slave can lead too, and goes free', () => {
    const s = start();
    const c = join(s, true);
    s.party = [c];
    s.lineup = [];
    expect(leaderTerms(c)).toMatch(/go free/);
    expect(nameLeader(s, c.id)).toBeNull();
    expect(c.contract).toEqual({ type: 'main' });
    expect(s.log.at(-1)!.text).toMatch(/a slave no more/);
  });

  it('someone at home can take over from a party that never came back', () => {
    const s = start();
    const home = join(s);
    s.lineup = [s.mainId];
    atQuest(s);
    resolveQuest(s, 'defeat', makeRng(3), [died(s.party[0])], [], undefined, 2, 0);
    expect(travellers(s)).toEqual([]);
    expect(nameLeader(s, home.id)).toBeNull();
    expect(returnHome(s).join(' ')).toMatch(/Nobody came back/);
    expect(s.quest).toBeNull();
  });

  it('with nobody left in the party, the game is over', () => {
    const s = start();
    atQuest(s);
    resolveQuest(s, 'defeat', makeRng(3), [died(s.party[0])], [], undefined, 2, 0);
    expect([needsLeader(s), isGameOver(s)]).toEqual([true, true]);
    // What the game over screen sums up: the quest counts as failed.
    returnHome(s);
    expect(s.progress).toMatchObject({ victories: 0, defeats: 1 });
  });

  it('saves from before drop the main character\'s old trait', () => {
    const s = start();
    const old = JSON.parse(serializeSave(s));
    old.party[0].traits = ['hardy', 'protagonist'];
    const r = parseSave(JSON.stringify(old));
    if (!r.ok) throw new Error(r.error);
    expect(r.state.party[0].traits).toEqual(['hardy']);
    old.party[0].traits = ['protagonist'];
    const bare = parseSave(JSON.stringify(old));
    expect(bare.ok && bare.state.party[0].traits).toBeUndefined();
    // A leader the save doesn't call one doesn't load.
    old.mainId = 'someone';
    expect(parseSave(JSON.stringify(old)).ok).toBe(false);
  });
});
