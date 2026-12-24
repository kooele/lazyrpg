// Idle and walking motion (src/ui/gait.ts): monsters don't stand or walk like people, and no pose strays off its tile.
import { describe, expect, it } from 'vitest';
import { ENEMIES } from '../src/data/enemies';
import { GAITS, gaitOf, poseOf } from '../src/ui/gait';

describe('gaits', () => {
  it('only people move like people', () => {
    expect(gaitOf(null)).toBe('person');
    for (const d of Object.values(ENEMIES)) expect(gaitOf(d.id) === 'person', d.id).toBe(d.category === 'human');
  });

  it('every pose is a small move about the feet', () => {
    for (const [id, gait] of Object.entries(GAITS)) {
      expect(gait.stepMs, id).toBeGreaterThanOrEqual(80);
      expect(gait.stepMs, id).toBeLessThanOrEqual(200);
      for (let i = 0; i < 400; i++) {
        for (const walking of [0, 0.5, 1]) {
          const p = poseOf(gait, i * 0.037, i * 0.05, walking);
          expect(Math.abs(p.ahead), id).toBeLessThanOrEqual(0.05);
          expect(p.up, id).toBeGreaterThanOrEqual(0);
          expect(p.up, id).toBeLessThanOrEqual(0.16);
          expect(Math.abs(p.lean), id).toBeLessThanOrEqual(17);
          for (const v of [p.wide, p.tall]) expect(Math.abs(v - 1), id).toBeLessThanOrEqual(0.2);
        }
      }
    }
  });
});
