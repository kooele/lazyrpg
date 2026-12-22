// Falling in battle: party members bleed out, allies stabilize them, and what becomes of the fallen when the battle ends.
import { describe, expect, it } from 'vitest';
import { ARMORS, SKILLS, WEAPONS } from '../src/data/content';
import { GUILD } from '../src/data/guild';
import { STAT_CONFIG } from '../src/data/stats';
import type { Character } from '../src/data/types';
import { Battle, bleedTurns, makeUnit, type BattleOptions, type Team } from '../src/game/battle';
import { allSkills, createCharacter, makeRng, skillBarLayout } from '../src/game/character';
import { battleInjuries, newCampaign } from '../src/game/city';
import { healthOf, type BattleCondition } from '../src/game/condition';
import type { BattleMap, Point, Terrain } from '../src/game/grid';

STAT_CONFIG.base.defense = 0;
STAT_CONFIG.base.resist = 0;
for (const w of Object.values(WEAPONS)) w.base = {};
ARMORS.none.modifiers = {};

const NO_FOG = { ...STAT_CONFIG, vision: { enabled: false } };
const openMap = (w = 10, h = 7): BattleMap => ({ width: w, height: h, tiles: Array.from({ length: h }, () => Array<Terrain>(w).fill('grass')) });

function hero(name = 'H', o: Partial<Character> = {}): Character {
  const c = createCharacter(name, '#3d7be0', 'sword_shield', undefined, undefined, '');
  c.morale = 100;
  return Object.assign(c, o);
}

/** Lena (at 3,3), an ally next to her, an enemy next to her, and another far away. */
function setup(lena: Partial<Character> = {}, options: BattleOptions = {}) {
  const spec: [Character, Team, Point][] = [
    [hero('Lena', lena), 'player', { x: 3, y: 3 }], [hero('Tom'), 'player', { x: 2, y: 3 }],
    [hero('Foe'), 'enemy', { x: 4, y: 3 }], [hero('Far'), 'enemy', { x: 9, y: 6 }],
  ];
  const units = spec.map(([c, team, at]) => makeUnit(c, team, at));
  const b = new Battle(openMap(), units, makeRng(1), NO_FOG, options);
  const [l, t, foe, far] = units;
  return { b, l, t, foe, far };
}

/** The enemy takes Lena down on its turn; back to the party's. */
function felled(lena: Partial<Character> = {}, options: BattleOptions = {}) {
  const s = setup(lena, options);
  s.b.endPhase();
  s.l.hp = 1;
  const events = s.b.perform(s.foe, 'basic_attack', s.l);
  s.b.endPhase();
  return { ...s, events };
}
const round = (b: Battle) => [...b.endPhase(), ...b.endPhase()];

