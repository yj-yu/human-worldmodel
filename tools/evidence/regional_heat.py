"""Replay the La Rochelle room cycles and the Perugia fan experiment.

See REGIONAL_HEAT_PROTOCOL.md. Requires the original Figshare workbooks
outside the repository, openpyxl, numpy and pythermalcomfort 4.9.1. All
public outputs are aggregates. Pass --write only when regenerating them.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime, timedelta
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
RESULT = Path(__file__).with_suffix(".json")
ROOM = "21543279"
FAN = "21878520"
DOIS = {ROOM: "10.6084/m9.figshare.21543279.v3", FAN: "10.6084/m9.figshare.21878520.v1"}
VERSION = "4.9.1"
BOOKS = ("ANTHROPOMETRIC", "ENVIRONMENTAL", "SCHEDULE", "SKIN TEMP")
SHA256 = {
    ROOM: (
        "bbb9bf1ca2cd7cac125a95bd7076a6f2373b21e610335f0663b927f4e1ff1ff5",
        "e4147d5a7d1536bdbcb713a0744863f47d3c7a350c950db89ec406704b0c023f",
        "798a2810f6f2168b80e609625ce31a2ea3e4b50029c1cd063ebfed27ee0df917",
        "513134edf1bd9afbab6d9e2b07904e0c9168132f1cee2d9c285000b3d8277927",
    ),
    FAN: (
        "3a7e67a8866d3fa6d48c2f93fbdf95f5da35331df32a525ae8ba8291811e49ef",
        "70c5cc3ea01996fad0bb1bb41f8d80f92f5f3e7adee340c6606c238580bc553b",
        "b029089d05d6c783f680aa6d50c3db7737345e7b1cfce64e8a52bf5d37d288a5",
        "b115c73f6bb5691abb0ce5a0e26a318269fd9006b4fd2e6cef543715fdb9f08e",
    ),
}
SITES = ("chest", "arm", "forearm", "neck")
SENSORS = ((2,), (5, 8), (6, 9), (1,))
ENV = (
    "Air temperature",
    "Mean radiant temperature",
    "Relative humidity",
    "Air velocity",
)
ARMS = ("1 Cool", "2 Cool", "1 Warm", "2 Warm")


@dataclass(frozen=True)
class Exposure:
    start: datetime
    condition: str
    age: float
    sex: str
    height: float
    mass: float
    clothing: float
    met: float
    weather: np.ndarray
    skin: np.ndarray

    @property
    def season(self):
        return self.condition.split()[-1]


def sheet(root, study, i):
    from openpyxl import load_workbook

    name = BOOKS[i] + ".xlsx"
    path = root / study / name
    if hashlib.sha256(path.read_bytes()).hexdigest() != SHA256[study][i]:
        raise ValueError("Unexpected source " + study + "/" + name)
    book = load_workbook(path, read_only=True, data_only=True)
    try:
        rows = book.active.values
        columns = next(rows)
        return [dict(zip(columns, row, strict=True)) for row in rows]
    finally:
        book.close()


def timed(rows, columns):
    table = defaultdict(lambda: defaultdict(list))
    for row in rows:
        table[row["ID"]][row["Time"]].append([row[k] for k in columns])
    return table


def timeline(rows, start, n):
    output = []
    for m in range(n):
        instant = start + timedelta(minutes=m)
        if instant not in rows:
            raise ValueError("Unmatched minute")
        values = np.asarray(rows[instant], dtype=float)
        output.append(values.mean(axis=0))
    return np.array(output)


def extract(root, study):
    people, weather, schedule, observations = [sheet(root, study, i) for i in range(4)]
    subjects = {p["ID"]: p for p in people}
    air = timed(weather, ENV)
    skin = timed(observations, SITES)
    ids = {r["ID"] for r in schedule}
    n = 180 if study == ROOM else 130
    if not (
        len(people) == len(schedule) == len(ids)
        and set(air) == set(skin) == set(subjects) == ids
    ):
        raise ValueError("Exposure IDs")
    result = []
    for row in schedule:
        i = row["ID"]
        start = min(skin[i])
        environment = timeline(air[i], start, n)
        temperatures = timeline(skin[i], start, n + 1)
        if not (
            np.isfinite(environment).all() and np.isfinite(temperatures[:, :3]).all()
        ):
            raise ValueError("Incomplete primary channel")
        p = subjects[i]
        result.append(
            Exposure(
                start,
                row.get("Condition", "fan"),
                p["Age"],
                {"M": "male", "F": "female"}[p["Sex"][0]],
                p["Height"] / (100 if study == ROOM else 1),
                p["Weight"],
                row["Clothing"],
                row["Activity"],
                environment,
                temperatures,
            )
        )
    return result


def mapping(temperatures):
    return np.stack([temperatures[..., idx].mean(axis=-1) for idx in SENSORS], axis=-1)


def replay(trial, local=False, bare_neck=False):
    import pythermalcomfort
    from pythermalcomfort.models import JOS3

    if pythermalcomfort.__version__ != VERSION:
        raise ValueError("Install pythermalcomfort==" + VERSION)
    model = JOS3(height=trial.height, weight=trial.mass, sex=trial.sex, age=trial.age)
    model.posture = "sitting"
    clo = np.full(17, trial.clothing, dtype=float)
    if bare_neck:
        clo[1] = 0.0
    model.clo = clo
    model.par = 58.15 * trial.met / model.bmr
    raw = [model.t_skin]
    for tdb, tr, rh, v in trial.weather:
        model.tdb = float(tdb)
        model.tr = float(tr)
        model.rh = float(rh)
        if local:
            speed = np.full(17, 0.1)
            speed[1] = v
            model.v = speed
        else:
            model.v = float(v)
        model.simulate(times=1, dtime=60, output=False)
        raw.append(model.t_skin)
    temps = np.array(raw)
    if not np.isfinite(temps).all():
        raise ValueError("Non-finite simulated temperature")
    return mapping(temps)


def filtered(trial):
    operative = trial.weather[:, :2].mean(axis=1)
    y = [operative[0]]
    for u in operative:
        y.append(y[-1] + (1 - np.exp(-0.1)) * (u - y[-1]))
    return np.tile(np.array(y)[:, None], (1, len(SITES)))


def windows(seq):
    """Disjoint five-minute blocks ending at 30, 35, ... minutes."""
    a = np.asarray(seq, dtype=float)
    if a.ndim != 3 or a.shape[1] <= 31 or (a.shape[1] - 26) % 5:
        raise ValueError("Require complete five-minute windows")
    return a[:, 26:, :].reshape(a.shape[0], -1, 5, a.shape[-1]).mean(axis=2)


def changes(x):
    return x[:, 1:] - x[:, :1]


def gain(x, y):
    """Nonnegative training slopes through the origin, separately per site."""
    if (
        x.shape != y.shape
        or x.ndim != 3
        or not x.size
        or not (np.isfinite(x).all() and np.isfinite(y).all())
    ):
        raise ValueError("Matched complete training observations required")
    den = np.sum(x * x, axis=(0, 1))
    num = np.sum(x * y, axis=(0, 1))
    return np.maximum(0, np.divide(num, den, out=np.zeros_like(num), where=den > 0))


def out_of_session(trials, x, y):
    result = np.empty_like(x)
    sessions = np.asarray([r.start for r in trials])
    seasons = np.asarray([r.season for r in trials])
    for s in sorted(set(sessions)):
        test = sessions == s
        (season,) = set(seasons[test])
        train = (seasons == season) & ~test
        result[test] = x[test] * gain(x[train], y[train])
    return result


def difference(predicted, observed):
    if predicted.shape != observed.shape or not (
        np.isfinite(predicted).all() and np.isfinite(observed).all()
    ):
        raise ValueError("Mismatched or missing data for scores")
    return predicted - observed


def errors(observed, models):
    result = {}
    for name, raw in models.items():
        resid = difference(raw, observed)
        per_site = np.abs(resid).mean(axis=1)
        delta = per_site.mean(axis=1) - np.abs(observed).mean(axis=(1, 2))
        result[name] = {
            "mae": float(per_site.mean()),
            "bias": float(resid.mean()),
            "site_mae": per_site.mean(axis=0).tolist(),
            "site_bias": resid.mean(axis=(0, 1)).tolist(),
            "vs_hold": float(delta.mean()),
            "better": int((delta < -1e-10).sum()),
            "worse": int((delta > 1e-10).sum()),
        }
    return result


def periods(records):
    n = len(records)
    weather = np.array([r.weather for r in records])
    return {
        "n": n,
        "air_range": np.stack(
            (weather.min(axis=(0, 1)), weather.max(axis=(0, 1)))
        ).tolist(),
    }


def evaluate_room(records, sensors, sim, weather):
    sessions = np.array([r.start for r in records])
    seasons = np.array([r.season for r in records])
    conditions = np.array([r.condition for r in records])
    _, counts = np.unique(sessions, return_counts=True)
    if (
        len(counts) != 18
        or not np.all(counts == 4)
        or set(conditions) != set(ARMS)
        or sensors.shape != (72, 31, 3)
    ):
        raise ValueError("Unexpected La Rochelle design")
    y, x, w = map(changes, (sensors, sim, weather))
    predictions = {
        "hold": np.zeros_like(y),
        "jos": x,
        "scaled": out_of_session(records, x, y),
        "filtered": out_of_session(records, w, y),
    }

    def group(indices):
        scores = errors(y[indices], {key: p[indices] for key, p in predictions.items()})
        unanchored = difference(sim[indices, 1:], sensors[indices, 1:])
        return {
            "n": int(indices.sum()),
            "changes": scores,
            "absolute_mae": float(np.abs(unanchored).mean()),
            "absolute_bias": float(unanchored.mean()),
            "absolute_by_site": np.abs(unanchored).mean(axis=(0, 1)).tolist(),
        }

    rng = np.random.default_rng(108301)
    seasonal = {}
    for season in ("Cool", "Warm"):
        mask = seasons == season
        groups = [group(sessions == s)["changes"] for s in sorted(set(sessions[mask]))]
        by_model = {k: [g[k]["mae"] for g in groups] for k in predictions}
        paired = np.array(by_model["jos"]) - np.array(by_model["hold"])
        means = rng.choice(paired, size=(10000, len(paired)), replace=True).mean(axis=1)
        seasonal[season] = {
            **group(mask),
            "session_mae": by_model,
            "session_interval": np.percentile(means, [2.5, 97.5]).tolist(),
        }
    slopes = {"jos": gain(x, y), "filtered": gain(w, y)}
    return {
        **periods(records),
        **group(np.ones(len(y), dtype=bool)),
        "season": seasonal,
        "condition": {c: group(conditions == c) for c in ARMS},
        "train_all": {k: a.tolist() for k, a in slopes.items()},
    }, slopes


def evaluate_fan(records, sensors, uniform, neck, weather, slopes):
    if sensors.shape != (14, 21, 4):
        raise ValueError("Unexpected Perugia design")
    y, u, n, w = map(changes, (sensors, uniform, neck, weather))
    preds = {"hold": np.zeros_like(y), "uniform": u, "local": n}
    three = {k: a[:, :, :3] for k, a in preds.items()}
    for key in ("uniform", "local"):
        three[key + "_scaled"] = three[key] * slopes["jos"]
    three["filtered"] = w[:, :, :3] * slopes["filtered"]
    return {
        **periods(records),
        "changes": errors(y[:, :, :3], three),
        "neck": errors(y[:, :, 3:], {k: a[:, :, 3:] for k, a in preds.items()}),
        "absolute_mae_by_site": {
            k: np.abs(difference(raw[:, 1:], sensors[:, 1:])).mean(axis=(0, 1)).tolist()
            for k, raw in (("uniform", uniform), ("local", neck))
        },
    }


def round_json(d, places=6):
    if isinstance(d, dict):
        return {k: round_json(v, places) for k, v in d.items()}
    if isinstance(d, list):
        return [round_json(v, places) for v in d]
    if isinstance(d, float):
        return round(d, places)
    return d


def aggregate(records, sensors, sim, subset, other=None):
    """Means of subject-specific blocks, not a replay of the mean forcing."""
    take = np.array([r.condition == subset for r in records])
    a = sensors[take]
    n = len(a)
    if n < 14:
        raise ValueError("Do not release small cells")

    def block_delta(x):
        return x - x[:, :1]

    weather = np.array([r.weather for r in records])[take]
    # Environment in the five forward steps leading to each endpoint.
    ambient = weather[:, 25:].reshape(n, -1, 5, 4).mean(axis=(0, 2))
    c = block_delta(a)
    return round_json(
        {
            "n": n,
            "air": ambient.tolist(),
            "base": a[:, 0].mean(axis=0).tolist(),
            "observed": c.mean(axis=0).tolist(),
            "p25": np.percentile(c, 25, axis=0).tolist(),
            "p75": np.percentile(c, 75, axis=0).tolist(),
            "jos": block_delta(sim[take]).mean(axis=0).tolist(),
            **(
                {"local": block_delta(other[take]).mean(axis=0).tolist()}
                if other is not None
                else {}
            ),
        },
        4,
    )


def study(room, r, fan, f):
    s, j, w = (r[k][:, :, :3] for k in ("y", "sim", "simple"))
    scores, slopes = evaluate_room(room, s, j, w)
    y, u, n, a = (f[k] for k in ("y", "sim", "local", "simple"))
    stress = evaluate_fan(fan, y, u, n, a, slopes)
    return round_json(
        {
            "version": VERSION,
            "sites": list(SITES),
            "room": {"doi": DOIS[ROOM], **scores},
            "fan": {"doi": DOIS[FAN], **stress},
        }
    ), {
        **{c: aggregate(room, s, j, c) for c in ARMS},
        "fan": aggregate(fan, y, u, "fan", n),
    }


def replay_set(records, fan=False):
    out = {
        "y": windows([r.skin for r in records]),
        "sim": windows([replay(r) for r in records]),
        "simple": windows([filtered(r) for r in records]),
    }
    if fan:
        out["local"] = windows([replay(r, True) for r in records])
    return out


def collar_check(records, fan, scores, curves):
    """Unplanned, after seeing the neck response. Change only neck insulation."""
    open_collar = windows([replay(r, True, True) for r in records])
    measured = changes(fan["y"])[:, :, 3:]
    est = changes(open_collar)[:, :, 3:]
    primary = changes(fan["local"])[:, :, 3:]
    delta = np.abs(est - measured).mean(axis=(1, 2)) - np.abs(primary - measured).mean(
        axis=(1, 2)
    )
    # The four windows containing the increases in recorded air speed.
    air = np.array([r.weather for r in records])[:, 30:, :]
    speeds = air[:, :, 3].reshape(len(air), -1, 5).mean(axis=(0, 2))
    pulses = speeds > 1
    scores["exploratory_neck"] = round_json(
        {
            "pulse_endpoints": (35 + 5 * np.flatnonzero(pulses)).tolist(),
            "mean_change_during_pulses": [
                float(x[:, pulses].mean()) for x in [measured, primary, est]
            ],
            "open": errors(measured, {"open": est})["open"],
            "open_minus_local": float(delta.mean()),
            "better_vs_local": int((delta < 0).sum()),
        }
    )
    neck = open_collar[:, :, 3]
    curves["fan"]["collar"] = round_json((neck - neck[:, :1]).mean(axis=0).tolist(), 4)


def verify_or_write(path, content, write):
    if write:
        path.write_text(content, encoding="utf-8")
    elif path.read_text(encoding="utf-8") != content:
        raise ValueError(f"Stale {path.name}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path, help="Parent of 21543279 and 21878520")
    parser.add_argument(
        "--write", action="store_true", help="Replace tracked aggregates"
    )
    args = parser.parse_args()
    room, fan = [extract(args.root, k) for k in (ROOM, FAN)]
    r, f = replay_set(room), replay_set(fan, True)
    scores, curves = study(room, r, fan, f)
    collar_check(fan, f, scores, curves)
    verify_or_write(
        RESULT, json.dumps(scores, allow_nan=False, indent=2) + "\n", args.write
    )
    header = """/* Skin and room records, Vellei et al., CC BY 4.0, grouped and re-referenced.
 * https://doi.org/10.6084/m9.figshare.21543279.v3
 * https://doi.org/10.6084/m9.figshare.21878520.v1
 * Five-minute endpoints, see tools/evidence/regional_heat.py.
 * Sensor order chest, upper arm, forearm, then neck where present.
 * Air columns are temperature, mean radiant temperature, RH and speed.
 */
globalThis.HWMStudio.RegionalHeatData="""
    verify_or_write(
        ROOT / "src/human_worldmodel/studio3d/assets/hwm_regional_heat_data.js",
        header + json.dumps(curves, allow_nan=False, separators=(",", ":")) + ";\n",
        args.write,
    )
    print("Verified room and fan responses", scores["exploratory_neck"])


if __name__ == "__main__":
    main()
