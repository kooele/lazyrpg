// Reference Adventurer builds: the archetypes the strength model measures quests against (src/game/power.ts) and the
// balance simulations field (tools/balance). Skills are listed in the order a player would pick them, ranks included
// (a skill listed again is its next rank); only ones the level has unlocked count, and Body gets the points left. The AI can't place zones (Firestorm, Blizzard) or use teleports and cones well, so builds lean on
// skills it plays properly.
import { PASSIVE_SKILLS, SKILLS, maxBodyRank, passiveSlotsForLevel, skillPointsForLevel } from '../data/content';
import type { BodyInvestment, Character, QualityId, StatKey, Talent, Talents } from '../data/types';
import { fitsWeapon, rankOf, setRank, unmetNeeds } from './character';
import { gear } from './gear';
import { talentStats } from './talent';

export interface Build {
  id: string;
  weapon: string;
  /** What goes with a one-handed weapon. */
  offhand?: string;
  armor: string;
  /** Skill picks in order: a skill's first appearance learns it, each later one raises its rank (up to its max). */
  skills: string[];
  /** Passives, in the order their slots are filled (one slot at each of passives.levels). */
  passives: string[];
  /** Body tab investment, in order of preference (each stat up to its cap). */
  body: StatKey[];
  /**
   * The talent spread a player would train for this role, averaging B (growth 1.2): front liners high in Health and
   * Armor, damage dealers high in their attack stat and Mana.
   */
  talents: Talents;
}

const FRONT: Talents = { health: 'A', defense: 'A', pAtk: 'B', resist: 'B', mana: 'C', mAtk: 'C' };
const PHYSICAL: Talents = { pAtk: 'A', mana: 'A', health: 'B', defense: 'B', resist: 'C', mAtk: 'C' };
const MAGICAL: Talents = { mAtk: 'A', mana: 'A', health: 'B', resist: 'B', defense: 'C', pAtk: 'C' };

export const BUILDS: Record<string, Build> = {
  guardian: {
    id: 'guardian', weapon: 'sword', offhand: 'shield', armor: 'plate',
    skills: ['engage', 'double_strike', 'charge', 'parry', 'tough_it_out', 'double_strike', 'execute', 'blade_dance', 'charge', 'single_combat', 'blitz',
      'double_strike', 'charge', 'tough_it_out', 'kick', 'kick', 'kick'],
    passives: ['fighting_spirit', 'tooth_for_tooth', 'iron_will', 'bloodlust'],
    body: ['health', 'defense', 'pAtk'], talents: FRONT,
  },
  caster: {
    id: 'caster', weapon: 'staff', armor: 'leather',
    skills: ['ignite', 'magic_bolt', 'fireball', 'iceblast', 'freeze', 'arcane_bolt', 'ignite', 'focus', 'flashpoint', 'arcane_bolt', 'lightning_strike',
      'meditate', 'freeze', 'explosion_spell', 'ignite', 'arcane_bolt'],
    passives: ['mana_core', 'soul_reaper', 'amplify', 'afflictor'],
    body: ['mAtk', 'mana', 'health'], talents: MAGICAL,
  },
  archer: {
    id: 'archer', weapon: 'bow', armor: 'leather',
    skills: ['double_strike', 'pocket_sand', 'double_strike', 'snap_shot', 'scatter', 'hit_and_run', 'in_the_zone', 'light_feet', 'double_strike', 'shadow_step'],
    passives: ['scout', 'serial', 'soul_reaper', 'bloodlust'],
    body: ['pAtk', 'health', 'mana'], talents: PHYSICAL,
  },
  cleric: {
    id: 'cleric', weapon: 'staff', armor: 'leather',
    skills: ['heal', 'magic_bolt', 'protection', 'shared_light', 'barrier', 'heal', 'smite', 'meditate', 'emergency_heal', 'heal', 'gentle_hand', 'cleanse', 'magic_bolt',
      'magic_bolt', 'ignite', 'ignite'],
    passives: ['mana_core', 'iron_will', 'bloodlust', 'surge'],
    body: ['mAtk', 'mana', 'health'], talents: MAGICAL,
  },
  warrior: {
    id: 'warrior', weapon: 'sword', offhand: 'shield', armor: 'leather', talents: FRONT,
    skills: ['kick', 'double_strike', 'engage', 'charge', 'double_strike', 'tough_it_out', 'execute', 'charge',
      'double_strike', 'charge', 'kick', 'tough_it_out', 'parry', 'kick'],
    passives: ['fighting_spirit', 'bloodlust', 'iron_will', 'tooth_for_tooth'],
    body: ['health', 'pAtk', 'defense'],
  },
  bruiser: {
    id: 'bruiser', weapon: 'greatsword', armor: 'mail',
    skills: ['greatsword_cleave', 'kick', 'greatsword_cleave', 'wind_up', 'execute', 'charge', 'kick', 'whirlwind', 'greatsword_cleave', 'room_to_swing',
      'sucker_punch', 'charge', 'blitz', 'tough_it_out', 'kick', 'tough_it_out'],
    passives: ['bloodlust', 'fighting_spirit', 'soul_reaper', 'iron_will'],
    body: ['pAtk', 'health', 'defense'], talents: PHYSICAL,
  },
};

