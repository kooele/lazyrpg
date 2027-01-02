// Enemy abilities built on their own mechanics: cone breath, piercing lines, area blasts, life steal, pulls, extra
// targets, summons and Raise Dead, Split, traps, flight and incorporeal movement, damage resistances, regeneration,
// Undead Fortitude, debuff immunity, auras, Challenge, the Statue, Fanatic, Nimble Escape, Aggressive and Set Spear.
import { describe, expect, it } from 'vitest';
import { SKILLS, STATUSES, hasTag } from '../src/data/content';
import { ENEMIES } from '../src/data/enemies';
import { STAT_CONFIG } from '../src/data/stats';
import type { Character } from '../src/data/types';
import { aiActions, aiTurn, bonusMoveTile, runAiTurn, takeStep, threatAt, wantsToFlee } from '../src/game/ai';
import { Battle, makeEnemy, makeUnit, type BattleEvent, type Unit } from '../src/game/battle';
import { createCharacter, makeRng } from '../src/game/character';
import { gear } from '../src/game/gear';
import { dist, key, type BattleMap, type Point, type Terrain } from '../src/game/grid';

const NO_FOG = { ...STAT_CONFIG, vision: { enabled: false } };
const openMap = (w = 12, h = 9): BattleMap => ({ width: w, height: h, tiles: Array.from({ length: h }, () => Array<Terrain>(w).fill('grass')) });

function hero(name = 'H'): Character {
  const c = createCharacter(name, '#3d7be0', 'sword', undefined, undefined, '');
  c.morale = 100;
  return c;
}
const foe = (type: string) => makeEnemy(type, ENEMIES[type].level, makeRng(1));

/** A battle on the enemy's turn (`heroes` first, then `foes`), no fog of war, no Resist rolls. */
function fight(heroes: Point[], foes: { type: string; at: Point }[], map = openMap()) {
  const hs = heroes.map((at, i) => makeUnit(hero(`H${i}`), 'player', at));
  const fs = foes.map((f) => makeUnit(foe(f.type), 'enemy', f.at));
  for (const h of hs) {
    h.stats.resist = 0;
    h.stats.health = h.hp = 5000;
  }
  const battle = new Battle(map, [...hs, ...fs], makeRng(1), NO_FOG);
  battle.endPhase();
  return { battle, hs, fs };
}
const damageTo = (events: BattleEvent[], u: Unit) => events.reduce((a, e) => a + (e.type === 'damage' && e.target === u.uid ? e.amount : 0), 0);
const has = (u: Unit, id: string) => u.statuses.some((s) => s.id === id);

describe('attack shapes', () => {
  it('Fire Breath burns everyone in the cone in front, and nobody behind', () => {
    const { battle, hs, fs } = fight([{ x: 6, y: 4 }, { x: 7, y: 5 }, { x: 2, y: 4 }], [{ type: 'fire_drake', at: { x: 4, y: 4 } }]);
    const ev = battle.perform(fs[0], 'fire_breath_3', { x: 6, y: 4 });
    expect(damageTo(ev, hs[0])).toBeGreaterThan(0);
    expect(damageTo(ev, hs[1])).toBeGreaterThan(0);
    expect(damageTo(ev, hs[2])).toBe(0);
    expect(has(hs[0], 'burn') && has(hs[1], 'burn')).toBe(true);
  });

  it('Keening tears through every enemy on the line', () => {
    const { battle, hs, fs } = fight([{ x: 3, y: 4 }, { x: 5, y: 4 }], [{ type: 'banshee', at: { x: 1, y: 4 } }]);
    const ev = battle.perform(fs[0], 'keening', { x: 6, y: 4 });
    expect(damageTo(ev, hs[0])).toBeGreaterThan(0);
    expect(damageTo(ev, hs[1])).toBeGreaterThan(0);
  });

  it('Hurl Boulder crushes everyone around where it lands', () => {
    const { battle, hs, fs } = fight([{ x: 7, y: 4 }, { x: 8, y: 4 }, { x: 7, y: 7 }], [{ type: 'hill_giant', at: { x: 2, y: 4 } }]);
    const ev = battle.perform(fs[0], 'hurl_boulder', { x: 7, y: 4 });
    expect(damageTo(ev, hs[0])).toBeGreaterThan(0);
    expect(damageTo(ev, hs[1])).toBeGreaterThan(0);
    expect(damageTo(ev, hs[2])).toBe(0);
  });

  it('Many Heads bites up to three enemies around it; Tail Spikes hits a second enemy', () => {
    const hydra = fight([{ x: 4, y: 3 }, { x: 5, y: 3 }, { x: 6, y: 4 }, { x: 4, y: 5 }], [{ type: 'hydra', at: { x: 5, y: 4 } }]);
    const ev = hydra.battle.perform(hydra.fs[0], 'many_heads', { x: 5, y: 3 });
    expect(hydra.hs.filter((h) => damageTo(ev, h) > 0)).toHaveLength(3);
    const mant = fight([{ x: 5, y: 4 }, { x: 5, y: 6 }], [{ type: 'manticore', at: { x: 1, y: 4 } }]);
    const ev2 = mant.battle.perform(mant.fs[0], 'tail_spikes', { x: 5, y: 4 });
    expect(mant.hs.every((h) => damageTo(ev2, h) > 0)).toBe(true);
  });
});

