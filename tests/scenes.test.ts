import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const DIR = 'src/scenes';

describe('starting a battle', () => {
  // Phaser keeps a scene's last data when it's started without any, so a quest battle started bare after a road
  // encounter (or a showmatch, or a Quick Battle) would be taken for another of those.
  it('always says which kind of battle it is', () => {
    const starts = readdirSync(DIR).filter((f) => f.endsWith('.ts')).flatMap((f) =>
      [...readFileSync(`${DIR}/${f}`, 'utf8').matchAll(/scene\.start\('Battle'([^)]*)\)/g)].map((m) => ({ file: f, data: m[1] })));
    expect(starts.length).toBeGreaterThan(0);
    expect(starts.filter((s) => !/^,\s*\{/.test(s.data))).toEqual([]);
  });
});
