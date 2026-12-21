"""Training and inference for the fixed, paired 5-minute GRU experiment.

A single transition handles observation updates and open-loop evolution.
All reported comparisons between schedules share weights and history.
"""

from __future__ import annotations

import numpy as np

if __package__:
    from .rollout_data import CENTER, ENDPOINTS, HISTORY, INPUTS, SCALE, STEPS
else:
    from rollout_data import CENTER, ENDPOINTS, HISTORY, INPUTS, SCALE, STEPS

MODES = ("F", "H", "T", "M", "A")
SEEDS = (1701, 2903)
HIDDEN = 32
CONFIG = {
    "epochs": 16,
    "seeds": list(SEEDS),
    "hidden": HIDDEN,
    "batch": 128,
    "lr": 0.003,
    "decay": 0.001,
    "clip": 1.0,
    "whole_window_no_motion": 0.2,
    "mode_weights": dict(zip(MODES, (0.35, 0.25, 0.15, 0.10, 0.15), strict=True)),
}
LEVELS = slice(16, 18)


def sensors(prefix, n=STEPS):
    """Build forward-held levels with a fresh-reading mask and a capped age.

    The argument has no rows from after the origin. The next n bins have
    no sensor values. First age is one until a measurement actually arrives.
    """
    if prefix.ndim != 3 or prefix.shape[1:] != (HISTORY, 2) or n < 0:
        raise ValueError("expected batch of paired histories")
    cube = np.zeros((len(prefix), HISTORY + n, 6), dtype=np.float32)
    values = np.zeros((len(prefix), 2), dtype=np.float32)
    age = np.full_like(values, HISTORY)
    for i in range(HISTORY + n):
        age = np.minimum(age + 1, HISTORY)
        if i < HISTORY:
            measured = np.isfinite(prefix[:, i])
            levels = (prefix[:, i] - CENTER) / SCALE
            values[measured] = levels[measured]
            age[measured] = 0
            cube[:, i, 2:4] = measured
        cube[:, i, :2] = values
        cube[:, i, 4:] = age / HISTORY
    return cube


def assemble(windows):
    return np.concatenate(
        [windows.logs, sensors(windows.readings[:, :HISTORY])], axis=-1
    )


def policy(mode, missing=False):
    if mode not in MODES:
        raise ValueError("unknown policy")
    mask = np.ones((HISTORY + STEPS, len(INPUTS)), np.float32)
    if mode in ("H", "A"):
        mask[HISTORY:, 2:6] = 0
        mask[HISTORY:, 12:14] = 0
    elif mode == "T":
        mask[HISTORY:, 3:6] = 0
        mask[HISTORY:, 13] = 0
    if missing or mode in ("H", "M"):
        start = 0 if missing else HISTORY
        mask[start:, 6:12] = 0
        mask[start:, 14:16] = 0
    return mask


def delayed_meals(x, bins=3):
    if not 1 <= bins <= STEPS:
        raise ValueError("invalid delay")
    result = x.copy()
    for sl in (slice(2, 6), slice(12, 14)):
        result[:, HISTORY + bins :, sl] = x[:, HISTORY:-bins, sl]
    result[:, HISTORY : HISTORY + bins, 2:6] = 0
    # The two release logs both cover meals at all times.
    result[:, HISTORY : HISTORY + bins, 12:14] = 1
    return result


def split(people, k):
    groups = people % 7
    if k not in range(7):
        raise ValueError("fold")
    test = groups == k
    cal = groups == (k + 1) % 7
    return ~(test | cal), cal, test


def design(x, step):
    """A direct model sees at most the inputs through its target bin."""
    if step not in ENDPOINTS:
        raise ValueError("endpoint")
    before = x[:, :HISTORY].astype(np.float64)
    after = x[:, HISTORY : HISTORY + step].astype(np.float64)
    return np.concatenate(
        [
            block[:, -n:].mean(axis=1)
            for block in (before, after)
            for n in (1, 6, block.shape[1])
        ],
        axis=1,
    )


def linear_fit(w, x):
    weights = w.weights() * len(w.people)
    fits = []
    y = (w.targets - CENTER) / SCALE - x[:, HISTORY - 1, None, LEVELS]
    for i, h in enumerate(ENDPOINTS):
        a = design(x, h)
        avg = np.average(a, axis=0, weights=weights)
        sd = np.average((a - avg) ** 2, axis=0, weights=weights) ** 0.5
        a = (a - avg) / np.where(sd > 1e-8, sd, 1)
        intercept = np.average(y[:, i], axis=0, weights=weights)
        left = a.T * weights
        coef = np.linalg.solve(
            left @ a + 10 * np.eye(a.shape[1]), left @ (y[:, i] - intercept)
        )
        coef = coef / np.where(sd > 1e-8, sd, 1)[:, None]
        fits.append(np.vstack([intercept - avg @ coef, coef]))
    return np.stack(fits)


