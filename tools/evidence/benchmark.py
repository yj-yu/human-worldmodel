"""Recreate descriptive model checks with two public research datasets.

Read pinned archives outside the checkout, stream model inputs to the JS solver
in memory and print aggregate errors. Never emit records or individual traces.
See README.md in this directory for access conditions and selection details.
"""

from __future__ import annotations

import argparse
from hashlib import file_digest
import io
import json
from pathlib import Path
import re
import subprocess
from zipfile import ZipFile

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
DYNAMICS = ROOT / "src/human_worldmodel/studio3d/assets/hwm_dynamics.js"
PAMAP = "76b3580bd5a804121f507717cb498c66a312ef5c774f4a78ac470e6558add352"
MACROS = "05c8b0e6f1a2757050aced55ce4bf6ab2ac9b30f2fd8ca193056812d9c621d4d"
POINTS = list(range(15, 121, 15))


def verified(path: Path, expected: str) -> ZipFile:
    with path.open("rb") as data:
        if file_digest(data, "sha256").hexdigest() != expected:
            raise ValueError("Unexpected archive version")
    return ZipFile(path)


def simulate(cases: list[dict]) -> list:
    script = """
    require(process.argv[1]);
    const {plan} = globalThis.HWMStudio.Dynamics;
    const cases = JSON.parse(require('fs').readFileSync(0,'utf8'));
    const results=cases.map(({person, event, key, start, times})=>{
      const x=plan(person,[event],180,start).data[key];
      return times.map(t=>x[t]-x[0]);
    });
    process.stdout.write(JSON.stringify(results));
    """
    if not cases:
        raise ValueError("No usable observations")
    result = subprocess.run(
        ["node", "-e", script, str(DYNAMICS)],
        input=json.dumps(cases, allow_nan=False),
        text=True, capture_output=True, check=True, timeout=60,
    )
    return json.loads(result.stdout)


def mean(values):
    return round(float(np.mean(values)), 2)


def pamap(source: Path) -> dict:
    # Protocol descriptions assign 4–6 km/h to walking, 5 mph to running
    # and under 10 mph to cycling. Individual speeds and fitness are unknown.
    rates = {4: ("walk", 5), 5: ("run", 8), 6: ("cycle", 15)}
    groups = {k: [] for k in rates}
    with verified(source, PAMAP) as outer, ZipFile(io.BytesIO(outer.read("PAMAP2_Dataset.zip"))) as z:
        for name in sorted(z.namelist()):
            if "/Protocol/" not in name or not name.endswith(".dat"):
                continue
            with z.open(name) as handle:
                df = pd.read_csv(handle, sep=" ", usecols=[0, 1, 2], header=None)
            df.columns = ["t", "activity", "hr"]
            means = {}
            for activity in (2, 4, 5, 6):
                steps = df.loc[df.activity == activity]
                if steps.empty or steps.t.max() - steps.t.min() < 90:
                    continue
                elapsed = steps.t.max() - steps.t
                last = steps.hr.groupby(elapsed.astype(int)).mean().reindex(range(60))
                if last.count() >= 45:
                    means[activity] = last.mean()
            if not 40 <= means.get(2, 0) <= 105:
                continue
            for k in rates.keys() & means.keys():
                groups[k].append((means[2], means[k] - means[2]))

    report = {}
    for k, (kind, amount) in rates.items():
        values = groups[k]
        predicted = simulate([
            dict(person={"hr": rest, "age": 27.22}, event=dict(kind=kind, amount=amount, duration=3),
                 times=[2, 3], key="hr", start=480)
            for rest, _ in values
        ])
        # Trapezoidal average over the last minute of a three-minute task.
        observed = np.array([d for _, d in values])
        estimated = np.mean(predicted, axis=1)
        report[kind] = dict(
            participants=len(values),
            observed_delta_bpm=mean(observed), predicted_delta_bpm=mean(estimated),
            mae_bpm=mean(np.abs(estimated-observed)), flat_mae_bpm=mean(np.abs(observed)),
            bias_bpm=mean(estimated-observed),
        )
    return report


