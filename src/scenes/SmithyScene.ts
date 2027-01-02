import Phaser from 'phaser';
import { GEAR_DEFS, QUALITIES, SMITHY, WEAPON_TYPES } from '../data/content';
import { GUILD } from '../data/guild';
import { STAT_INFO, type Character, type GearKind } from '../data/types';
import { noteReveals } from '../game/city';
import { GEAR_GROUPS, armorName, gear, gearKindLine, gearName, gearShare, gearSkillLine, gearStatLines, gearTooltip, offhandBlock, shortName, weaponName } from '../game/gear';
import { displaced, skillShift, wear } from '../game/character';
import { expectedGift, giftPoints, giftTrade, handOverText, isGift, piecesText } from '../game/gifts';
import { isAway, statChanges } from '../game/inventory';
import { markDirty, requireState, session } from '../game/session';
import { bestBuyQuality, buyGear, buyOptions, cancelOrder, fitBlock, inProgress, isReady, openOrders, orderDays, orderEtas, orderFor, orderGear, orderOptions, rushBlock, rushCost, rushOrder } from '../game/smithy';
import { MEMBER_LABEL, cityHeader, memberColor, memberKind } from '../ui/hud';
import { COLORS, HEIGHT, ScrollList, Tooltip, WIDTH, button, clearScene, confirmDialog, fitLine, panel, setupCamera, swiped, text, toast, type ScrollItem } from '../ui/widgets';

/**
 * The Smithy: buy Crude and Common gear on the spot, or order Fine and Masterwork pieces (paid up front, made
 * in turn). Pick who it's for first: every piece is made to fit one person, and is a gift to anyone but the main character.
 */
export class SmithyScene extends Phaser.Scene {
  private pick: { kind: GearKind; type: string } = { kind: 'weapon', type: WEAPON_TYPES[0] };
  /** Who the gear is for (character id). */
  private who = '';
  private tip!: Tooltip;

  constructor() {
    super('Smithy');
  }

  init(data: { for?: string; kind?: GearKind }): void {
    if (data.for) this.choose(data.for, data.kind);
  }

  /** Make gear for this member from now on, starting from what they have. */
  private choose(id: string, kind: GearKind = 'weapon'): void {
    this.who = id;
    const c = session.state?.party.find((m) => m.id === id);
    const type = c?.[kind]?.type ?? GEAR_GROUPS.find((g) => g.kind === kind)!.types[0];
    this.pick = { kind, type };
  }

  private member(): Character {
    const state = requireState();
    const c = state.party.find((m) => m.id === this.who) ?? state.party.find((m) => m.id === state.mainId)!;
    if (c.id !== this.who) this.choose(c.id);
    return c;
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
    cityHeader(this, state, 'Smithy');
    this.tip = new Tooltip(this, 300);
    button(this, WIDTH - 176, 74, 160, 34, `Back to ${GUILD.city}`, () => this.scene.start('City'), { fontSize: 14 });
    text(this, 20, 82, `${buyOptions().map((o) => QUALITIES[o.quality].name).join(' and ')} gear on the spot, or better made to order · each piece fits only the person it's made for · ${SMITHY.workers} orders at a time`, { fontSize: '12px', color: COLORS.dim });
    this.people();
    this.catalog();
    this.details();
    this.orders();
  }

  // ---- left: who it's for, and what the Smithy makes --------------------------------------------

  private people(): void {
    const state = requireState();
    const who = this.member();
    panel(this, 16, 110, 290, HEIGHT - 126);
    text(this, 28, 116, 'Made For', { fontSize: '15px', color: COLORS.gold });
    const list = new ScrollList(this, 22, 138, 278, 204, 3, 'people');
    list.setItems(state.party.map((m): ScrollItem => ({
      height: 38,
      make: () => {
        const row = this.add.container(0, 0);
        const sel = m === who;
        const bg = this.add.rectangle(0, 0, 268, 38, sel ? COLORS.selected : COLORS.panelLight, sel ? 1 : 0.5).setOrigin(0).setInteractive({ useHandCursor: true });
        bg.on('pointerup', (p: Phaser.Input.Pointer) => {
          if (swiped(p)) return;
          this.choose(m.id, this.pick.kind);
          this.render();
        });
        row.add(bg);
        row.add(text(this, 8, 3, m.name, { fontSize: '13px' }));
        row.add(text(this, 262, 5, `${isAway(state, m) ? 'On the Road · ' : ''}${MEMBER_LABEL[memberKind(m)]}`, { fontSize: '10px', color: memberColor(memberKind(m)) }).setOrigin(1, 0));
        row.add(fitLine(text(this, 8, 21, `${weaponName(m)} · ${armorName(m)}`, { fontSize: '10px', color: COLORS.dim }), 256));
        return row;
      },
    })), 'keep');
  }

