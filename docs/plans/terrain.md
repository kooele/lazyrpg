# Terrain Update: Landscapes, Cover and High Ground

Status: built. How the rules read in the game is in the README (Terrain) and the Guide (Cover, High Ground, Undergrowth,
Rough Ground, Shallow Water, Landscapes, Hideouts).

## Goals

- **Where a battle is should show.** Every quest used to be fought on the same field: grass, a brook, clumps of forest and
  rock. A quest at the High Pass and one at Willow Ford looked and played the same.
- **Terrain should make sense at the scale of the map.** A person fills a tile, so a tile is about two paces across.
- **The picture should be one landscape,** not squares set side by side.

## What Didn't Make Sense, and What It Became

| Before | Why it was odd | Now |
|---|---|---|
| Forest tile: 6 Movement, 20% off projectiles | A unit stood where a whole wood was | **Trees** fill a tile and block the way and the view. **Undergrowth** can be stood in: 6 Movement, 15% off projectiles from any side (bushes hide a unit, they don't stop an arrow the way a wall does) |
| Barricade tile: 12 Movement, 30% / 15% off everything from every side | A unit stood *on* the fence, which then covered its back too | **Cover** stands on the line between two tiles and shelters whoever leans on it, from that side only |
| Cover counted against fire at your feet and Smite from above | A fence doesn't stop either | Only against what comes over it: shots in full, blows struck across it less |
| Indirect shots lost as much to a barricade as Direct ones | They arc | They drop behind cover (undergrowth still hides a unit from them) |
| Charges ran through rivers and over fences as if on a road | | Rough ground counts as 2 tiles, and cover and ledges are in the way |
| Burning units went on burning in a river | | Shallow water puts Burn out |
| Showmatch barricades and pillars on tiles | Fighters stood on the barricades | Barricades between tiles, facing each side's gate; stone pillars |

## The Numbers

- **Light cover −20% shots, −10% blows; heavy −35% and −15%.** The old barricade gave 30% and 15% from every side; one that
  only works from one can give a little more. Indirect Shot deals 60% where Direct Shot deals 80%, so against heavy cover
  (80% × 0.65 = 52%) lobbing it over is the better shot, against light cover (64%) it isn't.
- **Climbing over: 4 extra for light cover, 6 for heavy.** A fence on grass costs 8, as much as wading a brook; a wall 10.
  The old barricade cost 12 to stand on and 4 to leave.
- **High ground ±10% damage,** about one neighbour's worth of Spacing, so it's worth taking but not worth every sacrifice.
  Climbing up costs 8 on top of the tile (12 of the usual 16), so the slopes matter.
- **Crops 5 Movement and 10%, undergrowth 6 and 15%, mud and shallow water 8.** Slower ground hides better, but water and mud
  give nothing.

## Landscapes

15 of them, listed with what's there in the README. Each has a layout of its own (`LAYOUTS` in `src/game/maps.ts`) and a
list of what's strewn over it (`SCATTER`, `PROP_SCATTER`, `COVER_SCATTER`), which villages in that country share. A few rules
hold everywhere (checked in `tests/terrain.test.ts`):

- Every tile that can be stood on can be reached: small pockets are filled in, bigger ones opened up (`Draft.connect`), so no
  layout has to be thrown away.
- The 3 lines of tiles at both ends stay free of anything solid (not under the ground), so both sides have room.
- Hills always have a slope, and a river a bridge and fords.
- Cover against a rock, where nobody could lean on it, is taken away.

## The Picture

`src/art/terrainArt.ts` paints the map once per battle on a canvas:

1. **The ground, pixel by pixel.** Each landscape's materials (20 or so: forest floor, heath, scree...) run from dark to light
   by noise a few tiles across with finer noise in it. Between tiles of different materials the border is bent by noise
   and blended, with damp ground and a pale edge along water. So neighbours always blend, and no two tiles are alike.
2. **What lies on it:** grass that comes and goes over several tiles, flowers, leaves, furrows, ripples, tracks, stones, and
   flagstones and planks in courses that run on from tile to tile.
3. **Ledges and solid masses:** walls and cliffs are painted as one body, not a tile at a time.
4. **What stands on it,** from the back to the front.

It's all seeded by the map itself, so a battle looks the same however often it's drawn. Performance: `docs/performance.md`.

## The AI

- Distances are walked with what the ground, cover and ledges cost (`walkField` in `grid.ts`), leaving out steps a unit hasn't
  the Movement for.
- A tile's danger counts what cover, undergrowth or height takes off the attacks of foes that shoot. Melee fighters can come
  round, so they count in full.
- Everyone but beasts likes a sheltered tile a little when choosing where to attack from, and humans advance from cover to
  cover.

## Balance Check

Fought by the balance tools (AI on both sides), before and after:

- **Difficulty is where it was.** 500 posted quests at levels 3, 8, 13, 18 and 23, each fought once on the old maps and once at
  its own place: the party scores 57.0% before and 56.7% after (a difference of −0.3, ±1.4). By level and by quest type nothing
  moved by more than twice its margin of error. Battles last as long (18.3 and 17.9 rounds), and 12 instead of 9 were still
  undecided after 40 rounds. So enemies, skulls and rewards were left alone.
- **No landscape is much harder than another.** The same 48 quests in each (`tools/balance/lands.sim.ts`), next to open country:

  | Landscape | Score | Difference | Landscape | Score | Difference |
  |---|---|---|---|---|---|
  | Sewers | 56% | −6.8 ±4.5 | River Crossing | 64% | +1.2 ±3.7 |
  | Snowy Peaks | 60% | −2.4 ±3.4 | Cave | 64% | +1.3 ±4.5 |
  | Farmland | 63% | −0.3 ±3.0 | Valley | 65% | +2.1 ±4.6 |
  | Ruins | 63% | −0.2 ±4.4 | Mountains | 66% | +3.3 ±4.1 |
  | Open Country | 63% | | Slums | 68% | +5.1 ±3.5 |
  | Forest | 63% | +0.4 ±3.3 | Coast | 69% | +6.3 ±4.2 |
  | Hills | 63% | +0.5 ±3.6 | Moor | 70% | +7.1 ±4.2 |
  | Graveyard | 64% | +1.1 ±4.0 | | | |

  Every difference is within twice its margin of error, so none was tuned away. The next balance pass has the battles to tell
  whether the sewers really are harder and the moor easier.
- **Not measured:** how much a player gains from cover and height. The simulated party likes a sheltered tile, but it doesn't
  plan for one, so a person will get more out of the ground than these numbers show. Nor whether some builds gain more than
  others (archers have the most to win and lose).
