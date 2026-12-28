"""Reproduce the frozen mixed-meal transfer using aggregate group means.

Source details, limitations and attribution in GLYCOGEN_PLAN.md and GLYCOGEN.md.
No individual or clinical data required. Only --verify-source needs xlrd.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
import zipfile
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
ASSETS = ROOT / "src/human_worldmodel/studio3d/assets"
RESULTS = HERE / "glycogen_transfer_results.json"
BROWSER = ASSETS / "hwm_glycogen_data.js"
PLAN = "8b576a427f24a7952fd05d043402606d6d90ebe5"
ARCHIVE = "33d6780d9b0e735d1abc2218b091cc9f890c57fcf2b75726d0bb0980b64dd340"

# Taylor et al. JCI 1996, figure 3 upper panel, study A (group means).
TIME = np.array([0, 120, 150, 180, 260, 290, 360, 470, 560])
MORNING = np.array([207, 249, 260, 280, 296, 290, 294, 259, 244])
# König, Bulik & Holzhütter, PLOS Comput Biol 2012, Dataset S1, CC BY.
# Taylor1996 time & concentration. Same experiment as the series above.
OVERLAP = np.array([206.604, 247.358, 259.434, 279.057, 295.660])
# Krssak et al. Diabetes 2004, figure 3A. Control-group means digitized by
# König and colleagues. Minutes from dinner, mmol/L liver, through 8 h.
DINNER = np.array(
    [
        [-27.17335, 272.46899],
        [-12.46388, 273.77548],
        [74.05334, 267.74084],
        [88.64997, 284.65427],
        [101.48196, 291.16232],
        [119.77711, 305.47607],
        [193.26802, 319.81198],
        [206.08434, 328.48767],
        [218.92574, 333.69513],
        [231.82355, 331.09915],
        [310.84341, 344.13669],
        [323.78827, 335.03781],
        [338.58548, 324.20557],
        [347.85373, 314.67169],
        [428.87958, 304.73309],
        [439.99710, 293.89938],
        [456.51822, 299.10834],
        [465.75513, 293.90970],
    ]
)
WINDOWS = ((60, 120), (180, 240), (300, 360), (420, 480))
MEALS = {
    "breakfast": dict(
        amount=824 * 0.673 / 4, protein=824 * 0.142 / 4, fat=824 * 0.185 / 9, gi=1, duration=10
    ),
    "dinner": dict(amount=83.6, protein=23.2, fat=24, gi=0.65, duration=10),
}
TAUS = np.arange(15, 481)
N = int(TIME[-1])
NAMES = ("flat", "accumulation", "uptake", "intake", "same_curve")


def verify_source(path: Path):
    """Compare the two transcribed extracts to the specified public supplement."""
    if hashlib.sha256(path.read_bytes()).hexdigest() != ARCHIVE:
        raise ValueError("Unexpected S1 archive")
    import xlrd

    with zipfile.ZipFile(path) as z:

        def subset(suffix, rows, col):
            book = xlrd.open_workbook(file_contents=z.read(f"Koenig2012_{suffix}.xls"))
            sheet = book.sheet_by_index(0)
            return np.array([sheet.row_values(i, col, col + 2) for i in rows])

        np.testing.assert_allclose(
            subset("glycogen", range(82, 87), 1), np.column_stack((TIME[:5], OVERLAP)), rtol=0, atol=1e-8
        )
        values = subset("Krssak2004", range(6, 28), 12)
        np.testing.assert_allclose(values[:18], DINNER, rtol=0, atol=1e-8)
        np.testing.assert_array_less(840, values[18:, 0])
        np.testing.assert_array_less(values[18:, 0], 900)


def simulate(meals):
    """Obtain virtual feeding and absorption for each mixed meal from the actual engine."""
    js = """
    const D = (require(process.argv[1]), globalThis.HWMStudio.Dynamics);
    const specs = JSON.parse(process.argv[2]);
    const output = {};
    for (const [name, options] of Object.entries(specs)) {
      const meal = D.makeEvent('meal', 0, options);
      const start = name.startsWith('breakfast') ? 480 : 1020;
      const run = D.plan({}, [meal], Number(process.argv[3]), start);
      const mass = D.metabolism(run).mass;
      output[name] = [Array.from(mass.consumed), Array.from(mass.absorbed)];
    }
    process.stdout.write(JSON.stringify(output));
    """
    proc = subprocess.run(
        ["node", "-e", js, str(ASSETS / "hwm_dynamics.js"), json.dumps(meals), str(N)],
        check=True,
        text=True,
        capture_output=True,
        timeout=45,
    )
    data = json.loads(proc.stdout)
    out = {}
    for name, spec in meals.items():
        x = np.array(data[name], dtype=float)
        if (
            x.shape != (2, N + 1)
            or not np.all(np.isfinite(x))
            or np.any(x[:, 0] != 0)
            or np.min(np.diff(x)) < -1e-8
            or np.any(x[1] > x[0] + 1e-8)
            or abs(x[0, -1] - spec["amount"]) > 1e-8
        ):
            raise ValueError("Expected conserved meal")
        out[name] = x
    return out


def impulse(tau):
    age = (np.arange(N) + 0.5) / np.asarray(tau)[..., None]
    return age * np.exp(1 - age)


def fit(morning, values=MORNING):
    """Use only indicated postmeal training targets. Rows are candidate shapes."""
    intake, absorbed = morning
    truth = values[1:] - values[0]
    times = TIME[1:]

    def projection(x):
        num = np.sum(x * truth, axis=-1)
        denom = np.sum(x * x, axis=-1)
        return np.maximum(0, num / denom)

    def delay(cumulative):
        pulses = np.diff(cumulative)
        # Arbitrary finite-support pulse train convolved with each kernel,
        # sampled only at the eight postmeal training times.
        drivers = np.array([np.pad(pulses[:t][::-1], (0, N - t)) for t in times])
        shapes = np.einsum("ij,kj->ik", impulse(TAUS), drivers)
        gains = projection(shapes)
        error = np.sum((shapes * gains[:, None] - truth) ** 2, axis=1)
        i = int(error.argmin())
        return dict(tau=int(TAUS[i]), gain=float(gains[i]))

    return dict(
        accumulation=dict(gain=float(projection(absorbed[times]))),
        uptake=delay(absorbed),
        intake=delay(intake),
    )


def predict(meal, fits, reference):
    """Independent discrete convolution. Browser code uses a two-state recursion."""

    def delayed(x, model):
        p = fits[model]
        series = p["gain"] * np.convolve(np.diff(x), impulse(p["tau"]))[:N]
        return np.r_[0.0, series]

    return {
        "flat": np.zeros(N + 1),
        "accumulation": fits["accumulation"]["gain"] * meal[1],
        "uptake": delayed(meal[1], "uptake"),
        "intake": delayed(meal[0], "intake"),
        "same_curve": delayed(reference[1], "uptake"),
    }


def score(y, estimates):
    y = np.asarray(y)
    if not (len(y) and np.all(np.isfinite(y))):
        raise ValueError("Empty or invalid target")
    out = {}
    for k, pred in estimates.items():
        if np.shape(pred) != y.shape or not np.all(np.isfinite(pred)):
            raise ValueError("Invalid estimates")
        residual = pred - y
        out[k] = dict(
            mae=np.mean(abs(residual)),
            bias=np.mean(residual),
            rmse=np.sqrt(np.mean(residual**2)),
            peak_error=abs(np.max(pred) - np.max(y)),
            peak_index=int(np.argmax(pred)),
        )
    return out


def evaluate(series, breakfast="breakfast", dinner="dinner", baseline_shift=0, values=MORNING):
    training = series[breakfast]
    fits = fit(training, values)
    prediction = predict(series[dinner], fits, training)
    start = DINNER[:2, 1].mean() + baseline_shift
    t, data = DINNER[2:].T
    y = data - start

    def collapse(row):
        return np.array([row[m].mean() for m in masks])

    masks = np.array([(t >= left) & (t <= right) for left, right in WINDOWS])
    if not np.all(masks.sum(axis=0) == 1) or not np.all(masks.sum(axis=1) == 4):
        raise ValueError("Unexpected acquisition times")
    pred = {k: np.interp(t, np.arange(N + 1), row) for k, row in prediction.items()}
    observed = collapse(y)
    grouped = {k: collapse(row) for k, row in pred.items()}
    window_metrics = score(observed, grouped)
    p = {k: row[TIME] for k, row in predict(training, fits, training).items()}
    return dict(
        breakfast=dict(
            time=TIME,
            concentration=values,
            delta=values - values[0],
            predictions=p,
            scores=score(values[1:] - values[0], {k: v[1:] for k, v in p.items()}),
        ),
        fits=fits,
        dinner=dict(
            premeal=DINNER[:2],
            baseline=start,
            time=t,
            concentration=data,
            delta=y,
            predictions=pred,
            scores=score(y, pred),
        ),
        windows=dict(
            limits=WINDOWS,
            time=collapse(t),
            delta=observed,
            predictions=grouped,
            peak_index=int(np.argmax(observed)),
            scores=window_metrics,
        ),
        primary_difference=window_metrics["uptake"]["mae"] - window_metrics["accumulation"]["mae"],
    )


def analyze():
    overrides = [
        ("breakfast150", "breakfast", dict(amount=150)),
        ("dinner5", "dinner", dict(duration=5)),
        ("dinner20", "dinner", dict(duration=20)),
        ("dinner_fast", "dinner", dict(gi=1)),
        ("breakfast_mixed", "breakfast", dict(gi=0.65)),
    ]
    specs = MEALS | {name: MEALS[source] | change for name, source, change in overrides}
    series = simulate(specs)
    main = evaluate(series)
    choices = {name: {source: name} for name, source, _ in overrides}
    choices.update(
        supplement=dict(values=np.r_[OVERLAP, MORNING[len(OVERLAP) :]]),
        lower_start=dict(baseline_shift=-5),
        higher_start=dict(baseline_shift=5),
    )
    sensitivity = {}
    for label, options in choices.items():
        result = evaluate(series, **options)
        sensitivity[label] = dict(
            fits=result["fits"], scores=result["windows"]["scores"], difference=result["primary_difference"]
        )
    return dict(
        plan=PLAN,
        source=["10.1172/JCI118379", "10.2337/diabetes.53.12.3048", "10.1371/journal.pcbi.1002577.s001"],
        training_n=8,
        transfer_n=7,
        units="mmol/L liver",
        specs=specs,
        overlap=OVERLAP,
        overlap_discrepancy=max(abs(MORNING[:5] - OVERLAP)),
        **main,
        sensitivity=sensitivity,
    )


def ready(x):
    if isinstance(x, dict):
        return {key: ready(v) for key, v in x.items()}
    if isinstance(x, (tuple, list, np.ndarray)):
        return [ready(v) for v in x]
    if isinstance(x, (float, np.floating)):
        return round(float(x), 10)
    if isinstance(x, np.integer):
        return int(x)
    return x


def render():
    return json.dumps(ready(analyze()), indent=2, ensure_ascii=False, allow_nan=False) + "\n"


def browser(report):
    """Only public means and fitted coefficients are needed for the interactive view."""
    data = {k: report[k] for k in ("fits", "source")}
    for name, number in (("breakfast", "training_n"), ("dinner", "transfer_n")):
        group = report[name]
        data[name] = dict(
            meal=report["specs"][name],
            n=report[number],
            baseline=group["concentration"][0] if name == "breakfast" else group["baseline"],
            means=list(zip(group["time"], group["concentration"], strict=True)),
            horizon=N if name == "breakfast" else WINDOWS[-1][-1],
        )
    data["windows"] = report["windows"]["limits"]
    payload = json.dumps(data, separators=(",", ":"), allow_nan=False)
    return (
        "/* Generated by tools/evidence/glycogen_transfer.py. See tools/evidence/GLYCOGEN.md.\n"
        " * Taylor et al. 1996. Krssak et al. 2004 means digitized by König et al. 2012 (CC BY). */\n"
        "globalThis.HWMStudio.GlycogenData = Object.freeze(" + payload + ");\n"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--verify-source", type=Path, metavar="S1_ZIP")
    modes = parser.add_mutually_exclusive_group(required=True)
    modes.add_argument("--check", action="store_true")
    modes.add_argument("--write", action="store_true")
    args = parser.parse_args()
    if args.verify_source:
        verify_source(args.verify_source)
    text = render()
    report = json.loads(text)
    for path, content in ((RESULTS, text), (BROWSER, browser(report))):
        if args.write:
            path.write_text(content, encoding="utf-8")
        elif path.read_text(encoding="utf-8") != content:
            raise SystemExit(f"Update {path.name}")
    print("Dinner window MAE (mmol/L liver)")
    for name, s in report["windows"]["scores"].items():
        print(f"{name:>16} {s['mae']:.4f}")
