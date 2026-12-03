# Quest types (plan 'questtypes'): score, wins, completion and failures per type and level, and each type's
# threatScale: the power factor at which the model's curve gives the score the battles got.
#   python3 tools/balance/fittypes.py <report>[,<report>...] [--relative]
# The model ratio of each cell already includes the type's current threatScale (questFighters), so the fitted value
# is the current one times exp(mean log(model ratio / ratio implied by the score)), levels weighted by how much a
# score there says (p(1-p): a level where everything is won says little). Several reports are pooled (one run with
# `--foes plain`, another with the types). --relative: measure each type against 'plain' (the same quests fought edge
# to edge, untyped: the model's own yardstick) level by level, so what the reference party or the levels get wrong
# cancels out; without plain in the reports, against Subjugation.
import json, math, os, sys
here = os.path.dirname(os.path.abspath(__file__))
root = os.path.join(here, '..', '..')
guild = json.load(open(f'{root}/src/data/guild.json'))
a, b = guild['strength']['winCurve']['a'], guild['strength']['winCurve']['b']
qt = guild['questTypes']
fail_below = qt['failBelow']
cur = qt.get('threatScale', {})

def implied(p):
    p = min(0.97, max(0.03, p))
    return math.exp((math.log(p / (1 - p)) - a) / b)

g = {}
for name in sys.argv[1].split(','):
    d = json.load(open(f'{here}/out/{name}.json'))
    for s, runs in zip(d['summary'], d['runs']):
        t = s['quest'].get('type') or 'plain'; L = s['party']['level']
        v = g.setdefault((t, L), {'n': 0, 'score': 0, 'win': 0, 'comp': 0, 'fail': 0, 'lr': 0, 'rounds': 0, 'hl': 0})
        for r in runs:
            v['n'] += 1; v['score'] += r['score']; v['win'] += r['win']; v['comp'] += r.get('completion', r['win'])
            v['fail'] += r.get('share', r['win']) < fail_below; v['lr'] += math.log(s['ratio']); v['rounds'] += r['rounds']; v['hl'] += r['healthLoss']

types = [t for t in ['plain', 'subjugation', 'collect', 'explore', 'assault', 'defense'] if any(k[0] == t for k in g)]
levels = sorted({L for (_, L) in g})
rel = '--relative' in sys.argv
base = 'plain' if 'plain' in types else 'subjugation'

def off(t, L):
    """log(model ratio / implied ratio) for type t at level L, and its weight."""
    v = g[(t, L)]; n = v['n']; p = v['score'] / n
    return v['lr'] / n - math.log(implied(p)), max(0.02, p * (1 - p)) * n

fit = {}
print(f"{'type':12} {'lvl':>3} {'score':>6} {'model':>6} {'wins':>5} {'compl':>6} {'fails':>6} {'hpLost':>6} {'rounds':>6}  scale")
for t in types:
    num = den = 0
    for L in levels:
        v = g.get((t, L))
        if not v: continue
        n = v['n']; p = v['score'] / n; lr = v['lr'] / n
        model = 1 / (1 + math.exp(-(a + b * lr)))
        x, w = off(t, L)
        if rel and (base, L) in g and t != base: x -= off(base, L)[0]
        elif rel and t != base: continue
        num += w * x; den += w
        print(f"{t:12} {L:3} {p:6.0%} {model:6.0%} {v['win'] / n:5.0%} {v['comp'] / n:6.0%} {v['fail'] / n:6.0%} {v['hl'] / n:6.0%} {v['rounds'] / n:6.1f}  x{math.exp(x) * cur.get(t, 1):.2f}")
    if den: fit[t] = cur.get(t, 1) * math.exp(num / den)
if rel: fit[base] = 1
print('threatScale' + (f' (against {base}, level by level)' if rel else '') + ': ' + ', '.join(f'{t} {fit[t]:.3f}' for t in types if t in fit))
json.dump({t: round(fit[t], 3) for t in fit if t != 'plain'}, open(f'{here}/out/typescale.json', 'w'))
