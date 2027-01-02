// How dangerous each quest type makes its enemies, from battles fought as each quest type:
//
//   for t in subjugation collect explore assault defense treasure; do
//     npm run balance -- --name ty-$t --plan groups --qtype $t --count 6 --seeds 2; done
//   npm run balance -- --name ty-bounty --plan groups --qtype bounty --count 12 --seeds 2   (bands of humans only)
//   REPORTS=ty-subjugation,ty-collect,... PART=fit npx vitest run --config tools/balance/vitest.config.ts tools/balance/typefit.sim.ts
//     On top of the game's model (its curve and power, fitted to plain battles first: groupfit.sim.ts), a number for each
//     enemy type in each quest type (threat in enemies.json): how dangerous it is there next to a plain fight. In steps:
//       - Each quest type's average (questTypes.threatScale in guild.json), each group weighing as much as the board (or the
//         Hunter's Guild) posts it: what an enemy goes by that has no number of its own there. In an Assault it's how much
//         the enemies' numbers count instead (questTypes.numbersExponent), as they hold posts and are taken a post at a time;
//         in a Defense both, as the raiders come in waves.
//       - Each enemy type's own, by its share of each quest's power, every battle alike, held toward the average by a ridge
//         (the one of RIDGES that predicts quests left out of the fit best). Enemies with under MIN_BATTLES battles there
//         keep the average. A battle counts by the enemy's share of its group's power, so a boss with a crowd around it needs
//         many. The fit lists every enemy that's short in a quest type it can be sent in, with the groups to fight more of
//         (--foes): a pass isn't done while there are any.
//       - The expected party's correction by level (strength.skillGroupCorrection), so that quests as they're posted come out
//         right at every level: groupfit fits it to plain battles, but the board's quests are what's played.
//     It says how far a quest's score typically lands from the prediction, for quests left out of the fit, with the average
//     alone and with enemies' own. Left out: a lone enemy that would run in a Subjugation or a Bounty Hunt, when its
//     group can also send more (it gets away, however strong the party, which says nothing about the others). One that only
//     ever comes alone (a Hydra, an Ancient Dragon) goes by just those battles, which don't count toward the averages. Reports of plan levels (posted quests) can be pooled in. Writes
//     out/typefit.json.
//     KEEP_LEVELS=1 leaves that correction as it is: for refitting one quest type alone.
//   PART=plan REPORTS=... lists the battles that would fill in what's short (out/typeplan.txt: type, count, seeds, groups).
//   PART=apply ... writes them into guild.json and enemies.json. The scales move the levels groups are fought at, so
//     run both again until they settle.
import { readFileSync, writeFileSync } from 'node:fs';
import { test } from 'vitest';
import { ENEMIES, ENEMY_GROUPS, LOCATION_GROUPS } from '../../src/data/enemies';
import { GUILD } from '../../src/data/guild';
import { RANKS, SPECIAL_QUEST_TYPES, type QuestType } from '../../src/data/types';
import { groupMixes, makeQuest } from '../../src/game/board';
import { makeRng } from '../../src/game/character';
import { makeSpecialQuest } from '../../src/game/huntersGuild';
import { enemyFighter, fighterValue, groupDefense, powerRatio, referenceParty, referenceSize, splitUp, type Fighter } from '../../src/game/power';
import { LEVELS, between, levelShares, predict, ridgeLogit, type FitRow } from './ridge';

interface Cell { id: string; party: { level: number; size?: number }; quest: { mix: Record<string, number>; type: QuestType } }
interface Row { cell: Cell; group: string; weight: number; party: Fighter[]; types: string[]; foes: Fighter[]; scores: number[] }
interface Fitted { scale: number; numbers?: number; own: Record<string, number> }

