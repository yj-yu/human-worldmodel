"""History-only scale model and person-separated evaluation.

See ACTIVITY_PROTOCOL.md. Each function receiving past sensors expects a
strict prefix. Future movement appears only in retrospective diagnostics.
"""

from __future__ import annotations

import numpy as np

if __package__:
    from . import rollout_hupa as watch
    from . import rollout_score as score
else:
    import rollout_hupa as watch
    import rollout_score as score

METHODS = ("pooled", "level", "recent", "scale", "oracle", "hold")
NAMES = ("mae", "coverage", "width", "score")
TERMS = (
    "bias",
    "sin",
    "cos",
    "forecast",
    "last",
    "mean",
    "sd",
    "last_minus_half_hour",
    "forecast_minus_last",
    "hr_missing",
    "stride",
    "stride_30",
    "stride_120",
    "max_15",
    "high_15",
    "last_stride_missing",
    "stride_missing",
)


def history(pulse, steps, seconds, pred, clock):
    """Encode relative scale features without labels or future signals."""
    n = len(pred)
    if (
        any(v.shape != (n, 24) for v in (pulse, steps, seconds))
        or clock.shape != (n, 2)
        or pred.shape != (n,)
    ):
        raise ValueError("expected 24 bins ending before the forecast")
    hr = np.asarray(pulse, dtype=np.float64)
    seen = np.isfinite(steps) & (steps >= 0) & np.isfinite(seconds) & (seconds > 0)
    speed = np.divide(steps, seconds, where=seen, out=np.zeros_like(hr))

    def average(k):
        return speed[:, -k:].sum(1) / seen[:, -k:].sum(1).clip(min=1)

    high = (seen[:, -3:] & (steps[:, -3:] >= 300)).any(1)
    complete = seen[:, -3:].all(1)
    recent = np.where(high, 2, np.where(complete, 1, 0))
    last = hr[:, -1]
    features = np.column_stack(
        (
            np.ones(n),
            clock,
            (pred - 75.0) / 15.0,
            (last - 75.0) / 15.0,
            (np.nanmean(hr, axis=1) - 75.0) / 15.0,
            np.nanstd(hr, axis=1) / 15.0,
            (last - np.nanmean(hr[:, -6:], axis=1)) / 15.0,
            (pred - last) / 15.0,
            (~np.isfinite(hr)).mean(1),
            speed[:, -1],
            average(6),
            average(24),
            speed[:, -3:].max(1),
            high,
            ~seen[:, -1],
            (~seen).mean(1),
        )
    )
    if not np.isfinite(features).all() or features.shape[1] != len(TERMS):
        raise ValueError("missing required features")
    return np.clip(features, -3, 3), recent, complete


def weights(ids):
    _, i, sizes = np.unique(ids, return_inverse=True, return_counts=True)
    return 1.0 / sizes[i]


def fit(ids, x, error):
    """Minimize the equally weighted person mean of log1p squared residuals."""
    w = weights(ids)
    wx = x.T * (w / w.sum())
    penalty = np.eye(x.shape[1]) * 0.01
    penalty[0, 0] = 0
    return np.linalg.solve(wx @ x + penalty, wx @ np.log1p(error))


def scale(x, coeff):
    return np.exp(np.clip(x @ coeff, 0, np.log(60.0)))


def splits(ids, development):
    if development:
        groups = ids % 5
        for k in range(5):
            test = groups == k
            cal = groups == (k + 1) % 5
            yield test, cal, ~(cal | test)
    else:
        for person in np.unique(ids):
            test = ids == person
            yield test, ~test, None


def quant(ids, errors):
    return float(score.quantile(weights(ids), errors))


def pooled_scaled(ids, errors, scales, test, cal):
    r = quant(ids[cal], errors[cal])
    q = quant(ids[cal], errors[cal] / scales[cal])
    return r, q * scales[test]


def radii(ids, error, hold_error, pred, recent, features, high, coeff=None):
    """Use the same person split for all methods on each held-out window."""
    out = {name: np.full(len(ids), np.nan) for name in METHODS}
    strata = {
        "level": np.digitize(pred, [65.0, 85.0]),
        "recent": recent,
        "oracle": high,
    }
    fallback = {name: np.zeros(len(ids), bool) for name in strata}
    for test, cal, train in splits(ids, coeff is None):
        beta = (
            coeff if train is None else fit(ids[train], features[train], error[train])
        )
        base, learned = pooled_scaled(ids, error, scale(features, beta), test, cal)
        out["pooled"][test] = base
        out["scale"][test] = learned
        out["hold"][test] = quant(ids[cal], hold_error[cal])
        for method, group in strata.items():
            for k in np.unique(group[test]):
                take = cal & (group == k)
                use = test & (group == k)
                if take.sum() < 30 or len(np.unique(ids[take])) < 4:
                    out[method][use] = base
                    fallback[method][use] = True
                else:
                    out[method][use] = quant(ids[take], error[take])
    if not all(np.isfinite(r).all() and (r >= 0).all() for r in out.values()):
        raise ValueError("incomplete calibration")
    return out, fallback


