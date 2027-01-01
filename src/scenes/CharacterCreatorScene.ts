import Phaser from 'phaser';
import { penLine, statEffectPct } from '../game/battle';
import {
  BASIC_SKILLS, NAME_MAX_LENGTH, OFFHAND_TYPES, PALETTE, PASSIVE_LEVELS, PASSIVE_SKILLS, isSupport, prerequisites, SKILLS, SKILL_TABS, TREE_SKILLS, WEAPONS, WEAPON_TYPES, xpToNext, maxBodyRank, modeWithTag, resolveWeaponSkill, skillStatText,
} from '../data/content';
import { STAT_CONFIG, visibleStatKeys } from '../data/stats';
import {
  FACE_COUNT, FACIAL_HAIR, HAIR_COLORS, HAIR_STYLES, SEXES, SKIN_TONES, STAT_INFO, TALENT_GRADES, type Character, type Look, type SkillDef, type SkillTab, type StatKey,
  TRAIT_IDS, type CampaignSettings, type TraitId,
} from '../data/types';
import { HAIR_COLORS as HAIR_HEX, SKIN_TONES as SKIN_HEX } from '../art/unitArt';
import { bodyBonus, bodyGain, bodyStats, cloneCharacter, createCharacter, deriveStats, freePoints, learnedUpgrade, levelStats, passiveSlots, pointsUsed, rankOf, rankedSkill, skillPoints, unmetNeeds } from '../game/character';
import { learnBlock, learnSkill, needText, unlearnBlock, unlearnSkill } from '../game/skillTree';
import { diamond, drawSkillBoard } from '../ui/skillBoard';
import { newCampaign } from '../game/city';
import { DEFAULT_CAMPAIGN } from '../game/campaign';
import { PARTY_NAME_MAX_LENGTH } from '../game/save';
import { FACE_NAMES, FACE_SHAPE_NAMES, FACIAL_HAIR_NAMES, HAIR_COLOR_NAMES, HAIR_NAMES, SEX_NAMES, SKIN_NAMES, fixLook, randomLook, randomName, randomPartyName } from '../game/people';
import { fitToLevel, partyChanged, requireDemo } from '../game/demo';
import { DEBUG_MAX_LEVEL, debugMode, setLevel, setXp } from '../game/debug';
import { commissionRecruit, nextStepCost, scoutCost, scoutDays, scoutFloor, scoutSteps, startingTalents, traitsCost } from '../game/scouting';
import { MAX_TRAITS, TRAITS, TRAIT_CATEGORIES, TRAIT_GROUPS, TRAIT_KIND_NAMES, TRAIT_RARITY_NAMES, traitCategory, type TraitCategory } from '../data/traits';
import { hiddenTraitCount, isHiddenTrait, knownTraits, rollTraits, setTraits, traitListBlock, traitPickBlock, traitsOf } from '../game/traits';
import { markDirty, requireState, session } from '../game/session';
import { COLORS, HIDDEN_TRAIT_TIP, ScrollList, Tooltip, addGlow, button, figure, hex, numberDialog, overlayInput, panel, reachDiagram, setupCamera, skillIconImage, text, traitKindColor, usingTouch, toast, type ScrollItem } from '../ui/widgets';
import { GUILD } from '../data/guild';
import { skillShape, type ReachContext } from '../game/reach';
import { growthRate, overallTalent, overallTalentLabel, rollTalents, talentGrowth, talentOf, talentStats } from '../game/talent';
import { GEAR_GROUPS, bothHands, figureKit, gear, gearBase, gearModifier, gearSkills, gearTooltip, offhandBlock, shortName, weaponName, weaponOf } from '../game/gear';

interface CreatorData {
  /**
   * main: create the main character for a new game. edit: change a party member's look or skills (Manage Party).
   * scout: design a custom recruit for the guild to find (Adventurer Guild, Guild Master).
   */
  mode: 'main' | 'edit' | 'demo' | 'demoEdit' | 'scout';
  /** edit: which screen (Customize or Skills); there are no page tabs then, except in debug mode (which has the Traits page too). */
  page?: Page;
  characterId?: string;
  /** main: the new campaign's difficulty (picked on the Campaign screen). */
  campaign?: CampaignSettings;
}

/** "x0.8" style multiplier label. */
const mult = (m: number) => `x${Number(m.toFixed(2))}`;

type Page = 'customize' | 'traits' | 'skills';
const PAGE_NAMES: Record<Page, string> = { customize: 'Customize', traits: 'Traits', skills: 'Skills' };

/**
 * Create the main character (name, look, party name, starting weapon) or change a member's loadout, on up to three
 * pages: Customize (name, look, stats and talent), Traits (picked when the character is made) and Skills (weapon
 * skills, skill trees, the Body tab).
 */
export class CharacterCreatorScene extends Phaser.Scene {
  private mode: CreatorData['mode'] = 'main';
  private campaign: CampaignSettings = DEFAULT_CAMPAIGN;
  private partyName = '';
  private partyInput: HTMLInputElement | null = null;
  private draft!: Character;
  private tab: SkillTab = 'mage';
  private layer!: Phaser.GameObjects.Container;
  private nameInput!: HTMLInputElement;
  private tooltip!: Tooltip;
  /** Which page is showing: name, look and stats, or skills. */
  private page: Page = 'customize';
  /** In the campaign (Manage Party's Customize / Skills buttons), the one page shown, with no tabs (null in debug mode). */
  private fixedPage: Page | null = null;
  /** The page to open on. */
  private startPage: Page = 'customize';
  /** The skill shown in the Skills page's details panel (the last one hovered). */
  private focus: string | null = null;
  private detail: Phaser.GameObjects.Container | null = null;
  private skillList: ScrollList | null = null;
  /** The scrolling button list on a skill tree or the Passives tab (each keeps its scroll position across re-renders). */
  private tabList: ScrollList | null = null;
  /** The Traits page's tab: battle or non-battle traits. */
  private traitTab: TraitCategory = 'battle';
  /** Touch: the board skill tapped last (the Learn / Unlearn buttons act on it). */
  private picked: string | null = null;

  constructor() {
    super('CharacterCreator');
  }

  init(data: CreatorData): void {
    this.mode = data.mode ?? 'main';
    this.campaign = data.campaign ?? DEFAULT_CAMPAIGN;
    this.startPage = data.page ?? (this.mode === 'edit' || this.mode === 'demoEdit' ? 'skills' : 'customize');
    this.fixedPage = this.mode === 'edit' && !debugMode() ? this.startPage : null;
    if (this.mode === 'edit' || this.mode === 'demoEdit') {
      const list = this.mode === 'edit' ? requireState().party : requireDemo().party;
      const existing = list.find((c) => c.id === data.characterId);
      if (!existing) throw new Error('Adventurer not found');
      this.draft = cloneCharacter(existing);
    } else {
      const look = randomLook(Math.random);
      // Quick Battle recruits each come with another weapon, and another off hand if it leaves a hand free.
      const n = this.mode === 'demo' ? requireDemo().party.length : 0;
      const weapon = WEAPON_TYPES[n % WEAPON_TYPES.length];
      const offhand = WEAPONS[weapon].hands === 1 ? OFFHAND_TYPES[n % OFFHAND_TYPES.length] : '';
      this.draft = createCharacter(randomName(look.sex, Math.random), PALETTE[Math.floor(Math.random() * PALETTE.length)], weapon, look, rollTalents(Math.random), 'leather', offhand);
      // Quick Battle recruits come at the camp's chosen level (with its skill points).
      if (this.mode === 'demo') fitToLevel(this.draft, requireDemo().level);
      // A custom recruit starts with every talent at the lowest grade the guild will look for (D), and no traits (good
      // ones cost renown); anyone else starts with rolled traits, like their random name and look.
      if (this.mode === 'scout') this.draft.talents = startingTalents();
      else this.draft.traits = rollTraits(this.draft.level, Math.random);
      this.partyName = randomPartyName(Math.random);
    }
  }

