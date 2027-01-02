// Utility-scoring AI. For every reachable tile x every ready skill x every
// sensible aim point, score the outcome and pick the best. If nothing scores,
// advance toward the enemy and set up overwatch if the weapon has it.
//
// Enemy types fight one of four ways (enemies.json "ai"):
//  beast  – acts alone: only goes for the nearest target, ignores danger (overwatch too), flees once hurt if its
//           side is too weak for how hurt it is.
//  tribal – fights as a group: keeps a loose formation, piles onto targets its allies are on,
//           and the whole group runs once it's broken: badly depleted, and too weak next to its foes.
//  human  – fights tactically (cover, danger, regrouping), flees from danger, and surrenders
//           when it can't escape death.
//  evil   – no self-preservation: never flees, ignores danger (overwatch too) and its own allies, finishes off the weak.
// Humans and tribal fighters see overwatch coming: walking or charging through a watched arc counts as the
// damage it would draw (see watchesForOverwatch).
import { SKILLS, STATUSES, hasTag } from '../data/content';
import { ENEMIES } from '../data/enemies';
import type { EnemyAi, SkillDef } from '../data/types';
import type { Battle, HitKind, ReachInfo, Team, Unit } from './battle';
import { AP_PER_TURN, DORMANT_WAKE, dirTo, hitKind, isCalm, pctFactor } from './battle';
import {
  DIRS, DIRS8, EPS, MOVEMENT_PER_TILE, crossingCost, dist, enterCost, hasLineOfSight, key, passable, sideLine, teamSide, tileOf, walkField, withinRange, type Point,
} from './grid';

export interface AiAction {
  id: string;
  target: Point;
}

export interface AiPlan {
  moveTo: Point;
  /** Best main action from the destination (re-check with bestAction after moving). */
  action?: AiAction;
}

/** How a unit fights. Adventurers (when the AI plays them) and unknown types fight like humans. */
export function aiTypeOf(u: Unit): EnemyAi {
  const t = u.character.enemyType;
  return (t && ENEMIES[t]?.ai) || 'human';
}

const ratio = (u: Unit) => u.hp / u.stats.health;
/**
 * Does this unit weigh enemy overwatch when it picks a route or a charge? Humans and tribal fighters do;
 * beasts and evil charge straight in.
 */
export function watchesForOverwatch(u: Unit): boolean {
  const kind = aiTypeOf(u);
  return kind === 'human' || kind === 'tribal';
}

/**
 * Units that have chosen to walk into enemy overwatch this turn so their group isn't pinned down by it (see
 * planTurn): they plan as if the watch weren't there (but still go around it when that costs nothing).
 */
const drawingFire = new WeakSet<Unit>();

/** Does `u` weigh enemy overwatch right now: it watches for it, and isn't the one drawing the fire this turn. */
const wary = (u: Unit) => watchesForOverwatch(u) && !drawingFire.has(u);

/** A unit draws the overwatch for its group only if the shots would leave it with more than this share of its Health. */
const DRAW_FIRE_HEALTH = 0.5;

/** Hidden shots `u` would draw charging with `skill` from `from` at `aim` (0 if it doesn't care, or it's a teleport). */
function chargeRisk(battle: Battle, u: Unit, skill: SkillDef, from: Point, aim: Point): number {
  if (!skill.charge || skill.teleport || !wary(u)) return 0;
  if (!battle.living().some((w) => w.team !== u.team && w.overwatch)) return 0;
  const path = battle.chargePath(u, aim, from, skill);
  return path ? battle.overwatchDanger(u, path) : 0;
}

/** Beasts don't think of running until they're this hurt (then it's their side's strength that decides: see holdsFirm). */
const BEAST_FLEE_AT = 0.4;
/** Tribal fighters stay within this many tiles of the nearest other member of the group. */
const TRIBE_SPREAD = 3;

/** The foe closest to `u` (what a beast goes for). */
function nearestFoe(battle: Battle, u: Unit): Unit | null {
  const foes = battle.living().filter((f) => f.team !== u.team && !battle.hiddenFrom(u, f));
  return foes.length ? foes.reduce((a, b) => (dist(a, u) <= dist(b, u) ? a : b)) : null;
}

/** Other living tribal fighters on `u`'s side. */
function tribe(battle: Battle, u: Unit): Unit[] {
  return battle.living(u.team).filter((a) => a !== u && aiTypeOf(a) === 'tribal');
}

/** `units`, and for the enemy the raiders on their way too (a Defense's later waves). */
const withComing = (battle: Battle, units: readonly Unit[], team: Team): readonly Unit[] => (team === 'enemy' && battle.waiting.length ? [...units, ...battle.waiting] : units);

/** Teams whose tribal group has broken and is running (stays broken for the rest of the battle). */
const routed = new WeakMap<Battle, Set<Team>>();

/** A tribal group may break once no more than this share of it is still standing... */
export const TRIBE_BREAK_SHARE = 1 / 3;
/** ...or its survivors are down to this share of their combined max Health. Then its side's strength decides (tribeRouted). */
export const TRIBE_BREAK_HEALTH = 0.3;

/**
 * Has `team`'s tribal group broken? It can once only a third of it is left standing (TRIBE_BREAK_SHARE), or the
 * survivors are badly hurt overall (TRIBE_BREAK_HEALTH), and does if its side is too weak for what it has been through:
 * the group's fear is the share of its combined max Health gone (the dead's included), and its side's strength must match
 * it (strongEnough). Then every tribal fighter runs, for good.
 */
export function tribeRouted(battle: Battle, team: Team): boolean {
  if (routed.get(battle)?.has(team)) return true;
  // (Those still on their way count as standing: they know help is coming.)
  const all = withComing(battle, battle.units, team).filter((x) => x.team === team && aiTypeOf(x) === 'tribal');
  const standing = all.filter((x) => x.alive);
  if (all.length < 2 || standing.length === 0) return false;
  const hp = standing.reduce((a, x) => a + x.hp, 0) / standing.reduce((a, x) => a + x.stats.health, 0);
  const lost = 1 - standing.reduce((a, x) => a + x.hp, 0) / all.reduce((a, x) => a + x.stats.health, 0);
  const broken = (standing.length <= all.length * TRIBE_BREAK_SHARE || hp < TRIBE_BREAK_HEALTH) && !strongEnough(battle, team, oddsNeeded(lost));
  if (broken) {
    if (!routed.has(battle)) routed.set(battle, new Set());
    routed.get(battle)!.add(team);
  }
  return broken;
}

/** The AP `u` has for skills on `tile`: getting there takes its movement AP (or, with that spent, a Dash's). */
const apAt = (battle: Battle, u: Unit, tile: Point) => u.ap - (tile.x === u.x && tile.y === u.y ? 0 : battle.walkCost(u) || 1);

/** Does `u` still have the AP for its basic attack this turn? (`ap`: with this much left.) */
const hasAttackLeft = (battle: Battle, u: Unit, ap = u.ap) => u.team === battle.phase && battle.canAct(u) && ap >= battle.apCost(u, battle.basicAttack(u));

/** Aim points worth trying for a skill used from `from`: the units `u` knows about (fog of war hides the rest). */
export function aimPoints(battle: Battle, u: Unit, skill: SkillDef, from: Point): Point[] {
  switch (skill.target) {
    case 'self':
      return [from];
    case 'line':
    case 'unit':
      return battle.living().filter((t) => !battle.hiddenFrom(u, t)).map((t) => ({ x: t.x, y: t.y }));
    case 'ground':
      // Traps go on the way in (see trapTiles); shaped hits (Smite's cross, Volley) centered on a known unit; other
      // zones (Firestorm) aren't placed by the AI.
      if (skill.zone) return skill.zone.hidden ? trapTiles(battle, u, from) : [];
      return battle.living().filter((t) => !battle.hiddenFrom(u, t)).map((t) => ({ x: t.x, y: t.y }));
    case 'cone':
      // Fire Breath: aimed at a known unit. Overwatch isn't scored here (see bestAction). A swing that only reaches the
      // tiles around the user (Cleave) goes any of the 8 ways: the best one can have an empty tile in the middle.
      if (skill.cone?.attack && (skill.cone.radius ?? skill.range) < 2) return DIRS8.map((d) => ({ x: from.x + d.x, y: from.y + d.y }));
      return skill.cone?.attack ? battle.living().filter((t) => !battle.hiddenFrom(u, t)).map((t) => ({ x: t.x, y: t.y })) : [];
    default:
      return [];
  }
}

/**
 * Where a trap could go (Spike Trap, Snare): free tiles one or two steps from `from` toward the nearest foe it knows
 * of, that its side hasn't trapped already.
 */
function trapTiles(battle: Battle, u: Unit, from: Point): Point[] {
  const foes = battle.knownFoes(u);
  if (!foes.length) return [];
  const near = foes.reduce((a, b) => (dist(a.at, from) <= dist(b.at, from) ? a : b)).at;
  if (dist(near, from) > 8) return [];
  const out: Point[] = [];
  for (let y = from.y - 3; y <= from.y + 3; y++) {
    for (let x = from.x - 3; x <= from.x + 3; x++) {
      const p = { x, y };
      if (!passable(battle.map, x, y) || battle.unitAt(x, y) || battle.zonesAt(p).length) continue;
      // Between the trapper and the foe: closer to the foe than the trapper is, and not right on top of it.
      if (dist(p, near) >= dist(from, near) - 0.5 || dist(p, near) < 1.5) continue;
      out.push(p);
    }
  }
  return out.sort((a, b) => dist(a, near) - dist(b, near)).slice(0, 4);
}

/** What a trap on `aim` is worth: about what it would hit for, if a foe is likely to walk onto it soon. */
const TRAP_VALUE = 60;

/**
 * How a side plays together, on top of what each unit works out for itself. The game's enemies don't use it; the balance
 * tools' party does (tools/balance/tactics.ts), to play more like a person would.
 */
export interface Tactics {
  /** Extra worth of hitting `t` with a skill, next to the damage dealt. */
  hit(u: Unit, t: Unit, dealt: number, skill: SkillDef): number;
  /** Extra worth of putting a debuff on `t` that lands for sure. */
  debuff(u: Unit, t: Unit, status: string): number;
  /** Extra worth of ending the turn on `tile`. */
  tile(u: Unit, tile: Point): number;
}
const tactics = new WeakMap<Battle, Partial<Record<Team, Tactics>>>();
/** Have a side play with these tactics for the rest of the battle. */
export function playWith(battle: Battle, team: Team, how: Tactics): void {
  tactics.set(battle, { ...tactics.get(battle), [team]: how });
}

/** What something made ready for a later turn (a shot with Reload, mana with Meditate) is worth next to a hit now; a shot half that in an engagement, where it can't be fired. */
const LATER_COUNTS = 0.5;

/** What bringing one unit onto the field is worth, per point of its Health. */
const SUMMON_VALUE = 0.5;

/** What using `skill` from `from` at `aim` is worth, in the crowd the user would stand in as it lands (Spacing). */
const scoreSkill = (battle: Battle, u: Unit, skill: SkillDef, from: Point, aim: Point): number =>
  battle.asIfAt(u, battle.strikesFrom(u, skill, aim, from), () => scoreHits(battle, u, skill, from, aim));

/** What it's worth to break the cover a target leans on, next to the damage of a foe's basic attack that it would spare. */
const BREAKING_COUNTS = 0.5;

/** What a skill does to the ground on top of its hits: cover broken off an enemy no longer shelters it from the rest. */
function groundValue(battle: Battle, u: Unit, skill: SkillDef, from: Point, aim: Point): number {
  if (!battle.groundPreview(u, skill, aim, from).some((c) => c.change === 'breaks')) return 0;
  const t = battle.unitAt(aim.x, aim.y);
  const cover = t && t.team !== u.team ? battle.groundPcts(from, t, 'shot').find((g) => g.kind === 'cover') : undefined;
  return cover ? -cover.pct * battle.onOpenGround(() => battle.previewHits(u, battle.basicAttack(u), t!).reduce((a, b) => a + b, 0)) * BREAKING_COUNTS : 0;
}

