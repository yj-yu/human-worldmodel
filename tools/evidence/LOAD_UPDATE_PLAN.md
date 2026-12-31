# Can one more draw correct a fasting forecast in another study?

A follow-up to [the fasting forecasts](LOAD_FORECAST.md), fixed at
`3b636b8f`. The earlier model underestimated the second draw in two
familiar studies. We have already used their full observations in
[earlier work](CHALLENGE.md). This is a new model and scoring plan
on known studies. It cannot provide a fresh clinical validation.
Freeze this plan before computing the comparisons below.

## Two questions

1. When the 120-minute value is still unknown, can one 60-minute
   observation improve the forecast relative to the middle output of
   the frozen portable survey network?
2. Does the network add information to two glucose measurements?
   Compare a learned joint glucose model with and without the network
   forecast, the arithmetic average of the readings and a direct fit.
   Reversing the two studies checks the direction of transfer.

Do not turn a successful comparison against fasting into a claim
against all comparators. The simulator should let a visitor see the
change as each observation arrives, the possible paths before it
arrives and how much the actual final value surprises the model.

## Sources, alignment and masking

- Use the fixed five-draw 75 g panels at minutes 0, 30, 60, 90 and
  120 from [Norway and SUGAR](CHALLENGE.md) and the exact age and BMI
  restriction from [the survey transfer](LOAD_FORECAST.md), 53 and
  94 people. Glucose is in the earlier working mg/dL units. No input
  after minute zero except the explicitly revealed glucose draws.
  Insulin is used for the existing complete-case filter only. No insulin
  values, kidney measurements, study IDs or HbA1c enter this comparison.
- Train in Norway and test in SUGAR as the primary direction. As a
  sensitivity refit in SUGAR and test in Norway. Never combine the
  two directions. Compare the glucose-only model trained on all 57
  Norwegian panels on all 95 SUGAR panels, [HuMet](HUMET_PROTOCOL.md)
  (15), [Bath](CHALLENGE_SITES.md) at rest (10) and after exercise
  (9 observed endpoints), separately by sampling site. Use only the
  same five scheduled times. No fitting on HuMet or Bath.
- Preserve the blocked endpoint even with all three intervening
  readings visible. Study each subset of those readings, including
  the empty set. Treat the earlier hidden draws as reconstructions,
  the later ones as forecasts. Supply held-out outcomes to a separate
  scoring function. Keep rows and individual predictions local.

## One trajectory model, arbitrary available samples

Use a conditional multivariate Gaussian working model for the vector
of four post-load concentrations. The initial mean is a multivariate
ridge regression on fasting alone (G) or fasting plus the frozen
portable network median (GP). Standardize each feature by training
mean and population SD, using 1 for a constant feature. Fit an
unpenalized intercept and solve the normal equations with diagonal
penalty `0.10 × n` on each slope.

Estimate a common covariance from the n fitted residuals, divisor n.
Keep diagonal entries, multiply off-diagonal entries by 0.9, then add
0.01 (mg/dL)² to the diagonal. For any observed subset O and hidden
subset H update using

```text
K = C[H,O] inverse(C[O,O])
updated mean[H] = mean[H] + K (draws[O] − mean[O])
updated covariance[H,H] = C[H,H] − K C[O,H]
```

Apply all currently known observations together. Keep them exactly.
Floor hidden concentrations at zero after updating. Do not round inputs
or the fit for scoring. Calibrate a symmetric central 80% band separately
for each mask and hidden time. On the training study, leave one person
out, refit means and covariance and compute absolute error divided by
conditional SD. Use the first ordered error reaching 80% of the weight
(equal people). Apply that multiplier to the final conditional SD,
flooring the lower end at zero. Each band is marginal, with no coverage
guarantee across studies or for a whole curve.

Comparators are the original portable network, last reading, midpoint
of fasting and last, training mean at 120, and a direct ridge on the
available glucose readings with the same standardization and penalty.
For a negative control at minute 60 exchange the observed 60-minute
readings across people by every nonzero cyclic shift within the
destination, keeping all other inputs fixed. For GP also replace just
the network forecast by these shifts. These are perturbations, with
no exchangeability assumption or randomization p value.

## Scoring and interpretation

The primary contrast is GP with minute 60 versus the original portable
network, paired change in absolute 120-minute error in SUGAR. Look for
a reduction of at least 5 mg/dL with upper 95% bound below zero.
Separately require an improvement of at least 2 mg/dL and upper bound
below zero against **both** G and midpoint before attributing a
material advantage to adding the learned survey feature. Compare GP
to itself without the hour, and report the independent effect of
recalibrating on the Norwegian sample before any observation.

Use paired percentile intervals over 10,000 individual resamples of
the destination, NumPy default_rng seed 7560120. Report numbers
improving and results omitting each destination or source person in
turn for the main comparison. For that comparison also resample both
source and destination people independently 10,000 times with the
same seed, refitting the regression and covariance. The fixed survey
model, the studies, sample matching, selection and unit conventions
remain outside this uncertainty analysis.

Report endpoint MAE, bias, RMSE, coverage, width and interval score
(width plus ten times distance outside). Check upper misses among
actual outcomes ≥180 mg/dL where at least ten meet the condition.
All secondary findings are descriptive. For the simulator check the
same [conditional mass integral](SPARSE_COLLECTION.md) on the
updated mean path versus all five measured inputs, reporting MAE
in mg and mean absolute differences on log(1 + mg). No urinary
measurements enter. A pointwise plasma band is not a band for urine
mass. No therapeutic recommendations or personal results.
