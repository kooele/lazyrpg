# L RPG

A small turn-based tactical RPG that runs in the browser, built with [Phaser 4](https://phaser.io), TypeScript and Vite.

## How the game works

1. **Main menu**: New Game, Continue, Save Game, Load Game, **Guide**, **Settings** (graphics quality: **Resolution** Auto / Low 1x / Medium 1.5x / High 2x / Ultra, applied on reload, and a **frame rate cap** of 30, 60 or the display's rate, applied at once; and the **graphics chip** to ask for on laptops with two (Automatic / Fast / Battery saver, applied on reload); kept in the browser, see `src/game/settings.ts`. Auto follows the browser window up to 2x; Ultra is the old behaviour, the whole screen up to 4x, which is slow on Retina and 4K screens), and **Quick Battle (Demo)**: the original game on its own. Recruit up to 4 Adventurers for free at a camp (any look, weapon and skills), pick a **Level** from 1 to 10 for the whole party, and fight random enemies of that level (the types whose level range includes it). Recruits join at the chosen level; changing it moves everyone, and lowering it unlearns skills above the new level and refunds points past the new total. Battles only count victories and defeats: nobody gains XP. The **Enemies** slider sets the encounter's size from 1x to 5x in 0.5 steps, where 1x is a quarter of the usual group of the level's rank (`DEMO_GROUP_SHARE` in `src/game/demo.ts`), so a full party of 4 at 4x meets one usual group, par for a party of its level; it follows the party size automatically, 1x per Adventurer (1x to 4x), whenever someone joins or leaves, and can still be moved by hand in between. Big encounters deploy further toward the middle of the map. The demo is separate from your Arch City campaign and isn't saved.
2. **Your character**: a new game starts by creating your main character (name, sex, skin, face, hair, hair colour, clothes colour, weapon, skills) and naming your party. The main character is permanent: they can't be dismissed, but they can be **benched** (Manage Party) to rest in the city while the rest of the party goes on quests without them.
3. **Arch City**: the hub is a map of the walled city (`public/art/city/arch-city.webp`) with two tabs: the **Outer City**, between the outer and inner walls and out to the harbour (Adventurer Guild, the domed hall in the south-west; Docks, Marketplace, Slave Market, Slums, Customs Office, Auction House, Church, Sleeping Griffin Inn, Outer City House), and the **Inner City**, inside the inner wall (Lord's Manor, Central Church, Central Government Office, Library, Estate Office, Silver Lantern Inn, Gilded Crown Inn, Inner City Townhouse, Inner City Mansion). Click a pin on the map or a button below it. Open so far: the **Adventurer Guild**, the **Slave Market**, the **Estate Office**, the **Church** and **Central Church**, the three **inns** and the three **residences**; the rest are greyed out. **Manage Party** (bottom bar) handles your members, their schedule, food and lodging, **End Day** ends the day, and the side panel sets out on an accepted quest. The **Guide** (main menu and the city's bottom bar) explains the less obvious rules by topic (city life, quests and ranks, experience, party members, slaves, battle), with numbers read from the game data so it stays current (`src/game/glossary.ts`). See [Arch City and the guild](#arch-city-and-the-adventurer-guild).
4. **Adventurers**: There are no fixed classes. Every party member is an Adventurer, and you build them by mixing a weapon with picks from the skill trees. Up to 4 go on each quest (the lineup); the party can have up to 8 members.
5. **Tactical battle**: XCOM-style alternating turns. On your turn, every Adventurer has **2 AP** (action points), a movement AP and an action AP, and can spend them in any order (click a unit or press Tab). See [Action points and mana](#action-points-and-mana). Skills sit on the **skill bar** under the map: press **1–0** (or click a slot) to use one. Each slot shows its AP cost along the bottom (**Ends Turn**, **1AP**, **2AP** or **Free**) and its mana cost at the top. By default slot 1 is the basic attack, 2 Overwatch, 3 Dash, and the rest follow; newly learned skills go after the last used slot. **Drag a slot onto another** to swap them (the layout is saved per character). With more than 10 skills the bar gets more pages: flip with ▲ ▼ or **[ ]**, and while dragging, hover ▲ ▼ to carry a skill to another page (or to a new empty one). The battle log is in the sidebar. Hover a skill to see its range box; any tile in range can be targeted. The map is 18×18 tiles (set in `stats.json`), and the party comes in from a random side (north, south, east or west); on a quest the enemy is camped in the middle, and in a Quick Battle it starts across from the party. Maps bigger than the board **scroll**: WASD or the arrow keys, or drag with the right mouse button (a right-click without a drag still cancels). **Zoom** with the mouse wheel (toward the pointer), the **+ / −** keys or the + / − buttons beside the minimap, from the whole map on the board to tiles twice their size (`ZOOM_MAX` in `BattleScene.ts`). The **minimap** in the top bar shows the whole map (terrain, fog, your party in blue and the enemies you can see in red); click or drag on it to look there. The view follows the unit you select and the enemies you can see as they act. Terrain: grass costs 4 Movement, forest 6 (a unit standing in forest takes 20% less damage from projectiles), river 8. Rock and deep water block movement, and rock blocks line of sight.

## Arch City and the Adventurer Guild

The management and simulation side of the game (Arch City, the guild, contracts, days) is the **Strategic Layer**; battles are the **Tactical Layer**.

Time passes in days. **End Day** (the city's bottom bar) ends the day: everyone the party houses (the main character, slaves, and contract members, whose contract always includes food and lodging) spends the night **where they lodge**, set per member in **Manage Party**: the **stables**, one of the three **inns**, or a **residence** the party owns. Each member pays for their own night. A quest doesn't end the day: the party comes back in the evening, and you can only go on **one quest a day** (you can accept the next one, but set out tomorrow). A quest that takes several days spends the nights before the last on the road. Lodging:

| Where | Per person per night | Quality |
|---|---|---|
| Stables (slaves' default) | 6 gold | 0 |
| Sleeping Griffin Inn (Outer City; adventurers' default) | 12 gold | 1 |
| Silver Lantern Inn (Inner City, high-end) | 24 gold | 2 |
| Gilded Crown Inn (Inner City, luxury) | 48 gold | 3 |
| Your residence (Outer City House / Inner City Townhouse / Mansion), up to 6 residents each | free | 1 / 2 / 3 |
| On the road (multi-day quests) | free (food is still paid) | doesn't count |

**Inns** are otherwise just for **drinks** (a round for the whole party, once a day); more is coming there later.

**Churches** (`churches` in `guild.json`, `src/game/church.ts`): **donate** for a **blessing** on the next quest, +X% to every battle stat of everyone who goes (Church: 20 gold for +2%, 60 for +4%, 120 for +6%; Central Church: 200 for +8%, 300 for +10%, 420 for +12%). One blessing at a time: a bigger donation replaces a smaller one, and it fades when the quest ends. Or pay for **healing**, Health restored at once (Church: +10 for 25 gold; Central Church: +20 for 100 gold); a healed member can't be healed again at either church for **7 days**.

**Food** is paid every day (in the city and on the road) and set per member in **Manage Party** (`food` in `guild.json`):

| Food | Per person per day | Quality |
|---|---|---|
| Poor | 3 gold | 0 |
| Common (default) | 6 gold | 1 |
| Fine | 12 gold | 2 |
| Luxury | 24 gold | 3 |

**Residences** are bought and sold at the **Estate Office** (Inner City): the **Outer City House 4,000 gold**, the **Inner City Townhouse 10,000** and the **Inner City Mansion 25,000**; the office buys one back for 70% of its price. Each houses **at most 6 residents** whatever its tier (`residences.capacity`), and nights there are free and count as good as the Sleeping Griffin, the Silver Lantern and the Gilded Crown respectively. Each residence has its own pin on the map showing who lives there (the Estate Office lists them too). Selling a residence sends its residents back to their default lodging (the Sleeping Griffin, or the stables for slaves) until you move them.

**Expectations**: adventurers expect **common food and an inn** (or the Outer City House); **slaves** expect only **poor food and a night in the stables** (`lodging.expectedQuality` and `lodging.slaveExpectedQuality` in `guild.json`). Until you choose, adventurers lodge at the **Sleeping Griffin** and slaves in the **stables** (`lodging.adventurerDefault` and `lodging.slaveDefault`), so both start out getting what they expect. Food and lodging move **Morale**, for everyone the party houses, the main character included. Each night in the city, a member gains **+2 Morale per quality step** they slept better than they expect, and loses **2 per step** worse: an adventurer loses 2 for a night in the stables, and a slave gains 2 for a night at an inn. Food works the same way every day against the same expectations (common for adventurers, poor for slaves), at **+1 per step** better and **−1 per step** worse. The main character's gains count 1.5x (Protagonist). (`lodging`, `food` and `residences` in `guild.json`.)

### Health, Morale and the schedule

Party members have two Strategic Layer stats, both out of 100 (`condition` and `schedule` in `guild.json`):

- **Health** is not battle HP. After a battle, each member loses up to **60 Health** depending on the lowest HP they were taken down to (at half HP: −30; falling: the full 60). Below 100 Health a member is **injured**: they can still go on quests, but **every stat drops by 1/3 of their missing Health** in battle (Health 70 = −10%). Everyone recovers **5 Health a night**. A member whose Health reaches **0 dies** (so an injured member who falls again can die); the main character pulls through at 1 Health instead.
- **Morale** drops for each member who goes on a quest by **0.5 per round of a quest battle** (`condition.moralePerTurn`), every round from the first (a 7-round battle: −3.5), more if it fails (up to −10, scaled by how far short it fell), with injuries (−1 per 5 Health lost), and for everyone when a party member dies (−15). It comes back with **drinks** (a round for the whole party at an inn, once a day: Sleeping Griffin 4 gold a head for +4, Silver Lantern 8 for +6, Gilded Crown 16 for +8) and **days off**. Food and lodging better than expected raise it a little every day, and worse lowers it (see Expectations). Above **75 Morale**, a contract member or slave gains **1 relationship every day**; below **50**, they lose **1 every day**. At **0 Morale** a member **leaves the party** (contract members and slaves go to the guild hall; the main character stays).

**In battle**, every stat of a party member drops by **1% per 5 Morale below 100** (Morale 50 = −10%), on top of the injury penalty. Slaves also lose **1% per 4 Obedience below 100**. The penalties multiply: Health 70, Morale 50 and Obedience 60 give 0.9 × 0.9 × 0.9 = −27.1%. New members start at 75 Morale (−5%), so keeping spirits up matters. Manage Party shows each member's total (`combat` in `guild.json`).

**Slaves** have a **relationship** (it moves like a contract member's: quests completed together, high or low Morale, missed upkeep; a slave sold to the market keeps it) and **Obedience** (0–100). Market slaves come with an Obedience on a **bell curve around 50** (the average of three 0–100 rolls: about 2 in 3 between 33 and 67) and keep it when bought; registered prisoners start at **0**. Both start at 40 relationship. Each day Obedience moves **10% of the way toward the relationship** (at least 0.25, never past it), so it settles where the relationship is. A slave's **price drops 0.5% per point of missing Obedience** (half price at 0), and a slave below **25 Obedience** won't do **Odd Jobs** or mind the **Marketplace** stall (they take their usual Day Off or Recover until it's back up). (`slave` in `guild.json`.)

**Traits** are listed under each adventurer's skills in Manage Party (hover one for what it does). For now there's one: **Protagonist**, which your main character has. It gives **1.5x Health recovery** (7.5 a night, 22.5 on Recover) and **1.5x Morale gains** (drinks, days off). Morale losses are unchanged. Traits are defined in `src/data/traits.ts`. In Manage Party, hovering **Health**, **Morale**, **Relationship** or **Obedience** (marked ⓘ) shows a tooltip with how that stat works and where the member stands now.

**The lineup** (Manage Party) is who goes on the next quest: anyone can be benched, your main character too, as long as at least one member goes. Benched members stay in the city and follow their schedule (Recover heals three times as fast), so you can rest an injured main character while the others work. **Drag members up and down the roster** to reorder the party; the lineup follows the same order.

The **schedule** (Manage Party) sets what each member does on days they aren't on a quest. It runs when the day ends; members who went on that day's quest skip it.

| Activity | Effect per day |
|---|---|
| Recover | 3× Health recovery (15 instead of 5) |
| Training | +2 XP per level +20 (22 at level 1, 70 at level 25) |
| Odd Jobs | Half a day of Training's XP, in gold: 11 at level 1, 35 at level 25 (slaves need 25 Obedience) |
| Day Off | +10 Morale |

Unscheduled members recover when injured and take a day off otherwise.

Every 7th day is **payday** for contract members. Nothing is paid on a multi-day quest: its food and lodging, and any payday on the way, go on a **tab** settled at the next End Day. End Day warns you before you go ahead if you can't pay everything that's due.

### Ranks, the leaderboard and quests

**Adventurer ranks** come from level: **D** 1–5, **C** 6–10, **B** 11–15, **A** 16–20, **S** 21+ (`adventurerRanks` in `guild.json`). They're shown next to every adventurer's level.

**Party ranks** (D to S) come from **renown**: **C at 65**, **B at 530**, **A at 2,585** (`ranks` in `guild.json`): about 5 D quests, then 9 C and 15 B (29 to A), and about 20 A quests more to level 20, the endgame. **S rank can't be reached for now**: there is no promotion quest past A (`highestPromotion`), and S's threshold (14,700) only matters for rival parties that start at S. Reaching the next rank's renown posts that rank's **promotion quest** on the Quest Board (gold frame); completing it promotes the party. Renown doesn't fade: completing a quest earns it, **failing a quest loses that quest's renown**, and **each party member who dies loses half of it**. A party that stays **below its rank's renown for a full week drops a rank**. The **Leaderboard** lists every party by rank, then renown. Your party starts at D. Parties hold up to **12 members** and take up to **5** on a quest.

The **Quest Board** is shared with every rival party. It holds up to **40 quests** across all ranks (usually about 25): up to 8 new ones are posted each day by rank weight (C 60, D 40, B 20, A 7, S 1, out of 128: about 47% C, 31% D, 16% B, 5% A, 0.8% S; `board.rankWeights` in `guild.json`), and each stays up 4–8 days. Nothing is held back for you: in a slow week the rivals may snap up every quest at your rank. **Rival parties take quests from it every day**, and they go for the best deals first, so a generous quest may not last. You can take quests at your rank or below (the board shows those by default; **All quests** shows the rest, locked). **Sort** the board by rank (the default, highest first), gold reward, renown, difficulty, enemy type or quest type; click the selected sort again to reverse it (▲/▼). The promotion quest always stays on top. The Guild Hall and the Slave Market sort the same way by level (the default, highest first), talent, name or cost (a slave's asking price). Quests vary in risk and reward:

- **Danger first**: each quest rolls its **skulls** within its rank's range (D ½–3, C 2½–5½, B 5–8, A 7½–10, S above 10, shown as 10; `quests.<rank>.skulls` in `guild.json`), then an enemy type (each type that can be that dangerous is as likely), the level of it whose usual group comes closest, its same-style companions, and the group size that fits: **75% to 133% of the type's usual group** (`group` in `enemies.json`; "Small group" and "Large band" mark the ends). Every half skull from ½ to 10 can draw on at least three enemy types.
- **Quest cards** show the foes as pictures rather than numbers: an icon per enemy to expect (a small copy of the monster's battle art; goblins, bandits, skeletons, orcs, sellswords and renegades get their own head badges; past 14, "+N"), and **skulls from ½ to 10, in halves**, for how dangerous the enemies are on one fixed scale for the whole game, whatever their level: ½–5 fill five white skulls, and 5½–10 lay red skulls over them. **Half a skull** is a quest three level-1 recruits come out of well nearly every time (a score of 90%+, see below); **ten skulls** one that five level-20 adventurers come out of well about half the time. Each skull is the same step in danger within a stretch of the scale; the steps are set so each rank's typical quests spread evenly (`strength.skulls`). The enemy level is in the description, and the card says how long the journey is and the day the notice comes down.
- **Pay**: on top of that, the reward is 0.75–1.35× the usual for the quest's strength. Cards flag **Generous pay** and **Poor pay**.

**Quest strength** comes from the **strength model** (`src/game/power.ts`), which puts parties and enemies on one ruler. A fighter's **value** is √(effective HP × damage per turn): Health stretched by Defense, and its best attack stat cut by the other side's Defense after penetration (each enemy type also has a fitted `power` factor in `enemies.json`, for what its stats don't show). A group's **power** is N^1.75 × (its average value)², N its fighters: close to Lanchester's square law, so twice the fighters is about 3.4 times the power. (Battles fit 1.75 best; the linear law, and the square law for ranged with the linear law for melee, fit far worse, because melee units here gang up as well as ranged ones focus fire: `tools/balance/fitlaws.py`.) A quest's **threat** is the log of its expected enemies' power (their number, types, level and gear); skulls come from threat. Its **strength** (power, in readable units) sets its pay, counted per enemy: **usual gold is enemies × (strength per enemy)^0.8**, so each enemy pays for how dangerous it is, and a crowd of weak enemies pays a little more than a few strong ones of the same total strength; then the pay roll adds luck. **Renown is a quarter of that** (enemies × (strength per enemy)^0.8 × 0.25), then moves **opposite to the pay roll**: × (1 + (1 − pay)), so a quest paying 0.75 of the usual gold gives 1.25× the renown and one paying 1.35 gives 0.65×. Low-paying quests are how a party builds its name. (`strength` in `guild.json`.)

The balance is tuned (by `tools/balance`, which fights thousands of AI-vs-AI battles) against an **expected party**: three adventurers to start, four by the middle of C rank (level 8) and five by the middle of B (level 13), of average B talent (random recruits at level 1), with average gear for the level (as guild hall adventurers': per level, a 10% chance a piece is at least Common, 4% at least Fine, 1.6% Masterwork). Battles are **scored** on rewards against Health spent: a win earns 1 and a loss the share of enemies defeated, less half the share of the party's Health lost (the after-battle Health loss, see below). On autopilot, the expected party scores about 95% on the quests that suit it at level 1, 75% at level 5, 65% at 10 and 55% at 20; a party that plays well does better. Fights last about 10 rounds early on and 11–14 later (Trolls, the grindiest, about 14). Ranged fighters make up under a third of most groups (loadout `weight` in `enemies.json`), and strong enemies come in numbers rather than as giants: a giant rat is still weaker than any adventurer.

| Rank | Skulls | Days | Usual gold (with travel) | Renown (usual pay) |
|---|---|---|---|---|
| D | ½–3 | 1–2 | about 60 | about 13 |
| C | 2½–5½ | 1–3 | about 220 | about 52 |
| B | 5–8 | 2–3 | about 560 | about 135 |
| A | 7½–10 | 2–4 | about 1,030 | about 255 |
| S | 10 | 3–5 | about 2,020 | about 500 |

**Journeys**: every place is a fixed number of days away (1 to 5: the Old Sewers 1, the Eastern Woods 2, Gallow's Pass 3, Ashford Mine 4, the High Moor 5...; `PLACES` in `src/game/board.ts`), and a quest picks a place whose distance fits its rank's days. Each day of the journey, the first included, adds **10 gold**, **1 renown** and a **day of training XP** for each member; each day beyond the first also adds **10% of the quest's gold** and **10% of its renown** (they can't train in the city while away; `board.travel` in `guild.json`).

Promotion quests come from the easier half of the rank's skulls, at usual pay.

**XP** from a quest: every member who comes back gets a day of Training's XP (2 x their level + 20) plus an **equal share of the quest's XP pool**, so smaller parties learn faster. The pool grows with the quest's skulls (D, 0.5 to 10): **120 x D + 240** (`xp.pool`), and members also get a day of training XP for each day of the journey beyond the first. With it, the expected party reaches level 6 after its D quests, 11 after C, 16 after B and 20 after about 20 A quests. The pool is paid in proportion to the **share of the reward** the quest earned (see Quest types and completion), failed or not. (`xp` in `guild.json`.)

**Quest types and completion** (v0.3; `src/game/objective.ts`, `questTypes` in `guild.json`): every quest has a type, shown on its card, and the battle's top bar tracks its objective. A quest's type is rolled when it's posted, by rank (`questTypes.weights`: Subjugation/Collect/Explore/Assault D 40/30/30/0, C 30/20/20/15, B 35/10/10/25, A 35/5/5/30, S 35/5/5/30); promotion quests are always Subjugation. In a **Subjugation** the enemy is camped in the middle of the map, idle and unaware of the party, which comes in from a random side. Killing or capturing **80%** of them (`questTypes.fullAt.subjugation`) pays the full reward; any that escape count against it. However the battle ends, the quest is scored 0–100% done and pays that share of its full gold, renown and XP (completion / 80%, at most 1: 60% done pays 75%). Below **50% of the reward** it **fails**: it still pays its share of the gold, but gains no renown, and every failure penalty (renown, Morale, relationship) scales with how far short it fell (nothing done: the full penalty; 25% of the reward: half). Promotion only comes from a quest done in full. If the whole party falls, enemies still on the map count as escaped. Party members on the **map edge** can **Leave the Area** (1 AP, not while engaged); when the last one leaves, the battle ends and the quest is scored. The full **Quest Report** waits at the city gate when the party gets back. In **Collect Resources** the quest asks for a resource (herbs, mushrooms, iron ore, minerals, timber, crystal shards, medicinal roots, lost supplies or salt; `questTypes.collect.resources`, each with its item's name and look on the map). **10** items of it (`questTypes.collect.onMap`) lie scattered over the map, at least 5 tiles from the party's side, and the party picks one up by walking over it (this doesn't stop the move, but the move can't be undone). **8 of them** pay the full reward (`questTypes.fullAt.collect`, 80%); any more come home as **junk** to sell at the Marketplace, each worth half the reward per item needed (`extraValue`, at least the junk minimum), unless the whole party falls. Its enemies are a smaller group (`questTypes.enemyScale.collect`, ×0.85) that wanders the far two-thirds of the map at half pace and wakes like a camp. If the enemies are all beaten while items are left, there are no more enemy turns: leave at once or stay to pick up the rest, then use **Leave Now** in the top bar. In **Explore** ("Survey <place>") the map is **25×25** (`questTypes.explore.mapSize`) and the job is to see it: every tile the party sees counts, even while walking past (an undone move forgets what it mapped), out of the passable tiles it could reach. Seeing **90%** (`questTypes.fullAt.explore`) pays in full; the tracker reads "Explored 54% · 90% needed", and tiles already mapped stay lighter under the fog, with a blue tint (on the minimap too). Its enemies (×0.85, as in Collect) wander in **2–3 groups** (`questTypes.explore.groups`) spread over the far two-thirds of the map, each keeping loosely together. Kills, loot and the all-clear choice work as in Collect Resources. In an **Assault** ("Clear the Goblin Hideout at..."; a den for beasts, a crypt for the dead) the battle is in a **hideout**: long and thin (30×10, `questTypes.assault`), walled all round, cut into chambers by 2–3 walls with a 2-tile chokepoint each, on Ground and Wall tiles. The party comes in through the **entrance**, a 3-tile gap at one end, which is **the only way in or out** for both sides: party members leave there, and fleeing enemies must get past the party to escape (cut off, humans surrender). The enemies hold **3 posts** deeper in: the lowest levels as sentries in front (a quarter), the main group in the middle, and the ranged fighters and highest levels at the back (30%). A defender (posture `defend`) **holds its post**, walking no more than **3 tiles** from it (`DEFEND_LEASH` in `src/game/ai.ts`), until it **makes contact**: it sees a party member with its own eyes, or is engaged. In contact it leaves its post and fights as usual; once it **loses contact** it goes back. Below half Health it **falls back** to the next post, going there even in contact, and **joins the group** there: it holds that post and fights with them by the same rules, and falls back again with them if it loses half of the Health it arrived with (the back post has none behind it). Every enemy killed or captured is its share of the job; the full reward needs **all of them** (`questTypes.fullAt.assault`). Defense is planned in `docs/plans/v0.3-quest-types.md`.

**Camps and alarms**: idle and wandering enemies wake when they see a party member or are hurt, and shout: every calm enemy within 8 tiles (`SHOUT_RADIUS`) wakes at the start of the enemy's next turn and shouts in turn. Wanderers move toward random spots 2–6 tiles away at half their Movement (`WANDER_PACE` in `src/game/ai.ts`); in a group (Explore), each picks spots within about 3 tiles of its calm groupmates.

**Loot and bounties**: enemies killed pay no bounty; they drop loot (see Loot below), and only from a won battle (no enemy left on the map), including enemies beyond what the quest needed. Human prisoners are turned in for a bounty of twice what a trophy of their type and level would be worth.

| Skulls | XP pool | Each of 4 members (pool share, before training XP) |
|---|---|---|
| 0.5 | 300 | 75 |
| 1 | 360 | 90 |
| 2.5 | 540 | 135 |
| 5 | 840 | 210 |
| 7.5 | 1,140 | 285 |
| 10 | 1,440 | 360 |

XP from level L to L + 1 is **5 x L² + 15 x L + 60**: 80 from level 1 to 2, 110 to 3, 710 from 10 to 11, 2,360 from 20 to 21, 3,560 from 25 to 26 (`xpPerLevel` in `stats.json`). Early levels come after a win or two; later ones take several, or harder quests.

### The other parties

**Rival parties are made of full adventurers** (talents, skills, gear, personal wealth and a personality), and their strength on quests comes from who they actually are. Members are paid what they'd ask of a party (their expectations on the shortest term) every 7th day and take their cut of each win, spend it on upgrading their own gear like your members (bought on the spot, one step a day), and level up with their skill points spent automatically. A party that breaks up sends its members back to the guild hall as they are. The rival parties are simulated day by day. A new game starts them spread over the ranks (weights S 1, A 5, B 20, C 60, D 40, out of 126: about 0.8% S, 4% A, 16% B, 48% C, 32% D, with at least one A-rank party; `partyRankWeights` in `guild.json`; a rival reaching S is rare, about one in a generation), each made of adventurers of about its rank. Each day a party has a 25% chance of going on a quest. It takes the board quest (at its rank or below) with the best reward for the risk: its chance of success (the strength model's AI win chance for its members as they are, with their talents, skills and gear, against the quest's enemies; it won't take anything under 55%, so rivals take quests a level or two below their par) times the gold and renown, minus what a failure would cost. A different party gets first pick each day; if nothing suits it, it rests. Success earns renown, each member's cut of the reward, and now and then a level (4% of wins, less often at high levels; the new skill point is spent like a new adventurer's). With enough renown, a party takes its promotion quest once it has at least a 40% chance. Failure costs renown and can cost members (they die or quit), and a badly outmatched party can be **wiped out** and removed. Experience keeps adventurers alive: a member's chance of being lost is ×0.88 per level above 1 (at least ×0.1, so a level-18 veteran is about 10× less likely to die than a recruit), and wipes scale the same way with the party's average level. Parties only recruit adventurers within 4 levels of their average (anyone once they're down to 2), so A-rank parties stay A-rank strength. Parties of one break up, and the survivor goes back to the guild hall as they are. New adventurers arrive at about the rate adventurers are lost, nudged toward 100: 65% are fresh recruits (levels 1–3), the rest adventurers from elsewhere whose levels follow the starting rank spread, tilted 5% a year toward the higher ranks (`freshRecruitShare`, `arrivalGrowthPerYear`), so over a campaign the guild keeps its shape and slowly grows stronger, without high-ranked parties appearing from nowhere. When the hall gets crowded (or there are fewer than usual parties), they band together as a **new D-rank party**. **Guild News** reports all of this.

### Party members

| Type | How you get them | Cost | Notes |
|---|---|---|---|
| **Main character** | Created at the start | Food & lodging | Permanent; can be benched to stay in the city while others quest |
| **Contract** | Guild Hall, after negotiating a contract | Base pay every 7th day, a % of each reward, food & lodging (always included) | Permanent while the contract runs |
| **Party Member** | A contract member (Manage Party) or a guild hall adventurer with a high enough relationship | The least pay and cut anyone at their level would take, adjusted as they level, plus food & lodging | Permanent, no term; firing one costs 20% of your renown |
| **Slave** | Slave Market, or a prisoner registered at the city gate | Food & lodging, plus a weekly property tax (10% of their market value) | Permanent; can be sold to the market; seized by the city if the tax goes unpaid |

**Contracts** have three terms: **base pay**, **loot cut** (% of each quest reward) and **term length** (2, 4 or 6 weeks); **food and lodging** is always included and doesn't count toward what they ask. Candidates expect a **base pay of 5 × level × talent** gold a week and a **loot cut of about 15%** of each quest reward at any level (quest rewards already grow with level). Both are multiplied by greed (0.8–1.25), their **wealth** (the poor are desperate for work: Destitute ×0.7, Poor ×0.85, Getting By ×0.95, Comfortable and up ×1) and the term, **×1.0 for 2 weeks, ×1.1 for 4, ×1.2 for 6** (adventurers level up and get more expensive, so a long contract leaves them underpaid for longer), less the renewal discount, plus any renown premium: a greedy candidate on a 6-week term wants about 22%. **Both** must be met: more pay doesn't make up for a smaller cut, or the other way round. New offers start at a **15% cut**. A rejected offer gets an answer saying which term falls short (the pay, the cut, or both) and a **counter-offer** for those terms, usually a bit above what they'd really settle for (the markup grows with greed, with some randomness: `counterMarkupPerGreed`, `counterMarkupSpread`). An offer close to both (at least 80% of each) is countered politely; a low one offends them, but they still name their price. Each rejected offer uses up patience, and once it runs out they won't talk to you for a week. Candidates also want a party of standing: the renown threshold of their own rank (C 65, B 530, A 2,585, S 7,640; D-rank adventurers join anyone). A party short of it pays a **renown premium**, up to +100% at a quarter of it and falling evenly to nothing at the full amount (shown in the negotiation); below a quarter they won't sign ("Needs 135 Renown" in the hall), and an adventurer of a rank above your party's hears one fewer offer. Renewals, Party Members and slaves aren't affected (`hiring` in `guild.json`).

Every adventurer has a **relationship** score with your party (0–100; see below). For contract members (and slaves, see above) it goes up by 6 for every quest completed together and by 1 a day while their Morale is above 75, drops by 1 a day while it's below 50 and if you can't pay them, and lowers their demands when you renew: by up to 30% at 100. It also decides whether they'll become a Party Member. When a contract ends, they sit out of quests and you have 3 days to **renew** it (Manage Party); they leave at the End Day after, with their final wages (if you can't pay those, they leave anyway and it costs renown). Renewing carries the wages earned under the old terms over to the next payday. Walking out of a renewal ends the contract on the spot. Unpaid contract members lose 20 relationship each payday. A contract member whose relationship is 0 at the end of a day quits.

**Party Members** are contract members for good: no term or renewals, on the least pay and cut anyone at their level would take (their expectations as if Modest at greed 0.8, at relationship 100, on the shortest term, with no renown premium: about **25 + 5 × level × talent × 0.56** gold a week and **8%** of rewards), adjusted every day as they level. An adventurer agrees once their relationship reaches **80 − 20 × log₂(party renown ÷ renown expected at their level) + 40 × (greed − 1)**, with no limits: above 100, they won't yet. The renown expected at a level is a smooth curve through the rank thresholds (8 at level 1, 65 at 6, 348 at 10, 530 at 11, 2,585 at 16, 6,151 at 20), so at par an average adventurer needs 80, at twice the renown 60, at half 100. Promote a contract member from **Manage Party** (their contract ends with no buyout), or recruit someone in the guild hall with a high enough relationship. **Firing** a Party Member costs **20% of your current renown** and halves their relationship (`partyMember` in `guild.json`).

**Relationships live on the adventurer**: every adventurer has their own relationship with your party and keeps it wherever they go: the guild hall, a rival party, or the slave market (a slave sold back keeps it if you buy them again). Signed again, a contract member starts from it (at least 10; a slave with none starts at 20). **Buy a drink** for anyone in the guild hall or a rival party (the hall list, or a rival's details): **4 gold for +1 relationship**, once a day each (`guildDrink` in `guild.json`). The **Leaderboard** opens a rival party's details (click it): its record and each member's look, talent, level, rank, gear, wealth, personality (greed) and relationship with your party.

**Personal wealth**: every adventurer but the leader has their own gold. The amount is hidden: Manage Party and the guild hall show only how well off they are (**Destitute, Poor, Getting By, Comfortable, Well Off, Rich**). The pay they receive is theirs: a contract member's wages, loot cut, final wages and release payout. The leader has no personal wealth and takes no cut: the party's gold is theirs. Free adventurers arrive in the guild hall with **50 gold per level** (×0.4–1.6 at random) and keep their wealth when they leave a party. Out of work in the guild hall, they **work odd jobs** each day (the Odd Jobs activity's gold) and **pay their own food and lodging**, living as their wealth tier allows: from poor food and the stables (Destitute) to luxury food at the Gilded Crown (Rich) (`wealth.tiers`). Rival party members earn and spend theirs too (see The other parties). Each End Day in the city, a party member **may upgrade their own weapon or armor one quality**, with a chance of **(1 − price / wealth)²** (`upgradeChanceExponent`): likely when it's a small part of their wealth, never when it would take all of it (rival members roll the same each day) (Crude → Common → Fine → Masterwork, same type) at the Smithy's price (100, 500, 2,500 gold), the cheaper one first and one a day: Crude and Common on the spot, Fine and Masterwork made to order (the Smithy's usual days, sharing its workers with your orders; the party can't cancel them). The old piece is replaced. Only their own gear is upgraded: if they wear a piece from the stash, their own piece in their pack is upgraded instead. Hover **Wealth** in Manage Party to see what they're saving for (`wealth` in `guild.json`).

**Prisoners**: human enemies who surrender in battle are taken prisoner when you win, as many as surrender. The party doesn't keep prisoners: when it comes back, the **city gate** won't let them in until each one is registered, either **turned in for a bounty** (twice what a trophy of its type and level would be worth: `loot.value.bountyTrophies`) or **registered as your slave** (only while the party has room) for a fee of its price at 0 Obedience (half its normal market value, and it starts at 0 Obedience) minus its bounty, so at an average market both come to the same: a level-5 bandit prisoner with average talent is worth 1,000 gold (500 at 0 Obedience), so its bounty is 14 and its fee 485. **Slaves are taxed** every payday (every 7th day, with contract wages) 10% of their normal market value, whatever their Obedience (100 gold a week for that level-5 slave; `slave.weeklyTaxShare` in `guild.json`). If you can't pay a slave's tax, the city **seizes** them and sells them at the slave market. **Turn them all in** settles them at once.

**The Slave Market** is a living market (`market` in `guild.json`). It holds **10–30 slaves**: a few (1–4) are sold to other buyers every day, and a **shipment of 5–12 arrives twice a week** (days 1 and 4 of each week; the screen shows the next one). Slaves are of about your party's rank. **Prices follow supply and demand**: each slave's value (**500 + 100 × level × talent** gold, less 0.5% per point of missing Obedience) times a price index that drifts a little every day and rises when stock is short (falls when there's a glut), between 70% and 150% of usual. Each slave for sale shows their Obedience, and the list can be sorted by it. The market buys your slaves for **80%** of the current price (Slave Market or Manage Party). It doesn't buy prisoners.

All of these numbers are in `src/data/guild.json`.

### Editing the game data

Everything gameplay-related lives in plain JSON files in `src/data/`. Each file is checked when the game loads, and a mistake fails with a message naming the exact field (e.g. `skills.json: "skills.kick.tags[3]" "flying" is not defined in "tags"`).

| File | What's in it |
|---|---|
| `stats.json` | Base stats and per-level growth, talent grades (growth rates and roll weights), Defense scaling, terrain movement costs, forest cover from projectiles, map size, vision switch |
| `skills.json` | Every skill (numbers and descriptions), tags, status effects (Burn, Chilled, Slow), skill trees |
| `equipment.json` | Weapons and armor: base stats, stat modifiers, granted skills, quality tiers (stat multiplier and value) |
| `enemies.json` | Enemy types: level range, stats, skills, art, and how big encounters are |
| `guild.json` | Arch City: starting gold, rank shares, quest rewards, upkeep, contract pay, slave prices, and the rival-party simulation |

Tooltips show a formula line generated from the numbers (e.g. "80% P.Atk, then 40% P.Atk + 100% Def"), so it stays correct even if a description is out of date.

### Stats

| Stat | Default | Meaning |
|---|---|---|
| Health | 500 (+50/level) | Max health |
| Mana | 200 (+10) | Spent by skills; doesn't come back during a battle |
| P.Atk | 100 (+10) | Physical power; skills deal a % of it |
| M.Atk | 100 (+10) | Magic power and healing |
| Defense | 25 (+5) | Reduces damage taken: each point is +1% effective health (damage × 100 / (100 + Defense)) |
| Resist | 25 (+5) | Shrugs off debuffs: each point is +1% effective resistance to debuffs (chance Resist ÷ (100 + Resist)) |
| Movement | 16 | Movement points per turn: grass costs 4, forest 6, river 8 (so 16 = 4 grass tiles) |
| P.Pen / M.Pen | 0 | Penetration, from gear: Defense your Physical / Magical damage ignores. Shown as "P.Pen: 50% \| 10" (percent, then flat) |

Every attack hits. **Resist** gives a chance to shrug off debuffs (Burn, Chilled, Slow, Corrode...): Resist ÷ (100 + Resist), the same curve as Defense, so 50 Resist = 33% and 100 = 50%. A resisted debuff shows "Resisted" and doesn't apply; the attack's damage still lands. Targeting shows the chance, and the enemy AI weighs it. Enemies' Resist matches their Defense.

Stats grow automatically on level up (80 XP for the first level, then 5 x L² + 15 x L + 60 for level L), at a speed set by the Adventurer's **talent**. Every growing stat (Health, Mana, P.Atk, M.Atk, Defense, Resist) has its own talent grade, rolled when the Adventurer is created; the grade multiplies that stat's growth per level (the numbers in brackets above):

| Talent | S | A | B | C | D | F |
|---|---|---|---|---|---|---|
| Growth | 160% | 140% | 120% | 100% | 80% | 60% |
| Chance | 5% | 10% | 20% | 40% | 20% | 5% |

An S-talent P.Atk grows +16 a level instead of +10. Talent doesn't change level-1 stats. An Adventurer's overall talent is the grade nearest the average of their six, with a **+** or **−** when the average sits in the upper or lower third of that grade's band (so **A+** is close to S and **S−** just short of all-S; S never gets a + and F never a −). When you create your main character, or create or customize a Quick Battle recruit, **Reroll talent** rolls new grades, and the **‹ ›** arrows beside each grade set it by hand (F to S). Party members in the campaign keep the talent they have. Talented Adventurers cost more, in proportion to how fast their stats grow: the talent modifier is their **average growth rate** (all C = ×1, all S = ×1.6, all F = ×0.6). It scales the per-level part of contract expectations (100 + 20 × level × talent) and slave prices (500 + 100 × level × talent). Growth rates and roll weights are in `stats.json` (`talent`): a grade's chance is its weight divided by the total of all weights, so the weights can be any non-negative numbers (a grade with weight 0 never comes up). Enemies always grow at 100%.

A won quest gives each member in the lineup `xpPerVictory` (100, in `stats.json`) when their level equals the quest's stage, more when they're below it and less when above, so a party that keeps winning stays close to the level of the quests it takes.

### Equipment

Every Adventurer has a **weapon** and a **body armor** (`src/data/equipment.json`, from the Equipment Stats tab of the design sheet). Each piece gives **base stats**, added to the level stats (and Body points), and **modifiers**, which multiply the total afterwards: a Crude Staff is (100 + 10) × 0.8 = 88 P.Atk. Penetration % from different sources multiplies (50% and 25% make 62.5%: each ignores its share of the Defense the others leave). Gear comes in four **qualities**: base stats ×1 at **Crude** (20 gold), ×2 at **Common** (100), ×4 at **Fine** (500) and ×7 at **Masterwork** (2500); modifiers don't change with quality. New Adventurers start with a weapon and Leather armor rolled for their level: each piece is Masterwork below 1.6% × level, else Fine below 4% × level, else Common below 10% × level, else Crude (a level-10 recruit: 16% Masterwork, 40% at least Fine, always at least Common; `adventurerGear` in `equipment.json`; your main character starts with a Crude weapon and armor of your choice); slaves (bought or captured) start with nothing: **Unarmed** (×0.6 P.Atk) and **No Armor** (×0.6 Defense). Armor costs **mana**, not Movement: the heavier it is, the less max mana.

| Weapon | Range | Base Stats (Crude) | Modifiers | Skills |
|---|---|---|---|---|
| Staff | 2 | 10 P.Atk, 20 M.Atk | ×0.8 P.Atk, ×1.2 M.Atk | Basic Attack, Magic Bolt |
| Crystal | 1.5 | 5 P.Atk, 20 M.Atk, 5 M.Pen | ×0.6 P.Atk, 50% M.Pen | Basic Attack, Magic Bolt |
| Greatsword | 1.5 | 20 P.Atk, 10 M.Atk | ×1.2 P.Atk, ×0.8 M.Atk | Basic Attack, Circle Swing |
| Spear | 2 | 20 P.Atk, 10 M.Atk | ×0.8 M.Atk | Basic Attack, Circle Swing (Spear) |
| Sword and Shield | 1.5 | 15 P.Atk, 10 M.Atk, 10 Def | ×0.8 M.Atk | Basic Attack, Shield Slam |
| Mace and Shield | 1.5 | 15 P.Atk, 10 M.Atk, 10 Def | ×0.8 P.Atk, ×0.8 M.Atk, 50% P.Pen | Basic Attack, Shield Slam |
| Longbow | 6 | 20 P.Atk, 10 M.Atk | ×0.8 M.Atk, ×0.8 Move | Basic Attack (by mode), Switch Mode |
| Shortbow | 5 | 20 P.Atk, 10 M.Atk | ×0.8 M.Atk | Basic Attack (by mode), Switch Mode |
| Dagger and Hand Bow | 1.5 | 15 P.Atk, 10 M.Atk, 5 P.Pen | ×0.8 M.Atk | Basic Attack, Swap to Hand Bow |
| Twin Daggers | 1.5 | 15 P.Atk, 10 M.Atk, 5 P.Pen | ×0.8 M.Atk | Basic Attack, Quick Attack |
| Unarmed | 1.5 | — | ×0.6 P.Atk | Basic Attack |

| Armor | Base Stats (Crude) | Modifiers |
|---|---|---|
| Leather | 30 Def | ×0.9 Mana |
| Mail | 30 Def | ×0.7 Mana, ×1.4 Def |
| Plate | 30 Def | ×0.5 Mana, ×1.8 Def |
| No Armor | — | ×0.6 Def |

- **Basic Attack** (every weapon but the bows): 100% P.Atk at the weapon's range, ends the turn, engages an adjacent target. It needs no line, so a Staff or Spear reaches 2 tiles past anyone in the way. The bows' Basic Attack follows their mode (below).
- **Magic Bolt** (Staff, Crystal): 50% P.Atk + 50% M.Atk, range 5, line of sight.
- **Circle Swing** (Greatsword; Weapon, Melee; 50 mana, 4-turn cooldown): the Basic Attack on every unit within the weapon's range (1.5 tiles), allies included, with a 1-tile knockback. **Circle Swing (Spear)**: the same at the weapon's range − 0.5 (1.5 tiles) and 125% damage.
- **Shield Slam** (shields; Weapon, Melee; 30 mana, 2-turn cooldown, ends the turn): 60% P.Atk + 120% Def at the weapon's range; engages. Enchantments scale from its 60% P.Atk part.
- **Quick Attack** (Twin Daggers; 20 mana, 2-turn cooldown, **1 AP**): the Basic Attack at 80% damage, leaving you your other AP.
- **Swap to Hand Bow** (Dagger and Hand Bow; free toggle, no mana, 3-turn cooldown): readies the hand crossbow from the belt until your next basic-attack swing (Basic Attack, a Weapon skill that swings it such as Double Strike, Overwatch, or a free counter or opportunity attack), which becomes a shot (Weapon skills with hits of their own, such as Charge, Backstab and Shield Slam, don't fire it): 4 tiles of range, needs line of sight, a projectile (forest cover applies), no extra penetration, and no engaging. Firing puts it back on the belt and starts the cooldown; switching it on or off by hand is free and starts no cooldown. The figure holds the crossbow out while it's ready. The enemy AI readies it only when the shot gives a strictly better turn than the dagger (a tie stays in melee).

**Penetration** lowers the target's Defense against that type of damage: the percent first, then the flat amount, never below 0 (and it does nothing to Defense that is already 0 or less). 10 flat and 50% P.Pen make 100 Defense count as 100 × 0.5 − 10 = 40 against Physical damage.

**The stash and the Equipment screen** (Manage Party → **Equipment**): gear nobody is using sits in the party's stash (`inventory` in the save). Pick a member on the left; the middle shows their weapon and armor in full (base stats at their quality, modifiers, skills) with **Unequip**, and the stash on the right (All / Weapons / Armor) lists every piece with its value and what it would change for that member (hover for the full comparison). **Equip** swaps: the old piece goes to the stash. Gear handed out from the stash goes back to it when a member leaves (a contract member released or out of contract keeps only what they brought); a slave sold or seized, or a member who dies, leaves everything they carried in the stash.

**The Smithy** (Outer City; `smithy` in `equipment.json`): buy any weapon or armor at **Crude** (20 gold) or **Common** (100 gold) quality on the spot, straight to the stash, or order one at **Fine** (500 gold, 5 days) or **Masterwork** (2500 gold, 25 days), paid up front. The smith works on up to **3 orders at a time**, in the order they were placed; the rest wait in the queue, and the order list shows each one's progress and the day it will be ready. Finished pieces go to the stash at the start of the day (also while the party is away on a quest). An order not yet started can be cancelled for a full refund.

**The Marketplace** (Outer City): the party's stall. Move junk and spare gear (anything but trophies) from the stash onto the **sale list**, and order it (⤒ ▲ ▼; identical items next to each other move as a group); **Take Back** returns items to the stash. Contract members and slaves (with at least 25 Obedience) on **Marketplace** duty (a schedule activity in Manage Party) each sell **2 items a day** from the top of the list, at full value (`schedule.marketplaceItemsPerDay` in `guild.json`), so a stall full of cheap junk takes longer to clear than one with a few valuable pieces. The screen shows who is on duty and about how many days the list will take.

**Loot** (`loot` and each type's `drops` in `enemies.json`, from the Enemy Drops tab of the design sheet): enemies pay no gold when killed. Humans killed or taken prisoner drop the gear they carried; each piece is **broken** 2/3 of the time (junk worth 1/4 of its value, e.g. "Broken Crude Longbow"). Every other type drops a **trophy** (Wolf Fang, Goblin Ear...) and a **junk** item (Wolf Pelt, or for goblins, orcs and skeletons the weapon they fought with: "Goblin Spear", "Rusted Longbow"), each worth **(strength per enemy)^0.8 / 3** gold, rounded up (strength per enemy: the type's usual group at the enemy's level; `loot.value`), so stronger enemies drop more valuable loot; junk is worth **at least 5**, since it takes a trip to the marketplace to sell. Evil types (skeletons, wraiths, demons...) never flee, so they always drop: their loot is worth **0.75×** that, rounded up (`loot.value.evilShare`). Loot goes to the stash. Only a won battle brings loot (the battlefield can only be looted once no enemy is left on the map), though any quest gives XP for the share of the reward it earned. Trophies are turned in at the **city gate** when the party gets back (alongside registering prisoners); junk is for the marketplace. The stash stacks identical loot (Wolf Pelt ×3), with a Junk filter.

Enemies use gear too (`loadouts` in `enemies.json`): humans roll each piece like guild hall adventurers at half the chances (5% / 2% / 0.8% a level for at least Common / at least Fine / Masterwork; `enemyGear`); goblins, orcs and skeletons carry their own Goblin-Made, Orc-Made and Rusted gear (half of Crude's base stats, enemy only). Monsters fight with their bodies: no gear and no Unarmed / No Armor penalties. A prisoner's gear stays on the battlefield.

### Action points and mana

Every unit gets **2 AP** each turn: a **movement AP** (the regular move) and an **action AP**. Each skill has an AP cost (`ap` in `skills.json`):

| Cost | Effect |
|---|---|
| 0 (free) | No AP. Usable until the unit's turn ends (Kick, Pocket Sand). |
| 1 AP | Uses the movement AP if it's still unspent, otherwise the action AP. The turn goes on while AP remain. |
| 2 AP | Uses both AP (so it can't follow a move). The turn goes on: free actions are still allowed. |
| Ends turn | Uses all remaining AP and ends the unit's turn. The default: every weapon and tree skill, and Overwatch. |

Moving after a skill isn't possible once the movement AP is gone. **Undo Move** takes back a regular move as long as nothing else happened since: once that unit uses a skill, takes an Overwatch shot, or another unit on your team moves or acts, the move is locked in. With fog of war, a move that **spots an enemy** or reveals **more than 10 new tiles** is locked in too (no scouting and stepping back), and each side has **3 undos per battle** (`UNDO_REVEAL_TILES` and `UNDO_LIMIT` in `src/game/battle.ts`). The button shows the undos left; hovering it says why a move can't be undone.

Skills can cost **mana** (`mana` in `skills.json`), which doesn't come back during a battle: Kick 15, Engage 20, Arcane Weapon 10 (toggle), Cleanse 20, Dash 20, Double Strike 20, Execute 20, Pocket Sand 20, Quick Attack 20, Arcane Bolt 30, Charge 30, Freeze 30, Ignite 30, Shield Slam 30, Arcane Shift 40, Barrier 40, Fireball 40, Flicker Strike 40, Heal 40, Iceblast 40, Life-Risking Strike 40, Protection 40, Shadow Step 40, Draft 40, Rain 40, Sucker Punch 40, Tough It Out 40, In the Zone 40, Circle Swing 50, Blitz 50, Power Strike 50, Arcane Pulse 60, Flux 60, Stealth 30, Sonic Boom 60, Smite 60, Revelation 60, Lightning Strike 40, Firestorm 100, Blizzard 100, Explosion! all (100 at least). Also Fire Weapon and Ice Weapon 10 (toggles), Backstab 20, Quick Cast 30. Skill buttons show the cost; without enough mana a skill is greyed out. In battle, units with mana have a blue **mana bar** under their HP bar.

**Bow modes**: the bow's basic attack depends on its mode. **Switch Mode** (a free action) cycles Direct → Indirect → Melee → Direct. The bow keeps the selected mode between battles (saved as `weaponMode` on the character). Overwatch, opportunity attacks and Weapon skills (Execute, Double Strike) use the current mode. Circle Swing always swings in Melee mode without changing the selection. Bow Strike (Melee) engages, and a bow user that is engaged always fights in Melee mode; its selected mode comes back once it breaks free. Enemy archers fight at range: each turn they pick Direct or Indirect, whichever gives the better attack (Indirect when cover is in the way), and only fight in Melee when engaged. Modes are set in `skills.json` (`bow_attack.modes` for the Longbow, `shortbow_attack.modes` for the Shortbow), with ranges relative to the weapon's `range` in `equipment.json`.

| Mode | Skill | Range | Damage |
|---|---|---|---|
| Direct | Direct Shot | Weapon range (Longbow 6, Shortbow 5), needs line of sight | 80% P.Atk |
| Indirect | Indirect Shot | Weapon range x 1.5 (9 or 7.5), arcs over cover | 60% P.Atk |
| Melee | Bow Strike | 1.5 | Longbow 70% P.Atk, Shortbow 90% P.Atk |

Bows always hit for less per attack than a melee weapon's 100% Basic Attack; their reach is what they trade it for.

**Damage types**: every hit is split by what it scales with. P.Atk, Defense and missing Health deal **Physical** damage (red numbers); M.Atk deals **Magical** damage (violet numbers), so a hybrid hit like Magic Bolt shows one of each. Both are reduced by Defense, after the attacker's penetration of that type (P.Pen for Physical, M.Pen for Magical); `Battle.mitigation` is also where magic resistance would go. Skills are tagged Physical / Magical to match their hits (a test checks this).

**Basic abilities** (every Adventurer, listed under the weapon skills on the Skills screen):

- **Dash** (1 AP, 20 MP, cooldown 2): only after the regular move. Spends the action AP to move again, up to your Movement. Overwatch can still fire on the way; it can't be undone.
- **Overwatch** (ends turn): watch a 60° arc in any direction, as far as your weapon reaches (Longbow 6 in Direct mode, 9 in Indirect, 1.5 in Melee; Spear and Staff 2; the rest 1.5). The first enemy to move into it takes your basic attack and keeps moving. It catches anything that crosses the ground on its own feet, on any tile of the way: walking, Dash, and movement skills that run or leap to their target (Charge; monsters' Pounce, Dive and Infernal Leap). Teleports (Arcane Shift, Shadow Step, Flicker Strike) skip the tiles in between and can't be caught. Bow and Spear no longer have their own Overwatch / Intercept.

### Skill points, skill trees and the Body tab

Adventurers have **skill points**: 2 at level 1 and 1 more every level up to **level 25** (26 in all; `SKILL_POINT_MAX_LEVEL` in `content.ts`). Levels past 25 still raise stats but give no more points; a save from before the cap gets its extra points back (Body first, then the last skills learned). Each point either learns a skill-tree skill or passive (mix trees freely) or goes into the **Body** tab, where it trains a stat by twice its base growth per level: +100 Health, +20 Mana, +20 P.Atk or M.Atk, +10 Defense or Resist per point (before weapon multipliers; talent doesn't change it). Each stat takes at most **level / 3 (rounded up)** points: 1 up to level 3, 2 up to level 6, and so on; a loaded save over the cap gets the extra points back. Points can be moved around freely in Skills (Manage Party).


Some skills need a **minimum level** (`level` in `skills.json`; shown as "Lv 3" in the skill tree). Until then they're greyed out and can't be learned. A loaded save with a skill above the character's level unlearns it and refunds the point. Random adventurers only pick skills their level has unlocked.

The Skills page's **Reset All** button unlearns every tree skill and passive and refunds every Body point at once (Cancel still undoes it). **Passive** skills (tag Passive) are always in effect and never go on the battle skill bar. They have their own **Passives** tab instead of a place in the skill trees: one slot opens at each of levels 7, 14 and 21 (`passives.levels` in `skills.json`), any passive fits any slot, and each costs a skill point like any other skill (they have no level requirement of their own). Reset All unlearns them too.

- **Fighting Spirit**, **Tooth for Tooth**, **Spellblade**: as before (below).
- **Scout**: Stealthed from the start of every battle until the first attack; while Stealthed, +2 Vision and +4 Movement.
- **Mana Core**: regenerate 10% of missing mana at the start of each turn.
- **Assassin**: Stealthed for 1 turn after a kill.
- **Berserk**: after a kill, regenerate 25% of missing Health and missing mana.
- **Serial**: after a kill on your own turn, an extra basic attack (no AP, no cooldown), even after a turn-ending skill; it can chain on every kill. Each extra attack in a turn deals 20% less than the last (80%, 60%, 40%, 20%, enchantments included), and no more come once one would deal 0% (`freeAttackFalloff` on the `serial` status). The preview shows the share.
- **Soul Reaper**: +10% P.Atk and M.Atk per kill for the rest of the battle, up to +50% (the Soul Harvest status).
- **Mana Burn**: every mana cost (skills, toggle upkeep, on-hit effects) +50%, rounded up; +25% M.Atk.
- **Iron Will**: Health lost to injuries after a battle is halved (falling included); +1% of base Defense (from stats: level, gear, Body) per 1% missing HP, added as a flat bonus like Protected, so percentage changes such as Heroic Guard and Corrode apply to it and Exposed still leaves no Defense.

Kill effects count enemies only.

- **Mage**: Arcanist (Arcane Bolt, Arcane Pulse Lv 3, Arcane Shift Lv 3, Arcane Weapon Lv 3, Flux Lv 4, Quick Cast Lv 5, Explosion! Lv 9), Elementalist (Ignite, Freeze, Fireball Lv 2, Iceblast Lv 2, Fire Weapon Lv 3, Ice Weapon Lv 3, Draft Lv 4, Rain Lv 4, Sonic Boom Lv 5, Lightning Strike Lv 5, Firestorm Lv 6, Blizzard Lv 6), Cleric (Heal, Cleanse, Protection Lv 3, Barrier Lv 3, Smite Lv 5, Soul Ignition Lv 6, Revelation Lv 6)
  - **Flux** (ends turn, 60 mana, 3-turn cooldown, range 5, line of sight): 100% M.Atk, then it bounces to the nearest other enemy within 2 tiles of the last one hit (never the same one twice, only enemies your side can see). Each bounce does 20% less of the full damage, and it stops before a bounce that would do none: up to 4 bounces, at 80%, 60%, 40% and 20%.
  - **Ignite** / **Freeze** (1 AP, 30 mana, 1-turn cooldown): 20% M.Atk and 2 stacks of Burn / Chilled. Each stack rolls Resist on its own (true of any skill that adds several stacks of a debuff), so on a unit already at 2 stacks the 1st Explodes / Freezes and the 2nd starts a new Burn / Chill. **Fireball** / **Iceblast** (level 2, 2-turn cooldown): 120% M.Atk and a stack of Burn / Chilled.
  - **Spellblade** (passive): the weapon's M.Atk penalty doesn't apply (a weapon that raises M.Atk still does). **Quick Cast** (free toggle, 30 mana, 3-turn cooldown): the next Mage-tab spell this turn that costs 2 AP or ends the turn costs 1 AP instead. While it's on and unused, its skill-bar slot shows **Cancel** instead of a cooldown: using it again cancels it and refunds its mana and cooldown. It also switches off by itself at the end of the turn if unused, with the same refund.
  - **Fire Weapon** / **Ice Weapon** (toggles like Arcane Weapon): each weapon hit adds 20% M.Atk and a stack of Burn / Chilled, for 10 mana a hit. Both scale with the swing's damage modifier (below). A weapon holds one enchantment: switching one on switches the others (Arcane Weapon included) off.
  - **Draft** (ends turn, 40 mana, 2-turn cooldown, range 5): 50% M.Atk on everyone in a 5-tile cross (allies included, never the caster), +1 Burn stack on burning ones, and fire on the tiles hit spreads 1.5 tiles around with the same turns left. **Rain** (ends turn, 40 mana, 3-turn cooldown, range 5): a 3x3 zone for 3 turns that acts on everyone, allies included, like Blizzard: units standing in it have −25% P.Atk and M.Atk (so their attacks from inside are weaker; it doesn't carry over once they leave); each tile entered adds a Chilled stack if chilled and removes a Burn stack if burning. **Sonic Boom** (ends turn, 60 mana, 3-turn cooldown, range 5, line of sight): 50% M.Atk and a 2-tile push in the direction you pick (after the target, click one of the 8 tiles around it); each tile the push moves it onto counts as entering it, like any knockback: zones apply their effects, enemy overwatch fires on it, and an engaged target's opponent gets its opportunity attack.
  - **Firestorm** / **Blizzard**: level 6, 2 AP, 3 turns.
  - **Lightning Strike** (level 5, ends turn, 40 mana, 3-turn cooldown, range 6): marks a tile (a wind-up, like Brutal Strike); at the start of your next turn it hits whoever stands there, friend or foe, for 200% M.Atk and a stack of **Shocked**: each move (walking or Dash) and skill the unit uses has a 25% chance to fail: its AP, mana and cooldown are still spent, and a failed move can't be undone. Toggles never fail. Shocked decays a stack a turn like Burn and Chilled, with no stack cap or 3rd-stack effect.
  - **Explosion!** (level 9, ends turn, range 6, 5-turn cooldown): spends **all** your remaining mana (100 at least). At the start of your next turn it hits everyone within 3 tiles of the aimed tile, allies included, for 300% M.Atk + 150% of the mana spent (Magical) at the center, falling off linearly to a third at the edge.
  - **Smite** (ends turn, 60 mana, 2-turn cooldown, range 5): 80% M.Atk that **ignores Defense** on everyone in a 5-tile cross (allies included, never the caster), x1.5 against Evil (unit tag; Skeletons, Wraiths and Demons). **Revelation** (2 AP, 60 mana, 4-turn cooldown): every enemy within 15 tiles is Revealed until the end of its next turn: seen through fog of war, and its Stealth removed (it can't stealth again meanwhile). Revealed can't be resisted.
  - **Explosion** (Burn's 3rd stack) leaves **Burning Ground** under its target for 2 turns (50% M.Atk of whoever caused it and a Burn stack per hit, like Firestorm). Elemental ground (fire, ice, Rain) is one per tile: a new one replaces the old on those tiles.
  - **Arcane Weapon** is a **toggle** (free action): switching it on costs 10 mana, and keeping it on costs nothing. While it's on, every weapon attack (basic attacks, Overwatch, opportunity attacks, Fighting Spirit and Tooth for Tooth counters, and Weapon skills such as Double Strike, Execute, Circle Swing, Charge, Blitz, Flicker Strike, Backstab, Life-Risking Strike and Shield Slam) deals an extra 50% M.Atk Magical hit each time it hits, for **10 mana per hit**: Double Strike pays twice, Circle Swing once per target it hits. The extra hit scales with the swing's **damage modifier**, its P.Atk ratio against a 100% Basic Attack: Direct Shot adds 40% M.Atk (80%), Double Strike's second swing 25%, Quick Attack 40%, Power Strike 75% (and 50% on the unit behind), Charge and Flicker Strike 30%, Blitz 50% per strike, Backstab 75%, Life-Risking Strike 125%, a counter at 50% 25%. Fire Weapon and Ice Weapon scale their 20% the same way, and below 100% the modifier is also the chance (before Resist) to apply their Burn / Chilled (at 100% and above it always tries). Mana never goes below 0: a hit you can't pay for gets no extra damage, and Arcane Weapon switches off. Using it again switches it off for free. The skill bar shows it as **ON**, and damage previews include the extra hit.
- **Warrior**: Vanguard (Charge, Engage Lv 3, Tough It Out Lv 3, Blitz Lv 5), Infighter (Kick, Pocket Sand Lv 2, Sucker Punch Lv 4, Brutal Strike Lv 6), Assassin (Shadow Step, Stealth, Backstab Lv 2, Flicker Strike Lv 3, Life-Risking Strike Lv 5), Weapon Master (Double Strike, Execute Lv 3, Power Strike Lv 4, In the Zone Lv 6). Circle Swing moved to the 2-handed weapons.
  - **Engage** (1 AP, 20 mana, 2-turn cooldown, Lv 3): engages an adjacent enemy without attacking. If that enemy is engaged with someone else, Engage steals it: the old engagement ends (no opportunity attack) and the enemy is engaged with you. **Stealth** (ends turn, 30 mana, 4-turn cooldown): Stealthed until the start of your turn after next (or until you attack). **Pocket Sand** is a free action (0 AP); **Kick** costs 15 mana; **In the Zone** has a 3-turn cooldown.
  - **Tough It Out** (ends turn, 40 mana, 3-turn cooldown): a shield of 10% max Health and immunity to debuffs from others until your next turn (Unyielding). **Blitz** (ends turn, 50 mana, 3-turn cooldown, range 3): dash next to an enemy and strike for 100% P.Atk, break away for free, then dash at a second enemy within 3 tiles of where you landed and strike again (you pick it; none in reach = no second strike). Both strikes engage; both dashes run like Charge (overwatch can catch them). **Fighting Spirit** (passive): every time you become engaged, whoever started it, you hit the enemy with a free basic attack at 50%.
  - **Sucker Punch** (1 AP, 40 mana, 3-turn cooldown, range 1.5): A Sudden and Deliberate Strike for 80% P.Atk that engages and Staggers: the enemy loses 1 AP at the start of its next turn, the movement AP first (Resist can shrug it off). **Tooth for Tooth** (passive): when the enemy you were already engaged with attacks you, you hit back with a free basic attack at 50%. Counter attacks never set off another counter.
  - **Backstab** (ends turn, 20 mana, 1-turn cooldown): 150% P.Atk with +25% P.Pen, only on an enemy engaged with someone else, from one of the 3 tiles behind it (the side away from its opponent). **Scout** (passive): Stealthed from the start of every battle until the first attack. **Flicker Strike**: 1 AP, 60% P.Atk, no engaging; after picking the target you click which free tile next to it to appear on (no pick when only one is free; the AI takes the closest). **Life-Risking Strike**: +25% P.Pen.
  - **Power Strike** (Weapon; ends turn, 50 mana, 3-turn cooldown): the Basic Attack at 150% on the target and 100% on whoever stands right behind it (allies too: the game asks first), enchantments included on both. **In the Zone** (ends turn, 40 mana, 3-turn cooldown): on your next turn, two basic attacks cost no AP and ignore their cooldown (the usual one still ends the turn).

Status effects: **Burn** and **Chilled** (from ice skills) don't last a set number of turns: skills apply **stacks**, and the unit loses one stack each turn. Stacks are turns, not strength: 2 stacks affect the unit exactly as much as 1, for one more turn, and the unit panel shows them as "Burn (2)". **Burn** deals 5% of max Health at the end of the burning unit's turn (reduced by Defense and absorbed by shields, like a hit), then drops a stack, so the unit (and its team, e.g. with Cleanse) gets to act first; it holds up to 2 stacks, and a 3rd stack **Explodes**: Burn is removed and the unit takes 15% of its max Health at once (also reduced by Defense and shields). **Chilled** is −25% Movement and drops a stack at the end of each turn; up to 2 stacks, and a 3rd Freezes the unit for one turn (it can't move and loses its movement AP; Frozen wears off at the end of that turn, so if it happens mid-walk, it's that same turn). Chilled and Frozen count down before end-of-turn zone hits, so Chilled stacks picked up by ending a turn in a Blizzard last into the next turn. **Slow** (Web, Sticky Spit) is also −25% Movement, for 1 turn; it has no stacks, never Freezes and has nothing to do with Chilled (being slowed again just renews it). Percentage stat changes multiply, so Slow and Chilled together leave 56% Movement. Poison is different: its stacks do add damage. Statuses only exist during a battle, so saves aren't affected. Also Corrode, Frenzy, **Blinded** (Pocket Sand: −30% P.Atk and M.Atk), **Exposed** (Life-Risking Strike: no Defense until your next turn) and **Stealthed** (Shadow Step, Scout: enemies can't target you directly or trigger overwatch on you; area attacks still hit, and attacking ends it). Enemies don't account for Stealthed units when they plan a path: they may walk into one, which stops them in front of it and breaks its Stealth. Knockbacks and pushes break Stealth too.

### Tags

Every skill has tags that explain how it behaves. These five change the rules:

- **Movement**: range in tiles = rangeScale × Movement ÷ 4 (the grass cost), rounded down. Charge uses 100% (4 tiles at Movement 16), and Slow or Chilled (−25% Movement) shortens it. Arcane Shift has a fixed range of 2.
- **Weapon**: a weapon attack: enchantments (Arcane / Fire / Ice Weapon) add their effect on each hit, scaled by its P.Atk ratio. Weapon skills that swing the basic attack (Double Strike, Execute, Power Strike, Quick Attack, Circle Swing) and Overwatch use your weapon's basic-attack range and line rules (Execute with a Longbow reaches 6 tiles); Weapon strikes with their own hits (Charge, Blitz, Flicker Strike, Backstab, Life-Risking Strike, Shield Slam) keep their own range (`usesWeaponReach` in `content.ts`). Double Strike hits with the basic attack twice (the second hit at 50% damage). Execute hits with the basic attack once, multiplied by the target's missing Health: x1 at full Health, growing smoothly to x2 at 25% Health or less (from its Health before the hit; Arcane Weapon's extra hit isn't multiplied). So it follows the weapon: an Indirect bow Executes for 60% P.Atk, up to 120%. Circle Swing hits every unit within the weapon's range with it, allies included (Circle Swing (Spear): range − 0.5, 125%). Quick Attack hits with it once at 80% damage. Unusable while the weapon is disabled (nothing disables weapons yet).
- **Engage**: see below. Shield Slam, Bow Strike (bow in Melee mode), Engage, Kick, Charge, Blitz, Sucker Punch, Life-Risking Strike. The Basic Attack engages only an adjacent target.
- **Disengage**: usable while engaged, on anyone, and it ends your engagement with no free attack for your opponent. Arcane Shift, Shadow Step.
- **Free Action**: costs 0 AP (Kick, Pocket Sand). Usable any time until the unit's turn ends, so after a move or a 1/2-AP skill, but not after a turn-ending one. The turn doesn't end automatically while a unit still has a free action with a target in reach; press **End Turn** when done.

Descriptive tags: Melee, Physical, Magical, Projectile, Indirect, Area, Knockback, Reaction, Teleport, Stealth, Debuff, Support, Passive.

### Enemies

Each enemy type has a fixed level range and its own stats and skills (`src/data/enemies.json`). A quest picks one **main foe** whose range contains the quest's level; other fitting types that fight the same way can join it (wolves with spiders, bandits with sellswords, skeletons with wraiths). Its name sets the quest's title.

| Type | Levels | Fights as | Skills |
|---|---|---|---|
| Giant Rat | 1–3 | Beast | Gnaw. Fast and weak; comes in packs. |
| Green Slime | 2–4 | Beast | Slam (Engage); Sticky Spit at level 3 (ranged Slow and Corrode). |
| Grey Wolf | 2–6 | Beast | Bite (Engage), Pounce (leaps in); Howl at level 4 (Frenzy for nearby allies). |
| Goblin | 3–5 | Tribal | Spearmen, archers (Shortbow) and shamans (Fireball) with Goblin-Made gear, and War Cry. Small and many. |
| Bandit | 3–8 | Human | Thugs (Sword and Shield, Shield Slam), lancers, archers (Shortbow, Execute), hexers (Staff, Fireball) and cutthroats (Dagger and Hand Bow: they ready the crossbow when the shot beats a dagger strike; a tie stays in melee), mostly in Leather; basic attack only otherwise; Kick at level 5. |
| Giant Spider | 4–9 | Beast | Poison Bite (Engage, Poison: 3% max HP per stack each turn), Web (ranged Slow). |
| Skeleton | 5–11 | Evil | Warriors, spearmen and archers (Longbow) with Rusted gear; basic attacks only. |
| Orc | 7–13 | Tribal | Warriors (Sword and Shield) and brutes (Greatsword) with Orc-Made gear and Cleave (hits everyone adjacent); War Cry at level 9. |
| Sellsword | 8–14 | Human | Full weapon kits in Mail or Leather plus Kick, Charge, Execute, or Fireball and Heal (Hedge Mages); duelists with Twin Daggers. |
| Cave Bear | 9–14 | Beast | Maul (Engage), Rend (heavy hit); Roar at level 12 (Blinds nearby enemies). |
| Wraith | 10–16 | Evil | Spectral Touch (magic, Engage), Chill Touch (also a stack of Chilled; 2-turn cooldown), Wail (hurts and Blinds everyone nearby). |
| Troll | 13–20 | Tribal | Club (Engage), Smash (knockback), Regenerate (heals itself). Huge and tough: the longest fights in the game. |
| Renegade | 14–25 | Human | Knights (Mace and Shield, Plate), champions (Greatsword, Plate), lancers, rangers and sorcerers (Crystal) with Double Strike, Freeze, Heal... |
| Wyvern | 15–25 | Beast | Bite (Engage), Dive (swoops in), Tail Sting (Poison x2). Very fast. |
| Demon | 16–25 | Evil | Claw (Engage), Hellfire (ranged, 2 stacks of Burn), Infernal Leap. |

**Enemy AI** has four temperaments (`ai` in `enemies.json`):

- **Beast**: acts alone. It only ever goes for the **nearest** target (never the weakest), barely weighs danger, and **flees** once below 40% health.
- **Tribal**: fights as a group. Members keep a **loose formation** (no more than 3 tiles from the next one, without bunching up), so a fighter that's out ahead waits for the others, and they pile onto targets their friends are already on. Once **only a third of the group is left** (and they aren't outnumbering the party; `TRIBE_BREAK_SHARE` in `src/game/ai.ts`) or the survivors are badly hurt, **the whole group runs**, even the unhurt.
- **Human**: fights tactically: cover, danger, picking off the weak, falling back to regroup with healthy allies. It **flees** when badly hurt (below 35%) or hurt and in reach of a killing blow, but only once its side is losing or it's on its own: while it has allies standing and its side's strength (total HP × total attack) is at least half of yours, it **holds firm** and falls back to its friends instead. If it can't reach the edge this turn and every tile it could get to is in reach of enough damage to kill it, it **surrenders**. Surrendered enemies are taken **prisoner** if you win (only humans can be): register them at the city gate for a bounty or as slaves.
- **Evil** (spirits and demons): no self-preservation. It **never flees or disengages**, ignores danger and barely cares about hitting its own side, and goes for **kills**: hurt targets are worth more to it, finishing one off most of all.

Fleeing enemies run for a map edge and escape once they reach it: the safest edge they can reach this turn, otherwise the way out away from the party (edges near the party, and paths right past it, count as longer), not simply the nearest edge. An engaged enemy only breaks away (and takes the opportunity attack) if the turn it would then play ends out of its opponent's reach: not while Frozen, not when every tile it could reach is still next to its opponent, and not when it would rather stay and fight from where it stands anyway. Ranged enemies (bows and spears) step back before they shoot rather than end their turn next to a foe that could engage them. Buffs such as Howl and War Cry are weighed by the extra damage they let allies deal (or save them from) on the turns they actually last, counting only allies with a foe in reach, so an enemy only stops attacking to rouse its pack when the pack is about to fight. **Overwatch**: humans and tribals see it coming. They walk around a watched arc when there's a way within their Movement, otherwise they count the shot it would draw like any other certain damage, and they only charge through one (Charge) if the strike is worth more than the shot. Beasts and evil ignore overwatch: they walk and leap (Pounce, Dive, Infernal Leap) straight through it. Healthy beasts, tribals and humans take small risks freely, and danger they can't avoid anyway doesn't hold them back; wounded humans and tribals may hold back from walking into a deadly spot, but never for more than two turns in a row.

Encounter size comes from the quest, never from your party: its group size in threat points, 75–133% of its main type's usual group (`group` in `enemies.json`). Each enemy uses its type's threat: rats 0.5, goblins 0.6, bandits 1.3, demons 2... so a group of 4 is 8 rats or 4 bandits (humans come fewer but tougher) (at most 24 enemies on the field). A lone adventurer meets as many enemies as a full lineup. Quick Battle uses a quarter of the usual quest of the rank its level falls in per 1x on its Enemies slider. Past level 25, the toughest types keep coming at level 25 and the group grows 25% per level. Hover an enemy in battle to see its skills. **Click an enemy** to see its reach on its next turn: the tiles it can move to (orange) and, around them, every tile its longest-ranged attack that will be off cooldown can hit (red). Click it again, or anywhere else, to hide it.

### Engagement

Hitting a unit with an **Engage** skill (or the **Basic Attack** on an adjacent target, diagonals included) locks you both together, unless the target is already engaged with someone else (the Engage skill itself steals such an engagement). While engaged:
- You can't move, you can only attack your opponent, and you can only heal or cleanse yourself.
  - Attacks are fine as long as they hit your opponent: aimed at them (diagonals included), Circle Swing (even if it also catches others), and Charge on the opponent itself (no dash, just the strike).
- **Disengage** (button in the battle sidebar) breaks free, but your opponent gets a free basic attack on you (an opportunity attack). You can then move and act normally.
- **Disengage** skills (Arcane Shift, Shadow Step) slip out of an engagement with no opportunity attack. **Arcane Pulse** isn't one: an engaged caster can only Pulse its own opponent, and pushing it away breaks the engagement and gives the caster the free hit. Other teleports and moves need you to disengage first.
- Engagement also ends if either unit falls, or if either one is successfully pushed by a knockback (Circle Swing, Arcane Pulse), even if they still end up next to each other. The pushed unit takes a free basic attack from its old opponent, just like disengaging. A push that's blocked doesn't break it.

Cleric skills (Heal, Cleanse, Protection, Barrier) work only on your own side, yourself included: they can't be aimed at enemies. Single-target skills (target `unit`: Heal, Fireball, Charge...) must be aimed at a unit, never an empty tile or a Stealthed enemy. An attack aimed straight at an ally hits them normally (a reach attack passes allies it isn't aimed at). In battle, the game asks for confirmation before you attack an ally, or aim a line or area attack where it will hit nothing. The battle log keeps the whole fight: scroll it with the mouse wheel or the bar on its right.

### Lines, cooldowns, and prepared systems

- *Line of sight* (no rock in between): Direct Shot (bow in Direct mode), Magic Bolt, Arcane Bolt, Arcane Pulse, Fireball, Iceblast, Sonic Boom, and Overwatch with a weapon that needs it (Bow).
- *Line of fire* (no rock **or unit** in between): no skill uses it right now; set `"los": "fire"` on a skill to use it.
- No line needed: melee skills and the Basic Attack (a Staff or Spear reaches 2 tiles over anyone), Indirect Shot (bow in Indirect mode), Ignite, Freeze, Heal, Cleanse, Arcane Shift, Draft, Smite, Rain (but every target must still be in sight: see fog of war).
- **Ranges** use Euclidean distance. Ranges of 2 or more round the distance to the nearest tile, so range 2 also reaches 2-over-1-up and shapes are rounder. Ranges 1 and 1.5 stay exact: 1 is the 4 neighbours, 1.5 adds the diagonals. Set `rangeRounding.fromRange` in `stats.json` to change the cut-off.
- Skill tooltips and the Skills page show a **tile diagram** of what each skill covers, with you in gold, rather than describing range in words.
- Manage Party has three buttons for the selected member: **Customize** (name, look, a big preview, stats and talent), **Equipment** (gear and the stash) and **Skills** (the weapon's skills and the basic abilities, the skill trees and the Body tab, and a details panel for the skill you hover; it shows the points left to spend). Creating a character (new game, Quick Battle) shows Customize and Skills as two tabs, and Customize also has the Crude starting weapon and armor (Leather, Mail or Plate).
- Cooldowns count from the turn a skill is used: cooldown 1 means not again that turn but ready next turn; cooldown 2 skips your next turn. Every skill has a cooldown of at least 1.
- **Vision and fog of war** (`vision` in `stats.json`, on): every unit has Vision 6. A side sees the tiles within its units' Vision that they have line of sight to (rocks block it); the rest is darkened on the map, and enemies there are hidden. You can't aim at a unit you can't see (area attacks and zones still hit it), overwatch only fires on units its side can see, and walking into an unseen enemy stops you in front of it. The enemy AI plays by the same rules: it only targets what its side can see and heads for where it last saw the party (`Battle.lastSeen`, starting with where the party was deployed). So the party can't simply vanish, at the start of each enemy turn the AI also learns where the party's units stood when the party's last turn began: a rough, one-turn-old position (never for Stealthed units). This only goes one way: the player gets no information about enemies it can't see. Set `vision.enabled` to false to see the whole map.

### Art

Adventurers have a **custom look**: sex (male or female), skin (pale, light, fair, olive, light brown, brown), one of 4 faces per sex, a hairstyle (men: crew cut, bowl cut, permed, tied; women: bob cut, ponytail, crown braid, down with bangs, braided, bun) and a hair colour. Their outfit is their armor (Leather, Mail or Plate, each showing their chosen colour), or without armor, a tunic (a robe with a Staff or Crystal). Looks are drawn in the browser on first use by `src/art/unitArt.js`, so every combination stays sharp without hundreds of files.

They're drawn in a storybook style (no outlines, simple dot eyes, muted watercolour colours, light paper texture, about 5 heads tall). Humanoid enemies use 8 body models (`m1`–`f4`, available to human enemy types), 4 bandit models (`b1`–`b4`) and 6 other humanoid foes (goblins `g1`/`g2` with pointy ears, orcs `o1`/`o2` with tusks, skeletons `s1`/`s2` with empty glowing sockets). Every person is drawn at runtime, for their look or body model, weapon (each has its own pose: `ART_WEAPONS`) and armor (bandits keep their ragged leather for Leather; without armor, enemies keep their model's own clothes). Monsters are `public/art/monsters/<kind>.svg` (rat, slime, wolf, spider, bear, troll, wraith, wyvern, demon) on a wider 96×80 canvas, coloured from `art.color` in `enemies.json`; enemy types choose their body models with `art.models`. They're generated by `node tools/generate-art.mjs` from the shared drawing code in `src/art/unitArt.js`: edit the colours there and re-run it, or replace the SVGs with your own art (96×80, feet at y = 76).

## Save files

Saves are **pretty-printed JSON**. You can save to 3 browser slots, or Export a `.json` file and Import it later. Hand edits are validated, with errors that name the exact field (e.g. `party[0].appearance.look.hair must be one of: bobCut, ponytail, ...`). **Saves only load in the same major version of the game**: a save records the version that wrote it (`version.json`), and 0.3.x saves load in any 0.3 game but not in 0.2 or 0.4 (while the major number is 0, the minor counts as the major; from 1.0, 1.x and 2.x won't share saves). Nothing is converted from an earlier major version: start a new game. Within one, a save still loads after game data changes: unknown skills leave empty skill-bar slots, and skills or Body points over a changed limit are refunded.

A save holds the whole city: the day, gold, renown and rank, your party with each member's contract, the lineup, the accepted quest, the guild (rival parties and their members, free adventurers in the hall, the quest board, news), Smithy orders, the slave market, food choices and any prisoners waiting at the gate. A party member looks like this:

```json
{
  "id": "c_3268ddub",
  "name": "Brienne",
  "level": 2,
  "xp": 75,
  "weapon": { "type": "staff", "quality": "common" },
  "armor": { "type": "leather", "quality": "crude" },
  "skillIds": ["fireball", "heal"],
  "appearance": {
    "color": "#3d7be0",
    "look": { "sex": "female", "skin": "fair", "face": 2, "hair": "crownBraid", "hairColor": "auburn" }
  },
  "talents": { "health": "B", "mana": "C", "pAtk": "D", "mAtk": "A", "defense": "C", "resist": "B" },
  "wealth": 140,
  "relationship": 22,
  "contract": {
    "type": "contract",
    "basePay": 60,
    "lootPct": 5,
    "termWeeks": 4,
    "startDay": 3,
    "endDay": 31,
    "greed": 1.05
  }
}
```

The main character also has `"traits": ["protagonist"]`.

## Development

```bash
npm install
npm run dev      # local dev server with hot reload
npm test         # rules, save-file and AI tests (Vitest)
npm run build    # type-check + production build into dist/
```

**Version** (shown on the main menu): `version.json` holds `major.minor.patch.build` (now 0.2.1.0). Each build adds the number of commits since `version.json` last changed to the build digit, so the next commits build as 0.2.1.1, 0.2.1.2 and so on; rebuilding the same commit gives the same version (`vite.config.ts`). Change `version.json` by hand for a new release (e.g. 0.2.2.0) and the count starts again. `package.json` keeps the first three parts, since npm only accepts three.

## Project layout

```
src/
  data/       stats.json, skills.json, equipment.json, enemies.json, guild.json (editable game data) + loaders/validation
public/art/   monster SVGs (tools/generate-art.mjs regenerates them), stat icons, the city map
  art/        unitArt.js: draws units as SVG (used by the game for every person, and by tools/generate-art.mjs for monsters)
  game/       pure game logic, no Phaser: character stats, battle rules, AI, map generation, save/load,
              Arch City (city.ts), the guild simulation (guild.ts), contracts (contracts.ts), random people (people.ts)
  scenes/     Phaser scenes: MainMenu, SaveLoad, CharacterCreator, City, Guild, Negotiate, Market, Inn, Church, Estate, Party, Equipment, Smithy, Marketplace, DemoCamp, Battle
  ui/         small UI helpers (buttons, panels, tokens, dialogs)
tests/        Vitest tests for the game logic and the city simulation
```

The rules in `src/game/` don't depend on Phaser. That keeps them easy to test, and the AI and balance can be simulated quickly.

## Publishing on GitHub Pages

`.github/workflows/deploy.yml` tests, builds and deploys the game on every push to `main`.
One-time setup: open the repo on GitHub, go to **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.
The game will then be live at `https://<your-username>.github.io/<repo-name>/`.
