"""Cross-check the masked-draw experiment. No rows leave the two local processes.

Read SUGAR a second way using worksheet XML and replay original paths
in the actual browser collection engine. Also check every finer, masked
and sensitivity path against that engine. Never print individual data.
"""

from __future__ import annotations

import argparse
import json
import math
import subprocess
from pathlib import Path
from statistics import fmean

import numpy as np

if __package__:
    from . import challenge_check as legacy
    from . import sparse_collection_study as study
else:
    import challenge_check as legacy
    import sparse_collection_study as study

ASSETS = Path(__file__).resolve().parents[2] / "src/human_worldmodel/studio3d/assets"
PROGRAM = """
require('./hwm_dynamics.js')
require('./hwm_collection.js')
const batch=JSON.parse(require('node:fs').readFileSync(0,'utf8'))
const answer=batch.map(([t,g,r])=>HWMStudio.Collection.collect(t.map((x,j)=>[x,g[j]]),r).collected)
process.stdout.write(JSON.stringify(answer))
"""


def browser(cases):
    proc = subprocess.run(
        ["node", "-e", PROGRAM],
        cwd=ASSETS,
        text=True,
        capture_output=True,
        input=json.dumps(cases, allow_nan=False),
        timeout=120,
        check=True,
    )
    return np.asarray(json.loads(proc.stdout), float)


def expect(v, x, tol=6e-8):
    if not np.all(np.isfinite(v)) or np.max(abs(np.asarray(v) - x)) > tol:
        raise ArithmeticError("Discrepancy in replay")


def primary(folder, result):
    rows = legacy.read(folder / "SUGAR incretin metadata.xlsx")
    cases = []
    for row in rows:
        for indices in ((0, 4), (0, 2, 4), (0, 1, 2, 3, 4)):
            cases.append(([30 * i for i in indices], [row[2 * i] for i in indices], {}))
    out = browser(cases).reshape(-1, 3)
    old, new = [], []
    for a, b, c in out:
        old.append(abs(math.log((1 + a) / (1 + c))))
        new.append(abs(math.log((1 + b) / (1 + c))))
    data = result["primary"]
    expect(fmean(old), data["base"])
    expect(fmean(new), data["mae"])
    change = [a - b for a, b in zip(new, old, strict=True)]
    expect(fmean(change), data["change"])
    expect(sum(v < -1e-12 for v in change), data["better"])
    expect(sum(v > 1e-12 for v in change), data["worse"])
    delete = [fmean(change[:i] + change[i + 1 :]) for i in range(len(change))]
    expect([min(delete), max(delete)], data["omit"])
    draw = np.random.Generator(np.random.PCG64(75901)).choice(
        change, size=(10000, len(rows))
    )
    expect(np.percentile([fmean(x) for x in draw], [2.5, 97.5]), data["interval"])


def all_paths(folder, humet):
    s = study.s
    models = study.fit.read()
    groups, _ = study.panels(folder, humet)
    groups["training"] = (study.d.development(folder)[0][..., 0], s.CLOCK)
    cases, expected = [], []

    def check(t, g, settings=None):
        cfg = {} if settings is None else settings
        cases.extend((t, row, cfg) for row in g.tolist())
        expected.extend(s.mass(g, t, **cfg))

    for key, (raw, t) in groups.items():
        if len(t) > 5:
            check(t, raw)
        g = raw[:, [t.index(k) for k in s.CLOCK]]
        for params in study.SETTINGS.values():
            check(s.CLOCK, g, params)
        if key == "training":
            continue
        for model in models.values():
            vals = g[:, model.shown]
            check([30 * i for i in model.shown], vals)
            paths, _ = model.predict(vals, None)
            for x in paths.values():
                check(s.CLOCK, x)
    actual = browser(cases)
    if actual.shape != (len(expected),):
        raise ValueError("Incomplete replay")
    expect(actual, np.asarray(expected), 1e-8)
    print(
        len(cases),
        "browser paths. Maximum absolute mg discrepancy",
        float(np.max(abs(actual - expected))),
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    p.add_argument("humet", type=Path)
    args = p.parse_args()
    primary(args.folder, json.loads(study.OUTPUT.read_bytes()))
    all_paths(args.folder, args.humet)
