import Phaser from 'phaser';
import { dressedModel, figureSvg, figureWidth, lookModel } from '../art/unitArt';
import { skillIconKey } from '../art/skillIcons';
import { STAT_INFO, type Appearance, type Character, type Look, type StatKey } from '../data/types';
import type { FigureKit } from '../game/gear';
import { LIVE_GRAPHICS, STARTUP_GRAPHICS, uiScaleFor } from '../game/settings';
import { backdropUrl, paintPaper } from './parchment';
import { BODY_FONT, BODY_FONT_SCALE, PALETTES, TITLE_FONT, TITLE_FONT_FROM, shade, type Palette, type ThemeId } from './theme';
import { overallTalent, overallTalentLabel, talentOf, talentStats } from '../game/talent';
import { TRAITS, type TraitKind } from '../data/traits';
import { hiddenTraitCount, knownTraits } from '../game/traits';

export const WIDTH = 960;
export const HEIGHT = 640;

/**
 * The game is laid out in a fixed 960x640 coordinate space but rendered at more real pixels so it stays sharp
 * on high-resolution screens. How many is the player's Resolution setting (src/game/settings.ts), read once at
 * startup. Every scene zooms its camera by this factor (see setupCamera) and text is rasterized at the same
 * resolution.
 */
function computeUiScale(): number {
  if (typeof window === 'undefined') return 1;
  return uiScaleFor(STARTUP_GRAPHICS.resolution, {
    devicePixelRatio: window.devicePixelRatio || 1,
    windowWidth: window.innerWidth,
    windowHeight: window.innerHeight,
    screenWidth: window.screen?.width ?? 0,
    screenHeight: window.screen?.height ?? 0,
  });
}
export const UI_SCALE = computeUiScale();

/**
 * Is the main pointer a finger (a phone or tablet)? Touch has no hover: tooltips stay up after a tap, lists scroll
 * with a swipe, and the battle map pans with a drag and zooms with a pinch.
 */
export const TOUCH = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;

/** Was the last press a finger? Hints are worded for it (tap, not click). Starts from the kind of screen. */
let lastPressTouch = TOUCH;
if (typeof window !== 'undefined') {
  // Before the game sees the press, so a screen drawn because of it already has the right words.
  window.addEventListener('pointerdown', (e) => { lastPressTouch = e.pointerType === 'touch'; }, { capture: true });
}

/**
 * Is the player playing by touch? Follows their last press, so a laptop with a touchscreen gets the hints for
 * whichever they are using. Read it when drawing the hint.
 */
export function usingTouch(): boolean {
  return lastPressTouch;
}

/** Did a finger lift away from where it went down (a swipe, e.g. to scroll a list, rather than a tap)? */
export function swiped(p: Phaser.Input.Pointer): boolean {
  return p.wasTouch && Math.hypot(p.upX - p.downX, p.upY - p.downY) >= 12 * UI_SCALE;
}

/**
 * Zoom the scene camera so the 960x640 layout fills the high-resolution canvas. Without a background color the
 * camera is clear, showing the page's parchment backdrop behind the canvas (see applyTheme).
 */
export function setupCamera(scene: Phaser.Scene, background?: number): void {
  scene.cameras.main.setZoom(UI_SCALE).centerOn(WIDTH / 2, HEIGHT / 2).setBackgroundColor(background ?? CLEAR);
  // Every screen calls this when it opens, after the previous screen's figures are gone.
  pruneLooks(scene);
}

/**
 * Destroy everything on the scene's display list, before drawing a screen again in place.
 * (Phaser's `children.removeAll(true)` only takes objects off the list: its argument skips a callback, it does
 * not destroy them, so their text textures, figures and listeners were kept alive on every redraw.)
 */
export function clearScene(scene: Phaser.Scene): void {
  for (const o of [...scene.children.list]) o.destroy();
}

/** A clear camera background: the backdrop behind the canvas shows through. */
export const CLEAR = 'rgba(0,0,0,0)';

/** The active theme's colors (src/ui/theme.ts). Read them when drawing, not once at load: the theme can change. */
export const COLORS: Palette = { ...PALETTES[STARTUP_GRAPHICS.theme] };

/** Switch the theme: screens drawn from now on use its colors (redraw the current one). */
export function applyTheme(id: ThemeId): void {
  Object.assign(COLORS, PALETTES[id]);
  if (typeof document === 'undefined') return;
  const root = document.documentElement.style;
  const css = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
  root.setProperty('--bg', css(COLORS.bg));
  root.setProperty('--text', COLORS.text);
  root.setProperty('--input-bg', COLORS.css.inputBg);
  root.setProperty('--input-border', COLORS.css.inputBorder);
  root.setProperty('--focus', COLORS.css.focus);
  root.setProperty('--select-bg', COLORS.css.selectBg);
  root.setProperty('--select-text', COLORS.css.selectText);
  root.setProperty('--page', COLORS.page.bg);
  root.setProperty('--frame-line', COLORS.page.frameLine);
  root.setProperty('--frame-band', COLORS.page.frameBand);
  root.setProperty('--vignette', COLORS.page.vignette);
  backdrops[id] ??= backdropUrl(css(COLORS.bg), COLORS.grain);
  root.setProperty('--backdrop', backdrops[id] ? `url("${backdrops[id]}")` : 'none');
}
/** Each theme's backdrop image, made the first time it is used. */
const backdrops: Partial<Record<ThemeId, string>> = {};
applyTheme(STARTUP_GRAPHICS.theme);

export const hex = (color: string) => parseInt(color.replace('#', ''), 16);

export function text(
  scene: Phaser.Scene, x: number, y: number, value: string,
  style: Partial<Phaser.Types.GameObjects.Text.TextStyle> = {},
): Phaser.GameObjects.Text {
  // Large text is drawn in the title font; body text a little larger than asked (see BODY_FONT_SCALE).
  let { fontFamily, fontStyle } = style;
  let fontSize = style.fontSize ?? '16px';
  if (!fontFamily) {
    const px = typeof fontSize === 'number' ? fontSize : parseFloat(fontSize) || 16;
    if (px >= TITLE_FONT_FROM) {
      fontFamily = TITLE_FONT;
      fontStyle ??= 'bold';
    } else {
      fontFamily = BODY_FONT;
      fontSize = `${Math.round(px * BODY_FONT_SCALE * 2) / 2}px`;
    }
  }
  return scene.add.text(x, y, value, { color: COLORS.text, resolution: UI_SCALE, ...style, fontFamily, fontSize, fontStyle });
}

/** Keep a one-line text within `width`: up to three sizes smaller, then `shorter` in its place, then cut short with "…". Returns it. */
export function fitLine(t: Phaser.GameObjects.Text, width: number, shorter?: string): Phaser.GameObjects.Text {
  const size = parseFloat(String(t.style.fontSize));
  for (let less = 1; less <= 3 && t.width > width; less++) t.setFontSize(size - less);
  if (shorter && t.width > width) t.setFontSize(size - 1).setText(shorter);
  for (let value = t.text; t.width > width && value.length > 1;) t.setText(`${(value = value.slice(0, -1)).trimEnd()}…`);
  return t;
}

/**
 * Draw glows as layered outlines instead of a soft halo (the Glow setting; auto: on phones and tablets)? Both cost
 * nothing per frame: the soft halo is drawn once into a texture (see glowImage).
 */
export function simpleGlow(): boolean {
  const g = LIVE_GRAPHICS.glow;
  return g === 'auto' ? TOUCH : g === 'simple';
}

/**
 * Do scroll lists show whole rows only (the List Edges setting; auto: on phones and tablets)? A row cut off at the
 * bottom needs a mask, an off-screen pass every frame while it shows.
 */
function wholeRows(): boolean {
  const e = LIVE_GRAPHICS.listEdges;
  return e === 'auto' ? TOUCH : e === 'whole';
}

