import Phaser from 'phaser';
import { GUILD } from '../data/guild';
import { RANKS, type Quest } from '../data/types';
import { questFought } from '../game/board';
import { claimBlock, claimCost, claimSpecialQuest, specialOffers } from '../game/huntersGuild';
import { markDirty, requireState, session } from '../game/session';
import { cityHeader } from '../ui/hud';
import { QUEST_CARD_H, QUEST_CARD_W, questCard } from '../ui/questCard';
import { COLORS, HEIGHT, ScrollList, Tooltip, WIDTH, button, clearScene, setupCamera, text, toast, type ScrollItem } from '../ui/widgets';

/**
 * The Hunter's Guild: special quests (Bounty Hunts and Treasure Hunts) that never reach the Adventurer Guild's board.
 * The party claims one for renown; it earns none.
 */
export class HuntersGuildScene extends Phaser.Scene {
  private tip!: Tooltip;

  constructor() {
    super('HuntersGuild');
  }

  create(): void {
    if (!session.state) {
      this.scene.start('MainMenu');
      return;
    }
    setupCamera(this);
    this.input.keyboard?.on('keydown-ESC', () => this.scene.start('City'));
    this.render();
  }

  private render(): void {
    clearScene(this);
    this.tip = new Tooltip(this);
    const state = requireState();
    const H = GUILD.huntersGuild;
    cityHeader(this, state, "Hunter's Guild");
    button(this, WIDTH - 176, 74, 160, 34, `Back to ${GUILD.city}`, () => this.scene.start('City'), { fontSize: 14 });
    const every = H.newEveryDays === 1 ? 'every day' : `every ${H.newEveryDays} days`;
    text(this, 20, 76, `The hunters hand out the jobs that never reach the Adventurer Guild's board: Bounty Hunts and Treasure Hunts. Claiming one costs renown, and it earns none. Up to ${H.offers} on offer, a new one ${every}, each for ${H.staysDays} days.`, {
      fontSize: '13px', wordWrap: { width: WIDTH - 220 },
    });
    const status = state.quest
      ? questFought(state) ? `Fought: ${state.quest.title}. It's completed once the party is back in ${GUILD.city}; take the next quest then.` : `Accepted: ${state.quest.title}. ${state.travel ? 'The party is out on the road.' : 'Set out from the city screen.'}`
      : `Your party is ${state.rank} rank and has ${Math.floor(state.renown)} renown.`;
    text(this, 20, 124, status, { fontSize: '14px', color: state.quest ? COLORS.gold : COLORS.text });
    if (state.quest && !state.travel) button(this, WIDTH - 196, 116, 180, 34, 'Set Out Now', () => this.scene.start('City'), { fill: COLORS.fillDanger, fontSize: 14 });

    const offers = specialOffers(state);
    const list = new ScrollList(this, 16, 158, WIDTH - 32, HEIGHT - 174, 8, 'hunters');
    const rows: ScrollItem[] = [];
    // Rows are built as they scroll into view (docs/performance.md).
    for (let i = 0; i < offers.length; i += 2) {
      const pair = offers.slice(i, i + 2);
      rows.push({ height: QUEST_CARD_H, make: () => {
        const row = this.add.container(0, 0);
        pair.forEach((q, k) => row.add(this.card(q, k * 464, 0)));
        return row;
      } });
    }
    list.setItems(rows, 'keep');
    if (!offers.length) text(this, WIDTH / 2, 320, `No special quests on offer. A new one comes in ${every}.`, { color: COLORS.dim }).setOrigin(0.5);
  }

  /** An offer: Claim for renown, or why the party can't. */
  private card(q: Quest, x: number, y: number): Phaser.GameObjects.Container {
    const state = requireState();
    const block = claimBlock(state, q.id);
    const cost = claimCost(q);
    // Greyed out for what the party can't change today (its rank, its renown); not for the quest it already has.
    const rankOk = RANKS.indexOf(q.rank) >= RANKS.indexOf(state.rank);
    const affordable = state.renown >= cost;
    const c = questCard(this, this.tip, q, x, y, rankOk && affordable);
    const W = QUEST_CARD_W;
    const label = !rankOk ? `Requires ${q.rank} Rank` : !affordable ? `Needs ${cost} Renown` : `Claim: ${cost} Renown`;
    c.add(button(this, W - 160, 92, 150, 32, label, () => {
      this.tip.hide();
      const err = claimSpecialQuest(state, q.id);
      if (err) return toast(this, err, COLORS.bad);
      markDirty();
      this.render();
      toast(this, `You claimed "${q.title}". Set out from the city screen when ready.`);
    }, {
      enabled: !block, fontSize: 13,
      onHover: () => this.tip.show(`Claim This Quest\nThe Hunter's Guild hands it to your party for ${cost} renown, paid now. It earns no renown.${block ? `\n${block}` : ''}`),
      onOut: () => this.tip.hide(),
    }));
    return c;
  }
}
