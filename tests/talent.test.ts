import { describe, expect, it } from 'vitest';
import { GUILD } from '../src/data/guild';
import { STAT_CONFIG, parseStatConfig } from '../src/data/stats';
import { TALENT_GRADES, type Talent } from '../src/data/types';
import { createCharacter, deriveStats, levelStats, makeRng } from '../src/game/character';
import { contractDemand, slaveTax, slaveValue, talentPriceFactor } from '../src/game/contracts';
import { newCampaign } from '../src/game/city';
import { randomAdventurer } from '../src/game/people';
import { parseSave, serializeSave } from '../src/game/save';
import { overallTalent, overallTalentLabel, rollTalent, rollTalents, talentStats } from '../src/game/talent';

const all = (g: Talent) => Object.fromEntries(talentStats().map((k) => [k, g]));

describe('talent', () => {
  it('growth rates and roll weights come from stats.json', () => {
    expect(STAT_CONFIG.talent.growthRate).toEqual({ S: 1.6, A: 1.4, B: 1.2, C: 1, D: 0.8, F: 0.6 });
    expect(STAT_CONFIG.talent.weight).toEqual({ S: 5, A: 10, B: 20, C: 40, D: 20, F: 5 });
    expect(STAT_CONFIG.talent.chance).toEqual({ S: 0.05, A: 0.1, B: 0.2, C: 0.4, D: 0.2, F: 0.05 });
    expect(talentStats()).toEqual(['health', 'mana', 'pAtk', 'mAtk']);
    expect(talentStats()).toEqual(STAT_CONFIG.talent.stats);
  });

  it('weights become chances (any total); a grade left out never comes up', () => {
    const cfg = (weight: unknown) => parseStatConfig({ ...JSON.parse(JSON.stringify(STAT_CONFIG)), talent: { growthRate: STAT_CONFIG.talent.growthRate, weight } });
    expect(cfg({ S: 1, A: 1, B: 1, C: 1, D: 0, F: 0 }).talent.chance).toEqual({ S: 0.25, A: 0.25, B: 0.25, C: 0.25, D: 0, F: 0 });
    const onlyS = cfg({ S: 3 });
    expect(onlyS.talent.chance.S).toBe(1);
    expect(rollTalent(makeRng(1), onlyS)).toBe('S');
    expect(() => cfg({ S: 0 })).toThrow(/talent.weight/);
    expect(() => cfg({ S: -1, C: 5 })).toThrow(/talent.weight.S/);
    const withStats = (stats: unknown) => parseStatConfig({ ...JSON.parse(JSON.stringify(STAT_CONFIG)), talent: { ...STAT_CONFIG.talent, stats } });
    expect(withStats(['mAtk', 'health']).talent.stats).toEqual(['health', 'mAtk']);
    expect(() => withStats(['luck'])).toThrow(/unknown stat/);
    expect(() => withStats(['movement'])).toThrow(/doesn't grow/);
  });

  it('scales level growth by grade (C = 100%, S = 160%, F = 60%)', () => {
    const def = STAT_CONFIG.base.defense;
    const res = STAT_CONFIG.base.resist;
    expect(levelStats(5)).toMatchObject({ health: 700, mana: 280, pAtk: 140, defense: def + 8, resist: res + 8 });
    expect(levelStats(5, all('C'))).toEqual(levelStats(5));
    expect(levelStats(5, all('S'))).toMatchObject({ health: 820, mana: 328, pAtk: 164, mAtk: 164, movement: 16 });
    // Armor and Resist have no talent: they grow the same for everyone.
    for (const g of TALENT_GRADES) expect(levelStats(5, { ...all(g), defense: g, resist: g })).toMatchObject({ defense: def + 8, resist: res + 8 });
    expect(levelStats(5, all('F'))).toMatchObject({ health: 620, mana: 248, pAtk: 124 });
    expect(levelStats(1, all('S'))).toEqual(levelStats(1)); // talent only affects growth
    const c = createCharacter('T', '#3d7be0', 'sword', undefined, { health: 'A', pAtk: 'D' });
    c.level = 3;
    // Plus the Crude Sword's 12 P.Atk (armor adds no Health).
    expect(deriveStats(c)).toMatchObject({ health: 500 + 140, pAtk: 100 + 16 + 12 });
  });

  it('rolls grades with the configured odds', () => {
    const rng = makeRng(42);
    const n = 20000;
    const counts = Object.fromEntries(TALENT_GRADES.map((g) => [g, 0])) as Record<Talent, number>;
    for (let i = 0; i < n; i++) counts[rollTalent(rng)] += 1;
    for (const g of TALENT_GRADES) expect(counts[g] / n).toBeCloseTo(STAT_CONFIG.talent.chance[g], 1);
    expect(Object.keys(rollTalents(rng))).toEqual(talentStats());
    expect(randomAdventurer(3, makeRng(1)).talents).toBeDefined();
  });

  it('overall talent is the grade nearest the average growth rate', () => {
    expect(overallTalent({})).toBe('C');
    expect(overallTalent({ talents: all('S') })).toBe('S');
    expect(overallTalent({ talents: { health: 'S', mana: 'C', pAtk: 'B', mAtk: 'C' } })).toBe('B'); // 1.2
  });

  it('the overall label adds + or - in the outer quarters of a grade\'s band', () => {
    const t = (...g: Talent[]) => ({ talents: { health: g[0], mana: g[1], pAtk: g[2], mAtk: g[3] } });
    expect(overallTalentLabel({})).toBe('C');
    expect(overallTalentLabel({ talents: all('S') })).toBe('S'); // nothing above S
    expect(overallTalentLabel({ talents: all('F') })).toBe('F'); // nothing below F
    // The plain grade is the middle half of its band (within 5% of its rate); + and - the outer quarters.
    expect(overallTalentLabel(t('S', 'S', 'S', 'A'))).toBe('S'); // 1.55
    expect(overallTalentLabel(t('S', 'S', 'S', 'B'))).toBe('A+'); // 1.5: halfway, rounds to A
    expect(overallTalentLabel(t('A', 'A', 'A', 'S'))).toBe('A'); // 1.45
    expect(overallTalentLabel(t('B', 'C', 'C', 'C'))).toBe('C'); // 1.05
    expect(overallTalentLabel(t('D', 'C', 'C', 'C'))).toBe('C'); // 0.95
    expect(overallTalentLabel(t('A', 'C', 'C', 'D'))).toBe('C'); // 1.05
    expect(overallTalentLabel(t('D', 'D', 'C', 'C'))).toBe('C-'); // 0.9: halfway, rounds to C
    expect(overallTalentLabel(t('B', 'B', 'C', 'C'))).toBe('C+'); // 1.1: halfway, rounds to C
    expect(overallTalentLabel(t('B', 'B', 'B', 'C'))).toBe('B'); // 1.15
    expect(overallTalentLabel(t('B', 'B', 'B', 'B'))).toBe('B');
  });

  it('talented adventurers cost more', () => {
    expect(talentPriceFactor({})).toBe(1);
    // The average stat growth rate: all S grows 60% faster than all C, so it costs 60% more per level.
    expect(talentPriceFactor({ talents: all('S') })).toBeCloseTo(1.6);
    expect(talentPriceFactor({ talents: all('F') })).toBeCloseTo(0.6);
    const s = talentPriceFactor({ talents: all('A') });
    expect(contractDemand(3, 1, 4, 0, s)).toBeGreaterThan(contractDemand(3, 1, 4));
    expect(slaveValue({ level: 3, talents: all('A') })).toBeGreaterThan(slaveValue({ level: 3 }));
    // Slave value 400 + 50 x level x talent; contract worth 20 x level x talent (x1.1 at 4 weeks); slave tax weeklyTaxShare of the slave's value.
    expect(slaveValue({ level: 10 })).toBe(900);
    expect(slaveValue({ level: 10, talents: all('S') })).toBeCloseTo(1200);
    expect(contractDemand(10, 1, 2)).toBe(200);
    expect(contractDemand(10, 1, 2, 0, 1.6)).toBeCloseTo(320);
    expect(contractDemand(10, 1, 4)).toBeCloseTo(220);
    for (const level of [1, 5, 10, 20]) expect(slaveTax({ level })).toBe(Math.round(slaveValue({ level }) * GUILD.slave.weeklyTaxShare));
  });

  it('talents survive a save and load; bad grades are rejected; no talents are all C', () => {
    const main = createCharacter('Main', '#3d7be0', 'bow', undefined, { health: 'S', mana: 'A', pAtk: 'F', mAtk: 'B' });
    const state = newCampaign(main, 'Testers', makeRng(3));
    const r = parseSave(serializeSave(state));
    expect(r.ok && r.state.party[0].talents).toEqual(main.talents);
    expect(r.ok && r.state.guild.pool.every((a) => a.character.talents)).toBe(true);

    const file = JSON.parse(serializeSave(state));
    file.party[0].talents.health = 'Z';
    const bad = parseSave(JSON.stringify(file));
    expect(bad.ok).toBe(false);
    expect(!bad.ok && bad.error).toMatch(/talents.health/);

    delete file.party[0].talents;
    const old = parseSave(JSON.stringify(file));
    expect(old.ok && old.state.party[0].talents).toBeUndefined();
    expect(old.ok && overallTalent(old.state.party[0])).toBe('C');
  });
});
