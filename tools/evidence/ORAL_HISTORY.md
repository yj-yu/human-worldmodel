# When two glucose tracer visits help, and when they do not

A person's two other visits improved reconstruction of a missing visit for 10 of 12 men. Averaging the two input curves gave lower mean absolute error (MAE) than fitting a coefficient. With only the third visit as input, the fitted models missed **changes** between conditions by more than predicting no change at all.

[Interactive bilingual study](../../docs/research/visits.html) · [Analysis plan before scoring](https://github.com/yj-yu/human-worldmodel/blob/0a05c2ce950dd15a55a8c1c20fc0088990f9b0a7/tools/evidence/ORAL_HISTORY_PLAN.md) · [group results](oral_history_summary.json) · [estimator](oral_history.py) · [independent replay](oral_history_audit.py) · [tests](../../tests/test_oral_history.py)

## What was measured

We reused [Edinburgh et al. (2018)](https://doi.org/10.1152/ajpendo.00163.2018) and the [University of Bath research data archive](https://doi.org/10.15125/bath-00608), CC BY 4.0. We selected the post-dose plasma enrichment columns, 10 through 120 minutes inclusive in 10-minute steps. The unit of error below is **percentage points of mole percent excess (MPE)**. There are 432 observations from 36 visits to the lab by 12 men. A person contributes 12 times to each visit but only one score to each comparison.

All men have breakfast and rest (BR), fasted exercise (FE) and breakfast and exercise (BE) records. The question was whether knowing two completed visits could reconstruct the third, regardless of their chronological order. No result here is a forecast made before the other visits took place. This cohort and its observation-scale discrepancies were already known from our [earlier tests](ORAL_LABEL.md). The plan was recorded in Git before these new scores were computed. It was not externally registered. No eligibility criterion, prediction rule or target changed after scoring.

## Primary result · BE given BR and FE

For each man we left all three of his visits out of training. We fitted the 12 time-specific means of each condition on the other 11 men. For each training man, let `x` be the average of his centered BR and FE curves and `y` his centered BE curve. We fitted a single coefficient by minimizing squared error, `w = clip(Σxy / Σx², 0, 1)`, with zero for a zero denominator. The prediction was the training BE mean plus `w` times the held-out man's calibration residual. The minimum, median and maximum fitted weights were 0.708, 0.793 and 1.000. We scored the absolute error at each time before averaging over times and people.

| Method | What goes into the prediction | MAE (pp) | Center error (min) |
| --- | --- | ---: | ---: |
| Mean | Training BE mean | 1.115 | 1.909 |
| Fitted | Mean plus the weighted two-visit residual | 0.670 | 1.168 |
| Full transfer | Same calculation with weight fixed at 1 | 0.596 | **1.049** |
| Raw average | The man's unadjusted BR and FE average | **0.531** | 1.462 |
| Scale only | Target mean multiplied by one scalar projected from the two input curves | 0.594 | 1.909 |

The time center is `Σ t z(t) / Σ z(t)`. All five methods across all three targets had 12 valid centers, zero negative predictions and zero nonpositive sums. Multiplying a curve by a positive scalar leaves its center exactly unchanged. Even though the scale-only estimate beat the fitted one for levels, it could not improve timing over the mean. The lowest timing error came from full transfer.

| Fitted minus comparator | Mean (pp) | Better / tie / worse | Resampled 2.5% to 97.5% (pp) |
| --- | ---: | ---: | ---: |
| Training mean | −0.445 | 10 / 0 / 2 | −0.754 to −0.012 |
| Full transfer | +0.074 | 3 / 1 / 8 | −0.034 to +0.183 |
| Raw average | +0.139 | 7 / 0 / 5 | −0.055 to +0.349 |
| Scale only | +0.076 | 5 / 0 / 7 | −0.084 to +0.238 |

The predeclared calibration gate required a negative mean difference and at least 7 men improved relative to the training mean. It passed. The additional gate for learning required lower MAE than both full transfer and the raw average. It failed. Fitting beat the raw average more often than it lost, yet the losses were larger on average. Select the baseline using the prespecified metric even when the win count looks favorable.

With one paired score omitted in turn, the 12 primary differences in ascending order were −0.6216, −0.4888, −0.4634, −0.4570, −0.4373, −0.4237, −0.4174, −0.4165, −0.4148, −0.4103, −0.3992 and −0.3855 pp. These omissions retained the original fits.

## Does matching people matter?

The same model evaluated using all 132 mismatched pairs of calibration visits produced 1.212 pp MAE. Matched minus mismatched error was −0.542 pp. Among 12 candidates the correct pair ranked first for 5 men. Its mean rank was 3.58 with range 1 to 11 and median 3 using midranks. The mismatched visits were part of the training set.

We therefore also left out two men, fitted on the remaining 10 and compared the two correct predictions with the two swapped predictions. Across all 66 overlapping pairs the correct matches had lower average error in 52, tied in 6 and lost in 8. Mean errors were 0.677 and 1.221 pp, a difference of −0.544 pp. Matching can recover stable individual differences, including differences in measurement scale. These data cannot separate all their causes.

## Can the same strategy predict a difference between conditions?

We hid both endpoints of each contrast. For the exercise contrast after breakfast (BE − BR), the available input was FE. For the breakfast contrast with exercise (BE − FE), it was BR. The fitted model added a signed multiple of that single input's deviation to the training mean contrast. We restricted the coefficient to [−1, 1]. Neither held-out endpoint was visible during prediction.

| Target | MAE, fitted / mean / zero (pp) | Fitted minus mean | Better / 12 | Conditional interval (pp) | Fitted weight, min / median / max |
| --- | --- | ---: | ---: | --- | --- |
| BE − BR | 0.735 / 0.650 / **0.561** | +0.086 | 4 | +0.023 to +0.157 | −0.160 / −0.086 / +0.222 |
| BE − FE | 0.732 / 0.617 / **0.556** | +0.115 | 4 | +0.003 to +0.222 | −0.316 / −0.249 / +0.111 |

On the 12-time **signed average** of the contrast, errors for fitted / mean / zero were 0.713 / 0.624 / 0.516 pp and 0.694 / 0.575 / 0.495 pp respectively. Both tasks yielded 6, 7 and 0 correct directions out of 12 in that order, treating zero as a separate direction. Predicting zero had the smallest absolute error while missing every direction. Evidence about the level of a curve therefore does not establish that the model understands how a specific person would respond to an intervention.

The input budget also differs between tasks. Reconstruction uses two visits, while contrast prediction has only one. The scores cannot isolate why contrast prediction was difficult. The contrasts do not identify a person's causal effect or a two-factor interaction. A fasted rest arm was absent.

## Rotating the held-out target

These checks were secondary. Columns list fitted, training mean, full transfer, raw average and scale-only in that order.

| Target | MAE (pp) | Center MAE (min) |
| --- | --- | --- |
| BR | 0.421 / 0.980 / 0.448 / **0.397** / 0.420 | 1.306 / 1.068 / 1.728 / 1.429 / 1.068 |
| FE | 0.388 / 1.060 / 0.378 / **0.354** / 0.402 | 1.364 / 2.174 / 1.365 / 1.239 / 2.174 |

Fitted minus mean for BR was −0.559 pp (11 improved, resampled interval −0.807 to −0.268), with weights 0.783 / 0.809 / 0.870. For FE it was −0.673 pp (11 improved, −0.917 to −0.423), with weights 0.934 / 0.980 / 1.000. Neither met the additional learning gate. The [summary](oral_history_summary.json) includes signed differences against every baseline.

## Why a group plot can mislead

This identity explains a visual feature of the results. For a complete balanced panel with n people, the leave-one-out mean for i is `(Σ y − yᵢ) / (n − 1)`. Its average over i equals `mean(y)` exactly at **every** time. The same holds for full transfer because the average of the centered calibration residuals is zero. Yet these two methods had errors of 1.115 and 0.596 pp on BE. A group mean curve alone cannot distinguish them.

All resampling intervals use the same 10,000 fixed-score resamples of 12 men, NumPy seed 13147. Neither the resampling nor dropping one score refits the model. Folds share training participants. The sample is small, male, previously studied and drawn from one protocol. Treat intervals as conditional sensitivity summaries. There is no correction for multiple comparisons, new cohort or population inference.

## Reproduce

With Python, NumPy and openpyxl 3.1.5, put the [workbook](https://researchdata.bath.ac.uk/608/1/AJP_Final%20Data.xlsx) and [guide](https://researchdata.bath.ac.uk/608/2/README_FILE_FOR_ARCHIVE.docx) in a private directory as `bath.xlsx` and `readme.docx`. Run from the repository root.

```sh
python -m tools.evidence.oral_history /path/to/files --check
python -m tools.evidence.oral_history_audit /path/to/files
python -m pytest -q tests/test_oral_history.py
```

The first command checks both source hashes, pairing, column titles, units and the baseline zero. The second independently reads columns HI through HT by condition, fits ordinary least squares with NumPy, computes all scores and compares them to the saved aggregate report. The third uses generated arrays and the aggregate report. It needs no participant files. It tests the information boundary by changing held-out outcomes, along with reordered people, exact slopes, clipping, ties, a zero denominator, invalid centers, scale and swaps.

No participant rows, identifiers or fold predictions are published. We use these comparisons for designing benchmarks. The simulation continues to use its separate synthetic equations. Plasma MPE cannot be converted directly to a person's blood glucose, glucose in a urine specimen or a safe diet.
