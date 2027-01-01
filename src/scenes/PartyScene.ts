import Phaser from 'phaser';
import { gainFor, incomeFor } from '../game/campaign';
import { penLine, statText } from '../game/battle';
import { MAX_PARTY_SIZE, SKILLS, xpToNext } from '../data/content';
import { FOOD_TIERS, GUILD, INN_TIERS, LODGING_QUALITY, RINGS, SCHEDULES, foodOfQuality, foodQuality, isResidence, type Activity, type Schedule, type CityLodging, type FoodTier, minorQuestsPay, trainingXp } from '../data/guild';
import { TRAITS } from '../data/traits';
import type { Character, GameState } from '../data/types';
import { bodyPoints, deriveStats, freePoints, skillPoints } from '../game/character';
import { benchMember, buyGuildDrink, failedQuestRelationship, firePartyMember, fireRenown, guildDrinkBlock, leaderAwayBlock, noteReveals, promoteBlock, promoteToPartyMember, quitRenown, lineupMembers, lodgingPrice, marketBuyPrice, moveMember, releaseContractMember, residents, sellSlave, setLineupSlot, setLodging, worksToday } from '../game/city';
import {
  ACTIVITY_INFO, QUALITY_TEXT, activityMorale, activityOf, autoActivity, campCook, campMorale, canDoActivity, innMorale, lodgingOf, lodgingMorale, combatPenalty, expectedQuality, foodOf, foodMorale, healthOf, injuryPenalty, isInjured, moraleGainOf, moraleOf, moralePenalty,
  isWork, obedientEnoughToWork, obediencePenalty, scheduledMembers, scheduleOf, traitFactor,
} from '../game/condition';
import { canFight, relationshipOf, isPartyMember, partyMemberRequirement, partyMemberTerms, talentPriceFactor, daysLeft, obedienceAfterDay, isContractMember, isHoused, isSlave, proratedWages, releaseCost, slavePrice, slaveTax, slaveValue } from '../game/contracts';
import { adventurerRank } from '../game/guild';
import { markDirty, requireState, session } from '../game/session';
import { isAway } from '../game/inventory';
import { packOf } from '../game/cargo';
import { nightlySupplies, supplyNeed } from '../game/supplies';
import { travellers } from '../game/travel';
import { MEMBER_LABEL, memberColor, cityHeader, memberKind, memberStatus } from '../ui/hud';
import { COLORS, HEIGHT, ScrollList, Tooltip, WIDTH, button, confirmDialog, figure, panel, setupCamera, talentTag, text, toast, traitTag, clearScene } from '../ui/widgets';
import { asKnown, traitMult, traitsWith } from '../game/traits';
import { armorName, figureKit, gearName, gearSkills, weaponName } from '../game/gear';
import { hasWealth, nextUpgrade, onOrder, pendingUpgrade, wealthWord } from '../game/wealth';
import { orderEtas } from '../game/smithy';

const ROW_H = 58;
const ROW_GAP = 4;
/** The lineup slots along the top of the roster panel (not while the party is out on the road). */
const SLOT_X = 24;
const SLOT_Y = 104;
const SLOT_W = 60;
const SLOT_H = 78;
const SLOT_GAP = 3.5;
const SLOTS_BOTTOM = SLOT_Y + SLOT_H + 26;

/** Whose side of the party is shown while it's out on the road: the travellers', or those in the city. */
type Side = 'road' | 'city';

/**
 * Manage Party: everyone in the party, the lineup for the next quest, loadouts and contracts. While the party is out on
 * the road it's two separate screens: the travellers (the essences they use come from what the party carries; what a
 * night out there does to them), and those in the city (the stash; their schedules, food and lodging). The button at the
 * top right switches between them.
 */
export class PartyScene extends Phaser.Scene {
  private selected = '';
  /** The side to show (only while the party is out on the road). */
  private side: Side = 'city';
  /** Where the roster starts: under the lineup slots, when they're shown. */
  private listY = SLOTS_BOTTOM;
  private tip!: Tooltip;
  /** A roster row is being dragged (so letting go doesn't also select it). */
  private dragging = false;
  private slotFrames: Phaser.GameObjects.Rectangle[] = [];

  constructor() {
    super('Party');
  }

  /** `side`: whose side to open on; missing, the selected member's, or else the screen it's opened from. */
  init(data: { selected?: string; side?: Side }): void {
    if (data.selected) this.selected = data.selected;
    const state = session.state;
    const picked = data.selected ? state?.party.find((c) => c.id === data.selected) : undefined;
    this.side = data.side ?? (state && picked ? (isAway(state, picked) ? 'road' : 'city') : session.cityView ? 'city' : 'road');
  }

  /** The travellers are shown, not those in the city. */
  private get road(): boolean {
    return !!requireState().travel && this.side === 'road';
  }

  /** The members on the side shown: everyone while the party is in the city. */
  private shown(): Character[] {
    const state = requireState();
    return this.road ? travellers(state) : state.party.filter((c) => !isAway(state, c));
  }

  create(): void {
    if (!session.state) {
      this.scene.start('MainMenu');
      return;
    }
    setupCamera(this);
    // A click that wanders a little still selects; past this, it drags the row.
    this.input.dragDistanceThreshold = 8;
    this.input.keyboard?.on('keydown-ESC', () => this.back());
    this.render();
  }

  /** The lineup slot under a point, or -1. */
  private slotAt(x: number, y: number): number {
    if (requireState().travel || y < SLOT_Y - 6 || y > SLOT_Y + SLOT_H + 6) return -1;
    const i = Math.floor((x - SLOT_X + SLOT_GAP / 2) / (SLOT_W + SLOT_GAP));
    return i >= 0 && i < MAX_PARTY_SIZE ? i : -1;
  }

  /** Highlight the lineup slot a dragged member would land in (-1: none). */
  private hoverSlot(i: number): void {
    this.slotFrames.forEach((f, j) => f.setStrokeStyle(2, j === i ? COLORS.accent : COLORS.border));
  }

