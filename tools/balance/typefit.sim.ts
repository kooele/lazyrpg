// How dangerous each quest type makes its enemies, from battles fought as each quest type:
//
//   for t in subjugation collect explore assault defense; do
//     npm run balance -- --name ty-$t --plan groups --qtype $t --count 2 --seeds 6; done
//   REPORTS=ty-subjugation,ty-collect,... PART=fit npx vitest run --config tools/balance/vitest.config.ts tools/balance/typefit.sim.ts
//     On top of the game's model (its curve and power, fitted to plain battles first: groupfit.sim.ts), for each quest
//     type: one scale for all (questTypes.threatScale in guild.json), a further one when the quest sends a single enemy
//     (aloneScale), and each enemy type's own (threat in enemies.json), weighted by its share of the quest's power and
//     held toward 1 by a ridge: the one that predicts best the battles it wasn't fitted to (seeds in 3 folds). The same
//     test says what each step is worth: how far a quest's score typically lands from the prediction. Enemies get their
//     own in an Assault and a Defense only (OWN: what holds a post or raids a village well differs a lot), and only if it's
//     10% or more from 1. A Collect makes more of dangerous groups than of weak ones (dangerScale, by the skulls a group
//     would have in a plain fight): only its items pay, so a lost fight costs far more. Left out: a lone enemy that would run in a Subjugation (it gets away, however strong the party: no scale says
//     that). Then the expected party's correction by level (strength.skillGroupCorrection), so that quests as they're
//     posted come out right at every level: groupfit fits it to plain battles, but the board's quests are what's played.
//     Reports of plan levels (posted quests) can be pooled in, and weigh the common groups as the board does. Writes
//     out/typefit.json.
//     KEEP_LEVELS=1 leaves that correction as it is: for refitting one quest type alone.
//   PART=apply ... writes them into guild.json and enemies.json. The scales move the levels groups are fought at, so
//     run both again until they settle.
import { readFileSync, writeFileSync } from 'node:fs';
import { test } from 'vitest';
import { ENEMIES } from '../../src/data/enemies';
import { GUILD } from '../../src/data/guild';
import type { QuestType } from '../../src/data/types';
import { enemyFighter, fighterValue, groupDefense, powerRatio, questSkulls, referenceParty, referenceSize, type Fighter } from '../../src/game/power';
import { LEVELS, between, levelShares, predict, ridgeLogit, type FitRow } from './ridge';

interface Cell { id: string; party: { level: number; size?: number }; quest: { mix: Record<string, number>; type: QuestType } }
interface Row { cell: Cell; x: number; skulls: number; alone: boolean; shares: [string, number][]; scores: number[] }
interface Scales { shared: number; alone: number; own: Record<string, number>; danger?: [number, number][] }

const OUT = 'tools/balance/out/typefit.json';
const { a, b } = GUILD.strength.winCurve;
const k = GUILD.strength.numbersExponent;
const FOLDS = 3;
/** Quest types in which each enemy type has a threat of its own. */
const OWN: ReadonlySet<QuestType> = new Set<QuestType>(['assault', 'defense']);
/** Quest types that make more of dangerous groups (questTypes.dangerScale), and the skulls (in a plain fight) they're given at: 1 up to the first. */
const BY_DANGER: ReadonlySet<QuestType> = new Set<QuestType>(['collect']);
const DANGER = [5, 7.5, 10];
/** The share of each point after the first in a group's danger. */
function dangerShares(skulls: number): [number, number][] {
  const j = DANGER.findIndex((d) => skulls < d);
  if (j === 0) return [];
  if (j < 0) return [[DANGER.length - 2, 1]];
  const s = (skulls - DANGER[j - 1]) / (DANGER[j] - DANGER[j - 1]);
  return [...(j > 1 ? [[j - 2, 1 - s] as [number, number]] : []), [j - 1, s]];
}
const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length);

/** Each enemy's share of a quest's power against the party of a level, and the log power ratio without any quest type's scale. */
function row(cell: Cell, scores: number[]): Row {
  const party = referenceParty(cell.party.level, cell.party.size ?? referenceSize(cell.party.level));
  const foes: [string, Fighter][] = Object.entries(cell.quest.mix).filter(([, c]) => c > 0).map(([t, c]) => [t, { ...enemyFighter(t), weight: c }]);
  const parts = foes.map(([, f]) => (f.weight ?? 1) * fighterValue(f, groupDefense(party)) ** (2 / k));
  const total = parts.reduce((s, v) => s + v, 0);
  return {
    cell, scores, alone: foes.reduce((s, [, f]) => s + (f.weight ?? 1), 0) === 1,
    skulls: questSkulls({ mix: cell.quest.mix }), x: Math.log(powerRatio(party, foes.map(([, f]) => f))), shares: foes.map(([t], j) => [t, parts[j] / total]),
  };
}

