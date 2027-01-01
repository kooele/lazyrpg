// Equipment with the real numbers from equipment.json (game.test.ts pins gear for its own damage numbers).
import { describe, expect, it } from 'vitest';
import { ARMORS, OFFHANDS, PAIR_SPLIT, QUALITIES, SKILLS, WEAPONS, parseContent } from '../src/data/content';
import equipmentJson from '../src/data/equipment.json';
import skillsJson from '../src/data/skills.json';
import { ENEMIES } from '../src/data/enemies';
import { STAT_CONFIG } from '../src/data/stats';
import { runAiTurn } from '../src/game/ai';
import type { Character } from '../src/data/types';
import { Battle, isProjectile, makeEnemy, makeUnit, penLine, penetrate, type Unit } from '../src/game/battle';
import { allSkills, createCharacter, deriveStats, displaced, makeRng, sanitizeLoadout, skillBarLayout, wear } from '../src/game/character';
import { newCampaign } from '../src/game/city';
import { armorName, figureKit, gear, gearName, gearPrice, gearShare, offhandBlock, offhandOf, resaleValue, gearOdds, averageGearTier, humanGearQuality, rollGearQuality, weaponName } from '../src/game/gear';
import { ADVENTURER_GEAR } from '../src/data/content';
import type { BattleMap, Terrain } from '../src/game/grid';
import { randomAdventurer } from '../src/game/people';
import { parseSave, serializeSave } from '../src/game/save';

// Spacing is off here (neighbours would lower every number below); tactics.test.ts covers it.
STAT_CONFIG.spacing.attackPenalty = 0;

const openMap = (w = 10, h = 7): BattleMap => ({ width: w, height: h, tiles: Array.from({ length: h }, () => Array<Terrain>(w).fill('grass')) });

/** A level-1 Adventurer with this weapon ("sword+shield": an off hand with it) and armor ('' = none). */
function kit(weapon: string, armor = 'leather', quality = 'crude'): Character {
  const [main, off = ''] = weapon.split('+');
  const c = createCharacter('G', '#3d7be0', main, undefined, undefined, armor, off);
  if (c.weapon) c.weapon.quality = quality;
  if (c.offhand) c.offhand.quality = quality;
  if (c.armor) c.armor.quality = quality;
  c.morale = 100;
  return c;
}

