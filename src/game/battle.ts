// Pure battle rules (no rendering). BattleScene drives this and animates the events it returns.
import { ENEMY_COLOR, SKILLS, SKILL_TREES, STATUSES, WEAPON_TREES, WILDFIRE, bounceScales, forcedMode, hasTag, modeWithTag, resolveWeaponSkill, usesWeaponReach } from '../data/content';
import { ENCOUNTER, ENEMIES } from '../data/enemies';
import { STAT_CONFIG, type StatConfig } from '../data/stats';
import { DAMAGE_TYPES, PEN_KEYS, type ApCost, type Character, type DamagePart, type DamageType, type LosRule, type SkillDef, type StatKey, type Stats, type StatusDef, type ZoneDef, type ZoneElement } from '../data/types';
import { allSkills, deriveStats, modelFor, newId, rankedSkill, type Rng } from './character';
import { combatPenalty, healthLoss, healthOf, injuryRatio, moralePenalty, type BattleCondition } from './condition';
import { BODY_FORCE, FREEZES, breakSpot, burnDown, burnsFor, firePasses, forceOf, setGround, spotKey, spotName, spotsIn, struckOver, toughness, type Spot } from './ground';
import { GUILD } from '../data/guild';
import { TRAITS } from '../data/traits';
import type { TraitId } from '../data/types';
import { asKnown, revealTrait, traitMult, traitValueOf, traitsOf, traitsWith } from './traits';
import { combinePenPct, gear, humanGearQuality, offhandOf, weaponOf } from './gear';
import { losFor, minRangeFor, rangeFor, type ReachContext } from './reach';
import {
  DIRS, DIRS8, EPS, MOVEMENT_PER_TILE, TERRAIN, coneTiles, cornerInTheWay, coverAgainst, crossingCost, depthFrom, depthOf, dist, enterCost, fromSide, heightAt, teamSide, hasLineOfSight, inBounds, key,
  ledgeBetween, lineBetween, passable, reachableTiles, terrainName, tilesBetween, withinRange,
  tileOf, type BattleMap, type Point, type Side, type Terrain,
} from './grid';

export type Team = 'player' | 'enemy';

export interface Status {
  /** 'shield', or a status id from skills.json ("burn", "chilled"...). */
  id: string;
  name: string;
  /** Debuffs can be removed by Cleanse. */
  debuff: boolean;
  stacks: number;
  /** Remaining shield points. */
  amount: number;
  /** Turns left; counts down at the start or end of the unit's own turn (see `tick`). */
  turns: number;
  tick: 'start' | 'end';
  /** How many times as strong as listed it is (Sunder's third rank: a Sundered of 1.6). Missing = 1. */
  strength?: number;
  /** Who applied it, for statuses tied to their source (Taunted: the one it must attack). */
  source?: string;
}

export interface Overwatch {
  skillId: string;
  tiles: Set<string>;
  interrupt: boolean;
  los?: LosRule;
  /** What the reaction hits with (the skill's own hits, or the user's basic attack). */
  hits: DamagePart[];
  /** It fires the weapon's basic attack (so weapon on-hit effects like Arcane Weapon apply). */
  weapon?: boolean;
  /** How it strikes (a bow's Direct mode shoots, its Indirect mode arcs): what shelters the target from it. */
  how?: HitKind;
  /** Knocks the unit it fires on back this many tiles (Set Spear). */
  knockback?: number;
  /** It hits this much harder for each tile the unit has moved on its way in (Set Spear: 0.2). */
  perTile?: number;
}

/** What a watch hits someone with who has come `tiles` tiles. */
const watchHits = (ow: Overwatch, tiles: number): DamagePart[] => scaleHits(ow.hits, 1 + (ow.perTile ?? 0) * tiles);

/** Action points every unit gets each turn: one movement AP (always spent first) and two action AP. */
export const AP_PER_TURN = 3;
/** AP a Dash costs: a second move, on top of the movement AP. */
export const DASH_AP = SKILLS.dash.ap;
/** How far apart (tiles, diagonals included) two engaged units can be; any further and the engagement is over. */
const ENGAGED_REACH = 1.5;

/**
 * A party member who fell (see Battle.fall): out of the fight, lying where they fell. Bleeding out, they lose
 * condition.bleedPerTurn Health at the end of each of the party's turns and die at 0; an ally can stabilize them first.
 */
export interface Down {
  state: 'bleeding' | 'stable' | 'dead';
  /** The Health (0-100, the Strategic Layer's) the fall left them, less what they've bled since. */
  health: number;
  /** Health lost to bleeding so far, on top of the fall's. */
  bled: number;
  /** Fell during the party's own turn: the end of that turn doesn't count. */
  fresh?: boolean;
}

/** Turns someone bleeding out has left: one for each condition.bleedPerTurn of their Health, rounded up. */
export const bleedTurns = (health: number) => Math.ceil(health / GUILD.condition.bleedPerTurn - 1e-9);

/** Moves each side can undo per battle (Undo Move). */
export const UNDO_LIMIT = 3;
/** A move that brings more than this many new tiles into its side's sight (fog of war) can't be undone. */
export const UNDO_REVEAL_TILES = 10;

export interface Unit {
  uid: string;
  team: Team;
  character: Character;
  /** Maximum stats (level + weapon). */
  stats: Stats;
  hp: number;
  /** Lowest HP the unit was taken down to this battle (Strategic Layer injuries). */
  lowestHp: number;
  x: number;
  y: number;
  alive: boolean;
  cooldowns: Record<string, number>;
  /** Times each limited-use skill (Heal) has been used this battle. */
  used: Record<string, number>;
  statuses: Status[];
  /** Action points left this turn (AP_PER_TURN at the start of its turn). */
  ap: number;
  /** Is the movement AP spent (by walking, or by a 1-AP skill used before moving)? */
  moved: boolean;
  /** Walked with the regular move (the only thing Undo can take back). */
  walked: boolean;
  /** The unit's turn is over (Wait, it left the map, or it fell). */
  acted: boolean;
  /** Mana left (starts at max; doesn't come back during a battle). */
  mp: number;
  /** Skills that have to be loaded and aren't (Hand Bow Shot, until a Reload). */
  empty?: string[];
  /** It threw its off hand (Dagger Throw): none of that one's skills are left. */
  thrown?: boolean;
  /** The dash its basic attacks have for the rest of this turn, its free ones being used up (In the Zone). */
  basicDash?: StatusDef['basicDash'];
  /** It has moved since its last spell (Manaflow), and had before the move that Undo would take back. */
  flow?: boolean;
  flowBefore?: boolean;
  /** Something happened that can't be undone (free action, triggered overwatch, or a teammate acted since): no undo move. */
  locked: boolean;
  /** Where the unit stood when its turn began (for undoing a move). */
  startPos: Point;
  /** Active overwatch / intercept, cleared at the start of the unit's next turn. */
  overwatch: Overwatch | null;
  /** uid of the unit this one is engaged with (see the Engage tag). */
  engagedWith: string | null;
  /** 'weapon'-tagged skills are unusable while true (nothing sets it yet). */
  weaponDisabled: boolean;
  /** Selected mode of a weapon with modes (the Bow): index into its basic attack's modes. Kept on the character between battles. */
  weaponMode: number;
  /** How many attacks it has made on each enemy this turn, by uid (Rhythm). */
  struck?: Record<string, number>;
  /** Struck the first enemy to step next to it this turn (Keep Away). */
  keptAway?: boolean;
  /** Free basic attacks paid this turn by a status with a falloff (Serial): each one deals less than the last. */
  freeAttacksUsed?: number;
  /** Why this turn's move can't be undone because of what it revealed (fog of war), if it can't. */
  undoBlock?: 'spotted' | 'scouted';
  /** Fled off the edge of the map (counts as gone, not dead). */
  escaped?: boolean;
  /** Enemies this unit has killed this battle (Glory Hound). */
  kills?: number;
  /** Traits that changed the unit's stats as it was made (Hulking, Professional...): revealed when the battle starts. */
  traitsAtStart?: TraitId[];
  /** Slow to Anger: how many enemy attacks have riled them up this battle, and the last one counted. */
  riled?: number;
  riledBy?: string;
  /** Gave up (human enemies that can't escape): out of the fight, and taken prisoner if the party wins. */
  surrendered?: boolean;
  /** Hit and Run fired: the unit has one free movement action left this turn (walk, or a Movement, Leap or Teleport skill). */
  bonusMove?: boolean;
  /** The share of its Movement that free move has (Nimble Escape: half). Missing = all of it. */
  bonusMoveShare?: number;
  /** A party member who left the map by an exit (see Battle.exit): out of the fight, safe, and not fallen. */
  exited?: boolean;
  /** A party member who fell: bleeding out, stabilized or dead (`alive` is false for all three). */
  down?: Down;
  /**
   * The bonuses (trait, church blessing) already in `stats`, as a share of what they'd be without (0.06 = +6%): bonuses
   * gained in battle add to them (see Battle.stat).
   */
  bonusPct?: Partial<Record<StatKey, number>>;
  /**
   * Enemy stance. 'idle': stays at its post (a camp); 'wander': roams between random waypoints at half speed
   * (ai.ts wanderStep). Either way, until it's alerted: it sees a party member, is hurt, or hears an ally shout. Then
   * it fights as usual ('hunt'). 'defend' (Assault): holds its post (within DEFEND_LEASH tiles) until it makes contact
   * with the party, then fights as usual, and goes back to its post once it loses contact (ai.ts). 'raid' (Defense):
   * heads for the village, fighting whoever comes near (ai.ts RAID_ENGAGE). Missing = hunt.
   */
  posture?: 'idle' | 'wander' | 'hunt' | 'defend' | 'raid';
  /** A defender's post (posture 'defend'), and the posts behind it, in the order it falls back to them. */
  post?: Point;
  fallbackPosts?: Point[];
  /** A defender falls back once its HP is below this (ai.ts DEFEND_FALL_BACK of what it had at its post). */
  fallBackAt?: number;
  /**
   * A defender falling back, on its way to its new post: it keeps going even in contact, and joins that post's group
   * once it gets there (ai.ts planTurn, defenderLeashed).
   */
  fellBack?: boolean;
  /** A wandering enemy's current destination (ai.ts wanderStep). */
  waypoint?: Point;
  /** A wandering enemy's group (Explore): it roams near the rest of its group. */
  group?: number;
  /** Which wave of a raid it comes in (0, or unset: there from the start; see BattleOptions.waves). */
  wave?: number;
  /** AP its walking took this turn (a move, a Dash), given back by an undo. */
  walkAp?: number;
  /** Alerted and hasn't passed the word on yet: at the start of its side's next turn it shouts to idle allies nearby. */
  shout?: boolean;
  /** Brought onto the field mid-battle (Spawn Brood, Raise Dead, Split): it doesn't split or count as a corpse to raise. */
  spawned?: boolean;
  /** Undead Fortitude already spent this battle. */
  fortitudeUsed?: boolean;
  /** Hit by a skill that stops its regeneration (Holy) since its last turn. */
  regenBlocked?: boolean;
  /** Its body has been raised already (Raise Dead), so it can't be again. */
  raised?: boolean;
}

/** How far (in tiles, through walls) an alerted enemy's shout carries to idle allies. */
export const SHOUT_RADIUS = 8;

/** Rules a battle can be set up with (quest types). */
export interface BattleOptions {
  /** Tiles units can leave the map from: enemies escaping, and (with partyCanExit) party members. Missing = every edge tile. */
  exits?: ReadonlySet<string>;
  /** Party members may leave the map (Exit) from an exit tile. */
  partyCanExit?: boolean;
  /** Does the enemy start out knowing where the party deployed? Default true; an idle camp doesn't. */
  enemyKnowsDeployment?: boolean;
  /** Bundles to collect (Collect Resources): a party member picks one up by walking onto its tile. */
  bundles?: readonly Point[];
  /** There's an area to map (Explore), with Map Area: Battle.mapped, out of Battle.mappable. */
  explore?: boolean;
  /**
   * Defense: the village's tiles, and what each raider standing on one carries off at the end of a round while no
   * party member stands on one (a share of the village, 0-1; see Battle.plundered).
   */
  village?: readonly Point[];
  plunderPerRaider?: number;
  /**
   * Defense: the raid comes in waves. Units whose `wave` is past the first wait off the map (Battle.waiting). The next wave
   * comes `every` rounds after the last, or `rest` rounds after the last raider on the map is gone, if that's sooner.
   */
  waves?: { every: number; rest: number };
  /** The enemy takes the first turn (an ambush); a round then runs from an enemy turn to the end of the party's. */
  enemyFirst?: boolean;
  /** A friendly fight (a showmatch): the fallen are only knocked out, and nobody bleeds out. */
  friendly?: boolean;
}

/** A Dormant unit (a Gargoyle's Statue) wakes once an enemy comes this close (tiles). */
export const DORMANT_WAKE = 3;

/** An enemy that could hit someone on its next turn: the attack that would hurt most, and for how much. */
export interface Danger {
  foe: Unit;
  skill: SkillDef;
  damage: number;
}

/** Calm enemies (idle or wandering) haven't been alerted yet. */
export const isCalm = (u: Pick<Unit, 'posture'>) => u.posture === 'idle' || u.posture === 'wander';

/**
 * Why damage happened: a skill, a status tick (e.g. Burn), overwatch, an opportunity attack on disengage, a zone, or a
 * passive's free counter attack (Fighting Spirit, Tooth for Tooth), or being thrown into something (collision).
 */
export type DamageCause = 'skill' | 'status' | 'overwatch' | 'opportunity' | 'zone' | 'counter' | 'collision';

export type BattleEvent =
  /** The party found out about a unit's hidden trait: it just took effect (see game/traits.ts). */
  | { type: 'trait'; target: string; trait: TraitId }
  | { type: 'damage'; source?: string; target: string; amount: number; absorbed: number; killed: boolean; cause: DamageCause; damageType?: DamageType }
  | { type: 'engage'; source: string; target: string }
  | { type: 'disengage'; source: string; target: string; reason: 'disengage' | 'separated' | 'displaced' | 'escaped' | 'stolen' }
  | { type: 'heal'; source: string; target: string; amount: number }
  | { type: 'shield'; source: string; target: string; amount: number }
  | { type: 'status'; source: string; target: string; name: string }
  | { type: 'resist'; source: string; target: string; name: string; chance: number; immune?: boolean }
  | { type: 'cleanse'; source: string; target: string; removed: string[] }
  | { type: 'move'; target: string; from: Point; to: Point; kind: 'knockback' | 'teleport' | 'charge' | 'leap' }
  | { type: 'overwatch'; source: string; skillId: string }
  | { type: 'escape'; target: string }
  | { type: 'surrender'; target: string }
  /** An idle enemy was alerted (it saw the party, was hurt, or heard a shout): it fights from now on. */
  | { type: 'alert'; target: string; why: 'spotted' | 'hurt' | 'shout' }
  /** Defense: raiders in the village carried off `amount` of it at the end of the round (none of the party was there). */
  | { type: 'plunder'; raiders: string[]; amount: number; left: number }
  | { type: 'mode'; target: string; name: string }
  /** Defense: the next wave of raiders has come (`n` of `of`). */
  | { type: 'wave'; raiders: string[]; n: number; of: number }
  /** A toggle (Arcane Weapon) switched on or off; `reason` says why it went off on its own. */
  | { type: 'toggle'; target: string; name: string; on: boolean; reason?: 'mana' | 'health' | 'turn' }
  /** Hit and Run fired: the unit gets a free movement action. */
  | { type: 'bonusMove'; target: string }
  /** Something on the map changed: it broke, caught fire, burnt down, froze over, melted or was put out. `what`: its name; on or beside `tiles`. */
  | { type: 'ground'; change: GroundChange; what: string; tiles: Point[] }
  /** A zone (Firestorm) was placed on these tiles, or left there by one that ran out (`after`: its name). */
  | { type: 'zone'; source: string; name: string; tiles: Point[]; after?: string }
  /** A unit is caught by a zone (followed by its damage and status events). */
  | { type: 'zoneHit'; source: string; target: string; name: string }
  /** A unit walked into an enemy it couldn't see (Stealthed, or in fog of war): it stops, and the hidden unit is found. */
  | { type: 'bump'; source: string; target: string }
  /** Arcane Flux bounced from `source` (a unit it hit) to `target`; the hit's damage events follow. */
  | { type: 'bounce'; source: string; target: string; name: string }
  /** A passive went off on the unit (Mana Core, Bloodlust, Assassin, Serial, Soul Reaper): floating `text`. */
  | { type: 'passive'; target: string; name: string; text: string }
  /** A unit brought onto the field mid-battle (Spawn Brood, Raise Dead, Split). */
  | { type: 'summon'; source: string; target: string }
  /** A passive struck back for free (Fighting Spirit, Tooth for Tooth); its damage events follow. */
  | { type: 'counter'; source: string; target: string; name: string }
  /** A move or skill failed (Shocked: `status`); its AP, mana and cooldown were still spent. `name`: the skill, or "Move". */
  | { type: 'fail'; target: string; name: string; status: string }
  /** A party member is bleeding out, with this many turns and this much Health left. `fell`: just now (else another turn went by). */
  | { type: 'bleeding'; target: string; turns: number; health: number; fell: boolean }
  /** Someone bleeding out was stabilized by an ally (`source`). */
  | { type: 'stabilized'; source: string; target: string; health: number }
  /** Explore: `source` mapped `tiles` more tiles (Map Area); `done`: the share of the area mapped now. */
  | { type: 'mapped'; source: string; tiles: number; done: number }
  /** A party member died: they bled out, or the fall left them no Health. */
  | { type: 'died'; target: string };

export type GroundChange = 'breaks' | 'catches' | 'burns' | 'freezes' | 'melts' | 'quenched';

/** The skillId of the zones that are fire burning on the ground itself (see Battle.catchFire). */
const WILDFIRE_ID = 'ground:wildfire';

/** A lasting ground effect from a 'ground' skill (Firestorm, Blizzard). */
export interface Zone {
  /** The skill (or status, "status:explosion") that made it. */
  skillId: string;
  name: string;
  /** Fire, ice or water: a tile holds one elemental effect (see Battle.addZone). */
  element?: ZoneElement;
  casterUid: string;
  /** It counts down at the start of this team's turns. */
  team: Team;
  tiles: Set<string>;
  turnsLeft: number;
  def: ZoneDef;
  /** The aimed tile (Explosion!'s hit falls off from it, see ZoneDef.edgeDamage). */
  center?: Point;
  /** Mana the skill spent (Explosion!'s hitPerMana). */
  manaSpent?: number;
  /** Its hits ignore this % more Armor, and its debuffs this % of Resist (cast with Focus). */
  pen?: number;
  resistPen?: number;
}

export interface MoveResult {
  /** Tiles actually walked (may stop early if intercepted or killed). */
  path: Point[];
  /** Overwatch shots, keyed by the index in `path` where they happened. */
  triggers: { index: number; events: BattleEvent[] }[];
  interrupted: boolean;
  /** Indexes in `path` where a bundle was picked up (Collect Resources). */
  pickups?: number[];
}

/** Diagonal steps cost this many times the tile's Movement cost. */
export const DIAGONAL_COST = STAT_CONFIG.diagonalMoveCost;

/** Movement points a step onto a tile of `tileCost` takes (diagonal or not). */
export const stepCost = (tileCost: number, diagonal: boolean) => (diagonal ? tileCost * DIAGONAL_COST : tileCost);

/**
 * Movement left to spend, rounded up to a whole point: a unit with 3.5 left can still make a 4-cost step. 0 once the
 * budget is used up.
 */
export const moveLeft = (budget: number, spent: number) => Math.max(0, Math.ceil(budget - spent - EPS));

/** A Movement amount for display: up to one decimal ("16", "5.7"). */
export const moveText = (n: number) => String(Math.round(n * 10) / 10);

export interface ReachInfo {
  cost: number;
  prev: string | null;
  /** Zone tiles entered on the way here (paths avoid them when they can, at no extra cost). */
  hazards?: number;
}

/** A tile a Dash gets to (see Battle.dashReach): the whole way there, where the move before it ends (`via`), and what the Dash's part costs. */
export interface DashInfo {
  cost: number;
  path: Point[];
  via?: Point;
}

/**
 * What percentage changes come to together (0.25 = +25%), whatever they come from: the bonuses add to each other and apply
 * first, then each penalty multiplies what's left. +25% and +25% = 1.5; -25% and -25% = 0.5625; +50% and -25% = 1.125.
 */
export function pctFactor(changes: readonly number[]): number {
  let bonus = 1;
  let rest = 1;
  for (const p of changes) {
    if (p > 0) bonus += p;
    else rest *= Math.max(0, 1 + p);
  }
  return bonus * rest;
}

/** Stats the campaign's Tactical Layer raises for enemies (see campaign.ts enemyBoost). */
const BOOSTED: StatKey[] = ['health', 'pAtk', 'mAtk', 'defense'];

/**
 * A unit for battle. `blessing`: a church blessing's share added to every stat (0.06 = +6%), on top of any penalty.
 * `boost` raises Health, P.Atk, M.Atk and Armor by that share (enemies, for the campaign's Tactical Layer).
 */
export function makeUnit(character: Character, team: Team, pos: Point, blessing = 0, boost = 0): Unit {
  const stats = deriveStats(character);
  if (boost) for (const k of BOOSTED) stats[k] = Math.round(stats[k] * (1 + boost));
  // Traits that change battle stats for the whole fight (Hulking, Veteran, Brawny, Bookworm, Hunter).
  const shown: TraitId[] = [];
  const changes: Partial<Record<StatKey, number[]>> = {};
  for (const t of traitsOf(character)) {
    const d = TRAITS[t];
    if (!d.statPct && !d.statFlat) continue;
    for (const [k, v] of Object.entries(d.statPct ?? {}) as [StatKey, number][]) (changes[k] ??= []).push(v);
    for (const [k, v] of Object.entries(d.statFlat ?? {}) as [StatKey, number][]) stats[k] += v;
    shown.push(t);
  }
  stats.movement = Math.max(1, stats.movement);
  stats.health = Math.max(1, stats.health);
  // Party members fight with every stat lowered by injuries, low Morale (less if they're Professional) and (slaves) low
  // Obedience, and raised by a church blessing (more for the Superstitious; not penetration: that's the weapon's, not
  // the fighter's).
  const penalty = character.enemyType ? 0 : combatPenalty(character);
  const brave = traitValueOf(character, 'moralePenalty');
  if (brave && !character.enemyType && moralePenalty(character) > 0) shown.push(brave.id);
  const blessed = blessing * traitMult(character, 'blessing');
  if (blessing && blessed !== blessing) shown.push(...traitsOf(character).filter((t) => TRAITS[t].blessing));
  // The bonuses (traits, blessing) add up and apply first, then the penalties (see pctFactor).
  const bonusPct: Partial<Record<StatKey, number>> = {};
  for (const k of Object.keys(stats) as StatKey[]) {
    const pcts = [...(changes[k] ?? []), ...((PEN_KEYS as readonly string[]).includes(k) ? [] : [blessed, -penalty])].filter((p) => p !== 0);
    if (!pcts.length) continue;
    stats[k] = Math.round(stats[k] * pctFactor(pcts));
    const bonus = pcts.reduce((a, p) => a + Math.max(0, p), 0);
    if (bonus) bonusPct[k] = bonus;
  }
  return {
    ...(shown.length ? { traitsAtStart: shown } : {}),
    ...(Object.keys(bonusPct).length ? { bonusPct } : {}),
    uid: newId('u'),
    team,
    character,
    stats,
    hp: stats.health,
    lowestHp: stats.health,
    x: pos.x,
    y: pos.y,
    alive: true,
    cooldowns: {},
    used: {},
    statuses: [],
    ap: AP_PER_TURN,
    moved: false,
    walked: false,
    acted: false,
    mp: stats.mana,
    locked: false,
    startPos: { x: pos.x, y: pos.y },
    overwatch: null,
    engagedWith: null,
    weaponDisabled: false,
    weaponMode: initialMode(character),
  };
}

/** The character's last selected weapon mode (index), or 0 (the default mode). */
function initialMode(c: Character): number {
  const modes = SKILLS[allSkills(c)[0]]?.modes;
  return modes && c.weaponMode ? Math.max(0, modes.indexOf(c.weaponMode)) : 0;
}

/** Damage multiplier from Armor: each `defenseScale` points = +100% effective health. */
export function defenseMultiplier(defense: number): number {
  const k = STAT_CONFIG.defenseScale;
  return defense >= 0 ? k / (k + defense) : 2 - k / (k - defense);
}

/**
 * Armor after penetration: percent first, then flat (100 Armor, 50% and 10 = 40). Penetration only
 * lowers Armor down to 0, and does nothing to Armor that is already 0 or less.
 */
export function penetrate(defense: number, pct: number, flat: number): number {
  if (defense <= 0) return defense;
  return Math.max(0, defense * (1 - Math.min(100, Math.max(0, pct)) / 100) - Math.max(0, flat));
}

/**
 * How a hit gets to its target, which decides what shelters it (see groundPcts):
 *  shot  – a projectile flying straight (arrows, bolts, thrown spells)
 *  arc   – one that arcs over what's in the way (Indirect Shot, Volley) and comes down on the target
 *  blow  – struck or breathed straight at it
 *  blast – out of the ground or the sky, or all around (ground effects, Smite): nothing shelters from it
 */
export type HitKind = 'shot' | 'arc' | 'blow' | 'blast';

export const hitKind = (s: SkillDef): HitKind =>
  (hasTag(s, 'indirect') ? 'arc' : hasTag(s, 'projectile') ? 'shot' : s.target === 'ground' || s.zone ? 'blast' : 'blow');

/** Lightning in shallow water: how far it runs from where it struck, and the share of its damage left there. */
const CONDUCTS = { reach: 2, edge: 0.5 };

/** What a charge breaks on its way: at least what a body would. */
const chargeForce = (s: SkillDef) => Math.max(BODY_FORCE, forceOf(s));

/** Something the ground does to a hit (see groundPcts): cover, somewhere to hide or a difference in height, by name, and its damage percentage. */
export interface GroundEffect {
  kind: 'cover' | 'hidden' | 'height';
  what: string;
  pct: number;
}

const PROJECTILE_TAGS = ['projectile', 'indirect'];
/** Does this skill's damage come from a projectile, straight or arcing? Undergrowth hides a unit from those. */
export const isProjectile = (s: SkillDef) => PROJECTILE_TAGS.some((t) => hasTag(s, t));

/** Chance (0-1) to shrug off a debuff: Resist / (defenseScale + Resist), the same curve as Armor. */
export function resistChance(resist: number, scale = STAT_CONFIG.defenseScale): number {
  return resist > 0 ? resist / (scale + resist) : 0;
}

/**
 * What a stat amount does, as a whole percent, for the stats that work on a curve: Armor's damage reduction
 * (negative Armor: extra damage, shown as a negative %) and Resist's chance to shrug off a debuff. Null for the rest.
 */
export function statEffectPct(stat: StatKey, value: number): number | null {
  if (stat === 'defense') return Math.round((1 - defenseMultiplier(value)) * 100);
  if (stat === 'resist') return Math.round(resistChance(value) * 100);
  return null;
}

/** Penetration for display, e.g. "P.Pen: 50% | 10" (percent, then flat); '' when the unit has none of that type. */
export function penText(stats: Pick<Stats, 'pPen' | 'pPenPct' | 'mPen' | 'mPenPct'>, type: DamageType): string {
  const [pct, flat, label] = type === 'physical' ? [stats.pPenPct, stats.pPen, 'P.Pen'] : [stats.mPenPct, stats.mPen, 'M.Pen'];
  return pct || flat ? `${label}: ${pct}% | ${flat}` : '';
}

/** Both penetration lines that apply, joined ("P.Pen: 50% | 0   M.Pen: 0% | 5"), or ''. */
export const penLine = (stats: Pick<Stats, 'pPen' | 'pPenPct' | 'mPen' | 'mPenPct'>, sep = '   ') =>
  [penText(stats, 'physical'), penText(stats, 'magical')].filter(Boolean).join(sep);

/** A stat amount for display: "50 (33%)" for Armor and Resist (amount and effective percent), else just the amount. */
export function statText(stat: StatKey, value: number): string {
  const pct = statEffectPct(stat, value);
  return pct === null ? String(value) : `${value} (${pct}%)`;
}

/** Damage parts multiplied by `m` (Double Strike's weaker second swing). */
function scaleHits(hits: DamagePart[], m: number): DamagePart[] {
  if (m === 1) return hits;
  return hits.map((h) => Object.fromEntries(Object.entries(h).filter(([, v]) => v !== undefined).map(([k, v]) => [k, typeof v === 'number' && k !== 'pen' ? v * m : v])) as DamagePart);
}

/** `hits` ignoring `pen`% more of the target's Armor (Focus, Aim). */

const withPen = (hits: DamagePart[], pen: number): DamagePart[] => (pen ? hits.map((h) => ({ ...h, pen: combinePenPct(h.pen ?? 0, pen) })) : hits);

/** `s` after a run of `steps` tiles: each hit gains its dashDamage for each (Lunge). */
const afterRun = (s: SkillDef, steps: number): SkillDef =>
  (s.dashDamage && steps ? { ...s, hits: s.hits?.map((h) => ({ ...h, pAtk: (h.pAtk ?? 0) + s.dashDamage! * steps })) } : s);

/** Is the status in effect yet? (In the Zone waits for the turn after.) */
const begun = (s: Status) => !STATUSES[s.id]?.nextTurn || s.turns <= 1;

/** The heal or shield of `s` at this share (Shared Light). */
export function shareOf(s: SkillDef, share: number): SkillDef {
  const at = <T extends object>(o: T | undefined, keep: string[] = []) => o && Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' && !keep.includes(k) ? v * share : v])) as T;
  return { ...s, heal: at(s.heal), shield: at(s.shield, ['turns']) };
}

const dashing = new WeakMap<SkillDef, Map<number, SkillDef>>();
/** The basic attack `s` with a dash of up to `tiles` to its target (In the Zone, with a dagger). */
function withDash(s: SkillDef, tiles: number): SkillDef {
  let known = dashing.get(s);
  if (!known) dashing.set(s, (known = new Map()));
  let out = known.get(tiles);
  if (!out) known.set(tiles, (out = { ...s, charge: true, dash: tiles }));
  return out;
}

/**
 * A weapon's basic-attack ratio: its P.Atk ratio against a 100% basic attack (Direct Shot 0.8). Weapon on-hit
 * effects (Arcane Weapon) scale by it, whatever the skill that swings the weapon. Hits without P.Atk count as 100%.
 */
function swingModifier(hits: DamagePart[] | undefined): number {
  const sum = (hits ?? []).reduce((s, h) => s + (h.pAtk ?? 0), 0);
  return sum > 0 ? sum : 1;
}

/**
 * The damage share of a free basic attack from a status with a falloff (Serial: 0.2) after `used` of them this turn:
 * 80%, 60%, 40%, 20%, then nothing.
 */
export function freeAttackScale(falloff: number, used: number): number {
  return Math.max(0, Math.round((1 - falloff * (used + 1)) * 1000) / 1000);
}

/**
 * The mana a weapon on-hit effect (Arcane Weapon) costs for one hit: its manaPerHit scaled by the weapon's
 * basic-attack ratio, like its hit (a Direct Shot at 80% pays 8 of 10), rounded to whole mana.
 */
export function procCost(manaPerHit: number | undefined, mod: number): number {
  return Math.round((manaPerHit ?? 0) * mod);
}

/**
 * How many times a status's effect applies. Stacking statuses (Poison) hit harder per stack; decaying ones
 * (Burn, Chilled) don't: their stacks are turns left and progress toward the 3rd stack.
 */
export function statusStrength(s: { id: string; stacks: number; strength?: number }): number {
  return (STATUSES[s.id]?.decay ? 1 : Math.max(1, s.stacks)) * (s.strength ?? 1);
}

/** Skills of the Mage tab's trees (Quick Cast speeds these up). */
const MAGE_SPELLS = new Set(SKILL_TREES.filter((t) => t.tab === 'mage').flatMap((t) => t.skills));
/** What counts as a spell (Quick Cast, Manaflow): the Mage trees' skills, and the Staff's Magic Bolt. */
const SPELLS = new Set([...MAGE_SPELLS, ...(WEAPON_TREES.staff?.skills ?? []).filter((id) => hasTag(SKILLS[id], 'magical'))]);

/** Sign of each coordinate of b - a: the 8-way direction from a toward b. */
/** One step from `a` toward `b`, straight or diagonal. */
export const dirTo = (a: Point, b: Point): Point => ({ x: Math.sign(b.x - a.x), y: Math.sign(b.y - a.y) });

/**
 * Battle rules with XCOM-style alternating turns: every player unit may move
 * once and act once, in any order, then every enemy unit does the same.
 */
export class Battle {
  readonly units: Unit[];
  /**
   * Where each team last saw each enemy it can't see now (by uid). The AI plans around these instead of the real
   * positions of units hidden in fog of war. Starts with where the enemies were deployed.
   */
  readonly lastSeen: Record<Team, Map<string, Point>> = { player: new Map(), enemy: new Map() };
  /** Undo Move uses left this battle, per side (UNDO_LIMIT). */
  readonly undosLeft: Record<Team, number> = { player: UNDO_LIMIT, enemy: UNDO_LIMIT };
  /**
   * Where each party member stood when the party's last turn began (not Stealthed ones). The enemy AI learns these when
   * its own turn begins: a rough, one-turn-old idea of where units out of sight are (see beginPhase). The player gets
   * no such information about the enemy.
   */
  private turnStart = new Map<string, Point>();
  /** visibleTiles results per team, valid while its units stand where they did (see sightKey). */
  private sight: Partial<Record<Team, { key: string; tiles: Set<string> }>> = {};
  /** calmSight result, valid while the calm enemies the party sees stand where they did. */
  private calmSightCache: { key: string; tiles: Set<string> } | null = null;
  /** Ground effects in play (Firestorm, Blizzard). */
  zones: Zone[] = [];
  phase: Team = 'player';
  round = 1;
  /** Hidden traits that took effect as the battle began (see takeOpening). */
  private opening: BattleEvent[] = [];

  /** The first round either side saw the other (null until then): Morale counts the rounds from here. */

  /** Bundles still on the map (tile keys), how many there were, and how many the party has picked up. */
  readonly bundles = new Set<string>();
  readonly bundleCount: number;
  collected = 0;
  /**
   * Explore: the tiles that count (passable and reachable from where the party starts, ignoring units), and those of
   * them the party has mapped so far (Map Area). Empty unless options.explore.
   */
  readonly mappable = new Set<string>();
  readonly mapped = new Set<string>();
  /** Defense: the village's tiles, and how much of it (0-1) raiders have carried off. */
  readonly village = new Set<string>();
  plundered = 0;
  /** Raiders still to come (BattleOptions.waves), on the tiles they'll come in at: not on the map, nor in `units`, yet. */
  waiting: Unit[] = [];
  /** How many waves the raid has (1: all there from the start), how many have come, and the round the next one comes at the latest. */
  readonly waveCount: number;
  wavesCome = 1;
  nextWaveAt = Infinity;

  constructor(readonly map: BattleMap, units: Unit[], readonly rng: Rng, readonly rules: StatConfig = STAT_CONFIG, readonly options: BattleOptions = {}) {
    this.units = options.waves ? units.filter((u) => !u.wave) : units;
    if (options.waves) {
      this.waiting = units.filter((u) => u.wave);
      units = this.units;
    }
    this.waveCount = 1 + new Set(this.waiting.map((u) => u.wave)).size;
    if (this.waiting.length) this.nextWaveAt = 1 + options.waves!.every;
    for (const p of options.bundles ?? []) this.bundles.add(key(p.x, p.y));
    this.bundleCount = this.bundles.size;
    for (const p of options.village ?? []) this.village.add(key(p.x, p.y));
    const start = units.find((u) => u.team === 'player');
    if (options.explore && start) {
      for (const k of reachableTiles(map, start)) this.mappable.add(k);
    }
    // Hidden traits in effect from the start: stats set as the unit was made, Slow to Anger's slow start, and a Loyal
    // member fighting alongside the party leader.
    for (const u of units) {
      for (const t of u.traitsAtStart ?? []) this.reveal(u, t, this.opening);
      const slow = traitValueOf(u.character, 'riled');
      if (slow?.value.start) this.reveal(u, slow.id, this.opening);
      const loyal = traitValueOf(u.character, 'withLeader');
      if (loyal && this.leaderStanding(u)) this.reveal(u, loyal.id, this.opening);
    }
    // Scout, Lurk, Ambush: Stealthed from the start until the unit first attacks. Statue: Dormant until disturbed.
    for (const u of units) this.startOfBattle(u);
    // Each side starts out knowing where the other deployed (not where Stealthed units are).
    for (const u of units) {
      if (u.team === 'enemy' && options.enemyKnowsDeployment === false) continue;
      for (const f of units) if (f.team !== u.team && !this.isStealthed(f)) this.lastSeen[u.team].set(f.uid, { x: f.x, y: f.y });
    }
    this.beginPhase(this.firstTeam);
  }

