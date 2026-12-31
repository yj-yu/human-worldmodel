"""NCHS 2007–16 OGTT subsets for a held-out survey-cycle forecast.
No participant rows, identifying keys or sources are written to the project.
See LOAD_FORECAST_PLAN.md for selection and analyzer harmonization.
"""

from __future__ import annotations

from collections import Counter
from dataclasses import dataclass, replace
from io import BytesIO
from pathlib import Path

import numpy as np

from .night_pulse_data import fetch_file

HERE = Path(__file__).resolve().parent
PLAN = "6c42e10b8c2c3decc58c414144b76bb6dc1466f5"
RELEASES = dict(zip("EFGHI", range(2007, 2016, 2), strict=True))
BASE = "https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/"
COLUMNS = {
    "DEMO": ("RIDAGEYR", "RIAGENDR", "SDMVSTRA", "SDMVPSU"),
    "GLU": ("LBXGLU",),
    "OGTT": ("LBXGLT", "GTDDR2MN", "GTXDRANK", "GTDCODE", "WTSOG2YR"),
    "BMX": ("BMXBMI",),
    "GHB": ("LBXGH",),
}
DIGESTS = {
    "DEMO_E.xpt": "02b8e97703d04bc99769c751881bece51ac9ba68cf18a2992a45d3bdfb856147",
    "DEMO_F.xpt": "78c4d4a6e5eafa9da3bbb24a90d140fef5d8c0cda932a7ff8ee609288d4fae07",
    "DEMO_G.xpt": "eaf0525d1952626885af3e935415a1f66ad62c18698080e7354789c125af252d",
    "DEMO_H.xpt": "f8f0cbb3085a323d4cde22349b164878fea1e64dbc404e65b5815c7816b547d7",
    "DEMO_I.xpt": "c9297c6c37ae8f78f29be9568fa2a03cf3b112616a39afee04030fc775a66a0d",
    "GLU_E.xpt": "1b9248c4ef597a900e89e66c302e98bf07ce8978a47a32a7a41d3e31ef188aad",
    "GLU_F.xpt": "5d9ceb7c8311f0d1eea90f93aecc30615a462cf95c4c52046336a350fcd4f5c1",
    "GLU_G.xpt": "e9c3816dbdfc21cd53a23d63c3610d2550662ee41a21df0a5b72c4a16cd1a8fd",
    "GLU_H.xpt": "8aa3a41a8135eea6ad761bf7711ec18b29698d76aca3ae8fe487ef89ec9631da",
    "GLU_I.xpt": "3a52f14346060819c79faa8d646c1dfc33d5a85c1df13d23e10aa4fff0d1bb87",
    "OGTT_E.xpt": "f46fa5193651b583be053e036e6e57df19fabcaaaba8ef196d7864541e4e48ec",
    "OGTT_F.xpt": "56af15639c8f9dce2ef8c7d86faddfad8015ada2eb74710fbd38a25883ce453f",
    "OGTT_G.xpt": "7c776285171c8a3ea77fdde69e996aafbc976ee098276d9c6aec27374bb2f62c",
    "OGTT_H.xpt": "0fcd192aa5b8ee47239764b18ee9df5ac94e666f317085a1685ad5cb0a907b00",
    "OGTT_I.xpt": "68b7a8e17f28258eb1df1ae060cc1167d5de6bc63b8e1bbbdda05f1c92a1eb3e",
    "BMX_E.xpt": "b67b50dbd12c9510b49b6348b595b9fd073c422c0c6eac182f90ac57b491a97d",
    "BMX_F.xpt": "1fa42e07764037674c3f56e1e76f990e10c32245897597de3d731c57b91d869a",
    "BMX_G.xpt": "4814bfc3047ed400b9d43d285f8c3ea7c940ac6489404a9b699579715d158ec3",
    "BMX_H.xpt": "fd5e9fc6e6aab0a4aee6e699f51497bbc9b62101f7f43aee924c473e38fd9442",
    "BMX_I.xpt": "d31da84e14212b4e58e8340598a5b8e2144fac83333563e966eb1b332e4141d6",
    "GHB_E.xpt": "4c0311851825e9e0352c58af193c58d8f7a3af613aa5f522893e3c8f83e53a53",
    "GHB_F.xpt": "98505d8aa707bd06b8b1d488d1ecdf13388bffea6ec1b89929726e7d2b32703b",
    "GHB_G.xpt": "8ff7cc95461fdfd47d2c9640b944a2bcd45926a3c0e64c98a09a4cef6c0f88d7",
    "GHB_H.xpt": "0695894ad55ac96f315a8415401977b0856c402d16762115b534bcd5dfeae89e",
    "GHB_I.xpt": "e4bc626cd12f6057c7806aef4f85874c9bf1407a7480d6621a4af142260addd2",
}


@dataclass(frozen=True)
class Survey:
    x: np.ndarray  # fasting (mg/dL), age (years), BMI, HbA1c (%)
    y: np.ndarray  # second plasma glucose
    weight: np.ndarray
    cluster: np.ndarray  # retained masked stratum, PSU pairs
    frame: np.ndarray  # all such pairs in demographics
    minute: np.ndarray
    sex: np.ndarray

    def weights(self):
        return self.weight / self.weight.sum()

    def bridge(self):
        x = self.x.copy()
        x[:, 0] = 0.9776 * x[:, 0] + 0.4994
        return replace(self, x=x, y=0.9776 * self.y + 0.4994)


