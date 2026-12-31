# Audit note on the exercise clock

## First external run

The [original analysis plan](https://github.com/yj-yu/human-worldmodel/blob/681fd4e059c1a5dd3a69e0510fbad3e0bcd73d5b/tools/evidence/CYCLE_BREATH_PLAN.md)
and [frozen model and scoring functions](https://github.com/yj-yu/human-worldmodel/tree/e8b061fbc6d6adf31b19861de060d285bd1f5e18/tools/evidence)
preceded the new external comparisons. [Commit 51c4ee1b](https://github.com/yj-yu/human-worldmodel/tree/51c4ee1bf06b09c25e7605fb6bc1b06f633c6729/tools/evidence)
preserves the first [external scores](https://github.com/yj-yu/human-worldmodel/blob/51c4ee1bf06b09c25e7605fb6bc1b06f633c6729/tools/evidence/cycle_breath_transfer.json)
and original coefficients.
No one tuned the exercise models on the external records.

| First release | SHA-256 |
| --- | --- |
| Brno model | `b969cf308a4e1796e93e8f1077f82ece43c8e60143bd2fe03bc671a75ab7e0b0` |
| Internal estimates | `9340cc1b37690aa5bf490f07844c8eec891d64dfc84e72fb8e1aca835689cac4` |
| Transfer estimates | `502d5bb8bbcc171e26f5cfe68df7b01c3869f08a8cdd832d28605b56446a9ed5` |

The personal fit minus shared fit difference in ventilation MAE was
+0.617 L/min in the Knoxville primary analysis and −0.354 in Toronto.
Both 95% intervals include zero. For breathing frequency the differences
were −1.657 and −3.204 breaths/min. The latter is a secondary outcome.

## Discrepancy found during independent recalculation

All 33,840 source times have two decimal places. The original reader
adds the number of elapsed minutes times 60 to fractional seconds.
When using a left-open interval, binary arithmetic can make a breath
located exactly on the lower limit compare as later than the limit.

Before scoring a revised fit, we verified that one Brno **75 W anchor**
in the 45 s analysis and one **100 W stage** in the separate 30 s
analysis each include one such extra row. Excluding the boundary rows
changes the estimated coefficients. The eligible people and stage
counts are identical. There are no such computations in either external
workbook. An independent solver also exposed nominal improvements around
10⁻¹⁵ when full and partial corrections are mathematically identical.

## Correction to be evaluated

Preserve this commit to reproduce the first run. Use integer
centiseconds for every window and gap comparison. For the counts of
people only, treat absolute differences ≤10⁻¹⁰ in native units as ties.
Keep continuous differences and bootstrap comparisons unthresholded.
Make no other change to populations, outcomes, predictors, training,
instruments, research questions or analysis thresholds.

Freeze the corrected Brno coefficients before repeating the external
scoring. We have seen the first external scores, so the rerun is an
audit of an implementation correction. It adds no independent evidence.
Compare both versions, report any change in the predeclared decisions
and use the clock-corrected version in the interface. Check the corrected
analysis with new readers, least squares on augmented matrices and a
separate implementation of participant weighting and uncertainty.
