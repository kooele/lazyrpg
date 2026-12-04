// Exports the skill and enemy data as rows for the design spreadsheet's tabs (Skill Data, Status Effects, Monster
// Skills, Enemy Stats Data, Enemy Drops). Run: npx vitest run --config tools/sheet/vitest.config.ts
// Writes tools/sheet/out.json: { [tab]: rows }.
import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { BASIC_SKILLS, PASSIVE_LEVELS, PASSIVE_SKILLS, SKILLS, SKILL_TABS, SKILL_TREES, STATUSES, WEAPONS, hasTag, skillEffect, tagNames, zoneText } from '../../src/data/content';
import { DROP_OF, ENEMIES, LOOT, UNIT_TAGS, usualGroup } from '../../src/data/enemies';
import type { SkillDef, StatusDef } from '../../src/data/types';
import { enemyLevelStats } from '../../src/game/character';
import { bounty, lootValue } from '../../src/game/loot';
import { typeStrengthPerUnit } from '../../src/game/board';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const words = (s: string) => s.replace(/([A-Z])/g, ' $1').split(' ').map(cap).join(' ');
const turns = (n: number) => (n === Infinity ? 'until switched off' : `${n} turn${n === 1 ? '' : 's'}`);
const r2 = (n: number) => Math.round(n * 100) / 100;
const r3 = (n: number) => Math.round(n * 1000) / 1000;

function statusApplied(s: SkillDef): string {
  const out: string[] = [];
  for (const a of s.applyStatus ?? []) out.push(`${STATUSES[a.status].name}${a.stacks && a.stacks > 1 ? ` x${a.stacks}` : ''}${STATUSES[a.status].decay ? '' : ` (${turns(a.turns)})`}`);
  for (const a of s.selfStatus ?? []) out.push(`Self: ${STATUSES[a.status].name} (${turns(a.turns)})`);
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
  if (s.target === 'move' || hasTag(s, 'movement') || (s.charge && hasTag(s, 'leap'))) return 'Movement';
  if (s.weaponRange !== undefined || s.basicAttack !== undefined || s.target === 'cone') return 'Weapon';
  return s.range;
}

/** The shared columns from Target to Line of Sight (Skill Data and Monster Skills). */
function cols(s: SkillDef) {
  if (s.target === 'passive') return ['Passive', cap(s.affects), '—', '—', '—', '—', '—', '—', '—'];
  const ap = s.ap === 'end' ? 'End' : String(s.ap);
  const mana = s.allMana ? `All (at least ${s.mana})` : String(s.mana ?? 0);
  const cd = `${s.cooldown}${s.cooldownAfterOff ? ' (starts when it switches off)' : s.cooldownWhenSpent ? ' (starts when used up)' : ''}`;
  const kb = s.knockback ?? (s.push ? `${s.push} (direction you pick)` : 0);
  const los = s.los ? cap(s.los) : 'None';
  return [target(s), cap(s.affects), range(s), s.minRange ?? 0, ap, mana, cd, kb, los];
}

const skillRow = (cls: string, tree: string, level: string | number, s: SkillDef) =>
  [cls, tree, level, s.name, s.description, skillEffect(s), tagNames(s).join(', '), statusApplied(s), ...cols(s)];