/** Who a skill used from `from` at `aim` hits, with the others Scatter goes on to. (Monsters' second targets aren't counted on: their power was measured that way.) */
function hitBy(battle: Battle, u: Unit, skill: SkillDef, aim: Point, from: Point): Unit[] {
  const targets = battle.targetsOf(u, skill, aim, from);
  return skill.extraTargets && skill.extraTargets.range === undefined && targets.length ? [...targets, ...battle.extraTargets(u, skill, targets, from)] : targets;
}

/** Does `skill`, used from `from`, push `t` off `u`'s own engagement with it (Butt Strike, Circle Swing)? */
const pushesOff = (battle: Battle, u: Unit, skill: SkillDef, t: Unit, from: Point) =>
  skill.basicAttack !== undefined && !!skill.knockback && u.engagedWith === t.uid && battle.pushEnd(t, dirTo(from, t), skill.knockback, u, from).path.length > 0;

function scoreHits(battle: Battle, u: Unit, skill: SkillDef, from: Point, aim: Point): number {
  skill = battle.asDashed(u, battle.skillFor(u, skill), aim, from);
  const kind = aiTypeOf(u);
  // Traps: worth setting where a foe is likely to come through (see trapTiles).
  if (skill.zone?.hidden) return TRAP_VALUE;
  // A beast only goes for whoever is closest, or its opponent while engaged (it can't attack anyone else).
  const focus = kind === 'beast' ? (battle.opponentOf(u) ?? nearestFoe(battle, u)) : null;
  const pack = kind === 'tribal' ? tribe(battle, u) : [];
  const how = tactics.get(battle)?.[u.team];
  let score = 0;
  const targets = hitBy(battle, u, skill, aim, from);
  // Whoever else an area attack catches along with the one it's after counts too.
  if (focus && !targets.includes(focus) && targets.some((t) => t.team !== u.team)) return 0;
  for (const t of targets) {
    const friendly = t.team === u.team;
    let falls = false;
    // Area attacks hit hidden enemies too, but the AI can't count on what it can't see.
    if (!friendly && battle.hiddenFrom(u, t)) continue;
    if (skill.hits?.length) {
      const total = battle.previewHits(u, skill, t).reduce((a, b) => a + b, 0);
      const pool = t.hp + battle.shieldOf(t);
      const dealt = Math.min(total, pool);
      falls = total >= pool;
      if (friendly) score -= dealt * (kind === 'evil' ? 0.5 : 1.5); // evil barely cares who else gets hurt
      else if (kind === 'evil') {
        // Evil goes for the kill: big reward for finishing someone, more for hitting the already hurt.
        score += dealt * (2 - ratio(t)) + (total >= pool ? 900 : 0);
      } else {
        score += dealt + (total >= pool ? 400 : 0);
        // Tribal fighters pile onto a target their friends are already on.
        if (pack.length) score += dealt * 0.25 * Math.min(2, pack.filter((a) => dist(a, t) <= 2).length);
        if (how) score += how.hit(u, t, dealt, skill);
      }
    }
    // Knockback: thrown into a wall or someone else, it takes more (if the hit leaves it standing).
    const thrown = skill.knockback ?? skill.push;
    if (thrown && t !== u) {
      const spare = t.hp + battle.shieldOf(t) - (skill.hits?.length ? battle.previewHits(u, skill, t).reduce((a, b) => a + b, 0) : 0);
      const crash = Math.min(Math.max(0, spare), battle.pushEnd(t, dirTo(battle.strikesFrom(u, skill, aim, from), t), thrown, u, from).damage);
      score += friendly ? -crash * (kind === 'evil' ? 0.5 : 1.5) : crash;
      // Its own opponent, pushed away, takes its free basic attack on top.
      if (!friendly && pushesOff(battle, u, skill, t, from)) score += Math.min(Math.max(0, spare - crash), battle.previewHits(u, battle.basicAttack(u), t).reduce((a, b) => a + b, 0));
    }
    for (const a of skill.applyStatus ?? []) {
      if (a.ifStatus && !t.statuses.some((s) => s.id === a.ifStatus)) continue;
      const def = STATUSES[a.status];
      if (!friendly && def.debuff) {
        if (falls) continue; // the blow itself ends it
        // Worth less against targets likely to resist it.
        const lands = 1 - battle.resistChance(t, u) / 100;
        // Decaying statuses (Burn, Chilled) last a turn per stack at the same strength; others hit per stack, per turn.
        const n = a.stacks ?? 1;
        const stackTurns = def.decay ? n : n * a.turns;
        score += lands * t.stats.health * (def.damagePctMaxHpPerStack ?? 0) * battle.statusDamageShare(t, def.mitigated) * stackTurns;
        // Weaker or fewer blows from it, harder ones on it.
        score += lands * debuffWorth(battle, u, t, a.status, a.turns, n, a.strength);
        if (how) score += lands * how.debuff(u, t, a.status);
      } else if (friendly && !def.debuff && !t.statuses.some((x) => x.id === a.status)) {
        // Buffs (Howl's Frenzy, War Cry's Rallied, Protection): the damage they add or prevent while they last.
        score += buffValue(battle, u, skill, from, t, a.status, a.turns);
      }
    }
    // Life Drain: what it heals the user counts too, when it's hurt.
    if (skill.lifeSteal && skill.hits?.length && !friendly && battle.healsLeft(u, skill) > 0) {
      const total = battle.previewHits(u, skill, t).reduce((a, b) => a + b, 0);
      score += Math.min(u.stats.health - u.hp, total * skill.lifeSteal) * 0.5;
    }
    if (skill.heal) {
      const amount = Math.min(t.stats.health - t.hp, battle.healAmount(u, skill, t));
      if (!friendly) score -= amount * 2; // never heal the enemy on purpose
      else if ((t.stats.health - t.hp) / t.stats.health >= 0.25) score += amount;
    }
    if (skill.shield) {
      // Only worth it if an enemy could walk up and hit us next turn.
      const threatened = battle.knownFoes(u).some(({ foe, at }) => dist(at, from) <= battle.stat(foe, 'movement') / MOVEMENT_PER_TILE + 1.5);
      if (threatened && battle.shieldOf(t) === 0) score += battle.shieldAmount(u, skill, t) * (friendly ? 0.5 : -1);
    }
    if (skill.cleanse) {
      if (!friendly) {
        if (t.statuses.some((s) => s.debuff)) score -= 50;
        continue;
      }
      for (const s of t.statuses) {
        if (!s.debuff) continue;
        const def = STATUSES[s.id];
        // Decaying statuses (Burn, Chilled) last as many turns as they have stacks, at the same strength.
        const lasts = def?.decay ? s.stacks : s.turns;
        const stackTurns = def?.decay ? s.stacks : s.stacks * s.turns;
        score += t.stats.health * (def?.damagePctMaxHpPerStack ?? 0) * stackTurns + 15 * lasts;
      }
    }
  }
  if (kind !== 'beast') score += groundValue(battle, u, skill, from, aim);
  // Reload: a shot for a later turn, at whoever it would hurt most.
  if (skill.loads) {
    const shot = battle.def(u, skill.loads);
    score += LATER_COUNTS * (u.engagedWith ? 0.5 : 1) * Math.max(0, ...battle.knownFoes(u).map(({ foe }) => battle.previewHits(u, shot, foe).reduce((a, b) => a + b, 0)));
  }
  score += parryWorth(battle, u, skill) + manaWorth(battle, u, skill);
  // Spawn Brood, Raise Dead: more fighters on its side.
  if (skill.summon) score += battle.summonCount(u, skill.summon) * ENEMIES[skill.summon.type].stats.health * (skill.summon.healthPct ?? 1) * SUMMON_VALUE;
  // Vanish, Mist Form: slipping out of sight is worth it when hurt and in danger.
  if ([...(skill.selfStatus ?? []), ...(skill.target === 'self' ? skill.applyStatus ?? [] : [])].some((a) => STATUSES[a.status]?.stealth) && !battle.isStealthed(u)) {
    if (ratio(u) < 0.6) score += Math.min(u.hp, threatAt(battle, u, from)) * 0.6;
  }
  return score;
}

/**
 * Meditate: part of the best thing it has run out of mana for, a blow on a foe it knows of or a heal, for a later turn: as
 * much of that as the mana it gets back goes toward it.
 */
function manaWorth(battle: Battle, u: Unit, skill: SkillDef): number {
  const back = skill.restoreMana ? Math.min(u.stats.mana - u.mp, u.stats.mana * skill.restoreMana) : 0;
  if (!back) return 0;
  return LATER_COUNTS * Math.max(0, ...battle.skillIds(u).map((id) => battle.def(u, id)).filter((s) => battle.skillMana(u, s) > u.mp && !s.zone).map((s) => {
    const worth = s.heal ? battle.healAmount(u, s, u)
      : s.affects === 'ally' || !battle.skillFor(u, s).hits?.length ? 0 : Math.max(0, ...battle.knownFoes(u).map(({ foe }) => battle.previewHits(u, s, foe).reduce((a, b) => a + b, 0)));
    return worth * Math.min(1, back / (battle.skillMana(u, s) - u.mp));
  }));
}

/** Does `skill` ready its user to parry (Parry)? */
const parryOf = (skill: SkillDef) => skill.selfStatus?.map((a) => STATUSES[a.status].parry).find(Boolean);

/** Parry: what it takes off its opponent's best blow, and the blow back. Nothing without an opponent, or if it's parrying already. */
function parryWorth(battle: Battle, u: Unit, skill: SkillDef): number {
  const parry = parryOf(skill);
  const opp = battle.opponentOf(u);
  if (!parry || !opp || u.statuses.some((s) => STATUSES[s.id]?.parry)) return 0;
  return -parry.damage * bestBlow(battle, opp, u) + parry.counter * battle.previewHits(u, battle.basicAttack(u), opp).reduce((a, b) => a + b, 0);
}

/**
 * What a buff on ally `t` is worth: the extra damage it lets `t` deal, plus the damage it saves `t` from,
 * over the turns it really covers, counting only foes that could be in reach on those turns.
 * A status lasting N turns covers N - 1 later turns of its own side, plus the rest of this turn for a unit that can
 * still attack in it (not the caster of a 2 AP skill such as War Cry). It covers as many turns of the foes', or N
 * of them if it ticks at the start of `t`'s turn (Shield Wall's Braced holds through the foes' next turn). A foe hits
 * one of those it can reach, so what it would do is shared out between them.
 */
export function buffValue(battle: Battle, u: Unit, skill: SkillDef, from: Point, t: Unit, status: string, turns: number): number {
  const pos = t === u ? from : { x: t.x, y: t.y };
  const actsNow = hasAttackLeft(battle, t, t === u ? apAt(battle, u, from) - battle.apCost(u, skill) : t.ap);
  const later = Math.max(0, turns - 1);
  const foeTurns = STATUSES[status].tick === 'start' ? turns : later;
  const tiles = (x: Unit) => battle.stat(x, 'movement') / MOVEMENT_PER_TILE;
  const damage = (from: Unit, to: Unit) => battle.previewHits(from, battle.basicAttack(from), to).reduce((a, b) => a + b, 0);
  const foes = battle.living().filter((f) => f.team !== t.team && !battle.hiddenFrom(u, f));
  const friends = battle.living(t.team).filter((a) => a !== t);
  const inReach = (f: Unit, p: Point, moves: number) => dist(p, f) <= moves * tiles(f) + battle.basicAttack(f).range + 0.5;
  const before = {
    dealt: new Map(foes.map((f) => [f, damage(t, f)])),
    taken: new Map(foes.map((f) => [f, damage(f, t)])),
  };
  return battle.withStatus(u, t, status, () => {
    let value = 0;
    // Offence: each covered turn of t's, its best extra hit on a foe it could reach by then.
    const ownTurns = [...(actsNow ? [1] : []), ...Array.from({ length: later }, (_, i) => (actsNow ? 2 : 1) + i)];
    for (const moves of ownTurns) {
      let best = 0;
      for (const f of foes) {
        if (dist(pos, f) > moves * tiles(t) + battle.basicAttack(t).range + 0.5) continue;
        best = Math.max(best, damage(t, f) - before.dealt.get(f)!);
      }
      value += best;
    }
    // Defence: each covered foe turn, the damage each foe that could reach t no longer deals.
    for (let i = 1; i <= foeTurns; i++) {
      for (const f of foes) {
        if (!inReach(f, pos, i)) continue;
        const saved = before.taken.get(f)! - damage(f, t);
        if (saved > 0) value += saved / (1 + friends.filter((a) => inReach(f, a, i)).length);
      }
    }
    return value;
  });
}

