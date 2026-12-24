// Humanoid foes: everything that walks on two legs and carries gear, but isn't a person. People (unitArt.js) all share
// one body: upright, five heads tall, in shirt and boots. Each body here has its own skeleton, so a foe reads as a
// monster from its outline alone: hunched or crouched, long-armed, thick-necked, on bird-like legs, with bare hide, fur,
// scales or bone in place of clothes. Heads are turned a little to the right, the way the figure faces.
//
// The canvas is 96x80 like the other monsters' (feet at y = 76), with the body drawn about x = 32 and moved to the
// middle. A body fills the canvas's height whatever the creature's size: how tall each type stands beside a person is
// its art.scale in enemies.json.
import { METAL, circle, dark, light, limb, mix, n, paint, path, storybook } from './svgTools.js';
import { weaponArt } from './weaponArt.js';

// body: a key of BODIES. skin (hide, fur, scales, bone) and eyes also colour the quest cards' badges.
export const HUMANOIDS = {
  // Goblins: small, pot-bellied and bandy-legged under a huge head. Hobgoblins: drilled soldiers in red lacquer.
  g1: { body: 'goblin', skin: '#7fae3c', eyes: '#f0c820', leather: '#6a4a2c', cloth: '#8a6a3c', accent: '#b8a070' },
  g2: { body: 'goblin', cap: '#5a4030', skin: '#94b63e', eyes: '#f0a020', leather: '#54402e', cloth: '#74583a', accent: '#b8a070' },
  g3: { body: 'hobgoblin', skin: '#cc5a28', hair: '#1e1614', eyes: '#f4c830', armor: '#8a2420', leather: '#3a2c26', cloth: '#4a3a34', accent: '#c8963c', plume: '#d8b040' },
  // Orcs: a wall of shoulders with the head sunk between them, and arms to the knee.
  o1: { body: 'orc', skin: '#5f8a42', hair: '#17161a', eyes: '#ff5030', leather: '#4a3222', cloth: '#6a4a30', accent: '#8a8a90' },
  o2: { body: 'orc', plated: true, skin: '#6f8238', hair: '#17161a', eyes: '#ff5030', leather: '#3e2c20', cloth: '#5a2c22', accent: '#8a8a90' },
  // Skeletons: bare bones, with daylight between them.
  s1: { body: 'skeleton', skin: '#e8dcbc', eyes: '#ff5a3a', cloth: '#6a5040', leather: '#3a3028', accent: '#8a6a4a' },
  s2: { body: 'skeleton', hooded: true, skin: '#d8cfb4', eyes: '#7ad0ff', cloth: '#3a4048', leather: '#3a3430', accent: '#7a7a80' },
  // Kobolds and lizardfolk: long jaws, bent legs and a tail.
  k1: { body: 'kobold', skin: '#c0582c', belly: '#e8c088', horn: '#efe2c4', eyes: '#ffd828', leather: '#4a3424', cloth: '#7a6240', accent: '#b89858' },
  l1: { body: 'lizardfolk', skin: '#3f8a4c', belly: '#d8d08a', crest: '#e07838', eyes: '#ffe040', leather: '#4a3a28', cloth: '#7a5a34', accent: '#e8dcc0' },
  // Gnolls: hyenas on two legs. Bugbears: shaggy hulks with claws to the knee.
  n1: { body: 'gnoll', skin: '#c09848', hair: '#33241c', muzzle: '#4a342a', eyes: '#ffd030', leather: '#4e3020', cloth: '#7a4a2c', accent: '#a08858' },
  r1: { body: 'bugbear', skin: '#8a4a22', hair: '#5a2e16', muzzle: '#c89058', eyes: '#ffc030', leather: '#3a2a20', cloth: '#5a4a3a', accent: '#b8a078' },
  // The dead: zombies (arms out, head lolling), ghouls (crouched, all arms and claws), wights (barrow kings, rotted to
  // the bone, drifting on their shrouds).
  z1: { body: 'zombie', skin: '#86b44c', hair: '#33342a', eyes: '#fbf6d8', cloth: '#6e6058', legs: '#54483a', accent: '#8a2a28' },
  h1: { body: 'ghoul', skin: '#a8a8b4', eyes: '#f8e840', cloth: '#5a4a44' },
  w1: { body: 'wight', skin: '#6e9cae', hair: '#c4d8dc', eyes: '#90ecff', cloth: '#2e3a4c', armor: '#66707c', accent: '#c09838', fur: '#4a4440' },
  // Vampires: the spawn stoops with its claws out; its master hangs in the air between two wings of cape.
  v1: { body: 'vampireSpawn', skin: '#c8bcd0', hair: '#141218', eyes: '#ff2a24', cloth: '#5a2c3a', legs: '#28242c' },
  v2: { body: 'vampire', skin: '#dcd2e2', hair: '#100e14', eyes: '#ff2a24', cape: '#1c1826', lining: '#a01828', cloth: '#5a1024', accent: '#d8b040', legs: '#16141c' },
  // Death knights: black plate with a fire inside it.
  d1: { body: 'deathKnight', skin: '#7ad8ff', eyes: '#8af0ff', armor: '#3c4252', trim: '#8a94a8', cape: '#2a2030', accent: '#5a8ab0' },
};

/** Width of a foe's canvas (people's is 64). */
export const FOE_W = 96;

const BONE = '#f2e8d0';
const INK = '#1a1416';
const ell = (x, y, rx, ry, fill, extra = '') => `<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(rx)}" ry="${n(ry)}" fill="${fill}" ${extra}/>`;
const line = (d, color, w, extra = '') => path(d, 'none', `stroke="${color}" stroke-width="${n(w)}" stroke-linecap="round" stroke-linejoin="round" ${extra}`);
/** `list` drawn about (x, y): turned `deg` clockwise and scaled by `s`. */
const place = (x, y, s, deg, list) => `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(deg)}) scale(${n(s)})">${list.join('')}</g>`;
/** The same shapes, mirrored left to right about x = 0. */
const mirror = (list) => `<g transform="scale(-1 1)">${list.join('')}</g>`;

/** Where the elbow of an arm `len` long bends, between a shoulder and a hand (bend: 1 or -1, to which side). */
function elbowOf([x0, y0], [x1, y1], len, bend) {
  const d = Math.hypot(x1 - x0, y1 - y0) || 1;
  const out = Math.sqrt(Math.max(0, (len / 2) ** 2 - (d / 2) ** 2)) * bend;
  return [(x0 + x1) / 2 - ((y1 - y0) / d) * out, (y0 + y1) / 2 + ((x1 - x0) / d) * out];
}
/** An arm from shoulder to hand: a thicker upper arm and a thinner forearm. */
function arm(sh, hand, w, color, { len = 24, bend = 1, fore = 0.84, foreColor = color } = {}) {
  const el = elbowOf(sh, hand, len, bend);
  return limb([sh, el], w, color) + limb([el, hand], w * fore, foreColor);
}
/** Three claws fanning out from a hand, pointing `deg` (0 = right, 90 = down). */
function claws([x, y], deg, len, color = BONE, w = 1.1, spread = 26) {
  let d = '';
  for (const a of [deg - spread, deg, deg + spread]) {
    const r = (a * Math.PI) / 180;
    d += `M${n(x + Math.cos(r) * 1.4)} ${n(y + Math.sin(r) * 1.4)} L${n(x + Math.cos(r) * (1.4 + len))} ${n(y + Math.sin(r) * (1.4 + len))} `;
  }
  return line(d, color, w);
}
/** A leg bent like a dog's or a bird's: knee forward, heel high, standing on its toes, which end in claws. */
function beastLeg(x, hipY, w, color, { reach = 0, claw = BONE } = {}) {
  const knee = [x + 4.2, hipY + (74 - hipY) * 0.4];
  const heel = [x - 2.6 + reach * 0.4, hipY + (74 - hipY) * 0.74];
  const toe = [x + 1.6 + reach, 74];
  return limb([[x, hipY], knee], w, color) + limb([knee, heel], w * 0.72, color) + limb([heel, toe], w * 0.6, color)
    + ell(toe[0] + 1.4, 74.7, w * 0.72, 1.6, color)
    + line(`M${n(toe[0] + 0.6)} 75.6 l1 0.9 M${n(toe[0] + 2.8)} 75.4 l1.4 0.9 M${n(toe[0] + 4.4)} 74.8 l1.6 0.7`, claw, 0.9);
}
/** A broad bare foot with its toes marked. */
const bareFoot = (x, w, color, s = 1) => ell(x, 74.7, w, 1.9, color)
  + line([-0.5, 0, 0.5].map((t) => `M${n(x + s * w * 0.35 + t * w * 0.7)} 75 l0 1.2`).join(' '), dark(color, 0.35), 0.5);
/** A closed, shaggy outline: an ellipse whose edge is broken into tufts of fur that hang downward. */
function shag(cx, cy, rx, ry, tufts, len, fill) {
  let d = '';
  for (let i = 0; i < tufts * 2; i++) {
    const a = (i / (tufts * 2)) * Math.PI * 2 - Math.PI / 2;
    const out = i % 2 ? len : 0;
    d += `${i ? 'L' : 'M'}${n(cx + Math.cos(a) * (rx + out * 0.7))} ${n(cy + Math.sin(a) * (ry + out * 0.4) + (i % 2 ? len * 0.55 : 0))} `;
  }
  return path(`${d}Z`, fill);
}
/** A ragged cloth from (x0, y) to (x1, y), hanging `len` down to a torn hem of `teeth` points. */
function rag(x0, x1, y, len, teeth, fill, flare = 1) {
  let d = `M${n(x0)} ${n(y)} L${n(x1)} ${n(y)}`;
  const N = teeth * 2;
  for (let i = 0; i <= N; i++) {
    const x = x1 + flare - (i / N) * (x1 - x0 + flare * 2);
    d += ` L${n(x)} ${n(y + len - (i % 2 ? len * 0.32 : (i % 4 ? 0 : len * 0.12)))}`;
  }
  return path(`${d} Z`, fill);
}
/** A glowing eye with a soft halo. */
const glowEye = (x, y, rx, ry, color) => ell(x, y, rx * 2.1, ry * 2.1, color, 'opacity="0.3"') + ell(x, y, rx, ry, color);

/**
 * Where the hands go: `rest` with no weapon, else set by the shoulders (r: the figure's right, on the viewer's left)
 * and the weapon.
 */
function handsFor(weapon, { r, l }, rest) {
  const low = [r[0] - 4.5, r[1] + 18];
  const mid = [r[0] - 5, r[1] + 13];
  const out = [l[0] + 6, l[1] + 11];
  const shield = { r: low, l: [l[0] + 4, l[1] + 14] };
  return {
    sword_shield: shield, mace_shield: shield,
    greatsword: { r: mid, l: rest.l }, spear: { r: mid, l: rest.l }, staff: { r: mid, l: rest.l }, crystal: { r: mid, l: rest.l },
    bow: { r: rest.r, l: out }, shortbow: { r: rest.r, l: out },
    dagger: { r: low, l: rest.l }, dagger_crossbow: { r: low, l: out },
    twin_daggers: { r: low, l: [l[0] + 4.5, l[1] + 18] },
  }[weapon] ?? rest;
}
/** Armor from the gear on a foe's chest (`d`: its outline), over its own rags. None of its own: nothing. */
function armorOver(outfit, d) {
  const fill = { leatherArmor: paint('#7a5232'), mail: paint('#8e959e'), plate: paint(METAL) }[outfit];
  return fill ? path(d, fill) + line(d, dark(fill, 0.3), 0.8) : '';
}

/**
 * Each body draws itself into `o` (back: behind the body, body, head: over the arms, face: crisp on top, shadow) from its
 * painted colours P, and returns how it holds its weapon: { hands, handR, top, belt } (see weaponArt).
 */
