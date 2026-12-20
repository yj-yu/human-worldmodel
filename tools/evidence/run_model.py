"""Estimate speed-conditioned running cycles. See RUN_PROTOCOL.md.

Use the source files outside the repository. All exports are group fits
and scores. No individual trial enters the browser package.
"""

from __future__ import annotations

import argparse
import json
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path

import numpy as np

if __package__:
    from .run_data import COLUMNS, DOI, HERE, JOINTS, SPEEDS, load
else:
    from run_data import COLUMNS, DOI, HERE, JOINTS, SPEEDS, load

FIT = HERE / "run_fit.json"
DEV = HERE / "run_scores.json"
EVAL = HERE / "run_extension.json"
HARMONICS = 8
CENTER = 3.5
PREFIX = np.arange(0, 26, 5)
NOISE = 16.0
TAIL = slice(26, COLUMNS)
TIMING = ("timing", "sensitivity", "contact_first")
FIELDS = ("cadence_spm", "duty_fraction")
SEED = 4543435


def basis():
    phase = np.arange(COLUMNS) * 2 * np.pi / COLUMNS
    angle = np.arange(1, HARMONICS + 1)[:, None] * phase
    return np.vstack((np.ones(COLUMNS), np.cos(angle), np.sin(angle)))


BASIS = basis()


def project(curves):
    spectrum = np.fft.rfft(curves, axis=-1)[..., : HARMONICS + 1] / COLUMNS
    return np.concatenate(
        (
            spectrum.real[..., :1],
            2 * spectrum.real[..., 1:],
            -2 * spectrum.imag[..., 1:],
        ),
        axis=-1,
    )


def linear(speed, y):
    design = np.column_stack((np.ones(len(speed)), np.asarray(speed) - CENTER))
    if np.linalg.matrix_rank(design) < 2:
        raise ValueError("Training requires distinct speeds")
    return np.linalg.lstsq(design, y.reshape(len(speed), -1), rcond=None)[0].reshape(
        2, *y.shape[1:]
    )


def predict(weights, speed):
    return weights[0] + (speed - CENTER) * weights[1]


@dataclass(frozen=True)
class Model:
    mean: np.ndarray
    angles: np.ndarray
    gain: np.ndarray
    timing: dict[str, tuple[np.ndarray, np.ndarray]]

    def curve(self, speed):
        return predict(self.angles, speed) @ BASIS

    def posterior(self, speed, observed):
        """Six known bins for each joint. No tail or distal timing inputs."""
        if (
            observed.shape != (len(JOINTS), len(PREFIX))
            or not np.isfinite(observed).all()
        ):
            raise ValueError(
                "Expected hip, knee and ankle at phases 0, 5, 10, 15, 20, 25"
            )
        prior = self.curve(speed)
        offset = observed - prior[:, PREFIX]
        return prior + (self.gain @ offset.ravel()).reshape(prior.shape)


def fit(records):
    speed = np.array([r.speed for r in records])
    angles = np.stack([r.angles for r in records])
    mean = project(angles.mean(0))
    coefficients = project(linear(speed, angles))
    fitted = np.stack([predict(coefficients, v) @ BASIS for v in speed])
    residual = angles - fitted
    residual -= residual.mean(0)
    past = residual[:, :, PREFIX].reshape(len(speed), -1)
    cross = residual.reshape(len(speed), -1).T @ past / (len(speed) - 1)
    gram = past.T @ past / (len(speed) - 1)
    gain = np.linalg.solve(gram + NOISE * np.eye(len(gram)), cross.T).T
    timing = {}
    for field in TIMING:
        subset = [r for r in records if getattr(r, field) is not None]
        if len({r.speed for r in subset}) < 2:
            continue
        yy = np.stack([getattr(r, field) for r in subset])
        timing[field] = (yy.mean(0), linear([r.speed for r in subset], yy))
    return Model(mean, coefficients, gain, timing)


def training(data, person, speed=None):
    return [r for r in data if r.person != person and r.speed != speed]