  /** Debug mode in the campaign: a member's level, XP, traits and talent can be changed too. */
  private get debugEdit(): boolean {
    return this.mode === 'edit' && debugMode();
  }

  /**
   * Talent grades can be rerolled or set by hand when creating a character and in Quick Battle; in the campaign's
   * Customize only in debug mode.
   */
  private get canReroll(): boolean {
    return this.mode === 'main' || this.mode === 'demo' || this.mode === 'demoEdit' || this.mode === 'scout' || this.debugEdit;
  }

  /** Traits are picked when a character is made (and in Quick Battle); in the campaign they're what they are, except in debug mode. */
  private get canPickTraits(): boolean {
    return this.mode !== 'edit' || this.debugEdit;
  }

  /** The page tabs (none in the campaign's Customize / Skills, except in debug mode). */
  private get pages(): Page[] {
    return this.canPickTraits ? ['customize', 'traits', 'skills'] : ['customize', 'skills'];
  }

  /** The lowest grade a talent can be set to: F, or for a custom recruit the guild's floor (D). */
  private get lowestGrade(): number {
    return this.mode === 'scout' ? TALENT_GRADES.indexOf(scoutFloor()) : 0;
  }

  /** Raise (+1) or lower (-1) one stat's talent grade, F to S (a custom recruit's, D to S). */
  private stepTalent(k: StatKey, delta: number): void {
    const i = TALENT_GRADES.indexOf(talentOf(this.draft, k));
    const next = TALENT_GRADES[Math.max(this.lowestGrade, Math.min(TALENT_GRADES.length - 1, i + delta))];
    this.draft.talents = { ...(this.draft.talents ?? {}), [k]: next };
    this.render();
  }

  /** Small ‹ › arrows beside a grade to change it. */
  private gradeArrows(L: Phaser.GameObjects.Container, k: StatKey, x: number, y: number, size: number): void {
    if (!this.canReroll || !talentStats().includes(k)) return;
    const g = talentOf(this.draft, k);
    const arrow = (ax: number, label: string, delta: number, enabled: boolean) => {
      const t = text(this, ax, y - 1, label, { fontSize: `${size + 2}px`, color: enabled ? COLORS.gold : COLORS.faint, fontStyle: 'bold' }).setOrigin(0.5, 0);
      if (enabled) {
        t.setInteractive({ useHandCursor: true });
        t.on('pointerup', () => this.stepTalent(k, delta));
        t.on('pointerover', () => this.showTip(`${delta > 0 ? 'Raise' : 'Lower'} ${STAT_INFO[k].name} talent (now ${g}).${this.mode === 'scout' ? `\n${delta > 0 ? `The guild asks ${nextStepCost(this.draft)} renown more` : `The guild asks ${scoutSteps(this.draft) ** 2} renown less`}.` : ''}\n${this.gradeTable()}`));
        t.on('pointerout', () => this.hideTip());
      }
      L.add(t);
    };
    arrow(x - 15, '‹', -1, TALENT_GRADES.indexOf(g) > this.lowestGrade);
    arrow(x + 15, '›', 1, g !== TALENT_GRADES[TALENT_GRADES.length - 1]);
  }

  /** Tooltip text for a stat row: what it does, where the number comes from, and how its talent grows it. */
  private statInfo(k: StatKey): string {
    const d = this.draft;
    const info = STAT_INFO[k];
    const total = deriveStats(d);
    const fromLevel = levelStats(d.level, d.talents);
    const m = gearModifier(d, k);
    const fromGear = gearBase(d, k);
    const trained = (d.body?.[k] ?? 0) * bodyGain(k);
    const before = fromLevel[k] + trained + fromGear;
    const lines = [`${info.name} (${info.short})`, info.description, '',
      `Level ${d.level}: ${fromLevel[k]}${trained ? ` + ${trained} Body` : ''}${fromGear ? ` + ${fromGear} Gear` : ''}${trained || fromGear ? ` = ${before}` : ''}${m !== 1 ? ` ${mult(m)} Gear = ${total[k]}` : ''}`];
    if (talentStats().includes(k)) {
      const g = talentOf(d, k);
      const per = talentGrowth(d, k);
      lines.push(`Talent ${g}: ${Math.round(growthRate(g) * 100)}% growth = +${Number(per.toFixed(1))} per level`);
    } else {
      lines.push("Doesn't grow with level.");
    }
    return lines.join('\n');
  }

  /** The talent grade drawn next to a stat (nothing for stats that don't grow). */
  private grade(L: Phaser.GameObjects.Container, k: StatKey, x: number, y: number, size: number): void {
    if (!talentStats().includes(k)) return;
    const g = talentOf(this.draft, k);
    L.add(text(this, x, y, g, { fontSize: `${size}px`, color: COLORS.talent[g], fontStyle: 'bold' }).setOrigin(0.5, 0));
  }

  private hoverTip(info: () => string) {
    return { onHover: () => this.showTip(info()), onOut: () => this.hideTip() };
  }

  /** Show / hide the tooltip (see coverInputs for the text fields under it). */
  private showTip(value: string): void {
    this.tooltip.show(value);
  }

  private hideTip(): void {
    this.tooltip.hide();
  }

  /**
   * The text fields (name, party name) are HTML laid over the canvas, so a tooltip can't be drawn over them: a field
   * is hidden only while the tooltip's box overlaps it, and comes back as soon as it moves off.
   */
  private coverInputs(box: { x: number; y: number; w: number; h: number } | null): void {
    const fields: [HTMLInputElement | null, { x: number; y: number; w: number; h: number }][] = [
      [this.nameInput, CharacterCreatorScene.NAME_BOX], [this.partyInput, CharacterCreatorScene.PARTY_BOX],
    ];
    for (const [el, r] of fields) {
      if (!el) continue;
      const overlaps = !!box && box.x < r.x + r.w && r.x < box.x + box.w && box.y < r.y + r.h && r.y < box.y + box.h;
      el.style.visibility = overlaps ? 'hidden' : '';
    }
  }

  /** Where the name and party name fields sit (layout pixels). */
  private static readonly NAME_BOX = { x: 24, y: 90, w: 290, h: 36 };
  private static readonly PARTY_BOX = { x: 636, y: 498, w: 300, h: 36 };

  /** "S 160% (5%) · A 140% (10%) ..." one grade per line. */
  private gradeTable(): string {
    const t = STAT_CONFIG.talent;
    // A custom recruit's grades are chosen, not rolled: no chances, and nothing below the guild's floor.
    const grades = [...TALENT_GRADES].reverse().slice(0, TALENT_GRADES.length - this.lowestGrade);
    return grades.map((g) => `${g}: ${Math.round(t.growthRate[g] * 100)}% growth${this.mode === 'scout' ? '' : ` (${Math.round(t.chance[g] * 100)}% chance)`}`).join('\n');
  }

  private reroll(): void {
    this.draft.talents = rollTalents(Math.random);
    this.render();
  }

  /** Only the party leader's look can change (in debug mode, anyone's). */
  private get lookEditable(): boolean {
    return this.mode !== 'edit' || debugMode() || (session.state?.mainId === this.draft.id);
  }

  create(): void {
    setupCamera(this);
    this.skillList = null;
    this.tabList = null;
    this.page = this.startPage;
    this.focus = null;

    // Name field is a real HTML input so typing works everywhere (incl. mobile keyboards).
    const nb = CharacterCreatorScene.NAME_BOX;
    const input = overlayInput(this, nb.x, nb.y, nb.w, nb.h);
    input.maxLength = NAME_MAX_LENGTH;
    input.value = this.draft.name;
    input.disabled = !this.lookEditable;
    input.addEventListener('input', () => {
      this.draft.name = input.value;
      this.render();
    });
    this.nameInput = input;
    this.partyInput = null;
    if (this.mode === 'main') {
      const pb = CharacterCreatorScene.PARTY_BOX;
      const p = overlayInput(this, pb.x, pb.y, pb.w, pb.h);
      p.maxLength = PARTY_NAME_MAX_LENGTH;
      p.value = this.partyName;
      p.addEventListener('input', () => (this.partyName = p.value));
      this.partyInput = p;
    }

    this.tooltip = new Tooltip(this);
    this.tooltip.onPlace = (box) => this.coverInputs(box);
    this.render();
  }

