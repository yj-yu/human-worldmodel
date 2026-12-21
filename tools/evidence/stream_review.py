"""Independent float64 replay for the no-diary primary comparison.

This path takes raw aligned sessions and parameter matrices only. It
rebuilds every sensor feature, GRU gate, checkpoint and issue decision
independently of the Torch evaluation code.
"""

from __future__ import annotations

from collections import defaultdict

import numpy as np


def batch(sessions, index, persistent):
    if persistent:
        n = max(len(v.series) for v in sessions)
        y = np.full((len(sessions), n, 2), np.nan)
        for i, v in enumerate(sessions):
            y[i, : len(v.series)] = v.series
        clock = np.array([v.start for v in sessions])
        end = index.step - 1
        ids = index.session
    else:
        y = np.array(
            [
                sessions[i].series[j - 24 : j]
                for i, j in zip(index.session, index.step, strict=True)
            ]
        )
        clock = np.array([sessions[k].start for k in index.session]) + index.step - 24
        end = np.full(len(y), 23)
        ids = np.arange(len(y))
    return y, clock, end, ids


def advance(weights, old, x):
    linear = x @ weights["state.weight_ih_l0"].T + weights["state.bias_ih_l0"]
    hidden = old @ weights["state.weight_hh_l0"].T + weights["state.bias_hh_l0"]
    i, j, k = np.split(linear, 3, axis=-1)
    a, b, c = np.split(hidden, 3, axis=-1)
    r = 1 / (1 + np.exp(-(i + a)))
    z = 1 / (1 + np.exp(-(j + b)))
    candidate = np.tanh(k + r * c)
    return candidate + z * (old - candidate)


def forward(sessions, index, persistent, weights):
    readings, clock, end, ids = batch(sessions, index, persistent)
    nets = [{k: v.astype(float) for k, v in net.items()} for net in weights]
    n = len(readings)
    carry = np.zeros((n, 10))
    carry[:, 2:4] = 24
    state = np.zeros((len(nets), n, 32))
    origins = np.empty((len(nets), len(index), 32))
    memory = np.empty((len(index), 10))
    decay = np.exp(-np.log(2) / 144)
    center = np.array([100.0, 75.0])
    factor = np.array([20.0, 15.0])

    def step(sample, t):
        present = np.isfinite(sample)
        scaled = (sample - center) / factor
        carry[:, 2:4] = np.minimum(carry[:, 2:4] + 1, 24) * (~present)
        carry[:, :2][present] = scaled[present]
        carry[:, 4:] *= decay
        bounded = np.clip(np.where(present, scaled, 0), -3, 3)
        carry[:, 4:6] += bounded
        carry[:, 6:8] += bounded * bounded
        carry[:, 8:10] += present
        data = np.zeros((len(sample), 28))
        phase = (t % 288) * (np.pi / 144)
        data[:, 0] = np.sin(phase)
        data[:, 1] = np.cos(phase)
        data[:, 16:18] = carry[:, :2]
        data[:, 18:20] = present
        data[:, 20:22] = carry[:, 2:4] / 24
        for j in [0, 2, 4]:
            data[:, 22 + j : 24 + j] = carry[:, 4 + j : 6 + j] / (24 + carry[:, 8:10])
        for i, net in enumerate(nets):
            state[i] = advance(net, state[i], data)

    for t in range(int(end.max()) + 1):
        step(readings[:, t], clock + t)
        take = np.flatnonzero(end == t)
        if len(take):
            origins[:, take] = state[:, ids[take]]
            memory[take] = carry[ids[take]]
    state = origins.copy()
    carry = memory.copy()
    empty = np.full((len(index), 2), np.nan)
    forecast = np.empty((len(nets), len(index), 24, 2))
    clock = clock[ids] + end + 1
    for t in range(24):
        step(empty, clock + t)
        for j, net in enumerate(nets):
            level = state[j] @ net["read.weight"].T + net["read.bias"] + carry[:, :2]
            forecast[j, :, t] = center + level * factor
    return origins, memory, forecast


def check(sessions, index, persistent, weights, origin, predictions):
    hidden, memory, values = forward(sessions, index, persistent, weights)
    report = {}
    for name, a, b, limit in (
        ("state", hidden, origin.hidden, 2e-5),
        ("sensors", memory, origin.memory, 1e-8),
        ("forecast", values, predictions, 2e-4),
    ):
        delta = float(np.abs(a - b).max())
        if a.shape != b.shape or not np.isfinite(delta) or delta > limit:
            raise ValueError(f"Independent {name} mismatch {delta}")
        report[name] = {"max": delta, "scalars": a.size}
    return report


def aggregate(sessions, index, forecasts):
    """Reconstruct eligible issues, align endpoints and average independently."""
    rows = defaultdict(lambda: [[], [], [], [], [], []])
    pointer = 0
    for i, s in enumerate(sessions):
        for step in range(24, len(s.series) + 1):
            if (s.start + step) % 6:
                continue
            ok = np.isfinite(s.series[step - 24 : step])
            if not ok[-1].all() or ok.sum(0).min() < 18:
                continue
            if (index.session[pointer], index.step[pointer]) != (i, step):
                raise ValueError("Origin order")
            if step >= 288:
                for j, lead in enumerate((6, 12, 24)):
                    if step + lead > len(s.series):
                        continue
                    for k, unit in enumerate((20, 15)):
                        target = s.series[step + lead - 1, k]
                        if np.isfinite(target):
                            a, b = [
                                abs(forecasts[arm][pointer, j, k] - target)
                                for arm in ("stream", "window")
                            ]
                            rows[s.person][2 * j + k].append((a - b) / unit)
            pointer += 1
    if pointer != len(index):
        raise ValueError("Extra forecasts")
    vector = [
        np.mean([np.mean(part) for part in rows[key]])
        for key in sorted(rows)
        if all(rows[key])
    ]
    return np.asarray(vector)
