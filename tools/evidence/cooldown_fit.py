"""Fit two pulse ensembles and simple controls without loading 2003–04."""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np

if __package__:
    from . import cooldown_model as m
else:
    import cooldown_model as m


def scaler(values):
    center = values.mean(axis=0)
    scale = values.std(axis=0)
    if not (scale > 0).all():
        raise ValueError("Constant training feature")
    return (values - center) / scale, center.tolist(), scale.tolist()


def ridge(z, y):
    n, k = z.shape
    offset = y.mean()
    beta = np.linalg.solve(z.T @ z + n * m.WEIGHT * np.eye(k), z.T @ (y - offset))
    return {"intercept": float(offset), "slope": beta.tolist()}


def networks(z, delta):
    import torch
    from torch import nn

    torch.set_num_threads(1)
    torch.use_deterministic_algorithms(True)
    y, center, spread = scaler(delta)
    x = torch.tensor(z, dtype=torch.float64)
    out = torch.tensor(y[:, None], dtype=torch.float64)
    ensemble = []
    for seed in m.SEEDS:
        torch.manual_seed(seed)
        net = nn.Sequential(
            nn.Linear(z.shape[1], 12, dtype=torch.float64),
            nn.Tanh(),
            nn.Linear(12, 6, dtype=torch.float64),
            nn.Tanh(),
            nn.Linear(6, 1, dtype=torch.float64),
        )
        optim = torch.optim.AdamW(net.parameters(), lr=0.01, weight_decay=0.01)
        loss = nn.SmoothL1Loss(beta=0.5)
        for _ in range(300):
            optim.zero_grad(set_to_none=True)
            cost = loss(net(x), out)
            cost.backward()
            optim.step()
        layers = [
            {"w": p.weight.detach().tolist(), "b": p.bias.detach().tolist()}
            for p in net
            if isinstance(p, nn.Linear)
        ]
        if not np.allclose(
            net(x).detach().numpy()[:, 0], m.network(z, layers), atol=1e-11, rtol=0
        ):
            raise ValueError("Network serialization mismatch")
        ensemble.append(layers)
    return {"intercept": center, "spread": spread, "net": ensemble}


def fit(train, targets):
    # Never read a calibration label while fitting a point prediction.
    fits = {}
    for name, (target, features) in targets.items():
        z, mu, sd = scaler(m.source(train, features))
        y = m.column(train, target)
        if name.startswith("net"):
            model = networks(z, y - m.column(train, "E"))
        else:
            model = ridge(z, y)
        fits[name] = {
            "inputs": list(features),
            "target": target,
            "mean": mu,
            "scale": sd,
            **model,
        }
    return fits


def calibrate(fits, cal):
    return {
        name: {
            **model,
            "radius": m.radius(m.predict(model, cal) - m.column(cal, model["target"])),
        }
        for name, model in fits.items()
    }


def constants(train, cuff):
    r, e, f, y = [m.column(train, k) for k in "REFY"]
    p, q, z = [m.column(cuff, k) for k in "PQZ"]
    ok = e > r
    fraction = (y[ok] - r[ok]) / (e[ok] - r[ok])
    return {
        "typical": float(np.median(y)),
        "deltaE": float(np.median(y - e)),
        "deltaF": float(np.median(y - f)),
        "decay": float(np.clip(np.median(fraction), 0, 1)),
        "deltaP": float(np.median(z - p)),
        "deltaQ": float(np.median(z - q)),
    }


def generate(folder):
    train = m.load(folder, "1999")
    cuff = m.subset(train)
    if (len(train), len(cuff)) != (1031, 975):
        raise ValueError("Incomplete training cohort")
    pulse = fit(train, m.PULSE)
    pressure = fit(cuff, m.CUFF)
    controls = constants(train, cuff)
    cal = m.load(folder, "2001")
    cuff_cal = m.subset(cal)
    if (len(cal), len(cuff_cal)) != (1193, 1130):
        raise ValueError("Incomplete calibration cohort")
    return {
        "plan": m.PLAN,
        "fit": {"cycle": "1999", "pulse": len(train), "cuff": len(cuff)},
        "calibration": {"cycle": "2001", "pulse": len(cal), "cuff": len(cuff_cal)},
        "models": {**calibrate(pulse, cal), **calibrate(pressure, cuff_cal)},
        "controls": controls,
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    p.add_argument("--write", action="store_true")
    args = p.parse_args()
    models = generate(args.folder)
    payload = m.encode(models)
    if args.write:
        m.LOCK.write_text(payload, encoding="utf-8")
    elif payload != m.LOCK.read_text(encoding="utf-8"):
        raise SystemExit("Locked forecasts or calibration changed")
    print(
        "Verified",
        len(models["models"]),
        "predictors",
        models["fit"],
        models["calibration"],
    )


if __name__ == "__main__":
    main()
