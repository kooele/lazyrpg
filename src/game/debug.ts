/**
 * Debug mode, switched on in the Settings screen and kept in the browser (not in save files). While it's on:
 * the guild hall and the slave market can be refreshed, every party member's name, look, talent, level, XP and traits
 * can be changed (Manage Party > Customize), and the party's gold and renown can be set from the city header.
 */
import { xpToNext } from '../data/content';
import type { Character } from '../data/types';
import { fitToLevel } from './demo';

const STORAGE_KEY = 'lazyrpg.debug';

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

let enabled = (() => {
  try {
    return storage()?.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
})();

export const debugMode = (): boolean => enabled;

export function setDebugMode(on: boolean): void {
  enabled = on;
  try {
    const st = storage();
    if (on) st?.setItem(STORAGE_KEY, '1');
    else st?.removeItem(STORAGE_KEY);
  } catch {
    // It lasts until the page is closed.
  }
}

/** The highest level a member can be set to (the highest a save takes). */
export const DEBUG_MAX_LEVEL = 99;

/** Put a member at a level (1 to DEBUG_MAX_LEVEL) with no XP. Going down unlearns what the lower level can't have (see sanitizeLoadout). */
export function setLevel(c: Character, level: number): void {
  fitToLevel(c, Math.max(1, Math.min(DEBUG_MAX_LEVEL, Math.round(level))));
}

/** Set a member's XP toward the next level; as much as that takes or more levels them up, and the rest carries over. */
export function setXp(c: Character, xp: number): void {
  c.xp = Math.max(0, Math.round(xp));
  while (c.xp >= xpToNext(c.level) && c.level < DEBUG_MAX_LEVEL) {
    c.xp -= xpToNext(c.level);
    c.level += 1;
  }
  c.xp = Math.min(c.xp, xpToNext(c.level) - 1);
}
