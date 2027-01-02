import Phaser from 'phaser';
import { SKILLS } from '../data/content';
import { GUILD } from '../data/guild';
import type { Character, Offer } from '../data/types';
import { buySlave, leaderAwayBlock, marketBuyPrice, nextShipmentDay, refreshMarket, sellSlave } from '../game/city';
import { askingPrice, offerObedience } from '../game/slaveMarket';
import { debugMode } from '../game/debug';
import { isSlave } from '../game/contracts';
import { adventurerRank } from '../game/guild';
import { markDirty, requireState, session } from '../game/session';
import { MARKET_SORTS, nextSort, sortPeople, type PeopleSort, type SortDir } from '../game/sorting';
import { cityHeader } from '../ui/hud';
import { COLORS, HEIGHT, ScrollList, Tooltip, WIDTH, button, confirmDialog, fitLine, figure, fittedList, panel, setupCamera, sortBar, talentTag, text, toast, traitTag, type ScrollItem, clearScene } from '../ui/widgets';
import { levelClass } from '../game/classes';
import { figureKit, weaponName } from '../game/gear';
import { greedWord } from '../game/people';

/** The slave market: buy slaves, and sell your own back. It doesn't take prisoners (they're registered at the city gate). */
export class MarketScene extends Phaser.Scene {
  /** Order of the slaves for sale (highest level first by default). */
  private sort: { key: PeopleSort; dir: SortDir } = { key: 'level', dir: 'desc' };
  /** Hover text (traits). */
  private tip!: Tooltip;

  constructor() {
    super('Market');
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
    cityHeader(this, state, 'Slave Market');
    button(this, WIDTH - 176, 74, 160, 34, `Back to ${GUILD.city}`, () => this.scene.start('City'), { fontSize: 14 });
    // Buying needs the party's leader in the city: while they're out on the road, that takes the intro's place.
    const away = leaderAwayBlock(state);
    text(this, 20, 76, away ?? 'Slaves fight for no pay, but the party must feed and house them every day.', { fontSize: '13px', color: away ? COLORS.bad : COLORS.text });
    const idx = state.market.priceIndex;
    const mood = idx >= 1.15 ? 'high' : idx <= 0.87 ? 'low' : 'usual';
    const next = nextShipmentDay(state.day + 1);
    text(this, 20, 96, `${state.market.slaves.length} for Sale · Prices ${Math.round(idx * 100)}% of Usual (${mood}) · Next Shipment Day ${next} · Party ${state.party.length}/${GUILD.maxRoster}`, {
      fontSize: '12px', color: mood === 'high' ? COLORS.warn : mood === 'low' ? COLORS.good : COLORS.dim,
    });

    panel(this, 16, 118, 560, HEIGHT - 134);
    text(this, 28, 126, 'For Sale', { fontSize: '16px', color: COLORS.gold });
    sortBar(this, 150, 123, MARKET_SORTS, this.sort, (key) => {
      this.sort = nextSort(this.sort, key);
      this.render();
    }, { h: 24, fontSize: 11, widths: { level: 62, talent: 64, name: 58, cost: 54, obedience: 88 } });
    if (debugMode()) button(this, WIDTH - 176 - 150, 74, 140, 34, 'Refresh Market', () => {
      refreshMarket(state, Math.random);
      markDirty();
      this.render();
    }, { fontSize: 14 });
    const list = new ScrollList(this, 24, 150, 544, HEIGHT - 174, 4, `stock/${this.sort.key}/${this.sort.dir}`);
    const stock = sortPeople(state.market.slaves, (o) => o.character, (o) => askingPrice(state, o), this.sort.key, this.sort.dir, offerObedience);
    list.setItems(stock.map((o) => this.row(o, 544, [
      { label: `Buy: ${askingPrice(state, o)} Gold`, enabled: !away && state.gold >= askingPrice(state, o), act: () => this.buy(o) },
    ])), 'keep');
    if (state.market.slaves.length === 0) text(this, 296, 300, 'Sold out until the next delivery.', { color: COLORS.dim }).setOrigin(0.5);

    panel(this, 588, 118, 356, HEIGHT - 134);
    text(this, 600, 126, 'Sell Your Slaves', { fontSize: '16px', color: COLORS.gold });
    text(this, 600, 150, `The market buys slaves for ${Math.round(GUILD.slave.sellBackShare * 100)}% of its current price. It doesn't buy prisoners: register them at the city gate when you come back from a quest.`, {
      fontSize: '12px', color: COLORS.dim, wordWrap: { width: 332 },
    });
    const mine = state.party.filter(isSlave);
    const slist = new ScrollList(this, 596, 206, 340, HEIGHT - 230, 4, 'mine');
    slist.setItems(mine.map((c) => this.row({ character: c, price: 0, obedience: c.contract.obedience }, 340, [
      { label: `Sell ${marketBuyPrice(state, c)}g`, enabled: true, act: () => this.sell(c) },
    ], true)), 'top');
    if (mine.length === 0) text(this, 766, 300, 'You have no slaves to sell.', { color: COLORS.dim, align: 'center' }).setOrigin(0.5);
  }

