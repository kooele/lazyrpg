import { describe, expect, it } from 'vitest';
import { fixLook, randomFaceShape, randomFacialHair, randomLook } from '../src/game/people';
import { makeRng } from '../src/game/character';
import { FACE_COUNT, FACE_SHAPES, FACIAL_HAIR, HAIR_STYLES } from '../src/data/types';
import { FACE_NAMES, HAIR_NAMES } from '../src/game/people';
import { FACES, HAIR_ART, HEAD_SHAPES, figureSvg, lookModel } from '../src/art/unitArt';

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

describe('facial hair', () => {
  it('generated men are about 40% clean-shaven and 20% each of stubble, beard and moustache', () => {
    const rng = makeRng(11);
    const counts: Record<string, number> = { none: 0, stubble: 0, beard: 0, moustache: 0 };
    for (let i = 0; i < 20000; i++) counts[randomFacialHair(rng)]++;
    expect(counts.none / 20000).toBeCloseTo(0.4, 1);
    for (const k of ['stubble', 'beard', 'moustache']) expect(counts[k] / 20000).toBeCloseTo(0.2, 1);
  });

  it('only men get facial hair, and it goes when a look turns female', () => {
    const rng = makeRng(5);
    for (let i = 0; i < 50; i++) {
      expect(FACIAL_HAIR).toContain(randomLook(rng, 'male').facial);
      expect(randomLook(rng, 'female').facial).toBeUndefined();
    }
    expect(fixLook({ ...randomLook(rng, 'male'), facial: 'beard', sex: 'female' }).facial).toBeUndefined();
  });

  it('every option draws, and each one changes the picture', () => {
    const svgs = FACIAL_HAIR.map((facial) => figureSvg('t', lookModel({ sex: 'male', skin: 'light', face: 1, facial, hair: 'crewCut', hairColor: 'brown' }, '#3d7be0', 'unarmed'), 'unarmed'));
    for (const svg of svgs) expect(svg).not.toMatch(/NaN|undefined/);
    expect(new Set(svgs).size).toBe(FACIAL_HAIR.length);
  });
});

describe('hair styles', () => {
  it('every style has a name and its own art, and draws', () => {
    for (const sex of ['male', 'female'] as const) {
      const arts = new Set<string>();
      for (const hair of HAIR_STYLES[sex]) {
        expect(HAIR_NAMES[hair]).toBeTruthy();
        const art = (HAIR_ART as Record<string, string>)[hair];
        expect(art).toBeTruthy();
        arts.add(art);
        const svg = figureSvg('t', lookModel({ sex, skin: 'light', face: 1, hair, hairColor: 'brown' }, '#3d7be0', 'unarmed'), 'unarmed');
        expect(svg).not.toMatch(/NaN|undefined/);
      }
      expect(arts.size).toBe(HAIR_STYLES[sex].length);
    }
  });
});

describe('expressions', () => {
  it('the creator offers every expression, with its name', () => {
    for (const sex of ['male', 'female'] as const) {
      expect(FACES[sex]).toHaveLength(FACE_COUNT);
      expect(FACE_NAMES[sex]).toEqual(FACES[sex].map((f) => f.name));
    }
  });
});
