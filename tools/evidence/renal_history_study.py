"""Lower bounds for shared responses to plasma history in digitized traces."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import renal_history_data as d
    from . import renal_history_lp as lp
else:
    import renal_history_data as d
    import renal_history_lp as lp

HERE = Path(__file__).parent
RESULT = HERE / "renal_history_results.json"
CERT = HERE / "renal_history_certificate.json"


def trend(data, individual=False):
    scores = []
    examples = {}
    for i in range(61):
        value, cert = lp.solve(data, i, individual=individual)
        scores.append(round(value, 9))
        if not individual and i in (0, 60):
            examples[str(i)] = cert
    if max(np.diff(scores)) > 1e-8:
        raise ArithmeticError("A larger window cannot worsen the best in-sample fit")
    return scores, examples


def stable(obj):
    if isinstance(obj, float):
        return round(obj, 9)
    if isinstance(obj, dict):
        return {k: stable(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [stable(v) for v in obj]
    return obj


def analysis():
    data = d.collect()
    common, cert = trend(data)
    separate, _ = trend(data, True)
    models = {}
    for w in (0, 5, 15, 60):
        g2 = lp.solve(data, w, 2)[0]
        order = lp.solve(data, w, None)[0]
        if order > g2 + 1e-8 or g2 > common[w] + 1e-8:
            raise ArithmeticError("Gain nesting")
        models[str(w)] = {"gain2": g2, "order": order, "witness": lp.witness(data, w)}
    if any(a > b + 1e-8 for a, b in zip(separate, common, strict=True)):
        raise ArithmeticError("Panel nesting")
    stress = []
    last = common[-1]
    for spread in (0.0, 0.10, 0.20, 0.30):
        perturbed = d.collect(2, spread)
        lower, proof = lp.solve(perturbed, 60)
        if lower > last + 1e-8:
            raise ArithmeticError("Relaxation")
        last = lower
        cert["pixels2_" + str(round(100 * spread))] = proof
        stress.append(
            {"spread": spread, "lower": lower, "witness": lp.witness(perturbed)}
        )
    sensitivity = {}
    for name, alt in [
        ("overlap", d.collect(duplicate=True)),
        ("jump", d.collect(jump=True)),
        *[(f"omit{n}", d.collect(exclude=n)) for n in range(1, 6)],
    ]:
        sensitivity[name] = [lp.solve(alt, w)[0] for w in (0, 60)]
    r = {
        "pixels_sha256": sha256(d.src.PIXELS.read_bytes()).hexdigest(),
        "mae": "mg/min",
        "n": len(data.panel),
        "common": common,
        "separate": separate,
        "models": models,
        "stress": stress,
        "sensitivity": sensitivity,
    }
    return stable(r), cert


def verify(certificates):
    for name, cert in certificates.items():
        stress = name.startswith("pixels2_")
        data = d.collect(2, int(name.split("_")[1]) / 100) if stress else d.collect()
        lp.check(data, 60 if stress else int(name), cert)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    r, cert = analysis()
    for w in (0, 5, 15, 60):
        print(w, r["common"][w], r["separate"][w])
    print(r["sensitivity"])
    if args.check:
        if r != json.loads(RESULT.read_bytes()):
            raise SystemExit("Different results")
        prior = json.loads(CERT.read_bytes())
        if prior.keys() != cert.keys():
            raise SystemExit("Missing certificates")
        verify(prior)
    else:
        RESULT.write_text(json.dumps(r, indent=2, allow_nan=False) + "\n")
        CERT.write_text(json.dumps(cert, separators=(",", ":"), allow_nan=False) + "\n")


if __name__ == "__main__":
    main()