describe('drain, pull and summons', () => {
  it('Drain Bite heals the vampire for half the damage', () => {
    const { battle, hs, fs } = fight([{ x: 5, y: 4 }], [{ type: 'vampire_spawn', at: { x: 4, y: 4 } }]);
    fs[0].hp = 100;
    const ev = battle.perform(fs[0], 'drain_bite', { x: 5, y: 4 });
    expect(fs[0].hp).toBe(100 + Math.round(damageTo(ev, hs[0]) * 0.5));
  });

  it('Luring Song pulls an enemy two tiles toward the harpy', () => {
    const { battle, hs, fs } = fight([{ x: 7, y: 4 }], [{ type: 'harpy', at: { x: 2, y: 4 } }]);
    battle.perform(fs[0], 'luring_song', { x: 7, y: 4 });
    expect(hs[0]).toMatchObject({ x: 5, y: 4 });
  });

  it('Spawn Brood hatches two Giant Spiders next to her, for most of her mana', () => {
    const { battle, fs } = fight([{ x: 9, y: 4 }], [{ type: 'spider_broodmother', at: { x: 3, y: 4 } }]);
    const ev = battle.perform(fs[0], 'spawn_brood', fs[0]);
    const spawned = battle.living('enemy').filter((u) => u !== fs[0]);
    expect(ev.filter((e) => e.type === 'summon')).toHaveLength(2);
    expect(spawned.map((u) => u.character.enemyType)).toEqual(['giant_spider', 'giant_spider']);
    expect(spawned.every((u) => Math.abs(u.x - 3) <= 1 && Math.abs(u.y - 4) <= 1 && u.acted)).toBe(true);
    expect(fs[0].mp).toBe(fs[0].stats.mana - SKILLS.spawn_brood.mana);
    expect(battle.canUseSkill(fs[0], 'spawn_brood')).toBe(false); // not enough for another
  });

  it('Raise Dead brings skeletons up where the fallen lie, each body once', () => {
    const { battle, hs, fs } = fight([{ x: 9, y: 1 }], [{ type: 'lich', at: { x: 3, y: 4 } }, { type: 'zombie', at: { x: 5, y: 4 } }, { type: 'zombie', at: { x: 5, y: 5 } }]);
    for (const z of fs.slice(1)) {
      z.alive = false;
      z.hp = 0;
    }
    expect(battle.summonCount(fs[0], ENEMIES.lich && { type: 'skeleton', count: 3, from: 'corpses', radius: 6, label: '' })).toBe(2);
    battle.perform(fs[0], 'raise_dead_3', fs[0]);
    const raised = battle.living('enemy').filter((u) => u.character.enemyType === 'skeleton');
    expect(raised.map((u) => key(u.x, u.y)).sort()).toEqual(['5,4', '5,5']);
    expect(battle.corpsesNear(fs[0], 6)).toHaveLength(0);
    expect(hs[0].alive).toBe(true);
  });

  it('a slime that falls splits into two Small Slimes with a quarter of its Health; they don\'t split again', () => {
    const { battle, hs, fs } = fight([{ x: 5, y: 4 }], [{ type: 'green_slime', at: { x: 4, y: 4 } }]);
    battle.endPhase();
    fs[0].hp = 1;
    const ev = battle.perform(hs[0], 'basic_attack', { x: 4, y: 4 });
    expect(fs[0].alive).toBe(false);
    const small = battle.living('enemy');
    expect(ev.filter((e) => e.type === 'summon')).toHaveLength(2);
    expect(small.map((u) => u.character.name)).toEqual(['Small Slime', 'Small Slime']);
    expect(small[0].stats.health).toBe(Math.round(ENEMIES.green_slime.stats.health * 0.25));
    battle.endPhase();
    battle.endPhase();
    small[0].hp = 1;
    battle.perform(hs[0], 'basic_attack', small[0]);
    expect(battle.living('enemy')).toHaveLength(1);
  });
});

