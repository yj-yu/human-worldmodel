"""Read Marie et al. (2025) Table S1 in memory and re-fit by volunteer.

Only aggregates leave this module's scoring pipeline. The public report
contains no linked visit records or identifiers. See EXPOSURE_PET_PLAN.md.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import statistics
import subprocess
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE / "exposure_pet.json"
URL = "https://pmc-oa-opendata.s3.amazonaws.com/PMC12144993.1/mmc1.pdf"
SHA = "adc2e145e7a17507e6b4392662b1fb0adea15596e6d9792d634a2e9dac3e1354"
DOI = "10.1016/j.apsb.2025.03.030"
REGIONS = (
    "blood",
    "liver",
    "kidney",
    "spleen",
    "myocardium",
    "pancreas",
    "brain",
    "muscle",
)
FRACTION, WINDOW = 0.021, 29.5
BUDGET = "label_budget"
REPLACE = "replace_liver"
BEFORE = ("unchanged", "second_mean", "paired_change", "blood_change", BUDGET)
GIVEN = ("same_partition", REPLACE, "pool_partition", "change_partition")
METHODS = BEFORE + GIVEN


def read_supplement(pdf: Path, engine="poppler"):
    if hashlib.sha256(pdf.read_bytes()).hexdigest() != SHA:
        raise ValueError("Unexpected supplement bytes")
    if engine == "poppler":
        page = subprocess.run(
            [
                "pdftotext",
                "-enc",
                "UTF-8",
                "-raw",
                "-f",
                "5",
                "-l",
                "5",
                str(pdf.resolve()),
                "-",
            ],
            capture_output=True,
            check=True,
        ).stdout.decode()
    elif engine == "mupdf":
        import pymupdf

        with pymupdf.open(pdf) as doc:
            page = doc[4].get_text()
    else:
        raise ValueError("Unknown extraction")
    return parse(page)


def parse(page):
    """Parse the printed order. Read labels and numbers separately from the caption."""
    rows = page.replace("−", "-").split()
    header = [s.capitalize() for s in REGIONS + REGIONS[1:]]
    start = rows.index("M<30y")
    if rows[start - len(header) : start] != header:
        raise ValueError("Table S1 column order")
    pairs = []
    exams = 0
    counts = []
    delta = []
    flags = []
    for i in range(1, 17):
        if rows[start] in ("M<30y", "M>50y", "F>50y"):
            start += 1
        if rows[start] != str(i) or rows[start + 1] != "Baseline":
            raise ValueError("Table S1 row order")
        start += 1
        pair = []
        for condition in ("Baseline", "Rifampicin"):
            if start >= len(rows) or rows[start] != condition:
                break
            vals = rows[start + 1 : start + 17]
            if len(vals) != 16:
                raise ValueError("Table S1 column count")
            start += 17
            exams += 1
            x = np.array([np.nan if s == "-" else float(s) for s in vals])
            areas = x[1:9]
            kp = x[9:]
            if not np.isfinite(areas[:3]).all() or np.nanmin(areas) <= 0:
                raise ValueError("Missing or nonpositive area")
            pair.append(areas)
            for col, (a, k) in enumerate(zip(areas[1:], kp, strict=True), 1):
                if not np.isfinite(a):
                    if np.isfinite(k) and k != 0:
                        raise ValueError("Ratio without area")
                    counts.append(REGIONS[col])
                    continue
                b = areas[0]
                # Allow each area and ratio to vary by half a last place.
                da, db, dk = (
                    0.5 * 10 ** (-len(v.partition(".")[2]))
                    for v in (vals[col + 1], vals[1], vals[col + 8])
                )
                if not np.isfinite(k):
                    raise ValueError("Missing partition")
                delta.append(float(abs(k - a / b)))
                if k + dk < (a - da) / (b + db) or k - dk > (a + da) / (b - db):
                    flags.append(REGIONS[col])
        if len(pair) == 2:
            pairs.append(pair)
    if start != len(rows) or exams != 26 or len(pairs) != 10:
        raise ValueError("Unexpected table size")
    return np.array(pairs), {
        "scans": exams,
        "paired": len(pairs),
        "ratios": len(delta),
        "max_ratio_discrepancy": max(delta),
        "outside_rounding": flags,
        "missing": counts,
    }


def check(x):
    if x.ndim != 3 or x.shape[1:] != (2, len(REGIONS)) or len(x) < 4:
        raise ValueError("Need multiple two-visit studies")
    if np.isinf(x).any() or np.any(x <= 0) or np.isnan(x[:, :, :2]).any():
        raise ValueError("Positive tracer areas and both primary outcomes required")
    if np.min(np.isfinite(x).all(axis=1).sum(axis=0)) < 3:
        raise ValueError("Too few pairs")


def gmean(x):
    return np.exp(np.nanmean(np.log(x), axis=0))


def learn(train):
    """Each tissue's training contrasts use only complete pairs."""
    check(train)
    available = np.isfinite(train).all(axis=1)
    a, b = (np.where(available, train[:, j, :], np.nan) for j in range(2))
    k0, k1 = a / a[:, [0]], b / b[:, [0]]
    return {
        "second": gmean(b),
        "paired": gmean(b / a),
        "pooled": gmean(k1),
        "delta": gmean(k1 / k0),
    }


