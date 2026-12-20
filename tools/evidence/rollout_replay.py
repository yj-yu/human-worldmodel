"""Time-ordered sensor learning experiment on the released Brno and Duke recordings.

See REPLAY_PROTOCOL.md. No personal history, coefficients or traces are written.
"""

from __future__ import annotations

import argparse
import json
from collections import Counter
from dataclasses import dataclass
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import rollout_data as data
    from . import rollout_model as model
    from . import rollout_score as score
    from . import rollout_train as train
else:
    import rollout_data as data
    import rollout_model as model
    import rollout_score as score
    import rollout_train as train

HERE = Path(__file__).resolve().parent
OUTPUT = HERE / "replay_results.json"
PROTOCOL = "bf323f4da147b4d57f466148f99b5f946befff37"
FROZEN = "e0168d7c928e8c64b10d7a0d537e78d8d6e829871a762359ebc8296be73e30af"
RULES = ("fixed", "hold", "offset", "linear")
SIGNALS = ("glucose", "pulse")
PENALTY = 32
CREDITS = [
    "Sensor replay of Šaclová et al., BUT CGM v1.0.0, PhysioNet, doi:10.13026/hv8f-3w60 (CC BY 4.0).",
    "Sensor replay of Cho, Kim, Bent and Dunn, BIG IDEAs Lab v1.1.3, PhysioNet, doi:10.13026/aw6y-fc44 (ODC-By 1.0).",
]


@dataclass
class Session:
    person: int
    start: int  # count of five-minute bins to the left edge of the first bin
    series: np.ndarray
    diary: np.ndarray | None = None

    @property
    def end(self):
        return self.start + len(self.series)

    def arrival(self, delayed):
        """End time (inclusive availability) of each source row in five-minute units."""
        offset = np.arange(1, len(self.series) + 1)
        return self.start + offset + 6 * (delayed & (offset % 5 == 0))


def issue(session, arrival):
    """All eligible forecasts. Selection is independent of future labels."""
    n = len(session.series)
    first = data.HISTORY + (-session.start - data.HISTORY) % 6
    origins = np.arange(first, n + 1, 6)
    counts = Counter(candidates=len(origins))
    ix = origins[:, None] + np.arange(-data.HISTORY, 0)
    now = origins + session.start
    history = np.where(
        (arrival[ix] <= now[:, None])[:, :, None], session.series[ix], np.nan
    )
    ok = np.isfinite(history)
    last = ok[:, -1].all(1)
    complete = (ok.sum(1) >= 18).all(1)
    counts.update(
        no_last_pair=int((~last).sum()),
        short_history=int((last & ~complete).sum()),
        issued=int((last & complete).sum()),
    )
    return now[last & complete], history[last & complete], counts


def fixed(ensemble, origins, histories):
    """Time and sensor history only, no diary entries or availability flags."""
    clock = origins[:, None] + np.arange(-data.HISTORY, data.STEPS)
    theta = 2 * np.pi * (clock % 288) / 288
    exo = np.zeros((*clock.shape, len(data.COLUMNS)), dtype=np.float32)
    exo[:, :, 0], exo[:, :, 1] = np.sin(theta), np.cos(theta)
    inputs = np.concatenate((exo, model.sensors(histories)), axis=2)
    return np.mean([model.numpy_predict(net, inputs) for net in ensemble], axis=0)


def context(origins, history, base):
    last = history[:, -1].astype(np.float64)
    mean = np.nanmean(history.astype(np.float64), axis=1)
    phase = (origins % 288) * (2 * np.pi / 288)
    features = np.broadcast_arrays(
        np.ones_like(base),
        ((mean - data.CENTER) / data.SCALE)[:, None],
        ((last - mean) / data.SCALE)[:, None],
        (base - last[:, None]) / data.SCALE,
        np.sin(phase)[:, None, None],
        np.cos(phase)[:, None, None],
    )
    return np.clip(np.stack(features, axis=-1), -2, 2)


