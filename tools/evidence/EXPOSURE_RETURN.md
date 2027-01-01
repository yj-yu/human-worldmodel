# Forecasting the return from 120 to 240 minutes

[Specification, 6d842484](EXPOSURE_RETURN_PLAN.md) ·
[Timing and masking](EXPOSURE_RETURN_TIMING.md) ·
[Forecasts, 08a2f68e](exposure_return_fit.json) ·
[Scores](exposure_return_score.json) ·
[Joint reading stress](exposure_return_bounds.json)

**Both improvement tests failed.** The two-state return beat the prior
gamma model and an equal mixture on mean absolute error (MAE) of
late glucose levels. Straight interpolation back to the fasting level
did better on average. The ranking changed across studies, outcomes
and allowed reading shifts. These are group summaries of 75 g oral
glucose challenges in type 2 diabetes. They cannot establish individual
accuracy, a causal effect or a response to another dose or a mixed meal.

## What was forecast

The information available at minute 120 is five glucose readings at
30-minute intervals. Every model has the same cutoff. The proposed
return uses the fasting level and the last three readings. It estimates
initial velocity from a secant and a quadratic backward derivative
with equal weight. With x measured above fasting, hours u after the
cutoff and v = dx/du, propagate the two states by matrix exponential.

```text
x(0) = G120 − G0
v(0) = 2(G120 − G90) + 0.5(G120 − 2G90 + G60)
x′ = v
v′ = −ω² x − 2 ζω v
G(u) = G0 + x(u)
```

For the fitted ω = 1.33317/h, ζ = 0.53851, the quantity
(v² + ω²x²)/2 decreases at rate −2ζωv². This is a mathematical
stability property. It does not conserve glucose mass. In particular
the model posits one restoring level and ignores continuing intestinal
input, hepatic output, changing insulin sensitivity and renal
elimination. The [earlier mass ledger](EXPOSURE_DELAY.md) tracks a
different set of assumptions. No drug is inferred from a group name.
For the four previous glucose models no empagliflozin exposure was
specified in any of the three new studies.

