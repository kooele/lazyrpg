// Random people for Arch City: names, looks, and ready-to-fight adventurers.
import { ADVENTURER_GEAR, PALETTE, PASSIVE_SKILLS, SKILLS, SKILL_TREES, WEAPON_TYPES, skillPointsForLevel, maxBodyRank, passiveSlotsForLevel } from '../data/content';
import { gear, rollGearQuality } from './gear';
import {
  FACE_COUNT, FACIAL_HAIR, HAIR_COLORS, HAIR_STYLES, SEXES, SKIN_TONES,
  type BodyInvestment, type StatKey, type BodyModel, type Character, type FaceShape, type FacialHair, type HairColor, type HairStyle, type Look, type Sex, type SkinTone, type TraitId,
} from '../data/types';
import { bodyStats, freePoints, newId, rankOf, type Rng } from './character';
import { learnBlock, learnSkill } from './skillTree';
import { rollTalents } from './talent';
import { rollTraits } from './traits';

export const SEX_NAMES: Record<Sex, string> = { male: 'Male', female: 'Female' };
export const SKIN_NAMES: Record<SkinTone, string> = {
  pale: 'Pale', light: 'Light', fair: 'Fair', olive: 'Olive', lightBrown: 'Light Brown', brown: 'Brown',
};
export const HAIR_NAMES: Record<HairStyle, string> = {
  crewCut: 'Crew Cut', bowlCut: 'Bowl Cut', permed: 'Permed', tied: 'Tied',
  longLoose: 'Long and Loose', topknot: 'Topknot', shaggy: 'Shaggy', sidePart: 'Side Part', buzzCut: 'Buzz Cut', spiky: 'Spiky',
  bobCut: 'Bob Cut', ponytail: 'Ponytail', crownBraid: 'Crown Braid', downWithBangs: 'Down with Bangs', braided: 'Braided', bun: 'Bun',
  longStraight: 'Long and Straight', longWaves: 'Long Waves', curtainBangs: 'Curtain Bangs', twinTails: 'Twin Tails', halfUp: 'Half Up',
  sideShave: 'Side Shave', wavyLob: 'Wavy Lob', pixieCut: 'Pixie Cut',
};
export const HAIR_COLOR_NAMES: Record<HairColor, string> = {
  black: 'Black', darkBrown: 'Dark Brown', brown: 'Brown', auburn: 'Auburn', red: 'Red', blonde: 'Blonde', ash: 'Ash',
};
/** Expression names (src/art/unitArt.js EXPRESSIONS), shared by both sexes. */
const EXPRESSION_NAMES = ['Earnest', 'Gentle', 'Stern', 'Fierce', 'Calm', 'Sly', 'Aloof', 'Grim'];
export const FACE_NAMES: Record<Sex, string[]> = { male: EXPRESSION_NAMES, female: EXPRESSION_NAMES };

const pick = <T>(list: readonly T[], rng: Rng): T => list[Math.floor(rng() * list.length)];
export const randInt = (lo: number, hi: number, rng: Rng) => lo + Math.floor(rng() * (hi - lo + 1));

/** Head shape for generated people: 50% normal, 30% narrow, 20% wide. */
export function randomFaceShape(rng: Rng): FaceShape {
  const r = rng();
  return r < 0.5 ? 'normal' : r < 0.8 ? 'narrow' : 'wide';
}

export const FACE_SHAPE_NAMES: Record<FaceShape, string> = { normal: 'Normal', narrow: 'Narrow', wide: 'Wide' };
export const FACIAL_HAIR_NAMES: Record<FacialHair, string> = { none: 'None', stubble: 'Stubble', beard: 'Beard', moustache: 'Moustache' };

/** Facial hair for generated men: 40% none, 20% each of stubble, beard and moustache. */
export function randomFacialHair(rng: Rng): FacialHair {
  const r = rng();
  return r < 0.4 ? 'none' : FACIAL_HAIR[1 + Math.min(2, Math.floor((r - 0.4) / 0.2))];
}

export function randomLook(rng: Rng, sex: Sex = pick(SEXES, rng)): Look {
  return {
    sex,
    skin: pick(SKIN_TONES, rng),
    face: randInt(1, FACE_COUNT, rng),
    faceShape: randomFaceShape(rng),
    hair: pick(HAIR_STYLES[sex], rng),
    hairColor: pick(HAIR_COLORS, rng),
    ...(sex === 'male' ? { facial: randomFacialHair(rng) } : {}),
  };
}

