# Forecasts before and after the second food entry

[Illustrated draft](https://yj-yu.github.io/human-worldmodel/research/intake.html) · [Figure and table generator](intake_paper.py) · [Plan, 0748435](https://github.com/yj-yu/human-worldmodel/blob/0748435c251eceec899d1b040b492d5069edec04/tools/evidence/INTAKE_UPDATE_PROTOCOL.md) · [Original study](INTAKE.md) · [Estimates and intervals](intake_update_results.json)

**Most of the observed improvement over merging all food at the start was already present before the second intake.** In a replay that refreshed the forecast at the second entry, adding its nutrients shifted glucose forecasts by about 3 mg/dL on average. Error differences were small and uncertain. Incorporating a recent sensor value helped more than adding a diary entry in these data. Simple persistence remained competitive at Duke.

This is a follow-up to [the previous results](https://github.com/yj-yu/human-worldmodel/tree/726ef34d547817a297a6b6eb68128e9d01612e4f/tools/evidence/INTAKE.md), which informed these questions. All observations, model families, participant splits and the assumed 15 min per entry were reused. The intervals exclude uncertainty in design choices, transfer to new populations and reporting delays.

## Where did the earlier difference come from?

All values are changes in absolute error in mg/dL. Negative favors the first choice. For each participant we kept the denominator of the entire two-hour score, even for terms supported on only part of that interval. Errors before the next intake were identical with all entries and with the first alone. This follows from the time evolution and was checked on every prefix.

| Contribution to the full two hours | Brno, 56 people, 594 starts | Duke, 11 people, 61 starts |
|---|---:|---:|
| First only minus merged, before second | −0.482 [−0.742, −0.276] | −0.733 [−1.902, +0.227] |
| First only minus merged, after second | +0.093 [−0.106, +0.272] | −0.149 [−0.983, +0.595] |
| Logged minus first only, after second | −0.137 [−0.360, +0.098] | +0.008 [−0.974, +1.060] |
| Sum, logged minus merged | −0.526 [−0.835, −0.281] | −0.874 [−1.965, +0.054] |

The sum holds on every resampled fit. Limits are percentiles of 5,000 participant bootstrap refits with new seeds, hence the small differences from the original intervals. If each start instead receives full weight **on the bins ending after the second start**, the logged-minus-first-only changes are −0.179 [−0.554, +0.201] over 8,258 Brno bins and +0.368 [−1.419, +2.475] over 709 Duke bins. These estimates use a different denominator and do not enter the sum.

## What if the diary and sensor were refreshed together?

Use the latest sensor bin ending at or before the second start and the six following bins. The first of those six bins may straddle the entry. The analysis ends 25–30 min after it. The two paths retain the same premeal history and hidden states up to this point. The revised paths both add the latest residual at the preceding bin boundary multiplied by exp(−minutes since boundary / 30). This correction is fixed for this experiment. An additional diary entry is applied at its logged time only on the corresponding paths. No subsequent sensor value is fed back.

From 594 Brno starts we excluded 86 late starts, five missing boundary readings, five sparse target windows and 53 with a third entry in the window. This left 445 starts in 55 people and 2,648 glucose bins. At Duke we excluded 11 late starts and six third entries, leaving 44 starts in 11 people and 264 bins. The selection rule itself uses the future diary. The new dose and timing may have been recorded retrospectively. This is a conditional replay.

| Information used | Brno MAE | Duke MAE |
|---|---:|---:|
| First intake, original forecast | 17.043 | 17.721 |
| Add second entry only | 16.749 | 17.974 |
| Add latest CGM correction only | 14.460 | 10.319 |
| Both updates | 14.132 | 10.801 |
| Hold latest CGM constant | 16.476 | 8.965 |

| Paired comparison | Brno MAE change [95%] | Duke MAE change [95%] |
|---|---:|---:|
| **Add second entry after CGM correction** | **−0.328 [−0.760, +0.106]** | **+0.481 [−1.394, +2.424]** |
| Add second entry without correction | −0.294 [−0.681, +0.103] | +0.253 [−1.535, +2.169] |
| Correct with CGM when both entries known | −2.617 [−3.442, −1.941] | −7.173 [−10.386, −4.457] |
| Correct with CGM when first entry known | −2.583 [−3.381, −1.947] | −7.401 [−10.543, −4.759] |
| Both updates minus persistence | −2.345 [−3.285, −1.279] | +1.836 [−1.366, +5.284] |

The primary follow-up contrast favored adding the second entry in 34/55 and 5/11 people. Mean absolute forecast shifts were 3.182 and 3.167 mg/dL, respectively. For the first and last three bins its MAE changes were −0.090 and −0.538 at Brno and +0.100 and +0.863 at Duke. None of these timing intervals excluded zero. The latest CGM correction improved the forecast relative to the same model without it. Against persistence the benefit at Duke is unresolved.

## What can we infer?

Timing information in an offline evaluation can improve forecasts by preventing an error in the comparison arm. To test value at the moment new information arrives, use common prior states and issue times, measure actual availability and compare with continuing the prior forecast. Retain a simple latest-reading baseline. There is no evidence here that splitting an individual's meal would lower their glucose.

The next test needs independent, timestamped streams with **entry time**, **consumption time** and **sensor availability time**. An analysis of the earlier cohort with a new comparator is still exploratory.

## Reproduction and credit

Follow the setup in [INTAKE.md](INTAKE.md#reproduction) using the same locally verified files, training weights, source terms and numerical versions. No individual measurements or identifiers are distributed.

```sh
python tools/evidence/intake_update.py "$work/brno" "$work/duke" --check
python tools/evidence/intake_update_check.py "$work/brno" "$work/duke"
python tools/evidence/intake_assets.py --check
python tools/evidence/intake_browser.py "$work/brno" "$work/duke"
python -m pytest tests/test_intake.py tests/test_intake_browser.py
```

The second implementation used independent rules to find the second entry and its measurement window. Direct convolution and augmented least squares reproduced 56 aggregate estimates per cohort from the selected sequences. The scripted checks also compare the two-hour differences with [the earlier results](intake_results.json).

The browser release contains the 21 coefficients from the full Brno training set and cohort summaries. We also ran the same JavaScript in Node with the held-out weights for Brno and the frozen full fit for Duke. It reproduced 148,944 forecast values across 6,206 paths plus 5,868 revised values from the second-entry experiment. Maximum absolute disagreement across all 154,812 outputs was below 1 × 10⁻⁹ mg/dL. These counts include alternative paths on the same data. They verify implementation agreement, with no additional participants or clinical validation.

Adapted from Šaclová et al., [BUT CGM 1.0.0](https://doi.org/10.13026/hv8f-3w60), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), and Cho et al., [BIG IDEAs Lab Glycemic Variability and Wearable Device Data 1.1.3](https://doi.org/10.13026/aw6y-fc44), [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/), both on PhysioNet. We computed new conditional forecasts, window selections and paired statistics.
