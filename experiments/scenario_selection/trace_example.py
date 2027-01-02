"""Reconstruct the synthetic chart example without a browser or clinical CSV."""

import numpy as np
from human_worldmodel.trials import stroke, stroke_population
from tools.evidence import cohort_stroke_score


def trace():
    par, _ = cohort_stroke_score.artifacts()
    row = stroke_population.generate(par["enrollment"], n=2, seed=84725021)[1]
    # The structured meaning of the two example sentences, in English and
    # Korean. This verifies the update and prognosis after parsing.
    edit = {"age": 68, "female": 1, "sbp": 180, "af": 1, "arm": 1, "leg": 1, "alert": 0}
    updated = row.copy()
    for name, v in edit.items():
        updated[stroke.COLUMNS.index(name)] = v
    changed = [k for j, k in enumerate(stroke.COLUMNS) if row[j] != updated[j]]
    if changed != ["age", "female", "sbp", "af"]:
        raise ValueError("Check the synthetic input and update")

    def state(x, alive):
        return stroke_population.states(par["outcomes"], x[None, :], alive14=alive)[0]

    values = np.stack([state(row, False), state(updated, False), state(updated, True)])
    assert np.allclose(values.sum(axis=1), 1, atol=1e-14, rtol=0)
    assert np.array_equal(
        np.round(values[:, :3].sum(axis=1) * 100, 1), [42.2, 47.0, 45.4]
    )
    return {
        "seed": 84725021,
        "index": 1,
        "synthetic": True,
        "original": dict(zip(stroke.COLUMNS, row.tolist(), strict=True)),
        "set": edit,
        "changed": changed,
        "outcome_order": list(stroke.STATES),
        "states": np.round(values, 10).tolist(),
        "risk": np.round(values[:, :3].sum(axis=1), 10).tolist(),
    }
