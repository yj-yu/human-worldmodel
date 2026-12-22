"""Cross-bout changes with no measurement of the target walk in the input.

See RHYTHM_TRANSFER_PROTOCOL.md. Derived summaries only, AGH v1, CC BY 4.0.
"""

from __future__ import annotations

import argparse
import json
from itertools import pairwise
from pathlib import Path

import numpy as np

if __package__:
    from . import rhythm_study as study
else:
    import rhythm_study as study

data, fit = study.data, study.fit
PROTOCOL = "63e6ae0d49e68524a690d17ed2f26dbc7dbf5438"
OUT = Path(__file__).with_name("rhythm_transfer_results.json")
TARGETS = data.RATIOS[2:]
PAIRS = (("transfer", "command"), ("transfer", "previous"), ("previous", "command"))


def paired(d, successive=False):
    pairs = []
    for i in np.unique(d.person):
        ids = np.flatnonzero(d.person == i)
        ids = ids[np.argsort(d.order[ids])]
        if successive:
            pairs.extend(pairwise(ids))
        else:
            (prior,) = ids[d.ratio[ids] == 2]
            for new in ids[np.isin(d.ratio[ids], TARGETS)]:
                if d.order[new] <= d.order[prior]:
                    raise ValueError("Reference is not earlier")
                pairs.append((prior, new))
    u, t = np.array(pairs).T
    if not np.all((d.order[u] < d.order[t]) & (d.person[u] == d.person[t])):
        raise ValueError("Invalid pairing")
    return u, t


def eligible(d, u, t):
    ok = (
        np.isfinite(d.baseline[t])
        & np.isfinite(d.outcome[u])
        & np.isfinite(d.outcome[t])
    )
    complete = np.all(np.isfinite(d.baseline[t, :2]), axis=1) & np.isfinite(
        d.cadence[t]
    )
    return ok & complete[:, None]


def slope(d, u, t, train, verify=True):
    x = fit.logs(d.ratio[t] / d.ratio[u])
    valid = eligible(d, u, t)
    k = []
    for j in range(4):
        take = valid[:, j] & train
        pid = d.person[t[take]]
        cov = x[take]
        change = np.log(d.outcome[t[take], j] / d.outcome[u[take], j])
        ids, idx, n = np.unique(pid, return_inverse=True, return_counts=True)
        if len(ids) < 2:
            raise ValueError("Missing independent training pairs")
        w = 1 / n[idx]
        val = (w * cov @ change) / (fit.PENALTY + w * cov @ cov)
        if verify:
            xx = [np.sqrt(fit.PENALTY)]
            yy = [0.0]
            for a in ids:
                mask = pid == a
                xx.extend(cov[mask] / np.sqrt(mask.sum()))
                yy.extend(change[mask] / np.sqrt(mask.sum()))
            z = np.linalg.lstsq(np.array(xx)[:, None], np.array(yy), rcond=None)[0]
            np.testing.assert_allclose(z[0], val, atol=1e-13, rtol=0)
        k.append(val)
    return np.array([*k, k[1] - k[0]])


def all_weights(d):
    result = {}
    for key in ("fixed", "successive"):
        u, t = paired(d, successive=key == "successive")
        result[key] = slope(d, u, t, np.ones(len(u), bool)).tolist()
    return result


def split(d, u, t, i, ratios):
    # A test ratio is absent as either a starting or ending action.
    is_origin = np.isin(d.ratio[u], ratios)
    is_target = np.isin(d.ratio[t], ratios)
    recipient = d.person[t] == i
    return ~(recipient | is_origin | is_target), recipient & is_target


