import Phaser from 'phaser';
import { gainFor } from '../game/campaign';
import { GEAR_DEFS, xpToNext } from '../data/content';
import { GEAR_KINDS, STAT_INFO, isGearItem, type Character, type Gear, type GearItem, type GearKind, type LootItem } from '../data/types';
import { penLine, statText } from '../game/battle';
import { deriveStats, displaced, skillShift, wear } from '../game/character';
import { piecesText } from '../game/gifts';
import { KIND_NAMES, armorName, armorOf, figureKit, gearKindLine, gearName, gearSkillLine, gearStatLines, offhandBlock, resaleValue, slotName, weaponName, weaponOf } from '../game/gear';
import { equipItem, itemName, isAway, itemsFor, itemValue, itemXp, madeFor, sortItems, stacks, statChanges, useEssences } from '../game/inventory';
import { markDirty, requireState, session } from '../game/session';
import { cargoOver, cargoText, itemKg } from '../game/cargo';
import { noteReveals } from '../game/city';
import { orderEtas } from '../game/smithy';
import { MEMBER_LABEL, memberColor, cityHeader, memberKind } from '../ui/hud';
import { COLORS, HEIGHT, ScrollList, Tooltip, WIDTH, button, clearScene, fitLine, figure, panel, setupCamera, swiped, text, usingTouch, toast, type ScrollItem } from '../ui/widgets';

/** Name color by quality: Crude grey, Common plain, Fine green, Masterwork gold. */
const qualityColor = (q: string) => ({ crude: COLORS.grey, fine: COLORS.good, masterwork: COLORS.gold })[q] ?? COLORS.text;

/** How tall each of the member's three equipment slots is. */
const SLOT_H = 118;

/** The stash's tabs: everything, a gear kind, or loot (materials, trophies, essences and valuables). */
type StashFilter = 'all' | GearKind | 'loot';
const FILTERS: { id: StashFilter; name: string; w: number }[] = [
  { id: 'all', name: 'All', w: 36 },
  { id: 'weapon', name: 'Weapons', w: 56 },
  { id: 'offhand', name: 'Off Hands', w: 62 },
  { id: 'armor', name: 'Armor', w: 46 },
  { id: 'loot', name: 'Loot', w: 40 },
];

/** Name colour and tag of each kind of loot. */
const LOOT_LOOK: Record<LootItem['kind'], { color: () => string; tag: string; what: string }> = {
  material: { color: () => COLORS.grey, tag: 'Material', what: 'Material: sell it at the marketplace.' },
  trophy: { color: () => COLORS.gold, tag: 'Trophy', what: 'Trophy: turn it in at the city gate for its value.' },
  essence: { color: () => COLORS.purple, tag: 'Essence', what: 'Essence: use it on a member for XP, or sell it at the marketplace.' },
  valuable: { color: () => COLORS.text, tag: 'Valuable', what: 'Valuable: sell it at the marketplace.' },
};

/** A piece's full description: what it is, what it sells for, base stats (at its quality), modifiers and skills. */
function gearLines(kind: GearKind, g: Gear): string[] {
  const def = GEAR_DEFS[kind][g.type];
  return def ? [`${gearKindLine(kind, g.type)} · Sells For: ${resaleValue(kind, g)} Gold`, ...gearStatLines(def, g.quality), ...gearSkillLine(kind, g.type)] : [];
}

/**
 * Equipment: who wears what, and the party's stash. Gear is made to fit one person (at the Smithy), so all there is to
 * equip here is another piece made for the main character; essences can be used on the member picked on the left. For a
 * member out on the road it's the travellers and what they carry instead (cargo.ts); those in the city and the stash are
 * apart from them.
 */
export class EquipmentScene extends Phaser.Scene {
  private selected = '';
  private filter: StashFilter = 'all';
  private tip!: Tooltip;

  constructor() {
    super('Equipment');
  }

  init(data: { selected?: string }): void {
    if (data.selected) this.selected = data.selected;
  }

