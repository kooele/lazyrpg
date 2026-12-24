// Equipment with the real numbers from equipment.json (game.test.ts pins gear for its own damage numbers).
import { describe, expect, it } from 'vitest';
import { ARMORS, QUALITIES, SKILLS, STATUSES, SKILL_TREES, WEAPONS } from '../src/data/content';
import { ENEMIES } from '../src/data/enemies';
import { STAT_CONFIG } from '../src/data/stats';
import { preferredSwap, runAiTurn } from '../src/game/ai';
import type { Character } from '../src/data/types';
import { Battle, isProjectile, makeEnemy, makeUnit, penLine, penetrate, type Unit } from '../src/game/battle';
import { createCharacter, deriveStats, makeRng, sanitizeLoadout, skillBarLayout } from '../src/game/character';
import { newCampaign } from '../src/game/city';
import { armorName, gear, gearName, gearOdds, averageGearTier, humanGearQuality, rollGearQuality, weaponName } from '../src/game/gear';
import { ADVENTURER_GEAR } from '../src/data/content';
import type { BattleMap, Terrain } from '../src/game/grid';
import { randomAdventurer } from '../src/game/people';
import { parseSave, serializeSave } from '../src/game/save';

// Spacing is off here (neighbours would lower every number below); tactics.test.ts covers it.
STAT_CONFIG.spacing.attackPenalty = 0;

const openMap = (w = 10, h = 7): BattleMap => ({ width: w, height: h, tiles: Array.from({ length: h }, () => Array<Terrain>(w).fill('grass')) });

/** A level-1 Adventurer with this weapon and armor ('' = none). */
function kit(weapon: string, armor = 'leather', quality = 'crude'): Character {
  const c = createCharacter('G', '#3d7be0', weapon, undefined, undefined, armor);
  if (c.weapon) c.weapon.quality = quality;
  if (c.armor) c.armor.quality = quality;
  c.morale = 100;
  return c;
}

describe('equipment data (Equipment Stats sheet)', () => {
  it('has every weapon with its range, base stats, modifiers and skills', () => {
    const row = (id: string) => ({ range: WEAPONS[id].range, base: WEAPONS[id].base, modifiers: WEAPONS[id].modifiers, skills: WEAPONS[id].skills });
    expect(row('staff')).toEqual({ range: 2, base: { pAtk: 10, mAtk: 20 }, modifiers: { pAtk: 0.8, mAtk: 1.2 }, skills: ['basic_attack', 'magic_bolt'] });
    expect(row('crystal')).toEqual({ range: 1.5, base: { pAtk: 5, mAtk: 20, mPen: 5 }, modifiers: { pAtk: 0.6, mPenPct: 50 }, skills: ['basic_attack', 'magic_bolt'] });
    expect(row('greatsword')).toEqual({ range: 1.5, base: { pAtk: 20, mAtk: 10 }, modifiers: { pAtk: 1.2, mAtk: 0.8 }, skills: ['basic_attack', 'circle_swing'] });
    expect(row('spear')).toEqual({ range: 2, base: { pAtk: 20, mAtk: 10 }, modifiers: { mAtk: 0.8 }, skills: ['basic_attack', 'circle_swing_spear'] });
    expect(row('sword_shield')).toEqual({ range: 1.5, base: { pAtk: 15, mAtk: 10, defense: 10 }, modifiers: { mAtk: 0.8 }, skills: ['basic_attack', 'shield_slam'] });
    expect(row('mace_shield')).toEqual({ range: 1.5, base: { pAtk: 15, mAtk: 10, defense: 10 }, modifiers: { pAtk: 0.8, mAtk: 0.8, pPenPct: 50 }, skills: ['basic_attack', 'shield_slam'] });
    expect(row('longbow')).toEqual({ range: 6, base: { pAtk: 20, mAtk: 10 }, modifiers: { mAtk: 0.8, movement: 0.8 }, skills: ['bow_attack', 'switch_mode'] });
    expect(row('shortbow')).toEqual({ range: 5, base: { pAtk: 20, mAtk: 10 }, modifiers: { mAtk: 0.8 }, skills: ['shortbow_attack', 'switch_mode'] });
    expect(row('dagger')).toEqual({ range: 1.5, base: { pAtk: 15, mAtk: 10, pPen: 5 }, modifiers: { mAtk: 0.8 }, skills: ['basic_attack', 'swap_crossbow'] });
    expect(row('twin_daggers')).toEqual({ range: 1.5, base: { pAtk: 15, mAtk: 10, pPen: 5 }, modifiers: { mAtk: 0.8 }, skills: ['basic_attack', 'quick_attack'] });
    expect(row('unarmed')).toEqual({ range: 1.5, base: {}, modifiers: { pAtk: 0.6 }, skills: ['basic_attack'] });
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
    expect(gearName(gear('mace_shield', 'masterwork'), 'weapon')).toBe('Masterwork Mace and Shield');
    expect(gearName(gear('plate', 'fine'), 'armor')).toBe('Fine Plate');
  });
});

