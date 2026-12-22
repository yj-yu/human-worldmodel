"""Long guided walks with and without control updates.

RHYTHM_DRIFT_PROTOCOL.md. No model sees the belt in the held-out session.
Only the current and past cue may be used when a prediction is issued.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np

if __package__:
    from . import rhythm_clock as clock
else:
    import rhythm_clock as clock


fit = clock.fit
data = clock.data
study = clock.phase.study
PROTOCOL = "db7408d7165a18f819d12e0fa4b164e74454c3db"
OUT = Path(__file__).with_name("rhythm_drift_results.json")
ORIGINS = np.arange(120, 217, 24)
ENDS = np.arange(0, 24.5, 0.5)
UPDATES = np.arange(0, 24, 2)
NAMES = ("current", "trailing", "fitted", "fresh", "rate", "arbitrary")
PAIRS = (
    ("fresh", "current"),
    ("fresh", "rate"),
    ("rate", "current"),
    ("fitted", "current"),
    ("fitted", "trailing"),
    ("current", "arbitrary"),
)


@dataclass(frozen=True)
class Series:
    person: np.ndarray
    ratio: np.ndarray
    bout: np.ndarray
    issue: np.ndarray
    eligible: np.ndarray
    prior: np.ndarray
    free: np.ndarray
    next_hz: np.ndarray
    rate: np.ndarray
    cue: np.ndarray
    values: np.ndarray


def average(log, first, last):
    hz, active, on, coast, _, mute = log[first + 1 : last + 1].T
    good = (
        (active == 1)
        & (on == 1)
        & (coast == 0)
        & (mute == 0)
        & np.isfinite(hz)
        & (hz > 0)
    )
    if len(hz) != last - first or good.sum() < 0.9 * (last - first):
        return np.nan
    return hz[good].mean()


def walk(log, belt, who, r, bout, free):
    # The five sequences share endpoint times but not direction increments.
    # Use one reconstruction per distinct endpoint and index it at issue.
    grid = np.arange(1200, 2401, 5)
    if len(log) <= grid[-1] * 10 or len(belt) <= grid[-1]:
        raise ValueError("Expected records through second 240")
    rates, cues, ok = data.cue_state(log, r, grid)
    indices = (ORIGINS[:, None] - 120) * 2 + np.arange(len(ENDS))
    hz = rates[indices]
    cue = cues[indices, 0] + 1j * cues[indices, 1]
    prior = np.array([average(log, 100 * (s - 30), 100 * s) for s in ORIGINS])
    ahead = np.array([average(log, 100 * s, 100 * (s + 24)) for s in ORIGINS])
    baseline = belt[10 * ORIGINS[:, None] + np.arange(-299, 1)]
    # This normalization is used in scoring only.
    sd = baseline.std(axis=1, keepdims=True)
    obs = belt[grid[indices]]
    values = (obs - baseline.mean(axis=1, keepdims=True)) / np.where(sd > 0, sd, 1.0)
    use = (
        ok[indices].all(axis=1)
        & (sd[:, 0] > 0)
        & np.isfinite(values).all(axis=1)
        & np.isfinite(prior + ahead + free)
    )
    if use.sum() < 3:
        use[:] = False
    n = len(ORIGINS)
    return Series(
        np.full(n, who),
        np.full(n, r),
        np.full(n, bout),
        ORIGINS,
        use,
        prior,
        np.full(n, free),
        ahead,
        hz,
        cue,
        values,
    )


def load(folder, short=None):
    # Reuse the independently verified file pairs and 0.5–4 s training data.
    if short is None:
        short = data.load(folder)
    rows = data.source.read_rows(folder / "trials.csv")
    free = {
        r["subject_id"]: data.source.steps(folder / r["locomotion_file"])[0] / 60
        for r in rows
        if r["role"] == "free_breathing"
    }
    blocks = []
    for i, row in enumerate(r for r in rows if r["role"] == "guided"):
        who = row["subject_id"]
        subject = sorted(free).index(who)
        ratio = float(row["strides_per_breath"])
        assert np.all(short.subject[short.bout == i] == subject) and np.all(
            short.ratio[short.bout == i] == ratio
        )
        log = data.read(folder / row["locomotion_file"], (2, 3, 4, 5, 6, 7), 100)
        belt = data.bins(
            data.read(
                data.archive.included(folder, row["respiration_file"], True), (1,), 400
            )[:, 0]
        )
        blocks.append(walk(log, belt, subject, ratio, i, free[who]))
    d = Series(
        *(
            np.concatenate([getattr(block, k) for block in blocks])
            for k in Series.__dataclass_fields__
        )
    )
    return short, d


def rates(d):
    current = d.rate[:, 0] * 2 * d.ratio
    return {"current": current, "trailing": d.prior, "free": d.free}


def design(d):
    x = rates(d)
    a, b, c = x["current"], x["trailing"], x["free"]
    return np.column_stack(
        [
            np.ones(len(d.issue)),
            np.log(a / b) / 0.04,
            np.log(c / b) / 0.04,
            np.log(b / 1.7) / 0.1,
            np.log(d.ratio / 2.5) / 0.5,
            (d.issue - 168) / 48,
        ]
    )


def weights(person, bout):
    _, first, at, number = np.unique(
        bout, return_counts=True, return_index=True, return_inverse=True
    )
    _, bag, n = np.unique(person[first], return_counts=True, return_inverse=True)
    return 1 / (number[at] * n[bag[at]])


def learn(d, train):
    take = d.eligible & train
    w = weights(d.person[take], d.bout[take])
    x = design(d)[take]
    y = np.log(d.next_hz[take] / d.prior[take])
    ridge = np.diag([0, 0.25, 0.25, 0.25, 0.25, 0.25])
    beta = np.linalg.solve(x.T @ (x * w[:, None]) + ridge, x.T @ (y * w))
    alt = np.linalg.lstsq(
        np.vstack([x * np.sqrt(w[:, None]), np.sqrt(ridge)]),
        np.r_[np.sqrt(w) * y, np.zeros(6)],
        rcond=None,
    )[0]
    np.testing.assert_allclose(beta, alt, rtol=0, atol=1e-12)
    return beta


def signal(frequency, coefficients):
    a, b, u, v = coefficients
    return (a - 1j * b) + (u - 1j * v) * ((frequency - 0.35) / 0.20)


def project(cue, f, coefficients, times):
    """First and last change always use the same issue and frequency."""
    endpoint = cue[..., None] * np.exp((-2j * np.pi * f[..., None]) * times)
    trace = (endpoint * signal(f, coefficients)[..., None]).real
    n = len(cue)
    return (
        endpoint[..., 1:].reshape(n, -1),
        trace[..., 1:].reshape(n, -1),
        np.diff(trace, axis=-1).reshape(n, -1),
    )


def simulate(d, take, model, beta):
    c0 = d.cue[take, 0]
    r = d.ratio[take]
    fitted = d.prior[take] * np.exp(design(d)[take] @ beta)
    coefficients = model.coefficients
    paths = {}
    f0 = d.rate[take, 0]
    gain = signal(f0, coefficients)
    for name, phase, rate in (
        ("current", c0, f0),
        ("trailing", c0, d.prior[take] / (2 * r)),
        ("fitted", c0, fitted / (2 * r)),
        ("arbitrary", -gain.conjugate() / abs(gain), f0),
    ):
        paths[name] = project(phase, rate, coefficients, ENDS)
    f = d.rate[take, ::4][:, : len(UPDATES)]
    observed = d.cue[take, ::4][:, : len(UPDATES)]
    phase = c0[:, None] * np.exp(
        -4j * np.pi * np.cumsum(np.column_stack([np.zeros(len(c0)), f[:, :-1]]), axis=1)
    )
    paths["fresh"] = project(observed, f, coefficients, ENDS[:5])
    paths["rate"] = project(phase, f, coefficients, ENDS[:5])
    return fitted, paths


def forecast(short, d):
    x = fit.input_state(short.history)
    estimates = {
        k: [
            np.full((len(d.issue), 48), np.nan, dtype=dt)
            for dt in (complex, float, float)
        ]
        for k in NAMES
    }
    fitted = np.full(len(d.issue), np.nan)
    visits = np.zeros_like(d.person)
    for person in np.unique(d.person):
        for r in np.unique(d.ratio):
            test = (d.person == person) & (d.ratio == r) & d.eligible
            if not test.any():
                continue
            train = (short.subject != person) & (short.ratio != r)
            model = fit.learn(short, x, train, "driven", verify=True)
            beta = learn(d, (d.person != person) & (d.ratio != r))
            fitted[test], output = simulate(d, test, model, beta)
            visits[test] += 1
            for name, paths in output.items():
                for column, values in zip(estimates[name], paths, strict=True):
                    column[test] = values
    np.testing.assert_array_equal(visits, d.eligible)
    return estimates, fitted


def summary(person, bout, items, pairs, agreement=False):
    w = weights(person, bout)
    labels = np.unique(person)
    if len(labels) < 10:
        raise ValueError("Too few people")
    estimates = {}
    for k, values in items.items():
        if not np.isfinite(values).all():
            raise ValueError("Missing estimate")
        estimates[k] = np.array([w[person == i] @ values[person == i] for i in labels])
    output = {k: arr.mean() for k, arr in estimates.items()}
    changes = {}
    for a, b in pairs:
        diff = estimates[a] - estimates[b]
        report = study.contrast(diff)
        if agreement:
            report["improved"] = int((diff > 0).sum())
        changes[a + "-" + b] = report
    return {"means": output, "changes": changes}


def score(d, out, fitted, include):
    use = d.eligible & include
    x = {**rates(d), "fitted": fitted}
    person = d.person[use]
    bout = d.bout[use]
    step = summary(
        person,
        bout,
        {k: 60 * abs(a[use] - d.next_hz[use]) for k, a in x.items()},
        (
            ("fitted", "current"),
            ("fitted", "trailing"),
            ("fitted", "free"),
            ("trailing", "current"),
        ),
    )
    change = np.diff(d.values[use], axis=1)
    level = d.values[use, 1:]
    reference = d.cue[use, 1:]
    error = {"zero": np.abs(level)}
    phase = {}
    agree = {"chance": np.full_like(level, 0.5), "rising": clock.agreement(change, 1.0)}
    for name, (cue, y, dy) in out.items():
        phase[name] = np.abs(np.angle(cue[use] * np.conj(reference))) / (2 * np.pi)
        error[name] = abs(y[use] - level)
        agree[name] = clock.agreement(change, dy[use])
    blocks = {}
    for k in range(7):
        label = f"{4 * k}-{4 * k + 4}" if k < 6 else "0-24"
        take = slice(8 * k, 8 * k + 8) if k < 6 else slice(None)
        info = {}
        for tag, values in (("direction", agree), ("cue_error", phase), ("mae", error)):
            info[tag] = summary(
                person,
                bout,
                {key: arr[:, take].mean(axis=1) for key, arr in values.items()},
                PAIRS,
                tag == "direction",
            )
        blocks[label] = info
    return {
        "eligible": int(use.sum()),
        "possible": int(include.sum()),
        "people": len(np.unique(person)),
        "bouts": len(np.unique(bout)),
        "comparisons": int(change.size),
        "ties": int((change == 0).sum()),
        "cadence_mae": step,
        "blocks": blocks,
    }


def report(path):
    short, d = load(path)
    out, fitted = forecast(short, d)
    edge = np.isin(d.ratio, [1.5, 4])
    subsets = {"all": np.ones_like(edge, bool), "interior": ~edge, "extremes": edge}
    return study.rounded(
        {
            "protocol": PROTOCOL,
            "source": data.source.EXPECTED,
            "belt": data.EXPECTED_BELT,
            "credit": "Molina Arias et al., AGH v1, doi:10.58032/AGH/D5WLM0, CC BY 4.0. Derived forecasts over 24 seconds.",
            "units": {
                "cue_error": "turns",
                "mae": "prior belt SD",
                "direction": "fraction",
                "cadence_mae": "steps/min",
            },
            **{k: score(d, out, fitted, mask) for k, mask in subsets.items()},
        }
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    result = report(args.folder)
    raw = (
        json.dumps(
            result, ensure_ascii=False, sort_keys=True, indent=2, allow_nan=False
        )
        + "\n"
    )
    if args.check:
        if OUT.read_text() != raw:
            raise ValueError("Inconsistent 24-second forecasts")
    else:
        OUT.write_text(raw)
    print(
        "Fresh minus Current",
        result["all"]["blocks"]["20-24"]["direction"]["changes"]["fresh-current"],
    )
