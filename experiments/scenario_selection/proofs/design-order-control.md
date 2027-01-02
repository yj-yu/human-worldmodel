# Does averaging order-specific utilities preserve information about the bank?

A follow-up to design-positions.md. We observed that the initial E5
quantized run gives 80.78% total variation across languages for the
eight matched complete orders and 24.84% when averaging their kernels
first. We have seen the centering and permutation results on the original
wording. The following reassignment check on balanced orders is new.

Compare paired to randomly reassigned outputs. For a single order drawn
uniformly, use the same order for the two languages and hold it fixed
while assigning Korean outputs to other recipients. Average over orders.
For the ensemble, average kernels first and choose once for each language.
Use independent tie choices for these agreement rates.

Measure the paired agreement, the exact expectation under permutation
including fixed points, and the difference. Compare the difference
between policies with a paired hospital bootstrap, recomputing pooled
frequencies each time. Also report the probability of both readers seeing
the empty code, the largest pooled profile share and average absolute
mismatch with the withheld eight binary codes for each language. Apply
this check to both syntaxes, all three encoder exports, and both sets of
banks. Keep the original results. The shuffled contrast can measure
dependence on a shared synthetic bank, even in the absence of useful
personalization. Make no inference about patient relevance from that
contrast alone.