def replacement(baseline, q):
    k = baseline / baseline[0]
    k[1] = q
    return k


def predict_baseline(baseline, theta, f=FRACTION, W=WINDOW):
    """No follow-up data enter these predictions, including blood."""
    if f <= 0 or W <= 0 or not np.isfinite(f + W):
        raise ValueError("Invalid budget")
    v = (W - f * baseline[1]) / baseline[0]
    if not v > 0:
        raise ValueError("Infeasible background coefficient")
    q = theta["pooled"][1]
    new_b = W / (v + f * q)
    out = {
        "unchanged": baseline.copy(),
        "second_mean": theta["second"].copy(),
        "paired_change": theta["paired"] * baseline,
        "blood_change": theta["paired"][0] * baseline,
        BUDGET: new_b * replacement(baseline, q),
    }
    for p in (out[BUDGET], baseline):
        if not math.isclose(v * p[0] + f * p[1], W, rel_tol=1e-11):
            raise ArithmeticError("Label balance")
    return out


def predict_with_blood(baseline, blood, theta):
    """Second-visit blood is an input. Never give it a prediction score."""
    if not blood > 0 or not math.isfinite(blood):
        raise ValueError("Positive follow-up blood required")
    k0 = baseline / baseline[0]
    return {
        "same_partition": blood * k0,
        REPLACE: blood * replacement(baseline, theta["pooled"][1]),
        "pool_partition": blood * theta["pooled"],
        "change_partition": blood * k0 * theta["delta"],
    }


def crossfit(pairs, f=FRACTION, W=WINDOW):
    check(pairs)
    pred = {k: [] for k in METHODS}
    for j, (baseline, post) in enumerate(pairs):
        train = np.delete(pairs, j, axis=0)
        theta = learn(train)
        values = predict_baseline(baseline, theta, f, W)
        values.update(predict_with_blood(baseline, post[0], theta))
        for k, v in values.items():
            pred[k].append(v)
    return {k: np.stack(v) for k, v in pred.items()}


def describe_changes(before, after):
    pct = (after / before - 1) * 100
    return {
        "baseline": float(before.mean()),
        "followup": float(after.mean()),
        "n": len(before),
        "increase": int((after > before).sum()),
        "decrease": int((after < before).sum()),
        "change_pct": float(np.mean(pct)),
        "sd_pct": float(np.std(pct, ddof=1)),
        "geometric_change": float(gmean(after / before)),
    }


def metrics(before, post, hat):
    if not np.isfinite(hat).all() or np.min(hat) <= 0:
        raise ValueError("Incomplete prediction")
    err = np.log(hat / post)
    same = np.sign(hat - before) == np.sign(post - before)
    return {
        "n": len(post),
        "mean": float(hat.mean()),
        "change_pct": float(np.mean(100 * (hat / before - 1))),
        "mae": float(np.mean(abs(hat - post))),
        "factor": float(np.exp(np.mean(abs(err)))),
        "log_bias": float(err.mean()),
        "correct": int(same.sum()),
        "within_factor_125": int((abs(err) <= math.log(1.25)).sum()),
    }


def score(pairs, f=FRACTION, W=WINDOW):
    predictions = crossfit(pairs, f, W)
    result = {}
    for k, hats in predictions.items():
        by_region = {}
        for j, r in enumerate(REGIONS):
            if not j and k in GIVEN:
                continue
            z = pairs[:, :, j]
            use = np.isfinite(z).all(axis=1)
            by_region[r] = metrics(z[use, 0], z[use, 1], hats[use, j])
        all_tissue = [by_region[r] for r in REGIONS[1:]]
        by_region["tissues"] = {
            "n": sum(item["n"] for item in all_tissue),
            "factor": float(gmean([item["factor"] for item in all_tissue])),
            "log_bias": statistics.mean(item["log_bias"] for item in all_tissue),
            "mae": statistics.mean(item["mae"] for item in all_tissue),
            "correct": sum(item["correct"] for item in all_tissue),
            "within_factor_125": sum(item["within_factor_125"] for item in all_tissue),
        }
        result[k] = by_region
    return result


