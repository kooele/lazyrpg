// Equipment on a character: what it's wielding and wearing, the stats it gives, and how it's named.
import { ADVENTURER_GEAR, ARMORS, ARMOR_TYPES, GEAR_DEFS, NO_ARMOR, OFFHANDS, OFFHAND_TYPES, PAIR_SPLIT, QUALITIES, SKILLS, SMITHY, UNARMED, WEAPONS, WEAPON_TYPES, type GearChances } from '../data/content';
import { ENEMIES, LOOT } from '../data/enemies';
import { PEN_PCT_KEYS, STAT_INFO, STAT_KEYS, type ArmorDef, type Character, type Gear, type GearDef, type GearKind, type OffhandDef, type QualityId, type Stats, type WeaponDef } from '../data/types';

/** Monsters fight with their bodies: no weapon, no armor, no Unarmed or No Armor penalties either. */
export function usesGear(c: Pick<Character, 'enemyType'>): boolean {
  return !c.enemyType || (ENEMIES[c.enemyType]?.loadouts.length ?? 0) > 0;
}

/** The weapon the character fights with (Unarmed without one), or undefined for monsters. */
export function weaponOf(c: Pick<Character, 'enemyType' | 'weapon'>): WeaponDef | undefined {
  if (!usesGear(c)) return undefined;
  return WEAPONS[c.weapon?.type ?? UNARMED] ?? WEAPONS[UNARMED];
}

/** The armor the character wears (No Armor without one), or undefined for monsters. */
export function armorOf(c: Pick<Character, 'enemyType' | 'armor'>): ArmorDef | undefined {
  if (!usesGear(c)) return undefined;
  return ARMORS[c.armor?.type ?? NO_ARMOR] ?? ARMORS[NO_ARMOR];
}

/** Weapon type id ('unarmed' without one; '' for monsters). */
export const weaponType = (c: Pick<Character, 'enemyType' | 'weapon'>) => weaponOf(c)?.id ?? '';

/** Does the weapon take both hands (then an off hand does nothing)? */
export const bothHands = (c: Pick<Character, 'weapon'>): boolean => WEAPONS[c.weapon?.type ?? UNARMED]?.hands === 2;

/**
 * The off hand in use beside a one-handed weapon, or undefined (monsters, nothing there, or a weapon that takes both hands:
 * the off hand then waits in its slot).
 */
export function offhandOf(c: Pick<Character, 'enemyType' | 'weapon' | 'offhand'>): OffhandDef | undefined {
  if (!c.offhand || !usesGear(c) || bothHands(c)) return undefined;
  return OFFHANDS[c.offhand.type];
}

/** The equipment in use: each piece's definition and quality (the weapon first). */
function piecesOf(c: Pick<Character, 'enemyType' | 'weapon' | 'offhand' | 'armor'>): { def: GearDef; quality: QualityId | undefined }[] {
  const slots: [GearDef | undefined, Gear | null | undefined][] = [[weaponOf(c), c.weapon], [offhandOf(c), c.offhand], [armorOf(c), c.armor]];
  return slots.flatMap(([def, g]) => (def ? [{ def, quality: g?.quality }] : []));
}

/** The skills the weapon and the off hand in use bring: the weapon's first is the basic attack. */
export const gearSkills = (c: Pick<Character, 'enemyType' | 'weapon' | 'offhand'>): string[] => [...(weaponOf(c)?.skills ?? []), ...(offhandOf(c)?.skills ?? [])];

/** A new piece of equipment (Crude unless said otherwise). */
export const gear = (type: string, quality: QualityId = 'crude'): Gear => ({ type, quality });

/** "Crude Bow", "Fine Shield", "Masterwork Plate". */
export function gearName(g: Gear, kind: GearKind): string {
  return `${QUALITIES[g.quality]?.name ?? g.quality} ${GEAR_DEFS[kind][g.type]?.name ?? g.type}`;
}

/** What kind of thing a piece is, in a word or two: "Weapon", "Off Hand", "Armor". */
export const KIND_NAMES: Record<GearKind, string> = { weapon: 'Weapon', offhand: 'Off Hand', armor: 'Armor' };

