// Traits (src/data/traits.ts): rolling them for new adventurers, what they're worth, and hidden traits. An adventurer
// met in the guild hall, a rival party or the slave market (or taken prisoner) keeps their traits hidden: each one is
// revealed the first time it takes effect for the party (a Glutton's first meal, a Cowardly member's first time below
// half HP). Pure logic (no Phaser).
import {
  MAX_TRAITS, RARE_GOOD_VALUE, TRAITS, TRAIT_COUNT_CHANCE, TRAIT_KIND_VALUE, TRAIT_RARITY_WEIGHT, traitCategory,
  type TraitCategory, type TraitDef,
} from '../data/traits';
import { TRAIT_IDS, type Character, type TraitId } from '../data/types';
import type { Rng } from './character';

type HasTraits = Pick<Character, 'traits' | 'hiddenTraits'>;

export const traitsOf = (c: Pick<Character, 'traits'>): TraitId[] => c.traits ?? [];
export const hasTrait = (c: Pick<Character, 'traits'>, id: TraitId) => !!c.traits?.includes(id);
export const isHiddenTrait = (c: HasTraits, id: TraitId) => !!c.hiddenTraits?.includes(id);
/** The traits the party knows about (all of them, for anyone without hidden ones). */
export const knownTraits = (c: HasTraits): TraitId[] => traitsOf(c).filter((t) => !isHiddenTrait(c, t));
/** How many of their traits the party hasn't found out yet. */
export const hiddenTraitCount = (c: HasTraits) => traitsOf(c).filter((t) => isHiddenTrait(c, t)).length;

/**
 * The adventurer as the party knows them: hidden traits left out. A shallow copy, for previews (what a schedule or a
 * meal would do, prices) that mustn't give a hidden trait away. Never change it.
 */
export function asKnown<T extends HasTraits>(c: T): T {
  if (!c.hiddenTraits?.length) return c;
  const { hiddenTraits: _h, ...rest } = c;
  return { ...rest, traits: knownTraits(c) } as T;
}

/** Traits that can be rolled or picked (everything but Protagonist). */
export const PICKABLE_TRAITS: TraitId[] = TRAIT_IDS.filter((t) => !!TRAITS[t].rarity);

/** Do two traits clash (can't be had together)? */
export const traitsClash = (a: TraitId, b: TraitId) => !!(TRAITS[a].clashes?.includes(b) || TRAITS[b].clashes?.includes(a));

/** Picked or rolled traits in a list (Protagonist doesn't count toward MAX_TRAITS). */
export const pickedTraits = (list: readonly TraitId[]) => list.filter((t) => PICKABLE_TRAITS.includes(t));

/** "battle" or "non-battle", for messages. */
export const categoryWord = (c: TraitCategory) => (c === 'battle' ? 'battle' : 'non-battle');
const otherCategory = (c: TraitCategory): TraitCategory => (c === 'battle' ? 'life' : 'battle');

/**
 * Why `id` can't be added to `list` (null if it can): it's there already, the list is full, it clashes, or it would
 * break the split: the first two traits are one battle and one non-battle (so at most two of either).
 */
export function traitAddBlock(list: readonly TraitId[], id: TraitId): string | null {
  if (list.includes(id)) return `Already has ${TRAITS[id].name}.`;
  if (!PICKABLE_TRAITS.includes(id)) return `${TRAITS[id].name} can't be picked.`;
  const picked = pickedTraits(list);
  if (picked.length >= MAX_TRAITS) return `At most ${MAX_TRAITS} traits.`;
  const clash = list.find((t) => traitsClash(t, id));
  if (clash) return `Doesn't go with ${TRAITS[clash].name}.`;
  const cat = traitCategory(id);
  const same = picked.filter((t) => traitCategory(t) === cat).length;
  if (same >= 2 || (same === 1 && picked.length === 1)) return `The next trait has to be a ${categoryWord(otherCategory(cat))} one: the first two are one of each.`;
  return null;
}

