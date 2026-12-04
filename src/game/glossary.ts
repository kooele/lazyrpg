// The in-game Guide: short explanations of the rules that aren't obvious from the screens.
// Pure (no Phaser). Numbers are read from the game data, so entries stay right when the balance changes.
import { MAX_PARTY_SIZE, PASSIVE_LEVELS, STATUSES, xpToNext } from '../data/content';
import { CHURCHES, FOOD_TIERS, GUILD, INN_TIERS, oddJobsGold, trainingXp } from '../data/guild';
import { STAT_CONFIG } from '../data/stats';
import { TRAITS } from '../data/traits';
import { LOOT } from '../data/enemies';
import { RANKS, type Rank } from '../data/types';
import { lodgingName } from './condition';
import { SHOUT_RADIUS, UNDO_LIMIT, UNDO_REVEAL_TILES } from './battle';
import { OBJECTIVES } from './objective';
import { DEFEND_LEASH, WANDER_PACE } from './ai';

export const GLOSSARY_TOPICS = ['City Life', 'Quests & Ranks', 'Experience', 'Party Members', 'Slaves', 'Battle'] as const;
export type GlossaryTopic = (typeof GLOSSARY_TOPICS)[number];

export interface GlossaryEntry {
  term: string;
  topic: GlossaryTopic;
  body: string;
}

const n = (v: number) => Math.round(v).toLocaleString('en-US');
const pct = (v: number) => `${Math.round(v * 100)}%`;
const quad = ({ a, b, c }: { a: number; b: number; c: number }, x: string) => `${a} × ${x}² + ${b} × ${x} + ${c}`;
const at = (f: { a: number; b: number; c: number }, x: number) => f.a * x * x + f.b * x + f.c;

