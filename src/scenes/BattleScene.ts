import Phaser from 'phaser';
import { prizeText } from '../ui/questCard';
import { blessingBonus } from '../game/church';
import { isGameOver, needsLeader } from '../game/leader';
import { enemyBoost } from '../game/campaign';
import { SKILLS, STATUSES, hasTag, isSupport, skillStatText, strengthText } from '../data/content';
import type { ApCost, Character, Quest, SkillDef, StatKey, Stats } from '../data/types';
import { SPECIAL_QUEST_TYPES, STAT_INFO } from '../data/types';
import { aiTurn, takeStep, turnOrder, watchesForOverwatch, wavering, type AiStep } from '../game/ai';
import {
  AP_PER_TURN, Battle, DASH_AP, UNDO_LIMIT, bleedTurns, dirTo, hitKind, isCalm, moveText, stepCost, UNDO_REVEAL_TILES, ambushSpots, deploymentTiles, generateMix, makeUnit, penLine, penText, statEffectPct, statText,
  type BattleEvent, type DashInfo, type GroundChange, type MoveResult, type Status, type Unit, shareOf,
} from '../game/battle';
import { burnsFor, spotKey, toughness } from '../game/ground';
import { BAR_PAGE, makeRng, skillBarLayout, swapBarSlots } from '../game/character';
import { DIRS, SIDES, TERRAIN, coverOn, heightAt, key, terrainName, tileOf, type BattleMap, type Point } from '../game/grid';
import { generateArenaMap, generateMap } from '../game/maps';
import { drawEffectRim, type EffectLook } from '../art/effectArt';
import { EFFECT_FRAMES, EffectTiles, type EffectTile } from '../ui/effectTiles';
import { TileMarks, type MarkLook, type TileMark } from '../ui/tileMarks';
import { paintMap, repaintMap, type MapPainting } from '../art/terrainArt';
import { LANDS } from '../data/lands';
import { GUILD, type ResourceLook } from '../data/guild';
import { cargoOver } from '../game/cargo';
import { DIED, lineupMembers, resolveEncounter, resolveQuest } from '../game/city';
import { encounterMap } from '../game/encounters';
import { encounterWhere, travellers } from '../game/travel';
import { applyFoeTraits, collectNeeded, itemsName, objectiveMet, objectiveOf, questMap, resourceOf, type Objective, type Pickups } from '../game/objective';
import { demoLand, demoMix, requireDemo, resolveDemoBattle } from '../game/demo';
import { markDirty, requireState } from '../game/session';
import { resolveShowmatch, rivalOf, showmatchFighters } from '../game/showmatch';
import { revealText } from '../game/traits';
import { TRAITS } from '../data/traits';
import {
  COLORS, HEIGHT, ScrollList, UI_SCALE, WIDTH, button, confirmDialog, hex, fitLine, figure, FIGURE_BODY, monsterFigure, panel, setupCamera, skillIconImage, statGrid, text, toast, usingTouch,
  type StatCell,
} from '../ui/widgets';
import { GAITS, gaitOf, poseOf, type Gait } from '../ui/gait';
import { ENCOUNTER, ENEMIES, UNIT_TAGS, ENEMY_GROUPS } from '../data/enemies';
import { figureKit, weaponName, weaponOf } from '../game/gear';

/**
 * Tile size in layout pixels, set per battle: small maps grow to fill the 672x488 board, and maps that would need
 * tiles smaller than MIN_TILE keep that size and scroll instead.
 */
let TILE = 56;
/** The smallest tile size (what an 18x13 map gets on the board). */
const MIN_TILE = 37;
/** The minimap's longest side (layout pixels), in the top bar beside Retreat on maps that scroll. */
const MINI_MAX = 66;
/** The longest side of the map's picture, in pixels (4096 is the most every WebGL chip takes). */
const MAP_TEXTURE = 3600;
/** How fast WASD and the arrow keys scroll the map (layout pixels per millisecond). */
const PAN_SPEED = 0.7;
/** Map zoom: the closest it goes (2 = tiles twice their size), and the step per wheel notch or +/- press. It zooms out until the whole map fits the board. */
const ZOOM_MAX = 2;
const ZOOM_STEP = 1.15;
/** Scale factor relative to the original 56px tiles (for sizes drawn inside a tile). */
let K = 1;
/** The fog of war; where there's an area to map, what isn't mapped is darker, and what is has a blue tint, in the fog or in sight. */
const FOG = { color: 0x05060a, alpha: 0.55 };
const DEEP_FOG = { color: 0x05060a, alpha: 0.82 };
const MAPPED_FOG = { color: 0x10264d, alpha: 0.45 };
const MAPPED_SEEN = { color: 0x3f8cff, alpha: 0.24 };
/** Tiles a move gets to, and those it takes a Dash to reach. */
const MOVE_MARK: MarkLook = { color: 0xf2fdff, fill: 0.28, line: 0.9 };
const DASH_MARK: MarkLook = { color: 0xb9a2ff, fill: 0.24, line: 0.85 };
const BOARD_W = 672;
const BOARD_H = 488;
const MAP_X = 16;
const MAP_Y = 72;
const SIDE_X = 704;
const SIDE_W = 240;
/** Skill bar (below the board): 10 slots a page, hotkeys 1-0. */
const BAR_Y = 566;
const SLOT_W = 60;
const SLOT_H = 66;
const SLOT_GAP = 4;
/** Battle log (sidebar, under the unit panel). */
const LOG_Y = 222;
const LOG_H = 252;
/** The Map Area button's row on an Explore quest: the log starts this much lower. */
const MAP_ROW = 36;
/** Hover/skill info panel under the log. */
const INFO_Y = 482;
const INFO_H = 150;
/** The battle stat grid (icon + amount): 3 per row. */
const STAT_GRID = { cols: 3, cellW: 74, rowH: 15, fontSize: 12, iconSize: 13 };
const STAT_GRID_H = 3 * STAT_GRID.rowH;
const HOTKEYS = ['ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE', 'ZERO'];
/** Where a unit's feet are, relative to its tile center; the HP bar sits just below. */
let FEET_Y = 14;
let HP_Y = 18;

/**
 * busy   – animating or enemy turn, no input
 * select – player turn: pick a unit, move it, or pick a skill
 * target – player picked a skill and is choosing a tile
 * over   – battle finished
 */
type Mode = 'busy' | 'select' | 'target' | 'over';

interface UnitView {
  container: Phaser.GameObjects.Container;
  hpBar: Phaser.GameObjects.Graphics;
  statusText: Phaser.GameObjects.Text;
  /** The figure. */
  fig: Phaser.GameObjects.Container;
  /** Its height beside a person's (art.scale). */
  size: number;
  /** How it stands and walks (src/ui/gait.ts): seconds stood, tiles walked, and how far into walking it is (0-1). */
  gait: Gait;
  clock: number;
  strides: number;
  walk: number;
  /** Which way it looks: right (1) or left (-1). */
  facing?: 1 | -1;
  moving?: boolean;
  /** Lying where they fell (Battle.fall): bleeding out or stabilized. */
  down?: boolean;
}

/** How far above the map the view reaches, in tiles: what the tallest foe in the top row sticks out by. */
const HEADROOM = 0.7;

/** Units are drawn above the ground layers, those further down the map in front. */
const unitDepth = (y: number) => 1 + y / 1e5;

/** The buttons under the unit panel: two side by side, or three while someone is bleeding out (Stabilize). */
const SIDE_BTN_GAP = 8;