  /** What this adventurer's Movement / weapon-scaled skills reach. */
  private reachContext(): ReachContext {
    const weapon = weaponOf(this.draft)!;
    const raw = SKILLS[weapon.skills[0]];
    const basicMode = (tag: string) => {
      const m = modeWithTag(raw, tag);
      return m && resolveWeaponSkill(m, weapon);
    };
    return { movement: deriveStats(this.draft).movement, basic: resolveWeaponSkill(raw, weapon), basicMode };
  }

  /** Tile diagram for a skill (user in gold, covered tiles in red/green). */
  private diagram(s: SkillDef, maxSize = 96) {
    return reachDiagram(this, skillShape(s, this.reachContext()), isSupport(s), maxSize);
  }

  /** Make an object show a tooltip while hovered. */
  private tip<T extends Phaser.GameObjects.GameObject>(obj: T, info: () => string): T {
    obj.setInteractive();
    obj.on('pointerover', () => this.showTip(info()));
    obj.on('pointerout', () => this.hideTip());
    return obj;
  }

  private render(): void {
    this.hideTip();
    // The weapon skill list lives outside the layer (lists place themselves in the scene).
    this.skillList?.destroy();
    this.skillList = null;
    this.tabList?.destroy();
    this.tabList = null;
    this.layer?.destroy();
    this.layer = this.add.container(0, 0);
    const L = this.layer;
    const d = this.draft;

    // ---- Title and page tabs ------------------------------------------------------------
    const who = d.name.trim() || '(no name)';
    const title = this.mode === 'main' ? 'Your Character' : this.mode === 'demo' ? 'New Adventurer' : this.mode === 'scout' ? 'Custom Recruit' : this.fixedPage ? `${PAGE_NAMES[this.fixedPage]}: ${who}` : `${this.debugEdit ? 'Edit' : 'Loadout'}: ${who}`;
    L.add(text(this, 24, 14, title, { fontSize: '28px', color: COLORS.gold }));
    const free = freePoints(d);
    const pages = this.pages;
    if (!this.fixedPage) pages.forEach((pg, i) => {
      L.add(button(this, 936 - (pages.length - i) * 108 + 4, 14, 104, 34, pg === 'skills' && free > 0 ? `Skills (${free})` : PAGE_NAMES[pg], () => {
        this.page = pg;
        this.render();
      }, { selected: this.page === pg, fontSize: 15 }));
    });
    this.nameInput.style.display = this.page === 'customize' ? '' : 'none';
    if (this.partyInput) this.partyInput.style.display = this.page === 'customize' ? '' : 'none';

    if (this.page === 'customize') this.customizePage(L);
    else if (this.page === 'traits') this.traitsPage(L);
    else this.skillsPage(L);

    // ---- Bottom buttons -------------------------------------------------------------
    L.add(button(this, 330, 560, 290, 50, 'Cancel', () => this.leave()));
    const go = this.mode === 'main' ? `Begin in ${GUILD.city}` : this.mode === 'demo' ? 'Recruit' : this.mode === 'scout' ? `Commission: ${scoutCost(d)} Renown` : 'Save Changes';
    L.add(button(this, 636, 560, 300, 50, go, () => this.confirm(), { fill: COLORS.fillGo, fontSize: 18 }));
  }

  // ---- Customize page: name, look, preview, stats ------------------------------------------

  private customizePage(L: Phaser.GameObjects.Container): void {
    const d = this.draft;
    L.add(text(this, 24, 66, 'Name', { color: COLORS.dim }));
    if (this.lookEditable) this.lookPickers(L);
    else L.add(text(this, 24, 140, "Only the party leader's name and look can be changed.", { color: COLORS.dim, fontSize: '13px', wordWrap: { width: 290 } }));

    // Middle: a big preview.
    L.add(panel(this, 330, 66, 290, 250));
    L.add(figure(this, 475, 300, 200, d.appearance, figureKit(d)));
    L.add(text(this, 342, 74, d.name.trim() || '(no name)', { fontSize: '16px', wordWrap: { width: 266 } }));
    if (this.debugEdit) this.levelEdit(L, 342, 96);
    else L.add(text(this, 342, 96, `Level ${d.level}${this.mode === 'edit' ? ` · ${d.xp}/${xpToNext(d.level)} XP` : ''}`, { color: COLORS.dim, fontSize: '12px' }));
    this.traitLine(L, 342, 116);
    // A new character picks Crude starting gear; after that, gear is changed in Manage Party > Equipment.
    if (this.mode !== 'edit') {
      this.gearPicker(L, 330, 322);
    }

    // Right: stats and talent.
    const bottom = this.mode === 'main' ? 470 : 548;
    this.statsPanel(L, 636, 66, 300, bottom - 66, true);
    if (this.mode === 'main') L.add(text(this, 636, 478, 'Party Name (as registered at the guild)', { color: COLORS.dim, fontSize: '13px' }));
  }

  /** Debug mode: the member's level and XP, each clicked to set it. */
  private levelEdit(L: Phaser.GameObjects.Container, x: number, y: number): void {
    const d = this.draft;
    const field = (fx: number, label: string, message: string, value: number, set: (n: number) => void, min?: number, max?: number) => {
      const t = text(this, fx, y, `${label} ✎`, { color: COLORS.gold, fontSize: '12px' }).setInteractive({ useHandCursor: true });
      t.on('pointerup', () => numberDialog(this, message, value, (n) => {
        set(n);
        this.render();
      }, min, max));
      L.add(t);
      return t;
    };
    const level = field(x, `Level ${d.level}`, `Set the level (1 to ${DEBUG_MAX_LEVEL}). XP starts over at 0.\nSkills a lower level can't have are unlearned.`, d.level, (n) => setLevel(d, n), 1, DEBUG_MAX_LEVEL);
    field(x + level.width + 12, `${d.xp}/${xpToNext(d.level)} XP`, `Set the XP toward level ${d.level + 1} (${xpToNext(d.level)} needed).\nMore than that levels them up.`, d.xp, (n) => setXp(d, n));
  }

  /**
   * The character's traits, one to a line down the preview's left edge (each with its description on hover). A "?" for
   * each one the party hasn't found out yet (debug mode names them).
   */
  private traitLine(L: Phaser.GameObjects.Container, x: number, y: number): void {
    const d = this.draft;
    const ids = this.debugEdit ? traitsOf(d) : knownTraits(d);
    ids.forEach((id, i) => {
      const t = TRAITS[id];
      L.add(this.tip(text(this, x, y + i * 16, `${t.name}${isHiddenTrait(d, id) ? ' (hidden)' : ''}`, { fontSize: '12px', color: traitKindColor(t.kind) }), () => `${t.name}\n${t.description}`));
    });
    const unknown = this.debugEdit ? 0 : hiddenTraitCount(d);
    for (let i = 0; i < unknown; i++) L.add(this.tip(text(this, x, y + (ids.length + i) * 16, '?', { fontSize: '12px', color: COLORS.purple }), () => HIDDEN_TRAIT_TIP));
    if (!ids.length && !unknown) L.add(text(this, x, y, 'No Traits', { fontSize: '12px', color: COLORS.dim }));
  }

