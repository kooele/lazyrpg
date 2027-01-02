// How the simulated party plays together (ai.ts Tactics), on top of the battle AI each member runs on: closer to what a
// person would do than five fighters each picking their own best hit.
//
//  - Focus: the party goes for the enemy worth most to put down soonest (its attack over the turns it would take the
//    members left to act), and most of all for one they can finish this turn.
//  - Healing and shields: an enemy that heals or shields itself goes first if the party can burst it down (this turn or by
//    the end of the next, whatever it heals back) or lock it down: with a status that stops its healing (a troll's or a
//    hydra's: Burn; a werewolf's: a Holy hit), or by engaging one that drains life from afar, which then can't cast.
//    Otherwise it's left for last while there are others in reach: damage it would only heal back, or a shield that's about
//    to fade, is worth little. Once only such enemies are left, everyone goes for the same one.
//  - No way out: with the upper hand, against an enemy that could run (or is running), members end their turns where they
//    shut off its way to the edge, and rather than wound one enough to run, they hit another until they can finish it.
import { STATUSES, hasTag } from '../../src/data/content';
import type { SkillDef } from '../../src/data/types';
import { aiTypeOf, playWith, sideStrength, turnOrder, wantsToFlee, type Tactics } from '../../src/game/ai';
import type { Battle, Unit } from '../../src/game/battle';
import { DIRS, DIRS8, MOVEMENT_PER_TILE, dist, key, passable, type Point } from '../../src/game/grid';

/** The upper hand: the party's strength (ai.ts sideStrength) over the enemy's. */
const UPPER_HAND = 1.2;
/** Beasts run from 40% Health (ai.ts), people when afraid: one that would end the turn below this may well be off. */
const MAY_RUN_AT = 0.45;
/** Members close in around it one round before that, so they're in its way when it goes. */
const CLOSE_IN_ROUNDS = 1.75;
/** What shutting off an enemy's way out is worth, next to its Health: more than standing next to it costs the archer. */
const SHUT_WORTH = 0.6;
/** A place in a ring that closes: with every side of it taken, it can't move at all. */
const RING_WORTH = 0.8;
/** Before that, from this many rounds' damage off running: a side of it, or being near enough to take one next turn (this many tiles). */
const GATHER_ROUNDS = 3.5;
const SIDE_WORTH = 0.1;
const NEAR_WORTH = 0.06;
const NEAR = 3;
/** What stopping it is worth (the stack that freezes it), next to its Health. */
const STOP_WORTH = 0.35;
/** The share of the blows an engaged caster can't strike that engaging it is worth: it may break away (for a free hit). */
const PIN_SHARE = 0.5;
/** Execute and the like are kept for a target that has lost this much, if it isn't about to fall anyway. */
const SAVE_ABOVE = 0.55;

/** What the party makes of one enemy, worked out as a member's turn starts. */
interface Mark {
  /** Damage the members left to act could do to it this turn, and what it takes to put it down (Health and shield). */
  burst: number;
  pool: number;
  /** Damage the whole party could do to it in a round. */
  round: number;
  /** What it gets back a turn: healing, drained life, shields. */
  sustain: number;
  /** The party can burst it down, or it's locked down (or the member acting can see to that), so its healing won't save it: it goes first, not last. */
  prey: boolean;
  /** What engaging it is worth: the blows from afar it can't strike then (0 if it's engaged, or fights up close anyway). */
  pin: number;
  /** Could it run for the edge, and is it running now? */
  canRun: boolean;
  running: boolean;
}

/** The most damage `m` could do to `t` this turn (or in a `fresh` one, if it has acted already), 0 if it can't get to it. */
function bestHit(b: Battle, m: Unit, t: Unit, fresh = false): number {
  if (m.engagedWith && m.engagedWith !== t.uid) return 0;
  const walk = fresh || b.canMove(m) ? b.stat(m, 'movement') / MOVEMENT_PER_TILE : 0;
  let best = 0;
  for (const id of b.skillIds(m)) {
    const skill = b.skillFor(m, b.def(m, id));
    if (!skill.hits?.length || skill.affects === 'ally' || !b.isUsable(m, id) || !b.canPay(m, skill)) continue;
    if (dist(m, t) > walk + b.skillRange(m, skill) + 0.5) continue;
    best = Math.max(best, b.previewHits(m, skill, t).reduce((x, y) => x + y, 0));
  }
  return best;
}

