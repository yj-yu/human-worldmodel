# Forecasting the next 15 minutes from a five-minute sensor record

**Retrospective development and external tests.** A seven-coefficient
model adapted to a preceding day reduced participant-balanced absolute
error relative to the [three-coefficient local model](MEAL_NEXT.md)
at two external sites. The reduction was small at Stanford (0.12 mg/dL)
and larger after Duke meals (0.81 mg/dL). The shared seven coefficients
alone performed worse than holding the last reading at both sites.
The target was the output of a continuous glucose monitor (CGM).

## What was frozen

- [Plan at 72a7cb2f](https://github.com/yj-yu/human-worldmodel/blob/72a7cb2f77d62532548a9f8fc6945c960c09c422/tools/evidence/CGM_RESOLUTION_PLAN.md).
  This repository records an analysis sequence. There was no external
  registration. We knew earlier Duke meal results and had used other
  Hall supplements. This was the first application of the frozen
  comparison to the S1 all-day display clock.
- [Brno fit, held-out errors and evaluation code at 2f1ad4aa](https://github.com/yj-yu/human-worldmodel/tree/2f1ad4aa83159ba29c35efb972edea88351f193f/tools/evidence).
  Six rotations used disjoint sets of people for fitting, scaling the
  prediction intervals and testing. The two population vectors used
  in transfer were refitted on Brno. Each local update used only
  that issue's earlier history. No scores from the external tests
  selected hyperparameters, clock rules or coefficients.
- [Population fit](cgm_resolution_fit.json),
  [Brno results](cgm_resolution_internal.json) and
  [transfer results](cgm_resolution_transfer.json) contain population
  parameters, counts and aggregate statistics. The independent
  [audit](cgm_resolution_verify.py) checks digests and reconstructs
  both clocks and all six methods.

## What makes a prediction

Consider an issue at time t. The newest CGM observation in (t−5,t]
is g. The preceding six bins give a through f in chronological order.
At t+15, the newest value in (t+10,t+15] is the target. A complete
prediction requires all seven inputs. Scoring also requires the target.
The recorder can smooth, interpolate or delay these data before export.
There is no device latency measurement in the analysis.

For a meal we issue at +60, +65, …, +105 minutes. Earlier history
covers [−1440,−15) relative to onset. For all-day evaluation we issue
at quarter hours on the display clock and use [t−1500,t−75).
There is no meal identification at Stanford. In both settings the last
prior bin ends 45 minutes before the first nominal input time.
Within a meal, the earlier fit stays fixed across all ten forecasts.

In the earlier data, m is the median of 95 quarter-hour medians after
omitting missing bins. Require at least 76 medians and 32 consecutive
four-bin training examples. Also collect the last reading in each of
285 left-closed five-minute bins. Require 228 readings and at least 96
overlapping ten-bin examples with all ten readings. A gap anywhere
in an example discards it. No interpolation.

```text
x3 = [(g−d)/20, (d−a)/20, (g−m)/40]
x7 = [(g−f)/10, (f−e)/10, (e−d)/10, (d−c)/10, (c−b)/10, (b−a)/10, (g−m)/40]
y = (target−g)/20
forecast = g + 20 × clip(x · w)
```

Clip input coordinates and training y to [−3,3]. Leave the measurement
intact for scoring. Ridge minimizes weighted mean squared error plus
0.05 times the squared norm of w on Brno. Local ridge minimizes mean
squared error on earlier windows plus 0.10 times squared distance to
the corresponding Brno vector. In a ten-bin training example, bins
1–7 supply inputs and bin 10 supplies the label. The original
three-slope adaptation uses four quarter-hour medians instead.

| Method | Model and earlier information |
| --- | --- |
| Hold | g |
| Trend | g plus half the most recent 15-minute increment, limited to ±60 mg/dL |
| Previous | Original three slopes adapted using quarter-hour medians |
| Aligned | Original three slopes adapted on the seven-slope model's ten-bin examples |
| Shared | Brno seven slopes and the local median, without refitting |
| Local | Seven slopes adapted on ten-bin examples |

## Selection and exclusions

| Input | Initial | Retained | Issues | Timing subset |
| --- | --- | --- | ---: | ---: |
| Brno | 578 meals in 58 people | 575 meals in 58 | 5,665 | 5,664 |
| Stanford S1 | 153,455 wall-clock candidates in 57 people | 57 people | 23,480 | 23,466 |
| Duke | 131 meals in 14 people | 131 meals in 14 | 1,310 | 1,308 |

The [original meal selection](MEAL_NEXT.md#meal-clocks) requires a
common prefix, isolation, enough premeal records and follow-up. Two
Brno meals had too few earlier five-minute readings. Of 5,760 remaining
possible forecasts, 95 lacked an input or target. One meal lost every
forecast, 553 had all ten. All Duke meals had all ten. This selection
depends on future availability. It cannot estimate the fraction of
predictions possible during prospective use.

In S1 there were 105,426 rows and 105,417 usable timestamps. We used
DisplayTime and combined exact duplicates by median. There were no
valid duplicate timestamps. Wall-clock candidates include long periods
without monitoring. Sequentially, 125,204 lacked 76 quarter hours,
1,029 lacked 228 fine bins, 39 had too few complete fine sequences,
3,344 lacked recent readings and 359 lacked a scoreable target.
The many unobserved periods and unequal follow-up limit generalization.

## Outcomes

Values are in mg/dL. Average within each meal and then person before
averaging people. At Stanford, average all eligible issues per person.
An issue is one opportunity to make a forecast. Adjacent issues can
reuse data and do not count as independent people.

| Site | Hold | Trend | Previous | Aligned | Shared | Local |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Brno held out | 9.86 | 11.36 | 8.73 | 8.71 | 8.66 | 8.60 |
| Stanford all day | 5.65 | 5.56 | 5.31 | 5.35 | 5.95 | 5.19 |
| Duke post-meal | 9.23 | 8.71 | 8.11 | 8.22 | 10.06 | 7.30 |

Paired differences below are local minus comparator MAE. Negative
values favor local. Use 10,000 participant bootstrap draws with seed
41813 at fixed fits. The last column removes one person at a time.
Values are rounded after differencing.

| Site and reference | Difference [95% interval] | Lower error | Delete-one range |
| --- | ---: | ---: | ---: |
| Stanford vs previous, primary | −0.122 [−0.146, −0.097] | 53/57 | −0.125 to −0.118 |
| Stanford vs hold | −0.457 [−0.595, −0.332] | 46/57 | −0.470 to −0.426 |
| Duke vs previous | −0.807 [−1.194, −0.514] | 14/14 | −0.867 to −0.646 |
| Duke vs hold | −1.929 [−3.165, −0.452] | 12/14 | −2.427 to −1.681 |

Both external comparisons passed the predeclared rule at both sites.
This is evidence of lower error on the selected records. The study
cannot establish a useful clinical effect. The matched three-slope
refit did not explain the gain. Local minus aligned was −0.157 at
Stanford and −0.913 at Duke. More terms, different scaling, different
population training and interactions with sensor processing remain
possible explanations. A physiologic mechanism cannot be assigned
to a coefficient.

Requiring exactly one valid timestamp per recent and target bin and
14–16 minutes of measured elapsed time gave differences from previous
of −0.122 and −0.810. At only the original four issue times, Duke
had 524 forecasts with −0.732 [−1.092, −0.413] and 13/14 improved.
These checks are descriptive. Intervals condition on the fits and
omit uncertainty from selecting the base studies and devices.

## Do the intervals transfer?

Each method has one multiplier from the weighted 90th percentile of
Brno out-of-fold absolute error divided by the day scale. The scale
is the hypotenuse of 5 and the median absolute difference between
adjacent quarter-hour medians, skipping gaps. For each forecast use
the multiplier times that scale on each side. An interval score adds
20 times the distance outside to the full width.

| Seven-slope local | Bias | Pointwise coverage | Full width | Interval score |
| --- | ---: | ---: | ---: | ---: |
| Brno held out | −0.19 | 90.0% | 39.45 | 53.82 |
| Stanford | −0.38 | 95.5% | 32.64 | 38.52 |
| Duke | −1.74 | 91.2% | 33.29 | 47.76 |

Bias means prediction minus target. Wider intervals can increase
coverage. These rates describe individual forecasts averaged over
people. There is no guarantee for all ten forecasts together, any
specific person, a new device or extremes of glucose.

## Reproduce

In a private directory outside the checkout set `BRNO` and `DUKE`
to data directories and `HALL` to a gzip filename. The existing
[reader setup](MEAL_NEXT.md) and NumPy and pandas suffice for the
independent check. Append `--download` to the first two commands to
retrieve missing files from their public sources after reviewing terms.

```sh
python tools/evidence/cgm_resolution_fit.py "$BRNO" --check
python tools/evidence/cgm_resolution_transfer.py "$HALL" "$DUKE" --check
python tools/evidence/cgm_resolution_verify.py "$BRNO" "$HALL" "$DUKE"
python tools/evidence/cgm_resolution_assets.py --check
python tools/evidence/cgm_resolution_paper.py --check
python -m pytest -q tests/test_cgm_resolution.py
```

The independent check reuses the isolated meal extraction. It reads
S1 separately, assigns bins by integer index, solves the regressions
with augmented least squares, reconstructs six Brno folds and uses
grouped means for the participant bootstrap. The check covers the
overall, timing and original-clock summaries. No individual records
are included with the release.

## Attribution and uses

- Lucie Saclova, Andrea Nemcova, Tobias Goldschmidt, Martin Kralik,
  Daniela Chlibkova, Lukas Smital, Radovan Smisek and Jaromir Hubalek.
  [BUT CGM v1.0.0](https://doi.org/10.13026/hv8f-3w60), PhysioNet,
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
  We converted units using 18.0182, aligned meal windows, trained the
  models and estimated the interval multipliers.
- Heather Hall, Dalia Perelman, Alessandra Breschi, Patricia Limcaoco,
  Ryan Kellogg, Tracey McLaughlin and Michael Snyder.
  [Glucotypes reveal new patterns of glucose dysregulation](https://doi.org/10.1371/journal.pbio.2005143),
  PLOS Biology (2018), [S1 Data](https://doi.org/10.1371/journal.pbio.2005143.s010),
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
  We aligned CGM histories to the display clock and summarized errors.
- Contains information from Cho, Kim, Bent and Dunn,
  [BIG IDEAs Lab Glycemic Variability and Wearable Device Data v1.1.3](https://doi.org/10.13026/aw6y-fc44),
  PhysioNet, [ODC Attribution 1.0](https://opendatacommons.org/licenses/by/1-0/).
  We grouped foods, aligned sensor records and summarized errors.

For research and simulation only. The forecast cannot direct treatment,
establish blood or urine glucose, or validate a simulated organ state.
See the [paired blood and CGM study](MEAL_PAIR.md) for a separate test
of how the prediction target changes the conclusion.