/** Why a set of traits isn't allowed (null if it is): too many, two that clash, or two of one kind without the other. */
export function traitListBlock(list: readonly TraitId[]): string | null {
  const picked = pickedTraits(list);
  if (picked.length !== list.filter((t) => t !== 'protagonist').length) return 'One of the traits can\'t be picked.';
  if (picked.length > MAX_TRAITS) return `At most ${MAX_TRAITS} traits.`;
  if (picked.some((a, i) => picked.some((b, j) => j > i && (a === b || traitsClash(a, b))))) return 'Two of the traits don\'t go together.';
  for (const cat of ['battle', 'life'] as const) {
    const same = picked.filter((t) => traitCategory(t) === cat).length;
    if (same >= 2 && same === picked.length) return `Two ${categoryWord(cat)} traits need a ${categoryWord(otherCategory(cat))} one with them.`;
  }
  return null;
}

/** traitAddBlock, and a trait that comes with experience (minLevel, like Veteran) is only for that level and up. */
export function traitPickBlock(list: readonly TraitId[], id: TraitId, level: number): string | null {
  const min = TRAITS[id].minLevel ?? 1;
  return traitAddBlock(list, id) ?? (level < min ? `${TRAITS[id].name} comes with experience: level ${min} and up.` : null);
}

/** How many traits a new adventurer rolls (TRAIT_COUNT_CHANCE: 1, 2 or 3). */
function rollTraitCount(rng: Rng): number {
  let r = rng();
  for (let i = 0; i < TRAIT_COUNT_CHANCE.length; i++) {
    r -= TRAIT_COUNT_CHANCE[i];
    if (r < 0) return i + 1;
  }
  return 1;
}

/**
 * One more trait for `list`, weighted by rarity, among those that fit (level, clashes, the battle / non-battle split),
 * of `category` if given; null if none does.
 */
export function rollOneTrait(list: readonly TraitId[], level: number, rng: Rng, category?: TraitCategory): TraitId | null {
  const pool = PICKABLE_TRAITS.filter((t) => !traitPickBlock(list, t, level) && (!category || traitCategory(t) === category));
  const total = pool.reduce((s, t) => s + TRAIT_RARITY_WEIGHT[TRAITS[t].rarity!], 0);
  let r = rng() * total;
  for (const t of pool) {
    r -= TRAIT_RARITY_WEIGHT[TRAITS[t].rarity!];
    if (r < 0) return t;
  }
  return pool[pool.length - 1] ?? null;
}

/**
 * Traits for a new adventurer of `level`: 1 to 3, weighted by rarity, none clashing. The first is a battle or a
 * non-battle trait alike, the second the other kind, the third either.
 */
export function rollTraits(level: number, rng: Rng): TraitId[] {
  const out: TraitId[] = [];
  const n = rollTraitCount(rng);
  const first: TraitCategory = rng() < 0.5 ? 'battle' : 'life';
  for (let i = 0; i < n; i++) {
    const t = rollOneTrait(out, level, rng, i === 0 ? first : i === 1 ? otherCategory(first) : undefined);
    if (t) out.push(t);
  }
  return out;
}

/** What one trait does to an adventurer's price (TRAIT_KIND_VALUE, rare good traits RARE_GOOD_VALUE, or its own value). */
export function traitValue(id: TraitId): number {
  const d = TRAITS[id];
  return d.value ?? (d.kind === 'good' && d.rarity === 'rare' ? RARE_GOOD_VALUE : TRAIT_KIND_VALUE[d.kind]);
}

/**
 * Traits' price modifier (contract demands, slave prices): each known trait's value multiplied together. Hidden traits
 * don't count: nobody prices in what they don't know. Protagonist never does.
 */
export function traitPriceFactor(c: HasTraits): number {
  return knownTraits(c).filter((t) => PICKABLE_TRAITS.includes(t)).reduce((m, t) => m * traitValue(t), 1);
}

// ---- trait effects -------------------------------------------------------------------------------------

