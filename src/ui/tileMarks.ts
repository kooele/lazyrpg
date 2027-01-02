// Battle tiles marked in a colour (where a unit can walk), shown as images of one small texture per colour: a big map marks
// a hundred of them, and drawn live every outline would be worked out again each frame (see docs/performance.md).
import type Phaser from 'phaser';
import { UI_SCALE } from './widgets';

/** How a marked tile looks: a fill and an outline just inside it. */
export interface MarkLook { color: number; fill: number; line: number }

/** One tile to mark, by its top left corner. */
export interface TileMark { look: MarkLook; px: number; py: number }

/** The texture of a marked tile of `size`. */
function texture(scene: Phaser.Scene, { color, fill, line }: MarkLook, size: number): string | null {
  const key = `tile-mark-${color.toString(16)}-${size}`;
  if (scene.textures.exists(key)) return key;
  const px = Math.ceil(size * UI_SCALE);
  const dt = scene.textures.addDynamicTexture(key, px, px);
  if (!dt) return null;
  const g = scene.make.graphics({}, false).setScale(px / size);
  g.fillStyle(color, fill).fillRect(1, 1, size - 2, size - 2);
  g.lineStyle(2, color, line).strokeRect(3, 3, size - 6, size - 6);
  dt.draw(g).render();
  g.destroy();
  return key;
}

/** The marked tiles of a battle's map: images in `layer`, reused as they change. */
export class TileMarks {
  private readonly images: Phaser.GameObjects.Image[] = [];

  constructor(private readonly scene: Phaser.Scene, private readonly layer: Phaser.GameObjects.Container, private readonly size: number) {}

  /** Mark these and nothing else. */
  show(marks: TileMark[]): void {
    marks.forEach((m, i) => {
      const key = texture(this.scene, m.look, this.size);
      if (!key) return;
      if (!this.images[i]) {
        this.images[i] = this.scene.add.image(0, 0, key).setOrigin(0);
        this.layer.add(this.images[i]);
      }
      this.images[i].setVisible(true).setTexture(key).setDisplaySize(this.size, this.size).setPosition(m.px, m.py);
    });
    for (let i = marks.length; i < this.images.length; i++) this.images[i].setVisible(false);
  }
}