  /**
   * Drag a roster row: drop it on a lineup slot at the top to put that member in the lineup there, or move it up
   * or down the list to reorder the roster (a gold line shows where it will land).
   */
  private dragRow(list: ScrollList, row: Phaser.GameObjects.Container, handle: Phaser.GameObjects.Rectangle, id: string): void {
    const step = ROW_H + ROW_GAP;
    let startY = 0;
    let grabY = 0;
    // Carried up to the lineup slots: a tag with the member's name (the row itself stays inside the list).
    let ghost: Phaser.GameObjects.Text | null = null;
    let from = 0;
    let target = 0;
    let slot = -1;
    const marker = this.add.rectangle(0, 0, 308, 3, COLORS.accent).setOrigin(0, 0.5).setVisible(false);
    const where = () => {
      const count = this.shown().length;
      // The slot nearest the dragged row (rows are laid out from the list's scroll offset).
      const at = Math.round(row.y / step) + list.getOffset();
      return Math.max(0, Math.min(count - 1, at));
    };
    handle.on('dragstart', (p: Phaser.Input.Pointer) => {
      this.dragging = true;
      from = this.shown().findIndex((c) => c.id === id);
      target = from;
      startY = row.y;
      grabY = p.worldY;
      list.root.bringToTop(row);
      list.root.add(marker);
      handle.setFillStyle(COLORS.hover, 1);
      const c = requireState().party.find((m) => m.id === id);
      ghost = text(this, p.worldX, p.worldY, `⚔ ${c?.name ?? ''}`, {
        fontSize: '13px', color: COLORS.gold, backgroundColor: COLORS.toastBg, padding: { x: 6, y: 3 },
      }).setOrigin(0.5).setDepth(100).setVisible(false);
    });
    handle.on('drag', (p: Phaser.Input.Pointer) => {
      slot = this.slotAt(p.worldX, p.worldY);
      this.hoverSlot(slot);
      // Above the list: carrying the member toward the lineup slots.
      const lifted = !requireState().travel && p.worldY < this.listY - 4;
      ghost?.setPosition(p.worldX, p.worldY).setVisible(lifted);
      if (lifted) {
        row.y = startY;
        marker.setVisible(false);
        target = from;
        return;
      }
      row.y = Math.max(-ROW_H / 2, Math.min(list.h - ROW_H / 2, startY + p.worldY - grabY));
      target = where();
      // The line goes above the slot when moving up, below it when moving down.
      const slotY = (target - list.getOffset()) * step;
      const lineY = target > from ? slotY + ROW_H + ROW_GAP / 2 : slotY - ROW_GAP / 2;
      marker.setY(Math.max(2, Math.min(list.h - 2, lineY))).setVisible(target !== from);
    });
    handle.on('dragend', () => {
      ghost?.destroy();
      // Re-render on the next tick: this row's own pointerup may still be on its way.
      this.time.delayedCall(0, () => {
        this.dragging = false;
        const state = requireState();
        if (slot >= 0) {
          const err = setLineupSlot(state, id, slot);
          if (err) toast(this, err, COLORS.bad);
          else markDirty();
        } else if (target !== from) {
          // `target` counts the rows shown: find that member's place in the whole party.
          const at = this.shown()[target].id;
          moveMember(state, id, state.party.findIndex((c) => c.id === at));
          markDirty();
        }
        this.render();
      });
    });
  }

  /**
   * The lineup slots: a member in one can be dragged to another slot (they swap) or anywhere off the slots to bench
   * them. Clicking one selects that member.
   */
  private lineupSlots(lineup: Character[]): void {
    this.slotFrames = [];
    for (let i = 0; i < MAX_PARTY_SIZE; i++) {
      const x = SLOT_X + i * (SLOT_W + SLOT_GAP);
      const c = lineup[i];
      const frame = this.add.rectangle(x, SLOT_Y, SLOT_W, SLOT_H, c ? COLORS.panelLight : COLORS.panelDeep, c ? 0.7 : 0.6).setOrigin(0)
        .setStrokeStyle(2, COLORS.border);
      this.slotFrames.push(frame);
      if (!c) {
        text(this, x + SLOT_W / 2, SLOT_Y + SLOT_H / 2, `${i + 1}\nEmpty`, { fontSize: '11px', color: COLORS.dim, align: 'center' }).setOrigin(0.5);
        continue;
      }
      const card = this.add.container(x, SLOT_Y);
      const hit = this.add.rectangle(0, 0, SLOT_W, SLOT_H, 0xffffff, 0.001).setOrigin(0).setInteractive({ useHandCursor: true, draggable: true });
      if (c.id === this.selected) frame.setFillStyle(COLORS.selected, 1);
      card.add(hit);
      card.add(figure(this, SLOT_W / 2, SLOT_H - 16, 50, c.appearance, figureKit(c), { base: false }));
      card.add(text(this, 4, 2, `${i + 1}`, { fontSize: '11px', color: COLORS.gold }));
      card.add(text(this, SLOT_W / 2, SLOT_H - 14, c.name, { fontSize: '10px', color: isInjured(c) ? COLORS.bad : COLORS.text, fixedWidth: SLOT_W - 4, align: 'center' }).setOrigin(0.5, 0));
      hit.on('pointerup', () => {
        if (this.dragging) return;
        this.selected = c.id;
        this.render();
      });
      let target = i;
      let grabX = 0;
      let grabY = 0;
      hit.on('dragstart', (p: Phaser.Input.Pointer) => {
        this.dragging = true;
        grabX = p.worldX;
        grabY = p.worldY;
        card.setDepth(60);
      });
      hit.on('drag', (p: Phaser.Input.Pointer) => {
        card.setPosition(x + p.worldX - grabX, SLOT_Y + p.worldY - grabY);
        target = this.slotAt(p.worldX, p.worldY);
        this.hoverSlot(target);
      });
      hit.on('dragend', () => {
        this.time.delayedCall(0, () => {
          this.dragging = false;
          const state = requireState();
          const err = target < 0 ? benchMember(state, c.id) : target !== i ? setLineupSlot(state, c.id, target) : null;
          if (err) toast(this, err, COLORS.bad);
          else if (target !== i) markDirty();
          this.render();
        });
      });
    }
  }