def angle_losses(a, b):
    diff = np.abs(a - b)
    return {"all": diff.mean(), **dict(zip(JOINTS, diff.mean(-1), strict=True))}


def score(model, item):
    speed = item.speed
    target = item.angles
    prior = model.curve(speed)
    constant = model.mean @ BASIS
    head = target[:, PREFIX].copy()
    offset = (head - prior[:, PREFIX]).mean(1, keepdims=True)
    conditional = model.posterior(speed, head)
    result = {}
    for method, curve in (("phase", constant), ("speed", prior)):
        for joint, loss in angle_losses(target, curve).items():
            result[f"degrees.{method}.{joint}"] = loss
    for method, pred in (
        ("speed", prior),
        ("hold", np.broadcast_to(head[:, -1:], target.shape)),
        ("offset", prior + offset),
        ("conditional", conditional),
    ):
        for joint, loss in angle_losses(target[:, TAIL], pred[:, TAIL]).items():
            result[f"tail.{method}.{joint}"] = loss
    for field, (mean, coef) in model.timing.items():
        actual = getattr(item, field)
        if actual is None:
            continue
        for method, prediction in (("mean", mean), ("speed", predict(coef, speed))):
            for name, value in zip(FIELDS, np.abs(actual - prediction), strict=True):
                result[f"{field}.{method}.{name}"] = value
    return result


def collapse(scores):
    by_meter = defaultdict(lambda: defaultdict(list))
    for person, trial in scores:
        for key, loss in trial.items():
            by_meter[key][person].append(loss)
    return {
        k: {i: float(np.mean(v)) for i, v in values.items()}
        for k, values in by_meter.items()
    }


def difference(a, b):
    if a.keys() != b.keys():
        raise ValueError("Unpaired observations")
    delta = np.array([a[k] - b[k] for k in sorted(a)])
    rng = np.random.Generator(np.random.PCG64(SEED))
    draws = rng.choice(delta, size=(10000, len(delta))).mean(1)
    return {
        "people": len(delta),
        "improved": int((delta < -1e-10).sum()),
        "difference": delta.mean(),
        "interval": np.quantile(draws, [0.025, 0.975]),
    }


def summarize(scores, intervals=True):
    stats = collapse(scores)
    if not stats:
        raise ValueError("No eligible observations")
    result = {
        "n_people": len(stats["degrees.speed.all"]),
        "trials": len(scores),
        "mae": {k: np.mean(list(v.values())) for k, v in stats.items()},
    }
    if intervals:
        for name, first, second in [
            ("speed_minus_phase", "degrees.speed.all", "degrees.phase.all"),
            ("conditional_minus_speed", "tail.conditional.all", "tail.speed.all"),
            ("conditional_minus_offset", "tail.conditional.all", "tail.offset.all"),
        ]:
            result[name] = difference(stats[first], stats[second])
    return result


def evaluate(train, *, drop_speed=False, extension=None):
    examples = train if extension is None else extension
    fitted = {}
    errors = defaultdict(list)
    paired = defaultdict(dict)
    for item in examples:
        blocked = (
            (item.person, item.speed if drop_speed else None)
            if extension is None
            else (None, None)
        )
        if blocked not in fitted:
            fitted[blocked] = fit(training(train, *blocked))
        model = fitted[blocked]
        errors[item.speed].append((item.person, score(model, item)))
        paired[item.person][item.speed] = (item.angles, model.curve(item.speed))
    scores = [s for group in errors.values() for s in group]
    result = {
        "pooled": summarize(scores),
        "speed_m_s": {str(k): summarize(v, False) for k, v in sorted(errors.items())},
    }
    if not drop_speed:
        candidates = []
        for v in paired.values():
            if min(SPEEDS) in v and max(SPEEDS) in v:
                a, x = v[min(SPEEDS)]
                b, y = v[max(SPEEDS)]
                candidates.append([np.abs(b - a), np.abs((b - a) - (y - x))])
        if candidates:
            zero, trained = np.mean(candidates, axis=0)
            result["fast_minus_slow"] = {
                "people": len(candidates),
                "phase_degrees": angle_losses(zero, 0),
                "speed_degrees": angle_losses(trained, 0),
            }
    return result


