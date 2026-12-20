// Unit and monster art as SVG strings. Shared by tools/generate-art.mjs (static sprites)
// and the game itself (adventurers with a custom look are drawn at runtime).
//
// Style: "storybook" - no outlines, simple dot eyes, a muted watercolour palette,
// soft light from the top-left and a light paper texture. Figures are 5 heads tall,
// on a 64x80 canvas with the feet at y = 76. Monsters use a 96x80 canvas.

// ---- colour helpers -------------------------------------------------------------------------
function mix(hex, to, f) {
  const a = parseInt(hex.slice(1), 16);
  const b = parseInt(to.slice(1), 16);
  const c = [16, 8, 0].map((s) => Math.round(((a >> s) & 255) * (1 - f) + ((b >> s) & 255) * f));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}
const dark = (h, f) => mix(h, '#000000', f);
const light = (h, f) => mix(h, '#ffffff', f);
function grey(h) {
  const n = parseInt(h.slice(1), 16);
  const g = Math.round(((n >> 16) & 255) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11);
  return `#${[g, g, g].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}
/** Watercolour look: a little desaturated and warmed toward paper. */
const paint = (h) => mix(mix(h, grey(h), 0.22), '#f3e6cf', 0.12);
const n = (v) => +v.toFixed(2);

// ---- body models ------------------------------------------------------------------------------
// outfit: armor (tunic + breastplate), tunic (tunic + vest), robe (long dress + cape).
export const MODELS = {
  m1: { female: false, skin: '#f0c8a2', hair: '#6a3f24', hairStyle: 'short', eyes: '#3d6fb8', outfit: 'armor', cloth: '#3f6fb5', accent: '#d9b44a', legs: '#4a4036', boots: '#6b4a2e' },
  m2: { female: false, skin: '#d9a77a', hair: '#1f1b1d', hairStyle: 'spiky', eyes: '#4a3020', outfit: 'tunic', cloth: '#3f8a5a', accent: '#8a5a34', legs: '#3b3b44', boots: '#5a3d28' },
  m3: { female: false, skin: '#8d5a3b', hair: '#2a1d17', hairStyle: 'bald', beard: true, eyes: '#3a2418', outfit: 'armor', cloth: '#8a4b32', accent: '#c9a050', legs: '#3f3630', boots: '#4e3424' },
  m4: { female: false, skin: '#f3d2b5', hair: '#d8b45a', hairStyle: 'swept', stubble: true, eyes: '#4f8a6a', outfit: 'tunic', cloth: '#6b6f7a', accent: '#7a4a32', legs: '#2f3540', boots: '#5a3d28' },
  f1: { female: true, skin: '#f4cfae', hair: '#7a4a2a', hairStyle: 'long', eyes: '#2f7a6a', outfit: 'robe', cloth: '#2f8f8a', accent: '#e0c070', legs: '#4a4036', boots: '#6b4a2e' },
  f2: { female: true, skin: '#f6d6bf', hair: '#b8442b', hairStyle: 'ponytail', eyes: '#4a7a3a', outfit: 'tunic', cloth: '#7a4fa3', accent: '#c9a050', legs: '#3b3346', boots: '#5a3d28' },
  f3: { female: true, skin: '#7a4a2f', hair: '#1c1416', hairStyle: 'bun', eyes: '#3a2418', outfit: 'armor', cloth: '#c9772f', accent: '#e0c070', legs: '#3f3630', boots: '#4e3424' },
  f4: { female: true, skin: '#e0b088', hair: '#e8cf7a', hairStyle: 'bob', eyes: '#3d6fb8', outfit: 'robe', cloth: '#a8324a', accent: '#e0c070', legs: '#2f3540', boots: '#6b4a2e' },
};
// Bandits: hoods, masks, an eye patch, a headscarf; ragged leather, round wooden shields, hex orbs.
export const BANDITS = {
  b1: { bandit: true, female: false, skin: '#e8b890', hair: '#3a2a20', hairStyle: 'hood', hood: '#4e3e32', mask: '#8a2f2a', eyes: '#3a2418', outfit: 'leather', cloth: '#a08a62', leather: '#6a4428', accent: '#8a6a3a', legs: '#3e3a34', boots: '#3e2a1c' },
  b2: { bandit: true, female: false, skin: '#c58a62', hair: '#2a1d17', hairStyle: 'bald', beard: true, eyepatch: true, scar: true, eyes: '#3a2418', outfit: 'leather', bareArms: true, cloth: '#7a3a2e', leather: '#4a3424', accent: '#8a6a3a', legs: '#3a3632', boots: '#3e2a1c' },
  b3: { bandit: true, female: true, skin: '#f0c8a2', hair: '#2b2220', hairStyle: 'ponytail', headscarf: '#9a3a2e', scar: true, eyes: '#4a3020', outfit: 'leather', cloth: '#8a7a5a', leather: '#4a5a36', accent: '#8a6a3a', legs: '#3b3632', boots: '#3e2a1c' },
  b4: { bandit: true, female: true, skin: '#8a5a3c', hair: '#1c1416', hairStyle: 'hood', hood: '#4a5248', mask: '#3a3a3e', eyes: '#3a2418', outfit: 'leather', cloth: '#6a5a6e', leather: '#34303a', accent: '#8a6a3a', legs: '#33302e', boots: '#3e2a1c' },
};
// Other humanoid foes: goblins (small, green, pointy ears), orcs (tusks), skeletons (bone and empty sockets).
export const HUMANOIDS = {
  g1: { bandit: true, female: false, skin: '#8fae5a', hair: '#2a2a1e', hairStyle: 'bald', pointyEars: true, eyes: '#c8a020', outfit: 'leather', bareArms: true, cloth: '#7a6a4a', leather: '#5a4a30', accent: '#8a6a3a', legs: '#4a4232', boots: '#3e2a1c' },
  g2: { bandit: true, female: false, skin: '#9ab866', hair: '#2a2a1e', hairStyle: 'hood', hood: '#5a5040', pointyEars: true, eyes: '#c8a020', outfit: 'leather', cloth: '#6a5a3a', leather: '#4a3a28', accent: '#8a6a3a', legs: '#3e3a2e', boots: '#3e2a1c' },
  g3: { bandit: true, female: false, skin: '#c8743a', hair: '#2a1a14', hairStyle: 'spiky', pointyEars: true, eyes: '#e0a020', outfit: 'armor', cloth: '#7a2a24', accent: '#7a7a80', legs: '#3a2e28', boots: '#2e2218' },
  o1: { bandit: true, female: false, skin: '#6f8f5f', hair: '#1c1c1a', hairStyle: 'spiky', tusks: true, eyes: '#a02a1a', outfit: 'leather', bareArms: true, cloth: '#6a3a2a', leather: '#3e3428', accent: '#8a6a3a', legs: '#3a3228', boots: '#2e2218' },
  o2: { bandit: true, female: false, skin: '#7a8a5a', hair: '#1c1c1a', hairStyle: 'bald', tusks: true, scar: true, eyes: '#a02a1a', outfit: 'armor', cloth: '#5a3a2a', accent: '#6a6a6e', legs: '#3a3228', boots: '#2e2218' },
  s1: { bandit: true, female: false, skin: '#e6dcc4', hair: '#e6dcc4', hairStyle: 'bald', skull: true, eyes: '#ff5a3a', outfit: 'leather', bareArms: true, cloth: '#4a4a4e', leather: '#3a3430', accent: '#6a6a6e', legs: '#e6dcc4', boots: '#4a4038' },
  s2: { bandit: true, female: false, skin: '#ddd2b8', hair: '#ddd2b8', hairStyle: 'hood', hood: '#34343a', skull: true, eyes: '#7ad0ff', outfit: 'armor', cloth: '#3a3a40', accent: '#7a7a80', legs: '#ddd2b8', boots: '#3a3430' },
  // Kobolds and lizardfolk (scaly snouts, slit eyes, tails), gnolls and bugbears (furry muzzles, round ears).
  k1: { bandit: true, female: false, skin: '#b0603a', hair: '#5a2a1a', hairStyle: 'bald', horns: true, horn: '#e8dcc0', snout: 'scaly', eyeStyle: 'slit', eyes: '#f0c020', tail: true, outfit: 'leather', bareArms: true, cloth: '#7a5a3a', leather: '#4a3424', accent: '#8a6a3a', legs: '#4a3a2a', boots: '#3e2a1c' },
  l1: { bandit: true, female: false, skin: '#5f8a50', hair: '#2a3a20', hairStyle: 'bald', crest: '#c0683a', snout: 'scaly', eyeStyle: 'slit', eyes: '#e8d040', tail: true, outfit: 'leather', bareArms: true, cloth: '#6a5a3a', leather: '#3e4a2a', accent: '#a08a4a', legs: '#4a5a3a', boots: '#3a3a2a' },
  n1: { bandit: true, female: false, skin: '#b8925a', hair: '#3a2a1e', hairStyle: 'mohawk', roundEars: true, spots: true, snout: 'furry', eyes: '#c08a20', outfit: 'leather', bareArms: true, cloth: '#6a4a2a', leather: '#4a3424', accent: '#8a6a3a', legs: '#4a3a2a', boots: '#3e2a1c' },
  r1: { bandit: true, female: false, skin: '#8a5a32', hair: '#4a2e1a', hairStyle: 'bald', roundEars: true, snout: 'furry', eyes: '#3a2418', outfit: 'leather', bareArms: true, cloth: '#5a4a3a', leather: '#3e3428', accent: '#8a6a3a', legs: '#3e3428', boots: '#2e2218' },
  // The walking dead (zombies, ghouls, wights), vampires and death knights.
  z1: { bandit: true, female: false, skin: '#98a886', hair: '#3a3a30', hairStyle: 'short', eyeStyle: 'dead', eyes: '#e8e4d4', mouth: 'slack', stitches: true, outfit: 'leather', bareArms: true, cloth: '#5a5a4e', leather: '#3e3a32', accent: '#6a6a5a', legs: '#4a4a40', boots: '#3a342c' },
  h1: { bandit: true, female: false, skin: '#a8aa9a', hair: '#a8aa9a', hairStyle: 'bald', pointyEars: true, eyeStyle: 'glow', eyes: '#f0e060', fangs: true, outfit: 'leather', bareArms: true, cloth: '#4a4440', leather: '#34302c', accent: '#6a6a5a', legs: '#5a5650', boots: '#3a342c' },
  w1: { bandit: true, female: false, skin: '#7d8798', hair: '#dcdcd4', hairStyle: 'long', circlet: '#c8a040', eyeStyle: 'glow', eyes: '#8ae0ff', outfit: 'armor', cloth: '#3a3e4a', accent: '#6a6e7a', legs: '#3a3e4a', boots: '#2e2e34' },
  v1: { bandit: true, female: false, skin: '#e2d8dc', hair: '#1c1a1e', hairStyle: 'short', eyeStyle: 'glow', eyes: '#e0302a', fangs: true, outfit: 'leather', cloth: '#5a3a44', leather: '#33282c', accent: '#6a4a4a', legs: '#2e2a2e', boots: '#2a2226' },
  v2: { bandit: true, female: false, skin: '#e8dfe2', hair: '#141216', hairStyle: 'sidePart', eyeStyle: 'glow', eyes: '#e0302a', fangs: true, cape: '#1e1a22', lining: '#8a1a2a', outfit: 'tunic', cloth: '#6a1a2a', accent: '#c8a040', legs: '#1e1c22', boots: '#1a1618' },
  d1: { bandit: true, female: false, skin: '#8a8f9a', hair: '#2a2a2e', hairStyle: 'helm', helm: '#4a4e58', eyes: '#7ae0ff', outfit: 'plate', cloth: '#2e2a34', accent: '#5a5e6a', legs: '#2e2e34', boots: '#2a2a30' },
};
/**
 * Weapon poses (equipment.json "art"). '' or 'unarmed' = empty fists. 'dagger' wears its hand crossbow tied to the
 * belt; 'dagger_crossbow' is the same weapon with the crossbow out and aimed (Swap to Hand Bow on, in battle).
 */
export const ART_WEAPONS = ['sword_shield', 'mace_shield', 'greatsword', 'spear', 'bow', 'shortbow', 'staff', 'crystal', 'dagger', 'dagger_crossbow', 'twin_daggers', 'unarmed'];
const METAL = '#b9c3cf';
const WOOD = '#8a5a34';

// ---- one figure -------------------------------------------------------------------------------
/**
 * One unit figure as an SVG string. `model` describes the body (see MODELS / lookModel);
 * `scale` sets the SVG's pixel size (the viewBox stays 64x80) so it rasterizes sharply.
 */
export function figureSvg(id, model, weapon, scale = 1) {
  const P = {};
  for (const k of ['skin', 'hair', 'eyes', 'cloth', 'accent', 'legs', 'boots', 'hood', 'mask', 'leather', 'headscarf', 'cape', 'lining', 'helm', 'horn', 'crest', 'circlet']) if (model[k]) P[k] = paint(model[k]);
  const metal = paint(METAL);
  const wood = paint(WOOD);
  const female = model.female;

  const path = (d, fill, extra = '') => `<path d="${d.replace(/\s+/g, ' ').trim()}" fill="${fill}" ${extra}/>`;
  const limb = (pts, w, color) => `<path d="M${pts.map((p) => `${n(p[0])} ${n(p[1])}`).join(' L')}" fill="none" stroke="${color}" stroke-width="${n(w)}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const circle = (x, y, r, fill, extra = '') => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${fill}" ${extra}/>`;

  // ---- skeleton: 5 heads tall ----
  const top = 6;
  const H = 70 / 5; // head height
  const HS = (female ? HEAD_SHAPES.female : HEAD_SHAPES.male)[model.faceShape] ?? (female ? HEAD_SHAPES.female : HEAD_SHAPES.male).normal;
  const hw = H * 0.455 * HS.w; // head half-width
  const chin = top + H;
  const b = 76 - chin;
  const shoulderY = chin + H * 0.17; // a short, natural neck
  const waistY = shoulderY + (b - H * 0.17) * 0.33;
  const hipY = shoulderY + (b - H * 0.17) * 0.45;
  const kneeY = shoulderY + (b - H * 0.17) * 0.72;
  const ankleY = 74;
  // Shoulder half-width: slim enough that the big anime head reads as the focus. The waist, hips, arms and legs
  // all scale from it.
  const sW = (H * 0.69 + 3) * (female ? 0.76 : 0.88);
  const wW = sW * (female ? 0.62 : 0.74);
  const hipW = sW * (female ? 0.84 : 0.76);
  const armW = Math.max(2.3, sW * 0.31);
  const legW = sW * (female ? 0.4 : 0.44);
  const legX = hipW * 0.5;
  const at = (u, v) => `${n(32 + u * hw)} ${n(top + v * H)}`; // head-space point

  // Hand positions depend on the weapon. "r" = the figure's right hand (viewer's left).
  const relaxed = (s) => [32 + s * (sW + 1.2), hipY + 0.5];
  const shieldHands = { r: [32 - sW - 3.2, hipY - 1], l: [32 + sW + 2.5, waistY + 1] };
  const bowHands = { r: relaxed(-1), l: [32 + sW + 4.2, waistY - 0.5] };
  const hands = {
    sword_shield: shieldHands,
    mace_shield: shieldHands,
    greatsword: { r: [32 - sW - 2.8, waistY + 2.5], l: relaxed(1) },
    spear: { r: [32 - sW - 2.6, waistY + 1.5], l: relaxed(1) },
    staff: { r: [32 - sW - 2.6, waistY + 1.5], l: relaxed(1) },
    crystal: { r: [32 - sW - 3, waistY - 0.5], l: relaxed(1) },
    bow: bowHands,
    shortbow: bowHands,
    dagger: { r: [32 - sW - 3, hipY - 1], l: relaxed(1) },
    dagger_crossbow: { r: [32 - sW - 3, hipY - 1], l: [32 + sW + 4.2, waistY - 0.5] },
    twin_daggers: { r: [32 - sW - 3, hipY - 1], l: [32 + sW + 3, hipY - 1] },
  }[weapon] ?? { r: relaxed(-1), l: relaxed(1) };

  const back = [];
  const parts = [];
  const hair = [];
  const front = [];
  const face = [];

  // Soft ground shadow.
  back.push('<ellipse cx="32" cy="76.2" rx="12" ry="2.6" fill="#2a2018" opacity="0.25"/>');

  // ---- hair drawing helpers ----
  const pa = (u, v) => [32 + u * hw, top + v * H]; // head-space point as numbers
  const hairInk = dark(P.hair ?? '#000000', 0.25);
  /** A thin strand line for texture (or a highlight with `shine`). */
  const strand = (d, w = 0.018, o = 0.6, c = hairInk) => `<path d="${d}" stroke="${c}" stroke-width="${n(H * w)}" fill="none" stroke-linecap="round" opacity="${o}"/>`;
  const shine = (d) => strand(d, 0.04, 0.45, light(P.hair ?? '#000000', 0.35));
  /** A hanging lock of hair from (x0, y0) down to y1, w0 wide at the top and w1 at the bottom, tapering to a tip. */
  const lock = (x0, y0, y1, w0, w1, { amp = 0, waves = 1.5, bend = 0, phase = 0, fill = P.hair, tip = 0.65 } = {}) => {
    const N = 16;
    const L = [];
    const R = [];
    // A round top: over the first `cap` px the lock widens along a quarter circle, so no square corner
    // sticks out past the head where it starts.
    const cap = Math.min(w0 * 0.6, (y1 - y0) * 0.3);
    const tc = cap / (y1 - y0);
    const ts = [...Array.from({ length: 6 }, (_, k) => (tc * k) / 6), ...Array.from({ length: N + 1 }, (_, i) => i / N).filter((t) => t >= tc)];
    for (const t of ts) {
      const cx = x0 + bend * t * t + amp * Math.sin(Math.PI * 2 * waves * t + phase) * Math.min(1, t * 3);
      const y = y0 + (y1 - y0) * t;
      const round = t < tc ? Math.sqrt(Math.max(0, 1 - (1 - t / tc) ** 2)) : 1;
      const w = round * (w0 + (w1 - w0) * t) * (t > tip ? Math.max(0.08, 1 - ((t - tip) / (1 - tip)) ** 2) : 1);
      L.push([cx - w / 2, y]);
      R.push([cx + w / 2, y]);
    }
    return path(`M${[...L, ...R.reverse()].map((q) => `${n(q[0])} ${n(q[1])}`).join(' L')} Z`, fill);
  };
  /** The mass of hair behind the head and body, down to y = len, spreading `spread` px past the head. */
  const backMass = (len, spread, { amp = 0, waves = 2, jag = 0, w = 1.1, fill } = {}) => {
    const N = 12;
    const y0 = top + H * 0.46;
    const side = (s) => Array.from({ length: N + 1 }, (_, i) => {
      const t = i / N;
      return [32 + s * (hw * w + spread * t + amp * Math.sin(Math.PI * 2 * waves * t) * Math.min(1, t * 2)), y0 + (len - y0) * t];
    });
    const R = side(1);
    const Lf = side(-1).reverse();
    let d = `M${at(-w, 0.46)} Q${at(-1.28, -0.1)} ${at(0, -0.1)} Q${at(1.28, -0.1)} ${at(w, 0.46)}`;
    for (const q of R) d += ` L${n(q[0])} ${n(q[1])}`;
    const xr = R[N][0];
    const xl = Lf[0][0];
    if (jag) for (let i = 1; i < 7; i++) d += ` L${n(xr + ((xl - xr) * i) / 7)} ${n(len + (i % 2 ? -jag : jag * 0.4))}`;
    else d += ` Q32 ${n(len + 2.5)} ${n(xl)} ${n(len)}`;
    for (const q of Lf) d += ` L${n(q[0])} ${n(q[1])}`;
    return path(`${d} Z`, fill ?? dark(P.hair, 0.15));
  };
  /** A braid along a curve (p0, control c, p1) in px: k overlapping links of radius r. */
  const braid = (list, p0, c, p1, k, r) => {
    for (let i = 0; i < k; i++) {
      const t = i / (k - 1);
      const x = (1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * c[0] + t * t * p1[0];
      const y = (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * c[1] + t * t * p1[1];
      const dx = 2 * (1 - t) * (c[0] - p0[0]) + 2 * t * (p1[0] - c[0]);
      const dy = 2 * (1 - t) * (c[1] - p0[1]) + 2 * t * (p1[1] - c[1]);
      const deg = (Math.atan2(dy, dx) * 180) / Math.PI + (i % 2 ? 32 : -32);
      list.push(`<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(r)}" ry="${n(r * 0.62)}" fill="${i % 2 ? light(P.hair, 0.12) : P.hair}" transform="rotate(${n(deg)} ${n(x)} ${n(y)})"/>`);
    }
  };
  const tie = (list, x, y, r = H * 0.055) => list.push(circle(x, y, r, P.accent), circle(x - r * 0.3, y - r * 0.3, r * 0.35, light(P.accent, 0.35)));
  const shaved = () => (P.hair ? mix(P.hair, P.skin, 0.58) : '#000000');

  // ---- things behind the body ----
  const cyC = top + H * 0.46;
  if (model.hairStyle === 'long') {
    const len = hipY + 1;
    back.push(path(`M${at(-1.05, 0.46)} Q${at(-1.25, -0.08)} ${at(0, -0.08)} Q${at(1.25, -0.08)} ${at(1.05, 0.46)}
      L${n(32 + hw + 1.5 + sW * 0.2)} ${n(len)} Q32 ${n(len + 2.5)} ${n(32 - hw - 1.5 - sW * 0.2)} ${n(len)} Z`, dark(P.hair, 0.15)));
  }
  if (model.hairStyle === 'bob') {
    back.push(path(`M${at(-1.1, 0.46)} Q${at(-1.25, -0.08)} ${at(0, -0.08)} Q${at(1.25, -0.08)} ${at(1.1, 0.46)} L${at(1.18, 1.08)} Q${at(0, 1.18)} ${at(-1.18, 1.08)} Z`, dark(P.hair, 0.15)));
  }
  if (model.hairStyle === 'ponytail') {
    back.push(path(`M${at(0.5, 0.05)} Q${at(1.9, 0.1)} ${at(1.55, 1.2)} Q${at(1.45, 1.9)} ${at(1.05, 2.25)} Q${at(1.15, 1.5)} ${at(0.7, 0.9)} Z`, dark(P.hair, 0.12)));
  }
  if (model.hairStyle === 'hood') {
    back.push(path(`M${at(-1.35, 0.95)} Q${at(-1.5, -0.38)} ${at(0, -0.33)} Q${at(1.5, -0.38)} ${at(1.35, 0.95)} L${at(1.55, 1.45)} Q${at(0, 1.6)} ${at(-1.55, 1.45)} Z`, dark(P.hood, 0.2)));
  }
  if (model.hairStyle === 'bun') back.push(circle(32, top + H * 0.02, H * 0.26, dark(P.hair, 0.08)));
  if (model.hairStyle === 'bangs') {
    // Worn down: long straight hair behind the shoulders.
    const len = hipY - 1;
    back.push(path(`M${at(-1.1, 0.46)} Q${at(-1.28, -0.1)} ${at(0, -0.1)} Q${at(1.28, -0.1)} ${at(1.1, 0.46)}
      L${n(32 + hw + 1.2 + sW * 0.15)} ${n(len)} Q32 ${n(len + 1.5)} ${n(32 - hw - 1.2 - sW * 0.15)} ${n(len)} Z`, dark(P.hair, 0.15)));
  }
  if (model.hairStyle === 'tied') {
    // A short tail tied at the nape, peeking out behind the neck.
    back.push(path(`M${at(0.35, 0.75)} Q${at(1.25, 0.95)} ${at(1.05, 1.75)} Q${at(0.85, 1.95)} ${at(0.7, 1.7)} Q${at(0.85, 1.2)} ${at(0.2, 0.95)} Z`, dark(P.hair, 0.12)));
  }
  if (model.hairStyle === 'permed') {
    for (const [u, v] of [[-1.12, 0.62], [1.12, 0.62]]) back.push(circle(32 + u * hw, top + v * H, H * 0.15, dark(P.hair, 0.12)));
  }
  // ---- newer styles: hair behind the head and body ----
  switch (model.hairStyle) {
    case 'longM': back.push(backMass(shoulderY + 6, 2.2)); break;
    case 'shaggy': back.push(backMass(top + H * 1.12, 1.3, { jag: 1.1 })); break;
    case 'topknot': back.push(circle(32, top - H * 0.1, H * 0.19, dark(P.hair, 0.05))); break;
    case 'straight': back.push(backMass(hipY - 1, 2.4)); break;
    case 'wavy': back.push(backMass(hipY - 2, 2.4, { amp: 1.0, waves: 2.2 })); break;
    case 'halfUp':
      back.push(backMass(hipY - 2, 2.2));
      back.push(circle(32, top - H * 0.03, H * 0.2, dark(P.hair, 0.06)));
      break;
    case 'curtain': back.push(backMass(hipY - 3, 2.3)); break;
    case 'lob': back.push(backMass(shoulderY + 2.5, 2.0, { amp: 0.6, waves: 1.5 })); break;
    case 'sideShave': back.push(lock(32 - hw * 0.6, top + H * 0.55, hipY - 3, 6, 2.4, { bend: -3.4, amp: 0.7, waves: 1.4, fill: dark(P.hair, 0.15), tip: 0.5 })); break;
    case 'crown3': back.push(backMass(hipY - 2, 2.4, { amp: 0.8, waves: 2 })); break;
    case 'bob3':
      back.push(path(`M${at(-1.1, 0.46)} Q${at(-1.25, -0.08)} ${at(0, -0.08)} Q${at(1.25, -0.08)} ${at(1.1, 0.46)} L${at(1.15, 0.78)} L${at(-1.15, 0.78)} Z`, dark(P.hair, 0.15)));
      break;
  }
  if (weapon === 'bow' || weapon === 'shortbow') {
    // Quiver across the back, arrows over the right shoulder.
    back.push(`<g transform="rotate(-22 ${n(32 - sW * 0.3)} ${n(shoulderY + 6)})">
      ${limb([[32 - sW * 0.3, shoulderY - 5], [32 - sW * 0.3, shoulderY - 8.5]], 0.8, '#efe6d2')}
      ${limb([[32 - sW * 0.3 - 1.2, shoulderY - 5], [32 - sW * 0.3 - 1.2, shoulderY - 8]], 0.8, '#efe6d2')}
      ${limb([[32 - sW * 0.3 + 1.2, shoulderY - 5], [32 - sW * 0.3 + 1.2, shoulderY - 7.8]], 0.8, '#efe6d2')}
      <path d="M${n(32 - sW * 0.3 - 1.9)} ${n(shoulderY - 9.2)} l1 -1.6 l1 1.6 Z M${n(32 - sW * 0.3 - 0.7)} ${n(shoulderY - 9.6)} l0.9 -1.5 l0.9 1.5 Z" fill="#c25a4a"/>
      <rect x="${n(32 - sW * 0.3 - 2.6)}" y="${n(shoulderY - 5.5)}" width="5.2" height="15" rx="1.6" fill="${dark(wood, 0.15)}"/></g>`);
  }
  if (model.outfit === 'robe') {
    back.push(path(`M${n(32 - sW + 1)} ${n(shoulderY)} L${n(32 - sW - 4)} ${n(kneeY + 3)} Q32 ${n(kneeY + 6)} ${n(32 + sW + 4)} ${n(kneeY + 3)} L${n(32 + sW - 1)} ${n(shoulderY)} Z`, dark(P.accent === P.cloth ? P.cloth : mix(P.cloth, '#203040', 0.45), 0.1)));
  }

  if (model.cape) {
    // A long cape behind the body, its high collar standing up behind the head (vampires).
    back.push(path(`M${n(32 - sW - 1)} ${n(shoulderY - 1)} L${n(32 - sW - 7)} ${n(ankleY)} Q32 ${n(ankleY + 2.5)} ${n(32 + sW + 7)} ${n(ankleY)} L${n(32 + sW + 1)} ${n(shoulderY - 1)} Z`, P.cape));
    back.push(path(`M${n(32 - sW + 1)} ${n(shoulderY + 1)} L${n(32 - sW - 4.5)} ${n(ankleY - 1)} Q32 ${n(ankleY + 1)} ${n(32 + sW + 4.5)} ${n(ankleY - 1)} L${n(32 + sW - 1)} ${n(shoulderY + 1)} Z`, P.lining ?? dark(P.cape, 0.3)));
    for (const s of [-1, 1]) {
      back.push(path(`M${n(32 + s * hw * 0.35)} ${n(shoulderY + 1)} L${n(32 + s * (hw + H * 0.5))} ${n(top + H * 0.32)} L${n(32 + s * (sW + 1.5))} ${n(shoulderY + 1.5)} Z`, P.cape));
      back.push(path(`M${n(32 + s * hw * 0.6)} ${n(shoulderY + 0.5)} L${n(32 + s * (hw + H * 0.38))} ${n(top + H * 0.46)} L${n(32 + s * (sW + 0.2))} ${n(shoulderY + 1)} Z`, P.lining ?? dark(P.cape, 0.3)));
    }
  }
  if (model.tail) {
    // A thick reptile's tail from behind the hips, curling out along the ground (kobolds, lizardfolk).
    back.push(path(`M${n(32 + hipW * 0.1)} ${n(hipY - 3)} Q${n(32 + sW + 11)} ${n(hipY + 3)} ${n(32 + sW + 15)} ${n(ankleY + 1.5)} Q${n(32 + sW + 5)} ${n(ankleY - 3)} ${n(32 + hipW * 0.2)} ${n(hipY + legW * 1.4)} Z`, dark(P.skin, 0.08)));
  }
  if (model.crest) {
    // A frill of spines along the crown (lizardfolk).
    back.push(path(`M${at(-0.85, 0.25)} L${at(-0.78, -0.18)} L${at(-0.5, 0.0)} L${at(-0.36, -0.38)} L${at(-0.14, -0.04)} L${at(0, -0.46)} L${at(0.14, -0.04)} L${at(0.36, -0.38)} L${at(0.5, 0.0)} L${at(0.78, -0.18)} L${at(0.85, 0.25)} Z`, P.crest));
  }
  if (model.roundEars) {
    // Round, furry ears high on the head (bugbears, gnolls).
    for (const s of [-1, 1]) {
      back.push(circle(32 + s * hw * 0.82, top + H * 0.06, H * 0.21, dark(P.skin, 0.06)));
      back.push(circle(32 + s * hw * 0.82, top + H * 0.07, H * 0.11, dark(P.skin, 0.3)));
    }
  }

  // ---- legs & boots ----
  const bootTop = kneeY + (ankleY - kneeY) * 0.35;
  for (const s of [-1, 1]) {
    parts.push(limb([[32 + s * legX, hipY - 1], [32 + s * legX * 1.02, kneeY], [32 + s * legX * 1.05, ankleY - 2]], legW, P.legs));
    const x = 32 + s * legX * 1.05;
    const bw = legW * 0.62 + 0.4;
    const toe = s * 1.8;
    parts.push(path(`M${n(x - bw)} ${n(bootTop)} L${n(x + bw)} ${n(bootTop)} L${n(x + bw + (s > 0 ? toe : 0))} 75
      Q${n(x + bw + toe)} 76.6 ${n(x)} 76.6 L${n(x - bw + (s < 0 ? toe : 0))} 76.6 Q${n(x - bw - 0.6 + (s < 0 ? toe : 0))} 76 ${n(x - bw + (s < 0 ? toe * 0.5 : 0))} 75 Z`, P.boots));
    parts.push(limb([[x - bw, bootTop + 1.4], [x + bw, bootTop + 1.4]], 0.7, dark(P.boots, 0.3)));
  }

  // ---- torso ----
  const beltH = Math.max(1.8, b * 0.045);
  const torso = (skirtY, flare) => path(`M${n(32 - sW + 1.5)} ${n(shoulderY)} Q${n(32 - sW)} ${n(shoulderY)} ${n(32 - sW)} ${n(shoulderY + 2)}
    L${n(32 - wW)} ${n(waistY)} L${n(32 - hipW - flare)} ${n(skirtY)} L${n(32 + hipW + flare)} ${n(skirtY)} L${n(32 + wW)} ${n(waistY)}
    L${n(32 + sW)} ${n(shoulderY + 2)} Q${n(32 + sW)} ${n(shoulderY)} ${n(32 + sW - 1.5)} ${n(shoulderY)} Z`, P.cloth);
  const belt = (color) => {
    parts.push(path(`M${n(32 - wW - 0.4)} ${n(waistY)} L${n(32 + wW + 0.4)} ${n(waistY)} L${n(32 + wW + 0.8)} ${n(waistY + beltH)} L${n(32 - wW - 0.8)} ${n(waistY + beltH)} Z`, color));
    parts.push(path(`M30.4 ${n(waistY - 0.3)} h3.2 v${n(beltH + 0.6)} h-3.2 Z`, P.accent));
  };
  if (model.outfit === 'armor') {
    const skirtY = hipY + (kneeY - hipY) * 0.45;
    parts.push(torso(skirtY, 2));
    parts.push(limb([[32, hipY + 0.5], [32, skirtY - 0.3]], 0.6, dark(P.cloth, 0.35)));
    const bp = sW * 0.82;
    parts.push(path(`M${n(32 - bp)} ${n(shoulderY + 1.2)} Q32 ${n(shoulderY + 3.2)} ${n(32 + bp)} ${n(shoulderY + 1.2)} L${n(32 + wW * 0.95)} ${n(waistY)} Q32 ${n(waistY + 2)} ${n(32 - wW * 0.95)} ${n(waistY)} Z`, metal));
    parts.push(limb([[32, shoulderY + 2.8], [32, waistY + 0.8]], 0.6, dark(metal, 0.25)));
    parts.push(`<path d="M${n(32 - bp * 0.6)} ${n(shoulderY + 3.5)} Q${n(32 - bp * 0.2)} ${n(shoulderY + 6)} ${n(32 - bp * 0.3)} ${n(waistY - 2)}" stroke="${light(metal, 0.6)}" stroke-width="0.8" fill="none" stroke-linecap="round"/>`);
    for (const s of [-1, 1]) {
      parts.push(path(`M${n(32 + s * (sW - 3.5))} ${n(shoulderY + 0.2)} Q${n(32 + s * (sW + 2.2))} ${n(shoulderY - 1)} ${n(32 + s * (sW + 1.8))} ${n(shoulderY + 4.2)} Q${n(32 + s * (sW - 1))} ${n(shoulderY + 3.2)} ${n(32 + s * (sW - 3.5))} ${n(shoulderY + 0.2)} Z`, metal));
    }
    belt(P.legs);
  } else if (model.outfit === 'tunic') {
    const skirtY = hipY + (kneeY - hipY) * (female ? 0.5 : 0.35);
    parts.push(torso(skirtY, female ? 2.4 : 1.2));
    // leather vest
    const vest = dark(P.accent, 0.1);
    parts.push(path(`M${n(32 - sW + 1.2)} ${n(shoulderY + 0.6)} L${n(32 - 2.2)} ${n(shoulderY + 0.6)} L${n(32 - 1)} ${n(waistY)} L${n(32 - wW)} ${n(waistY)} L${n(32 - sW + 0.6)} ${n(shoulderY + 3)} Z`, vest));
    parts.push(path(`M${n(32 + sW - 1.2)} ${n(shoulderY + 0.6)} L${n(32 + 2.2)} ${n(shoulderY + 0.6)} L${n(32 + 1)} ${n(waistY)} L${n(32 + wW)} ${n(waistY)} L${n(32 + sW - 0.6)} ${n(shoulderY + 3)} Z`, vest));
    parts.push(path(`M${n(32 - 2.6)} ${n(shoulderY)} L32 ${n(shoulderY + 3.2)} L${n(32 + 2.6)} ${n(shoulderY)} Z`, dark(P.skin, 0.08)));
    belt(dark(P.legs, 0.1));
  } else if (model.outfit === 'leather') {
    // Ragged shirt with a torn hem, leather jerkin, a strap across the chest, belt pouch.
    const skirtY = hipY + (kneeY - hipY) * 0.42;
    const teeth = 6;
    let hem = '';
    for (let i = 0; i <= teeth; i++) {
      const x = 32 + hipW + 1.6 - (i / teeth) * (2 * hipW + 3.2);
      hem += ` L${n(x)} ${n(skirtY + (i % 2 ? -1.4 : 0.4))}`;
    }
    parts.push(path(`M${n(32 - sW + 1.5)} ${n(shoulderY)} Q${n(32 - sW)} ${n(shoulderY)} ${n(32 - sW)} ${n(shoulderY + 2)} L${n(32 - wW)} ${n(waistY)}
      L${n(32 - hipW - 1.6)} ${n(skirtY)} L${n(32 + hipW + 1.6)} ${n(skirtY)} ${hem} Z
      M${n(32 + wW)} ${n(waistY)} L${n(32 + sW)} ${n(shoulderY + 2)} Q${n(32 + sW)} ${n(shoulderY)} ${n(32 + sW - 1.5)} ${n(shoulderY)} L${n(32 - sW + 1.5)} ${n(shoulderY)} L${n(32 - wW)} ${n(waistY)} Z`, P.cloth));
    parts.push(path(`M${n(32 - sW + 0.8)} ${n(shoulderY + 0.5)} L${n(32 - 2.4)} ${n(shoulderY + 0.5)} L32 ${n(shoulderY + 4.5)} L${n(32 + 2.4)} ${n(shoulderY + 0.5)} L${n(32 + sW - 0.8)} ${n(shoulderY + 0.5)}
      L${n(32 + wW + 0.6)} ${n(hipY + 1)} L${n(32 + 1.5)} ${n(hipY + 2)} L${n(32 - wW - 0.6)} ${n(hipY + 1)} Z`, P.leather));
    parts.push(limb([[32 - 1.6, shoulderY + 6], [32 + 1.6, shoulderY + 6]], 0.5, dark(P.leather, 0.35)));
    parts.push(limb([[32 - 1.6, shoulderY + 8.5], [32 + 1.6, shoulderY + 8.5]], 0.5, dark(P.leather, 0.35)));
    parts.push(limb([[32 - sW + 1.6, shoulderY + 1], [32 + wW + 0.2, waistY]], 1.4, dark(P.leather, 0.3)));
    parts.push(path(`M${n(32 - 2.2)} ${n(shoulderY + 4.6)} h2.4 v2.4 h-2.4 Z`, paint('#8a8a8a')));
    belt(dark(P.leather, 0.25));
    parts.push(path(`M${n(32 + wW - 3.4)} ${n(waistY + beltH)} h3.4 v3.2 q-1.7 1.2 -3.4 0 Z`, dark(P.leather, 0.1)));
  } else if (model.outfit === 'leatherArmor') {
    // Leather armor: a tunic under a stitched leather cuirass with a high collar and shoulder flaps.
    const skirtY = hipY + (kneeY - hipY) * 0.4;
    parts.push(torso(skirtY, 1.4));
    const lth = paint('#7a5232');
    const cut = (sk) => `M${n(32 - sW + 0.6)} ${n(shoulderY + 0.4)} L${n(32 + sW - 0.6)} ${n(shoulderY + 0.4)} L${n(32 + wW + 0.5)} ${n(waistY)} L${n(32 + hipW + 0.6)} ${n(sk)} L${n(32 - hipW - 0.6)} ${n(sk)} L${n(32 - wW - 0.5)} ${n(waistY)} Z`;
    parts.push(path(cut(hipY + 1.5), lth));
    // Stitched panels down the front and a laced chest.
    parts.push(`<path d="M${n(32 - wW * 0.55)} ${n(shoulderY + 2)} L${n(32 - wW * 0.6)} ${n(hipY + 1)} M${n(32 + wW * 0.55)} ${n(shoulderY + 2)} L${n(32 + wW * 0.6)} ${n(hipY + 1)}" stroke="${light(lth, 0.35)}" stroke-width="0.45" stroke-dasharray="0.9 0.7" fill="none"/>`);
    for (let i = 0; i < 3; i++) parts.push(limb([[32 - 1.3, shoulderY + 2.4 + i * 2], [32 + 1.3, shoulderY + 3.4 + i * 2]], 0.45, dark(lth, 0.4)));
    parts.push(path(`M${n(32 - 3)} ${n(shoulderY - 0.6)} L${n(32 + 3)} ${n(shoulderY - 0.6)} L${n(32 + 2.4)} ${n(shoulderY + 1.4)} L${n(32 - 2.4)} ${n(shoulderY + 1.4)} Z`, dark(lth, 0.15)));
    // Hanging leather strips over the hips.
    for (const u of [-0.66, -0.22, 0.22, 0.66]) parts.push(path(`M${n(32 + u * hipW * 1.5 - 1.3)} ${n(hipY + 1)} h2.6 v${n((skirtY - hipY) * 0.85)} h-2.6 Z`, dark(lth, 0.08)));
    for (const s of [-1, 1]) parts.push(path(`M${n(32 + s * (sW - 3.5))} ${n(shoulderY - 0.2)} Q${n(32 + s * (sW + 1.8))} ${n(shoulderY - 0.6)} ${n(32 + s * (sW + 1.4))} ${n(shoulderY + 3.6)} L${n(32 + s * (sW - 2.6))} ${n(shoulderY + 2.6)} Z`, dark(lth, 0.12)));
    belt(dark(lth, 0.35));
  } else if (model.outfit === 'mail') {
    // Mail: a grey hauberk to mid-thigh (ring texture) with a tabard in the unit's colour over it.
    const skirtY = hipY + (kneeY - hipY) * 0.62;
    const mail = paint('#8e959e');
    parts.push(path(`M${n(32 - sW + 1.2)} ${n(shoulderY - 0.3)} Q${n(32 - sW - 0.4)} ${n(shoulderY)} ${n(32 - sW - 0.4)} ${n(shoulderY + 2)} L${n(32 - wW - 0.4)} ${n(waistY)} L${n(32 - hipW - 2.2)} ${n(skirtY)} L${n(32 + hipW + 2.2)} ${n(skirtY)} L${n(32 + wW + 0.4)} ${n(waistY)} L${n(32 + sW + 0.4)} ${n(shoulderY + 2)} Q${n(32 + sW + 0.4)} ${n(shoulderY)} ${n(32 + sW - 1.2)} ${n(shoulderY - 0.3)} Z`, mail));
    for (let y = shoulderY + 1.2, row = 0; y < skirtY - 0.4; y += 1.3, row++) {
      const t = (y - shoulderY) / (skirtY - shoulderY);
      const half = y < waistY ? sW - (sW - wW) * ((y - shoulderY) / (waistY - shoulderY)) : wW + (hipW + 2.2 - wW) * ((y - waistY) / (skirtY - waistY));
      parts.push(`<path d="M${n(32 - half + 0.3 + (row % 2) * 0.6)} ${n(y)} L${n(32 + half - 0.3)} ${n(y)}" stroke="${dark(mail, 0.3 + t * 0.05)}" stroke-width="0.5" stroke-dasharray="0.7 0.5" fill="none"/>`);
    }
    // Tabard.
    const tw = wW * 0.62;
    parts.push(path(`M${n(32 - tw - 0.6)} ${n(shoulderY + 0.2)} L${n(32 + tw + 0.6)} ${n(shoulderY + 0.2)} L${n(32 + tw)} ${n(skirtY + 1.5)} L${n(32 - tw)} ${n(skirtY + 1.5)} Z`, P.cloth));
    parts.push(path(`M${n(32 - 2.2)} ${n(shoulderY + 0.2)} L32 ${n(shoulderY + 2.4)} L${n(32 + 2.2)} ${n(shoulderY + 0.2)} Z`, mail));
    parts.push(`<path d="M${n(32 - tw)} ${n(skirtY + 0.4)} L${n(32 + tw)} ${n(skirtY + 0.4)}" stroke="${P.accent}" stroke-width="0.9"/>`);
    // Mail coif collar.
    parts.push(path(`M${n(32 - hw * 0.75)} ${n(chin - 1.2)} Q32 ${n(chin + 0.6)} ${n(32 + hw * 0.75)} ${n(chin - 1.2)} L${n(32 + sW * 0.7)} ${n(shoulderY + 1.4)} Q32 ${n(shoulderY + 3)} ${n(32 - sW * 0.7)} ${n(shoulderY + 1.4)} Z`, dark(mail, 0.05)));
    belt(dark(P.legs, 0.2));
  } else if (model.outfit === 'plate') {
    // Plate: breastplate, big pauldrons, a fauld and tassets over a cloth skirt, gauntlets and greaves.
    const skirtY = hipY + (kneeY - hipY) * 0.5;
    parts.push(torso(skirtY, 2));
    const bp = sW * 0.9;
    parts.push(path(`M${n(32 - bp)} ${n(shoulderY + 0.6)} Q32 ${n(shoulderY + 2.6)} ${n(32 + bp)} ${n(shoulderY + 0.6)} L${n(32 + wW * 1.02)} ${n(waistY)} Q32 ${n(waistY + 2.4)} ${n(32 - wW * 1.02)} ${n(waistY)} Z`, metal));
    parts.push(limb([[32, shoulderY + 2.4], [32, waistY + 1]], 0.6, dark(metal, 0.25)));
    parts.push(`<path d="M${n(32 - bp * 0.6)} ${n(shoulderY + 3)} Q${n(32 - bp * 0.2)} ${n(shoulderY + 6)} ${n(32 - bp * 0.3)} ${n(waistY - 2)}" stroke="${light(metal, 0.6)}" stroke-width="0.8" fill="none" stroke-linecap="round"/>`);
    // Gorget.
    parts.push(path(`M${n(32 - hw * 0.7)} ${n(shoulderY - 1.6)} L${n(32 + hw * 0.7)} ${n(shoulderY - 1.6)} L${n(32 + hw * 0.85)} ${n(shoulderY + 1)} Q32 ${n(shoulderY + 2.2)} ${n(32 - hw * 0.85)} ${n(shoulderY + 1)} Z`, dark(metal, 0.12)));
    // Fauld (two lames) and tassets.
    for (let i = 0; i < 2; i++) {
      const y = waistY + 1.2 + i * 2.2;
      const w = wW + 0.8 + i * 1.2;
      parts.push(path(`M${n(32 - w)} ${n(y)} Q32 ${n(y + 1.4)} ${n(32 + w)} ${n(y)} L${n(32 + w + 0.4)} ${n(y + 2.2)} Q32 ${n(y + 3.6)} ${n(32 - w - 0.4)} ${n(y + 2.2)} Z`, i ? dark(metal, 0.08) : metal));
    }
    for (const s of [-1, 1]) {
      const x = 32 + s * hipW * 0.72;
      parts.push(path(`M${n(x - 2.6)} ${n(hipY + 0.6)} L${n(x + 2.6)} ${n(hipY + 0.6)} L${n(x + 2.8 + s * 0.4)} ${n(skirtY + 0.6)} Q${n(x)} ${n(skirtY + 1.8)} ${n(x - 2.8 + s * 0.4)} ${n(skirtY + 0.6)} Z`, dark(metal, 0.05)));
      // Pauldrons: three overlapping lames.
      for (let i = 2; i >= 0; i--) {
        const y = shoulderY - 1.4 + i * 1.7;
        parts.push(path(`M${n(32 + s * (sW - 4.2))} ${n(y + 0.4)} Q${n(32 + s * (sW + 3))} ${n(y - 1.4)} ${n(32 + s * (sW + 2.6))} ${n(y + 4)} Q${n(32 + s * (sW - 0.6))} ${n(y + 3)} ${n(32 + s * (sW - 4.2))} ${n(y + 0.4)} Z`, i ? dark(metal, 0.06 * i) : light(metal, 0.08)));
      }
      // Greaves and knee cops over the legs.
      const lx = 32 + s * legX * 1.03;
      parts.push(path(`M${n(lx - legW * 0.62)} ${n(kneeY + 1)} L${n(lx + legW * 0.62)} ${n(kneeY + 1)} L${n(lx + legW * 0.56)} ${n(bootTop + 2.2)} L${n(lx - legW * 0.56)} ${n(bootTop + 2.2)} Z`, metal));
      parts.push(circle(lx, kneeY + 0.4, legW * 0.6, light(metal, 0.1)));
      parts.push(limb([[lx - legW * 0.2, kneeY + 2.6], [lx - legW * 0.25, bootTop + 1.4]], 0.5, light(metal, 0.5)));
    }
    belt(dark(P.legs, 0.2));
  } else {
    const hemY = kneeY + (ankleY - kneeY) * 0.3;
    const hemW = sW * 1.2;
    parts.push(path(`M${n(32 - sW + 1.5)} ${n(shoulderY)} Q${n(32 - sW)} ${n(shoulderY)} ${n(32 - sW)} ${n(shoulderY + 2)} L${n(32 - wW)} ${n(waistY)}
      Q${n(32 - hipW)} ${n(hipY)} ${n(32 - hemW)} ${n(hemY)} Q32 ${n(hemY + 2.5)} ${n(32 + hemW)} ${n(hemY)} Q${n(32 + hipW)} ${n(hipY)} ${n(32 + wW)} ${n(waistY)}
      L${n(32 + sW)} ${n(shoulderY + 2)} Q${n(32 + sW)} ${n(shoulderY)} ${n(32 + sW - 1.5)} ${n(shoulderY)} Z`, P.cloth));
    parts.push(`<path d="M${n(32 - hemW + 0.6)} ${n(hemY - 1.2)} Q32 ${n(hemY + 1.3)} ${n(32 + hemW - 0.6)} ${n(hemY - 1.2)}" stroke="${P.accent}" stroke-width="1.2" fill="none"/>`);
    parts.push(limb([[32, waistY + 1], [32, hemY + 1]], 0.6, dark(P.cloth, 0.2)));
    parts.push(path(`M${n(32 - sW * 0.6)} ${n(shoulderY + 0.2)} Q32 ${n(shoulderY + 4.5)} ${n(32 + sW * 0.6)} ${n(shoulderY + 0.2)} Q32 ${n(shoulderY + 2)} ${n(32 - sW * 0.6)} ${n(shoulderY + 0.2)} Z`, P.accent));
    parts.push(path(`M${n(32 - wW - 0.3)} ${n(waistY - 0.5)} L${n(32 + wW + 0.3)} ${n(waistY - 0.5)} L${n(32 + wW + 0.6)} ${n(waistY + beltH)} L${n(32 - wW - 0.6)} ${n(waistY + beltH)} Z`, P.accent));
    parts.push(path(`M33 ${n(waistY + beltH)} l1.2 ${n(b * 0.12)} l1.6 -0.6 l-1 ${n(-b * 0.11)} Z`, P.accent));
  }

  // ---- arms ----
  const handR = armW * 0.58;
  for (const [s, hand] of [[-1, hands.r], [1, hands.l]]) {
    const sh = [32 + s * (sW - armW * 0.45), shoulderY + armW * 0.5];
    const elbow = [32 + s * (sW + armW * 0.25), waistY - 1];
    parts.push(limb([sh, elbow, hand], armW, model.bareArms ? P.skin : P.cloth));
    if (model.bareArms) parts.push(limb([sh, [sh[0] + (elbow[0] - sh[0]) * 0.35, sh[1] + (elbow[1] - sh[1]) * 0.35]], armW + 0.4, P.cloth));
    const ex = elbow[0] + (hand[0] - elbow[0]) * 0.55;
    const ey = elbow[1] + (hand[1] - elbow[1]) * 0.55;
    if (model.outfit === 'robe') {
      parts.push(path(`M${n(ex - armW * 0.8)} ${n(ey - 1)} L${n(ex + armW * 0.8)} ${n(ey - 1)} L${n(ex + armW)} ${n(ey + 1.2)} L${n(ex - armW)} ${n(ey + 1.2)} Z`, P.accent));
    } else {
      if (model.outfit === 'mail') parts.push(limb([sh, elbow, [elbow[0] + (hand[0] - elbow[0]) * 0.3, elbow[1] + (hand[1] - elbow[1]) * 0.3]], armW + 0.3, paint('#8e959e')));
      if (model.outfit === 'plate') {
        parts.push(limb([sh, elbow], armW + 0.4, dark(metal, 0.05)));
        parts.push(circle(elbow[0], elbow[1], armW * 0.62, light(metal, 0.08)));
      }
      const glove = model.outfit === 'armor' || model.outfit === 'plate' ? metal : model.outfit === 'leather' ? dark(P.leather, 0.1)
        : model.outfit === 'leatherArmor' || model.outfit === 'mail' ? paint('#6a4428') : dark(P.accent, 0.1);
      parts.push(limb([[ex, ey], [hand[0] - (hand[0] - elbow[0]) * 0.08, hand[1] - (hand[1] - elbow[1]) * 0.08]], armW + 0.5, glove));
    }
    parts.push(circle(hand[0], hand[1], handR, P.skin));
  }

  // ---- neck & head ----
  const neckW = hw * 0.36;
  parts.push(path(`M${n(32 - neckW)} ${n(chin - 2.5)} L${n(32 - neckW)} ${n(shoulderY + 0.8)} Q32 ${n(shoulderY + 1.8)} ${n(32 + neckW)} ${n(shoulderY + 0.8)} L${n(32 + neckW)} ${n(chin - 2.5)} Z`, dark(P.skin, 0.12)));
  if (model.pointyEars) {
    // Long ears sticking out sideways (drawn behind the head).
    for (const s of [-1, 1]) {
      parts.push(path(`M${n(32 + s * hw * 0.9)} ${n(top + H * 0.45)} L${n(32 + s * (hw + H * 0.42))} ${n(top + H * 0.32)} L${n(32 + s * hw * 0.9)} ${n(top + H * 0.72)} Z`, P.skin));
      parts.push(path(`M${n(32 + s * hw * 0.95)} ${n(top + H * 0.5)} L${n(32 + s * (hw + H * 0.28))} ${n(top + H * 0.4)} L${n(32 + s * hw * 0.95)} ${n(top + H * 0.64)} Z`, dark(P.skin, 0.15)));
    }
  } else if (!model.helm && (female ? EARS_SHOWN_F.includes(model.hairStyle) : !EARS_HIDDEN_M.includes(model.hairStyle))) {
    for (const s of [-1, 1]) parts.push(`<ellipse cx="${n(32 + s * hw)}" cy="${n(top + H * 0.58)}" rx="${n(H * 0.07)}" ry="${n(H * 0.11)}" fill="${P.skin}"/>`);
  }
  // Head: a round crown, then one smooth curve down through the cheek, jaw and chin points of the head shape.
  const lower = [[1, cyC - top], ...HS.pts.map(([u, v]) => [u, v * H]), [0, HS.chin * H]];
  const contour = [...lower, ...lower.slice(0, -1).reverse().map(([u, v]) => [-u, v])].map(([u, v]) => [32 + u * hw, top + v]);
  let headD = `M${n(32 - hw)} ${n(cyC)} A${n(hw)} ${n(H * 0.47)} 0 0 1 ${n(32 + hw)} ${n(cyC)}`;
  for (let i = 0; i < contour.length - 1; i++) {
    // Catmull-Rom through the points; the ends leave and join the crown straight down.
    const p0 = contour[i - 1] ?? [contour[0][0], contour[0][1] - 4];
    const p1 = contour[i];
    const p2 = contour[i + 1];
    const p3 = contour[i + 2] ?? [p2[0], p2[1] - 4];
    headD += ` C${n(p1[0] + (p2[0] - p0[0]) / 6)} ${n(p1[1] + (p2[1] - p0[1]) / 6)} ${n(p2[0] - (p3[0] - p1[0]) / 6)} ${n(p2[1] - (p3[1] - p1[1]) / 6)} ${n(p2[0])} ${n(p2[1])}`;
  }
  parts.push(path(`${headD} Z`, P.skin));
  const chinB = top + HS.chin * H;
  if (model.stubble) {
    // Shadow over the jaw and chin, kept inside the head outline.
    parts.push(`<clipPath id="hd"><path d="${headD} Z"/></clipPath>`);
    parts.push(path(`M${at(-1.2, 0.74)} Q${at(-0.75, 0.76)} ${at(-0.42, 0.84)} Q${at(0, 0.76)} ${at(0.42, 0.84)} Q${at(0.75, 0.76)} ${at(1.2, 0.74)} L${at(1.2, 1.3)} L${at(-1.2, 1.3)} Z`, dark(P.hair, 0.2), 'opacity="0.28" clip-path="url(#hd)"'));
  }

  // ---- face (dot eyes) ----
  const eyeY = top + H * 0.57;
  if (model.face) drawFace(model.face);
  if (model.skull) {
    // Empty sockets with a faint glow, a nose hole and a row of teeth.
    for (const s of [-1, 1]) {
      const x = 32 + s * hw * 0.42;
      face.push(`<ellipse cx="${n(x)}" cy="${n(eyeY)}" rx="${n(H * 0.11)}" ry="${n(H * 0.1)}" fill="#1a1416"/>`);
      face.push(circle(x, eyeY + H * 0.01, H * 0.028, P.eyes));
    }
    face.push(path(`M32 ${n(eyeY + H * 0.08)} L${n(32 - H * 0.04)} ${n(eyeY + H * 0.17)} L${n(32 + H * 0.04)} ${n(eyeY + H * 0.17)} Z`, '#1a1416'));
    const ty = top + H * 0.82;
    face.push(`<path d="M${n(32 - H * 0.13)} ${n(ty)} L${n(32 + H * 0.13)} ${n(ty)}" stroke="#1a1416" stroke-width="${n(H * 0.02)}"/>`);
    for (const dx of [-0.08, -0.03, 0.02, 0.07]) face.push(`<path d="M${n(32 + H * dx)} ${n(ty - H * 0.04)} L${n(32 + H * dx)} ${n(ty + H * 0.04)}" stroke="#1a1416" stroke-width="${n(H * 0.012)}"/>`);
  }
  if (model.tusks) {
    for (const s of [-1, 1]) face.push(path(`M${n(32 + s * H * 0.12)} ${n(top + H * 0.86)} L${n(32 + s * H * 0.16)} ${n(top + H * 0.68)} L${n(32 + s * H * 0.2)} ${n(top + H * 0.86)} Z`, '#f4ecd8'));
  }
  if (model.snout) {
    // An animal's muzzle over the lower face: broad and scaly with two nostrils (kobolds, lizardfolk), or furry with a
    // big dark nose (gnolls, bugbears).
    const sy = top + H * 0.81;
    const scaly = model.snout === 'scaly';
    face.push(`<ellipse cx="32" cy="${n(sy)}" rx="${n(hw * (scaly ? 0.6 : 0.52))}" ry="${n(H * (scaly ? 0.17 : 0.19))}" fill="${light(P.skin, scaly ? 0.14 : 0.32)}"/>`);
    if (scaly) for (const s of [-1, 1]) face.push(circle(32 + s * H * 0.07, sy - H * 0.07, H * 0.02, dark(P.skin, 0.55)));
    else face.push(`<ellipse cx="32" cy="${n(sy - H * 0.085)}" rx="${n(H * 0.085)}" ry="${n(H * 0.058)}" fill="#2a1e1e"/>`);
    face.push(`<path d="M${n(32 - H * 0.14)} ${n(sy + H * 0.06)} Q32 ${n(sy + H * 0.1)} ${n(32 + H * 0.14)} ${n(sy + H * 0.06)}" stroke="${dark(P.skin, 0.55)}" stroke-width="${n(H * 0.022)}" fill="none" stroke-linecap="round"/>`);
    for (const s of [-1, 1]) face.push(path(`M${n(32 + s * H * 0.07)} ${n(sy + H * 0.075)} L${n(32 + s * H * 0.09)} ${n(sy + H * 0.15)} L${n(32 + s * H * 0.11)} ${n(sy + H * 0.07)} Z`, '#f4ecd8'));
  }
  if (model.spots) {
    // Dark spots on the brow and cheeks (gnolls).
    for (const [u, v, r] of [[-0.62, 0.3, 0.05], [0.55, 0.26, 0.045], [-0.8, 0.62, 0.04], [0.78, 0.66, 0.05], [0.1, 0.18, 0.035]]) face.push(circle(32 + u * hw, top + v * H, H * r, dark(P.skin, 0.35), 'opacity="0.7"'));
  }
  if (model.stitches) {
    // A stitched-up gash across the brow and cheek (zombies).
    face.push(`<path d="M${at(0.25, 0.22)} L${at(0.8, 0.5)}" stroke="${dark(P.skin, 0.45)}" stroke-width="${n(H * 0.022)}" stroke-linecap="round"/>`);
    for (const t of [0.2, 0.45, 0.7]) {
      const [u, v] = [0.25 + 0.55 * t, 0.22 + 0.28 * t];
      face.push(`<path d="M${at(u - 0.04, v + 0.08)} L${at(u + 0.04, v - 0.08)}" stroke="${dark(P.skin, 0.5)}" stroke-width="${n(H * 0.016)}" stroke-linecap="round"/>`);
    }
  }
  for (const s of model.face || model.skull || model.helm ? [] : [-1, 1]) {
    const x = 32 + s * hw * 0.42;
    if (model.eyepatch && s === 1) {
      face.push(`<path d="M${at(-1.0, 0.3)} L${at(1.02, 0.72)}" stroke="#1e1a1c" stroke-width="${n(H * 0.035)}"/>`);
      face.push(`<ellipse cx="${n(x)}" cy="${n(eyeY + 0.2)}" rx="${n(H * 0.1)}" ry="${n(H * 0.085)}" fill="#1e1a1c"/>`);
      face.push(`<path d="M${n(x - H * 0.09)} ${n(eyeY - H * 0.16)} L${n(x + H * 0.08)} ${n(eyeY - H * 0.12)}" stroke="${dark(P.hair, 0.25)}" stroke-width="${n(H * 0.035)}" stroke-linecap="round"/>`);
      continue;
    }
    if (model.eyeStyle === 'slit') {
      // Reptile eyes: a coloured eye with a slit pupil.
      face.push(`<ellipse cx="${n(x)}" cy="${n(eyeY)}" rx="${n(H * 0.065)}" ry="${n(H * 0.06)}" fill="${P.eyes}"/>`);
      face.push(`<ellipse cx="${n(x)}" cy="${n(eyeY)}" rx="${n(H * 0.016)}" ry="${n(H * 0.055)}" fill="#1a1416"/>`);
    } else if (model.eyeStyle === 'glow') {
      // Glowing eyes with a soft halo (the risen dead, vampires).
      face.push(`<ellipse cx="${n(x)}" cy="${n(eyeY)}" rx="${n(H * 0.12)}" ry="${n(H * 0.09)}" fill="${P.eyes}" opacity="0.28"/>`);
      face.push(`<ellipse cx="${n(x)}" cy="${n(eyeY)}" rx="${n(H * 0.055)}" ry="${n(H * 0.045)}" fill="${P.eyes}"/>`);
    } else if (model.eyeStyle === 'dead') {
      // Clouded eyes with a pinprick pupil (zombies).
      face.push(`<ellipse cx="${n(x)}" cy="${n(eyeY)}" rx="${n(H * 0.06)}" ry="${n(H * 0.06)}" fill="#e8e4d4"/>`);
      face.push(circle(x + s * H * 0.01, eyeY + H * 0.01, H * 0.016, '#2a2420'));
    } else {
      face.push(`<ellipse cx="${n(x)}" cy="${n(eyeY)}" rx="${n(H * 0.05)}" ry="${n(H * 0.066)}" fill="${dark(P.eyes, 0.6)}"/>`);
      face.push(circle(x - H * 0.017, eyeY - H * 0.022, H * 0.017, '#ffffff'));
    }
    const browY = eyeY - H * (female ? 0.15 : 0.13);
    face.push(`<path d="M${n(x - H * 0.075)} ${n(browY + (female ? 0.2 : 0.1))} Q${n(x)} ${n(browY - H * 0.03)} ${n(x + H * 0.075)} ${n(browY + (female ? 0.2 : 0.1))}" stroke="${dark(P.hair, 0.25)}" stroke-width="${n(H * (female ? 0.022 : 0.032))}" fill="none" stroke-linecap="round"/>`);
    if (female) face.push(`<path d="M${n(x + s * H * 0.04)} ${n(eyeY - H * 0.05)} l${n(s * H * 0.04)} ${n(-H * 0.025)}" stroke="${dark(P.eyes, 0.6)}" stroke-width="${n(H * 0.018)}" stroke-linecap="round"/>`);
    if (!model.mask && !model.bandit) face.push(`<ellipse cx="${n(x + s * H * 0.04)}" cy="${n(eyeY + H * 0.14)}" rx="${n(H * 0.07)}" ry="${n(H * 0.035)}" fill="#ff8fa3" opacity="${female ? 0.35 : 0.2}"/>`);
  }
  function drawFace(F) {
    const ink = dark(P.eyes, 0.6);
    const lidInk = '#2e2224';
    const browInk = dark(P.hair, 0.25);
    const skinInk = dark(P.skin, 0.35);
    const pt = (x, y) => `${n(x)} ${n(y)}`;
    const ln = (d, color, w, extra = '') => face.push(`<path d="${d}" stroke="${color}" stroke-width="${n(H * w)}" fill="none" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`);
    const ey = eyeY + H * (0.04 + (F.eyeDy ?? 0));
    // Eyes sit wide apart and large, leaving little cheek at the sides (shape scales them a little with the head).
    const eyeScale = (0.55 + 0.45 * HS.w) * 1.4;
    const by = ey - H * (0.21 + (F.browDy ?? 0));
    for (const s of [-1, 1]) {
      const x = 32 + s * hw * 0.52;
      // ---- eyes: every eye has a white, a coloured iris, a pupil and a highlight; the shape varies ----
      let corner = [x + s * H * 0.07, ey - H * 0.03]; // outer top corner, for lashes
      if (F.eyes === 'happy') {
        ln(`M${pt(x - H * 0.072, ey + H * 0.018)} Q${pt(x, ey - H * 0.08)} ${pt(x + H * 0.072, ey + H * 0.018)}`, lidInk, 0.032);
        corner = [x + s * H * 0.065, ey + H * 0.005];
      } else {
        const E = EYE_SHAPES[F.eyes] ?? EYE_SHAPES.almond;
        const w = E.w * H * eyeScale;
        const h = E.h * H * eyeScale * (female ? 1.25 : 0.92);
        // A soft trapezoid, as in anime eyes: a long, flat upper lid, an outer corner that slants down to a
        // shorter, flatter lower lid, and a slanted inner corner. u runs outward (x w), v down (x h).
        // A heavy lid (E.lid) lowers the upper lid instead of covering the eye.
        const lid = 1 - (E.lid ?? 0);
        const P2 = ([u, v]) => [x + s * u * w, ey + v * h];
        const inner = P2([-1, E.inn]);
        // Men's eyes are boxier: the lids run further toward the corners and the outer corner slants less.
        const outer = P2([1, (E.out * (female ? 1 : 0.7)) * lid + (1 - lid) * 0.1]);
        const top = female ? [P2([-0.7, E.t1 * lid]), P2([0.74, E.t2 * lid])] : [P2([-0.8, E.t1 * lid]), P2([0.84, E.t2 * lid])];
        const bot = female ? [P2([0.5, E.b2]), P2([-0.55, E.b1])] : [P2([0.66, E.b2]), P2([-0.7, E.b1])];
        const ring = [inner, top[0], top[1], outer, bot[0], bot[1]];
        const at2 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        const round = (pts, t, closed) => {
          // Straight sides with rounded corners (t = how much of each side the rounding takes).
          let d = '';
          const N = pts.length;
          for (let i = 0; i < N; i++) {
            const v = pts[i];
            const a = pts[(i - 1 + N) % N];
            const b = pts[(i + 1) % N];
            if (!closed && (i === 0 || i === N - 1)) { d += `${i ? ' L' : 'M'}${pt(...v)}`; continue; }
            const p1 = at2(v, a, t);
            const p2 = at2(v, b, t);
            d += `${d ? ' L' : 'M'}${pt(...p1)} Q${pt(...v)} ${pt(...p2)}`;
          }
          return closed ? `${d} Z` : d;
        };
        const corner0 = female ? 0.42 : 0.3;
        const shapeD = round(ring, corner0, true);
        const topY = Math.min(top[0][1], top[1][1]);
        const id = `e${s < 0 ? 'l' : 'r'}`;
        const ix = x + (F.look ?? 0) * w;
        const iy = ey + h * 0.12;
        const rx = w * 0.56;
        const ry = Math.max(h * 1.25, rx * 0.9);
        const ell = (cx, cy, ax, ay, fill, extra = '') => `<ellipse cx="${n(cx)}" cy="${n(cy)}" rx="${n(ax)}" ry="${n(ay)}" fill="${fill}" ${extra}/>`;
        face.push(`<clipPath id="${id}"><path d="${shapeD}"/></clipPath><path d="${shapeD}" fill="#f8f1e6"/>`);
        face.push(`<g clip-path="url(#${id})">${ell(ix, iy, rx, ry, P.eyes)}${ell(ix, iy - ry * 0.55, rx, ry * 0.6, dark(P.eyes, 0.45), 'opacity="0.55"')}${ell(ix, iy + ry * 0.05, rx * 0.38, ry * 0.45, '#1e1618')}${ell(ix, iy + ry * 0.55, rx * 0.6, ry * 0.3, light(P.eyes, 0.35), 'opacity="0.6"')}${circle(ix - rx * 0.4, iy - ry * 0.35, rx * 0.3, '#ffffff')}${circle(ix + rx * 0.35, iy + ry * 0.35, rx * 0.12, '#ffffff', 'opacity="0.85"')}${path(`M${pt(x - w * 1.3, ey - h * 3)} L${pt(x + w * 1.3, ey - h * 3)} L${pt(x + w * 1.3, topY + h * 0.7)} L${pt(x - w * 1.3, topY + h * 0.7)} Z`, dark(P.skin, 0.35), 'opacity="0.22"')}</g>`);
        const lidW = female ? 0.011 : 0.016;
        // Upper lash line along the lid, and a faint short lower one at the outer side.
        ln(round([at2(inner, top[0], 0.55), top[0], top[1], outer], corner0, false), female ? mix(lidInk, P.eyes, 0.25) : lidInk, lidW);
        ln(`M${pt(...at2(bot[0], outer, 0.25))} Q${pt(...bot[0])} ${pt(...at2(bot[0], bot[1], 0.45))}`, lidInk, lidW * 0.6, 'opacity="0.4"');
        if (E.lid) ln(`M${pt(...P2([-0.7, -1.05]))} Q${pt(...P2([0, -1.45]))} ${pt(...P2([0.75, -1.0]))}`, dark(P.skin, 0.22), 0.014, 'opacity="0.7"');
        if (F.bags) ln(`M${pt(x - w * 0.7, ey + h * 1.15)} Q${pt(x, ey + h * 1.6)} ${pt(x + w * 0.8, ey + h * 1.05)}`, dark(P.skin, 0.25), 0.014, 'opacity="0.6"');
        corner = outer;
      }
      if (F.lashes) ln(`M${pt(...corner)} l${n(s * H * 0.02)} ${n(-H * 0.018)}`, lidInk, 0.009);
      // ---- brows: s = -1 is the viewer's left eye; "inner" is the end nearest the nose ----
      const ew = (EYE_SHAPES[F.eyes] ?? EYE_SHAPES.almond).w * H * eyeScale;
      const outer = x + s * ew * 1.05;
      const inner = x - s * ew * 0.85;
      const kind = F.brows === 'quirk' ? (s < 0 ? 'high' : 'straight') : F.brows;
      const yb = by + (F.brows === 'quirk' && s > 0 ? H * 0.015 : 0);
      const bw = { heavy: 0.045, bushy: 0.05, unibrow: 0.048, soft: 0.024, thin: 0.016, straight: 0.032 }[kind] ?? 0.03;
      const d = {
        heavy: `M${pt(outer, yb + H * 0.01)} L${pt(inner, yb + H * 0.025)}`,
        unibrow: `M${pt(outer, yb + H * 0.0)} Q${pt(x, yb - H * 0.02)} ${pt(inner, yb + H * 0.03)}`,
        bushy: `M${pt(outer, yb + H * 0.015)} Q${pt(x, yb - H * 0.04)} ${pt(inner, yb + H * 0.01)}`,
        angled: `M${pt(outer, yb - H * 0.025)} L${pt(inner, yb + H * 0.04)}`,
        arched: `M${pt(outer, yb + H * 0.01)} Q${pt(x, yb - H * 0.07)} ${pt(inner, yb + H * 0.01)}`,
        thin: `M${pt(outer, yb + H * 0.015)} Q${pt(x + s * H * 0.02, yb - H * 0.06)} ${pt(inner, yb + H * 0.0)}`,
        high: `M${pt(outer, yb - H * 0.01)} Q${pt(x, yb - H * 0.08)} ${pt(inner, yb - H * 0.02)}`,
        worried: `M${pt(outer, yb + H * 0.02)} Q${pt(x, yb + H * 0.0)} ${pt(inner, yb - H * 0.045)}`,
        straight: `M${pt(outer, yb + H * 0.005)} L${pt(inner, yb + H * 0.012)}`,
      }[kind] ?? `M${pt(outer, yb + H * 0.01)} Q${pt(x, yb - H * 0.035)} ${pt(inner, yb + H * 0.01)}`;
      ln(d, browInk, bw * (female ? 0.8 : 1.2));
      if (kind === 'bushy') ln(`M${pt(outer - s * H * 0.01, yb - H * 0.005)} Q${pt(x, yb - H * 0.055)} ${pt(inner + s * H * 0.02, yb - H * 0.01)}`, light(browInk, 0.15), 0.025, 'opacity="0.8"');
      // ---- cheeks and marks ----
      if (F.freckles) {
        for (const [fx, fy] of [[0, 0.13], [0.06, 0.16], [-0.05, 0.17], [0.11, 0.12]]) face.push(circle(x + s * H * fx, ey + H * fy, H * 0.011, dark(P.skin, 0.32), 'opacity="0.8"'));
      }
      if (F.cheekbones) ln(`M${pt(32 + s * hw * 0.88, ey + H * 0.08)} Q${pt(32 + s * hw * 0.82, ey + H * 0.17)} ${pt(32 + s * hw * 0.66, ey + H * 0.21)}`, dark(P.skin, 0.22), 0.03, 'opacity="0.3"');
      if (F.lines) {
        ln(`M${pt(x + s * H * 0.105, ey - H * 0.015)} l${n(s * H * 0.045)} ${n(-H * 0.022)} M${pt(x + s * H * 0.105, ey + H * 0.012)} l${n(s * H * 0.045)} ${n(H * 0.016)}`, dark(P.skin, 0.3), 0.012, 'opacity="0.75"');
        ln(`M${pt(32 + s * H * 0.08, ey + H * 0.16)} Q${pt(32 + s * H * 0.13, ey + H * 0.22)} ${pt(32 + s * H * 0.12, ey + H * 0.28)}`, dark(P.skin, 0.25), 0.014, 'opacity="0.6"');
      }
    }
    // A frown crease: two short furrows between the brows.
    if (F.crease) ln(`M${pt(32 - H * 0.022, by + H * 0.02)} l${n(H * 0.006)} ${n(H * 0.05)} M${pt(32 + H * 0.022, by + H * 0.02)} l${n(-H * 0.006)} ${n(H * 0.05)}`, dark(P.skin, 0.3), 0.012, 'opacity="0.7"');
    if (F.brows === 'unibrow') ln(`M${pt(32 - H * 0.04, by + H * 0.03)} Q${pt(32, by + H * 0.01)} ${pt(32 + H * 0.04, by + H * 0.03)}`, browInk, 0.035);
    if (F.scarEye) {
      const x = 32 - hw * 0.42;
      const scar = mix(P.skin, '#9a4a48', 0.35);
      ln(`M${pt(x + H * 0.03, by - H * 0.07)} L${pt(x - H * 0.05, ey + H * 0.19)}`, scar, 0.024);
      ln(`M${pt(x - H * 0.02, by + H * 0.0)} l${n(H * 0.05)} ${n(H * 0.012)} M${pt(x - H * 0.04, ey + H * 0.12)} l${n(H * 0.05)} ${n(H * 0.012)}`, scar, 0.014);
    }
    // ---- nose ----
    const ny = ey + H * 0.11;
    const nose = F.nose ?? 'dot';
    if (nose === 'button') {
      ln(`M${pt(32 - H * 0.035, ny - H * 0.005)} Q${pt(32, ny + H * 0.035)} ${pt(32 + H * 0.035, ny - H * 0.005)}`, skinInk, 0.018);
      face.push(circle(32 - H * 0.012, ny - H * 0.03, H * 0.014, light(P.skin, 0.4), 'opacity="0.8"'));
    } else if (nose === 'line') {
      ln(`M${pt(32 + H * 0.025, ey + H * 0.0)} L${pt(32 + H * 0.045, ny)} Q${pt(32 + H * 0.03, ny + H * 0.025)} ${pt(32 - H * 0.015, ny + H * 0.01)}`, dark(P.skin, 0.3), 0.016);
    } else if (nose === 'strong') {
      ln(`M${pt(32 + H * 0.03, ey - H * 0.04)} L${pt(32 + H * 0.05, ny - H * 0.01)}`, dark(P.skin, 0.25), 0.02, 'opacity="0.7"');
      ln(`M${pt(32 + H * 0.05, ny - H * 0.01)} Q${pt(32 + H * 0.04, ny + H * 0.035)} ${pt(32 - H * 0.03, ny + H * 0.015)}`, skinInk, 0.02);
    } else if (nose === 'broad') {
      ln(`M${pt(32 - H * 0.06, ny - H * 0.01)} Q${pt(32 - H * 0.065, ny + H * 0.03)} ${pt(32 - H * 0.03, ny + H * 0.03)} Q${pt(32, ny + H * 0.045)} ${pt(32 + H * 0.03, ny + H * 0.03)} Q${pt(32 + H * 0.065, ny + H * 0.03)} ${pt(32 + H * 0.06, ny - H * 0.01)}`, skinInk, 0.02);
    } else {
      face.push(circle(32, ey + H * 0.12, H * 0.013, skinInk));
    }
    if (F.noseScar) ln(`M${pt(32 - H * 0.09, ny - H * 0.1)} L${pt(32 + H * 0.08, ny - H * 0.04)} M${pt(32 - H * 0.04, ny - H * 0.11)} l${n(-H * 0.01)} ${n(H * 0.04)} M${pt(32 + H * 0.03, ny - H * 0.085)} l${n(-H * 0.01)} ${n(H * 0.04)}`, mix(P.skin, '#9a4a48', 0.35), 0.016);
    if (F.bandage) {
      face.push(`<g transform="rotate(-14 32 ${n(ny - H * 0.07)})"><rect x="${n(32 - H * 0.1)}" y="${n(ny - H * 0.1)}" width="${n(H * 0.2)}" height="${n(H * 0.065)}" rx="${n(H * 0.02)}" fill="#eadcc2"/>${circle(32 - H * 0.02, ny - H * 0.068, H * 0.008, '#b8a888')}${circle(32 + H * 0.02, ny - H * 0.068, H * 0.008, '#b8a888')}</g>`);
    }
    if (F.mole) face.push(circle(...(F.mole === 'lip' ? [32 + H * 0.1, top + H * 0.77] : [32 + hw * 0.62, ey + H * 0.17]), H * 0.014, dark(P.skin, 0.55)));
    if (F.chinCleft) ln(`M${pt(32, chinB - H * 0.11)} L${pt(32, chinB - H * 0.05)}`, dark(P.skin, 0.25), 0.014, 'opacity="0.7"');
    if (model.beard) return;
    // ---- mouth ----
    const lip = female ? '#b85a64' : dark(P.skin, 0.45);
    const my = top + H * 0.84 + (chinB - top - H) * 0.5;
    const mouth = F.mouth;
    if (mouth === 'grin' || mouth === 'toothy') {
      const mw = H * (mouth === 'toothy' ? 0.1 : 0.08);
      face.push(`<path d="M${n(32 - mw)} ${n(my - H * 0.01)} Q32 ${n(my + H * 0.1)} ${n(32 + mw)} ${n(my - H * 0.01)} Z" fill="${dark(lip, 0.25)}"/>`);
      if (mouth === 'toothy') {
        face.push(`<path d="M${n(32 - mw * 0.85)} ${n(my - H * 0.005)} L${n(32 + mw * 0.85)} ${n(my - H * 0.005)} L${n(32 + mw * 0.6)} ${n(my + H * 0.035)} L${n(32 - mw * 0.6)} ${n(my + H * 0.035)} Z" fill="#fbf6ec"/>`);
        ln(`M${pt(32, my - H * 0.005)} L${pt(32, my + H * 0.03)}`, '#d8cfc0', 0.008);
      } else ln(`M${pt(32 - mw * 0.75, my)} L${pt(32 + mw * 0.75, my)}`, '#ffffff', 0.02, 'opacity="0.9"');
    } else if (mouth === 'open') {
      const mw = H * 0.085;
      face.push(`<path d="M${n(32 - mw)} ${n(my - H * 0.02)} Q32 ${n(my - H * 0.03)} ${n(32 + mw)} ${n(my - H * 0.02)} Q${n(32 + mw * 0.8)} ${n(my + H * 0.12)} 32 ${n(my + H * 0.12)} Q${n(32 - mw * 0.8)} ${n(my + H * 0.12)} ${n(32 - mw)} ${n(my - H * 0.02)} Z" fill="${dark(lip, 0.35)}"/>`);
      face.push(`<ellipse cx="32" cy="${n(my + H * 0.085)}" rx="${n(mw * 0.5)}" ry="${n(H * 0.03)}" fill="#d9707a"/>`);
      face.push(`<path d="M${n(32 - mw * 0.8)} ${n(my - H * 0.018)} L${n(32 + mw * 0.8)} ${n(my - H * 0.018)} L${n(32 + mw * 0.6)} ${n(my + H * 0.012)} L${n(32 - mw * 0.6)} ${n(my + H * 0.012)} Z" fill="#fbf6ec"/>`);
    } else if (mouth === 'flat' || mouth === 'firm') {
      ln(`M${pt(32 - H * 0.06, my + H * (mouth === 'firm' ? 0.02 : 0.01))} Q${pt(32, my + H * 0.0)} ${pt(32 + H * 0.06, my + H * (mouth === 'firm' ? 0.02 : 0.01))}`, lip, 0.03);
      if (mouth === 'firm') ln(`M${pt(32 - H * 0.03, my + H * 0.06)} L${pt(32 + H * 0.03, my + H * 0.06)}`, dark(P.skin, 0.2), 0.018, 'opacity="0.5"');
    } else if (mouth === 'smirk') {
      ln(`M${pt(32 - H * 0.055, my + H * 0.015)} Q${pt(32 + H * 0.01, my + H * 0.03)} ${pt(32 + H * 0.075, my - H * 0.025)}`, lip, 0.03);
      ln(`M${pt(32 + H * 0.085, my - H * 0.04)} l${n(H * 0.012)} ${n(H * 0.025)}`, dark(P.skin, 0.3), 0.012, 'opacity="0.7"');
    } else if (mouth === 'frown') {
      ln(`M${pt(32 - H * 0.065, my + H * 0.03)} Q${pt(32, my - H * 0.02)} ${pt(32 + H * 0.065, my + H * 0.03)}`, lip, 0.03);
    } else if (mouth === 'slightFrown') {
      ln(`M${pt(32 - H * 0.058, my + H * 0.018)} Q${pt(32, my - H * 0.002)} ${pt(32 + H * 0.058, my + H * 0.018)}`, lip, 0.03);
    } else if (mouth === 'grimLine') {
      // A long, flat line with corners turned down.
      ln(`M${pt(32 - H * 0.08, my + H * 0.035)} Q${pt(32 - H * 0.065, my + H * 0.008)} ${pt(32 - H * 0.04, my + H * 0.008)} L${pt(32 + H * 0.04, my + H * 0.008)} Q${pt(32 + H * 0.065, my + H * 0.008)} ${pt(32 + H * 0.08, my + H * 0.035)}`, lip, 0.03);
    } else if (mouth === 'pout') {
      const pl = female ? paint('#c25e6c') : dark(P.skin, 0.3);
      face.push(path(`M${pt(32 - H * 0.075, my + H * 0.01)} Q${pt(32 - H * 0.035, my - H * 0.04)} ${pt(32, my - H * 0.01)} Q${pt(32 + H * 0.035, my - H * 0.04)} ${pt(32 + H * 0.075, my + H * 0.01)} Q${pt(32, my + H * 0.08)} ${pt(32 - H * 0.075, my + H * 0.01)} Z`, pl));
      ln(`M${pt(32 - H * 0.06, my + H * 0.01)} Q${pt(32, my + H * 0.025)} ${pt(32 + H * 0.06, my + H * 0.01)}`, dark(pl, 0.35), 0.014);
      face.push(`<ellipse cx="${n(32 - H * 0.015)}" cy="${n(my + H * 0.04)}" rx="${n(H * 0.025)}" ry="${n(H * 0.01)}" fill="#ffffff" opacity="0.45"/>`);
    } else {
      // Smiles, from small to wide: [half width, depth] in head heights.
      const [sw, sd] = { small: [0.035, 0.04], softSmile: [0.046, 0.045], bigSmile: [0.066, 0.055], cheery: [0.074, 0.065] }[mouth] ?? [0.055, 0.04];
      const mw = H * sw;
      ln(`M${pt(32 - mw, my - (mouth === 'cheery' ? H * 0.008 : 0))} Q${pt(32, my + H * sd)} ${pt(32 + mw, my - (mouth === 'cheery' ? H * 0.008 : 0))}`, lip, 0.03);
      if (mouth === 'gentle') ln(`M${pt(32 - H * 0.03, my + H * 0.055)} L${pt(32 + H * 0.03, my + H * 0.055)}`, dark(P.skin, 0.18), 0.018, 'opacity="0.5"');
    }
    if (F.dimples) for (const s of [-1, 1]) ln(`M${pt(32 + s * H * 0.11, my - H * 0.03)} q${n(s * H * 0.02)} ${n(H * 0.02)} 0 ${n(H * 0.045)}`, dark(P.skin, 0.28), 0.013, 'opacity="0.7"');
    // ---- moustaches (over the mouth) ----
    const fh = model.facial;
    if (fh === 'mustache') {
            face.push(path(`M${pt(32 - H * 0.12, my + H * 0.015)} Q${pt(32 - H * 0.1, my - H * 0.07)} ${pt(32, my - H * 0.05)} Q${pt(32 + H * 0.1, my - H * 0.07)} ${pt(32 + H * 0.12, my + H * 0.015)} Q${pt(32 + H * 0.06, my - H * 0.015)} ${pt(32, my - H * 0.01)} Q${pt(32 - H * 0.06, my - H * 0.015)} ${pt(32 - H * 0.12, my + H * 0.015)} Z`, P.hair));
    }
  }
  if (model.scar) face.push(`<path d="M${at(-0.62, 0.42)} L${at(-0.3, 0.8)} M${at(-0.56, 0.58)} L${at(-0.4, 0.55)} M${at(-0.47, 0.7)} L${at(-0.32, 0.66)}" stroke="${dark(P.skin, 0.3)}" stroke-width="${n(H * 0.022)}" stroke-linecap="round" opacity="0.8"/>`);
  if (!model.mask && !model.face && !model.skull && !model.snout && !model.helm) face.push(circle(32, eyeY + H * 0.12, H * 0.013, dark(P.skin, 0.35)));
  if (!model.beard && !model.mask && !model.face && !model.skull && !model.tusks && !model.snout && !model.helm) {
    const mw = H * 0.06;
    const my = top + H * 0.8;
    // A slack, open mouth (zombies), or the usual line; fangs below it (vampires, ghouls).
    if (model.mouth === 'slack') face.push(`<ellipse cx="32" cy="${n(my + H * 0.02)}" rx="${n(H * 0.05)}" ry="${n(H * 0.04)}" fill="${dark(P.skin, 0.65)}"/>`);
    else face.push(`<path d="M${n(32 - mw)} ${n(my)} Q32 ${n(my + H * 0.035)} ${n(32 + mw)} ${n(my)}" stroke="${female ? '#b85a64' : dark(P.skin, 0.45)}" stroke-width="${n(H * 0.03)}" fill="none" stroke-linecap="round"/>`);
    if (model.fangs) for (const s of [-1, 1]) face.push(path(`M${n(32 + s * H * 0.025)} ${n(my + H * 0.012)} L${n(32 + s * H * 0.04)} ${n(my + H * 0.075)} L${n(32 + s * H * 0.055)} ${n(my + H * 0.01)} Z`, '#f8f2e6'));
  }

  // ---- hair (front) ----
  const fringe = (pts, fill = P.hair) => {
    // pts: list of [u, v] along the fringe, from the right temple to the left one.
    // The bigger eyes leave more forehead, so hairlines sit a bit lower: the higher a point, the more it drops,
    // tapering to nothing at the temples. Low fringes (bangs) barely move.
    pts = pts.map(([u, v]) => [u, v + 0.25 * Math.max(0, 0.48 - v) * Math.min(1, Math.max(0, (1.06 - Math.abs(u)) / 0.21))]);
    let d = `M${at(-1.06, 0.62)} Q${at(-1.18, -0.08)} ${at(0, -0.09)} Q${at(1.18, -0.08)} ${at(1.06, 0.62)}`;
    for (let i = 0; i < pts.length; i += 2) d += pts[i + 1] ? ` Q${at(...pts[i])} ${at(...pts[i + 1])}` : ` L${at(...pts[i])}`;
    return path(`${d} Z`, fill);
  };
  switch (model.hairStyle) {
    case 'short':
      hair.push(fringe([[0.8, 0.3], [0.55, 0.24], [0.45, 0.41], [0.2, 0.42], [0.1, 0.28], [-0.15, 0.3], [-0.25, 0.44], [-0.5, 0.44], [-0.6, 0.31], [-0.78, 0.34], [-0.95, 0.48], [-1.06, 0.62]]));
      break;
    case 'spiky':
      hair.push(path(`M${at(-1.08, 0.6)} L${at(-1.2, 0.05)} L${at(-0.85, 0.12)} L${at(-0.75, -0.22)} L${at(-0.4, -0.02)} L${at(-0.1, -0.3)} L${at(0.15, -0.04)} L${at(0.5, -0.25)} L${at(0.65, 0.04)} L${at(1.1, -0.08)} L${at(0.98, 0.2)} L${at(1.08, 0.6)}
        L${at(0.75, 0.32)} L${at(0.55, 0.42)} L${at(0.35, 0.28)} L${at(0.1, 0.42)} L${at(-0.1, 0.28)} L${at(-0.35, 0.42)} L${at(-0.55, 0.3)} L${at(-0.8, 0.42)} Z`, P.hair));
      break;
    case 'sweptSpiky': {
      // [base u, base v, tip u, tip v] for each tuft along the crown, left to right.
      const tufts = [[-1.1, 0.34, -1.2, 0.12], [-0.8, 0.0, -0.9, -0.17], [-0.3, -0.1, -0.3, -0.24], [0.2, -0.11, 0.28, -0.25], [0.7, -0.02, 0.88, -0.17], [1.1, 0.34, 1.22, 0.14]];
      let d = `M${at(-1.08, 0.62)}`;
      tufts.forEach(([u, v, tu, tv], i) => {
        const [nu, nv] = tufts[i + 1] ?? [1.08, 0.62];
        // A soft tuft: a rounded rise to the tip, then a curve down into the next one.
        d += ` L${at(u, v)} Q${at(u - (tu - u) * 0.1, tv)} ${at(tu, tv)} Q${at((tu + nu) / 2, (tv + nv) / 2 + 0.04)} ${at(nu, nv)}`;
      });
      d += ` L${at(1.08, 0.62)}`;
      for (const [u, v] of [[0.98, 0.42], [0.8, 0.26], [0.55, 0.28], [0.3, 0.2], [0.05, 0.25], [-0.2, 0.18], [-0.45, 0.26], [-0.7, 0.24], [-0.98, 0.42]]) d += ` L${at(u, v)}`;
      hair.push(path(`${d} Z`, P.hair));
      hair.push(strand(`M${at(0.3, 0.2)} Q${at(0.28, 0.02)} ${at(0.26, -0.18)} M${at(-0.2, 0.18)} Q${at(-0.24, 0.0)} ${at(-0.3, -0.18)} M${at(0.7, 0.24)} Q${at(0.78, 0.06)} ${at(0.84, -0.1)}`, 0.016, 0.5));
      hair.push(shine(`M${at(-0.55, 0.02)} Q${at(-0.2, -0.08)} ${at(0.15, -0.06)}`));
      break;
    }
    case 'mohawk':
      // A ridge of stiff hair down the middle of the crown (gnolls).
      hair.push(path(`M${at(-0.24, 0.3)} L${at(-0.36, 0.02)} L${at(-0.22, -0.24)} L${at(-0.1, -0.08)} L${at(0, -0.4)} L${at(0.1, -0.08)} L${at(0.22, -0.24)} L${at(0.36, 0.02)} L${at(0.24, 0.3)} Q${at(0, 0.18)} ${at(-0.24, 0.3)} Z`, P.hair));
      break;
    case 'bald':
      hair.push(`<path d="M${at(-0.5, 0.1)} Q${at(0, -0.02)} ${at(0.45, 0.08)}" stroke="${light(P.skin, 0.35)}" stroke-width="${n(H * 0.05)}" fill="none" stroke-linecap="round" opacity="0.7"/>`);
      break;
    case 'swept':
      hair.push(fringe([[0.9, 0.4], [0.75, 0.42], [0.5, 0.3], [0.2, 0.28], [-0.1, 0.24], [-0.4, 0.26], [-0.65, 0.3], [-0.85, 0.36], [-0.98, 0.5], [-1.06, 0.62]]));
      break;
    case 'long':
      hair.push(fringe([[0.9, 0.6], [0.75, 0.38], [0.55, 0.47], [0.3, 0.45], [0.15, 0.32], [-0.1, 0.3], [-0.3, 0.46], [-0.55, 0.45], [-0.78, 0.44], [-0.95, 0.75], [-1.06, 0.62]]));
      hair.push(path(`M${at(-1.06, 0.5)} Q${at(-1.2, 1.2)} ${at(-0.95, 1.55)} Q${at(-0.82, 1.1)} ${at(-0.86, 0.6)} Z M${at(1.06, 0.5)} Q${at(1.2, 1.2)} ${at(0.95, 1.55)} Q${at(0.82, 1.1)} ${at(0.86, 0.6)} Z`, P.hair));
      break;
    case 'ponytail':
      hair.push(fringe([[0.85, 0.34], [0.6, 0.3], [0.45, 0.42], [0.2, 0.4], [0.05, 0.28], [-0.2, 0.3], [-0.35, 0.44], [-0.6, 0.42], [-0.75, 0.36], [-0.95, 0.55], [-1.06, 0.62]]));
      hair.push(circle(32 + hw * 0.72, top + H * 0.08, H * 0.07, P.accent));
      break;
    case 'bun':
      hair.push(fringe([[0.9, 0.45], [0.7, 0.2], [0.4, 0.25], [0.1, 0.18], [-0.2, 0.22], [-0.5, 0.2], [-0.75, 0.26], [-0.95, 0.4], [-1.02, 0.55], [-1.06, 0.62]]));
      break;
    case 'crew':
      hair.push(fringe([[1.0, 0.36], [0.72, 0.2], [0.3, 0.17], [0, 0.17], [-0.3, 0.17], [-0.72, 0.2], [-1.0, 0.36], [-1.06, 0.62]]));
      break;
    case 'bowl':
      hair.push(path(`M${at(-1.13, 0.68)} Q${at(-1.3, -0.14)} ${at(0, -0.15)} Q${at(1.3, -0.14)} ${at(1.13, 0.68)} L${at(0.9, 0.68)} L${at(0.88, 0.4)} L${at(-0.88, 0.4)} L${at(-0.9, 0.68)} Z`, P.hair));
      hair.push(`<path d="M${at(-0.82, 0.38)} L${at(0.82, 0.38)}" stroke="${dark(P.hair, 0.2)}" stroke-width="${n(H * 0.025)}"/>`);
      break;
    case 'permed': {
      hair.push(fringe([[0.95, 0.42], [0.7, 0.3], [0.3, 0.26], [0, 0.26], [-0.3, 0.26], [-0.7, 0.3], [-0.95, 0.42], [-1.06, 0.62]]));
      const cy = top + H * 0.45;
      for (let i = 0; i <= 8; i++) {
        const a = Math.PI * (1.0 + (i / 8) * 1.0);
        hair.push(circle(32 + Math.cos(a) * hw * 1.02, cy + Math.sin(a) * H * 0.5, H * 0.15, i % 2 ? P.hair : light(P.hair, 0.06)));
      }
      for (const u of [-0.55, -0.18, 0.18, 0.55]) hair.push(circle(32 + u * hw, top + H * 0.27, H * 0.12, P.hair));
      break;
    }
    case 'tied':
      hair.push(fringe([[0.98, 0.45], [0.8, 0.22], [0.35, 0.16], [0, 0.16], [-0.35, 0.16], [-0.8, 0.22], [-0.98, 0.45], [-1.06, 0.62]]));
      hair.push(`<path d="M${at(-0.6, 0.2)} Q${at(0, 0.08)} ${at(0.7, 0.24)} M${at(-0.3, 0.3)} Q${at(0.2, 0.14)} ${at(0.85, 0.36)}" stroke="${dark(P.hair, 0.2)}" stroke-width="${n(H * 0.02)}" fill="none" opacity="0.8"/>`);
      break;
    case 'bangs':
      hair.push(fringe([[0.95, 0.45], [0.8, 0.45], [0.5, 0.45], [0.2, 0.45], [0, 0.45], [-0.25, 0.45], [-0.5, 0.45], [-0.8, 0.45], [-0.98, 0.5], [-1.06, 0.62]]));
      // The side pieces leave the head higher up, along its curve, so no corner shows where they start.
      for (const s of [-1, 1]) hair.push(path(`M${at(s * 1.0, 0.24)} Q${at(s * 1.22, 0.9)} ${at(s * 1.05, 1.75)} L${at(s * 0.86, 1.7)} Q${at(s * 0.86, 1.0)} ${at(s * 0.86, 0.5)} L${at(s * 0.9, 0.3)} Z`, P.hair));
      break;
    case 'braid': {
      hair.push(fringe([[0.95, 0.5], [0.75, 0.28], [0.4, 0.38], [0.15, 0.3], [-0.2, 0.32], [-0.55, 0.36], [-0.8, 0.4], [-0.98, 0.5], [-1.0, 0.56], [-1.06, 0.62]]));
      // A single braid over the shoulder.
      const x0 = 32 + hw * 0.92;
      const y0 = top + H * 0.85;
      const len = shoulderY + 9 - y0;
      for (let i = 0; i < 6; i++) {
        const y = y0 + (i / 5) * len;
        const x = x0 + Math.sin(i * 0.5) * 0.4 + (i / 5) * 0.8;
        hair.push(`<ellipse cx="${n(x + (i % 2 ? 0.5 : -0.5))}" cy="${n(y)}" rx="${n(H * 0.1)}" ry="${n(H * 0.08)}" fill="${i % 2 ? light(P.hair, 0.1) : P.hair}"/>`);
      }
      hair.push(circle(x0 + 0.8, y0 + len + H * 0.08, H * 0.05, P.accent));
      hair.push(path(`M${n(x0 + 0.8 - H * 0.07)} ${n(y0 + len + H * 0.1)} L${n(x0 + 0.8 + H * 0.07)} ${n(y0 + len + H * 0.1)} L${n(x0 + 0.8)} ${n(y0 + len + H * 0.3)} Z`, P.hair));
      break;
    }
    // ---- newer styles (front) ----
    case 'longM': {
      hair.push(fringe([[0.85, 0.14], [0.02, 0.1], [-0.85, 0.14], [-1.06, 0.62]]));
      for (const s of [-1, 1]) hair.push(lock(32 + s * hw * 1.02, top + H * 0.35, shoulderY + 4.5, 2.2, 1.6, { bend: s * 1.4, tip: 0.7 }));
      hair.push(strand(`M${at(0.02, 0.1)} Q${at(0.5, 0.0)} ${at(0.95, 0.4)} M${at(0.02, 0.1)} Q${at(-0.5, 0.0)} ${at(-0.95, 0.4)} M${at(0.3, -0.05)} Q${at(0.8, 0.05)} ${at(1.05, 0.7)}`));
      hair.push(shine(`M${at(-0.7, 0.05)} Q${at(-0.4, -0.06)} ${at(-0.15, -0.05)}`));
      break;
    }
    case 'topknot': {
      hair.push(fringe([[0.98, 0.42], [0.8, 0.16], [0.35, 0.1], [0, 0.1], [-0.35, 0.1], [-0.8, 0.16], [-0.98, 0.42], [-1.06, 0.62]]));
      for (const u of [-0.7, -0.35, 0.35, 0.7]) hair.push(strand(`M${at(u, 0.2)} Q${at(u * 0.6, -0.02)} ${at(u * 0.15, -0.08)}`));
      const [kx, ky] = pa(0, -0.01);
      hair.push(`<rect x="${n(kx - H * 0.12)}" y="${n(ky - H * 0.04)}" width="${n(H * 0.24)}" height="${n(H * 0.07)}" rx="${n(H * 0.02)}" fill="${P.accent}"/>`);
      hair.push(strand(`M${at(-0.15, -0.3)} Q${at(0.05, -0.38)} ${at(0.18, -0.24)}`, 0.02));
      break;
    }
    case 'buzz':
      hair.push(fringe([[1.0, 0.36], [0.72, 0.2], [0.3, 0.17], [0, 0.17], [-0.3, 0.17], [-0.72, 0.2], [-1.0, 0.36], [-1.06, 0.62]], mix(P.hair, P.skin, 0.38)));
      break;
    case 'sidePart':
      // An even cap parted on the left: the hairline dips to a notch at the part, and the hair is combed
      // away from it, the bigger side sweeping across the forehead to the right.
      hair.push(fringe([[1.02, 0.34], [0.8, 0.22], [0.3, 0.24], [-0.32, 0.16], [-0.4, 0.22], [-0.48, 0.16], [-0.8, 0.24], [-1.0, 0.38], [-1.06, 0.62]]));
      hair.push(`<path d="M${at(-0.4, 0.2)} Q${at(-0.39, 0.08)} ${at(-0.35, -0.02)}" stroke="${mix(P.hair, P.skin, 0.5)}" stroke-width="${n(H * 0.036)}" fill="none" stroke-linecap="round"/>`);
      hair.push(strand(`M${at(-0.32, 0.0)} Q${at(0.2, -0.04)} ${at(0.92, 0.22)} M${at(-0.34, 0.12)} Q${at(0.2, 0.1)} ${at(0.8, 0.26)}`));
      hair.push(strand(`M${at(-0.46, 0.02)} Q${at(-0.75, 0.06)} ${at(-0.95, 0.3)}`));
      hair.push(shine(`M${at(-0.2, -0.06)} Q${at(0.2, -0.1)} ${at(0.6, -0.04)}`));
      break;
    case 'shaggy': {
      let d = `M${at(-1.12, 0.95)} L${at(-1.15, 0.4)} Q${at(-1.2, -0.12)} ${at(0, -0.14)} Q${at(1.2, -0.12)} ${at(1.15, 0.4)} L${at(1.12, 0.95)}`;
      for (const [u, v] of [[0.95, 0.72], [0.9, 0.9], [0.82, 0.48], [0.62, 0.52], [0.5, 0.32], [0.32, 0.5], [0.15, 0.3], [-0.05, 0.48], [-0.2, 0.28], [-0.38, 0.5], [-0.52, 0.32], [-0.68, 0.5], [-0.84, 0.46], [-0.9, 0.9], [-0.96, 0.72]]) d += ` L${at(u, v)}`;
      hair.push(path(`${d} Z`, P.hair));
      hair.push(strand(`M${at(-0.2, -0.05)} L${at(-0.25, 0.25)} M${at(0.3, -0.06)} L${at(0.35, 0.3)} M${at(0.8, 0.1)} L${at(0.9, 0.55)} M${at(-0.8, 0.1)} L${at(-0.92, 0.55)}`));
      hair.push(shine(`M${at(-0.6, 0.0)} Q${at(-0.3, -0.1)} ${at(0.0, -0.1)}`));
      break;
    }
    case 'straight':
      hair.push(fringe([[0.85, 0.14], [0.02, 0.1], [-0.85, 0.14], [-1.06, 0.62]]));
      hair.push(lock(32 - hw * 1.0, top + H * 0.35, top + H * 1.15, 2.2, 1.8, { bend: -0.6 }));
      hair.push(lock(32 + hw * 1.02, top + H * 0.35, hipY - 2, 2.4, 2.2, { bend: 1.6, tip: 0.8 }));
      hair.push(strand(`M${at(0.02, 0.1)} Q${at(0.5, 0.02)} ${at(0.95, 0.4)} M${at(0.02, 0.1)} Q${at(-0.5, 0.02)} ${at(-0.95, 0.4)}`));
      hair.push(shine(`M${at(-0.7, 0.06)} Q${at(-0.4, -0.06)} ${at(-0.12, -0.05)}`));
      break;
    case 'wavy':
      hair.push(fringe([[1.0, 0.2], [0.45, 0.08], [0.1, 0.35], [-0.55, 0.42], [-0.95, 0.45], [-1.06, 0.75]]));
      for (const s of [-1, 1]) hair.push(lock(32 + s * hw * 1.02, top + H * 0.4, shoulderY + 9, 2.4, 1.8, { amp: 0.8, waves: 1.8, bend: s * 0.8, phase: s > 0 ? 0 : Math.PI }));
      hair.push(strand(`M${at(0.45, 0.08)} Q${at(0.0, 0.15)} ${at(-0.5, 0.36)} M${at(0.4, -0.02)} Q${at(-0.2, 0.0)} ${at(-0.85, 0.35)}`));
      hair.push(shine(`M${at(-0.4, -0.02)} Q${at(0.0, -0.1)} ${at(0.35, -0.06)}`));
      break;
    case 'pixie':
      hair.push(path(`M${at(-1.02, 0.6)} Q${at(-1.16, -0.08)} ${at(0, -0.1)} Q${at(1.16, -0.08)} ${at(1.04, 0.58)} L${at(0.95, 0.4)} Q${at(0.85, 0.22)} ${at(0.35, 0.2)} Q${at(-0.2, 0.26)} ${at(-0.6, 0.5)} Q${at(-0.85, 0.5)} ${at(-1.02, 0.6)} Z`, P.hair));
      for (const s of [-1, 1]) hair.push(path(`M${at(s * 1.04, 0.42)} L${at(s * 1.0, 0.78)} L${at(s * 0.9, 0.48)} Z`, P.hair));
      hair.push(strand(`M${at(0.7, 0.04)} Q${at(0.1, 0.08)} ${at(-0.5, 0.44)}`, 0.016, 0.5));
      hair.push(shine(`M${at(-0.5, 0.02)} Q${at(-0.1, -0.08)} ${at(0.35, -0.06)}`));
      break;
    case 'twinTails':
      hair.push(fringe([[0.95, 0.5], [0.75, 0.38], [0.5, 0.44], [0.25, 0.36], [0, 0.44], [-0.25, 0.36], [-0.5, 0.44], [-0.75, 0.38], [-0.95, 0.5], [-1.06, 0.62]]));
      for (const s of [-1, 1]) {
        hair.push(lock(32 + s * (hw * 1.12), top + H * 0.3, shoulderY + 11, 1.8, 3.2, { bend: s * 3.2, amp: 0.4, waves: 1, tip: 0.55 }));
        hair.push(strand(`M${n(32 + s * hw * 1.12)} ${n(top + H * 0.4)} Q${n(32 + s * (hw * 1.12 + 2))} ${n(shoulderY + 2)} ${n(32 + s * (hw * 1.12 + 3))} ${n(shoulderY + 8)}`));
        tie(hair, ...pa(s * 1.08, 0.3));
      }
      break;
    case 'halfUp':
      hair.push(fringe([[1.0, 0.3], [0.5, 0.12], [0.0, 0.3], [-0.5, 0.38], [-0.95, 0.42], [-1.06, 0.62]]));
      for (const s of [-1, 1]) hair.push(lock(32 + s * hw * 1.02, top + H * 0.42, shoulderY + 7, 2.2, 1.7, { bend: s * 1.0, amp: 0.3, waves: 1.2 }));
      hair.push(strand(`M${at(0.9, 0.3)} Q${at(0.4, -0.02)} ${at(0.0, -0.08)} M${at(-0.9, 0.3)} Q${at(-0.4, -0.02)} ${at(0.0, -0.08)}`));
      tie(hair, ...pa(0, -0.06), H * 0.05);
      break;
    case 'curtain':
      hair.push(fringe([[0.98, 0.62], [0.72, 0.52], [0.3, 0.46], [0.04, 0.12], [-0.3, 0.46], [-0.72, 0.52], [-0.98, 0.62], [-1.06, 0.62]]));
      for (const s of [-1, 1]) hair.push(lock(32 + s * hw * 1.0, top + H * 0.45, shoulderY + 5, 2.4, 1.6, { bend: s * 2.2, tip: 0.6 }));
      hair.push(strand(`M${at(0.04, 0.12)} Q${at(0.35, 0.3)} ${at(0.75, 0.5)} M${at(0.04, 0.12)} Q${at(-0.35, 0.3)} ${at(-0.75, 0.5)}`));
      hair.push(shine(`M${at(-0.7, 0.05)} Q${at(-0.4, -0.06)} ${at(-0.1, -0.06)}`));
      break;
    case 'lob':
      hair.push(fringe([[1.0, 0.22], [0.45, 0.08], [0.05, 0.3], [-0.55, 0.36], [-0.95, 0.42], [-1.06, 0.66]]));
      for (const s of [-1, 1]) hair.push(lock(32 + s * hw * 1.03, top + H * 0.4, shoulderY + 2.5, 2.4, 2.2, { amp: 0.6, waves: 1.3, bend: s * 1.0, tip: 0.8, phase: s > 0 ? 0 : Math.PI }));
      hair.push(strand(`M${at(0.45, 0.08)} Q${at(0.0, 0.12)} ${at(-0.6, 0.32)} M${at(0.45, 0.08)} Q${at(0.8, 0.12)} ${at(0.98, 0.42)}`));
      hair.push(shine(`M${at(-0.4, -0.02)} Q${at(0.0, -0.1)} ${at(0.35, -0.06)}`));
      break;
    case 'sideShave':
      hair.push(fringe([[1.0, 0.4], [0.8, 0.25], [0.3, 0.2], [0, 0.2], [-0.3, 0.2], [-0.8, 0.25], [-1.0, 0.4], [-1.06, 0.62]], shaved()));
      hair.push(path(`M${at(-1.08, 0.62)} Q${at(-1.22, -0.12)} ${at(0, -0.16)} Q${at(0.78, -0.14)} ${at(0.9, 0.1)} Q${at(0.6, 0.12)} ${at(0.3, 0.24)} Q${at(-0.25, 0.38)} ${at(-0.6, 0.55)} Q${at(-0.85, 0.62)} ${at(-1.08, 0.62)} Z`, P.hair));
      hair.push(lock(32 - hw * 1.0, top + H * 0.5, hipY - 4, 2.6, 1.3, { bend: -2.4, amp: 0.7, waves: 1.4, tip: 0.55 }));
      hair.push(strand(`M${at(0.75, 0.0)} Q${at(0.1, 0.05)} ${at(-0.55, 0.48)} M${at(0.4, -0.12)} Q${at(-0.3, -0.05)} ${at(-0.95, 0.5)}`));
      hair.push(shine(`M${at(-0.5, -0.04)} Q${at(-0.1, -0.16)} ${at(0.35, -0.12)}`));
      break;
    case 'crown3': {
      hair.push(fringe([[0.85, 0.14], [0.02, 0.1], [-0.85, 0.14], [-1.06, 0.62]]));
      // Each braid runs back over the temple and opens into the loose waves behind the ear: the wave starts
      // tucked under the braid's last link, so the two join with no step.
      for (const s of [-1, 1]) hair.push(lock(32 + s * hw * 1.0, top + H * 0.64, shoulderY + 7, 2.2, 1.7, { amp: 0.6, waves: 1.6, bend: s * 1.0, phase: s > 0 ? 0 : Math.PI }));
      for (const s of [-1, 1]) braid(hair, pa(s * 0.25, 0.1), pa(s * 0.98, 0.1), pa(s * 1.0, 0.72), 8, H * 0.085);
      break;
    }
    case 'bob3':
      // On the right, the hair comes down past the temple to meet the side piece with no gap.
      hair.push(fringe([[0.92, 0.56], [0.87, 0.44], [0.84, 0.14], [0.4, 0.08], [0.0, 0.32], [-0.6, 0.44], [-0.95, 0.46], [-1.06, 0.62]]));
      for (const s of [-1, 1]) hair.push(path(`M${at(s * 1.0, 0.22)} Q${at(s * 1.24, 0.6)} ${at(s * 1.06, 1.0)} L${at(s * 0.84, 0.92)} Q${at(s * 0.88, 0.7)} ${at(s * 0.86, 0.48)} L${at(s * 0.9, 0.26)} Z`, P.hair));
      hair.push(strand(`M${at(0.4, 0.08)} Q${at(-0.1, 0.12)} ${at(-0.7, 0.42)}`));
      hair.push(shine(`M${at(-0.4, -0.02)} Q${at(0.0, -0.1)} ${at(0.35, -0.06)}`));
      break;
    case 'bob':
      hair.push(fringe([[0.95, 0.5], [0.8, 0.42], [0.5, 0.42], [0.2, 0.42], [0, 0.42], [-0.25, 0.42], [-0.5, 0.42], [-0.8, 0.42], [-0.98, 0.5], [-1.06, 0.62]]));
      hair.push(path(`M${at(-1.08, 0.5)} Q${at(-1.2, 0.9)} ${at(-1.12, 1.1)} L${at(-0.86, 1.08)} Q${at(-0.86, 0.8)} ${at(-0.86, 0.5)} Z M${at(1.08, 0.5)} Q${at(1.2, 0.9)} ${at(1.12, 1.1)} L${at(0.86, 1.08)} Q${at(0.86, 0.8)} ${at(0.86, 0.5)} Z`, P.hair));
      break;
  }
  if (model.hairStyle === 'hood') {
    hair.push(fringe([[0.7, 0.3], [0.4, 0.34], [0, 0.3], [-0.4, 0.34], [-0.7, 0.3], [-1.06, 0.62]]));
    hair.push(path(`M${at(-1.32, 1.2)} Q${at(-1.5, -0.36)} ${at(0, -0.32)} Q${at(1.5, -0.36)} ${at(1.32, 1.2)} L${at(1.0, 1.12)} Q${at(1.08, 0.12)} ${at(0, 0.14)} Q${at(-1.08, 0.12)} ${at(-1.0, 1.12)} Z`, P.hood));
  }
  if (model.headscarf) {
    hair.push(path(`M${at(-1.1, 0.5)} Q${at(-1.22, -0.14)} ${at(0, -0.14)} Q${at(1.22, -0.14)} ${at(1.1, 0.5)} Q${at(0.6, 0.26)} ${at(0, 0.3)} Q${at(-0.6, 0.26)} ${at(-1.1, 0.5)} Z`, P.headscarf));
    hair.push(path(`M${at(1.0, 0.25)} L${at(1.55, 0.45)} L${at(1.35, 0.7)} Z M${at(1.0, 0.3)} L${at(1.45, 0.85)} L${at(1.2, 0.95)} Z`, dark(P.headscarf, 0.1)));
    hair.push(circle(32 + hw * 1.0, top + H * 0.3, H * 0.08, dark(P.headscarf, 0.15)));
  }
  if (model.mask) {
    hair.push(path(`M${at(-1.02, 0.66)} Q${at(0, 0.74)} ${at(1.02, 0.66)} L${at(0.82, 0.98)} Q${at(0, 1.2)} ${at(-0.82, 0.98)} Z`, P.mask));
    hair.push(`<path d="M${at(-0.5, 0.86)} Q${at(0, 0.95)} ${at(0.5, 0.86)} M${at(-0.3, 1.0)} Q${at(0, 1.06)} ${at(0.3, 1.0)}" stroke="${dark(P.mask, 0.3)}" stroke-width="${n(H * 0.02)}" fill="none"/>`);
  }
  if (model.facial === 'short') {
    // A short, neat beard along the jaw, joined to a moustache.
    hair.push(path(`M${at(-0.98, 0.7)} Q${at(-0.95, 1.0)} ${at(0, 1.1)} Q${at(0.95, 1.0)} ${at(0.98, 0.7)} L${at(0.86, 0.72)} Q${at(0.75, 0.95)} ${at(0.32, 0.95)} Q${at(0, 0.92)} ${at(-0.32, 0.95)} Q${at(-0.75, 0.95)} ${at(-0.86, 0.72)} Z`, P.hair));
    hair.push(path(`M${at(-0.4, 0.88)} Q${at(-0.3, 0.78)} ${at(0, 0.8)} Q${at(0.3, 0.78)} ${at(0.4, 0.88)} Q${at(0, 0.83)} ${at(-0.4, 0.88)} Z`, P.hair));
  }
  if (model.beard) {
    hair.push(path(`M${at(-0.98, 0.68)} Q${at(-1.0, 1.08)} ${at(0, 1.25)} Q${at(1.0, 1.08)} ${at(0.98, 0.68)} Q${at(0.75, 0.88)} ${at(0.3, 0.84)} Q${at(0, 0.79)} ${at(-0.3, 0.84)} Q${at(-0.75, 0.88)} ${at(-0.98, 0.68)} Z`, P.hair));
    hair.push(`<path d="M${at(-0.17, 0.93)} Q${at(0, 0.97)} ${at(0.17, 0.93)}" stroke="${dark(P.skin, 0.45)}" stroke-width="${n(H * 0.03)}" fill="none" stroke-linecap="round"/>`);
  }
  if (model.horns) {
    // Small horns curving back from the brow (kobolds).
    for (const s of [-1, 1]) hair.push(path(`M${at(s * 0.38, 0.12)} Q${at(s * 0.62, -0.24)} ${at(s * 0.98, -0.42)} Q${at(s * 0.72, -0.1)} ${at(s * 0.72, 0.2)} Z`, P.horn));
  }
  if (model.circlet) {
    // A band of old gold across the brow with a dull gem (wights).
    hair.push(`<path d="M${at(-1.0, 0.36)} Q${at(0, 0.26)} ${at(1.0, 0.36)}" stroke="${P.circlet}" stroke-width="${n(H * 0.07)}" fill="none"/>`);
    hair.push(circle(32, top + H * 0.3, H * 0.055, paint('#5a8a9a')));
  }
  if (model.helm) {
    // A closed great helm over the whole head: a T-shaped visor slit, a ridge, and swept-back horns (death knights).
    for (const s of [-1, 1]) hair.push(path(`M${at(s * 0.7, 0.05)} Q${at(s * 1.25, -0.2)} ${at(s * 1.45, -0.62)} Q${at(s * 1.1, -0.1)} ${at(s * 0.95, 0.28)} Z`, paint('#3a3438')));
    hair.push(path(`M${at(-1.1, 1.0)} L${at(-1.12, 0.35)} Q${at(-1.12, -0.2)} ${at(0, -0.22)} Q${at(1.12, -0.2)} ${at(1.12, 0.35)} L${at(1.1, 1.0)} Q${at(0, 1.14)} ${at(-1.1, 1.0)} Z`, P.helm));
    hair.push(`<path d="M${at(0, -0.2)} L${at(0, 0.42)}" stroke="${light(P.helm, 0.25)}" stroke-width="${n(H * 0.06)}" stroke-linecap="round"/>`);
    hair.push(`<path d="M${at(-0.78, 0.56)} L${at(0.78, 0.56)} M${at(0, 0.56)} L${at(0, 0.92)}" stroke="#121016" stroke-width="${n(H * 0.11)}" stroke-linecap="round"/>`);
    hair.push(`<path d="M${at(-0.75, 0.1)} Q${at(-0.5, -0.1)} ${at(-0.2, -0.12)}" stroke="#ffffff" stroke-width="${n(H * 0.035)}" fill="none" stroke-linecap="round" opacity="0.35"/>`);
    for (const s of [-1, 1]) {
      face.push(`<ellipse cx="${n(32 + s * hw * 0.42)}" cy="${n(top + H * 0.56)}" rx="${n(H * 0.12)}" ry="${n(H * 0.07)}" fill="${P.eyes}" opacity="0.3"/>`);
      face.push(`<ellipse cx="${n(32 + s * hw * 0.42)}" cy="${n(top + H * 0.56)}" rx="${n(H * 0.06)}" ry="${n(H * 0.03)}" fill="${P.eyes}"/>`);
    }
  }
  if (!['bald', 'hood', 'permed', 'mohawk', 'helm'].includes(model.hairStyle) && !model.headscarf) {
    hair.push(`<path d="M${at(-0.55, 0.12)} Q${at(0, -0.02)} ${at(0.5, 0.12)}" stroke="${light(P.hair, 0.4)}" stroke-width="${n(H * 0.04)}" fill="none" stroke-linecap="round" opacity="0.7"/>`);
  }

  // ---- weapon ----
  const [rx, ry] = hands.r;
  const [lx, ly] = hands.l;
  const gripOver = (x, y) => front.push(circle(x, y, handR, P.skin));
  if (weapon === 'mace_shield') {
    // Mace: a wooden haft with a flanged iron head.
    const top_ = ry - 22.5; // a 22.5-long haft
    front.push(limb([[rx + 0.3, ry + 3], [rx - 0.6, top_ + 3]], 1.6, '#5a3a22'));
    front.push(circle(rx - 0.7, top_ + 1.2, 3.1, paint('#7d838c')));
    for (const [dx, dy] of [[-3.4, 0], [3.4, 0], [0, -3.4]]) front.push(path(`M${n(rx - 0.7 + dx * 0.6)} ${n(top_ + 1.2 + dy * 0.6)} l${n(dx * 0.5 - dy * 0.25)} ${n(dy * 0.5 - dx * 0.25)} l${n(dy * 0.5)} ${n(dx * 0.5)} Z`, paint('#9aa2ac')));
    front.push(circle(rx - 1.6, top_ + 0.2, 0.9, '#e8ecf0'));
    gripOver(rx, ry);
  }
  if (weapon === 'sword_shield' || weapon === 'mace_shield') {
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
    if (weapon === 'sword_shield') {
    front.push(path(`M${n(gx + nx * bw)} ${n(gy + ny * bw)} L${n(tx + nx * bw - dx * 3)} ${n(ty + ny * bw - dy * 3)} L${n(tx)} ${n(ty)} L${n(tx - nx * bw - dx * 3)} ${n(ty - ny * bw - dy * 3)} L${n(gx - nx * bw)} ${n(gy - ny * bw)} Z`, '#d6dbe2'));
    front.push(limb([[gx + nx * 0.3, gy + ny * 0.3], [tx + nx * 0.3 - dx * 3, ty + ny * 0.3 - dy * 3]], 0.7, '#ffffff'));
    front.push(limb([[rx - dx * 2.5, ry - dy * 2.5], [gx, gy]], 1.5, '#5a3a22'));
    const guard = model.bandit ? paint('#5a5a5e') : paint('#c9a050');
    front.push(limb([[gx + nx * 4, gy + ny * 4], [gx - nx * 4, gy - ny * 4]], 1.7, guard));
    front.push(circle(rx - dx * 3.4, ry - dy * 3.4, 1.2, guard));
    gripOver(rx, ry);
    }
    if (model.bandit) {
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
  } else if (weapon === 'greatsword') {
    // A long two-handed blade held upright in front of the body.
    const gx = rx + 0.1;
    const gy = ry - 2.6;
    const tipY = top - 4;
    const bw = 2.7;
    front.push(limb([[gx, ry + 4.2], [gx, gy]], 1.9, '#5a3a22'));
    front.push(path(`M${n(gx - bw)} ${n(gy)} L${n(gx - bw)} ${n(tipY + 4)} L${n(gx)} ${n(tipY)} L${n(gx + bw)} ${n(tipY + 4)} L${n(gx + bw)} ${n(gy)} Z`, '#d6dbe2'));
    front.push(limb([[gx - 0.4, gy - 1], [gx - 0.4, tipY + 4]], 0.7, '#ffffff'));
    const guard = model.bandit ? paint('#5a5a5e') : paint('#c9a050');
    front.push(limb([[gx - 5.5, gy], [gx + 5.5, gy]], 2, guard));
    front.push(circle(gx, ry + 4.6, 1.4, guard));
    gripOver(rx, ry);
  } else if (weapon === 'crystal') {
    // A glowing crystal floating over the raised hand.
    const cx = rx - 0.4;
    const cy = ry - 7;
    const hex = model.bandit ? 'H' : '';
    front.push(circle(cx, cy, 8, `url(#glow${hex})`));
    front.push(path(`M${n(cx)} ${n(cy - 6)} L${n(cx + 3.3)} ${n(cy - 0.5)} L${n(cx)} ${n(cy + 4.5)} L${n(cx - 3.3)} ${n(cy - 0.5)} Z`, model.bandit ? paint('#9a6ad0') : paint('#6ab8e8')));
    front.push(path(`M${n(cx)} ${n(cy - 6)} L${n(cx + 3.3)} ${n(cy - 0.5)} L${n(cx)} ${n(cy + 0.4)} Z`, '#ffffff', 'opacity="0.55"'));
    gripOver(rx, ry);
  } else if (weapon === 'dagger' || weapon === 'dagger_crossbow' || weapon === 'twin_daggers') {
    // Short blades held point-up.
    const blade = (hx, hy, s) => {
      const k = 1.8; // dagger size
      // A straight blade centred on the grip, with its highlight running up the middle.
      const tx = hx;
      const ty = hy - 13.5 * k;
      front.push(path(`M${n(hx - 1.4 * k)} ${n(hy - 2.2 * k)} L${n(tx)} ${n(ty)} L${n(hx + 1.4 * k)} ${n(hy - 2.2 * k)} Z`, '#d6dbe2'));
      front.push(limb([[hx + 0.35 * k * s, hy - 3 * k], [hx + 0.1 * k * s, ty + 3 * k]], 0.4 * k, '#ffffff'));
      front.push(limb([[hx - 2.8 * k, hy - 2.2 * k], [hx + 2.8 * k, hy - 2.2 * k]], 1.3 * k, model.bandit ? paint('#5a5a5e') : paint('#c9a050')));
      front.push(limb([[hx, hy - 2 * k], [hx, hy + 2 * k]], 1.3 * k, '#5a3a22'));
      gripOver(hx, hy);
    };
    blade(rx, ry, -1);
    if (weapon === 'twin_daggers') blade(lx, ly, 1);
    const steel = model.bandit ? paint('#6a6a70') : paint('#9aa4b0');
    const stock = dark(wood, 0.08);
    if (weapon === 'dagger') {
      // The hand crossbow hangs from the belt on the left hip, tied by a cord: stock down, prod across.
      const k = 1.25; // crossbow size
      const cx = 32 + hipW * 0.62;
      const top_ = hipY - 1.5;
      const prodY = top_ + 9.5 * k;
      front.push(limb([[cx - 1.6, top_ - 0.6], [cx + 0.2, top_ + 2]], 0.8, dark(P.accent, 0.25)));
      front.push(limb([[cx, top_ + 1], [cx + 0.4, prodY + 1.6 * k]], 2.1 * k, stock));
      front.push(`<path d="M${n(cx - 4.6 * k)} ${n(prodY - 1.6 * k)} Q${n(cx + 0.2)} ${n(prodY + 2.2 * k)} ${n(cx + 5 * k)} ${n(prodY - 1.6 * k)}" fill="none" stroke="${steel}" stroke-width="${n(1.3 * k)}" stroke-linecap="round"/>`);
      front.push(limb([[cx - 4.6 * k, prodY - 1.6 * k], [cx + 0.2, prodY - 3.8 * k], [cx + 5 * k, prodY - 1.6 * k]], 0.5, '#efe6d2'));
      front.push(circle(cx, top_ + 1, 1.1 * k, dark(P.accent, 0.25)));
    } else if (weapon === 'dagger_crossbow') {
      // The hand crossbow out in the left hand, aimed sideways: stock out from the grip, the prod across its tip.
      const tip = lx + 8.5;
      front.push(limb([[lx - 2.5, ly + 0.8], [tip, ly - 0.6]], 2.3, stock));
      front.push(`<path d="M${n(tip - 1.2)} ${n(ly - 6.8)} Q${n(tip + 2.6)} ${n(ly - 0.6)} ${n(tip - 1.2)} ${n(ly + 5.6)}" fill="none" stroke="${steel}" stroke-width="1.4" stroke-linecap="round"/>`);
      front.push(limb([[tip - 1.2, ly - 6.8], [lx + 2.2, ly - 0.2], [tip - 1.2, ly + 5.6]], 0.45, '#efe6d2'));
      front.push(limb([[lx + 2.2, ly - 1.3], [tip + 2.4, ly - 1.8]], 0.7, '#d6dbe2'));
      gripOver(lx, ly);
    }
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
    const hex = model.bandit ? 'H' : '';
    front.push(circle(sx, topY + 2.2, 6, `url(#glow${hex})`));
    front.push(circle(sx, topY + 2.2, 2.6, `url(#orb${hex})`));
    gripOver(rx, ry);
  } else if (weapon === 'bow' || weapon === 'shortbow') {
    // Bow held out in the left hand, string toward the body.
    const bx = lx - 3.2; // the grip (bx + 3.5) sits in the hand
    const half = (weapon === 'shortbow' ? 12 : 17) * 1.25;
    const tY = ly - half;
    const bY = ly + half;
    front.push(`<path d="M${n(bx - 1.5)} ${n(tY)} Q${n(bx + 9)} ${n(ly)} ${n(bx - 1.5)} ${n(bY)}" fill="none" stroke="${dark(wood, 0.05)}" stroke-width="2" stroke-linecap="round"/>`);
    front.push(limb([[bx - 1.5, tY], [bx - 1.5, bY]], 0.6, '#efe6d2'));
    front.push(limb([[bx + 3.5, ly - 2], [bx + 3.7, ly + 2]], 2.4, dark(P.accent, 0.2)));
    gripOver(lx, ly);
  }

  return storybook(64, `${id} (${weapon})`, back[0], `${back.slice(1).join('')}${parts.join('')}${hair.join('')}${front.join('')}`, face.join(''), 0, scale);
}