  private render(): void {
    clearScene(this);
    const state = requireState();
    const { road } = this;
    const out = !!state.travel;
    cityHeader(this, state, !out ? 'Manage Party' : road ? 'Party on the Road' : 'Party in the City', undefined, !out ? undefined : {
      to: road ? 'city' : 'map',
      name: road ? 'Party in the City' : 'Party on the Road',
      go: () => {
        this.side = road ? 'city' : 'road';
        this.render();
      },
    });
    this.tip = new Tooltip(this, 420);
    const shown = this.shown();
    if (!shown.some((c) => c.id === this.selected)) this.selected = (shown.find((c) => c.id === state.mainId) ?? shown[0])?.id ?? '';
    const members = lineupMembers(state);
    const lineup = new Set(members.map((c) => c.id));

    // ---- lineup slots, then the roster (just the roster while the party is out: the lineup is on the road) ----
    panel(this, 16, 76, 330, HEIGHT - 148);
    if (out) this.listY = 104;
    else {
      this.listY = SLOTS_BOTTOM;
      text(this, 28, 84, `Lineup ${lineup.size}/${MAX_PARTY_SIZE} · drag members into the slots`, { fontSize: '13px', color: COLORS.dim });
      this.lineupSlots(members);
    }
    text(this, 28, this.listY - 20, !out ? `Members ${state.party.length}/${GUILD.maxRoster} · drag off the slots to bench`
      : road ? `On the Road: ${shown.length}/${MAX_PARTY_SIZE} · the lineup is set until they're back`
      : `In the City: ${shown.length} · the lineup is out on the road`, { fontSize: '13px', color: COLORS.dim });
    const list = new ScrollList(this, 22, this.listY, 318, HEIGHT - 78 - this.listY, ROW_GAP, `roster${out ? `/${this.side}` : ''}`);
    const rows = shown.map((c) => {
      const row = this.add.container(0, 0);
      const sel = c.id === this.selected;
      const bg = this.add.rectangle(0, 0, 308, ROW_H, sel ? COLORS.selected : COLORS.panelLight, sel ? 1 : 0.5).setOrigin(0)
        .setStrokeStyle(2, sel ? COLORS.accent : COLORS.border).setInteractive({ useHandCursor: true, draggable: !road });
      bg.on('pointerup', () => {
        if (this.dragging) return;
        this.selected = c.id;
        this.render();
      });
      if (!road) this.dragRow(list, row, bg, c.id);
      row.add(bg);
      row.add(figure(this, 28, 56, 52, c.appearance, figureKit(c), { base: false }));
      row.add(text(this, 58, 6, `${c.name}  Lv ${c.level} (${adventurerRank(c.level)})`, { fontSize: '15px' }));
      row.add(text(this, 58, 26, memberStatus(state, c), { fontSize: '11px', color: memberColor(memberKind(c)), wordWrap: { width: 200 } }));
      if (!out && lineup.has(c.id)) row.add(text(this, 284, 6, `⚔ Slot ${members.findIndex((m) => m.id === c.id) + 1}`, { fontSize: '11px', color: COLORS.gold }).setOrigin(1, 0));
      else if (!road && !canFight(state, c)) row.add(text(this, 284, 6, 'Can\'t Go', { fontSize: '11px', color: COLORS.bad }).setOrigin(1, 0));
      // A grip: rows can be dragged into the lineup slots, or up and down to reorder the roster.
      if (!road) row.add(text(this, 300, ROW_H / 2, '⋮⋮', { fontSize: '14px', color: COLORS.dim }).setOrigin(1, 0.5));
      const pen = Math.round(combatPenalty(asKnown(c)) * 100);
      const obey = isSlave(c) ? ` · Obd ${Math.floor(c.contract.obedience)}` : '';
      const cond = `${isInjured(c) ? `Hurt ${healthOf(c)}` : 'Healthy'} · Mor ${moraleOf(c)}${obey}${pen ? ` · -${pen}%` : ''}${road ? '' : ` · ${ACTIVITY_INFO[activityOf(state, c)].name}`}`;
      const low = moraleOf(c) < GUILD.condition.lowMorale;
      row.add(text(this, 58, 40, cond, { fontSize: '11px', color: isInjured(c) || low ? COLORS.bad : COLORS.dim }));
      return { obj: row, height: ROW_H };
    });
    list.setItems(rows, 'keep');

    const c = shown.find((m) => m.id === this.selected);
    if (c) this.detail(c);
    else {
      panel(this, 360, 76, WIDTH - 376, HEIGHT - 92);
      text(this, 360 + (WIDTH - 376) / 2, HEIGHT / 2, 'Everyone is out on the road.', { fontSize: '15px', color: COLORS.dim }).setOrigin(0.5);
    }

    button(this, 16, HEIGHT - 60, 200, 46, state.travel && !session.cityView ? 'Back to the Road' : `Back to ${GUILD.city}`, () => this.back());
    if (!road && !leaderAwayBlock(state)) button(this, 226, HEIGHT - 60, 120, 46, 'Hire', () => this.scene.start('Guild', { tab: 'hall' }), { fontSize: 15 });
  }

  /** Back to the city, or to the regional map while the party is out: the screen it was opened from. */
  private back(): void {
    this.scene.start(requireState().travel && !session.cityView ? 'Region' : 'City');
  }

