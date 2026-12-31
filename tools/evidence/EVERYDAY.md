# When did an activity change outside the laboratory?

An earlier [exercise detector](EFFORT_ONSET.md) found transitions in structured workouts. We applied the frozen waist model to the lower back in daily life, then compared refits on [HARTH](https://doi.org/10.24432/C5NC90) with the same input. We also measured what a thigh sensor, changes in the direction of acceleration, a neural network and 15 seconds of extra observation added. [Plan](EVERYDAY_PLAN.md) at `774c83e5` · [fit and digests](DAILY_MOTION_REPRODUCE.md) at `0ed5746c` · [results](everyday_results.json).

## External test

[HAR70+](https://doi.org/10.24432/C5CW3D) provided 18 different participants aged 70–95. A positive window has at least one video-coded change in the 15 seconds ending at the decision. Of 2,325 evaluated windows, 715 were positive and 533 contained more than one change. The first change is the latency origin. The table gives probabilities and losses averaged within each participant and then equally across participants. AP uses pooled average precision. Hit and false positive counts are pooled at a fixed 50% threshold. Treat each window as a separate decision.

| Input and fit | Mean probability | Brier | Log loss | AP | Hits of 715 | False positives of 1,610 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Development prevalence | .1951 | .22889 | .6605 | .3075 | 0 | 0 |
| Frozen exercise waist model | .0932 | .23893 | .9131 | .5791 | 99 | 33 |
| Adjust intercept only | .1897 | .20312 | .6718 | .5791 | 197 | 84 |
| Refit lower back | .1818 | .19316 | .5631 | .6624 | 38 | 6 |
| Both sites and orientation changes | .1681 | .14630 | .4398 | .8267 | 251 | 30 |
| Both sites, neural | .2077 | .11467 | .3668 | .8590 | 401 | 50 |
| Both sites, neural, 15 s later | .2123 | .10680 | .3466 | .8762 | 419 | 49 |

**Primary result.** The back refit reduced Brier score by 0.04576 versus the frozen exercise fit. The paired 95% percentile interval for refit minus frozen was [−0.05667, −0.03606]. All 18 improved. Against an intercept update alone the difference was −0.00996 [−0.01759, −0.00213], with 13 improving. The refit missed 677 positive windows at the fixed cutoff. A smaller probability error can coexist with fewer detections. A five-second clock shift gave a primary difference of −0.04608 [−0.05853, −0.03485]. Omitting the 10 ms development file yielded a refit score of .19258.

**Secondary results.** The paired logistic model adds a sensor and directional information together. We cannot attribute their combined effect to either one alone. The neural ensemble on these same paired inputs improved Brier by 0.03163 [0.02330, 0.04076]. It issued 50 false alarms in 9.69 scored hours (5.16/h). Of 451 calls, 401 were correct. Median detection time among hits was 11.04 s after the first change. Another 15 s of sensing improved Brier by 0.00787 [0.00486, 0.01114], with median delay among hits 25.84 s. Different hits contribute to these medians.

The immediate network detected 313 of 533 multiple-change windows, 242 of 403 involving shuffling, and 14 of 16 involving stairs. These groups overlap. Fewer than five participants contributed changes involving sitting or lying, so we suppress this stratum. Detecting a transition on stairs says little about [identifying descent](DAILY_POSTURE.md).

## Calibration and selection

Observed participant-balanced prevalence was .3129. The immediate network underpredicted changes. In the 50–80% band across 301 windows it averaged .658 against .869 observed. In the 80–100% band across 150 windows it averaged .864 against .934 observed. An intercept fitted to the first ten minutes of each participant's video labels needs supervised information that is rarely available. Across the same 1,861 **later** windows for all 18 participants, the evidence for benefit was inconclusive.

| Model | Unchanged | Adjusted | Paired difference and 95% interval | Improved |
| --- | ---: | ---: | --- | ---: |
| Lower back | .20843 | .21484 | +.00641 [−.00904, +.02130] | 8/18 |
| Pair | .15742 | .14716 | −.01026 [−.02625, +.00402] | 9/18 |
| Pair, neural | .12304 | .11685 | −.00619 [−.01880, +.00337] | 7/18 |

Development contained 6,461,328 samples in 666 runs. Of these runs 357 were shorter than one minute. The unshifted grid gave 6,874 windows with 1,358 positives. Leaving each of the 22 people out in turn gave Brier .16960 frozen, .14621 back, .08813 pair and .07397 neural. The external set contained 2,259,597 samples in 273 runs, 140 shorter than a minute. We counted only continuous full minutes on both clocks. This excludes some transitions around interruptions. Neither the rate nor error necessarily represents an uninterrupted day.

All intervals resample people with fixed fits. The datasets differ in activities, instrumentation relative to the original exercise comparator, protocol and case mix. The external sample includes people using walking aids. The reduced accuracy cannot be attributed to age alone. This is a study of annotated behavior. These thresholds have no established use for fall detection, emergency alerts or medical decisions.
