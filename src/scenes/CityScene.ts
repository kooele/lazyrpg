import Phaser from 'phaser';
import { dangerRating, skullText } from '../game/board';
import { incomeFor } from '../game/campaign';
import { OBJECTIVES } from '../game/objective';
import { GUILD, INN_TIERS, RINGS } from '../data/guild';
import { MAX_PARTY_SIZE } from '../data/content';
import { SPECIAL_QUEST_TYPES, type Character } from '../data/types';
import { buyDrinks, residents, departBlock, drinkers, drinksCost, endDay, forecastNight, lineupMembers, noteReveals, prisonersAtGate, questFought, registerPrisoner, turnInPrisoner, canEnslave, prisonerWanted } from '../game/city';
import { LOOT } from '../data/enemies';
import { adventurerRank } from '../game/guild';
import { isInjured, moraleOf } from '../game/condition';
import { registrationFee, slaveTax } from '../game/contracts';
import { needsLeader } from '../game/leader';
import { markDirty, requireState, session } from '../game/session';
import { cityHeader, rankBadge } from '../ui/hud';
import { COLORS, hex, HEIGHT, ScrollList, UI_SCALE, WIDTH, bakeGraphics, button, figure, panel, resizePanel, setupCamera, talentTag, text, traitTag, usingTouch, toast, clearScene } from '../ui/widgets';
import { figureKit, weaponName } from '../game/gear';
import { greedWord } from '../game/people';
import { itemName, stacks, trophies, turnInTrophies } from '../game/inventory';
import { clock, hourOf, makeCamp, setOut, travellers, tripSupplies } from '../game/travel';
import { cargoText, packOf } from '../game/cargo';
import { payText, prizeText } from '../ui/questCard';
import { suppliesDialog } from '../ui/supplies';
import { endDayFlow } from '../ui/endDay';

export const CITY_MAP_KEY = 'city-map';

interface Place {
  name: string;
  blurb: string;
  /** Pin position in the map image (1536x1024 pixels). */
  at: [number, number];
  /** Scene to open (and its data); places without one aren't open yet. */
  scene?: string;
  data?: object;
  /** The city gate: setting out (no scene of its own). */
  gate?: boolean;
  /** Where its name goes beside its pin (default: above), where pins crowd together. */
  label?: 'left' | 'right' | 'below';
}

/**
 * The city's locations, pinned on its map (the image is 1536x1024). The Outer City lies between the outer and inner walls,
 * plus the harbour to the east (the Adventurer Guild is the domed hall on the plaza in the south-west); the Inner City
 * is inside the inner wall, with the cathedral, the manor and a triumphal arch (a monument, not a location) at its
 * centre. Inns and residences have no pins: drinks after a quest come from the Go for Drinks button, and each
 * residence the party owns is listed under Residences in the bottom row (unowned ones are at the Estate Office).
 */
const PLACES: Place[] = [
  { name: 'Adventurer Guild', blurb: 'Quest board, sign adventurers to contracts, the party leaderboard.', at: [350, 628], scene: 'Guild' },
  { name: "Hunter's Guild", blurb: 'Bounty Hunts and Treasure Hunts: special quests, claimed for renown.', at: [268, 410], scene: 'HuntersGuild', label: 'right' },
  { name: 'Docks', blurb: 'Ships from across the sea.', at: [1360, 660] },
  { name: 'Marketplace', blurb: 'Your stall: put loot up for sale; members on Marketplace duty sell it.', at: [1240, 235], scene: 'Marketplace' },
  { name: 'Slave Market', blurb: 'Buy slaves, or sell your own.', at: [1160, 613], scene: 'Market' },
  { name: 'Customs Office', blurb: 'Duties on everything that comes through the harbour.', at: [1335, 525] },
  { name: 'Smithy', blurb: 'Weapons and armor made to fit your members: Common on the spot, Fine and Masterwork to order.', at: [690, 120], scene: 'Smithy' },
  { name: 'Workshop', blurb: 'Commission a carriage to travel faster and carry more, then have it bettered.', at: [880, 125], scene: 'Workshop' },
  { name: 'Church', blurb: `Donate for a blessing on the next quest (up to +${maxBlessing('church')}% all stats), or pay for healing (+${GUILD.churches.church.heal.health} Health).`, at: [438, 287], scene: 'Church', data: { church: 'church' } },
  { name: "Lord's Manor", blurb: 'Seat of the Lord of Arch City.', at: [860, 378], label: 'below' },
  { name: 'Central Church', blurb: `The great cathedral at the heart of the city: stronger blessings (up to +${maxBlessing('central')}% all stats) and healing (+${GUILD.churches.central.heal.health} Health).`, at: [655, 375], scene: 'Church', data: { church: 'central' }, label: 'left' },
  { name: 'Estate Office', blurb: 'Buy and sell residences across the city.', at: [990, 330], scene: 'Estate', label: 'right' },
  { name: 'City Gate', blurb: 'Set out on the road, on your quest or without one, and buy supplies for the trip.', at: [757, 890], gate: true, label: 'right' },
  { name: "Patrons' Hall", blurb: 'Where the wealthy meet: sign a contract with a sponsor who pays the party on their own terms.', at: [815, 515], scene: 'Sponsors', label: 'below' },
];

