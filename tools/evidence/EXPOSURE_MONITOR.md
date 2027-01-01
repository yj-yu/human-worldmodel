# The last first-day concentration carries most of the late signal

[Plan at fdd2ac72](EXPOSURE_MONITOR_PLAN.md) · [Solver](exposure_monitor.py) · [Group forecasts and all scores](exposure_monitor.json) · [Numerical refinement](exposure_monitor_refined.json)

**The prespecified comparison passed in this retrospective exercise.**
The additional observations improve prediction of plasma well beyond
24 h. The margin over rescaling to the last draw is only 0.005 ng/mL,
and the time-resolved interaction ratios are less accurate than carrying
forward the last ratio. More observations can hurt. This comparison
cannot establish an optimal sampling schedule.

## Scope and model

After the [failed transfer](EXPOSURE_TAIL_TEST.md), reuse the same
[17 development groups](exposure_guard.json) and
[seven further groups](exposure_tail_test.json). The new comparison
uses *known* series. There are nine publications and 76 plasma means
after 24 h, 75 positive. One zero at 72 h in Chen fed contributes
only to absolute scores. Keep the same first-event amount, filtration
and meal assumptions, averaging times within groups, groups within
publications and then publications. No personal measurements. Internal
clocks are hours from the event. L denotes the last first-day sample,
23 h in the gemfibrozil experiment and 24 h elsewhere. Use 34 h as
recorded in Seman and 47 h for the breakfast comparison.

Start from the original direct-input distribution (narrow). For the wide
version, multiply effective clearance by 0.8, 1 or 1.25, slow storage
capacity by 0.5, 1 or 2 and bidirectional conductance by 0.5, 1 or 2.
Give each triple its product probability from (¼, ½, ¼) on each axis.
Preserve each prior path's systemic availability and eventual fraction
in urine by inverting both local extraction equations and compensating
first-pass loss. Update the resulting 6,561 fasted or 4,374 fed paths
**jointly**, including their relative probabilities. There is no
mixture fitting or correction by paper, drug partner or label.

For a path with original portal fraction f, a common log multiplier
δ has a centered Gaussian prior with SD 0.08 truncated at −log f.
Use the exact [bounded integral](EXPOSURE_LATE.md) over δ. Residuals
are log(observed/predicted) − δ. Working log SDs at 1, 2, 6, 12 and L
are 0.18, 0.115, 0.02, 0.08 and 0.10. Conditional independence is an
approximation because the same people supply the group means. The
widths reflect model choices, without assay precision or clinical
uncertainty estimates. Every path evolves by the same [positive flow
equations](EXPOSURE_REGIONAL.md). The maximum absolute mass defect in
the trajectory grid is below 2 × 10⁻¹⁰ per unit input.

## Holding the outcome clock fixed

MAE in ng/mL and exp(mean absolute log ratio), optimal value 1.
All methods start from the 1, 2 and 6 h panel. Adding observations
reduces the remaining forecasting horizon. Rescaling multiplies the
original curve by the observed/predicted ratio at L. It uses no model
update and has no validated mass trajectory.

| Model and additional data | First five MAE / factor | Other four | All nine |
|---|---:|---:|---:|
| Narrow, none | 2.972 / 1.497 | 1.439 / 1.454 | 2.291 / 1.477 |
| Wide, none | 3.217 / 1.528 | 1.167 / 1.348 | 2.306 / 1.446 |
| Wide, 12 h | 2.828 / 1.457 | 0.743 / 1.265 | 1.901 / 1.368 |
| Wide, L | 1.844 / 1.295 | 0.842 / 1.275 | **1.399 / 1.286** |
| Wide, 12 h and L (primary) | 1.889 / 1.303 | 0.928 / 1.289 | 1.462 / 1.297 |
| Narrow, 12 h and L | 1.855 / 1.295 | 1.034 / 1.344 | 1.490 / 1.317 |
| Rescale to L | 1.733 / 1.280 | 1.134 / 1.360 | 1.467 / 1.315 |
| Extrapolate the 12 h to L log slope | 3.422 / 2.345 | 1.026 / 1.881 | 2.357 / 2.126 |
| Hold the last concentration | 33.062 / 5.185 | 12.524 / 4.753 | 23.934 / 4.989 |

* The primary forecast reduces bias from −1.08 to −0.04 ng/mL and
  improves the factor in eight of nine publications. In Li, MAE
  increases from 0.888 to 1.404. The fed 36 h mean is 9.53, vs 8.71
  initially and 11.53 with both later inputs. In three groups the
  6 h reading is higher than the 2 h reading, making direct exponential
  continuation from that pair implausible. All such fits are retained.
