import { LANDS } from '../data/lands';
import Phaser from 'phaser';
import { GUILD } from '../data/guild';
import { CITY_NODE, DUSK, REGION_EDGES, REGION_EXITS, REGION_NODES, edgePoints, regionNode, tripDays, type RegionNode } from '../data/region';
import { SPECIAL_QUEST_TYPES, type Travel } from '../data/types';
import { healthOf, moraleOf } from '../game/condition';
import { markDirty, requireState, session } from '../game/session';
import {
  arrival, atNode, atSea, attackBlock, clock, destination, duration, hourOf, innBlock, makeCamp, questAhead, questSite, returnHome, routeLine, routeTo, travelBlock, travelSpeed,
  travelPoint, travelToward, travellers, waitFor, whereText,
} from '../game/travel';
import { endDayFlow } from '../ui/endDay';
import { innCost } from '../game/city';
import { cargoOver, cargoText, packOf } from '../game/cargo';
import { isSettlement, nightlySupplies } from '../game/supplies';
import { cargoDialog } from '../ui/cargo';
import { suppliesDialog } from '../ui/supplies';
import { checkEncounters, encounterText, getawayChance, tryGetaway } from '../game/encounters';
import { dangerRating, questFought, skullText } from '../game/board';
import { needsLeader } from '../game/leader';
import { ENEMY_GROUPS } from '../data/enemies';
import { makeRng } from '../game/character';
import { cityHeader, rankBadge } from '../ui/hud';
import { COLORS, HEIGHT, ScrollList, WIDTH, bakeGraphics, button, circle, clearScene, panel, setupCamera, text } from '../ui/widgets';

export const REGION_MAP_KEY = 'region-map';
/** Labels drawn on the map image: light on a dark plate, whatever the theme (as on the city map). */
const MAP_TEXT = '#f4ecd8';
const TIP = 'Click a place to pick where to go.';

/** The part of the map image shown (image pixels): all of it but a sliver of the far west and east, to fill the panel. */
const VIEW = { x: 39, y: 0, w: 1176 };
const LX = 16;
const MY = 76;
const MW = 620;
const MH = HEIGHT - MY - 16;
const K = MW / VIEW.w;
const toMap = (x: number, y: number): [number, number] => [LX + (x - VIEW.x) * K, MY + (y - VIEW.y) * K];

/** Travel speeds on the map: game hours per real second. */
const SPEEDS = [0.5, 1, 2];
/** The speed picked (kept while the game runs). */
let speed = 1;

/** Dice for encounters on the way (see encounters.ts). */
const encounterRng = makeRng(Date.now() & 0xffffffff);

/**
 * The Grey Coast, the regional map: the party travels it from the city gate to its quest site and back.
 * Click a place on the map to pick where to go, then Travel: the party moves along the road, an hour of the day passing
 * each second (at 1×), until it gets there or dusk falls and it must make camp (ending the day). Travel again stops it.
 * Clicking the picked place again drops it: with no destination, Travel becomes Wait, passing the time where it is.
 * From the city (without setting out) it's just a look: routes and arrival times as if the party left now.
 */
export class RegionScene extends Phaser.Scene {
  /** The place picked on the map (missing: where the party is heading; null: none, so Travel waits where it is). */
  private target?: string | null;
  /** What happened on the last move (shown under the party). */
  private lines: string[] = [];
  /** The party is moving along the road (Travel is on). */
  private moving = false;
  /** When the party last moved (performance.now()): time passes by the clock, even when frames come slowly. */
  private lastTick = 0;
  private tip!: Phaser.GameObjects.Text;
  /** What changes as the party moves, updated every frame while it does. */
  private live?: {
    marker: Phaser.GameObjects.Container;
    route: Phaser.GameObjects.Graphics;
    clock: Phaser.GameObjects.Text;
    daylight: Phaser.GameObjects.Text;
    where: Phaser.GameObjects.Text;
    away: Phaser.GameObjects.Text;
    eta: Phaser.GameObjects.Text;
  };

  constructor() {
    super('Region');
  }

  init(): void {
    this.target = undefined;
    this.lines = [];
    this.moving = false;
  }

