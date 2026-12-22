# World Rework: Roads, Paths into the Wild and Where Groups Live (Plan)

Status: **in the game**: the map, roads that follow the drawn roads, paths into the wild from the nearest road,
travel speeds, and the groups' location weights (`locations` in `src/data/enemies.json`). Travel now costs supplies
and the settlements have a market and an inn (see the README, Regional travel). The sections marked *generated* were
written from the plan's draft roster and no longer follow changes.

## The Map

- **New art.** `public/art/region/region.webp` is the new map, cropped at the foot of the Southern Range (1254×1040);
  the barren land beyond the mountains is gone. The map panel shows all of it but a sliver of the far west and east.
- **Settlements.** Arch City; Crowhaven up the coast, Kestrel on the river and Arlenn in the western hills (the three
  small towns, already named); Crossroad, the fortress at the pass.
- **Roads** join them, traced from the ones painted on the map: the Coast Road north to Crowhaven, the North Road to
  Kestrel, the Assembly Road west to the Hill Road just below Kestrel, the Hill Road from Kestrel to Arlenn and on west,
  the Forest Road south-west of Arlenn, the Arlenn road east to the South Road, the South Road to Crossroad, the Pass
  Road over the Southern Range, the West and Moor Tracks either side of Crossroad, and the Cliff Road south of the
  harbour, which runs on down the coast past the end of the Moor Track to Merrow. Sea lanes run to the Holm and the
  Black Holms as before.
- **Shortcuts** (added later: `TRACKS` in `src/data/region.ts`): tracks across country between neighbouring places the
  roads only join the long way round, as slow and as risky as a path.
- **No quest site is on a road** (changed since the first version of this plan): each one on land is at the end of a
  path from the nearest road. Roads have their own encounters, a few common enemies about a skull weaker than the
  regions around them; the path to a site has the site's groups (see the README, Regional travel).
- **Paths into the wild** leave the roads for the forests, hills, mountains, ruins and coast (dashed on the map). They
  are rough going: half as fast as a road, 13 map pixels an hour against 26 (32 and 48 until travel was
  slowed down).
- **Travel speed.** The new art is drawn at a larger scale (the city is twice as wide), so the party covers more map
  pixels an hour than before (12). Quest trips (there and back): 0 days in the city, 1 to 7 days outside it (1 to
  4 until travel was slowed down). The near country (farms, the coast, the near roads) takes 1 to 3 days, the March, the
  ruins and the forests 4 to 5, the mountains and the far western hills 6 to 7.
- **Every quest site has a habitat**, the kind of country it is: moor, farmland, forest, hills, mountains, ruin, coast,
  island, graveyard or city.

## Locations (Generated)

Each location's groups with their weights: a quest there picks among the groups that fit its skulls by these weights.
*Days* is the length of a quest there (as the quest board counts it), *Reached By* the last stretch of the way.
*Skulls* spans the common mixes of its groups; *Ranks* are those whose days and skulls it fits. Elite groups (led by a
human above the Bandit Chief) count at a twentieth of their weight outside Bounty Hunts.

