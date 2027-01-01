import Phaser from 'phaser';
import { SKILLS, prerequisites } from '../data/content';
import type { Character } from '../data/types';
import { choiceWith, rankOf } from '../game/character';
import { nodeState, type NodeState } from '../game/skillTree';
import { COLORS, bakeChildren, hex, panel, skillIconImage, strokeGlow, text } from './widgets';

/**
 * The skill board (Skills page): on the Mage and Warrior tabs every subclass of the tab side by side in columns, on the
 * Weapon tab the weapon's own tree; every skill in the row of its level. Ranked skills show a diamond per rank; an upgrade has a double frame and a line
 * from the skill it replaces; a pick-one choice is joined by an "Or". Click learns a skill (or its next rank),
 * right-click unlearns a rank.
 */
export interface BoardHandlers {
  hover: (id: string) => void;
  out: () => void;
  learn: (id: string) => void;
  unlearn: (id: string) => void;
  /** Touch: a tap picks the skill (the page's Learn / Unlearn buttons act on it). */
  pick: (id: string) => void;
}

export interface BoardBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A column of the board: a class tree, or a weapon's. */
export interface BoardTree {
  name: string;
  skills: string[];
}

const css = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

export function drawSkillBoard(
  scene: Phaser.Scene, L: Phaser.GameObjects.Container, c: Character, trees: BoardTree[], box: BoardBox,
  on: BoardHandlers, opts: { canSpend: boolean; touch: boolean; picked: string | null },
): void {
  // Everything the board adds from here on is baked into one image at the end (see below).
  const from = L.list.length;
  L.add(panel(scene, box.x, box.y, box.w, box.h));
  const labelW = 48;
  const left = box.x + 8 + labelW;
  const right = box.x + box.w - 8;
  const headY = box.y + 8;
  const top = headY + 26;
  /** Rows are at most this tall: a weapon's tree has few of them. */
  const maxRow = 92;
  const levels = [...new Set(trees.flatMap((t) => t.skills.map((id) => SKILLS[id].level)))].sort((a, b) => a - b);
  const rowH = Math.min(maxRow, (box.y + box.h - 8 - top) / levels.length);
  const bottom = top + rowH * levels.length;
  const colW = (right - left) / trees.length;
  const rowTop = (lv: number) => Math.round(top + levels.indexOf(lv) * rowH);
  const size = rowH >= 64 ? 36 : 32;
  const boxTop = (lv: number) => rowTop(lv) + 5;
  const g = scene.add.graphics();
  L.add(g);

  // Level rows: a band per level, darker where the character's level hasn't reached.
  levels.forEach((lv, i) => {
    const y = top + i * rowH;
    const locked = lv > c.level;
    if (locked) g.fillStyle(COLORS.panelDeep, 0.55).fillRect(box.x + 6, y, box.w - 12, rowH);
    else if (i % 2) g.fillStyle(COLORS.panelLight, 0.35).fillRect(box.x + 6, y, box.w - 12, rowH);
    if (i) g.lineStyle(1, COLORS.borderInner, 0.7).lineBetween(box.x + 6, y, box.x + box.w - 6, y);
    L.add(text(scene, box.x + 14, y + 6, `Lv ${lv}`, { fontSize: '13px', color: locked ? COLORS.faint : COLORS.dim }));
    if (locked) L.add(text(scene, box.x + 14, y + 22, 'Locked', { fontSize: '10px', color: COLORS.faint }));
  });
  g.lineStyle(1.5, COLORS.border, 1).lineBetween(box.x + 6, top - 2, box.x + box.w - 6, top - 2);

  // Subclass columns: the name and the points in it.
  trees.forEach((t, i) => {
    const x = left + i * colW;
    if (i) dashed(g, x, headY, x, bottom, COLORS.borderInner, 1, 3, 3);
    const pts = t.skills.reduce((n, id) => n + rankOf(c, id), 0);
    const name = text(scene, 0, headY, t.name, { fontSize: '16px', color: COLORS.gold, fontStyle: 'bold' });
    const pt = pts ? text(scene, 0, headY + 3, `${pts} Point${pts === 1 ? '' : 's'}`, { fontSize: '12px', color: COLORS.dim }) : null;
    const w = name.width + (pt ? pt.width + 8 : 0);
    name.setX(x + colW / 2 - w / 2);
    pt?.setX(name.x + name.width + 8);
    L.add(name);
    if (pt) L.add(pt);
  });

  // Where each skill sits: each column has as many lanes as its busiest row; a lone skill is centered, unless an
  // upgrade line runs down the middle of its row (then it takes a lane beside it).
  const pos: Record<string, { x: number; lane: number }> = {};
  trees.forEach((t, i) => {
    const x0 = left + i * colW;
    const rows = levels.map((lv) => t.skills.filter((id) => SKILLS[id].level === lv));
    const lanes = Math.max(1, ...rows.map((r) => r.length));
    const laneX = (j: number, n: number) => x0 + (colW * (j + 0.5 + (lanes - n) / 2)) / lanes;
    for (const r of rows) r.forEach((id, j) => (pos[id] = { x: laneX(j, r.length), lane: j }));
    for (const id of t.skills) {
      const ups = t.skills.filter((u) => SKILLS[u].upgradeOf === id);
      if (!ups.length) continue;
      const from = SKILLS[id].level;
      const to = Math.min(...ups.map((u) => SKILLS[u].level));
      for (const r of rows) {
        if (r.length !== 1 || SKILLS[r[0]].level <= from || SKILLS[r[0]].level >= to) continue;
        if (Math.abs(pos[r[0]].x - pos[id].x) < size) {
          // The lane farthest from the line.
          const best = Array.from({ length: lanes }, (_, j) => x0 + (colW * (j + 0.5)) / lanes)
            .reduce((a, b) => (Math.abs(b - pos[id].x) > Math.abs(a - pos[id].x) ? b : a));
          pos[r[0]].x = best;
        }
      }
    }
  });
  const laneW = (id: string) => {
    const t = trees.find((tr) => tr.skills.includes(id))!;
    const lanes = Math.max(1, ...levels.map((lv) => t.skills.filter((s) => SKILLS[s].level === lv).length));
    return colW / lanes;
  };

  // Upgrade lines: from under the skill an upgrade replaces, down to a bar over its upgrades (around other skills on
  // the way), with what rank of it they need; a pick-one choice gets an "Or" between its skills.
  for (const t of trees) {
    t.skills.forEach((id, i) => {
      const ups = t.skills.filter((u) => SKILLS[u].upgradeOf === id);
      if (!ups.length) return;
      const col = trees.indexOf(t);
      const x0 = left + col * colW;
      const from = SKILLS[id].level;
      const to = Math.min(...ups.map((u) => SKILLS[u].level));
      const ox = pos[id].x;
      const y0 = rowTop(from) + rowH - 3;
      const barY = rowTop(to) + 2;
      const between = t.skills.filter((s) => s !== id && SKILLS[s].level > from && SKILLS[s].level < to);
      const blocked = (x: number) => between.some((s) => Math.abs(pos[s].x - x) < size * 0.8);
      const lanes = Math.round(colW / laneW(id));
      const gaps = [ox, ...Array.from({ length: lanes + 1 }, (_, j) => x0 + (colW * j) / lanes).filter((x) => x > x0 + 6 && x < x0 + colW - 6)];
      const tx = gaps.filter((x) => !blocked(x)).sort((a, b) => Math.abs(a - ox) - Math.abs(b - ox))[0] ?? ox;
      const owned = rankOf(c, id) > 0;
      const line = (x1: number, y1: number, x2: number, y2: number) => (owned
        ? g.lineStyle(2, COLORS.accent, 1).lineBetween(x1, y1, x2, y2)
        : dashed(g, x1, y1, x2, y2, hex(COLORS.faint), 1.5, 4, 3));
      if (tx !== ox) line(ox, y0, tx, y0);
      line(tx, y0, tx, barY);
      const xs = ups.map((u) => pos[u].x);
      line(Math.min(tx, ...xs), barY, Math.max(tx, ...xs), barY);
      for (const u of ups) line(pos[u].x, barY, pos[u].x, boxTop(SKILLS[u].level));
      // The rank of it they need ("Any Rank" for most), red while it's learned below that.
      const need = Math.max(...ups.map((u) => prerequisites(SKILLS, SKILLS[u])[id] ?? 1));
      const label = need <= 1 ? 'Any Rank' : need >= SKILLS[id].maxRank ? 'Max Rank' : `Needs Rank ${need}`;
      const short = owned && rankOf(c, id) < need;
      if (barY - y0 > 40) pill(scene, L, tx, (y0 + barY) / 2, label, short ? COLORS.bad : owned ? COLORS.gold : COLORS.faint);
      void i;
    });
  }
  const joined = new Set<string>();
  for (const t of trees) {
    for (const id of t.skills) {
      const others = choiceWith(c, id);
      if (!others.length || joined.has(id)) continue;
      const group = t.skills.filter((s) => s === id || others.includes(s)).sort((a, b) => pos[a].x - pos[b].x);
      for (const s of group) joined.add(s);
      for (let k = 1; k < group.length; k++) {
        const a = group[k - 1], b = group[k];
        if (SKILLS[a].level !== SKILLS[b].level) continue;
        const y = boxTop(SKILLS[a].level) + size / 2;
        g.lineStyle(1.5, hex(COLORS.bad), 0.8).lineBetween(pos[a].x + size / 2 + 4, y, pos[b].x - size / 2 - 4, y);
        pill(scene, L, (pos[a].x + pos[b].x) / 2, y, 'Or', COLORS.bad);
      }
    }
  }

  // The skills.
  for (const t of trees) {
    for (const id of t.skills) {
      const s = SKILLS[id];
      const alone = t.skills.filter((o) => SKILLS[o].level === s.level).length === 1;
      node(scene, L, c, id, nodeState(c, id), pos[id].x, boxTop(s.level), size, alone ? colW : laneW(id), rowTop(s.level) + rowH, on, opts);
    }
  }
  // The board only changes when it's drawn again (learning, unlearning, picking, another tab), but it's dozens of
  // Graphics, glows and texts: drawn once into a texture, with only the skills' click areas (zones) kept live.
  bakeChildren(scene, L, from, { x: box.x - 4, y: box.y - 4, w: box.w + 8, h: box.h + 8 }, (o) => o instanceof Phaser.GameObjects.Zone);
}

