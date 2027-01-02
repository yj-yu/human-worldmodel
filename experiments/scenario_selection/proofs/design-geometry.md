# Wording controls after observing the original results

Use both original seeds and the original three embedding exports. This is a post-hoc analysis.
First decompose the candidate score into the mean similarity to all 256 binary profiles
(equally likely) and a remainder due to the nonuniform reference bank. Remove the first
term without renormalizing any features. This equalizes scores under the artificial balanced
bank. It changes the utility. It cannot be described as a free gain. Compare selection,
cross-language disagreement, order sensitivity, switches, shift and actual regret in the
original cosine units. Do not tune an interpolation or pick the lower disagreement as the
primary definition. Consider both the complete and positive-only templates.
For unit vectors, separately compute an unavoidable loss of expected pairwise cosine
distance whenever a selector keeps at least 90% of its own gain over a uniform draw in
one language. Use both complete templates (English, Korean) and both orders. This is a
lower bound on lost dispersion, not a new agreement guarantee.
For interpretation of changes as we match all eight marginals or the 28 pair frequencies,
measure the mean squared residual of the candidate-score function on the full binary grid
(not a sample or fit of embeddings) after all 8 and then 8+28 terms. Measure scoring
variation on the complete grid and count contributions by interaction order. Do not assume
the uniform full grid is the clinical distribution. Use the original cluster bootstrap.