def history_solution(origins, arrival, features, target):
    """Gather sufficient statistics at the last *available* result of each prefix.

    Sort separately per channel and lead time. A result can arrive after a
    newer one. Appending an unavailable result cannot change any earlier sum.
    """
    use = np.flatnonzero(np.isfinite(target))
    i = use[np.argsort(arrival[use], kind="stable")]
    count = np.searchsorted(arrival[i], origins, side="right")
    x = features[i]
    k = x.shape[1]
    a = np.empty((len(x) + 1, k, k))
    b = np.empty((len(x) + 1, k))
    a[0] = np.eye(k) * PENALTY
    b[0] = 0
    a[1:] = a[0] + np.cumsum(x[:, :, None] * x[:, None, :], axis=0)
    b[1:] = np.cumsum(x * target[i, None], axis=0)
    # NumPy 2 requires an explicit RHS axis when solving a stack of systems.
    beta = np.linalg.solve(a[count], b[count, :, None])[..., 0]
    offset = b[count, 0] / a[count, 0, 0]
    linear = (features * beta).sum(1)
    return count, np.clip(offset, -1, 1), np.clip(linear, -1, 1)


@dataclass
class Forecasts:
    person: int
    origins: np.ndarray
    final: np.ndarray
    learned: np.ndarray
    values: dict[str, np.ndarray]


def replay(session, ensemble, delayed=False):
    arrival = session.arrival(delayed)
    origins, recent, counts = issue(session, arrival)
    if not len(origins):
        return None, counts
    base = fixed(ensemble, origins, recent)
    x = context(origins, recent, base)
    targets = origins[:, None] + np.arange(1, 1 + data.STEPS)
    rows = np.minimum(targets, session.end) - session.start - 1
    present = (targets <= session.end) & (arrival[rows] <= session.end)
    final = np.where(present[:, :, None], session.series[rows], np.nan)
    z = np.clip((final - base) / data.SCALE, -2, 2)
    learned = np.empty_like(base, dtype=np.int32)
    shift = np.empty_like(base)
    linear = np.empty_like(base)
    for j in range(data.STEPS):
        for k in range(2):
            ix = (slice(None), j, k)
            learned[ix], shift[ix], linear[ix] = history_solution(
                origins, arrival[rows[:, j]], x[ix], z[ix]
            )
    values = {
        "fixed": base,
        "hold": np.broadcast_to(recent[:, -1:, :], base.shape),
        "offset": base + shift * data.SCALE,
        "linear": base + linear * data.SCALE,
    }
    if not all(np.isfinite(v).all() for v in values.values()):
        raise ValueError("invalid prediction")
    return Forecasts(session.person, origins, final, learned, values), counts


def by_people(ids, y, errors, prior, subset):
    mask = np.isfinite(y) & subset(prior)
    sel = np.flatnonzero(mask)
    people = np.unique(ids[sel])
    stat = {"scored": len(sel), "people": len(people)}
    raw = {}
    if len(sel):
        raw = dict(zip(people, score.person_mean(ids[sel], errors[sel]), strict=True))
    if len(people) >= 5:
        means = np.stack(tuple(raw.values())).mean(0)
        stat["mae"] = dict(zip(RULES, means, strict=True))
    return raw, stat


def summarize(paths, counts):
    ids = np.concatenate([np.full(len(p.origins), p.person) for p in paths])
    base = np.concatenate([p.final for p in paths])
    prior = np.concatenate([p.learned for p in paths])
    error = np.stack(
        [np.abs(np.concatenate([p.values[r] for p in paths]) - base) for r in RULES],
        axis=-1,
    )
    if (
        len(ids) != counts["issued"]
        or counts["issued"] + counts["no_last_pair"] + counts["short_history"]
        != counts["candidates"]
    ):
        raise ValueError("origin flow mismatch")
    counts["updates"] = np.isfinite(base).sum(axis=(0, 1))
    stats = {"counts": dict(counts), "by_horizon": {}}
    parts = []
    for h in data.ENDPOINTS:
        stats["by_horizon"][str(h * 5)] = signals = {}
        for k, name in enumerate(SIGNALS):
            ix = (slice(None), h - 1, k)
            signals[name] = res = {}
            for key, func in (
                ("all", lambda n: n >= 0),
                ("early", lambda n: n < 48),
                ("later", lambda n: n >= 48),
            ):
                raw, res[key] = by_people(ids, base[ix], error[ix], prior[ix], func)
                if key == "all":
                    parts.append(raw)
    keep = sorted(set.intersection(*(set(d) for d in parts)))
    stats["eligible_people"] = len(keep)
    stats["excluded_people"] = counts["people"] - len(keep)
    if len(keep) >= 5:
        table = np.array([[p[person] for p in parts] for person in keep]).reshape(
            len(keep), 3, 2, len(RULES)
        )
        grouped = {name: table[:, :, :, i] for i, name in enumerate(RULES)}
        stats["methods"] = {
            name: {
                "joint": score.joint(v).mean(),
                "mae": v.mean(axis=(0, 1)),
                "by_horizon": v.mean(0),
            }
            for name, v in grouped.items()
        }
        stats["paired"] = {
            f"{a}-{b}": score.paired(grouped, a, b)
            for a, b in (
                ("linear", "fixed"),
                ("linear", "offset"),
                ("offset", "fixed"),
                ("linear", "hold"),
            )
        }
    return stats


