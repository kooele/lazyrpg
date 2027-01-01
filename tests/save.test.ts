// What a save stores still points at the game's data: a game well under way comes back exactly as it was.
import { describe, expect, it } from 'vitest';
import { createCharacter, grantXp, makeRng } from '../src/game/character';
import { advanceDays, newCampaign } from '../src/game/city';
import { addItem } from '../src/game/inventory';
import { autoSpendPoints, randomAdventurer } from '../src/game/people';
import { GAME_VERSION, parseSave, serializeSave, versionLine } from '../src/game/save';
import { orderGear } from '../src/game/smithy';
import { gear } from '../src/game/gear';

describe('save files', () => {
  it('a game weeks in comes back as it was: skills, gear, quests, rivals, the market and orders', () => {
    const rng = makeRng(11);
    const s = newCampaign(createCharacter('Main', '#3d7be0', 'spear'), 'Testers', rng);
    s.gold = 100000;
    for (let i = 0; i < 5; i++) {
      const c = randomAdventurer(3 + i * 4, rng);
      c.contract = { type: 'contract', basePay: 50, lootPct: 10, termWeeks: 6, startDay: 1, endDay: 43, greed: 1 };
      c.relationship = 30;
      s.party.push(c);
    }
    grantXp(s.party[0], 5000);
    autoSpendPoints(s.party[0], rng);
    for (const c of s.party) orderGear(s, c.id, 'weapon', 'spear', 'masterwork');
    addItem(s, 'armor', gear('plate', 'fine'), s.mainId);
    advanceDays(s, 20, rng);
    const r = parseSave(serializeSave(s));
    if (!r.ok) throw new Error(r.error);
    expect(r.state).toEqual(JSON.parse(JSON.stringify(s)));
  });

  it('a save of another major version does not load', () => {
    const file = JSON.parse(serializeSave(newCampaign(createCharacter('Main', '#3d7be0', 'spear'), 'Testers', makeRng(1))));
    const [major, minor] = versionLine(GAME_VERSION).split('.').map(Number);
    file.version = `${major}.${minor - 1}.9.9`;
    const r = parseSave(JSON.stringify(file));
    expect(!r.ok && r.error).toMatch(/only load in the same major version/);
  });
});