describe('equipment data (Equipment Stats sheet)', () => {
  it('has every weapon with its range, base stats, modifiers and skills', () => {
    const row = (id: string) => ({ range: WEAPONS[id].range, base: WEAPONS[id].base, modifiers: WEAPONS[id].modifiers, skills: WEAPONS[id].skills });
    expect(row('staff')).toEqual({ range: 2, base: { pAtk: 10, mAtk: 20 }, modifiers: { pAtk: 0.8, mAtk: 1.2 }, skills: ['basic_attack'] });
    expect(row('greatsword')).toEqual({ range: 1.5, base: { pAtk: 20, mAtk: 10 }, modifiers: { pAtk: 1.2, mAtk: 0.75 }, skills: ['basic_attack', 'circle_swing'] });
    expect(row('spear')).toEqual({ range: 2, base: { pAtk: 20, mAtk: 10 }, modifiers: { mAtk: 0.75 }, skills: ['basic_attack'] });
    expect(row('sword')).toEqual({ range: 1.5, base: { pAtk: 12, mAtk: 6 }, modifiers: { mAtk: 0.75 }, skills: ['basic_attack'] });
    expect(row('mace')).toEqual({ range: 1.5, base: { pAtk: 12, mAtk: 6 }, modifiers: { pAtk: 0.8, mAtk: 0.75, pPenPct: 50 }, skills: ['basic_attack'] });
    expect(row('dagger')).toEqual({ range: 1.5, base: { pAtk: 9, mAtk: 6, pPen: 3 }, modifiers: { mAtk: 0.75 }, skills: ['basic_attack'] });
    expect(row('bow')).toEqual({ range: 5, base: { pAtk: 20, mAtk: 10 }, modifiers: { mAtk: 0.75 }, skills: ['bow_attack', 'switch_mode'] });
    expect(row('unarmed')).toEqual({ range: 1.5, base: {}, modifiers: { pAtk: 0.6 }, skills: ['basic_attack'] });
  });

  it('has three off hands for the one-handed weapons', () => {
    expect(Object.values(WEAPONS).filter((w) => !w.builtIn && w.hands === 1).map((w) => w.id)).toEqual(['sword', 'mace', 'dagger']);
    const row = (id: string) => ({ base: OFFHANDS[id].base, modifiers: OFFHANDS[id].modifiers, skills: OFFHANDS[id].skills });
    expect(Object.keys(OFFHANDS)).toEqual(['shield', 'dagger', 'hand_bow']);
    expect(row('shield')).toEqual({ base: { defense: 12 }, modifiers: {}, skills: ['block', 'shield_slam'] });
    expect(row('dagger')).toEqual({ base: { pAtk: 6, mAtk: 4, pPen: 2 }, modifiers: {}, skills: ['quick_attack', 'dagger_throw'] });
    expect(row('hand_bow')).toEqual({ base: { pAtk: 8, mAtk: 4 }, modifiers: {}, skills: ['hand_bow_shot', 'reload'] });
  });

  it('a pair splits what a two-handed weapon is worth 60 / 40, in gold and in base stats', () => {
    expect(PAIR_SPLIT).toEqual({ main: 0.6, off: 0.4 });
    expect([gearShare('weapon', 'sword'), gearShare('offhand', 'shield'), gearShare('weapon', 'bow'), gearShare('armor', 'plate')]).toEqual([0.6, 0.4, 1, 1]);
    for (const [q, main, off, both] of [['crude', 12, 8, 20], ['common', 60, 40, 100], ['fine', 300, 200, 500], ['masterwork', 1500, 1000, 2500]] as const) {
      expect([gearPrice('weapon', 'mace', q), gearPrice('offhand', 'hand_bow', q), gearPrice('weapon', 'spear', q)]).toEqual([main, off, both]);
    }
    expect([resaleValue('weapon', gear('sword', 'fine')), resaleValue('offhand', gear('shield', 'fine')), resaleValue('weapon', gear('bow', 'fine'))]).toEqual([150, 100, 250]);
    // Attack and Defense points (penetration aside): 18 and 12, next to a two-handed weapon's 30.
    const points = (d: { base: object }) => Object.entries(d.base).filter(([k]) => !/Pen/.test(k)).reduce((t, [, v]) => t + (v as number), 0);
    expect(['greatsword', 'spear', 'bow', 'staff', 'sword', 'mace'].map((id) => points(WEAPONS[id]))).toEqual([30, 30, 30, 30, 18, 18]);
    expect([points(OFFHANDS.shield), points(OFFHANDS.hand_bow)]).toEqual([12, 12]);
    expect([points(WEAPONS.dagger) + WEAPONS.dagger.base.pPen!, points(OFFHANDS.dagger) + OFFHANDS.dagger.base.pPen!]).toEqual([18, 12]);
  });

  it('a broken off hand is rejected', () => {
    const bad = (edit: (d: Record<string, any>) => void) => {
      const d = JSON.parse(JSON.stringify(equipmentJson));
      edit(d);
      return () => parseContent(skillsJson, d);
    };
    expect(bad((d) => { d.offhands.shield.base.luck = 2; })).toThrow(/offhands.shield.base.luck/);
    expect(bad((d) => { d.weapons.sword.hands = 3; })).toThrow(/weapons.sword.hands/);
  });

  it('has the body armors and No Armor', () => {
    const row = (id: string) => ({ base: ARMORS[id].base, modifiers: ARMORS[id].modifiers });
    expect(row('leather')).toEqual({ base: { defense: 30 }, modifiers: { mana: 0.9 } });
    expect(row('mail')).toEqual({ base: { defense: 30 }, modifiers: { mana: 0.7, defense: 1.4 } });
    expect(row('plate')).toEqual({ base: { defense: 30 }, modifiers: { mana: 0.5, defense: 1.8 } });
    expect(row('none')).toEqual({ base: {}, modifiers: { defense: 0.6 } });
  });

  it('quality multiplies base stats 1 / 2 / 4 / 7 and sets the value', () => {
    expect(['crude', 'common', 'fine', 'masterwork'].map((q) => [QUALITIES[q].baseMultiplier, QUALITIES[q].value])).toEqual([[1, 20], [2, 100], [4, 500], [7, 2500]]);
    expect(QUALITIES.goblin).toMatchObject({ name: 'Goblin-Made', enemyOnly: true });
    expect(gearName(gear('mace', 'masterwork'), 'weapon')).toBe('Masterwork Mace');
    expect(gearName(gear('dagger', 'masterwork'), 'offhand')).toBe('Masterwork Off-Hand Dagger');
    expect(gearName(gear('plate', 'fine'), 'armor')).toBe('Fine Plate');
  });
});

