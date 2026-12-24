// Effects lying on battle tiles (fire, frost, rain), shown from textures made once per look: a few versions of the tile,
// each in the frames of its flicker. A forest fire can cover dozens of tiles, and drawn live every flame of it would be
// worked out again each frame (see docs/performance.md).
import type Phaser from 'phaser';
import { EFFECT_HEADROOM, drawBurningLine, drawEffectTile, type EffectLook } from '../art/effectArt';
import { tileRand } from '../art/paint';
import { UI_SCALE } from './widgets';

/** How many frames an effect flickers through. */
export const EFFECT_FRAMES = 8;
const VERSIONS = 4;

/** A tile's effect, or cover on fire along a line: `lineAcross` from its left end, `lineDown` from its upper one. */
export type EffectTileLook = EffectLook | 'lineAcross' | 'lineDown';

/** One to show, by its tile's (or line's) top left corner. */
export interface EffectTile { look: EffectTileLook; x: number; y: number; px: number; py: number }

/** The texture with a look's versions (down) and frames (across), a tile of `size` each with room around it. */
function sheet(scene: Phaser.Scene, look: EffectTileLook, size: number): { key: string; cell: number; pad: number } | null {
  const pad = Math.ceil(size * EFFECT_HEADROOM);
  const cell = Math.ceil((size + pad * 2) * UI_SCALE);
  const key = `effect-${look}-${size}`;
  if (scene.textures.exists(key)) return { key, cell, pad };
  const dt = scene.textures.addDynamicTexture(key, cell * EFFECT_FRAMES, cell * VERSIONS);
  if (!dt) return null;
  const g = scene.make.graphics({}, false).setScale(UI_SCALE);
  for (let v = 0; v < VERSIONS; v++) {
    for (let f = 0; f < EFFECT_FRAMES; f++) {
      const x = (f * cell) / UI_SCALE + pad;
      const y = (v * cell) / UI_SCALE + pad;
      if (look === 'lineAcross') drawBurningLine(g, x, y, x + size, y, size, v, f / EFFECT_FRAMES);
      else if (look === 'lineDown') drawBurningLine(g, x, y, x, y + size, size, v, f / EFFECT_FRAMES);
      else drawEffectTile(g, look, x, y, size, v * 7 + 3, v * 5 + 1, f / EFFECT_FRAMES);
      dt.add(`${v}:${f}`, 0, f * cell, v * cell, cell, cell);
    }
  }
  dt.draw(g).render();
  g.destroy();
  return { key, cell, pad };
}

/** The effects on a battle's map: images in `layer`, reused as effects come and go. */
export class EffectTiles {
  private readonly shown: { img: Phaser.GameObjects.Image; version: number }[] = [];

  constructor(private readonly scene: Phaser.Scene, private readonly layer: Phaser.GameObjects.Container, private readonly size: number) {}

  /** Show these and nothing else. */
  show(tiles: EffectTile[], frame: number): void {
    tiles.forEach((t, i) => {
      const s = sheet(this.scene, t.look, this.size);
      if (!s) return;
      const version = Math.floor(tileRand(t.x, t.y, 7)() * VERSIONS);
      if (!this.shown[i]) {
        const img = this.scene.add.image(0, 0, s.key).setOrigin(0);
        this.layer.add(img);
        this.shown[i] = { img, version };
      }
      this.shown[i].version = version;
      this.shown[i].img.setVisible(true).setTexture(s.key, `${version}:${frame}`).setDisplaySize(s.cell / UI_SCALE, s.cell / UI_SCALE).setPosition(t.px - s.pad, t.py - s.pad);
    });
    for (let i = tiles.length; i < this.shown.length; i++) this.shown[i].img.setVisible(false);
  }

  /** The next frame of the flicker. */
  flicker(frame: number): void {
    for (const { img, version } of this.shown) if (img.visible) img.setFrame(`${version}:${frame}`, false, false);
  }
}
