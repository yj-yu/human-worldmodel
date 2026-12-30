# Predicting two different measurements of the same meal

## Reason for the experiment

The [one-step comparison](MEAL_NEXT.md) found that the gain in tracking
an interstitial sensor disappeared or reversed when the same forecasts
were compared with capillary glucose. The actual fingerstick time was
uncertain in those recordings. Are the two targets interchangeable
when we train separately, and do any differences carry over to a
different laboratory with venous samples?

We have used the [Bath crossover](FRUIT_TRANSFER.md) for meal comparisons
and an [earlier timing check](MEAL_NEXT_CLOCK_PLAN.md). We have seen
sensor and plasma results from the [Loughborough breakfast](SENSOR_LEARNING.md)
at selected times using another model. There is **no pristine test set**
here. We record this retrospective protocol before computing the new
paired training samples, coefficients and outcomes. Save and hash the
Bath fit and held-out predictions in aggregate before scoring the new
Loughborough comparisons. Keep all outcomes, including negative ones.

## Question and decision

Forecast the change from each instrument's own fasting baseline 15 minutes
ahead. No blood measurement, including its baseline, enters the model.
The history is from CGM, a continuous glucose monitor. At each target
we have two regressions differing only in their training labels.

- The **primary** result is the difference in mean absolute error (MAE)
  against **venous plasma change** in Loughborough, Bath capillary-trained
  minus Bath CGM-trained model. A negative value favors training against
  capillary change for this evaluation. Capillary and venous plasma
  measures are different, including their sampling protocols.
- Also compare the two fits against CGM changes on the very same visits
  and estimate the first difference minus this second difference. If
  negative, the relative advantage of blood training is greater against
  the blood target. Report the same four cross-scores and paired changes
  in the participant-and-condition-held-out Bath experiment.
- Compare each matched fit with the corresponding unadjusted body curve,
  the latest CGM change, a half-trend extrapolation and an ablation using
  only the two CGM features. Include a time-specific training mean with
  no other inputs. The fitted model with the right target might still
  perform worse than a simple baseline. Never interpret these differences
  as the accuracy of internal organ states or a causal intervention.
- Always keep the original unmodified physiology and the two experimental
  predictions separate. Show both predictions as an explicit comparison.
  Only describe an advantage over the corresponding body curve as
  replicated if both paired 95% upper limits are below zero in Bath and
  Loughborough. Do not use these estimates for care, to overwrite the
  simulation or to choose a treatment or food. No adaptive selection.

## Common prediction clock and inputs

