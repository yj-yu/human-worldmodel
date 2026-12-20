"""Person-separated evaluation and an exact movement-cue expectation.

See CUE_PROTOCOL.md. A label can select a conditional head in training,
oracle evaluation or a sensitivity calculation. It cannot enter the
history encoder, direct forecasts or their held-out calibration.
"""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import activity_check as study
    from . import activity_fitbit as survey
    from . import activity_intervals as bands
    from . import activity_mmash as italy
    from . import activity_watch as external
    from . import cue_train as net
    from . import rollout_score as score
else:
    import activity_check as study
    import activity_fitbit as survey
    import activity_intervals as bands
    import activity_mmash as italy
    import activity_watch as external
    import cue_train as net
    import rollout_score as score

OUT = net.train.HERE / "cue_results.json"
METRICS = ("mae", "coverage", "width", "score", "below", "above")
DIRECT, LOW, HIGH = net.DIRECT, net.LOW, net.HIGH


def calibrate(pred, cal_ids, cal_pred, cal_y, cal_high):
    """Only calibration labels and measurements reach this function."""
    dev = np.maximum(
        cal_pred[:, :, 0] - cal_y[:, None], cal_y[:, None] - cal_pred[:, :, 2]
    )
    base = bands.quant(cal_ids, dev[:, DIRECT])
    corrections = [base]
    fallback = []
    for head, mask in [(LOW, ~cal_high), (HIGH, cal_high)]:
        sparse = mask.sum() < 30 or len(np.unique(cal_ids[mask])) < 4
        corrections.append(
            base if sparse else bands.quant(cal_ids[mask], dev[mask, head])
        )
        fallback.append(bool(sparse))
    out = pred.copy()
    out[:, :, 0] = np.minimum(pred[:, :, 0] - corrections, pred[:, :, 1])
    out[:, :, 2] = np.maximum(pred[:, :, 2] + corrections, pred[:, :, 1])
    return out, np.asarray(fallback)


def predict(group, variant, folder, prior, develop=False):
    shape = (len(group.ids), 3)
    raw = np.full(shape + (3, 3), np.nan)
    adjusted = raw.copy()
    probability = np.full(shape, np.nan)
    reference = np.full(shape, np.nan)
    fallback = np.zeros(shape + (2,), bool)
    if not develop:
        q, p = net.predict(group.x, variant, net.restore(folder, variant, 5))
    for index, (test, cal, training) in enumerate(bands.splits(group.ids, develop)):
        if develop:
            q, p = net.predict(group.x, variant, net.restore(folder, variant, index))
            prior = score.person_mean(group.ids[training], group.high[training]).mean(0)
        raw[test], probability[test], reference[test] = q[test], p[test], prior
        for j in range(3):
            adjusted[test, j], fallback[test, j] = calibrate(
                q[test, j],
                group.ids[cal],
                q[cal, j],
                group.y[cal, j],
                group.high[cal, j],
            )
    if not all(np.isfinite(x).all() for x in (raw, adjusted, probability, reference)):
        raise ValueError("incomplete predictions")
    return raw, adjusted, probability, reference, fallback


def metrics(y, q):
    if (np.diff(q, axis=1) < 0).any():
        raise ValueError("crossing quantiles")
    low, center, top = q.T
    below, above = y < low, y > top
    width = top - low
    distance = np.maximum(0.0, np.maximum(low - y, y - top))
    return np.column_stack(
        (abs(y - center), ~(below | above), width, width + 20 * distance, below, above)
    )


def matched(ids, high):
    keys, n = np.unique(ids[high], return_counts=True)
    keep = np.isin(ids, keys[n >= 5])
    return keep, keep & high


def stats(v):
    return dict(zip(METRICS, v.mean(0), strict=True))


def estimate(ids, high, values):
    keep, active = matched(ids, high)
    out = {"all": stats(score.person_mean(ids, values))}
    if len(np.unique(ids[active])) >= 5:
        a = score.person_mean(ids[keep], values[keep])
        b = score.person_mean(ids[active], values[active])
        out.update(
            matched=stats(a),
            high=stats(b),
            gap_pp=bands.difference(100 * (b[:, 1] - a[:, 1])),
        )
    return out


def compare(ids, high, new, old):
    keep, active = matched(ids, high)
    change = score.person_mean(ids, new - old)
    result = {k: bands.difference(change[:, i]) for i, k in enumerate(METRICS[:4])}
    if len(np.unique(ids[active])) >= 5:
        diff = score.person_mean(ids[active], new[active] - old[active])
        base = score.person_mean(ids[keep], new[keep] - old[keep])
        result.update(
            high_coverage_pp=bands.difference(100 * diff[:, 1]),
            gap_change_pp=bands.difference(100 * (diff[:, 1] - base[:, 1])),
            high_score=bands.difference(diff[:, 3]),
            high_mae=bands.difference(diff[:, 0]),
        )
    return result


def switch_point(a, b, s=0.8):
    """Solve s * A + f * B = 0, without extrapolating an attainable f."""
    if b == 0.0:
        return {"case": "flat", "root": None}
    f = -s * a / b
    return {
        "case": "usual" if a < 0.0 and b > 0.0 else "other",
        "root": f,
        "possible": bool(0 <= f <= 1),
    }


