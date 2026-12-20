# Forecasting wrist motion from observations and a stated goal

[Fixed protocol, commit 42df360](ARM_PROTOCOL.md) · [Training and evaluation](arm_motion.py) · [Aggregate results](arm_scores.json) · [Browser estimator](../../src/human_worldmodel/studio3d/assets/hwm_reach.js) · [연구 계획](../../docs/17-action-world-model.md)

**The action label improved a half-second forecast in this sample.** With the same position history, mean wrist error changed from 102.64 to 88.73 mm. At 0.2 s, simple velocity extrapolation did better than either learned model. Generalization to another laboratory and previously unseen actions remains untested.

![Fitted side-view paths for the glass, cup and apple, with participant-held-out errors by task](arm_forecast.svg)

Panel A shows the fitted population model using all available trials, relative to the initial acromion. The filled dots are the first and highest modeled wrist positions. The dashed segment starts at half of normalized time. Panel B uses separate held-out fits. The unit of replication is a person. A smaller number is better.

## Data and design

We used the Hannover (MHH) recordings from [Averta and colleagues, U-Limb](https://doi.org/10.7910/DVN/FU3QZ9), Harvard Dataverse, [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Hardware, placement, handedness and task instructions are documented in [GigaScience (2021)](https://doi.org/10.1093/gigascience/giab043), Tables 1, 2 and 4 and **Figure 3**, plus `readme_data release.txt` in MHH.rar. We used the H4 recordings of group B. Movements were recorded at 200 Hz using 12 infrared cameras and 21 skin markers. The glass and small cup trials ask the participant to drink for three seconds. The apple trial asks them to imitate taking a bite. All three involve a reach and return. The data lack a record of swallowing or dose.

We processed all 160 eligible trials, including 17 files with columns for two extra cylinder markers and one file with an extra units row. We ignored the extra markers. The medial elbow landmark had gaps in 121 trials. All samples needed for the protocol were present. We used the lateral elbow marker throughout. Our output is the midpoint of two wrist markers, in mm relative to the initial acromion. This is a skin marker forecast. Modeled anatomical joint centers, finger curl, object contact and the presence of a table are separate render decisions. The separate [Frykberg et al. study](https://doi.org/10.1186/s12984-021-00895-3) reports five drinking phases in a different protocol. Its participant and angle definitions were kept separate.

For each fold we withheld every task of one person together. Training durations define the time scale and the possible paces. We estimated the forcing inputs of a damped second-order system using training recordings. At 10 Hz the online estimator updates a distribution over progress and pace using the observed wrist and elbow. At forecast time it averages across those hypotheses and decays the remaining wrist offset. **No test duration or future position enters the forecaster**. Test duration determines which predictions have a target for scoring. See the [protocol](ARM_PROTOCOL.md) for the fixed scales, baselines and error aggregation. Folds use equal participant weight and equal weight for their respective trials. Software checks the original archive hash before opening it.

## Results

| Horizon | Targets | Hold (mm) | Velocity (mm) | Clock (mm) | Pooled (mm) | Action (mm) |
|---|---:|---:|---:|---:|---:|---:|
| 0.20 s | 8,170 | 41.91 | **28.21** | 117.79 | 54.14 | 48.04 |
| **0.50 s** | **7,690** | 101.79 | 113.45 | 119.63 | 102.64 | **88.73** |
| 1.00 s | 6,890 | 187.40 | 289.91 | 119.44 | 128.43 | **107.63** |

The primary paired change, Action minus Pooled at 0.50 s, was **−13.90 mm**. The descriptive 95% interval was **−19.41 to −8.78 mm** across 10,000 participant resamples. Error was smaller in 19 of 20 people. Test windows overlap and training folds share 18 of 19 people. Resampling conditional on the observed folds does not capture the variability of retraining on a different cohort.

| Task at +0.50 s | People | Trials | Pooled (mm) | Action (mm) | Difference (mm) |
|---|---:|---:|---:|---:|---:|
| Glass | 20 | 59 | 95.61 | 93.94 | −1.68 |
| Small handled cup | 17 | 45 | 95.39 | 85.96 | −9.44 |
| Mimed apple bite | 20 | 56 | 114.24 | 88.00 | −26.24 |

These are descriptive subgroups. The largest difference came from the apple, which has a different instruction. With the glass at 1 s, the action model even did slightly worse (117.52 vs 115.24 mm). Knowing the task can supply a prior on duration, shape or object placement. This design does not separate those sources or show causal effects of changing action. Error around 9 cm also leaves room for substantial missed contacts in a rendered body. Geometric contact constraints in the viewer must never be used to score marker prediction.

## Reproduce

Use Python 3.12 with NumPy 2.5.5, libarchive-c 5.3 and a system libarchive with RAR5 support. Place the original [MHH.rar](https://dataverse.harvard.edu/api/access/datafile/3874018) in a private scratch directory outside the repository. The archive is about 2.1 GB and contains additional folders that this script skips. The training program reads the selected CSVs in memory and makes no network calls. Keep the data local.

```sh
OPENBLAS_NUM_THREADS=1 python tools/evidence/arm_motion.py /path/to/MHH.rar --check
python tools/evidence/arm_figure.py --check
python -m pytest tests/test_study_methods.py -k arm_
```

Omit `--check` to regenerate the corresponding aggregate artifacts. The browser receives four sets of learned drives plus timing and aggregate errors. It can evaluate a movement at fractional phases or filter sequential measurements locally. Each observation in the API is a six-number array of wrist and lateral elbow XYZ in the coordinate system of the protocol, with a sequential index starting at zero. The API has no persistence. For a prepared sequence `samples` the following returns a causal half-second forecast after each observation.

```js
const estimator = HWMStudio.Reach.tracker('glass')
const predictions = samples.map((markers, index) => {
  estimator.observe(index, markers)
  return estimator.forecast(500)
})
```

## How the reference scan moves

`hwm_reach_rig.js` integrates the full-data drive at the selected phase. Its wrist path sets progress between the two outward extrema and the maximum elevation. Projecting onto each chord preserves displacement perpendicular to the chord, with tapering at the endpoints. The shoulder marker offsets and a lateral elbow hint orient the torso and the arm. The rest pose, seat, table, mouth, grip and timing of the simulated sip are geometric constraints. An analytic two-segment inverse kinematics solve preserves humerus and forearm lengths. The finger pivots follow the reference phalanges. The grip parameters were fitted to the scan surface with penalties for penetrating the table or object, missing the object and separating adjacent fingers unnaturally. The four fingers flex independently. Apple and generic solid food use the **same** learned mimed-bite drive with different grips. No separate training data were available for the snack.

The renderer uses 42 dual-quaternion transforms, including props and corrections for seated hip flexion and skin around the axilla. Skin connectivity below the shoulder separates the arm from the rib cage even where their lateral coordinates overlap. It applies the same pose to all eight tissue layers. The upper surface inside a tilted cup stays level in world coordinates, with a simple bound from the height of the low rim. There is no fluid dynamics, chewing, swallowing or contact-force model. Drink level and bite graphics never enter glucose or urine calculations. Those use event quantities and simulation minutes. A demonstration of a single reach takes seconds and can be played, paused or scrubbed independently.

Run `node tests/world_reach.cjs` to check the joints, table, free surface, contacts and gait compatibility. The test samples both resolutions for valid weights, 401 poses per object for joint and trajectory checks and 101 poses per object for surface checks. For those contact tests, the cup and snack are approximated by cylinders, the handle by a half torus and the apple by a sphere. A 2.5 mm tolerance on these shapes is an engineering regression limit. It gives no estimate of error relative to a real person's hand. Small intersections, especially between samples or at the skin folds of bent joints, remain possible. The motion study does not validate any of the rendered anatomy or physiology.

## Browser replay

Use `U` in the world to open or pause a single seated intake. Use the **Forecast** button or `J` for the wrist lab. The synthetic trial drives the renderer and generates an input stream at 10 Hz. Holding for half a second repeats the current observation five times. The tracker has no access to that command, the hidden phase, playback rate, future samples or final time. Errors on these synthetic trials are a demonstration only. The validation tab reports the frozen scores from held-out people.

**My data** accepts one trial in a local CSV file up to 64 KiB. Use the template header, a zero-based time column with 0.1 s spacing, and six finite marker coordinates in mm at each of 16–301 time points. The fixed origin is the initial right acromion. Positive axes point to the person's left, upwards and forwards. Use the midpoint of the radial and ulnar wrist markers and the lateral elbow. The file contains no identifier columns. Closing the lab releases its references to the input observations. No upload, persistent storage or weight update occurs. Manual exports remain on the device.

The local input drives the filtered phase of the reference character. Object, grip and anatomy remain those of the demo. Graphs, forecasts and errors use the original marker coordinates, before retargeting. The export includes the selected horizon for all origins with an observed target. The `eligible` field is 1 from 0.5 s onwards. The velocity baseline has no value at time zero. Each distance is a 3D Euclidean error in mm. One local trial is insufficient to measure population performance.

## Next test

Freeze this result. On a separate release, give identical history to a linear autoregressive model, a neural state-space model and this filtered system. Compare action-specific speed only with path only, both and neither. Include novel objects, variable starting distances and camera setups. Collect or locate genuine mid-reach goal changes, hand and object markers and a contact signal before attempting claims about interruptions. Assess forecast error, latency and coverage separately from loss of contact, joint limits and interpenetration in rendering. The present experiment is internal, retrospective and exploratory.