  private catalog(): void {
    let y = 348;
    for (const { name, kind, types } of GEAR_GROUPS) {
      text(this, 28, y, name, { fontSize: '14px', color: COLORS.gold });
      // Three to a row, or two and two.
      const cols = types.length === 4 ? 2 : 3;
      const w = (270 - (cols - 1) * 5) / cols;
      types.forEach((type, i) => button(this, 28 + (i % cols) * (w + 5), y + 20 + Math.floor(i / cols) * 28, w, 25, shortName(kind, type), () => {
        this.pick = { kind, type };
        this.render();
      }, {
        selected: this.pick.kind === kind && this.pick.type === type, fontSize: 12,
        onHover: () => this.tip.show(gearTooltip(kind, type, bestBuyQuality())), onOut: () => this.tip.hide(),
      }));
      y += 20 + Math.ceil(types.length / cols) * 28 + 2;
    }
  }

  // ---- middle: the selected piece, and buying or ordering it -------------------------------------

  private details(): void {
    const state = requireState();
    const c = this.member();
    const { kind, type } = this.pick;
    const def = GEAR_DEFS[kind][type];
    const X = 314;
    panel(this, X, 110, 320, HEIGHT - 126);
    text(this, X + 12, 118, `${def.name} for ${c.name}`, { fontSize: '18px', color: COLORS.gold, wordWrap: { width: 296 } });
    const info = text(this, X + 12, 144, [gearKindLine(kind, type), def.description, ...gearSkillLine(kind, type)].join('\n'), {
      fontSize: '11px', color: COLORS.dim, wordWrap: { width: 296 }, lineSpacing: 2,
    });
    // Stats at each quality the Smithy offers (base stats grow with quality; modifiers don't).
    let y = 144 + info.height + 8;
    const mods = gearStatLines(def)[1];
    if (mods) y += text(this, X + 12, y, mods, { fontSize: '12px', wordWrap: { width: 296 } }).height + 5;
    // A weapon that takes both hands leaves no room for an off hand.
    const full = kind === 'offhand' ? fitBlock(state, c, kind, type, true) && offhandBlock(c) : null;
    if (full) y += text(this, X + 12, y, `${full} ${isGift(c) ? 'They need' : 'You need'} a one-handed weapon for this.`, { fontSize: '12px', color: COLORS.bad, wordWrap: { width: 296 } }).height + 5;
    const rows: { quality: string; price: number; days: number; rush?: { days: number; renown: number } }[] = [...buyOptions(gearShare(kind, type)).map((o) => ({ ...o, days: 0 })), ...orderOptions(gearShare(kind, type))];
    // As tall as there's room for under a long description.
    const h = Math.min(74, Math.floor((HEIGHT - 20 - y) / rows.length) - 4);
    const half = Math.floor((h - 10) / 2);
    for (const r of rows) {
      const block = fitBlock(state, c, kind, type, !!r.days);
      const hover = { onHover: () => this.tip.show(this.offerTip(c, kind, type, r.quality, block)), onOut: () => this.tip.hide() };
      const q = QUALITIES[r.quality];
      const base = gearStatLines(def, r.quality)[0].replace(/^Base: /, '');
      panel(this, X + 8, y, 304, h, COLORS.panelLight);
      text(this, X + 16, y + 6, `${q.name} ${def.name}`, { fontSize: '13px', color: r.days ? COLORS.good : COLORS.text });
      text(this, X + 16, y + 26, base, { fontSize: '11px', color: COLORS.dim, wordWrap: { width: 170 } });
      const label = r.days ? `Order: ${r.price}g\n${r.days} Days` : `Buy: ${r.price}g`;
      // A rush order: the same piece in fewer days, for renown on top of the gold.
      const rush = r.rush;
      button(this, X + 196, rush ? y + 4 : y + (h - 44) / 2, 108, rush ? half : 44, label, () => this.buy(c, kind, type, r.quality, r.price, r.days), {
        fontSize: rush ? 11 : 13, enabled: !block && state.gold >= r.price, fill: r.days ? COLORS.fillCool : COLORS.fillGo, ...hover,
      });
      if (rush) {
        button(this, X + 196, y + 6 + half, 108, half, `Rush: ${rush.renown} Renown\n${rush.days} Days`, () => this.buy(c, kind, type, r.quality, r.price, rush.days, rush.renown), {
          fontSize: 11, enabled: !block && state.gold >= r.price && state.renown >= rush.renown, fill: COLORS.fillDanger,
          onHover: () => this.tip.show(`Rush Order\n${r.price} gold and ${rush.renown} renown, paid now: made in ${rush.days} days instead of ${r.days}, ahead of every order in the queue but earlier rush orders.\nYou have ${Math.round(state.renown)} renown.${block ? `\n${block}` : ''}`),
          onOut: () => this.tip.hide(),
        });
      }
      y += h + 4;
    }
  }

