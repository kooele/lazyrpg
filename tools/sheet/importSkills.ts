// Reads the design sheet's Skill Data tab (as CSV) back into skills.json: only the editable columns, only cells that
// differ from the game's data. The JSON stays the source; this applies sheet edits to it in place.
import equipmentJson from '../../src/data/equipment.json';
import { parseContent } from '../../src/data/content';
import type { SkillDef } from '../../src/data/types';
import { appendElementText, inline, removeElement, setMember } from './jsonEdit';
import { r2 } from './skillData';

/** Rows of cells from CSV text (quoted cells may hold commas, quotes and line breaks). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') cell += text[i++];
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') (row.push(cell), (cell = ''));
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell || row.length) (row.push(cell), rows.push(row));
  return rows;
}

type Raw = Record<string, any>;
type Value = string | number;

const num = (cell: string): number | undefined => (/^-?\d+(\.\d+)?$/.test(cell) ? Number(cell) : undefined);
const leadingNum = (cell: string): number | undefined => {
  const m = /^(-?\d+(?:\.\d+)?)(\s*\(.*\))?$/.exec(cell);
  return m ? Number(m[1]) : undefined;
};
/** JSON with object keys sorted, so key order doesn't count as a change. */
const sorted = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(sorted) : v !== null && typeof v === 'object' ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, sorted(x)])) : v;
const same = (a: unknown, b: unknown) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
const round = (v: number) => Math.round(v * 10000) / 10000;

/** An editable column that can change between ranks. */
interface RankField {
  col: string;
  /** The cell's value, or undefined if it isn't one this column can set (blank, or generated text such as "Weapon"). */
  read(cell: string, s: SkillDef): Value | undefined;
  /** The skill's value as the sheet shows it. */
  current(s: SkillDef): Value | undefined;
  /** Puts the value into a raw skill (or rank) object; `base` is the raw skill at the rank before. */
  write(target: Raw, v: Value, s: SkillDef, base: Raw): void;
}

const singleHit = (s: SkillDef) => s.hits?.length === 1 && s.target !== 'passive';
const hitField = (col: string, k: 'pAtk' | 'mAtk'): RankField => ({
  col,
  read: (cell, s) => (singleHit(s) ? num(cell) : undefined),
  current: (s) => (singleHit(s) ? r2((s.hits![0][k] ?? 0) * 100) : undefined),
  write: (t, v, _s, base) => {
    const hit: Raw = { ...((t.hits ?? base.hits)?.[0] ?? {}) };
    if (v === 0) delete hit[k];
    else hit[k] = round((v as number) / 100);
    t.hits = [hit];
  },
});
const plain = (col: string, key: string, read: (cell: string) => Value | undefined, current: (s: SkillDef) => Value | undefined): RankField =>
  ({ col, read: (cell) => read(cell), current, write: (t, v) => (t[key] = v) });

const RANK_FIELDS: RankField[] = [
  plain('Effect', 'description', (c) => c || undefined, (s) => s.description),
  plain('Range', 'range', num, (s) => s.range),
  plain('Min Range', 'minRange', num, (s) => s.minRange),
  plain('AP Cost', 'ap', (c) => (['0', '1', '2', '3'].includes(c) ? Number(c) : undefined), (s) => s.ap),
  plain('Mana Cost', 'mana', num, (s) => (s.allMana ? undefined : s.mana)),
  plain('Cooldown', 'cooldown', leadingNum, (s) => s.cooldown),
  { col: 'Knockback', read: (c) => leadingNum(c), current: (s) => s.push ?? s.knockback ?? 0, write: (t, v, s) => (t[s.push !== undefined ? 'push' : 'knockback'] = v) },
  hitField('P.Atk %', 'pAtk'),
  hitField('M.Atk %', 'mAtk'),
];
const RANK_KEYS = ['description', 'range', 'minRange', 'ap', 'mana', 'cooldown', 'knockback', 'push', 'hits'];

export interface ImportResult { text: string; changes: string[]; warnings: string[] }

