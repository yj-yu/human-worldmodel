# When should a forecast use a movement cue?

[Exploratory specification](https://github.com/yj-yu/human-worldmodel/blob/f961921/tools/evidence/CUE_PROTOCOL.md) · [Training digest](cue_train.json) · [All results](cue_results.json) · [Earlier comparisons](ACTIVITY.md)

The previous pulse forecast was trained with glucose and action logs and tested without them. Could that explain the large number of missed high-step endpoints? **The gap persisted when training entirely on watch data.** The new models learned asymmetric intervals in Spain. On the same nine survey IDs as before, 88.8% of one-hour pulse measurements fell inside the adjusted interval overall and 45.2% at high-step endpoints. In the latter subset all misses were above the upper bound.

These analyses were designed after the earlier results and reused the data. The models differ in training, architecture, inputs and target. This comparison shows the pattern can arise without missing glucose. It cannot estimate the isolated effect of adding or removing a sensor.

## Direct watch forecasts

One GRU per input variant and seed reads two hours of five-minute pulse medians and clock, with or without historical recorded steps. A linear readout estimates the probability of high steps and three sets of ordered 5th, 50th and 95th pulse percentiles per horizon. Only the direct set is used prospectively in this calculation. Two auxiliary sets use the high or low label in the training loss. High denotes at least 300 recorded steps in the final five minutes.

The models use 25 participants in Spain for development (five folds of 15 fit, five calibration and five evaluation), then all 25 to fit the models transferred to the other data. For transfer the other groups at each site supply the interval correction. The quantile correction uses the signed distance to the more violated end. We changed weighting and quantile conventions from [Romano et al.](https://doi.org/10.48550/arXiv.1905.03222) as [specified](CUE_PROTOCOL.md#model-and-loss). Intervals are empirical. Rows with missing endpoints and histories of inadequate density are excluded as in the [source flow](ACTIVITY.md#what-entered-the-estimates).

| 60 minutes, history of pulse and steps | Matched groups | Eligible / high times in these groups | Overall → high coverage | High minus overall, pp [95% limits] | Mean full width, bpm | MAE, bpm |
|---|---:|---:|---:|---:|---:|---:|
| HUPA-UCM development | 23 | 40,858 / 1,182 | 89.5 → 52.4% | −37.08 [−43.16, −30.96] | 33.4 → 39.5 | 7.84 → 26.01 |
| Fitbit Apr–May | 9 | 7,350 / 258 | 88.8 → 45.2% | −43.60 [−56.63, −28.40] | 36.3 → 39.9 | 8.85 → 34.66 |
| Fitbit earlier | 6 | 2,319 / 99 | 88.7 → 38.0% | −50.60 [−62.38, −39.82] | 36.8 → 40.8 | 9.25 → 39.95 |
| MMASH | 2 | 336 / 16 | withheld | withheld | withheld | withheld |

At least five high endpoints per group are required. Group averages weight each ID equally, and 95% intervals resample groups with the original fits fixed. The two survey periods overlap substantially by ID. There is no participant-level linkage to verify how many distinct people those IDs represent.

* The gap was negative in 8/9 April–May IDs. At 30 and 120 minutes the gaps were −38.07 and −35.69 points. Even before local calibration, at 60 minutes coverage was 86.9% overall and 41.8% at high steps among the same IDs. The [previous scale procedure](ACTIVITY.md) covered 91.2% and 24.9%. This descriptive comparison reuses the same evaluation data.
* The pulse-only variant covered 88.7% and 47.2% on the same watch IDs. Adding recent steps lowered the all-ID interval score by 0.86 [0.17, 1.53] bpm but changed high-step coverage by −1.94 [−3.87, 0.00] points. The event probability had a Brier score of 0.02949, close to 0.02960 from a constant prevalence estimated in Spain.
* In the retrospective reference, the **actual** label selected the high or low conditional forecast. During high-step periods in April–May the MAE fell to 15.87 bpm, coverage rose to 91.3% and mean width increased to 80.49 bpm. This gives the predictor additional information and changes both the point and the width. No test label enters the direct forecast. In Italy the high branch had too little support, so the direct calibration correction was used at all 4,166 one-hour origins. High-step results and the cue experiment are withheld there.

## The false-positive trade-off

Suppose a movement cue switches to the predicted high-step quantiles. Without a cue keep the direct forecast. There were **no observations of intentions**. This is an imposed switch rule. For an event indicator `Y`, assume the cue is independent of forecast errors conditional on `Y`. Its sensitivity `s` is the probability of a cue among high endpoints. Its false-positive rate `f` is the probability of a cue among all other endpoints. This is different from asking how many announced activities happen.

For each origin, compute the interval score with the high branch and subtract the direct score to obtain `D`. This is a difference between forecasts for the very same measurement. Score differences use bpm, and lower is better. Weight observations equally inside each ID and then weight IDs equally, using **all eligible IDs**. Then

```text
A = mean(Y × D)
B = mean((1 − Y) × D)
Expected score change = s × A + f × B
Expected share of cues with high steps = s × prevalence / (s × prevalence + f × (1 − prevalence))
```

The second fraction is undefined if the expected cue count is zero. The coefficients include prevalence. Do not multiply them by it a second time.

| One hour | Groups | Weighted event frequency | A | B | Break-even f at s = 80% | Range omitting one group |
|---|---:|---:|---:|---:|---:|---:|
| Spain, development | 25 | 2.37% | −2.29 | +213.14 | 0.86% | 0.74–0.91% |
| Survey Apr–May | 13 | 3.05% | −5.15 | +59.82 | 6.89% | 3.81–7.82% |
| Survey earlier | 13 | 2.56% | −5.94 | +74.13 | 6.42% | 3.71–7.16% |

These omission ranges keep the calibration fits fixed. They are sensitivity summaries. At 80% sensitivity the implied changes are as follows.

| False-positive rate | Spain, change [95% limits] | Survey Apr–May, change [95% limits] | Survey earlier, change [95% limits] |
|---:|---:|---:|---:|
| 0% | −1.83 [−2.62, −1.18] | −4.12 [−8.55, −1.18] | −4.76 [−9.58, −1.24] |
| 1% | +0.30 [−0.60, +1.07] | −3.52 [−7.93, −0.58] | −4.01 [−8.79, −0.56] |
| 5% | +8.82 [+6.98, +10.62] | −1.13 [−5.39, +1.85] | −1.05 [−5.79, +2.27] |
| 10% | +19.48 [+16.22, +22.79] | +1.86 [−2.26, +4.98] | +2.66 [−2.29, +6.12] |

In April–May, sensitivity 80% and a 5% false-positive rate imply only 33.5% of positive cues coincide with high steps. Many more low-step periods are available to trigger false positives. The expected high-step coverage of 82.1% is invariant to the false-positive rate under the imposed rule. The costs, apparent break-even point and total score depend strongly on the dataset, calibration procedure and forecasting rule. In particular the high-branch width differed between Spain and the survey. The estimates do not prescribe when to trust a user or how to exercise.

A useful prospective study would timestamp plans before the forecast, separate intention changes from clock offsets, and record realized activity using a device independent of pulse measurement. It should evaluate a forecast informed by the **reliability** of a cue and compare it with this hard switch. The imposed rates and branch selection here are hypotheses for such a study.

## Reproduce

See [source terms and archive downloads](ACTIVITY.md#reproduction-and-licenses). Use the same private directory and Python environment.

```sh
python tools/evidence/cue_train.py "$work/hupa.zip" "$work/quantiles" --jobs 3 --check
python tools/evidence/cue_score.py "$work/hupa.zip" "$work/fitness.zip" "$work/MMASH.zip" "$work/quantiles" --check
python tools/evidence/cue_review.py "$work/hupa.zip" "$work/fitness.zip" "$work/quantiles"
python -m pytest tests/test_cue.py tests/test_activity_intervals.py
```

Two complete CPU runs of 24 fits took 140 and 144 seconds in this environment. They yielded identical weight digests and aggregate reports. [A separate implementation](cue_review.py) rebuilt the Spanish and April–May records by calendar bins. It used direct GRU gates in double precision, NumPy weighted quantiles and expected losses computed per row at four imposed rates. It recovered the paired samples, the one-hour forecasting metrics and both crossovers within numerical tolerances. It did not retrain the models independently.

Derived from the pulse and step data in Hidalgo et al., [HUPA-UCM](https://doi.org/10.17632/3hbcscwz44.1), and Furberg et al., [Fitbit](https://doi.org/10.5281/zenodo.53894) via the [v2 mirror](https://www.kaggle.com/datasets/arashnic/fitbit/versions/2), CC BY 4.0. Contains information from [MMASH](https://doi.org/10.13026/cerq-fc86) by Rossi et al., made available under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/). The scripts above and the [earlier transformation steps](ACTIVITY.md#reproduction-and-licenses) provide the algorithm for reproducing any derived MMASH database under the same license. Keep all records and trained files out of public repositories.
