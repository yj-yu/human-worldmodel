"""Check the prefix fits with one-measurement updates and independent pooling."""

from __future__ import annotations

import argparse
import json
from collections import defaultdict, deque
from pathlib import Path

import numpy as np

from human_worldmodel.learning import personal

if __package__:
    from . import local_study as study
else:
    import local_study as study


def rebuild(stream, c, j, reference):
    lead = personal.LEADS[j]
    if lead != 5 * study.sim.LEADS[j]:
        raise ValueError("Lead mismatch")
    model = personal._Channel(c)
    due = deque()
    estimates = []
    sizes = []
    n = []
    for i, t in enumerate(stream.step * 5):
        while due and due[0][0] <= t:
            _end, x, p, y = due.popleft()
            if np.isfinite(y):
                model.resolve(x, p, y)
        values = [u for u in stream.readings[i, :, c] if np.isfinite(u)]
        x, p = model.predict(
            5 * stream.clock[i],
            sum(values) / len(values),
            values[-1],
            stream.exposure[i],
            stream.point[i, j, c],
            stream.radius[i, j, c],
        )
        estimates.append([entry.point for entry in p])
        sizes.append([entry.adjusted_radius for entry in p])
        n.append(model.count)
        due.append((t + lead, x, p, stream.target[i, j, c]))
    if not np.array_equal(n, reference["previous"]):
        raise ValueError("Incorrect resolution time")
    return np.asarray(estimates), np.asarray(sizes)


def check_place(root, fits, site, baseline):
    errors = defaultdict(list)
    max_point = max_width = 0
    count = 0
    for stream in study.sim.dataset(root, fits, site == "duke"):
        for c in range(2):
            for j, lead in enumerate(study.sim.LEADS):
                ref = study.sim.panels(stream, lead, c)
                est, w = rebuild(stream, c, j, ref)
                if not np.isfinite(est).all() or not np.isfinite(w).all():
                    raise ValueError("Check numerical results")
                count += est.size
                max_point = max(max_point, float(abs(est - ref["estimate"]).max()))
                max_width = max(max_width, float(abs(w - ref["updated"]).max()))
                if c == j == 0:
                    for step, grams, pred, outcome in zip(
                        stream.step,
                        stream.exposure[:, 0] * 50,
                        est,
                        ref["truth"],
                        strict=True,
                    ):
                        if (
                            step * 5 >= 1440
                            and grams >= 9.99999
                            and np.isfinite(outcome)
                        ):
                            errors[stream.person].append(
                                abs(pred[3] - outcome) - abs(pred[2] - outcome)
                            )
    means = np.array([sum(errors[u]) / len(errors[u]) for u in sorted(errors)])
    ref = baseline[site]["glucose"]["30"]["meal"]
    if (
        len(means) != ref["people"]
        or sum(len(row) for row in errors.values()) != ref["scored"]
    ):
        raise ValueError("Selection disagreement")
    expected = ref["point"]["action-context"]
    rng = np.random.default_rng(60841 if site == "brno" else 60842)
    limits = np.quantile(
        rng.choice(means, size=(10000, len(means))).mean(axis=1), [0.025, 0.975]
    )
    if abs(means.mean() - expected["mean"]) > 1e-7 or not np.allclose(
        limits, expected["interval"], atol=1e-7, rtol=0
    ):
        raise ValueError("Bootstrap mismatch")
    if max(max_point, max_width) > 1e-8:
        raise ValueError("Personal replay changed")
    print(
        site,
        count,
        "locations and radii",
        max_point,
        max_width,
        "primary",
        float(means.mean()),
        limits,
        flush=True,
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    for key in ("brno", "duke", "fits"):
        p.add_argument(key, type=Path)
    args = p.parse_args()
    earlier = json.loads(study.OUTPUT.read_text())
    for site in ("brno", "duke"):
        check_place(getattr(args, site), args.fits, site, earlier)
