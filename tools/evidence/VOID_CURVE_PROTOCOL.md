# Predicting a void's middle 90% from the released volume

This is a within-figure study for a whole-body animation. The result will be
descriptive. Its units of comparison are repeated sessions in **one** person.
A session left out of training is still from the same person, study, recording
system and figure. No diagnostics or normative or population claims.

## Known before fixing these comparisons

We have read [Almas, Dasdelen et al., J Clin Med 2024;13:2857](https://doi.org/10.3390/jcm13102857)
and inspected Figure 5. Its nine colors show large differences between voids
and the authors discuss peak rate in relation to volume. We have seen the axes
and colors, including the much smaller red curve. We have not integrated,
trained on or scored these curves. This is an analysis plan kept in Git,
without external preregistration. The diagram is an illustration selected by
the authors. It cannot give the distribution among the 93 repeat participants.

- Source is [versioned PMC PDF](https://pmc-oa-opendata.s3.amazonaws.com/PMC11122113.1/PMC11122113.1.pdf),
  SHA-256 `8b2e0b37d4a9f47450d933a41165c8bdde347dc487a46c9d517a759fa339bc1f`.
  Figure 5A and B occupy the upper part of image 286 on page 9. Derive
  numerical summaries and a pooled, time-warped template under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
  Do not include the source images, session dates, individual curves or
  private records in Git. Use abstract color names to audit the calculations.
- Read axes independently. Panel A has 0–70 seconds at pixel centers
  192.5–1010 and 0–60 mL/s at 671.5–133.5. Panel B has 0–70 seconds
  at 1304.5–2094.5 and 0–1000 mL at 674.5–136.5. Coordinates count
  from zero at top left. Extract each hue at 1 s resolution. Resolve
  occlusions within panel from the visible limbs by interpolation.
  Smooth the cumulative readings by monotone projection if needed.
  Document any repairs on visual evidence, independently of model error.
  Do not scale A to force agreement with B. A shared color identifies a
  session. Do not infer identity or ordering from the bottom panels.
- Check the graph reading by integrating A with trapezoids and comparing
  to B in mL. Report terminal discrepancies and timing. These panels
  describe the same measurements. Agreement is a consistency check, not
  independent validation. If a color cannot be paired or its readings are
  inconsistent, retain and flag it instead of optimizing the selection.
  Flag terminal disagreement over max(10 mL, 5% of panel B).
  Check estimates after excluding flagged curves as a sensitivity.

## Prediction target and comparators

Input at evaluation is **total released volume** V, read from the final
plateau of B. A simulator knows its scheduled volume at release. Observed
target is duration between **5% and 95%** of final volume in B (D in s).
A percentile is the first crossing with linear interpolation. This avoids
reliance on the marked recording start or on tiny tails. It differs from
both flow time and an uninterrupted void duration. Do not use the held-out
flow trace, Qmax, elapsed time or any other output to choose the prediction.

For each color, train on the other eight curves in A, using their integrated
volumes and durations only. Use equal weight per session. Leave-one-out
here permits learning from earlier and later visits. It is not online
forecasting.

1. Reference is the existing game (`hwm_home_uroflow.js`). Evaluate the
   analytic raised cosine with mean 11.47 mL/s, peak at 35% of active
   duration, no pause. Use its actual 5% to 95% interval.
2. Candidate is a square-root time scale, `D = median(D_i / √V_i) × √V`.
   This simple sublinear rule represents a possible rise in effective
   flow with volume. There is no exponent search.
3. Diagnostic controls are an unchanged training median duration, and
   linear scaling `D = median(D_i / V_i) × V`. Include all nine sessions,
   including the smallest. Report separately the sensitivity to restricting
   training and evaluation to V ≥ 150 mL. Do not substitute this result
   for the primary one.

Primary is the paired change in mean absolute error (candidate minus
reference, seconds). Report signed bias, each absolute error and count
improved. No confidence intervals from treating voids as independent
people. Quantify plot precision by shifting both panels' vertical zero by
±1 pixel, holding grid spacing fixed, clipping at zero, and repeating the
comparison. This is a digitization sensitivity check, not a sampling interval.

## Shape and playback

Condition separately on **known** 5% and 95% times. On the intervening
unit interval compare the fraction released in B to the mean normalized
cumulative curve derived from the other sessions in A, to the original
cosine restricted to its middle 90% and to a straight line. Average absolute
fraction error at 1% through 99% of elapsed interval per session, then over
sessions. Report percentage points. This isolates shape with timing supplied,
without implying prediction of instantaneous flow. Retain disappointing
results. No parameter or threshold will be chosen by these errors.

If extractable, use the full nine-session mean of aligned, normalized
cumulative curves as an optional visualization. The amplitude in the
app always comes from the simulated sample. Explain time scaling and
the two tails. Keep the empirical setting separate from the existing
illustrative choice. Do not change minute-level glucose, volume, bladder
mixing or trigger rules based on this experiment. A study against
individual held-out people with raw, paired clocks is still needed.
