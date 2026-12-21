import Phaser from 'phaser';
import { GUILD, type CarriageStep, type WorkshopJob } from '../data/guild';
import type { WorkshopPart } from '../data/types';
import { cargoCapacity } from '../game/cargo';
import { markDirty, requireState, session } from '../game/session';
import { bonusText, cancelWork, carriageAtHand, carriageBonus, jobName, nextJob, orderOn, orderWork, rushWork, rushWorkBlock, workBlock, workDays, workLeft } from '../game/workshop';
import { cityHeader } from '../ui/hud';
import { COLORS, HEIGHT, Tooltip, WIDTH, button, clearScene, confirmDialog, panel, setupCamera, text, toast } from '../ui/widgets';

/** The Workshop: commission a carriage, then have its speed and its cargo bettered a step at a time (paid up front, or rushed for renown). */
export class WorkshopScene extends Phaser.Scene {
  private tip!: Tooltip;

  constructor() {
    super('Workshop');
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
    cityHeader(this, state, 'Workshop');
    this.tip = new Tooltip(this, 300);
    button(this, WIDTH - 176, 74, 160, 34, `Back to ${GUILD.city}`, () => this.scene.start('City'), { fontSize: 14 });
    text(this, 20, 82, 'A carriage of your own: faster travel, and more cargo · every order is worked on at once', { fontSize: '12px', color: COLORS.dim });
    this.carriage();
    this.steps('speed', 16, 'Travel Speed');
    this.steps('cargo', 330, 'Cargo Capacity');
    this.orders();
  }

  // ---- top left: the carriage ------------------------------------------------------------------

  private carriage(): void {
    const state = requireState();
    const X = 16, Y = 110, W = 618;
    panel(this, X, Y, W, 122);
    text(this, X + 12, Y + 8, 'Carriage', { fontSize: '20px', color: COLORS.gold });
    if (state.carriage) {
      const b = carriageBonus(state.carriage);
      text(this, X + 12, Y + 40, `${bonusText('speed', b.speed)}\n${bonusText('cargo', b.cargo)}`, { fontSize: '16px', color: COLORS.good, lineSpacing: 4 });
      const n = (state.travel ? state.travel.members : state.lineup).length;
      const away = state.travel ? carriageAtHand(state) ? 'It\'s out on the road with the party: finished work goes on once it\'s back.' : 'It waits in the city until the party next sets out.' : '';
      text(this, X + 12, Y + 92, `The ${state.travel ? 'party on the road' : 'lineup'} (${n}) can carry ${cargoCapacity(state)} cargo in all. ${away}`, { fontSize: '12px', color: COLORS.dim, wordWrap: { width: W - 24 } });
      return;
    }
    const C = GUILD.workshop.carriage;
    text(this, X + 12, Y + 38, 'Two horses, four wheels and room for everything you bring home. It goes wherever the party goes, for as long as you own it.', { fontSize: '13px', color: COLORS.dim, wordWrap: { width: 440 }, lineSpacing: 2 });
    text(this, X + 12, Y + 84, `${bonusText('speed', C.speed)} · ${bonusText('cargo', C.cargo)}`, { fontSize: '15px', color: COLORS.good });
    this.orderButtons('carriage', C, X + W - 132, Y + 22, 120);
  }

  // ---- bottom left: its speed and its cargo, a step at a time -------------------------------------

  private steps(part: 'speed' | 'cargo', X: number, title: string): void {
    const state = requireState();
    const Y = 240, W = 304;
    const base = GUILD.workshop.carriage;
    panel(this, X, Y, W, HEIGHT - 16 - Y);
    text(this, X + 12, Y + 8, title, { fontSize: '16px', color: COLORS.gold });
    const has = state.carriage ? state.carriage[part] : -1;
    const rows: { bonus: number; job?: CarriageStep }[] = [{ bonus: base[part] }, ...GUILD.workshop[part].map((job) => ({ bonus: job.bonus, job }))];
    let y = Y + 36;
    rows.forEach((r, i) => {
      const h = r.job ? 84 : 48;
      panel(this, X + 8, y, W - 16, h, COLORS.panelLight);
      text(this, X + 18, y + 8, bonusText(part, r.bonus), { fontSize: '15px', color: i <= has ? COLORS.good : COLORS.text });
      const status = i === has ? 'Fitted' : i < has ? 'Replaced' : i === 0 ? 'As Built' : i > has + 1 ? has < 0 ? 'Needs a Carriage' : 'Needs the Step Before' : '';
      if (status) text(this, X + 18, y + 28, status, { fontSize: '12px', color: COLORS.dim });
      if (r.job && i > has) this.orderButtons(part, r.job, X + W - 126, y + 6, 108, i === has + 1);
      y += h + 6;
    });
  }

