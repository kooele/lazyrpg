import Phaser from 'phaser';
import { gainFor, incomeFor } from '../game/campaign';
import { objectiveOf, terrainText } from '../game/objective';
import { GUILD } from '../data/guild';
import { ENEMIES } from '../data/enemies';
import { HUMANOIDS } from '../art/unitArt';
import { SPECIAL_QUEST_TYPES, type GameState, type Quest, type QuestReport } from '../data/types';
import { SKULL_TIER, dangerRating, expectedEnemies, groupLabel, payRating, pluralName } from '../game/board';
import { titleCase } from '../game/titleCase';
import { requireState } from '../game/session';
import { BODY_FONT_SCALE } from './theme';
import { rankBadge } from './hud';
import { ART_H, COLORS, MONSTER_W, Tooltip, bakeGraphics, fittedList, hex, monsterKey, panel, text } from './widgets';

/** A quest card's size: two side by side fill a row of the quest boards (Adventurer Guild, Hunter's Guild). */
export const QUEST_CARD_W = 452;
export const QUEST_CARD_H = 132;

/**
 * One foe on a quest card: a small copy of the enemy type's battle art for monsters, or a drawn head badge
 * for foes that are people in battle (see humanBadge).
 */
function foeIcon(scene: Phaser.Scene, box: Phaser.GameObjects.Container, g: Phaser.GameObjects.Graphics, cx: number, y: number, allowed: boolean, type: string): void {
  const kind = ENEMIES[type]?.art.kind ?? 'human';
  const key = monsterKey(type);
  if (kind !== 'human' && scene.textures.exists(key)) {
    const h = 22; // small enough that big creatures (trolls, wyverns) stay clear of the title above
    const img = scene.add.image(cx, y + 8, key).setOrigin(0.5, 76 / ART_H).setDisplaySize(MONSTER_W * (h / ART_H), h).setFlipX(true);
    if (!allowed) img.setTint(0x6d7286);
    box.add(img);
    return;
  }
  humanBadge(g, cx, y, type, allowed);
}

type Badge = 'goblin' | 'orc' | 'skeleton' | 'bandit' | 'soldier' | 'hood' | 'lizard' | 'beast' | 'dead' | 'vampire' | 'darkKnight';

/**
 * Which head badge a foe drawn as a person gets, from its body model and kind: goblinoids, orcs and their kin, kobolds
 * and lizardfolk, gnolls and bugbears, the bony dead, the walking dead, vampires, death knights, outlaws, soldiers and
 * knights, or a dark hood (cultists and the rest).
 */
function badgeOf(type: string): Badge {
  const def = ENEMIES[type];
  const m = def?.art.models?.[0]?.[0] ?? '';
  if (m === 'k' || m === 'l') return 'lizard';
  if (m === 'n' || m === 'r') return 'beast';
  if (m === 'z' || m === 'h' || m === 'w') return 'dead';
  if (m === 'v') return 'vampire';
  if (m === 'd') return 'darkKnight';
  if (def?.category === 'tribe') return m === 'o' ? 'orc' : 'goblin';
  if (def?.category === 'undead') return m === 's' ? 'skeleton' : 'hood';
  if (type === 'cultist' || type === 'necromancer') return 'hood';
  if (m === 'b') return 'bandit';
  return m === 'm' || m === 'f' ? 'soldier' : 'hood';
}

/** A colour of the foe's first body model (its skin, eyes...) as a number, or `fallback`. */
function modelColor(type: string, key: string, fallback: number): number {
  const v = (HUMANOIDS[ENEMIES[type]?.art.models?.[0] ?? ''] as Record<string, unknown> | undefined)?.[key];
  return typeof v === 'string' ? parseInt(v.slice(1), 16) : fallback;
}

/** `v` blended toward white by `f`. */
function lighten(v: number, f: number): number {
  return [16, 8, 0].reduce((out, sh) => out | (Math.round(((v >> sh) & 255) * (1 - f) + 255 * f) << sh), 0);
}

