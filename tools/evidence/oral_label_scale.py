"""Post-hoc scale checks prompted by the archived values.

Keep the prespecified score file intact. The extra experiments concern
measurement scale, not default physiology. See ORAL_LABEL.md.
"""

from __future__ import annotations
import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import oral_label as m
else:
    import oral_label as m

OUTPUT = m.BASE / "oral_label_scale.json"


def audit(y, model):
    # Lower bound for any prediction under a fixed cap, independent of
    # absorption, mixing or exchange. No clipping of the empirical data.
    summary = {}
    for key, cap in {**m.SCALES, "ratio": 100 * m.DOSE / (100 - m.DOSE)}.items():
        high = y > cap
        excess = np.maximum(y - cap, 0)
        summary[key] = dict(
            cap=cap,
            readings=int(high.sum()),
            visits=int(high.any(axis=2).sum()),
            people=int(high.any(axis=(1, 2)).sum()),
            counts_by_minute=high.sum(axis=(0, 1)).tolist(),
            error_floor=float(excess.mean()),
            later_floor=float(excess[:, :, m.AFTER :].mean()),
        )

    # Matched clipping controls. For the unclipped arm, retain the same
    # trained r, centering and slopes. Relax the *prediction* cap only.
    fixed, _, original = m.crossfit(y, model, m.DOSE)

    def fit(k):
        return m.predict(np.delete(y, k, axis=0), y[k, :, m.ANCHOR], model[0] * m.DOSE, model[1], np.inf)

    relaxed = [fit(k) for k in range(len(y))]
    if not np.array_equal(fixed, [r[0] for r in relaxed]):
        raise ValueError("The cap changed model selection")
    both = {key: np.stack([r[2][key] for r in relaxed]) for key in original}
    ceiling = {key: np.clip(value, 0, m.DOSE) for key, value in original.items()}
    truth = y[:, :, m.AFTER :]

    def errors(predictors):
        return {key: round(float(np.abs(z - truth).mean()), 9) for key, z in predictors.items()}

    # A scale-free retrospective timing measure. For each visit compare
    # the observed share of the sum at each post-dose time. Positive
    # multiplication of all points on one curve cancels out.
    def center(v):
        return np.sum(v * m.TIMES, axis=-1) / np.sum(v, axis=-1)

    if (y <= 0).any():
        raise ValueError("Expected positive post-dose observations")
    obs = center(y)
    pred = center(model[0])
    timing = {}
    for j, key in enumerate(m.ARMS):
        d = pred[:, j, None] - obs[:, j]
        timing[key] = dict(
            observed_mean=round(float(obs[:, j].mean()), 7),
            model_min=round(float(pred[:, j].min()), 7),
            model_max=round(float(pred[:, j].max()), 7),
            count_earlier_than_grid=int((d.min(axis=0) > 0).sum()),
            count_later_than_grid=int((d.max(axis=0) < 0).sum()),
        )
    return {
        "post_hoc": True,
        "scale_checks": summary,
        "later_mae": {
            "as_planned": errors(original),
            "all_capped": errors(ceiling),
            "no_upper_cap": errors(both),
        },
        "time_center_min": timing,
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("directory", type=Path)
    g = p.add_mutually_exclusive_group()
    g.add_argument("--check", action="store_true")
    g.add_argument("--write", action="store_true")
    opts = p.parse_args()
    y = m.observations(opts.directory)
    model = m.curves()
    if m.render(y, model) != m.OUTPUT.read_text(encoding="utf-8"):
        raise SystemExit("The original result changed")
    text = json.dumps(audit(y, model), indent=2, allow_nan=False) + "\n"
    if opts.check:
        if OUTPUT.read_text(encoding="utf-8") != text:
            raise SystemExit("Scale diagnostics changed")
        print("Scale diagnostics reproduced")
    elif opts.write:
        OUTPUT.write_text(text, encoding="utf-8")
    else:
        print(text, end="")


if __name__ == "__main__":
    main()
