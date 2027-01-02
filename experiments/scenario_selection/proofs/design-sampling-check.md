# Prediction before an independent numerical check

We have computed report/integrated.json and report/counts.json. This is
an algorithm check in the fitted law, not a new trial or validation of
the enrollment model. No comparison against observed patient outcomes
is planned here. Keep the existing history inputs, both fitted components
and the matched dysphasia definition. The three estimates use the same
candidates in each repetition.

## Predicted counts

Draw 2,048 new independent banks of exactly 256 candidates for each of
the same 6,051 recipients. Use 12,392,448 banks in total. The primary
event is a pair with explicit dysphasia and a second pair with explicit
absence, all four cases sharing the seven other assessed binary codes.
Each pair must strictly bracket the **integrated** model risk and its
two numerical weights must each reach 45%.

For each record i, let p_i be its event probability in report/counts.json.
That file reports the mean and the sum of Bernoulli variances. For 2,048
replications, the expected count is 2048 times the sum of p_i. The
standard deviation is the square root of 2048 times the sum of
p_i(1-p_i). The counts are dependent between weight floors.

| Minimum weight | Expected count | Simulation SD |
| --- | ---: | ---: |
| 45% (primary) | 139.0956 | 11.7371 |
| 25% | 4695.0608 | 67.2956 |
| Positive | 68806.4684 | 243.2018 |

## Independent calculation

Separately implement the fitted categorical probabilities by evaluating
the original conditional logits. Use the original outcome function. Use
NumPy PCG64, seed 41729736, one stream per recipient in the frozen order
via SeedSequence([41729736, zero_based_row]). Use the lexicographically
ordered ten hidden fields in original record column order. Invert the
cumulative probabilities with right insertion. Sample every state,
including incomplete observations. Identify eligible comparisons from
opposite-side profile tables and check actual candidate pairs directly.
Do not use the count filter or the sorted distance search. Test those
routines on artificial inputs only before the full run. Report results
for all floors and the difference from expectation in simulation SD
units. Do not change the seed on seeing results. If checks fail,
investigate and document why.

Also evaluate each bank against **its own** empirical mean. This
exploratory comparison changes the target. The expected counts above
do not apply to this second calculation. Report its frequencies. Save
only pooled summaries. Do not save candidate indices or record-level
results.
