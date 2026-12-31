# Can the first hour after a drink help forecast the next urine glucose signal?

This is a secondary analysis. We previously analyzed [plasma trajectories](HUMET.md) and [measurement updates](HUMET_OBSERVER.md) in this cohort. For this new target we inspected the analyte labels and units, scheduled availability, counts and whether urine signals were positive. We have not calculated urine fold changes, their relationships with plasma, or prediction performance. Freeze this plan before doing so.

## What the data can tell us

Use [Krug et al.](https://doi.org/10.1096/fj.11-198093) and [Weinisch et al.](https://doi.org/10.1016/j.celrep.2024.114416), especially the [analytical methods](https://pmc.ncbi.nlm.nih.gov/articles/PMC11513335/). Use the three [pinned public HuMet files](HUMET_PROTOCOL.md) with the same release and digests. Keep the inputs outside the checkout. Release summaries, fitted population parameters and code only.

- The trial included 15 healthy young men. Its schedule and challenge order were fixed. Require the complete positive non-targeted LC-MS spot urine signals `02090801` (glucose) and `02090743` (creatinine) for 16 scheduled samples each. Require the complete biochemistry plasma series for glucose `01050036` in mg/dL and insulin `01050035` in µU/mL. Use the unfilled file and actual timepoint keys. Check the join, hours, units, positivity for log ratios, duplicates and missingness. Stop for an unexpected schema or incomplete paired records.
- The investigators normalized urine peak areas by osmolality and then by the run-day median for each analyte. Samples from an individual were analyzed together, with a duplicate handled by averaging as described in the paper. Log differences within an individual cancel a shared multiplicative run factor. Residual effects of processing, including any differences between runs, can remain. The signal does not supply glucose mass, concentration in mg/dL, a percentage in urine, excretion rate, bladder volume, or the time someone voided.
- The target is `y = log2(U4 / U0)` for the released normalized glucose signal U. Zero corresponds to unchanged signal and +1 to doubling. Take one paired result per person per row below. These are changes in spot specimens. They do not integrate a complete timed collection.

| Day and scheduled drink | Start | +1 h | +2 h | +3 h | +4 h |
|---|---:|---:|---:|---:|---:|
| 3, 08:00, glucose equivalent 75 g | 21 | 25 | 27 | 28 | 29 |
| 3, 12:00, chocolate liquid diet, prescribed third of energy | 29 | 30 | 31 | 32 | 33 |
| 4, 08:00, formula with added fat, prescribed 35 g/m² | 40 | 42 | 44 | 45 | 46 |

There are 45 forecasts but only 15 people. The noon spot is both the endpoint of the first episode and the starting point of the second. Use neither episode to fit a forecast for the same person. Differences among rows mix meal, previous exposure, day and time of day. The formula is a specific liquid study meal. Do not transfer its estimates to a snack or an arbitrary dose. The earlier liquid diet after a 36-hour fast lacks a one-hour blood draw. Its later lunch has a two-hour spot instead of four. Neither enters the primary analysis.

## Frozen models

Leave one person out at a time. Hold out all their days together. A new person's lab readings through the issue time are the only individual inputs. No urine measurement enters the primary model. Assume instant availability of scheduled results as a best case.

1. Carry the starting signal forward (predict zero log change). Also report training mean and median changes by episode.
2. **Primary update** at +1 h. Use the episode mean plus ridge regression on plasma glucose at start and its one-hour change. For training, center both features and outcome on the corresponding episode means. Divide each feature by its root mean square after centering, pooled across the training people and episodes, with a divisor of one for zero scale. Fit one set of slopes shared across episodes, minimizing mean squared error plus 0.25 times squared coefficient norm. Use only the training means and scales at evaluation.
3. Also fit the same ridge with starting glucose alone, with both glucose terms and log2(1 + insulin) at start and its one-hour change, and with those four features plus their two corresponding changes from start at +2 h. The latter is issued one hour later. A separate full-history comparison uses the four hour grid of plasma glucose changes since start plus initial glucose. It sees concurrent plasma and is descriptive.
4. As a low-capacity nonlinear comparison at +1 h, use Gaussian kernel ridge on the same two standardized glucose inputs within the same split. Use `exp(−||x−x′||²/4)` and the training episode mean plus the kernel prediction of the centered outcome, with diagonal penalty 0.05 times the number of training rows. Do not tune on the held-out data.

## Optional urine calibration and controls

For each person fix R to the geometric mean of their five day 1 fasting spot signals (keys 1, 3, 5, 7, 9). Define `u = log2(U0 / R)` before the drink. This requires a separate panel of prior readings. Compare simple reversion (`−u`), ridge on u alone, ridge on u plus the two primary glucose inputs, and ridge on u plus all four one-hour blood terms. Also use a past-only check with `log2(U at key 10 / R)` replacing u in the two-glucose model. The pre-drink spot is mathematically shared by u and y. Reduced error can reflect regression to the mean, shared measurement noise or transient carry-over. Report the +4 h endpoint relative to R as a check on this coupling. For that check add u to a change forecast and compare with an endpoint mean and a direct ridge forecast of the endpoint from the two glucose inputs alone. No baseline signal is available in that latter forecast.

Repeat the change comparisons replacing U by the ratio of the released glucose and creatinine signals, and separately by creatinine alone. Each uses its own reference. These are sensitivity analyses for non-specific variation, not conversions of units. Report correlations of the changes descriptively after removing episode means. For the primary glucose signal, repeat the assignment check with two people held out at once, comparing each recipient's own inputs with all alternative donors, one per pair. Evaluate both the primary update and the combined u and glucose model, including swaps of the blood inputs alone with u held fixed. Average absolute errors over donors per recipient. A lower error with own u cannot on its own establish a person-specific biological mechanism.

## Evaluation

The primary contrast is +1 h glucose update minus episode mean in mean absolute error on the log2 scale. Average the three losses equally within person and then across people. Report a paired percentile interval over 10,000 bootstrap resamples of people (ascending source order, PCG64 seed 73101), holding fitted forecasts fixed. Require the entire 95% interval below zero to call this comparison favorable. Also report sign agreement, changes by episode and complete refits leaving each person out of the entire experiment in turn. A zero prediction for a nonzero change is not a correct sign. Other comparisons are descriptive. Training folds overlap. Shared lab processing and the small sample limit inference.

Check arithmetic independently from the pinned files, including episode joins, an alternative ridge solver, and withholding all data beyond issue time. Keep any displayed population fit separate from held-person performance. Avoid a personal risk score or treatment advice. Model outputs may inform an experimental display of relative assay changes only. Never feed these normalized signals into whole-body glucose mass balance.
