// The quest board's mix: for each rank, the skulls, groups, places and typical levels of 400 generated quests, and for
// each half-skull band from 0.5 to 12, how many groups (and at how many places) can be posted at it (the variety rule:
// 3 or more groups).
//   npx vitest run --config tools/balance/vitest.config.ts tools/balance/questmix.sim.ts
import { test } from 'vitest';
import { RANKS } from '../../src/data/types';
import { dangerRating, makeQuest, pickEncounter, questDifficulty } from '../../src/game/board';
import { makeRng } from '../../src/game/character';

test('quest mix', () => {
  const out: string[] = [];
  for (const rank of [...RANKS].reverse()) {
    const qs = Array.from({ length: 400 }, (_, i) => makeQuest(rank, 1, makeRng(9000 + i)));
    const groups = new Map<string, number>();
    for (const q of qs) groups.set(q.group, (groups.get(q.group) ?? 0) + 1);
    const places = new Set(qs.map((q) => q.place));
    const sk = qs.map((q) => questDifficulty(q));
    const lv = qs.map((q) => q.stage);
    out.push(`${rank}: skulls ${Math.min(...sk).toFixed(1)}-${Math.max(...sk).toFixed(1)} (shown ${Math.min(...qs.map(dangerRating))}-${Math.max(...qs.map(dangerRating))}), levels ${Math.min(...lv)}-${Math.max(...lv)}, ${places.size} places; groups ${[...groups].sort((a, b) => b[1] - a[1]).map(([g, n]) => `${g} ${n}`).join(', ')}`);
  }
  for (let s = 0.5; s <= 12; s += 0.5) {
    const seen = new Map<string, Set<string>>();
    for (let i = 0; i < 200; i++) {
      const e = pickEncounter(s, [0, 99], 'subjugation', makeRng(i * 31 + 7));
      if (!seen.has(e.group)) seen.set(e.group, new Set());
      seen.get(e.group)!.add(e.place);
    }
    out.push(`${String(s).padStart(4)} skulls: ${seen.size} groups: ${[...seen].map(([g, ps]) => `${g} (${ps.size})`).join(', ')}`);
  }
  process.stdout.write(out.join('\n') + '\n');
});