/** Applies the Skill Data CSV to skills.json's text. Throws if the result doesn't load (nothing should be written then). */
export function importSkillData(csv: string, jsonText: string): ImportResult {
  const changes: string[] = [];
  const warnings: string[] = [];
  const data = JSON.parse(jsonText) as Raw;
  const content = parseContent(data, equipmentJson);
  const rows = parseCsv(csv);
  const headerAt = rows.findIndex((r) => r[0]?.trim() === 'Skill ID');
  if (headerAt < 0) throw new Error('No header row starting with "Skill ID" (is this the Skill Data tab?)');
  const colIdx = new Map(rows[headerAt].map((h, i) => [h.trim(), i]));
  const need = ['Skill ID', 'Tree', 'Class', 'Rank', ...RANK_FIELDS.map((f) => f.col)];
  for (const c of need) if (!colIdx.has(c)) throw new Error(`The Skill Data tab has no "${c}" column`);
  const cell = (r: string[], col: string) => (colIdx.has(col) ? (r[colIdx.get(col)!] ?? '').trim() : '');

  // Rows by skill id: rank 1 first, then its rank rows.
  const groups = new Map<string, { rank: number; row: string[] }[]>();
  for (const r of rows.slice(headerAt + 1)) {
    const id = cell(r, 'Skill ID');
    if (!id) continue;
    const rankCell = cell(r, 'Rank');
    const rank = rankCell ? num(rankCell) : 1;
    if (!rank || !Number.isInteger(rank) || rank < 1) {
      warnings.push(`${id}: Rank "${rankCell}" isn't a whole number; row skipped`);
      continue;
    }
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id)!.push({ rank, row: r });
  }

  let text = jsonText;
  const treeOf = new Map<string, string>();
  for (const t of content.skillTrees) for (const id of t.skills) treeOf.set(id, t.id);
  // The weapon trees' skills: ranks and levels like the others, but which weapons teach them is set in skills.json.
  const byWeapon = new Set(Object.values(content.weaponTrees).flatMap((t) => t.skills));

  // Pass 1: names first, so Requires and Upgrade Of can use new names.
  const names = new Map<string, string>(Object.values(content.skills).map((s) => [s.id, s.name]));
  for (const [id, g] of groups) {
    const r1 = g.find((x) => x.rank === 1);
    const name = r1 && cell(r1.row, 'Skill');
    if (content.skills[id] && name && name !== content.skills[id].name) names.set(id, name);
  }
  const byName = new Map<string, string>();
  for (const id of treeOf.keys()) byName.set(names.get(id)!.toLowerCase(), id);
  const resolve = (ref: string): string | undefined => (treeOf.has(ref) ? ref : byName.get(ref.toLowerCase()));

  const set = (id: string, key: string, value: unknown, label = key) => {
    const before = data.skills[id][key];
    if (same(before, value)) return;
    text = setMember(text, ['skills', id], key, value);
    if (value === undefined) delete data.skills[id][key];
    else data.skills[id][key] = value;
    changes.push(`${id}: ${label} ${before === undefined ? '(none)' : inline(before)} → ${value === undefined ? '(none)' : inline(value)}`);
  };

  for (const [id, g] of groups) {
    const s = content.skills[id];
    if (!s) {
      warnings.push(`${id}: not a skill in skills.json (add new skills there first); its rows were skipped`);
      continue;
    }
    if (!data.skills[id] || data.skills[id].modes) {
      warnings.push(`${id}: a weapon's moded attack; edit its modes' rows instead`);
      continue;
    }
    const r1 = g.find((x) => x.rank === 1);
    if (!r1) {
      warnings.push(`${id}: no rank 1 row; skipped`);
      continue;
    }
    if (g.filter((x) => x.rank === 1).length > 1) warnings.push(`${id}: more than one rank 1 row; using the first`);
    const isTree = treeOf.has(id) || byWeapon.has(id);
    const raw = data.skills[id] as Raw;

    // ---- rank 1 and the ranks after it ----
    const rankRows = g.filter((x) => x.rank > 1).sort((a, b) => a.rank - b.rank);
    if (rankRows.length && !isTree) warnings.push(`${id}: only skill-tree skills have ranks; its rank rows were skipped`);
    const ranks = isTree ? rankRows : [];
    ranks.forEach((x, i) => {
      if (x.rank !== i + 2) throw new Error(`${id}: rank rows must go 2, 3, 4... (found rank ${x.rank} where rank ${i + 2} should be)`);
    });
    const defAt = (n: number) => (n === 1 ? s : s.higherRanks?.[n - 2]);
    // Each field's value at each rank: the cell if it can be read, the rank before if blank, else the game's value.
    const values: Map<string, Value | undefined>[] = [];
    [r1, ...ranks].forEach((x, i) => {
      const def = defAt(i + 1) ?? defAt(i) ?? s;
      const m = new Map<string, Value | undefined>();
      for (const f of RANK_FIELDS) {
        const c = cell(x.row, f.col);
        const v = f.read(c, def);
        m.set(f.col, v !== undefined ? v : !c && i > 0 ? values[i - 1].get(f.col) : f.current(defAt(i + 1) ?? def));
      }
      values.push(m);
    });
    // Rank 1: straight into the skill.
    const rank1: Raw = {};
    for (const f of RANK_FIELDS) {
      const v = values[0].get(f.col);
      if (v !== undefined && !same(v, f.current(s))) f.write(rank1, v, s, raw);
    }
    for (const [k, v] of Object.entries(rank1)) set(id, k, v);
    // Ranks 2+: what changes from the rank before, keeping what only the JSON can say.
    if (isTree) {
      const oldRanks: Raw[] = raw.ranks ?? [];
      let base: Raw = { ...raw };
      const newRanks = ranks.map((_, i) => {
        const n = i + 2;
        const old = oldRanks[i] ?? {};
        const patch: Raw = Object.fromEntries(Object.entries(old).filter(([k]) => !RANK_KEYS.includes(k) || (k === 'hits' && !singleHit(defAt(n) ?? s))));
        const prevVals = values[i];
        // A rank's own hit (its Defense part, say) is the start for P.Atk % / M.Atk % edits.
        const hitBase = old.hits ? { ...base, hits: old.hits } : base;
        for (const f of RANK_FIELDS) {
          const v = values[i + 1].get(f.col);
          if (v !== undefined && !same(v, prevVals.get(f.col))) f.write(patch, v, defAt(n) ?? s, hitBase);
        }
        base = { ...base, ...patch };
        return patch;
      });
      for (const [i, p] of oldRanks.slice(newRanks.length).entries()) {
        const extra = Object.keys(p).filter((k) => !RANK_KEYS.includes(k));
        if (extra.length) warnings.push(`${id}: rank ${newRanks.length + i + 2} was removed, with JSON-only changes (${extra.join(', ')})`);
      }
      newRanks.forEach((p, i) => {
        if (!Object.keys(p).length) warnings.push(`${id}: rank ${i + 2} changes nothing from rank ${i + 1}`);
      });
      set(id, 'ranks', newRanks.length ? newRanks : undefined);
    }

    // ---- rank 1 only: name, and the tree columns ----
    const name = cell(r1.row, 'Skill');
    if (name) set(id, 'name', name);
    if (!isTree) continue;
    const level = num(cell(r1.row, 'Level Unlock'));
    if (level !== undefined && level !== s.level) set(id, 'level', level);
    if (byWeapon.has(id)) continue;
    const req: Raw = {};
    for (const part of cell(r1.row, 'Requires').split(',').map((x) => x.trim()).filter(Boolean)) {
      const m = /^(.*?)(?:\s+(\d+|max))?$/i.exec(part)!;
      const other = resolve(m[1]) ?? resolve(part);
      if (!other) throw new Error(`${id}: Requires "${part}" isn't a skill-tree skill (use its name, or its id)`);
      req[other] = other === resolve(part) || !m[2] ? 1 : /max/i.test(m[2]) ? 'max' : Number(m[2]);
    }
    set(id, 'requires', Object.keys(req).length ? req : undefined);
    const up = cell(r1.row, 'Upgrade Of');
    const upId = up ? resolve(up) : undefined;
    if (up && !upId) throw new Error(`${id}: Upgrade Of "${up}" isn't a skill-tree skill`);
    set(id, 'upgradeOf', upId);
    set(id, 'choice', cell(r1.row, 'Choice') || undefined);

    // Tree: move the skill (a tree name not in the game makes a new tree in the row's Class).
    const treeName = cell(r1.row, 'Tree');
    const from = data.skillTrees.findIndex((t: Raw) => t.id === treeOf.get(id));
    let to = data.skillTrees.findIndex((t: Raw) => t.name.toLowerCase() === treeName.toLowerCase());
    if (treeName && to !== from) {
      if (to < 0) {
        const cls = cell(r1.row, 'Class');
        const tab = data.skillTabs.find((t: Raw) => t.name.toLowerCase() === cls.toLowerCase());
        if (!tab) throw new Error(`${id}: new tree "${treeName}" needs a Class that is a skill tab (${data.skillTabs.map((t: Raw) => t.name).join(', ')})`);
        const treeId = treeName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
        text = appendElementText(text, ['skillTrees'], inline({ id: treeId, name: treeName, tab: tab.id, skills: [] }));
        data.skillTrees.push({ id: treeId, name: treeName, tab: tab.id, skills: [] });
        to = data.skillTrees.length - 1;
        changes.push(`new tree: ${treeName} (${tab.name})`);
      }
      const fromList: string[] = data.skillTrees[from].skills;
      text = removeElement(text, ['skillTrees', from, 'skills'], fromList.indexOf(id));
      fromList.splice(fromList.indexOf(id), 1);
      text = appendElementText(text, ['skillTrees', to, 'skills'], JSON.stringify(id));
      data.skillTrees[to].skills.push(id);
      treeOf.set(id, data.skillTrees[to].id);
      changes.push(`${id}: tree ${data.skillTrees[from].name} → ${data.skillTrees[to].name}`);
    }
  }

  // Trees the import emptied go away.
  for (let i = data.skillTrees.length - 1; i >= 0; i--) {
    if (data.skillTrees[i].skills.length) continue;
    changes.push(`tree removed (no skills left): ${data.skillTrees[i].name}`);
    text = removeElement(text, ['skillTrees'], i);
    data.skillTrees.splice(i, 1);
  }
  const missing = [...treeOf.keys()].filter((id) => !groups.has(id));
  if (missing.length) warnings.push(`Not in the sheet (left as they are): ${missing.join(', ')}`);

  // The result must load like the game loads it.
  parseContent(JSON.parse(text), equipmentJson);
  return { text, changes, warnings };
}