def distinct(rows):
    keys = {}
    for r in rows:
        k = r["SEQN"]
        if not np.isfinite(k) or int(k) != k or k <= 0 or k in keys:
            raise ValueError("Invalid or duplicated survey key")
        keys[k] = r
    return keys


def assemble(tables):
    records = {k: distinct(tables[k]) for k in COLUMNS}
    persons = records.pop("DEMO")
    for table in records.values():
        if table.keys() - persons.keys():
            raise ValueError("Unmatched survey row")
    count = Counter()
    frame = set()
    sample = []
    for k, d in persons.items():
        unit = (d["SDMVSTRA"], d["SDMVPSU"])
        if not all(np.isfinite(v) and v == int(v) and v > 0 for v in unit):
            raise ValueError("Unknown masked unit")
        frame.add(unit)
        count["demographics"] += 1
        age = d["RIDAGEYR"]
        if not (20 <= age <= 79):
            continue
        count["age"] += 1
        g = records["OGTT"].get(k)
        if g is None or not (g["WTSOG2YR"] > 0 and np.isfinite(g["WTSOG2YR"])):
            continue
        count["weight"] += 1
        if g["GTDCODE"] != 0 or g["GTXDRANK"] != 1:
            continue
        count["completed"] += 1
        minute = g["GTDDR2MN"]
        if not 105 <= minute <= 135:
            continue
        count["timed"] += 1

        def field(kind, key=k):
            return records[kind].get(key, {}).get(COLUMNS[kind][0], np.nan)

        x = field("GLU"), age, field("BMX"), field("GHB")
        if not all(np.isfinite(v) and v > 0 for v in (*x, g["LBXGLT"])):
            continue
        count["eligible"] += 1
        sample.append((*x, g["LBXGLT"], g["WTSOG2YR"], *unit, minute, d["RIAGENDR"]))
    if not sample:
        raise ValueError("Empty sample")
    a = np.asarray(sample, float)
    if not np.isin(a[:, 9], [1, 2]).all():
        raise ValueError("Unknown sex code")
    rows = Survey(
        a[:, :4],
        a[:, 4],
        a[:, 5],
        a[:, 6:8].astype(int),
        np.asarray(sorted(frame), int),
        a[:, 8],
        a[:, 9],
    )
    return rows, dict(count)


def load(root, key, download=False):
    import pandas as pd

    root = Path(root).resolve()
    if root.is_relative_to(HERE.parents[1]):
        raise ValueError("Supply a directory outside the repository")
    source = f"{BASE}{RELEASES[key]}/DataFiles/"
    tables = {}
    for group, cols in COLUMNS.items():
        file = f"{group}_{key}.xpt"
        if (root / file).resolve().parent != root:
            raise ValueError("Unexpected input path")
        data = fetch_file(root, file, DIGESTS[file], download, source=source)
        table = pd.read_sas(BytesIO(data), format="xport")[["SEQN", *cols]]
        # Some XPORT readers render IBM hexadecimal zero as a subnormal.
        tables[group] = table.mask(table.abs() < 1e-65, 0).to_dict("records")
    return assemble(tables)


def pool(surveys, keys="EFG"):
    rows = [surveys[k] for k in keys]
    return (
        np.vstack([s.x for s in rows]),
        np.concatenate([s.y for s in rows]),
        np.concatenate([s.weight / len(rows) for s in rows]),
    )


def external(root, *, profiles=False):
    """Match earlier fixed subsets, then require recorded age and BMI."""
    from . import challenge_data as c

    names = [
        "ID",
        "Age",
        "preBMI",
        *[f"{k}{t}" for t in c.TIMES for k in ("Glukose", "PreINS")],
    ]
    nor = c.materialize(c.source.read(root, "dv47-4956.xlsx"), 1, names, "#NULL!")
    count = Counter(nor[:, 0])
    base = np.array([count[k] == 1 for k in nor[:, 0]]) & np.isfinite(nor[:, 3:]).all(
        axis=1
    )
    us = c.materialize(
        c.external_bytes(root),
        2,
        [
            "patient",
            "age",
            "bmiscreen",
            *[f"{k}.{t}" for t in c.TIMES for k in ("og", "oi")],
        ],
        "NA",
    )
    complete = np.isfinite(us[:, 3:]).all(axis=1)

    def select(table, mask, reference, factor):
        selected = table[mask]
        if not np.allclose(selected[:, 3::2] * factor, reference[:, :, 0]):
            raise ValueError("Earlier challenge sample changed")
        valid = np.isfinite(selected[:, 1:3]).all(1) & (selected[:, 1:3] > 0).all(1)
        x = np.column_stack([reference[:, 0, 0], selected[:, 1:3]])
        return x[valid], reference[valid, :, 0] if profiles else reference[valid, -1, 0]

    return {
        "norway": select(nor, base, c.development(root)[0], c.GLUCOSE),
        "sugar": select(us, complete, c.external(root)[0], 1),
    }
