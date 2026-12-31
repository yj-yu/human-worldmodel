# Forecast a timed oral glucose response from the fasting visit

This is an analysis plan for a simulator, written after reading codebooks
and obtaining the files, before opening these NHANES participant records
for this analysis or fitting any model here. Two secondary research
cohorts have already been used for other analyses in this project. This
is a project record, with no clinical registration.

## What is observable

Predict the second venous plasma glucose in mg/dL at an approximately
two-hour oral glucose tolerance test. Use information obtainable before
the drink. Focus on the error in a *new cycle*. Compare a portable
model using fasting plasma glucose, age and BMI with a fasting-glucose
only counterpart. Then ask what HbA1c adds. This gives a prospective
counterpart to the [reconstruction](SPARSE_COLLECTION.md) that has the
second blood draw available as an input. The two tasks must stay separate.
No survey urine measurements are targets here.

## Locked data split and preprocessing

Use the NCHS [NHANES files](https://wwwn.cdc.gov/nchs/nhanes/Default.aspx)
DEMO, GLU, GHB, BMX and OGTT. Keep XPORT files and individual predictions
outside the checkout. Record checksums. Link one-to-one by SEQN within
each release, checking all auxiliary keys against that release's
demographics. Retain the masked strata and PSUs.

| Releases | Use |
|---|---|
| [2007–08](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2007/DataFiles/OGTT_E.htm), [2009–10](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2009/DataFiles/OGTT_F.htm), [2011–12](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2011/DataFiles/OGTT_G.htm) | Fit all models |
| [2013–14](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2013/DataFiles/OGTT_H.htm) | Calibrate interval widths only |
| [2015–16](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2015/DataFiles/OGTT_I.htm) | Test, with no retuning |

- Restrict to ages 20–79 (avoiding the top-coded age). Require positive
  WTSOG2YR, GTDCODE = 0, GTXDRANK = 1 and GTDDR2MN between 105 and
  135 minutes inclusive. The procedure generally uses 75 g and has
  exclusion criteria including diabetes medication. Restrict all methods
  to the same complete sample with positive LBXGLU, LBXGH, BMXBMI and
  LBXGLT. Do not exclude a participant based on high glucose or HbA1c.
  Do not give elapsed time, completion status or a second assay to a predictor.
- The [2015–16 fasting](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2015/DataFiles/GLU_I.htm)
  and OGTT notes specify the backward bridging equation
  `0.9776 × x + 0.4994` in mg/dL for comparison with the earlier cycles.
  Apply this to both glucose columns in that test release. Use reported
  [HbA1c](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2011/DataFiles/GHB_G.htm)
  in percent. Preserve the measured BMI. Use normalized OGTT subsample
  weights for training, calibration and comparison. Divide pooled
  two-year weights by three prior to normalization on the training sample.
  Report how many records are eligible at each step. Quantify sensitivity
  to (a) no instrument adjustment, (b) equal test weights, (c) observations
  within five minutes of nominal time and (d) omitting each training cycle
  and refitting the main comparisons. No extrapolation to everyone in the US.

## Models and rules

Use the training weighted median and the fasting value as fixed location
baselines. For each of fasting alone, fasting with age and BMI, and
the latter with HbA1c, compare linear and small neural quantile
regressions. Center inputs at 100 mg/dL, 50 years, 27 kg/m² and 5.5%,
divide by 15, 15, 6 and 0.6 respectively, and saturate each resulting
input at ±5. Target is `(LBXGLT − 120) / 40`. For each of the three
quantiles 0.1, 0.5 and 0.9 minimize the weighted smooth pinball loss,
summed across quantiles. For residual `r = fitted − observed` use
`0.5 √(r² + 0.025²) + (0.5 − q) r`. Add 0.0001 times half the sum of
squares of the weights, excluding biases.

Fit linear coefficients with L-BFGS. Neural predictions add 12 tanh
units and a linear output to a trainable linear skip path. Initialize
the skip with the fitted linear model. Use independent PCG64 seeds
17, 41 and 83, input weights normal with standard deviation 0.35,
output weights with 0.04 and zero hidden bias. Take 1,500 full-batch
Adam updates per seed with step 0.01 for 1,000 then 0.002, default
moments (0.9, 0.999) and epsilon 1e−8. Average the three outputs
before sorting quantiles and flooring at zero. Check derivatives and
frozen inference independently. Report crossings prior to sorting.

Calibrate once using the weighted empirical 80th percentile of
`abs(y − median) / max(5, predicted half-width on that side)` in mg/dL.
Use the first ordered value reaching 80% of the weight. Multiply both
half-widths (minimum 5 before scaling) by that scalar, lower end at least
zero. Report before and after empirical coverage and width. Calibration
across survey years has no guarantee of 80% coverage. Use the central
80% interval score, width plus ten times the distance outside the interval.

## Evaluation

The primary comparison is the paired weighted MAE difference in the final
release, portable neural minus fasting-only neural. Call the improvement
material if at least 2 mg/dL and the paired upper 95% bound is below
zero. Use a linearized weighted mean of paired losses. Sum centered
weighted contributions by masked PSU, include zero-contribution PSUs
from the demographic file, center within stratum, multiply the stratum
sum of squares by `n/(n−1)` and use the t quantile with PSU minus stratum
degrees of freedom. This is conditional on training. It omits model,
assay-conversion and selection uncertainty.

Report weighted bias (prediction minus measurement), RMSE, average
quantile loss, interval scores, fraction of smaller errors against
the primary baseline, difference vs the matching linear model and
the incremental effect of HbA1c. Check calibration by age (20–39,
40–59, 60–79), recorded sex, BMI (<25, 25 to <30, ≥30) and
fasting glucose (<100, 100 to <126, ≥126 mg/dL). Also check how often
high actual observations (≥180 mg/dL) exceed the upper bound. This last
group is defined by outcome and is a failure analysis only. Suppress
breakdowns with fewer than 30 people. Do not turn a change of inputs
into a claim about a treatment or a causal effect.

For secondary transport checks, use the earlier [Norwegian and SUGAR
subsets](CHALLENGE.md) with recorded age and BMI, their own unadjusted
fasting glucose in the earlier working units, and their measured
120-minute outcome. No HbA1c required. Use equal participant weights,
no fitting, and no local recalibration. Check how often the endpoint
is covered and compare to a generic forecast that glucose returns
to baseline. These cohorts and some outcomes are already familiar
to the project. Their clocks, participants and assays can differ.
Any use in the simulator must distinguish a forecast, a later
measurement, and an illustrative trajectory between the two.