/** A head badge for foes drawn as people in battle: goblins, bandits, skeletons, orcs, the dead and the rest (see badgeOf). */
function humanBadge(g: Phaser.GameObjects.Graphics, cx: number, y: number, type: string, allowed: boolean): void {
  const c = (v: number) => (allowed ? v : 0x6d7286);
  const eyes = (col: number, dy = 0) => g.fillStyle(c(col), 1).fillCircle(cx - 2.3, y - 0.5 + dy, 1.2).fillCircle(cx + 2.3, y - 0.5 + dy, 1.2);
  switch (badgeOf(type)) {
    case 'goblin': // long pointed ears, in the model's skin (green goblins, orange hobgoblins)
      g.fillStyle(c(modelColor(type, 'skin', 0x6fae4a)), 1).fillTriangle(cx - 5, y - 2, cx - 4, y + 1, cx - 11, y - 5).fillTriangle(cx + 5, y - 2, cx + 4, y + 1, cx + 11, y - 5);
      g.fillEllipse(cx, y, 11, 12);
      eyes(0xffe27a);
      g.fillStyle(0x181c2b, 1).fillRect(cx - 2.5, y + 3, 5, 1.2);
      break;
    case 'bandit': // hood and a red face mask
      g.fillStyle(c(0x5a4636), 1).fillTriangle(cx - 7, y + 7, cx + 7, y + 7, cx, y - 9);
      g.fillEllipse(cx, y + 1, 12, 13);
      g.fillStyle(c(0xd8a882), 1).fillEllipse(cx, y + 1, 8, 9);
      g.fillStyle(c(0x2a2a30), 1).fillRect(cx - 4, y - 1.5, 8, 2.5);
      g.fillStyle(c(0xb03a2e), 1).fillRect(cx - 4, y + 2, 8, 3.5);
      break;
    case 'skeleton': // greenish bone under a rusted helmet, with green eyes (unlike the danger skulls)
      g.fillStyle(c(0xbfc6a4), 1).fillEllipse(cx, y + 0.5, 10, 10);
      g.fillRect(cx - 2.8, y + 3.5, 5.6, 3.5);
      g.fillStyle(c(0x6a4a32), 1).fillEllipse(cx, y - 3.5, 13, 7).fillRect(cx - 7, y - 2.5, 14, 2);
      g.fillStyle(c(0x8a6a4a), 1).fillRect(cx - 0.8, y - 7, 1.6, 4);
      g.fillStyle(0x0e1018, 1).fillEllipse(cx - 2.2, y + 0.8, 3, 3).fillEllipse(cx + 2.2, y + 0.8, 3, 3);
      g.fillStyle(c(0x7dff8a), 1).fillCircle(cx - 2.2, y + 0.8, 0.9).fillCircle(cx + 2.2, y + 0.8, 0.9);
      g.fillStyle(0x0e1018, 1).fillRect(cx - 1.6, y + 5, 0.8, 2).fillRect(cx + 0.8, y + 5, 0.8, 2);
      break;
    case 'orc': // square head in the model's skin, dark brow, tusks
      g.fillStyle(c(modelColor(type, 'skin', 0x6f8a4a)), 1).fillRoundedRect(cx - 6.5, y - 6, 13, 13, 4);
      g.fillStyle(c(0x3a3a2a), 1).fillRect(cx - 6.5, y - 6, 13, 3);
      eyes(0xff5a3a);
      g.fillStyle(c(0xf0ead0), 1).fillTriangle(cx - 4, y + 4, cx - 2.5, y + 4, cx - 3.2, y + 1).fillTriangle(cx + 2.5, y + 4, cx + 4, y + 4, cx + 3.2, y + 1);
      break;
    case 'soldier': // a steel helmet with a nose guard over a plain face
      g.fillStyle(c(0xd8a882), 1).fillEllipse(cx, y + 1.5, 10, 11);
      g.fillStyle(c(0x9aa3b0), 1).fillEllipse(cx, y - 3, 13, 9).fillRect(cx - 6.5, y - 3, 13, 2.5);
      g.fillRect(cx - 0.8, y - 1, 1.6, 4);
      eyes(0x181c2b, 0.5);
      break;
    case 'lizard': { // a scaly head with a broad snout and slit eyes (kobolds, lizardfolk)
      const skin = c(modelColor(type, 'skin', 0x5f8a50));
      g.fillStyle(skin, 1).fillEllipse(cx, y - 0.5, 11, 11);
      g.fillStyle(allowed ? lighten(skin, 0.25) : skin, 1).fillEllipse(cx, y + 3, 8.5, 5);
      g.fillStyle(c(0xf0c020), 1).fillCircle(cx - 2.4, y - 1.6, 1.4).fillCircle(cx + 2.4, y - 1.6, 1.4);
      g.fillStyle(0x181c2b, 1).fillRect(cx - 2.7, y - 2.8, 0.6, 2.4).fillRect(cx + 2.1, y - 2.8, 0.6, 2.4);
      break;
    }
    case 'beast': { // round ears and a furry muzzle with a big dark nose (gnolls, bugbears)
      const skin = c(modelColor(type, 'skin', 0x8a5a32));
      g.fillStyle(skin, 1).fillCircle(cx - 4.4, y - 4.6, 2.6).fillCircle(cx + 4.4, y - 4.6, 2.6);
      g.fillEllipse(cx, y, 11, 11);
      g.fillStyle(allowed ? lighten(skin, 0.35) : skin, 1).fillEllipse(cx, y + 2.6, 6.5, 4.6);
      g.fillStyle(0x181c2b, 1).fillEllipse(cx, y + 1.3, 2.6, 1.7);
      eyes(0x181c2b, -1);
      break;
    }
    case 'dead': // a bald, grey-green head with pale or glowing eyes (zombies, ghouls, wights)
      g.fillStyle(c(modelColor(type, 'skin', 0x98a886)), 1).fillEllipse(cx, y, 10.5, 11.5);
      eyes(modelColor(type, 'eyes', 0xe8e4d4));
      g.fillStyle(0x181c2b, 1).fillEllipse(cx, y + 3.6, 2.6, 1.8);
      break;
    case 'vampire': // a pale face under black hair, red eyes, a high collar
      g.fillStyle(c(0x8a1a2a), 1).fillTriangle(cx - 8, y + 8, cx - 3, y + 6, cx - 7, y - 2).fillTriangle(cx + 8, y + 8, cx + 3, y + 6, cx + 7, y - 2);
      g.fillStyle(c(0xe8dfe2), 1).fillEllipse(cx, y + 1, 9.5, 10.5);
      g.fillStyle(c(0x1a181c), 1).fillEllipse(cx, y - 3.4, 11, 6).fillTriangle(cx - 2, y - 2, cx + 2, y - 2, cx, y + 0.5);
      eyes(0xe0302a, 1);
      break;
    case 'darkKnight': // a dark closed helm with horns and a glowing visor slit
      g.fillStyle(c(0x3a3438), 1).fillTriangle(cx - 5, y - 4, cx - 3, y - 6, cx - 8, y - 10).fillTriangle(cx + 5, y - 4, cx + 3, y - 6, cx + 8, y - 10);
      g.fillStyle(c(0x5a5e68), 1).fillRoundedRect(cx - 6, y - 6, 12, 13, 4);
      g.fillStyle(0x0e1018, 1).fillRect(cx - 4.5, y - 1.2, 9, 2).fillRect(cx - 0.8, y - 1.2, 1.6, 6);
      g.fillStyle(c(0x7ae0ff), 1).fillCircle(cx - 2.6, y - 0.2, 0.8).fillCircle(cx + 2.6, y - 0.2, 0.8);
      break;
    default: // any other people (cultists and the rest): a dark hood with red eyes
      g.fillStyle(c(0x3a2f4a), 1).fillTriangle(cx - 7, y + 8, cx + 7, y + 8, cx, y - 9);
      g.fillEllipse(cx, y + 1, 12, 12);
      g.fillStyle(0x0a0a12, 1).fillEllipse(cx, y + 1.5, 8, 8);
      eyes(0xff4a3a, 1.5);
  }
}