/** Keep a look valid when its sex changes (hair styles differ by sex). */
export function fixLook(look: Look): Look {
  const styles: readonly string[] = HAIR_STYLES[look.sex];
  const { facial, ...rest } = look;
  return { ...rest, hair: styles.includes(look.hair) ? look.hair : HAIR_STYLES[look.sex][0], ...(look.sex === 'male' && facial ? { facial } : {}) };
}

/** The custom look closest to one of the fixed body models (for characters made without a look). */
export function lookFromModel(model: BodyModel | string | undefined): Look {
  const table: Record<string, Look> = {
    m1: { sex: 'male', skin: 'light', face: 1, hair: 'crewCut', hairColor: 'brown' },
    m2: { sex: 'male', skin: 'fair', face: 4, hair: 'tied', hairColor: 'black' },
    m3: { sex: 'male', skin: 'brown', face: 3, hair: 'crewCut', hairColor: 'black' },
    m4: { sex: 'male', skin: 'pale', face: 2, hair: 'bowlCut', hairColor: 'blonde' },
    f1: { sex: 'female', skin: 'light', face: 1, hair: 'downWithBangs', hairColor: 'brown' },
    f2: { sex: 'female', skin: 'pale', face: 2, hair: 'ponytail', hairColor: 'red' },
    f3: { sex: 'female', skin: 'brown', face: 3, hair: 'bun', hairColor: 'black' },
    f4: { sex: 'female', skin: 'fair', face: 4, hair: 'bobCut', hairColor: 'blonde' },
  };
  return { ...(table[model ?? ''] ?? table.m1) };
}

