"""Frozen out-of-study pulse transfer and factored history checks.

All forecasts are made from the first 12 sensor bins. All statistics are
group-level summaries. Do not print example histories or errors by person.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import replace
from pathlib import Path

import numpy as np

if __package__:
    from . import wrist_score as base
else:
    import wrist_score as base

d, m = base.d, base.m
HERE = Path(__file__).resolve().parent
PLAN = "f22083d751cf025e6c8e6a49abeaa5d33581f117"
RELEASE = "89551db37ee1381b1786cb14463e3d0e8139f74e"
HORIZONS = (3, 6, 12)
FLOOR = 5


def thermal(x, mode):
    """Perturb only the past temperature trajectory."""
    past = x[:, : d.PAST, 2].astype(float)
    if not np.isfinite(past).all():
        raise ValueError("Complete temperature history required")
    if mode == "mean32":
        values = past - past.mean(1, keepdims=True) + 32
    elif mode == "constant32":
        values = np.full_like(past, 32)
    elif mode == "median":
        values = np.broadcast_to(np.median(past, axis=1, keepdims=True), past.shape)
    elif mode == "terminal":
        values = np.broadcast_to(past[:, -1:], past.shape)
    elif mode == "reverse":
        values = past[:, ::-1]
    else:
        raise ValueError("Temperature check")
    out = x.copy()
    bounded = np.clip(values, d.LO[2], d.HI[2])
    out[:, : d.PAST, 2] = bounded
    return out, int((values != bounded).sum())


def in_bounds(x, k, lo, hi):
    return ((x[..., k] >= lo) & (x[..., k] <= hi)).all(axis=1)


def subgroups(q):
    past = q.state[:, 6:12]
    temp = in_bounds(past, 2, 30, 40)
    both = temp & in_bounds(past, 3, 0.05, 60)
    target = q.state[:, 14:15]
    audited = both & in_bounds(target, 2, 30, 40) & in_bounds(target, 3, 0.05, 60)
    return {
        "temperature": temp,
        "other_temperature": ~temp,
        "both": both,
        "other_both": ~both,
        "including_target": audited,
        "other_including_target": ~audited,
    }


def log_policy(x, key):
    """Never read event information from a hidden portion of the diary."""
    logs = x.copy()
    future = logs[:, d.PAST :]
    if key == "full":
        return logs
    if key == "absent":
        logs[:] = 0
    elif key == "past":
        future[:] = 0
    elif key == "starts":
        future[:, :, 1:4] = 0
        future[:, :, 5] = (future[:, :, 0] == 0).astype(future.dtype)
    elif key in ("empty", "first15"):
        part = future[:, 3 if key == "first15" else 0 :]
        part[:] = 0
        part[:, :, 4:] = 1
    else:
        raise ValueError("Unspecified food comparison")
    return logs


def forward(q, root, meta, study, policy, target, control=False):
    """Duke uses held-out people. The two transfers always use both all-person seeds."""
    if study not in ("exam", "duke", "physio", "brno"):
        raise ValueError("Study")
    values = np.full((len(q), d.FUTURE), np.nan)
    clipped = np.zeros_like(values, dtype=bool)
    for fold in range(m.FOLDS) if study == "duke" else (m.FOLDS,):
        if study == "duke":
            people = np.unique(d.load(root, "fit").person)
            if len(people) != 15 or not np.isin(q.person, people).all():
                raise ValueError("Original training cohort changed")
            # Index within the whole cohort even for subsets with missing people.
            mask = np.isin(q.person, people[fold :: m.FOLDS])
        else:
            mask = np.ones(len(q), bool)
        if not mask.any():
            continue
        fit = m.load_fit(root, fold, control, meta)
        # Restrict sensor data to the past at the boundary of this routine.
        sub = d.Windows(
            q.person[mask], q.session[mask], q.state[mask, : d.PAST], q.logs[mask]
        )
        pred, clip = m.predict(sub, fit, **policy)
        values[mask] = pred[..., target]
        clipped[mask] = clip[..., target]
    if not np.isfinite(values).all():
        raise ValueError("Incomplete outputs")
    return values, clipped


def group(q, x, joint_sessions=False):
    v = q.person if joint_sessions else q.session
    return base.average(q.person, v, x)


def estimates(q, observed, predicted, pairs, *, joint_sessions=False):
    summary = {
        "people": len(np.unique(q.person)),
        "recordings": len(np.unique(q.session)),
        "origins": len(q),
    }
    if summary["people"] < FLOOR:
        return summary, None
    if not np.isfinite(observed).all() or observed.shape != (len(q),):
        raise ValueError("Invalid outcome")

    def mean(x):
        return group(q, x, joint_sessions)

    errors = {}
    bias = {}
    contrasts = {}
    for k, y in predicted.items():
        if y.shape != observed.shape or not np.isfinite(y).all():
            raise ValueError("Invalid forecast")
        errors[k] = mean(np.abs(y - observed))
        bias[k] = float(mean(y - observed).mean())
    for a, b in pairs:
        change = errors[a] - errors[b]
        contrasts[a + "-" + b] = {
            **base.paired(change),
            "forecast_displacement": float(
                mean(np.abs(predicted[a] - predicted[b])).mean()
            ),
        }
    summary.update(
        {
            "mae": {k: float(e.mean()) for k, e in errors.items()},
            "bias": bias,
            "observed": float(mean(observed).mean()),
            "contrasts": contrasts,
        }
    )
    return summary, errors


THERMAL = ("mean32", "constant32", "median", "terminal", "reverse")
PULSE = ("temperature", "masked", "skin", "eda", "recent", "recent_mask", "refit")
PULSE_PAIRS = (
    ("temperature", "masked"),
    ("skin", "masked"),
    ("eda", "masked"),
    ("temperature", "last"),
    ("temperature", "refit"),
    ("skin", "refit"),
    ("recent", "recent_mask"),
    ("recent", "last_recent"),
)
FOOD = ("full", "past", "absent", "starts", "empty", "first15")
FOOD_PAIRS = tuple(("full", k) for k in (*FOOD[1:], "last")) + (
    ("past", "absent"),
    ("starts", "empty"),
    ("starts", "past"),
    ("empty", "past"),
    ("first15", "past"),
)


def pulse(root, study, meta, previous):
    data = d.load(root, study)
    q = data.take(np.logical_or.reduce([data.score_mask(k) for k in HORIZONS]))
    analysis = {"coverage": json.loads((root / f"{study}_quality.json").read_bytes())}
    if study == "physio" and analysis["coverage"]["source"] != json.loads(
        (HERE / "physio_wrist.json").read_bytes()
    ):
        raise ValueError("PhysioCGM stream manifest")
    if study != "physio" and analysis["coverage"] != previous[study]["quality"]:
        raise ValueError("Earlier bin counts changed")
    if not (np.isnan(q.state[..., 0]).all() and not np.any(q.logs)) and study != "duke":
        raise ValueError("No food or glucose expected in wrist transfer")
    active = {}
    clips = {}
    for k in PULSE:
        active[k], clips[k] = forward(
            q, root, meta, study, base.POLICIES[k], 1, k == "refit"
        )

    def summarize(mask, h, keys=PULSE, pairs=PULSE_PAIRS, joined=False):
        sub = q.take(mask)
        j = h - 1
        y = sub.state[:, d.PAST + j, 1].astype(float)
        pred = {k: active[k][mask, j] for k in keys}
        pred["last"] = sub.state[:, 5, 1].astype(float)
        pred["last_recent"] = sub.state[:, 11, 1].astype(float)
        stats, _ = estimates(sub, y, pred, pairs, joint_sessions=joined)
        if stats["people"] >= FLOOR:
            stats["skin_at_target"] = (
                group(sub, sub.state[:, d.PAST + j, 2:].astype(float), joined)
                .mean(0)
                .tolist()
            )
            stats["projected"] = {k: int(clips[k][mask, j].sum()) for k in keys}
        return stats

    for h in HORIZONS:
        minute = str(h * 5)
        eligible = q.score_mask(h)
        stats = summarize(eligible, h)
        if study != "physio":
            known = previous[study]["pulse"][minute]
            for k, v in stats["mae"].items():
                if abs(known["mae"][k][0] - v) > 1e-7:
                    raise ValueError("Earlier errors changed")
            if (
                base.rounded(stats["contrasts"]["temperature-masked"])
                != known["contrasts"]["temperature-masked"]
            ):
                raise ValueError("Earlier temperature change")
        analysis[minute] = stats
        analysis[minute + "_by_origin"] = summarize(eligible, h, joined=True)
    ok = q.score_mask(3)
    analysis["bounds"] = {
        k: summarize(ok & selection, 3) for k, selection in subgroups(q).items()
    }
    adjusted = {}
    for key in THERMAL:
        selected = q.take(ok)
        state, count = thermal(selected.state, key)
        adjusted[key] = count
        values, flags = forward(
            replace(selected, state=state),
            root,
            meta,
            study,
            base.POLICIES["temperature"],
            1,
        )
        active[key] = np.full_like(active["temperature"], np.nan)
        clips[key] = np.zeros_like(clips["temperature"])
        active[key][ok] = values
        clips[key][ok] = flags
    analysis["temperature_changes"] = summarize(
        ok,
        3,
        ("temperature", "masked", *THERMAL),
        [("temperature", "masked")]
        + [(k, "masked") for k in THERMAL]
        + [("temperature", k) for k in THERMAL],
    )
    analysis["altered_inputs_clipped"] = adjusted
    return analysis


def matched(data):
    future_start = (data.logs[:, d.PAST : d.PAST + 3, 0] > 0).any(axis=1)
    ok = np.logical_and.reduce([data.score_mask(h, True) for h in HORIZONS])
    return data.take(ok & future_start)


def meals(root, meta):
    q = matched(d.load(root, "duke"))
    if not (q.logs[:, :, 4] == 1).all():
        raise ValueError("Check diary availability")
    forecasts = {}
    clips = {}
    for k in FOOD:
        sub = replace(q, logs=log_policy(q.logs, k))
        forecasts[k], clips[k] = forward(
            sub, root, meta, "duke", base.ACTIVE["both"], 0
        )
    answers = {}
    effect = {}
    for h in HORIZONS:
        y = q.state[:, d.PAST + h - 1, 0].astype(float)
        pred = {k: x[:, h - 1] for k, x in forecasts.items()}
        pred["last"] = q.state[:, d.PAST - 1, 0].astype(float)
        stats, errors = estimates(q, y, pred, FOOD_PAIRS)
        if errors is not None:
            effect[h] = errors["full"] - errors["past"]
            stats["projected"] = {k: int(x[:, h - 1].sum()) for k, x in clips.items()}
        answers[str(h * 5)] = stats
    if effect:
        answers["change_60_minus_15"] = base.paired(effect[12] - effect[3])
        future = q.logs[:, d.PAST :]
        answers["more_starts_after_15"] = int((future[:, 3:, 0] > 0).any(axis=1).sum())
        answers["unknown_quantity"] = int((future[:, :, 5] == 0).any(axis=1).sum())
    return answers


def evaluate(root):
    meta = json.loads((HERE / "wrist_fits.json").read_bytes())
    previous = json.loads((HERE / "wrist_results.json").read_bytes())
    if m.digest(meta) != previous["weights"] or previous["protocol"] != d.PROTOCOL:
        raise ValueError("Check original controls")
    answer = {
        "plan": PLAN,
        "weights": RELEASE,
        "digests": m.digest(meta),
        "seed": base.SEED,
        "draws": base.DRAWS,
    }
    for study in ("exam", "duke", "physio"):
        answer[study] = pulse(root, study, meta, previous)
    answer["meals"] = meals(root, meta)
    return base.rounded(answer)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("root", type=Path)
    p.add_argument("--check", action="store_true")
    opts = p.parse_args()
    answer = evaluate(d.files.outside(opts.root))
    path = HERE / "wrist_followup.json"
    if opts.check:
        if answer != json.loads(path.read_bytes()):
            raise ValueError("Wrist replication changed")
    else:
        path.write_text(json.dumps(answer, indent=2, allow_nan=False) + "\n")
    print(answer["physio"]["15"].get("contrasts", {}).get("temperature-masked"))
    print(answer["meals"].get("change_60_minus_15"))


if __name__ == "__main__":
    main()
