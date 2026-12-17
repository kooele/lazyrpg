import Phaser from 'phaser';
import { debugMode, setDebugMode } from '../game/debug';
import { session } from '../game/session';
import {
  FRAME_CAP_OPTIONS, GLOW_OPTIONS, GPU_OPTIONS, LIST_EDGE_OPTIONS, RESOLUTION_OPTIONS, STARTUP_GRAPHICS, loadGraphics, saveGraphics, uiScaleFor,
  type GraphicsSettings, type ResolutionSetting,
} from '../game/settings';
import { THEME_OPTIONS } from '../ui/theme';
import { CLEAR, COLORS, HEIGHT, UI_SCALE, WIDTH, applyTheme, button, confirmDialog, panel, setupCamera, text, usingTouch, clearScene } from '../ui/widgets';

const fmtScale = (s: number) => `${Number.isInteger(s) ? s : s.toFixed(2).replace(/0$/, '')}x`;
const pixels = (s: number) => `${Math.round(960 * s)}x${Math.round(640 * s)}`;

/**
 * Settings: the theme (parchment or dark) and graphics quality (glow, list edges, resolution, frame cap, graphics chip). Kept in the
 * browser, not in save files.
 * Opened from the main menu; `returnTo` is the scene to go back to.
 */
export class SettingsScene extends Phaser.Scene {
  private returnTo = 'MainMenu';
  private settings: GraphicsSettings = loadGraphics();
  private stored = true;
  private fpsText?: Phaser.GameObjects.Text;
  /**
   * Frames rendered since `fpsSince` (a performance.now() time). Counted here because Phaser's
   * `loop.actualFps` counts every browser animation frame, including those the frame cap skips.
   */
  private fpsFrames = 0;
  private fpsSince = 0;

  constructor() {
    super('Settings');
  }

  init(data: { returnTo?: string }): void {
    this.returnTo = data.returnTo ?? 'MainMenu';
  }

  create(): void {
    setupCamera(this);
    this.settings = loadGraphics();
    this.input.keyboard?.on('keydown-ESC', () => this.scene.start(this.returnTo));
    this.render();
  }

  update(): void {
    // update() runs once per frame the game renders, so the cap is reflected here.
    this.fpsFrames++;
    const now = performance.now();
    const elapsed = now - this.fpsSince;
    if (elapsed >= 1000) {
      this.fpsText?.setText(`Running at ${Math.round((this.fpsFrames * 1000) / elapsed)} FPS`);
      this.fpsFrames = 0;
      this.fpsSince = now;
    }
  }

  private scaleOf(r: ResolutionSetting): number {
    return uiScaleFor(r, {
      devicePixelRatio: window.devicePixelRatio || 1,
      windowWidth: window.innerWidth,
      windowHeight: window.innerHeight,
      screenWidth: window.screen?.width ?? 0,
      screenHeight: window.screen?.height ?? 0,
    });
  }

  private set(change: Partial<GraphicsSettings>): void {
    this.settings = { ...this.settings, ...change };
    this.stored = saveGraphics(this.settings);
    if (change.frameCap !== undefined) this.game.loop.setFPSLimit(change.frameCap);
    if (change.theme !== undefined) {
      applyTheme(change.theme);
      this.cameras.main.setBackgroundColor(CLEAR);
    }
    this.render();
  }

