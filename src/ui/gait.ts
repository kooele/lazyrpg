// How each kind of unit stands and walks in battle. A figure is one still picture, so a gait only moves, tilts and
// squashes it about its feet: goblins scamper, zombies lurch, skeletons rattle, ghosts drift. No Phaser here; the battle
// scene applies the poses (BattleScene.animateUnits).
import { ENEMIES } from '../data/enemies';
import type { MonsterKind, UnitModel } from '../data/types';

/** Where a figure is, relative to standing still. */
export interface Pose {
  /** Shift ahead (the way it faces) and up, as a share of its height. */
  ahead: number;
  up: number;
  /** Degrees it leans ahead, about its feet. */
  lean: number;
  /** Width and height, 1 = as drawn. */
  wide: number;
  tall: number;
}

export interface Gait {
  /** Standing around, `t` seconds in. */
  idle(t: number): Partial<Pose>;
  /** Walking, `s` tiles in: one stride with each foot every two tiles. */
  walk(s: number): Partial<Pose>;
  /** Milliseconds to cross a tile. */
  stepMs: number;
  /** Tween ease for each tile (steady by default). */
  ease?: string;
}

const { PI, abs, floor, sin } = Math;
/** Up and down once per step: 0 as a foot lands, 1 at the top. */
const hop = (s: number) => abs(sin(PI * s));
/** Onto one foot, then the other: -1 to 1. */
const sway = (s: number) => sin(PI * s);
/** A twitch `long` seconds long every `every` seconds: 0 to 1 through it, -1 the rest of the time. */
const twitch = (t: number, every: number, long: number) => (t % every < long ? (t % every) / long : -1);

export const GAITS = {
  /** People: upright, breathing calmly, a level walk. */
  person: { stepMs: 110, idle: (t) => ({ tall: 1 + 0.008 * sin(1.7 * t) }), walk: (s) => ({ up: 0.022 * hop(s), lean: 1.5 * sway(s) }) },
  /** Hobgoblins: stock-still in the ranks, a stamping march. */
  march: { stepMs: 115, idle: (t) => ({ tall: 1 + 0.004 * sin(1.2 * t) }), walk: (s) => ({ up: 0.05 * hop(s), tall: 1 - 0.03 * (1 - hop(s)) }) },
  /** Goblins and kobolds: never still, glancing about; two hops to a tile, tipping from foot to foot. */
  scamper: {
    stepMs: 105,
    idle: (t) => {
      const k = twitch(t, 2.3, 0.55);
      return { tall: 1 + 0.02 * sin(4.4 * t), lean: 1.5 * sin(2.1 * t) + (k < 0 ? 0 : 9 * sin(2 * PI * k)), up: k < 0 ? 0 : 0.05 * hop(2 * k) };
    },
    walk: (s) => ({ up: 0.1 * hop(2 * s), lean: 4 + 10 * sway(2 * s) }),
  },
  /** Orcs, bugbears, ogres, trolls, giants: a heaving chest, and the whole weight thrown from side to side. */
  lumber: {
    stepMs: 135,
    idle: (t) => ({ tall: 1 + 0.022 * sin(1.5 * t), wide: 1 + 0.026 * sin(1.5 * t), lean: 1.2 * sin(0.75 * t) }),
    walk: (s) => ({ up: 0.03 * hop(s), lean: 8 * sway(s), tall: 1 - 0.05 * (1 - hop(s)), wide: 1 + 0.04 * (1 - hop(s)) }),
  },
  /** Gnolls, ghouls, werewolves, vampire spawn: restless, weaving on the spot; long bounds, head down. */
  lope: {
    stepMs: 95,
    idle: (t) => ({ lean: 2 + 3.2 * sin(1.9 * t), ahead: 0.018 * sin(1.9 * t), tall: 1 + 0.018 * sin(3.8 * t) }),
    walk: (s) => ({ up: 0.09 * hop(s), lean: 9 + 7 * sin(2 * PI * s), wide: 1 + 0.05 * hop(s) }),
  },
  /** Zombies: swaying as if about to fall; a lurch, a drag, a lurch. */
  shamble: {
    stepMs: 200, ease: 'Sine.easeInOut',
    idle: (t) => ({ lean: 4.5 * sin(0.9 * t) + 2 * sin(2.3 * t), ahead: 0.012 * sin(0.9 * t) }),
    walk: (s) => ({ lean: 6 + 10 * sway(s), up: 0.012 * hop(s), tall: 1 - 0.03 * hop(s) }),
  },
  /** Skeletons: dead still, then a rattle of bones; they jerk from pose to pose instead of moving between them. */
  rattle: {
    stepMs: 120,
    idle: (t) => (twitch(t, 2.8, 0.4) < 0 ? {} : { lean: floor(t * 24) % 2 ? 3 : -3, ahead: floor(t * 17) % 2 ? 0.012 : -0.012 }),
    walk: (s) => ({ lean: floor(s) % 2 ? 7 : -5, up: floor(s * 4) % 2 ? 0.045 : 0 }),
  },
  /** Vampires, wights, wraiths, banshees, liches: afloat, rising and sinking; they lean ahead and slide. */
  drift: {
    stepMs: 110,
    idle: (t) => ({ up: 0.045 + 0.035 * sin(1.6 * t), lean: 1.8 * sin(0.9 * t) }),
    walk: (s) => ({ up: 0.07 + 0.012 * sin(2 * PI * s * 0.5), lean: 11 }),
  },
  /** Lizardfolk and other reptiles: slow side-to-side swing, carried through the tail. */
  slink: {
    stepMs: 115,
    idle: (t) => ({ lean: 2.2 * sin(1.1 * t), wide: 1 + 0.018 * sin(2.2 * t) }),
    walk: (s) => ({ lean: 5 + 6 * sway(s), ahead: 0.03 * sin(2 * PI * s), up: 0.015 * hop(s) }),
  },
  /** Death knights and golems: like statues, until the ground shakes. */
  stomp: { stepMs: 150, ease: 'Quad.easeIn', idle: (t) => ({ tall: 1 + 0.005 * sin(0.9 * t) }), walk: (s) => ({ up: 0.055 * hop(s), lean: 4.5 * sway(s), tall: 1 - 0.045 * (1 - hop(s)) }) },
  /** Harpies and imps: beating wings, off the ground. */
  flutter: { stepMs: 100, idle: (t) => ({ up: 0.06 + 0.03 * sin(6 * t), wide: 1 + 0.05 * sin(6 * t) }), walk: (s) => ({ up: 0.1 + 0.03 * sway(4 * s), lean: 10, wide: 1 + 0.07 * sway(4 * s) }) },
  /** Four-legged beasts: slow breathing, a bounding run. */
  beast: { stepMs: 100, idle: (t) => ({ tall: 1 + 0.014 * sin(2 * t) }), walk: (s) => ({ up: 0.06 * hop(s), lean: 6 * sin(2 * PI * s) }) },
  /** Spiders and crabs: motionless, then many small quick steps. */
  scuttle: { stepMs: 90, idle: (t) => (twitch(t, 3.1, 0.3) < 0 ? {} : { up: 0.015 * hop(t * 10) }), walk: (s) => ({ up: 0.02 * hop(4 * s), lean: 3 * sway(4 * s) }) },
  /** Slimes: a wobble, and a stretch and splat for each tile. */
  ooze: { stepMs: 135, idle: (t) => ({ tall: 1 + 0.05 * sin(2.6 * t), wide: 1 - 0.04 * sin(2.6 * t) }), walk: (s) => ({ up: 0.14 * hop(s), tall: 0.86 + 0.3 * hop(s), wide: 1.12 - 0.22 * hop(s) }) },
} satisfies Record<string, Gait>;
export type GaitId = keyof typeof GAITS;