describe('stats from gear', () => {
  it('adds base stats (x quality) first, then applies the modifiers', () => {
    // Staff: (100 + 10) x 0.8 P.Atk, (100 + 20) x 1.2 M.Atk. Leather: 25 + 30 Defense, no Health.
    expect(deriveStats(kit('staff'))).toMatchObject({ pAtk: 88, mAtk: 144, health: 500, defense: 55, movement: 16 });
    // Masterwork: base x7. Sword 12 x 7 = 84 P.Atk; Plate (25 + 84 shield + 210) x 1.8 Defense, Health untouched; armor costs mana, not Movement.
    expect(deriveStats(kit('sword+shield', 'plate', 'masterwork'))).toMatchObject({ pAtk: 184, defense: 574, health: 500, movement: 16 });
    expect(['leather', 'mail', 'plate'].map((a) => deriveStats(kit('spear', a)).defense)).toEqual([55, 77, 99]); // 55 x1, x1.4, x1.8
    const mana = deriveStats(kit('staff', '')).mana;
    expect(['leather', 'mail', 'plate'].map((a) => deriveStats(kit('staff', a)).mana)).toEqual([0.9, 0.7, 0.5].map((m) => Math.round(mana * m)));
    expect(deriveStats(kit('bow'))).toMatchObject({ pAtk: 120, movement: 16, pPen: 0, pPenPct: 0 });
  });

  it('an off hand adds its own base stats, and the weapon\'s modifiers apply to those too', () => {
    // Two daggers: 100 + 9 + 6 P.Atk, (100 + 6 + 4) x 0.75 M.Atk, 3 + 2 P.Pen: together what one dagger pair always gave.
    expect(deriveStats(kit('dagger+dagger'))).toMatchObject({ pAtk: 115, mAtk: 83, pPen: 5 });
    expect(deriveStats(kit('dagger'))).toMatchObject({ pAtk: 109, mAtk: 80, pPen: 3 });
    expect(deriveStats(kit('mace+hand_bow'))).toMatchObject({ pAtk: 96, mAtk: 83, pPenPct: 50 }); // (100 + 12 + 8) x 0.8
    // Each piece has a quality of its own.
    const c = kit('sword+shield');
    c.offhand!.quality = 'fine';
    expect(deriveStats(c)).toMatchObject({ pAtk: 112, defense: 103 }); // 25 + 12 x 4 + 30
  });

  it('a two-handed weapon takes up the off hand: putting it on takes the off hand off, and none goes on beside it', () => {
    const c = kit('sword+shield');
    c.offhand!.quality = 'fine';
    expect(displaced(c, 'weapon', 'mace')).toEqual([{ kind: 'weapon', gear: gear('sword') }]);
    expect(wear(c, 'weapon', gear('greatsword'))).toEqual([{ kind: 'weapon', gear: gear('sword') }, { kind: 'offhand', gear: gear('shield', 'fine') }]);
    expect([c.weapon, c.offhand]).toEqual([gear('greatsword'), null]);
    expect(deriveStats(c)).toEqual(deriveStats(kit('greatsword')));
    expect(offhandBlock(c)).toBe('The Greatsword takes both hands.');
    expect(() => wear(c, 'offhand', gear('shield'))).toThrow(/hands are full/);
    expect(wear(c, 'weapon', gear('mace'))).toEqual([{ kind: 'weapon', gear: gear('greatsword') }]);
    expect(offhandBlock(c)).toBeNull();
    wear(c, 'offhand', gear('shield'));
    expect(offhandOf(c)?.id).toBe('shield');
    expect(allSkills(c)).toContain('block');
    expect(figureKit(c).art).toBe('mace+shield');
    // Anything that checks a loadout drops an off hand there's no hand for.
    c.weapon = gear('bow');
    sanitizeLoadout(c);
    expect(c.offhand).toBeNull();
  });

  it('names what both hands hold', () => {
    const named = (weapon: string, main = 'crude', off = 'crude') => {
      const c = kit(weapon);
      if (c.weapon) c.weapon.quality = main;
      if (c.offhand) c.offhand.quality = off;
      return weaponName(c);
    };
    expect(named('sword', 'fine')).toBe('Fine Sword');
    expect(named('sword+shield', 'fine', 'fine')).toBe('Fine Sword and Shield');
    expect(named('sword+shield', 'fine', 'crude')).toBe('Fine Sword, Crude Shield');
    expect(named('dagger+dagger', 'common', 'common')).toBe('Common Twin Daggers');
    expect(named('dagger+dagger', 'common', 'crude')).toBe('Common Dagger, Crude Dagger');
    expect(named('+shield')).toBe('Crude Shield');
    expect(['sword+shield', 'dagger+dagger', 'bow', '+shield', ''].map((k) => weaponName(kit(k), true))).toEqual(['Sword and Shield', 'Twin Daggers', 'Bow', 'Shield', 'Unarmed']);
  });

  it('Unarmed: x0.6 P.Atk, no Movement bonus; No Armor: x0.6 Defense, no Health or mana penalty', () => {
    expect(deriveStats(kit('', ''))).toMatchObject({ pAtk: 60, mAtk: 100, defense: 15, health: 500, movement: 16 });
    expect(weaponName(kit('', ''))).toBe('Unarmed');
    expect(armorName(kit('', ''))).toBe('No Armor');
  });

  it('penetration: flat from base stats (x quality), percent from modifiers', () => {
    expect(deriveStats(kit('mace'))).toMatchObject({ pPenPct: 50, pPen: 0, mPen: 0, mPenPct: 0 });
    expect(deriveStats(kit('dagger+dagger', 'leather', 'fine'))).toMatchObject({ pPen: 20, pPenPct: 0 });
    expect(penLine(deriveStats(kit('mace')))).toBe('P.Pen: 50% | 0');
    expect(penLine(deriveStats(kit('mace+dagger')))).toBe('P.Pen: 50% | 2');
    expect(penLine(deriveStats(kit('spear')))).toBe('');
  });

  it("monsters have no gear and none of gear's penalties", () => {
    const wolf = makeEnemy('grey_wolf', ENEMIES.grey_wolf.level, makeRng(1));
    expect(wolf.weapon).toBeUndefined();
    expect(deriveStats(wolf).pAtk).toBe(ENEMIES.grey_wolf.stats.pAtk);
    expect(weaponName(wolf)).toBe('');
  });
});

