# Can a model learn when to trust a glucose trend?

## Forecast and comparison to keep fixed

Given a day of earlier sensor readings and the most recent 75 minutes,
predict a **single stored CGM reading 15 minutes ahead** and an interval
for it. Test whether an estimate trained at two sites transfers to two
other sites when all four have the same amount of nominal input history.
Use a neural residual around an adaptive linear forecast. Estimate an
error radius separately so that it can depend on recent changes.

* **Primary** comparison is neural minus adaptive linear MAE, with equal
  weight for people. Compare at HUPA-UCM and Stanford separately. Require
  a negative upper endpoint of a paired 95% bootstrap interval at **each**
  site. Also require the same result against holding the newest reading
  and carrying half of the most recent change forward before recommending
  a common point forecast in Studio. Retain the conventional display
  otherwise. No minimum clinical effect size is implied.
* **Secondary** test of the error radius. Compare the same neural point
  forecast with two radii, one varying with the recent state and one
  proportional to variation on the earlier day. Require a lower mean
  interval score (upper endpoint below zero) and at least 88% average
  coverage separately at both sites before recommending the new band.
  Check the coverage during rapid change even if overall coverage passes.
  Interpret intervals as empirical, conditional on the chosen fits.
* This is an engineering study using previously published data. The
  output of a device may already include filtering and delays. A stored
  timestamp does not establish when a value was visible. Do not infer a
  change in blood, tissue or urine glucose, the effect of a meal, an
  exercise benefit, treatment or safety.

### Sequence and reuse

Commit this plan before constructing the new training examples or
computing any model scores. Next commit the code and fitted parameters,
including calibration, before evaluating either external site. Keep every
comparison regardless of its sign. No external errors can select
coefficients, seeds, models, thresholds or exclusions. These are
retrospective tests with a versioned plan, without formal registration.

We have previously used [Brno, Shanghai](MEAL_NEXT.md) and
[Stanford S1](CGM_RESOLUTION.md) for other glucose comparisons. Their
results motivated the question. [HUPA-UCM](HUPA_PROTOCOL.md) was used
for watch and activity studies. Its glucose files have been parsed during
previous work. For the present experiment, before locking this plan we
checked only the HUPA sensor headers, file digests, timing density and
duplication. Of 25 folders, 23 have historical sensor timestamps. There
are 248,311 rows with a history field, 166,868 unique times within people
and 81,443 repeats. Most adjacent timestamps are 15 min apart. The two
external sites are held out of all new parameter estimation. There is
no claim that they have never been studied.

## Sources

Only time, grouping keys and sensor glucose enter the forecast study.
No meal, medication, hormone, heart-rate or participant profile is an
input. Use the public releases below under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
Keep individual records outside the repository. Publish only code,
model weights and aggregate statistics.

