"""Archive a forecast once. Compare a fresh window and continued state.

A is an eligible half-hour at least 23 h into a recording. T is one hour
later, even if ordinary issuance is no longer possible. Targets are fixed.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

if __package__:
    from . import stream_forward as f
    from . import stream_study as previous
else:
    import stream_forward as f
    import stream_study as previous

s = f.s
PLAN = "499d5cc03f553a344300aaf2493d1ecccf5fa0a2"
HOUR = 12
NOW = np.array([5, 11])
EARLIER = NOW + HOUR
CONDITIONS = ("none", "last_5", "last_15", "last_30", "all", "glucose", "pulse")
METHODS = (
    "stream",
    "restart",
    "archive",
    "continue",
    "prior_stream",
    "fixed",
    "linear",
    "last_anchor",
    "last",
)
TOL = 2e-4


@dataclass(frozen=True)
class Visits:
    anchor: s.Locations
    current: s.Locations
    recent: np.ndarray
    targets: np.ndarray

    def groups(self):
        good = np.isfinite(self.recent)
        complete = good[:, -HOUR:].all((1, 2))
        eligible = good[:, -1] & (good.sum(1) >= 18)
        g, p = eligible.T
        if np.any(complete & ~(p & g)):
            # A full final hour is compatible with 18 earlier pairs
            # per signal: at most six missing bins from the old window.
            raise ValueError("Inconsistent anchor window")
        return {
            "complete": complete,
            "natural": ~(g & p),
            "pulse_missing": g & ~p,
            "glucose_missing": p & ~g,
            "neither": ~p & ~g,
            "silent": ~good[:, -HOUR:].any((1, 2)),
        }


def visits(sessions):
    index = s.locations(sessions, False)
    end = index.step + HOUR
    lengths = np.asarray([len(ss.series) for ss in sessions])
    ok = (end >= s.DAY) & (end <= lengths[index.session])
    a = index.subset(ok)
    t = s.Locations(a.session, a.people, a.step + HOUR)
    recent = s.gather(sessions, t, -s.STEP, 0)
    if not np.isfinite(recent[:, -HOUR - 1]).all():
        raise ValueError("Last anchor pair missing")
    outcome = s.gather(sessions, t, 0, HOUR)[:, NOW].astype(float)
    return Visits(a, t, recent, outcome), index, ok


def reveal(recent, case):
    if case not in CONDITIONS:
        raise ValueError("Unknown reveal")
    if recent.ndim != 3 or recent.shape[1:] != (24, 2):
        raise ValueError("Expected two hours")
    y = recent.copy()
    if case in ("glucose", "pulse"):
        y[:, -HOUR:, 1 if case == "glucose" else 0] = np.nan
    else:
        n = {"none": 0, "last_5": 1, "last_15": 3, "last_30": 6, "all": 12}[case]
        y[:, HOUR : s.STEP - n] = np.nan
    return y


def last_pair(y):
    """Return last available level independently for each channel."""
    ok = np.isfinite(y)
    if not ok.any(1).all():
        raise ValueError("No visible measurement")
    time = y.shape[1] - 1 - ok[:, ::-1].argmax(1)
    a = np.take_along_axis(y, time[:, None, :], axis=1)
    return np.repeat(a.astype(float), 2, axis=1)


def endpoints(sessions, idx, nets, start):
    return f.predict(sessions, idx, nets, s.WINDOW, start, "H").mean(0)


def advance(sessions, v, nets, initial, y, *, archive=None):
    logs = s.gather(sessions, v.current, -HOUR, 0, diary=True)
    x, memory = s.inputs(logs, y[:, -HOUR:], initial.memory)
    states = f.feed(nets, x, "H", s.WINDOW, initial.hidden, keep=True)
    if archive is not None:
        # A missing hour should be exactly the first twelve forecast steps.
        levels = x[:, :, s.m.LEVELS]
        paths = []
        for net, state in zip(nets, states, strict=True):
            delta = (
                state @ net.read.weight.detach().numpy().T
                + net.read.bias.detach().numpy()
            )
            paths.append(s.d.CENTER + s.d.SCALE * (levels + delta))
        check(np.mean(paths, axis=0), archive[:, :HOUR])
    return endpoints(sessions, v.current, nets, f.Encoded(states[:, :, -1], memory))


def restart(sessions, v, nets, y):
    logs = s.gather(sessions, v.current, -s.STEP, 0, diary=True)
    x, memory = s.inputs(logs, y)
    hidden = f.feed(nets, x, "H", s.WINDOW)
    return endpoints(sessions, v.current, nets, f.Encoded(hidden, memory))


def check(a, b):
    if a.shape != b.shape or not np.isfinite(a).all() or not np.isfinite(b).all():
        raise ValueError("Invalid alignment")
    maximum = float(np.abs(a - b).max())
    if maximum > TOL:
        raise ValueError(f"Time mismatch {maximum}")
    return maximum


def branches(sessions, v, weights):
    """Returns full reissue results and checks. Estimates never receive targets."""
    nets = {key: f.models(weights[key], key) for key in (s.WINDOW, s.STREAM)}
    anchors = {
        key: f.normal(sessions, v.anchor, m, key, "H") for key, m in nets.items()
    }
    saved = {
        key: endpoints(sessions, v.anchor, m, anchors[key]) for key, m in nets.items()
    }
    w, r = s.WINDOW, s.STREAM
    results = {}
    checks = {}
    for case in CONDITIONS:
        y = reveal(v.recent, case)
        fresh = restart(sessions, v, nets[w], y)
        short = advance(
            sessions,
            v,
            nets[w],
            anchors[w],
            y,
            archive=saved[w] if case == "none" else None,
        )
        long = advance(
            sessions,
            v,
            nets[r],
            anchors[r],
            y,
            archive=saved[r] if case == "none" else None,
        )
        if case == "none":
            checks["archived_window"] = check(short[:, :HOUR], saved[w][:, HOUR:])
            checks["archived_stream"] = check(long[:, :HOUR], saved[r][:, HOUR:])
        elif case == "all":
            for key, path in ((w, fresh), (r, long)):
                known = f.normal(sessions, v.current, nets[key], key, "H")
                checks["rescan_" + key] = check(
                    path, endpoints(sessions, v.current, nets[key], known)
                )
        results[case] = {
            "stream": long[:, NOW],
            "restart": fresh[:, NOW],
            "archive": saved[w][:, EARLIER],
            "continue": short[:, NOW],
            "prior_stream": saved[r][:, EARLIER],
            "last_anchor": last_pair(v.recent[:, :HOUR]),
            "last": last_pair(y),
        }
    return results, checks


def controls(sessions, idx, ok, folder, k):
    base = previous.baseline(sessions, idx, folder, k, endpoints=EARLIER)
    return {name: path[ok] for name, path in base.items()}
