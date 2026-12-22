import Phaser from 'phaser';
import { GUILD, LODGING_QUALITY, type Ring } from '../data/guild';
import { loanWeeksLeft, residents } from '../game/city';
import { QUALITY_TEXT } from '../game/condition';
import { titleCase } from '../game/titleCase';
import { requireState, session } from '../game/session';
import { cityHeader } from '../ui/hud';
import { COLORS, HEIGHT, WIDTH, button, figure, panel, setupCamera, text, clearScene } from '../ui/widgets';
import { figureKit } from '../game/gear';

const BLURB: Record<Ring, string> = {
  outer: 'A sturdy house a few streets up from the harbour. Your own roof: nights here cost nothing.',
  outer2: 'A sturdy house on a quiet lane by the river. Your own roof: nights here cost nothing.',
  middle: 'A handsome townhouse facing a little park inside the inner wall, among merchants and guild masters. Nights here cost nothing.',
  inner: 'A mansion on the square before the cathedral, a street away from the Lord\'s Manor. Nights here cost nothing.',
};

/**
 * One of the party's residences (from Residences on the city screen, or the Estate Office): who lives there.
 * Where members sleep is set per member in Manage Party; the day ends with End Day on the city screen.
 */
export class ResidenceScene extends Phaser.Scene {
  private ring: Ring = 'outer';

  constructor() {
    super('Residence');
  }

  init(data: { ring?: Ring }): void {
    this.ring = data.ring ?? 'outer';
  }

  create(): void {
    if (!session.state) {
      this.scene.start('MainMenu');
      return;
    }
    setupCamera(this);
    this.input.keyboard?.on('keydown-ESC', () => this.scene.start('City'));
    this.render();
  }

  private render(): void {
    clearScene(this);
    const state = requireState();
    cityHeader(this, state, GUILD.residences[this.ring].name);
    button(this, WIDTH - 176, 74, 160, 34, `Back to ${GUILD.city}`, () => this.scene.start('City'), { fontSize: 14 });
    text(this, 20, 82, BLURB[this.ring], { fontSize: '14px', wordWrap: { width: WIDTH - 220 }, lineSpacing: 3 });
    this.residence(this.ring);
  }

  /** A residence: who lives there (set in Manage Party), or where to buy it. */
  private residence(ring: Ring): void {
    const state = requireState();
    const home = GUILD.residences[ring];
    const owned = state.residences.includes(ring);
    const q = LODGING_QUALITY[ring];
    panel(this, 16, 130, WIDTH - 32, HEIGHT - 146);
    text(this, 30, 140, owned ? 'Yours: nights here are free (food still costs).' : `For Sale at the Estate Office: ${home.price} Gold`, {
      fontSize: '16px', color: owned ? COLORS.good : COLORS.gold,
    });
    text(this, 30, 164, titleCase(`Night quality ${q} of 3: counts as ${QUALITY_TEXT[q]} · room for ${GUILD.residences.capacity} residents`), { fontSize: '12px', color: COLORS.dim });
    if (!owned) {
      button(this, 30, 196, 300, 44, 'Go to the Estate Office', () => this.scene.start('Estate'), { fontSize: 14 });
      return;
    }
    const people = residents(state, ring);
    text(this, 30, 196, `Residents ${people.length}/${GUILD.residences.capacity}`, { fontSize: '15px', color: COLORS.gold });
    people.forEach((c, i) => {
      const x = 70 + i * 140;
      figure(this, x, 350, 110, c.appearance, figureKit(c));
      text(this, x, 362, c.name, { fontSize: '13px', align: 'center', wordWrap: { width: 130 } }).setOrigin(0.5, 0);
    });
    if (!people.length) text(this, 30, 226, 'Nobody lives here yet.', { fontSize: '13px', color: COLORS.dim });
    text(this, 30, 404, 'Choose where each member lodges in Manage Party.', { fontSize: '12px', color: COLORS.dim });
    const loan = state.loans?.[ring];
    if (loan) text(this, WIDTH - 30, 142, `Loan: ${loan.owed} Gold Owed · ${loan.payment} Gold Each Payday, ${loanWeeksLeft(loan)} Left`, { fontSize: '13px', color: COLORS.warn }).setOrigin(1, 0);
    button(this, 30, 426, 200, 40, 'Manage Party', () => this.scene.start('Party'), { fontSize: 14 });
  }
}
