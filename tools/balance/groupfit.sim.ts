// Group corrections from balance reports (npm run balance), with the game's model:
//
//   REPORTS=lv1,lv2,bd1 PART=fit npx vitest run --config tools/balance/vitest.config.ts tools/balance/groupfit.sim.ts
//     Power: each type's factor as it fights in groups. A cell's predicted score is strength.winCurve on the model's
//     log power ratio, less twice each type's share of the quest's power times its log correction; the corrections are
//     fitted (logistic, ridge-regularised toward none) to every battle's score. One-on-one factors miss what area
//     attacks do to a party (and what a party's area attacks do to a crowd). Tempo: each type's share-weighted battle
//     length against the target length for the party's level (8 rounds at level 1 to 15 at 20). Writes
//     out/groupfit.json.
//   PART=apply (MIN_BATTLES=60, MAX_STEP=0.35, TEMPO_SHORT=0.75, TEMPO_LONG=1.33, DAMP=1, MIN_TEMPO_BATTLES=MIN_BATTLES)
//     Folds out/groupfit.json into enemies.json: power times its correction (types seen in enough battles, at most
//     e^MAX_STEP either way), and for types whose fights run too long or too short (tempo above TEMPO_LONG or below
//     TEMPO_SHORT: the lengths in between are left alone), Health divided and attacks multiplied by the same t (at most
//     1.5 either way), which keeps their value (and so their worth and skulls) and brings their fights back to the
//     nearest length allowed. Casters keep the stats of the adventurer they're written as.
import { readFileSync, writeFileSync } from 'node:fs';
import { test } from 'vitest';
import { ENEMIES } from '../../src/data/enemies';
import { GUILD } from '../../src/data/guild';
import { STAT_KEYS, type Stats } from '../../src/data/types';
import { fighterValue, groupDefense, questFighters, referenceParty, referenceSize } from '../../src/game/power';

interface Cell { quest: { mix: Record<string, number>; type?: string }; party: { level: number; size?: number }; ratio: number }
interface Run { score: number; rounds: number }

const OUT = 'tools/balance/out/groupfit.json';
/** The battle length aimed at for a party level: 8 rounds at level 1, 15 at 20 (and on). */
const targetRounds = (L: number) => 8 + (7 * (Math.min(20, L) - 1)) / 19;

test.skipIf(process.env.PART !== 'fit')('fit', () => {
  const names = (process.env.REPORTS ?? 'lv1,lv2,bd1').split(',');
  const { a, b } = GUILD.strength.winCurve;
  const k = GUILD.strength.numbersExponent;
  type Row = { x: number; shares: [string, number][]; runs: Run[]; L: number };
  const rows: Row[] = [];
  for (const n of names) {
    const r = JSON.parse(readFileSync(`tools/balance/out/${n}.json`, 'utf8')) as { summary: Cell[]; runs: Run[][] };
    r.summary.forEach((s, i) => {
      const party = referenceParty(s.party.level, s.party.size ?? referenceSize(s.party.level));
      const q = questFighters({ mix: s.quest.mix, type: s.quest.type as never });
      const def = groupDefense(party);
      const parts = q.map((f) => (f.weight ?? 1) * fighterValue(f, def) ** (2 / k));
      const total = parts.reduce((t, x) => t + x, 0);
      const types = Object.keys(s.quest.mix).filter((t) => s.quest.mix[t] > 0);
      rows.push({ x: Math.log(s.ratio), shares: types.map((t, j) => [t, parts[j] / total]), runs: r.runs[i], L: s.party.level });
    });
  }
  const types = [...new Set(rows.flatMap((r) => r.shares.map(([t]) => t)))].sort();
  const d: Record<string, number> = Object.fromEntries(types.map((t) => [t, 0]));
  const lambda = Number(process.env.LAMBDA ?? 20);
  const sig = (z: number) => 1 / (1 + Math.exp(-z));
  // Gradient descent with a per-type step from the curvature (diagonal Newton).
  for (let it = 0; it < 2000; it++) {
    const g: Record<string, number> = Object.fromEntries(types.map((t) => [t, lambda * d[t]]));
    const h: Record<string, number> = Object.fromEntries(types.map((t) => [t, lambda]));
    for (const r of rows) {
      const shift = r.shares.reduce((s, [t, w]) => s + w * d[t], 0);
      const p = sig(a + b * (r.x - 2 * shift));
      for (const run of r.runs) {
        const e = run.score - p; // d(loglik)/dz
        for (const [t, w] of r.shares) {
          const dz = -2 * b * w;
          g[t] -= e * dz;
          h[t] += p * (1 - p) * dz * dz;
        }
      }
    }
    let move = 0;
    // Damped: types that always appear together (the undead of a Death Host) can't run away with each other.
    for (const t of types) {
      const step = Math.max(-0.05, Math.min(0.05, (0.5 * g[t]) / h[t]));
      d[t] -= step;
      move += Math.abs(step);
    }
    if (move < 1e-6) break;
  }
  const out: Record<string, { power: number; battles: number; tempo: number }> = {};
  for (const t of types) {
    let n = 0, w = 0, tempo = 0;
    for (const r of rows) {
      const sh = r.shares.find(([x]) => x === t)?.[1] ?? 0;
      if (!sh) continue;
      n += r.runs.length * sh;
      for (const run of r.runs) {
        w += sh;
        tempo += sh * (run.rounds / targetRounds(r.L));
      }
    }
    out[t] = { power: Math.exp(d[t]), battles: Math.round(n), tempo: w ? tempo / w : 1 };
  }
  writeFileSync(OUT, JSON.stringify(out, null, 1));
  const lines = types.map((t) => `${t.padEnd(20)} power x${out[t].power.toFixed(2)}  battles ${String(out[t].battles).padStart(5)}  tempo ${out[t].tempo.toFixed(2)}`);
  process.stdout.write(lines.join('\n') + '\n');
});