Two archived studies supplied six development curves, including
[medians from Liu et al.](https://doi.org/10.1038/s41467-026-71798-x)
and [means from Chen et al.](https://doi.org/10.1038/s41467-023-36946-7).
The latter monotherapy labels are ambiguous. We kept the shapes
separate and did not assign drug effects. In-sample late MAE was
13.91 mg/dL. Fitting only Liu and scoring Chen gave 20.31. Fitting
only Chen and scoring Liu gave 18.87. The derivative weight was
chosen using both development studies, so even these reciprocal
checks reflect earlier exploration.

## Three further studies

Each row summarizes the late points at **150, 180 and 240 minutes**
in mg/dL. Compute one MAE per curve, average within publication and
then across publications. The change task uses five pairs. The last
column uses two contrasts of changes, each across two arms of one
trial. Signed errors below are forecast minus graph reading. All 432
main point forecasts lie within the descriptive 70–400 mg/dL screen.

| Model | Japan levels | Dundee levels | Diet levels | All levels | Paired change | Difference of changes |
|---|---:|---:|---:|---:|---:|---:|
| Gamma | 22.60 | 23.14 | 16.26 | 20.67 | 8.48 | 15.16 |
| Gamma, delayed | 23.37 | 8.53 | 11.51 | 14.47 | 9.95 | 15.51 |
| Sustained | 20.56 | 17.59 | 9.08 | 15.74 | 8.74 | 17.01 |
| Sustained, delayed | 58.82 | 41.30 | 54.42 | 51.52 | 9.65 | 13.37 |
| Fitted blend | 41.73 | 26.69 | 37.13 | 35.18 | 9.59 | 14.22 |
| Equal blend | 37.33 | 22.93 | 32.68 | 30.98 | 9.65 | 14.44 |
| Hold | 73.25 | 87.21 | 73.84 | 78.10 | 8.37 | 18.45 |
| Straight | 16.90 | 11.63 | 4.62 | 11.05 | 11.44 | 8.67 |
| Last slope | 64.64 | 46.89 | 38.53 | 50.02 | 12.40 | 16.25 |
| Return η = 0 | 18.64 | 6.37 | 13.12 | 12.71 | 11.11 | 6.78 |
| Return η = 1 | 15.80 | 4.57 | 18.30 | 12.89 | 9.34 | 4.22 |
| **Return η = 0.5** | 17.18 | 5.40 | 15.27 | 12.61 | 10.01 | 4.67 |

The prespecified level test required lower pooled MAE than gamma,
equal mixture **and** straight return, with a win over the equal
mixture in at least two publications. The damped return beat the
mixture in all three but lost to straight return by 1.56 mg/dL.
At 150, 180 and 240 minutes the damped MAEs were 7.74, 17.76 and
12.34. Corresponding biases were −5.69, −15.60 and −11.58.
The change test required lower pooled MAE than the equal mixture
and straight return. The proposed return lost to the mixture by
0.36. No alternative was promoted after seeing this table.

### Where it went wrong

* **Japan.** In the baseline metformin arm a group reading of 350.5 mg/dL
  at 120 minutes was followed by 204.9 at 240. The initial slope
  was almost flat. The return predicted 167.8 at 240 (−37.1).
  The same arm at week 24 had a much smaller miss (−6.4). The
  error on the week-24 minus baseline change was therefore +30.7.
  We did not fit a conditional rule for this arm.
* **Diet.** The conventional diet baseline fell from about 299 to
  166 mg/dL over two hours, close to a line. The damped curve was
  19.8 too low at 180 and 19.2 too low at 240. Its MAE was 14.77
  versus 2.58 for straight return. The initial velocity is
  negative and the damping term only partly offsets the restoring
  force at minute 120.
  The eight readings alone cannot identify the physiological cause.
* **Dundee.** The gliclazide visit ended at 108.9, below its
  122.6 mg/dL starting level. Damped MAE was 4.24 versus 17.17
  for straight return. Returning exactly to fasting can miss such
  undershoots. The control visit favored the line (6.09 vs 6.55).
* **Error cancellation.** Keeping G120 fixed misses absolute levels
  by 78.10 on average but has an MAE of 8.37 for paired changes.
  Similar errors cancel on subtraction. All 15
  paired changes were negative. Matching these signs is a weak
  test. For the two differences of changes the damped model missed
  the sign in three of six comparisons. Four observed signs can
  cross zero within the late reading margins. This small descriptive
  result cannot rank therapies.

## Measurement and provenance

Use the versioned objects below from the
[PMC open data bucket](https://pmc-oa-opendata.s3.amazonaws.com/).
[The fitting script](exposure_return.py) includes SHA-256 values,
scale factors and early ordinates. [The scorer](exposure_return_score.py)
contains the later ordinates. Convert mmol/L to mg/dL by multiplying
by 18.0156. The extra early coordinates below only check the sources.
The group files contain no individual records or copied figures.

* [Japan, Figure 2A](https://doi.org/10.1111/dom.16086), jRCTs051220075.
  Forty completers, 20 per arm, imeglimin and metformin, weeks 0,
  12 and 24. Use page 5 in `PMC11701202.1/PMC11701202.1.pdf`.
  Black, blue and red denote successive visits. Circles give
  imeglimin and triangles metformin. Read bounding box centers
  in points from the top. Axis 0 to 25 mmol/L at 127.04767 to
  69.18867 pt. Include 10 and 20 minutes only to check published
  changes in AUC by trapezoids. The largest difference across
  four comparisons was 1.58 mmol·min/L (0.30%).
* [Dundee, Figure 2A](https://doi.org/10.1210/clinem/dgab151),
  NCT03705195. Phase 2 analysis, 16 participants including four
  from phase 1. Control first, then a 20 mg gliclazide suspension
  one hour before the oral challenge at a later visit. No
  randomization of this order. Use the 799 × 2637
  `PMC8692237.1/dgab151_fig2.jpg`. Solid red and blue paths are
  means. Exclude dashed intravenous paths. From 0 to 20 mmol/L
  the ordinate falls from 494.4 to 87.8 px. Four-hour time averages
  on the eight-point grid were 12.24 and 10.96 mmol/L, versus
  12.01 and 10.82 in the text. Approximate integration of all
  16 time points including the crowded early strokes yields 12.28
  and 10.97. The discrepancy remains unexplained. We kept the
  measurements as read and repeated the error stress with twice
  the Dundee tolerance and with this study removed.
* [Diet, Figure 1A](https://doi.org/10.3389/fnut.2022.933118),
  NCT02472951. Conventional diet (CD, n = 33) and carbohydrate-
  reduced high-protein diet (CRHP, n = 34), at baseline and six
  weeks. Back-transformed group summaries. Use the 1890 × 2283
  JPEG on page 7, xref 197 in `PMC9437620.1/PMC9437620.1.pdf`.
  Open circles are CD and filled squares CRHP. Baseline is dashed,
  week six solid. The 4 and 24 mmol/L ticks are at 665.8 and
  26.0 px. At week six the 240-minute circle and square overlap
  but arcs and corners remain. Omit the 210-minute point and
  inset. Baseline time averages differ by at most 0.05 mmol/L
  from Table 2. AUC changes are −19.84% and −18.74% versus −19%
  and −18%. Integrating a geometric mean curve need not yield
  the geometric mean of individual integrals.

## Can graph reading change the result?

Use ±2 mg/dL for the vector panel and ±3 pixels per raster (±2.66
in Dundee and ±1.69 in the diet study, both mg/dL). Each of the
120 single shifts of the five conditioning readings per curve was
applied before the forecasts were locked. No shift reversed the
pooled level ranking against the three prespecified references.
Two reversed the paired-change ranking against the equal mixture.
Under independent shifts of just the late readings, pooled level
MAE (damped minus straight) lies in [+0.40, +2.46] mg/dL.

**Additional analysis after scoring.** Simultaneous shifts give a
much wider range. [Linear programming check](exposure_return_bounds.py)
uses the exact linear map from all eight measurements to the three
errors for both forecasts at their frozen coefficients. The same
measurement shift enters both models and every time that uses it.
For a contrast over n distinct arms each component of the difference
can move by n times the reading margin. Each endpoint has disjoint
sets of arms. Within an endpoint this lets us attain all case extrema
together. The different endpoints need not share one extremizer.

For a given case, write a, b for its two three-component residuals
and A, B for the reading maps. For each sign vector s in {−1,+1}³
maximize sᵀ(a + Aδ) − ‖b + Bδ‖₁ in a box of radius r. The maximum
over the eight signs, divided by three, gives the upper MAE gap.
Any q in [−1,+1]³ supplies an upper certificate
sᵀa − qᵀb + r‖sᵀA − qᵀB‖₁ for a fixed sign. The code checks each
certificate against a feasible shift, swaps models for the lower
bound and records the attaining shifts.

| Level MAE gap in mg/dL | Minimum | Maximum |
|---|---:|---:|
| All three studies | −3.56 | +7.43 |
| Half each margin | −1.10 | +4.26 |
| Twice Dundee margin | −4.99 | +11.40 |
| Remove Dundee | +0.71 | +9.87 |
| Japan | −3.13 | +5.31 |
| Dundee | −12.11 | +2.54 |
| Diet | +4.54 | +14.44 |

These are conditional deterministic ranges. They have no coverage
probability. They omit correlated calibration errors, variability
of participants and uncertainty from estimation of the development
parameters.

## Reproduction

Run from the repository root with NumPy and SciPy. The scoring
command always reads the archived file, checked by SHA-256. Optionally
pass `--source-dir DIR` to the fit command with the three PMC objects
stored under the paths above. No network is needed for analysis.

```sh
python -m tools.evidence.exposure_return --out /tmp/return-fit.json
python -m tools.evidence.exposure_return_score --out /tmp/return-score.json
python -m tools.evidence.exposure_return_bounds --out /tmp/return-bounds.json
python -m pytest -q tests/test_exposure_return.py
```

[The next experiment](EXPOSURE_UPDATE.md) checks whether incorporating
one additional reading at 150 minutes improves the last two forecasts.