def jackknife(ids, error, scales):
    """Drop one person and recompute all remaining local calibrators."""
    estimates = []
    for omitted in np.unique(ids):
        take = ids != omitted
        people, residual, z = ids[take], error[take], scales[take]
        contrast = []
        for test, cal, _ in splits(people, False):
            r, q = pooled_scaled(people, residual, z, test, cal)
            e = residual[test]
            s = watch.interval(e, q)[:, 2] - watch.interval(e, np.full(len(e), r))[:, 2]
            contrast.append(s.mean())
        estimates.append(np.mean(contrast))
    return {
        "min": min(estimates),
        "max": max(estimates),
        "mean": np.mean(estimates),
        "se": np.sqrt((len(estimates) - 1) * np.var(estimates)),
        "omissions": len(estimates),
    }


def difference(delta):
    result = score.contrast(delta)
    result["lower"] = result.pop("improved")
    return result


def average(values):
    return dict(zip(NAMES, values.mean(0), strict=True))


def table(ids, metrics, mask):
    x = ids[mask]
    out = {"people": len(np.unique(x)), "origins": int(mask.sum())}
    if out["people"] < 5:
        return out
    means = {k: score.person_mean(x, v[mask]) for k, v in metrics.items()}
    out["methods"] = {k: average(v) for k, v in means.items()}
    out["score_change"] = {
        k: difference(v[:, 3] - means["pooled"][:, 3])
        for k, v in means.items()
        if k != "pooled"
    }
    return out


def matched(ids, metrics, mask, minimum):
    """Compare each person's high endpoints against all of that person's origins."""
    persons, sizes = np.unique(ids[mask], return_counts=True)
    all_rows = np.isin(ids, persons[sizes >= minimum])
    active = mask & all_rows
    out = {
        "people_with_events": len(persons),
        "candidate_events": int(mask.sum()),
        "minimum": minimum,
        "all": table(ids, metrics, all_rows),
        "high": table(ids, metrics, active),
    }
    if out["high"]["people"] >= 5:
        out["gap_pp"] = {}
        for key, values in metrics.items():
            a = score.person_mean(ids[active], values[active, 1])
            b = score.person_mean(ids[all_rows], values[all_rows, 1])
            out["gap_pp"][key] = difference(100 * (a - b))
    return out


def gain(ids, metrics, high, minimum=5):
    """Additional paired high-step contrast for the longer watch test."""
    keys, n = np.unique(ids[high], return_counts=True)
    take = high & np.isin(ids, keys[n >= minimum])
    if (n >= minimum).sum() < 5:
        return None
    hits = metrics["scale"][take, 1] - metrics["pooled"][take, 1]
    return difference(score.person_mean(ids[take], hits) * 100)


def report(
    ids,
    pred,
    target,
    hold,
    encoding,
    high,
    coeff=None,
    minimum=5,
    jack=False,
    paired=False,
):
    features, recent, complete = encoding
    error, naive = np.abs(pred - target), np.abs(hold - target)
    if not np.isfinite(error + naive).all():
        raise ValueError("non-finite error")
    bands, fallback = radii(ids, error, naive, pred, recent, features, high, coeff)
    metrics = {}
    for key, radius in bands.items():
        e = naive if key == "hold" else error
        metrics[key] = np.column_stack((e, watch.interval(e, radius)))
    result = {
        "overall": table(ids, metrics, np.ones(len(ids), bool)),
        "matched": matched(ids, metrics, high, minimum),
        "recent_high": matched(ids, metrics, high & complete & (recent == 2), minimum),
        "no_recent_high": matched(
            ids, metrics, high & complete & (recent == 1), minimum
        ),
        "incomplete_recent_at_high": int((high & ~complete).sum()),
        "fallback_origins": {k: int(v.sum()) for k, v in fallback.items()},
    }
    if paired:
        result["high_gain_pp"] = gain(ids, metrics, high, minimum)
    if jack:
        if coeff is None:
            raise ValueError("jackknife needs an external scale")
        result["jackknife"] = jackknife(ids, error, scale(features, coeff))
    return result
