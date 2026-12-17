/**
 * Debug mode, switched on in the Settings screen and kept in the browser (not in save files). While it's on:
 * the quest board, the guild hall and the slave market can be refreshed, every party member's name, look and talent
 * can be changed (Manage Party > Customize), their level, XP, Health, Morale, Obedience and relationship can be set
 * (Manage Party: click the value), and the party's gold and renown can be set from the city header.
 */

import { xpToNext } from '../data/content';
import type { Character } from '../data/types';
import { grantXp, sanitizeLoadout } from './character';
import { healthOf, moraleOf } from './condition';
import { isPartyMember, isSlave, partyMemberTerms, relationshipOf, setRelationship, talentPriceFactor } from './contracts';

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

/** What debug mode can set on a party member (Manage Party). */
export type DebugField = 'level' | 'xp' | 'health' | 'morale' | 'obedience' | 'relationship';

/** Highest level debug mode sets (what a save file allows). */
const MAX_LEVEL = 99;

/** The range each field takes, for the dialog's message. */
export const DEBUG_RANGE: Record<DebugField, string> = {
  level: `1-${MAX_LEVEL}`, xp: '0 or more', health: '0-100', morale: '0-100', obedience: '0-100', relationship: '0-100',
};

/** A party member's current value of `field`. */
export function debugValue(c: Character, field: DebugField): number {
  switch (field) {
    case 'level': return c.level;
    case 'xp': return c.xp;
    case 'health': return healthOf(c);
    case 'morale': return moraleOf(c);
    case 'obedience': return isSlave(c) ? Math.floor(c.contract.obedience) : 0;
    case 'relationship': return Math.round(relationshipOf(c));
  }
}

/**
 * Debug: set a party member's `field` to `n` (kept within its range). A new level keeps their XP below the next
 * level's and gives back skill points they no longer have; XP past the next level levels them up, as earning it
 * would. A Party Member's pay follows their level.
 */
export function debugSet(c: Character, field: DebugField, n: number): void {
  const pct = Math.max(0, Math.min(100, Math.round(n)));
  switch (field) {
    case 'level':
      c.level = Math.max(1, Math.min(MAX_LEVEL, Math.round(n)));
      c.xp = Math.min(c.xp, xpToNext(c.level) - 1);
      break;
    case 'xp':
      c.xp = 0;
      grantXp(c, Math.max(0, Math.round(n)));
      if (c.level > MAX_LEVEL) {
        c.level = MAX_LEVEL;
        c.xp = 0;
      }
      break;
    case 'health':
      c.health = pct;
      return;
    case 'morale':
      c.morale = pct;
      return;
    case 'obedience':
      if (isSlave(c)) c.contract.obedience = pct;
      return;
    case 'relationship':
      setRelationship(c, pct);
      return;
  }
  sanitizeLoadout(c);
  if (isPartyMember(c)) Object.assign(c.contract, partyMemberTerms(c.level, talentPriceFactor(c)));
}
