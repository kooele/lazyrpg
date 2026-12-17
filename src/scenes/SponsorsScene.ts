import Phaser from 'phaser';
import { GUILD } from '../data/guild';
import type { Sponsor } from '../data/types';
import { markDirty, requireState, session } from '../game/session';
import { currentSponsor, endSponsorship, signBlock, signSponsor, sponsorPayout, sponsorTerms, sponsorsOf } from '../game/sponsors';
import { cityHeader } from '../ui/hud';
import { COLORS, HEIGHT, ScrollList, Tooltip, WIDTH, button, clearScene, confirmDialog, panel, setupCamera, text, toast, type ScrollItem } from '../ui/widgets';

/**
 * The Gilded Salon: where the city's wealthy meet, and sponsor a party they think well of. Each campaign has its own
 * sponsors (sponsors.ts); the party has at most one at a time.
 */
export class SponsorsScene extends Phaser.Scene {
  private tip!: Tooltip;

  constructor() {
    super('Sponsors');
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
    this.tip = new Tooltip(this);
    const state = requireState();
    const SP = GUILD.sponsors;
    cityHeader(this, state, 'Gilded Salon');
    button(this, WIDTH - 176, 74, 160, 34, `Back to ${GUILD.city}`, () => this.scene.start('City'), { fontSize: 14 });
    text(this, 20, 76, `The city's wealthy meet here, and some will sponsor a party they think well of, each on their own terms, paying more the higher your rank. A patron offers once your renown reaches what they ask, and withdraws if it falls below. One sponsor at a time; after ending a sponsorship, no one signs for ${SP.cooldownDays} days.`, {
      fontSize: '13px', wordWrap: { width: WIDTH - 220 },
    });
    // The party's sponsor.
    const now = currentSponsor(state);
    panel(this, 16, 138, WIDTH - 32, 64);
    if (now && state.sponsor) {
      text(this, 30, 146, `Your Sponsor: ${now.name}, ${now.title}`, { fontSize: '15px', color: COLORS.gold });
      text(this, 30, 170, `${sponsorTerms(now, sponsorPayout(state, now))} Since Day ${state.sponsor.since}: ${state.sponsor.paid} gold so far.`, { fontSize: '12px', color: COLORS.dim, wordWrap: { width: WIDTH - 260 } });
      button(this, WIDTH - 210, 152, 180, 36, 'End Sponsorship', () => {
        confirmDialog(this, `End ${now.name}'s sponsorship?\nNo sponsor will sign for ${SP.cooldownDays} days.`, () => {
          const err = endSponsorship(state);
          if (err) return toast(this, err, COLORS.bad);
          markDirty();
          this.render();
        }, 'End It');
      }, { fontSize: 13, fill: COLORS.fillDanger });
    } else {
      text(this, 30, 146, 'Your Sponsor: None', { fontSize: '15px', color: COLORS.dim });
      const free = state.sponsorFreeDay ?? 0;
      text(this, 30, 170, free > state.day ? `You ended a sponsorship: no one signs before Day ${free}.` : `Sign with any patron whose renown you meet. You have ${Math.floor(state.renown)} renown.`, { fontSize: '12px', color: COLORS.dim });
    }
    const list = new ScrollList(this, 16, 210, WIDTH - 32, HEIGHT - 226, 6, 'sponsors');
    list.setItems(sponsorsOf(state).map((d) => this.row(d)), 'keep');
  }

  /** A patron: who, their terms, and Sign (or why not). */
  private row(d: Sponsor): ScrollItem {
    return { height: 66, make: () => {
      const state = requireState();
      const row = this.add.container(0, 0);
      const met = state.renown >= d.minRenown;
      const mine = state.sponsor?.id === d.id;
      const W = WIDTH - 56;
      row.add(panel(this, 0, 0, W, 66, mine ? COLORS.panelLight : met ? COLORS.panel : COLORS.panelLocked));
      if (mine) row.add(this.add.rectangle(0, 0, W, 66).setOrigin(0).setStrokeStyle(2, COLORS.accent));
      const ink = met ? COLORS.text : COLORS.dim;
      const name = text(this, 12, 8, d.name, { fontSize: '16px', color: ink });
      row.add(name);
      row.add(text(this, 12 + name.width + 10, 11, d.title, { fontSize: '12px', color: COLORS.dim }));
      row.add(text(this, 12, 34, sponsorTerms(d, sponsorPayout(state, d)), { fontSize: '13px', color: met ? COLORS.gold : COLORS.dim, wordWrap: { width: 560 } }));
      row.add(text(this, W - 222, 10, `Needs ${d.minRenown} Renown`, { fontSize: '12px', color: met ? COLORS.good : COLORS.bad }).setOrigin(1, 0));
      const block = signBlock(state, d.id);
      const free = state.sponsorFreeDay ?? 0;
      const label = mine ? 'Your Sponsor' : !met ? 'Not Enough Renown' : currentSponsor(state) ? 'One Sponsor at a Time' : free > state.day ? `Signs from Day ${free}` : 'Sign';
      row.add(button(this, W - 210, 15, 198, 36, label, () => {
        this.tip.hide();
        const err = signSponsor(state, d.id);
        if (err) return toast(this, err, COLORS.bad);
        markDirty();
        this.render();
        toast(this, `${d.name} now sponsors your party.`, COLORS.good);
      }, {
        enabled: !block, selected: mine, fontSize: 13, fill: COLORS.fillGo,
        onHover: () => this.tip.show(`${d.name}, ${d.title}\n${sponsorTerms(d, sponsorPayout(state, d))}\nAsks for a party with ${d.minRenown} renown; withdraws if yours falls below it.${block && !mine ? `\n${block}` : ''}`),
        onOut: () => this.tip.hide(),
      }));
      return row;
    } };
  }
}