  /** The side that takes the first turn of every round: the party, unless the enemy ambushed it. */
  get firstTeam(): Team {
    return this.options.enemyFirst ? 'enemy' : 'player';
  }

  /** What a unit starts the battle with (also for units brought in later): Stealth (Scout, Lurk) and starting statuses. */
  private startOfBattle(u: Unit): void {
    for (const sk of this.passives(u)) {
      if ((sk.startStealth || sk.stealthVision) && !this.isStealthed(u)) {
        const def = STATUSES.stealth;
        u.statuses.push({ id: def.id, name: def.name, debuff: false, stacks: 1, amount: 0, turns: Infinity, tick: def.tick });
      }
      if (sk.startStatus && !u.statuses.some((x) => x.id === sk.startStatus)) {
        const def = STATUSES[sk.startStatus];
        u.statuses.push({ id: def.id, name: def.name, debuff: def.debuff, stacks: 1, amount: 0, turns: Infinity, tick: def.tick });
      }
    }
  }

  /** The value of a numeric passive field summed over the unit's passives (0 without any). */
  passiveSum(u: Unit, field: 'flankBonus' | 'projectileResist' | 'physicalResist' | 'stealthStrikeBonus' | 'regenPct' | 'block' | 'allyDamage' | 'steadyRange' | 'duelBonus'): number {
    let n = 0;
    for (const sk of this.passives(u)) n += sk[field] ?? 0;
    return n;
  }

  /** Does one of the unit's passives have this flag (Fanatic, Unstoppable...)? */
  passiveFlag(u: Unit, field: 'fanatic' | 'debuffImmune' | 'surviveLethal' | 'rerollStatus' | 'opportunityPin' | 'roomToSwing' | 'shotsKeepMove'): boolean {
    return this.passives(u).some((sk) => !!sk[field]);
  }

  /** Has the unit learned this passive (Fighting Spirit, Scout...)? */
  hasPassive(u: Unit, id: string): boolean {
    return this.passives(u).some((s) => s.id === id);
  }

  /** passives() results per unit, kept while its skill picks and level stay the same. */
  private passiveCache = new WeakMap<Unit, { skillIds: string[]; passiveIds?: string[]; offhand: Character['offhand']; level: number; list: SkillDef[] }>();

  /** The unit's passive skills in effect (Fighting Spirit, Mana Core...). */
  passives(u: Unit): SkillDef[] {
    const c = u.character;
    const hit = this.passiveCache.get(u);
    if (hit && hit.skillIds === c.skillIds && hit.passiveIds === c.passiveIds && hit.offhand === c.offhand && hit.level === c.level) return hit.list;
    const list = this.skillIds(u).map((id) => this.def(u, id)).filter((sk) => sk?.target === 'passive');
    this.passiveCache.set(u, { skillIds: c.skillIds, passiveIds: c.passiveIds, offhand: c.offhand, level: c.level, list });
    return list;
  }

  /**
   * Mana `u` pays for something that costs `base` (a skill, a toggle's upkeep, an on-hit effect): Amplify adds its
   * share, rounded up. Enemies pay none: they have no Mana (a human foe's spells are part of its fixed strength).
   */
  manaCost(u: Unit, base: number): number {
    if (!base || u.character.enemyType) return 0;
    return this.costs(u, base, 0);
  }

  private costs(u: Unit, base: number, less: number): number {
    const pct = this.passives(u).reduce((a, sk) => a + (sk.manaCostPct ?? 0), 0);
    return pct || less ? Math.ceil(base * pctFactor([pct, less]) - EPS) : base;
  }

  /**
   * A skill's mana cost for `u` (see manaCost), less Manaflow's share for the first spell after moving. An enemy's basic
   * attack is free, whatever that skill costs others (a Banshee's Chill Touch).
   */
  skillMana(u: Unit, skill: SkillDef): number {
    if (!skill.mana || (u.character.enemyType && this.isBasic(u, skill))) return 0;
    return this.costs(u, skill.mana, this.manaflow(u, skill));
  }

  /** What Manaflow takes off `skill` now (-0.25, or 0): `u` has moved since its last spell, or is planning to (see asIfAt). */
  manaflow(u: Unit, skill?: SkillDef): number {
    if (skill && !SPELLS.has(skill.id)) return 0;
    const at = this.placeOf(u);
    if (!u.flow && at.x === u.x && at.y === u.y) return 0;
    return this.passives(u).reduce((n, sk) => n + (sk.moveManaPct ?? 0), 0);
  }

  /** The unit's tags ("evil"), from its enemy type. */
  unitTags(u: Unit): string[] {
    return (u.character.enemyType && ENEMIES[u.character.enemyType]?.tags) || [];
  }

  // ---- queries ----------------------------------------------------------------

  unit(uid: string): Unit {
    const u = this.units.find((x) => x.uid === uid);
    if (!u) throw new Error(`No unit ${uid}`);
    return u;
  }

  living(team?: Team): Unit[] {
    return this.units.filter((u) => u.alive && (!team || u.team === team));
  }

  unitAt(x: number, y: number): Unit | undefined {
    return this.units.find((u) => u.alive && u.x === x && u.y === y);
  }

  // ---- traits ---------------------------------------------------------------------------

  /** The party finds out about `u`'s hidden trait `id` (it just took effect): an event for the battle log. */
  private reveal(u: Unit, id: TraitId, events: BattleEvent[]): void {
    if (revealTrait(u.character, id, true)) events.push({ type: 'trait', target: u.uid, trait: id });
  }

  /** Hidden traits that took effect as the battle began, to show once (the next call gets none). */
  takeOpening(): BattleEvent[] {
    return this.opening.splice(0);
  }

  /** Is the party leader (the main character) on `u`'s side in this battle, and still standing? */
  leaderStanding(u: Unit): boolean {
    return this.units.some((a) => a !== u && a.team === u.team && a.alive && !a.exited && a.character.contract?.type === 'main');
  }

  /** An ally of `u` (still in the fight) on a tile next to them. */
  allyNextTo(u: Unit): boolean {
    return this.units.some((a) => a !== u && a.team === u.team && a.alive && !a.exited && Math.max(Math.abs(a.x - u.x), Math.abs(a.y - u.y)) <= 1);
  }

  /** What kind of foe `u` is: an enemy type's category (wildlife, human, undead...); adventurers are human. */
  foeCategory(u: Unit): string {
    return u.character.enemyType ? ENEMIES[u.character.enemyType]?.category ?? '' : 'human';
  }

  /** No ally of `u` (still in the fight) within `range` tiles. */
  isAlone(u: Unit, range: number): boolean {
    return !this.units.some((a) => a !== u && a.team === u.team && a.alive && !a.exited && withinRange(dist(a, u), range));
  }

  /** Trait stat changes in effect for `u` right now (being alone or beside an ally, the leader in the fight, riled up). */
  traitMods(u: Unit): { id: TraitId; statPct?: Partial<Record<StatKey, number>>; statFlat?: Partial<Record<StatKey, number>> }[] {
    const out: { id: TraitId; statPct?: Partial<Record<StatKey, number>>; statFlat?: Partial<Record<StatKey, number>> }[] = [];
    for (const id of traitsOf(u.character)) {
      const d = TRAITS[id];
      if (d.alone && this.isAlone(u, d.alone.range)) out.push({ id, statPct: d.alone.statPct });
      if (d.withLeader && this.leaderStanding(u)) out.push({ id, statPct: d.withLeader });
      if (d.withAlly && this.allyNextTo(u)) out.push({ id, statPct: d.withAlly });
      if (d.riled) {
        const pct = d.riled.start + d.riled.perAttack * Math.min(u.riled ?? 0, d.riled.max);
        if (pct) out.push({ id, statPct: { pAtk: pct, mAtk: pct } });
      }
    }
    return out;
  }

  /**
   * What traits do to a hit's damage: the attacker's (see attackTraits) and the target's (see defenseTraits).
   */
  traitDamageMult(attacker: Unit, target: Unit): number {
    return pctFactor(this.traitDamagePcts(attacker, target));
  }

  /** The same, as the percentages they are (they go together with the passives', see hitPortions). */
  private traitDamagePcts(attacker: Unit, target: Unit): number[] {
    const out: number[] = [];
    if (attacker.character.traits?.length) for (const t of this.attackTraits(attacker, target)) out.push(t.pct);
    if (target.character.traits?.length) for (const t of this.defenseTraits(attacker, target)) out.push(t.pct);
    return out;
  }

  /**
   * The attacker's traits that change a hit on `target` right now, each with its damage change: against the kind of
   * foe (Devout and Superstitious against Evil, Manslayer against humans, Hunter against wild animals), one left on its
   * own (Predator), and the foe they're engaged with (Duelist).
   */
  private attackTraits(attacker: Unit, target: Unit): { id: TraitId; pct: number }[] {
    const out: { id: TraitId; pct: number }[] = [];
    if (attacker.team === target.team) return out;
    const tags = this.unitTags(target);
    for (const id of traitsOf(attacker.character)) {
      const d = TRAITS[id];
      if (d.vsTag && tags.includes(d.vsTag.tag)) out.push({ id, pct: d.vsTag.pct });
      if (d.vsCategory && this.foeCategory(target) === d.vsCategory.category) out.push({ id, pct: d.vsCategory.pct });
      if (d.vsIsolated && this.isAlone(target, d.vsIsolated.range)) out.push({ id, pct: d.vsIsolated.pct });
      if (d.duel && attacker.engagedWith === target.uid) out.push({ id, pct: d.duel.dealt });
    }
    return out;
  }

  /**
   * The target's traits that change a hit from `attacker` right now: less from humans (Manslayer), and while engaged,
   * less from the foe they're engaged with and more from anyone else (Duelist).
   */
  private defenseTraits(attacker: Unit, target: Unit): { id: TraitId; pct: number }[] {
    const out: { id: TraitId; pct: number }[] = [];
    if (attacker.team === target.team) return out;
    for (const id of traitsOf(target.character)) {
      const d = TRAITS[id];
      if (d.fromCategory && this.foeCategory(attacker) === d.fromCategory.category) out.push({ id, pct: d.fromCategory.pct });
      if (d.duel && target.engagedWith) out.push({ id, pct: target.engagedWith === attacker.uid ? d.duel.taken : d.duel.others });
    }
    return out;
  }

  /** A hit landed: reveal the hidden traits that changed it (see traitDamageMult and traitMods). */
  private hitReveals(attacker: Unit, target: Unit, events: BattleEvent[]): void {
    for (const t of this.attackTraits(attacker, target)) this.reveal(attacker, t.id, events);
    for (const t of this.defenseTraits(attacker, target)) this.reveal(target, t.id, events);
    // The attacker's attack (alone, riled) and the target's Armor (alone, beside an ally).
    for (const m of this.traitMods(attacker)) if (m.statPct?.pAtk || m.statPct?.mAtk) this.reveal(attacker, m.id, events);
    for (const m of this.traitMods(target)) if (m.statPct?.defense) this.reveal(target, m.id, events);
  }

  /** Slow to Anger: an enemy's attack riles `target` up (once per attack, however many hits it lands). */
  private rile(attacker: Unit, target: Unit, events: BattleEvent[]): void {
    const r = traitValueOf(target.character, 'riled');
    if (!r || !target.alive || attacker.team === target.team) return;
    const by = `${attacker.uid}:${this.actionSeq}`;
    if (target.riledBy === by) return;
    target.riledBy = by;
    if ((target.riled ?? 0) >= r.value.max) return;
    target.riled = (target.riled ?? 0) + 1;
    this.reveal(target, r.id, events);
  }

  /** Counts actions (skills, free attacks), so an attack of several hits riles a Slow to Anger target once. */
  private actionSeq = 0;

  /**
   * Cowardly, Hot-Headed: what a step from `from` to `to` costs `u` as a share of its usual cost (1 if neither):
   * cheaper away from the nearest enemy it knows of (`foes`: where its side thinks they are, see knownFoes), or toward it.
   */
  private leanCost(u: Unit, from: Point, to: Point, foes: Point[]): { mult: number; id: TraitId | null } {
    if (!foes.length || !u.character.traits?.length) return { mult: 1, id: null };
    const away = traitValueOf(u.character, 'moveAway');
    const toward = traitValueOf(u.character, 'moveToward');
    if (!away && !toward) return { mult: 1, id: null };
    const near = (p: Point) => Math.min(...foes.map((f) => dist(f, p)));
    const d = near(to) - near(from);
    if (away && d > EPS) return { mult: away.value, id: away.id };
    if (toward && d < -EPS) return { mult: toward.value, id: toward.id };
    return { mult: 1, id: null };
  }

  /** A move along `path` that took a cheaper step for Cowardly or Hot-Headed: the trait shows. */
  private leanReveals(u: Unit, path: Point[]): BattleEvent[] {
    const events: BattleEvent[] = [];
    const foes = this.knownFoes(u).map((f) => f.at);
    let at: Point = { x: u.x, y: u.y };
    for (const p of path) {
      const { id } = this.leanCost(u, at, p, foes);
      if (id) {
        this.reveal(u, id, events);
        break;
      }
      at = p;
    }
    return events;
  }

  /**
   * After the battle: escaped enemies a Manhunter caught. Each escaped enemy of the trait's category gets a roll from
   * each adventurer with it who fought and hasn't caught one yet: each Manhunter catches at most one a battle.
   * Returns those caught; the traits that caught one show.
   */
  catchEscapees(rng: Rng): { caught: Unit[]; by: { hunter: Unit; prey: Unit }[] } {
    const free = this.units.filter((u) => u.team === 'player' && traitValueOf(u.character, 'catchEscaped'));
    const caught: Unit[] = [];
    const by: { hunter: Unit; prey: Unit }[] = [];
    for (const prey of this.units.filter((u) => u.team === 'enemy' && u.escaped && !u.spawned)) {
      for (const h of free) {
        const t = traitValueOf(h.character, 'catchEscaped')!;
        if (this.foeCategory(prey) !== t.value.category || rng() >= t.value.chance) continue;
        caught.push(prey);
        by.push({ hunter: h, prey });
        free.splice(free.indexOf(h), 1);
        revealTrait(h.character, t.id);
        break;
      }
    }
    return { caught, by };
  }

  /** Injury: the share of its Movement `u` has lost to the HP it's missing (0 at full HP, up to stats.json injury.movementLoss, most of it near the end). */
  injury(u: Unit): number {
    return u.stats.health > 0 ? this.rules.injury.movementLoss * Math.min(1, Math.max(0, 1 - u.hp / u.stats.health)) ** this.rules.injury.exponent : 0;
  }

  /** Units being worked out as if they stood somewhere else, by uid (see asIfAt). */
  private readonly supposed = new Map<string, Point>();

  /**
   * Run `fn` as if `u` stood on `p`, for the stats that go by who stands next to whom (Spacing): what a planned move
   * would change, and what Map Area would add. Everything else (range, sight, who is in the way) still goes by where it really stands.
   */
  asIfAt<T>(u: Unit, p: Point, fn: () => T): T {
    const before = this.supposed.get(u.uid);
    this.supposed.set(u.uid, { x: p.x, y: p.y });
    try {
      return fn();
    } finally {
      if (before) this.supposed.set(u.uid, before);
      else this.supposed.delete(u.uid);
    }
  }

  /** Where `u` stands, or is supposed to (see asIfAt). */
  private placeOf(u: Unit): Point {
    return this.supposed.get(u.uid) ?? u;
  }

  /** Does `u` stand (or is it supposed to stand) on high ground? */
  onHighGround(u: Unit): boolean {
    return heightAt(this.map, this.placeOf(u)) >= 1;
  }

  /** Where the user of a skill aimed at `tile` stands as it lands: after a charge or leap, else where it uses it from. */
  strikesFrom(u: Unit, skill: SkillDef, tile: Point, from: Point = u): Point {
    if (skill.charge) return this.chargeDestination(u, tile, from, this.skillFor(u, skill)) ?? from;
    return skill.target === 'emptyTile' && (skill.teleport || hasTag(skill, 'leap')) ? tile : from;
  }

  /** The crowd a skill's user stands in as the skill lands: it keeps it for the whole skill (see perform). */
  private struckIn: { uid: string; pcts: number[] } | null = null;

  /**
   * Spacing: what each unit next to `u` takes off its P.Atk and M.Atk, friend or foe (diagonal ones less; see
   * stats.json), and each wall, rock, tree or building the same. A Stealthed foe doesn't count: the lower stat would give it away.
   * With Room to Swing, no foe does.
   */
  private crowdPcts(u: Unit): number[] {
    const { attackPenalty, diagonal } = this.rules.spacing;
    if (!attackPenalty) return [];
    if (this.struckIn?.uid === u.uid) return this.struckIn.pcts;
    const at = this.placeOf(u);
    const out: number[] = [];
    const swings = this.passiveFlag(u, 'roomToSwing');
    for (const o of this.units) {
      if (o === u || !o.alive || o.exited || (swings && o.team !== u.team)) continue;
      const p = this.placeOf(o);
      const dx = Math.abs(p.x - at.x);
      const dy = Math.abs(p.y - at.y);
      if (dx > 1 || dy > 1 || (o.team !== u.team && this.isStealthed(o))) continue;
      out.push(-attackPenalty * (dx && dy ? diagonal : 1));
    }
    // No room to swing against something solid either (nobody stands there, so it's never counted twice).
    for (const d of DIRS8) {
      const terrain = this.map.tiles[at.y + d.y]?.[at.x + d.x];
      if (terrain && TERRAIN[terrain].blocksSight) out.push(-attackPenalty * (d.x && d.y ? diagonal : 1));
    }
    return out;
  }

  /** The share of its P.Atk and M.Atk `u` loses to the units and walls next to it (Spacing): 0.19 with two straight beside it. */
  crowding(u: Unit): number {
    return 1 - pctFactor(this.crowdPcts(u));
  }

  /**
   * Current stat including status effects: flat bonuses first, then every percentage together (statuses, zones, passives,
   * traits): the bonuses add up, with the ones already in the unit's stats, then the penalties multiply (see pctFactor).
   */
  stat(u: Unit, stat: StatKey): number {
    let value = u.stats[stat];
    for (const s of u.statuses) {
      const mod = STATUSES[s.id]?.statMods?.[stat];
      if (mod) value += mod * statusStrength(s);
      if (STATUSES[s.id]?.casterScaled?.stat === stat) value += s.amount;
    }
    // Iron Will: a flat bonus of its share of the unit's base Armor (from its stats) per share of missing HP. Like
    // other flat bonuses (Protected), percentage changes below apply to it (Exposed still leaves no Armor).
    if (stat === 'defense' && u.stats.health > 0) {
      for (const sk of this.passives(u)) if (sk.defensePerMissingHp) value += u.stats.defense * sk.defensePerMissingHp * (1 - u.hp / u.stats.health);
    }
    const pcts: number[] = [];
    for (const s of u.statuses) {
      const pct = STATUSES[s.id]?.statPct?.[stat];
      if (pct) pcts.push(pct * statusStrength(s));
    }
    // Spacing: every unit and wall next to it takes some of its attack.
    if (stat === 'pAtk' || stat === 'mAtk') pcts.push(...this.crowdPcts(u));
    // Injury: the more HP it's missing, the slower it gets (a penalty like any other: Slow and Chilled multiply with it).
    if (stat === 'movement') pcts.push(-this.injury(u));
    // Zones the unit stands in (Rain: -25% P.Atk and M.Atk for the caster's enemies).
    if (this.zones.length) {
      for (const z of this.zonesAt(u)) {
        const pct = z.def.statPct?.[stat];
        if (pct && this.zoneAffects(z, u)) pcts.push(pct);
      }
    }
    // Passives: lasting percentages (Amplify: +25% M.Atk).
    for (const sk of this.passives(u)) {
      const pct = sk.statPct?.[stat];
      if (pct) pcts.push(pct);
    }
    // Traits that depend on how the fight is going (Slow to Anger, Loner, Loyal, Shieldmate).
    let flat = 0;
    if (u.character.traits?.length) {
      for (const m of this.traitMods(u)) {
        const pct = m.statPct?.[stat];
        if (pct) pcts.push(pct);
        flat += m.statFlat?.[stat] ?? 0;
      }
    }
    if (pcts.length) {
      // The unit's stats already hold their own bonuses (traits, a blessing): the new ones add to those, not on top.
      const own = u.bonusPct?.[stat] ?? 0;
      value *= pctFactor(own ? [own, ...pcts] : pcts) / (1 + own);
    }
    value += flat;
    // Scout: sees further and moves further while Stealthed.
    if ((stat === 'vision' || stat === 'movement') && this.isStealthed(u)) {
      for (const sk of this.passives(u)) value += (stat === 'vision' ? sk.stealthVision : sk.stealthMovement) ?? 0;
    }
    // From high ground a unit sees further.
    if (stat === 'vision' && this.map.heights) value += this.rules.highGround.vision * Math.floor(heightAt(this.map, this.placeOf(u)));
    if (stat === 'movement') value = Math.max(0, value);
    // Movement is fractional (diagonal steps cost 1.414x), kept to one decimal; everything else is whole.
    return stat === 'movement' ? Math.round(value * 10) / 10 : Math.round(value);
  }

  // ---- skill properties that depend on the user (tags) ----------------------------

  /** The weapon's basic attack (first weapon skill). */
  basicAttack(u: Unit): SkillDef {
    return this.skillFor(u, this.rawBasic(u));
  }

  /** The basic attack as listed (a bow's is its moded Basic Attack, whatever the mode). */
  private rawBasic(u: Unit): SkillDef {
    return SKILLS[this.skillIds(u)[0] ?? 'basic_attack'];
  }

  /**
   * The mode the weapon actually attacks in: the selected one, except that an engaged
   * unit always fights in Melee mode (its selection is kept for when it breaks free).
   */
  activeMode(u: Unit): number {
    const modes = this.rawBasic(u).modes;
    if (!modes) return 0;
    if (u.engagedWith) {
      const melee = modes.findIndex((m) => hasTag(SKILLS[m], 'melee'));
      if (melee >= 0) return melee;
    }
    return u.weaponMode;
  }

  /** Select a weapon mode (a free action; Switch Mode cycles through them). Saved on the character. */
  setWeaponMode(u: Unit, index: number): BattleEvent[] {
    const modes = this.modesOf(u);
    if (!modes) throw new Error(`${u.character.name}'s weapon has no modes`);
    u.weaponMode = ((index % modes.length) + modes.length) % modes.length;
    u.character.weaponMode = modes[u.weaponMode];
    return [{ type: 'mode', target: u.uid, name: this.modeName(u)! }];
  }

  /** Does the unit's weapon have modes (Switch Mode)? */
  modesOf(u: Unit): string[] | undefined {
    return this.rawBasic(u).modes;
  }

  /** Name of the unit's current weapon mode (e.g. "Indirect"), or null for weapons without modes. */
  modeName(u: Unit, mode = u.weaponMode): string | null {
    const raw = this.rawBasic(u);
    if (!raw.modes) return null;
    const m = resolveWeaponSkill(raw, weaponOf(u.character), mode);
    return m.modeName ?? m.name;
  }

  /** skillFor results per skill object, then per unit and weapon mode. */
  private resolved = new WeakMap<SkillDef, Map<string, SkillDef>>();

  /**
   * The skill as `u` uses it: 'basicAttack' skills take their hits from the user's weapon,
   * and a 'weapon' self-centered area without its own radius reaches as far as the weapon.
   */
  skillFor(u: Unit, s: SkillDef): SkillDef {
    // A skill as listed: at the unit's rank of it.
    if (s === SKILLS[s.id]) s = this.def(u, s.id);
    const areaFromWeapon = s.target === 'self' && hasTag(s, 'weapon') && s.aoeRadius === undefined;
    if (!s.modes && s.weaponRange === undefined && !s.basicAttack && !areaFromWeapon) return s;
    const mode = this.activeMode(u);
    const cacheKey = `${u.uid}:${mode}`;
    let perSkill = this.resolved.get(s);
    if (!perSkill) this.resolved.set(s, (perSkill = new Map()));
    let out = perSkill.get(cacheKey);
    if (!out) {
      const weapon = weaponOf(u.character);
      out = resolveWeaponSkill(s, weapon, mode);
      if (out.basicAttack || areaFromWeapon) {
        // (Some always use a bow in one mode: see forcedMode.)
        const basic = this.weaponBasic(u, out);
        const swing = swingModifier(basic.hits);
        out = {
          ...out,
          // Swung with a bow it's a shot, straight or arcing, like the basic attack (cover and undergrowth shelter from it).
          tags: out.basicAttack ? [...new Set([...out.tags, ...basic.tags.filter((t) => PROJECTILE_TAGS.includes(t))])] : out.tags,
          hits: out.basicAttack ? Array.from({ length: out.basicAttack }, (_, i) => scaleHits(basic.hits ?? [], out!.basicAttackDamage?.[i] ?? 1)).flat() : out.hits,
          swingDamage: out.basicAttack ? Array.from({ length: out.basicAttack }, () => swing) : undefined,
          aoeRadius: areaFromWeapon ? basic.range + (out.weaponRangeBonus ?? 0) : out.aoeRadius,
        };
        // A basic attack skill (Double Strike, Execute) engages like the basic attack it swings: an adjacent target
        // (engageWithin), or any target (a basic attack with the engage tag, e.g. Bow Strike).
        if (out.basicAttack && out.target === 'unit' && !hasTag(out, 'engage') && out.engageWithin === undefined) {
          const within = hasTag(basic, 'engage') ? Infinity : basic.engageWithin;
          if (within !== undefined) out = { ...out, engageWithin: within };
        }
      }
      perSkill.set(cacheKey, out);
    }
    return out;
  }

  /** What the unit's tag-dependent skills scale from (Movement, weapon). */
  reachContext(u: Unit): ReachContext {
    const basicMode = (tag: string) => {
      const m = modeWithTag(this.rawBasic(u), tag);
      return m && resolveWeaponSkill(m, weaponOf(u.character));
    };
    return { movement: this.stat(u, 'movement'), basic: this.basicAttack(u), basicMode };
  }

  /** Effective range, used from `from`: 'movement' skills scale with Movement, 'weapon' skills use the weapon's range (Steady, Aim: and a little more). */
  skillRange(u: Unit, s: SkillDef, from: Point = u): number {
    const used = this.skillFor(u, s);
    const more = this.steadyFrom(u, from) + u.statuses.reduce((n, x) => n + (STATUSES[x.id]?.nextShotRange ?? 0), 0);
    const further = more && (usesWeaponReach(used) || this.isBasic(u, used)) && isProjectile(used.cone ? this.basicAttack(u) : used) ? more : 0;
    return Math.min(rangeFor(used, this.reachContext(u)) + further, used.maxRange ?? Infinity);
  }

  /** Steady: how much further `u`'s shots reach from `at`, if it has the passive and that's where it has stood all turn (0 if not). */
  private steadyFrom(u: Unit, at: Point): number {
    const { startPos: start } = u;
    if (u.walked || u.x !== start.x || u.y !== start.y || at.x !== start.x || at.y !== start.y) return 0;
    return this.passiveSum(u, 'steadyRange');
  }

  /** Is `s` (as listed) a shot with the unit's weapon as it uses it now: a bow's, but not in Melee mode (Light Feet)? */
  isShot(u: Unit, s: SkillDef): boolean {
    return this.isWeaponAttack(u, s) && isProjectile(this.skillFor(u, s));
  }

  skillMinRange(u: Unit, s: SkillDef): number {
    return minRangeFor(this.skillFor(u, s), this.reachContext(u));
  }

  skillLos(u: Unit, s: SkillDef): LosRule | undefined {
    return losFor(this.skillFor(u, s), this.reachContext(u));
  }

  /** Uses left this battle for a limited-use skill (Heal), or undefined for one with no limit. */
  usesLeft(u: Unit, skillId: string): number | undefined {
    const max = this.def(u, skillId)?.uses;
    return max === undefined ? undefined : Math.max(0, max - (u.used[skillId] ?? 0));
  }

  /** Has `u` the mana for the healing that comes with a skill (healMana: a Vampire's bite, Unnatural Vigour), once the skill itself is paid for? */
  canHealWith(u: Unit, skill: SkillDef): boolean {
    return !skill.healMana || u.mp - (skill.target === 'passive' ? 0 : this.skillMana(u, skill)) >= skill.healMana;
  }

  /** Off cooldown, loaded (Hand Bow Shot), enough mana, uses left, and not blocked by a disabled weapon. */
  isUsable(u: Unit, skillId: string): boolean {
    const s = this.def(u, skillId);
    // Switching a toggle off is free.
    const switchingOn = !!s.toggleStatus && !this.isToggledOn(u, s.toggleStatus);
    const mana = s.toggleStatus && !switchingOn ? 0 : this.skillMana(u, s);
    // Soul Ignition: switching on also costs Health, and needs more than that left.
    if (switchingOn && u.hp <= this.toggleHpCost(u, s.toggleStatus!)) return false;
    // Reload: only once there's something to load.
    if (s.loads && !u.empty?.includes(s.loads)) return false;
    // Out of uses: it can't be switched on or used again (a toggle that's on can still be switched off).
    if (this.usesLeft(u, skillId) === 0 && (switchingOn || !s.toggleStatus)) return false;
    // Regenerate: not while Burning.
    if (s.blockedBy?.length && u.statuses.some((st) => s.blockedBy!.includes(st.id))) return false;
    return this.isReady(u, skillId) && u.mp >= mana && !(u.weaponDisabled && hasTag(s, 'weapon')) && !(this.isFrozen(u) && this.movesUser(s));
  }

  /** Health a toggle (Soul Ignition) costs to switch on and each turn after: its share of max HP, rounded (0 for most). */
  toggleHpCost(u: Unit, statusId: string): number {
    const pct = STATUSES[statusId]?.hpPctPerTurn;
    return pct ? Math.max(1, Math.round(u.stats.health * pct)) : 0;
  }

  /** Movement actions (Hit and Run's free move allows only these): Dash, Sidestep, and Movement, Leap and Teleport skills. */
  isMovementSkill(s: SkillDef): boolean {
    return s.target === 'move' || hasTag(s, 'movement') || hasTag(s, 'leap') || hasTag(s, 'teleport') || !!s.step;
  }

  /** Frozen units can't move (see the Frozen status). */
  isFrozen(u: Unit): boolean {
    return u.statuses.some((s) => STATUSES[s.id]?.frozen);
  }

  /** Skills that move the user on its own feet (Dash, Sidestep, Charge, Movement and Leap skills); teleports don't count. */
  private movesUser(s: SkillDef): boolean {
    return s.target === 'move' || hasTag(s, 'movement') || hasTag(s, 'leap') || !!s.step || (!!s.charge && !s.teleport);
  }

  // ---- engagement ------------------------------------------------------------------

  opponentOf(u: Unit): Unit | null {
    return u.engagedWith ? this.unit(u.engagedWith) : null;
  }

  private engage(a: Unit, b: Unit): void {
    a.engagedWith = b.uid;
    b.engagedWith = a.uid;
    // Engaged units can't attack anyone else, so standing watches end.
    a.overwatch = null;
    b.overwatch = null;
  }

  /** Run `fn` as if `u` had slipped out of its engagement (what a Sidestep would let it do). */
  asIfFree<T>(u: Unit, fn: () => T): T {
    const o = this.opponentOf(u);
    if (!o) return fn();
    u.engagedWith = null;
    o.engagedWith = null;
    try {
      return fn();
    } finally {
      u.engagedWith = o.uid;
      o.engagedWith = u.uid;
    }
  }

  private breakEngagement(u: Unit): Unit | null {
    const o = this.opponentOf(u);
    u.engagedWith = null;
    if (o && o.engagedWith === u.uid) o.engagedWith = null;
    return o;
  }

  /** Engagements end when the two units are pushed or teleported apart. */
  private separationEvents(): BattleEvent[] {
    const events: BattleEvent[] = [];
    for (const u of this.living()) {
      const o = this.opponentOf(u);
      if (o && (!o.alive || dist(u, o) > ENGAGED_REACH + EPS)) {
        this.breakEngagement(u);
        events.push({ type: 'disengage', source: u.uid, target: o.uid, reason: 'separated' });
      }
    }
    return events;
  }

  /** How much more `u`'s next weapon attack deals, if it's ready for one (Wind Up). */
  private woundUp(u: Unit): number {
    return u.statuses.reduce((n, s) => n + (STATUSES[s.id]?.nextWeaponAttackPct ?? 0), 0);
  }

  /** The share of Resist the debuffs landing now ignore, when it isn't `u`'s to say any more (a zone cast with Focus). */
  private heldResistPen: number | null = null;

  private withResistPen<T>(pct: number, fn: () => T): T {
    const before = this.heldResistPen;
    this.heldResistPen = pct / 100;
    try {
      return fn();
    } finally {
      this.heldResistPen = before;
    }
  }

  /** The share of its targets' Resist that the debuffs of `u`'s next attack ignore (Focus: 0.5). */
  private focusedPen(u: Unit): number {
    return this.heldResistPen ?? 1 - u.statuses.reduce((n, s) => n * (1 - (STATUSES[s.id]?.nextResistPen ?? 0) / 100), 1);
  }

  /** `u` moved by itself: its next spell costs less with Manaflow. */
  private onTheMove(u: Unit): void {
    u.flowBefore = u.flow;
    u.flow = true;
  }

  /** How much more of its target's Armor `u`'s next attack ignores, in % (Focus, Aim). */
  nextPen(u: Unit): number {
    return u.statuses.reduce((n, s) => combinePenPct(n, STATUSES[s.id]?.nextAttackPen ?? 0), 0);
  }

  /** What every attack of `u`'s leaves on the enemies it hits (Deep Dents: Sundered, as deep as its Sunder's). */
  private attackStatus(u: Unit): { status: string; turns: number; ownTurns: number; stacks?: number; strength?: number } | undefined {
    const mark = this.passives(u).find((sk) => sk.attackStatus)?.attackStatus;
    const as = mark && this.def(u, mark.skill).applyStatus?.[0];
    return as && { ...as, turns: mark.turns, ownTurns: mark.ownTurns };
  }

  /** ...put on `t`, which `u` just hit. */
  private markHit(u: Unit, t: Unit): BattleEvent[] {
    const mark = t.alive && t.team !== u.team ? this.attackStatus(u) : undefined;
    return mark ? this.applyStatus(u, t, mark.status, mark.turns, mark.stacks ?? 1, false, mark.strength) : [];
  }

  /** The dash `u`'s basic attacks have now, in tiles (In the Zone, with a dagger; 0 for none, or while it's held in place). */
  private basicDash(u: Unit): number {
    const weapon = u.character.weapon?.type;
    const dash = u.basicDash?.weapon === weapon ? u.basicDash : u.statuses.filter(begun).map((s) => STATUSES[s.id]?.basicDash).find((d) => d && d.weapon === weapon);
    return dash && !this.isFrozen(u) ? dash.tiles : 0;
  }

  /** Is this skill an attack on enemies (as opposed to healing/buffing)? */
  private isAttack(s: SkillDef): boolean {
    return s.affects !== 'ally' && (!!s.hits?.length || !!s.basicAttack || !!s.cone || (s.applyStatus ?? []).some((a) => STATUSES[a.status]?.debuff) || hasTag(s, 'engage'));
  }

  /**
   * Why an engaged unit can't use `skill` on `tile` (null if it can): engaged units
   * can't move (incl. Movement skills), attack anyone but their opponent, attack with anything but a Melee skill or
   * the weapon (the basic attack and skills that swing it, a bow in Melee mode), or heal/cleanse/shield/buff anyone
   * but themselves.
   */
  engagementBlock(caster: Unit, skill: SkillDef, tile: Point, from: Point = caster): string | null {
    const opp = this.opponentOf(caster);
    if (!opp) return null;
    // Disengage skills (Arcane Shift, Shadow Step) work anyway: they end the engagement for free.
    if (hasTag(skill, 'disengage')) return null;
    // (A skill that swings the weapon uses a bow in Melee mode then, unless it only ever shoots: Piercing Shot.)
    const melee = hasTag(skill, 'melee') || this.isBasic(caster, skill) || (skill.basicAttack !== undefined && forcedMode(skill) !== 'projectile');
    skill = this.skillFor(caster, skill);
    if (skill.teleport && !skill.charge) return `Engaged with ${opp.character.name}: disengage before moving.`;
    const busy = `Engaged with ${opp.character.name}: you can't target anyone else until you disengage.`;
    const targets = this.targetsOf(caster, skill, tile, from);
    // Charge still works on the opponent itself (you're already next to them, so there's no dash).
    if (skill.charge) {
      if (targets.length === 1 && targets[0] === opp) return null;
      return targets.length ? busy : `Engaged with ${opp.character.name}: disengage before moving.`;
    }
    if (hasTag(skill, 'movement') || hasTag(skill, 'leap')) return `Engaged with ${opp.character.name}: disengage before moving.`;
    // Heal, Cleanse, shields and buffs only on yourself while engaged (and no kneeling by the fallen).
    const helps = skill.stabilize || skill.heal || skill.cleanse || skill.shield || (skill.applyStatus ?? []).some((a) => !STATUSES[a.status]?.debuff);
    if (skill.target === 'unit' && helps && targets.some((t) => t !== caster)) return busy;
    if (!this.isAttack(skill)) return null;
    if (skill.cone && !skill.cone.attack) return `Engaged with ${opp.character.name}: can't watch other enemies.`;
    if (!melee) return `Engaged with ${opp.character.name}: only Melee attacks until you disengage.`;
    // Area attacks (Circle Swing, Smite, Impale) are fine as long as they hit the opponent;
    // aimed attacks must hit exactly the opponent.
    const area = skill.target === 'self' || skill.target === 'ground' || skill.target === 'cone' || !!skill.pierceLine;
    const ok = area ? targets.includes(opp) : targets.length === 1 && targets[0] === opp;
    return ok ? null : busy;
  }

