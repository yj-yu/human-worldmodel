"""Export only the aggregate measurements and frozen EFFISAEM comparisons.

A negative change means a fall. The trial arms are not randomized or
compared here. Table 1 counts may use a different 10% boundary from the
Table 2 HbA1c groups. Each partition describes the same completers.
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import sys
from hashlib import sha256
from pathlib import Path

HERE = Path(__file__).parent
INITIAL = "3c70dc02b717a9167f6d0b98368274165453819f"
SCORED = "899188fa3839998658cc1fbf7bc77f1a9c8367d1"
DIGEST = {
    "baseline": "2225a096f0e20ba281ed53ff866cb6a8444d2937115c7f51d62e0a9aad67079f",
    "lock": "f191b055af7c270cc50bfbc1b4e09bcc110cc807cdf6e79af4ddc9b38049c39b",
    "outcomes": "2ff1d063558efa10660fb132edbed42072126587157124b8bc2d45680a38cbc2",
    "score": "2d87fab137c07e7945bf835f373c1bb99006e7a0e5ab0ef5f263437dfe131062",
    "cases": "5e5da6e83154b999b0459a49c75c5627f37eade7020af2081035a92da7630382",
    "bounds": "bf96192018b5112eee6378f935e6c9e5e618e64b0b2dcba2fceefd700a4f2f33",
}


def read():
    """The publication layer never recomputes or refits a prediction."""
    data = {}
    for key, expected in DIGEST.items():
        raw = (HERE / f"cohort_effisaem_{key}.json").read_bytes()
        if sha256(raw).hexdigest() != expected:
            raise ValueError(f"Check source or calculation changes in {key}")
        data[key] = json.loads(raw)
    outcome = data["outcomes"]
    if (
        outcome["lock"] != INITIAL
        or outcome["source"] != data["baseline"]["sha256"]
        or outcome["digest"] != DIGEST["lock"]
        or data["lock"]["baseline"] != DIGEST["baseline"]
        or data["bounds"]["baseline"] != DIGEST["baseline"]
        or data["cases"]["scores"] != DIGEST["score"]
        or data["score"]["inputs"]
        != {
            f"cohort_effisaem_{k}.json": DIGEST[k]
            for k in ("baseline", "lock", "outcomes")
        }
    ):
        raise ValueError("Different baseline, forecast or scoring release")
    return data


def cells(d):
    b = d["baseline"]
    parts = {
        "all": {"all": {"n": b["n"], "baseline": b["baseline"]["a1c"]}},
        **b["partitions"],
    }
    for part, groups in parts.items():
        for k, row in groups.items():
            yield (
                part,
                k,
                row,
                d["outcomes"]["a1c"][k],
                d["lock"]["main"]["groups"][k],
                d["score"]["cells"][k],
            )


def endpoints(d, axis, hold, radius="0.05"):
    r = d["lock"]["main"]["stress"][axis][hold][radius]
    return r["lower"]["gap"], r["upper"]["gap"]


def clinical(d, writer):
    writer.writerow(
        [
            "doi",
            "week",
            "partition",
            "cell",
            "n_table1",
            "baseline_hba1c_pct",
            "week12_hba1c_pct",
            "observed_change_pp",
            "reported_lower95_pp",
            "reported_upper95_pp",
            "forecast_10mg_change_pp",
            "prediction_minus_observed_pp",
            "centered_error_pp",
            "synthetic_effective_n",
            "model_auc_ss_ng_h_ml",
            "model_delta_fpg_mg_dl",
            "boundary_note",
            "forecast_commit",
        ]
    )
    for part, k, row, out, model, s in cells(d):
        writer.writerow(
            [
                d["baseline"]["doi"],
                d["lock"]["week"],
                part,
                k,
                row["n"],
                row["baseline"]["mean"],
                out["end"]["mean"],
                out["change"],
                out["lo"],
                out["hi"],
                model["a1c"],
                s["error"],
                s["centered_error"] if part != "all" else "",
                model["effective"],
                model["auc"],
                model["fpg"],
                "10 percent assigned high in Table 1 and middle in Table 2"
                if k in ("high_a1c", "mid_a1c")
                else "",
                INITIAL,
            ]
        )


def contrasts(d, writer):
    writer.writerow(
        [
            "doi",
            "week",
            "contrast",
            "first",
            "second",
            "observed_gap_pp",
            "forecast_gap_pp",
            "error_pp",
            "abs_error_pp",
            "zero_gap_abs_error_pp",
            "excess_abs_error_pp",
            "rounding_min_pp",
            "rounding_max_pp",
            "held_model_contrasts",
            "kl_radius_nats",
            "scenario_low_pp",
            "scenario_high_pp",
            "forecast_commit",
        ]
    )
    for axis, row in d["score"]["contrasts"].items():
        for hold in ("free", "fpg", "egfr", "both"):
            for rho in d["lock"]["main"]["stress"][axis][hold]:
                writer.writerow(
                    [
                        d["baseline"]["doi"],
                        d["lock"]["week"],
                        axis,
                        row["first"],
                        row["second"],
                        row["observed"],
                        row["prediction"],
                        row["error"],
                        row["absolute"],
                        row["equal_error"],
                        row["vs_equal"],
                        row["rounding"]["lo"],
                        row["rounding"]["hi"],
                        hold,
                        rho,
                        *endpoints(d, axis, hold, rho),
                        INITIAL,
                    ]
                )


REPORTS = {"12-week": clinical, "contrasts": contrasts}


def render(kind="12-week"):
    stream = io.StringIO(newline="")
    REPORTS[kind](read(), csv.writer(stream, lineterminator="\n"))
    return stream.getvalue()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--table", choices=REPORTS, default="12-week")
    flags = parser.parse_args()
    sys.stdout.write(render(flags.table))