def predictions(d, u, t, commands, contrast=False):
    valid = eligible(d, u, t)
    previous = np.where(valid, d.outcome[u], np.nan)
    mult = np.full(previous.shape, np.nan)
    command = commands[t].copy()
    recipients = d.person[t]
    for i in np.unique(recipients):
        omitted = (
            [(2.5, 4)]
            if contrast
            else [(r,) for r in np.unique(d.ratio[t[recipients == i]])]
        )
        for ratios in omitted:
            train, test = split(d, u, t, i, ratios)
            k = slope(d, u, t, train)
            relative = d.ratio[t[test]] / d.ratio[u[test]]
            mult[test] = np.exp(np.log(relative[:, None]) * k)
            if contrast:
                fitting = (d.person != i) & ~np.isin(d.ratio, ratios)
                coefs = fit.coefficients(d, fitting, "command", verify=True)
                command[test] = fit.values(d, "command", coefs)[t[test]]
    transfer = previous * mult
    np.testing.assert_allclose(
        transfer[:, 0] * transfer[:, 4], transfer[:, 1], equal_nan=True
    )
    keep = np.isin(d.ratio[t], [2.5, 4]) if contrast else np.ones(len(t), bool)
    np.testing.assert_array_equal(np.isfinite(transfer), valid & keep[:, None])
    return {"command": command, "previous": previous, "transfer": transfer}, mult


def score(d, t, p, take):
    return {
        k: study.assess(
            d.person[t[take]],
            d.outcome[t[take], j],
            {s: x[take, j] for s, x in p.items()},
            PAIRS,
        )
        for j, k in enumerate(data.LABELS)
    }


def comparison(d, u, t, commands):
    estimates, _ = predictions(d, u, t, commands, contrast=True)
    lo = np.flatnonzero(d.ratio[t] == 2.5)
    hi = np.flatnonzero(d.ratio[t] == 4)
    np.testing.assert_array_equal(u[lo], u[hi])
    result = {}
    for j, k in enumerate(data.LABELS):
        delta = d.outcome[t[hi], j] - d.outcome[t[lo], j]
        changes = {
            s: p[hi, j] - p[lo, j] for s, p in estimates.items() if s != "previous"
        }
        changes["zero"] = np.zeros(len(lo))
        result[k] = study.assess(
            d.person[t[hi]],
            delta,
            changes,
            [("transfer", "command"), ("transfer", "zero"), ("command", "zero")],
        )
    return result


def exchange(absolute, ratio, target):
    """Reweight the recipients and the donor pool in every draw.

    absolute[i,r] is recipient i's free value times its out-of-sample
    multiplier for ratio r. ratio[j] uses only j's earlier and free walks.
    """
    n = absolute.shape[0]
    if (
        n < 10
        or not np.isfinite([absolute, target]).all()
        or np.any(~np.isfinite(ratio))
    ):
        raise ValueError("No complete matched panel")
    loss = np.abs(
        absolute[:, None, :] * ratio[None, :, None] - target[:, None, :]
    ).mean(axis=2)
    mine = np.diag(loss)

    def pooled(count):
        # Remove *all* copies of the recipient before averaging donors.
        others = count.sum(1)[:, None] - count
        ok = (others > 0).all(axis=1)
        divisor = others[ok]
        w = count[ok]
        donors = (w @ loss.T - w * mine) / divisor
        log_ratios = np.log(ratio)
        factor = np.exp(((w @ log_ratios)[:, None] - w * log_ratios) / divisor)
        estimate = absolute[None, :, :] * factor[:, :, None]
        centre = np.abs(estimate - target[None, :, :]).mean(axis=2)
        return np.column_stack(
            [
                (w * (mine - result)).sum(axis=1) / w.sum(1)
                for result in (donors, centre)
            ]
        )

    count = np.ones((1, n))
    estimates = pooled(count)[0]
    loo = pooled(count - np.eye(n))
    draws = np.random.default_rng(72319).integers(n, size=(10000, n))
    weights = np.stack([(draws == j).sum(axis=1) for j in range(n)], axis=1)
    values = pooled(weights)
    lo, hi = np.percentile(values, [2.5, 97.5], axis=0)
    # Directly enumerate individual donor fits once for the point check.
    delta = []
    for i in range(n):
        pool = np.delete(ratio, i)
        assignments = [
            float(np.mean(np.abs(absolute[i] * v - target[i]))) for v in pool
        ]
        geomean = np.prod(pool) ** (1 / len(pool))
        centre_error = np.mean(np.abs(absolute[i] * geomean - target[i]))
        delta.append([mine[i] - np.mean(assignments), mine[i] - centre_error])
    np.testing.assert_allclose(np.mean(delta, axis=0), estimates, atol=2e-12, rtol=0)
    out = {
        "people": n,
        "trials": int(target.size),
        "discarded": len(draws) - len(values),
        "own": float(mine.mean()),
    }
    for j, name in enumerate(("swap", "geometric")):
        out[name] = {
            "mae": float(mine.mean() - estimates[j]),
            "change": float(estimates[j]),
            "improved": int((np.array(delta)[:, j] < 0).sum()),
            "ci": [float(lo[j]), float(hi[j])],
            "loo_range": [float(loo[:, j].min()), float(loo[:, j].max())],
        }
    return out