// Old-world and fantasy names, plus popular modern baby names, so the city rarely repeats a name.
const NAMES: Record<Sex, string[]> = {
  male: [
    'Aldric', 'Corvin', 'Fenwick', 'Halvard', 'Jory', 'Bram', 'Cedric', 'Dorian', 'Edric', 'Garrick', 'Hugo', 'Ivo', 'Kester',
    'Lucan', 'Marek', 'Nils', 'Osric', 'Piers', 'Quill', 'Roderick', 'Silas', 'Tobin', 'Ulric', 'Vance', 'Wendel', 'Yorick',
    'Alaric', 'Benedikt', 'Caspian', 'Dunstan', 'Emeric', 'Falk', 'Gideon', 'Hale', 'Ansel', 'Merrick', 'Rowan', 'Leof', 'Odo',
    'Anselm', 'Barnaby', 'Bertram', 'Caedmon', 'Conrad', 'Desmond', 'Eamon', 'Edmund', 'Evander', 'Florian', 'Godric', 'Gunnar',
    'Hadrian', 'Harald', 'Ingram', 'Isidore', 'Jasper', 'Lambert', 'Leopold', 'Lorcan', 'Magnus', 'Matthias', 'Mordecai',
    'Norbert', 'Oswin', 'Percival', 'Quentin', 'Ragnar', 'Reinhold', 'Rupert', 'Sebastian', 'Sigmund', 'Stellan', 'Thaddeus',
    'Theobald', 'Torvald', 'Tristan', 'Ulf', 'Valentin', 'Wilhelm', 'Wolfram', 'Xander', 'Yannick', 'Zoltan', 'Aurelio', 'Bjorn',
    'Cormac', 'Darius', 'Einar', 'Fergus', 'Gawain', 'Hector', 'Ignatius', 'Kaspar', 'Leander', 'Malachi', 'Niall', 'Oberon',
    'Pascal', 'Radomir', 'Soren', 'Tybalt', 'Ulysses', 'Viggo', 'Wystan', 'Zephyr', 'Liam', 'Noah', 'Oliver', 'Elijah', 'James',
    'William', 'Benjamin', 'Lucas', 'Henry', 'Theodore', 'Jack', 'Levi', 'Alexander', 'Mateo', 'Daniel', 'Michael', 'Mason',
    'Ethan', 'Owen', 'Samuel', 'Asher', 'Leo', 'Wyatt', 'Ezra', 'Luca', 'Hudson', 'Grayson', 'Elias', 'Julian', 'Isaac', 'Aiden',
    'Caleb', 'Nathan', 'Miles', 'Kai', 'Ryan', 'Arlo', 'Jaxon', 'Enzo', 'Atlas', 'Felix', 'Finn', 'Milo', 'Rhys', 'Theo', 'Axel',
    'Beckett', 'Bennett', 'Callum', 'Declan', 'Emmett', 'Ezekiel', 'Gael', 'Hayes', 'Jude', 'Kian', 'Landon', 'Maverick',
    'Nolan', 'Otto', 'Ronan', 'Sawyer', 'Tobias', 'Weston', 'Zane', 'Archer', 'Brooks', 'Cole', 'Dante', 'Eli', 'Ford', 'Graham',
    'Harrison', 'Jonah', 'Knox', 'Lincoln', 'Micah', 'Nico', 'Oscar', 'Rhett', 'Santiago', 'Thiago', 'Vincent', 'Wade', 'Zion'],
  female: [
    'Brienne', 'Dahlia', 'Edda', 'Gwyn', 'Isolde', 'Astrid', 'Beatrix', 'Celandine', 'Delphine', 'Elowen', 'Freya', 'Greta',
    'Hilde', 'Ingrid', 'Juniper', 'Kestrel', 'Liesel', 'Maren', 'Nessa', 'Odette', 'Petra', 'Rosalind', 'Sigrid', 'Thea', 'Ursa',
    'Vesna', 'Wren', 'Ysolde', 'Alys', 'Briar', 'Cressida', 'Ebba', 'Fenna', 'Ilse', 'Linnea', 'Mira', 'Saoirse', 'Tilde',
    'Vala', 'Zora', 'Adelheid', 'Aveline', 'Brunhild', 'Cordelia', 'Dagny', 'Elspeth', 'Ermengarde', 'Fiora', 'Gisela',
    'Gwendolyn', 'Helvi', 'Imogen', 'Jessamy', 'Katarina', 'Leocadia', 'Lisbet', 'Matilda', 'Melisande', 'Morwenna', 'Nimue',
    'Oriana', 'Ottilie', 'Perpetua', 'Rhiannon', 'Rowena', 'Seraphine', 'Solveig', 'Tamsin', 'Thora', 'Ulrika', 'Valeska',
    'Wilhelmina', 'Yvaine', 'Zelda', 'Agathe', 'Brynja', 'Clemence', 'Desdemona', 'Eira', 'Fianna', 'Guinevere', 'Hesper',
    'Isaura', 'Jorunn', 'Leonie', 'Mabyn', 'Nerys', 'Ondine', 'Rosamund', 'Sybil', 'Tova', 'Una', 'Verena', 'Winifred', 'Yseult',
    'Olivia', 'Emma', 'Charlotte', 'Amelia', 'Sophia', 'Mia', 'Isabella', 'Ava', 'Evelyn', 'Luna', 'Harper', 'Sofia', 'Camila',
    'Eleanor', 'Elizabeth', 'Violet', 'Scarlett', 'Emily', 'Hazel', 'Lily', 'Gianna', 'Aurora', 'Penelope', 'Aria', 'Nora',
    'Chloe', 'Ellie', 'Mila', 'Avery', 'Layla', 'Abigail', 'Ella', 'Isla', 'Eliana', 'Nova', 'Madison', 'Zoe', 'Ivy', 'Grace',
    'Lucy', 'Willow', 'Emilia', 'Riley', 'Naomi', 'Stella', 'Maya', 'Paisley', 'Delilah', 'Leah', 'Iris', 'Ember', 'Clara',
    'Josephine', 'Ruby', 'Alice', 'Eloise', 'Margot', 'Sadie', 'Quinn', 'Cora', 'Hallie', 'Elena', 'Adeline', 'Daisy', 'Esme',
    'Harlow', 'Jade', 'Kinsley', 'Lyla', 'Maeve', 'Nadia', 'Oaklynn', 'Piper', 'Rosalie', 'Sienna', 'Talia', 'Vivian', 'Yara',
    'Zara', 'Aspen', 'Bella', 'Celeste', 'Daphne'],
};
const PARTY_ADJ = ['Iron', 'Silver', 'Crimson', 'Golden', 'Ashen', 'Verdant', 'Storm', 'Hollow', 'Bright', 'Gilded', 'Black', 'Copper',
  'Wild', 'Seventh', 'Lucky', 'Twin', 'Morning', 'Last', 'Quiet', 'Ember', 'Frost', 'Azure', 'Rusty', 'Wandering'];