  create(): void {
    if (!session.state) {
      this.scene.start('MainMenu');
      return;
    }
    setupCamera(this);
    this.input.keyboard?.on('keydown-ESC', () => this.back());
    this.render();
  }

  private back(): void {
    this.scene.start('Party', { selected: this.selected });
  }

  private member(): Character {
    const state = requireState();
    const c = state.party.find((m) => m.id === this.selected) ?? state.party.find((m) => m.id === state.mainId) ?? state.party[0];
    this.selected = c.id;
    return c;
  }

  private render(): void {
    clearScene(this);
    const state = requireState();
    cityHeader(this, state, 'Equipment');
    this.tip = new Tooltip(this, 360);
    button(this, WIDTH - 176, 74, 160, 34, 'Back to Party', () => this.back(), { fontSize: 14 });
    const c = this.member();
    const away = isAway(state, c);
    text(this, 20, 82, `${away ? 'What the party carries' : 'Gear only fits the person it was made for: the Smithy makes more'} · essences are used on the member picked · ${usingTouch() ? 'tap' : 'hover'} an item for more`, { fontSize: '12px', color: COLORS.dim });
    // What comes off a traveller has to be carried.
    if (away) text(this, WIDTH - 192, 82, `Cargo: ${cargoText(state)}`, { fontSize: '12px', color: cargoOver(state) ? COLORS.bad : COLORS.text }).setOrigin(1, 0);
    this.members();
    this.loadout(c);
    this.stash(c);
  }

  // ---- left: members ------------------------------------------------------------------

  private members(): void {
    const state = requireState();
    panel(this, 16, 110, 220, HEIGHT - 126);
    text(this, 28, 118, 'Members', { fontSize: '16px', color: COLORS.gold });
    const list = new ScrollList(this, 22, 142, 210, HEIGHT - 164, 4, 'members');
    // Those on the same side as the selected member: out on the road, or in the city.
    const away = isAway(state, this.member());
    list.setItems(state.party.filter((m) => isAway(state, m) === away).map((m): ScrollItem => ({
      height: 58,
      make: () => {
        const row = this.add.container(0, 0);
        const sel = m.id === this.selected;
        const bg = this.add.rectangle(0, 0, 200, 58, sel ? COLORS.selected : COLORS.panelLight, sel ? 1 : 0.5).setOrigin(0);
        bg.setInteractive({ useHandCursor: true }).on('pointerup', (p: Phaser.Input.Pointer) => {
          if (swiped(p)) return;
          this.selected = m.id;
          this.render();
        });
        row.add(bg);
        row.add(figure(this, 22, 54, 50, m.appearance, figureKit(m), { base: false }));
        row.add(text(this, 46, 4, m.name, { fontSize: '14px' }));
        row.add(text(this, 196, 6, MEMBER_LABEL[memberKind(m)], { fontSize: '10px', color: memberColor(memberKind(m)) }).setOrigin(1, 0));
        row.add(fitLine(text(this, 46, 23, weaponName(m), { fontSize: '11px', color: qualityColor(m.weapon?.quality ?? 'crude') }), 150, weaponName(m, true)));
        row.add(text(this, 46, 38, armorName(m), { fontSize: '11px', color: qualityColor(m.armor?.quality ?? 'crude') }));
        return row;
      },
    })), 'keep');
  }

  // ---- middle: the member's gear and stats ---------------------------------------------------

  private loadout(c: Character): void {
    const X = 244;
    panel(this, X, 110, 340, HEIGHT - 126);
    figure(this, X + 54, 236, 110, c.appearance, figureKit(c));
    text(this, X + 110, 120, c.name, { fontSize: '20px' });
    text(this, X + 110, 146, `Level ${c.level} · ${MEMBER_LABEL[memberKind(c)]}`, { fontSize: '12px', color: COLORS.dim });
    const st = deriveStats(c);
    const pen = penLine(st, '\n');
    text(this, X + 110, 166, [
      `HP ${st.health}   MP ${st.mana}`,
      `P.Atk ${st.pAtk}   M.Atk ${st.mAtk}`,
      `Armor ${statText('defense', st.defense)}   Move ${st.movement}`,
      ...(pen ? [pen] : []),
    ].join('\n'), { fontSize: '13px', lineSpacing: 3 });
    GEAR_KINDS.forEach((kind, i) => this.slot(c, kind, X + 12, 250 + i * (SLOT_H + 5)));
  }