/** Stroke `path` as a glow: wide faint strokes under narrower ones, so it fades out from the edge. */
export function strokeGlow(g: Phaser.GameObjects.Graphics, strength: number, path: (g: Phaser.GameObjects.Graphics) => void): void {
  const layers = 5;
  const reach = 2.2 * strength * COLORS.glowSpread;
  const alpha = Math.min(0.25, 0.03 * strength * COLORS.glowStrength);
  for (let i = layers; i >= 1; i--) {
    g.lineStyle((2 * reach * i) / layers, COLORS.glow, alpha);
    path(g);
  }
}

/** The outline glow (simpleGlow) for a rectangle in a container, such as a button's face: drawn just under it. */
function outlineGlow(obj: Phaser.GameObjects.GameObject, strength: number): () => void {
  const parent = obj.parentContainer;
  if (!(obj instanceof Phaser.GameObjects.Rectangle) || !parent) return () => {};
  const g = obj.scene.add.graphics();
  strokeGlow(g, strength, (gg) => gg.strokeRect(obj.x - obj.originX * obj.width, obj.y - obj.originY * obj.height, obj.width, obj.height));
  parent.addAt(g, parent.getIndex(obj));
  return () => g.destroy();
}

/**
 * A filled circle (Phaser's Arc) drawn with only as many segments as its size needs at the render resolution.
 * Phaser's default is 100 segments (twice that with an outline), rebuilt every frame: two dozen map pins came to
 * over 20,000 vertices a frame.
 */
export function circle(scene: Phaser.Scene, x: number, y: number, radius: number, fill?: number, alpha?: number): Phaser.GameObjects.Arc {
  const segments = Math.max(12, Math.min(100, Math.ceil(radius * UI_SCALE * 1.2)));
  return scene.add.circle(x, y, radius, fill, alpha).setIterations(1 / segments);
}

/**
 * A soft glow (the theme's glow color) around a w x h shape whose top-left is (x, y): the rectangle, or the polygon
 * `points` (relative to that corner). It's a blurred halo drawn once with the browser canvas's shadow blur, kept as a
 * texture (one per size, strength and theme) and shown as an image, so it costs nothing per frame. (A glow filter
 * drew its object again, the size of the whole canvas, and blurred it every frame: a few on one screen made the
 * game crawl on laptop graphics chips.) Put it under the shape it glows around.
 */
export function glowImage(
  scene: Phaser.Scene, x: number, y: number, w: number, h: number, strength: number, points?: Phaser.Math.Vector2[],
): Phaser.GameObjects.Image {
  // How far the halo reaches (layout pixels) and how strong it is, from the theme.
  const reach = 1.4 * COLORS.glowSpread * Math.sqrt(strength);
  const power = strength * COLORS.glowStrength;
  const pad = Math.ceil(reach * 2.5) + 1;
  const tw = Math.ceil((w + 2 * pad) * UI_SCALE);
  const th = Math.ceil((h + 2 * pad) * UI_SCALE);
  const shape = points ? points.map((v) => `${Math.round(v.x * 10)},${Math.round(v.y * 10)}`).join(';') : 'rect';
  const key = `glow:${COLORS.glow}:${power.toFixed(2)}:${reach.toFixed(2)}:${tw}x${th}:${shape}`;
  if (!scene.textures.exists(key)) {
    const canvas = document.createElement('canvas');
    canvas.width = tw;
    canvas.height = th;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const S = UI_SCALE;
      const r = (COLORS.glow >> 16) & 255;
      const g = (COLORS.glow >> 8) & 255;
      const b = COLORS.glow & 255;
      // Draw the shape far off the canvas and only its shadow on it: the halo without the shape itself.
      const off = tw + th + 100;
      ctx.shadowOffsetX = off;
      const path = () => {
        ctx.beginPath();
        if (points) points.forEach((v, i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, (pad + v.x) * S - off, (pad + v.y) * S));
        else ctx.rect(pad * S - off, pad * S, w * S, h * S);
        ctx.closePath();
      };
      // A bright band hugging the edge (the outline stroked wide, so its shadow is solid just past the edge), under a
      // wider, fainter halo; stronger glows are more opaque.
      ctx.lineJoin = 'round';
      for (const [blur, alpha, band] of [[2.4, 0.18, 0], [1, 0.22, 0.9], [0.6, 0.3, 0.6]]) {
        ctx.shadowBlur = reach * blur * S;
        ctx.shadowColor = `rgba(${r},${g},${b},${Math.min(1, power * alpha).toFixed(3)})`;
        path();
        ctx.fill();
        if (band) {
          ctx.lineWidth = 2 * reach * band * S;
          ctx.stroke();
        }
      }
      scene.textures.addCanvas(key, canvas);
    }
  }
  return scene.add.image(x - pad, y - pad, key).setOrigin(0).setDisplaySize(tw / UI_SCALE, th / UI_SCALE);
}

/**
 * The candlelight glow around a rectangle (a button's face, a card), for highlighted things: drawn just under it,
 * as layered outlines (simpleGlow) or a soft halo (glowImage). Returns a function that takes it off.
 */
export function addGlow(obj: Phaser.GameObjects.GameObject, strength = 3): () => void {
  if (simpleGlow()) return outlineGlow(obj, strength);
  if (!(obj instanceof Phaser.GameObjects.Rectangle)) return () => {};
  const img = glowImage(obj.scene, obj.x - obj.originX * obj.width, obj.y - obj.originY * obj.height, obj.width, obj.height, strength);
  const parent = obj.parentContainer;
  if (parent) parent.addAt(img, parent.getIndex(obj));
  else {
    img.setDepth(obj.depth).setScrollFactor(obj.scrollFactorX, obj.scrollFactorY);
    obj.scene.children.moveBelow(img as never, obj as never);
  }
  // Goes with its rectangle.
  const drop = () => img.destroy();
  obj.once('destroy', drop);
  return () => {
    obj.off('destroy', drop);
    img.destroy();
  };
}

/**
 * A list of names (e.g. skills) in at most `maxLines` lines: when they don't all fit, the last ones are dropped
 * for "+N more". `format` builds the text from the names shown and how many were dropped (default: comma list).
 * Set `wordWrap` in the style for comma lists.
 */
export function fittedList(
  scene: Phaser.Scene, x: number, y: number, names: string[], maxLines: number,
  style: Partial<Phaser.Types.GameObjects.Text.TextStyle> = {},
  format: (shown: string[], hidden: number) => string = (shown, hidden) => `${shown.join(', ')}${hidden ? ` +${hidden} More` : ''}`,
  empty = '—',
): Phaser.GameObjects.Text {
  const t = text(scene, x, y, Array(maxLines).fill('Ag').join('\n'), style);
  const maxH = t.height + 1;
  const render = (n: number) => t.setText(names.length ? format(names.slice(0, n), names.length - n) : empty);
  render(names.length);
  for (let n = names.length - 1; n >= 0 && t.height > maxH; n--) render(n);
  return t;
}

/** Texture key of a stat's icon (src/art/stats/<stat>.svg, drawn by the Boot scene). */
export const statIconKey = (stat: StatKey) => `stat-${stat}`;
/** Size the stat icons are rasterized at (drawn smaller, so they stay crisp). */
export const STAT_ICON_TEXTURE = 32;
/** Size the skill icons are rasterized at (src/art/skillIcons.ts; drawn smaller, so they stay crisp). */
export const SKILL_ICON_TEXTURE = 48;

/**
 * A skill's icon (as the given weapon uses it) centered on (x, y), `size` pixels square, in `color` (the text color by
 * default). Null if the skill has no icon or it failed to draw.
 */
export function skillIconImage(scene: Phaser.Scene, x: number, y: number, size: number, skillId: string, weaponId?: string, color = COLORS.text): Phaser.GameObjects.Image | null {
  const key = skillIconKey(skillId, weaponId);
  if (!key || !scene.textures.exists(key)) return null;
  return scene.add.image(x, y, key).setDisplaySize(size, size).setTint(hex(color));
}

export interface StatCell {
  stat: StatKey;
  value: string;
  color?: string;
  /** Called when the pointer hovers the cell (for tooltips). */
  onHover?: () => void;
}

/**
 * Stats as a grid of icon + amount, filled row by row (`cols` per row). A null cell leaves its slot empty, so the
 * same stat stays in the same place from one unit to the next.
 */
