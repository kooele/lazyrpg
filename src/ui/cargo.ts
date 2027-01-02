// The cargo on the road: what the party carries, and what to leave behind when it can't carry it all (after a battle).
import Phaser from 'phaser';
import { GUILD } from '../data/guild';
import type { Item } from '../data/types';
import { gainFor, incomeFor } from '../game/campaign';
import { cargoCapacity, cargoOver, carriedLoot, currentLoad, itemKg, keepLoad, loadCargo, suggestLoad, type Load } from '../game/cargo';
import { prisonerWanted } from '../game/city';
import { itemName, itemValue, itemXp, stacks } from '../game/inventory';
import { markDirty, requireState } from '../game/session';
import { suppliesAhead } from '../game/travel';
import { COLORS, HEIGHT, ScrollList, WIDTH, button, panel, text, toast, type ScrollItem } from './widgets';

const KIND: Record<Item['kind'], string> = { weapon: 'Weapon', offhand: 'Off Hand', armor: 'Armor', material: 'Material', trophy: 'Trophy', essence: 'Essence', valuable: 'Valuable' };

/** One line of the dialog: a thing carried, how many there are and how many to keep. */
interface Row {
  name: string;
  about: string;
  max: number;
  /** How many of it a load keeps, and that load with `n` of it instead. */
  kept: (l: Load) => number;
  set: (l: Load, n: number) => Load;
}

/**
 * The cargo dialog: each thing carried with how many to keep; Done leaves the rest behind. With more than the party can
 * carry it opens on the load worth keeping (suggestLoad), and only a load that fits closes it. `onClose` runs once closed.
 */