  private detail(c: Character): void {
    const state = requireState();
    const X = 360;
    const W = WIDTH - X - 16;
    panel(this, X, 76, W, HEIGHT - 92);
    figure(this, X + 70, 250, 150, c.appearance, figureKit(c));
    text(this, X + 150, 90, c.name, { fontSize: '26px' });
    const type = memberKind(c);
    text(this, X + 150, 124, `Level ${c.level} · ${adventurerRank(c.level)}-Rank · ${MEMBER_LABEL[type]}`, { fontSize: '15px', color: memberColor(type) });
    const g = this.add.graphics();
    g.fillStyle(COLORS.barTrack).fillRect(X + 150, 150, 200, 8);
    g.fillStyle(COLORS.barXp).fillRect(X + 150, 150, 200 * Math.min(1, c.xp / xpToNext(c.level)), 8);
    text(this, X + 356, 146, `${c.xp}/${xpToNext(c.level)} XP`, { fontSize: '11px', color: COLORS.dim });
    // Strategic Layer condition: Health (not battle HP) and Morale.
    const bar = (y: number, label: string, v: number, color: number, warn: boolean, note: string, tip: () => string, change = '') => {
      text(this, X + 420, y, `${label} ${Math.round(v)}/100${note ? ` · ${note}` : ''} ⓘ`, { fontSize: '11px', color: warn ? COLORS.bad : COLORS.text });
      g.fillStyle(COLORS.barTrack).fillRect(X + 420, y + 17, 150, 6);
      g.fillStyle(color).fillRect(X + 420, y + 17, 1.5 * v, 6);
      if (change) text(this, X + 568, y + 20, change, { fontSize: '10px', color: change.startsWith('+') ? COLORS.good : COLORS.bad, stroke: COLORS.toastBg.slice(0, 7), strokeThickness: 3 }).setOrigin(1, 0.5);
      this.hoverTip(X + 416, y - 2, 158, 28, tip);
    };
    // Each bar names its state; the battle penalty they add up to is shown once, below them.
    bar(88, 'Health', healthOf(c), COLORS.barHealth, isInjured(c), isInjured(c) ? 'Injured' : '', () => this.healthTip(asKnown(c)));
    const unhappy = c.id !== state.mainId && moraleOf(c) < GUILD.condition.lowMorale;
    bar(116, 'Morale', moraleOf(c), COLORS.barMorale, unhappy, unhappy ? 'Unhappy' : '', () => this.moraleTip(asKnown(c)));
    let penY = 144;
    if (isSlave(c)) {
      const ob = c.contract.obedience;
      const trend = obedienceTrend(state, c);
      const unruly = ob < GUILD.slave.workObedience;
      bar(144, 'Obedience', Math.floor(ob), COLORS.barObedience, ob < 50 || trend.startsWith('-'), unruly ? 'Unruly' : '', () => this.obedienceTip(c), trend);
      penY = 172;
    }
    // Previews go by the traits the party knows: a hidden one (Professional, Glutton...) mustn't give itself away.
    const known = asKnown(c);
    const pen = combatPenalty(known);
    if (pen > 0) {
      const parts = [
        injuryPenalty(c) ? `Injury ${Math.round(injuryPenalty(c) * 100)}` : '',
        moralePenalty(c) ? `Morale ${Math.round(moralePenalty(c) * 100)}` : '',
        obediencePenalty(c) ? `Obedience ${Math.round(obediencePenalty(c) * 100)}` : '',
      ].filter(Boolean);
      text(this, X + 570, penY - 4, `In Battle: -${Math.round(pen * 100)}% All Stats`, { fontSize: '11px', color: COLORS.bad }).setOrigin(1, 0);
      text(this, X + 570, penY + 9, parts.join(' × '), { fontSize: '10px', color: COLORS.dim }).setOrigin(1, 0);
    }

    const st = deriveStats(c);
    const penStats = penLine(st);
    text(this, X + 150, 166, `HP ${st.health}   MP ${st.mana}   P.Atk ${st.pAtk}   M.Atk ${st.mAtk}\nArmor ${statText('defense', st.defense)}   Res ${statText('resist', st.resist)}   Move ${st.movement}${penStats ? `   ${penStats}` : ''}`, { fontSize: '13px', lineSpacing: 4 });
    talentTag(this, X + 150, 207, c, { fontSize: 11 });
    // What they fight with, and the skills it brings beside the Basic Attack if they fit on the line.
    const gearLine = `${weaponName(c)} · ${armorName(c)}`;
    const extra = gearSkills(c).slice(1).map((s) => SKILLS[s].name).join(', ');
    const worn = text(this, X + 150, 226, extra ? `${gearLine}: ${extra}` : gearLine, { fontSize: '12px', color: COLORS.dim });
    if (worn.width > W - 170) worn.setText(gearLine);
    const free = freePoints(c);
    const names = c.skillIds.map((s) => SKILLS[s].name);
    const skillLine = (shown: number) => `Skill Points ${skillPoints(c) - free}/${skillPoints(c)}${free > 0 ? ` (${free} to spend)` : ''}: ${names.slice(0, shown).join(', ') || '—'}${shown < names.length ? ` +${names.length - shown} More` : ''}${bodyPoints(c) ? ` · Body ${bodyPoints(c)}` : ''}`;
    const skillsText = text(this, X + 150, 247, skillLine(names.length), {
      fontSize: '12px', color: free > 0 ? COLORS.gold : COLORS.dim, wordWrap: { width: W - 170 },
    });
    // At most two lines, so the traits and the contract below always fit.
    for (let shown = names.length - 1; shown >= 0 && skillsText.height > 34; shown--) skillsText.setText(skillLine(shown));

    // ---- traits (under the skills) ----
    // Hidden ones (a new recruit's, a slave's) show as "?" until they take effect.
    const ty = skillsText.y + skillsText.height + 4;
    traitTag(this, X + 150, ty, c, { label: 'Traits:', tip: this.tip, maxWidth: W - 170 });

    // ---- contract ----
    const y0 = Math.max(290, Math.round(ty + 26));
    text(this, X + 16, y0, 'Contract', { fontSize: '15px', color: COLORS.gold });
    if (hasWealth(c)) {
      const wealth = text(this, X + W - 16, y0 + 1, `Wealth: ${wealthWord(c)} ⓘ`, { fontSize: '13px', color: COLORS.gold }).setOrigin(1, 0);
      this.hoverTip(wealth.x - wealth.width - 2, y0 - 1, wealth.width + 4, wealth.height + 4, () => this.wealthTip(state, c));
    }
    const k = c.contract;
    const lines: string[] = [];
    const below = this.road ? '' : ' (set below)';
    if (!k || k.type === 'main') {
      lines.push(`The party's leader: no contract, no pay, no cut.${state.travel ? '' : ' Drag them off the lineup slots to rest in the city while the others go on quests.'}`, `The party pays your food${below} and lodging.`);
    } else if (k.type === 'slave') {
      lines.push(`Market value ${Math.round(slavePrice(c, k.obedience))} gold (${Math.round(slaveValue(c))} if fully obedient) · tax ${slaveTax(c)} gold a week. No wages.`, `The party pays their food${below} and lodging.`);
    } else if (isPartyMember(c)) {
      lines.push(
        `Pay ${k.basePay} Gold a Week (every 7th day) · ${k.lootPct}% of Quest Rewards`,
        'Permanent: the least pay and cut anyone at their level takes, adjusted as they level.',
      );
    } else if (isContractMember(c)) {
      const left = daysLeft(c.contract, state.day);
      lines.push(
        `Base Pay ${k.basePay} Gold a Week (every 7th day) · ${k.lootPct}% of Quest Rewards`,
        `${k.termWeeks}-Week Term: Day ${k.startDay} to Day ${k.endDay} · ${left > 0 ? `${left} Days Left` : `ENDED: Renew within ${GUILD.contract.graceDays + left} Day(s) or They Leave`}`,
      );
    }
    text(this, X + 16, y0 + 24, lines.join('\n'), { fontSize: '13px', lineSpacing: 5, wordWrap: { width: W - 32 } });
    if (isContractMember(c)) {
      this.relationshipLine(g, c, X, y0 + 92);
      if (!c.contract.permanent) {
        const block = promoteBlock(state, c.id);
        const need = partyMemberRequirement(c.level, c.contract.greed, state.renown);
        const terms = partyMemberTerms(c.level, talentPriceFactor(c));
        button(this, X + 404, y0 + 84, W - 420, 26, 'Make Party Member', () => confirmDialog(this,
          `Make ${c.name} a Party Member, for good?\nTheir contract ends (no buyout). They'll take ${terms.basePay} gold a week and ${terms.lootPct}% of rewards, adjusted as they level.\nFiring a Party Member costs ${Math.round(GUILD.partyMember.fireRenownShare * 100)}% of your renown.`, () => {
            const err = promoteToPartyMember(state, c.id);
            if (err) return toast(this, err, COLORS.bad);
            markDirty();
            this.render();
          }, 'Make Party Member'), {
          fontSize: 12, enabled: !block,
          onHover: () => this.tip.show(`Party Member\n${block ?? `${c.name} will join for good.`}\n\nRelationship needed: ${need > 100 ? 'over 100 (not yet)' : Math.ceil(need)}. It falls as your renown grows past what's expected at their level, and rises with greed.`),
          onOut: () => this.tip.hide(),
        });
      }
    } else if (isSlave(c)) {
      this.relationshipLine(g, c, X, y0 + 70);
    }

    if (this.road) this.nights(c, X, 418);
    else this.dailyLife(c, X, 418);
    this.actions(c, X, free);
  }

