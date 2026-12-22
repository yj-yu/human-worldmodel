# A missing sensor reading leaves the event history uncertain

[Research draft, Figure 9](https://yj-yu.github.io/human-worldmodel/research/passage.html#gaps) · [Plan 2120f43](https://github.com/yj-yu/human-worldmodel/blob/2120f437ae921c000d3bd6da6845a5a55e656f57/tools/evidence/PASSAGE_GAPS_PROTOCOL.md) · [Engine 6c00cc4](https://github.com/yj-yu/human-worldmodel/blob/6c00cc4c2ac7725297318d316e7068c1214544f1/src/human_worldmodel/learning/passage.py) · [All scores](passage_gaps.json) · [Local use and examples](../../docs/61-passage.md)

**Better point estimates for hidden readings did not translate into a clear gain in event forecasts.** When the +10 measurement was withheld, its conditional mean reconstructed the hidden value with lower RMSE than the average of +5 and +15 in both cohorts. Forecasts integrating over the hidden value had slightly higher probability error. Both intervals for this primary contrast included zero. Supplying the actual +10 reading instead reduced probability error in both cohorts in a secondary comparison.

## What was known at minute 15?

The [earlier analysis](PASSAGE_PREFIX.md) selected starts known to stay below a level for the first three bins. In this experiment a past visit could itself be hidden. We kept all complete isolated starts in the [original study](PASSAGE.md), including observed early rises, and simulated missing packets. This is an exploratory follow-up on previously examined cohorts. No intervention was tested.

A visit is a five-minute CGM median at least 20 mg/dL above the last premeal median. At +15 we forecast whether a visit had occurred or would occur by each of +20, +25, …, +60. Once reached it remains counted after a decline. All 783 starts in 56 people at Brno used parameters estimated without that person. All 171 starts in 14 people at Duke used the fixed all-Brno model. The outcome was never used to select the mask.

We hid three different subsets of the first three readings. **Fill** supplies the missing middle point by linear interpolation, the first two by linear interpolation from baseline, or the last by carrying +10 forward, then treats each substitute as exact. **Integrate** conditions the joint Gaussian on available readings alone. Exact coordinates go first. An orthogonal rotation restores triangular innovations for the unknown readings in time order. Each of 4,096 draws covers both the missing past and the future. **Recover** receives all three real readings by the same forecast time.

## Probability error

Lower mean squared error is better. Each person gets one vote after averaging over nine cutoffs within a start and starts within the person. Intervals use 10,000 paired participant resamples with the fitted predictions held fixed. They exclude uncertainty from refitting and dependence between training folds.

| Site and hidden minutes | Fill | Integrate | Recover | Integrate minus fill [95% interval] | People improved |
|---|---:|---:|---:|---:|---:|
| Brno +10 (primary) | 0.15875 | 0.15925 | 0.15268 | +0.00050 [−0.00108, +0.00203] | 26/56 |
| Duke +10 (primary) | 0.17599 | 0.17734 | 0.17183 | +0.00135 [−0.00193, +0.00507] | 7/14 |
| Brno +5 and +10 | 0.16217 | 0.16071 | 0.15268 | −0.00147 [−0.00333, +0.00024] | 31/56 |
| Duke +5 and +10 | 0.17994 | 0.18155 | 0.17183 | +0.00161 [−0.00257, +0.00656] | 8/14 |
| Brno +15 | 0.18712 | 0.18206 | 0.15268 | −0.00506 [−0.01464, +0.00453] | 31/56 |
| Duke +15 | 0.19513 | 0.21351 | 0.17183 | +0.01838 [−0.00424, +0.04412] | 7/14 |

Leaving the original forecast unchanged scored 0.21802 at Brno and 0.27096 at Duke. With +10 hidden, switching to 32,768 scrambled Sobol points yielded integrate minus fill of +0.00040 and +0.00160. Dropping one test person at a time gave ranges of +0.00031 to +0.00082 and +0.00012 to +0.00211 in the primary calculation. Neither check establishes superiority or equivalence.

**Recovery of +10** reduced the score relative to integration by 0.00658 [0.00298, 0.01020] at Brno and 0.00551 [0.00322, 0.00795] at Duke. It improved 40 of 56 and 13 of 14 participant scores respectively. The largest loss relative to complete observation occurred when +15 was missing. Recovering +15 improved 46 of 56 and 14 of 14 participant scores. This case also shortens the forecast from the most recent observation and reveals whether the level was reached in the last elapsed bin. Comparing these estimates alone cannot identify why the information helped. Secondary comparisons are descriptive and unadjusted.

## Reconstruction and timing are different targets

| Site with +10 hidden | Hidden RMSE fill → integrate | Future RMSE fill → integrate | By +30 fill → integrate | Observed by +30 |
|---|---:|---:|---:|---:|
| Brno | 4.39 → 4.04 | 20.79 → 20.78 | 46.9% → 48.8% | 47.4% |
| Duke | 1.25 → 0.92 | 22.06 → 21.95 | 37.8% → 40.0% | 24.9% |

RMSE uses mg/dL. Mean early probabilities remained too high at Duke. Even with all three true values, the Duke forecast by +30 was 38.8%. Actual packet losses can be related to movement, device processing or sensor values. We imposed masks on complete data with retrospective intake selection. Upstream smoothing, interpolation, meal timing and cohort differences may affect the results. Predictions concern sensor data on this grid. They cannot be used for medical alerts, treatment decisions or to infer internal organ concentrations.

## Reproduction and attribution

Use the original [verified releases and environment](PASSAGE.md#reproduce), with Python 3.12, NumPy 2.5.5 and SciPy 1.18.1. The two input directories must remain outside the checkout. The script verifies the original training snapshot and checks each conditional mean and covariance against a direct linear solve. Synthetic tests perturb hidden inputs and future outcomes.

```sh
export PYTHONPATH=src OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
python tools/evidence/passage_gaps.py "$work/brno" "$work/duke" --check
python tools/evidence/passage_parity.py "$work/brno" "$work/duke" --gaps
python -m pytest -q tests/test_passage_gaps.py tests/test_passage_outages.py tests/test_passage.py
```

The second command uses Node.js and Python with the same public weights. For the 954 single starts, three outage masks and three memory modes it checks 8,586 forecast issues. The maximum discrepancy was below 1.34 × 10⁻¹⁵ for 214,650 probabilities and below 1.43 × 10⁻¹³ mg/dL for 412,128 path values. This is a separate implementation check. The held-out study above uses full memory and refits for every Brno test participant.

See [full credit and source terms](INTAKE.md#credit) for Šaclová et al., [BUT CGM 1.0.0](https://doi.org/10.13026/hv8f-3w60), PhysioNet (CC BY 4.0), and Cho et al., [BIG IDEAs 1.1.3](https://doi.org/10.13026/aw6y-fc44), PhysioNet (ODC Attribution 1.0). We selected aligned episodes, masked readings and computed aggregate scores. No individual records, predictions or identifiers are distributed.
