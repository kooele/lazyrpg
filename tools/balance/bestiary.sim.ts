// Measures the enemy rework's draft roster (docs/plans/enemy-rework.json) and writes its tables into
// docs/plans/enemy-rework.md, between <!-- bestiary:NAME --> and <!-- /bestiary:NAME -->.
//
//   npx vitest run --config tools/balance/vitest.config.ts tools/balance/bestiary.sim.ts
//   (BESTIARY_WRITE=0 to only print)
//
// The rework's strength model (see the plan): power.ts's, with two changes.
//  - Defense counts once. A fighter's value against a side is sqrt(Health x its damage per turn after that side's
//    Defense); power.ts's value uses effective Health (Health stretched by the fighter's own Defense) as well, which
//    counts Defense a second time. In AI battles, foes of equal Health-through-Defense scored the same whatever their
//    Defense (0 to 300); power.ts's model swung from 0.96 to 0.46 on them.
//  - A group's power is the sum of its members' worth: (sum of value^(2/k))^k. For a group of one kind it is
//    N^k x value^2, as in power.ts.
// The win curve keeps power.ts's slope, re-centered (CURVE_A) so that today's enemies keep today's skulls: calibrate()
// fits it on enemies.json's usual groups each run. Skulls are half the level a group is a typical quest for: the level
// at which the reference party's expected score against it is the typical score for that level (skulls.sim.ts
// target: 99% at level 1, 70% at 5, 60% at 10, 50% at 20). The current skull points were set the same way (the
// typical quest of level 5, 10, 15 and 20 shows 2.5, 5, 7.5 and 10 skulls), so the scale keeps its meaning, and it
// holds for enemies of any shape.
//
// For each type: Duel (the level of one adventurer who is its even match: the geometric mean of the power ratios of
// the Guardian, Caster, Archer and Cleric reference builds alone against it), Soldiers (how many of the unit type, a
// level-8 Mercenary, it is worth) and Alone (the skulls of a quest against one of it). Types with a worth have their
// Health, P.Atk and M.Atk scaled together until they are worth that. Each group is a template (each member from its
// smallest to its largest count) and is measured at every mix it allows (at most 24 enemies).
import { readFileSync, writeFileSync } from 'node:fs';
import { test } from 'vitest';
import { ENEMIES, usualGroup } from '../../src/data/enemies';
import { GUILD } from '../../src/data/guild';
import { RANKS, STAT_KEYS, type Stats } from '../../src/data/types';
import { deriveStats } from '../../src/game/character';
import { gear } from '../../src/game/gear';
import { damagePerTurn, groupDefense, questFighters, questThreat, referenceParty, skullsOfThreat, type Fighter } from '../../src/game/power';
import { buildCharacter } from '../../src/game/reference';

/**
 * The score wanted of a party of a level against its typical quest: skulls.sim.ts TARGET (99% at level 1, 70% at 5,
 * 60% at 10, 50% at 20), copied: importing skulls.sim.ts would run its test, which rewrites guild.json.
 */
const TARGET: [number, number][] = [[1, 0.99], [5, 0.7], [10, 0.6], [20, 0.5]];
function target(L: number): number {
  if (L <= TARGET[0][0]) return TARGET[0][1];
  for (let i = 1; i < TARGET.length; i++) if (L <= TARGET[i][0]) return TARGET[i - 1][1] + ((TARGET[i][1] - TARGET[i - 1][1]) * (L - TARGET[i - 1][0])) / (TARGET[i][0] - TARGET[i - 1][0]);
  return TARGET[TARGET.length - 1][1];
}

const DATA = 'docs/plans/enemy-rework.json';
const DOC = 'docs/plans/enemy-rework.md';

interface Ability { name: string; does: string; skill?: string; new?: boolean; mechanic?: string }
interface TypeDef {
  name: string; cat: string; ai: string; art: string; size?: string; power?: number; tags?: string[]; loadouts?: string; worth?: number;
  stats?: Partial<Stats>;
  adventurer?: { level: number; build: string; weapon: string; armor: string; quality: string };
  abilities: Ability[];
}
interface GroupDef { name: string; where: string; members: [string, number, number][] }
interface Roster { unit: string; categories: Record<string, string>; types: Record<string, TypeDef>; groups: Record<string, GroupDef> }

