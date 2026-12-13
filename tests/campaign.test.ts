import { describe, expect, it } from 'vitest';
import type { GameState } from '../src/data/types';
import { oddJobsGold } from '../src/data/guild';
import { DEFAULT_CAMPAIGN, enemyBoost, gainFor, incomeFor } from '../src/game/campaign';
import { createCharacter, makeRng } from '../src/game/character';
import { advanceDays, newCampaign } from '../src/game/city';
import { makeUnit } from '../src/game/battle';
import { parseSave, serializeSave } from '../src/game/save';
import { useCrystals } from '../src/game/inventory';

const start = (campaign = DEFAULT_CAMPAIGN): GameState =>
  newCampaign(createCharacter('Main', '#3d7be0', 'sword_shield'), 'Testers', makeRng(1), campaign);

describe('campaign difficulty', () => {
  it('a new campaign keeps its difficulty, Normal by default', () => {
    expect(start().campaign).toEqual(DEFAULT_CAMPAIGN);
    const hard = start({ speed: 'slow', strategy: 'hard', tactics: 'veryHard' });
    expect(hard.campaign).toEqual({ speed: 'slow', strategy: 'hard', tactics: 'veryHard' });
  });

  it('Game Speed cuts XP and renown gains', () => {
    expect(gainFor(start(), 100)).toBe(100);
    expect(gainFor(start({ ...DEFAULT_CAMPAIGN, speed: 'slow' }), 100)).toBe(50);
    expect(gainFor(start({ ...DEFAULT_CAMPAIGN, speed: 'verySlow' }), 100)).toBe(25);
  });

  it('Strategy Layer cuts income', () => {
    expect(incomeFor(start(), 100)).toBe(100);
    expect(incomeFor(start({ ...DEFAULT_CAMPAIGN, strategy: 'hard' }), 100)).toBe(80);
    expect(incomeFor(start({ ...DEFAULT_CAMPAIGN, strategy: 'veryHard' }), 100)).toBe(60);
  });

  it('Tactical Layer raises enemy Health, P.Atk, M.Atk and Defense only', () => {
    expect(enemyBoost(start())).toBe(0);
    const s = start({ ...DEFAULT_CAMPAIGN, tactics: 'hard' });
    expect(enemyBoost(s)).toBe(0.25);
    const c = createCharacter('Foe', '#c0392b', 'sword_shield');
    const base = makeUnit(c, 'enemy', { x: 0, y: 0 }).stats;
    const boosted = makeUnit(c, 'enemy', { x: 0, y: 0 }, 0, enemyBoost(s)).stats;
    // (Within rounding: both are rounded once more for the character's condition.)
    for (const k of ['health', 'pAtk', 'mAtk', 'defense'] as const) expect(Math.abs(boosted[k] - base[k] * 1.25)).toBeLessThanOrEqual(1);
    for (const k of ['mana', 'resist', 'movement', 'vision'] as const) expect(boosted[k]).toBe(base[k]);
  });

  it('odd jobs pay less on a harder Strategy Layer', () => {
    const gold = (strategy: 'normal' | 'veryHard') => {
      const s = start({ ...DEFAULT_CAMPAIGN, strategy });
      s.schedule[s.mainId] = 'oddJobs';
      const before = s.gold;
      advanceDays(s, 1, makeRng(3));
      return s.gold - before;
    };
    // Food and lodging cost the same both times: the difference is 40% of a day of odd jobs.
    expect(gold('normal') - gold('veryHard')).toBe(oddJobsGold() - Math.round(oddJobsGold() * 0.6));
  });

  it('crystals give less XP on a slower Game Speed', () => {
    const s = start({ ...DEFAULT_CAMPAIGN, speed: 'verySlow' });
    s.inventory.push({ id: 'cr1', kind: 'crystal', name: 'Crystal', value: 100 } as GameState['inventory'][number]);
    const r = useCrystals(s, s.mainId, ['cr1']);
    expect(typeof r === 'object' && r.xp).toBe(25);
  });

  it('saves keep the difficulty; saves without it load on Normal', () => {
    const s = start({ speed: 'verySlow', strategy: 'veryHard', tactics: 'hard' });
    const r = parseSave(serializeSave(s));
    expect(r.ok && r.state.campaign).toEqual(s.campaign);
    const file = JSON.parse(serializeSave(s));
    delete file.campaign;
    const old = parseSave(JSON.stringify(file));
    expect(old.ok && old.state.campaign).toEqual(DEFAULT_CAMPAIGN);
    file.campaign = { speed: 'fast', strategy: 'normal', tactics: 'normal' };
    expect(parseSave(JSON.stringify(file)).ok).toBe(false);
  });
});