/** One skill on the board: its box (by state), rank diamonds and name. */
function node(
  scene: Phaser.Scene, L: Phaser.GameObjects.Container, c: Character, id: string, state: NodeState,
  x: number, y: number, size: number, laneW: number, rowBottom: number, on: BoardHandlers,
  opts: { canSpend: boolean; touch: boolean; picked: string | null },
): void {
  const s = SKILLS[id];
  const rank = rankOf(c, id);
  const half = size / 2;
  const cy = y + half;
  const faded = state === 'levelLocked' || state === 'skillLocked' || state === 'notChosen' || state === 'replaced';
  const fill = state === 'maxed' ? COLORS.fillGo : state === 'learned' || state === 'replaced' ? COLORS.selected
    : state === 'levelLocked' || state === 'notChosen' ? COLORS.panelDeep : state === 'skillLocked' ? COLORS.panelLocked : COLORS.panelLight;
  const g = scene.add.graphics();
  L.add(g);
  // Learnable (or rankable) with a point to spend: it glows. Drawn, not a filter: a board has dozens of these.
  if (opts.canSpend && (state === 'ready' || state === 'learned')) strokeGlow(g, 2, (gg) => gg.strokeRect(x - half, y, size, size));
  // An upgrade: a second frame around the box.
  if (s.upgradeOf) g.lineStyle(1.5, state === 'notChosen' ? hex(COLORS.faint) : COLORS.border, 1).strokeRect(x - half - 4, y - 4, size + 8, size + 8);
  const rect = scene.add.rectangle(x, cy, size, size, fill).setAlpha(state === 'replaced' ? 0.55 : 1);
  L.add(rect);
  if (state === 'notChosen' || state === 'replaced') {
    dashed(g, x - half, y, x + half, y, state === 'replaced' ? hex(COLORS.good) : hex(COLORS.bad), 1.5, 3, 3);
    dashed(g, x - half, y + size, x + half, y + size, state === 'replaced' ? hex(COLORS.good) : hex(COLORS.bad), 1.5, 3, 3);
    dashed(g, x - half, y, x - half, y + size, state === 'replaced' ? hex(COLORS.good) : hex(COLORS.bad), 1.5, 3, 3);
    dashed(g, x + half, y, x + half, y + size, state === 'replaced' ? hex(COLORS.good) : hex(COLORS.bad), 1.5, 3, 3);
  } else {
    const learned = state === 'learned' || state === 'maxed';
    rect.setStrokeStyle(learned || opts.picked === id ? 2 : 1.5, state === 'maxed' ? hex(COLORS.good) : learned || opts.picked === id ? COLORS.accent : COLORS.border);
  }
  // Ready to learn with a point to spend: it glows.
  const icon = skillIconImage(scene, x, cy, size - 8, id, undefined, faded ? COLORS.faint : COLORS.text);
  if (icon) {
    if (state === 'replaced') icon.setAlpha(0.6);
    L.add(icon);
  }
  // Drawn over the box: banner, badge and rank diamonds.
  const o = scene.add.graphics();
  L.add(o);
  // A banner across the box's top edge for a skill that's out of play: replaced by its upgrade, or the other side of a choice.
  if (state === 'replaced' || state === 'notChosen') {
    // On the bottom edge for an upgrade (its badge is at the top), else the top edge (rank diamonds are at the bottom).
    const by = s.upgradeOf ? y + size : y;
    const t = text(scene, x, by, state === 'replaced' ? 'Replaced' : 'Not Chosen', { fontSize: '9px', color: state === 'replaced' ? COLORS.good : COLORS.bad, fontStyle: 'bold' }).setOrigin(0.5);
    const bw = Math.max(size + 12, t.width + 8);
    o.fillStyle(COLORS.panel, 0.95).fillRect(x - bw / 2, by - 6, bw, 12);
    L.add(t);
  }
  // Upgrade badge.
  if (s.upgradeOf) {
    const b = scene.add.graphics();
    L.add(b);
    b.fillStyle(state === 'notChosen' ? COLORS.panelDeep : COLORS.accent, 1).fillCircle(x + half + 2, y - 2, 7);
    L.add(text(scene, x + half + 2, y - 2, '↑', { fontSize: '10px', color: css(COLORS.panel), fontStyle: 'bold' }).setOrigin(0.5));
  }
  let nameY = y + size + 3;
  if (s.upgradeOf && (state === 'replaced' || state === 'notChosen')) nameY += 4; // under the banner
  // Rank diamonds sit on the box's bottom edge, on a strip of panel, so they take no room from the name.
  if (s.maxRank > 1) {
    const step = 10;
    const x0 = x - ((s.maxRank - 1) * step) / 2;
    const color = state === 'maxed' ? hex(COLORS.good) : COLORS.accent;
    o.fillStyle(COLORS.panel, 1).fillRect(x0 - 6, y + size - 4, (s.maxRank - 1) * step + 12, 9);
    for (let k = 0; k < s.maxRank; k++) diamond(o, x0 + k * step, y + size + 0.5, 3.5, k < rank, k < rank ? color : hex(faded ? COLORS.faint : COLORS.dim));
    nameY += 3;
  }
  const label = text(scene, x, nameY, s.name, {
    fontSize: '11px', color: faded ? COLORS.faint : COLORS.text, fontStyle: 'bold', align: 'center', wordWrap: { width: laneW - 6 },
  }).setOrigin(0.5, 0);
  // Two lines don't fit a short row: smaller type.
  if (label.y + label.height > rowBottom + 2) label.setFontSize(9);
  L.add(label);

  // The whole node takes the pointer: hover for details, click to learn, right-click to unlearn (touch: tap to pick).
  // A zone: an invisible shape would still be drawn.
  const hit = scene.add.zone(x, (y - 4 + rowBottom) / 2, Math.min(laneW, size + 40), rowBottom - y + 2).setInteractive({ useHandCursor: true });
  hit.on('pointerover', () => on.hover(id));
  hit.on('pointerout', () => on.out());
  hit.on('pointerdown', (p: Phaser.Input.Pointer) => {
    if (p.rightButtonDown()) on.unlearn(id);
    else if (!opts.touch && !p.wasTouch) on.learn(id);
  });
  // A tap picks on release: the tap's own press hides a tooltip a tap showed, so picking on press would lose its details.
  hit.on('pointerup', (p: Phaser.Input.Pointer) => {
    if (opts.touch || p.wasTouch) on.pick(id);
  });
  L.add(hit);
}