* Training and calibration. Šaclová et al.,
  [BUT CGM v1.0.0](https://doi.org/10.13026/hv8f-3w60)
  ([manifest and reader](sensor_sources.py)). Use all available
  `_CGM.csv` logs from the manifest, recording separately, participant
  from the first three characters. Convert mmol/L using 18.0182.
  Jinhao Zhu, [Shanghai v3](https://doi.org/10.6084/m9.figshare.20444397.v3),
  T2DM only. Keep each recording separate, exclude sheets without units.
  Use the [pinned archive and grouping](sensor_gap_source.py).
* Transfer. Hidalgo et al.,
  [HUPA-UCM v1](https://doi.org/10.17632/3hbcscwz44.1).
  Use the historical mg/dL field of type 0 in all 27 original
  `_free_style_sensor_` CSVs under `Raw_Data`. Pool within the source
  folder only. Use no scan values or interpolated tables.
  Digest over sorted paths as in [the previous release check](rollout_hupa.py),
  restricted to the glucose files,
  `ed3ebc5ba84dab692120cb1851f41d7993fcb38a2b979df51edbded26daa7762`.
  Hall et al., [Stanford S1](https://doi.org/10.1371/journal.pbio.2005143.s010).
  Same [display clock and file](cgm_resolution_transfer.py).
* Brno and Stanford ordinarily record at about five minutes.
  HUPA-UCM and Shanghai have quarter-hour histories. Study population,
  calibration, devices and clock conventions change together. Site
  differences cannot identify the causal effect of changing frequency.

## Clock and availability

1. Use source time, with no interpolation or imputation. Within each
   recording, remove invalid time and values outside [20,600] mg/dL.
   Combine repeat values at one timestamp by median. Never average
   across people. Consider each remaining recorded time `t` as an issue,
   including overlapping windows. These are all-day forecasts.
2. For q from 1 to 100 take the closest available value within 7 min of
   `t − 15q`. Prefer the earlier value on ties. No two bins can reuse a
   reading. The oldest 95 slots are the earlier history (nominally
   −1500 to −90). Require 76 present and 32 fully observed, contiguous
   four-slot windows. Do not bridge missing slots in a calculation.
3. The remaining six readings, from −75 to 0 inclusive, must all exist
   with adjacent gaps in [13,17] minutes. Use the stored reading at t
   as the current value. Late or missing future readings cannot change
   eligibility for issuing. For scoring, require a stored target within
   1 minute of t+15. Ties again prefer earlier. Report the flow from
   timestamps to issues and targets, without requiring a minimum count
   per person in the main analysis.
4. Report sensitivities at exactly 15 minutes between t and the label,
   without repeated timestamps contributing to any input or label, and
   using the first 14 days per recording for the external cohorts.
   These overlap the main analysis. Their estimates are descriptive.

## Prespecified estimators

All increments below are in mg/dL. A forecast adds an increment, limited
to ±60, to the latest observed level g. Do not clip the target for scoring.

* **Hold** adds zero. **Trend** adds half of the most recent quarter-hour
  change. **Previous** reruns the three slopes from
  [the earlier Brno fit](MEAL_NEXT.md) on the new earlier history.
  This reference was already trained on some Brno participants.
* **Adaptive**, the main comparator, fits three coefficients on earlier
  four-slot windows. Follow the [old normalization](meal_next_model.py)
  and replace the prior by [0.5,0,0]. Regress the next increment divided
  by 20 on the two most recent increments divided by 20 and the current
  level minus history median divided by 40. Clip each of these variables
  to [−3,3]. Minimize mean squared error plus 0.10 times squared distance
  to the prior. Compute the forecast on the latest triple.
* **Neural** starts from the adaptive forecast and adds a learned
  residual. Its inputs are the five most recent increments (newest first)
  divided by 20, (g − history median)/40, (g − 120)/80, the three adaptive
  coefficients, the adaptive increment divided by 20 and log(s/7).
  Clip each input to [−3,3]. Here s is the hypotenuse of 5 and the median
  absolute difference of adjacent observed earlier slots. Use two tanh
  layers of 24 and 12 units with a scalar linear output. Add this output
  to the adaptive increment in units of 20 before final clipping. Fit on
  unbounded increments divided by 20 with smooth L1 loss (beta 0.1).
* **Linear** is an ablation replacing both hidden layers by a single
  unpenalized intercept and linear slopes on the same 12 inputs, fitting
  the same residual with the same loss. Also report neural performance
  on unchanged issues with inputs for adaptive coefficients, adaptive
  increment and s recomputed with half-trend coefficients and s=7,
  including the change in the starting point. Keep all other features,
  including the earlier median. This is an input perturbation.
* **Width** uses a second 24/12 tanh network with the same inputs. Target
  the 90th percentile of absolute error of the fitted neural ensemble
  in units of 20. Use softplus output plus 0.025, pinball loss at 0.9,
  and keep the point fit fixed. Fit on the original training people.
  Account for optimism with a separate calibration sample below.
  Also score s-based bands for each comparator.

In each training cohort, sort people with eligible targets by source key.
Reserve positions 0, 5, 10, … (zero based) for interval calibration
exclusively. Never divide one person across partitions. Give each site
half the weight, then equal weight to each person within that site,
then equal weight to each of their issues. Fit all networks with PyTorch
on CPU in float32, deterministic seed pair 6101 and 6102, default linear
initialization and AdamW (lr 0.003, weight decay 0.01), 28 epochs.
Shuffle with a seeded generator, batch size 1024. Scale each loss by
the global example weight times the training count before taking the
batch mean. Average the two predictions before clipping. Average the
two positive width estimates in their output units. No early stopping,
hyperparameter selection, tuning or updating weights on transfer sites.

For each point and radius pair, scale the radius by the smallest factor
covering 90% of absolute errors by weight on calibration participants.
Use the same site and participant weighting. Apply this factor unchanged
to external data. Version the exact weights used in the browser.

## Reporting

Average each error within person and then equally over people. Report MAE,
signed bias (prediction minus reading), pointwise interval coverage,
mean full width and interval score. The score is width plus 20 times the
distance outside the interval. Report paired differences, fraction of
people with lower error, delete-one range and percentile intervals using
10,000 bootstrap samples of people with replacement, seed 61107.
Condition on the fitted parameters. No independence assumption for
overlapping issues from the same person. These intervals omit variability
in selection, training and the choice of studies.

Check coverage and error for absolute change in the latest quarter hour
of at most 5, more than 5 but below 15, and at least 15 mg/dL. These use
information available by t. For a separate diagnostic, stratify by the
same thresholds in the future interval. Never use the future group when
forecasting. Require at least ten targets per person and five people
per group for these stratified summaries. Treat conditional results as
descriptive. Neither interval system guarantees coverage for a new person,
all points along a trajectory or a different instrument.
