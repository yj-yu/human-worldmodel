"""Fit aggregate, coupled sweat-to-fabric responses. See GARMENT_PROTOCOL.md.

Raccuglia et al. (2018), 10.1007/s00421-018-3941-9, tables 1–3.
Jerkovic et al. (2025), 10.3390/ma18112655, table 5.
Both CC BY 4.0. Only regional means and summary statistics enter the fit.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import math
import xml.etree.ElementTree as ET
from pathlib import Path
from statistics import fmean

PROTOCOL = "a5070f57c15340c56342f852bf275f1cef5c09b7"
DIR = Path(__file__).resolve().parent
ASSET = DIR.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_garment_data.js"
DATA = DIR / "garment_regions.csv"
SCORES = DIR / "garment_results.json"
RUN = "cf32591b5c4b0e94f7576707a828f8c5611dd830f3794922a965080617055933"
DRY = "4a325f8e34096cdb7343e43c23c9f5b412a6bbb67971f6243cebca642998fff0"

SITES = (
    "Collar",
    "Shoulders",
    "Sleeves front",
    "Chest medial",
    "Chest lateral",
    "Abdomen medial",
    "Abdomen lateral",
    "Low end front",
    "Upper back",
    "Sleeve back",
    "Medial mid-back",
    "Lateral mid-back",
    "Medial lower-back",
    "Lateral lower-back",
    "Low end back",
)
PAIRED = {1, 2, 4, 6, 9, 11, 13}
MATERIAL = {"cotton": (0.55, 381), "polyester": (0.46, 368)}
Q = 1083 / 50
MINUTES = (10, 20, 30, 40, 50)
VARIANTS = ("linear", "drying", "memory")
CHAMBER = (27.2, 49.7, 1.5)


def tables(path: Path, digest: str):
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != digest:
        raise ValueError(f"Review source revision before processing {path}")
    return [
        [
            [" ".join("".join(c.itertext()).split()) for c in row]
            for row in table.findall(".//tbody/tr")
        ]
        for table in ET.fromstring(raw).findall(".//table-wrap")
    ]


def extract(directory: Path) -> str:
    run = tables(directory / "PMC6153606.xml", RUN)
    dry = tables(directory / "PMC12155929.xml", DRY)[4]
    if [dry[i][9] for i in (0, 2, 4, 5)] != ["66.3", "2.3", "0.842", "9.1"]:
        raise ValueError("Check heated cylinder column")
    result = io.StringIO()
    write = csv.writer(result, lineterminator="\n").writerow
    write(
        ["fabric", "site", "one_area_m2", "panels"]
        + [f"{label}_{t}min_g_m2" for label in ("mean", "sd") for t in MINUTES]
    )
    for index, (name, params) in enumerate(MATERIAL.items()):
        spec = run[0][index]
        if spec[0] != "100% " + name or (float(spec[2]), int(spec[-1])) != params:
            raise ValueError("Check cloth specification")
        for i, (row, site) in enumerate(zip(run[index + 1], SITES, strict=True)):
            if len(row) != 27 or row[0] != site:
                raise ValueError(f"Check {site} in {name}")
            area = row[1]
            if index == 0 and i == 6 and area == "0 029" and run[2][i][1] == "0.029":
                area = "0.029"
            write([name, site, area, 2 if i in PAIRED else 1, *row[5::5], *row[6::5]])
    return result.getvalue()


def transport(temp, rh, speed):
    def vapor(t):
        return 0.6116441 * 10 ** (7.5911386 * t / (t + 240.7263))

    h = 3.1 if speed <= 0.2 else 8.3 * speed**0.6
    return max(0, vapor(35) - vapor(temp) * rh / 100) / (0.01 + 1 / (16.5 * h * 1.06))


def response(k, tau):
    """Unit gain at the chamber rate, before capacity limits.

    The drive is constant here. The browser updates a half-step twice
    each minute to allow an arbitrary series of activities and climates.
    """
    decay = math.exp(-k)
    inflow = Q * -math.expm1(-k) / k if k else Q
    m = 0.0
    result = []
    for minute in range(1, max(MINUTES) + 1):
        a = -math.expm1(-(minute - 0.5) / tau) if tau else 1.0
        m = m * decay + a * inflow
        if minute in MINUTES:
            result.append(m)
    return result


def weighted(values, areas):
    return math.fsum(v * area for v, area in zip(values, areas, strict=True))


def project(b, areas):
    """Weighted least squares and transferred mass use the same metric.

    The Lagrange multiplier subtracts one shared amount from active gains.
    """
    if weighted(b, areas) <= 1:
        return b
    lo, hi = 0.0, max(b)
    for _ in range(56):
        mid = (lo + hi) / 2
        if weighted((max(0.0, v - mid) for v in b), areas) > 1:
            lo = mid
        else:
            hi = mid
    return [max(0.0, v - hi) for v in b]


def fit(xs, observations, areas, hold=None):
    train = [j for j in range(len(MINUTES)) if j != hold]
    best = None
    for tau, x in enumerate(xs):
        norm = sum(x[j] ** 2 for j in train)
        b = project(
            [sum(x[j] * y[j] for j in train) / norm for y in observations], areas
        )
        sse = weighted(
            (
                sum((v * x[j] - y[j]) ** 2 for j in train)
                for v, y in zip(b, observations, strict=True)
            ),
            areas,
        )
        if best is None or sse < best[0]:
            best = sse, tau, b
    return best[1:]


def evaluate(xs, observations, areas, cap):
    records = []
    for j, minute in enumerate(MINUTES):
        tau, b = fit(xs, observations, areas, j)
        predicted = [min(v * xs[tau][j], cap) for v in b]
        errors = [
            value - y[j] for value, y in zip(predicted, observations, strict=True)
        ]
        records.append(
            {
                "minutes": minute,
                "tau_min": tau,
                "predicted_g": weighted(predicted, areas),
                "error_g": weighted(errors, areas),
                "mse": weighted((d * d for d in errors), areas) / sum(areas),
                "sites_at_cap": sum(z >= cap for z in predicted),
            }
        )
    return {
        "rmse_g_m2": math.sqrt(fmean(r.pop("mse") for r in records)),
        "mae_g": fmean(abs(r["error_g"]) for r in records),
        "folds": records,
    }


def clean(obj):
    if isinstance(obj, dict):
        return {key: clean(value) for key, value in obj.items()}
    if isinstance(obj, list):
        return [clean(v) for v in obj]
    if isinstance(obj, float):
        return round(obj, 7)
    return obj


def train(data: str):
    rows = list(csv.DictReader(io.StringIO(data)))
    model = {"reference": Q}
    score = {"protocol": PROTOCOL, "source_sha256": [RUN, DRY]}
    scale = transport(*CHAMBER) / transport(20, 65, 0)
    for name, (thickness, cap) in MATERIAL.items():
        sites = [row for row in rows if row["fabric"] == name]
        areas = [int(r["panels"]) * float(r["one_area_m2"]) for r in sites]
        if tuple(r["site"] for r in sites) != SITES or not math.isclose(
            sum(areas), 0.873
        ):
            raise ValueError("Check region order and area")
        if model.setdefault("areas", areas) != areas:
            raise ValueError("Mismatched fabric layouts")
        observations = [[float(r[f"mean_{t}min_g_m2"]) for t in MINUTES] for r in sites]
        t95 = thickness * 66.3 + 2.3
        k = math.log(20) / t95 * scale
        basis = [response(k, tau) for tau in range(61)]
        choices = {"linear": [response(0, 0)], "drying": basis[:1], "memory": basis}
        table = {
            key: evaluate(xs, observations, areas, cap) for key, xs in choices.items()
        }
        variant = min(("drying", "memory"), key=lambda key: table[key]["rmse_g_m2"])
        tau, gain = fit(choices[variant], observations, areas)
        # Round down so the serialized coefficients still conserve mass.
        gain = [math.floor(v * 1e12) / 1e12 for v in gain]
        model[name] = {
            "cap": cap,
            "t95": round(t95, 4),
            "tau": tau if variant == "memory" else None,
            "gain": gain,
        }
        score[name] = {
            "observed_g": [weighted(y, areas) for y in zip(*observations)],
            "comparison": table,
            "selected": variant,
            "tau_min": tau,
            "max_capture": weighted(gain, areas),
            "refit_g": [
                weighted((min(x * b, cap) for b in gain), areas)
                for x in choices[variant][tau]
            ],
        }
    score["pooled"] = {}
    for key in VARIANTS:
        parts = [score[name]["comparison"][key] for name in MATERIAL]
        score["pooled"][key] = {
            "rmse_g_m2": math.sqrt(fmean(p["rmse_g_m2"] ** 2 for p in parts)),
            "mae_g": fmean(p["mae_g"] for p in parts),
        }
    return model, clean(score)


def asset(model):
    header = """// Generated by tools/evidence/garment.py. Adapted under CC BY 4.0.