  /** A row for a slave; built only when it scrolls into view (the market can hold 30 slaves, each row ~20 texts). */
  private row(o: Offer, w: number, actions: { label: string; enabled: boolean; act: () => void }[], compact = false): ScrollItem {
    const h = compact ? 104 : 86;
    return { height: h, make: () => this.buildRow(o, w, h, actions, compact) };
  }

  private buildRow(o: Offer, w: number, h: number, actions: { label: string; enabled: boolean; act: () => void }[], compact: boolean): Phaser.GameObjects.Container {
    const c = o.character;
    const row = this.add.container(0, 0);
    row.add(this.add.rectangle(0, 0, w - 10, h, COLORS.panelLight, 0.5).setOrigin(0));
    row.add(figure(this, 30, compact ? 66 : 74, 60, c.appearance, figureKit(c), { base: false }));
    const name = text(this, 64, 6, c.name, { fontSize: '16px' });
    row.add(name);
    const tag = talentTag(this, 64 + name.width + 12, 9, c, { fontSize: 12, detail: false });
    row.add(tag);
    row.add(traitTag(this, tag.x + tag.width + 6, 9, c, { tip: this.tip, maxWidth: (compact ? w - 20 : w - 160) - tag.x - tag.width - 6 }));
    const obedience = Math.floor(offerObedience(o));
    const unruly = obedience < GUILD.slave.workObedience;
    const level = text(this, 64, 26, `${compact ? `Level ${c.level}` : levelClass(c)} (${adventurerRank(c.level)}-rank) · ${weaponName(c)}${compact ? '' : ' · '}`, { fontSize: '13px', color: COLORS.gold });
    // (Clear of the Obedience after it and the button beside them.)
    row.add(fitLine(level, compact ? w - 72 : w - 300, `${compact ? `Level ${c.level}` : levelClass(c)} (${adventurerRank(c.level)}-rank) · ${weaponName(c, true)}${compact ? '' : ' · '}`));
    // Obedience: after the level line, or (the narrow Sell list) beside the button.
    const obColor = unruly ? COLORS.bad : obedience >= 75 ? COLORS.good : COLORS.text;
    row.add(compact
      ? text(this, 64 + actions.length * 88 + 4, 82, `Obedience ${obedience}${unruly ? ' (won\'t work)' : ''}`, { fontSize: '12px', color: obColor }).setOrigin(0, 0.5)
      : text(this, 64 + level.width, 26, `Obedience ${obedience}${unruly ? ' (won\'t work)' : ''}`, { fontSize: '13px', color: obColor }));
    if (!compact) {
      const grades = talentTag(this, 64, 45, c, { fontSize: 11, overall: false, sep: '   ' });
      row.add(grades);
      // Their personality sets the relationship they start at (slaveRelationship).
      row.add(text(this, 64 + grades.width + 12, 45, greedWord(o.greed ?? 1), { fontSize: '11px', color: COLORS.dim }));
    }
    row.add(fittedList(this, 64, compact ? 46 : 62, c.skillIds.map((s) => SKILLS[s].name), 1, {
      fontSize: '12px', color: COLORS.dim, wordWrap: { width: compact ? 260 : w - 240 },
    }, undefined, 'No Tree Skills Yet'));
    actions.forEach((a, i) => {
      const bx = compact ? 64 + i * 88 : w - 150;
      const by = compact ? 66 : 26;
      row.add(button(this, bx, by, compact ? 84 : 130, 32, a.label, a.act, { fontSize: compact ? 11 : 13, enabled: a.enabled }));
    });
    return row;
  }

  private buy(o: Offer): void {
    const state = requireState();
    confirmDialog(this, `Buy ${o.character.name} (Lv ${o.character.level}) for ${askingPrice(state, o)} gold?`, () => {
      const err = buySlave(state, o.character.id);
      if (err) return toast(this, err, COLORS.bad);
      markDirty();
      this.render();
      toast(this, `${o.character.name} joined your party. Set their lineup and loadout in Manage Party.`);
    }, 'Buy');
  }

  private sell(c: Character): void {
    const state = requireState();
    confirmDialog(this, `Sell ${c.name} (Lv ${c.level}) to the slave market for ${marketBuyPrice(state, c)} gold?`, () => {
      const gold = sellSlave(state, c.id);
      markDirty();
      this.render();
      toast(this, `${c.name} goes on the market. You get ${gold} gold.`);
    }, 'Sell');
  }
}
