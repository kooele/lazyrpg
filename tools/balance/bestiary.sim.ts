// Measures the enemy rework's draft roster (docs/plans/enemy-rework.json) and writes its tables into
// docs/plans/enemy-rework.md, between <!-- bestiary:NAME --> and <!-- /bestiary:NAME -->.
//
//   npx vitest run --config tools/balance/vitest.config.ts tools/balance/bestiary.sim.ts
//   (BESTIARY_WRITE=0 to only print)
//
// The model and the roster are in bestiary.ts; the adventurers' skill factors come from bestiary-battles.sim.ts.
// For each type: Duel (the level of one adventurer who is its even match: the geometric mean of the power ratios of
// the Guardian, Caster, Archer and Cleric reference builds alone against it), Soldiers (how many of the unit type, a
// level-8 Mercenary, it is worth) and Alone (the skulls of a quest against one of it). Each group is a template (each
// member from its smallest to its largest count) and is measured at every mix it allows (at most 24 enemies).
import { readFileSync, writeFileSync } from 'node:fs';
import { test } from 'vitest';
import { GUILD } from '../../src/data/guild';
import { RANKS } from '../../src/data/types';
import { ENEMIES, usualGroup } from '../../src/data/enemies';
import { powerRatio, questFighters, questThreat, referenceParty, skullsOfThreat, winChance } from '../../src/game/power';
import { QUEST_SITES, REGION_EDGES, tripDays } from '../../src/data/region';
import { DOC, FACTORS, WORLD_DOC, calibrate, curve, duelLevel, eliteTypes, locationWeights, loadRoster, party, ratio, replaceSection, score, skullsAtLevel, skullsOf, typicalLevel, worth, type GroupDef } from './bestiary';

/** The ranks that post quests at these skulls. */
const ranksFor = (s: number) => RANKS.filter((r) => s >= GUILD.quests[r].skulls[0] - 1e-9 && s <= GUILD.quests[r].skulls[1] + 1e-9);

const f1 = (v: number) => v.toFixed(1);
const fmtWorth = (w: number) => (w >= 10 ? w.toFixed(0) : w >= 1 ? w.toFixed(1) : w.toFixed(2));
const fmtLevel = (L: number) => (L < 1 ? 'below 1' : L > 25 ? '25+' : L.toFixed(0));
const fmtSkulls = (s: number) => (s < 0.5 ? 'under 0.5' : f1(s));

