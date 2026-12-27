# Can four optical signals anticipate blood lactate at the next cycling stage?

Analysis plan recorded before fitting models or calculating errors. This is exploratory work with existing public data. We have inspected the papers, columns, initial rows, signal ranges and gaps, participant and stage counts, availability of the windows below, and overlap between releases. The plan is a repository time stamp. There is no external registration or independent test cohort.

## Target and source

Use only [Sendra-Perez, Priego-Quesada & Encarnación-Martínez, Mendeley Data v1](https://doi.org/10.17632/dhyns2xhpy.1) (CC BY 4.0), workbook SHA-256 `531564ff51b1691bd2f91a81b35fb92affdaf593ba3da304cbd6dfaf34e6363b`. See the [measurement study](https://doi.org/10.1088/1361-6579/ad1457) and [companion protocol](https://doi.org/10.1007/s00421-024-05593-1). The [bilateral data](https://doi.org/10.17632/xp5s77y7zj.2) contain overlapping raw signals. We will not use other releases for fitting or independent validation.

At the end of stage k, estimate the earlobe blood lactate concentration (mmol/L) at the end of stage k + 1, conditional on a recorded next sample. Samples taken in the closing 30 s of a stage allow a roughly three-minute forecast, without exact draw times. Start at k = 2 (1.5 W/kg) and stop at k = 6 (3.5 W/kg). The targets span 2 to 4 W/kg in 0.5 W/kg steps. Each step lasts 3 min. There are 26 participants and 117 candidate transitions. Higher targets each have fewer than ten participants. No prediction of continuing, exhaustion, thresholds or responses to a different sequence.

## Measurement rules

- Use the instantaneous `SmO2` column for dominant-side vastus lateralis (VL), biceps femoris (BF), medial gastrocnemius (GM) and tibialis anterior (TA). Do not use the release's smoothed, sign-reversed or warm-up-normalized channels. Some step 1 labels recur well after warm-up.
- Use each probe's first step 2 sample as a clock origin. The four clocks need not agree. Assign relative seconds by rounding Excel time to the nearest second, then subtracting the origin and 180 × (stage − 2). Retain only the stated stage and the interval [108, 168) s. Require at least 24 of about 30 samples per window. Preserve device zeros. Use the arithmetic mean.
- Each site contributes two features, current minus warm-up and current minus preceding stage, both in percentage points. No information after stage k can enter a predictor, including final power, relative time to failure, subject identity or total number of samples. Score complete matched rows for all models. Show losses and counts. No interpolation.
- For a sensitivity analysis repeat the primary pair on the same rules using [48, 108) s. This tests earlier availability, including separation from the source blood draw. Require matched rows within this analysis.

## Estimation

Hold out one person at a time, across all intensities. Fit on all remaining eligible transitions with unit row weights. Use separate training means at each target intensity for the outcome and each feature. Regress the centered outcome on the centered features after dividing each by its training root mean square across rows (drop constant features). Use ridge with objective sum of squared residuals plus 20 times sum of squared slopes. Add the training outcome mean for the target intensity back to each prediction. No hyperparameter search, post hoc clipping or choice of muscle.

Primary comparison is the eight optical features against a training mean by power alone. Also report a training median by power, VL alone, the two equal-weight four-site averages, the latest blood value carried forward, that value plus the training mean increment at this intensity, and ridge using current blood and its change from the preceding sample, with and without the eight optical features. This last pair asks whether local information still helps when recent blood values are available.

## Reporting

Average absolute error within participant then across participants. Report the paired change (optical minus comparator), counts improved, and descriptive error by target power. For the primary comparison give a 95% percentile interval from 10,000 bootstrap resamples of 26 people with replacement (NumPy default_rng, seed 261803). Refit each time with bootstrap multiplicities. Hold out **all copies** of each tested person. Omit a resample if a required target has no training person. Report omitted counts. Other comparisons and sensitivity checks are descriptive. A lower primary error alone cannot establish superiority to simpler sensors, clinical accuracy or transportability.

Publish aggregate results and reproducible code only. The body view can show measured cohort distributions for this protocol. Do not translate a simulated whole-body oxygen uptake into individual muscle saturation, turn a cohort average into a sensor reading or deploy this small-sample lactate predictor for personal use.
