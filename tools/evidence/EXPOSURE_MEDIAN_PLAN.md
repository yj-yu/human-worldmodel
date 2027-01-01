# Do two equal-area explanations have the same observed time pattern?

[Oral challenge setup](EXPOSURE_OGTT_PLAN.md) ·
[Source, Supplementary Figure S3](https://pmc-oa-opendata.s3.amazonaws.com/PMC13287472.1/41467_2026_71798_MOESM1_ESM.pdf)

The reported mean incremental glucose areas and our computed glucose
curves have been examined. Before viewing Figure S3 we have read its
caption. The red solid line denotes observed median glucose. Freeze
this check before extracting those lines.

1. From panels a and b read only the observed median lines. No
   patient-level points, fitted percentiles or reconstruction from the
   efficacy summaries. Report units, clock assumptions and ambiguity.
   Stop if the median or a time axis cannot be resolved. If different
   plausible origins remain, include both alignments. Archive numerical
   observations and coordinates only.
2. Use the calibrated one-minute histories without refitting any
   parameter. Compare the single-arm simulation with panel a. Against
   the combination in b compare exposure-only, clearance-only, the
   conditional insulin hypotheses and both solutions constrained to
   the combination area. Report the principal comparison of changing
   the net removal rate versus changing the effective appearance.
   Their largest predicted separation is 34.60 mg/dL at 47 minutes.
   The sign reverses between 109 and 110 minutes.
3. Use every 30 minutes through four hours after the glucose drink
   within support. Exclude time zero from MAE. Record the nearest
   pixel column or locally interpolate the median line within two
   horizontal pixels when necessary. Do not extrapolate. Separately
   compare absolute glucose, glucose increments from each series'
   starting value and changes in those increments between arms.
   Also report peak times on common support and a trapezoidal area
   of the increments. Check sensitivity to ±2 vertical pixels
   per observed ordinate, including the baseline. Report any switch
   in ranking or incompatibility of the reported summaries.
4. Medians are not arithmetic means. The integral of a median curve
   need not be the mean of the individual areas. The tiny sequential
   study supplies both calibration summaries and this separate endpoint.
   This is an internal shape diagnostic. Do not choose an absorption
   or disposal mechanism solely on this basis.
