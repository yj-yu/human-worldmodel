# What is the probability with exactly K fresh candidates?

Follow-up to design-enumeration.md. We saw that, for the 45% floor and
matching the seven other fields, 5,710 of 6,051 exact history forecasts
admit both pairs in the support. Independent Poisson sampling with mean
256 gives a mean probability of 0.00001132. With 256 draws in each of
two actual sets of banks the counts at the integrated target are 1 and
0. This motivates a calculation without a random bank size.

Condition on exactly 64, 256, 1024 or 4096 fresh candidates per record
from the same fitted conditional enrollment distribution. The primary
comparison is 256 candidates with a 45% floor. Keep the integrated
target from all 59,049 completions and the same three weight restrictions
and all matching conditions. Preserve the earlier own-mean results.
Keep paired hospital intervals and conditional probabilities separate.

Propagate joint probability generating functions for the event and
number of draws through the occupancy recursion. Use an equally spaced
sum on the unit circle to isolate each coefficient. Bound aliasing by
Poisson tails outside the spacing and any omitted terms using the mass
of irrelevant states. Check against direct sequence enumeration and
independent small real probability calculations, and repeat the filter
with changed spacing on a subsample. Report numerical bounds separately
from bootstrap variation. Compare with the Poisson calculation at the
same mean. This is a sensitivity analysis of the fitted law. The target
is not the realized mean of the new candidates.
