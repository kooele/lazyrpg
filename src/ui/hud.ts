// Shared bits for the Arch City screens: the status bar, rank badges, member labels.
import Phaser from 'phaser';
import { GUILD } from '../data/guild';
import type { Character, GameState, Rank } from '../data/types';
import { finances, isPayday, type FinanceLine } from '../game/city';
import { daysLeft, isContractMember, isPartyMember, slavePrice, slaveTax } from '../game/contracts';
import { nextRank, rankThreshold } from '../game/guild';
import { debugMode } from '../game/debug';
import { markDirty, session } from '../game/session';
import { COLORS, WIDTH, glowImage, strokeGlow, button, hex, numberDialog, panel, resizePanel, simpleGlow, text, usingTouch } from './widgets';

/** A small shield with the rank letter (glowing when large), `size` wide and a little taller. (x, y) is the top-left corner. */
export function rankBadge(scene: Phaser.Scene, x: number, y: number, rank: Rank, size = 26): Phaser.GameObjects.Container {
  const h = size * 1.12;
  const shield = [0, 0, size, 0, size, h * 0.58, size / 2, h, 0, h * 0.58].reduce<Phaser.Math.Vector2[]>(
    (pts, v, i, a) => (i % 2 ? pts : [...pts, new Phaser.Math.Vector2(v, a[i + 1])]), []);
  const bg = scene.add.graphics().fillStyle(COLORS.rank[rank], 1).fillPoints(shield, true)
    .lineStyle(1.5, COLORS.border, 1).strokePoints(shield, true);
  const t = text(scene, size / 2, h * 0.42, rank, { fontSize: `${Math.round(size * 0.62)}px`, color: COLORS.rankText, fontFamily: '"Cinzel", serif', fontStyle: 'bold' }).setOrigin(0.5);
  const c = scene.add.container(x, y, [bg, t]);
  // Only the large badges glow (headers, the guild's own): lists show many small ones, and each glow costs a little.
  if (size >= 30 && simpleGlow()) {
    const glow = scene.add.graphics();
    strokeGlow(glow, 1.5, (g) => g.strokePoints(shield, true));
    c.addAt(glow, 0);
  } else if (size >= 30) c.addAt(glowImage(scene, 0, 0, size, h, 1.5, shield), 0);
  return c;
}

export const MEMBER_LABEL: Record<string, string> = { main: 'Leader', contract: 'Contract', partyMember: 'Party Member', slave: 'Slave' };
/** Text color for a kind of member (memberKind). */
export function memberColor(kind: string): string {
  return kind === 'contract' ? COLORS.good : kind === 'partyMember' ? COLORS.info : kind === 'slave' ? COLORS.purple : COLORS.gold;
}

/** A member's kind for MEMBER_LABEL and memberColor: their contract type, or partyMember for a Party Member. */
export const memberKind = (c: Character) => (isPartyMember(c) ? 'partyMember' : c.contract?.type ?? 'main');

/** "Contract · 12 Days Left" etc. */
export function memberStatus(state: GameState, c: Character): string {
  const k = c.contract;
  if (!k) return '';
  if (isPartyMember(c)) return `Party Member · ${c.contract.basePay}g/wk + ${c.contract.lootPct}%`;
  if (isContractMember(c)) {
    const left = daysLeft(c.contract, state.day);
    return `Contract · ${left > 0 ? `${left} Day${left === 1 ? '' : 's'} Left` : 'Contract Ended!'}`;
  }
  if (k.type === 'slave') return `Slave · Value ${Math.round(slavePrice(c, k.obedience))}g · Tax ${slaveTax(c)}g/wk`;
  return 'Leader · Permanent';
}

/** Where the header's swap button (top right) goes: the world map's side, or the city's. */
export interface HeaderSwap {
  to: 'map' | 'city';
  /** What it's called on hover (missing: the world map, or the city). */
  name?: string;
  go: () => void;
}

/**
 * The status bar along the top of every city screen. With `onMenu`, a ☰ menu button sits at its left; with `swap`, a
 * square button at its right switches between the city screen and the world map.
 */
