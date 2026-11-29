// Rescale enemy stats so the AI-played reference party at a level scores TARGET_WIN against a usual group of each
// type (its `group`) at that level (99% at level 1, 70% at 5, 60% at 10, 50% at 20: targets.json). Each type's
// stats follow two rules:
//   - Health grows like an adventurer's (C talent: in proportion to 500 + 50 a level), Defense and Resist in
//     proportion to an adventurer's (25 + 5 a level); the type's lowest-level Health sets the pace of its fights (the
//     fit's tempo).
//   - Attack (P.Atk, and M.Atk that deals damage) compounds by a factor a level (growthFactor), solved so the type is
//     on target at every level of its range and fitted in log space (a straight line), drawn toward the factor of
//     all types so short ranges don't wander. The factor is at most ATTACK_CAP (+25% a level): where the type needs
//     more, penetration (P.Pen% and M.Pen%, from 0 at its lowest level up to PEN_CAP) and the usual group
//     (groupGrowth, at most GROUP_CAP a level: more enemies rather than stronger ones) grow to make up the rest.
//     One basic hit may take at most BURST of the frailest reference Adventurer's effective Health: where it would,
//     the type gets more Health and less attack.
// Writes src/data/enemies.json.
//
//   npx vitest run --config tools/balance/vitest.config.ts tools/balance/rebalance.sim.ts
//   (env BALANCE_FIT: a fit from fitfac.py, whose par is used and whose per-type factors multiply each type's power;
//    BALANCE_PAR: the power ratio at par otherwise; BALANCE_TYPES: a comma list to only touch some types)
import { readFileSync, writeFileSync } from 'node:fs';
import { test } from 'vitest';
import { SKILLS } from '../../src/data/content';
import { ENEMIES, usualGroup } from '../../src/data/enemies';
import { GUILD } from '../../src/data/guild';
import type { EnemyDef } from '../../src/data/types';
import type { Stats } from '../../src/data/types';
import { defenseMultiplier } from '../../src/game/battle';
import { enemyLevelStats } from '../../src/game/character';
import { STAT_CONFIG } from '../../src/data/stats';
import { clearEnemyCache, powerRatio, questFighters, referenceParty } from '../../src/game/power';

/**
 * The AI party's win rate against a usual group, by level: [level, win rate] knots, linear between them and flat
 * outside: BALANCE_TARGETS, else tools/balance/targets.json (written by tune2.py from the win rate wanted by skulls).
 */
const TARGET_WIN: [number, number][] = process.env.BALANCE_TARGETS
  ? JSON.parse(process.env.BALANCE_TARGETS)
  : (() => {
      try {
        return JSON.parse(readFileSync('tools/balance/targets.json', 'utf8')).targets;
      } catch {
        return [[3, 0.5], [8, 0.4], [13, 0.33]];
      }
    })();
const targetWin = (L: number) => {
  const t = TARGET_WIN;
  if (L <= t[0][0]) return t[0][1];
  for (let i = 1; i < t.length; i++) if (L <= t[i][0]) return t[i - 1][1] + ((t[i][1] - t[i - 1][1]) * (L - t[i - 1][0])) / (t[i][0] - t[i - 1][0]);
  return t[t.length - 1][1];
};
/** Most of the frailest reference Adventurer's effective Health one basic hit may take. */
const BURST = 0.35;
/** How strongly each type's attack factor is drawn toward the factor of types at its levels (in levels' worth of evidence). */
const PRIOR = 6;
/** Most an enemy type's attack may grow a level (x). */
const ATTACK_CAP = 1.25;
/** Most penetration (whole percents) an enemy type reaches. */
const PEN_CAP = 50;
/** Most an enemy type's usual group may grow a level (x; see usualGroup). */
const GROUP_CAP = 1.25;