const OUT = 'tools/balance/out/typefit.json';
const { a, b } = GUILD.strength.winCurve;
const k = GUILD.strength.numbersExponent;
const FOLDS = 3;
/** How far apart (standard deviation) two battles of the same quest score, by luck alone: for quests fought only once, which can't show it themselves. */
const LUCK = 0.22;
const RIDGES = [40, 20, 10, 5, 2, 1];
/** (MIN_BATTLES=8 for refitting part of the numbers, with KEEP_SHORT, after enemies' skills changed.) */
const MIN_BATTLES = Number(process.env.MIN_BATTLES ?? 16);
/** Quest types in which the enemies' numbers count for less (whether they have an average as well), and the values tried. */
const BY_NUMBERS: ReadonlyMap<QuestType, { average: boolean }> = new Map<QuestType, { average: boolean }>([['assault', { average: false }], ['defense', { average: true }]]);
const NUMBERS = Array.from({ length: 33 }, (_, i) => Math.round((0.9 + i * 0.03) * 100) / 100);
const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length);

/** The group a quest is of, by its report's id ("orc_warband orcx5... L9", or "L9 assault orc_warband ..." for a posted one). */
const groupOf = (cell: Cell) => cell.id.split(' ').find((t) => ENEMY_GROUPS[t]) ?? '';

/** How often each group is sent on quests of a type: its share of those posted at every rank that posts them (hunts: of the Hunter's Guild's). */
function postedShares(type: QuestType): Map<string, number> {
  const N = 400;
  const special = SPECIAL_QUEST_TYPES.includes(type);
  const ranks = special ? (['S'] as const) : RANKS.filter((rank) => GUILD.questTypes.weights[rank][type] > 0);
  const out = new Map<string, number>();
  for (const rank of ranks) for (let i = 0; i < (special ? 4 * N : N); i++) {
    const rng = makeRng(610_000 + i);
    const { group } = special ? makeSpecialQuest(1, rng, type as 'bounty' | 'treasure') : makeQuest(rank, 1, rng, false, type);
    out.set(group!, (out.get(group!) ?? 0) + 1);
  }
  const total = [...out.values()].reduce((x, y) => x + y, 0);
  return new Map([...out].map(([g, n]) => [g, n / total]));
}

/** The enemy types a quest type can send, with the groups that bring them: any group found at a quest site; in a hunt, those the Hunter's Guild sends. */
function sentIn(type: QuestType): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const add = (group: string, enemies: string[]) => { for (const t of enemies) if (!out.get(t)?.includes(group)) out.set(t, [...(out.get(t) ?? []), group]); };
  if (SPECIAL_QUEST_TYPES.includes(type)) {
    for (let i = 0; i < 4000; i++) {
      const q = makeSpecialQuest(1, makeRng(620_000 + i), type as 'bounty' | 'treasure');
      add(q.group!, Object.keys(q.mix));
    }
  } else for (const g of new Set(Object.values(LOCATION_GROUPS).flatMap((w) => Object.keys(w)))) add(g, ENEMY_GROUPS[g].members.map((m) => m.type));
  return out;
}

function row(cell: Cell, scores: number[]): Row {
  const types = Object.keys(cell.quest.mix).filter((t) => cell.quest.mix[t] > 0);
  return {
    cell, scores, group: groupOf(cell), weight: 1, types, party: referenceParty(cell.party.level, cell.party.size ?? referenceSize(cell.party.level)),
    foes: types.map((t) => ({ ...enemyFighter(t), weight: cell.quest.mix[t] })),
  };
}