/**
 * Wrap art in the storybook finish: a faint soft edge, soft light from the top-left,
 * a light paper texture, and the face (eyes etc.) drawn crisp on top.
 */
function storybook(width, label, shadow, body, face, dx = 0, scale = 1) {
  // XML comments can't hold "--": browsers refuse the whole image (an unarmed figure's key is "model-z1--clothes").
  const note = String(label).replace(/-{2,}/g, '-');
  const defs = `
    <radialGradient id="orb" cx="0.35" cy="0.35" r="0.7"><stop offset="0" stop-color="#ffffff"/><stop offset="0.4" stop-color="#a8e0f5"/><stop offset="1" stop-color="#4a8cc8"/></radialGradient>
    <radialGradient id="glow"><stop offset="0" stop-color="#a8e0f5" stop-opacity="0.7"/><stop offset="1" stop-color="#a8e0f5" stop-opacity="0"/></radialGradient>
    <radialGradient id="orbH" cx="0.35" cy="0.35" r="0.7"><stop offset="0" stop-color="#ffffff"/><stop offset="0.4" stop-color="#d0a0f0"/><stop offset="1" stop-color="#6a3a9a"/></radialGradient>
    <radialGradient id="glowH"><stop offset="0" stop-color="#c890f0" stop-opacity="0.7"/><stop offset="1" stop-color="#c890f0" stop-opacity="0"/></radialGradient>
    <filter id="dk" color-interpolation-filters="sRGB"><feComponentTransfer><feFuncR type="linear" slope="0.62"/><feFuncG type="linear" slope="0.6"/><feFuncB type="linear" slope="0.72"/></feComponentTransfer></filter>
    <linearGradient id="lg" x1="0" y1="0" x2="1" y2="0.5"><stop offset="0.35" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity="0.65"/></linearGradient>
    <mask id="mk" maskUnits="userSpaceOnUse" x="0" y="0" width="${width}" height="80"><rect width="${width}" height="80" fill="url(#lg)"/></mask>
    <filter id="tx" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.55" numOctaves="2" seed="4"/><feColorMatrix values="0 0 0 0 0.35  0 0 0 0 0.28  0 0 0 0 0.2  0 0 0 0.55 -0.1"/><feComposite in2="SourceGraphic" operator="in"/></filter>
    <filter id="edge" x="-10%" y="-10%" width="120%" height="120%"><feMorphology in="SourceAlpha" operator="dilate" radius="0.45"/><feColorMatrix values="0 0 0 0 0.16  0 0 0 0 0.12  0 0 0 0 0.1  0 0 0 0.45 0"/></filter>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${width} 80" width="${n(width * scale)}" height="${n(80 * scale)}">
<!-- ${note}: generated by tools/generate-art.mjs -->
<defs>${defs}</defs>
${shadow}
<use href="#fig" xlink:href="#fig" filter="url(#edge)"/>
<g id="fig"><g transform="translate(${dx} 0)">${body}</g></g>
<use href="#fig" xlink:href="#fig" mask="url(#mk)" filter="url(#dk)" opacity="0.7"/>
<use href="#fig" xlink:href="#fig" filter="url(#tx)" opacity="0.3"/>
<g transform="translate(${dx} 0)">${face}</g>
</svg>
`;
}

