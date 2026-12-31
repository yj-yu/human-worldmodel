# Can an ordinary meal drive a gallbladder that holds up against ultrasound?

This plan precedes reading the figure coordinates and participant
outcomes or fitting a model here. Source descriptions, conclusions,
protocols, headers and the data dictionary are already public and
known, including the reported association with proteinuria. This is a
retrospective engineering experiment. The small studies can check a
trajectory and show where transport fails. They cannot validate an
individual digital twin. Keep a record of extraction choices, errors
and departures from this plan.

## Learn the clock once

Fit only the **group means** in Marciani et al.,
[Study 2, Figure 3](https://doi.org/10.1038/ejcn.2013.168). In a
crossover MRI study, 21 participants received milk-based drinks with
1.5, 3.5, 6.5 or 10 g fat. Other ingredients are shared. Use the seven
post-meal times 5, 15, …, 65 min and the published percent change from
the fasting scan. Take meal time as zero. Recover marker centres using
axis ticks, preferably the best resolution in the archived article.
Retain uncertainty for overlapping markers, skip genuinely
unreadable values and repeat with plausible digitisation error.
No graph, patient records or source table in the app or repository.

Let `x = V/V0` be the remaining fraction. In the primary reduced model
a meal of `F` g fat supplies `z = F exp(−s/τ)` at elapsed time `s`
after a common non-negative delay. Before the delay or without fat,
`z = 0`. Simulate

    u = z / (K + z)
    dx/dt = r (1 − x) − c u x,   x(0) = 1.

This is effective drive, recovery and contraction. The data do not
measure CCK, absolute bile flow, sphincter opening, gallbladder shape
or fat absorption. Recover the *net* volume and separately account for
the two model terms. Test mass balance, recovery and bounds. Integrate
with exact constant-drive steps no longer than half a minute. Allow
arbitrary meal times, overlap and duration by adding inputs upstream
of saturation in the simulator. Explicitly mark these extrapolations.

Estimate parameters by unweighted least squares in percentage points,
bounded multi-start. Use delay 0–7 min, τ 2–180 min, K 0.05–100 g,
r 0.001–0.15 and c 0.001–0.5 per minute. Report boundary solutions and
check whether other close fits predict different recoveries. Compare
a dose-blind model of the same form (one common dose) and the training
mean at each scan time. Hold out **one whole dose** at a time. Primary
criterion for a useful dose signal is at least 2 pp lower pooled
held-dose MAE than the pointwise time-only mean. Also report errors by
dose and versus the common-dose fit. Shared participants and correlated
time points rule out treating 28 observations as independent people.

## Test another food, scanner and time horizon

Freeze all four doses together. In Caponio et al.,
[Figure 5A, Table 2 and supplement](https://doi.org/10.3390/nu12040939),
compare against ultrasound means after two different chocolates and
a liquid test meal, each containing 12 g fat. Use published volume
means at available times, preferring tabulated values if available.
Compute percentage drop from each arm's own fasting mean in mL.
This ratio of means differs from a mean individual percentage.
Do not tune model features or duration on these arms. Use a single
dose at zero in all formal comparisons.

- Compare blind MAE by arm for 5–60 and 75–120 minutes at the recorded
  times, also in mL given the fasting mean. Flag a miss above 10 pp
  in any early arm. Report the implied and observed times of minimum
  on the observation grid. All arms receive the same blind percentage
  prediction. The observations show how much this restriction costs.
- Reveal just the 45-minute volume. Adjust **only** c by bisection
  between zero and 6 times the fitted rate, reporting infeasible
  targets. Compare errors at 60, 75, 90, 105, 120 min with the frozen
  forecast and carrying the observed volume forward. Report the
  per-arm and pooled results. A useful group update should improve
  both pooled comparators by at least 2 pp and improve on the frozen
  curve in both chocolates. No later measurements in calibration.
- As a check on transfer, look for comparable published independent
  40-minute ultrasound values after fat challenges
  ([Spangenberg & van Rensburg](https://doi.org/10.4102/sajr.v22i1.1312)).
  Distinguish medians, maxima, fixed-time means and threshold counts.
  Skip incomparable endpoints and record why. Do not pool studies.

## Check individual variation separately

Use [Koksal Cevher v2](https://doi.org/10.17632/37y668597s.2)
and [the associated study](https://doi.org/10.3390/jcm15166267).
Check the two workbooks for agreement, identifiers for uniqueness,
missing values, units and ejection fraction arithmetic. Prefer
`GBdata v2.xlsx`. Keep all complete positive volume pairs, including
unusual changes. If the unit conflicts with the paper, document the
conflict and use only scale-free quantities unless the scale can be
established. Read 26.2% of the 40 g chocolate as 10.48 g fat by mass
and check consistency with reported energy. Only the 45-minute point
is observed after fasting. This cannot test a recovery curve.

Use the controls for development. Compare leave-one-participant-out
in controls and fit all controls to evaluate the separate proteinuria
group. These are groups within one study. Group is a split, never a
predictor. Evaluate the frozen MRI fraction in both without refitting.
Also compare these predictors of 45-minute volume:

1. A training median post-meal volume, ignoring fasting volume.
2. The participant's fasting volume times the training median remaining
   fraction, the primary individual baseline.
3. Ordinary least squares on fasting volume with intercept.
4. Ridge on fasting volume, age, BMI, recorded sex and fasting blood
   glucose. Centre and standardise predictors in training, penalise by
   `0.1 × n` in squared-error sum units and leave the intercept free.
   Check sensitivity omitting sex. Use matched complete cases for
   comparisons, reporting attrition and raw prediction violations.

Compare volume MAE, bias and fraction MAE in percentage points.
Use paired participant bootstraps for the out-of-group MAE difference,
resampling training and test groups separately and refitting in each
of at least 2,000 replicates. Require at least 1 mL lower transfer MAE
and a percentile 95% interval wholly below zero for a gain from ridge
over the median-fraction baseline, with the same sign in control
cross-validation. Otherwise keep personal covariates out of the
interface. Report group dispersion, without predicting disease.

## Frozen source fingerprints

SHA-256 of the original local inputs. Public access instructions and
runnable checks will accompany the analysis. Use the member bytes for
the workbook as the outer archive may be regenerated.

| Artifact | SHA-256 |
| --- | --- |
| PMC3898429.1 / article PDF | 6666ebc2bc7592a16c55f5c71b94387035d0b6b5a5bcc4ad1a43773c5757d70e |
| Study 2 / figure JPEG | bcea550d3b523c637eb40b70673a30228d7807ea660e90ec0b54bc31e9076769 |
| PMC7230710.1 / article PDF | 19eb131d1213a0ef8ce7279a85adc6b900dd4a9e31b8a4d0d2d498896504dbc2 |
| Chocolate / figure JPEG | dad7791444d584ee31fae7fd65e4e41663fc499ede5630ec5f0e783ffa70d042 |
| Chocolate / supplement PDF | 8f2cb1862d9adb0d147508a448d154d3e8eafb30d00c70cbc442b0ad8c8fce09 |
| GBdata v2.xlsx | 154f03b406b32c644bcf12576361cae042137b78e865b0aae1dd7deef1848b77 |
| GBdata.xlsx | c9a66657bcd2f8aaa30b5463ffb7072b27a1f47abe758e1e95e37b37e2f51fa9 |
