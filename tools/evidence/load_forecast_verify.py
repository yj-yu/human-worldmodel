"""Second implementation for the fixed survey forecast.
Read numeric XPORT columns directly, fit the neural paths using PyTorch
autograd from independently optimized linear starts and check the frozen
models using scalar Python arithmetic. Never serialize individual results.
"""

from __future__ import annotations

import argparse
import json
import math
import struct
from collections import defaultdict
from hashlib import sha256
from pathlib import Path

import numpy as np

from .load_forecast_data import DIGESTS

HERE = Path(__file__).resolve().parent


def ibm(raw):
    # SAS XPORT stores sign + excess-64 base-16 exponent then a fraction.
    mantissa = int.from_bytes(raw[1:], "big")
    if not mantissa:
        if raw[0] in b"._ABCDEFGHIJKLMNOPQRSTUVWXYZ":
            return float("nan")
        if raw[0] == 0:
            return 0.0
        raise ValueError("Unexpected XPORT constant")
    sign = -1 if raw[0] & 128 else 1
    return math.ldexp(sign * mantissa, 4 * ((raw[0] & 127) - 64) - 8 * (len(raw) - 1))


def decode(raw, columns):
    """Purposefully limited to the pinned v5 single-member numeric fields."""
    if not raw[560:640].startswith(b"HEADER RECORD*******NAMESTR"):
        raise ValueError("Unexpected XPORT format")
    n = int(raw[614:618])
    pos = 640
    fields = {}
    maximum = 0
    for i in range(n):
        name = raw[pos + 8 : pos + 16].decode("ascii").strip()
        kind, _, length, j = struct.unpack_from(">4h", raw, pos)
        first = struct.unpack_from(">i", raw, pos + 84)[0]
        if j != i + 1 or name in fields or maximum != first:
            raise ValueError("Unordered XPORT")
        if name in columns or name == "SEQN":
            if kind != 1 or not 2 <= length <= 8:
                raise ValueError("Not a numeric field")
            fields[name] = (first, length)
        maximum += length
        pos += 140
    pos = 80 * math.ceil(pos / 80)
    if not raw[pos : pos + 80].startswith(b"HEADER RECORD*******OBS ") or set(
        fields
    ) != {"SEQN", *columns}:
        raise ValueError("Wrong member schema")
    result = {}
    pos += 80
    while pos + maximum <= len(raw):
        row = raw[pos : pos + maximum]
        if not row.strip(b" "):
            break
        values = {name: ibm(row[i : i + l]) for name, (i, l) in fields.items()}
        key = values.pop("SEQN")
        if not (key > 0 and key == int(key) and key not in result):
            raise ValueError("Invalid key")
        result[key] = values
        pos += maximum
    if raw[pos:].strip(b" ") or len(raw) - pos >= 80:
        raise ValueError("Unexpected trailing data")
    return result


def read(folder, cycle):
    def records(prefix, *fields):
        name = prefix + "_" + cycle + ".xpt"
        path = (folder / name).resolve()
        if path.is_relative_to(HERE.parents[1]):
            raise ValueError("External archive required")
        raw = path.read_bytes()
        if sha256(raw).hexdigest() != DIGESTS[name]:
            raise ValueError("Archive mismatch")
        return decode(raw, fields)

    people = records("DEMO", "RIDAGEYR", "SDMVPSU", "SDMVSTRA")
    load = records("OGTT", "LBXGLT", "GTXDRANK", "GTDCODE", "GTDDR2MN", "WTSOG2YR")
    fast = records("GLU", "LBXGLU")
    size = records("BMX", "BMXBMI")
    heme = records("GHB", "LBXGH")
    rows = []
    for k in sorted(set(load) & set(fast) & set(people) & set(size) & set(heme)):
        d, g = people[k], load[k]
        if not (
            g["GTXDRANK"] == 1
            and g["GTDCODE"] == 0
            and 105 <= g["GTDDR2MN"] <= 135
            and 20 <= d["RIDAGEYR"] < 80
        ):
            continue
        values = [
            fast[k]["LBXGLU"],
            d["RIDAGEYR"],
            size[k]["BMXBMI"],
            heme[k]["LBXGH"],
            g["LBXGLT"],
            g["WTSOG2YR"],
            d["SDMVSTRA"],
            d["SDMVPSU"],
        ]
        if all(x > 0 and math.isfinite(x) for x in values):
            rows.append(values)
    a = np.array(rows)
    if cycle == "I":
        a[:, [0, 4]] = a[:, [0, 4]] * 0.9776 + 0.4994
    return a


