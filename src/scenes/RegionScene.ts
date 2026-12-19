import Phaser from 'phaser';
import { GUILD } from '../data/guild';
import { CITY_NODE, DUSK, REGION_EDGES, REGION_EXITS, REGION_NODES, regionNode, tripDays, type RegionNode } from '../data/region';
import type { Travel } from '../data/types';
import { healthOf, moraleOf } from '../game/condition';
import { markDirty, requireState, session } from '../game/session';
import {
  arrival, atNode, atSea, attackBlock, clock, destination, duration, hourOf, makeCamp, questSite, returnHome, routeTo, travelBlock,
  travelPoint, travelToward, travellers, waitHour, whereText,
} from '../game/travel';
import { endDayFlow } from '../ui/endDay';
import { cityHeader, rankBadge } from '../ui/hud';
import { COLORS, HEIGHT, ScrollList, WIDTH, button, clearScene, panel, setupCamera, text } from '../ui/widgets';

export const REGION_MAP_KEY = 'region-map';
/** Labels drawn on the map image: light on a dark plate, whatever the theme (as on the city map). */
const MAP_TEXT = '#f4ecd8';

/** The part of the map image shown (image pixels): the city, its quest sites, the towns and Crossroad. */
const VIEW = { x: 460, y: 40, w: 960 };
const LX = 16;
const MY = 76;
const MW = 620;
const MH = HEIGHT - MY - 16;
const K = MW / VIEW.w;
const toMap = (x: number, y: number): [number, number] => [LX + (x - VIEW.x) * K, MY + (y - VIEW.y) * K];

/**
 * The Grey Coast, the regional map: the party travels it hour by hour from the city gate to its quest site and back.
 * Click a place on the map to pick where to go; travel stops at dusk, when the party makes camp (ending the day).
 * From the city (World Map, without setting out) it's just a look: routes and arrival times as if the party left now.
 */
export class RegionScene extends Phaser.Scene {
  /** The place picked on the map (missing: where the party is heading). */
  private target?: string;
  /** What happened on the last move (shown under the party). */
  private lines: string[] = [];
  private tip!: Phaser.GameObjects.Text;

  constructor() {
    super('Region');
  }

  init(): void {
    this.target = undefined;
    this.lines = [];
  }

  create(): void {
    const state = requireState();
    // Showing the world map: scenes that go back to the city's screen come back here.
    session.cityView = false;
    setupCamera(this);
    // Everyone who set out fell: whoever is left at home carries on.
    if (state.travel && travellers(state).length === 0) {
      returnHome(state);
      markDirty();
      this.scene.start('City');
      return;
    }
    this.render();
  }

