# Can a light cycling stage predict breathing at higher power?

## Scope and sequence

A simulated cyclist can reach the same minute ventilation with many
different combinations of breathing frequency and tidal volume. We
want to find out how much one measured, lighter effort helps predict
**minute ventilation** at higher work rates. We will also check whether
the benefit comes from pairing the correct person, how well the two
components transfer and what happens to oxygen uptake.

This is a retrospective plan in the repository. We have seen the
Brno schema, ranges, work schedules and timing, external workbook
headers and work rates, published summaries and
[earlier cycling comparisons](https://github.com/yj-yu/human-worldmodel/blob/bdaddd89f4acc21746f460fad9c9392ecf2435ab/tools/evidence/README.md#submaximal-cycling-and-circulatory-response).
The old comparisons included errors for oxygen uptake and respiratory
frequency. No new fit or performance comparison preceded this plan.
No external registration. The previous sensor study used other records
from the same Brno release.

1. Push this plan before fitting. Keep the full-body simulator as is.
2. Freeze the Brno coefficients, internal comparisons, evaluation code
   and transfer rules on main before computing any new external scores.
   Fit no slopes or settings on Knoxville or Toronto.
3. Test in Knoxville first, then in Toronto. Release counts, model
   parameters, aggregate errors, intervals, exclusions and source checks
   only. Keep negative results. Recompute the key estimates independently.
4. These are retrospective comparisons of observed exercise stages.
   Do not infer individual fitness, gas exchange at arbitrary times,
   an effect of eating or a safe workload. A new readout can be compared
   with the current simulator alongside the moving anatomy. No change to
   health decisions, energy, organ function or the rest of the world.

## Measurements

All three studies use [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
Keep input files outside the checkout. Do not publish names, dates,
device traces, individual results or local calibration values.

* **Development.** Šaclová et al.,
  [BUT CGM 1.0.0](https://doi.org/10.13026/hv8f-3w60), PhysioNet.
  Use the exercise data and metadata, with age and mass as the only
  personal predictors. Check the existing SHA256SUMS digest. Use the
  first record ending in 001 only, because 2 people have copies of
  the same exercise test. There are 54 unique tests among 60 people.
  Both treadmill and bike tests are possible. The individual files
  we read do not explicitly name the modality. Select the common
  **75 W warm-up, then 100 W with 30 W steps** power pattern. Do not
  label these as independently verified bicycle sessions.
* **Primary transfer.** Crouter et al.,
  [S1 workbook](https://doi.org/10.1371/journal.pone.0226290).
  Use the existing Knoxville hash, sheet and person keys. For each
  rider with a 50 W measurement, evaluate 100, 150 and 200 W as
  available. Keep the 250 W stages outside this test. For primary
  ventilation use Douglas bag VE (BTPS). Use bag VO₂ and K5
  breath-by-breath frequency and tidal volume. Repeat all outcomes
  using only K5 breath-by-breath and only K5 mixing chamber, including
  the corresponding 50 W anchor. These systems used separate
  collections at each load, so differences can include time effects.
* **Replication.** Bentley et al.,
  [supporting workbook](https://doi.org/10.1113/EP092256).
  Use the 20 Toronto upright pairs. Use the seated baseline plus
  the DUR50W and DUR100W changes for minute ventilation, breathing
  frequency, tidal volume and oxygen uptake. Take the upright
  50 W stage as the anchor and 100 W as target. Never use heart
  rate from this workbook. Its baseline labels differed from the
  paper in the earlier audit. Intervening postures and definitions
  of baseline can affect these results. Inspect the measurement
  identity and published summaries before interpreting the estimates.

In Brno require a strictly increasing time axis, a contiguous
75 W WarmUp phase ending within 10 s of 300 s, and the 100, 130,
160 and 190 W Test plateaus in that order while available. Drop a
brief load glitch at the very start of Test by starting at the first
100 W reading within 20 s of warm-up end. A load printed for the
first few seconds can be the final stage load. Reject a schedule
with different warm-up power, an out-of-order step before 190 W or
an invalid initial transition. For each nominal two-minute stage
require at least 105 s from first to last breath, excluding
unfinished stages. Use the final 45 s of each completed plateau and
of the warm-up, left-open, right-closed, with at least eight rows
and no gap over 10 s, including the left edge. Average V̇E (L/min),
frequency (breaths/min), tidal volume (L) and V̇O₂ (L/min) across
recorded rows. Do not use future summary values, fill missing data
or weight people by number of breaths. Retain at least one scoreable
stage and the anchor. Also recompute the internal comparison on the
last 30 s with at least five rows and the same gap rule.

Check all four outcomes together for finite positive values at both
loads. Keep an audit of any missing pair. To check unit conventions,
report mean absolute discrepancy between measured tidal volume and
the ratio V̇E / frequency where measured on one system. Means of
products and products of means need not agree.

## Forecasts fixed before scoring

For each of V̇E, respiratory frequency and V̇O₂, train a shared model
on all available Brno stages including the warm-up. Set
`x = (watts − 100)/100`, `z = (kg − 70)/20`, `a = (years − 35)/20`.
Use `[1, x, x², z, a, xz, xa]`. Minimize mean squared error plus
0.01 times the sum of squared non-intercept coefficients. Weight
people equally and stages within each person equally.

* **Shared** predicts f at the target load without measurements.
* **Personal** adds `α × (earlier reading − f at the anchor load)`
  to the shared forecast. Each outcome has its own α. Estimate it
  from out-of-person residuals within the training set. Divide the
  weighted mean product of anchor and target residuals by the mean
  squared anchor residual, clipping to [0,1]. Use zero for zero
  denominator. Use equal weight per person and then per higher
  stage. The model never sees measurements from the higher stage
  during prediction.
* **Full correction** uses α = 1. **Hold** keeps the anchor reading.
* **World** uses the frozen
  [production model](https://github.com/yj-yu/human-worldmodel/blob/bdaddd89f4acc21746f460fad9c9392ecf2435ab/src/human_worldmodel/studio3d/assets/hwm_dynamics.js)
  at the end of an isolated ergometer effort. Use each person's age
  and mass, default other parameters, no cadence override, five
  minutes in Toronto and six elsewhere. Compare the model with
  and without adding the entire measured residual at the anchor
  at the same duration. The isolated stages do not model the
  preceding protocol or recovery.
* For all arms report predicted tidal volume as V̇E / frequency, with
  V̇E and frequency from the same prediction. Label the Knoxville
  mixed-system comparison explicitly. Report nonpositive predictions
  if any and withhold the derived ratio for them. Do not clip fitted
  outcomes for scoring.
* **Other-person control.** For the same recipient and prediction,
  substitute each other eligible person's anchor residual calculated
  relative to the donor's own shared fit. Compare against the mean of
  absolute errors across those donors. This distinguishes a common
  shift between sites from information specific to the individual.
  All donors for the external contrast come from the same site and
  instrument. This diagnostic uses no higher-load donor result in
  a prediction. It does not establish a mechanism.

For internal assessment, hold out each person completely, refitting
the shared model and estimating α by inner leave-one-person-out fits
among the others. For the donor diagnostic use the same outer model
for both anchor residuals. Refit using all eligible Brno people once
for transfer. No parameter search or external model selection.

## Assessment and interpretation

The primary comparison is **personal minus shared mean absolute
error of V̇E in Knoxville**, with Toronto as a separate replication.
Average within each person across eligible higher work rates and
then over people. Report absolute error, signed bias (forecast minus
measurement), the paired difference, a fixed-fit percentile interval
from 10,000 participant bootstrap draws (seed 74319), number improved
and range on dropping each participant. Internal fits overlap.
Resampling recipient losses conditions on the donor pool as well
as the fitted model. Report the donor contrast as descriptive.

Also report the 100 W comparison on its own, the other endpoints,
the effects of instrument choice, personal versus hold and both
production baselines. Require an upper 95% interval limit below zero
against **both shared and hold at both sites** to describe a replicated
gain for the anchored fit on that measurement. Check the sign against
other-person residuals separately. Do not equate one successful output
with improvement in breathing pattern, clinical validity, performance
at rest or accuracy of the whole simulator.