  create(): void {
    const state = requireState();
    // Showing the world map: scenes that go back to the city's screen come back here.
    session.cityView = false;
    setupCamera(this);
    // The leader is dead: someone else takes over first (or the game is over).
    if (needsLeader(state)) {
      this.scene.start('Leader', { returnTo: 'Region' });
      return;
    }
    // Everyone who set out fell: whoever is left at home carries on.
    if (state.travel && travellers(state).length === 0) {
      returnHome(state);
      markDirty();
      this.scene.start('City');
      return;
    }
    this.render();
  }

  /** While Travel is on: move the party along, as many hours as the frame took (times the speed). */
  update(): void {
    if (!this.moving) return;
    const now = performance.now();
    // At most a second at a time (a tab in the background stops the frames).
    const seconds = Math.min(1, (now - this.lastTick) / 1000);
    this.lastTick = now;
    const state = requireState();
    const target = this.goal();
    const r = target === null ? { arrived: false, lines: waitFor(state, seconds * speed) } : travelToward(state, target, seconds * speed);
    // A group met on the way: the party stops, to fight it or pass it by.
    const met = 'road' in r ? checkEncounters(state, encounterRng, r.road, r.path) : null;
    if (met) {
      this.moving = false;
      markDirty();
      this.lines = [encounterText(state, met), ...this.lines].slice(0, 30);
      this.render();
      return;
    }
    if (!state.travel) {
      // Through the city gate.
      this.moving = false;
      this.scene.start('City', { arrived: true });
      return;
    }
    if (r.lines.length || travelBlock(state)) {
      // There, or dusk: Travel switches itself off.
      this.moving = false;
      this.lines = [...r.lines, ...this.lines].slice(0, 30);
      this.render();
      return;
    }
    this.refreshLive();
  }

