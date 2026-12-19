// Burst check: how much of each reference Adventurer's Health one basic hit of each enemy type takes, against the
// reference party of the type's duel level (after Defense and penetration).
//   npx vitest run --config tools/balance/vitest.config.ts tools/balance/burst.sim.ts
import { test } from 'vitest';
import { ENEMIES } from '../../src/data/enemies';
import { POWER, damagePerTurn, enemyFighter, referenceParty } from '../../src/game/power';

test('burst', () => {
  const out: string[] = [];
  for (const def of Object.values(ENEMIES)) {
    const L = def.level;
    const foe = enemyFighter(def.id);
    const ref = referenceParty(L);
    const share = ref.map((r) => damagePerTurn(foe.stats, r.stats.defense) / r.stats.health);
    out.push(`${def.id.padEnd(18)} L${String(L).padEnd(3)} hit / Health: ${POWER.referenceParty.slice(0, ref.length).map((b, i) => `${b} ${Math.round(share[i] * 100)}%`).join('  ')}`);
  }
  process.stdout.write(out.join('\n') + '\n');
});
