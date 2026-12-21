# Do morning measurements help predict two responses to the same lunch?

A dated plan for a small secondary analysis, following the [sensor memory study](PERSONAL.md) and [challenge comparison](OVERNIGHT.md). We read the HuMet literature and inspected the released schemas, scheduled times and missingness counts. We have not calculated these comparisons or examined the values of the biochemistry time series. These are established data. This is not a registry entry or an independent replication of a reported effect.

## Cohort and source

Use the same 15 healthy young men in [Krug et al.](https://doi.org/10.1096/fj.11-198093) and [Weinisch et al.](https://doi.org/10.1016/j.celrep.2024.114416), [full methods](https://pmc.ncbi.nlm.nih.gov/articles/PMC11513335/). Use the public [HuMet Repository](https://humet.org/) files at [8d53f6d](https://github.com/SystemsMetabolomics/HuMet-Rep/tree/8d53f6d8c46ca48bf4ce0157b16bad4f9cb4a21a/data). The paper describes healthy volunteers who completed two two-day blocks. Order, time, the previous day, fasting duration and prior intake are linked. The drinks are standardized within the protocol. Individual amounts and compliance cannot be recovered from the schedule alone. No causal comparison of drinks or stressors.

| File below data | SHA-256 |
|---|---|
| info/sample.rds | `bf63b74ba56038ada373eb30569716340b66f92e9c574f3b5ba6b85c6d2fe7f1` |
| info/met.rds | `56dff0ae88c756f5cfccdadd27269135ad5927efb4769f676e0b6a119a1d50b3` |
| measurements/df_none_raw.rds | `48cf44e8332988b2f1350d1f76b5e674e74d48f604f42ae5710c1cd15fa59f45` |

Use unfilled plasma measurements from the biochemistry platform, IDs 01050036 (glucose), 01050035 (insulin), 01050037 (lactate), in that order. Check units against metadata and report any ambiguity. Require the expected 15 by 56 complete grid. Stop on mismatched codes, negative or nonfinite values, or unexpected coverage. Exclude extra rows without plasma. Use no identifiers as predictors. No imputation, interpolation or normalization across people. Urinary glucose 02090801 is a spot sample intensity, lacks a validated conversion to concentration, covers different times after the two lunches and has no corresponding timed volume. Exclude it. Keep downloaded files and individual predictions local. Publish aggregate statistics, group weights, code and synthetic tests only.

## Forecast definition

Issue a forecast immediately before the noon standard liquid diet (SLD), intended to provide a third of daily energy for each participant. Assume that scheduled observations through noon are available with no assay delay. Lunch A is on day 2 after the 36-hour fast ended with a morning SLD. Lunch B is on day 3 after a 75 g glucose-equivalent challenge. Use only common times for history and outcomes. Reserve the other draws, including the dense first hour after A. Score B minus A in **levels**, separately from the difference in post-lunch changes. Each prediction must be possible with its own visit alone, including day 2 when no day 3 measurements exist.

| Episode | Onset, +1, +2, +3, +4 h (source timepoint) | Measured history, −4 and −2 h | Earlier scheduled event |
|---|---|---|---|
| A, noon SLD | 12, 16, 18, 19, 20 | 10, 11 | SLD at −4 h |
| Day 3 glucose | 21, 25, 27, 28, 29 | — | — |
| B, noon SLD | 29, 30, 31, 32, 33 | 21, 27 | Glucose at −4 h |
| Day 3 cycling | 33, 37, 39 | 29, 31 | SLD at −4 h, glucose at −8 h |
| Day 4 lipid | 40, 42, 44, 45, 46 | — | — |
| Day 4 cold | 50, 54, 56 | 46, 48 | Lipid at −8 h |

Shared endpoints are used as the next starting state. Scoring stops at the next action, before any response to that action. The afternoon cycling and cold tests supply two one-hour transitions each. We cannot learn the dynamics within those hours. Day 2 morning has no hourly series, so it supplies history only. No fabricated lunch time, carbohydrate count or work rate.

## A shared state transition

Each training person supplies 20 one-hour pairs. Take the measured state on the left of each training pair and regress the next state by ordinary ridge regression. Use the **same** update at every step, no hour, day, identity, challenge-specific time parameter or future outcome as a feature. For all predictions after issue feed back predictions without new observations. Event traces persist across earlier actions. The pre-episode summary only uses samples known at issue.

- Center the three measurements at (90, 10, 10) and scale by (20, 40, 6) in source units, fixed in advance. Denote the result by `x`.
- For each of five event inputs (SLD, glucose, cycling, lipid, cold), a unit onset adds one to two traces. These decay per hour by 0.2 and 0.7 respectively. Include the earlier onsets in the table. Event units indicate the scheduled exposure. They are not physical doses.
- At onset let `m = (x[−4] + x[−2])/2 − x[0]` when both earlier observations exist, zero otherwise. Multiply it by `sqrt(0.5)` after each step. Keep the definition fixed throughout the episode.
- Learn `x_next = b + A x + B traces + C m`. Minimize summed squared errors in scaled units plus the sum of squared non-intercept weights, penalty 1. Undo the scaling for evaluation. Report any negative predictions before clipping, enforce a zero floor before scoring and feedback. Record stability of the fitted state matrices.
- **Primary comparator** refits the same transition without `m`. It retains all action history and the same three current measurements. Further references are carrying the pre-lunch level, the other participants' mean for that lunch and hour, and a common lunch/hour mean pooled across both mornings. Also check zeroing `m` at test time without refitting. No model or hyperparameter selection.

## Evaluation and checks

Remove **every episode** of one participant, fit on the other 14, repeat 15 times. The **primary** contrast is mean absolute error in the paired B minus A plasma glucose prediction, with minus without previous measurements, averaged over four horizons within a participant then equally over participants. A negative value favors using the measurements. Report wins, ties, count, the four time-specific values, the same calculations for change from noon, the two individual trajectories, insulin, lactate, and the overall errors for each other episode. Secondary diagnostics are exploratory. No multiplicity correction.

For the primary contrast show a percentile interval over 10,000 draws of 15 participants with replacement, NumPy default_rng seed 20261221. **Refit** with multiplicities, removing all copies of the person under test. Use 2.5 and 97.5 percentiles. Omit draws with fewer than three distinct participants and count them. Also show fixed-prediction intervals and sensitivity to removing one additional participant throughout training and evaluation. These overlap in training data and describe perturbations of this sample, not an external validation.

As a transfer stress test remove B from training for **everyone**, along with the day 3 cycling episode that would supply B measurements. Retain the day 3 glucose episode ending at the pre-B observation. Evaluate B alone, both transitions against persistence and the other participants' A curve. No direct comparison with a B reference learned on the excluded cases. Conversely exclude A and evaluate A using B as the curve reference. Do not treat the two directions as independent.

Verify independent design and recurrence calculations, eliminate overlap across training and test people, perturb hidden outcomes and the other visit, and confirm invariance before allowing a result in the interface. Publish results regardless of sign. Keep this model separate from the CGM, glucose transport and urinary mass models. Revisit with a randomized sequence, more diverse people, actual onset and assay times, repeated doses and independent evaluation before adopting an effect.
