"""Check all forecast issues with the browser solver on an in-memory pipe.

No files containing person-level predictions are generated. Node receives
anonymous changes at issue time, never the outcome measurements.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import glucose_transit_verify as base
    from . import glucose_update as m
    from . import glucose_update_study as study
else:
    import glucose_transit_verify as base
    import glucose_update as m
    import glucose_update_study as study

SCRIPT = """
for (const p of process.argv.slice(1))require(p);
const {GlucoseUpdate:U,UpdateData:D,Transit:T}=globalThis.HWMStudio;
const req=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
let error=0;
const rows=[];
for(const group of req){
    const params=group.theta||D.points[group.method];
    const models=U.bank(params,T.history(group.meal.carbs,group.meal.watts));
    for(const [obs,sigma] of group.cases){
        const curve=U.forecast(models,obs,sigma);
        error=Math.max(error,curve.error);
        if(!curve.appeared.every((v,i)=>!i||v>=curve.appeared[i-1]))throw Error('mass decreases');
        rows.push([curve.at,curve.weights,...['rate','glucose','appeared'].map(k=>Array.from(curve[k]))]);
    }
}
console.log(JSON.stringify({rows,error}));
"""


def compare(obs, stanford, folds, population, asset=study.ASSET):
    """Test both exact fold coefficients and rounded browser exports."""
    schedules = base.schedules()
    expected = []
    requests = []
    scores = []

    def batch(model, h, method, case_list, publish=False):
        prior = getattr(model, method)
        history = m.transit.history(**schedules[h])
        bank = prior.predict(history[None])[0]
        requests.append(
            {
                "theta": None if publish else prior.points.tolist(),
                "method": method,
                "meal": schedules[h],
                "cases": case_list,
            }
        )
        for readings, noise in case_list:
            times = [p[0] for p in readings]
            y = [p[1] for p in readings]
            w = m.weights(bank, times, y, noise)
            rate, change = m.forecast(bank, times, y, noise)
            total = np.r_[0, np.cumsum(rate[:-1])]
            expected.append(
                (times[-1] if times else 0, w, np.stack([rate, change, total]))
            )

    def cases(first, second=None, others=()):
        single = [[30, float(first)]]
        plans = [([], 15), (single, 15)]
        if second is not None:
            plans.append((single + [[60, float(second)]], 15))
        for sigma in (7.5, 30):
            plans.append((single, sigma))
            if second is not None:
                plans.append((single + [[60, float(second)]], sigma))
        plans.extend(([[30, float(v)]], 15) for v in others)
        return plans

    for i, fold in enumerate(folds):
        for h in range(3):
            scores.append(len(expected))
            for method in study.METHODS:
                swaps = np.delete(obs[:, h, 1, 2], i) if method == "joint" else ()
                batch(fold, h, method, cases(obs[i, h, 1, 2], obs[i, h, 1, 5], swaps))
    split = len(expected)
    for method in study.METHODS:
        for h in range(5):
            batch(population, h, method, cases(43.25, 27.0), True)
    stanford_indices = []
    for i, v in enumerate(stanford[:, 0]):
        stanford_indices.append(len(expected))
        # All mismatched predictions occur in this same set of 51
        # forecasts with the inputs permuted, without refitting.
        for method in study.METHODS:
            batch(population, 3, method, cases(v), True)
    reply = study.data.node(
        SCRIPT,
        [base.JS, base.JS.with_name("hwm_glucose_update.js"), asset.resolve()],
        requests,
    )
    limits = []
    for j, (ref, current) in enumerate(zip(expected, reply["rows"], strict=True)):
        if ref[0] != current[0]:
            raise AssertionError("Forecast origin")
        deviations = [
            np.max(np.abs(ref[1] - current[1])),
            *np.max(np.abs(ref[2] - current[2:]), axis=1),
        ]
        limits.append(deviations)
        if max(deviations) > (1e-8 if j < split else 1e-5):
            raise AssertionError("Forecast differs")
    if not reply["error"] < 1e-8:
        raise AssertionError("Conservation")
    for a, b in [(0, split), (split, len(limits))]:
        if b > a:
            print(
                b - a,
                "forecasts, max error in weight, rate, plasma and grams",
                np.max(limits[a:b], axis=0),
            )
    print("Browser balance", reply["error"])
    return reply["rows"], scores, stanford_indices


def check_scores(obs, stanford, rows, bath_ids, external_ids, report):
    """Directly recompute errors from independently propagated minute states."""

    def check(key, pairs, source):
        for name, errors in pairs.items():
            target = source["scores"][name]
            if (
                abs(target["mae"] - np.mean(np.abs(errors))) > 1e-6
                or abs(target["bias"] - np.mean(errors)) > 1e-6
            ):
                raise AssertionError("MAE or bias mismatch in " + key + "/" + name)

    # The seven ordinary issues are followed by one observation swap
    # per other participant before starting the glucose-only block.
    second_block = 7 + len(obs) - 1
    for ch, measure in enumerate(study.ENDPOINTS):
        truth = obs[:, :, ch, :].reshape(-1, 12)
        for start, label in [(3, "after30"), (6, "after60")]:
            times = np.arange((start + 1) * 10, 121, 10)

            def errors(offset, ch=ch, times=times, truth=truth, start=start):
                values = np.array([rows[i + offset][2 + ch] for i in bath_ids])
                return values[:, times] - truth[:, start:]

            first = start == 3
            pairs = {
                "joint_prior": errors(0),
                "joint": errors(1 if first else 2),
                "glucose_prior": errors(second_block),
                "glucose": errors(second_block + (1 if first else 2)),
                "sigma_7_5": errors(3 if first else 4),
                "sigma_30": errors(5 if first else 6),
            }
            if first:
                pairs["mismatched"] = np.stack(
                    [errors(j) for j in range(7, second_block)]
                )
            else:
                pairs["first_only"] = errors(1)
            check(measure, pairs, report[label][measure])

    def external_error(offset):
        return (
            np.array([rows[i + offset][3][120] for i in external_ids]) - stanford[:, 1]
        )

    later = np.array([rows[i + 1][3][120] for i in external_ids])
    residual = later[None, :] - stanford[:, 1, None]
    check(
        "external",
        {
            "joint_prior": external_error(0),
            "joint": external_error(1),
            "sigma_7_5": external_error(2),
            "sigma_30": external_error(3),
            "glucose_prior": external_error(4),
            "glucose": external_error(5),
            "mismatched": residual[~np.eye(len(residual), dtype=bool)],
        },
        report["external"],
    )
    print("Recomputed primary and secondary ensemble point errors.")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("bath", type=Path)
    p.add_argument("stanford", type=Path)
    args = p.parse_args()
    obs, stanford, folds, model = study.prepare(args.bath, args.stanford)
    rows, bath_ids, external_ids = compare(obs, stanford, folds, model)
    check_scores(
        obs,
        stanford,
        rows,
        bath_ids,
        external_ids,
        json.loads(study.RESULT.read_text()),
    )


if __name__ == "__main__":
    main()
