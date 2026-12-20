"""Re-derive key paired MAEs from the verified sensor study files.

Run sensor_external.py first. Requires pandas and openpyxl. See
SENSOR_PROTOCOL.md for attribution and research-only terms of use.
This check uses a separate tabular loader and batch conditioning.
It shares the frozen JS physiology and development coefficients.
"""

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np
import pandas as pd

r = Path(__file__).resolve().parent
scores = json.loads((r / "sensor_external.json").read_text())["results"]
w = json.loads((r / "sensor_fit.json").read_text())["weights"]
G = 18.0182


def brno(work, shift=0):
    for folder in sorted([p for p in (work / "but-cgm").iterdir() if p.is_dir()]):

        def frame(key, when, folder=folder):
            return pd.read_csv(
                folder / (folder.name + "_" + key + ".csv"),
                sep=";",
                decimal=",",
                index_col=0,
                parse_dates=[when],
            )

        signals = (
            frame("CGM", "Timestamp")["Glycemia"]
            .astype(float)
            .groupby(level=0)
            .median()
            .sort_index()
            * G
        )
        meals = (
            frame("meals", "Time")[["Carbs", "Fats", "Protein"]]
            .astype(float)
            .groupby(level=0)
            .sum()
            .sort_index()
        )
        meals.index += pd.to_timedelta(shift, unit="min")
        for t, food in meals.iterrows():
            gaps = (meals.index - t).total_seconds() / 60
            if ((gaps >= -180) & (gaps <= 120)).sum() > 1:
                continue
            v = food.values
            if not ((v >= [1, 0, 0]) & (v <= [160, 90, 120])).all():
                continue
            d = (signals.index - t).total_seconds() / 60
            if d.min() > -180 or d.max() < 120:
                continue
            sig = signals.to_numpy()
            earlier = sig[(d >= -15) & (d < 0)]
            prefix = (d > 0) & (d <= 30)
            if len(earlier) < 2 or prefix.sum() < 2 or d[prefix].max() <= 25:
                continue
            idx = [np.argmin(abs(d - s)) for s in (60, 120)]
            if not all(
                abs(d[i] - s) <= 2.5 for i, s in zip(idx, (60, 120), strict=True)
            ):
                continue
            sig = sig - np.median(earlier)
            yield (
                folder.name[:3],
                list(v) + [0],
                d[prefix].to_numpy(),
                sig[prefix],
                sig[idx],
                None,
            )


def lough(work, onset):
    for i, sheet in enumerate(
        pd.read_excel(work / "breakfast.xlsx", usecols="A:C", sheet_name=None).values()
    ):
        df = sheet.dropna(subset=["time"]).set_index("time")
        c = df.iloc[:, 0].dropna() * G
        b = df.iloc[:, 1].dropna() * G
        base = c.loc[-30:-20]
        if len(base) < 2 or -45 not in b:
            continue
        sig = c - base.median()
        early = sig[(c.index > onset) & (c.index <= 30 + onset)]
        targets = [onset + 60, onset + 120]
        if (
            len(early) < 2
            or early.index.max() <= 25 + onset
            or any(t not in b or t not in sig for t in targets)
        ):
            continue
        yield (
            str(i),
            list(np.array([0.76 / 4, 0.1 / 9, 0.14 / 4, 0]) * 2121 / 4.184),
            early.index.to_numpy() - onset,
            early.to_numpy(),
            sig[targets].to_numpy(),
            (b[targets] - b[-45]).to_numpy(),
        )


# Independent path into the browser solver through its study API.
def curves(rows):
    script = """
for(const m of ['dynamics','meal_model','pathway'])require('./src/human_worldmodel/studio3d/assets/hwm_'+m+'.js')
const values=JSON.parse(require('fs').readFileSync(0,'utf8'));
const out=values.map(([amount,fat,protein,fiber])=>Array.from(HWMStudio.Pathway.study({kind:'meal',amount,fat,protein,fiber}).fixed))
console.log(JSON.stringify(out))
"""
    p = subprocess.run(
        ["node", "-e", script],
        cwd=r.parents[1],
        input=json.dumps([r[1] for r in rows]),
        capture_output=True,
        text=True,
        check=True,
    )
    return np.asarray(json.loads(p.stdout))


def solve(t, z, phys):
    # Condition all observed sensor data at once instead of sequential updates.
    h = np.concatenate([t, [60, 120]])
    B = np.ones((len(h), 7))
    for j, m in enumerate([12, 25, 45, 70, 105, 150], 1):
        B[:, j] = np.exp(4 * (np.log(h / m) + 1 - h / m))
    ok = len(t)
    K = B @ w["covariance"] @ B.T + np.eye(len(h)) * 25
    g = np.linalg.solve(K[:ok, :ok], K[:ok, ok:]).T
    u = phys - w["reference"]
    decay = np.exp(-np.arange(121) / 15)
    lag = np.convolve(u, decay)[:121] * (1 - np.exp(-1 / 15))
    increment = np.stack([u, u - lag], axis=1) @ w["nutrient"] / 40
    mu = B @ w["mean"]
    forecast = lambda m: m[-2:] + g @ (z - m[:-2])
    return {
        "timing": forecast(mu),
        "action": forecast(mu + np.interp(h, np.arange(121), increment)),
        "fixed_update": phys[[60, 120]]
        + (z[-1] - np.interp(t[-1], np.arange(121), phys))
        * np.exp((t[-1] - np.array([60, 120])) / 45),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "directory", type=Path, help="Version-checked files from sensor_external.py"
    )
    work = parser.parse_args().directory.resolve()
    if work.is_relative_to(r.parents[1]):
        raise ValueError("Keep evaluation data outside the checkout")
    for name, source in [
        ("brno", brno(work)),
        ("brno_shift_minus10", brno(work, -10)),
        ("loughborough", lough(work, -15)),
        ("loughborough_at_completion", lough(work, 0)),
    ]:
        rows = list(source)
        print(name, len(rows))
        expected = scores[name]
        if expected["sensor"]["episodes"] != len(rows):
            raise ValueError("mismatched sample size")
        predictions = [
            solve(row[2], row[3], a) for row, a in zip(rows, curves(rows), strict=True)
        ]
        for k in predictions[0]:
            for label, j in [("sensor", 4), ("plasma", 5)]:
                if label not in expected:
                    continue
                errors = pd.DataFrame(
                    [
                        abs(p[k] - case[j])
                        for p, case in zip(predictions, rows, strict=True)
                    ],
                    index=[r[0] for r in rows],
                )
                result = errors.groupby(level=0).mean().mean()
                table = expected[label]["scores"][k]["mae"]
                np.testing.assert_allclose(
                    [*result, result.mean()], table, atol=0.000051, rtol=0
                )
        people = len({record[0] for record in rows})
        if expected["sensor"]["people"] != people:
            raise ValueError("participant count")
        print(name, "pass", people)


if __name__ == "__main__":
    main()
