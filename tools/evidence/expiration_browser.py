"""Aggregate-only model for the interactive forced expiration viewer.

Generate with python -m tools.evidence.expiration_browser "$HWM_SPX" --write.
This reads E and F. Only frozen group-level scores are copied from the test report.
"""

from __future__ import annotations
import argparse
import json
from pathlib import Path
import numpy as np
from . import expiration as study
from . import expiration_models as model
from . import expiration_update as update
from .expiration_data import ROOT

FILE = ROOT / "src/human_worldmodel/studio3d/assets/hwm_expiration_data.js"
FROZEN = "65d0ea6c38dc39b818f0abec3ad1fded48c7180d"
RESULTS = "883c97bd743cfdf592e0993060bacd54f43e9b08"
PREFACE = (
    "// Aggregate NHANES 2007-12 moment matrices, profiles and out-of-sample errors.\n"
    "// Rebuild using tools/evidence/expiration_browser.py. See EXPIRATION.md for scope.\n"
    "globalThis.HWMStudio.ExpirationData = Object.freeze("
)


def array(a):
    return np.round(np.asarray(a, dtype=float), 12).tolist()


def sufficient(m, penalty):
    k = len(m.indices)
    if not np.array_equal(m.indices, np.arange(k)):
        raise ValueError("Browser requires nonconstant columns")
    return dict(
        penalty=penalty,
        mean=array(m.mean),
        scale=array(m.scale),
        bias=array(m.bias),
        gram=array(m.gram[np.tril_indices(k)]),
        cross=array(m.rhs),
    )


def profiles(sample):
    """Ten inputs and one completed *previous* mean. Omit the current outcomes."""
    earlier, later = sample.previous, sample.current
    edges = np.arange(2.0, 4.51, 0.5)
    index = np.digitize(earlier.x.sum(axis=1), edges)
    rows = []
    for i in range(len(edges) + 1):
        keep = index == i
        if int(keep.sum()) < 100:
            raise ValueError("Small cell")

        def mean(v):
            return array(model.average(v[keep], earlier.weight[keep]))

        rows.append(
            dict(n=int(keep.sum()), priorX=mean(earlier.x), priorY=mean(earlier.y), x=mean(later.x))
        )
    return rows


def limits(sample):
    # Marginal support warnings only. These are not prediction intervals.
    p, o = sample.current, sample.previous

    def interval(a):
        def column(x):
            i = np.argsort(x, kind="stable")
            c = np.cumsum(p.weight[i])
            return x[i[np.searchsorted(c, c[-1] * np.array([0.01, 0.99]))]]

        return array([column(v) for v in a.T])

    return dict(
        current=interval(p.x),
        delta=interval(p.x - o.x),
        previous=interval(o.x),
        previousLast=interval(o.y[:, -1:])[0],
        total=interval(p.x.sum(axis=1, keepdims=True))[0],
    )


def evidence(d):
    base = d["main"]
    paired = d["changes"]["main"]
    return dict(
        plan=study.PLAN,
        frozen=FROZEN,
        results=RESULTS,
        first=d["development"]["firstPeople"],
        train=d["development"]["pairedPeople"],
        tune=d["tuning"]["pairedPeople"],
        test=paired["pairs"],
        maeML={**{k: v["maeML"] for k, v in base["models"].items() if k != "rotated"}, **paired["maeML"]},
        history=base["comparisons"]["history"],
        replay=base["comparisons"]["replay"],
        joint=next(v for v in paired["contrast"] if v["first"] == "blend" and v["second"] == "joint"),
    )


def build(folder, download=False):
    a, b, stats, fit = study.develop(folder, download)
    extra = update.training(a.sample)
    grid, models = update.tune_changes(extra, b.sample)
    tuning = study.calibration(a, b, fit)
    tuning["changes"] = {"grid": grid, "lambda": {k: m.penalty for k, m in models.items()}}
    if study.canonical(tuning) != json.loads((study.HERE / "expiration_tuning.json").read_text()):
        raise ValueError("Development grid mismatch")
    result = json.loads(study.RESULTS.read_text())
    fitted = {**fit.models, **models}
    data = dict(
        schema="hwm.expiration.1",
        units="L",
        stepSeconds=0.1,
        inputSeconds=1.0,
        recordingOffsetSeconds=0.4,
        futureSeconds=5.0,
        landmarks=list(update.LANDMARKS),
        penalties=list(model.PENALTIES),
        alpha=fit.alpha,
        blend=fit.blend,
        training={k: sufficient(m, fitted[k].penalty) for k, m in {**stats, **extra}.items()},
        profiles=profiles(a.sample),
        limits=limits(a.sample),
        evidence=evidence(result),
    )
    return PREFACE + json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + ");\n"


SCRIPT = FILE.with_name("hwm_expiration_python.js")


def script_asset():
    code = (study.HERE / "expiration_predict.py").read_text(encoding="utf8")
    return "// Generated download. The browser never executes this Python source.\n" + (
        "globalThis.HWMStudio.ExpirationPython = " + json.dumps(code, ensure_ascii=False) + ";\n"
    )


def load():
    src = FILE.read_text(encoding="utf8")
    return json.loads(src.removeprefix(PREFACE).removesuffix(");\n"))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--download", action="store_true")
    m = parser.add_mutually_exclusive_group(required=True)
    m.add_argument("--write", action="store_true")
    m.add_argument("--check", action="store_true")
    args = parser.parse_args()
    content = build(args.folder, args.download)
    for dest, value in [(FILE, content), (SCRIPT, script_asset())]:
        if args.write:
            dest.write_text(value, encoding="utf8")
        elif dest.read_text(encoding="utf8") != value:
            raise SystemExit("Expiration asset differs " + dest.name)
    print(FILE.name, len(content), "characters")


if __name__ == "__main__":
    main()