test('bestiary', () => {
  const calibration = calibrate();
  const { R, unit, solved, fighter } = loadRoster();

  // ---- types ----
  const typeRows: Record<string, string[]> = {};
  const abilityLines: Record<string, string[]> = {};
  const measured: Record<string, { duel: number; worth: number; alone: number }> = {};
  for (const [id, t] of Object.entries(R.types)) {
    const f = fighter(id);
    const s = f.stats;
    const m = { duel: duelLevel([f]), worth: worth(f, unit), alone: skullsOf([f]) };
    measured[id] = m;
    const pen = [s.pPenPct ? `${s.pPenPct}% P` : '', s.mPenPct ? `${s.mPenPct}% M` : ''].filter(Boolean).join(', ') || '–';
    const name = t.adventurer ? `${t.name} (Lv ${t.adventurer.level})` : t.name;
    (typeRows[t.cat] ??= []).push(`| ${name} | ${s.health} | ${s.pAtk || '–'} | ${s.mAtk || '–'} | ${s.defense} | ${s.resist} | ${s.movement} | ${pen} | ${fmtLevel(m.duel)} | ${fmtWorth(m.worth)} | ${fmtSkulls(m.alone)} |`);
    const abil = t.abilities.map((a) => {
      const how = a.mechanic ? `new mechanic: ${a.mechanic}` : a.skill ? `\`${a.skill}\`` : 'new skill';
      return `*${a.name}*: ${a.does} (${how})`;
    }).join('; ');
    const extra = [t.size, t.ai, t.loadouts ? `loadouts ${t.loadouts}` : '', t.tags?.includes('evil') ? 'Evil' : ''].filter(Boolean).join(', ');
    (abilityLines[t.cat] ??= []).push(`- **${t.name}** (${extra}). ${abil}.`);
  }
  const head = '| Enemy | Health | P.Atk | M.Atk | Def | Res | Move | Pen | Duel | Soldiers | Alone |\n|---|---|---|---|---|---|---|---|---|---|---|';
  const typesMd = Object.entries(R.categories).filter(([c]) => typeRows[c]).map(([c, title]) =>
    `### ${title}\n\n${head}\n${typeRows[c].join('\n')}\n\n${abilityLines[c].join('\n')}`).join('\n\n');

  // ---- the worth ladder ----
  const bands: [number, number, string][] = [[0, 0.1, 'under 0.1'], [0.1, 0.3, '0.1–0.3'], [0.3, 0.6, '0.3–0.6'], [0.6, 1.5, '0.6–1.5'], [1.5, 5, '1.5–5'], [5, 20, '5–20'], [20, Infinity, '20+']];
  const ladderMd = '| Worth in Soldiers | Enemies |\n|---|---|\n' + bands.map(([lo, hi, label]) => {
    const names = Object.entries(measured).filter(([, m]) => m.worth >= lo && m.worth < hi).sort((a, b) => a[1].worth - b[1].worth)
      .map(([id, m]) => `${R.types[id].name} (${fmtWorth(m.worth)})`);
    return names.length ? `| ${label} | ${names.join(', ')} |` : '';
  }).filter(Boolean).join('\n');

  // ---- groups: every mix the template allows, sorted by skulls (the first all smallest, the last all largest) ----
  const elites = eliteTypes(R);
  interface Mix { counts: number[]; level: number; skulls: number; n: number; elite: boolean }
  const groupMixes: Record<string, Mix[]> = {};
  for (const [gid, g] of Object.entries(R.groups)) {
    if (g.members.reduce((t, [, , hi]) => t + hi, 0) > 24) throw new Error(`${gid}: its largest mix has more than 24 enemies`);
    let mixes: number[][] = [[]];
    for (const [, lo, hi] of g.members) mixes = mixes.flatMap((m) => Array.from({ length: hi - lo + 1 }, (_, i) => [...m, lo + i]));
    const out: Mix[] = [];
    for (const counts of mixes) {
      const n = counts.reduce((a, b) => a + b, 0);
      if (n === 0) continue;
      const level = typicalLevel(g.members.flatMap(([id], j) => Array.from({ length: counts[j] }, () => fighter(id))));
      out.push({ counts, level, skulls: skullsAtLevel(level), n, elite: g.members.some(([id], j) => counts[j] > 0 && elites.has(id)) });
    }
    groupMixes[gid] = out.sort((a, b) => a.skulls - b.skulls);
  }
  const describe = (g: GroupDef, counts: number[]) => g.members.map(([id], j) => counts[j] ? `${counts[j]} ${R.types[id].name}` : '').filter(Boolean).join(' + ');
  const groupList = Object.entries(R.groups).map(([gid, g]) => {
    const mixes = groupMixes[gid];
    return { gid, g, mixes, lo: mixes[0], hi: mixes[mixes.length - 1], elite: mixes.every((m) => m.elite) };
  }).sort((a, b) => a.lo.skulls - b.lo.skulls);
  const span = (a: string, b: string) => (a === b ? a : `${a}–${b}`);
  const rankSpan = (lo: number, hi: number) => {
    const rs = RANKS.filter((r) => GUILD.quests[r].skulls[0] <= hi + 0.25 && GUILD.quests[r].skulls[1] >= lo - 0.25);
    return rs.length ? `${rs[rs.length - 1]}${rs.length > 1 ? `–${rs[0]}` : ''}` : '–';
  };
  // ---- where each group lives (locations, by its share of each one's weight) ----
  const weights = locationWeights(R);
  const siteIds = new Set(QUEST_SITES.map((n) => n.id));
  for (const [loc, w] of Object.entries(weights)) {
    if (!siteIds.has(loc)) throw new Error(`locations: ${loc} is not a quest site of src/data/region.ts`);
    for (const gid of Object.keys(w)) if (!R.groups[gid]) throw new Error(`locations.${loc}: unknown group ${gid}`);
  }
  for (const n of QUEST_SITES) if (!weights[n.id]) throw new Error(`locations: no groups for ${n.id}`);
  const siteName = (id: string) => QUEST_SITES.find((n) => n.id === id)!.name.replace(/^the Arch City /, 'the ');
  const capFirst = (t: string) => t[0].toUpperCase() + t.slice(1);
  const foundAt = (gid: string) => {
    const shares = Object.entries(weights).filter(([, w]) => w[gid]).map(([loc, w]) => ({ loc, share: w[gid] / Object.values(w).reduce((a, b) => a + b, 0) }))
      .sort((a, b) => b.share - a.share);
    if (!shares.length) throw new Error(`group ${gid} is found at no location`);
    return capFirst(shares.map(({ loc }) => siteName(loc)).join(', '));
  };
  const groupsMd = '| Group | Found At | Smallest | Largest | Skulls | Typical for Lv | Ranks | Outside Bounty Hunts |\n|---|---|---|---|---|---|---|---|\n' +
    groupList.map(({ gid, g, lo, hi, elite }) => `| ${g.name} | ${foundAt(gid)} | ${describe(g, lo.counts)} | ${describe(g, hi.counts)} | ${span(fmtSkulls(lo.skulls), fmtSkulls(hi.skulls))} | ${span(fmtLevel(lo.level), fmtLevel(hi.level))} | ${rankSpan(lo.skulls, hi.skulls)} | ${elite ? 'Very Rare' : 'Common'} |`).join('\n');

  // ---- coverage: the groups with a mix within a quarter skull of each half skull (common ones, then elite ones) ----
  const covRows: string[] = [];
  const thin: number[] = [];
  const near = (m: Mix, s: number) => Math.abs(Math.max(0.5, m.skulls) - s) <= 0.25 + 1e-9;
  for (let s = 0.5; s <= GUILD.quests.S.skulls[1] + 1e-9; s += 0.5) {
    const fits = groupList.filter(({ mixes }) => mixes.some((m) => !m.elite && near(m, s)));
    const rare = groupList.filter(({ mixes }) => mixes.some((m) => m.elite && near(m, s)));
    if (fits.length < 3) thin.push(s);
    // Each fitting group counts once, at its weight: the chance a quest at these skulls is an elite group's.
    const w = R.posting.eliteWeight * rare.length;
    const chance = rare.length ? `1 in ${Math.round((fits.length + w) / w)}` : '–';
    covRows.push(`| ${s.toFixed(1)} | ${ranksFor(s).reverse().join(', ') || '–'} | ${fits.length} | ${fits.map(({ g }) => g.name).join(', ')} | ${rare.map(({ g }) => g.name).join(', ') || '–'} | ${chance} |`);
  }
  const coverageMd = '| Skulls | Ranks | Groups | Common | Very Rare Outside Bounty Hunts | Elite Quests |\n|---|---|---|---|---|---|\n' + covRows.join('\n');

  // ---- examples: for some party levels, typical quests from different groups (common mixes) ----
  const exRows: string[] = [];
  for (const L of [1, 3, 5, 8, 10, 12, 15, 18, 20, 25]) {
    const picks = groupList.map(({ g, mixes }) => {
      const common = mixes.filter((m) => !m.elite);
      if (!common.length) return null;
      const best = common.reduce((a, b) => (Math.abs(b.level - L) < Math.abs(a.level - L) ? b : a));
      return { g, best, off: Math.abs(best.level - L) };
    }).filter((x): x is NonNullable<typeof x> => !!x && x.off <= 0.75).sort((a, b) => a.off - b.off).slice(0, 6);
    exRows.push(`| ${L} | ${f1(skullsAtLevel(L))} | ${picks.map(({ g, best }) => describe(g, best.counts)).join('; ')} |`);
  }
  const examplesMd = '| Party Lv | Skulls | Typical Quests |\n|---|---|---|\n' + exRows.join('\n');

  // ---- what skulls mean: the reference party's expected score at skulls around its typical quest, today and rework ----
  const meaningLevels = [2, 5, 10, 15, 20, 25];
  const offsets = [-2, -1, 0, 1, 2];
  const todaySamples: { s: number; sc: number[] }[] = [];
  for (const [t, d] of Object.entries(ENEMIES)) for (let L = d.levels[0]; L <= d.levels[1]; L++) for (const m of [0.5, 0.75, 1, 1.33, 1.75, 2.5]) {
    const q = { stage: L, count: m * usualGroup(t, L), foes: [t] };
    const foes = questFighters(q, { smooth: true });
    todaySamples.push({ s: skullsOfThreat(questThreat(q, { smooth: true })), sc: meaningLevels.map((P) => winChance(powerRatio(referenceParty(P), foes))) });
  }
  const reworkSamples = groupList.flatMap(({ g, mixes }) => mixes.map((m) => {
    const fs = g.members.flatMap(([id], j) => Array.from({ length: m.counts[j] }, () => fighter(id)));
    return { s: m.skulls, sc: meaningLevels.map((P) => score(ratio(party(P), fs))) };
  }));
  const avgAt = (set: { s: number; sc: number[] }[], sk: number, i: number) => {
    const close = set.filter((x) => Math.abs(x.s - sk) <= 0.25);
    return close.length ? `${Math.round((close.reduce((t, x) => t + x.sc[i], 0) / close.length) * 100)}%` : '–';
  };
  const meaningMd = `| Party Lv | Typical Skulls | ${offsets.map((o) => (o ? `${o > 0 ? '+' : '−'}${Math.abs(o)} Skull${Math.abs(o) > 1 ? 's' : ''}` : 'Typical')).join(' | ')} |\n|---|---|${offsets.map(() => '---').join('|')}|\n` +
    meaningLevels.map((P, i) => {
      const typ = skullsAtLevel(P);
      return `| ${P} | ${f1(typ)} | ${offsets.map((o) => (typ + o < 0.5 ? '–' : `${avgAt(todaySamples, typ + o, i)} / ${avgAt(reworkSamples, typ + o, i)}`)).join(' | ')} |`;
    }).join('\n');

  // ---- the world: each location's groups, and what each rank can be sent to (world-rework.md) ----
  // A quest of a rank picks a location whose trip fits the rank's days and that has a common group fitting its skulls
  // (each such location alike), then a group there by the location's weights (elite ones at posting.eliteWeight of
  // theirs, so a location where only elites fit is left for Bounty Hunts).
  const byId = Object.fromEntries(groupList.map((x) => [x.gid, x]));
  const reach = (id: string) => {
    const es = REGION_EDGES.filter((e) => e.a === id || e.b === id);
    return es.some((e) => e.streets !== undefined) ? 'Streets' : es.some((e) => e.sea !== undefined) ? 'Sea' : es.some((e) => !e.path) ? 'Road' : 'Path';
  };
  const HABITAT: Record<string, string> = { city: 'City', road: 'Road', farmland: 'Farmland', forest: 'Forest', hills: 'Hills', mountains: 'Mountains', ruin: 'Ruin', coast: 'Coast', island: 'Island', graveyard: 'Graveyard' };
  const rankDays = (r: (typeof RANKS)[number]) => GUILD.quests[r].days as [number, number];
  const fits = (gid: string, s: number, elite: boolean) => byId[gid].mixes.some((m) => m.elite === elite && near(m, s));
  const locRows = QUEST_SITES.map((n) => {
    const w = weights[n.id];
    const days = tripDays(n.id);
    const groups = Object.entries(w).sort((a, b) => b[1] - a[1]);
    const all = groups.flatMap(([gid]) => byId[gid].mixes.filter((m) => !m.elite));
    const lo = Math.min(...all.map((m) => m.skulls)), hi = Math.max(...all.map((m) => m.skulls));
    const ranks = [...RANKS].reverse().filter((r) => {
      const [d0, d1] = rankDays(r), [s0, s1] = GUILD.quests[r].skulls;
      return days >= d0 && days <= d1 && all.some((m) => m.skulls >= s0 - 0.25 && m.skulls <= s1 + 0.25);
    });
    const list = groups.map(([gid, wt]) => `${byId[gid].g.name} ${wt}${byId[gid].elite ? ' (elite)' : ''}`).join(', ');
    return `| ${capFirst(n.name)} | ${HABITAT[n.habitat ?? 'road']} | ${n.inCity ? 'In the City' : `${days}`} | ${reach(n.id)} | ${span(fmtSkulls(lo), fmtSkulls(hi))} | ${ranks.join(', ') || '–'} | ${list} |`;
  });
  const locationsMd = '| Location | Habitat | Days | Reached By | Skulls | Ranks | Groups (Weight) |\n|---|---|---|---|---|---|---|\n' + locRows.join('\n');
  const worldRows: string[] = [];
  const worldThin: string[] = [];
  for (const r of [...RANKS].reverse()) {
    const [d0, d1] = rankDays(r), [s0, s1] = GUILD.quests[r].skulls;
    for (let sk = Math.ceil(s0 * 2) / 2; sk <= s1 + 1e-9; sk += 0.5) {
      const locs = QUEST_SITES.filter((n) => tripDays(n.id) >= d0 && tripDays(n.id) <= d1).map((n) => {
        const w = weights[n.id];
        const common = Object.keys(w).filter((gid) => fits(gid, sk, false));
        const rare = Object.keys(w).filter((gid) => fits(gid, sk, true));
        const total = common.reduce((t, gid) => t + w[gid], 0) + rare.reduce((t, gid) => t + w[gid] * R.posting.eliteWeight, 0);
        return { n, common, rare, elite: total ? rare.reduce((t, gid) => t + w[gid] * R.posting.eliteWeight, 0) / total : 0 };
      }).filter((x) => x.common.length);
      const groups = new Set(locs.flatMap((x) => x.common));
      if (groups.size < 3 || locs.length < 2) worldThin.push(`${r} ${sk}`);
      const elite = locs.length ? locs.reduce((t, x) => t + x.elite, 0) / locs.length : 0;
      worldRows.push(`| ${r} | ${sk.toFixed(1)} | ${locs.length} | ${groups.size} | ${elite > 0 ? `1 in ${Math.round(1 / elite)}` : '–'} | ${locs.map((x) => capFirst(siteName(x.n.id))).join(', ')} |`);
    }
  }
  const worldCoverageMd = '| Rank | Skulls | Locations | Groups | Elite Quests | Where |\n|---|---|---|---|---|---|\n' + worldRows.join('\n');

  // ---- skill factors (measured in battle, bestiary-battles.json) ----
  const levels = [...new Set(Object.values(FACTORS.builds).flatMap((m) => Object.keys(m).map(Number)))].sort((a, b) => a - b);
  const cap = (b: string) => b[0].toUpperCase() + b.slice(1);
  const factorHead = `| Build | ${levels.map((L) => `Lv ${L}`).join(' | ')} |\n|---|${levels.map(() => '---').join('|')}|`;
  const factorsMd = levels.length ? [
    `${factorHead}\n${Object.entries(FACTORS.builds).map(([b, m]) => `| ${cap(b)} | ${levels.map((L) => m[L]?.toFixed(2) ?? '–').join(' | ')} |`).join('\n')}`,
    ...(FACTORS.plain ? [`What skills and passives add (with them, against without):\n\n${factorHead}\n${Object.entries(FACTORS.plain).map(([b, m]) => `| ${cap(b)} | ${levels.map((L) => {
      const x = FACTORS.builds[b]?.[L] / m[L] - 1;
      return Number.isFinite(x) ? `${x >= 0 ? '+' : '−'}${Math.abs(Math.round(x * 100))}%` : '–';
    }).join(' | ')} |`).join('\n')}`] : []),
    `Human types (each its own adventurer, talent C): ${Object.entries(R.types).filter(([id, t]) => t.adventurer && FACTORS.types[id]).map(([id, t]) => `${t.name} ${FACTORS.types[id].toFixed(2)}`).join(', ')}.`,
  ].join('\n\n') : '(not measured yet: run bestiary-battles.sim.ts with PART=factors)';

  // ---- console summary for tuning ----
  console.log(`win curve intercept ${curve.a.toFixed(3)} (power.ts ${GUILD.strength.winCurve.a}); today's usual groups keep their skulls within ${calibration.toFixed(2)} on average`);
  for (const [id, m] of Object.entries(measured)) console.log(id.padEnd(20), 'duel', f1(m.duel).padStart(5), 'worth', fmtWorth(m.worth).padStart(5), 'alone', f1(m.alone).padStart(5), solved[id] ? `hp ${solved[id].health} atk ${solved[id].pAtk}/${solved[id].mAtk}` : '');
  for (const { g, lo, hi, mixes } of groupList) console.log(g.name.padEnd(26), `${mixes.length} mixes`.padEnd(10), `${lo.n}:${f1(lo.skulls)} .. ${hi.n}:${f1(hi.skulls)}`);
  console.log('thin skulls (fewer than 3 groups):', thin.join(', ') || 'none');
  console.log('thin rank skulls on the map (fewer than 3 groups or 2 locations):', worldThin.join('; ') || 'none');

  if (process.env.BESTIARY_WRITE !== '0') {
    let doc = readFileSync(DOC, 'utf8');
    doc = replaceSection(doc, 'ladder', ladderMd);
    doc = replaceSection(doc, 'factors', factorsMd);
    doc = replaceSection(doc, 'types', typesMd);
    doc = replaceSection(doc, 'groups', groupsMd);
    doc = replaceSection(doc, 'coverage', coverageMd);
    doc = replaceSection(doc, 'examples', examplesMd);
    doc = replaceSection(doc, 'meaning', meaningMd);
    doc = replaceSection(doc, 'calibration', `${curve.a.toFixed(2)} (today ${GUILD.strength.winCurve.a}); today's enemies' usual groups then keep their skulls within ${calibration.toFixed(1)} on average`, true);
    writeFileSync(DOC, doc);
    let world = readFileSync(WORLD_DOC, 'utf8');
    world = replaceSection(world, 'locations', locationsMd);
    world = replaceSection(world, 'coverage', worldCoverageMd);
    writeFileSync(WORLD_DOC, world);
  }
});
