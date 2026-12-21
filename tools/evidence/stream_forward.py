"""Issue forecasts from immutable checkpoints of the observed stream.

The encoder sees only chronological observations. The decoder branches
from each checkpoint and advances with time, optional logs, and no labels.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

if __package__:
    from . import stream_data as s
else:
    import stream_data as s

m, d = s.m, s.d
PLANS = {"hidden": ("H", "H"), "history": ("F", "H"), "revealed": ("F", "F")}
RESTORE = (0, 1, 3, 6, 12)


def models(weights, arm):
    import torch

    torch.set_num_threads(1)
    torch.use_deterministic_algorithms(True)
    out = []
    for row in weights:
        model = m.torch_model(len(s.columns(arm)) - len(d.INPUTS))
        model.load_state_dict(
            {k: torch.as_tensor(v, dtype=torch.float32) for k, v in row.items()}
        )
        out.append(model.eval())
    return out


@dataclass(frozen=True)
class Encoded:
    # Hidden state for each seed, aligned to the end of the last visible bin.
    hidden: np.ndarray
    memory: np.ndarray


def feed(nets, x, mode, arm, initial=None, *, keep=False):
    import torch

    width = len(s.columns(arm))
    if x.shape[-1] != s.WIDTH:
        raise ValueError("Unexpected input layout")
    inputs = torch.from_numpy(
        np.ascontiguousarray(x[:, :, :width] * s.visibility(mode, width))
    )
    if initial is not None and initial.shape != (len(nets), len(x), m.HIDDEN):
        raise ValueError("Invalid checkpoint")
    states = []
    with torch.inference_mode():
        for i, net in enumerate(nets):
            seed = (
                None
                if initial is None
                else torch.from_numpy(np.ascontiguousarray(initial[i][None]))
            )
            values, final = net.state(inputs, seed)
            states.append((values if keep else final[0]).numpy())
    return np.stack(states)


def normal(sessions, index, nets, arm, mode, *, reset=False):
    live = s.continuous(arm) and not reset
    x, memory = s.history(sessions, index, live)
    states = feed(nets, x, mode, arm, keep=live)
    if live:
        states = states[:, index.session, index.step - 1]
    return Encoded(states, memory)


def predict(sessions, index, nets, arm, origin, mode):
    """Return physical units per seed. Never update the observed state."""
    missing = s.future(sessions, index, origin.memory)
    h = feed(nets, missing, mode, arm, origin.hidden, keep=True)
    result = []
    for net, seed in zip(nets, h, strict=True):
        delta = (
            seed @ net.read.weight.detach().numpy().T + net.read.bias.detach().numpy()
        )
        result.append(d.CENTER + d.SCALE * (missing[:, :, m.LEVELS] + delta))
    levels = np.stack(result)
    if not np.isfinite(levels).all():
        raise ValueError("Non-finite forecast")
    return levels


def recoverable(sessions, index):
    # Common support for all stress-test arms. No outcome conditioning.
    prior = s.gather(sessions, index, -13, 0)
    return np.isfinite(prior).all((1, 2)) & (index.step >= s.DAY)


def outages(sessions, index, nets, arm):
    if not len(index) or not recoverable(sessions, index).all():
        raise ValueError("Expected complete last 13 pairs after one day")
    long = s.continuous(arm)
    if long:
        checkpoint = s.Locations(index.session, index.people, index.step - 12)
        start = normal(sessions, checkpoint, nets, arm, "H")
    else:
        start = Encoded(
            np.zeros((len(nets), len(index), m.HIDDEN), dtype=np.float32),
            s.blank(len(index)),
        )
    logs = s.gather(sessions, index, -12 if long else -24, 0, diary=True)
    values = s.gather(sessions, index, -12 if long else -24, 0)
    baseline = s.gather(sessions, index, -13, 0)
    for count in RESTORE:
        series = values.copy()
        series[:, series.shape[1] - 12 : series.shape[1] - count] = np.nan
        x, memory = s.inputs(logs, series, start.memory)
        h = feed(nets, x, "H", arm, start.hidden)
        origin = Encoded(h, memory)
        forecast = predict(sessions, index, nets, arm, origin, "H").mean(0)
        last = baseline[:, -1 if count else 0]
        if not np.allclose(memory[:, :2], (last - d.CENTER) / d.SCALE):
            raise ValueError("Last visible sample mismatch")
        yield count, forecast, last