const BODIES = {
  goblin(o, P, model, weapon) {
    const sh = { r: [24.5, 39.5], l: [40.5, 40] };
    const hands = handsFor(weapon, sh, { r: [16.5, 62], l: [48, 61.5] });
    const shade = dark(P.skin, 0.14);
    for (const s of [-1, 1]) {
      o.body.push(limb([[32.5 + s * 4, 56], [32.5 + s * 9.5, 63.5], [32.5 + s * 6.4, 73]], 4.4, shade), bareFoot(32.5 + s * 8.6, 5.6, P.skin, s));
    }
    // A pot belly under a hide vest that doesn't close over it.
    o.body.push(path('M25 36 Q32.5 32.5 40 36.5 Q45 46 43.4 53 Q40.5 60 32.8 60 Q24.8 60 22 53 Q21 45 25 36 Z', P.skin));
    o.body.push(ell(33.4, 50.5, 7.6, 7, light(P.skin, 0.35), 'opacity="0.5"'), line('M32.8 53.4 q0.9 0.9 1.8 0', dark(P.skin, 0.4), 0.8));
    o.body.push(path('M25 36 L30.4 34.4 Q26.8 45 28.2 54 L25.8 52 L24 55.5 L21.9 52 Q21.2 44.6 25 36 Z M40 36.4 L35.6 34.6 Q39.4 45 38.8 53.6 L41 52 L42.2 55 L43.6 52 Q44.8 45 40 36.4 Z', P.leather));
    o.body.push(armorOver(model.outfit, 'M25 36 Q32.5 33 40 36.5 L42.6 50 Q33 54 22.6 50 Z'));
    o.body.push(rag(25.5, 40.5, 56.4, 8.4, 3, P.cloth), line('M23.4 56 Q32.6 60.4 42.6 56', P.accent, 1.7));
    o.body.push(arm(sh.r, hands.r, 3.7, P.skin, { len: 27, bend: 1 }), arm(sh.l, hands.l, 3.7, P.skin, { len: 27, bend: -1 }));
    for (const h of [hands.r, hands.l]) o.body.push(circle(h[0], h[1], 2.5, P.skin));
    if (!weapon) o.body.push(claws(hands.r, 100, 2.2), claws(hands.l, 80, 2.2));
    // The head: as wide as the body, ears out past the shoulders, a drooping nose and a grin full of needles.
    const ear = [path('M8 -2 Q17 -10.5 26 -11 L21.6 -5.4 L22.4 -3.6 Q17 2.6 9 5.4 Z', P.skin), path('M10 -1 Q16.5 -7.4 22.6 -8.8 Q17.8 -0.6 10 2.8 Z', mix(P.skin, '#c05a48', 0.4))];
    const b = [ear.join(''), mirror(ear),
      path('M-10.6 -1.5 Q-11 -11 0 -11.4 Q11 -11 10.8 -1.5 Q11 5 5.6 9 Q1.6 11.8 -3 9.6 Q-10.2 6 -10.6 -1.5 Z', P.skin),
      line('M-5 -9 Q0 -10.8 5 -9.2', light(P.skin, 0.4), 0.8, 'opacity="0.6"'),
      path('M-9.8 -4.2 Q-4.6 -7 0.6 -2.6 Q6 -7 10.4 -4.2 L9.8 -1.8 Q5.6 -4.2 0.8 -0.4 Q-4.6 -4.2 -9.4 -1.8 Z', dark(P.skin, 0.22)),
    ];
    if (model.cap) {
      b.push(path('M-11 -3.4 Q-11.6 -12.6 0 -13 Q11.6 -12.6 11 -3.4 Q0 -8.6 -11 -3.4 Z', P.cap), line('M0 -13 L0.2 -6.2 M-1.4 -11 l2.8 0.6 M-1.4 -9 l2.8 0.6', light(P.cap, 0.3), 0.6));
    } else b.push(path('M-2 -11 L-3.6 -16 L-0.6 -13.4 L0.6 -18 L1.8 -13.4 L4.6 -15.6 L2.6 -11 Z', paint('#2a2420')));
    b.push(path('M-7.4 4.6 Q0 11.4 8.4 4.8 Q1.6 8 -7.4 4.6 Z', '#3a1410'));
    b.push(path('M-0.6 -1.6 Q3 -0.4 6.6 5.4 Q7.4 7.8 4.6 7.2 Q0.4 6.4 -1.6 3.6 Q-2.2 1 -0.6 -1.6 Z', dark(P.skin, 0.12)));
    const f = [];
    for (const x of [-4.8, 5.4]) f.push(ell(x, -0.6, 2.9, 2.2, P.eyes), ell(x + 0.5, -0.5, 0.75, 1.9, INK), circle(x - 0.8, -1.4, 0.5, '#fff'));
    f.push(path('M-5.4 5.4 l0.8 2 l0.9 -1.5 Z M-2.6 6.4 l0.8 1.9 l0.9 -1.6 Z M7 5.6 l-0.6 1.9 l-0.9 -1.3 Z', BONE));
    o.head.push(place(33, 23.5, 1, 0, b));
    o.face.push(place(33, 23.5, 1, 0, f));
    return { hands, handR: 2.4, top: 8, belt: [38, 56] };
  },

  hobgoblin(o, P, model, weapon) {
    const sh = { r: [18.5, 28.5], l: [45.5, 28.5] };
    const hands = handsFor(weapon, sh, { r: [12.5, 56], l: [51.5, 56] });
    const iron = paint('#5c6068');
    // Short bowed legs in greaves, on bare clawed feet.
    for (const s of [-1, 1]) {
      const x = 32 + s * 7;
      o.body.push(limb([[32 + s * 5.4, 54], [32 + s * 9, 62], [x, 72.5]], 6.2, P.skin));
      o.body.push(path(`M${n(x - 3.8 + s)} 62 L${n(x + 3.8 + s)} 62 L${n(x + 3)} 71.5 L${n(x - 3)} 71.5 Z`, iron), circle(x + s * 1.4, 61.6, 3, light(iron, 0.12)));
      o.body.push(bareFoot(x + s * 1.6, 5.2, P.skin, s), line(`M${n(x + s * 1.6 - 3)} 75.4 l-0.6 1.1 M${n(x + s * 1.6)} 75.8 l0 1.1 M${n(x + s * 1.6 + 3)} 75.4 l0.6 1.1`, BONE, 0.9));
    }
    // A barrel chest in rows of red lacquered plates, laced with cord, over a skirt of the same.
    const rows = (y0, y1, half0, half1, count) => {
      for (let i = 0; i < count; i++) {
        const y = y0 + ((y1 - y0) * i) / count;
        const h = (y1 - y0) / count;
        const w = half0 + ((half1 - half0) * i) / count;
        o.body.push(path(`M${n(32 - w)} ${n(y)} L${n(32 + w)} ${n(y)} L${n(32 + w - 0.3)} ${n(y + h + 0.8)} Q32 ${n(y + h + 1.6)} ${n(32 - w + 0.3)} ${n(y + h + 0.8)} Z`, i % 2 ? dark(P.armor, 0.12) : P.armor));
        o.body.push(line(`M${n(32 - w + 0.8)} ${n(y + h * 0.8)} Q32 ${n(y + h * 0.8 + 0.9)} ${n(32 + w - 0.8)} ${n(y + h * 0.8)}`, P.accent, 0.6, 'stroke-dasharray="1.1 1.3" opacity="0.8"'));
      }
    };
    o.body.push(path('M18 26 Q32 21 46 26 L43 49 L21 49 Z', P.leather));
    rows(28, 48, 13.4, 10.6, 5);
    for (const [x, w] of [[24, 7], [32, 7.4], [40, 7]]) o.body.push(path(`M${n(x - w / 2)} 50 h${w} l0.5 10.4 h${n(-w - 1)} Z`, x === 32 ? P.armor : dark(P.armor, 0.16)), line(`M${n(x - w / 2 + 0.6)} 58.4 h${n(w - 1.2)}`, P.accent, 0.8));
    o.body.push(path('M21 47.4 L43 47.4 L43.4 51 L20.6 51 Z', P.leather), circle(32, 49.2, 2, P.accent));
    // Long, heavy arms under square shoulder boards.
    o.body.push(arm(sh.r, hands.r, 6, P.skin, { len: 30, bend: 1 }), arm(sh.l, hands.l, 6, P.skin, { len: 30, bend: -1 }));
    for (const [s, S, h] of [[-1, sh.r, hands.r], [1, sh.l, hands.l]]) {
      const el = elbowOf(S, h, 30, s < 0 ? 1 : -1);
      o.body.push(limb([[el[0] + (h[0] - el[0]) * 0.3, el[1] + (h[1] - el[1]) * 0.3], [el[0] + (h[0] - el[0]) * 0.75, el[1] + (h[1] - el[1]) * 0.75]], 5.8, iron), circle(h[0], h[1], 3.2, P.skin));
      const x = S[0] + s * 1.4;
      for (const i of [2, 1, 0]) o.body.push(path(`M${n(x - 5)} ${n(24 + i * 3.4)} L${n(x + 5)} ${n(24 + i * 3.4)} L${n(x + 5.4 + s * 0.4)} ${n(28.6 + i * 3.4)} L${n(x - 5.4 + s * 0.4)} ${n(28.6 + i * 3.4)} Z`, i % 2 ? dark(P.armor, 0.14) : P.armor), line(`M${n(x - 4.4)} ${n(27.4 + i * 3.4)} h8.8`, P.accent, 0.6, 'opacity="0.8"'));
    }
    // A wide face under an iron cap: ears swept up past the brim, a flat dark nose, and fangs from the lower jaw.
    const ear = [path('M7 -1 Q13 -7 18.6 -14 Q18 -3 8 4 Z', P.skin), path('M8.6 -0.6 Q13 -5 16.6 -10 Q15.6 -2.6 8.8 1.8 Z', dark(P.skin, 0.25))];
    const b = [path('M-2 -10 Q-7 -17.4 -15 -14 Q-9.4 -12 -8 -5.6 Z', P.plume), path('M-0.6 -11 Q-4 -19.4 -11.4 -17.4 Q-6.6 -14.4 -5.4 -8 Z', dark(P.plume, 0.14)),
      ear.join(''), mirror(ear),
      path('M-8.6 -3 Q-8.6 -10 0 -10 Q8.6 -10 8.6 -3 L9.2 4 Q8 10.4 0 10.6 Q-8 10.4 -9.2 4 Z', P.skin),
      path('M-9 -1.6 Q-10 -11.6 0 -12.4 Q10 -11.6 9 -1.6 Q0 -5.6 -9 -1.6 Z', iron),
      line('M-9 -2 Q0 -6 9 -2', P.accent, 1.3), path('M-1.1 -12.6 L1.1 -12.6 L1.5 -3.4 L-1.5 -3.4 Z', dark(iron, 0.2)),
      path('M-7.6 -1 Q-3.6 -3 0 0 Q3.6 -3 7.8 -1 L7 0.8 Q3.6 -0.8 0.2 1.8 Q-3.6 -0.8 -7 0.8 Z', dark(P.skin, 0.4)),
      path('M-1.6 0.6 L2 0.6 Q4 4.4 3 5 Q0.4 6 -2.2 5 Q-3 4 -1.6 0.6 Z', mix(P.skin, '#5a1a3a', 0.5)),
      line('M-5.4 7.6 Q0.4 6 6.2 7.6', '#3a1410', 1.1),
    ];
    const f = [];
    for (const x of [-4, 4.4]) f.push(path(`M${x - 2} 1.2 L${x + 2} ${x < 0 ? 2.2 : 0.8} Q${x} 3.6 ${x - 2} 1.2 Z`, P.eyes), circle(x + 0.2, 1.8, 0.6, INK));
    f.push(path('M-4.6 7.8 L-4 4.2 L-2.8 7.4 Z M4 7.4 L5.2 4.2 L5.8 7.8 Z', BONE));
    o.head.push(place(32.4, 18.4, 0.98, 0, b));
    o.face.push(place(32.4, 18.4, 0.98, 0, f));
    return { hands, handR: 3, top: 6, belt: [40, 49] };
  },

  orc(o, P, model, weapon) {
    const sh = { r: [15.5, 30], l: [49, 31] };
    const hands = handsFor(weapon, { r: [16.5, 30], l: [47, 31] }, { r: [9.5, 58], l: [55, 58] });
    const shade = dark(P.skin, 0.16);
    for (const s of [-1, 1]) {
      const x = 32 + s * 8;
      o.body.push(limb([[32 + s * 6, 54], [32 + s * 9.4, 63], [x, 72]], 7.6, shade));
      // Fur wrapped round the shins with cord, and bare feet.
      o.body.push(bareFoot(x + s * 1.4, 6, P.skin, s), rag(x - 4.6, x + 4.6, 62.4, 11, 3, P.cloth, 0.6), line(`M${n(x - 4.6)} 65 l9.2 1.4 M${n(x - 4.8)} 68.6 l9.4 1.2`, dark(P.cloth, 0.4), 0.9));
    }
    // The torso is a wedge: shoulders twice the waist, bare green muscle under two crossed straps.
    o.body.push(path('M12.5 31 Q14 23 24 21.5 L40 21.5 Q51 23 52 31.5 Q50 42 43.4 50 L42 56 L22.4 56 L21.4 50 Q14 42 12.5 31 Z', P.skin));
    o.body.push(path('M18 31 Q25 27.6 31.6 31.4 L31.6 38 Q24.6 42 19 36.4 Z M33.4 31.4 Q40 27.6 47 31 Q46.4 37.6 40.4 40.4 Q36 41 33.4 38 Z', light(P.skin, 0.24), 'opacity="0.55"'));
    o.body.push(line('M32.5 40 L32.5 52 M27.4 43.4 h10 M27.8 47.4 h9.4', dark(P.skin, 0.3), 0.8, 'opacity="0.7"'));
    if (model.plated) {
      const iron = paint('#575a62');
      o.body.push(path('M20 40 Q32.4 45 45 40 L42.6 52 Q32.4 55 22 52 Z', iron), line('M20.6 43.4 Q32.4 48 44.4 43.4 M21.4 47.4 Q32.4 51.6 43.4 47.4', dark(iron, 0.35), 0.8));
    }
    o.body.push(line('M17 27 L42 50 M47.6 27.6 L23 50', P.leather, 2.8), circle(32.6, 41, 3, P.accent), circle(31.8, 40.2, 1, light(P.accent, 0.4)));
    o.body.push(armorOver(model.outfit, 'M17 27 Q32 34 48 27 L44 52 L21.4 52 Z'));
    o.body.push(rag(21.6, 43, 53, 12.5, 4, P.cloth, 1.6), path('M20.8 50.6 L43.8 50.6 L43.4 55 L21.2 55 Z', P.leather), circle(32.5, 52.8, 2.4, BONE), circle(31.7, 52.5, 0.6, INK), circle(33.3, 52.5, 0.6, INK));
    // Arms like clubs, down to the knee.
    o.body.push(arm(sh.r, hands.r, 8.4, P.skin, { len: 32, bend: 1, fore: 0.9 }), arm(sh.l, hands.l, 8.4, P.skin, { len: 32, bend: -1, fore: 0.9 }));
    for (const [S, h, bend] of [[sh.r, hands.r, 1], [sh.l, hands.l, -1]]) {
      const el = elbowOf(S, h, 32, bend);
      const at = (t) => [el[0] + (h[0] - el[0]) * t, el[1] + (h[1] - el[1]) * t];
      o.body.push(limb([at(0.4), at(0.72)], 8, P.leather), circle(h[0], h[1], 4.3, P.skin));
    }
    const spike = (x, y, s) => path(`M${n(x - 2)} ${n(y)} L${n(x + s * 1.6)} ${n(y - 6)} L${n(x + 2.2)} ${n(y + 0.6)} Z`, BONE);
    if (model.plated) {
      const iron = paint('#6a6d76');
      for (const [x, s] of [[14.6, -1], [50, 1]]) o.body.push(spike(x + s * 3.6, 23.6, s), spike(x - s * 2, 22, s), path(`M${n(x - 7.4)} 32.4 Q${n(x - 7)} 21.6 ${x} 21.4 Q${n(x + 7)} 21.6 ${n(x + 7.4)} 32.4 Q${x} 28.8 ${n(x - 7.4)} 32.4 Z`, iron), line(`M${n(x - 6.4)} 29.6 Q${x} 25.8 ${n(x + 6.4)} 29.6`, dark(iron, 0.3), 0.8));
    } else o.body.push(shag(16.4, 25, 8, 4.6, 9, 2.8, dark(P.cloth, 0.2)), shag(16, 24.4, 6, 2.8, 8, 1.8, P.cloth));
    // No neck: the head hangs forward between the shoulders, more jaw than skull.
    const b = [path('M-7 -1 L-13.4 -5.6 L-8 3.6 Z M7 -1 L13.6 -5.6 L8.4 3.6 Z', dark(P.skin, 0.08)),
      path('M-6.8 -4 Q-6.4 -9.4 0 -9.6 Q6.8 -9.4 7.2 -4 L10.4 4 Q10.4 11 4 12.4 L-3 12.4 Q-9.6 11 -9.6 4 Z', P.skin),
      path('M-8.4 4.4 Q0.4 1.6 9.6 4.4 Q10.6 11.2 4 12.6 L-3 12.6 Q-9.8 11.2 -8.4 4.4 Z', light(P.skin, 0.14)),
      path('M-8 -3.4 Q-3.4 -5.6 0.2 -2.6 Q4 -5.6 8.4 -3.4 L7.8 -1 Q4 -2.6 0.4 0 Q-3.4 -2.6 -7.4 -1 Z', dark(P.skin, 0.34)),
      path('M-1.8 -0.6 L2.4 -0.6 Q4.6 2.4 3.2 3 Q0.4 3.8 -2.4 3 Q-3.6 2.4 -1.8 -0.6 Z', dark(P.skin, 0.2)),
      path('M-6.6 6 Q0.4 4 7.6 6 Q0.4 7.8 -6.6 6 Z', '#2a1010')];
    if (model.plated) b.push(line('M-5.4 -8 L-1.4 4.6 M-5.2 -4.4 l2.4 -0.7 M-4 -0.6 l2.4 -0.8', mix(P.skin, '#c08a78', 0.7), 0.9), line('M-3 -8.4 Q0.4 -9.6 4 -8.2', light(P.skin, 0.4), 0.8, 'opacity="0.6"'));
    else b.push(path('M-3.6 -8.6 L-6 -15.6 L-1.6 -12 L-0.4 -19 L2 -12.4 L6.4 -16.4 L4.4 -8.4 Q0.4 -10.4 -3.6 -8.6 Z', P.hair));
    const f = [];
    for (const x of [-3.9, 4.4]) f.push(glowEye(x, -0.2, 1.6, 0.9, P.eyes), circle(x + 0.2, -0.2, 0.5, INK));
    f.push(path('M-6.6 6.8 L-7 -0.4 L-3.6 6.2 Z M4.6 6.2 L8.2 -0.4 L7.8 6.8 Z', BONE), path('M-2.4 6.4 l0.8 -1.8 l0.8 1.8 Z M1.4 6.4 l0.8 -1.8 l0.8 1.8 Z', BONE));
    o.head.push(place(34, 21, 1, 0, b));
    o.face.push(place(34, 21, 1, 0, f));
    return { hands, handR: 3.9, top: 6, belt: [41, 53] };
  },

  bugbear(o, P, model, weapon) {
    const sh = { r: [16.5, 34], l: [48.5, 35] };
    const hands = handsFor(weapon, { r: [17.5, 34], l: [46, 35] }, { r: [9.5, 63], l: [55.5, 63] });
    const shade = dark(P.skin, 0.18);
    for (const s of [-1, 1]) {
      const x = 32.5 + s * 9;
      o.body.push(shag(x, 65, 5.8, 8, 8, 2.4, shade), ell(x + s * 1.4, 74.4, 6.8, 2.3, dark(P.muzzle, 0.25)), claws([x + s * 1.4 - 3, 73.4], 90, 2, BONE, 1), claws([x + s * 1.4 + 3, 73.4], 90, 2, BONE, 1));
    }
    // One shaggy mass from ears to hips, wider at the bottom.
    o.body.push(shag(32.5, 46, 16.5, 19, 17, 3.6, P.skin), shag(32.5, 33, 17, 9, 13, 3.4, P.skin));
    o.body.push(shag(33.6, 51, 9.6, 11, 11, 2.6, mix(P.skin, P.muzzle, 0.5)));
    o.body.push(line('M20 40 l-1.6 4 M23 44 l-1.2 3.6 M44.6 42 l1.4 4 M42 58 l1 3 M24 57 l-1 3.4', shade, 0.9));
    o.body.push(line('M20 31 L44 56', P.leather, 3), armorOver(model.outfit, 'M19 35 Q32 40 46 35 L46 56 L19 56 Z'));
    // A belt of trophies.
    o.body.push(line('M16.4 57.4 Q32.5 64.4 48.8 57.4', P.leather, 3));
    for (const x of [24.6, 40.6]) o.body.push(circle(x, 63, 3, BONE), path(`M${x - 1.6} 64.6 h3.2 v2.6 h-3.2 Z`, BONE), circle(x - 1.1, 63, 0.8, INK), circle(x + 1.1, 63, 0.8, INK));
    // Arms like tree limbs, claws at the shin.
    for (const [S, h, bend, a] of [[sh.r, hands.r, 1, 96], [sh.l, hands.l, -1, 84]]) {
      const el = elbowOf(S, h, 34, bend);
      const m = [(el[0] + h[0]) / 2, (el[1] + h[1]) / 2];
      o.body.push(limb([S, el, h], 8.6, P.skin), shag(S[0], S[1] + 2, 6, 6, 8, 2.6, P.skin), shag(el[0], el[1], 5, 5, 8, 2.6, P.skin), shag(m[0], m[1], 4.8, 4.8, 8, 2.6, shade));
      o.body.push(circle(h[0], h[1], 4.4, dark(P.muzzle, 0.25)));
      if (!weapon) o.body.push(claws(h, a, 5, BONE, 1.5));
    }
    // A bear's ears and a wide, low muzzle, set straight into the chest.
    const ear = [ell(10.6, -7.4, 5.2, 5.6, P.skin), ell(10.9, -7, 2.9, 3.4, dark(P.muzzle, 0.3))];
    const b = [ear.join(''), mirror(ear), shag(0, 0, 11.4, 10, 13, 2.6, P.skin), path('M-7 -10 L-4.6 -14.6 L-1.8 -11.4 L0.4 -16 L2.6 -11.4 L5.6 -14.4 L7 -9.6 Z', P.hair),
      path('M-9.4 -3 Q-4.6 -6.4 0.6 -2.6 Q5.6 -6.4 10.2 -3 L9.4 -0.8 Q5.4 -3.4 0.8 -0.6 Q-4.6 -3.4 -8.8 -0.8 Z', P.hair),
      ell(1.2, 5, 8, 5.4, P.muzzle), path('M-2 -0.6 L4.4 -0.6 Q5.4 2.6 1.2 3.4 Q-3 2.6 -2 -0.6 Z', '#241a1a'),
      path('M-5.2 5.4 Q1.2 3.6 7.8 5.4 Q6.6 10 1.2 10 Q-4 10 -5.2 5.4 Z', '#3a1212')];
    const f = [];
    for (const x of [-4.8, 6]) f.push(glowEye(x, -1.2, 1.7, 1.3, P.eyes), circle(x + 0.3, -1.2, 0.65, INK));
    f.push(path('M-4.4 5.2 l1.4 3.4 l1.2 -3.7 Z M4.4 4.9 l1.4 3.6 l1.2 -3.3 Z M-1 9.9 l0.9 -2.4 l0.9 2.4 Z M1.8 9.9 l0.9 -2.4 l0.9 2.2 Z', BONE));
    o.head.push(place(33.6, 22.4, 1, 0, b));
    o.face.push(place(33.6, 22.4, 1, 0, f));
    return { hands, handR: 4, top: 6, belt: [42, 57] };
  },

  gnoll(o, P, model, weapon) {
    const sh = { r: [22, 34], l: [39.5, 35.5] };
    const hands = handsFor(weapon, sh, { r: [15, 59], l: [48, 58] });
    const spot = dark(P.skin, 0.48);
    const spots = (list) => list.map(([x, y, r]) => ell(x, y, r, r * 0.8, spot, 'opacity="0.75"')).join('');
    // A stub of a tail, and long lean legs bent like a dog's.
    o.back.push(path('M25 50 Q14 52 9.6 61 Q15 62.4 27 57 Z', P.skin), path('M13 54.6 Q9.6 57 8 63.4 Q12.4 62.8 15.6 59.6 Z', P.hair));
    o.body.push(beastLeg(26.6, 52, 6.6, dark(P.skin, 0.14)), beastLeg(36.4, 52, 6.6, P.skin, { reach: 1 }));
    // The back slopes up to high shoulders, with a stiff mane down it.
    o.back.push(path('M34 6 L26 5 L28 10 L20 11.6 L23 16 L14.6 19.4 L19 23.4 L11.6 28.4 L17 31.6 L12 38 L18.6 39 L16.4 46 L23.6 45 L30 30 Z', P.hair));
    o.body.push(path('M19 33 Q23 25 33 26.4 Q42 28 42.4 36 Q41.4 45 38.6 50 L38.8 56 L23.8 56 L24.4 49 Q19.4 42 19 33 Z', P.skin));
    o.body.push(path('M31 30 Q40 30.6 40.8 37 Q40 45 37.4 50 L32 52 Q29 40 31 30 Z', light(P.skin, 0.34), 'opacity="0.7"'));
    o.body.push(spots([[23, 37, 1.6], [26.4, 42, 1.4], [22.6, 32.6, 1.3], [27, 48, 1.2], [27.4, 34, 1.1]]));
    o.body.push(line('M22 30 L39.6 47.6', P.leather, 2.6), line('M39 30 L25 47', P.leather, 1.8), armorOver(model.outfit, 'M20.6 31 Q31 36 42 32 L39 52 L24.4 52 Z'));
    o.body.push(rag(23.6, 39.6, 53.4, 11, 3, P.cloth), line('M23.4 53 L39.4 53', P.leather, 2.8), path('M29 54.6 l1.2 4.4 l1.4 -4.4 Z M33.6 54.6 l1.2 4.4 l1.4 -4.4 Z', BONE));
    o.body.push(arm(sh.r, hands.r, 5, P.skin, { len: 29, bend: 1, foreColor: dark(P.skin, 0.12) }), arm(sh.l, hands.l, 5, P.skin, { len: 29, bend: -1, foreColor: dark(P.skin, 0.12) }));
    for (const [S, h, bend, a] of [[sh.r, hands.r, 1, 100], [sh.l, hands.l, -1, 75]]) {
      const el = elbowOf(S, h, 29, bend);
      o.body.push(spots([[S[0] + (el[0] - S[0]) * 0.55, S[1] + (el[1] - S[1]) * 0.55, 1.2], [el[0], el[1], 1.1]]), circle(h[0], h[1], 3, P.muzzle));
      if (!weapon) o.body.push(claws(h, a, 3.4, BONE, 1.2));
    }
    // A thick neck thrust forward, and a hyena's head in profile, laughing.
    o.head.push(path('M22 31 Q25 18 35 12 L44 22 Q42 31 36 35 Z', P.skin), spots([[28, 26, 1.5], [32, 29.6, 1.2], [30, 20.6, 1.2]]));
    const b = [ell(-6.6, -9.4, 4, 5, dark(P.skin, 0.2), 'transform="rotate(-24 -6.6 -9.4)"'),
      path('M-9 1 Q-9.4 -8.4 0 -8.8 Q6 -8.8 9 -4.6 L15.4 -2.6 Q19 -1 18.6 2.6 L17.6 4.6 L5 5.4 Q-1 12 -6.4 8 Q-8.8 5 -9 1 Z', P.skin),
      path('M3 5.2 L17 6.6 Q17.4 9.6 13.6 10 L3.4 10.4 Q-1.4 10 -1 6.4 Z', dark(P.muzzle, 0.05)),
      path('M4 4.8 L17.4 4.4 L16 7 L4.6 8 Z', '#7a1c1c'), path('M7 6.6 Q12 5.2 15 8 Q13.4 9 7.6 8.6 Z', '#d8707a'),
      path('M8.6 -4.8 L15.4 -2.6 Q19 -1 18.6 2.6 L17.6 4.6 L6.8 5.2 Q5.4 0 8.6 -4.8 Z', P.muzzle),
      ell(17.4, -1.4, 2.2, 1.7, INK),
      ell(0.6, -11, 4.4, 5.4, P.skin, 'transform="rotate(10 0.6 -11)"'), ell(1, -10.6, 2.4, 3.4, dark(P.muzzle, 0.1), 'transform="rotate(10 1 -10.6)"'),
      spots([[-5, 0.6, 1.3], [-3.6, 5, 1.1], [-5.6, -4.4, 1]]),
      path('M1.6 -4.4 Q5 -5.6 8.4 -3 L8 -1.6 Q5 -3.4 1.8 -2.4 Z', dark(P.muzzle, 0.2))];
    const f = [glowEye(4.8, -1.6, 1.7, 1.2, P.eyes), circle(5.2, -1.6, 0.6, INK),
      path('M7.6 5 l0.9 2.4 l1 -2.5 Z M11 4.8 l0.9 2.4 l1 -2.5 Z M14.6 4.6 l0.8 2.6 l1.2 -2.8 Z M9.4 8.4 l0.8 -1.8 l0.8 1.7 Z M12.6 8.4 l0.8 -1.9 l0.9 1.6 Z', BONE)];
    o.head.push(place(39, 18.6, 1, 6, b));
    o.face.push(place(39, 18.6, 1, 6, f));
    return { hands, handR: 2.9, top: 6, belt: [37, 53] };
  },

  kobold(o, P, model, weapon) {
    const sh = { r: [25.5, 41], l: [38.5, 42] };
    const hands = handsFor(weapon, sh, { r: [17, 58], l: [47, 56] });
    const back = dark(P.skin, 0.2);
    // A whip of a tail with a row of spines.
    o.back.push(path('M29 51 Q12 54 7 66 Q4.6 73 9.6 75 Q6.6 68 13.4 63.6 Q21 60 31 61 Z', P.skin), path('M22 53.6 l-3.4 -3.6 l0.2 5.2 Z M16.4 57 l-4.4 -2.6 l1.6 5 Z M11.4 62 l-4.6 -1.4 l2.6 4.6 Z', back));
    o.body.push(beastLeg(27.6, 56, 5, back), beastLeg(36.4, 56, 5, P.skin, { reach: 1 }));
    o.body.push(path('M25 40 Q31 34.6 38.6 38 Q43.4 44 41.4 52 Q39 60.4 31.6 60 Q24.4 59 23.6 51 Q23 44.6 25 40 Z', P.skin));
    o.body.push(path('M34 38 Q41.6 40 40.8 49 Q39.4 58 33.4 59.4 Q30.4 48 34 38 Z', P.belly), line('M32.8 43 Q37 44.4 41 43.4 M32.4 47.4 Q37 49 40.8 47.6 M32.4 51.8 Q36.6 53.4 40 52 M33 56 Q36 57 38 56', dark(P.belly, 0.28), 0.7));
    o.body.push(line('M25.6 41 L40 54.6', P.leather, 2.2), path('M33.4 47 h4.4 v4 q-2.2 1.4 -4.4 0 Z', dark(P.leather, 0.15)), armorOver(model.outfit, 'M25 41 Q32 44 40 40 L40.6 54 L24.6 54 Z'));
    o.body.push(rag(25, 40, 57, 7.4, 3, P.cloth), line('M24.4 56.6 Q32 60 40.6 56.4', P.accent, 1.5));
    o.body.push(arm(sh.r, hands.r, 3.4, back, { len: 23, bend: 1 }), arm(sh.l, hands.l, 3.4, P.skin, { len: 23, bend: -1 }));
    for (const [h, a] of [[hands.r, 105], [hands.l, 60]]) { o.body.push(circle(h[0], h[1], 2.2, P.skin)); if (!weapon) o.body.push(claws(h, a, 2.6)); }
    // A dragon's head on a child's body: horns swept back, a long toothy snout.
    o.head.push(path('M27 41 Q26 32 30 26 L40 30 Q40 37 37.4 41 Z', P.skin));
    const horn = 'M-3 -7 Q-11 -15.6 -23 -14 Q-14 -10 -7.6 -1 Z';
    const b = [path('M1 -8 Q-4 -18.6 -15 -20 Q-8 -13.4 -4.4 -5 Z', dark(P.horn, 0.2)), path(horn, P.horn), line('M-8 -9.4 l-1.6 3 M-12.4 -12 l-1.4 2.6', dark(P.horn, 0.3), 0.7),
      path('M-7 2 L-14.4 3.4 L-7.4 6 L-12.4 9.4 L-4.4 9.4 Z', dark(P.crest ?? P.skin, 0.3)),
      path('M0 5.6 L18 6 Q19.6 9 15.6 10 L3 11.6 Q-4 11 -2.6 6.6 Z', light(P.skin, 0.25)),
      path('M2 5.4 L18 5 L16.4 7.6 L3 8.4 Z', '#5a1414'),
      path('M-9.6 2 Q-10 -8.6 0 -9.4 Q6 -9.4 9.6 -5 L18 -2.4 Q22 -0.6 21.4 3 Q20.6 5.6 16.8 5.6 L5 6.4 Q-1 11.6 -6 8.6 Q-9.4 6.4 -9.6 2 Z', P.skin),
      path('M18 -2.6 L20.4 -6 L21 -1.2 Z M2.6 -9 L4.6 -12.6 L6.6 -7.4 Z', back),
      line('M6 -0.6 Q12 -1 17 0.6 M7 2.4 Q12 1.8 16 3', dark(P.skin, 0.2), 0.6), circle(19.4, 0.4, 0.8, INK),
      path('M-0.6 -5.6 Q4 -7.6 8.6 -4 L8 -2.4 Q4 -4.8 -0.2 -3.4 Z', dark(P.skin, 0.4))];
    const f = [ell(3.6, -1.6, 2.9, 2.5, P.eyes), ell(4.2, -1.5, 0.75, 2.2, INK), circle(2.8, -2.6, 0.55, '#fff'),
      path('M8 5.8 l0.9 2.2 l1 -2.3 Z M11.4 5.6 l0.9 2.2 l1 -2.3 Z M14.8 5.4 l0.9 2.4 l1.1 -2.5 Z', BONE)];
    o.head.push(place(35, 25.6, 1, 4, b));
    o.face.push(place(35, 25.6, 1, 4, f));
    return { hands, handR: 2.1, top: 6, belt: [37, 56] };
  },

  lizardfolk(o, P, model, weapon) {
    const sh = { r: [20, 34], l: [44, 35] };
    const hands = handsFor(weapon, sh, { r: [12.5, 58], l: [51.5, 57] });
    const back = dark(P.skin, 0.2);
    // A tail as thick as a leg, dragging behind.
    o.back.push(path('M30 46 Q12 50 5.6 64 Q2 73.6 5 76 Q12 72 17 67 Q24 62 34 62 Z', P.skin), path('M22 50 l-4.6 -4 l0.4 6.6 Z M15.4 54 l-5.4 -3 l1.8 6.2 Z M10.4 59.4 l-5.4 -1.6 l3 5.4 Z', P.crest));
    o.body.push(beastLeg(26, 53, 8.6, back), beastLeg(37.4, 53, 8.6, P.skin, { reach: 1.4 }));
    o.body.push(path('M17.4 34 Q21 25.6 32 25.6 Q44 26 47 35 Q47 44 42.4 51 L42 58 L22.4 58 L22 51 Q17.6 43 17.4 34 Z', P.skin));
    o.body.push(path('M31 27.4 Q43 28 44.6 36 Q44.4 45 40.4 51.4 L39 57 L31.4 57 Q26.4 42 31 27.4 Z', P.belly), line('M29.6 33 Q37 35.4 44.4 33.4 M29 38 Q37 40.6 44.4 38.6 M29.2 43 Q36.6 45.6 43 43.8 M30 48 Q36 50.4 41.4 48.8 M31 52.6 Q36 54.4 39.8 53.4', dark(P.belly, 0.3), 0.8));
    o.body.push(line('M21.4 38 q1.6 -1.6 3.2 0 M23.4 42.4 q1.6 -1.6 3.2 0 M23 47 q1.6 -1.6 3.2 0 M20.4 34 q1.6 -1.6 3.2 0', back, 0.8));
    o.body.push(armorOver(model.outfit, 'M19 33 Q32 38 46 33 L42 54 L22 54 Z'));
    o.body.push(rag(22.4, 42, 55.4, 11.4, 3, P.cloth, 1.2), line('M21.6 55 L42.4 55', P.leather, 3), path('M30 56.8 l1.4 5 l1.6 -5 Z M34.4 56.8 l1.4 5 l1.6 -5 Z', BONE));
    o.body.push(arm(sh.r, hands.r, 6, back, { len: 28, bend: 1 }), arm(sh.l, hands.l, 6, P.skin, { len: 28, bend: -1 }));
    for (const [h, a] of [[hands.r, 102], [hands.l, 70]]) { o.body.push(circle(h[0], h[1], 3.3, P.skin)); if (!weapon) o.body.push(claws(h, a, 3.6, BONE, 1.3)); }
    // Fins on the forearms' side of the shoulder, and a necklace of teeth.
    o.body.push(path('M14.6 32 L10.6 25.6 L17 27.4 L17.4 21.6 L22.6 28 Z', P.crest));
    // A crocodile's head in profile, with a fan of a crest from brow to back.
    o.head.push(path('M22 33 Q23 22 30 15 L43 22 Q44 30 41 35 Q32 39 22 33 Z', P.skin), path('M33 22 L43 23 Q44 30 41 35 Q37 36.6 34 36 Z', P.belly), path('M24 34.6 Q32 40.6 41.8 35.4', 'none', `stroke="${P.leather}" stroke-width="0.9"`), path('M27.4 36.8 l1 3.4 l1.4 -2.8 Z M31.6 38 l1 3.6 l1.4 -3.4 Z M36 37.6 l1 3.4 l1.4 -4 Z', BONE));
    const b = [path('M4 -7 L6 -13.6 L-0.6 -10.6 L-1.6 -17.6 L-7 -11.6 L-11 -17 L-12 -9.4 L-19 -11 L-15.4 -3.8 L-21 -0.6 L-13 3 L-15.6 8.6 L-6 6 Z', P.crest), line('M-1 -8 L-1.6 -14 M-5 -6.6 L-10 -13.4 M-7.4 -3.6 L-16 -8.4 M-8 0.6 L-17.6 -0.4', dark(P.crest, 0.25), 0.7),
      path('M0 5.8 L19 5.6 Q21.6 8.6 17.6 10 L3 12.4 Q-5 12 -3 6.6 Z', P.belly), path('M2 5.6 L19 4.6 L17.4 7.4 L3 8.6 Z', '#5a1414'),
      path('M-9.4 1.6 Q-9.6 -8 0 -8.6 Q5.6 -8.6 8.6 -4.8 L19 -2.6 Q23.6 -1 23 2.6 Q22 5.2 18 5.2 L5 6.4 Q-1 12 -6 8.8 Q-9.4 6.4 -9.4 1.6 Z', P.skin),
      line('M7 -0.8 Q13 -1.6 19 0.4 M8 2.4 Q13 1.6 18 2.8', back, 0.7), circle(21, -0.2, 0.9, INK),
      path('M-1.4 -5.4 Q3.6 -8 8.8 -4.4 L8 -2.4 Q3.6 -5 -1 -3 Z', back)];
    const f = [ell(3.2, -1.4, 2.4, 2, P.eyes), ell(3.7, -1.4, 0.65, 1.8, INK),
      path('M7 6 l1 2.5 l1.1 -2.7 Z M10.6 5.7 l1 2.5 l1.1 -2.7 Z M14.2 5.4 l1 2.5 l1.1 -2.7 Z M17.6 5.1 l0.8 2.5 l1 -2.7 Z M9.2 8 l0.8 -1.8 l0.9 1.7 Z M13 7.6 l0.8 -1.8 l0.9 1.7 Z', BONE)];
    o.head.push(place(35.6, 17.8, 0.96, 2, b));
    o.face.push(place(35.6, 17.8, 0.96, 2, f));
    return { hands, handR: 3.1, top: 6, belt: [39, 55] };
  },

  skeleton(o, P, model, weapon) {
    const sh = { r: [22, 30], l: [41.6, 30.6] };
    const hands = handsFor(weapon, sh, { r: [16, 55], l: [48, 54] });
    const bone = P.skin;
    const far = dark(bone, 0.16);
    /** A bone: a thin shaft between two knobs. */
    const long = (a, b, w, c) => limb([a, b], w, c) + circle(a[0], a[1], w * 0.95, c) + circle(b[0], b[1], w * 0.95, c);
    if (model.hooded) o.back.push(path('M21 25 Q32 20 43 25 L49 58 L45 53.6 L43 62 L38.6 55 L35 64.6 L30.6 56 L26 63 L23.4 54.6 L17.6 60 Z', dark(P.cloth, 0.3)));
    // Legs: thigh, shin, knee and toes, with the ground showing between them.
    for (const [s, c] of [[-1, far], [1, bone]]) {
      const knee = [32.4 + s * 6.2, 62.4];
      o.body.push(long([32.4 + s * 4.4, 52.6], knee, 2.1, c), long(knee, [32.4 + s * 5.4, 72.6], 1.8, c), circle(knee[0], knee[1], 2.3, light(c, 0.15)));
      o.body.push(line(`M${n(32.4 + s * 5.4)} 73.4 l${n(s * 1 - 2)} 2.4 M${n(32.4 + s * 5.4)} 73.4 l${n(s * 1.6)} 2.8 M${n(32.4 + s * 5.4)} 73.4 l${n(s * 1.4 + 2.4)} 2.4`, c, 1.4));
    }
    // Spine, pelvis, and a cage of ribs with nothing in it.
    for (let y = 26; y < 51; y += 2.7) o.body.push(ell(32 + Math.sin(y * 0.2) * 0.5, y, 1.7, 1.1, far));
    o.body.push(path('M25 28.6 Q32 25.4 39.6 28.6 Q42 36 38.6 42.6 Q32 46 26 42.6 Q22.4 36 25 28.6 Z', '#1e1a1c', 'opacity="0.42"'));
    for (let i = 0; i < 5; i++) {
      const y = 28.4 + i * 3.1;
      const w = [8, 9.2, 9.2, 8.2, 6][i];
      for (const s of [-1, 1]) o.body.push(line(`M${n(32.3 + s * 0.6)} ${n(y)} Q${n(32.3 + s * (w + 1))} ${n(y - 1.4)} ${n(32.3 + s * w)} ${n(y + 2.4)} Q${n(32.3 + s * w * 0.7)} ${n(y + 4)} ${n(32.3 + s * 1.6)} ${n(y + 3)}`, bone, 1.45));
    }
    o.body.push(limb([[32.3, 27], [32.3, 41]], 1.8, light(bone, 0.12)), limb([[22.4, 27.8], [32.3, 26.6], [41.8, 28]], 1.7, bone));
    o.body.push(path('M25 48.6 Q28.6 46.6 32.2 49.4 Q36 46.6 39.6 48.6 Q41 53 36.6 55 Q34.4 55.4 32.2 53 Q30 55.4 27.8 55 Q23.6 53 25 48.6 Z', bone), circle(28.8, 51.4, 1.4, '#2a2224'), circle(35.6, 51.4, 1.4, '#2a2224'));
    o.body.push(armorOver(model.outfit, 'M23 28 Q32 32 41.6 28 L39 46 L26 46 Z'));
    // What's left of a kilt, on a strap.
    o.body.push(rag(26.6, 34, 52.4, 11.6, 2, P.cloth, 0.6), line('M24.6 51.4 L40 51.4', P.leather, 1.7));
    for (const [S, h, bend, c, a] of [[sh.r, hands.r, 1, far, 100], [sh.l, hands.l, -1, bone, 80]]) {
      const el = elbowOf(S, h, 27, bend);
      o.body.push(long(S, el, 1.9, c), long(el, [el[0] + (h[0] - el[0]) * 0.86, el[1] + (h[1] - el[1]) * 0.86], 1.6, c));
      if (!weapon) o.body.push(claws(h, a, 3, c, 1.1, 20)); else o.body.push(circle(h[0], h[1], 2, c));
    }
    // A rusted plate on one shoulder.
    const rust = paint(P.accent);
    o.body.push(path('M16 32.6 Q16.4 24.6 22.6 24.2 Q28 25 28.4 30.6 Q22 28.6 16 32.6 Z', rust), circle(20, 27.6, 0.7, dark(rust, 0.35)), circle(24.6, 26.6, 0.7, dark(rust, 0.35)));
    // A skull too big for the neck, tilted, with the jaw hanging.
    const b = [path('M-5.4 6.6 Q0 8 5.6 6.6 L4.8 12 Q0 14.4 -4.4 12 Z', far), line('M-3.4 9 v2.6 M-1.2 9.4 v2.8 M1.2 9.4 v2.8 M3.4 9 v2.6', '#2a2224', 0.7),
      path('M-9.6 -2 Q-9.6 -11.4 0 -11.6 Q9.8 -11.4 9.8 -2 Q9.6 2.6 6.6 4 L6 8.2 L-5.6 8.2 L-6.4 4 Q-9.4 2.6 -9.6 -2 Z', bone),
      line('M4 -10.6 L2.6 -7.6 L5 -5.6 L3.8 -3.4', dark(bone, 0.45), 0.7),
      path('M-4.4 8.4 v-2 M-2 8.4 v-2.2 M0.4 8.4 v-2.2 M2.8 8.4 v-2.2 M5 8.4 v-2', 'none', 'stroke="#2a2224" stroke-width="0.8"')];
    if (model.hooded) b.push(path('M-11.4 8 Q-14.4 -14.6 0.6 -15 Q14.6 -14.4 12 7.6 L9.6 3.4 Q10.6 -8.6 0.4 -9.4 Q-9.8 -8.8 -9 4 L-9.8 9.6 Z', P.cloth));
    const f = [ell(-3.8, -0.6, 3.1, 3, INK), ell(4.4, -0.6, 3.1, 3, INK), glowEye(-3.6, -0.4, 1, 1, P.eyes), glowEye(4.6, -0.4, 1, 1, P.eyes), path('M0.4 2 L-1.2 5 L2 5 Z', INK)];
    o.head.push(place(32.8, 16.6, 0.94, 7, b));
    o.face.push(place(32.8, 16.6, 0.94, 7, f));
    return { hands, handR: 1.9, top: 6, belt: [37, 51] };
  },

  zombie(o, P, model, weapon) {
    const sh = { r: [26, 32], l: [42, 33] };
    // With no weapon, both arms reach out ahead.
    const hands = handsFor(weapon, sh, { r: [53, 38.5], l: [59, 33] });
    const shade = dark(P.skin, 0.18);
    const gore = P.accent;
    // One leg planted, the other dragging behind on its side.
    o.body.push(limb([[30, 54], [25, 63], [18.6, 71.6]], 5, dark(P.legs, 0.16)), limb([[19.6, 70], [16.6, 73]], 4, shade), ell(13.6, 74.8, 4.8, 1.7, shade));
    o.body.push(limb([[37, 54], [40, 63], [37.6, 72]], 5.4, P.legs), limb([[38.4, 68], [37.8, 73]], 4.4, P.skin), bareFoot(39.6, 5, P.skin), rag(35, 42.6, 62, 7, 2, P.legs, 0.4));
    // The body tips forward from the hips: rotten flesh and bare ribs, with a rag of a shirt left on its back.
    o.body.push(path('M23.6 31 Q34 26.4 44.6 31 L42 48 L42 57 L27.6 57 L27.6 49 Q22.6 40 23.6 31 Z', P.skin));
    o.body.push(path('M35 36 L42.6 35 L40.6 47 L36 47.6 Z', '#3a1a1c'), line('M35.4 37.8 Q39 36 42.2 37.4 M35.6 40.8 Q39 39 41.8 40.4 M35.8 43.8 Q38.6 42.4 41.2 43.6', paint(BONE), 1.3));
    o.body.push(path('M23.4 31 Q27 28.4 31.4 27.6 L29.4 33 L31.6 37 L28.4 42 L30.6 47 L27.6 51 L27.4 49 Q22.6 40 23.4 31 Z', P.cloth), rag(27, 42.6, 53, 10, 3, P.legs, 0.8), line('M27.4 53.4 Q35 55.4 42.2 53.2', dark(P.legs, 0.4), 1.6));
    o.body.push(path('M35.6 47 Q38.6 45.6 41.4 47.4 L40 51.6 L37.6 50 L36 53 Z', gore), ell(32.4, 34.4, 2, 1.4, dark(P.skin, 0.35), 'opacity="0.7"'), ell(31.6, 50, 1.6, 1.2, dark(P.skin, 0.35), 'opacity="0.7"'));
    o.body.push(armorOver(model.outfit, 'M23.6 32 Q34 36 44.6 32 L42 54 L27 54 Z'));
    const sleeve = (S, h, bend) => {
      const el = elbowOf(S, h, weapon ? 27 : 28.6, bend);
      return limb([S, [S[0] + (el[0] - S[0]) * 0.4, S[1] + (el[1] - S[1]) * 0.4]], 6, P.cloth);
    };
    const opt = weapon ? [{ len: 27, bend: 1 }, { len: 27, bend: -1 }] : [{ len: 28.6, bend: 1 }, { len: 18.6, bend: 1 }];
    o.body.push(arm(sh.r, hands.r, 4.8, shade, opt[0]), sleeve(sh.r, hands.r, 1));
    const reach = arm(sh.l, hands.l, 5.2, P.skin, opt[1]) + (weapon ? '' : ell(49, 34.4, 1.7, 1, gore, 'opacity="0.8"'));
    o.body.push(reach);
    for (const [h, c] of [[hands.r, shade], [hands.l, P.skin]]) {
      o.body.push(circle(h[0], h[1], 2.6, c));
      if (!weapon) o.body.push(claws(h, 34, 3.4, c, 1.5, 24));
    }
    // The head lolls on a stretched neck, jaw hanging, half its hair gone.
    o.head.push(path('M31 32 L33.6 22 L41 24 L39.4 32.6 Q35 34.4 31 32 Z', shade));
    const b = [ell(-8.4, 0.6, 1.6, 2.6, shade), path('M-5.4 5 L6.4 5 Q7 13 1.6 14 Q-4.4 13.6 -5.4 5 Z', shade), path('M-3.6 5 L5 5 Q5.2 11 1.2 11.4 Q-3 11 -3.6 5 Z', '#3a1216'),
      path('M-8.4 -1 Q-8.6 -10 0 -10.2 Q8.4 -10 8.6 -1 Q8.6 3 6.4 6.4 L-5.4 6.4 Q-8 3 -8.4 -1 Z', P.skin),
      path('M-8.8 0.4 L-9.4 -5 Q-7 -11.6 0.6 -11.4 L3.6 -9 L0.4 -8 L1 -5.4 L-2.4 -7 L-3 -3.8 L-5.4 -5.6 L-6 -1.8 L-7.6 -3.4 Z', P.hair),
      path('M4 -9.4 Q8.4 -8 8.6 -3.6 L5.6 -4.4 Z', '#6a2a2c'), ell(-3.6, 0.2, 2.8, 2.5, dark(P.skin, 0.4)), ell(4.2, 0.2, 2.8, 2.5, dark(P.skin, 0.4)), path('M0 2 L-1 4.2 L1.6 4.2 Z', dark(P.skin, 0.5))];
    const f = [circle(-3.5, 0.2, 1.8, P.eyes), circle(4.3, 0.4, 1.8, P.eyes), circle(-3.1, 0.7, 0.5, INK), circle(4.9, -0.2, 0.5, INK),
      path('M-2.8 5.4 l0.6 1.8 l0.8 -1.8 Z M0.4 5.4 l0.7 1.8 l0.8 -1.8 Z M2.4 10.8 l0.6 -1.7 l0.8 1.4 Z', BONE)];
    o.head.push(place(40, 17.6, 1.06, 20, b));
    o.face.push(place(40, 17.6, 1.06, 20, f));
    return { hands, handR: 2.5, top: 8, belt: [40, 53] };
  },

  ghoul(o, P, model, weapon) {
    const sh = { r: [23.6, 43], l: [39, 46] };
    // Down on its haunches, knuckles to the ground.
    const hands = handsFor(weapon, sh, { r: [16.5, 71], l: [54, 70] });
    const shade = dark(P.skin, 0.2);
    const deep = dark(P.skin, 0.42);
    o.shadow = '<ellipse cx="33" cy="76.2" rx="18" ry="2.8" fill="#2a2018" opacity="0.25"/>';
    // Legs folded under it: knees as high as the ribs.
    o.body.push(limb([[26, 62], [13.6, 55]], 5, shade), limb([[13.6, 55], [21, 73]], 3.6, shade), ell(23, 74.8, 5, 1.7, shade), claws([26, 74], 20, 2, BONE, 1));
    // A humped back with every knob of the spine showing.
    o.body.push(path('M19 58 Q13 40 25 34.6 Q36 31.4 42 41 Q44 50 38 57 Q34 66 26 66 Q20 65 19 58 Z', P.skin));
    for (const [x, y] of [[17.4, 50], [17.2, 45.4], [18.8, 41], [21.8, 37.4], [25.6, 35], [30, 33.8]]) o.body.push(circle(x, y, 1.6, light(P.skin, 0.2)), circle(x + 0.5, y + 0.7, 1, shade));
    o.body.push(line('M24 46 Q30 44 34 47 M23.6 50 Q29.6 48 34 51 M24.4 54 Q29.6 52.4 33.4 55', deep, 1.1, 'opacity="0.7"'), rag(21, 35, 61, 9, 3, P.cloth), armorOver(model.outfit, 'M20 44 Q30 36 41 43 L36 60 L21 60 Z'));
    o.body.push(limb([[32, 62], [44.4, 53.6]], 5.4, P.skin), limb([[44.4, 53.6], [40, 73]], 3.8, P.skin), circle(44.4, 53.6, 2.9, light(P.skin, 0.12)), ell(42.6, 74.8, 5.4, 1.8, P.skin), claws([45.6, 74], 20, 2.2, BONE, 1.1));
    // Arms longer than its legs.
    for (const [S, h, bend, c, a] of [[sh.r, hands.r, 1, shade, 70], [sh.l, hands.l, -1, P.skin, 60]]) {
      o.body.push(arm(S, h, 3.8, c, { len: 32, bend }), circle(h[0], h[1], 2.7, c));
      if (!weapon) o.body.push(claws(h, a, 5, BONE, 1.4, 30));
    }
    // Its head hangs out ahead of it: bald, bat-eared, split by its mouth.
    o.head.push(path('M30 38 Q34 30 42 31 L46 42 Q40 48 33 46 Z', P.skin));
    const ear = [path('M-6 -3 Q-13 -9 -16.6 -16 Q-6.6 -14 -1.6 -8 Z', P.skin), path('M-6.4 -5 Q-10.6 -8.6 -13.2 -13 Q-7.4 -11.4 -4 -7.6 Z', deep)];
    const b = [ear.join(''),
      path('M-9 0 Q-9 -9.6 0.4 -10 Q9.6 -9.6 10 -1 Q10.4 4.6 7.6 9 Q3 13 -2 11.6 Q-8.4 8 -9 0 Z', P.skin),
      line('M-4 -7.6 Q0 -9 4 -7.8', light(P.skin, 0.45), 0.9, 'opacity="0.7"'),
      ell(-1.6, -1.2, 3.2, 2.7, deep), ell(6.4, -1.4, 3, 2.7, deep), path('M2.6 1 L1.6 3.4 L4.4 3.4 Z', deep),
      path('M-6 4.4 Q2.6 2.6 9.6 4 Q8.6 11.6 2 11.6 Q-4.4 11 -6 4.4 Z', '#3a0e14')];
    const f = [glowEye(-1.4, -1, 1.5, 1.4, P.eyes), glowEye(6.4, -1.2, 1.5, 1.4, P.eyes),
      path('M-4.6 4.2 l1.1 3 l1.2 -3.2 Z M-1.2 3.7 l1.1 3 l1.2 -3.1 Z M2.4 3.5 l1.1 3 l1.2 -3 Z M6 3.6 l1 3 l1.2 -2.8 Z M-2.4 10.4 l1 -2.8 l1.1 3.3 Z M1.4 11.4 l1 -3 l1.1 2.8 Z M4.8 10.8 l0.9 -2.8 l1.1 1.8 Z', BONE)];
    o.head.push(place(44.6, 36, 1, 8, b));
    o.face.push(place(44.6, 36, 1, 8, f));
    return { hands, handR: 2.5, top: 24, belt: [34, 60] };
  },

  wight(o, P, model, weapon) {
    const sh = { r: [22, 29.6], l: [42.6, 30] };
    const hands = handsFor(weapon, sh, { r: [14, 53], l: [51, 51] });
    const mist = '#a8e4f4';
    // No legs: the shroud frays out into grave mist above the ground.
    o.shadow = `<ellipse cx="32" cy="75.6" rx="16" ry="3" fill="${mist}" opacity="0.28"/><ellipse cx="32" cy="76.2" rx="10" ry="2" fill="#2a2018" opacity="0.2"/>`;
    o.back.push(path('M20 25 Q32 19 44.6 25 Q51 44 53.6 66 L48.6 61 L46.6 71 L41 63 L37 74 L32 65 L27 74 L23 63 L17.4 71 L15.6 61 L10.6 66 Q13.6 44 20 25 Z', dark(P.cloth, 0.3)));
    o.body.push(path('M21 28 Q32 23.6 43.6 28 L41.6 45 Q45.6 56 47 68.4 L43 63.6 L40 72.6 L36 65 L32.4 74 L28.6 65 L24.6 72.6 L21.6 63.6 L17.4 68.4 Q19 56 22.6 45 Z', P.cloth));
    // Old mail to the thigh, eaten into holes.
    o.body.push(path('M21 28 Q32 23.6 43.6 28 L41.6 45 L44.6 59 L41 56 L38.6 61 L34.6 56.6 L31.6 62 L28 56.6 L24.6 60 L20.4 57.6 L22.6 45 Z', P.armor));
    for (let y = 30; y < 56; y += 2) o.body.push(line(`M${n(22.6 + (y % 4 ? 0.7 : 0))} ${y} h${n(y < 45 ? 19 : 20.4)}`, dark(P.armor, 0.32), 0.7, 'stroke-dasharray="0.9 0.8"'));
    o.body.push(path('M35 37 l3.4 -1.4 l1.6 3 l-2 3 l-3.6 -1 Z M25 48.6 l3 -1 l1.4 3 l-3 1.6 Z', '#16181e', 'opacity="0.75"'));
    o.body.push(path('M22 44.4 L42.4 44.4 L42.8 47.6 L21.6 47.6 Z', dark(P.accent, 0.35)), circle(32.2, 46, 2.4, P.accent), armorOver(model.outfit === 'mail' ? '' : model.outfit, 'M22 29 Q32 33 43 29 L41 46 L23 46 Z'));
    // Wasted arms in torn sleeves, with bare bone at the fingers.
    for (const [S, h, bend, a] of [[sh.r, hands.r, 1, 104], [sh.l, hands.l, -1, 66]]) {
      const el = elbowOf(S, h, 27, bend);
      o.body.push(arm(S, h, 3.4, P.skin, { len: 27, bend }), limb([S, el], 5.6, P.cloth), rag(el[0] - 3, el[0] + 3, el[1] - 1, 6.4, 2, P.cloth, 0.8), circle(h[0], h[1], 2.2, P.skin));
      if (!weapon) o.body.push(claws(h, a, 5.4, paint(BONE), 1.2, 20));
    }
    o.body.push(shag(32.2, 27.6, 14.4, 4, 15, 2.8, P.fur));
    // A king's skull: hide shrunk to the bone, a jaw full of teeth, a crown rusted into it, and a few strands of hair adrift.
    o.head.push(line('M26 12 Q19 22 21.6 38 M25 15 Q15.6 24 15.4 34 M27 16 Q23 28 25.4 41 M38.6 12 Q46 22 43 39 M39.8 15 Q49.6 23 49.4 33 M38 17 Q42 28 39.4 42', P.hair, 1.5, 'opacity="0.85"'));
    o.head.push(limb([[32.4, 24], [32.4, 31]], 3.4, dark(P.skin, 0.35)));
    const bone = light(P.skin, 0.3);
    const b = [path('M-4.6 5.4 L5 5.4 L4 12.6 Q0.2 15 -3.6 12.6 Z', dark(bone, 0.25)), path('M-4 6.6 L4.4 6.6 L3.6 9.6 L-3.2 9.6 Z', '#101822'),
      path('M-8 -2.4 Q-8 -10.6 0.2 -10.8 Q8.4 -10.6 8.4 -2.4 Q8.2 1.6 5.6 3.4 L4.8 7.2 L-4.2 7.2 L-5.2 3.4 Q-7.8 1.6 -8 -2.4 Z', bone),
      path('M-6.6 2 L-3.6 6 L-4.6 3 Z M7 2 L4 6 L5 3 Z', dark(P.skin, 0.4)),
      path('M-6.8 -2.8 L-0.9 -0.6 L-1.4 2.6 Q-5.4 3.4 -6.8 -2.8 Z M7.2 -2.8 L1.3 -0.6 L1.8 2.6 Q5.8 3.4 7.2 -2.8 Z', '#0c141e'), path('M0.2 2 L-1 4.6 L1.4 4.6 Z', '#0c141e'),
      line('M-3 7.4 v-1.8 M-1 7.4 v-2 M1.2 7.4 v-2 M3.2 7.4 v-1.8 M-2.2 9.4 v1.6 M0.2 9.6 v1.6 M2.6 9.4 v1.6', '#0c141e', 0.7),
      path('M-8.8 -4.4 L-12.6 -16.4 L-6.4 -10.4 L-5 -19.6 L-1.2 -11.2 L0.2 -15.4 L1.8 -11.2 L6 -21 L6.8 -10.4 L13 -15.4 L9.2 -4.4 Q0.2 -8 -8.8 -4.4 Z', P.accent), path('M0.2 -15.4 L1.8 -11.2 L6 -21 L6.8 -10.4 L13 -15.4 L9.2 -4.4 Q5 -6.4 0.2 -6.4 Z', dark(P.accent, 0.35), 'opacity="0.6"'),
      line('M-8.4 -5.4 Q0.2 -9 8.8 -5.4', dark(P.accent, 0.4), 0.9), circle(0.2, -8.2, 1.3, P.eyes)];
    const f = [glowEye(-3.4, 0, 1.4, 1.1, P.eyes), glowEye(3.8, 0, 1.4, 1.1, P.eyes)];
    o.head.push(place(32.4, 21.6, 0.94, -5, b));
    o.face.push(place(32.4, 21.6, 0.94, -5, f));
    return { hands, handR: 2.2, top: 6, belt: [39, 46] };
  },

  vampireSpawn(o, P, model, weapon) {
    const sh = { r: [22, 36], l: [40.6, 37.6] };
    // Stooped to spring, claws raised in front of it.
    const hands = handsFor(weapon, sh, { r: [13, 45], l: [53.4, 42] });
    const shade = dark(P.skin, 0.2);
    // Up on its toes, knees bent.
    for (const [x, c, r] of [[26, dark(P.legs, 0.1), 0], [36, P.legs, 1]]) {
      const knee = [x + 5.4, 62];
      const heel = [x - 1.4 + r, 69.4];
      o.body.push(limb([[x, 54], knee], 5.6, c), limb([knee, heel], 4.2, c), limb([heel, [x + 1.4 + r, 74]], 2.8, P.skin), ell(x + 3.4 + r, 74.8, 3.8, 1.5, P.skin), claws([x + 6 + r, 74], 24, 1.8, BONE, 0.9), rag(heel[0] - 2.4, heel[0] + 3, 66, 5, 2, c, 0.4));
    }
    // A hunched back, thin as a whip, in the rags of a servant's coat.
    o.body.push(path('M18.6 36 Q22 27.4 33 29 Q43.4 31 43.6 39 Q42 47 38.4 51 L39 57.6 L24.4 57.6 L25 50 Q18.6 44 18.6 36 Z', P.cloth));
    o.body.push(path('M31 31.4 Q38 31.4 40.6 36 Q39.4 45 36 51 L31.6 52 Q29 41 31 31.4 Z', P.skin), line('M31.6 38.6 Q35.6 37.4 39.4 39.4 M31.4 42 Q35 41 38.4 42.8 M31.6 45.4 Q34.6 44.6 37.2 46', shade, 0.9), rag(24, 39.6, 53, 12.4, 4, P.cloth, 1.8), armorOver(model.outfit, 'M20 35 Q32 40 43 36 L39 54 L24.6 54 Z'));
    for (const [S, h, bend, c, a] of [[sh.r, hands.r, 1, shade, -72], [sh.l, hands.l, -1, P.skin, -40]]) {
      const el = weapon ? elbowOf(S, h, 28, bend) : (bend > 0 ? [15.6, 53] : [47, 53.6]);
      o.body.push(limb([S, el], 5.2, dark(P.cloth, 0.1)), rag(el[0] - 3, el[0] + 3, el[1] - 2.4, 6, 2, dark(P.cloth, 0.1), 0.6), limb([el, h], 3.2, c), circle(h[0], h[1], 2.5, c));
      if (!weapon) o.body.push(claws(h, a, 6.4, BONE, 1.4, 27));
    }
    // A bat's ears and a bat's snarl on a bone-white face.
    o.head.push(path('M27 36 Q29 27 35 24 L43 30 Q42 36 38 39 Z', shade));
    const ear = [path('M-6 -2 Q-13.6 -8 -15.6 -17 Q-6.4 -14 -2 -7 Z', P.skin), path('M-6.6 -4.2 Q-11.4 -8.6 -12.8 -13.6 Q-7.4 -11.4 -4.2 -7 Z', mix(P.skin, '#a03048', 0.5))];
    const ear2 = [path('M6.6 -3 Q14 -9 15.4 -16.6 Q7 -14 3 -7.6 Z', P.skin), path('M7.4 -5 Q11.6 -8.8 12.8 -13 Q8 -11.2 5.2 -7.4 Z', mix(P.skin, '#a03048', 0.5))];
    const b = [ear.join(''), ear2.join(''),
      path('M-8.4 -1 Q-8.4 -9.8 0.4 -10 Q8.8 -9.8 9 -1 Q9 4 6 8.4 Q1.8 12.6 -2 9.4 Q-8 5.4 -8.4 -1 Z', P.skin),
      path('M-8.8 0.6 Q-10.4 -11 0.4 -11.6 Q11 -11 9.4 0 Q8.4 -4.6 5 -6.4 L1.4 -1.8 L-2 -6.2 Q-7 -5 -8.8 0.6 Z', P.hair),
      ell(-2.6, 0.4, 2.9, 2.1, dark(P.skin, 0.4)), ell(5, 0.4, 2.8, 2.1, dark(P.skin, 0.4)), path('M1.6 1.4 L0.2 3.6 L3.6 3.6 Z', dark(P.skin, 0.4)),
      path('M-4.4 5 Q1.6 3.4 7.4 4.6 Q6 10.4 1.6 10.4 Q-3 10 -4.4 5 Z', '#4a0c14')];
    const f = [glowEye(-2.4, 0.5, 1.6, 1, P.eyes), glowEye(5, 0.5, 1.6, 1, P.eyes),
      path('M-2.8 4.6 l1 4 l1.3 -4.3 Z M3.6 4.2 l1.2 4 l1.2 -4 Z M0.2 10 l0.7 -1.6 l0.8 1.7 Z M2.4 10 l0.7 -1.6 l0.8 1.4 Z', BONE)];
    o.head.push(place(38.6, 22.6, 0.96, 8, b));
    o.face.push(place(38.6, 22.6, 0.96, 8, f));
    return { hands, handR: 2.4, top: 8, belt: [38, 53] };
  },

  vampire(o, P, model, weapon) {
    const sh = { r: [25, 30], l: [39.4, 30] };
    const hands = handsFor(weapon, sh, { r: [17, 45], l: [48, 44] });
    // Off the ground, toes down, with only a faint shadow below.
    o.shadow = '<ellipse cx="32" cy="76.2" rx="13" ry="2" fill="#2a2018" opacity="0.18"/>';
    // The cape is a pair of bat's wings: ribbed, scalloped, and spread wide.
    const wing = [path('M4 23 Q15 16 27.6 24 Q31 32 29 43 Q24.6 41 22 48.6 Q18.6 47 17 56.6 Q12.6 54.6 9.6 66 Q6.6 58 2 60 Z', P.cape),
      path('M4 26 Q14 20 24.4 26.6 Q27.4 33 26 40.4 Q22.4 40 20.2 46 Q16.6 45.4 15 53.6 Q11 52.6 8.6 61 Q6 56 3 57 Z', P.lining),
      line('M7 27 Q20 26 26 40 M6.6 28 Q16 32 19.8 46 M6 29 Q12.6 38 14.8 53.4', P.cape, 1.1)];
    o.back.push(`<g transform="translate(32 0)">${wing.join('')}${mirror(wing)}</g>`);
    o.back.push(path('M24 27 L40 27 L44 62 L39 58 L36 68 L32 60 L28 68 L25 58 L20 62 Z', dark(P.cape, 0.2)));
    for (const [x, c] of [[29.4, dark(P.legs, 0.1)], [35, P.legs]]) o.body.push(limb([[x, 50], [x + (x < 32 ? -0.4 : 0.6), 62], [x + (x < 32 ? 0.8 : -0.4), 69]], 4, c), path(`M${n(x - 1.6)} 67 L${n(x + 2.4)} 67 L${n(x + 1)} 74 L${n(x - 0.2)} 74 Z`, INK));
    // A narrow, long-waisted body.
    o.body.push(path('M23.6 28.6 Q32.2 24.6 40.8 28.6 L37.6 44 L39 54 L32.2 57.6 L25.4 54 L26.8 44 Z', P.cloth), path('M29.6 26.8 L34.8 26.8 L33.6 36 L32.2 38 L30.8 36 Z', paint('#efe8ea')), circle(32.2, 30, 1.4, P.accent));
    o.body.push(line('M32.2 39 L32.2 54', dark(P.cloth, 0.4), 0.7), circle(32.2, 41, 0.6, P.accent), circle(32.2, 44, 0.6, P.accent), circle(32.2, 47, 0.6, P.accent), line('M26.8 44.6 L37.6 44.6', P.accent, 0.9), armorOver(model.outfit, 'M24 29.6 Q32 33 40.6 29.6 L37.6 48 L26.6 48 Z'));
    for (const [S, h, bend, a] of [[sh.r, hands.r, 1, 128], [sh.l, hands.l, -1, 40]]) {
      o.body.push(arm(S, h, 3.6, P.cloth, { len: 21, bend }), circle(h[0], h[1], 2.2, P.skin));
      if (!weapon) o.body.push(claws(h, a, 5, P.skin, 1.2, 24));
    }
    // A collar like two blades around a long, hollow-cheeked face.
    o.back.push(path('M27 31 L13.6 6.6 Q22 12 27.6 18 Z M37.4 31 L50.8 6.6 Q42.4 12 36.8 18 Z', P.cape));
    o.back.push(path('M28.4 30 L17.4 11 Q24 15.4 28.4 21 Z M36 30 L47 11 Q40.4 15.4 36 21 Z', P.lining));
    o.head.push(limb([[32.2, 24], [32.2, 28]], 4.4, dark(P.skin, 0.2)));
    const ear = [path('M-5.8 -0.6 L-13 -8.4 L-6.4 4 Z', P.skin)];
    const b = [ear.join(''), mirror(ear),
      path('M-6.6 -3 Q-6.6 -10 0 -10.2 Q6.6 -10 6.6 -3 Q6.6 2.4 4.2 6.8 Q0 13 -4.2 6.8 Q-6.6 2.4 -6.6 -3 Z', P.skin),
      path('M-7.4 0 Q-8.6 -11.4 0 -12 Q8.6 -11.4 7.4 0 L6.2 -3.4 Q4.6 -6.4 2.6 -6.8 L0 -2.4 L-2.6 -6.8 Q-4.6 -6.4 -6.2 -3.4 Z', P.hair),
      path('M-5.8 3 Q-4 4.6 -3.4 8 Q-5.6 5.6 -5.8 3 Z M5.8 3 Q4 4.6 3.4 8 Q5.6 5.6 5.8 3 Z', dark(P.skin, 0.3)), line('M-5 -2.2 L-1.4 -0.6 M5 -2.2 L1.4 -0.6', P.hair, 1), line('M0 1 L-0.6 3.4 L0.8 3.6', dark(P.skin, 0.35), 0.6),
      path('M-2.8 5.6 Q0 5 2.8 5.6 Q0 7.4 -2.8 5.6 Z', '#6a0c18')];
    const f = [glowEye(-2.9, 0.6, 1.5, 0.9, P.eyes), glowEye(2.9, 0.6, 1.5, 0.9, P.eyes), path('M-2.2 5.8 l0.7 3 l0.8 -2.8 Z M0.7 6 l0.8 2.8 l0.7 -3 Z', BONE)];
    o.head.push(place(32.2, 18, 0.98, 0, b));
    o.face.push(place(32.2, 18, 0.98, 0, f));
    return { hands, handR: 2.1, top: 6, belt: [36, 45] };
  },

  deathKnight(o, P, model, weapon) {
    const sh = { r: [15.6, 30], l: [48.4, 30] };
    const hands = handsFor(weapon, { r: [16.6, 30], l: [46, 30] }, { r: [10, 55], l: [54, 55] });
    const plate = P.armor;
    const hi = light(plate, 0.2);
    const lo = dark(plate, 0.3);
    const fire = P.eyes;
    o.back.push(path('M17 25 Q32 19 47 25 L56.6 66 L51 61 L49 73 L43 63 L38 75 L32 65 L26 75 L21 63 L15 73 L13 61 L7.4 66 Z', P.cape));
    // Legs like pillars, in plate to the ground.
    for (const s of [-1, 1]) {
      const x = 32 + s * 8;
      o.body.push(path(`M${n(x - 5.4)} 52 L${n(x + 5.4)} 52 L${n(x + 4.6)} 63 L${n(x - 4.6)} 63 Z`, plate), path(`M${n(x - 4.8)} 63 L${n(x + 4.8)} 63 L${n(x + 5.6)} 73 L${n(x - 5.6)} 73 Z`, lo), path(`M${n(x - 5)} 60 L${x} 57.4 L${n(x + 5)} 60 L${x} 67.4 Z`, hi));
      o.body.push(path(`M${n(x - 6.4)} 76.4 L${n(x - 5.8)} 71.6 L${n(x + 5.8)} 71.6 L${n(x + 6.4)} 76.4 Z`, plate), line(`M${n(x - 3)} 72.6 V76 M${n(x + 3)} 72.6 V76`, lo, 0.8));
    }
    // A breastplate cracked across, and something burning blue behind it.
    o.body.push(path('M14.6 27 Q32 21 49.4 27 Q49 38 43.4 47 L44.4 57 L38 55 L32 62 L26 55 L19.6 57 L20.6 47 Q15 38 14.6 27 Z', plate));
    o.body.push(path('M32 25 Q46 25.4 48 28.6 Q47 38 42 46 L32 48.6 Z', lo, 'opacity="0.5"'), line('M19 32 Q32 38 45 32 M21 45.6 Q32 50.6 43 45.6 M20.6 50.4 Q32 55.6 43.4 50.4', P.trim, 1));
    o.body.push(ell(32, 39, 7, 6.6, fire, 'opacity="0.22"'), line('M32 32.6 L29.8 36.8 L33.4 39.4 L31 45.6 M29.8 36.8 L25.4 38.4 M33.4 39.4 L38.2 38 L40.2 40.4', fire, 1.4));
    for (const [S, h, bend] of [[sh.r, hands.r, 1], [sh.l, hands.l, -1]]) {
      const el = elbowOf(S, h, 30, bend);
      o.body.push(arm(S, h, 7.6, plate, { len: 30, bend, fore: 0.95, foreColor: lo }), circle(el[0], el[1], 4.2, hi), circle(h[0], h[1], 3.9, plate), line(`M${n(h[0] - 2)} ${n(h[1] + 0.6)} h4`, lo, 0.9));
    }
    // Shoulders of stacked blades.
    for (const s of [-1, 1]) {
      const X = (v) => n(32 + s * v);
      o.body.push(path(`M${X(9)} 30 Q${X(17)} 29 ${X(24.6)} 37 Q${X(25)} 27 ${X(17)} 23.6 Z`, lo), path(`M${X(8)} 27 Q${X(17)} 24.4 ${X(29)} 21.6 Q${X(25)} 31 ${X(17.6)} 31.4 Z`, plate), path(`M${X(8)} 24.6 Q${X(16)} 20 ${X(25)} 12.6 Q${X(25)} 25.6 ${X(16)} 28 Z`, hi), line(`M${X(9.6)} 25.4 Q${X(17)} 23 ${X(23.6)} 16`, P.trim, 0.8));
    }
    // A helm with no face in it: horns, a visor slit, and the fire showing through.
    const horn = [path('M6.6 -5 Q17 -7 18.4 -19.6 Q24.6 -6 8.4 2.4 Z', paint('#1e1a22')), line('M10 -4 l2 3.4 M14 -7 l2.6 2.8', '#4a4654', 0.8)];
    const b = [horn.join(''), mirror(horn), path('M-8.8 9 L-9 -2.6 Q-8.6 -12 0 -13.4 Q8.6 -12 9 -2.6 L8.8 9 L3.6 12.6 L0 10.6 L-3.6 12.6 Z', plate), path('M0 -13.4 Q8.6 -12 9 -2.6 L8.8 9 L3.6 12.6 L0 10.6 Z', lo, 'opacity="0.5"'),
      path('M-1.4 -15.6 L1.4 -15.6 L1.8 -3 L-1.8 -3 Z', hi), path('M-7.4 -2.4 L-1.2 0.4 L-1.2 9.4 L1.2 9.4 L1.2 0.4 L7.4 -2.4 L6.8 2 L2.6 3 L2.4 9.8 L-2.4 9.8 L-2.6 3 L-6.8 2 Z', '#0c0a10')];
    const f = [glowEye(-4.2, 0.2, 2, 1, fire), glowEye(4.2, 0.2, 2, 1, fire), line('M0 4 V8.6', fire, 0.8, 'opacity="0.6"')];
    o.head.push(place(32, 19.4, 0.94, 0, b));
    o.face.push(place(32, 19.4, 0.94, 0, f));
    // The hands are gauntlets, so the grip is drawn in plate.
    return { hands, handR: 3.6, top: 5, belt: [40, 50], grip: plate };
  },
};

