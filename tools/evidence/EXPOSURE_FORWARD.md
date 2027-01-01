# Forward plasma test · the second observation mattered

[Plan](EXPOSURE_FILTER_PLAN.md) `4a536969` ·
[Estimator](EXPOSURE_FILTER.md) `7056423d` · [All endpoints](exposure_forward.json)

After learning aggregate profiles from **earlier** protocols we
revealed early concentrations from the following three other studies.
A shape and scale update helped after two early observations in all
three. It hurt the overall result with just one. These outcomes
describe short-term **study means** and need replication. The study
count, rather than the number of plotted markers, limits inference.
There is no basis here for personal dosing or a clinical forecast.

## Locked comparisons

The primary target was the subsequent time course through 24 h after
revealing group means at 1 and 2 hours. Each trial has equal weight.
The denominator is the largest digitized mean concentration in each
profile. Compute it for scoring only. Multiplicative error is exp
of equally weighted study mean absolute log ratios. Best value is 1.

| Method, 2 h origin | MAE, ng/mL | MAE / peak | Multiplicative |
|---|---:|---:|---:|
| Earlier fast exchange | 42.13 | 13.67% | 1.361 |
| New prior, zero observations | 25.27 | 7.61% | 1.157 |
| Geometric rescaling | 41.24 | 15.32% | 1.306 |
| Scale-only with shrinkage | 30.85 | 11.38% | 1.236 |
| Carry last measurement | 141.88 | 43.77% | 2.290 |
| Weight shapes and infer scale | **7.79** | **2.92%** | **1.070** |

The primary test passes. Matching only the latest observation by a
multiplicative shift of the prior gives 11.23% (1.227), an extra
comparison added after seeing the first scores. Withholding future
values, then multiplying them by 100, leaves all the forecasts and
bands unchanged.

| Source | State and group | Future means | Prior | Updated | 24 h observed / predicted |
|---|---|---:|---:|---:|---:|
| PMC8089085 | 25 mg, fasted, fifth event, 25 | 8 | 4.48% | 2.48% | 47.1 / 33.1 |
| PMC13171293 | 10 mg, after standard meal, first event, 16 | 7 | 5.32% | 4.59% | 10.4 / 9.8 |
| PMC10432875 | 25 mg, fasted, fifth event, 18 | 7 | 13.03% | 1.70% | 28.2 / 27.0 |

Use only the reference arm of each study. The last column gives ng/mL.
An important miss is the 24 h point in PMC8089085, low by about 30%.
At that origin, the study had an effective 15.9 weighted shapes despite
81 components. Four previous events contribute to the reference
at the beginning of day five. The plotted pre-event 37.0 and
end-of-interval 47.1 differ appreciably, whereas linear stationary
repetition approaches matching troughs. A wider terminal model,
measurement error or day-to-day variation could matter. Future
observed troughs cannot be supplied at the forecast origin.

| Concentrations given | Target window, h | Points | Prior | Shape + scale | Prior / updated multiplicative error | Inside nominal 90% band |
|---|---|---:|---:|---:|---:|---:|
| 1 h | (1, 24] | 28 | 9.51% | 9.91% | 1.170 / 1.188 | 28 |
| 1, 2 h | (2, 24] | 22 | 7.61% | 2.92% | 1.157 / 1.070 | 22 |
| 1, 2, 4 h | (4, 24] | 14 | 5.25% | 2.24% | 1.169 / 1.070 | 13 |

The windows differ. Restricting all three updates to the same 14
future observations after 4 h gives 6.95%, 2.57% and 2.24%. The
interval check is descriptive. The same people contribute several
measurements. Pointwise inclusion does not establish correct coverage.
Using **the same samples** to infer total area, the absolute percentage
error averaged over the three studies is 12.18%, 15.27%, 3.83% and
2.31% with zero to three early means. Compare interval area after
five events and AUC∞ for the single event. AUC includes early samples,
so it is less independent than the future-curve endpoint.

## Reading uncertainty

