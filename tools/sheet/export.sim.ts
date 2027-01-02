// Exports the skill and enemy data as rows for the design spreadsheet's tabs (Skill Data, Status Effects, Monster
// Skills, Enemy Stats Data, Enemy Groups, Enemy Drops). Run: npx vitest run --config tools/sheet/vitest.config.ts
// Writes tools/sheet/out.json: { [tab]: rows }.
import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { CONTENT, QUALITIES, SKILLS, STATUSES, skillEffect, tagNames, zoneText } from '../../src/data/content';
import { ELITE_TYPES, ENEMIES, ENEMY_CATEGORIES, ENEMY_GROUPS, LOCATION_GROUPS, LOOT, POSTING, ROAD_GROUPS, UNIT_TAGS, WORTH_UNIT } from '../../src/data/enemies';
import { regionNode } from '../../src/data/region';
import type { LootItem, SkillDef, StatusDef } from '../../src/data/types';
import { enemyStats } from '../../src/game/character';
import { enemyFighter, questSkulls, worth } from '../../src/game/power';
import { averageGearTier, gear, weaponName } from '../../src/game/gear';
import { bounty } from '../../src/game/loot';
import { cap, cols, r2, r3, skillDataRows, statusApplied } from './skillData';
import { groupMixes, mixOf, typeStrength } from '../../src/game/board';