/** Biggest blessing a church offers (%), for its blurb. */
function maxBlessing(id: 'church' | 'central'): number {
  return Math.max(...GUILD.churches[id].donations.map((d) => d.blessingPct));
}

/** Arch City: the hub. Pick a location on the map, end the day, or set out on an accepted quest. */
export class CityScene extends Phaser.Scene {
  private tip!: Phaser.GameObjects.Text;
  /** Just back through the city gate from the regional map: the gate offers a round of drinks. */
  private arrived = false;

  constructor() {
    super('City');
  }

  init(data?: { arrived?: boolean }): void {
    this.arrived = !!data?.arrived;
  }

  create(): void {
    if (!session.state) {
      this.scene.start('MainMenu');
      return;
    }
    // The leader is dead: someone else takes over first (or the game is over).
    if (needsLeader(session.state)) {
      this.scene.start('Leader', { returnTo: 'City', data: { arrived: this.arrived } });
      return;
    }
    // Out on the regional map: show the map, unless the player switched to the city (the Arch City button there).
    if (session.state.travel && !session.cityView) {
      this.scene.start('Region');
      return;
    }
    setupCamera(this);
    this.input.keyboard?.on('keydown-ESC', () => this.scene.start('MainMenu'));
    this.render();
  }

  private render(): void {
    clearScene(this);
    const state = requireState();
    cityHeader(this, state, GUILD.city, () => this.menu(), { to: 'map', go: () => this.toMap() });

    // ---- left column: the map, then Manage Party / Residences / End Day (or drinks) ----
    // Everything in it shares the column's edges (LX to LX + LW), top (76, with the right panels) and bottom.
    // The map fills the height down to the buttons; at that scale it's wider than the column, so a strip of
    // farmland on the left (CROP_L) and of sea on the right is cut off.
    const LX = 16;
    const LW = 681;
    const GAP = 6;
    const BH = 44;
    const MX = LX;
    const MY = 76;
    const MH = HEIGHT - 16 - BH - 8 - MY;
    const MW = LW;
    const k = MH / 1024;
    const CROP_L = 90;
    const toMap = (x: number, y: number): [number, number] => [MX + (x - CROP_L) * k, MY + y * k];
    if (this.textures.exists(CITY_MAP_KEY)) {
      this.add.image(MX - CROP_L * k, MY, CITY_MAP_KEY).setOrigin(0).setScale(k).setCrop(CROP_L, 0, MW / k, 1024);
    }
    this.add.rectangle(MX, MY, MW, MH).setOrigin(0).setStrokeStyle(2, COLORS.border);

    for (const p of PLACES) this.pin(p, ...toMap(...p.at));
    this.tip = text(this, MX + 8, MY + MH - 30, usingTouch() ? 'Tap a location.' : 'Click a location.', {
      fontSize: '13px', color: '#f4ecd8', backgroundColor: '#000000b0', padding: { x: 8, y: 4 }, wordWrap: { width: MW - 40 },
    }).setDepth(10);

    // ---- right: the quest at hand, and recent events -----------------------------------------
    const RX = LX + LW + 12;
    const RW = WIDTH - 16 - RX;
    // Laid out top to bottom; the panel fits what's in it, and Recent Events takes the rest of the column.
    const questBox = panel(this, RX, 76, RW, 160);
    text(this, RX + 12, 84, 'Current Quest', { fontSize: '13px', color: COLORS.dim });
    const TW = RW - 24;
    let qy = 106;
    if (state.quest) {
      const q = state.quest;
      // (A special quest has no rank.)
      const special = SPECIAL_QUEST_TYPES.includes(q.type);
      const TX = special ? 12 : 44;
      if (!special) rankBadge(this, RX + 12, qy, q.rank, 24);
      // Two lines at most: a longer title drops to a smaller size.
      const title = text(this, RX + TX, qy, q.title, { fontSize: '15px', wordWrap: { width: RW - TX - 12 } });
      if (title.height > 42) title.setFontSize(13);
      qy += Math.max(28, title.height) + 6;
      // Each fact kept whole (non-breaking spaces) when the line wraps.
      const factList = [payText(state, q), q.days ? `${q.days} Day${q.days > 1 ? 's' : ''}` : 'In the City', clock(hourOf(state)), skullText(dangerRating(q))];
      if (state.blessing) factList.push(`Blessed: +${state.blessing}%`);
      const facts = text(this, RX + 12, qy, factList.map((f) => f.replace(/ /g, '\u00a0')).join(' · '), {
        fontSize: '13px', color: COLORS.gold, wordWrap: { width: TW },
      });
      qy += facts.height + 4;
      const who = state.travel ? travellers(state) : lineupMembers(state);
      const members = this.nameList(RX + 12, qy, state.travel ? 'On the Road: ' : 'Lineup: ', who.map((c) => c.name), '', { fontSize: '12px', color: COLORS.dim }, TW, 2);
      qy += members.height + 10;
      if (state.travel) {
        // Out on the road: no setting out (the world map, top right, goes back to them).
        qy += text(this, RX + 12, qy, questFought(state) ? 'Fought. The quest is completed, and pays, once the party is back.'
          : state.travel.fought || state.travel.roaming ? 'The party is out on the road: this quest waits until it is back.' : 'The party is out on the road.', { fontSize: '13px', color: COLORS.dim, wordWrap: { width: TW } }).height + 4;
      } else {
        const block = departBlock(state);
        button(this, RX + 12, qy, TW, 32, !block ? 'Set Out from the City Gate' : 'No Adventurers in the Lineup', () => this.depart(), {
          fill: COLORS.fillDanger, fontSize: 14, enabled: !block,
        });
        qy += 32;
      }
    } else if (state.travel) {
      // The quest is done, and the party is on its way home; or it set out without one.
      const who = travellers(state);
      const out = state.travel.roaming;
      qy += this.nameList(RX + 12, qy, out ? 'None: ' : 'The quest is done: ', who.map((c) => c.name), ` ${who.length === 1 ? 'is' : 'are'} ${out ? 'out on the road without one' : 'on the way home'}.`, { fontSize: '14px' }, TW, 4, 'more').height;
    } else {
      const done = state.lastQuestDay === state.day;
      qy += text(this, RX + 12, qy, done ? 'Back from a quest today. Accept the next one at the Adventurer Guild and set out whenever you\'re ready.' : 'None. Visit the Adventurer Guild\'s quest board (Outer City).', { fontSize: '14px', wordWrap: { width: TW } }).height + 10;
      button(this, RX + 12, qy, TW, 32, 'Go to the Adventurer Guild', () => this.scene.start('Guild'), { fontSize: 14 });
      qy += 32;
    }
    const questBottom = Math.max(236, qy + 12);
    resizePanel(questBox, RW, questBottom - 76);

    const EY = questBottom + 10;
    panel(this, RX, EY, RW, HEIGHT - 16 - EY);
    text(this, RX + 12, EY + 8, 'Recent Events', { fontSize: '13px', color: COLORS.dim });
    const list = new ScrollList(this, RX + 10, EY + 30, RW - 16, HEIGHT - 16 - EY - 38, 6, 'events');
    const entries = [...state.log].reverse();
    list.setItems(entries.map((n) => {
      const t = text(this, 0, 0, `Day ${n.day}: ${n.text}`, { fontSize: '12px', wordWrap: { width: RW - 30 }, lineSpacing: 1 });
      return { obj: this.add.container(0, 0, [t]), height: t.height };
    }), 'top');

    // ---- bottom ---------------------------------------------------------------------------------
    // Bottom edge level with the right panels' (HEIGHT - 16), the buttons sharing the column's width.
    // (The world map is the header's square button, top right.) Residences: once the party owns one. Back from a quest with no round yet, End Day gives way to
    // drinks first, or skipping them and ending the day.
    const owned = RINGS.filter((r) => state.residences.includes(r));
    const night = forecastNight(state).total;
    const row: [string, () => void, number?][] = [
      ['Manage Party', () => this.scene.start('Party')],
    ];
    if (owned.length) row.push(['Residences', () => this.residencesDialog()]);
    if (drinkers(state).length) {
      row.push(['Go for Drinks', () => this.drinksDialog(), COLORS.fillAmber]);
      row.push([`Skip Drinks\n(End Day: ${night} gold)`, () => this.endDay(), COLORS.fillCool]);
    } else {
      row.push([`End Day (${night} gold)`, () => this.endDay(), COLORS.fillCool]);
    }
    const BW = (LW - GAP * (row.length - 1)) / row.length;
    const fontSize = row.length >= 5 ? 13 : row.length === 4 ? 14 : 16;
    row.forEach(([label, go, fill], i) => button(this, LX + i * (BW + GAP), HEIGHT - 16 - BH, BW, BH, label, go, { fontSize, fill }));

    // Back from a quest: its report first, then drinks, prisoners and trophies at the gate. They wait for the party to
    // come through the gate: looking in on the city from the road shows none of them.
    if (state.travel) return;
    const drinks = this.arrived && drinkers(state).length > 0;
    if (state.questReport) this.questReport();
    else if (prisonersAtGate(state) || trophies(state).length || drinks) this.gate(drinks);
  }

