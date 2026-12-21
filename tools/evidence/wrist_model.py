"""One five-minute recurrent transition for glucose, pulse and wrist sensors.

History is exactly 12 bins. At issue time the GRU continues from its previous
hidden state, keeping the last disclosed levels, clearing the fresh flags and
advancing the ages. Future meals can be disclosed without sensor targets.
"""

from __future__ import annotations

import hashlib
import json
from itertools import product

import numpy as np

if __package__:
    from . import wrist_data as d
else:
    import wrist_data as d

SEEDS = (1221, 1222)
STEPS = 800
BATCH = 100
HIDDEN = 24
FOLDS = 5
TOTAL = d.PAST + d.FUTURE
WIDTH = 18
GATES = ("reset", "update", "candidate")
FEATURES = [k + "_" + v for k in ("level", "fresh", "age") for v in d.NAMES] + [
    "meal",
    "carb",
    "fat",
    "protein",
    "diary_known",
    "dose_known",
]
SKIN = ("both", "off", "temp", "eda", "early", "late")
JOINT = tuple(product((False, True), repeat=2))


def visibility(n, *, skin="both", gap=True, glucose=False, diary=False):
    """The first four fields disclose observations, the fifth discloses logs."""
    if skin not in SKIN:
        raise ValueError("Wrist policy")
    keep = np.ones((n, d.PAST, 5), dtype=bool)
    keep[:, :, 0] = glucose
    keep[:, :, 4] = diary
    if gap:
        keep[:, 6:, 1] = False
    keep[:, :, 2] = skin not in ("off", "eda")
    keep[:, :, 3] = skin not in ("off", "temp")
    if skin == "early":
        keep[:, 6:, 2:4] = False
    if skin == "late":
        keep[:, :6, 2:4] = False
    return keep


def sampled_policy(n, rng, control=False):
    keep = np.ones((n, d.PAST, 5), dtype=bool)
    draw = rng.random((n, 4))
    keep[:, :, 0] = draw[:, 0:1] < 0.5
    keep[:, :, 4] = draw[:, 1:2] < 0.5
    keep[:, 6:, 1] = draw[:, 2:3] < 0.5
    s = draw[:, 3:4]
    keep[:, :, 2] = (s < 0.4) | ((s >= 0.8) & (s < 0.9))
    keep[:, :, 3] = (s < 0.4) | (s >= 0.9)
    if control:
        keep[:, :, 2:4] = False
    return keep


def encode(scaled, diary, keep):
    """Pure feature map. Only a history, never the future sensor array."""
    n = len(scaled)
    if (
        scaled.shape != (n, d.PAST, 4)
        or diary.shape != (n, TOTAL, 6)
        or keep.shape != (n, d.PAST, 5)
        or keep.dtype != bool
        or np.any(keep[:, :, 4] != keep[:, :1, 4])
    ):
        raise ValueError("Input shape or log policy")
    tick = np.arange(1, TOTAL + 1)[None, :, None]
    fresh = np.zeros((n, TOTAL, 4), dtype=bool)
    fresh[:, : d.PAST] = np.isfinite(scaled) & keep[:, :, :4]
    stamp = np.maximum.accumulate(np.where(fresh, tick, 0), axis=1)
    levels = np.zeros((n, d.PAST + 1, 4), dtype=np.float32)
    levels[:, 1:] = np.where(fresh[:, : d.PAST], scaled, 0)
    x = np.empty((n, TOTAL, WIDTH), dtype=np.float32)
    x[:, :, :4] = np.take_along_axis(levels, stamp, axis=1)
    x[:, :, 4:8] = fresh
    x[:, :, 8:12] = np.where(stamp > 0, np.minimum(1, (tick - stamp) / d.PAST), 1)
    x[:, :, 12:] = np.where(keep[:, :1, 4:5], diary, 0)
    if not np.isfinite(x).all():
        raise ValueError("Nonfinite feature")
    return x


def training_pool(ids, fold):
    people = np.unique(ids)
    if fold not in range(FOLDS + 1):
        raise ValueError("fold")
    if fold == FOLDS:
        return np.ones(len(ids), dtype=bool)
    return ~np.isin(ids, people[fold::FOLDS])


def draw_people(ids):
    if not len(ids):
        raise ValueError("Empty pool")
    people = np.unique(ids)
    index = np.argsort(ids, kind="stable")
    start, end = (
        np.searchsorted(ids, people, sorter=index),
        np.searchsorted(ids, people, "right", sorter=index),
    )

    def sample(rng, size):
        who = rng.integers(0, len(people), size)
        return index[rng.integers(start[who], end[who])]

    return sample


