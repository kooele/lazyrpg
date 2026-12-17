import Phaser from 'phaser';
import { gainFor, incomeFor } from '../game/campaign';
import { objectiveOf } from '../game/objective';
import { MAX_PARTY_SIZE, SKILLS } from '../data/content';
import { GUILD, type SponsorDef } from '../data/guild';
import { ENEMIES } from '../data/enemies';
import type { Character, FreeAdventurer, Quest, RivalParty } from '../data/types';
import { greedWord } from '../game/people';
import { debugMode } from '../game/debug';
import { claimBlock, claimCost, claimSpecialQuest, specialOffers } from '../game/guildMaster';
import { scoutDays, scoutFloor, stepsCost } from '../game/scouting';
import { showmatchCheck, showmatchFee, showmatchStake, wouldAccept } from '../game/showmatch';
import { SPONSORS, currentSponsor, endSponsorship, signBlock, signSponsor, sponsorPayout, sponsorTerms } from '../game/sponsors';
import { acceptQuest, buyGuildDrink, leaderAwayBlock, canTakeQuest, guildDrinkBlock, lineupMembers, recruitBlock, recruitPartyMember } from '../game/city';
import { wealthDemand, wealthWord } from '../game/wealth';
import { contractDemand, relationshipOf, partyMemberRequirement, partyMemberTerms, renownPremium, renownRequired, rosterFull, talentPriceFactor } from '../game/contracts';
import { SKULL_TIER, dangerRating, expectedEnemies, groupLabel, payRating } from '../game/board';
import { titleCase } from '../game/titleCase';
import { BODY_FONT_SCALE } from '../ui/theme';
import { adventurerCount, adventurerRank, leaderboard, nextRank, rankThreshold, refreshHall } from '../game/guild';
import { markDirty, requireState, session } from '../game/session';
import { PEOPLE_SORTS, QUEST_SORTS, nextSort, sortPeople, sortQuests, type PeopleSort, type QuestSort, type SortDir } from '../game/sorting';
import { cityHeader, rankBadge } from '../ui/hud';
import { ART_H, COLORS, HEIGHT, hex, MONSTER_W, ScrollList, Tooltip, WIDTH, bakeGraphics, button, confirmDialog, monsterKey, figure, fittedList, panel, setupCamera, sortBar, swiped, talentTag, text, usingTouch, toast, type ScrollItem, clearScene } from '../ui/widgets';
import { armorName, figureKit, weaponName } from '../game/gear';

type Tab = 'board' | 'master' | 'hall' | 'ranks' | 'sponsors' | 'news';
const CARD_H = 132;
const TABS: [Tab, string][] = [
  ['board', 'Quest Board'], ['master', 'Guild Master'], ['hall', 'Guild Hall'], ['ranks', 'Leaderboard'], ['sponsors', 'Sponsors'], ['news', 'Guild News'],
];

/**
 * The Adventurer Guild: quests, the guild master's special quests and custom recruits, recruiting, the party
 * leaderboard (and showmatches), sponsors and the guild's news.
 */
export class GuildScene extends Phaser.Scene {
  private tab: Tab = 'board';
  /** Quest board filter: every quest, or only the ones the party can take. */
  private allQuests = false;
  /** Quest board order (highest rank first by default). */
  private questSort: { key: QuestSort; dir: SortDir } = { key: 'rank', dir: 'desc' };
  /** Guild hall order (highest level first by default). */
  private hallSort: { key: PeopleSort; dir: SortDir } = { key: 'level', dir: 'desc' };
  /** Leaderboard: the rival party whose details are open (null: the board). */
  private rivalId: string | null = null;
  private tip!: Tooltip;

  constructor() {
    super('Guild');
  }

  init(data: { tab?: Tab }): void {
    if (data.tab) this.tab = data.tab;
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
    cityHeader(this, state, 'Adventurer Guild');
    TABS.forEach(([id, label], i) => button(this, 16 + i * 126, 74, 120, 34, label, () => {
      this.tab = id;
      this.rivalId = null;
      this.render();
    }, { selected: this.tab === id, fontSize: 14 }));
    button(this, WIDTH - 176, 74, 160, 34, `Back to ${GUILD.city}`, () => this.scene.start('City'), { fontSize: 14 });
    if (this.tab === 'board') this.board();
    else if (this.tab === 'master') this.master();
    else if (this.tab === 'hall') this.hall();
    else if (this.tab === 'ranks') this.ranks();
    else if (this.tab === 'sponsors') this.sponsors();
    else this.news();
  }

  // ---- quest board ------------------------------------------------------------------------------