  /** What a piece would do for the member: the stats it changes, and (a gift) what they'd make of it. */
  private offerTip(c: Character, kind: GearKind, type: string, quality: string, block: string | null): string {
    const changes = statChanges(c, { kind, type, quality });
    return [
      `${gearName({ type, quality }, kind)} for ${c.name}`,
      ...(changes.length ? changes.map((s) => `• ${STAT_INFO[s.key].short} ${s.before} → ${s.after}`) : ['• No stat changes']),
      '',
      this.giftNote(c, kind, type, quality),
      ...this.skillNote(c, kind, type),
      block ? `\n${block}` : '',
    ].filter((l, i) => l || i === changes.length + 1).join('\n');
  }

  /** What another weapon would do to the member's skills. */
  private skillNote(c: Character, kind: GearKind, type: string): string[] {
    if (kind !== 'weapon') return [];
    const then = { ...c };
    wear(then, kind, gear(type));
    return skillShift(c, then);
  }

  /** What becomes of a piece of this quality made for the member, in a sentence or two. */
  private giftNote(c: Character, kind: GearKind, type: string, quality: string): string {
    const off = displaced(c, kind, type);
    if (!isGift(c)) return off.length ? `Your ${piecesText(off)} ${off.length > 1 ? 'go' : 'goes'} to the stash.` : '';
    const by = giftPoints(expectedGift(c, kind, type, quality));
    const trade = giftTrade(c, kind, type);
    return `It's a gift, theirs to keep${Number(by) ? ` (relationship +${by})` : ''}.${trade ? ` They sell their ${trade.name} for ${trade.gold} gold.` : ''}`;
  }

  private buy(c: Character, kind: GearKind, type: string, quality: string, price: number, days: number, rushRenown = 0): void {
    const state = requireState();
    const name = gearName({ type, quality }, kind);
    const note = [this.giftNote(c, kind, type, quality), ...this.skillNote(c, kind, type)].filter(Boolean).join('\n');
    this.tip.hide();
    if (!days) {
      const go = () => {
        const r = buyGear(state, c.id, kind, type, quality);
        if (typeof r === 'string') return toast(this, r, COLORS.bad);
        markDirty();
        this.render();
        toast(this, [`${c.name} has a ${name} now (${price} gold).`, handOverText(c, r), ...noteReveals(state)].filter(Boolean).join('\n'), COLORS.good);
      };
      return isGift(c) ? confirmDialog(this, `Buy ${c.name} a ${name} for ${price} gold?\n${note}`, go, 'Buy') : go();
    }
    const busy = openOrders(state).length - SMITHY.workers + 1;
    const ahead = state.smithyOrders.filter((o) => o.rush && !isReady(o)).length - SMITHY.workers + 1;
    const wait = rushRenown ? (ahead > 0 ? `, after ${ahead} rush order${ahead === 1 ? '' : 's'}` : '') : busy > 0 ? `, after ${busy} order${busy === 1 ? '' : 's'} in the queue` : '';
    confirmDialog(this, `${rushRenown ? 'Rush' : 'Order'} a ${name} for ${c.name} (${price} gold${rushRenown ? ` and ${rushRenown} renown` : ''})?\nIt takes ${days} days of work${wait}.\n${note}`, () => {
      const err = orderGear(state, c.id, kind, type, quality, !!rushRenown);
      if (err) return toast(this, err, COLORS.bad);
      markDirty();
      this.render();
      toast(this, `${rushRenown ? 'Rushed' : 'Ordered'} a ${name} for ${c.name}.`);
    }, rushRenown ? 'Rush Order' : 'Order');
  }