def network():
    import torch

    class Joint(torch.nn.Module):
        def __init__(self):
            super().__init__()
            self.cell = torch.nn.GRU(WIDTH, HIDDEN, batch_first=True)
            self.output = torch.nn.Linear(HIDDEN, 4)

        def forward(self, x):
            h, _ = self.cell(x)
            out = self.output(h[:, d.PAST :])
            return out + x[:, d.PAST :, :4]

    return Joint()


def train(data, seed, control, steps=STEPS):
    import torch

    torch.set_num_threads(1)
    torch.use_deterministic_algorithms(True)
    torch.manual_seed(seed)
    rng = np.random.default_rng(seed)
    model = network()
    optim = torch.optim.AdamW(model.parameters(), lr=0.003, weight_decay=0.001)
    norms = d.normalize(data.state).astype(np.float32)
    sample = draw_people(data.person)
    curve = []
    for step in range(steps):
        idx = sample(rng, BATCH)
        keep = sampled_policy(BATCH, rng, control)
        x = encode(norms[idx, : d.PAST], data.logs[idx], keep)
        y = torch.from_numpy(norms[idx, d.PAST :])
        observed = torch.isfinite(y)
        optim.zero_grad(set_to_none=True)
        predictions = model(torch.from_numpy(x))
        raw = torch.nn.functional.smooth_l1_loss(
            predictions, y.nan_to_num(), reduction="none"
        )
        loss = ((raw * observed).sum(dim=1) / observed.sum(dim=1)).mean()
        if not torch.isfinite(loss):
            raise ValueError("Nonfinite objective")
        loss.backward()
        torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0, error_if_nonfinite=True)
        optim.step()
        curve.append(float(loss.detach()))
    weights = {k: v.detach().numpy().tolist() for k, v in model.state_dict().items()}
    return {
        "seed": seed,
        "first_loss": float(np.mean(curve[:50])),
        "last_loss": float(np.mean(curve[-50:])),
        "weights": weights,
    }


def digest(entry):
    return hashlib.sha256(
        json.dumps(
            entry, sort_keys=True, allow_nan=False, separators=(",", ":")
        ).encode()
    ).hexdigest()


def label(fold, control):
    return ("no-skin-" if control else "joint-") + (
        "all" if fold == FOLDS else str(fold)
    )


def save_fit(root, fold, control, record):
    p = d.files.outside(root) / (label(fold, control) + ".json")
    p.write_text(json.dumps(record, separators=(",", ":"), allow_nan=False) + "\n")


def load_fit(root, fold, control, meta=None):
    key = label(fold, control)
    fit = json.loads((d.files.outside(root) / (key + ".json")).read_text())
    if (fit["fold"], fit["control"], fit["protocol"]) != (fold, control, d.PROTOCOL):
        raise ValueError(key)
    if meta and digest(fit) != meta[key]["digest"]:
        raise ValueError("Frozen model changed")
    return fit


def sigmoid(v):
    return 1 / (1 + np.exp(-np.clip(v, -100, 100)))


def predict_one(x, record):
    """A NumPy implementation independent of torch, also used for aggregation."""
    weights = {k: np.asarray(v) for k, v in record["weights"].items()}

    def apply(prefix, values):
        return (
            values @ weights["cell.weight_" + prefix + "_l0"].T
            + weights["cell.bias_" + prefix + "_l0"]
        )

    gates = apply("ih", x)
    state = np.zeros((len(x), HIDDEN))
    predictions = []
    for j in range(TOTAL):
        ir, iz, inc = np.split(gates[:, j], 3, axis=1)
        hr, hz, hn = np.split(apply("hh", state), 3, axis=1)
        reset = sigmoid(ir + hr)
        amount = sigmoid(iz + hz)
        candidate = np.tanh(inc + reset * hn)
        state = state * amount + candidate * (1 - amount)
        if j >= d.PAST:
            predictions.append(
                state @ weights["output.weight"].T
                + weights["output.bias"]
                + x[:, j, :4]
            )
    return np.stack(predictions, axis=1)


def predict(data, fit, **policy):
    keep = visibility(len(data), **policy)
    if fit["control"]:
        keep[:, :, 2:4] = False
    x = encode(d.normalize(data.state[:, : d.PAST]), data.logs, keep)
    raw = np.mean([predict_one(x, record) for record in fit["members"]], axis=0)
    if not np.isfinite(raw).all():
        raise ValueError("Nonfinite state")
    clipped = (raw < d.normalize(d.LO)) | (raw > d.normalize(d.HI))
    return d.decode(raw), clipped