/** Numeric trait fields that multiply something (1 = no change). */
export type TraitMultKey = {
  [K in keyof TraitDef]-?: NonNullable<TraitDef[K]> extends number ? K : never
}[keyof TraitDef];

/** The member's traits that have `key`. */
export const traitsWith = (c: Pick<Character, 'traits'>, key: keyof TraitDef): TraitId[] => traitsOf(c).filter((t) => TRAITS[t][key] !== undefined);

/** Every trait's `key` multiplier, multiplied together (1 without any). */
export const traitMult = (c: Pick<Character, 'traits'>, key: TraitMultKey): number =>
  traitsOf(c).reduce((m, t) => m * ((TRAITS[t][key] as number | undefined) ?? 1), 1);

/** The first of the member's traits that has `key`, with its value. */
export function traitValueOf<K extends keyof TraitDef>(c: Pick<Character, 'traits'>, key: K): { id: TraitId; value: NonNullable<TraitDef[K]> } | null {
  for (const t of traitsOf(c)) {
    const v = TRAITS[t][key];
    if (v !== undefined) return { id: t, value: v as NonNullable<TraitDef[K]> };
  }
  return null;
}

// ---- hidden traits --------------------------------------------------------------------------------------

/** Messages about traits revealed since takeReveals last ran (End Day, a quest report, a scene's toast). */
const revealed: string[] = [];

/** The message for a revealed trait. */
export const revealText = (c: Pick<Character, 'name'>, id: TraitId) => `${c.name} shows a hidden trait: ${TRAITS[id].name}. ${TRAITS[id].description}`;

/**
 * The party finds out about one of `c`'s traits, as it takes effect. Returns whether it was hidden. `quiet`: no
 * message (battle shows its own).
 */
export function revealTrait(c: Character, id: TraitId, quiet = false): boolean {
  if (!c.hiddenTraits?.includes(id)) return false;
  c.hiddenTraits = c.hiddenTraits.filter((t) => t !== id);
  if (!c.hiddenTraits.length) delete c.hiddenTraits;
  if (!quiet) revealed.push(revealText(c, id));
  return true;
}

/** Reveal every one of `ids` the member has (when they've just made a difference). */
export function revealAll(c: Character, ids: readonly TraitId[]): void {
  for (const id of ids) if (hasTrait(c, id)) revealTrait(c, id);
}

/** The messages about traits revealed since the last call (and forget them). */
export function takeReveals(): string[] {
  return revealed.splice(0);
}

/** Hide all of a new adventurer's traits (someone the party has only just met). */
export function hideTraits(c: Character): void {
  const list = pickedTraits(traitsOf(c));
  if (list.length) c.hiddenTraits = [...list];
  else delete c.hiddenTraits;
}

/**
 * `amount` times the member's `key` multipliers (XP, Health recovered...), revealing the traits behind it when it
 * comes to something (`amount` isn't 0).
 */
export function scaleByTraits(c: Character, key: TraitMultKey, amount: number): number {
  let out = amount;
  for (const t of traitsWith(c, key)) {
    const m = TRAITS[t][key] as number;
    if (m === 1) continue;
    out *= m;
    if (amount) revealTrait(c, t);
  }
  return out;
}

/**
 * Reveal each of `ids` that `c` has hidden and that makes a difference to `f` right now: `f` gives another result
 * with that trait taken away. For effects worked out from the traits (what a meal is worth to them).
 */
export function revealIfMatters(c: Character, ids: readonly TraitId[], f: (x: Character) => unknown): void {
  const hidden = ids.filter((t) => isHiddenTrait(c, t));
  if (!hidden.length) return;
  const base = f(c);
  for (const id of hidden) if (f({ ...c, traits: traitsOf(c).filter((t) => t !== id) }) !== base) revealTrait(c, id);
}

/** XP a member gains from `amount` after their traits (Quick Learner x1.25, Veteran x0.75), rounded; reveals them. */
export const traitXp = (c: Character, amount: number) => Math.round(scaleByTraits(c, 'xp', amount));