  /** Starting gear (new characters only): a Crude weapon, off hand (or nothing) and armor of the chosen types. */
  private gearPicker(L: Phaser.GameObjects.Container, x: number, y: number): void {
    const d = this.draft;
    L.add(text(this, x + 290, y, 'Crude Starting Gear', { color: COLORS.dim, fontSize: '11px' }).setOrigin(1, 0));
    for (const { name, kind, types } of GEAR_GROUPS) {
      L.add(text(this, x, y, name, { color: COLORS.dim, fontSize: '13px' }));
      // An off hand is a choice: nothing at all comes first.
      const all = kind === 'offhand' ? ['', ...types] : types;
      const block = kind === 'offhand' ? offhandBlock(d) : null;
      const w = (290 - 4 * (all.length - 1)) / all.length;
      all.forEach((type, i) => L.add(button(this, x + i * (w + 4), y + 18, w, 27, type ? shortName(kind, type) : 'Nothing', () => {
        d[kind] = type ? gear(type) : null;
        this.render();
      }, {
        selected: !block && (d[kind]?.type ?? '') === type, enabled: !block, fontSize: all.length > 3 ? 11 : 12,
        ...this.hoverTip(() => block ?? (type ? gearTooltip(kind, type, 'crude') : 'Nothing in the other hand.')),
      })));
      y += 54;
    }
  }

  /** The stat table with talent grades (and, when they can be changed, ‹ › arrows and Reroll Talent). */
  private statsPanel(L: Phaser.GameObjects.Container, x: number, y: number, w: number, h: number, withTalent: boolean): void {
    const d = this.draft;
    L.add(panel(this, x, y, w, h));
    L.add(text(this, x + 12, y + 8, 'Stats', { color: COLORS.dim, fontSize: '14px' }));
    if (withTalent) L.add(text(this, x + w - 12, y + 8, `Talent ${overallTalentLabel(d)}`, { color: COLORS.talent[overallTalent(d)], fontSize: '14px' }).setOrigin(1, 0));
    let top = y + 34;
    if (withTalent && this.mode === 'scout') {
      // A custom recruit: what the guild asks for this design, and how long finding them takes.
      const cost = scoutCost(d);
      const short = cost > (session.state?.renown ?? 0);
      L.add(this.tip(text(this, x + 12, top + 3, `Cost: ${cost} Renown · Found in ${scoutDays(cost)} Day${scoutDays(cost) === 1 ? '' : 's'} ⓘ`, { fontSize: '13px', color: short ? COLORS.bad : COLORS.gold }),
        () => `Every talent starts at ${scoutFloor()}. Each step up costs more than the last: the 1st 1 renown, the 2nd 4, the 3rd 9, the 4th 16, and so on.\nGood traits cost renown too (${traitsCost(d)} for those picked now): see the Traits page.\nThe search takes a day for every ${GUILD.scouting.renownPerDay} renown.\nYou have ${Math.floor(session.state?.renown ?? 0)} renown.`));
      top += 32;
    } else if (withTalent && this.canReroll) {
      L.add(button(this, x + 12, top, 110, 24, 'Reroll Talent', () => this.reroll(), {
        fontSize: 12, ...this.hoverTip(() => `Roll new talent grades (F to S) for every growing stat.\nOr set each one with the ‹ › arrows next to it.\nTalent sets how fast a stat grows with level:\n${this.gradeTable()}\n\nOverall talent now: ${overallTalentLabel(d)}`),
      }));
      top += 32;
    }
    const total = deriveStats(d);
    const pen = penLine(total, '\n');
    const keys = visibleStatKeys();
    const rowH = Math.min(34, Math.floor((y + h - top - (pen ? 40 : 8)) / keys.length));
    const fs = rowH >= 26 ? 15 : rowH >= 20 ? 14 : 13;
    keys.forEach((k: StatKey, i) => {
      const ry = top + i * rowH;
      const row = this.add.rectangle(x + 6, ry - 3, w - 12, rowH - 2, 0xffffff, 0).setOrigin(0);
      L.add(this.tip(row, () => this.statInfo(k)));
      L.add(text(this, x + 16, ry, STAT_INFO[k].name, { fontSize: `${fs}px` }));
      if (withTalent) {
        this.grade(L, k, x + 150, ry, fs);
        this.gradeArrows(L, k, x + 150, ry, fs);
      }
      L.add(text(this, x + 222, ry, String(total[k]), { fontSize: `${fs}px` }).setOrigin(1, 0));
      const pct = statEffectPct(k, total[k]);
      if (pct !== null) L.add(text(this, x + 226, ry + 2, `(${pct}%)`, { fontSize: '12px', color: COLORS.dim }));
    });
    if (pen) L.add(text(this, x + 16, top + keys.length * rowH + 4, pen, { fontSize: '13px', lineSpacing: 2 }));
  }

  // ---- Traits page: pick up to MAX_TRAITS, grouped as in TRAIT_GROUPS ------------------------------------------

  /** What picking a trait means, for its tooltip: kind and rarity, what it does, what it clashes with, its cost. */
  private traitInfo(id: TraitId, block: string | null): string {
    const t = TRAITS[id];
    const cat = TRAIT_CATEGORIES.find((c) => c.id === traitCategory(id))!.name;
    const lines = [`${t.name} (${cat}: ${TRAIT_KIND_NAMES[t.kind]}, ${TRAIT_RARITY_NAMES[t.rarity!]})`, t.description];
    if (isHiddenTrait(this.draft, id)) lines.push('Hidden: the party hasn\'t found it out yet.');
    const clashes = TRAIT_IDS.filter((o) => o !== id && (t.clashes?.includes(o) || TRAITS[o].clashes?.includes(id)));
    if (clashes.length) lines.push(`Doesn't go with ${clashes.map((o) => TRAITS[o].name).join(', ')}.`);
    if (this.mode === 'scout') {
      lines.push(t.kind === 'good' ? `The guild asks ${GUILD.scouting.traitRenown[t.rarity!]} renown more for it.` : 'Free: only good traits cost renown.');
    }
    if (block && !(this.draft.traits ?? []).includes(id)) lines.push(`\n${block}`);
    return lines.join('\n');
  }

  /** Add the trait, or take it away if they have it (with a toast for why it can't be added). */
  private toggleTrait(id: TraitId): void {
    const d = this.draft;
    const list = d.traits ?? [];
    if (list.includes(id)) setTraits(d, list.filter((t) => t !== id));
    else {
      const block = traitPickBlock(list, id, d.level);
      if (block) return toast(this, block, COLORS.bad);
      setTraits(d, [...list, id]);
    }
    this.render();
  }

