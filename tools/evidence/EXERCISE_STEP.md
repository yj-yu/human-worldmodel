# What can we predict during the first minute of harder cycling?

The joint linear update reduced oxygen uptake error by **38.0%** compared with a mechanical forecast calibrated on the same two preceding minutes. This result covers 46 riders and 178 increases in one graded protocol. At a constant 75 W the linear update lost to averaging. Replacing it with a neural network also increased error at the increases. These figures concern *instrument averages*, not instantaneous tissue oxygen or the effect of choosing exercise.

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
