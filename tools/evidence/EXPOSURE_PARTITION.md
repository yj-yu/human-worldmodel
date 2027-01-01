# What does a small plasma error tell us about excretion?

[First test](EXPOSURE_RECOVERY.md) · [Route model](exposure_partition.py) ·
[Case audit](exposure_split_audit.py) · [Results](exposure_split_audit.json) ·
[Next comparison](EXPOSURE_PARTITION_PLAN.md)

In all six groups, the earlier estimate put too much unchanged
empagliflozin in urine. This is an **exploratory review of the same
observations**. Treat the resulting changes as hypotheses. The measured
quantities are group summaries. Doses identify historical studies only.

## Trace one miss

In the [Seman](https://pubmed.ncbi.nlm.nih.gov/27121669/) 25 mg group,
the mean absolute plasma error after 6 h was 0.87% of the observed
peak. Recovery at 24 h was **17.35% estimated, 13.11% observed**. A
linear trapezoid through the study's venous concentrations gives
1,529.6 ng·h/mL up to 24 h. The exact venous integral of the forecast
was 1,486.1. Less exposure, more excretion. A ratio of recovered mg
to that venous integral gives 35.7 vs 48.6 mL/min, respectively.
Such ratios of group summaries need not equal mean renal clearance.

| Group | Trapezoid | Model integral | Observed proxy, mL/min | Model proxy | Measured recovery | Linked | Fixed | Varied |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Seman 10 | 682.2 | 651.6 | 39.7 | 48.1 | 16.24% | 18.81% | 13.49% | 13.86% |
| Seman 25 | 1529.6 | 1486.1 | 35.7 | 48.6 | 13.11% | 17.35% | 12.30% | 12.65% |
| Seman 50 | 3451.5 | 3251.1 | 32.8 | 48.3 | 13.58% | 18.84% | 13.46% | 13.83% |
| Brand 50, fifth | 3801.2 | 3653.9 | 37.8 | 48.5 | 17.24% | 21.25% | 15.13% | 15.55% |
| Friedrich 50, fifth | 4245.2 | 4012.9 | 41.0 | 44.8 | 20.91% | 21.55% | 16.61% | 17.08% |
| Macha hepatic control 50 | 4115.4 | 4157.5 | 29.0 | 35.8 | 14.33% | 17.84% | 17.24% | 17.88% |

Integrals refer to the final 24 h interval in ng·h/mL. Insert zero at
the first event if absent and keep measured predose values on day five.
All percentages use one oral event as denominator. Subtract any parent
already excreted at the interval boundary. See the [file, collection,
meal and analyte checks](EXPOSURE_RECOVERY.md#sources-and-exclusions).
The pioglitazone study has no paired recovery curve.

## Conservation check

For row states y in mg and a constant flow generator Q, let W be the
integral of the transient states over an interval with no additional
input. Compute W by solving

    W (−Q_transient) = (y_start − y_end)_transient
    W Q[transient, :] = y_end − y_start

The second line checks all compartments, including terminal sinks.
Integrating the kidney equation gives the exact identity on each path

    ΔU [mg] = CLr [L/h] × AUC_arterial [ng·h/mL] / 1000 − Er × ΔK [mg]

Here K is kidney mass and Er is the extraction ratio. Calculate this
before averaging, with each path's posterior entry multiplier. In the
Seman 25 case the last term is only 0.27 µg in magnitude. A finite kidney
reservoir cannot explain a discrepancy of about 1.06 mg in this model.
Sparse venous trapezoids and arterial integrals are distinct.

## A less restrictive hypothesis

The earlier fasted prior holds eventual oral recovery at 22.68% as
apparent clearance changes. That ties renal clearance to total clearance.
For each realization, fix total systemic CL, bioavailability F,
capacities and exchange. Choose effective renal clearance R. Set the
residual route H = CL − R. For plasma-equivalent delivery D, local
sink strength is C / (1 − C/D). Set portal entry to F / (1 − H/Dh).
Constrain entry to [0.001, 1] and both local strengths to [0, 300] L/h.
The prior's infinite plasma integral per mg stays fixed. Transient
concentrations, first pass, and the posterior can still change. This
decomposition does not identify a specific enzyme or transporter.

* Fixed uses the median of three monotherapy renal clearances in
  [FDA review 204629](https://www.accessdata.fda.gov/drugsatfda_docs/nda/2014/204629Orig1s000ClinPharmR.pdf),
  printed pp 66, 68 and 98. The control periods in the metformin,
  glimepiride and probenecid studies give 34.5, 43.5 and 32.7 mL/min.
  Multiply by 0.06 to obtain L/h.
* Varied uses that median with **assumed** log SD 0.25, five Gaussian
  quadrature nodes per realization. Project infeasible values onto the
  closed interval and track their weight. None required projection here.
* Retain [bounded entry](EXPOSURE_LATE.md) with blood at 1, 2 and 6 h,
  log widths 0.08 for entry and 0.02 for the last sample. Optional
  cumulative urinary parent at 4 or 12 h adds a log residual with
  assumed SD 0.16 or 0.10, respectively. This simplification ignores
  within-person error correlations. Ratio uses the linked curve
  multiplied by observed / estimated recovery at the earlier time.

## Score future production separately

Four publications have equal weight, with equal weights within each
publication. MAE and bias (estimate minus observation) in percentage
points of one event. Coverage counts refer to 5th–95th model quantiles
for cumulative recovery. With only six correlated groups and changing
interval widths these counts cannot establish calibration.

| Rule | Total MAE | Bias | Inside | 4–24 h MAE | 12–24 h MAE |
|---|---:|---:|---:|---:|---:|
| Linked | 3.047 | +3.047 | 1/6 | 1.566 | 1.092 |
| Fixed | 2.638 | −1.181 | 1/6 | 0.971 | 0.703 |
| Varied | 2.527 | −0.707 | 6/6 | 0.836 | 0.689 |
| Varied + 4 h | 1.503 | −1.114 | 5/6 | 1.632 | — |
| Ratio at 4 h | 2.217 | −1.044 | — | 2.217 | — |
| Varied + 12 h | 1.441 | +0.576 | 5/6 | — | 0.791 |
| Ratio at 12 h | 0.726 | +0.608 | — | — | 0.726 |

At 4 h the hepatic control had 2.82% observed vs about 6% expected.
Using that early value reduced the estimated 24 h result to 10.75%
and missed the increment by −4.30 points. The 4–24 h window overlaps
the final blood input. The entire 12–24 h increment lies after all
inputs. For that comparison the varied prior wins here without an
early urine value. Replacing the past with actual measured recovery
can improve the final total even if future excretion is less accurate.

After 6 h, plasma MAE / peak over these six groups changes only from
1.206% to 1.225% in the linked and varied comparisons. Large changes to
urine fit can accompany a near tie in plasma. Keep all comparisons
experimental. No personal forecasts, dosing or efficacy inference.

## Reproduce

```sh
python -m tools.evidence.exposure_recovery_inputs /tmp/recovery --fetch
python -W error -m tools.evidence.exposure_split_audit /tmp/recovery --out /tmp/audit.json
python -m pytest -q tests/test_exposure_partition.py
```
