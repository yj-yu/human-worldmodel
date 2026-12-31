# What can we predict during the first minute of harder cycling?

The joint linear update reduced oxygen uptake error by **38.0%** compared with a mechanical forecast calibrated on the same two preceding minutes. This result covers 46 riders and 178 increases in one graded protocol. A stronger [stage-matched control](#what-changes-after-a-minute-of-observations) was nearly as accurate (49.4 versus 48.7 mL/min). Updating the joint model with a minute of measurements cut its next-minute error by 15.4%. At a constant 75 W the linear update lost to averaging. Replacing it with a neural network also increased error at the increases. These figures concern *instrument averages*, not instantaneous tissue oxygen or the effect of choosing exercise.

[Plan](https://github.com/yj-yu/human-worldmodel/commit/4c73ee5734fc5fccfd0ee3c49efe20fe3b6d6d38) · [Frozen estimator and scoring rules](https://github.com/yj-yu/human-worldmodel/commit/37b537205b19337bfabf264e7c777e51cd36d594) · [Parameter file](EXERCISE_STEP_LOCK.md) · [All cycling results](exercise_step_cv.json)

### Predicting an increase

Every issue uses four consecutive 30-second means, the earlier nominal work rates and the next prescribed load. The physiology baseline applies 10.8 mL/min per watt with a 45-second time constant. We analytically average the steps within each bin and anchor the baseline to the mean residual on the preceding four bins. This uses the simulator’s demand and rise constants at fixed cadence. We have not benchmarked every component of the simulator here.

We hold out the rider across the entire fit. A prediction of the second 30-second interval only gets the forecast of the first. Each rider contributes equally, regardless of the number of completed intervals. Paired intervals resample 46 people 10,000 times, conditional on fixed out-of-fold predictions. They do not include training uncertainty. The plan, including the two-minute comparisons, preceded fitting and scoring.

| MAE in first minute | O₂, mL/min | CO₂, mL/min | Air, L/min | Breaths/min | Beats/min |
| --- | ---: | ---: | ---: | ---: | ---: |
| Joint linear with power | 48.7 | 54.9 | 2.30 | 1.94 | 2.16 |
| Neural with power | 54.7 | 61.3 | 2.48 | 2.08 | 2.21 |
| Joint linear, watts hidden | 57.4 | 60.0 | 2.38 | 1.94 | 2.55 |
| Mechanical oxygen response | 78.4 | — | — | — | — |
| Hold latest bin | 127.3 | 130.4 | 4.15 | 2.12 | 4.83 |
| Mean of four bins | 196.9 | 210.8 | 6.26 | 2.54 | 7.13 |

* **Primary.** The paired difference in oxygen MAE (joint linear minus mechanical) was −29.8 mL/min [−35.8, −23.4]. Error decreased for 41/46 riders. Oxygen bias was −8.4 and −56.3 mL/min, respectively. For the first and second bins separately, MAE was 48.2 and 49.1 versus 81.0 and 75.9 mL/min. Moving all bin edges five seconds later and refitting preserved the direction, −32.5 [−38.6, −26.1], 42/46.
* **Which information mattered?** Hiding all workloads raised oxygen MAE by 8.8 mL/min [6.1, 11.5]. Providing power helped 39/46 riders. The prescribed increments, past levels and outcomes are correlated. This cannot isolate the causal effect of adding watts. The neural update minus the joint linear update gave +6.0 [2.8, 9.3] and improved 14/46.
* **Horizon.** Across four recursive steps at 172 increases (two minutes) the corresponding linear minus mechanical difference was −35.4 [−41.5, −29.1], 44/46. For all 973 single steps together it was −14.9 [−17.8, −11.9], 43/46.
* **Failure at constant power.** During minutes three to five of the 75 W warm-up, the average of the preceding two minutes and the mechanical forecast coincide. The linear model had error 78.3 versus 61.7 mL/min. The paired difference was +16.5 [0.8, 32.7], with only 18/46 improved. The neural update gave 63.5 mL/min. Keep the constant-load comparator in view.

### What was measured

The [BUT CGM initial tests](https://doi.org/10.13026/hv8f-3w60) contain 33,840 rows across 54 files. Eight files did not match the early protocol. For the four planned nominal boundaries across all 54 files, 35 issues had incomplete histories, including those exclusions. Three more lacked the complete one-minute outcome. At two minutes nine lacked complete outcomes. Thus forecasts apply only to the retained horizons. We make no claims at exhaustion.

Recorded breaths can include device smoothing. Power clocks and recorded breaths also have different precision. A nominal rise time is not a measured step time. Neither this exercise nor cross-validation establishes transfer to a different cycling protocol, individual response to holding the load, descending work rates, free-living exertion, an abrupt start from rest, or the effect of a meal. Initial physiology and the simulator's virtual history are separate sources of uncertainty.

The full-data JSON is for trying the model. It does not reproduce a particular rider's held-out predictions. The [cycling results](exercise_step_cv.json), SHA-256 `d3d77b866ff85732f45070bfea02f0bb3c49fb71d695a71a3aa6ee913e68c8e2`, were fixed before scoring the power-blind model on the locomotion releases. The group curves average within people first. To reproduce with the environment and downloads from [the model record](EXERCISE_STEP_LOCK.md), run

```sh
python tools/evidence/exercise_step_score.py "$work" --check
```

Credit and adaptations are in the [data source list](EXERCISE_STEP_PLAN.md#sources).

## A different test without a power plan

After [publishing the internal scores](https://github.com/yj-yu/human-worldmodel/commit/c0d9ef106471e6ce76d2030141b8478daedd4019) we used the fixed Brno weights on three sets of locomotion records. The separate four-signal model uses past O₂, CO₂, ventilation and frequency. The oxygen-only model uses past O₂ alone. Neither gets pulse, power, activity labels or demographics. Each forecasts the next 30-second mean. **Carrying forward the most recent oxygen measurement had lower MAE in all three releases.** We cannot recommend transferring the cycling forecast to everyday locomotion.

| Source | Codes | Forecasts | Hold | O₂ only | Joint | Joint − O₂ only [95% interval] | Codes with lower error |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Lateral walking | 24 | 2,428 | 110.3 | 130.1 | 132.1 | +2.03 [−0.07, +4.60] | 11 |
| Walking and tango | 17 | 395 | 63.7 | 67.5 | 67.5 | +0.04 [−2.13, +2.27] | 8 |
| Treadmill | 6 | 193 | 100.1 | 128.8 | 127.9 | −0.85 [−4.52, +2.64] | 4 |

Oxygen error in mL/min. Rounded columns can coincide. Moving the bin origin 15 seconds later preserved the advantage of holding the last reading. So did weighting each breath by the duration ending at that breath. The 3,016 nominal forecasts overlap in time and are grouped by code. Different releases can include the same people. No counts are combined into a unique participant total. The power-blind comparison cannot establish whether a different cycling cohort would reproduce the response at a known change in load.

[Results at all offsets, including all four respiratory signals](exercise_step_transfer.json) · [Data contributors, licenses and processing](EXERCISE_STEP_PLAN.md#sources)

### Reproduction and audit

The first transfer run stopped before writing any results because the spreadsheet reader had converted fractional days to times. We added conversion back to days before applying the existing seconds check. The [second reader](exercise_step_verify.py) agrees with the clock and both gas columns of the original XML reader on all 6,917 rows of the 41 matching treadmill sheets. This change affected no Brno data, fit, threshold, test or planned exclusion.

For each time grid, we reconstructed bins with another grouping algorithm. We recomputed the linear fit via augmented least squares, evaluated each recursive forecast, and integrated the mechanical oxygen response with an independent first-order recurrence. The code checks five Brno comparisons and all nine locomotion comparisons, including absolute oxygen errors, paired intervals and the number of people improved. It checks the linear comparisons and the mechanical reference. Neural networks are separately checked against PyTorch at fitting time. The Brno intervals use fixed out-of-fold predictions and do not account for correlated training sets.

```sh
# Continue from the private directory used above.
curl -fsSL https://redata.anii.org.uy/api/access/datafile/2307 -o "$work/lateral.json"
curl -fsSL https://redata.anii.org.uy/api/access/datafile/2273 -o "$work/walk.json"
curl -fsSL https://data.mendeley.com/public-api/zip/vmwrtj29kr/download/1 -o "$work/locomotion.zip"
python tools/evidence/exercise_step_transfer.py "$work" --check
python tools/evidence/exercise_step_verify.py "$work" "$work"
```

The digest of the transfer summary is `3bad8bc20712342df05cee5f9083c2dc68e4e4a51e0f9fafbd9098bfd6c983a3`. Do not commit raw files or individual estimates.

## What changes after a minute of observations?

We wrote a [follow-up plan](https://github.com/yj-yu/human-worldmodel/commit/536d3155f5f2a6efd4d09fc59f9acf4a7c276856) after seeing the initial results, then scored the new controls. This is an exploratory reanalysis. The two-minute histories, graded cycling protocol, people, folds, fitting rules and person-level resampling are unchanged.

**How much does the schedule explain?** A rider has a different starting level at every stage. Take the rider's mean across the preceding four bins and add the mean change at that exact stage among training participants. For the first minute at 178 increases, this gave 49.4 mL/min oxygen MAE. The joint update gave 48.7. The paired difference was −0.74 [−4.67, +3.07] with lower error for 23/46 people. Using oxygen history and watts alone gave 51.1, paired difference −2.47 [−4.63, −0.43], 26/46. **The joint history failed the two-control criterion.** The 38% reduction relative to the mechanical predictor cannot demonstrate learning an individual's response beyond the shared protocol. At constant 75 W the stage reference won by 18.1 [6.8, 30.2] over two minutes.

Hiding just the next instruction while retaining past watts gave first-bin oxygen error 49.9 versus 48.2 mL/min with the instruction. The joint minus hidden difference was −1.68 [−4.45, +1.22], 28/46. Moving the clock five seconds later changed this to −4.62 [−7.89, −1.19]. The comparison with all workloads hidden in the initial analysis removes much more information. For a causal question we would need genuine variation in chosen load at comparable states, ideally counterbalanced within people.

**Updating on the ride.** We initially forecast four 30-second means. After the first minute we replaced the two early predictions with their observations as inputs and forecast the next two bins again. We kept the original predictions for comparison. Both sets of errors below use just seconds 60–120 of the same 172 completed rises and the same 46 riders. We also recomputed the stage reference at +60 s, anchored to the four latest bins.

| Second-minute MAE | Original | Updated | Updated stage reference | Updated − original [95% interval] | People improved |
| --- | ---: | ---: | ---: | ---: | ---: |
| Oxygen, mL/min | 53.79 | 45.52 | 46.91 | −8.27 [−12.82, −3.56] | 33/46 |
| Carbon dioxide, mL/min | 65.65 | 52.87 | 60.69 | −12.78 [−20.42, −5.35] | 36/46 |
| Ventilation, L/min | 2.92 | 2.11 | 2.64 | −0.80 [−1.15, −0.46] | 32/46 |
| Breaths/min | 2.43 | 1.76 | 2.09 | −0.67 [−0.97, −0.39] | 38/46 |
| Beats/min | 3.97 | 2.65 | 3.45 | −1.32 [−1.82, −0.86] | 37/46 |

The follow-up oxygen criterion for updating was met, including with the later clock (−8.44 [−13.32, −3.45]). The updated joint and updated stage forecasts had similar oxygen error (−1.40 [−4.55, +1.89]). At constant load the updated forecasts gave 56.54 versus 56.21 mL/min. For the other four signals at rises, the joint update had lower MAE than the updated stage reference at both offsets. Those secondary differences are exploratory with no multiplicity adjustment. A later forecast has the advantage of more recent data. No model weights were changed by the test readings.

The [full summary](exercise_step_controls.json) includes signed biases, paired intervals, rates and comparison by load. The [replay](exercise_step_replay.json) includes the measured group trajectories at the 172 rises and the 46 warm-up intervals with two complete minutes. Each curve is a mean of individual observations or out-of-fold predictions at the same stage. Group curves can look nearly identical while individual errors are substantial. The MAEs are computed **before** averaging across people.

The [independent solver](exercise_step_replay.py) reconstructs the time bins, re-estimates the linear predictors in physical units, reconstructs the stage trajectory as a group mean with a personal offset and checks every published score, including the per-load results. Follow the [source and environment instructions](EXERCISE_STEP_LOCK.md) first.

```sh
python tools/evidence/exercise_step_controls.py "$work" --check
python tools/evidence/exercise_step_replay.py "$work" --check
python tools/evidence/exercise_step_assets.py --check
```

These results concern changes during one cycling protocol. The model's alternative power paths, simulated initial history, illustrative breathing cycles, turbine speed and one-by-one manual updates have no matching validation here.
