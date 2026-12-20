# Level walking and the gait cycle

## Analysis fixed before evaluating other age groups

Development data are the [CADENCE-Adults study of 21–40-year-olds](https://doi.org/10.1186/s12966-019-0769-6),
Tudor-Locke et al. 2019, Additional file 2. Horizontal treadmill only.
Trained observers counted steps for five minutes with video backup.
A Jaeger Oxycon Mobile supplied oxygen uptake averaged from 2:45 to 4:45
of each bout. Bouts used a 2 min break and progressive speeds, with stopping
criteria. Faster speeds represent fewer and potentially fitter walkers.

We use complete bouts at 1 to 4 mph inclusive, multiplied by 1.609344
for km/h. The fit includes 507 bouts from 76 people. Each person's bouts
together have weight one, without adjustment by sex, mass or fitness.
Model choices were explored on this cohort only. `Dynamics.levelWalk`
is the implementation of record. The interface bounds of 1.6 to 6.5 km/h
include slight rounding at each end. Both models require walking and
are undefined at rest.

- **Cadence** in steps/min. Least squares on log cadence against a constant,
  x, x² and log(height in cm / 170), with x = log(speed in km/h / 4).
  Primary comparison against the same class without height.
  The speed-only fit is exp(4.657365212 + 0.433099863 x − 0.063650390 x²).
  A fixed step length of 0.362232568 × height (mean training ratio with
  equal participant weights) is a secondary reference.
- **Oxygen uptake** in mL/kg/min. Least squares on gross late-bout oxygen
  uptake against a constant, v² and v³, with v in km/h. Primary comparison
  against the existing ACSM level walking demand, 3.5 + 0.1 × speed in m/min.
  At low and high speeds this is an extrapolation of the ACSM rule.
  We do not fit an age effect. This curve does not model the transitions
  between bouts.

We will evaluate the unchanged rules separately in the [41–60](https://doi.org/10.1186/s12966-020-01045-z)
and [61–85](https://doi.org/10.1186/s12966-021-01199-4) cohorts with the
same inclusion criteria. Primary older sample restricted to age ≤80 to
match the Studio. Report the full older sample as sensitivity. The data
sets share a protocol, so this checks age transfer within one study.
The [21–60 analysis](https://doi.org/10.1186/s12966-021-01096-w)
overlaps the first two cohorts. Its [abstract correction](https://doi.org/10.1186/s12966-022-01295-z)
concerns intensity thresholds. Neither is a new test cohort.

Report observed mean, model bias (estimate minus observation), mean
absolute error (MAE), change in MAE against the primary comparison and
number improved. Average within person, then across people. Use 10,000
paired bootstrap resamples of people with seed 20261220 for the 95%
percentile interval on change. Speed-specific summaries include counts
and retain thin strata in the audit. This is a comparison of estimates
for healthy adults on a level treadmill, with substantial variation
between people.

## Independent motion and force measurements

The [Khalifa University treadmill dataset](https://physionet.org/content/multimodal-gait-dataset/1.0.0/)
(Katmah et al. 2026, DOI 10.13026/r0ea-7161) provides three lower speeds
and an additional check on cadence. Force plate channels, file lengths,
motion ranges and sample traces were inspected before fixing this
protocol. Cadence has not been used to fit or select the above equations.
The source contains no oxygen uptake outcome.

For the cadence error analysis, use three scheduled speeds of 0.5, 0.75
and 1.0 m/s. Count complete right strides using vertical force from the
right belt, identified by the header. Discard files without that header,
nonfinite measurements, implausible total vertical force (mean outside
80–120% of reported body weight or coefficient of variation above 30%)
and a left share outside 35–65%. Omit the first and last 3 s. Use a
zero-phase low pass at 20 Hz and a 5% body weight threshold, accepting
only strides between 0.75 and 2.8 s with stance 45–85%, and requiring
at least 12 strides. Estimate steps per minute as 120 divided by the
mean accepted right stride duration in seconds. Compare the locked rules
as above. This is an inferred reference, unlike the observed counts in
CADENCE-Adults. Report sensitivity to choice of belt. Do not synchronize
pressure traces to EMG samples by row number. The treadmill was started
manually while EMG and inertial measurements used a trigger.

Only cohort summaries and estimates are intended for Studio. All source
records remain outside the distributable files. The four source data sets
use [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
