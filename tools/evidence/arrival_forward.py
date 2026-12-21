"""Branch from the same saved state and score later, never in the transition."""

from __future__ import annotations

import json
from collections import Counter
from dataclasses import dataclass

import numpy as np

if __package__:
    from . import arrival_train as fit
    from . import dose_data as dose
else:
    import arrival_train as fit
    import dose_data as dose

a, s = fit.a, fit.s
d, m = s.d, s.m
DELAYS = (1, 3, 6, 9, 12, 18)
STEPS = (3, 6, 12, 24)
PRIMARY = 6


def load(root, external):
    sessions, _ = s.load(root, external)
    if s.stamp(sessions) != a.SOURCES[int(external)]:
        raise ValueError("Input streams have changed")
    foods = []
    tables = dose.logs(root, "duke" if external else "brno")
    for z, (p, rows) in zip(sessions, tables, strict=True):
        if p != z.person:
            raise ValueError("Session mismatch")
        foods.append(dose.bins(p, rows, z.start, z.diary))
    return sessions, foods


def cases(sessions, foods, delay):
    """Eligibility can be checked at receipt before reading any target."""
    if delay not in DELAYS:
        raise ValueError("Unexpected reporting interval")
    counts = Counter()
    rows = []
    for r, (z, f) in enumerate(zip(sessions, foods, strict=True)):
        if z.person != f.person:
            raise ValueError("Mismatched recording")
        for i, grams in zip(f.t, f.dose, strict=True):
            counts["starts"] += 1
            j = i + delay
            if not np.isfinite(grams).all():
                counts["invalid"] += 1
            elif grams[0] < 10:
                counts["small"] += 1
            elif np.any(grams > dose.CEILING):
                counts["large"] += 1
            elif i < 24 or j > len(z.series):
                counts["grid"] += 1
            else:
                seen = np.isfinite(z.series[j - 24 : j])
                if not seen[-1].all() or (seen.sum(0) < 18).any():
                    counts["coverage"] += 1
                else:
                    counts["issued"] += 1
                    rows.append((r, z.person, j))
    if counts["starts"] * 2 != sum(counts.values()):
        raise ValueError("Check attrition")
    return s.Locations(*np.asarray(rows, dtype=int).reshape(-1, 3).T), counts


def weights(root, old, k):
    doc = json.loads(fit.MANIFEST.read_text())
    full = fit.path(root, k)
    if doc["plan"] != a.PLAN or doc["fits"][k]["sha256"] != s.digest(full):
        raise ValueError("Check transition manifest")
    record = json.loads(full.read_text())
    if record["fold"] != k or record["config"] != a.CONFIG or record["plan"] != a.PLAN:
        raise ValueError("Wrong fit")
    nets = record["net"]
    ref = fit.path(old, k) if k < 7 else s.base.FIT
    receipt = json.loads((s.HERE / "composition_fits.json").read_text())
    if s.digest(ref) != receipt["fits"]["all"]["sha256"][k]:
        raise ValueError("Original GRU changed")
    entry = json.loads(ref.read_text())
    if entry["fold"] != k:
        raise ValueError("Original fold mismatch")
    return nets, s.base.restore(entry)[0]


def models(rows):
    import torch

    torch.set_num_threads(1)
    torch.use_deterministic_algorithms(True)
    result = []
    for row in rows:
        net = a.model()
        net.load_state_dict(
            {k: torch.as_tensor(v, dtype=torch.float32) for k, v in row.items()}
        )
        result.append(net.eval())
    if len(result) != len(a.CONFIG["seeds"]):
        raise ValueError("Wrong number of models")
    return result


@dataclass(frozen=True)
class State:
    filters: np.ndarray
    latent: np.ndarray

    def at(self, idx, before=0):
        if (idx.step < before).any():
            raise ValueError("Cannot go back past session start")
        t = idx.step - before
        return State(self.filters[idx.session, t], self.latent[:, idx.session, t])


@dataclass(frozen=True)
class Path:
    by_seed: np.ndarray
    widths: np.ndarray

    @property
    def mean(self):
        return self.by_seed.mean(0)

    @property
    def radius(self):
        return self.widths.mean(0) * np.log(10)