/** The skills an enemy stays up with: its own heals, drains and shields, and passive regeneration, as long as it has the mana (and uses) for them. */
const sustainSkills = (b: Battle, t: Unit) => b.skillIds(t).map((id) => b.def(t, id)).filter((s) => b.usesLeft(t, s.id) !== 0 && t.mp >= b.skillMana(t, s) && b.canHealWith(t, s) && ((s.heal && s.affects !== 'enemy') || s.shield || s.lifeSteal || s.regenPct));

/** What a hit of `t`'s with this skill comes to before anyone's Defense. */
const rawHit = (s: SkillDef, t: Unit) => (s.hits ?? []).reduce((x, h) => x + (h.pAtk ?? 0) * t.stats.pAtk + (h.mAtk ?? 0) * t.stats.mAtk, 0);
/** Can an engaged unit still use it on its opponent: Melee, or its basic attack? */
const upClose = (b: Battle, t: Unit, s: SkillDef) => hasTag(s, 'melee') || s.id === b.skillIds(t)[0];

/** What holds an enemy's healing down: statuses on it (or about to be), an engagement, a Holy hit. */
interface Held { statuses: (id: string) => boolean; engaged: boolean; holy: boolean }
const asItIs = (t: Unit): Held => ({ statuses: (id) => t.statuses.some((x) => x.id === id), engaged: !!t.engagedWith, holy: !!t.regenBlocked });

/** What an enemy gets back a turn from them, on average, held down like this. */
function sustainOf(b: Battle, t: Unit, held = asItIs(t)): number {
  let sum = 0;
  for (const s of sustainSkills(b, t)) {
    if (s.blockedBy?.some(held.statuses)) continue;
    const every = Math.max(1, s.cooldown);
    if (s.regenPct && !held.holy) sum += s.regenPct * t.stats.health;
    if (s.heal) sum += Math.min(t.stats.health - t.hp, b.healAmount(t, s, t)) / every;
    if (s.shield) sum += b.shieldAmount(t, s, t) / every;
    if (s.lifeSteal && (!held.engaged || upClose(b, t, s))) sum += (s.lifeSteal * rawHit(s, t) * 0.6) / every;
  }
  return sum;
}

/** Locked down, a healer gets back no more than this share of what the party does to it in a round. */
const HELD_DOWN = 0.2;
/** Of the damage the party could do to one enemy in two turns, what it can count on: not everyone gets to it both times. */
const BURST_SURE = 0.7;
/** A status that's likely enough to land to count on. */
const LIKELY = 0.5;

/** How far `m` could hold down `t`'s healing this turn: with a status, an engagement or a Holy hit, on top of what holds it already. */
function couldHold(b: Battle, t: Unit, m: Unit): Held {
  const now = asItIs(t);
  const puts = new Set<string>();
  let [engaged, holy] = [now.engaged, now.holy];
  const walk = b.canMove(m) ? b.stat(m, 'movement') / MOVEMENT_PER_TILE : 0;
  if (!m.engagedWith || m.engagedWith === t.uid) for (const id of b.skillIds(m)) {
    const s = b.skillFor(m, b.def(m, id));
    if (s.affects === 'ally' || s.zone || !b.isUsable(m, id) || !b.canPay(m, s) || dist(m, t) > walk + b.skillRange(m, s) + 0.5) continue;
    if (1 - b.resistChance(t, m) / 100 >= LIKELY) for (const a of s.applyStatus ?? []) puts.add(a.status);
    if (hasTag(s, 'holy')) holy = true;
    if (hasTag(s, 'engage') || s.engageWithin) engaged = true;
  }
  return { statuses: (id) => now.statuses(id) || puts.has(id), engaged, holy };
}

