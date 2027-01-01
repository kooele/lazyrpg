// Classes: the builds adventurers in the city follow (the guild hall, rival parties, the slave market), so a recruit's
// gear, skills, passives and Body training pull the same way. A player's own members can be built any way at all.
import type { StatKey } from './types';

export const CLASS_IDS = ['guardian', 'bruiser', 'lancer', 'rogue', 'archer', 'elementalist', 'arcanist', 'cleric', 'paladin', 'spellblade'] as const;
export type ClassId = (typeof CLASS_IDS)[number];

export interface ClassDef {
  name: string;
  /** What they're for, for the Guide (reads on from the name). */
  role: string;
  /** How common they are: their share of every class's weight. */
  weight: number;
  /** One of these at random, and one of `offhands` with it if it takes one hand. */
  weapons: readonly string[];
  offhands?: readonly string[];
  armors: readonly string[];
  /** Tree skills in the order they learn them, as their level unlocks them. A skill listed again is its next rank. What only another of the class's weapons teaches is passed over. */
  core: readonly string[];
  /** Skills some of them pick up on the side, in no order. */
  extras: readonly string[];
  /** The first passive they take, then the others in any order. */
  passives: readonly string[];
  /** Body training that suits them, the most important first (talent in these makes the class more likely too). */
  body: readonly StatKey[];
}

