import { describe, expect, it } from 'vitest';
import { GUILD } from '../src/data/guild';
import type { GameState } from '../src/data/types';
import { createCharacter, makeRng } from '../src/game/character';
import { acceptQuest, advanceDay, canTakeQuest, forecastNight, innCost, newCampaign } from '../src/game/city';
import { foodMorale, lodgingMorale } from '../src/game/condition';
import { parseSave, serializeSave } from '../src/game/save';
import { packOf } from '../src/game/cargo';
import { buySupplies, eatSupplies, marketBlock, suppliesRoom } from '../src/game/supplies';
import { innBlock, makeCamp, setOut, travelToward, tripSupplies } from '../src/game/travel';

const start = (seed = 1): GameState => newCampaign(createCharacter('Main', '#3d7be0', 'sword_shield'), 'Testers', makeRng(seed));

describe('supplies', () => {
  it('are bought in the city, up to the party\'s cargo capacity, for gold', () => {
    const s = start();
    s.gold = 1000;
    expect(packOf(s).supplies).toBe(0);
    expect(buySupplies(s, 3)).toBeNull();
    expect(packOf(s).supplies).toBe(3);
    expect(s.gold).toBe(1000 - 3 * GUILD.travel.supplyPrice);
    // Each member in the lineup carries cargo.perMember.
    expect(buySupplies(s, 999)).toBeNull();
    expect(packOf(s).supplies * GUILD.travel.cargo.supply).toBe(GUILD.travel.cargo.perMember * s.lineup.length);
    expect(suppliesRoom(s)).toBe(0);
    expect(buySupplies(s, 1)).toMatch(/can't carry any more/);
    // Kept in the save.
    const r = parseSave(serializeSave(s));
    if (!r.ok) throw new Error(r.error);
    expect(r.state.pack).toEqual(s.pack);
  });

  it('can\'t be bought on the road, except at a settlement', () => {
    const s = start();
    s.gold = 1000;
    acceptQuest(s, s.guild.board.find((x) => canTakeQuest(s, x))!.id);
    s.quest!.place = 'gallowsGap';
    setOut(s);
    expect(marketBlock(s)).toBeNull(); // still at the city gate
    travelToward(s, 'millbrook');
    expect(marketBlock(s)).toMatch(/settlements/);
    expect(innBlock(s)).toMatch(/no inn/);
    s.travel = { at: 'kestrel', members: s.travel!.members };
    expect(marketBlock(s)).toBeNull();
    expect(innBlock(s)).toBeNull();
  });

  it('feed each traveller for a night camped; without them, they go hungry', () => {
    const s = start();
    const main = s.party.find((c) => c.id === s.mainId)!;
    s.pack = { supplies: 1 };
    const { fed, hungry } = eatSupplies(s, [main, main]);
    expect(fed.length).toBe(1);
    expect(hungry.length).toBe(1);
    expect(packOf(s).supplies).toBe(0);
  });

  it('a night camped is the stables and poor food; a night at an inn costs gold and eats none', () => {
    const s = start();
    s.gold = 1000;
    const main = s.party.find((c) => c.id === s.mainId)!;
    s.pack = { supplies: 3 };
    main.morale = 60;
    const camped = foodMorale(main, GUILD.travel.roadFood) + lodgingMorale(main, 'stables');
    advanceDay(s, makeRng(1), 'road', [s.mainId]);
    expect(packOf(s).supplies).toBe(2);
    expect(main.morale).toBe(60 + camped);
    // Hungry: worse by hungryMorale.
    s.pack = { supplies: 0 };
    main.morale = 60;
    expect(forecastNight(s).supplies.hungry).toBe(0); // in the city: nobody on the road
    advanceDay(s, makeRng(1), 'road', [s.mainId]);
    expect(main.morale).toBe(60 + camped - GUILD.travel.hungryMorale);
    // The inn: its price, its room and food for Morale, no supplies.
    s.pack = { supplies: 3 };
    main.morale = 60;
    const gold = s.gold;
    const cost = innCost(s, [s.mainId]);
    expect(cost).toBe(GUILD.inns[GUILD.travel.innTier].pricePerPerson + GUILD.food[GUILD.travel.innFood].pricePerPerson);
    advanceDay(s, makeRng(1), 'road', [s.mainId], { inn: true });
    expect(packOf(s).supplies).toBe(3);
    expect(gold - s.gold).toBeGreaterThanOrEqual(cost);
    expect(main.morale).toBe(60 + foodMorale(main, GUILD.travel.innFood) + lodgingMorale(main, GUILD.travel.innTier));
  });

  it('a trip needs a supply per member per night, and Make Camp at a settlement can be at the inn', () => {
    const s = start();
    s.gold = 1000;
    acceptQuest(s, s.guild.board.find((x) => canTakeQuest(s, x))!.id);
    s.quest!.place = 'gallowsGap';
    const trip = tripSupplies(s, s.party);
    expect(trip.nights).toBeGreaterThan(0);
    expect(trip.needed).toBe(trip.nights * s.party.length);
    setOut(s);
    s.travel = { at: 'arlenn', members: s.travel!.members };
    s.pack = { supplies: 4 };
    makeCamp(s, makeRng(1), { inn: true });
    expect(packOf(s).supplies).toBe(4);
    makeCamp(s, makeRng(1));
    expect(packOf(s).supplies).toBe(4 - s.travel!.members.length);
  });
});