/** "Lena", "Lena and Tom", "Lena, Tom and Mira". */
const nameList = (l: string[]) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}` : l[0]);

/** What it takes to break something, by its toughness (see game/ground.ts). */
const BREAKS_TO = ['', 'Breaks Easily', 'Breaks to Smashing Skills', 'Breaks to Shattering Skills'] as const;

/** What a skill would do to something on the ground, for its preview. */
const GROUND_PREVIEW: Record<GroundChange, (what: string) => string> = {
  breaks: (w) => `Breaks the ${w}`,
  catches: (w) => `Sets the ${w} on Fire`,
  burns: (w) => `Burns Down the ${w}`,
  freezes: (w) => `Freezes the ${w}`,
  melts: (w) => `Melts the ${w}`,
  quenched: (w) => `Puts Out the ${w}`,
};

/** What happened to `n` things of a kind on the ground: for the log, and floating over the first of them. */
function groundNews(change: GroundChange, what: string, n: number): { log: string; float?: string } {
  const some = n > 1 ? ` (x${n})` : '';
  const thing = what.toLowerCase();
  // (Crates, the shallows)
  const many = what.endsWith('s');
  switch (change) {
    case 'breaks': return { log: `the ${thing} break${many ? '' : 's'}${some}`, float: `${what} Break${many ? '' : 's'}` };
    case 'catches': return { log: `the ${thing} catch${many ? '' : 'es'} fire${some}`, float: 'Catches Fire' };
    case 'burns': return { log: `the ${thing} burn${many ? '' : 's'} down${some}` };
    case 'freezes': return { log: `the ${thing} freeze${many ? '' : 's'} over${some}`, float: 'Freezes Over' };
    case 'melts': return { log: `the ${thing} melt${many ? '' : 's'}${some}`, float: 'Melts' };
    case 'quenched': return { log: 'the fire goes out', float: 'Put Out' };
  }
}

/** What a status stronger than usual does (Sunder's Sundered): " -40% Armor". '' for the rest, which do what the Guide says. */
const deepText = (s: Status): string => strengthText({ status: s.id, strength: s.strength }).replace(/^(.+), $/, ' $1');

/** The unit on `tile` if the party can see it. */
function shownTarget(b: Battle, tile: Point): Unit | undefined {
  const t = b.unitAt(tile.x, tile.y);
  return t && b.canSee('player', t) ? t : undefined;
}

export class BattleScene extends Phaser.Scene {
  private battle!: Battle;
  private views = new Map<string, UnitView>();
  private overlay!: Phaser.GameObjects.Graphics;
  private rings!: Phaser.GameObjects.Graphics;
  /** Bundles on the map (Collect Resources), above the fog: they're known from the start. */
  private bundleLayer!: Phaser.GameObjects.Graphics;
  /** The bundles drawn: a picked-up one disappears when its carrier's walk reaches it (animateMove). */
  private shownBundles = new Set<string>();
  /**
   * No enemy is left, but the objective isn't done or someone is still bleeding out: the party keeps going (no enemy
   * turns), or leaves now.
   */
  private allClear = false;
  /** Told that someone still needs saving, and asked whether to leave with the job unfinished (each once; see checkEnd). */
  private clearNotes = { bleeding: false, unfinished: false };
  private sidebar!: Phaser.GameObjects.Container;
  private bar!: Phaser.GameObjects.Container;
  /** Skill-bar page shown (0-based). */
  private barPage = 0;
  /** A bar slot being dragged to a new place. */
  private barDrag: { from: number; x: number; y: number; dragging: boolean; ghost?: Phaser.GameObjects.Text; flipped?: number } | null = null;
  private topBar!: Phaser.GameObjects.Container;
  private hoverText!: Phaser.GameObjects.Text;
  /** A hovered unit's stat grid and status line, under hoverText. */
  private hoverGrid: Phaser.GameObjects.Container | null = null;
  private hoverTail!: Phaser.GameObjects.Text;
  private logList!: ScrollList;
  private log: string[] = [];
  private mode: Mode = 'busy';
  /** The player unit currently being commanded. */
  private selectedUid: string | null = null;
  /** The unit whose skill is being shown (player or enemy). */
  private casterUid: string | null = null;
  private reach = new Map<string, { cost: number; prev: string | null }>();
  /** Tiles a Dash gets it to, past its move's reach (or once its movement AP is spent). */
  private dashes = new Map<string, DashInfo>();
  /** Skill chosen for targeting. */
  private action: SkillDef | null = null;
  /**
   * A two-step skill's first pick is made and it waits for the second: Sonic Boom's push direction (a tile next to
   * the target) or Blitz's second target. `options` are the tiles that can be clicked. `from`: where the second pick is
   * aimed from, when that isn't the user's tile (Blitz: where the first dash lands).
   */
  private pending: { tile: Point; kind: 'push' | 'followUp' | 'land'; options: Point[]; from?: Point } | null = null;
  /** Skill whose range is previewed while hovering its button. */
  private previewAction: SkillDef | null = null;
  /**
   * A planned move for the selected unit: where it would end up and the path there. Nothing is processed (no AP
   * spent, no overwatch, nothing new revealed) until the player confirms it; meanwhile skill ranges are shown from there.
   * `ap`: what it costs (a move 1, a Dash DASH_AP, both for a tile past one move's reach, `via` where the move ends).
   */
  private plan: { tile: Point; path: Point[]; ap: number; via?: Point } | null = null;
  /** The selected unit's faded figure on the planned tile. */
  private ghost: Phaser.GameObjects.Container | null = null;
  private hoverTile: Point | null = null;
  /** A finger on the board: a tap, a drag that scrolls the map, or (`pinch`: the fingers' distance) a pinch that zooms it. */
  private touch: { x: number; y: number; moved: boolean; pinch?: number } | null = null;
  /** Touch has no hover: the first tap on a target previews it (this is its key) and a second tap on it confirms. */
  private armed: string | null = null;
  /** Put before the info box's text (the touch confirm hint). */
  private infoPrefix = '';
  /** Tile effects layer (see drawZones), what it last drew, and the flicker animation's phase. */
  private zoneTiles!: EffectTiles;
  /** The tiles the selected unit can walk to. */
  private walkMarks!: TileMarks;
  private zoneRims!: Phaser.GameObjects.Graphics;
  private zoneKey = '';
  private zoneFrame = 0;
  /** A confirm dialog is open: ignore clicks on the board behind it. */
  private dialogOpen = false;
  /** The enemy whose next-turn reach is shown (click an enemy to toggle). */
  private threat: { uid: string; move: Set<string>; attack: Point[]; label: string } | null = null;
  /** The Threats button is on: every tile the enemies in sight could hit next turn is shaded (see Battle.dangerMap). */
  private showThreats = false;

  /** Quick Battle (demo) instead of a campaign quest. */
  private demo = false;
  /** The quest's objective (campaign only): how it's set up and scored, and the tracker in the top bar. */
  private objective: Objective | null = null;
  /** The quest being fought (null in Quick Battle). */
  private quest: Quest | null = null;
  /** A showmatch (campaign): the rival party's id. The lineup fights its best members on the tournament ground. */
  private showmatch: string | null = null;
  /** A fight with a group met on the regional map (state.travel.encounter), not a quest. */
  private encounter = false;

  // ---- the map view: the map has its own camera, clipped to the board, that scrolls over maps bigger than it ----
  private mapCam!: Phaser.Cameras.Scene2D.Camera;
  /** Objects drawn on the map (by mapCam, scrolled with it); everything else is UI, drawn by the main camera. */
  private mapObjs = new WeakSet<Phaser.GameObjects.GameObject>();
  /** The part of the board the map shows (layout pixels): the whole board, or less when the map is smaller. */
  private viewW = BOARD_W;
  private viewH = BOARD_H;
  /** The map point in the middle of the view. */
  private viewCenter = { x: 0, y: 0 };
  /** The map's zoom (1 = tiles at TILE): the view shows viewW / zoom by viewH / zoom of the map. */
  private zoom = 1;
  private panKeys: Phaser.Input.Keyboard.Key[][] = [];
  /** A right-button press on the map: a drag scrolls the map; a click (no drag) cancels, as right-click always did. */
  private drag: { x: number; y: number; moved: boolean } | null = null;
  /** The + and - zoom buttons beside the minimap. */
  private zoomButtons: Phaser.GameObjects.Container[] = [];
  /** The minimap, on maps that scroll. */
  private minimap: {
    /** Drawn off screen, then into `tex` (shown by an image): it changes only now and then, and a live Graphics of
     * a tile per square would be rebuilt every frame. */
    g: Phaser.GameObjects.Graphics;
    tex: Phaser.Textures.DynamicTexture | null;
    view: Phaser.GameObjects.Graphics;
    x: number;
    y: number;
    scale: number;
  } | null = null;

  constructor() {
    super('Battle');
  }

  init(data: { demo?: boolean; showmatch?: string; encounter?: boolean }): void {
    this.demo = !!data?.demo;
    this.showmatch = data?.showmatch ?? null;
    this.encounter = !!data?.encounter;
  }

  create(): void {
    this.zoom = 1;
    this.zoomButtons = [];
    this.showThreats = false;
    this.views.clear();
    this.log = [];
    this.mode = 'busy';
    this.selectedUid = null;
    this.casterUid = null;
    this.action = null;
    this.pending = null;
    this.previewAction = null;
    this.plan = null;
    this.ghost = null;
    this.hoverTile = null;
    this.touch = null;
    this.armed = null;
    this.infoPrefix = '';
    this.dialogOpen = false;
    this.minimap = null;
    this.drag = null;
    setupCamera(this);

    // Quick Battle (demo) fights random enemies at the party's chosen level; the campaign fights the accepted quest.
    const d = this.demo ? requireDemo() : null;
    const rng = makeRng(Date.now() & 0xffffffff);
    if (this.showmatch) {
      this.createShowmatch(this.showmatch, rng);
      return;
    }
    if (this.encounter) {
      this.createEncounter(rng);
      return;
    }
    const quest = d ? null : requireState().quest;
    if (!d && !quest) {
      this.scene.start('City');
      return;
    }
    const stage = d ? d.level : quest!.stage;
    // The party comes in from any side. The quest's place decides the landscape, its type the size and kind of map.
    const entry = SIDES[Math.floor(rng() * SIDES.length)];
    const map = quest ? questMap(quest, rng, entry) : generateMap(rng, undefined, undefined, entry, demoLand(d!, rng));
    TILE = Math.max(MIN_TILE, Math.floor(Math.min(BOARD_W / map.width, BOARD_H / map.height)));
    K = TILE / 56;
    FEET_Y = Math.round(14 * K);
    HP_Y = Math.round(18 * K);
    const party = d ? d.party : lineupMembers(requireState());
    // The enemies come from the quest (its group's mix), never from the party. Quick Battle: a group typical for the
    // party's level, scaled by its Enemies slider (see demoMix).
    const generated = generateMix(d ? demoMix(d, rng, ENCOUNTER.maxEnemies) : quest!.mix, rng);
    // A quest's objective sets the battle up (Subjugation: the enemy camped in the middle, idle until alerted); Quick
    // Battle is the original fight, both sides from their edges.
    this.quest = quest ?? null;
    this.objective = quest ? objectiveOf(quest) : null;
    const setup = this.objective?.setup(map, party.length, generated.length, rng, generated);
    const pSpots = setup?.party ?? deploymentTiles(map, 'player', party.length);
    const eSpots = setup?.foes ?? deploymentTiles(map, 'enemy', generated.length);
    const foes = generated.slice(0, eSpots.length); // never more than there is room for
    const units = [
      ...party.map((c, i) => makeUnit(c, 'player', pSpots[i], d ? 0 : blessingBonus(requireState()))),
      ...foes.map((c, i) => makeUnit(c, 'enemy', eSpots[i], 0, d ? 0 : enemyBoost(requireState()))),
    ];
    if (setup) {
      units.filter((u) => u.team === 'enemy').forEach((u, i) => {
        u.posture = setup.posture;
        applyFoeTraits(u, setup.traits?.[i], quest);
      });
    }
    this.battle = new Battle(map, units, rng, undefined, setup?.options);
    const waves = this.battle.waveCount > 1 ? ` in ${this.battle.waveCount} waves` : '';
    const what = quest ? `${quest.title}${SPECIAL_QUEST_TYPES.includes(quest.type) ? '' : ` (${quest.rank} rank)`}` : `Quick Battle at level ${stage}`;
    this.buildBoard(map, this.battle.units, `${what}: ${foes.length} foe${foes.length > 1 ? 's' : ''} approach${waves}!`);
  }

  /**
   * A group met on the regional map: the travellers against it in the open (no objective), each side from its edge.
   * If the group caught the party trying to get away (encounter.caught), it's an ambush: its fastest share
   * (travel.encounters.ambushShare) starts right next to the party, the rest from their edge, and they move first.
   */
  private createEncounter(rng: () => number): void {
    const state = requireState();
    const e = state.travel?.encounter;
    const party = travellers(state);
    if (!e || !party.length) {
      this.scene.start('Region');
      return;
    }
    this.quest = null;
    this.objective = null;
    const map = encounterMap(e, rng, SIDES[Math.floor(rng() * SIDES.length)]);
    TILE = Math.max(MIN_TILE, Math.floor(Math.min(BOARD_W / map.width, BOARD_H / map.height)));
    K = TILE / 56;
    FEET_Y = Math.round(14 * K);
    HP_Y = Math.round(18 * K);
    const foes = generateMix(e.mix, rng);
    const ambush = !!e.caught;
    const pSpots = deploymentTiles(map, 'player', party.length);
    const eSpots: (Point | undefined)[] = ambush ? ambushSpots(map, pSpots, foes, GUILD.travel.encounters.ambushShare, rng) : deploymentTiles(map, 'enemy', foes.length);
    const units = [
      ...party.map((c, i) => makeUnit(c, 'player', pSpots[i], blessingBonus(state))),
      ...foes.flatMap((c, i) => (eSpots[i] ? [makeUnit(c, 'enemy', eSpots[i]!, 0, enemyBoost(state))] : [])),
    ];
    this.battle = new Battle(map, units, rng, undefined, { enemyFirst: ambush });
    const name = ENEMY_GROUPS[e.group]?.name ?? 'band of enemies';
    const n = units.length - party.length;
    this.buildBoard(map, units, ambush
      ? `Ambush! The party can't shake the ${name} ${encounterWhere(e)}: ${n} foe${n > 1 ? 's' : ''}, the quickest already on top of the party, and they strike first. Beat them, or Retreat to fall back to the road.`
      : `The ${name} ${encounterWhere(e)}: ${n} foe${n > 1 ? 's' : ''}! Beat them, or Retreat to fall back to the road.`);
  }

  /** A showmatch: the lineup against the rival's best on the tournament ground (showmatch.mapWidth x mapHeight), each through its gate. */
  private createShowmatch(id: string, rng: () => number): void {
    const state = requireState();
    const foes = showmatchFighters(state, id);
    const party = lineupMembers(state);
    if (!foes.length || !party.length) {
      this.scene.start('Guild');
      return;
    }
    this.quest = null;
    this.objective = null;
    // The tournament ground, the party coming in through the gate at its west or east end.
    const entry = rng() < 0.5 ? 'W' : 'E';
    const map = generateArenaMap(rng, GUILD.showmatch.mapWidth, GUILD.showmatch.mapHeight, entry);
    TILE = Math.max(MIN_TILE, Math.floor(Math.min(BOARD_W / map.width, BOARD_H / map.height)));
    K = TILE / 56;
    FEET_Y = Math.round(14 * K);
    HP_Y = Math.round(18 * K);
    const pSpots = deploymentTiles(map, 'player', party.length);
    const eSpots = deploymentTiles(map, 'enemy', foes.length);
    const units = [
      ...party.map((c, i) => makeUnit(c, 'player', pSpots[i])),
      ...foes.slice(0, eSpots.length).map((c, i) => makeUnit(c, 'enemy', eSpots[i], 0, enemyBoost(state))),
    ];
    this.battle = new Battle(map, units, rng, undefined, { partyCanExit: false, friendly: true });
    const rival = rivalOf(state, id);
    this.buildBoard(map, units, `Showmatch against ${rival?.name ?? 'a rival party'}: ${foes.length} of them step onto the tournament ground. Beat them all to win.`);
  }

  /** Draw the battle and wire up its controls, once this.battle is set. */
  private buildBoard(map: BattleMap, units: Unit[], opening: string): void {
    this.setupMapView();
    this.drawMap();
    this.zoneTiles = new EffectTiles(this, this.onMap(this.add.container()), TILE);
    this.zoneRims = this.onMap(this.add.graphics());
    this.zoneKey = '';
    this.zoneFrame = 0;
    // Tile effects flicker a little (flames, falling rain).
    this.time.addEvent({ delay: 140, loop: true, callback: () => {
      this.zoneFrame = (this.zoneFrame + 1) % EFFECT_FRAMES;
      this.zoneTiles.flicker(this.zoneFrame);
    } });
    this.overlay = this.onMap(this.add.graphics());
    this.walkMarks = new TileMarks(this, this.onMap(this.add.container()), TILE);
    this.bundleLayer = this.onMap(this.add.graphics());
    this.shownBundles = new Set(this.battle.bundles);
    this.allClear = false;
    this.clearNotes = { bleeding: false, unfinished: false };
    this.drawBundles();
    this.rings = this.onMap(this.add.graphics());
    for (const u of units) this.createUnitView(u);
    this.createMinimap();
    // Start looking at the party.
    const heroes = units.filter((u) => u.team === 'player');
    const n = Math.max(1, heroes.length);
    this.scrollTo(heroes.length ? this.tileCenter({ x: heroes.reduce((a, u) => a + u.x, 0) / n, y: heroes.reduce((a, u) => a + u.y, 0) / n })
      : this.tileCenter({ x: (map.width - 1) / 2, y: (map.height - 1) / 2 }));

    this.topBar = this.add.container(0, 0);
    this.sidebar = this.add.container(0, 0);
    this.bar = this.add.container(0, 0);
    this.barPage = 0;
    this.barDrag = null;
    panel(this, SIDE_X, INFO_Y, SIDE_W, INFO_H);
    this.hoverText = text(this, SIDE_X + 10, INFO_Y + 7, '', { fontSize: '12px', wordWrap: { width: SIDE_W - 20 }, lineSpacing: 1 });
    this.hoverTail = text(this, SIDE_X + 10, INFO_Y + 7, '', { fontSize: '12px', wordWrap: { width: SIDE_W - 20 }, lineSpacing: 1 });
    const row = this.battle.mappable.size ? MAP_ROW : 0;
    panel(this, SIDE_X, LOG_Y + row, SIDE_W, LOG_H - row);
    this.logList = new ScrollList(this, SIDE_X + 8, LOG_Y + row + 6, SIDE_W - 14, LOG_H - row - 12, 1);

    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (p.wasTouch) return this.onTouchMove(p);
      if (this.drag && this.dragMap(p)) return;
      this.onHover(this.tileAt(p));
    });
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (p.wasTouch) this.onTouchDown(p);
      else if (p.rightButtonDown()) {
        // Right-drag on the map scrolls it; a right-click without a drag cancels (on release).
        if (this.inBoard(p)) this.drag = { x: p.x, y: p.y, moved: false };
        else this.cancel();
      } else void this.onClick(this.tileAt(p));
    });
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      if (p.wasTouch) return this.onTouchUp(p);
      if (p.button !== 2 || !this.drag) return;
      if (!this.drag.moved) this.cancel();
      this.drag = null;
    });
    // The wheel zooms the map, toward the pointer.
    this.input.on('wheel', (p: Phaser.Input.Pointer, _over: unknown, _dx: number, dy: number) => {
      if (!this.inBoard(p) || this.dialogOpen || !dy) return;
      this.zoomBy(dy < 0 ? ZOOM_STEP : 1 / ZOOM_STEP, this.mapCam.getWorldPoint(p.x, p.y));
    });
    // + and - zoom on the middle of the view.
    for (const k of ['PLUS', 'NUMPAD_ADD']) this.input.keyboard?.on(`keydown-${k}`, () => this.zoomBy(ZOOM_STEP));
    for (const k of ['MINUS', 'NUMPAD_SUBTRACT']) this.input.keyboard?.on(`keydown-${k}`, () => this.zoomBy(1 / ZOOM_STEP));
    const keys = this.input.keyboard;
    this.panKeys = keys ? [['W', 'UP'], ['S', 'DOWN'], ['A', 'LEFT'], ['D', 'RIGHT']].map((ks) => ks.map((k) => keys.addKey(k))) : [];
    this.input.mouse?.disableContextMenu();
    this.input.keyboard?.on('keydown-ESC', () => this.cancel());
    this.input.keyboard?.on('keydown-ENTER', () => void this.confirmMove());
    this.input.keyboard?.on('keydown-T', () => this.toggleThreats());
    this.input.keyboard?.on('keydown-M', () => this.mapArea());
    this.input.keyboard?.on('keydown-TAB', (e: KeyboardEvent) => {
      e.preventDefault();
      this.cycleUnit();
    });
    // Skill bar: 1-0 use the slots on the current page; [ and ] flip pages.
    HOTKEYS.forEach((k, i) => this.input.keyboard?.on(`keydown-${k}`, () => this.useSlot(this.barPage * BAR_PAGE + i)));
    this.input.keyboard?.on('keydown-OPEN_BRACKET', () => this.flipPage(-1));
    this.input.keyboard?.on('keydown-CLOSED_BRACKET', () => this.flipPage(1));
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => this.onBarDragMove(p));
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => this.onBarDragEnd(p));

    this.addLog(opening);
    this.addLog(`Terrain: ${LANDS[map.look ?? 'meadow'].name}`);
    // Hidden traits in effect from the start (Hulking, Slow to Anger...) show with the first turn.
    const traitEvents = this.battle.takeOpening();
    // An ambush (an encounter that caught the party): the enemy moves first.
    if (this.battle.phase === 'enemy') void this.banner('AMBUSH!', COLORS.bad).then(() => this.runEnemyPhase(traitEvents));
    else void this.startPlayerPhase(traitEvents);
  }

  // ---- helpers ----------------------------------------------------------------------

  private get selected(): Unit | null {
    return this.selectedUid ? this.battle.unit(this.selectedUid) : null;
  }

  /**
   * Can `u` pick this skill now? While a move is previewed, picking a skill chains the move and then the skill, so
   * it must still be affordable after the move (not 3 AP skills, nothing but free ones after a double move). Toggles and Switch Mode don't move.
   */
  private canPick(u: Unit, id: string): boolean {
    const b = this.battle;
    // Cooldowns as the battle sees them: a Quick Cast that's on can still be cancelled.
    if (!this.asPlanned(() => b.canUseSkill(u, id)) || !b.isReady(u, id)) return false;
    const s = b.def(u, id);
    if (!this.plan || s.switchMode || s.toggleStatus) return true;
    return u.ap - this.plan.ap >= b.apCost(u, s);
  }

  /** Where `u` is treated as standing for range previews: the planned tile while its move is being previewed. */
  private aimFrom(u: Unit): Point {
    return this.plan && u.uid === this.selectedUid ? this.plan.tile : u;
  }

  private tileCenter(p: Point): Point {
    return { x: MAP_X + p.x * TILE + TILE / 2, y: MAP_Y + p.y * TILE + TILE / 2 };
  }

  private tileAt(p: Phaser.Input.Pointer): Point | null {
    if (!this.inBoard(p)) return null;
    // The map camera's scroll and zoom (for high-resolution rendering) turn screen points into map points.
    const wp = this.mapCam.getWorldPoint(p.x, p.y);
    const x = Math.floor((wp.x - MAP_X) / TILE);
    const y = Math.floor((wp.y - MAP_Y) / TILE);
    return x >= 0 && y >= 0 && x < this.battle.map.width && y < this.battle.map.height ? { x, y } : null;
  }

  // ---- the map view -------------------------------------------------------------------

  /** Mark a game object as part of the map: drawn by the map camera, which scrolls, instead of with the UI. */
  private onMap<T extends Phaser.GameObjects.GameObject>(o: T): T {
    this.mapObjs.add(o);
    return o;
  }

  /**
   * The map's camera: it covers the board (or less, for a map smaller than the board) and renders before the main
   * camera, so dialogs and the end screen still cover the map. Each frame, before drawing, every top-level object is
   * shown to one camera only: map objects (onMap) to the map camera, the rest to the main one.
   */
  private setupMapView(): void {
    const { map } = this.battle;
    this.viewW = Math.min(BOARD_W, map.width * TILE);
    this.viewH = Math.min(BOARD_H, map.height * TILE);
    const main = this.cameras.main;
    const cam = this.cameras.add(MAP_X * UI_SCALE, MAP_Y * UI_SCALE, this.viewW * UI_SCALE, this.viewH * UI_SCALE)
      .setZoom(UI_SCALE).setBackgroundColor(COLORS.bg);
    const list = this.cameras.cameras;
    list.splice(list.indexOf(cam), 1);
    list.unshift(cam);
    // The main camera no longer paints its background over the map (around it the page's parchment backdrop shows).
    main.setBackgroundColor('rgba(0,0,0,0)');
    this.mapCam = cam;
    const sort = () => {
      for (const o of this.children.list) o.cameraFilter = this.mapObjs.has(o) ? main.id : cam.id;
    };
    this.events.on(Phaser.Scenes.Events.PRE_RENDER, sort);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.events.off(Phaser.Scenes.Events.PRE_RENDER, sort));
  }

  /** How much of the map the view shows at the current zoom (layout pixels of the map). */
  private get visW(): number {
    return this.viewW / this.zoom;
  }

  private get visH(): number {
    return this.viewH / this.zoom;
  }

  /**
   * The top of what the view can show: a little above the map (HEADROOM), so big foes in its top row keep their heads.
   * Not on a map that fits the board without scrolling.
   */
  private get mapTop(): number {
    return MAP_Y - (this.battle.map.height * TILE > this.viewH + 0.5 ? HEADROOM * TILE : 0);
  }

  /** The height the view can show: the map and the room above it. */
  private get fullH(): number {
    return MAP_Y + this.battle.map.height * TILE - this.mapTop;
  }

  /** Does the map scroll (is it bigger than the view at this zoom)? */
  private get scrolls(): boolean {
    return this.battle.map.width * TILE > this.visW + 0.5 || this.fullH > this.visH + 0.5;
  }

  /** The furthest the map zooms out: until all of it fits the view (never past 1 on a map that already fits). */
  private get zoomMin(): number {
    return Math.min(1, this.viewW / (this.battle.map.width * TILE), this.viewH / this.fullH);
  }

  /** Zoom the map by a factor, keeping the map point `at` (default: the middle of the view) where it is on screen. */
  private zoomBy(factor: number, at: Point = this.viewCenter): void {
    if (!this.mapCam || this.dialogOpen) return;
    const z = Math.max(this.zoomMin, Math.min(ZOOM_MAX, this.zoom * factor));
    if (Math.abs(z - this.zoom) < 1e-6) return;
    const k = this.zoom / z;
    const c = this.viewCenter;
    this.zoom = z;
    this.mapCam.setZoom(UI_SCALE * z);
    this.scrollTo({ x: at.x + (c.x - at.x) * k, y: at.y + (c.y - at.y) * k });
    this.drawZoomButtons();
  }

  /** Is the pointer over the map's part of the board (not the minimap)? */
  private inBoard(p: Phaser.Input.Pointer): boolean {
    const c = this.mapCam;
    if (!c || p.x < c.x || p.y < c.y || p.x >= c.x + c.width || p.y >= c.y + c.height) return false;
    const m = this.minimap;
    if (m) {
      const lx = p.x / UI_SCALE;
      const ly = p.y / UI_SCALE;
      if (lx >= m.x - 3 && ly >= m.y - 3 && lx < m.x + this.battle.map.width * m.scale + 3 && ly < m.y + this.battle.map.height * m.scale + 3) return false;
    }
    return true;
  }

  /** Centre the view on a map point (layout pixels), as far as the map's edges allow. */
  private scrollTo(at: Point): void {
    const mapW = this.battle.map.width * TILE;
    const clamp = (v: number, view: number, size: number, origin: number) => (size <= view ? origin + size / 2 : Math.max(origin + view / 2, Math.min(origin + size - view / 2, v)));
    this.viewCenter = { x: clamp(at.x, this.visW, mapW, MAP_X), y: clamp(at.y, this.visH, this.fullH, this.mapTop) };
    this.mapCam.centerOn(this.viewCenter.x, this.viewCenter.y);
    this.drawMinimapView();
  }

  /**
   * Bring a tile into view if it's near or past the edge of the board, gliding there. `margin` is how many tiles
   * from the edge still count as in view.
   */
  private async lookAt(tile: Point, margin = 1.5): Promise<void> {
    if (!this.scrolls) return;
    const c = this.tileCenter(tile);
    const m = margin * TILE;
    const v = this.viewCenter;
    if (Math.abs(c.x - v.x) <= this.visW / 2 - m && Math.abs(c.y - v.y) <= this.visH / 2 - m) return;
    const from = { ...v };
    const pos = { t: 0 };
    await this.tween({
      targets: pos, t: 1, duration: 260, ease: 'Sine.easeInOut',
      onUpdate: () => this.scrollTo({ x: from.x + (c.x - from.x) * pos.t, y: from.y + (c.y - from.y) * pos.t }),
    });
  }

  /** Right-drag: scroll the map with the pointer. Returns true while dragging (no hover then). */
  private dragMap(p: Phaser.Input.Pointer): boolean {
    const d = this.drag!;
    if (!p.rightButtonDown()) {
      this.drag = null;
      return false;
    }
    const dx = (p.x - d.x) / UI_SCALE / this.zoom;
    const dy = (p.y - d.y) / UI_SCALE / this.zoom;
    if (!d.moved && Math.hypot(dx, dy) * this.zoom < 6) return false;
    d.moved = true;
    d.x = p.x;
    d.y = p.y;
    this.scrollTo({ x: this.viewCenter.x - dx, y: this.viewCenter.y - dy });
    return true;
  }

  // ---- touch: drag to scroll, pinch to zoom, tap twice to confirm a target ----------------

  private onTouchDown(p: Phaser.Input.Pointer): void {
    const other = [this.input.pointer1, this.input.pointer2].find((q) => q && q !== p && q.isDown);
    // A second finger on the board: pinch.
    if (other && this.touch) {
      this.touch.pinch = Math.hypot(p.x - other.x, p.y - other.y);
      this.touch.moved = true;
      return;
    }
    this.touch = this.inBoard(p) && !this.dialogOpen ? { x: p.x, y: p.y, moved: false } : null;
  }

  private onTouchMove(p: Phaser.Input.Pointer): void {
    const t = this.touch;
    if (!t || !p.isDown) return;
    const a = this.input.pointer1;
    const b = this.input.pointer2;
    if (t.pinch !== undefined) {
      if (!a?.isDown || !b?.isDown) return;
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (t.pinch > 0 && d > 0) this.zoomBy(d / t.pinch, this.mapCam.getWorldPoint((a.x + b.x) / 2, (a.y + b.y) / 2));
      t.pinch = d;
      return;
    }
    if (!t.moved && Math.hypot(p.x - t.x, p.y - t.y) < 12 * UI_SCALE) return;
    t.moved = true;
    const dx = (p.x - t.x) / UI_SCALE / this.zoom;
    const dy = (p.y - t.y) / UI_SCALE / this.zoom;
    t.x = p.x;
    t.y = p.y;
    if (this.scrolls) this.scrollTo({ x: this.viewCenter.x - dx, y: this.viewCenter.y - dy });
  }

  private onTouchUp(p: Phaser.Input.Pointer): void {
    const t = this.touch;
    // After a pinch the other finger's lift and moves do nothing either.
    this.touch = null;
    if (t && !t.moved) void this.onTap(this.tileAt(p));
  }

  /**
   * A tap on the board. With no hover, it first shows what's there (the info box, the preview); a tap on a target
   * (or a second pick) only previews it, and a second tap on the same tile uses the skill.
   */
  private async onTap(tile: Point | null): Promise<void> {
    if (!tile) return;
    this.hoverTile = null; // show it again even if it's the tile already shown
    const u = this.selected;
    const b = this.battle;
    if (this.mode === 'target' && this.action && u && b.phase === 'player' && !this.dialogOpen) {
      const valid = this.pending ? this.pending.options.some((q) => q.x === tile.x && q.y === tile.y) : b.canAim(u, this.action, tile, this.aimFrom(u));
      const k = `${this.action.id}|${this.pending ? `${this.pending.kind}@${key(this.pending.tile.x, this.pending.tile.y)}` : ''}|${key(tile.x, tile.y)}`;
      if (valid && this.armed !== k) {
        this.armed = k;
        this.infoPrefix = 'Tap again to confirm (tap elsewhere to cancel).\n';
        this.onHover(tile);
        this.infoPrefix = '';
        return;
      }
    }
    this.armed = null;
    this.onHover(tile);
    await this.onClick(tile);
  }

  /** WASD and the arrow keys scroll the map. */
  update(_time: number, delta: number): void {
    if (this.battle) this.animateUnits(delta);
    if (!this.mapCam || !this.scrolls || this.dialogOpen) return;
    const [up, down, left, right] = this.panKeys.map((ks) => ks.some((k) => k.isDown));
    const step = (PAN_SPEED * delta) / this.zoom;
    const dx = (right ? step : 0) - (left ? step : 0);
    const dy = (down ? step : 0) - (up ? step : 0);
    if (dx || dy) this.scrollTo({ x: this.viewCenter.x + dx, y: this.viewCenter.y + dy });
  }

  /**
   * The minimap in the top bar, left of Retreat, with the zoom buttons beside it: click or drag the minimap to look
   * somewhere else. Maps that fit the board without zooming in have neither until zoomed (the buttons are always there).
   */
  private createMinimap(): void {
    this.minimap = null;
    const { map } = this.battle;
    const scale = Math.max(2, Math.floor(Math.min(MINI_MAX / map.width, MINI_MAX / map.height)));
    const x = MAP_X + this.viewW - 96 - 14 - map.width * scale;
    const y = Math.round((MAP_Y - map.height * scale) / 2);
    const g = this.make.graphics({}, false);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => g.destroy());
    // Its texture: the map plus the 3-pixel frame around it, at the render resolution.
    const key = 'battle-minimap';
    if (this.textures.exists(key)) this.textures.remove(key);
    const w = map.width * scale + 6;
    const h = map.height * scale + 6;
    const tex = this.textures.addDynamicTexture(key, Math.ceil(w * UI_SCALE), Math.ceil(h * UI_SCALE));
    if (tex) this.add.image(x - 3, y - 3, key).setOrigin(0).setDisplaySize(Math.ceil(w * UI_SCALE) / UI_SCALE, Math.ceil(h * UI_SCALE) / UI_SCALE).setDepth(850);
    else this.add.existing(g.setDepth(850));
    const view = this.add.graphics().setDepth(851);
    this.minimap = { g, tex, view, x, y, scale };
    const hit = this.add.zone(x, y, map.width * scale, map.height * scale).setOrigin(0).setDepth(852).setInteractive();
    const jump = (p: Phaser.Input.Pointer) => {
      if ((!p.leftButtonDown() && !(p.wasTouch && p.isDown)) || this.dialogOpen) return;
      const mx = (p.x / UI_SCALE - x) / scale;
      const my = (p.y / UI_SCALE - y) / scale;
      this.scrollTo({ x: MAP_X + mx * TILE, y: MAP_Y + my * TILE });
    };
    hit.on('pointerdown', jump);
    hit.on('pointermove', jump);
    // Zoom buttons, left of the minimap.
    const bx = x - 34;
    const by = Math.round(MAP_Y / 2);
    this.zoomButtons = [
      button(this, bx, by - 27, 26, 26, '+', () => this.zoomBy(ZOOM_STEP), { fontSize: 16 }).setDepth(852),
      button(this, bx, by + 1, 26, 26, '−', () => this.zoomBy(1 / ZOOM_STEP), { fontSize: 16 }).setDepth(852),
    ];
    this.drawMinimap();
    this.drawZoomButtons();
  }

  /** The zoom buttons fade at the ends of the range. */
  private drawZoomButtons(): void {
    const [zin, zout] = this.zoomButtons;
    zin?.setAlpha(this.zoom < ZOOM_MAX - 1e-6 ? 1 : 0.4);
    zout?.setAlpha(this.zoom > this.zoomMin + 1e-6 ? 1 : 0.4);
  }

  /** Terrain, fog of war, the party and the enemies it can see. */
  private drawMinimap(): void {
    const m = this.minimap;
    if (!m) return;
    const b = this.battle;
    const { g, x: ox, y: oy, scale: s } = m;
    g.clear();
    g.fillStyle(0x000000, 0.6).fillRect(ox - 3, oy - 3, b.map.width * s + 6, b.map.height * s + 6);
    g.lineStyle(1, COLORS.border, 1).strokeRect(ox - 3, oy - 3, b.map.width * s + 6, b.map.height * s + 6);
    const seen = b.rules.vision.enabled ? b.visibleTiles('player') : null;
    for (let y = 0; y < b.map.height; y++) {
      for (let x = 0; x < b.map.width; x++) {
        g.fillStyle(TERRAIN[b.map.tiles[y][x]].color, 0.9).fillRect(ox + x * s, oy + y * s, s, s);
        // Higher ground is lighter.
        const h = heightAt(b.map, { x, y });
        if (h) g.fillStyle(0xffffff, 0.16 * h).fillRect(ox + x * s, oy + y * s, s, s);
        const inSight = !seen || seen.has(key(x, y));
        const veil = b.mapped.has(key(x, y)) ? (inSight ? MAPPED_SEEN : MAPPED_FOG) : inSight ? null : b.mappable.size ? DEEP_FOG : FOG;
        if (veil) g.fillStyle(veil.color, veil.alpha).fillRect(ox + x * s, oy + y * s, s, s);
      }
    }
    for (const k of b.village) {
      const [x, y] = k.split(',').map(Number);
      g.fillStyle(0xffd166, 0.35).fillRect(ox + x * s, oy + y * s, s, s);
    }
    for (const k of this.shownBundles) {
      const [x, y] = k.split(',').map(Number);
      g.fillStyle(0xffd166, 1).fillRect(ox + x * s + s / 4, oy + y * s + s / 4, s / 2, s / 2);
    }
    for (const u of b.living()) {
      if (u.team === 'enemy' && !b.canSee('player', u)) continue;
      g.fillStyle(u.team === 'player' ? 0x8ecbff : 0xff6b6b, 1).fillRect(ox + u.x * s, oy + u.y * s, s, s);
    }
    if (m.tex) {
      g.setScale(UI_SCALE).setPosition(-(ox - 3) * UI_SCALE, -(oy - 3) * UI_SCALE);
      m.tex.clear().draw(g).render();
    }
  }

  /** The minimap's outline of what the board shows. */
  private drawMinimapView(): void {
    const m = this.minimap;
    if (!m) return;
    const k = m.scale / TILE;
    const w = Math.min(this.visW, this.battle.map.width * TILE);
    const left = (this.viewCenter.x - w / 2 - MAP_X) * k;
    // (The view can reach above the map: the outline stops at its edge.)
    const top = Math.max(0, this.viewCenter.y - this.visH / 2 - MAP_Y) * k;
    const h = Math.min(this.battle.map.height * TILE, this.viewCenter.y + this.visH / 2 - MAP_Y) - top / k;
    m.view.clear().lineStyle(1, 0xffffff, 0.9).strokeRect(m.x + left, m.y + top, w * k, h * k);
  }

  private wait(ms: number): Promise<void> {
    return new Promise((resolve) => this.time.delayedCall(ms, resolve));
  }

  private tween(config: Phaser.Types.Tweens.TweenBuilderConfig): Promise<void> {
    return new Promise((resolve) => this.tweens.add({ ...config, onComplete: () => resolve() }));
  }

  // ---- drawing ------------------------------------------------------------------------

  /** How the map is painted: huge maps at the highest resolutions a little smaller, to fit any graphics chip. */
  private painting(): MapPainting {
    const b = this.battle;
    const tile = Math.min(TILE * UI_SCALE, MAP_TEXTURE / Math.max(b.map.width, b.map.height));
    return { tile, ...(b.options.partyCanExit ? { exit: (x: number, y: number) => b.canExitAt({ x, y }) } : {}) };
  }

  /**
   * The map is painted on a canvas (terrainArt.ts) at the render resolution as the battle starts, and shown as one image.
   * Where something breaks, burns down or freezes, only that part is painted again (repaint).
   */
  private drawMap(): void {
    const { map } = this.battle;
    const canvas = paintMap(map, this.painting());
    const key = 'battle-map';
    if (this.textures.exists(key)) this.textures.remove(key);
    this.textures.addCanvas(key, canvas);
    const img = this.add.image(MAP_X, MAP_Y, key).setOrigin(0).setDisplaySize(map.width * TILE, map.height * TILE);
    img.once('destroy', () => this.textures.remove(key));
    this.onMap(img);
  }

  /** Paint the tiles that changed since the last time again (Battle.repaint). */
  private repaint(): void {
    const { map, repaint } = this.battle;
    if (!repaint.size) return;
    const texture = this.textures.get('battle-map') as Phaser.Textures.CanvasTexture;
    repaintMap(texture.getCanvas(), map, this.painting(), [...repaint].map(tileOf));
    texture.refresh();
    repaint.clear();
  }

  /**
   * Tile effects (Firestorm, Blizzard, Rain, Burning Ground, a Brutalize wind-up), each tile shown in detail by its
   * element, with what comes down on it while a storm lasts, with a rim where the effect ends, and wooden cover on fire. Put up again only when the effects change.
   */
  private drawZones(): void {
    const b = this.battle;
    // Enemy traps are hidden from the player.
    const zones = b.zones.filter((z) => b.zoneKnown(z, 'player'));
    const lines = b.burningLines();
    const sig = zones.map((z) => `${z.element}:${z.def.delayed ? 1 : 0}:${[...z.tiles].join(';')}`).join('|') + lines.map(spotKey).join(';');
    if (sig === this.zoneKey) return;
    this.zoneKey = sig;
    const g = this.zoneRims.clear();
    const tiles: EffectTile[] = [];
    // Fires that touch are one fire, whatever lit them.
    const alight = new Set(zones.flatMap((z) => (z.element === 'fire' && !z.def.delayed ? [...z.tiles] : [])));
    for (const z of zones) {
      for (const k of z.tiles) {
        const { x, y } = tileOf(k);
        // What still burns there shows through the flames.
        const tree = b.map.tiles[y][x] === 'tree';
        const look: EffectLook = z.def.delayed ? 'delayed' : z.element === 'fire' ? (tree ? 'blaze' : burnsFor(b.map, { at: { x, y } }, b.rules) ? 'wildfire' : 'fire') : z.element ?? 'arcane';
        const [px, py] = [MAP_X + x * TILE, MAP_Y + y * TILE];
        const has = (dx: number, dy: number) => (z.element === 'fire' && !z.def.delayed ? alight : z.tiles).has(key(x + dx, y + dy));
        tiles.push({ look, x, y, px, py });
        // A storm that will leave its ground burning or frozen: that's what it hurts with.
        if (z.def.leaves) tiles.push({ look: z.element === 'fire' ? 'cinders' : 'snow', x, y, px, py });
        drawEffectRim(g, look, px, py, TILE, { n: has(0, -1), s: has(0, 1), w: has(-1, 0), e: has(1, 0) });
      }
    }
    for (const { at, to } of lines) {
      const [x, y] = [Math.max(at.x, to.x), Math.max(at.y, to.y)];
      tiles.push({ look: at.x === to.x ? 'lineAcross' : 'lineDown', x, y, px: MAP_X + x * TILE, py: MAP_Y + y * TILE });
    }
    // From the back to the front: flames rise over the tile behind.
    this.zoneTiles.show(tiles.sort((p, q) => p.y - q.y), this.zoneFrame);
  }

  /**
   * Adventurers and humanoid enemies use the body art; monsters use their own figure. Each type is drawn at its own size
   * beside a person (art.scale), up to `maxScale` where room is short.
   */
  private unitFigure(u: Unit, x: number, feetY: number, height: number, maxScale = Infinity): Phaser.GameObjects.Container {
    const def = u.character.enemyType ? ENEMIES[u.character.enemyType] : null;
    height *= Math.min(maxScale, def?.art.scale ?? 1);
    if (def && def.art.kind !== 'human') return monsterFigure(this, x, feetY, height, def.id);
    // People are slimmer than monsters, so they're drawn a little taller (heads may overlap the tile above).
    return figure(this, x, feetY, height * 1.2, u.character.appearance, figureKit(u.character), { enemy: u.team === 'enemy' });
  }

  private createUnitView(u: Unit): void {
    const c = this.tileCenter(u);
    // Figure stands with its feet near the bottom of the tile; HP bar underneath.
    const fig = this.unitFigure(u, 0, FEET_Y, 52 * K);
    const statusText = text(this, -27 * K, 4 * K, '', { fontSize: '9px', fontStyle: 'bold', color: '#ffb35c', stroke: '#000000', strokeThickness: 3 }).setOrigin(0, 1);
    const hpBar = this.add.graphics();
    const container = this.onMap(this.add.container(c.x, c.y, [fig, statusText, hpBar]));
    this.views.set(u.uid, {
      container, hpBar, statusText, fig,
      // Each starts somewhere else in its idle motion, so a group doesn't move as one.
      size: (u.character.enemyType && ENEMIES[u.character.enemyType]?.art.scale) || 1,
      gait: GAITS[gaitOf(u.character.enemyType)], clock: Math.random() * 60, strides: 0, walk: 0,
    });
    this.drawHp(u);
  }

  /**
   * Idle and walking motion: pose each standing figure on its base (see gait.ts). Only the picture's position, tilt and
   * scale change, so it costs nothing more to draw. Units lower on the map stand in front of those behind them, which the
   * big ones overlap.
   */
  private animateUnits(delta: number): void {
    for (const [uid, view] of this.views) {
      const c = view.container;
      if (view.down || !c.visible) continue;
      const depth = unitDepth(c.y);
      if (c.depth !== depth) c.setDepth(depth);
      const body = view.fig.getByName(FIGURE_BODY) as Phaser.GameObjects.Container | null;
      if (!body) continue;
      const dt = Math.min(delta, 100);
      view.clock += dt / 1000;
      if (view.moving) view.strides += dt / view.gait.stepMs;
      view.walk = Phaser.Math.Clamp(view.walk + (view.moving ? dt : -dt) / 120, 0, 1);
      const p = poseOf(view.gait, view.clock, view.strides, view.walk);
      const facing = this.turnFigure(uid, view, body);
      const h = 62 * K * view.size;
      body.setPosition(p.ahead * h * facing, -p.up * h).setAngle(p.lean * facing).setScale(p.wide, p.tall);
    }
  }

  /**
   * Which way a figure looks (1: right): the party right and its enemies left, except that an engaged unit turns with its
   * opponent. Straight above or below it, it keeps looking the way it was.
   */
  private turnFigure(uid: string, view: UnitView, body: Phaser.GameObjects.Container): 1 | -1 {
    const u = this.battle.unit(uid);
    const opp = this.battle.opponentOf(u);
    const facing = opp ? (Math.sign(opp.x - u.x) as 1 | -1 | 0) || view.facing || 1 : u.team === 'enemy' ? -1 : 1;
    if (view.facing !== facing) for (const img of body.list) (img as Phaser.GameObjects.Image).setFlipX(facing < 0);
    view.facing = facing;
    return facing;
  }

  /** HP bar (green/yellow/red) with the shield as a light-blue extension, a mana bar under it (units with mana), plus status tags. */
  private drawHp(u: Unit): void {
    const view = this.views.get(u.uid);
    if (!view || view.down) return;
    const max = u.stats.health;
    const pct = u.hp / max;
    const shield = Math.min(1 - pct, this.battle.shieldOf(u) / max);
    view.hpBar.clear();
    const w = 40 * K;
    view.hpBar.fillStyle(0x000000, 0.7).fillRect(-w / 2 - 1, HP_Y, w + 2, 6);
    view.hpBar.fillStyle(pct > 0.5 ? 0x6fdc8c : pct > 0.25 ? 0xe0b44c : 0xff6b6b).fillRect(-w / 2, HP_Y + 1, w * pct, 4);
    if (this.battle.shieldOf(u) > 0) {
      view.hpBar.fillStyle(0x8ecbff).fillRect(-w / 2 + w * pct, HP_Y + 1, Math.max(2, w * shield), 4);
      view.hpBar.lineStyle(1, 0x8ecbff).strokeRect(-w / 2 - 1, HP_Y, w + 2, 6);
    }
    if (u.stats.mana > 0) {
      view.hpBar.fillStyle(0x000000, 0.7).fillRect(-w / 2 - 1, HP_Y + 6, w + 2, 4);
      view.hpBar.fillStyle(0x4d7cff).fillRect(-w / 2, HP_Y + 6, w * Math.max(0, u.mp / u.stats.mana), 3);
    }
    const tags: string[] = [];
    for (const st of u.statuses) {
      if (st.id === 'shield') continue;
      tags.push(st.stacks > 1 ? `${st.name[0]}${st.stacks}` : st.name.slice(0, 2).toUpperCase());
    }
    if (u.engagedWith) tags.push('ENG');
    if (u.overwatch) tags.push(SKILLS[u.overwatch.skillId].cone?.interrupt ? 'IC' : 'OW');
    // A human enemy that would run or surrender on its turn, as things stand.
    if (view.container.visible && wavering(this.battle, u)) tags.push('Wavering');
    view.statusText.setText(tags.join(' '));
  }

  /** Dim units that have already acted this turn. */
  private refreshUnits(): void {
    for (const u of this.battle.units) {
      // (Whoever has just fallen stays on their feet until the blow is shown: see showEvent.)
      if (u.down && this.views.get(u.uid)?.down) this.drawDown(u);
      if (!u.alive) continue;
      // Units brought in mid-battle (a summon) get their figure if they don't have one yet.
      if (!this.views.has(u.uid)) this.createUnitView(u);
      this.views.get(u.uid)?.container.setVisible(this.battle.canSee('player', u));
      const done = u.team === this.battle.phase && !this.battle.canDoMore(u);
      this.views.get(u.uid)?.container.setAlpha(done ? 0.5 : 1);
      this.drawHp(u);
    }
  }

  /**
   * A party member who fell lies where they fell, under whoever walks over them, with how long they have left; the dead
   * fade away.
   */
  private drawDown(u: Unit): void {
    const view = this.views.get(u.uid);
    if (!view || !u.down) return;
    if (!view.down) {
      view.down = true;
      view.hpBar.clear();
      this.tweens.killTweensOf(view.container);
      const c = this.tileCenter(u);
      view.container.setPosition(c.x, c.y).setScale(1).setVisible(true).setDepth(0);
      // Laid on their side across the tile, off their base, with the tag under them.
      view.fig.destroy();
      view.fig = figure(this, -24 * K, -2 * K, 58 * K, u.character.appearance, figureKit(u.character), { base: false }).setAngle(90);
      view.container.addAt(view.fig, 0);
      view.statusText.setOrigin(0.5, 1).setPosition(0, 27 * K);
      // Just above the ground layers (the rings are the last of them): the living stand over them.
      this.children.moveAbove(view.container, this.rings);
    }
    const d = u.down;
    if (d.state === 'dead') {
      if (view.container.visible && view.container.alpha > 0 && !this.tweens.isTweening(view.container)) {
        this.tweens.add({ targets: view.container, alpha: 0, duration: 600, onComplete: () => view.container.setVisible(false) });
      }
      return;
    }
    view.container.setAlpha(d.state === 'stable' ? 0.6 : 0.9);
    view.statusText.setText(d.state === 'stable' ? 'Stable' : `Bleeding ${bleedTurns(d.health)}`).setColor(d.state === 'stable' ? '#6fdc8c' : '#ff6b6b');
  }

  /** How a fallen party member is doing, for the info box ("Bleeding Out: 3 Turns Left (Health 30)"). */
  private downText(u: Unit): string {
    const d = u.down!;
    if (d.state === 'stable') return `${u.character.name} — Stabilized (Health ${d.health})`;
    const n = bleedTurns(d.health);
    return `${u.character.name} — Bleeding Out: ${n} Turn${n === 1 ? '' : 's'} Left (Health ${d.health})`;
  }

  /** The resource items still to pick up, each drawn by its look and ringed in gold. */
  private drawBundles(): void {
    const g = this.bundleLayer;
    g.clear();
    const look = this.objective?.pickups?.(this.quest ?? undefined).look ?? resourceOf(this.quest ?? undefined).look;
    for (const k of this.shownBundles) {
      const [x, y] = k.split(',').map(Number);
      const cx = MAP_X + x * TILE + TILE / 2;
      const cy = MAP_Y + y * TILE + TILE / 2;
      const r = TILE * 0.2;
      g.fillStyle(0x000000, 0.35).fillEllipse(cx, cy + r * 1.05, r * 2.4, r * 0.7);
      drawResource(g, look, cx, cy, r);
      g.lineStyle(2, 0xffd166, 0.9).strokeCircle(cx, cy, TILE * 0.4);
    }
  }

  private drawOverlay(): void {
    const g = this.overlay;
    g.clear();
    const b = this.battle;
    const fill = (p: Point, color: number, alpha: number) => {
      g.fillStyle(color, alpha).fillRect(MAP_X + p.x * TILE + 1, MAP_Y + p.y * TILE + 1, TILE - 2, TILE - 2);
    };
    const outline = (p: Point, color: number, alpha: number, inset = 3) => {
      g.lineStyle(2, color, alpha).strokeRect(MAP_X + p.x * TILE + inset, MAP_Y + p.y * TILE + inset, TILE - inset * 2, TILE - inset * 2);
    };
    const sel = this.selected;

    // Fog of war (only when vision is enabled in stats.json).
    if (b.rules.vision.enabled) {
      const seen = b.visibleTiles('player');
      // Explore: mapped tiles have a blue tint, and stay a little lighter in the fog. Neighbours in a row that look the
      // same are drawn as one strip, edge to edge, so no light shows between them.
      const look = (x: number, y: number) => (b.mapped.has(key(x, y)) ? (seen.has(key(x, y)) ? MAPPED_SEEN : MAPPED_FOG) : seen.has(key(x, y)) ? null : b.mappable.size ? DEEP_FOG : FOG);
      for (let y = 0; y < b.map.height; y++) {
        for (let x = 0; x < b.map.width; ) {
          const kind = look(x, y);
          let end = x + 1;
          while (end < b.map.width && look(end, y) === kind) end++;
          if (kind) g.fillStyle(kind.color, kind.alpha).fillRect(MAP_X + x * TILE, MAP_Y + y * TILE, (end - x) * TILE, TILE);
          x = end;
        }
      }
    }

    // Sight Overlay: where unalerted enemies the party can see are looking. Being seen there alerts them.
    const watched = b.calmSight();
    if (watched.size) {
      const color = 0xffe08a;
      for (const k of watched) {
        const [x, y] = k.split(',').map(Number);
        fill({ x, y }, color, 0.22);
        // Outline only the edge of the watched area, so overlapping enemies read as one region.
        const px = MAP_X + x * TILE;
        const py = MAP_Y + y * TILE;
        g.lineStyle(3, color, 0.9);
        if (!watched.has(key(x, y - 1))) g.lineBetween(px, py, px + TILE, py);
        if (!watched.has(key(x, y + 1))) g.lineBetween(px, py + TILE, px + TILE, py + TILE);
        if (!watched.has(key(x - 1, y))) g.lineBetween(px, py, px, py + TILE);
        if (!watched.has(key(x + 1, y))) g.lineBetween(px + TILE, py, px + TILE, py + TILE);
      }
    }

    // Threats: the tiles the enemies in sight could hit next turn, redder the more of them can. Neighbours in a row that
    // look the same are drawn as one strip.
    if (this.showThreats && b.phase === 'player' && this.mode !== 'over') {
      const danger = b.dangerMap();
      const level = (x: number, y: number) => Math.min(5, danger.get(key(x, y)) ?? 0);
      for (let y = 0; y < b.map.height; y++) {
        for (let x = 0; x < b.map.width; ) {
          const n = level(x, y);
          let end = x + 1;
          while (end < b.map.width && level(end, y) === n) end++;
          if (n) g.fillStyle(0xff2d2d, 0.12 + 0.08 * n).fillRect(MAP_X + x * TILE, MAP_Y + y * TILE, (end - x) * TILE, TILE);
          x = end;
        }
      }
    }

    // Tile effects (Firestorm, Blizzard, Rain...) are drawn on their own layer under this one.
    this.repaint();
    this.drawZones();
    this.drawMinimap();

    // Standing overwatch / intercept cones (enemy ones only when the watcher can be seen).
    for (const u of b.living()) {
      if (!u.overwatch || !b.canSee('player', u)) continue;
      const color = u.team === 'player' ? 0x8ecbff : 0xff8a8a;
      for (const k of u.overwatch.tiles) {
        const [x, y] = k.split(',').map(Number);
        fill({ x, y }, color, 0.22);
        outline({ x, y }, color, 0.35, 8);
      }
    }

    // Engagement links: a chain between engaged pairs.
    for (const u of b.living()) {
      const o = b.opponentOf(u);
      if (!o || u.uid > o.uid || !b.canSee('player', u) || !b.canSee('player', o)) continue;
      const a = this.tileCenter(u);
      const c = this.tileCenter(o);
      g.lineStyle(5, 0x000000, 0.5).lineBetween(a.x, a.y - 4, c.x, c.y - 4);
      g.lineStyle(3, 0xff9f43, 0.95).lineBetween(a.x, a.y - 4, c.x, c.y - 4);
    }

    // An inspected enemy's next turn: where it can move (orange) and what its longest-ranged attack reaches from there (red).
    const threat = this.mode === 'select' && !this.previewAction ? this.threat : null;
    if (threat) {
      for (const p of threat.attack) {
        if (threat.move.has(key(p.x, p.y))) continue;
        fill(p, 0xff4d4d, 0.2);
        outline(p, 0xff6b6b, 0.6);
      }
      for (const k of threat.move) {
        const [x, y] = k.split(',').map(Number);
        fill({ x, y }, 0xffb347, 0.3);
        outline({ x, y }, 0xffc56b, 0.9, 3);
      }
    }

    // Where the selected unit can walk (hidden while an enemy's reach is shown): a move in white, readable on any terrain, blue
    // water included, and past that (or once the movement AP is spent) where a Dash gets it, for its other 2 AP. The path of a
    // previewed move is left to the gold below.
    const marks: TileMark[] = [];
    if (this.mode === 'select' && sel && !this.previewAction && !threat) {
      const path = new Set(this.plan?.path.map((p) => key(p.x, p.y)));
      const mark = (k: string, look: MarkLook) => {
        const p = tileOf(k);
        if (!path.has(k)) marks.push({ look, px: MAP_X + p.x * TILE, py: MAP_Y + p.y * TILE });
        else {
          fill(p, look.color, look.fill);
          outline(p, look.color, look.line);
        }
      };
      for (const k of b.canMove(sel) ? this.reach.keys() : []) mark(k, MOVE_MARK);
      for (const k of this.dashes.keys()) mark(k, DASH_MARK);
    }
    this.walkMarks.show(marks);

    // A previewed move: the path in gold, the planned tile outlined.
    if (this.plan && sel && (this.mode === 'select' || this.mode === 'target')) {
      for (const p of this.plan.path) fill(p, 0xffd166, 0.22);
      outline(this.plan.tile, 0xffd166, 1, 4);
    }

    // Skill range ("attack box"): while targeting, or while hovering a skill button.
    const shown = this.mode === 'target' ? this.action : this.mode === 'select' ? this.previewAction : null;
    // Map Area: what it would add to the map, from the planned tile if there is one.
    if (shown?.mapsArea && sel) for (const k of this.asPlanned(() => b.newToMap(sel))) fill(tileOf(k), 0x7db8ff, 0.5);
    // An enemy acting out of sight (fog of war, Stealth) shows nothing: no attack box, no target.
    const caster = this.casterUid ? this.visibleCaster() : sel;
    if (shown && caster) {
      const pend = this.mode === 'target' ? this.pending : null;
      // Blitz's second target is picked from where the first dash lands, so its box is drawn around there.
      const from = pend?.from ?? this.aimFrom(caster);
      const color = isSupport(shown) ? 0x6fdc8c : 0xff6b6b;
      for (const p of b.rangeTiles(caster, shown, from)) {
        fill(p, color, 0.2);
        outline(p, color, 0.55);
      }
      // In range but the line is blocked: greyed out with a cross.
      for (const p of b.blockedTiles(caster, shown, from)) {
        fill(p, 0x000000, 0.3);
        const px = MAP_X + p.x * TILE;
        const py = MAP_Y + p.y * TILE;
        g.lineStyle(2, 0x9aa3bd, 0.6).lineBetween(px + 18 * K, py + 18 * K, px + TILE - 18 * K, py + TILE - 18 * K).lineBetween(px + TILE - 18 * K, py + 18 * K, px + 18 * K, py + TILE - 18 * K);
      }
      // Stabilize: the allies it can be used on.
      if (shown.stabilize) for (const t of b.stabilizeTargets(caster, from)) outline(t, 0x4aa3ff, 1, 4);
      const h = this.hoverTile;
      if (pend) {
        // The first pick, then the tiles to pick next: push directions (and where the push would end) or second targets.
        fill(pend.tile, 0xffd166, 0.5);
        for (const p of pend.options) outline(p, 0x4aa3ff, 0.9, 4);
        const pick = h && pend.options.find((p) => p.x === h.x && p.y === h.y);
        if (pick && pend.kind === 'push') {
          const t = b.unitAt(pend.tile.x, pend.tile.y);
          const sk = b.skillFor(caster, shown);
          if (t) {
            const end = b.pushEnd(t, { x: Math.sign(pick.x - pend.tile.x), y: Math.sign(pick.y - pend.tile.y) }, sk.push ?? 0, caster, from);
            for (const p of end.path) fill(p, 0x4aa3ff, 0.45);
          }
        } else if (pick) fill(pick, 0xffd166, 0.5);
      } else if (this.mode === 'target' && h && b.canAim(caster, shown, h, from)) {
        for (const p of b.areaTiles(caster, shown, h, from)) fill(p, 0xffd166, 0.5);
        // Where the dash ends (not for a teleport strike that lets the player pick among several tiles next).
        if (shown.charge && !(shown.teleport && b.teleportLandings(caster, h, from).length > 1)) {
          const land = b.chargeDestination(caster, h, from, shown);
          if (land) outline(land, 0x4aa3ff, 1, 6);
        }
        // Power Strike: the tile it carries through to (filled if someone stands there).
        const pierce = b.skillFor(caster, shown).pierce ? b.pierceTile(caster, h, from) : undefined;
        if (pierce) {
          outline(pierce, 0xffd166, 0.8, 4);
          if (b.pierceVictim(caster, b.skillFor(caster, shown), h, from)) fill(pierce, 0xffd166, 0.35);
        }
        // Scatter: the others it goes on to.
        const first = shown.extraTargets ? b.targetsOf(caster, shown, h, from) : [];
        if (first.length) for (const t of b.extraTargets(caster, shown, first, from)) fill(t, 0xffd166, 0.35);
      }
    }

    // The cover on the hovered tile's sides, and on those of the tile a previewed move goes to.
    if (this.mode === 'select' || this.mode === 'target') {
      for (const p of [this.hoverTile, this.plan?.tile]) if (p && TERRAIN[b.map.tiles[p.y][p.x]].moveCost !== null) this.markCover(g, p);
    }

    // (Not an unseen enemy's aim: that would give away that it's there.)
    if (this.hoverTile && !(this.casterUid && !this.visibleCaster())) {
      g.lineStyle(2, 0xffffff, 0.8).strokeRect(MAP_X + this.hoverTile.x * TILE + 1, MAP_Y + this.hoverTile.y * TILE + 1, TILE - 2, TILE - 2);
    }

    // Selection rings: gold for the commanded unit, faint for other ready units.
    this.rings.clear();
    if (b.phase === 'player' && this.mode !== 'over') {
      for (const u of b.commandableUnits()) {
        const c = this.tileCenter(u);
        const isSel = u === sel;
        this.rings.lineStyle(isSel ? 3 : 2, 0xffd166, isSel ? 1 : 0.4).strokeEllipse(c.x, c.y + FEET_Y, 46 * K, 18 * K);
      }
    } else if (this.mode !== 'over') {
      const acting = this.visibleCaster();
      if (acting) {
        const c = this.tileCenter(acting);
        this.rings.lineStyle(3, 0xff6b6b, 1).strokeEllipse(c.x, c.y + FEET_Y, 46 * K, 18 * K);
      }
    }
  }

  /** Mark the sides of a tile that have cover: a bright bar along each, with a shield on it (half full for light cover). */
  private markCover(g: Phaser.GameObjects.Graphics, p: Point): void {
    const c = this.tileCenter(p);
    for (const d of DIRS) {
      const cover = coverOn(this.battle.map, p, d);
      if (!cover) continue;
      const heavy = cover.grade === 'heavy';
      const reach = TILE / 2 - 3 * K;
      const at = { x: c.x + d.x * reach, y: c.y + d.y * reach };
      const half = TILE * 0.38;
      g.lineStyle(6 * K, 0x0a1420, 0.55).lineBetween(at.x - Math.abs(d.y) * half, at.y - Math.abs(d.x) * half, at.x + Math.abs(d.y) * half, at.y + Math.abs(d.x) * half);
      g.lineStyle(3 * K, 0x8ecbff, 1).lineBetween(at.x - Math.abs(d.y) * half, at.y - Math.abs(d.x) * half, at.x + Math.abs(d.y) * half, at.y + Math.abs(d.x) * half);
      const s = 7.5 * K;
      const shield = (k: number) => [[-1, -1], [1, -1], [1, 0.15], [0, 1.25], [-1, 0.15]].map(([x, y]) => new Phaser.Math.Vector2(at.x + x * s * k, at.y + y * s * k));
      g.fillStyle(0x0a1420, 0.95).fillPoints(shield(1.3), true);
      g.fillStyle(heavy ? 0x8ecbff : 0x35506c, 1).fillPoints(shield(1), true);
      if (!heavy) g.fillStyle(0x8ecbff, 1).fillPoints([[-1, 0.05], [1, 0.05], [1, 0.15], [0, 1.25], [-1, 0.15]].map(([x, y]) => new Phaser.Math.Vector2(at.x + x * s, at.y + y * s)), true);
    }
  }

  /** Can the party see `u` right now (not in fog of war, not Stealthed)? Its own units always. */
  private seen(u: Unit): boolean {
    return u.team === 'player' || (this.battle.canSee('player', u) && !this.battle.isStealthed(u));
  }

  /** `u`'s name for the battle log: ??? while it's hidden from the party (fog of war, Stealth). */
  private who(u: Unit): string {
    return this.seen(u) ? u.character.name : '???';
  }

  /** The unit acting now (casterUid), if the party can see it: an enemy in fog of war or Stealthed stays hidden. */
  private visibleCaster(): Unit | null {
    if (!this.casterUid) return null;
    const u = this.battle.unit(this.casterUid);
    return this.seen(u) ? u : null;
  }

  private renderTopBar(): void {
    this.topBar.removeAll(true);
    const b = this.battle;
    const mine = b.phase === 'player';
    const coming = this.objective?.coming?.(b);
    this.topBar.add(text(this, MAP_X, 8, `Round ${b.round}${coming ? ` · ${coming}` : ''}`, { color: COLORS.dim, fontSize: '13px' }));
    this.topBar.add(text(this, MAP_X, 22, mine ? 'YOUR TURN' : 'ENEMY TURN', {
      fontSize: '22px', fontStyle: 'bold', color: mine ? COLORS.info : COLORS.bad,
    }));
    if (this.objective) this.topBar.add(text(this, MAP_X, 51, this.objective.status(b, this.quest ?? undefined), { fontSize: '12px', color: objectiveMet(this.objective, b) ? COLORS.good : COLORS.gold }));
    if (this.showmatch || this.encounter) {
      const rivals = b.units.filter((u) => u.team === 'enemy');
      this.topBar.add(text(this, MAP_X, 51, `${this.showmatch ? 'Rivals' : 'Foes'} Standing: ${rivals.filter((u) => u.alive).length}/${rivals.length}`, { fontSize: '12px', color: COLORS.gold }));
    }
    const heroes = b.living('player');
    heroes.forEach((u, i) => {
      const x = MAP_X + 190 + i * 52;
      const ready = mine && u.ap > 0 && b.canDoMore(u);
      if (u.uid === this.selectedUid) this.topBar.add(this.add.rectangle(x, 36, 44, 56, COLORS.selected, 0.5).setStrokeStyle(2, COLORS.accent));
      this.topBar.add(figure(this, x, 58, 46, u.character.appearance, figureKit(u.character)).setAlpha(ready ? 1 : 0.35));
      const hit = this.add.zone(x, 36, 44, 56).setInteractive({ useHandCursor: true });
      hit.on('pointerup', () => this.selectUnit(u));
      this.topBar.add(hit);
    });
    // The fallen after them, with the turns they have left; clicking one looks at where they lie.
    const fallen = b.units.filter((u) => u.down && u.down.state !== 'dead');
    fallen.forEach((u, i) => {
      const x = MAP_X + 190 + (heroes.length + i) * 52;
      const bleeding = u.down!.state === 'bleeding';
      const n = bleedTurns(u.down!.health);
      this.topBar.add(figure(this, x, 58, 46, u.character.appearance, figureKit(u.character)).setAlpha(0.3));
      this.topBar.add(text(this, x, 38, bleeding ? `Bleeding\n${n} Turn${n === 1 ? '' : 's'}` : 'Stable', {
        fontSize: '11px', fontStyle: 'bold', align: 'center', color: bleeding ? COLORS.bad : COLORS.good, lineSpacing: -3,
      }).setOrigin(0.5));
      const hit = this.add.zone(x, 36, 44, 56).setInteractive({ useHandCursor: true });
      hit.on('pointerup', () => void this.lookAt(u));
      hit.on('pointerover', () => this.showInfo(this.downText(u)));
      this.topBar.add(hit);
    });
    if (mine) {
      // No Tab key on a phone: tapping a portrait picks that unit.
      this.topBar.add(text(this, MAP_X + 176 + (heroes.length + fallen.length) * 52, 30, usingTouch() ? 'Tap to pick' : 'Tab: next', { color: COLORS.dim, fontSize: '12px' }));
    }
    // Threats, under the button for leaving.
    if (!this.allClear) {
      this.topBar.add(button(this, MAP_X + this.viewW - 96, 40, 96, 26, 'Threats', () => this.toggleThreats(), {
        fontSize: 12, selected: this.showThreats,
        onHover: () => this.showInfo(`Shade every tile the enemies you can see could hit on their next turn, redder where more of them can${usingTouch() ? '' : ' (T)'}. Enemies that are engaged only threaten their opponent.`),
      }));
    }
    // The area is clear: leave at once (the battle is won), giving up what's left of the job and whoever is still bleeding.
    if (this.allClear) {
      this.topBar.add(button(this, MAP_X + this.viewW - 96, 9, 96, 28, 'Leave Now', () => this.leaveNow(), {
        fontSize: 13, enabled: this.mode === 'select' || this.mode === 'target',
        onHover: () => this.showInfo(`No enemy is left: leave the area now.${this.objective ? ' The quest is scored on what was done.' : ''}${this.fallenWarning()}`),
      }));
      return;
    }
    if (!b.options.partyCanExit) {
      this.topBar.add(button(this, MAP_X + this.viewW - 96, 9, 96, 28, this.showmatch ? 'Forfeit' : 'Retreat', () => this.retreat(), {
        fontSize: 13, enabled: this.mode === 'select' || this.mode === 'target',
      }));
      return;
    }
    // Leaving: each party member walks to the map edge and leaves from there.
    const u = this.selected;
    const interactive = this.mode === 'select' || this.mode === 'target';
    const can = !!u && interactive && b.canExit(u);
    const label = can ? 'Leave the Area' : !u || !b.canExitAt(u) ? (b.options.exits ? 'Not at the Exit' : 'Not at the Edge') : u.engagedWith ? 'Engaged' : 'No AP Left';
    this.topBar.add(button(this, MAP_X + this.viewW - 96, 9, 96, 28, label, () => this.leaveArea(), {
      fontSize: 12, enabled: can,
      onHover: () => this.showInfo('Leave the battle with this unit (1 AP): walk to the edge of the map first. Once everyone still standing has left, the battle ends and the quest is scored on what was done.'),
    }));
  }

  private renderSidebar(): void {
    this.renderSkillBar();
    this.sidebar.removeAll(true);
    const S = this.sidebar;
    const b = this.battle;
    const u = this.selected ?? this.visibleCaster();
    S.add(panel(this, SIDE_X, 16, SIDE_W, 160));
    if (u) {
      S.add(this.unitFigure(u, SIDE_X + 28, 64, 46, 1));
      S.add(text(this, SIDE_X + 52, 24, u.character.name, { fontSize: '17px' }));
      const about = `Lv ${u.character.level} · ${weaponName(u.character) || (u.character.enemyType ? 'Monster' : '')}`;
      const line = text(this, SIDE_X + 52, 46, about, { color: u.team === 'enemy' ? COLORS.bad : COLORS.dim, fontSize: '12px' });
      S.add(line);
      // Enemies are in red, and say so where there's room beside a long weapon name.
      if (u.team === 'enemy' && line.setText(`${about} (enemy)`).width > SIDE_W - 60) line.setText(about);
      fitLine(line, SIDE_W - 60, `Lv ${u.character.level} · ${weaponName(u.character, true)}`);
      S.add(statGrid(this, SIDE_X + 10, 66, this.statCells(u, true), STAT_GRID));
      // What's in effect on it, above the AP line: smaller when there's a lot, then cut short (hovering the unit shows it all).
      const effects = text(this, SIDE_X + 10, 66 + STAT_GRID_H + 3, this.unitEffects(u), { fontSize: '12px', lineSpacing: 3, wordWrap: { width: SIDE_W - 20 } });
      const room = (u.team === 'player' && b.phase === 'player' ? 155 : 174) - effects.y;
      for (const size of [11, 10]) if (effects.height > room) effects.setLineSpacing(0).setFontSize(size);
      for (let lines = effects.getWrappedText(); effects.height > room && lines.length > 1; lines = lines.slice(0, -1)) effects.setText(`${lines.slice(0, -1).join('\n').replace(/,?\s*$/, '')}…`);
      S.add(effects);
      if (u.team === 'player' && b.phase === 'player') {
        const done = !b.canDoMore(u);
        const status = done ? 'Done This Turn' : u.ap === 0 ? 'Out of AP — Free Action Available'
          : u.bonusMove ? `Free Move${u.ap > 1 ? ` and ${u.ap - 1} AP Left` : ''}` : u.moved ? `${u.ap} AP Left` : u.ap < AP_PER_TURN ? `${u.ap} AP Left: Move or Act` : this.plan ? 'Previewing a Move' : b.opponentOf(u) ? 'Ready: Circle + Act' : 'Ready: Move + Act';
        const pips = `${'●'.repeat(u.ap)}${'○'.repeat(Math.max(0, AP_PER_TURN - u.ap))}`;
        S.add(text(this, SIDE_X + 10, 156, `AP ${pips}  ${status}`, { fontSize: '12px', color: done ? COLORS.dim : COLORS.good }));
      }
    }

    if (b.phase !== 'player' || this.mode === 'over') {
      S.add(text(this, SIDE_X + SIDE_W / 2, 230, this.mode === 'over' ? '' : 'Enemy Turn…', { color: COLORS.dim }).setOrigin(0.5));
      return;
    }
    const interactive = this.mode === 'select' || this.mode === 'target';
    const y = 184;
    // While someone is bleeding out, a third button: Stabilize. An engaged unit can't kneel by them: it has Disengage
    // beside Confirm Move or Undo Move instead (it can still circle its opponent).
    const engaged = !!u && u.team === 'player' && !!b.opponentOf(u);
    const bleeding = u && u.team === 'player' && !engaged ? b.bleeding() : [];
    const cols = bleeding.length || engaged ? 3 : 2;
    const w = (SIDE_W - SIDE_BTN_GAP * (cols - 1)) / cols;
    const fontSize = cols === 3 ? 11 : 14;
    if (u && u.team === 'player') {
      const canAct = interactive && b.canAct(u);
      const opp = b.opponentOf(u);
      if (opp) {
        S.add(button(this, SIDE_X, y, w, 30, 'Disengage', () => void this.disengageUnit(), {
          enabled: canAct, fontSize, fill: COLORS.fillAmber,
          onHover: () => {
            const dmg = b.previewHits(opp, b.basicAttack(opp), u).reduce((a, c) => a + c, 0);
            const pin = b.passives(opp).find((p) => p.opportunityPin);
            const after = pin ? `${pin.name}: it also Staggers you and takes your movement AP if you haven't moved yet.` : 'You can then move and act normally.';
            this.showInfo(`Break away from ${opp.character.name}. They get a free ${b.basicAttack(opp).name} (~${dmg} dmg). ${after}`);
          },
        }));
      }
      const moveX = opp ? SIDE_X + w + SIDE_BTN_GAP : SIDE_X;
      if (this.plan) {
        S.add(button(this, moveX, y, w, 30, cols === 3 ? 'Confirm' : 'Confirm Move', () => void this.confirmMove(), {
          enabled: interactive, fontSize, fill: COLORS.fillGo, selected: true,
          onHover: () => this.showInfo(usingTouch()
            ? 'Make the planned move (or tap the tile again). Until then nothing happens and nothing new is revealed. Tapping the unit cancels it.'
            : 'Make the planned move (or click the tile again, or press Enter). Until then nothing happens and nothing new is revealed. Right-click / Esc cancels it.'),
        }));
      } else {
        S.add(button(this, moveX, y, w, 30, `${cols === 3 ? 'Undo' : 'Undo Move'} (${b.undosLeft.player})`, () => this.undoMove(), {
          enabled: interactive && b.canUndoMove(u), fontSize,
          onHover: () => {
            const why = b.undoBlockReason(u);
            this.showInfo(`Take back this unit's move (${b.undosLeft.player} of ${UNDO_LIMIT} undos left this battle).${why ? `\nCan't undo: ${why}` : ''}\nA move that spots an enemy or reveals more than ${UNDO_REVEAL_TILES} new tiles can't be undone.`);
          },
        }));
      }
      if (bleeding.length) {
        const id = this.stabilizeId(u);
        const near = id ? b.stabilizeTargets(u, this.aimFrom(u)) : [];
        S.add(button(this, SIDE_X + w + SIDE_BTN_GAP, y, w, 30, 'Stabilize', () => this.stabilize(), {
          enabled: interactive && !!id && near.length > 0 && this.canPick(u, id), fontSize, fill: COLORS.fillGo,
          onHover: () => this.showInfo(`${near.length ? `Stop ${near.length > 1 ? "an ally's" : `${near[0].character.name}'s`} bleeding.${this.plan ? ' The unit makes the planned move first.' : ''} It ends this unit's turn.`
            : 'Stand next to an ally who is bleeding out to stabilize them. It ends the unit\'s turn.'}\n${bleeding.map((t) => this.downText(t)).join('\n')}`),
        }));
      }
    }
    // Explore: Map Area, with how much of the area it would add from here (or from the planned tile).
    if (b.mappable.size) {
      const id = u && u.team === 'player' ? this.mapId(u) : undefined;
      const more = u && id ? this.asPlanned(() => b.newToMap(u)).length : 0;
      const share = (100 * more) / b.mappable.size;
      const label = !u || !id ? 'Map Area' : more ? `Map Area (${SKILLS[id].ap} AP): +${share < 1 ? share.toFixed(1) : Math.round(share)}%` : 'Nothing New to Map Here';
      S.add(button(this, SIDE_X, y + MAP_ROW, SIDE_W, 30, label, () => this.mapArea(), {
        enabled: interactive && !!u && !!id && this.canPick(u, id), fontSize: 14, fill: COLORS.fillGo,
        onHover: () => {
          this.showInfo(`Put every tile this unit can see on the map (${more} new one${more === 1 ? '' : 's'}${this.plan ? ' from the planned tile' : ''}, in blue).${this.plan ? ' The unit makes the planned move first.' : ''}${usingTouch() ? '' : ' (M)'}`);
          if (this.mode !== 'select' || !id) return;
          this.previewAction = SKILLS[id];
          this.drawOverlay();
        },
        onOut: () => {
          if (!this.previewAction?.mapsArea) return;
          this.previewAction = null;
          this.drawOverlay();
        },
      }));
    }
    // Ends the whole team's turn (there is no per-unit turn order to wait in).
    const endW = u && u.team === 'player' ? w : SIDE_W;
    const endX = SIDE_X + SIDE_W - endW;
    S.add(button(this, endX, y, endW, 30, 'End Turn', () => this.endPlayerPhase(), {
      enabled: interactive, fill: COLORS.fillDanger, fontSize,
      // Lit once nobody has the AP for another attack (they may still have one to spare).
      selected: interactive && b.commandableUnits().every((x) => x.ap < 2),
      onHover: () => this.showInfo('End your turn. Units that have not acted give up their action, and the enemy moves next.'),
    }));
  }

  /** The unit's Stabilize skill. */
  private stabilizeId(u: Unit): string | undefined {
    return this.battle.skillIds(u).find((id) => SKILLS[id].stabilize);
  }

  /** The Stabilize button: on the one ally in reach at once, or pick between several. */
  private stabilize(): void {
    const u = this.selected;
    const id = u && this.stabilizeId(u);
    if (!u || !id || this.dialogOpen) return;
    const near = this.battle.stabilizeTargets(u, this.aimFrom(u));
    if (!near.length) return;
    this.selectAction(id);
    const spots = new Set(near.map((t) => key(t.x, t.y)));
    if (spots.size === 1 && this.mode === 'target' && this.action) void this.useSkill(u, this.action, { x: near[0].x, y: near[0].y });
  }

  /** The unit's Map Area skill. */
  private mapId(u: Unit): string | undefined {
    return this.battle.skillIds(u).find((id) => SKILLS[id].mapsArea);
  }

  /** The Map Area button (M): use it at once, after the planned move if there is one. */
  private mapArea(): void {
    const u = this.selected;
    const id = u && this.battle.mappable.size ? this.mapId(u) : undefined;
    if (!u || !id || this.dialogOpen || (this.mode !== 'select' && this.mode !== 'target') || !this.canPick(u, id)) return;
    this.selectAction(id);
    if (this.mode === 'target' && this.action) void this.useSkill(u, this.action, this.aimFrom(u));
  }

  // ---- skill bar ----------------------------------------------------------------------

  /** The player unit whose skills are on the bar. */
  private get barUnit(): Unit | null {
    const u = this.selected;
    return u && u.team === 'player' && u.alive ? u : null;
  }

  private slotRect(i: number): { x: number; y: number } {
    return { x: MAP_X + i * (SLOT_W + SLOT_GAP), y: BAR_Y };
  }

  /** Bar slots 1-0 for the selected unit (drag a slot onto another to swap them; ◀ ▶ or [ ] change page). */
  private renderSkillBar(): void {
    this.bar.removeAll(true);
    const B = this.bar;
    const b = this.battle;
    const u = this.barUnit;
    const layout = u ? skillBarLayout(u.character) : Array<string | null>(BAR_PAGE).fill(null);
    // While dragging, an empty page past the end is available to drop onto.
    if (this.barDrag?.dragging) layout.push(...Array<string | null>(BAR_PAGE).fill(null));
    const pages = layout.length / BAR_PAGE;
    this.barPage = Math.min(this.barPage, pages - 1);
    const interactive = (this.mode === 'select' || this.mode === 'target') && b.phase === 'player';
    for (let i = 0; i < BAR_PAGE; i++) {
      const index = this.barPage * BAR_PAGE + i;
      const id = layout[index];
      const s = id ? (u ? b.skillFor(u, SKILLS[id]) : SKILLS[id]) : null;
      const { x, y } = this.slotRect(i);
      // Quick Cast switched on and unused: it shows Cancel (a refund) instead of its cooldown.
      const cancellable = !!(u && id && b.isCancellable(u, SKILLS[id]));
      const cd = u && id && !cancellable ? u.cooldowns[id] ?? 0 : 0;
      const usable = !!(u && id && interactive && this.canPick(u, id));
      // A toggle that's on (Arcane Weapon) stays highlighted.
      const toggledOn = !!(u && s?.toggleStatus && b.isToggledOn(u, s.toggleStatus));
      const selected = !!(id && this.mode === 'target' && this.action?.id === id) || toggledOn;
      const bg = this.add.rectangle(x, y, SLOT_W, SLOT_H, selected ? COLORS.selected : s ? (usable ? COLORS.panelLight : COLORS.panelDeep) : COLORS.panelDeep)
        .setOrigin(0).setStrokeStyle(2, selected ? COLORS.accent : usable ? COLORS.border : COLORS.borderInner);
      B.add(bg);
      // Hotkey in the bottom-left corner.
      B.add(text(this, x + 3, y + SLOT_H - 2, String((i + 1) % 10), { fontSize: '10px', color: COLORS.gold }).setOrigin(0, 1));
      if (s && u) {
        // The skill's name along the top (two lines at most: a longer one drops a size), its icon under it.
        const name = text(this, x + SLOT_W / 2, y + 2, s.name, {
          fontSize: '10px', color: usable ? COLORS.text : COLORS.faint, fontStyle: 'bold', align: 'center', wordWrap: { width: SLOT_W - 4 }, lineSpacing: -3,
        }).setOrigin(0.5, 0);
        if (name.getWrappedText().length > 2) name.setFontSize(8);
        B.add(name);
        // Limited use (Heal): uses left this battle, beside the icon.
        const left = id ? b.usesLeft(u, id) : undefined;
        const icon = skillIconImage(this, x + SLOT_W / 2, y + 38, 22, id!, weaponOf(u.character)?.id, usable ? COLORS.text : COLORS.faint);
        if (icon) B.add(icon);
        if (left !== undefined) B.add(text(this, x + SLOT_W - 3, y + 38, `${left}/${b.def(u!, id!).uses}`, { fontSize: '10px', color: left === 0 ? COLORS.bad : COLORS.gold, fontStyle: 'bold' }).setOrigin(1, 0.5));
        // On cooldown: the icon is shaded, with the turns left over it.
        if (cd > 0) {
          B.add(this.add.rectangle(x + SLOT_W / 2, y + 38, 26, 24, 0x000000, 0.55));
          B.add(text(this, x + SLOT_W / 2, y + 38, String(cd), { fontSize: '15px', color: COLORS.bad, fontStyle: 'bold' }).setOrigin(0.5));
        }
        // Nothing to fire until it's reloaded (Hand Bow Shot).
        if (u.empty?.includes(id!)) {
          B.add(this.add.rectangle(x + SLOT_W / 2, y + 38, SLOT_W - 8, 15, 0x000000, 0.8));
          B.add(text(this, x + SLOT_W / 2, y + 38, 'Empty', { fontSize: '11px', color: '#ffb0a0', fontStyle: 'bold' }).setOrigin(0.5));
        }
        // Gone with the dagger it threw (Dagger Throw, Quick Attack).
        if (b.isThrown(u, id!)) {
          B.add(this.add.rectangle(x + SLOT_W / 2, y + 38, SLOT_W - 8, 15, 0x000000, 0.8));
          B.add(text(this, x + SLOT_W / 2, y + 38, 'Thrown', { fontSize: '11px', color: '#ffb0a0', fontStyle: 'bold' }).setOrigin(0.5));
        }
        // AP along the bottom as icons, mana in blue at the bottom right: what it costs this unit now
        // (Quick Cast and In the Zone lower it).
        const cost = b.apCost(u, s);
        const mana = this.asPlanned(() => b.skillMana(u, s));
        const by = y + SLOT_H - 8;
        // Quick Cast is on: costs it lowers (2 or 3 AP down to 1) are highlighted green.
        const quickened = !toggledOn && !cancellable && cost === 1 && s.ap > 1;
        if (quickened) B.add(this.add.rectangle(x + SLOT_W / 2, by, 22, 12, 0x6fdc8c, 0.22).setStrokeStyle(1, 0x6fdc8c, 0.8));
        if (cancellable || toggledOn) {
          B.add(text(this, x + SLOT_W / 2, by, cancellable ? 'Cancel' : 'On', { fontSize: '10px', color: toggledOn ? COLORS.good : COLORS.dim, fontStyle: 'bold' }).setOrigin(0.5));
        } else {
          // (Clear of a three-digit mana cost.)
          B.add(apIcon(this, x + SLOT_W / 2 - (mana >= 100 && !toggledOn ? 6 : 0), by, cost, quickened ? 0x6fdc8c : hex(usable ? COLORS.text : COLORS.faint)));
        }
        if (mana && !toggledOn) B.add(text(this, x + SLOT_W - 3, y + SLOT_H - 2, String(mana), { fontSize: '11px', color: COLORS.info, fontStyle: 'bold' }).setOrigin(1, 1));
      }
      bg.setInteractive({ useHandCursor: !!s });
      bg.on('pointerdown', (p: Phaser.Input.Pointer) => {
        if (p.rightButtonDown() || !u || !id) return;
        this.barDrag = { from: index, x: p.x, y: p.y, dragging: false };
      });
      bg.on('pointerover', () => {
        if (this.barDrag?.dragging || !s || !u) return;
        this.showSkillInfo(u, id!);
        if (this.mode === 'select' && usable) {
          this.previewAction = this.battle.def(u, id!);
          this.drawOverlay();
        }
      });
      bg.on('pointerout', () => {
        if (this.previewAction) {
          this.previewAction = null;
          this.drawOverlay();
        }
      });
    }
    // Page controls to the right of the slots.
    const px = MAP_X + BAR_PAGE * (SLOT_W + SLOT_GAP);
    const pw = BOARD_W - BAR_PAGE * (SLOT_W + SLOT_GAP);
    B.add(button(this, px, BAR_Y, pw, 22, '▲', () => this.flipPage(-1), { fontSize: 11, enabled: !!u && this.barPage > 0 }));
    B.add(text(this, px + pw / 2, BAR_Y + SLOT_H / 2, `${this.barPage + 1}/${pages}`, { fontSize: '11px', color: COLORS.dim }).setOrigin(0.5));
    B.add(button(this, px, BAR_Y + SLOT_H - 22, pw, 22, '▼', () => this.flipPage(1), { fontSize: 11, enabled: !!u && this.barPage < pages - 1 }));
  }

  private showSkillInfo(u: Unit, id: string): void {
    const b = this.battle;
    const s = b.skillFor(u, SKILLS[id]);
    const raw = b.def(u, id);
    const cd = u.cooldowns[id] ?? 0;
    const interactive = (this.mode === 'select' || this.mode === 'target') && b.phase === 'player';
    const usable = interactive && this.canPick(u, id);
    const why = !interactive || usable ? '' : u.bonusMove && !b.canPay(u, raw) ? "\nHit and Run's free move: only walking, or a Movement, Leap or Teleport skill." : this.plan && b.canUseSkill(u, id) ? "\nCan't follow the planned move (not enough AP left after it)." : u.mp < b.skillMana(u, s) ? `\nNot enough mana (${u.mp}/${b.skillMana(u, s)}).`
      : !b.canAct(u) ? '\nThis unit\'s turn is over.' : !b.canPay(u, s) ? '\nNot enough AP.' : '';
    const load = b.isThrown(u, id) ? '\nThe dagger has been thrown: not again this battle.' : u.empty?.includes(id) ? '\nEmpty: Reload to shoot again.' : s.loads && !u.empty?.includes(s.loads) ? `\n${SKILLS[s.loads].name} is loaded already.` : '';
    const modeLine = raw.modes ? `\nBow Mode: ${b.modeName(u)} (Switch Mode changes it)` : raw.switchMode && b.modesOf(u) ? `\nNow: ${b.modeName(u)}. Next: ${SKILLS[b.modesOf(u)![(u.weaponMode + 1) % b.modesOf(u)!.length]].modeName}` : '';
    const left = b.usesLeft(u, id);
    const uses = left === undefined ? '' : left === 0 ? '\nNo uses left this battle.' : `\n${left} of ${raw.uses} uses left this battle.`;
    const cancel = b.isCancellable(u, raw) ? `\nOn this turn. Use again to cancel: refunds ${b.skillMana(u, raw)} mana and the cooldown.` : '';
    const cost = this.asPlanned(() => b.skillMana(u, s));
    const because = [b.manaCost(u, 100) !== 100 ? 'Amplify' : '', this.asPlanned(() => b.manaflow(u, s)) ? 'Manaflow' : ''].filter(Boolean).join(', ');
    const burn = s.mana && cost !== s.mana ? `\n${because}: Costs ${cost} Mana` : '';
    this.showInfo(`${s.name}\n${skillStatText(s)}${burn}${modeLine}${cancel || (cd > 0 ? `\nReady ${cd === 1 ? 'next turn' : `in ${cd} turns`}.` : '')}${uses}${load}${why}`);
  }

  /** Page up/down. While dragging a skill, ▼ past the last page opens an empty one to drop it on. */
  private flipPage(delta: number): void {
    const u = this.barUnit;
    if (!u) return;
    const pages = skillBarLayout(u.character).length / BAR_PAGE;
    const last = this.barDrag?.dragging ? pages : pages - 1; // while dragging, one empty page past the end
    this.barPage = Math.max(0, Math.min(last, this.barPage + delta));
    this.renderSkillBar();
  }

  /** Hotkey or click: pick that slot's skill (pressing it again while aiming cancels). */
  private useSlot(index: number): void {
    const u = this.barUnit;
    if (!u || this.dialogOpen) return;
    const id = skillBarLayout(u.character)[index];
    if (!id) return;
    if (this.mode === 'target' && this.action?.id === id) return this.cancel();
    if ((this.mode === 'select' || this.mode === 'target') && this.canPick(u, id)) this.selectAction(id);
  }

  private slotAt(p: Phaser.Input.Pointer): number | 'up' | 'down' | null {
    const wp = this.cameras.main.getWorldPoint(p.x, p.y);
    if (wp.y < BAR_Y || wp.y > BAR_Y + SLOT_H) return null;
    const i = Math.floor((wp.x - MAP_X) / (SLOT_W + SLOT_GAP));
    if (i >= 0 && i < BAR_PAGE && wp.x - MAP_X - i * (SLOT_W + SLOT_GAP) <= SLOT_W) return i;
    if (i >= BAR_PAGE && wp.x <= MAP_X + BOARD_W) return wp.y < BAR_Y + SLOT_H / 2 ? 'up' : 'down';
    return null;
  }

  private onBarDragMove(p: Phaser.Input.Pointer): void {
    const d = this.barDrag;
    if (!d) return;
    if (!d.dragging && Math.hypot(p.x - d.x, p.y - d.y) > 6 * UI_SCALE) {
      d.dragging = true;
      const u = this.barUnit;
      const id = u ? skillBarLayout(u.character)[d.from] : null;
      d.ghost = text(this, 0, 0, id ? SKILLS[id].name : '', {
        fontSize: '12px', backgroundColor: `#${COLORS.selected.toString(16).padStart(6, '0')}`, padding: { x: 6, y: 4 },
      }).setDepth(1000).setOrigin(0.5);
    }
    if (!d.dragging || !d.ghost) return;
    const wp = this.cameras.main.getWorldPoint(p.x, p.y);
    d.ghost.setPosition(wp.x, wp.y - 18);
    // Hovering the page arrows while dragging flips the page (to move a skill to another page).
    const over = this.slotAt(p);
    const now = this.time.now;
    if ((over === 'up' || over === 'down') && now - (d.flipped ?? 0) > 600) {
      d.flipped = now;
      this.flipPage(over === 'up' ? -1 : 1);
    }
  }

  private onBarDragEnd(p: Phaser.Input.Pointer): void {
    const d = this.barDrag;
    if (!d) return;
    this.barDrag = null;
    d.ghost?.destroy();
    const over = this.slotAt(p);
    const u = this.barUnit;
    if (!u) return;
    if (!d.dragging) {
      // A plain click on a slot uses it.
      if (typeof over === 'number' && this.barPage * BAR_PAGE + over === d.from) this.useSlot(d.from);
      return;
    }
    if (typeof over === 'number') {
      const to = this.barPage * BAR_PAGE + over;
      if (to !== d.from) {
        swapBarSlots(u.character, d.from, to);
        if (!this.demo) markDirty();
      }
    }
    this.renderSkillBar();
  }

  /** "click", or "tap" for a player using touch. */
  private get clickWord(): string {
    return usingTouch() ? 'tap' : 'click';
  }

  /** How to back out of aiming: "right-click / Esc to cancel", or by touch "tap off the highlighted tiles to cancel". */
  private backHint(what: 'cancel' | 'go back'): string {
    return usingTouch() ? `tap off the highlighted tiles to ${what}` : `right-click / Esc to ${what}`;
  }

  /** Statuses, engagement, bow mode and (enemies) skills: the line under a unit's stat grid. */
  private unitEffects(u: Unit): string {
    const b = this.battle;
    const effects = u.statuses.map((s) => (s.id === 'shield' ? `Shield ${s.amount} (${s.turns}t)`
      : STATUSES[s.id]?.decay ? `${s.name} (${s.stacks})` // loses a stack each turn
        : `${s.name}${s.stacks > 1 ? ` x${s.stacks}` : ''}${deepText(s)} (${Number.isFinite(s.turns) ? `${s.turns}t` : 'on'})`));
    if (u.overwatch) effects.push(`Watching: ${SKILLS[u.overwatch.skillId].name}`);
    if (b.manaflow(u)) effects.push('Manaflow: Next Spell -25% Mana');
    const opp = b.opponentOf(u);
    if (opp) effects.push(`Engaged with ${opp.character.name}`);
    const crowd = Math.round(this.asPlanned(() => b.crowding(u)) * 100);
    if (crowd) effects.push(`Crowded: -${crowd}% Attack`);
    if (wavering(b, u)) effects.push('Wavering (would flee or surrender on its turn)');
    const mode = b.modeName(u);
    if (mode) effects.push(`Bow Mode: ${mode}${b.activeMode(u) !== u.weaponMode ? ` (${b.modeName(u, b.activeMode(u))} while engaged)` : ''}`);
    const tags = b.unitTags(u).map((t) => UNIT_TAGS[t]?.name ?? t);
    if (tags.length) effects.push(`Tags: ${tags.join(', ')}`);
    const passives = b.passives(u).map((p) => p.name);
    if (passives.length) effects.push(`Passives: ${passives.join(', ')}`);
    // (An enemy's with what they cost it: whether it can still pay shows beside its Health.)
    if (u.team === 'enemy') effects.push(`Skills: ${b.skillIds(u).map((id) => {
      const mana = b.skillMana(u, b.def(u, id));
      return `${b.skillFor(u, SKILLS[id]).name}${mana ? ` (${mana} MP)` : ''}`;
    }).join(', ')}`);
    return effects.join(', ');
  }

  /** What `fn` works out, with the selected unit on the tile its previewed move would take it to (if there is one). */
  private asPlanned<T>(fn: () => T): T {
    const u = this.selected;
    return u && this.plan ? this.battle.asIfAt(u, this.plan.tile, fn) : fn();
  }

  /**
   * A unit's battle stats for the icon grid, always in the same slots: HP, MP, Move / P.Atk, M.Atk, Vision (with fog
   * of war) / Armor, Res. Stats raised by statuses or terrain are green, lowered ones red. While a move is
   * previewed, they're what it would make of them (Spacing). `tips`: hovering a cell explains the stat in the info box.
   */
  private statCells(u: Unit, tips: boolean): (StatCell | null)[] {
    const b = this.battle;
    const cell = (k: StatKey): StatCell => {
      const v = this.asPlanned(() => b.stat(u, k));
      const base = u.stats[k];
      return { stat: k, value: statText(k, v), color: v > base ? COLORS.good : v < base ? COLORS.bad : undefined, onHover: tips ? () => this.showInfo(this.statTip(u, k)) : undefined };
    };
    const tip = (k: StatKey) => (tips ? () => this.showInfo(this.statTip(u, k)) : undefined);
    const shield = b.shieldOf(u);
    return [
      { stat: 'health', value: `${u.hp}/${u.stats.health}${shield ? ` +${shield}` : ''}`, color: u.hp < u.stats.health * 0.35 ? COLORS.bad : undefined, onHover: tip('health') },
      u.stats.mana > 0 ? { stat: 'mana', value: `${u.mp}/${u.stats.mana}`, onHover: tip('mana') } : { stat: 'mana', value: '—', color: COLORS.dim, onHover: tip('mana') },
      cell('movement'),
      cell('pAtk'),
      cell('mAtk'),
      b.rules.vision.enabled ? cell('vision') : null,
      cell('defense'),
      cell('resist'),
      this.penCell(u, tips),
    ];
  }

  /** Penetration ("50% | 10"), if the unit has any: Physical, else Magical (the tooltip lists both). */
  private penCell(u: Unit, tips: boolean): StatCell | null {
    const b = this.battle;
    const s = Object.fromEntries((['pPen', 'pPenPct', 'mPen', 'mPenPct'] as const).map((k) => [k, b.stat(u, k)])) as Pick<Stats, 'pPen' | 'pPenPct' | 'mPen' | 'mPenPct'>;
    const physical = penText(s, 'physical');
    const magical = penText(s, 'magical');
    if (!physical && !magical) return null;
    const both = penLine(s, '\n');
    const tip = `${both}\nPenetration: your damage of that type ignores this much Armor (the percent first, then the flat amount; never below 0 Armor).`;
    return { stat: physical ? 'pPen' : 'mPen', value: (physical || magical).replace(/^[PM]\.Pen: /, ''), onHover: tips ? () => this.showInfo(tip) : undefined };
  }

  /** What a stat is and where the unit's current amount comes from (base, terrain, statuses). */
  private statTip(u: Unit, k: StatKey): string {
    const b = this.battle;
    const info = STAT_INFO[k];
    if (k === 'health' || k === 'mana') {
      const shield = k === 'health' ? b.shieldOf(u) : 0;
      return `${info.name}: ${k === 'health' ? u.hp : u.mp}/${u.stats[k]}${shield ? ` +${shield} Shield` : ''}\n${info.description}`;
    }
    const v = this.asPlanned(() => b.stat(u, k));
    const base = u.stats[k];
    // Injury and the crowd around it (Spacing) take a percentage of what everything else leaves (Battle.stat).
    const hurt = k === 'movement' ? b.injury(u) : k === 'pAtk' || k === 'mAtk' ? this.asPlanned(() => b.crowding(u)) : 0;
    const fromStatuses = Math.round((v / (1 - hurt) - base) * 10) / 10;
    const signed = (n: number) => `${n > 0 ? '+' : ''}${n}`;
    const parts = [`Base ${base}`, Math.abs(fromStatuses) > 0.1 ? `${k === 'vision' && this.asPlanned(() => b.onHighGround(u)) ? 'High Ground and Statuses' : 'Statuses'} ${signed(fromStatuses)}` : '', hurt >= 0.005 ? `${k === 'movement' ? 'Injury' : 'Crowded'} -${Math.round(hurt * 100)}%` : ''].filter(Boolean);
    const pct = statEffectPct(k, v);
    const effect = pct === null ? '' : k === 'defense'
      ? `Takes ${Math.abs(pct)}% ${pct >= 0 ? 'less' : 'more'} damage.` : `${pct}% chance to shrug off each debuff.`;
    return [`${info.name}: ${statText(k, v)}`, parts.length > 1 ? parts.join(' · ') : '', effect, info.description].filter(Boolean).join('\n');
  }

  /**
   * Fill the info box: `head` text, then (for a hovered unit) its stat grid and status line. Every info-box update
   * goes through here so a unit's grid never lingers under other text.
   */
  private showInfo(head: string, u?: Unit): void {
    this.hoverText.setText(this.infoPrefix + head);
    this.hoverGrid?.destroy();
    this.hoverGrid = null;
    this.hoverTail.setText('');
    if (!u) return;
    const y = this.hoverText.y + this.hoverText.height + 3;
    this.hoverGrid = statGrid(this, SIDE_X + 10, y, this.statCells(u, false), STAT_GRID);
    this.hoverTail.setY(y + STAT_GRID_H + 2).setText(this.unitEffects(u));
  }

  private refresh(): void {
    this.refreshUnits();
    this.renderTopBar();
    this.renderSidebar();
    this.drawOverlay();
  }

  /** Add a line to the battle log. The log keeps the whole battle; scroll it with the wheel or the bar. */
  private addLog(line: string): void {
    this.log.push(line);
    const atEnd = this.logList.atEnd();
    const items = this.log.map((l, i) => {
      const t = text(this, 0, 0, l, {
        fontSize: '12px', color: i === this.log.length - 1 ? COLORS.text : COLORS.dim, wordWrap: { width: SIDE_W - 30 },
      });
      return { obj: this.add.container(0, 0, [t]), height: t.height };
    });
    this.logList.setItems(items, atEnd ? 'end' : 'keep');
  }

  private async banner(label: string, color: string): Promise<void> {
    const t = text(this, MAP_X + this.viewW / 2, MAP_Y + this.viewH / 2, label, {
      fontSize: '44px', fontStyle: 'bold', color, stroke: '#000000', strokeThickness: 6,
    }).setOrigin(0.5).setDepth(900).setAlpha(0);
    this.tweens.add({ targets: t, alpha: 1, duration: 200, yoyo: true, hold: 600, onComplete: () => t.destroy() });
    await this.wait(700);
  }

  // ---- player turn ---------------------------------------------------------------------

  private async startPlayerPhase(events: BattleEvent[] = []): Promise<void> {
    this.mode = 'busy';
    this.casterUid = null;
    this.selectedUid = null;
    this.refresh();
    await this.banner('YOUR TURN', '#8ecbff');
    if (await this.showTurnStartEvents(events)) return;
    this.mode = 'select';
    this.selectUnit(this.battle.readyUnits()[0]);
  }

  /** Show Burn ticks etc. Returns true if the battle ended. */
  private async showTurnStartEvents(events: BattleEvent[]): Promise<boolean> {
    if (events.length) {
      const summary: string[] = [];
      for (const e of events) this.showEvent(e, summary, 0);
      if (summary.length) this.addLog(`Turn effects: ${summary.join(', ')}`);
      this.refresh();
      await this.wait(800);
    }
    return this.checkEnd();
  }

  /**
   * End the battle if it's over (see Battle.outcome). With no enemy left it still isn't while someone is bleeding out
   * (they have to be stabilized in time) or the objective isn't done (bundles still on the map): the party keeps going
   * with no enemy turns, and can leave now with a button. Returns true if the battle ended.
   */
  private checkEnd(): boolean {
    if (this.mode === 'over') return true; // left from a dialog while a turn was starting
    const b = this.battle;
    const outcome = b.outcome();
    if (!outcome) return false;
    // (Nothing is at stake for the fallen of a Quick Battle.)
    const bleeding = !this.demo && b.fallenToSave();
    const unfinished = !!this.objective && !this.objective.done(b) && b.living('player').length > 0;
    if (outcome === 'victory' && (bleeding || unfinished)) {
      if (!this.allClear) {
        this.allClear = true;
        this.renderTopBar();
      }
      if (bleeding) {
        if (!this.clearNotes.bleeding) {
          this.clearNotes.bleeding = true;
          const who = nameList(b.bleeding().map((u) => u.character.name));
          this.addLog(`The area is clear: no enemy is left. Stabilize ${who} in time before leaving.`);
          toast(this, `The area is clear. Stabilize ${who} before you leave.`, COLORS.gold);
        }
      } else if (!this.clearNotes.unfinished) {
        this.clearNotes.unfinished = true;
        this.addLog('The area is clear: no enemy is left. Finish the job, or leave now.');
        this.ask('The area is clear.\nLeave now, or stay and finish the job?\n(No enemy turns while you stay.)', () => this.endBattle('victory'), 'Leave Now', 'Stay');
      }
      return false;
    }
    this.endBattle(outcome);
    return true;
  }

  private selectUnit(u: Unit | undefined): void {
    if (!u || u.team !== 'player' || !u.alive) return;
    if (this.mode !== 'select' && this.mode !== 'target') return;
    this.mode = 'select';
    this.action = null;
    this.pending = null;
    this.previewAction = null;
    if (this.selectedUid !== u.uid) this.barPage = 0;
    // A planned move survives re-selecting the same unit (e.g. after a Switch Mode) while it's still possible.
    const keepPlan = this.selectedUid === u.uid ? this.plan : null;
    this.selectedUid = u.uid;
    this.threat = null;
    this.reach = this.battle.canMove(u) ? this.battle.reachable(u) : new Map();
    this.dashes = this.battle.dashReach(u, this.reach);
    this.setPlan(keepPlan && this.inWalkReach(keepPlan.tile) ? keepPlan.tile : null);
    this.refresh();
    void this.lookAt(u, 2);
  }

  private cycleUnit(): void {
    if ((this.mode !== 'select' && this.mode !== 'target') || this.dialogOpen) return;
    const ready = this.battle.commandableUnits();
    if (ready.length === 0) return;
    const i = ready.findIndex((u) => u.uid === this.selectedUid);
    this.selectUnit(ready[(i + 1) % ready.length]);
  }

  private selectAction(id: string): void {
    const u = this.selected;
    if (!u || (this.mode !== 'select' && this.mode !== 'target') || !this.canPick(u, id)) return;
    this.action = this.battle.def(u, id);
    this.pending = null;
    this.previewAction = null;
    this.threat = null;
    this.mode = 'target';
    // Switch Mode and toggles (Arcane Weapon) need no target: do it right away.
    if (this.action.switchMode || this.action.toggleStatus) {
      void this.useSkill(u, this.action, { x: u.x, y: u.y });
      return;
    }
    // Overwatch with a weapon that only reaches the tiles around the unit points nowhere in particular: set it at once.
    if (this.battle.watchesAllAround(u, this.action)) {
      const from = this.aimFrom(u);
      const aim = this.battle.rangeTiles(u, this.action, from).find((p) => this.battle.canAim(u, this.action!, p, from));
      if (aim) {
        void this.useSkill(u, this.action, aim);
        return;
      }
    }
    this.renderSidebar();
    this.drawOverlay();
    const c = this.clickWord;
    const how = this.action.target === 'cone' ? `${c} to pick which way to ${this.action.cone?.attack ? 'swing' : 'watch'}`
      : this.action.target === 'line' ? `${c} how far along the line to ${hasTag(this.action, 'projectile') ? 'shoot' : 'thrust'}`
        : this.action.target === 'self' ? `${c} inside the box to use it`
          : this.action.step ? `${c} a tile next to you${u.engagedWith ? ', or your own to stay where you are' : ''}`
          : this.action.push ? `${c} a target, then the direction to push it`
            : this.action.followUp ? `${c} a target, then a second one${this.action.followUp > 1 ? ' (later ones go for the nearest)' : ''}` : `${c} a tile in the box`;
    const then = this.plan ? '; the unit makes the planned move first' : '';
    const confirm = usingTouch() ? ', then tap it again to confirm' : '';
    this.showInfo(`${this.battle.skillFor(u, this.action).name}: ${how}${confirm}${then} (${this.backHint('cancel')}).`);
  }

  private cancel(): void {
    if (this.dialogOpen) return;
    this.armed = null;
    // Out of targeting, right-click / Esc drops a previewed move.
    if (this.mode === 'select' && this.plan) {
      this.setPlan(null);
      this.showInfo('');
      this.renderSidebar();
      this.drawOverlay();
      return;
    }
    if (this.mode !== 'target') return;
    // A two-step skill goes back to its first pick.
    if (this.pending) {
      this.pending = null;
      this.drawOverlay();
      return;
    }
    this.action = null;
    this.mode = 'select';
    this.renderSidebar();
    this.drawOverlay();
  }

  private undoMove(): void {
    const u = this.selected;
    if (!u || !this.battle.canUndoMove(u)) return;
    this.battle.undoMove(u);
    const c = this.tileCenter(u);
    this.views.get(u.uid)!.container.setPosition(c.x, c.y);
    this.selectUnit(u);
  }

  private async disengageUnit(): Promise<void> {
    const u = this.selected;
    if (!u || !this.battle.opponentOf(u) || !this.battle.canAct(u) || (this.mode !== 'select' && this.mode !== 'target')) return;
    this.mode = 'busy';
    this.action = null;
    await this.showDisengage(u, this.battle.disengage(u));
    if (!u.alive) {
      this.selectedUid = null;
      this.afterUnitDone();
      return;
    }
    this.mode = 'select';
    this.selectUnit(u);
  }

  private async showDisengage(u: Unit, events: BattleEvent[]): Promise<void> {
    const summary: string[] = [];
    events.forEach((e, i) => this.showEvent(e, summary, i));
    const hits = summary.filter((x) => !x.startsWith('breaks away'));
    this.addLog(`${this.who(u)} disengages${hits.length ? ` — opportunity attack: ${hits.join(', ')}` : ''}.`);
    this.refresh();
    await this.wait(800);
  }

  /** After a hero acts: keep them selected if they can still act (free skill), else go to the next ready hero. */
  private afterUnitDone(): void {
    if (this.checkEnd()) return;
    this.mode = 'select';
    this.action = null;
    // Stay on the current unit while it can still do something (incl. a free action like Kick);
    // otherwise move to the next unit that can act; end the turn only when nobody can do anything.
    const b = this.battle;
    const cur = this.selected;
    const commandable = b.commandableUnits();
    const next = cur && commandable.includes(cur) ? cur : commandable.find((x) => b.canAct(x)) ?? commandable[0];
    if (next) this.selectUnit(next);
    else this.endPlayerPhase();
  }

  private async onClick(tile: Point | null): Promise<void> {
    if (!tile || this.battle.phase !== 'player' || this.dialogOpen) return;
    const b = this.battle;
    const u = this.selected;
    const clicked = b.unitAt(tile.x, tile.y);

    if (this.mode === 'target' && u && this.action) {
      const action = this.action;
      // Previewing a move: aim as if standing on the planned tile; using the skill makes the move first.
      const from = this.aimFrom(u);
      // Second pick of a two-step skill: a push direction or a second target (anything else goes back a step).
      if (this.pending) {
        const first = this.pending.tile;
        if (!this.pending.options.some((p) => p.x === tile.x && p.y === tile.y)) return this.cancel();
        this.pending = null;
        await this.useSkill(u, action, first, tile);
        return;
      }
      if (!b.canAim(u, action, tile, from)) return this.cancel();
      const go = () => {
        const second = this.secondPick(u, action, tile, from);
        if (second) {
          this.pending = second;
          this.drawOverlay();
          const c = this.clickWord;
          const back = this.backHint('go back');
          this.showInfo(second.kind === 'push' ? `${action.name}: ${c} a tile next to the target to push it that way (${back}).`
            : second.kind === 'land' ? `${action.name}: ${c} a tile next to the target to appear on (${back}).`
              : `${action.name}: ${c} a second enemy to dash at (${back}).`);
          return;
        }
        void this.useSkill(u, action, tile);
      };
      const warning = this.targetWarning(u, action, tile, from);
      if (warning) {
        this.ask(warning, go, 'Use Anyway');
        return;
      }
      go();
      return;
    }
    if (this.mode !== 'select') return;
    await this.onSelectClick(tile, u, clicked);
  }

  /** Open a confirm dialog that blocks board input while it's up. */
  private ask(message: string, onYes: () => void, yesLabel: string, noLabel = 'Cancel'): void {
    this.dialogOpen = true;
    confirmDialog(this, message, () => {
      this.dialogOpen = false;
      onYes();
    }, yesLabel, () => {
      this.dialogOpen = false;
    }, noLabel);
  }

  /**
   * A two-step skill's second pick after aiming at `tile`, or null to use it at once: Sonic Boom's push direction
   * (the 8 tiles around the target), Blitz's second target (enemies it can reach from where it lands; none = no
   * second strike, so it goes at once), or where Flicker Strike appears (the free tiles around the target; only one =
   * no choice, so it goes at once).
   */
  private secondPick(u: Unit, s: SkillDef, tile: Point, from: Point = u): { tile: Point; kind: 'push' | 'followUp' | 'land'; options: Point[]; from?: Point } | null {
    const b = this.battle;
    const used = b.skillFor(u, s);
    const target = b.targetsOf(u, used, tile, from)[0];
    if (!target) return null;
    if (used.push) {
      const options = [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => ({ x: tile.x + dx, y: tile.y + dy })))
        .filter((p) => (p.x !== tile.x || p.y !== tile.y) && p.x >= 0 && p.y >= 0 && p.x < b.map.width && p.y < b.map.height);
      return { tile, kind: 'push', options };
    }
    if (used.charge && used.teleport) {
      const options = b.teleportLandings(u, tile, from);
      return options.length > 1 ? { tile, kind: 'land', options } : null;
    }
    if (used.followUp) {
      const land = b.chargeDestination(u, tile, from, used);
      const options = land ? b.followUpTargets(u, used, target, land) : [];
      return options.length && land ? { tile, kind: 'followUp', options, from: land } : null;
    }
    return null;
  }

  /**
   * Why the player might not mean this: attacking empty ground or an ally,
   * or healing / cleansing an enemy. Null when the target makes sense.
   */
  private targetWarning(u: Unit, s: SkillDef, tile: Point, from: Point = u): string | null {
    const b = this.battle;
    const atTile = b.unitAt(tile.x, tile.y);
    // From the planned tile, the unit's real tile is empty and the planned one holds the unit.
    const occupant = tile.x === from.x && tile.y === from.y ? u : atTile === u ? undefined : atTile;
    s = b.skillFor(u, s);
    const targets = b.targetsOf(u, s, tile, from);
    const offensive = s.affects !== 'ally' && (!s.cone || !!s.cone.attack) && (!!s.hits?.length || !!s.applyStatus?.length || hasTag(s, 'engage'));
    if (offensive) {
      // Power Strike carries through to whoever stands behind the target.
      const behind = b.pierceVictim(u, s, tile, from);
      if (behind && behind.team === u.team && behind !== u) targets.push(behind);
      const allies = targets.filter((t) => t.team === u.team);
      const also = allies.length < targets.length ? 'also ' : '';
      if (allies.length) return `${s.name} will ${also}hit your own ${allies.length > 1 ? 'allies' : 'ally'} ${allies.map((a) => a.character.name).join(', ')}.\nUse it anyway?`;
      if (targets.length === 0) {
        if (occupant && occupant.team === u.team && occupant !== u) return `${occupant.character.name} is your ally: ${s.name} won't affect them and will be wasted.\nUse it anyway?`;
        return `No enemy there: ${s.name} will hit nothing.\nUse it anyway?`;
      }
    }
    return null;
  }

  private async useSkill(u: Unit, action: SkillDef, tile: Point, aim2?: Point): Promise<void> {
    if (this.mode !== 'target') return;
    this.mode = 'busy';
    this.action = null;
    this.pending = null;
    this.showInfo('');
    // A skill picked while previewing a move: make the move, then use the skill if it still can be from where the
    // unit ended up (overwatch or a hidden enemy can stop it short; Switch Mode and toggles don't move).
    if (this.plan && !action.switchMode && !action.toggleStatus) {
      const planned = this.plan.tile;
      if (!(await this.walkPlan(u))) return;
      const b = this.battle;
      const arrived = u.x === planned.x && u.y === planned.y;
      if (!arrived || !b.canUseSkill(u, action.id) || !b.isReady(u, action.id) || !b.canAim(u, action, tile)) {
        this.addLog(`${u.character.name} ${arrived ? "can't" : 'is stopped short and can\'t'} use ${b.skillFor(u, action).name} after the move.`);
        this.mode = 'select';
        this.selectUnit(u);
        return;
      }
      this.mode = 'busy';
    }
    this.casterUid = u.uid;
    this.refresh();
    await this.resolve(u, action, tile, aim2);
    this.casterUid = null;
    this.afterUnitDone();
  }

  private async onSelectClick(tile: Point, u: Unit | null, clicked: Unit | undefined): Promise<void> {
    const b = this.battle;
    if (clicked && clicked.team === 'enemy' && b.canSee('player', clicked)) return this.toggleThreat(clicked);
    if (this.threat) {
      // Any other click hides the enemy's reach first.
      this.threat = null;
      this.drawOverlay();
      if (!clicked) return;
    }
    if (clicked && clicked.team === 'player' && clicked !== u) return this.selectUnit(clicked);

    if (!u || !b.walkCost(u)) return;
    const here = tile.x === u.x && tile.y === u.y;
    if (here && this.plan) return this.cancel(); // clicking the unit itself drops the plan
    if (here || !this.inWalkReach(tile)) return;
    // First click previews the move; clicking the planned tile again makes it.
    if (this.plan && this.plan.tile.x === tile.x && this.plan.tile.y === tile.y) return this.confirmMove();
    this.setPlan(tile);
    this.renderSidebar();
    this.drawOverlay();
    const aim = this.plan!.ap > 1 ? 'Move preview.' : usingTouch() ? 'Move preview: pick skills to see what they would reach from here.' : 'Move preview: hover or pick skills to see what they would reach from here.';
    this.showInfo(`${this.dangerText(u, tile)}${this.walkText(u, tile)}${aim} ` + (usingTouch()
      ? 'Tap the tile again or Confirm Move to go (tap the unit to cancel).'
      : 'Click the tile again or Confirm Move to go (right-click / Esc to cancel).'));
  }

  /** Show (tile) or clear (null) the selected unit's planned move and its ghost. */
  private setPlan(tile: Point | null): void {
    this.ghost?.destroy();
    this.ghost = null;
    const u = this.selected;
    if (!tile || !u) {
      this.plan = null;
      return;
    }
    const dash = this.dashes.get(key(tile.x, tile.y));
    const at = { x: tile.x, y: tile.y };
    this.plan = dash ? { tile: at, path: dash.path, ap: dash.via ? 1 + DASH_AP : DASH_AP, via: dash.via } : { tile: at, path: this.battle.pathTo(this.reach, tile), ap: 1 };
    const c = this.tileCenter(tile);
    this.ghost = this.onMap(this.add.container(c.x, c.y, [this.unitFigure(u, 0, FEET_Y, 52 * K)]).setAlpha(0.5).setDepth(unitDepth(c.y)));
  }

  /** Can the selected unit walk to `p` now, by a move, a Dash or both? */
  private inWalkReach(p: Point): boolean {
    const k = key(p.x, p.y);
    return this.reach.has(k) || this.dashes.has(k);
  }

  /** What walking to `tile` costs: "Move Cost: 8 of 16 Movement", or "Double Move: 3 AP". */
  private walkText(u: Unit, tile: Point): string {
    const b = this.battle;
    const dash = this.dashes.get(key(tile.x, tile.y));
    if (dash) return dash.via ? `Double Move: ${1 + DASH_AP} AP (nothing left to attack with)\n` : `Dash: ${DASH_AP} AP\n`;
    return `Move Cost: ${moveText(this.reach.get(key(tile.x, tile.y))!.cost)} of ${moveText(b.moveBudget(u))} Movement${u.engagedWith ? ' (Circling)' : ''}\n`;
  }

  /** Make the previewed move. */
  private async confirmMove(): Promise<void> {
    const u = this.selected;
    if (!u || !this.plan || this.dialogOpen) return;
    if (this.mode === 'target') this.cancel();
    if (this.mode !== 'select') return;
    this.mode = 'busy';
    this.showInfo('');
    if (!(await this.walkPlan(u))) return;
    this.mode = 'select';
    // Done for the turn (a double move): on to the next one who isn't. The turn doesn't end by itself: the move may still be undone.
    const next = this.battle.canDoMore(u) ? u : this.battle.commandableUnits()[0];
    if (next) this.selectUnit(next);
    else this.refresh();
  }

  /**
   * Walk `u` to its planned tile (the caller has set mode 'busy'). False if the unit died on the way (the turn moves
   * on) or the plan was no longer possible (back to 'select').
   */
  private async walkPlan(u: Unit): Promise<boolean> {
    const b = this.battle;
    const { tile, via } = this.plan!;
    this.setPlan(null);
    if (!b.walkCost(u) || !this.inWalkReach(tile)) {
      this.mode = 'select';
      this.selectUnit(u);
      return false;
    }
    // A double move: the move, then the Dash on from there, unless something stopped it on the way or it spotted an enemy
    // (the player may want those AP for something else now).
    for (const [i, leg] of (via ? [via, tile] : [tile]).entries()) {
      if (i && (!u.alive || !b.canDash(u) || u.undoBlock === 'spotted' || u.x !== via!.x || u.y !== via!.y)) break;
      const result = b.canMove(u) ? b.move(u, leg) : b.dash(u, leg);
      this.refresh();
      await this.animateMove(u, result);
    }
    this.reach = new Map();
    this.dashes = new Map();
    if (u.undoBlock) this.addLog(`${u.character.name} ${u.undoBlock === 'spotted' ? 'spots the enemy' : 'scouts new ground'}: this move can't be undone.`);
    if (!u.alive) {
      this.selectedUid = null;
      this.afterUnitDone();
      return false;
    }
    return true;
  }

  /** Show (or hide) where an enemy can move next turn and how far its longest-ranged attack reaches. */
  private toggleThreat(e: Unit): void {
    if (this.threat?.uid === e.uid) {
      this.threat = null;
      this.drawOverlay();
      return;
    }
    const t = this.battle.threat(e);
    const moves = e.engagedWith ? 'circles its opponent within orange' : 'moves within orange';
    const reach = t.skill ? `${t.skill.name} (range ${Number(t.range.toFixed(1))}) reaches red` : 'no attack ready';
    const label = `${e.character.name} next turn: ${moves}; ${reach}. ${usingTouch() ? 'Tap' : 'Click'} again to hide.`;
    this.threat = { uid: e.uid, move: new Set(t.move.map((p) => key(p.x, p.y))), attack: t.attack, label };
    this.drawOverlay();
    this.showInfo(label);
  }

  /** Shade (or stop shading) the tiles the enemies in sight could hit next turn. */
  private toggleThreats(): void {
    if (this.dialogOpen) return;
    this.showThreats = !this.showThreats;
    this.renderTopBar();
    this.drawOverlay();
  }

  /** Who could hit `u` next turn if it ended this one on `tile`: "→ 3 Visible Enemies Can Hit You Here (~210 dmg)". */
  private dangerText(u: Unit, tile: Point): string {
    const b = this.battle;
    const foes = b.dangerAt(u, tile);
    const seen = b.rules.vision.enabled ? 'Visible ' : '';
    if (!foes.length) {
      if (b.isStealthed(u) || !b.living('enemy').some((e) => !isCalm(e) && b.canSee('player', e) && !b.isStealthed(e))) return '';
      return `→ No ${seen}Enemy Can Hit You Here\n`;
    }
    const dmg = foes.reduce((n, d) => n + d.damage, 0);
    return `→ ${foes.length} ${seen}Enem${foes.length === 1 ? 'y' : 'ies'} Can Hit You Here (~${dmg} dmg${dmg >= u.hp + b.shieldOf(u) ? ', enough to fall' : ''})\n`;
  }

  /** What a tile is and does: "Undergrowth (move cost 6, 8.5 diagonally)", then what it gives whoever stands there. */
  private groundText(tile: Point): string {
    const { map, rules } = this.battle;
    const terrain = TERRAIN[map.tiles[tile.y][tile.x]];
    const height = heightAt(map, tile);
    const cost = terrain.moveCost === null ? ' (impassable)' : ` (move cost ${terrain.moveCost}, ${moveText(stepCost(terrain.moveCost, true))} diagonally)`;
    const lines = [`${terrainName(map, tile)}${height % 1 ? ', Slope' : ''}${cost}${terrain.blocksSight ? ', Blocks Sight' : ''}`];
    const fire = this.battle.onFire(tile);
    if (terrain.conceals && !this.battle.isAlight(tile)) lines.push(`Hides a Unit: -${Math.round(terrain.conceals * 100)}% from Projectiles`);
    if (map.tiles[tile.y][tile.x] === 'river') lines.push('Puts Out Burn');
    if (map.tiles[tile.y][tile.x] === 'ice') lines.push('Thrown Units Slide On');
    const made = [burnsFor(map, { at: tile }, rules) && !fire ? 'Can Burn' : '', BREAKS_TO[toughness(map, { at: tile }) ?? 0]].filter(Boolean);
    if (made.length) lines.push(made.join(', '));
    if (map.tiles[tile.y][tile.x] === 'ice' || map.tiles[tile.y][tile.x] === 'frozenMud') lines.push('Melts under Fire');
    // (Wildfire says how long itself; under a storm or Burning Ground it doesn't show.)
    const burnsOut = this.battle.zonesAt(tile).some((z) => z.turnsLeft < Infinity) ? this.battle.burnsOutIn(tile) : undefined;
    if (burnsOut) lines.push(`On Fire: Gone in ${burnsOut} Round${burnsOut === 1 ? '' : 's'}`);
    const stacks = this.battle.stacksOn(tile);
    if (stacks) lines.push(`${stacks.element === 'fire' ? 'Fire' : 'Ice'} Stacks: ${stacks.n} of ${rules.tileStacks.needed}${stacks.soon ? ` (${stacks.element === 'fire' ? 'catches fire' : 'freezes'} at the end of the round)` : ''}`);
    const risk = this.battle.nextFires().get(key(tile.x, tile.y)) ?? 0;
    if (risk && !stacks?.soon) lines.push(`⚠ ${Math.round(risk * 100)}% Chance to Catch Fire at the End of the Round`);
    if (height >= 1) lines.push(`High Ground: +${Math.round(rules.highGround.damage * 100)}% Damage to Those Below, +${rules.highGround.vision * Math.floor(height)} Vision`);
    return lines.join('\n') + (terrain.moveCost === null ? '' : this.shelterText(tile));
  }

  /** The cover on each side of a tile: "Heavy Cover: Stone Wall to the North (-35% from Shots, -15% from Blows)". `short`: just the names. */
  private shelterText(tile: Point, short = false): string {
    const { map, rules } = this.battle;
    const sides = DIRS.flatMap((d) => {
      const c = coverOn(map, tile, d);
      return c ? [{ ...c, side: d.x ? (d.x > 0 ? 'East' : 'West') : d.y > 0 ? 'South' : 'North' }] : [];
    });
    if (!sides.length) return '';
    if (short) return `\nCover to the ${sides.map((c) => c.side).join(', ')}`;
    return (['heavy', 'light'] as const).map((g) => {
      const these = sides.filter((c) => c.grade === g);
      const rule = rules.cover[g];
      return these.length ? `\n${g === 'heavy' ? 'Heavy' : 'Light'} Cover: ${these.map((c) => `${c.name} to the ${c.side}`).join(', ')} (-${Math.round(rule.shots * 100)}% from shots, -${Math.round(rule.blows * 100)}% from blows)` : '';
    }).join('');
  }

  private onHover(tile: Point | null): void {
    const changed = tile?.x !== this.hoverTile?.x || tile?.y !== this.hoverTile?.y;
    if (!changed) return;
    this.hoverTile = tile;
    if (this.mode !== 'busy') this.drawOverlay();
    if (!tile) return;
    const b = this.battle;
    const target = b.unitAt(tile.x, tile.y);
    const terrain = TERRAIN[b.map.tiles[tile.y][tile.x]];
    let info = this.groundText(tile);
    const shown = target && b.canSee('player', target) ? target : undefined;
    if (b.village.has(key(tile.x, tile.y))) info += '\nThe village: while none of the party stands in it, raiders here plunder it.';
    if (b.options.partyCanExit && b.canExitAt(tile) && terrain.moveCost !== null) info += b.options.exits ? '\nThe way out: party members can leave the area from here.' : '\nMap edge: party members can leave the area from here.';
    // (While aiming, the preview says what its cover does.)
    if (shown) info = `${shown.character.name} — Lv ${shown.character.level}${this.mode === 'target' ? '' : this.shelterText(tile, true)}`;
    const fallen = b.fallenAt(tile);
    if (fallen.length) info = `${fallen.map((t) => this.downText(t)).join('\n')}\n${info}`;
    const u = this.selected;
    if (this.mode === 'target' && this.action && u && this.pending) {
      const pick = this.pending.options.some((p) => p.x === tile.x && p.y === tile.y);
      const t = b.unitAt(this.pending.tile.x, this.pending.tile.y);
      const what = this.pending.kind === 'push'
        ? (t ? `→ ${t.character.name}: ${this.throwText(t, { x: Math.sign(tile.x - t.x), y: Math.sign(tile.y - t.y) }, b.skillFor(u, this.action).push ?? 0, u, this.aimFrom(u))}` : '')
        : this.pending.kind === 'land' ? '→ Appear Here, Then Strike'
          : (shownTarget(b, tile) ? `→ Then Dash at ${shownTarget(b, tile)!.character.name}` : '');
      info = pick ? `${what}\n${info}` : `Pick a highlighted tile (${this.backHint('go back')}).\n${info}`;
    } else if (this.mode === 'target' && this.action && u) {
      const from = this.aimFrom(u);
      const blocked = b.blockedTiles(u, this.action, from).some((p) => p.x === tile.x && p.y === tile.y);
      const los = b.skillLos(u, this.action);
      const engaged = b.engagementBlock(u, this.action, tile, from);
      const inReach = b.canTarget(u, this.action, tile, from);
      const why = engaged ?? (blocked
        ? los === 'fire' ? 'No line of fire: a unit or something solid is in the way.' : 'No line of sight: something solid is in the way.'
        : inReach ? `${b.targetError(u, this.action, tile, from)} ${usingTouch() ? 'Tap' : 'Click'} to cancel.` : `Can't aim there — ${this.clickWord} to cancel.`);
      const plan = this.plan ? '(Moves to the planned tile first.)\n' : '';
      info = b.canAim(u, this.action, tile, from) ? `${plan}${this.preview(u, this.action, tile, from)}\n${info}` : `${why}\n${info}`;
    }
    for (const z of b.zonesAt(tile)) {
      if (z.def.delayed) {
        const part = b.zoneHitPart(z.def, tile, z.center, z.manaSpent, z.pen);
        const hit = part ? b.hitDamage(b.unit(z.casterUid), shownTarget(b, tile) ?? b.unit(z.casterUid), part) : 0;
        const whose = z.team === 'player' ? 'Your' : "the Enemy's";
        info = `${z.name}: Lands at the Start of ${whose} Next Turn (~${hit} dmg to Anyone Standing Here)\n${info}`;
        continue;
      }
      const who = z.def.affects === 'enemy' ? `Affects ${z.team === 'player' ? 'Enemies' : 'Your Side'} Entering` : 'Hits Anyone Entering';
      const inside = z.def.statPct ? `; ${Object.entries(z.def.statPct).map(([k, v]) => `${Math.round((v ?? 0) * 100)}% ${STAT_INFO[k as StatKey].short}`).join(', ')} Inside` : '';
      const end = z.def.endTurnHits ? `; ${z.def.endTurnHits}x If a Turn Ends Here` : '';
      // Burning and Frozen Ground and Wildfire have no hit of their own, only their stacks.
      const only = !z.def.hit && z.def.endTurnHits ? z.def.applyStatus.map((a) => STATUSES[a.status].name).join(', ') : '';
      const left = z.turnsLeft === Infinity ? b.burnsOutIn(tile) ?? 1 : z.turnsLeft;
      const unit = z.turnsLeft === Infinity ? 'round' : 'turn';
      info = `${z.name} (${left} ${unit}${left === 1 ? '' : 's'} left): ${only ? `${only} for Anyone Entering${z.def.endTurnHits > 1 ? `, x${z.def.endTurnHits} If a Turn Ends Here` : ' or Ending a Turn Here'}` : `${who}${inside}${end}`}${z.def.leaves ? `; Then ${z.def.leaves.name}` : ''}\n${info}`;
    }
    // Walking through zones: warn before the move.
    if (this.mode === 'select' && u && this.inWalkReach(tile) && (tile.x !== u.x || tile.y !== u.y)) {
      const path = this.dashes.get(key(tile.x, tile.y))?.path ?? b.pathTo(this.reach, tile);
      const hits = path.reduce((n, p) => n + b.zonesAt(p).filter((z) => !z.def.delayed).length, 0);
      info = `${this.walkText(u, tile)}${info}`;
      if (hits) info = `⚠ Path Crosses ${hits} Zone Tile${hits === 1 ? '' : 's'} (~${b.zoneDanger(u, path)} dmg incl. ending here)\n${info}`;
    }
    // Who could hit the unit there, or on the tile it's on.
    const mine = !!u && this.mode === 'select' && u.team === 'player' && b.canAct(u);
    if (mine && ((tile.x === u.x && tile.y === u.y) || this.inWalkReach(tile))) info = `${this.dangerText(u, tile)}${info}`;
    else if (this.showThreats && b.phase === 'player') {
      const n = b.dangerMap().get(key(tile.x, tile.y)) ?? 0;
      if (n) info = `→ In Reach of ${n} Enem${n === 1 ? 'y' : 'ies'} Next Turn\n${info}`;
    }
    if (this.threat && this.mode === 'select') info = `${this.threat.label}\n${info}`;
    this.showInfo(info, shown);
  }

  /** What using `s` from `from` on `tile` would do, line by line, with the user where it would stand as it lands. */
  private preview(u: Unit, s: SkillDef, tile: Point, from: Point = u): string {
    const b = this.battle;
    const lines = b.asIfAt(u, b.strikesFrom(u, s, tile, from), () => this.previewLines(u, s, tile, from));
    const ground = b.groundPreview(u, b.skillFor(u, s), tile, from).map((c) => `→ ${GROUND_PREVIEW[c.change](c.what)}${c.rounds ? ` in ${c.rounds} Round${c.rounds === 1 ? '' : 's'}` : ''}`);
    // (With nobody there, what it does to the ground is all it does.)
    return [...(ground.length && lines.startsWith('→ Nobody Affected') ? [] : [lines]), ...ground].join('\n');
  }

  private previewLines(u: Unit, s: SkillDef, tile: Point, from: Point): string {
    const b = this.battle;
    if (s.cone && !s.cone.attack) return `→ Watch ${s.cone.around ? 'These Tiles' : 'This Cone'} until Your Next Turn`;
    if (s.zone?.delayed) {
      const z = s.zone;
      const spent = b.manaSpent(u, s);
      const lines = [`→ ${s.name} Lands Here at the Start of Your Next Turn`];
      if (s.allMana) lines.push(`→ Spends All Your Mana (${spent} MP)`);
      for (const p of b.areaTiles(u, s, tile, from)) {
        const t = shownTarget(b, p);
        const part = b.zoneHitPart(z, p, tile, spent, b.nextPen(u));
        if (!t || t === u || !part) continue;
        lines.push(`→ ${t.character.name}${t.team === u.team ? ' (ALLY!)' : ''}: ~${b.hitDamage(u, t, part)} dmg If It's Still There`);
      }
      return lines.join('\n');
    }
    if (s.zone) {
      const z = s.zone;
      const lines = [`→ Place a ${s.name} Here for ${z.turns} Turns${z.leaves ? `, Then ${z.leaves.name} for ${z.leaves.turns}` : ''}`];
      if (z.castHits) {
        for (const p of b.areaTiles(u, s, tile, from)) {
          const t = shownTarget(b, p);
          if (!t || (z.affects === 'enemy' && t.team === u.team)) continue;
          const part = b.zoneHitPart(z, p, tile, 0, b.nextPen(u));
          const dmg = part ? `~${z.castHits * b.hitDamage(u, t, part)} dmg` : '';
          const st = z.applyStatus.map((a) => STATUSES[a.status].name).join(', ');
          lines.push(`→ ${t.character.name}${t.team === u.team ? ' (ALLY!)' : ''}: ${[dmg, st].filter(Boolean).join(', ')}`);
        }
      }
      return lines.join('\n');
    }
    s = b.skillFor(u, s);
    const lines: string[] = [];
    const ap = b.apCost(u, s);
    const free = b.freeAttack(u, s);
    if (ap !== s.ap) lines.push(`→ Costs ${ap === 0 ? 'No AP' : `${ap} AP`} (${free ? free.name : 'Quick Cast'})`);
    if (free && free.scale !== 1) lines.push(`→ Extra Attack: ${Math.round(free.scale * 100)}% Damage`);
    if (hasTag(s, 'disengage') && b.opponentOf(u)) lines.push(`→ Breaks Away from ${b.opponentOf(u)!.character.name} (no free attack)`);
    for (const a of s.selfStatus ?? []) lines.push(`→ You: ${STATUSES[a.status].name} (${STATUSES[a.status].description})`);
    if (s.teleport && !s.charge) return [...lines, '→ Teleport Here'].join('\n');
    if (s.step) return [...lines, tile.x === from.x && tile.y === from.y ? '→ Stay Here' : '→ Step Here'].join('\n');
    if (s.toggleStatus && !b.isToggledOn(u, s.toggleStatus) && b.toggleHpCost(u, s.toggleStatus)) lines.push(`→ You: -${b.toggleHpCost(u, s.toggleStatus)} HP Now and Each Turn It Stays On`);
    if (hasTag(s, 'leap') && s.target === 'emptyTile') lines.push(s.hits?.length ? '→ Leap Here, Then Slam Down' : '→ Leap Here');
    if (s.charge) {
      const land = b.chargeDestination(u, tile, from, s);
      if (land && (land.x !== from.x || land.y !== from.y)) lines.push(s.teleport ? '→ Teleport In, Then Strike' : hasTag(s, 'leap') ? '→ Leap In, Then Strike' : '→ Dash In, Then Strike');
    }
    const targets = b.targetsOf(u, s, tile, from);
    if (targets.length) targets.push(...b.extraTargets(u, s, targets, from));
    const at = b.strikesFrom(u, s, tile, from);
    const share = b.supportShare(u, s);
    const friend = share && targets[0] ? b.sharedWith(targets[0]) : undefined;
    if (s.stabilize) return targets.map((t) => `→ Stabilize ${t.character.name} at Health ${t.down!.health}`).join('\n');
    if (targets.length === 0 && lines.length === 0) return '→ Nobody Affected (action will be spent)';
    for (const t of targets) {
      const who = `${t.character.name}${t.team === u.team && s.hits ? ' (ALLY!)' : ''}`;
      let left = t.hp + b.shieldOf(t);
      if (s.hits?.length) {
        const hits = b.previewHits(u, b.asDashed(u, s, tile, from), t);
        const total = hits.reduce((a, c) => a + c, 0);
        left -= total;
        const kills = left <= 0;
        lines.push(`→ ${who}: ${hits.join(' + ')} dmg${kills ? ' (defeats!)' : ''}`);
        const ground = t === u ? [] : b.groundFor(u, t, hitKind(s), at);
        if (ground.length) lines.push(`   ${ground.map((g) => `${g.kind === 'cover' ? `Cover (${g.what})` : g.kind === 'hidden' ? `Hidden in ${g.what}` : g.what}: ${g.pct > 0 ? '+' : ''}${Math.round(g.pct * 100)}%`).join(', ')}`);
        if (s.recoilIfSurvives && !kills) lines.push(`   If It Survives, You Take ${b.recoilDamage(u, s)} dmg`);
      }
      if (hasTag(s, 'engage') && t.team !== u.team && !u.engagedWith && !t.engagedWith && !s.hits?.length) lines.push(`→ ${who}: Engaged`);
      if (s.heal) lines.push(`→ ${who}: +${Math.min(b.healAmount(u, s, t), t.stats.health - t.hp)} HP`);
      if (s.shield) lines.push(`→ ${who}: +${b.shieldAmount(u, s, t)} Shield`);
      for (const a of s.applyStatus ?? []) {
        const sc = STATUSES[a.status]?.casterScaled;
        if (sc) lines.push(`→ ${who}: +${b.scaledStatusAmount(u, a.status)} ${STAT_INFO[sc.stat].name} (${a.turns} turns)`);
      }
      const surge = b.surgeOn(u, s, t);
      if (surge) lines.push(`→ ${who}: ${[surge.status ? `+${STATUSES[surge.status.status].statMods?.movement ?? 0} Movement` : '', surge.shield ? `+${surge.shield} Shield` : ''].filter(Boolean).join(', ')} (${surge.name})`);
      if (s.cleanse) lines.push(`→ ${who}: Cleanse ${t.statuses.filter((x) => x.debuff).length} Debuff(s)`);
      const debuffs = (s.applyStatus ?? []).filter((a) => STATUSES[a.status]?.debuff && (!a.ifStatus || t.statuses.some((x) => x.id === a.ifStatus))).map((a) => `${STATUSES[a.status].name}${deepText({ id: a.status, strength: a.strength } as Status)}`);
      if (debuffs.length) lines.push(`   ${debuffs.join(', ')}: ${b.resistChance(t, u, true)}% Chance ${t.character.name} Resists`);
      if (s.knockback && t !== u && left > 0) lines.push(`   ${this.throwText(t, dirTo(at, t), s.knockback, u, at, left)}`);
      if (s.knockback && t.uid === u.engagedWith && left > 0 && b.pushEnd(t, dirTo(at, t), s.knockback, u, at).path.length) {
        lines.push(`   Your Free Attack as It's Pushed Off: +${b.previewHits(u, b.basicAttack(u), t).reduce((a, c) => a + c, 0)} dmg`);
      }
      if (s.pull && t !== u && left > 0) {
        const n = b.pushEnd(t, dirTo(t, at), b.pullTiles(at, t, s.pull), u, at).path.length;
        if (n) lines.push(`   Pulled ${n} Tile${n === 1 ? '' : 's'} toward You`);
      }
      if (s.push) lines.push(`   Pushed ${s.push} Tiles: Pick the Direction Next`);
      for (const sh of s.shiftStatus ?? []) if (t.statuses.some((x) => x.id === sh.status)) lines.push(`   ${STATUSES[sh.status].name} ${sh.stacks > 0 ? '+' : ''}${sh.stacks}`);
    }
    if (friend) {
      const part = shareOf(s, share);
      const amount = s.heal ? `+${Math.min(b.healAmount(u, part, friend), friend.stats.health - friend.hp)} HP` : `+${b.shieldAmount(u, part, friend)} Shield`;
      lines.push(`→ ${friend.character.name}: ${amount} (Shared Light)`);
    }
    const behind = b.pierceVictim(u, s, tile, from);
    if (behind) {
      const dmg = b.previewPierce(u, SKILLS[s.id], behind);
      lines.push(`→ Behind: ${behind.character.name}${behind.team === u.team ? ' (ALLY!)' : ''}: ${dmg} dmg`);
    }
    if (s.spreadFire) {
      const fires = b.areaTiles(u, s, tile, from).filter((p) => b.zonesAt(p).some((z) => z.element === 'fire')).length;
      if (fires) lines.push(`→ Fans the Flames on ${fires} Fire Tile${fires === 1 ? '' : 's'}`);
    }
    if (s.followUp) lines.push(s.followUp === 1 ? '→ Then Break Away and Dash at a Second Enemy' : `→ Then Break Away and Dash at ${s.followUp} More Enemies`);
    if (s.selfStatusPerUnitHit) {
      const n = targets.filter((t) => t !== u).length;
      const pct = Math.round((STATUSES[s.selfStatusPerUnitHit.status].statPct?.defense ?? 0) * 100 * n);
      if (n) lines.push(`→ You: +${pct}% Armor (${STATUSES[s.selfStatusPerUnitHit.status].name} x${n}, 1 Turn)`);
    }
    return lines.join('\n');
  }

  /**
   * Where a throw takes `t` and what it hits there: "Knocked Back 1 Tile into the Rock (+45 dmg)", or that it falls:
   * "Knocked Back 1 Tile off the Ledge (+30 dmg)". `left`: the Health
   * and shield it has left by then, to say if that defeats it.
   */
  private throwText(t: Unit, dir: Point, tiles: number, by: Unit, from: Point, left = Infinity): string {
    const end = this.battle.pushEnd(t, dir, tiles, by, from);
    const n = end.path.length;
    const into = !end.into && !end.falls ? '' : ` ${!end.into ? 'off the Ledge' : `into ${typeof end.into === 'string' ? `the ${end.into}` : end.into.character.name}`}${end.damage ? ` (+${end.damage} dmg${end.damage >= left ? ', defeats!' : ''})` : ''}`;
    if (!n) return into ? `Thrown${into}` : "Can't Be Pushed off the Map";
    return `Knocked Back ${n} Tile${n === 1 ? '' : 's'}${into}`;
  }

  private endPlayerPhase(): void {
    if (this.mode !== 'select' && this.mode !== 'target') return;
    this.mode = 'busy';
    this.action = null;
    this.setPlan(null);
    this.selectedUid = null;
    this.threat = null;
    const events = this.battle.endPhase();
    void this.runEnemyPhase(events);
  }

  // ---- enemy turn ----------------------------------------------------------------------

  private async runEnemyPhase(startEvents: BattleEvent[]): Promise<void> {
    const b = this.battle;
    // Nobody left to take a turn (the area is clear): straight back to the party.
    if (!b.living('enemy').length) {
      void this.startPlayerPhase([...startEvents, ...b.endPhase()]);
      return;
    }
    this.refresh();
    await this.banner('ENEMY TURN', COLORS.bad);
    if (await this.showTurnStartEvents(startEvents)) return;
    for (const u of turnOrder(b.readyUnits())) {
      if (!u.alive || b.outcome()) continue;
      const start = { x: u.x, y: u.y };
      // A defender holding its post out of sight (Assault) goes by without a pause or a log line.
      const quiet = u.posture === 'defend' && !this.seen(u);
      let begun = false;
      for (const step of aiTurn(b, u)) {
        // Camps that haven't been alerted, wanderers and Statues holding still go by without a pause.
        if (!begun && step.do !== 'stay' && step.do !== 'wander') {
          begun = true;
          this.casterUid = u.uid;
          this.refresh();
          if (this.seen(u)) await this.lookAt(u);
          if (!quiet) await this.wait(250);
        }
        await this.enemyStep(u, step, start, quiet);
      }
      this.refreshUnits();
    }
    this.casterUid = null;
    if (this.checkEnd()) return;
    void this.startPlayerPhase(b.endPhase());
  }

  /** Carry out one step of an enemy's turn (ai.ts aiTurn) with its animation. */
  private async enemyStep(u: Unit, step: AiStep, start: Point, quiet: boolean): Promise<void> {
    const b = this.battle;
    switch (step.do) {
      case 'stay':
        takeStep(b, u, step);
        return;
      case 'wander':
        if (this.seen(u) || b.visibleTiles('player').has(key(step.to.x, step.to.y))) await this.lookAt(step.to);
        await this.animateMove(u, b.move(u, step.to));
        return;
      case 'wake':
        takeStep(b, u, step);
        this.floatText(u, 'Awakens', '#e0b44c');
        if (this.seen(u)) this.addLog(`${this.who(u)} stirs: it's no statue!`);
        this.refreshUnits();
        return;
      case 'surrender':
      case 'escape': {
        takeStep(b, u, step);
        const v = this.views.get(u.uid)!;
        if (step.do === 'surrender') {
          this.floatText(u, 'Surrenders', '#e0e0e0');
          await this.tween({ targets: v.container, alpha: 0.25, duration: 400 });
        } else await this.tween({ targets: v.container, alpha: 0, scale: 0.6, duration: 400 });
        v.container.setVisible(false);
        this.addLog(`${this.who(u)} ${step.do === 'surrender' ? 'throws down their weapons and surrenders' : 'flees the battlefield'}!`);
        return;
      }
      case 'disengage':
        await this.showDisengage(u, b.disengage(u));
        return;
      case 'mode':
        takeStep(b, u, step);
        this.addLog(`${this.who(u)} switches to ${this.seen(u) ? b.modeName(u) : '???'} mode.`);
        this.floatText(u, b.modeName(u)!, '#e0b44c');
        return;
      case 'move':
        if (b.visibleTiles('player').has(key(step.to.x, step.to.y))) await this.lookAt(step.to);
        await this.animateMove(u, b.move(u, step.to, watchesForOverwatch(u)));
        return;
      case 'dash':
        if (b.visibleTiles('player').has(key(step.to.x, step.to.y))) await this.lookAt(step.to);
        await this.animateMove(u, b.dash(u, step.to, watchesForOverwatch(u)));
        // Out of sight, whether it moved is hidden too.
        if (!(quiet && !this.seen(u))) this.addLog(`${this.who(u)} ${this.seen(u) ? 'dashes' : 'acts'}.`);
        return;
      case 'use':
        await this.enemyUse(u, step.id, step.target);
        return;
      case 'wait':
        takeStep(b, u, step);
        // Out of sight, whether it moved is hidden too.
        if (!(quiet && !this.seen(u))) this.addLog(`${this.who(u)} ${!this.seen(u) ? 'acts' : u.x !== start.x || u.y !== start.y ? 'advances' : 'waits'}.`);
    }
  }

  private async enemyUse(u: Unit, id: string, target: Point): Promise<void> {
    if (this.seen(u) || this.battle.visibleTiles('player').has(key(target.x, target.y))) await this.lookAt(target);
    this.action = this.battle.def(u, id);
    this.mode = 'target';
    this.hoverTile = target;
    this.drawOverlay();
    await this.wait(450);
    this.mode = 'busy';
    this.action = null;
    this.hoverTile = null;
    await this.resolve(u, this.battle.def(u, id), target);
  }

  // ---- animation --------------------------------------------------------------------------

  private async animateMove(u: Unit, result: MoveResult): Promise<void> {
    const view = this.views.get(u.uid)!;
    view.strides = Math.round(view.strides);
    // An enemy walking through fog of war shows only on tiles the party can see (the party doesn't move meanwhile).
    const seen = this.battle.visibleTiles('player');
    const visibleAt = (p: Point) => u.team === 'player' || !this.battle.rules.vision.enabled || this.battle.isRevealed(u) || (seen.has(key(p.x, p.y)) && !this.battle.isStealthed(u));
    for (let i = -1; i < result.path.length; i++) {
      if (i >= 0) {
        const c = this.tileCenter(result.path[i]);
        view.container.setVisible((u.alive || !!u.down) && visibleAt(result.path[i]));
        view.moving = true;
        await this.tween({ targets: view.container, x: c.x, y: c.y, duration: view.gait.stepMs, ...(view.gait.ease ? { ease: view.gait.ease } : {}) });
      }
      if (i >= 0 && result.pickups?.includes(i)) {
        const b = this.battle;
        const n = b.collected - result.pickups.length + result.pickups.indexOf(i) + 1;
        this.shownBundles.delete(key(result.path[i].x, result.path[i].y));
        this.drawBundles();
        this.drawMinimap();
        const p = this.pickups();
        const need = p.needed(b.bundleCount);
        const item = p.item.toLowerCase();
        this.floatText(u, n > need ? `Extra ${p.item}` : `${p.item} ${n}/${need}`, '#ffd166');
        this.addLog(`${this.who(u)} ${p.verb} ${/^[aeiou]/.test(item) ? 'an' : 'a'} ${item} (${n > need ? `an extra: ${n - need} so far` : `${n}/${need}`}).`);
        if (n === need) this.addLog(`That's ${need} ${(need === 1 ? p.item : p.items).toLowerCase()}, enough for the full reward. Any more come home as materials to sell${b.living('enemy').length ? '; or head for the map edge to leave the area' : ''}.`);
        else if (n === b.bundleCount && b.living('enemy').length) this.addLog(`Every ${item} is ${p.verb === 'opens' ? 'opened' : 'collected'}: head for the map edge to leave the area.`);
        this.renderTopBar();
      }
      const trigger = result.triggers.find((t) => t.index === i);
      if (trigger) {
        const summary: string[] = [];
        trigger.events.forEach((e, n) => this.showEvent(e, summary, n));
        const first = trigger.events[0];
        const stopped = result.interrupted && i === result.path.length - 1 ? ' — movement stopped' : '';
        if (first?.type === 'zoneHit') this.addLog(`${this.who(u)} is caught in the ${first.name}: ${summary.join(', ')}${stopped}`);
        else if (first?.type === 'bump') this.addLog(`${summary.join(', ')} — movement stopped`);
        else if (first?.type === 'fail') this.addLog(`${this.who(u)}: ${summary.join(', ')}`);
        else {
          const shooter = first && (first.type === 'damage' || first.type === 'counter') && first.source ? this.who(this.battle.unit(first.source)) : 'Overwatch';
          this.addLog(`${shooter} reacts! ${summary.join(', ')}${stopped}`);
        }
        this.refresh();
        view.moving = false;
        await this.wait(700);
      }
    }
    view.moving = false;
    this.shownBundles = new Set(this.battle.bundles);
    this.drawBundles();
    this.drawOverlay();
  }

  /** The quest's items to pick up (Collect Resources' bundles, Treasure Hunt's chests). */
  private pickups(): Pickups {
    const q = this.quest ?? undefined;
    const p = this.objective?.pickups?.(q);
    if (p) return p;
    const r = resourceOf(q);
    return { look: r.look, item: r.item, items: itemsName(r, 2), verb: 'picks up', needed: collectNeeded };
  }

  private floatText(u: Unit, value: string, color: string, delay = 0): void {
    // Nothing floats over units hidden in fog of war (that would give them away).
    if (u.alive && !this.battle.canSee('player', u)) return;
    this.floatAt(this.tileCenter(u), value, color, delay);
  }

  private floatAt(c: Point, value: string, color: string, delay = 0): void {
    const t = this.onMap(text(this, c.x, c.y - 20, value, { fontSize: '18px', fontStyle: 'bold', color, stroke: '#000000', strokeThickness: 4 }))
      .setOrigin(0.5).setDepth(500).setAlpha(delay ? 0 : 1);
    this.tweens.add({ targets: t, y: c.y - 58, alpha: { from: 1, to: 0 }, delay, duration: 1100, ease: 'Cubic.easeOut', onComplete: () => t.destroy() });
  }

  private async resolve(u: Unit, s: SkillDef, target: Point, aim2?: Point): Promise<void> {
    const before = { x: u.x, y: u.y };
    const events = this.battle.perform(u, s.id, target, aim2);
    s = this.battle.skillFor(u, s);
    const view = this.views.get(u.uid)!;
    // Small lunge toward the target for attacks that don't move the caster.
    if (s.hits?.length && !s.charge && (target.x !== before.x || target.y !== before.y)) {
      const from = this.tileCenter(before);
      const to = this.tileCenter(target);
      await this.tween({ targets: view.container, x: from.x + (to.x - from.x) * 0.2, y: from.y + (to.y - from.y) * 0.2, duration: 90, yoyo: true });
    }
    const summary: string[] = [];
    let n = 0;
    // Overwatch shots taken on the way (a charge runs like a walk) get their own log line, as on a walk.
    let reaction: { shooter: string; summary: string[] } | null = null;
    const flushReaction = async () => {
      if (!reaction) return;
      this.addLog(`${reaction.shooter} reacts! ${reaction.summary.join(', ')}`);
      reaction = null;
      this.refresh();
      await this.wait(700);
    };
    for (const e of events) {
      if (e.type === 'move') {
        await flushReaction();
        await this.animateDisplacement(e);
        continue;
      }
      if ('cause' in e && e.cause === 'overwatch') {
        reaction ??= { shooter: e.source ? this.who(this.battle.unit(e.source)) : 'Overwatch', summary: [] };
        this.showEvent(e, reaction.summary, reaction.summary.length);
        continue;
      }
      await flushReaction();
      this.showEvent(e, summary, n++);
    }
    await flushReaction();
    this.flashArea(s, u, target);
    const detail = summary.length ? `: ${summary.join(', ')}`
      : s.cone && !s.cone.attack ? ' and watches the area.' : s.teleport || s.step ? '.' : s.hits?.length ? ' — it hits nothing.' : ' — it has no effect.';
    // An unseen caster stays ???; its skill shows only if it lands where the party can see (else its effects on
    // units the party can see still show).
    const skill = this.seen(u) || this.skillInSight(u, s, target, events) ? s.name : null;
    this.addLog(skill ? `${this.who(u)} uses ${skill}${detail}` : `??? uses ???${summary.length ? `: ${summary.join(', ')}` : '.'}`);
    this.refresh();
    await this.wait(events.length ? 800 : 400);
  }

  /**
   * Did `u`'s skill land where the party can see: aimed at or covering a tile in sight, placing a zone on one, or
   * affecting a unit the party can see?
   */
  private skillInSight(u: Unit, s: SkillDef, target: Point, events: BattleEvent[]): boolean {
    const b = this.battle;
    if (!b.rules.vision.enabled) return true;
    const sight = b.visibleTiles('player');
    const inSight = (p: Point) => sight.has(key(p.x, p.y));
    if (inSight(target) || b.areaTiles(u, s, target).some(inSight)) return true;
    return events.some((e) => (e.type === 'zone' && e.tiles.some(inSight))
      || (e.type !== 'move' && 'target' in e && e.target !== u.uid && this.seen(b.unit(e.target))));
  }

  private async animateDisplacement(e: Extract<BattleEvent, { type: 'move' }>): Promise<void> {
    const t = this.battle.unit(e.target);
    const view = this.views.get(t.uid)!;
    const to = this.tileCenter(e.to);
    // Enemies moved through fog of war show only where the party can see.
    if (t.team === 'enemy' && t.alive && this.battle.rules.vision.enabled && !this.battle.isRevealed(t)) {
      view.container.setVisible(this.battle.visibleTiles('player').has(key(e.to.x, e.to.y)) && !this.battle.isStealthed(t));
    }
    if (e.kind === 'teleport') {
      await this.tween({ targets: view.container, alpha: 0, scale: 0.4, duration: 150 });
      view.container.setPosition(to.x, to.y);
      await this.tween({ targets: view.container, alpha: 1, scale: 1, duration: 150 });
    } else if (e.kind === 'leap') {
      // A leap: up and over in an arc, then down.
      const tiles = Math.max(1, Math.hypot(e.to.x - e.from.x, e.to.y - e.from.y));
      const duration = 180 + tiles * 60;
      const sx = view.container.x;
      const sy = view.container.y;
      const arc = { t: 0 };
      await this.tween({
        targets: arc, t: 1, duration, ease: 'Sine.easeInOut',
        onUpdate: () => {
          const k = arc.t;
          view.container.setPosition(sx + (to.x - sx) * k, sy + (to.y - sy) * k - Math.sin(Math.PI * k) * TILE * Math.min(1.5, 0.4 + tiles * 0.2));
          view.container.setScale(1 + Math.sin(Math.PI * k) * 0.2);
        },
      });
      view.container.setScale(1);
    } else {
      // A charge comes one tile per event (it runs its path like a walk, so overwatch can catch it on the way).
      view.moving = e.kind === 'charge';
      await this.tween({ targets: view.container, x: to.x, y: to.y, duration: e.kind === 'charge' ? 80 : 140, ease: e.kind === 'charge' ? 'Linear' : 'Quad.easeOut' });
      view.moving = false;
    }
  }

  /** Brief flash over the tiles the skill covered (also shows when it hits empty ground). */
  private flashArea(s: SkillDef, caster: Unit, target: Point): void {
    if (s.cone && !s.cone.attack) return;
    s = this.battle.skillFor(caster, s);
    const g = this.onMap(this.add.graphics().setDepth(400));
    const color = isSupport(s) ? 0x6fdc8c : 0xffd166;
    const tiles = s.target === 'self' && !s.aoeRadius ? [{ x: caster.x, y: caster.y }] : this.battle.areaTiles(caster, s, target);
    for (const p of tiles) g.fillStyle(color, 0.5).fillRect(MAP_X + p.x * TILE + 1, MAP_Y + p.y * TILE + 1, TILE - 2, TILE - 2);
    this.tweens.add({ targets: g, alpha: 0, duration: 500, onComplete: () => g.destroy() });
  }

  private showEvent(e: BattleEvent, summary: string[], index: number): void {
    if (e.type === 'move' || e.type === 'overwatch' || e.type === 'escape' || e.type === 'surrender') return;
    if (e.type === 'bleeding') {
      const t = this.battle.unit(e.target);
      const left = `${e.turns} turn${e.turns === 1 ? '' : 's'} left`;
      this.drawDown(t);
      this.floatText(t, e.fell ? 'Bleeding Out!' : `${e.turns} Turn${e.turns === 1 ? '' : 's'} Left`, '#ff6b6b', index * 180 + 200);
      summary.push(e.fell ? `${t.character.name} is bleeding out (${left})` : `${t.character.name} bleeds (Health ${e.health}, ${left})`);
      return;
    }
    if (e.type === 'mapped') {
      const t = this.battle.unit(e.source);
      const done = Math.floor(e.done * 100);
      this.floatText(t, `${done}% Mapped`, '#9ccbff', index * 180);
      const need = this.objective?.fullAt ?? 1;
      const enough = e.done >= need - 1e-9 && e.done - e.tiles / this.battle.mappable.size < need - 1e-9;
      summary.push(`${e.tiles} new tile${e.tiles === 1 ? '' : 's'}, ${done}% of the area mapped${enough ? `. That's enough for the full reward${this.battle.living('enemy').length ? ': head for the map edge to leave' : ''}` : ''}`);
      this.renderTopBar();
      return;
    }
    if (e.type === 'stabilized') {
      const t = this.battle.unit(e.target);
      this.drawDown(t);
      this.floatText(t, 'Stabilized', '#6fdc8c', index * 180);
      summary.push(`${t.character.name} stabilized at Health ${e.health}`);
      return;
    }
    if (e.type === 'died') {
      const t = this.battle.unit(e.target);
      this.drawDown(t);
      this.floatText(t, 'Dead', '#c9ced8', index * 180);
      summary.push(`${t.character.name} dies ☠`);
      return;
    }
    if (e.type === 'trait') {
      // A hidden trait shows itself: its own line in the log, with what it does.
      const t = this.battle.unit(e.target);
      if (!this.seen(t)) return;
      this.floatText(t, TRAITS[e.trait].name, '#c18cff', index * 120);
      this.addLog(revealText(t.character, e.trait));
      return;
    }
    if (e.type === 'zone') {
      summary.push(e.after ? `the ${e.after} dies down, leaving ${e.name}` : `${e.tiles.length}-tile ${e.name} placed`);
      this.drawOverlay();
      return;
    }
    if (e.type === 'ground') {
      this.drawOverlay();
      const what = groundNews(e.change, e.what, e.tiles.length);
      const sight = this.battle.rules.vision.enabled ? this.battle.visibleTiles('player') : null;
      const at = e.tiles.find((p) => !sight || sight.has(key(p.x, p.y)));
      if (!at) return;
      summary.push(what.log);
      if (what.float) this.floatAt(this.tileCenter(at), what.float, e.change === 'freezes' || e.change === 'quenched' ? '#a8dcff' : e.change === 'breaks' ? '#e8dcc0' : '#ffb35c', index * 120);
      return;
    }
    if (e.type === 'fail') {
      this.floatText(this.battle.unit(e.target), 'Fails!', '#ffe066', index * 180);
      summary.push(`${e.name} fails (${e.status})`);
      return;
    }
    if (e.type === 'wave') {
      for (const uid of e.raiders) {
        const t = this.battle.unit(uid);
        this.createUnitView(t);
        this.views.get(uid)!.container.setVisible(this.battle.canSee('player', t));
      }
      const n = e.raiders.length;
      this.addLog(`Wave ${e.n} of ${e.of}: ${n} more raider${n === 1 ? ' comes' : 's come'} for the village${e.n === e.of ? ', the last of them' : ''}.`);
      toast(this, `Wave ${e.n} of ${e.of}: ${n} more raider${n === 1 ? '' : 's'}!`, COLORS.bad);
      this.renderTopBar();
      return;
    }
    if (e.type === 'plunder') {
      for (const uid of e.raiders) this.floatText(this.battle.unit(uid), 'Plunders', '#ff8a5c', index * 120);
      const n = e.raiders.length;
      summary.push(`${n === 1 ? 'a raider plunders' : `${n} raiders plunder`} the village (-${Math.round(e.amount * 100)}%, ${Math.round(e.left * 100)}% left)`);
      this.renderTopBar();
      return;
    }
    if (e.type === 'alert') {
      const t = this.battle.unit(e.target);
      this.floatText(t, e.why === 'shout' ? 'Hears the Alarm' : 'Alerted!', '#ffe066', index * 120);
      if (this.seen(t)) summary.push(`${t.character.name} ${e.why === 'spotted' ? 'spots the party' : e.why === 'hurt' ? 'is roused by the attack' : 'hears the alarm'}`);
      return;
    }
    if (e.type === 'counter') {
      this.floatText(this.battle.unit(e.source), e.name, '#ff9f43', index * 180);
      const src = this.battle.unit(e.source);
      summary.push(this.seen(src) ? `${src.character.name}'s ${e.name}` : "???'s ???");
      return;
    }
    if (e.type === 'bump') {
      const hidden = this.battle.unit(e.target);
      this.views.get(hidden.uid)?.container.setVisible(true);
      this.floatText(hidden, 'Spotted!', '#ffd166', index * 180);
      summary.push(`${this.who(this.battle.unit(e.source))} runs into ${hidden.character.name}`); // the one run into is found
      return;
    }
    if (e.type === 'bounce') {
      this.floatText(this.battle.unit(e.target), `${e.name} Bounces`, '#c18cff', index * 180);
      return;
    }
    if (e.type === 'zoneHit') {
      this.floatText(this.battle.unit(e.target), e.name, '#ffb35c', index * 180);
      return;
    }
    if (e.type === 'mode') {
      summary.push(`switches to ${this.seen(this.battle.unit(e.target)) ? e.name : '???'} mode`);
      this.floatText(this.battle.unit(e.target), e.name, '#e0b44c', index * 120);
      return;
    }
    if (e.type === 'passive') {
      const t = this.battle.unit(e.target);
      if (!this.seen(t)) return;
      this.floatText(t, e.name, '#e0b44c', index * 120);
      if (e.text !== e.name) this.floatText(t, e.text, '#6fdc8c', index * 120 + 90);
      this.drawHp(t);
      summary.push(`${t.character.name}'s ${e.name}${e.text !== e.name ? ` (${e.text})` : ''}`);
      return;
    }
    if (e.type === 'summon') {
      const t = this.battle.unit(e.target);
      if (!this.views.has(t.uid)) this.createUnitView(t);
      const v = this.views.get(t.uid)!;
      v.container.setVisible(this.battle.canSee('player', t));
      if (this.seen(t)) {
        v.container.setAlpha(0).setScale(0.5);
        this.tweens.add({ targets: v.container, alpha: 1, scale: 1, delay: index * 120, duration: 400 });
        this.floatText(t, 'Appears', '#c18cff', index * 120);
      }
      summary.push(this.seen(t) ? `${t.character.name} appears` : '???');
      return;
    }
    if (e.type === 'bonusMove') {
      const t = this.battle.unit(e.target);
      summary.push(`gets a free move (${t.character.enemyType ? 'Nimble Escape' : 'Hit and Run'})`);
      this.floatText(t, 'Free Move', '#6fdc8c', index * 120);
      return;
    }
    if (e.type === 'toggle') {
      const label = `${e.name} ${e.on ? 'On' : 'Off'}`;
      if (!this.seen(this.battle.unit(e.target))) summary.push('???');
      else summary.push(e.reason === 'mana' ? `${e.name} fades (out of mana)` : e.reason === 'health' ? `${e.name} fades (not enough HP)` : e.reason === 'turn' ? `${e.name} fades unused (refunded)` : `${e.name} ${e.on ? 'on' : 'off'}`);
      this.floatText(this.battle.unit(e.target), label, '#c18cff', index * 120);
      return;
    }
    if (e.type === 'disengage') {
      const other = this.who(this.battle.unit(e.target));
      summary.push(e.reason === 'escaped' ? `slips away from ${other}` : e.reason === 'separated' ? 'engagement broken' : e.reason === 'stolen' ? `pulled away from ${other}` : `breaks away from ${other}`);
      return;
    }
    const t = this.battle.unit(e.target);
    const name = this.who(t);
    const delay = index * 180;
    switch (e.type) {
      case 'damage': {
        // Damage colors: Physical red, Magical violet, status ticks (Burn) orange.
        const color = e.cause === 'status' || e.cause === 'zone' ? '#ffb35c' : e.damageType === 'magical' ? '#c18cff' : '#ff6b6b';
        if (e.cause === 'opportunity') this.floatText(t, 'Opportunity!', '#ff9f43', delay);
        if (e.cause === 'counter') this.floatText(t, 'Counter!', '#ff9f43', delay);
        if (e.cause === 'collision') this.floatText(t, 'Crash!', '#ff9f43', delay);
        if (e.amount > 0) this.floatText(t, `-${e.amount}`, color, delay);
        if (e.absorbed > 0) this.floatText(t, `(${e.absorbed} blocked)`, '#8ecbff', delay + 90);
        this.drawHp(t);
        if (e.cause !== 'status') this.cameras.main.shake(70, 0.002);
        summary.push(`${name}${e.cause === 'collision' ? ' crashes' : ''} -${e.amount}${e.absorbed ? ` (${e.absorbed} shielded)` : ''}${e.killed && !t.down ? ' ☠' : ''}`);
        // A party member who fell stays on the field, bleeding out (their next event).
        if (e.killed && !t.down) {
          const v = this.views.get(t.uid)!;
          this.tweens.add({ targets: v.container, alpha: 0, scale: 0.5, delay: delay + 200, duration: 500, onComplete: () => v.container.setVisible(false) });
        }
        break;
      }
      case 'engage': {
        this.floatText(t, 'Engaged!', '#ff9f43', delay + 150);
        summary.push(`engaged ${name}`);
        break;
      }
      case 'heal':
        this.floatText(t, `+${e.amount}`, '#6fdc8c', delay);
        summary.push(`${name} +${e.amount} HP`);
        break;
      case 'shield':
        this.floatText(t, `Shield ${e.amount}`, '#8ecbff', delay);
        summary.push(`${name} shielded (${e.amount})`);
        break;
      case 'status':
        this.floatText(t, e.name, '#ffb35c', delay + 200);
        summary.push(`${name} ${e.name}`);
        break;
      case 'resist':
        this.floatText(t, e.immune ? 'Immune' : 'Resisted', '#c9ced8', delay + 200);
        summary.push(e.immune ? `${name} is immune to ${e.name}` : `${name} resisted ${e.name} (${e.chance}%)`);
        break;
      case 'cleanse':
        this.floatText(t, 'Cleansed', '#6fdc8c', delay);
        summary.push(`${name} cleansed${e.removed.length ? ` (${e.removed.join(', ')})` : ''}`);
        break;
    }
  }

  // ---- end of battle -------------------------------------------------------------

  /** The selected party member leaves the map from the edge (see Battle.exit). */
  private leaveArea(): void {
    const u = this.selected;
    if (!u || (this.mode !== 'select' && this.mode !== 'target') || this.dialogOpen || !this.battle.canExit(u)) return;
    const left = this.battle.living('player').length === 1;
    const go = () => {
      this.battle.exit(u);
      const v = this.views.get(u.uid)!;
      this.mode = 'busy';
      this.selectedUid = null;
      this.plan = null;
      this.ghost?.destroy();
      this.ghost = null;
      this.addLog(`${u.character.name} leaves the area.`);
      this.tweens.add({ targets: v.container, alpha: 0, duration: 350, onComplete: () => {
        v.container.setVisible(false);
        this.afterUnitDone();
      } });
    };
    if (left) this.ask(`${u.character.name} is the last one here.\nLeave and end the battle?${this.fallenWarning()}`, go, 'Leave');
    else go();
  }

  private leaveNow(): void {
    if ((this.mode !== 'select' && this.mode !== 'target') || this.dialogOpen) return;
    const o = this.objective;
    this.ask(`Leave the area now?${o ? `\nCompletion: ${Math.round(o.completion(this.battle) * 100)}%.` : ''}${this.fallenWarning()}`, () => this.endBattle('victory'), 'Leave Now');
  }

  /**
   * Who the party would lose if it left now, for the dialogs that ask ('' with nobody down). With the area clear, those
   * already stabilized come home with it.
   */
  private fallenWarning(): string {
    if (this.demo) return ''; // a Quick Battle's party is back on its feet at camp
    const down = this.battle.units.filter((u) => u.down && u.down.state !== 'dead');
    const names = (state: string) => down.filter((u) => u.down!.state === state).map((u) => u.character.name);
    const bleeding = names('bleeding');
    const stable = this.allClear ? [] : names('stable');
    const chance = `${Math.round(GUILD.condition.leftBehindEscape * 100)}%`;
    return [
      bleeding.length ? `\n${nameList(bleeding)} ${bleeding.length > 1 ? 'are' : 'is'} still bleeding out and will die.` : '',
      stable.length ? `\n${nameList(stable)} ${stable.length > 1 ? 'each have' : 'has'} a ${chance} chance to get away.` : '',
    ].join('');
  }

  private retreat(): void {
    if (this.mode !== 'select' && this.mode !== 'target') return;
    if (this.dialogOpen) return;
    if (this.showmatch) this.ask('Forfeit the showmatch?\nIt counts as a loss.', () => this.endBattle('defeat'), 'Forfeit');
    else if (this.encounter) this.ask('Break off the fight?\nThe party falls back to the road, with no loot.' + this.fallenWarning(), () => this.endBattle('left'), 'Break Off');
    else this.ask(this.demo ? 'Retreat to camp?\nThis counts as a defeat.' : 'Retreat to the city?\nThe quest fails (no reward, no XP).' + this.fallenWarning(), () => this.endBattle('defeat'), 'Retreat');
  }

  /**
   * Manhunter: after a won battle, human enemies that escaped may be caught (see Battle.catchEscapees) and taken
   * prisoner with those who surrendered. Returns them and a line for each.
   */
  private manhunt(outcome: string): { caught: Character[]; lines: string[] } {
    if (outcome !== 'victory') return { caught: [], lines: [] };
    const { by } = this.battle.catchEscapees(makeRng(Date.now() & 0xffffffff));
    return {
      caught: by.map((x) => x.prey.character),
      lines: by.map((x) => `${x.hunter.character.name} ran down ${x.prey.character.name}, who had fled: taken prisoner.`),
    };
  }

  private endBattle(outcome: 'victory' | 'left' | 'defeat'): void {
    if (this.mode === 'over') return;
    this.mode = 'over';
    this.selectedUid = null;
    this.casterUid = null;
    this.overlay.clear();
    this.rings.clear();
    this.renderSidebar();
    this.renderTopBar();
    let lines: string[];
    let title: string;
    let win: boolean;
    if (this.demo) {
      win = outcome === 'victory';
      lines = resolveDemoBattle(requireDemo(), win ? 'victory' : 'defeat');
      title = win ? 'Victory!' : 'Defeat';
    } else if (this.encounter) {
      win = outcome === 'victory';
      const state = requireState();
      const conditions = this.battle.conditions(outcome, makeRng(Date.now() & 0xffffffff));
      const enemies = this.battle.units.filter((u) => u.team === 'enemy' && !u.spawned);
      const hunt = this.manhunt(outcome);
      const captives = [...enemies.filter((u) => u.surrendered).map((u) => u.character), ...hunt.caught];
      const killed = enemies.filter((u) => !u.alive && !u.escaped && !u.surrendered).map((u) => u.character);
      lines = [...hunt.lines, ...resolveEncounter(state, outcome, makeRng(Date.now() & 0xffffffff), conditions, captives, { killed, total: enemies.length }, this.battle.round)];
      markDirty();
      title = win ? 'Victory!' : outcome === 'left' ? 'Broke Away' : 'Defeat';
    } else if (this.showmatch) {
      win = outcome === 'victory';
      const conditions = this.battle.conditions(outcome, makeRng(Date.now() & 0xffffffff));
      // The rival fought with copies of its members: what the party found out about them stays known.
      const rival = rivalOf(requireState(), this.showmatch);
      for (const u of this.battle.units.filter((x) => x.team === 'enemy')) {
        const m = rival?.members.find((x) => x.character.id === u.character.id);
        if (!m) continue;
        if (u.character.hiddenTraits?.length) m.character.hiddenTraits = [...u.character.hiddenTraits];
        else delete m.character.hiddenTraits;
      }
      lines = resolveShowmatch(requireState(), this.showmatch, win, conditions, this.battle.round, this.battle.foeConditions());
      markDirty();
      title = win ? 'Showmatch Won!' : 'Showmatch Lost';
    } else {
      const conditions = this.battle.conditions(outcome, makeRng(Date.now() & 0xffffffff));
      // Units brought in mid-battle (summons, a slime's split) leave no loot and don't count toward the quest's numbers.
      // Raiders who hadn't come yet do, as not beaten.
      const enemies = [...this.battle.units, ...this.battle.waiting].filter((u) => u.team === 'enemy' && !u.spawned);
      const hunt = this.manhunt(outcome);
      const captives = [...enemies.filter((u) => u.surrendered).map((u) => u.character), ...hunt.caught];
      // Killed: fell in battle (not fled, not surrendered). They leave loot once the enemy is driven off.
      const killed = enemies.filter((u) => !u.alive && !u.escaped && !u.surrendered).map((u) => u.character);
      const state = requireState();
      resolveQuest(state, outcome, makeRng(Date.now() & 0xffffffff), conditions, captives, { killed, total: enemies.length },
        this.battle.round, this.objective!.finalCompletion?.(this.battle, outcome) ?? this.objective!.completion(this.battle));
      markDirty();
      // The short version here; the full report waits at the city gate.
      const r = state.questReport!;
      r.lines.unshift(...hunt.lines);
      win = r.success;
      title = r.success ? 'Objective Complete!' : 'Quest Failed';
      const how = outcome === 'victory' ? 'The enemy is driven off.' : outcome === 'left' ? 'The party has left the area.' : this.battle.living('player').length ? 'The party has fled.' : 'The party has fallen.';
      lines = [
        how,
        ...hunt.lines,
        `Completion: ${Math.round(r.completion * 100)}% (${Math.round(this.objective!.fullAt * 100)}% ${r.prize ? 'completes it' : 'pays in full'})`,
        r.prize ? `${prizeText(r)} (${r.type === 'bounty' ? 'paid at the city gate' : 'once sold, or used for XP'})` : `${r.pending ? 'Reward on Return' : 'Reward'}: ${r.gold} of ${r.fullGold} Gold`,
        `${r.pending ? 'Renown on Return' : 'Renown'}: ${r.renown >= 0 ? '+' : ''}${Math.round(r.renown)}`,
        ...r.lines.filter((l) => l.endsWith(DIED)),
        ...(cargoOver(state) ? ['The party can\'t carry everything it has now: pick what to leave behind on the map.'] : []),
        r.pending ? `The quest is completed${r.prize ? '' : ', and pays,'} once the party is back in ${GUILD.city}. The full report waits at the city gate.` : 'The full report is waiting at the city gate.',
      ];
    }

    const layer = this.add.container(0, 0).setDepth(1000);
    layer.add(this.add.rectangle(0, 0, WIDTH, HEIGHT, COLORS.shade, COLORS.shadeAlpha + 0.1).setOrigin(0).setInteractive());
    layer.add(panel(this, WIDTH / 2 - 300, 60, 600, 520));
    layer.add(text(this, WIDTH / 2, 100, title, {
      fontSize: '36px', color: win ? COLORS.gold : COLORS.bad,
    }).setOrigin(0.5));
    // The report can be long (days pass on the way home): show it in a scrolling list.
    const report = new ScrollList(this, WIDTH / 2 - 280, 136, 560, 360, 4);
    report.root.setDepth(1001);
    report.setItems(lines.map((line) => {
      const t = text(this, 0, 0, line, { fontSize: '14px', wordWrap: { width: 540 }, lineSpacing: 2 });
      return { obj: this.add.container(0, 0, [t]), height: t.height };
    }), 'top');
    layer.add(this.demo
      ? button(this, WIDTH / 2 - 120, 510, 240, 50, 'Return to Camp', () => this.scene.start('DemoCamp'), { fontSize: 18 })
      // The leader died: someone else takes over before anything else (or the game is over).
      : needsLeader(requireState())
        ? button(this, WIDTH / 2 - 120, 510, 240, 50, isGameOver(requireState()) ? 'Continue' : 'Choose a New Leader', () => this.scene.start('Leader',
          this.showmatch ? { returnTo: 'Guild', data: { tab: 'ranks' } } : { returnTo: requireState().travel ? 'Region' : 'City' }), { fontSize: 18 })
      : this.showmatch
        ? button(this, WIDTH / 2 - 120, 510, 240, 50, 'Back to the Guild', () => this.scene.start('Guild', { tab: 'ranks' }), { fontSize: 18 })
      : requireState().travel
        ? button(this, WIDTH / 2 - 120, 510, 240, 50, 'Back to the Road', () => this.scene.start('Region'), { fontSize: 18 })
        : button(this, WIDTH / 2 - 120, 510, 240, 50, `Return to ${GUILD.city}`, () => this.scene.start('City'), { fontSize: 18 }));
  }
}

/**
 * A skill's AP cost as an icon, centered on (x, y): a ring for free, otherwise a pip per AP.
 */
function apIcon(scene: Phaser.Scene, x: number, y: number, cost: ApCost, color: number): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics({ x, y });
  const R = 3.5;
  if (cost === 0) g.lineStyle(1.5, color, 1).strokeCircle(0, 0, R);
  else {
    g.fillStyle(color, 1);
    for (let i = 0; i < cost; i++) g.fillCircle((i - (cost - 1) / 2) * 8, 0, R);
  }
  return g;
}