def order_stat(xs, w, p):
    total = math.fsum(w)
    acc = 0.0
    for x, r in sorted(zip(xs, w, strict=True)):
        acc += r
        if acc >= total * p:
            return x
    raise ValueError("Invalid weights")


def replay(m, r):
    z = [1.0]
    for j, (center, scale) in enumerate([(100, 15), (50, 15), (27, 6), (5.5, 0.6)]):
        if j == m["n"]:
            break
        z.append(max(-5, min(5, (r[j] - center) / scale)))

    def layer(x, width, it):
        out = [0.0] * width
        for value in x:
            for i in range(width):
                out[i] += value * next(it)
        return out

    acc = [0.0, 0.0, 0.0]
    for params in m["members"]:
        it = iter(params)
        skip = layer(z, 3, it)
        if len(params) > len(z) * 3:
            act = layer(z, 12, it)
            net = layer(map(math.tanh, act), 3, it)
            skip = [x + y for x, y in zip(skip, net, strict=True)]
        if list(it):
            raise ValueError("Unused weights")
        for k, x in enumerate(skip):
            acc[k] += x
    return sorted(max(0.0, 120 + 40 * x / len(m["members"])) for x in acc)


def distance(y, p):
    l, c, u = p
    if y < c:
        return (c - y) / max(5, c - l)
    return (y - c) / max(5, u - c)


def check(cal, test, fit, report):
    med = {}
    y, w = test[:, 4], test[:, 5]
    w = w / math.fsum(w)
    total = lambda a: math.fsum(w * np.asarray(a))
    for key, m in fit["models"].items():
        cal_score = [distance(r[4], replay(m, r)) for r in cal]
        mult = order_stat(cal_score, cal[:, 5], 0.8)
        np.testing.assert_allclose(mult, m["factor"], atol=1e-9, rtol=0)
        raw = np.asarray([replay(m, r) for r in test])
        bottom, c, top = raw.T
        med[key] = np.abs(c - y)
        l = np.maximum(c - mult * np.maximum(5, c - bottom), 0)
        u = c + mult * np.maximum(5, top - c)
        v = report["main"]["models"][key]
        loss = u - l + 10 * np.maximum(0, np.maximum(l - y, y - u))
        np.testing.assert_allclose(
            [
                total(med[key]),
                total(c - y),
                total((l <= y) & (y <= u)),
                total(u - l),
                total(loss),
            ],
            [v[k] for k in ("mae", "bias", "coverage", "width", "score")],
            atol=1e-8,
            rtol=0,
        )
        high = y >= 180
        danger = total((y > u) & high) / total(high)
        np.testing.assert_allclose(
            danger, report["groups"]["outcomeHigh"]["models"][key]["above"]
        )
    # In this release every masked stratum contributes both units.
    diff = med["body_net"] - med["fasting_net"]
    paired = report["main"]["pairs"]["body_net-fasting_net"]
    mean = total(diff)
    parts = defaultdict(lambda: defaultdict(float))
    for (s, p), z in zip(test[:, 6:], w * (diff - mean), strict=True):
        parts[s][p] += z
    if not len(parts) == paired["df"] == 15:
        raise ValueError("Masked design changed")
    squared = []
    for block in parts.values():
        a, b = block.values()
        squared.append((a - b) ** 2)
    se = math.sqrt(sum(squared))
    np.testing.assert_allclose(
        [mean, se], [paired["delta"], paired["se"]], atol=1e-9, rtol=0
    )