export function statGrid(
  scene: Phaser.Scene, x: number, y: number, cells: (StatCell | null)[],
  opts: { cols: number; cellW: number; rowH: number; fontSize?: number; iconSize?: number },
): Phaser.GameObjects.Container {
  const box = scene.add.container(x, y);
  const icon = opts.iconSize ?? 14;
  cells.forEach((c, i) => {
    if (!c) return;
    const cx = (i % opts.cols) * opts.cellW;
    const cy = Math.floor(i / opts.cols) * opts.rowH;
    const hit = scene.add.rectangle(cx, cy, opts.cellW - 2, opts.rowH, 0xffffff, 0).setOrigin(0);
    if (c.onHover) hit.setInteractive().on('pointerover', c.onHover);
    box.add(hit);
    // Without its icon (it failed to draw), the stat's short name stands in rather than a missing-texture box.
    let lead = icon;
    if (scene.textures.exists(statIconKey(c.stat))) box.add(scene.add.image(cx + icon / 2, cy + opts.rowH / 2, statIconKey(c.stat)).setDisplaySize(icon, icon));
    else {
      const label = text(scene, cx, cy + opts.rowH / 2, STAT_INFO[c.stat].short, { fontSize: `${Math.max(8, (opts.fontSize ?? 12) - 3)}px`, color: COLORS.dim }).setOrigin(0, 0.5);
      box.add(label);
      lead = Math.max(icon, label.width);
    }
    box.add(text(scene, cx + lead + 4, cy + opts.rowH / 2, c.value, { fontSize: `${opts.fontSize ?? 12}px`, color: c.color ?? COLORS.text }).setOrigin(0, 0.5));
  });
  box.setSize(opts.cols * opts.cellW, Math.ceil(cells.length / opts.cols) * opts.rowH);
  return box;
}

/** Size (layout px) of a panel's edge pieces: the double border and the darkened edge fit in them. */
const PANEL_SLICE = 12;
/** Size (layout px) of a panel's middle piece, tiled across the panel: its parchment pattern repeats this often. */
const PANEL_TILE = 192;

/**
 * The texture of a panel for a fill color in the current theme: the fill as parchment (see paintPaper), darkening
 * toward the edges, a border and a thin inner line. Panels tile its middle, so the paper keeps its grain at any size.
 */
function panelTexture(scene: Phaser.Scene, fill: number): string {
  const key = `panel-${fill.toString(16)}-${COLORS.border.toString(16)}-${COLORS.borderInner.toString(16)}-${COLORS.grain}-${COLORS.burn}`;
  if (scene.textures.exists(key)) return key;
  const k = UI_SCALE;
  const edge = Math.round(PANEL_SLICE * k);
  const tile = Math.round(PANEL_TILE * k);
  const size = edge * 2 + tile;
  const tex = scene.textures.createCanvas(key, size, size);
  const ctx = tex?.getContext();
  if (!tex || !ctx) return '';
  const css = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
  ctx.fillStyle = css(fill);
  ctx.fillRect(0, 0, size, size);
  // One period of the pattern exactly fills the middle, so tiles meet seamlessly (the edges carry it on).
  paintPaper(ctx, { x: 0, y: 0, w: size, h: size, period: tile, originX: edge, originY: edge, scale: k, amount: COLORS.grain, seed: fill });
  // Aged edges: darker toward the border, fading out by the end of the edge pieces.
  const burn = (x0: number, y0: number, x1: number, y1: number) => {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, `rgba(60, 35, 12, ${COLORS.burn})`);
    g.addColorStop(0.5, `rgba(60, 35, 12, ${COLORS.burn * 0.3})`);
    g.addColorStop(1, 'rgba(60, 35, 12, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0) || size, Math.abs(y1 - y0) || size);
  };
  burn(0, 0, edge, 0);
  burn(size, 0, size - edge, 0);
  burn(0, 0, 0, edge);
  burn(0, size, 0, size - edge);
  ctx.strokeStyle = css(COLORS.border);
  ctx.lineWidth = 2 * k;
  ctx.strokeRect(k, k, size - 2 * k, size - 2 * k);
  ctx.strokeStyle = css(COLORS.borderInner);
  ctx.lineWidth = Math.max(1, k);
  ctx.strokeRect(4.5 * k, 4.5 * k, size - 9 * k, size - 9 * k);
  tex.refresh();
  return key;
}

/**
 * A panel: a filled box with a double border. (x, y) is the top-left corner. Change its size with resizePanel,
 * not setSize (it is drawn scaled to the render resolution).
 */
export function panel(
  scene: Phaser.Scene, x: number, y: number, w: number, h: number, fill = COLORS.panel,
): Phaser.GameObjects.NineSlice | Phaser.GameObjects.Rectangle {
  const key = w >= PANEL_SLICE * 2.5 && h >= PANEL_SLICE * 2.5 ? panelTexture(scene, fill) : '';
  if (!key) return scene.add.rectangle(x, y, w, h, fill).setOrigin(0).setStrokeStyle(2, COLORS.border);
  const s = Math.round(PANEL_SLICE * UI_SCALE);
  return scene.add.nineslice(x, y, key, undefined, w * UI_SCALE, h * UI_SCALE, s, s, s, s, true, true).setOrigin(0).setScale(1 / UI_SCALE);
}

/** Change a panel's size (in layout pixels). */
export function resizePanel(p: Phaser.GameObjects.NineSlice | Phaser.GameObjects.Rectangle, w: number, h: number): void {
  if (p instanceof Phaser.GameObjects.NineSlice) {
    p.setSize(w * UI_SCALE, h * UI_SCALE);
    (p.input?.hitArea as Phaser.Geom.Rectangle | undefined)?.setSize(w * UI_SCALE, h * UI_SCALE);
  } else p.setSize(w, h);
}

export interface ButtonOptions {
  enabled?: boolean;
  selected?: boolean;
  fontSize?: number;
  fill?: number;
  /** Called when the pointer hovers (for tooltips). */
  onHover?: () => void;
  /** Called when the pointer leaves the button. */
  onOut?: () => void;
  /** A skill icon at the left of the label: the skill, and the weapon it's used with. */
  icon?: { skill: string; weapon?: string };
}

/**
 * A simple rectangular button. (x, y) is the top-left corner. A selected button glows; so does any enabled button
 * under the pointer. Labels of 18px or more are drawn in the title font when they fit.
 */
export function button(
  scene: Phaser.Scene, x: number, y: number, w: number, h: number, label: string,
  onClick: () => void, opts: ButtonOptions = {},
): Phaser.GameObjects.Container {
  const enabled = opts.enabled ?? true;
  const baseFill = opts.selected ? COLORS.selected : (opts.fill ?? COLORS.panelLight);
  const hoverFill = opts.selected ? COLORS.selectedHover : opts.fill === undefined ? COLORS.hover : shade(opts.fill, COLORS.bg > 0x808080 ? -0.08 : 0.12);
  const bg = scene.add.rectangle(0, 0, w, h, baseFill).setOrigin(0)
    .setStrokeStyle(opts.selected ? 2 : 1.5, opts.selected ? COLORS.accent : COLORS.border);
  const size = opts.fontSize ?? 16;
  const style = { color: enabled ? COLORS.text : COLORS.faint, align: 'center' };
  // With an icon at the left, the label is centered in the room beside it.
  const iconSize = Math.min(h - 8, 24);
  const icon = opts.icon ? skillIconImage(scene, 6 + iconSize / 2, h / 2, iconSize, opts.icon.skill, opts.icon.weapon, style.color) : null;
  const lead = icon ? iconSize + 6 : 0;
  const cx = lead + (w - lead) / 2;
  let t = size >= 18
    ? text(scene, cx, h / 2, label, { ...style, fontSize: `${size}px`, fontFamily: TITLE_FONT, fontStyle: 'bold' }).setOrigin(0.5)
    : null;
  if (!t || t.width > w - lead - 12 || t.height > h) {
    t?.destroy();
    t = text(scene, cx, h / 2, label, { ...style, fontSize: `${size}px`, fontStyle: enabled ? '600' : 'normal' }).setOrigin(0.5);
  }
  const c = scene.add.container(x, y, icon ? [bg, icon, t] : [bg, t]);
  if (opts.selected && enabled) addGlow(bg, 2.5);
  let unglow: (() => void) | null = null;
  bg.setInteractive({ useHandCursor: enabled });
  bg.on('pointerover', (p: Phaser.Input.Pointer) => {
    // No hover look for a finger: it would only flash (and cost a moment) as the tap goes through.
    if (enabled && !p.wasTouch) {
      bg.setFillStyle(hoverFill);
      if (!opts.selected) unglow ??= addGlow(bg, 2);
    }
    opts.onHover?.();
  });
  bg.on('pointerout', () => {
    bg.setFillStyle(baseFill);
    unglow?.();
    unglow = null;
    opts.onOut?.();
  });
  // A finger that swiped (to scroll a list) and lifted over the button doesn't press it.
  bg.on('pointerup', (p: Phaser.Input.Pointer) => {
    if (enabled && !swiped(p)) onClick();
  });
  return c;
}

