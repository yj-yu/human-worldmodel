"""Check the cycling study with new table readers, direct least squares and loops.

Run with NumPy, pandas, openpyxl and Node. No individual records are written.
Only the world simulator, public checksums and column conventions are shared.
"""

from __future__ import annotations

import argparse
import json
import subprocess
from hashlib import sha256
from io import BytesIO
from pathlib import Path

import numpy as np
import pandas as pd

TREE = Path(__file__).resolve().parent
PROGRAM = TREE.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_dynamics.js"
BOOTSTRAP = 74319
OUTCOMES = ("ventilation", "frequency", "oxygen", "tidal")
ARMS = ("personal", "shared", "full", "hold", "world", "anchored_world", "donor")


def read(path, digest):
    raw = path.read_bytes()
    if sha256(raw).hexdigest() != digest:
        raise ValueError("Unexpected exercise data version")
    return raw


def check(actual, expected):
    np.testing.assert_allclose(actual, expected, rtol=0, atol=8e-8)


def brno(directory, span):
    base = directory / "but-cgm"
    manifest = read(
        base / "SHA256SUMS.txt",
        "e340391f80a2aa336e4d3b242eae14a997aed7b914ff35e104b16283a79a86c1",
    )
    lookup = {
        v: k for k, v in (line.split() for line in manifest.decode().splitlines())
    }
    first = sorted(p for p in lookup if p.endswith("001_CPET_data.csv"))
    assert len(first) == 54
    result = []
    for rel in first:
        r = pd.read_csv(BytesIO(read(base / rel, lookup[rel])), sep=";", decimal=".")
        t = (
            pd.to_timedelta("00:" + r.t.str.replace(",", "."))
            .to_numpy(dtype="timedelta64[ms]")
            .astype("int64")
        )
        assert np.diff(t).min() > 0
        y = (
            r[["VE", "BF", "VO2", "VT"]]
            .astype(str)
            .apply(lambda col: col.str.replace(",", "."))
            .astype(float)
            .to_numpy()
        )
        p = r.WR.astype(str).str.replace(",", ".").astype(float).to_numpy()
        warm = r.Phase == "WarmUp"
        if not (p[warm] == 75).all() or abs(t[warm][-1] - 300000) > 10000:
            continue
        test = (r.Phase == "Test").to_numpy()
        start = np.flatnonzero(test & (p == 100))
        if not len(start) or t[start[0]] - t[warm][-1] > 20000:
            continue
        section = np.arange(start[0], np.where(test)[0][-1] + 1)
        steps = np.split(section, np.where(np.diff(p[section]) != 0)[0] + 1)[:4]
        if any(p[s[0]] != 100 + 30 * i for i, s in enumerate(steps)):
            continue
        powers, levels = [], []
        for index, stage in enumerate([np.where(warm)[0], *steps]):
            if index and np.ptp(t[stage]) < 105000:
                continue
            left = t[stage[-1]] - 1000 * span
            include = stage[t[stage] > left]
            if (
                len(include) < (8 if span == 45 else 5)
                or np.diff(np.r_[left, t[include]]).max() > 10000
                or not (y[include] > 0).all()
            ):
                continue
            levels.append(y[include].mean(axis=0))
            powers.append(p[stage[0]])
        if len(levels) < 2 or powers[0] != 75:
            continue
        key = rel.replace("_data.", "_metadata.")
        meta = pd.read_csv(BytesIO(read(base / key, lookup[key])), sep=";", index_col=0)
        mass = float(meta.at["Weight", "Value"].split()[0].replace(",", "."))
        result.append(
            (float(meta.at["Age", "Value"]), mass, np.array(powers), np.array(levels))
        )
    return result