def diagnostics(pairs):
    reference = {}
    for j, r in enumerate(REGIONS):
        z = pairs[:, :, j]
        use = np.isfinite(z).all(axis=1)
        reference[r] = describe_changes(*z[use].T)
        if j:
            reference[r]["partition"] = describe_changes(*(z[use] / pairs[use, :, 0]).T)
    return reference


def stability(pairs, f, W):
    b, l = pairs[:, :, 0], pairs[:, :, 1]
    v = (W - f * l) / b
    residual = v[:, 0] * b[:, 1] + f * l[:, 1] - W
    return {
        "f": f,
        "W": W,
        "minimum_v": float(v.min()),
        "v": describe_changes(*v.T),
        "measured_followup_budget_mean_error_min": float(residual.mean()),
        "measured_followup_budget_mae_min": float(np.mean(abs(residual))),
        "measured_followup_budget_rmse_min": float(np.mean(residual**2) ** 0.5),
        "measured_followup_over_budget": int((residual > 0).sum()),
    }


def compare(scores, a, b, outcomes):
    return {r: scores[a][r]["factor"] - scores[b][r]["factor"] for r in outcomes}


def report(pairs, extraction):
    check(pairs)
    scores = score(pairs)
    fewer = [score(np.delete(pairs, j, axis=0)) for j in range(len(pairs))]
    contrasts = {}
    for a, bs, outcomes in [
        (BUDGET, ["second_mean", "paired_change"], ("blood", "liver", "tissues")),
        (REPLACE, ["same_partition", "paired_change"], ("liver", "tissues")),
    ]:
        contrasts[a] = {}
        for b in bs:
            full = compare(scores, a, b, outcomes)
            delete = [compare(v, a, b, outcomes) for v in fewer]
            contrasts[a][b] = {
                r: {
                    "full": full[r],
                    "remove_min": min(z[r] for z in delete),
                    "remove_max": max(z[r] for z in delete),
                    "n_wins": sum(z[r] < 0 for z in delete),
                }
                for r in outcomes
            }
    passed = {}
    for a, cs in contrasts.items():
        passed[a] = all(
            d["full"] < 0 and (a != BUDGET or d["remove_max"] < 0)
            for row in cs.values()
            for d in row.values()
        )
    budgets = []
    for f, W in [
        (FRACTION, WINDOW),
        (0.016, WINDOW),
        (0.026, WINDOW),
        (FRACTION, 27),
        (FRACTION, 30),
    ]:
        x = stability(pairs, f, W)
        x["factors"] = {r: v["factor"] for r, v in score(pairs, f, W)[BUDGET].items()}
        budgets.append(x)
    return {
        "source": DOI,
        "archive": SHA,
        "license": "CC BY 4.0",
        "plan": "15fed2ef",
        "extraction": extraction,
        "observed": diagnostics(pairs),
        "scores": scores,
        "contrasts": contrasts,
        "passes": passed,
        "budgets": budgets,
    }


def format_report(data):
    def convert(x):
        if isinstance(x, float):
            return round(x, 9) or 0.0
        if isinstance(x, list):
            return [convert(t) for t in x]
        if isinstance(x, dict):
            return {k: convert(v) for k, v in x.items()}
        return x

    return (
        json.dumps(convert(data), ensure_ascii=False, allow_nan=False, indent=2) + "\n"
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "supplement", type=Path, help="Original mmc1.pdf (keep outside the repository)"
    )
    parser.add_argument(
        "--cross-read", action="store_true", help="Check Poppler against PyMuPDF"
    )
    parser.add_argument("--write", action="store_true")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    pairs, source = read_supplement(args.supplement)
    if args.cross_read:
        other, other_source = read_supplement(args.supplement, "mupdf")
        if not np.array_equal(pairs, other, equal_nan=True) or source != other_source:
            raise ValueError("Extraction mismatch")
    data = report(pairs, source)
    out = format_report(data)
    if args.write:
        OUT.write_text(out, encoding="utf-8")
    if args.check and out != OUT.read_text(encoding="utf-8"):
        raise SystemExit("Aggregate scores have changed")
    print(source)
    print("region", *REGIONS, "tissues")
    for k, v in data["scores"].items():
        print(
            k,
            " ".join(
                f"{v[r]['factor']:.4f}" if r in v else "—"
                for r in (*REGIONS, "tissues")
            ),
        )
    print(data["passes"])


if __name__ == "__main__":
    main()
