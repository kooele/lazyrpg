import { GUILD } from '../src/data/guild';
import { ENEMIES } from '../src/data/enemies';
import { describe, expect, it } from 'vitest';
import { buildCharacter, BUILDS } from '../src/game/reference';
import { SKILLS, skillPointsForLevel } from '../src/data/content';
import { rankOf, treePoints } from '../src/game/character';
import { duelLevel, duelSkillFactor, enemyFighter, skillFactor, fighterValue, questFighters, worth, partyFighters, partyStrength, powerRatio, questSkulls, questStrength, referenceGearMultiplier, referenceParty, rulerParty, skullsAtLevel, strengthAt, typicalLevel, typicalScore, winChance } from '../src/game/power';
import { talentScore } from '../src/game/talent';

const party = (level: number, quality = 'crude', talent: Parameters<typeof buildCharacter>[2] = 'profile', size = 4) =>
  ['guardian', 'caster', 'archer', 'cleric', 'bruiser'].slice(0, size).map((b) => buildCharacter(b, level, talent, quality));

describe('strength model', () => {
  it('reference builds average a B talent', () => {
    for (const b of Object.values(BUILDS)) expect(talentScore({ talents: b.talents })).toBeCloseTo(1.2, 5);
  });

  it('reference builds rank their skills as a player would, spending every point', () => {
    for (const b of Object.keys(BUILDS)) {
      for (let L = 1; L <= 30; L++) {
        const c = buildCharacter(b, L, 'profile', 'common');
        const body = Object.values(c.body ?? {}).reduce((a, v) => a + (v ?? 0), 0);
        expect(treePoints(c) + (c.passiveIds?.length ?? 0) + body, `${b} L${L}`).toBe(skillPointsForLevel(L));
        for (const id of c.skillIds) expect(rankOf(c, id), `${b} L${L} ${id}`).toBeLessThanOrEqual(SKILLS[id].maxRank);
      }
      // By the middle levels every build has ranked something up.
      expect(Object.keys(buildCharacter(b, 12, 'profile', 'common').skillRanks ?? {}).length, b).toBeGreaterThan(0);
    }
  });

  it("the model's skill factors are the duel ones times the group battles' correction", () => {
    for (const [level, c] of GUILD.strength.skillGroupCorrection) expect(skillFactor('guardian', level) / duelSkillFactor('guardian', level), `level ${level}`).toBeCloseTo(c, 5);
    expect(skillFactor('caster', 25) / duelSkillFactor('caster', 25)).toBeCloseTo(GUILD.strength.skillGroupCorrection.at(-1)![1], 5);
  });

  it('the reference party is its own even match, at its own level', () => {
    for (const L of [1, 4.5, 10, 17, 25]) {
      expect(powerRatio(referenceParty(L), referenceParty(L))).toBeCloseTo(1, 5);
      expect(strengthAt(referenceParty(L))).toBeCloseTo(L, 1);
    }
  });

  it("reference gear is the average of hall adventurers' (10% / 4% / 1.6% a level, at least Common / Fine / Masterwork)", () => {
    expect(referenceGearMultiplier(1)).toBeCloseTo(1.228, 5); // 90% Crude, 6% Common, 2.4% Fine, 1.6% Masterwork
    expect(referenceGearMultiplier(5)).toBeCloseTo(2.14, 5);
    expect(referenceGearMultiplier(10)).toBeCloseTo(3.28, 5);
    expect(referenceGearMultiplier(20)).toBeCloseTo(4.56, 5);
    expect(referenceGearMultiplier(70)).toBeCloseTo(7, 5); // all Masterwork
  });

  it('level, talent, gear and numbers all add strength', () => {
    const s = (...a: Parameters<typeof party>) => partyStrength(party(...a));
    expect(s(10)).toBeGreaterThan(s(8));
    expect(s(10, 'common')).toBeGreaterThan(s(10, 'crude'));
    expect(s(10, 'masterwork')).toBeGreaterThan(s(10, 'fine'));
    expect(s(10, 'crude', 'A')).toBeGreaterThan(s(10, 'crude', 'C'));
    expect(s(10, 'crude', 'profile', 5)).toBeGreaterThan(s(10, 'crude', 'profile', 4));
    expect(s(10, 'crude', 'profile', 3)).toBeLessThan(s(10, 'crude', 'profile', 4));
  });

  it('numbers count almost twice: twice the fighters is 2^numbersExponent (about 3.4) times the power', () => {
    const one = partyFighters(party(8).slice(0, 2));
    expect(powerRatio([...one, ...one], one)).toBeCloseTo(2 ** GUILD.strength.numbersExponent, 1);
  });

  it('bigger groups and stronger types make stronger quests', () => {
    expect(questStrength({ mix: { bandit: 6 } })).toBeGreaterThan(questStrength({ mix: { bandit: 4 } }));
    expect(questStrength({ mix: { mercenary: 4 } })).toBeGreaterThan(questStrength({ mix: { bandit: 4 } }));
    expect(questSkulls({ mix: { bandit: 4, bandit_chief: 1 } })).toBeGreaterThan(questSkulls({ mix: { bandit: 4 } }));
  });

  it("skulls: a group's skulls are those of the typical quest of the level it is typical for", () => {
    for (const mix of [{ giant_rat: 3 }, { bandit: 4 }, { orc: 5, orc_warchief: 1 }] as Record<string, number>[]) {
      const g = questFighters({ mix });
      const L = typicalLevel(g);
      expect(winChance(powerRatio(rulerParty(L), g))).toBeCloseTo(typicalScore(L), 2);
      expect(questSkulls({ mix })).toBeCloseTo(skullsAtLevel(L), 6);
    }
    // Half a skull a level: the typical quest at level 1 is half a skull, at level 10 about 5, at level 20 about 10.
    expect(skullsAtLevel(1)).toBeCloseTo(0.5, 2);
    expect(skullsAtLevel(10)).toBeCloseTo(5.05, 2);
    expect(skullsAtLevel(20)).toBeCloseTo(10.02, 2);
  });

  it("a quest type scales its enemies' power: all of them, a lone one more, and some enemy types by a threat of their own", () => {
    const { threatScale, aloneScale } = GUILD.questTypes;
    const scale = (mix: Record<string, number>, type: 'assault' | 'defense', i = 0) => (questFighters({ mix, type })[i].factor! / questFighters({ mix })[i].factor!) ** 2;
    const own = (id: string, type: 'assault' | 'defense') => ENEMIES[id].threat?.[type] ?? 1;
    for (const type of ['assault', 'defense'] as const) {
      expect(scale({ young_dragon: 1, kobold: 6 }, type)).toBeCloseTo(threatScale[type] * own('young_dragon', type), 9);
      expect(scale({ young_dragon: 1, kobold: 6 }, type, 1)).toBeCloseTo(threatScale[type] * own('kobold', type), 9);
      expect(scale({ young_dragon: 1 }, type)).toBeCloseTo(threatScale[type] * aloneScale[type] * own('young_dragon', type), 9);
    }
    // A dragon holds its lair better than soldiers hold a post.
    expect(own('adult_dragon', 'assault')).toBeGreaterThan(1.3);
    expect(own('mercenary', 'assault')).toBeLessThan(1);
  });

  it('a Collect makes more of dangerous groups than of weak ones: a lost fight leaves the items lying', () => {
    const { threatScale, dangerScale } = GUILD.questTypes;
    const points = dangerScale.collect!;
    const scale = (mix: Record<string, number>, type: 'collect' | 'explore') => (questFighters({ mix, type })[0].factor! / questFighters({ mix })[0].factor!) ** 2 / threatScale[type];
    // Weak groups (up to the first point) at the type's own scale, the strongest at the last point's, and others between.
    expect(scale({ goblin: 6 }, 'collect')).toBeCloseTo(1, 9);
    expect(questSkulls({ mix: { hill_giant: 8 } })).toBeGreaterThan(points.at(-1)![0]);
    expect(scale({ hill_giant: 8 }, 'collect')).toBeCloseTo(points.at(-1)![1], 9);
    for (let i = 1; i < points.length; i++) expect(points[i][1]).toBeGreaterThan(points[i - 1][1]);
    // Only the types that have one.
    expect(scale({ hill_giant: 8 }, 'explore')).toBeCloseTo(1, 9);
  });

  it('a giant rat is weaker than any level-1 Adventurer: enemies come in numbers, not as giants', () => {
    const rat = enemyFighter('giant_rat');
    for (const a of referenceParty(1)) {
      expect(rat.stats.health).toBeLessThan(a.stats.health);
      expect(fighterValue(rat, a.stats.defense)).toBeLessThan(fighterValue(a, rat.stats.defense));
    }
  });

  it('the roster is roleplaying: two wolves beat an untrained fighter, a soldier is level 8, a knight far above a bandit chief', () => {
    const one = (type: string) => [enemyFighter(type)];
    // Designed one-on-one levels (duel levels): a wolf is a match for a level-2 adventurer, a mercenary (a trained
    // soldier) for a level-8 one, a knight for a level-16 one. (Power also counts how a type fights in groups, so the
    // model's duel level of a pack hunter, or of soldiers in a company, runs higher.)
    expect([ENEMIES.grey_wolf.level, ENEMIES.mercenary.level, ENEMIES.knight.level]).toEqual([2, 8, 16]);
    expect(Math.abs(duelLevel(one('mercenary')) - 8)).toBeLessThan(2.5);
    expect(duelLevel(one('knight'))).toBeGreaterThan(duelLevel(one('bandit_chief')) + 4);
    expect(duelLevel(one('bandit_chief'))).toBeGreaterThan(duelLevel(one('bandit')));
    // Worth in mercenaries: a wolf over 0.3, and two wolves are more than one untrained fighter (a thug).
    expect(ENEMIES.grey_wolf.worth).toBeGreaterThan(0.3);
    expect(powerRatio([{ ...enemyFighter('grey_wolf'), weight: 2 }], one('thug'))).toBeGreaterThan(1);
    for (const id of ['young_dragon', 'adult_dragon', 'ancient_dragon']) expect(worth(enemyFighter(id), enemyFighter('mercenary'))).toBeGreaterThan(worth(enemyFighter('knight'), enemyFighter('mercenary')));
  });
});