describe('bleeding out', () => {
  it('a turn for every 10 Health the fall leaves, rounded up', () => {
    expect([40, 35, 31, 30, 10, 1].map(bleedTurns)).toEqual([4, 4, 4, 3, 1, 1]);
    const { l, events } = felled();
    expect(l.alive).toBe(false);
    expect(l.down).toMatchObject({ state: 'bleeding', health: 40, bled: 0 });
    expect(events).toContainEqual({ type: 'bleeding', target: l.uid, turns: 4, health: 40, fell: true });
  });

  it('loses 10 Health at the end of each of the party\'s turns, and dies after the last', () => {
    const { b, l } = felled();
    const seen: number[] = [];
    for (let i = 0; i < 3; i++) {
      round(b);
      seen.push(l.down!.health);
      expect(l.down!.state).toBe('bleeding');
    }
    expect(seen).toEqual([30, 20, 10]);
    expect(b.endPhase()).toContainEqual({ type: 'died', target: l.uid });
    expect(l.down).toMatchObject({ state: 'dead', health: 0, bled: 40 });
  });

  it('injuries leave fewer turns; without any Health left they die at once', () => {
    expect(felled({ health: 85 }).l.down).toMatchObject({ health: 25 });
    expect(bleedTurns(felled({ health: 85 }).l.down!.health)).toBe(3);
    const { l, events } = felled({ health: 60 });
    expect(l.down!.state).toBe('dead');
    expect(events).toContainEqual({ type: 'died', target: l.uid });
    // Iron Will halves the injury, a Frail member's is half again as bad (and the trait shows).
    expect(felled({ level: 7, passiveIds: ['iron_will'] }).l.down!.health).toBe(70);
    const frail = felled({ traits: ['frail'], hiddenTraits: ['frail'] });
    expect(frail.l.down!.health).toBe(10);
    expect(frail.events).toContainEqual({ type: 'trait', target: frail.l.uid, trait: 'frail' });
  });

  it('falling on the party\'s own turn doesn\'t use that turn up', () => {
    const { b, l, foe } = setup();
    b.perform(l, 'basic_attack', foe); // engages
    l.acted = false;
    l.ap = 2;
    l.hp = 1;
    b.disengage(l); // the opportunity attack kills
    expect(l.down).toMatchObject({ health: 40 });
    b.endPhase();
    expect(l.down!.health).toBe(40);
    b.endPhase();
    b.endPhase();
    expect(l.down!.health).toBe(30);
  });

  it('poisoned at the start of the turn: that whole turn counts', () => {
    const { b, l } = setup();
    b.endPhase();
    l.hp = 1;
    l.statuses.push({ id: 'poison', name: 'Poison', debuff: true, stacks: 1, amount: 0, turns: 3, tick: 'start' });
    b.endPhase();
    expect(l.down).toMatchObject({ state: 'bleeding', health: 40 });
    b.endPhase();
    expect(l.down!.health).toBe(30);
  });

  it('the main character pulls through at 1 Health instead of dying', () => {
    const { b, l } = felled({ traits: ['protagonist'] });
    for (let i = 0; i < 4; i++) round(b);
    expect(l.down).toMatchObject({ state: 'stable', health: 1 });
    expect(b.conditions('defeat', () => 0.99)[0].fate).toBe('leftBehind');
  });

  it('enemies, and anyone in a friendly fight (a showmatch), just fall', () => {
    const { b, t, foe } = setup();
    foe.hp = 1;
    foe.x = 3;
    foe.y = 4;
    b.perform(t, 'basic_attack', foe);
    expect([foe.alive, foe.down]).toEqual([false, undefined]);
    const friendly = felled({}, { friendly: true });
    expect([friendly.l.alive, friendly.l.down]).toEqual([false, undefined]);
    expect(friendly.b.conditions('defeat', makeRng(1))[0]).toMatchObject({ fell: true });
    expect(friendly.b.conditions('defeat', makeRng(1))[0].fate).toBeUndefined();
  });

  it('someone bleeding out can\'t be raised from the dead until they are', () => {
    const { b, l, foe } = felled();
    expect(b.corpsesNear(foe, 6)).toEqual([]);
    l.down!.state = 'dead';
    expect(b.corpsesNear(foe, 6)).toEqual([l]);
  });
});

describe('Stabilize', () => {
  it('everyone has it, off the skill bar', () => {
    const c = hero();
    expect(allSkills(c)).toContain('stabilize');
    expect(skillBarLayout(c)).not.toContain('stabilize');
    expect(SKILLS.stabilize.ap).toBe('end');
  });

  it('an ally next to them stops the bleeding, ending their turn', () => {
    const { b, l, t } = felled();
    round(b);
    expect(b.stabilizeTargets(t)).toEqual([l]);
    const events = b.perform(t, 'stabilize', l);
    expect(events).toContainEqual({ type: 'stabilized', source: t.uid, target: l.uid, health: 30, why: 'ally' });
    expect(t.acted).toBe(true);
    expect(b.canAct(t)).toBe(false);
    for (let i = 0; i < 5; i++) round(b);
    expect(l.down).toMatchObject({ state: 'stable', health: 30, bled: 10 });
    expect(l.alive).toBe(false); // still out of the fight
    expect(b.canUseSkill(t, 'stabilize')).toBe(false); // nobody else is bleeding
  });

  it('works after a move, standing over them or beside them, but not from further off or while engaged', () => {
    const { b, l, t, foe } = felled();
    t.x = 1;
    t.y = 3;
    expect(b.stabilizeTargets(t)).toEqual([]);
    expect(() => b.perform(t, 'stabilize', l)).toThrow();
    expect(b.stabilizeTargets(t, { x: 2, y: 2 })).toEqual([l]); // from a planned tile
    foe.x = 5;
    b.move(t, { x: 3, y: 3 }); // the fallen don't hold their tile
    expect(b.stabilizeTargets(t)).toEqual([l]);
    t.engagedWith = foe.uid;
    foe.engagedWith = t.uid;
    expect(b.stabilizeTargets(t)).toEqual([]);
    t.engagedWith = null;
    foe.engagedWith = null;
    b.perform(t, 'stabilize', l);
    expect(l.down!.state).toBe('stable');
  });

  it('with no enemy left they still bleed, and have to be stabilized in time', () => {
    const cleared = () => {
      const s = felled();
      s.foe.alive = false;
      s.far.alive = false;
      expect(s.b.outcome()).toBe('victory');
      return s;
    };
    const { b, l, t } = cleared();
    expect(b.fallenToSave()).toBe(true);
    expect(b.conditions('victory', () => 0)[0].fate).toBe('leftBleeding'); // leaving now
    round(b);
    expect(l.down).toMatchObject({ state: 'bleeding', health: 30 });
    b.perform(t, 'stabilize', l);
    expect(b.fallenToSave()).toBe(false);
    expect(b.conditions('victory', () => 0.99)[0]).toMatchObject({ bled: 10, fate: undefined }); // home for sure
    // Too late, or nobody left standing to do it: there's nothing more to wait for.
    const late = cleared();
    for (let i = 0; i < 4; i++) round(late.b);
    expect([late.l.down!.state, late.b.fallenToSave()]).toEqual(['dead', false]);
    const nobody = cleared();
    nobody.t.alive = false;
    expect(nobody.b.fallenToSave()).toBe(false);
  });
});

