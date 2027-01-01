import Phaser from 'phaser';
import { SKILLS } from '../data/content';
import { GUILD } from '../data/guild';
import { STAT_INFO, type Character, type ContractTerms, type FreeAdventurer } from '../data/types';
import { talentOf, talentStats } from '../game/talent';
import { leaderAwayBlock, renewContract, toggleLineup } from '../game/city';
import {
  hallOf, memberContract, relationshipOf, evaluateOffer, talentPriceFactor, isContractMember, joinParty, leaveParty, lootValue, maxPatience, openingTerms, patienceCost, rosterFull,
  hirePatience, renownPremium, renownRequired, renownWanted,
  type MemberContract,
} from '../game/contracts';
import { adventurerRank } from '../game/guild';
import { markDirty, requireState, session } from '../game/session';
import { cityHeader } from '../ui/hud';
import { COLORS, ScrollList, Tooltip, WIDTH, button, figure, fittedList, panel, setupCamera, talentTag, text, toast, traitTag, clearScene } from '../ui/widgets';
import { className } from '../game/classes';
import { figureKit, weaponName } from '../game/gear';
import { greedWord } from '../game/people';
import { wealthDemand, wealthWord } from '../game/wealth';

interface NegotiateData {
  /** hire: a free adventurer from the guild hall. renew: a contract member whose contract is ending. */
  mode: 'hire' | 'renew';
  id: string;
}


/** Negotiate a contract: base pay, loot cut and term length. */
export class NegotiateScene extends Phaser.Scene {
  private mode: 'hire' | 'renew' = 'hire';
  private id = '';
  private terms!: ContractTerms;
  private talk: string[] = [];
  /** Hover text (traits). */
  private tip!: Tooltip;
  /** Patience for renewals (hall candidates keep theirs between visits). */
  private renewPatience = GUILD.contract.patience;
  private done = false;
  /** Who we're talking to, kept for display once they've joined (or left). */
  private last: ReturnType<NegotiateScene['who']> = null;

  constructor() {
    super('Negotiate');
  }

  init(data: NegotiateData): void {
    this.mode = data.mode;
    this.id = data.id;
    this.done = false;
    this.last = null;
    const state = requireState();
    const who = this.who();
    this.renewPatience = maxPatience(who?.relationship);
    if (!who) return;
    if (this.mode === 'renew' && isContractMember(who.character)) {
      const k = who.character.contract;
      this.terms = { basePay: k.basePay, lootPct: k.lootPct, termWeeks: GUILD.contract.terms.includes(k.termWeeks) ? k.termWeeks : GUILD.contract.terms[0] };
      this.talk = [`${who.character.name}: "My contract is up. Let's talk about what comes next."`];
    } else {
      this.terms = openingTerms(who.character.level, who.greed, 0, talentPriceFactor(who.character), this.premium(), wealthDemand(who.character));
      this.talk = [`${who.character.name}: "Looking to sign someone, are you? Let's hear your offer."`];
      if (renownPremium(who.character.level, state.renown) === null) {
        this.talk = [`${who.character.name}: "Come back when people have heard of you. ${renownRequired(who.character.level)} renown, at least."`];
        this.done = true;
      }
    }
  }

  /** The person across the table. */
  private who(): { character: Character; greed: number; relationship: number; free?: FreeAdventurer; contract?: MemberContract } | null {
    const state = requireState();
    if (this.mode === 'hire') {
      const free = hallOf(state).find((a) => a.character.id === this.id);
      return free ? { character: free.character, greed: free.greed, relationship: 0, free } : null;
    }
    const c = state.party.find((m) => m.id === this.id);
    if (!c || !isContractMember(c)) return null;
    return { character: c, greed: c.contract.greed, relationship: relationshipOf(c), contract: c.contract };
  }

  private patience(): number {
    const w = this.who();
    if (this.mode !== 'hire') return this.renewPatience;
    return w?.free ? Math.min(w.free.patience, this.maxPatience()) : 0;
  }

  /** The most offers they'll hear: fewer from a party below their rank when hiring; more with a good relationship on renewal. */
  private maxPatience(): number {
    const w = this.who();
    return this.mode === 'hire' ? hirePatience(w?.character.level ?? 1, requireState().rank) : maxPatience(w?.relationship);
  }

  /** The renown premium a candidate asks on top (hiring only; renewals are exempt). */
  private premium(): number {
    const w = this.who();
    return this.mode === 'hire' && w ? renownPremium(w.character.level, requireState().renown) ?? 0 : 0;
  }

  create(): void {
    if (!session.state) {
      this.scene.start('MainMenu');
      return;
    }
    setupCamera(this);
    this.input.keyboard?.on('keydown-ESC', () => this.leave());
    this.render();
  }

  private leave(): void {
    if (this.mode === 'hire') this.scene.start('Guild', { tab: 'hall' });
    else this.scene.start('Party', { selected: this.id });
  }