/**
 * "Sort:" and a row of buttons, one per key; the current key is highlighted with ▲ (ascending) or ▼ (descending).
 * Clicking calls onPick with that key (see nextSort for flipping the direction). Returns the right edge.
 */
export function sortBar<K extends string>(
  scene: Phaser.Scene, x: number, y: number, keys: [K, string][], cur: { key: K; dir: 'asc' | 'desc' },
  onPick: (key: K) => void, opts: { h?: number; fontSize?: number; widths?: Partial<Record<K, number>> } = {},
): number {
  const h = opts.h ?? 26;
  const size = opts.fontSize ?? 12;
  const label = text(scene, x, y + h / 2, 'Sort:', { fontSize: `${size}px`, color: COLORS.dim }).setOrigin(0, 0.5);
  let cx = x + label.width + 6;
  for (const [key, name] of keys) {
    const sel = key === cur.key;
    const w = opts.widths?.[key] ?? Math.round(name.length * size * 0.6 + 30);
    button(scene, cx, y, w, h, sel ? `${name} ${cur.dir === 'asc' ? '▲' : '▼'}` : name, () => onPick(key), { selected: sel, fontSize: size });
    cx += w + 4;
  }
  return cx - 4;
}

/** Modal yes/no dialog drawn on top of the scene. The box grows with a long message. */
export function confirmDialog(scene: Phaser.Scene, message: string, onYes: () => void, yesLabel = 'Yes', onNo?: () => void, noLabel = 'Cancel'): void {
  const layer = scene.add.container(0, 0).setDepth(1000);
  const shadow = scene.add.rectangle(0, 0, WIDTH, HEIGHT, COLORS.shade, COLORS.shadeAlpha).setOrigin(0).setInteractive();
  const msg = text(scene, WIDTH / 2, 0, message, { align: 'center', wordWrap: { width: 400 } }).setOrigin(0.5);
  // Room for 80 px of message above the buttons; more makes the box taller.
  const extra = Math.max(0, msg.height - 80);
  const top = HEIGHT / 2 - 90 - extra / 2;
  const box = panel(scene, WIDTH / 2 - 220, top, 440, 180 + extra);
  msg.setY(top + 50 + extra / 2);
  const yes = button(scene, WIDTH / 2 - 170, top + 110 + extra, 150, 44, yesLabel, () => {
    layer.destroy();
    onYes();
  });
  const no = button(scene, WIDTH / 2 + 20, top + 110 + extra, 150, 44, noLabel, () => {
    layer.destroy();
    onNo?.();
  });
  layer.add([shadow, box, msg, yes, no]);
}

/**
 * A dialog asking for a whole number from `min` to `max` (debug mode's edits), with `value` filled in. Set (or Enter)
 * calls `onSet` with the number typed (kept within them), if it is one; Cancel (or Esc in the field) closes it.
 */
export function numberDialog(scene: Phaser.Scene, message: string, value: number, onSet: (n: number) => void, min = 0, max = Infinity): void {
  const layer = scene.add.container(0, 0).setDepth(1000);
  const shadow = scene.add.rectangle(0, 0, WIDTH, HEIGHT, COLORS.shade, COLORS.shadeAlpha).setOrigin(0).setInteractive();
  // A message of more than one line makes the box taller, upward.
  const msg = text(scene, WIDTH / 2, HEIGHT / 2 - 54, message, { align: 'center', wordWrap: { width: 400 } }).setOrigin(0.5, 1);
  const h = msg.height + 156;
  const box = panel(scene, WIDTH / 2 - 220, HEIGHT / 2 + 90 - h, 440, h);
  const input = document.createElement('input');
  input.className = 'name-input';
  input.type = 'number';
  input.min = String(min);
  if (Number.isFinite(max)) input.max = String(max);
  input.step = '1';
  input.value = String(Math.round(value));
  const removeInput = overlay(scene, input, WIDTH / 2 - 120, HEIGHT / 2 - 44, 240, 40, (k) => {
    input.style.fontSize = `${18 * k}px`;
    input.style.padding = `0 ${10 * k}px`;
    input.style.borderWidth = `${Math.max(1, 2 * k)}px`;
    input.style.borderRadius = `${4 * k}px`;
  });
  const close = () => {
    removeInput();
    layer.destroy();
  };
  const set = () => {
    const n = Math.round(Number(input.value));
    if (input.value.trim() === '' || !Number.isFinite(n)) return;
    close();
    onSet(Math.max(min, Math.min(max, n)));
  };
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') set();
    else if (e.key === 'Escape') close();
  });
  const yes = button(scene, WIDTH / 2 - 170, HEIGHT / 2 + 20, 150, 44, 'Set', set);
  const no = button(scene, WIDTH / 2 + 20, HEIGHT / 2 + 20, 150, 44, 'Cancel', close);
  layer.add([shadow, box, msg, yes, no]);
  input.focus();
  input.select();
}

/** Short message that fades out. */
export function toast(scene: Phaser.Scene, message: string, color = COLORS.text): void {
  const t = text(scene, WIDTH / 2, HEIGHT - 40, message, {
    color, backgroundColor: COLORS.toastBg, padding: { x: 12, y: 6 }, align: 'center', wordWrap: { width: 800 },
  }).setOrigin(0.5).setDepth(2000);
  scene.tweens.add({ targets: t, alpha: 0, delay: 2600, duration: 600, onComplete: () => t.destroy() });
}

/**
 * Lay an HTML element over the canvas at layout coordinates (x, y, w, h). `style` sets the rest of its look for
 * the current canvas scale `k` (layout px -> screen px). Kept in place when the window resizes; removed when the
 * scene shuts down or when the returned function is called.
 */
function overlay(
  scene: Phaser.Scene, el: HTMLElement, x: number, y: number, w: number, h: number, style: (k: number) => void,
): () => void {
  el.style.position = 'fixed';
  el.style.boxSizing = 'border-box';
  document.body.appendChild(el);
  const place = () => {
    const rect = scene.game.canvas.getBoundingClientRect();
    const k = rect.width / WIDTH;
    el.style.left = `${rect.left + x * k}px`;
    el.style.top = `${rect.top + y * k}px`;
    el.style.width = `${w * k}px`;
    el.style.height = `${h * k}px`;
    style(k);
  };
  place();
  // The canvas may still be settling on the first frame; re-place once it has.
  requestAnimationFrame(place);
  window.addEventListener('resize', place);
  scene.scale.on('resize', place);
  const remove = () => {
    window.removeEventListener('resize', place);
    scene.scale.off('resize', place);
    scene.events.off('shutdown', remove);
    el.remove();
  };
  scene.events.once('shutdown', remove);
  return remove;
}

/**
 * A real HTML <input> laid over the canvas at layout coordinates (x, y, w, h).
 * Kept in place when the window resizes and removed when the scene shuts down.
 */