  /**
   * The opponent's free basic attack when someone breaks away from an engagement (ignores range). It's struck as the
   * engagement breaks. Lockdown pins the victim down with it (pin).
   */
  private opportunityAttack(attacker: Unit, victim: Unit): BattleEvent[] {
    const events = this.freeBasic(attacker, victim, 'opportunity', 1);
    if (attacker.alive && victim.alive) events.push(...this.pin(attacker, victim));
    return events;
  }

  /**
   * Lockdown: `attacker`'s opportunity attack hit `victim`. It's Staggered (for its next turn: on its own turn, the rest of
   * this one doesn't count; Resist can shrug that off), and on its own turn it loses its movement AP if it still has it.
   */
  private pin(attacker: Unit, victim: Unit): BattleEvent[] {
    const events: BattleEvent[] = [];
    for (const sk of this.passives(attacker)) {
      const p = sk.opportunityPin;
      if (!p) continue;
      const own = victim.team === this.phase;
      events.push({ type: 'passive', target: attacker.uid, name: sk.name, text: sk.name });
      events.push(...this.applyStatus(attacker, victim, p.status, p.turns + (own ? 1 : 0), 1));
      if (own && !victim.moved && victim.ap > 0) {
        victim.moved = true;
        victim.ap -= 1;
      }
    }
    return events;
  }

  /**
   * A free basic attack at `scale` of its damage (opportunity attacks; counters at half). Weapon on-hit effects
   * aren't scaled by it. Each is struck in an engagement (counters only answer the opponent, opportunity attacks the
   * one breaking away).
   */
  private freeBasic(attacker: Unit, victim: Unit, cause: DamageCause, scale: number): BattleEvent[] {
    if (!attacker.alive || !victim.alive) return [];
    this.actionSeq += 1;
    const basic = this.basicAttack(attacker);
    const how = hitKind(basic);
    const events: BattleEvent[] = [];
    for (const part of scaleHits(basic.hits ?? [], scale)) {
      if (!victim.alive) break;
      events.push(...this.dealHit(attacker, victim, part, cause, how, basic.pPenPct ?? 0));
    }
    events.push(...this.weaponProcs(attacker, victim, cause, how, swingModifier(basic.hits)), ...this.markHit(attacker, victim));
    return events;
  }

  /**
   * Break off an engagement. The opponent gets a free basic attack (opportunity attack).
   * Doesn't use the unit's action; it can then move and act normally.
   */
  disengage(u: Unit): BattleEvent[] {
    const opp = this.opponentOf(u);
    if (!opp) throw new Error(`${u.character.name} is not engaged`);
    if (!this.canAct(u)) throw new Error(`${u.character.name} has already acted`);
    const events: BattleEvent[] = [];
    this.breakEngagement(u);
    events.push({ type: 'disengage', source: u.uid, target: opp.uid, reason: 'disengage' });
    events.push(...this.opportunityAttack(opp, u));
    this.updateSightings();
    u.locked = true;
    this.lockTeammates(u);
    u.startPos = { x: u.x, y: u.y };
    if (!u.alive) u.acted = true;
    return events;
  }

  /** Is the tile on the outer edge of the map? */
  onEdge(p: Point): boolean {
    return p.x === 0 || p.y === 0 || p.x === this.map.width - 1 || p.y === this.map.height - 1;
  }

  /** Can units leave the map from this tile? An exit tile (BattleOptions.exits), or any edge tile. */
  canExitAt(p: Point): boolean {
    return this.options.exits ? this.options.exits.has(key(p.x, p.y)) : this.onEdge(p);
  }

  /** Can this party member leave the map now? On an exit tile, not engaged, with an AP to spend. */
  canExit(u: Unit): boolean {
    return !!this.options.partyCanExit && u.team === 'player' && this.canAct(u) && u.ap >= 1 && !u.engagedWith && this.canExitAt(u);
  }

  /** A party member leaves the map (1 AP): out of the fight for good, unhurt by it. Ends its turn. */
  exit(u: Unit): void {
    if (!this.canExit(u)) throw new Error(`${u.character.name} can't leave from here`);
    u.alive = false;
    u.exited = true;
    u.overwatch = null;
    u.ap = 0;
    u.acted = true;
    this.updateSightings();
  }

  // ---- bleeding out -----------------------------------------------------------------

  /** `team`'s fallen who are bleeding out, the most urgent first. */
  bleeding(team: Team = 'player'): Unit[] {
    return this.units.filter((u) => u.team === team && u.down?.state === 'bleeding').sort((a, b) => a.down!.health - b.down!.health);
  }

  /** The fallen lying on a tile, not dead yet: bleeding out (the most urgent first), then stabilized. */
  fallenAt(p: Point): Unit[] {
    const order = (u: Unit) => (u.down!.state === 'bleeding' ? 0 : 1000) + u.down!.health;
    return this.units.filter((u) => u.down && u.down.state !== 'dead' && u.x === p.x && u.y === p.y).sort((a, b) => order(a) - order(b));
  }

  /** Bleeding allies `u` could stabilize from `from`: next to it, or on its own tile. The most urgent first. */
  stabilizeTargets(u: Unit, from: Point = u): Unit[] {
    const id = this.skillIds(u).find((s) => this.def(u, s).stabilize);
    return id ? this.bleeding(u.team).filter((t) => this.canAim(u, this.def(u, id), t, from)) : [];
  }

  /**
   * A party member fell: they bleed out with the Health the fall leaves them (see condition.ts healthLoss). With none left
   * they die at once. Enemies, and anyone in a friendly fight, just fall.
   */
  private fall(u: Unit): BattleEvent[] {
    if (u.team !== 'player' || u.spawned || u.character.enemyType || this.options.friendly) return [];
    const events: BattleEvent[] = [];
    for (const id of traitsWith(u.character, 'injury')) this.reveal(u, id, events);
    const health = Math.max(0, healthOf(u.character) - healthLoss(0, true, injuryRatio(u.character)));
    u.down = { state: 'bleeding', health, bled: 0, ...(this.phase === u.team ? { fresh: true } : {}) };
    if (health > 0) events.push({ type: 'bleeding', target: u.uid, turns: bleedTurns(health), health, fell: true });
    else events.push(this.bledOut(u));
    return events;
  }

  /** Out of Health: they die. */
  private bledOut(u: Unit): BattleEvent {
    u.down!.health = 0;
    u.down!.state = 'dead';
    return { type: 'died', target: u.uid };
  }

  /** The end of the party's turn: everyone bleeding out loses Health, and dies at 0. */
  private bleedOut(): BattleEvent[] {
    const events: BattleEvent[] = [];
    for (const u of this.bleeding()) {
      const d = u.down!;
      if (d.fresh) {
        d.fresh = false;
        continue;
      }
      const lost = Math.min(d.health, GUILD.condition.bleedPerTurn);
      d.health -= lost;
      d.bled += lost;
      events.push(d.health > 0 ? { type: 'bleeding', target: u.uid, turns: bleedTurns(d.health), health: d.health, fell: false } : this.bledOut(u));
    }
    return events;
  }

  /**
   * Is someone bleeding out while a party member still stands? Then a won battle isn't over yet: they keep bleeding, and
   * the party has to get to them in time (BattleScene.checkEnd).
   */
  fallenToSave(): boolean {
    return this.bleeding().length > 0 && this.living('player').length > 0;
  }

  /**
   * How each party member came out of the battle, for the campaign (city.ts battleInjuries). Whoever is still
   * bleeding when it ends dies, won or not. Someone stabilized comes home from a won battle; if the party left without
   * them (it fled, or was wiped out), they get away with a chance of condition.leftBehindEscape.
   */
  conditions(outcome: 'victory' | 'left' | 'defeat', rng: Rng): BattleCondition[] {
    const fate = (d: Down): BattleCondition['fate'] => {
      if (d.state === 'dead') return 'bledOut';
      if (d.state === 'bleeding') return 'leftBleeding';
      if (outcome === 'victory') return undefined;
      return rng() < GUILD.condition.leftBehindEscape ? 'gotAway' : 'leftBehind';
    };
    return this.units.filter((u) => u.team === 'player').map((u) => ({
      id: u.character.id,
      lowestHp: u.lowestHp / u.stats.health,
      fell: !u.alive && !u.exited,
      kills: u.kills ?? 0,
      ...(u.down ? { bled: u.down.bled, fate: fate(u.down) } : {}),
    }));
  }

  /** How each enemy came out of the battle: a rival party's fighters keep the marks of a showmatch (showmatch.ts). */
  foeConditions(): BattleCondition[] {
    return this.units.filter((u) => u.team === 'enemy' && !u.spawned).map((u) => ({
      id: u.character.id, lowestHp: u.lowestHp / u.stats.health, fell: !u.alive && !u.escaped && !u.surrendered,
    }));
  }

  /** An enemy standing on an exit tile (see canExitAt) flees the battle and is removed. Ends its turn. */
  escape(u: Unit): BattleEvent[] {
    if (u.team !== 'enemy' || !u.alive || !this.canExitAt(u)) throw new Error(`${u.character.name} can't escape from here`);
    const events: BattleEvent[] = [];
    const opp = this.breakEngagement(u);
    if (opp) events.push({ type: 'disengage', source: u.uid, target: opp.uid, reason: 'separated' });
    u.alive = false;
    u.escaped = true;
    u.overwatch = null;
    u.acted = true;
    events.push({ type: 'escape', target: u.uid });
    return events;
  }

  /** An enemy throws down its arms: it leaves the fight and is taken prisoner if the party wins. Ends its turn. */
  surrender(u: Unit): BattleEvent[] {
    if (u.team !== 'enemy' || !u.alive) throw new Error(`${u.character.name} can't surrender`);
    const events: BattleEvent[] = [];
    const opp = this.breakEngagement(u);
    if (opp) events.push({ type: 'disengage', source: u.uid, target: opp.uid, reason: 'separated' });
    u.alive = false;
    u.surrendered = true;
    u.overwatch = null;
    u.acted = true;
    events.push({ type: 'surrender', target: u.uid });
    return events;
  }

  shieldOf(u: Unit): number {
    return u.statuses.filter((s) => s.id === 'shield').reduce((sum, s) => sum + s.amount, 0);
  }

  /**
   * How the battle ended, if it has: 'victory' when no enemy is left on the map (killed, captured or escaped) or on its way;
   * 'left' when no party member is, and at least one got out (Exit); 'defeat' when the whole party fell.
   */
  outcome(): 'victory' | 'left' | 'defeat' | null {
    if (this.living('enemy').length === 0 && !this.waiting.length) return 'victory';
    if (this.living('player').length === 0) return this.units.some((u) => u.team === 'player' && u.exited) ? 'left' : 'defeat';
    return null;
  }

  /** Can `u` see `f` with its own eyes (its Vision, line of sight, not Stealthed)? */
  private sees(u: Unit, f: Unit): boolean {
    if (!this.rules.vision.enabled) return true;
    return !this.isStealthed(f) && withinRange(dist(u, f), this.stat(u, 'vision')) && hasLineOfSight(this.map, u, f);
  }

  /**
   * The Sight Overlay: tiles that calm (unalerted) enemies the party can see are watching. A party member who is
   * seen on one of them (not Stealthed) alerts the enemy. Empty while fog of war is off.
   */
  calmSight(): Set<string> {
    if (!this.rules.vision.enabled) return new Set();
    const watchers = this.living('enemy').filter((e) => isCalm(e) && this.canSee('player', e) && !this.isStealthed(e));
    const sightKey = `${this.groundVersion}/${watchers.map((e) => `${e.uid}@${e.x},${e.y},${this.stat(e, 'vision')}`).join('|')}`;
    if (this.calmSightCache?.key === sightKey) return this.calmSightCache.tiles;
    const tiles = new Set<string>();
    for (const e of watchers) {
      const r = this.stat(e, 'vision');
      const R = Math.ceil(r);
      for (let y = Math.max(0, e.y - R); y <= Math.min(this.map.height - 1, e.y + R); y++) {
        for (let x = Math.max(0, e.x - R); x <= Math.min(this.map.width - 1, e.x + R); x++) {
          const k = key(x, y);
          if (tiles.has(k)) continue;
          const p = { x, y };
          if (withinRange(dist(e, p), r) && hasLineOfSight(this.map, e, p)) tiles.add(k);
        }
      }
    }
    this.calmSightCache = { key: sightKey, tiles };
    return tiles;
  }

  /**
   * Calm enemies that can see any of `party` right now are alerted at once (no waiting for their turn), so a patrol
   * can't be spotted and walked away from. They shout to their allies at the start of the enemy's next turn.
   */
  private alertOnSight(party: Unit[]): BattleEvent[] {
    const events: BattleEvent[] = [];
    const seen = party.filter((p) => p.alive && p.team === 'player');
    if (!seen.length) return events;
    for (const e of this.living('enemy')) {
      if (!isCalm(e) || !seen.some((p) => this.sees(e, p))) continue;
      e.posture = 'hunt';
      e.shout = true;
      events.push({ type: 'alert', target: e.uid, why: 'spotted' });
    }
    return events;
  }

  /**
   * Idle enemies wake up at the start of their side's turn. One that sees a party member or is hurt is alerted and
   * shouts at once; one alerted earlier shouts now. A shout alerts idle allies within SHOUT_RADIUS, who shout in turn
   * at the start of the next enemy turn, so the word spreads a step a turn.
   */
  private wakeEnemies(): BattleEvent[] {
    const events: BattleEvent[] = [];
    const enemies = this.living('enemy');
    const party = this.living('player');
    for (const u of enemies) {
      if (!isCalm(u)) continue;
      const why = party.some((p) => this.sees(u, p)) ? 'spotted' : u.hp < u.stats.health ? 'hurt' : null;
      if (!why) continue;
      u.posture = 'hunt';
      u.shout = true;
      events.push({ type: 'alert', target: u.uid, why });
    }
    for (const u of enemies.filter((e) => e.shout)) {
      u.shout = false;
      for (const a of enemies) {
        if (!isCalm(a) || dist(a, u) > SHOUT_RADIUS + EPS) continue;
        a.posture = 'hunt';
        a.shout = true;
        events.push({ type: 'alert', target: a.uid, why: 'shout' });
      }
    }
    return events;
  }

  /** A skill as `u` has it: at their rank, an upgrade with what it takes from their rank of the original (see rankedSkill). */
  def(u: Unit, id: string): SkillDef {
    const s = rankedSkill(u.character, id);
    const dash = u.basicDash || u.statuses.length ? this.basicDash(u) : 0;
    return dash && this.isBasic(u, s) ? withDash(s, dash) : s;
  }

  /** Weapon skills followed by skill-tree skills. */
  skillIds(u: Unit): readonly string[] {
    // Asked all the time, and it only changes with the weapon or the skills learned.
    const { weapon, offhand, level, skillIds, passiveIds } = u.character;
    const known = this.skillLists.get(u.character);
    if (known && known.weapon === weapon && known.offhand === offhand && known.level === level && known.skills === skillIds && known.count === skillIds.length
      && known.passives === passiveIds && known.passiveCount === passiveIds?.length) return known.ids;
    const ids = allSkills(u.character);
    this.skillLists.set(u.character, { weapon, offhand, level, skills: skillIds, count: skillIds.length, passives: passiveIds, passiveCount: passiveIds?.length, ids });
    return ids;
  }

  /** Each character's allSkills, with what it was worked out from (see skillIds). */
  private skillLists = new WeakMap<Character, { weapon: Character['weapon']; offhand: Character['offhand']; level: number; skills: string[]; count: number; passives?: string[]; passiveCount?: number; ids: readonly string[] }>();

  isReady(u: Unit, skillId: string): boolean {
    if (u.empty?.includes(skillId) || this.isThrown(u, skillId)) return false;
    if ((u.cooldowns[skillId] ?? 0) <= 0) return true;
    // A toggle that's on can always be switched off (Quick Cast is on cooldown from the moment it's switched on).
    const toggle = this.def(u, skillId)?.toggleStatus;
    if (toggle && this.isToggledOn(u, toggle)) return true;
    // In the Zone: free basic attacks ignore the cooldown.
    return this.countsAsBasic(u, this.def(u, skillId)) && !!this.statusWith(u, 'freeBasicAttacks');
  }

  /** Did `skillId` go with the off hand `u` threw (Dagger Throw)? */
  isThrown(u: Unit, skillId: string): boolean {
    return !!u.thrown && !!offhandOf(u.character)?.skills.includes(skillId);
  }

  /** Regular move: needs the movement AP. An engaged unit can only circle its opponent with it (see reachable). */
  canMove(u: Unit): boolean {
    return this.canAct(u) && !u.moved && u.ap >= 1 && (!u.engagedWith || this.rules.circling.movement > 0) && !this.isFrozen(u);
  }

  /**
   * Can it Dash: a second move, for its other AP (DASH_AP)? Once its movement AP is spent, by a move or a skill, and not
   * while engaged. Every unit can, whatever its skills.
   */
  canDash(u: Unit): boolean {
    return this.canAct(u) && u.moved && !u.bonusMove && u.ap >= DASH_AP && !u.engagedWith && !this.isFrozen(u);
  }

  /** Can it move and then Dash, in one go (a double move, all its AP)? */
  canDoubleMove(u: Unit): boolean {
    return this.canMove(u) && !u.bonusMove && u.ap >= 1 + DASH_AP && !u.engagedWith;
  }

  /** What walking costs it now: the movement AP, or a Dash's AP once that's spent. 0: it can't walk. */
  walkCost(u: Unit): number {
    return this.canMove(u) ? 1 : this.canDash(u) ? DASH_AP : 0;
  }

  /**
   * The Movement its move has: all of it, while engaged the share it can circle its opponent with, or the share a free
   * move comes with (Nimble Escape). The smaller share counts, not one of the other.
   */
  moveBudget(u: Unit, loose = false): number {
    const circling = u.engagedWith && !loose ? this.rules.circling.movement : 1;
    return this.stat(u, 'movement') * Math.min(circling, (u.bonusMove && u.bonusMoveShare) || 1);
  }

  /** Is the unit's turn still going (it may have AP or free actions left)? */
  canAct(u: Unit): boolean {
    return u.alive && u.team === this.phase && !u.acted;
  }

  /**
   * Enough AP for the skill's cost? One AP of a unit with Hit and Run's free move (see bonusMoveCheck) is for moving only:
   * it pays for a walk, or any one Movement, Leap or Teleport skill whatever its cost.
   */
  canPay(u: Unit, skill: SkillDef): boolean {
    const ap = this.apCost(u, skill);
    if (ap === 0) return true;
    if (u.bonusMove) return this.isMovementSkill(skill) || u.ap - 1 >= ap;
    return u.ap >= ap;
  }

  /** The unit's active status with this flag (Quick Cast, In the Zone), if any. */
  private statusWith(u: Unit, flag: 'quickCast' | 'freeBasicAttacks' | 'nextSupportShare'): Status | undefined {
    return u.statuses.find((s) => STATUSES[s.id]?.[flag] && s.stacks > 0 && begun(s));
  }

  /** Is this the unit's weapon basic attack (any mode)? */
  isBasic(u: Unit, s: SkillDef): boolean {
    const raw = this.rawBasic(u);
    return s.id === raw.id || !!raw.modes?.includes(s.id);
  }

  /** Is it a basic attack for what makes those free: the weapon's own, or Hand Bow Shot? */
  private countsAsBasic(u: Unit, s: SkillDef): boolean {
    return !!s.countsAsBasic || this.isBasic(u, s);
  }

  /**
   * What the skill costs `u` right now: its AP, except that In the Zone makes basic attacks free and Quick Cast makes
   * the next spell of 2 or 3 AP cost 1 AP.
   */
  apCost(u: Unit, skill: SkillDef): ApCost {
    if (skill.ap === 0) return 0;
    if (this.countsAsBasic(u, skill) && this.statusWith(u, 'freeBasicAttacks')) return 0;
    if (skill.ap > 1 && SPELLS.has(skill.id) && this.statusWith(u, 'quickCast')) return 1;
    return skill.ap;
  }

  /**
   * The status paying for this skill as a free basic attack (In the Zone, Serial), if it would be one, and the share of
   * damage it deals: Serial's extra attacks deal less each time (freeAttackFalloff).
   */
  freeAttack(u: Unit, skill: SkillDef): { name: string; scale: number } | null {
    if (skill.ap === 0 || this.apCost(u, skill) !== 0) return null;
    const st = this.statusWith(u, 'freeBasicAttacks');
    if (!st) return null;
    const falloff = STATUSES[st.id]?.freeAttackFalloff;
    return { name: st.name, scale: falloff ? freeAttackScale(falloff, u.freeAttacksUsed ?? 0) : 1 };
  }

  /** `used` (the skill as `u` uses it) at the free attack's damage share (Serial); weapon on-hit effects aren't scaled. */
  private atFreeAttackScale(u: Unit, skill: SkillDef, used: SkillDef): SkillDef {
    const scale = this.freeAttack(u, skill)?.scale ?? 1;
    if (scale === 1) return used;
    return { ...used, hits: scaleHits(used.hits ?? [], scale) };
  }

  /** Units of the current team that still have AP this turn. */
  readyUnits(): Unit[] {
    return this.living(this.phase).filter((u) => !u.acted && u.ap > 0);
  }

  /** Can `u` use this skill right now (ignoring targets)? AP, mana, cooldown and weapon permitting. */
  canUseSkill(u: Unit, skillId: string): boolean {
    const skill = this.def(u, skillId);
    if (skill.target === 'passive') return false;
    if (!this.canAct(u) || !this.skillIds(u).includes(skillId) || !this.isUsable(u, skillId) || !this.canPay(u, skill)) return false;
    if (skill.target === 'move') return this.canDash(u);
    if (skill.switchMode) return !!this.modesOf(u);
    if (skill.stabilize) return this.bleeding(u.team).length > 0;
    if (skill.mapsArea) return this.newToMap(u).length > 0;
    return true;
  }

  /**
   * Pay an AP cost (see ApCost): the movement AP goes first, unless it's Hit and Run's, which only moving spends (see
   * canPay). With Light Feet a shot takes it last.
   */
  private spendAp(u: Unit, skill: SkillDef, ap: ApCost): void {
    if (ap === 0) return;
    if (u.bonusMove) {
      if (!this.isMovementSkill(skill)) {
        u.ap -= ap;
        return;
      }
      ap = 1;
      u.bonusMove = false;
    }
    u.ap -= ap;
    if (u.ap > 0 && this.passiveFlag(u, 'shotsKeepMove') && this.isShot(u, skill)) return;
    u.moved = true;
  }

  /**
   * Can the unit still do something this turn: walk, or use a skill there's something to use on (a free action included)?
   * One with an AP left over and nothing to spend it on is done.
   */
  canDoMore(u: Unit): boolean {
    if (!this.canAct(u)) return false;
    return this.canMove(u) || this.canDash(u) || (u.ap > 0 && this.skillIds(u).some((id) => this.worthAp(u, id))) || this.usableFreeActions(u).length > 0;
  }

  /** Could the unit spend AP on this skill right now, on someone or somewhere in reach? */
  private worthAp(u: Unit, id: string): boolean {
    const s = this.def(u, id);
    if (this.apCost(u, s) === 0 || !this.canUseSkill(u, id)) return false;
    if (s.target === 'move') return true;
    if (s.target === 'self') return true;
    const tiles = this.rangeTiles(u, s);
    return s.target === 'unit' ? tiles.some((t) => this.targetsOf(u, s, t).length > 0) : tiles.length > 0;
  }

  /** Free skills (e.g. Kick) the unit could use right now on at least one unit. */
  usableFreeActions(u: Unit): string[] {
    return this.skillIds(u).filter((id) => {
      const s = this.def(u, id);
      // Switch Mode, toggles and self-buffs (Quick Cast) never keep a turn open on their own.
      if (this.apCost(u, s) !== 0 || s.switchMode || s.toggleStatus || !this.canUseSkill(u, id)) return false;
      if (s.target === 'self' && !s.aoeRadius && !this.isAttack(s)) return false;
      return this.rangeTiles(u, s).some((t) => this.targetsOf(u, s, t).length > 0);
    });
  }

  /** Units the player can still do something with this turn (see canDoMore). */
  commandableUnits(): Unit[] {
    return this.living(this.phase).filter((u) => this.canDoMore(u));
  }

  // ---- movement -----------------------------------------------------------------

  /**
   * Tiles the unit can end its move on (including where it stands). Diagonal steps are allowed and cost
   * DIAGONAL_COST x the tile's cost; they can't cut the corner of impassable terrain, cover, a ledge or a unit. Stepping
   * over cover or up and down a ledge costs extra (see crossingCost). Units block: walking
   * can't pass through anyone, friend or foe (only leaps and teleports get past). Costs are fractional: a step can be
   * taken while the Movement left, rounded up, covers it (3.5 left allows a 4-cost step).
   * `avoid`: tiles it won't step onto, e.g. enemy overwatch arcs (see watchedTiles).
   * An engaged unit only circles: it never leaves the tiles around its opponent, and has a share of its Movement for it
   * (circling in stats.json). `loose`: where it could go once it has broken away instead. `from`: start from any of these
   * tiles instead of its own (a Dash after a move, see dashReach).
   */
  reachable(u: Unit, avoid?: Set<string>, loose = false, from?: Iterable<string>): Map<string, ReachInfo> {
    const opponent = loose ? null : this.opponentOf(u);
    const budget = this.moveBudget(u, loose);
    const offRing = (x: number, y: number) => !!opponent && Math.max(Math.abs(x - opponent.x), Math.abs(y - opponent.y)) !== 1;
    const starts = [...(from ?? [key(u.x, u.y)])];
    const result = new Map<string, ReachInfo>(starts.map((k) => [k, { cost: 0, prev: null, hazards: 0 }]));
    const frontier: { x: number; y: number; cost: number; hazards: number }[] = starts.map((k) => ({ ...tileOf(k), cost: 0, hazards: 0 }));
    const { costs, through, light } = this.movementRules(u);
    // Cowardly, Hot-Headed: steps away from (or toward) the enemies it knows of cost less.
    const foes = traitValueOf(u.character, 'moveAway') || traitValueOf(u.character, 'moveToward') ? this.knownFoes(u).map((f) => f.at) : [];
    // Tiles it can cross but not stop on (Flight over units, Incorporeal through rock): kept apart (see pathTo).
    const transit = new Map<string, ReachInfo>();
    // Units block, except enemies the unit doesn't know are there (Stealthed, or in fog of war): it plans as if the
    // tile were empty and bumps into them on the way (see walk).
    const occupied = (x: number, y: number) => {
      const seen = this.unitAt(x, y);
      return !!seen && seen !== u && !(seen.team !== u.team && this.hiddenFrom(u, seen));
    };
    const solid = (x: number, y: number) => inBounds(this.map, x, y) && !passable(this.map, x, y);
    const blocked = (x: number, y: number) => occupied(x, y) && !through;
    const enterable = (x: number, y: number) => passable(this.map, x, y) || (through === 'all' && solid(x, y));
    while (frontier.length) {
      frontier.sort((a, b) => a.cost - b.cost || a.hazards - b.hazards);
      const cur = frontier.shift()!;
      const done = result.get(key(cur.x, cur.y));
      if (done && (done.cost < cur.cost - EPS || (Math.abs(done.cost - cur.cost) < EPS && (done.hazards ?? 0) < cur.hazards))) continue;
      const left = moveLeft(budget, cur.cost);
      for (const d of DIRS8) {
        const nx = cur.x + d.x;
        const ny = cur.y + d.y;
        if (!enterable(nx, ny) || offRing(nx, ny)) continue;
        if (blocked(nx, ny)) continue; // can't pass through units
        const diagonal = d.x !== 0 && d.y !== 0;
        // No cutting corners: both tiles beside a diagonal step must be passable and free of units.
        if (diagonal && [{ x: cur.x + d.x, y: cur.y }, { x: cur.x, y: cur.y + d.y }].some((p) => !enterable(p.x, p.y) || blocked(p.x, p.y))) continue;
        if (avoid?.has(key(nx, ny))) continue;
        if (diagonal && !light && cornerInTheWay(this.map, cur, { x: nx, y: ny })) continue;
        const base = solid(nx, ny) || light ? MOVEMENT_PER_TILE : enterCost(this.map.tiles[ny][nx], costs);
        const crossing = diagonal || light ? 0 : crossingCost(this.map, cur, { x: nx, y: ny }, this.rules);
        const step = (stepCost(base, diagonal) + crossing) * (foes.length ? this.leanCost(u, cur, { x: nx, y: ny }, foes).mult : 1);
        if (step > left + EPS) continue;
        const cost = cur.cost + step;
        const k = key(nx, ny);
        const hazards = cur.hazards + this.hazardsAt(u, { x: nx, y: ny });
        const stopHere = !solid(nx, ny) && !occupied(nx, ny);
        const known = result.get(k) ?? transit.get(k);
        if (known && (known.cost < cost - EPS || (Math.abs(known.cost - cost) < EPS && (known.hazards ?? 0) <= hazards))) continue;
        (stopHere ? result : transit).set(k, { cost, prev: key(cur.x, cur.y), hazards });
        frontier.push({ x: nx, y: ny, cost, hazards });
      }
    }
    if (transit.size) this.transitOf.set(result, transit);
    return result;
  }

  /**
   * Where a Dash takes `u`: the tiles past what one move reaches, each with the way there. After its move, those it can
   * Dash to from where it stands; before it, those a move and then a Dash get to (`via`: where the move ends). `reach`:
   * its move's reach, if it has been worked out.
   */
  dashReach(u: Unit, reach?: Map<string, ReachInfo>): Map<string, DashInfo> {
    const out = new Map<string, DashInfo>();
    const two = this.canDoubleMove(u);
    if (!two && !this.canDash(u)) return out;
    const first = two ? reach ?? this.reachable(u) : null;
    const legs = this.reachable(u, undefined, false, first?.keys());
    for (const [k, info] of legs) {
      if (info.prev === null || first?.has(k)) continue;
      const path = this.pathTo(legs, tileOf(k));
      // (The leg starts where its first step comes from.)
      let start = k;
      while (this.legInfo(legs, start)!.prev !== null) start = this.legInfo(legs, start)!.prev!;
      out.set(k, first ? { cost: info.cost, path: [...this.pathTo(first, tileOf(start)), ...path], via: tileOf(start) } : { cost: info.cost, path });
    }
    return out;
  }

  private legInfo(reach: Map<string, ReachInfo>, k: string): ReachInfo | undefined {
    return reach.get(k) ?? this.transitOf.get(reach)?.get(k);
  }

  /** Tiles a reach map's paths cross without stopping on (see reachable). */
  private transitOf = new WeakMap<Map<string, ReachInfo>, Map<string, ReachInfo>>();

  /**
   * How a unit moves: terrain costs its passives change (Swamp Strider), whether all ground is alike to it, cover and
   * ledges included (`light`: Flight, Spider Climb), and what it can move through.
   */
  movementRules(u: Unit): { costs: Partial<Record<string, number>>; through?: 'units' | 'all'; light: boolean } {
    let costs: Partial<Record<string, number>> = {};
    let through: 'units' | 'all' | undefined;
    let light = false;
    for (const sk of this.passives(u)) {
      if (sk.terrainCosts) costs = { ...costs, ...sk.terrainCosts };
      if (sk.passThrough === 'all' || (sk.passThrough && !through)) through = sk.passThrough;
      if (sk.lightFooted) light = true;
    }
    return { costs, through, light };
  }

  // ---- threat (what a unit could do on its next turn) -------------------------------

  /** Could `u` use this skill on its next turn? Cooldowns tick down at the start of its own turn (and a shot can be reloaded in it). */
  readyNextTurn(u: Unit, skillId: string): boolean {
    const left = u.cooldowns[skillId] ?? 0;
    const ticks = u.team === this.phase ? 0 : 1;
    return left - ticks <= 0 && this.usesLeft(u, skillId) !== 0 && !(u.weaponDisabled && hasTag(this.def(u, skillId), 'weapon'));
  }

  /** How far a skill reaches from where the user stands (cones and self-centered areas included). */
  maxReach(u: Unit, s: SkillDef): number {
    s = this.skillFor(u, s);
    if (s.target === 'self') return s.aoeRadius ?? 0;
    if (s.target === 'cone') return this.coneRadius(u, s);
    return this.skillRange(u, s);
  }

  // ---- the Danger Readout (what the enemies the party can see could do next) -----------

  /**
   * Enemies whose next turn is a danger to the party as far as it can tell: ones it can see that have been alerted. One
   * that's engaged only threatens its opponent (`u`, if it's them).
   */
  private menaces(u?: Unit): Unit[] {
    return this.living('enemy').filter((e) => !isCalm(e) && !this.isStealthed(e) && this.canSee('player', e) && (!e.engagedWith || e.engagedWith === u?.uid));
  }

  /** AP `e` will lose as its next turn starts: Frozen and Staggered take one each. */
  private apLostNextTurn(e: Unit): number {
    return (this.isFrozen(e) ? 1 : 0) + e.statuses.reduce((n, s) => n + (STATUSES[s.id]?.apLoss ?? 0) * (s.strength ?? 1), 0);
  }

  /** Where `e` can stand on its next turn: nowhere but its own tile if it will have lost its movement AP, null if it won't act. */
  private nextSteps(e: Unit): Point[] | null {
    const lost = this.apLostNextTurn(e);
    if (lost >= AP_PER_TURN) return null;
    return lost ? [{ x: e.x, y: e.y }] : [...this.reachable(e).keys()].map((k) => {
      const [x, y] = k.split(',').map(Number);
      return { x, y };
    });
  }

  /** Would a Dormant enemy (a Gargoyle's Statue) wake for someone on `tile`? One that isn't Dormant is awake anyway. */
  private awakeFor(e: Unit, tile: Point): boolean {
    return !e.statuses.some((s) => STATUSES[s.id]?.dormant) || e.hp < e.stats.health || dist(e, tile) <= DORMANT_WAKE + EPS;
  }

  /** The attacks `e` will have ready on its next turn, and the AP for. */
  private attacksNextTurn(e: Unit): SkillDef[] {
    const ap = AP_PER_TURN - this.apLostNextTurn(e);
    return this.skillIds(e).map((id) => this.def(e, id)).filter((s) => {
      const used = this.skillFor(e, s);
      return used.affects !== 'ally' && (!s.cone || !!s.cone.attack) && (!!used.hits?.length || used.basicAttack !== undefined) && s.ap + this.loadAp(e, s) <= ap && this.readyNextTurn(e, s.id) && e.mp >= this.skillMana(e, s);
    });
  }

  /** The AP it takes to load `s` first (a Hand Bow Shot with nothing in the bow). */
  private loadAp(e: Unit, s: SkillDef): number {
    if (!e.empty?.includes(s.id)) return 0;
    return Math.min(Infinity, ...this.skillIds(e).map((id) => this.def(e, id)).filter((x) => x.loads === s.id).map((x) => x.ap));
  }

  /** Where `e` could use `s` from next turn, of the tiles it can get to (`steps`): only where it stands if loading it first leaves no AP to walk. */
  private standsFor(e: Unit, s: SkillDef, steps: Point[]): Point[] {
    const load = this.loadAp(e, s);
    return load && s.ap + load > AP_PER_TURN - 1 ? steps.filter((p) => p.x === e.x && p.y === e.y) : steps;
  }

  /** Run `fn` for each way `e` could fight next turn: as it is now, and with its bow in each ranged mode (a free action). */
  private eachStance(e: Unit, fn: () => void): void {
    fn();
    if (e.engagedWith) return;
    const mode = e.weaponMode;
    const modes = this.rawBasic(e).modes ?? [];
    modes.forEach((m, i) => {
      if (i === mode || hasTag(SKILLS[m], 'melee')) return;
      e.weaponMode = i;
      try {
        fn();
      } finally {
        e.weaponMode = mode;
      }
    });
  }

