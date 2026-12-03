import { describe, expect, it } from 'vitest';
import { randomFaceShape, randomLook } from '../src/game/people';
import { makeRng } from '../src/game/character';
import { FACE_SHAPES } from '../src/data/types';
import { FACES, HEAD_SHAPES, figureSvg, lookModel } from '../src/art/unitArt';

describe('face shapes', () => {
  it('generated people are about 50% normal, 30% narrow, 20% wide', () => {
    const rng = makeRng(7);
    const counts: Record<string, number> = { normal: 0, narrow: 0, wide: 0 };
    for (let i = 0; i < 20000; i++) counts[randomFaceShape(rng)]++;
    expect(counts.normal / 20000).toBeCloseTo(0.5, 1);
    expect(counts.narrow / 20000).toBeCloseTo(0.3, 1);
    expect(counts.wide / 20000).toBeCloseTo(0.2, 1);
  });

  it('random looks carry a face shape', () => {
    expect(FACE_SHAPES).toContain(randomLook(makeRng(3)).faceShape);
  });

  it('every sex has every shape, and every shape and expression draws', () => {
    for (const sex of ['male', 'female'] as const) {
      for (const shape of FACE_SHAPES) {
        expect(HEAD_SHAPES[sex][shape]).toBeDefined();
        FACES[sex].forEach((_, i) => {
          const svg = figureSvg('t', lookModel({ sex, skin: 'light', face: i + 1, faceShape: shape, hair: 'crewCut', hairColor: 'brown' }, '#3d7be0', 'unarmed'), 'unarmed');
          expect(svg).not.toMatch(/NaN|undefined/);
        });
      }
    }
  });
});
