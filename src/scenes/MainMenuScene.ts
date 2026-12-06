import Phaser from 'phaser';
import { session } from '../game/session';

/** Shown on the main menu: version.json, with the build digit counted up at build time (vite.config.ts). */
const GAME_VERSION = __GAME_VERSION__;
import { COLORS, HEIGHT, TOUCH, WIDTH, button, confirmDialog, figure, text, setupCamera } from '../ui/widgets';

export class MainMenuScene extends Phaser.Scene {
  constructor() {
    super('MainMenu');
  }

  create(): void {
    setupCamera(this);
    this.drawBackdrop();

    text(this, WIDTH / 2, 140, 'L RPG', { fontSize: '72px', color: COLORS.gold, fontStyle: 'bold' }).setOrigin(0.5);

    const inGame = session.state !== null;
    const items: [string, () => void, boolean][] = [
      ['Continue', () => this.scene.start('City'), inGame],
      ['New Game', () => this.newGame(), true],
      ['Save Game', () => this.scene.start('SaveLoad', { mode: 'save' }), inGame],
      ['Load Game', () => this.scene.start('SaveLoad', { mode: 'load' }), true],
      ['Quick Battle (Demo)', () => this.scene.start('DemoCamp'), true],
      ['Guide', () => this.scene.start('Glossary', { returnTo: 'MainMenu' }), true],
      ['Settings', () => this.scene.start('Settings', { returnTo: 'MainMenu' }), true],
    ];
    let y = 196;
    for (const [label, action, enabled] of items) {
      button(this, WIDTH / 2 - 130, y, 260, 46, label, action, { enabled, fontSize: 20 });
      y += 54;
    }

    if (inGame && session.dirty) {
      text(this, WIDTH / 2, y + 4, 'You have unsaved progress.', { color: COLORS.dim, fontSize: '14px' }).setOrigin(0.5);
    }
    // Phones and tablets: the browser's bars take room the game could use.
    if (TOUCH && this.scale.fullscreen.available) {
      const full = this.scale.isFullscreen;
      button(this, WIDTH - 164, 14, 150, 34, full ? 'Exit Full Screen' : 'Full Screen', () => {
        if (full) this.scale.stopFullscreen();
        else {
          this.scale.startFullscreen();
          // Where the browser allows it, keep the screen sideways.
          (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> })?.lock?.('landscape').catch(() => undefined);
        }
      }, { fontSize: 14 });
      // Relabel the button however full screen starts or ends (the browser's back gesture ends it too).
      const relabel = () => this.scene.restart();
      this.scale.on(Phaser.Scale.Events.ENTER_FULLSCREEN, relabel);
      this.scale.on(Phaser.Scale.Events.LEAVE_FULLSCREEN, relabel);
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
        this.scale.off(Phaser.Scale.Events.ENTER_FULLSCREEN, relabel);
        this.scale.off(Phaser.Scale.Events.LEAVE_FULLSCREEN, relabel);
      });
    }
    text(this, WIDTH / 2, HEIGHT - 24, `Version ${GAME_VERSION}`, { fontSize: '13px', color: COLORS.dim }).setOrigin(0.5);
  }

  private newGame(): void {
    const start = () => this.scene.start('Campaign', { mode: 'new' });
    if (session.state && session.dirty) {
      confirmDialog(this, 'Start a new game?\nUnsaved progress will be lost.', start, 'New Game');
    } else {
      start();
    }
  }

  private drawBackdrop(): void {
    const g = this.add.graphics();
    g.lineStyle(1, COLORS.bgLine, 1);
    for (let x = 0; x <= WIDTH; x += 48) g.lineBetween(x, 0, x, HEIGHT);
    for (let y = 0; y <= HEIGHT; y += 48) g.lineBetween(0, y, WIDTH, y);
    // A little standoff: two adventurers facing two bandits.
    figure(this, 140, 470, 120, { color: '#3d7be0', look: { sex: 'male', skin: 'light', face: 1, hair: 'crewCut', hairColor: 'brown' } }, { art: 'sword_shield', outfit: 'plate' });
    figure(this, 230, 560, 110, { color: '#36b37e', look: { sex: 'female', skin: 'fair', face: 2, hair: 'braided', hairColor: 'red' } }, { art: 'staff', outfit: 'clothes' });
    figure(this, 820, 470, 120, { color: '#c0392b', model: 'm3' }, { art: 'spear', outfit: 'mail' }, { enemy: true });
    figure(this, 730, 560, 110, { color: '#c0392b', model: 'f3' }, { art: 'bow', outfit: 'leatherArmor' }, { enemy: true });
  }
}