def external(first, second):
    t = pd.read_excel(
        BytesIO(
            read(
                first,
                "ab65814806c557c1ebe8f8c5b11939975a6ebeb2aca686b5a1b4b235e9ab4eed",
            )
        ),
        sheet_name="Data Entry",
    )
    # Compare all-file means to Crouter Table 2 before matching stages.
    check_w = t[t.iloc[:, 7].isin([50, 100, 150, 200])].groupby("Work Rate")
    # The workbook gives 31.047 at 50 W, while Table 2 prints 31.1.
    # Confirm that discrepancy explicitly. The remaining means round as published.
    all_ve = check_w.mean()["VE-Douglas Bag (BTPS)"].to_numpy()
    check(all_ve[0], 31.0471656982)
    check(np.round(all_ve, 1), [31.0, 44.8, 57.5, 75.2])
    for key, cols in (
        ("bag", [10, 24, 11, 25]),
        ("breath", [26, 24, 27, 25]),
        ("mixing", [18, 16, 19, 17]),
    ):
        people = []
        for _, block in t.groupby("ID", sort=False):
            block = block.sort_values("Work Rate")
            base = block.iloc[0]
            series = block.loc[block["Work Rate"].isin([50, 100, 150, 200])]
            data = series.iloc[:, cols].to_numpy(float)
            keep = (data > 0).all(axis=1) & np.isfinite(data).all(axis=1)
            power = series["Work Rate"].to_numpy()[keep]
            if len(power) > 1 and power[0] == 50:
                people.append(
                    (float(base.iloc[3]), float(base.iloc[5]), power, data[keep])
                )
        yield key, people
    b = pd.read_excel(
        BytesIO(
            read(
                second,
                "382cd529583d803442505493f1e9b4b41db320ac5ee260392a09a7a06e7250de",
            )
        ),
        header=None,
        skiprows=2,
    )
    # Toronto Table 2 seated means at the paper's displayed precision.
    base = np.array([14, 24, 9, 19])
    rest = b.iloc[:, base].to_numpy(float)
    np.testing.assert_array_equal(np.round(rest[:, :2].mean(axis=0)), [10, 16])
    np.testing.assert_allclose(np.round(rest[:, 2:].mean(axis=0), 2), [0.28, 0.66])
    pair = rest[:, None, :] + np.stack(
        [b.iloc[:, base + s].to_numpy(float) for s in (1, 3)], axis=1
    )
    yield (
        "toronto",
        [
            (age, kg, np.array([50, 100]), v)
            for age, kg, v in zip(b.iloc[:, 3], b.iloc[:, 5], pair, strict=True)
        ],
    )


def inputs(rider):
    age, kg, power, _ = rider
    z = (kg - 70) / 20
    a = (age - 35) / 20
    return np.array([[1, x, x**2, z, a, x * z, x * a] for x in power / 100 - 1])


def refit(people):
    def slopes(drop):
        parts = []
        for i, r in enumerate(people):
            if i != drop:
                parts.append(np.c_[inputs(r), r[-1][:, :3]] / np.sqrt(len(r[-1])))
        ridge = np.zeros((6, 10))
        ridge[:, 1:7] = np.eye(6) * np.sqrt(0.01 * len(parts))
        a = np.concatenate([*parts, ridge])
        return np.linalg.lstsq(a[:, :7], a[:, 7:], rcond=None)[0]

    u, v = [], []
    for j, r in enumerate(people):
        resid = r[-1][:, :3] - inputs(r) @ slopes(j)
        u.append(resid[0])
        v.append(np.mean(resid[1:], axis=0))
    alpha = []
    for a, b in zip(np.transpose(u), np.transpose(v), strict=True):
        alpha.append(np.linalg.lstsq(a[:, None], b, rcond=None)[0][0])
    return slopes(None), np.clip(alpha, 0, 1)


def world(people, duration):
    requests = [
        [age, kg, float(p), duration] for age, kg, powers, _ in people for p in powers
    ]
    script = """
    require(process.argv[1]);
    const S = globalThis.HWMStudio.Dynamics;
    const all=JSON.parse(require("fs").readFileSync(0,"utf8"));
    console.log(JSON.stringify(all.map(([age,mass,amount,n])=>{
      const e = S.makeEvent('ergometer',0,{amount,duration:n});
      const x = S.plan({age,mass}, [e], n).data;
      return [x.ventilation.at(-1),x.breaths.at(-1),x.oxygen.at(-1)*.001*mass];
    })));
    """
    raw = subprocess.check_output(
        ["node", "-e", script, str(PROGRAM)],
        text=True,
        input=json.dumps(requests),
        timeout=75,
    )
    return iter(np.array(json.loads(raw)))


def add_volume(x):
    v, f, o = x
    assert min(v, f, o) > 0
    return [v, f, o, v / f]