  /**
   * The quest report at the city gate, when the party gets back: how much was done, what it earned of the full reward,
   * and the whole report. Continue clears it (then the gate asks about prisoners and trophies, if any).
   */
  private questReport(): void {
    const state = requireState();
    const r = state.questReport!;
    const obj = OBJECTIVES[r.type];
    const layer = this.add.container(0, 0).setDepth(1000);
    layer.add(this.add.rectangle(0, 0, WIDTH, HEIGHT, COLORS.shade, COLORS.shadeAlpha + 0.1).setOrigin(0).setInteractive());
    const X = WIDTH / 2 - 330;
    layer.add(panel(this, X, 40, 660, HEIGHT - 80));
    // On one line: a long title drops to a smaller size.
    const title = text(this, WIDTH / 2, 54, `Quest Report: ${r.title}`, { fontSize: '20px', color: COLORS.gold }).setOrigin(0.5, 0);
    for (let size = 19; title.width > 620 && size > 11; size--) title.setFontSize(size);
    layer.add(title);
    const pct = (x: number) => `${Math.round(x * 100)}%`;
    layer.add(text(this, X + 20, 92, `${obj.name}${SPECIAL_QUEST_TYPES.includes(r.type) ? '' : ` · ${r.rank} Rank`}`, { fontSize: '13px', color: COLORS.dim }));
    layer.add(text(this, X + 640, 92, `Result: ${r.success ? 'Success' : 'Failed'}`, { fontSize: '15px', color: r.success ? COLORS.good : COLORS.bad }).setOrigin(1, 0));
    // Completion bar, with marks at the fail line and where it pays in full.
    const bx = X + 20;
    const by = 140;
    const bw = 620;
    layer.add(text(this, bx, 116, `Completion: ${pct(r.completion)}`, { fontSize: '15px' }));
    layer.add(text(this, bx + bw, 118, `(${pct(GUILD.questTypes.failBelow * obj.fullAt)} to pass, ${pct(obj.fullAt)} ${r.prize ? 'completes it' : 'pays in full'})`, { fontSize: '12px', color: COLORS.dim }).setOrigin(1, 0));
    const bar = this.add.graphics();
    bar.fillStyle(COLORS.panelLight, 1).fillRect(bx, by, bw, 14);
    bar.fillStyle(hex(r.success ? COLORS.good : COLORS.bad), 1).fillRect(bx, by, bw * r.completion, 14);
    for (const mark of [GUILD.questTypes.failBelow * obj.fullAt, obj.fullAt]) bar.fillStyle(hex(COLORS.text), 1).fillRect(bx + bw * mark - 1, by - 3, 2, 20);
    layer.add(bar);
    const renown = Math.round(r.renown);
    // Special quests (Hunter's Guild) earn no renown, but can still lose some.
    const renownText = SPECIAL_QUEST_TYPES.includes(r.type)
      ? `${renown ? renown : 'None'} (special quests earn none)`
      : `${renown >= 0 ? '+' : ''}${renown} (of ${Math.round(r.fullRenown)})`;
    const pay = r.prize ? prizeText(r) : `Reward: ${r.gold} of ${r.fullGold} Gold`;
    layer.add(text(this, bx, 164, `${pay}    Renown: ${renownText}`, { fontSize: '15px', color: COLORS.gold }));
    const list = new ScrollList(this, X + 14, 194, 632, HEIGHT - 306, 4);
    list.root.setDepth(1001);
    list.setItems(r.lines.map((line) => {
      const t = text(this, 0, 0, line, { fontSize: '13px', wordWrap: { width: 610 }, lineSpacing: 2 });
      return { obj: this.add.container(0, 0, [t]), height: t.height };
    }), 'top');
    layer.add(button(this, WIDTH / 2 - 100, HEIGHT - 94, 200, 40, 'Continue', () => {
      delete state.questReport;
      markDirty();
      this.render();
    }, { fontSize: 15 }));
  }

