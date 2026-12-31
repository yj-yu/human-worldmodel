# Can the next stored glucose measurement be forecast across sites?

**The transfer criterion failed.** Given an earlier day and the latest
75 min of continuous glucose monitor (CGM) history, a small neural
network lowered the mean absolute error (MAE) of a 15 min forecast
relative to a linear forecast fitted to each earlier day in HUPA-UCM.
At Stanford, the difference was close to zero with uncertainty in both
directions. Both simpler reference methods, holding the current value
and carrying forward half of the last change, lost to the network at
both sites. The choice of comparator changes the conclusion.

A second network predicted a variable interval width. It improved the
mean interval score at both sites but its HUPA-UCM coverage was **86.13%**,
below the required 88% floor. Neither result qualifies for replacing
the default display. This experiment concerns a stored device reading.
It does not validate the body's simulated blood glucose, interstitial
fluid, kidney function, response to a meal or treatment decisions.

[Plan before training](https://github.com/yj-yu/human-worldmodel/blob/942a78b48947eff0640931907a6cf55c7ec91a3d/tools/evidence/SENSOR_TREND_PLAN.md)
· [Fit and scoring freeze](https://github.com/yj-yu/human-worldmodel/blob/b47189684fe268284a6923e0eaa26c8c73a7f834/tools/evidence/SENSOR_TREND_LOCK.md)
· [Calibration](sensor_trend_calibration.json)
· [Transfer](sensor_trend_transfer.json)
· [Independent calculations](sensor_trend_verify.py)

## Design and information available

* Train the two-seed residual networks in Brno and Shanghai T2DM
  (124 people, 201,241 targets). Separately calibrate each radius in
  those cohorts (32 people, 49,286 targets). No parameter fitting,
  validation-based selection or recalibration at HUPA-UCM or Stanford.
  The three local slopes can update on earlier readings by design.
* Each observation can start an issue. Look for the closest observation
  within 7 minutes of each quarter hour from −1500 to −15 minutes.
  When equally close, choose the earlier one. The earlier 95 slots need
  76 readings and 32 complete four-slot sequences. The final six slots
  including time zero must be present with gaps of 13–17 minutes. The
  target must be within one minute of +15. Missing targets do not block
  an issue. There is no interpolation.
* Use earlier four-slot sequences to estimate three ridge coefficients
  around a half-trend prior at each issue. Features include local slopes,
  the linear prediction, recent differences, level and earlier dispersion.
  Use two small networks with hidden sizes 24 and 12 to learn a residual
  correction to the linear point forecast and a radius for the corrected
  forecast. Each network output averages two fits. Also run a linear
  residual control. [Full specification](SENSOR_TREND_PLAN.md).
* All errors use mg/dL. Average over eligible targets within each
  person, then give every person equal weight. Paired percentile intervals
  resample people 10,000 times (seed 61107). They are conditional on these
  fits and studies. Overlapping issues are repeated measurements, never
  treated as independent people. This is a retrospective study with a
  versioned plan. Earlier studies of these data informed the question.

## Who could be scored?

| Site | People | Rows in scope | Valid unique times | Issued | Missing target | Scored |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Brno | 58 | 176,539 | 176,539 | 151,283 | 1,577 | 149,706 |
| Shanghai T2DM | 98 | 109,840 | 109,619 | 100,932 | 111 | 100,821 |
| HUPA-UCM | 23 | 248,311 | 166,868 | 149,130 | 2,309 | 146,821 |
| Stanford S1 | 57 | 105,426 | 105,417 | 74,792 | 1,353 | 73,439 |

HUPA-UCM has 25 participant folders. Two had no usable historical
measurement. We took only historical type 0 records, pooled files within
folder and combined 81,443 repetitions by median at the same time.
Shanghai had two excluded sheets without units and 221 invalid rows.
Nine Stanford rows did not pass time and value checks. Additional
exclusions and unscored issues are itemized in the aggregate files.
Earlier history excludes the first hours and times after long gaps.
People and devices can differ in how much time these rules omit.

## External errors

| Estimate | HUPA-UCM MAE | Stanford MAE |
| --- | ---: | ---: |
| Hold latest | 9.715 | 5.719 |
| Half trend | 7.014 | 5.630 |
| Previous Brno prior, updated locally | 6.961 | 5.426 |
| Local linear, half-trend prior | 6.529 | **5.215** |
| Local linear with learned linear residual | 6.468 | 5.220 |
| Neural with fixed coefficients and scale inputs | 6.072 | 5.743 |
| Neural with full inputs | **5.893** | 5.239 |

The perturbation retains the earlier median, changes the starting
estimate as well as three coefficients and the dispersion input, and
does not retrain the model. Its error increase does not identify any one
feature's contribution. Neural signed errors were −0.216 and −0.056.

| Neural MAE minus comparator | HUPA-UCM, 95% interval | Lower MAE | Stanford, 95% interval | Lower MAE |
| --- | ---: | ---: | ---: | ---: |
| Local linear, primary | −0.636 [−0.743, −0.532] | 23/23 | +0.024 [−0.010, +0.064] | 24/57 |
| Hold | −3.822 [−4.352, −3.292] | 23/23 | −0.480 [−0.602, −0.368] | 52/57 |
| Half trend | −1.122 [−1.355, −0.896] | 23/23 | −0.391 [−0.466, −0.318] | 53/57 |
| Previous Brno | −1.068 [−1.145, −0.991] | 23/23 | −0.187 [−0.220, −0.153] | 56/57 |
| Linear residual | −0.575 [−0.675, −0.479] | 23/23 | +0.019 [−0.013, +0.056] | 25/57 |
| Perturbed inputs | −0.180 [−0.259, −0.106] | 19/23 | −0.504 [−0.579, −0.432] | 57/57 |

With each person omitted in turn the primary estimates ranged from
−0.654 to −0.608 and +0.012 to +0.029. These ranges describe influence.
They are not confidence intervals.

### Sensitivity of the primary comparison

| Subset | HUPA-UCM targets | Difference | Stanford targets | Difference |
| --- | ---: | ---: | ---: | ---: |
| Label exactly 15 min later | 137,308 | −0.651 | 66,286 | +0.029 |
| No repeated times in inputs or label | 82,510 | −0.642 | 73,439 | +0.024 |
| Within first 14 days of each log | 23,862 | −0.636 | 71,208 | +0.026 |

One HUPA-UCM participant has no targets under the no-repetition rule.
The direction is stable in these overlapping subsets. Different sites
have different glucose ranges, devices, sampling density, populations
and prior processing. This design cannot isolate the cause of the
difference. The [earlier five-minute comparison](CGM_RESOLUTION.md)
used a different clock and eligibility criteria. Errors across those
experiments are not paired.

## The interval can score better while covering too few observations

Both intervals use the same neural point forecast. The reference
radius scales with dispersion on the earlier day. The variable
radius also responds to recent measurements. The interval score
is the full width plus 20 times the distance outside the interval.
Lower scores reward both precision and small misses.

| Site and radius | Coverage | Mean width | Interval score |
| --- | ---: | ---: | ---: |
| HUPA-UCM, earlier day | 93.52% | 32.53 | 40.40 |
| HUPA-UCM, variable | 86.13% | 21.86 | 36.54 |
| Stanford, earlier day | 88.90% | 23.08 | 36.88 |
| Stanford, variable | 89.38% | 22.51 | 33.99 |

Score differences were −3.86 [−4.33, −3.41], lower in 23/23 people,
and −2.89 [−3.39, −2.41], lower in 55/57. At HUPA-UCM, coverage fell
in every person. The mean fell by 7.38 percentage points as the mean
width fell by 10.66 mg/dL. Even at exactly 15 minutes the variable
radius covered 86.74%. On calibration participants the same radius
gave 89.79% in Brno and 90.21% in Shanghai. A pooled calibration
target supplies no per-site guarantee.

### Two questions about rapid changes

For the **last** quarter hour we already know the absolute change when
we issue the forecast. For the **next** quarter hour, grouping by actual
change is possible only after the outcome. In each cell, the first
number is the reference coverage and the second is variable coverage.

| Clock | Absolute change (mg/dL) | HUPA-UCM | Stanford |
| --- | --- | ---: | ---: |
| Last | ≤5 | 95.73% → 87.05% | 92.94% → 89.43% |
| Last | >5 and <15 | 94.03% → 86.72% | 85.00% → 88.95% |
| Last | ≥15 | 87.63% → 83.61% | 70.77% → 90.02% |
| Next | ≤5 | 98.14% → 95.40% | 98.77% → 99.32% |
| Next | >5 and <15 | 96.42% → 85.69% | 85.00% → 78.68% |
| Next | ≥15 | 77.81% → 66.48% | 25.57% → 43.97% |

At Stanford, during 6,650 issues after a rapid change, mean width
grew from 23.10 to 39.21 mg/dL. Variable coverage reached 90.02%.
During 6,652 issues **followed** by a rapid change, variable coverage
was only 43.97%. These are different, possibly overlapping sets.
Selecting by the outcome changes the distribution of errors. This
second comparison cannot select a radius or trigger an alert in real
time. It is not a formal test of conditional coverage given the past.

The thresholds and minimum of ten targets per person and five people per
stratum were fixed before fitting. All 23 and 57 people remain in each
of the six groups. These are descriptive, overlapping checks without
multiplicity adjustment. The 90% target refers to single readings and
does not promise simultaneous coverage over a series.

## Reproduction and attribution

Follow [the checkpoint instructions](SENSOR_TREND_LOCK.md). Recheck
both external sites against the saved result and rederive the clock,
linear solves, neural outputs, subgroup counts, metrics, bootstrap,
influence estimates and decisions with the alternate implementation.

```bash
python tools/evidence/sensor_trend_transfer.py evaluate \
  "$PRIVATE/HUPA-UCM.zip" "$PRIVATE/stanford-s1.gz" --check
python tools/evidence/sensor_trend_verify.py \
  "$PRIVATE/HUPA-UCM.zip" "$PRIVATE/stanford-s1.gz"
```

The second calculation shares the input readers and timestamp medians.
All masks and target sets matched, including the nine additional
subsets per site. The largest difference between the two calculations
of a prediction or radius was below 10⁻¹² mg/dL across 220,260 issues.
This is numerical agreement, separate from predictive accuracy.
[Files and licenses](SENSOR_TREND_PLAN.md#sources) include Šaclová et al.
(BUT CGM), Zhu (Shanghai), Hidalgo et al. (HUPA-UCM) and Hall et al.
(Stanford S1), under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
We processed time and sensor values to fit models and summarize errors.
No individual logs are distributed.