  private traitsPage(L: Phaser.GameObjects.Container): void {
    const d = this.draft;
    const list = d.traits ?? [];
    const n = list.length;
    const head = text(this, 24, 66, `Traits ${n}/${MAX_TRAITS}`, { fontSize: '18px', color: COLORS.gold });
    L.add(head);
    L.add(text(this, 24 + head.width + 10, 70, '· one battle and one non-battle, then a third of either', { fontSize: '13px', color: COLORS.dim }));
    L.add(button(this, 24, 96, 150, 28, `Battle (${list.filter((t) => traitCategory(t) === 'battle').length})`, () => {
      this.traitTab = 'battle';
      this.render();
    }, { selected: this.traitTab === 'battle', fontSize: 13 }));
    L.add(button(this, 180, 96, 150, 28, `Non-Battle (${list.filter((t) => traitCategory(t) === 'life').length})`, () => {
      this.traitTab = 'life';
      this.render();
    }, { selected: this.traitTab === 'life', fontSize: 13 }));
    L.add(button(this, 412, 96, 100, 28, 'Roll Traits', () => {
      setTraits(d, rollTraits(d.level, Math.random));
      this.render();
    }, { fontSize: 13, ...this.hoverTip(() => 'Roll 1 to 3 traits, the way a new adventurer gets theirs.') }));
    L.add(button(this, 520, 96, 100, 28, 'Clear', () => {
      setTraits(d, []);
      this.render();
    }, { fontSize: 13, enabled: n > 0 }));

    // Left: the tab's traits as toggles, a row (or two) per group with its name beside it; a stripe shows the kind.
    const cols = 4;
    const bw = 116;
    const bh = 26;
    const bx = 140;
    let y = 136;
    for (const g of TRAIT_GROUPS.filter((x) => x.category === this.traitTab)) {
      const ids = TRAIT_IDS.filter((t) => TRAITS[t].group === g.id);
      if (!ids.length) continue;
      L.add(text(this, 24, y + 4, g.name, { fontSize: '12px', color: COLORS.dim, wordWrap: { width: bx - 30 } }));
      ids.forEach((id, i) => {
        const t = TRAITS[id];
        const has = list.includes(id);
        const block = has ? null : traitPickBlock(list, id, d.level);
        const b = button(this, bx + (i % cols) * (bw + 4), y + Math.floor(i / cols) * (bh + 4), bw, bh, t.name, () => this.toggleTrait(id), {
          // Long names a size smaller, clear of the stripe.
          selected: has, enabled: has || !block, fontSize: t.name.length >= 13 ? 12 : 13, ...this.hoverTip(() => this.traitInfo(id, block)),
        });
        b.add(this.add.rectangle(4, 5, 3, bh - 10, hex(traitKindColor(t.kind))).setOrigin(0).setAlpha(has || !block ? 1 : 0.4));
        L.add(b);
      });
      y += Math.ceil(ids.length / cols) * (bh + 4) + 8;
    }
    L.add(text(this, 24, y + 2, '▌Good  ', { fontSize: '12px', color: COLORS.good }));
    L.add(text(this, 84, y + 2, '▌Mixed  ', { fontSize: '12px', color: COLORS.gold }));
    L.add(text(this, 150, y + 2, '▌Bad', { fontSize: '12px', color: COLORS.bad }));
    // A set that breaks the split (a trait taken away from the middle of it) can't be kept.
    const wrong = traitListBlock(list);
    if (wrong) L.add(text(this, 220, y + 2, wrong, { fontSize: '12px', color: COLORS.bad, wordWrap: { width: 400 } }));

    // Right: what the chosen traits do.
    const X = 636;
    const W = 300;
    L.add(panel(this, X, 66, W, 482));
    L.add(text(this, X + 12, 74, 'Chosen Traits', { fontSize: '15px', color: COLORS.dim }));
    let ty = 100;
    const entry = (name: string, color: string, sub: string, desc: string) => {
      L.add(text(this, X + 12, ty, name, { fontSize: '15px', color }));
      L.add(text(this, X + 12, ty + 19, sub, { fontSize: '11px', color: COLORS.dim }));
      const body = text(this, X + 12, ty + 34, desc, { fontSize: '12px', wordWrap: { width: W - 24 }, lineSpacing: 2 });
      L.add(body);
      ty += 42 + body.height;
    };
    for (const id of list) {
      const t = TRAITS[id];
      const cost = this.mode === 'scout' && t.kind === 'good' ? ` · ${GUILD.scouting.traitRenown[t.rarity!]} Renown` : '';
      const cat = TRAIT_CATEGORIES.find((c) => c.id === traitCategory(id))!.name;
      entry(t.name, traitKindColor(t.kind), `${cat} · ${TRAIT_KIND_NAMES[t.kind]}${t.rarity ? `, ${TRAIT_RARITY_NAMES[t.rarity]}` : ''}${cost}${isHiddenTrait(d, id) ? ' · Hidden' : ''}`, t.description);
    }
    if (!n) {
      const none = text(this, X + 12, ty, 'None yet. Most traits help in one way and cost in another; good ones only help, bad ones only hurt.', { fontSize: '12px', color: COLORS.dim, wordWrap: { width: W - 24 } });
      L.add(none);
      ty += none.height + 12;
    }
    if (this.mode === 'scout') {
      L.add(text(this, X + 12, 520, `Good Traits: ${traitsCost(d)} Renown`, { fontSize: '13px', color: COLORS.gold }));
    }
  }

  // ---- Skills page: the weapon's skills, the skill boards, passives and Body ----------------------------------

  /** Where the Skills page's tabs and boards sit (below the title, above the bottom buttons). */
  private static readonly BOARD = { x: 24, y: 100, w: 912, h: 450 };

  private skillsPage(L: Phaser.GameObjects.Container): void {
    const d = this.draft;
    this.input.mouse?.disableContextMenu();
    // Tabs: the weapon, the classes (whole-class boards), Passives, Body.
    const tabs = [{ id: 'weapon', name: 'Weapon' }, ...SKILL_TABS, { id: 'passives', name: 'Passives' }, { id: 'body', name: 'Body' }];
    tabs.forEach((t, i) => L.add(button(this, 24 + i * 92, 62, 88, 30, t.name, () => {
      this.tab = t.id;
      this.picked = null;
      this.render();
    }, { selected: this.tab === t.id, fontSize: 14 })));
    // Points, and Reset All (unlearn everything; Cancel still undoes it).
    const points = skillPoints(d);
    const free = freePoints(d);
    L.add(button(this, 846, 62, 90, 28, 'Reset All', () => this.resetPoints(), { fontSize: 13, enabled: pointsUsed(d) > 0 }));
    const pts = text(this, 836, 61, `Skill Points ${pointsUsed(d)}/${points}`, { fontSize: '15px', color: free > 0 ? COLORS.gold : COLORS.dim, fontStyle: 'bold' }).setOrigin(1, 0);
    L.add(pts);
    if (free > 0) L.add(text(this, 836, 79, `(${free} to spend)`, { fontSize: '12px', color: COLORS.dim }).setOrigin(1, 0));
    const B = CharacterCreatorScene.BOARD;
    if (this.tab === 'weapon') this.weaponTab(L);
    else if (this.tab === 'passives') this.passiveTab(L);
    else if (this.tab === 'body') this.bodyTab(L);
    else {
      const touch = usingTouch();
      // Hint, or on touch the buttons for the picked skill.
      if (touch) {
        const id = this.picked;
        L.add(button(this, 490, 62, 80, 28, 'Unlearn', () => id && this.unlearnTree(id), { fontSize: 13, enabled: !!id && !unlearnBlock(d, id) }));
        L.add(button(this, 576, 62, 80, 28, 'Learn', () => id && this.learnTree(id), { fontSize: 13, enabled: !!id && !learnBlock(d, id) }));
      } else {
        L.add(text(this, 490, 70, 'click to learn · right-click to unlearn', { fontSize: '11px', color: COLORS.dim }));
      }
      drawSkillBoard(this, L, d, this.tab, B, {
        hover: (id) => this.nodeTip(id),
        out: () => this.hideTip(),
        learn: (id) => this.learnTree(id),
        unlearn: (id) => this.unlearnTree(id),
        pick: (id) => {
          this.picked = id;
          this.render();
          this.nodeTip(id);
        },
      }, { canSpend: free > 0, touch, picked: this.picked });
    }
  }

  /** Learn a tree skill (or its next rank) on the board; the reason it can't, if it can't. */
  private learnTree(id: string): void {
    const why = learnBlock(this.draft, id);
    if (why) return toast(this, why, COLORS.bad);
    learnSkill(this.draft, id);
    this.render();
    this.nodeTip(id);
  }

  /** Unlearn a rank of a tree skill on the board; the reason it can't, if it can't. */
  private unlearnTree(id: string): void {
    const why = unlearnBlock(this.draft, id);
    if (why) return toast(this, why, COLORS.bad);
    unlearnSkill(this.draft, id);
    this.render();
    this.nodeTip(id);
  }

