# Can the first void calibrate a duration for the next one?

Follow-up to [the nine-curve audit](VOID_CURVE.md). This is a same-study
check with a different endpoint. We have seen the plots, including low
rates, small volumes and repeated colors, and the single-person result.
No traces in the supplementary figure have been linked or scored yet.
Keep this plan in Git before any scoring. This is not a registered trial.

## Source and pairing

- [Almas, Dasdelen et al., J Clin Med 2024;13:2857](https://doi.org/10.3390/jcm13102857)
  [supplement](https://pmc-oa-opendata.s3.amazonaws.com/PMC11122113.1/jcm-13-02857-s001.zip),
  CC BY 4.0. Supplement PDF SHA-256
  `58d71be41d207847d218f1bf1ac4ebe000cdf5b83168636220a565d7f9549665`,
  p. 6, Figure S2. There are two panels per stratum, Q (average flow,
  mL/s) and V (volume, mL). Match anonymized line segments within a
  stratum by ink, relative horizontal position and connectivity only.
  No record linkage outside these four plots. Do not release dates,
  subject rows, source images or individual predictions.
- The female pair is primary since its embedded images are lossless.
  The male pair is secondary and conditional on legibility. The JPEGs
  contain more points, similar colors and crossings. Work only with
  traces identifiable in both panels. Markers must have matched temporal
  order, at least two distinct times, visibly connected lines and unique
  matches after horizontal axis calibration. Ignore ambiguous links, do
  not interpolate marker coordinates from a fitted timing rule.
- Freeze readings before scoring. Track the count of eligible plotted
  lines and markers, document ambiguities. Treat connected lines as
  units suggested by the figure. Their independence and completeness are
  unverified. The number of color series cannot be equated to the 93
  repeated participants in the text. No inference to a population and
  no comparison between strata of predictive ability. If a stratum
  has fewer than five legible series, omit scoring for it.

## Estimand

Let `D = V / Q` in seconds. Under the ICS definition of average flow this
represents active flow time. We cannot check the meter's averaging,
smoothing, censoring of low rates or pause handling from the figure.
Use "implied time" throughout. It differs from time to void, elapsed
duration and the central 90% duration of the preceding analysis. Positive,
finite V and Q are required. Conditioning on total released V approximates
a game where the amount to withdraw has already been specified. It is
not a forecast of the amount. The target contains the same volume as
the predictor, which can induce mathematical coupling.

For every line use the earliest point (V₀, Q₀) for calibration. At each
later plotted point give the methods only its V and this first observation.
Evaluate all later points without updating. Include the following rules.

1. Fixed rate from the game, `D = V / 11.47`.
2. Constant time from first calibration, `D = D₀`.
3. Constant rate from first calibration, `D = D₀ V / V₀`.
4. Candidate, `D = D₀ √(V/V₀)`.
5. Secondary learning check. Fit one exponent in
   `log(D/D₀) = β log(V/V₀)` to the other lines of the same stratum by
   least squares without intercept, each line having total weight one.
   No intercept, clipping, model search, identity terms or tuning. Use
   the fitted exponent unchanged on the omitted line. Do not train on
   the omitted line's later outcomes.

Average absolute time errors over later visits first, then over lines.
Primary comparison is the square-root candidate minus the first
constant time, in seconds. Report all errors, signed bias, number
of lines improved and the range of the primary difference after removing
one line at a time. Secondary metric is mean absolute log-ratio error,
robust to relative rather than absolute scaling. Include the aggregate
errors for implied rates `V/D` (mL/s). Avoid choosing an exponent by
these results.

## Sensitivities

- Restrict to V≥150 mL at both calibration and target. Preserve the
  original first observation. Exclude a line if its first point fails
  or it has no later eligible points. Retain the threshold result
  only with at least five eligible lines.
- Evaluate the second observation alone. Check that counting all later
  points did not create the entire result.
- Re-run with Q and V pixel coordinates translated by −1, 0 and +1
  pixel independently by axis, ensuring positivity. For the primary
  comparison also bound error differences allowing each coordinate
  to vary by one pixel separately. Include any corrections and retain
  the initial reading if a repair is made after scoring.
- Do not change the existing default from these data. A local, opt-in
  calibration may illustrate the alternative hypotheses, with clear
  separation of clock conventions and no storage of input values.

## Readings fixed before error calculation

With Poppler 25.03.0 the four embedded rasters are 1030 × 412 each. See
[the reader](void_repeat_source.py). The primary panels have 19 selected
polylines (57 markers, 38 later). We match dots by ink within 1.5 pixels
of the corresponding grid location. Two hues trace two distinct paths
each, with their assignments checked against the connections in both
panels. We left out a pair of nearly simultaneous observations and a
line with an obscured endpoint. Require at least 65% of each central
segment in each panel to agree with the ink direction. Exclude paths
where successive horizontal centers are within 1.5 pixels of each other.

The secondary JPEG reading is a **convenience subset** of six paths
(21 markers, 15 later). We inspected magnified panels, ranked local
luminance peaks, compared color, and examined line support, including
possible crossings and continuations. Similar blues led to different
continuations when checked against the volume plot. A lavender path had
a missing or overlaid marker. Other paths, including a possible long
gray line, had uncertain origins or ends. We kept six visually legible
paths with distinct beginnings and ends. This is human selection on
legibility, biased toward high contrast, bright foreground points and
isolated lines. It is not an exhaustive search. The long path contributes
eight later observations but gets the same weight as a two-point path.
The reader checks a maximum horizontal mismatch of 0.5 pixels after
transformation, at least 90% of each connection with visible ink, the
order, count and exact decoded JPEG pixels. These checks alone cannot
resolve two overlapping series. The counts describe the accepted
readings, without an inferred denominator or standard error.

No prediction errors have been computed on Figure S2 at this point.
