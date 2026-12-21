"""Paired person-level recovery errors on two endpoints and two sensors."""

from __future__ import annotations

import numpy as np

if __package__:
    from . import recovery_forecast as r
    from . import stream_score as prior
else:
    import recovery_forecast as r
    import stream_score as prior

PAIRS = (
    ("stream", "archive"),
    ("stream", "restart"),
    ("stream", "continue"),
    ("stream", "prior_stream"),
    ("stream", "last"),
    ("stream", "linear"),
    ("archive", "restart"),
    ("restart", "archive"),
    ("continue", "archive"),
    ("linear", "fixed"),
)


def person(ids, selected, eligible, values):
    people, idx = np.unique(ids[selected], return_inverse=True)
    mask = eligible[selected]
    n = np.zeros((len(people), 2, 2), dtype=np.int64)
    np.add.at(n, idx, mask)
    keep = (n > 0).all((1, 2))
    result = {}
    for name, y in values.items():
        a = np.zeros(n.shape)
        np.add.at(a, idx, np.where(mask, y[selected], 0.0))
        result[name] = a[keep] / n[keep]
    return {
        "issued": int(selected.sum()),
        "people_issued": len(people),
        "people": int(keep.sum()),
        "available": n.sum(0),
        "used": n[keep].sum(0),
    }, result


def revision(ids, select, forecasts):
    """No later target is needed to measure movement of a prediction."""
    ref = forecasts["archive"]
    delta = {key: np.abs(forecasts[key] - ref) for key in ("restart", "continue")}
    delta["stream"] = np.abs(forecasts["stream"] - forecasts["prior_stream"])
    _, rest = person(ids, select, np.ones_like(ref, dtype=bool), delta)
    return {k: v.mean(0) for k, v in rest.items()}


def contrast(changes):
    def paired(values):
        return prior.paired.contrast(values, seed=prior.SEED)

    return {
        "scaled": paired((changes / r.s.d.SCALE).mean((1, 2))),
        "glucose": paired(changes[:, :, 0].mean(1)),
        "pulse": paired(changes[:, :, 1].mean(1)),
    }


def report(ids, target, select, estimates, *, empty=False):
    if (
        set(estimates) != set(r.METHODS)
        or select.shape != (len(ids),)
        or select.dtype != np.dtype(bool)
        or target.shape != (len(ids), 2, 2)
        or np.isinf(target).any()
        or any(
            x.shape != target.shape or not np.isfinite(x).all()
            for x in estimates.values()
        )
    ):
        raise ValueError("Invalid observation or forecast")
    costs = {k: np.abs(y - target) for k, y in estimates.items()}
    result, mae = person(ids, select, np.isfinite(target), costs)
    if result["people"] < 5:
        return result
    result["mae"] = {
        k: {"horizons": x.mean(0), "scaled": (x / r.s.d.SCALE).mean()}
        for k, x in mae.items()
    }
    changes = {a + "_minus_" + b: mae[a] - mae[b] for a, b in PAIRS}
    result["changes"] = {k: contrast(z) for k, z in changes.items()}
    if empty:
        np.testing.assert_allclose(
            changes["stream_minus_restart"],
            changes["stream_minus_archive"] + changes["archive_minus_restart"],
            atol=1e-11,
            rtol=0,
        )
        result["revision"] = revision(ids, select, estimates)
    return result