describe('traps and movement', () => {
  it('a Spike Trap is hidden from the party, springs on the first to step on it, and is gone', () => {
    const { battle, hs, fs } = fight([{ x: 8, y: 4 }], [{ type: 'kobold', at: { x: 3, y: 4 } }]);
    battle.perform(fs[0], 'spike_trap', { x: 5, y: 4 });
    const trap = battle.zones[0];
    expect(battle.zoneKnown(trap, 'player')).toBe(false);
    expect(battle.zoneKnown(trap, 'enemy')).toBe(true);
    battle.endPhase();
    const before = hs[0].hp;
    battle.move(hs[0], { x: 5, y: 4 });
    expect(hs[0].hp).toBeLessThan(before);
    expect(has(hs[0], 'slow')).toBe(true);
    expect(battle.zones).toHaveLength(0);
  });

  it('Flight crosses undergrowth at grass cost and passes over units without stopping on them', () => {
    const map = openMap();
    for (let y = 0; y < map.height; y++) map.tiles[y][4] = 'undergrowth';
    const { battle, hs, fs } = fight([{ x: 5, y: 4 }], [{ type: 'griffon', at: { x: 3, y: 4 } }], map);
    const reach = battle.reachable(fs[0]);
    expect(reach.get(key(4, 3))?.cost).toBeCloseTo(STAT_CONFIG.movementCosts.grass * Math.SQRT2, 1);
    expect(reach.has(key(5, 4))).toBe(false); // can't stop on the hero
    expect(reach.has(key(6, 4))).toBe(true);
    expect(battle.pathTo(reach, { x: 6, y: 4 }).some((p) => p.x === 5 && p.y === 4)).toBe(true);
    battle.move(fs[0], { x: 6, y: 4 });
    expect(fs[0]).toMatchObject({ x: 6, y: 4 });
    expect(hs[0]).toMatchObject({ x: 5, y: 4 });
  });

  it('a Wraith drifts through rock and takes half damage from Physical attacks; Swamp Striders wade rivers', () => {
    const map = openMap();
    for (let y = 0; y < map.height; y++) map.tiles[y][4] = 'rock';
    const { battle, hs, fs } = fight([{ x: 8, y: 8 }], [{ type: 'wraith', at: { x: 3, y: 4 } }], map);
    expect(battle.reachable(fs[0]).has(key(5, 4))).toBe(true);
    expect(battle.reachable(fs[0]).has(key(4, 4))).toBe(false);
    const part = { pAtk: 1 };
    const zombie = makeUnit(foe('zombie'), 'enemy', { x: 0, y: 0 });
    zombie.stats.defense = fs[0].stats.defense;
    expect(battle.hitDamage(hs[0], fs[0], part)).toBeCloseTo(battle.hitDamage(hs[0], zombie, part) / 2, -1);
    const river = openMap();
    for (let y = 0; y < river.height; y++) river.tiles[y][4] = 'river';
    const liz = fight([{ x: 9, y: 8 }], [{ type: 'lizardfolk', at: { x: 3, y: 4 } }], river);
    expect(liz.battle.reachable(liz.fs[0]).get(key(4, 4))?.cost).toBe(STAT_CONFIG.movementCosts.grass);
  });
});