* MAE at 36 h falls from 3.472 to 2.355 and at 96 h from 2.451 to
  1.881, but the latter factor remains 2.040. Excluding each series'
  last point gives 2.830 to 1.828 (rescaled 1.804). Keeping observations
  ≥1 ng/mL gives 2.299 to 1.457 (rescaled 1.459). The primary MAE
  beats rescaling in just four of nine single-paper deletions.
* Halving the two new log widths raises MAE to 1.737. Doubling gives
  1.432. At order five (50,625 fasted and 33,750 fed paths), original
  to primary MAE is 2.240 to 1.473 vs rescaled 1.483. Factors are
  1.471 to 1.308 vs 1.315. Narrow with both extra samples reaches
  1.390, beating the wide prior. The last draw alone with the wide
  prior gives 1.415. No clear advantage for extra complexity.
* Unchanged urinary drug recovery error in the paired five studies
  improves from 3.894 to 3.61 percentage points. For the 24 h
  collections it goes from 3.81 to 3.22 points, a **reconstruction**
  conditional on plasma collected through 24 h. The 96 h totals partly
  overlap the input period too. Their error increases from 4.01 to
  4.19 points. In the Macha moderate renal group, observed recovery
  is 7.70%, predicted 13.19% initially and 13.32% with both new
  samples. Plasma alone still leaves uncertainty about elimination
  route. See the [independent renal clearance comparison](EXPOSURE_RATE.md).

## Interaction error can be driven by the control

For each condition use its own historical group means through the
indicated time. Evaluate the coexposed/control ratio at common late
draws only, independently of the plasma reference score. The controls
come from the matching panels. For the experimental context, sample
counts and denominator caveats see [the four publications](EXPOSURE_TAIL_TEST.md).
No chemical property or partner label is an input.

| Partner | Hours | Observed | Original (through 6 h) | Wide, 12 h and L | Carry ratio at L |
|---|---|---:|---:|---:|---:|
| Gemfibrozil | 36, 47 | 3.01, 3.00 | 1.04, 1.04 | 2.40, 2.32 | 2.28 |
| Probenecid | 36, 48 | 2.72, 2.18 | 1.58, 1.60 | 2.03, 1.97 | 2.06 |
| Rifampicin once | 36, 48 | 1.00, 0.96 | 1.39, 1.32 | 0.78, 0.66 | 0.99 |
| Verapamil | 36, 48 | 0.85, 1.00 | 1.03, 1.04 | 0.92, 0.90 | 1.00 |

With gemfibrozil the 36 h coexposed reading is 15.06 ng/mL and the
primary prediction 15.45. The corresponding control is 5.01 vs 6.43.
A 2.6% high numerator and a 28.4% high denominator give a ratio about
20% too low. At 47 h the reconstruction estimates 8.33 vs 8.52, but
the control estimate is 3.59 vs 2.84. With rifampicin the forecast
overreacts to the falling ratio and crosses below one.

Mean factor across the four partner contrasts drops from 1.619 to
1.235. Carrying the observed last ratio gives 1.146 and the wide
model adding L alone gives 1.165. Using the *same* average of the two
10 mg control panels for both applicable partners changes those four
numbers to 1.672, 1.234, 1.198 and 1.193. The initial ranking between
the last two estimates reverses. These are ratios of low plotted
means in **two publications**, with shared observations. Their
resolution is insufficient for claims about molecular mechanism,
clinical interaction risk, patient exposure, treatment or dose.

## Reproduction

The [earlier comparison](EXPOSURE_GUARD.md) and
[additional profiles](EXPOSURE_TAIL_TEST.md) describe the source
checks, the locked selections and how to rebuild the input archives.
NumPy suffices to rerun both quadratures with the project installed.

```sh
python -W error -m tools.evidence.exposure_monitor --out /tmp/monitor.json
python -W error -m tools.evidence.exposure_monitor --order 5 --out /tmp/monitor5.json
python -m pytest -q tests/test_exposure_monitor.py
```

Group observations adapted from Alejandro, Elias, Babaeva and König
(2026), [Zenodo 18480677](https://doi.org/10.5281/zenodo.18480677).
[CC BY-SA 4.0, revision and attribution](EXPOSURE_CURATED.md#attribution-and-files).
The [next comparison](EXPOSURE_MONITOR_FDA_PLAN.md) uses the separate
FDA review figures.