def signal_audit(data):
    all_speeds = {}
    for speed in SPEEDS:
        rows = [r for r in data if r.speed == speed]
        if not rows:
            continue
        group = {"n": len(rows)}
        for name in TIMING:
            timing = [getattr(r, name) for r in rows if getattr(r, name) is not None]
            paired = [
                (getattr(r, name)[0], r.peak_cadence)
                for r in rows
                if getattr(r, name) is not None and r.peak_cadence is not None
            ]
            if timing:
                group[name] = {
                    "n": len(timing),
                    **dict(zip(FIELDS, np.mean(timing, 0), strict=True)),
                }
                if paired:
                    x, y = np.asarray(paired).T
                    group[name]["peak_n"] = len(paired)
                    group[name]["peak_cadence_spm"] = y.mean()
                    group[name]["peak_mae_spm"] = np.abs(x - y).mean()
        all_speeds[str(speed)] = group
    return all_speeds


def package(data):
    model = fit(data)
    return {
        "source": DOI,
        "license": "CC BY 4.0",
        "credit": "Fukuchi, Fukuchi & Duarte. Group fit to published joint profiles and force events.",
        "people": len({r.person for r in data}),
        "trials": len(data),
        "speeds_m_s": SPEEDS,
        "center_m_s": CENTER,
        "harmonics": HARMONICS,
        "period": COLUMNS,
        "joints": JOINTS,
        "prefix_pct": PREFIX,
        "variance_deg2": NOISE,
        "phase": model.mean,
        "speed": model.angles,
        "gain": model.gain,
        "timing_method": "contact_first",
        "timing_columns": FIELDS,
        "timing": model.timing["contact_first"][1],
    }


def compact(obj):
    if isinstance(obj, dict):
        return {k: compact(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple, np.ndarray)):
        return [compact(v) for v in obj]
    if isinstance(obj, (float, np.floating)):
        if not np.isfinite(obj):
            raise ValueError("Nonfinite result")
        return round(float(obj), 9) or 0
    if isinstance(obj, np.integer):
        return int(obj)
    return obj


def emit(path, result, write=False):
    payload = compact(result)
    if write:
        path.write_text(
            json.dumps(
                payload,
                ensure_ascii=False,
                indent=2 if path != FIT else None,
                separators=(",", ":") if path == FIT else None,
                allow_nan=False,
            )
            + "\n",
            encoding="utf8",
        )
    elif payload != json.loads(path.read_text(encoding="utf8")):
        raise ValueError(f"{path.name} did not reproduce")
    print("Wrote" if write else "Verified", path.name)


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("data", type=Path)
    cli.add_argument(
        "--download",
        action="store_true",
        help="Retrieve missing files from Figshare outside the repo.",
    )
    cli.add_argument("--extension", action="store_true")
    output = cli.add_mutually_exclusive_group(required=True)
    output.add_argument("--write", action="store_true")
    output.add_argument("--check", action="store_true")
    args = cli.parse_args()
    train, audit = load(args.data, download=args.download)
    if not train:
        raise ValueError("No development participants")
    emit(FIT, package(train), args.write and not args.extension)
    if args.extension:
        extra, audit = load(
            args.data, download=args.download, extension=True, seen=train
        )
        report = {
            "audit": audit,
            "signals": signal_audit(extra),
            "extension": evaluate(train, extension=extra),
        }
        comparison = report["extension"]
        target = EVAL
    else:
        report = {
            "audit": audit,
            "signals": signal_audit(train),
            "new_person_and_speed": evaluate(train, drop_speed=True),
            "new_person": evaluate(train),
        }
        comparison = report["new_person_and_speed"]
        target = DEV
    emit(target, report, args.write)
    print("Primary subset", audit)
    print("Speed minus phase", compact(comparison["pooled"]["speed_minus_phase"]))
    print(
        "Conditioned minus speed",
        compact(comparison["pooled"]["conditional_minus_speed"]),
    )


if __name__ == "__main__":
    main()