const OF_KIND: Partial<Record<MonsterKind, GaitId>> = {
  slime: 'ooze', spider: 'scuttle', broodmother: 'scuttle', crab: 'scuttle', harpy: 'flutter', imp: 'flutter',
  basilisk: 'slink', hydra: 'slink', werewolf: 'lope', troll: 'lumber', ogre: 'lumber', giant: 'lumber', minotaur: 'lumber',
  demon: 'lumber', gargoyle: 'stomp', golem: 'stomp', wraith: 'drift', banshee: 'drift', lich: 'drift',
};
const OF_MODEL: Partial<Record<UnitModel, GaitId>> = {
  g1: 'scamper', g2: 'scamper', k1: 'scamper', g3: 'march', o1: 'lumber', o2: 'lumber', r1: 'lumber', n1: 'lope', h1: 'lope', v1: 'lope',
  l1: 'slink', z1: 'shamble', s1: 'rattle', s2: 'rattle', w1: 'drift', v2: 'drift', d1: 'stomp',
};

/** The gait of an enemy type (by its art), or a person's for adventurers and human foes. */
export function gaitOf(enemyType?: string | null): GaitId {
  const art = enemyType ? ENEMIES[enemyType]?.art : undefined;
  if (!art) return 'person';
  if (art.kind !== 'human') return OF_KIND[art.kind] ?? 'beast';
  return (art.models?.[0] && OF_MODEL[art.models[0]]) || 'person';
}

/** The pose of a unit that has stood for `t` seconds and walked `s` tiles; `walking` (0-1) blends between the two. */
export function poseOf(gait: Gait, t: number, s: number, walking: number): Pose {
  const a = gait.idle(t);
  const b = gait.walk(s);
  const at = (k: keyof Pose, rest: number) => (a[k] ?? rest) * (1 - walking) + (b[k] ?? rest) * walking;
  return { ahead: at('ahead', 0), up: at('up', 0), lean: at('lean', 0), wide: at('wide', 1), tall: at('tall', 1) };
}