  private render(): void {
    clearScene(this);
    const state = requireState();
    // In the city, just looking: the party stands at the city gate, and the way to its quest is shown.
    const viewing = !state.travel;
    const t: Travel = state.travel ?? { at: CITY_NODE, members: [] };
    cityHeader(this, state, 'The Grey Coast', () => this.menu());
    const dest = viewing && state.quest ? regionNode(questSite(state.quest)) : destination(state);
    const target = this.target ?? dest.id;

    // ---- the map ----------------------------------------------------------------------------------------------
    if (this.textures.exists(REGION_MAP_KEY)) {
      this.add.image(LX - VIEW.x * K, MY - VIEW.y * K, REGION_MAP_KEY).setOrigin(0).setScale(K)
        .setCrop(VIEW.x, VIEW.y, VIEW.w, MH / K);
    }
    const g = this.add.graphics();
    // Roads (pale) and sea lanes (dashed blue).
    for (const e of REGION_EDGES) {
      const [ax, ay] = toMap(regionNode(e.a).x, regionNode(e.a).y);
      const [bx, by] = toMap(regionNode(e.b).x, regionNode(e.b).y);
      if (e.sea !== undefined) dashed(g, ax, ay, bx, by, 0x9fd0ff, 0.7);
      else {
        g.lineStyle(2, 0xf4ecd8, 0.35);
        g.lineBetween(ax, ay, bx, by);
      }
    }
    // The route to the picked place.
    const route = routeTo(t, target);
    if (route && route.nodes.length) {
      const here = travelPoint(t);
      let [px, py] = toMap(here.x, here.y);
      g.lineStyle(4, COLORS.accent, 0.9);
      for (const id of route.nodes) {
        const [nx, ny] = toMap(regionNode(id).x, regionNode(id).y);
        g.lineBetween(px, py, nx, ny);
        [px, py] = [nx, ny];
      }
    }
    // Roads leaving the map.
    for (const x of REGION_EXITS) {
      const [mx, my] = toMap(Math.max(VIEW.x + 40, x.x), Math.max(VIEW.y + 20, x.y));
      text(this, Math.min(mx, LX + MW - 8), my, x.x < VIEW.x ? `← ${x.name}` : `↑ ${x.name}`, { fontSize: '11px', color: MAP_TEXT, backgroundColor: '#00000090', padding: { x: 4, y: 2 } })
        .setOrigin(x.x < VIEW.x ? 0 : 0.5, 0.5);
    }
    // Places: the city, Crossroad, the towns and the quest sites (the quest's own is red).
    const site = state.quest ? questSite(state.quest) : null;
    for (const n of REGION_NODES) {
      if (n.kind === 'junction' || n.kind === 'sea') continue;
      this.pin(n, n.id === site && !t.fought, n.id === target);
    }
    // The party.
    const p = travelPoint(t);
    const [px, py] = toMap(p.x, p.y);
    const marker = this.add.container(px, py).setDepth(5);
    marker.add(this.add.circle(0, 0, 9, 0x000000, 0.5));
    marker.add(this.add.circle(0, 0, 7, 0x6fdc8c).setStrokeStyle(2, 0x0e1018));
    marker.add(text(this, 0, -1, '⚑', { fontSize: '10px', color: '#0e1018' }).setOrigin(0.5));
    this.tweens.add({ targets: marker.list[0], scale: 1.8, alpha: 0, duration: 1200, repeat: -1 });
    this.add.rectangle(LX, MY, MW, MH).setOrigin(0).setStrokeStyle(2, COLORS.border);
    this.tip = text(this, LX + 8, MY + MH - 8, 'Click a place to plan a route.', {
      fontSize: '12px', color: MAP_TEXT, backgroundColor: '#000000b0', padding: { x: 6, y: 3 }, wordWrap: { width: MW - 30 },
    }).setOrigin(0, 1).setDepth(10);

    // ---- the right panel ---------------------------------------------------------------------------------------
    const RX = LX + MW + 12;
    const RW = WIDTH - 16 - RX;
    const hour = hourOf(state);
    panel(this, RX, MY, RW, 128);
    text(this, RX + 12, MY + 8, `Day ${state.day} · ${clock(hour)}`, { fontSize: '18px', color: COLORS.gold });
    text(this, RX + RW - 12, MY + 12, hour >= DUSK ? 'Night' : `${duration(DUSK - hour)} of Daylight`, { fontSize: '12px', color: hour >= DUSK ? COLORS.bad : COLORS.dim }).setOrigin(1, 0);
    text(this, RX + 12, MY + 34, viewing ? `The party is in ${GUILD.city}.` : `The party is ${whereText(t)}.`, { fontSize: '13px', wordWrap: { width: RW - 24 } });
    if (state.quest) {
      rankBadge(this, RX + 12, MY + 76, state.quest.rank, 20);
      text(this, RX + 38, MY + 74, state.quest.title, { fontSize: '12px', color: t.fought ? COLORS.dim : COLORS.text, wordWrap: { width: RW - 50 } });
    } else text(this, RX + 12, MY + 76, t.fought ? 'Quest done: heading home.' : 'No quest.', { fontSize: '12px', color: COLORS.dim });

    // Where to: the picked place, how far, and when the party would get there.
    const goal = regionNode(target);
    let y = MY + 136;
    panel(this, RX, y, RW, 96);
    text(this, RX + 12, y + 6, viewing ? (target === dest.id && state.quest ? 'Your Quest' : 'If You Set Out Now') : target === dest.id ? (t.fought || !state.quest ? 'Heading Home' : 'Heading for the Quest') : 'Planned Route', { fontSize: '12px', color: COLORS.dim });
    text(this, RX + 12, y + 24, cap(goal.name), { fontSize: '15px' });
    if (route && route.hours > 0) {
      const a = arrival(state, route.hours);
      text(this, RX + 12, y + 46, `${duration(route.hours)} Away`, { fontSize: '13px', color: COLORS.gold });
      text(this, RX + 12, y + 64, `Arrive ${a.days === 0 ? 'Today' : a.days === 1 ? 'Tomorrow' : `Day ${state.day + a.days}`} at ${clock(a.hour)}${a.days ? ` (${a.days} Night${a.days > 1 ? 's' : ''} on the Road)` : ''}`, { fontSize: '12px', color: COLORS.dim, wordWrap: { width: RW - 24 } });
    } else text(this, RX + 12, y + 46, viewing ? 'Click a place on the map to see how far it is.' : 'The party is here.', { fontSize: '13px', color: COLORS.dim, wordWrap: { width: RW - 24 } });

    if (viewing) {
      // Just looking: setting out happens at the city gate.
      text(this, RX + 4, y + 106, state.quest ? 'Set out from the city gate to travel.' : 'Accept a quest at the Adventurer Guild, then set out from the city gate to travel.', {
        fontSize: '12px', color: COLORS.dim, wordWrap: { width: RW - 8 },
      });
      button(this, RX, HEIGHT - 16 - 34, RW, 34, `Back to ${GUILD.city}`, () => this.scene.start('City'), { fontSize: 14 });
      return;
    }

    // Who's travelling.
    y += 104;
    const members = travellers(state);
    const partyH = 22 + members.length * 17;
    panel(this, RX, y, RW, partyH);
    text(this, RX + 12, y + 4, 'On the Road', { fontSize: '12px', color: COLORS.dim });
    members.forEach((c, i) => {
      text(this, RX + 12, y + 20 + i * 17, c.name, { fontSize: '12px' });
      text(this, RX + RW - 12, y + 20 + i * 17, `Health ${healthOf(c)} · Morale ${moraleOf(c)}`, { fontSize: '11px', color: healthOf(c) < 50 ? COLORS.bad : COLORS.dim }).setOrigin(1, 0);
    });

    // What happened on the last move.
    y += partyH + 8;
    const BH = 34;
    const buttonsTop = HEIGHT - 16 - BH * 4 - 18;
    if (this.lines.length && buttonsTop - y > 30) {
      panel(this, RX, y, RW, buttonsTop - y - 8);
      const list = new ScrollList(this, RX + 8, y + 6, RW - 14, buttonsTop - y - 20, 4);
      list.setItems(this.lines.map((line) => {
        const tx = text(this, 0, 0, line, { fontSize: '12px', wordWrap: { width: RW - 30 }, lineSpacing: 1 });
        return { obj: this.add.container(0, 0, [tx]), height: tx.height };
      }), 'top');
    }

    // Actions.
    const half = (RW - 6) / 2;
    let by = buttonsTop;
    const attack = attackBlock(state);
    const block = travelBlock(state);
    // At the quest site, Attack sits beside Travel: the party can still move on (pick a place on the map).
    const here = atNode(t) === target;
    const tx = attack ? RX : RX + half + 6;
    const tw = attack ? RW : half;
    if (!attack) button(this, RX, by, half, BH, 'Attack', () => this.scene.start('Battle'), { fill: COLORS.fillDanger, fontSize: 15 });
    const label = block && !here ? 'Night Has Fallen: Make Camp'
      : here ? (attack ? `At ${goal.name}` : 'Pick a Place to Travel')
      : target === CITY_NODE ? `Travel Back to ${GUILD.city}` : `Travel to ${goal.name}`;
    button(this, tx, by, tw, BH, label, () => this.travel(target), {
      enabled: !block && !here, fill: COLORS.fillGo, fontSize: label.length > (attack ? 30 : 16) ? 12 : 14,
    });
    by += BH + 6;
    button(this, RX, by, half, BH, 'Wait 1 Hour', () => this.act(waitHour(requireState())), { enabled: !block, fontSize: 13 });
    button(this, RX + half + 6, by, half, BH, atSea(t) ? 'Sleep Aboard: End Day' : 'Make Camp: End Day', () => this.camp(), { fontSize: 12, fill: COLORS.fillCool });
    by += BH + 6;
    const homeLeg = target !== CITY_NODE && !(t.fought && target === dest.id);
    button(this, RX, by, RW, BH, homeLeg ? `Plan the Way Back to ${GUILD.city}` : state.quest && !t.fought ? 'Plan the Way to the Quest' : 'Plan the Way Home', () => {
      this.target = homeLeg ? CITY_NODE : undefined;
      this.render();
    }, { fontSize: 13, enabled: homeLeg || (!!state.quest && !t.fought && target !== dest.id) });
    by += BH + 6;
    // Schedules, food and lodging can still be changed from the road (not the lineup), and Arch City visited from afar.
    button(this, RX, by, half, BH, 'Manage Party', () => this.scene.start('Party'), { fontSize: 13 });
    button(this, RX + half + 6, by, half, BH, GUILD.city, () => {
      session.cityView = true;
      this.scene.start('City');
    }, { fontSize: 13 });
  }

