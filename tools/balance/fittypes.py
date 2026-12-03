# Quest types (plan 'questtypes'): score, wins, completion and failures per type and level, and each type's
# threatScale: the power factor at which the model's curve gives the score the battles got.
#   python3 tools/balance/fittypes.py <report> [--relative]
# The model ratio of each cell already includes the type's current threatScale (questFighters), so the fitted value
# is the current one times exp(mean log(model ratio / ratio implied by the score)), levels weighted by how much a
# score there says (p(1-p): a level where everything is won says little). --relative: divide by Subjugation's, so
# Subjugation stays at 1 and the others are measured against it rather than against the edge-to-edge model.
import json, math, os, sys
here = os.path.dirname(os.path.abspath(__file__))
root = os.path.join(here, '..', '..')
d = json.load(open(f'{here}/out/{sys.argv[1]}.json'))
guild = json.load(open(f'{root}/src/data/guild.json'))
a, b = guild['strength']['winCurve']['a'], guild['strength']['winCurve']['b']
qt = guild['questTypes']
fail_below = qt['failBelow']
cur = qt.get('threatScale', {})

def implied(p):
    p = min(0.97, max(0.03, p))
    return math.exp((math.log(p / (1 - p)) - a) / b)

g = {}
for s, runs in zip(d['summary'], d['runs']):
    t = s['quest']['type']; L = s['party']['level']
    v = g.setdefault((t, L), {'n': 0, 'score': 0, 'win': 0, 'comp': 0, 'fail': 0, 'lr': 0, 'rounds': 0, 'hl': 0})
    for r in runs:
        v['n'] += 1; v['score'] += r['score']; v['win'] += r['win']; v['comp'] += r['completion']
        v['fail'] += r['share'] < fail_below; v['lr'] += math.log(s['ratio']); v['rounds'] += r['rounds']; v['hl'] += r['healthLoss']

types = ['subjugation', 'collect', 'explore', 'assault', 'defense']
levels = sorted({L for (_, L) in g})
fit = {}
print(f"{'type':12} {'lvl':>3} {'score':>6} {'model':>6} {'wins':>5} {'compl':>6} {'fails':>6} {'hpLost':>6} {'rounds':>6}  scale")
for t in types:
    num = den = 0
    for L in levels:
        v = g.get((t, L))
        if not v: continue
        n = v['n']; p = v['score'] / n; lr = v['lr'] / n
        model = 1 / (1 + math.exp(-(a + b * lr)))
        w = max(0.02, p * (1 - p)) * n
        x = lr - math.log(implied(p))
        num += w * x; den += w
        print(f"{t:12} {L:3} {p:6.0%} {model:6.0%} {v['win'] / n:5.0%} {v['comp'] / n:6.0%} {v['fail'] / n:6.0%} {v['hl'] / n:6.0%} {v['rounds'] / n:6.1f}  x{math.exp(x) * cur.get(t, 1):.2f}")
    if den: fit[t] = cur.get(t, 1) * math.exp(num / den)
rel = '--relative' in sys.argv
base = fit.get('subjugation', 1) if rel else 1
print('threatScale' + (' (relative to Subjugation)' if rel else '') + ': ' + ', '.join(f'{t} {fit[t] / base:.3f}' for t in types if t in fit))
json.dump({t: round(fit[t] / base, 3) for t in fit}, open(f'{here}/out/typescale.json', 'w'))
