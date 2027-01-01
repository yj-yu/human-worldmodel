# What remains from yesterday's tablet?

[Why the 24 h reading is hard to fit](EXPOSURE_OCCASION.md) ·
[Plan](EXPOSURE_CARRYOVER_PLAN.md) · [Locked predictions](exposure_carryover_fit.json) ·
[Profile projection](exposure_carryover.py) · [Scoring](exposure_carryover_score.py) ·
[All results](exposure_carryover_score.json) · [Area and log-panel checks](exposure_carryover_crosscheck.json)

**A pre-event measurement helped in two of three studies.** The
third became worse. Averaging the three group curves equally, mean
absolute error fell from 12.48 to 6.98 ng/mL. The improvement is
sensitive to graph resolution and one publication. All three
24-hour concentrations were still underestimated. This retrospective
study of mean plasma concentrations cannot establish clinical benefit,
dose, tissue levels, personal treatment response or the behavior of a
new drug. The default simulator stays unchanged.

## Inputs and limitations

Study three fifth-day empagliflozin combination arms in healthy adults.
In the model, one 25 mg event arrives every 24 h, five times. Supply
group means just before the final administration and 1 and 2 h
later. Predict the absolute mean venous plasma concentration after 2
through 24 h, using neither later measurements nor the control series
as model input. Each arm's earlier exposure includes the same study
combination. This is a conditional forecast, not a prediction of an
interaction from the co-medication's identity.