  /** A place on the map: click to plan a route there. */
  private pin(n: RegionNode, quest: boolean, picked: boolean): void {
    const [x, y] = toMap(n.x, n.y);
    const r = n.kind === 'city' ? 10 : n.kind === 'fort' || n.kind === 'town' ? 8 : 6;
    const fill = quest ? 0xff6b6b : n.kind === 'site' ? 0xe0b44c : 0xf4ecd8;
    const dot = this.add.circle(x, y, r, fill, 0.95).setStrokeStyle(picked ? 3 : 2, picked ? 0xffffff : 0x0e1018).setDepth(3);
    const side = n.label ?? 'below';
    const [lx, ly, ox, oy] = side === 'left' ? [x - r - 3, y, 1, 0.5] : side === 'right' ? [x + r + 3, y, 0, 0.5] : side === 'above' ? [x, y - r - 2, 0.5, 1] : [x, y + r + 2, 0.5, 0];
    const name = text(this, lx, ly, cap(n.mapName ?? n.name), {
      fontSize: n.kind === 'site' ? '10px' : '12px', color: quest ? '#ffd0d0' : MAP_TEXT, backgroundColor: '#00000080', padding: { x: 3, y: 1 },
    }).setOrigin(ox, oy).setDepth(3);
    if (!quest && !picked && n.kind === 'site') name.setAlpha(0.8);
    dot.setInteractive({ useHandCursor: true });
    dot.on('pointerover', () => {
      dot.setScale(1.3);
      const days = n.kind !== 'site' ? '' : n.inCity ? ' (In-City Quests)' : ` (${tripDays(n.id)}-Day Quests)`;
      this.tip.setText(`${cap(n.name)}${days}${n.about ? `: ${n.about}` : ''}`);
    });
    dot.on('pointerout', () => {
      dot.setScale(1);
      this.tip.setText('Click a place to plan a route.');
    });
    dot.on('pointerup', () => {
      this.target = n.id;
      this.render();
    });
  }

