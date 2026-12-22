# A pulse correction that depends on the schedule

[Plan before the new fit](MOTION_ADAPTER_PROTOCOL.md) · [Prior timing comparison](MOTION_ORDER.md) · [Complete aggregate results](motion_adapter.json) · [Code](motion_adapter.py)

**A schedule can be informative and still be too unreliable to use as a default.** With the recorded times, a 15-coefficient correction reduced pulse mean absolute error by 1.067 bpm in Brno. After imposing a ten-minute timing error, the estimated gain shrank to 0.154 bpm and the interval crossed zero. In HUPA-UCM, the direction reversed with the ten-minute error. These are retrospective changes to model inputs with the observed outcome fixed. They cannot tell us what delaying exercise would do to a person.

## What we changed

Predict the next hour of pulse without receiving any further readings. Use the [same two-hour history, recurrent model and data readers](MOTION_ORDER.md). Include every otherwise eligible hour with movement in that hour or the preceding ten minutes. In Brno this gives 978 hours in 56 people, comprising 526 previously analyzed hours in 56 people and 452 added hours in 51. In HUPA-UCM this gives 2,766 hours in 25 people, with 1,273 previous and 1,493 added hours, both in 25 people.

Fit an additive pulse adjustment using five activities at the current and two preceding bins. Fit the residual on a third group separate from the recurrent fit and test people in each Brno fold. For transfer, use Brno's pooled held-person residuals with the frozen all-Brno model. The calibration data therefore came from slightly different recurrent fits. No external target enters fitting. The [protocol](MOTION_ADAPTER_PROTOCOL.md) fixes the objective, grouping, loss and ablations.

At every step the adjustment depends only on motion up to that step. It can change the reported pulse without changing the hidden state, sensor history or glucose curve. The original model and the experimental adjustment saw the same schedule in each comparison. The delayed input inserts two empty bins and drops the last two. Withholding zeros all future motion and turns off the motion flag. Previous movement still enters the first two corrections.

## How much did it help?

**The primary contrast is the first row.** MAE is in bpm. The difference is adjusted minus original. Intervals are conditional 95% percentiles of 10,000 paired participant draws. First average within person, then weight people equally. The groups have different hours per person, so the all-hours estimate is not the weighted mean of the other two rows.

| Site and hours | Schedule | Original | Adjusted | Difference [95%] | Better / tied / worse |
|---|---|---:|---:|---:|---:|
| Brno all | recorded | 19.143 | 18.076 | −1.067 [−2.074, −0.013] | 38 / 0 / 18 |
| Brno all | +10 min | 20.404 | 20.250 | −0.154 [−0.901, +0.617] | 32 / 0 / 24 |
| Brno all | missing | 22.985 | 23.132 | +0.147 [+0.086, +0.213] | 15 / 5 / 36 |
| Brno previous | recorded | 19.845 | 17.914 | −1.932 [−2.918, −0.977] | 43 / 0 / 13 |
| Brno previous | +10 min | 21.477 | 20.944 | −0.533 [−1.323, +0.282] | 37 / 0 / 19 |
| Brno previous | missing | 23.796 | 23.934 | +0.138 [+0.073, +0.209] | 15 / 6 / 35 |
| Brno added | recorded | 17.418 | 18.294 | +0.875 [−0.754, +2.592] | 29 / 0 / 22 |
| Brno added | +10 min | 18.093 | 18.940 | +0.847 [−0.359, +2.105] | 23 / 1 / 27 |
| Brno added | missing | 20.914 | 21.096 | +0.182 [+0.093, +0.276] | 14 / 6 / 31 |
| HUPA all | recorded | 10.173 | 10.011 | −0.163 [−0.307, −0.023] | 15 / 0 / 10 |
| HUPA all | +10 min | 11.175 | 11.535 | +0.360 [+0.236, +0.479] | 2 / 0 / 23 |
| HUPA all | missing | 11.619 | 11.639 | +0.020 [−0.004, +0.048] | 12 / 1 / 12 |
| HUPA previous | recorded | 10.385 | 10.164 | −0.221 [−0.509, +0.083] | 16 / 0 / 9 |
| HUPA previous | +10 min | 11.997 | 12.340 | +0.343 [+0.097, +0.591] | 9 / 0 / 16 |
| HUPA previous | missing | 13.187 | 13.229 | +0.042 [−0.007, +0.092] | 5 / 5 / 15 |
| HUPA added | recorded | 10.047 | 9.937 | −0.110 [−0.210, −0.010] | 15 / 0 / 10 |
| HUPA added | +10 min | 10.677 | 11.039 | +0.362 [+0.296, +0.422] | 1 / 0 / 24 |
| HUPA added | missing | 10.658 | 10.648 | −0.009 [−0.034, +0.013] | 14 / 1 / 10 |

