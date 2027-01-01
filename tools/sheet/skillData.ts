// The Skill Data tab's layout, shared by the exporter (export.sim.ts) and the importer (import.sim.ts).
import { CONTENT, STATUSES, hasTag, skillEffect, strengthText, tagNames, type GameContent } from '../../src/data/content';
import type { SkillDef } from '../../src/data/types';

/** Skill Data columns, in order. The sheet is a reference; import.sim.ts reads some columns back only when asked to. */
export const SKILL_DATA_COLUMNS = ['Skill ID', 'Class', 'Tree', 'Level Unlock', 'Skill', 'Rank', 'Requires', 'Upgrade Of', 'Choice', 'Effect', 'Power Factor', 'Tags', 'Status Applied', 'Target', 'Affects', 'Range', 'Min Range', 'AP Cost', 'Mana Cost', 'Cooldown', 'Knockback', 'P.Atk %', 'M.Atk %', 'Line of Sight', 'Uses'] as const;

/** "Engage 2", "Charge", "Double Strike Max": a requirement as the sheet writes it. */
export const requirementText = (skills: Record<string, SkillDef>, id: string, req: number | 'max') => `${skills[id].name}${req === 'max' ? ' Max' : req > 1 ? ` ${req}` : ''}`;

export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const words = (s: string) => s.replace(/([A-Z])/g, ' $1').split(' ').map(cap).join(' ');
const turns = (n: number) => (n === Infinity ? 'until switched off' : `${n} turn${n === 1 ? '' : 's'}`);
export const r2 = (n: number) => Math.round(n * 100) / 100;
export const r3 = (n: number) => Math.round(n * 1000) / 1000;

export function statusApplied(s: SkillDef): string {
  const out: string[] = [];
  for (const a of s.applyStatus ?? []) out.push(`${STATUSES[a.status].name}${a.stacks && a.stacks > 1 ? ` x${a.stacks}` : ''}${STATUSES[a.status].decay ? '' : ` (${strengthText(a)}${turns(a.turns)})`}`);
  for (const a of s.selfStatus ?? []) out.push(`Self: ${STATUSES[a.status].name} (${STATUSES[a.status].untilUsed ? 'until used' : turns(a.turns)})`);
  if (s.selfStatusPerUnitHit) out.push(`Self: ${STATUSES[s.selfStatusPerUnitHit.status].name} (1 stack per unit hit, ${turns(s.selfStatusPerUnitHit.turns)})`);
  if (s.toggleStatus) out.push(`Self: ${STATUSES[s.toggleStatus].name} (${STATUSES[s.toggleStatus].thisTurnOnly ? 'this turn' : 'until switched off'})`);
  for (const a of s.zone?.applyStatus ?? []) out.push(`Per hit: ${STATUSES[a.status].name}`);
  for (const sh of [...(s.shiftStatus ?? []), ...(s.zone?.shiftStatus ?? [])]) out.push(`${sh.stacks > 0 ? '+' : ''}${sh.stacks} ${STATUSES[sh.status].name} if it has it`);
  return out.join('; ');
}

function target(s: SkillDef): string {
  if (s.target === 'ground' && s.zone) {
    const side = 2 * Math.floor(s.zone.radius) + 1;
    return s.zone.delayed ? `Ground (${s.zone.edgeDamage !== undefined ? `${s.zone.radius}-tile radius` : side === 1 ? '1 tile' : `${side}x${side}`}, next turn)` : `Ground (${side}x${side} zone, ${s.zone.turns} turns)`;
  }
  if (s.target === 'ground' && s.shape === 'cross') return 'Ground (5-tile cross)';
  return words(s.target);
}

function range(s: SkillDef): string | number {
  if (s.target === 'passive') return '—';
  if (s.target === 'self') return s.aoeRadius ? `Self (${s.aoeRadius} radius)` : 'Self';
  if (s.target === 'move' || hasTag(s, 'movement') || (s.charge && (hasTag(s, 'leap') || s.rangeScale !== undefined))) {
    return s.rangeScale !== undefined ? `${Math.round(s.rangeScale * 100)}% Movement` : 'Movement';
  }
  if (s.dash !== undefined) return `Dash ${s.dash}`;
  if (s.weaponRange !== undefined || s.basicAttack !== undefined || s.target === 'cone') return `Weapon${s.weaponRangeBonus ? ` ${s.weaponRangeBonus > 0 ? '+' : ''}${s.weaponRangeBonus}` : ''}${s.maxRange ? ` (max ${s.maxRange})` : ''}`;
  return s.range;
}

/** The shared columns from Target to Line of Sight (Skill Data and Monster Skills). */
export function cols(s: SkillDef) {
  if (s.target === 'passive') return ['Passive', cap(s.affects), '—', '—', '—', '—', '—', '—', '—'];
  const ap = String(s.ap);
  const mana = s.allMana ? `All (at least ${s.mana})` : String(s.mana ?? 0);
  const cd = `${s.cooldown}${s.cooldownAfterOff ? ' (starts when it switches off)' : ''}`;
  const kb = s.knockback ?? (s.push ? `${s.push} (direction you pick)` : 0);
  const los = s.los ? cap(s.los) : 'None';
  return [target(s), cap(s.affects), range(s), s.minRange ?? 0, ap, mana, cd, kb, los];
}

