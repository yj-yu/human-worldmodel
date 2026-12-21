"""Cross-check the timing study with the installable NumPy transition.

This code shares the source reader and fit files. It reselects starts, directly
apportions each food bin over its three delivery bins, replays sensor updates,
rebuilds predictions and intervals and reestimates participant contrasts.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import fields
from pathlib import Path

import numpy as np

from human_worldmodel.learning.observer import Memory, Observer

if __package__:
    from . import arrival_study as study
else:
    import arrival_study as study

f = study.f
MINUTES = (15, 30, 60, 120)


def check(ok, reason):
    if not ok:
        raise ValueError(reason)


def eligible(session, foods, delay):
    present = np.isfinite(session.series)
    stamps = np.arange(24, len(present) + 1)
    seen = np.stack(
        [np.convolve(p.astype(int), np.ones(24), "valid") for p in present.T]
    )
    enough = (seen.min(0) >= 18) & present[23:].all(1)
    if not delay:
        return stamps[enough & ((stamps + session.start) % 6 == 0)]
    meals = foods.dose
    accept = (meals[:, 0] >= 10) & (meals <= [150, 60, 75]).all(1) & (foods.t >= 24)
    return np.intersect1d(stamps[enough], foods.t[accept] + delay)


def stack(states):
    return Memory(
        *(np.stack([getattr(z, x.name) for z in states]) for x in fields(Memory))
    )


def take(archive, idx, k):
    row = idx.session
    pos = idx.step - k
    part = [
        getattr(archive, x.name)[pos, row] for x in fields(Memory) if x.name != "hidden"
    ]
    return Memory(
        *part, archive.hidden.transpose(0, 2, 1, 3)[pos, row].transpose(1, 0, 2)
    )


def pad(sessions):
    n = len(sessions)
    length = max(len(z.series) for z in sessions) + 24
    clock = 5 * np.asarray([z.start for z in sessions])
    obs = np.full((n, length, 2), np.nan)
    source = np.zeros((n, length, 16))
    for j, z in enumerate(sessions):
        obs[j, : len(z.series)] = z.series
        source[j, : len(z.series)] = z.diary
    grams = source[:, :, 3:6] * [50.0, 20.0, 25.0]
    availability = source[:, :, [13, 14]]
    return clock, obs, grams, source[:, :, 6:12], availability


class Recording:
    def __init__(self, nets, sessions):
        self.model = nets
        self.clock, self.pairs, self.grams, self.activity, self.known = pad(sessions)
        past = Memory.blank(len(sessions))
        states = [past]
        for k in range(self.grams.shape[1] - 24):
            past, _ = self.model.advance(
                past,
                self.clock + 5 * k,
                grams=self.grams[:, max(k - 2, 0) : k + 1].sum(1) / 3,
                activity=self.activity[:, k],
                known=self.known[:, k],
                observed=self.pairs[:, k],
            )
            states.append(past)
        self.archive = stack(states)

    def predict(self, idx, d, arm):
        """Direct summation over retained start bins. No training features."""
        state = take(self.archive, idx, d)
        row = idx.session
        start = idx.step - d
        offsets = np.arange(-2, d + 24)
        cols = start[:, None] + offsets
        values = self.grams[row[:, None], cols].copy()
        activities = self.activity[row[:, None], cols].copy()
        flags = self.known[row[:, None], cols].copy()
        if arm != "full":
            values[:, d + 2 :] = 0
            activities[:, d + 2 :] = 0
            flags[:, d + 2 :] = 0
        if arm in ("omit", "now"):
            if arm == "now":
                values[:, d + 2] = values[:, 2]
            values[:, 2] = 0
        point, radius = [], []
        for b in range(d + 24):
            state, dist = self.model.advance(
                state,
                self.clock[row] + 5 * (start + b),
                grams=values[:, b : b + 3].sum(1) / 3,
                activity=activities[:, b + 2],
                known=flags[:, b + 2],
                observed=self.pairs[row, start + b] if b < d else None,
            )
            if (b + 1 - d) * 5 in MINUTES:
                point.append(dist.mean)
                radius.append(dist.radius)
        return np.stack(point, 1), np.stack(radius, 1)


def aggregate(rows):
    """Recompute the two primary people-weighted contrasts and intervals."""
    records = []
    for ids, answer, y in rows:
        for who in np.unique(ids):
            choices = (ids == who) & np.isfinite(y)
            if not choices.any():
                continue
            err = [
                np.abs(answer[key][choices] - y[choices]).mean()
                for key in ("replay", "omit", "now")
            ]
            records.append((int(who), err))
    people, vectors = zip(*sorted(records), strict=True)
    check(len(people) == len(set(people)), "Participant repeated across folds")
    return np.array(vectors)


def confirm(sessions, foods, root, old, external):
    totals = {"point": 0, "radius": 0, "max_point": 0.0, "max_radius": 0.0}
    recordings = {}
    rows = []

    def audit(k, lag, test, ix, answer):
        if k not in recordings:
            recordings.clear()
            params = f.weights(root, old, k)[0]
            model = Observer.public() if external else Observer(params)
            recordings[k] = Recording(model, [sessions[i] for i in test])
        rec = recordings[k]
        for j, r in enumerate(test):
            check(
                np.array_equal(
                    ix.step[ix.session == j], eligible(sessions[r], foods[r], lag)
                ),
                "Issue mismatch",
            )
        y = rec.pairs[ix.session[:, None], ix.step[:, None] + np.array([2, 5, 11, 23])]
        check(np.array_equal(answer["target"], y, equal_nan=True), "Target mismatch")
        check(
            np.array_equal(answer["hold"][:, 0], rec.pairs[ix.session, ix.step - 1]),
            "Persistence mismatch",
        )
        outputs = {}
        for arm in ("replay", "full") if not lag else ("replay", "omit", "now"):
            values, radii = rec.predict(ix, lag, arm)
            outputs[arm] = values[:, 1, 0]
            for name, calc, field in (
                ("point", values, arm),
                ("radius", radii, arm + "_radius"),
            ):
                largest = float(np.max(np.abs(calc - answer[field])))
                check(largest < 0.001, f"Investigate {field} disagreement at {largest}")
                totals[name] += calc.size
                totals["max_" + name] = max(largest, totals["max_" + name])
        if lag == 6:
            rows.append((ix.people, outputs, y[:, 1, 0]))

    report = study.evaluate(sessions, foods, root, old, external, audit=audit)
    raw = json.loads(study.OUTPUT.read_text())
    check(
        study.pack(report) == raw["duke" if external else "brno"],
        "Posted report changed",
    )
    primary = report["scores"]["30"]["glucose"]["30"]
    values = aggregate(rows)
    random = np.random.default_rng(93012 if external else 93011)
    indices = random.choice(len(values), size=(10000, len(values)))
    for i, alt in ((1, "omit"), (2, "now")):
        difference = values[:, 0] - values[:, i]
        stats = primary["paired"]["replay-" + alt]
        bounds = np.percentile(difference[indices].mean(axis=1), [2.5, 97.5])
        check(len(values) == primary["people"], "Participant count")
        check(np.max(np.abs(bounds - stats["interval"])) < 1e-4, "Interval mismatch")
        check(abs(difference.mean() - stats["mae_change"]) < 1e-4, "Estimate mismatch")
        check((difference < 0).sum() == stats["improved"], "Sign mismatch")
    return totals


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    for folder in ("brno", "duke", "new", "old"):
        p.add_argument(folder, type=Path)
    args = p.parse_args()
    for place in ("brno", "duke"):
        ext = place == "duke"
        z, g = f.load(getattr(args, place), ext)
        print(place, confirm(z, g, args.new, args.old, ext))