export function cityHeader(scene: Phaser.Scene, state: GameState, title: string, onMenu?: () => void, swap?: HeaderSwap): void {
  panel(scene, 0, 0, WIDTH, 64, COLORS.header);
  const left = onMenu ? 64 : 20;
  if (onMenu) button(scene, 12, 12, 40, 40, '☰', onMenu, { fontSize: 22 });
  // The title shrinks until it fits left of the party's badge.
  const head = text(scene, left, 10, title, { fontSize: '28px', color: COLORS.gold });
  for (let size = 26; head.width > 320 - left && size >= 16; size -= 2) head.setFontSize(size).setY(10 + (28 - size) / 2);
  const sub = `${GUILD.city}  ·  Day ${state.day} (week ${Math.ceil(state.day / 7)})`;
  text(scene, left + 2, 42, sub, { fontSize: '13px', color: COLORS.dim });
  // Right: the swap button, then gold and a Finances button (the day's net) that opens the full breakdown.
  const right = swap ? WIDTH - 12 - 40 - 12 : WIDTH - 20;
  if (swap) swapButton(scene, WIDTH - 12 - 40, 12, swap);
  const debug = debugMode();
  const gold = text(scene, right, 6, `${state.gold} Gold${debug ? ' ✎' : ''}`, { fontSize: '20px', color: COLORS.gold }).setOrigin(1, 0);
  if (debug) debugEdit(scene, gold, 'Set the party\'s gold:', state.gold, (n) => (state.gold = n));
  const f = finances(state);
  const FW = 190;
  button(scene, right - FW, 34, FW, 24, `Finances: ${f.net >= 0 ? '+' : '−'}${Math.abs(f.net)}g/day ▾`, () => financesPanel(scene, state), {
    fontSize: 12, fill: COLORS.panel,
  });
  // Middle: the party, with an "unsaved" tag beside its name, and its rank and renown underneath.
  rankBadge(scene, 330, 16, state.rank, 32);
  const name = text(scene, 372, 12, state.partyName, { fontSize: '15px' });
  const tags = [session.dirty ? 'Unsaved' : '', debug ? 'Debug Mode' : ''].filter(Boolean).join(' · ');
  if (tags) text(scene, name.x + name.width + 8, 15, tags, { fontSize: '11px', color: COLORS.dim, fontStyle: 'italic' });
  const up = nextRank(state.rank);
  const below = state.renown < rankThreshold(state.rank);
  const renown = `Renown ${Math.round(state.renown)}${up ? `/${rankThreshold(up)}` : ''}${below ? ` · Below ${state.rank} (${rankThreshold(state.rank)})!` : ''}`;
  const room = right - Math.max(FW, gold.width) - 16 - 372;
  const line = text(scene, 372, 34, `${state.rank}-Rank Party · ${renown}${debug ? ' ✎' : ''}`, { fontSize: '12px', color: below ? COLORS.bad : COLORS.dim, wordWrap: { width: Math.max(120, room) } });
  if (debug) debugEdit(scene, line, 'Set the party\'s renown:', Math.round(state.renown), (n) => (state.renown = n));
}

/** The square swap button: a folded map (to the world map) or a walled city (to the city screen), named on hover. */
function swapButton(scene: Phaser.Scene, x: number, y: number, swap: HeaderSwap): void {
  const S = 40;
  const name = swap.name ?? (swap.to === 'map' ? 'World Map' : GUILD.city);
  let hint: Phaser.GameObjects.Text | null = null;
  const b = button(scene, x, y, S, S, '', swap.go, {
    onHover: () => {
      hint ??= text(scene, x + S, y + S + 6, name, { fontSize: '12px', color: COLORS.text, backgroundColor: '#000000b0', padding: { x: 6, y: 3 } })
        .setOrigin(1, 0).setDepth(950);
    },
    onOut: () => {
      hint?.destroy();
      hint = null;
    },
  });
  const g = scene.add.graphics();
  const c = hex(COLORS.text);
  g.lineStyle(2, c, 1);
  if (swap.to === 'map') {
    // A map folded in three, with a route across it.
    const pts = [8, 11, 16, 8, 24, 11, 32, 8, 32, 29, 24, 32, 16, 29, 8, 32];
    g.beginPath();
    g.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    g.closePath();
    g.strokePath();
    g.lineBetween(16, 8, 16, 29).lineBetween(24, 11, 24, 32);
    g.fillStyle(c, 1).fillCircle(12, 24, 1.6).fillCircle(20, 17, 1.6).fillCircle(28, 21, 1.6);
  } else {
    // A city wall between two towers, with a gate.
    g.strokeRect(7, 14, 7, 18).strokeRect(26, 14, 7, 18).strokeRect(14, 19, 12, 13);
    for (const tx of [7, 26]) g.lineBetween(tx, 14, tx, 11).lineBetween(tx + 3.5, 14, tx + 3.5, 11).lineBetween(tx + 7, 14, tx + 7, 11);
    g.fillStyle(c, 1).fillRect(18, 25, 4, 7);
  }
  b.add(g);
}