  private render(): void {
    clearScene(this);
    const state = requireState();
    // In the city, just looking: the party stands at the city gate, and the way to its quest is shown.
    const viewing = !state.travel;
    const t: Travel = state.travel ?? { at: CITY_NODE, members: [] };
    cityHeader(this, state, 'The Grey Coast', () => this.menu(), { to: 'city', go: () => this.leave(() => {
      session.cityView = true;
      this.scene.start('City');
    }) });
    const dest = viewing && state.quest ? regionNode(questSite(state.quest)) : destination(state);
    const target = this.goal();

    // ---- the map ----------------------------------------------------------------------------------------------
    if (this.textures.exists(REGION_MAP_KEY)) {
      this.add.image(LX - VIEW.x * K, MY - VIEW.y * K, REGION_MAP_KEY).setOrigin(0).setScale(K)
        .setCrop(VIEW.x, VIEW.y, VIEW.w, MH / K);
    }
    const g = this.add.graphics();
    // Roads (pale), paths into the wild and shortcuts (dashed, pale) and sea lanes (dashed blue).
    for (const e of REGION_EDGES) {
      const pts = edgePoints(e).map(([x, y]) => toMap(x, y));
      if (e.sea !== undefined) dashed(g, pts, 0x9fd0ff, 0.7);
      else if (e.path) dashed(g, pts, 0xf4ecd8, 0.6);
      else {
        g.lineStyle(2, 0xf4ecd8, 0.4);
        for (let i = 1; i < pts.length; i++) g.lineBetween(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
      }
    }
    // The roads never change while the map is shown: drawn once into a texture (hundreds of sea-lane dashes would
    // otherwise be rebuilt every frame).
    bakeGraphics(this, g, { x: LX, y: MY, w: MW, h: MH });
    // The route to the picked place (drawn by refreshLive).
    const routeG = this.add.graphics();
    // Roads leaving the map, labelled at the edge they leave by.
    for (const x of REGION_EXITS) {
      const [mx, my] = toMap(x.x, x.y);
      const style = { fontSize: '11px', color: MAP_TEXT, backgroundColor: '#00000090', padding: { x: 4, y: 2 } };
      if (x.edge === 'left') text(this, LX + 4, my, `← ${x.name}`, style).setOrigin(0, 0.5);
      else if (x.edge === 'top') text(this, Math.min(mx, LX + MW - 80), MY + 12, `↑ ${x.name}`, style).setOrigin(0.5, 0.5);
      else text(this, mx + 6, MY + MH - 48, `↓ ${x.name}`, style).setOrigin(0, 0.5);
    }
    // Places: the city, Crossroad, the towns and the quest sites (the quest's own is red).
    const ahead = viewing ? state.quest : questAhead(state);
    const site = ahead ? questSite(ahead) : null;
    for (const n of REGION_NODES) {
      if (n.kind === 'junction' || n.kind === 'sea') continue;
      this.pin(n, n.id === site, n.id === target);
    }
    // The party (placed by refreshLive).
    const marker = this.add.container(0, 0).setDepth(5);
    marker.add(circle(this, 0, 0, 8, 0x000000, 0.5));
    marker.add(circle(this, 0, 0, 6, 0x6fdc8c, 0.9).setStrokeStyle(1.5, 0x0e1018));
    marker.add(text(this, 0, -1, '⚑', { fontSize: '9px', color: '#0e1018' }).setOrigin(0.5));
    this.tweens.add({ targets: marker.list[0], scale: 1.8, alpha: 0, duration: 1200, repeat: -1 });
    this.add.rectangle(LX, MY, MW, MH).setOrigin(0).setStrokeStyle(2, COLORS.border);
    this.tip = text(this, LX + 8, MY + MH - 8, TIP, {
      fontSize: '12px', color: MAP_TEXT, backgroundColor: '#000000b0', padding: { x: 6, y: 3 }, wordWrap: { width: MW - 30 },
    }).setOrigin(0, 1).setDepth(10);

    // ---- the right panel ---------------------------------------------------------------------------------------
    const RX = LX + MW + 12;
    const RW = WIDTH - 16 - RX;
    panel(this, RX, MY, RW, 128);
    const clockText = text(this, RX + 12, MY + 8, '', { fontSize: '18px', color: COLORS.gold });
    const daylight = text(this, RX + RW - 12, MY + 12, '', { fontSize: '12px' }).setOrigin(1, 0);
    const where = text(this, RX + 12, MY + 34, '', { fontSize: '13px', wordWrap: { width: RW - 24 } });
    if (state.quest) {
      // (A special quest has no rank.)
      const TX = SPECIAL_QUEST_TYPES.includes(state.quest.type) ? 12 : 38;
      if (TX > 12) rankBadge(this, RX + 12, MY + 76, state.quest.rank, 20);
      text(this, RX + TX, MY + 74, `${questFought(state) ? 'Fought, Return to Complete: ' : ''}${state.quest.title}`, { fontSize: '12px', color: ahead ? COLORS.text : COLORS.dim, wordWrap: { width: RW - TX - 12 } });
    } else text(this, RX + 12, MY + 76, t.fought ? 'Quest done: heading home.' : t.roaming ? 'Out without a quest.' : 'No quest.', { fontSize: '12px', color: COLORS.dim });

    // Where to: the picked place, how far, and when the party would get there.
    let y = MY + 136;
    panel(this, RX, y, RW, 96);
    const heading = target === null ? 'Destination' : viewing ? (target === dest.id && state.quest ? 'Your Quest' : 'If You Set Out Now')
      : target === dest.id ? (ahead ? 'Heading for the Quest' : 'Heading Home') : 'Picked Destination';
    text(this, RX + 12, y + 6, heading, { fontSize: '12px', color: COLORS.dim });
    text(this, RX + 12, y + 24, target === null ? 'None' : cap(regionNode(target).name), { fontSize: '15px', color: target === null ? COLORS.dim : COLORS.text });
    const away = text(this, RX + 12, y + 46, '', { fontSize: '13px', wordWrap: { width: RW - 24 } });
    const eta = text(this, RX + 12, y + 64, '', { fontSize: '12px', color: COLORS.dim, wordWrap: { width: RW - 24 } });
    this.live = { marker, route: routeG, clock: clockText, daylight, where, away, eta };
    this.refreshLive();

    if (viewing) {
      // Just looking: setting out happens at the city gate.
      text(this, RX + 4, y + 106, `Set out from the City Gate to travel${state.quest ? '' : ', with a quest or without one'}.`, {
        fontSize: '12px', color: COLORS.dim, wordWrap: { width: RW - 8 },
      });
      return;
    }

    // Who's travelling.
    y += 104;
    const members = travellers(state);
    const partyH = 22 + members.length * 17;
    panel(this, RX, y, RW, partyH);
    text(this, RX + 12, y + 4, 'On the Road', { fontSize: '12px', color: COLORS.dim });
    const pack = packOf(state).supplies;
    text(this, RX + RW - 132, y + 4, `Supplies: ${pack}`, { fontSize: '11px', color: pack < nightlySupplies(members) ? COLORS.bad : COLORS.dim }).setOrigin(1, 0);
    button(this, RX + RW - 126, y + 2, 120, 18, `Cargo: ${cargoText(state)}`, () => this.leave(() => {
      this.render();
      cargoDialog(this, () => this.render());
    }), { fontSize: 11 });
    members.forEach((c, i) => {
      text(this, RX + 12, y + 20 + i * 17, c.name, { fontSize: '12px' });
      text(this, RX + RW - 12, y + 20 + i * 17, `Health ${healthOf(c)} · Morale ${moraleOf(c)}`, { fontSize: '11px', color: healthOf(c) < 50 ? COLORS.bad : COLORS.dim }).setOrigin(1, 0);
    });

    // What happened on the last move.
    y += partyH + 8;
    const BH = 34;
    // At a settlement: its market and inn, in a row of their own (at the city gate, the city's market).
    const town = atNode(t) !== null && (isSettlement(t.at) || t.at === CITY_NODE);
    const buttonsTop = HEIGHT - 16 - BH * (town ? 4 : 3) - (town ? 18 : 12);
    if (this.lines.length && buttonsTop - y > 30) {
      panel(this, RX, y, RW, buttonsTop - y - 8);
      const list = new ScrollList(this, RX + 8, y + 6, RW - 14, buttonsTop - y - 20, 4);
      list.setItems(this.lines.map((line) => {
        const tx = text(this, 0, 0, line, { fontSize: '12px', wordWrap: { width: RW - 30 }, lineSpacing: 1 });
        return { obj: this.add.container(0, 0, [tx]), height: tx.height };
      }), 'top');
    }

    // Actions: Travel, or Wait with no destination (Attack beside it at the quest site), the speed, then Manage Party
    // and Make Camp (in the city screen's order: Manage Party, then End Day).
    const half = (RW - 6) / 2;
    let by = buttonsTop;
    if (town) {
      const name = regionNode(t.at).name;
      button(this, RX, by, half, BH, 'Market', () => suppliesDialog(this, `The Market at ${name}`, travellers(state), () => this.render()), { fontSize: 13 });
      const inn = innBlock(state);
      // Still at the gate (or back at it): in again without going anywhere.
      if (t.at === CITY_NODE) button(this, RX + half + 6, by, half, BH, 'Back into the City', () => this.leave(() => {
        returnHome(state);
        markDirty();
        this.scene.start('City', { arrived: true });
      }), { fontSize: 12, fill: COLORS.fillCool });
      else button(this, RX + half + 6, by, half, BH, inn && /gold/.test(inn) ? 'Inn: Not Enough Gold' : `Inn: End Day (${innCost(state, t.members)}g)`, () => this.leave(() => this.camp(true)), {
        fontSize: 12, fill: COLORS.fillCool, enabled: !inn,
      });
      by += BH + 6;
    }
    const attack = !attackBlock(state);
    const block = travelBlock(state);
    const tx = attack ? RX + half + 6 : RX;
    const tw = attack ? half : RW;
    // The {} matters: started without data, a scene keeps its last (an encounter's, a showmatch's).
    if (attack) button(this, RX, by, half, BH, 'Attack', () => this.leave(() => this.scene.start('Battle', {})), { fill: COLORS.fillDanger, fontSize: 15 });
    const label = this.moving ? 'Stop' : block ? hourOf(state) >= DUSK ? 'Night Has Fallen' : 'Too Much to Carry' : target === null ? 'Wait' : 'Travel';
    button(this, tx, by, tw, BH, label, () => this.toggleTravel(), {
      enabled: this.moving || !block, fill: this.moving ? undefined : COLORS.fillGo, selected: this.moving, fontSize: label.length > 16 ? 13 : 15,
    });
    by += BH + 6;
    text(this, RX + 4, by + BH / 2, 'Speed', { fontSize: '13px', color: COLORS.dim }).setOrigin(0, 0.5);
    const SX = RX + 60;
    const SW = (RX + RW - SX - 6 * (SPEEDS.length - 1)) / SPEEDS.length;
    SPEEDS.forEach((v, i) => button(this, SX + i * (SW + 6), by, SW, BH, `${v}×`, () => {
      speed = v;
      this.render();
    }, { selected: speed === v, fontSize: 13 }));
    by += BH + 6;
    button(this, RX, by, half, BH, 'Manage Party', () => this.leave(() => this.scene.start('Party', { side: 'road' })), { fontSize: 13 });
    button(this, RX + half + 6, by, half, BH, atSea(t) ? 'Sleep Aboard: End Day' : 'Make Camp: End Day', () => this.leave(() => this.camp()), { fontSize: 12, fill: COLORS.fillCool });
    if (t.encounter) this.encounterDialog();
    // More than the party can carry (after a battle, or with someone gone): pick what to leave behind before going on.
    else if (cargoOver(state)) cargoDialog(this, () => this.render());
  }

  /** A group met on the way: who and how dangerous, then Fight (a battle here) or Pass By (travel on). */
  private encounterDialog(): void {
    const state = requireState();
    const e = state.travel?.encounter;
    if (!e) return;
    const layer = this.add.container(0, 0).setDepth(1000);
    const W = 460, H = 250;
    const x = WIDTH / 2 - W / 2, y = HEIGHT / 2 - H / 2;
    layer.add(this.add.rectangle(0, 0, WIDTH, HEIGHT, COLORS.shade, COLORS.shadeAlpha).setOrigin(0).setInteractive());
    layer.add(panel(this, x, y, W, H));
    layer.add(text(this, WIDTH / 2, y + 16, `Encounter: ${ENEMY_GROUPS[e.group]?.name ?? 'Enemies'}`, { fontSize: '20px', color: e.hostile ? COLORS.bad : COLORS.gold }).setOrigin(0.5, 0));
    layer.add(text(this, x + 20, y + 52, encounterText(state, e), { fontSize: '13px', wordWrap: { width: W - 40 }, lineSpacing: 2 }));
    layer.add(text(this, x + 20, y + H - 96, `Danger: ${skullText(dangerRating({ mix: e.mix }))} · Fighting brings loot and XP, not gold or renown.`, { fontSize: '12px', color: COLORS.dim, wordWrap: { width: W - 40 } }));
    const fight = () => this.leave(() => this.scene.start('Battle', { encounter: true }));
    // Caught by a group that wanted a fight (a failed getaway, then a reload): the only way on is through its ambush.
    if (e.caught) {
      layer.add(text(this, x + 20, y + H - 118, 'They caught up with the party: there\'s no getting away. They strike first.', { fontSize: '12px', color: COLORS.bad, wordWrap: { width: W - 40 } }));
      layer.add(button(this, x + 20, y + H - 60, W - 40, 44, 'Fight', fight, { fill: COLORS.fillDanger, fontSize: 16 }));
      return;
    }
    layer.add(button(this, x + 20, y + H - 60, (W - 52) / 2, 44, 'Fight', fight, { fill: COLORS.fillDanger, fontSize: 16 }));
    // A group looking for a fight can only be left behind with a getaway roll (failing, it ambushes the party at once);
    // a wary one can simply be passed by.
    const label = e.hostile ? `Try to Get Away (${Math.round(getawayChance(state, true) * 100)}%)` : 'Pass By';
    layer.add(button(this, x + 32 + (W - 52) / 2, y + H - 60, (W - 52) / 2, 44, label, () => {
      const r = tryGetaway(state, encounterRng);
      this.lines = [...r.lines, ...this.lines].slice(0, 30);
      markDirty();
      if (!r.escaped) return fight();
      // Back on the way, if there's still daylight.
      if (!travelBlock(state) && this.goal() !== null) {
        this.moving = true;
        this.lastTick = performance.now();
      }
      this.render();
    }, { fontSize: e.hostile ? 13 : 16 }));
  }

  /** Update what moves with the party: its marker, the route ahead, the clock, and how far it is to go. */
  private refreshLive(): void {
    const live = this.live;
    if (!live) return;
    const state = requireState();
    const viewing = !state.travel;
    const t: Travel = state.travel ?? { at: CITY_NODE, members: [] };
    const target = this.goal();
    const p = travelPoint(t);
    live.marker.setPosition(...toMap(p.x, p.y));
    const route = target === null ? null : routeTo(t, target);
    const g = live.route.clear();
    if (route && route.nodes.length) {
      const pts = routeLine(t, route).map(([x, y]) => toMap(x, y));
      g.lineStyle(4, COLORS.accent, 0.9);
      for (let i = 1; i < pts.length; i++) g.lineBetween(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
    }
    const hour = hourOf(state);
    live.clock.setText(`Day ${state.day} · ${clock(hour)}`);
    live.daylight.setText(hour >= DUSK ? 'Night' : `${duration(DUSK - hour)} of Daylight`).setColor(hour >= DUSK ? COLORS.bad : COLORS.dim);
    live.where.setText(viewing ? `The party is in ${GUILD.city}.` : `The party is ${whereText(t)}.`);
    if (route && route.hours > 0) {
      // At the party's pace as far as it knows (a Wayfinder it knows about travels faster).
      const hours = route.hours / travelSpeed(state, true);
      const a = arrival(state, hours);
      live.away.setText(`${duration(hours)} Away`).setColor(COLORS.gold);
      live.eta.setText(`Arrive ${a.days === 0 ? 'Today' : a.days === 1 ? 'Tomorrow' : `Day ${state.day + a.days}`} at ${clock(a.hour)}${a.days ? ` (${a.days} Night${a.days > 1 ? 's' : ''} on the Road)` : ''}`);
    } else {
      live.away.setText(viewing ? 'Click a place on the map to see how far it is.' : 'Click a place on the map to go there. Until then, Wait passes the time here.').setColor(COLORS.dim);
      live.eta.setText('');
    }
  }

  /**
   * Where the party is to go: the place picked, else where it's heading (from the city, just looking: its quest).
   * Null with nothing picked, or when the party is already there.
   */
  private goal(): string | null {
    if (this.target === null) return null;
    const state = requireState();
    const t: Travel = state.travel ?? { at: CITY_NODE, members: [] };
    const id = this.target ?? (state.travel ? destination(state).id : state.quest ? questSite(state.quest) : CITY_NODE);
    return atNode(t) === id ? null : id;
  }

  /** Travel (or Wait) on or off. */
  private toggleTravel(): void {
    if (this.moving) {
      this.moving = false;
      markDirty();
      this.render();
      return;
    }
    if (travelBlock(requireState())) return;
    this.moving = true;
    this.lastTick = performance.now();
    markDirty();
    this.render();
  }

  /** Stop travelling (if moving), then go on: to another screen, a battle, or the end of the day. */
  private leave(go: () => void): void {
    this.moving = false;
    go();
  }

  /**
   * A place on the map: click to pick it as where to go, and again to drop it. The city, the towns and Crossroad are
   * painted on the map, so they only get a thin ring around them; a quest site gets a small dot.
   */
  private pin(n: RegionNode, quest: boolean, picked: boolean): void {
    const [x, y] = toMap(n.x, n.y);
    const site = n.kind === 'site';
    const r = n.kind === 'city' ? 10 : n.kind === 'fort' ? 17 : n.kind === 'town' ? 13 : quest || picked ? 5.5 : 4.5;
    const marks = site
      ? [circle(this, x, y, r, quest ? 0xff6b6b : 0xe0b44c, 0.85).setStrokeStyle(picked ? 2.5 : 1.5, picked ? 0xffffff : 0x0e1018, picked ? 1 : 0.8)]
      // Pale on a dark edge, to show on any ground.
      : [circle(this, x, y, r, 0xf4ecd8, picked ? 0.25 : 0.1).setStrokeStyle(4, 0x0e1018, 0.35), circle(this, x, y, r, 0xf4ecd8, 0).setStrokeStyle(picked ? 2.5 : 1.5, picked ? 0xffffff : 0xf4ecd8, 0.9)];
    for (const m of marks) m.setDepth(3);
    const side = n.label ?? 'below';
    const [lx, ly, ox, oy] = side === 'left' ? [x - r - 3, y, 1, 0.5] : side === 'right' ? [x + r + 3, y, 0, 0.5] : side === 'above' ? [x, y - r - 2, 0.5, 1] : [x, y + r + 2, 0.5, 0];
    const name = text(this, lx, ly, cap(n.mapName ?? n.name), {
      fontSize: n.kind === 'site' ? '10px' : '12px', color: quest ? '#ffd0d0' : MAP_TEXT, backgroundColor: '#00000080', padding: { x: 3, y: 1 },
    }).setOrigin(ox, oy).setDepth(3);
    if (!quest && !picked && site) name.setAlpha(0.8);
    // Easier to hit than the mark is big.
    const hit = this.add.zone(x, y, Math.max(24, r * 2 + 4), Math.max(24, r * 2 + 4)).setInteractive({ useHandCursor: true }).setDepth(4);
    hit.on('pointerover', () => {
      for (const m of marks) m.setScale(site ? 1.4 : 1.15);
      const days = n.kind !== 'site' ? '' : n.inCity ? ' (In-City Quests)' : ` (${tripDays(n.id)}-Day Quests)`;
      this.tip.setText(`${cap(n.name)}${days}${n.about ? `: ${n.about}` : ''}${n.lands ? ` Terrain: ${n.lands.map((l) => LANDS[l].name).join(' or ')}.` : ''}`);
    });
    hit.on('pointerout', () => {
      for (const m of marks) m.setScale(1);
      this.tip.setText(TIP);
    });
    // Clicking the picked place again drops it (no destination: Travel waits instead).
    hit.on('pointerup', () => {
      this.target = this.goal() === n.id ? null : n.id;
      this.render();
    });
  }

  /** End the day on the road: the same End Day as in the city (its bill first, then what happened overnight). */
  private camp(inn = false): void {
    endDayFlow(this, {
      inn,
      run: () => makeCamp(requireState(), Math.random, { inn }),
      refresh: () => {
        this.lines = [];
        this.render();
      },
    });
  }

  /** The ☰ menu: save, load, the guide, settings, or back to the title screen. Click outside to close. */
  private menu(): void {
    if (this.moving) {
      this.moving = false;
      this.render();
    }
    const items: [string, () => void][] = [
      ['Save Game', () => this.scene.start('SaveLoad', { mode: 'save', returnTo: 'Region' })],
      ['Load Game', () => this.scene.start('SaveLoad', { mode: 'load', returnTo: 'Region' })],
      ['Guide', () => this.scene.start('Glossary', { returnTo: 'Region' })],
      ['Settings', () => this.scene.start('Settings', { returnTo: 'Region' })],
      ['Main Menu', () => this.scene.start('MainMenu')],
    ];
    const layer = this.add.container(0, 0).setDepth(900);
    const shade = this.add.rectangle(0, 0, WIDTH, HEIGHT, COLORS.shade, COLORS.shadeAlpha * 0.6).setOrigin(0).setInteractive();
    shade.on('pointerup', () => layer.destroy());
    layer.add([shade, panel(this, 12, 58, 200, items.length * 44 + 12)]);
    items.forEach(([label, go], i) => layer.add(button(this, 18, 64 + i * 44, 188, 38, label, () => {
      layer.destroy();
      go();
    }, { fontSize: 15 })));
  }
}

/** A place name at the start of a label ("the Holm" → "The Holm"). */
const cap = (name: string) => name[0].toUpperCase() + name.slice(1);

/** A dashed line through `pts` (paths, sea lanes): the dashes carry on around the bends. */
function dashed(g: Phaser.GameObjects.Graphics, pts: [number, number][], color: number, alpha: number): void {
  const DASH = 6, GAP = 5;
  g.lineStyle(2, color, alpha);
  let on = true;
  let left = DASH; // of the dash or gap being drawn
  for (let i = 1; i < pts.length; i++) {
    let [x, y] = pts[i - 1];
    const [bx, by] = pts[i];
    for (let rest = Math.hypot(bx - x, by - y); rest > 1e-6;) {
      const step = Math.min(rest, left);
      const nx = x + ((bx - x) * step) / rest, ny = y + ((by - y) * step) / rest;
      if (on) g.lineBetween(x, y, nx, ny);
      [x, y] = [nx, ny];
      rest -= step;
      left -= step;
      if (left <= 1e-6) {
        on = !on;
        left = on ? DASH : GAP;
      }
    }
  }
}
