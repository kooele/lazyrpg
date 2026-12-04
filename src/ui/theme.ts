/**
 * The look of the game's screens: an illuminated-parchment theme, in a light version (ink on parchment) and a dark
 * one (parchment-colored ink on leather). The player picks one in Settings; it applies at once.
 *
 * Every color a screen draws with comes from the active palette (COLORS in widgets.ts), so a new screen drawn after
 * a switch uses the new theme. Battle maps, unit art and the city map keep their own colors in both themes.
 */

export type ThemeId = 'parchment' | 'dark';

export interface Palette {
  /** Behind everything (the camera background). */
  bg: number;
  /** Faint lines drawn on the background (the main menu's grid). */
  bgLine: number;
  panel: number;
  /** Buttons and raised rows. */
  panelLight: number;
  /** Sunken boxes: empty slots, bar tracks' surroundings. */
  panelDeep: number;
  /** The top bar of the city screens. */
  header: number;
  border: number;
  /** The thin inner line of a panel's double border. */
  borderInner: number;
  /** Frames of selected things and the scroll bar. */
  accent: number;
  /** The candlelight glow around highlighted things (selected and hovered buttons, badges). */
  glow: number;
  /** How strong the glow is (multiplies each glow's strength) and how far it spreads (multiplies its reach). */
  glowStrength: number;
  glowSpread: number;
  hover: number;
  selected: number;
  selectedHover: number;
  /** Button fills for kinds of action: go ahead, leave or risk, routine. */
  fillGo: number;
  fillDanger: number;
  fillCool: number;
  fillAmber: number;
  /** Panels of things that are owned, or not allowed. */
  panelOwned: number;
  panelLocked: number;
  tooltip: number;
  barTrack: number;
  /** Shade behind dialogs. */
  shade: number;
  shadeAlpha: number;
  text: string;
  dim: string;
  /** Disabled labels. */
  faint: string;
  good: string;
  bad: string;
  gold: string;
  /** Friendly/your side (blue), magical/rare (purple), warnings (orange), plain grey items. */
  info: string;
  purple: string;
  warn: string;
  grey: string;
  /** Rank badges S..D. */
  rank: { S: number; A: number; B: number; C: number; D: number };
  /** Text on a rank badge. */
  rankText: string;
  /** Talent grades S..F. */
  talent: { S: string; A: string; B: string; C: string; D: string; F: string };
  /** Bars: health, morale, obedience, XP, relationship. */
  barHealth: number;
  barMorale: number;
  barObedience: number;
  barXp: number;
  barRelation: number;
  /** Toast and label backgrounds (CSS color with alpha). */
  toastBg: string;
  /** CSS colors for the HTML inputs and text boxes laid over the canvas. */
  /** How strongly panels and the backdrop are textured (grain, mottling, fibers): 0 is flat. */
  grain: number;
  /** How much a panel darkens toward its edges, like aged parchment. */
  burn: number;
  /**
   * The page around the game window: its color, and the window's frame (a light inner line, a broad band and a
   * light outer line). `vignette` darkens the backdrop toward the window's edges.
   */
  page: { bg: string; frameLine: string; frameBand: string; vignette: string };
  css: { inputBg: string; inputBorder: string; focus: string; selectBg: string; selectText: string };
}