test('rebalance enemies', () => {
  const fit = process.env.BALANCE_FIT ? JSON.parse(readFileSync(process.env.BALANCE_FIT, 'utf8')) as { par: number; a: number; b: number; factors: Record<string, number>; tempo?: Record<string, Record<string, number>>; levelFactors?: Record<string, Record<string, number>> } : null;
  // The power ratio at which the AI party scores p (the fitted curve, else the game's).
  const curve = fit ?? GUILD.strength.winCurve;
  const ratioFor = (p: number) => Math.exp((Math.log(p / (1 - p)) - curve.a) / curve.b);
  // Damping: each fitted correction is applied as factor^GAIN, so noise from a few dozen battles per cell doesn't
  // swing the stats back and forth between iterations.
  const GAIN = Number(process.env.BALANCE_GAIN ?? 0.6);
  const damp = (f: number) => f ** GAIN;
  const only = process.env.BALANCE_TYPES?.split(',');
  const origEnemies: Record<string, EnemyDef> = JSON.parse(readFileSync(process.env.BALANCE_ORIG ?? 'tools/balance/enemies.orig.json', 'utf8')).enemies;
  // An adventurer's growth (C talent): Health in proportion to this, Defense and Resist + this a level.
  const advHealth = (L: number) => STAT_CONFIG.base.health + STAT_CONFIG.growthPerLevel.health * (L - 1);
  const advDefense = (L: number) => STAT_CONFIG.base.defense + STAT_CONFIG.growthPerLevel.defense * (L - 1);
  const advResist = (L: number) => STAT_CONFIG.base.resist + STAT_CONFIG.growthPerLevel.resist * (L - 1);
  const nearest = (t: Record<string, number> | undefined, L: number) => {
    const keys = Object.keys(t ?? {}).map(Number).sort((a, b) => Math.abs(a - L) - Math.abs(b - L));
    return keys.length ? t![String(keys[0])] : 1;
  };

  type Plan = { touch: boolean; def: EnemyDef; lo: number; hi: number; mAtkDamage: boolean; mRatio: number; health: number; stats: Stats; att: Record<number, number>; penG: number };
  const plans: Plan[] = [];
  for (const def of Object.values(ENEMIES)) {
    // BALANCE_TYPES: the other types are solved too (as they are), so the attack factor by level still comes from
    // every type, but only the listed ones are rescaled and written.
    const touch = !only || only.includes(def.id);
    const [lo, hi] = def.levels;
    if (touch && fit?.factors[def.id]) def.power = Math.round(def.power * damp(fit.factors[def.id]) * 1000) / 1000;
    const atLo = enemyLevelStats(def.id, lo);
    const skillIds = [...def.skills, ...Object.values(def.skillsByLevel ?? {}).flat(), ...def.loadouts.flatMap((l) => l.skills)];
    const mAtkDamage = skillIds.some((id) => SKILLS[id]?.hits?.some((h) => (h.mAtk ?? 0) > 0));
    // Tempo: Health / k (and attack x k, which the solve finds) makes fights about k times shorter (fitfac.py). One
    // Health for the type, so the levels' tempos are averaged (geometric mean).
    const levels = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
    const t = touch ? fit?.tempo?.[def.id] : undefined;
    const k = t ? Math.exp(levels.reduce((s, L) => s + Math.log(damp(nearest(t, L))), 0) / levels.length) : 1;
    plans.push({ touch, def, lo, hi, mAtkDamage, mRatio: mAtkDamage && atLo.pAtk > 0 ? atLo.mAtk / atLo.pAtk : 0, health: atLo.health / k, stats: { ...atLo, pPenPct: 0, mPenPct: 0 }, att: {}, penG: 0 });
  }

  /** A type's stats at level L by the rules, with attack `a` (P.Atk; M.Atk that deals damage in proportion). */
  const penAt = (p: Plan, L: number, g = p.penG) => Math.min(PEN_CAP, g * (L - p.lo));
  const statsAt = (p: Plan, L: number, a: number, penG = p.penG): Stats => {
    const o = origEnemies[p.def.id];
    const pen = penAt(p, L, penG);
    return {
      ...p.stats,
      health: p.health * advHealth(L) / advHealth(p.lo),
      defense: p.stats.defense * advDefense(L) / advDefense(p.lo),
      resist: p.stats.resist * advResist(L) / advResist(p.lo),
      pPenPct: pen,
      mPenPct: p.mAtkDamage ? pen : 0,
      pAtk: a,
      // M.Atk that only heals (a Troll's Regenerate) stays at the type's original value.
      mAtk: p.mAtkDamage ? a * p.mRatio : (o ? (o.stats.mAtk ?? 0) + (o.growthPerLevel.mAtk ?? 0) * (L - o.levels[0]) : p.stats.mAtk),
    };
  };
  /** The attack at level L that puts a usual group on target. */
  const wantAt = (p: Plan, L: number) => ratioFor(targetWin(L)) * (p.touch ? nearest(fit?.levelFactors?.[p.def.id], L) ** (2 * GAIN) : 1);
  const ratioAt = (p: Plan, L: number, a: number, penG = p.penG, gg = p.def.groupGrowth) => {
    const { def } = p;
    def.groupGrowth = gg;
    def.stats = statsAt(p, L, a, penG);
    def.growthPerLevel = {};
    def.growthFactor = {};
    clearEnemyCache();
    return powerRatio(referenceParty(L), questFighters({ stage: L, count: usualGroup(def.id, L), foes: [def.id] }, { smooth: true }));
  };
  const solveAttack = (p: Plan, L: number) => {
    const { def } = p;
    const want = wantAt(p, L);
    const ratioWith = (a: number) => {
      def.stats = statsAt(p, L, a);
      def.growthPerLevel = {};
      def.growthFactor = {};
      clearEnemyCache();
      return powerRatio(referenceParty(L), questFighters({ stage: L, count: usualGroup(def.id, L), foes: [def.id] }, { smooth: true }));
    };
    let a = 1, b = 1e5;
    for (let i = 0; i < 60; i++) {
      const m = Math.sqrt(a * b);
      if (ratioWith(m) > want) a = m;
      else b = m;
    }
    return Math.sqrt(a * b);
  };
  /** Least squares of ln(attack) on levels, drawn toward slope g: [ln attack at lo, slope]. */
  const lineFit = (p: Plan, g: number | null, cap = true) => {
    const xs = Object.keys(p.att).map(Number).map((L) => L - p.lo);
    const ys = Object.values(p.att).map(Math.log);
    const mx = xs.reduce((s, x) => s + x, 0) / xs.length;
    const my = ys.reduce((s, y) => s + y, 0) / ys.length;
    const sxy = xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0);
    const sxx = xs.reduce((s, x) => s + (x - mx) ** 2, 0);
    const slope = Math.min(cap ? Math.log(ATTACK_CAP) : Infinity, g === null ? sxy / Math.max(1e-9, sxx) : (sxy + PRIOR * g) / (sxx + PRIOR));
    return [my - slope * mx, slope] as const;
  };
  const frail = (L: number) => referenceParty(L).reduce((m, r) => Math.min(m, r.stats.health / defenseMultiplier(r.stats.defense)), Infinity);

  const solveAll = (p: Plan) => {
    for (let L = p.lo; L <= p.hi; L++) p.att[L] = solveAttack(p, L);
  };
  for (const p of plans) solveAll(p);
  // The attack factor types need around a level: each type's own slope against the middle of its levels, fitted
  // with a line (weighted by how many levels each type spans), so a type is drawn toward its neighbours'.
  const pts = plans.map((p) => ({ n: p.hi - p.lo + 1, x: (p.lo + p.hi) / 2, y: lineFit(p, null)[1] }));
  const N = pts.reduce((t, q) => t + q.n, 0);
  const mx = pts.reduce((t, q) => t + q.n * q.x, 0) / N;
  const my = pts.reduce((t, q) => t + q.n * q.y, 0) / N;
  const tilt = pts.reduce((t, q) => t + q.n * (q.x - mx) * (q.y - my), 0) / Math.max(1e-9, pts.reduce((t, q) => t + q.n * (q.x - mx) ** 2, 0));
  const slopeNear = (L: number) => my + tilt * (L - mx);
  const lines: string[] = [`attack factor by level: ${[1, 5, 10, 15, 20, 25].map((L) => `L${L} x${Math.exp(slopeNear(L)).toFixed(3)}`).join(', ')}`];
  const path = 'src/data/enemies.json';
  let text = readFileSync(path, 'utf8');
  for (const p of plans) {
    if (!p.touch) continue;
    // Burst cap: raise Health (the attack needed falls about as much) until one basic hit is within BURST.
    const g = slopeNear((p.lo + p.hi) / 2);
    let line = lineFit(p, g);
    // Attack capped: the usual group's growth, then penetration (one rate each for the type) so the capped line meets
    // the targets as well as it can.
    for (let it = 0; it < 8 && p.hi > p.lo; it++) {
      if (lineFit(p, g, false)[1] <= Math.log(ATTACK_CAP) + 1e-3 && p.penG === 0 && p.def.groupGrowth === 1) break;
      // Squared log misses of the capped line at each level.
      const miss = (pg: number, gg: number) => {
        let s = 0;
        for (let L = p.lo; L <= p.hi; L++) s += Math.log(ratioAt(p, L, Math.exp(line[0] + line[1] * (L - p.lo)), pg, gg) / wantAt(p, L)) ** 2;
        return s;
      };
      const ternary = (f: (x: number) => number, lo: number, hi: number) => {
        for (let i = 0; i < 30; i++) {
          const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3;
          if (f(m1) < f(m2)) hi = m2; else lo = m1;
        }
        return (lo + hi) / 2;
      };
      const gg0 = p.def.groupGrowth;
      // More enemies first (rather than stronger ones), then penetration for the rest.
      const gg = Math.round(ternary((x) => miss(0, x), 1, GROUP_CAP) * 1000) / 1000;
      let pg = Math.round(ternary((x) => miss(x / (p.hi - p.lo), gg), 0, PEN_CAP) / (p.hi - p.lo) * 10) / 10;
      // A few percent by its top level isn't worth having.
      if (pg * (p.hi - p.lo) < 5) pg = 0;
      const done = Math.abs(pg - p.penG) < 0.2 && Math.abs(gg - gg0) < 0.003;
      p.penG = pg;
      p.def.groupGrowth = gg;
      solveAll(p);
      line = lineFit(p, g);
      if (done) break;
    }
    for (let i = 0; i < 4; i++) {
      let worst = 1;
      for (let L = p.lo; L <= p.hi; L++) worst = Math.max(worst, Math.exp(line[0] + line[1] * (L - p.lo)) * Math.max(1, p.mRatio) / frail(L) / BURST);
      if (worst <= 1.01) break;
      p.health *= worst;
      solveAll(p);
      line = lineFit(p, g);
    }
    const { def } = p;
    const a0 = Math.exp(line[0]);
    const r = Math.exp(line[1]);
    const off = Object.entries(p.att).map(([L, a]) => (Math.exp(line[0] + line[1] * (Number(L) - p.lo)) / a));
    if (process.env.BALANCE_DEBUG) lines.push(`  ${def.id}: ${Object.entries(p.att).map(([L, a]) => `L${L} ${Math.round(a)}/${Math.round(Math.exp(line[0] + line[1] * (Number(L) - p.lo)))}`).join(" ")}`);
    lines.push(`${def.id.padEnd(10)} Health ${Math.round(p.health)}, attack ${Math.round(a0)} x${r.toFixed(3)} a level (fit within x${Math.min(...off).toFixed(2)}-x${Math.max(...off).toFixed(2)} of the solve), power ${def.power}${p.penG ? `, pen +${p.penG}% a level (to ${Math.round(penAt(p, p.hi))}%)` : ''}${def.groupGrowth !== 1 ? `, group ${def.group} x${def.groupGrowth} a level` : ''}`);
    const o = origEnemies[def.id];
    const stats: Record<string, number> = {};
    const s0 = statsAt(p, p.lo, a0);
    for (const k of Object.keys(p.stats) as (keyof Stats)[]) stats[k] = Math.round(s0[k]);
    const growth: Record<string, number> = {
      health: Math.round((p.health * STAT_CONFIG.growthPerLevel.health / advHealth(p.lo)) * 10) / 10,
      defense: Math.round((p.stats.defense * STAT_CONFIG.growthPerLevel.defense / advDefense(p.lo)) * 100) / 100,
      resist: Math.round((p.stats.resist * STAT_CONFIG.growthPerLevel.resist / advResist(p.lo)) * 100) / 100,
    };
    if (p.penG > 0) {
      growth.pPenPct = p.penG;
      if (p.mAtkDamage) growth.mPenPct = p.penG;
    }
    if (!p.mAtkDamage && o?.growthPerLevel.mAtk) growth.mAtk = o.growthPerLevel.mAtk;
    const factor: Record<string, number> = { pAtk: Math.round(r * 1000) / 1000 };
    if (p.mAtkDamage) factor.mAtk = factor.pAtk;
    // Rewrite the type's blocks in place (keeping the file's layout).
    const start = text.indexOf(`\n    "${def.id}": {`);
    const next = () => { const n = text.indexOf(`\n    "`, start + 5); return n < 0 ? text.length : n; };
    const block = (name: string, obj: Record<string, number>) => {
      const i = text.indexOf(`"${name}": {`, start);
      const j = text.indexOf('}', i);
      const indent = '      ';
      const body = Object.entries(obj).map(([k, v]) => `${indent}  "${k}": ${v}`).join(',\n');
      text = `${text.slice(0, i)}"${name}": {\n${body}\n${indent}${text.slice(j)}`;
    };
    const drop = (name: string) => {
      const bi = text.indexOf(`"${name}": {`, start);
      if (bi < 0 || bi > next()) return;
      const be = text.indexOf('}', bi) + 1;
      text = `${text.slice(0, text.lastIndexOf(',', bi))}${text.slice(be)}`;
    };
    const gi0 = text.indexOf('"group": ', start);
    const ggi = text.indexOf('"groupGrowth": ', start);
    // groupGrowth sits on its own line after group (never last): drop the old one, then write the new one.
    if (ggi >= 0 && ggi < next()) text = `${text.slice(0, text.lastIndexOf('\n', ggi))}${text.slice(text.indexOf('\n', ggi))}`;
    if (def.groupGrowth !== 1) {
      const ge0 = text.indexOf(',', gi0);
      text = `${text.slice(0, ge0)},\n      "groupGrowth": ${def.groupGrowth}${text.slice(ge0)}`;
    }
    const pi = text.indexOf('"power": ', start);
    text = `${text.slice(0, pi)}"power": ${def.power}${text.slice(text.indexOf(',', pi))}`;
    block('stats', stats);
    block('growthPerLevel', growth);
    drop('growthBend');
    const fi = text.indexOf('"growthFactor": {', start);
    if (fi < 0 || fi > next()) {
      const gi = text.indexOf('"growthPerLevel": {', start);
      const ge = text.indexOf('}', gi) + 1;
      text = `${text.slice(0, ge)},\n      "growthFactor": {}${text.slice(ge)}`;
    }
    block('growthFactor', factor);
  }
  clearEnemyCache();
  writeFileSync(path, text);
  process.stdout.write(lines.join('\n') + '\n');
}, 3600000);