  /** A board skill's tooltip: rank, what it upgrades or is a choice with, what it does at this rank, what it needs. */
  private nodeTip(id: string): void {
    const d = this.draft;
    const s = SKILLS[id];
    const rank = rankOf(d, id);
    // What it does at the rank owned (or rank 1), an upgrade with what it takes from the rank of its original.
    const shown = rankedSkill({ skillIds: rank ? d.skillIds : [...d.skillIds, id], skillRanks: d.skillRanks }, id);
    const lines = [`${s.name}    ${s.maxRank > 1 ? `Rank ${rank} of ${s.maxRank}` : rank ? 'Learned' : 'Not Learned'}`];
    const rivals = s.choice ? TREE_SKILLS.filter((o) => o !== id && SKILLS[o].choice === s.choice).map((o) => SKILLS[o].name) : [];
    if (s.upgradeOf) lines.push(`Upgrade: Replaces ${SKILLS[s.upgradeOf].name}${rivals.length ? ` · Or ${rivals.join(' · Or ')}` : ''}`);
    else if (rivals.length) lines.push(`Pick One: Or ${rivals.join(' · Or ')}`);
    const up = learnedUpgrade(d, id);
    if (up) lines.push(`Replaced by ${SKILLS[up].name} (its points stay spent)`);
    lines.push('', s.description, '', skillStatText(shown));
    if (rank && rank < s.maxRank) {
      const next = rankedSkill({ skillIds: d.skillIds, skillRanks: { ...(d.skillRanks ?? {}), [id]: rank + 1 } }, id);
      lines.push('', `Rank ${rank + 1}:`, skillStatText(next));
    }
    // Requirements: its level and the skills it needs, each marked met or not.
    const needs = Object.entries(prerequisites(SKILLS, s)).map(([o, r]) => `${needText(o, r)}${r <= 1 ? ', Any Rank' : ''}`);
    const met = s.level <= d.level && !Object.keys(unmetNeeds(d, id)).length;
    lines.push('', `Needs Lv ${s.level}${needs.length ? ` and ${needs.join(' and ')}` : ''} (${met ? 'Met' : 'Not Met'})`);
    const why = rank < s.maxRank ? learnBlock(d, id) : null;
    if (why && met) lines.push(why);
    this.tooltip.show(lines.join('\n'), this.diagram(shown, 80));
  }

  /** The Weapon tab: what the weapon gives, and the basic abilities everyone has, with the hovered one in full. */
  private weaponTab(L: Phaser.GameObjects.Container): void {
    const d = this.draft;
    const B = CharacterCreatorScene.BOARD;
    L.add(panel(this, B.x, B.y, 444, B.h));
    L.add(text(this, B.x + 12, B.y + 8, 'Weapon Skills', { fontSize: '15px', color: COLORS.gold }));
    L.add(text(this, B.x + 432, B.y + 10, weaponName(d), { fontSize: '12px', color: COLORS.dim }).setOrigin(1, 0));
    const items: ScrollItem[] = [];
    const skillItem = (sid: string) => items.push(this.skillRow(sid));
    gearSkills(d).forEach(skillItem);
    items.push({ height: 22, obj: this.add.container(0, 0, [text(this, 0, 4, 'Basic Abilities (everyone)', { fontSize: '13px', color: COLORS.gold })]) });
    BASIC_SKILLS.forEach(skillItem);
    this.skillList = new ScrollList(this, B.x + 8, B.y + 32, 430, B.h - 40, 8, 'weapon');
    this.skillList.setItems(items, 'keep');
    this.detail = this.add.container(0, 0);
    L.add(this.detail);
    this.showDetail(this.focus ? SKILLS[this.focus] : null);
  }

  /** A weapon skill or basic ability in the Weapon tab's list: name, numbers and a small range diagram. Hover for the details panel. */
  private skillRow(sid: string): { obj: Phaser.GameObjects.Container; height: number } {
    const s = SKILLS[sid];
    const c = this.add.container(0, 0);
    // The icon, as this weapon draws it, before the name.
    const icon = skillIconImage(this, 11, 10, 22, sid, weaponOf(this.draft)?.id);
    if (icon) c.add(icon);
    const name = text(this, icon ? 28 : 0, 0, s.name, { fontSize: '15px' }).setInteractive();
    name.on('pointerover', () => this.showDetail(s));
    c.add(name);
    const stats = text(this, 0, 24, skillStatText(s), { fontSize: '12px', color: COLORS.dim, wordWrap: { width: 330 }, lineSpacing: 1 });
    c.add(stats);
    const mini = this.diagram(s, 56);
    mini.container.setPosition(418 - mini.size, 2);
    c.add(mini.container);
    return { obj: c, height: Math.max(31 + stats.height, mini.size + 6) };
  }

  /** The Weapon tab's details panel: a skill's name, numbers, description and a big range diagram. */
  private showDetail(s: SkillDef | null): void {
    if (!this.detail?.active) return;
    this.detail.removeAll(true);
    this.focus = s?.id ?? null;
    const D = this.detail;
    const B = CharacterCreatorScene.BOARD;
    const x = B.x + 456, w = B.w - 456, tx = x + 14, tw = w - 28;
    D.add(panel(this, x, B.y, w, B.h));
    if (!s) {
      D.add(text(this, x + w / 2, B.y + B.h / 2, usingTouch() ? 'Tap a skill to see\nits details here.' : 'Hover a skill to see\nits details here.', { color: COLORS.dim, align: 'center', fontSize: '14px' }).setOrigin(0.5));
      return;
    }
    // The icon (as the draft's weapon draws it) before the name.
    const icon = skillIconImage(this, tx + 16, B.y + 23, 30, s.id, weaponOf(this.draft)?.id, COLORS.gold);
    if (icon) D.add(icon);
    const title = text(this, icon ? tx + 40 : tx, B.y + 10, s.name, { fontSize: '20px', color: COLORS.gold, wordWrap: { width: icon ? tw - 40 : tw } });
    D.add(title);
    const desc = text(this, tx, Math.max(B.y + 42, B.y + 16 + title.height), s.description, { fontSize: '13px', color: COLORS.dim, wordWrap: { width: tw } });
    D.add(desc);
    const stats = text(this, tx, desc.y + 8 + desc.height, skillStatText(s), { fontSize: '13px', wordWrap: { width: tw }, lineSpacing: 3 });
    D.add(stats);
    const top = desc.y + 20 + desc.height + stats.height;
    const room = B.y + B.h - 10 - top;
    if (room > 60) {
      const dia = this.diagram(s, Math.min(200, room));
      dia.container.setPosition(x + w / 2 - dia.size / 2, top + (room - dia.size) / 2);
      D.add(dia.container);
    }
  }