const PARTY_NOUN = ['Wolves', 'Lanterns', 'Blades', 'Hawks', 'Oaths', 'Shields', 'Foxes', 'Crowns', 'Stags', 'Ravens', 'Thorns',
  'Banners', 'Hounds', 'Spears', 'Owls', 'Wardens', 'Boars', 'Comets', 'Keys', 'Anvils', 'Vipers', 'Bells', 'Pilgrims', 'Sparrows'];

export function randomName(sex: Sex, rng: Rng, avoid: ReadonlySet<string> = new Set()): string {
  const free = NAMES[sex].filter((n) => !avoid.has(n));
  return pick(free.length ? free : NAMES[sex], rng);
}

/** "Company of the Oak": what the group calls itself, and the singular things it gathers under. */
const PARTY_GROUP = ['Company', 'Order', 'Fellowship', 'Band', 'Brotherhood', 'Sisterhood', 'Circle', 'Guard', 'Free Company', 'Society'];
const PARTY_EMBLEM = ['Oak', 'Lantern', 'Rose', 'Anvil', 'Crow', 'Dawn', 'Tide', 'Hearth', 'Star', 'Thorn', 'Gate', 'Bell', 'Flame',
  'Stag', 'Moon', 'Road', 'Key', 'Wolf', 'Shield', 'Spire'];
/** "The Wardens of Greywater": where a party says it hails from. */
const PARTY_PLACE = ['Greywater', 'Ashford', 'the North Road', 'Highmoor', 'the Vale', 'Stonebridge', 'Redfern', 'the Marches',
  'Dunholm', 'Briar Hill', 'the Old Wall', 'Saltmere', 'Elderwood', 'the Low Fields'];
/** "The Stormbreakers": one word, a prefix and a doer. */
const PARTY_PREFIX = ['Storm', 'Iron', 'Ash', 'Oath', 'Dawn', 'Night', 'Stone', 'Wolf', 'Frost', 'Fire', 'Shadow', 'Steel', 'Star', 'Thorn'];
const PARTY_SUFFIX = ['breakers', 'walkers', 'hearts', 'blades', 'wardens', 'seekers', 'riders', 'binders', 'hammers', 'keepers', 'callers', 'brands'];
/** "Last Light": short names that are just a phrase. */
const PARTY_PHRASE = ['Last Light', 'Second Dawn', 'Long Road', 'Open Hand', 'Lucky Few', 'High Tide', 'Fair Wind', 'Broken Chain',
  'Old Guard', 'Lost Cause', 'Bitter End', 'Good Hope', 'Northern Star', 'Burning Bridge'];
/** Little words that don't make two names look alike. */
const NAME_FILLER = new Set(['The', 'the', 'of', 'Company', 'Free']);

/**
 * A party name, in one of several shapes: "The Iron Wolves", "Company of the Oak", "The Wardens of Greywater",
 * "The Stormbreakers", "Mira's Lanterns", "Last Light".
 */
function partyNameShape(rng: Rng): string {
  const r = rng();
  if (r < 0.35) return `The ${pick(PARTY_ADJ, rng)} ${pick(PARTY_NOUN, rng)}`;
  if (r < 0.5) return `${pick(PARTY_GROUP, rng)} of the ${pick(PARTY_EMBLEM, rng)}`;
  if (r < 0.62) return `The ${pick(PARTY_NOUN, rng)} of ${pick(PARTY_PLACE, rng)}`;
  if (r < 0.76) {
    const prefix = pick(PARTY_PREFIX, rng);
    const suffix = pick(PARTY_SUFFIX.filter((s) => !s.startsWith(prefix.toLowerCase())), rng);
    return `The ${prefix}${suffix}`;
  }
  if (r < 0.88) return `${pick(NAMES[rng() < 0.5 ? 'male' : 'female'], rng)}'s ${pick(PARTY_NOUN, rng)}`;
  return pick(PARTY_PHRASE, rng);
}

/** The words that make a name what it is ("Mira's Lanterns": Mira, Lanterns). */
const nameWords = (name: string) => name.replace(/'s\b/g, '').split(' ').filter((w) => !NAME_FILLER.has(w)).flatMap((w) => {
  // A compound ("Stormbreakers") counts as its two halves, so "The Stormseekers" doesn't follow it.
  const prefix = PARTY_PREFIX.find((p) => w.startsWith(p) && PARTY_SUFFIX.includes(w.slice(p.length)));
  return prefix ? [prefix, w.slice(prefix.length)] : [w];
});