describe('penetration and undergrowth', () => {
  it('percent applies before flat, and never takes Defense below 0', () => {
    expect(penetrate(100, 50, 10)).toBe(40);
    expect(penetrate(100, 0, 0)).toBe(100);
    expect(penetrate(5, 0, 10)).toBe(0);
    expect(penetrate(-10, 50, 10)).toBe(-10); // no effect below 0
    expect(penetrate(100, 150, 0)).toBe(0);
  });

  it('a mace hits through half the Defense; magic damage uses magic penetration', () => {
    const mace = makeUnit(kit('mace'), 'player', { x: 3, y: 3 });
    const mage = makeUnit(kit('staff'), 'player', { x: 3, y: 4 });
    Object.assign(mage.stats, { mPenPct: 50, mPen: 5 });
    const target = makeUnit(kit('spear'), 'enemy', { x: 4, y: 3 });
    const battle = new Battle(openMap(), [mace, mage, target], makeRng(1));
    target.stats.defense = 100;
    expect(battle.effectiveDefense(mace, target, 'physical')).toBe(50);
    expect(battle.effectiveDefense(mace, target, 'magical')).toBe(100);
    expect(battle.effectiveDefense(mage, target, 'magical')).toBe(45); // 100 x 50% - 5
    expect(battle.effectiveDefense(mage, target, 'physical')).toBe(100);
    // 100 Defense = x0.5 damage; 50 Defense = x0.667.
    const pAtk = battle.stat(mace, 'pAtk');
    expect(battle.hitDamage(mace, target, { pAtk: 1 })).toBe(Math.round(pAtk * 100 / 150));
  });

  it('undergrowth takes 15% off projectiles only', () => {
    const map = openMap();
    map.tiles[3][6] = 'undergrowth';
    const archer = makeUnit(kit('bow'), 'player', { x: 1, y: 3 });
    const mage = makeUnit(kit('staff'), 'player', { x: 2, y: 4 });
    const fighter = makeUnit(kit('spear'), 'player', { x: 5, y: 3 });
    const target = makeUnit(kit('spear', ''), 'enemy', { x: 6, y: 3 });
    const battle = new Battle(map, [archer, mage, fighter, target], makeRng(1));
    expect(battle.stat(target, 'defense')).toBe(15);
    const shot = SKILLS.direct_shot;
    expect(isProjectile(shot)).toBe(true);
    expect(isProjectile(SKILLS.indirect_shot)).toBe(true);
    expect(isProjectile(SKILLS.magic_bolt)).toBe(true);
    expect(isProjectile(SKILLS.basic_attack)).toBe(false);
    const open = battle.hitDamage(archer, target, { pAtk: 1 });
    const sheltered = battle.hitDamage(archer, target, { pAtk: 1 }, 'shot');
    // Crude Bow: 120 P.Atk, no P.Pen; 15 Defense = x100/115; undergrowth x0.85 (rounded once, at the end).
    expect(open).toBe(Math.round((120 * 100) / 115));
    expect(sheltered).toBe(Math.round(((120 * 100) / 115) * 0.85));
    expect(battle.hitDamage(archer, target, { pAtk: 1 }, 'arc')).toBe(sheltered); // an arcing one too
    // Direct Shot is 80% P.Atk.
    const shotHit = battle.hitDamage(archer, target, { pAtk: 0.8 }, 'shot');
    expect(shotHit).toBe(Math.round(((0.8 * 120 * 100) / 115) * 0.85));
    expect(battle.previewHits(archer, SKILLS.bow_attack, target)).toEqual([shotHit]);
    expect(battle.previewHits(fighter, SKILLS.basic_attack, target)).toEqual([battle.hitDamage(fighter, target, { pAtk: 1 })]);
    const hp = target.hp;
    battle.perform(archer, 'bow_attack', { x: 6, y: 3 });
    expect(hp - target.hp).toBe(shotHit);
  });
});

describe('bows', () => {
  it('always hit for less than a melee Basic Attack: Direct 80%, Indirect 60%, Melee 80%', () => {
    const ratio = (id: string) => (SKILLS[id].hits ?? []).reduce((a, h) => a + (h.pAtk ?? 0), 0);
    expect(SKILLS.bow_attack.modes).toEqual(['direct_shot', 'indirect_shot', 'bow_strike']);
    expect(['direct_shot', 'indirect_shot', 'bow_strike'].map(ratio)).toEqual([0.8, 0.6, 0.8]);
  });

  it('another weapon\'s Basic Attack takes its slot on the bar, and the mode is remembered for the next bow', () => {
    const c = kit('bow');
    c.skillBar = ['overwatch', 'bow_attack', 'dash'];
    c.weaponMode = 'bow_strike';
    c.weapon = gear('spear');
    expect(skillBarLayout(c).slice(0, 3)).toEqual(['overwatch', 'basic_attack', 'dash']);
    c.weapon = gear('bow', 'fine');
    const u = makeUnit(c, 'player', { x: 1, y: 1 });
    expect(new Battle(openMap(), [u], makeRng(1)).modeName(u)).toBe('Melee');
  });
});