/** What `t` can't do to the party once engaged: the difference between its best blow and its best one up close. */
function pinWorth(b: Battle, t: Unit, party: Unit[]): number {
  if (t.engagedWith) return 0;
  const [any, close] = b.skillIds(t).map((id) => b.def(t, id)).filter((s) => s.affects !== 'ally' && s.hits?.length && b.readyNextTurn(t, s.id))
    .reduce(([x, y], s) => {
      const d = Math.max(...party.map((o) => b.previewHits(t, s, o).reduce((p, q) => p + q, 0)));
      return [Math.max(x, d), upClose(b, t, s) ? Math.max(y, d) : y];
    }, [0, 0]);
  return any - close;
}

/** Walking distance (tiles) from every tile to the nearest way off the map, ignoring units: the same all battle. */
function wayOut(b: Battle): Map<string, number> {
  const d = new Map<string, number>();
  const queue: Point[] = [];
  for (let y = 0; y < b.map.height; y++) for (let x = 0; x < b.map.width; x++) if (passable(b.map, x, y) && b.canExitAt({ x, y })) {
    d.set(key(x, y), 0);
    queue.push({ x, y });
  }
  for (let i = 0; i < queue.length; i++) {
    const p = queue[i];
    for (const s of DIRS8) {
      const k = key(p.x + s.x, p.y + s.y);
      if (d.has(k) || !passable(b.map, p.x + s.x, p.y + s.y)) continue;
      d.set(k, d.get(key(p.x, p.y))! + 1);
      queue.push({ x: p.x + s.x, y: p.y + s.y });
    }
  }
  return d;
}

