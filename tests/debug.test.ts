// Debug mode's refreshes (the quest board, the guild hall, the slave market) and party member edits.
import { describe, expect, it } from 'vitest';
import { GUILD } from '../src/data/guild';
import { xpToNext } from '../src/data/content';
import { createCharacter, freePoints, makeRng } from '../src/game/character';
import { newCampaign, refreshBoard, refreshMarket } from '../src/game/city';
import { debugSet } from '../src/game/debug';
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

  it('Refresh Board puts up new quests in place of the old ones', () => {
    const s = start();
    const before = new Set(s.guild.board.map((q) => q.id));
    refreshBoard(s, makeRng(7));
    expect(s.guild.board.length).toBeGreaterThan(0);
    expect(s.guild.board.some((q) => before.has(q.id))).toBe(false);
  });

  it('sets a member\'s level and XP, keeping skill points within the level', () => {
    const c = createCharacter('Main', '#3d7be0', 'sword_shield');
    debugSet(c, 'level', 10);
    expect(c.level).toBe(10);
    debugSet(c, 'xp', xpToNext(10) + 5);
    expect([c.level, c.xp]).toEqual([11, 5]);
    c.body = { health: freePoints(c) };
    debugSet(c, 'level', 1);
    expect(c.level).toBe(1);
    expect(c.xp).toBeLessThan(xpToNext(1));
    expect(freePoints(c)).toBeGreaterThanOrEqual(0);
  });

  it('sets Health, Morale and relationship within 0-100', () => {
    const c = createCharacter('Main', '#3d7be0', 'sword_shield');
    debugSet(c, 'health', 40);
    debugSet(c, 'morale', 250);
    debugSet(c, 'relationship', -5);
    expect([c.health, c.morale, c.relationship]).toEqual([40, 100, 0]);
  });
});
