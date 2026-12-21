"""Apply matched chronological personal learners to three sources.

The sources have been examined previously. See PERSONAL_PROTOCOL.md.
Run in the same environment with the verified fits. The sole exported
artifact contains aggregate errors, support and consistency checks.
"""

from __future__ import annotations

import argparse
import json
from itertools import combinations
from pathlib import Path

import numpy as np

if __package__:
    from . import glucdict_study as gd
    from . import personal_update as update
else:
    import glucdict_study as gd
    import personal_update as update

s, st, rec = gd.s, gd.st, gd.rec
r = rec.r
OUTPUT = s.HERE / "personal_results.json"
PRIMARY = "summary_linear_minus_window_linear"
TASKS = ("ordinary", "first_day", "overlap")
SITES = ("brno", "duke", "local", "utc")


def predict(training, sessions, original, fits, fixed, external):
    index = s.locations(sessions, False)
    paths = {key: np.full((len(index), s.STEP, 2), np.nan) for key in update.BASES}
    visit = np.zeros(len(index), int)
    linear = np.full_like(paths["fixed"], np.nan)
    for k, group in st.folds(sessions, external):
        use = np.ones(len(index), bool) if external else index.people % 7 == k
        local = s.locations(group, False)
        np.testing.assert_array_equal(local.people, index.people[use])
        np.testing.assert_array_equal(local.step, index.step[use])
        visit[use] += 1
        earlier = r.previous.baseline(
            group, local, fixed, k, endpoints=np.arange(s.STEP)
        )
        paths["fixed"][use] = earlier["fixed"]
        linear[use] = earlier["linear"]
        observed = st.h.window(group, local)
        for key in ("window", "summary", "stream"):
            weights = (
                st.train.restore(training, fits, key, k)
                if key == "summary"
                else st.t.restore(training, original, key, k)
            )
            enc = st.q.encoder(group, local, key, weights)
            paths[key][use] = enc.branch(group, local, observed).mean(0)
    if not (visit == 1).all() or not np.isfinite(linear).all():
        raise ValueError("Missing or repeated forecast")
    out, counts, checks = update.corrections(sessions, index, paths)
    np.testing.assert_array_equal(out["fixed_linear"], linear)
    checks["fixed_linear_values"] = linear.size
    return index, out, counts, checks


def pairs():
    for method in update.RULES:
        for first, second in combinations(update.BASES[::-1], 2):
            yield update.name(first, method), update.name(second, method)
    for key in update.BASES:
        for first, second in combinations(update.RULES[::-1], 2):
            yield update.name(key, first), update.name(key, second)


def summarize(units, y, methods, select, count):
    if (
        y.shape[1:] not in ((2, 2), (3, 2))
        or len(y) != len(units)
        or set(methods)
        != {update.name(k, m) for k in update.BASES for m in update.RULES}
        or any(z.shape != y.shape or not np.isfinite(z).all() for z in methods.values())
        or select.shape != (len(y),)
        or select.dtype != np.dtype(bool)
        or np.isinf(y).any()
        or count.shape != y.shape
        or count.dtype.kind not in "iu"
        or (count < 0).any()
    ):
        raise ValueError("Invalid targets, selection or forecasts")
    if y.shape[1] == 3:
        row, mae = st.score.person_errors(units, y, methods, select)
    else:
        errors = {k: np.abs(v - y) for k, v in methods.items()}
        row, mae = rec.score.person(units, select, np.isfinite(y), errors)
    row["issued_without_prior"] = (count[select] == 0).sum(0)
    if row["people"] < 5:
        return row
    row["mae"] = {
        k: {"scaled": (loss / s.d.SCALE).mean(), "horizons": loss.mean(0)}
        for k, loss in mae.items()
    }
    delta = {a + "_minus_" + b: mae[a] - mae[b] for a, b in pairs()}
    delta["contrast_change"] = delta[PRIMARY] - delta["summary_raw_minus_window_raw"]
    np.testing.assert_allclose(
        delta["contrast_change"],
        delta["summary_linear_minus_summary_raw"]
        - delta["window_linear_minus_window_raw"],
        rtol=0,
        atol=1e-11,
    )
    row["changes"] = {k: rec.score.contrast(v) for k, v in delta.items()}
    return row


def check(row, previous, aliases):
    for key in ("issued", "people", "people_issued", "used", "available"):
        np.testing.assert_array_equal(row[key], previous[key])
    for current, old in aliases.items():
        for field in ("horizons", "scaled"):
            np.testing.assert_allclose(
                row["mae"][current][field],
                previous["mae"][old][field],
                rtol=0,
                atol=2e-6,
            )