export function randomPartyName(rng: Rng, avoid: ReadonlySet<string> = new Set()): string {
  // Prefer words no other party uses yet ("The Wild Hawks" and "The Wild Spears" read like twins).
  const used = new Set([...avoid].flatMap(nameWords));
  for (let i = 0; i < 80; i++) {
    const name = partyNameShape(rng);
    if (!avoid.has(name) && !nameWords(name).some((w) => used.has(w))) return name;
  }
  for (let i = 0; i < 50; i++) {
    const name = partyNameShape(rng);
    if (!avoid.has(name)) return name;
  }
  return `The ${pick(PARTY_ADJ, rng)} ${pick(PARTY_NOUN, rng)} ${randInt(2, 9, rng)}`;
}

/**
 * A complete adventurer: random look, a Crude weapon and Crude Leather (each Common with adventurerGear.commonChancePerLevel
 * per level), and skill picks for their level.
 * `unarmed`: no weapon or armor (slaves).
 */
export function randomAdventurer(level: number, rng: Rng, opts: { name?: string; avoidNames?: ReadonlySet<string>; unarmed?: boolean; unskilled?: boolean } = {}): Character {
  const look = randomLook(rng);
  const weaponType = pick(WEAPON_TYPES, rng);
  // Picks lean on one tab (warrior or mage), like a real build.
  const tab = pick([...new Set(SKILL_TREES.map((t) => t.tab))], rng);
  // Only skills their level has unlocked.
  const open = (id: string) => SKILLS[id].level <= level;
  const preferred = SKILL_TREES.filter((t) => t.tab === tab).flatMap((t) => t.skills).filter(open);
  const others = SKILL_TREES.filter((t) => t.tab !== tab).flatMap((t) => t.skills).filter(open);
  const pool = [...shuffle(preferred, rng), ...shuffle(others, rng)];
  // Points: mostly skills, now and then a Body investment in a stat that suits the build.
  // A random passive for each slot their level has opened (a skill point each).
  const slots = passiveSlotsForLevel(level);
  const passiveIds = slots ? shuffle(PASSIVE_SKILLS, rng).slice(0, slots) : [];
  const points = skillPointsForLevel(level) - passiveIds.length;
  const skillIds: string[] = [];
  const body: BodyInvestment = {};
  // What the picks are checked against (skill-tree rules: level, prerequisites, choices, points).
  const draft = { level, skillIds, passiveIds, body } as unknown as Character;
  const favored = bodyStats().filter((k) => (tab === 'mage' ? ['mAtk', 'mana', 'health'] : ['pAtk', 'health', 'defense']).includes(k));
  // Each stat takes at most maxBodyRank points.
  const cap = maxBodyRank(level);
  const open_ = (ks: StatKey[]) => ks.filter((k) => (body[k] ?? 0) < cap);
  // Unskilled (a prisoner): every skill point left to spend.
  for (let i = 0; i < (opts.unskilled ? 0 : points); i++) {
    const next = nextSkillPick(draft, pool);
    const trainable = open_(favored).length ? open_(favored) : open_(bodyStats());
    if (next && (i < 2 || rng() < 0.6 || !trainable.length)) learnSkill(draft, pickOrRankUp(draft, next, rng));
    else if (trainable.length) {
      const k = pick(trainable, rng);
      body[k] = (body[k] ?? 0) + 1;
    }
  }
  // Each piece rolled once: Masterwork, Fine or Common with chances growing per level, else Crude (adventurerGear).
  const quality = () => rollGearQuality(ADVENTURER_GEAR.chancePerLevel, level, rng());
  return {
    id: newId(),
    name: opts.name ?? randomName(look.sex, rng, opts.avoidNames),
    level,
    xp: 0,
    weapon: opts.unarmed ? null : gear(weaponType, quality()),
    armor: opts.unarmed ? null : gear('leather', quality()),
    skillIds: draft.skillIds,
    ...(draft.skillRanks ? { skillRanks: draft.skillRanks } : {}),
    ...(passiveIds.length && !opts.unskilled ? { passiveIds } : {}),
    appearance: { color: pick(PALETTE, rng), look },
    talents: rollTalents(rng),
    ...(Object.keys(body).length ? { body } : {}),
    // Traits: rolled last (so the rest of the roll stays as it was), and hidden from the party until they take effect.
    ...withHiddenTraits(rollTraits(level, rng)),
  };
}

