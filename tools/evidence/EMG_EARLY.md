# The same 15 seconds of leg activity carry different information depending on the plan

[Frozen follow-up plan](https://github.com/yj-yu/human-worldmodel/commit/13d545e07c9f21929710a5cc15de92ae9ca1b522) · [Source study](https://doi.org/10.1152/japplphysiol.00714.2018) · [CC0 data](https://doi.org/10.6084/m9.figshare.7473191.v4) · [Aggregate results](early_results.json) · [Population weights](early_fit.json)

**For someone following a known activity command, adding leg electromyography (EMG) failed our criterion.** Average oxygen error fell from 95.79 to 92.61 mL/min for the second minute. The difference of −3.18 had a descriptive 95% interval of −10.51 to +4.16, and five of ten people improved. We had required a negative upper endpoint and at least eight improvements. The simple 45 s response curve had an error of 92.15.

**When the next action was hidden, the same eight EMG changes cut error from 332.80 to 176.21 mL/min.** All ten people improved, with a paired difference of −156.59 [−186.91, −124.74]. Four accelerometers alone reached 223.70. This planned secondary result concerns a known switch time with the new setting hidden. The prior action, prior participant history and the fact that a switch took place are substantial information. These results leave open how to detect an unscheduled change or identify a new activity.

## What the two comparisons hold fixed

We reused the [122 switches](EFFORT.md) in the Ingraham, Ferris and Remy dataset. Their study examined energy cost estimation. Our question is prospective prediction relative to the recorded signals. The next action was available to some models as a command. Other models were told only the **previous** setting. We knew the earlier aggregate outcomes before fixing this follow-up. A second implementation confirms calculations within this sample. Replication in another sample remains open.

1. Index the two minutes of breath history by the last known activity. Use the same selection, exclusion rules, reference levels and ridge penalty in the [original model](EFFORT_PLAN.md). In all comparisons a person's complete record is held out, including all six task groups and reference levels. A training example also excludes its own person's references. Control time points never enter regression fitting.
2. For each leg, rectify the 30–350 Hz filtered voltage signal and take its 5 Hz low-pass envelope. The [archive reader](effort_archive.py) applies causal filters to samples at 1 kHz and stores every twentieth value at its last sample time. The [feature reader](early_data.py) compares [0, 15) seconds with [−60, 0). A missing, constant or insufficiently covered channel gets no weight. Require 95% coverage per side and interval. Clip log₂ ratios to ±3 before averaging sides. Two sides were available for 970 of 976 comparisons and one for six. Two individual log ratios reached the clip. No muscle required the zero-change fallback.
3. We use the same window logic for the 128 Hz three-axis accelerometers at waist, chest and both ankles. Subtract each axis's mean before taking the RMS length. All four sites had adequate coverage. Recorded switch times differed by at most 16.88 ms between the sensors. Electrical and mechanical delays and any device smoothing remain.
4. Fit on changes from the other nine participants. Give each person equal total weight. The [new regressions](early_effort.py) use the same scaling and penalty as the baseline. For the hidden condition, refit with zero action differences and a flat prior. Every method predicts the two 30 s bins starting at +60 and +90 s. No post-switch pulse or gas measurements enter the predictor. At +15 s there are 45 seconds before the first scored interval. No prediction hit the lower bound of one.
5. Average absolute errors within each person, then equally across people. The intervals resample ten people 10,000 times with fixed predictions. Folds overlap. The intervals omit training variability. Secondary comparisons share the same changes and have no multiplicity adjustment.

## Five responses to the same command

All entries are mean absolute errors for the second minute. The last column gives the number of people whose oxygen error fell versus the regression with the same command information and no new signals.

| Next command | Extra input | O₂ mL/min | CO₂ mL/min | Ventilation L/min | Breaths/min | Pulse bpm | Improved |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Known | None | 95.79 | 86.13 | 2.85 | 2.28 | 4.33 | — |
| Known | Eight muscle pairs | 92.61 | 84.01 | 2.76 | 2.35 | 4.13 | 5 |
| Known | Four accelerometers | 95.25 | 84.84 | 2.73 | 2.21 | 4.23 | 6 |
| Known | Both | 93.17 | 83.50 | 2.72 | 2.31 | 4.10 | 5 |
| Known | One pooled muscle change | 93.16 | 83.82 | 2.77 | 2.28 | 4.26 | 7 |
| Hidden | None | 332.80 | 301.73 | 7.12 | 2.51 | 12.39 | — |
| Hidden | Eight muscle pairs | 176.21 | 168.77 | 4.30 | 2.26 | 6.62 | 10 |
| Hidden | Four accelerometers | 223.70 | 213.70 | 4.96 | 2.23 | 8.38 | 10 |
| Hidden | Both | 175.32 | 167.92 | 4.32 | 2.27 | 6.43 | 10 |
| Hidden | One pooled muscle change | 196.98 | 192.96 | 4.62 | 2.23 | 7.79 | 10 |

The known-action EMG advantage was concentrated in the 60–90 s bin (96.99 to 90.75), with comparable error in the 90–120 s bin (94.59 to 94.47). The hidden model with EMG still had higher oxygen error than the known model without it for all ten people.

| Task | Switches | Known | Known + EMG | Hidden | Hidden + EMG |
| --- | ---: | ---: | ---: | ---: | ---: |
| Walking | 19 | 60.38 | 66.92 | 343.42 | 149.71 |
| Incline | 20 | 98.85 | 88.52 | 492.92 | 222.27 |
| Backward | 9 | 58.43 | 58.84 | 282.56 | 226.94 |
| Walk and run | 27 | 164.82 | 165.20 | 497.89 | 233.08 |
| Cycling | 29 | 103.57 | 91.45 | 181.53 | 131.92 |
| Stairmill | 18 | 45.77 | 44.57 | 148.48 | 105.61 |

Most people appear in all six rows. The task comparisons are descriptive. Stairmill settings retain the [published codes](STAIRS.md) because of conflicting workload labels.

## Could the result depend on timing?

- Earlier placebo windows, [−60, −15) and [−15, 0), gave 96.61 mL/min with known actions. The 5 s, 15 s and 30 s EMG windows gave 94.19, 92.61 and 90.94 respectively. All three differences versus 95.79 included zero in their paired intervals.
- On the 194 sustained windows, a held person and no requested change, the known-setting errors were 67.25 without new sensors, 66.04 with EMG and 67.57 with motion. Removing all switches of the test task during fitting but retaining other participants' reference levels for its codes gave 97.70 and 94.08 for known commands without and with EMG.
- A commanded action is available in a simulation. Leg envelopes might be more useful when observing a person whose next action is unknown. The ratios measure changes in signal amplitude. They carry no calibration for muscle force, recruitment fraction, local oxygenation or injury. An experimental replay must distinguish group measurements, fitted forecasts and user-supplied inputs.

## Reproduce

Start with the [archive preparation](STAIRS.md#reproduce). Keep the private cache outside the checkout. The first command rebuilds all fits and checks the earlier baseline. The [separate verifier](early_verify.py) reselects the breaths, indexes sensor samples, computes ratios from scalar means and solves augmented least squares. It checks the ten published weight matrices, aggregate errors, time slices, task results and paired intervals. Both paths use the same synchronized cache and filters.

```sh
python tools/evidence/early_effort.py "$work/effort" --check
python tools/evidence/early_verify.py "$work/effort"
python -m pytest -q tests/test_effort.py tests/test_early_effort.py
```

## Browser and group replays

The ten transitions with five or more distinct contributors match [the earlier replays](EFFORT.md). For each switch, the group file stores participant-balanced means of held-person predictions and participant-balanced absolute errors. A difference between two group means can hide individual errors. Rerunning the population model on an averaged history is a separate experiment.

The visual trace pools each of the 15 completed one-second windows against the previous minute. The model pools the full 15 seconds before the log transform. Averaging plotted points cannot reconstruct its input. Each plotted value has contributions from every member of its group. Missing data on one leg use the other side. The two sides share one display value for each muscle. Signal changes are relative to the same person's earlier activity.

```sh
python tools/evidence/early_assets.py --replay "$work/effort" --check
python tools/evidence/early_browser.py "$work/effort"
node tests/world_early.cjs
```

The full population fits agreed across JavaScript and Python on 75,400 outputs across 754 windows (largest absolute difference 4.55 × 10⁻¹³). This tests numerical implementation. Generalization is assessed separately using the held-person results above.

## Linking the signal to the atlas

The 3D viewer associates the eight bilateral signals with the following BodyParts3D 4.0 structures (DBCLS, CC BY 4.0). The original archive writes “Semitendinosis” for channel four. The UI uses the anatomical term semitendinosus.

| Channel | Right IDs | Left IDs |
| --- | --- | --- |
| Gluteus maximus | FJ1418 | FJ1418M |
| Rectus femoris | FJ1433 | FJ1433M |
| Vastus lateralis | FJ1442 | FJ1442M |
| Semitendinosus | FJ1436 | FJ1436M |
| Biceps femoris | FJ1395, FJ1444 | FJ1395M, FJ1444M |
| Medial gastrocnemius | FJ1397 | FJ1397M |
| Soleus | FJ1437 | FJ1437M |
| Tibialis anterior | FJ1439 | FJ1439M |

Both heads of biceps femoris share one signal. Color interpolates between blue at 0.25×, turquoise at 1× and amber at 4× on a log scale. Numerical values retain the full 0.125–8× analysis range. Positions use native left and right records, with soft tissue weights and camera targets specific to the displayed atlas. The source supplies neither the depicted subject's electrode locations nor time-resolved anatomical surfaces. The [motion timing analysis](EFFORT_TIMING.md) uses separate stable windows.

The 181 surfaces have 359,657 vertices and 717,534 triangles, including 70,144 triangles in the measured muscles. The hosted version reuses two regional bundles and appends 451,903 bytes from 91 further records, including 57 left-side corrections. The geometry check compares every position, normal, texture coordinate and index against the full atlas, then verifies labels at the deformed surface in all ten transitions.

```sh
node tests/world_effort_limb.cjs
python -m pytest -q tests/test_pages_demo.py::test_demo_contains_only_the_synthetic_studio_and_verified_assets
```
