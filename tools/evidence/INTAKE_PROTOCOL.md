# Can a single-meal model forecast several logged intakes?

**Status.** Exploratory analysis plan for public data we have used before. Before choosing this plan we reviewed the literature, [earlier dose analysis](DOSE.md), [delayed input model](FOOD_TRANSFER.md) and [clock experiment](MEAL_CLOCK.md), and counted eligibility including the availability of glucose readings. We have not fitted or scored the model below. This document is a versioned project plan. It has no trial registration.

## Question

Take two hours of sensor glucose ending just before the bin of the first food entry. Fit dynamics using only one start in the following two hours, then use those dynamics to forecast glucose in people held out from fitting who had **more than one** logged start. Does honoring the start times help compared with declaring the very same grams at the first start? Once trained, the model accepts arbitrary positive durations and quantities and an arbitrary number of overlapping intakes. It has no food, recipe, activity or sequence IDs.

The log supplies retrospectively known inputs, including amounts that may only be known after eating. Feeding them as a schedule measures conditional prediction. We cannot observe what would have happened if the same people ate all the food at once. Grouping or moving entries is an input perturbation. Closely spaced entries may be snacks, drinks, courses or reporting artifacts.

## Sources and sampling fixed after the eligibility audit

- Use [Šaclová et al., BUT CGM 1.0.0](https://doi.org/10.13026/hv8f-3w60), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), 60 eligible recordings in 56 people. The primary estimate uses leave-one-person-out predictions in Brno. Omit **all sessions** of the recipient when fitting.
- After freezing coefficients, transfer the model fit on all Brno single starts to [Cho et al., BIG IDEAs Lab 1.1.3](https://doi.org/10.13026/aw6y-fc44), [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/), the 15 Duke files with named nutrient columns. No refitting on Duke for the transfer estimates.
- Keep the same verified files, units, timestamp parsing and recordings as [rollout_data.py](rollout_data.py) and [dose_data.py](dose_data.py). CGM is the median of readings between 40 and 400 mg/dL inclusive in left-closed 5 min bins. No interpolation. Keep raw **total** carbohydrate, fat and protein in grams with sub-bin start offsets. Do not clip nutrients. Records outside the sensor span are unavailable.
- Consider each occupied food bin as an origin at its **left** edge. Require one distinct start timestamp in it, complete nonnegative nutrients from that bin, at least 10 g carbohydrate there and a full two hours of grid on both sides. Require the last glucose bin and ≥18 of 24 prior bins, and ≥20 of 24 target bins. Exclude any missing or invalid dose in the two-hour target interval and any sum above 150 g carbohydrate, 60 g fat or 75 g protein over that interval. Require no logged food in the prior 24 bins. The prior no-log rule does not establish fasting.
- A **single** has no more occupied food bins up to but excluding +120 min. These provide 831 training starts and 172 external single starts. A **sequence** has at least one subsequent occupied bin in that interval. Expect 594 Brno sequences in 56 people and 61 Duke sequences in 11 people. Use every exact start time when there are multiple items. Assign 15 minutes per item, as an explicit convention. A portion after +120 does not enter predictions through +120. Do not use end times except in the duration substudy.

## One state transition for any schedule

Let the current state be the elapsed time, fasting-independent CGM history features and three linear cascades per nutrient, each with three states. Normalize carbohydrate, fat and protein by 50, 20 and 25 g. For each of the three scales τ = 20, 50, 105 min, set k = 2/τ. Start from zero intake memory. For normalized input rate u per minute, use the continuous extension of [the earlier filter family](FOOD_TRANSFER_PROTOCOL.md).

```text
dx0/dt = u − k x0
dx1/dt = k (x0 − x1)
dx2/dt = k (x1 − x2)
outflow = k x2
z = exp(2) x2 / 2
```

Integrate exactly over constant-rate subintervals, splitting at every start, end and output time. Add simultaneous inputs. Track delivered and released amounts. Each cascade must account for all input with no creation or destruction. The cascades are parallel response features. Their amounts must never be added across delay scales or labeled physiological compartments. A constant-rate action cut into adjacent equal-rate segments should give identical states. Future actions cannot change earlier outputs.

The premeal state has six terms. Use 1, (last glucose − 110)/25, (last − recent)/10, (recent − earlier)/25, sine and cosine of time of day at the origin. Recent is the mean of available values in the final 3 bins, earlier in the preceding 21 bins. Multiply these six terms by each of 1 − exp(−t/60) and (t/15) exp(1 − t/15). Append all nine z values. Predict (CGM − last)/25 with one linear readout of these 21 terms, sharing all weights over all times, without further intercept, clipping or target-dependent preprocessing. The model can increase or decrease glucose after its start. The delay scales specify basis functions, not measured absorption rates.

Fit coefficients by minimizing weighted mean squared error plus 0.005 times the sum of squared coefficients. Give equal weight to people, then single starts within a person, then observed target bins within a start. No tuning. At +5, +10, …, +120 min evaluate against the CGM bin ending at that time. These are nominal bin times.

## Comparisons

The **primary** contrast is the difference in mean absolute glucose error (mg/dL) between correctly timed sequences and the same total dose delivered over 15 min starting at the first entry. Each forecast is issued at the same origin. Use equal weights as above for the test set. Negative favors the logged times. Give the number of people improved and a 95% percentile interval from 5,000 paired participant bootstrap refits (seed 52601). Hold out all copies of each test person from training in each Brno refit. In the transfer interval independently resample the training and evaluation people (seed 52602). Keep all eligible sessions, starts and bins for each copy. Intervals do not capture prior model exploration, study selection, diary accuracy or transport to other settings.

Secondary checks, without selection on results:

1. Show timed, merged, first-only, no food, persistence, and a control that spreads the total uniformly from the first start to 15 min after the last start. Also replace each 15 min interval by a point at its midpoint, retaining the nominal mean time and amount per item. Compare these forecasts over the same 24 steps. Present paired timing differences over each 30 min quarter, and absolute differences between predicted paths. Because all starts are summed, removing later inputs must leave the path exactly unchanged up to the next start.
2. Report timed minus merged when a later bin supplies ≥10 g carbohydrate before +60 min and when the second start is at least 60 min after the origin. Give counts, flag groups of fewer than 10 people, and avoid treating the subsets as replications.
3. Show single-start MAE on both sites against persistence and the no-food forecast. Report the range of training starts and doses. Do not claim support for a box of snacks.
4. Duke **duration** check. Among otherwise eligible single starts, first with the prior no-log rule and again without it, require every item in the bin to have the same valid same-day end offset in [5,60] min. For clock-only ends use that same date. Discard negative offsets, absent or conflicting ends. Expect only 65 entries in seven people and 90 in eight respectively. Keep the externally frozen weights. Compare reported duration vs fixed 15 min and vs a point at the reported midpoint. Report aggregate descriptive differences only. Duration is retrospectively supplied and does not reveal the rate of consumption within a meal. Brno has no end field.

## Checks and interpretation

Independently recompute the response by convolution, confirm the fitted weights with a second solver, test pre-action invariance, splitting, overlap, arbitrary partial intervals and sensor leakage. Compare exported browser code with Python trajectories on synthetic schedules and locally replay the scored forecasts without exporting personal data. Only aggregate summaries and the final Brno weights may be published.

[Small oral glucose study](https://doi.org/10.2337/diacare.6.5.441), [mixed versus ordered eating](https://doi.org/10.3390/nu12092767), [vegetables-first crossover](https://doi.org/10.3390/nu15051174) and [liquid meal study](https://doi.org/10.14740/jocmr2686w) motivate separating amount, order and timing. These interventions differ in participants, meal types, outcomes and time windows. None supplies the target labels for this test. A randomized comparison of the same food, dose and order with verified intake timestamps and paired raw sensor readings would be needed to investigate changing eating speed in individuals.
