"""Exploratory direct quantile forecasts from wrist history. CUE_PROTOCOL.md.

Only Spanish HUPA-UCM v1 (CC BY 4.0) is used for training. All inputs and
weights remain outside the repository. Summaries contain fit digests only.
"""

from __future__ import annotations

import argparse
import json
import os
import tempfile
import time
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import activity_intervals as bands
    from . import rollout_hupa as watch
    from . import rollout_score as score
    from . import rollout_train as train
else:
    import activity_intervals as bands
    import rollout_hupa as watch
    import rollout_score as score
    import rollout_train as train

PLAN = "f9619219163ad30b3d2de0c48faa5d1d559986ed"
CREDIT = (
    "Hidalgo et al., HUPA-UCM v1, doi:10.17632/3hbcscwz44.1 (CC BY 4.0). "
    "Pulse and step histories aggregated to train quantile forecasts."
)
RECORD = train.HERE / "cue_train.json"
SEEDS = (1701, 2903)
VARIANTS = ("pulse", "steps")
EPOCHS = 16
BATCH = 512
MINUTES = ("30", "60", "120")
DIRECT, LOW, HIGH = range(3)


@dataclass
class Windows:
    ids: np.ndarray
    x: np.ndarray
    y: np.ndarray
    high: np.ndarray

    def select(self, mask):
        return Windows(*(v[mask] for v in (self.ids, self.x, self.y, self.high)))


def features(logs, pulse, steps, seconds):
    if any(a.shape != (len(logs), 24) for a in (pulse, steps, seconds)) or logs.shape[
        1:
    ] != (24, 2):
        raise ValueError("need exactly two hours of history")
    if not np.isfinite(pulse[:, -1]).all() or not np.isfinite(logs).all():
        raise ValueError("missing clock or final pulse")
    hr = np.isfinite(pulse)
    present = np.isfinite(steps) & (steps >= 0) & np.isfinite(seconds) & (seconds > 0)
    speed = np.divide(
        steps, seconds, where=present, out=np.zeros_like(pulse, dtype=float)
    )
    return np.stack(
        [
            logs[:, :, 0],
            logs[:, :, 1],
            np.where(hr, (pulse - 75.0) / 15.0, 0.0),
            hr,
            speed.clip(0.0, 4.0),
            present,
        ],
        axis=-1,
    ).astype(np.float32)


def prepare(ids, logs, obs, steps, seconds=None):
    if seconds is None:
        seconds = np.where(np.isfinite(steps), 300.0, np.nan)
    x = features(logs[:, :24, :2], obs[:, :24, 1], steps[:, :24], seconds[:, :24])
    rate = obs[:, 24 + watch.STEPS, 1].astype(np.float32)
    target = steps[:, 24 + watch.STEPS]
    if not np.isfinite(rate + target).all():
        raise ValueError("missing endpoint")
    return Windows(ids, x, rate, target >= 300)


def develop(archive):
    ids, logs, obs, steps, counts = watch.load(archive)
    if counts != json.loads(watch.REPORT.read_text())["counts"]:
        raise ValueError("changed extraction")
    return prepare(ids, logs, obs, steps)


def model(variant):
    import torch
    from torch.nn import functional as F

    if variant not in VARIANTS:
        raise ValueError("unknown model")
    width = 6 if variant == "steps" else 4

    class Estimator(torch.nn.Module):
        def __init__(self):
            super().__init__()
            self.history = torch.nn.GRU(width, 32, batch_first=True)
            self.out = torch.nn.Linear(32, 30)

        def forward(self, x):
            _, last = self.history(x[:, :, :width])
            z = self.out(last[0]).view(-1, 3, 10)
            raw = z[:, :, :9].reshape(-1, 3, 3, 3)
            mid = x[:, -1, 2, None, None] + raw[..., 1]
            lower = mid - F.softplus(raw[..., 0])
            upper = mid + F.softplus(raw[..., 2])
            return torch.stack([lower, mid, upper], dim=-1), z[:, :, 9]

    return Estimator()


def loss(outputs, target, high):
    import torch
    from torch.nn import functional as F

    estimates, logit = outputs
    # Only the loss (never the encoder or output heads) receives labels.
    conditional = torch.where(
        high.unsqueeze(-1), estimates[:, :, HIGH], estimates[:, :, LOW]
    )
    alpha = target.new_tensor([0.05, 0.5, 0.95])

    def pinball(quantiles):
        diff = ((target - 75.0) / 15.0).unsqueeze(-1) - quantiles
        return torch.maximum(alpha * diff, (alpha - 1.0) * diff).mean()

    return 0.5 * (
        pinball(estimates[:, :, DIRECT]) + pinball(conditional)
    ) + 0.1 * F.binary_cross_entropy_with_logits(logit, high.float())