  /**
   * The city gate: prisoners brought back from a quest must each be registered before the party goes on,
   * turned in for the bounty or (wanted level loot.wanted.slaveFrom and up) registered as the party's slave for a fee
   * (its market value minus its bounty). The party never keeps prisoners.
   */
  private gate(drinks: boolean): void {
    const state = requireState();
    const full = state.party.length >= GUILD.maxRoster;
    const layer = this.add.container(0, 0).setDepth(1000);
    layer.add(this.add.rectangle(0, 0, WIDTH, HEIGHT, COLORS.shade, COLORS.shadeAlpha + 0.1).setOrigin(0).setInteractive());
    const X = WIDTH / 2 - 330;
    const hasPrisoners = state.prisoners.length > 0;
    const loot = trophies(state);
    // No prisoners: a small window with the drinks and the trophies (turning those in isn't optional).
    if (!hasPrisoners) {
      const box = panel(this, X, 160, 660, 100);
      layer.add(box);
      layer.add(text(this, WIDTH / 2, 174, drinks ? `City Gate: Welcome Back to ${GUILD.city}` : 'City Gate: Turn In Your Trophies', { fontSize: '22px', color: COLORS.gold }).setOrigin(0.5, 0));
      let y = 212;
      if (drinks) y += this.drinksBlock(layer, X + 20, y) + 10;
      if (loot.length) y += this.trophyBlock(layer, X + 20, y) + 10;
      else {
        layer.add(button(this, WIDTH / 2 - 100, y, 200, 40, 'Into the City', () => {
          this.arrived = false;
          this.render();
        }, { fontSize: 14 }));
        y += 50;
      }
      resizePanel(box, 660, y - 160);
      return;
    }
    layer.add(panel(this, X, 40, 660, HEIGHT - 80));
    layer.add(text(this, WIDTH / 2, 54, loot.length ? 'City Gate: Prisoners and Trophies' : 'City Gate: Register Your Prisoners', { fontSize: '22px', color: COLORS.gold }).setOrigin(0.5, 0));
    // Drinks and trophies first, then the prisoners below.
    let dy = drinks ? this.drinksBlock(layer, X + 20, 88) + 8 : 0;
    if (loot.length) dy += this.trophyBlock(layer, X + 20, 88 + dy);
    const intro = text(this, X + 20, 88 + dy, `The guards won't let prisoners into ${GUILD.city} unregistered. Turn each one in for the bounty (the higher their wanted level, the more it pays), or, from wanted level ${LOOT.wanted.slaveFrom}, register them as your slave: the fee is their market value minus the bounty, and slaves are taxed weekly. Those you turn in from wanted level ${LOOT.wanted.slaveFrom} are sold at the slave market.${full ? ` Your party is full (${GUILD.maxRoster}), so you can only turn them in.` : ''}  Gold: ${state.gold}.`, {
      fontSize: '13px', wordWrap: { width: 620 }, lineSpacing: 2,
    });
    layer.add(intro);
    dy += Math.max(0, intro.height - 44);
    const list = new ScrollList(this, X + 14, 140 + dy, 632, HEIGHT - 252 - dy, 4, 'prisoners');
    list.root.setDepth(1001);
    list.setItems(state.prisoners.map((o) => {
      const c = o.character;
      const row = this.add.container(0, 0);
      row.add(this.add.rectangle(0, 0, 620, 80, COLORS.panelLight, 0.5).setOrigin(0));
      row.add(figure(this, 30, 72, 60, c.appearance, figureKit(c), { base: false }));
      const name = text(this, 64, 6, c.name, { fontSize: '16px' });
      row.add(name);
      const tag = talentTag(this, 64 + name.width + 12, 9, c, { fontSize: 12, detail: false });
      row.add(tag);
      row.add(traitTag(this, tag.x + tag.width + 6, 9, c, { maxWidth: 350 - tag.x - tag.width - 6 }));
      row.add(text(this, 64, 28, `Level ${c.level} (${adventurerRank(c.level)}-rank) · ${weaponName(c)} · Wanted Level ${prisonerWanted(o)}`, { fontSize: '13px', color: COLORS.gold }));
      row.add(talentTag(this, 64, 45, c, { fontSize: 11, overall: false, sep: '   ' }));
      // Their personality sets the relationship they'd start at as a slave (slaveRelationship).
      if (canEnslave(o)) row.add(text(this, 64, 61, greedWord(o.greed ?? 1), { fontSize: '11px', color: COLORS.dim }));
      row.add(button(this, 360, 22, 120, 36, `Bounty: ${incomeFor(state, o.price)}g`, () => {
        const gold = turnInPrisoner(state, c.id);
        markDirty();
        this.render();
        toast(this, `${c.name} is taken away. Bounty: ${gold} gold.`);
      }, { fontSize: 13 }));
      const fee = registrationFee(o);
      if (!canEnslave(o)) {
        row.add(button(this, 488, 22, 120, 36, `Slave: Wanted\nLevel ${LOOT.wanted.slaveFrom}+ Only`, () => {}, { fontSize: 12, enabled: false }));
        return { obj: row, height: 80 };
      }
      row.add(button(this, 488, 22, 120, 36, `Slave: ${fee}g\n(tax ${slaveTax(c)}g/wk)`, () => {
        const err = registerPrisoner(state, c.id);
        if (err) return toast(this, err, COLORS.bad);
        markDirty();
        this.render();
        toast(this, `${c.name} is registered as your slave. Set their food and loadout in Manage Party.`);
      }, { fontSize: 12, enabled: !full && state.gold >= fee }));
      return { obj: row, height: 80 };
    }), 'top');
    const total = state.prisoners.reduce((sum, o) => sum + incomeFor(state, o.price), 0);
    layer.add(button(this, WIDTH / 2 - 140, HEIGHT - 94, 280, 40, `Turn Them All In: ${total} Gold`, () => {
      const names = state.prisoners.map((o) => o.character.id);
      let gold = 0;
      for (const id of names) gold += turnInPrisoner(state, id);
      markDirty();
      this.render();
      toast(this, `Bounties: ${gold} gold.`);
    }, { fontSize: 14 }));
  }

