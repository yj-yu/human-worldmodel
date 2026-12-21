"""Transfer frozen Brno predictors to two clock conventions on Glucdict.

See GLUCDICT_PROTOCOL.md. Only aggregate scores are exportable. Unit of
analysis is a recording folder. Do not infer participant identities.
"""

from __future__ import annotations

import argparse
import json
from itertools import combinations
from pathlib import Path

import numpy as np

if __package__:
    from . import glucdict_data as data
    from . import recovery_study as rec
    from . import state_study as st
else:
    import glucdict_data as data
    import recovery_study as rec
    import state_study as st

r, s, src = rec.r, st.s, data.src
OUTPUT = s.HERE / "glucdict_results.json"
CHECK = {
    "local": "470b9009ef0064d00ee843c70dd52071ad5ea187c3c0dbfa5f708925b618e1b9",
    "utc": "102ab23331f6e986d62f9a13b8342a5504d17f392be7b4fedeb6eedc6436f07b",
}
PRIMARY = "archive_minus_restart"
ADDITIONAL = ("stream_minus_archive", "stream_minus_restart", "stream_minus_linear")


def folder_labels(record):
    """Make the unit explicit on fields returned by shared scoring code."""
    rename = {"people": "folders", "people_issued": "folders_issued"}
    if not isinstance(record, dict):
        return record
    return {rename.get(k, k): folder_labels(v) for k, v in record.items()}


def effects(totals, sizes):
    """Average usable cells within a folder, then give folders equal weight."""
    keep = (sizes > 0).all((1, 2))
    if keep.sum() < 5:
        raise ValueError("Fewer than five complete folders")
    diff = totals[keep] / sizes[keep]
    return np.array(
        [
            (diff / s.d.SCALE).mean(),
            diff[:, :, 0].mean(),
            diff[:, :, 1].mean(),
        ]
    )


def sensitivity(ids, truth, estimate, control, ref):
    """Check an unknown mapping from 13 folders to 12 reported participants.

    Recompute contrasts via direct sums over eligible observation cells.
    Merge any two folders before taking cell means. This is only a
    sensitivity calculation. Nothing is learned about linking records.
    """
    keys = np.unique(ids)
    if (
        truth.shape != (len(ids), 2, 2)
        or truth.shape != estimate.shape
        or truth.shape != control.shape
        or np.isinf(truth).any()
        or not np.isfinite(estimate).all()
        or not np.isfinite(control).all()
    ):
        raise ValueError("Invalid contrast")
    delta = np.abs(estimate - truth) - np.abs(control - truth)
    totals = np.stack([np.nansum(delta[ids == i], axis=0) for i in keys])
    sizes = np.stack([np.isfinite(truth[ids == i]).sum(0) for i in keys])
    keep = np.flatnonzero((sizes > 0).all((1, 2)))
    if len(keep) < 6:
        return {"omitted": "Fewer than five folders after exclusion"}
    same = effects(totals, sizes)
    omit = []
    pool = []
    for i in keep:
        mask = np.arange(len(keys)) != i
        omit.append(effects(totals[mask], sizes[mask]))
    for i, j in combinations(range(len(keys)), 2):
        pair = totals.copy()
        n = sizes.copy()
        pair[i] += pair[j]
        n[i] += n[j]
        n[j] = 0
        pool.append(effects(pair, n))

    def span(x):
        return {
            "range": [x.min(), x.max()],
            "negative": int((x < 0).sum()),
            "positive": int((x > 0).sum()),
        }

    report = {"omissions": len(omit), "merges": len(pool)}
    for k, name in enumerate(("scaled", "glucose", "pulse")):
        dropped = span(np.asarray(omit)[:, k])
        np.testing.assert_allclose(same[k], ref[name]["change"], atol=1e-10, rtol=0)
        np.testing.assert_allclose(
            dropped["range"], ref[name]["omission"], atol=1e-10, rtol=0
        )
        report[name] = {"omit": dropped, "merge": span(np.asarray(pool)[:, k])}
    return report