const K = GUILD.strength.numbersExponent;
const CURVE_B = GUILD.strength.winCurve.b;
/** The win curve's intercept for this model (calibrate()). */
let CURVE_A = GUILD.strength.winCurve.a;

// ---- the model ---------------------------------------------------------------------------------------------------

/** A fighter's value against a side with `oppDefense`: sqrt(Health x damage per turn after that Defense). */
const value = (f: Fighter, oppDefense: number) => Math.sqrt(Math.max(0, f.stats.health * damagePerTurn(f.stats, oppDefense))) * (f.factor ?? 1);

/** A group's power: the sum of its members' worth, (sum of weight x value^(2/k))^k. */
const power = (g: Fighter[], oppDefense: number) => g.reduce((t, f) => t + (f.weight ?? 1) * value(f, oppDefense) ** (2 / K), 0) ** K;

/** How much stronger `a` is than `b` (1 = even). */
const ratio = (a: Fighter[], b: Fighter[]) => power(a, groupDefense(b)) / Math.max(1e-12, power(b, groupDefense(a)));

/** The expected score of a side at a power ratio. */
const score = (r: number) => 1 / (1 + Math.exp(-(CURVE_A + CURVE_B * Math.log(Math.max(1e-12, r)))));

/**
 * The reference party at a level, its 4th and 5th members phased in (levels 6 to 8 and 11 to 13) so that it grows
 * smoothly where power.ts's jumps from 3 to 4 and 4 to 5 members.
 */
function party(L: number): Fighter[] {
  const ramp = (a: number, b: number) => Math.max(0, Math.min(1, (L - a) / (b - a)));
  const w = [1, 1, 1, ramp(6, 8), ramp(11, 13)];
  return referenceParty(L, 5).map((f, i) => ({ ...f, weight: w[i] })).filter((f) => (f.weight ?? 1) > 0);
}

