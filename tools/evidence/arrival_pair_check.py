"""Read the source again with pandas, evaluate the original torch cells and
independently compute primary absolute errors, changes and uncertainty.
Only aggregate counts and discrepancies are printed.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from zipfile import ZipFile

import numpy as np

if __package__:
    from . import arrival_assets as assets
    from . import arrival_forward as forward
    from . import arrival_pair_study as study
else:
    import arrival_assets as assets
    import arrival_forward as forward
    import arrival_pair_study as study

RECIPES = ((66, 10.5, 22), (66, 10.5, 66), (66, 42, 22), (24, 10.5, 22))


def check(ok, message):
    if not ok:
        raise ValueError(message)


def read(path):
    import pandas as pd

    outputs = []
    with ZipFile(path) as z:
        files = sorted(
            x
            for x in z.namelist()
            if Path(x).suffix == ".csv"
            and Path(x).stem.startswith("CGMacros-")
            and Path(x).stem == Path(x).parent.name
        )
        check(len(files) == 45, "Archive layout")
        for j, name in enumerate(files):
            with z.open(name) as handle:
                table = pd.read_csv(
                    handle,
                    low_memory=False,
                    usecols=lambda x: (
                        x.strip()
                        in {
                            "Timestamp",
                            "Carbs",
                            "Fat",
                            "Protein",
                            "Fiber",
                            "Meal Type",
                            "Amount Consumed",
                            "Dexcom GL",
                            "Libre GL",
                            "HR",
                        }
                    ),
                )
            table.columns = table.columns.str.strip()
            if "Amount Consumed" not in table:
                continue
            table.index = pd.to_datetime(table.Timestamp, format="ISO8601")
            table = table.sort_index()
            meals = table["Meal Type"].str.strip().str.lower()
            sensor = table[["Dexcom GL", "Libre GL", "HR"]].copy()
            for k in sensor.columns:
                a, b = (35, 220) if k == "HR" else (40, 400)
                sensor[k] = sensor[k].where(sensor[k].between(a, b))
            for stamp, row in table[meals.eq("breakfast")].iterrows():
                grams = tuple(row[k] for k in ("Carbs", "Fat", "Protein"))
                if (
                    row.Fiber != 0
                    or row["Amount Consumed"] != 100
                    or grams not in RECIPES
                ):
                    continue
                before = stamp - pd.Timedelta(hours=2)
                stop = stamp + pd.Timedelta(minutes=29)
                prefix = sensor.loc[before:stop]
                if not prefix.index.equals(
                    pd.date_range(start=before, periods=150, freq="min")
                ):
                    continue
                if meals.loc[before:stop].notna().sum() != 1:
                    continue
                x = prefix.groupby(np.arange(150) // 5).median()
                x.iloc[-3:, :2] = np.nan
                if min(x.iloc[3:27, :2].count()) < 18 or x.iloc[26, :2].isna().any():
                    continue
                if x.HR.iloc[-24:].count() < 18 or np.isnan(x.HR.iloc[-1]):
                    continue
                goal = stamp + pd.Timedelta(minutes=55)
                window = sensor.loc[goal : goal + pd.Timedelta(minutes=4)]
                y = window.iloc[:, :2].median().to_numpy()
                if not np.isfinite(y).all() or not window.index.equals(
                    pd.date_range(start=goal, periods=5, freq="min")
                ):
                    y = np.full(2, np.nan)
                outputs.append(
                    (j, int(stamp.timestamp()), RECIPES.index(grams), x.to_numpy(), y)
                )
    return outputs


def run_networks(nets, records, mode):
    """Batch hypotheses, with each full history recomputed independently."""
    import torch

    glucose, pulse = {
        "guard": (27, 30),
        "start": (24, 30),
        "pre": (21, 30),
        "both": (21, 21),
    }[mode]
    n = len(records)
    history = np.full((n * 2, 36, 2), np.nan)
    for i, (_, _, _, x, _) in enumerate(records):
        for d in range(2):
            history[i * 2 + d, :glucose, 0] = x[:glucose, d]
            history[i * 2 + d, :pulse, 1] = x[:pulse, 2]
    clock = np.array([stamp % 86400 for _, stamp, *_ in records])
    angle = (np.repeat(clock, 2)[:, None] + np.arange(-24, 12) * 300) * (
        2 * np.pi / 86400
    )
    x = np.zeros((2 * n, 36, 13), dtype=np.float32)
    x[:, :, 0] = np.sin(angle)
    x[:, :, 1] = np.cos(angle)
    x[:, :30, 11] = 1
    doses = np.array([RECIPES[r[2]] for r in records])
    proposals = {"reported": doses, "now": doses, "omit": doses * 0}
    for alt in (1, 2, 3):
        mid = (np.array(RECIPES[0]) + RECIPES[alt]) / 2
        proposals[("midpoint", alt)] = np.tile(mid, (n, 1))
        proposals[("exchanged", alt)] = np.stack(
            [RECIPES[0] if r[2] else RECIPES[alt] for r in records]
        )
    results = {}
    labels = forward.a.normalize(history)
    for key, grams in proposals.items():
        branch = x.copy()
        branch[:, 30 if key == "now" else 24, 2:5] = np.repeat(grams, 2, axis=0) / [
            50,
            20,
            25,
        ]
        features, _ = forward.a.features(branch, labels)
        with torch.no_grad():
            rows = [
                net(torch.from_numpy(features), torch.from_numpy(labels))
                for net in nets
            ]
            mu = (
                np.stack([r[0][:, -1, 0].double().numpy() for r in rows]).mean(axis=0)
                * 20
                + 100
            )
            half = (
                np.stack([r[1][:, -1, 0].double().numpy() for r in rows]).mean(axis=0)
                * 20
                * np.log(10.0)
            )
        results[key] = (mu.reshape(-1, 2), half.reshape(-1, 2))
    return results


def contrasts(records, point, report):
    y = np.stack([r[-1] for r in records])
    groups = {}
    for i, (who, _, recipe, *_) in enumerate(records):
        if recipe in (0, 3) and np.isfinite(y[i]).all():
            groups.setdefault(who, {0: [], 3: []})[recipe].append(i)
    costs = []
    for who in sorted(groups):
        ids = groups[who]
        if not all(ids.values()):
            continue

        def contrast(values, ids=ids):
            return values[ids[3]].mean(axis=0) - values[ids[0]].mean(axis=0)

        target = contrast(y)
        costs.append(
            [
                np.abs(contrast(point[k][0]) - target).mean()
                for k in ("reported", ("midpoint", 3))
            ]
        )
    check(len(costs) == report["people"], "Pair count")
    a, b = np.array(costs).T
    metrics = report["device"]["same"]["difference"]
    check(abs(metrics["mae"]["reported"] - a.mean()) < 0.0001, "Reported MAE")
    check(abs(metrics["mae"]["midpoint"] - b.mean()) < 0.0001, "Midpoint MAE")
    differences = a - b
    resampled = np.random.default_rng(60831).choice(
        differences, size=(10000, len(costs))
    )
    lo, hi = np.quantile(resampled.mean(axis=1), [0.025, 0.975])
    stats = metrics["reported_minus"]["midpoint"]
    for key, value in (
        ("change", differences.mean()),
        ("lower", lo),
        ("upper", hi),
        ("improved", (a < b).sum()),
    ):
        check(abs(stats[key] - value) < 0.0001, "Check participant contrast " + key)


def verify(path):
    reference = study.data.dataset(path)
    records = read(path)
    check(len(records) == len(reference.issues), "Issue count")
    for entry, issue, label in zip(
        records, reference.issues, reference.outcomes, strict=True
    ):
        check(entry[:3] == (issue.owner, issue.time, issue.recipe), "Issue ordering")
        check(
            np.allclose(entry[3], issue.values, rtol=0, atol=1e-8, equal_nan=True),
            "Input mismatch",
        )
        check(
            np.allclose(entry[4], label, rtol=0, atol=1e-8, equal_nan=True),
            "Label mismatch",
        )
    print("Paired prefixes and target sets", len(records), flush=True)
    document = json.loads(study.OUTPUT.read_text())
    nets = forward.models(json.loads(assets.read(assets.MODEL, assets.PIN))["net"])
    count = 0
    maxima = np.zeros(2)
    for mode in ("guard", "start", "pre", "both"):
        expected = run_networks(nets, records, mode)
        observed = study.model.run(reference.issues, mode)
        for key, (mu, radius) in expected.items():
            values = (
                getattr(observed, key)
                if isinstance(key, str)
                else getattr(observed, key[0])[key[1]]
            )
            maxima = np.maximum(
                maxima,
                [
                    np.max(np.abs(mu - values.location)),
                    np.max(np.abs(radius - values.radius)),
                ],
            )
            count += mu.size
        contrasts(records, expected, document["estimates"][mode]["D"])
    check(maxima.max() < 0.0001, "Observer inconsistency")
    return {
        "locations": count,
        "radii": count,
        "max_point": float(maxima[0]),
        "max_radius": float(maxima[1]),
    }


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("archive", type=Path)
    print(verify(p.parse_args().archive))