/** A small rounded label on a line ("Any Rank", "Or"). */
function pill(scene: Phaser.Scene, L: Phaser.GameObjects.Container, x: number, y: number, label: string, color: string): void {
  const t = text(scene, x, y, label, { fontSize: '9px', color, fontStyle: 'bold' }).setOrigin(0.5);
  const w = t.width + 10, h = 14;
  const g = scene.add.graphics();
  g.fillStyle(COLORS.panel, 1).fillRoundedRect(x - w / 2, y - h / 2, w, h, 7);
  g.lineStyle(1, hex(color), 1).strokeRoundedRect(x - w / 2, y - h / 2, w, h, 7);
  L.add(g);
  L.add(t);
}

/** A rank diamond, filled for a rank owned. */
export function diamond(g: Phaser.GameObjects.Graphics, x: number, y: number, r: number, filled: boolean, color: number): void {
  const pts = [new Phaser.Math.Vector2(x, y - r), new Phaser.Math.Vector2(x + r, y), new Phaser.Math.Vector2(x, y + r), new Phaser.Math.Vector2(x - r, y)];
  if (filled) g.fillStyle(color, 1).fillPoints(pts, true);
  g.lineStyle(1.2, color, 1).strokePoints(pts, true);
}

/** A dashed line (for requirements not met). */
function dashed(g: Phaser.GameObjects.Graphics, x1: number, y1: number, x2: number, y2: number, color: number, width: number, dash: number, gap: number): void {
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (!len) return;
  const dx = (x2 - x1) / len, dy = (y2 - y1) / len;
  g.lineStyle(width, color, 1);
  for (let d = 0; d < len; d += dash + gap) {
    const e = Math.min(len, d + dash);
    g.lineBetween(x1 + dx * d, y1 + dy * d, x1 + dx * e, y1 + dy * e);
  }
}