  /**
   * Who could hit party member `u` next turn if they ended this one on `tile`, as far as the party can tell, each with
   * the attack that would hurt most (from wherever it's least crowded). Area attacks and statuses aimed at someone else
   * aren't foreseen, and nobody goes for a Stealthed member.
   */
  dangerAt(u: Unit, tile: Point): Danger[] {
    if (this.isStealthed(u)) return [];
    const foes = this.menaces(u).filter((e) => this.awakeFor(e, tile)); // as the party sees things now, not from `tile`
    const out: Danger[] = [];
    const home = { x: u.x, y: u.y };
    [u.x, u.y] = [tile.x, tile.y];
    try {
      for (const e of foes) {
        const steps = this.nextSteps(e);
        if (!steps) continue;
        let worst: Danger | null = null;
        this.eachStance(e, () => {
          for (const s of this.attacksNextTurn(e)) {
            let from: Point | null = null;
            let crowd = Infinity;
            for (const p of this.standsFor(e, s, steps)) {
              if (!this.inReach(e, s, tile, p)) continue;
              const land = this.strikesFrom(e, s, tile, p);
              const c = this.asIfAt(e, land, () => this.crowding(e));
              if (c < crowd) [from, crowd] = [land, c];
            }
            if (!from) continue;
            const damage = this.asIfAt(e, from, () => this.previewHits(e, s, u).reduce((a, b) => a + b, 0));
            if (!worst || damage > worst.damage) worst = { foe: e, skill: s, damage };
          }
        });
        if (worst) out.push(worst);
      }
    } finally {
      [u.x, u.y] = [home.x, home.y];
    }
    return out;
  }

  /** dangerMap's result, valid until anything on the field changes. */
  private dangerCache: { key: string; tiles: Map<string, number> } | null = null;

  /**
   * How many enemies (as in dangerAt, engaged ones left out) could hit each tile next turn; tiles none can reach are left
   * out. It asks of a tile only whether an attack gets there, not who stands on it now.
   */
  dangerMap(): Map<string, number> {
    const now = this.units.map((u) => (u.alive ? [u.x, u.y, u.hp, u.engagedWith, u.posture, u.statuses.map((s) => s.id + s.stacks), Object.values(u.cooldowns)].join() : '')).join('|');
    const cacheKey = `${this.round}${this.phase}${this.groundVersion}|${now}`;
    if (this.dangerCache?.key === cacheKey) return this.dangerCache.tiles;
    const tiles = new Map<string, number>();
    for (const e of this.menaces()) {
      const steps = this.nextSteps(e);
      if (!steps) continue;
      const hit = new Set<string>();
      this.eachStance(e, () => {
        for (const s of this.attacksNextTurn(e)) this.coverFromAll(e, s, this.standsFor(e, s, steps), hit);
      });
      for (const k of hit) {
        const [x, y] = k.split(',').map(Number);
        if (passable(this.map, x, y) && this.awakeFor(e, { x, y })) tiles.set(k, (tiles.get(k) ?? 0) + 1);
      }
    }
    this.dangerCache = { key: cacheKey, tiles };
    return tiles;
  }

  /** Add to `out` every tile `s` reaches from any of `steps`, looking only within its range of each. */
  private coverFromAll(e: Unit, s: SkillDef, steps: Point[], out: Set<string>): void {
    const used = this.skillFor(e, s);
    const range = this.maxReach(e, s);
    const min = used.target === 'self' ? 0 : this.skillMinRange(e, s);
    const los = used.target === 'self' || used.target === 'cone' ? undefined : this.skillLos(e, s);
    const runs = !!used.charge && !used.teleport && !hasTag(used, 'leap');
    const R = Math.ceil(range);
    for (const from of steps) {
      const run = runs ? this.runTiles(e, from, Math.floor(range), chargeForce(used)) : null;
      for (let y = Math.max(0, from.y - R); y <= Math.min(this.map.height - 1, from.y + R); y++) {
        for (let x = Math.max(0, from.x - R); x <= Math.min(this.map.width - 1, from.x + R); x++) {
          const k = key(x, y);
          if (out.has(k)) continue;
          const p = { x, y };
          const d = dist(from, p);
          if (d <= 0 || d < min - EPS || !withinRange(d, range)) continue;
          if (run && !DIRS8.some((n) => run.has(key(x + n.x, y + n.y)))) continue;
          if (los && !this.clearLine(from, p, los, e)) continue;
          out.add(k);
        }
      }
    }
  }

  /** The tiles a charge starting on `from` can run to in `steps` steps, itself included (as in chargePath). */
  private runTiles(e: Unit, from: Point, steps: number, force: number): Set<string> {
    return new Set(this.runs(e, from, steps, force, (n) => !this.occupantFrom(e, from, n)).keys());
  }

  /**
   * How far a charge from `from` gets over open ground in `steps` steps: each tile it can reach, with the steps it takes
   * and the tile before. Rough ground (dearer than grass) takes 2 steps a tile. It goes straight through cover
   * no harder than `force`, breaking it (2 steps as well: see chargeForce), but not over tougher cover or a ledge, nor past
   * the end of any diagonally (nothing holds up a unit that's light on its feet: see movementRules). `free`:
   * the tiles it can run over; `goals`: stop once the nearest of these is reached.
   */
  private runs(u: Unit, from: Point, steps: number, force: number, free: (p: Point) => boolean, goals?: Set<string>): Map<string, { steps: number; prev: Point | null }> {
    const { costs, light } = this.movementRules(u);
    const out = new Map<string, { steps: number; prev: Point | null }>([[key(from.x, from.y), { steps: 0, prev: null }]]);
    // The tiles first reached in each number of steps.
    const waves: Point[][] = [[{ x: from.x, y: from.y }]];
    for (let i = 0; i <= steps && i < waves.length; i++) {
      for (const p of waves[i] ?? []) {
        if (out.get(key(p.x, p.y))!.steps !== i) continue;
        if (goals?.has(key(p.x, p.y))) return out;
        for (const d of DIRS8) {
          const n = { x: p.x + d.x, y: p.y + d.y };
          if (!passable(this.map, n.x, n.y) || !free(n)) continue;
          let through = false;
          if (!light && d.x && d.y && cornerInTheWay(this.map, p, n)) continue;
          if (!light && !(d.x && d.y) && lineBetween(this.map, p, n)) {
            if (ledgeBetween(this.map, p, n) || (toughness(this.map, { at: p, to: n }) ?? Infinity) > force) continue;
            through = true;
          }
          const at = i + (through ? 2 : light || enterCost(this.map.tiles[n.y][n.x], costs) <= MOVEMENT_PER_TILE ? 1 : 2);
          const k = key(n.x, n.y);
          if (at > steps || (out.get(k)?.steps ?? Infinity) <= at) continue;
          out.set(k, { steps: at, prev: p });
          (waves[at] ??= []).push(n);
        }
      }
      waves[i + 1] ??= [];
    }
    return out;
  }

  /** Skills that can hurt or hinder the other team (damage, a debuff or a push). */
  isHostile(s: SkillDef): boolean {
    return s.affects !== 'ally' && (!!s.hits?.length || !!s.basicAttack || !!s.knockback || (s.applyStatus ?? []).some((a) => STATUSES[a.status]?.debuff));
  }

  /**
   * What `u` threatens on its next turn: the tiles it can move to, and the tiles its longest-ranged
   * hostile skill (usable next turn) can reach from any of them. Engaged units only circle their opponent.
   */
  threat(u: Unit): { move: Point[]; attack: Point[]; skill: SkillDef | null; range: number } {
    const move = [...this.reachable(u).keys()].map((k) => {
      const [x, y] = k.split(',').map(Number);
      return { x, y };
    });
    let skill: SkillDef | null = null;
    let range = 0;
    for (const id of this.skillIds(u)) {
      const s = this.def(u, id);
      if (!this.isHostile(s) || !this.readyNextTurn(u, id) || u.mp < this.skillMana(u, s)) continue;
      const r = this.maxReach(u, s);
      if (!skill || r > range) {
        skill = s;
        range = r;
      }
    }
    const attack = new Map<string, Point>();
    if (skill) {
      for (const from of move) {
        for (let y = 0; y < this.map.height; y++) {
          for (let x = 0; x < this.map.width; x++) {
            const k = key(x, y);
            if (attack.has(k)) continue;
            const tile = { x, y };
            if (skill.target === 'self' ? withinRange(dist(from, tile), range) && dist(from, tile) > 0 : this.inReach(u, skill, tile, from)) attack.set(k, tile);
          }
        }
      }
    }
    return { move, attack: [...attack.values()], skill, range };
  }

  pathTo(reach: Map<string, ReachInfo>, dest: Point): Point[] {
    const path: Point[] = [];
    const transit = this.transitOf.get(reach);
    const info = (k: string) => reach.get(k) ?? transit?.get(k);
    let k: string | null = key(dest.x, dest.y);
    while (k && info(k) && info(k)!.prev !== null) {
      const [x, y] = k.split(',').map(Number);
      path.unshift({ x, y });
      k = info(k)?.prev ?? null;
    }
    return path;
  }

  /** Tiles where enemy overwatch `u` knows about would fire at it if it stepped there (none while it's Stealthed). */
  watchedTiles(u: Unit): Set<string> {
    const out = new Set<string>();
    if (this.isStealthed(u)) return out;
    for (const w of this.living()) if (w.team !== u.team && w.overwatch && !this.hiddenFrom(u, w)) for (const k of w.overwatch.tiles) out.add(k);
    return out;
  }

  /**
   * The path a move to `dest` takes: the cheapest one, or with `avoidWatch` one around every enemy overwatch arc
   * when there's such a path within the unit's Movement (the cheapest one otherwise). `reach` and `safe` can be
   * passed in when already worked out (reachable(u), and reachable(u, watchedTiles(u))).
   */
  routeTo(u: Unit, dest: Point, avoidWatch = false, reach = this.reachable(u), safe?: Map<string, ReachInfo>): Point[] {
    if (dest.x === u.x && dest.y === u.y) return [];
    if (avoidWatch) {
      const around = safe ?? this.safeReach(u);
      if (around?.has(key(dest.x, dest.y))) return this.pathTo(around, dest);
    }
    return this.pathTo(reach, dest);
  }

  /** Where `u` can get to without stepping into enemy overwatch; null when nothing is watched. */
  safeReach(u: Unit): Map<string, ReachInfo> | null {
    const watched = this.watchedTiles(u);
    return watched.size ? this.reachable(u, watched) : null;
  }

  /**
   * Walk to `dest` with the movement AP. Enemy overwatch can shoot (and an interrupting watch can stop) the unit on
   * the way. `avoidWatch`: go around enemy overwatch arcs when that's possible (see routeTo).
   */
  move(u: Unit, dest: Point, avoidWatch = false): MoveResult {
    if (!this.canMove(u)) throw new Error(`${u.character.name} can't move now`);
    return this.stride(u, dest, avoidWatch, 1, 'Move');
  }

  /** Dash: once the movement AP is spent, move again for DASH_AP. Everything else goes as for a move. */
  dash(u: Unit, dest: Point, avoidWatch = false): MoveResult {
    if (!this.canDash(u)) throw new Error(`${u.character.name} can't dash now`);
    if (dest.x === u.x && dest.y === u.y) throw new Error('Destination not reachable');
    return this.stride(u, dest, avoidWatch, DASH_AP, SKILLS.dash.name);
  }

  private stride(u: Unit, dest: Point, avoidWatch: boolean, ap: number, name: string): MoveResult {
    const reach = this.reachable(u);
    if (!reach.has(key(dest.x, dest.y))) throw new Error('Destination not reachable');
    const before = u.ap;
    const again = u.walked;
    u.moved = true;
    u.walked = true;
    u.ap -= ap;
    u.walkAp = (again ? u.walkAp ?? 0 : 0) + ap;
    this.lockTeammates(u);
    // What the side could see before, to tell what the move reveals (fog of war).
    const sightBefore = this.rules.vision.enabled ? new Set(this.visibleTiles(u.team)) : null;
    const foesBefore = sightBefore ? new Set(this.spottedFoes(u.team)) : null;
    // Shocked: the move may fail. The AP is spent and it can't be undone (no rerolling).
    const fail = this.shockFail(u, name);
    if (fail) {
      u.walked = again;
      u.locked = true;
      u.bonusMove = false;
      return { path: [], triggers: [{ index: -1, events: [fail, ...this.bonusMoveCheck(u, before)] }], interrupted: false };
    }
    const flowBefore = again ? u.flowBefore : u.flow;
    const route = this.routeTo(u, dest, avoidWatch, reach);
    u.bonusMove = false; // spent (the route above was worked out with its share of the Movement)
    const lean = this.leanReveals(u, route);
    const result = this.walk(u, route);
    u.flowBefore = flowBefore;
    if (lean.length) result.triggers.unshift({ index: 0, events: lean });
    // A move that spots an enemy, or brings more than UNDO_REVEAL_TILES new tiles into sight, can't be taken back:
    // otherwise it would be free scouting.
    if (sightBefore && foesBefore) {
      const newTiles = [...this.visibleTiles(u.team)].filter((k) => !sightBefore.has(k)).length;
      const spotted = this.spottedFoes(u.team).some((f) => !foesBefore.has(f));
      u.undoBlock = spotted ? 'spotted' : newTiles > UNDO_REVEAL_TILES ? 'scouted' : again ? u.undoBlock : undefined;
      if (u.undoBlock) u.locked = true;
    }
    const bonus = this.bonusMoveCheck(u, before);
    if (bonus.length) result.triggers.push({ index: result.path.length - 1, events: bonus });
    this.updateSightings();
    return result;
  }

  /** Shocked: roll for `u`'s move or skill (`name`) to fail. The fail event if it does, else null. */
  private shockFail(u: Unit, name: string): BattleEvent | null {
    const shock = u.statuses.find((s) => STATUSES[s.id]?.failChance);
    if (!shock || this.rng() >= STATUSES[shock.id].failChance!) return null;
    return { type: 'fail', target: u.uid, name, status: shock.name };
  }

  /** Enemies `team` can see right now (not Stealthed ones). */
  private spottedFoes(team: Team): Unit[] {
    return this.living().filter((f) => f.team !== team && this.canSee(team, f) && !this.isStealthed(f));
  }

  /**
   * Spend a skill's AP (`ap`: its cost worked out before it was used, see apCost), mana and cooldown, and use up
   * what lowered the cost (a free basic attack doesn't start the cooldown). Using a skill can't be undone.
   */
  private payFor(u: Unit, skillId: string, noMana = false, ap: ApCost = this.apCost(u, this.def(u, skillId)), noCooldown = false, noUse = false): BattleEvent[] {
    const skill = this.def(u, skillId);
    const before = u.ap;
    this.spendAp(u, skill, ap);
    if (!noMana) u.mp -= this.skillMana(u, skill);
    if (skill.loaded) u.empty = [...(u.empty ?? []), skillId];
    if (skill.throwsOffhand) u.thrown = true;
    if (skill.uses !== undefined && !noUse) u.used[skillId] = (u.used[skillId] ?? 0) + 1;
    const free = ap === 0 && skill.ap !== 0 ? this.statusWith(u, 'freeBasicAttacks') : undefined;
    const quick = ap === 1 && skill.ap > 1 ? this.statusWith(u, 'quickCast') : undefined;
    if (free) {
      free.stacks -= 1;
      if (STATUSES[free.id]?.freeAttackFalloff) u.freeAttacksUsed = (u.freeAttacksUsed ?? 0) + 1;
      // (A basic attack after the free ones dashes too, this turn.)
      if (STATUSES[free.id]?.basicDash) u.basicDash = STATUSES[free.id].basicDash;
    }
    if (free || quick) u.statuses = u.statuses.filter((s) => s !== quick && s.stacks > 0);
    // Cooldown N counts from the current turn: the counter ticks at the start of each of
    // the unit's turns, so 1 = not again this turn, usable next turn.
    else if (skill.cooldown > 0 && !noCooldown) u.cooldowns[skillId] = skill.cooldown;
    if (quick && skill.cooldown > 0) u.cooldowns[skillId] = skill.cooldown;
    u.locked = true;
    this.lockTeammates(u);
    // Hit and Run: an attack (2 AP or more at once, or the last AP; not a reaction like Overwatch) gives a free move.
    return skill.cone ? [] : this.bonusMoveCheck(u, before);
  }

  /**
   * Hit and Run: `u` just spent AP (it had `before`). If that was 2 or more at once, or its last, and it has a bonusMove
   * status, the status is used up and the unit gets one free movement action: an AP on top of what it has left, usable only to
   * walk (engaged: only around its opponent, see Circling) or for a Movement, Leap or Teleport skill.
   */
  private bonusMoveCheck(u: Unit, before: number): BattleEvent[] {
    const spent = before - u.ap;
    if (!u.alive || spent <= 0 || (spent < 2 && u.ap > 0) || u.bonusMove) return [];
    const st = u.statuses.find((x) => STATUSES[x.id]?.bonusMove);
    if (!st) return [];
    u.statuses = u.statuses.filter((x) => x !== st);
    u.bonusMove = true;
    u.bonusMoveShare = STATUSES[st.id].bonusMoveShare;
    u.ap += 1;
    u.moved = false;
    u.walked = false;
    u.locked = true;
    return [{ type: 'bonusMove', target: u.uid }];
  }

  /**
   * `u` did something (moved, used a skill, broke away): its teammates can no longer undo their moves this turn.
   * Otherwise undoing would be free movement: step aside to let an ally through, or out of an ally's area attack, then step back.
   */
  private lockTeammates(u: Unit): void {
    // Only moves already made are locked in; a teammate that hasn't moved yet can still undo its own move later.
    for (const o of this.units) if (o !== u && o.team === u.team && o.walked) o.locked = true;
  }

  private walk(u: Unit, full: Point[]): MoveResult {
    if (full.length) {
      u.overwatch = null; // it was watching from where it stood
      this.onTheMove(u);
    }
    const result: MoveResult = { path: [], triggers: [], interrupted: false };
    for (const step of full) {
      const before = { x: u.x, y: u.y };
      // Walking into an enemy it didn't know about: stop short, and the hidden unit is found (loses Stealth).
      const hidden = this.unitAt(step.x, step.y);
      const last = step === full[full.length - 1];
      // Flying or incorporeal units pass over the units they know are there.
      if (hidden && !last && this.movementRules(u).through && !(hidden.team !== u.team && this.hiddenFrom(u, hidden))) {
        u.x = step.x;
        u.y = step.y;
        result.path.push(step);
        continue;
      }
      if (hidden && hidden.team !== u.team) {
        hidden.statuses = hidden.statuses.filter((st) => !STATUSES[st.id]?.stealth);
        result.triggers.push({ index: result.path.length - 1, events: [{ type: 'bump', source: u.uid, target: hidden.uid }] });
        result.interrupted = true;
        u.locked = true;
        break;
      }
      u.x = step.x;
      u.y = step.y;
      result.path.push(step);
      // A bundle on the way is picked up, without stopping (and the move can't be undone after).
      if (u.team === 'player' && this.bundles.delete(key(step.x, step.y))) {
        this.collected += 1;
        u.locked = true;
        (result.pickups ??= []).push(result.path.length - 1);
      }
      // A calm enemy that sees the mover on the way is alerted there and then (and the move can't be undone).
      if (u.team === 'player') {
        const alerts = this.alertOnSight([u]);
        if (alerts.length) {
          result.triggers.push({ index: result.path.length - 1, events: alerts });
          u.locked = true;
        }
      }
      // Zones hit on every tile entered.
      const caught = this.zoneHits(u, step, 1);
      if (caught.length) {
        const same = result.triggers.find((t) => t.index === result.path.length - 1);
        if (same) same.events.push(...caught);
        else result.triggers.push({ index: result.path.length - 1, events: caught });
        u.locked = true;
        if (!u.alive) {
          u.acted = true;
          break;
        }
      }
      const { events, interrupted } = this.triggerOverwatch(u, result.path.length);
      events.push(...this.keepAway(u, before));
      if (events.length) {
        const same = result.triggers.find((t) => t.index === result.path.length - 1);
        if (same) same.events.push(...events);
        else result.triggers.push({ index: result.path.length - 1, events });
        u.locked = true;
      }
      if (!u.alive) {
        u.acted = true;
        break;
      }
      if (interrupted || this.isFrozen(u)) {
        result.interrupted = true;
        break;
      }
    }
    return result;
  }

  /**
   * Keep Away: `mover` came from `from` by itself, and each enemy with the passive that it's next to now but wasn't then
   * takes a free swing at it: once a turn, at whoever comes first, and not while engaged with someone.
   */
  private keepAway(mover: Unit, from: Point): BattleEvent[] {
    const events: BattleEvent[] = [];
    for (const w of this.living()) {
      if (!mover.alive) break;
      if (w.team === mover.team || w.keptAway || w.engagedWith || w.weaponDisabled || dist(w, from) <= 1.5 + EPS || dist(w, mover) > 1.5 + EPS) continue;
      const sk = this.passives(w).find((x) => x.stepAttack);
      if (!sk || this.hiddenFrom(w, mover)) continue;
      w.keptAway = true;
      events.push({ type: 'counter', source: w.uid, target: mover.uid, name: sk.name }, ...this.freeBasic(w, mover, 'counter', sk.stepAttack!));
    }
    return events;
  }

  private triggerOverwatch(mover: Unit, tiles = 0): { events: BattleEvent[]; interrupted: boolean } {
    const events: BattleEvent[] = [];
    let interrupted = false;
    for (const w of this.living()) {
      if (w.team === mover.team || !w.overwatch || !mover.alive) continue;
      // A watch only fires on what its side can see (not Stealthed units, not units in fog of war).
      if (!w.overwatch.tiles.has(key(mover.x, mover.y)) || this.hiddenFrom(w, mover)) continue;
      if (w.overwatch.los && !this.clearLine(w, mover, w.overwatch.los, w)) continue;
      const ow = w.overwatch;
      w.overwatch = null;
      for (const part of watchHits(ow, tiles)) {
        if (!mover.alive) break;
        events.push(...this.dealHit(w, mover, part, 'overwatch', ow.how));
      }
      if (ow.weapon) events.push(...this.weaponProcs(w, mover, 'overwatch', ow.how, swingModifier(ow.hits)));
      events.push(...this.markHit(w, mover));
      if (ow.interrupt) interrupted = true;
      // Set Spear: the charge is stopped on the spear and thrown back.
      if (ow.knockback && mover.alive) {
        events.push(...this.pushUnit(mover, dirTo(w, mover), ow.knockback, w));
        interrupted = true;
      }
    }
    return { events, interrupted };
  }

  /**
   * Only a regular move with nothing else done since (no skill, no overwatch shot) can be taken back, and only
   * until a teammate does something (see lockTeammates).
   */
  canUndoMove(u: Unit): boolean {
    const occupant = this.unitAt(u.startPos.x, u.startPos.y);
    return u.alive && u.walked && !u.acted && !u.locked && this.undosLeft[u.team] > 0 && (!occupant || occupant === u);
  }

  /** Why the unit's move can't be undone right now (for the UI), or null if it can (or there's no move to undo). */
  undoBlockReason(u: Unit): string | null {
    if (!u.walked || u.acted || this.canUndoMove(u)) return null;
    if (u.undoBlock === 'spotted') return 'This move spotted an enemy.';
    if (u.undoBlock === 'scouted') return `This move revealed more than ${UNDO_REVEAL_TILES} new tiles.`;
    if (this.undosLeft[u.team] <= 0) return `No undos left this battle (${UNDO_LIMIT} per battle).`;
    return 'Something has happened since (an action, an attack on the way, or another unit moved).';
  }

  undoMove(u: Unit): void {
    if (!this.canUndoMove(u)) throw new Error("Can't undo that move");
    u.x = u.startPos.x;
    u.y = u.startPos.y;
    u.moved = false;
    u.walked = false;
    u.ap += u.walkAp ?? 1;
    u.walkAp = undefined;
    u.undoBlock = undefined;
    u.flow = u.flowBefore;
    this.undosLeft[u.team] -= 1;
  }

  /** End this unit's turn, giving up any AP left. */
  wait(u: Unit): void {
    if (!this.canAct(u)) throw new Error(`${u.character.name}'s turn is already over`);
    u.ap = 0;
    u.acted = true;
  }

  // ---- targeting ------------------------------------------------------------------

  private inMap(p: Point): boolean {
    return inBounds(this.map, p.x, p.y);
  }

  /** Can `caster`, standing on `from`, aim `skill` at `tile`? */
  canTarget(caster: Unit, skill: SkillDef, tile: Point, from: Point = caster): boolean {
    return this.inReach(caster, skill, tile, from) && !this.engagementBlock(caster, skill, tile, from);
  }

  /**
   * Why a single-target skill can't be aimed at `tile` even though it's in reach: nobody there (or only a
   * Stealthed enemy), or a support skill aimed at the other side. Null when the target is fine.
   * Kept out of canTarget so the range box still shows every tile in reach.
   */
  targetError(caster: Unit, skill: SkillDef, tile: Point, from: Point = caster): string | null {
    skill = this.skillFor(caster, skill);
    if (skill.target !== 'unit') return null;
    if (skill.stabilize) return this.targetsOf(caster, skill, tile, from).length ? null : 'Nobody is bleeding out there.';
    const t = this.occupantFrom(caster, from, tile);
    // Nobody there, but maybe something it can set on fire, freeze or break.
    if (!t || this.hiddenFrom(caster, t)) return !skill.charge && this.groundPreview(caster, skill, tile, from).length ? null : `${skill.name} needs a unit to target.`;
    if (skill.affects === 'ally' && t.team !== caster.team) return `${skill.name} only works on your own side.`;
    // Taunted (Challenge): attacks go to the one who challenged it, while it can be reached with this skill.
    const taunter = this.taunter(caster);
    if (taunter && t !== taunter && t.team !== caster.team && this.isHostile(skill) && this.inReach(caster, skill, taunter, from) && !this.hiddenFrom(caster, taunter)) {
      return `Taunted: ${caster.character.name} must attack ${taunter.character.name}.`;
    }
    return null;
  }

  /** The living enemy that Taunted `u` (Challenge), if it is. */
  taunter(u: Unit): Unit | undefined {
    const st = u.statuses.find((x) => STATUSES[x.id]?.taunt && x.source);
    if (!st) return undefined;
    const t = this.units.find((x) => x.uid === st.source);
    return t && t.alive ? t : undefined;
  }

  /** In reach and a valid target: what the player can click and the AI can pick. */
  canAim(caster: Unit, skill: SkillDef, tile: Point, from: Point = caster): boolean {
    return this.canTarget(caster, skill, tile, from) && !this.targetError(caster, skill, tile, from);
  }

  /** Range / line / landing checks only (ignores engagement). */
  private inReach(caster: Unit, skill: SkillDef, tile: Point, from: Point): boolean {
    if (!this.inMap(tile)) return false;
    skill = this.skillFor(caster, skill);
    const d = dist(from, tile);
    const range = this.skillRange(caster, skill, from);
    const minRange = this.skillMinRange(caster, skill);
    switch (skill.target) {
      case 'self':
        return withinRange(d, skill.aoeRadius ?? 0);
      case 'line':
        // Aim at any tile in normal range; the attack travels in a straight line toward it.
        return d >= minRange - EPS && withinRange(d, range);
      case 'cone':
        return d >= 1 - EPS && withinRange(d, skill.cone?.radius ?? range);
      case 'move':
        // Dash: anywhere the unit could walk to right now.
        return (tile.x !== from.x || tile.y !== from.y) && this.reachable(caster).has(key(tile.x, tile.y));
      case 'emptyTile': {
        if (d < minRange - EPS || !withinRange(d, range)) return false;
        const occupant = this.occupantFrom(caster, from, tile);
        if (skill.step) return this.canStep(caster, from, tile);
        return passable(this.map, tile.x, tile.y) && !occupant;
      }
      case 'ground': {
        if (d < minRange - EPS || !withinRange(d, range)) return false;
        const los = this.skillLos(caster, skill);
        return !los || this.clearLine(from, tile, los, caster);
      }
      case 'unit': {
        if (d < minRange - EPS || !withinRange(d, range)) return false;
        const los = this.skillLos(caster, skill);
        if (los && !this.clearLine(from, tile, los, caster)) return false;
        if (skill.backstab && !this.behindTarget(caster, tile, from)) return false;
        if (skill.charge) return this.chargeDestination(caster, tile, from, skill) !== null;
        return true;
      }
      case 'passive':
        return false;
    }
  }

  /**
   * Sidestep: can `u` step from `from` onto `tile`, next to it? On foot, so not round the corner of something solid. Nor
   * onto anyone it knows is there; where it stands will do too while it has an opponent to slip away from.
   */
  private canStep(u: Unit, from: Point, tile: Point): boolean {
    if (tile.x === from.x && tile.y === from.y) return !!u.engagedWith;
    if (!passable(this.map, tile.x, tile.y) || Math.max(Math.abs(tile.x - from.x), Math.abs(tile.y - from.y)) !== 1) return false;
    const t = this.occupantFrom(u, from, tile);
    if (t && !this.hiddenFrom(u, t)) return false;
    return this.movementRules(u).light || tile.x === from.x || tile.y === from.y || !cornerInTheWay(this.map, from, tile);
  }

  /**
   * The 3 tiles behind `t`: on the side away from the unit it's engaged with (none if it isn't engaged). It turns with its
   * opponent, so that one never gets behind it, however it circles.
   * Facing the opponent, these are directly behind it and diagonally behind on each side.
   */
  behindTiles(t: Unit): Point[] {
    const opp = this.opponentOf(t);
    if (!opp) return [];
    const d = dirTo(opp, t);
    return DIRS8.filter((n) => n.x * d.x + n.y * d.y > 0).map((n) => ({ x: t.x + n.x, y: t.y + n.y }));
  }

  /** Backstab: is there an enemy on `tile` engaged with someone other than `caster`, with `from` one of the 3 tiles behind it? */
  behindTarget(caster: Unit, tile: Point, from: Point = caster): boolean {
    const t = this.occupantFrom(caster, from, tile);
    if (!t || t === caster || !t.engagedWith || t.engagedWith === caster.uid) return false;
    return this.behindTiles(t).some((p) => p.x === from.x && p.y === from.y);
  }

  /** The unit `skill` (Power Strike) also hits behind its target (see pierceTile). */
  pierceVictim(caster: Unit, skill: SkillDef, tile: Point, from: Point = caster): Unit | undefined {
    if (!skill.pierce) return undefined;
    const behind = this.pierceTile(caster, tile, from);
    const t = behind && this.occupantFrom(caster, from, behind);
    return t && t !== caster ? t : undefined;
  }

  /**
   * The tile behind `tile` as struck from `from`: of the target's 8 neighbours on the map that aren't blocked (rock,
   * wall), the one that best carries on the line from `from` through the target (at most 45° off it). Straight behind
   * when there is such a tile; otherwise (a reach weapon striking at an angle, or rock or the map's edge straight
   * behind) the nearest direction to it, and between two equally good ones the one with a unit in it (an enemy first).
   */
  pierceTile(caster: Unit, tile: Point, from: Point = caster): Point | undefined {
    const vx = tile.x - from.x;
    const vy = tile.y - from.y;
    const len = Math.hypot(vx, vy);
    if (!len) return undefined;
    let best: { p: Point; off: number; rank: number } | undefined;
    for (const d of DIRS8) {
      const p = { x: tile.x + d.x, y: tile.y + d.y };
      if (!passable(this.map, p.x, p.y)) continue;
      const cos = (vx * d.x + vy * d.y) / (len * Math.hypot(d.x, d.y));
      const off = Math.acos(Math.max(-1, Math.min(1, cos)));
      if (off > Math.PI / 4 + EPS) continue;
      const u = this.occupantFrom(caster, from, p);
      const seen = u && u !== caster && !this.hiddenFrom(caster, u) ? u : undefined;
      const rank = !seen ? 0 : seen.team !== caster.team ? 2 : 1;
      if (!best || off < best.off - EPS || (Math.abs(off - best.off) <= EPS && rank > best.rank)) best = { p, off, rank };
    }
    return best?.p;
  }

  /**
   * Is the line from `a` to `b` clear under `rule`? Line of sight: no rock in between.
   * Line of fire: additionally no unit in between (`ignore` = the shooter itself).
   */
  clearLine(a: Point, b: Point, rule: LosRule, ignore?: Unit): boolean {
    if (rule === 'sight') return hasLineOfSight(this.map, a, b);
    return hasLineOfSight(this.map, a, b, (p) => {
      const u = this.unitAt(p.x, p.y);
      return !!u && u !== ignore;
    });
  }

  /** Tiles within the skill's distance that are ruled out only by a blocked line (shown greyed out). */
  blockedTiles(caster: Unit, skill: SkillDef, from: Point = caster): Point[] {
    const los = this.skillLos(caster, skill);
    if (!los || skill.target !== 'unit') return [];
    const range = this.skillRange(caster, skill, from);
    const minRange = this.skillMinRange(caster, skill);
    const out: Point[] = [];
    for (let y = 0; y < this.map.height; y++) {
      for (let x = 0; x < this.map.width; x++) {
        const d = dist(from, { x, y });
        if (d < minRange - EPS || !withinRange(d, range)) continue;
        if (!this.clearLine(from, { x, y }, los, caster)) out.push({ x, y });
      }
    }
    return out;
  }

  /** Every tile the skill could be aimed at — the "attack box" shown in the UI. */
  rangeTiles(caster: Unit, skill: SkillDef, from: Point = caster): Point[] {
    if (skill.target === 'move') {
      // Dash: every tile the unit can walk to (one search, not one per tile).
      return [...this.reachable(caster).keys()].map((k) => {
        const [x, y] = k.split(',').map(Number);
        return { x, y };
      }).filter((p) => p.x !== from.x || p.y !== from.y);
    }
    const out: Point[] = [];
    for (let y = 0; y < this.map.height; y++) {
      for (let x = 0; x < this.map.width; x++) {
        if (this.canTarget(caster, skill, { x, y }, from)) out.push({ x, y });
      }
    }
    return out;
  }

  /** Tiles the skill would cover if aimed at `tile` (for previews). */
  areaTiles(caster: Unit, skill: SkillDef, tile: Point, from: Point = caster): Point[] {
    skill = this.skillFor(caster, skill);
    switch (skill.target) {
      case 'self': {
        const r = skill.aoeRadius ?? 0;
        if (r <= 0) return [{ x: from.x, y: from.y }];
        const out: Point[] = [];
        for (let y = 0; y < this.map.height; y++) {
          for (let x = 0; x < this.map.width; x++) {
            const d = dist(from, { x, y });
            if (d > 0 && withinRange(d, r)) out.push({ x, y });
          }
        }
        return out;
      }
      case 'line': {
        // The straight path from the user to the aimed tile, nearest first (Impale: as long as it always is).
        const k = (skill.lineLength ?? 0) / Math.max(1, Math.abs(tile.x - from.x), Math.abs(tile.y - from.y));
        const end = k ? { x: from.x + Math.round((tile.x - from.x) * k), y: from.y + Math.round((tile.y - from.y) * k) } : tile;
        return [...tilesBetween(from, end), end].filter((p) => this.inMap(p));
      }
      case 'cone':
        return this.watchTiles(caster, skill, tile, from);
      case 'ground':
        return skill.zone ? this.zoneOf(skill, tile)!.tiles : skill.aoeRadius ? this.circleTiles(tile, skill.aoeRadius) : this.shapeTiles(tile);
      case 'emptyTile': {
        if (!skill.aoeRadius) return [tile];
        const out: Point[] = [];
        const R = Math.ceil(skill.aoeRadius);
        for (let y = tile.y - R; y <= tile.y + R; y++) {
          for (let x = tile.x - R; x <= tile.x + R; x++) if (this.inMap({ x, y }) && withinRange(dist(tile, { x, y }), skill.aoeRadius)) out.push({ x, y });
        }
        return out;
      }
      default:
        return [tile];
    }
  }

  /** Tiles within `r` of `center` (Volley, Death Wave), inside the map. */
  circleTiles(center: Point, r: number): Point[] {
    const out: Point[] = [];
    const R = Math.ceil(r);
    for (let y = center.y - R; y <= center.y + R; y++) {
      for (let x = center.x - R; x <= center.x + R; x++) if (this.inMap({ x, y }) && withinRange(dist(center, { x, y }), r)) out.push({ x, y });
    }
    return out;
  }

  /** A 'cross' (Smite, Draft): the tile and its 4 neighbours, inside the map. */
  shapeTiles(center: Point): Point[] {
    return [center, ...DIRS.map((d) => ({ x: center.x + d.x, y: center.y + d.y }))].filter((p) => this.inMap(p));
  }