// ---- what a debuff is worth ----------------------------------------------------------

/** The share of a foe's next attack it loses with its movement AP: most of it if it has to walk up to someone first. */
const PINNED = { near: 0.25, far: 0.75 };
/** The share of a foe's attack that losing all its Movement would cost it: most to one that fights at range and wants to step away, least to one that's where it wants to be. */
const SLOWED = { ranged: 0.5, far: 0.4, near: 0.2 };
/** Of the friends who could hit a target with its Armor down, the share who will. */
const JOIN_IN = 0.7;

/**
 * What debuffs are worth, worked out once for a decision: they don't depend on where the user would stand (see deciding).
 */
const debuffWorths = new WeakMap<Battle, Map<string, number>>();
/** One decision (nothing moves while a unit makes up its mind): `fn` with what holds throughout worked out once. */
function deciding<T>(battle: Battle, fn: () => T): T {
  const before = debuffWorths.get(battle);
  debuffWorths.set(battle, new Map());
  try {
    return battle.whileStill(fn);
  } finally {
    if (before) debuffWorths.set(battle, before);
    else debuffWorths.delete(battle);
  }
}

/** The most damage one of `x`'s attacks ready on its next turn could do to `o`. */
function bestBlow(battle: Battle, x: Unit, o: Unit): number {
  let best = 0;
  for (const id of battle.skillIds(x)) {
    const s = battle.def(x, id);
    if (s.affects === 'ally' || !s.hits?.length && s.basicAttack === undefined || (s.cone && !s.cone.attack) || !battle.readyNextTurn(x, id) || x.mp < battle.skillMana(x, s)) continue;
    best = Math.max(best, battle.previewHits(x, s, o).reduce((a, b) => a + b, 0));
  }
  return best;
}

/** Could `x` get to `o` within `moves` of its turns (engaged, it only gets to its opponent)? */
function getsTo(battle: Battle, x: Unit, o: Unit, moves: number): boolean {
  if (x.engagedWith) return x.engagedWith === o.uid;
  return dist(x, o) <= (moves * battle.stat(x, 'movement')) / MOVEMENT_PER_TILE + battle.basicAttack(x).range + 0.5;
}

/**
 * What a debuff on foe `t` is worth to `u`'s side if it lands, in damage: what `t` won't deal (weaker blows, lost or
 * failing actions, a slower walk) and what the side deals on top (less Armor), over the turns it lasts.
 */
export function debuffWorth(battle: Battle, u: Unit, t: Unit, status: string, turns: number, stacks: number, strength = 1): number {
  const known = debuffWorths.get(battle);
  const id = `${u.uid}|${t.uid}|${status}|${turns}|${stacks}|${strength}`;
  const found = known?.get(id);
  if (found !== undefined) return found;
  const value = workOutDebuff(battle, u, t, status, turns, stacks, strength);
  known?.set(id, value);
  return value;
}

function workOutDebuff(battle: Battle, u: Unit, t: Unit, status: string, turns: number, stacks: number, strength = 1): number {
  const def = STATUSES[status];
  const has = t.statuses.find((s) => s.id === status);
  // One stack too many: Burn explodes, Chilled freezes, Stone petrifies.
  if (def.overflow && def.maxStacks && (has?.stacks ?? 0) + stacks > def.maxStacks) {
    const over = STATUSES[def.overflow.status];
    return (over.instantDamagePctMaxHp ?? 0) * t.stats.health * battle.statusDamageShare(t, over.mitigated) + workOutDebuff(battle, u, t, def.overflow.status, def.overflow.turns, 1);
  }
  // Renewing one it already has only adds the turns it didn't.
  const lasts = def.decay ? stacks : Math.max(0, turns - (has && !def.stacking ? has.turns : 0));
  if (!lasts) return 0;
  let value = 0;
  const mine = battle.living(u.team);
  const mods = { ...def.statMods, ...def.statPct };
  // What it won't deal. It covers `t`'s next turns: all of them, or one less if it ticks as they start.
  const foeTurns = def.tick === 'start' ? lasts - 1 : lasts;
  if (foeTurns > 0 && (mods.pAtk || mods.mAtk || mods.movement || def.failChance || def.apLoss || def.frozen || def.taunt)) {
    const blow = new Map(mine.map((o) => [o, bestBlow(battle, t, o)]));
    const weaker = mods.pAtk || mods.mAtk ? battle.withStatus(u, t, status, () => new Map(mine.map((o) => [o, bestBlow(battle, t, o)])), strength) : blow;
    const near = !!t.engagedWith || mine.some((o) => dist(o, t) <= battle.basicAttack(t).range + EPS);
    for (let i = 1; i <= foeTurns; i++) {
      const victims = mine.filter((o) => getsTo(battle, t, o, i));
      if (!victims.length) continue;
      const most = Math.max(...victims.map((o) => blow.get(o)!));
      value += most - Math.max(...victims.map((o) => weaker.get(o)!));
      const lost = def.failChance ? 1 - (1 - def.failChance) ** (near ? 1 : 2) : 0;
      // (Losing 2 AP, it can't make a full attack.)
      const pinned = (def.apLoss ?? 0) * strength >= 2 ? 1 : def.apLoss || def.frozen ? (near ? PINNED.near : PINNED.far) : 0;
      const slowed = (isRanged(battle, t) ? SLOWED.ranged : near ? SLOWED.near : SLOWED.far) * Math.max(0, -(def.statPct?.movement ?? 0));
      value += most * Math.min(1, lost + pinned + slowed);
      // Taunted: it has to hit `u` instead of whoever it would hurt most.
      if (def.taunt) value += Math.max(0, most - (blow.get(u) ?? 0));
    }
  }
  // What the side deals on top: whoever has yet to act this turn, and everyone in the turns after.
  if ((def.statPct?.defense ?? 0) < 0 || (def.statMods?.defense ?? 0) < 0) {
    const after = Math.max(0, lasts - 1);
    let extra = 0;
    for (const a of mine) {
      const now = a !== u && hasAttackLeft(battle, a) && getsTo(battle, a, t, 1) ? 1 : 0;
      const next = getsTo(battle, a, t, 2) ? after : 0;
      if (now + next) extra += (now + next) * (battle.withStatus(u, t, status, () => bestBlow(battle, a, t), strength) - bestBlow(battle, a, t));
    }
    value += Math.min(t.hp, extra * JOIN_IN);
  }
  return Math.max(0, value);
}

/** Does this skill only protect its user (and those around it): a shield, Shield Wall, Shell Up? */
const onlyGuards = (skill: SkillDef): boolean => !!skill.shield || (skill.target === 'self' && skill.affects === 'ally' && !skill.heal && !skill.summon
  && !!skill.applyStatus?.length && skill.applyStatus.every(({ status }) => {
  const { statMods, statPct } = STATUSES[status];
  return !!(statMods?.defense || statPct?.defense) && !statMods?.pAtk && !statPct?.pAtk && !statMods?.mAtk && !statPct?.mAtk;
}));

/** Nothing to stand still for instead of advancing: it only protects the user, readies a shot (Reload) or brings back mana (Meditate). */
const forLater = (skill: SkillDef): boolean => onlyGuards(skill) || !!skill.loads || !!skill.restoreMana;

/** Does using `skill` move its user (a charge, leap or teleport)? */
const movesUser = (skill: SkillDef) => !!skill.charge || !!skill.teleport || hasTag(skill, 'leap');

/** Something `u` could do from a tile, and what it's worth. */
interface Option { action: AiAction; score: number; skill: SkillDef }

/** Everything worth doing from `from`: free actions, or those that cost AP (and that it has the AP for there). */
function options(battle: Battle, u: Unit, from: Point, wantFree: boolean): Option[] {
  const out: Option[] = [];
  const ap = apAt(battle, u, from);
  let fleeing: boolean | undefined; // worked out only if a skill would need it
  for (const id of battle.skillIds(u)) {
    const skill = battle.def(u, id);
    if (!battle.isUsable(u, id) || battle.apCost(u, skill) > ap || (battle.apCost(u, skill) === 0) !== wantFree || (skill.cone && !skill.cone.attack) || (skill.teleport && !skill.charge) || skill.target === 'move' || skill.target === 'passive' || skill.stabilize || skill.mapsArea) continue;
    // Running away: nothing that carries it back toward its foes (a Pounce, a charge, a leap).
    if (movesUser(skill) && (fleeing ??= wantsToFlee(battle, u))) continue;
    for (const aim of aimPoints(battle, u, skill, from)) {
      if (!battle.canAim(u, skill, aim, from)) continue;
      const score = scoreSkill(battle, u, skill, from, aim) - chargeRisk(battle, u, skill, from, aim);
      if (score > 0) out.push({ action: { id, target: aim }, score, skill });
    }
  }
  if (!wantFree) out.push(...windUps(battle, u, from, out, ap));
  return out;
}

/** Does this status make the next skill better (see windUps)? */
function readies(status: string): boolean {
  const st = STATUSES[status];
  return !!(st.nextWeaponAttackPct || st.nextAttackPen || st.nextSupportShare);
}

/** What Shared Light would add to the heal or shield `o`: the share of it that someone else gets too, if they can use it. */
function sharedWorth(battle: Battle, u: Unit, o: Option): number {
  const share = battle.supportShare(u, o.skill);
  const t = share ? battle.unitAt(o.action.target.x, o.action.target.y) : undefined;
  const friend = t && battle.sharedWith(t);
  if (!friend) return 0;
  if (o.skill.heal) return Math.min(friend.stats.health - friend.hp, battle.healAmount(u, o.skill, friend) * share);
  return battle.shieldOf(friend) ? 0 : battle.shieldAmount(u, o.skill, friend) * share * 0.5;
}

/**
 * Wind Up, Aim, Focus, Shared Light: worth what it adds to the best skill in `list` it works on that there's still
 * the AP and mana for after it (nothing if there's none).
 */
function windUps(battle: Battle, u: Unit, from: Point, list: Option[], ap: number): Option[] {
  const out: Option[] = [];
  for (const id of battle.skillIds(u)) {
    const skill = battle.def(u, id);
    const status = skill.selfStatus?.find((a) => readies(a.status))?.status;
    if (!status || skill.hits || skill.basicAttack || !battle.isUsable(u, id) || u.statuses.some((s) => s.id === status)) continue;
    const left = ap - battle.apCost(u, skill);
    const mana = u.mp - battle.skillMana(u, skill);
    const then = list.filter((o) => battle.apCost(u, o.skill) <= left && battle.skillMana(u, o.skill) <= mana);
    let best = { total: 0, gain: 0 };
    battle.withStatus(u, u, status, () => {
      for (const o of then) {
        // (Shared Light's half goes to someone else, so it doesn't show in the skill's own score.)
        const extra = sharedWorth(battle, u, o);
        const total = extra ? o.score + extra : scoreSkill(battle, u, o.skill, from, o.action.target) - chargeRisk(battle, u, o.skill, from, o.action.target);
        if (total > best.total) best = { total, gain: total - o.score };
      }
    });
    if (best.gain > 0) out.push({ action: { id, target: { x: from.x, y: from.y } }, score: best.gain, skill });
  }
  return out;
}

/** The option worth most; of equals, the one that costs less mana (a Cleave before a Whirlwind that does the same). */
const bestOf = (list: Option[]): Option | null => list.reduce<Option | null>((x, y) => (!x || y.score > x.score + EPS || (y.score > x.score - EPS && y.skill.mana < x.skill.mana) ? y : x), null);

function bestFrom(battle: Battle, u: Unit, from: Point, wantFree: boolean, includeDefensive = true): Option | null {
  return bestOf(options(battle, u, from, wantFree).filter((o) => includeDefensive || !forLater(o.skill)));
}

/** A skill already in a turn `bestTurn` is putting together, and what it leaves the ones after it. */
interface Done {
  id: string;
  /** Foes the next skills can't count on: put down, or thrown out of reach (unless they're shot at where they land). */
  lost: Unit[];
  thrown: number;
  /** It pushed its own opponent off: it's free to strike from where it stands. */
  freed: boolean;
  /** Whoever it locks the user into a fight with: the next blows can only go to them. */
  holds: Unit | null;
}