// ---- monsters (96x80, facing right, feet at y = 76) -------------------------------------------
export function monsterSvg(kind, color) {
  const c = paint(color);
  const lt = light(c, 0.35);
  const dk = dark(c, 0.25);
  const path = (d, fill, extra = '') => `<path d="${d.replace(/\s+/g, ' ').trim()}" fill="${fill}" ${extra}/>`;
  const limb = (pts, w, col) => `<path d="M${pts.map((p) => `${n(p[0])} ${n(p[1])}`).join(' L')}" fill="none" stroke="${col}" stroke-width="${n(w)}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const circle = (x, y, r, fill, extra = '') => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${fill}" ${extra}/>`;
  const pink = paint('#e8a0a0');
  const body = [];
  const face = [];
  let shadow = '<ellipse cx="48" cy="76.2" rx="24" ry="3" fill="#2a2018" opacity="0.25"/>';
  if (kind === 'rat') {
    // Round, chubby body with a big head and big ears.
    body.push(`<path d="M30 70 Q16 75 13.5 65 Q12.5 58.5 18 57.5" fill="none" stroke="${dark(pink, 0.08)}" stroke-width="2.3" stroke-linecap="round"/>`);
    body.push(`<ellipse cx="44" cy="64" rx="18.5" ry="12" fill="${c}"/>`);
    body.push(`<ellipse cx="46" cy="70" rx="12.5" ry="5" fill="${lt}"/>`);
    body.push(circle(58, 44.5, 6, dark(c, 0.12)) + circle(58.3, 45, 3.6, dark(pink, 0.12)));
    body.push(circle(64, 56, 11.5, c));
    body.push(`<ellipse cx="74" cy="60" rx="6.5" ry="5" fill="${c}"/>`);
    body.push(`<ellipse cx="73" cy="61.5" rx="5.5" ry="3.6" fill="${lt}"/>`);
    body.push(circle(67.5, 45, 6.6, c) + circle(67.8, 45.6, 4.2, pink));
    body.push(`<ellipse cx="36" cy="75.4" rx="3.6" ry="1.7" fill="${pink}"/><ellipse cx="51" cy="75.6" rx="3.4" ry="1.6" fill="${pink}"/><ellipse cx="63" cy="75.6" rx="3" ry="1.5" fill="${pink}"/>`);
    body.push(`<path d="M76 61.5 L85 59.5 M76.5 63 L85 64.5" stroke="${paint('#eae2da')}" stroke-width="0.5" stroke-linecap="round"/>`);
    face.push(circle(80.2, 59.2, 1.9, dark(pink, 0.12)));
    face.push(circle(69, 53.8, 2.3, '#1e1618') + circle(68.3, 53, 0.8, '#ffffff'));
    face.push(`<ellipse cx="70" cy="60.4" rx="2.6" ry="1.3" fill="#ff8fa3" opacity="0.4"/>`);
    face.push(`<path d="M76.5 64.2 Q78 65.4 79.5 64.2" stroke="#3a2a2a" stroke-width="0.6" fill="none" stroke-linecap="round"/>`);
  } else if (kind === 'slime') {
    // A gumdrop: soft rounded top, sitting flat on the ground (no rim at the bottom).
    shadow = '<ellipse cx="48" cy="76.2" rx="25" ry="2.6" fill="#2a2018" opacity="0.25"/>';
    body.push(path('M27 76 C18 76 18.5 64 23.5 55 C29 45 39.5 34.5 48 34 C56.5 34.5 67 45 72.5 55 C77.5 64 78 76 69 76 Z', c, 'opacity="0.95"'));
    body.push(`<ellipse cx="48" cy="63" rx="17" ry="10" fill="${lt}" opacity="0.3"/>`);
    body.push(`<ellipse cx="37" cy="47.5" rx="6" ry="3" fill="#ffffff" opacity="0.55" transform="rotate(-38 37 47.5)"/>`);
    body.push(circle(31.5, 54, 1.3, '#ffffff', 'opacity="0.6"'));
    body.push(circle(62, 67, 2, lt, 'opacity="0.7"') + circle(57, 71, 1.2, lt, 'opacity="0.7"') + circle(66, 59, 1, lt, 'opacity="0.7"'));
    face.push(`<ellipse cx="41" cy="60" rx="2.5" ry="3.4" fill="#1e2a1e"/><ellipse cx="55" cy="60" rx="2.5" ry="3.4" fill="#1e2a1e"/>`);
    face.push(circle(40.2, 58.9, 0.9, '#ffffff') + circle(54.2, 58.9, 0.9, '#ffffff'));
    face.push(`<path d="M45 66.5 Q48 68.8 51 66.5" stroke="#1e2a1e" stroke-width="1.1" fill="none" stroke-linecap="round"/>`);
    face.push(`<ellipse cx="36.5" cy="65" rx="2.8" ry="1.3" fill="#ff8fa3" opacity="0.35"/><ellipse cx="59.5" cy="65" rx="2.8" ry="1.3" fill="#ff8fa3" opacity="0.35"/>`);
  } else if (kind === 'wolf' || kind === 'dog' || kind === 'worg' || kind === 'hellhound') {
    // Sturdy and rounded: big head, short legs, fluffy upturned tail. A dog has floppy ears; a worg a spiky mane, red
    // eyes and bared fangs; a hellhound burns along its back and tail, with ember eyes and fangs.
    const fur = c;
    const fierce = kind === 'worg' || kind === 'hellhound';
    if (kind === 'hellhound') {
      body.push(path('M27 50 Q26 40 31 44 Q31 33 37 41 Q39 29 44 39 Q48 28 51 39 Q55 31 57 42 Q61 37 61 47 Z', paint('#e8642a'), 'opacity="0.9"'));
      body.push(path('M32 49 Q32 43 35 45 Q36 38 40 43 Q43 35 46 42 Q49 37 51 44 Q54 41 55 48 Z', paint('#ffc040'), 'opacity="0.9"'));
      body.push(path('M15 39 Q9 33 13 25 Q14.5 31 17.5 32 Q17.5 25 22.5 21 Q20.5 29 23.5 36 Z', paint('#e8642a'), 'opacity="0.9"'));
      body.push(path('M16.5 37.5 Q14 33 16 29.5 Q17 33 19 33.4 Q19.4 29 21.6 27 Q20.6 32 22 36 Z', paint('#ffc040'), 'opacity="0.9"'));
    }
    body.push(path('M29 53 Q15 51 14 38 Q19 41 21 39 Q22 45 31 48 Z', fur));
    body.push(path('M14.2 38.5 Q18 41 21 39 Q19 35.5 15.5 35 Z', lt));
    body.push(limb([[34, 62], [34, 74.5]], 5.4, dk) + limb([[55, 62], [55.5, 74.5]], 5.4, dk));
    body.push(`<ellipse cx="45" cy="56" rx="20" ry="11.5" fill="${fur}"/>`);
    body.push(`<ellipse cx="45" cy="63" rx="13" ry="4" fill="${lt}"/>`);
    body.push(limb([[39, 62], [38.5, 74.5]], 5.8, fur) + limb([[60, 61], [61, 74.5]], 5.8, fur));
    body.push(`<ellipse cx="38.5" cy="75.2" rx="3.6" ry="1.6" fill="${lt}"/><ellipse cx="61.5" cy="75.2" rx="3.6" ry="1.6" fill="${lt}"/>`);
    if (kind === 'worg') body.push(path('M48 50 L47 40 L52.5 44 L52.5 34 L58 39 L59 30 L63.5 35 L66 29 L67 41 L60 50 Z', dark(fur, 0.4)));
    body.push(`<ellipse cx="62" cy="55" rx="7.5" ry="8.5" fill="${lt}"/>`);
    if (kind !== 'dog') {
      body.push(path('M60.5 37 L62 22.5 Q63.5 22 69 32 Z M68 32 L73.5 20.5 Q75 21 76.5 33.5 Z', fur));
      body.push(path('M62.3 33 L63 26 L66.5 32 Z M70.5 31.5 L73.8 25 L74.8 32 Z', paint('#d9b0b0')));
    }
    body.push(circle(68.5, 42, 12, fur));
    if (kind === 'dog') body.push(path('M59.5 32.6 Q52.6 40 56 49 Q61.6 48 64.6 38 Z M67.6 30.4 Q75.2 31.6 76.6 41.6 Q71.6 43.2 67.2 36.6 Z', dk));
    body.push(`<ellipse cx="66" cy="49" rx="7" ry="4" fill="${lt}"/>`);
    body.push(`<ellipse cx="79" cy="46.5" rx="7.5" ry="5.2" fill="${fur}"/>`);
    body.push(`<ellipse cx="79.5" cy="48.5" rx="6.2" ry="3.4" fill="${lt}"/>`);
    face.push(`<ellipse cx="86" cy="45" rx="2" ry="1.6" fill="#1a1416"/>`);
    if (fierce) {
      const glow = kind === 'worg' ? '#ff4a2a' : '#ffb030';
      face.push(`<ellipse cx="73" cy="40.2" rx="3.4" ry="2.4" fill="${glow}" opacity="0.3"/>`);
      face.push(path('M70.8 39.2 L75 40.2 L71 41.4 Z', glow));
      face.push(`<path d="M70 37.6 L75 39" stroke="#1a1416" stroke-width="0.9" stroke-linecap="round"/>`);
      face.push(`<path d="M80 50 Q83 52 86.2 50.2" stroke="#2a1e1e" stroke-width="0.7" fill="none" stroke-linecap="round"/>`);
      face.push(path('M81 50.5 L81.7 52.7 L82.4 50.9 Z M84.2 50.9 L84.8 52.6 L85.4 50.5 Z', '#f4ecd8'));
    } else {
      face.push(circle(73, 40.2, 2.1, '#1a1416') + circle(72.3, 39.4, 0.75, '#ffffff'));
      face.push(`<path d="M81.5 50 Q83 51.2 84.6 50" stroke="#2a1e1e" stroke-width="0.6" fill="none" stroke-linecap="round"/>`);
    }
  } else if (kind === 'spider' || kind === 'broodmother') {
    // A fat abdomen behind a small head, eight bent legs, a cluster of shiny eyes. The broodmother is bloated and
    // marked with a red hourglass, with egg sacs behind her and spiderlings at her feet.
    const brood = kind === 'broodmother';
    const leg = dark(c, 0.3);
    for (const [hx, kx, ky, fx] of [[56, 70, 46, 84], [54, 64, 44, 74], [52, 46, 44, 40], [50, 36, 46, 26]]) {
      body.push(limb([[hx, 60], [kx, ky], [fx, 75]], 2.6, leg));
    }
    if (brood) {
      const egg = paint('#ece4d0');
      for (const [x, y, r] of [[16, 70, 4.6], [23, 72, 4], [11, 74, 3.2], [20, 64.5, 3.6]]) body.push(circle(x, y, r, egg) + path(`M${x - r * 0.6} ${y - r * 0.2} Q${x} ${y + r * 0.4} ${x + r * 0.6} ${y - r * 0.2}`, 'none', `stroke="${dark(egg, 0.15)}" stroke-width="0.6"`));
      body.push(`<ellipse cx="34" cy="52" rx="21" ry="17" fill="${c}"/>`);
      body.push(`<ellipse cx="30" cy="46" rx="10" ry="5.5" fill="${lt}" opacity="0.35"/>`);
      body.push(path('M29.5 44 L38.5 44 L34 51 L38.5 58 L29.5 58 L34 51 Z', paint('#c02a2a')));
    } else {
      body.push(`<ellipse cx="36" cy="55" rx="18" ry="14" fill="${c}"/>`);
      body.push(`<ellipse cx="33" cy="51" rx="9" ry="5" fill="${lt}" opacity="0.35"/>`);
      body.push(path('M30 46 L36 52 L42 46 M30 58 L36 64 L42 58', 'none', `stroke="${paint('#c8b040')}" stroke-width="1.6" stroke-linecap="round" opacity="0.8"`));
    }
    for (const [hx, kx, ky, fx] of [[60, 76, 50, 88], [58, 70, 52, 80], [54, 50, 52, 46], [52, 42, 54, 32]]) {
      body.push(limb([[hx, 62], [kx, ky], [fx, 76]], 2.8, dk));
    }
    body.push(`<ellipse cx="61" cy="60" rx="11" ry="9" fill="${dk}"/>`);
    body.push(path('M68 66 L71 71 L69 66 Z M64 67 L65 72 L66 67 Z', paint('#e8e0d0')));
    for (const [x, y, r] of [[66, 56, 2.2], [70, 57.5, 1.9], [63, 58, 1.5], [68, 60, 1.4]]) face.push(circle(x, y, r, '#c02a2a') + circle(x - r * 0.35, y - r * 0.35, r * 0.35, '#ffffff'));
    if (brood) {
      for (const [x, y] of [[76, 74], [91, 73.6], [5, 66]]) {
        body.push(`<path d="M${x - 3.2} ${y + 2} L${x - 1.6} ${y - 0.6} L${x + 1.6} ${y - 0.6} L${x + 3.2} ${y + 2} M${x - 2.6} ${y - 1.6} L${x} ${y} L${x + 2.6} ${y - 1.6}" stroke="${leg}" stroke-width="0.7" fill="none" stroke-linecap="round"/>`);
        body.push(`<ellipse cx="${x}" cy="${y}" rx="2" ry="1.5" fill="${dk}"/>`);
        face.push(circle(x + 1.1, y - 0.4, 0.45, '#c02a2a'));
      }
    }
  } else if (kind === 'bear') {
    // Big and round: heavy body, thick legs, round ears and a long snout.
    body.push(limb([[32, 62], [31, 74]], 8, dk) + limb([[56, 62], [57, 74]], 8, dk));
    body.push(`<ellipse cx="44" cy="54" rx="25" ry="16" fill="${c}"/>`);
    body.push(`<ellipse cx="44" cy="63" rx="16" ry="5" fill="${lt}" opacity="0.6"/>`);
    body.push(limb([[38, 62], [37, 74.5]], 8.6, c) + limb([[62, 60], [63, 74.5]], 8.6, c));
    body.push(`<ellipse cx="36.5" cy="75.2" rx="5" ry="2" fill="${dk}"/><ellipse cx="63.5" cy="75.2" rx="5" ry="2" fill="${dk}"/>`);
    body.push(circle(66, 34, 4.5, c) + circle(66, 34, 2.4, dark(pink, 0.2)));
    body.push(circle(78, 33, 4.5, c) + circle(78, 33, 2.4, dark(pink, 0.2)));
    body.push(circle(72, 44, 12, c));
    body.push(`<ellipse cx="82" cy="49" rx="8" ry="5.6" fill="${lt}"/>`);
    face.push(`<ellipse cx="88.5" cy="47.5" rx="2.6" ry="2" fill="#1a1416"/>`);
    face.push(circle(76, 41, 2, '#1a1416') + circle(75.4, 40.3, 0.7, '#ffffff'));
    face.push(`<path d="M83 52.5 Q85.5 54 88 52.5" stroke="#2a1e1e" stroke-width="0.7" fill="none" stroke-linecap="round"/>`);
  } else if (kind === 'troll') {
    // A hulking, stooped giant with long arms, a big nose and a club.
    const skin = c;
    body.push(limb([[40, 58], [38, 74]], 7, dark(skin, 0.15)) + limb([[54, 58], [56, 74]], 7, dark(skin, 0.15)));
    body.push(`<ellipse cx="37.5" cy="75" rx="5" ry="2" fill="${dk}"/><ellipse cx="56.5" cy="75" rx="5" ry="2" fill="${dk}"/>`);
    body.push(limb([[34, 38], [28, 52], [30, 64]], 6.5, dark(skin, 0.08)) + circle(30, 65, 4, skin));
    body.push(`<ellipse cx="47" cy="44" rx="16" ry="17" fill="${skin}"/>`);
    body.push(`<ellipse cx="49" cy="50" rx="10" ry="9" fill="${lt}" opacity="0.4"/>`);
    body.push(path('M33 52 L61 52 L58 63 Q47 66 36 63 Z', paint('#6a4a30')));
    body.push(path('M36 63 L39 68 L42 63 L46 68 L50 63 L54 68 L58 63', 'none', `stroke="${paint('#4a3220')}" stroke-width="1.2"`));
    // Club over the shoulder.
    body.push(path('M66 56 L76 22 Q80 16 84 22 L72 58 Z', paint('#7a5232')));
    body.push(circle(78, 24, 1.3, paint('#4a3220')) + circle(81, 30, 1.1, paint('#4a3220')));
    body.push(limb([[58, 36], [66, 48], [69, 56]], 6.5, skin) + circle(69, 56, 4.2, skin));
    body.push(path('M42 22 L36 16 L44 19 Z M58 22 L64 15 L57 19 Z', dark(skin, 0.1)));
    body.push(circle(50, 25, 10, skin));
    body.push(`<ellipse cx="56" cy="27.5" rx="4" ry="3" fill="${dark(skin, 0.08)}"/>`);
    face.push(circle(48, 22.5, 1.8, '#1a1416') + circle(54, 22, 1.6, '#1a1416'));
    face.push(`<path d="M45 19.5 L50 20.5 M52 20 L56.5 19" stroke="#1a1416" stroke-width="1" stroke-linecap="round"/>`);
    face.push(path('M47 31 L48.5 28 L50 31 Z M53 31 L54.5 28 L56 31 Z', '#f4ecd8'));
  } else if (kind === 'wraith') {
    // A floating, tattered hooded cloak with glowing eyes and reaching hands.
    shadow = '<ellipse cx="48" cy="76.2" rx="16" ry="2" fill="#2a2018" opacity="0.15"/>';
    body.push(path('M48 10 C62 10 66 26 66 40 C68 52 72 60 70 68 L64 62 L60 70 L55 63 L50 71 L45 63 L40 70 L36 62 L30 68 C28 58 32 50 32 40 C32 26 36 10 48 10 Z', c, 'opacity="0.92"'));
    body.push(path('M48 12 C58 12 62 24 62 34 L34 34 C34 24 38 12 48 12 Z', dk));
    body.push(`<ellipse cx="48" cy="30" rx="10" ry="11" fill="#14121c"/>`);
    body.push(path('M62 38 Q74 40 80 46', 'none', `stroke="${c}" stroke-width="5" stroke-linecap="round" opacity="0.9"`));
    body.push(path('M80 46 L86 44 M80 46 L86 48 M80 46 L84 51', 'none', `stroke="${lt}" stroke-width="1.4" stroke-linecap="round"`));
    body.push(path('M38 50 Q44 56 50 52 Q56 58 62 54', 'none', `stroke="${lt}" stroke-width="1" opacity="0.5"`));
    face.push(`<ellipse cx="44" cy="29" rx="2.4" ry="1.6" fill="#9ef0ff"/><ellipse cx="52" cy="29" rx="2.4" ry="1.6" fill="#9ef0ff"/>`);
    face.push(`<ellipse cx="44" cy="29" rx="5" ry="3.5" fill="#9ef0ff" opacity="0.25"/><ellipse cx="52" cy="29" rx="5" ry="3.5" fill="#9ef0ff" opacity="0.25"/>`);
  } else if (kind === 'wyvern') {
    // Two-legged dragon: wings raised, long neck, horned head, barbed tail.
    body.push(path('M44 44 L18 8 L30 26 L22 24 L34 36 L28 38 L42 46 Z', dk, 'opacity="0.95"'));
    body.push(path('M30 60 Q12 66 8 54 Q6 48 12 46 L10 52 Q16 58 30 54 Z', c));
    body.push(path('M12 46 L6 42 L13 43 Z', dark(c, 0.3)));
    body.push(limb([[40, 62], [38, 74]], 5.5, dk) + limb([[54, 62], [56, 74]], 5.5, c));
    body.push(`<ellipse cx="37" cy="75" rx="4" ry="1.6" fill="${dark(c, 0.4)}"/><ellipse cx="57" cy="75" rx="4" ry="1.6" fill="${dark(c, 0.4)}"/>`);
    body.push(`<ellipse cx="46" cy="54" rx="17" ry="11" fill="${c}"/>`);
    body.push(`<ellipse cx="48" cy="60" rx="11" ry="4" fill="${paint('#d8c890')}" opacity="0.8"/>`);
    body.push(path('M58 48 Q66 36 70 28 L76 31 Q70 42 62 54 Z', c));
    body.push(path('M48 44 L72 8 L66 28 L76 22 L62 40 L70 40 L52 48 Z', light(dk, 0.1), 'opacity="0.95"'));
    body.push(`<ellipse cx="78" cy="27" rx="9" ry="6" fill="${c}"/>`);
    body.push(`<ellipse cx="86" cy="29" rx="5" ry="3" fill="${c}"/>`);
    body.push(path('M72 22 L68 14 L75 21 Z M76 21 L75 12 L79 20 Z', paint('#e8e0d0')));
    face.push(circle(80, 25, 1.7, '#e8c020') + circle(80, 25, 0.8, '#1a1416'));
    face.push(`<path d="M82 31 L90 30" stroke="#1a1416" stroke-width="0.7" stroke-linecap="round"/>`);
  } else if (kind === 'demon') {
    // Horned, winged and hoofed, with burning eyes.
    const wing = dark(c, 0.45);
    body.push(path('M40 36 L14 14 L20 30 L10 30 L22 42 L14 46 L38 48 Z', wing));
    body.push(path('M56 36 L82 14 L76 30 L86 30 L74 42 L82 46 L58 48 Z', wing));
    body.push(limb([[42, 56], [40, 66], [43, 74]], 6, dk) + limb([[54, 56], [56, 66], [53, 74]], 6, dk));
    body.push(`<ellipse cx="43" cy="75" rx="3.4" ry="1.6" fill="#1a1416"/><ellipse cx="53" cy="75" rx="3.4" ry="1.6" fill="#1a1416"/>`);
    body.push(path('M48 58 Q34 66 30 60 Q32 66 26 64', 'none', `stroke="${dk}" stroke-width="2" stroke-linecap="round"`));
    body.push(path('M26 64 L22 62 L25 67 Z', dk));
    body.push(`<ellipse cx="48" cy="45" rx="12" ry="14" fill="${c}"/>`);
    body.push(`<ellipse cx="48" cy="48" rx="7" ry="7" fill="${lt}" opacity="0.35"/>`);
    body.push(limb([[37, 38], [32, 48], [34, 56]], 4.6, c) + limb([[59, 38], [66, 46], [70, 44]], 4.6, c));
    body.push(path('M34 56 L31 60 M34 56 L34 61 M34 56 L37 60 M70 44 L75 42 M70 44 L75 46 M70 44 L73 49', 'none', `stroke="${paint('#f0e0c0')}" stroke-width="1.1" stroke-linecap="round"`));
    body.push(circle(48, 24, 9, c));
    body.push(path('M41 19 Q34 12 38 4 Q40 12 44 16 Z M55 19 Q62 12 58 4 Q56 12 52 16 Z', paint('#2a2020')));
    face.push(path('M43 22 L47 24 L43 25 Z M53 22 L49 24 L53 25 Z', '#ffd040'));
    face.push(`<ellipse cx="45" cy="23.8" rx="3.5" ry="2" fill="#ffd040" opacity="0.3"/><ellipse cx="51" cy="23.8" rx="3.5" ry="2" fill="#ffd040" opacity="0.3"/>`);
    face.push(`<path d="M44.5 29 Q48 31 51.5 29" stroke="#1a1416" stroke-width="0.9" fill="none" stroke-linecap="round"/>`);
    face.push(path('M45.5 29.3 L46.3 31 L47 29.6 Z M49 29.6 L49.7 31 L50.5 29.3 Z', '#f4ecd8'));
  } else if (kind === 'boar') {
    // Low and barrel-bodied: short legs, a bristly ridge down the back, a flat snout and curved tusks.
    const hoof = dark(c, 0.5);
    body.push(path('M22.5 53 Q17 53 16.5 47.5 Q18.5 49.5 21 49', 'none', `stroke="${dk}" stroke-width="1.8" stroke-linecap="round"`));
    body.push(limb([[31, 62], [30, 74]], 5.2, dk) + limb([[51, 63], [52, 74]], 5.2, dk));
    body.push(`<ellipse cx="30" cy="75" rx="3" ry="1.5" fill="${hoof}"/><ellipse cx="52" cy="75" rx="3" ry="1.5" fill="${hoof}"/>`);
    body.push(path('M23 50 L25 42 L29 47 L31 39 L35 45 L38 37 L42 44 L45 36 L49 43 L52 36 L55 43 L58 38 L60 47 Z', dark(c, 0.35)));
    body.push(`<ellipse cx="41" cy="56" rx="20" ry="12" fill="${c}"/>`);
    body.push(`<ellipse cx="42" cy="64" rx="13" ry="3.6" fill="${lt}" opacity="0.5"/>`);
    body.push(limb([[36, 63], [35, 74.5]], 5.6, c) + limb([[56, 62], [57, 74.5]], 5.6, c));
    body.push(`<ellipse cx="35" cy="75.3" rx="3.2" ry="1.5" fill="${hoof}"/><ellipse cx="57" cy="75.3" rx="3.2" ry="1.5" fill="${hoof}"/>`);
    body.push(path('M55 45 Q63 40 71 45 L81 52 Q85 55 83 60 Q79 64 72 63 L62 62 Q54 58 55 45 Z', c));
    body.push(path('M60 44 L58 35 L66 41 Z', dk) + path('M60.8 42.5 L59.5 37.5 L63.8 41 Z', dark(pink, 0.1)));
    body.push(`<ellipse cx="83" cy="56.5" rx="3" ry="4" fill="${dark(pink, 0.08)}"/>`);
    body.push(path('M74 61 Q79 60 80 54.5 Q81.5 58.5 79.5 61.5 Q77 63.5 74 62.6 Z', '#f4ecd8'));
    face.push(`<ellipse cx="83.6" cy="55" rx="0.7" ry="1" fill="#3a2020"/><ellipse cx="83.6" cy="58.2" rx="0.7" ry="1" fill="#3a2020"/>`);
    face.push(circle(69, 48.5, 1.8, '#1a1416') + circle(68.4, 47.9, 0.6, '#ffffff'));
    face.push(`<path d="M66.5 45.5 L71 46.5" stroke="#1a1416" stroke-width="0.8" stroke-linecap="round"/>`);
  } else if (kind === 'cat') {
    // A big cat: long and low, a long tail with a dark tip, a small round head with round ears.
    body.push(path('M27 54 Q14 58 10 50 Q7 43 11 38', 'none', `stroke="${c}" stroke-width="3.4" stroke-linecap="round"`));
    body.push(path('M11.2 42 Q8.6 40.5 10.8 37.6', 'none', `stroke="${dark(c, 0.45)}" stroke-width="3.6" stroke-linecap="round"`));
    body.push(limb([[32, 60], [29, 67], [32, 74.5]], 4.4, dk) + limb([[59, 59], [59.5, 74.5]], 4.4, dk));
    body.push(`<ellipse cx="45" cy="55" rx="20" ry="8.5" fill="${c}"/>`);
    body.push(`<ellipse cx="47" cy="60.5" rx="13" ry="2.6" fill="${lt}" opacity="0.8"/>`);
    body.push(`<ellipse cx="32" cy="56" rx="8" ry="8.5" fill="${c}"/>`);
    body.push(limb([[35, 60], [33, 67], [36, 74.5]], 4.8, c) + limb([[63, 58], [64, 74.5]], 4.8, c));
    body.push(`<ellipse cx="36.8" cy="75.2" rx="3.2" ry="1.4" fill="${lt}"/><ellipse cx="65" cy="75.2" rx="3.2" ry="1.4" fill="${lt}"/>`);
    body.push(path('M56 50 Q60 42 66 38 L73 46 Q67 54 60 57 Z', c));
    body.push(circle(66.5, 32.6, 3.6, c) + circle(66.5, 32.6, 2, dark(pink, 0.15)));
    body.push(circle(75.5, 32, 3.6, c) + circle(75.5, 32, 2, dark(pink, 0.15)));
    body.push(circle(71.5, 41, 9.6, c));
    body.push(`<ellipse cx="79" cy="45.4" rx="6" ry="4.2" fill="${lt}"/>`);
    body.push(`<ellipse cx="70" cy="49" rx="5.6" ry="2.6" fill="${lt}" opacity="0.7"/>`);
    face.push(path('M82.4 42.4 L85.2 42.6 L83.6 44.6 Z', dark(pink, 0.2)));
    face.push(`<ellipse cx="75" cy="39" rx="2.3" ry="1.7" fill="#c8b438"/><ellipse cx="75.2" cy="39" rx="0.6" ry="1.5" fill="#1a1416"/>`);
    face.push(`<path d="M73 36.4 L77.4 37.2" stroke="#3a2a1a" stroke-width="0.8" stroke-linecap="round"/>`);
    face.push(`<path d="M81.6 46.6 Q83 47.8 84.4 46.6" stroke="#2a1e1e" stroke-width="0.6" fill="none" stroke-linecap="round"/>`);
    face.push(`<path d="M80 45 L87.6 44 M80 46 L87.6 46.6" stroke="#f4ecd8" stroke-width="0.4" stroke-linecap="round" opacity="0.8"/>`);
  } else if (kind === 'crab') {
    // A wide shell on six spindly legs, eyes on stalks, and two big claws held up.
    for (const s of [-1, 1]) {
      for (const [hx, kx, ky, fx] of [[14, 24, 56, 28], [10, 20, 60, 24], [6, 14, 64, 18]]) body.push(limb([[48 + s * hx, 62], [48 + s * kx, ky], [48 + s * fx, 75]], 2.4, dk));
      body.push(limb([[48 + s * 14, 56], [48 + s * 24, 48], [48 + s * 26, 41]], 4, c));
      const X = (v) => n(48 + s * v);
      body.push(path(`M${X(22)} 41 Q${X(20)} 30 ${X(28)} 27 Q${X(35)} 26 ${X(35)} 31 L${X(29)} 34 L${X(35)} 36 Q${X(32)} 42 ${X(24)} 43 Z`, dark(c, 0.08)));
      body.push(path(`M${X(25)} 30 Q${X(28)} 28.5 ${X(31)} 29`, 'none', `stroke="${lt}" stroke-width="1" stroke-linecap="round" opacity="0.6"`));
    }
    body.push(limb([[43, 46], [41, 36]], 1.8, dk) + limb([[53, 46], [55, 36]], 1.8, dk));
    body.push(path('M24 62 Q23 46 48 43 Q73 46 72 62 Q62 68 48 68 Q34 68 24 62 Z', c));
    body.push(`<ellipse cx="44" cy="51" rx="13" ry="4" fill="${lt}" opacity="0.45"/>`);
    body.push(circle(36, 55, 1.6, dk) + circle(58, 54, 1.4, dk) + circle(47, 58, 1.2, dk) + circle(63, 59, 1, dk));
    body.push(path('M26 62 Q48 70 70 62', 'none', `stroke="${dk}" stroke-width="1"`));
    for (const x of [41, 55]) face.push(circle(x, 35, 2.4, '#1a1416') + circle(x - 0.7, 34.2, 0.8, '#ffffff'));
    face.push(`<path d="M45 63.5 Q48 65.5 51 63.5" stroke="#3a1a1a" stroke-width="0.8" fill="none" stroke-linecap="round"/>`);
  } else if (kind === 'harpy') {
    // A winged woman of the crags: feathered wings for arms, a wild mane, bird legs with talons.
    const skin = paint('#e8c8a6');
    const talon = paint('#d8a840');
    const mane = dark(c, 0.35);
    body.push(path('M43 40 Q30 28 12 20 L18 29 L9 30 L17 36 L10 40 L20 43 L14 48 L27 48 L40 49 Z', dk));
    body.push(path('M45 58 L39 69 L46 64 L48 71 L51 64 L57 68 L52 58 Z', dk));
    body.push(limb([[45, 58], [43, 65], [45, 72.5]], 2.2, talon) + limb([[51, 58], [53, 65], [51, 72.5]], 2.2, talon));
    body.push(`<path d="M45 72.5 L41.5 75.5 M45 72.5 L45 76 M45 72.5 L48 75.5 M51 72.5 L48.5 75.5 M51 72.5 L51.5 76 M51 72.5 L55 75" stroke="${dark(talon, 0.35)}" stroke-width="1.1" stroke-linecap="round"/>`);
    body.push(`<ellipse cx="48" cy="50" rx="8.5" ry="10" fill="${c}"/>`);
    body.push(`<ellipse cx="48" cy="49" rx="5.5" ry="6.5" fill="${lt}"/>`);
    body.push(path('M44 47 Q46 49 48 47 Q50 49 52 47 M44.5 51 Q46.5 53 48.5 51 Q50.5 53 52 51', 'none', `stroke="${dark(lt, 0.2)}" stroke-width="0.8"`));
    body.push(path('M53 40 Q66 28 84 20 L78 29 L87 30 L79 36 L86 40 L76 43 L82 48 L69 48 L56 49 Z', c));
    body.push(path('M58 41 Q68 33 80 27 M60 44 Q70 39 80 37 M60 47 Q69 45 76 44', 'none', `stroke="${dk}" stroke-width="0.8" opacity="0.7"`));
    body.push(path('M40 34 Q36 22 47 20 Q58 19 57 31 L60 40 L55 36 L54 41 L50 36 L44 37 L41 41 Z', mane));
    body.push(`<ellipse cx="48.5" cy="31" rx="6" ry="6.6" fill="${skin}"/>`);
    body.push(path('M42 30 Q42 22 49 22 Q56 22 55.5 29 L52 26 L48 28.5 L45 26 Z', mane));
    face.push(circle(46.2, 31, 1.15, '#6a1a1a') + circle(51.2, 31, 1.15, '#6a1a1a'));
    face.push(`<path d="M44.5 29 L47.5 29.8 M53 29 L50 29.8" stroke="#2a1a1a" stroke-width="0.8" stroke-linecap="round"/>`);
    face.push(`<ellipse cx="48.7" cy="35" rx="1.4" ry="0.9" fill="#5a1a1a"/>`);
  } else if (kind === 'griffon') {
    // An eagle's head, wings and forelegs on a lion's body, with a tufted lion's tail.
    const white = paint('#f2ead8');
    const beak = paint('#e0a830');
    body.push(path('M44 46 L18 6 L26 22 L14 20 L28 34 L20 36 L40 48 Z', dk));
    body.push(path('M26 55 Q12 58 10 47', 'none', `stroke="${c}" stroke-width="2.8" stroke-linecap="round"`));
    body.push(`<ellipse cx="10" cy="45.5" rx="2.8" ry="3.6" fill="${dark(c, 0.35)}"/>`);
    body.push(limb([[31, 61], [28, 67], [31, 74.5]], 4.8, dk) + limb([[55, 60], [55.5, 74]], 3, dark(beak, 0.15)));
    body.push(`<ellipse cx="43" cy="56" rx="18" ry="9.5" fill="${c}"/>`);
    body.push(`<ellipse cx="44" cy="62" rx="12" ry="2.8" fill="${lt}" opacity="0.7"/>`);
    body.push(`<ellipse cx="30" cy="57" rx="8" ry="8.5" fill="${c}"/>`);
    body.push(limb([[33, 61], [31, 67], [34, 74.5]], 5, c));
    body.push(`<ellipse cx="34.5" cy="75.2" rx="3.2" ry="1.4" fill="${lt}"/>`);
    body.push(path('M48 48 L40 6 L48 18 L52 6 L54 22 L62 12 L58 32 L62 30 L56 50 Z', c));
    body.push(path('M48 46 L44 14 M51 44 L52 14 M54 42 L60 18', 'none', `stroke="${dk}" stroke-width="0.8" opacity="0.6"`));
    body.push(`<ellipse cx="58" cy="51" rx="8.5" ry="10" fill="${white}"/>`);
    body.push(path('M54 50 Q56 52 58 50 Q60 52 62 50 M55 54 Q57 56 59 54 Q61 56 62.5 54', 'none', `stroke="${dark(white, 0.15)}" stroke-width="0.7"`));
    body.push(limb([[60, 58], [61, 74]], 3.2, beak));
    body.push(`<path d="M61 74 L58 76 M61 74 L61.5 76.5 M61 74 L64.5 76 M55.5 74 L53 76 M55.5 74 L56 76.5 M55.5 74 L58.5 76" stroke="${dark(beak, 0.4)}" stroke-width="1" stroke-linecap="round"/>`);
    body.push(path('M56 44 Q60 34 64 28 L72 32 Q68 42 64 50 Z', white));
    body.push(path('M64 24 L59 18.5 L66 21.5 Z', white));
    body.push(circle(68, 30, 7.5, white));
    body.push(path('M73 27 L82 30 Q83 35 78.5 36 L74 34.5 Z', beak));
    body.push(path('M78.5 36 L80.4 34.4', 'none', `stroke="${dark(beak, 0.5)}" stroke-width="0.7" stroke-linecap="round"`));
    face.push(circle(70.5, 28.5, 1.6, '#1a1416') + circle(70, 28, 0.55, '#ffffff'));
    face.push(`<path d="M68 26 L73 27.2" stroke="#3a2a1a" stroke-width="0.9" stroke-linecap="round"/>`);
  } else if (kind === 'basilisk') {
    // A long, low lizard on six legs, a spiny crest down its back, and a deadly glowing stare.
    const under = paint('#d8c890');
    body.push(path('M30 60 Q14 62 6 72 Q16 72 31 66 Z', c));
    for (const x of [30, 44, 58]) body.push(limb([[x, 62], [x - 5, 66], [x - 3, 74.5]], 3.6, dk));
    body.push(path('M26 58 L29 49 L32 55 L35 46 L38 53 L42 44 L45 52 L49 44 L52 52 L56 45 L58 53 L62 48 L63 58 Z', dark(c, 0.35)));
    body.push(`<ellipse cx="45" cy="60" rx="20" ry="7.5" fill="${c}"/>`);
    body.push(`<ellipse cx="46" cy="65" rx="14" ry="2.4" fill="${under}" opacity="0.8"/>`);
    body.push(path('M32 58 Q34 56 36 58 M40 57 Q42 55 44 57 M48 57 Q50 55 52 57', 'none', `stroke="${dk}" stroke-width="0.7" opacity="0.6"`));
    for (const x of [34, 48, 62]) {
      body.push(limb([[x, 62], [x + 4, 67], [x + 2, 74.5]], 4, c));
      body.push(`<path d="M${x + 2} 74.5 L${x - 0.5} 76 M${x + 2} 74.5 L${x + 2.5} 76.4 M${x + 2} 74.5 L${x + 5} 76" stroke="${dk}" stroke-width="1" stroke-linecap="round"/>`);
    }
    body.push(path('M66 51 L63 43 L70 49 Z M71 49.5 L71 41 L75.5 49 Z', dark(c, 0.35)));
    body.push(path('M60 54 Q70 48 80 51 L88 55 Q89 60 84 61 L70 63 Q62 62 60 54 Z', c));
    body.push(path('M66 61 Q76 62 86 59.5', 'none', `stroke="${under}" stroke-width="1.6" opacity="0.7"`));
    body.push(path('M71 59.8 L86.5 58.4', 'none', `stroke="${dark(c, 0.5)}" stroke-width="0.8" stroke-linecap="round"`));
    face.push(`<ellipse cx="76" cy="53.6" rx="4.4" ry="2.8" fill="#f0e040" opacity="0.3"/>`);
    face.push(`<ellipse cx="76" cy="53.6" rx="2.1" ry="1.5" fill="#f0e040"/><ellipse cx="76.2" cy="53.6" rx="0.45" ry="1.3" fill="#1a1416"/>`);
    face.push(circle(86.5, 55.6, 0.6, '#1a1416'));
  } else if (kind === 'hydra') {
    // A heavy, scaly body on stubby legs, with three long necks, each ending in a snapping head.
    const under = paint('#d8c890');
    const neck = (d, w) => path(d, 'none', `stroke="${c}" stroke-width="${w}" stroke-linecap="round"`)
      + path(d, 'none', `stroke="${under}" stroke-width="${n(w * 0.3)}" stroke-linecap="round" opacity="0.55" transform="translate(1.2 1.6)"`);
    const head = (x, y, tongue = false) => {
      body.push(path(`M${x - 3} ${y - 2.6} L${x - 8} ${y - 6.5} L${x - 1.5} ${y - 3.8} Z`, dark(c, 0.35)));
      body.push(`<ellipse cx="${x}" cy="${y}" rx="5.4" ry="4.2" fill="${c}"/>`);
      body.push(`<ellipse cx="${x + 5}" cy="${y + 1.2}" rx="4.2" ry="2.8" fill="${c}"/>`);
      if (tongue) body.push(path(`M${x + 8} ${y + 2.6} L${x + 12} ${y + 3.6} L${x + 14} ${y + 2.6} M${x + 12} ${y + 3.6} L${x + 14} ${y + 4.8}`, 'none', `stroke="${paint('#d04a4a')}" stroke-width="0.8" stroke-linecap="round"`));
      face.push(circle(x + 1.5, y - 1, 1.3, '#e8c020') + circle(x + 1.6, y - 1, 0.5, '#1a1416'));
      face.push(`<path d="M${x + 3} ${y + 2.6} L${x + 9} ${y + 2.1}" stroke="#1a1416" stroke-width="0.6" stroke-linecap="round"/>`);
      face.push(circle(x + 8.3, y + 0.3, 0.45, '#1a1416'));
    };
    body.push(path('M26 60 Q10 63 5 55 Q11 59 26 55 Z', c));
    body.push(limb([[31, 64], [30, 74]], 6, dk) + limb([[48, 64], [49, 74]], 6, dk));
    body.push(neck('M42 52 Q38 32 54 18', 6.5));
    head(57, 17);
    body.push(neck('M48 52 Q58 36 72 31', 6.5));
    head(75, 30);
    body.push(`<ellipse cx="40" cy="59" rx="19" ry="11.5" fill="${c}"/>`);
    body.push(`<ellipse cx="41" cy="66" rx="13" ry="3.4" fill="${under}" opacity="0.7"/>`);
    body.push(path('M26 52 Q28 50 30 52 M34 50 Q36 48 38 50 M42 50 Q44 48 46 50', 'none', `stroke="${dk}" stroke-width="0.7" opacity="0.6"`));
    body.push(limb([[35, 65], [34, 74.5]], 6.4, c) + limb([[53, 64], [54, 74.5]], 6.4, c));
    body.push(`<ellipse cx="34" cy="75.2" rx="4" ry="1.6" fill="${dark(c, 0.4)}"/><ellipse cx="54.5" cy="75.2" rx="4" ry="1.6" fill="${dark(c, 0.4)}"/>`);
    body.push(neck('M54 58 Q68 58 76 47', 7));
    head(79, 45, true);
  } else if (kind === 'dragon') {
    // A true dragon: four legs, great wings, a horned head on a long neck, spines down the back and a long tail.
    const belly = paint('#e0cf90');
    const horn = paint('#ece2cc');
    body.push(path('M40 42 L10 4 L18 22 L6 20 L18 32 L6 36 L22 40 L14 46 L36 50 Z', dk, 'opacity="0.95"'));
    body.push(path('M14 22 L36 46 M10 33 L36 47 M14 43 L36 49', 'none', `stroke="${dark(dk, 0.25)}" stroke-width="0.8" opacity="0.6"`));
    body.push(path('M28 58 Q12 64 6 56 Q3 52 6 48 L8 53 Q14 58 28 53 Z', c));
    body.push(path('M6 48 L1 45.5 L3.6 50 L1.5 54 L7 52 Z', dark(c, 0.3)));
    body.push(limb([[30, 62], [27, 68], [30, 74.5]], 5.5, dk) + limb([[55, 62], [56, 74.5]], 5, dk));
    body.push(path('M26 50 L29 43 L32 48 L36 41 L39 47 L43 40 L46 46 L50 40 L52 46 L56 42 L57 50 Z', dark(c, 0.35)));
    body.push(`<ellipse cx="43" cy="55" rx="18" ry="10.5" fill="${c}"/>`);
    body.push(path('M30 61 Q43 67 58 60 Q52 64.5 44 65 Q36 65 30 61 Z', belly));
    body.push(path('M36 62.6 L36.5 64.6 M42 63.4 L42.2 65 M48 63 L48 64.8 M53 61.8 L53.2 63.6', 'none', `stroke="${dark(belly, 0.25)}" stroke-width="0.6"`));
    body.push(`<ellipse cx="32" cy="57" rx="8" ry="9" fill="${c}"/>`);
    body.push(limb([[34, 62], [32, 68], [35, 74.5]], 6, c) + limb([[58, 60], [60, 67], [59, 74.5]], 5.5, c));
    body.push(`<path d="M35 74.5 L32.5 76.2 M35 74.5 L35.4 76.6 M35 74.5 L38 76.2 M59 74.5 L56.5 76.2 M59 74.5 L59.4 76.6 M59 74.5 L62 76.2" stroke="${horn}" stroke-width="1" stroke-linecap="round"/>`);
    body.push(path('M48 46 L56 2 L62 16 L68 4 L70 20 L80 12 L76 28 L60 48 Z', light(dk, 0.1), 'opacity="0.95"'));
    body.push(path('M50 44 L57 6 M53 45 L68 7 M57 46 L79 14', 'none', `stroke="${dk}" stroke-width="0.9" opacity="0.7"`));
    body.push(path('M54 50 Q60 36 68 28 L75 32 Q68 42 62 54 Z', c));
    body.push(path('M58 50 Q63 40 70 33', 'none', `stroke="${belly}" stroke-width="2" opacity="0.8" stroke-linecap="round"`));
    body.push(path('M70 21 Q64 14 57 13 Q64 17.5 68 25 Z', horn) + path('M74 20 Q71 12 65 8.5 Q70 14 72 22 Z', horn));
    body.push(path('M68 22 Q76 18 84 23 L91 28 Q92 33 87 34 L76 35 Q68 32 68 22 Z', c));
    body.push(path('M70 29 L64 31.5 L70.5 32.5 Z M71 32 L66 35.5 L72 34.5 Z', dark(c, 0.3)));
    body.push(path('M78 32.3 L90 31', 'none', `stroke="${dark(c, 0.5)}" stroke-width="0.8" stroke-linecap="round"`));
    face.push(`<ellipse cx="77.5" cy="25.6" rx="2" ry="1.4" fill="#f0c020"/><ellipse cx="77.6" cy="25.6" rx="0.45" ry="1.2" fill="#1a1416"/>`);
    face.push(`<path d="M75 23.4 L80 24.6" stroke="#1a1416" stroke-width="0.8" stroke-linecap="round"/>`);
    face.push(circle(89, 28.3, 0.6, '#1a1416'));
  } else if (kind === 'owlbear') {
    // A bear's body under an owl's head: a feathered face disc, huge round eyes, a hooked beak and ear tufts.
    const beak = paint('#d8b040');
    body.push(limb([[32, 62], [31, 74]], 8, dk) + limb([[56, 62], [57, 74]], 8, dk));
    body.push(`<ellipse cx="44" cy="54" rx="25" ry="16" fill="${c}"/>`);
    body.push(`<ellipse cx="60" cy="55" rx="10" ry="11" fill="${lt}" opacity="0.75"/>`);
    body.push(path('M54 50 Q56.5 52.5 59 50 Q61.5 52.5 64 50 M53 55 Q55.5 57.5 58 55 Q60.5 57.5 63 55 Q65 57 66 55 M55 60 Q57.5 62.5 60 60 Q62.5 62.5 65 60', 'none', `stroke="${dark(lt, 0.18)}" stroke-width="0.8"`));
    body.push(limb([[38, 62], [37, 74.5]], 8.6, c) + limb([[62, 60], [63, 74.5]], 8.6, c));
    body.push(`<path d="M34 75.5 L33 77 M37 75.8 L37 77.3 M40 75.5 L41 77 M60 75.5 L59 77 M63 75.8 L63 77.3 M66 75.5 L67 77" stroke="#f0e6d0" stroke-width="1.1" stroke-linecap="round"/>`);
    body.push(path('M63 34 L63 21 L69.5 31 Z M78.5 31 L84 21 L85 34 Z', dk));
    body.push(circle(73, 42, 12.5, c));
    body.push(`<ellipse cx="75" cy="43.5" rx="10" ry="9.5" fill="${lt}"/>`);
    body.push(path('M67.5 37.5 Q71 35.6 74.5 38 M76 38 Q79.4 35.6 83 37.5', 'none', `stroke="${dk}" stroke-width="1.6" stroke-linecap="round"`));
    body.push(path('M73.6 44 L77.4 44 Q77.6 49 75 51.5 Q73.4 48.5 73.6 44 Z', beak));
    for (const x of [70.8, 79.6]) face.push(circle(x, 41.4, 3.1, '#f4d040') + circle(x + 0.3, 41.5, 1.6, '#1a1416') + circle(x - 0.4, 40.8, 0.6, '#ffffff'));
  } else if (kind === 'manticore') {
    // A lion with a man's grim face, bat wings, and a scorpion's tail curled over its back.
    const skin = paint('#d49a6a');
    const mane = dark(c, 0.35);
    const wing = dark(c, 0.45);
    body.push(path('M42 44 L20 10 L26 26 L16 24 L26 36 L18 38 L38 48 Z', wing));
    [[27, 54], [21, 47], [18, 38.5], [20, 30], [26, 23.5], [34, 20.5]].forEach(([x, y], i) => body.push(circle(x, y, 4.3 - i * 0.35, i % 2 ? c : dark(c, 0.15))));
    body.push(path('M36 16.5 L46.5 20 L37 24 Z', dark(c, 0.35)));
    body.push(limb([[33, 61], [30, 67], [33, 74.5]], 4.8, dk) + limb([[58, 60], [58.5, 74.5]], 4.8, dk));
    body.push(`<ellipse cx="45" cy="56" rx="19" ry="10" fill="${c}"/>`);
    body.push(`<ellipse cx="46" cy="62.5" rx="12" ry="2.6" fill="${lt}" opacity="0.7"/>`);
    body.push(`<ellipse cx="32" cy="57" rx="8" ry="9" fill="${c}"/>`);
    body.push(limb([[35, 61], [33, 67], [36, 74.5]], 5.2, c) + limb([[62, 59], [63, 74.5]], 5.2, c));
    body.push(`<ellipse cx="36.5" cy="75.2" rx="3.4" ry="1.5" fill="${lt}"/><ellipse cx="63.5" cy="75.2" rx="3.4" ry="1.5" fill="${lt}"/>`);
    body.push(path('M44 47 L46 8 L52 22 L58 10 L58 28 L64 22 L57 49 Z', wing));
    body.push(path('M46 44 L47 12 M50 44 L57 14 M54 45 L63 24', 'none', `stroke="${dark(wing, 0.3)}" stroke-width="0.8" opacity="0.7"`));
    body.push(path('M58 42 L57 33 L62 36 L63 28 L67 33 L70 27 L73 32 L78 29 L78 36 L84 37 L80 42 L84 47 L78 49 L79 55 L72 53 L68 57 L64 52 L58 53 Z', mane));
    body.push(circle(71.5, 42, 7.4, skin));
    body.push(path('M65 45 Q71.5 53 78 45 Q76 49 71.5 49.5 Q67 49 65 45 Z', mane));
    face.push(circle(69, 40.4, 1.2, '#7a1a1a') + circle(74.4, 40.4, 1.2, '#7a1a1a'));
    face.push(`<path d="M66.8 38 L70.6 39 M76.6 38 L72.8 39" stroke="#2a1a1a" stroke-width="0.9" stroke-linecap="round"/>`);
    face.push(path('M69.6 45.6 L70.3 47.4 L71 45.6 Z M72.4 45.6 L73.1 47.4 L73.8 45.6 Z', '#f4ecd8'));
    face.push(`<path d="M69 45.6 L74.4 45.6" stroke="#3a1a1a" stroke-width="0.6" stroke-linecap="round"/>`);
  } else if (kind === 'werewolf') {
    // A wolf on two legs: hunched and shaggy, clawed hands, a snarling wolf's head and torn breeches.
    const cloth = paint('#4a4a5a');
    const claw = '#f0e6d0';
    body.push(limb([[44, 54], [39, 63], [43, 69], [41, 74.5]], 5.6, dk));
    body.push(`<ellipse cx="40" cy="75" rx="4" ry="1.6" fill="${dk}"/>`);
    body.push(limb([[40, 34], [33, 44], [31, 54]], 4.6, dk));
    body.push(`<path d="M31 54 L29 57.5 M31 54 L31 58 M31 54 L33 57.5" stroke="${claw}" stroke-width="1" stroke-linecap="round"/>`);
    body.push(path('M36 34 Q48 21 61 32 L58 50 Q48 56 38 50 Z', c));
    body.push(`<ellipse cx="50" cy="40" rx="7" ry="8" fill="${lt}" opacity="0.55"/>`);
    body.push(path('M37 47 L59 47 L60 55 L56 53 L54 57 L50 54 L47 58 L44 54 L40 57 L39 53 L36 55 Z', cloth));
    body.push(limb([[52, 54], [57, 63], [53, 69], [55, 74.5]], 6, c));
    body.push(`<ellipse cx="56" cy="75.2" rx="4.4" ry="1.7" fill="${c}"/>`);
    body.push(`<path d="M58 75 L60.5 76.4 M59 74.4 L61.6 75.4" stroke="${claw}" stroke-width="0.9" stroke-linecap="round"/>`);
    body.push(path('M35 36 L33 30 L38 33 L38 27 L42 31 L44 25 L46 30', 'none', `stroke="${c}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"`));
    body.push(limb([[56, 34], [65, 40], [72, 32]], 5, c));
    body.push(`<path d="M72 32 L73 27 M72 32 L75.4 28.6 M72 32 L76.4 31.6" stroke="${claw}" stroke-width="1.1" stroke-linecap="round"/>`);
    body.push(path('M52 19 L52 9 L57 16 Z M59 16 L63 7.5 L64.5 18 Z', c));
    body.push(path('M53 17 L53.3 12 L55.6 16 Z M60.6 15.6 L62.6 11 L63.2 16.5 Z', paint('#d9b0b0')));
    body.push(circle(58, 23, 8, c));
    body.push(path('M62 21 Q70 20.5 74.5 24.5 Q74.5 28.5 68 29.5 L62 29 Z', c));
    body.push(path('M62 27.5 Q68 29 73 27.6 Q70 31 64 30.6 Z', lt));
    face.push(circle(74.2, 24.2, 1.4, '#1a1416'));
    face.push(`<ellipse cx="61" cy="21" rx="3" ry="2" fill="#f0c020" opacity="0.3"/>`);
    face.push(path('M59.4 20.2 L62.8 21 L59.6 22 Z', '#f0c020'));
    face.push(path('M66 28.4 L66.8 30.6 L67.6 28.6 Z M70 28.2 L70.8 30.2 L71.4 28 Z', '#f4ecd8'));
  } else if (kind === 'minotaur') {
    // A bull-headed giant: horns, a ringed muzzle, a broad bare chest and a great double-bladed axe.
    const hide = dark(c, 0.2);
    const horn = paint('#ece2cc');
    const metal = paint(METAL);
    body.push(limb([[42, 54], [40, 64], [41, 73]], 7, hide) + limb([[54, 54], [56, 64], [55, 73]], 7, hide));
    body.push(`<ellipse cx="41" cy="74.6" rx="4.4" ry="2" fill="#2a2020"/><ellipse cx="55.5" cy="74.6" rx="4.4" ry="2" fill="#2a2020"/>`);
    body.push(limb([[36, 30], [29, 42], [31, 53]], 6, hide) + circle(31, 54, 3.8, c));
    body.push(path('M34 28 Q48 22 62 28 L60 44 Q57 52 48 53 Q39 52 36 44 Z', c));
    body.push(path('M39 32 Q48 29 57 32 L56 40 Q48 42 40 40 Z', lt, 'opacity="0.45"'));
    body.push(path('M48 31 L48 45 M43 43 Q48 45 53 43', 'none', `stroke="${dark(c, 0.3)}" stroke-width="0.8" opacity="0.6"`));
    body.push(path('M36 46.5 L60 46.5 L59 51.5 L37 51.5 Z', paint('#5a3a22')));
    body.push(path('M43 51.5 L53 51.5 L51.5 62 L44.5 62 Z', paint('#7a3a2a')));
    body.push(circle(48, 49, 1.6, paint('#d9b44a')));
    body.push(limb([[70.5, 66], [73.5, 9]], 2.2, paint('#6a4428')));
    body.push(path('M73.6 13 Q84 10 86.5 21 Q80 19 73.4 24 Z', metal) + path('M73.6 13 Q63.5 10 61.5 21 Q67.5 19 73.4 24 Z', metal));
    body.push(path('M76 14 Q82 13 84.5 19', 'none', `stroke="#ffffff" stroke-width="0.7" opacity="0.6"`));
    body.push(limb([[60, 30], [68, 39], [72.3, 45]], 6.5, c) + circle(72.4, 45.5, 4, c));
    body.push(path('M42.5 16 Q32 16 29.5 5 Q36 11 44 12 Z', horn) + path('M53.5 16 Q64 16 66.5 5 Q60 11 52 12 Z', horn));
    body.push(path('M40.5 17.5 L34 20.5 L40.5 22 Z M55.5 17.5 L62 20.5 L55.5 22 Z', hide));
    body.push(`<ellipse cx="48" cy="18.5" rx="7.6" ry="8" fill="${c}"/>`);
    body.push(path('M44 11.5 Q48 8 52 11.5 Q49.5 10.8 48 13 Q46.5 10.8 44 11.5 Z', hide));
    body.push(`<ellipse cx="48" cy="24.5" rx="5.6" ry="4" fill="${lt}"/>`);
    face.push(`<ellipse cx="46" cy="24.6" rx="0.9" ry="1.2" fill="#2a1a1a"/><ellipse cx="50" cy="24.6" rx="0.9" ry="1.2" fill="#2a1a1a"/>`);
    face.push(`<circle cx="48" cy="27.6" r="1.8" fill="none" stroke="#d9b44a" stroke-width="0.8"/>`);
    face.push(circle(44.6, 17.6, 1.2, '#8a1a1a') + circle(51.4, 17.6, 1.2, '#8a1a1a'));
    face.push(`<path d="M42.6 15.4 L46 16.6 M53.4 15.4 L50 16.6" stroke="#1a1416" stroke-width="0.9" stroke-linecap="round"/>`);
  } else if (kind === 'giant') {
    // A towering hill giant: a shaggy beard, a hide tunic belted with rope, and a tree-trunk club on his shoulder.
    const skin = c;
    const hair = paint('#6a4a2e');
    const hideC = paint('#8a6a44');
    const wood = paint('#7a5232');
    body.push(limb([[42, 56], [41, 72]], 7.5, dark(skin, 0.15)) + limb([[54, 56], [55, 72]], 7.5, dark(skin, 0.15)));
    body.push(`<rect x="36.5" y="66.5" width="9" height="9.5" rx="3.4" fill="${dark(hideC, 0.2)}"/><rect x="50.5" y="66.5" width="9" height="9.5" rx="3.4" fill="${dark(hideC, 0.2)}"/>`);
    body.push(limb([[36, 30], [30, 44], [31, 56]], 6.5, dark(skin, 0.1)) + circle(31, 57, 4, skin));
    body.push(path('M33 28 Q48 22 63 28 L62 58 L56 56 L52 60 L46 56 L40 60 L34 56 Z', hideC));
    body.push(circle(40, 36, 1.6, dark(hideC, 0.3)) + circle(55, 40, 2, dark(hideC, 0.3)) + circle(44, 52, 1.4, dark(hideC, 0.3)) + circle(58, 51, 1.2, dark(hideC, 0.3)));
    body.push(`<ellipse cx="49" cy="42" rx="9" ry="8" fill="${light(hideC, 0.2)}" opacity="0.35"/>`);
    body.push(path('M34 46 Q48 50 62 46', 'none', `stroke="${paint('#c8a060')}" stroke-width="2"`));
    body.push(path('M61 33 L79 6 Q85 3 88 9 L68 39 Z', wood));
    body.push(path('M74 14 Q77 16 80 14 M70 22 Q73 24 76 22 M66 30 Q69 32 72 30', 'none', `stroke="${dark(wood, 0.3)}" stroke-width="0.8"`));
    body.push(path('M82 13 L89 15 L84 16.5 Z', wood));
    body.push(limb([[60, 30], [68, 42], [71, 31]], 6.5, skin) + circle(71, 31, 4, skin));
    body.push(circle(48, 18, 8.5, skin));
    body.push(path('M39.6 18 Q38 8 48 8 Q58 8 56.4 18 Q55 12 52 13 Q50 10 47 12.5 Q44 10.5 42.5 14 Q40.5 14 39.6 18 Z', hair));
    body.push(path('M40 19.5 Q39.5 32 48 34.5 Q56.5 32 56 19.5 Q53 25.5 48 25.5 Q43 25.5 40 19.5 Z', hair));
    body.push(`<ellipse cx="48.5" cy="21.5" rx="2.2" ry="1.8" fill="${dark(skin, 0.12)}"/>`);
    face.push(circle(45, 18.4, 1.1, '#1a1416') + circle(51.6, 18.4, 1.1, '#1a1416'));
    face.push(`<path d="M43 16.2 Q48 15 53.6 16.2" stroke="${dark(hair, 0.2)}" stroke-width="1.2" fill="none" stroke-linecap="round"/>`);
  } else if (kind === 'ogre') {
    // A pot-bellied brute: a small head sunk on its shoulders, an underbite with tusks, and a studded club.
    const skin = c;
    const wood = paint('#7a5232');
    body.push(limb([[40, 60], [38, 73]], 8, dark(skin, 0.15)) + limb([[56, 60], [58, 73]], 8, dark(skin, 0.15)));
    body.push(`<ellipse cx="37.5" cy="74.6" rx="5.4" ry="2.2" fill="${dark(skin, 0.3)}"/><ellipse cx="58.5" cy="74.6" rx="5.4" ry="2.2" fill="${dark(skin, 0.3)}"/>`);
    body.push(limb([[34, 34], [26, 46], [27, 58]], 7, dark(skin, 0.08)) + circle(27, 59, 4.5, skin));
    body.push(`<ellipse cx="48" cy="36" rx="15" ry="10" fill="${skin}"/>`);
    body.push(`<ellipse cx="48" cy="50" rx="17" ry="14" fill="${skin}"/>`);
    body.push(`<ellipse cx="50" cy="52" rx="10" ry="8" fill="${lt}" opacity="0.45"/>`);
    body.push(path('M48 53.5 Q49.2 54.8 50.4 53.5', 'none', `stroke="${dark(skin, 0.35)}" stroke-width="0.8" stroke-linecap="round"`));
    body.push(path('M32 58 Q48 64 64 58 L61 66 Q48 70 35 66 Z', paint('#6a5a3a')));
    body.push(path('M31.5 58.5 Q48 64.5 64.5 58.5', 'none', `stroke="${paint('#c8a060')}" stroke-width="1.6"`));
    body.push(path('M70 72 L67 34 Q66.5 24 73 23 Q79.5 24 79 34 L74 72 Z', wood));
    for (const [x, y] of [[69.5, 30], [76.5, 29], [73, 35], [69, 39], [77.5, 38]]) body.push(circle(x, y, 1.1, paint(METAL)));
    body.push(limb([[61, 36], [68, 46], [71, 54]], 7, skin) + circle(71.5, 54.5, 4.5, skin));
    body.push(`<ellipse cx="39.6" cy="26" rx="1.8" ry="2.6" fill="${skin}"/><ellipse cx="56.4" cy="26" rx="1.8" ry="2.6" fill="${skin}"/>`);
    body.push(`<circle cx="39.4" cy="29" r="1.3" fill="none" stroke="#d9b44a" stroke-width="0.7"/>`);
    body.push(circle(48, 24.5, 7.5, skin));
    body.push(`<ellipse cx="48" cy="29.5" rx="8" ry="4.4" fill="${skin}"/>`);
    body.push(path('M46 17.5 Q48 11 50 17.5 Z', paint('#2a2420')) + circle(48, 12.4, 2.2, paint('#2a2420')));
    body.push(path('M42.6 30 L43.6 24 L45.6 30 Z M50.4 30 L52.4 24 L53.4 30 Z', '#f4ecd8'));
    face.push(circle(45.2, 22.8, 1.1, '#1a1416') + circle(50.8, 22.8, 1.1, '#1a1416'));
    face.push(`<path d="M43.2 20.6 Q48 19.2 52.8 20.6" stroke="#1a1416" stroke-width="1.1" fill="none" stroke-linecap="round"/>`);
    face.push(`<path d="M44 30.6 Q48 32 52 30.6" stroke="#2a1a1a" stroke-width="0.8" fill="none" stroke-linecap="round"/>`);
  } else if (kind === 'golem') {
    // A walking heap of fitted stone: blocky limbs, mossy cracks, and runes glowing in its chest and eyes.
    const rune = '#7ad8ff';
    const moss = paint('#6a8a4a');
    const seam = `stroke="${dark(c, 0.4)}" stroke-width="0.8"`;
    body.push(path('M36 54 L46 54 L45 73 L35 73 Z', dk) + path('M50 54 L60 54 L61 73 L51 73 Z', dk));
    body.push(path('M33 71 L47 71 L47.5 76 L32.5 76 Z', dark(c, 0.35)) + path('M49 71 L63 71 L63.5 76 L48.5 76 Z', dark(c, 0.35)));
    body.push(path('M25 30 L34 30 L34.5 50 L25.5 50 Z', dk) + `<rect x="22.5" y="49" width="14" height="12" rx="3" fill="${dk}"/>`);
    body.push(path('M30 24 L66 24 L62 54 L34 54 Z', c));
    body.push(path('M32 36 L64 36 M48 24 L48 36 M40 36 L40 54 M56 36 L56 54', 'none', seam));
    body.push(circle(48, 44.5, 7.5, rune, 'opacity="0.18"'));
    body.push(`<circle cx="48" cy="44.5" r="4.4" fill="none" stroke="${rune}" stroke-width="1.2"/>`);
    body.push(path('M48 41.4 L48 47.6 M45.4 44.5 L50.6 44.5 M46.2 42.6 L49.8 46.4', 'none', `stroke="${rune}" stroke-width="0.9" stroke-linecap="round"`));
    body.push(circle(29, 28, 7.5, c) + circle(67, 28, 7.5, c));
    body.push(path('M58 40 L55 46 L58 50 M35 26 L38 31', 'none', seam));
    body.push(`<ellipse cx="27" cy="23" rx="3.4" ry="1.6" fill="${moss}"/><ellipse cx="69" cy="22.5" rx="2.6" ry="1.4" fill="${moss}"/><ellipse cx="38" cy="53" rx="2.4" ry="1.2" fill="${moss}"/>`);
    body.push(path('M62 30 L72 30 L73 50 L63 50 Z', c) + `<rect x="60" y="49" width="15" height="12.5" rx="3" fill="${c}"/>`);
    body.push(path('M63.5 54 L71.5 54', 'none', seam));
    body.push(path('M41 10 L55 10 L57 24 L39 24 Z', c));
    body.push(path('M40 14.5 L56 14.5 L56.3 17 L39.7 17 Z', dark(c, 0.3)));
    body.push(`<ellipse cx="46" cy="9.8" rx="3" ry="1.3" fill="${moss}"/>`);
    face.push(`<path d="M43 18.6 L46.6 18.9 M49.4 18.9 L53 18.6" stroke="${rune}" stroke-width="1.6" stroke-linecap="round"/>`);
    face.push(`<ellipse cx="48" cy="18.8" rx="7" ry="2.4" fill="${rune}" opacity="0.2"/>`);
  } else if (kind === 'imp') {
    // A small, grinning devil: bat wings, little horns, a barbed tail and a tiny pitchfork. It flits above the ground.
    shadow = '<ellipse cx="48" cy="76.2" rx="11" ry="2" fill="#2a2018" opacity="0.2"/>';
    const wing = dark(c, 0.45);
    body.push(path('M44 47 L27 32 L31 42 L22 42 L33 50 L42 52 Z', wing) + path('M52 47 L69 32 L65 42 L74 42 L63 50 L54 52 Z', wing));
    body.push(path('M46 61 Q36 70 30 63.5', 'none', `stroke="${dk}" stroke-width="1.6" stroke-linecap="round"`));
    body.push(path('M30 63.5 L25.6 61 L28 66 Z', dk));
    body.push(limb([[45, 60], [44, 65.5], [46, 68.5]], 3, dk) + limb([[51, 60], [53, 65.5], [51, 68.5]], 3, dk));
    body.push(limb([[42, 50], [38, 55], [39, 59]], 2.6, c));
    body.push(`<ellipse cx="48" cy="55" rx="7" ry="7.5" fill="${c}"/>`);
    body.push(`<ellipse cx="48.5" cy="57" rx="4.2" ry="4.4" fill="${lt}" opacity="0.5"/>`);
    body.push(limb([[60.5, 70], [62.5, 36]], 1.3, paint('#5a3a22')));
    body.push(path('M58.6 39.4 L59 34 M62.5 37.6 L62.5 32 M66.4 39.4 L66 34 M58.6 38.6 Q62.5 41.2 66.4 38.6', 'none', `stroke="${paint(METAL)}" stroke-width="1.1" stroke-linecap="round"`));
    body.push(limb([[54, 50], [58.5, 53], [61.6, 48.5]], 2.8, c) + circle(61.6, 48.4, 2, c));
    body.push(path('M41.5 41 L36 37 L42 44 Z M54.5 41 L60 37 L54 44 Z', c));
    body.push(circle(48, 42, 7, c));
    body.push(path('M43.5 37 Q40.6 32 42.8 28.6 Q44.4 33 46.2 36 Z M52.5 37 Q55.4 32 53.2 28.6 Q51.6 33 49.8 36 Z', paint('#2a2020')));
    face.push(path('M44 40.4 L47.2 41.8 L44 42.6 Z M52 40.4 L48.8 41.8 L52 42.6 Z', '#ffd040'));
    face.push(path('M43.6 45 Q48 49.6 52.4 45 Q48 47.2 43.6 45 Z', '#3a1010'));
    face.push(path('M45.2 45.6 L46 47 L46.6 45.9 Z M49.4 45.9 L50 47 L50.8 45.6 Z', '#f4ecd8'));
  } else if (kind === 'gargoyle') {
    // A crouching stone demon: wings folded high, horns, a fanged grin, claws gripping the ground.
    const cut = dk;
    const crack = `stroke="${dark(c, 0.4)}" stroke-width="0.7" stroke-linecap="round"`;
    body.push(path('M40 42 L28 4 L36 18 L37 8 L45 36 Z', cut) + path('M57 42 L70 4 L62 18 L61 8 L53 36 Z', cut));
    body.push(path('M38 70 Q24 73 22 65 Q21 60.5 24.5 59.5', 'none', `stroke="${cut}" stroke-width="2.4" stroke-linecap="round"`));
    body.push(path('M24.5 59.5 L22 55.5 L27.5 58 Z', cut));
    body.push(`<ellipse cx="40" cy="64" rx="8" ry="8.5" fill="${cut}"/>`);
    body.push(limb([[42, 46], [40, 58], [42, 72]], 4, cut));
    body.push(path('M36 73 L34.6 76 M39 73.6 L39 76.6 M42 73 L43.4 76 M40 72 L38 75.6 M43 72 L45 75.6', 'none', `stroke="${dark(c, 0.45)}" stroke-width="1.1" stroke-linecap="round"`));
    body.push(`<ellipse cx="49" cy="50" rx="11" ry="13" fill="${c}" transform="rotate(14 49 50)"/>`);
    body.push(`<ellipse cx="51" cy="50" rx="6" ry="7" fill="${lt}" opacity="0.35" transform="rotate(14 51 50)"/>`);
    body.push(`<ellipse cx="56" cy="64" rx="8.5" ry="9" fill="${c}"/>`);
    body.push(limb([[56, 46], [60, 58], [58, 72]], 4.4, c));
    body.push(path('M53.4 73 L52.4 76 M56.6 73.6 L56.6 76.6 M59.6 73 L61 76', 'none', `stroke="${dark(c, 0.45)}" stroke-width="1.1" stroke-linecap="round"`));
    body.push(path('M45 40 L47 46 L44.6 52 M60 62 L58 66', 'none', crack));
    body.push(path('M46 28 L41 24 L46.6 31 Z M58 28 L63 24 L57.4 31 Z', c));
    body.push(circle(52, 32, 7.5, c));
    body.push(path('M47.6 27 Q45 18 49 13 Q49 20 50.6 25.6 Z M56.4 27 Q59 18 55 13 Q55 20 53.4 25.6 Z', dark(c, 0.3)));
    body.push(path('M45.6 29.4 Q52 27.4 58.4 29.4', 'none', `stroke="${dark(c, 0.35)}" stroke-width="1.4" stroke-linecap="round"`));
    face.push(circle(49.4, 31.4, 1.2, '#ffa040') + circle(55, 31.4, 1.2, '#ffa040'));
    face.push(`<ellipse cx="49.4" cy="31.4" rx="2.6" ry="1.8" fill="#ffa040" opacity="0.25"/><ellipse cx="55" cy="31.4" rx="2.6" ry="1.8" fill="#ffa040" opacity="0.25"/>`);
    face.push(path('M47.4 35.4 Q52.2 39.6 57 35.4 Q52.2 37.2 47.4 35.4 Z', '#1e1a1a'));
    face.push(path('M48.8 35.9 L49.4 37.4 L50 36.3 Z M54.4 36.3 L55 37.4 L55.6 35.9 Z', '#f0e8d8'));
  } else if (kind === 'lich') {
    // A dead sorcerer-king: a crowned skull, a high-collared robe drifting above the ground, bony hands, and a staff
    // topped with a glowing orb.
    shadow = '<ellipse cx="48" cy="76.2" rx="16" ry="2" fill="#2a2018" opacity="0.15"/>';
    const bone = paint('#e6dcc4');
    const gold = paint('#d9b44a');
    body.push(limb([[66, 74], [64, 14]], 1.8, paint('#3a2a2a')));
    body.push(path('M61 15.5 Q60.4 9 64 7.6 Q67.6 9 67 15.5', 'none', `stroke="${paint('#3a2a2a')}" stroke-width="1.2" stroke-linecap="round"`));
    body.push(circle(64, 10.6, 8, 'url(#glowH)') + circle(64, 10.6, 3.8, 'url(#orbH)'));
    body.push(path('M39 34 Q32 40 30 46', 'none', `stroke="${dk}" stroke-width="5" stroke-linecap="round"`));
    body.push(`<path d="M30 46 L26.5 48 M30 46 L27.4 50.4 M30 46 L30 51" stroke="${bone}" stroke-width="1" stroke-linecap="round"/>`);
    body.push(path('M48 26 C58 26 62 36 62 46 C64 56 66 62 64 68 L59 63 L55 70 L50 64 L46 70 L42 64 L37 69 L33 63 C31 56 34 50 34 44 C34 34 38 26 48 26 Z', c));
    body.push(path('M48 30 L48 64', 'none', `stroke="${gold}" stroke-width="1.4"`));
    body.push(path('M38 46 Q48 50 58 46', 'none', `stroke="${dark(c, 0.4)}" stroke-width="2"`));
    body.push(path('M41 38 Q40 52 38 62 M55 38 Q57 52 59 62', 'none', `stroke="${light(c, 0.15)}" stroke-width="0.8" opacity="0.6"`));
    body.push(path('M36 31 L31 15 L40 23 L44 17 L48 24 L52 17 L56 23 L65 15 L60 31 Z', dk));
    body.push(path('M57 34 Q62 38 63.6 36', 'none', `stroke="${dk}" stroke-width="4.6" stroke-linecap="round"`));
    body.push(circle(64.4, 36, 1.9, bone) + `<path d="M63 34 L65.6 34.4 M63 37.6 L65.6 37.6" stroke="${bone}" stroke-width="0.9" stroke-linecap="round"/>`);
    body.push(`<ellipse cx="48" cy="23" rx="6.4" ry="7" fill="${bone}"/>`);
    body.push(`<ellipse cx="48" cy="28.4" rx="4" ry="2.6" fill="${bone}"/>`);
    body.push(path('M41.6 17.6 L41.6 12 L44.4 15 L46.4 10.4 L48 14.6 L49.6 10.4 L51.6 15 L54.4 12 L54.4 17.6 Z', gold));
    body.push(circle(48, 14.6, 0.9, paint('#6ab8e8')));
    face.push(`<ellipse cx="45.4" cy="22.6" rx="1.9" ry="1.7" fill="#1a1416"/><ellipse cx="50.6" cy="22.6" rx="1.9" ry="1.7" fill="#1a1416"/>`);
    face.push(circle(45.4, 22.7, 0.75, '#d890ff') + circle(50.6, 22.7, 0.75, '#d890ff'));
    face.push(`<ellipse cx="45.4" cy="22.7" rx="2.8" ry="2.2" fill="#d890ff" opacity="0.25"/><ellipse cx="50.6" cy="22.7" rx="2.8" ry="2.2" fill="#d890ff" opacity="0.25"/>`);
    face.push(path('M48 24.6 L47.2 26.4 L48.8 26.4 Z', '#1a1416'));
    face.push(`<path d="M45.4 28.6 L50.6 28.6 M46.4 27.8 L46.4 29.4 M48 27.8 L48 29.4 M49.6 27.8 L49.6 29.4" stroke="#1a1416" stroke-width="0.5"/>`);
  } else if (kind === 'banshee') {
    // A wailing ghost of a woman: long hair streaming behind, hollow eyes, an open, screaming mouth, fading to wisps.
    shadow = '<ellipse cx="48" cy="76.2" rx="14" ry="2" fill="#2a2018" opacity="0.12"/>';
    const pale = light(c, 0.45);
    const hairC = light(c, 0.2);
    body.push(path('M45 15 Q30 13 17 21 Q25 23 21 29.5 Q29 28 27 36 Q35 32 37 40 L46 30 Z', hairC, 'opacity="0.9"'));
    body.push(path('M39 34 Q32 40 30 48', 'none', `stroke="${c}" stroke-width="4" stroke-linecap="round" opacity="0.85"`));
    body.push(path('M48 26 C58 27 60 38 60 46 C62 56 66 64 62 72 L58 66 L54 73 L50 66 L46 74 L42 66 L37 72 C33 62 36 54 36 46 C36 38 38 27 48 26 Z', c, 'opacity="0.85"'));
    body.push(path('M42 40 Q41 54 40 66 M48 38 Q48 54 48 68 M54 40 Q56 54 57 66', 'none', `stroke="${pale}" stroke-width="0.8" opacity="0.5"`));
    body.push(path('M57 34 Q67 34 75 28', 'none', `stroke="${c}" stroke-width="4" stroke-linecap="round" opacity="0.85"`));
    body.push(`<path d="M75 28 L80 25 M75 28 L80.6 28 M75 28 L79 31.4" stroke="${pale}" stroke-width="1.2" stroke-linecap="round"/>`);
    body.push(`<ellipse cx="49" cy="21" rx="6" ry="7" fill="${pale}" opacity="0.95"/>`);
    body.push(path('M42.6 21 Q41.6 12 49 12 Q56.4 12 55.4 20 Q52 15.4 49 16 Q46 15.4 42.6 21 Z', hairC));
    face.push(`<ellipse cx="46.6" cy="20.6" rx="1.6" ry="2" fill="#1a2030"/><ellipse cx="51.4" cy="20.6" rx="1.6" ry="2" fill="#1a2030"/>`);
    face.push(circle(46.6, 20.9, 0.6, '#c8f0ff') + circle(51.4, 20.9, 0.6, '#c8f0ff'));
    face.push(`<ellipse cx="49" cy="25.6" rx="1.8" ry="2.6" fill="#1a2030"/>`);
    face.push(`<path d="M57.5 21.5 Q59.6 24.6 57.5 27.6 M61 20 Q64.2 24.6 61 29.2" stroke="${pale}" stroke-width="0.9" fill="none" stroke-linecap="round" opacity="0.7"/>`);
  }
  return storybook(96, kind, shadow, body.join(''), face.join(''), 0);
}


