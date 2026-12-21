"""Change the outcome device with predictions, people and clocks fixed."""

from __future__ import annotations

import numpy as np

if __package__:
    from . import cadence_score as audit
    from . import dual_cgm as geometry
else:
    import cadence_score as audit
    import dual_cgm as geometry

FULL, LAST = audit.NAMES[:2]
PAIRS = ("DD", "DL", "LD", "LL", "same", "switched")


def paired(estimates, target, ids):
    """One horizon. Arrays of origins × two devices. Order is D, L."""
    n = len(ids)
    if target.shape != (n, 2) or not np.isfinite(target).all():
        raise ValueError("Unpaired labels")
    if not audit.enough(ids):
        return {"omitted": "Fewer than five people"}

    def average(x):
        return audit.history.scores.person_mean(ids, x)

    costs = {}
    overlaps = {}
    for model, x in estimates.items():
        if x.shape != target.shape or not np.isfinite(x).all():
            raise ValueError("Unpaired estimates")
        raw = np.abs(x[:, :, None] - target[:, None, :]).reshape(n, 4)
        same = raw[:, [0, 3]].mean(axis=1)
        other = raw[:, [1, 2]].mean(axis=1)
        switch, _ = geometry.overlap(x[..., None], target[..., None])
        np.testing.assert_allclose(switch[:, 0], other - same, rtol=0, atol=1e-9)
        overlaps[model] = average(np.abs(switch[:, 0]) > 1e-10).mean()
        costs[model] = average(np.column_stack([raw, same, other]))
    summary = {
        "mae": {k: v.mean(axis=0) for k, v in costs.items()},
        "overlap": overlaps,
        "change": {},
    }
    pairs = [(FULL, LAST)]
    if audit.fit.SPACED in costs:
        pairs.append((audit.fit.SPACED, audit.fit.RECENT))
    for a, b in pairs:
        delta = costs[a] - costs[b]
        raw = delta[:, -1] - delta[:, -2]
        # Recompute the double difference separately within each input device.
        d = delta[:, 1] - delta[:, 0]
        l = delta[:, 2] - delta[:, 3]
        np.testing.assert_allclose((d + l) / 2, raw, atol=1e-11, rtol=0)
        diff = average(np.abs(estimates[a] - estimates[b]))
        summary["change"][a + "_minus_" + b] = {
            "distance": diff.mean(axis=0),
            "by_pair": {k: audit.summary(delta[:, i]) for i, k in enumerate(PAIRS)},
            "switch_D_input": audit.summary(d),
            "switch_L_input": audit.summary(l),
            "switched_minus_same": audit.summary(raw),
        }
    return summary


def device_predictions(panel, models):
    out = []
    for j in (0, 1):
        w = panel.view(j)
        p = audit.predict(models, w)
        out.append(p)
    estimates = {key: np.stack([a[key] for a in out], axis=1) for key in out[0]}
    origin = panel.cgm[:, audit.d.HISTORY - 1]
    labels = panel.cgm[:, audit.d.HISTORY + audit.AT, :].transpose(0, 2, 1)
    np.testing.assert_array_equal(
        estimates[audit.HOLD], np.broadcast_to(origin[..., None], labels.shape)
    )
    return estimates, origin, labels


def run(panel, models):
    estimates, origin, labels = device_predictions(panel, models)
    report = {}
    for name, mask in [("all", np.ones(len(origin), bool)), ("slope", panel.bend)]:
        keys = panel.people[mask]
        rows = {"people": len(np.unique(keys)), "origins": len(keys)}
        for tag in ("increment", "absolute"):
            base = origin[mask] if tag == "increment" else 0
            rows[tag] = []
            for i, minutes in enumerate(audit.HORIZONS):
                predicted = {k: a[mask, :, i] - base for k, a in estimates.items()}
                target = labels[mask, :, i] - base
                row = paired(predicted, target, keys)
                rows[tag].append({"minutes": minutes, **row})
        report[name] = rows
    return report