  // ---- right: the order queue -----------------------------------------------------------------

  private orders(): void {
    const state = requireState();
    const X = 642;
    panel(this, X, 110, 302, HEIGHT - 126);
    text(this, X + 12, 118, `Orders (${state.smithyOrders.length})`, { fontSize: '15px', color: COLORS.gold });
    const etas = orderEtas(state);
    const list = new ScrollList(this, X + 6, 144, 290, HEIGHT - 166, 4, 'orders');
    const open = openOrders(state);
    list.setItems(state.smithyOrders.map((o): ScrollItem => ({
      height: 62,
      make: () => {
        const row = this.add.container(0, 0);
        const working = inProgress(state, o);
        row.add(this.add.rectangle(0, 0, 280, 62, COLORS.panelLight, working ? 0.6 : 0.3).setOrigin(0));
        row.add(text(this, 8, 4, `${gearName(o, o.kind)}${o.rush ? ' · Rush' : ''}`, { fontSize: '13px', color: o.owner ? COLORS.gold : o.rush ? COLORS.bad : COLORS.good }));
        const eta = etas[o.id];
        row.add(text(this, 8, 23, `For ${orderFor(state, o)}${o.owner ? ' (their own money)' : ''}`, { fontSize: '11px' }));
        row.add(text(this, 8, 40, isReady(o) ? `Ready: Waits for ${state.party.some((m) => m.id === (o.owner ?? o.for) && !isAway(state, m)) ? 'a Free Hand' : 'Their Return'}` : `${working ? `${o.worked}/${orderDays(o)} Days Done` : `Queued (#${open.indexOf(o) + 1 - SMITHY.workers} in line)`} · Ready Day ${state.day + eta}`, { fontSize: '11px', color: working ? COLORS.text : COLORS.dim }));
        const cancel = o.worked === 0 && !o.owner;
        const rush = SMITHY.rush[o.quality] && { days: SMITHY.rush[o.quality].days, renown: rushCost(o) };
        if (!o.owner && !o.rush && rush && !isReady(o)) {
          const block = rushBlock(state, o.id);
          row.add(button(this, 196, cancel ? 3 : 16, 76, cancel ? 26 : 28, 'Rush', () => confirmDialog(this, `Rush ${orderFor(state, o)}'s ${gearName(o, o.kind)} for ${rush.renown} renown?\nIt then takes ${rush.days} days of work in all (${o.worked} done) and goes ahead of the other orders in the queue but earlier rush orders.`, () => {
            const err = rushOrder(state, o.id);
            if (err) return toast(this, err, COLORS.bad);
            markDirty();
            this.render();
          }, 'Rush Order'), {
            fontSize: 12, enabled: !block, fill: COLORS.fillDanger,
            onHover: () => this.tip.show(`Rush: ${rush.renown} Renown\nMade in ${rush.days} days of work in all instead of ${orderDays(o)}, ahead of the queue.${block ? `\n${block}` : ''}`), onOut: () => this.tip.hide(),
          }));
        }
        if (cancel) {
          row.add(button(this, 196, rush && !o.rush ? 32 : 16, 76, rush && !o.rush ? 26 : 28, 'Cancel', () => confirmDialog(this, `Cancel ${orderFor(state, o)}'s ${gearName(o, o.kind)}?\nYou get the ${o.paid} gold${o.rush ? ` and ${o.rush} renown` : ''} back.`, () => {
            const err = cancelOrder(state, o.id);
            if (err) return toast(this, err, COLORS.bad);
            markDirty();
            this.render();
          }, 'Cancel Order'), { fontSize: 12 }));
        }
        return row;
      },
    })), 'keep');
    if (!state.smithyOrders.length) {
      text(this, X + 151, 300, 'No orders.\nFine and Masterwork gear\nis made to order.', { color: COLORS.dim, align: 'center', fontSize: '13px' }).setOrigin(0.5);
    }
  }
}
