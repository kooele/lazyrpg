// Buying supplies for the road: at the city gate before setting out, and at a settlement's market on the map.
import Phaser from 'phaser';
import { GUILD } from '../data/guild';
import type { Character } from '../data/types';
import { markDirty, requireState } from '../game/session';
import { cargoText, packOf } from '../game/cargo';
import { buySupplies, suppliesRoom } from '../game/supplies';
import { suppliesAhead, tripSupplies } from '../game/travel';
import { COLORS, HEIGHT, WIDTH, button, panel, text, toast } from './widgets';

/**
 * The supplies market: what the party carries and its room, what a trip needs (with `members` and a quest; out on the
 * road, what's left of it), and buttons to buy one, five, or what the trip needs. `onClose` runs after Done (to redraw what shows them).
 */
export function suppliesDialog(scene: Phaser.Scene, title: string, members: Character[], onClose: () => void): void {
  const T = GUILD.travel;
  const layer = scene.add.container(0, 0).setDepth(1100);
  layer.add(scene.add.rectangle(0, 0, WIDTH, HEIGHT, COLORS.shade, COLORS.shadeAlpha + 0.1).setOrigin(0).setInteractive());
  const W = 460, H = 250;
  const X = WIDTH / 2 - W / 2, Y = HEIGHT / 2 - H / 2;
  layer.add(panel(scene, X, Y, W, H));
  layer.add(text(scene, WIDTH / 2, Y + 16, title, { fontSize: '18px', color: COLORS.gold }).setOrigin(0.5, 0));
  const info = text(scene, X + 24, Y + 54, '', { fontSize: '13px', lineSpacing: 4, wordWrap: { width: W - 48 } });
  layer.add(info);
  const tripOf = () => (requireState().travel ? suppliesAhead(requireState()) : tripSupplies(requireState(), members));
  const refresh = () => {
    const state = requireState();
    const trip = tripOf();
    const have = packOf(state).supplies;
    info.setText([
      `Supplies: ${T.supplyPrice} gold each. One feeds a member for a night camped on the road.`,
      `You carry ${have} suppl${have === 1 ? 'y' : 'ies'} (cargo ${cargoText(state)}). Gold: ${state.gold}.`,
      members.length && (state.quest || state.travel) ? `${state.travel ? 'The road ahead' : 'The quest\'s trip'}: about ${trip.nights} night${trip.nights === 1 ? '' : 's'} on the road at ${trip.perNight} a night: ${trip.needed} supplies.` : members.length ? `A night camped takes ${trip.perNight}.` : '',
    ].filter(Boolean).join('\n'));
  };
  refresh();
  const buy = (n: number) => {
    const err = buySupplies(requireState(), n);
    if (err) toast(scene, err, COLORS.bad);
    markDirty();
    refresh();
  };
  const by = Y + H - 110;
  const bw = (W - 48 - 24) / 3;
  layer.add(button(scene, X + 24, by, bw, 40, 'Buy 1', () => buy(1), { fontSize: 14 }));
  layer.add(button(scene, X + 24 + bw + 12, by, bw, 40, 'Buy 5', () => buy(5), { fontSize: 14 }));
  layer.add(button(scene, X + 24 + (bw + 12) * 2, by, bw, 40, 'Buy for the Trip', () => {
    const state = requireState();
    const need = tripOf().needed - packOf(state).supplies;
    if (need <= 0) return toast(scene, members.length && (state.quest || state.travel) ? 'You already carry enough for the trip.' : 'No trip planned: buy by the piece.', COLORS.dim);
    buy(Math.min(need, suppliesRoom(state)));
  }, { fontSize: 13, enabled: members.length > 0 }));
  layer.add(button(scene, WIDTH / 2 - 80, Y + H - 58, 160, 40, 'Done', () => {
    layer.destroy();
    onClose();
  }, { fontSize: 15 }));
}
