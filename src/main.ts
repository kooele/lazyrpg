import Phaser from 'phaser';
import '@fontsource/eb-garamond/400.css';
import '@fontsource/eb-garamond/400-italic.css';
import '@fontsource/eb-garamond/600.css';
import '@fontsource/eb-garamond/700.css';
import '@fontsource/cinzel/700.css';
import { BattleScene } from './scenes/BattleScene';
import { BootScene } from './scenes/BootScene';
import { CharacterCreatorScene } from './scenes/CharacterCreatorScene';
import { DemoCampScene } from './scenes/DemoCampScene';
import { EstateScene } from './scenes/EstateScene';
import { CityScene } from './scenes/CityScene';
import { GuildScene } from './scenes/GuildScene';
import { ResidenceScene } from './scenes/ResidenceScene';
import { ChurchScene } from './scenes/ChurchScene';
import { MarketScene } from './scenes/MarketScene';
import { NegotiateScene } from './scenes/NegotiateScene';
import { PartyScene } from './scenes/PartyScene';
import { RegionScene } from './scenes/RegionScene';
import { LeaderScene } from './scenes/LeaderScene';
import { MainMenuScene } from './scenes/MainMenuScene';
import { SaveLoadScene } from './scenes/SaveLoadScene';
import { GlossaryScene } from './scenes/GlossaryScene';
import { EquipmentScene } from './scenes/EquipmentScene';
import { SmithyScene } from './scenes/SmithyScene';
import { WorkshopScene } from './scenes/WorkshopScene';
import { HuntersGuildScene } from './scenes/HuntersGuildScene';
import { SponsorsScene } from './scenes/SponsorsScene';
import { MarketplaceScene } from './scenes/MarketplaceScene';
import { session } from './game/session';
import { STARTUP_GRAPHICS } from './game/settings';
import { SettingsScene } from './scenes/SettingsScene';
import { CampaignScene } from './scenes/CampaignScene';
import { HEIGHT, UI_SCALE, WIDTH } from './ui/widgets';

/**
 * Canvas text is measured when it is made, so the fonts must be ready before the first screen draws: wait for them
 * (but not forever: without them the game falls back to Georgia).
 */
async function loadFonts(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  const fonts = ['16px "EB Garamond"', 'italic 16px "EB Garamond"', '600 16px "EB Garamond"', 'bold 16px "EB Garamond"', 'bold 16px "Cinzel"'];
  const timeout = new Promise<void>((resolve) => setTimeout(resolve, 3000));
  await Promise.race([Promise.all(fonts.map((f) => document.fonts.load(f))).then(() => undefined), timeout]).catch(() => undefined);
}

await loadFonts();

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  // Render at the Resolution setting; scenes zoom their camera by UI_SCALE.
  width: Math.round(WIDTH * UI_SCALE),
  height: Math.round(HEIGHT * UI_SCALE),
  // Clear: the page's parchment backdrop shows behind every screen (see applyTheme).
  transparent: true,
  antialias: true,
  // A turn-based game gains little past 60 frames a second; the player picks the cap in Settings.
  fps: { limit: STARTUP_GRAPHICS.frameCap },
  // Which graphics chip to ask for on computers with two (Settings).
  render: { powerPreference: STARTUP_GRAPHICS.gpu },
  // FIT sizes the canvas; the page (#game, a centred flexbox) centres it. Phaser's own centring would add margins on
  // top of that and push the canvas off-centre, down past the bottom on tall screens.
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.NO_CENTER },
  // Two fingers: pinch to zoom the battle map.
  input: { activePointers: 2 },
  scene: [BootScene, MainMenuScene, CityScene, GuildScene, HuntersGuildScene, SponsorsScene, MarketScene, ResidenceScene, ChurchScene, EstateScene, NegotiateScene, PartyScene, EquipmentScene, SmithyScene, WorkshopScene, MarketplaceScene, DemoCampScene, RegionScene, LeaderScene, CharacterCreatorScene, SaveLoadScene, GlossaryScene, SettingsScene, CampaignScene, BattleScene],
});

// Handy for debugging from the browser console: `lazyrpg.scene.getScenes(true)`,
// `lazyrpgSession.state.gold = 5000`.
Object.assign(window as unknown as Record<string, unknown>, { lazyrpg: game, lazyrpgSession: session });