  private render(): void {
    clearScene(this);
    this.tip = new Tooltip(this);
    const state = requireState();
    cityHeader(this, state, this.mode === 'hire' ? 'Negotiation' : 'Contract Renewal');
    const who = this.who() ?? this.last;
    this.last = who;
    if (!who) {
      text(this, WIDTH / 2, 300, 'They are no longer here.', { color: COLORS.dim }).setOrigin(0.5);
      button(this, WIDTH / 2 - 100, 360, 200, 44, 'Back', () => this.leave());
      return;
    }
    const c = who.character;
    const t = this.terms;

    // ---- left: who ----
    panel(this, 16, 76, 300, 488);
    figure(this, 90, 270, 170, c.appearance, figureKit(c));
    text(this, 170, 96, c.name, { fontSize: '22px', wordWrap: { width: 140 } });
    text(this, 170, 126, `Level ${c.level} · ${adventurerRank(c.level)}-Rank`, { fontSize: '15px', color: COLORS.gold });
    // (Two pieces of different quality take a second line: what's below makes room for it.)
    const held = text(this, 170, 148, weaponName(c), { fontSize: '13px', color: COLORS.dim, wordWrap: { width: 140 } });
    const more = held.getWrappedText().length > 1;
    text(this, 170, more ? 181 : 170, [className(c), greedWord(who.greed)].filter(Boolean).join(' · '), { fontSize: '12px', color: COLORS.dim });
    talentTag(this, 170, more ? 200 : 192, c, { fontSize: 13, detail: false });
    // Traits under the figure ("?" for those not shown yet), clear of the talent grades beside it.
    traitTag(this, 30, 292, c, { tip: this.tip, maxWidth: 134 });
    talentStats().forEach((k, i) => {
      const g = talentOf(c, k);
      const y = more ? 219 + i * 15 : 212 + i * 16;
      text(this, 170, y, STAT_INFO[k].short, { fontSize: '12px', color: COLORS.dim });
      text(this, 220, y, g, { fontSize: '12px', color: COLORS.talent[g], fontStyle: 'bold' });
    });
    fittedList(this, 30, 314, c.skillIds.map((s) => SKILLS[s].name), 2, { fontSize: '12px', color: COLORS.dim, wordWrap: { width: 272 } },
      (shown, hidden) => `Skills: ${shown.join(', ')}${hidden ? ` +${hidden} More` : ''}`, 'Skills: None Yet');
    if (this.mode === 'renew') {
      text(this, 30, 350, `Relationship ${Math.round(who.relationship)}/100`, { fontSize: '14px' });
      const g = this.add.graphics();
      g.fillStyle(COLORS.barTrack).fillRect(30, 372, 272, 10);
      g.fillStyle(COLORS.barRelation).fillRect(30, 372, 2.72 * who.relationship, 10);
      text(this, 30, 386, `Quests together raise it. A good relationship lowers what they ask on renewal, and gives them 1 more patience per ${GUILD.contract.patiencePerRelationship}.`, { fontSize: '11px', color: COLORS.dim, wordWrap: { width: 272 } });
    }
    if (this.mode === 'hire') {
      const pr = this.premium();
      const want = renownWanted(c.level);
      text(this, 30, 350, `Renown Premium: ${pr > 0 ? `+${Math.round(pr * 100)}%` : 'None'}`, { fontSize: '14px', color: pr > 0 ? COLORS.bad : COLORS.text });
      text(this, 30, 372, want > 0
        ? `They want ${want} renown (you have ${Math.round(state.renown)}); below ${renownRequired(c.level)} they won't sign.${hirePatience(c.level, state.rank) < GUILD.contract.patience ? ' Above your rank, they hear fewer offers.' : ''}`
        : 'D-rank adventurers join any party at their usual pay.', { fontSize: '11px', color: COLORS.dim, wordWrap: { width: 272 } });
    }
    text(this, 30, 420, 'How They Value Things', { fontSize: '13px', color: COLORS.dim });
    text(this, 30, 440, [
      `Wealth: ${wealthWord(c)} (the poorer they are, the less they ask)`,
      'Pay and cut are separate: more of one won\'t make up for less of the other.',
      `1% Loot Cut: ~${lootValue(1, state.rank).toFixed(1)} Gold/Week at ${state.rank}-Rank`,
      'Longer terms cost more a week.',
    ].join('\n'), { fontSize: '11px', lineSpacing: 2, wordWrap: { width: 272 } });
    const p = this.patience();
    text(this, 30, 528, `Patience: ${'●'.repeat(Math.max(0, p))}${'○'.repeat(Math.max(0, this.maxPatience() - p))}`, { fontSize: '16px', color: p > 1 ? COLORS.text : COLORS.bad });

    // ---- middle: terms ----
    const X = 332;
    panel(this, X, 76, 320, 488);
    text(this, X + 14, 86, 'Your Offer', { fontSize: '18px', color: COLORS.gold });
    const step = (y: number, label: string, value: string, minus: () => void, plus: () => void, big?: [() => void, () => void]) => {
      text(this, X + 14, y, label, { fontSize: '13px', color: COLORS.dim });
      if (big) button(this, X + 14, y + 20, 44, 34, '−−', big[0], { fontSize: 14, enabled: !this.done });
      button(this, X + 62, y + 20, 40, 34, '−', minus, { fontSize: 16, enabled: !this.done });
      text(this, X + 160, y + 37, value, { fontSize: '18px' }).setOrigin(0.5);
      button(this, X + 218, y + 20, 40, 34, '+', plus, { fontSize: 16, enabled: !this.done });
      if (big) button(this, X + 262, y + 20, 44, 34, '++', big[1], { fontSize: 14, enabled: !this.done });
    };
    const set = (f: () => void) => () => {
      f();
      this.render();
    };
    step(118, 'Base Pay (every 7th day)', `${t.basePay} Gold`, set(() => (t.basePay = Math.max(0, t.basePay - 5))), set(() => (t.basePay += 5)),
      [set(() => (t.basePay = Math.max(0, t.basePay - 25))), set(() => (t.basePay += 25))]);
    step(184, 'Cut of Each Quest Reward', `${t.lootPct}%`, set(() => (t.lootPct = Math.max(0, t.lootPct - 1))), set(() => (t.lootPct = Math.min(100, t.lootPct + 1))),
      [set(() => (t.lootPct = Math.max(0, t.lootPct - 5))), set(() => (t.lootPct = Math.min(100, t.lootPct + 5)))]);
    text(this, X + 14, 254, 'Contract Term', { fontSize: '13px', color: COLORS.dim });
    GUILD.contract.terms.forEach((w, i) => button(this, X + 14 + i * 74, 274, 68, 34, `${w} wk`, set(() => (t.termWeeks = w)), {
      selected: t.termWeeks === w, fontSize: 14, enabled: !this.done,
    }));
    text(this, X + 14, 330, [
      `Costs You ${t.basePay} Gold a Week`,
      `+ ${t.lootPct}% of Rewards · ${t.basePay * t.termWeeks} Gold over ${t.termWeeks} Weeks`,
    ].join('\n'), { fontSize: '13px', lineSpacing: 4, wordWrap: { width: 292 } });
    button(this, X + 14, 456, 292, 46, 'Make Offer', () => this.offer(), { fill: COLORS.fillGo, fontSize: 18, enabled: !this.done });
    button(this, X + 14, 510, 292, 40, this.done ? 'Done' : 'Leave the Table', () => this.leave(), { fontSize: 15 });

    // ---- right: the conversation ----
    panel(this, 668, 76, 276, 488);
    text(this, 680, 86, 'Conversation', { fontSize: '13px', color: COLORS.dim });
    const list = new ScrollList(this, 678, 108, 258, 448, 8);
    list.setItems(this.talk.map((line) => {
      const tx = text(this, 0, 0, line, { fontSize: '13px', wordWrap: { width: 246 }, lineSpacing: 2, color: line.startsWith('You') ? COLORS.dim : COLORS.text });
      return { obj: this.add.container(0, 0, [tx]), height: tx.height };
    }), 'end');
  }