export function cargoDialog(scene: Phaser.Scene, onClose: () => void): void {
  const state = requireState();
  const C = GUILD.travel.cargo;
  const over = cargoOver(state) > 0;
  const capacity = cargoCapacity(state);
  const ahead = suppliesAhead(state);
  let load = over ? suggestLoad(state, ahead.needed) : currentLoad(state);

  const rows: Row[] = [];
  const supplies = currentLoad(state).supplies;
  if (supplies) {
    rows.push({
      name: 'Supplies', about: `${C.supply} kg Each · ${GUILD.travel.supplyPrice} Gold Each`, max: supplies,
      kept: (l) => l.supplies, set: (l, n) => ({ ...l, supplies: n }),
    });
  }
  for (const p of state.prisoners) {
    const id = p.character.id;
    rows.push({
      name: p.character.name, about: `${C.prisoner} kg (food and water) · Prisoner · Lv ${p.character.level} · Wanted Level ${prisonerWanted(p)} · Bounty: ${incomeFor(state, p.price)} Gold`, max: 1,
      kept: (l) => (l.prisoners.includes(id) ? 1 : 0), set: (l, n) => ({ ...l, prisoners: [...l.prisoners.filter((x) => x !== id), ...(n ? [id] : [])] }),
    });
  }
  for (const s of stacks(carriedLoot(state)).sort((a, b) => itemValue(b.item) - itemValue(a.item))) {
    const items = carriedLoot(state).filter((i) => s.ids.includes(i.id));
    const value = itemValue(s.item);
    const xp = itemXp(s.item);
    const worth = `${incomeFor(state, value)} Gold${xp ? ` or ${gainFor(state, xp)} XP` : ''}`;
    rows.push({
      name: itemName(s.item), about: `${itemKg(s.item)} kg${s.count > 1 ? ' Each' : ''} · ${KIND[s.item.kind]} · ${worth}${s.count > 1 ? ' Each' : ''}`, max: s.count,
      kept: (l) => l.loot.filter((i) => s.ids.includes(i.id)).length,
      set: (l, n) => ({ ...l, loot: [...l.loot.filter((i) => !s.ids.includes(i.id)), ...items.slice(0, n)] }),
    });
  }

  const layer = scene.add.container(0, 0).setDepth(1000);
  layer.add(scene.add.rectangle(0, 0, WIDTH, HEIGHT, COLORS.shade, COLORS.shadeAlpha + 0.1).setOrigin(0).setInteractive());
  const W = 600, H = 480;
  const X = WIDTH / 2 - W / 2, Y = HEIGHT / 2 - H / 2;
  layer.add(panel(scene, X, Y, W, H));
  layer.add(text(scene, WIDTH / 2, Y + 14, over ? 'Too Much to Carry' : 'Cargo', { fontSize: '20px', color: over ? COLORS.bad : COLORS.gold }).setOrigin(0.5, 0));
  layer.add(text(scene, X + 24, Y + 48, [
    over ? 'It doesn\'t all fit. Pick what to keep: the rest is left behind for good, and prisoners go free.' : 'What the party carries. Anything you don\'t keep is left behind for good, and prisoners go free.',
    !ahead.nights ? 'The road ahead: no nights to camp, so no supplies needed.' : `The road ahead: about ${ahead.nights} night${ahead.nights === 1 ? '' : 's'}, ${ahead.needed} suppl${ahead.needed === 1 ? 'y' : 'ies'} for everyone.`,
  ].join('\n'), { fontSize: '13px', color: COLORS.dim, lineSpacing: 3, wordWrap: { width: W - 48 } }));

  const list = new ScrollList(scene, X + 18, Y + 96, W - 36, H - 96 - 104, 4);
  list.root.setDepth(1001);
  const counts: Phaser.GameObjects.Text[] = [];
  const total = text(scene, X + 24, Y + H - 92, '', { fontSize: '16px' });
  layer.add(total);
  let done: Phaser.GameObjects.Container | null = null;
  const close = () => {
    list.destroy();
    layer.destroy();
    onClose();
  };
  const finish = () => {
    const err = keepLoad(state, load);
    if (err) return toast(scene, err, COLORS.bad);
    markDirty();
    close();
  };
  const bw = (W - 48 - 24) / 3;
  const refresh = () => {
    rows.forEach((r, i) => {
      const n = r.kept(load);
      counts[i].setText(`${n}/${r.max}`).setColor(n === 0 ? COLORS.bad : n < r.max ? COLORS.gold : COLORS.text);
    });
    const used = loadCargo(load);
    const fits = used <= capacity;
    total.setText(`Cargo: ${used}/${capacity} kg`).setColor(fits ? COLORS.good : COLORS.bad);
    done?.destroy();
    done = button(scene, X + 24 + (bw + 12) * 2, Y + H - 58, bw, 40, 'Done', finish, { fontSize: 15, enabled: fits, fill: COLORS.fillGo });
    layer.add(done);
  };
  const change = (r: Row, n: number) => {
    load = r.set(load, Math.max(0, Math.min(r.max, n)));
    refresh();
  };
  list.setItems(rows.map((r, i): ScrollItem => {
    const row = scene.add.container(0, 0);
    const RW = W - 48;
    row.add(scene.add.rectangle(0, 0, RW, 42, COLORS.panelLight, 0.5).setOrigin(0));
    row.add(text(scene, 10, 4, r.name, { fontSize: '14px' }));
    row.add(text(scene, 10, 23, r.about, { fontSize: '11px', color: COLORS.dim }));
    counts[i] = text(scene, RW - 100, 21, '', { fontSize: '14px' }).setOrigin(0.5);
    row.add(counts[i]);
    row.add(button(scene, RW - 162, 7, 28, 28, '−', () => change(r, r.kept(load) - 1), { fontSize: 15 }));
    row.add(button(scene, RW - 66, 7, 28, 28, '+', () => change(r, r.kept(load) + 1), { fontSize: 15 }));
    if (r.max > 1) {
      row.add(button(scene, RW - 208, 7, 42, 28, 'None', () => change(r, 0), { fontSize: 11 }));
      row.add(button(scene, RW - 34, 7, 30, 28, 'All', () => change(r, r.max), { fontSize: 11 }));
    }
    return { obj: row, height: 42 };
  }), 'top');
  if (!rows.length) layer.add(text(scene, WIDTH / 2, Y + 220, 'The party carries nothing.', { fontSize: '14px', color: COLORS.dim }).setOrigin(0.5));
  // The best load by worth (with the supplies the road ahead needs), to go back to; Cancel only when nothing has to go.
  layer.add(over
    ? button(scene, X + 24, Y + H - 58, bw, 40, 'Keep the Best', () => {
      load = suggestLoad(state, ahead.needed);
      refresh();
    }, { fontSize: 15 })
    : button(scene, X + 24, Y + H - 58, bw, 40, 'Cancel', close, { fontSize: 15 }));
  // Essences can be used before anything is left behind.
  layer.add(button(scene, X + 24 + bw + 12, Y + H - 58, bw, 40, 'Manage Party', () => scene.scene.start('Party', { side: 'road' }), { fontSize: 15 }));
  refresh();
}