  /** On the road: what a night out there does to a traveller's Morale, and how far the supplies go. */
  private nights(c: Character, X: number, y: number): void {
    const state = requireState();
    const T = GUILD.travel;
    const known = asKnown(c);
    const party = travellers(state);
    const row = (i: number, label: string, note: string, left: string, right: { effect: string; color: string }) => {
      const ry = y + i * 32;
      text(this, X + 16, ry, label, { fontSize: '13px', color: COLORS.gold });
      text(this, X + 16, ry + 16, note, { fontSize: '10px', color: COLORS.dim });
      this.add.rectangle(X + 130, ry - 2, DROP_W - 20, 28, COLORS.panelLight, 0.5).setOrigin(0);
      text(this, X + 140, ry + 12, left, { fontSize: '12px' }).setOrigin(0, 0.5);
      text(this, X + 100 + DROP_W, ry + 12, right.effect, { fontSize: '11px', color: right.color }).setOrigin(1, 0.5);
    };
    row(0, 'A Night Camped', 'Eats Supplies', `Stables and ${GUILD.food[T.roadFood].name} Food`, moraleEffect(known, campMorale(known, campCook(party.map(asKnown))?.value), 'night'));
    row(1, 'A Night at an Inn', 'At a Settlement', `${GUILD.inns[T.innTier].name} and ${GUILD.food[T.innFood].name} Food · ${GUILD.inns[T.innTier].pricePerPerson + GUILD.food[T.innFood].pricePerPerson}g`, moraleEffect(known, innMorale(known), 'night'));
    const { supplies } = packOf(state);
    const perNight = nightlySupplies(party);
    const nights = perNight ? Math.floor(supplies / perNight) : Infinity;
    const eats = supplyNeed(known);
    row(2, 'Supplies', `Eats ${eats} a Night`, `The Party Carries ${supplies}`, {
      effect: nights === Infinity ? 'None Needed' : `Enough for ${nights} Night${nights === 1 ? '' : 's'}`, color: nights ? COLORS.dim : COLORS.bad,
    });
  }

  /** In the city: the member's schedule, food and lodging. */
  private dailyLife(c: Character, X: number, sy: number): void {
    const state = requireState();
    const known = asKnown(c);
    // ---- schedule: what they do on days they aren't on a quest ----
    const busy = !scheduledMembers(state).some((m) => m.id === c.id);
    text(this, X + 16, sy, 'Schedule', { fontSize: '13px', color: COLORS.gold });
    text(this, X + 16, sy + 16, busy ? 'Starts Tomorrow' : 'Off-Quest Days', { fontSize: '10px', color: COLORS.dim });
    const now: Schedule = scheduleOf(state, c) === 'auto' ? 'auto' : activityOf(state, c);
    const scheduleOption = (s: Schedule): MenuOption => {
      // Auto shows what it picks for today.
      const a = s === 'auto' ? autoActivity(state, c) : s;
      return {
        label: s === 'auto' ? `Auto: ${ACTIVITY_INFO[a].name}` : ACTIVITY_INFO[a].name,
        effect: activityEffect(known, a),
        color: COLORS.dim,
        selected: s === now,
        enabled: canDoActivity(c, a),
        pick: () => {
          state.schedule[c.id] = s;
          markDirty();
          this.render();
        },
      };
    };
    this.dropdown(X + 110, sy - 2, DROP_W, scheduleOption(now), () => SCHEDULES.map(scheduleOption));

    // ---- food and lodging: dropdowns for members the party houses; others find their own (greyed out) ----
    const fy = sy + 32;
    const fed = isHoused(c);
    const food = foodOf(state, c);
    text(this, X + 16, fy, 'Food', { fontSize: '13px', color: fed ? COLORS.gold : COLORS.dim });
    text(this, X + 16, fy + 16, fed ? `Expects ${GUILD.food[foodOfQuality(expectedQuality(known))].name}` : 'Finds Their Own', {
      fontSize: '10px', color: COLORS.dim,
    });
    const foodOption = (t: FoodTier): MenuOption => ({
      label: `${GUILD.food[t].name} · ${GUILD.food[t].pricePerPerson ? `${GUILD.food[t].pricePerPerson}g` : 'Free'}`,
      ...effectOf(known, foodQuality(t), foodMorale(known, t), 'day'),
      selected: t === food,
      pick: () => {
        state.food[c.id] = t;
        markDirty();
        this.render();
      },
    });
    this.dropdown(X + 110, fy - 2, DROP_W, fed ? foodOption(food) : null, () => FOOD_TIERS.map(foodOption));

    const ly = fy + 32;
    const where = lodgingOf(state, c);
    text(this, X + 16, ly, 'Lodging', { fontSize: '13px', color: fed ? COLORS.gold : COLORS.dim });
    text(this, X + 16, ly + 16, fed ? `Expects ${['the Stables', 'an Inn', 'High-End', 'Luxury'][expectedQuality(known)]}` : 'Finds Their Own', {
      fontSize: '10px', color: COLORS.dim,
    });
    const lodgingOption = (o: CityLodging): MenuOption => {
      const full = isResidence(o) && o !== where && residents(state, o).length >= GUILD.residences.capacity;
      return {
        label: `${lodgingLabel(state, o)}${full ? ' (full)' : ''}`,
        ...effectOf(known, LODGING_QUALITY[o], lodgingMorale(known, o), 'night'),
        selected: o === where,
        enabled: !full,
        pick: () => {
          const err = setLodging(state, c.id, o);
          if (err) return toast(this, err, COLORS.bad);
          markDirty();
          this.render();
        },
      };
    };
    const lodgings: CityLodging[] = ['outside', 'stables', ...INN_TIERS, ...RINGS.filter((r) => state.residences.includes(r))];
    this.dropdown(X + 110, ly - 2, DROP_W, fed ? lodgingOption(where) : null, () => lodgings.map(lodgingOption));
  }

