"""Exploratory decomposition of gain and timing, using already frozen coefficients."""

from __future__ import annotations

import argparse
import json
import numpy as np

from . import occipital as m, occipital_extra as extra, occipital_score as score

OUTPUT = m.HERE / "occipital_components.json"


def calculate():
    raw = m.read()
    if m.digest(m.LOCK) != score.PREDICTIONS:
        raise ValueError("Unexpected training parameters")
    frozen = json.loads(m.LOCK.read_text(encoding="utf8"))
    second = json.loads(score.TARGETS.read_text(encoding="utf8"))
    third = extra.calculate()
    if m.digest(score.TARGETS) != json.loads(score.RESULTS.read_text(encoding="utf8"))["targetSha256"]:
        raise ValueError("Unexpected reading ledger")
    inputs = {}
    for key in m.GROUPS[:3]:
        source = raw["hwang17"]
        inputs[key] = (*m.inputs(raw, key), m.values(source[key]["brainY"], source["brainAxis"]))
    inputs["t1d"] = (tuple(extra.SOURCE["plasmaMin"]), np.array(third["plasma"]), np.array(third["change"]))
    for week in score.VISITS:
        y = score.visit_curves(second, week)["ticks"]
        for scale in m.SCALE:
            inputs[week + ("Times10" if scale == "times10" else "")] = (*m.inputs(raw, week, scale), y)
    results = {}
    for clock, records in frozen["clocks"].items():
        rows = {}
        for key, (t, p, y) in inputs.items():
            combinations = {}
            for form in ("instant", "lag"):
                index = np.flatnonzero(m.GRID[form] == records[form]["minutes"])
                for gain in ("instant", "lag"):
                    params = index, np.array([records[gain]["gain"]])
                    curve = m.predict(t, p, params, form, clock)[0]
                    combinations[form + "_" + gain] = score.errors(curve, y)
            rows[key] = combinations
        results[clock] = rows
    return score.rounded(
        {
            "modelSha256": score.PREDICTIONS,
            "columns": "response form, then source of the gain. No new fits.",
            "pairedAlignment": "ticks",
            "clock": results,
        }
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    data = calculate()
    m.save(OUTPUT, data, parser.parse_args().check)
    for group, r in data["clock"]["windows"].items():
        print(
            group,
            *[
                f"{r[b][k] - r[a][k]:+.4f}"
                for a, b in (("instant_instant", "lag_instant"), ("lag_instant", "lag_lag"))
                for k in ("early", "late")
            ],
        )
