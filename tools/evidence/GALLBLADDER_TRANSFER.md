# Two early gallbladder scans and the next hour

**The two-scan estimate improved the average but missed the decision
rule.** It should remain an optional comparison. A visitor should be
able to see the last observed value held flat as well as the estimate.

[Protocol](GALLBLADDER_FOLLOWUP.md) frozen at `2e2c3454` before inspecting
any of the four graphs. The [previous experiment](GALLBLADDER.md) had
shown that changing a single contraction strength at 45 minutes helped
one beverage but hurt two chocolates. We asked whether the slope between
two observations could help distinguish late emptying from refilling.
We computed a posterior over 495 possible responses by weighting their
agreement with the scans. We then restarted each trajectory from the
last observed fraction, retaining its timing. We never chose the best
curve after seeing later outcomes.

## Minutes 30 and 60 revealed

All entries are mean absolute errors in percentage points of fasting
volume. The five analysis arms come from four studies. Average the two
arms of the higher energy drink before giving each study equal weight.
The soup used 70, 80, 90 min as future outcomes, the 600 kcal drink
75, 90, 120 and the others 75, 90, 105, 120. Each arm is one series of
group means. There are no subject-level time-series predictions here.

| Setting | Frozen | Carry | Reset | Scale | Last only | Both |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Soup | 16.07 | 3.46 | 7.95 | 2.77 | 2.58 | 2.82 |
| 300 kcal drink | 7.33 | 19.80 | 3.91 | 11.81 | 13.57 | 9.89 |
| Solid meal | 33.40 | 12.71 | 30.18 | 18.30 | 17.84 | 15.65 |
| 600 kcal drink | 13.04 | 5.28 | 10.31 | 4.01 | 4.05 | 3.90 |
| ↳ First baseline arm | 15.11 | 3.77 | 12.85 | 5.97 | 5.90 | 6.95 |
| ↳ Second baseline arm | 10.96 | 6.79 | 7.77 | 2.04 | 2.20 | 0.86 |
| **Equal study mean** | **17.46** | **10.31** | **13.09** | **9.22** | **9.51** | **8.07** |

Frozen uses the milk dose curve. Carry repeats the second scan. Reset
uses that scan as the new volume on the milk clock. Scale re-estimates
the contraction multiplier to match it. All multipliers were feasible.
Last only and Both weight the same bank of curves by either the latest
scan or both scans. The advantage over Scale was only 1.15 pp and Both
beat Carry and Reset jointly for just two of four studies. The required
minimums were 2 pp and a strict majority. The large gain over Frozen
alone could have overstated the usefulness of this update.

The order changes with the food. The solid meal kept contracting
after 60 minutes, where the milk fit was near its trough. Carry was
better than any of these dynamics for that group. In the 300 kcal
drink a simple reset was best. Even two nominally matched pre-treatment
groups on the same 600 kcal drink gave very different improvements.

## Earlier cut and sensitivity

Using 15 and 30 min (10 and 30 if 15 was unavailable), grade later
points through 60 min. No later scan enters these estimates.

| Setting | Frozen | Carry | Reset | Scale | Last only | Both |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Soup | 10.69 | 17.17 | 14.02 | 18.32 | 19.91 | 12.33 |
| 300 kcal drink | 24.40 | 2.38 | 11.11 | 1.76 | 2.48 | 1.67 |
| Solid meal | 11.29 | 20.36 | 12.39 | 15.00 | 13.22 | 15.46 |
| 600 kcal drink | 14.35 | 3.33 | 8.74 | 1.35 | 2.03 | 2.19 |
| **Equal study mean** | **15.18** | **10.81** | **11.56** | **9.11** | **9.41** | **7.91** |

At the primary cut, changing the assumed scan noise from 4 pp to 2
or 8 moved Both from 8.07 to 7.11 or 9.97. We kept 4. Moving the
input 5 minutes earlier or later gave 7.81 and 7.97. Perturbing graph
values by ±0.5 pp in 96 draws gave Both minus Scale from −1.35 to
−0.91 pp. Using the plotted solid-meal fasting volume instead of
the table gave 8.02 pp overall. These checks cannot quantify biological
variability or uncertainty in an individual.

**Known examples stayed separate.** In the two earlier Bari chocolates
and test drink, with 30 and 60 minutes revealed, Both scored 15.02,
12.82 and 14.49 pp, worse than Frozen at 11.54, 7.99 and 10.59.
Avoid picking an update from the same data used to assess its effect.

## Inputs and replication

Use the following originally archived sources under their respective
terms. The program reads [vector markers](gallbladder_vectors.py)
on local copies and verifies the PDF hashes in the protocol. No images,
original curves or participant data are redistributed.

- [Chuah et al.](https://doi.org/10.5056/jnm.2011.17.4.411), Figure 1,
  placebo, 19 enrolled male volunteers. Squares at −10, 0, …, 90 min.
  The soup ended at 0 min and the baseline was −10. The percentage
  panel stops at 60 so use the ratio of mean volumes throughout.
- [Di Ciaula et al.](https://doi.org/10.1186/1471-230X-8-7), Figure 2
  bottom, black circles, healthy controls (60 enrolled), Table 2
  fasting mean 22.0 mL. The scale starts at 5 mL. Ratio of means.
  The team overlaps with the earlier chocolate study.
- [Loreno et al.](https://doi.org/10.1155/2009/683040), Figure 1,
  triangles, 20 controls. Table 3 fasting mean 21.9 mL. The marker
  gives about 21.0 mL. We checked both denominators. Ratio of means.
- [Nexøe-Larsen et al.](https://doi.org/10.1111/dom.13420), Figure 2B
  left, pre-treatment only, two arms randomised 26 each. The reported
  mean ejection fraction differs in definition from the three ratios
  of means above. The meal contained an added gastric emptying marker.

Use the [earlier setup](GALLBLADDER.md#reproduction) and PyMuPDF
(tested with 1.28.2). The final argument is the earlier chocolate
article, used only for descriptive replay.

```sh
for n in 3228982 2276219 2723919 6220792
do
    curl -fLsS "$base/PMC$n.1/PMC$n.1.pdf" -o "$work/$n.pdf"
done
python -m tools.evidence.gallbladder_transfer "$work" "$work/us.pdf" --check
python -m pytest -q tests/test_gallbladder_bank.py
```

The [sequential estimator](gallbladder_bank.py) uses only the two
revealed numbers. The [scorer](gallbladder_transfer.py) compares with
later scans and stores [errors and diagnostics](gallbladder_transfer.json).
The effective count in each arm is the inverse sum of squared weights.
It counts trajectories in this chosen grid, never people.