  /** The tiles a cone aimed at `tile` covers: the arc as far as it reaches and, for Overwatch, the 8 around its user. */
  private watchTiles(u: Unit, skill: SkillDef, tile: Point, from: Point = u): Point[] {
    const arc = coneTiles(this.map, from, tile, skill.cone!.angle, this.coneRadius(u, skill, from));
    if (!skill.cone!.around) return arc;
    const ring = DIRS8.map((d) => ({ x: from.x + d.x, y: from.y + d.y })).filter((p) => this.inMap(p));
    return [...ring, ...arc.filter((p) => Math.max(Math.abs(p.x - from.x), Math.abs(p.y - from.y)) > 1)];
  }

  /** A watch that reaches no further than the 8 tiles it covers anyway (Overwatch with a sword): there's nothing to aim. */
  watchesAllAround(u: Unit, skill: SkillDef): boolean {
    return !!skill.cone?.around && this.coneRadius(u, skill) < 2;
  }

  /** A cone's reach: its own radius, or the skill's range (a 'weapon' cone reaches as far as the weapon). */
  coneRadius(u: Unit, skill: SkillDef, from: Point = u): number {
    return skill.cone?.radius ?? this.skillRange(u, skill, from);
  }

  /** Who stands on `p` if `caster` were standing on `from` instead of its real tile. */
  private occupantFrom(caster: Unit, from: Point, p: Point): Unit | undefined {
    if (p.x === from.x && p.y === from.y) return caster;
    const u = this.unitAt(p.x, p.y);
    return u === caster ? undefined : u;
  }

  /** Stealthed units can't be targeted directly by the other team (see the Stealthed status). Revealed units can't be Stealthed. */
  isStealthed(u: Unit): boolean {
    return u.statuses.some((s) => STATUSES[s.id]?.stealth) && !this.isRevealed(u);
  }

  /** Revealed (Revelation): seen through fog of war and can't be Stealthed. */
  isRevealed(u: Unit): boolean {
    return u.statuses.some((s) => STATUSES[s.id]?.reveals);
  }

  /** Is `t` hidden from `caster`'s side: an enemy that is Stealthed, or out of its side's sight (fog of war)? */
  hiddenFrom(caster: Unit, t: Unit): boolean {
    return t.team !== caster.team && (this.isStealthed(t) || !this.canSee(caster.team, t));
  }

  private matches(caster: Unit, skill: SkillDef, t: Unit): boolean {
    // 'any' = friend or foe. Single-target skills may also be used on yourself; area skills never hit you.
    if (skill.affects === 'any') return t !== caster || skill.target === 'unit';
    return skill.affects === 'enemy' ? t.team !== caster.team : t.team === caster.team;
  }

  /** An attack aimed straight at a unit hits it, even an ally (the player confirms first). */
  private aimedHit(caster: Unit, skill: SkillDef, t: Unit): boolean {
    return t !== caster && skill.affects === 'enemy' && this.isAttack(skill);
  }

  /** Units the skill would affect if aimed at `tile`. */
  targetsOf(caster: Unit, skill: SkillDef, tile: Point, from: Point = caster): Unit[] {
    skill = this.skillFor(caster, skill);
    switch (skill.target) {
      case 'emptyTile':
        // Heroic Leap: everyone around where it lands (hidden units too, like other area attacks).
        if (!skill.aoeRadius) return [];
        return this.living().filter((t) => t !== caster && this.matches(caster, skill, t) && withinRange(dist(tile, t), skill.aoeRadius!));
      case 'cone': {
        // Fire Breath: everyone in the cone (hidden units too, like other area attacks). Overwatch hits nobody now.
        if (!skill.cone?.attack) return [];
        const area = new Set(this.areaTiles(caster, skill, tile, from).map((p) => key(p.x, p.y)));
        return this.living().filter((t) => t !== caster && area.has(key(t.x, t.y)) && this.matches(caster, skill, t));
      }
      case 'move':
      case 'passive':
        return [];
      case 'ground': {
        if (skill.zone) return [];
        // A shape (Smite's cross) or a radius (Volley) hits every matching unit on its tiles, hidden ones included.
        const area = new Set(this.areaTiles(caster, skill, tile, from).map((p) => key(p.x, p.y)));
        return this.living().filter((t) => {
          const pos = t === caster ? from : t;
          return area.has(key(pos.x, pos.y)) && this.matches(caster, skill, t);
        });
      }
      case 'self': {
        if (!skill.aoeRadius) return [caster];
        return this.living().filter((t) => {
          const pos = t === caster ? from : t;
          return this.matches(caster, skill, t) && withinRange(dist(from, pos), skill.aoeRadius!);
        });
      }
      case 'line': {
        const all: Unit[] = [];
        for (const p of this.areaTiles(caster, skill, tile, from)) {
          if (TERRAIN[this.map.tiles[p.y][p.x]].blocksSight) break;
          const t = this.occupantFrom(caster, from, p);
          // Keening: every unit on the line it affects, seen or not.
          if (skill.pierceLine) {
            if (t && t !== caster && this.matches(caster, skill, t)) all.push(t);
            continue;
          }
          if (t && this.hiddenFrom(caster, t)) continue;
          // Passes allies in the way; hits one only if it's the unit aimed at.
          const aimed = p.x === tile.x && p.y === tile.y;
          if (t && (this.matches(caster, skill, t) || (aimed && this.aimedHit(caster, skill, t)))) return [t];
        }
        return all;
      }
      case 'unit': {
        // Stabilize: the fallen don't hold their tile, so someone may be standing over them.
        if (skill.stabilize) return this.fallenAt(tile).filter((x) => x.team === caster.team && x.down!.state === 'bleeding').slice(0, 1);
        const t = this.occupantFrom(caster, from, tile);
        if (t && this.hiddenFrom(caster, t)) return [];
        // Engage (engaging without attacking) does nothing once either side is already engaged, except that it can
        // steal an enemy's engagement with someone else (stealEngagement).
        if (t && hasTag(skill, 'engage') && !skill.hits?.length && !skill.basicAttack && (caster.engagedWith || (t.engagedWith && !skill.stealEngagement))) return [];
        return t && (this.matches(caster, skill, t) || this.aimedHit(caster, skill, t)) ? [t] : [];
      }
    }
  }

  /**
   * The other enemies `skill` hits along with `targets` (Many Heads, Tail Spikes, Scatter): the nearest ones the user's
   * side can see, within its own range for them, or else ones it could be aimed at from `from` too.
   */
  extraTargets(caster: Unit, skill: SkillDef, targets: Unit[], from: Point = caster): Unit[] {
    const x = skill.extraTargets;
    if (!x) return [];
    const inRange = (t: Unit) => (x.range === undefined ? this.canTarget(caster, skill, t, from) : withinRange(dist(from, t), x.range));
    return this.living().filter((t) => t.team !== caster.team && !targets.includes(t) && !this.hiddenFrom(caster, t) && inRange(t))
      .sort((a, b) => dist(from, a) - dist(from, b)).slice(0, x.count);
  }

  /** How far a pull of up to `max` tiles takes whoever stands on `t`: until it's next to `u` (Hook, Luring Song). */
  pullTiles(u: Point, t: Point, max: number): number {
    const dir = dirTo(t, u);
    let n = 0;
    while (n < max && dist(u, { x: t.x + dir.x * n, y: t.y + dir.y * n }) > 1.5 + EPS) n++;
    return n;
  }

  /**
   * Where a Charge aimed at `tile` ends: next to the target (or on the tile itself
   * if it is empty), reachable in at most `range` steps (diagonals allowed; see runs). Null if impossible.
   */
  chargeDestination(caster: Unit, tile: Point, from: Point = caster, skill?: SkillDef): Point | null {
    const path = this.chargePath(caster, tile, from, skill);
    return path ? (path.length ? path[path.length - 1] : { x: from.x, y: from.y }) : null;
  }

  /**
   * The tiles a teleport strike (Flicker Strike) at the unit on `tile` may appear on, for the player to pick: the free
   * tiles around it, as seen from `from` (the user's own tile counts when it's one of them). Empty if nobody is there.
   */
  teleportLandings(caster: Unit, tile: Point, from: Point = caster): Point[] {
    const target = this.occupantFrom(caster, from, tile);
    if (!target || target === caster) return [];
    const free = (p: Point) => passable(this.map, p.x, p.y) && (!this.occupantFrom(caster, from, p) || (p.x === from.x && p.y === from.y));
    return DIRS8.map((d) => ({ x: tile.x + d.x, y: tile.y + d.y })).filter((p) => this.inMap(p) && free(p));
  }

  /**
   * The tiles a charge travels through to its destination (see chargeDestination), in order, without the start;
   * empty when the user is already next to the target. A teleport strike's path is just where it appears. Null if
   * the charge can't land anywhere.
   */
  chargePath(caster: Unit, tile: Point, from: Point = caster, skill?: SkillDef): Point[] | null {
    const chargeSkill = skill ?? Object.values(SKILLS).find((x) => x.charge);
    if (!chargeSkill) return null;
    const target = this.occupantFrom(caster, from, tile);
    if (target === caster) return null;
    const free = (p: Point) => passable(this.map, p.x, p.y) && (!this.occupantFrom(caster, from, p) || (p.x === from.x && p.y === from.y));
    let goals: Point[];
    if (target) {
      if (dist(from, tile) <= 1.5 + EPS) return [];
      goals = DIRS8.map((d) => ({ x: tile.x + d.x, y: tile.y + d.y })).filter((p) => this.inMap(p) && free(p));
    } else {
      // A teleport strike needs someone to appear next to; a dash can just run to the tile.
      goals = free(tile) && !chargeSkill.teleport ? [tile] : [];
    }
    if (goals.length === 0) return null;
    // Teleport strike (Flicker Strike): appear on the free tile next to the target closest to you.
    if (chargeSkill.teleport) return [goals.reduce((a, b) => (dist(from, b) < dist(from, a) - EPS ? b : a))];
    // Leap (Pounce): fly straight to the closest free tile next to the target within range, over anything in the way.
    if (hasTag(chargeSkill, 'leap')) {
      const range = this.skillRange(caster, chargeSkill);
      const inRange = goals.filter((g) => withinRange(dist(from, g), range));
      if (!inRange.length) return null;
      const goal = inRange.reduce((a, b) => (dist(from, b) < dist(from, a) - EPS ? b : a));
      return [...tilesBetween(from, goal).filter((p) => this.inMap(p)), goal];
    }
    const goalKeys = new Set(goals.map((p) => key(p.x, p.y)));
    // (An empty tile is where a target would stand, one step past the end of a dash.)
    const maxSteps = chargeSkill.dash === undefined ? Math.floor(this.skillRange(caster, chargeSkill)) : chargeSkill.dash + (target ? 0 : 1);
    // Units block a dash, except those the user doesn't know are there.
    const run = this.runs(caster, from, maxSteps, chargeForce(chargeSkill), (n) => {
      const occ = this.occupantFrom(caster, from, n);
      return !occ || occ === caster || (occ.team !== caster.team && this.hiddenFrom(caster, occ));
    }, goalKeys);
    // The goal in the fewest steps (the first of those found that way).
    let best: Point | null = null;
    for (const [k, info] of run) {
      if (goalKeys.has(k) && (info.prev || target) && info.steps < (best ? run.get(key(best.x, best.y))!.steps : Infinity)) {
        const [x, y] = k.split(',').map(Number);
        best = { x, y };
      }
    }
    if (!best) return null;
    const path: Point[] = [];
    for (let p: Point | null = best; p && (p.x !== from.x || p.y !== from.y); p = run.get(key(p.x, p.y))!.prev) path.unshift(p);
    return path;
  }

  // ---- resist ------------------------------------------------------------------------

  /**
   * Chance (0-100, whole number) that `t` shrugs off a debuff, put on it by `source` if given (a Hedge Witch's ignore
   * part of its Resist; `known`: only if the party knows about the trait, for what the screen shows).
   */
  resistChance(t: Unit, source?: Unit, known = false): number {
    const chance = resistChance(penetrate(this.stat(t, 'resist'), this.resistPenOf(source, t, known) * 100, 0), this.rules.defenseScale);
    return Math.round((this.rollsAgain(source, t) ? chance * chance : chance) * 100);
  }

  /** Afflictor: does a debuff `source` puts on `t`, an enemy, get a second roll when it fails? */
  private rollsAgain(source: Unit | undefined, t: Unit): boolean {
    return !!source && source.team !== t.team && this.passiveFlag(source, 'rerollStatus');
  }

  /**
   * Hedge Witch: the share of `t`'s Resist that `source`'s statuses ignore (0 without the trait). It works like
   * percentage penetration on Armor: it lowers the Resist stat before the curve turns it into a chance.
   */
  private resistPenOf(source: Unit | undefined, t: Unit, known = false): number {
    if (!source || source.team === t.team) return 0;
    const trait = traitValueOf(known ? asKnown(source.character) : source.character, 'resistPen')?.value ?? 0;
    return 1 - (1 - trait) * (1 - this.focusedPen(source));
  }

  // ---- vision (fog of war; stats.json "vision".enabled) --------------------------------

  /** Tiles `team` can currently see: within some living member's Vision, in line of sight. Everything while vision is off. */
  visibleTiles(team: Team): Set<string> {
    const steady = this.steadySight?.[team];
    if (steady) return steady;
    const tiles = this.lookAround(team);
    if (this.steadySight) this.steadySight[team] = tiles;
    return tiles;
  }

  /** What each team sees while nothing moves, once asked (see whileStill). */
  private steadySight: Partial<Record<Team, Set<string>>> | null = null;

  /** Run `fn`, in which nobody moves or falls: what each side sees is worked out once (the AI weighing its options). */
  whileStill<T>(fn: () => T): T {
    const before = this.steadySight;
    this.steadySight = {};
    try {
      return fn();
    } finally {
      this.steadySight = before;
    }
  }

  private lookAround(team: Team): Set<string> {
    const viewers = this.living(team);
    const enabled = this.rules.vision.enabled;
    // Worked out again only when the team's units move (or their Vision changes); everything else reads the cache.
    // A unit always sees the foe it's engaged with, whatever stands between them.
    const engaged = enabled ? viewers.map((v) => (v.engagedWith ? this.units.find((f) => f.uid === v.engagedWith) : undefined))
      .filter((f): f is Unit => !!f && f.alive) : [];
    const sightKey = enabled
      ? viewers.map((v) => `${v.x},${v.y},${this.stat(v, 'vision')}`).join('|') + '/' + engaged.map((f) => `${f.x},${f.y}`).join('|')
      + `/${this.groundVersion}` : 'all';
    const cached = this.sight[team];
    if (cached && cached.key === sightKey) return cached.tiles;
    const seen = new Set<string>();
    if (!enabled) {
      for (let y = 0; y < this.map.height; y++) for (let x = 0; x < this.map.width; x++) seen.add(key(x, y));
    } else {
      for (const v of viewers) {
        const r = this.stat(v, 'vision');
        const R = Math.ceil(r);
        for (let y = Math.max(0, v.y - R); y <= Math.min(this.map.height - 1, v.y + R); y++) {
          for (let x = Math.max(0, v.x - R); x <= Math.min(this.map.width - 1, v.x + R); x++) {
            const k = key(x, y);
            if (seen.has(k)) continue;
            const p = { x, y };
            if (withinRange(dist(v, p), r) && hasLineOfSight(this.map, v, p)) seen.add(k);
          }
        }
      }
      for (const f of engaged) seen.add(key(f.x, f.y));
    }
    this.sight[team] = { key: sightKey, tiles: seen };
    return seen;
  }

  /** Can `team` see `u`? Own units are always visible, and so are Revealed ones. */
  canSee(team: Team, u: Unit): boolean {
    return u.team === team || !this.rules.vision.enabled || this.isRevealed(u) || this.visibleTiles(team).has(key(u.x, u.y));
  }

  /** Explore: the tiles Map Area would add to the map from where `u` stands (or is supposed to: see asIfAt): those it sees itself that count and aren't on it yet. */
  newToMap(u: Unit): string[] {
    if (!this.mappable.size) return [];
    const r = this.stat(u, 'vision');
    const R = Math.ceil(r);
    const at = this.placeOf(u);
    const out: string[] = [];
    for (let y = Math.max(0, at.y - R); y <= Math.min(this.map.height - 1, at.y + R); y++) {
      for (let x = Math.max(0, at.x - R); x <= Math.min(this.map.width - 1, at.x + R); x++) {
        const k = key(x, y);
        if (this.mappable.has(k) && !this.mapped.has(k) && withinRange(dist(at, { x, y }), r) && hasLineOfSight(this.map, at, { x, y })) out.push(k);
      }
    }
    return out;
  }

  /**
   * Update each team's memory of where its enemies are (lastSeen): units in sight are noted where they stand;
   * a remembered spot that is in sight again but empty of that unit is forgotten, and so are fallen units.
   */
  updateSightings(): void {
    for (const team of ['player', 'enemy'] as const) {
      const memory = this.lastSeen[team];
      for (const f of this.units) {
        if (f.team === team) continue;
        if (!f.alive) memory.delete(f.uid);
        else if (this.canSee(team, f) && !this.isStealthed(f)) {
          memory.set(f.uid, { x: f.x, y: f.y });
        }
        else {
          const at = memory.get(f.uid);
          if (at && this.visibleTiles(team).has(key(at.x, at.y))) memory.delete(f.uid);
        }
      }
    }
  }

  /**
   * Where `u`'s side thinks its enemies are: the ones it can see where they stand, the rest where it last saw them.
   * Fallen units and forgotten spots are left out.
   */
  knownFoes(u: Unit): { foe: Unit; at: Point }[] {
    const out: { foe: Unit; at: Point }[] = [];
    for (const f of this.living()) {
      if (f.team === u.team) continue;
      if (!this.hiddenFrom(u, f)) out.push({ foe: f, at: { x: f.x, y: f.y } });
      else {
        const at = this.lastSeen[u.team].get(f.uid);
        if (at) out.push({ foe: f, at });
      }
    }
    return out;
  }

  // ---- damage -----------------------------------------------------------------------

  /**
   * One hit split by damage type, after the target's mitigation (before shields):
   * P.Atk, Def and missing Health are Physical, M.Atk is Magical. A hybrid hit
   * (Magic Bolt) deals one portion of each. `how` it gets there, and `from` where (missing: where the attacker stands),
   * decide what the ground makes of it (see groundPcts).
   */
  hitPortions(attacker: Unit, target: Unit, part: DamagePart, how: HitKind = 'blow', pPenBonus = 0, from?: Point): { type: DamageType; amount: number }[] {
    const raw: Record<DamageType, number> = {
      physical: (part.pAtk ?? 0) * this.stat(attacker, 'pAtk') + (part.def ?? 0) * this.stat(attacker, 'defense') + (part.missingHp ?? 0) * (target.stats.health - target.hp),
      magical: (part.mAtk ?? 0) * this.stat(attacker, 'mAtk') + (part.flatMagical ?? 0),
    };
    const shared = [...this.traitDamagePcts(attacker, target), ...this.groundFor(attacker, target, how, from).map((g) => g.pct)];
    const projectile = how === 'shot' || how === 'arc';
    const out = DAMAGE_TYPES.filter((t) => raw[t] > 0).map((type) => ({
      type, amount: Math.max(1, Math.round(raw[type] * this.mitigation(attacker, target, type, combinePenPct(type === 'physical' ? pPenBonus : 0, part.pen ?? 0))
        * pctFactor([...shared, ...this.passiveDamagePcts(attacker, target, type, projectile)]))),
    }));
    return out.length ? out : [{ type: 'physical', amount: 1 }];
  }

  /**
   * Passives that change a hit's damage: the attacker's Pack Tactics (more when an ally of its stands next to the
   * target), Single Combat and Rhythm, the target's Guard and Parry (less from its opponent), Stony Hide (less from projectiles) and Incorporeal (less Physical
   * damage).
   */
  private passiveDamagePcts(attacker: Unit, target: Unit, type: DamageType, projectile: boolean): number[] {
    const out: number[] = [];
    const flank = this.passiveSum(attacker, 'flankBonus');
    if (flank && this.living(attacker.team).some((a) => a !== attacker && dist(a, target) <= 1.5 + EPS)) out.push(flank);
    // Block: a shield is held against the enemy its bearer is engaged with or, while it's free, what's shot at it.
    if (target.engagedWith ? target.engagedWith === attacker.uid : projectile) out.push(-this.passiveSum(target, 'block'));
    // Gentle Hand: its own side takes less.
    if (attacker.team === target.team) out.push(this.passiveSum(attacker, 'allyDamage'));
    // Parrying: the first attack from its opponent does half (strike uses it up).
    if (target.engagedWith === attacker.uid) for (const s of target.statuses) out.push(STATUSES[s.id]?.parry?.damage ?? 0);
    // Single Combat: more against its opponent, with no other enemy it can see beside it.
    const duel = attacker.engagedWith === target.uid ? this.passiveSum(attacker, 'duelBonus') : 0;
    if (duel) {
      const at = this.placeOf(attacker);
      if (!this.living().some((o) => o !== target && o.team !== attacker.team && !this.hiddenFrom(attacker, o) && dist(at, o) <= 1.5 + EPS)) out.push(duel);
    }
    // Rhythm: more with each attack on the same enemy this turn.
    const times = attacker.struck?.[target.uid];
    if (times) for (const { rhythm } of this.passives(attacker)) if (rhythm) out.push(Math.min(rhythm.max, rhythm.step * times));
    if (projectile) out.push(-this.passiveSum(target, 'projectileResist'));
    if (type === 'physical') out.push(-this.passiveSum(target, 'physicalResist'));
    return out;
  }

  /**
   * What the ground does to `attacker`'s hit on `target` from `from` (missing: where it stands), see groundPcts. Cover
   * doesn't weaken the shots of someone Steady.
   */
  groundFor(attacker: Unit, target: Unit, how: HitKind, from: Point = this.placeOf(attacker)): GroundEffect[] {
    const all = this.groundPcts(from, this.placeOf(target), how);
    return how === 'shot' && all.some((g) => g.kind === 'cover') && this.steadyFrom(attacker, from) ? all.filter((g) => g.kind !== 'cover') : all;
  }

  /**
   * What the ground does to a hit on a unit standing on `to` that comes from `from`, as damage percentages with what
   * they're from (they go together with traits and passives, see hitPortions):
   *  - cover it leans on, on the side the hit comes in over: from a shot fired further off its full worth, from a blow
   *    struck across it or a shot from right behind it less. Arcing shots drop behind it.
   *  - undergrowth or crops it stands in, against any projectile;
   *  - high ground: more from above, less from below.
   */
  groundPcts(from: Point, to: Point, how: HitKind): GroundEffect[] {
    const out: GroundEffect[] = [];
    if (how === 'blast' || this.inTheOpen || (from.x === to.x && from.y === to.y)) return out;
    const { cover, highGround } = this.rules;
    const behind = how === 'arc' ? undefined : coverAgainst(this.map, from, to);
    if (behind) {
      const rule = cover[behind.grade];
      const pct = how === 'shot' && dist(from, to) > 1.5 + EPS ? rule.shots : rule.blows;
      if (pct) out.push({ kind: 'cover', what: behind.name, pct: -pct });
    }
    // (Nothing hides in a bush that's on fire.)
    const hides = how === 'blow' || this.isAlight(to) ? 0 : TERRAIN[this.map.tiles[to.y][to.x]].conceals;
    if (hides) out.push({ kind: 'hidden', what: terrainName(this.map, to), pct: -hides });
    if (this.map.heights && highGround.damage) {
      const above = heightAt(this.map, from) - heightAt(this.map, to);
      if (Math.abs(above) >= 1) out.push({ kind: 'height', what: above > 0 ? 'High Ground' : 'Low Ground', pct: Math.sign(above) * highGround.damage });
    }
    return out;
  }

  /** Set while damage is worked out as if on open, level ground (see onOpenGround). */
  private inTheOpen = false;

  /** Run `fn` as if nothing on the map gave shelter or height: what an attack is worth wherever its target stands. */
  onOpenGround<T>(fn: () => T): T {
    const before = this.inTheOpen;
    this.inTheOpen = true;
    try {
      return fn();
    } finally {
      this.inTheOpen = before;
    }
  }

  /**
   * The target's Armor against the attacker's damage of `type`, after the attacker's penetration. `bonusPct`: a
   * skill's own penetration % (Backstab), multiplied with the attacker's (see combinePenPct).
   */
  effectiveDefense(attacker: Unit, target: Unit, type: DamageType, bonusPct = 0): number {
    const def = this.stat(target, 'defense');
    const [flat, pct] = type === 'physical' ? ['pPen', 'pPenPct'] as const : ['mPen', 'mPenPct'] as const;
    return penetrate(def, combinePenPct(this.stat(attacker, pct), bonusPct), this.stat(attacker, flat));
  }

  /** Damage multiplier for a hit of `type` on `target`: Armor (both types), lowered by the attacker's penetration. */
  mitigation(attacker: Unit, target: Unit, type: DamageType, bonusPct = 0): number {
    return defenseMultiplier(this.effectiveDefense(attacker, target, type, bonusPct));
  }

  /** Total damage of one hit (all damage types). */
  hitDamage(attacker: Unit, target: Unit, part: DamagePart, how: HitKind = 'blow', pPenBonus = 0): number {
    return this.hitPortions(attacker, target, part, how, pPenBonus).reduce((a, p) => a + p.amount, 0);
  }

  /** Deal one hit: a damage event per damage type in it. */
  private dealHit(attacker: Unit, target: Unit, part: DamagePart, cause: DamageCause, how: HitKind = 'blow', pPenBonus = 0, from?: Point): BattleEvent[] {
    const events: BattleEvent[] = [];
    if (attacker.character.traits?.length || target.character.traits?.length) this.hitReveals(attacker, target, events);
    // Nimble: opportunity attacks hurt less.
    const dodge = cause === 'opportunity' ? traitValueOf(target.character, 'opportunityTaken') : null;
    if (dodge) this.reveal(target, dodge.id, events);
    for (const p of this.hitPortions(attacker, target, part, how, pPenBonus, from)) {
      if (!target.alive) break;
      events.push(...this.dealDamage(target, dodge ? Math.round(p.amount * dodge.value) : p.amount, attacker.uid, cause, false, p.type));
    }
    // Slow to Anger: an enemy's attack riles them up.
    if (cause !== 'zone' && target.character.traits?.length) this.rile(attacker, target, events);
    return events;
  }

  /**
   * Execute's multiplier on `target` (1 without a missingHpBonus): 1x at full Health, growing smoothly to the
   * skill's max at its `atHealth` share of max Health and below.
   */
  missingHpMultiplier(skill: SkillDef, target: Unit): number {
    const b = skill.missingHpBonus;
    if (!b) return 1;
    const missing = 1 - target.hp / target.stats.health;
    return 1 + (b.max - 1) * Math.min(1, Math.max(0, missing / (1 - b.atHealth)));
  }

  /** Execute's missing-Health multiplier times the bonus against the target's tags (Smite: x1.5 vs Evil). */
  hitMultiplier(skill: SkillDef, target: Unit): number {
    const tag = skill.bonusVsTag && this.unitTags(target).includes(skill.bonusVsTag.tag) ? skill.bonusVsTag.mult : 1;
    return this.missingHpMultiplier(skill, target) * tag;
  }

  /** `skill` as `u` uses it on `tile` from `from`, with what the dash there adds to it (Lunge): what to preview. */
  asDashed(u: Unit, skill: SkillDef, tile: Point, from: Point = u): SkillDef {
    if (!skill.dashDamage) return skill;
    const used = this.skillFor(u, skill);
    return afterRun(used, this.chargePath(u, tile, from, used)?.length ?? 0);
  }

  /** Predicted damage of each hit of `skill` on `target` (accounts for missing health growing). */
  previewHits(attacker: Unit, skill: SkillDef, target: Unit): number[] {
    const weaponAttack = this.isWeaponAttack(attacker, skill);
    skill = this.atFreeAttackScale(attacker, skill, this.skillFor(attacker, skill));
    const swings = weaponAttack ? this.swingDamages(attacker, skill) : [];
    // Execute: the multiplier comes from Health before the hit, and leaves on-hit effects alone. So does Wind Up's.
    const mult = this.hitMultiplier(skill, target) * (weaponAttack ? 1 + this.woundUp(attacker) : 1);
    const pen = this.nextPen(attacker);
    if (pen) skill = { ...skill, hits: withPen(skill.hits ?? [], pen) };
    if (mult !== 1) skill = { ...skill, hits: scaleHits(skill.hits ?? [], mult) };
    // Weapon on-hit effects (Arcane Weapon) the attacker can pay for.
    if (swings.length) skill = { ...skill, hits: [...(skill.hits ?? []), ...this.procParts(attacker, swings, this.skillMana(attacker, skill))] };
    let hp = target.hp;
    let shield = this.shieldOf(target);
    const out: number[] = [];
    for (const part of skill.hits ?? []) {
      const saved = target.hp;
      target.hp = hp;
      const amount = this.hitDamage(attacker, target, part, hitKind(skill), skill.pPenPct ?? 0);
      target.hp = saved;
      out.push(amount);
      const absorbed = Math.min(shield, amount);
      shield -= absorbed;
      hp = Math.max(0, hp - (amount - absorbed));
    }
    return out;
  }

  /**
   * Predicted damage of a follow-through (Power Strike's `pierce`) on `behind`: its share of the basic attack plus the
   * weapon enchantments the attacker can still pay for after the main target's (`skill` as listed).
   */
  previewPierce(attacker: Unit, skill: SkillDef, behind: Unit): number {
    const used = this.skillFor(attacker, skill);
    if (!used.pierce) return 0;
    const basic = this.basicAttack(attacker);
    const parts = withPen([...scaleHits(basic.hits ?? [], used.pierce)], this.nextPen(attacker)); // a copy: at 100% scaleHits hands back the skill's own list
    if (this.isWeaponAttack(attacker, skill)) {
      const main = this.swingDamages(attacker, used);
      const reserved = this.skillMana(attacker, skill);
      parts.push(...this.procParts(attacker, [...main, swingModifier(basic.hits)], reserved).slice(this.procParts(attacker, main, reserved).length));
    }
    return parts.reduce((a, part) => a + this.hitDamage(attacker, behind, part, hitKind(used), used.pPenPct ?? 0), 0);
  }

  /** What the user would take from the skill's recoil (with its own self statuses, e.g. Exposed, applied). */
  recoilDamage(u: Unit, s: SkillDef): number {
    if (!s.recoilIfSurvives) return 0;
    const saved = u.statuses;
    const extra = (s.selfStatus ?? []).filter((a) => !saved.some((x) => x.id === a.status)).map((a) => {
      const def = STATUSES[a.status];
      return { id: a.status, name: def.name, debuff: def.debuff, stacks: 1, amount: 0, turns: a.turns, tick: def.tick };
    });
    u.statuses = [...saved, ...extra];
    try {
      return this.hitDamage(u, u, s.recoilIfSurvives);
    } finally {
      u.statuses = saved;
    }
  }

  // ---- the ground: what breaks, burns and freezes -------------------------------------------

  /** Goes up with every change to the map, so what was worked out from it (sight, danger) is worked out again. */
  groundVersion = 0;
  /** Tiles whose picture is out of date (BattleScene paints them again and empties it). */
  readonly repaint = new Set<string>();
  /** What's on fire, by spotKey: since how many rounds, and who lit it. Tiles on fire are in a Wildfire zone, or under another fire. */
  private readonly alight = new Map<string, { spot: Spot; rounds: number; by: string }>();
  /** Tiles frozen over, and what's under the ice: it stays until fire lies there. */
  private readonly iced = new Map<string, Terrain>();
  /** Stacks of fire or ice on tiles where they'd do something, as on a unit standing there (see stackGround). */
  private readonly tileStacks = new Map<string, { element: 'fire' | 'ice'; n: number }>();

  /** Is the ground at `p` on fire (wildfire or any other)? */
  onFire(p: Point): boolean {
    return this.zonesAt(p).some((z) => z.element === 'fire' && !z.def.delayed);
  }

  /** Is what grows or stands at `p` burning (and hiding nobody any more)? */
  isAlight(p: Point): boolean {
    return this.alight.has(key(p.x, p.y));
  }

  /** The cover that's burning, as the lines it stands on. */
  burningLines(): { at: Point; to: Point }[] {
    return [...this.alight.values()].flatMap(({ spot }) => (spot.to ? [{ at: spot.at, to: spot.to }] : []));
  }

  /** The rounds until what burns on `p` is gone (undefined: nothing does). */
  burnsOutIn(p: Point): number | undefined {
    const fire = this.alight.get(key(p.x, p.y));
    return fire && Math.max(1, (burnsFor(this.map, fire.spot, this.rules) ?? 1) - fire.rounds);
  }

  /** The stacks of fire or ice on `p`, where they'd set something on fire or freeze it, and whether the end of this round brings enough. */
  stacksOn(p: Point): { element: 'fire' | 'ice'; n: number; soon: boolean } | undefined {
    const z = this.grounds().find((o) => o.tiles.has(key(p.x, p.y)));
    const had = this.tileStacks.get(key(p.x, p.y));
    const element = z?.element ?? had?.element;
    if ((element !== 'fire' && element !== 'ice') || !this.turnedBy(p, element).length) return undefined;
    const n = had?.element === element ? had.n : 0;
    return { element, n, soon: !!z && Math.max(0, n - 1) + z.def.endTurnHits >= this.rules.tileStacks.needed };
  }

  /** The tiles that may be on fire once the round is over, though they aren't yet (as keys), and how likely. */
  nextFires(): Map<string, number> {
    const out = new Map<string, number>();
    for (const s of this.spreadsTo()) if (!s.to) out.set(key(s.at.x, s.at.y), this.rules.burning.spread);
    for (const z of this.grounds()) for (const k of z.element === 'fire' ? z.tiles : []) if (this.canCatch({ at: tileOf(k) }) && this.stacksOn(tileOf(k))?.soon) out.set(k, 1);
    return out;
  }

  private groundChanged(s: Spot): void {
    this.groundVersion += 1;
    for (const p of s.to ? [s.at, s.to] : [s.at]) this.repaint.add(key(p.x, p.y));
  }

  /** One event for each kind of thing that changed. */
  private groundEvents(change: GroundChange, done: { spot: Spot; what: string }[]): BattleEvent[] {
    const by = new Map<string, Point[]>();
    for (const { spot, what } of done) by.set(what, [...(by.get(what) ?? []), spot.at]);
    return [...by].map(([what, tiles]) => ({ type: 'ground', change, what, tiles }));
  }

  /** Has a single-target skill got to `tile`: a charge stopped on the way hasn't. */
  private landsAt(u: Unit, used: SkillDef, tile: Point): boolean {
    return !used.charge || dist(u, tile) <= 1.5 + EPS;
  }

  /**
   * What the blow of a skill aimed at the ground lands on, whether anyone could stand there or not (Explosion! takes the
   * trees with it): everything in its area, or for a single tile (Brutalize) what's there and the cover on the way.
   */
  private blowOn(skill: SkillDef, center: Point, from: Point): Spot[] {
    const spots = spotsIn(this.map, this.circleTiles(center, skill.zone!.radius));
    return skill.zone!.radius < 1 && dist(from, center) <= 1.5 + EPS ? [...spots, ...struckOver(this.map, from, center)] : spots;
  }

  /**
   * What a skill aimed at `tile` from `from` lands on: everything on the tiles it covers, the cover on the lines between
   * them (and the user), and the cover it strikes over to get to a single target.
   */
  groundHit(u: Unit, skill: SkillDef, tile: Point, from: Point = u): Spot[] {
    const here = { x: from.x, y: from.y };
    switch (skill.target) {
      case 'unit':
        return [{ at: { x: tile.x, y: tile.y } }, ...struckOver(this.map, here, tile)];
      case 'self':
        return skill.aoeRadius ? spotsIn(this.map, this.circleTiles(here, skill.aoeRadius)) : [];
      case 'emptyTile':
        return skill.aoeRadius ? spotsIn(this.map, this.circleTiles(tile, skill.aoeRadius)) : [];
      case 'ground':
        return skill.zone ? this.blowOn(skill, tile, here) : spotsIn(this.map, this.areaTiles(u, skill, tile, from));
      case 'cone':
        return skill.cone?.attack ? spotsIn(this.map, [here, ...this.areaTiles(u, skill, tile, from)]).filter((s) => s.to || s.at.x !== here.x || s.at.y !== here.y) : [];
      default:
        return [];
    }
  }