Use [the Bath study's seven conditions and reader](fruit_source.py).
Javier Gonzalez, [Mendeley Data v1](https://doi.org/10.17632/3m82byt9s3.1),
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), and
[Hutchins et al.](https://doi.org/10.1016/j.ajcnut.2025.02.024).
There are 15 people, seven visits each. Time zero is the fasting sample at
meal start. Require the published capillary means and CGM on the common
clock, using the same units as the earlier reader. Exclude the +15 target,
where no post-meal sensor history exists. Ignore capillary +75 and +105,
as in the previous comparison.

Target t is one of +30, +45, +60, +90 and +120 minutes. Issue at t−15.
These are five distinct 15-minute predictions. No missing time is
interpolated. Use changes in mg/dL and the following four inputs.

1. Latest CGM change C(t−15), measured from the premeal CGM baseline.
2. C(t−15) minus C(t−30), with C(0) defined as zero.
3. Simulated blood change at t since onset.
4. Simulated tissue change at t since onset.

Use the reference adult and the known meal schedule, frozen at
[6db65d93](https://github.com/yj-yu/human-worldmodel/tree/6db65d931a29dfd1bca8ab1cb1e0df0a255b7421/src/human_worldmodel/studio3d/assets).
Use the existing 9.7 minute tissue response and [Bath solver](fruit_sim.cjs).
Simulation at t is a projection from known food inputs. It has no measured
post-issue information. The synthetic body receives group-average rounded
meal durations. Actual individual eating speeds are unavailable. The
CGM-only ablation drops both simulated features and keeps the same clock.

## Fits and checks in Bath

At each target, divide each predictor by 20 and limit to [−4,4]. Fit two
linear regressions by minimizing the unweighted mean squared error on
changes divided by 20 plus 0.05 times squared slope norm. Do not penalize
the intercept or clip the target. Each person has the same number of
observations. Use the same rule with fewer features for the ablation.
The half-trend baseline adds half the last 15-minute CGM increment to
its current change, limiting the added increment to ±60 mg/dL.

For each participant and food, exclude **all** rows of that person and
**all** visits with that food from fitting, leaving 14 × 6 visits. Evaluate
the respective unseen pair. Repeat for all 105 cells. For descriptive
uncertainty on the paired prediction, take the larger of the two absolute
errors of the correctly labelled fits at a given time. At each target
take the empirical 90th percentile (first value reaching the requested
mass) across the 105 held-out cells as a common half-width in mg/dL.
Refit coefficients on all Bath data for transfer. Report matched coverage
of both measurements at once at the **same time**, averaged across targets
and people. The held-out residuals themselves set these widths, so their
apparent in-sample coverage is a calibration diagnostic only. No claim of
coverage for a person, a full curve or a new population.

## External breakfast

Zhuoxiu Jin, Alice Thackray, James King, Kevin Deighton, David Stensel
and Melanie Davies, [Loughborough v1](https://doi.org/10.17028/rd.lboro.23814873.v1),
[CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/).
For noncommercial research evaluation only. Follow
[Jin et al.](https://doi.org/10.1038/s41430-026-01727-0) and the
[established reader and units](SENSOR_PROTOCOL.md#independent-paired-outcomes).
Keep this dataset out of training, model downloads and browser payloads.

- The source clock sets zero at meal completion. Set onset to −15 min.
  Require a CGM median over at least two of −30, −25, −20 and a venous
  sample at −45 for scoring. Use exact CGM samples relative to onset at
  +15, +30, +45, +60, +75, +90, +105, +120 and paired plasma samples at
  the five target times relative to onset. Exclude incomplete meals from
  the primary comparison and report the flow. Require finite values in
  [20,600] mg/dL after the recorded unit conversion. A separate sensitivity
  analysis allows any complete issue and target pair within eligible
  visits. Report people and points. Average within person first.
- Model the fixed breakfast as in the previous study, 2121 kJ divided by
  4.184 with 76% carbohydrate, 10% fat, 14% protein at 4, 9 and 4 kcal/g.
  Set unavailable fibre to zero. Use a 15-minute consumption duration and
  the reference adult. The meal is outside the Bath dose range.
- Repeat the complete-meal analysis using completion as the prediction
  clock origin instead of −15. Keep both fasting baselines and the
  simulated breakfast fixed. Also compare these alignments within the
  same participants satisfying both sets of requirements. This changes
  sampled times and does not identify the true meal origin or device lag.
- As a separate check of the [simple Bath rule](MEAL_NEXT_CLOCK_PLAN.md),
  on the primary complete meals compare **absolute** 15-minute readings
  predicted by half-trend and persistence from the last two CGM levels.
  Here require an actual CGM reading at relative zero as well. Use no
  baseline subtraction. Report both targets and their paired difference.

## Reporting

Every participant has equal weight. Score absolute errors and signed
forecast minus measured change in mg/dL, averaging targets and visits for
each participant. Report MAE by target time and mean joint coverage. Report
paired method comparisons with two-sided percentile intervals from 10,000
participant resamples using NumPy default_rng seed 33051, holding fits and
food conditions fixed. Count improvements and ties. Give the range after
dropping one person for the main contrast and target interaction. Secondary
results are descriptive. Avoid extrapolating to other people, foods or
clocks.

Verify the dual-output fits with an independent numerical implementation.
Test the browser using synthetic traces and ensure no future measurement
enters an earlier issue. Distribute only model weights and aggregates.
Synthetic examples must remain clearly distinguished from measured group
means. Do not store local observations or personal identifiers.
