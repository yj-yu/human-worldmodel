"""Independent prefixes for archived and updated paths at fixed sample issues."""

from __future__ import annotations

import numpy as np

if __package__:
    from . import recovery_forecast as r
    from . import stream_review
else:
    import recovery_forecast as r
    import stream_review

s = r.s


def series(session, end, case):
    prefix = session.series[:end].copy()
    if case in ("pulse", "glucose"):
        hidden = int(case == "glucose")
        prefix[end - 12 :, hidden] = np.nan
    else:
        minutes = {"none": 0, "last_5": 5, "last_15": 15, "last_30": 30, "all": 60}[
            case
        ]
        prefix[end - 12 : end - minutes // 5] = np.nan
    return prefix


def compare(sessions, v, weights, paths):
    group = v.groups()
    examples = []
    for name in ("complete", "natural"):
        support = np.flatnonzero(group[name])
        if len(support):
            subset = np.unique(support[[0, len(support) // 2, -1]])
            cases = r.CONDITIONS if name == "complete" else ("all",)
            examples.extend((int(i), key) for i in subset for key in cases)
    if not examples:
        raise ValueError("No independent check possible")
    report = {}
    for method, arm, tail in (
        ("stream", s.STREAM, None),
        ("restart", s.WINDOW, 24),
        ("continue", s.WINDOW, 36),
        ("archive", s.WINDOW, 24),
        ("prior_stream", s.STREAM, None),
    ):
        batch = []
        target = []
        issued = method in ("archive", "prior_stream")
        index = v.anchor if issued else v.current
        for i, case in examples:
            rec = sessions[index.session[i]]
            end = index.step[i]
            start = 0 if tail is None else end - tail
            seen = rec.series[:end] if issued else series(rec, end, case)
            batch.append(s.replay.Session(rec.person, rec.start + start, seen[start:]))
            target.append(paths[case][method][i])
        idx = s.Locations(
            np.arange(len(batch)),
            np.array([a.person for a in batch]),
            np.array([len(a.series) for a in batch]),
        )
        _, _, reference = stream_review.forward(batch, idx, True, weights[arm])
        truth = reference.mean(0)[:, [17, 23] if issued else [5, 11]]
        report[method] = {
            "scalars": truth.size,
            "max": r.check(truth, np.stack(target)),
        }
    return report
