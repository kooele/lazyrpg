# Performance: Known Issues and Rules

Lessons from the performance passes on the game (November–December 2026), first prompted by a player on a 2019
15" Intel MacBook Pro (built-in Intel UHD 630 graphics plus an AMD chip, Retina screen). Each entry gives the cause,
what was done and where, and the rule for new code. The short version of the rules is in `CLAUDE.md` (Performance).

Phaser redraws the whole screen every frame, even when nothing moves. So anything that costs a little per frame
costs it 60 times a second on every screen it appears on, and it adds up fastest on laptop graphics chips.

## Rules for New Code

1. **Static `Graphics` become textures.** A `Graphics` object is re-tessellated and re-uploaded to the GPU every
   frame. Draw static shapes once with `bakeGraphics` (`src/ui/widgets.ts`). A whole static group of objects
   (`Graphics`, texts, icons) that is rebuilt on change can be drawn into one image with `bakeChildren`. Shapes that
   change now and then (a minimap) go into a `DynamicTexture` that is redrawn only when they change.
2. **No filters (`enableFilters`, masks, glows) in normal screens.** A filter on an object without a size (a
   `Container`) renders a canvas-sized offscreen copy every frame. Use `glowImage` / `addGlow` for glows. Lists that
   need clipping already handle it in `ScrollList`.
3. **Circles via `circle()`** (`src/ui/widgets.ts`), not `scene.add.circle`: Phaser's default is 100 segments per
   circle, twice that with an outline.
4. **Redraw a screen in place with `clearScene(this)`**, never `this.children.removeAll(true)`. In Phaser, that
   argument only skips a callback and destroys nothing.
5. **Long lists build rows on demand:** `ScrollItem` with `make` and a fixed `height`. Each `Text` is its own texture,
   rasterized at the render resolution.
6. **Invisible click areas are `Zone`s** with a hit area, not alpha-0 shapes. Phaser still draws shapes at alpha 0.
7. **Anything that grows with play is capped** (the game log is kept to 60 entries, guild news to 80), or its screen
   builds rows on demand.
8. **Textures created at runtime have an owner who frees them,** or come from a bounded cache with stable keys
   (`glow:…`, `base-…`). A texture keyed per object or per redraw must be removed when its image is destroyed (as
   `bakeGraphics` does without a key) or pruned (`pruneLooks`).