// ---- custom looks (player-made adventurers) ------------------------------------------------------
export const SKIN_TONES = {
  pale: '#f6dccb', light: '#f0c8a2', fair: '#e4b48c', olive: '#c69a6c', lightBrown: '#a8714a', brown: '#7a4a2f',
};
export const HAIR_COLORS = {
  black: '#1f1b1d', darkBrown: '#3e2a1e', brown: '#6a3f24', auburn: '#8a3a22', red: '#b8442b', blonde: '#e0c070', ash: '#a8a4a0',
};
/**
 * Head shapes for each sex: w scales the head's width; pts are the cheek, jaw and chin-corner points on the right
 * side ([x in head half-widths, y in head heights from the top]); chin is the bottom of the chin. Men get wider,
 * squarer jaws and flatter chins; women softer jaws, rounder cheeks and a narrower chin.
 */
export const HEAD_SHAPES = {
  male: {
    wide: { w: 0.9, pts: [[0.97, 0.72], [0.8, 0.87], [0.4, 0.97]], chin: 0.99 },
    normal: { w: 0.875, pts: [[0.965, 0.72], [0.75, 0.875], [0.35, 0.98]], chin: 1.005 },
    narrow: { w: 0.85, pts: [[0.95, 0.72], [0.64, 0.885], [0.24, 1.0]], chin: 1.04 },
  },
  female: {
    wide: { w: 0.88, pts: [[0.97, 0.72], [0.72, 0.86], [0.26, 0.955]], chin: 0.97 },
    normal: { w: 0.865, pts: [[0.96, 0.72], [0.67, 0.865], [0.22, 0.965]], chin: 0.985 },
    narrow: { w: 0.85, pts: [[0.94, 0.72], [0.57, 0.875], [0.15, 0.985]], chin: 1.02 },
  },
};
export const FACE_SHAPES = ['normal', 'narrow', 'wide'];
/** Eye shapes: half-width and height (x head height), inner and outer corner drop, and how far a heavy lid covers it. */
const EYE_SHAPES = {
  // inn / out: inner and outer corner heights; t1 / t2: inner and outer ends of the upper lid; b2 / b1: outer and
  // inner ends of the lower lid (all in eye half-heights, + is down). Lid lowers the upper lid (0-1).
  round: { w: 0.08, h: 0.06, inn: 0.15, t1: -1.0, t2: -1.0, out: -0.45, b2: 0.95, b1: 0.9 },
  almond: { w: 0.085, h: 0.048, inn: 0.2, t1: -0.9, t2: -0.95, out: -0.55, b2: 0.8, b1: 0.75 },
  narrow: { w: 0.085, h: 0.034, inn: 0.2, t1: -0.9, t2: -0.95, out: -0.55, b2: 0.8, b1: 0.75 },
  upturned: { w: 0.085, h: 0.046, inn: 0.35, t1: -0.75, t2: -1.05, out: -0.85, b2: 0.6, b1: 0.8 },
  downturned: { w: 0.08, h: 0.05, inn: -0.1, t1: -1.0, t2: -0.85, out: -0.2, b2: 0.95, b1: 0.7 },
  hooded: { w: 0.085, h: 0.05, inn: 0.2, t1: -0.9, t2: -0.95, out: -0.5, b2: 0.8, b1: 0.75, lid: 0.45 },
  sleepy: { w: 0.08, h: 0.052, inn: 0.2, t1: -0.9, t2: -0.95, out: -0.45, b2: 0.8, b1: 0.75, lid: 0.6 },
};
/**
 * Expressions, shared by both sexes but drawn a little differently for each (1-based in looks; the head shape is
 * separate, see HEAD_SHAPES). eyes: EYE_SHAPES (or happy); look: iris shift sideways; brows: soft heavy angled arched
 * thin high worried straight bushy unibrow quirk; browDy: brows raised (+) or lowered (-); nose: dot button line
 * strong broad; mouth: smile small gentle grin toothy open flat firm smirk frown pout; extras: lashes,
 * cheekbones, lines, bags.
 */