def exchange_panel(d, u, t, p, mult, targets):
    # Donors are defined by prior measurements, never by the later outcomes.
    ids = np.unique(d.person)
    cells = []
    for i in ids:
        cells.append(
            [
                np.flatnonzero((d.person[t] == i) & (d.ratio[t] == r)).item()
                for r in targets
            ]
        )
    cells = np.array(cells)
    refs = u[cells[:, 0]]
    np.testing.assert_array_equal(u[cells], np.broadcast_to(refs[:, None], cells.shape))
    out = {}
    for j, k in enumerate(data.LABELS):
        ratio = d.outcome[refs, j] / d.baseline[refs, j]
        selection = (
            np.isfinite(ratio)
            & np.isfinite(d.baseline[refs, :2]).all(1)
            & np.isfinite(d.cadence[refs])
        )
        valid = cells[selection]
        absolute = d.baseline[t[valid], j] * mult[valid, j]
        values = ratio[selection]
        target = d.outcome[t[valid], j]
        np.testing.assert_allclose(
            values[:, None] * absolute, p["transfer"][valid, j], atol=1e-11, rtol=0
        )
        out[k] = exchange(absolute, values, target)
    return out


def study_result(d):
    earlier = fit.forecast(d, "joint")["command"]
    u, t = paired(d)
    pred, mult = predictions(d, u, t, earlier)
    screens = [("all", TARGETS)] + [(str(r), (r,)) for r in TARGETS]
    fixed = {}
    for key, targets in screens:
        row = score(d, t, pred, np.isin(d.ratio[t], targets))
        diag = exchange_panel(d, u, t, pred, mult, targets)
        for k in data.LABELS:
            np.testing.assert_allclose(
                row[k]["models"]["transfer"]["mae"], diag[k]["own"], atol=1e-12, rtol=0
            )
        fixed[key] = {"errors": row, "exchange": diag}
    pairs = {}
    prior, now = paired(d, True)
    next_pred, _ = predictions(d, prior, now, earlier)
    shift = d.ratio[now] - d.ratio[prior]
    for key, mask in [
        ("all", shift != 0),
        ("increase", shift > 0),
        ("decrease", shift < 0),
    ]:
        pairs[key] = (
            score(d, now, next_pred, mask)
            if len(np.unique(d.person[now[mask]])) >= 10
            else None
        )
    return study.rounded(
        {
            "protocol": PROTOCOL,
            "source": data.EXPECTED,
            "credit": "Molina Arias et al., AGH v1, CC BY 4.0. doi:10.58032/AGH/D5WLM0, derived comparisons",
            "reference": fixed,
            "four_minus_two_point_five": comparison(d, u, t, earlier),
            "successive": pairs,
        }
    )


def run(folder: Path, check: bool):
    d = fit.batch(data.load(folder)[0])
    result = study_result(d)
    text = (
        json.dumps(
            result, indent=2, ensure_ascii=False, allow_nan=False, sort_keys=True
        )
        + "\n"
    )
    if check:
        if OUT.read_text(encoding="utf-8") != text:
            raise ValueError("Transfer checks disagree")
    else:
        OUT.write_text(text, encoding="utf-8")
    print(
        "Transfer minus Command",
        result["reference"]["all"]["errors"]["q"]["changes"]["transfer-command"],
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("--check", action="store_true")
    opts = parser.parse_args()
    run(opts.source, opts.check)