describe('the fallen after the battle', () => {
  it('fleeing: the bleeding die, and the stabilized get away half the time', () => {
    const { b, l, t } = felled();
    expect(GUILD.condition.leftBehindEscape).toBe(0.5);
    expect(b.conditions('left', () => 0)[0]).toMatchObject({ id: l.character.id, fell: true, fate: 'leftBleeding' });
    b.perform(t, 'stabilize', l);
    expect(b.conditions('defeat', () => 0.49)[0].fate).toBe('gotAway');
    expect(b.conditions('defeat', () => 0.5)[0].fate).toBe('leftBehind');
    // Someone still standing just leaves.
    expect(b.conditions('defeat', () => 0.9)[1]).toEqual({ id: t.character.id, lowestHp: 1, fell: false, kills: 0 });
  });

  it('a wiped-out party has nobody to save it: it goes by the same rule', () => {
    const { b, l, t } = felled();
    t.alive = false;
    t.down = { state: 'stable', health: 20, bled: 20 };
    expect(b.outcome()).toBe('defeat');
    expect(b.conditions('defeat', () => 0.1).map((c) => c.fate)).toEqual(['leftBleeding', 'gotAway']);
    expect(l.down!.state).toBe('bleeding');
  });

  /** A campaign with one more member, after a battle with this condition: the member (if they lived), and the report. */
  const after = (c: Partial<BattleCondition>, main = false) => {
    const s = newCampaign(hero('Main'), 'Testers', makeRng(1));
    const m = hero('Lena');
    s.party.push(m);
    const who = main ? s.party[0] : m;
    const r = battleInjuries(s, s.party, [{ id: who.id, lowestHp: 0, fell: true, ...c }], 'in a test');
    return { alive: s.party.includes(who), health: healthOf(who), lines: r.lines.join(' ') };
  };

  it('bleeding costs Health on top of the fall, and the fates that kill do', () => {
    expect(after({ bled: 0 })).toMatchObject({ alive: true, health: 40 });
    expect(after({ bled: 20 })).toMatchObject({ alive: true, health: 20 });
    expect(after({ bled: 10, fate: 'gotAway' })).toMatchObject({ alive: true, health: 30 });
    expect(after({ bled: 10, fate: 'gotAway' }).lines).toMatch(/left behind, stabilized, and made it away/);
    expect(after({ bled: 40, fate: 'bledOut' }).alive).toBe(false);
    expect(after({ bled: 0, fate: 'leftBleeding' }).lines).toMatch(/left bleeding on the field\. They did not survive/);
    expect(after({ bled: 0, fate: 'leftBehind' }).alive).toBe(false);
    expect(after({ bled: 0, fate: 'leftBleeding' }, true)).toMatchObject({ alive: true, health: 1 });
  });
});
