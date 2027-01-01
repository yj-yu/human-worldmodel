"""Conservative arithmetic checks before using an aggregate clinical endpoint.

A pass is not proof of correctness. Values with incompatible summaries cannot
supply a variance or a precision weight. Original precision matters.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
import xml.etree.ElementTree as ET
from decimal import Decimal, InvalidOperation
from pathlib import Path

DOI = "10.1016/j.molmet.2026.102477"
URL = "https://www.ebi.ac.uk/europepmc/webservices/rest/PMC13833530/fullTextXML"
OUT = Path(__file__).with_suffix(".json")
FIELDS = (
    "age",
    "duration",
    "bmi",
    "egfr",
    "hba1c",
    "acr",
    "blood_glucose",
    "urine_glucose",
    "sglt_activity",
    "kidney",
    "bladder",
)
REGEX = re.compile(
    r"(\d+(?:\.\d+)?)\s*±\s*(\d+(?:\.\d+)?)\s*\(\s*(\d+(?:\.\d+)?)\s*[–—-]\s*(\d+(?:\.\d+)?)\s*\)"
)


def interval(s):
    """Nearest rounding envelope from the printed last decimal place."""
    try:
        z = Decimal(s)
    except (InvalidOperation, TypeError) as err:
        raise ValueError("Need decimal text") from err
    if not z.is_finite() or not isinstance(s, str) or abs(z.as_tuple().exponent) > 60:
        raise ValueError("Need finite, printed values")
    radius = Decimal("0.5").scaleb(z.as_tuple().exponent)
    return (float(z - radius), float(z + radius))


def bounds(n, mean, sd, low, high, *, ddof=1):
    """Necessary conditions for n equally weighted observations.

    SD is computed with denominator n-ddof. Rounding relaxes both bounds.
    Independent rounding intervals ensure conservative rejection.
    """
    if type(n) is not int or n < 2 or ddof not in (0, 1):
        raise ValueError("Invalid sample size or degrees of freedom")
    m, M = interval(mean)
    s, S = interval(sd)
    a, A = interval(low)
    b, B = interval(high)
    if S < 0 or a > B:
        raise ValueError("Negative spread or reversed extrema")
    # At least one value attained each extreme. A valid mean must lie
    # between the averages at the two most unbalanced configurations.
    min_mean = max(m, a + (max(a, b) - a) / n)
    max_mean = min(M, B - (B - min(B, A)) / n)
    lower_range = max(0.0, b - A) / math.sqrt(2 * (n - ddof))
    # An extreme's deviation must be balanced by the n-1 other values.
    # Cauchy gives sum of squares >= d² + (n-1)(d/(n-1))².
    d = max(0.0, b - M, m - A)
    lower_mean = d * math.sqrt(n / ((n - ddof) * (n - 1)))
    lower = max(lower_range, lower_mean)
    # Bhatia-Davis upper bound at the widest endpoints, maximized
    # over the rounded mean interval. For an impossible mean, still
    # give the weaker range bound to avoid a spurious second flag.
    center = (a + B) / 2
    best = max(min_mean, min(center, max_mean)) if min_mean <= max_mean else center
    upper = math.sqrt(n * max(0.0, (best - a) * (B - best)) / (n - ddof))
    flags = []
    tol = 1e-12 * max(1.0, upper, lower)
    if min_mean > max_mean + tol:
        flags.append("mean_outside_possible_range")
    if S < lower - tol:
        flags.append("sd_too_small")
    if s > upper + tol:
        flags.append("sd_too_large")
    return {
        "flags": flags,
        "min_sd": lower,
        "max_sd": upper,
        "printed_sd_interval": [max(0.0, s), S],
    }


def variance(n, mean, sd, low, high):
    if bounds(n, mean, sd, low, high)["flags"] or float(sd) <= 0:
        raise ValueError("Hold for source review before weighting")
    return float(sd) ** 2


def extract(xml):
    body = xml.read_bytes()
    x = ET.fromstring(body)
    if x.findtext(".//article-id[@pub-id-type='doi']") != DOI:
        raise ValueError("Wrong article")
    table = x.findall(".//table-wrap")[0]
    rows = [
        ["".join(it.itertext()).strip() for it in tr] for tr in table.findall(".//tr")
    ]
    if not rows[1][1].startswith("17 ") or len(rows) != 13:
        raise ValueError("Unexpected Table 1")
    cells = {}
    for row, key in zip(rows[2:], FIELDS, strict=True):
        if (
            not row[0]
            .lower()
            .startswith(
                {"duration": "duration", "acr": "albumin", "sglt_activity": "sglt"}.get(
                    key, key.replace("_", " ")
                )
            )
        ):
            raise ValueError("Field order")
        for visit, label in enumerate(("baseline", "followup"), 1):
            if not row[visit]:
                continue
            text = REGEX.fullmatch(row[visit])
            if text is None:
                raise ValueError("Unexpected summary format")
            cells[key + "_" + label] = list(text.groups())
    if len(cells) != 20:
        raise ValueError("Missing summary")
    return {
        "doi": DOI,
        "license": "CC BY 4.0",
        "table": "1",
        "n": 17,
        "sha256": hashlib.sha256(body).hexdigest(),
        "values": cells,
    }


def assess(data):
    rows = {}
    n = data["n"]
    for k, v in data["values"].items():
        rows[k] = {
            "sample": bounds(n, *v),
            "population": bounds(n, *v, ddof=0),
            "sample_n20": bounds(20, *v),
        }
        try:
            variance(n, *v)
        except ValueError:
            rows[k]["hold_variance"] = True
        else:
            rows[k]["hold_variance"] = False
    return {k: v for k, v in data.items() if k != "checks"} | {"checks": rows}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--xml", type=Path)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    if args.write and not args.xml:
        parser.error("Supply the published XML for updates")
    data = extract(args.xml) if args.xml else json.loads(OUT.read_text())
    audited = assess(data)
    if args.write:
        OUT.write_text(json.dumps(audited, indent=2, allow_nan=False) + "\n")
    frozen = json.loads(OUT.read_text())
    if audited != frozen:
        raise SystemExit("Aggregate source audit changed")
    print(len(audited["checks"]), "summaries")
    for k, v in audited["checks"].items():
        if v["hold_variance"]:
            print(k, v["sample"])


if __name__ == "__main__":
    main()