  private board(): void {
    const state = requireState();
    const lineup = lineupMembers(state);
    const up = nextRank(state.rank);
    const status = state.quest
      ? `Accepted: ${state.quest.title}. Set out from the city screen.`
      : `Your party is ${state.rank} rank: it can take ${state.rank}-rank quests and below.${up ? ` ${up}-rank promotion quest at ${rankThreshold(up)} renown (you have ${Math.round(state.renown)}).` : ''}`;
    text(this, 20, 116, status, { fontSize: '14px', color: state.quest ? COLORS.gold : COLORS.text });
    text(this, 20, 136, `Lineup (${lineup.length}/${MAX_PARTY_SIZE}): ${lineup.map((c) => `${c.name} Lv${c.level}`).join(', ')}   (change it in Manage Party)`, {
      fontSize: '12px', color: COLORS.dim,
    });
    const all = state.guild.board;
    const mine = all.filter((q) => canTakeQuest(state, q));
    const quests = sortQuests(this.allQuests ? all : mine, this.questSort.key, this.questSort.dir);
    button(this, 16, 156, 200, 28, `Quests You Can Take (${mine.length})`, () => {
      this.allQuests = false;
      this.render();
    }, { selected: !this.allQuests, fontSize: 12 });
    button(this, 224, 156, 160, 28, `All Quests (${all.length})`, () => {
      this.allQuests = true;
      this.render();
    }, { selected: this.allQuests, fontSize: 12 });
    sortBar(this, 396, 157, QUEST_SORTS, this.questSort, (key) => {
      this.questSort = nextSort(this.questSort, key);
      this.render();
    }, { widths: { rank: 56, gold: 52, renown: 68, difficulty: 82, enemy: 92, type: 92 } });
    const list = new ScrollList(this, 16, 192, WIDTH - 32, HEIGHT - 208, 8, `quests/${this.allQuests}/${this.questSort.key}/${this.questSort.dir}`);
    const rows: ScrollItem[] = [];
    for (let i = 0; i < quests.length; i += 2) {
      const row = this.add.container(0, 0);
      quests.slice(i, i + 2).forEach((q, k) => row.add(this.questCard(q, k * 464, 0)));
      rows.push({ obj: row, height: CARD_H });
    }
    list.setItems(rows, 'keep');
    if (quests.length === 0) text(this, WIDTH / 2, 320, 'No quests you can take right now. Check back tomorrow.', { color: COLORS.dim }).setOrigin(0.5);
    if (state.quest) {
      button(this, WIDTH - 196, 112, 180, 36, 'Set Out Now', () => this.scene.start('City'), { fill: COLORS.fillDanger, fontSize: 14 });
    }
  }

  /**
   * One foe on a quest card: a small copy of the enemy type's battle art for monsters, or a drawn head badge
   * for foes that are people in battle (see humanBadge).
   */
  private foeIcon(box: Phaser.GameObjects.Container, g: Phaser.GameObjects.Graphics, cx: number, y: number, allowed: boolean, type: string): void {
    const kind = ENEMIES[type]?.art.kind ?? 'human';
    const key = monsterKey(type);
    if (kind !== 'human' && this.textures.exists(key)) {
      const h = 22; // small enough that big creatures (trolls, wyverns) stay clear of the title above
      const img = this.add.image(cx, y + 8, key).setOrigin(0.5, 76 / ART_H).setDisplaySize(MONSTER_W * (h / ART_H), h).setFlipX(true);
      if (!allowed) img.setTint(0x6d7286);
      box.add(img);
      return;
    }
    this.humanBadge(g, cx, y, type, allowed);
  }

  /** A head badge for foes drawn as people in battle: goblins, bandits, skeletons, orcs and the rest. */
  private humanBadge(g: Phaser.GameObjects.Graphics, cx: number, y: number, type: string, allowed: boolean): void {
    const c = (v: number) => (allowed ? v : 0x6d7286);
    const eyes = (col: number, dy = 0) => g.fillStyle(c(col), 1).fillCircle(cx - 2.3, y - 0.5 + dy, 1.2).fillCircle(cx + 2.3, y - 0.5 + dy, 1.2);
    switch (type) {
      case 'goblin': // green, long pointed ears
        g.fillStyle(c(0x6fae4a), 1).fillTriangle(cx - 5, y - 2, cx - 4, y + 1, cx - 11, y - 5).fillTriangle(cx + 5, y - 2, cx + 4, y + 1, cx + 11, y - 5);
        g.fillEllipse(cx, y, 11, 12);
        eyes(0xffe27a);
        g.fillStyle(0x181c2b, 1).fillRect(cx - 2.5, y + 3, 5, 1.2);
        break;
      case 'bandit': // hood and a red face mask
        g.fillStyle(c(0x5a4636), 1).fillTriangle(cx - 7, y + 7, cx + 7, y + 7, cx, y - 9);
        g.fillEllipse(cx, y + 1, 12, 13);
        g.fillStyle(c(0xd8a882), 1).fillEllipse(cx, y + 1, 8, 9);
        g.fillStyle(c(0x2a2a30), 1).fillRect(cx - 4, y - 1.5, 8, 2.5);
        g.fillStyle(c(0xb03a2e), 1).fillRect(cx - 4, y + 2, 8, 3.5);
        break;
      case 'skeleton': // greenish bone under a rusted helmet, with green eyes (unlike the danger skulls)
        g.fillStyle(c(0xbfc6a4), 1).fillEllipse(cx, y + 0.5, 10, 10);
        g.fillRect(cx - 2.8, y + 3.5, 5.6, 3.5);
        g.fillStyle(c(0x6a4a32), 1).fillEllipse(cx, y - 3.5, 13, 7).fillRect(cx - 7, y - 2.5, 14, 2);
        g.fillStyle(c(0x8a6a4a), 1).fillRect(cx - 0.8, y - 7, 1.6, 4);
        g.fillStyle(0x0e1018, 1).fillEllipse(cx - 2.2, y + 0.8, 3, 3).fillEllipse(cx + 2.2, y + 0.8, 3, 3);
        g.fillStyle(c(0x7dff8a), 1).fillCircle(cx - 2.2, y + 0.8, 0.9).fillCircle(cx + 2.2, y + 0.8, 0.9);
        g.fillStyle(0x0e1018, 1).fillRect(cx - 1.6, y + 5, 0.8, 2).fillRect(cx + 0.8, y + 5, 0.8, 2);
        break;
      case 'orc': // square green head, dark brow, tusks
        g.fillStyle(c(0x6f8a4a), 1).fillRoundedRect(cx - 6.5, y - 6, 13, 13, 4);
        g.fillStyle(c(0x3a3a2a), 1).fillRect(cx - 6.5, y - 6, 13, 3);
        eyes(0xff5a3a);
        g.fillStyle(c(0xf0ead0), 1).fillTriangle(cx - 4, y + 4, cx - 2.5, y + 4, cx - 3.2, y + 1).fillTriangle(cx + 2.5, y + 4, cx + 4, y + 4, cx + 3.2, y + 1);
        break;
      default: // any other people (hobgoblins, death knights): a dark hood with red eyes
        g.fillStyle(c(0x3a2f4a), 1).fillTriangle(cx - 7, y + 8, cx + 7, y + 8, cx, y - 9);
        g.fillEllipse(cx, y + 1, 12, 12);
        g.fillStyle(0x0a0a12, 1).fillEllipse(cx, y + 1.5, 8, 8);
        eyes(0xff4a3a, 1.5);
    }
  }

