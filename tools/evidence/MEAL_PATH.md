# The second hour after eating

[Compare in 3D](https://yj-yu.github.io/human-worldmodel/?lang=en#world/calibration/meals/path) · [Interactive tables in Korean and English](../../docs/research/meal-path.html) · [User guide](../../docs/142-meal-path.md) · [Analysis plan](https://github.com/yj-yu/human-worldmodel/blob/19a943c85060e614f5d05fa020f858383e6bf533/tools/evidence/MEAL_PATH_PLAN.md) · [Fit before external scoring](https://github.com/yj-yu/human-worldmodel/tree/717a43426e86f8a89a41414efcfc4941ea3f508f/tools/evidence)

At 60 minutes we forecast changes in continuous glucose monitor (CGM)
readings at 75, 90, 105 and 120 minutes after a logged meal. **The
recurrent model did not establish an improvement over separate regressions.**
On the external Duke sample its mean absolute error (MAE) was higher by
1.05 mg/dL (paired 95% interval −0.13 to +2.33). Moving three measurement
windows five minutes earlier increased regression error in all 14 Duke
participants. Neither finding quantifies an individual's future glucose,
blood concentration, organ function or response to treatment.

This retrospective follow-up to the [single endpoint experiment](MEAL_DAY.md)
uses sources seen in earlier studies. We committed the analysis plan before
forming the four-point samples and the Brno fit before scoring the other
sources. These are Git checkpoints. There was no independent registration,
prospective testing or peer review.

## Data and terms

- **Training and calibration.** Lucie Saclova, Andrea Nemcova, Tobias
  Goldschmidt, Martin Kralik, Daniela Chlibkova, Lukas Smital, Radovan
  Smisek and Jaromir Hubalek. [BUT CGM v1.0.0](https://doi.org/10.13026/hv8f-3w60),
  PhysioNet, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
  We multiplied glucose by 18.0182 for unit conversion, aligned meals,
  summarized earlier readings, learned weights and calibrated bands.
  The nutrient simulation sets missing fibre to zero.
- **Primary transfer.** Contains information from Cho, Kim, Bent and Dunn,
  [BIG IDEAs Lab Glycemic Variability and Wearable Device Data v1.1.3](https://doi.org/10.13026/aw6y-fc44),
  PhysioNet, [ODC Attribution 1.0](https://opendatacommons.org/licenses/by/1-0/).
  We combined simultaneous food entries, aligned readings and summarized
  errors under the fixed Brno parameters.
- **Additional comparison.** Gutierrez-Osuna R, Kerr D, Mortazavi B and
  Das A. [CGMacros v1.0.0](https://doi.org/10.13026/3z8q-x658), PhysioNet,
  [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/).
  For noncommercial research we selected paired breakfasts, subtracted
  device-specific baselines and aggregated errors. The same license applies
  to adapted CGMacros material. No photos were decoded. This source
  contributed no training examples, weights or calibration radii.
  Only the Brno model and Brno and Duke scores enter the browser bundle.

## Which meals were scored?

| Source | Logged onsets | With first-hour readings | With a prior day | With all four targets | People |
| --- | ---: | ---: | ---: | ---: | ---: |
| Brno | 4,218 | 642 | 597 | 586 | 58 |
| Duke | 692 | 150 | 131 | 131 | 14 |

We used the [same eligibility and clocks](MEAL_DAY.md#prediction-clock)
as the previous study. Meal isolation, nutrient eligibility and follow-up
coverage restrict generalization. Results condition on later availability
and logged food during follow-up. Eleven Brno cases with an eligible day
lacked at least one new target. Each method is scored on the same meals.

- The baseline is the median of at least two distinct readings in
  [−15, 0) minutes. We computed each outcome relative to this baseline at
  the nearest time within 2.5 minutes of the nominal checkpoint, choosing
  the earlier reading in a tie. The +120 outcome is the previous label.
- In each of (10, 15], (25, 30] and (55, 60] we used the latest sensor
  reading relative to baseline. Duplicate times combine by median.
  In [−1440, −15) we required at least 76 of 95 quarter-hour bins. Their
  medians supply two features, the earlier median minus baseline clipped to
  ±60 mg/dL and the interquartile range capped at 60 minus 20 mg/dL.
- In Brno, six groups of people rotated through fitting (four groups),
  calibration (one) and testing (one). We refit the final weights on all
  of Brno for transfer. No person crosses roles inside a fold.

## Model and uncertainty

Let b(t) denote the [simulated tissue change](meal_sensor_sim.cjs)
from meal nutrients. Let e(t) be the measured change minus b(t).
Corrections learn the remaining error relative to
`b(t) + e(60) × exp((60 − t) / 45)`. The nutrient trajectory through
+120 is available from the meal itself. The interactive studio can also
use a planned schedule. Added exercise or another meal is an extrapolation.
Real readings after +60 never enter the predictor.

1. For each checkpoint we fit a Huber regression on an intercept, three
   residuals, two prior-day features and b in 15-minute steps through the
   checkpoint. Glucose inputs and errors are divided by 20. The Huber
   threshold is 1 and the slope ridge penalty is 0.1.
2. An eight-unit gated recurrent unit (GRU) processes eight quarter-hour
   steps from a zero state. At each step it sees the simulated change and
   its increment, the residual and its observation mask, both history
   features and fractional time. The residual and mask are zero at +45
   and after +60. A shared readout corrects the last four anchors. A
   separate GRU receives zero tissue simulation throughout, including
   in the anchor. No observations from the second hour are fed back.
3. We averaged three networks per design (seeds 911–913), each trained
   with 120 full-batch AdamW updates, learning rate and weight decay 0.01,
   float64 CPU arithmetic and the same Huber threshold. We gave people
   equal total weight. There was no search over seeds or training length.
4. Each meal supplies one calibration score, the largest of its four
   absolute errors divided by `sqrt((t − 60) / 60)` at each point.
   The person-weighted 90th percentile multiplied by the same factor
   gives each half-width. For transfer we used the pooled out-of-fold
   Brno predictions. This estimates simultaneous coverage at four
   discrete checkpoints. It gives no guarantee between them or in
   another population.

## Errors on held-out people

Average absolute errors within meal, meals within person and then people
equally. Bias is prediction minus observation. Width is the mean full width.
All three are in mg/dL. Joint is the fraction of meals with every target
inside its band. We show both the predefined primary contrast and the
simple controls to avoid hiding a negative result.

| Method | Brno MAE | Joint | Duke MAE | Bias | Width | Joint |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Last reading carried forward | 16.36 | 89.0% | 19.12 | +3.56 | 105.2 | 89.1% |
| Tissue simulation | 16.23 | 90.0% | 25.53 | −10.58 | 125.9 | 77.8% |
| Decay anchor | 12.41 | 88.2% | 20.59 | −8.26 | 90.5 | 81.5% |
| Separate regressions | 11.59 | 91.5% | 20.69 | −11.56 | 83.4 | 77.8% |
| GRU with simulation | 11.80 | 91.6% | 21.74 | −13.47 | 86.5 | 76.4% |
| Sensor GRU | 11.71 | 91.7% | 22.30 | −13.48 | 84.4 | 76.5% |

Differences below use the first method minus the second. Percentile 95%
intervals resample participants with replacement 10,000 times, keeping
their meals and devices together. Inference conditions on fitted models.
Secondary checks have no multiplicity adjustment. With 14 participants
there is substantial uncertainty in the external estimates.

- **Primary.** GRU minus regression was +1.05 [−0.13, +2.33] in Duke
  (6 of 14 improved) and +0.21 [−0.19, +0.61] in Brno (23 of 58).
  The [predefined switch rule](MEAL_PATH_PLAN.md#decision-and-checks)
  therefore keeps the separate regressions as the initial comparison.
  In Duke the GRU with simulation minus the sensor GRU was −0.56
  [−1.70, +0.34]. The contribution of the simulation remains uncertain.
- **Timing.** In Duke holding the last reading had lower MAE at +75
  (12.91 versus 16.07 for regression). At +120 regression had lower
  MAE (21.27 versus 23.04). Across all four times regression minus hold
  was +1.57 [−3.99, +8.06]. A constant trajectory predicts no rise or
  fall. Counting exact ties as a separate direction, this missed the
  direction from +60 to +120 in 99.6% of Duke cases. The regression
  missed in 36.9% and the GRU in 32.4%. The highest of four samples
  is only a sampled maximum.
- **Five-minute shift.** With windows ending at +10, +25 and +55
  and no refit, regression MAE rose from 20.69 to 21.95 in Duke
  (+1.26 [0.62, 2.07], all 14 worse). GRU MAE rose by 0.92 [0.36,
  1.64]. On 570 paired Brno meals regression MAE rose by 0.70 [0.50,
  0.91] and GRU MAE by 0.53 [0.29, 0.77]. This perturbs all three
  windows together. It cannot isolate the last window or establish
  the real acquisition or transmission delay.
- **History check.** Replacing the prior-day median and IQR by 100
  and 20 mg/dL at inference raised regression MAE by 0.55 [0.28, 0.85]
  in Brno and 0.83 [−0.41, 2.24] in Duke. This check leaves the other
  fitted weights in place. Baseline noise is shared by the features and
  target, and a personal biological effect has not been demonstrated.

## Separate check on two devices

We followed the [paired shake protocol](DUAL_CGM_PROTOCOL.md) for
CGMacros. Two of 45 files lacked the consumption column. Of 416 breakfasts
338 matched the four recipes. We excluded 62 without explicit completion,
four with irregular grids, two with overlapping food, four with missing
signals and four without a usable earlier day on both sensors. This
left 258 meals from 34 people. Each meal is counted once.

The source provides interpolated minutes. We treated +60 inputs as
available at +75 and scored only +90, +105 and +120. This delay cannot
rule out all influence from later raw measurements. Clock, devices, food
and population differ from the Duke comparison. We report the sets separately.

| Device | Hold | Decay | Regression | GRU | GRU minus regression [95%] |
| --- | ---: | ---: | ---: | ---: | ---: |
| Dexcom | 32.98 | 32.50 | 33.99 | 33.72 | −0.27 [−1.24, +0.66] |
| Libre | 28.42 | 28.24 | 30.02 | 29.14 | −0.88 [−1.83, +0.05] |
| Average of paired errors | 30.70 | 30.37 | 32.01 | 31.43 | −0.57 [−1.46, +0.26] |

The regression's three-point joint coverage was 67.9%. The GRU's was
70.2%. Band transfer was poor even with one fewer required point.

## Reproduction

We used Python 3.12, NumPy 2.5.5, PyTorch 2.12.1 CPU, Node 24 and
SciPy 1.18.1 for the optional second numerical implementation.
Keep data outside this checkout. Read the above source terms and obtain
[CGMacros v1.0.0](https://physionet.org/content/cgmacros/1.0.0/) for
noncommercial research. Set `CGMACROS` to the path of the unopened
`CGMacros_dateshifted365.zip`. From the repository root run

```sh
work="$(mktemp -d)"
export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1
python tools/evidence/meal_path_fit.py "$work/brno" --download --check
python tools/evidence/meal_path_transfer.py "$work/duke" "$CGMACROS" --download --check
python tools/evidence/meal_path_verify.py "$work/brno" "$work/duke" "$CGMACROS"
python tools/evidence/meal_path_assets.py --check
python tools/evidence/meal_path_paper.py --check
python -m pytest -q tests/test_meal_path.py
```

[Parameters](meal_path_fit.json) · [Brno](meal_path_internal.json) ·
[Transfer](meal_path_transfer.json) · [Independent numerical checks](meal_path_verify.py)

The SHA-256 of the fit is `6d17e3f558163109e904e91f618d06434625d87c3bfc7275e8d484a0a1a01c7e`.
The transfer summary has SHA-256 `34d2cb2e134a19482c68cda6895d73110ce830dd68ade3f42ddd3069b21eab98`.
Refitting and rescoring under the above conditions reproduced the files.
The verifier shares the input loaders and nutrient simulator, solves the
final regressions again with BFGS, loads the weights into PyTorch GRUCell
and checks transfer predictions, group means and paired MAE intervals.
Synthetic tests check the browser implementation. No individual histories
or identifiers are included in the model, results or report.
