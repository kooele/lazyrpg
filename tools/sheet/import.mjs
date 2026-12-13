// npm run sheet:import -- <file.csv> [--dry-run]: runs import.sim.ts with the file (vitest loads the game's TypeScript).
import { spawnSync } from 'node:child_process';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
if (!file) {
  console.error('Usage: npm run sheet:import -- <Skill Data.csv> [--dry-run]');
  process.exit(1);
}
const env = { ...process.env, SHEET_CSV: file, ...(args.includes('--dry-run') ? { SHEET_DRY_RUN: '1' } : {}) };
const r = spawnSync('npx', ['vitest', 'run', '--config', 'tools/sheet/vitest.config.ts', 'tools/sheet/import.sim.ts', '--silent=false', '--reporter=dot'], { stdio: 'inherit', env });
process.exit(r.status ?? 1);