def predictions(people, minutes, final):
    calculator = world(people, minutes)
    rows = []
    for i, r in enumerate(people):
        donors = people[:i] + people[i + 1 :]
        coef, shrink = final if final is not None else refit(donors)
        base = next(calculator)
        y = r[-1][0, :3]
        err = y - inputs(r)[0] @ coef
        swapped = [(q[-1][0, :3] - inputs(q)[0] @ coef) * shrink for q in donors]
        for power, x, observed in zip(r[2][1:], inputs(r)[1:], r[-1][1:], strict=True):
            body = next(calculator)
            f = x @ coef
            arms = list(
                map(
                    add_volume, [f + shrink * err, f, f + err, y, body, body + y - base]
                )
            )
            counter = np.array([add_volume(f + d) for d in swapped])
            forecasts = np.r_[np.array(arms), [counter.mean(axis=0)]]
            errors = np.r_[
                np.abs(arms - observed), [abs(counter - observed).mean(axis=0)]
            ]
            rows.append((i, int(power), observed, forecasts, errors))
    return rows


def scores(rows, expected):
    ids = sorted({i for i, *_ in rows})
    assert len(rows) == expected["stages"] and len(ids) == expected["people"]

    def by_person(index):
        return np.array(
            [np.mean([r[index] for r in rows if r[0] == i], axis=0) for i in ids]
        )

    actual = by_person(2)
    pred = by_person(3)
    errors = by_person(4)
    mask = np.random.default_rng(BOOTSTRAP).choice(
        len(ids), size=(10000, len(ids)), replace=True
    )
    for j, key in enumerate(OUTCOMES):
        metric = expected["metrics"][key]
        check(actual[:, j].mean(), metric["mean"])
        for k, arm in enumerate(ARMS):
            stat = metric["methods"][arm]
            check(stat["mae"], errors[:, k, j].mean())
            check(stat["mean"], pred[:, k, j].mean())
            check(stat["bias"], (pred[:, k, j] - actual[:, j]).mean())
            assert stat["nonpositive"] == stat["missing"] == 0
            if k == 0 or not metric["paired"]:
                continue
            diff = errors[:, 0, j] - errors[:, k, j]
            rec = metric["paired"][arm]
            check(diff.mean(), rec["difference"])
            check(
                np.percentile(np.mean(diff[mask], axis=1), [2.5, 97.5]), rec["interval"]
            )
            drop = [np.mean(np.delete(diff, i)) for i in range(len(diff))]
            check([min(drop), max(drop)], rec["delete_one"])
            assert (
                int((diff < -1e-10).sum()) == rec["improved"]
                and int((diff > 1e-10).sum()) == rec["worse"]
            )


def audit(name, people, reference, final=None):
    rows = predictions(people, 5 if name == "toronto" else 6, final)
    scores(rows, reference["all"])
    assert {str(r[1]) for r in rows} == set(reference["by_load"])
    for w, e in reference["by_load"].items():
        scores([r for r in rows if str(r[1]) == w], e)
    if name != "bag":
        delta = np.mean(
            [np.mean(np.abs(y[:, 3] - y[:, 0] / y[:, 1])) for *_, y in people]
        )
        check(delta, reference["mean_tidal_discrepancy_liters"])
    print(name, len(people), len(rows), "stages checked", flush=True)


def main(folder, first, second):
    if not __debug__:
        raise ValueError("Run with Python assertions enabled")
    raw = json.loads(
        read(
            TREE / "cycle_breath_fit.json",
            "3fbaf3326c846617dc6fb25ad40913891fb7e60bb1167bed5fdbe767777c01f0",
        )
    )
    dev = json.loads(
        read(
            TREE / "cycle_breath_internal.json",
            "162851633851a2178e3df6f2913c302ec896909f95025e037f1db75736f45426",
        )
    )
    out = json.loads(
        read(
            TREE / "cycle_breath_transfer.json",
            "f464d9da747647992e210e0451f89923db2d8da01fa50269f80d62f4937c8bb0",
        )
    )
    read(PROGRAM, raw["dynamics_sha256"])
    group = brno(folder, 45)
    fit = refit(group)
    transfer = np.array(raw["beta"]), np.array(raw["alpha"])
    for x, y in zip(fit, transfer, strict=True):
        np.testing.assert_allclose(x, y, atol=6e-11, rtol=0)
    audit("primary", group, dev["primary"])
    audit("sensitivity", brno(folder, 30), dev["sensitivity"])
    for name, people in external(first, second):
        audit(name, people, out[name], transfer)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    for k in ("directory", "knoxville", "toronto"):
        cli.add_argument(k, type=Path)
    args = cli.parse_args()
    main(args.directory, args.knoxville, args.toronto)
