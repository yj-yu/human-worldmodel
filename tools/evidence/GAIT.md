# Gait lab — a stride on a treadmill

See [Achilles tendon during level walking](ACHILLES.md) for the separate ultrasound and force reference aligned to the right stance interval.

## Analysis plan and scope

This page follows the cadence and late-bout oxygen work in
[WALKING.md](WALKING.md). It concerns movement *within* one stride.
One stride runs from a right foot event to the next on the same side.
The lab uses public, de-identified measurements from multiple people.
The model is a reference anatomy, with dimensions independent of those people.

### Event timing check

We use a kinematic landmark inspired by [Zeni, Richards & Higginson](https://doi.org/10.1016/j.gaitpost.2007.07.007).
Their method compares the heel and forefoot to the sacrum. See
[Vancanneyt et al., Table 1](https://doi.org/10.1186/s12984-025-01544-9).
The inertial data have ankle centres and ball-of-foot positions. We use
the maximum forward excursion of the right **ankle** relative to the pelvis
and minimum excursion of the right forefoot. Contact timing inferred from
different sensors or sites can differ by systematic offsets and between
participants. See [Zahradka et al.](https://doi.org/10.3390/s20185272),
[Gottlieb et al.](https://doi.org/10.3390/s20216331) and
[Zampier et al.](https://doi.org/10.3390/s25247652).
We evaluate both the raw rule and one constant phase offset per event.

The exploratory checks on the [Khalifa University dataset](https://doi.org/10.13026/r0ea-7161)
showed similar cadence but stance longer by about 6 percentage points
when measured between the kinematic landmarks instead of force crossings.
The treadmill recording was started manually. Even though the other
sensors shared a trigger, we cannot measure individual contact timing
error against the belt on a common clock in those files.

For this reason we use another study with simultaneous markers and forces.
[Fukuchi, Fukuchi & Duarte 2018](https://doi.org/10.7717/peerj.4640) describes
42 participants. We use [Figshare release 6](https://doi.org/10.6084/m9.figshare.5722711.v6)
with 51 people, including additional older adults. Both this release and
the Khalifa University data (Katmah et al. 2026) are provided under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We derive group
summaries, with transformations described here. We checked file layout,
axis signs, inclusion counts and a few raw samples before fixing the
following protocol. We had not estimated the Brazilian timing errors.

1. Use treadmill files explicitly reporting no use of the rails at
   0.45–1.05 m/s. Use the published age groups. Odd-numbered young IDs
   for fitting the correction (12 people and 39 trials before signal checks),
   even-numbered young IDs (12 and 39) and all eligible older adults (14 and
   48) for two tests. Avoid pooling strides across participants.
2. Use the right lateral malleolus, midpoint of the first and fifth
   metatarsal markers, and mean greater trochanter position as an optical
   approximation. Use the laboratory forward X axis and vertical Fy.
   Check side by ankle and contact centre Z. Treat row zero of each file
   as simultaneous. Sampling is 150 Hz for markers and 300 Hz for force.
   No optimization of time lag. Subject to at least frame-scale uncertainty.
3. Estimate right contacts at 5% of measured mass × 9.80665 after
   zero-phase low-pass filtering at 20 Hz. Use the force quality and
   stride limits of the [cadence check](WALKING.md). Omit the first
   and last second here because these recordings are shorter. Filter
   kinematics at 6 Hz, fourth-order Butterworth in both directions.
   Separate ankle maxima by at least 0.68 s at prominence ≥0.15 m.
   Retain strides of 0.75–2.8 s with proxy stance 45–85% of stride.
4. Retain at least 8 one-to-one complete stride pairs in each trial.
   Match consecutive ankle maxima to the nearest force onsets when
   both are within a quarter of the corresponding force stride and
   the same complete stride is identified. Report counts for attrition.
   Define errors as landmark time minus force time. Fit one correction
   per event by taking median signed error as a fraction of the
   kinematic stride within each person, then median across training
   participants. Subtract that fraction times each observed stride length
   in seconds. A positive correction moves an event earlier.
5. Evaluate initial contact, final contact and stance fraction separately.
   Average absolute errors and signed errors per person over their matched
   strides and then equally over participants. Show differences in MAE and
   95% intervals from 10,000 paired subject resamples at fixed calibration.
   These intervals omit fitting uncertainty and are descriptive.
   A secondary, uncalibrated check uses the optical heel maximum. Do not
   select thresholds by test error. Even if errors improve in both groups,
   optical markers are proxies for inertial positions. The timing study
   cannot establish absolute alignment in the inertial data.
6. The only quantity transferred between studies is a timing offset.
   Check the effect on mean stance duration in independent recordings.
   The two sensors' phases and the uncertainty in their timing must be
   explicit in the interface. The lab must not infer clinical gait quality,
   muscle strength or joint force from these references.

### Timing results

The first pass requires complete, finite marker columns for the entire
trial. We rejected zero or missing marker coordinates (2 of 39 fitting,
4 of 39 young test and 18 of 48 older test trials). Two further older
trials fell outside the mean body weight criterion. The force quality
rules are applied before pairing. We matched 723 of 724 force strides
from 37 fitting trials and 12 people. The kinematic start came early by
0.0264694 cycles and the forefoot minimum late by 0.0366071 cycles in the
fitted medians. The correction adds 2.64694% of stride duration to the
initial contact estimate and subtracts 3.66071% from the final estimate.
The corresponding stance estimate falls by 6.30765 percentage points (pp).

| Group and endpoint | Raw MAE | Corrected MAE | Signed error after adjustment | 95% interval on MAE change |
| --- | ---: | ---: | ---: | ---: |
| Young test, initial (ms) | 44.17 | 17.16 | −9.43 | −31.27 to −21.61 |
| Young test, final (ms) | 50.10 | 8.90 | +2.04 | −45.01 to −37.13 |
| Young test, stance (pp) | 7.08 | 1.35 | +0.77 | −6.00 to −5.44 |
| Older test, initial (ms) | 48.74 | 27.12 | −16.01 | −29.39 to −12.65 |
| Older test, final (ms) | 55.84 | 12.78 | +10.59 | −46.71 to −39.11 |
| Older test, stance (pp) | 7.94 | 2.26 | +1.63 | −6.08 to −5.28 |

The two tests use 712 of 713 force strides from 11 people / 35 trials
and 602 of 602 from 9 people / 28 trials. The initial error decreased
in all 11 young and in 8 of 9 older people. The raw heel comparator had
initial MAEs of 44.15 and 49.40 ms. These are **our** operational
definitions including filtering, proxies and thresholds. They should not
be attributed to Zeni or the source investigators.

Since more older trials had incomplete marker trajectories, we also
ran a post hoc sensitivity analysis. We linearly interpolated internal
gaps of at most 15 samples (100 ms), kept the same correction and
reapplied force quality checks. For the young test group (12 people,
39 trials, 801 matched strides), initial MAE changed from 43.74 to
16.83 ms and stance MAE from 7.01 to 1.31 pp. For the older test group
(10 people, 31 trials, 662 strides), initial MAE changed from 47.71 to
25.10 ms and stance MAE from 7.88 to 2.15 pp. Five older trials retained
marker gaps and 12 failed the mean force check. Exclusions limit
generalization, especially when participants rely on hand support.

### Reproduction

Use Python 3.12 with NumPy, pandas and SciPy. Download to an empty
directory outside the repository. The script checks the SHA-256 of both
files and reads only the relevant text members inside the ZIP. The output
contains aggregate statistics.

```sh
tools=/absolute/path/to/human-worldmodel/tools/evidence
curl -fL https://ndownloader.figshare.com/files/68194516 -o WBDSascii.zip
curl -fL https://ndownloader.figshare.com/files/68504641 -o WBDSinfo.csv
python "$tools/gait_timing.py" . --check
```

## Reference movement, EMG and belt profiles

[Katmah et al., PhysioNet v1.0.0](https://physionet.org/content/multimodal-gait-dataset/1.0.0/),
[DOI 10.13026/r0ea-7161](https://doi.org/10.13026/r0ea-7161),
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The study
enrolled 59 healthy adults. The processed profiles represent recordings at
0.5, 0.75 and 1.0 m/s on a level treadmill. Data exploration informed these
quality screens and the choice to check timing against a second dataset.

| Speed | Motion people / strides | EMG people / strides | Force people / strides | Motion / force cadence | Adjusted / force stance |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1.8 km/h | 56 / 2,000 | 52 / 1,837 | 57 / 2,012 | 80.97 / 81.06 | 65.92 / 66.17% |
| 2.7 km/h | 55 / 2,310 | 53 / 2,226 | 55 / 2,300 | 95.61 / 95.77 | 63.11 / 63.47% |
| 3.6 km/h | 54 / 2,548 | 50 / 2,357 | 55 / 2,593 | 107.13 / 107.28 | 60.94 / 61.63% |

Records overlap across speed groups. Each measurement is summarized per
person first. Phase runs from 0 to 99% and wraps at 100%. Linear
interpolation evaluates the native traces at each phase. This sampling
grid adds no temporal resolution. Initial contact is on the right.

- **Motion**. Xsens MVN Awinda at 60 Hz. Three tables per trial provide
  segment positions, quaternions (scalar first) and ZXY joint angles.
  Use global vertical and the mean right-to-left hip direction to get a
  fixed horizontal heading. Discard if the hips deviate by >30° from the
  mean heading or the mean anterior projection of the ankle-to-forefoot
  vector is ≤5 cm. This rejects 5 of 170 files. Apply the timing landmarks
  above excluding the first and last 3 seconds. Require ≥12 cycles.
  The adjusted cycle grid advances by 2.64694% from each ankle maximum,
  with each right stride retaining its own duration.
- **Joint signals**. We report means and interquartile ranges over
  participants' stride-averaged hip and knee flexion and ankle dorsiflexion
  in degrees. The anatomical renderer uses a separate set of segment
  inclinations, pelvis and shoulder rotation, trunk lean and foot pitch.
  For these display trajectories we take the median of each person's
  stride mean. A third-order 0.3 Hz high-pass with zero phase removes
  drift in the motion of the hip midpoint. Durations and mean stance
  fractions are aggregated separately.
- **Muscle signals**. Of 169 surface EMG files, 164 have a matching
  inertial trial before quality screening. Use the 12 mean absolute
  voltage channels at the supplied timestamps (62.31 ms spacing).
  Exclude zero padding. Require the first positive row within 150 ms of
  start, no internal gap >70 ms and last valid time within 600 ms of the
  inertial trial duration. Four fail timing after the movement screen.
  The acquisition uses a shared trigger. Residual latency and the MAV
  window reference are unknown.
- For each channel separately divide by the 95th percentile during that
  trial, excluding 3 s from each end. Report the median of each person's
  median stride profile and between-person quartiles, in % of that
  channel's reference. We also retain the group median in µV, computed
  separately. This scaling cannot compare contractile force between
  muscles, speeds or people. Tissue depth, noise and crosstalk affect
  surface measurements. [Akl et al.](https://doi.org/10.3390/s21030677)
  describe variability in co-activation at different speeds.
- **Timing sensitivity**. Shift each EMG timestamp by half a sample in
  either direction (31.15 ms) and recompute the group profile. The
  absolute circular displacement of the maximum is ≤5 percentage points
  except for the left tibialis anterior at 1.8 km/h. Two regions compete
  for its maximum and a small shift moves it by 29 points. This check
  illustrates how ambiguous the timing of a single maximum can be.
- **Belts**. As in [cadence](WALKING.md), use the two vertical force
  channels at 1 kHz, oriented right first in the output. Force has a
  separate right threshold crossing as phase zero. Body weight percentage
  uses reported mass. Small negative values after filtering remain in
  the signal. The data describe external forces, with no joint loading
  or muscle force inferred. We retain both sides on the right stride
  clock. The left side has no assumed 50% shift.

For recordings with **both** motion and force (55 adults, 159 matched
trials) the MAE between cadence estimates was 0.064 steps/min. Applying
the optical timing correction to kinematic stance duration reduced
trial-mean MAE from 5.93 to 1.04 pp, with bias −0.38 pp and 54 of 55
people improving. The bootstrap 95% interval for the MAE difference was
[−5.28, −4.46] pp. Average over each person's speeds before taking the
group mean. This is an exploratory transfer check. The manual start
prevents verifying individual contact instants or comparing EMG latency
to force development in this dataset.

Use a separate temporary folder with at least 6 GB for the source files.
`walk_sources.py` verifies the PhysioNet manifest. Processing streams the
inertial archive, checks the exact field order and exports only aggregates.

```sh
python "$tools/walk_sources.py" gait --motion --force-plates
python "$tools/gait_cycle.py" gait --check
```

## Mapping motion to the 3D reference body

The reference anatomy keeps the dimensions of the BodyParts3D mesh.
`hwm_gait_rig.js` uses 17 rigid transforms for the pelvis, upper trunk,
head, two six-segment limbs (thigh, shank, foot, toes, upper arm and
forearm on each side) and two patellae. Bone labels assign rigid
transforms. Nearby soft tissue uses a normalized blend of up to three
dual quaternions. Shoulder, elbow, hip, knee, ankle and toe pivots are
approximations in this mesh's coordinates. The same bindings drive the
WebGL 2 shader, the software renderer and the 12 muscle callouts.

The renderer smooths the 100-sample periodic traces with weights
[1, 4, 6, 4, 1] / 16. During stance the lowest samples of each sole
travel with the belt at the selected speed. A two-link inverse kinematics
solve preserves the femur and shank lengths while adjusting the pelvis
in double support. The swing foot has a small clearance constraint.
The **display** assumes the left contact happens half a stride later.
All measured curves preserve the original right-side time reference,
including the contralateral channels. The display uses a simplified
knee pole and foot heading. Soft-tissue sliding, deformable contact,
internal forces, and identities of the individual walkers are unavailable.

`node tests/world_gait.cjs` compares the resulting 3D knee bend with
the plotted group joint angle at 100 phases per side and speed. The
mean absolute discrepancies range from 0.4° to 0.6° with maxima under
3°. At 400 instants per speed, skin penetrates the horizontal plane by
less than 0.15 mm and the lowest point of each supporting foot is within
1.5 mm of the plane. These are rendering checks. They cannot determine
how accurately the animation represents a particular person's anatomy,
motion or muscle activation.
