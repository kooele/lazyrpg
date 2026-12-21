import Phaser from 'phaser';
import { gainFor } from '../game/campaign';
import { ARMORS, SKILLS, WEAPONS, xpToNext } from '../data/content';
import { STAT_INFO, isGearItem, type Character, type Gear, type GearItem, type GearKind, type LootItem } from '../data/types';
import { penLine, statText } from '../game/battle';
import { deriveStats } from '../game/character';
import { armorName, armorOf, figureKit, gearName, gearStatLines, weaponName, weaponOf } from '../game/gear';
import { equipItem, equipOwn, itemName, isAway, itemsFor, keepsOwnGear, itemValue, itemXp, sortItems, stacks, statChanges, unequip, useEssences } from '../game/inventory';
import { markDirty, requireState, session } from '../game/session';
import { cargoOver, cargoText, itemKg } from '../game/cargo';
import { noteReveals } from '../game/city';
import { giftBlock, giftItem, giftRelationship, giftTrade, giftWorn, giftable, type GiftResult } from '../game/gifts';
import { upgradeOf } from '../game/wealth';
import { MEMBER_LABEL, memberColor, cityHeader, memberKind } from '../ui/hud';
import { COLORS, HEIGHT, ScrollList, Tooltip, WIDTH, button, clearScene, figure, panel, setupCamera, swiped, text, usingTouch, toast, type ScrollItem } from '../ui/widgets';

/** Name color by quality: Crude grey, Common plain, Fine green, Masterwork gold. */
const qualityColor = (q: string) => ({ crude: COLORS.grey, fine: COLORS.good, masterwork: COLORS.gold })[q] ?? COLORS.text;

/** The stash's tabs: everything, a gear kind, or loot (materials, trophies, essences and valuables). */
type StashFilter = 'all' | 'weapon' | 'armor' | 'loot';
const FILTERS: { id: StashFilter; name: string }[] = [
  { id: 'all', name: 'All' },
  { id: 'weapon', name: 'Weapons' },
  { id: 'armor', name: 'Armor' },
  { id: 'loot', name: 'Loot' },
];

/** Name colour and tag of each kind of loot. */
const LOOT_LOOK: Record<LootItem['kind'], { color: () => string; tag: string; what: string }> = {
  material: { color: () => COLORS.grey, tag: 'Material', what: 'Material: sell it at the marketplace.' },
  trophy: { color: () => COLORS.gold, tag: 'Trophy', what: 'Trophy: turn it in at the city gate for its value.' },
  crystal: { color: () => COLORS.purple, tag: 'Essence', what: 'Essence: use it on a member for XP, or sell it at the marketplace.' },
  junk: { color: () => COLORS.text, tag: 'Valuable', what: 'Valuable: sell it at the marketplace.' },
};

/** What a piece is: "Bow · Range 6" for weapons, "Body Armor" for armor. */
function kindLine(kind: GearKind, type: string): string {
  const w = WEAPONS[type];
  return kind === 'weapon' && w ? `${w.class} · Range ${w.range}` : 'Body Armor';
}

/** A piece's full description: kind, value, base stats (at its quality), modifiers and (weapons) skills. */
function gearLines(kind: GearKind, g: Pick<Gear, 'type' | 'quality'>): string[] {
  const def = kind === 'weapon' ? WEAPONS[g.type] : ARMORS[g.type];
  if (!def) return [];
  const lines = [`${kindLine(kind, g.type)} · Value: ${itemValue(g)} Gold`, ...gearStatLines(def, g.quality)];
  if (kind === 'weapon') lines.push(`Skills: ${WEAPONS[g.type].skills.map((s) => SKILLS[s].name).join(', ')}`);
  return lines;
}