def fit(group, variant, seed, epochs=EPOCHS):
    import torch

    torch.set_num_threads(1)
    torch.manual_seed(seed)
    torch.use_deterministic_algorithms(True)
    generator = np.random.default_rng(seed)
    net = model(variant)
    opt = torch.optim.AdamW(net.parameters(), lr=0.003, weight_decay=0.001)
    w = bands.weights(group.ids)
    n = len(w)
    x, y, high = map(torch.from_numpy, (group.x, group.y, group.high))
    losses = []
    for _ in range(epochs):
        total = 0.0
        rows = generator.choice(n, n, p=w / w.sum())
        for offset in range(0, n, BATCH):
            j = rows[offset : offset + BATCH]
            opt.zero_grad(set_to_none=True)
            val = loss(net(x[j]), y[j], high[j])
            val.backward()
            torch.nn.utils.clip_grad_norm_(
                net.parameters(), 1.0, error_if_nonfinite=True
            )
            opt.step()
            total += float(val.detach()) * len(j)
        losses.append(total / n)
    return {k: v.numpy().copy() for k, v in net.state_dict().items()}, losses


def predict(x, variant, fits):
    import torch

    torch.set_num_threads(1)
    q, p = [], []
    with torch.inference_mode():
        for fit_params in fits:
            net = model(variant)
            net.load_state_dict(
                {k: torch.tensor(v, dtype=torch.float32) for k, v in fit_params.items()}
            )
            net.eval()
            values = [net(u) for u in torch.from_numpy(x).split(BATCH)]
            quant, logits = zip(*values, strict=True)
            q.append((torch.cat(quant).double() * 15.0 + 75.0).numpy())
            p.append(torch.cat(logits).double().sigmoid().numpy())
    return np.mean(q, axis=0), np.mean(p, axis=0)


def fit_one(job):
    source, path, variant, i = job
    with np.load(source, allow_pickle=False) as arrays:
        group = Windows(**dict(arrays))
    mask = (
        list(bands.splits(group.ids, True))[i][2]
        if i < 5
        else np.ones(len(group.ids), bool)
    )
    trainset = group.select(mask)
    opt, losses = [], []
    start = time.monotonic()
    for seed in SEEDS:
        coeff, history = fit(trainset, variant, seed)
        opt.append(coeff)
        losses.append(history)
        print(
            variant,
            i,
            seed,
            f"{history[0]:.6f} -> {history[-1]:.6f} in {time.monotonic() - start:.2f}s",
            flush=True,
        )
    name = f"{variant}-{i}"
    data = train.dump(
        {"variant": variant, "fold": i, "net": opt, "plan": PLAN}
    ).encode()
    (path / (name + ".json")).write_bytes(data)
    return name, {
        "sha256": sha256(data).hexdigest(),
        "loss": losses,
        "windows": len(trainset.ids),
        "groups": len(np.unique(trainset.ids)),
    }


def restore(folder, variant, i):
    name = f"{variant}-{i}"
    manifest = json.loads(RECORD.read_text())
    bulk = (folder / (name + ".json")).read_bytes()
    if sha256(bulk).hexdigest() != manifest["fits"][name]["sha256"]:
        raise ValueError("different private weights")
    return json.loads(bulk)["net"]


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("archive", type=Path)
    p.add_argument("scratch", type=Path)
    p.add_argument("--jobs", type=int, choices=range(1, 5), default=1)
    p.add_argument("--check", action="store_true")
    options = p.parse_args()
    os.umask(0o077)
    folder = train.private(options.scratch)
    if any(folder.iterdir()):
        p.error("choose a fresh scratch path")
    with tempfile.TemporaryDirectory(dir=folder) as temporary:
        path = Path(temporary) / "scratch.npz"
        group = develop(options.archive)
        np.savez(path, **vars(group))
        print("Spanish origins", len(group.ids), flush=True)
        tasks = [(path, folder, variant, i) for i in range(6) for variant in VARIANTS]
        with ProcessPoolExecutor(options.jobs) as workers:
            details = dict(workers.map(fit_one, tasks))
    out = {
        "protocol": PLAN,
        "credit": CREDIT,
        "seeds": list(SEEDS),
        "epochs": EPOCHS,
        "batch": BATCH,
        "snapshot": watch.DIGEST,
        "fits": details,
    }
    text = (
        json.dumps(score.clean(out), sort_keys=True, indent=2, allow_nan=False) + "\n"
    )
    if options.check:
        if RECORD.read_text() != text:
            raise SystemExit("watch training mismatch")
    else:
        RECORD.write_text(text)
    print(RECORD.name, sha256(text.encode()).hexdigest())


if __name__ == "__main__":
    main()