/** Builds off the usual party, to try a weapon out in the simulations (`--builds`). */
export const TRIAL_BUILDS: Record<string, Build> = {
  breaker: {
    id: 'breaker', weapon: 'mace', offhand: 'shield', armor: 'plate',
    skills: ['mace_sunder', 'charge', 'engage', 'concuss', 'mace_sunder', 'tough_it_out', 'concussive_slam', 'earthshaker', 'charge', 'deep_dents', 'mace_sunder',
      'kick', 'blitz', 'charge', 'kick', 'tough_it_out', 'kick'],
    passives: ['fighting_spirit', 'tooth_for_tooth', 'iron_will', 'bloodlust'],
    body: ['health', 'defense', 'pAtk'], talents: FRONT,
  },
  lancer: {
    id: 'lancer', weapon: 'spear', armor: 'mail',
    skills: ['power_strike', 'charge', 'butt_strike', 'power_strike', 'circle_swing_spear', 'charge', 'impale', 'power_strike', 'keep_away', 'blitz', 'tough_it_out',
      'kick', 'charge', 'kick', 'tough_it_out', 'kick'],
    passives: ['bloodlust', 'fighting_spirit', 'soul_reaper', 'iron_will'],
    body: ['pAtk', 'health', 'defense'], talents: PHYSICAL,
  },
  rogue: {
    id: 'rogue', weapon: 'dagger', offhand: 'dagger', armor: 'leather',
    skills: ['backstab', 'sidestep', 'flicker_strike', 'backstab', 'dagger_poisoned_blade', 'hit_and_run', 'in_the_zone', 'flicker_strike', 'rhythm', 'backstab',
      'kick', 'sucker_punch', 'pocket_sand', 'kick', 'kick'],
    passives: ['bloodlust', 'soul_reaper', 'serial', 'fighting_spirit'],
    body: ['pAtk', 'health', 'mana'], talents: PHYSICAL,
  },
  marksman: {
    id: 'marksman', weapon: 'bow', armor: 'leather',
    skills: ['double_strike', 'pocket_sand', 'double_strike', 'aim', 'piercing_shot', 'hit_and_run', 'in_the_zone', 'steady', 'double_strike', 'shadow_step'],
    passives: ['scout', 'serial', 'soul_reaper', 'bloodlust'],
    body: ['pAtk', 'health', 'mana'], talents: PHYSICAL,
  },
};

/** Who goes first as the party grows: a front liner, then damage, then support. */
export const PARTY_ORDER = ['guardian', 'caster', 'archer', 'cleric', 'bruiser'];

/** Every growing stat at one grade. */
export function flatTalents(grade: Talent): Talents {
  return Object.fromEntries(talentStats().map((k) => [k, grade]));
}

let serial = 0;

/**
 * One Adventurer of a build at a level and gear quality, at full Health and Morale. `talent` 'profile' uses the
 * build's own spread (average B); a grade gives every stat that grade.
 */
export function buildCharacter(buildId: string, level: number, talent: Talent | 'profile', quality: QualityId): Character {
  const b = BUILDS[buildId] ?? TRIAL_BUILDS[buildId];
  if (!b) throw new Error(`Unknown build ${buildId}`);
  let points = skillPointsForLevel(level);
  // Passives first (a skill point each, one per slot the level has opened).
  for (const id of b.passives) if (!PASSIVE_SKILLS.includes(id)) throw new Error(`Build ${buildId}: ${id} is not a passive`);
  const passiveIds = b.passives.slice(0, passiveSlotsForLevel(level));
  points -= passiveIds.length;
  // Skills and their ranks, in the build's order: a skill not unlocked yet (or whose prerequisites aren't met) is
  // skipped, and so are its ranks.
  const c: Pick<Character, 'skillIds' | 'skillRanks'> = { skillIds: [] };
  for (const id of b.skills) {
    if (points <= 0) break;
    if (!SKILLS[id] || !fitsWeapon({ weapon: gear(b.weapon) }, id)) throw new Error(`Build ${buildId}: no skill ${id} with a ${b.weapon}`);
    if (SKILLS[id].level > level) continue;
    const rank = rankOf(c, id);
    if (!rank) {
      if (Object.keys(unmetNeeds(c, id)).length) continue;
      c.skillIds.push(id);
    } else if (rank < SKILLS[id].maxRank) setRank(c as Character, id, rank + 1);
    else throw new Error(`Build ${buildId}: ${id} is listed past its max rank (${SKILLS[id].maxRank})`);
    points--;
  }
  const body: BodyInvestment = {};
  const cap = maxBodyRank(level);
  for (let i = 0; points > 0 && i < 100; i++) {
    const k = b.body.find((s) => (body[s] ?? 0) < cap);
    if (!k) break;
    body[k] = (body[k] ?? 0) + 1;
    points--;
  }
  serial++;
  return {
    id: `sim${serial}`,
    name: `${buildId} ${serial}`,
    level,
    xp: 0,
    weapon: gear(b.weapon, quality),
    offhand: b.offhand ? gear(b.offhand, quality) : null,
    armor: gear(b.armor, quality),
    skillIds: c.skillIds,
    ...(c.skillRanks ? { skillRanks: c.skillRanks } : {}),
    ...(passiveIds.length ? { passiveIds } : {}),
    appearance: { color: '#3d7be0' },
    talents: talent === 'profile' ? { ...b.talents } : flatTalents(talent),
    body,
    health: 100,
    morale: 100,
  };
}
