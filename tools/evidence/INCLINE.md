# Predicting a missing incline from two other slopes

[Analysis plan](INCLINE_PLAN.md) · [Results](incline_results.json) · [Reproduction code](incline.py) · [Pose adapter](../../src/human_worldmodel/studio3d/assets/hwm_incline.js)

**At 5° uphill, using the midpoint of level and 10° templates reduced mean knee flexion error from 7.45° to 4.94°.** Eight of ten held-out participants had lower error. This small internal check addresses interpolation of sagittal curves between slopes in the same protocol.

[Reznick et al., Scientific Data, 2021](https://doi.org/10.1038/s41597-021-01057-9) recorded multiple walking conditions. [Normalized Dataset v1](https://doi.org/10.6084/m9.figshare.14558184.v1) and its [README](https://doi.org/10.6084/m9.figshare.14125814.v1) are available under [CC0](https://creativecommons.org/publicdomain/zero/1.0/). We pooled the two sides within a participant at nominal speeds of 0.8, 1 and 1.2 m/s and inclinations 0°, 5° and 10°. Nominal speeds were adjusted for leg length in the experiment. The resulting 4,291 normalized strides belong to ten participants. All 90 participant conditions have complete angle profiles.

## Withheld 5° condition

For each participant we formed level and 10° templates using only the other nine people. The table gives absolute angle errors averaged over the 150 supplied samples per stride, three speeds and participants. A negative change favours using the midpoint. The intervals resample people with their fixed held-out errors 10,000 times. Shared training data make these descriptive intervals.

| Joint | Level only | Midpoint | Change and 95% interval, ° | Improved |
| --- | ---: | ---: | ---: | ---: |
| Knee, primary | 7.45 | 4.94 | −2.52 [−4.25, −0.70] | 8/10 |
| Hip | 10.00 | 7.92 | −2.08 [−4.37, +0.68] | 8/10 |
| Ankle | 4.51 | 3.01 | −1.50 [−2.78, +0.05] | 8/10 |

At the three speeds, the knee error differences were −2.78°, −2.49° and −2.28°. In the secondary comparison, adding the training slope difference to a known individual level curve reduced knee error from 6.54° to 3.72°. The browser does not have an individual baseline. It uses pooled curves. No analysis plan changes were made.

## Transfer to the anatomical model

The display uses all nine recorded conditions, including 5°. We aggregate within each participant then across participants, smooth the seam between successive heel strikes and resample at 100 equally spaced phases without duplicating the last frame. The two legs share the profile with a half-cycle shift. The group stride time sets the playback cadence. A force norm below 20 N after 40% of a cycle estimates the end of stance for display. Three of the 90 participant conditions never cross that threshold in the search window. They contribute angles and timing, leaving their stance fractions out of the cell median.

- A 10% grade gives arctan(0.10) = 5.71°. The display interpolates in degrees and km/h, limiting the reference to the nominal 2.88–4.32 km/h range. For the [six-hour comparison](MEAL_BREAKS.md), metabolic work uses 5 km/h and the pose uses the highest nominal speed. We do not infer individual cadence or step totals from the incline recording.
- The thigh uses hip flexion minus pelvis pitch. Subtracting knee flexion gives shank pitch. Foot progression is converted to a sole angle using the recorded absolute convention. We solve the foot constraints in the sloped belt frame, then turn the entire skeleton and the ankle trail into the world frame. The trunk, arms and frontal motion use an existing level-walk template with an illustrative lean. Toe roll, chair contact and transitions are synthesized. No incline muscle signals were recorded here.
- The seat transfer reuses the normalized [COMFI profiles](CHAIR.md) with fixed foot positions and an analytic two-link knee solve. These visual motions do not change the modeled exercise dose. Neither study recorded these two animations together.
- In the [geometry test](../../tests/world_meal_breaks.cjs) we sample 200 phases at each of ten settings, testing both legs against their input curves after contact constraints. During development we adjusted the toe roll timing to reduce a discontinuity at lift-off. At 10% grade and a requested 5 km/h, the mean deviation from the display target was about 0.20° and the maximum about 1.0°. This is an engineering tolerance test on the rendered rig. It has no bearing on the 4.94° held-out error.

## Reproduction

From the repository root with Python 3.12 and Node 24, allow about 1.6 GB for the input and use a scratch directory outside the checkout.

```sh
work=$(mktemp -d)
python -m venv "$work/env"
"$work/env/bin/python" -m pip install numpy==2.5.5 h5py==3.16.0
curl -fLsS 'https://ndownloader.figshare.com/files/28998063' -o "$work/Normalized.mat"
"$work/env/bin/python" tools/evidence/incline.py --input "$work/Normalized.mat" --check
node tests/world_meal_breaks.cjs
```

The data script verifies the original SHA-256 digest and reproduces both the aggregate results and display curves. Omit `--check` to regenerate those two assets. The JSON contains summary errors only. The browser receives no participant traces.