/**
 * Equipment: who wears what, and the party's stash. Pick a member on the left, equip from the stash on the right
 * (what they had goes back to the stash), or take a piece off. For a member out on the road it's the travellers and
 * what they carry instead (cargo.ts); those in the city and the stash are apart from them.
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
    text(this, 20, 82, `Pick a member, then equip${away ? ' or use what the party carries' : ', gift or use items from the stash'} · ${usingTouch() ? 'tap' : 'hover'} an item to compare`, { fontSize: '12px', color: COLORS.dim });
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
        row.add(text(this, 46, 23, weaponName(m), { fontSize: '11px', color: qualityColor(m.weapon?.quality ?? 'crude') }));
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
      `Def ${statText('defense', st.defense)}   Move ${st.movement}`,
      ...(pen ? [pen] : []),
    ].join('\n'), { fontSize: '13px', lineSpacing: 3 });
    this.slot(c, 'weapon', X + 12, 262);
    this.slot(c, 'armor', X + 12, 262 + 170);
  }

  /** One equipment slot: what's in it and what it gives, with an Unequip button. */
  private slot(c: Character, kind: GearKind, x: number, y: number): void {
    const g = c[kind];
    panel(this, x, y, 316, 160, COLORS.panelLight);
    text(this, x + 10, y + 6, kind === 'weapon' ? 'Weapon' : 'Armor', { fontSize: '12px', color: COLORS.dim });
    // A contract member's own piece, taken off for one from the stash: it's theirs, kept in their pack.
    const own = c.ownGear?.[kind];
    if (own) {
      const tip = `${gearName(own, kind)} (their own)\n${gearLines(kind, own).join('\n')}\n\nIt stays in ${c.name}'s pack: the party can't take it. They put it back on when they leave.`;
      button(this, x + 96, y + 4, 116, 26, 'Wear Their Own', () => {
        const err = equipOwn(requireState(), c.id, kind);
        if (err) return toast(this, err, COLORS.bad);
        markDirty();
        this.tip.hide();
        this.render();
      }, { fontSize: 12, onHover: () => this.tip.show(tip), onOut: () => this.tip.hide() });
      text(this, x + 10, y + 140, `In Their Pack: ${gearName(own, kind)}`, { fontSize: '10px', color: COLORS.dim });
    }
    if (!g) {
      const def = kind === 'weapon' ? weaponOf(c) : armorOf(c);
      text(this, x + 10, y + 24, def?.name ?? '', { fontSize: '16px', color: COLORS.dim });
      text(this, x + 10, y + 48, [...(def ? gearStatLines(def).slice(1) : []), kind === 'weapon' ? 'Skills: Basic Attack' : ''].filter(Boolean).join('\n'), {
        fontSize: '12px', color: COLORS.dim, lineSpacing: 2, wordWrap: { width: 296 },
      });
      if (!own) text(this, x + 10, y + 132, isAway(requireState(), c) ? 'Equip one the party carries.' : 'Equip one from the stash.', { fontSize: '11px', color: COLORS.dim });
      return;
    }
    text(this, x + 10, y + 24, kind === 'weapon' ? weaponName(c) : armorName(c), { fontSize: '16px', color: qualityColor(g.quality) });
    text(this, x + 10, y + 48, gearLines(kind, g).join('\n'), { fontSize: '12px', lineSpacing: 2, wordWrap: { width: 296 } });
    // A contract member leaves with what they brought; taken off, it goes into their own pack.
    if (!g.issued && keepsOwnGear(c)) {
      text(this, x + 10, y + 140, 'Their own (taken off, it stays in their pack).', { fontSize: '10px', color: COLORS.dim });
    }
    button(this, x + 216, y + 4, 92, 26, 'Unequip', () => {
      const err = unequip(requireState(), c.id, kind);
      if (err) return toast(this, err, COLORS.bad);
      markDirty();
      this.render();
    }, { fontSize: 12 });
    // The party's piece they're wearing can be theirs for keeps.
    if (g.issued && c.contract?.type !== 'main') {
      const block = giftBlock(requireState(), c, kind, g.quality);
      button(this, x + 216, y + 128, 92, 26, 'Gift It', () => this.afterGift(c, giftWorn(requireState(), c.id, kind)), {
        fontSize: 12, enabled: !block, onHover: () => this.tip.show(this.giftTip(c, kind, g, block)), onOut: () => this.tip.hide(),
      });
    }
  }

  /** What a gift of `g` would do for `c`: theirs to keep, the old piece sold, the relationship, their next upgrade. */
  private giftTip(c: Character, kind: GearKind, g: Pick<Gear, 'type' | 'quality'>, block: string | null): string {
    const trade = giftTrade(c, kind);
    const next = upgradeOf({ ...c, [kind]: { type: g.type, quality: g.quality }, ownGear: undefined }, kind);
    return [
      `Gift: ${gearName(g, kind)}`,
      `${c.name} keeps it as their own and wears it.`,
      trade ? `They sell their own ${gearName(trade.piece, kind)} for ${trade.gold} gold.` : '',
      giftable(g.quality) ? `Relationship +${giftRelationship(g.quality)} (one gift a day).` : '',
      next ? `From now on they save up for a ${gearName(next, kind)} (${next.price} gold).` : 'It can\'t be upgraded further.',
      block ? `\n${block}` : '',
    ].filter(Boolean).join('\n');
  }

  /** Show what a gift did (or why it couldn't be given). */
  private afterGift(c: Character, r: GiftResult | string): void {
    if (typeof r === 'string') return toast(this, r, COLORS.bad);
    markDirty();
    this.tip.hide();
    this.render();
    const lines = [`${c.name} is glad of the ${r.given}: relationship +${r.relationship}.`];
    if (r.sold) lines.push(`They sold their old ${r.sold.name} for ${r.sold.gold} gold.`);
    if (r.next) lines.push(`They'll save up for a ${gearName(r.next, r.next.kind)} next.`);
    toast(this, [...lines, ...noteReveals(requireState())].join('\n'), COLORS.good);
  }

  // ---- right: the stash, or what the party carries on the road ------------------------------------

  private stash(c: Character): void {
    const state = requireState();
    const X = 592;
    panel(this, X, 110, 352, HEIGHT - 126);
    const all = itemsFor(state, c);
    const away = isAway(state, c);
    text(this, X + 12, 118, `${away ? 'Carried' : 'Stash'} (${all.length})`, { fontSize: '16px', color: COLORS.gold });
    FILTERS.forEach((f, i) => {
      button(this, X + 108 + i * 60, 116, 56, 24, f.name, () => {
        this.filter = f.id;
        this.render();
      }, { selected: this.filter === f.id, fontSize: 11 });
    });
    const f = this.filter;
    const items = sortItems(all).filter((i) => f === 'all' || (f === 'loot' ? !isGearItem(i) : i.kind === f));
    const list = new ScrollList(this, X + 6, 148, 340, HEIGHT - 170, 4, `stash/${f}`);
    // Gear one by one (each can be equipped); loot stacked ("Wolf Pelt ×3").
    const gear = items.filter(isGearItem);
    const loot = stacks(items.filter((i): i is LootItem => !isGearItem(i)));
    list.setItems([
      ...gear.map((item): ScrollItem => ({ height: 56, make: () => this.itemRow(item, c) })),
      ...loot.map((st): ScrollItem => ({ height: 44, make: () => this.lootRow(st.item as LootItem, st.count, st.ids, c) })),
    ], 'keep');
    if (items.length === 0) {
      text(this, X + 176, 300, all.length ? 'Nothing of this kind.'
        : away ? 'The party carries no loot or gear.\nGear you take off and loot from battles end up here.' : 'The stash is empty.\nGear you take off and loot from quests end up here.', {
        color: COLORS.dim, align: 'center', fontSize: '13px',
      }).setOrigin(0.5);
    }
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

  private itemRow(item: GearItem, c: Character): Phaser.GameObjects.Container {
    const row = this.add.container(0, 0);
    const bg = this.add.rectangle(0, 0, 330, 56, COLORS.panelLight, 0.5).setOrigin(0).setInteractive();
    bg.on('pointerover', () => this.tip.show(this.itemTip(item, c))).on('pointerout', () => this.tip.hide());
    row.add(bg);
    row.add(text(this, 10, 6, itemName(item), { fontSize: '14px', color: qualityColor(item.quality) }));
    row.add(text(this, 10, 26, `${kindLine(item.kind, item.type)} · ${itemValue(item)}g${this.weightNote(item, c)}`, { fontSize: '11px', color: COLORS.dim }));
    // The biggest changes, each green (up) or red (down).
    const changes = statChanges(c, item).filter((s) => !['pPenPct', 'mPenPct', 'pPen', 'mPen'].includes(s.key)).slice(0, 4);
    if (!changes.length) row.add(text(this, 10, 40, 'No Stat Change', { fontSize: '10px', color: COLORS.dim }));
    let cx = 10;
    for (const s of changes) {
      const d = s.after - s.before;
      const t = text(this, cx, 40, `${STAT_INFO[s.key].short} ${d > 0 ? '+' : ''}${d}`, { fontSize: '10px', color: d > 0 ? COLORS.good : COLORS.bad });
      row.add(t);
      cx += t.width + 8;
    }
    // With a Gift button, the two stack on the right.
    const gifts = c.contract?.type !== 'main';
    row.add(button(this, 250, gifts ? 4 : 14, 70, gifts ? 24 : 28, 'Equip', () => {
      const err = equipItem(requireState(), c.id, item.id);
      if (err) return toast(this, err, COLORS.bad);
      markDirty();
      this.tip.hide();
      this.render();
    }, { fontSize: gifts ? 12 : 13, onHover: () => this.tip.show(this.itemTip(item, c)), onOut: () => this.tip.hide() }));
    // A gift for keeps (not for your own character).
    if (gifts) {
      const block = giftBlock(requireState(), c, item.kind, item.quality);
      row.add(button(this, 250, 30, 70, 22, 'Gift', () => this.afterGift(c, giftItem(requireState(), c.id, item.id)), {
        fontSize: 12, enabled: !block, onHover: () => this.tip.show(this.giftTip(c, item.kind, item, block)), onOut: () => this.tip.hide(),
      }));
    }
    return row;
  }

  /** Tooltip: the item in full, and what it would change for the selected member. */
  private itemTip(item: GearItem, c: Character): string {
    const changes = statChanges(c, item);
    const current = item.kind === 'weapon' ? weaponName(c) : armorName(c);
    return [
      itemName(item),
      ...gearLines(item.kind, item),
      `Weight: ${itemKg(item)} kg`,
      '',
      `On ${c.name} (in place of ${current}):`,
      ...(changes.length ? changes.map((s) => `• ${STAT_INFO[s.key].short} ${s.before} → ${s.after}`) : ['• No stat changes']),
    ].join('\n');
  }
}