/** Every piece there is to pick from, by where it goes: one-handed weapons, what goes with them, two-handed weapons, armor. */
export const GEAR_GROUPS: readonly { name: string; kind: GearKind; types: readonly string[] }[] = [
  { name: 'One Hand', kind: 'weapon', types: WEAPON_TYPES.filter((id) => WEAPONS[id].hands === 1) },
  { name: 'Off Hand', kind: 'offhand', types: OFFHAND_TYPES },
  { name: 'Two Hands', kind: 'weapon', types: WEAPON_TYPES.filter((id) => WEAPONS[id].hands === 2) },
  { name: 'Armor', kind: 'armor', types: ARMOR_TYPES },
];

/** A piece's name under its group's heading ("Dagger" for the Off-Hand Dagger). */
export const shortName = (kind: GearKind, type: string): string => (kind === 'offhand' ? OFFHANDS[type].pairName : GEAR_DEFS[kind][type].name);

/** Why an off hand does nothing for `c` right now ("The Greatsword takes both hands."), or null. */
export const offhandBlock = (c: Pick<Character, 'weapon'>): string | null => (bothHands(c) ? `The ${WEAPONS[c.weapon!.type].name} takes both hands.` : null);

/** A piece's share of its quality's value: all of it for a two-handed weapon or armor, its part (pairSplit) for a one-handed weapon or an off hand. */
export function gearShare(kind: GearKind, type: string): number {
  if (kind === 'offhand') return PAIR_SPLIT.off;
  return kind === 'weapon' && WEAPONS[type]?.hands === 1 ? PAIR_SPLIT.main : 1;
}

/** What the Smithy asks for a piece, in gold: its quality's value times its share (see gearShare). */
export const gearPrice = (kind: GearKind, type: string, quality: QualityId): number => Math.round((QUALITIES[quality]?.value ?? 0) * gearShare(kind, type));

/** What a piece sells for, in gold: smithy.resale of its price (it was made for someone else). */
export const resaleValue = (kind: GearKind, g: Gear): number => Math.round((QUALITIES[g.quality]?.value ?? 0) * gearShare(kind, g.type) * SMITHY.resale);

/**
 * What the character holds, by name: "Crude Bow", "Fine Sword and Shield", "Fine Sword, Crude Shield" (each of its own
 * quality), "Common Twin Daggers", or "Unarmed". An off hand that isn't in use is left out. `plain`: without the
 * qualities ("Sword and Shield"), where there's no room for more.
 */
export function weaponName(c: Pick<Character, 'enemyType' | 'weapon' | 'offhand'>, plain = false): string {
  const main = weaponOf(c);
  const off = offhandOf(c);
  if (!main) return '';
  const pair = off && (off.pairName === main.name ? `Twin ${main.name}s` : `${main.name} and ${off.pairName}`);
  if (plain) return main.builtIn && off ? off.name : pair || main.name;
  if (!off) return main.builtIn ? main.name : gearName(c.weapon!, 'weapon');
  const [q, r] = [c.weapon?.quality, c.offhand!.quality];
  if (main.builtIn) return gearName(c.offhand!, 'offhand');
  if (q !== r) return `${gearName(c.weapon!, 'weapon')}, ${QUALITIES[r]?.name ?? r} ${off.pairName}`;
  return `${QUALITIES[r]?.name ?? r} ${pair}`;
}

/** The character's armor by name: "Crude Leather", or "No Armor". */
export function armorName(c: Pick<Character, 'enemyType' | 'armor'>): string {
  return c.armor && ARMORS[c.armor.type] ? gearName(c.armor, 'armor') : (armorOf(c)?.name ?? '');
}

/** What's in one of the character's slots, by name ("Nothing" in an empty off hand). */
export function slotName(c: Pick<Character, 'enemyType' | 'weapon' | 'offhand' | 'armor'>, kind: GearKind): string {
  const g = c[kind];
  if (g && GEAR_DEFS[kind][g.type]) return gearName(g, kind);
  return kind === 'offhand' ? 'Nothing' : (kind === 'weapon' ? weaponOf(c) : armorOf(c))?.name ?? '';
}

/** A piece's flat base stats at a quality (Crude 1x, Common 2x, Fine 4x, Masterwork 7x). */
export function baseStats(def: GearDef, quality: QualityId | undefined): Partial<Stats> {
  const m = def.builtIn ? 1 : (QUALITIES[quality ?? 'crude']?.baseMultiplier ?? 1);
  const out: Partial<Stats> = {};
  for (const [k, v] of Object.entries(def.base)) out[k as keyof Stats] = (v ?? 0) * m;
  return out;
}