In Brno, the upper endpoint of the primary interval was only 0.013 bpm below zero. The added hours had a larger point estimate of error with correction. The same calibration fits saw both kinds of hour on other participants. This is weak evidence for a general correction. A distinct prospective population would be necessary to assess usefulness. Neither cohort represents that test.

### Recorded times, all eligible hours

| Measurement | Brno original → adjusted | HUPA original → adjusted |
|---|---:|---:|
| RMSE, bpm | 25.94 → 24.03 | 13.77 → 13.39 |
| Centered RMSE, bpm | 16.08 → 14.08 | 9.90 → 9.70 |
| Centered MSE change, bpm² | −60.15 [−91.56, −32.65] | −3.84 [−8.75, +0.64] |
| Squared mean error change, bpm² | −35.55 [−96.52, +27.96] | −6.56 [−9.09, −4.28] |
| Nominal 90% coverage | 85.64% → 87.82% | 97.00% → 97.18% |
| Predictions outside 35–220 bpm | 0% → 0.019% | 0% → 0% |
| RMS adjustment, bpm | 14.61 | 4.63 |

The intervals retained the original scale around a shifted location. Their coverage is descriptive. The full [JSON](motion_adapter.json) includes those checks for every schedule and subset. The large change in predicted pulse compared with the small MAE reduction and the schedule sensitivity argue against automatic use. **The shipped sensor step stays unchanged.** We do not export the fitted coefficients.

## Limits and next test

The initial analysis motivated the correction. Both datasets have been used repeatedly. Step counts are a coarse proxy for one activity and may share measurement artifacts with pulse. An intervention study would need a design that separates the effect of exercise timing from its recording. A nearer forecasting test would timestamp actual intentions, measure adherence separately and assign uncertainty to the schedule before seeing pulse. Keep separate scores for the initial plan and the revised prediction when an activity is reported late. A model that only works with perfect future logs cannot be used to promise a personal outcome.

## Reproduction and credits

Follow [the timing analysis](MOTION_ORDER.md#reproduce) through the eight frozen fits. With the same private directory and CPU environment, run

```bash
python tools/evidence/motion_adapter.py "$work/brno" "$work/timing-fits" "$work/hupa.zip" --check
python -m pytest -q tests/test_motion_order.py tests/test_motion_adapter.py
```

The script checks membership, the earlier counts and the unchanged error metrics in the original hours. It verifies that delayed activity cannot change a prediction before the first different input. The tests include an independent calculation of the gradient at the fitted optimum and replication invariance for a person's hours.

Derived from Šaclová et al., [BUT CGM 1.0.0](https://doi.org/10.13026/hv8f-3w60), and Hidalgo, Alvarado, Botella, Aramendi, Velasco and Garnica, [HUPA-UCM v1](https://doi.org/10.17632/3hbcscwz44.1), [data paper](https://doi.org/10.1016/j.dib.2024.110559). We filtered, aggregated and analyzed the records under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The sources do not endorse these comparisons.