test.skipIf(process.env.PART !== 'fit')('fit', () => {
  // The same quest in several reports (more seeds of it) is one row.
  const byId = new Map<string, Row>();
  for (const n of (process.env.REPORTS ?? '').split(',')) {
    const d = JSON.parse(readFileSync(`tools/balance/out/${n}.json`, 'utf8')) as { summary: Cell[]; runs: { score: number }[][] };
    d.summary.forEach((cell, i) => {
      const scores = d.runs[i].map((r) => r.score);
      const same = byId.get(cell.id);
      if (same) same.scores.push(...scores);
      else byId.set(cell.id, row(cell, scores));
    });
  }
  const runs = (r: Row) => r.cell.quest.type === 'subjugation' && r.alone && ['beast', 'human'].includes(ENEMIES[r.shares[0][0]].ai);
  const all = [...byId.values()].filter((r) => !runs(r));
  const scales: Record<string, Scales> = {};
  // The levels' part, in the score's logit: fitted in turn with the types' scales until neither moves.
  let byLevel = LEVELS.map(() => 0);
  const levelPart = (r: Row) => levelShares(r.cell.party.level).reduce((s, [i, v]) => s + byLevel[i] * v, 0);
  const report: string[] = [];
  for (let round = 0; round < 4; round++) {
    report.length = 0;
    const left: FitRow[] = [];
    for (const type of [...new Set(all.map((r) => r.cell.quest.type))]) {
      const rows = all.filter((r) => r.cell.quest.type === type);
      const types = [...new Set(rows.flatMap((r) => r.shares.map(([t]) => t)))].sort();
      // Unknowns: the shared log scale, the lone enemy's, each enemy type's own; a scale of s takes b ln s off the score's logit.
      const fitRow = (r: Row, use: (i: number) => boolean): FitRow => ({
        offset: a + b * r.x + levelPart(r),
        features: [[0, -b], ...(r.alone ? [[1, -b] as [number, number]] : []), ...r.shares.map(([t, s]): [number, number] => [2 + types.indexOf(t), -b * s]),
          ...(BY_DANGER.has(type) ? dangerShares(r.skulls).map(([i, s]): [number, number] => [2 + types.length + i, -b * s]) : [])],
        n: r.scores.filter((_, i) => use(i)).length, sum: r.scores.reduce((s, v, i) => s + (use(i) ? v : 0), 0),
      });
      const HELD = 1e9;
      const fit = (use: (i: number) => boolean, alone: boolean, own: number, danger = true) =>
        ridgeLogit(rows.map((r) => fitRow(r, use)), [0, 0, ...types.map(() => 0), 0, 0], [0, alone ? 1 : HELD, ...types.map(() => own), ...DANGER.slice(1).map(() => (danger ? 1 : HELD))]);
      /** How far held-out battles' average typically is from the prediction, less the battles' own noise, in points of score. */
      const miss = (alone: boolean, own: number, danger = true) => {
        const sq: number[] = [];
        for (let f = 0; f < FOLDS; f++) {
          const w = fit((i) => i % FOLDS !== f, alone, own, danger);
          for (const r of rows) {
            const held = r.scores.filter((_, i) => i % FOLDS === f);
            if (!held.length || r.scores.length < 2) continue;
            const m = mean(r.scores);
            const noise = r.scores.reduce((s, v) => s + (v - m) ** 2, 0) / (r.scores.length - 1) / held.length;
            sq.push((mean(held) - predict(w, fitRow(r, () => true))) ** 2 - noise);
          }
        }
        return 100 * Math.sqrt(Math.max(0, mean(sq)));
      };
      const [one, lone] = [miss(false, HELD, false), miss(true, HELD, false)];
    const byDanger = BY_DANGER.has(type) ? miss(true, HELD) : null;
      const best = [40, 20, 10, 5, 2].map((l) => ({ l, m: miss(true, l) })).reduce((x, y) => (y.m < x.m ? y : x));
      const own = OWN.has(type);
      const w = fit(() => true, true, own ? best.l : HELD);
      const scale = (v: number) => Math.round(Math.exp(v) * 100) / 100;
      scales[type] = { shared: scale(w[0]), alone: scale(w[1]), own: own ? Object.fromEntries(types.map((t, i): [string, number] => [t, scale(w[2 + i])]).filter(([, s]) => Math.abs(Math.log(s)) >= Math.log(1.1))) : {},
        ...(byDanger !== null ? { danger: DANGER.map((d, i): [number, number] => [d, i ? scale(w[1 + types.length + i]) : 1]) } : {}) };
      const list = Object.entries(scales[type].own).sort((x, y) => x[1] - y[1]).map(([t, s]) => `${t} ${s}`);
      for (const r of rows) {
        const f = fitRow(r, () => true);
        const z = (f.offset ?? 0) - levelPart(r) + f.features.reduce((s, [i, v]) => s + w[i] * v, 0);
        left.push({ offset: z, features: levelShares(r.cell.party.level), n: f.n, sum: f.sum });
      }
      report.push(`${type}: ${rows.reduce((s, r) => s + r.scores.length, 0)} battles. Typical miss in score: ${one.toFixed(1)} points with one scale, ${lone.toFixed(1)} with a lone enemy's, ${byDanger !== null ? `${byDanger.toFixed(1)} by danger, ` : ''}${best.m.toFixed(1)} with enemies' own (ridge ${best.l})\n`
        + `  threatScale ${scales[type].shared} (now ${GUILD.questTypes.threatScale[type]}), aloneScale ${scales[type].alone} (now ${GUILD.questTypes.aloneScale[type]})${scales[type].danger ? `, dangerScale ${JSON.stringify(scales[type].danger)}` : ''}${list.length ? `; ${list.join(', ')}` : ''}\n`);
    }
    if (!process.env.KEEP_LEVELS) byLevel = ridgeLogit(left, byLevel, LEVELS.map(() => 4 / (4 * b * b)));
  }
  const now = GUILD.strength.skillGroupCorrection;
  const levels = LEVELS.map((L, i): [number, number] => [L, Math.round(between(now, L) * Math.exp(byLevel[i] / (2 * b)) * 100) / 100]);
  process.stdout.write(`${report.join('')}correction by level ${levels.map(([L, c], i) => `${L}: ${c} (now ${now[i]?.[1]})`).join(', ')}\n`);
  writeFileSync(OUT, JSON.stringify({ scales, levels }, null, 1));
});