def analyze(sessions, index, methods, counts, checks):
    result = {"issues": len(index), "checks": checks}
    future = s.gather(sessions, index, 0, s.STEP).astype(float)
    ends = st.score.END
    after_day = index.step >= s.DAY
    for name, select in (("ordinary", after_day), ("first_day", ~after_day)):
        result[name] = summarize(
            index.people,
            future[:, ends],
            {k: v[:, ends] for k, v in methods.items()},
            select,
            counts[:, ends],
        )
    visits, idx, valid = r.visits(sessions)
    np.testing.assert_array_equal(idx.session, index.session)
    np.testing.assert_array_equal(idx.step, index.step)
    np.testing.assert_array_equal(future[valid][:, r.EARLIER], visits.targets)
    result["overlap"] = summarize(
        visits.anchor.people,
        visits.targets,
        {k: v[valid][:, r.EARLIER] for k, v in methods.items()},
        visits.groups()["complete"],
        counts[valid][:, r.EARLIER],
    )
    return result


def audit(key, recordings, results, priors):
    external_folder = key in gd.data.CLASSES
    if external_folder:
        results = gd.folder_labels(results)
        state = priors["glucdict"][key]["state"]
        recovery = priors["glucdict"][key]["recovery"]
        stamp = priors["glucdict"][key]["recording_hash"]
    else:
        state = priors["state"][key]
        recovery = priors["recovery"][key]
        stamp = state["recording_hash"]
        for name in ("ordinary", "first_day"):
            older = priors["stream"][key]["timing"][
                "primary" if name == "ordinary" else name
            ]
            # Only the full primary stratum published Fixed scores. Exact
            # chronological Fixed plus Linear paths are checked at every issue
            # in predict(), including the first day.
            aliases = {"stream_raw": "stream", "window_raw": "window"}
            if name == "ordinary":
                aliases.update(fixed_raw="fixed", fixed_linear="linear")
            check(results[name], older, aliases)
    if stamp != s.stamp(recordings):
        raise ValueError("Different recording source")

    def counts(x):
        if not external_folder:
            return x
        return {**x, "people": x["folders"], "people_issued": x["folders_issued"]}

    check(
        counts(results["ordinary"]),
        counts(state["ordinary"]),
        {k + "_raw": k for k in ("window", "summary", "stream")},
    )
    check(
        counts(results["overlap"]),
        counts(recovery["complete"]["none"]),
        {
            "fixed_raw": "fixed",
            "fixed_linear": "linear",
            "window_raw": "archive",
            "stream_raw": "prior_stream",
        },
    )
    return results


def run(brno, duke, glucdict, original, fits, original_folds):
    training, _ = s.load(brno)
    st.verify_training(training, original, fits)
    groups, _, _ = gd.data.release(glucdict)
    previous = {
        "stream": st.PREVIOUS,
        "state": st.TARGET,
        "recovery": rec.OUTPUT,
        "glucdict": gd.OUTPUT,
    }
    priors = {k: json.loads(p.read_bytes()) for k, p in previous.items()}
    out = {
        "plan": update.PLAN,
        "primary": PRIMARY,
        "seed": st.score.SEED,
        "reference_sha256": {k: s.digest(p) for k, p in previous.items()},
        "signals": list(st.score.SIGNALS),
        "ordinary_minutes": [30, 60, 120],
        "overlap_minutes_from_anchor": [90, 120],
    }
    for key in SITES:
        if key == "brno":
            sessions = training
        elif key == "duke":
            sessions = s.load(duke, True)[0]
        else:
            sessions = groups[key]
        pred = predict(
            training, sessions, original, fits, original_folds, key != "brno"
        )
        result = analyze(sessions, *pred)
        out[key] = audit(key, sessions, result, priors)
        print(
            key,
            result["checks"],
            result["ordinary"]["changes"][PRIMARY]["scaled"],
            flush=True,
        )
        del pred
    return s.replay.score.clean(out)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    for key in ("brno", "duke", "glucdict", "original", "fits", "original_folds"):
        p.add_argument(key, type=Path)
    mode = p.add_mutually_exclusive_group()
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    a = p.parse_args()
    result = run(a.brno, a.duke, a.glucdict, a.original, a.fits, a.original_folds)
    raw = json.dumps(result, indent=2, allow_nan=False) + "\n"
    if a.write:
        OUTPUT.write_text(raw)
    if a.check and OUTPUT.read_text() != raw:
        raise ValueError("Personal corrections changed")


if __name__ == "__main__":
    main()