describe('stats from gear', () => {
  it('adds base stats (x quality) first, then applies the modifiers', () => {
    // Staff: (100 + 10) x 0.8 P.Atk, (100 + 20) x 1.2 M.Atk. Leather: 25 + 30 Defense, no Health.
    expect(deriveStats(kit('staff'))).toMatchObject({ pAtk: 88, mAtk: 144, health: 500, defense: 55, movement: 16 });
    // Masterwork: base x7. Sword and Shield 15 x 7 = 105 P.Atk; Plate (25 + 70 shield + 210) x 1.8 Defense, Health untouched; armor costs mana, not Movement.
    expect(deriveStats(kit('sword_shield', 'plate', 'masterwork'))).toMatchObject({ pAtk: 205, defense: 549, health: 500, movement: 16 });
    expect(['leather', 'mail', 'plate'].map((a) => deriveStats(kit('spear', a)).defense)).toEqual([55, 77, 99]); // 55 x1, x1.4, x1.8
    const mana = deriveStats(kit('staff', '')).mana;
    expect(['leather', 'mail', 'plate'].map((a) => deriveStats(kit('staff', a)).mana)).toEqual([0.9, 0.7, 0.5].map((m) => Math.round(mana * m)));
    // Shortbow: no Movement bonus any more; Longbow: x0.8 Movement, no penetration.
    expect(deriveStats(kit('shortbow', 'mail')).movement).toBe(16);
    expect(deriveStats(kit('shortbow'))).toMatchObject({ pAtk: 120, pPen: 0, pPenPct: 0 });
    expect(deriveStats(kit('longbow'))).toMatchObject({ movement: 13, pPen: 0, pPenPct: 0 });
  });

  it('Unarmed: x0.6 P.Atk, no Movement bonus; No Armor: x0.6 Defense, no Health or mana penalty', () => {
    expect(deriveStats(kit('', ''))).toMatchObject({ pAtk: 60, mAtk: 100, defense: 15, health: 500, movement: 16 });
    expect(weaponName(kit('', ''))).toBe('Unarmed');
    expect(armorName(kit('', ''))).toBe('No Armor');
  });

  it('penetration: flat from base stats (x quality), percent from modifiers', () => {
    expect(deriveStats(kit('mace_shield'))).toMatchObject({ pPenPct: 50, pPen: 0, mPen: 0, mPenPct: 0 });
    expect(deriveStats(kit('dagger', 'leather', 'fine'))).toMatchObject({ pPen: 20, pPenPct: 0 });
    expect(deriveStats(kit('crystal', 'leather', 'masterwork'))).toMatchObject({ mPen: 35, mPenPct: 50 });
    expect(penLine(deriveStats(kit('mace_shield')))).toBe('P.Pen: 50% | 0');
    expect(penLine(deriveStats(kit('crystal')))).toBe('M.Pen: 50% | 5');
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
    const mace = makeUnit(kit('mace_shield'), 'player', { x: 3, y: 3 });
    const crystal = makeUnit(kit('crystal'), 'player', { x: 3, y: 4 });
    const target = makeUnit(kit('spear'), 'enemy', { x: 4, y: 3 });
    const battle = new Battle(openMap(), [mace, crystal, target], makeRng(1));
    target.stats.defense = 100;
    expect(battle.effectiveDefense(mace, target, 'physical')).toBe(50);
    expect(battle.effectiveDefense(mace, target, 'magical')).toBe(100);
    expect(battle.effectiveDefense(crystal, target, 'magical')).toBe(45); // 100 x 50% - 5
    expect(battle.effectiveDefense(crystal, target, 'physical')).toBe(100);
    // 100 Defense = x0.5 damage; 50 Defense = x0.667.
    const pAtk = battle.stat(mace, 'pAtk');
    expect(battle.hitDamage(mace, target, { pAtk: 1 })).toBe(Math.round(pAtk * 100 / 150));
  });

  it('undergrowth takes 15% off projectiles only', () => {
    const map = openMap();
    map.tiles[3][6] = 'undergrowth';
    const archer = makeUnit(kit('longbow'), 'player', { x: 1, y: 3 });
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
    // Crude Longbow: 120 P.Atk, no P.Pen; 15 Defense = x100/115; undergrowth x0.85 (rounded once, at the end).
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
  it('always hit for less than a melee Basic Attack: Direct 80%, Indirect 60%, Melee 70% (Longbow) or 90% (Shortbow)', () => {
    const ratio = (id: string) => (SKILLS[id].hits ?? []).reduce((a, h) => a + (h.pAtk ?? 0), 0);
    expect(SKILLS.bow_attack.modes).toEqual(['direct_shot', 'indirect_shot', 'bow_strike']);
    expect(SKILLS.shortbow_attack.modes).toEqual(['direct_shot', 'indirect_shot', 'shortbow_strike']);
    expect(['direct_shot', 'indirect_shot', 'bow_strike', 'shortbow_strike'].map(ratio)).toEqual([0.8, 0.6, 0.7, 0.9]);
    for (const w of ['longbow', 'shortbow']) {
      for (const m of SKILLS[WEAPONS[w].skills[0]].modes!) expect(ratio(m), `${w} ${m}`).toBeLessThan(ratio('basic_attack'));
    }
  });

  it('swapping between bows keeps the Basic Attack slot and the mode', () => {
    const c = kit('longbow');
    c.skillBar = ['overwatch', 'bow_attack', 'dash'];
    c.weaponMode = 'bow_strike';
    c.weapon = gear('shortbow');
    expect(skillBarLayout(c).slice(0, 3)).toEqual(['overwatch', 'shortbow_attack', 'dash']);
    const u = makeUnit(c, 'player', { x: 1, y: 1 });
    const battle = new Battle(openMap(), [u], makeRng(1));
    expect(battle.modeName(u)).toBe('Melee');
    expect(battle.basicAttack(u).id).toBe('shortbow_strike');
  });
});

describe('weapon skills', () => {
  it('Shield Slam: 60% P.Atk + 120% Def, ends the turn, 30 mana, 2-turn cooldown', () => {
    const u = makeUnit(kit('sword_shield'), 'player', { x: 3, y: 3 });
    const e = makeUnit(kit('spear', ''), 'enemy', { x: 4, y: 3 });
    const battle = new Battle(openMap(), [u, e], makeRng(1));
    const want = battle.hitDamage(u, e, { pAtk: 0.6, def: 1.2 });
    // Crude Sword and Shield + Leather: P.Atk 115, Defense 25 + 10 + 30 = 65; the target (No Armor) has 15 Defense.
    expect(want).toBe(Math.round((0.6 * 115 + 1.2 * 65) * 100 / 115));
    const hp = e.hp;
    battle.perform(u, 'shield_slam', { x: 4, y: 3 });
    expect(hp - e.hp).toBe(want);
    expect(u).toMatchObject({ acted: true, ap: 0 });
    expect(u.mp).toBe(u.stats.mana - 30);
    expect(SKILLS.shield_slam.cooldown).toBe(2);
    expect(e.engagedWith).toBe(u.uid);
  });

  it('Quick Attack: 80% of the Basic Attack for 1 AP, so the turn goes on', () => {
    const u = makeUnit(kit('twin_daggers'), 'player', { x: 3, y: 3 });
    const e = makeUnit(kit('spear', ''), 'enemy', { x: 4, y: 3 });
    const battle = new Battle(openMap(), [u, e], makeRng(1));
    const full = battle.previewHits(u, SKILLS.basic_attack, e)[0];
    const quick = battle.previewHits(u, SKILLS.quick_attack, e)[0];
    expect(quick).toBe(battle.hitDamage(u, e, { pAtk: 0.8 }));
    expect(quick).toBeLessThan(full);
    battle.perform(u, 'quick_attack', { x: 4, y: 3 });
    expect(u).toMatchObject({ ap: 1, acted: false });
    expect(u.mp).toBe(u.stats.mana - 20);
    battle.perform(u, 'basic_attack', { x: 4, y: 3 }); // turn-ending: uses whatever AP is left
    expect(u).toMatchObject({ ap: 0, acted: true });
  });

  it('Circle Swing belongs to the 2-handed weapons: weapon range for the greatsword, range - 0.5 at 125% for the spear', () => {
    expect(SKILL_TREES.find((t) => t.id === 'weapon_master')!.skills).toEqual(['double_strike', 'execute', 'power_strike', 'in_the_zone']);
    const u = makeUnit(kit('spear'), 'player', { x: 4, y: 3 });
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

  it('Swap to Hand Bow (Dagger and Hand Bow): free; the next weapon attack shoots 4 tiles with no extra P.Pen, then the 3-turn cooldown starts', () => {
    expect(WEAPONS.dagger.name).toBe('Dagger and Hand Bow');
    expect(SKILLS.swap_crossbow.name).toBe('Swap to Hand Bow');
    expect(STATUSES.hand_crossbow).toMatchObject({ name: 'Hand Bow', weaponSwap: { range: 4, pPenPct: 0 } });
    expect(SKILLS.swap_crossbow).toMatchObject({ ap: 0, cooldown: 3, mana: 0, toggleStatus: 'hand_crossbow' });
    const map = openMap();
    const u = makeUnit(kit('dagger'), 'player', { x: 1, y: 3 });
    const e = makeUnit(kit('spear', ''), 'enemy', { x: 5, y: 3 });
    const hidden = makeUnit(kit('spear', ''), 'enemy', { x: 1, y: 6 });
    map.tiles[5][1] = 'rock'; // blocks the shot at (1,6)
    const battle = new Battle(map, [u, e, hidden], makeRng(1));
    expect(battle.canAim(u, SKILLS.basic_attack, e)).toBe(false);
    // Switching it on and off by hand costs nothing and starts no cooldown.
    battle.perform(u, 'swap_crossbow', u);
    battle.perform(u, 'swap_crossbow', u);
    expect(u.cooldowns.swap_crossbow ?? 0).toBe(0);
    expect(u.ap).toBe(2);
    battle.perform(u, 'swap_crossbow', u);
    expect(battle.skillRange(u, SKILLS.basic_attack)).toBe(4);
    expect(battle.canAim(u, SKILLS.basic_attack, e)).toBe(true);
    expect(battle.canAim(u, SKILLS.basic_attack, hidden)).toBe(false); // needs line of sight
    // No extra penetration: the dagger's own 5 flat P.Pen, as in melee.
    const want = battle.hitDamage(u, e, { pAtk: 1 }, 'shot');
    expect(want).toBe(battle.hitDamage(u, e, { pAtk: 1 }));
    expect(battle.previewHits(u, SKILLS.basic_attack, e)).toEqual([want]);
    const hp = e.hp;
    battle.perform(u, 'basic_attack', e);
    expect(hp - e.hp).toBe(want);
    expect(e.engagedWith).toBeFalsy();
    expect(battle.isToggledOn(u, 'hand_crossbow')).toBe(false);
    expect(u.cooldowns.swap_crossbow).toBe(3);
    expect(battle.skillRange(u, SKILLS.basic_attack)).toBe(1.5);
  });

  it('engaged, the Hand Bow can\'t be readied or fired: Fighting Spirit, Tooth for Tooth and opportunity attacks strike with the weapon, and it stays ready', () => {
    const counterer = (passive: string) => {
      const c = kit('dagger');
      c.level = 5;
      c.skillIds = ['swap_crossbow', passive];
      return c;
    };
    // Engaged: it can't be readied at all.
    {
      const u = makeUnit(counterer('fighting_spirit'), 'player', { x: 3, y: 3 });
      const e = makeUnit(kit('spear', ''), 'enemy', { x: 4, y: 3 });
      const battle = new Battle(openMap(), [u, e], makeRng(1));
      u.engagedWith = e.uid;
      e.engagedWith = u.uid;
      expect(battle.isUsable(u, 'swap_crossbow')).toBe(false);
      expect(battle.engagementBlock(u, SKILLS.swap_crossbow, u)).toMatch(/Hand Bow can't be used until you disengage/);
      expect(() => battle.perform(u, 'swap_crossbow', u)).toThrow();
    }
    // Fighting Spirit: readied, then engaged: the free hit is the dagger, and the crossbow stays ready (and put away is free).
    {
      const u = makeUnit(counterer('fighting_spirit'), 'player', { x: 3, y: 3 });
      const e = makeUnit(kit('spear', ''), 'enemy', { x: 4, y: 3 });
      const battle = new Battle(openMap(), [u, e], makeRng(1));
      battle.perform(u, 'swap_crossbow', u);
      (battle as unknown as { engagePair(a: Unit, b: Unit): unknown }).engagePair(e, u);
      expect(battle.isToggledOn(u, 'hand_crossbow')).toBe(true);
      expect(battle.skillRange(u, SKILLS.basic_attack)).toBe(1.5); // engaged: the dagger
      expect(u.cooldowns.swap_crossbow ?? 0).toBe(0);
      expect(battle.isUsable(u, 'swap_crossbow')).toBe(true); // switching it off is fine
    }
    // Tooth for Tooth, engaged: the answer is the dagger; the crossbow stays ready.
    {
      const u = makeUnit(counterer('tooth_for_tooth'), 'player', { x: 3, y: 3 });
      const e = makeUnit(kit('sword_shield', ''), 'enemy', { x: 4, y: 3 });
      const battle = new Battle(openMap(), [u, e], makeRng(1));
      battle.perform(u, 'swap_crossbow', u);
      u.statuses.find((s) => s.id === 'hand_crossbow')!.turns = Infinity;
      u.engagedWith = e.uid;
      e.engagedWith = u.uid;
      battle.endPhase();
      const ev = battle.perform(e, 'basic_attack', u);
      expect(ev).toContainEqual(expect.objectContaining({ type: 'counter', name: 'Tooth for Tooth' }));
      expect(battle.isToggledOn(u, 'hand_crossbow')).toBe(true);
    }
    // Opportunity attack: the foe breaks away and takes the dagger; the crossbow stays ready.
    {
      const u = makeUnit(kit('dagger'), 'player', { x: 3, y: 3 });
      const e = makeUnit(kit('spear', ''), 'enemy', { x: 4, y: 3 });
      const battle = new Battle(openMap(), [u, e], makeRng(1));
      battle.perform(u, 'swap_crossbow', u);
      u.statuses.find((s) => s.id === 'hand_crossbow')!.turns = Infinity;
      u.engagedWith = e.uid;
      e.engagedWith = u.uid;
      battle.endPhase();
      const hp = e.hp;
      const ev = battle.disengage(e);
      expect(e.hp).toBeLessThan(hp);
      expect(ev).toContainEqual(expect.objectContaining({ type: 'damage', cause: 'opportunity' }));
      expect(battle.isToggledOn(u, 'hand_crossbow')).toBe(true);
    }
  });

  it('Hand Bow goes back on the belt at the end of the turn if it wasn\'t fired: no cooldown, and no crossbow counters on the enemy\'s turn', () => {
    const u = makeUnit(kit('dagger'), 'player', { x: 1, y: 3 });
    const e = makeUnit(kit('spear', ''), 'enemy', { x: 5, y: 3 });
    const battle = new Battle(openMap(), [u, e], makeRng(1));
    battle.perform(u, 'swap_crossbow', u);
    expect(battle.isToggledOn(u, 'hand_crossbow')).toBe(true);
    const ev = battle.endPhase();
    expect(battle.isToggledOn(u, 'hand_crossbow')).toBe(false);
    expect(ev).toContainEqual(expect.objectContaining({ type: 'toggle', target: u.uid, name: 'Hand Bow', on: false, reason: 'turn' }));
    expect(u.cooldowns.swap_crossbow ?? 0).toBe(0); // ready again next turn
    expect(battle.skillRange(u, SKILLS.basic_attack)).toBe(1.5);
  });

  it('Corsairs carry Swap to Hand Bow, and the AI readies it only when the shot beats the dagger (a tie stays in melee)', () => {
    expect(ENEMIES.corsair.loadouts[0].weapon).toBe('dagger');
    expect(ENEMIES.corsair.loadouts[0].skills).toContain('swap_crossbow');
    const map = openMap(12, 7);
    for (let y = 0; y < 7; y++) map.tiles[y][6] = 'water'; // the foe is across a river: shoot it or nothing
    const c = makeUnit(kit('dagger'), 'enemy', { x: 9, y: 3 });
    c.character.skillIds = ['swap_crossbow'];
    const foe = makeUnit(kit('spear'), 'player', { x: 5, y: 3 });
    const battle = new Battle(map, [foe, c], makeRng(1));
    battle.endPhase(); // the enemy's turn
    expect(preferredSwap(battle, c)).toBe('swap_crossbow');
    runAiTurn(battle, c);
    expect(foe.hp).toBeLessThan(foe.stats.health);
    expect(c.cooldowns.swap_crossbow).toBe(3);
    // Up close the shot hits exactly as hard as the dagger: a tie, so it keeps the dagger (and the cooldown).
    const near = makeUnit(kit('dagger'), 'enemy', { x: 6, y: 3 });
    const foe2 = makeUnit(kit('spear'), 'player', { x: 5, y: 3 });
    const b2 = new Battle(openMap(), [foe2, near], makeRng(1));
    b2.endPhase();
    expect(preferredSwap(b2, near)).toBeNull();
    runAiTurn(b2, near);
    expect(b2.isToggledOn(near, 'hand_crossbow')).toBe(false);
    expect(near.cooldowns.swap_crossbow ?? 0).toBe(0);
    expect(foe2.hp).toBeLessThan(foe2.stats.health); // it stabbed instead
  });

  it('every weapon class has its skill', () => {
    const second = (id: string) => WEAPONS[id].skills[1];
    expect(['staff', 'crystal'].map(second)).toEqual(['magic_bolt', 'magic_bolt']);
    expect(['greatsword', 'spear'].map(second)).toEqual(['circle_swing', 'circle_swing_spear']);
    expect(['sword_shield', 'mace_shield'].map(second)).toEqual(['shield_slam', 'shield_slam']);
    expect(['longbow', 'shortbow'].map(second)).toEqual(['switch_mode', 'switch_mode']);
    expect(['dagger', 'twin_daggers'].map(second)).toEqual(['swap_crossbow', 'quick_attack']);
    for (const removed of ['shield_up', 'empowered_strike', 'sword_slash', 'spear_thrust']) expect(SKILLS[removed]).toBeUndefined();
  });
});

describe('who gets what gear', () => {
  it('new Adventurers start with a Crude weapon and Crude Leather; slaves and prisoners with nothing', () => {
    const c = createCharacter('New', '#3d7be0', 'greatsword');
    expect([c.weapon, c.armor]).toEqual([gear('greatsword'), gear('leather')]);
    // Gear quality is rolled per piece; plenty of level-5 recruits still have Crude gear (and always Leather armor).
    const recruits = Array.from({ length: 30 }, (_, i) => randomAdventurer(5, makeRng(i + 1)));
    for (const r of recruits) expect(r.armor?.type).toBe('leather');
    expect(recruits.some((r) => r.weapon?.quality === 'crude' && r.armor?.quality === 'crude')).toBe(true);
    const slave = randomAdventurer(5, makeRng(2), { unarmed: true });
    expect([slave.weapon, slave.armor]).toEqual([null, null]);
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
    for (const [type, level, qualities] of [['bandit', 3, ['crude', 'shoddy']], ['assassin', 12, ['common', 'crude']], ['knight', 16, ['common', 'crude']]] as const) {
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
    const knight = Array.from({ length: 40 }, (_, i) => makeEnemy('death_knight', 20, makeRng(i))).find((e) => e.weapon?.type === 'mace_shield')!;
    expect(knight).toMatchObject({ name: 'Death Knight', armor: { type: 'plate' } });
  });

  it("party gear can't be an enemy-only quality or a built-in", () => {
    const c = kit('spear');
    c.weapon = { type: 'spear', quality: 'goblin' };
    c.armor = { type: 'none', quality: 'crude' };
    sanitizeLoadout(c);
    expect([c.weapon, c.armor]).toEqual([null, null]);
  });
});

describe('saves', () => {
  it('keep gear; bad gear is rejected', () => {
    const main = createCharacter('Main', '#3d7be0', 'crystal', undefined, undefined, 'mail');
    main.weapon!.quality = 'fine';
    const state = newCampaign(main, 'Testers', makeRng(3));
    const r = parseSave(serializeSave(state));
    expect(r.ok && r.state.party[0]).toMatchObject({ weapon: { type: 'crystal', quality: 'fine' }, armor: { type: 'mail', quality: 'crude' } });

    const bad = JSON.parse(serializeSave(state));
    bad.party[0].weapon.quality = 'goblin';
    const r3 = parseSave(JSON.stringify(bad));
    expect(!r3.ok && r3.error).toMatch(/party\[0\].weapon.quality/);
  });
});