/**
 * Add the character's equipment to its stats: every piece's base stats (x quality) first, then every piece's
 * modifiers multiply the total (penetration % adds instead). Rounded. Monsters are left alone.
 */
export function applyGear(stats: Stats, c: Pick<Character, 'enemyType' | 'weapon' | 'offhand' | 'armor'>, opts: { spellblade?: boolean } = {}): Stats {
  const pieces = piecesOf(c);
  const weapon = weaponOf(c);
  for (const { def, quality } of pieces) for (const [k, v] of Object.entries(baseStats(def, quality))) stats[k as keyof Stats] += v ?? 0;
  for (const { def } of pieces) {
    for (const [k, v] of Object.entries(def.modifiers)) {
      const key = k as keyof Stats;
      if (PEN_PCT_KEYS.includes(key)) stats[key] = combinePenPct(stats[key], v ?? 0);
      // Spellblade: the weapon's M.Atk penalty doesn't apply (a bonus still does).
      else if (opts.spellblade && key === 'mAtk' && def === weapon && (v ?? 1) < 1) continue;
      else stats[key] *= v ?? 1;
    }
  }
  for (const k of STAT_KEYS) stats[k] = Math.round(stats[k]);
  return stats;
}

/**
 * Penetration % from different sources multiplies: each ignores its share of the Defense the others leave
 * (50% and 25% = 62.5%, not 75%). Whole percents.
 */
export function combinePenPct(a: number, b: number): number {
  const clamp = (v: number) => Math.min(100, Math.max(0, v));
  return 100 - ((100 - clamp(a)) * (100 - clamp(b))) / 100;
}

/** The chance of each quality at a level from per-level chances (each "at least" chance at most 100%). */
export function gearOdds(c: GearChances, level: number): Record<'crude' | 'common' | 'fine' | 'masterwork', number> {
  const L = Math.max(0, level);
  const masterwork = Math.min(1, c.masterwork * L);
  const fine = Math.max(masterwork, Math.min(1, c.fine * L));
  const common = Math.max(fine, Math.min(1, c.common * L));
  return { crude: 1 - common, common: common - fine, fine: fine - masterwork, masterwork };
}

/**
 * A piece's quality from one roll `x` (0 to 1): below masterwork x level Masterwork, else below fine x level Fine,
 * else below common x level Common, else Crude (the best it qualifies for).
 */
export function rollGearQuality(c: GearChances, level: number, x: number): QualityId {
  const o = gearOdds(c, level);
  return x < o.masterwork ? 'masterwork' : x < o.masterwork + o.fine ? 'fine' : x < o.masterwork + o.fine + o.common ? 'common' : 'crude';
}

/** Qualities the party can own, worst first: Crude, Common, Fine, Masterwork. */
const TIERS = Object.values(QUALITIES).filter((q) => !q.enemyOnly).sort((a, b) => a.baseMultiplier - b.baseMultiplier);

/** The average quality tier of an adventurer's gear at a level (Crude 0, Common 1, Fine 2, Masterwork 3): 0.5 at level 3, 1.25 at 8, 2.1 at 20. */
export function averageGearTier(level: number): number {
  const odds = gearOdds(ADVENTURER_GEAR.chancePerLevel, level);
  return TIERS.reduce((t, q, i) => t + i * (odds[q.id as keyof typeof odds] ?? 0), 0);
}

/**
 * The quality of a piece of a human enemy's gear, from one roll `x` (0 to 1): loot.humanGear.tiersBelow tiers below the
 * average of an adventurer of that level, up or down to a whole tier so that it averages out (but a chance under
 * humanGear.minChance of a tier above Crude doesn't count). Below Crude it's Shoddy
 * (humanGear.worst): nothing the party would take.
 */
export function humanGearQuality(level: number, x: number): QualityId {
  const at = averageGearTier(level) - LOOT.humanGear.tiersBelow;
  const low = Math.floor(at);
  const chance = low >= 0 && at - low < LOOT.humanGear.minChance ? 0 : at - low;
  const tier = low + (x < chance ? 1 : 0);
  return tier < 0 ? LOOT.humanGear.worst : TIERS[Math.min(tier, TIERS.length - 1)].id;
}

