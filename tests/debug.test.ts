// Debug mode's refreshes: a new crowd in the guild hall, a new stock at the slave market.
import { describe, expect, it } from 'vitest';
import { GUILD } from '../src/data/guild';
import { createCharacter, makeRng } from '../src/game/character';
import { newCampaign, refreshMarket } from '../src/game/city';
import { refreshHall } from '../src/game/guild';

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
});
