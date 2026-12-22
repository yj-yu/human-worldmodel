"""Compare open-loop chest timing estimates. See RHYTHM_PHASE_PROTOCOL.md."""

from __future__ import annotations

import argparse
import json
from collections import Counter
from pathlib import Path

import numpy as np

if __package__:
    from . import rhythm_phase_fit as fit
    from . import rhythm_study as study
else:
    import rhythm_phase_fit as fit
    import rhythm_study as study

PROTOCOL = "6a7917165afe440e5c69ab9c583a626f837c60e7"
OUT = Path(__file__).with_name("rhythm_phase_results.json")
INITIAL = ("zero", "last", "carry", "damped", "driven", "opposite")
PAIRS = (
    ("driven", "damped"),
    ("driven", "carry"),
    ("driven", "zero"),
    ("driven", "last"),
    ("driven", "opposite"),
    ("damped", "carry"),
)
PERSONAL = ("carry", "driven", "personal")
CALIBRATED = (("personal", "carry"), ("personal", "driven"))


def score(d, out, subset, personal=False):
    names, pairs = (PERSONAL, CALIBRATED) if personal else (INITIAL, PAIRS)
    allowed = fit.available(d, personal) & subset[:, None]
    w = fit.weights(d, allowed)
    result = {}
    for i, h in enumerate(fit.H):
        take = allowed[:, i]
        actual = d.target[take, i]
        bouts = d.bout[take]
        labels = d.subject[take]
        person = np.unique(labels)
        if len(person) < 10:
            continue
        predictions = np.stack([out[k][take, i] for k in names], axis=1)
        if not np.all(np.isfinite(predictions)):
            raise ValueError("Missing estimate")
        e = predictions - actual[:, None]

        # Independent unweighted aggregation through two nested levels.
        def pool(v, bouts=bouts, labels=labels, person=person):
            unique, indices = np.unique(bouts, return_index=True)
            one = np.stack([v[bouts == k].mean(axis=0) for k in unique])
            return np.stack([one[labels[indices] == s].mean(axis=0) for s in person])

        loss = pool(abs(e))
        mse = pool(e**2)
        np.testing.assert_allclose(
            w[take, i] @ np.abs(e) * len(fit.H), loss.mean(0), atol=1e-12, rtol=0
        )
        np.testing.assert_allclose(
            w[take, i] @ (e**2) * len(fit.H), mse.mean(0), atol=1e-12, rtol=0
        )
        result[str(h)] = {
            "people": len(person),
            "bouts": len(np.unique(bouts)),
            "issues": int(take.sum()),
            "mae": dict(zip(names, loss.mean(0), strict=True)),
            "rmse": dict(zip(names, np.sqrt(mse.mean(0)), strict=True)),
            "changes": {
                a + "-" + b: study.contrast(
                    loss[:, names.index(a)] - loss[:, names.index(b)]
                )
                for a, b in pairs
            },
        }
    return result


def evaluate(d, joint=True):
    out, models = fit.sweep(d, joint, verify=True)
    ends = np.isin(d.ratio, [1.5, 4])
    groups = {"all": np.ones_like(ends, bool), "interior": ~ends, "extremes": ends}
    return {
        "fitted_decays_per_second": {
            k: dict(Counter(str(model[k].decay) for model in models)) for k in fit.MODES
        },
        **{
            name: {"base": score(d, out, mask), "earlier": score(d, out, mask, True)}
            for name, mask in groups.items()
        },
    }


def report(d):
    deployment = fit.deploy(d)
    return study.rounded(
        {
            "protocol": PROTOCOL,
            "source": fit.source.source.EXPECTED,
            "belt": fit.source.EXPECTED_BELT,
            "credit": "Molina Arias et al., AGH v1, CC BY 4.0, doi:10.58032/AGH/D5WLM0. Derived chest timing fits and errors.",
            "unit": "Past 30 s SD of the chest belt",
            "base_eligible": int(d.history.eligible.sum()),
            "calibrated_eligible": int(
                (d.history.eligible & d.history.calibrated).sum()
            ),
            "possible": len(d.bout),
            "joint": evaluate(d),
            "person": evaluate(d, False),
            "full_decays": {k: m.decay for k, m in deployment.items()},
            "full_driven_coefficients": deployment["driven"].coefficients,
        }
    )


def run(path: Path, check: bool):
    d = fit.source.load(path)
    r = report(d)
    s = (
        json.dumps(r, indent=2, sort_keys=True, allow_nan=False, ensure_ascii=False)
        + "\n"
    )
    if check:
        if s != OUT.read_text(encoding="utf-8"):
            raise ValueError("Timing report has changed")
    else:
        OUT.write_text(s, encoding="utf-8")
    print(
        "2 s, Driven minus Damped",
        r["joint"]["all"]["base"]["2.0"]["changes"]["driven-damped"],
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    run(args.folder, args.check)