/**
 * A quest's foes at a glance: an icon per enemy (`types`, one entry per enemy, the leader first), and skulls for how
 * hard it is on one scale for the whole game (right): `danger` 0.5-5 as white skulls, 5.5-10 as red ones over them,
 * 10.5-15 as black ones over those (S rank), and past 15 the number in front.
 */
function questIcons(scene: Phaser.Scene, x: number, y: number, enemies: number, danger: number, cardW: number, allowed: boolean, types: string[]): Phaser.GameObjects.Container {
  const box = scene.add.container(0, 0);
  // Drawn off the display list, then baked into a texture once everything is drawn (see bakeGraphics).
  const g = scene.make.graphics({}, false);
  // Up to MAX_ICONS icons fit before the skulls; a bigger group shows the rest as "+N".
  const MAX_ICONS = 14;
  const shown = Math.min(enemies, enemies > MAX_ICONS ? MAX_ICONS - 1 : MAX_ICONS);
  for (let i = 0; i < shown; i++) foeIcon(scene, box, g, x + 9 + i * 16, y, allowed, types[i % types.length]);
  if (shown < enemies) box.add(text(scene, x + 3 + shown * 16, y, `+${enemies - shown}`, { fontSize: '12px', color: allowed ? COLORS.text : COLORS.dim }).setOrigin(0, 0.5));
  // Skulls: white up to `danger` (in halves) for 0.5-5, then red laid over them for 5.5-10 and black over those
  // for 10.5-15 (rimmed, with glowing eyes); the rest dark.
  const fromX = cardW - 12 - SKULL_TIER * 18;
  const white = !allowed ? hex(COLORS.faint) : 0xf3ead2;
  const red = !allowed ? 0x7a6470 : 0xe0503c;
  const black = 0x0c0d12;
  const dark = COLORS.panelDeep;
  const skull = (cx: number, color: number, half: boolean) => {
    // A thin rim keeps bone-white skulls apart from a light card.
    g.lineStyle(1, COLORS.border, 0.8);
    if (half) g.beginPath().arc(cx, y - 1, 6.5, Math.PI / 2, (3 * Math.PI) / 2).strokePath();
    else g.strokeCircle(cx, y - 1, 6.5);
    if (half) {
      g.fillStyle(color, 1).slice(cx, y - 1, 6, Math.PI / 2, (3 * Math.PI) / 2).fillPath();
      g.fillRect(cx - 3.5, y + 2, 3.5, 5);
    } else {
      g.fillStyle(color, 1).fillCircle(cx, y - 1, 6);
      g.fillRect(cx - 3.5, y + 2, 7, 5);
    }
  };
  const T = SKULL_TIER;
  for (let i = 0; i < T; i++) {
    const cx = fromX + 8 + i * 18;
    const w = danger - i; // white: 1+ whole, 0.5 left half
    const r = danger - T - i; // red over it: 1+ whole, 0.5 left half
    const k = danger - 2 * T - i; // black over that
    skull(cx, w >= 1 ? white : dark, false);
    if (w === 0.5) skull(cx, white, true);
    if (r >= 1) skull(cx, red, false);
    else if (r === 0.5) skull(cx, red, true);
    if (k >= 0.5) {
      // A light rim so black reads on the dark card.
      g.lineStyle(1.5, red, 1);
      if (k >= 1) g.strokeCircle(cx, y - 1, 6.5);
      else g.beginPath().arc(cx, y - 1, 6.5, Math.PI / 2, (3 * Math.PI) / 2).strokePath();
      skull(cx, black, k < 1);
    }
    // Eyes: dark, glowing red in black skulls (a half black skull has one).
    g.fillStyle(k >= 0.5 ? red : 0x181c2b, 1).fillCircle(cx - 2.3, y - 1.5, 1.7);
    g.fillStyle(k >= 1 ? red : 0x181c2b, 1).fillCircle(cx + 2.3, y - 1.5, 1.7);
    g.fillStyle(0x181c2b, 1).fillRect(cx - 2, y + 4.5, 1, 2.5).fillRect(cx + 1, y + 4.5, 1, 2.5);
  }
  // Past the third tier: the number of skulls in front of them.
  if (danger > 3 * T) box.add(text(scene, fromX - 2, y, `${String(Math.floor(danger))}${danger % 1 ? '½' : ''}`, { fontSize: '12px', color: allowed ? COLORS.bad : COLORS.dim }).setOrigin(1, 0.5));
  // Badges reach from x - 3 (goblin ears) to the last skull at cardW - 16, and y - 9 to y + 8.
  box.addAt(bakeGraphics(scene, g, { x: x - 4, y: y - 11, w: cardW - x + 4, h: 22 }), 0);
  return box;
}