test.skipIf(process.env.PART !== 'apply')('apply', () => {
  const fit = JSON.parse(readFileSync(OUT, 'utf8')) as Record<string, { power: number; battles: number; tempo: number }>;
  const minBattles = Number(process.env.MIN_BATTLES ?? 60);
  const maxStep = Number(process.env.MAX_STEP ?? 0.35);
  const tempoShort = Number(process.env.TEMPO_SHORT ?? 0.75);
  const tempoLong = Number(process.env.TEMPO_LONG ?? 1.33);
  // DAMP < 1 takes part of each correction (half-steps settle a second round that would otherwise swing back).
  const damp = Number(process.env.DAMP ?? 1);
  const minTempo = Number(process.env.MIN_TEMPO_BATTLES ?? minBattles);
  const path = 'src/data/enemies.json';
  let text = readFileSync(path, 'utf8');
  const lines: string[] = [];
  for (const [id, f] of Object.entries(fit)) {
    const def = ENEMIES[id];
    if (!def) continue;
    const m = f.battles >= minBattles ? Math.exp(Math.max(-maxStep, Math.min(maxStep, damp * Math.log(f.power)))) : 1;
    const power = Math.round(def.power * m * 100) / 100;
    // Casters keep the stats of the adventurer they're written as (factors.sim.ts).
    const caster = !!def.adventurer && ['caster', 'cleric'].includes(def.adventurer.build);
    const t = f.battles < minTempo || caster ? 1 : f.tempo > tempoLong ? Math.min(1.5, f.tempo / tempoLong) : f.tempo < tempoShort ? Math.max(1 / 1.5, f.tempo / tempoShort) : 1;
    const st: Stats = { ...def.stats };
    if (t !== 1) {
      st.health = Math.round(st.health / t / 10) * 10;
      st.pAtk = Math.round((st.pAtk * t) / 5) * 5;
      st.mAtk = Math.round((st.mAtk * t) / 5) * 5;
    }
    if (power === def.power && t === 1) continue;
    const start = text.indexOf(`\n    "${id}": {\n`);
    const end = text.indexOf('\n    }', start);
    let block = text.slice(start, end);
    block = block.replace(/"power": [0-9.]+/, `"power": ${power}`);
    const stats = `"stats": {${STAT_KEYS.filter((k) => st[k] || ['health', 'pAtk', 'defense', 'resist', 'movement', 'vision'].includes(k)).map((k) => `"${k}": ${st[k]}`).join(', ')}}`;
    block = block.replace(/"stats": \{[^}]*\}/, stats);
    text = text.slice(0, start) + block + text.slice(end);
    lines.push(`${id.padEnd(20)} power ${def.power} -> ${power}${t !== 1 ? `, tempo x${t.toFixed(2)}: Health ${def.stats.health} -> ${st.health}, P.Atk ${def.stats.pAtk} -> ${st.pAtk}, M.Atk ${def.stats.mAtk} -> ${st.mAtk}` : ''}`);
  }
  JSON.parse(text);
  writeFileSync(path, text);
  process.stdout.write(lines.join('\n') + '\n');
});