export const EXPRESSIONS = [
  { name: 'Earnest',
    male: { eyes: 'round', brows: 'soft', browDy: 0.02, nose: 'button', mouth: 'cheery' },
    female: { eyes: 'round', brows: 'soft', browDy: 0.01, nose: 'button', mouth: 'bigSmile', lashes: 1 } },
  { name: 'Gentle',
    male: { eyes: 'downturned', brows: 'soft', nose: 'button', mouth: 'softSmile' },
    female: { eyes: 'downturned', brows: 'arched', nose: 'button', mouth: 'softSmile', lashes: 1 } },
  { name: 'Stern',
    male: { eyes: 'narrow', brows: 'heavy', browDy: -0.015, nose: 'strong', mouth: 'firm' },
    female: { eyes: 'narrow', brows: 'straight', browDy: -0.01, nose: 'line', mouth: 'firm', lashes: 1 } },
  { name: 'Fierce',
    male: { eyes: 'upturned', brows: 'angled', nose: 'strong', mouth: 'frown' },
    female: { eyes: 'upturned', brows: 'angled', nose: 'line', mouth: 'firm', lashes: 1 } },
  { name: 'Calm',
    male: { eyes: 'sleepy', brows: 'straight', nose: 'line', mouth: 'small' },
    female: { eyes: 'sleepy', brows: 'soft', nose: 'button', mouth: 'small', lashes: 1 } },
  { name: 'Sly',
    male: { eyes: 'hooded', look: 0.25, brows: 'quirk', nose: 'line', mouth: 'smirk' },
    female: { eyes: 'hooded', look: 0.25, brows: 'quirk', nose: 'line', mouth: 'smirk', lashes: 1 } },
  { name: 'Aloof',
    male: { eyes: 'almond', look: -0.35, brows: 'thin', browDy: 0.025, nose: 'line', mouth: 'flat' },
    female: { eyes: 'almond', look: -0.35, brows: 'thin', browDy: 0.025, nose: 'line', mouth: 'pout', lashes: 1 } },
  { name: 'Grim',
    male: { eyes: 'hooded', brows: 'heavy', browDy: -0.03, nose: 'strong', mouth: 'grimLine', bags: true, crease: true },
    female: { eyes: 'downturned', brows: 'straight', browDy: -0.02, nose: 'line', mouth: 'slightFrown', lashes: 1, bags: true } },
];
export const FACES = {
  male: EXPRESSIONS.map((e) => ({ name: e.name, ...e.male })),
  female: EXPRESSIONS.map((e) => ({ name: e.name, ...e.female })),
};
/** Hair styles drawn over the ears (male), and the short styles that show the ears (female). */
const EARS_HIDDEN_M = ['long', 'hood', 'bowl', 'permed', 'longM', 'shaggy'];
const EARS_SHOWN_F = ['pixie', 'buzz', 'sideShave'];
/** Hair style ids used by the art for each look option. */
export const HAIR_ART = {
  crewCut: 'crew', bowlCut: 'bowl', permed: 'permed', tied: 'tied',
  longLoose: 'longM', topknot: 'topknot', shaggy: 'shaggy', sidePart: 'sidePart', buzzCut: 'buzz', spiky: 'sweptSpiky',
  bobCut: 'bob3', ponytail: 'ponytail', crownBraid: 'crown3', downWithBangs: 'bangs', braided: 'braid', bun: 'bun',
  longStraight: 'straight', longWaves: 'wavy', curtainBangs: 'curtain', twinTails: 'twinTails', halfUp: 'halfUp',
  sideShave: 'sideShave', wavyLob: 'lob', pixieCut: 'pixie',
};
/** Weapons whose wielders wear a robe when they wear no armor. */
const ROBE_WEAPONS = ['staff', 'crystal'];

