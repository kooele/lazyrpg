// Debug mode: a new crowd in the guild hall, a new stock at the slave market, and a member's level, XP and traits set by hand.
import { describe, expect, it } from 'vitest';
import { SKILLS, xpToNext } from '../src/data/content';
import { GUILD } from '../src/data/guild';
import { createCharacter, freePoints, makeRng } from '../src/game/character';
import { newCampaign, refreshMarket } from '../src/game/city';
import { DEBUG_MAX_LEVEL, setLevel, setXp } from '../src/game/debug';
import { refreshHall } from '../src/game/guild';
import { parseSave, serializeSave } from '../src/game/save';
import { setTraits } from '../src/game/traits';

const start = () => newCampaign(createCharacter('Main', '#3d7be0', 'sword_shield'), 'Testers', makeRng(1));

describe('debug mode', () => {
  it('Refresh Hall replaces everyone in the guild hall, with names apart from the party and rivals', () => {
    const s = start();
    const before = new Set(s.guild.pool.map((a) => a.character.id));
    refreshHall(s, makeRng(7));
    expect(s.guild.pool).toHaveLength(GUILD.simulation.poolTarget);
    expect(s.guild.pool.some((a) => before.has(a.character.id))).toBe(false);
    const names = s.guild.pool.map((a) => a.character.name);
    expect(new Set(names).size).toBe(names.length);
    const taken = new Set([...s.party.map((c) => c.name), ...s.guild.rivals.flatMap((p) => p.members.map((m) => m.character.name))]);
    expect(names.some((n) => taken.has(n))).toBe(false);
  });

  it('Refresh Market restocks the slave market and keeps its prices', () => {
    const s = start();
    s.market.priceIndex = 1.2;
    const before = new Set(s.market.slaves.map((o) => o.character.id));
    refreshMarket(s, makeRng(7));
    const [lo, hi] = GUILD.market.stock;
    expect(s.market.slaves.length).toBeGreaterThanOrEqual(lo);
    expect(s.market.slaves.length).toBeLessThanOrEqual(hi);
    expect(s.market.slaves.some((o) => before.has(o.character.id))).toBe(false);
    expect(s.market.priceIndex).toBe(1.2);
  });

  it('sets a level: XP starts over, and going down unlearns what no longer fits but keeps the gear', () => {
    const s = start();
    const c = s.party[0];
    c.xp = 50;
    setLevel(c, 10);
    expect([c.level, c.xp]).toEqual([10, 0]);
    c.skillIds = ['charge', 'engage', 'blitz'];
    c.passiveIds = ['surge'];
    c.body = { health: 4 };
    const { weapon, armor } = c;
    setLevel(c, 2);
    expect(c.level).toBe(2);
    expect(c.skillIds.every((id) => SKILLS[id].level <= 2)).toBe(true);
    expect(freePoints(c)).toBeGreaterThanOrEqual(0);
    expect([c.weapon, c.armor]).toEqual([weapon, armor]);
    setLevel(c, 0);
    expect(c.level).toBe(1);
    setLevel(c, 1000);
    expect(c.level).toBe(DEBUG_MAX_LEVEL);
    expect(parseSave(serializeSave(s))).toMatchObject({ ok: true });
  });

  it('sets XP: enough for the next level or more levels up, and the rest carries over', () => {
    const c = start().party[0];
    setLevel(c, 3);
    setXp(c, xpToNext(3) - 1);
    expect([c.level, c.xp]).toEqual([3, xpToNext(3) - 1]);
    setXp(c, xpToNext(3) + xpToNext(4) + 7);
    expect([c.level, c.xp]).toEqual([5, 7]);
    setXp(c, 1e300);
    expect([c.level, c.xp]).toEqual([DEBUG_MAX_LEVEL, xpToNext(DEBUG_MAX_LEVEL) - 1]);
    setXp(c, -5);
    expect(c.xp).toBe(0);
  });

  it('sets traits: those still there stay hidden, new ones are known', () => {
    const c = start().party[0];
    c.traits = ['superstitious', 'brawny'];
    c.hiddenTraits = ['superstitious', 'brawny'];
    setTraits(c, ['superstitious', 'duelist']);
    expect([c.traits, c.hiddenTraits]).toEqual([['superstitious', 'duelist'], ['superstitious']]);
    setTraits(c, ['duelist']);
    expect(c.hiddenTraits).toBeUndefined();
    setTraits(c, ['duelist', 'superstitious']);
    expect(c.hiddenTraits).toBeUndefined();
  });
});
