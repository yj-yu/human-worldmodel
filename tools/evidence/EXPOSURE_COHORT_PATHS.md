# How much can a correct group curve hide?

[Pre-scoring plan](EXPOSURE_COHORT_PATHS_PLAN.md) · [Frozen update](EXPOSURE_UPDATE.md) ·
[Earlier median comparison](EXPOSURE_OGTT.md) · [Checks](cohort_paths.json) ·
[Ordering sensitivity](cohort_pairing.json)

**The individual validation gate failed.** There is a result that needs
no row identities. Take the update computed from the group's three early
medians and apply that forecast to every late reading. The mean absolute
error (MAE) rises from **12.50 mg/dL on six medians** to **41.33 mg/dL
on 90 readings**. It uses exactly the same predictions. A good average
can hide large deviations. These are distinct targets and the difference
does not estimate how well a personalized method will work.

## One published challenge

Huan Liu, Yuanhui Zhang, Lingge Feng et al.,
[Nature Communications (2026)](https://doi.org/10.1038/s41467-026-71798-x),
[NCT03790787](https://clinicaltrials.gov/study/NCT03790787).
We used the observed columns and figure summaries of the authors'
[public source workbook](https://doi.org/10.6084/m9.figshare.28761836.v1),
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
The derived checks, forecasts, sensitivity calculations and charts are
our own. No participant datasets were requested. No identifying codes,
traces or individual values are distributed. We do not associate separate
tables, people, or repeated visits.

This single-sequence, open-label phase I study enrolled 16 adults with
type 2 diabetes and obesity. They took 75 g oral glucose about 30 minutes
after the morning dose on days 5 (empagliflozin), 10 (with dorzagliatin)
and 15 (dorzagliatin). Index time is the start of the challenge.
The figure contains 15 runs of eight readings per period. Repeated
observations within this one study do not give 45 independent participants.
We had already seen the median curves and used them in earlier model work.
We fixed the rule, code and checks at `07f75981` before scoring the runs.
This is a retrospective audit. The fixed order, absence of verified links
and prior use of group summaries preclude an independent validation of
individual treatment effects.

## Check the data first

* The observed columns in Figure S1 reproduce all 24 time-specific
  Figure S3 medians. A separate simulation worksheet missed 23 out of
  24. We excluded that sheet.
* Integrate the net increment relative to time zero on the published
  grid using trapezoids. Sort within period and find the smallest
  possible maximum difference from the unordered Figure 1A areas.
  Allow one omission where there are 14 areas. Every difference had
  to be ≤0.5 mg·h/dL. The counts below use the resulting comparison.
* All periods fail. Setting negative increments to zero at sample
  times does not resolve the discrepancy. Sampling time, area definition,
  rounding, differing analysis populations and row alignment remain
  possible explanations. This is not evidence that the study is wrong
  or that any particular row is misplaced.

| Day | Net within tolerance | Worst net difference | Positive at knots within tolerance | Worst positive difference |
|---|---:|---:|---:|---:|
| 5 | 9/15 | 33.50 | 8/15 | 38.50 |
| 10 | 1/14 | 43.00 | 0/14 | 47.50 |
| 15 | 3/14 | 42.75 | 3/14 | 51.25 |

## What the order assumption changes

For 180 and 240 minutes use `G150 + (G0 − G120) × (t − 150) / 120`.
No late measurements inform the prediction. Each period and horizon
has equal weight. Medians use early and late period medians throughout.
Block scores assume the supplied runs remain together. The range allows
permuting the two late columns independently within period, holding each
early block fixed. Sorting predictions and observations together gives a
sharp minimum for absolute loss. Opposite sorting gives the maximum.
Random is the expectation over uniform permutations. All errors in mg/dL.

| Predictor | Medians | Block order | Range | Random | Predictions outside 70–400 |
|---|---:|---:|---:|---:|---:|
| 150-minute update | 12.50 | 24.43 | 17.29–78.35 | 57.65 | 3 |
| Line from 120 back to baseline by 240 | 14.83 | 33.43 | 22.04–66.73 | 51.30 | 0 |
| Restart line at 150 | 14.67 | 29.38 | 19.87–60.37 | 50.20 | 0 |
| Carry 150 forward | 92.33 | 88.09 | 87.13–126.27 | 107.83 | 6 |
| Update on group medians | 12.50 | 41.33 | 41.33–41.33 | 41.33 | 0 |
| Extrapolate last slope | 11.67 | 50.11 | 42.47–114.38 | 87.64 | 14 |

Extrapolating the last slope beats the update on medians and performs
poorly on the supplied blocks. The update beats all four planned controls
under that ordering. The failed area check still prevents a pass.
The order-based error is particularly high at 240 minutes on day 10,
with a positive bias of 26.90 mg/dL. The corresponding 150-minute update
MAE, bias (forecast minus reading) and upper tail in mg/dL are below.

| Day | 180 MAE | 240 MAE | Both MAE | Both bias | Both 90th percentile absolute error |
|---|---:|---:|---:|---:|---:|
| 5 | 20.80 | 22.67 | 21.73 | +5.97 | 47.35 |
| 10 | 21.50 | 32.43 | 26.97 | +20.20 | 58.60 |
| 15 | 18.20 | 31.00 | 24.60 | +5.70 | 57.88 |

## Post hoc stress test

After the primary result, we asked a narrower question. What if we
preserve the 180 and 240 minute readings as a pair and vary the number
of pairs displaced from their published block? Both predictors face
the **same assignment**. Optimize the difference of their absolute
errors jointly. Subtracting separately optimized bounds would be
too loose. A displacement is a change of position, so a swap costs two.

For a panel of 15 blocks and each objective, keep only the highest
total loss difference at each subset of used targets and exact count
of changed positions. Add one more unused target to the next row.
Repeat for the negated objective to get the lower limit. Pool the
three tables by maximizing over all splits of the displacement count,
then allow every count up to the chosen limit. There is no movement
between panels. Keep no assignment or identifier. Artificial examples
check the algorithm against exhaustive enumeration.

| Update minus control MAE | Supplied order | Range up to 45 | First possible tie or reversal |
|---|---:|---:|---:|
| Restart at 150 | −4.94 | −10.24 to +13.59 | 4 |
| Line from 120 | −9.00 | −15.57 to +20.93 | 5 |
| Group update | −16.90 | −21.94 to +37.02 | 6 |
| Carry 150 forward | −63.66 | −72.66 to −33.89 | None |

Moving at most three pairs leaves the largest difference against
restart at −0.99 mg/dL. Four allow +0.67. With paired late values the
update's own MAE spans 19.39–78.35. These are mathematical possibilities
under the stated restrictions. They give neither probabilities nor a
count of incorrect links. The early values themselves may be unlinked.
A valid next test needs a separate dataset with explicit within-visit
links, collection times, endpoint definitions and an untouched outcome
set. Do not tune a patient's trajectory to remove this discrepancy.

## Reproduce

Save the public source workbook outside the checkout. Use the linked
plan for the file digest and data checks. Run at the repository root
with NumPy, openpyxl and pytest installed.

```bash
python -m tools.evidence.cohort_paths /path/outside/repo/source.xlsx
python -m tools.evidence.cohort_pairing /path/outside/repo/source.xlsx
python -m pytest -q tests/test_cohort_paths.py tests/test_cohort_pairing.py
```

Both commands compare the full aggregate output to the stored result.
The second command also verifies and replays the first. The tests use
artificial data and the published aggregate results alone.