  /** The Passives tab: a slot opens at each of PASSIVE_LEVELS (a skill point each); click a passive to slot or unslot it. */
  private passiveTab(L: Phaser.GameObjects.Container): void {
    const d = this.draft;
    const B = CharacterCreatorScene.BOARD;
    L.add(panel(this, B.x, B.y, B.w, B.h));
    const slots = passiveSlots(d);
    const picked = d.passiveIds ?? [];
    const head = text(this, B.x + 14, B.y + 10, `Passive Slots ${picked.length}/${slots}`, { fontSize: '15px', color: slots > picked.length ? COLORS.gold : COLORS.dim, fontStyle: 'bold' });
    L.add(head);
    L.add(text(this, head.x + head.width + 12, B.y + 13, `one slot opens at each of levels ${PASSIVE_LEVELS.join(', ')} · each costs a skill point · click a passive to slot it`, { fontSize: '11px', color: COLORS.dim }));
    // The slots.
    const n = PASSIVE_LEVELS.length;
    const slotW = (B.w - 28 - (n - 1) * 12) / n;
    PASSIVE_LEVELS.forEach((lv, i) => {
      const x = B.x + 14 + i * (slotW + 12), y = B.y + 36;
      const id = picked[i];
      const open = lv <= d.level;
      const next = open && !id && picked.length === i;
      const r = this.add.rectangle(x, y, slotW, 44, id ? COLORS.selected : open ? COLORS.panelLight : COLORS.panelDeep).setOrigin(0)
        .setStrokeStyle(next ? 2 : 1.5, next || id ? COLORS.accent : COLORS.border);
      L.add(r);
      if (next) addGlow(r, 2);
      if (id) {
        const icon = skillIconImage(this, x + 22, y + 22, 26, id);
        if (icon) L.add(icon);
        L.add(text(this, x + 42, y + 6, `Slot ${i + 1} · ${SKILLS[id].name}`, { fontSize: '13px', fontStyle: 'bold' }));
        L.add(text(this, x + 42, y + 24, 'Click it below to take it out', { fontSize: '11px', color: COLORS.dim }));
      } else {
        L.add(text(this, x + 14, y + 6, `Slot ${i + 1} · Lv ${lv}`, { fontSize: '13px', fontStyle: 'bold', color: open ? COLORS.text : COLORS.faint }));
        L.add(text(this, x + 14, y + 24, open ? 'Open: Pick a Passive' : `Opens at Lv ${lv}`, { fontSize: '11px', color: open ? COLORS.gold : COLORS.faint }));
      }
    });
    // The passives, five to a row: icon and name along the top of each card, what it does under them.
    const cols = 5, gap = 8;
    const cardW = (B.w - 28 - (cols - 1) * gap) / cols;
    const cardH = 110;
    const canAdd = slots > picked.length && freePoints(d) > 0;
    PASSIVE_SKILLS.forEach((sid, i) => {
      const s = SKILLS[sid];
      const x = B.x + 14 + (i % cols) * (cardW + gap), y = B.y + 96 + Math.floor(i / cols) * (cardH + gap);
      const on = picked.includes(sid);
      const usable = on || canAdd;
      const r = this.add.rectangle(x, y, cardW, cardH, on ? COLORS.selected : usable ? COLORS.panelLight : COLORS.panelDeep).setOrigin(0)
        .setStrokeStyle(on ? 2 : 1.5, on ? COLORS.accent : COLORS.border);
      L.add(r);
      if (on) addGlow(r, 2);
      const g = this.add.graphics();
      g.lineStyle(1.5, COLORS.border, 1).strokeRect(x + 7, y + 6, 26, 26);
      L.add(g);
      const icon = skillIconImage(this, x + 20, y + 19, 21, sid, undefined, usable ? COLORS.text : COLORS.faint);
      if (icon) L.add(icon);
      L.add(text(this, x + 40, y + 19, s.name, { fontSize: '13px', fontStyle: 'bold', color: usable ? COLORS.text : COLORS.faint }).setOrigin(0, 0.5));
      const desc = text(this, x + 8, y + 35, s.description, { fontSize: '10px', color: COLORS.dim, wordWrap: { width: cardW - 14 }, lineSpacing: 0 });
      // A long description is cut at the card's edge with "…" (the tooltip has all of it).
      for (let words = s.description.split(' '); desc.getWrappedText().length > 5 && words.length > 1;) {
        words = words.slice(0, -1);
        desc.setText(`${words.join(' ').replace(/[,.:(]+$/, '')}…`);
      }
      L.add(desc);
      r.setInteractive({ useHandCursor: true });
      r.on('pointerover', () => this.tooltip.show(`${s.name}${on ? ' (Slotted)' : ''}\n\n${s.description}`));
      r.on('pointerout', () => this.hideTip());
      r.on('pointerup', () => this.togglePassive(sid));
    });
  }

  private togglePassive(id: string): void {
    const d = this.draft;
    const picked = d.passiveIds ?? [];
    const slots = passiveSlots(d);
    if (picked.includes(id)) d.passiveIds = picked.filter((s) => s !== id);
    else if (!slots) return toast(this, `The first passive slot opens at level ${PASSIVE_LEVELS[0]}.`, COLORS.bad);
    else if (picked.length >= slots) return toast(this, `All ${slots} passive slot${slots === 1 ? ' is' : 's are'} in use. Remove a passive first.`, COLORS.bad);
    else if (freePoints(d) <= 0) return toast(this, 'No skill points left. Unlearn a skill or a Body point first.', COLORS.bad);
    else d.passiveIds = [...picked, id];
    if (!d.passiveIds?.length) delete d.passiveIds;
    this.render();
  }

  /** The Body tab: put skill points into stats (each adds twice the stat's base growth per level), and the stats they make. */
  private bodyTab(L: Phaser.GameObjects.Container): void {
    const d = this.draft;
    const B = CharacterCreatorScene.BOARD;
    const cap = maxBodyRank(d.level);
    const free = freePoints(d);
    L.add(panel(this, B.x, B.y, B.w, B.h));
    const head = text(this, B.x + 14, B.y + 10, 'Body Training', { fontSize: '15px', color: COLORS.gold, fontStyle: 'bold' });
    L.add(head);
    L.add(text(this, head.x + head.width + 12, B.y + 13, `each point trains a stat by 2 levels of base growth · max ${cap} per stat at Lv ${d.level} (level / 3, rounded up)`, { fontSize: '11px', color: COLORS.dim }));
    const rowsW = 600, rowH = 58;
    bodyStats().forEach((k, i) => {
      const x = B.x + 14, y = B.y + 38 + i * (rowH + 6);
      const n = d.body?.[k] ?? 0;
      const gain = bodyGain(k);
      const info = STAT_INFO[k];
      const row = this.add.rectangle(x, y, rowsW, rowH, n ? COLORS.selected : COLORS.panelLight, n ? 0.9 : 0.6).setOrigin(0).setStrokeStyle(1.5, n ? COLORS.accent : COLORS.border);
      L.add(this.tip(row, () => `${info.name} (${info.short})\n${info.description}\n\nEach point: +${gain} ${info.short} (2 x base growth ${STAT_CONFIG.growthPerLevel[k]}).\n${n ? `Trained ${n}: +${gain * n} ${info.short}.` : 'Not trained yet.'}\nMax rank ${cap} at level ${d.level}.`));
      L.add(text(this, x + 12, y + 10, info.name, { fontSize: '15px', fontStyle: 'bold' }));
      L.add(text(this, x + 12, y + 32, `+${gain} ${info.short} Each`, { fontSize: '12px', color: COLORS.dim }));
      const g = this.add.graphics();
      L.add(g);
      for (let r = 0; r < cap; r++) diamond(g, x + 190 + r * 15, y + rowH / 2, 5, r < n, r < n ? COLORS.accent : hex(COLORS.dim));
      L.add(text(this, x + 190 + cap * 15 + 6, y + rowH / 2, `${n}/${cap}`, { fontSize: '13px', color: n ? COLORS.gold : COLORS.dim }).setOrigin(0, 0.5));
      L.add(text(this, x + 410, y + rowH / 2, n ? `+${gain * n} ${info.short}` : 'Not Trained', { fontSize: '13px', color: n ? COLORS.good : COLORS.dim }).setOrigin(0, 0.5));
      L.add(button(this, x + rowsW - 72, y + rowH / 2 - 14, 28, 28, '−', () => this.invest(k, -1), { fontSize: 16, enabled: n > 0 }));
      L.add(button(this, x + rowsW - 38, y + rowH / 2 - 14, 28, 28, '+', () => this.invest(k, 1), { fontSize: 16, enabled: free > 0 && n < cap }));
    });
    // The stats they make (before gear), with what Body adds.
    const sx = B.x + 14 + rowsW + 14, sw = B.x + B.w - 14 - sx;
    L.add(panel(this, sx, B.y + 38, sw, 6 * (rowH + 6) - 6));
    L.add(text(this, sx + 12, B.y + 48, `Stats at Lv ${d.level}`, { fontSize: '14px', fontStyle: 'bold' }));
    L.add(text(this, sx + 12, B.y + 66, '(before gear)', { fontSize: '11px', color: COLORS.dim }));
    const base = levelStats(d.level, d.talents);
    const bonus = bodyBonus(d.body);
    bodyStats().forEach((k, i) => {
      const y = B.y + 92 + i * 30;
      L.add(text(this, sx + 12, y, STAT_INFO[k].name, { fontSize: '14px' }));
      const add = bonus[k] ?? 0;
      const v = text(this, sx + sw - 12, y, String(base[k] + add), { fontSize: '14px' }).setOrigin(1, 0);
      L.add(v);
      if (add) L.add(text(this, v.x - v.width - 6, y + 1, `(+${add})`, { fontSize: '12px', color: COLORS.good }).setOrigin(1, 0));
    });
  }