export function overlayInput(scene: Phaser.Scene, x: number, y: number, w: number, h: number): HTMLInputElement {
  const input = document.createElement('input');
  input.className = 'name-input';
  overlay(scene, input, x, y, w, h, (k) => {
    input.style.fontSize = `${18 * k}px`;
    input.style.padding = `0 ${10 * k}px`;
    input.style.borderWidth = `${Math.max(1, 2 * k)}px`;
    input.style.borderRadius = `${4 * k}px`;
  });
  // Touches on the canvas don't move focus (the game takes them), so a field once tapped would stay focused and
  // bring the on-screen keyboard back with every redraw. Let go of it whenever the canvas is pressed.
  const canvas = scene.game.canvas;
  const release = () => {
    if (document.activeElement !== input) return;
    input.blur();
    window.getSelection()?.removeAllRanges();
  };
  canvas.addEventListener('pointerdown', release);
  scene.events.once('shutdown', () => canvas.removeEventListener('pointerdown', release));
  return input;
}

/**
 * Selectable (copyable) text laid over the canvas in a box at (x, y, w, h), scrolling if it doesn't fit.
 * Canvas text can't be selected, so use this for text players may want to copy. Returns a function that removes it.
 */
export function overlayText(
  scene: Phaser.Scene, x: number, y: number, w: number, h: number, value: string, fontSize = 15, lineSpacing = 4,
): () => void {
  const el = document.createElement('div');
  el.className = 'overlay-text';
  el.textContent = value;
  return overlay(scene, el, x, y, w, h, (k) => {
    el.style.fontSize = `${fontSize * k}px`;
    el.style.lineHeight = `${(fontSize * 1.2 + lineSpacing) * k}px`;
  });
}

// ---- unit art -----------------------------------------------------------------

/**
 * Unit art is a 64x80 SVG canvas (96x80 for humanoid foes: figureWidth) with the feet at y = 76, drawn at runtime per
 * look (or body model), weapon and armor.
 */
export const ART_W = 64;
export const ART_H = 80;
const FEET = 76;
/** Textures are rasterized this many times larger than 64x80 so they stay sharp in big previews. */
export const ART_TEXTURE_SCALE = 1.6;

/** Texture key of a body model (enemies) holding a weapon and wearing an outfit. */
export const modelKey = (model: string, kit: FigureKit) => `model-${model}-${kit.art}-${kit.outfit}`;

/** The part of a figure (figure, monsterFigure) that moves: everything but the base it stands on. */
export const FIGURE_BODY = 'body';

export interface FigureOptions {
  /** Enemies stand on a dark-rimmed base and face left. */
  enemy?: boolean;
  /** Draw the coloured base the figure stands on (default true). */
  base?: boolean;
}

/**
 * A unit figure (its look or body model, holding its weapon and wearing its armor: see figureKit) on a coloured base.
 * (x, feetY) is where the feet touch the ground; `height` is the full art height. The figure itself, without its base,
 * is the child container named FIGURE_BODY, with its feet at (0, 0): move that one to animate it.
 */
export function figure(
  scene: Phaser.Scene, x: number, feetY: number, height: number,
  appearance: Appearance, kit: FigureKit, opts: FigureOptions = {},
): Phaser.GameObjects.Container {
  const scale = height / ART_H;
  const parts: Phaser.GameObjects.GameObject[] = [];
  if (opts.base !== false) {
    const w = 34 * scale;
    const h = 12 * scale;
    parts.push(baseImage(scene, {
      color: hex(appearance.color), rim: opts.enemy ? 0x2a0a0a : 0xffffff, w, h,
      shadowW: w + 4, shadowH: h + 3, shadowDy: 1.5 * scale, line: Math.max(1.5, 2 * scale),
    }));
  }
  const look = appearance.look;
  const model = appearance.model ?? 'm1';
  const key = look ? lookKey(look, appearance.color, kit) : modelKey(model, kit);
  const svg = () => figureSvg(key, look ? lookModel(look, appearance.color, kit.art, kit.outfit) : dressedModel(model, kit.outfit, kit.art), kit.art, ART_TEXTURE_SCALE * UI_SCALE);
  const place = (img: Phaser.GameObjects.Image) => {
    img.setOrigin(0.5, FEET / ART_H).setDisplaySize((look ? ART_W : figureWidth(model)) * scale, height);
    if (opts.enemy) img.setFlipX(true);
  };
  if (scene.textures.exists(key)) {
    const img = scene.add.image(0, 0, key);
    place(img);
    parts.push(figureBody(scene, img));
    holdLook(img, key);
  } else {
    // Figures are drawn on first use; show the figure as soon as its texture is ready.
    const img = scene.add.image(0, 0, '__DEFAULT').setVisible(false);
    holdLook(img, key);
    parts.push(figureBody(scene, img));
    void svgTexture(scene, key, svg).then((ok) => {
      if (!ok || !img.active) return;
      img.setTexture(key).setVisible(true);
      place(img);
    });
  }
  return scene.add.container(x, feetY, parts);
}

const figureBody = (scene: Phaser.Scene, img: Phaser.GameObjects.Image) => scene.add.container(0, 0, [img]).setName(FIGURE_BODY);

let bakeId = 0;

/**
 * Phaser re-tessellates every Graphics shape and re-uploads it to the GPU on every frame, which adds up for
 * static drawings (maps, icons, badges). This draws `g` once into a texture at the render resolution (sharp at
 * any Resolution setting) and returns an image showing it in the same place. `bounds` is the area to keep, in g's
 * own coordinates. With `key` the texture is shared and kept (reused if it exists); without one, it is removed
 * when the image is destroyed. `g` is destroyed either way, unless textures can't be made: then it is returned.
 */
export function bakeGraphics(
  scene: Phaser.Scene, g: Phaser.GameObjects.Graphics, bounds: { x: number; y: number; w: number; h: number }, key?: string,
): Phaser.GameObjects.Image | Phaser.GameObjects.Graphics {
  const tw = Math.max(1, Math.ceil(bounds.w * UI_SCALE));
  const th = Math.max(1, Math.ceil(bounds.h * UI_SCALE));
  const k = key ?? `baked-${++bakeId}`;
  if (!scene.textures.exists(k)) {
    const dt = scene.textures.addDynamicTexture(k, tw, th);
    if (!dt) {
      if (!g.displayList) scene.add.existing(g);
      return g;
    }
    g.setScale(UI_SCALE).setPosition(-bounds.x * UI_SCALE, -bounds.y * UI_SCALE);
    dt.draw(g).render();
  }
  g.destroy();
  const img = scene.add.image(bounds.x, bounds.y, k).setOrigin(0).setDisplaySize(tw / UI_SCALE, th / UI_SCALE);
  if (!key) img.once('destroy', () => scene.textures.remove(k));
  return img;
}

/**
 * Draw a container's children from index `from` on, except those `keep` claims (click areas, say), once into a
 * texture at the render resolution, and put an image of it in their place: one image instead of dozens of objects
 * drawn every frame. For things that never change while shown (they're rebuilt on change), and that don't react to
 * the pointer themselves. `bounds` is the area kept, in the container's coordinates. The texture is removed with the
 * image. Does nothing where textures can't be made.
 */
export function bakeChildren(
  scene: Phaser.Scene, parent: Phaser.GameObjects.Container, from: number, bounds: { x: number; y: number; w: number; h: number },
  keep: (o: Phaser.GameObjects.GameObject) => boolean = () => false,
): Phaser.GameObjects.Image | null {
  const moving = parent.list.slice(from).filter((o) => !keep(o));
  if (!moving.length) return null;
  const tw = Math.max(1, Math.ceil(bounds.w * UI_SCALE));
  const th = Math.max(1, Math.ceil(bounds.h * UI_SCALE));
  const key = `baked-${++bakeId}`;
  const dt = scene.textures.addDynamicTexture(key, tw, th);
  if (!dt) return null;
  // Drawn through a container scaled to the render resolution, so text and icons stay sharp.
  const holder = scene.make.container({ x: -bounds.x * UI_SCALE, y: -bounds.y * UI_SCALE }, false).setScale(UI_SCALE);
  holder.add(moving);
  dt.draw(holder).render();
  holder.destroy();
  const img = scene.add.image(bounds.x, bounds.y, key).setOrigin(0).setDisplaySize(tw / UI_SCALE, th / UI_SCALE);
  parent.addAt(img, from);
  img.once('destroy', () => scene.textures.remove(key));
  return img;
}