/** What a loadout has in hand, as the game says it: "Sword and Shield", "Twin Daggers". */
const held = (l: { weapon: string; offhand?: string }) => weaponName({ weapon: gear(l.weapon), offhand: l.offhand ? gear(l.offhand) : null }, true);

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
    if (s.startStatus) from(s.startStatus, `${s.name} (passive, from the start of battle)`);
    if (s.turnStatus) from(s.turnStatus.status, `${s.name} (passive, ${s.turnStatus.every ? `every ${s.turnStatus.every} turns` : 'each turn'})`);
    if (s.aura) from(s.aura.status, `${s.name} (passive, enemies nearby)`);
    if (s.stealthVision) from('stealth', `${s.name} (passive, from the start of battle)`);
  };
  for (const id of Object.keys(SKILLS)) allSkillUsers(id);
  for (const st of Object.values(STATUSES)) for (const a of st.weaponOnHitStatus ?? []) from(a.status, st.name);
  // Statuses that come from rules rather than a skill's lists.
  const RULES: Record<string, string> = { explosion: 'a 3rd stack of Burn', frozen: 'a 3rd stack of Chilled', petrified: 'a 3rd stack of Stone', steeled: "a 3rd stack's effect (Explosion, Frozen)" };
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
  for (const z of Object.values(CONTENT.grounds)) {
    const by = [...Object.values(STATUSES).filter((st) => st.zone === z), ...Object.values(SKILLS).filter((s) => s.zone?.leaves === z)].map((x) => x.name);
    se.push([z.name ?? '', z.element ? cap(z.element) : 'None', 'Everyone', by.length ? `${z.turns} of the causer's turns` : 'Until it burns out', zoneText(z), by.length ? `Left by ${by.join(', ')}` : 'Undergrowth, trees and wooden things on fire']);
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
      const weapons = e.loadouts.map((l) => `${l.name} (${held(l)}, weight ${l.weight})`).join('; ');
      ms.push([e.name, e.level, category(e.id), ai, weapons, 'Weapon skills', e.weaponSkillUse === 'basic' ? "Uses only its weapon's basic attack (bows can also Switch Mode). See Skill Data for the weapon skills." : "Uses all of its weapon's skills. See Skill Data for the weapon skills.", '', '', '', '', '', '', '', '', '', '', '', '', vision, tags]);
      for (const l of e.loadouts) for (const id of l.skills) ms.push(row(`${l.name} (${held(l)})`, SKILLS[id]));
    }
    // (Its basic attack is free, whatever that skill costs others.)
    e.skills.forEach((id, i) => ms.push(row(e.loadouts.length ? 'Any' : 'None', i || e.loadouts.length ? SKILLS[id] : { ...SKILLS[id], mana: 0 })));
    ms.push([]);
  }
  out['Monster Skills'] = ms;

  // ---- Enemy Stats Data -------------------------------------------------------------------
  const es: unknown[][] = [['Enemy', 'Enemy ID', 'Category', 'AI', 'Level', 'Worth (Renegades)', 'Power', 'Health', 'Mana', 'P.Atk', 'M.Atk', 'Armor', 'Resist', 'Movement', 'Vision', 'P.Pen %', 'M.Pen %', 'Written As', 'Size', 'Abilities']];
  for (const e of enemies) {
    const st = enemyStats(e.id);
    const adv = e.adventurer ? `Level ${e.level} ${cap(e.adventurer.build)}: ${held(e.adventurer)}, ${e.adventurer.armor ?? 'no armor'}, ${cap(e.adventurer.quality)}` : '';
    es.push([e.name, e.id, category(e.id), cap(e.ai), e.level, r2(worth(enemyFighter(e.id), enemyFighter(WORTH_UNIT))), r3(e.power), st.health, st.mana, st.pAtk, st.mAtk, st.defense, st.resist, st.movement, st.vision, st.pPenPct, st.mPenPct,
      adv, e.size ?? '', e.abilities.map((x) => `${x.name}: ${x.does}`).join('; ')]);
  }
  out['Enemy Stats Data'] = es;

  // ---- Enemy Groups -----------------------------------------------------------------------
  const where = new Map<string, string[]>();
  for (const [site, weights] of Object.entries(LOCATION_GROUPS)) for (const [gid, w] of Object.entries(weights)) where.set(gid, [...(where.get(gid) ?? []), `${cap(regionNode(site).name)} ${w}`]);
  for (const [gid, w] of Object.entries(ROAD_GROUPS)) where.set(gid, [...(where.get(gid) ?? []), `Roads ${w}`]);
  const eg: unknown[][] = [['Group', 'Group ID', 'Members', 'Skulls (Smallest)', 'Skulls (Largest)', 'Elite', 'Found At (Site Weight)']];
  for (const g of Object.values(ENEMY_GROUPS)) {
    const counts = groupMixes(g.id);
    const skulls = counts.map((c) => questSkulls({ mix: mixOf(g.id, c), type: 'subjugation' }));
    eg.push([g.name, g.id, g.members.map((m) => `${ENEMIES[m.type].name} ${m.min === m.max ? m.min : `${m.min}-${m.max}`}`).join(', '), r2(Math.min(...skulls)), r2(Math.max(...skulls)),
      g.members.some((m) => ELITE_TYPES.has(m.type)) ? 'Yes' : '', (where.get(g.id) ?? []).join(', ')]);
  }
  eg.push([], ['Posting'], ['Elite types: humans above', ENEMIES[POSTING.eliteAbove].name], ['Elite group weight outside Bounty Hunts', POSTING.eliteWeight], ['Elite group weight in Bounty Hunts', POSTING.eliteBountyWeight]);
  out['Enemy Groups'] = eg;

  // ---- Enemy Drops ------------------------------------------------------------------------
  const kindName: Record<LootItem['kind'], string> = { material: 'Material (sold at the Marketplace)', trophy: 'Trophy (gold at the city gate)', essence: 'Essence (sold at the Marketplace, or XP for a member)', valuable: 'Valuable (sold at the Marketplace)' };
  const ed: unknown[][] = [['Enemy', 'Enemy ID', 'AI', 'Level', 'Quest Gold for One', 'Drop', 'Kind', 'Count', 'Weight Each (kg)', 'Gold Each', 'XP Each', 'Enemy Total Gold', 'Enemy Total Weight (kg)', 'Total / Quest Gold', 'Gear Left']];
  for (const e of enemies) {
    const total = e.drops.reduce((n, x) => n + x.count * x.value, 0);
    const off = e.loadouts.some((l) => l.offhand);
    const left = !e.loadouts.length ? '' : e.adventurer ? `Weapon${off ? ', off hand' : ''} and armor, rolled ${LOOT.humanGear.tiersBelow} tier below an adventurer's average of ${r2(averageGearTier(e.level))}` : QUALITIES[e.gearQuality].enemyOnly ? `None (${QUALITIES[e.gearQuality].name})` : `Weapon${off ? ' and off hand' : ''}, ${QUALITIES[e.gearQuality].name}`;
    (e.drops.length ? e.drops : [undefined]).forEach((d, i) => ed.push([
      ...(i ? ['', '', '', '', ''] : [e.name, e.id, cap(e.ai), e.level, bounty(e.id, 1)]), ...(d ? [d.name, kindName[d.kind], d.count, d.kg, d.value, d.kind === 'essence' ? d.value * LOOT.essenceXp : ''] : ['', '', '', '', '', '']),
      ...(i ? ['', '', '', ''] : [total, r2(e.drops.reduce((n, x) => n + x.count * x.kg, 0)), r2(total / bounty(e.id, 1)), left]),
    ]));
  }
  ed.push([], ['Human Enemy', 'Enemy ID', 'AI', 'Level', 'Strength', ...Array.from({ length: LOOT.wanted.levels }, (_, i) => `Bounty, Wanted ${i + 1}`), 'Notes']);
  for (const e of enemies.filter((x) => x.ai === 'human')) {
    ed.push([e.name, e.id, cap(e.ai), e.level, r2(typeStrength(e.id)), ...Array.from({ length: LOOT.wanted.levels }, (_, i) => bounty(e.id, i + 1)), `Wanted ${LOOT.wanted.slaveFrom}+ can be registered as a slave.`]);
  }
  const v = LOOT.bounty;
  ed.push([], ['Bounty Formula Inputs'], ['Exponent (on Strength)', v.exponent], ['Factor', v.factor], ['Minimum (Gold)', v.min], ['Exponent (on Wanted Level)', LOOT.wanted.exponent], ['Wanted Levels', LOOT.wanted.levels], ['Slave From (Wanted Level)', LOOT.wanted.slaveFrom], [],
    ['Drops are set by hand (enemies.json). Every enemy leaves all of its drops, and its gear if the party could use it; a failed quest brings nothing home. An essence gives essenceXp x its gold in XP. Totals leave out the gear. Quest Gold for One: what a quest to fight one of them pays before travel, which is also a human\'s bounty at wanted level 1.'],
    ['Bounty = Factor x Strength^Exponent, rounded up, at least the minimum, x Wanted^Exponent. Strength: one of the type on its own (board.ts typeStrength).']);
  out['Enemy Drops'] = ed;

  writeFileSync('tools/sheet/out.json', JSON.stringify(out));
});