def linear_predict(coef, x):
    delta = np.stack(
        [design(x, h) @ coef[i, 1:] + coef[i, 0] for i, h in enumerate(ENDPOINTS)],
        axis=1,
    )
    return CENTER + SCALE * (delta + x[:, HISTORY - 1, None, LEVELS])


def torch_model(extra_inputs=0):
    # Inference and tests of the exported weights also work without torch.
    import torch

    class Rollout(torch.nn.Module):
        def __init__(self):
            super().__init__()
            self.state = torch.nn.GRU(len(INPUTS), HIDDEN, batch_first=True)
            self.read = torch.nn.Linear(HIDDEN, 2)
            if extra_inputs:
                # Paired experiments start at the same transition. All
                # extra input connections start at zero. No extra biases.
                prior = self.state
                self.state = torch.nn.GRU(
                    len(INPUTS) + extra_inputs, HIDDEN, batch_first=True
                )
                with torch.no_grad():
                    for name, value in prior.named_parameters():
                        updated = getattr(self.state, name)
                        if name == "weight_ih_l0":
                            updated.zero_()
                            updated[:, : len(INPUTS)].copy_(value)
                        else:
                            updated.copy_(value)

        def forward(self, x):
            states, _ = self.state(x)
            return self.read(states[:, HISTORY:]) + x[:, HISTORY:, LEVELS]

    return Rollout()


def fit(w, seed, epochs=CONFIG["epochs"], *, augment=None):
    import torch
    from torch.nn.functional import smooth_l1_loss

    torch.set_num_threads(1)
    torch.manual_seed(seed)
    torch.use_deterministic_algorithms(True)
    rand = np.random.default_rng(seed)
    model = torch_model(augment.inputs if augment is not None else 0)
    optimizer = torch.optim.AdamW(
        model.parameters(), lr=CONFIG["lr"], weight_decay=CONFIG["decay"]
    )
    bank = torch.from_numpy(
        np.stack([policy(m, b) for b in [False, True] for m in MODES])
    )
    x = torch.from_numpy(assemble(w))
    y = torch.as_tensor((w.future - CENTER) / SCALE, dtype=torch.float32)
    observed = torch.isfinite(y)
    y = torch.nan_to_num(y)
    valid = observed / observed.sum(dim=1, keepdim=True).clamp_min(1)
    n = len(w.people)
    weights = w.weights()
    loss = []
    batch = CONFIG["batch"]
    for _ in range(epochs):
        epoch_loss = 0.0
        sample = rand.choice(n, n, p=weights)
        policies = rand.choice(len(MODES), n, p=list(CONFIG["mode_weights"].values()))
        policies += len(MODES) * (rand.random(n) < CONFIG["whole_window_no_motion"])
        for j in range(0, n, batch):
            ids = sample[j : j + batch]
            u = x[ids] * bank[policies[j : j + batch]]
            if augment is not None:
                # Derive every feature only after applying the availability mask.
                u = augment(u)
            optimizer.zero_grad(set_to_none=True)
            diff = smooth_l1_loss(model(u), y[ids], reduction="none")
            value = (diff * valid[ids]).sum(1).mean()
            value.backward()
            torch.nn.utils.clip_grad_norm_(
                model.parameters(), CONFIG["clip"], error_if_nonfinite=True
            )
            optimizer.step()
            epoch_loss += float(value.detach()) * len(ids)
        loss.append(epoch_loss / n)
    return {
        key: v.detach().numpy().copy() for key, v in model.state_dict().items()
    }, loss


def transition(weights, hidden, x):
    """NumPy implementation of PyTorch's r,z,n convention."""
    a = x @ weights["state.weight_ih_l0"].T + weights["state.bias_ih_l0"]
    b = hidden @ weights["state.weight_hh_l0"].T + weights["state.bias_hh_l0"]
    r, z = np.split(
        1 / (1 + np.exp(-(a[:, : 2 * HIDDEN] + b[:, : 2 * HIDDEN]))), 2, axis=1
    )
    n = np.tanh(a[:, 2 * HIDDEN :] + r * b[:, 2 * HIDDEN :])
    return (1 - z) * n + z * hidden


def numpy_predict(weights, x):
    h = np.zeros((len(x), HIDDEN))
    forecast = []
    for t in range(x.shape[1]):
        h = transition(weights, h, x[:, t])
        if t >= HISTORY:
            pred = x[:, t, LEVELS] + h @ weights["read.weight"].T + weights["read.bias"]
            forecast.append(CENTER + SCALE * pred)
    return np.stack(forecast, axis=1)


def predict(ensemble, x):
    import torch

    torch.set_num_threads(1)
    stack = []
    with torch.inference_mode():
        for weights in ensemble:
            model = torch_model(x.shape[-1] - len(INPUTS))
            model.load_state_dict(
                {k: torch.as_tensor(v, dtype=torch.float32) for k, v in weights.items()}
            )
            model.eval()
            y = torch.cat(
                [
                    model(chunk)
                    for chunk in torch.as_tensor(x, dtype=torch.float32).split(512)
                ]
            )
            stack.append(CENTER + SCALE * y.numpy())
    return np.mean(stack, axis=0)