interface BaseSpec {
  color: number;
  rim: number;
  /** Size of the coloured ellipse. */
  w: number;
  h: number;
  /** The shadow under it, shifted down by shadowDy. */
  shadowW: number;
  shadowH: number;
  shadowDy: number;
  line: number;
}

/**
 * The coloured ellipse a figure stands on, centred on (0, 0). Graphics are re-tessellated every frame, and a
 * battle can have 30+ figures, so each distinct base is drawn once into a texture (at the render resolution)
 * and shown as an image.
 */
function baseImage(scene: Phaser.Scene, b: BaseSpec): Phaser.GameObjects.Image | Phaser.GameObjects.Graphics {
  const r = (v: number) => Math.round(v * 100) / 100;
  const key = `base-${b.color.toString(16)}-${b.rim.toString(16)}-${[b.w, b.h, b.shadowW, b.shadowH, b.shadowDy, b.line].map(r).join('-')}`;
  // Room for the shadow, the outline and a pixel of antialiasing all round.
  const halfW = Math.max(b.shadowW, b.w + b.line) / 2 + 1;
  const top = Math.max(b.shadowH / 2 - b.shadowDy, (b.h + b.line) / 2) + 1;
  const bottom = Math.max(b.shadowH / 2 + b.shadowDy, (b.h + b.line) / 2) + 1;
  const draw = (g: Phaser.GameObjects.Graphics) => g
    .fillStyle(0x000000, 0.35).fillEllipse(0, b.shadowDy, b.shadowW, b.shadowH)
    .fillStyle(b.color, 1).fillEllipse(0, 0, b.w, b.h)
    .lineStyle(b.line, b.rim, 0.9).strokeEllipse(0, 0, b.w, b.h);
  const tw = Math.ceil(halfW * 2 * UI_SCALE);
  const th = Math.ceil((top + bottom) * UI_SCALE);
  if (!scene.textures.exists(key)) {
    const dt = scene.textures.addDynamicTexture(key, tw, th);
    if (!dt) return draw(scene.add.graphics());
    const g = draw(scene.make.graphics({}, false)).setScale(UI_SCALE).setPosition(halfW * UI_SCALE, top * UI_SCALE);
    dt.draw(g).render();
    g.destroy();
  }
  return scene.add.image(0, 0, key).setOrigin((halfW * UI_SCALE) / tw, (top * UI_SCALE) / th).setDisplaySize(tw / UI_SCALE, th / UI_SCALE);
}

/** Texture key of a custom look holding a weapon and wearing an outfit. */
export const lookKey = (l: Look, color: string, kit: FigureKit) =>
  `look-${l.sex}-${l.skin}-${l.face}-${l.faceShape ?? 'normal'}-${l.facial ?? 'none'}-${l.hair}-${l.hairColor}-${color.replace('#', '')}-${kit.art}-${kit.outfit}`;

const lookLoads = new Map<string, Promise<boolean>>();

/**
 * How many figures show each custom look. Every adventurer and slave has their own look, drawn into a texture of
 * about half a megabyte at 2x, and the slave market brings new ones every week: looks nobody shows any more are
 * freed when the next screen opens (see setupCamera).
 */
const lookRefs = new Map<string, number>();

function holdLook(img: Phaser.GameObjects.Image, key: string): void {
  lookRefs.set(key, (lookRefs.get(key) ?? 0) + 1);
  img.once('destroy', () => lookRefs.set(key, (lookRefs.get(key) ?? 1) - 1));
}

/** Free the textures of custom looks no figure shows (once they've finished loading). */
function pruneLooks(scene: Phaser.Scene): void {
  for (const [key, n] of lookRefs) {
    if (n > 0 || !scene.textures.exists(key)) continue;
    scene.textures.remove(key);
    lookLoads.delete(key);
    lookRefs.delete(key);
  }
}

/** Draw a figure (src/art/unitArt.js) into a texture, once per key (look or model, colour, weapon and outfit). */
function svgTexture(scene: Phaser.Scene, key: string, makeSvg: () => string): Promise<boolean> {
  if (scene.textures.exists(key)) return Promise.resolve(true);
  let p = lookLoads.get(key);
  if (!p) {
    const textures = scene.textures;
    const svg = makeSvg();
    p = new Promise<boolean>((resolve) => {
      const img = new Image();
      const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
      img.onload = () => {
        if (!textures.exists(key)) textures.addImage(key, img);
        URL.revokeObjectURL(url);
        resolve(true);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        lookLoads.delete(key);
        resolve(false);
      };
      img.src = url;
    });
    lookLoads.set(key, p);
  }
  return p;
}

/** Draw an SVG icon (its text) into a `size`-pixel square texture under `key`, once. Resolves false if it fails. */
export function svgIconTexture(scene: Phaser.Scene, key: string, svg: string, size: number): Promise<boolean> {
  // The root needs a pixel size to rasterize at (the icons only have a viewBox).
  const sized = svg.replace(/<svg\b([^>]*)>/, (_m, attrs: string) => `<svg${attrs.replace(/\s(width|height)="[^"]*"/g, '')} width="${size}" height="${size}">`);
  return svgTexture(scene, key, () => sized);
}

// ---- tooltip ------------------------------------------------------------------

/**
 * A floating tooltip that follows the pointer. Call `show(text)` on hover and
 * `hide()` on pointer-out. It flips sides to stay on screen. Shown by a tap, it stays up (the finger lifting doesn't
 * hide it) until the next tap.
 */
export class Tooltip {
  private readonly box: Phaser.GameObjects.Container;
  private readonly bg: Phaser.GameObjects.Rectangle;
  private readonly label: Phaser.GameObjects.Text;
  private extra: Phaser.GameObjects.Container | null = null;
  /** Called with the tooltip's box (in layout pixels) whenever it moves, and with null when it hides. */
  onPlace: ((box: { x: number; y: number; w: number; h: number } | null) => void) | null = null;
  /** Shown by a tap: hide() waits for the next tap. */
  private sticky = false;

  constructor(private readonly scene: Phaser.Scene, private readonly width = 280) {
    this.bg = scene.add.rectangle(0, 0, width, 10, COLORS.tooltip, 0.97).setOrigin(0).setStrokeStyle(1.5, COLORS.border);
    this.label = text(scene, 10, 8, '', { fontSize: '13px', wordWrap: { width: width - 20 }, lineSpacing: 3 });
    this.box = scene.add.container(0, 0, [this.bg, this.label]).setDepth(5000).setVisible(false);
    const follow = () => this.box.visible && this.place();
    // The next tap hides a tooltip a tap showed (it comes before that tap's own pointerover, which may show another).
    const unstick = () => {
      if (!this.sticky) return;
      this.sticky = false;
      this.hide();
    };
    scene.input.on('pointermove', follow);
    scene.input.on('pointerdown', unstick);
    // Scenes that redraw by destroying their children take the tooltip with them: stop following then.
    this.box.once('destroy', () => {
      scene.input.off('pointermove', follow);
      scene.input.off('pointerdown', unstick);
    });
  }

  /** Show text, optionally followed by a diagram (e.g. from `reachDiagram`). */
  show(value: string, diagram?: { container: Phaser.GameObjects.Container; size: number }): void {
    this.extra?.destroy();
    this.extra = null;
    this.label.setText(value);
    let h = this.label.height + 16;
    if (diagram) {
      diagram.container.setPosition(10, h);
      this.box.add(diagram.container);
      this.extra = diagram.container;
      h += diagram.size + 10;
    }
    this.bg.setSize(this.width, h);
    this.box.setVisible(true);
    this.sticky = this.scene.input.activePointer.wasTouch;
    this.place();
  }

  hide(): void {
    if (this.sticky) return;
    this.box.setVisible(false);
    this.extra?.destroy();
    this.extra = null;
    this.onPlace?.(null);
  }