export const PALETTES: Record<ThemeId, Palette> = {
  parchment: {
    bg: 0xdcc697,
    bgLine: 0xcdb581,
    panel: 0xefe2c0,
    panelLight: 0xe4cf9f,
    panelDeep: 0xcfb88a,
    header: 0xe9d9b0,
    border: 0x7a5a36,
    borderInner: 0xb59a6c,
    accent: 0x8e2a1f,
    glow: 0xf0a530,
    // Amber shows faintly on tan: stronger and wider than on dark leather.
    glowStrength: 2,
    glowSpread: 1.4,
    hover: 0xd9c08a,
    selected: 0xf1cf85,
    selectedHover: 0xeac06a,
    fillGo: 0xc9d4a0,
    fillDanger: 0xe2b59a,
    fillCool: 0xcfcab0,
    fillAmber: 0xe8c98a,
    panelOwned: 0xdde3bb,
    panelLocked: 0xd8c9a5,
    tooltip: 0xf6ecd3,
    barTrack: 0xbfa577,
    shade: 0x2b1d13,
    shadeAlpha: 0.55,
    text: '#3b2a1a',
    dim: '#654a2e',
    faint: '#9a8463',
    good: '#2f6a2a',
    bad: '#a3261b',
    gold: '#8a5a10',
    info: '#1f5f8a',
    purple: '#6a3f9a',
    warn: '#b0520c',
    grey: '#6f685c',
    rank: { S: 0x9a63c8, A: 0xd9a032, B: 0x8fa9cc, C: 0xb57e4e, D: 0x8a8578 },
    rankText: '#2b1d13',
    talent: { S: '#c0520a', A: '#8a5a10', B: '#2f6a2a', C: '#3b2a1a', D: '#7a6a55', F: '#a3261b' },
    barHealth: 0x3f8f3a,
    barMorale: 0xc08a1e,
    barObedience: 0x5f7fae,
    barXp: 0x6a55c8,
    barRelation: 0xc8407f,
    toastBg: '#f6ecd3f0',
    grain: 1,
    burn: 0.32,
    page: { bg: '#2a1d13', frameLine: '#c9a04e', frameBand: '#4a3220', vignette: 'rgba(110, 70, 30, 0.28)' },
    css: { inputBg: '#f6ecd3', inputBorder: '#7a5a36', focus: '#f0a530', selectBg: '#f0a530', selectText: '#2b1d13' },
  },
  dark: {
    bg: 0x17110b,
    bgLine: 0x231a12,
    panel: 0x2a1e14,
    panelLight: 0x3a2a1c,
    panelDeep: 0x120d08,
    header: 0x221810,
    border: 0x8a6a3e,
    borderInner: 0x5a4428,
    accent: 0xe0b44c,
    glow: 0xf0a530,
    glowStrength: 0.75,
    glowSpread: 1,
    hover: 0x4a3624,
    selected: 0x5a4218,
    selectedHover: 0x6b4f1e,
    fillGo: 0x2c4a2a,
    fillDanger: 0x5a2a1e,
    fillCool: 0x2e2a2c,
    fillAmber: 0x4a3418,
    panelOwned: 0x24301c,
    panelLocked: 0x1c150e,
    tooltip: 0x1c140d,
    barTrack: 0x0c0805,
    shade: 0x000000,
    shadeAlpha: 0.6,
    text: '#ecdcb6',
    dim: '#b39d78',
    faint: '#6e5d45',
    good: '#8fd17f',
    bad: '#ff8a75',
    gold: '#e8be5a',
    info: '#8ecbff',
    purple: '#c4a0f0',
    warn: '#f0a060',
    grey: '#a8a196',
    rank: { S: 0xb87fe0, A: 0xe0b44c, B: 0x9fb7d8, C: 0xc08a5a, D: 0x8a8478 },
    rankText: '#1a1410',
    talent: { S: '#ff9f43', A: '#e8be5a', B: '#8fd17f', C: '#ecdcb6', D: '#a39278', F: '#ff8a75' },
    barHealth: 0x6fdc8c,
    barMorale: 0xe0b44c,
    barObedience: 0x9fb7d8,
    barXp: 0x8d7be8,
    barRelation: 0xe05a9b,
    toastBg: '#120d08e8',
    grain: 0.7,
    burn: 0.3,
    page: { bg: '#080604', frameLine: '#8a6a3e', frameBand: '#24190f', vignette: 'rgba(0, 0, 0, 0.45)' },
    css: { inputBg: '#221810', inputBorder: '#8a6a3e', focus: '#f0a530', selectBg: '#e0b44c', selectText: '#1a1410' },
  },
};

export const THEME_OPTIONS: { id: ThemeId; label: string; hint: string }[] = [
  { id: 'parchment', label: 'Parchment', hint: 'Dark ink on light parchment.' },
  { id: 'dark', label: 'Dark', hint: 'Parchment-colored ink on dark leather. Easier on the eyes at night.' },
];

/** Headings, titles and large labels. */
export const TITLE_FONT = '"Cinzel", "Georgia", serif';
/** Everything else. */
export const BODY_FONT = '"EB Garamond", "Georgia", serif';
/**
 * EB Garamond is drawn smaller than the sans-serif the layouts were made with: body text is drawn this much larger,
 * so a "13px" label is about as tall and as wide as before.
 */
export const BODY_FONT_SCALE = 1.15;
/** Text this large (after scaling) or larger is drawn in the title font. */
export const TITLE_FONT_FROM = 20;

/** Lighten (amount > 0) or darken (amount < 0) a color by a fraction of the way to white or black. */
export function shade(color: number, amount: number): number {
  const ch = (shift: number) => {
    const v = (color >> shift) & 0xff;
    return Math.round(amount >= 0 ? v + (255 - v) * amount : v * (1 + amount));
  };
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}