/** A new acquaintance's traits: all of them hidden (see game/traits.ts). */
const withHiddenTraits = (traits: TraitId[]) => (traits.length ? { traits, hiddenTraits: [...traits] } : {});

/**
 * Forget every learned skill, passive and Body point (their skill points are free to spend again): a human foe
 * taken as a slave doesn't keep the tricks it fought with as an enemy.
 */
export function forgetSkills(c: Character): void {
  c.skillIds = [];
  delete c.skillRanks;
  delete c.passiveIds;
  delete c.body;
  delete c.skillBar;
}

/**
 * An NPC's next skill-tree pick: the first skill in `pool` (their preference order) they can learn now, else '' when
 * only a rank of a skill they have is left, or null when there's nothing to learn.
 */
function nextSkillPick(c: Character, pool: string[]): string | '' | null {
  const fresh = pool.find((id) => !rankOf(c, id) && !learnBlock(c, id));
  if (fresh) return fresh;
  return c.skillIds.some((id) => !learnBlock(c, id)) ? '' : null;
}

/** A new skill (`next`), or now and then (and when there's no new one) the next rank of a skill they have. */
function pickOrRankUp(c: Character, next: string, rng: Rng): string {
  const ups = c.skillIds.filter((id) => !learnBlock(c, id));
  return ups.length && (!next || rng() < 0.35) ? pick(ups, rng) : next;
}

export function shuffle<T>(list: readonly T[], rng: Rng): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** The range of an adventurer's greed (their personality), the most modest to the greediest. */
export const GREED_RANGE = [0.8, 1.25] as const;

/** A new adventurer's greed, anywhere in GREED_RANGE. */
export const rollGreed = (rng: Rng) => Math.round((GREED_RANGE[0] + rng() * (GREED_RANGE[1] - GREED_RANGE[0])) * 100) / 100;

/** A word for an adventurer's greed (their personality): Modest, Fair-Minded, Ambitious or Greedy. */
export const greedWord = (g: number) => (g < 0.9 ? 'Modest' : g < 1.05 ? 'Fair-Minded' : g < 1.15 ? 'Ambitious' : 'Greedy');

/**
 * Spend an NPC adventurer's free skill points after a level-up, the way randomAdventurer builds them: a passive for
 * each newly opened slot, then mostly new tree skills (from the tab they lean on), now and then a Body point.
 */
export function autoSpendPoints(c: Character, rng: Rng): void {
  const slots = passiveSlotsForLevel(c.level);
  while ((c.passiveIds?.length ?? 0) < slots && freePoints(c) > 0) {
    const next = shuffle(PASSIVE_SKILLS.filter((p) => !c.passiveIds?.includes(p)), rng)[0];
    if (!next) break;
    c.passiveIds = [...(c.passiveIds ?? []), next];
  }
  const known = new Set(c.skillIds);
  const tabs = SKILL_TREES.filter((t) => t.skills.some((id) => known.has(id))).map((t) => t.tab);
  const tab = tabs.length ? tabs[0] : pick([...new Set(SKILL_TREES.map((t) => t.tab))], rng);
  const open = (id: string) => SKILLS[id].level <= c.level && !known.has(id);
  const preferred = shuffle(SKILL_TREES.filter((t) => t.tab === tab).flatMap((t) => t.skills).filter(open), rng);
  const others = shuffle(SKILL_TREES.filter((t) => t.tab !== tab).flatMap((t) => t.skills).filter(open), rng);
  const pool = [...preferred, ...others];
  const favored = bodyStats().filter((k) => (tab === 'mage' ? ['mAtk', 'mana', 'health'] : ['pAtk', 'health', 'defense']).includes(k));
  const cap = maxBodyRank(c.level);
  for (let guard = 0; freePoints(c) > 0 && guard < 100; guard++) {
    const body = c.body ?? {};
    const trainable = favored.filter((k) => (body[k] ?? 0) < cap);
    const anyTrainable = trainable.length ? trainable : bodyStats().filter((k) => (body[k] ?? 0) < cap);
    const next = nextSkillPick(c, pool);
    if (next && (rng() < 0.6 || !anyTrainable.length)) learnSkill(c, pickOrRankUp(c, next, rng));
    else if (anyTrainable.length) {
      const k = pick(anyTrainable, rng);
      c.body = { ...body, [k]: (body[k] ?? 0) + 1 };
    } else break;
  }
}