  private place(): void {
    const p = this.scene.input.activePointer;
    const h = this.bg.height;
    let x = p.worldX + 16;
    // Above a finger, which would cover it.
    let y = p.wasTouch ? p.worldY - h - 30 : p.worldY + 18;
    if (y < 4) y = p.worldY + 30;
    if (x + this.width > WIDTH - 4) x = p.worldX - this.width - 12;
    if (y + h > HEIGHT - 4) y = p.worldY - h - 10;
    this.box.setPosition(Math.max(4, x), Math.max(4, y));
    this.onPlace?.({ x: this.box.x, y: this.box.y, w: this.width, h });
  }
}

// ---- tile diagrams --------------------------------------------------------------

export interface ReachShape {
  kind: 'targets' | 'area' | 'cone' | 'self';
  tiles: { x: number; y: number }[];
}

/**
 * A small grid showing which tiles a skill covers: the user in gold at the centre,
 * covered tiles in red (attacks) or green (support). Top-left at (0,0) of the container.
 */
export function reachDiagram(
  scene: Phaser.Scene, shape: ReachShape, support: boolean, maxSize = 96,
): { container: Phaser.GameObjects.Container; size: number } {
  const R = Math.max(1, ...shape.tiles.map((t) => Math.max(Math.abs(t.x), Math.abs(t.y))));
  const n = R * 2 + 1;
  const cell = Math.max(6, Math.min(14, Math.floor(maxSize / n)));
  const size = cell * n;
  const covered = new Set(shape.tiles.map((t) => `${t.x},${t.y}`));
  const g = scene.add.graphics();
  const color = support ? hex(COLORS.good) : hex(COLORS.bad);
  for (let y = -R; y <= R; y++) {
    for (let x = -R; x <= R; x++) {
      const px = (x + R) * cell;
      const py = (y + R) * cell;
      const center = x === 0 && y === 0;
      g.fillStyle(center ? COLORS.glow : covered.has(`${x},${y}`) ? color : COLORS.panelDeep, center || covered.has(`${x},${y}`) ? 0.9 : 0.7);
      g.fillRect(px + 1, py + 1, cell - 2, cell - 2);
    }
  }
  return { container: scene.add.container(0, 0, [g]), size };
}

// ---- scroll list ------------------------------------------------------------------

/**
 * An item in a ScrollList: a ready container (`obj`), or `make`, which builds it the first time it scrolls into
 * view. Use `make` for long lists of heavy rows: only the rows on screen are ever built. `height` is needed up front.
 */
export type ScrollItem = { obj: Phaser.GameObjects.Container; height: number } | { make: () => Phaser.GameObjects.Container; height: number };

interface ListEntry {
  obj?: Phaser.GameObjects.Container;
  make?: () => Phaser.GameObjects.Container;
  height: number;
}

/** Where each keyed ScrollList of a scene was scrolled to; forgotten when the scene shuts down. */
const scrollOffsets = new WeakMap<Phaser.Scene, Map<string, number>>();
function scrollMemory(scene: Phaser.Scene): Map<string, number> {
  let m = scrollOffsets.get(scene);
  if (!m) {
    m = new Map();
    scrollOffsets.set(scene, m);
    scene.events.once('shutdown', () => scrollOffsets.delete(scene));
  }
  return m;
}

/**
 * A vertical list that shows as many whole items as fit in (x, y, w, h) and scrolls
 * one item at a time with the mouse wheel, by dragging the scroll bar on the right, or (touch) by swiping the list.
 * Items are containers laid out at their top-left; the list owns and destroys them.
 * Destroying `root` (e.g. with clearScene) cleans up the whole list, input listeners included.
 */