  /**
   * `prefix` + names + `suffix`, wrapped to at most `maxLines` lines: names that don't fit become "and N More"
   * (or "and N more" in a sentence, `more`).
   */
  private nameList(
    x: number, y: number, prefix: string, names: string[], suffix: string,
    style: Phaser.Types.GameObjects.Text.TextStyle, width: number, maxLines: number, more = 'More',
  ): Phaser.GameObjects.Text {
    const t = text(this, x, y, '', { ...style, wordWrap: { width } });
    const lineH = t.setText('X').height;
    for (let shown = names.length; shown >= 1; shown--) {
      const rest = names.length - shown;
      const list = rest ? `${names.slice(0, shown).join(', ')} and ${rest} ${more}` : names.join(', ');
      t.setText(prefix + list + suffix);
      if (t.height <= lineH * maxLines + 2) break;
    }
    return t;
  }

  /** Residences (bottom row, once the party owns one): each owned residence and who lives there, to open. */
  private residencesDialog(): void {
    const state = requireState();
    const layer = this.add.container(0, 0).setDepth(1000);
    layer.add(this.add.rectangle(0, 0, WIDTH, HEIGHT, COLORS.shade, COLORS.shadeAlpha + 0.1).setOrigin(0).setInteractive());
    const W = 420;
    const X = WIDTH / 2 - W / 2;
    const top = 150;
    const box = panel(this, X, top, W, 100);
    layer.add(box);
    layer.add(text(this, WIDTH / 2, top + 14, 'Residences', { fontSize: '22px', color: COLORS.gold }).setOrigin(0.5, 0));
    let y = top + 54;
    for (const ring of RINGS.filter((r) => state.residences.includes(r))) {
      const home = GUILD.residences[ring];
      layer.add(button(this, X + 20, y, W - 40, 44, `${home.name}\nResidents ${residents(state, ring).length}/${GUILD.residences.capacity}`, () => this.scene.start('Residence', { ring }), { fontSize: 14 }));
      y += 50;
    }
    y += 6;
    layer.add(button(this, WIDTH / 2 - 80, y, 160, 38, 'Close', () => layer.destroy(), { fontSize: 14 }));
    resizePanel(box, W, y + 52 - top);
  }