/** The log power ratio of a quest with each of its enemy types this dangerous (`ln`: log numbers), as questFighters has it, and each type's share of the quest's power. */
function rate(r: Row, ln: (t: string) => number, numbers?: number): { x: number; shares: number[] } {
  const split = numbers ? splitUp(r.foes, numbers) : 1;
  const foes = r.foes.map((f, i) => ({ ...f, factor: (f.factor ?? 1) * Math.sqrt(Math.exp(ln(r.types[i])) * split) }));
  const def = groupDefense(r.party);
  const parts = foes.map((f) => (f.weight ?? 1) * fighterValue(f, def) ** (2 / k));
  const total = parts.reduce((s, v) => s + v, 0);
  return { x: Math.log(powerRatio(r.party, foes)), shares: parts.map((p) => p / total) };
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
  const runs = (r: Row) => ['subjugation', 'bounty'].includes(r.cell.quest.type) && r.foes.reduce((n, f) => n + (f.weight ?? 1), 0) === 1 && ['beast', 'human'].includes(ENEMIES[r.types[0]].ai);
  const alwaysAlone = (r: Row) => ENEMY_GROUPS[r.group].members.reduce((n, m) => n + m.max, 0) === 1;
  const all = [...byId.values()].filter((r) => !runs(r) || alwaysAlone(r));
  // Each group's battles together count for its share of the quests posted, in all as much as there are battles.
  for (const type of new Set(all.map((r) => r.cell.quest.type))) {
    const rows = all.filter((r) => r.cell.quest.type === type && !runs(r));
    const shares = postedShares(type);
    const battles = (list: Row[]) => list.reduce((n, r) => n + r.scores.length, 0);
    const seen = [...new Set(rows.map((r) => r.group))].reduce((n, g) => n + (shares.get(g) ?? 0), 0);
    for (const x of all) if (x.cell.quest.type === type) x.weight = 0;
    for (const x of rows) x.weight = ((shares.get(x.group) ?? 0) / seen) * (battles(rows) / battles(rows.filter((y) => y.group === x.group)));
  }
  const fits: Record<string, Fitted> = {};
  // The levels' part, in the score's logit: fitted in turn with the types' numbers until neither moves.
  let byLevel = LEVELS.map(() => 0);
  const levelPart = (r: Row) => levelShares(r.cell.party.level).reduce((s, [i, v]) => s + byLevel[i] * v, 0);
  const HELD = 1e9;
  const sum = (xs: number[]) => xs.reduce((x, y) => x + y, 0);
  /** A quest type's average (or how much numbers count), each group weighing as it's posted. */
  const average = (type: QuestType, rows: Row[]): { ln: number; numbers?: number } => {
    const fitRow = (r: Row, numbers?: number): FitRow => ({ offset: a + b * rate(r, () => 0, numbers).x + levelPart(r), features: [[0, -b]], n: r.weight * r.scores.length, sum: r.weight * sum(r.scores) });
    const by = BY_NUMBERS.get(type);
    if (!by) return { ln: ridgeLogit(rows.map((r) => fitRow(r)), [0], [0])[0] };
    const tried = NUMBERS.map((numbers) => {
      const list = rows.map((r) => fitRow(r, numbers));
      const ln = by.average ? ridgeLogit(list, [0], [0])[0] : 0;
      return { ln, numbers, loss: sum(list.map((f) => { const p = predict([ln], f); return -f.sum * Math.log(p) - (f.n - f.sum) * Math.log(1 - p); })) };
    });
    const { ln, numbers } = tried.reduce((x, y) => (y.loss < x.loss ? y : x));
    return { ln, numbers };
  };
  /** How many battles each enemy type has had, each by its share of the quest's power. */
  const battlesOf = (rows: Row[], avg: { ln: number; numbers?: number }): Map<string, number> => {
    const out = new Map<string, number>();
    for (const r of rows) rate(r, () => avg.ln, avg.numbers).shares.forEach((s, i) => out.set(r.types[i], (out.get(r.types[i]) ?? 0) + s * r.scores.length));
    return out;
  };
  /** Each enemy type's own log number next to the average (0 with too few battles), by a few rounds: the shares move with them. */
  const own = (rows: Row[], avg: { ln: number; numbers?: number }, ridge: number): Record<string, number> => {
    const types = [...new Set(rows.flatMap((r) => r.types))].sort();
    let d: Record<string, number> = Object.fromEntries(types.map((t) => [t, 0]));
    const battles = battlesOf(rows, avg);
    for (let i = 0; i < 4; i++) {
      const now = d;
      const w = ridgeLogit(rows.map((r) => {
        const { x, shares } = rate(r, (t) => avg.ln + now[t], avg.numbers);
        return { offset: a + b * x + levelPart(r) + b * sum(shares.map((s, j) => s * now[r.types[j]])), features: r.types.map((t, j): [number, number] => [types.indexOf(t), -b * shares[j]]), n: r.scores.length, sum: sum(r.scores) };
      }), types.map((t) => now[t]), types.map((t) => (battles.get(t)! >= MIN_BATTLES ? ridge : HELD)));
      d = Object.fromEntries(types.map((t, j) => [t, w[j]]));
    }
    return Object.fromEntries(Object.entries(d).filter(([t]) => battles.get(t)! >= MIN_BATTLES));
  };
  const expected = (r: Row, avg: { ln: number; numbers?: number }, d: Record<string, number>) => predict([], { offset: a + b * rate(r, (t) => avg.ln + (d[t] ?? 0), avg.numbers).x + levelPart(r), features: [] });
  /** How far quests left out of the fit typically score from the prediction, less the battles' own noise, in points: as posted, and every battle alike. */
  const miss = (rows: Row[], avg: { ln: number; numbers?: number }, ridge?: number): { posted: number; alike: number } => {
    const out: { w: number; n: number; sq: number }[] = [];
    for (let f = 0; f < FOLDS; f++) {
      const d = ridge === undefined ? {} : own(rows.filter((_, i) => i % FOLDS !== f), avg, ridge);
      rows.forEach((r, i) => {
        if (i % FOLDS !== f) return;
        const m = mean(r.scores);
        const noise = r.scores.length < 2 ? LUCK ** 2 : sum(r.scores.map((v) => (v - m) ** 2)) / (r.scores.length - 1) / r.scores.length;
        out.push({ w: r.weight * r.scores.length, n: r.scores.length, sq: (m - expected(r, avg, d)) ** 2 - noise });
      });
    }
    const by = (f: (x: (typeof out)[number]) => number) => 100 * Math.sqrt(Math.max(0, sum(out.map((x) => f(x) * x.sq)) / sum(out.map(f))));
    return { posted: by((x) => x.w), alike: by((x) => x.n) };
  };
  const report: string[] = [];
  const shorts: string[] = [];
  const types = [...new Set(all.map((r) => r.cell.quest.type))];
  const ridges: Record<string, number> = {};
  for (let round = 0; round < 3; round++) {
    const left: FitRow[] = [];
    for (const type of types) {
      const rows = all.filter((r) => r.cell.quest.type === type);
      const avg = average(type, rows);
      if (round === 0) ridges[type] = RIDGES.map((l) => ({ l, m: miss(rows, avg, l).alike })).reduce((x, y) => (y.m < x.m ? y : x)).l;
      const d = own(rows, avg, ridges[type]);
      const tidy = (v: number) => Math.round(Math.exp(v) * 100) / 100;
      fits[type] = { scale: tidy(avg.ln), ...(avg.numbers ? { numbers: avg.numbers } : {}), own: Object.fromEntries(Object.entries(d).map(([t, v]) => [t, tidy(avg.ln + v)])) };
      for (const r of rows) {
        const p = expected(r, avg, d);
        left.push({ offset: Math.log(p / (1 - p)) - levelPart(r), features: levelShares(r.cell.party.level), n: r.weight * r.scores.length, sum: r.weight * sum(r.scores) });
      }
      if (round < 2) continue;
      const [one, each] = [miss(rows, avg), miss(rows, avg, ridges[type])];
      const list = Object.entries(fits[type].own).sort((x, y) => x[1] - y[1]);
      const battles = battlesOf(rows, avg);
      const short = [...sentIn(type)].filter(([t]) => (battles.get(t) ?? 0) < MIN_BATTLES);
      if (short.length) shorts.push(`${type}: ${short.map(([t]) => `${t} ${(battles.get(t) ?? 0).toFixed(1)}`).join(', ')}: --qtype ${type} --foes ${[...new Set(short.flatMap(([, g]) => g))].join(',')}`);
      report.push(`${type}: ${sum(rows.map((r) => r.scores.length))} battles of ${rows.length} quests. Typical miss in score, quests left out of the fit: ${one.posted.toFixed(1)} points with the average alone, ${each.posted.toFixed(1)} with enemies' own (every battle alike: ${one.alike.toFixed(1)}, ${each.alike.toFixed(1)}; ridge ${ridges[type]})\n`
        + `  ${avg.numbers ? `numbersExponent ${avg.numbers} (now ${GUILD.questTypes.numbersExponent[type]}), ` : ''}average ${fits[type].scale} (now ${GUILD.questTypes.threatScale[type]}); ${list.length} enemies' own: ${list.map(([t, v]) => `${t} ${v}`).join(', ')}\n`);
    }
    if (!process.env.KEEP_LEVELS) byLevel = ridgeLogit(left, byLevel, LEVELS.map(() => 4 / (4 * b * b)));
  }
  const now = GUILD.strength.skillGroupCorrection;
  const levels = LEVELS.map((L, i): [number, number] => [L, Math.round(between(now, L) * Math.exp(byLevel[i] / (2 * b)) * 100) / 100]);
  process.stdout.write(`${report.join('')}correction by level ${levels.map(([L, c], i) => `${L}: ${c} (now ${now[i]?.[1]})`).join(', ')}\n`
    + (shorts.length ? `SHORT of ${MIN_BATTLES} battles, fight more of:\n  ${shorts.join('\n  ')}\n` : `Every enemy has at least ${MIN_BATTLES} battles in every quest type it can be sent in.\n`));
  writeFileSync(OUT, JSON.stringify({ fits, levels }, null, 1));
});

