"""Compare fixed kneecap rotation rules against intact group means only."""

from __future__ import annotations

import argparse
import hashlib
import json
import math
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
REPORT = HERE / "patella.json"
SOURCE = "10.6084/m9.figshare.5302204.v1"
PLAN = "8f2844258ea47b4b71608c582f1b8ec7c8cdc02d"
SHA = "737ece1bb0f86e463524c7afb285ce7d68131c2b4d49dd9f93f8d48c944a3a7d"
ANGLES = [0, 30, 60, 90, 120]


def load(path):
    path = Path(path).resolve(strict=True)
    if path.is_relative_to(ROOT):
        raise ValueError("Keep the workbook outside the checkout")
    with path.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != SHA:
            raise ValueError("Unexpected workbook")
        from openpyxl import load_workbook

        f.seek(0)
        book = load_workbook(f, read_only=True, data_only=True, keep_links=False)
        try:
            fe = book["FE"]
            rows = list(fe.iter_rows(max_col=2, values_only=True))
            if rows[0] != (None, "ACLI") or [r[0] for r in rows[1:]] != ANGLES:
                raise ValueError("Unexpected patellar angles")
            return [r[1] for r in rows[1:]]
        finally:
            book.close()


def blend(theta):
    half = math.radians(theta) / 2
    return math.degrees(
        2 * math.atan2(0.45 * math.sin(half), 0.55 + 0.45 * math.cos(half))
    )


def score(means):
    if len(means) != 5 or not all(
        type(v) in (float, int) and math.isfinite(v) for v in means
    ):
        raise ValueError("Five finite means required")
    delta = [abs(v - means[0]) for v in means]
    rules = {"blend": blend, "ct": lambda a: 0.65 * a, "twoThirds": lambda a: a * 2 / 3}
    methods = {}
    for key, fn in rules.items():
        prediction = [fn(a) for a in ANGLES]
        e = [abs(a - b) for a, b in zip(delta, prediction, strict=True)]
        methods[key] = {
            "prediction": prediction,
            "error": e,
            "primary": sum(e[1:4]) / 3,
            "at120": e[4],
        }
    a, b = methods["blend"], methods["ct"]
    improvement = sum(b["error"][j] < a["error"][j] for j in (1, 2, 3))
    diff = b["primary"] - a["primary"]
    return {
        "source": SOURCE,
        "sha256": SHA,
        "plan": PLAN,
        "group": "ACLI",
        "sheet": "FE",
        "knee": ANGLES,
        "signedMean": means,
        "change": delta,
        "methods": methods,
        "difference": diff,
        "improved": improvement,
        "preferCT": improvement >= 2 and diff < 0,
    }


def encode(x):
    def tidy(v):
        if isinstance(v, float):
            return round(v, 6)
        if isinstance(v, list):
            return [tidy(i) for i in v]
        if isinstance(v, dict):
            return {k: tidy(i) for k, i in v.items()}
        return v

    return json.dumps(tidy(x), sort_keys=True, indent=2, allow_nan=False) + "\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("workbook", type=Path)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check", action="store_true")
    mode.add_argument("--write", action="store_true")
    a = parser.parse_args()
    data = score(load(a.workbook))
    if a.write:
        REPORT.write_text(encode(data), encoding="utf-8")
    elif REPORT.read_text(encoding="utf-8") != encode(data):
        raise SystemExit("Stale patella result")
    print(
        "CT minus previous (degrees)", data["difference"], "improved", data["improved"]
    )


if __name__ == "__main__":
    main()
