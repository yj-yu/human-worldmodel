"""Reproduce FITBIT_PROTOCOL.md. No row-level results or model files are saved."""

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
    from . import rollout_hupa as watch
    from . import rollout_score as score
    from . import rollout_train as train
else:
    import activity_check as study
    import activity_fitbit as survey
    import activity_intervals as bands
    import activity_mmash as italy
    import rollout_hupa as watch
    import rollout_score as score
    import rollout_train as train

PLAN = "6f22e81281942eb0d2a5555b31ad4bbf61f65034"
FIT = "44b344746109e7b3e40c1b1895902ce4c91759685c42d09de5f04bb0f2309036"
RESULT = train.HERE / "activity_watch.json"
CREDIT = (
    "Aggregated pulse and steps from Furberg, Brinton, Keating and Ortiz, "
    "Crowd-Sourced Fitbit Datasets 03.12.2016-05.12.2016, https://doi.org/10.5281/zenodo.53894 "
    "(CC BY 4.0), via Möbius https://www.kaggle.com/datasets/arashnic/fitbit/versions/2. "
    "All person counts refer to distinct IDs per period."
)


def fixed(ensemble, archive, beta):
    """Obtain two scalar calibration constants. No test data enter this function."""
    ids, logs, obs, steps, seconds, _, counts = italy.load(archive)
    if counts != json.loads(study.TEST.read_text())["primary"]["counts"]:
        raise ValueError("MMASH extraction changed")
    y = study.predict(ensemble, logs, obs[:, :24])[:, 1]
    x = study.encode(obs, steps, seconds, y, logs)[0]
    error = np.abs(y - obs[:, 35, 1])
    return bands.quant(ids, error), bands.quant(ids, error / bands.scale(x, beta))


def external(ids, error, high, scale, constants):
    r, q = constants
    metrics = {
        key: np.column_stack((error, watch.interval(error, radius)))
        for key, radius in (("pooled", np.full(len(ids), r)), ("scale", scale * q))
    }
    return {
        "overall": bands.table(ids, metrics, np.ones(len(ids), bool)),
        "matched": bands.matched(ids, metrics, high, 5),
        "high_gain_pp": bands.gain(ids, metrics, high),
    }


def jackknife_gap(ids, error, scale, high):
    """Drop one ID, then redo each remaining ID's leave-one-out calibration."""
    values = []
    keys = np.unique(ids)
    eligible = [k for k in keys if (high & (ids == k)).sum() >= 5]
    if len(eligible) < 6:
        return None
    for k in keys:
        delta = []
        for j in eligible:
            if j == k:
                continue
            cal = (ids != j) & (ids != k)
            q = bands.quant(ids[cal], error[cal] / scale[cal])
            test = ids == j
            inside = error[test] <= q * scale[test]
            delta.append(100 * (inside[high[test]].mean() - inside.mean()))
        values.append(np.mean(delta))
    return {
        "omissions": len(values),
        "min": min(values),
        "max": max(values),
        "mean": np.mean(values),
        "se": np.sqrt((len(values) - 1) * np.var(values)),
    }


def evaluate(ensemble, source, params, constants=None):
    out = {"counts": source[-1]}
    if source[0] is None:
        return out
    ids, logs, obs, steps, seconds, _ = source
    pred = study.predict(ensemble, logs, obs[:, :24])
    for j, key in enumerate(study.TIME):
        y = pred[:, j]
        feats = study.encode(obs, steps, seconds, y, logs)
        ix = 24 + watch.STEPS[j]
        target = obs[:, ix, 1]
        high = steps[:, ix] >= 300
        coeff = np.array(params[key])
        args = (ids, y, target, obs[:, 23, 1], feats)
        out[key] = bands.report(*args, high, coeff, jack=key == "60", paired=True)
        if key == "60":
            err = np.abs(y - target)
            scale = bands.scale(feats[0], coeff)
            out[key]["gap_jackknife"] = jackknife_gap(ids, err, scale, high)
            if constants is not None:
                out["external"] = external(ids, err, high, scale, constants)
                for threshold in (200, 400):
                    out[f"steps_{threshold}"] = bands.report(
                        *args, steps[:, ix] >= threshold, coeff, paired=True
                    )
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("survey", type=Path)
    parser.add_argument("mmash", type=Path)
    parser.add_argument("coefficients", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    raw = train.FIT.read_bytes()
    bulk = args.coefficients.read_bytes()
    if sha256(raw).hexdigest() != watch.FROZEN or sha256(bulk).hexdigest() != FIT:
        raise ValueError("point or scale model changed")
    ensemble, _ = train.restore(json.loads(raw))
    params = json.loads(bulk)
    frozen = fixed(ensemble, args.mmash, np.array(params["60"]))
    early, late, n = survey.load(args.survey)
    out = {
        "protocol": PLAN,
        "credit": CREDIT,
        "calibration_note": study.NOTICE,
        "development_credit": study.CREDIT,
        "shared_pulse_ids": n,
        "snapshot": survey.DIGEST,
        "external_snapshot": italy.DIGEST,
        "weights": watch.FROZEN,
        "scale_sha256": FIT,
        "primary": evaluate(ensemble, late, params, frozen),
        "early": evaluate(ensemble, early, params),
    }
    result = (
        json.dumps(score.clean(out), sort_keys=True, indent=2, allow_nan=False) + "\n"
    )
    if args.check:
        if RESULT.read_text() != result:
            raise SystemExit("survey report mismatch")
    else:
        RESULT.write_text(result)
    print(RESULT.name, sha256(result.encode()).hexdigest())


if __name__ == "__main__":
    main()