test.skipIf(process.env.PART !== 'plan')('plan', () => {
  // The battles still to fight so every enemy has MIN_BATTLES in every quest type: for the enemy that's shortest, more of the
  // group it's the largest part of, until none is short. Groups that need alike run together: "TYPE COUNT SEEDS GROUPS".
  const rows = (process.env.REPORTS ?? '').split(',').flatMap((n) => {
    const d = JSON.parse(readFileSync(`tools/balance/out/${n}.json`, 'utf8')) as { summary: Cell[]; runs: { score: number }[][] };
    return d.summary.map((cell, i) => row(cell, d.runs[i].map((r) => r.score)));
  });
  const lines: string[] = [];
  for (const type of new Set(rows.map((r) => r.cell.quest.type))) {
    const mine = rows.filter((r) => r.cell.quest.type === type);
    const have = new Map<string, number>();
    const share = new Map<string, { n: number; by: Map<string, number> }>();
    for (const r of mine) {
      const g = share.get(r.group) ?? { n: 0, by: new Map<string, number>() };
      share.set(r.group, g);
      g.n++;
      rate(r, () => 0, GUILD.questTypes.numbersExponent[type]).shares.forEach((v, i) => {
        have.set(r.types[i], (have.get(r.types[i]) ?? 0) + v * r.scores.length);
        g.by.set(r.types[i], (g.by.get(r.types[i]) ?? 0) + v);
      });
    }
    const more = new Map<string, number>();
    for (let k = 0; k < 400; k++) {
      const short = [...sentIn(type).keys()].filter((t) => (have.get(t) ?? 0) < MIN_BATTLES + 0.5).sort((x, y) => (have.get(x) ?? 0) - (have.get(y) ?? 0));
      const best = short.flatMap((t) => [...share].filter(([, g]) => g.by.has(t)).map(([id, g]) => ({ id, g, t, v: g.by.get(t)! / g.n })).sort((x, y) => y.v - x.v).slice(0, 1))[0];
      if (!best) break;
      const n = Math.ceil((MIN_BATTLES + 0.5 - (have.get(best.t) ?? 0)) / best.v);
      more.set(best.id, (more.get(best.id) ?? 0) + n);
      for (const [t, v] of best.g.by) have.set(t, (have.get(t) ?? 0) + (n * v) / best.g.n);
    }
    const jobs = new Map<string, string[]>();
    for (const [id, n] of more) {
      const cells = Math.min(24, Math.max(1, groupMixes(id).length), Math.ceil(n / 2));
      const seeds = 2 ** Math.ceil(Math.log2(Math.max(1, n / cells)));
      const key = `${type} ${cells} ${seeds}`;
      jobs.set(key, [...(jobs.get(key) ?? []), id]);
    }
    for (const [key, ids] of jobs) lines.push(`${key} ${ids.join(',')}`);
  }
  writeFileSync('tools/balance/out/typeplan.txt', lines.join('\n') + '\n');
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
  let text = readFileSync('src/data/enemies.json', 'utf8');
  for (const id of Object.keys(ENEMIES)) {
    const threat = { ...ENEMIES[id].threat };
    for (const [type, f] of Object.entries(fits) as [QuestType, Fitted][]) {
      // (KEEP_SHORT: one not measured enough yet keeps the number it had, till the battles that fill it in are fought.)
      if (f.own[id] === undefined) { if (!process.env.KEEP_SHORT) delete threat[type]; }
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
