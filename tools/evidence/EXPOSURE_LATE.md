# What if the third observation is taken two hours later?

[Previous failed test](EXPOSURE_FORMULATIONS.md) · [Portal estimator](exposure_entry.py) · [Training and ablations](exposure_late.py) · [All comparisons](exposure_late.json) · [Next test](EXPOSURE_RECOVERY_PLAN.md)

The large 4–6 h discrepancies prompted a change to sampling time.
We reanalyzed **known** adult group curves after meals. Holding the
count at three samples and scoring **the same 62 later means**, moving
the last draw from 4 h to 6 h reduced error from 3.39% to 2.39%. A
bounded update of oral entry reduced this further to 1.62%. Simply
rescaling the prior curve to the 6 h mean gave 1.65% and **lower
absolute error**. There is no robust advantage over this last rule.

These are development results. Waiting two hours delays the forecast.
There is no implication for when patients should have blood drawn,
clinical dosing, prediction of treatment response or individual risk.

## Comparison

All 14 groups have 1, 2, 4 and 6 h means and at least three further
draws. Score strictly after 6 h through 24 h. Within a group, divide
the mean absolute error by the maximum observed positive mean through
24 h. First average the two formulations of 1361.3. Give each of 13
studies equal weight. The factor is exp of the similarly averaged
absolute log error. Bias uses predicted minus observed.

| Method | Supplied hours | MAE / peak | MAE ng/mL | Bias ng/mL | Factor |
|---|---|---:|---:|---:|---:|
| Regional | 1, 2, 4 | 4.38% | 9.53 | +7.59 | 1.155 |
| Fed release | 1, 2, 4 | 3.39% | 7.08 | +4.09 | 1.126 |
| Fed release | 1, 2, 6 | 2.39% | 4.29 | +2.01 | 1.097 |
| Fed release | 1, 4, 6 | 3.03% | 5.83 | +3.06 | 1.121 |
| Fed release | 2, 4, 6 | 2.90% | 5.60 | +3.01 | 1.116 |
| Fed release | 1, 2, 4, 6 | 2.88% | 5.42 | +2.77 | 1.114 |
| Fed release | 6 | 2.55% | 4.63 | +2.86 | 1.105 |
| Release with stronger 6 h likelihood only | 1, 2, 6 | 2.70% | 4.73 | +2.04 | 1.138 |
| Scale two-observation release to 6 h | 1, 2, 6 | 1.99% | 3.51 | +2.54 | 1.078 |
| Scale unconditional release to 6 h | 6 | 1.65% | **2.68** | **+1.25** | 1.065 |
| Bounded portal update | 1, 2, 6 | **1.62%** | 2.92 | +2.40 | **1.063** |

### Where it failed

* For the 25 and 10 mg [metformin XR studies](EXPOSURE_FORMULATIONS.md)
  the 1,2,6 release method scored **0.89% and 0.47%**. The new method
  increased those errors to 2.00% and 2.72%. The 1361.3 fixed
  formulation improved from 2.10% to 1.25%, its own reference worsened
  from 1.76% to 2.19%. Similarity of a dosing schedule does not ensure
  improvement.
* In [Seman](EXPOSURE_FED.md) the original 1,2,4 score of 9.54%
  fell to 0.88% with 1,2,6. The new estimate scored 1.70%, vs 0.49%
  rescaling an unconditional curve to 6 h. The transfer is driven in
  part by a large error on a historical 50 mg experiment.
* The new estimate's central 90% range included 54/62 points. Refining
  the four quadrature dimensions from three to five nodes each changed
  the optimal width from 0.08 to 0.04 and inclusion to 46/62. With
  refitting under five nodes, normalized errors were 2.87% for 1,2,4,
  2.16% for 1,2,6, **1.69% for bounded entry vs 1.65%** for the simple
  six-hour rescaling. Do not present these as calibrated intervals.
* Between-sample changes remain unresolved. Unmeasured drug
  input, terminal redistribution, assay and graph reading uncertainty
  remain. The small error on a late window does not test absorption
  during the rise or the peak.

## Bounded entry and mass conservation

