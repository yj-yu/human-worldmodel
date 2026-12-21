"""Independent replay of two prespecified contrasts from wrist_followup.py.

Node runs the released network over relative sensor histories. PyTorch checks
held-person meal errors from a separate feature builder, with the original
weights. Only group results leave this process.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import wrist_browser_check as web
else:
    import wrist_browser_check as web

d, m = web.d, web.m
HERE = Path(__file__).resolve().parent


def close(actual, expected):
    np.testing.assert_allclose(actual, expected, atol=1e-7, rtol=0)


def verify_delta(x, expected):
    close(x.mean(), expected["difference"])
    rng = np.random.default_rng(122112)
    lo, hi = np.percentile(
        rng.choice(x, size=(10000, len(x))).mean(axis=1), [2.5, 97.5]
    )
    close([lo, hi], expected["fixed_95"])
    jack = [np.delete(x, i).mean() for i in range(len(x))]
    close([min(jack), max(jack)], expected["omit_one"])
    if (len(x), np.count_nonzero(x < 0)) != (expected["n"], expected["better"]):
        raise ValueError("Person count")


def browser(root, answer):
    fit = web.assets.stored()["model"]["fit"]
    batch = d.load(root, "physio")
    ok = np.isfinite(batch.state[:, :12, 1:]).all(axis=(1, 2))
    end = np.isfinite(batch.state[:, [14, 17, 23], 1:]).all(2)
    w = batch.take(ok & end.any(1))
    policies = {
        "temperature": {"skin": "temp"},
        "masked": {"skin": "off"},
        "skin": {},
        "eda": {"skin": "eda"},
    }
    total = 0
    worst = 0.0
    pulse = {k: [] for k in policies}
    for i in range(0, len(w), 768):
        v = w.take(slice(i, i + 768))
        outputs = web.run_js(v, policies)
        for key, (arr, clipped) in outputs.items():
            ref, flags = m.predict(v, fit, **policies[key])
            np.testing.assert_array_equal(clipped, flags)
            close(arr, ref)
            worst = max(worst, float(np.max(np.abs(arr - ref))))
            total += arr.size
            pulse[key].append(arr[:, :, 1])
    yhat = {k: np.concatenate(x) for k, x in pulse.items()}
    print(
        "JS",
        len(w),
        total,
        "values and flags",
        worst,
        "maximum absolute difference",
        flush=True,
    )

    def check(mask, j, group):
        q = w.take(mask)
        if len(q) != group["origins"]:
            raise ValueError("Coverage")
        truth = q.state[:, j + 12, 1].astype(float)
        errors = {}
        for name in policies:
            values = yhat[name][mask, j]
            errors[name] = web.people(q, np.abs(values - truth))
            close(errors[name].mean(), group["mae"][name])
            close(web.people(q, values - truth).mean(), group["bias"][name])
        delta = errors["temperature"] - errors["masked"]
        verify_delta(delta, group["contrasts"]["temperature-masked"])

    for j in (2, 5, 11):
        selected = np.isfinite(w.state[:, j + 12, 1:]).all(1)
        check(selected, j, answer[str((j + 1) * 5)])
        if j == 2:
            keep = np.array(
                [all(30 <= value <= 40 for value in r[6:12, 2]) for r in w.state]
            )
            check(selected & keep, j, answer["bounds"]["temperature"])
            check(selected & ~keep, j, answer["bounds"]["other_temperature"])


def torch_meals(root, answer):
    import torch

    torch.set_num_threads(1)
    data = d.load(root, "duke")
    valid = np.isfinite(data.state[:, [*range(12), 14, 17, 23]]).all(axis=(1, 2))
    q = data.take(valid & (data.logs[:, 12:15, 0] == 1).any(axis=1))
    full_people = sorted(set(data.person))
    by_horizon = {k: {} for k in (15, 30, 60)}
    meta = json.loads((HERE / "wrist_fits.json").read_bytes())

    def tensor(variants):
        modes = {}
        # Time, availability and age are constructed independently here.
        h = torch.from_numpy(variants.state[:, :12].astype(float))
        h[:, :, 3].log1p_()
        z = (h - torch.tensor([110.0, 75.0, 32.0, 0.6], dtype=h.dtype)) / torch.tensor(
            [25.0, 18.0, 3.0, 0.8], dtype=h.dtype
        )
        x = torch.zeros(len(h), 24, 18, dtype=torch.float32)
        x[:, :12, :4] = z
        x[:, 12:, :4] = z[:, 11:12]
        x[:, :12, 4:8] = 1
        x[:, 12:, 8:12] = (torch.arange(1, 13) / 12)[None, :, None]
        x[:, :, 12:] = torch.from_numpy(variants.logs)
        for key in ("full", "past", "starts", "first15", "empty", "absent"):
            v = x.clone()
            if key == "past":
                v[:, 12:, 12:] = 0
            if key == "starts":
                v[:, 12:, 13:16] = 0
                v[:, 12:, 17] = 1 - v[:, 12:, 12]
            if key in ("empty", "first15"):
                t = 12 if key == "empty" else 15
                v[:, t:, 12:16] = 0
                v[:, t:, 16:] = 1
            if key == "absent":
                v[:, :, 12:] = 0
            modes[key] = v.double()
        return modes

    forecasts = {}
    with torch.no_grad():
        for fold in range(5):
            keep = np.array([full_people.index(k) % 5 == fold for k in q.person])
            modes = tensor(q.take(keep))
            fit = m.load_fit(root, fold, False, meta)
            models = []
            for member in fit["members"]:
                net = m.network().double().eval()
                net.load_state_dict(
                    {
                        k: torch.tensor(v, dtype=torch.float64)
                        for k, v in member["weights"].items()
                    }
                )
                models.append(net)
            for key, x in modes.items():
                values = torch.stack([net(x) for net in models]).mean(0)
                prediction = (values[:, :, 0] * 25 + 110).clamp(40, 400).numpy()
                forecasts.setdefault(key, np.full((len(q), 12), np.nan))[keep] = (
                    prediction
                )
    for minute, errors in by_horizon.items():
        j = minute // 5 - 1
        y = q.state[:, 12 + j, 0].astype(float)
        group = answer[str(minute)]
        if len(q) != group["origins"]:
            raise ValueError("Matched meal count")
        for key, arr in forecasts.items():
            errors[key] = web.people(q, abs(y - arr[:, j]))
            close(errors[key].mean(), group["mae"][key])
            close(web.people(q, arr[:, j] - y).mean(), group["bias"][key])
        for key in ("past", "starts", "first15", "empty", "absent"):
            verify_delta(
                errors["full"] - errors[key], group["contrasts"]["full-" + key]
            )
    diff = [row["full"] - row["past"] for row in by_horizon.values()]
    verify_delta(diff[2] - diff[0], answer["change_60_minus_15"])
    print("Torch", len(q), "matched histories", len(forecasts), "future input policies")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("root", type=Path)
    root = d.files.outside(p.parse_args().root)
    answer = json.loads((HERE / "wrist_followup.json").read_bytes())
    torch_meals(root, answer["meals"])
    browser(root, answer["physio"])


if __name__ == "__main__":
    main()