  /** One equipment slot: what's in it and what it gives, with a way to the Smithy for another (in the city). */
  private slot(c: Character, kind: GearKind, x: number, y: number): void {
    const g = c[kind];
    panel(this, x, y, 316, SLOT_H, COLORS.panelLight);
    text(this, x + 10, y + 4, KIND_NAMES[kind], { fontSize: '11px', color: COLORS.dim });
    // A weapon that takes both hands takes up this slot too.
    const full = kind === 'offhand' ? offhandBlock(c) : null;
    const lines = { fontSize: '11px', lineSpacing: 1, wordWrap: { width: 296 } };
    if (g) {
      text(this, x + 10, y + 16, gearName(g, kind), { fontSize: '15px', color: qualityColor(g.quality) });
      text(this, x + 10, y + 35, gearLines(kind, g).join('\n'), lines);
    } else {
      const def = kind === 'weapon' ? weaponOf(c) : armorOf(c);
      const about = kind === 'offhand' ? [full ? `${full} An off hand goes with a one-handed weapon.` : 'This hand is free for a shield, a second dagger or a hand bow.']
        : [...(def ? gearStatLines(def).slice(1) : []), ...(kind === 'weapon' ? ['Skills: Basic Attack'] : [])];
      text(this, x + 10, y + 16, full ? slotName(c, 'weapon') : slotName(c, kind), { fontSize: '15px', color: COLORS.dim });
      text(this, x + 10, y + 35, about.join('\n'), { ...lines, color: COLORS.dim });
    }
    // What's being made for them.
    const state = requireState();
    const order = state.smithyOrders.find((o) => (o.owner ?? o.for) === c.id && o.kind === kind);
    if (order) {
      const eta = orderEtas(state)[order.id];
      text(this, x + 10, y + SLOT_H - 19, `On Order: ${gearName(order, kind)} (${eta ? `in ${eta} day${eta === 1 ? '' : 's'}` : 'ready'})`, { fontSize: '10px', color: COLORS.dim });
    }
    if (!isAway(state, c) && !full) button(this, x + 216, y + 4, 92, 26, 'Smithy', () => this.scene.start('Smithy', { for: c.id, kind }), { fontSize: 12 });
  }

  // ---- right: the stash, or what the party carries on the road ------------------------------------

  private stash(c: Character): void {
    const state = requireState();
    const X = 592;
    panel(this, X, 110, 352, HEIGHT - 126);
    const all = itemsFor(state, c);
    const away = isAway(state, c);
    text(this, X + 12, 118, `${away ? 'Carried' : 'Stash'} (${all.length})`, { fontSize: '16px', color: COLORS.gold });
    let fx = X + 92;
    FILTERS.forEach((f) => {
      button(this, fx, 116, f.w, 24, f.name, () => {
        this.filter = f.id;
        this.render();
      }, { selected: this.filter === f.id, fontSize: 10 });
      fx += f.w + 3;
    });
    const f = this.filter;
    const items = sortItems(all).filter((i) => f === 'all' || (f === 'loot' ? !isGearItem(i) : i.kind === f));
    const list = new ScrollList(this, X + 6, 148, 340, HEIGHT - 170, 4, `stash/${f}`);
    // Pieces made for this member one by one (they can put them on); the rest stacked ("Wolf Pelt ×3", "Crude Spear ×2").
    const theirs = items.filter((i): i is GearItem => isGearItem(i) && i.for === c.id);
    const others = stacks(items.filter((i) => isGearItem(i) && i.for !== c.id));
    const loot = stacks(items.filter((i): i is LootItem => !isGearItem(i)));
    list.setItems([
      ...theirs.map((item): ScrollItem => ({ height: 56, make: () => this.itemRow(item, c) })),
      ...others.map((st): ScrollItem => ({ height: 44, make: () => this.gearRow(st.item as GearItem, st.count, c) })),
      ...loot.map((st): ScrollItem => ({ height: 44, make: () => this.lootRow(st.item as LootItem, st.count, st.ids, c) })),
    ], 'keep');
    if (items.length === 0) {
      text(this, X + 176, 300, all.length ? 'Nothing of this kind.'
        : away ? 'The party carries no loot.\nWhat it takes from battles ends up here.' : 'The stash is empty.\nLoot from quests ends up here.', {
        color: COLORS.dim, align: 'center', fontSize: '13px',
      }).setOrigin(0.5);
    }
  }

