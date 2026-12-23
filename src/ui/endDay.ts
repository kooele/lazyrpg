// End Day, the same in the city and out on the road (Make Camp): confirm the night's bill, end the day, then show what
// changed. Everything due is paid on the spot.
import Phaser from 'phaser';
import { GUILD } from '../data/guild';
import { drinkers, drinksSkipped, forecastNight } from '../game/city';
import { moraleOf } from '../game/condition';
import { isBonded, relationshipOf } from '../game/contracts';
import { isAway } from '../game/inventory';
import { markDirty, requireState } from '../game/session';
import { COLORS, HEIGHT, ScrollList, WIDTH, button, panel, text } from './widgets';

export interface EndDayOptions {
  /** Ends the day (endDay in the city, makeCamp on the road) and returns what happened. */
  run: () => string[];
  /** Redraws the scene once the day has ended, before the summary goes up over it. */
  refresh: () => void;
  /** Out on the road at a settlement: the travellers spend the night at its inn instead of camping. */
  inn?: boolean;
}

/**
 * Confirm End Day with its bill: tonight's food and lodging, payday, and contracts that lapse. When the party can't
 * pay it all, what goes unpaid and what that will cost, with a way to Manage Party (cheaper lodging, sell slaves)
 * before going ahead. Then the day ends and its summary is shown.
 */