/** Bisection for the level (-5 to 40) where `f` crosses 0, f rising with the level. */
function solveLevel(f: (L: number) => number): number {
  let lo = -5, hi = 40;
  if (f(lo) >= 0) return lo;
  if (f(hi) <= 0) return hi;
  for (let i = 0; i < 30; i++) {
    const m = (lo + hi) / 2;
    if (f(m) < 0) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}

/** The level a group is a typical quest for: the reference party's expected score against it is target(level). */
const typicalLevel = (g: Fighter[]) => solveLevel((L) => score(ratio(party(L), g)) - target(L));

/** Skulls: half the level the group is a typical quest for. */
const skullsOf = (g: Fighter[]) => typicalLevel(g) / 2;

/** The level of one adventurer who is an even match for `foe`. */
const duelLevel = (foe: Fighter[]) => solveLevel((L) => {
  const p = referenceParty(L, 4);
  return p.reduce((s, f) => s + Math.log(ratio([f], foe)), 0) / p.length;
});

/** How many `unit` fighters `f` is worth: n with n^k x v_unit^2 = v_f^2, each valued against the other's Defense. */
const worth = (f: Fighter, unit: Fighter) => (value(f, unit.stats.defense) / value(unit, f.stats.defense)) ** (2 / K);

/**
 * Re-center the win curve so that today's enemies (enemies.json's usual groups at the ends of each type's levels)
 * keep today's skulls on average. Returns the mean absolute difference, in skulls.
 */
function calibrate(): number {
  const cases = Object.entries(ENEMIES).flatMap(([t, d]) => [...new Set(d.levels)].map((L) => {
    const q = { stage: L, count: usualGroup(t, L), foes: [t] };
    return { g: questFighters(q), now: skullsOfThreat(questThreat(q)) };
  }));
  const err = (a: number) => {
    CURVE_A = a;
    return cases.reduce((t, c) => t + (skullsOf(c.g) - c.now) ** 2, 0);
  };
  let lo = -3, hi = 4;
  for (let i = 0; i < 40; i++) {
    const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3;
    if (err(m1) < err(m2)) hi = m2;
    else lo = m1;
  }
  CURVE_A = (lo + hi) / 2;
  return cases.reduce((t, c) => t + Math.abs(skullsOf(c.g) - c.now), 0) / cases.length;
}

// ---- the roster --------------------------------------------------------------------------------------------------

/** A type's stats: its own, or those of the adventurer it is written as (talent C, no injuries). */
function statsOf(t: TypeDef): Stats {
  if (t.adventurer) {
    const a = t.adventurer;
    const c = buildCharacter(a.build, a.level, 'C', a.quality as never);
    c.weapon = gear(a.weapon, a.quality as never);
    c.armor = a.armor === 'none' ? null : gear(a.armor, a.quality as never);
    const s = deriveStats(c);
    // Enemies cost no mana; round for the table.
    return Object.fromEntries(STAT_KEYS.map((k) => [k, k === 'mana' ? 0 : Math.round(s[k])])) as Stats;
  }
  return Object.fromEntries(STAT_KEYS.map((k) => [k, t.stats?.[k] ?? 0])) as Stats;
}

/** The ranks that post quests at these skulls. */
const ranksFor = (s: number) => RANKS.filter((r) => s >= GUILD.quests[r].skulls[0] - 1e-9 && s <= GUILD.quests[r].skulls[1] + 1e-9);

const f1 = (v: number) => v.toFixed(1);
const fmtWorth = (w: number) => (w >= 10 ? w.toFixed(0) : w >= 1 ? w.toFixed(1) : w.toFixed(2));
const fmtLevel = (L: number) => (L < 1 ? 'below 1' : L > 25 ? '25+' : L.toFixed(0));
const fmtSkulls = (s: number) => (s < 0.5 ? 'under 0.5' : f1(s));

function replaceSection(doc: string, name: string, body: string, inline = false): string {
  const re = new RegExp(`(<!-- bestiary:${name} -->)[\\s\\S]*?(<!-- /bestiary:${name} -->)`);
  if (!re.test(doc)) throw new Error(`${DOC}: no <!-- bestiary:${name} --> section`);
  return doc.replace(re, inline ? `$1${body}$2` : `$1\n${body.trim()}\n$2`);
}

test('bestiary', () => {
  const calibration = calibrate();
  const R: Roster = JSON.parse(readFileSync(DATA, 'utf8'));
  const unitDef = R.types[R.unit];
  if (!unitDef?.adventurer) throw new Error(`The unit type ${R.unit} must be written as an adventurer`);
  const unit: Fighter = { stats: statsOf(unitDef), factor: unitDef.power ?? 1 };

  // Types with a worth: their stat shape, Health and attacks scaled together until they are worth that many units.
  const solved: Record<string, Stats> = {};
  const scaled = (t: TypeDef, x: number): Stats => {
    const s = statsOf(t);
    return { ...s, health: Math.round((s.health * x) / 10) * 10, pAtk: Math.round((s.pAtk * x) / 5) * 5, mAtk: Math.round((s.mAtk * x) / 5) * 5 };
  };
  for (const [id, t] of Object.entries(R.types)) {
    if (t.adventurer || t.worth === undefined) continue;
    const w = (x: number) => worth({ stats: scaled(t, x), factor: t.power ?? 1 }, unit);
    let lo = 0.02, hi = 50;
    for (let i = 0; i < 50; i++) {
      const m = Math.sqrt(lo * hi);
      if (w(m) < t.worth) lo = m;
      else hi = m;
    }
    solved[id] = scaled(t, Math.sqrt(lo * hi));
  }
  const fighter = (id: string): Fighter => {
    const t = R.types[id];
    if (!t) throw new Error(`Unknown type ${id}`);
    return { stats: solved[id] ?? statsOf(t), factor: t.power ?? 1 };
  };

  // ---- types ----
  const typeRows: Record<string, string[]> = {};
  const abilityLines: Record<string, string[]> = {};
  const measured: Record<string, { duel: number; worth: number; alone: number }> = {};
  for (const [id, t] of Object.entries(R.types)) {
    const f = fighter(id);
    const s = f.stats;
    const m = { duel: duelLevel([f]), worth: worth(f, unit), alone: skullsOf([f]) };
    measured[id] = m;
    const pen = [s.pPenPct ? `${s.pPenPct}% P` : '', s.mPenPct ? `${s.mPenPct}% M` : ''].filter(Boolean).join(', ') || '–';
    const name = t.adventurer ? `${t.name} (Lv ${t.adventurer.level})` : t.name;
    (typeRows[t.cat] ??= []).push(`| ${name} | ${s.health} | ${s.pAtk || '–'} | ${s.mAtk || '–'} | ${s.defense} | ${s.resist} | ${s.movement} | ${pen} | ${fmtLevel(m.duel)} | ${fmtWorth(m.worth)} | ${fmtSkulls(m.alone)} |`);
    const abil = t.abilities.map((a) => {
      const how = a.mechanic ? `new mechanic: ${a.mechanic}` : a.skill ? `\`${a.skill}\`` : 'new skill';
      return `*${a.name}*: ${a.does} (${how})`;
    }).join('; ');
    const extra = [t.size, t.ai, t.loadouts ? `loadouts ${t.loadouts}` : '', t.tags?.includes('evil') ? 'Evil' : ''].filter(Boolean).join(', ');
    (abilityLines[t.cat] ??= []).push(`- **${t.name}** (${extra}). ${abil}.`);
  }
  const head = '| Enemy | Health | P.Atk | M.Atk | Def | Res | Move | Pen | Duel | Soldiers | Alone |\n|---|---|---|---|---|---|---|---|---|---|---|';
  const typesMd = Object.entries(R.categories).filter(([c]) => typeRows[c]).map(([c, title]) =>
    `### ${title}\n\n${head}\n${typeRows[c].join('\n')}\n\n${abilityLines[c].join('\n')}`).join('\n\n');

  // ---- the worth ladder ----
  const bands: [number, number, string][] = [[0, 0.1, 'under 0.1'], [0.1, 0.3, '0.1–0.3'], [0.3, 0.6, '0.3–0.6'], [0.6, 1.5, '0.6–1.5'], [1.5, 5, '1.5–5'], [5, 20, '5–20'], [20, Infinity, '20+']];
  const ladderMd = '| Worth in Soldiers | Enemies |\n|---|---|\n' + bands.map(([lo, hi, label]) => {
    const names = Object.entries(measured).filter(([, m]) => m.worth >= lo && m.worth < hi).sort((a, b) => a[1].worth - b[1].worth)
      .map(([id, m]) => `${R.types[id].name} (${fmtWorth(m.worth)})`);
    return `| ${label} | ${names.join(', ')} |`;
  }).join('\n');

  // ---- groups: every mix the template allows, sorted by skulls (the first all smallest, the last all largest) ----
  interface Mix { counts: number[]; skulls: number; n: number }
  const groupMixes: Record<string, Mix[]> = {};
  for (const [gid, g] of Object.entries(R.groups)) {
    if (g.members.reduce((t, [, , hi]) => t + hi, 0) > 24) throw new Error(`${gid}: its largest mix has more than 24 enemies`);
    let mixes: number[][] = [[]];
    for (const [, lo, hi] of g.members) mixes = mixes.flatMap((m) => Array.from({ length: hi - lo + 1 }, (_, i) => [...m, lo + i]));
    const out: Mix[] = [];
    for (const counts of mixes) {
      const n = counts.reduce((a, b) => a + b, 0);
      if (n === 0) continue;
      out.push({ counts, skulls: skullsOf(g.members.flatMap(([id], j) => Array.from({ length: counts[j] }, () => fighter(id)))), n });
    }
    groupMixes[gid] = out.sort((a, b) => a.skulls - b.skulls);
  }
  const describe = (g: GroupDef, counts: number[]) => g.members.map(([id], j) => counts[j] ? `${counts[j]} ${R.types[id].name}` : '').filter(Boolean).join(' + ');
  const groupList = Object.entries(R.groups).map(([gid, g]) => {
    const mixes = groupMixes[gid];
    return { gid, g, mixes, lo: mixes[0], hi: mixes[mixes.length - 1] };
  }).sort((a, b) => a.lo.skulls - b.lo.skulls);
  const span = (a: string, b: string) => (a === b ? a : `${a}–${b}`);
  const rankSpan = (lo: number, hi: number) => {
    const rs = RANKS.filter((r) => GUILD.quests[r].skulls[0] <= hi + 0.25 && GUILD.quests[r].skulls[1] >= lo - 0.25);
    return rs.length ? `${rs[rs.length - 1]}${rs.length > 1 ? `–${rs[0]}` : ''}` : '–';
  };
  const groupsMd = '| Group | Where | Smallest | Largest | Skulls | Typical for Lv | Ranks |\n|---|---|---|---|---|---|---|\n' +
    groupList.map(({ g, lo, hi }) => `| ${g.name} | ${g.where} | ${describe(g, lo.counts)} | ${describe(g, hi.counts)} | ${span(fmtSkulls(lo.skulls), fmtSkulls(hi.skulls))} | ${span(fmtLevel(2 * lo.skulls), fmtLevel(2 * hi.skulls))} | ${rankSpan(lo.skulls, hi.skulls)} |`).join('\n');

  // ---- coverage: the groups with a mix within a quarter skull of each half skull ----
  const covRows: string[] = [];
  const thin: number[] = [];
  for (let s = 0.5; s <= GUILD.quests.S.skulls[1] + 1e-9; s += 0.5) {
    const fits = groupList.filter(({ mixes }) => mixes.some((m) => Math.abs(Math.max(0.5, m.skulls) - s) <= 0.25 + 1e-9));
    if (fits.length < 3) thin.push(s);
    covRows.push(`| ${s.toFixed(1)} | ${ranksFor(s).reverse().join(', ') || '–'} | ${fits.length} | ${fits.map(({ g }) => g.name).join(', ')} |`);
  }
  const coverageMd = '| Skulls | Ranks | Groups | Can Be Posted |\n|---|---|---|---|\n' + covRows.join('\n');

  // ---- examples: for some party levels, typical quests from different groups ----
  const exRows: string[] = [];
  for (const L of [1, 3, 5, 8, 10, 12, 15, 18, 20, 25]) {
    const picks = groupList.map(({ g, mixes }) => {
      const best = mixes.reduce((a, b) => (Math.abs(2 * b.skulls - L) < Math.abs(2 * a.skulls - L) ? b : a));
      return { g, best, off: Math.abs(2 * best.skulls - L) };
    }).filter((x) => x.off <= 0.75).sort((a, b) => a.off - b.off).slice(0, 6);
    exRows.push(`| ${L} | ${f1(L / 2)} | ${picks.map(({ g, best }) => describe(g, best.counts)).join('; ')} |`);
  }
  const examplesMd = '| Party Lv | Skulls | Typical Quests |\n|---|---|---|\n' + exRows.join('\n');

  // ---- console summary for tuning ----
  console.log(`win curve intercept ${CURVE_A.toFixed(3)} (power.ts ${GUILD.strength.winCurve.a}); today's usual groups keep their skulls within ${calibration.toFixed(2)} on average`);
  for (const [id, m] of Object.entries(measured)) console.log(id.padEnd(20), 'duel', f1(m.duel).padStart(5), 'worth', fmtWorth(m.worth).padStart(5), 'alone', f1(m.alone).padStart(5), solved[id] ? `hp ${solved[id].health} atk ${solved[id].pAtk}/${solved[id].mAtk}` : '');
  for (const { g, lo, hi, mixes } of groupList) console.log(g.name.padEnd(26), `${mixes.length} mixes`.padEnd(10), `${lo.n}:${f1(lo.skulls)} .. ${hi.n}:${f1(hi.skulls)}`);
  console.log('thin skulls (fewer than 3 groups):', thin.join(', ') || 'none');

  if (process.env.BESTIARY_WRITE !== '0') {
    let doc = readFileSync(DOC, 'utf8');
    doc = replaceSection(doc, 'ladder', ladderMd);
    doc = replaceSection(doc, 'types', typesMd);
    doc = replaceSection(doc, 'groups', groupsMd);
    doc = replaceSection(doc, 'coverage', coverageMd);
    doc = replaceSection(doc, 'examples', examplesMd);
    doc = replaceSection(doc, 'calibration', `${CURVE_A.toFixed(2)} (today ${GUILD.strength.winCurve.a}); today's enemies' usual groups then keep their skulls within ${calibration.toFixed(1)} on average`, true);
    writeFileSync(DOC, doc);
  }
});
