// The design sheet's Skill Data tab, read back into skills.json (tools/sheet/importSkills.ts).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import equipmentJson from '../src/data/equipment.json';
import { parseContent } from '../src/data/content';
import { importSkillData, parseCsv } from '../tools/sheet/importSkills';
import { find, setMember } from '../tools/sheet/jsonEdit';
import { skillDataRows } from '../tools/sheet/skillData';

const JSON_TEXT = readFileSync('src/data/skills.json', 'utf8');
const load = (text: string) => parseContent(JSON.parse(text), equipmentJson);
const toCsv = (rows: unknown[][]) => rows.map((r) => r.map((c) => (/[",\n]/.test(String(c ?? '')) ? `"${String(c).replace(/"/g, '""')}"` : String(c ?? ''))).join(',')).join('\n');

/** The exported tab, with some cells changed: edit(rows, col) gets each row and a column-index lookup. */
function sheet(edit?: (rows: string[][], col: (name: string) => number) => void, from = JSON_TEXT): string {
  const rows = skillDataRows(load(from)).map((r) => r.map((c) => String(c ?? '')));
  const header = rows.findIndex((r) => r[0] === 'Skill ID');
  edit?.(rows, (name) => rows[header].indexOf(name));
  return toCsv(rows);
}
const rowOf = (rows: string[][], id: string, rank = 1) => rows.find((r) => r[0] === id && (r[5] === String(rank) || (rank === 1 && r[5] === '')))!;

describe('sheet import', () => {
  it('parses CSV with quoted commas, quotes and line breaks', () => {
    expect(parseCsv('a,"b, c","say ""hi""","two\nlines"\n1,2')).toEqual([['a', 'b, c', 'say "hi"', 'two\nlines'], ['1', '2']]);
  });

  it('an untouched export changes nothing', () => {
    const r = importSkillData(sheet(), JSON_TEXT);
    expect(r.changes).toEqual([]);
    expect(r.text).toBe(JSON_TEXT);
  });

  it('writes changed numbers, names and descriptions into the skill, leaving the rest of the file alone', () => {
    const r = importSkillData(sheet((rows, col) => {
      rowOf(rows, 'charge')[col('Mana Cost')] = '25';
      rowOf(rows, 'charge')[col('P.Atk %')] = '75';
      rowOf(rows, 'kick')[col('Skill')] = 'Front Kick';
      rowOf(rows, 'heal')[col('Effect')] = 'Mend a unit.';
      rowOf(rows, 'charge')[col('Range')] = 'Movement'; // generated text: ignored
    }), JSON_TEXT);
    const c = load(r.text);
    expect(c.skills.charge.mana).toBe(25);
    expect(c.skills.charge.hits![0].pAtk).toBe(0.75);
    expect(c.skills.kick.name).toBe('Front Kick');
    expect(c.skills.heal.description).toBe('Mend a unit.');
    expect(r.changes).toHaveLength(4);
    // Only the lines of those skills changed.
    const before = JSON_TEXT.split('\n');
    const changed = r.text.split('\n').filter((l, i) => l !== before[i]);
    expect(changed.length).toBeLessThanOrEqual(4);
  });

  it('rank rows become "ranks": only what changes from the rank before', () => {
    const r = importSkillData(sheet((rows, col) => {
      const at = rows.indexOf(rowOf(rows, 'sucker_punch'));
      const r2 = rows[at].map(() => '');
      r2[col('Skill ID')] = 'sucker_punch';
      r2[col('Rank')] = '2';
      r2[col('Mana Cost')] = '35';
      const r3 = rows[at].map(() => '');
      r3[col('Skill ID')] = 'sucker_punch';
      r3[col('Rank')] = '3';
      r3[col('P.Atk %')] = '90';
      rows.splice(at + 1, 0, r2, r3);
    }), JSON_TEXT);
    expect(JSON.parse(r.text).skills.sucker_punch.ranks).toEqual([{ mana: 35 }, { hits: [{ pAtk: 0.9 }] }]);
    const sp = load(r.text).skills.sucker_punch;
    expect(sp.maxRank).toBe(3);
    expect(sp.higherRanks!.map((s) => [s.mana, s.hits![0].pAtk])).toEqual([[35, 0.8], [35, 0.9]]);
    // Exported again, then imported: no further changes.
    expect(importSkillData(sheet(undefined, r.text), r.text).changes).toEqual([]);
  });

  it('reads Requires, Upgrade Of and Choice by skill name, with ranks', () => {
    const withRanks = setMember(JSON_TEXT, ['skills', 'engage'], 'ranks', [{ cooldown: 1 }]);
    const r = importSkillData(sheet((rows, col) => {
      rowOf(rows, 'blitz')[col('Requires')] = 'Engage 2, Charge';
      rowOf(rows, 'engage')[col('Choice')] = 'opener';
      rowOf(rows, 'tough_it_out')[col('Choice')] = 'opener';
      const at = rows.indexOf(rowOf(rows, 'engage'));
      const r2 = rows[at].map(() => '');
      r2[col('Skill ID')] = 'engage';
      r2[col('Rank')] = '2';
      r2[col('Cooldown')] = '1';
      rows.splice(at + 1, 0, r2);
    }), withRanks);
    const c = load(r.text);
    expect(c.skills.blitz.requires).toEqual({ engage: 2, charge: 1 });
    expect(c.skills.engage.choice).toBe('opener');
    expect(c.skills.tough_it_out.choice).toBe('opener');
    expect(importSkillData(sheet(undefined, r.text), r.text).changes).toEqual([]);
    expect(importSkillData(sheet((rows, col) => (rowOf(rows, 'sucker_punch')[col('Upgrade Of')] = 'Kick')), JSON_TEXT).text).toMatch(/"upgradeOf": "kick"/);
    expect(() => importSkillData(sheet((rows, col) => (rowOf(rows, 'blitz')[col('Requires')] = 'Flying Kick')), JSON_TEXT)).toThrow(/Requires "Flying Kick"/);
  });

  it('moves skills between trees, makes new trees and drops emptied ones', () => {
    const r = importSkillData(sheet((rows, col) => {
      rowOf(rows, 'stealth')[col('Tree')] = 'Vanguard';
      for (const id of ['kick', 'pocket_sand', 'tough_it_out', 'sucker_punch']) rowOf(rows, id)[col('Tree')] = 'Brawler';
    }), JSON_TEXT);
    const c = load(r.text);
    const tree = (id: string) => c.skillTrees.find((t) => t.id === id);
    expect(tree('vanguard')!.skills).toContain('stealth');
    expect(tree('assassin')!.skills).not.toContain('stealth');
    expect(tree('brawler')).toMatchObject({ name: 'Brawler', tab: 'warrior', skills: ['kick', 'pocket_sand', 'tough_it_out', 'sucker_punch'] });
    expect(tree('infighter')).toBeUndefined();
    expect(() => find(r.text, ['skillTrees'])).not.toThrow();
  });

  it("a weapon's skills read back their numbers, ranks and level; the weapons that teach them stay as they are", () => {
    const r = importSkillData(sheet((rows, col) => {
      rowOf(rows, 'double_strike', 3)[col('Mana Cost')] = '45';
      rowOf(rows, 'execute')[col('Level Unlock')] = '6';
      rowOf(rows, 'execute')[col('Tree')] = 'Vanguard'; // not read
    }), JSON_TEXT);
    const c = load(r.text);
    expect(c.skills.double_strike.higherRanks!.map((s) => s.mana)).toEqual([30, 45]);
    expect(c.skills.execute.level).toBe(6);
    expect(r.changes).toHaveLength(2);
    expect(c.weaponTrees).toEqual(load(JSON_TEXT).weaponTrees);
  });

  it('skips unknown skills and writes nothing that would not load', () => {
    const r = importSkillData(sheet((rows) => rows.push(['flying_kick', 'Warrior', 'Infighter', '3', 'Flying Kick', '1'])), JSON_TEXT);
    expect(r.warnings.join('\n')).toMatch(/flying_kick: not a skill/);
    expect(() => importSkillData(sheet((rows, col) => (rowOf(rows, 'blitz')[col('Requires')] = 'Blitz')), JSON_TEXT)).toThrow(/can't require itself/);
  });
});