/** Debug mode: clicking `t` asks for a new value, sets it, and redraws the screen. */
function debugEdit(scene: Phaser.Scene, t: Phaser.GameObjects.Text, message: string, value: number, set: (n: number) => void): void {
  t.setInteractive({ useHandCursor: true });
  t.on('pointerup', () => numberDialog(scene, message, value, (n) => {
    set(n);
    markDirty();
    scene.scene.restart();
  }));
}

/**
 * The Finances panel (from the header's Finances button): the next End Day's income (odd jobs, Marketplace sales) and
 * expenses (food, lodging), the daily net, and payday's wages, slave tax and residence loans. Click anywhere to close.
 */
export function financesPanel(scene: Phaser.Scene, state: GameState): void {
  const f = finances(state);
  const layer = scene.add.container(0, 0).setDepth(4000);
  const shadow = scene.add.rectangle(0, 0, WIDTH, 2000, COLORS.shade, COLORS.shadeAlpha * 0.6).setOrigin(0).setInteractive();
  shadow.on('pointerup', () => layer.destroy());
  layer.add(shadow);
  const W = 380;
  const X = WIDTH - W - 12;
  const box = panel(scene, X, 66, W, 100).setInteractive();
  layer.add(box);
  let y = 76;
  const add = (o: Phaser.GameObjects.GameObject) => layer.add(o);
  const heading = (t: string, note = '') => {
    add(text(scene, X + 14, y, t, { fontSize: '14px', color: COLORS.gold }));
    if (note) add(text(scene, X + W - 14, y + 2, note, { fontSize: '11px', color: COLORS.dim }).setOrigin(1, 0));
    y += 22;
  };
  const money = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}g`;
  const row = (l: FinanceLine) => {
    add(text(scene, X + 22, y, l.label, { fontSize: '13px' }));
    add(text(scene, X + 120, y + 1, l.detail, { fontSize: '11px', color: COLORS.dim, wordWrap: { width: 190 } }));
    add(text(scene, X + W - 14, y, money(l.amount), { fontSize: '13px', color: l.amount > 0 ? COLORS.good : l.amount < 0 ? COLORS.bad : COLORS.dim }).setOrigin(1, 0));
    y += 20;
  };
  const total = (label: string, n: number) => {
    const g = scene.add.graphics().lineStyle(1, COLORS.border, 1).lineBetween(X + 14, y + 1, X + W - 14, y + 1);
    add(g);
    y += 5;
    add(text(scene, X + 22, y, label, { fontSize: '13px', fontStyle: 'bold' }));
    add(text(scene, X + W - 14, y, money(n), { fontSize: '13px', fontStyle: 'bold', color: n > 0 ? COLORS.good : n < 0 ? COLORS.bad : COLORS.text }).setOrigin(1, 0));
    y += 26;
  };
  add(text(scene, X + 14, y, 'Finances', { fontSize: '18px', color: COLORS.gold }));
  add(text(scene, X + W - 14, y + 4, `${state.gold} Gold`, { fontSize: '13px', color: COLORS.gold }).setOrigin(1, 0));
  y += 30;
  heading('Income', 'at the next End Day');
  f.income.forEach(row);
  heading('Expenses', 'every day');
  f.expenses.forEach(row);
  total('Net per Day', f.net);
  heading('Payday', isPayday(state.day) ? 'paid tonight' : `in ${f.paydayIn} day${f.paydayIn === 1 ? '' : 's'}`);
  f.weekly.forEach(row);
  total('Due on Payday', f.weekly.reduce((s, l) => s + l.amount, 0));
  if (f.stall.items) {
    add(text(scene, X + 14, y, `On sale at the Marketplace: ${f.stall.items} item${f.stall.items === 1 ? '' : 's'} worth ${f.stall.gold} gold.`, { fontSize: '11px', color: COLORS.dim, wordWrap: { width: W - 28 } }));
    y += 20;
  }
  add(text(scene, X + 14, y, usingTouch() ? 'Tap anywhere to close.' : 'Click anywhere to close.', { fontSize: '11px', color: COLORS.dim }));
  y += 18;
  resizePanel(box, W, y - 66 + 6);
}
