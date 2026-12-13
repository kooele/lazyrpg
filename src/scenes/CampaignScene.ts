import Phaser from 'phaser';
import type { CampaignSettings } from '../data/types';
import { DEFAULT_CAMPAIGN, SPEED_OPTIONS, STRATEGY_OPTIONS, TACTICS_OPTIONS, type CampaignOption } from '../game/campaign';
import { requireState } from '../game/session';
import { COLORS, HEIGHT, WIDTH, button, clearScene, panel, setupCamera, text } from '../ui/widgets';

interface CampaignData {
  /** 'new': pick the difficulty of a new campaign, then make the character. 'view': the current campaign's, read only. */
  mode?: 'new' | 'view';
  /** The choices so far (coming back from the character creator). */
  campaign?: CampaignSettings;
}

/**
 * Campaign difficulty: Game Speed, Strategy Layer and Tactical Layer. Chosen before a new campaign's character is made
 * and kept in its save; from the city's menu it shows the current campaign's, which can't be changed.
 */
export class CampaignScene extends Phaser.Scene {
  private mode: 'new' | 'view' = 'new';
  private campaign: CampaignSettings = { ...DEFAULT_CAMPAIGN };

  constructor() {
    super('Campaign');
  }

  init(data: CampaignData): void {
    this.mode = data.mode ?? 'new';
    this.campaign = { ...(this.mode === 'view' ? requireState().campaign : data.campaign ?? DEFAULT_CAMPAIGN) };
  }

  create(): void {
    setupCamera(this);
    this.input.keyboard?.on('keydown-ESC', () => this.back());
    this.render();
  }

  private back(): void {
    this.scene.start(this.mode === 'view' ? 'City' : 'MainMenu');
  }

  private render(): void {
    clearScene(this);
    const fixed = this.mode === 'view';
    const t = text(this, 24, 14, fixed ? 'Campaign' : 'New Campaign', { fontSize: '30px', color: COLORS.gold });
    text(this, t.width + 44, 28, fixed
      ? 'This campaign\'s difficulty. It was set when the campaign began and can\'t be changed.'
      : 'Choose the difficulty of this campaign. It is kept with its saves and can\'t be changed later.', { fontSize: '14px', color: COLORS.dim });

    const X = 24;
    const W = WIDTH - 48;
    const GAP = 8;
    const section = <T extends string>(y: number, title: string, note: string, opts: CampaignOption<T>[], cur: T, pick: (id: T) => void) => {
      panel(this, X, y, W, 136);
      const h = text(this, X + 16, y + 10, title, { fontSize: '20px', color: COLORS.gold });
      text(this, X + 30 + h.width, y + 16, note, { fontSize: '14px', color: COLORS.dim });
      const bw = (W - 32 - (opts.length - 1) * GAP) / opts.length;
      opts.forEach((o, i) => button(this, X + 16 + i * (bw + GAP), y + 46, bw, 40, o.label, () => pick(o.id), {
        selected: cur === o.id, fontSize: 16, enabled: !fixed || cur === o.id,
      }));
      const chosen = opts.find((o) => o.id === cur)!;
      text(this, X + 16, y + 98, chosen.effect, { fontSize: '14px' });
    };
    const set = (change: Partial<CampaignSettings>) => {
      this.campaign = { ...this.campaign, ...change };
      this.render();
    };
    section(62, 'Game Speed', 'How long the grind is.', SPEED_OPTIONS, this.campaign.speed, (speed) => set({ speed }));
    section(208, 'Strategy Layer', 'How hard it is to stay afloat and progress with gold.', STRATEGY_OPTIONS, this.campaign.strategy, (strategy) => set({ strategy }));
    section(354, 'Tactical Layer', 'How hard battles are.', TACTICS_OPTIONS, this.campaign.tactics, (tactics) => set({ tactics }));

    button(this, 24, HEIGHT - 66, 200, 46, 'Back', () => this.back(), { fontSize: 16 });
    if (!fixed) {
      button(this, WIDTH - 24 - 300, HEIGHT - 66, 300, 46, 'Create Your Character', () => {
        this.scene.start('CharacterCreator', { mode: 'main', campaign: this.campaign });
      }, { fill: COLORS.fillGo, fontSize: 18 });
    }
  }
}