def refit(training, test, fit):
    """Independently optimize all paths. Report differences in assay units."""
    import torch
    from scipy.optimize import minimize

    torch.set_num_threads(1)
    torch.set_default_dtype(torch.float64)
    norm = torch.tensor([15.0, 15.0, 6.0, 0.6])
    loc = torch.tensor([100.0, 50.0, 27.0, 5.5])

    def inputs(x, d):
        v = torch.as_tensor(x.copy())[:, :4]
        return torch.cat(
            [torch.ones((len(x), 1)), torch.clamp((v - loc) / norm, -5, 5)[:, :d]],
            dim=1,
        )

    obs = torch.as_tensor(training[:, 4:5].copy()) / 40 - 3
    w = torch.as_tensor(training[:, 5].copy())
    w = w / w.sum()
    q = torch.tensor([0.1, 0.5, 0.9])

    def criterion(pred):
        e = obs - pred
        r = torch.hypot(e, torch.tensor(0.025))
        return w @ ((q - 0.5) * e + 0.5 * r).sum(dim=1)

    def penalty(b):
        return b.square().sum() * 0.00005

    for dim, name in [(1, "fasting"), (3, "body"), (4, "a1c")]:
        x = inputs(training, dim)
        t = inputs(test, dim)

        def solve(p, x=x):
            b = torch.tensor(p.reshape(x.shape[1], 3), requires_grad=True)
            objective = criterion(x @ b) + penalty(b[1:])
            objective.backward()
            return objective.item(), b.grad.numpy().ravel()

        init = minimize(
            solve,
            np.zeros(x.shape[1] * 3),
            method="BFGS",
            jac=True,
            options={"gtol": 1e-9, "maxiter": 1600},
        )
        ref = fit["models"][name + "_linear"]["members"][0]
        if np.max(np.abs(init.jac)) > 1e-6:
            raise ValueError("Independent linear gradient")
        np.testing.assert_allclose(init.x, ref, atol=5e-6, rtol=0)
        out = []
        for seed in (17, 41, 83):
            rng = np.random.default_rng(seed)
            u = rng.normal(scale=0.35, size=(x.shape[1], 12))
            u[0] = 0
            v = rng.normal(scale=0.04, size=(12, 3))
            b, h, a = [
                torch.tensor(p, requires_grad=True)
                for p in (init.x.reshape(-1, 3), u, v)
            ]
            opt = torch.optim.Adam([b, h, a], lr=0.01)
            for i in range(1500):
                if i == 1000:
                    opt.param_groups[0]["lr"] = 0.002
                opt.zero_grad()
                prediction = x @ b + (x @ h).tanh() @ a
                loss = (
                    criterion(prediction) + penalty(b[1:]) + penalty(h[1:]) + penalty(a)
                )
                loss.backward()
                opt.step()
            with torch.no_grad():
                out.append((t @ b + (t @ h).tanh() @ a).numpy())
        new = np.maximum(0, np.sort(120 + 40 * np.mean(out, axis=0), axis=1))
        saved = fit["models"][name + "_net"]
        previous = np.asarray([replay(saved, r) for r in test])
        delta = np.abs(new - previous)
        mae = np.average(abs(new[:, 1] - test[:, 4]), weights=test[:, 5])
        old_mae = np.average(abs(previous[:, 1] - test[:, 4]), weights=test[:, 5])
        # Post-fit numerical guard rails for a second optimizer, in mg/dL.
        if (
            not np.isfinite(delta).all()
            or delta.mean() > 0.5
            or abs(mae - old_mae) > 0.25
        ):
            raise ValueError("Independent optimization disagrees")
        print(
            name,
            "mean, max absolute quantile differences (mg/dL)",
            delta.mean(),
            delta.max(),
            "weighted median-forecast MAE",
            mae,
            "max median change",
            np.max(delta[:, 1]),
            flush=True,
        )


