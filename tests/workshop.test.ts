// The Workshop: a carriage for faster travel and more cargo, bettered a step at a time, at the Smithy's rate of work.
import { describe, expect, it } from 'vitest';
import { QUALITIES, SMITHY } from '../src/data/content';
import { GUILD } from '../src/data/guild';
import { CITY_NODE, tripDays } from '../src/data/region';
import type { GameState, WorkshopPart } from '../src/data/types';
import { cargoCapacity } from '../src/game/cargo';
import { createCharacter, makeRng } from '../src/game/character';
import { acceptQuest, advanceDays, canTakeQuest, newCampaign } from '../src/game/city';
import { parseSave, serializeSave } from '../src/game/save';
import { makeCamp, routeTo, setOut, travelSpeed, travelToward, tripSupplies } from '../src/game/travel';
import { cancelWork, carriageBonus, jobName, orderWork, rushWork, rushWorkBlock, workBlock, workDays, workshopDay } from '../src/game/workshop';

const start = (gold = 10000): GameState => {
  const s = newCampaign(createCharacter('Main', '#3d7be0', 'sword_shield'), 'Testers', makeRng(1));
  s.gold = gold;
  return s;
};
const withQuest = (s: GameState, place = 'gallowsGap') => {
  acceptQuest(s, s.guild.board.find((x) => canTakeQuest(s, x))!.id);
  s.quest!.place = place;
  return s;
};
const work = (s: GameState, days: number) => {
  const out: string[] = [];
  for (let i = 0; i < days; i++) out.push(...workshopDay(s));
  return out;
};