/** What using `o` from `from` changes for the skills after it. */
function afterUsing(battle: Battle, u: Unit, from: Point, o: Option): Done {
  const hit = hitBy(battle, u, o.skill, o.action.target, from).filter((t) => t.team !== u.team);
  const thrown = o.skill.knockback ?? o.skill.push ?? 0;
  const moves = !!(thrown || o.skill.pull);
  const falls = (t: Unit) => !!o.skill.hits?.length && battle.previewHits(u, battle.asDashed(u, o.skill, t, from), t).reduce((a, b) => a + b, 0) >= t.hp + battle.shieldOf(t);
  const lost = hit.filter((t) => moves || falls(t));
  const used = battle.skillFor(u, o.skill);
  const engages = (t: Unit) => hasTag(used, 'engage') || (used.engageWithin !== undefined && dist(from, t) <= used.engageWithin + EPS);
  return { id: o.action.id, lost, thrown, freed: hit.some((t) => pushesOff(battle, u, o.skill, t, from)), holds: hit.find((t) => !lost.includes(t) && engages(t)) ?? null };
}

/**
 * The best turn `u` could play from `from` with the AP it has there, when more than one skill fits: a 1 AP skill (Shell Up,
 * Throw Knife, Kick, Ignite) with its main attack if it stays where it is, or two of them after a move. Given as the
 * first skill to use and what they're all worth; null if nothing fits together. `list`: what it could do from there
 * (see options). The rest is picked again once the first is done (bestAction). Of equals, the cheaper skill goes first.
 */
function bestTurn(battle: Battle, u: Unit, from: Point, list: Option[]): Option | null {
  const ap = apAt(battle, u, from);
  const cost = (o: Option) => battle.apCost(u, o.skill);
  // (With nothing for 1 AP, no two skills fit in a turn.)
  if (ap < 2 || u.bonusMove || !list.some((o) => cost(o) === 1)) return null;
  const sorted = [...list].sort((a, b) => cost(a) - cost(b));
  const aims = new Map(sorted.map((o) => [o, battle.targetsOf(u, o.skill, o.action.target, from)]));
  let best: Option | null = null;
  const add = (first: Option | null, done: Done[], left: number, mana: number, score: number): void => {
    if (first && done.length > 1 && (!best || score > best.score + EPS)) best = { ...first, score };
    for (const o of sorted) {
      const spent = cost(o);
      if (spent > left) break; // the rest cost as much or more
      const mp = battle.skillMana(u, o.skill);
      // Guards only ever come first: they aren't worth staying for.
      if (mp > mana || done.some((d) => d.id === o.action.id) || (done.length && onlyGuards(o.skill))) continue;
      const foes = aims.get(o)!.filter((t) => t.team !== u.team);
      const blocked = done.some((d) => {
        // (Shoved off, it can still be shot at.)
        const shot = (t: Unit) => d.thrown > 0 && t.alive && (!u.engagedWith || d.freed) && dist(from, t) + d.thrown <= battle.skillRange(u, battle.skillFor(u, o.skill));
        return foes.some((t) => d.lost.includes(t) && !shot(t)) || (!!d.holds && foes.length > 0 && !foes.includes(d.holds));
      });
      if (blocked) continue;
      // Parry: once the blow that fits with it has landed (that may finish the opponent).
      if (parryOf(o.skill) && (done.length ? done.some((d) => d.freed || d.lost.some((t) => t.uid === u.engagedWith))
        : sorted.some((p) => p !== o && cost(p) <= left - spent && battle.skillMana(u, p.skill) <= mana - mp && aims.get(p)!.some((t) => t.uid === u.engagedWith)))) continue;
      // Concuss: after the blow that gives the status it goes by (Sunder), not before.
      const given = (d: SkillDef, status: string) => !!d.applyStatus?.some((a) => a.status === status);
      if (o.skill.applyStatus?.some((a) => a.ifStatus && !done.some((d) => given(battle.def(u, d.id), a.ifStatus!)) && !foes.some((t) => t.statuses.some((s) => s.id === a.ifStatus))
        && sorted.some((p) => p !== o && given(p.skill, a.ifStatus!) && cost(p) <= left - spent && battle.skillMana(u, p.skill) <= mana - mp && aims.get(p)!.some((t) => foes.includes(t))))) continue;
      // What it does only matters if something else still fits after it.
      const more = left - spent >= cost(sorted[0]);
      add(first ?? o, [...done, more ? afterUsing(battle, u, from, o) : { id: o.action.id, lost: [], thrown: 0, freed: false, holds: null }], left - spent, mana - mp, score + o.score);
    }
  };
  add(null, [], ap, u.mp, 0);
  return best;
}

/** The better of the best single skill in `list` and the best turn of several (see bestTurn). */
function bestUse(battle: Battle, u: Unit, from: Point, list: Option[], includeDefensive = true): Option | null {
  const single = bestOf(list.filter((o) => includeDefensive || !forLater(o.skill)));
  const several = single && bestTurn(battle, u, from, list);
  return several && several.score > single.score ? several : single;
}

/**
 * The best main action from `from` that aims at one of `aims` (tile keys), if any scores: e.g. a party member going
 * for an enemy that's running away (the balance tools' Subjugation autopilot).
 */
export const bestActionOn = (battle: Battle, u: Unit, from: Point, aims: Set<string>): AiAction | null => deciding(battle, () => workBestActionOn(battle, u, from, aims));

function workBestActionOn(battle: Battle, u: Unit, from: Point, aims: Set<string>): AiAction | null {
  let best: { action: AiAction; score: number } | null = null;
  for (const id of battle.skillIds(u)) {
    const skill = battle.def(u, id);
    if (!battle.isUsable(u, id) || !battle.canPay(u, skill) || battle.apCost(u, skill) === 0 || (skill.cone && !skill.cone.attack) || (skill.teleport && !skill.charge) || skill.target === 'move' || skill.target === 'passive' || skill.shield || skill.stabilize || skill.mapsArea) continue;
    for (const aim of aimPoints(battle, u, skill, from)) {
      if (!aims.has(key(aim.x, aim.y)) || !battle.canAim(u, skill, aim, from)) continue;
      const score = scoreSkill(battle, u, skill, from, aim) - chargeRisk(battle, u, skill, from, aim);
      if (score > 0 && (!best || score > best.score)) best = { action: { id, target: aim }, score };
    }
  }
  return best?.action ?? null;
}

/** Best free action (e.g. Pocket Sand) from where the unit stands now. */
export const bestFreeAction = (battle: Battle, u: Unit): AiAction | null => deciding(battle, () => workBestFreeAction(battle, u));

function workBestFreeAction(battle: Battle, u: Unit): AiAction | null {
  if (!battle.canAct(u) || u.bonusMove) return null;
  return bestFrom(battle, u, u, true)?.action ?? null;
}

/**
 * Best main action from where the unit stands now: the first of several if it has the AP for more than one (see
 * bestTurn). Falls back to overwatch (aimed at the nearest enemy) or null to wait.
 */
export const bestAction = (battle: Battle, u: Unit): AiAction | null => deciding(battle, () => workBestAction(battle, u));

function workBestAction(battle: Battle, u: Unit): AiAction | null {
  if (u.ap < 1 || u.bonusMove) return null;
  const best = bestUse(battle, u, u, options(battle, u, u, false));
  if (best) return best.action;
  const foes = battle.knownFoes(u).map((f) => f.at);
  if (foes.length === 0) return null;
  const nearest = foes.reduce((a, b) => (dist(a, u) <= dist(b, u) ? a : b));
  for (const id of battle.skillIds(u)) {
    const skill = battle.def(u, id);
    if (!skill.cone || skill.cone.attack || !battle.canUseSkill(u, id)) continue;
    const tiles = battle.rangeTiles(u, skill);
    if (tiles.length === 0) continue;
    const aim = tiles.reduce((a, b) => (dist(a, nearest) <= dist(b, nearest) ? a : b));
    return { id, target: aim };
  }
  return null;
}

/**
 * Walking distance (ignoring units, in tiles of grass: see walkField) from every tile to the nearest foe `u` knows of
 * (where its side sees it, or last saw it). Knowing of none, it heads for the other side's edge of the map, where they
 * came from.
 */
function distanceField(battle: Battle, u: Unit): Map<string, number> {
  const foes = battle.knownFoes(u).map((f) => f.at);
  const goals = foes.length ? foes : sideLine(battle.map, teamSide(battle.map, u.team === 'enemy' ? 'player' : 'enemy'), 1);
  return fieldTo(battle, u, goals);
}

/** How far `u` has to walk from every tile to the nearest of `goals` (see walkField), by ways it can take. */
const fieldTo = (battle: Battle, u: Unit, goals: Point[]) => walkField(battle.map, goals, battle.movementRules(u).light, Math.ceil(battle.stat(u, 'movement')));

// ---- self-preservation ------------------------------------------------------------

interface FoeThreat {
  foe: Unit;
  at: Point;
  reach: number;
  /** Its basic attack's damage on `u` on open ground, and how that gets there. */
  damage: number;
  how: HitKind;
}

/**
 * For each foe `u` knows of: where it is (or was last seen), how far it threatens (move + longest attack) and its
 * basic-attack damage on `u`.
 */
function foeThreats(battle: Battle, u: Unit): FoeThreat[] {
  return battle.knownFoes(u).map(({ foe: f, at }) => {
    const basic = battle.basicAttack(f);
    let range = basic.range;
    for (const id of battle.skillIds(f)) {
      const sk = battle.skillFor(f, battle.def(f, id));
      if (sk.hits?.length && sk.affects !== 'ally') range = Math.max(range, battle.skillRange(f, sk));
    }
    const damage = battle.onOpenGround(() => battle.previewHits(f, basic, u).reduce((a, b) => a + b, 0));
    return { foe: f, at, reach: battle.stat(f, 'movement') / MOVEMENT_PER_TILE + range + 0.5, damage, how: hitKind(basic) };
  });
}

/**
 * How much of a threat's damage gets through to someone on `tile`: less where cover, undergrowth or high ground shelters
 * it from a foe that shoots from where it is. (One that has to come close can come round.)
 */
const getsThrough = (battle: Battle, t: FoeThreat, tile: Point) =>
  (t.how === 'shot' || t.how === 'arc' ? pctFactor(battle.groundPcts(t.at, tile, t.how).map((g) => g.pct)) : 1);

/** Rough damage `u` could take next turn standing on `tile`. */
export function threatAt(battle: Battle, u: Unit, tile: Point, threats = foeThreats(battle, u)): number {
  return threats.reduce((sum, t) => (dist(t.at, tile) <= t.reach ? sum + t.damage * getsThrough(battle, t, tile) : sum), 0);
}

/** The damage a tile's cover, undergrowth or height would spare whoever stands there from foes that shoot. Beasts don't think of it. */
function shelter(battle: Battle, u: Unit, tile: Point, threats: FoeThreat[]): number {
  if (aiTypeOf(u) === 'beast') return 0;
  return threats.reduce((sum, t) => (dist(t.at, tile) <= t.reach ? sum + t.damage * (1 - getsThrough(battle, t, tile)) : sum), 0);
}

/** What a point of damage a tile's shelter would spare is worth next to one dealt (the foe may shoot someone else, or move). */
const SHELTER_COUNTS = 0.35;

const isLow = (u: Unit) => u.hp / u.stats.health < 0.35;

/** Allies in decent shape that a hurt unit can fall back on. */
function healthyAllies(battle: Battle, u: Unit): Unit[] {
  return battle.living(u.team).filter((a) => a !== u && a.hp / a.stats.health >= 0.5);
}

/**
 * Should a badly hurt unit fall back? Only if it has healthy allies to regroup with;
 * a unit that is alone (or whose friends are all hurt too) makes a last stand instead,
 * so fights never turn into an endless chase. Beasts and evil never regroup.
 */
export function wantsToRetreat(battle: Battle, u: Unit): boolean {
  const kind = aiTypeOf(u);
  if (kind === 'beast' || kind === 'evil') return false;
  return isLow(u) && healthyAllies(battle, u).length > 0;
}