/** What a figure is drawn with: the pose and what's in its hands ("bow", "sword+shield"), and the armor's outfit ('' = the body model's own clothes). */
export interface FigureKit {
  art: string;
  outfit: string;
}

export function figureKit(c: Pick<Character, 'enemyType' | 'weapon' | 'offhand' | 'armor'>): FigureKit {
  const off = offhandOf(c);
  return { art: `${weaponOf(c)?.art ?? ''}${off ? `+${off.id}` : ''}`, outfit: armorOf(c)?.outfit ?? '' };
}

/** The combined modifier the character's gear puts on a stat: multipliers multiply (1 = none); penetration % adds (0 = none). */
export function gearModifier(c: Pick<Character, 'enemyType' | 'weapon' | 'offhand' | 'armor'>, k: keyof Stats): number {
  const pct = PEN_PCT_KEYS.includes(k);
  let out = pct ? 0 : 1;
  for (const { def } of piecesOf(c)) {
    const v = def.modifiers[k];
    if (v === undefined) continue;
    out = pct ? out + v : out * v;
  }
  return out;
}

/** The flat amount the character's gear adds to a stat (base stats x quality, before modifiers). */
export function gearBase(c: Pick<Character, 'enemyType' | 'weapon' | 'offhand' | 'armor'>, k: keyof Stats): number {
  return piecesOf(c).reduce((sum, { def, quality }) => sum + (baseStats(def, quality)[k] ?? 0), 0);
}

/** A stat amount or modifier as a short label: "+15 P.Atk", "x0.8 M.Atk", "+50% P.Pen". */
export function statBonusText(k: keyof Stats, v: number, kind: 'base' | 'modifier'): string {
  const short = { pPen: 'P.Pen', pPenPct: 'P.Pen', mPen: 'M.Pen', mPenPct: 'M.Pen' }[k as string] ?? STAT_SHORT[k];
  if (kind === 'base') return `+${Number(v.toFixed(1))} ${short}`;
  return PEN_PCT_KEYS.includes(k) ? `+${v}% ${short}` : `x${Number(v.toFixed(2))} ${short}`;
}
const STAT_SHORT = Object.fromEntries(Object.entries(STAT_INFO).map(([k, v]) => [k, v.short])) as Record<keyof Stats, string>;

/** A piece's stats as text lines: "Base: +12 P.Atk, +6 M.Atk" (at a quality) and "Modifiers: x0.75 M.Atk" (left out if it has none). */
export function gearStatLines(def: GearDef, quality: QualityId = 'crude'): string[] {
  const base = Object.entries(baseStats(def, quality)).filter(([, v]) => v).map(([k, v]) => statBonusText(k as keyof Stats, v!, 'base'));
  const mods = Object.entries(def.modifiers).map(([k, v]) => statBonusText(k as keyof Stats, v!, 'modifier'));
  return [`Base: ${base.join(', ') || 'None'}`, ...(mods.length ? [`Modifiers: ${mods.join(', ')}`] : [])];
}

/** What a piece is, for a line under its name: "One-Handed · Range 1.5", "Off Hand", "Body Armor". */
export function gearKindLine(kind: GearKind, type: string): string {
  const w = kind === 'weapon' ? WEAPONS[type] : undefined;
  return w ? `${w.hands === 2 ? 'Two-Handed' : 'One-Handed'} · Range ${w.range}` : kind === 'offhand' ? 'Off Hand' : 'Body Armor';
}

/** "Skills: Basic Attack, Circle Swing" for a weapon or an off hand (nothing for armor). */
export function gearSkillLine(kind: GearKind, type: string): string[] {
  const def = GEAR_DEFS[kind][type];
  return def && 'skills' in def ? [`Skills: ${def.skills.map((s) => SKILLS[s]?.name ?? s).join(', ')}`] : [];
}

/** A piece's tooltip at a quality: name, what it is, description, base stats, modifiers, skills. */
export function gearTooltip(kind: GearKind, type: string, quality: QualityId = 'crude'): string {
  const def = GEAR_DEFS[kind][type];
  if (!def) return '';
  return [gearName({ type, quality }, kind), gearKindLine(kind, type), def.description, ...gearStatLines(def, quality), ...gearSkillLine(kind, type)].join('\n');
}