  /**
   * What a skill would do to the ground, each kind of thing once, for its preview and the AI: break it at once, or, laying
   * down fire or ice, melt ice, put out fire, and set something alight or freeze it in so many `rounds`.
   */
  groundPreview(u: Unit, skill: SkillDef, tile: Point, from: Point = u): { change: GroundChange; what: string; rounds?: number }[] {
    const out = new Map<string, { change: GroundChange; what: string; rounds?: number }>();
    const add = (change: GroundChange, what: string, rounds?: number) => {
      const had = out.get(change + what);
      if (!had || (rounds ?? 0) < (had.rounds ?? 0)) out.set(change + what, { change, what, ...(rounds ? { rounds } : {}) });
    };
    const force = forceOf(skill);
    if (force) {
      for (const s of this.groundHit(u, skill, tile, this.strikesFrom(u, skill, tile, from))) if ((toughness(this.map, s) ?? Infinity) <= force) add('breaks', spotName(this.map, s));
    }
    const def = skill.zone;
    if (def?.element && !def.delayed) {
      for (const p of this.zoneTiles(def, tile)) {
        const ground = this.map.tiles[p.y][p.x];
        if (def.element === 'fire' && (this.iced.has(key(p.x, p.y)) || ground === 'snowdrift')) add('melts', terrainName(this.map, p));
        if (def.element !== 'fire' && this.onFire(p)) add('quenched', 'Fire');
        if (def.element === 'water') continue;
        const rounds = this.ripensIn(p, def, def.element);
        if (rounds !== undefined) for (const s of this.turnedBy(p, def.element, true)) add(def.element === 'fire' ? 'catches' : 'freezes', spotName(this.map, s), rounds);
      }
    }
    return [...out.values()];
  }

  /** Rounds until a storm laid on `p` now has added enough stacks to it, with the ground it leaves (0: at once; undefined: it never does). */
  private ripensIn(p: Point, def: ZoneDef, element: 'fire' | 'ice'): number | undefined {
    const had = this.tileStacks.get(key(p.x, p.y));
    let n = (had?.element === element ? had.n : 0) + (def.castHits ?? 0);
    const { needed } = this.rules.tileStacks;
    if (n >= needed) return 0;
    for (let i = 1; i <= def.turns + (def.leaves?.turns ?? 0); i++) {
      n = Math.max(0, n - 1) + (i <= def.turns ? def : def.leaves!).endTurnHits;
      if (n >= needed) return i;
    }
    return undefined;
  }

  // ---- fire and ice lying on tiles ----

  /** The effects lying on tiles that add stacks to them: storms, and Burning and Frozen Ground (not what already burns). */
  private grounds(): Zone[] {
    return this.zones.filter((z) => (z.element === 'fire' || z.element === 'ice') && !z.def.delayed && z.skillId !== WILDFIRE_ID);
  }

  /** What enough stacks on `p` would change: what burns there and the wooden cover around it, or water and mud. `anew`: whatever lies there now. */
  private turnedBy(p: Point, element: 'fire' | 'ice', anew = false): Spot[] {
    if (element === 'ice') return FREEZES[this.map.tiles[p.y][p.x]] ? [{ at: p }] : [];
    return [{ at: p }, ...DIRS.map((d): Spot => ({ at: p, to: { x: p.x + d.x, y: p.y + d.y } }))].filter((s) => this.canCatch(s, anew));
  }

  /** `n` more stacks of fire or ice on these tiles. With enough, what's there catches fire or freezes, and they're used up. */
  private stackGround(tiles: Point[], element: ZoneElement | undefined, n: number, by: string): BattleEvent[] {
    if (element !== 'fire' && element !== 'ice') return [];
    const ripe: Spot[] = [];
    for (const p of tiles) {
      const k = key(p.x, p.y);
      const turned = this.turnedBy(p, element);
      const had = this.tileStacks.get(k);
      const now = (had?.element === element ? had.n : 0) + n;
      this.tileStacks.delete(k);
      if (!turned.length || !now) continue;
      if (now >= this.rules.tileStacks.needed) ripe.push(...turned);
      else this.tileStacks.set(k, { element, n: now });
    }
    return element === 'fire' ? this.catchFire(ripe, by) : this.freeze(ripe.map((s) => s.at));
  }

  /** Shallow water and mud freeze over, until fire lies there. */
  private freeze(tiles: Point[]): BattleEvent[] {
    const done: { spot: Spot; what: string }[] = [];
    for (const at of tiles) {
      const ground = this.map.tiles[at.y][at.x];
      const into = FREEZES[ground];
      if (!into) continue;
      done.push({ spot: { at }, what: terrainName(this.map, at) });
      this.iced.set(key(at.x, at.y), ground);
      setGround(this.map, at, into);
      this.groundChanged({ at });
    }
    return this.groundEvents('freezes', done);
  }

  /** Fire comes to lie on these tiles: ice, frozen mud and snowdrifts there melt. */
  private melt(tiles: Point[]): BattleEvent[] {
    const done: { spot: Spot; what: string }[] = [];
    for (const at of tiles) {
      const under = this.iced.get(key(at.x, at.y)) ?? (this.map.tiles[at.y]?.[at.x] === 'snowdrift' ? 'snow' : undefined);
      if (!under) continue;
      done.push({ spot: { at }, what: terrainName(this.map, at) });
      this.iced.delete(key(at.x, at.y));
      setGround(this.map, at, under);
      this.groundChanged({ at });
    }
    return this.groundEvents('melts', done);
  }

  /** Break everything at `spots` that `force` is enough for. */
  private breakAll(spots: Spot[], force: number): BattleEvent[] {
    if (!force) return [];
    const done: { spot: Spot; what: string }[] = [];
    for (const spot of spots) {
      const tough = toughness(this.map, spot);
      if (!tough || tough > force) continue;
      done.push({ spot, what: spotName(this.map, spot) });
      breakSpot(this.map, spot);
      this.noLongerAlight(spot);
      this.groundChanged(spot);
    }
    return this.groundEvents('breaks', done);
  }

  // ---- fire ----

  /** Could what's at `s` catch fire: it burns, isn't burning yet, and isn't under ice or rain (`dry`: whatever lies there)? */
  private canCatch(s: Spot, dry = false): boolean {
    if (this.alight.has(spotKey(s)) || burnsFor(this.map, s, this.rules) === undefined) return false;
    return dry || !(s.to ? [s.at, s.to] : [s.at]).some((p) => this.soaked(p));
  }

  /** Is `p` under rain or ice: nothing burns there? */
  private soaked(p: Point): boolean {
    return this.zonesAt(p).some((z) => z.element === 'ice' || z.element === 'water');
  }

  /** Set everything at `spots` that burns on fire. */
  private catchFire(spots: Spot[], by: string): BattleEvent[] {
    const done: { spot: Spot; what: string }[] = [];
    for (const spot of spots) {
      if (!this.canCatch(spot)) continue;
      this.alight.set(spotKey(spot), { spot, rounds: 0, by });
      done.push({ spot, what: spotName(this.map, spot) });
    }
    if (done.length) {
      this.groundVersion += 1; // (it hides nobody any more)
      this.keepBurning();
    }
    return this.groundEvents('catches', done);
  }

  /** Every tile on fire is in a Wildfire zone, unless another fire covers it; one that ice or rain covers has gone out. */
  private keepBurning(): void {
    for (const [k, f] of [...this.alight]) {
      const tiles = f.spot.to ? [f.spot.at, f.spot.to] : [f.spot.at];
      if (tiles.some((p) => this.soaked(p))) this.alight.delete(k);
      else if (!f.spot.to && !this.onFire(f.spot.at)) {
        let z = this.zones.find((o) => o.skillId === WILDFIRE_ID && o.casterUid === f.by);
        z ??= { skillId: WILDFIRE_ID, name: WILDFIRE.name ?? 'Wildfire', element: 'fire', casterUid: f.by, team: this.unit(f.by).team, tiles: new Set(), turnsLeft: Infinity, def: WILDFIRE };
        this.paintZone(z, tiles);
      }
    }
  }

  private noLongerAlight(spot: Spot): void {
    if (!this.alight.delete(spotKey(spot)) || spot.to) return;
    for (const z of this.zones) if (z.skillId === WILDFIRE_ID) z.tiles.delete(key(spot.at.x, spot.at.y));
    this.zones = this.zones.filter((z) => z.tiles.size > 0);
  }

  /** Put out the fires on (and on the cover beside) these tiles, and cool what was about to burn. */
  private putOut(tiles: Point[]): void {
    const under = new Set(tiles.map((p) => key(p.x, p.y)));
    for (const k of under) if (this.tileStacks.get(k)?.element === 'fire') this.tileStacks.delete(k);
    for (const { spot } of [...this.alight.values()]) if (under.has(key(spot.at.x, spot.at.y)) || (spot.to && under.has(key(spot.to.x, spot.to.y)))) this.noLongerAlight(spot);
    for (const z of this.zones) if (z.element === 'fire' && !z.def.delayed) for (const k of under) z.tiles.delete(k);
    this.zones = this.zones.filter((z) => z.tiles.size > 0);
  }

  /** What a fire may spread to at the end of this round: what burns on the tiles beside it, and the wooden cover around it. */
  private spreadsTo(): Spot[] {
    const burning = new Set<string>();
    for (const { spot } of this.alight.values()) for (const p of spot.to ? [spot.at, spot.to] : [spot.at]) burning.add(key(p.x, p.y));
    const out = new Map<string, Spot>();
    for (const k of burning) {
      const at = tileOf(k);
      const beside = DIRS.map((d) => ({ x: at.x + d.x, y: at.y + d.y })).filter((n) => this.inMap(n));
      for (const s of [{ at }, ...beside.flatMap((n): Spot[] => [{ at, to: n }, ...(firePasses(this.map, at, n) ? [{ at: n }] : [])])]) if (this.canCatch(s)) out.set(spotKey(s), s);
    }
    return [...out.values()];
  }

  /** Whichever of these the fire takes to: each by the same chance (burning.spread). */
  private takesTo(spots: Spot[]): Spot[] {
    return spots.filter(() => this.rng() < this.rules.burning.spread);
  }

  /**
   * The end of a round. Fire may spread a tile, and burns down what it has been at for long enough. Then fire and ice lying
   * on tiles add stacks to them, as a turn's end does to a unit standing there: one runs out first.
   */
  private groundTurn(): BattleEvent[] {
    const events: BattleEvent[] = [];
    if (this.alight.size) {
      const lit = [...this.alight.values()];
      const next = this.takesTo(this.spreadsTo());
      const gone: { spot: Spot; what: string }[] = [];
      for (const f of lit) {
        f.rounds += 1;
        const lasts = burnsFor(this.map, f.spot, this.rules);
        if (lasts !== undefined && f.rounds < lasts) continue;
        if (lasts !== undefined) {
          gone.push({ spot: f.spot, what: spotName(this.map, f.spot) });
          burnDown(this.map, f.spot);
          this.groundChanged(f.spot);
        }
        this.noLongerAlight(f.spot);
      }
      // Whoever lit the fire it spread from has lit this too (all the same if several did).
      events.push(...this.groundEvents('burns', gone), ...this.catchFire(next, lit[0].by));
    }
    for (const [k, t] of [...this.tileStacks]) {
      if (t.n > 1) t.n -= 1;
      else this.tileStacks.delete(k);
    }
    for (const z of this.grounds()) events.push(...this.stackGround([...z.tiles].map(tileOf), z.element, z.def.endTurnHits, z.casterUid));
    return events;
  }

  // ---- zones ----------------------------------------------------------------------------

  /**
   * The zone a skill lays when aimed at `tile`, and its tiles. Lightning striking shallow water runs through the water
   * up to 2 tiles around, down to half as strong.
   */
  zoneOf(skill: SkillDef, tile: Point): { def: ZoneDef; tiles: Point[] } | undefined {
    const def = skill.zone;
    if (!def) return undefined;
    if (!hasTag(skill, 'lightning') || this.map.tiles[tile.y]?.[tile.x] !== 'river') return { def, tiles: this.zoneTiles(def, tile) };
    const tiles: Point[] = [{ x: tile.x, y: tile.y }];
    const seen = new Set([key(tile.x, tile.y)]);
    for (let i = 0; i < tiles.length; i++) {
      for (const d of DIRS8) {
        const n = { x: tiles[i].x + d.x, y: tiles[i].y + d.y };
        if (this.map.tiles[n.y]?.[n.x] !== 'river' || seen.has(key(n.x, n.y)) || !withinRange(dist(tile, n), CONDUCTS.reach)) continue;
        seen.add(key(n.x, n.y));
        tiles.push(n);
      }
    }
    return { def: { ...def, radius: CONDUCTS.reach, edgeDamage: CONDUCTS.edge }, tiles };
  }

  /**
   * Tiles a zone aimed at `center` covers: the walkable ones (rocks and deep water can't burn or freeze anyone), and for
   * fire, ice and rain the trees and the like that burn, which it sets alight or puts out.
   */
  zoneTiles(def: ZoneDef, center: Point): Point[] {
    const out: Point[] = [];
    const R = Math.ceil(def.radius);
    for (let y = center.y - R; y <= center.y + R; y++) {
      for (let x = center.x - R; x <= center.x + R; x++) {
        if (!withinRange(dist(center, { x, y }), def.radius)) continue;
        if (passable(this.map, x, y) || (def.element && burnsFor(this.map, { at: { x, y } }, this.rules))) out.push({ x, y });
      }
    }
    return out;
  }

  /** Zones covering a tile. */
  zonesAt(p: Point): Zone[] {
    return this.zones.filter((z) => z.tiles.has(key(p.x, p.y)));
  }

  /** Does the zone act on `u`? Most hit anyone; Rain only the caster's enemies. */
  zoneAffects(z: Zone, u: Unit): boolean {
    return z.def.affects !== 'enemy' || u.team !== z.team;
  }

  /** Zones on `p` that would act on `u` walking in (paths steer around them when they can). */
  private hazardsAt(u: Unit, p: Point): number {
    if (!this.zones.length) return 0;
    return this.zonesAt(p).filter((z) => !z.def.delayed && this.zoneAffects(z, u) && this.zoneKnown(z, u.team)).length;
  }

  /** Does `team` know the zone is there? Traps (hidden) are only known to the side that set them. */
  zoneKnown(z: Zone, team: Team): boolean {
    return !z.def.hidden || z.team === team;
  }

  /**
   * Put `tiles` under zone `z` (new or growing). A tile holds one elemental effect: other elemental zones lose
   * those tiles (and vanish once they have none left).
   */
  private paintZone(z: Zone, tiles: Point[]): void {
    const keys = tiles.map((p) => key(p.x, p.y));
    if (z.element) {
      for (const o of this.zones) if (o !== z && o.element) for (const k of keys) o.tiles.delete(k);
    }
    if (z.element === 'ice' || z.element === 'water') this.putOut(tiles);
    for (const k of keys) z.tiles.add(k);
    if (!this.zones.includes(z)) this.zones.push(z);
    this.zones = this.zones.filter((o) => o.tiles.size > 0);
  }

  /** Place a zone from `def` on `tiles` for `caster`'s side, aimed at `center` (spending `manaSpent`: Explosion!). */
  private addZone(skillId: string, name: string, caster: Unit, def: ZoneDef, tiles: Point[], center?: Point, manaSpent = 0, pen = 0, resistPen = 0): BattleEvent {
    this.paintZone({ skillId, ...(pen ? { pen } : {}), ...(resistPen ? { resistPen } : {}), name, element: def.element, casterUid: caster.uid, team: caster.team, tiles: new Set(), turnsLeft: def.turns, def, center: center && { x: center.x, y: center.y }, manaSpent }, tiles);
    return { type: 'zone', source: caster.uid, name, tiles };
  }

  /**
   * One hit of a zone made from `def` and aimed at `center`, on a unit standing at `at`: its `hit`, plus Magical
   * damage per mana spent (hitPerMana), falling off with distance from the center down to `edgeDamage` at the edge
   * (Explosion!). Undefined for zones without a hit.
   */
  zoneHitPart(def: ZoneDef, at: Point, center?: Point, manaSpent = 0, pen = 0): DamagePart | undefined {
    if (!def.hit) return undefined;
    const [part] = withPen([def.hitPerMana ? { ...def.hit, flatMagical: (def.hit.flatMagical ?? 0) + def.hitPerMana * manaSpent } : def.hit], pen);
    if (def.edgeDamage === undefined || !center || def.radius <= 0) return part;
    const m = 1 - (1 - def.edgeDamage) * Math.min(1, dist(center, at) / def.radius);
    return scaleHits([part], m)[0];
  }

  /** `zoneHitPart` for a placed zone. */
  private placedZonePart(z: Zone, at: Point): DamagePart | undefined {
    return this.zoneHitPart(z.def, at, z.center, z.manaSpent, z.pen);
  }

  /** Mana `u` would spend on `skill` now: all it has for an allMana skill (Explosion!), else its cost. */
  manaSpent(u: Unit, skill: SkillDef): number {
    const cost = this.skillMana(u, skill);
    return skill.allMana ? Math.max(cost, u.mp) : cost;
  }

  /**
   * Draft: fire zones on `hit` tiles spread to every walkable tile within `radius` of them, keeping their caster and
   * turns left. Returns an event per zone that grew.
   */
  private spreadFire(source: Unit, hit: Point[], radius: number): BattleEvent[] {
    const growth = new Map<Zone, Point[]>();
    for (const p of hit) {
      for (const z of this.zonesAt(p)) {
        if (z.element !== 'fire') continue;
        // Wildfire only spreads to what burns (see below).
        if (z.skillId === WILDFIRE_ID) continue;
        const list = growth.get(z) ?? [];
        list.push(...this.zoneTiles({ ...z.def, radius }, p).filter((q) => !z.tiles.has(key(q.x, q.y))));
        growth.set(z, list);
      }
    }
    const events: BattleEvent[] = [];
    for (const [z, tiles] of growth) {
      const all = [...new Map(tiles.map((q) => [key(q.x, q.y), q])).values()];
      const melted = this.melt(all);
      const fresh = z.def.hit ? all : this.takesOn(z.def, all);
      if (fresh.length) {
        this.paintZone(z, fresh);
        events.push({ type: 'zone', source: source.uid, name: z.name, tiles: fresh });
      }
      events.push(...melted);
    }
    // The wind drives what's burning into everything around it that burns (no chance in it, unlike spreading on its own).
    const blown = hit.filter((p) => this.isAlight(p)).flatMap((p) => this.circleTiles(p, radius).filter((q) => (p.x !== q.x && p.y !== q.y) || firePasses(this.map, p, q)));
    if (blown.length) events.push(...this.catchFire(spotsIn(this.map, blown), source.uid));
    return events;
  }

  /** Every zone on `tile` that acts on `u`, who just got there, hits it `times` times; shallow water puts out Burn. */
  private zoneHits(u: Unit, tile: Point, times: number): BattleEvent[] {
    const events: BattleEvent[] = this.quench(u, tile);
    for (const z of this.zonesAt(tile)) if (!z.def.delayed) events.push(...this.zoneHit(z, u, times));
    return events;
  }

  /** Shallow water puts out Burn on whoever stands in it. */
  private quench(u: Unit, at: Point = u): BattleEvent[] {
    const burn = u.statuses.find((s) => s.id === 'burn');
    if (!burn || this.map.tiles[at.y]?.[at.x] !== 'river') return [];
    u.statuses = u.statuses.filter((s) => s !== burn);
    return [{ type: 'status', source: u.uid, target: u.uid, name: `${burn.name} Put Out` }];
  }

  /** One zone hits `u` `times` times: its damage (from the caster's stats), statuses and status shifts each time. */
  private zoneHit(z: Zone, u: Unit, times: number): BattleEvent[] {
    if (!this.zoneAffects(z, u)) return [];
    const caster = this.unit(z.casterUid);
    const events: BattleEvent[] = [];
    // A trap springs once, then it's gone.
    if (z.def.once) {
      z.turnsLeft = 0;
      z.tiles.clear();
      this.zones = this.zones.filter((o) => o !== z);
    }
    for (let i = 0; i < times && u.alive; i++) {
      events.push({ type: 'zoneHit', source: caster.uid, target: u.uid, name: z.name });
      const part = this.placedZonePart(z, u);
      if (part) events.push(...this.dealHit(caster, u, part, 'zone', 'blast'));
      if (!u.alive) break;
      this.withResistPen(z.resistPen ?? 0, () => {
        for (const a of z.def.applyStatus) events.push(...this.applyStatus(caster, u, a.status, a.turns, a.stacks ?? 1));
        for (const sh of z.def.shiftStatus ?? []) events.push(...this.shiftStatus(caster, u, sh.status, sh.stacks));
      });
    }
    return events;
  }

  /** Rough damage `u` takes from zones walking `path` (each tile entered) and standing at its end. */
  zoneDanger(u: Unit, path: Point[]): number {
    let total = 0;
    for (const { zone, at, times } of this.zonesMet(u, path)) {
      const part = this.placedZonePart(zone, at);
      if (part) total += times * this.hitDamage(this.unit(zone.casterUid), u, part, 'blast');
    }
    // And what the stacks it picks up do: a turn of Burn each, or its Explosion.
    for (const { id, stacks, over } of this.zoneStacks(u, path)) {
      const def = STATUSES[id];
      total += (over ? over.instantDamagePctMaxHp ?? 0 : (def.damagePctMaxHpPerStack ?? 0) * stacks) * u.stats.health * this.statusDamageShare(u, (over ?? def).mitigated);
    }
    return total;
  }

  /** The zones `u` knows of that hit it on the way along `path` and at its end, and how many times each does. */
  private zonesMet(u: Unit, path: Point[]): { zone: Zone; at: Point; times: number; ending: boolean }[] {
    const met = (p: Point, ending: boolean, times: (z: Zone) => number) => this.zonesAt(p).filter((z) => times(z) && this.zoneAffects(z, u) && this.zoneKnown(z, u.team)).map((zone) => ({ zone, at: p, times: times(zone), ending }));
    return [
      ...path.flatMap((p) => met(p, false, (z) => (z.def.delayed ? 0 : 1))),
      // A wind-up (Brutalize) hits whoever is still on it at the start of its caster's next turn.
      ...met(path[path.length - 1] ?? u, true, (z) => (z.def.delayed ? 1 : z.def.endTurnHits)),
    ];
  }

  /**
   * The stacks of Burn, Chilled and the like `u` would pick up from zones on `path` and at its end, less what it's likely
   * to resist, and what they turn into (`over`: Explosion, Frozen) if that's one too many at some point.
   */
  zoneStacks(u: Unit, path: Point[]): { id: string; stacks: number; over?: StatusDef }[] {
    const got = new Map<string, { walking: number; ending: number }>();
    for (const { zone, times, ending } of this.zonesMet(u, path)) {
      for (const a of zone.def.applyStatus) {
        if (!STATUSES[a.status].decay) continue;
        const n = got.get(a.status) ?? { walking: 0, ending: 0 };
        n[ending ? 'ending' : 'walking'] += times * (a.stacks ?? 1) * (1 - this.resistChance(u, this.unit(zone.casterUid)) / 100);
        got.set(a.status, n);
      }
    }
    return [...got].map(([id, { walking, ending }]) => {
      const def = STATUSES[id];
      const arriving = (u.statuses.find((s) => s.id === id)?.stacks ?? 0) + walking;
      // A stack runs out as the turn ends, before the ground adds more.
      const most = Math.max(arriving, Math.max(0, arriving - (def.tick === 'end' ? 1 : 0)) + ending);
      const over = def.overflow && def.maxStacks !== undefined && most > def.maxStacks + EPS ? STATUSES[def.overflow.status] : undefined;
      return { id, stacks: walking + ending, over };
    });
  }

  /**
   * Damage `u` would take from enemy overwatch walking (or charging) along `path`: each watch fires once, on the
   * first tile of the path in its arc where `u` could stop (not while passing through a unit), as in walk().
   */
  overwatchDanger(u: Unit, path: Point[]): number {
    const watchers = this.living().filter((w) => w.team !== u.team && w.overwatch && !this.hiddenFrom(u, w));
    if (watchers.length === 0 || this.isStealthed(u)) return 0;
    const fired = new Set<Unit>();
    let total = 0;
    const home = { x: u.x, y: u.y };
    try {
      for (const [i, p] of path.entries()) {
        if (this.units.some((o) => o !== u && o.alive && o.x === p.x && o.y === p.y)) continue;
        // Stand on the tile for the line checks, as the walk would.
        u.x = p.x;
        u.y = p.y;
        for (const w of watchers) {
          const ow = w.overwatch!;
          if (fired.has(w) || !ow.tiles.has(key(p.x, p.y)) || this.hiddenFrom(w, u)) continue;
          if (ow.los && !this.clearLine(w, u, ow.los, w)) continue;
          fired.add(w);
          total += watchHits(ow, i + 1).reduce((sum, part) => sum + this.hitDamage(w, u, part, ow.how), 0);
        }
      }
    } finally {
      u.x = home.x;
      u.y = home.y;
    }
    return total;
  }

  /** The stat bonus a caster-scaled status (Protection) gives when `source` applies it. */
  scaledStatusAmount(source: Unit, statusId: string): number {
    const sc = STATUSES[statusId]?.casterScaled;
    if (!sc) return 0;
    return Math.round(this.stat(source, 'pAtk') * (sc.pAtk ?? 0) + this.stat(source, 'mAtk') * (sc.mAtk ?? 0));
  }

  /**
   * Run `fn` as if `target` had status `id` from `source` (one stack, caster-scaled amounts included),
   * then put its statuses back. For previews: what a buff or debuff would change.
   */
  withStatus<T>(source: Unit, target: Unit, id: string, fn: () => T, strength = 1): T {
    const def = STATUSES[id];
    const saved = target.statuses;
    target.statuses = [...saved.filter((s) => s.id !== id), {
      id, name: def.name, debuff: def.debuff, stacks: 1, amount: this.scaledStatusAmount(source, id), turns: 1, tick: def.tick, ...(strength === 1 ? {} : { strength }),
    }];
    try {
      return fn();
    } finally {
      target.statuses = saved;
    }
  }

  /** Shield points `skill` gives `target` when `caster` uses it. */
  shieldAmount(caster: Unit, skill: SkillDef, target: Unit): number {
    return skill.shield ? this.shieldPoints(caster, skill.shield, target) : 0;
  }

  /** Shield points `sh` comes to for `target` when `caster` gives it. */
  private shieldPoints(caster: Unit, sh: NonNullable<SkillDef['shield']>, target: Unit): number {
    return Math.round(target.stats.health * (sh.maxHpPct ?? 0) + (target.stats.health - target.hp) * (sh.missingHpPct ?? 0) + this.stat(caster, 'mAtk') * (sh.mAtk ?? 0));
  }

  /** Shield `t` for `turns` turns. A shield replaces the one of the same `name`; others (Surge's beside a Barrier's) add up. */
  private giveShield(u: Unit, t: Unit, name: string, amount: number, turns: number): BattleEvent[] {
    t.statuses = t.statuses.filter((s) => s.id !== 'shield' || s.name !== name);
    if (amount > 0) t.statuses.push({ id: 'shield', name, debuff: false, stacks: 0, amount, turns, tick: 'start' });
    return [{ type: 'shield', source: u.uid, target: t.uid, amount }];
  }

  /**
   * Surge: what `u` using `skill` (as listed) on `t` also gives it: a status (+4 Movement this turn) and a shield. Only
   * supporting Mage spells count, on an ally other than the caster. Null when it gives nothing.
   */
  surgeOn(u: Unit, skill: SkillDef, t: Unit): { name: string; status?: { status: string; turns: number; stacks?: number }; shield: number; turns: number } | null {
    if (t === u || t.team !== u.team || skill.affects !== 'ally' || !MAGE_SPELLS.has(skill.id)) return null;
    const sk = this.passives(u).find((s) => s.allySpellStatus || s.allySpellShield);
    if (!sk) return null;
    return { name: sk.name, status: sk.allySpellStatus, shield: sk.allySpellShield ? this.shieldPoints(u, sk.allySpellShield, t) : 0, turns: sk.allySpellShield?.turns ?? 0 };
  }

  /** What `skill` heals: its share of the caster's M.Atk, plus (Emergency Heal) a share of `target`'s missing HP. */
  healAmount(caster: Unit, skill: SkillDef, target?: Unit): number {
    const missing = target ? target.stats.health - target.hp : 0;
    const maxHp = (skill.heal?.maxHpPct ?? 0) * (target ?? caster).stats.health;
    // Mender: their heals restore more.
    const k = caster.character.traits?.length ? traitMult(caster.character, 'healing') : 1;
    return Math.round(((skill.heal?.mAtk ?? 0) * this.stat(caster, 'mAtk') + (skill.heal?.missingHp ?? 0) * missing + maxHp) * k);
  }

  /** Damage `target`: shields absorb it first (unless `bypassShield`). A kill sets off the killer's passives (see onKill). */
  private dealDamage(target: Unit, amount: number, source: string | undefined, cause: DamageCause, bypassShield = false, damageType?: DamageType): BattleEvent[] {
    let absorbed = 0;
    if (!bypassShield) {
      for (const s of target.statuses) {
        if (s.id !== 'shield' || absorbed >= amount) continue;
        const take = Math.min(s.amount, amount - absorbed);
        s.amount -= take;
        absorbed += take;
      }
      target.statuses = target.statuses.filter((s) => s.id !== 'shield' || s.amount > 0);
    }
    // Unnatural Vigour: a Holy hit stops the regeneration until its next turn.
    if (this.strikeTags.length && this.passives(target).some((sk) => sk.regenBlockedBy && this.strikeTags.includes(sk.regenBlockedBy))) target.regenBlocked = true;
    let taken = amount - absorbed;
    // Undead Fortitude: once a battle, a blow that would drop it leaves it at 1 Health (not a Holy one).
    const fortitude = taken >= target.hp && target.hp > 1 && !target.fortitudeUsed && !this.strikeTags.includes('holy') && this.passiveFlag(target, 'surviveLethal');
    if (fortitude) {
      target.fortitudeUsed = true;
      taken = target.hp - 1;
    }
    target.hp = Math.max(0, target.hp - taken);
    target.lowestHp = Math.min(target.lowestHp, target.hp);
    const killed = target.hp === 0;
    if (killed) {
      target.alive = false;
      target.overwatch = null;
      this.breakEngagement(target);
    }
    const hit: BattleEvent = { type: 'damage', source, target: target.uid, amount: taken, absorbed, killed, cause, ...(damageType ? { damageType } : {}) };
    const events: BattleEvent[] = [hit];
    if (killed) events.push(...this.fall(target));
    if (fortitude) events.push({ type: 'passive', target: target.uid, name: this.passives(target).find((sk) => sk.surviveLethal)!.name, text: '1 HP' });
    const killer = killed && source ? this.units.find((x) => x.uid === source) : undefined;
    if (killer && killer.team !== target.team) killer.kills = (killer.kills ?? 0) + 1;
    if (killer) events.push(...this.onKill(killer, target));
    // Split: a slime that falls breaks into smaller ones around where it fell.
    if (killed && !target.spawned) {
      for (const sk of this.passives(target)) {
        const sp = sk.onDeathSpawn;
        if (!sp) continue;
        // Copies of itself by default, each with a share of its own max Health.
        const type = sp.type ?? target.character.enemyType;
        if (!type) continue;
        const healthPct = sp.type ? sp.healthPct : (sp.healthPct * target.stats.health) / ENEMIES[type].stats.health;
        events.push(...this.spawnAround(target, { type, count: sp.count, healthPct, name: sp.name }, target));
      }
    }
    return events;
  }

  /** Tags of the skill now landing (set around its hits: Holy stops regeneration and Undead Fortitude). */
  private strikeTags: string[] = [];

  /**
   * Bring `count` units of enemy type `type` onto the field on `team`'s side, on free tiles nearest `at` (Spawn Brood,
   * Split), each with `healthPct` of its type's Health (default all of it). They act from their side's next turn.
   */
  private spawnAround(owner: Unit, spec: { type: string; count: number; healthPct?: number; name?: string }, at: Point): BattleEvent[] {
    const free = this.freeTilesNear(at, spec.count);
    return free.map((p) => this.addUnit(owner, spec, p));
  }

  /** Up to `n` passable, empty tiles around `at`, nearest first (never `at` itself if someone stands there). */
  freeTilesNear(at: Point, n: number, radius = 2.9): Point[] {
    const out: Point[] = [];
    for (const p of this.circleTiles(at, radius)) {
      if (!passable(this.map, p.x, p.y) || this.unitAt(p.x, p.y)) continue;
      out.push(p);
    }
    out.sort((a, b) => dist(at, a) - dist(at, b) || a.y - b.y || a.x - b.x);
    return out.slice(0, n);
  }

  /** A unit of `spec.type` joins `owner`'s side on `p` (a summon). */
  private addUnit(owner: Unit, spec: { type: string; healthPct?: number; name?: string }, p: Point): BattleEvent {
    const c = makeEnemy(spec.type, ENEMIES[spec.type].level, this.rng);
    if (spec.name) c.name = spec.name;
    const u = makeUnit(c, owner.team, p);
    if (spec.healthPct !== undefined) {
      u.stats.health = Math.max(1, Math.round(u.stats.health * spec.healthPct));
      u.hp = u.stats.health;
      u.lowestHp = u.hp;
    }
    u.spawned = true;
    // It came in on its side's turn: it acts from that side's next turn.
    u.acted = true;
    u.ap = 0;
    u.moved = true;
    if (owner.posture) u.posture = owner.posture === 'idle' || owner.posture === 'wander' ? 'hunt' : owner.posture;
    this.units.push(u);
    this.startOfBattle(u);
    this.updateSightings();
    return { type: 'summon', source: owner.uid, target: u.uid };
  }

  /**
   * `killer` took down `victim`, an enemy: its passives fire. Assassin, Serial and Soul Reaper give it a status
   * (Serial only on its own turn, where the extra basic attack can be used), Bloodlust heals a share of max Health.
   */
  private onKill(killer: Unit, victim: Unit): BattleEvent[] {
    if (!killer.alive || killer.team === victim.team) return [];
    const events: BattleEvent[] = [];
    for (const sk of this.passives(killer)) {
      for (const a of sk.onKillStatus ?? []) {
        const def = STATUSES[a.status];
        if (!def || (def.ownTurnOnly && killer.team !== this.phase)) continue;
        // Serial: no more extra attacks once the next one would deal nothing.
        if (def.freeAttackFalloff && freeAttackScale(def.freeAttackFalloff, (killer.freeAttacksUsed ?? 0) + (killer.statuses.find((x) => x.id === def.id)?.stacks ?? 0)) <= 0) continue;
        const turns = a.turns || Infinity;
        const stacks = a.stacks ?? 1;
        if (def.stealth) {
          if (this.isRevealed(killer)) continue;
          // A fresh Stealth (the old one, e.g. Scout's, goes as the attack gives it away).
          killer.statuses = killer.statuses.filter((x) => !STATUSES[x.id]?.stealth);
        }
        const had = killer.statuses.find((x) => x.id === def.id);
        if (had && def.stacking) {
          had.stacks = Math.min(def.maxStacks ?? Infinity, had.stacks + stacks);
          had.turns = Math.max(had.turns, turns);
        } else if (had) had.turns = Math.max(had.turns, turns);
        else killer.statuses.push({ id: def.id, name: def.name, debuff: def.debuff, stacks: Math.min(def.maxStacks ?? Infinity, stacks), amount: 0, turns, tick: def.tick });
        events.push({ type: 'passive', target: killer.uid, name: sk.name, text: def.stealth ? 'Stealthed' : def.ownTurnOnly ? 'Extra Attack' : def.name });
      }
      if (sk.onKillHealPct) {
        if (!this.canHealWith(killer, sk)) continue;
        const hp = Math.min(killer.stats.health - killer.hp, Math.round(killer.stats.health * sk.onKillHealPct));
        killer.hp += hp;
        if (hp) killer.mp -= sk.healMana ?? 0;
        events.push({ type: 'passive', target: killer.uid, name: sk.name, text: hp ? `+${hp} HP` : sk.name });
      }
    }
    return events;
  }

  // ---- actions -------------------------------------------------------------------------

  /**
   * Use a skill on `tile`. `aim2` is the second pick of two-step skills: where a teleport strike appears (Flicker
   * Strike: a free tile next to the target), the direction tile for a push (Sonic Boom:
   * any tile; the push goes the 8-way direction from the target toward it), or the second target of a follow-up
   * (Blitz). Without it a push goes straight away from the user and a follow-up picks the nearest enemy it can reach.
   */
  perform(u: Unit, skillId: string, tile: Point, aim2?: Point): BattleEvent[] {
    try {
      return this.carryOut(u, skillId, tile, aim2);
    } finally {
      this.struckIn = null;
    }
  }

  /** From here on the skill `u` is using hits as it does in the crowd it stands in now, whoever falls or is thrown back. */
  private fixCrowd(u: Unit): void {
    this.struckIn = null;
    this.struckIn = { uid: u.uid, pcts: this.crowdPcts(u) };
  }

  /** The friend a heal or shield cast on `t` also goes to (Shared Light): the nearest one to it, the caster included, and of equally near ones the worst hurt. */
  sharedWith(t: Unit): Unit | undefined {
    return this.living(t.team).filter((a) => a !== t && !a.exited).sort((a, b) => dist(t, a) - dist(t, b) || a.hp / a.stats.health - b.hp / b.stats.health)[0];
  }