  /** The member's own screens (Customize, Equipment, Skills), then contract actions on the right. `free`: skill points to spend. */
  private actions(c: Character, X: number, free: number): void {
    const state = requireState();
    const k = c.contract;
    const by = HEIGHT - 76;
    // Out on the road, nobody can be let go: that waits until they're back in the city.
    const roadTip = this.road ? { enabled: false, onHover: () => this.tip.show(`${c.name} is out on the road: this waits until they're back in the city.`), onOut: () => this.tip.hide() } : {};
    button(this, X + 16, by, 104, 44, 'Customize', () => this.scene.start('CharacterCreator', { mode: 'edit', page: 'customize', characterId: c.id }), { fontSize: 14 });
    button(this, X + 126, by, 104, 44, 'Equipment', () => this.scene.start('Equipment', { selected: c.id }), { fontSize: 14 });
    button(this, X + 236, by, 104, 44, free > 0 ? `Skills (${free})` : 'Skills', () => this.scene.start('CharacterCreator', { mode: 'edit', page: 'skills', characterId: c.id }), {
      fontSize: 14, selected: free > 0,
    });
    const AX = X + 352;
    if (isPartyMember(c)) {
      const wages = proratedWages(c, state.day);
      const lost = Math.round(fireRenown(state));
      const rel = Math.round(relationshipOf(c) * GUILD.partyMember.fireRelationshipShare);
      button(this, AX + 106, by, 110, 44, wages ? `Fire\n(${wages}g)` : 'Fire', () => confirmDialog(this,
        `Fire ${c.name}?\n${wages ? `Wages owed: ${wages} gold.\n` : ''}Your party loses ${lost} renown (${Math.round(GUILD.partyMember.fireRenownShare * 100)}%), and their relationship falls to ${rel}.`, () => {
          const err = firePartyMember(state, c.id);
          if (err) return toast(this, err, COLORS.bad);
          markDirty();
          this.render();
        }, 'Fire'), { fontSize: wages ? 12 : 14, ...roadTip });
    } else if (isContractMember(c)) {
      const left = daysLeft(c.contract, state.day);
      // Renewing works from the road too, so a contract that ends on a journey needn't lapse out there.
      button(this, AX, by, 100, 44, 'Renew', () => this.scene.start('Negotiate', { mode: 'renew', id: c.id }), {
        enabled: left <= 7, fontSize: 14, selected: left <= 0,
      });
      const wages = proratedWages(c, state.day);
      const buyout = releaseCost(c, state.day, state.rank);
      const cost = wages + buyout;
      const why = [
        wages ? `Wages since payday: ${wages} gold.` : '',
        buyout ? `Breaking the contract early: ${buyout} gold.` : 'Their term is over: no buyout.',
      ].filter(Boolean).join('\n');
      button(this, AX + 106, by, 110, 44, cost ? `Release\n(${cost}g)` : 'Release', () => confirmDialog(this, `Release ${c.name} from their contract?\n${why}`, () => {
        const err = releaseContractMember(state, c.id);
        if (err) return toast(this, err, COLORS.bad);
        markDirty();
        this.render();
      }, 'Release'), { fontSize: cost ? 12 : 14, ...roadTip });
      if (left > 7) text(this, AX, by - 18, 'Renewal opens in the last week.', { fontSize: '11px', color: COLORS.dim });
    } else if (k?.type === 'slave') {
      button(this, AX, by, 100, 44, 'Sell', () => confirmDialog(this, `Sell ${c.name} to the slave market for ${marketBuyPrice(state, c)} gold?`, () => {
        const gold = sellSlave(state, c.id);
        markDirty();
        this.render();
        toast(this, `Sold for ${gold} gold.`);
      }, 'Sell'), { fontSize: 14, ...roadTip });
    }
  }

  /** A row for a dropdown: the option's name on the left, its quality and relationship effect on the right. */
  private optionRow(x: number, y: number, w: number, h: number, o: MenuOption, onClick: () => void, arrow = false): Phaser.GameObjects.Container {
    const enabled = o.enabled ?? true;
    const row = button(this, x, y, w, h, '', onClick, { fontSize: 12, selected: o.selected && !arrow, enabled });
    row.add(text(this, 10, h / 2, o.label, { fontSize: '12px', color: enabled ? COLORS.text : COLORS.faint }).setOrigin(0, 0.5));
    row.add(text(this, w - (arrow ? 24 : 10), h / 2, o.effect, { fontSize: '11px', color: enabled ? o.color : COLORS.faint }).setOrigin(1, 0.5));
    if (arrow) row.add(text(this, w - 8, h / 2, '▾', { fontSize: '12px' }).setOrigin(1, 0.5));
    return row;
  }

  /**
   * A dropdown: a button showing the current option (or a greyed-out dash when `current` is null) that opens the
   * options above it; clicking outside closes it.
   */
  private dropdown(x: number, y: number, w: number, current: MenuOption | null, options: () => MenuOption[]): void {
    if (!current) {
      button(this, x, y, w, 28, '—', () => undefined, { fontSize: 12, enabled: false });
      return;
    }
    this.optionRow(x, y, w, 28, current, () => {
      const opts = options();
      const rowH = 30;
      const h = opts.length * rowH + 12;
      const top = y - h - 4;
      const layer = this.add.container(0, 0).setDepth(900);
      const shade = this.add.rectangle(0, 0, WIDTH, HEIGHT, COLORS.shade, COLORS.shadeAlpha * 0.6).setOrigin(0).setInteractive();
      shade.on('pointerup', () => layer.destroy());
      layer.add([shade, panel(this, x - 6, top, w + 12, h)]);
      opts.forEach((o, i) => layer.add(this.optionRow(x, top + 6 + i * rowH, w, rowH - 4, o, () => {
        layer.destroy();
        o.pick();
      })));
    }, true);
  }

  /** An invisible hover area that shows a floating tooltip. */
  private hoverTip(x: number, y: number, w: number, h: number, tip: () => string): void {
    const zone = this.add.zone(x, y, w, h).setOrigin(0).setInteractive({ useHandCursor: true });
    zone.on('pointerover', () => this.tip.show(tip()));
    zone.on('pointerout', () => this.tip.hide());
  }

  private healthTip(c: Character): string {
    const C = GUILD.condition;
    const k = traitFactor(c, 'healthRecovery');
    const night = C.healthPerDay * k;
    return [
      `Health ${healthOf(c)}/100 (not battle HP)`,
      `Below 100: all battle stats -1% per 3 missing${isInjured(c) ? ` (now -${Math.round(injuryPenalty(c) * 100)}%)` : ''}.`,
      c.contract?.type === 'main' ? 'At 0: they die, and someone else has to lead the party.' : 'At 0: they die.',
      `Rises${traitNote(c, k, 'healthRecovery')}:`,
      `• +${night} each night`,
      `• +${night * GUILD.schedule.recoverMultiplier} for a day on Recover (instead of +${night})`,
      'Falls:',
      `• Up to -${C.maxHealthLoss} after each battle, the lower their HP fell (-${C.maxHealthLoss} if they fell)`,
      `• -${C.bleedPerTurn} more for each turn they bled out before an ally stabilized them`,
    ].join('\n');
  }