/**
 * The outfit drawn for a body: its armor's outfit (equipment.json; bandits keep their ragged leather for Leather),
 * or with no armor ('clothes' or ''), its own clothes: a robe for mage weapons, else a tunic, unless the body
 * model has clothes of its own (bandits, goblins, robed models).
 */
export function outfitFor(model, armorOutfit, weapon) {
  if (armorOutfit && armorOutfit !== 'clothes') return armorOutfit === 'leatherArmor' && model?.outfit === 'leather' ? 'leather' : armorOutfit;
  if (model?.outfit && model.outfit !== 'armor' && model.outfit !== 'tunic') return model.outfit;
  return ROBE_WEAPONS.includes(weapon) ? 'robe' : 'tunic';
}

/** A body model (MODELS, BANDITS, HUMANOIDS) dressed in an outfit (see outfitFor). */
export function dressedModel(id, armorOutfit, weapon) {
  const model = MODELS[id] ?? BANDITS[id] ?? HUMANOIDS[id] ?? MODELS.m1;
  return { ...model, outfit: outfitFor(model, armorOutfit, weapon) };
}
/** Men's facial hair options (Look.facial) as model fields: the beard is the trimmed one, joined to a moustache. */
const FACIAL_ART = { stubble: { facial: 'stubble', stubble: true }, beard: { facial: 'short', stubble: true }, moustache: { facial: 'mustache' } };
export const FACIAL_HAIR = ['none', 'stubble', 'beard', 'moustache'];
const EYES_BY_HAIR = { black: '#3a2418', darkBrown: '#4a3020', brown: '#4a3020', auburn: '#4a7a3a', red: '#4a7a3a', blonde: '#3d6fb8', ash: '#4f6a8a' };

/** A body model for figureSvg from a custom look ({ sex, skin, face, hair, hairColor }) and outfit colour. */
export function lookModel(look, clothColor, weapon, armorOutfit = '') {
  const female = look.sex === 'female';
  const faces = FACES[look.sex] ?? FACES.male;
  const face = faces[Math.max(0, Math.min(faces.length - 1, (look.face ?? 1) - 1))];
  const outfit = outfitFor(null, armorOutfit, weapon);
  return {
    female,
    skin: SKIN_TONES[look.skin] ?? SKIN_TONES.light,
    hair: HAIR_COLORS[look.hairColor] ?? HAIR_COLORS.brown,
    hairStyle: HAIR_ART[look.hair] ?? (female ? 'bob' : 'crew'),
    eyes: EYES_BY_HAIR[look.hairColor] ?? '#4a3020',
    outfit,
    cloth: clothColor,
    accent: outfit === 'tunic' ? '#8a5a34' : '#d9b44a',
    legs: '#4a4036',
    boots: '#6b4a2e',
    face,
    beard: false,
    stubble: false,
    ...(female ? {} : FACIAL_ART[look.facial] ?? {}),
    faceShape: look.faceShape ?? 'normal',
  };
}
