# Gait lab — a stride on a treadmill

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
