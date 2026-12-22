import Phaser from 'phaser';
import { GUILD, LODGING_QUALITY, RINGS, type Ring } from '../data/guild';
import { buyResidence, loanTerms, loanWeeksLeft, residenceSaleGold, residenceSellPrice, residents, sellResidence } from '../game/city';
import { QUALITY_TEXT, lodgingName } from '../game/condition';
import { titleCase } from '../game/titleCase';
import { markDirty, requireState, session } from '../game/session';
import { cityHeader } from '../ui/hud';
import { COLORS, HEIGHT, WIDTH, button, confirmDialog, panel, setupCamera, text, toast, clearScene } from '../ui/widgets';

/** Which part of the city each residence is in (the townhouse and the mansion are both in the Inner City). */
const DISTRICT: Record<Ring, string> = { outer: 'Outer City Residence', outer2: 'Outer City Residence', middle: 'Inner City Residence', inner: 'Inner City Residence' };
const BLURB: Record<Ring, string> = {
  outer: 'A sturdy house a few streets up from the harbour, with the masts in view from its upper windows.',
  outer2: 'A sturdy house on a quiet lane by the river, a short walk from the guild.',
  middle: 'A handsome townhouse facing a little park inside the inner wall, among merchants and guild masters.',
  inner: 'A mansion on the square before the cathedral, a street away from the Lord\'s Manor.',
};