/** How much a unit cares about danger: a little when healthy, a lot when it wants to retreat. Beasts and evil don't. */
export function caution(battle: Battle, u: Unit): number {
  const kind = aiTypeOf(u);
  if (kind === 'evil') return 0;
  if (kind === 'beast') return 0.05;
  if (wantsToRetreat(battle, u)) return 1.3;
  if (isLow(u)) return 0.15; // last stand: nothing left to lose
  return ratio(u) >= 0.6 ? 0.15 : 0.5;
}

/**
 * A side's fighting strength: its total HP times its total attack (the larger of P.Atk and M.Atk per unit), so
 * numbers count twice over, as they do in a real fight (two fighters deal twice the damage and take twice as long to kill).
 * Raiders still on their way count: the ones here know they're coming.
 */
export function sideStrength(battle: Battle, team: Unit['team']): number {
  const units = withComing(battle, battle.living(team), team);
  const hp = units.reduce((s, u) => s + u.hp, 0);
  const atk = units.reduce((s, u) => s + Math.max(u.stats.pAtk, u.stats.mAtk), 0);
  return hp * atk;
}

/**
 * A human's fear, a sliding scale: its missing Health share (0 to 1) plus DANGER_FEAR per foe that could kill it
 * next turn where it stands. Each known foe in reach counts for the share of its Health it could take, up to 1 (a
 * foe that could finish it off alone counts 1; three that each take a third count 1 between them). Below the
 * floor it doesn't think of leaving; above it, every point of fear raises the odds its side needs to hold firm.
 * A beast's fear is its missing Health alone: it doesn't see danger coming.
 */
export const FEAR = { floor: 0.4, oddsPerFear: 1, dangerFear: 0.25 };

export function fear(battle: Battle, u: Unit, threats = aiTypeOf(u) === 'beast' ? [] : foeThreats(battle, u)): number {
  const danger = u.hp > 0
    ? threats.reduce((sum, t) => (dist(t.at, u) <= t.reach ? sum + Math.min(1, t.damage / u.hp) : sum), 0) : 0;
  return (1 - ratio(u)) + FEAR.dangerFear * danger;
}

/**
 * The share of its foes' strength a human's (or a beast's) side needs to hold firm (see holdsFirm): 0 while unhurt and out of
 * reach, rising the more hurt it is and the more foes could kill it next turn. E.g. at 35% Health out of reach:
 * 0.25; unhurt with four foes in reach that could each kill it: 0.6; at 20% Health with two of them: 0.9.
 */
export function holdFirmOdds(battle: Battle, u: Unit): number {
  return oddsNeeded(fear(battle, u));
}

/** The share of its foes' strength a side needs to stand up to this much fear (none up to FEAR.floor). */
const oddsNeeded = (afraid: number) => FEAR.oddsPerFear * Math.max(0, afraid - FEAR.floor);

/** Is `team` at least `odds` times as strong as the other side? */
function strongEnough(battle: Battle, team: Team, odds: number): boolean {
  if (odds <= 0) return true;
  const foes = sideStrength(battle, team === 'enemy' ? 'player' : 'enemy');
  return foes <= 0 || sideStrength(battle, team) >= odds * foes;
}

/**
 * Is this human's (or beast's) side still in the fight? Its side's strength (itself included) is at least holdFirmOdds of
 * the other side's. Then a hurt human falls back to its friends (wantsToRetreat) rather than running for the
 * edge or giving up, and a hurt beast fights on. A unit that isn't afraid always holds firm.
 */
export function holdsFirm(battle: Battle, u: Unit): boolean {
  return strongEnough(battle, u.team, holdFirmOdds(battle, u));
}

/**
 * Does this enemy want out of the fight? A tribal fighter when its group has broken (tribeRouted); a human, or a beast below
 * BEAST_FLEE_AT, once its side's odds fall short of what its fear asks for (see holdsFirm). Evil never.
 */
export function wantsToFlee(battle: Battle, u: Unit): boolean {
  if (u.team !== 'enemy' || battle.passiveFlag(u, 'fanatic')) return false;
  switch (aiTypeOf(u)) {
    case 'evil': return false;
    case 'beast': return ratio(u) < BEAST_FLEE_AT && !holdsFirm(battle, u);
    case 'tribal': return tribeRouted(battle, u.team);
    default: return !holdsFirm(battle, u);
  }
}

/**
 * Is this human enemy wavering: as things stand, would it run for the edge or surrender on its turn? (Camps that
 * haven't been alerted don't think of it yet.)
 */
export function wavering(battle: Battle, u: Unit): boolean {
  if (!u.alive || u.team !== 'enemy' || aiTypeOf(u) !== 'human' || u.posture === 'idle' || u.posture === 'wander') return false;
  return wantsToFlee(battle, u);
}

/** Has this unit made it to the edge while fleeing? Then it escapes (see Battle.escape). */
export function shouldEscape(battle: Battle, u: Unit): boolean {
  return u.alive && wantsToFlee(battle, u) && battle.canExitAt(u);
}

/**
 * Tiles `u` can end its move on (just its own tile if it can't move). For units that watch for overwatch, also
 * works out (once) where it can get to around enemy arcs, for zoneHazard.
 */
function reachFor(battle: Battle, u: Unit): Map<string, ReachInfo> {
  if (!battle.walkCost(u)) return new Map([[key(u.x, u.y), { cost: 0, prev: null }]]);
  const reach = battle.reachable(u);
  if (watchesForOverwatch(u)) safeReaches.set(reach, battle.safeReach(u) ?? undefined);
  return reach;
}

/** Edge tiles within this many tiles of a foe are a worse way out, the closer the worse. */
const ESCAPE_FOE_RADIUS = 8;

/**
 * How costly it is to get off the map from each tile, for a fleeing unit: walking distance (in tiles of grass,
 * ignoring units) to an edge tile, where an edge tile near a foe it knows of costs extra (2 tiles for every tile closer than
 * ESCAPE_FOE_RADIUS), and so does every tile on the way that passes right by a foe (2 per foe within 2 tiles). So it
 * runs for the side away from the party, not straight past an archer to the nearest edge.
 */
export function escapeField(battle: Battle, u: Unit): Map<string, number> {
  const foes = battle.knownFoes(u).map((f) => f.at);
  const { width, height } = battle.map;
  const { costs, light } = battle.movementRules(u);
  const nearFoe = (p: Point) => foes.reduce((n, f) => n + (dist(f, p) <= 2 + 1e-9 ? 1 : 0), 0);
  const cost = new Map<string, number>();
  const open: { p: Point; c: number }[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = { x, y };
      if (!battle.canExitAt(p) || !passable(battle.map, x, y)) continue;
      const exposed = foes.reduce((sum, f) => sum + Math.max(0, ESCAPE_FOE_RADIUS - dist(f, p)), 0);
      const c = exposed * 2 + nearFoe(p) * 2;
      cost.set(key(x, y), c);
      open.push({ p, c });
    }
  }
  // Dijkstra outward from the edges (the map is small: a sort per step is fine).
  while (open.length) {
    open.sort((a, b) => a.c - b.c);
    const { p, c } = open.shift()!;
    if (c > (cost.get(key(p.x, p.y)) ?? Infinity)) continue;
    for (const d of DIRS) {
      const n = { x: p.x + d.x, y: p.y + d.y };
      if (!passable(battle.map, n.x, n.y)) continue;
      // (Walking from n to p: what p costs to enter, and what stands between.)
      const nc = c + (light ? 1 : (enterCost(battle.map.tiles[p.y][p.x], costs) + crossingCost(battle.map, n, p)) / MOVEMENT_PER_TILE) + nearFoe(n) * 2;
      if (nc < (cost.get(key(n.x, n.y)) ?? Infinity)) {
        cost.set(key(n.x, n.y), nc);
        open.push({ p: n, c: nc });
      }
    }
  }
  return cost;
}

/** Tiles a unit can end its move on this turn (just its own tile if it can't move). */
function reachableTiles(battle: Battle, u: Unit): { reach: Map<string, ReachInfo>; tiles: Point[] } {
  const reach = reachFor(battle, u);
  const tiles = [...reach.keys()].map((k) => {
    const [x, y] = k.split(',').map(Number);
    return { x, y };
  });
  return { reach, tiles };
}

/**
 * Should a human enemy give up? When it wants to flee, can't reach the edge this turn, and
 * every tile it could get to is within reach of enough damage to kill it.
 */
export function shouldSurrender(battle: Battle, u: Unit): boolean {
  if (!u.alive || u.team !== 'enemy' || aiTypeOf(u) !== 'human' || !wantsToFlee(battle, u)) return false;
  const { reach, tiles } = reachableTiles(battle, u);
  if (battle.canMove(u) && tiles.some((t) => battle.canExitAt(t))) return false;
  const threats = foeThreats(battle, u);
  const safest = Math.min(...tiles.map((t) => threatAt(battle, u, t, threats) + zoneHazard(battle, u, reach, t)));
  return safest >= u.hp;
}

/**
 * Could `u` get out of its opponent's reach this turn if it broke away? Not when it can't move
 * (Frozen, its movement AP is spent, or the opponent's Lockdown would take it) or every tile it could reach is still next to the opponent.
 * Breaking away then only hands the opponent a free attack, and the unit ends up fighting it again.
 */
function canGetAway(battle: Battle, u: Unit, opp: Unit): boolean {
  if (u.moved || u.ap < 1 || battle.isFrozen(u) || battle.passiveFlag(opp, 'opportunityPin')) return false;
  // (Where it could go once free: while engaged it can only circle its opponent.)
  for (const k of battle.reachable(u, undefined, true).keys()) {
    const [x, y] = k.split(',').map(Number);
    if (dist({ x, y }, opp) > 1.5) return true;
  }
  return false;
}

/**
 * Should an engaged unit break away? Ranged fighters do, and so does anyone badly
 * hurt, as long as the opponent's free opportunity attack won't finish them off
 * and they can actually get away (see canGetAway). It also has to mean it: the turn
 * it would play once free must end out of the opponent's reach (see leavesOpponent). Anyone standing where a Brutal
 * Strike will land breaks away if that blow would hurt more than the free attack.
 */
export function shouldDisengage(battle: Battle, u: Unit): boolean {
  const opp = battle.opponentOf(u);
  if (!opp || !battle.canAct(u) || aiTypeOf(u) === 'evil') return false;
  if (!canGetAway(battle, u, opp)) return false;
  const ranged = isRanged(battle, u);
  const hit = battle.previewHits(opp, battle.basicAttack(opp), u).reduce((a, b) => a + b, 0);
  // A wind-up (Brutalize) where it stands: worth taking the free hit to get off that tile.
  const windUp = battle.zonesAt(u).some((z) => z.def.delayed) ? battle.zoneDanger(u, []) : 0;
  if (windUp > hit && u.hp - hit > 0) return true;
  let wants: boolean;
  if (wantsToFlee(battle, u)) wants = u.hp - hit > 0;
  else if (ranged) wants = u.hp - hit > u.stats.health * 0.3;
  else wants = wantsToRetreat(battle, u) && u.hp - hit > u.stats.health * 0.1;
  return wants && leavesOpponent(battle, u, opp, hit);
}

/** Fights at range (a bow, even while engagement forces it into Melee mode; reach weapons like the spear; line-of-sight attacks). */
function isRanged(battle: Battle, u: Unit): boolean {
  const raw = SKILLS[battle.skillIds(u)[0]];
  return !!raw?.modes?.some((m) => !hasTag(SKILLS[m], 'melee')) || battle.basicAttack(u).range > 1.5 || battle.basicAttack(u).los !== undefined;
}

/**
 * What it costs a free ranged unit to end its turn on `tile`: every adjacent foe can engage it next turn,
 * and breaking away again hands that foe a free basic attack. So ranged units step back before they shoot.
 */
function pinCost(battle: Battle, u: Unit, tile: Point): number {
  if (u.engagedWith || !isRanged(battle, u)) return 0;
  let cost = 0;
  for (const f of battle.living()) {
    if (f.team === u.team || battle.hiddenFrom(u, f) || dist(f, tile) > 1.5 + 1e-9) continue;
    cost += battle.previewHits(f, battle.basicAttack(f), u).reduce((a, b) => a + b, 0);
  }
  return cost;
}