describe('passives', () => {
  it('Bone Pile and Stony Hide shrug off projectiles; Pack Tactics hits harder beside an ally', () => {
    const { battle, hs, fs } = fight([{ x: 5, y: 4 }], [{ type: 'skeleton', at: { x: 1, y: 1 } }, { type: 'feral_dog', at: { x: 11, y: 0 } }, { type: 'feral_dog', at: { x: 11, y: 8 } }]);
    const part = { pAtk: 1 };
    expect(battle.hitDamage(hs[0], fs[0], part, 'shot')).toBeCloseTo(battle.hitDamage(hs[0], fs[0], part) * 0.85, -1);
    const lone = battle.hitDamage(fs[2], hs[0], part);
    fs[1].x = 6;
    fs[1].y = 4;
    expect(battle.hitDamage(fs[2], hs[0], part)).toBeCloseTo(lone * 1.2, -1);
  });

  it('Unnatural Vigour heals 5% a turn, but not after a Holy hit', () => {
    const { battle, fs } = fight([{ x: 9, y: 8 }], [{ type: 'werewolf', at: { x: 2, y: 2 } }]);
    const w = fs[0];
    w.hp = 100;
    battle.endPhase();
    battle.endPhase();
    expect(w.hp).toBe(100 + Math.round(w.stats.health * 0.05));
    w.regenBlocked = true; // as a Holy hit (Smite) leaves it
    battle.endPhase();
    battle.endPhase();
    expect(w.hp).toBe(100 + Math.round(w.stats.health * 0.05));
  });

  it('Undead Fortitude leaves a zombie at 1 Health once; Unstoppable ignores debuffs', () => {
    const { battle, hs, fs } = fight([{ x: 5, y: 4 }], [{ type: 'zombie', at: { x: 4, y: 4 } }, { type: 'stone_golem', at: { x: 6, y: 4 } }]);
    battle.endPhase();
    hs[0].stats.pAtk = 99999;
    battle.perform(hs[0], 'basic_attack', { x: 4, y: 4 });
    expect(fs[0]).toMatchObject({ alive: true, hp: 1, fortitudeUsed: true });
    battle.endPhase();
    battle.endPhase();
    battle.perform(hs[0], 'basic_attack', { x: 4, y: 4 });
    expect(fs[0].alive).toBe(false);
    battle.endPhase();
    const golem = fs[1];
    battle.perform(golem, 'ground_pound', golem);
    hs[0].statuses = [];
    // Staggered from a Snare-like source can't land on it either.
    expect(STATUSES.staggered.debuff).toBe(true);
    expect(battle.passiveFlag(golem, 'debuffImmune')).toBe(true);
  });

  it('Aura of Dread blinds enemies within 3 tiles at the start of the Pit Fiend\'s turn', () => {
    const { battle, hs } = fight([{ x: 5, y: 4 }, { x: 11, y: 8 }], [{ type: 'pit_fiend', at: { x: 3, y: 4 } }]);
    battle.endPhase();
    battle.endPhase();
    expect(has(hs[0], 'blind')).toBe(true);
    expect(has(hs[1], 'blind')).toBe(false);
  });

  it('Challenge: a taunted hero must attack the knight while it can reach it', () => {
    const { battle, hs, fs } = fight([{ x: 5, y: 4 }], [{ type: 'black_knight', at: { x: 4, y: 4 } }, { type: 'thug', at: { x: 6, y: 4 } }]);
    battle.perform(fs[0], 'challenge', { x: 5, y: 4 });
    expect(battle.taunter(hs[0])).toBe(fs[0]);
    battle.endPhase();
    expect(battle.canAim(hs[0], hs[0].character.weapon ? battle.basicAttack(hs[0]) : battle.basicAttack(hs[0]), { x: 6, y: 4 })).toBe(false);
    expect(battle.canAim(hs[0], battle.basicAttack(hs[0]), { x: 4, y: 4 })).toBe(true);
  });

  it('a Gargoyle stands Dormant as a statue until an enemy comes within 3 tiles', () => {
    const { battle, hs, fs } = fight([{ x: 10, y: 4 }], [{ type: 'gargoyle', at: { x: 2, y: 4 } }]);
    const g = fs[0];
    expect(has(g, 'dormant') && !battle.isStealthed(g)).toBe(true);
    runAiTurn(battle, g);
    expect(g).toMatchObject({ x: 2, y: 4 });
    battle.endPhase();
    hs[0].x = 4;
    battle.endPhase();
    runAiTurn(battle, g);
    expect(has(g, 'dormant')).toBe(false);
  });

  it('a Gargoyle that comes to raid a village doesn\'t stand waiting as a statue', () => {
    const { battle, fs } = fight([{ x: 10, y: 4 }], [{ type: 'gargoyle', at: { x: 2, y: 4 } }]);
    fs[0].posture = 'raid';
    runAiTurn(battle, fs[0]);
    expect(has(fs[0], 'dormant')).toBe(false);
    expect(fs[0].x).toBeGreaterThan(2);
  });

  it('Fanatics never flee; Nimble Escape comes at the start of every turn, Aggressive of every third', () => {
    const { battle, fs } = fight([{ x: 10, y: 8 }], [{ type: 'cultist', at: { x: 1, y: 1 } }, { type: 'goblin', at: { x: 1, y: 6 } }, { type: 'orc', at: { x: 3, y: 6 } }]);
    fs[0].hp = 1;
    expect(wantsToFlee(battle, fs[0])).toBe(false);
    expect(battle.stat(fs[2], 'movement')).toBe(fs[2].stats.movement + 12); // round 1: Aggressive's Rush
    expect(has(fs[1], 'nimble')).toBe(true);
    for (const rush of [false, false, true]) {
      battle.endPhase();
      battle.endPhase();
      expect(has(fs[1], 'nimble'), `round ${battle.round}`).toBe(true);
      expect(has(fs[2], 'rush'), `round ${battle.round}`).toBe(rush);
    }
  });

  it('Regenerate and Regrow don\'t work while Burning; Petrifying Gaze turns an enemy to stone on the 3rd stack', () => {
    const { battle, hs, fs } = fight([{ x: 6, y: 4 }], [{ type: 'troll', at: { x: 1, y: 1 } }, { type: 'basilisk', at: { x: 3, y: 4 } }]);
    expect(battle.isUsable(fs[0], 'regenerate')).toBe(true);
    fs[0].statuses.push({ id: 'burn', name: 'Burn', debuff: true, stacks: 1, amount: 0, turns: Infinity, tick: 'end' });
    expect(battle.isUsable(fs[0], 'regenerate')).toBe(false);
    for (let i = 0; i < 3; i++) {
      battle.perform(fs[1], 'petrifying_gaze', { x: 6, y: 4 });
      delete fs[1].cooldowns.petrifying_gaze;
      fs[1].acted = false;
      fs[1].ap = 2;
    }
    expect(has(hs[0], 'petrified')).toBe(true);
    expect(battle.isFrozen(hs[0])).toBe(true);
  });

  it('Set Spear strikes the first enemy to come at the spearman and throws it back', () => {
    for (let seed = 0; seed < 30; seed++) {
      const c = makeEnemy('renegade', 8, makeRng(seed));
      if (c.weapon?.type !== 'spear') continue;
      const merc = makeUnit(c, 'enemy', { x: 3, y: 4 });
      const h = makeUnit(hero(), 'player', { x: 8, y: 4 });
      h.stats.health = h.hp = 5000;
      const battle = new Battle(openMap(), [h, merc], makeRng(1), NO_FOG);
      battle.endPhase();
      battle.perform(merc, 'set_spear', { x: 4, y: 4 });
      battle.endPhase();
      battle.move(h, { x: 4, y: 4 });
      expect(h.hp).toBeLessThan(5000);
      expect(h.x).toBeGreaterThan(4);
      return;
    }
    throw new Error('no spearman');
  });
});

