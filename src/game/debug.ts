/**
 * Debug mode, switched on in the Settings screen and kept in the browser (not in save files). While it's on:
 * the guild hall and the slave market can be refreshed, every party member's name, look and talent can be changed
 * (Manage Party > Customize), and the party's gold and renown can be set from the city header.
 */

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
