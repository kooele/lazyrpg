# The win curve and the expected party's correction by level, fitted together to battles' scores:
#   python3 tools/balance/fitlevels.py <report>[,<report>...]
# score = 1 / (1 + e^-(a + b (ln ratio + 2 ln c(level)))), c going straight from 1 at level 3 to its value at level 25
# (strength.winCurve and strength.skillGroupCorrection in guild.json; the ratios already hold the current correction,
# so the one printed is the current one times c). Then, by level: the battles' score, the model's as it is and as
# fitted, and the fight lengths. Recompute old reports with remeta.sim.ts after changing enemies or the model.
import json, math, os, sys
here = os.path.dirname(os.path.abspath(__file__))
strength = json.load(open(f'{here}/../../src/data/guild.json'))['strength']
rows = []
for name in sys.argv[1].split(','):
    d = json.load(open(f'{here}/out/{name}.json'))
    for s, runs in zip(d['summary'], d['runs']):
        rows.append((math.log(s['ratio']), s['party']['level'], [r['score'] for r in runs], [r['rounds'] for r in runs]))
sig = lambda z: 1 / (1 + math.exp(-z))
at = lambda L: max(0, min(1, (L - 3) / 22))  # how much of the level-25 correction applies

def solve3(A, y):
    M = [r[:] + [v] for r, v in zip(A, y)]
    for i in range(3):
        p = max(range(i, 3), key=lambda k: abs(M[k][i])); M[i], M[p] = M[p], M[i]
        for k in range(3):
            if k != i:
                f = M[k][i] / M[i][i]; M[k] = [u - f * v for u, v in zip(M[k], M[i])]
    return [M[i][3] / M[i][i] for i in range(3)]

w = [strength['winCurve']['a'], strength['winCurve']['b'], 0.0]  # a, b, and b x 2 ln c(25)
for _ in range(50):
    g = [0.0] * 3; H = [[1e-9 if i == j else 0.0 for j in range(3)] for i in range(3)]
    for x, L, sc, _r in rows:
        f = (1, x, at(L)); p = sig(sum(a * b for a, b in zip(w, f))); n = len(sc); e = sum(sc) - n * p; q = n * p * (1 - p)
        for i in range(3):
            g[i] += e * f[i]
            for j in range(3): H[i][j] += q * f[i] * f[j]
    step = solve3(H, g); w = [a + b for a, b in zip(w, step)]
    if max(map(abs, step)) < 1e-9: break
a, b = w[0], w[1]; c = math.exp(w[2] / (2 * b)); now = strength['skillGroupCorrection']
print(f'{sum(len(r[2]) for r in rows)} battles: winCurve a {a:.3f} b {b:.3f}, skillGroupCorrection at level 25: {now[-1][1] * c:.3f} (now {now[-1][1]})')
T = strength['typicalScores']
cur = strength['winCurve']
by = {}
for x, L, sc, rd in rows:
    v = by.setdefault(L, [0, 0, 0, 0, []]); n = len(sc)
    v[0] += n; v[1] += sum(sc); v[2] += n * sig(cur['a'] + cur['b'] * x); v[3] += n * sig(a + b * x + w[2] * at(L)); v[4] += rd
for L in sorted(by):
    n, s, m, f, rd = by[L]; rd.sort()
    want = 8 + 7 * (min(20, L) - 1) / 19
    print(f'level {L:2} n {n:5} score {s / n:.0%}  model {m / n:.0%} -> {f / n:.0%}  rounds {sum(rd) / n:4.1f} (aim {want:4.1f}, x{sum(rd) / n / want:.2f}) p90 {rd[int(.9 * n)]}')
