// The in-game Guide: short explanations of the rules that aren't obvious from the screens.
// Pure (no Phaser). Numbers are read from the game data, so entries stay right when the balance changes.
//
// Writing entries:
// - Only what the player needs to play: what something does, what it costs, what changes it. No formulas (give a few
//   example values instead) and no reasoning behind the design.
// - One entry per subject, with a short name (one or two words where possible). Split an entry that covers two things.
import { ARMORS, MAX_PARTY_SIZE, OFFHANDS, PAIR_SPLIT, PASSIVE_LEVELS, QUALITIES, SKILLS, SMITHY, STATUSES, TREE_SKILLS, WEAPONS, WEAPON_TREES, hasTag, xpToNext } from '../data/content';
import { CLASSES, CLASS_IDS } from '../data/classes';
import { CHURCHES, FOOD_TIERS, GUILD, INN_TIERS, foodOfQuality, foodQuality, minorQuestsPay, trainingXp } from '../data/guild';
import { COVERS, LANDS, PROPS, type Look } from '../data/lands';
import { STAT_CONFIG } from '../data/stats';
import { MAX_TRAITS, RARE_GOOD_VALUE, TRAITS, TRAIT_GROUPS, TRAIT_KIND_VALUE } from '../data/traits';
import { ENEMIES, LOOT } from '../data/enemies';
import { BATTLE_HOURS, DAWN, DUSK } from '../data/region';
import { RANKS, STAT_INFO, TRAIT_IDS, type QuestType, type Rank, type WeaponTreeDef } from '../data/types';
import { bodyGain, bodyStats } from './character';
import { skullsAtLevel } from './power';
import { roundSkulls, skullText } from './board';
import { lodgingName } from './condition';
import { loanTerms } from './city';
import { giftPoints, giftRelationship } from './gifts';
import { SHOUT_RADIUS, UNDO_LIMIT, UNDO_REVEAL_TILES } from './battle';
import { OBJECTIVES, treasureNeeded } from './objective';
import { SPEED_OPTIONS, STRATEGY_OPTIONS, TACTICS_OPTIONS } from './campaign';
import { DEFEND_LEASH, WANDER_PACE } from './ai';
import { bonusText } from './workshop';

export const GLOSSARY_TOPICS = ['City', 'Quests', 'Rewards', 'Ranks', 'Experience', 'Party', 'Slaves', 'Battle'] as const;
export type GlossaryTopic = (typeof GLOSSARY_TOPICS)[number];

export interface GlossaryEntry {
  term: string;
  topic: GlossaryTopic;
  body: string;
}

const n = (v: number) => Math.round(v).toLocaleString('en-US');
const pct = (v: number) => `${Math.round(v * 100)}%`;
/** Skulls in words, rounded to halves ("2½ skulls"). */
const skullWords = (v: number) => skullText(roundSkulls(v)).toLowerCase();
const at = (f: { a: number; b: number; c: number }, x: number) => f.a * x * x + f.b * x + f.c;

