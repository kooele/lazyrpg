// How dangerous each quest type makes its enemies, from battles fought as each quest type:
//
//   for t in subjugation collect explore assault defense treasure; do
//     npm run balance -- --name ty-$t --plan groups --qtype $t --count 2 --seeds 3; done
//   npm run balance -- --name ty-bounty --plan groups --qtype bounty --count 5 --seeds 3   (bands of humans only)
//   REPORTS=ty-subjugation,ty-collect,... PART=fit npx vitest run --config tools/balance/vitest.config.ts tools/balance/typefit.sim.ts
//     On top of the game's model (its curve and power, fitted to plain battles first: groupfit.sim.ts), ONE number for each
//     quest type. For most it's how dangerous the enemies are there (questTypes.threatScale in guild.json); in an Assault,
//     how much their numbers count (questTypes.numbersExponent), as they hold posts and are taken a post at a time
//     (BY_NUMBERS). It says how far a quest's score typically lands from the prediction in battles it wasn't fitted to (seeds
//     in 3 folds), and how far with a number for each enemy type on top (held toward 1 by a ridge), to see what a quest type
//     still misses. Left out: a lone enemy that would run in a Subjugation or a
//     Bounty Hunt (it gets away, however strong the party: no scale says that). Then the expected party's correction by level
//     (strength.skillGroupCorrection), so that quests as they're posted come out right at every level: groupfit fits it to
//     plain battles, but the board's quests are what's played. Reports of plan levels (posted quests) can be pooled in, and
//     weigh the common groups as the board does. Writes out/typefit.json.
//     KEEP_LEVELS=1 leaves that correction as it is: for refitting one quest type alone.
//   PART=apply ... writes them into guild.json. The scales move the levels groups are fought at, so
//     run both again until they settle.
import { readFileSync, writeFileSync } from 'node:fs';
import { test } from 'vitest';
import { ENEMIES } from '../../src/data/enemies';
import { GUILD } from '../../src/data/guild';
import type { QuestType } from '../../src/data/types';
import { fighterValue, groupDefense, powerRatio, questFighters, referenceParty, referenceSize, splitUp } from '../../src/game/power';
import { LEVELS, between, levelShares, predict, ridgeLogit, type FitRow } from './ridge';

interface Cell { id: string; party: { level: number; size?: number }; quest: { mix: Record<string, number>; type: QuestType } }
interface Row { cell: Cell; x: (numbers?: number) => number; alone: boolean; shares: [string, number][]; scores: number[] }
interface Fitted { scale: number; numbers?: number }

const OUT = 'tools/balance/out/typefit.json';
const { a, b } = GUILD.strength.winCurve;
const k = GUILD.strength.numbersExponent;
const FOLDS = 3;
/** Quest types whose number is how much the enemies' numbers count, and the values tried. */
const BY_NUMBERS: ReadonlySet<QuestType> = new Set<QuestType>(['assault']);
const NUMBERS = Array.from({ length: 33 }, (_, i) => Math.round((0.9 + i * 0.03) * 100) / 100);
const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length);