  private moraleTip(c: Character): string {
    const C = GUILD.condition;
    const k = traitFactor(c, 'moraleGain');
    const drinks = INN_TIERS.map((t) => GUILD.inns[t].drinksMorale * k);
    const housed = isHoused(c);
    const bonded = c.contract?.type === 'contract' || c.contract?.type === 'slave';
    const lines = [
      `Morale ${moraleOf(c)}/100`,
      `Below 100: all battle stats -1% per ${GUILD.combat.moraleStep} missing${moralePenalty(c) ? ` (now -${Math.round(moralePenalty(c) * 100)}%)` : ''}.`,
    ];
    const dayOff = moraleGainOf(c, activityMorale(c, 'dayOff').morale);
    const work = moraleGainOf(c, activityMorale(c, 'minorQuests').morale);
    if (bonded) lines.push(`Below ${C.lowMorale}: -${C.lowMoraleRelationshipPerDay} relationship a day.`);
    lines.push(c.contract?.type === 'main' ? 'At 0: nothing; you never leave.' : `At 0: they leave the party (renown -${quitRenown(c)}).`);
    lines.push(
      `Rises${traitNote(c, k, 'moraleGain')}:`,
      `• +${dayOff} for taking a Day Off`,
      ...(work > 0 ? [`• +${work} for a day of Training, Minor Quests or Marketplace duty`] : []),
      `• +${Math.min(...drinks)} to +${Math.max(...drinks)} for a round of drinks at an inn (after a quest, for those who went)`,
    );
    if (housed) {
      lines.push(
        `• +${GUILD.food.moraleAbovePerStep * k} a day per level of quality above expected food`,
        `• +${GUILD.lodging.moraleAbovePerStep * k} a night per level of quality above expected lodging`,
      );
    }
    lines.push(
      'Falls:',
      `• -${C.moralePerTurn} per round of a quest battle`,
      `• -${C.moraleFailedQuest} for failing a quest`,
      `• -1 per ${Math.round(1 / C.moralePerHealthLost)} Health lost`,
      `• -${C.moraleMemberDied} when a party member dies`,
      ...(work < 0 ? [`• ${work} for a day of Minor Quests or Marketplace duty`] : []),
    );
    if (housed) {
      lines.push(
        `• -${GUILD.food.moraleBelowPerStep} a day per level of quality below expected food`,
        `• -${GUILD.lodging.moraleBelowPerStep} a night per level of quality below expected lodging`,
        `Expects ${GUILD.food[foodOfQuality(expectedQuality(c))].name.toLowerCase()} food and ${QUALITY_TEXT[expectedQuality(c)]}.`,
      );
    } else {
      lines.push('Finds their own food and lodging, so the party\'s choices don\'t affect it.');
    }
    return lines.join('\n');
  }

  /** What a member does with their own money: what they're saving for, or what's on order. */
  private wealthTip(state: GameState, c: Character): string {
    const lines = [`Wealth: ${wealthWord(c)}`, 'Their own gold, from the pay they receive (how much is their business). Each End Day in the city they may spend it on upgrading their gear at the Smithy, one quality at a time: the smaller a part of their wealth it is, the likelier.', ''];
    const order = pendingUpgrade(state, c);
    const next = nextUpgrade(c, onOrder(state, c));
    if (order) lines.push(`On order: ${gearName(order, order.kind)} (ready in ${orderEtas(state)[order.id]} day${orderEtas(state)[order.id] === 1 ? '' : 's'})`);
    else if (next) lines.push(`Saving for: ${gearName(next, next.kind)} (${next.price} gold)`);
    else lines.push(personalGearNote(c));
    return lines.join('\n');
  }

  /**
   * A contract member's or slave's relationship at `y`: the value (with its tooltip), a bar, and a button to buy them a
   * drink (guildDrink: a little relationship for a little gold, once a day).
   */
  private relationshipLine(g: Phaser.GameObjects.Graphics, c: Character, X: number, y: number): void {
    const state = requireState();
    const rel = relationshipOf(c);
    text(this, X + 16, y, `Relationship ${Math.round(rel)}/100 ⓘ`, { fontSize: '13px' });
    g.fillStyle(COLORS.barTrack).fillRect(X + 170, y + 4, 150, 10);
    g.fillStyle(COLORS.barRelation).fillRect(X + 170, y + 4, 1.5 * rel, 10);
    this.hoverTip(X + 12, y - 4, 312, 22, () => this.relationshipTip(c));
    const D = GUILD.guildDrink;
    const block = guildDrinkBlock(state, c.id);
    const had = c.drinkDay === state.day;
    button(this, X + 328, y - 3, 68, 22, had ? 'Had a Drink' : `Drink: ${D.price}g`, () => {
      const before = relationshipOf(c);
      const err = buyGuildDrink(state, c.id);
      if (err) return toast(this, err, COLORS.bad);
      markDirty();
      this.render();
      // What it actually moved (a trait can change it), and any trait that showed itself.
      const gain = Math.round((relationshipOf(c) - before) * 100) / 100;
      toast(this, [`You buy ${c.name} a drink. Relationship +${gain}.`, ...noteReveals(state)].join('\n'));
    }, {
      fontSize: 11, enabled: !block,
      onHover: () => this.tip.show(`Buy ${c.name} a Drink\n${D.price} gold for +${D.relationship} relationship with your party, once a day.${block && !had ? `\n${block}` : ''}`),
      onOut: () => this.tip.hide(),
    });
  }