  /** The share of the heal or shield `skill` that also goes to someone else now (Shared Light: 0.5; 0 for none). */
  supportShare(u: Unit, skill: SkillDef): number {
    const st = skill.target === 'unit' && (skill.heal || skill.shield) ? this.statusWith(u, 'nextSupportShare') : undefined;
    return st ? STATUSES[st.id].nextSupportShare! : 0;
  }

  private carryOut(u: Unit, skillId: string, tile: Point, aim2?: Point): BattleEvent[] {
    this.actionSeq += 1;
    const skill = this.def(u, skillId);
    if (!skill) throw new Error(`Unknown skill ${skillId}`);
    if (!this.canAct(u)) throw new Error(`${u.character.name}'s turn is over`);
    if (skill.target === 'move') throw new Error('Use dash() to dash');
    if (skill.target === 'passive') throw new Error(`${skill.name} is a passive skill`);
    if (!this.skillIds(u).includes(skillId)) throw new Error(`${u.character.name} doesn't have ${skill.name}`);
    if (!this.canPay(u, skill)) throw new Error(u.bonusMove && u.ap >= 1 ? 'The free move from Hit and Run is for moving only' : `${skill.name} needs more AP`);
    if (!this.isReady(u, skillId)) throw new Error(`${skill.name} is on cooldown`);
    const switchingOff = !!skill.toggleStatus && this.isToggledOn(u, skill.toggleStatus);
    if (u.mp < this.skillMana(u, skill) && !switchingOff) throw new Error(`${skill.name} needs ${this.skillMana(u, skill)} mana`);
    if (this.usesLeft(u, skillId) === 0 && !switchingOff) throw new Error(`${skill.name} has no uses left this battle`);
    if (!this.isUsable(u, skillId)) throw new Error(`${skill.name} needs a weapon`);
    if (skill.mapsArea && !this.newToMap(u).length) throw new Error('Nothing new to map from here');
    const block = this.engagementBlock(u, skill, tile);
    if (block) throw new Error(block);
    if (!this.canTarget(u, skill, tile)) throw new Error('Target out of range');
    const bad = this.targetError(u, skill, tile);
    if (bad) throw new Error(bad);

    const events: BattleEvent[] = [];
    // Worked out before anything changes (Quick Cast and In the Zone lower it, and are used up when it's paid).
    const ap = this.apCost(u, skill);
    // The skill's own mana comes first, so per-hit costs during it (Arcane Weapon) only spend what's left.
    // Explosion! spends all of it.
    const spent = switchingOff ? 0 : this.manaSpent(u, skill);
    u.mp -= spent;
    // (The first spell after moving has been paid for: Manaflow waits for the next move.)
    if (skill.mana && SPELLS.has(skillId)) u.flow = false;
    // Shocked: the skill may fail, spending its AP, mana and cooldown for nothing. Toggles always work.
    const fail = skill.toggleStatus ? null : this.shockFail(u, skill.name);
    if (fail) {
      events.push(fail, ...this.payFor(u, skillId, true, ap));
      return events;
    }
    // Map Area: what it sees goes on the map, and that's all it does.
    if (skill.mapsArea) {
      const tiles = this.newToMap(u);
      for (const k of tiles) this.mapped.add(k);
      events.push({ type: 'mapped', source: u.uid, tiles: tiles.length, done: this.mapped.size / this.mappable.size }, ...this.payFor(u, skillId, true, ap));
      return events;
    }
    const origin = { x: u.x, y: u.y };
    // Stealth the unit has now (an attack gives it away below; Stealth a kill gives it, Assassin, stays).
    const stealthBefore = u.statuses.filter((st) => STATUSES[st.id]?.stealth);
    // Aim first (Flicker Strike picks its victim before it moves), then resolve.
    const aimed = skill.charge ? this.targetsOf(u, skill, tile) : null;
    // Serial's extra attacks deal less each time (worked out before paying for it counts this one).
    let used = this.atFreeAttackScale(u, skill, this.skillFor(u, skill));
    // Focus, Aim: the first attack after them ignores some of its targets' Armor, whenever it lands, and uses them up.
    const watches = !!skill.cone && !skill.cone.attack;
    const hurts = !!used.hits?.length || !!skill.zone?.hit || watches;
    const pen = hurts ? this.nextPen(u) : 0;
    if (pen) used = { ...used, hits: used.hits && withPen(used.hits, pen) };
    // Focus: nor does all of their Resist count, if it's only debuffs the skill brings.
    const curses = skill.affects !== 'ally' && [...(skill.applyStatus ?? []), ...(skill.zone?.applyStatus ?? [])].some((a) => STATUSES[a.status]?.debuff);
    const resistPen = hurts || curses ? Math.round(this.focusedPen(u) * 100) : 0;
    // Shared Light: used up by the first heal or shield after it.
    const share = this.supportShare(u, skill);
    // Disengage skills end the user's engagement first, with no opportunity attack.
    if (hasTag(skill, 'disengage')) {
      const opp = this.opponentOf(u);
      if (opp) {
        this.breakEngagement(u);
        events.push({ type: 'disengage', source: u.uid, target: opp.uid, reason: 'escaped' });
      }
    }
    for (const a of skill.selfStatus ?? []) events.push(...this.applyStatus(u, u, a.status, a.turns, a.stacks ?? 1, true));
    if (skill.loads) u.empty = u.empty?.filter((id) => id !== skill.loads);
    if (skill.restoreMana) {
      const back = Math.min(u.stats.mana - u.mp, Math.round(u.stats.mana * skill.restoreMana));
      u.mp += back;
      events.push({ type: 'passive', target: u.uid, name: skill.name, text: `+${back} MP` });
    }
    if (skill.switchMode) events.push(...this.setWeaponMode(u, u.weaponMode + 1));
    // Toggles: switch the status on (paying the mana) or off again (free). A weapon holds one enchantment at a time.
    if (skill.toggleStatus) {
      if (this.isToggledOn(u, skill.toggleStatus)) {
        // Cancelling a this-turn-only toggle (Quick Cast) before it's used refunds its mana and cooldown.
        if (STATUSES[skill.toggleStatus].thisTurnOnly) this.refundToggle(u, skill.toggleStatus);
        events.push(this.toggleOff(u, skill.toggleStatus));
      } else {
        const def = STATUSES[skill.toggleStatus];
        if (def.enchantment) for (const s of [...u.statuses]) if (s.id !== def.id && STATUSES[s.id]?.enchantment) events.push(this.toggleOff(u, s.id));
        // Most toggles stay on until switched off; Quick Cast only lasts the turn.
        u.statuses.push({ id: def.id, name: def.name, debuff: def.debuff, stacks: 1, amount: 0, turns: def.thisTurnOnly ? 1 : Infinity, tick: def.thisTurnOnly ? 'end' : def.tick });
        events.push({ type: 'toggle', target: u.uid, name: def.name, on: true });
        // Soul Ignition: switching on costs Health too.
        const hpCost = this.toggleHpCost(u, def.id);
        if (hpCost) events.push(...this.dealDamage(u, hpCost, u.uid, 'status', true));
      }
    }
    // Still next to the target after the charge (it can be stopped short)? Melee charges strike only then.
    let stoppedShort = false;
    if (skill.charge) {
      const before = events.length;
      stoppedShort = this.chargeTo(u, skill, tile, events, skill.teleport ? aim2 : undefined);
      used = afterRun(used, events.slice(before).filter((e) => e.type === 'move' && e.target === u.uid).length);
      if (!u.alive) {
        this.payFor(u, skillId, true, ap);
        return events;
      }
    } else if (skill.teleport) {
      u.x = tile.x;
      u.y = tile.y;
      this.onTheMove(u);
      events.push({ type: 'move', target: u.uid, from: origin, to: { ...tile }, kind: 'teleport' });
      events.push(...this.zoneHits(u, tile, 1));
    } else if ((skill.step || hasTag(skill, 'leap')) && skill.target === 'emptyTile') {
      if (skill.step) this.runTo(this.walk(u, tile.x === u.x && tile.y === u.y ? [] : [tile]), u, origin, events);
      else this.leapTo(u, tile, events);
      if (!u.alive) {
        this.payFor(u, skillId, true, ap);
        return events;
      }
    }
    // (A watch is kept from where it was set up.)
    if (u.x !== origin.x || u.y !== origin.y) u.overwatch = null;
    this.fixCrowd(u);
    if (skill.zone) {
      const { def, tiles: placed } = this.zoneOf(skill, tile)!;
      const doused = (def.element === 'ice' || def.element === 'water') && !def.delayed ? placed.find((p) => this.onFire(p)) : undefined;
      events.push(this.addZone(skillId, skill.name, u, def, placed, tile, spent, pen, resistPen));
      if (doused) events.push(...this.groundEvents('quenched', [{ spot: { at: doused }, what: 'Fire' }]));
      if (def.element === 'fire') events.push(...this.melt(placed));
      events.push(...this.stackGround(placed, def.element, def.castHits ?? 0, u.uid));
      // Some zones (Firestorm, Blizzard) hit everyone inside once as they land.
      const castHits = skill.zone.castHits ?? 0;
      if (castHits > 0) {
        const z = this.zones[this.zones.length - 1];
        if (z?.skillId === skillId && z.casterUid === u.uid) for (const t of this.living()) if (z.tiles.has(key(t.x, t.y))) events.push(...this.zoneHit(z, t, castHits));
      }
    }
    if (skill.cone && !skill.cone.attack) {
      u.overwatch = {
        skillId,
        tiles: new Set(this.watchTiles(u, skill, tile).map((p) => key(p.x, p.y))),
        interrupt: skill.cone.interrupt,
        los: skill.cone.los ?? this.skillLos(u, skill),
        // Without hits of its own, the watch fires the user's basic attack.
        hits: withPen(skill.hits ?? this.basicAttack(u).hits ?? [], pen),
        weapon: !skill.hits,
        how: hitKind(skill.hits ? skill : this.basicAttack(u)),
        ...(skill.knockback ? { knockback: skill.knockback } : {}),
        ...(skill.cone.perTile ? { perTile: skill.cone.perTile } : {}),
      };
      events.push({ type: 'overwatch', source: u.uid, skillId });
    }

    let targets = skill.toggleStatus ? [] : aimed ?? this.targetsOf(u, skill, tile);
    // Stopped on the way: the strike only lands on targets it still reaches.
    if (stoppedShort) targets = targets.filter((t) => dist(u, t) <= 1.5 + EPS);
    // Power Strike: whoever stands behind the target, picked before anyone is pushed or falls.
    const pierced = this.pierceVictim(u, used, tile);
    // Draft: fire already on the tiles hit spreads before the blast lands (so the Burning Ground of an Explosion it
    // sets off stays one tile).
    if (used.spreadFire) events.push(...this.spreadFire(u, this.areaTiles(u, used, tile), used.spreadFire));
    // Ambush: the first blow from Stealth lands harder.
    const ambush = stealthBefore.length ? this.passiveSum(u, 'stealthStrikeBonus') : 0;
    // Wind Up: so does the first weapon attack after it, which uses it up.
    const swung = this.isWeaponAttack(u, skill);
    const windUp = swung ? this.woundUp(u) : 0;
    const harder = (1 + ambush) * (1 + windUp);
    const landing = harder !== 1 && used.hits ? { ...used, hits: scaleHits(used.hits, harder) } : used;
    // What's on the ground where it lands, and the cover it strikes over (worked out before anything moves).
    const spots = used.zone?.delayed || (used.target === 'unit' && !this.landsAt(u, used, tile)) ? [] : this.groundHit(u, used, tile);
    this.strike(u, skill, landing, targets, events);
    events.push(...this.breakAll(spots, forceOf(used)));
    // Shared Light: some of it goes to the friend nearest whoever it was cast on too.
    const friend = share && targets[0] && u.alive ? this.sharedWith(targets[0]) : undefined;
    if (friend) {
      const part = shareOf(skill, share);
      this.strike(u, part, part, [friend], events);
    }
    if (skill.stabilize) for (const t of targets) {
      t.down!.state = 'stable';
      events.push({ type: 'stabilized', source: u.uid, target: t.uid, health: t.down!.health });
    }
    // Many Heads, Tail Spikes, Scatter: other enemies nearby take a hit too.
    if (used.extraTargets && u.alive) {
      const more = this.extraTargets(u, skill, targets);
      if (more.length) this.strike(u, skill, { ...landing, hits: used.extraTargets.hits ?? landing.hits }, more, events);
    }
    // Spawn Brood, Raise Dead.
    if (used.summon && u.alive) events.push(...this.summonFor(u, used.summon));
    // Heroic Leap: a stack of Heroic Guard per unit hit (allies too).
    const perHit = used.selfStatusPerUnitHit;
    const unitsHit = targets.filter((t) => t !== u).length;
    if (perHit && unitsHit && u.alive) events.push(...this.applyStatus(u, u, perHit.status, perHit.turns, unitsHit, true));
    if (pierced && pierced.alive && used.pierce) {
      const basic = this.basicAttack(u);
      for (const part of withPen(scaleHits(basic.hits ?? [], used.pierce), pen)) {
        if (!pierced.alive) break;
        events.push(...this.dealHit(u, pierced, part, 'skill', hitKind(used), used.pPenPct ?? 0));
      }
      // Weapon enchantments (Arcane Weapon) carry through too, at the weapon's ratio (not the follow-through's share).
      if (pierced.alive && this.isWeaponAttack(u, skill)) events.push(...this.weaponProcs(u, pierced, 'skill', hitKind(used), swingModifier(basic.hits)));
      events.push(...this.markHit(u, pierced));
    }
    // Arcane Flux: bounces on from the last unit hit.
    if (used.bounce && u.alive && targets.length) events.push(...this.bounceHits(u, used, targets[targets.length - 1]));

    // Knockback: push each surviving target away from the attacker, if there is room. Luring Song and Hook pull it in.
    if (used.knockback) for (const t of targets) if (t.alive) events.push(...this.pushUnit(t, dirTo(u, t), used.knockback, u));
    if (used.pull) for (const t of targets) if (t.alive && t !== u) events.push(...this.pushUnit(t, dirTo(t, u), this.pullTiles(u, t, used.pull)));
    // Sonic Boom: push the target the way the user picked.
    if (used.push) {
      for (const t of targets) {
        if (!t.alive) continue;
        const d = aim2 ? dirTo(t, aim2) : { x: 0, y: 0 };
        events.push(...this.pushUnit(t, d.x || d.y ? d : dirTo(u, t), used.push, u));
      }
    }

    // Blitz: break away for free, then charge the next enemy within range of where the last strike landed, as many
    // times as it has follow-ups (the player picks the first; later ones go for the nearest). Each enemy once.
    if (used.followUp && u.alive) {
      const struck: Unit[] = targets.slice(0, 1);
      for (let n = 0; n < used.followUp && u.alive; n++) {
        const opp = this.opponentOf(u);
        if (opp) {
          this.breakEngagement(u);
          events.push({ type: 'disengage', source: u.uid, target: opp.uid, reason: 'escaped' });
        }
        const next = this.followUpTarget(u, skill, struck, n === 0 ? aim2 : undefined);
        if (!next) break;
        const short = this.chargeTo(u, skill, next, events);
        const t2 = this.unitAt(next.x, next.y);
        if (!u.alive || !t2 || (short && dist(u, t2) > 1.5 + EPS)) break;
        this.fixCrowd(u);
        this.strike(u, skill, used, [t2], events);
        struck.push(t2);
      }
    }

    events.push(...this.separationEvents());
    // Attacking gives a Stealthed unit away.
    if (this.isAttack(used) && used.affects !== 'ally') u.statuses = u.statuses.filter((st) => !stealthBefore.includes(st));
    if (windUp) u.statuses = u.statuses.filter((st) => !STATUSES[st.id]?.nextWeaponAttackPct);
    if (pen || resistPen) u.statuses = u.statuses.filter((st) => !(STATUSES[st.id]?.nextAttackPen && (hurts || STATUSES[st.id]?.nextResistPen)));
    if (share) u.statuses = u.statuses.filter((st) => !STATUSES[st.id]?.nextSupportShare);
    if (!u.alive) u.acted = true;
    // Mana was paid up front (none when switching a toggle off); switching a toggle off doesn't restart its cooldown.
    events.push(...this.payFor(u, skillId, true, ap, switchingOff || !!skill.cooldownAfterOff, switchingOff));
    // Landing in sight (Teleport, Leap, a charge) or stepping out of Stealth alerts calm enemies at once.
    if (u.team === 'player') events.push(...this.alertOnSight(this.living('player')));
    this.updateSightings();
    return events;
  }

  /**
   * Charge (or teleport-strike) at the unit on `tile`, adding the move events. A charge runs there on its own feet,
   * tile by tile like a walk: enemy overwatch fires (and an interrupting watch, Frozen or an unseen enemy stops it)
   * and zones hit on the way. A teleport strike appears on `land` if it's one of its landings (the player's pick),
   * else on the closest. Returns true if it was stopped short.
   */
  private chargeTo(u: Unit, skill: SkillDef, tile: Point, events: BattleEvent[], land?: Point): boolean {
    const origin = { x: u.x, y: u.y };
    if (hasTag(skill, 'leap')) {
      const path = this.chargePath(u, tile, u, skill) ?? [];
      if (path.length) this.leapTo(u, path[path.length - 1], events);
      return false;
    }
    if (skill.teleport) {
      const picked = land && this.teleportLandings(u, tile).find((p) => p.x === land.x && p.y === land.y);
      const dest = picked ?? this.chargeDestination(u, tile, u, skill)!;
      if (dest.x !== u.x || dest.y !== u.y) {
        u.x = dest.x;
        u.y = dest.y;
        this.onTheMove(u);
        events.push({ type: 'move', target: u.uid, from: origin, to: dest, kind: 'teleport' });
        events.push(...this.zoneHits(u, dest, 1));
      }
      return false;
    }
    const walked = this.walk(u, this.chargePath(u, tile, u, skill) ?? []);
    // The cover it ran through.
    const crossed = this.movementRules(u).light ? [] : walked.path.map((to, i): Spot => ({ at: i ? walked.path[i - 1] : origin, to })).filter((s) => s.at.x === s.to!.x || s.at.y === s.to!.y);
    events.push(...this.breakAll(crossed, chargeForce(skill)));
    this.runTo(walked, u, origin, events);
    return walked.interrupted;
  }

  /** The events of a run `u` made with a skill (a charge, Sidestep): each step, and what it set off. */
  private runTo(walked: MoveResult, u: Unit, origin: Point, events: BattleEvent[]): void {
    for (const t of walked.triggers) if (t.index < 0) events.push(...t.events);
    let at = origin;
    walked.path.forEach((step, i) => {
      events.push({ type: 'move', target: u.uid, from: at, to: step, kind: 'charge' });
      at = step;
      for (const t of walked.triggers) if (t.index === i) events.push(...t.events);
    });
  }

  /**
   * Leap (Heroic Leap, Pounce) from where `u` stands to `dest`, in a straight line over terrain and units. Enemy
   * overwatch fires on the tiles it passes over that it could stand on (it can't stop a leap); zones only act where it
   * lands. Killed in the air, it falls where it was hit.
   */
  private leapTo(u: Unit, dest: Point, events: BattleEvent[]): void {
    const origin = { x: u.x, y: u.y };
    const shots: BattleEvent[] = [];
    this.onTheMove(u);
    for (const [i, p] of [...tilesBetween(origin, dest), dest].entries()) {
      if (!u.alive) break;
      if (!this.inMap(p) || !passable(this.map, p.x, p.y) || this.units.some((o) => o !== u && o.alive && o.x === p.x && o.y === p.y)) continue;
      u.x = p.x;
      u.y = p.y;
      shots.push(...this.triggerOverwatch(u, i + 1).events);
    }
    if (u.alive) {
      u.x = dest.x;
      u.y = dest.y;
      shots.push(...this.keepAway(u, origin));
    }
    events.push({ type: 'move', target: u.uid, from: origin, to: { x: u.x, y: u.y }, kind: 'leap' }, ...shots);
    if (shots.length) u.locked = true;
    if (u.alive) events.push(...this.zoneHits(u, dest, 1));
  }

  /**
   * Blitz's second target: the enemy on `aim2` if it can still be reached from where the user stands, else the
   * nearest one that can (never `first`). Null if there's none.
   */
  private followUpTarget(u: Unit, skill: SkillDef, struck: Unit[], aim2?: Point): Point | null {
    const options = this.followUpTargets(u, skill, struck);
    if (aim2) {
      const pick = options.find((p) => p.x === aim2.x && p.y === aim2.y);
      if (pick) return pick;
    }
    return options.length ? options.reduce((a, b) => (dist(u, b) < dist(u, a) - EPS ? b : a)) : null;
  }

  /**
   * Enemies a follow-up (Blitz) could charge next from `from`: in range, visible, reachable, and not already struck.
   * Used for the player's second pick (with `from` = where the first charge lands).
   */
  followUpTargets(u: Unit, skill: SkillDef, struck: Unit | Unit[] | undefined, from: Point = u): Point[] {
    const range = this.skillRange(u, skill);
    const done = Array.isArray(struck) ? struck : struck ? [struck] : [];
    return this.living().filter((t) => !done.includes(t) && t.team !== u.team && !this.hiddenFrom(u, t)
      && withinRange(dist(from, t), range) && this.chargePath(u, t, from, skill) !== null).map((t) => ({ x: t.x, y: t.y }));
  }

  /**
   * The skill lands on each target: its hits (and weapon on-hit effects), recoil, engagement, statuses, heals,
   * shields and cleanses, and the target striking back (Parry, Tooth for Tooth).
   */
  private strike(u: Unit, skill: SkillDef, used: SkillDef, targets: Unit[], events: BattleEvent[]): void {
    // Weapon attacks carry on-hit effects (Arcane Weapon): one per swing (Double Strike swings twice), each at the
    // weapon's basic-attack ratio, whatever the skill's own damage.
    const swings = this.isWeaponAttack(u, skill) ? this.swingDamages(u, used) : [];
    this.strikeTags = used.tags;
    for (const t of targets) {
      // Tooth for Tooth answers its opponent only (engaged before this attack).
      const wasEngaged = t !== u && t.engagedWith === u.uid;
      const parry = wasEngaged && used.hits?.length ? t.statuses.find((s) => STATUSES[s.id]?.parry) : undefined;
      // What it had before the blow (Concuss: Sundered).
      const had = new Set(t.statuses.map((s) => s.id));
      // Execute: scaled by the target's Health before the hit. Smite: more against Evil.
      const mult = this.hitMultiplier(used, t);
      const hits = scaleHits(used.hits ?? [], mult);
      const before = events.length;
      for (const part of hits) {
        if (!t.alive) break;
        events.push(...this.dealHit(u, t, part, 'skill', hitKind(used), used.pPenPct ?? 0));
      }
      // Life Drain: the user heals for a share of the damage its hits dealt.
      if (used.lifeSteal && u.alive && u.mp >= (used.healMana ?? 0)) {
        const dealt = events.slice(before).reduce((n, e) => n + (e.type === 'damage' && e.target === t.uid && e.source === u.uid ? e.amount : 0), 0);
        const amount = Math.min(u.stats.health - u.hp, Math.round(dealt * used.lifeSteal));
        if (amount > 0) {
          u.hp += amount;
          u.mp -= used.healMana ?? 0;
          events.push({ type: 'heal', source: u.uid, target: u.uid, amount });
        }
      }
      for (const mod of swings) if (t.alive) events.push(...this.weaponProcs(u, t, 'skill', hitKind(used), mod));
      if (hits.length && t.team !== u.team) u.struck = { ...u.struck, [t.uid]: (u.struck?.[t.uid] ?? 0) + 1 };
      if (parry) t.statuses = t.statuses.filter((s) => s !== parry);
      // Life-Risking Strike: the user pays if the target is still standing.
      if (skill.recoilIfSurvives && t.alive && u.alive) {
        events.push(...this.dealHit(u, u, skill.recoilIfSurvives, 'skill'));
        if (!u.alive) u.acted = true;
      }
      if (!t.alive) continue;
      if (parry && u.alive) events.push(...this.counter(t, u, 'Parry', STATUSES[parry.id].parry!.counter));
      if (wasEngaged && hits.length && u.alive && this.hasPassive(t, 'tooth_for_tooth')) events.push(...this.counter(t, u, 'Tooth for Tooth'));
      if (!t.alive || !u.alive) continue;
      // Engage (stealEngagement): an enemy engaged with someone else is pulled out of that engagement (no opportunity
      // attack: it didn't break away) and engages the user instead.
      if (used.stealEngagement && t.team !== u.team && !u.engagedWith && t.engagedWith && t.engagedWith !== u.uid) {
        const old = this.breakEngagement(t);
        if (old) events.push({ type: 'disengage', source: t.uid, target: old.uid, reason: 'stolen' });
      }
      // Engage: locks both units together, unless either is already engaged.
      const engages = hasTag(used, 'engage') || (used.engageWithin !== undefined && withinRange(dist(u, t), used.engageWithin));
      if (engages && t.team !== u.team && !u.engagedWith && !t.engagedWith) events.push(...this.engagePair(u, t));
      if (!t.alive) continue;
      // Deep Dents: every blow leaves Sunder's mark, and Sunder's own lasts as long.
      const mark = hits.length && t.team !== u.team ? this.attackStatus(u) : undefined;
      if (mark && !skill.applyStatus?.some((a) => a.status === mark.status)) events.push(...this.markHit(u, t));
      for (const a of skill.applyStatus ?? []) {
        if (a.ifStatus && !had.has(a.ifStatus)) continue;
        events.push(...this.applyStatus(u, t, a.status, a.status === mark?.status ? Math.max(a.turns, mark.ownTurns) : a.turns, a.stacks ?? 1, false, a.strength));
      }
      for (const sh of used.shiftStatus ?? []) events.push(...this.shiftStatus(u, t, sh.status, sh.stacks));
      if (skill.heal) {
        const amount = Math.min(this.healAmount(u, skill, t), t.stats.health - t.hp);
        t.hp += amount;
        events.push({ type: 'heal', source: u.uid, target: t.uid, amount });
        const healer = amount > 0 ? traitValueOf(u.character, 'healing') : null;
        if (healer) this.reveal(u, healer.id, events);
      }
      if (skill.shield) {
        events.push(...this.giveShield(u, t, 'Shield', this.shieldAmount(u, skill, t), skill.shield.turns));
      }
      if (skill.cleanse) {
        const removed = t.statuses.filter((s) => s.debuff).map((s) => s.name);
        t.statuses = t.statuses.filter((s) => !s.debuff);
        events.push({ type: 'cleanse', source: u.uid, target: t.uid, removed });
      }
      // Surge: spells on allies also speed them up and shield them.
      const surge = this.surgeOn(u, skill, t);
      if (surge?.status) events.push(...this.applyStatus(u, t, surge.status.status, surge.status.turns, surge.status.stacks ?? 1, true));
      if (surge?.shield) events.push(...this.giveShield(u, t, surge.name, surge.shield, surge.turns));
    }
    this.strikeTags = [];
  }

  /**
   * Bodies `u` could raise (Raise Dead): the dead (not units brought in mid-battle, raised already or bleeding out) within
   * `radius` whose tile is free, nearest first.
   */
  corpsesNear(u: Unit, radius: number): Unit[] {
    return this.units.filter((c) => !c.alive && !c.escaped && !c.surrendered && !c.exited && !c.spawned && !c.raised && (!c.down || c.down.state === 'dead')
      && withinRange(dist(u, c), radius) && passable(this.map, c.x, c.y) && !this.unitAt(c.x, c.y))
      .sort((a, b) => dist(u, a) - dist(u, b));
  }

  /** How many units a summon would bring in now (none: nothing to raise, or no room). */
  summonCount(u: Unit, spec: NonNullable<SkillDef['summon']>): number {
    if (spec.from === 'corpses') {
      const bodies = Math.min(spec.count, this.corpsesNear(u, spec.radius ?? 5).length);
      return Math.max(bodies, Math.min(spec.ground ?? 0, this.freeTilesNear(u, spec.ground ?? 0, 1.5).length));
    }
    return this.freeTilesNear(u, spec.count, 1.5).length;
  }

  /** Spawn Brood (next to the user) or Raise Dead (where the fallen lie). */
  private summonFor(u: Unit, spec: NonNullable<SkillDef['summon']>): BattleEvent[] {
    if (spec.from === 'corpses') {
      const raised = this.corpsesNear(u, spec.radius ?? 5).slice(0, spec.count).map((c) => {
        c.raised = true;
        return this.addUnit(u, { type: spec.type, healthPct: spec.healthPct }, { x: c.x, y: c.y });
      });
      // A Necromancer with no bodies near draws some up from the earth beside it.
      const more = Math.max(0, (spec.ground ?? 0) - raised.length);
      return [...raised, ...this.freeTilesNear(u, more, 1.5).map((p) => this.addUnit(u, { type: spec.type, healthPct: spec.healthPct }, p))];
    }
    return this.freeTilesNear(u, spec.count, 1.5).map((p) => this.addUnit(u, { type: spec.type, healthPct: spec.healthPct }, p));
  }

  /**
   * Arcane Flux: from `from` (the unit just hit), jump to the nearest other enemy within the bounce range (one the user's side
   * can see, never one already hit). Each jump does `falloff` less of the full damage (80%, 60%...), and it stops
   * before one that would do none (see bounceScales).
   */
  private bounceHits(u: Unit, used: SkillDef, from: Unit): BattleEvent[] {
    const b = used.bounce!;
    const events: BattleEvent[] = [];
    const hit = new Set<Unit>([from]);
    let at: Point = { x: from.x, y: from.y };
    let last = from;
    for (const scale of bounceScales(b.falloff)) {
      if (!u.alive) break;
      const next = this.living().filter((t) => t.team !== u.team && !hit.has(t) && !this.hiddenFrom(u, t) && dist(at, t) <= b.range + EPS)
        .sort((p, q) => dist(at, p) - dist(at, q))[0];
      if (!next) break;
      hit.add(next);
      events.push({ type: 'bounce', source: last.uid, target: next.uid, name: used.name });
      for (const part of scaleHits(used.hits ?? [], scale)) {
        if (!next.alive) break;
        events.push(...this.dealHit(u, next, part, 'skill', hitKind(used), used.pPenPct ?? 0, at));
      }
      events.push(...this.markHit(u, next));
      at = { x: next.x, y: next.y };
      last = next;
    }
    return events;
  }

  /** `a` engages `b`. Fighting Spirit: each side that has it hits the other with a free half-strength basic attack. */
  private engagePair(a: Unit, b: Unit): BattleEvent[] {
    this.engage(a, b);
    const events: BattleEvent[] = [{ type: 'engage', source: a.uid, target: b.uid }];
    for (const [x, y] of [[a, b], [b, a]] as const) {
      if (x.alive && y.alive && this.hasPassive(x, 'fighting_spirit')) events.push(...this.counter(x, y, 'Fighting Spirit'));
    }
    return events;
  }

  /**
   * A passive's free basic attack at half damage (Fighting Spirit, Tooth for Tooth), with weapon on-hit effects. It
   * ignores range, and never sets off another counter.
   */
  private counter(attacker: Unit, victim: Unit, name: string, scale = 0.5): BattleEvent[] {
    if (!attacker.alive || !victim.alive) return [];
    return [{ type: 'counter', source: attacker.uid, target: victim.uid, name }, ...this.freeBasic(attacker, victim, 'counter', scale)];
  }

  /**
   * Push `t` up to `tiles` tiles in direction `dir` (knockback, Sonic Boom). Walls, units, cover and ledges above it
   * stop it; over a ledge down it falls, is hurt as by one more tile, and stays there. Each tile it's
   * pushed onto counts as entering it: zones hit and enemy overwatch fires. Being moved breaks Stealth, and pushes it
   * out of an engagement: the old opponent gets a free basic attack (opportunity attack), once the push is over, or with
   * Lockdown right away: that stops the push there. Thrown into something by `by` (a pull has none), it's hurt for the
   * tiles that were left (see collisionDamage).
   */
  private pushUnit(t: Unit, dir: Point, tiles: number, by?: Unit): BattleEvent[] {
    const events: BattleEvent[] = [];
    if (!dir.x && !dir.y) return events;
    let moved = false;
    for (let i = 0; i < tiles && t.alive; i++) {
      const to = { x: t.x + dir.x, y: t.y + dir.y };
      if (this.stopsThrow(t, to) || this.unitAt(to.x, to.y)) {
        const crash = by && this.inMap(to) ? this.collisionDamage(t, tiles - i) : 0;
        if (by && crash) events.push(...this.dealDamage(t, crash, by.uid, 'collision', false, 'physical'));
        // A body is enough to break what's frail.
        if (this.stopsThrow(t, to)) events.push(...this.breakAll([...struckOver(this.map, to, t), { at: to }], BODY_FORCE));
        break;
      }
      events.push({ type: 'move', target: t.uid, from: { x: t.x, y: t.y }, to, kind: 'knockback' });
      const fell = this.fallsTo(t, to);
      t.x = to.x;
      t.y = to.y;
      // Being moved breaks Stealth at once, so the push can be seen by overwatch.
      if (!moved) t.statuses = t.statuses.filter((st) => !STATUSES[st.id]?.stealth);
      moved = true;
      if (fell) {
        const hurt = this.collisionDamage(t, 1);
        if (by && hurt) events.push(...this.dealDamage(t, hurt, by.uid, 'collision', false, 'physical'));
        if (!t.alive) break;
      }
      events.push(...this.zoneHits(t, to, 1));
      if (!t.alive) break;
      // Each tile it's pushed onto counts as entering it: enemy overwatch fires (an interrupting watch stops the push).
      const watch = this.triggerOverwatch(t);
      events.push(...watch.events);
      if (watch.interrupted) break;
      const holder = t.alive ? this.opponentOf(t) : null;
      if (fell || (holder && this.passiveFlag(holder, 'opportunityPin'))) break;
      // On ice it slides on: the tile costs the throw nothing.
      if (this.map.tiles[to.y][to.x] === 'ice') i--;
    }
    if (!moved) return events;
    const partner = t.alive ? this.opponentOf(t) : null;
    if (partner) {
      this.breakEngagement(t);
      events.push({ type: 'disengage', source: t.uid, target: partner.uid, reason: 'displaced' });
      events.push(...this.opportunityAttack(partner, t));
    }
    return events;
  }

  /**
   * Does something on the map stop a throw from `a` to `b` (a neighbour, maybe diagonally): solid ground, cover, a ledge
   * up? Thrown past a corner, only what's on both ways round it does.
   */
  private stopsThrow(a: Point, b: Point): boolean {
    if (!passable(this.map, b.x, b.y)) return true;
    const stops = (p: Point, q: Point) => lineBetween(this.map, p, q) && !this.fallsTo(p, q);
    if (a.x === b.x || a.y === b.y) return stops(a, b);
    const over = (c: Point) => stops(a, c) || stops(c, b);
    return over({ x: b.x, y: a.y }) && over({ x: a.x, y: b.y });
  }

  /** Is `b` a level or more below `a`? */
  private fallsTo(a: Point, b: Point): boolean {
    return this.map.heights !== undefined && heightAt(this.map, a) - heightAt(this.map, b) >= 1;
  }

  /**
   * What `t` takes when it's thrown into something with `left` tiles of the throw to go: a share of its max Health for
   * each (collision in stats.json), reduced by its Armor (and absorbed by shields) like Burn.
   */
  collisionDamage(t: Unit, left: number): number {
    const raw = t.stats.health * this.rules.collision.maxHealth * left;
    return raw > 0 ? Math.max(1, Math.round(raw * defenseMultiplier(this.stat(t, 'defense')))) : 0;
  }

  /**
   * Where a throw of `t` toward `dir` by `caster` (standing on `from`) would take it, tile by tile, and what it would
   * crash into (a unit, or what's in the way by its name) or whether it'd fall off a ledge, if either, for how much
   * (for previews and the AI). It stops after a tile when it's pushed off an opponent with Lockdown. Units the caster's
   * side can't see aren't given away.
   */
  pushEnd(t: Unit, dir: Point, tiles: number, caster: Unit, from: Point = caster): { path: Point[]; into?: Unit | string; falls?: boolean; damage: number } {
    const path: Point[] = [];
    if (!dir.x && !dir.y) return { path, damage: 0 };
    let at = { x: t.x, y: t.y };
    const holder = this.opponentOf(t);
    const stop = holder && this.passiveFlag(holder, 'opportunityPin') ? Math.min(tiles, 1) : tiles;
    for (let i = 0; i < stop; i++) {
      const to = { x: at.x + dir.x, y: at.y + dir.y };
      if (!this.inMap(to)) break;
      const occ = this.occupantFrom(caster, from, to);
      const into = this.stopsThrow(at, to) ? this.inTheWay(at, to) : occ && occ !== t && !this.hiddenFrom(caster, occ) ? occ : undefined;
      if (into) return { path, into, damage: this.collisionDamage(t, tiles - i) };
      path.push(to);
      if (this.fallsTo(at, to)) return { path, falls: true, damage: this.collisionDamage(t, 1) };
      at = to;
      if (this.map.tiles[to.y][to.x] === 'ice' && stop === tiles) i--;
    }
    return { path, damage: 0 };
  }