describe('Nimble Escape: the free move after the attack', () => {
  /** A goblin with `weapon` at `at`, on the enemy's turn, against a hero at (2, 4) (and any at `others`). */
  const goblinAt = (weapon: string, at: Point, map = openMap(24, 9), others: Point[] = []) => {
    const c = Array.from({ length: 60 }, (_, i) => makeEnemy('goblin', 1, makeRng(i))).find((g) => g.weapon?.type === weapon)!;
    const h = makeUnit(hero(), 'player', { x: 2, y: 4 });
    const g = makeUnit(c, 'enemy', at);
    h.stats.resist = 0;
    h.stats.health = h.hp = 5000;
    const battle = new Battle(map, [h, g, ...others.map((p, i) => makeUnit(hero(`O${i}`), 'player', p))], makeRng(1), NO_FOG);
    battle.endPhase();
    return { battle, h, g };
  };

  it('goes to a tile in reach where it is safest, once it has attacked', () => {
    const { battle, h, g } = goblinAt('spear', { x: 4, y: 4 });
    expect(bonusMoveTile(battle, g)).toBeNull(); // no free move before the attack
    battle.perform(g, 'basic_attack', h);
    expect(g).toMatchObject({ bonusMove: true, engagedWith: null });
    const tile = bonusMoveTile(battle, g)!;
    expect(battle.reachable(g).has(key(tile.x, tile.y))).toBe(true);
    const least = Math.min(...[...battle.reachable(g).keys()].map((k) => {
      const [x, y] = k.split(',').map(Number);
      return threatAt(battle, g, { x, y });
    }));
    expect(threatAt(battle, g, tile)).toBe(least);
    // Half its Movement (18): two tiles straight back. The hero can still get to it, but no longer hits it from where it stands.
    expect(battle.moveBudget(g)).toBe(g.stats.movement / 2);
    expect(dist(tile, h)).toBeGreaterThanOrEqual(4);
    battle.move(g, tile);
    expect(bonusMoveTile(battle, g)).toBeNull(); // used up
  });

  it('stays where it is with its back to the wall, or when nobody can get to it', () => {
    // A small field: the hero threatens every tile of it, and the goblin is already as far off as it gets.
    const { battle, h, g } = goblinAt('spear', { x: 4, y: 5 }, openMap(5, 6));
    battle.perform(g, 'basic_attack', h);
    expect(battle.canMove(g)).toBe(true);
    expect(bonusMoveTile(battle, g)).toBeNull();
    const far = goblinAt('bow', { x: 9, y: 4 });
    Object.assign(far.g, { bonusMove: true, bonusMoveShare: 0.5 });
    expect(threatAt(far.battle, far.g, far.g)).toBe(0);
    expect(bonusMoveTile(far.battle, far.g)).toBeNull();
  });

  it('only circles the opponent while engaged', () => {
    const { battle, h, g } = goblinAt('spear', { x: 3, y: 4 });
    expect(battle.canMove(g)).toBe(true);
    battle.perform(g, 'basic_attack', h);
    expect(g).toMatchObject({ bonusMove: true, engagedWith: h.uid });
    // Two steps either way around the hero, on half its Movement like any circling, and nothing further off.
    expect([...battle.reachable(g).keys()].sort()).toEqual(['2,3', '2,5', '3,3', '3,4', '3,5']);
    expect(bonusMoveTile(battle, g)).toBeNull(); // the hero reaches it all the way around
    battle.move(g, { x: 2, y: 3 }); // around to the side
    expect(g).toMatchObject({ x: 2, y: 3, ap: 1, engagedWith: h.uid }); // the AP it had left before the free move
    expect(h.engagedWith).toBe(g.uid);
    expect(battle.canMove(g)).toBe(false); // spent
  });

  it('circles to the side a second enemy can\'t reach', () => {
    const { battle, h, g } = goblinAt('spear', { x: 3, y: 4 }, openMap(24, 9), [{ x: 9, y: 4 }]);
    battle.perform(g, 'basic_attack', h);
    const before = threatAt(battle, g, g);
    const tile = bonusMoveTile(battle, g)!;
    expect(dist(tile, h)).toBeLessThanOrEqual(1.5);
    expect(threatAt(battle, g, tile)).toBeLessThan(before);
    battle.move(g, tile);
    expect(g.engagedWith).toBe(h.uid);
  });

  it('is part of the turn the AI plays', () => {
    const { battle, h, g } = goblinAt('bow', { x: 6, y: 4 });
    runAiTurn(battle, g);
    expect(h.hp).toBeLessThan(5000);
    expect(g.bonusMove).toBe(false); // the free move is spent
    expect(g.statuses.some((s) => s.id === 'nimble')).toBe(false);
    expect(threatAt(battle, g, g)).toBe(0);
  });
});