  private render(): void {
    clearScene(this);
    text(this, 24, 14, 'Settings', { fontSize: '30px', color: COLORS.gold });
    // What helps most when the game is slow, biggest first (glow filters and resolution, as measured on phones).
    text(this, 180, 17, 'How the game looks, and graphics quality.\nIf the game is slow: Glow Simple, then a lower Resolution, List Edges Whole Rows and 30 FPS.', {
      fontSize: '13px', color: COLORS.dim, lineSpacing: 1,
    });
    // Debug mode: refresh the quest board, guild hall and slave market, edit any member's look, talent, level, XP and
    // condition, set gold and renown.
    button(this, WIDTH - 24 - 170, 16, 170, 34, `Debug Mode: ${debugMode() ? 'On' : 'Off'}`, () => {
      setDebugMode(!debugMode());
      this.render();
    }, {
      selected: debugMode(), fontSize: 14,
    });

    const X = 24;
    const W = WIDTH - 48;
    const GAP = 8;
    const row = <T>(y: number, h: number, opts: { id: T; label: string }[], cur: T, label: (o: { id: T; label: string }) => string, pick: (id: T) => void, fontSize: number, x = X, w = W) => {
      const bw = (w - 32 - (opts.length - 1) * GAP) / opts.length;
      opts.forEach((o, i) => button(this, x + 16 + i * (bw + GAP), y, bw, h, label(o), () => pick(o.id), { selected: cur === o.id, fontSize }));
    };
    const section = (y: number, h: number, title: string, note: string) => {
      panel(this, X, y, W, h);
      const t = text(this, X + 16, y + 10, title, { fontSize: '20px', color: COLORS.gold });
      return text(this, X + 30 + t.width, y + 16, note, { fontSize: '14px', color: COLORS.dim });
    };

    // ---- theme, glow and list edges (at once), side by side ----
    let y = 62;
    const third = (W - 2 * GAP) / 3;
    const small = <T>(i: number, title: string, opts: { id: T; label: string; hint: string }[], cur: T, pick: (id: T) => void) => {
      const x = X + i * (third + GAP);
      panel(this, x, y, third, 120);
      text(this, x + 16, y + 10, title, { fontSize: '20px', color: COLORS.gold });
      row(y + 42, 34, opts, cur, (o) => o.label, pick, 13, x, third);
      text(this, x + 16, y + 82, opts.find((o) => o.id === cur)!.hint, { fontSize: '13px', wordWrap: { width: third - 32 }, lineSpacing: -1 });
    };
    small(0, 'Theme', THEME_OPTIONS, this.settings.theme, (id) => this.set({ theme: id }));
    small(1, 'Glow', GLOW_OPTIONS, this.settings.glow, (id) => this.set({ glow: id }));
    small(2, 'List Edges', LIST_EDGE_OPTIONS, this.settings.listEdges, (id) => this.set({ listEdges: id }));

    // ---- resolution (on reload) ----
    y = 190;
    section(y, 140, 'Resolution', `Now drawing ${pixels(UI_SCALE)} pixels (${fmtScale(UI_SCALE)}). Applies on reload.`);
    row(y + 44, 54, RESOLUTION_OPTIONS, this.settings.resolution, (o) => `${o.label}\n${pixels(this.scaleOf(o.id))}`, (id) => this.set({ resolution: id }), 15);
    const res = RESOLUTION_OPTIONS.find((o) => o.id === this.settings.resolution)!;
    text(this, X + 16, y + 106, res.hint, { fontSize: '14px', wordWrap: { width: W - 32 } });

    // ---- frame cap (at once) ----
    y = 338;
    this.fpsText = section(y, 106, 'Frame Rate Cap', 'Measuring FPS…');
    this.fpsFrames = 0;
    this.fpsSince = performance.now();
    row(y + 42, 34, FRAME_CAP_OPTIONS, this.settings.frameCap, (o) => o.label, (id) => this.set({ frameCap: id }), 16);
    const cap = FRAME_CAP_OPTIONS.find((o) => o.id === this.settings.frameCap)!;
    text(this, X + 16, y + 82, `${cap.hint} Applies at once.`, { fontSize: '14px', wordWrap: { width: W - 32 } });

    // ---- graphics chip (on reload) ----
    y = 452;
    section(y, 106, 'Graphics Chip', 'For laptops with two graphics chips. Applies on reload.');
    row(y + 42, 34, GPU_OPTIONS, this.settings.gpu, (o) => o.label, (id) => this.set({ gpu: id }), 16);
    const gpu = GPU_OPTIONS.find((o) => o.id === this.settings.gpu)!;
    text(this, X + 16, y + 82, `${gpu.hint} The browser may ignore this.`, { fontSize: '14px', wordWrap: { width: W - 32 } });

    // ---- back, and reload ----
    button(this, 24, HEIGHT - 54, 180, 40, 'Back', () => this.scene.start(this.returnTo), { fontSize: 16 });
    const pending = this.settings.resolution !== STARTUP_GRAPHICS.resolution || this.settings.gpu !== STARTUP_GRAPHICS.gpu;
    if (!this.stored) {
      text(this, 220, HEIGHT - 44, 'This browser won\'t store settings, so they last only until the page is closed.', { fontSize: '13px', color: COLORS.bad });
    } else if (pending) {
      text(this, 220, HEIGHT - 43, 'Reload the game to apply the new resolution or graphics chip.', { fontSize: '14px', color: COLORS.gold });
      button(this, WIDTH - 24 - 150, HEIGHT - 54, 150, 40, 'Reload Now', () => this.reload(), { fontSize: 15 });
    } else {
      text(this, 220, HEIGHT - 42, `${usingTouch() ? '' : 'Esc also goes back. '}Settings are kept in this browser, not in save files.`, { fontSize: '13px', color: COLORS.dim });
    }
  }

  private reload(): void {
    const go = () => window.location.reload();
    if (!session.state) go();
    else if (session.dirty) confirmDialog(this, 'Reload the game now?\nUnsaved progress will be lost.', go, 'Reload');
    else confirmDialog(this, 'Reload the game now?\nLoad your save afterwards to continue.', go, 'Reload');
  }
}