def workbooks(folder):
    """Read five-draw panels directly from the two worksheet XML formats."""
    import re
    import zipfile
    from collections import Counter
    from xml.etree import ElementTree as ET

    from .challenge_data import HASH
    from .humet_visits import PINNED

    for cohort, file, offset, digest in [
        ("norway", "dv47-4956.xlsx", 0, PINNED["dv47-4956.xlsx"][1]),
        ("sugar", "SUGAR incretin metadata.xlsx", 1, HASH),
    ]:
        path = (folder / file).resolve()
        if (
            path.is_relative_to(HERE.parents[1])
            or sha256(path.read_bytes()).hexdigest() != digest
        ):
            raise ValueError("Expected pinned external workbook")
        with zipfile.ZipFile(path) as book:
            strings = (
                [
                    "".join(x.itertext())
                    for x in ET.fromstring(book.read("xl/sharedStrings.xml"))
                ]
                if "xl/sharedStrings.xml" in book.namelist()
                else []
            )
            sheet = ET.fromstring(book.read("xl/worksheets/sheet1.xml"))
        values = []
        for node in sheet.findall(".//{*}sheetData/{*}row")[offset:]:
            cells = {}
            for item in node.findall("{*}c"):
                v = (
                    "".join(item.itertext())
                    if item.attrib.get("t") == "inlineStr"
                    else item.findtext("{*}v")
                )
                if v is not None:
                    cell = re.sub("[0-9]+$", "", item.attrib["r"])
                    cells[cell] = strings[int(v)] if item.attrib.get("t") == "s" else v
            values.append(cells)
        labels = values.pop(0)
        rows = [
            {labels[k]: value for k, value in row.items() if k in labels}
            for row in values
        ]
        if cohort == "norway":
            person, age, bmi, prefix, other, unit = (
                "ID",
                "Age",
                "preBMI",
                "Glukose",
                "PreINS",
                18.0156,
            )
        else:
            person, age, bmi, prefix, other, unit = (
                "patient",
                "age",
                "bmiscreen",
                "og.",
                "oi.",
                1.0,
            )
        counts = Counter(r[person] for r in rows if person in r)
        records = []
        for r in rows:
            if person not in r or counts[r[person]] != 1:
                continue
            keys = [age, bmi] + [
                p + str(j) for p in (prefix, other) for j in (0, 30, 60, 90, 120)
            ]
            if any(r.get(k) in (None, "NA", "#NULL!") for k in keys):
                continue
            records.append(
                [
                    unit * float(r[prefix + "0"]),
                    float(r[age]),
                    float(r[bmi]),
                    *(unit * float(r[prefix + str(k)]) for k in (30, 60, 90, 120)),
                ]
            )
        yield cohort, records


def check_external(folder, fit, report):
    for cohort, records in workbooks(folder):
        summary = report["external"][cohort]
        if len(records) != summary["n"]:
            raise ValueError("External count mismatch")
        for name in ("body_net", "fasting_net", "body_linear", "fasting_linear"):
            m = fit["models"][name]
            y = np.array([x[-1] for x in records])
            raw = np.array([replay(m, x) for x in records])
            err = raw[:, 1] - y
            covered = [
                distance(v, q) <= m["factor"] for v, q in zip(y, raw, strict=True)
            ]
            expected = summary["models"][name]
            np.testing.assert_allclose(
                [np.abs(err).mean(), err.mean(), np.mean(covered)],
                [expected[k] for k in ("mae", "bias", "coverage")],
                rtol=0,
                atol=1e-8,
            )
        print(cohort, len(records), "complete external profiles verified")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--retrain", action="store_true")
    parser.add_argument("--challenges", type=Path)
    args = parser.parse_args()
    fit = json.loads((HERE / "load_forecast_fit.json").read_bytes())
    report = json.loads((HERE / "load_forecast_results.json").read_bytes())
    cohorts = {k: read(args.folder, k) for k in "EFGHI"}
    for k, rows in cohorts.items():
        if len(rows) != report["counts"][k]["eligible"]:
            raise ValueError("Sample changed")
    check(cohorts["H"], cohorts["I"], fit, report)
    print(
        "Independent XPORT, six forecasts, calibration and primary contrast agree",
        flush=True,
    )
    if args.challenges:
        check_external(args.challenges, fit, report)
    if args.retrain:
        refit(np.vstack([cohorts[k] for k in "EFG"]), cohorts["I"], fit)