describe('weapon skills', () => {
  it('Shield Slam (every shield has it): 60% P.Atk + 120% Armor, 2 AP, 30 mana, 2-turn cooldown', () => {
    const u = makeUnit(kit('sword+shield'), 'player', { x: 3, y: 3 });
    const e = makeUnit(kit('spear', ''), 'enemy', { x: 4, y: 3 });
    const battle = new Battle(openMap(), [u, e], makeRng(1));
    const want = battle.hitDamage(u, e, { pAtk: 0.6, def: 1.2 });
    // Crude Sword and Shield + Leather: P.Atk 112, Defense 25 + 12 + 30 = 67; the target (No Armor) has 15 Defense.
    expect(want).toBe(Math.round((0.6 * 112 + 1.2 * 67) * 100 / 115));
    const hp = e.hp;
    battle.perform(u, 'shield_slam', { x: 4, y: 3 });
    expect(hp - e.hp).toBe(want);
    expect(u).toMatchObject({ acted: false, ap: 1 });
    expect(u.mp).toBe(u.stats.mana - 30);
    expect(SKILLS.shield_slam.cooldown).toBe(2);
    expect(e.engagedWith).toBe(u.uid);
  });

  it('Quick Attack (an off-hand dagger): 50% of the Basic Attack for 1 AP and 20 mana, leaving 2 for another attack', () => {
    const u = makeUnit(kit('sword+dagger'), 'player', { x: 3, y: 3 });
    const e = makeUnit(kit('spear', ''), 'enemy', { x: 4, y: 3 });
    const battle = new Battle(openMap(), [u, e], makeRng(1));
    const full = battle.previewHits(u, SKILLS.basic_attack, e)[0];
    const quick = battle.previewHits(u, SKILLS.quick_attack, e)[0];
    expect(quick).toBe(battle.hitDamage(u, e, { pAtk: 0.5 }));
    expect(quick).toBeLessThan(full);
    battle.perform(u, 'quick_attack', { x: 4, y: 3 });
    expect(u).toMatchObject({ ap: 2, acted: false });
    expect([u.mp, u.cooldowns.quick_attack]).toEqual([u.stats.mana - 20, 3]);
    battle.perform(u, 'basic_attack', { x: 4, y: 3 });
    expect(u.ap).toBe(0);
  });

  it('Dagger Throw: 100% at up to 4 tiles for 1 AP, once; then the off hand has no skills left that battle', () => {
    const u = makeUnit(kit('sword+dagger'), 'player', { x: 1, y: 3 });
    const e = makeUnit(kit('spear', ''), 'enemy', { x: 5, y: 3 });
    const battle = new Battle(openMap(), [u, e], makeRng(1));
    const before = battle.stat(u, 'pAtk');
    const want = battle.hitDamage(u, e, { pAtk: 1 }, 'shot');
    const hp = e.hp;
    battle.perform(u, 'dagger_throw', e);
    expect([hp - e.hp, u.ap, u.mp, battle.stat(u, 'pAtk')]).toEqual([want, 2, u.stats.mana - 20, before]);
    for (let i = 0; i < 4; i++) battle.endPhase();
    expect(['dagger_throw', 'quick_attack', 'basic_attack'].map((id) => battle.isUsable(u, id))).toEqual([false, false, true]);
    expect(() => battle.perform(u, 'quick_attack', e)).toThrow();
    // The next battle, it's back in hand.
    expect(new Battle(openMap(), [makeUnit(u.character, 'player', { x: 1, y: 3 })], makeRng(1)).isUsable(makeUnit(u.character, 'player', { x: 1, y: 3 }), 'dagger_throw')).toBe(true);
  });

  it('Circle Swing: weapon range for the greatsword, range - 0.5 at 125% for the spear, which learns it', () => {
    const u = makeUnit({ ...kit('spear'), skillIds: ['circle_swing_spear'] }, 'player', { x: 4, y: 3 });
    const near = makeUnit(kit('spear', ''), 'enemy', { x: 5, y: 4 });
    const far = makeUnit(kit('spear', ''), 'enemy', { x: 6, y: 3 });
    const battle = new Battle(openMap(), [u, near, far], makeRng(1));
    expect(battle.skillIds(u)).toContain('circle_swing_spear');
    expect(battle.skillFor(u, SKILLS.circle_swing_spear).aoeRadius).toBe(1.5);
    const dmg = battle.previewHits(u, SKILLS.circle_swing_spear, near)[0];
    expect(dmg).toBeCloseTo(battle.previewHits(u, battle.basicAttack(u), near)[0] * 1.25, -0.5);
    battle.perform(u, 'circle_swing_spear', { x: 4, y: 3 });
    expect(near.hp).toBeLessThan(near.stats.health);
    expect(far.hp).toBe(far.stats.health); // 2 tiles: in the spear's reach, outside Circle Swing's
    const gs = makeUnit(kit('greatsword'), 'player', { x: 4, y: 3 });
    expect(new Battle(openMap(), [gs], makeRng(1)).skillFor(gs, SKILLS.circle_swing).aoeRadius).toBe(WEAPONS.greatsword.range);
  });

  it('Hand Bow: starts loaded, shoots 4 tiles for 100% and 2 AP, then needs a Reload (1 AP, 20 mana)', () => {
    const map = openMap();
    map.tiles[5][1] = 'rock'; // blocks the shot at (1,6)
    const u = makeUnit(kit('sword+hand_bow'), 'player', { x: 1, y: 3 });
    const e = makeUnit(kit('spear', ''), 'enemy', { x: 5, y: 3 });
    const hidden = makeUnit(kit('spear', ''), 'enemy', { x: 1, y: 6 });
    const battle = new Battle(map, [u, e, hidden], makeRng(1));
    const shot = SKILLS.hand_bow_shot;
    expect(battle.canAim(u, shot, e)).toBe(true);
    expect(battle.canAim(u, shot, hidden)).toBe(false); // needs line of sight
    expect(battle.canAim(u, SKILLS.basic_attack, e)).toBe(false); // the sword stays a sword
    expect(battle.isUsable(u, 'reload')).toBe(false); // nothing to load yet
    const want = battle.hitDamage(u, e, { pAtk: 1 }, 'shot');
    const hp = e.hp;
    battle.perform(u, 'hand_bow_shot', e);
    expect(hp - e.hp).toBe(want);
    expect(e.engagedWith).toBeFalsy();
    expect([u.ap, u.mp]).toEqual([1, u.stats.mana]);
    expect([battle.isUsable(u, 'hand_bow_shot'), battle.isUsable(u, 'reload')]).toEqual([false, true]);
    expect(() => battle.perform(u, 'hand_bow_shot', e)).toThrow();
    battle.perform(u, 'reload', u);
    expect([battle.isUsable(u, 'hand_bow_shot'), battle.isUsable(u, 'reload')]).toEqual([true, false]);
    expect([u.ap, u.mp]).toEqual([0, u.stats.mana - 20]);
    battle.endPhase();
    battle.endPhase();
    battle.perform(u, 'hand_bow_shot', e); // no cooldown
    expect(u.ap).toBe(1);
    // It stays empty from turn to turn until it's reloaded.
    battle.endPhase();
    battle.endPhase();
    expect(battle.isUsable(u, 'hand_bow_shot')).toBe(false);
  });

  it('a Hand Bow Shot counts as a basic attack: In the Zone makes it free', () => {
    const u = makeUnit({ ...kit('dagger+hand_bow'), skillIds: ['in_the_zone'], level: 12 }, 'player', { x: 1, y: 3 });
    const e = makeUnit(kit('spear', ''), 'enemy', { x: 5, y: 3 });
    const battle = new Battle(openMap(), [u, e], makeRng(1));
    battle.perform(u, 'in_the_zone', u);
    battle.endPhase();
    battle.endPhase();
    expect(battle.apCost(u, SKILLS.hand_bow_shot)).toBe(0);
    battle.perform(u, 'hand_bow_shot', e);
    expect([u.ap, u.statuses.find((s) => s.id === 'in_the_zone')?.stacks, battle.isUsable(u, 'hand_bow_shot')]).toEqual([3, 1, false]); // it still takes a Reload
  });

  it("engaged, a Hand Bow can be reloaded but not fired, and free hits are struck with the weapon", () => {
    const u = makeUnit(kit('dagger+hand_bow'), 'player', { x: 3, y: 3 });
    const e = makeUnit(kit('spear', ''), 'enemy', { x: 4, y: 3 });
    const battle = new Battle(openMap(), [u, e], makeRng(1));
    battle.perform(u, 'hand_bow_shot', e);
    u.engagedWith = e.uid;
    e.engagedWith = u.uid;
    battle.perform(u, 'reload', u);
    expect(battle.engagementBlock(u, SKILLS.hand_bow_shot, e)).toMatch(/Engaged with/);
    expect(() => battle.perform(u, 'hand_bow_shot', e)).toThrow();
    battle.endPhase();
    const ev = battle.disengage(e);
    expect(ev).toContainEqual(expect.objectContaining({ type: 'damage', cause: 'opportunity' }));
    expect(battle.isUsable(u, 'reload')).toBe(false); // still loaded
  });

  it('Block: 25% less from the one you are engaged with or, while free, from projectiles', () => {
    const u = makeUnit(kit('sword+shield'), 'player', { x: 3, y: 3 });
    const foe = makeUnit(kit('spear'), 'enemy', { x: 4, y: 3 });
    const other = makeUnit(kit('spear'), 'enemy', { x: 3, y: 4 });
    const archer = makeUnit(kit('bow'), 'enemy', { x: 6, y: 3 });
    const battle = new Battle(openMap(), [u, foe, other, archer], makeRng(1));
    const raw = (e: Unit) => battle.stat(e, 'pAtk') * (100 / (100 + battle.stat(u, 'defense')));
    const from = (e: Unit, how?: 'shot') => battle.hitDamage(e, u, { pAtk: 1 }, how);
    // Free: arrows, not whoever steps up to it.
    expect([from(foe), from(other), from(archer, 'shot')]).toEqual([Math.round(raw(foe)), Math.round(raw(other)), Math.round(raw(archer) * 0.75)]);
    u.engagedWith = foe.uid;
    foe.engagedWith = u.uid;
    // Engaged: that one, and nobody else.
    expect([from(foe), from(other), from(archer, 'shot')]).toEqual([Math.round(raw(foe) * 0.75), Math.round(raw(other)), Math.round(raw(archer))]);
    // It's what the shield gives, without learning anything; Shield Slam comes with it too.
    expect(allSkills(u.character)).toEqual(expect.arrayContaining(['block', 'shield_slam']));
    expect(allSkills(kit('sword'))).not.toContain('shield_slam');
    // A spell that's a projectile is held off like an arrow, however close; a blow from 2 tiles off isn't.
    const mage = makeUnit({ ...kit('staff'), skillIds: ['magic_bolt'] }, 'enemy', { x: 7, y: 5 });
    battle.units.push(mage);
    u.engagedWith = null;
    foe.engagedWith = null;
    const bolt = battle.hitDamage(mage, u, { mAtk: 1 }, 'shot');
    expect(bolt).toBe(Math.round(battle.stat(mage, 'mAtk') * (100 / (100 + battle.stat(u, 'defense'))) * 0.75));
    Object.assign(mage, { x: 2, y: 4 });
    expect(battle.hitDamage(mage, u, { mAtk: 1 }, 'shot')).toBe(bolt);
    Object.assign(foe, { x: 5, y: 3 });
    expect(from(foe)).toBe(Math.round(raw(foe)));
  });

  it('Corsairs and some Cutthroats carry a Hand Bow: they shoot what they cannot reach, then reload', () => {
    expect(ENEMIES.corsair.loadouts[0]).toMatchObject({ offhand: 'hand_bow', skills: ['hand_bow_shot', 'outlaw_reload'] });
    expect(ENEMIES.bandit.loadouts.some((l) => l.offhand === 'hand_bow')).toBe(true);
    const map = openMap(12, 7);
    for (let y = 0; y < 7; y++) map.tiles[y][6] = 'water'; // the foe is across a river: shoot it or nothing
    const c = makeUnit(makeEnemy('corsair', 5, makeRng(1)), 'enemy', { x: 9, y: 3 });
    expect(c.character.offhand?.type).toBe('hand_bow');
    const foe = makeUnit(kit('spear'), 'player', { x: 5, y: 3 });
    const battle = new Battle(map, [foe, c], makeRng(1));
    battle.endPhase(); // the enemy's turn
    runAiTurn(battle, c);
    const first = foe.stats.health - foe.hp;
    expect(first).toBeGreaterThan(0);
    // 3 AP: a shot (2), and a reload (1, and no mana: it has none) for the next turn.
    expect(first).toBe(battle.hitDamage(c, foe, { pAtk: 1 }, 'shot'));
    expect([c.ap, battle.isReady(c, 'hand_bow_shot')]).toEqual([0, true]);
    // Empty, it takes its whole next turn to load and shoot, so it's no threat from anywhere it would walk to.
    c.empty = ['hand_bow_shot'];
    battle.endPhase();
    const from = (x: number) => battle.dangerAt(foe, { x, y: 3 }).some((d) => d.skill.id === 'hand_bow_shot');
    expect([from(5), from(4)]).toEqual([true, false]);
    c.empty = [];
    expect(from(4)).toBe(true);
  });

  it('the Greatsword and the Bow come with a skill; the rest learn theirs, or have those of an off hand', () => {
    const second = (id: string) => WEAPONS[id].skills[1];
    expect(['greatsword', 'bow'].map(second)).toEqual(['circle_swing', 'switch_mode']);
    expect(['staff', 'spear', 'sword', 'mace', 'dagger'].map(second)).toEqual(Array(5).fill(undefined));
  });
});

