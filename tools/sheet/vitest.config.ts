import { defineConfig } from 'vitest/config';

// The spreadsheet export only; kept out of npm test.
export default defineConfig({ test: { include: ['tools/sheet/**/*.sim.ts'] } });