/** Every Guide entry, grouped by topic in display order. */
export function glossaryEntries(): GlossaryEntry[] {
  const G = GUILD;
  const C = G.condition;
  const S = G.slave;
  const W = LOOT.wanted;
  const K = G.contract;
  const L = G.lodging;
  const T = G.strength;
  const food = (q: number) => G.food[FOOD_TIERS[q]].pricePerPerson;
  const night = (q: number) => (q === 0 ? L.stablesPerPerson : G.inns[INN_TIERS[q - 1]].pricePerPerson);
  const adventurerQ = L.expectedQuality;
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

  // ---- City life -------------------------------------------------------------------------------
  add('City Life', 'Days and End Day',
    `Time only passes when you press End Day. Everyone the party houses eats and sleeps where you lodge them, and the schedule runs for members who didn't quest that day.\n\n`
    + `One quest a day: coming back doesn't end the day, but the next quest waits until tomorrow. Multi-day quests spend their nights on the road (free lodging for those on the quest); members at home live those days as usual.\n\n`
    + `Every 7th day is payday and tax day: contract members' wages and slave tax are due.\n\n`
    + `Nothing is paid on the road. It goes on tabs settled at the next End Day: the Food and Lodging Tab (the quest's nights), the Owed Wages Tab (payday on the quest) and the Slave Tax Tab (tax day on the quest). Releasing, firing or selling a member pays their tab. Contracts only lapse at End Day in the city.\n\n`
    + `End Day warns you when you can't pay everything due, and what will happen.`);
  add('City Life', 'Health (not battle HP)',
    `A member's condition between battles, out of 100. It isn't their HP in battle.\n\n`
    + `Below 100: all battle stats −1% per 3 missing (Health 70 = −10%). At 0: the member dies (the main character pulls through at 1).\n\n`
    + `Rises (×${TRAITS.protagonist.healthRecovery} for the Protagonist):\n• +${C.healthPerDay} each night\n• +${C.healthPerDay * G.schedule.recoverMultiplier} for a day on Recover (instead of +${C.healthPerDay})\n\n`
    + `Falls:\n• Up to −${C.maxHealthLoss} after each battle, the lower their HP fell (−${C.maxHealthLoss} if they fell)`);
  add('City Life', 'Morale',
    `A member's spirits, out of 100. Below 100: all battle stats −1% per ${G.combat.moraleStep} missing. Above ${C.highMorale}: contract members and slaves gain ${C.highMoraleRelationshipPerDay} relationship a day; below ${C.lowMorale}: they lose ${C.lowMoraleRelationshipPerDay}. At 0: the member leaves the party (the main character stays). New members start at ${C.startingMorale}.\n\n`
    + `Rises (×${TRAITS.protagonist.moraleGain} for the Protagonist):\n• +${G.schedule.dayOffMorale} for taking a Day Off\n• +${Math.min(...drinks)} to +${Math.max(...drinks)} for a round of drinks at an inn (after a quest, for those who went)\n• +${G.food.moraleAbovePerStep} a day per level of quality above expected food\n• +${L.moraleAbovePerStep} a night per level of quality above expected lodging\n\n`
    + `Falls:\n• −${C.moralePerTurn} per round of a quest battle\n• Up to −${C.moraleFailedQuest} for failing a quest (less the closer it came to passing)\n• −1 per ${Math.round(1 / C.moralePerHealthLost)} Health lost\n• −${C.moraleMemberDied} when a party member dies\n• −${G.food.moraleBelowPerStep} a day per level of quality below expected food\n• −${L.moraleBelowPerStep} a night per level of quality below expected lodging`);
  add('City Life', 'Churches',
    `The Church (Outer City) and the Central Church (Inner City).\n\n`
    + `Donate for a blessing: every battle stat of everyone on the next quest goes up, and the blessing fades when that quest ends. One blessing at a time: a bigger donation replaces a smaller one.\n`
    + CHURCHES.map((id) => G.churches[id].donations.map((d) => `• ${G.churches[id].name}: ${d.gold} gold for +${d.blessingPct}%`).join('\n')).join('\n')
    + `\n\nOr pay for healing, Health restored at once:\n`
    + CHURCHES.map((id) => `• ${G.churches[id].name}: +${G.churches[id].heal.health} Health for ${G.churches[id].heal.gold} gold`).join('\n')
    + `\n\nA healed member can't be healed again at either church for ${G.churches.healCooldownDays} days.`);
  add('City Life', 'Battle Penalties',
    `Injury, Morale and Obedience all weaken a member in battle, and the penalties multiply:\n\n`
    + `• Injury: −1/3 of missing Health.\n• Morale: −1% per ${G.combat.moraleStep} Morale below 100.\n• Obedience (slaves): −1% per ${G.combat.obedienceStep} Obedience below 100.\n\n`
    + `Health 70, Morale 50 and Obedience 60 give 0.9 × 0.9 × 0.9: about −27%. Manage Party shows each member's total.`);
  add('City Life', 'Schedule',
    `Members who aren't on a quest follow their schedule when the day ends (set in Manage Party):\n\n`
    + `• Recover: ${G.schedule.recoverMultiplier}× Health recovery.\n• Training: ${G.schedule.trainingXp.perLevel} XP per level + ${G.schedule.trainingXp.flat} (${trainingXp(1)} at level 1, ${trainingXp(20)} at level 20).\n• Odd Jobs: ${pct(G.schedule.oddJobsShare)} of a day of Training's XP, in gold (${oddJobsGold(1)} at level 1, ${oddJobsGold(20)} at level 20).\n• Day Off: +${G.schedule.dayOffMorale} Morale.\n\n`
    + `Slaves below ${S.workObedience} Obedience can't do Odd Jobs or mind the Marketplace stall: they take their usual Day Off or Recover instead until their Obedience is back up.\n\n`
    + `A schedule you set stays until you change it, except Recover: once Health is full they go back to Day Off. Unscheduled members take a Day Off, unless their Health would take longer to heal than their Morale takes to fill on Day Off: then they Recover. Benched members (not in the lineup) follow it too.`);
  add('City Life', 'Food and Lodging Expectations',
    `Each member you house eats at a food tier and sleeps at a lodging you pick in Manage Party. Each has a quality from 0 to 3. Until you pick, adventurers lodge at ${lodgingName(L.adventurerDefault)} and slaves at ${lodgingName(L.slaveDefault)}.\n\n`
    + `Adventurers expect quality ${adventurerQ}: ${FOOD_TIERS[adventurerQ]} food (${food(adventurerQ)} gold a day) and an inn (${night(adventurerQ)} gold a night). Slaves expect quality ${L.slaveExpectedQuality}: ${FOOD_TIERS[L.slaveExpectedQuality]} food and the stables.\n\n`
    + `Each night in the city, everyone you house (the main character included) gains ${L.moraleAbovePerStep} Morale per level of quality their lodging is above what they expect and loses ${L.moraleBelowPerStep} per level below. Food works the same way every day: +${G.food.moraleAbovePerStep} per level of quality above, −${G.food.moraleBelowPerStep} per level below. Food is paid on the road too.`);
  add('City Life', 'Stables',
    `The cheapest lodging: ${L.stablesPerPerson} gold a night per person, quality 0. Slaves are content there, and sleep there until you move them; adventurers, the main character included, lose ${L.moraleBelowPerStep} Morale per night in it.\n\n`
    + `When you sell a residence, the members living there go back to their default lodging until you move them.`);
  add('City Life', 'Residences',
    `Bought at the Estate Office: the ${G.residences.outer.name} (${n(G.residences.outer.price)} gold), the ${G.residences.middle.name} (${n(G.residences.middle.price)}) and the ${G.residences.inner.name} (${n(G.residences.inner.price)}).\n\n`
    + `Nights there are free and count as quality 1, 2 and 3, as good as the matching inn. Each houses at most ${G.residences.capacity} residents, whatever its tier. Food still costs.\n\n`
    + `The office buys a residence back for ${pct(G.residences.sellShare)} of its price.`);

  // ---- Quests & ranks ---------------------------------------------------------------------------
  add('Quests & Ranks', 'Skulls (danger)',
    `A quest's skulls (from ½, in halves) rate how dangerous its enemies are on one fixed scale for the whole game, whatever their level. ½–5 fill white skulls; 5½–10 lay red skulls over them; past 10, black skulls go over the red (S rank).\n\n`
    + `Half a skull is a job three level-1 recruits come out of well (few injuries) nearly every time. Ten skulls is one that five level-20 adventurers come out of well about half the time. More enemies, or stronger ones, add skulls. The scale doesn't move as your party grows: a ten-skull quest gets easier as you train past level 20 toward S rank.\n\n`
    + `Each quest rank posts its own range of skulls: D about ½–3, C 2½–5½, B 5–8, A 7½–10, and S from 9½ up: the most dangerous quests of all. Skulls also set the quest's XP (see Quest XP).`);
  add('Quests & Ranks', 'Quest Strength',
    `A quest's strength is how hard its enemies hit and how much it takes to bring them down, over the whole group: more enemies count for nearly as much as stronger ones.\n\n`
    + `A party's strength works the same way: levels, talent, gear and numbers all count, and injuries and low Morale take away from it. Quests are tuned against a typical party: three adventurers to start, four from early C rank (level 7), five from early B rank (level 12), with the gear you'd expect. On autopilot, such a party comes out of the quests that suit its level well about 95% of the time at level 1, 70% by level 5, 60% by level 10 and half the time at level 20. A party that plays well does better.\n\n`
    + `Group size comes from the quest, never from your party: a lone adventurer meets as many enemies as a full lineup. A quest's group is between three quarters and a third more than its enemy type's usual one.`);
  add('Quests & Ranks', 'Journeys',
    `Every place is a set number of days away, and the card says how long the journey is. Each day of the journey adds ${G.board.travel.gold} gold and ${G.board.travel.renown} renown, and each day beyond the first also adds ${pct(G.board.travel.goldShare)} of the quest's gold and ${pct(G.board.travel.renownShare)} of its renown.\n\n`
    + `The party can't train while it's away, so each member also gets a day of training XP for every day of the journey. Food is still paid on the road, and contract members' wages go on.`);
  add('Quests & Ranks', 'Pay Roll',
    `Gold comes from a quest's strength: each enemy it can be expected to field pays (strength per enemy)^${T.rewardExponent}${T.goldPerReward === 1 ? '' : ` × ${T.goldPerReward}`}, so stronger enemies pay more, and a crowd of weak enemies pays a little more than a few strong ones of the same strength. Then each quest rolls its pay: ${payLo}–${payHi}× the usual gold. Cards flag Generous pay and Poor pay.\n\n`
    + `Pay works against renown: a poorly paid quest earns more renown, a generous one less (see Renown). Promotion quests always pay the usual rate.`);
  add('Quests & Ranks', 'Renown',
    `Renown is what moves your party up the ranks. It comes from a quest's strength the same way as gold (${T.renownPerReward} × enemies × (strength per enemy)^${T.rewardExponent}), then × (1 + ${T.renownPayFactor} × (1 − pay)).\n\n`
    + `So a quest paying ${payLo}× gives ${n((1 + T.renownPayFactor * (1 - payLo)) * 100)}% of the usual renown, and one paying ${payHi}× gives ${n((1 + T.renownPayFactor * (1 - payHi)) * 100)}%. Low-paying jobs are how a party makes its name.\n\n`
    + `Renown doesn't fade over time, but failing and losing members cost it (see Failure).`);
  add('Quests & Ranks', 'Party Rank and Promotion',
    `Your party's rank (D to S) comes from renown: ${thresholds}. Reaching the next rank's renown posts its promotion quest on the board (gold frame). Completing it promotes the party.\n\n`
    + `${G.ranks.highestPromotion === 'S' ? '' : `There is no promotion past ${G.ranks.highestPromotion} for now. `}`
    + `You can take quests at your rank or below. Promotion quests use the easier half of their rank's enemy levels and a middle-sized group.`);
  add('Quests & Ranks', 'Demotion',
    `A party whose renown stays below its own rank's threshold for ${G.ranks.demotionDays} days in a row drops a rank. The status bar turns red while you're below the line.\n\n`
    + `Climbing back above it in time resets the clock.`);
  add('Quests & Ranks', 'Failure and Deaths',
    `A quest fails when it earns less than ${pct(G.questTypes.failBelow)} of its reward (see Quest Completion). A failed quest still pays the share it earned, but every penalty scales with how far short it fell: nothing done costs ${G.ranks.failedQuestRenown === 1 ? 'that quest\'s renown' : `${G.ranks.failedQuestRenown}× that quest's renown`}, ${C.moraleFailedQuest} Morale and 2 relationship; halfway to passing costs half of that. Each member who dies loses another ${pct(G.ranks.deathRenown)} of the renown, whether the quest succeeded or not.\n\n`
    + `A member who quits on you (Morale 0, or a contract member's relationship 0) costs ${G.ranks.quitRenownPerLevel} renown per level. Releasing a contract member yourself doesn't (firing a Party Member does: see Party Members).\n\n`
    + `A failed quest still gives XP for the share of the reward it earned, but loot only comes from a won battle.`);
  add('Quests & Ranks', 'Quest Types',
    `Every quest has a type, shown on its card (hover it for the details), and the battle's top bar tracks its objective. Each has its own entry:\n\n`
    + Object.values(OBJECTIVES).map((o) => `• ${o.name} (full reward at ${pct(o.fullAt)})`).join('\n')
    + `\n\nA quest's skulls, gold and renown allow for its type: the same enemies are more dangerous in some than others, so each type counts their strength differently (${Object.values(OBJECTIVES).map((o) => `${o.name} ×${G.questTypes.threatScale[o.type]}`).join(', ')}), and a quest of a given danger sends a smaller or larger group to match. A Subjugation's runaways count against you; an Assault's defenders can be taken a post at a time.`);
  for (const o of Object.values(OBJECTIVES)) add('Quests & Ranks', o.name, o.goal());
  add('Quests & Ranks', 'Quest Completion',
    `When a quest's battle ends, however it ends, the quest is scored from 0 to 100% done (see Quest Types), and pays that share of the full reward, up to its full mark: ${Object.values(OBJECTIVES).map((o) => `${o.name} ${pct(o.fullAt)}`).join(', ')}.\n\n`
    + `Below the full mark the gold, renown and XP shrink in proportion (Subjugation at 50% done: ${pct(Math.min(1, 0.5 / G.questTypes.fullAt.subjugation))} of the reward). Below ${pct(G.questTypes.failBelow)} of the reward the quest fails (see Failure and Deaths). If the whole party falls, the quest is scored the same way: enemies still on the map count as escaped.\n\n`
    + `The full report waits at the city gate when the party gets back. Promotion only comes from a quest done in full.`);
  add('Quests & Ranks', 'Shared Quest Board',
    `The Quest Board is shared with every rival party, and they take quests from it every day, the best deals first. Nothing is held back for you: in a slow week the rivals may take every quest at your rank.\n\n`
    + `Up to ${G.board.maxPostsPerDay} new quests are posted a day, and each stays up for a few days.\n\n`
    + `Rivals take quests of any type, judging each by its danger. A rival's success doesn't always pay in full: the closer the call, the smaller the share of the gold and renown it brings home (a promotion quest always pays in full).`);
  add('Quests & Ranks', 'Loot, Trophies and Bounties',
    `Enemies pay no gold themselves. What they leave depends on what they are, and is worth more the stronger they are (a base of (strength per enemy)^${LOOT.value.exponent} / ${LOOT.value.divisor}):\n\n`
    + `• Tribal (goblins, orcs, trolls...): a trophy worth ${LOOT.value.trophyFactor}× the base in gold. Turn it in at the city gate.\n`
    + `• Wildlife (wolves, spiders, bears...): a material worth ${LOOT.value.materialFactor}× a trophy +${LOOT.value.materialBonus} gold. Sell it at the Marketplace: put it on the sale list, and members on Marketplace duty (Schedule) sell ${G.schedule.marketplaceItemsPerDay} items a day each, at full value.\n`
    + `• Evil (the undead, demons): a crystal giving ${LOOT.value.crystalTrophies === 1 ? 'as much XP as a trophy would be gold' : `${LOOT.value.crystalTrophies}× a trophy's gold in XP`}. Use it on a member in Equipment.\n`
    + `• Humans (bandits): nothing, as their gear is never looted. Take them prisoner instead: the bounty at the city gate depends on their wanted level (see Prisoners and the City Gate).\n\n`
    + `Loot only comes home from a won battle, once no enemy is left on the map, and every enemy defeated in it counts, including those beyond what the quest asked for.`);

  // ---- Experience -------------------------------------------------------------------------------
  add('Experience', 'Quest XP',
    `A won quest has an XP pool set by its skulls (D): ${quad(xp, 'D')}. That's ${n(at(xp, 0.5))} at half a skull and ${n(at(xp, 10))} at ten.\n\n`
    + `Each member who comes back gets the pool divided by the square root of the party size: alone you get all of it, in a party of 4 each gets half. Smaller parties level faster, but not by as much as an even split. Each also gets a day of training XP on top.\n\n`
    + `There's no bonus or penalty for being above or below the enemies' level: the level-up cost already makes easy quests worth little to veterans.`);
  add('Experience', 'Level-Up Cost',
    `Going from level L to L + 1 costs ${quad(STAT_CONFIG.xpPerLevel, 'L')} XP: ${n(xpToNext(1))} at level 1, ${n(xpToNext(10))} at level 10, ${n(xpToNext(20))} at level 20.\n\n`
    + `Each level raises stats by their growth (times talent) and, up to level 25, gives a skill point.`);
  add('Experience', 'Training XP',
    `A day of Training gives ${G.schedule.trainingXp.perLevel} XP per level + ${G.schedule.trainingXp.flat}: ${trainingXp(1)} at level 1, ${trainingXp(10)} at level 10.\n\n`
    + `Members who come back from a quest get a day's training XP too, on top of their share of the quest's pool.`);
  add('Experience', 'Failed Quests and XP',
    `A quest pays its XP pool times the share of the reward it earned (see Quest Completion), failed or not, on top of the training XP. A Subjugation that beat 3 of 5 enemies before falling back earns ${pct(Math.min(1, 0.6 / G.questTypes.fullAt.subjugation))} of the reward, so ${pct(Math.min(1, 0.6 / G.questTypes.fullAt.subjugation))} of the pool.`);
  add('Experience', 'Adventurer Rank',
    `An adventurer's own rank comes from their level: D 1–${G.adventurerRanks.C - 1}, C ${G.adventurerRanks.C}–${G.adventurerRanks.B - 1}, B ${G.adventurerRanks.B}–${G.adventurerRanks.A - 1}, A ${G.adventurerRanks.A}–${G.adventurerRanks.S - 1}, S ${G.adventurerRanks.S}+.\n\n`
    + `It's separate from your party's rank, which comes from renown. A quest of a rank has enemies of that rank's levels.`);
  add('Experience', 'Skill Points and the Body Tab',
    `Adventurers have 2 skill points at level 1 and gain 1 a level up to level 25 (26 in all). Each point learns a skill-tree skill, a passive or goes into the Body tab, where it adds twice a stat's base growth per level (talent doesn't change it).\n\n`
    + `Each Body stat takes at most level ÷ 3 points (rounded up). Points can be moved freely in Skills (Manage Party).`);
  add('Experience', 'Talent',
    `Each growing stat has a talent grade that multiplies its growth per level: ${(['S', 'A', 'B', 'C', 'D', 'F'] as const).map((g) => `${g} ${pct(growth[g])}`).join(', ')}. Talent doesn't change level-1 stats, so it shows more the higher an adventurer levels.\n\n`
    + `An adventurer's overall talent is the grade nearest the average of their grades, with + or − when it leans toward the next one.`);
  add('Experience', 'Talent and Price',
    `Talented adventurers cost more in proportion to how fast they grow: the price modifier is their average growth rate (all C = ×1, all S = ×${growth.S}, all F = ×${growth.F}).\n\n`
    + `It scales the per-level part of contract expectations and slave prices.`);

  // ---- Party members ----------------------------------------------------------------------------
  add('Party Members', 'Lineup and Roster',
    `The party holds up to ${G.maxRoster} members, and up to ${MAX_PARTY_SIZE} go on a quest: the lineup. In Manage Party, drag members into the ${MAX_PARTY_SIZE} lineup slots at the top; the slot order is who deploys first. Drag a member out of the slots to bench them.\n\n`
    + `Anyone can be benched, the main character too, as long as one member goes. Benched members stay in the city and follow their schedule, so you can rest an injured leader while the others work.`);
  add('Party Members', 'Contract Expectations',
    `A contract candidate expects two things, and both must be met: more of one doesn't make up for less of the other.\n\n`
    + `• Base pay: about ${n(K.worthPerLevel * K.wageShare)} × level × talent gold a week\n`
    + `• Loot cut: about ${K.cutPct}% of each quest reward, at any level (rewards already grow with level)\n\n`
    + `Both go up with greed and with longer terms (${K.terms.map((w) => `${w} weeks ×${K.termDemand[String(w)]}`).join(', ')}): adventurers level up and get more expensive, so a long contract leaves them underpaid for longer.\n\n`
    + `Both also follow their wealth: the poor are desperate for work and settle for less (${G.wealth.tiers.map((t) => `${t.name} ×${t.demand}`).join(', ')}). A new offer starts at a ${K.openingCutPct}% cut.`);
  add('Party Members', 'Party Members',
    `A Party Member is a contract member for good: no term, no renewals. They take the least pay and cut anyone at their level would (as if they were Modest, at relationship 100, with no renown premium), adjusted as they level.\n\n`
    + `A contract member (Manage Party) or someone in the guild hall with a relationship agrees once their relationship reaches ${G.partyMember.relationshipBase}, less ${G.partyMember.perDoubling} for every doubling of your renown over what's expected at their level (more when you have less), plus ${G.partyMember.greedWeight} × (greed − 1). Above 100, they won't yet.\n\n`
    + `Firing one costs ${pct(G.partyMember.fireRenownShare)} of your renown, and their relationship falls by ${pct(1 - G.partyMember.fireRelationshipShare)}.`);
  add('Party Members', 'Remembered Relationships',
    `Every adventurer has their own relationship with your party, and keeps it wherever they go: back to the guild hall, into a rival party (see its details on the Leaderboard), or to the slave market. Signed or bought again, they start from it (a contract member at least ${G.contract.startingRelationship}, a slave who has none ${S.startingRelationship}).\n\n`
    + `At the guild you can buy anyone in the guild hall or a rival party a drink: ${G.guildDrink.price} gold for +${G.guildDrink.relationship} relationship, once a day each.`);
  add('Party Members', 'Rival Adventurers',
    `Rival parties are made of full adventurers like yours: talents, skills, gear and their own wealth. Their strength on quests comes from who they are. They're paid what they'd ask of a party every 7th day and take their cut of each win, spend it on upgrading their own gear, and level up, learning skills as they go. When a party breaks up, its members return to the guild hall as they are.`);
  add('Party Members', 'Personal Wealth',
    `Every adventurer has their own gold: the pay they receive (wages, loot cut, final wages, release payout). Your leader has none: the party's gold is theirs. How much is their business: you only see how well off they are, from ${G.wealth.tiers.map((t) => t.name).join(', ')}. Wealth goes with them if they leave your party.\n\n`
    + `In the guild hall, they live on odd jobs (the Odd Jobs activity's pay) and pay their own food and lodging, as their wealth allows: from ${G.food[G.wealth.tiers[0].food].name.toLowerCase()} food and ${lodgingName(G.wealth.tiers[0].lodging)} to ${G.food[G.wealth.tiers[G.wealth.tiers.length - 1].food].name.toLowerCase()} food at the ${lodgingName(G.wealth.tiers[G.wealth.tiers.length - 1].lodging)}. In your party, you pay for both. The poor ask less for a contract (see Contract Expectations).\n\n`
    + `Each End Day in the city, a party member may upgrade their own weapon or armor (the cheaper one) one quality at the Smithy: likely when it's a small part of their wealth, never when it would take all of it. Crude and Common are bought on the spot, Fine and Masterwork made to order (sharing the Smithy's workers with yours). Only their own gear is upgraded, not the stash's. Hover Wealth in Manage Party to see what they're saving for.`);
  add('Party Members', 'Renown and Hiring',
    `Contract candidates want a party of standing: the renown at which a party reaches their own rank (${(['C', 'B', 'A', 'S'] as const).map((r) => `${r}-rank adventurers ${G.ranks.renown[r]}`).join(', ')}; D-rank adventurers join anyone). A party short of it pays a renown premium on top of their usual demand, up to +${pct(G.hiring.maxPremium)} at ${pct(G.hiring.hardShare)} of it, falling evenly to nothing at the full amount. Below ${pct(G.hiring.hardShare)} they won't sign at all. An adventurer whose rank is above your party's also hears ${G.hiring.patienceAboveRank} fewer offer${G.hiring.patienceAboveRank === 1 ? '' : 's'}.\n\n`
    + `Renewals, Party Members and slaves aren't affected.`);
  add('Party Members', 'Negotiation',
    `A candidate who turns an offer down says which terms fall short (the pay, the cut, or both) and makes a counter-offer for them, usually asking a bit more than they'd really settle for (greedier adventurers ask more). An offer close to what they want is countered politely; a low one offends them, but they still name their price. Each rejected offer uses up patience (counters cost 1, insults 2); a contract member renewing has 1 more patience for every ${G.contract.patiencePerRelationship} relationship. Once it runs out they walk away and won't talk to you for a week.`);
  add('Party Members', 'Contracts and Renewal',
    `Contracts run ${K.terms.join(', ')} weeks. Base pay is due every payday, by the day: a contract member hired midweek gets only the days they've worked, and so does one whose term ends midweek. Renewing carries the wages earned under the old terms over to the next payday. When a contract ends, the member sits out of quests and you have ${K.graceDays} days to renew it in Manage Party; if you don't, they leave at the End Day after, paid the days of their term since payday. If you can't pay those final wages, they leave without them and it costs renown, as if they'd quit.\n\n`
    + `A good relationship lowers their demands on renewal, by up to ${pct(K.renewalDiscountAtMax)} at 100. Walking out of a renewal ends the contract on the spot.\n\n`
    + `Releasing a contract member before their term ends breaks the contract: you pay them ${pct(K.releaseShareOfRemaining)} of what the rest of the term is worth (base pay and loot cut), but never more than ${K.releaseMinWeeks} week${K.releaseMinWeeks === 1 ? '' : 's'} of it. Once the term has ended, there's no buyout.\n\n`
    + `Either way, you also pay the base pay they've earned since the last payday, by the day (3 days in: 3/7 of a week's pay).`);
  add('Party Members', 'Relationship',
    `Every adventurer's relationship with your party, out of 100; it moves while they're a contract member or a slave (see Remembered Relationships). Contract members: lowers their demands when you renew (up to −${pct(K.renewalDiscountAtMax)} at 100), decides whether they'll become a Party Member, and at 0 they quit at the end of the day (see Failure and Deaths). Slaves: drives Obedience.\n\n`
    + `Rises:\n• +${K.relationshipPerQuest} per quest completed together\n• +${C.highMoraleRelationshipPerDay} a day while Morale is above ${C.highMorale}\n• +${G.guildDrink.relationship} for a drink at the guild (hall and rival parties, ${G.guildDrink.price} gold, once a day)\n\n`
    + `Falls:\n• −2 per failed quest together\n• −${C.lowMoraleRelationshipPerDay} a day while Morale is below ${C.lowMorale}\n• −5 a day the party can't pay food and lodging\n• −${-K.relationshipUnpaid} per missed payday (contract members)\n• Halved when you fire a Party Member`);
  add('Party Members', 'Protagonist',
    `Your main character's trait: they recover Health ${TRAITS.protagonist.healthRecovery}x as fast and gain ${TRAITS.protagonist.moraleGain}x as much Morale (drinks, days off). Morale losses are unchanged.\n\n`
    + `The main character can't be dismissed or die from 0 Health (they pull through at 1), and they don't complain about food or lodging.`);

  // ---- Slaves -----------------------------------------------------------------------------------
  add('Slaves', 'Slave Value and Tax',
    `A slave's normal market value is ${n(S.priceBase)} + ${S.pricePerLevel} × level × talent gold.\n\n`
    + `Their price (to buy them, and what the market pays for them) drops with their Obedience: −${S.priceObedienceShare}% per point below 100, so a slave at 0 Obedience is ${pct(1 - S.priceObedienceShare)} price.\n\n`
    + `Every slave you own is taxed ${pct(S.weeklyTaxShare)} of their full value each payday, whatever their Obedience. If you can't pay a slave's tax, the city seizes them and sells them at the slave market.\n\n`
    + `Slaves have no wage and expect only ${FOOD_TIERS[L.slaveExpectedQuality]} food and the stables.`);
  add('Slaves', 'Obedience',
    `Slaves only, out of 100. Below 100: all battle stats −1% per ${G.combat.obedienceStep} missing, and their price drops (see Slave Value and Tax). Below ${S.workObedience}, they can't do Odd Jobs or mind the Marketplace stall.\n\n`
    + `Slaves at the market come with an Obedience around 50 (most between 33 and 67, a few near 0 or 100), and keep it when bought. Registered prisoners start at 0.\n\n`
    + `Each day it moves toward their relationship:\n• ${pct(S.obedienceDriftShare)} of the gap a day, at least ${S.obedienceDriftMin}\n• Never past the relationship\n\n`
    + `So a slave's Obedience settles where their relationship is: treat them well to make them obedient.`);
  add('Slaves', 'Prisoners and the City Gate',
    `Human enemies who surrender are taken prisoner if you win. The city gate won't let them in until each one is registered:\n\n`
    + `• Turned in for a bounty, or\n• Registered as your slave (wanted level ${W.slaveFrom}+ only, if the party has room) for a fee of their price at 0 Obedience (half their value) minus the bounty. They start at 0 Obedience.\n\n`
    + `Each prisoner has a wanted level from 1 to ${W.levels}. The bounty is what a trophy from an enemy of their type and level would be worth × wanted level^${W.exponent}, ${W.meanTrophies}× a trophy on average:\n`
    + W.chances.map((c, i) => `• Level ${i + 1}: ${pct(c)} of prisoners, ${Math.round((i + 1) ** W.exponent * 10) / 10}× a trophy`).join('\n') + '\n\n'
    + `So enslaving a prisoner costs what buying them at a normal market would, minus the bounty you give up. Wanted level ${W.slaveFrom}+ prisoners you turn in are sold at the slave market.`);
  add('Slaves', 'The Slave Market',
    `Prices are each slave's price at their Obedience times a price index that drifts daily and follows supply: short stock raises it, a glut lowers it (${pct(G.market.priceIndex[0])}–${pct(G.market.priceIndex[1])} of usual). Shipments arrive twice a week; the screen shows the next one.\n\n`
    + `The market buys your slaves for ${pct(S.sellBackShare)} of the current price. It doesn't buy prisoners.`);

  // ---- Battle -----------------------------------------------------------------------------------
  add('Battle', 'Action Points',
    `Every unit gets 2 AP a turn: a movement AP and an action AP.\n\n`
    + `• Free skills cost nothing and work until the turn ends.\n• 1 AP skills use the movement AP if it's unspent, otherwise the action AP.\n• 2 AP skills use both, so they can't follow a move.\n• Ends-turn skills (most attacks) use whatever is left.\n• Quick Cast makes your next 2 AP or Ends-turn Mage spell this turn cost 1 AP (use it again to cancel for a refund); In the Zone makes two basic attacks free.\n\n`
    + `Undo Move takes back a regular move (see Undo Move).`);
  add('Battle', 'Moving',
    `Clicking a tile in a unit's move range only previews the move: a faded copy of the unit shows where it would stand, and nothing happens yet (no AP spent, no overwatch, no fog lifted).\n\n`
    + `While previewing, hover or pick the unit's skills to see what they would reach from the planned tile. Click the tile again, press Confirm Move or Enter to make the move; right-click or Esc cancels it.\n\n`
    + `Aiming a skill from the planned tile and clicking a target makes the move and then uses the skill, if it can still reach from where the unit ends up (overwatch or a hidden enemy can stop it short). Skills that need both AP (and Dash) can't follow a move, so they can't be picked while previewing. Toggles and Switch Mode are used on the spot without moving.`);
  add('Battle', 'The Battle Map',
    `On a quest the map is ${G.questTypes.subjugation.mapSize}×${G.questTypes.subjugation.mapSize} tiles (Collect Resources: ${G.questTypes.collect.mapSize}×${G.questTypes.collect.mapSize}; Explore and Defense: ${G.questTypes.explore.mapSize}×${G.questTypes.explore.mapSize} and ${G.questTypes.defense.mapSize}×${G.questTypes.defense.mapSize}; Assault: a ${G.questTypes.assault.length}×${G.questTypes.assault.width} hideout, whose entrance is the only way out); a Quick Battle's is ${STAT_CONFIG.map.width}×${STAT_CONFIG.map.height}. The party comes in from a random side (north, south, east or west). On a quest the enemies don't know you're there yet (see Patrols and Alarms); in a Quick Battle they start across from you.\n\n`
    + `Maps bigger than the board scroll:\n• WASD or the arrow keys\n• Drag with the right mouse button (a right-click without a drag still cancels)\n• Click or drag on the minimap in the top bar\n\nZoom in and out with the mouse wheel (toward the pointer), the + and − keys, or the + and − buttons beside the minimap: from the whole map on the board to tiles twice their size.\n\n`
    + `The view follows the unit you select, and the enemies you can see as they act. On the minimap, your party is blue and the enemies you can see are red.`);
  add('Battle', 'Patrols and Alarms',
    `On Subjugation, Collect Resources and Explore quests the enemies don't know you're there: they wander, each drifting toward a random spot nearby at ${WANDER_PACE * 100}% of its Movement (in Subjugation and Explore, in a few loose patrols), until they're alerted: when one sees a party member, or is hurt. An alerted enemy shouts, and every unaware enemy within ${SHOUT_RADIUS} tiles of it wakes up at the start of the enemy's next turn and shouts in turn, so the alarm spreads through a patrol and on to any patrol nearby. A careful party can strike from where it isn't seen, and pick off one patrol before the next arrives.\n\n`
    + `In an Assault the enemies hold posts in their hideout: each holds its post (within ${DEFEND_LEASH} tiles of it) until it sees a party member itself or is engaged. Then it leaves its post to fight, and goes back once it loses sight of you. Below half Health it falls back to the next post and joins the group there, fighting alongside them (and falling back again if it loses half of what it had left).`);
  add('Battle', 'Leaving the Area',
    `On a quest, a party member standing on the map edge (marked by a faint rim; in an Assault, only the hideout's entrance) can leave the area with Leave the Area: it takes 1 AP and ends their turn, and can't be done while engaged. They're safe, and the battle goes on without them. When the last one leaves, the battle ends and the quest is scored as it stands (see Quest Completion).\n\n`
    + `Once no enemy is left on the map, the battle is won and everyone leaves at once. If the job isn't finished yet (items left to collect, or more to explore), you can leave now or stay with no more enemy turns, and leave later with the Leave Now button in the top bar.`);
  add('Battle', 'Undo Move',
    `Undo Move takes back a unit's regular move this turn, giving back its movement AP. You have ${UNDO_LIMIT} undos per battle; the button shows how many are left.\n\n`
    + `A move is locked in (it can't be undone) once:\n• that unit uses a skill or another unit on your team moves or acts,\n• it was shot by overwatch, caught in a zone or bumped into a hidden enemy on the way,\n• it spotted an enemy you couldn't see before, or\n• it revealed more than ${UNDO_REVEAL_TILES} new tiles of fog.\n\n`
    + `So moving to scout and stepping back doesn't work. Dash and movement skills can never be undone. Hover the button to see why a move is locked.`);
  add('Battle', 'Mana',
    `Mana is spent by skills and doesn't come back during a battle. Units start each battle with full mana.`);
  add('Battle', 'Defense and Resist',
    `Every attack hits. Defense reduces damage taken: each point of Defense is +1% effective health.\n\n`
    + `Resist shrugs off debuffs: each point of Resist is +1% effective resistance to debuffs. A resisted debuff doesn't apply, but the hit's damage still lands. A skill that adds several stacks (Ignite, Freeze) rolls for each stack on its own.`);
  add('Battle', 'Penetration',
    `P.Pen and M.Pen (from gear and some skills) make the target's Defense count for less against your Physical or Magical damage: the percent first, then the flat amount. 50% and 10 P.Pen make 100 Defense count as 40 against Physical damage.\n\n`
    + `Percents from different sources multiply rather than add: a 50% weapon and Backstab's 25% make 62.5%, not 75%.\n\n`
    + `Penetration never takes Defense below 0, and does nothing to Defense that is already 0 or less.`);
  add('Battle', 'Fog of War',
    `Each side sees only the tiles within its units' Vision (${STAT_CONFIG.base.vision} tiles) that they have line of sight to: rocks block it. Enemies outside that are hidden, and the map shows those tiles darkened.\n\n`
    + `• You can't aim at a unit you can't see, but area attacks and zones still hit it.\n• Overwatch only fires on units its side can see.\n• Walking into an unseen enemy stops you in front of it.\n• The battle log shows units you can't see as ???. A hidden enemy's skill is named only when it lands where you can see.\n• Enemies play by the same rules: they go where they last saw you, and each turn they learn where your units stood at the start of your last turn (not Stealthed ones).\n\n`
    + `Revelation (Cleric) reveals every enemy within 15 tiles for a turn.`);
  add('Battle', 'Stealth',
    `A Stealthed unit can't be targeted directly or set off overwatch; area attacks still hit it. It stays hidden until it attacks.\n\n`
    + `• Enemies don't know it's there: they may try to walk through it, and bumping into it breaks its Stealth.\n• Being knocked back or pushed breaks it too.\n• Revealed units can't be Stealthed.\n\n`
    + `Shadow Step stealths you for a turn; Scout (passive) starts every battle Stealthed, with +2 Vision and +4 Movement while it lasts; Assassin (passive) stealths you for a turn after each kill.`);
  add('Battle', 'Fire, Ice and Rain on the Ground',
    `Firestorm, Blizzard and Rain cover the ground for a few turns, and an Explosion (Burn's 3rd stack) leaves 2 turns of Burning Ground under its target.\n\n`
    + `• A tile holds one of these at a time: a new one replaces the old there.\n• Firestorm, Blizzard and Burning Ground hit anyone who enters or ends a turn on them.\n• Rain acts on everyone: −25% P.Atk and M.Atk while standing in it (not after leaving), and walking in adds a Chilled stack (if chilled) and removes a Burn stack.\n• Draft fans the flames: fire on the tiles it hits spreads 1.5 tiles around, with the same turns left.`);
  add('Battle', 'Passive Skills',
    `Passive skills are always in effect and never go on the skill bar. Pick them on the Passives tab: one slot opens at each of levels ${PASSIVE_LEVELS.join(', ')}. Each costs a skill point.\n\n`
    + `• Fighting Spirit: a free 50% basic attack whenever you become engaged.\n`
    + `• Tooth for Tooth: a free 50% basic attack back when your engaged opponent attacks you.\n`
    + `• Scout: Stealthed from the start of each battle until you attack; +2 Vision and +4 Movement while Stealthed.\n`
    + `• Spellblade: your weapon's M.Atk penalty doesn't apply.\n`
    + `• Mana Core: +10% of your missing mana at the start of each turn.\n`
    + `• Assassin: Stealthed for a turn after each kill (of an enemy, as for all kill effects).\n`
    + `• Berserk: +25% of your missing Health and mana after each kill.\n`
    + `• Serial: an extra basic attack after each kill on your turn, each one 20% weaker than the last (80%, 60%, 40%, 20%).\n`
    + `• Soul Reaper: +10% P.Atk and M.Atk per kill for the battle (up to +50%).\n`
    + `• Mana Burn: mana costs +50%, and +25% M.Atk.\n`
    + `• Iron Will: half the injury after a battle; +1% of base Defense per 1% missing Health.`);
  add('Battle', 'Movement',
    `Movement points are spent on each tile entered: grass ${STAT_CONFIG.movementCosts.grass}, forest ${STAT_CONFIG.movementCosts.forest}, river ${STAT_CONFIG.movementCosts.river}; rock and deep water can't be entered.\n\n`
    + `• Units can step diagonally for ${STAT_CONFIG.diagonalMoveCost}x the tile's cost (grass ${Math.round(STAT_CONFIG.movementCosts.grass * STAT_CONFIG.diagonalMoveCost * 10) / 10}), but not past the corner of rock, deep water or an enemy.\n• Movement is fractional (shown to one decimal), so slows and buffs count in full.\n• The Movement left rounds up for the next step: with 3.5 left, a unit can still take a 4-cost step.\n\nHover a tile in a unit's move range to see what getting there costs.`);
  add('Battle', 'Forest',
    `Forest costs 6 Movement to enter. A unit standing in forest takes ${Math.round(STAT_CONFIG.forestProjectileReduction * 100)}% less damage from projectiles: arrows and shots (Direct and Indirect) and thrown spells like Magic Bolt and Fireball. Melee attacks, area spells and zones hit it as usual.`);
  add('Battle', 'Equipment',
    `Every Adventurer has a weapon and a body armor. Each piece adds base stats, then multiplies the total by its modifiers. Quality multiplies the base stats: Crude x1, Common x2, Fine x4, Masterwork x7.\n\n`
    + `• Weapons set the Basic Attack's range and add one skill: Magic Bolt (Staff, Crystal), Circle Swing (Greatsword, Spear), Shield Slam (shields), Switch Mode (bows), Quick Attack or Swap to Hand Bow (daggers).\n• Bows hit for less than melee weapons (Direct 80%, Indirect 60%; Melee 70% Longbow, 90% Shortbow) but reach much farther.\n• Armor adds Defense: heavier armor is tougher but cuts max mana.\n• Unarmed: x0.6 P.Atk. No Armor: x0.6 Defense.\n\n`
    + `The Smithy (Outer City) sells Crude and Common gear and makes Fine (5 days) and Masterwork (25 days) gear to order, 3 at a time.\n\n`
    + `Manage Party > Equipment swaps gear with the party's stash. A contract member keeps the gear they brought: swapped out, it goes into their own pack (the party can't take it), and they put it back on when they leave, handing back what the party gave them; a slave who is sold leaves everything with the party.`);
  add('Battle', 'Engagement',
    `Hitting a unit with an Engage skill locks you both together, unless it's already engaged with someone else (the Engage skill itself steals that engagement, with no opportunity attack). While engaged you can't move, and you can only attack your opponent (and heal or cleanse yourself).\n\n`
    + `Disengage breaks free, but your opponent gets a free basic attack. Disengage skills (like Shadow Step) slip out with no free attack. Knockbacks, pushes (Sonic Boom) and falling also end it.\n\n`
    + `An engaged unit has its back to the 3 tiles on the far side from its opponent: Backstab strikes from there.`);
  add('Battle', 'Overwatch',
    `Overwatch ends the turn and watches a 60° arc as far as your weapon reaches. The first enemy to move into it takes your basic attack and keeps moving.\n\n`
    + `Walking, Dash and movement skills that run to their target (Charge, Blitz) can all be caught, on any tile of the way, and so can a unit knocked back or pushed (Sonic Boom) through the arc. Leaps (Heroic Leap, and monsters' Pounce, Dive and Infernal Leap) fly over terrain and units, but are still shot at as they pass over the arc; a watch can't stop a leap in the air. Teleports (Arcane Shift, Shadow Step, Flicker Strike) skip the tiles in between, so they can't be caught.`);
  add('Battle', 'Wind-Ups',
    `Brutal Strike, Lightning Strike and Explosion! mark tiles in red. At the start of your next turn the blow lands on anyone still standing there, allies included. Walking across is safe; it's where a unit is when the blow comes that counts. Enemies step off, even breaking away from an engagement to do it.\n\n`
    + `Explosion! falls off from full at the center to a third at the edge, and spends all your mana: the more, the bigger the blast.`);
  add('Battle', 'Burn, Chilled and Shocked Stacks',
    `${burn?.name ?? 'Burn'}: ${burn?.description ?? ''}\n\n${chilled?.name ?? 'Chilled'} (ice skills): ${chilled?.description ?? ''}\n\n${shocked?.name ?? 'Shocked'} (Lightning Strike): ${shocked?.description ?? ''}\n\n`
    + `Stacks don't last a set number of turns: the unit loses one each turn. A unit with 2 stacks is affected just as much as with 1, for one more turn; a status shows its stacks as Burn (2).\n\n`
    + `${slow?.name ?? 'Slow'} (webs, goo and other non-ice effects): ${slow?.description ?? ''} Slow and Chilled are separate: a unit with both moves at 75% × 75% = 56%.`);
  add('Battle', 'Enemy Temperaments',
    `• Beasts act alone, go for the nearest target and flee when badly hurt.\n• Tribal enemies fight as a group, and the whole group runs once only a third of it is left (or the survivors are badly hurt).\n• Humans use cover and pick off the weak. The more hurt they are and the more of your units could kill them next turn, the better their side's odds must be for them to stay in the fight; past that they run for the edge, and if they're cornered with nowhere safe to go they surrender (you take them prisoner if you win).\n• Evil enemies never flee and go for kills.\n• Humans and tribal enemies steer around your overwatch when they can; beasts and evil run and leap straight through it.\n\n`
    + `Click an enemy to see where it can move and hit next turn.`);
  add('Battle', 'Ranges',
    `Ranges use straight-line distance. Ranges of 2 or more round to the nearest tile, so shapes are roundish. Range 1 is the 4 neighbours; 1.5 adds the diagonals.`);
  add('Battle', 'Cooldowns',
    `Cooldowns count from the turn a skill is used. A cooldown of 1 means the skill can't be used again that turn, but it's ready on your next turn; a cooldown of 2 means it skips your next turn and is ready the turn after.`);

  return out;
}