  /** The name of what stops a throw from `a` to `b` (see stopsThrow): "Rock", "Fence", "Ledge". */
  private inTheWay(a: Point, b: Point): string {
    if (!passable(this.map, b.x, b.y)) return terrainName(this.map, b);
    const cover = coverAgainst(this.map, b, a) ?? coverAgainst(this.map, a, b);
    return cover?.name ?? 'Ledge';
  }

  /**
   * Move `stacks` stacks of a status the target already has (nothing if it doesn't): more (Draft fans a Burn, Rain
   * deepens a Chill; resisted like any debuff) or fewer (Rain dampens a Burn).
   */
  private shiftStatus(source: Unit, t: Unit, id: string, stacks: number): BattleEvent[] {
    const have = t.statuses.find((s) => s.id === id);
    if (!have || !t.alive || stacks === 0) return [];
    if (stacks > 0) return this.applyStatus(source, t, id, have.turns, stacks);
    have.stacks += stacks;
    if (have.stacks <= 0) t.statuses = t.statuses.filter((s) => s !== have);
    return [{ type: 'status', source: source.uid, target: t.uid, name: `${have.name} ${stacks}` }];
  }

  /**
   * Apply a status. Debuffs can be shrugged off: a Resist roll (see resistChance) per stack, unless the target is
   * immune to them.
   */
  private applyStatus(source: Unit, t: Unit, id: string, turns: number, stacks: number, unresisted = false, strength = 1): BattleEvent[] {
    const def = STATUSES[id];
    if (!t.alive) return [];
    // Several stacks of a resistible debuff (Ignite: 2 Burn) each roll Resist on their own, one after the other.
    if (stacks > 1 && def.debuff && def.stacking && !unresisted && !def.unresisted) {
      const events: BattleEvent[] = [];
      for (let i = 0; i < stacks; i++) events.push(...this.applyStatus(source, t, id, turns, 1));
      return events;
    }
    // Tough It Out: no debuffs from others while it lasts.
    if (def.debuff && !unresisted && (t.statuses.some((s) => STATUSES[s.id]?.debuffImmune) || this.passiveFlag(t, 'debuffImmune'))) {
      return [{ type: 'resist', source: source.uid, target: t.uid, name: def.name, chance: 100, immune: true }];
    }
    if (def.debuff && !unresisted && !def.unresisted) {
      const plain = resistChance(penetrate(this.stat(t, 'resist'), source.team === t.team ? 0 : this.focusedPen(source) * 100, 0), this.rules.defenseScale);
      // Hedge Witch: their curses ignore part of the Resist. Northerner: the cold is easier to shake off.
      const pen = this.resistPenOf(source, t);
      const witch = pen ? traitValueOf(source.character, 'resistPen') : null;
      const cursed = resistChance(penetrate(this.stat(t, 'resist'), pen * 100, 0), this.rules.defenseScale);
      const tough = traitsOf(t.character).find((x) => TRAITS[x].resistMore?.statuses.includes(id));
      const n = tough ? TRAITS[tough].resistMore!.mult : 1;
      const chance = Math.min(1, cursed * n);
      if (plain > 0) {
        let roll = this.rng();
        // Afflictor: resisted, it rolls once more.
        const again = roll < chance && this.rollsAgain(source, t);
        if (again) {
          roll = this.rng();
          if (roll >= chance) return [...this.rerolled(source), ...this.applyStatus(source, t, id, turns, stacks, true, strength)];
        }
        if (roll < chance) {
          const events: BattleEvent[] = [{ type: 'resist', source: source.uid, target: t.uid, name: def.name, chance: Math.round((again ? chance * chance : chance) * 100) }];
          // Resisted only thanks to the trait: it shows.
          if (tough && roll >= cursed) this.reveal(t, tough, events);
          return events;
        }
        // It would have been resisted but for the trait: it lands, and the trait shows.
        if (witch && roll < Math.min(1, plain * n)) {
          const events = this.applyStatus(source, t, id, turns, stacks, true, strength);
          this.reveal(source, witch.id, events);
          return events;
        }
      }
    }
    // Revealed units can't be Stealthed.
    if (def.stealth && this.isRevealed(t)) return [];
    // Instant statuses (Explosion) do their damage now and aren't kept. Explosion also sets the ground on fire.
    if (def.instantDamagePctMaxHp) {
      const events: BattleEvent[] = [{ type: 'status', source: source.uid, target: t.uid, name: def.name }, ...this.statusDamage(t, def.instantDamagePctMaxHp, def.mitigated, source.uid, id)];
      events.push(...this.zoneUnder(source, t, id));
      return events;
    }
    const existing = t.statuses.find((s) => s.id === id);
    // Past its stack cap the status turns into its overflow (Chilled x3 -> Frozen, Burn x3 -> Explosion).
    const have = existing?.stacks ?? 0;
    if (def.stacking && def.overflow && def.maxStacks !== undefined && have + stacks > def.maxStacks) {
      t.statuses = t.statuses.filter((s) => s.id !== id);
      const events = this.applyStatus(source, t, def.overflow.status, def.overflow.turns, 1, true);
      // Steeled: more Resist for a while, so the next 3rd stack is harder to land.
      if (t.alive) {
        for (const [gid, g] of Object.entries(STATUSES)) if (g.overflowGuard) events.push(...this.applyStatus(t, t, gid, g.overflowGuard.turns, 1, true));
      }
      return events;
    }
    // Decaying statuses (Burn, Chilled) last until their stacks run out, not a number of turns; Quick Cast until used.
    const lasts = def.decay ? Infinity : turns;
    if (existing && !def.separate) {
      if (def.stacking) existing.stacks += stacks;
      existing.turns = Math.max(existing.turns, lasts);
      // (The stronger one counts.)
      if (strength > (existing.strength ?? 1)) existing.strength = strength;
    } else {
      t.statuses.push({ id, name: def.name, debuff: def.debuff, stacks: def.stacking ? stacks : 1, amount: 0, turns: lasts, tick: def.tick, ...(strength === 1 ? {} : { strength }) });
    }
    // Taunted: tied to whoever applied it (a new Challenge moves it).
    if (def.taunt) t.statuses.find((s) => s.id === id)!.source = source.uid;
    // Caster-scaled bonuses (Protection) use the caster's stat now; a recast keeps the bigger one.
    const sc = def.casterScaled;
    if (sc) {
      const status = t.statuses.find((s) => s.id === id)!;
      status.amount = Math.max(status.amount, this.scaledStatusAmount(source, id));
    }
    // Revealed: Stealth is gone.
    if (def.reveals) t.statuses = t.statuses.filter((s) => !STATUSES[s.id]?.stealth);
    const now = t.statuses.filter((s) => s.id === id).pop()!;
    return [
      { type: 'status', source: source.uid, target: t.uid, name: def.stacking ? `${def.name} x${now.stacks}` : def.name },
      ...(existing ? [] : this.zoneUnder(source, t, id)),
    ];
  }

  /** What a status leaves on the ground under the unit it landed on: an Explosion burns it, Frozen ices it over. */
  private zoneUnder(source: Unit, t: Unit, id: string): BattleEvent[] {
    const def = STATUSES[id];
    if (!def.zone) return [];
    const { element, name } = def.zone;
    const under = this.zoneTiles(def.zone, t);
    const melted = element === 'fire' ? this.melt(under) : [];
    const doused = element === 'ice' ? under.find((p) => this.onFire(p)) : undefined;
    const tiles = this.takesOn(def.zone, under);
    // A Firestorm or Blizzard there goes on (and leaves the same ground when it's over).
    const bare = tiles.filter((p) => !this.zonesAt(p).some((z) => z.element === element && z.def.leaves));
    const laid = bare.length ? [this.addZone(`status:${id}`, name ?? def.name, source, def.zone, bare)] : [];
    return [...melted, ...laid, ...(doused ? this.groundEvents('quenched', [{ spot: { at: doused }, what: 'Fire' }]) : [])];
  }

  /** The tiles a ground can lie on: where someone could stand, and not on water if it's fire. */
  private takesOn(ground: ZoneDef, tiles: Point[]): Point[] {
    return tiles.filter((p) => passable(this.map, p.x, p.y) && (ground.element !== 'fire' || this.map.tiles[p.y][p.x] !== 'river'));
  }

  /** A storm (Firestorm, Blizzard) ran out: the ground it leaves on the tiles it still covered. */
  private aftermath(z: Zone): BattleEvent[] {
    const ground = z.def.leaves;
    const tiles = ground ? this.takesOn(ground, [...z.tiles].map(tileOf)) : [];
    if (!ground || !tiles.length) return [];
    const name = ground.name ?? z.name;
    this.paintZone({ skillId: `after:${z.skillId}`, name, element: ground.element, casterUid: z.casterUid, team: z.team, tiles: new Set(), turnsLeft: ground.turns, def: ground }, tiles);
    return [{ type: 'zone', source: z.casterUid, name, tiles, after: z.name }];
  }

  /** Afflictor's second roll came through. */
  private rerolled(source: Unit): BattleEvent[] {
    const name = this.passives(source).find((sk) => sk.rerollStatus)!.name;
    return [{ type: 'passive', target: source.uid, name, text: name }];
  }

  /** The share of a status's damage (Burn, Poison) that gets through to `u`: less with Armor, if it's reduced by it. */
  statusDamageShare(u: Unit, mitigated: boolean | undefined): number {
    return mitigated ? defenseMultiplier(this.stat(u, 'defense')) : 1;
  }

  /**
   * Damage from a status (a Burn tick, an Explosion): `pct` of max Health. Mitigated statuses are reduced by
   * Armor and absorbed by shields like a hit; others ignore both.
   */
  private statusDamage(u: Unit, pct: number, mitigated: boolean | undefined, source?: string, status?: string): BattleEvent[] {
    // Northerner: Burn and Explosion hurt more.
    const weak = status ? traitsOf(u.character).find((t) => TRAITS[t].statusDamage?.statuses.includes(status)) : undefined;
    const raw = u.stats.health * pct * (weak ? TRAITS[weak].statusDamage!.mult : 1);
    const amount = Math.max(1, Math.round(raw * this.statusDamageShare(u, mitigated)));
    const events: BattleEvent[] = [];
    if (weak) this.reveal(u, weak, events);
    return [...events, ...this.dealDamage(u, amount, source, 'status', !mitigated)];
  }

  /**
   * Statuses that tick at the `when` of the unit's turn: damage over time first (Burn at the end, Poison at the start),
   * then one turn less (or one stack less for decaying ones), dropping any that ran out.
   */
  private tickStatuses(u: Unit, when: 'start' | 'end'): BattleEvent[] {
    const events: BattleEvent[] = [];
    for (const s of u.statuses) {
      if (s.tick !== when) continue;
      const def = STATUSES[s.id];
      if (def?.damagePctMaxHpPerStack && u.alive) events.push(...this.statusDamage(u, def.damagePctMaxHpPerStack * statusStrength(s), def.mitigated, undefined, s.id));
      this.tickStatus(s);
      // Quick Cast unused at the end of the turn: it switches off, refunded like a cancel.
      if (def?.thisTurnOnly && !this.stillActive(s)) {
        this.refundToggle(u, s.id);
        events.push({ type: 'toggle', target: u.uid, name: s.name, on: false, reason: 'turn' });
      }
      // Hit and Run unused (the turn ended with Wait, Overwatch or End Turn): its mana and cooldown come back.
      if (def?.refundIfUnused && !this.stillActive(s)) {
        const id = this.skillIds(u).find((sid) => this.def(u, sid).applyStatus?.some((a) => a.status === s.id));
        if (id) {
          u.mp = Math.min(u.stats.mana, u.mp + this.skillMana(u, this.def(u, id)));
          delete u.cooldowns[id];
          this.refundUse(u, id);
        }
        events.push({ type: 'toggle', target: u.uid, name: s.name, on: false, reason: 'turn' });
      }
    }
    u.statuses = u.statuses.filter((s) => this.stillActive(s));
    return events;
  }

  /** A status ticks (start or end of the unit's turn): one turn less, or one stack less for decaying ones (Burn, Chilled). */
  private tickStatus(s: Status): void {
    if (STATUSES[s.id]?.decay) s.stacks -= 1;
    else s.turns -= 1;
  }

  /** Statuses that are still running (turns left; decaying ones also need stacks left). */
  private stillActive(s: Status): boolean {
    return s.turns > 0 && (!STATUSES[s.id]?.decay || s.stacks > 0);
  }

  // ---- toggles and weapon on-hit effects (Arcane Weapon) -------------------------------

  /** The unit's active toggle statuses with a weapon on-hit effect. */
  private weaponOnHits(u: Unit): Status[] {
    return u.statuses.filter((s) => STATUSES[s.id]?.weaponOnHit || STATUSES[s.id]?.weaponOnHitStatus);
  }

  /** Is `s` (as listed, not resolved) a weapon attack: the weapon's basic attack (any mode) or a 'weapon' skill? */
  isWeaponAttack(u: Unit, s: SkillDef): boolean {
    const raw = this.rawBasic(u);
    return s.id === raw.id || !!raw.modes?.includes(s.id) || (hasTag(s, 'weapon') && (!s.cone || !!s.cone.attack));
  }

  /** A cancellable toggle (Quick Cast) is off unused: the skill's mana comes back and its cooldown is cleared. */
  private refundToggle(u: Unit, statusId: string): void {
    const id = this.skillIds(u).find((sid) => this.def(u, sid).toggleStatus === statusId);
    if (!id) return;
    u.mp = Math.min(u.stats.mana, u.mp + this.skillMana(u, this.def(u, id)));
    delete u.cooldowns[id];
    this.refundUse(u, id);
  }

  /** A refunded skill gives its use back (limited-use skills). */
  private refundUse(u: Unit, id: string): void {
    if (u.used[id]) u.used[id] -= 1;
  }

  /** Is this skill a toggle that's on and can be cancelled for a refund (Quick Cast, before it's used)? */
  isCancellable(u: Unit, s: SkillDef): boolean {
    return !!s.toggleStatus && !!STATUSES[s.toggleStatus]?.thisTurnOnly && this.isToggledOn(u, s.toggleStatus);
  }

  /** Switch a toggle status off (out of mana, or the unit used the skill again). */
  private toggleOff(u: Unit, id: string, reason?: 'mana' | 'health'): BattleEvent {
    u.statuses = u.statuses.filter((s) => s.id !== id);
    // Soul Ignition: its cooldown starts now.
    const sid = this.skillIds(u).find((x) => this.def(u, x).toggleStatus === id && this.def(u, x).cooldownAfterOff);
    if (sid) u.cooldowns[sid] = this.def(u, sid).cooldown;
    return { type: 'toggle', target: u.uid, name: STATUSES[id].name, on: false, ...(reason ? { reason } : {}) };
  }

  /**
   * The weapon ratio (see swingModifier) for each swing of a weapon attack as `u` uses it: one per swing. A skill with
   * its own hits (Charge, Backstab) swings once at the ratio of the unit's basic attack.
   */
  private swingDamages(u: Unit, used: SkillDef): number[] {
    return used.swingDamage ?? [swingModifier(this.weaponBasic(u, used).hits)];
  }

  /**
   * The basic attack a weapon skill swings or takes its enchantment ratio from: a bow's Melee mode for a Melee skill
   * (Circle Swing, Backstab, Charge), whatever mode is selected; otherwise the basic attack as the unit uses it now.
   */
  private weaponBasic(u: Unit, s: SkillDef): SkillDef {
    const mode = forcedMode(s);
    const forced = mode ? modeWithTag(this.rawBasic(u), mode) : undefined;
    return forced ? resolveWeaponSkill(forced, weaponOf(u.character)) : this.basicAttack(u);
  }

  /**
   * A weapon attack landed on `t` (one per swing): each active on-hit effect adds its hit, paying its mana.
   * Without the mana for it, the effect switches off. `mod`: the weapon's basic-attack ratio (see swingModifier): it
   * scales the extra hit, its mana (procCost) and the chance to apply the effect's statuses (at most 100%, before
   * Resist).
   */
  private weaponProcs(u: Unit, t: Unit, cause: DamageCause, how: HitKind = 'blow', mod = 1): BattleEvent[] {
    const events: BattleEvent[] = [];
    for (const s of this.weaponOnHits(u)) {
      if (!t.alive || !u.alive) break;
      const def = STATUSES[s.id];
      const cost = this.manaCost(u, procCost(def.manaPerHit, mod));
      if (u.mp < cost) {
        events.push(this.toggleOff(u, s.id, 'mana'));
        continue;
      }
      u.mp -= cost;
      if (def.weaponOnHit) events.push(...this.dealHit(u, t, scaleHits([def.weaponOnHit], mod)[0], cause, how));
      // Fire Weapon / Ice Weapon: a stack of Burn / Chilled with each hit, sure on a full swing (rolled below it).
      for (const a of def.weaponOnHitStatus ?? []) {
        if (!t.alive) continue;
        if (mod < 1 && this.rng() >= mod) {
          // Afflictor: a miss rolls once more too.
          if (!this.rollsAgain(u, t) || this.rng() >= mod) continue;
          events.push(...this.rerolled(u));
        }
        events.push(...this.applyStatus(u, t, a.status, a.turns, a.stacks ?? 1));
      }
    }
    return events;
  }

  /** Extra damage each swing of a weapon attack (its damage modifiers) would add on `target` (for previews), as hits. */
  private procParts(u: Unit, swings: number[], reserved = 0): DamagePart[] {
    const out: DamagePart[] = [];
    let mp = u.mp - reserved; // the skill's own mana is paid first
    for (const mod of swings) {
      for (const s of this.weaponOnHits(u)) {
        const def = STATUSES[s.id];
        const cost = this.manaCost(u, procCost(def.manaPerHit, mod));
        if (mp < cost || !def.weaponOnHit) continue;
        mp -= cost;
        out.push(scaleHits([def.weaponOnHit], mod)[0]);
      }
    }
    return out;
  }

  /** Is this toggle status on? */
  isToggledOn(u: Unit, statusId: string): boolean {
    return u.statuses.some((s) => s.id === statusId);
  }

  // ---- turn flow --------------------------------------------------------------------

  /**
   * Start a team's turn: reset actions, tick cooldowns, drop old overwatch, and
   * tick status effects (Burn damages now; durations count the unit's own turns).
   */
  private beginPhase(team: Team): BattleEvent[] {
    this.phase = team;
    const events: BattleEvent[] = [];
    // The enemy AI (only: the player gets nothing it can't see) learns where the party stood when its last turn began:
    // a turn out of date, and never where Stealthed units were. Units it can see now are noted where they really are
    // (updateSightings below).
    if (team === 'enemy') {
      for (const f of this.living('player')) {
        const at = this.turnStart.get(f.uid);
        if (at) this.lastSeen.enemy.set(f.uid, at);
      }
      events.push(...this.wakeEnemies());
    } else {
      for (const u of this.living('player')) {
        if (this.isStealthed(u)) this.turnStart.delete(u.uid);
        else this.turnStart.set(u.uid, { x: u.x, y: u.y });
      }
    }
    // Wind-ups (Brutalize) land at the start of their caster's next turn, on whoever stands there, then end.
    for (const z of this.zones) {
      if (z.team !== team || !z.def.delayed) continue;
      if (this.unit(z.casterUid).alive) {
        for (const t of this.living()) if (z.tiles.has(key(t.x, t.y))) events.push(...this.zoneHit(z, t, 1), ...this.markHit(this.unit(z.casterUid), t));
        // The blow lands on what's there too.
        const skill = SKILLS[z.skillId];
        if (skill && z.center) events.push(...this.breakAll(this.blowOn(skill, z.center, this.unit(z.casterUid)), forceOf(skill)));
      }
      z.turnsLeft = 0;
    }
    for (const z of this.zones) if (z.team === team) z.turnsLeft -= 1;
    const over = this.zones.filter((z) => z.turnsLeft <= 0);
    this.zones = this.zones.filter((z) => z.turnsLeft > 0);
    for (const z of over) events.push(...this.aftermath(z));
    this.keepBurning();
    for (const u of this.units) {
      u.keptAway = false;
      u.struck = undefined;
    }
    for (const u of this.living(team)) {
      u.ap = AP_PER_TURN;
      u.moved = false;
      u.walked = false;
      u.acted = false;
      u.locked = false;
      u.startPos = { x: u.x, y: u.y };
      u.undoBlock = undefined;
      u.overwatch = null;
      u.bonusMove = false;
      u.freeAttacksUsed = 0;
      for (const k of Object.keys(u.cooldowns)) u.cooldowns[k] = Math.max(0, u.cooldowns[k] - 1);
      // Mana Core: a share of the missing mana comes back.
      for (const sk of this.passives(u)) {
        const back = sk.manaRegenMissing ? Math.round((u.stats.mana - u.mp) * sk.manaRegenMissing) : 0;
        if (back > 0) {
          u.mp = Math.min(u.stats.mana, u.mp + back);
          events.push({ type: 'passive', target: u.uid, name: sk.name, text: `+${back} MP` });
        }
      }
      events.push(...this.tickStatuses(u, 'start'));
      events.push(...this.turnPassives(u));
      // Toggles cost mana (Soul Ignition: and Health) every turn to keep up; they switch off when the unit can't pay.
      for (const s of [...u.statuses]) {
        const upkeep = this.manaCost(u, STATUSES[s.id]?.manaPerTurn ?? 0);
        const hpCost = this.toggleHpCost(u, s.id);
        if ((!upkeep && !hpCost) || !u.alive) continue;
        if (u.mp < upkeep) events.push(this.toggleOff(u, s.id, 'mana'));
        else if (hpCost && u.hp <= hpCost) events.push(this.toggleOff(u, s.id, 'health'));
        else {
          u.mp -= upkeep;
          if (hpCost) events.push(...this.dealDamage(u, hpCost, u.uid, 'status', true));
        }
      }
      // Frozen: the movement AP is lost this turn.
      if (this.isFrozen(u)) {
        u.ap -= 1;
        u.moved = true;
      }
      u.basicDash = undefined;
      // Staggered (Sucker Punch): AP lost, the movement AP first.
      const loss = u.statuses.reduce((n, s) => n + (STATUSES[s.id]?.apLoss ?? 0) * (s.strength ?? 1), 0);
      for (let i = 0; i < loss && u.ap > 0; i++) {
        u.ap -= 1;
        u.moved = true;
      }
      if (!u.alive) u.acted = true;
    }
    // Whoever fell as the turn began (Poison) has the whole turn ahead of them: its end counts.
    for (const u of this.bleeding(team)) u.down!.fresh = false;
    this.updateSightings();
    return events;
  }

  /**
   * Passives at the start of a unit's turn: Unnatural Vigour heals (unless a Holy hit stopped it), Aura of Dread
   * frightens enemies nearby, and Nimble Escape or Aggressive give their status (Aggressive every third turn).
   */
  private turnPassives(u: Unit): BattleEvent[] {
    const events: BattleEvent[] = [];
    for (const sk of this.passives(u)) {
      if (!u.alive) break;
      if (sk.regenPct) {
        const blocked = u.regenBlocked || !this.canHealWith(u, sk);
        const amount = blocked ? 0 : Math.min(u.stats.health - u.hp, Math.round(u.stats.health * sk.regenPct));
        if (amount > 0) {
          u.hp += amount;
          u.mp -= sk.healMana ?? 0;
          events.push({ type: 'passive', target: u.uid, name: sk.name, text: `+${amount} HP` });
        }
      }
      if (sk.aura) {
        for (const t of this.living()) {
          if (t.team === u.team || !withinRange(dist(u, t), sk.aura.radius)) continue;
          events.push(...this.applyStatus(u, t, sk.aura.status, sk.aura.turns, 1));
        }
      }
      const ts = sk.turnStatus;
      if (ts && (this.round - 1) % (ts.every ?? 1) === 0) events.push(...this.applyStatus(u, u, ts.status, ts.turns, 1, true));
    }
    u.regenBlocked = false;
    return events;
  }

  /** End the current team's turn; returns events from the start of the next turn (e.g. Burn). */
  endPhase(): BattleEvent[] {
    // Effects that last "through" the unit's turn (Slow, Chilled, Frozen) count down first, so the end-of-turn zone hits
    // below (and anything they freeze) carry over into the unit's next turn instead of wearing off at once.
    const events: BattleEvent[] = [];
    for (const u of this.living(this.phase)) events.push(...this.quench(u), ...this.tickStatuses(u, 'end'));
    // Units ending their turn inside a zone are hit (Firestorm: twice).
    for (const u of this.living(this.phase)) {
      for (const z of this.zonesAt(u)) events.push(...this.zoneHit(z, u, z.def.endTurnHits));
    }
    if (this.phase === 'player') events.push(...this.bleedOut());
    const next: Team = this.phase === 'player' ? 'enemy' : 'player';
    if (next === this.firstTeam) {
      events.push(...this.plunder(), ...this.groundTurn());
      this.round += 1;
      events.push(...this.raidOn());
    }
    return [...events, ...this.beginPhase(next)];
  }

  /**
   * As a round begins (Defense): the next wave of raiders comes in if it's due, each at the free tile nearest its own.
   * They act from the enemy's next turn.
   */
  private raidOn(): BattleEvent[] {
    const waves = this.options.waves;
    if (!waves || !this.waiting.length) return [];
    if (!this.living('enemy').length) this.nextWaveAt = Math.min(this.nextWaveAt, this.round + waves.rest - 1);
    if (this.round < this.nextWaveAt) return [];
    const wave = Math.min(...this.waiting.map((u) => u.wave!));
    const now = this.waiting.filter((u) => u.wave === wave);
    this.waiting = this.waiting.filter((u) => u.wave !== wave);
    for (const u of now) {
      const at = !this.unitAt(u.x, u.y) ? u : this.freeTilesNear(u, 1, 6)[0] ?? u;
      Object.assign(u, { x: at.x, y: at.y, startPos: { x: at.x, y: at.y } });
      this.units.push(u);
      this.startOfBattle(u);
    }
    this.wavesCome += 1;
    this.nextWaveAt = this.waiting.length ? this.round + waves.every : Infinity;
    this.updateSightings();
    return [{ type: 'wave', raiders: now.map((u) => u.uid), n: this.wavesCome, of: this.waveCount }];
  }

  /** Is a party member standing in the village (Defense)? Then nothing is plundered. */
  villageHeld(): boolean {
    return this.living('player').some((u) => this.village.has(key(u.x, u.y)));
  }

  /**
   * End of a round (Defense): with no party member in the village, every raider standing in it carries off
   * options.plunderPerRaider of it.
   */
  private plunder(): BattleEvent[] {
    if (!this.village.size || this.villageHeld()) return [];
    const raiders = this.living('enemy').filter((u) => this.village.has(key(u.x, u.y)));
    if (!raiders.length || this.plundered >= 1) return [];
    const amount = Math.min(1 - this.plundered, raiders.length * (this.options.plunderPerRaider ?? 0.1));
    this.plundered += amount;
    return [{ type: 'plunder', raiders: raiders.map((u) => u.uid), amount, left: 1 - this.plundered }];
  }
}

// ---- encounter setup ------------------------------------------------------------------

/** A loadout by weight, from one roll `x` in [0, 1): each takes its weight's share of the range, in order. */
export function pickLoadout<T extends { weight: number }>(loadouts: readonly T[], x: number): T {
  const total = loadouts.reduce((t, l) => t + l.weight, 0);
  let at = x * total;
  for (const l of loadouts) {
    at -= l.weight;
    if (at < 0) return l;
  }
  return loadouts[loadouts.length - 1];
}

/**
 * Build one enemy of a type, shown at `level` (its type's level: what one adventurer duels it at). Humanoid types pick
 * a loadout (gear, name and extra skills); a human's gear is a tier below an adventurer's of that level (humanGearQuality).
 * Its stats are its type's, whatever the level and gear.
 */
export function makeEnemy(type: string, level: number, rng: Rng): Character {
  const def = ENEMIES[type];
  const loadout = def.loadouts.length ? pickLoadout(def.loadouts, rng()) : undefined;
  const id = newId('e');
  const quality = () => (def.adventurer ? humanGearQuality(level, rng()) : def.gearQuality);
  return {
    id,
    name: loadout?.name ?? def.name,
    level,
    xp: 0,
    enemyType: type,
    ...(loadout ? {
      weapon: gear(loadout.weapon, quality()),
      offhand: loadout.offhand ? gear(loadout.offhand, quality()) : null,
      armor: loadout.armor ? gear(loadout.armor, quality()) : null,
    } : {}),
    skillIds: loadout ? [...loadout.skills] : [],
    appearance: { color: ENEMY_COLOR, model: modelFor(id, def.art.models) },
  };
}

/**
 * The enemies of a quest: each type in its mix, as many as it sends, in the mix's order (the group's leader first),
 * at most `cap`.
 */
export function generateMix(mix: Record<string, number>, rng: Rng, cap = ENCOUNTER.maxEnemies): Character[] {
  const out: Character[] = [];
  for (const [type, n] of Object.entries(mix)) {
    if (!ENEMIES[type]) continue;
    for (let i = 0; i < n && out.length < cap; i++) out.push(makeEnemy(type, ENEMIES[type].level, rng));
  }
  return out;
}

/**
 * Wandering enemies' starting tiles: spread over the far two-thirds of the map from the party's side, at least 2.5
 * tiles apart while there's room, picked at random (never on `exclude`).
 */
export function wanderTiles(map: BattleMap, count: number, rng: Rng, exclude: Point[] = []): Point[] {
  const side = teamSide(map, 'player');
  const deep = depthFrom(map, side);
  const far: Point[] = [];
  for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) {
    if (passable(map, x, y) && depthOf(map, side, { x, y }) >= deep / 3 && !exclude.some((p) => p.x === x && p.y === y)) far.push({ x, y });
  }
  return spreadPick(far, count, 2.5, rng);
}

/**
 * Wandering groups (Subjugation's patrols, Explore): `count` enemies split round-robin into `groups` groups, each camped loosely around a
 * spot in the far two-thirds of the map from the party's side, the spots as far apart as there's room for. Returns
 * each enemy's tile and group (in the same order).
 */
export function groupTiles(map: BattleMap, count: number, groups: number, rng: Rng, exclude: Point[] = []): { at: Point; group: number }[] {
  const side = teamSide(map, 'player');
  const deep = depthFrom(map, side);
  const far: Point[] = [];
  for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) {
    if (passable(map, x, y) && depthOf(map, side, { x, y }) >= deep / 3 && !exclude.some((p) => p.x === x && p.y === y)) far.push({ x, y });
  }
  const n = Math.max(1, Math.min(groups, count));
  const centres = spreadPick(far, n, Math.max(map.width, map.height) / 2.5, rng);
  const taken = new Set<string>();
  const out: { at: Point; group: number }[] = [];
  for (let i = 0; i < count; i++) {
    const group = i % centres.length;
    const c = centres[group];
    // The nearest free tile to its group's spot, a little apart from the others while there's room.
    const free = far.filter((p) => !taken.has(key(p.x, p.y)));
    const pool = free.length ? free : [];
    pool.sort((a, b) => dist(a, c) - dist(b, c));
    const spot = pool.find((p) => out.every((o) => dist(o.at, p) > 1.5)) ?? pool[0];
    if (!spot) break;
    taken.add(key(spot.x, spot.y));
    out.push({ at: spot, group });
  }
  return out;
}

/**
 * Bundle tiles (Collect Resources): `count` passable tiles at random, at least 5 tiles from `away` (the party's
 * deployment) and about 3 from each other, relaxed if the map can't fit them.
 */
export function bundleTiles(map: BattleMap, count: number, away: Point[], rng: Rng): Point[] {
  const tiles: Point[] = [];
  for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) if (passable(map, x, y)) tiles.push({ x, y });
  for (const keep of [5, 3, 0]) {
    const ok = tiles.filter((p) => away.every((a) => dist(p, a) >= keep));
    if (ok.length >= count) return spreadPick(ok, count, 3, rng);
  }
  return spreadPick(tiles, count, 0, rng);
}

/** `count` tiles from `tiles` in random order, each at least `gap` from those already picked while it can be. */
function spreadPick(tiles: Point[], count: number, gap: number, rng: Rng): Point[] {
  const pool = [...tiles];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const out: Point[] = [];
  for (const g of [gap, gap / 2, 0]) {
    for (const p of pool) if (out.length < count && !out.includes(p) && out.every((q) => dist(p, q) >= g)) out.push(p);
  }
  return out;
}

/**
 * Ambush spots (a group that caught the party on the road): `count` free tiles right next to the party's `spots`
 * (diagonals count), shared out in turn so every member is beset before any gets a second foe, side tiles before
 * corners; once the tiles next to the party run out, the rest go one ring further out, and so on.
 */
export function ambushTiles(map: BattleMap, spots: readonly Point[], count: number, rng: Rng): Point[] {
  const taken = new Set(spots.map((p) => key(p.x, p.y)));
  const out: Point[] = [];
  for (let ring = 1; ring <= Math.max(map.width, map.height) && out.length < count; ring++) {
    // Each member's free tiles `ring` steps away, nearest (side tiles) first, in random order among equals.
    const pools = spots.map((c) => {
      const tiles: { p: Point; d: number; r: number }[] = [];
      for (let dy = -ring; dy <= ring; dy++) {
        for (let dx = -ring; dx <= ring; dx++) {
          const p = { x: c.x + dx, y: c.y + dy };
          if (Math.max(Math.abs(dx), Math.abs(dy)) === ring && passable(map, p.x, p.y)) tiles.push({ p, d: dist(c, p), r: rng() });
        }
      }
      return tiles.sort((a, b) => a.d - b.d || a.r - b.r).map((t) => t.p);
    });
    for (let placed = true; placed && out.length < count;) {
      placed = false;
      for (const pool of pools) {
        if (out.length >= count) break;
        const i = pool.findIndex((p) => !taken.has(key(p.x, p.y)));
        if (i < 0) continue;
        const [p] = pool.splice(i, 1);
        taken.add(key(p.x, p.y));
        out.push(p);
        placed = true;
      }
    }
  }
  return out;
}

/**
 * Where a group that caught the party deploys (an ambush): its fastest `share` (rounded up, at least one) on the tiles
 * right next to the party (ambushTiles), the rest along their own edge as usual. Spots in `foes` order; a foe with no
 * room left gets none.
 */
export function ambushSpots(map: BattleMap, party: readonly Point[], foes: readonly Character[], share: number, rng: Rng): (Point | undefined)[] {
  const speed = foes.map((c) => deriveStats(c).movement);
  const order = foes.map((_, i) => i).sort((a, b) => speed[b] - speed[a] || a - b);
  const near = foes.length ? Math.max(1, Math.min(foes.length, Math.ceil(foes.length * share))) : 0;
  const close = ambushTiles(map, party, near, rng);
  const taken = new Set([...party, ...close].map((p) => key(p.x, p.y)));
  const far = deploymentTiles(map, 'enemy', foes.length + close.length).filter((p) => !taken.has(key(p.x, p.y)));
  const out: (Point | undefined)[] = foes.map(() => undefined);
  order.forEach((i, k) => {
    out[i] = k < near ? close[k] : far[k - near];
  });
  return out;
}

/**
 * Deployment spots along a team's side of the map (see teamSide), or along `side`. The usual three lines of tiles at
 * the edge; big encounters spill further in (up to the middle). Spots spread out from the middle of the edge.
 */
export function deploymentTiles(map: BattleMap, where: Team | Side, count: number): Point[] {
  const side: Side = where === 'player' || where === 'enemy' ? teamSide(map, where) : where;
  const deep = depthFrom(map, side);
  const across = side === 'W' || side === 'E' ? map.height : map.width;
  const half = Math.floor(deep / 2);
  const depths = [1, 0, 2, ...[...Array(Math.max(0, half - 3)).keys()].map((i) => i + 3)];
  const mid = Math.floor(across / 2);
  // Spread units out: even offsets from the middle first, then odd ones.
  const offsets = [...Array(across).keys()].map((r) => r - mid);
  const lanes = offsets
    .sort((a, b) => (Math.abs(a) % 2) - (Math.abs(b) % 2) || Math.abs(a) - Math.abs(b))
    .map((o) => mid + o);
  const out: Point[] = [];
  for (const d of depths) {
    for (const l of lanes) {
      const p = fromSide(map, side, d, l);
      if (out.length < count && passable(map, p.x, p.y)) out.push(p);
    }
  }
  return out;
}