  /**
   * A quest's foes at a glance: an icon per enemy expected, cycling through its enemy types (left), and skulls for how
   * hard it is on one scale for the whole game (right): `danger` 0.5-5 as white skulls, 5.5-10 as red ones over them,
   * 10.5-15 as black ones over those (S rank), and past 15 the number in front.
   */
  private questIcons(x: number, y: number, enemies: number, danger: number, cardW: number, allowed: boolean, types: string[]): Phaser.GameObjects.Container {
    const box = this.add.container(0, 0);
    // Drawn off the display list, then baked into a texture once everything is drawn (see bakeGraphics).
    const g = this.make.graphics({}, false);
    // Up to MAX_ICONS icons fit before the skulls; a bigger group shows the rest as "+N".
    const MAX_ICONS = 14;
    const shown = Math.min(enemies, enemies > MAX_ICONS ? MAX_ICONS - 1 : MAX_ICONS);
    for (let i = 0; i < shown; i++) this.foeIcon(box, g, x + 9 + i * 16, y, allowed, types[i % types.length]);
    if (shown < enemies) box.add(text(this, x + 3 + shown * 16, y, `+${enemies - shown}`, { fontSize: '12px', color: allowed ? COLORS.text : COLORS.dim }).setOrigin(0, 0.5));
    // Skulls: white up to `danger` (in halves) for 0.5-5, then red laid over them for 5.5-10 and black over those
    // for 10.5-15 (rimmed, with glowing eyes); the rest dark.
    const fromX = cardW - 12 - SKULL_TIER * 18;
    const white = !allowed ? hex(COLORS.faint) : 0xf3ead2;
    const red = !allowed ? 0x7a6470 : 0xe0503c;
    const black = 0x0c0d12;
    const dark = COLORS.panelDeep;
    const skull = (cx: number, color: number, half: boolean) => {
      // A thin rim keeps bone-white skulls apart from a light card.
      g.lineStyle(1, COLORS.border, 0.8);
      if (half) g.beginPath().arc(cx, y - 1, 6.5, Math.PI / 2, (3 * Math.PI) / 2).strokePath();
      else g.strokeCircle(cx, y - 1, 6.5);
      if (half) {
        g.fillStyle(color, 1).slice(cx, y - 1, 6, Math.PI / 2, (3 * Math.PI) / 2).fillPath();
        g.fillRect(cx - 3.5, y + 2, 3.5, 5);
      } else {
        g.fillStyle(color, 1).fillCircle(cx, y - 1, 6);
        g.fillRect(cx - 3.5, y + 2, 7, 5);
      }
    };
    const T = SKULL_TIER;
    for (let i = 0; i < T; i++) {
      const cx = fromX + 8 + i * 18;
      const w = danger - i; // white: 1+ whole, 0.5 left half
      const r = danger - T - i; // red over it: 1+ whole, 0.5 left half
      const k = danger - 2 * T - i; // black over that
      skull(cx, w >= 1 ? white : dark, false);
      if (w === 0.5) skull(cx, white, true);
      if (r >= 1) skull(cx, red, false);
      else if (r === 0.5) skull(cx, red, true);
      if (k >= 0.5) {
        // A light rim so black reads on the dark card.
        g.lineStyle(1.5, red, 1);
        if (k >= 1) g.strokeCircle(cx, y - 1, 6.5);
        else g.beginPath().arc(cx, y - 1, 6.5, Math.PI / 2, (3 * Math.PI) / 2).strokePath();
        skull(cx, black, k < 1);
      }
      // Eyes: dark, glowing red in black skulls (a half black skull has one).
      g.fillStyle(k >= 0.5 ? red : 0x181c2b, 1).fillCircle(cx - 2.3, y - 1.5, 1.7);
      g.fillStyle(k >= 1 ? red : 0x181c2b, 1).fillCircle(cx + 2.3, y - 1.5, 1.7);
      g.fillStyle(0x181c2b, 1).fillRect(cx - 2, y + 4.5, 1, 2.5).fillRect(cx + 1, y + 4.5, 1, 2.5);
    }
    // Past the third tier: the number of skulls in front of them.
    if (danger > 3 * T) box.add(text(this, fromX - 2, y, `${String(Math.floor(danger))}${danger % 1 ? '½' : ''}`, { fontSize: '12px', color: allowed ? COLORS.bad : COLORS.dim }).setOrigin(1, 0.5));
    // Badges reach from x - 3 (goblin ears) to the last skull at cardW - 16, and y - 9 to y + 8.
    box.addAt(bakeGraphics(this, g, { x: x - 4, y: y - 11, w: cardW - x + 4, h: 22 }), 0);
    return box;
  }

