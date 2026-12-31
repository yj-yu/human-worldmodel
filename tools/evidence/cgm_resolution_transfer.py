"""Apply locked Brno fits to Hall S1 wall-clock issues and Duke meal issues."""

from __future__ import annotations

import argparse
import csv
import gzip
import io
import json
from collections import Counter, defaultdict
from datetime import datetime
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import cgm_resolution_data as data
    from . import cgm_resolution_model as m
    from . import cgm_resolution_score as score
    from . import sensor_sources
else:
    import cgm_resolution_data as data
    import cgm_resolution_model as m
    import cgm_resolution_score as score
    import sensor_sources

FIT = "f7902d3fc1bd95a665bfb25d56e715b4eb0d91af9e0218d5e3ef6e3b118f4b52"
DEV = "0762499fab3bbb2467b33ee282a423d520a001216cc5b87c5baa727ce40a7c6c"
URL = "https://journals.plos.org/plosbiology/article/file?type=supplementary&id=10.1371/journal.pbio.2005143.s010"
S1 = "47e837a8622dd5763106de943a7849e265ce9f9ab3d0ac1970b5d4166a85f484"
HEADER = ["DisplayTime", "GlucoseValue", "subjectId", "InternalTime"]


def frozen():
    raw = m.FIT.read_bytes()
    if sha256(raw).hexdigest() != FIT or sha256(m.DEV.read_bytes()).hexdigest() != DEV:
        raise ValueError("Unrecognized Brno fit or calibration")
    params = json.loads(raw)
    if not all(params[k] == v for k, v in m.SPEC.items()):
        raise ValueError("Different scoring protocol")
    if (
        params["previous"] != data.transfer.frozen()["pooled"]
        or params["legacy"] != data.transfer.FIT
        or params["source"] != sensor_sources.MANIFEST
    ):
        raise ValueError("Changed source or previous model")
    return params


def group(raw, counts):
    """Use only the de-identified grouping and display clock within S1."""
    records = defaultdict(lambda: defaultdict(list))
    with gzip.open(io.BytesIO(raw), "rt", encoding="utf-8", newline="") as f:
        rows = csv.DictReader(f, delimiter="\t")
        if rows.fieldnames != HEADER:
            raise ValueError("Unexpected S1 schema")
        for row in rows:
            counts["raw"] += 1
            try:
                value = float(row["GlucoseValue"])
                t = datetime.fromisoformat(row["DisplayTime"])
            except (TypeError, ValueError):
                counts["unusable"] += 1
                continue
            if not (20 <= value <= 600 and row["subjectId"]) or t.tzinfo is not None:
                counts["unusable"] += 1
                continue
            observations = records[row["subjectId"]][t]
            if observations:
                counts["repeated"] += 1
            observations.append(value)
    counts["available"] = len(records)
    for k in sorted(records):
        ordered = sorted(records[k].items())
        epoch = ordered[0][0].replace(hour=0, minute=0, second=0, microsecond=0)
        t = np.array([(v - epoch).total_seconds() / 60 for v, _ in ordered])
        y = np.array([a[0] if len(a) == 1 else np.median(a) for _, a in ordered])
        counts["timestamps"] += len(t)
        yield t, y


def days(t, y, origins):
    # History ends just before t−75. Every overlapping quarter hour has
    # one median independent of which issue includes it.
    left = origins - 1500
    bins = left[:, None] + np.arange(0, 1425, 15)
    start, ix = np.unique(bins, return_inverse=True)
    lo = np.searchsorted(t, start)
    hi = np.searchsorted(t, start + 15)
    med = np.array(
        [np.median(y[a:b]) if b > a else np.nan for a, b in zip(lo, hi, strict=True)]
    )
    coarse = med[ix.reshape(bins.shape)]
    edges = left[:, None] + np.arange(5, 1426, 5)
    fine = data.latest(t, y, edges, True)[0]
    return np.hstack((coarse, fine))


def stream(who, t, y, counts, block=512):
    start = np.ceil((t[0] + 1500) / 15)
    stop = np.floor((t[-1] - 15) / 15)
    origins = np.arange(start, stop + 1) * 15
    counts["candidates"] += len(origins)
    for j in range(0, len(origins), block):
        at = origins[j : j + block]
        history = days(t, y, at)
        a, b, c, d = m.counts(history).T
        x, truth, tight = data.issue(t, y, at)
        keep = np.ones(len(at), bool)
        for label, ok in (
            ("missing_quarters", a >= 76),
            ("few_quarter_windows", b >= 32),
            ("missing_five", c >= m.MIN_SLOTS),
            ("few_five_windows", d >= m.MIN_WINDOWS),
            ("missing_input", np.isfinite(x).all(1)),
            ("missing_target", np.isfinite(truth)),
        ):
            counts[label] += int((keep & ~ok).sum())
            keep &= ok
        n = int(keep.sum())
        if not n:
            continue
        counts["issues"] += n
        counts["tight_issues"] += int(tight[keep].sum())
        yield data.Panel(
            np.full(n, who),
            at[keep].astype(int),
            at[keep],
            tight[keep],
            m.Inputs(history[keep], np.arange(n), x[keep]),
            truth[keep],
        )


def evaluate(panel, params):
    return score.evaluate(panel, params["previous"], params["shared"], params["factor"])


def stanford(path, params, download=False):
    raw = sensor_sources.verified(path.parent, path.name, S1, URL, download)
    counts = Counter()
    blocks = []
    for i, (t, y) in enumerate(group(raw, counts)):
        for panel in stream(i, t, y, counts):
            blocks.append(evaluate(panel, params))
    if (counts["raw"], counts["available"]) != (105426, 57) or not blocks:
        raise ValueError("Unexpected S1 observations")
    report = score.Scores.combine(blocks)
    counts["people"] = report.people
    return {"source": S1, "flow": dict(counts), **report.tables(False)}


def run(hall, duke, download=False):
    params = frozen()
    test = stanford(hall, params, download)
    _, panel, flow = data.duke(duke, download)
    return {
        **m.SPEC,
        "fit": FIT,
        "internal": DEV,
        "stanford": test,
        "duke": {
            "source": data.transfer.records.study.duke.SUMS,
            "flow": flow,
            **evaluate(panel, params).tables(True),
        },
    }


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("hall", type=Path, help="Hall S1 gzip file outside this checkout")
    cli.add_argument("duke", type=Path)
    cli.add_argument("--check", action="store_true")
    cli.add_argument("--download", action="store_true")
    args = cli.parse_args()
    results = run(args.hall, args.duke, args.download)
    score.common.dump(m.EXT, results, args.check)
    for site in ("stanford", "duke"):
        print(site, results[site]["flow"])
        print(
            {
                k: round(float(z["mae"]), 3)
                for k, z in results[site]["all"]["methods"].items()
            }
        )
