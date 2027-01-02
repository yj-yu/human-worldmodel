# Separate finite candidate scarcity from the fitted history model

This follow-up was motivated by design-explicit.md. Its first run found
507 strict reversals for dysphasia with all other seven codes matched
and a minimum weight of 45% using age and sex, but none after adding
six history inputs, on the first seed. The corresponding second counts
were 517 and zero. The following calculation has not yet been run.

## Enumerate the distribution

Only for the history setting, exactly enumerate every combination of the
ten remaining ternary fields, including missing and unassessed codes.
For each fixed recipient, integrate the fitted five probabilities under
the conditional enrollment law. Check the generator probabilities and
outcome probabilities against direct computation, total mass, and the
forecast and outcome score against independent finite 256-candidate
runs for the two existing seeds. Retain age, sex, six recorded inputs
and treatment assignments. Keep the same 6,051 recipients and hospital
bootstrap as in the preceding analyses. All statements are conditional
on the two fitted components. Positive probability in the model alone
does not make a combination clinically credible.

## Compare availability with probability

Keep this exact integrated risk fixed. Focus on the strict reversal of
dysphasia while matching the seven other coded findings across all four
cases, requiring all eight assessed. Test the same minimum weights as
in the explicit analysis (positive, 25%, 45%). Compare feasibility in
the two finite banks against this risk and in the full model support.
Retain the earlier results where the target is the bank's own mean.

To distinguish rare from impossible choices, also calculate the event
probability under independent fresh candidates with a Poisson number
of draws of mean 64, 256, 1024 or 4096. Report the mean probability
over records and separately the support fraction. This sensitivity
calculation changes both the target and the draw count law. It is not
the exact event probability for fixed-size banks. Use independent
Poisson counts per possible case. Compute the probability of at least
one eligible pair for each side of a matched comparison, partitioning
on the last active distance in sorted order. Compare to exhaustive
subset enumeration in short sequences with ties and empty groups.
Check monotonicity in weight floor and draw intensity, and compare to
a direct matched comparison over the full support.
