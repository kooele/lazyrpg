import { test } from 'vitest';
import { QUEST_TYPES } from '../../src/data/types';
import { makeQuest } from '../../src/game/board';
import { makeRng } from '../../src/game/character';
import { GUILD } from '../../src/data/guild';
import { referenceSize } from '../../src/game/power';
import { runQuestBattle } from './questsim';

test('quest sim smoke', () => {
  for (const level of [5, 12]) {
    const q = makeQuest(level < 8 ? 'D' : 'C', 1, makeRng(level), false, 'subjugation');
    for (const type of QUEST_TYPES) {
      const count = Math.max(0.5, Math.round(q.count * GUILD.questTypes.enemyScale[type] * 20) / 20);
      const rs = [1, 2, 3].map((s) => runQuestBattle({ level, talent: 'profile', quality: 'expected', size: referenceSize(level) }, { stage: q.stage, count, foes: q.foes, type }, s * 7919));
      process.stdout.write(`L${level} ${type.padEnd(11)} ${rs.map((r) => `${r.win ? 'W' : 'L'} c${r.completion.toFixed(2)} s${r.score.toFixed(2)} rd${r.rounds}`).join(' | ')}\n`);
    }
  }
}, 600000);
