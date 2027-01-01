"""Build small, aggregate-only inputs for the glucose response experiments.

Archive keys for the external study are mapped by marker throughout.
The two later outcomes are in separate fields from all early-fit parameters.
See EXPOSURE_OGTT, EXPOSURE_DELAY, EXPOSURE_MIXTURE, EXPOSURE_CLAMP and
EXPOSURE_SHAPE for the original studies. EXPOSURE_RETURN and EXPOSURE_UPDATE
document transfer, changes, the extra reading and missed lows.
"""

from __future__ import annotations

import argparse
import json

from . import exposure_browser as b
from . import exposure_clamp as c
from . import exposure_mixture_score as ext
from . import exposure_return_score as back
from . import exposure_shape as shape
from . import exposure_update_score as update
from .exposure_train import simplify

f = ext.f
m = f.m
TARGET = b.TARGET.with_name("hwm_exposure_response_data.js")


def compact(models):
    return {k: [models[k][p] for p in ("rate", "k")] for k in f.METHODS}


def transport(model):
    return [model.threshold, model.width]


def audit_inputs():
    """Ship readings, early parameters and frozen gains. Recalculate scores in JS."""
    older = back.archive()
    new = update.archive()
    scored = b.load("update_score")
    if scored["sha256"] != update.SHA:
        raise ValueError("Check forecast update version")
    state = older["development"]["joint"]
    return {
        "dynamics": {k: v["params"] for k, v in state.items()},
        "arms": {
            name: {
                "study": v["study"],
                "y": v["early"] + back.fit.values(v["study"], back.LATER[name]),
                "fit": compact(v["mechanisms"]),
            }
            for name, v in older["fits"].items()
        },
        "pairs": back.CHANGES,
        "contrasts": back.PARALLEL,
        "updateTimes": update.fit.TIMES,
        "gain": new["gain"],
        "history": scored["historical"]["development_range"],
        "groups": {
            name: {
                "study": v["study"],
                "y": v["early"]
                + update.fit.convert(v["study"], name, update.LATER[name]),
                "margin": v["margin"],
            }
            for name, v in new["groups"].items()
        },
        "locks": [back.LOCK, update.LOCK],
    }


def portable():
    a = ext.dev.load()
    x = ext.archive()
    scores = b.load("mixture_score")
    if scores["hash"] != ext.SHA or scores["keys"] != ext.KEYS:
        raise ValueError("Check external trial marker mapping")
    oral = b.load("ogtt")
    _, (main, low), _ = c.setup()
    visits = b.load("shape")
    training = visits["learner"]
    transfer = b.load("drift")["outcomes"]
    readings = c.obs.readings()
    start = 2 * f.OFFSET
    end = start + 481
    return simplify(
        {
            "times": f.TIMES,
            "audit": audit_inputs(),
            "study": {
                "median": {
                    k: {"y": ext.dev.OBS[k], "fit": compact(a[k]["main"])} for k in a
                },
                "external": {
                    k: {"y": scores["observed"][k], "fit": compact(x[k]["models"])}
                    for k in x
                },
            },
            "tau": f.TAU,
            "relax": f.RELAX,
            "duration": f.DURATION,
            "weight": ext.fit.learn(),
            "bounds": scores["pooled_bounds"],
            "flips": scores["early_pooled_flips"],
            "oral": {
                "settings": oral["protocol"],
                "drink": m.DRINK,
                "observed": oral["observations"],
                "fit": {k: [z["k"], z["fraction"]] for k, z in oral["history"].items()},
                # Different linear solvers disagree by ~2e-11 ng/mL after
                # thousands of matrix products. Only quantize exported
                # traces. Keep the steady-state calculation at full precision.
                "cp": simplify(m.exposure(steps=2)[0][start:end], n=7),
                "clearance": simplify(
                    m.exposure(m.RATIO, "clearance", steps=2)[0][start:end], n=7
                ),
            },
            "kidney": {
                "base": transport(main),
                "low": transport(low),
                "reference": main.reference,
                "background": main.background,
                "power": training["fits"]["graded"]["power"],
                "load": c.LOAD,
                "unit": c.UNIT,
                "windows": c.WINDOWS["collection"],
                "groups": {
                    k: {
                        "y": {arm: row[:4] for arm, row in readings[k].items()},
                        "table": {
                            z: c.obs.TABLE[k][z]
                            for z in ["fasting", "gfr", "steps_n", "total_n", "total_g"]
                        },
                        "borrowed": transport(
                            shape.threshold(training["baseline"][target])
                        ),
                    }
                    for k, target in zip(c.obs.GROUPS, shape.d.GROUPS, strict=True)
                },
            },
            "targets": visits["glucose"],
            "visits": {
                k: {
                    "y": {key: v[k] for key, v in visits["observed"].items()},
                    "pred": {
                        **{
                            key: visits["forecasts"][k][key]
                            for key in (*shape.FITS, "hold")
                        },
                        **{
                            key: transfer[k]["curves"][key]
                            for key in ("updated", "constant", "matched")
                        },
                    },
                }
                for k in shape.d.GROUPS
            },
            "versions": {
                "median": ext.dev.FIT,
                "external": ext.FROZEN,
                "shape": visits["plan"],
                "area": oral["plan"],
            },
        },
        n=11,
    )


def render():
    return (
        "// Generated by tools.evidence.exposure_response. Published group data and model coefficients.\n"
        "(globalThis.HWMStudio ||= {}).ExposureResponseData = Object.freeze("
        + json.dumps(portable(), separators=(",", ":"), allow_nan=False)
        + ");\n"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    if parser.parse_args().check:
        if TARGET.read_text() != render():
            raise SystemExit("Stale glucose study inputs")
    else:
        TARGET.write_text(render())
    print(TARGET.name, TARGET.stat().st_size)