  /** A stack of gear this member can't wear: looted, or made for someone else. */
  private gearRow(item: GearItem, count: number, c: Character): Phaser.GameObjects.Container {
    const row = this.add.container(0, 0);
    const owner = madeFor(requireState(), item);
    const each = count > 1 ? ' Each' : '';
    const bg = this.add.rectangle(0, 0, 330, 44, COLORS.panelLight, 0.35).setOrigin(0).setInteractive();
    bg.on('pointerover', () => this.tip.show([
      `${itemName(item)}${count > 1 ? ` ×${count}` : ''}`,
      ...gearLines(item.kind, item),
      `Weight: ${itemKg(item)} kg${each}`,
      '',
      owner ? `Made for ${owner.name}: it fits nobody else.` : 'It fits nobody in the party. Sell it at the Marketplace.',
    ].join('\n'))).on('pointerout', () => this.tip.hide());
    row.add(bg);
    row.add(text(this, 10, 5, `${itemName(item)}${count > 1 ? `  ×${count}` : ''}`, { fontSize: '14px', color: qualityColor(item.quality) }));
    row.add(text(this, 10, 25, `${KIND_NAMES[item.kind]} · ${itemValue(item)}g${count > 1 ? ' each' : ''}${this.weightNote(item, c, count)} · ${owner ? `Made for ${owner.name}` : 'Fits Nobody'}`, { fontSize: '11px', color: COLORS.dim }));
    return row;
  }

  /** A stack of loot: name, count and value. It can't be equipped; an essence can be used on the selected member. */
  private lootRow(item: LootItem, count: number, ids: string[], c: Character): Phaser.GameObjects.Container {
    const row = this.add.container(0, 0);
    const look = LOOT_LOOK[item.kind];
    // An essence's XP is what the campaign's Game Speed gives.
    const xp = gainFor(requireState(), itemXp(item));
    const each = count > 1 ? ' Each' : '';
    const all = (n: number) => (count > 1 ? ` (${n * count} in All)` : '');
    const tip = `${item.name}${count > 1 ? ` ×${count}` : ''}\n${look.what}\n${xp ? `XP: ${xp}${each}${all(xp)}\n` : ''}Value: ${item.value} Gold${each}${all(item.value)}\nWeight: ${itemKg(item)} kg${each}`;
    const bg = this.add.rectangle(0, 0, 330, 44, COLORS.panelLight, 0.35).setOrigin(0).setInteractive();
    bg.on('pointerover', () => this.tip.show(tip)).on('pointerout', () => this.tip.hide());
    row.add(bg);
    row.add(text(this, 10, 5, `${item.name}${count > 1 ? `  ×${count}` : ''}`, { fontSize: '14px', color: look.color() }));
    row.add(text(this, 10, 25, `${look.tag} · ${xp ? `${xp} XP or ` : ''}${item.value}g${count > 1 ? ' each' : ''}${this.weightNote(item, c, count)}`, { fontSize: '11px', color: COLORS.dim }));
    if (xp) {
      const use = (n: number) => {
        const r = useEssences(requireState(), c.id, ids.slice(0, n));
        if (typeof r === 'string') return toast(this, r, COLORS.bad);
        markDirty();
        this.tip.hide();
        toast(this, [`${c.name} +${r.xp} XP${r.levels ? `: Level ${c.level}!` : ''}`, ...noteReveals(requireState())].join('\n'), COLORS.good);
        this.render();
      };
      const hint = () => this.tip.show(`${tip}\n\nOn ${c.name}: Lv ${c.level}, ${c.xp}/${xpToNext(c.level)} XP`);
      if (count > 1) row.add(button(this, 228, 8, 54, 28, 'Use All', () => use(count), { fontSize: 12, onHover: hint, onOut: () => this.tip.hide() }));
      row.add(button(this, 286, 8, 40, 28, 'Use', () => use(1), { fontSize: 12, onHover: hint, onOut: () => this.tip.hide() }));
    }
    return row;
  }

