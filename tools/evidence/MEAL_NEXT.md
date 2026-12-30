# Forecasting the next recorded CGM value with one day of local adaptation

[Interactive study](../../docs/research/meal-next.html) ·
[Try the replay](https://yj-yu.github.io/human-worldmodel/?lang=en#world/calibration/meals/next) ·
[Korean guide](../../docs/143-meal-next.md)

We asked whether a participant's prior day helps predict the next
15-minute continuous glucose monitor (CGM) value. The answer depends on
the comparator and the measurement being forecast. On an external meal
sample, a local fit improved on fixed population coefficients. The primary
comparison with persistence was inconclusive. In a separate dataset,
a gain against CGM did not translate into a gain against same-row capillary
measurements.

## Order of analysis

1. [The retrospective plan at 2424da9c](https://github.com/yj-yu/human-worldmodel/blob/2424da9c205a07b0428746a7dbb2531d55e9b162/tools/evidence/MEAL_NEXT_PLAN.md)
   specified the new clocks, scoring rule, controls and default decision.
   We had studied these public sources in previous experiments.
2. [The Brno freeze at edf73778](https://github.com/yj-yu/human-worldmodel/tree/edf73778e45f2060f881cbb6cc327fc8abec429f/tools/evidence)
   contains the fit, calibration, participant splits and development scores
   before applying this procedure in Duke or Shanghai.
3. [The transfer results and timing plan at 28a0a571](https://github.com/yj-yu/human-worldmodel/blob/28a0a571cfe741a3963adc6f0b05ef208aaa3c81/tools/evidence/MEAL_NEXT_CLOCK_PLAN.md)
   precede the additional timing checks, alternate computation and Bath
   analysis. They are post hoc relative to the initial cross-device finding.

These version checkpoints provide an audit trail. No prospective
registration, clinical validation or peer review is implied.

## Source attribution and terms

- Lucie Saclova, Andrea Nemcova, Tobias Goldschmidt, Martin Kralik,
  Daniela Chlibkova, Lukas Smital, Radovan Smisek and Jaromir Hubalek.
  [BUT CGM v1.0.0](https://doi.org/10.13026/hv8f-3w60), PhysioNet,
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We converted
  units using 18.0182, aligned meal windows, summarized earlier CGM, fit
  coefficients and calibrated marginal intervals.
- Contains information from Cho, Kim, Bent and Dunn,
  [BIG IDEAs Lab Glycemic Variability and Wearable Device Data v1.1.3](https://doi.org/10.13026/aw6y-fc44),
  PhysioNet, [ODC Attribution 1.0](https://opendatacommons.org/licenses/by/1-0/).
  We combined simultaneous food entries, selected complete meals and
  aggregated prediction errors. No Duke outcomes were used for fitting.
- Jinhao Zhu, [ShanghaiT1DM and ShanghaiT2DM v3](https://doi.org/10.6084/m9.figshare.20444397.v3),
  Figshare, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
  We extracted timestamp, CGM and capillary glucose from individual
  recordings with units, aligned targets and aggregated errors. The
  [data paper](https://doi.org/10.1038/s41597-023-01940-7) describes the
  15-minute FreeStyle Libre H clock. No protocols, diagnoses or medication
  columns enter the model.
- Javier Gonzalez, [Mendeley Data v1](https://doi.org/10.17632/3m82byt9s3.1),
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Using
  [Hutchins et al.](https://doi.org/10.1016/j.ajcnut.2025.02.024) and
  [the earlier paired reader](FRUIT_TRANSFER.md), we selected common
  post-dose times, converted units and computed paired comparisons.

## Meal clocks

| Site | Logged onsets | First-hour prefix | Prior day | Complete grid | People | Predictions |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Brno | 4,218 | 642 | 597 | 578 | 58 | 2,312 |
| Duke | 692 | 150 | 131 | 131 | 14 | 524 |

Start with [isolated meals and first-hour inputs](MEAL_DAY.md#prediction-clock).
Selection depends on meal composition, nearby meals and monitoring through
follow-up. Absolute sensor values are restricted to 20–600 mg/dL.
Combine duplicates by median. Use the median of at least two distinct
observations in [−15,0) minutes as baseline. Keep the common prefix,
including +15, but this new model starts with +30, +45 and +60.

At each 15-minute checkpoint from +30 through +120 take the latest
available reading in (t−5,t]. Nineteen eligible Brno meals lacked the
complete grid. At +60, +75, +90 and +105 make **one** prediction
for the next checkpoint from the last three readings. A new reading
scores the previous prediction before it becomes a predictor. Actual
sample times may shift by up to five minutes within a window. We do not
know when the hardware would have made each saved value available.

The [fixed trajectory](MEAL_PATH.md) predicts four targets at once with
nearest-time labels. Its MAE and joint interval coverage cannot be compared
directly with this one-step task. Subtracting an identical premeal reference
from the forecast and target leaves absolute error unchanged.

## Learning, prediction and intervals

In [−1440,−15) minutes compute 95 quarter-hour medians with at least 76
present. Let m be their median. Use all overlapping four-bin sequences
with **no gaps**, requiring at least 32. For each triple (a,b,c), target
d and coefficient vector w apply componentwise clipping to [−3,3].

```text
x = clip([(c−b)/20, (b−a)/20, (c−m)/40])
y = clip((d−c)/20)
forecast = c + 20 × clip(x · w)
```

1. For population training on Brno meal checkpoints, minimize
   participant-weighted mean squared error on y plus 0.05 times the
   squared norm of w. Clip training increments before fitting. Leave the
   observed d intact for evaluation.
2. For each eligible prior day, fit the same equation once on its
   consecutive windows, with equal weight per window and penalty
   `0.10 × ‖w − w_population‖²`. Freeze all three local coefficients for
   that meal. None of its outcomes are adaptation labels. Hold simply
   returns c and half-trend adds half of c−b capped at ±60 mg/dL.
3. Rotate six participant groups through training (four groups),
   calibration (one) and testing (one). For each method divide absolute
   error by `hypot(5, median absolute adjacent prior-bin change)`, excluding
   pairs containing a missing bin. Take the participant-weighted 90th
   percentile on calibration people. Multiply by that day's scale for a
   symmetric half-width. Use pooled out-of-fold errors for transfer factors
   and refit population coefficients using all Brno participants.

All errors below are in mg/dL. We average four absolute errors per meal,
then meals per participant, then participants equally. The same weighting
applies to signed error (prediction minus observation), hit rates, widths
and interval scores. The score adds 20 times the miss distance to interval
width. Direction uses a descriptive flat zone of ±5 mg/dL. See the machine
readable summaries for all metrics and checkpoint-specific values.
Intervals on paired contrasts are percentile ranges from 10,000 participant
bootstrap draws, seed 80719, conditional on the fits. Coverage of one-step
prediction intervals is a different quantity.

## Transfer results and decision

| Method | Brno MAE | Duke MAE | Duke bias | Duke coverage | Mean width | Direction error |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Local adaptation | 8.94 | 8.05 | −1.98 | 88.9% | 33.81 | 38.0% |
| Hold | 10.12 | 9.20 | +1.98 | 87.2% | 38.25 | 54.6% |
| Population | 9.02 | 10.31 | −3.71 | 83.4% | 34.62 | 53.4% |
| Half-trend | 11.65 | 8.83 | +2.38 | 90.9% | 43.98 | 45.9% |

| Local MAE minus comparator | Brno [95% interval] | Duke [95% interval] | Lower MAE in Duke |
| --- | --- | --- | ---: |
| Hold (primary) | −1.18 [−1.52, −0.83] | −1.15 [−2.33, +0.26] | 12/14 |
| Population | −0.09 [−0.24, +0.07] | −2.26 [−4.47, −0.87] | 11/14 |
| Half-trend | −2.71 [−3.09, −2.33] | −0.78 [−1.69, +0.34] | 12/14 |
| Other participants' coefficients | — | −0.47 [−1.46, +0.17] | 10/14 |
| Recursive, no new readings | −2.39 [−3.04, −1.80] | −9.28 [−14.62, −5.62] | 14/14 |

- **Default**. The upper limit against persistence was positive. Population
  coefficients did not beat hold in Duke. Under the recorded rule the
  browser starts with hold and offers local adaptation alongside it.
  The local-versus-hold point estimate ranged from −1.60 to −0.95 when
  omitting one Duke participant at a time. That range measures influence,
  not uncertainty from repeated sampling.
- **Specificity**. Substitute an equal average of the other participants'
  mean local coefficients, retaining the recipient's median and recent
  readings. This diagnostic scored 8.52. Records used by this control can
  occur later and it is unavailable in the application. The results leave
  open how much of the adaptation gain reflects a shared sensor or site
  shift, as opposed to a participant-specific signal.
- **Timing**. Without readings after +60 we recursively fed predictions
  back to the local model (Duke MAE 17.33). That changes the horizon to
  as much as 60 minutes. On the original 15-minute task, shifting all
  three input windows five minutes earlier increased local MAE by 2.17
  [1.54, 2.85] in 131 Duke meals and 1.25 [0.96, 1.53] in 566 Brno meals.
  The targets stayed fixed. This is a timing stress test.

## All-day device stress test

We also used exact 15-minute samples in separate Shanghai recordings,
without meal alignment. For an issue at time t, use prior bins relative
to a nominal start at t−60. The 95 earlier readings run from t−1500
through t−90 inclusive. Require CGM at t−30, t−15, t and t+15. Only the
first three enter forecasting. Evaluate overlapping windows, average
within participant across recordings, and then give each person equal
weight. Two recordings without units were excluded. Meter availability
only restricts scoring. No visits are linked across gaps.

| Group | Participants | Forecasts | Hold | Population | Local | Half-trend | Local − hold |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Shanghai T1DM | 12 | 14,383 | 7.66 | 13.52 | 5.55 | 5.44 | −2.11 [−2.55, −1.68] |
| Shanghai T2DM | 98 | 100,833 | 6.42 | 9.02 | 4.85 | 4.86 | −1.57 [−1.74, −1.41] |

The simple half-trend rule performed about as well as local adaptation in
these recordings. Differences in device processing and sampling could
affect transfer substantially.

### Change the target, hold the predictions fixed

The table gives local minus hold MAE using **the same forecast and time
subset** for both columns. The last column subtracts the CGM contrast from
the capillary contrast within person before resampling. It answers a
different question from testing either device alone.

| Group | People | Checks | CGM | Capillary meter | Meter contrast − CGM contrast |
| --- | ---: | ---: | --- | --- | --- |
| Shanghai T1DM | 10 | 661 | −2.01 [−2.53, −1.49] | +1.15 [+0.73, +1.54] | +3.16 [+2.26, +4.04] |
| Shanghai T2DM | 84 | 2,836 | −1.79 [−2.17, −1.42] | +0.02 [−0.58, +0.53] | +1.81 [+1.21, +2.42] |

In the smaller group all ten people had lower CGM MAE and higher meter
MAE. Removing one participant at a time gave a positive final contrast in
both groups. The CGM clock is recorded, but the exact capillary time is
unknown. Meter checks may be selective. Neither instrument establishes
the latent glucose concentration here.

### Additional checks after transfer

We independently extracted absolute target times, used a batched SVD
solution for adaptation, and checked both Shanghai groups' counts and
aggregate comparisons against the original analysis. For clock sensitivity
we only kept meter rows at s with forecasts targeting s−15, s and s+15.
The CGM comparison uses each forecast's own target while the capillary
comparison always uses the meter at s.

| Group | Common meter rows | Local − hold against meter at −15 | At 0 | At +15 |
| --- | ---: | ---: | ---: | ---: |
| T1DM | 659 | +0.08 | +1.16 | +1.93 |
| T2DM | 2,829 | −0.81 | +0.01 | +1.03 |

The +15 prediction already has access to the CGM at s. These offsets
illustrate timing sensitivity. They do not identify an optimal delay or
provide a prospective blood glucose validation.

The Bath crossover lacks the full day needed for adaptation. We applied
the pre-existing half-trend and hold rules to 15 people × seven visits ×
five times (+30, +45, +60, +90, +120). Half-trend minus hold was +0.13
[−1.28, +1.10] against CGM and +2.66 [+1.79, +3.56] against the capillary
mean. The difference of contrasts was +2.53 [+1.67, +3.45]. This is a
separate check of dependence on the target instrument with a simpler
rule. We did not pool populations or adjust for multiple secondary tests.

## Implementation and reproduction

The simulation, glucose sensor and blood glucose are separate outputs.
This tool predicts CGM only. No measurement or forecast updates organ,
insulin, blood or urine state. Demographic and medical decisions cannot
be inferred. Changing a meal or activity in the synthetic scene changes
the simulated inputs, with no validation of that counterfactual in this
study. Treatment, dosing or diet decisions are outside its scope.

The browser solves three simultaneous equations from a supplied timeline
or a clearly labelled synthetic day. Gaps block incomplete windows.
Changing an uploaded summary by hand detaches the file. Without an
ordered day the UI omits adaptation and the scale-dependent intervals.
The downloadable population fit contains no local coefficients. Forecast
CSV values can disclose observed changes through the hold rule. Treat
them as private. The replay keeps no enrollment, device identifier or
personal adaptation on the server or in browser storage.

Use Python 3.12 with NumPy 2.5.5, openpyxl 3.1.5, xlrd 2.0.2,
defusedxml 0.7.1, pytest and Node 24. Read the source terms first.
From the repository root, keep all downloads outside this checkout.

```sh
work="$(mktemp -d)"
export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1
python tools/evidence/meal_next_fit.py "$work/brno" --download --check
python tools/evidence/meal_next_transfer.py "$work/duke" "$work/shanghai" --download --check
python tools/evidence/meal_next_clock.py "$work/brno" "$work/duke" "$work/shanghai" "$work/bath" --download --check
python tools/evidence/meal_next_assets.py --check
python tools/evidence/meal_next_paper.py --check
python -m pytest -q tests/test_meal_next.py
```

[Fit](meal_next_fit.json) · [Out-of-fold development](meal_next_internal.json) ·
[External tests](meal_next_transfer.json) · [Clock analysis](meal_next_clock.json)

SHA-256 for the frozen population fit is
`93013dec4558fbca7704b55c1f871a5e825f5235324d0323e6b79c0d1549fc22`.
The transfer and supplementary programs check the preceding outputs.
We repeated all three stages and verified the saved JSON byte for byte.
The synthetic tests check an alternative augmented least-squares solve,
the browser calculations on 32 synthetic traces, future data access,
timing gaps, missing meters, participant weighting, the default decision
and report generation. No participant histories or person-level
coefficients are distributed.