  private invest(k: StatKey, delta: number): void {
    const d = this.draft;
    const n = (d.body?.[k] ?? 0) + delta;
    if (delta > 0 && freePoints(d) <= 0) return toast(this, 'No skill points left. Unlearn a skill or a Body point first.', COLORS.bad);
    if (n < 0) return;
    if (delta > 0 && n > maxBodyRank(d.level)) return toast(this, `${STAT_INFO[k].name} is at its max rank (${maxBodyRank(d.level)}) for level ${d.level}.`, COLORS.bad);
    d.body = { ...(d.body ?? {}), [k]: n };
    if (!n) delete d.body[k];
    if (!Object.keys(d.body).length) delete d.body;
    this.render();
  }

  /** Sex, skin, face, hair and colours, then a preview with the stats beside it. */
  private lookPickers(L: Phaser.GameObjects.Container): void {
    const d = this.draft;
    const look = d.appearance.look!;
    const setLook = (patch: Partial<Look>) => {
      d.appearance.look = fixLook({ ...look, ...patch });
      this.render();
    };
    const label = (y: number, t: string) => L.add(text(this, 24, y + 3, t, { color: COLORS.dim, fontSize: '13px' }));
    const swatch = (x: number, y: number, w: number, h: number, color: string, selected: boolean, info: string, onPick: () => void) => {
      const r = this.add.rectangle(x, y, w, h, hex(color)).setOrigin(0).setStrokeStyle(3, selected ? COLORS.accent : COLORS.border);
      this.tip(r, () => info).on('pointerup', onPick);
      r.input!.cursor = 'pointer';
      L.add(r);
    };
    label(128, 'Sex');
    SEXES.forEach((sex, i) => L.add(button(this, 100 + i * 108, 128, 104, 24, SEX_NAMES[sex], () => setLook({ sex }), { selected: look.sex === sex, fontSize: 13 })));
    label(158, 'Skin');
    SKIN_TONES.forEach((skin, i) => swatch(100 + i * 36, 158, 32, 22, SKIN_HEX[skin], look.skin === skin, `Skin: ${SKIN_NAMES[skin]}`, () => setLook({ skin })));
    // Expressions, four to a row.
    label(188, 'Face');
    for (let f = 1; f <= FACE_COUNT; f++) {
      L.add(button(this, 100 + ((f - 1) % 4) * 54, 188 + Math.floor((f - 1) / 4) * 25, 50, 22, FACE_NAMES[look.sex][f - 1], () => setLook({ face: f }), { selected: look.face === f, fontSize: 11 }));
    }
    let y = 188 + Math.ceil(FACE_COUNT / 4) * 25 + 2;
    label(y, 'Face Shape');
    (['narrow', 'normal', 'wide'] as const).forEach((faceShape, i) => L.add(button(this, 100 + i * 72, y, 68, 22, FACE_SHAPE_NAMES[faceShape], () => setLook({ faceShape }), {
      selected: (look.faceShape ?? 'normal') === faceShape, fontSize: 12,
    })));
    y += 28;
    label(y, 'Hair');
    const styles = HAIR_STYLES[look.sex];
    const hairY = y;
    styles.forEach((hair, i) => L.add(button(this, 100 + (i % 2) * 108, hairY + Math.floor(i / 2) * 25, 104, 22, HAIR_NAMES[hair], () => setLook({ hair }), {
      selected: look.hair === hair, fontSize: 12,
    })));
    // The rows below the hair buttons move down as the sex's hair list grows.
    y += Math.ceil(styles.length / 2) * 25 + 2;
    if (look.sex === 'male') {
      label(y, 'Facial Hair');
      // Sized to their labels so the row spans the same width as the hair buttons above.
      const widths = [38, 50, 44, 68];
      let x = 100;
      FACIAL_HAIR.forEach((facial, i) => {
        L.add(button(this, x, y, widths[i], 22, FACIAL_HAIR_NAMES[facial], () => setLook({ facial }), { selected: (look.facial ?? 'none') === facial, fontSize: 11 }));
        x += widths[i] + 4;
      });
      y += 28;
    }
    label(y, 'Hair Color');
    HAIR_COLORS.forEach((hc, i) => swatch(100 + i * 30, y, 26, 20, HAIR_HEX[hc], look.hairColor === hc, `Hair: ${HAIR_COLOR_NAMES[hc]}`, () => setLook({ hairColor: hc })));
    y += 28;
    label(y, 'Clothes');
    PALETTE.forEach((color, i) => swatch(100 + i * 27, y, 24, 20, color, d.appearance.color === color, 'Clothes and the disc you stand on', () => {
      d.appearance.color = color;
      this.render();
    }));
    // Random: a new look; for a character being made, a new name and traits too.
    L.add(button(this, 236, 66, 78, 22, 'Random', () => {
      d.appearance.look = randomLook(Math.random, look.sex);
      d.appearance.color = PALETTE[Math.floor(Math.random() * PALETTE.length)];
      if (this.mode !== 'edit') {
        d.name = randomName(d.appearance.look.sex, Math.random);
        this.nameInput.value = d.name;
        d.traits = rollTraits(d.level, Math.random);
      }
      this.render();
    }, { fontSize: 12, ...this.hoverTip(() => this.mode !== 'edit' ? 'A random name, look and traits.' : 'A random look.') }));

  }

  /** Unlearn every tree skill and passive, and refund every Body point. */
  private resetPoints(): void {
    const d = this.draft;
    const n = pointsUsed(d);
    if (!n) return;
    d.skillIds = [];
    delete d.skillRanks;
    delete d.passiveIds;
    delete d.body;
    toast(this, `Reset: ${n} skill point${n === 1 ? '' : 's'} back to spend.`, COLORS.good);
    this.render();
  }

  private leave(): void {
    if (this.mode === 'scout') this.scene.start('Guild', { tab: 'master' });
    else if (this.mode === 'main') this.scene.start('Campaign', { mode: 'new', campaign: this.campaign });
    else if (this.mode === 'demo' || this.mode === 'demoEdit') this.scene.start('DemoCamp');
    else this.scene.start('Party', { selected: this.draft.id });
  }

  private confirm(): void {
    const d = this.draft;
    // Nobody starts out with an off hand their weapon leaves no hand for.
    if (this.mode !== 'edit' && bothHands(d)) d.offhand = null;
    d.name = this.nameInput.value.trim();
    if (!d.name) return toast(this, 'Give your character a name.', COLORS.bad);
    const traitErr = this.canPickTraits ? traitListBlock(d.traits ?? []) : null;
    if (traitErr) return toast(this, `${traitErr} See the Traits page.`, COLORS.bad);
    if (this.mode === 'main') {
      const partyName = (this.partyInput?.value ?? this.partyName).trim();
      if (!partyName) return toast(this, 'Give your party a name.', COLORS.bad);
      session.state = newCampaign(d, partyName, Math.random, this.campaign);
      session.dirty = true;
      this.scene.start('City');
      return;
    }
    if (this.mode === 'scout') {
      const err = commissionRecruit(requireState(), d);
      if (err) return toast(this, err, COLORS.bad);
      markDirty();
      this.scene.start('Guild', { tab: 'master' });
      return;
    }
    if (this.mode === 'demo' || this.mode === 'demoEdit') {
      const party = requireDemo().party;
      if (this.mode === 'demo') {
        party.push(d);
        partyChanged(requireDemo());
      } else party[party.findIndex((c) => c.id === d.id)] = d;
      this.scene.start('DemoCamp');
      return;
    }
    const party = requireState().party;
    party[party.findIndex((c) => c.id === d.id)] = d;
    markDirty();
    this.scene.start('Party', { selected: d.id });
  }
}