describe('enemies use what they have', () => {
  /** The skills an enemy uses on its turn, in order. */
  const turnOf = (battle: Battle, u: Unit): string[] => {
    const used: string[] = [];
    for (const step of aiTurn(battle, u)) {
      if (step.do === 'use') used.push(step.id);
      takeStep(battle, u, step);
    }
    return used;
  };

  it('a 1 AP skill comes before the attack when it needn\'t move: Bite, Shell Up', () => {
    const next = (type: string, hurt = 1) => {
      const { battle, hs, fs } = fight([{ x: 6, y: 4 }], [{ type, at: { x: 5, y: 4 } }]);
      hs[0].stats.pAtk = 200; // (worth shelling up against)
      fs[0].hp = Math.round(fs[0].stats.health * hurt);
      return turnOf(battle, fs[0]);
    };
    const gnoll = next('gnoll');
    expect(gnoll[0]).toBe('gnoll_bite');
    expect(gnoll).toHaveLength(2);
    expect(next('giant_crab')).toEqual(['shell_up', 'crushing_grip']);
  });

  it('enemies pay for their skills with mana: basic attacks are free, heals and shields cost the most, and no skill has a number of uses', () => {
    for (const e of Object.values(ENEMIES)) {
      expect(e.stats.mana, e.id).toBeGreaterThan(0);
      for (let seed = 0; seed < 4; seed++) {
        const u = makeUnit(makeEnemy(e.id, e.level, makeRng(seed)), 'enemy', { x: 5, y: 4 });
        const battle = new Battle(openMap(), [makeUnit(hero(), 'player', { x: 1, y: 1 }), u], makeRng(1), NO_FOG);
        expect(u.mp, e.id).toBe(e.stats.mana);
        const costs = battle.skillIds(u).map((id) => ({ id, s: SKILLS[id], mana: battle.skillMana(u, SKILLS[id]) }));
        expect(battle.skillMana(u, battle.basicAttack(u)), e.id).toBe(0);
        for (const { id, s, mana } of costs) {
          const at = `${e.id}: ${id}`;
          expect(s.uses, at).toBeUndefined();
          const heals = !!(s.heal || s.shield || s.lifeSteal || s.regenPct || s.onKillHealPct);
          // What heals takes mana, from the skill or as it heals; a dear skill, but one it can pay for at least twice.
          if (heals) {
            expect(mana + (s.healMana ?? 0), at).toBeGreaterThan(0);
            expect(2 * (mana + (s.healMana ?? 0)), at).toBeLessThanOrEqual(e.stats.mana);
          }
          if (s.target !== 'passive') for (const o of costs) if ((s.heal || s.shield || s.lifeSteal) && mana && !(o.s.heal || o.s.shield || o.s.lifeSteal || o.s.summon)) expect(mana, `${at} over ${o.id}`).toBeGreaterThanOrEqual(1.9 * o.mana);
          // Any other skill is paid for, but for free shots (a hand bow's count as basic attacks) and plain attacks (1-turn cooldown).
          if (!heals && s.target !== 'passive' && s.cooldown > 1 && id !== battle.basicAttack(u).id) expect(mana, at).toBeGreaterThan(0);
        }
      }
    }
  });

  it('out of mana: a hydra can only bite, a vampire bites without healing, a werewolf stops mending', () => {
    // A hurt hydra regrows while it can pay, then bites.
    const { battle, fs } = fight([{ x: 6, y: 4 }], [{ type: 'hydra', at: { x: 5, y: 4 } }]);
    const [hydra] = fs;
    const regrows = Math.floor(hydra.stats.mana / SKILLS.regrow.mana);
    const used: string[] = [];
    for (let i = 0; i < regrows + 2; i++) {
      hydra.hp = Math.round(hydra.stats.health * 0.5);
      hydra.cooldowns = { venom_spray: 3 };
      hydra.ap = 3;
      hydra.acted = false;
      used.push(...turnOf(battle, hydra));
    }
    expect(used).toEqual([...Array<string>(regrows).fill('regrow'), 'many_heads', 'many_heads']);
    expect(hydra.mp).toBe(hydra.stats.mana - regrows * SKILLS.regrow.mana);
    expect(battle.canUseSkill(hydra, 'regrow')).toBe(false);
    // A vampire's bite is its basic attack: free, and it still hurts once there's no mana left to heal by it.
    const v = fight([{ x: 6, y: 4 }], [{ type: 'vampire', at: { x: 5, y: 4 } }]);
    const [vampire] = v.fs;
    vampire.mp = 2 * SKILLS.drain_bite_great.healMana! + 10;
    const gained = Array.from({ length: 4 }, () => {
      Object.assign(vampire, { hp: 1000, cooldowns: {}, ap: 3 });
      v.hs[0].hp = 5000;
      v.battle.perform(vampire, 'drain_bite_great', { x: 6, y: 4 });
      expect(v.hs[0].hp).toBeLessThan(5000);
      return vampire.hp > 1000;
    });
    expect(gained).toEqual([true, true, false, false]);
    expect(vampire.mp).toBe(10);
    // Unhurt, a heal would do nothing: it costs nothing either.
    Object.assign(vampire, { hp: vampire.stats.health, mp: 100, cooldowns: {}, ap: 3 });
    v.battle.perform(vampire, 'drain_bite_great', { x: 6, y: 4 });
    expect(vampire.mp).toBe(100);
    // Unnatural Vigour takes mana each turn it heals.
    const w = fight([{ x: 9, y: 4 }], [{ type: 'werewolf', at: { x: 2, y: 4 } }]);
    const [wolf] = w.fs;
    wolf.mp = SKILLS.unnatural_vigour.healMana! + 5;
    const mended = [0, 1].map(() => {
      w.battle.endPhase(); // (the fight starts on the enemy's turn)
      wolf.hp = 500;
      w.battle.endPhase();
      return wolf.hp > 500;
    });
    expect(mended).toEqual([true, false]);
    expect(wolf.mp).toBe(5);
  });

  it('a caster spends all its AP: a spell and a 1 AP spell standing still, two 1 AP spells when no bigger one is ready', () => {
    const cast = (cooldowns: Record<string, number>, moved = false) => {
      const c = createCharacter('M', '#3d7be0', 'staff', undefined, undefined, '');
      c.level = 5;
      c.skillIds = ['ignite', 'freeze', 'fireball'];
      const m = makeUnit(c, 'player', { x: 1, y: 4 });
      const e = makeUnit(hero('E'), 'enemy', { x: 5, y: 4 });
      e.stats.health = e.hp = 5000;
      e.stats.resist = 0;
      const battle = new Battle(openMap(), [m, e], makeRng(1), NO_FOG);
      Object.assign(m, { cooldowns: { ...cooldowns }, ...(moved ? { ap: 2, moved: true } : {}) });
      const used: string[] = [];
      for (const step of aiActions(battle, m)) {
        if (step.do === 'use') used.push(step.id);
        takeStep(battle, m, step);
      }
      return { used: used.sort(), ap: m.ap };
    };
    const still = cast({});
    expect(still.used).toHaveLength(2);
    expect(still.used.filter((id) => SKILLS[id].ap === 1)).toHaveLength(1);
    expect(still.ap).toBe(0);
    const big = { fireball: 2, magic_bolt: 2, basic_attack: 2 };
    expect(cast(big, true)).toEqual({ used: ['freeze', 'ignite'], ap: 0 });
    // Nothing for 2 AP once it has moved and used one: it doesn't set up Overwatch it can't pay for.
    expect(cast({ ...big, freeze: 2 }, true)).toEqual({ used: ['ignite'], ap: 1 });
  });

  it('beasts count everyone a sweep catches, engaged or not', () => {
    const around = [{ x: 4, y: 3 }, { x: 4, y: 4 }, { x: 4, y: 5 }, { x: 6, y: 4 }];
    const { battle, fs } = fight(around, [{ type: 'griffon', at: { x: 5, y: 4 } }]);
    fs[0].cooldowns = { dive: 3 };
    expect(turnOf(battle, fs[0])).toContain('wing_buffet');
    const one = fight([around[0]], [{ type: 'griffon', at: { x: 5, y: 4 } }]);
    one.fs[0].cooldowns = { dive: 3, wing_buffet: 3 };
    expect(turnOf(one.battle, one.fs[0])).toEqual(['talons']);
    // Close-range sweeps, stomps and roars are Melee: they work on the opponent and everyone around it.
    for (const id of ['wing_buffet', 'tail_sweep', 'stomp', 'ground_pound', 'roar', 'wail']) expect(hasTag(SKILLS[id], 'melee'), id).toBe(true);
    const locked = fight(around, [{ type: 'griffon', at: { x: 5, y: 4 } }]);
    [locked.fs[0].engagedWith, locked.hs[1].engagedWith] = [locked.hs[1].uid, locked.fs[0].uid];
    expect(turnOf(locked.battle, locked.fs[0])).toContain('wing_buffet');
  });

  it('with nobody in reach yet, a line of hobgoblins raises its shields', () => {
    const { battle, fs } = fight([{ x: 11, y: 4 }], [{ type: 'hobgoblin', at: { x: 1, y: 4 } }, { type: 'hobgoblin', at: { x: 1, y: 5 } }]);
    for (const f of fs) f.character.weapon = gear('sword');
    expect(turnOf(battle, fs[0])).toEqual(['shield_wall']);
  });

  it('a debuff is worth what it costs the target: Death Mark on someone in armor, with friends ready to strike', () => {
    const { battle, hs, fs } = fight([{ x: 6, y: 4 }],
      [{ type: 'necromancer', at: { x: 2, y: 4 } }, { type: 'black_knight', at: { x: 5, y: 4 } }, { type: 'black_knight', at: { x: 6, y: 3 } }, { type: 'black_knight', at: { x: 6, y: 5 } }]);
    hs[0].stats.defense = 400;
    fs[0].cooldowns = { raise_dead: 3 };
    expect(turnOf(battle, fs[0])).toEqual(['death_mark']);
    // There's little Defense to take off someone without armor: it strikes instead.
    const bare = fight([{ x: 6, y: 4 }], [{ type: 'necromancer', at: { x: 2, y: 4 } }, { type: 'black_knight', at: { x: 5, y: 4 } }]);
    bare.hs[0].stats.defense = 20;
    bare.fs[0].cooldowns = { raise_dead: 3 };
    expect(turnOf(bare.battle, bare.fs[0])).toEqual(['soul_drain']);
  });

  it('the turn the screen animates is the turn the simulations play, a Statue\'s included', () => {
    const { battle, hs, fs } = fight([{ x: 11, y: 4 }], [{ type: 'gargoyle', at: { x: 2, y: 4 } }]);
    expect([...aiTurn(battle, fs[0])]).toEqual([{ do: 'stay' }]);
    hs[0].x = 4;
    expect(aiTurn(battle, fs[0]).next().value).toEqual({ do: 'wake' });
  });
});
