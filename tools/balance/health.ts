// How a balance pass makes an enemy type stronger or weaker: by its Health alone, within the range tools/balance/design.json
// gives it. Its Armor and Resist are set there by what it is, and its attacks only move with fight lengths (groupfit.sim.ts).
// When the Health it takes is out of range, its Health stops at the limit and its Armor makes up for the rest (from 0 to
// 600), then, if that isn't enough, its attacks; either way it's listed for someone to look at.
import { readFileSync, writeFileSync } from 'node:fs';
import { ENEMIES } from '../../src/data/enemies';
import { STAT_KEYS, type EnemyDef, type Stats } from '../../src/data/types';

export interface EnemyDesign { armor: number; resist: number; health: [number, number]; quest?: [count: number, level: number]; why: string }
export const DESIGN = (JSON.parse(readFileSync('tools/balance/design.json', 'utf8')) as { enemies: Record<string, EnemyDesign> }).enemies;
export const MAX_ARMOR = 600;
const PATH = 'src/data/enemies.json';

/** The value of `x` in [lo, hi] at which `f` (rising) reaches `want`, in even steps of the log (or of x itself); the nearer end if it never does. */
function bisect(lo: number, hi: number, f: (x: number) => number, want: number): number {
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2;
    if (f(m) < want) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}

/**
 * `s` with the Health at which `strength` (rising with Health, Armor and attacks) is `want`, its Armor and Resist as
 * designed. `note`: what had to give besides, if its Health would have left its range.
 */
export function solveHealth(id: string, s: Stats, strength: (s: Stats) => number, want: number): { stats: Stats; note?: string } {
  const d = DESIGN[id];
  const [min, max] = d.health;
  const base: Stats = { ...s, defense: d.armor, resist: d.resist };
  const at = (health: number, defense = d.armor, m = 1): Stats => ({ ...base, health, defense, pAtk: base.pAtk * m, mAtk: base.mAtk * m });
  const free = Math.exp(bisect(Math.log(10), Math.log(100_000), (x) => strength(at(Math.exp(x))), want));
  const health = Math.round(Math.min(max, Math.max(min, free)) / 10) * 10;
  if (Math.abs(health - free) <= 10) return { stats: at(health) };
  const armor = Math.round(bisect(0, MAX_ARMOR, (x) => strength(at(health, x)), want) / 5) * 5;
  const left = strength(at(health, armor)) / want;
  const why = `Health ${Math.round(free / 10) * 10} at Armor ${d.armor} is out of its range (${min} to ${max})`;
  if (armor > 0 && armor < MAX_ARMOR) return { stats: at(health, armor), note: `${why}: Health ${health}, Armor ${d.armor} -> ${armor}` };
  const m = Math.exp(bisect(Math.log(0.2), Math.log(5), (x) => strength(at(health, armor, Math.exp(x))), want));
  const st = at(health, armor, m);
  return { stats: { ...st, pAtk: Math.round(st.pAtk / 5) * 5, mAtk: Math.round(st.mAtk / 5) * 5 }, note: `${why}: Health ${health}, Armor ${d.armor} -> ${armor} leaves it at ${left.toFixed(2)} of its strength, attacks x${m.toFixed(2)}` };
}

/** Write each type's power and stats (and the level and worth that go with them) into enemies.json. Returns a line a change. */
export function writeEnemies(next: Record<string, { power?: number; stats: Stats; level?: number; worth?: number }>): string[] {
  let text = readFileSync(PATH, 'utf8');
  const lines: string[] = [];
  for (const [id, n] of Object.entries(next)) {
    const d: EnemyDef = ENEMIES[id];
    const start = text.indexOf(`\n    "${id}": {\n`);
    if (start < 0) throw new Error(`no block for ${id}`);
    const end = text.indexOf('\n    }', start);
    const power = n.power ?? d.power;
    const stats = `"stats": {${STAT_KEYS.filter((k) => n.stats[k] || ['health', 'pAtk', 'defense', 'resist', 'movement', 'vision'].includes(k)).map((k) => `"${k}": ${n.stats[k]}`).join(', ')}}`;
    const block = text.slice(start, end).replace(/"power": [0-9.]+/, `"power": ${power}`).replace(/"stats": \{[^}]*\}/, stats)
      .replace(/"level": \d+/, `"level": ${n.level ?? d.level}`).replace(/"worth": [0-9.]+/, `"worth": ${n.worth ?? d.worth}`);
    text = text.slice(0, start) + block + text.slice(end);
    const was = (k: keyof Stats, name: string) => (d.stats[k] === n.stats[k] ? '' : `, ${name} ${d.stats[k]} -> ${n.stats[k]}`);
    const line = `${power === d.power ? '' : `, power ${d.power} -> ${power}`}${was('health', 'Health')}${was('defense', 'Armor')}${was('resist', 'Resist')}${was('pAtk', 'P.Atk')}${was('mAtk', 'M.Atk')}${n.level === undefined || n.level === d.level ? '' : `, level ${d.level} -> ${n.level}`}`;
    if (line) lines.push(id.padEnd(20) + line.slice(1));
  }
  JSON.parse(text);
  writeFileSync(PATH, text);
  return lines;
}

/** The types whose Health had to stop at a limit, for a look: kept in out/armor-notes.json, and printed. */
export function report(notes: Record<string, string>): string {
  writeFileSync('tools/balance/out/armor-notes.json', JSON.stringify(notes, null, 1));
  const list = Object.entries(notes);
  return list.length ? `\nFOR A LOOK (Health out of range):\n${list.map(([id, n]) => `  ${id}: ${n}`).join('\n')}\n` : '\nEvery Health is in its range.\n';
}
