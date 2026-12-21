// Exports the skill and enemy data as rows for the design spreadsheet's tabs (Skill Data, Status Effects, Monster
// Skills, Enemy Stats Data, Enemy Groups, Enemy Drops). Run: npx vitest run --config tools/sheet/vitest.config.ts
// Writes tools/sheet/out.json: { [tab]: rows }.
import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { SKILLS, STATUSES, WEAPONS, skillEffect, tagNames, zoneText } from '../../src/data/content';
import { DROP_OF, ELITE_TYPES, ENEMIES, ENEMY_CATEGORIES, ENEMY_GROUPS, LOCATION_GROUPS, LOOT, POSTING, UNIT_TAGS, WORTH_UNIT } from '../../src/data/enemies';
import type { SkillDef, StatusDef } from '../../src/data/types';
import { enemyStats } from '../../src/game/character';
import { enemyFighter, questSkulls, worth } from '../../src/game/power';
import { bounty, lootValue } from '../../src/game/loot';
import { cap, cols, r2, r3, skillDataRows, statusApplied } from './skillData';
import { groupMixes, mixOf, typeStrength } from '../../src/game/board';

it('exports the sheet rows', () => {
  const out: Record<string, unknown[][]> = {};

  out['Skill Data'] = skillDataRows();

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
  const ms: unknown[][] = [[], ['Enemy', 'Level', 'Category', 'AI', 'Weapon', 'Skill', 'Effect', 'Tags', 'Target', 'Affects', 'Range', 'Min Range', 'AP Cost', 'Mana Cost', 'Cooldown', 'Knockback', 'Line of Sight', 'Status Applied', 'Power', 'Vision', 'Unit Tags']];
  const enemies = Object.values(ENEMIES).sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
  const category = (id: string) => ENEMY_CATEGORIES[ENEMIES[id].category] ?? cap(ENEMIES[id].category);
  for (const e of enemies) {
    const ai = cap(e.ai);
    const vision = e.stats.vision;
    const tags = e.tags.map((t) => UNIT_TAGS[t]?.name ?? t).join(', ');
    const row = (weapon: string, s: SkillDef) =>
      [e.name, e.level, category(e.id), ai, weapon, s.name, s.description, tagNames(s).join(', '), ...cols(s), statusApplied(s), skillEffect(s), vision, tags];
    if (e.loadouts.length) {
      const weapons = e.loadouts.map((l) => `${l.name} (${WEAPONS[l.weapon].name}, weight ${l.weight})`).join('; ');
      ms.push([e.name, e.level, category(e.id), ai, weapons, 'Weapon skills', e.weaponSkillUse === 'basic' ? "Uses only its weapon's basic attack (bows can also Switch Mode). See Skill Data for the weapon skills." : "Uses all of its weapon's skills. See Skill Data for the weapon skills.", '', '', '', '', '', '', '', '', '', '', '', '', vision, tags]);
      for (const l of e.loadouts) for (const id of l.skills) ms.push(row(`${l.name} (${WEAPONS[l.weapon].name})`, SKILLS[id]));
    }
    for (const id of e.skills) ms.push(row(e.loadouts.length ? 'Any' : 'None', SKILLS[id]));
    ms.push([]);
  }
  out['Monster Skills'] = ms;

  // ---- Enemy Stats Data -------------------------------------------------------------------
  const es: unknown[][] = [['Enemy', 'Enemy ID', 'Category', 'AI', 'Level', 'Worth (Mercenaries)', 'Power', 'Health', 'Mana', 'P.Atk', 'M.Atk', 'Defense', 'Resist', 'Movement', 'Vision', 'P.Pen %', 'M.Pen %', 'Written As', 'Size', 'Abilities']];
  for (const e of enemies) {
    const st = enemyStats(e.id);
    const adv = e.adventurer ? `Level ${e.level} ${cap(e.adventurer.build)}: ${WEAPONS[e.adventurer.weapon]?.name ?? e.adventurer.weapon}, ${e.adventurer.armor ?? 'no armor'}, ${cap(e.adventurer.quality)}` : '';
    es.push([e.name, e.id, category(e.id), cap(e.ai), e.level, r2(worth(enemyFighter(e.id), enemyFighter(WORTH_UNIT))), r3(e.power), st.health, st.mana, st.pAtk, st.mAtk, st.defense, st.resist, st.movement, st.vision, st.pPenPct, st.mPenPct,
      adv, e.size ?? '', e.abilities.map((x) => `${x.name}: ${x.does}`).join('; ')]);
  }
  out['Enemy Stats Data'] = es;

  // ---- Enemy Groups -----------------------------------------------------------------------
  const where = new Map<string, string[]>();
  for (const [site, weights] of Object.entries(LOCATION_GROUPS)) for (const [gid, w] of Object.entries(weights)) where.set(gid, [...(where.get(gid) ?? []), `${site} ${w}`]);
  const eg: unknown[][] = [['Group', 'Group ID', 'Members', 'Skulls (Smallest)', 'Skulls (Largest)', 'Elite', 'Found At (Site Weight)']];
  for (const g of Object.values(ENEMY_GROUPS)) {
    const counts = groupMixes(g.id);
    const skulls = counts.map((c) => questSkulls({ mix: mixOf(g.id, c) }));
    eg.push([g.name, g.id, g.members.map((m) => `${ENEMIES[m.type].name} ${m.min === m.max ? m.min : `${m.min}-${m.max}`}`).join(', '), r2(Math.min(...skulls)), r2(Math.max(...skulls)),
      g.members.some((m) => ELITE_TYPES.has(m.type)) ? 'Yes' : '', (where.get(g.id) ?? []).join(', ')]);
  }
  eg.push([], ['Posting'], ['Elite types: humans above', ENEMIES[POSTING.eliteAbove].name], ['Elite group weight outside Bounty Hunts', POSTING.eliteWeight], ['Elite group weight in Bounty Hunts', POSTING.eliteBountyWeight]);
  out['Enemy Groups'] = eg;

  // ---- Enemy Drops ------------------------------------------------------------------------
  const kindName = { material: 'Material (sold at the Marketplace)', trophy: 'Trophy (gold at the city gate)', crystal: 'Crystal (XP for a member)' } as const;
  const ed: unknown[][] = [['Enemy', 'Enemy ID', 'AI', 'Level', 'Drop', 'Drop Name', 'Strength', 'Value', 'Value In', 'Cargo', 'Junk Name (sold at the Marketplace)', 'Junk Value (Gold)', 'Junk Cargo', 'Notes']];
  for (const e of enemies) {
    const kind = DROP_OF[e.ai];
    if (!kind) continue;
    const drop = e.drops[kind];
    ed.push([e.name, e.id, cap(e.ai), e.level, kindName[kind], drop?.name ?? '', r2(typeStrength(e.id)), lootValue(kind, e.id), kind === 'crystal' ? 'XP' : 'Gold', drop?.cargo ?? '', e.drops.junk.name, lootValue('junk', e.id), e.drops.junk.cargo, '']);
  }
  ed.push([], ['Human Enemy', 'Enemy ID', 'AI', 'Level', 'Drop', '', 'Strength', ...Array.from({ length: LOOT.wanted.levels }, (_, i) => `Bounty, Wanted ${i + 1}`), 'Junk Name (sold at the Marketplace)', 'Junk Value (Gold)', 'Junk Cargo', 'Notes']);
  for (const e of enemies.filter((x) => !DROP_OF[x.ai])) {
    ed.push([e.name, e.id, cap(e.ai), e.level, 'Junk only (gear is never looted)', '', r2(typeStrength(e.id)),
      ...Array.from({ length: LOOT.wanted.levels }, (_, i) => bounty(e.id, i + 1)), e.drops.junk.name, lootValue('junk', e.id), e.drops.junk.cargo, `Mostly worth taking prisoner. Wanted ${LOOT.wanted.slaveFrom}+ can be registered as a slave.`]);
  }
  const v = LOOT.value;
  ed.push([], ['Loot Formula Inputs'], ['Exponent (on Strength)', v.exponent], ['Trophy Factor', v.trophyFactor], ['Minimum Trophy (Gold)', v.minTrophy], ['Material Factor', v.materialFactor], ['Material Bonus (Gold)', v.materialBonus], ['Crystal Trophies (XP per Trophy Gold)', v.crystalTrophies], ['Junk Factor', v.junkFactor], ['Minimum Junk (Gold)', v.minJunk], ['Bounty Exponent (on Wanted Level)', LOOT.wanted.exponent], ['Wanted Levels', LOOT.wanted.levels], ['Slave From (Wanted Level)', LOOT.wanted.slaveFrom], [],
    ['Trophy = Trophy Factor x Strength^Exponent, rounded up, at least Minimum Trophy. Material = Material Factor x Trophy + Material Bonus, rounded up. Crystal = Crystal Trophies x Trophy, in XP. Junk = Junk Factor x Trophy, rounded up, at least Minimum Junk. Bounty = Trophy x Wanted^Bounty Exponent. A failed quest brings nothing home.'],
    ['Strength: one of the type on its own (board.ts typeStrength). Collect Resources extras are priced like the main foe\'s Material.']);
  out['Enemy Drops'] = ed;

  writeFileSync('tools/sheet/out.json', JSON.stringify(out));
});