// Raccuglia et al. 2018, 10.1007/s00421-018-3941-9, tables 1–3.
// Jerkovic et al. 2025, 10.3390/ma18112655, table 5.
// License text and source links in tools/evidence/GARMENT.md.
globalThis.HWMStudio.GarmentFit = """
    return header + json.dumps(model, indent=2) + ";\n"


def save(path, data, check):
    if not check:
        path.write_text(data, encoding="utf8")
    elif path.read_text(encoding="utf8") != data:
        raise SystemExit(f"Reproduction mismatch for {path}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--xml", type=Path, help="Directory with both original Europe PMC XML files"
    )
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    if args.xml:
        save(DATA, extract(args.xml), args.check)
    model, score = train(DATA.read_text(encoding="utf8"))
    save(ASSET, asset(model), args.check)
    save(SCORES, json.dumps(score, indent=2) + "\n", args.check)
    for name in MATERIAL:
        value = score[name]
        print(
            name,
            value["selected"],
            value["tau_min"],
            value["max_capture"],
            value["refit_g"],
        )
        for key, stats in value["comparison"].items():
            print(
                key,
                stats["rmse_g_m2"],
                stats["mae_g"],
                stats["folds"][-1],
                [r["tau_min"] for r in stats["folds"]],
            )
    print(score["pooled"])


if __name__ == "__main__":
    main()
