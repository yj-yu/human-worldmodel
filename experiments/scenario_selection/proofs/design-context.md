# Sensitivity to how plausible examinations are generated

Exploratory. We have inspected the original stroke, SUPPORT2, wording,
centering, full-vector and shared-pair results. We have not computed this
stroke stress test. Keep the original reported results even if the new
numbers are unfavorable. There is no new population or model fit here.

## Keep the targets fixed

Use both saved seeds, all 6,051 held-out IST records with known status,
the same hospital split, 256 candidates, original outcome models,
assignments and eight finding codes. Use three sources of candidates.

1. Regenerate the reference banks from age and recorded sex.
2. Reveal the first eight fields in fitted order (the existing history
   prefix). Use the exact same uniform variates. All eight text fields
   are still hidden.
3. Keep only age and recorded sex. Use all 256 closest development
   records of the same recorded sex by absolute age difference, sampling
   without replacement. Break equal distances by a randomly shuffled
   priority over development rows, fixed across recipients within seed.
   Copy the remaining fields jointly and keep recipient age, sex and
   randomized assignments. Never use source or recipient outcomes for
   matching. Never release case-level data, source indices or vectors.
   A second draw changes only which tied donors enter the set.

## Measurements

For each source and seed report the number of distinct eight-bit profiles,
the proportion of recipients whose exact held-out profile is available, the
mean Brier score of the eight bank frequencies against the hidden codes,
the Brier score for six-month death or dependence using the bank average
and the shift in impaired consciousness under nearest-risk selection.
Compute strict reversals and those with a 45% minimum weight. Compute
separate sharp weighted ranges at fixed five-way forecast for the eight
findings. Primary contrasts are dysphasia and impaired consciousness.
Do not confuse a pair with a distribution over up to five candidates.

For all three neural exports keep the complete forward forms. Compare
language changes, uniform-profile centering, the frequency of the zero
code and minimum shared-case regret with no, first and second moment
constraints. Recompute the excess over randomly reassigned profiles. Keep
the same paired resampling of hospitals and report comparisons as
conditional on the fitted bank construction. Count conditional code ties
and do not round before differencing. Reusing these records checks
sensitivity, not external validity. A donor bank cannot guarantee a
physiologically plausible examination for a specific recipient.