/**
 * Would `u`, once broken away from `opp` (and hurt by its opportunity attack), plan a turn that ends
 * out of the opponent's reach? If its best plan is to stay next to it (say, a point-blank shot or a
 * basic attack from where it stands), breaking away only hands over a free attack, and the unit ends
 * up engaged again (by an Engage skill such as Kick, or a Basic Attack) or right back in melee range.
 * Plans with the engagement lifted for a moment and puts everything back afterwards.
 */
function leavesOpponent(battle: Battle, u: Unit, opp: Unit, hit: number): boolean {
  const saved = { mine: u.engagedWith, theirs: opp.engagedWith, hp: u.hp, held: holdTurns.get(u) };
  u.engagedWith = null;
  if (opp.engagedWith === u.uid) opp.engagedWith = null;
  u.hp = Math.max(1, u.hp - hit);
  try {
    return dist(planTurn(battle, u).moveTo, opp) > 1.5 + 1e-9;
  } finally {
    u.engagedWith = saved.mine;
    opp.engagedWith = saved.theirs;
    u.hp = saved.hp;
    if (saved.held === undefined) holdTurns.delete(u);
    else holdTurns.set(u, saved.held);
  }
}

/**
 * Decide where to move: the tile with the best action, weighed against how dangerous
 * it is (more so when hurt). Badly hurt units with nothing worth doing retreat;
 * others advance on the enemy.
 */
export const planTurn = (battle: Battle, u: Unit): AiPlan => deciding(battle, () => workPlanTurn(battle, u));

function workPlanTurn(battle: Battle, u: Unit): AiPlan {
  // Back at a post after falling back: it joins the group there, holding the post and fighting with them like any of
  // them, and falls back again in turn if it loses half of what it has left.
  if (u.fellBack && u.post && dist(u, u.post) <= DEFEND_LEASH + EPS) {
    u.fellBack = false;
    u.fallBackAt = u.hp * DEFEND_FALL_BACK;
  }
  // A defender badly hurt falls back to the next post (not again on the way there).
  if (u.posture === 'defend' && !u.fellBack && u.fallbackPosts?.length && u.hp < (u.fallBackAt ?? u.stats.health * DEFEND_FALL_BACK)) {
    u.post = u.fallbackPosts.shift();
    u.fellBack = true;
  }
  drawingFire.delete(u);
  const held = holdTurns.get(u);
  const plan = planMove(battle, u);
  if (!pinnedDown(battle, u)) return plan;
  // Overwatch is up and the unit has allies who also fear it. If every one of them waits for someone else to go
  // first, one bow holds the whole group back forever. So: what would it do if the watch weren't there? If that
  // walk sets off the watch and the unit can take the shots, it goes, and the rest can follow once the watch is spent.
  const afterFirst = holdTurns.get(u);
  if (held === undefined) holdTurns.delete(u);
  else holdTurns.set(u, held);
  drawingFire.add(u);
  const bold = planMove(battle, u);
  const moved = bold.moveTo.x !== plan.moveTo.x || bold.moveTo.y !== plan.moveTo.y || bold.action?.id !== plan.action?.id
    || bold.action?.target.x !== plan.action?.target.x || bold.action?.target.y !== plan.action?.target.y;
  const shots = moved ? battle.overwatchDanger(u, battle.routeTo(u, bold.moveTo, true)) + boldChargeRisk(battle, u, bold) : 0;
  if (moved && shots > 0 && u.hp - shots > u.stats.health * DRAW_FIRE_HEALTH) return bold;
  drawingFire.delete(u);
  if (afterFirst === undefined) holdTurns.delete(u);
  else holdTurns.set(u, afterFirst);
  return plan;
}

/**
 * Could enemy overwatch be pinning `u` and its group down? It watches for overwatch, can move, can see an enemy
 * watch that's up, and has at least one living ally that watches for it too. (A lone unit staying out of an arc is
 * fine; a group that all wait for each other is not.)
 */
function pinnedDown(battle: Battle, u: Unit): boolean {
  if (!watchesForOverwatch(u) || !battle.canMove(u) || battle.isStealthed(u)) return false;
  if (!battle.living().some((w) => w.team !== u.team && w.overwatch && !battle.hiddenFrom(u, w))) return false;
  return battle.living(u.team).some((a) => a !== u && watchesForOverwatch(a));
}

/** Overwatch shots a planned charge (from where the unit will stand) would draw. */
function boldChargeRisk(battle: Battle, u: Unit, plan: AiPlan): number {
  const skill = plan.action && battle.def(u, plan.action.id);
  if (!skill || !skill.charge || skill.teleport) return 0;
  const path = battle.chargePath(u, plan.action!.target, plan.moveTo, skill);
  return path ? battle.overwatchDanger(u, path) : 0;
}

/** planTurn's plan, weighing enemy overwatch unless the unit is drawing the fire (see drawingFire). */
function planMove(battle: Battle, u: Unit): AiPlan {
  const reach = reachFor(battle, u);
  // A defender stays near its post (unless it's running for its life).
  const leashed = defenderLeashed(battle, u) && !wantsToFlee(battle, u);
  const tiles = [...reach.keys()].map((k) => {
    const [x, y] = k.split(',').map(Number);
    return { x, y };
  }).filter((t) => !leashed || withinLeash(u, t) || (t.x === u.x && t.y === u.y));

  const threats = foeThreats(battle, u);
  const care = caution(battle, u);
  const danger = new Map(tiles.map((t) => [key(t.x, t.y), threatAt(battle, u, t, threats)]));
  const hazard = (t: Point) => zoneHazard(battle, u, reach, t);

  // Engaged: it can only circle its opponent, to wherever it fights best from (leaving takes a Disengage first).
  if (u.engagedWith) return attackPlan(battle, u, tiles, reach, danger, care, threats)?.plan ?? { moveTo: { x: u.x, y: u.y } };

  // Fleeing enemies run for the map edge: the safest edge tile if they can reach one this turn, otherwise along
  // the safest way out (see escapeField): toward an edge away from their foes, not just the nearest one.
  if (wantsToFlee(battle, u) && battle.walkCost(u)) {
    const risk = (t: Point) => danger.get(key(t.x, t.y))! + hazard(t);
    const exits = tiles.filter((t) => battle.canExitAt(t));
    if (exits.length) return { moveTo: exits.reduce((a, b) => (risk(b) < risk(a) ? b : a)) };
    const field = escapeField(battle, u);
    // Taking a hit worth 10% of its Health is worth a tile of extra running.
    const rank = (t: Point) => (field.get(key(t.x, t.y)) ?? Infinity) + risk(t) / (u.stats.health * 0.1);
    return { moveTo: tiles.reduce((a, b) => (rank(b) < rank(a) ? b : a)) };
  }

  // A raider with no one near heads for the village (and stays there to plunder), attacking on the way if it can.
  if (raidsOn(battle, u)) {
    if (battle.village.has(key(u.x, u.y))) return { moveTo: { x: u.x, y: u.y } };
    const field = fieldTo(battle, u, [...battle.village].map(tileOf));
    const rank = (t: Point) => (field.get(key(t.x, t.y)) ?? Infinity) + hazard(t) / (u.stats.health * 0.05);
    return { moveTo: tiles.reduce((a, b) => (rank(b) < rank(a) ? b : a), { x: u.x, y: u.y } as Point) };
  }

  const best = attackPlan(battle, u, tiles, reach, danger, care, threats);
  if (best) return best.plan;

  // A defender away from its post (it fell back, or was drawn off) heads back to it.
  if (leashed && u.post && dist(u, u.post) > DEFEND_LEASH + EPS) {
    return { moveTo: tiles.reduce((a, b) => (dist(b, u.post!) < dist(a, u.post!) ? b : a), { x: u.x, y: u.y } as Point) };
  }

  // Badly hurt with nothing worth the risk: regroup with healthy allies, on the safest
  // tile available (ties: closer to an ally).
  const field = distanceField(battle, u);
  if (wantsToRetreat(battle, u)) {
    const friends = healthyAllies(battle, u);
    const nearFriend = (p: Point) => Math.min(...friends.map((f) => dist(f, p)));
    let moveTo: Point = { x: u.x, y: u.y };
    let bestRisk = (danger.get(key(u.x, u.y)) ?? Infinity) + hazard(u);
    let bestNear = nearFriend(u);
    for (const tile of tiles) {
      const r = danger.get(key(tile.x, tile.y))! + hazard(tile);
      const near = nearFriend(tile);
      if (r < bestRisk - 1e-9 || (Math.abs(r - bestRisk) < 1e-9 && near < bestNear)) {
        bestRisk = r;
        bestNear = near;
        moveTo = tile;
      }
    }
    return { moveTo };
  }

  // Otherwise advance on the enemy. Wounded units won't walk into a spot that could get
  // them killed, but only hold back for a couple of turns; healthy ones always press on
  // (otherwise weak units like rats never come).
  const held = holdTurns.get(u) ?? 0;
  const wary = u.hp / u.stats.health < 0.6 && held < MAX_HOLD_TURNS;
  // Zone damage counts as extra distance (5% of max HP ~ one tile), so units walk around Firestorms when they can.
  // Tribal fighters also keep their loose formation: straying from the group counts as extra distance.
  const how = tactics.get(battle)?.[u.team];
  // Humans go from cover to cover.
  const lure = (t: Point) => (aiTypeOf(u) === 'human' ? shelter(battle, u, t, threats) * SHELTER_COUNTS : 0);
  const zoneTiles = (t: Point) => (hazard(t) - lure(t) - (how?.tile(u, t) ?? 0)) / (u.stats.health * 0.05) + formation(battle, u, t) / 20;
  let moveTo: Point = { x: u.x, y: u.y };
  let bestDist = (field.get(key(u.x, u.y)) ?? Infinity) + zoneTiles(u);
  for (const tile of tiles) {
    const d = (field.get(key(tile.x, tile.y)) ?? Infinity) + zoneTiles(tile);
    const r = danger.get(key(tile.x, tile.y))!;
    if (d < bestDist && (!wary || r < u.hp || r <= danger.get(key(u.x, u.y))!)) {
      bestDist = d;
      moveTo = tile;
    }
  }
  holdTurns.set(u, moveTo.x === u.x && moveTo.y === u.y ? held + 1 : 0);
  return { moveTo };
}

/**
 * The best place to move and act from (attacks and support only: defensive self-buffs
 * shouldn't make a unit stand still instead of advancing), with its score. Null if nothing scores.
 */
function attackPlan(
  battle: Battle, u: Unit, tiles: Point[], reach: Map<string, ReachInfo>, danger: Map<string, number>, care: number, threats: FoeThreat[],
): { plan: AiPlan; score: number } | null {
  const leastDanger = Math.min(...danger.values());
  const how = tactics.get(battle)?.[u.team];
  let best: { plan: AiPlan; score: number } | null = null;
  const back = stepBack(battle, u, reach, danger, care, tiles);
  for (const tile of tiles) {
    // (Staying put leaves it an AP for more.)
    const list = options(battle, u, tile, false);
    let found = bestUse(battle, u, tile, list, false);
    // Light Feet: shoot from here, then step back.
    if (back && tile.x === u.x && tile.y === u.y) found = shotThenStep(battle, u, list, back.worth, found?.score ?? 0) ?? found;
    if (!found) continue;
    const free = bestFrom(battle, u, tile, true)?.score ?? 0;
    // Somewhere to shelter from foes that shoot.
    const terrain = shelter(battle, u, tile, threats) * SHELTER_COUNTS;
    // Danger that can't be avoided anyway (even the safest reachable tile has it) costs nothing,
    // so a unit that's already in the thick of it still fights instead of freezing.
    const risk = care * (danger.get(key(tile.x, tile.y))! - leastDanger);
    // Zone damage on the way and at the end is certain, so it counts in full.
    const score = found.score + free * 0.5 + terrain - risk - zoneHazard(battle, u, reach, tile) - reach.get(key(tile.x, tile.y))!.cost * 0.1
      - formation(battle, u, tile) - pinCost(battle, u, tile) + crowdValue(battle, u, tile) + (how?.tile(u, tile) ?? 0);
    if (score > (best?.score ?? 0)) best = { plan: { moveTo: tile, action: found.action }, score };
  }
  return best;
}

