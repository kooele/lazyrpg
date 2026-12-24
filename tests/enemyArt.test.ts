// Enemy art: every monster type's sprite on disk is what the generator draws for its kind and colour, every kind has a
// body of its own, foes drawn as people have bodies and heights of their own, and every figure is an image a browser loads.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ENEMIES } from '../src/data/enemies';
import { MONSTER_KINDS } from '../src/data/types';
import { ART_WEAPONS, BANDITS, HUMANOIDS, MODELS, dressedModel, figureSvg, monsterSvg } from '../src/art/unitArt';

/** The text of every XML comment in `svg`. */
const comments = (svg: string) => [...svg.matchAll(/<!--([\s\S]*?)-->/g)].map((m) => m[1]);

describe('enemy art', () => {
  it('every monster type has its sprite on disk, as generated from its kind and colour', () => {
    for (const d of Object.values(ENEMIES)) {
      if (d.art.kind === 'human') continue;
      const file = `public/art/monsters/${d.id}.svg`;
      expect(existsSync(file), file).toBe(true);
      expect(readFileSync(file, 'utf8'), `${file} is stale: run node tools/generate-art.mjs`).toBe(monsterSvg(d.art.kind, d.art.color ?? '#888888'));
    }
  });

  it('every monster kind draws a body of its own', () => {
    const kinds = MONSTER_KINDS.filter((k) => k !== 'human');
    const drawn = kinds.map((k) => monsterSvg(k, '#8a6a4a'));
    drawn.forEach((svg, i) => {
      expect(svg, kinds[i]).not.toMatch(/NaN|undefined/);
      expect(svg, kinds[i]).not.toContain('<g transform="translate(0 0)"></g>');
    });
    expect(new Set(drawn).size).toBe(kinds.length);
  });

  it('beastmen, kobolds, lizardfolk, hobgoblins and the walking dead have body models of their own', () => {
    const shared = ['g1', 'g2', 'o1', 'o2', 's1', 's2'];
    for (const id of ['kobold', 'lizardfolk', 'gnoll', 'bugbear', 'hobgoblin', 'zombie', 'ghoul', 'wight', 'vampire_spawn', 'vampire', 'death_knight']) {
      const models = ENEMIES[id].art.models ?? [];
      expect(models.length, id).toBeGreaterThan(0);
      for (const m of models) expect(shared, `${id}: ${m}`).not.toContain(m);
    }
  });

  it('no monster is drawn on a person\'s body, and each species has a build of its own', () => {
    const species: Record<string, string> = {};
    for (const d of Object.values(ENEMIES)) {
      if (d.art.kind !== 'human') continue;
      for (const m of d.art.models ?? []) {
        const body = HUMANOIDS[m]?.body as string | undefined;
        expect(!!body, `${d.id}: ${m}`).toBe(d.category !== 'human');
        if (body) species[d.id] = body;
      }
    }
    // Officers share their soldiers' body.
    expect(species.hobgoblin_captain).toBe(species.hobgoblin);
    expect(species.orc_warchief).toBe(species.orc);
    expect(new Set(Object.values(species)).size).toBe(Object.keys(species).length - 2);
  });

  it('species stand at their own heights: goblins below people, orcs above them, giants above all', () => {
    const h = (id: string) => ENEMIES[id].art.scale ?? 1;
    for (const d of Object.values(ENEMIES)) if (d.category === 'human') expect(h(d.id), d.id).toBe(1);
    const order = ['kobold', 'goblin', 'bandit', 'orc', 'bugbear', 'orc_warchief'];
    for (let i = 1; i < order.length; i++) expect(h(order[i]), `${order[i]} over ${order[i - 1]}`).toBeGreaterThan(h(order[i - 1]));
    expect(h('hill_giant')).toBeGreaterThan(h('ogre'));
  });

  it('every foe drawn as a person loads as an image, armed or not', () => {
    for (const d of Object.values(ENEMIES)) {
      if (d.art.kind !== 'human') continue;
      for (const m of d.art.models ?? []) {
        expect(MODELS[m] ?? BANDITS[m] ?? HUMANOIDS[m], `${d.id}: ${m}`).toBeDefined();
        for (const w of ['', ...ART_WEAPONS]) {
          // The texture key goes into the SVG's comment: an unarmed figure's is "model-z1--clothes".
          const svg = figureSvg(`model-${m}-${w}-clothes`, dressedModel(m, 'clothes', w), w);
          expect(svg, `${d.id} ${m} ${w}`).not.toMatch(/NaN|undefined/);
          for (const c of comments(svg)) expect(c, `${d.id} ${m} "${w}"`).not.toContain('--');
        }
      }
    }
  });
});