/** A Collect Resources item or a Treasure Hunt chest at (cx, cy), about 2r across, by its look (questTypes.collect.resources in guild.json). */
function drawResource(g: Phaser.GameObjects.Graphics, look: ResourceLook, cx: number, cy: number, r: number): void {
  switch (look) {
    case 'herb':
      g.fillStyle(0x3f8f3a, 1).fillEllipse(cx - r * 0.45, cy - r * 0.1, r * 0.8, r * 1.5).fillEllipse(cx + r * 0.45, cy - r * 0.1, r * 0.8, r * 1.5);
      g.fillStyle(0x5cbf4f, 1).fillEllipse(cx, cy - r * 0.35, r * 0.8, r * 1.6);
      g.fillStyle(0xc9a15a, 1).fillRect(cx - r * 0.5, cy + r * 0.45, r, r * 0.3);
      break;
    case 'mushroom':
      g.fillStyle(0xe8dcc0, 1).fillRect(cx - r * 0.25, cy - r * 0.1, r * 0.5, r * 1.0);
      g.fillStyle(0xc0392b, 1).fillEllipse(cx, cy - r * 0.2, r * 1.9, r * 1.1);
      g.fillStyle(0xffffff, 1).fillCircle(cx - r * 0.4, cy - r * 0.35, r * 0.15).fillCircle(cx + r * 0.3, cy - r * 0.45, r * 0.12);
      break;
    case 'ore':
      g.fillStyle(0x6d6f78, 1).fillTriangle(cx - r, cy + r * 0.7, cx + r, cy + r * 0.7, cx - r * 0.2, cy - r * 0.9);
      g.fillStyle(0x8a8d97, 1).fillTriangle(cx - r * 0.2, cy - r * 0.9, cx + r, cy + r * 0.7, cx + r * 0.6, cy - r * 0.3);
      g.fillStyle(0xd98b3a, 1).fillCircle(cx - r * 0.2, cy + r * 0.1, r * 0.17).fillCircle(cx + r * 0.35, cy + r * 0.35, r * 0.13);
      break;
    case 'logs':
      g.fillStyle(0x7a4e2a, 1).fillRect(cx - r, cy - r * 0.15, r * 2, r * 0.55).fillRect(cx - r * 0.8, cy - r * 0.75, r * 1.8, r * 0.55);
      g.fillStyle(0xd6aa6a, 1).fillCircle(cx + r, cy + r * 0.12, r * 0.28).fillCircle(cx + r, cy - r * 0.48, r * 0.28);
      break;
    case 'crystal':
      g.fillStyle(0x5fd3e8, 1).fillTriangle(cx, cy - r * 1.1, cx - r * 0.55, cy + r * 0.1, cx + r * 0.55, cy + r * 0.1);
      g.fillStyle(0x3aa6c2, 1).fillTriangle(cx - r * 0.55, cy + r * 0.1, cx + r * 0.55, cy + r * 0.1, cx, cy + r * 0.8);
      g.fillStyle(0xb8f2ff, 1).fillTriangle(cx - r * 0.15, cy - r * 0.6, cx - r * 0.35, cy, cx, cy);
      break;
    case 'roots':
      g.lineStyle(Math.max(2, r * 0.22), 0xb08455, 1);
      g.lineBetween(cx, cy - r * 0.6, cx - r * 0.6, cy + r * 0.8).lineBetween(cx, cy - r * 0.6, cx + r * 0.1, cy + r * 0.9).lineBetween(cx, cy - r * 0.6, cx + r * 0.7, cy + r * 0.6);
      g.fillStyle(0x5cbf4f, 1).fillEllipse(cx - r * 0.25, cy - r * 0.85, r * 0.5, r * 0.8).fillEllipse(cx + r * 0.25, cy - r * 0.85, r * 0.5, r * 0.8);
      break;
    case 'chest':
      g.fillStyle(0x7a4a22, 1).fillRect(cx - r, cy - r * 0.3, r * 2, r * 1.1);
      g.fillStyle(0x9a6232, 1).fillEllipse(cx, cy - r * 0.3, r * 2, r * 1.1).fillRect(cx - r, cy - r * 0.3, r * 2, r * 0.25);
      g.fillStyle(0xd9a84a, 1).fillRect(cx - r, cy - r * 0.12, r * 2, r * 0.16).fillRect(cx - r * 0.18, cy - r * 0.25, r * 0.36, r * 0.5);
      g.fillStyle(0x3a2410, 1).fillRect(cx - r * 0.06, cy - r * 0.05, r * 0.12, r * 0.16);
      break;
    case 'crate':
      g.fillStyle(0x9a6b3a, 1).fillRect(cx - r * 0.9, cy - r * 0.8, r * 1.8, r * 1.6);
      g.lineStyle(Math.max(1, r * 0.15), 0x6b4522, 1).strokeRect(cx - r * 0.9, cy - r * 0.8, r * 1.8, r * 1.6)
        .lineBetween(cx - r * 0.9, cy - r * 0.8, cx + r * 0.9, cy + r * 0.8).lineBetween(cx + r * 0.9, cy - r * 0.8, cx - r * 0.9, cy + r * 0.8);
      break;
    default: // sack
      g.fillStyle(0xd8d2c2, 1).fillCircle(cx, cy + r * 0.2, r);
      g.fillStyle(0xb8b09c, 1).fillTriangle(cx - r * 0.55, cy - r * 1.05, cx + r * 0.55, cy - r * 1.05, cx, cy - r * 0.45);
      g.fillStyle(0x8a6a3a, 1).fillRect(cx - r * 0.45, cy - r * 0.6, r * 0.9, r * 0.22);
  }
}