/** What a tile with no foe in range costs someone stepping back after a shot, as a share of a basic attack: it has to walk up again to shoot. */
const OUT_OF_RANGE = 0.25;

/** How much a unit minds danger, at least, when it has shot and only has to choose where to stand: getting away costs it little then. */
const STEP_BACK_CARE = 0.5;

/**
 * Light Feet: where `u` would go with the movement AP its shots leave it, and how much better off it would be there than
 * where it stands. Null if it doesn't have the passive, can't move, or has nowhere better to go.
 */
function stepBack(battle: Battle, u: Unit, reach: Map<string, ReachInfo>, danger: Map<string, number>, care: number, tiles: Point[]): { to: Point; worth: number } | null {
  if (u.engagedWith || !battle.passiveFlag(u, 'shotsKeepMove') || !battle.canMove(u)) return null;
  const basic = battle.basicAttack(u);
  const foes = battle.knownFoes(u);
  const shot = foes.length ? Math.max(...foes.map(({ foe }) => battle.previewHits(u, basic, foe).reduce((a, b) => a + b, 0))) : 0;
  const cost = (t: Point) => care * danger.get(key(t.x, t.y))! + pinCost(battle, u, t) + zoneHazard(battle, u, reach, t) + reach.get(key(t.x, t.y))!.cost * 0.1
    + (foes.some(({ at }) => withinRange(dist(t, at), basic.range)) ? 0 : shot * OUT_OF_RANGE);
  const here = cost(u);
  let best: { to: Point; worth: number } | null = null;
  for (const t of tiles) {
    const worth = here - cost(t);
    if (worth > (best?.worth ?? EPS)) best = { to: t, worth };
  }
  return best;
}

/** The best shot in `list` that leaves `u` the AP to step back after it, if the two are worth more than `than`. */
function shotThenStep(battle: Battle, u: Unit, list: Option[], worth: number, than: number): Option | null {
  const shot = bestOf(list.filter((o) => battle.isShot(u, o.skill) && battle.apCost(u, o.skill) < u.ap));
  return shot && shot.score + worth > than ? { ...shot, score: shot.score + worth } : null;
}

/** Light Feet: the next step of a turn of shooting and stepping back, if that's worth more than all `u` could do from where it stands. */
const lightStep = (battle: Battle, u: Unit): AiStep | null => (battle.passiveFlag(u, 'shotsKeepMove') ? deciding(battle, () => workLightStep(battle, u)) : null);

function workLightStep(battle: Battle, u: Unit): AiStep | null {
  if (u.engagedWith || !battle.canMove(u)) return null;
  const { reach, tiles } = reachableTiles(battle, u);
  const threats = foeThreats(battle, u);
  const back = stepBack(battle, u, reach, new Map(tiles.map((t) => [key(t.x, t.y), threatAt(battle, u, t, threats)])), Math.max(STEP_BACK_CARE, caution(battle, u)), tiles);
  if (!back) return null;
  const list = options(battle, u, u, false);
  const stay = bestUse(battle, u, u, list)?.score ?? 0;
  const shot = shotThenStep(battle, u, list, back.worth, stay);
  if (shot) return { do: 'use', ...shot.action };
  // (Before its first shot, where to stand was for planTurn to say.)
  return u.ap < AP_PER_TURN && back.worth > stay ? { do: 'move', to: back.to } : null;
}

/** What a Sidestep has to gain to be worth its mana, as a share of a basic attack. */
const SIDESTEP_GAIN = 0.15;

/** Sidestep: the tile next to `u` (or its own) from which, out of any engagement, it could do more with the AP left after it than it can with all of its AP from here. */
const sideStep = (battle: Battle, u: Unit): AiStep | null => deciding(battle, () => workSideStep(battle, u));

function workSideStep(battle: Battle, u: Unit): AiStep | null {
  const id = battle.skillIds(u).find((x) => SKILLS[x].step);
  const skill = id && battle.def(u, id);
  if (!skill || u.ap <= battle.apCost(u, skill) || !battle.canUseSkill(u, skill.id)) return null;
  const mana = u.mp - battle.skillMana(u, skill);
  const foes = battle.knownFoes(u);
  const basic = Math.max(0, ...foes.map(({ foe }) => battle.previewHits(u, battle.basicAttack(u), foe).reduce((a, b) => a + b, 0)));
  let most = (bestUse(battle, u, u, options(battle, u, u, false))?.score ?? 0) + basic * SIDESTEP_GAIN;
  let to: Point | null = null;
  for (const tile of battle.rangeTiles(u, skill)) {
    // (Going there takes as much AP as walking would; staying put, one less to spend.)
    const stays = tile.x === u.x && tile.y === u.y;
    const there = battle.asIfFree(u, () => bestUse(battle, u, tile, options(battle, u, tile, false)
      .filter((o) => battle.skillMana(u, o.skill) <= mana && (!stays || battle.apCost(u, o.skill) < u.ap))))?.score ?? 0;
    if (there <= most + EPS) continue;
    most = there;
    to = tile;
  }
  return to && { do: 'use', id: skill.id, target: to };
}

/** The share of a neighbour's attack a tile's crowding is worth: it may not attack at all, or may move off first. */
const CROWDING_COUNTS = 0.6;

/**
 * Spacing: what standing on `tile` takes from the attacks of the units next to it. Good next to foes, bad next to
 * friends. Beasts don't think of it, and evil doesn't care about its friends.
 */
function crowdValue(battle: Battle, u: Unit, tile: Point): number {
  const kind = aiTypeOf(u);
  const { attackPenalty, diagonal } = battle.rules.spacing;
  if (kind === 'beast' || !attackPenalty) return 0;
  let value = 0;
  for (const o of battle.living()) {
    if (o === u || dist(o, tile) > 1.5 + EPS || battle.hiddenFrom(u, o)) continue;
    // (Room to Swing: it doesn't mind.)
    if (o.team !== u.team && battle.passiveFlag(o, 'roomToSwing')) continue;
    const share = attackPenalty * (o.x !== tile.x && o.y !== tile.y ? diagonal : 1);
    const loss = share * Math.max(battle.stat(o, 'pAtk'), battle.stat(o, 'mAtk')) * CROWDING_COUNTS;
    if (o.team !== u.team) value += loss;
    else if (kind !== 'evil') value -= loss;
  }
  return value;
}

/**
 * Which bow mode the unit should be in this turn (index), or null to leave it. Archers fight
 * at range: they pick whichever ranged mode (Direct or Indirect) gives the best turn, and
 * only fight in Melee when engaged (which happens on its own; see Battle.activeMode).
 */
export const preferredMode = (battle: Battle, u: Unit): number | null => deciding(battle, () => workPreferredMode(battle, u));

function workPreferredMode(battle: Battle, u: Unit): number | null {
  const modes = battle.modesOf(u);
  if (!modes || battle.opponentOf(u) || !battle.skillIds(u).some((id) => SKILLS[id].switchMode)) return null;
  const ranged = modes.map((m, i) => ({ m, i })).filter(({ m }) => !hasTag(SKILLS[m], 'melee')).map(({ i }) => i);
  if (ranged.length === 0) return null;
  const reach = reachFor(battle, u);
  const tiles = [...reach.keys()].map((k) => {
    const [x, y] = k.split(',').map(Number);
    return { x, y };
  });
  const threats = foeThreats(battle, u);
  const danger = new Map(tiles.map((t) => [key(t.x, t.y), threatAt(battle, u, t, threats)]));
  const care = caution(battle, u);
  const current = u.weaponMode;
  // Ties keep the current mode if it's a ranged one, otherwise the first ranged mode (Direct).
  let bestMode = ranged.includes(current) ? current : ranged[0];
  let bestScore = -Infinity;
  try {
    for (const i of [bestMode, ...ranged.filter((i) => i !== bestMode)]) {
      u.weaponMode = i;
      const score = attackPlan(battle, u, tiles, reach, danger, care, threats)?.score ?? 0;
      if (score > bestScore) {
        bestScore = score;
        bestMode = i;
      }
    }
  } finally {
    u.weaponMode = current;
  }
  return bestMode === current ? null : bestMode;
}

/**
 * Cost of standing on `tile` for a tribal fighter's loose formation: straying more than TRIBE_SPREAD tiles
 * from the nearest member of its group, or crowding right next to several of them. 0 for everyone else.
 */
function formation(battle: Battle, u: Unit, tile: Point): number {
  if (aiTypeOf(u) !== 'tribal') return 0;
  const pack = tribe(battle, u);
  if (pack.length === 0) return 0;
  const nearest = Math.min(...pack.map((a) => dist(a, tile)));
  const crowd = pack.filter((a) => dist(a, tile) <= 1.5).length;
  return Math.max(0, nearest - TRIBE_SPREAD) * 20 + Math.max(0, crowd - 1) * 10;
}

/** What it costs to stand where fire will spread to by the end of the round, as a share of max Health. */
const FLAMES_COMING = 0.02;
/** The same for a stack of Chilled (or Shocked) picked up on the ground, and for Freezing there. */
const CHILL = 0.02;
const FREEZING = 0.08;

/**
 * Certain damage on the way to `tile`: zones (each zone tile entered, and ending the turn there) and, for units that
 * watch for it (see watchesForOverwatch), enemy overwatch the walk would set off.
 */
function zoneHazard(battle: Battle, u: Unit, reach: Map<string, ReachInfo>, tile: Point): number {
  const watch = wary(u) && battle.living().some((w) => w.team !== u.team && w.overwatch);
  if (battle.zones.length === 0 && !watch) return 0;
  // Fire about to reach the tile: it would have to move off again.
  let coming = nextFires.get(reach);
  if (!coming) nextFires.set(reach, (coming = battle.nextFires()));
  const flames = (coming.get(key(tile.x, tile.y)) ?? 0) * u.stats.health * FLAMES_COMING;
  // The route the move will really take (around overwatch when the unit watches for it and can).
  const path = battle.routeTo(u, tile, watch, reach, watch ? safeReaches.get(reach) : undefined);
  // Frozen Ground does no damage, but a slower walk costs it too, and not walking at all more.
  const chill = battle.zoneStacks(u, path).reduce((sum, { id, stacks, over }) => sum + (STATUSES[id].damagePctMaxHpPerStack ? 0 : over ? FREEZING : CHILL * stacks), 0) * u.stats.health;
  return battle.zoneDanger(u, path) + flames + chill + (watch ? battle.overwatchDanger(u, path) : 0);
}

/** reachable(u) map → where fire may have spread to by the end of the round (and how likely), worked out once per planning pass. */
const nextFires = new WeakMap<Map<string, ReachInfo>, Map<string, number>>();

/** reachable(u) map → the same unit's safe reach around overwatch, worked out once per planning pass. */
const safeReaches = new WeakMap<Map<string, ReachInfo>, Map<string, ReachInfo> | undefined>();

/** Turns in a row a unit has held back instead of advancing (so it never waits forever). */
const holdTurns = new WeakMap<Unit, number>();
const MAX_HOLD_TURNS = 2;

/**
 * The order a side's units take their turns in: those already engaged first, so when they circle their opponent the
 * others can use the room they make.
 */
export const turnOrder = (units: readonly Unit[]): Unit[] => [...units.filter((u) => u.engagedWith), ...units.filter((u) => !u.engagedWith)];

// ---- wandering ----------------------------------------------------------------------

/** A wandering enemy walks this share of its Movement a turn. */
export const WANDER_PACE = 0.5;
/** Its next waypoint is a random tile within this many tiles of it. */
const WANDER_RANGE = 6;

/**
 * Where a wandering enemy (posture 'wander') walks this turn: toward its waypoint, at WANDER_PACE of its Movement,
 * picking a new random waypoint when it gets there or can't get closer. Null: it stays put. It still wakes the usual
 * way (Battle.wakeEnemies), and then hunts.
 */