describe('who gets what gear', () => {
  it('new Adventurers start with a Crude weapon and Crude Leather; slaves and prisoners with nothing', () => {
    const c = createCharacter('New', '#3d7be0', 'greatsword');
    expect([c.weapon, c.offhand, c.armor]).toEqual([gear('greatsword'), null, gear('leather')]);
    // Gear quality is rolled per piece; plenty of level-5 recruits still have Crude gear (its kinds go by their class).
    const recruits = Array.from({ length: 30 }, (_, i) => randomAdventurer(5, makeRng(i + 1)));
    expect(new Set(recruits.map((r) => r.armor?.type)).size).toBeGreaterThan(1);
    expect(recruits.some((r) => r.weapon?.quality === 'crude' && r.armor?.quality === 'crude')).toBe(true);
    const slave = randomAdventurer(5, makeRng(2), { unarmed: true });
    expect([slave.weapon, slave.offhand, slave.armor]).toEqual([null, null, null]);
    const state = newCampaign(c, 'Testers', makeRng(4));
    expect(state.market.slaves.length).toBeGreaterThan(0);
    for (const o of state.market.slaves) expect([o.character.weapon, o.character.armor]).toEqual([null, null]);
  });

  it("gear rolls once per piece and takes the best tier it makes: adventurers 10% / 4% / 1.6% a level; an enemy type's gear is its own, a human's a tier lower", () => {
    const adv = ADVENTURER_GEAR.chancePerLevel;
    // Level 10: Masterwork below 16%, Fine below 40%, Common below 100%.
    expect(rollGearQuality(adv, 10, 0.1)).toBe('masterwork');
    expect(rollGearQuality(adv, 10, 0.3)).toBe('fine');
    expect(rollGearQuality(adv, 10, 0.8)).toBe('common');
    expect(rollGearQuality(adv, 5, 0.6)).toBe('crude'); // 50% at least Common at level 5
    expect(gearOdds(adv, 10)).toEqual({ crude: 0, common: 0.6, fine: expect.closeTo(0.24, 5), masterwork: expect.closeTo(0.16, 5) });
    // Humans: each piece a tier below an adventurer's average at their level, up or down to a whole tier; below Crude, Shoddy.
    expect([3, 8, 16, 20].map((l) => Math.round(averageGearTier(l) * 100) / 100)).toEqual([0.47, 1.25, 1.9, 2.12]);
    const tier = { shoddy: -1, crude: 0, common: 1, fine: 2, masterwork: 3 } as Record<string, number>;
    for (const [type, level, qualities] of [['bandit', 3, ['crude', 'shoddy']], ['assassin', 12, ['common', 'crude']], ['black_knight', 16, ['common', 'crude']]] as const) {
      const foes = Array.from({ length: 2000 }, (_, i) => makeEnemy(type, level, makeRng(i)));
      const got = foes.flatMap((e) => [e.weapon, e.armor]).filter((g) => g).map((g) => g!.quality);
      expect([...new Set(got)].sort(), type).toEqual(qualities);
      expect(got.reduce((t, q) => t + tier[q], 0) / got.length, type).toBeCloseTo(averageGearTier(level) - 1, 1);
    }
    // A chance under a quarter of something better than Crude doesn't count: a Renegade's is Crude, a Warlord's Common.
    for (const x of [0, 0.1, 0.9]) expect([humanGearQuality(8, x), humanGearQuality(20, x)]).toEqual(['crude', 'common']);
    expect([humanGearQuality(1, 0.1), humanGearQuality(1, 0.9), humanGearQuality(100, 0)]).toEqual(['crude', 'shoddy', 'fine']);
    // Every other type's own quality, fixed (a goblin's Goblin-Made, a hobgoblin's Crude).
    expect(makeEnemy('hobgoblin', 5, makeRng(1)).weapon?.quality).toBe('crude');
    expect(makeEnemy('goblin', 5, makeRng(1)).weapon?.quality).toBe('goblin');
    expect(makeEnemy('orc', 9, makeRng(1)).weapon?.quality).toBe('orc');
    expect(makeEnemy('skeleton', 8, makeRng(1)).weapon?.quality).toBe('rusted');
    const knight = Array.from({ length: 40 }, (_, i) => makeEnemy('death_knight', 20, makeRng(i))).find((e) => e.weapon?.type === 'mace')!;
    expect(knight).toMatchObject({ name: 'Death Knight', offhand: { type: 'shield' }, armor: { type: 'plate' } });
  });

  it("party gear can't be an enemy-only quality or a built-in", () => {
    const c = kit('spear');
    c.weapon = { type: 'spear', quality: 'goblin' };
    c.offhand = { type: 'sword', quality: 'crude' };
    c.armor = { type: 'none', quality: 'crude' };
    sanitizeLoadout(c);
    expect([c.weapon, c.offhand, c.armor]).toEqual([null, null, null]);
  });
});

