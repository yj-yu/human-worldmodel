# Can a second glucose load tell serial stages apart?

[Whole-body uptake probe](../../docs/65-absorption.md) · [Earlier drink analysis](README.md#liquid-carbohydrate-protocol) · [Earlier transit study](TRANSIT.md)

## Scope and prior exposure

Time-stamped plan for an exploratory reanalysis, written before implementing or scoring these fits. **We already know outcomes** for the three loads from the earlier drink comparison. We also saw the external gastric half-time below. Neither dataset provides a prospective validation. No intervention is recommended. All inputs represent historical research conditions or mathematical tests.

A successful world model should distinguish predictions of future measurements from inferences about how a body works. We test one specific ambiguity in a liquid-only model. Even complete, noiseless downstream trajectories need not identify which rate belongs to which organ. If we introduce an upstream capacity, is the resulting asymmetry useful in real held-out forecasts?

## Model and checkable assumptions

Use the scenario equations in `hwm_dynamics.js` at `b0fd1e9`, without activity, explicit renal coupling or mixed foods. Reuse the glucose and insulin dynamics unchanged. Allow the two existing drink rates to vary in a separate research calculation. The usual body trajectory and whole-intestine slider keep their own defaults. Given feed `u` in g/min, zero initial gastric mass `L`, intestinal mass `I`, rate constants `a,b` per minute and capacity `c` in g/min,

```text
E = min(a L, c)
dL/dt = u − E
dI/dt = E − b I
R = 0.80 b I
```

`R` drives the same concentration response in both orders. Without binding capacity its transfer function is `0.80 a b / ((s+a)(s+b))`. Exchanging the rates leaves the entire forcing unchanged, even under variable feeding. With identical initial downstream states this also fixes glucose and insulin. The gastric and intestinal partitions can differ. This symmetry is specific to the equations, the observation map and an inactive limit. It does not establish non-identifiability of every oral glucose model.

**Fixed order pair.** F uses a faster first stage `(a,b) = q × (0.078,0.060)`. S exchanges those two rates. Keep the reference ratio as a constraint. Fit one shared time scale on the grid `q = 0.30, 0.31, …, 1.25`. Neither the ratio nor the units assigned to the two serial stages are learned. Fix capacity at **4 kcal/min = 1 g/min** for this experiment. This is the upper bound of the existing sensitivity control, chosen so that even `10 × 0.078 × 1.25 < 1`. It is higher than the body's default 2.5 kcal/min. At 10 g no tested pair can reach the limit. Higher loads *can*, depending on rates and schedule. A tie is a result.

Use one-minute classical RK4. The left interval determines forcing at all four stages. Check the 10 g equality over the full grid for each profile through 180 min at every minute, including insulin and instantaneous systemic rate. Report mass residuals, the maximum difference in gastric partition, the corresponding difference in glucose, and larger-load trajectory separations. Reproduce the trajectories independently in Python and JavaScript. Mark discrepancies above 1e−8 in continuous outputs as failures. Test a slower, time-varying synthetic feed and a capped impulse separately. Keep these distinct from measurements.

## Data and splits

Re-use [Meyer-Gerspach et al.](https://doi.org/10.1371/journal.pone.0150803) and the [public data](https://doi.org/10.6084/m9.figshare.2743669), with the version-pinned PDF and XML parser in `drinks.py`. Three 300 mL intragastric glucose loads on separate days, plus water. The within-person dose order was randomized. Compare changes from the same day's baseline at 15, 30, 45, 60, 90, 120 and 180 min. Use the original conversion factor 18.0182 to mg/dL, insulin in µU/mL, uniform delivery over the reported two minutes, 08:00, 90 mg/dL basal model glucose and 6.5 µU/mL initial insulin. Use one fixed profile per cohort from the earlier analysis, with 170 cm and mass `1.70² × BMI`. BMI 22 with age 24.3 is primary. BMI 38.8 with age 29 is a separate stress test. Each cohort has 12 people before exclusions.

- Training eligibility is a complete glucose series for the 10 g visit only. No future visit requirement.
- Test eligibility for the primary comparison requires complete 25 and 75 g glucose visits. Report denominators. Do not interpolate incomplete records. Assess insulin on the subset with complete 75 g insulin too. Never train on insulin.
- For each test person fit `q` by minimum mean squared glucose-change error using **only other people's 10 g visits in that cohort**. Average evenly over people and seven times. Compute this objective once on F for both assignments. Choose the smaller scale if tied within 1e−10. Never use round-off to assign an order.
- With the scale frozen, use the test person's **25 g** glucose data to choose F or S by smaller mean absolute error. An absolute difference at most 1e−9 selects a 50:50 forecast. There is no parameter update or use of a 75 g record. All choices concern order in the simulator. They are not evidence of a person's actual gastric or intestinal rate.

## Evaluation before seeing new scores

**One primary endpoint.** In the first cohort, compute 75 g glucose-change MAE in mg/dL within each test person. Compare selection by that person's 25 g response against the **mean of the two predicted trajectories** from the same fold, by subtracting the latter error from the former. Negative favors selection. Average over test people. Show a paired percentile interval for the mean of the fixed out-of-fold differences from 10,000 whole-person resamples with NumPy default RNG seed 714. These intervals condition on overlapping training folds. They do not cover training variation, model misspecification or selection among earlier projects.

Show individual improvement, equality and worsening counts at 1e−9 tolerance, F/S/tie choice counts and the scale range. Report secondary MAE for the two orders separately, the equal blend, an order chosen with **other** people's complete 25 g glucose curves by the same criterion, no change and the original drink (`q=1`, F, 2.5 kcal/min). Report the errors of a deliberately unavailable comparator selecting the better 75 g glucose forecast with hindsight. Do not use that choice in any other score. Also compare insulin changes and the paired 75 minus 25 g glucose response. Use the same selected order to predict both visits in a difference. The 25 g visit has already informed this selection. Repeat in the second cohort without pooling.

**Sensitivity.** Repeat the splits and primary comparison on an unordered grid of both rate constants from 0.015 to 0.100 in steps of 0.005/min, including equal rates. Use the same criterion and capacity. Enumerate by increasing fast rate and then increasing slow rate. Report the number of diagonal fits. Do not require unequal rates. Separately check how much the initial 10 g equivalence changes at the default 2.5 kcal/min for the constrained rate pairs. Do not refit to this alternative.

**Independent readout.** For the 50 g control drink in [Pham et al.](https://doi.org/10.3390/nu11112666), compare a simulated gastric half-time after completion with the published 76.5 ± 4.8 min (mean ± SE, 17 usable paired scintigraphy series). Use the all-training primary cohort 10 g scale for each of the two constrained orders. Take the first descending crossing of half the retained model mass at completion and linearly interpolate between minutes. Ignore the 5 g inert analogue in carbohydrate forcing. This is a scale check between different preparations, ages and measurement types. Scintigraphic retention is not direct carbohydrate mass. Do not use this result for model selection.

Publish the plan, method, group summaries, reproduction commands and limitations regardless of direction. Keep individual records, choices and predictions out of the public repository. The proxy cannot establish causality, dosing, or personal physiology. A stronger follow-up would jointly record retention, intestinal absorption markers, systemic appearance and plasma concentrations at multiple measured feeding rates. Distinguish which of these is actually available before training a body state.
