// Generates the static monster art in public/art/monsters as SVG files (crisp at any resolution).
//   node tools/generate-art.mjs
//
// People (adventurers and humanoid enemies) aren't pre-generated: the game draws them at runtime with
// src/art/unitArt.js, for each look or body model, weapon and armor. Monsters (rat, slime, wolf...) are
// monsters/<type id>.svg on a 96x80 canvas, facing right, feet at y = 76: the type's art.kind in its art.color
// (src/data/enemies.json), so tinted types (Dire Wolf) get their own sprite.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { monsterSvg } from '../src/art/unitArt.js';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const monsterRoot = join(repo, 'public', 'art', 'monsters');

mkdirSync(monsterRoot, { recursive: true });
const enemies = JSON.parse(readFileSync(join(repo, 'src', 'data', 'enemies.json'), 'utf8')).enemies;
let n = 0;
for (const [id, def] of Object.entries(enemies)) {
  if (!def.art?.kind || def.art.kind === 'human') continue;
  writeFileSync(join(monsterRoot, `${id}.svg`), monsterSvg(def.art.kind, def.art.color ?? '#888888'));
  n++;
}
console.log(`Wrote ${n} monster sprites to ${monsterRoot}`);