describe('the Workshop', () => {
  it('builds a carriage for 1000 gold: +50% Travel Speed and +40 kg Cargo Capacity', () => {
    const s = start();
    const foot = cargoCapacity(s);
    expect(foot).toBe(10);
    expect(travelSpeed(s)).toBe(1);
    expect(orderWork(s, 'speed')).toMatch(/no carriage/);
    expect(orderWork(s, 'carriage')).toBeNull();
    expect(s.gold).toBe(9000);
    expect(orderWork(s, 'carriage')).toMatch(/already working/);
    expect(advanceDays(s, 9, makeRng(2)).join(' ')).not.toMatch(/Workshop/);
    expect(s.carriage).toBeUndefined();
    expect(advanceDays(s, 1, makeRng(3)).join(' ')).toContain('The Workshop finished your carriage: +50% Travel Speed and +40 kg Cargo Capacity');
    expect(s.workshopOrders).toEqual([]);
    expect(travelSpeed(s)).toBe(1.5);
    expect(cargoCapacity(s)).toBe(foot + 40);
    expect(orderWork(s, 'carriage')).toMatch(/already has/);
  });

  it('betters speed to +100% and +150%, and cargo to +80 and +120 kg, for 500 and 1500', () => {
    const s = start();
    s.carriage = { speed: 0, cargo: 0 };
    expect(orderWork(s, 'speed')).toBeNull();
    expect(orderWork(s, 'cargo')).toBeNull();
    expect(s.gold).toBe(9000);
    // Both are worked on at once.
    expect(work(s, 5)).toEqual(['The Workshop finished the work on your carriage: +100% Travel Speed.', 'The Workshop finished the work on your carriage: +80 kg Cargo Capacity.']);
    expect(carriageBonus(s.carriage)).toEqual({ speed: 100, cargo: 80 });
    expect(jobName(s, 'speed')).toBe('+150% Travel Speed');
    orderWork(s, 'speed');
    orderWork(s, 'cargo');
    expect(s.gold).toBe(6000);
    work(s, 14);
    expect(carriageBonus(s.carriage)).toEqual({ speed: 100, cargo: 80 });
    work(s, 1);
    expect(carriageBonus(s.carriage)).toEqual({ speed: 150, cargo: 120 });
    expect(workBlock(s, 'speed')).toMatch(/any better/);
    expect(workBlock(s, 'cargo')).toMatch(/any better/);
    s.gold = 100;
    s.carriage = { speed: 0, cargo: 0 };
    expect(workBlock(s, 'speed')).toMatch(/Not enough gold \(500 needed\)/);
  });

  it('works, and rushes, at the Smithy\'s rate', () => {
    const W = GUILD.workshop;
    for (const [quality, days] of Object.entries(SMITHY.orderDays)) {
      const price = QUALITIES[quality].value;
      const rush = SMITHY.rush[quality];
      for (const job of [W.carriage, ...W.speed, ...W.cargo]) {
        expect(job.days / job.price).toBeCloseTo(days / price);
        expect(job.rush.days / job.price).toBeCloseTo(rush.days / price);
        expect(job.rush.renown / job.price).toBeCloseTo(rush.renown / price);
      }
    }
  });

  it('a rush order costs renown and takes fewer days; an order placed can be rushed later, or cancelled before it starts', () => {
    const s = start();
    s.renown = 100;
    expect(orderWork(s, 'carriage', true)).toBeNull();
    expect([s.gold, s.renown]).toEqual([9000, 20]);
    expect(rushWorkBlock(s, s.workshopOrders[0].id)).toMatch(/already rushed/);
    expect(cancelWork(s, s.workshopOrders[0].id)).toBeNull();
    expect([s.gold, s.renown, s.workshopOrders.length]).toEqual([10000, 100, 0]);
    orderWork(s, 'carriage', true);
    work(s, 4);
    expect(s.carriage).toEqual({ speed: 0, cargo: 0 });
    // Rushed after a day's work: the day counts.
    orderWork(s, 'speed');
    work(s, 1);
    const [o] = s.workshopOrders;
    expect(cancelWork(s, o.id)).toMatch(/already started/);
    expect(rushWork(s, o.id)).toMatch(/Not enough renown \(40 needed\)/);
    s.renown = 50;
    expect(rushWork(s, o.id)).toBeNull();
    expect(s.renown).toBe(10);
    expect(workDays(s, o)).toBe(2);
    work(s, 1);
    expect(s.carriage!.speed).toBe(1);
    expect(orderWork(s, 'cargo', true)).toMatch(/Not enough renown/);
  });

  it('the party gets there faster, and needs fewer supplies for the trip', () => {
    const s = withQuest(start());
    const foot = tripSupplies(s, s.party).nights;
    expect(foot).toBe(tripDays('gallowsGap') - 1);
    s.carriage = { speed: 2, cargo: 0 };
    expect(tripSupplies(s, s.party).nights).toBeLessThan(foot);
    setOut(s);
    const far = routeTo(s.travel!, 'gallowsGap')!.hours;
    travelToward(s, 'gallowsGap', 2);
    expect(far - routeTo(s.travel!, 'gallowsGap')!.hours).toBeCloseTo(2 * 2.5);
  });

  it('work finished while the carriage is on the road waits for it in the city', () => {
    const s = withQuest(start());
    s.carriage = { speed: 0, cargo: 0 };
    orderWork(s, 'speed');
    s.workshopOrders[0].worked = 4;
    setOut(s);
    s.pack = { supplies: 5 };
    expect(makeCamp(s, makeRng(1)).join(' ')).toMatch(/\+100% Travel Speed, from the next time the party sets out/);
    expect(s.carriage.speed).toBe(1);
    expect(travelSpeed(s)).toBe(1.5);
    // Just out of the city, on the first stretch of the road to Crowhaven.
    const to = routeTo({ at: CITY_NODE, members: [] }, 'crowhaven')!.nodes[0];
    s.travel = { at: CITY_NODE, to, along: 0, members: s.travel!.members, carriage: s.travel!.carriage };
    travelToward(s, CITY_NODE);
    expect(s.travel).toBeUndefined();
    expect(travelSpeed(s)).toBe(2);
  });

  it('is kept in the save, and a save from before the Workshop loads without one', () => {
    const s = withQuest(start());
    s.carriage = { speed: 1, cargo: 0 };
    s.renown = 500;
    orderWork(s, 'cargo', true);
    setOut(s);
    const r = parseSave(serializeSave(s));
    if (!r.ok) throw new Error(r.error);
    expect(r.state.carriage).toEqual(s.carriage);
    expect(r.state.travel!.carriage).toEqual(s.carriage);
    expect(r.state.workshopOrders).toEqual(s.workshopOrders);
    const old = JSON.parse(serializeSave(start()));
    delete old.workshopOrders;
    const o = parseSave(JSON.stringify(old));
    if (!o.ok) throw new Error(o.error);
    expect(o.state.workshopOrders).toEqual([]);
    expect(o.state.carriage).toBeUndefined();
    // Work that makes no sense (an upgrade with no carriage, a second order on a part) is refunded.
    const odd = start(100);
    const order = (part: WorkshopPart, id: string) => ({ id, part, worked: 0, paid: 500, day: 1 });
    odd.workshopOrders = [order('speed', 'a'), order('carriage', 'b'), order('carriage', 'c')];
    const p = parseSave(serializeSave(odd));
    if (!p.ok) throw new Error(p.error);
    expect(p.state.workshopOrders.map((x) => x.id)).toEqual(['b']);
    expect(p.state.gold).toBe(1100);
  });
});
