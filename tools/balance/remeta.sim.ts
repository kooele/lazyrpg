// Recompute the model columns (meta.ts) of existing reports, e.g. after the model changed: BALANCE_REPORT=<name>[,<name>...].
import { readFileSync, writeFileSync } from 'node:fs';
import { test } from 'vitest';
import { cellMeta } from './meta';

test('remeta', () => {
  for (const name of (process.env.BALANCE_REPORT ?? '').split(',').filter(Boolean)) {
    const path = `tools/balance/out/${name}.json`;
    const r = JSON.parse(readFileSync(path, 'utf8'));
    r.summary = r.summary.map((s: Parameters<typeof cellMeta>[0]) => ({ ...s, ...cellMeta(s) }));
    writeFileSync(path, JSON.stringify(r));
  }
});