export class ScrollList {
  readonly root: Phaser.GameObjects.Container;
  private items: ListEntry[] = [];
  private offset = 0;
  private readonly bar: Phaser.GameObjects.Graphics;
  private readonly track: Phaser.GameObjects.Rectangle;
  /** Clips items to the list's box, so an item cut off at the bottom shows partly (a hint there is more). */
  private readonly maskShape: Phaser.GameObjects.Graphics;
  private dragging = false;
  /** A finger swiping the list: where it went down and the offset then. */
  private swipe: { y: number; offset: number } | null = null;
  /** Called whenever the scroll position changes. */
  onChange: ((offset: number) => void) | null = null;
  private readonly onWheel: (p: Phaser.Input.Pointer, over: unknown, dx: number, dy: number) => void;
  private readonly onMove: (p: Phaser.Input.Pointer) => void;
  private readonly onUp: () => void;
  private readonly onDown: (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => void;
  private readonly onShutdown = () => this.destroy();

  /**
   * `key` names the list so a screen redrawn with a new list (e.g. after picking a row) keeps its scroll position:
   * `setItems(…, 'keep')` on a new list with the same key starts where the last one was, until the scene ends.
   */
  constructor(
    private readonly scene: Phaser.Scene,
    readonly x: number, readonly y: number, readonly w: number, readonly h: number,
    private readonly gap = 4,
    private readonly key?: string,
  ) {
    if (key) this.offset = scrollMemory(scene).get(key) ?? 0;
    this.root = scene.add.container(x, y);
    this.track = scene.add.rectangle(w - 6, 0, 6, h, COLORS.panelDeep, 0.6).setOrigin(0).setInteractive({ useHandCursor: true });
    this.bar = scene.add.graphics();
    this.root.add([this.track, this.bar]);
    this.maskShape = scene.make.graphics({}, false);
    // In world coordinates: lists are placed directly in the scene, not inside a moved container.
    this.maskShape.fillStyle(0xffffff).fillRect(x, y, w, h);
    this.root.enableFilters();
    this.root.filters!.internal.addMask(this.maskShape, false, undefined, 'world');
    this.onWheel = (p, _over, _dx, dy) => {
      if (this.contains(p) && dy !== 0) this.scrollBy(Math.sign(dy));
    };
    this.onMove = (p) => {
      if (this.dragging) this.scrollToY(p.worldY);
      else if (this.swipe && p.isDown) this.swipeTo(p.worldY);
    };
    this.onUp = () => {
      this.dragging = false;
      this.swipe = null;
    };
    // Not on a row that drags somewhere else (e.g. into the lineup): that finger moves the row.
    this.onDown = (p, over) => {
      if (p.wasTouch && !over.some((o) => o.input?.draggable) && !this.dragging && this.root.visible && this.contains(p)) this.swipe = { y: p.worldY, offset: this.offset };
    };
    this.track.on('pointerdown', (p: Phaser.Input.Pointer) => {
      this.dragging = true;
      this.scrollToY(p.worldY);
    });
    scene.input.on('wheel', this.onWheel);
    scene.input.on('pointermove', this.onMove);
    scene.input.on('pointerup', this.onUp);
    scene.input.on('pointerdown', this.onDown);
    scene.events.once('shutdown', this.onShutdown);
    // However the list goes away (destroy(), clearScene, scene shutdown), stop listening to the scene's input.
    this.root.once('destroy', () => this.release());
  }

  private contains(p: Phaser.Input.Pointer): boolean {
    return p.worldX >= this.x && p.worldX <= this.x + this.w && p.worldY >= this.y && p.worldY <= this.y + this.h;
  }

  /** Replace the items. `at` = which end to show: keep the current offset, the top, or the end. */
  setItems(items: ScrollItem[], at: 'keep' | 'top' | 'end' = 'keep'): void {
    for (const it of this.items) it.obj?.destroy();
    this.items = items.map((it) => ({ ...it }));
    for (const it of this.items) if (it.obj) this.root.add(it.obj);
    if (at === 'top') this.offset = 0;
    if (at === 'end') this.offset = this.maxOffset();
    this.layout();
  }

  /** First item index that still lets the list end exactly at the last item. */
  private maxOffset(): number {
    let used = 0;
    for (let i = this.items.length - 1; i >= 0; i--) {
      used += this.items[i].height + (used ? this.gap : 0);
      if (used > this.h) return i + 1;
    }
    return 0;
  }

  scrollBy(n: number): void {
    this.offset = Math.max(0, Math.min(this.maxOffset(), this.offset + n));
    this.layout();
  }

  getOffset(): number {
    return this.offset;
  }

  /** Is the list scrolled all the way down? */
  atEnd(): boolean {
    return this.offset >= this.maxOffset();
  }

  private scrollToY(worldY: number): void {
    const max = this.maxOffset();
    const f = Math.max(0, Math.min(1, (worldY - this.y) / this.h));
    this.offset = Math.round(f * max);
    this.layout();
  }

  /** Follow a swiping finger: the list moves with it, an item at a time. */
  private swipeTo(worldY: number): void {
    const s = this.swipe!;
    const avg = this.items.length ? this.items.reduce((a, it) => a + it.height, 0) / this.items.length + this.gap : 1;
    const to = Math.max(0, Math.min(this.maxOffset(), s.offset - Math.round((worldY - s.y) / avg)));
    if (to === this.offset) return;
    this.offset = to;
    this.layout();
  }

  private layout(): void {
    if (!this.root.active) return;
    this.offset = Math.max(0, Math.min(this.maxOffset(), this.offset));
    let yy = 0;
    let bottom = 0;
    this.items.forEach((it, i) => {
      // Items from the offset down; the last one may be cut off by the mask, unless lists show whole rows only
      // (then the mask, an off-screen pass every frame, is never needed).
      const fits = wholeRows() ? yy + it.height <= this.h + 0.5 || yy === 0 : yy < this.h;
      const visible = i >= this.offset && fits;
      if (visible && !it.obj && it.make) {
        it.obj = it.make();
        this.root.add(it.obj);
      }
      it.obj?.setVisible(visible);
      if (visible) {
        it.obj!.setPosition(0, yy);
        bottom = yy + it.height;
        yy += it.height + this.gap;
      }
    });
    // The mask renders the list through an offscreen buffer the size of the whole canvas every frame:
    // only use it while an item is actually cut off at the bottom.
    this.root.renderFilters = bottom > this.h + 0.5;
    // Scroll bar: only when there is more than fits.
    const max = this.maxOffset();
    this.bar.clear();
    this.track.setVisible(max > 0);
    if (max > 0) {
      const shown = this.items.length - max;
      const thumbH = Math.max(14, (this.h * shown) / this.items.length);
      const thumbY = ((this.h - thumbH) * this.offset) / max;
      this.bar.fillStyle(COLORS.accent, 0.8).fillRoundedRect(this.w - 6, thumbY, 6, thumbH, 3);
    }
    if (this.key) scrollMemory(this.scene).set(this.key, this.offset);
    this.onChange?.(this.offset);
  }

  /** Remove the scene listeners and the mask; the items go with `root`. */
  private release(): void {
    this.scene.input?.off('wheel', this.onWheel);
    this.scene.input?.off('pointermove', this.onMove);
    this.scene.input?.off('pointerup', this.onUp);
    this.scene.input?.off('pointerdown', this.onDown);
    this.scene.events.off('shutdown', this.onShutdown);
    this.items = [];
    this.maskShape.destroy();
  }

  destroy(): void {
    this.root.destroy();
  }
}

// ---- monsters -----------------------------------------------------------------------

/** Monster art is a wider 96x80 SVG canvas (feet at y = 76), drawn facing right. */
export const MONSTER_W = 96;
/** Each monster type has its own sprite (public/art/monsters/<type id>.svg): its art.kind in its own colors. */
export const monsterKey = (type: string) => `monster-${type}`;

/**
 * A monster enemy (rat, slime, wolf) on a red-rimmed enemy base, facing left.
 * `height` is the same full art height human units use.
 */
export function monsterFigure(scene: Phaser.Scene, x: number, feetY: number, height: number, type: string): Phaser.GameObjects.Container {
  const kb = height / ART_H;
  const parts: Phaser.GameObjects.GameObject[] = [baseImage(scene, {
    color: hex('#c0392b'), rim: 0x2a0a0a, w: 34 * kb, h: 12 * kb,
    shadowW: 36 * kb, shadowH: 14 * kb, shadowDy: 1.5 * kb, line: Math.max(1.5, 2 * kb),
  })];
  const key = monsterKey(type);
  if (scene.textures.exists(key)) {
    // Creatures only use the lower part of the canvas, so they're drawn a little larger than people.
    const h = height * 1.25;
    parts.push(figureBody(scene, scene.add.image(0, 0, key).setOrigin(0.5, FEET / ART_H).setDisplaySize(MONSTER_W * (h / ART_H), h).setFlipX(true)));
  }
  return scene.add.container(x, feetY, parts);
}

/** A trait's kind as a color: good green, mixed gold, bad red. */
export const traitKindColor = (k: TraitKind) => (k === 'good' ? COLORS.good : k === 'bad' ? COLORS.bad : COLORS.gold);

/** Tooltip for a trait the party hasn't found out yet. */
export const HIDDEN_TRAIT_TIP = 'Hidden Trait\nYou find out what it is the first time it takes effect.';

/**
 * An adventurer's traits in a row: those the party knows by name (colored by kind), a "?" for each one still hidden.
 * With `tip`, hovering one shows what it does. With `maxWidth`, what doesn't fit is folded into "+N".
 */
export function traitTag(
  scene: Phaser.Scene, x: number, y: number, c: Pick<Character, 'traits' | 'hiddenTraits'>,
  opts: { fontSize?: number; label?: string; maxWidth?: number; tip?: Tooltip } = {},
): Phaser.GameObjects.Container {
  const size = opts.fontSize ?? 12;
  const box = scene.add.container(x, y);
  let cx = 0;
  const put = (s: string, color: string, info?: string) => {
    const t = text(scene, cx, 0, s, { fontSize: `${size}px`, color });
    box.add(t);
    const tip = opts.tip;
    if (info && tip) {
      t.setInteractive();
      t.on('pointerover', () => tip.show(info));
      t.on('pointerout', () => tip.hide());
    }
    cx += t.width + Math.round(size * 0.6);
    return t;
  };
  if (opts.label) put(opts.label, COLORS.dim);
  const items = [
    ...knownTraits(c).map((id) => ({ s: TRAITS[id].name, color: traitKindColor(TRAITS[id].kind), info: `${TRAITS[id].name}\n${TRAITS[id].description}` })),
    ...Array.from({ length: hiddenTraitCount(c) }, () => ({ s: '?', color: COLORS.purple, info: HIDDEN_TRAIT_TIP })),
  ];
  if (!items.length) put('No Traits', COLORS.dim);
  for (const [i, it] of items.entries()) {
    const t = put(it.s, it.color, it.info);
    // Out of room: this one and the rest become "+N" (their names in its tooltip).
    if (opts.maxWidth !== undefined && cx > opts.maxWidth && i > 0) {
      cx = t.x;
      t.destroy();
      const rest = items.slice(i);
      put(`+${rest.length}`, COLORS.dim, rest.map((r) => r.info.split('\n')[0]).join('\n'));
      break;
    }
  }
  box.setSize(cx, size + 4);
  return box;
}

/**
 * "Talent B  HP A · P.Atk C · ..." with each grade in its color. (x, y) is the top-left.
 * detail: false = only the overall grade. overall: false = only the per-stat grades. sep: between stats.
 */
export function talentTag(
  scene: Phaser.Scene, x: number, y: number, c: Pick<Character, 'talents'>, opts: { fontSize?: number; detail?: boolean; overall?: boolean; sep?: string } = {},
): Phaser.GameObjects.Container {
  const size = opts.fontSize ?? 12;
  const box = scene.add.container(x, y);
  let cx = 0;
  const put = (s: string, color: string, bold = false, gap = 0) => {
    const t = text(scene, cx, 0, s, { fontSize: `${size}px`, color, fontStyle: bold ? 'bold' : 'normal' });
    box.add(t);
    cx += t.width + gap;
  };
  if (opts.overall ?? true) {
    const overall = overallTalent(c);
    put('Talent ', COLORS.dim);
    put(overallTalentLabel(c), COLORS.talent[overall], true, size * 0.8);
  }
  if (opts.detail ?? true) {
    talentStats().forEach((k, i) => {
      if (i > 0) put(opts.sep ?? ' · ', COLORS.dim);
      put(`${STAT_INFO[k].short} `, COLORS.dim);
      const g = talentOf(c, k);
      put(g, COLORS.talent[g], true);
    });
  }
  box.setSize(cx, size + 4);
  return box;
}
