// Applies the design sheet's Skill Data tab to src/data/skills.json.
// Download the tab as CSV (File > Download > Comma-separated values), then: npm run sheet:import -- <file.csv>
// Lists what changed; writes nothing if the result wouldn't load in the game.
import { it } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { importSkillData } from './importSkills';

const FILE = 'src/data/skills.json';

it('imports the Skill Data tab', () => {
  const csvPath = process.env.SHEET_CSV;
  if (!csvPath) throw new Error('Give the CSV file: npm run sheet:import -- <file.csv>');
  const { text, changes, warnings } = importSkillData(readFileSync(csvPath, 'utf8'), readFileSync(FILE, 'utf8'));
  for (const w of warnings) console.warn(`! ${w}`);
  if (!changes.length) return console.log('No changes: skills.json already matches the sheet.');
  if (process.env.SHEET_DRY_RUN) console.log('Dry run: nothing written.');
  else writeFileSync(FILE, text);
  console.log(`${changes.length} change(s):\n${changes.map((c) => `  ${c}`).join('\n')}`);
});
