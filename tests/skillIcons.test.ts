import { describe, expect, it } from 'vitest';
import { BASIC_SKILLS, OFFHANDS, PASSIVE_SKILLS, SKILLS, TREE_SKILLS, WEAPONS } from '../src/data/content';
import { SKILL_ICONS, WEAPON_SKILL_ICONS, allSkillIcons, skillIcon, skillIconKey, skillIconSvg } from '../src/art/skillIcons';

describe('skill icons', () => {
  it('every skill an adventurer can have has an icon (weapon skills as each weapon draws them)', () => {
    const missing: string[] = [];
    for (const id of [...TREE_SKILLS, ...PASSIVE_SKILLS, ...BASIC_SKILLS]) if (!skillIcon(id)) missing.push(id);
    for (const o of Object.values(OFFHANDS)) for (const id of o.skills) if (!skillIcon(id)) missing.push(`${id} (${o.id})`);
    for (const w of Object.values(WEAPONS)) for (const id of w.skills) if (!skillIcon(id, w.id)) missing.push(`${id} (${w.id})`);
    expect(missing).toEqual([]);
  });

  it('icons only name skills and weapons that exist', () => {
    expect(Object.keys(SKILL_ICONS).filter((id) => !SKILLS[id])).toEqual([]);
    for (const [id, byWeapon] of Object.entries(WEAPON_SKILL_ICONS)) {
      expect(SKILLS[id], id).toBeDefined();
      for (const w of Object.keys(byWeapon)) expect(WEAPONS[w]?.skills, `${id} (${w})`).toContain(id);
    }
  });

  it('a shared weapon skill takes the icon of the weapon in hand; others have one icon', () => {
    expect(skillIconKey('basic_attack', 'spear')).toBe('skill-basic_attack@spear');
    expect(skillIconKey('basic_attack', 'staff')).not.toBe(skillIconKey('basic_attack', 'spear'));
    expect(skillIconKey('heal', 'spear')).toBe('skill-heal');
    expect(skillIconKey('no_such_skill')).toBeNull();
    const keys = allSkillIcons().map(([k]) => k);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toContain('skill-basic_attack@spear');
  });

  it('draws as white SVG with only the paths an icon has', () => {
    const svg = skillIconSvg({ d: 'M0 0L24 24' });
    expect(svg).toContain('viewBox="0 0 24 24"');
    expect(svg).toContain('stroke="#fff"');
    expect(svg.match(/<path/g)).toHaveLength(1);
    expect(skillIconSvg(SKILL_ICONS.shadow_step).match(/<path/g)).toHaveLength(3);
  });
});