/** Each enemy type's share of a quest's power against the party of a level, and the log power ratio as a plain fight (or with numbers counting by this much). */
function row(cell: Cell, scores: number[]): Row {
  const party = referenceParty(cell.party.level, cell.party.size ?? referenceSize(cell.party.level));
  const types = Object.keys(cell.quest.mix).filter((t) => cell.quest.mix[t] > 0);
  const foes = questFighters({ mix: cell.quest.mix }); // as a plain fight: one each of `types`
  const def = groupDefense(party);
  const parts = foes.map((f) => (f.weight ?? 1) * fighterValue(f, def) ** (2 / k));
  const total = parts.reduce((s, v) => s + v, 0);
  const plain = Math.log(powerRatio(party, foes));
  return {
    cell, scores, alone: foes.reduce((s, f) => s + (f.weight ?? 1), 0) === 1,
    x: (numbers) => plain - (numbers ? Math.log(splitUp(foes, numbers)) : 0), shares: types.map((t, j) => [t, parts[j] / total]),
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
  const runs = (r: Row) => ['subjugation', 'bounty'].includes(r.cell.quest.type) && r.alone && ['beast', 'human'].includes(ENEMIES[r.shares[0][0]].ai);
  const all = [...byId.values()].filter((r) => !runs(r));
  const fits: Record<string, Fitted> = {};
  // The levels' part, in the score's logit: fitted in turn with the types' numbers until neither moves.
  let byLevel = LEVELS.map(() => 0);
  const levelPart = (r: Row) => levelShares(r.cell.party.level).reduce((s, [i, v]) => s + byLevel[i] * v, 0);
  const report: string[] = [];
  for (let round = 0; round < 4; round++) {
    report.length = 0;
    const left: FitRow[] = [];
    for (const type of [...new Set(all.map((r) => r.cell.quest.type))]) {
      const rows = all.filter((r) => r.cell.quest.type === type);
      const types = [...new Set(rows.flatMap((r) => r.shares.map(([t]) => t)))].sort();
      // Unknowns: the quest type's log scale, each enemy type's own; a scale of s takes b ln s off the score's logit.
      const fitRow = (r: Row, use: (i: number) => boolean, numbers?: number): FitRow => ({
        offset: a + b * r.x(numbers) + levelPart(r),
        features: [[0, -b], ...r.shares.map(([t, s]): [number, number] => [1 + types.indexOf(t), -b * s])],
        n: r.scores.filter((_, i) => use(i)).length, sum: r.scores.reduce((s, v, i) => s + (use(i) ? v : 0), 0),
      });
      const HELD = 1e9;
      const zero = [0, ...types.map(() => 0)];
      /** The quest type's one number (and with `own`, each enemy type's on top), from the battles `use` lets in. */
      const fit = (use: (i: number) => boolean, own = HELD): { w: number[]; numbers?: number } => {
        if (!BY_NUMBERS.has(type)) return { w: ridgeLogit(rows.map((r) => fitRow(r, use)), zero, [0, ...types.map(() => own)]) };
        const loss = (e: number) => rows.reduce((s, r) => { const f = fitRow(r, use, e); const p = predict(zero, f); return s - f.sum * Math.log(p) - (f.n - f.sum) * Math.log(1 - p); }, 0);
        const numbers = NUMBERS.map((e) => ({ e, l: loss(e) })).reduce((x, y) => (y.l < x.l ? y : x)).e;
        return { w: own < HELD ? ridgeLogit(rows.map((r) => fitRow(r, use, numbers)), zero, [HELD, ...types.map(() => own)]) : zero, numbers };
      };
      /** How far held-out battles' average typically is from the prediction, less the battles' own noise, in points of score. */
      const miss = (own?: number) => {
        const sq: number[] = [];
        for (let f = 0; f < FOLDS; f++) {
          const { w, numbers } = fit((i) => i % FOLDS !== f, own);
          for (const r of rows) {
            const held = r.scores.filter((_, i) => i % FOLDS === f);
            if (!held.length || r.scores.length < 2) continue;
            const m = mean(r.scores);
            const noise = r.scores.reduce((s, v) => s + (v - m) ** 2, 0) / (r.scores.length - 1) / held.length;
            sq.push((mean(held) - predict(w, fitRow(r, () => true, numbers))) ** 2 - noise);
          }
        }
        return 100 * Math.sqrt(Math.max(0, mean(sq)));
      };
      const { w, numbers } = fit(() => true);
      const scale = Math.round(Math.exp(w[0]) * 100) / 100;
      fits[type] = { scale, ...(numbers ? { numbers } : {}) };
      for (const r of rows) {
        const f = fitRow(r, () => true, numbers);
        left.push({ offset: (f.offset ?? 0) - levelPart(r) + f.features.reduce((s, [i, v]) => s + w[i] * v, 0), features: levelShares(r.cell.party.level), n: f.n, sum: f.sum });
      }
      if (round < 3) continue;
      const own = [40, 20, 10, 5, 2].map((l) => ({ l, m: miss(l) })).reduce((x, y) => (y.m < x.m ? y : x));
      report.push(`${type}: ${rows.reduce((s, r) => s + r.scores.length, 0)} battles, ${(100 * mean(rows.map((r) => mean(r.scores)))).toFixed(0)}% scored. Typical miss in score: ${miss().toFixed(1)} points (${own.m.toFixed(1)} with a number for each enemy type as well, ridge ${own.l})\n`
        + (numbers ? `  numbersExponent ${numbers} (now ${GUILD.questTypes.numbersExponent[type]})\n` : `  threatScale ${scale} (now ${GUILD.questTypes.threatScale[type]})\n`));
    }
    if (!process.env.KEEP_LEVELS) byLevel = ridgeLogit(left, byLevel, LEVELS.map(() => 4 / (4 * b * b)));
  }
  const now = GUILD.strength.skillGroupCorrection;
  const levels = LEVELS.map((L, i): [number, number] => [L, Math.round(between(now, L) * Math.exp(byLevel[i] / (2 * b)) * 100) / 100]);
  process.stdout.write(`${report.join('')}correction by level ${levels.map(([L, c], i) => `${L}: ${c} (now ${now[i]?.[1]})`).join(', ')}\n`);
  writeFileSync(OUT, JSON.stringify({ fits, levels }, null, 1));
});

test.skipIf(process.env.PART !== 'apply')('apply', () => {
  const { fits, levels } = JSON.parse(readFileSync(OUT, 'utf8')) as { fits: Record<QuestType, Fitted>; levels: [number, number][] };
  let guild = readFileSync('src/data/guild.json', 'utf8');
  const write = (name: 'threatScale' | 'numbersExponent', now: Record<string, number>) => {
    guild = guild.replace(new RegExp(`"${name}": \\{[^}]*\\}`), `"${name}": { ${Object.entries(now).map(([t, v]) => `"${t}": ${v}`).join(', ')} }`);
  };
  write('threatScale', { ...GUILD.questTypes.threatScale, ...Object.fromEntries(Object.entries(fits).map(([t, f]) => [t, f.scale])) });
  write('numbersExponent', { ...GUILD.questTypes.numbersExponent, ...Object.fromEntries(Object.entries(fits).filter(([, f]) => f.numbers).map(([t, f]) => [t, f.numbers!])) });
  guild = guild.replace(/"skillGroupCorrection": \[\[.*?\]\]/, `"skillGroupCorrection": [${levels.map(([L, c]) => `[${L}, ${c}]`).join(', ')}]`);
  JSON.parse(guild);
  writeFileSync('src/data/guild.json', guild);
});