  /** A quest on the board, or (special) one the guild master offers, claimed for renown. */
  private questCard(q: Quest, x: number, y: number, special = false): Phaser.GameObjects.Container {
    const state = requireState();
    const allowed = special ? !claimBlock(state, q.id) || !!state.quest : canTakeQuest(state, q);
    const W = 452;
    const c = this.add.container(x, y);
    c.add(panel(this, 0, 0, W, CARD_H, allowed ? COLORS.panel : COLORS.panelLocked));
    if (q.promotion) c.add(this.add.rectangle(0, 0, W, CARD_H).setOrigin(0).setStrokeStyle(2, COLORS.accent));
    c.add(rankBadge(this, 10, 10, q.rank, 26));
    // The quest's type, top right; its tooltip has the full notice.
    const obj = objectiveOf(q);
    const tag = text(this, W - 10, 12, `${obj.name} ⓘ`, { fontSize: '12px', color: allowed ? COLORS.gold : COLORS.dim }).setOrigin(1, 0).setInteractive();
    const notice = `${q.title}\n\n${q.description}\n\n${obj.name}: ${obj.goal(q)}\n\nBelow ${Math.round(GUILD.questTypes.failBelow * 100)}% of the reward, the quest fails.`;
    tag.on('pointerover', () => this.tip.show(notice));
    tag.on('pointerout', () => this.tip.hide());
    c.add(tag);
    // The title on one line: smaller, then cut short (the tooltip has it whole) when it doesn't fit.
    const room = W - 44 - tag.width - 18;
    const title = text(this, 44, 11, q.title, { fontSize: '16px', color: allowed ? COLORS.text : COLORS.dim });
    if (title.width > room) title.setFontSize(`${Math.round(14 * BODY_FONT_SCALE)}px`).setY(13);
    if (title.width > room) {
      let t = q.title;
      while (t.length > 4 && title.width > room) title.setText(`${(t = t.slice(0, -1)).trimEnd()}…`);
      title.setInteractive().on('pointerover', () => this.tip.show(notice)).on('pointerout', () => this.tip.hide());
    }
    c.add(title);
    // The foes at a glance: an icon per enemy expected, and skulls (white, then red, then black) for how hard the quest is.
    const enemies = expectedEnemies(q);
    const danger = dangerRating(q);
    c.add(this.questIcons(44, 40, enemies, danger, W, allowed, q.foes?.length ? q.foes : ['bandit']));
    // Two short lines: who they'll meet, and how long it takes and stays up.
    const ink = allowed ? COLORS.text : COLORS.dim;
    const group = titleCase(groupLabel(q));
    const foes = (q.foes ?? []).map((t) => `${ENEMIES[t]?.name.replace(/f$/, 've') ?? t}s`);
    c.add(fittedList(this, 10, 56, foes, 1, { fontSize: '12px', color: ink, wordWrap: { width: W - 20 } },
      (shown, hidden) => `Foes: ${shown.join(', ')}${hidden ? ` +${hidden} More` : ''} · Lv ${q.stage}${group ? ` · ${group}` : ''}`,
      'Foes: Unknown'));
    const left = q.expires - state.day;
    const expiry = q.promotion ? 'Open' : left <= 0 ? 'Today' : `${left} Day${left === 1 ? '' : 's'}`;
    c.add(text(this, 10, 74, `Journey: ${q.days ? `${q.days} Day${q.days === 1 ? '' : 's'}` : 'In the City'} · Expiry: ${expiry}`, { fontSize: '12px', color: COLORS.dim }));
    c.add(text(this, 10, 98, `${incomeFor(state, q.reward)} Gold`, { fontSize: '17px', color: COLORS.gold }));
    const pay = payRating(q);
    if (pay !== 'fair') c.add(text(this, 100, 104, pay === 'generous' ? 'Generous Pay' : 'Poor Pay', { fontSize: '12px', color: pay === 'generous' ? COLORS.good : COLORS.bad }));
    c.add(text(this, 196, 104, `Renown +${gainFor(state, q.renown)}`, { fontSize: '12px', color: COLORS.dim }));
    if (special) {
      const cost = claimCost(q);
      const block = claimBlock(state, q.id);
      c.add(button(this, W - 160, 92, 150, 32, block && !state.quest ? (state.renown < cost ? `Needs ${cost} Renown` : `Requires ${q.rank} Rank`) : `Claim: ${cost} Renown`, () => {
        this.tip.hide();
        const err = claimSpecialQuest(state, q.id);
        if (err) return toast(this, err, COLORS.bad);
        markDirty();
        this.render();
        toast(this, `The guild master gave you "${q.title}". Set out from the city screen when ready.`);
      }, {
        enabled: !block, fontSize: 13,
        onHover: () => this.tip.show(`Claim This Quest\nThe guild master hands it to your party for ${cost} renown, paid now.${block ? `\n${block}` : ''}`),
        onOut: () => this.tip.hide(),
      }));
      return c;
    }
    if (!allowed) {
      c.add(text(this, W - 10, 104, q.promotion ? `Needs ${rankThreshold(q.rank)} Renown` : `Requires ${q.rank} Rank`, { fontSize: '12px', color: COLORS.bad }).setOrigin(1, 0));
      return c;
    }
    c.add(button(this, W - 122, 92, 112, 32, 'Accept', () => {
      const err = acceptQuest(state, q.id);
      if (err) return toast(this, err, COLORS.bad);
      markDirty();
      this.render();
      toast(this, `Accepted "${q.title}". Set out from the city screen when ready.`);
    }, { enabled: !state.quest, fontSize: 14 }));
    return c;
  }

  // ---- guild master: special quests and custom recruits ----------------------------------------------