/** The Estate Office (Inner City): buy (outright or with a loan) and sell the party's residences. */
export class EstateScene extends Phaser.Scene {
  constructor() {
    super('Estate');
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
    cityHeader(this, state, 'Estate Office');
    button(this, WIDTH - 176, 74, 160, 34, `Back to ${GUILD.city}`, () => this.scene.start('City'), { fontSize: 14 });
    text(this, 20, 82, `Free nights for up to ${GUILD.residences.capacity} residents each, as good as an inn of the same standing.\nThe office buys one back for ${Math.round(GUILD.residences.sellShare * 100)}% of its price. Choose residents in Manage Party.`, {
      fontSize: '13px', color: COLORS.dim, wordWrap: { width: WIDTH - 220 }, lineSpacing: 3,
    });

    RINGS.forEach((ring, i) => {
      const home = GUILD.residences[ring];
      const owned = state.residences.includes(ring);
      const loan = state.loans?.[ring];
      const x = 16 + i * 236;
      const y = 130;
      const w = 228;
      panel(this, x, y, w, HEIGHT - 146, owned ? COLORS.panelOwned : COLORS.panel);
      const title = text(this, x + 14, y + 12, home.name, { fontSize: '19px', color: owned ? COLORS.good : COLORS.text });
      for (let size = 18; title.width > w - 28 && size >= 13; size--) title.setFontSize(size).setY(y + 12 + (19 - size) / 2);
      text(this, x + 14, y + 40, DISTRICT[ring], { fontSize: '13px', color: COLORS.dim });
      // Each line goes below the one before, however far the text wraps.
      let ty = y + 70;
      const line = (t: string, style: Phaser.Types.GameObjects.Text.TextStyle, gap: number) => {
        const o = text(this, x + 14, ty, t, { wordWrap: { width: w - 28 }, ...style });
        ty += o.height + gap;
        return o;
      };
      line(BLURB[ring], { fontSize: '13px', lineSpacing: 3 }, 10);
      const q = LODGING_QUALITY[ring];
      line(titleCase(`Night quality ${q} of 3: counts as ${QUALITY_TEXT[q]}`), { fontSize: '12px', color: COLORS.dim }, 14);
      // With a loan on it, what's left to pay takes the place of the price (and of the line saying it's theirs): the card
      // still has room for six residents' names.
      if (loan) {
        line(`Loan: ${loan.owed} Gold Owed`, { fontSize: '18px', color: COLORS.warn }, 2);
        line(`${loan.payment} Gold Each Payday, ${loanWeeksLeft(loan)} Left`, { fontSize: '13px', color: COLORS.warn }, 4);
      } else line(`Price: ${home.price} Gold`, { fontSize: '18px', color: COLORS.gold }, 4);
      line(`Sells Back for ${residenceSellPrice(ring)} Gold${loan ? ', Less Loan' : ''}`, { fontSize: '12px', color: COLORS.dim }, 18);
      if (owned) {
        if (!loan) line('You own this residence.', { fontSize: '14px', color: COLORS.good }, 6);
        const people = residents(state, ring);
        text(this, x + 14, ty, `Residents ${people.length}/${GUILD.residences.capacity}: ${people.map((c) => c.name).join(', ') || 'Nobody Yet'}`, {
          fontSize: '12px', color: COLORS.dim, wordWrap: { width: w - 28 }, lineSpacing: 2,
        });
        button(this, x + 14, HEIGHT - 120, w - 28, 40, 'Go There', () => this.scene.start('Residence', { ring }), { fontSize: 14, fill: COLORS.fillGo });
        const back = residenceSaleGold(state, ring);
        // A loan bigger than the office's price takes all of it: the residence goes back for nothing.
        const giveBack = !!loan && back === 0;
        const ask = giveBack ? `Give the ${home.name} back? The office pays ${residenceSellPrice(ring)} gold, and you owe ${loan.owed} on its loan: that settles it, and you get nothing.`
          : loan ? `Sell the ${home.name}? The office pays ${residenceSellPrice(ring)} gold less the ${loan.owed} you owe on its loan: ${back} gold.` : `Sell the ${home.name} for ${back} gold?`;
        button(this, x + 14, HEIGHT - 72, w - 28, 40, giveBack ? 'Give Back' : `Sell for ${back} Gold`, () => confirmDialog(this,
          `${ask}${residents(state, ring).length ? `\nIts residents go back to their default lodging (adventurers: ${lodgingName(GUILD.lodging.adventurerDefault)}, slaves: ${lodgingName(GUILD.lodging.slaveDefault)}) until you move them.` : ''}`, () => {
            const gold = sellResidence(state, ring);
            markDirty();
            this.render();
            toast(this, giveBack ? 'The office takes the keys, and the loan is settled.' : `Sold for ${gold} gold.`);
          }, giveBack ? 'Give Back' : 'Sell'), { fontSize: 14 });
      } else {
        const t = loanTerms(ring);
        const { weeks } = GUILD.residences.loan;
        line(`Or with a loan: ${t.down} gold now, then ${t.payment} each payday for ${weeks} weeks (${t.down + t.owed} in all).`, { fontSize: '12px', color: COLORS.dim, lineSpacing: 2 }, 0);
        const buy = (withLoan: boolean) => {
          const err = buyResidence(state, ring, withLoan);
          if (err) return toast(this, err, COLORS.bad);
          markDirty();
          this.render();
          toast(this, 'The keys are yours. Move members in from Manage Party.');
        };
        button(this, x + 14, HEIGHT - 120, w - 28, 40, `Buy for ${home.price} Gold`, () => confirmDialog(this, `Buy the ${home.name} for ${home.price} gold?`, () => buy(false), 'Buy'),
          { fontSize: 14, enabled: state.gold >= home.price, fill: COLORS.fillGo });
        button(this, x + 14, HEIGHT - 72, w - 28, 40, `Loan: ${t.down} Gold Now`, () => confirmDialog(this,
          `Buy the ${home.name} with a loan?\nYou pay ${t.down} gold now, then ${t.payment} each payday for ${weeks} weeks: ${t.down + t.owed} in all.\nIf you can't make a payment, the office takes the residence back.`, () => buy(true), 'Take the Loan'),
          { fontSize: 14, enabled: state.gold >= t.down });
        const short = state.gold < t.down ? `You need ${t.down - state.gold} more gold for the loan.` : state.gold < home.price ? `You need ${home.price - state.gold} more gold to buy it.` : '';
        if (short) text(this, x + 14, HEIGHT - 142, short, { fontSize: '12px', color: COLORS.bad });
      }
    });
  }
}
