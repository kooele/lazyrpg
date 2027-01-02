# The enemy design for people to read: writes docs/plans/enemy-armor.md's tables from design.json and the stats in
# enemies.json as they are now, and lists every type a pass had to leave the design for.   python3 tools/balance/design.py
import json, os, re
here = os.path.dirname(os.path.abspath(__file__))
root = f'{here}/../..'
design = json.load(open(f'{here}/design.json'))['enemies']
data = json.load(open(f'{root}/src/data/enemies.json'))
enemies = data['enemies']
most = {}
for g in data['groups'].values():
    for t, _, hi in g['members']:
        most[t] = max(most.get(t, 0), hi)
out = []
for cat, name in data['categories'].items():
    rows = [(k, v) for k, v in enemies.items() if v['category'] == cat]
    out += [f'### {name}', '', '| Enemy | Level | Most in a Group | Armor | Resist | Health | Attack | Why |', '|---|---|---|---|---|---|---|---|']
    for k, v in rows:
        s, d = v['stats'], design[k]
        out.append(f"| {v['name']} | {v['level']} | {most.get(k, 1)} | {s['defense']}{'' if s['defense'] == d['armor'] else f' (designed {d['armor']})'} | {s['resist']} | {s['health']} | {max(s['pAtk'], s.get('mAtk', 0))} | {d['why']} |")
    out.append('')
look = []
for k, v in enemies.items():
    s, d = v['stats'], design[k]
    lo, hi = d['health']
    if s['defense'] != d['armor']:
        was = s['health'] * (100 + s['defense']) / (100 + d['armor'])
        look.append(f"| {v['name']} | {d['armor']} | about {round(was, -1):,.0f} | {lo:,} to {hi:,} | **{s['defense']}** | **{s['health']:,}** |")
path = f'{root}/docs/plans/enemy-armor.md'
doc = open(path).read()
for name, lines in (('tables', out), ('look', ['| Enemy | Designed Armor | Health That Needed | Reasonable Health | Armor Now | Health Now |', '|---|---|---|---|---|---|'] + look if look else ['None.'])):
    doc, n = re.subn(rf'(<!-- {name} -->)[\s\S]*?(<!-- /{name} -->)', lambda m: m[1] + '\n' + '\n'.join(lines).strip() + '\n' + m[2], doc)
    assert n == 1, name
open(path, 'w').write(doc)
print('\n'.join(look))