  private master(): void {
    const state = requireState();
    const G = GUILD.guildMaster;
    text(this, 20, 116, `The guild master hands the most prized jobs (Bounty Hunts and Treasure Hunts) to parties in person, for renown: they never reach the board. A new one every ${G.newEveryDays} days, each on offer for ${G.staysDays} days.`, {
      fontSize: '13px', wordWrap: { width: WIDTH - 40 },
    });
    text(this, 20, 156, 'Special Quests', { fontSize: '16px', color: COLORS.gold });
    const offers = specialOffers(state);
    offers.slice(0, 2).forEach((q, i) => this.questCard(q, 16 + i * 464, 180, true));
    if (!offers.length) text(this, WIDTH / 2, 240, `No special quests on offer. The guild master has a new one every ${G.newEveryDays} days.`, { color: COLORS.dim, fontSize: '14px' }).setOrigin(0.5);
    if (state.quest) text(this, WIDTH - 20, 158, `Accepted: ${state.quest.title}`, { fontSize: '12px', color: COLORS.gold }).setOrigin(1, 0);
    this.recruitPanel(16, 324, WIDTH - 32, HEIGHT - 340);
  }

  /** Custom recruits: what the guild asks, the search under way, and a button to design one. */
  private recruitPanel(x: number, y: number, w: number, h: number): void {
    const state = requireState();
    panel(this, x, y, w, h);
    text(this, x + 14, y + 10, 'Custom Recruit', { fontSize: '18px', color: COLORS.gold });
    text(this, x + 14, y + 40, `Tell the guild master who you're looking for, and the guild will find them: a level-1 adventurer of your own design (name, look, starting gear, skills and talents) who joins your party as a Party Member. Every talent starts at ${scoutFloor()}; each step up costs more renown than the last, and the search takes longer the more you spend. One search at a time.`, {
      fontSize: '13px', wordWrap: { width: 560 }, lineSpacing: 2,
    });
    // What a few designs cost.
    const tx = x + w - 300;
    text(this, tx, y + 12, 'Talents and Cost', { fontSize: '13px', color: COLORS.dim });
    const steps = [0, 4, 8, 12, 16, 24];
    steps.forEach((n, i) => {
      const grades = 'SSSSSS'.slice(0, Math.floor(n / 4)).padEnd(6, scoutFloor());
      const cost = stepsCost(n);
      const days = scoutDays(cost);
      text(this, tx, y + 34 + i * 20, `${grades}: ${cost ? `${cost} Renown` : 'Free'} · ${days} Day${days === 1 ? '' : 's'}`, { fontSize: '13px', color: state.renown >= cost ? COLORS.text : COLORS.dim });
    });
    const s = state.scouting;
    const by = y + h - 58;
    if (s) {
      const found = state.day >= s.readyDay;
      figure(this, x + 340, by + 50, 56, s.character.appearance, figureKit(s.character), { base: false });
      text(this, x + 372, by + 4, s.character.name, { fontSize: '15px' });
      talentTag(this, x + 372, by + 26, s.character, { fontSize: 11, overall: false, sep: '  ' });
      text(this, x + 14, y + 152, found
        ? `The guild found ${s.character.name}, but your party is full (${GUILD.maxRoster}): they wait at the guild until there's room.`
        : `The guild is looking for ${s.character.name} (${s.cost ? `${s.cost} renown` : 'free'}): expected on Day ${s.readyDay}.`, { fontSize: '13px', color: COLORS.gold, wordWrap: { width: 560 } });
    }
    const away = leaderAwayBlock(state);
    const label = s ? 'Search Under Way' : away ? 'Leader Is Out on the Road' : 'Commission a Search';
    button(this, x + 14, by, 300, 44, label, () => this.scene.start('CharacterCreator', { mode: 'scout' }), {
      enabled: !s && !away, fill: COLORS.fillGo, fontSize: 15,
      onHover: () => this.tip.show(`Design a Custom Recruit\nPick their name, look, starting gear, skills and talents; the cost and the days to find them show as you go.${away ? `\n${away}` : ''}`),
      onOut: () => this.tip.hide(),
    });
  }

  // ---- sponsors ----------------------------------------------------------------------------------------

  private sponsors(): void {
    const state = requireState();
    const SP = GUILD.sponsors;
    text(this, 20, 116, `Wealthy patrons pay parties they think well of, each on their own terms, and more the higher your rank. A patron offers once your renown reaches what they ask, and withdraws if it falls below. One sponsor at a time; after ending a sponsorship, no one signs for ${SP.cooldownDays} days.`, {
      fontSize: '13px', wordWrap: { width: WIDTH - 40 },
    });
    // The party's sponsor.
    const now = currentSponsor(state);
    panel(this, 16, 160, WIDTH - 32, 64);
    if (now && state.sponsor) {
      text(this, 30, 168, `Your Sponsor: ${now.name}, ${now.title}`, { fontSize: '15px', color: COLORS.gold });
      text(this, 30, 192, `${sponsorTerms(now, sponsorPayout(state, now))} Since Day ${state.sponsor.since}: ${state.sponsor.paid} gold so far.`, { fontSize: '12px', color: COLORS.dim, wordWrap: { width: WIDTH - 260 } });
      button(this, WIDTH - 210, 174, 180, 36, 'End Sponsorship', () => {
        confirmDialog(this, `End ${now.name}'s sponsorship?\nNo sponsor will sign for ${SP.cooldownDays} days.`, () => {
          const err = endSponsorship(state);
          if (err) return toast(this, err, COLORS.bad);
          markDirty();
          this.render();
        }, 'End It');
      }, { fontSize: 13, fill: COLORS.fillDanger });
    } else {
      text(this, 30, 168, 'Your Sponsor: None', { fontSize: '15px', color: COLORS.dim });
      const free = state.sponsorFreeDay ?? 0;
      text(this, 30, 192, free > state.day ? `You ended a sponsorship: no one signs before Day ${free}.` : 'Sign with any patron whose renown you meet.', { fontSize: '12px', color: COLORS.dim });
    }
    const list = new ScrollList(this, 16, 232, WIDTH - 32, HEIGHT - 248, 6, 'sponsors');
    list.setItems(SPONSORS.map((d) => this.sponsorRow(d)), 'keep');
  }