<!-- bestiary:locations -->
| Location | Habitat | Days | Reached By | Skulls | Ranks | Groups (Weight) |
|---|---|---|---|---|---|---|
| The Arch City Slums | City | In the City | Streets | under 0.5–5.9 | D | Street Thugs 5, Cult Cell 3, Feral Dogs 2, Rat Nest 1, Cult Summoning 1, Imp Swarm 1, Assassins 1 (elite) |
| The Arch City Sewers | City | In the City | Streets | under 0.5–4.8 | D | Rat Nest 5, Slime Pit 4, Cult Cell 2, Ghoul Pack 1 |
| Millbrook | Farmland | 1 | Road | under 0.5–5.6 | D, C | Feral Dogs 3, Goblin Raiders 3, Rat Nest 2, Wild Boars 2, Bandit Gang 2, Wolf Pack 1, Street Thugs 1, Restless Dead 1 |
| The North Toll | Road | 1 | Road | under 0.5–5.6 | D, C | Bandit Gang 4, Street Thugs 2, Feral Dogs 2, Deserters 2, Wolf Pack 1, Poachers 1, Goblin Raiders 1, Assassins 1 (elite), Free Company 1 (elite) |
| Thornfield | Farmland | 1 | Road | under 0.5–6.1 | D, C | Goblin Raiders 3, Wild Boars 3, Feral Dogs 2, Bandit Gang 2, Wolf Pack 2, Gnoll Pack 1, Worg Pack 1, Restless Dead 1 |
| The Saltings | Coast | 1 | Path | under 0.5–7.2 | D, C | Giant Crabs 4, Lizardfolk Hunters 2, Harpy Flock 2, Slime Pit 1, Corsairs 1, Feral Dogs 1 |
| Cutter's Cove | Coast | 1 | Road | 1.3–7.2 | D, C | Corsairs 4, Giant Crabs 3, Harpy Flock 2, Lizardfolk Hunters 1, Bandit Gang 1, Cult Cell 1 |
| Willow Ford | Road | 1 | Road | under 0.5–9.1 | D, C | Bandit Gang 3, Lizardfolk Hunters 2, Wolf Pack 2, Goblin Raiders 2, Trolls 1, Wild Boars 1, Deserters 1, Poachers 1 |
| The Holm | Island | 1 | Sea | under 0.5–5.7 | D, C | Restless Dead 3, Ghoul Pack 3, Haunting 3, Rat Nest 2, Banshee 1, Giant Crabs 1, Cult Cell 1, Necromancer's Coven 1 (elite) |
| Fallow Cross | Road | 2 | Road | 2.2–6.4 | D, C, B | Bandit Gang 3, Gnoll Pack 3, Deserters 2, Hobgoblin Patrol 2, Hellhounds 1, Worg Pack 1, Orc Raiders 1, Manticore 1, Bandit Camp 1, Free Company 1 (elite), Renegade Knights 1 (elite) |
| Tower Seven | Ruin | 2 | Path | under 0.5–11.5 | D, C, B, A | Bandit Camp 3, Gargoyle Roost 2, Skeleton Patrol 2, Gnoll Pack 2, Haunting 1, Hobgoblin Patrol 1, Basilisk 1, Imp Swarm 1, Hellhounds 1, Demonic Incursion 1, Manticore 1 |
| Lantern Hill | Road | 2 | Road | under 0.5–6.2 | D, C, B | Bandit Gang 3, Wolf Pack 2, Goblin Raiders 2, Mountain Lion 1, Poachers 1, Deserters 1, Worg Pack 1, Ogres 1 |
| Hollow Creek | Forest | 2 | Path | under 0.5–6.0 | D, C, B | Wolf Pack 3, Wild Boars 2, Brown Bear 2, Spider Nest 2, Poachers 2, Goblin Raiders 2, Bugbear Ambush 1, Witch Coven 1, Werewolves 1, Lizardfolk Hunters 1, Owlbear 1 |
| Merrow | Ruin | 2 | Path | 1.3–8.5 | D, C, B, A | Corsairs 2, Giant Crabs 2, Haunting 2, Banshee 2, Ghoul Pack 2, Vampire Spawn 2, Vampire's Court 1, Hydra 1, Harpy Flock 1, Necromancer's Coven 1 (elite) |
| Saint Avel's Chapel | Graveyard | 2 | Road | under 0.5–13.8 | D, C, B, A | Restless Dead 3, Risen Graveyard 3, Ghoul Pack 2, Cult Cell 2, Cult Summoning 2, Necromancer's Coven 2 (elite), Imp Swarm 1, Witch Coven 1, Haunting 1, Bandit Gang 1, Demonic Incursion 1, Pit Fiend 0.5 |
| The High Pass | Mountains | 2 | Road | 2.5–12.0 | D, C, B, A | Orc Raiders 3, Orc Warband 2, Trolls 2, Ogres 2, Orc Horde 1, Wyverns 1, Griffon Eyrie 1, Cave Bear 1, Dire Wolf Pack 1, Hill Giant 1, Giant War Band 1, Deserters 1, Free Company 1 (elite) |
| The Waystone | Road | 2 | Road | 2.0–9.1 | D, C, B, A | Bandit Gang 3, Wolf Pack 2, Worg Pack 2, Goblin Warband 2, Ogres 1, Hobgoblin Patrol 1, Werewolves 1, Bandit Camp 1, Trolls 1, Deserters 1 |
| The Bone Fields | Graveyard | 3 | Road | under 0.5–14.6 | C, B, A, S | Skeleton Patrol 3, Risen Graveyard 3, Restless Dead 2, Barrow 2, Death Knights 2, Death Host 2, Lich's Domain 1, Haunting 1, Ghoul Pack 1, Necromancer's Coven 1 (elite) |
| Greymoor Keep | Ruin | 3 | Road | 2.1–14.6 | C, B, A, S | Bandit Camp 2, Vampire Spawn 2, Vampire's Court 2, Gargoyle Roost 2, Renegade Knights 2 (elite), Golem Guardians 1, Minotaur 1, Haunting 1, Hobgoblin Legion 1, Death Knights 1, Lich's Domain 1, Pit Fiend 1, Champion and Retinue 1 (elite), Free Company 1 (elite) |
| Gallow's Gap | Hills | 3 | Road | 2.2–9.9 | C, B, A, S | Bandit Camp 3, Goblin Warband 3, Bandit Gang 2, Worg Pack 2, Ogre and Goblin Slaves 2, Ogres 2, Orc Raiders 2, Orc Warband 2, Hobgoblin Legion 1, Renegade Knights 1 (elite) |
| Highcairn | Mountains | 3 | Path | 1.3–12.0 | C, B, A, S | Barrow 3, Cave Bear 2, Griffon Eyrie 2, Trolls 2, Hill Giant 2, Mountain Lion 2, Giant War Band 1, Kobold Warren 1, Dire Wolf Pack 1, Young Dragon 1 |
| Raven Hollow | Forest | 3 | Road | 1.5–9.1 | C, B, A | Werewolves 3, Dire Wolf Pack 2, Wolf Pack 2, Owlbear 2, Brown Bear 2, Brood Nest 2, Spider Nest 2, Bugbear Ambush 2, Witch Coven 2, Trolls 2, Goblin Warband 1, Poachers 1 |
| The Old Watch | Ruin | 3 | Path | under 0.5–11.2 | C, B, A, S | Hobgoblin Legion 3, Hobgoblin Patrol 2, Goblin Warband 2, Bandit Camp 2, Orc Warband 1, Gargoyle Roost 1, Skeleton Patrol 1, Death Knights 1, Minotaur 1, Worg Pack 1, Haunting 1, Free Company 1 (elite) |
| The Black Holms | Island | 3 | Sea | 1.3–7.2 | C, B | Corsairs 5, Harpy Flock 2, Giant Crabs 2, Hydra 1, Assassins 1 (elite) |
| Eagle Crag | Mountains | 4 | Path | 1.3–12.0 | A, S | Wyverns 3, Griffon Eyrie 3, Fire Drakes 2, Harpy Flock 1, Manticore 1, Trolls 1, Young Dragon 1, Giant War Band 1 |
| Ashford Mine | Hills | 4 | Path | under 0.5–10.2 | A, S | Kobold Warren 3, Cave Bear 2, Slime Pit 2, Brood Nest 2, Basilisk 2, Golem Guardians 2, Spider Nest 1, Trolls 1, Young Dragon 1 |
| Redstone Quarry | Hills | 4 | Path | 2.7–12.0 | A, S | Hill Giant 3, Giant War Band 3, Ogres 3, Ogre and Goblin Slaves 2, Trolls 1, Manticore 1, Orc Raiders 1 |
| The Dragon's Tooth | Mountains | 4 | Path | 1.3–14.6 | A, S | Young Dragon 3, Dragon's Lair 2, Wyverns 2, Fire Drakes 2, Ancient Dragon 1, Kobold Warren 1, Giant War Band 1 |
<!-- /bestiary:locations -->

