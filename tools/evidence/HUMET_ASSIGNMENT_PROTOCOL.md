# Can a forecast distinguish people who receive the same input?

**One new evaluation.** Our [repeated-meal analysis](HUMET_OBSERVER.md) produced smaller glucose errors after learned correction in all eight comparisons against replacement. This could happen when the new rule simply predicts smaller changes. We now ask how much the assignment of forecasts to the right people matters. We will use an additional public source with two visits per participant. This plan in Git predates outcome scoring on that source and has no external registration.

## New sample and prior knowledge

Use only [Isaksen et al., DataverseNO v1.3](https://doi.org/10.18710/KRYLXN), CC0. See the [study](https://doi.org/10.1016/j.endmts.2023.100134) and [protocol description in the preprint](https://doi.org/10.21203/rs.3.rs-936579/v1). Participants ingested 75 g of glucose after an overnight fast. We use glucose and insulin at 0, 60 and 120 minutes in the baseline and follow-up visits. We will not use body composition, weight change, group labels, outcomes at other times or demographics as predictors. The sample has attrition, variable time to follow-up, no allocation to visit order and no exchangeable treatments. Do not estimate a weight loss effect.

We inspected public study summaries and the two file structures, verified missingness, HOMA consistency, row identifiers and agreement between file formats. We have not calculated errors or inspected outcome trends in the new assay rows. The workbook has 67 rows, including controls. The paper reports 28 people with a second assessment. All 28 rows with any follow-up tests have `VISIT2 = 0`. We require all twelve glucose and insulin values to be present in the same row. There are 23 such rows, with distinct identifiers. An identifier recurs in one complete and one incomplete row. Never join rows. Repeat after omitting the complete row with that identifier. No exclusion on size of change.

Use the original Excel workbook (Dataverse file 4956). Cross-check against the UTF-16 text export (4957), which rounds values, and the supplied dictionary (10817). Convert glucose by 18.0156 mg/dL per mmol/L. The dictionary labels the insulin values µmol/L. This is inconsistent with the numerical HOMA-IR scores. Treat them as **µIU/mL-equivalent** since fasting glucose times fasting insulin divided by 22.5 reproduces HOMA-IR within 1% for every complete visit. This supports the numeric convention only. We cannot establish the original assay's calibration. Repeat the analysis scaling insulin by 0.85 and 1.15. Stop if the complete sample, unit checks or source hashes fail.

## No retraining

Use the [frozen matrices](https://github.com/yj-yu/human-worldmodel/blob/da2ff0fce3ad4cdcec4da4fdd80c079cc1b262ad/tools/evidence/humet_observer_fit.json) from before the repeated-meal analysis. Follow the [previous two-visit experiments](HUMET_TRANSFER_PROTOCOL.md) for a single HuMet oral glucose impulse, no earlier history and initial lactate 9.46 mg/dL, the HuMet mean at the challenge. Both assays are observed at +60. Lactate is unavailable at both visits. No visit supplies inputs to another. Save the two independent +120 forecasts and compare follow-up minus baseline. The difference between these forecasts can be evaluated retrospectively after both visits. It is not a prospective prediction of the later visit before it happens.

## One primary statistic

For the **trajectory model with learned correction**, let `fᵢ` be the predicted difference in two-hour glucose for person i and `yᵢ` the corresponding measured difference. Set `Cᵢⱼ = |yᵢ − fⱼ|`. The primary statistic in mg/dL is

```text
A = mean of Cᵢⱼ over all i ≠ j  −  mean of Cᵢᵢ
```

A positive value means the forecasts incur smaller error assigned to their own records. Every other assignment retains a complete pair of predictions. The off-diagonal mean is also the expected error under uniform reassignment without fixed points. It has the same marginal distribution of forecasts as the diagonal. It cannot isolate a stable individual trait, establish calibration or show that this is a useful model. In particular, A can be positive while a constant forecast still has lower MAE.

Report the paired diagonal and off-diagonal errors, A, the range after omitting one person at a time and a two-sided 95% Student-t interval (22 df for n=23) using delete-one jackknife standard error `sqrt((n−1)/n · Σ(A₋ᵢ − mean(A₋ᵢ))²)`. This is a small-sample approximation, conditional on the trained weights. Compute a supplementary one-sided random reassignment diagnostic under exchangeability of whole paired forecasts across people. Use 99,999 random permutations including possible fixed points, NumPy `default_rng(122122)`, and `(1 + count(error ≤ actual + 1e−10)) / 100000`. Verify its mean and standard deviation against the exact permutation moments. The randomization is a diagnostic of association, independent of any clinical trial randomization. No claim of therapeutic or diagnostic value.

## Planned diagnostics

1. Report the same matched and off-diagonal errors for preservation, direct replacement, diagonal-only correction, the hourly and restart fits, the starting and one-hour values, and zero difference. Include insulin. Report the number of negative raw forecasts and individual visit MAEs. No further permutation p-values.
2. Split any drop in matched error on changing the update into a change in off-diagonal error plus a change in A. Compare with the zero-difference benchmark. Also keep the initial forecasts attached to their own participants and exchange **only the two raw corrections** as a pair before the final floor. This diagnostic breaks their relation with the initial state. It tests the importance of that matching, with no assumption of exchangeability.
3. Without selecting a model on the findings, repeat descriptively for the previously scored eight Warwick comparisons and two Bath comparisons (exercise after breakfast minus rest, rehydration minus restriction). In Bath use the same two-assay update and the challenge mean initial lactate for both cohorts, even when lactate is available. No pooling of datasets, conditions or individuals.
4. Test the statistics on synthetic matrices, against exhaustive small permutations and brute-force deletions. Recalculate the new primary statistic independently from the second file format. Keep participant data and all individual predictions outside the repository, including browser assets. Publish only group-level results. Document deviations.
