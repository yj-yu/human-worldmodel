# What do all five outcome probabilities identify?

Exploratory extension of design-joint.md. We have seen the scalar-risk reversals on both banks,
and the language experiments, but have not run the following computation on IST. Reuse the
same frozen masks, fits, banks and two seeds.

Replace the scalar forecast with every entry in the five-way fitted outcome vector in the
synthetic stroke replay. Use their unrounded bank averages. For each of the eight positive
flags in the English/Korean study, find the sharp lower and upper frequency in any
distribution over the candidates that preserves that forecast componentwise. These are
weighted frequencies. There is no display-size limit or weight floor. By a basic feasible
solution, each endpoint needs at most five candidates. Compare with matching the scalar
risk alone. Show mean endpoints and widths, and count simultaneous access to endpoints zero
and one for the same indicator in the same bank. Show how numerical tolerance affects counts
and use primal/dual checks on the original scale. Compute hospital-cluster intervals as
elsewhere. Include controls where the feature is in the linear span of the known scores.
The two banks reuse the same test people. No finding is a patient-level uncertainty bound.