def encode(nets, entries, y, state=None, *, all_steps=False):
    """Apply observation updates once per available bin, in chronological order."""
    import torch

    x, filters = a.features(
        entries, y, None if state is None else state.filters, checkpoints=all_steps
    )
    values = torch.from_numpy(x)
    outcomes = torch.from_numpy(y)
    out = []
    with torch.inference_mode():
        for k, net in enumerate(nets):
            first = None if state is None else torch.from_numpy(state.latent[k])
            _, _, hist = net(values, outcomes, first)
            if all_steps:
                first = torch.zeros_like(hist[:, 0]) if first is None else first
                out.append(torch.cat((first[:, None], hist), dim=1).numpy())
            else:
                out.append(hist[:, -1].numpy().copy())
    return State(filters, np.stack(out))


def record(nets, sessions):
    history, events = s.rectangular(sessions)
    return encode(nets, a.inputs(events, "F"), a.normalize(history), all_steps=True)


def project(nets, entries, state):
    """There is deliberately no argument for a sensor reading in this path."""
    import torch

    x, _ = a.features(entries, initial=state.filters)
    batch = torch.from_numpy(x)
    values, scales = [], []
    with torch.inference_mode():
        for net, initial in zip(nets, state.latent, strict=True):
            loc, b, _ = net(batch, None, torch.from_numpy(initial))
            values.append(d.CENTER + loc.numpy() * d.SCALE)
            scales.append(b.numpy() * d.SCALE)
    return Path(np.stack(values), np.stack(scales))


def previous(ensemble, sessions, idx, delay=None):
    logs = s.gather(sessions, idx, -24, 24, diary=True)
    sensors = s.gather(sessions, idx, -24, 0)
    x = np.concatenate((logs, m.sensors(sensors)), axis=2)
    hidden = x * m.policy("H")
    answers = {"replay": m.predict(ensemble, hidden)}
    if delay is None:
        answers["full"] = m.predict(ensemble, x)
    else:
        i = 24 - delay
        hidden[:, i, 2:6] = 0
        answers["omit"] = m.predict(ensemble, hidden)
        hidden[:, 24, 2:6] = x[:, i, 2:6]
        hidden[:, 24, 12:14] = 1
        answers["now"] = m.predict(ensemble, hidden)
    return {"previous_" + k: v for k, v in answers.items()}


def branches(nets, sessions, idx, hist, delay=None):
    after = s.gather(sessions, idx, 0, 24, diary=True)
    hidden = a.inputs(after, "H")
    paths = {"replay": project(nets, hidden, hist.at(idx))}
    if delay is None:
        paths["full"] = project(nets, a.inputs(after, "F"), hist.at(idx))
        return paths, 0.0
    before = s.gather(sessions, idx, -delay, 0, diary=True)
    rows = a.inputs(before, "F")
    first = rows[:, 0, 2:5].copy()
    if (first[:, 0] < 0.2 - 1e-6).any():
        raise ValueError("Expected a qualifying onset")
    measured = a.normalize(s.gather(sessions, idx, -delay, 0))
    saved = hist.at(idx, delay)
    replayed = encode(nets, rows, measured, saved)
    reference = hist.at(idx)
    error = float(np.max(np.abs(reference.latent - replayed.latent)))
    if error > 1e-5 or not np.array_equal(replayed.filters, reference.filters):
        raise ValueError("Timely and replayed states disagree")
    rows[:, 0, 2:5] = 0
    omit = encode(nets, rows, measured, saved)
    paths["omit"] = project(nets, hidden, omit)
    immediate = hidden.copy()
    immediate[:, 0, 2:5] = first
    paths["now"] = project(nets, immediate, omit)
    return paths, error


def observations(sessions, idx):
    return s.gather(sessions, idx, 0, 24)[:, np.subtract(STEPS, 1)]


def evaluate(nets, prior, sessions, idx, hist, delay=None):
    paths, err = branches(nets, sessions, idx, hist, delay)
    take = np.subtract(STEPS, 1)
    out = {"person": idx.people}
    for name, p in paths.items():
        out[name] = p.mean[:, take]
        out[name + "_radius"] = p.radius[:, take]
        if delay == PRIMARY:
            for k, seed in enumerate(a.CONFIG["seeds"]):
                out[f"{name}_{seed}"] = p.by_seed[k][:, take]
    for name, path in previous(prior, sessions, idx, delay).items():
        out[name] = path[:, take]
    last = s.gather(sessions, idx, -1, 0)
    out["hold"] = np.repeat(last, len(STEPS), axis=1)
    if delay is not None:
        recent = s.gather(sessions, idx, -delay - 24, 0, diary=True)
        out["quiet"] = ~recent[:, :24, 2].any(1)
        out["only"] = ~recent[:, 25:, 2].any(1)
    if not all(np.isfinite(v).all() for v in out.values()):
        raise ValueError("Nonfinite forecast")
    out["target"] = observations(sessions, idx)
    return out, err
