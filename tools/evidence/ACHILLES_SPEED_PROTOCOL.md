# Can the same one-number rule transfer between walking speeds?

## Scope locked before scoring

This internal analysis follows the [original plan](ACHILLES_PROTOCOL.md) and the [12-week result](ACHILLES.md). We ask whether a single measurement of estimated Achilles force at a slow walk helps predict the same person's stance profile at ordinary walking speed. This is a different laboratory, target and force estimation method. The question concerns **speed transfer within a session**, not independent replication of future-visit prediction.

We know the methods, group summaries and rounded speeds in [Kharazi et al. (2023)](https://doi.org/10.3390/biology12060872), including the reported drop in peak force near transition. We inspected the [Figshare v4](https://doi.org/10.6084/m9.figshare.21075907.v4) field names, trial labels, record lengths, ID overlap and finite-value flags. We have not inspected individual amplitudes, fit coefficients, speed contrasts, interpolated signals or prediction scores. There is no external study registration. The same measured participant-specific force–elongation relationship contributes to the force estimates in all conditions. Cross-condition predictability could partly reflect that shared calibration.

## Sample and transformation

Use these CC BY 4.0 files, also present under identical file IDs and checksums in v3 cited by the journal. Keep the source files and participant codes outside the repository. Publish aggregate statistics only.

| File and role | Figshare ID | SHA-256 |
| --- | --- | --- |
| slow_walk.mat, source | 37395001 | `757b49dee88961d4f011454f73d0d401e6fcf2939cc6079ce3b27989da04849a` |
| normal_walk.mat, target | 37395004 | `127e32ae30626fb4a52428c2cf3c0b7655fde91e458125c1c5758331fd4f0c74` |
| walk_seven.mat, interpolation diagnostic only | 37395007 | `55e93442873aff36047b8c5a470be404fed9405a31b9e0badfe58f10ed2733e8` |

- Use `Elaborated.Participants` for exact one-to-one pairing after trimming whitespace. The article reports 15 participants, but there are 14 unique IDs at the slower condition and 15 at the other two. The common set has 14. Exclude a whole participant if a required curve is missing or non-finite. Do not impute a missing slow walk.
- Use the original 250 Hz stance averages `Force_avg_s`, `AT_length_avg_s`, `AT_strain_avg_s` and, if present, `Strain_energy_avg_s`. Verify units against the paper, dataset notes and internal identities before interpreting results. Map the first and last samples to 0% and 100% of stance. Interpolate linearly onto **101 inclusive points**. Use the maximum of the resampled profile even for the source. Do not align individual peaks. Report first-sample-referenced lengths separately from strains referenced to relaxed length at 20° plantarflexion.
- Treat file labels 2.5 and 5 as km/h. These agree with slow and preferred group speeds of 0.7 and 1.4 m/s after rounding. The third file label says 7.2w, consistent with the paper's 2.0 m/s transition, while the landing-page description says 2.5 m/s. Omit that condition from all primary comparisons and displayed measurements. Use 7.2 km/h only for the labelled sensitivity check below. Ignore individual maximum speed.

## Primary score and release gate

For every participant, withhold all their data at all speeds from the training set. Compute the target-speed mean curve `b(t)` and the source-speed mean of individual peaks `m` on other participants only. Supply the held-out person's **source** peak `x`. The locked primary prediction is `b(t) × (1 + x/m)/2`. Compare with `b(t)` alone, using each person's mean absolute error (MAE) over 101 target samples, then the arithmetic mean over people. Use N and retain signed values. Also evaluate absolute error in peak magnitude and peak time, taking the first maximum. Apply exactly the three thresholds from the original work for an optional speed-transfer adjustment.

1. At least 10% reduction in mean curve MAE.
2. Upper 97.5th percentile below zero for the candidate-minus-template mean paired error difference. Resample participants with replacement 10,000 times using NumPy default_rng(251221), holding fold predictions fixed. State the limits of this interval.
3. Peak magnitude MAE no higher than the target template.

Only enable the adjustment if all three tests pass, for 2.5 → 5 km/h in the observed integer source-peak range. Avoid transfer between measurement protocols. Any sliders must clearly distinguish measured group references from conditional force estimates. No tuning on these scores.

## Secondary analyses

- Compare full amplitude scaling, the unchanged individual source profile, source profile plus the mean target-minus-source change of the other people, and the earlier ridge rule with fixed penalty 3 trained on source peaks and target profiles. Reverse the source and target and rerun. Report all approaches, regardless of rank.
- Test whether individual pairing matters for the primary contrast. Randomly permute source records across people 9,999 times with default_rng(251222) and recompute all denominators and held-out primary scores within each permutation. Report the fraction with reduction at least as large as observed, adding one to numerator and denominator. This is conditional on exchangeability of participant records. It cannot distinguish biology from shared instrument calibration.
- Repeat the primary calculation with peak **strain** as the input and the strain profile as the target. Report this comparison separately. Estimate the paired change in mean peak force and counts of individual increases and decreases. Report the stance duration and phase of the peak of the mean curve. Inspect repeat curves and compare source and target summaries against paper Tables 1–3.
- To check whether a continuous speed slider is supportable, hold out the whole middle condition. For each withheld person compare the linear mixture at 5 km/h of the other participants' 2.5 and 7.2 km/h means to each endpoint template, and to the template trained directly on the other participants at 5 km/h. Report force MAE and error in peak time. Only consider speed interpolation if it beats *both* endpoints by at least 10% in mean curve MAE and comes within 10% of the direct template. Even a pass would only support an illustrative interpolation. The study design does not validate every intermediate speed.
- Any additional diagnostic is post hoc. Clinical inference, training advice, extrapolation to running and pooling with the inverse-dynamics 12-week study are out of scope.