def meal_cases(source, meal_type):
    keep = {"Timestamp", "Meal Type", "Carbs", "Amount Consumed", "Dexcom GL", "Protein", "Fat", "Fiber"}
    with verified(source, MACROS) as archive:
        with archive.open("CGMacros/bio.csv") as handle:
            bio = pd.read_csv(handle, encoding="latin-1", usecols=[
                "subject", "Body weight ", "Fasting GLU - PDL (Lab)", "A1c PDL (Lab)",
            ]).set_index("subject")
        for name in sorted(archive.namelist()):
            match = re.fullmatch(r"CGMacros/CGMacros-(\d+)/CGMacros-\1\.csv", name)
            if not match:
                continue
            participant = int(match[1])
            row = bio.loc[participant]
            kg = float(row["Body weight "]) * .45359237
            basal = float(row["Fasting GLU - PDL (Lab)"])
            if not (40 <= kg <= 160 and 70 <= basal < 100 and row["A1c PDL (Lab)"] < 5.7):
                continue
            with archive.open(name) as handle:
                df = pd.read_csv(handle, usecols=lambda c: c.strip() in keep).rename(columns=str.strip)
            df["t"] = pd.to_datetime(df.Timestamp, format="mixed")
            meals = df.loc[df["Meal Type"].notna()]
            for _, meal in meals.iterrows():
                if (str(meal["Meal Type"]).lower() != meal_type or meal["Amount Consumed"] != 100
                        or not 1 <= meal.Carbs <= 160):
                    continue
                offset = (meals.t - meal.t).dt.total_seconds() / 60
                if offset.between(-180, 120).sum() != 1:
                    continue
                minute = (df.t - meal.t).dt.total_seconds() / 60
                if minute.min() > -180:
                    continue
                mask = minute.between(-15, 120)
                signal = df.loc[mask, "Dexcom GL"].set_axis(minute.loc[mask])
                if not signal.index.is_unique or signal.reindex(range(-15, 121)).isna().any():
                    continue
                before = float(signal.reindex(range(-15, -4)).median())
                change = signal.reindex(POINTS).to_numpy() - before
                case = dict(
                    person=dict(mass=kg, glucose=basal), event=dict(kind="meal", amount=float(meal.Carbs)),
                    key="glucose", start=int(meal.t.hour)*60 + int(meal.t.minute), times=POINTS,
                )
                nutrients = {}
                for column in ("Fat", "Protein", "Fiber"):
                    value = meal[column]
                    if np.isfinite(value):
                        nutrients[column.lower()] = float(value)
                yield participant, case, change, nutrients


def meals(source: Path, meal_type: str) -> dict:
    ids, cases, obs, details = zip(*meal_cases(source, meal_type), strict=True)
    observed = np.array(obs)
    predicted = np.array(simulate(list(cases)))
    mixed = np.array(simulate([
        dict(case, event=dict(case["event"], **details[i])) for i, case in enumerate(cases)
    ]))
    if len(set(ids)) < 5:
        raise ValueError("Study sample too small for this comparison")

    # Summarise within participant first, avoiding domination by frequent loggers.
    def summary(x):
        return mean([np.mean(x[np.array(ids) == idx]) for idx in set(ids)])

    return dict(
        participants=len(set(ids)), meals=len(ids), minutes=POINTS,
        observed_delta_mg_dl=[summary(col) for col in observed.T],
        predicted_delta_mg_dl=[summary(col) for col in predicted.T],
        mixed_delta_mg_dl=[summary(col) for col in mixed.T],
        mixed_mae_mg_dl=summary(np.abs(mixed-observed)),
        mixed_bias_mg_dl=summary(mixed-observed),
        mae_mg_dl=summary(np.abs(predicted-observed)), flat_mae_mg_dl=summary(np.abs(observed)),
        bias_mg_dl=summary(predicted-observed),
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cgmacros", type=Path)
    parser.add_argument("--pamap", type=Path)
    options = parser.parse_args()
    if options.cgmacros:
        for meal_type in ("breakfast", "lunch"):
            print(meal_type, json.dumps(meals(options.cgmacros, meal_type)))
    if options.pamap:
        print(json.dumps(pamap(options.pamap), indent=2))
