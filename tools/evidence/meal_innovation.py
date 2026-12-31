"""Single-summary pulse updates. Aggregate outputs only, no raw records."""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np

from . import meal_heart_transfer as external
from . import meal_innovation_score as measure
from .meal_flow import sanitize
from .meal_heart import export, stability
from .meal_heart_data import panel, read
from .meal_heart_transfer_data import read_site
from .meal_innovation_fit import PENALTY, PLAN, Batch, fit

ROOT = Path(__file__).parent
COEF = ROOT / "meal_innovation_fit.json"
RESULT = ROOT / "meal_innovation_results.json"
SOURCES = {
    "cgmacros": "10.13026/3z8q-x658",
    "brno": "10.13026/hv8f-3w60",
    "duke": "10.13026/aw6y-fc44",
}


def train(path):
    rows, counts = read(path)
    d = Batch.from_panel(panel(rows))
    model, stats = fit(d)
    frozen, _ = external.locked()
    for key in ("ridge", "context"):
        if sanitize(model[key]) != frozen[key]:
            raise ArithmeticError("Different initial fit")
        model[key] = frozen[key]
    model = sanitize(model)
    model.update(
        plan=PLAN,
        penalty=PENALTY,
        license="CC BY-NC-SA 4.0",
        source=SOURCES["cgmacros"],
        inputs=frozen["inputs"],
        horizons=frozen["horizons"],
    )
    print("Pooled model finished", flush=True)

    def progress(k):
        if k % 5 == 0:
            print(k, "held-person fits complete", flush=True)

    forecasts, checks = measure.cross(d, fit, progress=progress)
    scores = measure.score(d, d.person, forecasts)
    scores["screen"] = counts
    scores["training"] = {"pooled": stability(stats), "heldOut": stability(checks)}
    return model, scores


def evaluate(model, samples, **filters):
    rows, screen = external.eligible(samples, **filters)
    if not rows:
        return {"screen": screen}
    person, session, time, food, b, y = map(np.asarray, zip(*rows, strict=True))
    x = external.forecast_features(time, b, food)
    d = Batch(person, x, y - b[:, None])
    forecasts = measure.issue(model, d)
    return {"screen": screen, **measure.score(d, session, forecasts)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ["archive", "brno", "duke"]:
        parser.add_argument(key, type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    model, training = train(args.archive)
    result = {"plan": PLAN, "sources": SOURCES, "cgmacros": training}
    print("cgmacros", sanitize(training["30"]["primary"]), flush=True)
    for site in ("brno", "duke"):
        samples, counts = read_site(getattr(args, site), site)
        items = {"screen": counts, "main": evaluate(model, samples)}
        print(site, sanitize(items["main"]["30"]["primary"]), flush=True)
        for key in ("long", "strict", "anytime", "narrow"):
            items[key] = evaluate(model, samples, **{key: True})
        result[site] = items
    export(COEF, model, args.check)
    export(RESULT, sanitize(result), args.check)
    print("Replayed all sites.", flush=True)


if __name__ == "__main__":
    main()