  private relationshipTip(c: Character): string {
    const k = c.contract;
    if (k?.type !== 'contract' && k?.type !== 'slave') return '';
    const C = GUILD.condition;
    const S = GUILD.slave;
    const lines = [`Relationship ${Math.round(relationshipOf(c))}/100`];
    if (k.type === 'contract') {
      lines.push(
        `Lowers their demands when you renew: up to -${Math.round(GUILD.contract.renewalDiscountAtMax * 100)}% at 100.`,
        `At 0: they quit at the end of the day (renown -${quitRenown(c)}).`,
      );
    } else {
      lines.push(`Drives Obedience: each day it moves ${Math.round(S.obedienceDriftShare * 100)}% of the way toward the relationship.`);
    }
    lines.push(
      'Rises:',
      `• +${GUILD.contract.relationshipPerQuest} per quest completed together`,
      `• +${GUILD.showmatch.relationship} per showmatch won together`,
      `• +${GUILD.travel.campRelationship} a night camped together on the road with everyone fed`,
      `• +${GUILD.guildDrink.relationship} for a drink (${GUILD.guildDrink.price} gold, once a day)`,
      '• A gift: gear made for them at the Smithy (the dearer, the more; best if it\'s better than what they have)',
      'Falls:',
      `• -${failedQuestRelationship(0)} to -${failedQuestRelationship(1)} per failed quest together (more the further short it fell)`,
      `• -${C.lowMoraleRelationshipPerDay} a day while Morale is below ${C.lowMorale} (now ${moraleOf(c)})`,
    );
    if (k.type === 'contract') lines.push(`• ${GUILD.contract.relationshipUnpaid} per missed payday`);
    return lines.join('\n');
  }

  private obedienceTip(c: Character): string {
    if (!isSlave(c)) return '';
    const S = GUILD.slave;
    const ob = c.contract.obedience;
    const rel = Math.round(relationshipOf(c));
    const works = worksToday(requireState(), c);
    const trend = obedienceTrend(requireState(), c);
    return [
      `Obedience ${formatObedience(ob)}/100 (slaves only)`,
      `Below 100: all battle stats -1% per ${GUILD.combat.obedienceStep} missing${obediencePenalty(c) ? ` (now -${Math.round(obediencePenalty(c) * 100)}%)` : ''}.`,
      `Price: -${S.priceObedienceShare}% per point below 100 (half price at 0).`,
      `Below ${S.workObedience}: won't do Minor Quests or mind the Marketplace stall.`,
      `Each day it moves ${Math.round(S.obedienceDriftShare * 100)}% of the way toward the relationship (at least ${S.obedienceDriftMin}).`,
      'Falls:',
      `• -${S.obediencePerFight} per battle fought`,
      `• -${S.obediencePerWorkDay} per day of Minor Quests or Marketplace`,
      trend ? `Today: ${trend}${works ? ' after work' : ''} (relationship ${rel})`
        : works ? `Steady: work cancels out the pull of their relationship (${rel})` : `Steady: at their relationship (${rel})`,
    ].join('\n');
  }
}

/** " (x1.5: Hardy)" when a member's (known) traits multiply a gain, else "". */
function traitNote(c: Character, k: number, key: 'healthRecovery' | 'moraleGain'): string {
  return k !== 1 ? ` (x${k}: ${traitsWith(c, key).map((t) => TRAITS[t].name).join(', ')})` : '';
}

const DROP_W = 460;

interface MenuOption {
  label: string;
  /** "quality 2 · +2 morale/night" */
  effect: string;
  color: string;
  selected?: boolean;
  enabled?: boolean;
  pick: () => void;
}

/** What a schedule activity does for `c` each day, for the dropdown. */
function activityEffect(c: Character, a: Activity): string {
  const S = GUILD.schedule;
  const state = requireState();
  if (a === 'recover') return `+${S.recoverMultiplier * GUILD.condition.healthPerDay * traitFactor(c, 'healthRecovery')} Health a Day (instead of +${GUILD.condition.healthPerDay * traitFactor(c, 'healthRecovery')})`;
  const m = moraleGainOf(c, activityMorale(c, a).morale);
  const morale = m ? `${m > 0 ? '+' : ''}${m} Morale` : '';
  if (a === 'training') return `+${gainFor(state, trainingXp(c.level))} XP a Day${morale && ` · ${morale}`}`;
  if (isWork(a) && !obedientEnoughToWork(c)) return `Needs ${GUILD.slave.workObedience} Obedience`;
  const toll = `${morale && ` · ${morale}`}${isSlave(c) ? ` · -${GUILD.slave.obediencePerWorkDay} Obedience` : ''}`;
  if (a === 'minorQuests') return `+${incomeFor(state, Math.round(minorQuestsPay(c.level) * traitMult(c, 'minorQuests')))} Gold a Day${toll}`;
  if (a === 'marketplace') return `Sells ${S.marketplaceItemsPerDay} Items a Day${toll}`;
  return `${morale} a Day`;
}

/** What a food or lodging choice means for `c`: its quality and the Morale it moves (after traits). */
function effectOf(c: Character, quality: number, morale: number, per: 'day' | 'night'): { effect: string; color: string } {
  const m = moraleEffect(c, morale, per);
  return { ...m, effect: `Quality ${quality} · ${m.effect}` };
}

/** "+2 Morale/Night" (after traits), or "Meets Expectations". */
function moraleEffect(c: Character, morale: number, per: 'day' | 'night'): { effect: string; color: string } {
  const d = moraleGainOf(c, morale);
  return {
    effect: d ? `${d > 0 ? '+' : ''}${d} Morale/${per === 'day' ? 'Day' : 'Night'}` : 'Meets Expectations',
    color: d > 0 ? COLORS.good : d < 0 ? COLORS.bad : COLORS.dim,
  };
}

/** "High-End Inn · 24g", "Riverside House · 3/6" (residents), "Stables · 6g", "No Lodging · Free". */
function lodgingLabel(state: GameState, where: CityLodging): string {
  if (where === 'outside') return 'No Lodging · Free';
  if (where === 'stables') return GUILD.lodging.stablesPerPerson ? `Stables · ${GUILD.lodging.stablesPerPerson}g` : 'Stables · Free';
  if (isResidence(where)) return `${GUILD.residences[where].name} · ${residents(state, where).length}/${GUILD.residences.capacity}`;
  return `${GUILD.inns[where].name} · ${lodgingPrice(where)}g`;
}

/** Obedience to at most 2 decimals (it moves in quarter points): "47", "47.25". */
const formatObedience = (v: number) => String(Math.round(v * 100) / 100);

/** A slave's Obedience change at the end of today, work included (obedienceAfterDay), as "+x" / "-x" ('' when steady). */
function obedienceTrend(state: GameState, c: Character): string {
  if (!isSlave(c)) return '';
  const d = obedienceAfterDay(c.contract.obedience, relationshipOf(c), worksToday(state, c)) - c.contract.obedience;
  return d > 0 ? `+${formatObedience(d)}` : d < 0 ? `-${formatObedience(-d)}` : '';
}

/** Why a member has nothing to save for. */
function personalGearNote(c: Character): string {
  return c.weapon || c.armor ? 'Their gear is as good as the Smithy makes, or the Smithy can\'t make it.' : 'They have no gear to upgrade.';
}
