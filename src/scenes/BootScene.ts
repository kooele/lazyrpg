import Phaser from 'phaser';
import { ENEMIES } from '../data/enemies';
import { STAT_ICONS } from '../data/types';
import { STAT_ICON_SVG } from '../art/statIcons';
import { allSkillIcons, skillIconSvg } from '../art/skillIcons';
import { CITY_MAP_KEY } from './CityScene';
import { REGION_MAP_KEY } from './RegionScene';
import { ART_H, ART_TEXTURE_SCALE, ART_W, COLORS, HEIGHT, MONSTER_W, SKILL_ICON_TEXTURE, STAT_ICON_TEXTURE, UI_SCALE, WIDTH, monsterKey, setupCamera, statIconKey, svgIconTexture, text } from '../ui/widgets';

/** Loads the monster art and the stat and skill icons (SVG, rasterized at the screen's resolution), then opens the main menu. People are drawn at runtime. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  preload(): void {
    setupCamera(this);
    const label = text(this, WIDTH / 2, HEIGHT / 2, 'Loading…', { color: COLORS.dim }).setOrigin(0.5);
    this.load.on('progress', (p: number) => label.setText(`Loading… ${Math.round(p * 100)}%`));
    const size = { width: Math.round(ART_W * ART_TEXTURE_SCALE * UI_SCALE), height: Math.round(ART_H * ART_TEXTURE_SCALE * UI_SCALE) };
    const monsterSize = { width: Math.round(MONSTER_W * ART_TEXTURE_SCALE * UI_SCALE), height: size.height };
    for (const d of Object.values(ENEMIES)) if (d.art.kind !== 'human') this.load.svg(monsterKey(d.id), `art/monsters/${d.id}.svg`, monsterSize);
    this.load.image(CITY_MAP_KEY, 'art/city/arch-city.webp');
    this.load.image(REGION_MAP_KEY, 'art/region/region.webp');
  }

  create(): void {
    // Stat icons are bundled SVG text, drawn into textures here (no files to fetch).
    const icon = Math.round(STAT_ICON_TEXTURE * UI_SCALE);
    const icons = STAT_ICONS.map((k) => {
      const svg = STAT_ICON_SVG[k];
      return svg ? svgIconTexture(this, statIconKey(k), svg, icon) : Promise.resolve(false);
    });
    // Skill icons too, in white: they're tinted where they're shown.
    const skillSize = Math.round(SKILL_ICON_TEXTURE * UI_SCALE);
    for (const [key, def] of allSkillIcons()) icons.push(svgIconTexture(this, key, skillIconSvg(def), skillSize));
    void Promise.all(icons).then(() => this.scene.start('MainMenu'));
  }
}
