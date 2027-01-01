import Phaser from 'phaser';
import { healthOf, moraleOf } from '../game/condition';
import { figureKit, weaponName } from '../game/gear';
import { adventurerRank } from '../game/guild';
import { isGameOver, leaderTerms, nameLeader } from '../game/leader';
import { markDirty, session } from '../game/session';
import { returnHome } from '../game/travel';
import type { Character, GameState } from '../data/types';
import { MEMBER_LABEL, memberColor, memberKind } from '../ui/hud';
import { COLORS, HEIGHT, ScrollList, WIDTH, button, confirmDialog, fitLine, figure, panel, resizePanel, setupCamera, talentTag, text, toast, traitTag } from '../ui/widgets';

/**
 * The party's leader is dead: the player picks another member to lead before anything else goes on, then goes where they
 * were headed (`returnTo`, with its `data`). With nobody left in the party, the game is over.
 */
export class LeaderScene extends Phaser.Scene {
  private returnTo = 'City';
  private returnData: object | undefined;

  constructor() {
    super('Leader');
  }

  init(data?: { returnTo?: string; data?: object }): void {
    this.returnTo = data?.returnTo ?? 'City';
    this.returnData = data?.data;
  }

  create(): void {
    const state = session.state;
    if (!state) {
      this.scene.start('MainMenu');
      return;
    }
    setupCamera(this);
    if (isGameOver(state)) this.gameOver(state);
    else this.choose(state);
  }

  /** Today's deaths, from the log ("Hero died on ..."). */
  private deaths(state: GameState): string[] {
    return state.log.filter((n) => n.day === state.day && / died /.test(n.text)).map((n) => n.text);
  }

  private choose(state: GameState): void {
    const X = WIDTH / 2 - 360;
    panel(this, X, 30, 720, HEIGHT - 60);
    text(this, WIDTH / 2, 46, 'Choose a New Leader', { fontSize: '26px', color: COLORS.gold }).setOrigin(0.5, 0);
    const intro = text(this, X + 24, 88, `${[...this.deaths(state), `${state.partyName} has lost its leader. Who leads it now? They are your main character from here on.`].join(' ')}`, {
      fontSize: '14px', wordWrap: { width: 672 }, lineSpacing: 2,
    });
    const top = 88 + intro.height + 14;
    const list = new ScrollList(this, X + 16, top, 688, HEIGHT - 46 - top, 6, 'leader');
    // Rows are built as they scroll into view (docs/performance.md).
    list.setItems([...state.party].sort((a, b) => b.level - a.level).map((c) => ({ height: 84, make: () => this.row(state, c) })), 'top');
  }

  private row(state: GameState, c: Character): Phaser.GameObjects.Container {
    const row = this.add.container(0, 0);
    row.add(this.add.rectangle(0, 0, 674, 84, COLORS.panelLight, 0.5).setOrigin(0));
    row.add(figure(this, 34, 76, 62, c.appearance, figureKit(c), { base: false }));
    const name = text(this, 72, 6, c.name, { fontSize: '17px' });
    row.add(name);
    const kind = memberKind(c);
    const where = !state.travel ? '' : state.travel.members.includes(c.id) ? ' · On the Road' : ' · In the City';
    row.add(text(this, 72 + name.width + 10, 9, `${MEMBER_LABEL[kind]}${where}`, { fontSize: '13px', color: memberColor(kind) }));
    row.add(fitLine(text(this, 72, 29, `Level ${c.level} (${adventurerRank(c.level)}-rank) · ${weaponName(c)} · Health ${healthOf(c)} · Morale ${moraleOf(c)}`, { fontSize: '13px', color: COLORS.gold }), 448));
    row.add(talentTag(this, 72, 48, c, { fontSize: 12, sep: '   ' }));
    row.add(traitTag(this, 72, 65, c, { maxWidth: 440 }));
    row.add(button(this, 530, 24, 132, 36, 'Make Leader', () => confirmDialog(this, `Make ${c.name} the leader of ${state.partyName}?\n${leaderTerms(c)}`, () => {
      const err = nameLeader(state, c.id);
      if (err) return toast(this, err, COLORS.bad);
      markDirty();
      this.scene.start(this.returnTo, this.returnData);
    }, 'Make Leader'), { fontSize: 14 }));
    return row;
  }

  /** Nobody is left: how far the party came, and back to the menus. The campaign is over (its saves can still be loaded). */
  private gameOver(state: GameState): void {
    // The journey nobody came back from ends too: a quest fought on it has failed.
    returnHome(state);
    session.state = null;
    session.dirty = false;
    session.cityView = false;
    const W = 520;
    const X = WIDTH / 2 - W / 2;
    const top = 130;
    const box = panel(this, X, top, W, 200);
    text(this, WIDTH / 2, top + 20, 'Game Over', { fontSize: '40px', color: COLORS.bad }).setOrigin(0.5, 0);
    let y = top + 84;
    const story = text(this, WIDTH / 2, y, `${[...this.deaths(state), `Nobody is left to lead ${state.partyName}.`].join(' ')}`, {
      fontSize: '15px', align: 'center', wordWrap: { width: W - 60 }, lineSpacing: 2,
    }).setOrigin(0.5, 0);
    y += story.height + 16;
    const { victories, defeats } = state.progress;
    const record = text(this, WIDTH / 2, y, `Day ${state.day} · ${state.rank}-Rank Party · Renown ${Math.round(state.renown)}\nQuests Completed: ${victories} · Failed: ${defeats}`, {
      fontSize: '15px', color: COLORS.gold, align: 'center', lineSpacing: 4,
    }).setOrigin(0.5, 0);
    y += record.height + 24;
    const go: [string, () => void][] = [
      ['Load Game', () => this.scene.start('SaveLoad', { mode: 'load' })],
      ['New Game', () => this.scene.start('Campaign', { mode: 'new' })],
      ['Main Menu', () => this.scene.start('MainMenu')],
    ];
    go.forEach(([label, act], i) => button(this, X + 24 + i * 160, y, 152, 42, label, act, { fontSize: 15 }));
    resizePanel(box, W, y + 62 - top);
  }
}
