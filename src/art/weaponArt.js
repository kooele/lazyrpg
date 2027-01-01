// The weapons unit figures hold (equipment.json "art"), shared by people (unitArt.js) and foes (foeArt.js).
import { METAL, WOOD, circle, dark, light, limb, n, paint, path } from './svgTools.js';

/** A pose's two hands: "sword+shield" is a sword in the right and a shield in the left ("" = nothing there). */
export const inHands = (art) => {
  const [main = '', off = ''] = art.split('+');
  return { main, off };
};

/**
 * What a figure holds, as SVG shapes drawn over the body. art: the weapon, and the off hand after a "+" ("sword+shield",
 * "dagger+hand_bow"). hands: { r, l } (the figure's right hand is on the viewer's left), handR: hand radius, top: the top
 * of the head, skin and accent: painted colours, crude: outlaws' and monsters' gear (dark iron, a round wooden shield,
 * hexed orbs).
 */
export function weaponArt(art, { hands, handR, top, skin, accent, crude }) {
  const { main: weapon, off } = inHands(art);
  const front = [];
  const wood = paint(WOOD);
  const [rx, ry] = hands.r;
  const [lx, ly] = hands.l;
  const gripOver = (x, y) => front.push(circle(x, y, handR, skin));
  /** A short blade held point-up. */
  const dagger = (hx, hy, s) => {
    const k = 1.8; // dagger size
    // A straight blade centred on the grip, with its highlight running up the middle.
    const tx = hx;
    const ty = hy - 13.5 * k;
    front.push(path(`M${n(hx - 1.4 * k)} ${n(hy - 2.2 * k)} L${n(tx)} ${n(ty)} L${n(hx + 1.4 * k)} ${n(hy - 2.2 * k)} Z`, '#d6dbe2'));
    front.push(limb([[hx + 0.35 * k * s, hy - 3 * k], [hx + 0.1 * k * s, ty + 3 * k]], 0.4 * k, '#ffffff'));
    front.push(limb([[hx - 2.8 * k, hy - 2.2 * k], [hx + 2.8 * k, hy - 2.2 * k]], 1.3 * k, crude ? paint('#5a5a5e') : paint('#c9a050')));
    front.push(limb([[hx, hy - 2 * k], [hx, hy + 2 * k]], 1.3 * k, '#5a3a22'));
    gripOver(hx, hy);
  };
  if (weapon === 'mace') {
    // Mace: a wooden haft with a flanged iron head.
    const top_ = ry - 22.5; // a 22.5-long haft
    front.push(limb([[rx + 0.3, ry + 3], [rx - 0.6, top_ + 3]], 1.6, '#5a3a22'));
    front.push(circle(rx - 0.7, top_ + 1.2, 3.1, paint('#7d838c')));
    for (const [dx, dy] of [[-3.4, 0], [3.4, 0], [0, -3.4]]) front.push(path(`M${n(rx - 0.7 + dx * 0.6)} ${n(top_ + 1.2 + dy * 0.6)} l${n(dx * 0.5 - dy * 0.25)} ${n(dy * 0.5 - dx * 0.25)} l${n(dy * 0.5)} ${n(dx * 0.5)} Z`, paint('#9aa2ac')));
    front.push(circle(rx - 1.6, top_ + 0.2, 0.9, '#e8ecf0'));
    gripOver(rx, ry);
  } else if (weapon === 'sword') {
    const ang = -0.12;
    const dx = Math.sin(ang);
    const dy = -Math.cos(ang);
    const blade = 26;
    const bw = 1.5;
    const gx = rx + dx * 2.5;
    const gy = ry + dy * 2.5;
    const tx = gx + dx * blade;
    const ty = gy + dy * blade;
    const nx = -dy;
    const ny = dx;
    front.push(path(`M${n(gx + nx * bw)} ${n(gy + ny * bw)} L${n(tx + nx * bw - dx * 3)} ${n(ty + ny * bw - dy * 3)} L${n(tx)} ${n(ty)} L${n(tx - nx * bw - dx * 3)} ${n(ty - ny * bw - dy * 3)} L${n(gx - nx * bw)} ${n(gy - ny * bw)} Z`, '#d6dbe2'));
    front.push(limb([[gx + nx * 0.3, gy + ny * 0.3], [tx + nx * 0.3 - dx * 3, ty + ny * 0.3 - dy * 3]], 0.7, '#ffffff'));
    front.push(limb([[rx - dx * 2.5, ry - dy * 2.5], [gx, gy]], 1.5, '#5a3a22'));
    const guard = crude ? paint('#5a5a5e') : paint('#c9a050');
    front.push(limb([[gx + nx * 4, gy + ny * 4], [gx - nx * 4, gy - ny * 4]], 1.7, guard));
    front.push(circle(rx - dx * 3.4, ry - dy * 3.4, 1.2, guard));
    gripOver(rx, ry);
  } else if (weapon === 'greatsword') {
    // A long two-handed blade held upright in front of the body.
    const gx = rx + 0.1;
    const gy = ry - 2.6;
    const tipY = top - 4;
    const bw = 2.7;
    front.push(limb([[gx, ry + 4.2], [gx, gy]], 1.9, '#5a3a22'));
    front.push(path(`M${n(gx - bw)} ${n(gy)} L${n(gx - bw)} ${n(tipY + 4)} L${n(gx)} ${n(tipY)} L${n(gx + bw)} ${n(tipY + 4)} L${n(gx + bw)} ${n(gy)} Z`, '#d6dbe2'));
    front.push(limb([[gx - 0.4, gy - 1], [gx - 0.4, tipY + 4]], 0.7, '#ffffff'));
    const guard = crude ? paint('#5a5a5e') : paint('#c9a050');
    front.push(limb([[gx - 5.5, gy], [gx + 5.5, gy]], 2, guard));
    front.push(circle(gx, ry + 4.6, 1.4, guard));
    gripOver(rx, ry);
  } else if (weapon === 'dagger') {
    dagger(rx, ry, -1);
  } else if (weapon === 'spear') {
    const x0 = rx + 0.5;
    const x1 = rx - 0.8;
    const tipY = 0.6;
    front.push(limb([[x0, 76.5], [x1, tipY + 10]], 1.9, wood));
    front.push(path(`M${n(x1)} ${n(tipY)} L${n(x1 + 2.6)} ${n(tipY + 7.5)} L${n(x1)} ${n(tipY + 10.5)} L${n(x1 - 2.6)} ${n(tipY + 7.5)} Z`, '#d6dbe2'));
    front.push(limb([[x1, tipY + 1.5], [x1, tipY + 9]], 0.6, '#ffffff'));
    front.push(`<path d="M${n(x1 - 2)} ${n(tipY + 11)} Q${n(x1)} ${n(tipY + 13.5)} ${n(x1 + 2)} ${n(tipY + 11)}" fill="none" stroke="${paint('#b84a3a')}" stroke-width="1.8"/>`);
    gripOver(rx, ry);
  } else if (weapon === 'staff') {
    const topY = top - 2;
    const sx = rx - 0.9;
    front.push(limb([[rx + 0.4, 76.5], [sx, topY + 6]], 1.9, dark(wood, 0.1)));
    front.push(path(`M${n(sx)} ${n(topY + 6.5)} Q${n(sx - 4.1)} ${n(topY + 4)} ${n(sx - 2.7)} ${n(topY - 0.5)} Q${n(sx - 1.7)} ${n(topY + 3.2)} ${n(sx)} ${n(topY + 4)} Q${n(sx + 1.7)} ${n(topY + 3.2)} ${n(sx + 2.7)} ${n(topY - 0.5)} Q${n(sx + 4.1)} ${n(topY + 4)} ${n(sx)} ${n(topY + 6.5)} Z`, paint('#c9a050')));
    const hex = crude ? 'H' : '';
    front.push(circle(sx, topY + 2.2, 6, `url(#glow${hex})`));
    front.push(circle(sx, topY + 2.2, 2.6, `url(#orb${hex})`));
    gripOver(rx, ry);
  } else if (weapon === 'bow') {
    // Bow held out in the left hand, string toward the body.
    const bx = lx - 3.2; // the grip (bx + 3.5) sits in the hand
    const half = 17 * 1.25;
    const tY = ly - half;
    const bY = ly + half;
    front.push(`<path d="M${n(bx - 1.5)} ${n(tY)} Q${n(bx + 9)} ${n(ly)} ${n(bx - 1.5)} ${n(bY)}" fill="none" stroke="${dark(wood, 0.05)}" stroke-width="2" stroke-linecap="round"/>`);
    front.push(limb([[bx - 1.5, tY], [bx - 1.5, bY]], 0.6, '#efe6d2'));
    front.push(limb([[bx + 3.5, ly - 2], [bx + 3.7, ly + 2]], 2.4, dark(accent, 0.2)));
    gripOver(lx, ly);
  }
  // The other hand.
  if (off === 'shield') {
    if (crude) {
      // Round wooden shield with an iron rim and boss.
      const r = 8;
      const cy = ly + 2;
      front.push(circle(lx, cy, r, paint('#5e5e62')));
      front.push(circle(lx, cy, r - 1.1, dark(wood, 0.05)));
      for (const off of [-3.4, 0, 3.4]) front.push(limb([[lx + off, cy - Math.sqrt(Math.max(0, (r - 1.4) ** 2 - off * off))], [lx + off, cy + Math.sqrt(Math.max(0, (r - 1.4) ** 2 - off * off))]], 0.5, dark(wood, 0.35)));
      front.push(circle(lx, cy, 2.2, paint('#8a8a90')));
      front.push(circle(lx - 0.6, cy - 0.6, 0.7, '#dcdcdc'));
    } else {
      const w = 7.3;
      const ht = 19;
      const t = ly - ht * 0.42;
      const bt = ly + ht * 0.58;
      const face1 = paint('#7d8aa3');
      front.push(path(`M${n(lx - w)} ${n(t)} Q${n(lx)} ${n(t - 2)} ${n(lx + w)} ${n(t)} L${n(lx + w)} ${n(t + ht * 0.4)} Q${n(lx + w * 0.8)} ${n(bt - ht * 0.2)} ${n(lx)} ${n(bt)} Q${n(lx - w * 0.8)} ${n(bt - ht * 0.2)} ${n(lx - w)} ${n(t + ht * 0.4)} Z`, face1));
      front.push(path(`M${n(lx - w + 1.5)} ${n(t + 1.2)} Q${n(lx)} ${n(t - 0.6)} ${n(lx + w - 1.5)} ${n(t + 1.2)} L${n(lx + w - 1.5)} ${n(t + ht * 0.4)} Q${n(lx + w * 0.7)} ${n(bt - ht * 0.25)} ${n(lx)} ${n(bt - 2)} Q${n(lx - w * 0.7)} ${n(bt - ht * 0.25)} ${n(lx - w + 1.5)} ${n(t + ht * 0.4)} Z`, paint('#a33b3b')));
      front.push(`<path d="M${n(lx)} ${n(t + 2.5)} L${n(lx)} ${n(bt - 3.5)} M${n(lx - w * 0.55)} ${n(t + ht * 0.3)} L${n(lx + w * 0.55)} ${n(t + ht * 0.3)}" stroke="${paint('#e8c45a')}" stroke-width="1.8" stroke-linecap="round"/>`);
    }
  } else if (off === 'dagger') {
    dagger(lx, ly, 1);
  } else if (off === 'hand_bow') {
    // A hand crossbow aimed sideways: stock out from the grip, the prod across its tip.
    const steel = crude ? paint('#6a6a70') : paint('#9aa4b0');
    const tip = lx + 8.5;
    front.push(limb([[lx - 2.5, ly + 0.8], [tip, ly - 0.6]], 2.3, dark(wood, 0.08)));
    front.push(`<path d="M${n(tip - 1.2)} ${n(ly - 6.8)} Q${n(tip + 2.6)} ${n(ly - 0.6)} ${n(tip - 1.2)} ${n(ly + 5.6)}" fill="none" stroke="${steel}" stroke-width="1.4" stroke-linecap="round"/>`);
    front.push(limb([[tip - 1.2, ly - 6.8], [lx + 2.2, ly - 0.2], [tip - 1.2, ly + 5.6]], 0.45, '#efe6d2'));
    front.push(limb([[lx + 2.2, ly - 1.3], [tip + 2.4, ly - 1.8]], 0.7, '#d6dbe2'));
    gripOver(lx, ly);
  }
  return front;
}