export function wanderStep(battle: Battle, u: Unit): Point | null {
  if (!battle.canMove(u)) return null;
  const reach = battle.reachable(u);
  const budget = battle.stat(u, 'movement') * WANDER_PACE;
  for (let tries = 0; tries < 3; tries++) {
    if (!u.waypoint || dist(u, u.waypoint) < 1.5) u.waypoint = randomWaypoint(battle, u);
    if (!u.waypoint) return null;
    let best: Point | null = null;
    let bestD = dist(u, u.waypoint) - 0.5;
    for (const [k, info] of reach) {
      if (info.cost > budget + EPS || info.hazards) continue;
      const [x, y] = k.split(',').map(Number);
      const other = battle.unitAt(x, y);
      if (other && other !== u) continue;
      const d = dist({ x, y }, u.waypoint);
      if (d < bestD) {
        best = { x, y };
        bestD = d;
      }
    }
    if (best) return best;
    u.waypoint = undefined;
  }
  return null;
}

/** A wanderer in a group (Explore) picks waypoints within this many tiles of where its calm groupmates are. */
const GROUP_TETHER = 3;

function randomWaypoint(battle: Battle, u: Unit): Point | undefined {
  // A group drifts together: stay near the middle of the groupmates still roaming (the group as a whole wanders,
  // since each step moves the middle a little).
  const mates = u.group === undefined ? [] : battle.living('enemy').filter((o) => o.group === u.group && isCalm(o));
  const mid = mates.length > 1 ? { x: mates.reduce((a, o) => a + o.x, 0) / mates.length, y: mates.reduce((a, o) => a + o.y, 0) / mates.length } : null;
  const tiles: Point[] = [];
  for (let y = 0; y < battle.map.height; y++) {
    for (let x = 0; x < battle.map.width; x++) {
      const p = { x, y };
      if (!passable(battle.map, x, y) || dist(u, p) > WANDER_RANGE || dist(u, p) < 2) continue;
      if (mid && dist(mid, p) > GROUP_TETHER + Math.sqrt(mates.length)) continue;
      tiles.push(p);
    }
  }
  return tiles.length ? tiles[Math.floor(battle.rng() * tiles.length)] : undefined;
}

/**
 * How far (tiles) a defender (posture 'defend') walks from its post while it's held there (see defenderLeashed). An
 * attack that carries it forward (a charge or a leap) can take it further for a turn; it then heads back.
 */
export const DEFEND_LEASH = 3;
/**
 * Below this share of its Health, a defender falls back to the next post (if it has one) and joins the group there;
 * there, below this share of the HP it arrived with, it falls back again.
 */
export const DEFEND_FALL_BACK = 0.5;

/**
 * Is a defender in contact with the party: it sees a party member with its own eyes (its Vision, line of sight, not
 * Stealthed), or is engaged with one? What its allies see doesn't count.
 */
export function inContact(battle: Battle, u: Unit): boolean {
  if (u.engagedWith) return true;
  const vision = battle.stat(u, 'vision');
  return battle.living().some((f) => f.team !== u.team && !battle.isStealthed(f)
    && withinRange(dist(u, f), vision) && hasLineOfSight(battle.map, u, f));
}

/**
 * Does a defender keep to its post this turn? Until it makes contact with the party it holds its post; in contact
 * it leaves it and fights as usual; once it loses contact it goes back. One falling back keeps going to its new post
 * even in contact; once there, it's one of that post's group, and goes by the same rules.
 */
export function defenderLeashed(battle: Battle, u: Unit): boolean {
  return u.posture === 'defend' && !!u.post && (!!u.fellBack || !inContact(battle, u));
}

/**
 * Can a defender end its move on `t`? Within DEFEND_LEASH of its post, or (when it's outside that, say it has just
 * fallen back) no further from the post than it is now. Anyone else can go anywhere.
 */
export function withinLeash(u: Unit, t: Point): boolean {
  if (u.posture !== 'defend' || !u.post) return true;
  const d = dist(t, u.post);
  return d <= DEFEND_LEASH + EPS || d <= dist(u, u.post) + EPS;
}

/** A raider (posture 'raid') fights as usual once a party member it knows of is within this many tiles. */
export const RAID_ENGAGE = 3;

/**
 * Does a raider go for the village this turn (rather than fight)? Not when it's engaged, running for its life, or
 * knows of a party member within RAID_ENGAGE tiles, nor once it's in the village with a party member it knows of
 * in there too (nothing is plundered while the party holds it, so it fights for it).
 */
export function raidsOn(battle: Battle, u: Unit): boolean {
  if (u.posture !== 'raid' || !battle.village.size || u.engagedWith || wantsToFlee(battle, u)) return false;
  if (battle.plundered >= 1 - EPS) return false; // nothing left to take: turn on the party
  const known = battle.knownFoes(u);
  if (battle.village.has(key(u.x, u.y)) && known.some((f) => battle.village.has(key(f.at.x, f.at.y)))) return false;
  return !known.some((f) => dist(f.at, u) <= RAID_ENGAGE + EPS);
}

/**
 * Nimble Escape (Hit and Run): where `u` goes with the free move its attack got it: the tile in reach
 * where it's safest (engaged: of those around its opponent). In as much danger everywhere, it at least steps back from
 * the nearest foe. Null when it has no free move, can't use it (Frozen), or is as well off where it stands.
 */
export function bonusMoveTile(battle: Battle, u: Unit): Point | null {
  if (!u.bonusMove || !battle.canMove(u) || battle.outcome()) return null;
  const threats = foeThreats(battle, u);
  // How far off the nearest foe is: it only matters while one could get to it, and not in an engagement.
  const room = (p: Point) => (u.engagedWith ? 0 : Math.min(...threats.map((t) => dist(t.at, p))));
  let safest: Point | null = null;
  let least = threatAt(battle, u, u, threats);
  let most = room(u);
  for (const tile of reachableTiles(battle, u).tiles) {
    const threat = threatAt(battle, u, tile, threats);
    if (threat > least - EPS && (threat > least + EPS || least < EPS || room(tile) <= most + EPS)) continue;
    safest = tile;
    least = threat;
    most = room(tile);
  }
  return safest;
}

/** One thing a unit does on its turn (see aiTurn). */
export type AiStep =
  /** Ends its turn without a word: a camp that hasn't been alerted, a Statue holding still. */
  | { do: 'stay' }
  /** A calm wanderer's stroll. */
  | { do: 'wander'; to: Point }
  /** A Statue comes to life. */
  | { do: 'wake' }
  | { do: 'surrender' }
  | { do: 'disengage' }
  | { do: 'mode'; mode: number }
  | { do: 'move'; to: Point }
  /** A second move, for the rest of its AP (see dashOn). */
  | { do: 'dash'; to: Point }
  | { do: 'escape' }
  | { do: 'use'; id: string; target: Point }
  | { do: 'wait' };

/** Does a Statue (Dormant) hold still this turn? Not one that came to raid a village (Defense): it would never get there. */
function holdsStill(battle: Battle, u: Unit): boolean {
  return u.statuses.some((s) => STATUSES[s.id]?.dormant) && u.posture !== 'raid' && u.hp >= u.stats.health
    && !battle.living().some((t) => t.team !== u.team && dist(t, u) <= DORMANT_WAKE + EPS);
}

/**
 * Where `u` Dashes with the AP it has left after its move: on along its way (running for the edge, making for the
 * village or its post, or closing in on a foe). Null if there's something worth doing from here instead, or if it can
 * get at a foe next turn from where it is: then it would only walk into the first blow.
 */
function dashOn(battle: Battle, u: Unit): Point | null {
  if (!battle.canDash(u)) return null;
  const plan = planTurn(battle, u);
  if (plan.action || (plan.moveTo.x === u.x && plan.moveTo.y === u.y)) return null;
  const going = wantsToFlee(battle, u) || raidsOn(battle, u) || defenderLeashed(battle, u);
  if (!going && battle.knownFoes(u).some((f) => getsTo(battle, u, { ...f.foe, x: f.at.x, y: f.at.y } as Unit, 1))) return null;
  return plan.moveTo;
}

/** More free actions than anyone has: a turn always ends. */
const MAX_ACTIONS = 8;

/** What `u` does from where it stands: its free actions and its AP, on whatever is worth most, as steps (see aiTurn). */
export function* aiActions(battle: Battle, u: Unit): Generator<AiStep, void, void> {
  const on = () => u.alive && !battle.outcome() && battle.canAct(u) && !u.bonusMove;
  function* frees(): Generator<AiStep, void, void> {
    for (let i = 0; i < MAX_ACTIONS && on(); i++) {
      const free = bestFreeAction(battle, u);
      if (!free) return;
      yield { do: 'use', ...free };
    }
  }
  yield* frees();
  for (let i = 0; i < MAX_ACTIONS && on(); i++) {
    const step = lightStep(battle, u) ?? sideStep(battle, u);
    if (step) {
      yield step;
      continue;
    }
    const action = bestAction(battle, u);
    if (!action) {
      if (!i) yield { do: 'wait' };
      break;
    }
    yield { do: 'use', ...action };
  }
  yield* frees();
}

/**
 * One unit's whole turn, a step at a time. Whoever plays it carries out each step before asking for the next: the
 * battle scene with its animations, the tests and the simulations at once (runAiTurn). So both play the same turn.
 */
export function* aiTurn(battle: Battle, u: Unit): Generator<AiStep, void, void> {
  // An idle camp waits until it's alerted (Battle.wakeEnemies); wanderers roam.
  if (u.posture === 'idle' || u.posture === 'wander') {
    const to = u.posture === 'wander' ? wanderStep(battle, u) : null;
    if (to) yield { do: 'wander', to };
    if (u.alive && battle.canAct(u)) yield { do: 'stay' };
    return;
  }
  // A Statue holds still until an enemy comes within DORMANT_WAKE tiles or it's hurt; then it wakes for good.
  if (holdsStill(battle, u)) {
    yield { do: 'stay' };
    return;
  }
  if (u.statuses.some((s) => STATUSES[s.id]?.dormant)) yield { do: 'wake' };
  if (shouldSurrender(battle, u)) {
    yield { do: 'surrender' };
    return;
  }
  if (shouldDisengage(battle, u)) yield { do: 'disengage' };
  if (!u.alive || battle.outcome()) return;
  const mode = preferredMode(battle, u);
  if (mode !== null) yield { do: 'mode', mode };
  const plan = planTurn(battle, u);
  if (battle.canMove(u) && (plan.moveTo.x !== u.x || plan.moveTo.y !== u.y)) yield { do: 'move', to: plan.moveTo };
  if (shouldEscape(battle, u)) {
    yield { do: 'escape' };
    return;
  }
  if (!u.alive || battle.outcome() || !battle.canAct(u)) return;
  // On its way somewhere with nobody in reach: it keeps going.
  const on = plan.action ? null : dashOn(battle, u);
  if (on) {
    yield { do: 'dash', to: on };
    return;
  }
  yield* aiActions(battle, u);
  // Nimble Escape (Hit and Run): the free move after its attack, then whatever it still has the AP for from there.
  const away = bonusMoveTile(battle, u);
  if (!away) return;
  yield { do: 'move', to: away };
  for (let i = 0; i < MAX_ACTIONS && u.alive && !battle.outcome() && battle.canAct(u) && u.ap > 0; i++) {
    const action = bestAction(battle, u);
    if (!action) return;
    yield { do: 'use', ...action };
  }
}

/** Carry out a step at once. */
export function takeStep(battle: Battle, u: Unit, step: AiStep): void {
  switch (step.do) {
    case 'stay':
    case 'wait': battle.wait(u); break;
    case 'wander': battle.move(u, step.to); break;
    case 'wake': u.statuses = u.statuses.filter((s) => !STATUSES[s.id]?.dormant); break;
    case 'surrender': battle.surrender(u); break;
    case 'disengage': battle.disengage(u); break;
    case 'mode': battle.setWeaponMode(u, step.mode); break;
    case 'move': battle.move(u, step.to, watchesForOverwatch(u)); break;
    case 'dash': battle.dash(u, step.to, watchesForOverwatch(u)); break;
    case 'escape': battle.escape(u); break;
    case 'use': battle.perform(u, step.id, step.target); break;
  }
}

/** Play one unit's whole turn at once (the tests and the simulator; the battle scene animates the same steps). */
export function runAiTurn(battle: Battle, u: Unit): void {
  for (const step of aiTurn(battle, u)) takeStep(battle, u, step);
}