  /** Order and Rush buttons for a piece of work (`open`: it's the next on its part, so it can be ordered). */
  private orderButtons(part: WorkshopPart, job: WorkshopJob, x: number, y: number, w: number, open = true): void {
    const state = requireState();
    const name = jobName(state, part);
    if (open && orderOn(state, part)) {
      button(this, x, y, w, 72, 'On Order', () => {}, { fontSize: 13, enabled: false });
      return;
    }
    const place = (rush: boolean) => {
      const days = rush ? job.rush.days : job.days;
      const cost = `${job.price} gold${rush ? ` and ${job.rush.renown} renown` : ''}`;
      const what = part === 'carriage' ? 'a carriage' : name;
      confirmDialog(this, `${rush ? 'Rush' : 'Order'} ${what} for ${cost}, paid now?\nIt takes ${days} days of work.`, () => {
        const err = orderWork(state, part, rush);
        if (err) return toast(this, err, COLORS.bad);
        markDirty();
        this.render();
        toast(this, `${rush ? 'Rushed' : 'Ordered'} ${what}: ready in ${days} days.`);
      }, rush ? 'Rush Order' : 'Order');
    };
    button(this, x, y, w, 34, `Order: ${job.price}g\n${job.days} Days`, () => place(false), { fontSize: 11, enabled: open && !workBlock(state, part), fill: COLORS.fillCool });
    button(this, x, y + 38, w, 34, `Rush: ${job.rush.renown} Renown\n${job.rush.days} Days`, () => place(true), {
      fontSize: 11, enabled: open && !workBlock(state, part, true), fill: COLORS.fillDanger,
      onHover: () => this.tip.show(`Rush Order\n${job.price} gold and ${job.rush.renown} renown, paid now: done in ${job.rush.days} days instead of ${job.days}.\nYou have ${Math.round(state.renown)} renown.`),
      onOut: () => this.tip.hide(),
    });
  }

  // ---- right: what's being worked on -------------------------------------------------------------

  private orders(): void {
    const state = requireState();
    const X = 642;
    panel(this, X, 110, 302, HEIGHT - 126);
    text(this, X + 12, 118, `Orders (${state.workshopOrders.length})`, { fontSize: '15px', color: COLORS.gold });
    // At most one order a part, so they always fit.
    state.workshopOrders.forEach((o, i) => {
      const y = 146 + i * 68;
      const name = jobName(state, o.part);
      this.add.rectangle(X + 8, y, 286, 62, COLORS.panelLight, 0.6).setOrigin(0);
      text(this, X + 16, y + 5, `${name}${o.rush ? ' · Rush' : ''}`, { fontSize: '13px', color: o.rush ? COLORS.bad : COLORS.good });
      const days = workDays(state, o);
      const eta = workLeft(state, o);
      text(this, X + 16, y + 24, `In Progress: ${o.worked}/${days} Days`, { fontSize: '11px' });
      text(this, X + 16, y + 40, `Ready Day ${state.day + eta} (in ${eta} day${eta === 1 ? '' : 's'})`, { fontSize: '11px', color: COLORS.dim });
      const cancel = o.worked === 0;
      if (!o.rush) {
        const job = nextJob(state, o.part)!;
        const block = rushWorkBlock(state, o.id);
        button(this, X + 212, y + (cancel ? 3 : 17), 76, cancel ? 26 : 28, 'Rush', () => confirmDialog(this, `Rush the work (${name}) for ${job.rush.renown} renown?\nIt then takes ${job.rush.days} days of work in all (${o.worked} done).`, () => {
          const err = rushWork(state, o.id);
          if (err) return toast(this, err, COLORS.bad);
          markDirty();
          this.render();
        }, 'Rush Order'), {
          fontSize: 12, enabled: !block, fill: COLORS.fillDanger,
          onHover: () => this.tip.show(`Rush: ${job.rush.renown} Renown\nDone in ${job.rush.days} days of work in all instead of ${days}.${block ? `\n${block}` : ''}`), onOut: () => this.tip.hide(),
        });
      }
      if (cancel) {
        button(this, X + 212, y + (o.rush ? 17 : 33), 76, o.rush ? 28 : 26, 'Cancel', () => confirmDialog(this, `Cancel the work (${name})?\nYou get the ${o.paid} gold${o.rush ? ` and ${o.rush} renown` : ''} back.`, () => {
          const err = cancelWork(state, o.id);
          if (err) return toast(this, err, COLORS.bad);
          markDirty();
          this.render();
        }, 'Cancel Order'), { fontSize: 12 });
      }
    });
    if (!state.workshopOrders.length) {
      text(this, X + 151, 300, 'No orders.', { color: COLORS.dim, align: 'center', fontSize: '13px' }).setOrigin(0.5);
    }
  }
}