## Posting a Quest

1. **Roll the skulls** in the rank's range, as today.
2. **Pick a location** among those whose trip fits the rank's days (D 0 to 4, C 1 to 5, B 2 to 6, A 3 to 7, S 4 or more)
   and that have a common group with a mix within a quarter skull of it, each alike. (A Bounty Hunt counts elite
   groups too.)
3. **Pick a group there** by the location's weights, among those that fit (an elite one at 0.05 of its weight, or 3
   in a Bounty Hunt), then one of its fitting mixes.

So danger lives where it would: the farms and near roads send dogs, goblins, boars and bandits; the forests wolves,
bears, spiders and worse; the ruins bandit camps, the dead and stranger things; the mountains and the far hills
trolls, giants, wyverns and dragons. The far country holds the strong groups because the board only sends strong
quests that far: a 4-day trip is for A and S ranks.

## Coverage by Rank (Generated)

For each rank and each half skull it posts: how many locations it can be sent to, how many common groups fit there,
how many quests at those skulls are an elite group's, and where.

<!-- bestiary:coverage -->
| Rank | Skulls | Locations | Groups | Elite Quests | Where |
|---|---|---|---|---|---|
| D | 0.5 | 12 | 7 | – | The Slums, The Sewers, Millbrook, The North Toll, Thornfield, The Saltings, Willow Ford, The Holm, Tower Seven, Lantern Hill, Hollow Creek, Saint Avel's Chapel |
| D | 1.0 | 12 | 7 | – | The Slums, The Sewers, Millbrook, The North Toll, Thornfield, The Saltings, Willow Ford, The Holm, Tower Seven, Lantern Hill, Hollow Creek, Saint Avel's Chapel |
| D | 1.5 | 14 | 15 | – | The Slums, The Sewers, Millbrook, The North Toll, Thornfield, The Saltings, Cutter's Cove, Willow Ford, The Holm, Tower Seven, Lantern Hill, Hollow Creek, Merrow, Saint Avel's Chapel |
| D | 2.0 | 16 | 19 | – | The Slums, The Sewers, Millbrook, The North Toll, Thornfield, The Saltings, Cutter's Cove, Willow Ford, The Holm, Fallow Cross, Tower Seven, Lantern Hill, Hollow Creek, Merrow, Saint Avel's Chapel, The Waystone |
| D | 2.5 | 17 | 32 | 1 in 2219 | The Slums, The Sewers, Millbrook, The North Toll, Thornfield, The Saltings, Cutter's Cove, Willow Ford, The Holm, Fallow Cross, Tower Seven, Lantern Hill, Hollow Creek, Merrow, Saint Avel's Chapel, The High Pass, The Waystone |
| D | 3.0 | 17 | 33 | – | The Slums, The Sewers, Millbrook, The North Toll, Thornfield, The Saltings, Cutter's Cove, Willow Ford, The Holm, Fallow Cross, Tower Seven, Lantern Hill, Hollow Creek, Merrow, Saint Avel's Chapel, The High Pass, The Waystone |
| C | 2.5 | 21 | 33 | 1 in 1298 | Millbrook, The North Toll, Thornfield, The Saltings, Cutter's Cove, Willow Ford, The Holm, Fallow Cross, Tower Seven, Lantern Hill, Hollow Creek, Merrow, Saint Avel's Chapel, The High Pass, The Waystone, The Bone Fields, Gallow's Gap, Highcairn, Raven Hollow, The Old Watch, The Black Holms |
| C | 3.0 | 22 | 35 | – | Millbrook, The North Toll, Thornfield, The Saltings, Cutter's Cove, Willow Ford, The Holm, Fallow Cross, Tower Seven, Lantern Hill, Hollow Creek, Merrow, Saint Avel's Chapel, The High Pass, The Waystone, The Bone Fields, Greymoor Keep, Gallow's Gap, Highcairn, Raven Hollow, The Old Watch, The Black Holms |
| C | 3.5 | 22 | 39 | 1 in 1057 | Millbrook, The North Toll, Thornfield, The Saltings, Cutter's Cove, Willow Ford, The Holm, Fallow Cross, Tower Seven, Lantern Hill, Hollow Creek, Merrow, Saint Avel's Chapel, The High Pass, The Waystone, The Bone Fields, Greymoor Keep, Gallow's Gap, Highcairn, Raven Hollow, The Old Watch, The Black Holms |
| C | 4.0 | 22 | 38 | 1 in 396 | Millbrook, The North Toll, Thornfield, The Saltings, Cutter's Cove, Willow Ford, The Holm, Fallow Cross, Tower Seven, Lantern Hill, Hollow Creek, Merrow, Saint Avel's Chapel, The High Pass, The Waystone, The Bone Fields, Greymoor Keep, Gallow's Gap, Highcairn, Raven Hollow, The Old Watch, The Black Holms |
| C | 4.5 | 22 | 26 | 1 in 299 | Millbrook, The North Toll, Thornfield, The Saltings, Cutter's Cove, Willow Ford, The Holm, Fallow Cross, Tower Seven, Lantern Hill, Hollow Creek, Merrow, Saint Avel's Chapel, The High Pass, The Waystone, The Bone Fields, Greymoor Keep, Gallow's Gap, Highcairn, Raven Hollow, The Old Watch, The Black Holms |
| C | 5.0 | 22 | 30 | 1 in 505 | Millbrook, The North Toll, Thornfield, The Saltings, Cutter's Cove, Willow Ford, The Holm, Fallow Cross, Tower Seven, Lantern Hill, Hollow Creek, Merrow, Saint Avel's Chapel, The High Pass, The Waystone, The Bone Fields, Greymoor Keep, Gallow's Gap, Highcairn, Raven Hollow, The Old Watch, The Black Holms |
| C | 5.5 | 22 | 27 | 1 in 213 | Millbrook, The North Toll, Thornfield, The Saltings, Cutter's Cove, Willow Ford, The Holm, Fallow Cross, Tower Seven, Lantern Hill, Hollow Creek, Merrow, Saint Avel's Chapel, The High Pass, The Waystone, The Bone Fields, Greymoor Keep, Gallow's Gap, Highcairn, Raven Hollow, The Old Watch, The Black Holms |
| B | 5.0 | 15 | 30 | 1 in 445 | Fallow Cross, Tower Seven, Lantern Hill, Hollow Creek, Merrow, Saint Avel's Chapel, The High Pass, The Waystone, The Bone Fields, Greymoor Keep, Gallow's Gap, Highcairn, Raven Hollow, The Old Watch, The Black Holms |
| B | 5.5 | 15 | 27 | 1 in 202 | Fallow Cross, Tower Seven, Lantern Hill, Hollow Creek, Merrow, Saint Avel's Chapel, The High Pass, The Waystone, The Bone Fields, Greymoor Keep, Gallow's Gap, Highcairn, Raven Hollow, The Old Watch, The Black Holms |
| B | 6.0 | 15 | 24 | 1 in 126 | Fallow Cross, Tower Seven, Lantern Hill, Hollow Creek, Merrow, Saint Avel's Chapel, The High Pass, The Waystone, The Bone Fields, Greymoor Keep, Gallow's Gap, Highcairn, Raven Hollow, The Old Watch, The Black Holms |
| B | 6.5 | 13 | 14 | 1 in 94 | Fallow Cross, Tower Seven, Merrow, Saint Avel's Chapel, The High Pass, The Waystone, The Bone Fields, Greymoor Keep, Gallow's Gap, Highcairn, Raven Hollow, The Old Watch, The Black Holms |
| B | 7.0 | 10 | 10 | 1 in 120 | Tower Seven, Merrow, Saint Avel's Chapel, The High Pass, The Bone Fields, Greymoor Keep, Gallow's Gap, Highcairn, The Old Watch, The Black Holms |
| B | 7.5 | 11 | 11 | 1 in 165 | Tower Seven, Merrow, Saint Avel's Chapel, The High Pass, The Waystone, The Bone Fields, Greymoor Keep, Gallow's Gap, Highcairn, Raven Hollow, The Old Watch |
| B | 8.0 | 9 | 9 | 1 in 113 | Tower Seven, Merrow, Saint Avel's Chapel, The High Pass, The Bone Fields, Greymoor Keep, Gallow's Gap, Highcairn, The Old Watch |
| A | 7.5 | 15 | 11 | 1 in 224 | Tower Seven, Merrow, Saint Avel's Chapel, The High Pass, The Waystone, The Bone Fields, Greymoor Keep, Gallow's Gap, Highcairn, Raven Hollow, The Old Watch, Eagle Crag, Ashford Mine, Redstone Quarry, The Dragon's Tooth |
| A | 8.0 | 13 | 9 | 1 in 163 | Tower Seven, Merrow, Saint Avel's Chapel, The High Pass, The Bone Fields, Greymoor Keep, Gallow's Gap, Highcairn, The Old Watch, Eagle Crag, Ashford Mine, Redstone Quarry, The Dragon's Tooth |
| A | 8.5 | 13 | 9 | 1 in 99 | Tower Seven, Merrow, Saint Avel's Chapel, The High Pass, The Bone Fields, Greymoor Keep, Gallow's Gap, Highcairn, The Old Watch, Eagle Crag, Ashford Mine, Redstone Quarry, The Dragon's Tooth |
| A | 9.0 | 14 | 9 | 1 in 82 | Tower Seven, Saint Avel's Chapel, The High Pass, The Waystone, The Bone Fields, Greymoor Keep, Gallow's Gap, Highcairn, Raven Hollow, The Old Watch, Eagle Crag, Ashford Mine, Redstone Quarry, The Dragon's Tooth |
| A | 9.5 | 12 | 9 | 1 in 198 | Tower Seven, Saint Avel's Chapel, The High Pass, The Bone Fields, Greymoor Keep, Gallow's Gap, Highcairn, The Old Watch, Eagle Crag, Ashford Mine, Redstone Quarry, The Dragon's Tooth |
| A | 10.0 | 12 | 8 | 1 in 167 | Tower Seven, Saint Avel's Chapel, The High Pass, The Bone Fields, Greymoor Keep, Gallow's Gap, Highcairn, The Old Watch, Eagle Crag, Ashford Mine, Redstone Quarry, The Dragon's Tooth |
| S | 9.5 | 9 | 7 | 1 in 149 | The Bone Fields, Greymoor Keep, Gallow's Gap, Highcairn, The Old Watch, Eagle Crag, Ashford Mine, Redstone Quarry, The Dragon's Tooth |
| S | 10.0 | 9 | 6 | 1 in 125 | The Bone Fields, Greymoor Keep, Gallow's Gap, Highcairn, The Old Watch, Eagle Crag, Ashford Mine, Redstone Quarry, The Dragon's Tooth |
| S | 10.5 | 6 | 5 | 1 in 86 | The Bone Fields, Greymoor Keep, Highcairn, Eagle Crag, Redstone Quarry, The Dragon's Tooth |
| S | 11.0 | 7 | 6 | – | The Bone Fields, Greymoor Keep, Highcairn, The Old Watch, Eagle Crag, Redstone Quarry, The Dragon's Tooth |
| S | 11.5 | 6 | 4 | – | The Bone Fields, Greymoor Keep, Highcairn, Eagle Crag, Redstone Quarry, The Dragon's Tooth |
| S | 12.0 | 6 | 5 | – | The Bone Fields, Greymoor Keep, Highcairn, Eagle Crag, Redstone Quarry, The Dragon's Tooth |
| S | 12.5 | 3 | 4 | – | The Bone Fields, Greymoor Keep, The Dragon's Tooth |
| S | 13.0 | 2 | 3 | – | The Bone Fields, Greymoor Keep |
| S | 13.5 | 3 | 3 | – | The Bone Fields, Greymoor Keep, The Dragon's Tooth |
| S | 14.0 | 3 | 3 | – | The Bone Fields, Greymoor Keep, The Dragon's Tooth |
<!-- /bestiary:coverage -->

## What Changes in the Game

- **Done here:** the map art, its places (new quest sites, some old ones moved or renamed into the new country, one
  dropped: Greywater Bridge, as Kestrel has the bridge), roads and paths, travel speeds, the map's drawing (paths
  dashed, exits at the map's edges). Saves with a party at a place no longer on the map come back at the city gate;
  quests at one go to the site their title names, or one as far away, as before.
- **With the enemy rework:** quests pick their location and group as above, from `locations` in the roster; quest
  sites stop using today's `foes` lists.

## Open Questions

Settled: 1 (the enemy rework placed every group by habitat) and 2 (paths stay at two thirds of road speed). 3 is
still open.

1. **Today's enemies on the new map.** Until the rework, today's enemy types are still posted at any site (the slums
   and sewers aside). Restrict them by habitat now (wolves to the forests, the dead to the graveyards), or wait for the
   rework?
2. **Path speed.** Paths into the wild are slower than roads (two thirds). Keep, or make them as quick as roads?
3. **The far west.** The western hills and the Old Watch are 3 to 4 days out, so they host high-rank groups (giants,
   the Hobgoblin Legion). Fine, or should something nearer the towns send low-rank quests there?
