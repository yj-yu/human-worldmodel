"""Build adult timed-collection pairs from checksum-pinned NCHS files.

Only the reproduction command reads respondent data. Keep the raw files,
unreleased counts and individual predictions outside the checkout.
"""

from __future__ import annotations

from collections import Counter
from io import BytesIO
from pathlib import Path

import numpy as np

if __package__:
    from .night_pulse_data import fetch_file
else:
    from night_pulse_data import fetch_file


DIGESTS = {
    "DEMO_F": "78c4d4a6e5eafa9da3bbb24a90d140fef5d8c0cda932a7ff8ee609288d4fae07",
    "UCFLOW_F": "22d5cc4c25e0c940a15e7829632505f69f4eb636b3fe473084dfc3437b481cd3",
    "DEMO_G": "eaf0525d1952626885af3e935415a1f66ad62c18698080e7354789c125af252d",
    "UCFLOW_G": "26188e3dad670f98b628df609f9afbca6bf8ebc6ea8afcbf47a5092c1ccb4900",
    "DEMO_H": "f8f0cbb3085a323d4cde22349b164878fea1e64dbc404e65b5815c7816b547d7",
    "UCFLOW_H": "e8e56ca46019066dfc53b6aacb4159e0d20c5bafe803336a0a3008764383b4db",
    "DEMO_I": "c9297c6c37ae8f78f29be9568fa2a03cf3b112616a39afee04030fc775a66a0d",
    "UCFLOW_I": "ce3b56e22b2cd0360eb54be9acb1d54d727552489c273c0a68dab5db4171fa14",
    "P_DEMO": "2e46c6c26bf77cd8989f64011ace12cbf42c0f3e03414eb59acc5328c8f87913",
    "P_UCFLOW": "77cb8809dbaf4a3982fd273cdd91963ca444fc7204eaaa7894aa6e2da7dacaa4",
}
PERIODS = {"F": 2009, "G": 2011, "H": 2013, "I": 2015, "P": 2017}
ROW = np.dtype([(k, "f8") for k in ("first", "elapsed", "wait", "second", "weight", "stratum", "unit")])
MINIMUM = 20


def index(records):
    seen = {}
    for row in records:
        key = row["SEQN"]
        if not np.isfinite(key) or key != int(key) or key <= 0 or key in seen:
            raise ValueError("Missing or duplicate NHANES key")
        seen[key] = row
    return seen


def assemble(demographics, specimens, weight):
    """One first-to-second pair per adult, no substitution from the third sample."""
    demo = index(demographics)
    urine = index(specimens)
    if urine.keys() - demo.keys():
        raise ValueError("Unmatched specimen")
    units = set()
    zero_first = []
    rows = []
    excluded = Counter()
    total = 0
    for key, person in demo.items():
        age, wt = person["RIDAGEYR"], person[weight]
        if not (np.isfinite(age) and age >= 18 and np.isfinite(wt) and wt > 0):
            continue
        total += 1
        stratum, unit = person["SDMVSTRA"], person["SDMVPSU"]
        if any(not np.isfinite(x) or x != int(x) or x <= 0 for x in (stratum, unit)):
            raise ValueError("Missing masked survey unit")
        units.add((int(stratum), int(unit)))
        item = urine.get(key)
        if not item:
            excluded["no_specimen_record"] += 1
            continue
        first, elapsed = item["URXVOL1"], item["URDTIME1"]
        second, wait = item["URXVOL2"], item["URDTIME2"]
        if not np.isfinite(first) or first < 0 or not np.isfinite(elapsed) or elapsed <= 0:
            excluded["first_invalid"] += 1
        elif not np.isfinite(second) or second < 0 or not np.isfinite(wait) or wait <= 0:
            excluded["second_absent_or_invalid"] += 1
        elif first == 0:
            excluded["first_zero"] += 1
            zero_first.append(second)
        else:
            rows.append((first, elapsed, wait, second, wt, stratum, unit))
    # Pool the rare failed first attempts into interval eligibility.
    # No outcome or detailed count for those sparse groups leaves the script.
    if excluded["first_zero"] < MINIMUM:
        excluded["second_absent_or_invalid_or_first_zero"] = excluded.pop("first_zero", 0) + excluded.pop(
            "second_absent_or_invalid", 0
        )
    audit = {"adults": total, "excluded": dict(sorted(excluded.items())), "pairs": len(rows)}
    audit["first_zero_second_median_ml"] = (
        float(np.median(zero_first)) if len(zero_first) >= MINIMUM else "sparse"
    )
    zeros = sum(row[3] == 0 for row in rows)
    audit["second_zero"] = "sparse" if 0 < zeros < MINIMUM else zeros
    return np.array(rows, dtype=ROW), sorted(units), audit


def read(directory: Path, period: str, *, fetch=False):
    import pandas as pd

    if directory.resolve().is_relative_to(Path(__file__).resolve().parents[2]):
        raise ValueError("Store the public files outside the repository")
    url = f"https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/{PERIODS[period]}/DataFiles/"
    combined = period == "P"
    weight = "WTMECPRP" if combined else "WTMEC2YR"

    def records(table, fields):
        name = "P_" + table if combined else table + "_" + period
        raw = fetch_file(directory, name + ".xpt", DIGESTS[name], fetch, source=url)
        data = pd.read_sas(BytesIO(raw), format="xport")[["SEQN", *fields]]
        # SAS numeric zeros can decode as about 5.4e-79.
        return data.mask(data.abs() < 1e-65, 0).to_dict("records")

    return assemble(
        records("DEMO", ["RIDAGEYR", weight, "SDMVSTRA", "SDMVPSU"]),
        records("UCFLOW", ["URXVOL1", "URDTIME1", "URXVOL2", "URDTIME2"]),
        weight,
    )
