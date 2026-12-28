"""Context stress tests for the public liver position model. See LIVER_CONTEXT_PLAN.md."""

from __future__ import annotations

import argparse
import csv
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import liver_position as model
else:
    import liver_position as model


PLAN = "a4b9bd37706e79d783b51dcbed59bbfb820dd7a2"
DRAWS = 256
BUDGETS = (2, 4, 8, 16, 32)


def cell_panel(a):
    """Change only the normalization reference for positive measurements.

    The input is already log2 intensity minus the complete cell median. A
    second subtraction cancels that offset exactly for the retained panel.
    """
    ok = np.isfinite(a).any(axis=1)
    out = a.copy()
    out[ok] -= np.nanmedian(a[ok], axis=1, keepdims=True)
    return out


def difference(a, b, seed=None):
    delta = np.asarray(a) - np.asarray(b)
    result = dict(
        delta=float(delta.mean()),
        median=float(np.median(delta)),
        better=int((delta < 0).sum()),
        equal=int((delta == 0).sum()),
    )
    if seed is not None:
        rng = np.random.default_rng(seed)
        sample = delta[rng.integers(0, len(delta), size=(10000, len(delta)))]
        result["interval"] = np.quantile(sample.mean(axis=1), [0.025, 0.975]).tolist()
    return result


def shifted(raw, mean):
    """Translate shared predictions by the mean of all other cells."""
    if len(raw) < 2:
        raise ValueError("No reference cells")
    return np.clip(raw - (raw.sum() - raw) / (len(raw) - 1) + mean, 0, 1)


def marker_ref(x, candidates):
    """For a batch of candidate sets, cut the reference at two detections."""
    n = np.isfinite(candidates).sum(axis=1)
    total = np.nansum(candidates, axis=1)
    return x - np.divide(total, n, out=np.full_like(total, np.nan), where=n >= 2)


def references(y, i, rng):
    ids = np.flatnonzero(np.arange(len(y)) != i)
    if not len(ids):
        raise ValueError("No reference cells")
    sample = rng.permuted(np.broadcast_to(ids, (DRAWS, len(ids))), axis=1)
    for k in BUDGETS:
        yield str(k), sample[:, :k]
    for key, sign in (("central", 1), ("portal", -1)):
        order = np.argsort(sign * y[ids], kind="stable")
        yield key, ids[order[:8]][None, :]


def stress(x, y, shared, local, mean, rng):
    """Simulate reference subsets. The measured positions set biased samples only."""
    raw = model.standardize(x, shared.center, shared.scale) @ shared.slope + shared.intercept
    results = {}
    for i, truth in enumerate(y):
        for name, peers in references(y, i, rng):
            v = marker_ref(x[i], x[peers])
            estimate = local.predict(v)
            translated = np.clip(raw[i] - raw[peers].mean(axis=1) + mean, 0, 1)
            stats = results.setdefault(name, [])
            stats.append(
                [
                    peers.shape[1],
                    np.abs(estimate - truth).mean(),
                    (estimate - truth).mean(),
                    np.abs(translated - truth).mean(),
                    (translated - truth).mean(),
                ]
            )
    return {name: np.mean(entries, axis=0) for name, entries in results.items()}


def compare(d, control, testmask, rng=None):
    x = d.panel()
    local = model.local_reference(x, d.groups)
    limited = cell_panel(x)
    own = model.local_reference(limited, d.groups)
    g = d.groups
    pred = {k: np.full(len(g), np.nan) for k in ("shared", "shift", "local", "panel", "panel_local")}
    summary = []
    for person in np.unique(g[testmask]):
        test = g == person
        train = control & ~test
        y = d.position[train]
        people = g[train]
        mean = model.weights(people) @ y

        def fitted(z):
            return model.fit(z[train], y, people)

        full = fitted(x)
        fit_local = fitted(local)
        raw = model.standardize(x[test], full.center, full.scale) @ full.slope + full.intercept
        pred["shared"][test] = np.clip(raw, 0, 1)
        pred["local"][test] = fit_local.predict(local[test])
        pred["shift"][test] = shifted(raw, mean)
        pred["panel"][test] = fitted(limited).predict(limited[test])
        pred["panel_local"][test] = fitted(own).predict(own[test])
        if rng is not None:
            summary.append(stress(x[test], d.position[test], full, fit_local, mean, rng))
    truth = d.position[testmask]
    groups = g[testmask]
    values = {name: x[testmask] for name, x in pred.items()}
    mae = {name: model.per_person(abs(v - truth), groups) for name, v in values.items()}
    out = dict(
        people=len(np.unique(groups)),
        cells=len(truth),
        scores={name: model.metrics(truth, v, groups) for name, v in values.items()},
        local_vs_shift=difference(mae["local"], mae["shift"], 5311 if summary else None),
        shift_vs_shared=difference(mae["shift"], mae["shared"]),
        local_vs_shared=difference(mae["local"], mae["shared"]),
    )
    if summary:
        zones = np.minimum(4, (5 * truth).astype(int))
        out["edges"] = {}
        for j, k in [(0, "central"), (4, "portal")]:
            idx = zones == j
            out["edges"][k] = {
                name: model.metrics(truth[idx], v[idx], groups[idx]) for name, v in values.items()
            }
        out["stress"] = {}
        for k in summary[0]:
            trials = np.stack([r[k] for r in summary])
            n = trials[:, 0]
            out["stress"][k] = dict(
                size=[int(n.min()), float(n.mean()), int(n.max())],
                local=float(trials[:, 1].mean()),
                local_bias=float(trials[:, 2].mean()),
                shift=float(trials[:, 3].mean()),
                shift_bias=float(trials[:, 4].mean()),
            )
    return out


def evaluate(folder):
    study = model.load_study(folder)
    with (folder / "scDVP_filtered.tsv").open(encoding="utf-8") as f:
        header = next(csv.reader(f, delimiter="\t"))[1:]
    keep = np.array([not h.startswith("Individual_") for h in header])
    if (~keep).sum() != 41 or len(np.unique(study.groups[~keep])) != 1:
        raise ValueError("Unexpected column set")
    control = study.control
    all_control = compare(study, control, control, np.random.default_rng(5312))
    disrupted = compare(study, control, ~control)
    reduced = compare(study, control & keep, control & keep)
    result = dict(plan=PLAN, draws=DRAWS, control=all_control, disrupted=disrupted, reduced=reduced)
    frozen = json.loads((model.HERE / "liver_position_results.json").read_text())
    for k in ("control", "disrupted"):
        for name in ("local", "shared"):
            if abs(result[k]["scores"][name]["mae"] - frozen[k]["results"][name]["mae"]) > 1e-8:
                raise ValueError("Original benchmark mismatch")
    return result


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    p.add_argument("--check", action="store_true")
    p.add_argument("--output", type=Path, default=model.HERE / "liver_context_results.json")
    args = p.parse_args()
    result = model.stable(evaluate(args.folder))
    text = json.dumps(result, indent=2, allow_nan=False) + "\n"
    if args.check:
        if args.output.read_text(encoding="utf-8") != text:
            raise SystemExit("Context results differ")
    else:
        args.output.write_text(text, encoding="utf-8")
    for k in ("control", "disrupted", "reduced"):
        group = result[k]
        print(
            k,
            group["people"],
            group["cells"],
            {name: round(s["mae"], 5) for name, s in group["scores"].items()},
        )
        print(group["local_vs_shift"])
    for size, o in result["control"]["stress"].items():
        print(size, o["size"], o["local"], o["shift"], o["local_bias"], o["shift_bias"])


if __name__ == "__main__":
    main()