  private sponsorRow(d: SponsorDef): ScrollItem {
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
    row.add(text(this, 600, 10, `Needs ${d.minRenown} Renown`, { fontSize: '12px', color: met ? COLORS.good : COLORS.bad }));
    const block = signBlock(state, d.id);
    const free = state.sponsorFreeDay ?? 0;
    const label = mine ? 'Your Sponsor' : !met ? 'Not Enough Renown' : currentSponsor(state) ? 'One Sponsor at a Time' : free > state.day ? `Signs from Day ${free}` : 'Sign';
    row.add(button(this, W - 210, 15, 198, 36, label, () => {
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
    return { obj: row, height: 66 };
  }

  // ---- guild hall: contracts -----------------------------------------------------------------------

  private hall(): void {
    const state = requireState();
    // Cost: what they're worth a week on the shortest term (before any renown premium).
    const worth = (a: FreeAdventurer) => contractDemand(a.character.level, a.greed, GUILD.contract.terms[0], 0, talentPriceFactor(a.character), 0, wealthDemand(a.character));
    const pool = sortPeople(state.guild.pool, (a) => a.character, worth, this.hallSort.key, this.hallSort.dir);
    text(this, 20, 118, `Free adventurers in the hall: ${pool.length}.  Negotiate a contract to sign one to your party.`, {
      fontSize: '13px', wordWrap: { width: 920 },
    });
    text(this, 20, 138, `Your Party: ${state.party.length}/${GUILD.maxRoster} Members · ${state.gold} Gold`, { fontSize: '12px', color: COLORS.dim });
    if (debugMode()) button(this, WIDTH - 16 - 318 - 130, 134, 120, 22, 'Refresh Hall', () => {
      refreshHall(state, Math.random);
      markDirty();
      this.render();
    }, { fontSize: 11 });
    sortBar(this, WIDTH - 16 - 318, 134, PEOPLE_SORTS, this.hallSort, (key) => {
      this.hallSort = nextSort(this.hallSort, key);
      this.render();
    }, { h: 22, fontSize: 11, widths: { level: 66, talent: 68, name: 60, cost: 56 } });
    panel(this, 16, 160, WIDTH - 32, HEIGHT - 176);
    const list = new ScrollList(this, 24, 168, WIDTH - 46, HEIGHT - 192, 4, `hall/${this.hallSort.key}/${this.hallSort.dir}`);
    list.setItems(pool.map((a) => this.hallRow(a)), 'keep');
    if (pool.length === 0) text(this, WIDTH / 2, 300, 'Nobody is looking for work today. Come back tomorrow.', { color: COLORS.dim }).setOrigin(0.5);
  }

  private hallRow(a: FreeAdventurer): ScrollItem {
    const state = requireState();
    const c = a.character;
    const row = this.add.container(0, 0);
    row.add(this.add.rectangle(0, 0, WIDTH - 54, 84, COLORS.panelLight, 0.5).setOrigin(0));
    row.add(figure(this, 30, 72, 64, c.appearance, figureKit(c), { base: false }));
    const name = text(this, 64, 6, `${c.name}`, { fontSize: '17px' });
    row.add(name);
    // Talent: a talented adventurer asks more.
    row.add(talentTag(this, 64 + name.width + 12, 10, c, { fontSize: 12, detail: false }));
    row.add(text(this, 64, 28, `Level ${c.level} (${adventurerRank(c.level)}-rank) · ${weaponName(c)}`, { fontSize: '13px', color: COLORS.gold }));
    row.add(talentTag(this, 64, 47, c, { fontSize: 11, overall: false, sep: '   ' }));
    row.add(fittedList(this, 64, 64, c.skillIds.map((s) => SKILLS[s].name), 1, { fontSize: '12px', color: COLORS.dim, wordWrap: { width: 316 } }, undefined, 'No Tree Skills Yet'));
    row.add(text(this, 392, 8, 'Contract', { fontSize: '12px', color: COLORS.dim }));
    row.add(text(this, 668, 8, `Wealth: ${wealthWord(c)}`, { fontSize: '12px', color: COLORS.dim }));
    // Their relationship with the party, a drink to raise it, and whether they'd join as a Party Member.
    const rel = relationshipOf(c);
    row.add(text(this, 668, 26, `Relationship ${Math.round(rel)}/100`, { fontSize: '12px', color: rel > 0 ? COLORS.text : COLORS.dim }));
    row.add(this.drinkButton(c, 790, 24, 98, 20));
    if (rel > 0) {
      const block = recruitBlock(state, c.id);
      const need = partyMemberRequirement(c.level, a.greed, state.renown);
      row.add(button(this, 668, 46, 220, 30, block ? (leaderAwayBlock(state) ? 'Leader Is Out on the Road' : `Party Member: Needs ${need > 100 ? 'More Renown' : Math.ceil(need)}`) : 'Recruit as Party Member', () => {
        const t = partyMemberTerms(c.level, talentPriceFactor(c));
        confirmDialog(this, `Recruit ${c.name} as a Party Member, for good?\nThey'll take ${t.basePay} gold a week and ${t.lootPct}% of rewards, adjusted as they level.\nFiring a Party Member costs ${Math.round(GUILD.partyMember.fireRenownShare * 100)}% of your renown.`, () => {
          const err = recruitPartyMember(state, c.id);
          if (err) return toast(this, err, COLORS.bad);
          markDirty();
          this.render();
          toast(this, `${c.name} joined as a Party Member.`);
        }, 'Recruit');
      }, { fontSize: 11, enabled: !block }));
    }
    const sulking = a.refusedUntil > state.day;
    const premium = renownPremium(c.level, state.renown);
    const label = premium === null ? `Needs ${renownRequired(c.level)} Renown` : sulking ? `Won't Talk Until Day ${a.refusedUntil}` : 'Negotiate a Contract';
    row.add(button(this, 392, 28, 248, 32, label, () => {
      const away = leaderAwayBlock(state);
      if (away) return toast(this, away, COLORS.bad);
      if (rosterFull(state)) return toast(this, `Your party is full (${GUILD.maxRoster}).`, COLORS.bad);
      this.scene.start('Negotiate', { mode: 'hire', id: c.id });
    }, { fontSize: 12, enabled: !sulking && premium !== null && !leaderAwayBlock(state) }));
    if (premium) row.add(text(this, 392, 64, `Asks +${Math.round(premium * 100)}% (low renown for them)`, { fontSize: '11px', color: COLORS.dim }));
    return { obj: row, height: 84 };
  }

  // ---- leaderboard ----------------------------------------------------------------------------------

  private ranks(): void {
    const state = requireState();
    const open = this.rivalId ? state.guild.rivals.find((p) => p.id === this.rivalId) : null;
    if (open) return this.rivalDetails(open);
    this.rivalId = null;
    const board = leaderboard(state);
    const counts = { S: 0, A: 0, B: 0, C: 0, D: 0 };
    for (const e of board) counts[e.rank] += 1;
    text(this, 20, 118, `${usingTouch() ? 'Tap' : 'Click'} a party for its details. ${board.length} parties · ${adventurerCount(state)} active adventurers · S ${counts.S}, A ${counts.A}, B ${counts.B}, C ${counts.C}, D ${counts.D}. Rank up at C ${GUILD.ranks.renown.C} / B ${GUILD.ranks.renown.B} / A ${GUILD.ranks.renown.A} / S ${GUILD.ranks.renown.S} renown + a promotion quest.`, {
      fontSize: '13px', wordWrap: { width: 920 },
    });
    panel(this, 16, 144, WIDTH - 32, HEIGHT - 160);
    const cols = [[30, '#'], [64, 'Rank'], [110, 'Party'], [370, 'Renown'], [450, 'Members'], [530, 'Avg Lv'], [600, 'W / L'], [680, 'Latest']] as const;
    for (const [x, h] of cols) text(this, x, 152, h, { fontSize: '12px', color: COLORS.dim });
    text(this, WIDTH - 40, 152, '⚔ Would Accept a Showmatch', { fontSize: '12px', color: COLORS.gold }).setOrigin(1, 0);
    const list = new ScrollList(this, 24, 174, WIDTH - 46, HEIGHT - 196, 2, 'leaderboard');
    list.setItems(board.map((e, i) => {
      const row = this.add.container(0, 0);
      const color = e.isPlayer ? COLORS.gold : COLORS.text;
      if (e.isPlayer) row.add(this.add.rectangle(0, 0, WIDTH - 54, 24, COLORS.selected, 0.6).setOrigin(0));
      else {
        const hit = this.add.rectangle(0, 0, WIDTH - 54, 24, 0xffffff, 0).setOrigin(0).setInteractive({ useHandCursor: true });
        hit.on('pointerover', () => hit.setFillStyle(COLORS.hover, 0.5));
        hit.on('pointerout', () => hit.setFillStyle(COLORS.hover, 0));
        hit.on('pointerup', (p: Phaser.Input.Pointer) => {
          if (swiped(p)) return;
          this.rivalId = e.id;
          this.render();
        });
        row.add(hit);
      }
      row.add(text(this, 6, 4, String(i + 1), { fontSize: '14px', color }));
      row.add(rankBadge(this, 46, 1, e.rank, 22));
      const name = text(this, 86, 4, e.isPlayer ? `${e.name} (you)` : e.name, { fontSize: '14px', color });
      row.add(name);
      if (!e.isPlayer && wouldAccept(state, e.id)) row.add(text(this, 86 + name.width + 6, 4, '⚔', { fontSize: '13px', color: COLORS.gold }));
      row.add(text(this, 346, 4, String(Math.round(e.renown)), { fontSize: '14px', color }));
      row.add(text(this, 426, 4, String(e.members), { fontSize: '14px', color }));
      row.add(text(this, 506, 4, e.avgLevel.toFixed(1), { fontSize: '14px', color }));
      row.add(text(this, 576, 4, `${e.wins} / ${e.losses}`, { fontSize: '14px', color }));
      row.add(text(this, 656, 5, e.last, { fontSize: '12px', color: COLORS.dim }));
      return { obj: row, height: 24 };
    }), 'top');
  }

  /** A button to buy an adventurer at the guild a drink (guildDrink: relationship for a little gold, once a day each). */
  private drinkButton(c: Character, x: number, y: number, w: number, h: number): Phaser.GameObjects.Container {
    const state = requireState();
    const D = GUILD.guildDrink;
    const block = guildDrinkBlock(state, c.id);
    const had = c.drinkDay === state.day;
    return button(this, x, y, w, h, had ? 'Had a Drink' : `Drink: ${D.price}g`, () => {
      const err = buyGuildDrink(state, c.id);
      if (err) return toast(this, err, COLORS.bad);
      markDirty();
      this.render();
      toast(this, `You buy ${c.name} a drink. Relationship +${D.relationship}.`);
    }, { fontSize: 11, enabled: !block, onHover: () => this.tip.show(`Buy ${c.name} a Drink\n${D.price} gold for +${D.relationship} relationship with your party, once a day.${block && !had ? `\n${block}` : ''}`), onOut: () => this.tip.hide() });
  }

  /** A rival party's details: its record and its members, with their relationship with your party. */
  private rivalDetails(p: RivalParty): void {
    const state = requireState();
    const place = leaderboard(state).findIndex((e) => e.id === p.id) + 1;
    button(this, 16, 116, 190, 30, '← Back to Leaderboard', () => {
      this.rivalId = null;
      this.render();
    }, { fontSize: 13 });
    panel(this, 16, 152, WIDTH - 32, HEIGHT - 168);
    rankBadge(this, 30, 164, p.rank, 34);
    text(this, 76, 162, p.name, { fontSize: '22px' });
    text(this, 76, 192, `#${place} on the Leaderboard · ${p.rank}-Rank · Renown ${Math.round(p.renown)} · Founded Day ${Math.max(1, p.founded)} · Wins ${p.wins} / Losses ${p.losses}`, { fontSize: '13px', color: COLORS.dim });
    if (p.last) text(this, 76, 212, `Latest: ${p.last}`, { fontSize: '13px', color: COLORS.dim });
    this.showmatchButton(p, WIDTH - 28 - 250, 160, 250);
    const cols = [[58, 'Member'], [260, 'Level'], [330, 'Rank'], [400, 'Gear and Wealth'], [710, 'Personality'], [840, 'Relationship']] as const;
    for (const [x, h] of cols) text(this, x, 244, h, { fontSize: '12px', color: COLORS.dim });
    const list = new ScrollList(this, 24, 266, WIDTH - 46, HEIGHT - 290, 2, `party/${p.name}`);
    list.setItems([...p.members].sort((a, b) => b.character.level - a.character.level || a.character.name.localeCompare(b.character.name)).map((m) => {
      const row = this.add.container(0, 0);
      const c = m.character;
      const rel = relationshipOf(c);
      row.add(figure(this, 14, 40, 36, c.appearance, figureKit(c), { base: false }));
      row.add(text(this, 34, 4, c.name, { fontSize: '14px' }));
      row.add(talentTag(this, 34, 24, c, { fontSize: 11, detail: false }));
      row.add(text(this, 236, 4, String(c.level), { fontSize: '14px' }));
      row.add(text(this, 306, 4, adventurerRank(c.level), { fontSize: '14px', color: COLORS.gold }));
      row.add(text(this, 376, 4, weaponName(c), { fontSize: '13px' }));
      row.add(text(this, 376, 24, `${armorName(c)} · ${wealthWord(c)}`, { fontSize: '11px', color: COLORS.dim }));
      row.add(text(this, 686, 4, greedWord(m.greed), { fontSize: '14px', color: COLORS.dim }));
      row.add(this.drinkButton(c, 816, 22, 84, 18));
      row.add(text(this, 816, 4, rel > 0 ? `${Math.round(rel)}/100` : 'None', { fontSize: '14px', color: rel > 0 ? COLORS.text : COLORS.dim }));
      return { obj: row, height: 44 };
    }), 'top');
  }

  /** Challenge a rival to a showmatch: the fee and the stakes, or why they won't accept now. */
  private showmatchButton(p: RivalParty, x: number, y: number, w: number): void {
    const state = requireState();
    const S = GUILD.showmatch;
    const check = showmatchCheck(state, p.id);
    const fee = showmatchFee(state);
    const win = gainFor(state, showmatchStake(p.renown));
    const lose = showmatchStake(Math.max(0, state.renown - fee));
    const fighters = Math.min(S.fighters, p.members.length);
    button(this, x, y, w, 36, check ? check.short : `Showmatch: ${fee} Renown`, () => {
      this.tip.hide();
      confirmDialog(this, `Challenge ${p.name} to a showmatch?\nIt costs ${fee} renown. Win and you take ${win} of theirs; lose and they take ${lose} of yours.`, () => {
        this.scene.start('Battle', { showmatch: p.id });
      }, 'Fight');
    }, {
      enabled: !check, fontSize: 13, fill: COLORS.fillDanger,
      onHover: () => this.tip.show(`Showmatch\nYour lineup against ${p.name}'s best ${fighters} on a small field. Costs ${fee} renown. The winner takes ${Math.round(S.stakeShare * 100)}% of the loser's renown: +${win} if you win, -${lose} if you lose. Injuries are half a quest's. It takes the day, like a quest.${check ? `\n${check.why}` : ''}`),
      onOut: () => this.tip.hide(),
    });
  }

  // ---- news -------------------------------------------------------------------------------------------

  private news(): void {
    const state = requireState();
    text(this, 20, 118, 'Comings and goings at the guild: quests, losses, new parties and new arrivals.', { fontSize: '13px' });
    panel(this, 16, 144, WIDTH - 32, HEIGHT - 160);
    const list = new ScrollList(this, 26, 152, WIDTH - 50, HEIGHT - 176, 6);
    const items = [...state.guild.news].reverse().map((n) => {
      const t = text(this, 0, 0, `Day ${n.day}: ${n.text}`, { fontSize: '13px', wordWrap: { width: WIDTH - 70 } });
      return { obj: this.add.container(0, 0, [t]), height: t.height };
    });
    list.setItems(items, 'top');
    if (items.length === 0) text(this, WIDTH / 2, 300, 'Nothing yet. End the day or go on a quest and see what happens.', { color: COLORS.dim }).setOrigin(0.5);
  }
}