test.skipIf(process.env.PART !== 'apply')('apply', () => {
  const { scales: fit, levels } = JSON.parse(readFileSync(OUT, 'utf8')) as { scales: Record<QuestType, Scales>; levels: [number, number][] };
  let guild = readFileSync('src/data/guild.json', 'utf8');
  const write = (name: 'threatScale' | 'aloneScale', now: Record<string, number>) => {
    guild = guild.replace(new RegExp(`"${name}": \\{[^}]*\\}`), `"${name}": { ${Object.entries(now).map(([t, v]) => `"${t}": ${v}`).join(', ')} }`);
  };
  const { threatScale, aloneScale } = GUILD.questTypes;
  write('threatScale', { ...threatScale, ...Object.fromEntries(Object.entries(fit).map(([t, f]) => [t, f.shared])) });
  write('aloneScale', Object.fromEntries(Object.entries({ ...aloneScale, ...Object.fromEntries(Object.entries(fit).map(([t, f]) => [t, f.alone])) }).filter(([, v]) => v !== 1)));
  guild = guild.replace(/"skillGroupCorrection": \[\[.*?\]\]/, `"skillGroupCorrection": [${levels.map(([L, c]) => `[${L}, ${c}]`).join(', ')}]`);
  for (const [type, f] of Object.entries(fit)) if (f.danger) guild = guild.replace(new RegExp(`("dangerScale": \\{[^}]*"${type}": )\\[\\[.*?\\]\\]`), `$1[${f.danger.map(([d, v]) => `[${d}, ${v}]`).join(', ')}]`);
  JSON.parse(guild);
  writeFileSync('src/data/guild.json', guild);
  let text = readFileSync('src/data/enemies.json', 'utf8');
  for (const id of Object.keys(ENEMIES)) {
    const threat = { ...ENEMIES[id].threat };
    for (const [type, f] of Object.entries(fit) as [QuestType, Scales][]) {
      if (f.own[id] === undefined) delete threat[type];
      else threat[type] = f.own[id];
    }
    const start = text.indexOf(`\n    "${id}": {\n`);
    const end = text.indexOf('\n    }', start);
    let block = text.slice(start, end).replace(/, "threat": \{[^}]*\}/, '');
    if (Object.keys(threat).length) block = block.replace(/("power": [0-9.]+)/, `$1, "threat": {${Object.entries(threat).map(([t, v]) => `"${t}": ${v}`).join(', ')}}`);
    text = text.slice(0, start) + block + text.slice(end);
  }
  JSON.parse(text);
  writeFileSync('src/data/enemies.json', text);
});
