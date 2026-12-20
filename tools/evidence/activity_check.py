"""Fit in HUPA-UCM, freeze the development artifact, then test in MMASH.

See ACTIVITY_PROTOCOL.md for the fixed analysis. Inputs and fitted scale
coefficients stay outside the checkout. Only aggregate reports are emitted.
"""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import activity_intervals as bands
    from . import activity_mmash as italy
    from . import rollout_hupa as watch
    from . import rollout_model as model
    from . import rollout_score as score
    from . import rollout_train as train
else:
    import activity_intervals as bands
    import activity_mmash as italy
    import rollout_hupa as watch
    import rollout_model as model
    import rollout_score as score
    import rollout_train as train

PLAN = "4f3ee20d67884ac02304d2eeb3f1074c5a66e1f2"
DEV = train.HERE / "activity_fit.json"
TEST = train.HERE / "activity_test.json"
TIME = ("30", "60", "120")
CREDIT = "Uses HUPA-UCM v1, Hidalgo et al., https://doi.org/10.17632/3hbcscwz44.1 (CC BY 4.0), aggregated with new forecasts."
NOTICE = (
    "Contains information from MMASH by Rossi et al., https://doi.org/10.13026/cerq-fc86, "
    "made available under the Open Database License (ODbL) https://opendatacommons.org/licenses/odbl/1-0/. "
    "Transformation algorithm for reproducing derived data under the ODbL in activity_mmash.py, activity_intervals.py and activity_check.py."
)


def predict(ensemble, logs, past):
    # Watch inputs include neither a planned schedule nor CGM readings.
    if logs.shape[1:] != (48, 16) or logs[:, :, 2:].any():
        raise ValueError("the point forecast only gets time and past pulse")
    obs = past.copy()
    obs[:, :, 0] = np.nan
    x = np.concatenate((logs, model.sensors(obs)), axis=-1)
    return score.endpoint(ensemble, x)[:, :, 1]


def encode(obs, steps, seconds, y, logs):
    return bands.history(
        obs[:, :24, 1], steps[:, :24], seconds[:, :24], y, logs[:, 24, :2]
    )


def develop(ensemble, archive):
    ids, logs, obs, steps, counts = watch.load(archive)
    seconds = np.where(np.isfinite(steps), 300.0, np.nan)
    pred = predict(ensemble, logs, obs[:, :24])
    target = obs[:, watch.STEPS + 24, 1]
    check = watch.high_step(ids, np.abs(pred[:, 1] - target[:, 1]), steps[:, 35] >= 300)
    dev = json.loads(watch.REPORT.read_text())
    if counts != dev["counts"] or score.clean(check) != dev["primary"]["300"]["60"]:
        raise ValueError("previous HUPA-UCM 60-minute audit did not reproduce")
    out = {"counts": counts, "snapshot": watch.DIGEST, "reproduced_60": check}
    params = {"terms": bands.TERMS, "protocol": PLAN, "weights": watch.FROZEN}
    for j, k in enumerate(TIME):
        y = pred[:, j]
        features = encode(obs, steps, seconds, y, logs)
        out[k] = bands.report(
            ids,
            y,
            target[:, j],
            obs[:, 23, 1],
            features,
            steps[:, watch.STEPS[j] + 24] >= 300,
        )
        params[k] = (
            bands.fit(ids, features[0], np.abs(y - target[:, j])).round(12).tolist()
        )
    return out, (
        json.dumps(params, allow_nan=False, sort_keys=True, indent=2) + "\n"
    ).encode()


def evaluate(ensemble, archive, params, delay):
    ids, logs, obs, steps, seconds, grid, counts = italy.load(archive, delay)
    pred = predict(ensemble, logs, obs[:, :24])
    out = {"counts": counts, "delay_s": delay}
    for j, k in enumerate(TIME):
        y = pred[:, j]
        features = encode(obs, steps, seconds, y, logs)
        index = watch.STEPS[j] + 24
        coef = np.asarray(params[k])
        target = obs[:, index, 1]
        stride = steps[:, index]
        high = stride >= 300
        args = (ids, y, target, obs[:, 23, 1], features)
        out[k] = bands.report(
            *args, high, coef, jack=k == "60" and delay == italy.DELAY
        )
        if delay == italy.DELAY:
            for key, active in (
                ("one_per_second", stride >= seconds[:, index]),
                ("steps_200", stride >= 200),
            ):
                out.setdefault(key, {})[k] = bands.report(*args, active, coef)
            if len(np.unique(ids[grid])) >= 5:
                out.setdefault("half_hour", {})[k] = bands.report(
                    *(a[grid] for a in args[:4]),
                    tuple(f[grid] for f in features),
                    high[grid],
                    coef,
                    minimum=1,
                )
            else:
                out["half_hour"] = {
                    "people": len(np.unique(ids[grid])),
                    "origins": int(grid.sum()),
                }
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("stage", choices=("fit", "test"))
    parser.add_argument("archive", type=Path)
    parser.add_argument("scale", type=Path)
    parser.add_argument("--check", action="store_true")
    opts = parser.parse_args()
    if (
        opts.scale.suffix != ".json"
        or opts.scale.resolve().is_relative_to(train.HERE.parents[1])
        or opts.scale.resolve() == opts.archive.resolve()
    ):
        raise ValueError("use a separate private JSON path outside this checkout")
    raw = train.FIT.read_bytes()
    if sha256(raw).hexdigest() != watch.FROZEN:
        raise ValueError("point forecast changed")
    ensemble, _ = train.restore(json.loads(raw))
    if opts.stage == "fit":
        path = DEV
        out, bulk = develop(ensemble, opts.archive)
        if opts.scale.exists() and bulk != opts.scale.read_bytes():
            raise ValueError("choose a new path for the fitted coefficients")
        if not opts.scale.exists():
            opts.scale.write_bytes(bulk)
    else:
        path = TEST
        bulk = opts.scale.read_bytes()
        dev = json.loads(DEV.read_text())
        if dev["protocol"] != PLAN or sha256(bulk).hexdigest() != dev["scale_sha256"]:
            raise ValueError("scale must match frozen development report")
        params = json.loads(bulk)
        out = {
            "license": NOTICE,
            "snapshot": italy.DIGEST,
            "primary": evaluate(ensemble, opts.archive, params, italy.DELAY),
            "unshifted": evaluate(ensemble, opts.archive, params, 0),
        }
    out.update(
        protocol=PLAN,
        credit=CREDIT,
        weights=watch.FROZEN,
        scale_sha256=sha256(bulk).hexdigest(),
    )
    text = (
        json.dumps(score.clean(out), sort_keys=True, allow_nan=False, indent=2) + "\n"
    )
    if opts.check:
        if text != path.read_text():
            raise SystemExit("activity report mismatch")
    else:
        path.write_text(text)
    print(path.name, sha256(text.encode()).hexdigest(), flush=True)


if __name__ == "__main__":
    main()