/** P.Atk % / M.Atk % of a skill whose damage is a single hit (blank otherwise: edit it in skills.json). */
const hitPct = (s: SkillDef, k: 'pAtk' | 'mAtk') => (s.hits?.length === 1 && s.target !== 'passive' ? r2((s.hits[0][k] ?? 0) * 100) : '');

/** A Skill Data row: tree columns (rank 1 rows only), then the skill's own. */
function skillRow(c: GameContent, cls: string, tree: string, level: string | number, s: SkillDef, rank: number | '' = '', choice = s.choice ?? '') {
  const k = cols(s);
  const requires = Object.entries(s.requires ?? {}).map(([id, req]) => requirementText(c.skills, id, req)).join(', ');
  return [s.id, cls, tree, level, s.name, rank, requires, s.upgradeOf ? c.skills[s.upgradeOf].name : '', choice,
    s.description, skillEffect(s), tagNames(s).join(', '), statusApplied(s), k[0], k[1], k[2], k[3], k[4], k[5], k[6], k[7], hitPct(s, 'pAtk'), hitPct(s, 'mAtk'), k[8], s.uses ?? ''];
}

/** Rank 2+ rows: the id, the rank and Power Factor, plus only the editable cells that differ from the rank before. */
function rankRows(c: GameContent, cls: string, tree: string, s: SkillDef): unknown[][] {
  const rows: unknown[][] = [];
  let prev = skillRow(c, cls, tree, '', s, 1);
  (s.higherRanks ?? []).forEach((h, i) => {
    const full = skillRow(c, cls, tree, '', h, i + 2);
    const row = full.map((v, k) => {
      const col = SKILL_DATA_COLUMNS[k];
      if (col === 'Skill ID' || col === 'Rank' || col === 'Power Factor') return v;
      if (col === 'Class' || col === 'Tree' || col === 'Skill') return v; // shown for reading; not read from rank rows
      if (['Level Unlock', 'Requires', 'Upgrade Of', 'Choice'].includes(col)) return '';
      // Generated columns (Tags, Status Applied) show only when the rank changes them, like the rest.
      return String(v) === String(prev[k]) ? '' : v;
    });
    rows.push(row);
    prev = full;
  });
  return rows;
}


/** The Skill Data tab: tree skills (with a row per extra rank; a weapon's with every weapon that teaches it), passives, weapon skills and basic abilities. */
export function skillDataRows(c: GameContent = CONTENT): unknown[][] {
  const SKILLS = c.skills;
  const sd: unknown[][] = [['Reference only: generated from skills.json, which is the source. Edits here don\'t change the game and are overwritten on the next export. Rank 2+ rows list only what changes from the rank before. Requires: skill names with a rank, e.g. "Charge", "Engage 2", "Double Strike Max". Rows with the same Choice are a pick-one choice.'], [...SKILL_DATA_COLUMNS]];
  for (const tab of [...c.skillTabs].sort((a, b) => (a.id === 'warrior' ? -1 : b.id === 'warrior' ? 1 : 0))) {
    for (const tree of c.skillTrees.filter((t) => t.tab === tab.id)) {
      const skills = tree.skills.map((id) => SKILLS[id]).sort((a, b) => (a.level ?? 1) - (b.level ?? 1));
      for (const s of skills) sd.push(skillRow(c, tab.name, tree.name, s.level ?? 1, s, 1), ...rankRows(c, tab.name, tree.name, s));
    }
    sd.push([]);
  }
  const taught = new Map<string, string[]>();
  for (const t of Object.values(c.weaponTrees)) for (const id of t.skills) taught.set(id, [...(taught.get(id) ?? []), c.weapons[t.weapon].name]);
  // The pick-ones of the weapons that teach it: "Sword Lv 5, Greatsword Lv 5".
  const pickOnes = (id: string) => Object.values(c.weaponTrees).filter((t) => t.choices.some((g) => g.includes(id))).map((t) => `${c.weapons[t.weapon].name} Lv ${SKILLS[id].level ?? 1}`).join(', ');
  for (const [id, ws] of taught) sd.push(skillRow(c, 'Weapon', ws.join(', '), SKILLS[id].level ?? 1, SKILLS[id], 1, pickOnes(id)), ...rankRows(c, 'Weapon', ws.join(', '), SKILLS[id]));
  sd.push([]);
  for (const id of c.passives.skills) sd.push(skillRow(c, 'Passive', 'Any', `Slot (${c.passives.levels.join(', ')})`, SKILLS[id]));
  sd.push([]);
  // Weapon skills: each with the weapons and off hands that give it (moded basic attacks listed per mode).
  const byWeapon = new Map<string, string[]>();
  for (const w of [...Object.values(c.weapons).filter((x) => !x.builtIn), ...Object.values(c.offhands)]) {
    for (const id of w.skills) {
      const ids = SKILLS[id].modes ?? [id];
      for (const m of ids) byWeapon.set(m, [...(byWeapon.get(m) ?? []), w.name]);
    }
  }
  for (const [id, ws] of byWeapon) sd.push(skillRow(c, 'Weapon', [...new Set(ws)].join(', '), 'N/A', SKILLS[id]));
  sd.push([]);
  for (const id of c.basicSkills) sd.push(skillRow(c, 'Basic', 'All Adventurers', 'N/A', SKILLS[id]));
  return sd;

}