it('exports the sheet rows', () => {
  const out: Record<string, unknown[][]> = {};

  // ---- Skill Data -------------------------------------------------------------------------
  const sd: unknown[][] = [[], ['Class', 'Tree', 'Level Unlock', 'Skill', 'Effect', 'Power Factor', 'Tags', 'Status Applied', 'Target', 'Affects', 'Range', 'Min Range', 'AP Cost', 'Mana Cost', 'Cooldown', 'Knockback', 'Line of Sight']];
  for (const tab of [...SKILL_TABS].sort((a, b) => (a.id === 'warrior' ? -1 : b.id === 'warrior' ? 1 : 0))) {
    for (const tree of SKILL_TREES.filter((t) => t.tab === tab.id)) {
      const skills = tree.skills.map((id) => SKILLS[id]).sort((a, b) => (a.level ?? 1) - (b.level ?? 1));
      for (const s of skills) sd.push(skillRow(tab.name, tree.name, s.level ?? 1, s));
    }
    sd.push([]);
  }
  for (const id of PASSIVE_SKILLS) sd.push(skillRow('Passive', 'Any', `Slot (${PASSIVE_LEVELS.join(', ')})`, SKILLS[id]));
  sd.push([]);
  // Weapon skills: each with the weapons that give it (moded basic attacks listed per mode).
  const byWeapon = new Map<string, string[]>();
  for (const w of Object.values(WEAPONS)) {
    if (w.builtIn) continue;
    for (const id of w.skills) {
      const ids = SKILLS[id].modes ?? [id];
      for (const m of ids) byWeapon.set(m, [...(byWeapon.get(m) ?? []), w.name]);
    }
  }
  for (const [id, ws] of byWeapon) sd.push(skillRow('Weapon', [...new Set(ws)].join(', '), 'N/A', SKILLS[id]));
  sd.push([]);
  for (const id of BASIC_SKILLS) sd.push(skillRow('Basic', 'All Adventurers', 'N/A', SKILLS[id]));
  out['Skill Data'] = sd;

  // ---- Status Effects and ground effects --------------------------------------------------
  const sources = new Map<string, string[]>();
  const from = (status: string, who: string) => sources.set(status, [...new Set([...(sources.get(status) ?? []), who])]);
  const allSkillUsers = (id: string) => {
    const s = SKILLS[id];
    for (const a of [...(s.applyStatus ?? []), ...(s.selfStatus ?? []), ...(s.zone?.applyStatus ?? [])]) from(a.status, s.name);
    if (s.toggleStatus) from(s.toggleStatus, s.name);
    if (s.selfStatusPerUnitHit) from(s.selfStatusPerUnitHit.status, s.name);
    for (const a of s.onKillStatus ?? []) from(a.status, `${s.name} (passive, on a kill)`);
    if (s.stealthVision) from('stealth', `${s.name} (passive, from the start of battle)`);
  };
  for (const id of Object.keys(SKILLS)) allSkillUsers(id);
  for (const st of Object.values(STATUSES)) for (const a of st.weaponOnHitStatus ?? []) from(a.status, st.name);
  // Statuses that come from rules rather than a skill's lists.
  const RULES: Record<string, string> = { explosion: 'a 3rd stack of Burn', frozen: 'a 3rd stack of Chilled', steeled: "a 3rd stack's effect (Explosion, Frozen)", };
  for (const [id, who] of Object.entries(RULES)) if (STATUSES[id] && !sources.has(id)) from(id, who);
  const tick = (st: StatusDef) => (st.toggle ? (st.thisTurnOnly ? 'End of turn (this turn only)' : 'Until switched off') : `${cap(st.tick)} of turn${st.decay ? ' (drops a stack)' : ''}`);
  const se: unknown[][] = [['Status Effects'], ['Status', 'Type', 'Stacking', 'Ticks', 'Effect', 'Notes']];
  for (const st of Object.values(STATUSES)) {
    const src = sources.get(st.id);
    se.push([st.name, st.debuff ? 'Debuff' : 'Buff', st.stacking ? 'Yes' : 'No', tick(st), st.description, src ? `From ${src.join(', ')}` : '']);
  }
  se.push([], ['Ground Effects'], ['Ground Effect', 'Element', 'Affects', 'Lasts', 'Effect', 'Notes']);
  for (const s of Object.values(SKILLS)) {
    if (!s.zone) continue;
    const z = s.zone;
    se.push([s.name, z.element ? cap(z.element) : 'None', z.affects === 'enemy' ? "The caster's enemies" : 'Everyone', z.delayed ? "Until the start of the caster's next turn" : `${z.turns} of the caster's turns`, zoneText(z), `From ${s.name}`]);
  }
  for (const st of Object.values(STATUSES)) {
    if (!st.zone) continue;
    const z = st.zone;
    se.push([z.name ?? st.name, z.element ? cap(z.element) : 'None', 'Everyone', `${z.turns} of the causer's turns`, zoneText(z), `Left by ${st.name}`]);
  }
  se.push(['One per Tile', '', '', '', 'A tile holds one elemental ground effect at a time: a new one replaces the old on the tiles they share.']);
  out['Status Effects'] = se;

  // ---- Monster Skills ---------------------------------------------------------------------
  const ms: unknown[][] = [[], ['Enemy', 'Levels', 'AI', 'Weapon', 'Level Unlock', 'Skill', 'Effect', 'Tags', 'Target', 'Affects', 'Range', 'Min Range', 'AP Cost', 'Mana Cost', 'Cooldown', 'Knockback', 'Line of Sight', 'Status Applied', 'Power', 'Vision', 'Unit Tags']];
  const enemies = Object.values(ENEMIES).sort((a, b) => a.levels[0] - b.levels[0] || a.levels[1] - b.levels[1]);
  for (const e of enemies) {
    const lv = `${e.levels[0]}-${e.levels[1]}`;
    const ai = cap(e.ai);
    const vision = enemyLevelStats(e.id, e.levels[0]).vision;
    const tags = e.tags.map((t) => UNIT_TAGS[t]?.name ?? t).join(', ');
    const row = (weapon: string, level: number, s: SkillDef) =>
      [e.name, lv, ai, weapon, level, s.name, s.description, tagNames(s).join(', '), ...cols(s), statusApplied(s), skillEffect(s), vision, tags];
    if (e.loadouts.length) {
      const weapons = e.loadouts.map((l) => `${l.name} (${WEAPONS[l.weapon].name}, weight ${l.weight})`).join('; ');
      ms.push([e.name, lv, ai, weapons, e.levels[0], 'Weapon skills', e.weaponSkillUse === 'basic' ? "Uses only its weapon's basic attack (bows can also Switch Mode). See Skill Data for the weapon skills." : "Uses all of its weapon's skills. See Skill Data for the weapon skills.", '', '', '', '', '', '', '', '', '', '', '', '', vision, tags]);
      for (const l of e.loadouts) for (const id of l.skills) ms.push(row(`${l.name} (${WEAPONS[l.weapon].name})`, e.levels[0], SKILLS[id]));
    }
    for (const id of e.skills) ms.push(row(e.loadouts.length ? 'Any' : 'None', e.levels[0], SKILLS[id]));
    for (const [lvl, ids] of Object.entries(e.skillsByLevel)) for (const id of ids) ms.push(row(e.loadouts.length ? 'Any' : 'None', Number(lvl), SKILLS[id]));
    ms.push([]);
  }
  out['Monster Skills'] = ms;

  // ---- Enemy Stats Data -------------------------------------------------------------------
  const es: unknown[][] = [['Enemy', 'Enemy ID', 'AI', 'Low Level', 'High Level', 'Threat per Unit', 'Usual Group (Threat)', 'Group Growth per Level', 'Power', 'Health', 'Mana', 'P.Atk', 'M.Atk', 'Defense', 'Resist', 'Movement', 'Health per Level', 'Defense per Level', 'Resist per Level', 'M.Atk per Level', 'P.Atk Factor per Level', 'M.Atk Factor per Level', 'P.Pen % per Level', 'Units at Low Level', 'Units at High Level', 'Health at High Level', 'P.Atk at High Level', 'M.Atk at High Level', 'Defense at High Level', 'P.Pen % at High Level']];
  for (const e of enemies) {
    const lo = enemyLevelStats(e.id, e.levels[0]);
    const hi = enemyLevelStats(e.id, e.levels[1]);
    const g = e.growthPerLevel;
    const f = e.growthFactor;
    es.push([e.name, e.id, cap(e.ai), e.levels[0], e.levels[1], e.threat, e.group, r3(e.groupGrowth), r3(e.power), lo.health, lo.mana, lo.pAtk, lo.mAtk, lo.defense, lo.resist, lo.movement,
      r2(g.health ?? 0), r2(g.defense ?? 0), r2(g.resist ?? 0), r2(g.mAtk ?? 0), r3(f.pAtk ?? 1), r3(f.mAtk ?? 1), r2(g.pPenPct ?? 0),
      r2(usualGroup(e.id, e.levels[0]) / e.threat), r2(usualGroup(e.id, e.levels[1]) / e.threat), hi.health, hi.pAtk, hi.mAtk, hi.defense, r2(hi.pPenPct)]);
  }
  out['Enemy Stats Data'] = es;

  // ---- Enemy Drops ------------------------------------------------------------------------
  const kindName = { material: 'Material (sold at the Marketplace)', trophy: 'Trophy (gold at the city gate)', crystal: 'Crystal (XP for a member)' } as const;
  const ed: unknown[][] = [['Enemy', 'Enemy ID', 'AI', 'Levels', 'Drop', 'Drop Name', 'Strength per Unit (Low)', 'Strength per Unit (High)', 'Value at Low Level', 'Value at High Level', 'Value In', 'Notes']];
  for (const e of enemies) {
    const kind = DROP_OF[e.ai];
    if (!kind) continue;
    const name = e.drops?.[kind] ?? '';
    ed.push([e.name, e.id, cap(e.ai), `${e.levels[0]}-${e.levels[1]}`, kindName[kind], name, r2(typeStrengthPerUnit(e.id, e.levels[0])), r2(typeStrengthPerUnit(e.id, e.levels[1])),
      lootValue(kind, e.id, e.levels[0]), lootValue(kind, e.id, e.levels[1]), kind === 'crystal' ? 'XP' : 'Gold', name.includes('{weapon}') ? '{weapon} is the weapon it fought with' : '']);
  }
  ed.push([], ['Human Enemy', 'Enemy ID', 'AI', 'Levels', 'Drop', '', 'Strength per Unit (Low)', 'Strength per Unit (High)', ...Array.from({ length: LOOT.wanted.levels }, (_, i) => `Bounty, Wanted ${i + 1} (Low / High Level)`), 'Notes']);
  for (const e of enemies.filter((x) => !DROP_OF[x.ai])) {
    ed.push([e.name, e.id, cap(e.ai), `${e.levels[0]}-${e.levels[1]}`, 'Nothing (gear is never looted)', '', r2(typeStrengthPerUnit(e.id, e.levels[0])), r2(typeStrengthPerUnit(e.id, e.levels[1])),
      ...Array.from({ length: LOOT.wanted.levels }, (_, i) => `${bounty(e.id, e.levels[0], i + 1)} / ${bounty(e.id, e.levels[1], i + 1)}`), `Only worth taking prisoner. Wanted ${LOOT.wanted.slaveFrom}+ can be registered as a slave.`]);
  }
  const v = LOOT.value;
  ed.push([], ['Loot Formula Inputs'], ['Exponent (on Strength per Unit)', v.exponent], ['Divisor', v.divisor], ['Trophy Factor', v.trophyFactor], ['Material Factor', v.materialFactor], ['Material Bonus (Gold)', v.materialBonus], ['Crystal Trophies (XP per Trophy Gold)', v.crystalTrophies], ['Bounty Exponent (on Wanted Level)', LOOT.wanted.exponent], ['Wanted Levels', LOOT.wanted.levels], ['Slave From (Wanted Level)', LOOT.wanted.slaveFrom], [],
    ['Base = (Strength per Unit)^Exponent / Divisor. Trophy = Trophy Factor x Base, rounded up. Material = Material Factor x Trophy + Material Bonus, rounded up. Crystal = Crystal Trophies x Trophy, in XP. Bounty = Trophy x Wanted^Bounty Exponent. Each is priced at the enemy\'s own level; a failed quest brings nothing home.'],
    ['Strength per Unit: the type\'s usual group\'s strength at that level over its number of enemies (board.ts typeStrengthPerUnit). Collect Resources extras are priced like the main foe\'s Material at the quest\'s level.']);
  out['Enemy Drops'] = ed;

  writeFileSync('tools/sheet/out.json', JSON.stringify(out));
});