  private offer(): void {
    const state = requireState();
    const who = this.who();
    if (!who || this.done) return;
    const t = this.terms;
    this.talk.push(`You offer ${t.basePay} gold a week and ${t.lootPct}% of rewards, for ${t.termWeeks} weeks.`);
    const res = evaluateOffer({ name: who.character.name, level: who.character.level, greed: who.greed, relationship: who.relationship, patience: this.patience(), talent: talentPriceFactor(who.character), premium: this.premium(), need: wealthDemand(who.character) }, t);
    this.talk.push(res.message);
    const cost = patienceCost(res);
    if (res.verdict === 'accept') {
      this.done = true;
      if (this.mode === 'hire' && who.free) {
        const away = leaderAwayBlock(state);
        if (away) {
          toast(this, away, COLORS.bad);
          return;
        }
        if (rosterFull(state)) {
          toast(this, `Your party is full (${GUILD.maxRoster}).`, COLORS.bad);
          return;
        }
        const c = joinParty(state, who.free, memberContract({ ...t }, state.day, who.greed));
        const err = toggleLineup(state, c.id);
        this.talk.push(!err ? `${c.name} joins the party and the lineup.`
          : state.travel ? `${c.name} joins the party. (The party is out on the road; ${c.name} waits in reserve.)`
          : `${c.name} joins the party. (The lineup is full; ${c.name} waits in reserve.)`);
      } else if (who.contract) {
        this.talk.push(...renewContract(state, who.character.id, { ...t }));
        this.talk.push(`The new contract runs until day ${who.contract.endDay}.`);
      }
      markDirty();
    } else if (this.mode === 'hire' && who.free) {
      who.free.patience = Math.max(0, this.patience() - cost);
      if (res.verdict === 'walkout') {
        who.free.patience = 0;
        who.free.refusedUntil = state.day + 7;
        this.done = true;
      }
      markDirty();
    } else {
      this.renewPatience = Math.max(0, this.renewPatience - cost);
      if (res.verdict === 'walkout') {
        this.done = true;
        leaveParty(state, who.character, who.greed);
        this.talk.push(`${who.character.name} packs up and leaves the party.`);
        markDirty();
      }
    }
    this.render();
  }
}