export const CLASSES: Record<ClassId, ClassDef> = {
  guardian: {
    name: 'Guardian', role: 'holds the line behind a shield', weight: 3,
    weapons: ['sword', 'mace'], offhands: ['shield'], armors: ['plate', 'mail'],
    core: ['charge', 'double_strike', 'mace_sunder', 'engage', 'parry', 'concuss', 'tough_it_out', 'shield_slam', 'double_strike', 'mace_sunder', 'kick', 'single_combat', 'deep_dents', 'tough_it_out', 'charge', 'blade_dance', 'earthshaker', 'heroic_leap', 'double_strike', 'mace_sunder'],
    extras: ['pocket_sand', 'sucker_punch'],
    passives: ['tooth_for_tooth', 'lockdown', 'iron_will', 'fighting_spirit', 'bloodlust'],
    body: ['health', 'defense', 'pAtk'],
  },
  bruiser: {
    name: 'Bruiser', role: 'trades blows up close with a greatsword', weight: 3,
    weapons: ['greatsword'], armors: ['mail', 'plate'],
    core: ['greatsword_cleave', 'kick', 'wind_up', 'greatsword_cleave', 'execute', 'charge', 'room_to_swing', 'greatsword_cleave', 'sucker_punch', 'whirlwind', 'execute', 'tough_it_out', 'kick'],
    extras: ['pocket_sand', 'life_risking_strike', 'brutalize', 'blitz'],
    passives: ['bloodlust', 'serial', 'soul_reaper', 'fighting_spirit', 'iron_will'],
    body: ['pAtk', 'health', 'defense'],
  },
  lancer: {
    name: 'Lancer', role: 'charges in with a spear and strikes from a step away', weight: 2,
    weapons: ['spear'], armors: ['mail', 'leather'],
    core: ['power_strike', 'charge', 'butt_strike', 'power_strike', 'spear_set_spear', 'charge', 'keep_away', 'power_strike', 'blitz', 'impale', 'hit_and_run', 'charge'],
    extras: ['hook', 'engage', 'kick', 'tough_it_out', 'pocket_sand'],
    passives: ['lockdown', 'serial', 'fighting_spirit', 'bloodlust', 'soul_reaper'],
    body: ['pAtk', 'health', 'defense'],
  },
  rogue: {
    name: 'Rogue', role: 'strikes from behind and slips away', weight: 3,
    weapons: ['dagger'], offhands: ['dagger', 'hand_bow'], armors: ['leather'],
    core: ['backstab', 'stealth', 'sidestep', 'flicker_strike', 'backstab', 'life_risking_strike', 'hit_and_run', 'rhythm', 'flicker_strike', 'shadow_step', 'backstab', 'in_the_zone'],
    extras: ['dagger_poisoned_blade', 'pocket_sand', 'kick', 'sucker_punch'],
    passives: ['assassin', 'scout', 'serial', 'bloodlust', 'soul_reaper'],
    body: ['pAtk', 'health', 'mana'],
  },
  archer: {
    name: 'Archer', role: 'shoots from afar', weight: 4,
    weapons: ['bow'], armors: ['leather'],
    core: ['double_strike', 'snap_shot', 'double_strike', 'scatter', 'hit_and_run', 'light_feet', 'double_strike', 'in_the_zone', 'shadow_step'],
    extras: ['piercing_shot', 'steady', 'stealth', 'pocket_sand', 'kick', 'tough_it_out'],
    passives: ['scout', 'serial', 'soul_reaper', 'assassin', 'bloodlust'],
    body: ['pAtk', 'health', 'mana'],
  },
  elementalist: {
    name: 'Elementalist', role: 'burns and freezes enemies, and the ground they stand on', weight: 3,
    weapons: ['staff'], armors: ['leather'],
    core: ['ignite', 'freeze', 'fireball', 'iceblast', 'ignite', 'lightning_strike', 'firestorm', 'freeze', 'blizzard', 'sonic_boom'],
    extras: ['draft', 'rain', 'arcane_bolt', 'arcane_shift', 'quick_cast'],
    passives: ['mana_core', 'afflictor', 'amplify', 'soul_reaper'],
    body: ['mAtk', 'mana', 'health'],
  },
  arcanist: {
    name: 'Arcanist', role: 'hits hard with arcane bolts and teleports out of trouble', weight: 2,
    weapons: ['staff'], armors: ['leather'],
    core: ['arcane_bolt', 'arcane_shift', 'arcane_bolt', 'arcane_pulse', 'arcane_flux', 'quick_cast', 'arcane_bolt', 'explosion_spell', 'arcane_shift'],
    extras: ['ignite', 'freeze', 'sonic_boom', 'barrier'],
    passives: ['mana_core', 'amplify', 'soul_reaper', 'iron_will'],
    body: ['mAtk', 'mana', 'health'],
  },
  cleric: {
    name: 'Cleric', role: 'heals and shields the party', weight: 3,
    weapons: ['staff'], armors: ['leather'],
    core: ['heal', 'cleanse', 'protection', 'barrier', 'heal', 'smite', 'emergency_heal', 'quick_cleanse', 'heal'],
    extras: ['arcane_bolt', 'deep_cleanse', 'arcane_shift', 'revelation'],
    passives: ['surge', 'mana_core', 'iron_will', 'bloodlust'],
    body: ['mAtk', 'mana', 'health'],
  },
  paladin: {
    name: 'Paladin', role: 'fights in front, and heals and shields whoever is beside them', weight: 2,
    weapons: ['mace', 'sword'], offhands: ['shield'], armors: ['mail', 'plate'],
    core: ['heal', 'charge', 'protection', 'engage', 'tough_it_out', 'barrier', 'smite', 'heal', 'emergency_heal'],
    extras: ['cleanse', 'deep_cleanse', 'kick', 'double_strike', 'parry', 'mace_sunder', 'concuss', 'shield_slam'],
    passives: ['spellblade', 'surge', 'iron_will', 'tooth_for_tooth', 'fighting_spirit'],
    body: ['health', 'mAtk', 'defense'],
  },
  spellblade: {
    name: 'Spellblade', role: 'puts magic into every swing', weight: 2,
    weapons: ['greatsword', 'sword', 'spear', 'dagger'], offhands: ['dagger', 'shield'], armors: ['leather'],
    core: ['ignite', 'double_strike', 'power_strike', 'greatsword_cleave', 'backstab', 'flicker_strike', 'arcane_weapon', 'arcane_shift', 'double_strike', 'power_strike', 'greatsword_cleave', 'execute', 'room_to_swing', 'keep_away', 'rhythm', 'single_combat', 'in_the_zone', 'whirlwind', 'impale', 'blade_dance', 'soul_ignition', 'flicker_strike', 'double_strike', 'power_strike', 'greatsword_cleave'],
    extras: ['fire_weapon', 'ice_weapon', 'arcane_pulse', 'freeze'],
    passives: ['spellblade', 'mana_core', 'fighting_spirit', 'tooth_for_tooth', 'soul_reaper'],
    body: ['pAtk', 'mAtk', 'mana'],
  },
};