  /** Go for Drinks (in End Day's place after a quest): pick the inn for a round for those back from today's quest. */
  private drinksDialog(): void {
    const layer = this.add.container(0, 0).setDepth(1000);
    layer.add(this.add.rectangle(0, 0, WIDTH, HEIGHT, COLORS.shade, COLORS.shadeAlpha + 0.1).setOrigin(0).setInteractive());
    const X = WIDTH / 2 - 330;
    const box = panel(this, X, 180, 660, 100);
    layer.add(box);
    layer.add(text(this, WIDTH / 2, 194, 'Go for Drinks', { fontSize: '22px', color: COLORS.gold }).setOrigin(0.5, 0));
    let y = 232;
    y += this.drinksBlock(layer, X + 20, y) + 10;
    layer.add(button(this, WIDTH / 2 - 80, y, 160, 38, 'Not Now', () => layer.destroy(), { fontSize: 14 }));
    resizePanel(box, 660, y + 50 - 180);
  }

  /** A round of drinks for those back from the quest, at an inn of any of the three qualities. Returns the height used. */
  private drinksBlock(layer: Phaser.GameObjects.Container, x: number, y: number): number {
    const state = requireState();
    const who = drinkers(state);
    const t = text(this, x, y, `Go for drinks? A round for those back from the quest (${who.map((c) => `${c.name} ${moraleOf(c)}`).join(', ')}), once, today only.`, {
      fontSize: '13px', wordWrap: { width: 620 }, lineSpacing: 2,
    });
    layer.add(t);
    const by = y + t.height + 6;
    const W = (620 - 2 * 8) / 3;
    INN_TIERS.forEach((tier, i) => {
      const inn = GUILD.inns[tier];
      const cost = drinksCost(state, tier);
      layer.add(button(this, x + i * (W + 8), by, W, 40, `${inn.name}\n${cost} Gold · Morale +${inn.drinksMorale}`, () => {
        const err = buyDrinks(state, tier);
        if (err) return toast(this, err, COLORS.bad);
        markDirty();
        this.render();
        toast(this, [`A round at a ${inn.name.toLowerCase()}: Morale +${inn.drinksMorale} for ${who.map((c) => c.name).join(', ')}.`, ...noteReveals(state)].join('\n'));
      }, { fontSize: 12, enabled: state.gold >= cost, fill: COLORS.fillAmber }));
    });
    return t.height + 52;
  }

