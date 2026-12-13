// Campaign difficulty: chosen when a new game starts, kept in its save, and fixed for that campaign.
import type { CampaignSettings, GameState, GameSpeed, LayerDifficulty } from '../data/types';

export const DEFAULT_CAMPAIGN: CampaignSettings = { speed: 'normal', strategy: 'normal', tactics: 'normal' };

export interface CampaignOption<T> {
  id: T;
  label: string;
  /** What it changes, for the campaign screen. */
  effect: string;
}

/** Game Speed: how long the grind is. The factor multiplies the XP and renown the party gains. */
export const SPEED_OPTIONS: (CampaignOption<GameSpeed> & { factor: number })[] = [
  { id: 'normal', label: 'Normal', effect: 'Full XP and renown.', factor: 1 },
  { id: 'slow', label: 'Slow', effect: 'Half the XP and renown.', factor: 0.5 },
  { id: 'verySlow', label: 'Very Slow', effect: 'A quarter of the XP and renown.', factor: 0.25 },
];

/** Strategy Layer: how hard it is to stay afloat. The factor multiplies the gold the party earns. */
export const STRATEGY_OPTIONS: (CampaignOption<LayerDifficulty> & { factor: number })[] = [
  { id: 'normal', label: 'Normal', effect: 'Full income.', factor: 1 },
  { id: 'hard', label: 'Hard', effect: '20% less income.', factor: 0.8 },
  { id: 'veryHard', label: 'Very Hard', effect: '40% less income.', factor: 0.6 },
];

/** Tactical Layer: how hard battles are. Enemies' Health, P.Atk, M.Atk and Defense are raised by `boost`. */
export const TACTICS_OPTIONS: (CampaignOption<LayerDifficulty> & { boost: number })[] = [
  { id: 'normal', label: 'Normal', effect: 'Enemies as they are.', boost: 0 },
  { id: 'hard', label: 'Hard', effect: 'Enemies have 25% more Health, P.Atk, M.Atk and Defense.', boost: 0.25 },
  { id: 'veryHard', label: 'Very Hard', effect: 'Enemies have 50% more Health, P.Atk, M.Atk and Defense.', boost: 0.5 },
];

const campaignOf = (state: Pick<GameState, 'campaign'>) => state.campaign ?? DEFAULT_CAMPAIGN;

/** XP or renown the party gains, for the campaign's Game Speed. */
export function gainFor(state: Pick<GameState, 'campaign'>, amount: number): number {
  const f = SPEED_OPTIONS.find((o) => o.id === campaignOf(state).speed)?.factor ?? 1;
  return f === 1 ? amount : Math.round(amount * f);
}

/** Gold the party earns (quest rewards, odd jobs, sales, bounties, trophies), for the campaign's Strategy Layer. */
export function incomeFor(state: Pick<GameState, 'campaign'>, gold: number): number {
  const f = STRATEGY_OPTIONS.find((o) => o.id === campaignOf(state).strategy)?.factor ?? 1;
  return f === 1 ? gold : Math.round(gold * f);
}

/** How much enemies' Health, P.Atk, M.Atk and Defense are raised, for the campaign's Tactical Layer (0.25 = +25%). */
export function enemyBoost(state: Pick<GameState, 'campaign'>): number {
  return TACTICS_OPTIONS.find((o) => o.id === campaignOf(state).tactics)?.boost ?? 0;
}

/** "Game Speed: Slow · Strategy: Hard · Tactics: Normal". */
export function campaignSummary(c: CampaignSettings): string {
  const label = <T>(list: CampaignOption<T>[], id: T) => list.find((o) => o.id === id)?.label ?? '';
  return `Game Speed: ${label(SPEED_OPTIONS, c.speed)} · Strategy: ${label(STRATEGY_OPTIONS, c.strategy)} · Tactics: ${label(TACTICS_OPTIONS, c.tactics)}`;
}