Use the original publisher figures rather than low-resolution previews.
[Reader](exposure_profiles.py) pins source versions, colors, axes and
coordinates, including a vector extraction. These are estimates of
marker centers. Plot registration tests detect changed image objects,
but cannot establish raw participant values.

* PMC8089085 Figure 3A, black filled diamonds, linear. PMC13171293
  Figure 2a, red circles, base-ten log. PMC10432875 Figure 1b, black
  open circles on dashed lines, linear. Shift their readings ±10, ±6
  or ±5 pixels respectively. For each study, move either input and the
  remaining values independently up, down or leave fixed. Across 27
  configurations per study, averaging minima and maxima gives 1.56 to
  4.94% updated error vs 7.01 to 8.26% prior. Multiplicative ranges
  1.044 to 1.114 vs 1.140 to 1.177. No independent jitter at every
  future draw. These are reading scenarios, not confidence intervals.
* Graph area by the linear trapezoid is 4060 vs 3957 and 2974 vs 2912
  ng h/mL in the two primary repeated trials. The single-dose paper
  uses a standard meal, not necessarily the fitted high-fat meals.
* The simple mean of individual maxima is 589.24 ng/mL in PMC8089085
  while the highest digitized mean is about 462. Both statistics
  deserve distinct labels. Reweighting the trajectory is not a fit
  to that separate peak statistic.

## Additional curves and exceptions

PMC10377562 Figure 2A reference circles and PMC5451423 Figure 6
(nmol/L converted using 450.91 g/mol) yield 12.17% → 1.07% and
50.53% → 11.76%, respectively, at the 2 h origin. These additional
curves had known PK summaries. The latter ends at 12 h, and simple
latest-only rescaling does **better**, 9.47%. PMC10079507 Figure 2A
open circles, metformin also present, gives 9.91% → 3.14% (fasted)
or 9.20% → 3.14% (fed). It is one trial under two meal assumptions.
Keep both apart from the primary set. In PMC8167502 Figure 4, point
overlap makes exact nominal early observations unreliable. Record a
partial unconditioned comparison only for 4 through 24 h in both
periods. Do not interpolate an unobservable early series.

## Interaction challenge

Supply a second published endpoint, the adjusted AUC ratio. Ask what
peak ratio follows from changing only total clearance. Use the first
fast and slow hypotheses from the earlier transfer, with identical
baseline fasted concentrations. The fasting assumption in the first
model is an extra limitation for the standard-meal chiglitazar arm.
The result cannot predict an interaction with an unknown compound.

| Co-exposure | AUC ratio | Cmax ratio (90% CI) | Fast | Slow |
|---|---:|---:|---:|---:|
| Lobeglitazone | 1.035 | 1.049 (0.956–1.150) | 1.010 | 1.022 |
| Chiglitazar | 1.019 | 1.131 (1.015–1.261) | 1.003 | 1.010 |
| Lobeglitazone on top of metformin | 0.970 | 0.870 (0.780–0.970) | 0.991 | 0.981 |
| Evogliptin | 1.040 | 0.990 (0.880–1.120) | 1.012 | 1.025 |

Use tabulated ratios and confidence limits, preserving the reference
direction. The lobeglitazone comparisons are different trials with
different background conditions. In PMC10079507 use the stated doses
in the methods and tables. The Figure 2 caption's triple regimen gives
a conflicting lobeglitazone mass. No pharmacological inference from
that mass. Peak MAPE is 8.06% for no change, 6.96% for scaling with
area, 7.79% for fast and 7.40% for slow. The slow version's relative
advantage repeats but neither beats the proportional rule. A small
error on mostly near-null interactions is weak evidence of accuracy.

## Reproduce

```sh
python -m tools.evidence.exposure_fetch --profiles /tmp/profile-sources
python -m tools.evidence.exposure_forward /tmp/profile-sources --out /tmp/forward.json
python -m pytest -q tests/test_exposure*.py tests/test_kinetic_flow.py
```

The input directory must be outside the repository. The calculation
uses PyMuPDF, NumPy and optional SciPy acceleration. Two independent
downloads produced identical outputs. No original art is embedded.
The result file gives all trial estimates including the reported
interval limits and the shifts used in the sensitivity analysis.