* [2021, lobeglitazone](https://pubmed.ncbi.nlm.nih.gov/33953542/),
  25 participants in the PK figure. Figure 3A, gray open diamonds.
* [2023, lobeglitazone plus metformin](https://pubmed.ncbi.nlm.nih.gov/37034122/),
  23 participants in part 2. Figure 2A, red triangles. The reference
  already includes metformin. Meal assumption is uncertain. The fed
  sensitivity gives 1.43% and 1.038, compared with 1.23% and 1.036
  in the main fasting analysis.
* [2023, evogliptin](https://pubmed.ncbi.nlm.nih.gov/37282359/),
  18 participants. Figure 1b, red squares. At the pre-event draw
  the red SD cap at y = 1123–1126 is separate from the square starting
  at 1129. The 28-pixel square center is approximately 1143. A black
  comparator circle overlaps the middle.

The **figures, reference arms and published aggregate endpoints were
already familiar**. We explored methods on those references. The
[plan](EXPOSURE_CARRYOVER_PLAN.md) was committed at `a6a846c7` before
extracting the new input markers. The forecast commit `ee9c5cea` was
pushed before reading later coadministration marker coordinates. The
score checks SHA-256 `f9447a870592c562c5fc2d2b168609b4785139f7905661f6d7ba77dbb94cde92`
before accessing any later markers.

**Protocol deviation.** A crop intended to locate the first paper's
legend showed part of a logarithmic inset. We extracted no later
coordinates at that stage. We disclosed this before the prediction
commit and show results excluding that paper. Neither the two-paper
subset nor the full set constitutes an independent clinical test.
Reference and combination periods are correlated within a study.

## Where the improvement came from

| Group | Later draws | MAE with 1, 2 h | With trough, 1, 2 h | Error factors, two → three | Observed / predicted at 24 h |
|---|---:|---:|---:|---:|---:|
| Lobeglitazone | 8 | 22.83 | 8.83 | 1.140 → 1.064 | 46.17 / 36.48 |
| Lobeglitazone + metformin | 8 | 8.90 | 4.58 | 1.054 → 1.036 | 30.89 / 27.16 |
| Evogliptin | 7 | 5.71 | 7.54 | 1.031 → 1.037 | 29.28 / 28.24 |

Concentrations and MAE in ng/mL. The 23 readings are time points.
The first publication drives most of the average improvement and
allows a more precise pre-event read. In the evogliptin arm the model
overestimates the 2.5 and 3 h means by about 20 and 17 ng/mL. It
improves at 24 h by about 0.63 ng/mL. Across the three groups the
average signed bias of −0.26 ng/mL hides study biases of −8.83,
+0.79 and +7.24. A single absolute value cannot summarize this pattern.

| Model | MAE | MAE / peak | Factor | Other two papers, MAE / peak | Other two, factor |
|---|---:|---:|---:|---:|---:|
| Published network repeated | 54.00 | 12.52% | 1.306 | 8.39% | 1.173 |
| Projection with 1 and 2 h | 12.48 | 2.90% | 1.074 | 1.95% | 1.042 |
| **Projection adding trough** | **6.98** | **1.69%** | **1.045** | **1.60%** | **1.036** |
| Greater trough weight | 6.65 | 1.64% | 1.042 | 1.78% | 1.039 |
| Original empirical filter, 1 and 2 h | 12.34 | 2.90% | 1.075 | 2.18% | 1.051 |
| Empirical filter adding trough | 7.41 | 1.79% | 1.048 | 1.68% | 1.042 |
| Tilt to the trough | 9.26 | 2.22% | 1.054 | 1.98% | 1.049 |
| Carry 2 h level | 184.72 | 44.96% | 2.331 | 44.07% | 2.331 |
| Use entire comparator profile | 7.42 | 1.80% | 1.037 | 1.68% | 1.037 |

The decision uses both absolute error divided by the largest plotted
mean and exp(mean absolute log ratio). Within a publication average
the post-2 h draws first. Give each publication equal weight before
exponentiating. The projection beat both planned comparators. The
stronger weight improved the full result but lost on the two-paper
subset. The entire comparator curve has more information, including
its later values. It beat the new fit on full-set multiplicative error.

## Reading sensitivity

At each of the three input times shift the read by −1, 0 or +1
margins. Move all future readings coherently with one more independent
shift. Margins were 10, 2 and 5 pixels on the original linear axes,
or 3.07, 4.26 and 2.76 ng/mL. A few pixels at the trough are substantial.
All 41 mean symbols were located, including partially covered edges.
No SD midpoint imputation was required. The optional check measures
color support within the registered symbol shape. It cannot prove
the location is unique.

| Group | Both criteria met | Change in normalized MAE, percentage points | Change in mean absolute log ratio |
|---|---:|---:|---:|
| Lobeglitazone | 81 / 81 | −4.43 to −0.79 | −0.109 to −0.020 |
| Triple combination | 31 / 81 | −2.65 to +3.18 | −0.049 to +0.082 |
| Evogliptin | 9 / 81 | −1.08 to +2.82 | −0.023 to +0.061 |
| All papers | 357,025 / 531,441 | −2.72 to +1.74 | −0.061 to +0.041 |
| Other two | 1,614 / 6,561 | −1.86 to +3.00 | −0.036 to +0.072 |

Change = trough projection minus two-sample projection. The
unadjusted network lost throughout. The Cartesian counts are
**neither confidence intervals nor probabilities of improvement**.
For each publication `differences` in the score follows nested
`itertools.product((-1,0,1), repeat=4)` in trough, 1 h, 2 h and future
order. The first two columns compare with the two-sample projection,
the last two with the published network, in fractional and log units.

A secondary read used logarithmic panels for the first two studies
at 0, 1, 2, 6, 12 and 24 h, then repeated prediction and scoring
at only 6, 12 and 24 h. Log10 concentration = (1958 − y)/613
in the first inset. In the second study's panel B transform the
PDF vector ticks to the embedded image 31, giving (389.19 − y)/135.31.
The MAE changes were 14.67 → 4.70 and 8.16 → 7.92 ng/mL. The second
trough reads 28.66 versus 26.63 on the linear graph. It is the same
trial. The gain is small using this other representation.

## Physics and independent checks

For the locked [projection](EXPOSURE_CARRYOVER_PLAN.md), update the
[empirical mixture](EXPOSURE_FILTER.md) with group means, then approximate
its expected trajectory on a fixed clock by fitting four transfers
of the [published system](EXPOSURE_CIRCULATION.md). The observed
future draws do not enter that fit. Reversible distribution and
effective entry are not uniquely identified. In particular, a larger
entry fraction changes urinary recovery even if renal rates are fixed.
At 1 h the modeled contributions from earlier events are 33.39, 24.82
and 25.82 ng/mL. These quantities were not chemically distinguished.

Let h(t) be the plasma concentration from one event. For k = 0 through
4, each event contributes h(t + 24k) in the final interval. Thus

```text
C5(24) − C5(0) = h(120) − h(0) = h(120)
integral of C5 from 0 to 24 h = integral of h from 0 to 120 h
```

The first identity explains a failure. In the first study the
pre-event and last observed means differ by 7.36 ng/mL. The model
can only generate about 0.007 ng/mL of increase. It assumes identical
daily events and stationary parameters. Day-to-day variation and
uncertainty of these readings remain unresolved.

Compare a spectral solution in the parent block to uniformization
of the full generator at every draw. Each administration contributes
25 mg of parent equivalents, including sinks, for 125 mg total.
Parent drug collected in urine in the final interval is the increase
of the urinary state, not its cumulative level since the first event.
This difference equals the 120 h single-event amount. Integrate the
spectral solution independently with a 0.01 h grid and compare to
a solve with the transient submatrix and net mass change. Two
optimizer starts agree in log factors within 0.00003.

### Published endpoints as secondary diagnostics

| Combination | Reported / simulated area | Reported / simulated peak | Reported / simulated area ratio | Reported / simulated peak ratio |
|---|---|---|---|---|
| Lobeglitazone | 4097.87 / 3947.1 | 609.40 / 481.5 | 1.035 / 1.030 | 1.049 / 1.046 |
| Triple | 3025.86 / 2988.7 | 455.17 / 369.9 | 0.970 / 0.932 | 0.870 / 0.890 |
| Evogliptin | 3036.54 / 3089.7 | 473.45 / 389.1 | 1.040 / 1.042 | 0.990 / 1.032 |

Areas in ng h/mL over the final interval and peaks in ng/mL.
The ratios use a separate early update of the comparator arm.
Reported ratios are geometric summaries, not ratios of two model curves.
The peak direction in the evogliptin study is opposite. Its published
90% interval spans unity. A maximum of group means is generally lower
than a mean of individual maxima. Published mean peaks cannot be
inferred from the average time course alone. Linear trapezoids on
digitized means give 4216, 3058 and 3095 ng h/mL. The additional
[endpoint audit](exposure_carryover_crosscheck.py) verifies the six
reported means in the three article XML tables. These checks include
early data and do not enter the primary decision.

## Reproduction

Python 3.12, NumPy 2.5.5 and SciPy 1.18.1 for refits. Only NumPy
is needed for the saved primary score. The optional original source
checks use PyMuPDF and checksum-pinned PDF and XML files in a private
folder. See [profile sources](exposure_profiles.py).

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
python -m tools.evidence.exposure_carryover --check
python -m tools.evidence.exposure_carryover_score
python -m tools.evidence.exposure_carryover_crosscheck
python -m pytest -q tests/test_exposure_carryover*.py
python -m tools.evidence.exposure_carryover_score --verify-pdfs /tmp/sources
python -m tools.evidence.exposure_carryover_crosscheck --verify-tables /tmp/sources
```

Cite the three original publications above for their aggregate facts.
The adapted model trajectories use the rate network of Alejandro,
Elias, Babaeva and König (2026), [Zenodo](https://doi.org/10.5281/zenodo.18480677)
under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
No participant records or source figures are included.

## Interactive comparison

[Day five in 3D](https://yj-yu.github.io/human-worldmodel/?lang=en#world/exposure/carryover) ·
[Korean guide](../../docs/171-exposure-course.md) · [Export to the browser](exposure_course.py)

The viewer recalculates plasma profiles and residuals from frozen
coefficients locally. Its CSV supplies the selected group trajectory
at every draw, even when the anatomical view isolates a contribution.
Check the embedded archive and the two numerical implementations with
`python -m tools.evidence.exposure_course` and
`python -m pytest -q tests/test_exposure_course.py`.