  /** The trophies brought back, and a button to turn them all in. Returns the height used. */
  private trophyBlock(layer: Phaser.GameObjects.Container, x: number, y: number): number {
    const state = requireState();
    const loot = trophies(state);
    const total = incomeFor(state, loot.reduce((sum, t) => sum + t.value, 0));
    const list = stacks(loot).map((s) => `${itemName(s.item)}${s.count > 1 ? ` ×${s.count}` : ''}`).join(', ');
    const t = text(this, x, y, `The city pays for proof of what you killed. Trophies: ${list}.`, { fontSize: '13px', wordWrap: { width: 440 }, lineSpacing: 2 });
    layer.add(t);
    layer.add(button(this, x + 456, y, 164, 40, `Turn In Trophies:\n${total} Gold`, () => {
      const gold = turnInTrophies(state);
      markDirty();
      this.render();
      toast(this, `Trophies turned in: ${gold} gold.`);
    }, { fontSize: 13, fill: COLORS.fillGo }));
    return Math.max(48, t.height + 12);
  }

  /** The ☰ menu under the header's menu button: save, load, the campaign's difficulty, the guide, settings, or back to the title screen. Click outside to close. */
  private menu(): void {
    const items: [string, () => void][] = [
      ['Save Game', () => this.scene.start('SaveLoad', { mode: 'save', returnTo: 'City' })],
      ['Load Game', () => this.scene.start('SaveLoad', { mode: 'load', returnTo: 'City' })],
      ['Campaign', () => this.scene.start('Campaign', { mode: 'view' })],
      ['Guide', () => this.scene.start('Glossary', { returnTo: 'City' })],
      ['Settings', () => this.scene.start('Settings', { returnTo: 'City' })],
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

  /** End the day: everyone the party houses sleeps where they lodge (set in Manage Party), and the next day begins. */
  private endDay(): void {
    // Out on the road, ending the day here is Make Camp, the same as on the world map.
    endDayFlow(this, { run: () => (requireState().travel ? makeCamp(requireState(), Math.random) : endDay(requireState(), Math.random)), refresh: () => this.render() });
  }

  /** The world map: back to the party out on the road, or a look at the land from the city. */
  private toMap(): void {
    session.cityView = false;
    this.scene.start('Region');
  }

  /** A map pin: gold for open locations, grey for ones that aren't open yet. */
  private pin(p: Place, x: number, y: number): void {
    const open = !!p.scene || !!p.gate;
    // Four looks (open or not, hovered or not), each drawn once into a shared texture.
    const bounds = { x: -10, y: -10, w: 22, h: 23 };
    const look = (hover: boolean) => {
      const key = `city-pin-${open ? 'open' : 'closed'}-${hover ? 'hover' : 'idle'}`;
      const g = this.make.graphics({}, false);
      // A brass stud: the same in both themes, so the texture needn't follow the theme.
      g.fillStyle(0x000000, 0.4).fillCircle(1, 2, 9);
      g.fillStyle(open ? (hover ? 0xffd77a : 0xd9a43c) : (hover ? 0xb0b6c8 : 0x7a8296), 1).fillCircle(0, 0, 8);
      g.fillStyle(0xffffff, open ? 0.35 : 0.2).fillCircle(-2.5, -2.5, 3);
      g.lineStyle(2, 0x1a1410, 1).strokeCircle(0, 0, 8);
      g.fillStyle(0x1a1410, 1).fillCircle(0, 0, 2.5);
      const img = bakeGraphics(this, g, bounds, key);
      img.destroy();
      return key;
    };
    const idle = look(false);
    const hovered = look(true);
    const pinImg = this.add.image(x + bounds.x, y + bounds.y, idle).setOrigin(0);
    pinImg.setDisplaySize(Math.ceil(bounds.w * UI_SCALE) / UI_SCALE, Math.ceil(bounds.h * UI_SCALE) / UI_SCALE);
    const draw = (hover: boolean) => {
      if (this.textures.exists(idle)) pinImg.setTexture(hover ? hovered : idle);
    };
    const [lx, ly, ox, oy] = p.label === 'left' ? [x - 12, y, 1, 0.5] : p.label === 'right' ? [x + 12, y, 0, 0.5] : p.label === 'below' ? [x, y + 12, 0.5, 0] : [x, y - 12, 0.5, 1];
    const label = text(this, lx, ly, p.name, {
      fontSize: '12px', color: open ? '#f4ecd8' : '#b8bccb', backgroundColor: '#14182acc', padding: { x: 5, y: 2 },
    }).setOrigin(ox, oy);
    // A zone, not an invisible circle: zones aren't drawn.
    const hit = this.add.zone(x, y, 28, 28).setInteractive({ hitArea: new Phaser.Geom.Circle(14, 14, 14), hitAreaCallback: Phaser.Geom.Circle.Contains, useHandCursor: true });
    for (const o of [hit, label.setInteractive({ useHandCursor: true })]) {
      o.on('pointerover', () => {
        draw(true);
        this.tip.setText(`${p.name}${open ? '' : ' (not open yet)'}: ${p.blurb}`);
      });
      o.on('pointerout', () => {
        draw(false);
        this.tip.setText(usingTouch() ? 'Tap a location.' : 'Click a location.');
      });
      o.on('pointerup', () => this.visit(p));
    }
  }

  private visit(p: Place): void {
    if (p.scene) this.scene.start(p.scene, p.data);
    else if (p.gate) this.depart();
    else toast(this, `${p.name} is not open yet.`, COLORS.dim);
  }

  /** At the city gate: set out, on the accepted quest or without one. */
  private depart(): void {
    const state = requireState();
    const block = departBlock(state);
    if (block) return toast(this, block, COLORS.bad);
    this.departDialog(lineupMembers(state));
  }

  /** Confirm setting out, showing the lineup the way Manage Party's slots do. */
  private departDialog(members: Character[]): void {
    const quest = requireState().quest;
    const SW = 76;
    const SH = 100;
    const GAP = 8;
    const W = Math.max(440, MAX_PARTY_SIZE * (SW + GAP) - GAP + 48);
    const H = 320;
    const X = WIDTH / 2 - W / 2;
    const Y = HEIGHT / 2 - H / 2;
    const layer = this.add.container(0, 0).setDepth(1000);
    layer.add(this.add.rectangle(0, 0, WIDTH, HEIGHT, COLORS.shade, COLORS.shadeAlpha + 0.1).setOrigin(0).setInteractive());
    layer.add(panel(this, X, Y, W, H));
    layer.add(text(this, WIDTH / 2, Y + 18, quest ? `Set Out: ${quest.title}?` : 'Set Out without a Quest?', { fontSize: '18px', color: COLORS.gold, align: 'center', wordWrap: { width: W - 40 } }).setOrigin(0.5, 0));
    const left = WIDTH / 2 - (MAX_PARTY_SIZE * (SW + GAP) - GAP) / 2;
    const top = Y + 60;
    for (let i = 0; i < MAX_PARTY_SIZE; i++) {
      const x = left + i * (SW + GAP);
      const c = members[i];
      layer.add(this.add.rectangle(x, top, SW, SH, c ? COLORS.panelLight : COLORS.panelDeep, c ? 0.7 : 0.6).setOrigin(0).setStrokeStyle(2, COLORS.border));
      layer.add(text(this, x + 4, top + 2, `${i + 1}`, { fontSize: '11px', color: c ? COLORS.gold : COLORS.dim }));
      if (!c) {
        layer.add(text(this, x + SW / 2, top + SH / 2, 'Empty', { fontSize: '11px', color: COLORS.dim }).setOrigin(0.5));
        continue;
      }
      layer.add(figure(this, x + SW / 2, top + SH - 28, 62, c.appearance, figureKit(c), { base: false }));
      layer.add(text(this, x + SW / 2, top + SH - 26, c.name, { fontSize: '11px', color: isInjured(c) ? COLORS.bad : COLORS.text, fixedWidth: SW - 4, align: 'center' }).setOrigin(0.5, 0));
      layer.add(text(this, x + SW / 2, top + SH - 13, `Lv ${c.level}`, { fontSize: '10px', color: COLORS.dim }).setOrigin(0.5, 0));
    }
    // Supplies for the road: what's packed against what the trip needs, the cargo it leaves room for, and the market.
    const state = requireState();
    const trip = tripSupplies(state, members);
    const have = packOf(state).supplies;
    const short = have < trip.needed;
    const need = quest ? `the trip needs about ${trip.needed} (${trip.nights} night${trip.nights === 1 ? '' : 's'} × ${trip.perNight})${short ? ' · some will go hungry' : ''}` : `a night camped takes ${trip.perNight}`;
    layer.add(text(this, X + 24, top + SH + 14, `Supplies: ${have} packed · ${need}\nCargo: ${cargoText(state)} · loot and prisoners need room too`, {
      fontSize: '12px', color: short ? COLORS.bad : COLORS.dim, wordWrap: { width: W - 200 },
    }));
    layer.add(button(this, X + W - 24 - 150, top + SH + 8, 150, 32, 'Buy Supplies', () => {
      suppliesDialog(this, 'Supplies at the City Gate', members, () => {
        layer.destroy();
        this.departDialog(members);
      });
    }, { fontSize: 13 }));
    layer.add(button(this, WIDTH / 2 - 170, Y + H - 64, 150, 44, 'Set Out', () => {
      layer.destroy();
      const r = setOut(requireState());
      if (!r.ok) return toast(this, r.reason, COLORS.bad);
      markDirty();
      this.scene.start('Region');
    }));
    layer.add(button(this, WIDTH / 2 + 20, Y + H - 64, 150, 44, 'Cancel', () => layer.destroy()));
  }
}
