# Two hours of blood data did not settle the late interaction

[Protocol, 40ff01cc](EXPOSURE_APPEARANCE_PLAN.md) ·
[Forecasts, fafd70fe](exposure_appearance_fit.json) ·
[Fit](exposure_appearance.py) · [Score](exposure_appearance_score.py) ·
[Every pair, interval, bias and reading scenario](exposure_appearance_score.json)

**Keep the reference.** Changing oral arrival speed and reversible
distribution improved the intermediate paired plasma ratios, but lost
in both terminal comparisons. The 2026 comparison passed the two-window
rule in **0 of 81** reading scenarios. This experiment forecasts
published **group means** conditional on samples already observed in
both arms. Do not use it to select a medication, dose or treatment,
estimate individual exposure, or infer safety.

## What was held back

Three earlier studies provide four development pairs. Two readings
of a common control in NCT01634100 accompany the corresponding
single rifampicin and probenecid arms. [Macha et al.](https://pubmed.ncbi.nlm.nih.gov/24491572/)
also report the gemfibrozil study. [Verapamil](https://pubmed.ncbi.nlm.nih.gov/23497760/)
is a separate trial. The curves and endpoints had been seen, and
the [published model](EXPOSURE_EXTERNAL.md) used the interactions.

The challenge was [Sheng et al., 2026](https://doi.org/10.2147/DDDT.S588573),
NCT05681273, Group A, 16 healthy participants. Compare the Day 10
empagliflozin mean with steady-state chiglitazar to Day 1 empagliflozin
alone, under standard meal conditions. The figure, control profile
and summary endpoints were already familiar. After the protocol commit
we restricted the first read to the legend and columns x < 489 of
panel 2a through 2 h. Red circles denote Day 1 and blue squares Day 10.
The later Day 10 marker centers were first read **after** the forecast
commit to main. This is a retrospective numerical holdback. Actual
later control values and observed summary endpoints are excluded from
the prediction calculation.

* Frozen SHA-256 `bc01094f3a2f08100c5624df82b2a9f047fd3b4485a7f7090dbfbf537d196e1e`.
  The standalone scorer verifies the exact bytes before processing.
* Blue centers within 2 h were 917, 690, 645 and 615 pixels, yielding
  ratios 0.744, 1.186, 1.109 and 1.114. Use the roughly 31-pixel square
  and visible edges when the red symbol covers the center. The registered
  scale is 513.9 pixels per decade and y = 1709 at 1 ng/mL.
  All 28 means were readable. No SD substitute or imputation was used.
  Where both blue SD caps were distinct, the midpoint in linear
  concentration agrees within one pixel for nine later and three early
  means. The optional pinned PDF check detects marker colors and
  positions, but does not establish biological accuracy.
* Geometric uncertainty of ±6 px separately for each arm and window
  means a worst change of about 5.5% in a ratio. The 81 combinations
  reuse just five distinct early updates and five future ratio shifts.
  They are sensitivity settings, not a sample of independent trials.
  The primary model beats reference in 63 of 81 middle windows and
  15 of 81 tails. It beats entry only in 66 and 24, respectively.
* Each forecast uses the [31-state system](EXPOSURE_CIRCULATION.md).
  For rifampicin use the [transient hepatic factor](EXPOSURE_TRANSIENT.md).
  The neutral meal template for Sheng uses 10 mg in both arms and the
  fed kinetics of the gemfibrozil **control**. The precise meal effect
  is unknown. No measured chiglitazar inhibition factor is assumed.

## Later paired means

Time windows are (2, 12] and (12, last paired draw] in hours.
The score is the geometric mean absolute fold error
`exp(mean(abs(log(predicted / observed))))`. One is exact. Each
observation is the ratio of two means measured at the same clock time.
Compare within each study before averaging the three development
studies equally on the log scale. The challenge is separate.

| Pair, draws per window | Reference | Entry | Timing | Timing + distribution | Timing + entry | Unity | Last ratio |
|---|---|---|---|---|---|---|---|
| Single rifampicin, 6 / 3 | 1.096 / 1.409 | 1.377 / 2.113 | 1.185 / 1.363 | 1.149 / 1.285 | 1.051 / 1.561 | 1.369 / 1.017 | 1.050 / 1.453 |
| Probenecid, 6 / 3 | 1.069 / 1.146 | 1.031 / 1.143 | 1.072 / 1.147 | 1.056 / 1.148 | 1.029 / 1.144 | 1.405 / 2.302 | 1.152 / 1.886 |
| Gemfibrozil, 7 / 3 | 1.113 / 1.229 | 1.265 / 1.397 | 1.129 / 1.196 | 1.062 / 1.273 | 1.110 / 1.066 | 1.437 / 2.741 | 1.185 / 2.260 |
| Verapamil, 7 / 3 | 1.048 / 1.057 | 1.094 / 1.073 | 1.042 / 1.061 | 1.055 / 1.098 | 1.111 / 1.077 | 1.048 / 1.057 | 1.125 / 1.082 |
| Three studies | 1.081 / 1.182 | 1.182 / 1.325 | 1.099 / 1.166 | **1.073 / 1.193** | 1.086 / 1.153 | 1.278 / 1.643 | 1.136 / 1.594 |
| Chiglitazar, 6 / 4 | 1.054 / 1.080 | 1.058 / 1.090 | 1.059 / 1.082 | **1.048 / 1.111** | 1.142 / 1.167 | 1.054 / 1.080 | 1.111 / 1.140 |

The constant 0.35 rifampicin sensitivity gives 1.131 / 1.782.
With timing + distribution, ratio MAE and signed log bias were
0.0863 and −0.0700 in the development middle window and 0.3323
and −0.0060 later. In Sheng they were 0.0466 and +0.0314 in the
middle and 0.1059 and −0.0863 later. Small signed bias can mask
opposing errors. The complete score archive records all three
statistics for every rule, pair and window.

## What went wrong in the 2026 trial

| Hour | Measured ratio, approximate | Locked timing + distribution |
|---:|---:|---:|
| 3 | 1.089 | 1.058 |
| 4 | 1.074 | 1.056 |
| 5 | 1.009 | 1.050 |
| 6 | 0.982 | 1.040 |
| 8 | 0.965 | 1.019 |
| 12 | 0.906 | 0.983 |
| 24 | 0.918 | 0.955 |
| 36 | 0.973 | 0.939 |
| 48 | 0.973 | 0.921 |
| 72 | 1.186 | 0.885 |

1. **The crossover arrives too late.** The observed direction
   reverses between 5 and 6 h. The primary model crosses unity between
   8 and 12 h. The changes near unity are within reading sensitivity.
2. **A ratio can hide a poor absolute model.** At 3 h, 82.14 and
   86.92 ng/mL are both low compared with about 116.56 and 126.92.
   The ratio looks close because the two log residuals subtract.
   All six intermediate ratio errors are smaller than either arm's
   error. The respective factors are 1.316 alone, 1.275 together
   and 1.048 in the ratio.
3. **The last draw matters.** At 72 h, predicted values 0.75 and
   0.67 ng/mL fall below the assay limit of 1 ng/mL. Published means
   read near 1.25 and 1.48. Both are above the limit. The number of
   quantifiable individual samples at each time and their handling
   cannot be recovered from the markers. A post hoc restriction to
   24–48 h gives 1.047 reference and 1.044 primary, reversing the rank.
   Keep the last draw and the original failure. Literature on
   [below-limit values](https://pubmed.ncbi.nlm.nih.gov/26038706/)
   does not justify replacing a published mean or assuming censoring
   explains this miss.

## Peaks and total exposure

Each cell shows peak ratio followed by AUC ratio, using the peak
of each simulated group curve and AUC over 0–240 h. Reported
adjusted geometric mean ratios of subject-level endpoints use a
different estimator and area horizon. The peaks overlap with input
times and are **descriptive**. The disputed verapamil peak is omitted.
See [registry comparisons](EXPOSURE_TRANSFER.md) and Sheng Table 4.

| Partner | Reported | Reference | Entry | Timing | Timing + distribution | Timing + entry |
|---|---|---|---|---|---|---|
| Single rifampicin | 1.751 / 1.352 | 1.106 / 1.283 | 1.659 / 1.925 | 1.499 / 1.290 | 1.619 / 1.300 | 1.612 / 1.469 |
| Probenecid | 1.256 / 1.535 | 1.107 / 1.594 | 1.156 / 1.664 | 1.126 / 1.594 | 1.154 / 1.594 | 1.157 / 1.669 |
| Gemfibrozil | 1.150 / 1.585 | 1.138 / 1.567 | 1.002 / 1.379 | 1.051 / 1.567 | 1.150 / 1.567 | 1.174 / 1.856 |
| Verapamil | — / 1.030 | 1.000 / 1.000 | 0.958 / 0.958 | 0.983 / 1.000 | 0.951 / 1.000 | 0.954 / 0.946 |
| Chiglitazar | 1.131 / 1.0185 | 1.000 / 1.000 | 1.018 / 1.018 | 0.992 / 1.000 | 1.055 / 1.000 | 1.071 / 1.138 |

The entry-only rifampicin multiplier reached the 1.5 upper bound.
A better peak can accompany a large AUC miss. With timing ×1.632
and reversible influx ×0.786, the peak ratio moves toward the
reported 1.751, and the area stays closer. At 36 h the trial's paired
means were both 2.34. The model gives 4.91 and 6.16 ng/mL. Even this
better late ratio is too high. Assuming unity alone does much better
in that interval. The static sensitivity gives a peak near 1.081
and area 1.345. Peak sampling differs from the earlier comparison
at observed draw times.

## Numerical checks and reproduction

In the constant network, entry simply scales the exposed input.
For fixed entry, changing dissolution and reversible storage can
redistribute plasma exposure in time while leaving the integral
to infinity unchanged. Integrate the mass equations for each
reversible compartment from zero to zero and its net exchange
vanishes. This argument fails for time-dependent clearance, which
weights the overlaps between arrival and inhibition. Fitted speed
and reversible influx are **effective** changes. They cannot establish
absorption, protein binding or uptake in a named organ.

Compute exponential transitions of the mass generator augmented by a
single auxiliary integral of the venous amount. Check non-negativity,
total mass loss below 2×10⁻⁸ of the input in absolute value, linear
scaling, two optimizer starts, and plasma plus all state trajectories
at draws and 240 h against an adaptive LSODA solve. The default early
driver step and peak grid are 0.005 h. Refine the time-dependent
driver step by a factor of two and check the decrease in state error.
Check old SBML peak and area results independently. Numerical
agreement does not resolve clinical identifiability.

Use Python 3.12, NumPy 2.5.5, SciPy 1.18.1 to refit. The score needs
NumPy only. Add PyMuPDF for the optional source-pixel check. Place the
original [PMC paper](https://pmc.ncbi.nlm.nih.gov/articles/PMC13171293/)
outside the checkout. Keep the frozen JSON. The refit command
checks values to tolerance without rewriting the original.

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
python -m tools.evidence.exposure_appearance --check
python -m tools.evidence.exposure_appearance_score
python -m tools.evidence.exposure_appearance_score --verify-pdf /tmp/fi13171293.pdf
python -m pytest -q tests/test_exposure_appearance*.py
```

The published rate network and historical group observations are
adapted from Alejandro, Elias, Babaeva and König (2026),
[Zenodo 18480677](https://doi.org/10.5281/zenodo.18480677)
under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
The modified trajectories are provided on those terms. Sheng et al.
is a separate publication under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/).
We cite numerical observations for research and comparison. No article
figures or participant records are distributed.

## Interactive comparison

[Single oral event in 3D](https://yj-yu.github.io/human-worldmodel/?lang=en#world/exposure/early) ·
[Korean guide](../../docs/171-exposure-course.md) · [Export to the browser](exposure_course.py)

The viewer recalculates plasma profiles and residuals from frozen
coefficients locally. Its CSV supplies the selected group trajectory
at every draw, even when the anatomical view isolates a contribution.
Check the embedded archive and the two numerical implementations with
`python -m tools.evidence.exposure_course` and
`python -m pytest -q tests/test_exposure_course.py`.