def recovery(training, cohort, original):
    v, idx, ok = r.visits(cohort)
    weights = {
        key: st.t.restore(training, original, key, 7) for key in (s.WINDOW, s.STREAM)
    }
    paths, checks = r.branches(cohort, v, weights)
    other = r.controls(cohort, idx, ok, None, 7)
    np.testing.assert_array_equal(other["hold"], paths["none"]["last_anchor"])
    for method in paths.values():
        method.update({key: other[key] for key in ("fixed", "linear")})
    independent = rec.review.compare(cohort, v, weights, paths)
    out = rec.analyze(v, paths, checks, independent)
    mask = v.groups()["complete"]
    ids = v.current.people[mask]
    if len(np.unique(ids)) != 13:
        raise ValueError("Not all folders represented")
    out["sensitivity"] = {}
    for name in (PRIMARY, *ADDITIONAL):
        new, old = name.split("_minus_")
        out["sensitivity"][name] = sensitivity(
            ids,
            v.targets[mask],
            paths["none"][new][mask],
            paths["none"][old][mask],
            out["complete"]["none"]["changes"][name],
        )
    return out


def state_controls(training, cohort, original, fits):
    idx, support, values, checks = st.predictions(
        training, cohort, original, fits, True
    )
    y = s.gather(cohort, idx, 0, s.STEP)[:, st.score.END].astype(float)
    ids = idx.people[support]

    def restored(key):
        return st.summarize(ids, y[support], values[key])

    return {
        "checks": {
            "issues": len(idx),
            "scalars_per_control": len(idx) * 10,
            "max_absolute_error_x1e12": {
                k: round(x * 1e12, 4) for k, x in checks.items()
            },
        },
        "ordinary": st.summarize(
            idx.people, y, values["ordinary"], use=idx.step >= s.DAY
        ),
        "restore": {str(n): restored(n) for n in st.f.RESTORE},
        "seeds": {key: restored(key) for key in st.SEEDS},
    }


def run(glucdict, brno, original, fits):
    training, _ = s.load(brno)
    st.verify_training(training, original, fits)
    groups, counts, raw = data.release(glucdict)
    out = {
        "plan": src.PLAN,
        "source": "10.6084/m9.figshare.25939312.v1",
        "unit": "recording folder",
        "source_sha256": {"packed_entries": src.PACKED, "extracted_rows": src.READINGS},
        "raw": raw,
        "fits_sha256": {
            "original": s.digest(s.MANIFEST),
            "summaries": s.digest(st.h.MANIFEST),
            "fixed": s.digest(s.base.FIT),
        },
        "seed": st.score.SEED,
        "signals": list(st.score.SIGNALS),
        "recovery_minutes": [30, 60],
        "state_minutes": [30, 60, 120],
        "primary": PRIMARY,
    }
    for clock in data.CLASSES:
        cohort = groups[clock]
        if s.stamp(cohort) != CHECK[clock]:
            raise ValueError("Clock or recording changed")
        report = recovery(training, cohort, original)
        aux = state_controls(training, cohort, original, fits)
        out[clock] = {
            "recording_hash": CHECK[clock],
            "counts": counts[clock],
            "recovery": report,
            "state": aux,
        }
        print(
            clock, report["complete"]["none"]["changes"][PRIMARY]["scaled"], flush=True
        )
    return s.replay.score.clean(folder_labels(out))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ("glucdict", "brno", "original", "fits"):
        parser.add_argument(key, type=Path)
    flags = parser.add_mutually_exclusive_group()
    flags.add_argument("--check", action="store_true")
    flags.add_argument("--write", action="store_true")
    args = parser.parse_args()
    row = run(args.glucdict, args.brno, args.original, args.fits)
    raw = json.dumps(row, indent=2, allow_nan=False) + "\n"
    if args.check and OUTPUT.read_text() != raw:
        raise ValueError("Glucdict aggregate evidence changed")
    if args.write:
        OUTPUT.write_text(raw)


if __name__ == "__main__":
    main()