/** One humanoid foe as an SVG string (see figureSvg): `model` is a HUMANOIDS entry, dressed (its outfit: see dressedModel). */
export function foeSvg(id, model, weapon, scale = 1) {
  const P = {};
  for (const [k, v] of Object.entries(model)) if (typeof v === 'string' && v.startsWith('#')) P[k] = paint(v);
  const o = { shadow: '<ellipse cx="32" cy="76.2" rx="14" ry="2.8" fill="#2a2018" opacity="0.25"/>', back: [], body: [], head: [], face: [] };
  const held = weapon === 'unarmed' ? '' : weapon;
  const { hands, handR, top, belt, grip } = BODIES[model.body](o, P, model, held);
  const quiver = held === 'bow' || held === 'shortbow' ? quiverOn([hands.r[0] + 6, belt[1] - 12]) : '';
  const front = weaponArt(held, { hands, handR, top, belt, skin: grip ?? P.skin, accent: P.accent ?? P.cloth, crude: true });
  const dx = FOE_W / 2 - 32;
  return storybook(FOE_W, `${id} (${weapon})`, `<g transform="translate(${dx} 0)">${o.shadow}</g>`, [...o.back, quiver, ...o.body, ...o.head, ...front].join(''), o.face.join(''), dx, scale);
}

/** A bundle of arrows slung behind the back, its fletching over the right shoulder. */
function quiverOn([x, y]) {
  const shafts = [-1.4, 0, 1.4].map((dx) => limb([[dx, -8], [dx, -14]], 0.9, '#efe6d2') + path(`M${n(dx - 1)} -14.6 l1 -2.4 l1 2.4 Z`, '#c25a4a')).join('');
  return place(x, y, 1, -24, [shafts, `<rect x="-3" y="-9" width="6" height="19" rx="1.8" fill="${paint('#6a4426')}"/>`]);
}