/** Every Guide entry, grouped by topic in display order. `touch`: the controls are described for a touch screen (tap, drag, pinch) instead of mouse and keyboard. */
export function glossaryEntries(touch = false): GlossaryEntry[] {
  const Click = touch ? 'Tap' : 'Click';
  const hover = touch ? 'tap' : 'hover';
  const Hover = touch ? 'Tap' : 'Hover';
  const G = GUILD;
  const C = G.condition;
  const S = G.slave;
  const W = LOOT.wanted;
  const T = G.travel;
  const K = G.contract;
  const L = G.lodging;
  const food = (q: number) => G.food[foodOfQuality(q)];
  /** "Goblin Ear 0.1 kg, Bear Pelt 10 kg". */
  const heft = (list: { name: string; kg: number }[]) => list.map((d) => `${d.name} ${d.kg} kg`).join(', ');
  const ESSENCES = [ENEMIES.wraith, ENEMIES.young_dragon].map((e) => e.drops.find((d) => d.kind === 'essence')!);
  const MOVE = STAT_CONFIG.movementCosts;
  const drinks = INN_TIERS.map((t) => G.inns[t].drinksMorale);
  const promoRanks = RANKS.filter((r) => r !== 'D' && RANKS.indexOf(r) >= RANKS.indexOf(G.ranks.highestPromotion)).reverse() as Exclude<Rank, 'D'>[];
  const thresholds = promoRanks.map((r) => `${r} ${n(G.ranks.renown[r])}`).join(', ');
  const [payLo, payHi] = G.board.pay;
  const xp = G.xp.pool;
  const growth = STAT_CONFIG.talent.growthRate;
  const burn = STATUSES.burn;
  const chilled = STATUSES.chilled;
  const shocked = STATUSES.shocked;
  const slow = STATUSES.slow;
  const out: GlossaryEntry[] = [];
  const add = (topic: GlossaryTopic, term: string, body: string) => out.push({ topic, term, body });

  // ---- City -------------------------------------------------------------------------------------
  add('City', 'End Day',
    `Days only pass when you press End Day, or Make Camp out on the road: both work the same way. Everyone the party houses eats and sleeps where you lodge them (those on the road camp for free), and members who didn't quest that day follow their schedule.\n\n`
    + `Food, lodging and anything else due are paid that night, wherever the party is. End Day shows the bill first and warns you when you can't pay it all, and what will happen.\n\n`
    + `If you can't pay for the day's food and lodging, none of it is paid: everyone you house in the city gets ${G.food.none.name} and No Lodging that night (see Food and Lodging).`);
  add('City', 'Payday',
    `Every 7th day is payday: contract members' base pay, the tax on each slave you own and the payment on each residence loan are due (see Contracts, Slave Tax and Loans).`);
  add('City', 'Health',
    `A member's condition between battles, out of 100. It isn't their HP in battle.\n\n`
    + `Below 100: all battle stats −1% per 3 missing (Health 70: −10%). At 0: the member dies (see Party Leader for the main character).\n\n`
    + `Rises:\n• +${C.healthPerDay} each night\n• +${C.healthPerDay * G.schedule.recoverMultiplier} for a day on Recover (instead of +${C.healthPerDay})\n• Healing at a church\n\n`
    + `Falls:\n• Up to −${C.maxHealthLoss} after each battle, the lower their HP fell (−${C.maxHealthLoss} if they fell)\n• −${C.bleedPerTurn} more for each turn they bled out (see Bleeding Out)`);
  add('City', 'Morale',
    `A member's spirits, out of 100. Below 100: all battle stats −1% per ${G.combat.moraleStep} missing. At 0: the member leaves the party (the main character stays), and is back in the guild hall once they're at ${C.hallMorale} again. New members start at ${C.startingMorale}.\n\n`
    + `Below ${C.lowMorale}, contract members and slaves lose relationship each day.\n\n`
    + `Rises:\n• +${G.schedule.dayOffMorale} for a Day Off\n• +${Math.min(...drinks)} to +${Math.max(...drinks)} for a round of drinks at an inn (after a quest, for those who went: offered at the city gate, then Go for Drinks in place of End Day until the day ends)\n• Better food or lodging than they expect (see Food and Lodging)\n\n`
    + `Falls:\n• −${C.moralePerTurn} per round of a quest battle\n• Up to −${C.moraleFailedQuest} for failing a quest (less the closer it came to passing)\n• −1 per ${Math.round(1 / C.moralePerHealthLost)} Health lost\n• −${C.moraleMemberDied} when a party member dies\n• −${G.schedule.workMorale} for a day of Minor Quests or Marketplace duty\n• Worse food or lodging than they expect`);
  add('City', 'Battle Penalties',
    `Low Health, Morale and Obedience each weaken a member in battle, and together they weaken them further:\n\n`
    + `• Health: −1% per 3 missing.\n• Morale: −1% per ${G.combat.moraleStep} missing.\n• Obedience (slaves): −1% per ${G.combat.obedienceStep} missing.\n\n`
    + `Manage Party shows each member's total.`);
  add('City', 'Schedule',
    `Members who aren't on a quest follow their schedule when the day ends (set in Manage Party):\n\n`
    + `• Recover: ${G.schedule.recoverMultiplier}× Health recovery.\n• Training: XP (${trainingXp(1)} at level 1, ${trainingXp(20)} at level 20).\n• Minor Quests: gold (${minorQuestsPay(1)} at level 1, ${minorQuestsPay(20)} at level 20), for −${G.schedule.workMorale} Morale.\n• Marketplace: sells ${G.schedule.marketplaceItemsPerDay} items from the sale list (see Marketplace), for −${G.schedule.workMorale} Morale.\n• Day Off: +${G.schedule.dayOffMorale} Morale.\n• Auto: they pick one of these each day (see Auto Schedule).\n\n`
    + `Slaves below ${S.workObedience} Obedience can't do Minor Quests or mind the Marketplace stall: they take a Day Off or Recover instead until their Obedience is back up.\n\n`
    + `Everyone starts on Auto, and a schedule stays until you change it. Benched members follow their schedule too.`);
  add('City', 'Auto Schedule',
    `On Auto (Schedule, in Manage Party), a member picks what to do each day:\n\n`
    + `• Recover, when it cuts their battle penalty more than a Day Off would (see Battle Penalties). At 80 Health they Recover with 80 Morale, but take a Day Off with 40 Morale at 90 Health.\n`
    + `• Day Off, at ${G.schedule.autoDayOffMorale} Morale or less.\n`
    + `• Marketplace duty, while there is something left on the sale list for them to sell.\n`
    + `• Minor Quests otherwise.`);
  add('City', 'Food',
    `Each member you house eats at a food tier you pick in Manage Party, every day. Out on the road, those travelling eat supplies instead (see Supplies):\n`
    + FOOD_TIERS.map((t) => `• ${G.food[t].name}: ${G.food[t].pricePerPerson ? `${G.food[t].pricePerPerson} gold a day` : 'free'} (quality ${foodQuality(t)})`).join('\n') + '\n\n'
    + `Everyone expects ${food(L.expectedQuality).name.toLowerCase()} food, slaves included. Each day, a member gains ${G.food.moraleAbovePerStep} Morale per level of quality above what they expect and loses ${G.food.moraleBelowPerStep} per level below.`);
  add('City', 'Lodging',
    `Each member you house sleeps where you pick in Manage Party:\n`
    + `• No Lodging: free, they sleep outside (quality −1)\n`
    + `• The stables: ${L.stablesPerPerson} gold a night (quality 0)\n`
    + INN_TIERS.map((t, i) => `• ${G.inns[t].name}: ${G.inns[t].pricePerPerson} gold a night (quality ${i + 1})`).join('\n') + '\n'
    + `• A residence you own: free (see Residences)\n\n`
    + `Until you pick, members lodge at ${lodgingName(L.default)}. Everyone expects quality ${L.expectedQuality}, slaves included.\n\n`
    + `Each night in the city, a member gains ${L.moraleAbovePerStep} Morale per level of quality above what they expect and loses ${L.moraleBelowPerStep} per level below. Nights on the road count too: see Supplies and Settlements.`);
  add('City', 'Stables',
    `The cheapest roof: ${L.stablesPerPerson} gold a night per person, quality 0. Most members lose ${L.moraleBelowPerStep} Morale for each night in it.`);
  add('City', 'Residences',
    `Bought at the Estate Office, outright or with a loan (see Loans): the ${G.residences.outer.name} and the ${G.residences.outer2.name} (${n(G.residences.outer.price)} gold each), the ${G.residences.middle.name} (${n(G.residences.middle.price)}) and the ${G.residences.inner.name} (${n(G.residences.inner.price)}).\n\n`
    + `Nights there are free and count as quality 1 (both Outer City houses), 2 and 3, as good as the matching inn. Each houses at most ${G.residences.capacity} residents. Food still costs.\n\n`
    + `The office buys a residence back for ${pct(G.residences.sellShare)} of its price. Members living there go back to their default lodging until you move them.`);
  const RL = G.residences.loan;
  const lt = loanTerms('outer');
  add('City', 'Loans',
    `The Estate Office sells any residence with a loan: pay ${pct(RL.downShare)} of its price now and the rest in equal payments over the next ${RL.weeks} paydays (a year). You pay back ${pct(RL.repayShare)} of what you borrow. The ${G.residences.outer.name} takes ${n(lt.down)} gold now and ${n(lt.payment)} each payday, ${n(lt.down + lt.owed)} in all instead of ${n(G.residences.outer.price)}.\n\n`
    + `If you can't make a payment, the office takes the residence back at once, as if you had sold it.\n\n`
    + `Selling a residence before its loan is paid off settles the loan: you get the office's price less what you still owe, or nothing if you owe more.`);
  add('City', 'Blessings',
    `Donate at a church for a blessing: every battle stat of everyone on the next quest goes up, and the blessing fades after that quest's battle. One blessing at a time: a bigger donation replaces a smaller one.\n`
    + CHURCHES.map((id) => G.churches[id].donations.map((d) => `• ${G.churches[id].name}: ${d.gold} gold for +${d.blessingPct}%`).join('\n')).join('\n'));
  add('City', 'Healing',
    `Pay a church to restore Health at once:\n`
    + CHURCHES.map((id) => `• ${G.churches[id].name}: +${G.churches[id].heal.health} Health for ${G.churches[id].heal.gold} gold`).join('\n')
    + `\n\nA healed member can't be healed again at either church for ${G.churches.healCooldownDays} days.`);
  add('City', 'Smithy',
    `The Smithy (Outer City) sells Crude and Common gear on the spot and makes Fine (5 days) and Masterwork (25 days) gear to order, 3 at a time.\n\n`
    + `Pick who each piece is for: it's made to fit them, and they put it on as soon as it's done (or as soon as they're back, if they're out on the road). For anyone but your main character it's a gift (see Gifts).\n\n`
    + `Party members with their own gold may also have their gear made there, sharing the Smithy's workers with yours (see Wealth).`);
  add('City', 'Rush Orders',
    `Pay renown on top of the gold and the Smithy rushes an order: ${Object.entries(SMITHY.rush).map(([q, r]) => `${QUALITIES[q].name} in ${r.days} days instead of ${SMITHY.orderDays[q]}, for ${r.renown} renown`).join('; ')} (less for a one-handed weapon or an off hand, as for their price). A rush order goes ahead of every order that isn't rushed.\n\n`
    + `An order already placed can be rushed from the order list, and the days already worked still count. Cancelling a rushed order refunds its renown along with the gold.\n\n`
    + `The Workshop takes rush orders too, at the same rates.`);
  const WS = G.workshop;
  const steps = (part: 'speed' | 'cargo') => WS[part].map((s) => `• ${bonusText(part, s.bonus)}: ${n(s.price)} gold, ${s.days} days (rushed: ${s.rush.days} days, ${s.rush.renown} renown)`).join('\n');
  add('City', 'Workshop',
    `The Workshop (Outer City, east of the Smithy) builds the party a carriage for ${n(WS.carriage.price)} gold in ${WS.carriage.days} days (rushed: ${WS.carriage.rush.days} days, ${WS.carriage.rush.renown} renown): ${bonusText('speed', WS.carriage.speed)} and ${bonusText('cargo', WS.carriage.cargo)}.\n\n`
    + `It can then be bettered, a step at a time. Each figure is the carriage's new total:\n${steps('speed')}\n${steps('cargo')}\n\n`
    + `Speed and cargo can be worked on at once. An order not yet started can be cancelled for a full refund. The carriage stays in use meanwhile; work finished while it's away goes on once it's back.`);
  add('City', 'Marketplace',
    `Sell materials, valuables, essences and gear here: put items on the sale list, and each member on Marketplace duty (see Schedule) sells ${G.schedule.marketplaceItemsPerDay} of them a day from the top, at the value shown. Adding items sorts the list by value.`);
  // Campaign difficulty: chosen for a new campaign, seen from the city menu's Campaign.
  const opts = (list: { label: string; effect: string }[]) => list.map((o) => `• ${o.label}: ${o.effect}`).join('\n');
  add('City', 'Game Speed',
    `How long the grind is. Set when a campaign begins (see Campaign in the city menu); it can't be changed later.\n${opts(SPEED_OPTIONS)}\n\n`
    + 'It cuts the XP members gain from quests, Training and essences, and the renown the party gains. Renown lost is not cut.');
  add('City', 'Strategy Layer',
    `How hard it is to stay afloat. Set when a campaign begins; it can't be changed later.\n${opts(STRATEGY_OPTIONS)}\n\n`
    + 'Income is the gold from quest rewards, Minor Quests, Marketplace sales, bounties and trophies. Selling back a residence or a slave, and refunds, are not cut. The amounts shown in the city already include the cut.');
  add('City', 'Tactical Layer',
    `How hard battles are. Set when a campaign begins; it can't be changed later.\n${opts(TACTICS_OPTIONS)}\n\n`
    + 'Quest skulls rate the enemies as they are on Normal. Quick Battle always plays on Normal.');


  // ---- Quests -----------------------------------------------------------------------------------
  add('Quests', 'Skulls',
    `A quest's skulls (from ½, in halves) rate how dangerous its enemies are, on one scale for the whole game. ½–5 fill white skulls; 5½–10 lay red skulls over them; past 10, black skulls go over the red.\n\n`
    + `A quest that suits a party of level 1 shows about ${skullWords(skullsAtLevel(1))}, level 5 about ${skullWords(skullsAtLevel(5))}, level 10 about ${skullWords(skullsAtLevel(10))} and level 20 about ${skullWords(skullsAtLevel(20))}. A well-matched party comes out of such a quest well most of the time early on, and about half the time at level 20.\n\n`
    + `Each quest rank posts its own range: D about ½–3, C 2½–5½, B 5–8, A 7½–10, and S from 9½ up. More skulls also mean more XP (see Quest XP).`);
  add('Quests', 'Enemy Groups',
    `Enemies come in groups that fit where they live: rats in the sewers, wolf packs in the forests, bandit gangs along the roads, the restless dead in barrows and old battlefields. Each place has its own groups, some common and some rare.\n\n`
    + `Every kind of enemy is always as strong: a wolf is a wolf at every rank. Harder quests bring bigger groups and stronger kinds, and the leaders of a group (a Bandit Chief, a Dire Wolf) make it harder. Humans stronger than a Bandit Chief are rarely seen outside Bounty Hunts.\n\n`
    + `The number of enemies comes from the quest, never from your party: a lone adventurer meets as many enemies as a full lineup.`);
  add('Quests', 'Travel',
    `Set out at the City Gate (the city's south gate), on your quest or without one: that puts the party on the regional map. Click a place to pick where to go, then press Travel: the party moves along the road, an hour of the day passing each second (0.5× and 2× change the speed). Press it again to stop. Click the picked place again to drop it: with no destination, the button is Wait, and passes the time where the party is. Days start at dawn (${DAWN}:00) and travel stops by itself on arrival or at dusk (${DUSK}:00), partway along a road if need be. Paths into the wild and shortcuts across country (dashed on the map) are half as fast as roads.\n\n`
    + `• Make Camp: end the day on the road (see Supplies). Members at home live the day as usual.\n• Inn: at a settlement, end the day at its inn instead (see Settlements).\n• Attack: at the quest site, start the battle (it takes ${BATTLE_HOURS} hours).\n\n`
    + `Back at the city gate, those who went can go for drinks (or later that day: Go for Drinks takes End Day's place until they've had a round or skipped it). The party can set out again as soon as it's back.`);
  add('Quests', 'Party on the Road',
    `While the party is out on the road, Manage Party is two separate screens. It opens on the side you come from, and the square button at its top right switches to the other:\n\n`
    + `• Party on the Road: the travellers. Equipment shows their gear, and uses the essences the party carries (see Cargo). It also shows what a night camped or at an inn does to their Morale. Contracts can be renewed there, but nobody can be let go.\n`
    + `• Party in the City: those at home, with the stash, their schedules, food and lodging, and their contracts.\n\n`
    + `The lineup waits until the party is back.`);
  add('Quests', 'World Map',
    `The square button at the top right of the city screen opens the regional map at any time, quest or not. Without a journey under way it's just a look: click a place to see how far it is if the party set out now.\n\n`
    + `On the map, the same button switches back to the city screen; the quest report and the city gate wait until the party is back. Everything in the city still works from the road, except:\n• Hiring and buying slaves need the main character in the city\n• Drinks after a quest are for those who went and are in the city\n• The church can't heal members out on the road`);
  add('Quests', 'Journeys',
    `Every quest site is a set number of days away there and back, and the card says how long the journey is on foot. A carriage makes it shorter, for the same pay (see Workshop). Longer journeys pay more: each day adds ${pct(G.board.travel.goldShare)} gold plus ${G.board.travel.gold}, and ${pct(G.board.travel.renownShare)} renown plus ${G.board.travel.renown} (a 3-day journey: +${pct(3 * G.board.travel.goldShare)} and ${3 * G.board.travel.gold} gold, +${pct(3 * G.board.travel.renownShare)} and ${3 * G.board.travel.renown} renown).\n\n`
    + `Quests in the city (the slums and the sewers, D rank only) have no journey and no travel bonus.\n\n`
    + `Each member also gets a day of training XP for every day of the journey (at least one). Those travelling eat supplies on the road (see Supplies), and contract members' wages go on.`);
  const EN = G.travel.encounters;
  const pct1 = (v: number) => `${Math.round(v * 1000) / 10}%`;
  add('Quests', 'Encounters',
    `Out on the regional map, the party may run into a group of enemies: each hour travelled, ${pct1(EN.roadChancePerHour)} on a road and ${pct1(EN.pathChancePerHour)} off the roads (never at sea).\n\n`
    + `• On a road: a few common enemies, such as highwaymen, stray dogs or wolves. They are weaker than what lives in the country around, but the far roads are rougher than those near the city.\n`
    + `• On a path: one of the groups found at the quest site it leads to, which can be far more dangerous.\n\n`
    + `A group that sizes the party up as too strong for it slips away unseen ${pct(EN.evadeChance)} of the time. Otherwise you choose:\n`
    + `• Fight: a battle where you stand (${BATTLE_HOURS} hours). A win brings loot, prisoners and XP, but no gold or renown. Retreat to break away, with no loot.\n`
    + `• Pass By: travel on. A group that came looking for a fight has to be shaken off first: Try to Get Away succeeds ${pct(EN.getawayChance)} of the time. Fail and they ambush you: the fastest ${EN.ambushShare === 0.5 ? 'half' : pct(EN.ambushShare)} of them start right next to the party, the rest come on from their side, and they take the first turn.\n\n`
    + `The encounter says whether they came looking for a fight, and how dangerous they are in skulls. Your quest carries on either way.`);
  add('Quests', 'Supplies',
    `Each member travelling eats one supply for every night camped on the road. Buy them before setting out (Buy Supplies at the city gate, or the Market on the regional map) for ${T.supplyPrice} gold each; the departure shows how many the trip needs.\n\n`
    + `Supplies take room in the party's cargo (see Cargo).\n\n`
    + `A night camped counts as the stables and ${G.food[T.roadFood].name.toLowerCase()} food, with Morale as usual against what each member expects (see Food and Lodging). A member with no supply left goes hungry and loses ${T.hungryMorale} more Morale.\n\n`
    + `When two or more camp together and nobody goes hungry, each contract member and slave among them gains ${T.campRelationship} relationship.`);
  add('Quests', 'Cargo',
    `What the party can carry on the road: ${T.cargo.perMember} kg for each member going, plus the carriage's (see Workshop).\n\n`
    + `• A supply: ${T.cargo.supply} kg\n• A prisoner: ${T.cargo.prisoner} kg of food and water (they walk)\n• Loot: its weight, e.g. ${heft([ENEMIES.goblin, ENEMIES.grey_wolf, ENEMIES.brown_bear, ENEMIES.ancient_dragon].map((e) => e.drops[0]))}\n`
    + `• Gear from battles: its weight, e.g. ${heft([WEAPONS.dagger, OFFHANDS.shield, WEAPONS.greatsword, ARMORS.plate])}\n\n`
    + `When a battle brings more than fits, you pick what to keep before the party travels on. Anything left behind is gone, and prisoners go free. Using essences first (Manage Party) makes room.\n\n`
    + `Press Cargo on the regional map to see what the party carries, or to leave something behind. It all reaches the stash once the party is back in the city.`);
  add('Quests', 'Settlements',
    `The towns and forts on the regional map have a market and an inn (you don't go in: use the buttons when the party is there).\n\n`
    + `• Market: buy supplies, ${T.supplyPrice} gold each.\n• Inn: end the day there. Each traveller pays for a ${G.inns[T.innTier].name.toLowerCase()} and ${G.food[T.innFood].name.toLowerCase()} food (${G.inns[T.innTier].pricePerPerson + G.food[T.innFood].pricePerPerson} gold), uses no supplies, and gets the Morale of that lodging and food.`);
  add('Quests', 'Quest Board',
    `The Quest Board is shared with every rival party, and they take quests from it every day, the best deals first. In a slow week the rivals may take every quest at your rank.\n\n`
    + `Up to ${G.board.maxPostsPerDay} new quests are posted a day, and each stays up for a few days.`);
  add('Quests', 'Rival Parties',
    `Rival parties are made of adventurers like yours: they're paid, take their cut of each win, buy better gear, level up and learn skills. Quests cost them Health and Morale, and they rest until they're fit again. Rich parties eat and lodge better, which keeps their Morale up; poor ones make do with worse. See them on the Leaderboard.\n\n`
    + `They hire from the guild hall until they have ${MAX_PARTY_SIZE} members, near their own level if they can, and those with the renown and the gold for it keep up to ${G.simulation.maxExtras} more. A few keep slaves.\n\n`
    + `Each has a leader, who runs its gold and never leaves. Its party relationship with yours averages its members' (see Relationship), the leader's counting most.\n\n`
    + `A party lasts as long as someone is left to lead it; its slaves then go to the slave market.`);
  add('Quests', 'Quest Types',
    `Every quest has a type, shown on its card (${hover} it for the details), and the battle's top bar tracks its objective. Each has its own entry:\n\n`
    + Object.entries(OBJECTIVES).map(([type, o]) => {
      // Board quests that only some ranks post say which.
      const ranks = [...RANKS].reverse().filter((r) => G.questTypes.weights[r][type as QuestType] > 0);
      return `• ${o.name}${ranks.length && ranks.length < RANKS.length ? ` (${ranks.length > 2 ? `${ranks[0]} to ${ranks[ranks.length - 1]}` : ranks.join(' and ')} rank)` : ''}`;
    }).join('\n'));
  for (const o of Object.values(OBJECTIVES)) add('Quests', o.name, o.goal());
  const HG = G.huntersGuild;
  const HB = G.questTypes.bounty.wanted;
  add('Quests', 'Special Quests',
    `Bounty Hunts and Treasure Hunts never reach the Quest Board: the Hunter's Guild offers them (a location in ${G.city}), and rivals never get them. Up to ${HG.offers} are on offer at a time: a new one ${HG.newEveryDays === 1 ? 'every day' : `every ${HG.newEveryDays} days`}, each staying ${HG.staysDays} days. Rank doesn't matter: any party can claim one it has the renown for, and most are ${HG.skulls[0]} to ${HG.skulls[1]} skulls.\n\n`
    + `Claiming one costs renown, paid at once: ${HG.claimRenownShare === 1 ? 'as much as a board quest like it would earn' : `${pct(HG.claimRenownShare)} of what a board quest like it would earn`}. Special quests earn no renown, but failing one or losing members on it still costs renown. They pay no gold of their own (and so no loot cuts): what you bring home is the reward, and the card shows the most it can be: often 2 to 3 times the gold of a board quest like it.\n\n`
    + `• Bounty Hunt: the prisoners you take from a band of outlaws (or a single one). The ringleader is wanted at level ${HB.leader} and the rest of the band at level ${HB.band}, so each is worth a lot (see Bounties). The dead pay nothing.\n• Treasure Hunt: a valuable in every chest, and a relic for opening ${treasureNeeded()} of ${G.questTypes.treasure.chests} (see Relics).`);
  add('Quests', 'Relics',
    `The prize of a Treasure Hunt: a thing holding magical power, worth ${pct(G.questTypes.treasure.relicShare)} of all the treasure, more for more dangerous hunts. Like any essence, it's used for XP or sold (see Essences).`);
  add('Quests', 'Completion',
    `When a quest's battle ends, however it ends, the quest is scored by how much of its objective was done, and earns that share of the full reward (gold, renown and XP). Each type has a mark that earns the full reward:\n`
    + Object.values(OBJECTIVES).map((o) => `• ${o.name}: ${pct(o.fullAt)}`).join('\n') + '\n\n'
    + `If the whole party falls, enemies still on the map count as not defeated.`);
  add('Quests', 'Reporting Back',
    `A quest is completed once the party is back in the city. The members gain their XP right after the battle, but the gold, the renown (won or lost), any promotion and your sponsor's pay come with the report at the city gate.\n\n`
    + `Until then it's still your quest, so you can't accept another. If nobody makes it back, the quest fails and pays nothing, and the party's loot and prisoners are lost.`);
  add('Quests', 'Failure',
    `A quest fails when it earns less than ${pct(G.questTypes.failBelow)} of its reward. It still pays the share it earned, but costs renown, up to ${C.moraleFailedQuest} Morale and ${K.relationshipFailedQuest} to ${K.relationshipFailedQuest + K.relationshipFailedQuestShortfall} relationship: the further short it fell, the more.`);
  add('Quests', 'Losing Members',
    `Each member who dies on a quest costs ${pct(G.ranks.deathRenown)} of the quest's renown, whether it succeeded or not.\n\n`
    + `A member who quits on you (Morale 0, or a contract member's relationship 0) costs ${G.ranks.quitRenownPerLevel} renown per level. Releasing a contract member yourself doesn't; firing a Party Member does (see Party Members).`);
  add('Quests', 'Leaving',
    `On a quest, a party member standing on the map edge (marked by a faint rim; in an Assault, only the hideout's entrance) can leave the area with Leave the Area: it takes 1 AP and ends their turn, and can't be done while engaged. They're safe, and the battle goes on without them. When the last one leaves, the battle ends and the quest is scored as it stands.\n\n`
    + `Once no enemy is left on the map, the battle is won and everyone leaves at once, unless someone is bleeding out (see Bleeding Out). If the job isn't finished yet (items left to collect, or more to map), you can stay with no more enemy turns and leave later with the Leave Now button in the top bar.`);

  // ---- Rewards ----------------------------------------------------------------------------------
  add('Rewards', 'Pay',
    `Stronger enemies pay more gold. Each quest's pay varies from ${payLo}× to ${payHi}× the usual: cards flag Generous pay and Poor pay. A quest always pays at least as much as its enemies' loot could be worth.\n\n`
    + `Poorly paid quests earn more renown, generous ones less (see Renown). Promotion quests always pay the usual rate.`);
  add('Rewards', 'Loot',
    `Enemies pay no gold themselves, but leave whatever they had that's worth something. A rat has only its hide; a dragon has scales, horns, blood and a mana core.\n\n`
    + `• Materials (hides, claws, venom...): sell them at the Marketplace.\n`
    + `• Valuables (rings, purses, plunder...): sell them at the Marketplace.\n`
    + `• Essences: see their own entry.\n`
    + `• Trophies: proof of killing something dangerous with little else worth taking, such as a goblin or a giant. Turn them in at the city gate for gold.\n`
    + `• Weapons and armor: humans and hobgoblins leave the gear they fought with. It was made for them and fits nobody in your party: sell it at the Marketplace, for half of what the Smithy asks. A human's is about one quality below an adventurer's of the same level. ${Object.values(QUALITIES).filter((q) => q.enemyOnly).map((q) => q.name).join(', ').replace(/, ([^,]*)$/, ' and $1')} gear isn't worth taking.\n\n`
    + `Loot only comes home from a won battle, once no enemy is left on the map, and every enemy defeated counts, including those beyond what the quest asked for. Loot takes room on the way home (see Cargo).`);
  add('Rewards', 'Essences',
    `Some loot holds a soul or magical power: mana cores, soul gems, a demon's heart, a lich's grimoire, a Treasure Hunt's prize... Use one on a member in Equipment for XP, or sell it at the Marketplace.\n\n`
    + `The more it's worth, the more XP it gives: ${ESSENCES.map((d) => `${n(d.value * LOOT.essenceXp)} XP or ${n(d.value)} gold for a ${d.name}`).join(', ')}.`);
  add('Rewards', 'Prisoners',
    `Human enemies who surrender are taken prisoner if you win, if the party has room for them (see Cargo). The city gate won't let them in until each one is registered:\n\n`
    + `• Turned in for a bounty (see Bounties), or\n• Registered as your slave (wanted level ${W.slaveFrom}+ only, if the party has room) for a fee. The higher their bounty, the lower the fee. They start at 0 Obedience.\n\n`
    + `Wanted level ${W.slaveFrom}+ prisoners you turn in are sold at the slave market.\n\n`
    + `An enemy fights with skills of its own, and a prisoner leaves them behind: it comes with no skills, its skill points all free to spend.`);
  const SP = G.sponsors;
  const term = SP.termDays % 7 === 0 ? `${SP.termDays / 7} weeks` : `${SP.termDays} days`;
  const byRenown = [30, 100, 300, 1000].map((r, i) => `×${Math.round(Math.sqrt(r / SP.renownUnit) * 10) / 10} at ${r}${i ? '' : ' renown'}`).join(', ');
  const byRank = RANKS.slice().reverse().filter((r) => SP.rankBonus[r] > 0).map((r) => `+${pct(SP.rankBonus[r])} at ${r}`).join(', ');
  add('Rewards', 'Sponsors',
    `Wealthy patrons at Patrons' Hall pay a party with enough renown, each on their own terms: every payday, for each quest completed (some only for certain types), for each kill of one kind of enemy, for each prisoner taken, or for each showmatch won.\n\n`
    + `Every campaign has its own patrons, with their own names and terms, asking for ${Math.min(...SP.tiers.map((t) => t.minRenown))} renown up to ${Math.max(...SP.tiers.map((t) => t.minRenown))}. Those who ask for more pay more.\n\n`
    + `Signing makes a contract for ${term}. Its pay is set when it starts, by your renown (about ${byRenown}; never less than at the renown the patron asks for) and your rank (${byRank}). When it ends, the patron renews it for another ${term} at a pay set afresh, unless your renown is below what they ask.\n\n`
    + `For kills and prisoners, the patron pays when the party is back in the city, and for quests when they're completed (see Reporting Back).\n\n`
    + `One sponsor at a time. After you end a contract early, no one signs for ${SP.cooldownDays} days.`);
  add('Rewards', 'Bounties',
    `Each prisoner has a wanted level from 1 to ${W.levels}. The higher it is, the rarer and the bigger the bounty; it also grows with how dangerous the prisoner is (a Bandit Chief is worth more than a Thug). In a Bounty Hunt the ringleader is always level ${G.questTypes.bounty.wanted.leader} and the rest of the band level ${G.questTypes.bounty.wanted.band}.\n`
    + W.chances.map((c, i) => `• Level ${i + 1}: ${pct(c)} of prisoners`).join('\n'));

  // ---- Ranks ------------------------------------------------------------------------------------
  add('Ranks', 'Renown',
    `Renown is what moves your party up the ranks. Quests earn it: stronger enemies, longer journeys and lower pay all earn more. Low-paying jobs are how a party makes its name.\n\n`
    + `Renown doesn't fade over time, but failing quests and losing members cost it (see Failure and Losing Members).`);
  add('Ranks', 'Party Rank',
    `Your party's rank (D to S) comes from renown: ${thresholds}. You can take quests at your rank or below.`);
  add('Ranks', 'Promotion',
    `Reaching the next rank's renown posts its promotion quest on the board (gold frame). Completing it in full promotes the party.${G.ranks.highestPromotion === 'S' ? '' : ` There is no promotion past ${G.ranks.highestPromotion} for now.`}\n\n`
    + `Promotion quests have the easier enemies of their rank.`);
  add('Ranks', 'Demotion',
    `A party whose renown stays below its own rank's threshold for ${G.ranks.demotionDays} days in a row drops a rank. The status bar turns red while you're below the line.\n\n`
    + `Climbing back above it in time resets the clock.`);
  const SM = G.showmatch;
  add('Ranks', 'Showmatches',
    `Challenge a rival party from its details on the Leaderboard (⚔ marks those near enough). Showmatches are for ${SM.minRank}-rank parties and up, yours and theirs. Only parties within ${SM.placesApart} places of yours accept, each at most once every ${SM.cooldownDays} days, not on a day they or you already went out, and not while their battle penalties average more than ${pct(SM.maxPenalty)}.\n\n`
    + `Each side bets ${pct(SM.betShare)} of its renown, and the winner takes the loser's bet. There's no gold, loot or prisoners.\n\n`
    + `Your lineup fights their ${SM.fighters} best, as hurt or low on Morale as they are that day, on a ${SM.mapWidth}×${SM.mapHeight} tournament ground: sand inside the stands, a gate at each end, and the same cover on both halves. Beat them all to win; forfeiting counts as a loss.\n\n`
    + `Injuries are ${SM.injuryShare === 0.5 ? 'half' : pct(SM.injuryShare)} of a quest's, and nobody bleeds out. It takes the day like a quest: those who fought skip their schedule (a day of training XP instead) and can go for drinks. A win raises the relationship of your contract members and slaves who fought by ${SM.relationship}.`);
  add('Ranks', 'Adventurer Rank',
    `An adventurer's own rank comes from their level: D 1–${G.adventurerRanks.C - 1}, C ${G.adventurerRanks.C}–${G.adventurerRanks.B - 1}, B ${G.adventurerRanks.B}–${G.adventurerRanks.A - 1}, A ${G.adventurerRanks.A}–${G.adventurerRanks.S - 1}, S ${G.adventurerRanks.S}+.\n\n`
    + `It's separate from your party's rank. A quest of a rank has enemies of that rank's levels.`);

  // ---- Experience -------------------------------------------------------------------------------
  add('Experience', 'Quest XP',
    `A quest gives XP by its skulls: about ${n(at(xp, 0.5))} at half a skull and ${n(at(xp, 10))} at ten.\n\n`
    + `Each member who comes back gets a share: all of it alone, ${[2, 3, 4, 5].map((k) => `${pct(1 / Math.sqrt(k))} each in a party of ${k}`).join(', ')}. Each also gets a day of training XP on top.\n\n`
    + `A quest done in part, or failed, gives the same share of its XP as of its reward (see Completion).`);
  add('Experience', 'Leveling Up',
    `Each level costs more XP than the last: ${n(xpToNext(1))} at level 1, ${n(xpToNext(10))} at level 10, ${n(xpToNext(20))} at level 20.\n\n`
    + `Each level raises stats by their growth (see Talent) and, up to level 25, gives a skill point.`);
  add('Experience', 'Training',
    `A day of Training gives ${trainingXp(1)} XP at level 1, ${trainingXp(10)} at level 10 and ${trainingXp(20)} at level 20.\n\n`
    + `Members who come back from a quest get a day's training XP too, plus a day for every day of the journey.`);
  add('Experience', 'Skill Points',
    `Adventurers have 2 skill points at level 1 and gain 1 a level up to level 25 (26 in all). Each point learns a skill-tree skill or one more rank of it, or a passive, or goes into the Body tab.\n\n`
    + `Points can be moved freely in Skills (Manage Party): ${touch ? 'tap a skill, then Learn or Unlearn' : 'click a skill to learn it (or its next rank), right-click to unlearn'}.`);
  add('Experience', 'Skill Trees',
    `The Mage and Warrior trees are split into subclasses, and anyone can learn from any of them. Each weapon has a tree of its own (see Weapon Skills). Each skill unlocks at the level of its row, and an upgrade also needs its original skill.\n\n`
    + `A skill another learned skill needs can't be unlearned until that one is.`);
  // "Double Strike, Execute or Lunge".
  const taught = (t: WeaponTreeDef) => t.skills.filter((id) => !t.choices.some((g) => g.indexOf(id) > 0))
    .map((id) => (t.choices.find((g) => g.includes(id)) ?? [id]).map((x) => SKILLS[x].name).join(' or ')).join(', ');
  add('Experience', 'Weapon Skills',
    `Each weapon teaches skills of its own (the Weapon tab in Skills), for a skill point a rank like the other trees:\n${Object.values(WEAPON_TREES).map((t) => `• ${WEAPONS[t!.weapon].name}: ${taught(t!)}`).join('\n')}\n\n`
    + `Taking up another weapon unlearns what only the old one teaches and gives its points back. Take the old one up again and what you knew is learned again, if there are points for it. A better one of the same weapon, or another off hand, changes nothing.`);
  const masteries = Object.values(WEAPON_TREES).flatMap((t) => t!.skills.filter((id) => hasTag(SKILLS[id], 'mastery')).map((id) => `• ${SKILLS[id].name} (${WEAPONS[t!.weapon].name}): ${SKILLS[id].description}`));
  add('Experience', 'Masteries',
    `A mastery is a passive in a weapon's tree. It costs a skill point like any skill, but takes no passive slot.\n\n${masteries.join('\n')}`);
  add('Experience', 'Skill Ranks',
    `Many tree skills have ranks, shown by the diamonds under them. Each rank costs a skill point and makes the skill stronger: more damage or healing, less mana, a shorter cooldown. ${Hover} a skill to see what its next rank adds.`);
  add('Experience', 'Upgrades',
    `An upgrade (↑) is learned on top of its original skill and replaces it: it takes the original's place on the skill bar, and the original's points stay spent.\n\n`
    + `Some upgrades take numbers from the original's rank: Blitz has Charge's reach and number of hits, and costs Charge's mana + 20.`);
  add('Experience', 'Skill Choices',
    `Some skills are a choice, joined by "Or" on the tree: Blitz or Heroic Leap, Quick Cleanse or Deep Cleanse, and one in most weapons' trees. Learning one locks the others until you unlearn it.`);
  add('Experience', 'Body',
    `A skill point in the Body tab raises Health, Mana, P.Atk or M.Atk by twice its base growth per level: ${bodyStats().map((k) => `+${bodyGain(k)} ${STAT_INFO[k].name}`).join(', ')}. Talent doesn't change it.\n\n`
    + `Each Body stat takes at most a third of the adventurer's level in points (rounded up).`);
  add('Experience', 'Talent',
    `Health, Mana, P.Atk and M.Atk each have a talent grade that sets how fast they grow per level: ${(['S', 'A', 'B', 'C', 'D', 'F'] as const).map((g) => `${g} ${pct(growth[g])}`).join(', ')}. Talent doesn't change level-1 stats, so it shows more the higher an adventurer levels. Armor and Resist have none: they grow the same for everyone.\n\n`
    + `An adventurer's overall talent is about the average of their grades, with + or − when it leans toward the next one. Talented adventurers cost more to hire and to buy.`);

  // ---- Party ------------------------------------------------------------------------------------
  add('Party', 'Lineup',
    `The party holds up to ${G.maxRoster} members, and up to ${MAX_PARTY_SIZE} go on a quest: the lineup. In Manage Party, drag members into the ${MAX_PARTY_SIZE} lineup slots at the top; the slot order is who deploys first. Drag a member out of the slots to bench them.\n\n`
    + `Anyone can be benched, the main character too, as long as one member goes. Benched members stay in the city and follow their schedule.`);
  add('Party', 'Classes',
    `The adventurers you meet follow a class: their weapon, armor, skills and training all suit it, and it usually suits their talents. The guild hall shows each one's.\n\n`
    + CLASS_IDS.map((id) => `• ${CLASSES[id].name}: ${CLASSES[id].role}`).join('\n')
    + `\n\nIt's only how they've trained so far: once they're in your party, you choose what they learn, and can change all of it with Reset All.`);
  const groupList = (ids: string[]) => TRAIT_GROUPS.filter((g) => ids.includes(g.id))
    .map((g) => `• ${g.name}: ${TRAIT_IDS.filter((t) => TRAITS[t].group === g.id).map((t) => TRAITS[t].name).join(', ')}`).join('\n');
  add('Party', 'Traits',
    `Adventurers have 1 to ${MAX_TRAITS} traits, rolled when they're made. Battle traits change how they fight and grow; non-battle traits touch Morale, Health, relationships, the road and work. The first two are one of each; a third can be either. Most help in one way and cost in another (Hulking: more Health in battle, less Movement); good ones only help, bad ones only hurt. ${Hover} a trait's name for what it does.\n\n`
    + `Some battle traits suit a build:\n${groupList(['tank', 'physical', 'mage', 'assassin'])}\n\n`
    + `Your main character picks up to ${MAX_TRAITS} when you start (or none); so do custom recruits.\n\n`
    + `Each good trait you know an adventurer has raises what they ask and sell for by ${pct(TRAIT_KIND_VALUE.good - 1)} (a rare one ${pct(RARE_GOOD_VALUE - 1)}); each bad one lowers it by ${pct(1 - TRAIT_KIND_VALUE.bad)}.`);
  add('Party', 'Hidden Traits',
    `The traits of adventurers you meet (in the guild hall, at the slave market, in rival parties, as prisoners) are hidden: each shows as ? until the first time it takes effect, such as a Glutton's first meal or a Hot-Headed member's first charge at the enemy. The log says when one shows itself, and from then on it's known.\n\n`
    + `Hidden traits work all the same; they just don't count toward what an adventurer asks or sells for until they're known.`);
  add('Party', 'Party Leader',
    `Your main character leads the party. They have no contract: they take no pay or cut, can't be dismissed, and stay even at 0 Morale.\n\n`
    + `They can die like anyone else. You then choose another member to lead, who is your main character from then on:\n• A contract member's contract ends, and their savings join the party's gold\n• A slave goes free\n\n`
    + `If nobody is left in the party, the game is over.`);
  add('Party', 'Equipment',
    `Every adventurer has a weapon, body armor and, beside a one-handed weapon, an off hand (see Off Hands). Quality multiplies a piece's base stats: Crude ×1, Common ×2, Fine ×4, Masterwork ×7.\n\n`
    + `• Weapons set the Basic Attack's range. The Bow also has Switch Mode; one-handed weapons (Sword, Mace, Dagger) leave room for an off hand and its skills.\n• The Bow hits for less than melee weapons but reaches much farther.\n• Body armor gives Armor: Cloth the least, then Leather, Mail and Plate. Cloth leaves all of your max mana; each of the others cuts more of it than the last.\n• Unarmed: ×0.6 P.Atk. No body armor: ×0.6 Armor.\n\n`
    + `Gear is made to fit one person, and nobody else can wear it: have more made at the Smithy. What your main character replaces stays in the stash, and they can put it back on in Manage Party > Equipment. Members who leave take their gear with them; what a slave you sell, or anyone who dies, leaves behind can only be sold. Gear sells for ${pct(SMITHY.resale)} of the Smithy's price.`);
  add('Party', 'Off Hands',
    `A one-handed weapon leaves a hand free for an off hand. Together they cost and give about what a two-handed weapon does: ${pct(PAIR_SPLIT.main)} from the weapon, ${pct(PAIR_SPLIT.off)} from the off hand.\n\n`
    + `• Shield: Block takes ${pct(SKILLS.block.block!)} off the damage from the enemy you're engaged with or, while you aren't engaged, from projectiles. Shield Slam hits harder the more Armor you have.\n`
    + `• Off-Hand Dagger: Quick Attack is a stab for 1 AP. Dagger Throw throws the dagger for a full hit, and then neither can be used again that battle.\n`
    + `• Hand Bow: a shot that counts as a basic attack. It starts each battle loaded; Reload (1 AP) readies the next one. It can't be fired while engaged.\n\n`
    + `A weapon that takes both hands leaves no room for an off hand: putting one on takes the off hand off (yours goes to the stash, anyone else sells theirs).`);
  add('Party', 'Contracts',
    `Contracts run ${K.terms.join(', ')} weeks. Base pay is due every payday for the days worked, so a member hired midweek gets only part of a week. Signing one raises their relationship with you to at least ${K.startingRelationship}.\n\n`
    + `When a contract ends, the member sits out of quests and you have ${K.graceDays} days to renew it in Manage Party (see Renewal); if you don't, they leave at the End Day after, paid what they're owed. If you can't pay those final wages, they leave without them and it costs renown, as if they'd quit.`);
  add('Party', 'Demands',
    `A contract candidate asks for two things, and both must be met: more of one doesn't make up for less of the other.\n\n`
    + `• Base pay: gold every week, more for higher levels and talent\n• Loot cut: a share of each quest reward, about ${K.cutPct}% at any level\n\n`
    + `They ask more the greedier they are and the longer the term, and less the poorer they are. A new offer starts at a ${K.openingCutPct}% cut.`);
  add('Party', 'Negotiation',
    `A candidate who turns an offer down says which terms fall short (the pay, the cut, or both) and makes a counter-offer, usually asking a bit more than they'd really settle for (greedier adventurers ask more). An offer close to what they want is countered politely; a low one offends them.\n\n`
    + `Each rejected offer uses up patience (counters cost 1, insults 2). Once it runs out they walk away and won't talk to you for a week.`);
  add('Party', 'Hiring Renown',
    `Contract candidates want a party of standing: the renown at which a party reaches their own rank (${(['C', 'B', 'A', 'S'] as const).map((r) => `${r}-rank adventurers ${G.ranks.renown[r]}`).join(', ')}; D-rank adventurers join anyone).\n\n`
    + `A party short of it pays more: up to +${pct(G.hiring.maxPremium)} at ${pct(G.hiring.hardShare)} of it, less the closer you get. Below ${pct(G.hiring.hardShare)} they won't sign at all. An adventurer whose rank is above your party's also has less patience.\n\n`
    + `Renewals, Party Members and slaves aren't affected.`);
  add('Party', 'Renewal',
    `Renew an ending contract in Manage Party. A good relationship lowers their demands, by up to ${pct(K.renewalDiscountAtMax)} at 100, and gives them more patience. Walking out of a renewal ends the contract on the spot.\n\n`
    + `Wages earned under the old terms are paid at the next payday.`);
  add('Party', 'Releasing',
    `Releasing a contract member before their term ends breaks the contract: you pay them ${pct(K.releaseShareOfRemaining)} of what the rest of the term is worth (base pay and loot cut), but never more than ${K.releaseMinWeeks} week${K.releaseMinWeeks === 1 ? '' : 's'} of it. Once the term has ended, there's no buyout.\n\n`
    + `Either way, you also pay the base pay they've earned since the last payday.`);
  const SC = G.scouting;
  add('Party', 'Custom Recruits',
    `The guild can find an adventurer of your own design (Adventurer Guild, Guild Master tab): name, look, starting gear, skills, talents and up to ${MAX_TRAITS} traits. They come at level 1 and join as a Party Member with ${SC.relationship} relationship.\n\n`
    + `Every talent starts at ${SC.startGrade}. Each step up costs more renown than the last: the 1st step 1 renown, the 2nd 4, the 3rd 9, the 4th 16, and so on. Each good trait costs renown too: ${SC.traitRenown.common} for a common one, ${SC.traitRenown.uncommon} uncommon, ${SC.traitRenown.rare} rare (mixed and bad traits are free). The search takes a day for every ${SC.renownPerDay} renown (at least one).\n\n`
    + `The renown is paid when the search starts, and there's one search at a time. If your party is full when they're found, they wait until there's room.`);
  add('Party', 'Party Members',
    `A Party Member is a contract member for good: no term, no renewals, and the lowest pay and cut anyone at their level would take, adjusted as they level.\n\n`
    + `A contract member, or someone in the guild hall you know, agrees once their relationship is high enough. The more renown your party has for their level, the sooner they agree; greedy adventurers take longer.\n\n`
    + `Firing one costs ${pct(G.partyMember.fireRenownShare)} of your renown, and their relationship falls by ${pct(1 - G.partyMember.fireRelationshipShare)}.`);
  add('Party', 'Relationship',
    `Each adventurer's relationship with your party, out of 100. They keep it wherever they go (the guild hall, a rival party, the slave market), and start from it if you sign or buy them again.\n\n`
    + `Contract members: lowers their demands when you renew, and decides when they'll become a Party Member. At 0 they quit. Slaves: their Obedience follows it.\n\n`
    + `Rises:\n• +${K.relationshipPerQuest} per quest completed together\n• +${SM.relationship} per showmatch won together\n• +${T.campRelationship} a night camped together on the road when nobody goes hungry\n• +${G.guildDrink.relationship} for a drink (${G.guildDrink.price} gold; once a day each, at the guild or in Manage Party)\n• A gift of gear: the dearer, the more (see Gifts)\n\n`
    + `Falls:\n• −${K.relationshipFailedQuest} to −${K.relationshipFailedQuest + K.relationshipFailedQuestShortfall} per failed quest together (the further short, the more)\n• −${C.lowMoraleRelationshipPerDay} a day while Morale is below ${C.lowMorale}\n• −${-K.relationshipUnpaid} per missed payday (contract members)\n• Halved when you fire a Party Member`);
  // What a gift of each quality the Smithy makes is worth: "+1 for Crude, +5 for Common...".
  const gifts = (upgrade: boolean) => [...SMITHY.buyQualities, ...Object.keys(SMITHY.orderDays)]
    .map((q) => `+${giftPoints(Math.min(100, giftRelationship(QUALITIES[q].value, upgrade)))} for ${QUALITIES[q].name}`).join(', ');
  add('Party', 'Gifts',
    `Any gear the Smithy makes for a member (not your own character) is a gift, theirs to keep even if they leave. They wear it, sell the piece it replaces (${pct(SMITHY.resale)} of its price goes to their wealth), and from then on save up to upgrade the gift instead.\n\n`
    + `It raises their relationship, more for a better piece than the one they had:\n• Better: ${gifts(true)}\n• The same or worse: ${gifts(false)}\n\nThose are for a two-handed weapon or armor. A one-handed weapon raises it by ${pct(PAIR_SPLIT.main)} of that, an off hand by ${pct(PAIR_SPLIT.off)}.`);
  add('Party', 'Wealth',
    `Every adventurer has their own gold from the pay they receive, and takes it with them if they leave. You only see how well off they are: ${G.wealth.tiers.map((t) => t.name).join(', ')}. Your leader has none: the party's gold is theirs.\n\n`
    + `In the guild hall, they do Minor Quests, resting when they need to, and pay their own food and lodging; in your party, you pay for both. The poor ask less for a contract.\n\n`
    + `Each End Day in the city, a party member may upgrade their weapon or armor one quality at the Smithy, if they can afford it. ${Hover} Wealth in Manage Party to see what they're saving for.`);

  // ---- Slaves -----------------------------------------------------------------------------------
  add('Slaves', 'Slave Prices',
    `A slave is worth more the higher their level and talent. Their price, to buy them or what the market pays for them, drops with their Obedience: −${S.priceObedienceShare}% per point below 100, so a slave at 0 Obedience costs ${pct(1 - S.priceObedienceShare)} of their full value.\n\n`
    + `Slaves have no wage, but expect the same food and lodging as anyone.`);
  add('Slaves', 'Slave Tax',
    `Every slave you own is taxed ${pct(S.weeklyTaxShare)} of their full value each payday, whatever their Obedience. If you can't pay a slave's tax, the city seizes them and sells them at the slave market.`);
  add('Slaves', 'Obedience',
    `Slaves only, out of 100. Below 100: all battle stats −1% per ${G.combat.obedienceStep} missing, and their price drops. Below ${S.workObedience}, they can't do Minor Quests or mind the Marketplace stall.\n\n`
    + `Slaves at the market have an Obedience around 50, and keep it when bought. Registered prisoners start at 0.\n\n`
    + `Each day it moves toward their relationship, but never past it: treat them well to make them obedient. A new slave's relationship starts between ${S.startingRelationship[0]} and ${S.startingRelationship[1]} by their personality: Greedy ones lowest, Modest ones highest.\n\n`
    + `Falls:\n• −${S.obediencePerFight} per battle fought\n• −${S.obediencePerWorkDay} per day of Minor Quests or Marketplace`);
  add('Slaves', 'Slave Market',
    `Prices follow supply: short stock raises them, a glut lowers them (${pct(G.market.priceIndex[0])}–${pct(G.market.priceIndex[1])} of usual), and they drift from day to day. Shipments arrive twice a week; the screen shows the next one.\n\n`
    + `The market buys your slaves for ${pct(S.sellBackShare)} of the current price. It doesn't buy prisoners.`);

  // ---- Battle -----------------------------------------------------------------------------------
  add('Battle', 'Action Points',
    `Every unit gets 3 AP a turn: a movement AP and two action AP. Skills use the movement AP first, so move before you act.\n\n`
    + `• Free skills cost nothing and can be used at any time.\n• 1 AP skills: two fit after a move.\n• 2 AP skills (most attacks): one fits after a move. A unit that stays put has 1 AP to spare for a 1 AP skill, before or after.\n• 3 AP skills take the whole turn, so they can't follow a move.\n• A second move costs 2 AP (see Dash).\n• Quick Cast makes your next 2 or 3 AP spell this turn cost 1 AP (use it again to cancel for a refund); In the Zone makes two basic attacks free.`);
  add('Battle', 'Dash',
    `A Dash is a second move, for 2 AP. With all 3 AP a unit can move and then Dash, but that leaves nothing to attack with.\n\n`
    + `• White tiles are one move away. Violet ones take a Dash: ${touch ? 'tap' : 'click'} one to make both moves in one go.\n• Once its movement AP is spent, a unit with 2 AP left can still Dash.\n• It stops after the first move if it spots an enemy, with its 2 AP left.\n• An engaged unit has to break away first.\n• Enemies Dash too, when you're out of their reach.`);
  add('Battle', 'Move Preview',
    `${touch ? 'Tapping' : 'Clicking'} a tile in a unit's move range only previews the move: a faded copy of the unit shows where it would stand, and nothing happens yet.\n\n`
    + (touch
      ? `While previewing, pick the unit's skills to see what they would reach from the planned tile. Tap the tile again or press Confirm Move to make the move; tapping the unit cancels it.\n\n`
      : `While previewing, hover or pick the unit's skills to see what they would reach from the planned tile. Click the tile again, press Confirm Move or Enter to make the move; right-click or Esc cancels it.\n\n`)
    + `Aiming a skill from the planned tile and ${touch ? 'confirming' : 'clicking'} a target makes the move and then uses the skill, if it can still reach from where the unit ends up (overwatch or a hidden enemy can stop it short). 3 AP skills can't follow a previewed move, and only free ones can follow a Dash. Toggles and Switch Mode are used on the spot without moving.`);
  if (touch) {
    add('Battle', 'Touch Controls',
      `• Tap a unit to select it, and a tile in its move range to preview the move; tap the tile again to make it.\n`
      + `• Tap a skill, then a target to preview the skill on it; tap the target again to use it. Tapping off the highlighted tiles cancels.\n`
      + `• Drag the map with one finger to scroll it, and pinch to zoom.\n`
      + `• Tap anything to see its details; the next tap closes them.\n`
      + `• Swipe a list to scroll it.`);
  }
  add('Battle', 'Skill Bar',
    `The bar under the board holds the selected member's skills, each shown by its name and icon, a red number over the icon while it's on cooldown, and its cost along the bottom: AP as icons and mana as a blue number. ${Hover} a slot to see the skill's details.\n\n`
    + `• ○ Free\n• ● 1 AP\n• ●● 2 AP\n• ●●● 3 AP\n\n`
    + (touch
      ? `Drag a slot onto another to swap them, and use ▲ ▼ beside the bar for more pages.`
      : `Keys 1 to 0 pick a slot. Drag a slot onto another to swap them, and use ▲ ▼ beside the bar (or [ and ]) for more pages.`));
  add('Battle', 'Undo',
    `Undo Move takes back a unit's moves this turn, a Dash included, giving back their AP. You have ${UNDO_LIMIT} undos per battle; the button shows how many are left.\n\n`
    + `A move is locked in once:\n• that unit uses a skill or another unit on your team moves or acts,\n• it was shot by overwatch, caught in a zone, bumped into a hidden enemy or was seen by an unaware enemy on the way,\n• it spotted an enemy you couldn't see before, or\n• it revealed more than ${UNDO_REVEAL_TILES} new tiles of fog.\n\n`
    + `Movement skills can never be undone. ${Hover} the button to see why a move is locked.`);
  add('Battle', 'Movement',
    `Movement points are spent on each tile entered:\n• Road, bridge: ${MOVE.road}\n• Grass and other open ground (sand, snow, floors): ${MOVE.grass}\n• Tall crops: ${MOVE.crops}\n• Undergrowth, rubble, scree, snowdrifts: ${MOVE.undergrowth}\n• Shallow water, mud: ${MOVE.river}\n\n`
    + `Trees, rocks, walls, deep water and low obstacles (a cart, a tomb) can't be entered. Climbing over cover or a ledge costs extra (see Cover and High Ground).\n\n`
    + `• Units can't walk through other units, friend or foe; only leaps and teleports get past them.\n• Units can step diagonally for ${STAT_CONFIG.diagonalMoveCost}× the tile's cost, but not past the corner of anything solid, the end of a fence or ledge, or another unit.\n• Movement left rounds up for the next step: with 3.5 left, a unit can still take a 4-cost step.\n\n${Hover} a tile in a unit's move range to see what getting there costs.`);
  const slower = (missing: number) => pct(STAT_CONFIG.injury.movementLoss * missing ** STAT_CONFIG.injury.exponent);
  add('Battle', 'Injury',
    `The more Health a unit is missing in battle, the slower it moves, friend or foe: ${slower(0.5)} less Movement at half Health, ${slower(0.75)} at a quarter, up to ${slower(1)} when it's about to fall. Healing gives it back.\n\n`
    + `Charge and other skills that go by Movement reach less far too.`);
  const { light, heavy } = STAT_CONFIG.cover;
  add('Battle', 'Cover',
    `Fences, stone walls and the like stand between two tiles. They shelter a unit leaning on them from what comes over them, and only from that side.\n\n`
    + `• Light Cover (fence, hedge, log, gravestones): −${pct(light.shots)} damage from shots, −${pct(light.blows)} from blows struck across it, ${light.cross} extra Movement to climb over.\n`
    + `• Heavy Cover (stone wall, boulders, barricade): −${pct(heavy.shots)}, −${pct(heavy.blows)} and ${heavy.cross} extra Movement.\n`
    + `• A low obstacle that fills a tile (a cart, a tomb) is Heavy Cover for the units beside it.\n\n`
    + `A shot from right across it loses only as much as a blow. Indirect shots drop behind cover, and spells that come down on the ground go round it. Charges can't cross what they can't break.\n\n`
    + `${Hover} a tile to see its cover: a full shield for Heavy, half a shield for Light.`);
  const { highGround } = STAT_CONFIG;
  add('Battle', 'High Ground',
    `Hills, terraces and shelves stand a level above the ground around them.\n\n`
    + `• Attacks on someone below deal ${pct(highGround.damage)} more damage, and attacks from below ${pct(highGround.damage)} less.\n• A unit up there sees ${highGround.vision} tile further for each level.\n• High ground blocks the view between units on both sides of it.\n\n`
    + `Walk up by a slope, or climb the ledge for ${highGround.climb} extra Movement (${highGround.drop} down). Charges can't take a ledge. A unit thrown off one falls and takes ${pct(STAT_CONFIG.collision.maxHealth)} of its max Health, reduced by Armor.`);
  add('Battle', 'Undergrowth',
    `Undergrowth hides a unit from every side: projectiles, Indirect ones too, deal ${pct(STAT_CONFIG.concealment.undergrowth)} less damage to it. Tall crops do the same for ${pct(STAT_CONFIG.concealment.crops)}. Melee attacks, area spells and zones hit as usual.\n\n`
    + `It counts together with cover.`);
  add('Battle', 'Rough Ground',
    `Ground that costs more Movement than grass (undergrowth, crops, rubble, snowdrifts, mud, shallow water) also counts as 2 tiles for charges, so they reach less far across it. Leaps and teleports don't mind.\n\n`
    + `Fliers and spiders move over any ground as if it were grass, cover and ledges included.`);
  add('Battle', 'Shallow Water', `Wading into shallow water puts out Burn, and a unit standing in it at the end of its turn stops burning before it's hurt. A Blizzard or Frozen Ground can freeze it over, and Lightning Strike runs through it to the tiles around. Units thrown into deep water crash as if it were a wall.`);
  const made = [...Object.values(COVERS), ...Object.values(PROPS)];
  const breaks = (tough: number) => made.filter((m) => m.tough === tough).map((m) => m.name.toLowerCase()).join(', ');
  const learnable = [...new Set([...Object.values(WEAPONS).flatMap((w) => w.skills), ...TREE_SKILLS])].map((id) => SKILLS[id]);
  const skillsWith = (tag: string) => learnable.filter((s) => hasTag(s, tag)).map((s) => s.name).join(', ');
  add('Battle', 'Breaking Terrain',
    `Heavy hits break what stands where they land, and the cover they strike over. The hit itself still counts that cover.\n\n`
    + `• Easily broken (${breaks(1)}): a charge runs straight through, and a unit thrown into them is enough.\n`
    + `• Smashing skills (${skillsWith('smashing')}; ogres, minotaurs, golems) also break: ${breaks(2)}.\n`
    + `• Shattering skills (${skillsWith('shattering')}; hill giants, great dragons) also break: ${breaks(3)}, ruined walls, palisades, bridges. They fell trees.\n\n`
    + `You can aim these at a thing with nobody there. Boulders, wells, cliffs, buildings and solid walls never break.`);
  const { burning, tileStacks } = STAT_CONFIG;
  add('Battle', 'Wildfire',
    `Undergrowth, crops, trees, bridges and wooden things catch fire once fire has lain on their tile long enough: Firestorm or Burning Ground. A direct hit from a fire skill doesn't light them. Snowy trees and what grows underground don't burn.\n\n`
    + `• Fire adds stacks to a tile as to a unit standing there. At ${tileStacks.needed}, by the end of the second round, what's on it catches fire.\n`
    + `• Whoever enters a burning tile, or ends a turn on one, gets a stack of Burn.\n`
    + `• At the end of each round, it has a ${pct(burning.spread)} chance to spread to each thing that burns on the tiles next to it (not diagonally). A stone wall in between stops it. Draft always spreads it.\n`
    + `• Undergrowth burns for ${burning.undergrowth} rounds, crops ${burning.crops}, trees and bridges ${burning.tree}, other wooden things ${burning.wood}. Then they're gone, and a burnt tree no longer blocks the view. Undergrowth hides nobody once it's alight.\n`
    + `\nRain, Blizzard and Frozen Ground put it out. ${Hover} a tile to see its stacks, or if fire may reach it.`);
  add('Battle', 'Ice',
    `Shallow water and mud freeze once a Blizzard or Frozen Ground has lain on them long enough. It adds stacks to a tile as to a unit standing there, and at ${tileStacks.needed}, by the end of the second round, the tile freezes. A direct hit from an ice skill doesn't freeze it.\n\n`
    + `• They stay frozen until a Firestorm or Burning Ground melts them. Fire melts snowdrifts too.\n• Ice and frozen mud are as quick to walk on as grass.\n• A unit thrown onto ice slides on across it.`);
  const lands = (list: readonly Look[]) => list.map((l) => `• ${LANDS[l].name}: ${LANDS[l].about}`).join('\n');
  add('Battle', 'Landscapes',
    `Where a quest is decides what you fight on: its details, and the places on the regional map, say which to expect.\n\n`
    + `${lands(['meadow', 'farmland', 'forest', 'river', 'moor', 'hills', 'mountains', 'peaks', 'valley', 'coast', 'ruins', 'graveyard', 'slums', 'sewers', 'cave'])}`);
  add('Battle', 'Hideouts',
    `An Assault is fought in its enemies' hideout: a crypt for the dead, a cave for beasts, and for everyone else whatever the place has.\n\n`
    + `${lands(['cave', 'crypt', 'keep', 'camp', 'sewers'])}\n\n`
    + `The defenders have cover behind each narrow place, facing the entrance. From the other side, it's yours.`);
  const side = (n: number) => `${n}×${n}`;
  add('Battle', 'Map',
    `The party comes in from a random side. In tiles:\n`
    + `• Most quests: ${side(G.questTypes.subjugation.mapSize)}\n• Defense: ${side(G.questTypes.defense.mapSize)}\n• Assault: a ${G.questTypes.assault.length}×${G.questTypes.assault.width} hideout\n`
    + `• A fight on the road: ${side(G.travel.encounters.mapSize)}\n• A showmatch: ${G.showmatch.mapWidth}×${G.showmatch.mapHeight}\n• A Quick Battle: ${STAT_CONFIG.map.width}×${STAT_CONFIG.map.height}\n\n`
    + (touch
      ? `Maps bigger than the board scroll:\n• Drag the map with one finger\n• Tap or drag on the minimap in the top bar\n\nZoom by pinching the map, or with the + and − buttons beside the minimap.\n\n`
      : `Maps bigger than the board scroll:\n• WASD or the arrow keys\n• Drag with the right mouse button (a right-click without a drag still cancels)\n• Click or drag on the minimap in the top bar\n\nZoom with the mouse wheel, the + and − keys, or the + and − buttons beside the minimap.\n\n`)
    + `The view follows the unit you select, and the enemies you can see as they act. On the minimap, your party is blue and the enemies you can see are red.`);
  add('Battle', 'Map Area',
    `On an Explore quest, seeing a place isn't enough: it has to be mapped. Any member can use Map Area for ${SKILLS.map_area.ap} AP, which puts everything they can see on the map. It can follow a move.\n\n`
    + `• The button (below End Turn${touch ? '' : ', or M'}) says how much of the area it would add. While you preview a move, that's from the new tile.\n• Mapped ground has a blue tint, on the minimap too.\n• ${pct(G.questTypes.fullAt.explore)} of the area earns the full reward. Less pays less, as on any quest.`);
  add('Battle', 'Fog of War',
    `Each side sees only the tiles within its units' Vision (${STAT_CONFIG.base.vision} tiles) that they have line of sight to: rocks, walls, trees, buildings and higher ground block it. Enemies outside that are hidden, and the map shows those tiles darkened.\n\n`
    + `• You can't aim at a unit you can't see, but area attacks and zones still hit it.\n• Overwatch only fires on units its side can see.\n• Walking into an unseen enemy stops you in front of it.\n• The battle log shows units you can't see as ???.\n• Enemies play by the same rules: they go where they last saw you, and each turn they learn where your units stood at the start of your last turn (not Stealthed ones).\n\n`
    + `Revelation (Holy) reveals every enemy within 15 tiles for a turn.`);
  add('Battle', 'Patrols',
    `On Subjugation, Collect Resources, Explore, Bounty Hunt and Treasure Hunt quests the enemies don't know you're there at first: they wander slowly (at ${WANDER_PACE * 100}% of their Movement), all but in Collect Resources in a few loose patrols, until they're alerted (see Alarms).\n\n`
    + `A careful party can strike from where it isn't seen, and pick off one patrol before the next arrives.`);
  add('Battle', 'Alarms',
    `An enemy is alerted the moment it sees a party member, even in the middle of your move, or at the start of its turn if it was hurt. It shouts, and every unaware enemy within ${SHOUT_RADIUS} tiles wakes up at the start of the enemy's next turn and shouts in turn, so the alarm spreads through a patrol and on to any patrol nearby.`);
  add('Battle', 'Enemy Sight',
    `While enemies are unaware of you, the tiles each one you can see is watching are tinted yellow. A party member seen standing on one alerts it (see Alarms), so stay outside the yellow to sneak up. Rocks, walls, trees and higher ground block an enemy's sight, and Stealthed units aren't seen.`);
  add('Battle', 'Posts',
    `In an Assault the enemies hold posts in their hideout: each stays within ${DEFEND_LEASH} tiles of its post until it sees a party member itself or is engaged. Then it leaves to fight, and goes back once it loses sight of you.\n\n`
    + `Below half Health it falls back to the next post and fights alongside the group there (and falls back again if it loses half of what it had left).`);
  add('Battle', 'Enemy Behavior',
    `• Beasts act alone and go for the nearest target. When badly hurt they flee, unless their side is still strong enough next to yours: a dragon holds out longer than a lone wolf.\n• Tribal enemies fight as a group, and the whole group runs, for good, once only a third of it is left (or the survivors are badly hurt), unless its side is still strong enough next to yours.\n• Humans go from cover to cover and pick off the weak. When hurt and outmatched they run for the edge, and if cornered they surrender (you take them prisoner if you win). One marked Wavering would run or surrender on its turn as things stand.\n• Evil enemies never flee and go for kills.\n• Humans and tribal enemies steer around your overwatch when they can; beasts and evil run and leap straight through it.\n\n`
    + `${Click} an enemy to see where it can move and hit next turn.`);
  add('Battle', 'Ranges',
    `Ranges use straight-line distance. Ranges of 2 or more round to the nearest tile, so shapes are roundish. Range 1 is the 4 neighbours; 1.5 adds the diagonals.`);
  add('Battle', 'Cooldowns',
    `Cooldowns count from the turn a skill is used. A cooldown of 1 means the skill can't be used again that turn, but it's ready on your next turn; a cooldown of 2 means it skips your next turn and is ready the turn after.`);
  add('Battle', 'Limited Uses',
    `Some skills can only be used a few times in each battle, whatever mana you have left: Heal ${SKILLS.heal.uses} times (${(SKILLS.heal.higherRanks ?? []).map((r) => r.uses).join(' and ')} at higher ranks), Emergency Heal ${SKILLS.emergency_heal.uses} times, Quick Cast ${SKILLS.quick_cast.uses} times, Meditate ${SKILLS.meditate.uses} times. The skill bar shows how many uses are left, and they come back for the next battle.`);
  add('Battle', 'Spells',
    `Spells are the skills of the Mage trees, and the Staff's Magic Bolt. Quick Cast and Manaflow work on them.`);
  add('Battle', 'Mana',
    `Mana is spent by skills and doesn't come back during a battle, except by Meditate (Staff) and the Mana Core passive. Units start each battle with full mana.\n\nEnemies have mana too (the blue bar under their Health). Their skills cost it, those that heal or shield most of all. Once it's gone, they only have their basic attack.`);
  add('Battle', 'Bleeding Out',
    `A party member who falls bleeds out where they fell. They have a turn for every ${C.bleedPerTurn} Health the fall leaves them: 4 turns for a healthy member, 3 for one who went in at 85 Health. Each turn costs them ${C.bleedPerTurn} Health, and at the end of the last one they die.\n\n`
    + `An ally next to them can press Stabilize, which ends that ally's turn. The fallen stay down, but they live. They keep bleeding once no enemy is left: the battle goes on, with no enemy turns, until you've stabilized them. Leave Now ends it early, but anyone still bleeding dies.\n\n`
    + `If the party flees or is wiped out:\n• Anyone still bleeding dies\n• Anyone stabilized has a ${pct(C.leftBehindEscape)} chance to get away`);
  add('Battle', 'Percentages',
    `Percentages on the same stat combine in a set order, whatever they come from:\n\n`
    + `• Bonuses add up and apply first: +25% and +25% make +50%.\n• Then each penalty takes its share of what's left: −25% and −25% leave 56%.\n\n`
    + `So +50% and −25% together make +12.5%.`);
  add('Battle', 'Armor',
    `Every attack hits. Armor reduces the damage taken: each point of Armor is +1% effective health.`);
  add('Battle', 'Resist',
    `Resist shrugs off debuffs: each point is +1% effective resistance. A resisted debuff doesn't apply, but the hit's damage still lands. A skill that adds several stacks (Ignite, Freeze) rolls for each stack on its own.`);
  add('Battle', 'Penetration',
    `P.Pen and M.Pen (from gear and some skills) make the target's Armor count for less against your Physical or Magical damage: the percent first, then the flat amount.\n\n`
    + `Percents from different sources don't simply add up: each takes its share of the Armor the others left.\n\n`
    + `Penetration never takes Armor below 0.`);
  add('Battle', 'Engagement',
    `Hitting a unit with an Engage skill locks you both together, unless it's already engaged with someone else (the Engage skill itself steals that engagement, with no opportunity attack). While engaged you can only move around your opponent (see Circling), and only attack them, with Melee attacks, your basic attack or skills that swing it (and heal or cleanse yourself). Spells, other ranged attacks and the Hand Bow wait until you break free.\n\n`
    + `Disengage breaks free, but your opponent gets a free basic attack. Disengage skills (like Shadow Step) slip out with no free attack. Knockbacks, pushes (Sonic Boom) and falling also end it.\n\n`
    + `An engaged unit always faces its opponent, and turns with them: they can circle it, but never get behind it. Its back is to the 3 tiles on the far side, where anyone else can Backstab it from.`);
  const near = STAT_CONFIG.spacing.attackPenalty;
  const share = (n: number) => pct(1 - (1 - near) ** n);
  add('Battle', 'Spacing',
    `Units need room to fight. Everything next to a unit lowers its P.Atk and M.Atk: other units, friend or foe, and walls, rocks, trees and buildings. Each takes ${pct(near)} if it's straight beside it, ${pct(near * STAT_CONFIG.spacing.diagonal)} if it's diagonal.\n\n`
    + `• Each one takes its share of what's left: 2 straight beside a unit make −${share(2)}, 4 make −${share(4)}.\n• Heals and shields go by M.Atk, so they get weaker too.\n• A Spear or Staff strikes from 2 tiles away, out of the crowd.\n• The fallen don't count, and neither do Stealthed enemies, deep water, cover, low obstacles or the edge of the map.\n\n`
    + `The unit panel shows it as Crowded. While you preview a move, it shows what the new tile would make of it.`);
  add('Battle', 'Circling',
    `An engaged unit can spend its movement AP to step around its opponent, with ${STAT_CONFIG.circling.movement === 0.5 ? 'half' : pct(STAT_CONFIG.circling.movement)} its Movement: usually ${Math.floor((STAT_CONFIG.base.movement * STAT_CONFIG.circling.movement) / STAT_CONFIG.movementCosts.grass)} steps on grass. It stays next to its opponent the whole way, who gets no free attack.\n\n`
    + `• It gets a unit out of a crowd, or makes room for a friend (see Spacing).\n• It turns the opponent's back toward your allies, for Backstab.\n• Enemies circle too.\n• The free move from Hit and Run circles too. Dash and Movement skills still need you to break away first.`);
  const crash = STAT_CONFIG.collision.maxHealth;
  add('Battle', 'Collisions',
    `A unit thrown back (Arcane Pulse, Circle Swing, an ogre's Smash) or pushed (Sonic Boom) into something takes ${pct(crash)} of its max Health for each tile the throw had left: ${pct(crash * 2)} if a 2-tile throw is stopped at once. Armor reduces it, and shields absorb it.\n\n`
    + `• Anything solid, cover, a ledge above, deep water and other units all count. Only the thrown unit is hurt.\n• Off a ledge it falls: that hurts like one tile left, and it stays where it lands.\n• The edge of the map just stops it.\n\n`
    + `The skill's preview shows how far the unit would go and what it would hit.`);
  add('Battle', 'Threats',
    `The Threats button (above the map${touch ? '' : ', or T'}) shades every tile the enemies you can see could hit on their next turn, redder where more of them can. ${touch ? 'Previewing a move' : "Hovering a tile in a unit's move range"} also says how many could hit the unit there, and for how much.\n\n`
    + `• It counts the strongest attack each of them will have ready.\n• Enemies you can't see, and those still unaware of you, aren't counted.\n• An engaged enemy only threatens its opponent.\n\n`
    + `${touch ? 'Tap' : 'Click'} an enemy to see the reach of that one alone.`);
  add('Battle', 'Overwatch',
    `Overwatch watches the 8 tiles around the unit, and a 60° arc beyond them as far as its weapon reaches. The first enemy to move onto one of those tiles takes your basic attack and keeps moving. With a weapon that only reaches the tiles around you, there's no direction to pick.\n\n`
    + `• Moving ends the watch.\n• An enemy already next to the unit sets it off by moving to another tile around it, not by staying or walking away.\n• Walking, Circling, Dash and running movement skills (Charge, Blitz) can be caught on any tile of the way, and so can a unit knocked back or pushed through.\n• Leaps (Heroic Leap, Pounce, Dive, Infernal Leap) are shot at as they pass over, but not stopped.\n• Teleports (Arcane Shift, Shadow Step, Flicker Strike) can't be caught.`);
  add('Battle', 'Stealth',
    `A Stealthed unit can't be targeted directly or set off overwatch; area attacks still hit it. It stays hidden until it attacks.\n\n`
    + `• Enemies don't know it's there: they may try to walk through it, and bumping into it breaks its Stealth.\n• Being knocked back or pushed breaks it too.\n• Revealed units can't be Stealthed.\n\n`
    + `Stealth (Assassin) hides you until the start of your turn after next; Shadow Step stealths you for a turn; Scout (passive) starts every battle Stealthed; Assassin (passive) stealths you for a turn after each kill. Mountain lions and bugbears start battles Stealthed too.`);
  add('Battle', 'Wind-Ups',
    `Brutalize, Lightning Strike and Explosion! mark tiles in red. At the start of your next turn the blow lands on anyone still standing there, allies included. Walking across is safe; it's where a unit is when the blow comes that counts. Enemies step off, even breaking away from an engagement to do it.\n\n`
    + `Explosion! hits hardest at the center, and spends all your mana: the more, the bigger the blast.`);
  add('Battle', 'Ground Effects',
    `Firestorm, Blizzard and Rain cover the ground for a few turns.\n\n`
    + `• Firestorm and Blizzard hurt anyone who enters or ends a turn in them, and add a stack of Burn or Chilled per hit. When they run out, they leave ${STATUSES.explosion.zone!.turns} turns of Burning or Frozen Ground.\n`
    + `• Burning Ground and Frozen Ground deal no damage themselves: they add a stack to anyone who enters, and ${STATUSES.explosion.zone!.endTurnHits} to anyone who ends a turn there. An Explosion (Burn's 3rd stack) or Freezing (Chilled's 3rd) leaves a tile of them under its target too.\n`
    + `• A tile holds one of these at a time: a new one replaces the old there. Burning Ground doesn't replace a Firestorm, though, nor Frozen Ground a Blizzard.\n• Rain puts out fires. −25% P.Atk and M.Atk while standing in it, and walking in adds a Chilled stack (if chilled) and removes a Burn stack.\n• Draft spreads fire on the tiles it hits 1.5 tiles around.`);
  add('Battle', 'Stacks',
    `Burn, Chilled and Shocked come in stacks. Stacks don't last a set number of turns: the unit loses one each turn. A unit with 2 stacks is affected just as much as with 1, for one more turn; a status shows its stacks as Burn (2).\n\n`
    + `Poison (spiders, wyverns) stacks too, but each stack adds to its damage.`);
  add('Battle', burn?.name ?? 'Burn', `From fire skills. ${burn?.description ?? ''}`);
  add('Battle', chilled?.name ?? 'Chilled', `From ice skills. ${chilled?.description ?? ''}`);
  add('Battle', shocked?.name ?? 'Shocked', `From Lightning Strike, and enemy curses: an Outcast Witch's Jinx, a vampire's Dominate. ${shocked?.description ?? ''}`);
  add('Battle', STATUSES.stone?.name ?? 'Stone', `From a basilisk's Petrifying Gaze. ${STATUSES.stone?.description ?? ''}`);
  add('Battle', STATUSES.taunted?.name ?? 'Taunted', `From a Black Knight's Challenge. ${STATUSES.taunted?.description ?? ''} It lasts until the end of the unit's next turn.`);
  add('Battle', 'Traps',
    `Kobolds and poachers hide traps on the ground near them. You don't see a trap until it springs: the first party member to step on it is hurt, slowed or staggered, and the trap is gone. They last ${SKILLS.spike_trap?.zone?.turns ?? 6} turns.`);
  add('Battle', 'Summons',
    `Some enemies bring more fighters onto the field:\n• A Spider Broodmother hatches two Giant Spiders next to her, which takes most of her mana\n• Liches and necromancers raise skeletons where the fallen lie, each body once\n• A slime that falls splits into two small slimes with a quarter of its Health (they don't split again)\n\nNewcomers act from their side's next turn.`);
  add('Battle', 'Monster Traits',
    `Hover an enemy to see its abilities. A few change how you fight it:\n• Flight (griffons, wyverns): any ground costs it no more than grass, cover and ledges don't slow it, and it passes over units\n• Incorporeal (wraiths, banshees): half damage from Physical attacks; drifts through units and rock\n• Undead Fortitude (zombies): the first blow that would drop it leaves it at 1 Health, unless it's Holy (Smite)\n• Healing: every heal, shield and life drain takes a lot of their mana, so it runs out. Trolls and hydras can't heal while Burning, nor a werewolf after a Holy hit\n• Pack Tactics (feral dogs, kobolds): 20% more damage to a target one of their side stands next to\n• Stony Hide, Bone Pile (basilisks, skeletons): less damage from projectiles\n• Fanatic (cultists): never runs or surrenders`);
  add('Battle', slow?.name ?? 'Slow', `From webs, goo and other non-ice effects. ${slow?.description ?? ''}\n\nSlow and Chilled are separate, and a unit with both is slowed by each.`);
  add('Battle', 'Passives',
    `Passive skills are always in effect and never go on the skill bar. Pick them on the Passives tab: one slot opens at each of levels ${PASSIVE_LEVELS.join(', ')}. Each costs a skill point. Those for spellcasters are under Magic Passives.\n\n`
    + `• Fighting Spirit: a free 50% basic attack whenever you become engaged.\n`
    + `• Tooth for Tooth: a free 50% basic attack back when your engaged opponent attacks you.\n`
    + `• Lockdown: your opportunity attacks Stagger the target, stop it where it stands and take its movement AP if it still has it.\n`
    + `• Scout: Stealthed from the start of each battle until you attack; +2 Vision and +4 Movement while Stealthed.\n`
    + `• Assassin: Stealthed for a turn after each kill.\n`
    + `• Bloodlust: heal 10% of your max Health after each kill.\n`
    + `• Serial: an extra basic attack after each kill on your turn, each one weaker than the last (80%, 60%, 40%, 20%).\n`
    + `• Soul Reaper: +10% P.Atk and M.Atk per kill for the battle (up to +50%).\n`
    + `• Iron Will: half the injury after a battle; more Armor the more Health you're missing.`);
  add('Battle', 'Magic Passives',
    `Passives for spellcasters (see Passives for how they work):\n\n`
    + `• Spellblade: your weapon's M.Atk penalty doesn't apply.\n`
    + `• Mana Core: +10% of your missing mana at the start of each turn.\n`
    + `• Amplify: mana costs +50%, and +25% M.Atk.\n`
    + `• Afflictor: a debuff you put on an enemy that fails rolls a second time.\n`
    + `• Surge: spells on an ally also give them +4 Movement this turn and a shield of 20% of your M.Atk for a turn.`);

  return out;
}