/** What a quest pays, for show: "540 Gold", or for the hunts "Bounties: Up to 540 Gold" and "Treasure: Up to 540 Gold" (all they can bring home). */
export function payText(state: GameState, q: Quest): string {
  if (q.worth === undefined) return `${incomeFor(state, q.reward)} Gold`;
  return `${q.type === 'bounty' ? 'Bounties' : 'Treasure'}: ${q.worth ? `Up to ${incomeFor(state, q.worth)} Gold` : 'None'}`;
}

/** What a hunt brought home, for its report: "Bounties: 160 of 540 Gold", "Treasure: 430 of 540 Gold". */
export const prizeText = (r: Pick<QuestReport, 'prize' | 'type'>) => `${r.type === 'bounty' ? 'Bounties' : 'Treasure'}: ${r.prize!.got} of ${r.prize!.full} Gold`;

/**
 * A quest on a board: rank, type (its tooltip has the full notice), title, foes and danger, journey and expiry, gold
 * and renown. The bottom right is left for the board's own action (Accept, Claim, or why not), which the caller adds
 * to the returned container. `allowed`: drawn as one the party can take (otherwise greyed out).
 */
export function questCard(scene: Phaser.Scene, tip: Tooltip, q: Quest, x: number, y: number, allowed: boolean): Phaser.GameObjects.Container {
  const state = requireState();
  const W = QUEST_CARD_W;
  const c = scene.add.container(x, y);
  c.add(panel(scene, 0, 0, W, QUEST_CARD_H, allowed ? COLORS.panel : COLORS.panelLocked));
  if (q.promotion) c.add(scene.add.rectangle(0, 0, W, QUEST_CARD_H).setOrigin(0).setStrokeStyle(2, COLORS.accent));
  // A special quest (Hunter's Guild) has no rank: its title starts at the edge.
  const special = SPECIAL_QUEST_TYPES.includes(q.type);
  const TX = special ? 10 : 44;
  if (!special) c.add(rankBadge(scene, 10, 10, q.rank, 26));
  // The quest's type, top right; its tooltip has the full notice.
  const obj = objectiveOf(q);
  const tag = text(scene, W - 10, 12, `${obj.name} ⓘ`, { fontSize: '12px', color: allowed ? COLORS.gold : COLORS.dim }).setOrigin(1, 0).setInteractive();
  const notice = `${q.title}\n\n${q.description}\n\n${obj.name}: ${obj.goal(q)}\n\nTerrain: ${terrainText(q)}\n\n${q.worth === undefined ? `Below ${Math.round(GUILD.questTypes.failBelow * 100)}% of the reward, the quest fails.` : 'Special quests pay no gold and earn no renown.'}`;
  tag.on('pointerover', () => tip.show(notice));
  tag.on('pointerout', () => tip.hide());
  c.add(tag);
  // The title on one line: smaller, then cut short (the tooltip has it whole) when it doesn't fit.
  const room = W - TX - tag.width - 18;
  const title = text(scene, TX, 11, q.title, { fontSize: '16px', color: allowed ? COLORS.text : COLORS.dim });
  if (title.width > room) title.setFontSize(`${Math.round(14 * BODY_FONT_SCALE)}px`).setY(13);
  if (title.width > room) {
    let t = q.title;
    while (t.length > 4 && title.width > room) title.setText(`${(t = t.slice(0, -1)).trimEnd()}…`);
    title.setInteractive().on('pointerover', () => tip.show(notice)).on('pointerout', () => tip.hide());
  }
  c.add(title);
  // The foes at a glance: an icon per enemy expected, and skulls (white, then red, then black) for how hard the quest is.
  const enemies = expectedEnemies(q);
  const danger = dangerRating(q);
  const each = Object.entries(q.mix ?? {}).flatMap(([t, n]) => Array<string>(n).fill(t));
  c.add(questIcons(scene, special ? 16 : TX, 40, enemies, danger, W, allowed, each.length ? each : ['bandit']));
  // Two short lines: who they'll meet, and how long it takes and stays up.
  const ink = allowed ? COLORS.text : COLORS.dim;
  const group = titleCase(groupLabel(q));
  const foes = Object.entries(q.mix ?? {}).filter(([, n]) => n > 0).map(([t, n]) => `${n} ${n === 1 ? ENEMIES[t]?.name ?? t : pluralName(t)}`);
  c.add(fittedList(scene, 10, 56, foes, 1, { fontSize: '12px', color: ink, wordWrap: { width: W - 20 } },
    (shown, hidden) => `Foes: ${shown.join(', ')}${hidden ? ` +${hidden} More` : ''}${group ? ` · ${group}` : ''}`,
    'Foes: Unknown'));
  const left = q.expires - state.day;
  const expiry = q.promotion ? 'Open' : left <= 0 ? 'Today' : `${left} Day${left === 1 ? '' : 's'}`;
  c.add(text(scene, 10, 74, `Journey: ${q.days ? `${q.days} Day${q.days === 1 ? '' : 's'}` : 'In the City'} · Expiry: ${expiry}`, { fontSize: '12px', color: COLORS.dim }));
  const gold = text(scene, 10, 98, payText(state, q), { fontSize: '17px', color: COLORS.gold });
  c.add(gold);
  const pay = q.worth === undefined ? payRating(q) : 'fair';
  if (pay !== 'fair') c.add(text(scene, 100, 104, pay === 'generous' ? 'Generous Pay' : 'Poor Pay', { fontSize: '12px', color: pay === 'generous' ? COLORS.good : COLORS.bad }));
  // Special quests (Hunter's Guild) earn no renown.
  if (!special) c.add(text(scene, 196, 104, `Renown +${gainFor(state, q.renown)}`, { fontSize: '12px', color: COLORS.dim }));
  return c;
}