  /** On the road, what the item weighs (" · 1.5 kg", or " · 1.5 kg each" for a stack). */
  private weightNote(item: GearItem | LootItem, c: Character, count = 1): string {
    return isAway(requireState(), c) ? ` · ${itemKg(item)} kg${count > 1 ? ' each' : ''}` : '';
  }

  /** A piece made for this member that they aren't wearing: what it would change, and Equip. */
  private itemRow(item: GearItem, c: Character): Phaser.GameObjects.Container {
    const row = this.add.container(0, 0);
    const bg = this.add.rectangle(0, 0, 330, 56, COLORS.panelLight, 0.5).setOrigin(0).setInteractive();
    bg.on('pointerover', () => this.tip.show(this.itemTip(item, c))).on('pointerout', () => this.tip.hide());
    row.add(bg);
    row.add(text(this, 10, 6, itemName(item), { fontSize: '14px', color: qualityColor(item.quality) }));
    row.add(text(this, 10, 26, `${gearKindLine(item.kind, item.type)} · ${itemValue(item)}g · Made for ${c.name}`, { fontSize: '11px', color: COLORS.dim }));
    const full = item.kind === 'offhand' ? offhandBlock(c) : null;
    // The biggest changes, each green (up) or red (down).
    const changes = statChanges(c, item).filter((s) => !['pPenPct', 'mPenPct', 'pPen', 'mPen'].includes(s.key)).slice(0, 4);
    if (!changes.length) row.add(text(this, 10, 40, full ? 'No Free Hand' : 'No Stat Change', { fontSize: '10px', color: COLORS.dim }));
    let cx = 10;
    for (const s of changes) {
      const d = s.after - s.before;
      const t = text(this, cx, 40, `${STAT_INFO[s.key].short} ${d > 0 ? '+' : ''}${d}`, { fontSize: '10px', color: d > 0 ? COLORS.good : COLORS.bad });
      row.add(t);
      cx += t.width + 8;
    }
    row.add(button(this, 250, 14, 70, 28, 'Equip', () => {
      const before = { ...c };
      const err = equipItem(requireState(), c.id, item.id);
      if (err) return toast(this, err, COLORS.bad);
      markDirty();
      this.tip.hide();
      this.render();
      const skills = skillShift(before, c);
      if (skills.length) toast(this, skills.join('\n'));
    }, { fontSize: 13, enabled: !full, onHover: () => this.tip.show(this.itemTip(item, c)), onOut: () => this.tip.hide() }));
    return row;
  }

  /** Tooltip: the item in full, and what it would change for the selected member. */
  private itemTip(item: GearItem, c: Character): string {
    const changes = statChanges(c, item);
    const about = [itemName(item), ...gearLines(item.kind, item), `Weight: ${itemKg(item)} kg`, ''];
    const full = item.kind === 'offhand' ? offhandBlock(c) : null;
    if (full) return [...about, full].join('\n');
    const then = { ...c };
    wear(then, item.kind, item);
    return [
      ...about,
      `On ${c.name} (in place of ${piecesText(displaced(c, item.kind, item.type)) || slotName(c, item.kind)}):`,
      ...(changes.length ? changes.map((s) => `• ${STAT_INFO[s.key].short} ${s.before} → ${s.after}`) : ['• No stat changes']),
      ...skillShift(c, then).map((s) => `• ${s}`),
    ].join('\n');
  }
}