describe('saves', () => {
  it('keep gear; bad gear is rejected', () => {
    const main = createCharacter('Main', '#3d7be0', 'mace', undefined, undefined, 'mail', 'shield');
    main.weapon!.quality = 'fine';
    const state = newCampaign(main, 'Testers', makeRng(3));
    const r = parseSave(serializeSave(state));
    expect(r.ok && r.state.party[0]).toMatchObject({ weapon: { type: 'mace', quality: 'fine' }, offhand: { type: 'shield', quality: 'crude' }, armor: { type: 'mail', quality: 'crude' } });

    const bad = JSON.parse(serializeSave(state));
    bad.party[0].weapon.quality = 'goblin';
    const r3 = parseSave(JSON.stringify(bad));
    expect(!r3.ok && r3.error).toMatch(/party\[0\].weapon.quality/);
    const swapped = JSON.parse(serializeSave(state));
    swapped.party[0].offhand.type = 'greatsword';
    const r4 = parseSave(JSON.stringify(swapped));
    expect(!r4.ok && r4.error).toMatch(/party\[0\].offhand.type/);

    // An off hand saved beside a two-handed weapon goes to the stash, still theirs.
    const both = JSON.parse(serializeSave(state));
    both.party[0].weapon.type = 'greatsword';
    const r5 = parseSave(JSON.stringify(both));
    if (!r5.ok) throw new Error(r5.error);
    expect(r5.state.party[0].offhand).toBeNull();
    expect(r5.state.inventory).toContainEqual(expect.objectContaining({ kind: 'offhand', type: 'shield', for: state.mainId }));
  });
});
