"""Predict oral appearance with no access to the external figures.

See APPEARANCE_PLAN.md. The fit uses the public, rounded Bath group means.
The three delays in the existing joint and plasma-only fits are left intact.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
ASSETS = HERE.parents[1] / "src/human_worldmodel/studio3d/assets"
OUT = HERE / "appearance_kernel.json"
SOURCES = {
    "transit": "f478b0ce6de0271be5a653dd07670c62d3554ff81163756b27b786fd2bbbc929",
    "transit_data": "ee24ea853b42a7d0de7eb4dc7e77c819332f2b6fc86c7ae9e59c427ad63318b5",
    "flux_data": "efe4844514f4ee1c311b585a62b5edd77d335584421f44d1ed8b8dc195000802",
}


def training():
    for name, signature in SOURCES.items():
        if hashlib.sha256((ASSETS / f"hwm_{name}.js").read_bytes()).hexdigest() != signature:
            raise ValueError(f"{name} differs from APPEARANCE_PLAN.md")
    run = subprocess.run(
        ["node", str(HERE / "appearance_paths.cjs")], capture_output=True, timeout=60, check=True
    )
    result = json.loads(run.stdout)
    if result["times"] != list(range(0, 121, 10)) or len(result["observed"]) != 3:
        raise ValueError("Unexpected training set")
    return result


def delay_cdf(shape, z):
    """Regularised lower gamma at integer shape and dimensionless time z."""
    if z <= 0:
        return 0.0
    # For small arguments sum the Poisson tail directly. Subtraction from
    # one can otherwise round early uptake to zero for a high-order chain.
    if z < 1:
        term = z**shape / math.factorial(shape)
        total = term
        for j in range(shape + 1, shape + 21):
            term *= z / j
            total += term
        return math.exp(-z) * total
    return 1 - math.exp(-z) * sum(z**j / math.factorial(j) for j in range(shape))


def rectangular(t, shape, mean, duration=5, amount=75):
    """Return oral outflow (g/min), cumulative outflow and mass remaining (g).

    For an Erlang delay of mean m, integral_0^t F_k(s) ds =
    t F_k(t) - m F_{k+1}(t), with the same *scale* for both CDFs.
    """
    if not all(math.isfinite(v) for v in (t, shape, mean, duration, amount)) or not (
        isinstance(shape, int) and 1 <= shape <= 8 and mean > 0 and duration > 0 and amount >= 0
    ):
        raise ValueError("Invalid pulse or delay parameters")

    def response(x):
        if x <= 0:
            return 0.0, 0.0
        z = shape * x / mean
        f = delay_cdf(shape, z)
        return f, x * f - mean * delay_cdf(shape + 1, z)

    start, integral = response(t)
    end, tail = response(t - duration)
    rate = amount / duration * max(0, start - end)
    eaten = amount * min(1, max(0, t / duration))
    outflow = min(eaten, max(0, amount / duration * (integral - tail)))
    return rate, outflow, eaten - outflow


def fit(data):
    observations = data["observed"]
    times = data["times"][1:]

    def score(k, m):
        y = [0.8 * rectangular(t, k, m)[0] for t in times]
        residuals = [(a - b) ** 2 for v in observations for a, b in zip(v[1:], y, strict=True)]
        return math.fsum(residuals) / len(residuals)

    mse, k, m = min((score(k, m), k, m) for k in range(1, 9) for m in range(20, 151))
    return dict(shape=k, mean_min=m, training_mse=round(mse, 10), training_rmse=round(math.sqrt(mse), 8))


def predict(data, spec):
    result = {}
    for key, row in data["fits"].items():
        result[key] = dict(rate=row["rate"], glucose=row["glucose"])

    def template(t):
        left, rem = divmod(t, 10)
        right = left if not rem else left + 1
        return math.fsum(v[left] * (1 - rem / 10) + v[right] * rem / 10 for v in data["observed"]) / 3

    points = range(121)
    pulse = [rectangular(t, spec["shape"], spec["mean_min"]) for t in points]
    result.update(
        fixed=dict(rate=data["fixed"]),
        empirical=dict(rate=[template(t) for t in points]),
        flat=dict(rate=[0.0] + [0.5] * 120, glucose=[0.0] * 121),
        erlang=dict(
            rate=[0.8 * v[0] for v in pulse],
            appeared=[0.8 * v[1] for v in pulse],
            unassigned=[0.2 * v[1] for v in pulse],
            remaining=[v[2] for v in pulse],
        ),
    )
    return result


def lock():
    data = training()
    spec = fit(data)
    paths = predict(data, spec)
    rounded = {k: {m: [round(x, 8) for x in v] for m, v in y.items()} for k, y in paths.items()}
    # The small digest covers every plotted minute for all eight models.
    digest = hashlib.sha256(
        json.dumps(rounded, sort_keys=True, separators=(",", ":"), allow_nan=False).encode()
    ).hexdigest()
    peaks = {k: r["rate"].index(max(r["rate"])) for k, r in rounded.items()}
    return {**spec, "minute_paths_sha256": digest, "first_peaks_min": peaks}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    locked = lock()
    text = json.dumps(locked, indent=2, allow_nan=False) + "\n"
    if args.check:
        if text != OUT.read_text():
            raise SystemExit("Prediction paths differ from the pre-extraction lock")
    else:
        OUT.write_text(text, encoding="utf-8")
    print(text)


if __name__ == "__main__":
    main()
