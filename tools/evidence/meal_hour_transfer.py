"""Check the committed mixed-meal fit outside Brno. No training API is called."""

from __future__ import annotations

import argparse
import json
from collections import Counter
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import meal_hour_data as data
    from . import meal_hour_model as m
    from . import meal_hour_score as score
    from . import sensor_train as records
else:
    import meal_hour_data as data
    import meal_hour_model as m
    import meal_hour_score as score
    import sensor_train as records

LOCK = "3b3a1872f04f82ed7db527db2bd74a5776886acf"
FIT = "ae30f14bc8ed42e783c34909e1b97ac4239c6070416e7fb4df724a4a84c82935"
DEV = "672264da50ba26b80da5bc167a4a1f27d447f44bc20e1cedf4f5e2952ddb6d5a"


def frozen():
    raw = m.FIT.read_bytes()
    if sha256(raw).hexdigest() != FIT:
        raise ValueError("Expected the frozen Brno coefficients and radii")
    model = json.loads(raw)
    if (
        model["manifest"] != data.source.MANIFEST
        or model["files"] != data.sim.FILES
        or any(model[k] != v for k, v in m.SPEC.items())
        or set(model["radius"]) != set(m.RULES)
    ):
        raise ValueError("Different study settings")
    return model


def evaluate(model, cases, *, stress=False):
    fits = model["weights"]
    radii = dict(model["radius"])
    b = cases.reference
    point = m.both(fits, cases.received, b)
    late = None
    if not stress:
        available = cases.available
        late = m.both(fits, cases.delayed[available], b[available])
        point["bath_30"], radii["bath_30"], late["bath_30"] = data.bath_baseline(cases)
    return score.reports(cases, point, radii, late)


def bath(directory, download=False):
    _, sensor = data.sim.source.read(directory, download)
    change = (sensor[:, :, 1:] - sensor[:, :, :1]).reshape(-1, 8)
    body = np.tile(data.sim.bath(), (len(sensor), 1))
    return data.Meals(
        np.repeat(np.arange(len(sensor)), sensor.shape[1]),
        body,
        change[:, [0, 1, 3]],
        change[:, -1],
        np.full((len(body), 3), np.nan),
    )


def run(duke, hall, fruit, download=False):
    model = frozen()
    if hall.resolve().is_relative_to(data.sim.ROOT):
        raise ValueError("Use a private Hall directory outside the repository")
    if download:
        records.study.duke.release(duke, True)
    report = {**m.SPEC, "commit": LOCK, "fit": FIT}
    for name, dataset, path, digest, expected in [
        ("duke", records.duke, duke, records.study.duke.SUMS, 150),
        ("hall", records.stanford, hall, records.transfer.S6, 120),
    ]:
        counts = Counter()
        cases = data.select(dataset(path, counts))
        if len(cases.ids) != expected or counts["included"] != expected:
            raise ValueError("Different eligibility from the first 30 minutes")
        report[name] = {
            "source": digest,
            "flow": dict(counts),
            **evaluate(model, cases),
        }
    stress = bath(fruit, download)
    report["bath"] = {
        "source": data.sim.source.WORKBOOK,
        **evaluate(model, stress, stress=True),
    }
    return report


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("duke", type=Path)
    p.add_argument("hall", type=Path)
    p.add_argument("bath", type=Path)
    p.add_argument(
        "--download", action="store_true", help="Fetch missing Duke and Bath inputs"
    )
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    report = run(args.duke, args.hall, args.bath, args.download)
    score.dump(m.EXT, report, args.check)
    for site in ("duke", "hall", "bath"):
        data_set = report[site]["all"]
        print(
            site,
            data_set["people"],
            data_set["meals"],
            score.rounded(data_set["paired"]["residual_60_vs_residual_30"]["mae"]),
        )


if __name__ == "__main__":
    main()
