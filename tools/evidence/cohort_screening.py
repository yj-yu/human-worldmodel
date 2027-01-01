"""A later survey check of joint numerical eligibility for ten designs.

See EXPOSURE_COHORT_SCREENING_PLAN.md. No participant records, predictions
or masked PSU statistics are persisted. Survey and model errors are separate.
"""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

import numpy as np

from human_worldmodel.trials import generator as g
from human_worldmodel.trials import screening as s

from . import cohort_baselines as b
from . import cohort_fasting_score as paired
from . import cohort_forecast as f
from . import cohort_validation as locked
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")
PLAN = OUT.with_name("EXPOSURE_COHORT_SCREENING_PLAN.md")
HASH = "93f07e6fcfadbfb34ec6d46b4369604ebcb0ef6365d5a66cf8b690600ed1cc0f"
SEEDS = (240311, 240312)
DRAWS = 512
SIZE = 200000
METHODS = ("joint", "pooled", "independent", "empirical", "fresh", "rounded")
BASELINES = ("pooled", "independent", "empirical")


def verify():
    locked.verify()
    if sha256(PLAN.read_bytes()).hexdigest() != HASH or tuple(s.PRESETS) != b.PRIMARY:
        raise ValueError("Screening plan changed")
    for k in b.PRIMARY:
        p = b.STUDIES[k]
        limits = s.make(k).record()["ranges"]
        if (
            limits["age"] != list(p.age)
            or limits["bmi"] != list(p.bmi)
            or limits["egfr"] != [p.min_gfr, 135]
            or limits["fpg"] != [75, p.max_fpg]
            or limits["a1c"] != [p.a1c[0], min(10.5, p.a1c[1])]
            or limits["duration"] != [0, 59]
            or (k in s.OPEN) != (k in ("NCT02589639", "NCT03351478"))
        ):
            raise ValueError("Different eligibility rules")


def fields(d, fast):
    return {
        k: d[k].to_numpy() for k in (*s.KEYS, "female", "group") if fast or k != "fpg"
    }


def scores(rows):
    def losses(key):
        return np.array([row["models"][key]["delta"] for row in rows.values()])

    err = np.abs(losses("joint"))
    out = {}
    for key in METHODS:
        x = losses(key)
        out[key] = {
            "mae": np.mean(abs(x)),
            "max": np.max(abs(x)),
            "signed": np.mean(x),
            "joint_closer": int((err < abs(x)).sum()),
        }
    return out


def gate(blocks):
    return all(
        blocks[str(seed)]["scores"]["joint"]["mae"]
        < blocks[str(seed)]["scores"][key]["mae"]
        for seed in SEEDS
        for key in BASELINES
    )


def block(train, frame, units, unconditional, fast):
    from . import cohort_survey as survey

    if fast:
        frame = survey.fasting(frame)
        train = survey.fasting(train)
    observed = fields(frame, fast)
    earlier = fields(train, fast)
    w = survey.weights(frame, fast)
    v = survey.weights(train, fast)
    n = len(frame)
    expected = locked.load()
    if n != expected["fasting" if fast else "n"] or len(train) != (
        707 if fast else 1547
    ):
        raise ValueError("Unexpected frame")
    protocols = [k for k in b.PRIMARY if fast or b.STUDIES[k].max_fpg >= 260]
    idx = np.repeat(np.arange(n), DRAWS)
    demo = {k: observed[k][idx] for k in ("age", "female", "group")}

    def assess(seed):
        z = g.normals(g.uniforms(seed, DRAWS * n))[:, :6]
        generated = {
            mode: {**demo, **g.condition(**demo, innovations=z, mode=mode)}
            for mode in g.MODES
        }
        records = {}
        for study in protocols:
            rule = s.make(study)
            truth = rule.keep(observed)

            def prob(mask):
                return mask.reshape(n, DRAWS).mean(axis=1)

            values = {mode: prob(rule.keep(x)) for mode, x in generated.items()}
            values["rounded"] = prob(
                s.make(study, reported=True).keep(generated["joint"])
            )
            values["empirical"] = np.full(n, v @ rule.keep(earlier).astype(float))
            values["fresh"] = np.full(n, np.mean(rule.keep(unconditional)))
            models = {}
            for name in METHODS:
                prediction = values[name]
                # Work in percentage points, estimating only the later survey component.
                err = paired.design_difference(
                    frame, units, w, 100 * (prediction - truth)
                )
                models[name] = {"pass_pct": 100 * (w @ prediction), **err}
            records[study] = {
                "observed_pct": 100 * (w @ truth.astype(float)),
                "models": models,
            }
        return {"studies": records, "scores": scores(records)}

    return {
        "n": n,
        "training": len(train),
        "effective": survey.effective(w),
        **{str(seed): assess(seed) for seed in SEEDS},
    }


def evaluate(folder):
    from . import cohort_survey as survey

    verify()
    fresh = g.generate(SIZE, seed=240313)
    for key in b.PRIMARY:
        if not np.array_equal(f.eligible(fresh, key), s.make(key).keep(fresh)):
            raise ValueError("Changed eligibility")
    training = survey.train(folder)
    frame, units = survey.cycle_block(folder, "L", design=True)
    primary = block(training, frame, units, fresh, True)
    main = block(training, frame, units, fresh, False)
    return simplify(
        {
            "plan": HASH,
            "generator": locked.GENERATOR,
            "draws": DRAWS,
            "passes": gate(primary),
            "fasting": primary,
            "exam": main,
        },
        7,
    )


def read():
    verify()
    record = json.loads(OUT.read_bytes())
    if (
        record["plan"] != HASH
        or record["generator"] != locked.GENERATOR
        or record["passes"] != gate(record["fasting"])
    ):
        raise ValueError("Stale screening results")
    return record


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("folder", type=Path)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    record = evaluate(args.folder)
    if args.write:
        OUT.write_text(json.dumps(record, indent=2, allow_nan=False) + "\n")
    if read() != record:
        raise ValueError("Screen results changed")
    print("Pass", record["passes"])
    for name in ("fasting", "exam"):
        for seed in SEEDS:
            print(
                name,
                seed,
                {
                    k: round(v["mae"], 3)
                    for k, v in record[name][str(seed)]["scores"].items()
                },
            )
