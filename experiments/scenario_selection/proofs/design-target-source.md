# Does sharing the sample matter for an exact explanation?

In the [first simulation](../report/sampling-check.json), changing from the integrated to the sample mean changed the set of banks admitting matched dysphasia pairs. Just one bank qualified at both targets at a 45% minimum numerical weight. There were 127 and 287 matches separately. This motivates a follow-up. It is an experiment on the fitted distribution, not additional evidence about patients.

## Design for independent draws

Repeat the fixed-size simulation once with a new PCG64 stream per history, using NumPy SeedSequence([8331247, row]) and otherwise the original order and model. Generate 2,048 banks of 256 at each of 6,051 records. Work in disjoint pairs of consecutive banks within a record. For each bank search an identical set of candidates at each of three targets.

* Integrated uses the mean risk over all 59,049 states with the fitted probabilities.
* Own uses the sample mean of the 256 cases in the bank.
* Other uses the sample mean of the other bank in its pair.

The random targets have exactly the same empirical distribution at every record. Only the link between candidates and their target changes. The paired difference Own minus Other checks dependence on the bank itself. Other minus Integrated measures sensitivity to a noisy target, averaging over that noise. No outcome observations or changes to the fitted model enter.

The primary floor remains 45%. Also report a 25% floor and any strictly positive weights. Count qualifying banks, intersections and all eight subsets of successes. Average over banks at each record, then uniformly over the same records. Report expected counts and standard deviations from the integrated calculation for the first column only. Use signed differences in counts, accompanied by Monte Carlo standard errors estimated from the sample variance of the independent two-bank blocks **within each record**. These errors concern random generation for a fixed list of patients. There is no inference for a population of hospitals.

In the same trial measure absolute risk errors and the change in overlap at the two looser floors. The follow-up is exploratory. Keep all outcomes regardless of sign or precision. Do not change cutoffs or seeds after running the check.