/** The party's tactics for a battle: call `turn(u)` as each member's turn starts. */
export function partyTactics(b: Battle): { turn(u: Unit): void } {
  let marks = new Map<Unit, Mark>();
  let focus: Unit | null = null;
  let upper = false;
  /** Enemies to keep from getting away: running, or about to. */
  let quarry: Unit[] = [];
  let out: Map<string, number> | null = null;
  const shut = new Map<string, number>();
  /** Sides of an enemy the members left to act can all fill between them, so it's shut in. */
  let ring = new Map<string, Unit>();
  /** The enemy to gather around for that, its open sides, and whether to hold the blow that would send it running until then. */
  let gather: { t: Unit; open: Point[]; hold: boolean } | null = null;

  const finishes = (m: Mark) => m.burst >= m.pool;

  /** How much of its next step toward the edge `t` loses with `u` standing on `tile` (0 to 1; more if it could have got off the map). */
  const blocks = (u: Unit, tile: Point, t: Unit): number => {
    out ??= wayOut(b);
    const field = out;
    const best = () => {
      let d = Infinity;
      for (const k of b.reachable(t, undefined, true).keys()) d = Math.min(d, field.get(k) ?? Infinity);
      return d;
    };
    const at = { x: u.x, y: u.y };
    // Without `u` in its way at all, then with it on the tile.
    [u.x, u.y] = [-9, -9];
    const free = best();
    [u.x, u.y] = [tile.x, tile.y];
    const held = best();
    [u.x, u.y] = [at.x, at.y];
    const here = field.get(key(t.x, t.y)) ?? 0;
    if (!(here > free)) return 0;
    return (held - free) / (here - free) + (free === 0 && held > 0 ? 0.5 : 0);
  };

  /** The open sides of `t` (it can't cut a corner past someone), if members left to act can take every one of them. */
  const openSides = (t: Unit) => DIRS.map((d) => ({ x: t.x + d.x, y: t.y + d.y })).filter((p) => passable(b.map, p.x, p.y) && b.unitAt(p.x, p.y)?.team !== 'player');
  const ringAround = (t: Unit, ready: Unit[]): Point[] => {
    if (b.movementRules(t).through) return []; // it flies over them
    const open = openSides(t);
    // Someone who has yet to act may stand on a side already: that one is taken as long as they stay.
    const free = ready.filter((m) => !(dist(m, t) <= 1 + 1e-9) && !m.engagedWith && b.canMove(m));
    if (!open.length || open.length > free.length) return [];
    const can = free.map((m) => { const r = b.reachable(m); return open.map((p) => r.has(key(p.x, p.y))); });
    const takenBy: number[] = open.map(() => -1);
    const place = (m: number, seen: Set<number>): boolean => open.some((_, i) => {
      if (!can[m][i] || seen.has(i)) return false;
      seen.add(i);
      if (takenBy[i] < 0 || place(takenBy[i], seen)) {
        takenBy[i] = m;
        return true;
      }
      return false;
    });
    free.forEach((_, m) => place(m, new Set()));
    return takenBy.every((m) => m >= 0) ? open : [];
  };

  const how: Tactics = {
    hit(u, t, dealt, skill) {
      const m = marks.get(t);
      if (!m) return 0;
      const kill = finishes(m);
      let w = 0;
      if (t === focus) w += 0.35;
      if (kill) w += 0.25;
      if (m.running && upper) w += 0.4;
      if (!kill) {
        if (gather?.hold && gather.t === t && t.hp / t.stats.health >= MAY_RUN_AT && (t.hp - dealt) / t.stats.health < MAY_RUN_AT) return -2 * dealt;
        const others = [...marks].some(([o, x]) => o !== t && x.burst > 0 && x.sustain === 0);
        if (m.sustain > 0 && !m.prey && others) w -= 0.4;
        const shield = b.shieldOf(t);
        if (shield > 0) w -= (0.6 * Math.min(dealt, shield)) / Math.max(1, dealt);
        // A finishing blow is worth waiting for.
        if (skill.missingHpBonus && t.hp / t.stats.health > SAVE_ABOVE) w -= 0.5;
        // It would live, hurt enough to run: not while there's someone else to hit.
        if (upper && m.canRun && !m.running && (t.hp - m.burst) / t.stats.health < MAY_RUN_AT && [...marks].some(([o, x]) => o !== t && x.burst > 0)) w -= 0.3;
      }
      // Engaging one that strikes from afar takes its spells away.
      const pins = m.pin > 0 && !u.engagedWith && (hasTag(skill, 'engage') || (!!skill.engageWithin && (b.skillRange(u, skill) <= skill.engageWithin + 1e-9 || dist(u, t) <= skill.engageWithin + 1e-9)));
      return dealt * w + (pins && !kill ? m.pin * PIN_SHARE : 0);
    },
    debuff(_u, t, status) {
      const def = STATUSES[status];
      const has = t.statuses.find((s) => s.id === status);
      if (quarry.includes(t) && def) {
        // Frozen, it goes nowhere.
        if (def.frozen || (def.overflow && STATUSES[def.overflow.status]?.frozen && (has?.stacks ?? 0) >= 1)) return STOP_WORTH * t.stats.health;
      }
      // Burning stops a troll's or a hydra's healing: worth what it would have healed while it lasts.
      if (t.statuses.some((s) => s.id === status) || !STATUSES[status]) return 0;
      return sustainSkills(b, t).filter((s) => s.heal && s.blockedBy?.includes(status)).reduce((x, s) => x + b.healAmount(t, s, t) / Math.max(1, s.cooldown), 0);
    },
    tile(u, tile) {
      const ringed = ring.get(key(tile.x, tile.y));
      let worth = ringed ? RING_WORTH * ringed.stats.health : 0;
      if (!ringed && gather && gather.open.length) {
        const d = dist(tile, gather.t) <= 1 + 1e-9 ? 0 : Math.min(...gather.open.map((p) => dist(p, tile)));
        worth = Math.max(worth, (d < 0.5 ? SIDE_WORTH : NEAR_WORTH * Math.max(0, 1 - Math.max(0, d - NEAR) / 4)) * gather.t.stats.health);
      }
      for (const t of quarry) {
        if (dist(tile, t) > 1.5 + 1e-9) continue;
        const k = `${u.uid}|${tile.x},${tile.y}|${t.uid}`;
        let s = shut.get(k);
        if (s === undefined) shut.set(k, s = blocks(u, tile, t));
        worth = Math.max(worth, s * SHUT_WORTH * t.stats.health);
      }
      return worth;
    },
  };
  playWith(b, 'player', how);

  return {
    turn(u) {
      shut.clear();
      const ready = b.living('player').filter((m) => m === u || (!m.acted && b.canAct(m)));
      marks = new Map(b.knownFoes(u).filter(({ foe }) => foe.alive).map(({ foe }) => {
        const kind = aiTypeOf(foe);
        const running = wantsToFlee(b, foe);
        const burst = ready.reduce((s, m) => s + bestHit(b, m, foe), 0);
        const round = b.living('player').reduce((s, m) => s + bestHit(b, m, foe, true), 0);
        const pool = foe.hp + b.shieldOf(foe);
        const sustain = sustainOf(b, foe);
        return [foe, {
          burst, round, pool, sustain, pin: pinWorth(b, foe, b.living('player')),
          prey: sustain > 0 && burst > 0 && ((burst + round) * BURST_SURE >= pool + sustain || sustainOf(b, foe, couldHold(b, foe, u)) <= HELD_DOWN * round),
          canRun: running || ((kind === 'beast' || kind === 'human') && !b.passiveFlag(foe, 'fanatic')), running,
        }];
      }));
      upper = sideStrength(b, 'player') >= UPPER_HAND * sideStrength(b, 'enemy');
      const worth = ([t, m]: [Unit, Mark]) => {
        const turns = finishes(m) ? 1 : 1 + m.pool / Math.max(1, m.burst - (m.prey ? 0 : m.sustain));
        // Down, it doesn't get back what it would have: as good as damage done.
        return (Math.max(t.stats.pAtk, t.stats.mAtk) + (m.prey ? m.sustain : 0)) / turns;
      };
      const inReach = [...marks].filter(([, m]) => m.burst > 0);
      const plain = inReach.filter(([, m]) => m.sustain === 0 || m.prey || finishes(m));
      const from = plain.length ? plain : inReach;
      focus = from.length ? from.reduce((x, y) => (worth(y) > worth(x) ? y : x))[0] : null;
      quarry = upper ? [...marks].filter(([t, m]) => m.canRun && (m.running || (t === focus && (t.hp - m.round * CLOSE_IN_ROUNDS) / t.stats.health < MAY_RUN_AT))).map(([t]) => t) : [];
      ring = new Map(quarry.flatMap((t) => ringAround(t, ready).map((p) => [key(p.x, p.y), t] as [string, Unit])));
      const about = focus && marks.get(focus);
      gather = null;
      if (upper && focus && about && about.canRun && !about.running && !b.movementRules(focus).through && (focus.hp - about.round * GATHER_ROUNDS) / focus.stats.health < MAY_RUN_AT) {
        const t = focus;
        const open = openSides(t);
        // Enough of them, near enough to close the ring next turn, and nothing else to fight meanwhile.
        const others = b.living('player').filter((m) => dist(m, t) > 1 + 1e-9 && !m.engagedWith && dist(m, t) <= 1 + (2 * b.stat(m, 'movement')) / MOVEMENT_PER_TILE);
        gather = { t, open, hold: marks.size === 1 && !ring.size && open.length > 0 && others.length >= open.length };
      }
      // Those on a side of it already hold it.
      for (const t of quarry) if (dist(u, t) <= 1 + 1e-9) ring.set(key(u.x, u.y), t);
    },
  };
}

/**
 * The order a side acts in: the enemy's as in the game (turnOrder); the party's, those already engaged first too (they
 * circle and make room), then those who fight up close (they pin and block), then the others.
 */
export const actingOrder = (b: Battle, units: Unit[]): Unit[] => {
  if (b.phase === 'enemy') return turnOrder(units);
  const far = (u: Unit) => (b.basicAttack(u).range > 1.5 ? 1 : 0);
  return turnOrder([...units].sort((x, y) => far(x) - far(y)));
};