export function endDayFlow(scene: Phaser.Scene, opts: EndDayOptions): void {
  const state = requireState();
  const f = forecastNight(state, { inn: opts.inn });
  const onRoad = !!state.travel;
  const short = f.shortfall > 0;
  const layer = scene.add.container(0, 0).setDepth(1000);
  layer.add(scene.add.rectangle(0, 0, WIDTH, HEIGHT, COLORS.shade, COLORS.shadeAlpha + 0.1).setOrigin(0).setInteractive());
  const W = 560;
  const X = WIDTH / 2 - W / 2;
  const lines = [`Tonight: ${f.upkeep} gold (lodging ${f.lodging} + food ${f.food}${f.inn ? ` + the inn ${f.inn}` : ''}).`];
  if (onRoad && !opts.inn) {
    lines.push(f.supplies.hungry
      ? `Those on the road camp and eat ${f.supplies.eaten} supplies; ${f.supplies.hungry} short, so some go hungry (Morale -${GUILD.travel.hungryMorale} more).`
      : `Those on the road camp and eat ${f.supplies.eaten} supplies.`);
  }
  if (f.payday && f.wages + f.taxes + f.loans) lines.push(`Tomorrow is payday: wages ${f.wages}${f.taxes ? ` + slave tax ${f.taxes}` : ''}${f.loans ? ` + residence loans ${f.loans}` : ''} gold${f.sponsor ? `, after your sponsor's ${f.sponsor}` : ''}.`);
  else if (f.payday && f.sponsor) lines.push(`Tomorrow is payday: your sponsor pays ${f.sponsor} gold.`);
  for (const l of f.lapses) lines.push(`${l.name}'s contract lapses tonight${l.owed ? `: final wages ${l.owed} gold` : ''}.`);
  if (f.income) lines.push(`Minor Quests and Marketplace sales bring in ${f.income} gold first.`);
  lines.push(short ? `You have ${f.gold} gold of the ${f.total} needed: ${f.shortfall} short.` : `In all: ${f.total} gold of your ${f.gold}.`);
  const effects: string[] = [];
  if (f.unfed) effects.push(`• No food or lodging is paid: everyone you house in the city goes without food and sleeps outside, and their Morale falls for it.`);
  for (const u of f.unpaid) {
    effects.push(`• ${u.name} goes unpaid (${u.due} gold): relationship ${GUILD.contract.relationshipUnpaid}${u.quits ? `, and they will quit${u.renown >= 1 ? ` (renown -${Math.round(u.renown)})` : ''}` : ''}.`);
  }
  for (const s of f.seized) effects.push(`• The city seizes ${s.name} for the slave market (tax ${s.tax} gold).`);
  for (const r of f.repossessed) effects.push(`• The Estate Office takes back the ${r.name} (loan payment ${r.due} gold)${r.back ? ` and pays you ${r.back} gold for it` : ''}.`);
  for (const u of f.unpaidFinal) effects.push(`• ${u.name} leaves without their final wages (${u.owed} gold)${u.renown >= 1 ? `: renown -${Math.round(u.renown)}` : ''}.`);
  const wrap = { wordWrap: { width: W - 48 } };
  const body = text(scene, X + 24, 0, lines.join('\n'), { fontSize: '14px', lineSpacing: 3, ...wrap });
  // Back from a quest and no round of drinks yet: the chance passes at End Day (in red, so it isn't missed).
  const who = drinksSkipped(state) ? drinkers(state).map((c) => c.name).join(', ') : '';
  const drinks = who ? text(scene, X + 24, 0, `No round of drinks yet after today's quest: ${who} will miss the Morale boost (Go for Drinks first).`, { fontSize: '14px', color: COLORS.bad, lineSpacing: 3, ...wrap }) : null;
  const warn = short ? text(scene, X + 24, 0, `If you end the day now:\n${effects.join('\n')}`, { fontSize: '14px', color: COLORS.bad, lineSpacing: 3, ...wrap }) : null;
  // The bill is mostly for those in the city, so Manage Party opens on their side (if anyone is there).
  const home = state.party.some((c) => !isAway(state, c));
  const hint = text(scene, X + 24, 0, !home ? 'Everyone is out on the road tonight.' : short
    ? 'In Manage Party you can move members to cheaper lodging or sell slaves to raise gold.'
    : `Set where each member${onRoad ? ' in the city' : ''} lodges in Manage Party.`, { fontSize: '13px', color: COLORS.dim, ...wrap });
  const H = 60 + body.height + 14 + (drinks ? drinks.height + 14 : 0) + (warn ? warn.height + 14 : 0) + hint.height + 20 + 46 + 20;
  const Y = Math.max(20, HEIGHT / 2 - H / 2);
  layer.add(panel(scene, X, Y, W, H));
  layer.add(text(scene, WIDTH / 2, Y + 16, short ? 'You can\'t pay everything that\'s due' : 'End the day?', { fontSize: '20px', color: COLORS.gold }).setOrigin(0.5, 0));
  body.setY(Y + 60);
  if (drinks) drinks.setY(body.y + body.height + 14);
  const above = drinks ?? body;
  if (warn) warn.setY(above.y + above.height + 14);
  hint.setY((warn ?? above).y + (warn ?? above).height + 14);
  layer.add([body, ...(drinks ? [drinks] : []), ...(warn ? [warn] : []), hint]);
  const by = Y + H - 66;
  const bw = (W - 48 - 24) / 3;
  layer.add(button(scene, X + 24, by, bw, 46, 'Manage Party', () => scene.scene.start('Party', { side: home ? 'city' : 'road' }), { fontSize: 15 }));
  layer.add(button(scene, X + 24 + bw + 12, by, bw, 46, 'Cancel', () => layer.destroy(), { fontSize: 15 }));
  layer.add(button(scene, X + 24 + (bw + 12) * 2, by, bw, 46, short ? 'End Day Anyway' : 'End Day', () => {
    layer.destroy();
    // Before the night: gold, everyone's Morale and contract members' and slaves' relationship, for the summary.
    const gold = state.gold;
    const before = state.party.map((c) => ({ id: c.id, name: c.name, morale: moraleOf(c), rel: isBonded(c) ? relationshipOf(c) : undefined }));
    const msgs = opts.run();
    markDirty();
    opts.refresh();
    daySummary(scene, onRoad, gold, before, msgs);
  }, { fontSize: 15, fill: short ? COLORS.fillDanger : COLORS.fillCool }));
}

/**
 * The summary after End Day: gold spent or earned, each member's Morale and each contract member's and slave's
 * relationship change over the night (or that they left), and everything that happened.
 */
function daySummary(scene: Phaser.Scene, onRoad: boolean, gold: number, before: { id: string; name: string; morale: number; rel?: number }[], msgs: string[]): void {
  const state = requireState();
  const layer = scene.add.container(0, 0).setDepth(1000);
  layer.add(scene.add.rectangle(0, 0, WIDTH, HEIGHT, COLORS.shade, COLORS.shadeAlpha + 0.1).setOrigin(0).setInteractive());
  const W = 600;
  const X = WIDTH / 2 - W / 2;
  layer.add(panel(scene, X, 40, W, HEIGHT - 80));
  layer.add(text(scene, WIDTH / 2, 54, `Day ${state.day} Begins${onRoad ? ' on the Road' : ''}`, { fontSize: '24px', color: COLORS.gold }).setOrigin(0.5, 0));
  const dGold = state.gold - gold;
  layer.add(text(scene, WIDTH / 2, 88, `Gold: ${gold} → ${state.gold} (${dGold >= 0 ? '+' : ''}${dGold})`, {
    fontSize: '14px', color: dGold < 0 ? COLORS.text : COLORS.good,
  }).setOrigin(0.5, 0));

  const items: { obj: Phaser.GameObjects.Container; height: number }[] = [];
  const add = (t: string, style: Phaser.Types.GameObjects.Text.TextStyle = {}) => {
    const obj = text(scene, 0, 0, t, { fontSize: '13px', wordWrap: { width: W - 60 }, lineSpacing: 2, ...style });
    items.push({ obj: scene.add.container(0, 0, [obj]), height: obj.height });
  };
  const change = (name: string, from: number, to: number) => {
    const d = Math.round(to) - Math.round(from);
    add(`  ${name}: ${Math.round(from)} → ${Math.round(to)}  (${d > 0 ? '+' : ''}${d})`, { color: d > 0 ? COLORS.good : d < 0 ? COLORS.bad : COLORS.dim });
  };
  // Morale: one line per member (food, lodging and the schedule move it every day).
  add('Morale', { fontSize: '15px', color: COLORS.gold });
  for (const b of before) {
    const now = state.party.find((c) => c.id === b.id);
    if (now) change(b.name, b.morale, moraleOf(now));
    else add(`  ${b.name}: Left the Party`, { color: COLORS.bad });
  }
  // Relationship: one line per contract member and slave.
  const bonds = before.filter((b) => b.rel !== undefined);
  if (bonds.length) {
    add('Relationships', { fontSize: '15px', color: COLORS.gold });
    for (const b of bonds) {
      const now = state.party.find((c) => c.id === b.id);
      if (!now || !isBonded(now)) {
        add(`  ${b.name}: Left the Party`, { color: COLORS.bad });
        continue;
      }
      change(b.name, b.rel!, relationshipOf(now));
    }
  }
  add('What Happened', { fontSize: '15px', color: COLORS.gold });
  if (!msgs.length) add('  A quiet night.', { color: COLORS.dim });
  for (const m of msgs) add(`• ${m}`);

  const list = new ScrollList(scene, X + 20, 116, W - 30, HEIGHT - 226, 4);
  list.root.setDepth(1001);
  list.setItems(items, 'top');
  layer.add(button(scene, WIDTH / 2 - 90, HEIGHT - 94, 180, 40, onRoad ? 'Travel On at Dawn' : 'Continue', () => {
    list.destroy();
    layer.destroy();
  }, { fontSize: 15 }));
}