def sources(directory, folder=None, *, keep_diary=False):
    traces = []

    def collect(person, start, signals, diary):
        traces.append(Session(person, start, signals, diary if keep_diary else None))

    external = folder is None
    w, counts = (data.external if external else data.brno)(
        directory, on_session=collect
    )
    if not (
        len(traces) == counts["sessions_used"] == counts["sessions"]
        and counts["people"] == (15 if external else 56)
    ):
        raise ValueError("unexpected source selection")
    if sha256(train.FIT.read_bytes()).hexdigest() != FROZEN:
        raise ValueError("unexpected common model")
    stamp = train.signature(w)
    models = {}
    hashes = []
    for i in [7] if external else range(7):
        path = train.FIT if external else folder / f"fit-{i}.json"
        raw = path.read_bytes()
        hashes.append(sha256(raw).hexdigest())
        entry = json.loads(raw)
        if entry["fold"] != i:
            raise ValueError("fold mismatch")
        if external:
            test = np.ones(len(w.people), dtype=bool)
        else:
            fit, _, test = model.split(w.people, i)
            if (
                stamp != entry["split_digest"]
                or int(fit.sum()) != entry["train"]["windows"]
                or len(np.unique(w.people[fit])) != entry["train"]["people"]
                or set(w.people[fit]) & set(w.people[test])
            ):
                raise ValueError("incorrect training membership")
        train.restore(entry)
        ensemble = [
            {k: np.asarray(v, dtype=float) for k, v in member.items()}
            for member in entry["net"]
        ]
        for pid in np.unique(w.people[test]):
            if pid in models:
                raise ValueError("multiple forecasts for same person")
            models[pid] = ensemble
    if {t.person for t in traces} != models.keys():
        raise ValueError("missing model")
    return traces, models, hashes


def evaluate(directory, folder=None):
    traces, models, hashes = sources(directory, folder)
    results = {"weights": hashes}
    for delayed in (False, True):
        paths = []
        counts = Counter(sessions=len(traces), people=len(models))
        for record in traces:
            path, flow = replay(record, models[record.person], delayed)
            counts.update(flow)
            if path is not None:
                paths.append(path)
        name = "delayed" if delayed else "immediate"
        results[name] = summarize(paths, counts)
        stats = results[name]
        print(
            "held-out" if folder else "transfer",
            name,
            counts["issued"],
            "forecasts",
            score.clean(stats["paired"]["linear-fixed"]["joint"]),
            flush=True,
        )
    return results


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("brno", type=Path)
    parser.add_argument("folds", type=Path)
    parser.add_argument("duke", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    result = {
        "protocol": PROTOCOL,
        "credit": CREDITS,
        "axis": list(SIGNALS),
        "minutes": [5 * h for h in data.ENDPOINTS],
        "brno": evaluate(args.brno, args.folds),
        "duke": evaluate(args.duke),
    }
    out = (
        json.dumps(score.clean(result), sort_keys=True, indent=2, allow_nan=False)
        + "\n"
    )
    if args.check:
        if OUTPUT.read_text(encoding="utf8") != out:
            raise SystemExit("local calibration summaries differ")
    else:
        OUTPUT.write_text(out, encoding="utf8")


if __name__ == "__main__":
    main()