def cue(ids, high, direct, positive):
    _, active = matched(ids, high)
    if len(np.unique(ids[active])) < 5:
        return None
    base = score.person_mean(ids, direct)
    amount = positive - direct
    a = score.person_mean(ids, high[:, None] * amount)
    b = score.person_mean(ids, (~high)[:, None] * amount)
    prev = score.person_mean(ids, high).mean()
    qa = score.person_mean(ids[active], direct[active])
    qb = score.person_mean(ids[active], positive[active])
    np.testing.assert_allclose(
        a + b + base, score.person_mean(ids, positive), atol=1e-8
    )
    change = switch_point(a[:, 3].mean(), b[:, 3].mean())
    roots = []
    for i in range(len(base)):
        test = switch_point(np.delete(a[:, 3], i).mean(), np.delete(b[:, 3], i).mean())
        if test.get("possible"):
            roots.append(test["root"])
    change.update(valid_omissions=len(roots), omissions=len(base))
    if len(roots) >= 5:
        change["range"] = [min(roots), max(roots)]
    sample = {
        "prevalence": prev,
        "baseline": stats(base),
        "A": stats(a),
        "B": stats(b),
        "A_score": bands.difference(a[:, 3]),
        "B_score": bands.difference(b[:, 3]),
        "high_baseline": stats(qa),
        "high_positive": stats(qb),
        "threshold_at_80": change,
        "grid": [],
    }
    for s, f in (
        (0.0, 0.0),
        (0.8, 0.0),
        (0.8, 0.01),
        (0.8, 0.05),
        (0.8, 0.10),
        (1.0, 1.0),
    ):
        delta = s * a + f * b
        p = s * prev + f * (1 - prev)
        sample["grid"].append(
            {
                "s": s,
                "f": f,
                "ppv": s * prev / p if p else None,
                "score_change": bands.difference(delta[:, 3]),
                "overall": stats(base + delta),
                "high": stats(qa + s * (qb - qa)),
            }
        )
    return sample


def summary(group, forecasts):
    ids = group.ids
    result = {"groups": len(np.unique(ids)), "origins": len(ids)}
    for j, minute in enumerate(net.MINUTES):
        y = group.y[:, j]
        high = group.high[:, j]
        keep, active = matched(ids, high)
        d = {
            "eligible": len(np.unique(ids[keep])),
            "matched": int(keep.sum()),
            "events": int(high.sum()),
            "matched_events": int(active.sum()),
        }
        direct = {}
        for variant, (raw, adjusted, p, prior, fallback) in forecasts.items():

            def outcome(predictions, y=y, j=j, high=high):
                a = predictions[:, j]
                return metrics(y, a[:, DIRECT]), metrics(
                    y, np.where(high[:, None], a[:, HIGH], a[:, LOW])
                )

            plain, oracle = outcome(adjusted)
            direct[variant] = plain
            simple, full = outcome(raw)
            brier = score.person_mean(ids, (high - p[:, j]) ** 2)
            constant = score.person_mean(ids, (high - prior[:, j]) ** 2)
            d[variant] = {
                "fallback_low_high": fallback[:, j].sum(0),
                "brier": brier.mean(),
                "constant_brier": constant.mean(),
                "brier_change": bands.difference(brier - constant),
                "direct": estimate(ids, high, plain),
                "oracle": estimate(ids, high, oracle),
                "raw_direct": estimate(ids, high, simple),
                "raw_oracle": estimate(ids, high, full),
                "oracle_minus_direct": compare(ids, high, oracle, plain),
            }
            if variant == "steps":
                d["cue"] = cue(ids, high, plain, metrics(y, adjusted[:, j, HIGH]))
        d["steps_minus_pulse"] = compare(ids, high, direct["steps"], direct["pulse"])
        result[minute] = d
    return result


def evaluate(group, folder, prior, development=False):
    results = {
        variant: predict(group, variant, folder, prior, development)
        for variant in net.VARIANTS
    }
    return summary(group, results)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("hupa", type=Path)
    p.add_argument("survey", type=Path)
    p.add_argument("mmash", type=Path)
    p.add_argument("scratch", type=Path)
    p.add_argument("--check", action="store_true")
    opt = p.parse_args()
    manifest = json.loads(net.RECORD.read_text())
    if manifest["protocol"] != net.PLAN:
        raise ValueError("unrecognized training protocol")
    group = net.develop(opt.hupa)
    prior = score.person_mean(group.ids, group.high).mean(0)
    out = {
        "protocol": net.PLAN,
        "fit": sha256(net.RECORD.read_bytes()).hexdigest(),
        "credits": [net.CREDIT, external.CREDIT, study.NOTICE],
        "snapshots": [net.watch.DIGEST, survey.DIGEST, italy.DIGEST],
    }
    out["development"] = evaluate(group, opt.scratch, prior, True)
    print("Development complete", flush=True)
    del group
    early, late, _ = survey.load(opt.survey)
    for name, source in (
        ("survey", late),
        ("early", early),
        ("italy", italy.load(opt.mmash)),
    ):
        sample = net.prepare(*source[:5])
        out[name] = evaluate(sample, opt.scratch, prior)
        print(name, len(sample.ids), flush=True)
    report = (
        json.dumps(score.clean(out), sort_keys=True, indent=2, allow_nan=False) + "\n"
    )
    if opt.check:
        if OUT.read_text() != report:
            raise SystemExit("quantile report mismatch")
    else:
        OUT.write_text(report)
    print(OUT.name, sha256(report.encode()).hexdigest())


if __name__ == "__main__":
    main()