  private travel(target: string): void {
    const state = requireState();
    const r = travelToward(state, target);
    markDirty();
    if (!state.travel) {
      // Through the city gate.
      this.scene.start('City', { arrived: true });
      return;
    }
    if (r.arrived) this.target = undefined;
    this.act(r.lines);
  }

  private act(lines: string[]): void {
    markDirty();
    this.lines = [...lines, ...this.lines].slice(0, 30);
    this.render();
  }

  /** End the day on the road: the same End Day as in the city (its bill first, then what happened overnight). */
  private camp(): void {
    endDayFlow(this, {
      run: () => makeCamp(requireState(), Math.random),
      refresh: () => {
        this.lines = [];
        this.render();
      },
    });
  }

  /** The ☰ menu: save, load, the guide, settings, or back to the title screen. Click outside to close. */
  private menu(): void {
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

/** A dashed line (sea lanes). */
function dashed(g: Phaser.GameObjects.Graphics, ax: number, ay: number, bx: number, by: number, color: number, alpha: number): void {
  const len = Math.hypot(bx - ax, by - ay);
  const n = Math.max(1, Math.floor(len / 8));
  g.lineStyle(2, color, alpha);
  for (let i = 0; i < n; i += 2) {
    const f0 = i / n;
    const f1 = Math.min(1, (i + 1) / n);
    g.lineBetween(ax + (bx - ax) * f0, ay + (by - ay) * f0, ax + (bx - ax) * f1, ay + (by - ay) * f1);
  }
}