Let Aⱼ be the baseline fraction reaching portal blood for path j. The
candidate multiplies it by exp(b), where b has a mean-zero Gaussian
prior of width τ before truncation at cⱼ = −log Aⱼ. The final fraction
cannot exceed one. This is one physical interpretation of a common
scale error. It cannot identify true absolute bioavailability.

Use rᵢ = log(observedᵢ / predictedⱼᵢ) and residual log widths σᵢ. Given j,
rᵢ = b + εᵢ with independent Gaussian residuals. For τ > 0,

    v = 1 / (τ⁻² + Σ σᵢ⁻²)
    μ = v Σ rᵢ σᵢ⁻²
    u = (cⱼ − μ) / √v
    log Lⱼ = −Σ rᵢ² σᵢ⁻² / 2 + μ²/(2v) + log Φ(u) − log Φ(cⱼ/τ)
    E[exp(b) | j, observations] = exp(μ + v/2) Φ(u − √v) / Φ(u)

Φ is the standard normal CDF. Drop only likelihood constants common to
all paths at fixed hyperparameters. Multiply each path weight by Lⱼ
and normalize. τ = 0 recovers the previous trajectory weights for the
corresponding panel. Compute quantiles by inverting the mixture CDF,
including variation within each path. No truncation of the predicted
concentrations after fitting.

All upstream mass is unchanged within a path. If M is mass leaving
the oral states, allocation into portal and excluded branches is
Aⱼ exp(b) M and (1−Aⱼ exp(b)) M. All subsequent amounts including
unchanged urinary parent scale by exp(b). The urinary branch is a
subset of the amount that entered. In repeated studies the same
factor applies to every event. The reported urinary trace includes
previous events. Subtract its value at time zero to estimate recovery
during the last interval.

## Learning and limits

Keep the previous [release family](EXPOSURE_RELEASE_PLAN.md). Use
σ = 0.18, 0.115 and 0.09 at 1, 2 and 4 h. Use 0.09 at 6 h in timing
comparisons. For the bounded update select τ among 0, 0.04, 0.08, 0.16
and 0.32 and σ₆ among 0.09, 0.06, 0.04 and 0.02. Omit one study and
all its arms when choosing by normalized error. Every omission at
three nodes selects τ = 0.08, σ₆ = 0.02. These are tuning parameters,
not measured assay coefficients or subject variance. In particular
σ₆ lies at the edge of the search. The study omissions address only
the two settings. The panel, model family and design were selected
after studying these curves, including checks of alternative speeds,
durations, loss multipliers and residual scales.

[Berrah et al.](https://doi.org/10.1097/ftd.0000000000001413) evaluated
residual weights for sparse Bayesian AUC estimation with three other
drugs. [Okudaira et al.](https://doi.org/10.1016/j.ijpharm.2026.127312)
examined gastrointestinal variability with two model formulations.
[Bego et al.](https://doi.org/10.1208/s12248-021-00672-z) discuss
within-subject variation in virtual crossover comparisons. These reports
motivate sensitivity analyses only. No transfer of their coefficients.

The first eight groups follow [the mixture development set](EXPOSURE_STACK_PLAN.md).
Add [six four-input-eligible arms of five FDA studies](EXPOSURE_FORMULATIONS.md).
Keep Macha's 23 h time as recorded and the uncertain fed designation
of the fifth-event example. This is a heterogeneous stress test across
formulations, coadministration and reporting conventions. It is not a
meta-analysis of a common clinical outcome.

### Reproduce

Use the three external folders from [mixture training](EXPOSURE_STACK_PLAN.md)
and [formulation testing](EXPOSURE_FORMULATIONS.md). Python and NumPy
suffice for the estimator. PyMuPDF is used for the figure checks.

```sh
python -W error -m tools.evidence.exposure_late /tmp/release-inputs /tmp/fed-material /tmp/formulations --out /tmp/late.json
python -W error -m tools.evidence.exposure_late /tmp/release-inputs /tmp/fed-material /tmp/formulations --order 5 --out /tmp/fine.json
python -m pytest -q tests/test_exposure_entry.py tests/test_exposure_release.py
```