9. **Measure before and after** (see [Measuring](#measuring)), with the default desktop settings
   (Soft glow, Cut Off list edges).

## Fixed Issues

### Rendering at the Whole Screen's Resolution
- **Cause:** the canvas was sized from the whole screen × `devicePixelRatio`, up to 4x. That meant 2880×1920 on a
  MacBook and 3840×2560 on a 5K display, 3–5 times the pixels of a 1080p PC, even in a small window.
- **Fix:** the Resolution setting (`src/game/settings.ts`, `uiScaleFor`). Auto (the default) follows the browser
  window, up to 2x (`AUTO_MAX_SCALE`); Ultra keeps the old behaviour. It is read once at startup (`STARTUP_GRAPHICS`),
  since the canvas and art are made at that size.

### Unlimited Frame Rate
- **Cause:** Phaser renders at the display's refresh rate (120 Hz on ProMotion screens) for a mostly still,
  turn-based game.
- **Fix:** the Frame Rate Cap setting (30, 60 by default, or the display's rate) via `fps.limit` in `src/main.ts` and
  `game.loop.setFPSLimit` (applies at once).
- **Pitfall:** with a cap, Phaser's `game.loop.actualFps` counts every browser tick, including skipped ones. Count
  the frames `update()` sees instead (`SettingsScene`).

### Laptops Running on the Built-in Graphics Chip
- **Cause:** browsers give WebGL the slower built-in chip on dual-GPU laptops (such as Intel MacBook Pros) unless
  asked otherwise.
- **Fix:** the Graphics Chip setting (`gpu`), passed as `render.powerPreference`; it applies on reload, and the
  browser may ignore it.
- **Hardware notes, not code:** that MacBook throttles when hot, an external monitor keeps the AMD chip running
  hot, macOS's default "looks like 1680×1050" scaling renders at 3360×2100 and downscales, and a browser with hardware
  acceleration off draws WebGL on the CPU (check `chrome://gpu`).

### Static `Graphics` Rebuilt Every Frame
- **Cause:** Phaser replays every `Graphics` command list each frame (CPU tessellation plus a GPU upload).
- **Fix:** `bakeGraphics` draws a `Graphics` once into a texture at the render resolution and returns an image.
- **Where:**

| Screen | What was baked | Before → after |
|---|---|---|
| Battle | The map (since the terrain update painted on a canvas, see below) | 27k → 17k vertices a frame |
| Battle | Unit bases, one shared texture per distinct base (`baseImage`) | 17k → 3.4k vertices a frame |
| Battle | The minimap, into a `DynamicTexture` redrawn when it changes | 7.7k → 4.5k vertices a frame |
| City | Map pins (four shared looks) | 16k → 1k vertices a frame (with the zone fix below) |
| Guild | Quest card badges and skulls | 14k → 2k vertices a frame |
| World Map | Roads and sea lanes | Most of the JavaScript time (9 → 3 ms a frame) |

### Skills Page Board
- **Cause:** the skill-tree board (`src/ui/skillBoard.ts`) was 63 `Graphics` (bands, dashed lines, a layered glow
  around each learnable skill, frames, rank diamonds) plus texts and icons, and an invisible rectangle per skill as
  its click area: 8.6k vertices and 121 KB uploaded a frame on the Mage tab with points to spend.
- **Fix:** the board is rebuilt whenever it changes (learning, unlearning, picking, another tab), so once built it
  is drawn into one texture with `bakeChildren`. Only the skills' click areas stay live, as `Zone`s. Mage tab:
  8.6k → 324 vertices, 121 → 5 KB uploaded, 95 → 17 draws and 2.4 → 0.7 ms of JavaScript a frame. A rebuild takes
  about 5 ms longer (19 ms).

### Invisible Shapes Still Drawn
- **Cause:** the City map pins' click areas were alpha-0 circles, and the skill board's were alpha-0 rectangles,
  which Phaser still draws.
- **Fix:** they're `Zone`s (with a circular hit area on the City map).

### Circles with 100 Segments
- **Cause:** Phaser's `Arc` defaults to 100 segments (`iterations` 0.01), and more with an outline. The world map's
  24 pins came to over 20,000 vertices a frame.
- **Fix:** `circle()` picks the segments from the radius and the render scale. World map: 24k → 4.6k vertices and
  329 → 66 KB uploaded a frame.

### Glow Filters (the Biggest Single Cost)
- **Cause:** the Soft glow (what Auto uses on desktops) put Phaser's glow filter on each selected or hovered button
  and each large rank badge. Every frame, each one rendered the whole canvas offscreen and blurred it. Guild, Market
  and Party fell to 0.8 frames a second in a CPU-rendered browser (Simple glow: 9).
- **Fix:** `glowImage` draws the halo once with the browser canvas's `shadowBlur`, caches it as a texture (keyed by
  size, strength and theme), and shows it as an image under the shape. `addGlow` uses it for rectangles, and rank
  badges (`src/ui/hud.ts`) for their shield shape. Same look; those screens went back to the Simple glow's speed.

### List Masks on Every Frame
- **Cause:** `ScrollList` clips its rows with a mask filter on a container with no size, which means a canvas-sized
  offscreen pass every frame.
- **Fix (partial):** the mask is only switched on (`renderFilters`) while a row is actually cut off at the bottom,
  and the List Edges setting offers Whole Rows (no mask; the default on touch screens).
- **Still open:** see below.

### Redraws Leaked Every Object
- **Cause:** ten screens redrew in place with `this.children.removeAll(true)`, which only takes objects off the list:
  its argument skips a callback. Every sort click, purchase or sale kept the old objects alive with their text
  textures. In the Slave Market with 30 slaves, that was about 730 textures (7 MB at 2x) per redraw; after a few
  dozen clicks the page stalled.
- **Fix:** `clearScene()` destroys them. (A `Container`'s own `removeAll(true)` does destroy: that one is fine.)

### Scroll List Listeners Left Behind
- **Cause:** each `ScrollList` added wheel and pointer listeners to the scene and only removed them on scene shutdown,
  so every in-place redraw left three more.
- **Fix:** the list releases them (and its mask) when its root is destroyed, however that happens.

### Building Every Row Up Front
- **Cause:** lists built every row, visible or not, and every `Text` creates and uploads a texture. The Slave Market
  (30 slaves, about 20 texts a row) took 310 ms to redraw, and the Guild hall had 715 objects and over 1,200 text
  textures created on opening.
- **Fix:** `ScrollItem` can be `{ height, make }`: a row is built the first time it scrolls into view. Used by the
  Slave Market, Equipment, Marketplace, Smithy and the Guild's quest board, hall, leaderboard and rival members.
  Slave Market redraw: 310 → 35 ms. Guild hall opening: 246 → 92 ms.
- **When not to use it:** lists of wrapped text (the logs) need the text built to know its height. Keep those
  capped instead.

### Figure Textures Never Freed
- **Cause:** every custom look (each adventurer and slave) is drawn into a texture of about 0.5 MB at 2x, and the
  slave market brings new ones every week. They were kept forever.
- **Fix:** figures count their looks (`holdLook`). Looks no figure shows are freed when the next screen opens
  (`pruneLooks`, called from `setupCamera`).

### Quest Picking Scored Every Mix Each Time
- **Cause:** with the enemy rework, a quest picks a site, a group there and a mix of it by skulls. `pickEncounter`
  scored every mix of every group at every site for each quest posted: about 28 ms a quest, and the rivals'
  two-year simulation (the board posts every day) took over 70 s.
- **Fix:** each group's mixes, as each quest type fields them, are scored once and kept sorted by skulls
  (`fieldedMixes` in `board.ts`); picking looks up the ones within the tolerance. About 0.1 ms a quest after a
  one-time 0.6 s for all groups and quest types (at the first board posting); 40 simulated days: 1,170 → 87 ms.

### The Battle Map's Detail
- **What:** since the terrain update, the map is painted with noise and thousands of small shapes
  (`src/art/terrainArt.ts`): far too much for Phaser `Graphics`, even baked.
- **How:** it's painted once per battle on a 2D canvas at the render resolution (`paintMap`) and shown as one texture,
  so a frame costs the same as before: one image. The ground is worked out pixel by pixel at 36 pixels a tile and
  drawn up to size, with a grain and the details over it at full sharpness.
- **Limits:** the picture is at most 3,600 pixels a side (`MAP_TEXTURE` in `BattleScene.ts`), so it fits any graphics
  chip even at Ultra. The texture is removed with its image, and there's only ever one (`battle-map`).
- **Cost:** 0.2 to 0.35 s as a battle starts, for 25×25 tiles at Auto's 2x, in headless Chromium.
  Per frame a battle costs what it did: about 80 draws, 4,000 to 5,000 vertices and 1.4 ms of JavaScript, before and after
  (10 to 19 units on the field).
- **When the map changes** (something breaks, burns down, freezes): `repaintMap` paints the tiles within 2 of the changed
  ones again, clipped to them, and the texture is uploaded once. The result is the same picture, pixel for pixel, as
  painting the whole map. Every painter in `terrainArt.ts` therefore draws a tile from its own seeded randomness: one shared
  along a row would shift with every change.

### Effects on the Ground
- **What:** Firestorm, Blizzard and Rain were a live `Graphics` redrawn 7 times a second and re-tessellated every frame.
  That was all right for the 9 tiles of a spell, but a forest fire covers dozens.
- **Fix:** each look (fire, burning undergrowth, ice...) is drawn once into a texture with 4 versions of the tile in the 8
  frames of its flicker (`src/ui/effectTiles.ts`), and tiles are images of them, reused as effects come and go. Only the rim
  around an effect is a live `Graphics`.

### Tiles a Unit Can Walk To
- **What:** a move's tiles (white) were drawn live in the battle overlay, a fill and a four-sided outline each. With a Dash's (violet)
  there are about a hundred of them, and the overlay went from 5,200 to 7,100 vertices a frame.
- **Fix:** each colour is drawn once into a texture of one tile, and the tiles are images of it, reused as they change
  (`src/ui/tileMarks.ts`). A frame is down to 5,000 vertices with both colours shown (82 to 84 draws). Only the tiles on a previewed path are still drawn live.
- Measured on a 32×32 map at 2x; a 20×20 one costs the same per frame, as the map is one image either way.

## Still Open

- **Cut Off list edges:** while a row is cut off, its list costs a canvas-sized offscreen pass every frame. That
  roughly halves the frame rate on Market and Guild compared with Whole Rows. Giving the container a size isn't a
  fix: Phaser then renders the list at 1x (blurry) and misplaced. A real fix needs a different way to clip, such
  as a camera per list (but cameras draw in order, so dialogs and tooltips must stay above it). Alternatively, Auto
  could pick Whole Rows on desktops too.
- **Battle overlay** (fog, enemy reach, sight): a live `Graphics` redrawn on changes but re-tessellated every frame (the fog
  as one strip per run of tiles that look the same, not a square per tile). A
  texture for it would be the size of the whole map (about 16 MB for 18×18 tiles), so it was left as is.
- **Text-heavy screens:** each `Text` is a texture at the render resolution. The City (87 texts) takes about 66 ms
  to open warm; its first opening (335 ms) includes uploading the city map.
- **Bundle:** 2.1 MB of JavaScript (607 KB gzipped), mostly Phaser. Startup takes about 2 s, including drawing every
  skill and stat icon from SVG.

## Measuring

The numbers above came from Playwright driving headless Chromium against the Vite dev server, with
`window.lazyrpg` (the game) and the game's modules imported in the page (`await import('/src/game/city.ts')`) to set
up a mid-game save (`newCampaign`, then `endDay` 60 times). Useful measurements:

- **Per frame:** wrap `lazyrpg.loop.callback` to time the game's JavaScript, and wrap the WebGL context's
  `drawArrays`/`drawElements`, `bufferSubData`, `bindFramebuffer` and `texImage2D` to count draws, vertices, uploads,
  offscreen passes and texture uploads.
- **Objects:** walk `scene.children.list` (and `list` inside containers) for objects, texts and `Graphics` command
  counts (`commandBuffer.length`).
- **Leaks:** after redrawing a screen 15 times (`scene.render()`) and after visiting every screen three times,
  compare `lazyrpg.textures.getTextureKeys().length`, `scene.input` listener counts, DOM nodes and the JS heap (after
  a forced GC).
- **Frame rate:** headless Chromium draws on the CPU, so frame rates are far below a real GPU's. They are useful only
  to compare screens and settings with each other, for example uncapped (`--disable-frame-rate-limit`) with Glow
  Soft vs Simple.
- **Profiling:** a CDP CPU profile (`Profiler.start`) of opening a screen shows where the time goes; text creation
  and texture uploads usually dominate.
