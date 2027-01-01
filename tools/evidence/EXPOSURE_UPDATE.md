# Updating with one glucose reading at 150 minutes

[Plan, d00f1833](EXPOSURE_UPDATE_PLAN.md) · [Extraction log](EXPOSURE_UPDATE_TIMING.md) ·
[Forecasts, 348798e3](exposure_update_fit.json) · [Scores, including all misses](exposure_update_score.json)

The new reading reduced publication-weighted mean absolute error
(MAE) from 19.24 to **7.84 mg/dL** on nine group curves in five
further papers. It missed the lowest 240-minute group reading by
24.33 mg/dL. It also reversed the nominal sign of both small
drug–placebo differences. The comparison is retrospective. It is
conditional on a measured response and provides no basis for
choosing a medication, estimating individual risk or planning care.

## Three numbers and an important assumption

[The 120-minute experiment](EXPOSURE_RETURN.md) showed that a line
back to fasting was difficult to beat in three studies. Let G0 be
fasting glucose. The line passes through G120 at 120 minutes and
returns to G0 by 240. After observing G150 keep that line's slope
but replace the starting level.

```text
B(t)  = G120 + (G0 − G120)(t − 120)/120
r     = G150 − B(150)
P(t)  = B(t) + r = G150 + (G0 − G120)(t − 150)/120
```

Evaluate only at 180 and 240 minutes. The update assumes that the
150-minute residual persists. When a curve crosses the original
line, a downward shift now permits the forecast to go below fasting.
If the residual reverses or the decline accelerates, the update can
be badly wrong. The update uses one more reading than the original. We compare
against both the earlier forecast and competitors that see G150.

The five earlier papers supplied 18 curves for development. They
include the two studies used to fit the previous model and the
three in its transfer test. On these **seen data** the unscaled
update reduced MAE from 14.85 to 9.33. The plan lists alternatives
considered before the new extraction. Shrinking coefficients toward
one by ridge regression, with one vote per development study, gave
1.11001 at 180 and 0.99896 at 240. In leave-one-publication-out
refitting on development data, the ridge MAE was 9.41.

## Results on the five new papers

Each result gives both times equal weight, curves within a paper
equal weight and then each paper equal weight. All values are in
mg/dL. Columns correspond to the source list below. No errors were
clipped. A restart joins G150 to G0 at 240. The slope reference
extends the last 30 minutes. The scaled gain approaches zero for
small G120 minus G0.

| Method | Muscle | Drug | Symptoms | TCF7L2 | Kir6.2 | Pooled |
|---|---:|---:|---:|---:|---:|---:|
| **Update** | 18.89 | 2.49 | 5.27 | 6.38 | 6.15 | **7.84** |
| Original line | 35.31 | 9.95 | 5.27 | 24.64 | 21.04 | 19.24 |
| Restart | 28.76 | 6.21 | 4.97 | 18.04 | 16.08 | 14.81 |
| Hold G150 | 43.61 | 3.47 | 21.29 | 29.07 | 22.10 | 23.91 |
| Last slope | 31.84 | 23.67 | 6.14 | 34.81 | 23.62 | 24.02 |
| Half shift | 25.49 | 4.34 | 5.27 | 14.73 | 13.60 | 12.68 |
| 1.25 × shift | 17.02 | 4.06 | 5.27 | 4.35 | 2.43 | 6.63 |
| Ridge | 17.81 | 2.24 | 5.22 | 5.29 | 5.34 | 7.18 |
| Scaled | 26.26 | 8.86 | 5.27 | 14.84 | 16.31 | 14.31 |

The primary rule won against the original line in four studies and
tied in one. Its pooled MAE beat all three decision references.
The 1.25 multiplier had a lower MAE but also predicted a sub-70
level in a group that stayed above it. It remains secondary.
At 180 and 240 the primary MAEs were 8.06 and 7.61, with signed
biases of +7.35 and +4.20 (forecast minus reading). All nine
observed curves ended below fasting. The update predicted that
direction in eight. This uniform pattern limits generalization.

## Failure cases

* The TBC1D4 carrier group fell from 196.7 to 157.4 to 101.7 to
  60.1 mg/dL at 120, 150, 180 and 240 minutes. At the last two
  times the update predicted 133.1 and 84.4. From 150 to 180
  glucose fell about 55.8, while the rule subtracted only 24.3.
  The small sample and the distinctive muscle phenotype matter.
  Even among the matched controls the 180-minute error was +13.4.
* For moxifloxacin minus placebo, graph readings differed by about
  +0.72 and +0.59. The corresponding estimates were −0.54 and
  −3.32. Each observed difference can shift by ±0.78 under the
  reading tolerance. Neither sign is resolved. The coincident
  acetaminophen exposure also precludes estimating its separate effect.
* In the symptoms study, the two signed errors went from −2.65
  and +7.88 to −1.78 and +8.75. The MAE tie hides opposing changes.
* The unconstrained last-slope method yielded ten values below
  70, including an implausible 4.70. The update forecast none
  and missed the one low group reading. Neither is a detector.

## Extraction sensitivity and additional checks

The [joint box calculation](exposure_return_bounds.py) applies the
same shifts to both methods using all five readings. See the
[earlier derivation](EXPOSURE_RETURN.md). For example, at 240
the updated error has coefficients (0.75, −0.75, 1, 0, −1)
on the five measured levels. No new data enter the forecasts.

| Update minus reference MAE | Gap | Joint range | Joint range without TCF7L2 |
|---|---:|---:|---:|
| Original line | −11.40 | [−13.96, −8.71] | [−11.89, −7.32] |
| Restart | −6.98 | [−9.21, −4.49] | [−7.81, −3.65] |
| Hold | −16.07 | [−18.37, −13.58] | [−16.58, −12.18] |

For TCF7L2 a time crop showed part of the next marker at the
boundary before locking. The vector coordinates for that target
were extracted only after locking. Removing TCF7L2 yields 8.20
versus 17.89 for the original line. Two papers are from the
Villareal group. To avoid assuming independent enrollment we also
removed both in an additional analysis. This gives 8.88 versus
16.84 and the rule still passes the comparison. Such checks
cannot quantify publication bias or participant variability.

**Additional error display.** At each horizon, subtract the range
of signed errors on the 18 development curves from a forecast.
The resulting historical ranges contain 17 of 18 new readings.
The carrier reading at 180 falls below the lower edge. Every
240-minute lower edge is below 70, including those of all eight
groups observed above 70. This range is a descriptive stress test
with no guaranteed coverage. Development and evaluation populations
and estimands differ.

## Reading the panels

Using version 1 of the [PMC open data PDFs](https://pmc-oa-opendata.s3.amazonaws.com/),
the [forecast script](exposure_update.py) records checksums, axes
and conditioning centers. The [scoring script](exposure_update_score.py)
contains the two later centers. Vector coordinates are in points
from the top of the PDF page. Raster ordinates refer to pixel edges
in the native embedded image. Use 18.0156 mg/dL per mmol/L. Apply
±2 mg/dL in vector panels and ±3 pixels per raster reading.

1. [Kristensen et al.](https://doi.org/10.1038/s42255-024-01153-1)
   Figure 1b, page 2. Red circles and blue squares. Blood glucose
   means for eight controls and **seven** carriers in the figure,
   despite eight carriers recruited. Use 0 and 14 mM at 161.0013
   and 71.9779 pt.
2. [Juhl et al.](https://doi.org/10.1111/dom.14851) Figure 3A,
   NCT03868657. Placebo and active visits of a crossover study
   with 38 completers. Plasma glucose means, page 8, image 132,
   2130 × 2350. The 4 and 8 mmol/L ticks are at 622 and 71 px.
   Use the final pre-load pair at zero. The last points overlap,
   with error caps and connecting lines still distinguishable.
   Fasting readings of 4.84 and 4.91 agree with the active and
   placebo means of 4.8 and 4.9 in Table 2 to its precision.
3. [Mizoguchi et al.](https://doi.org/10.1038/s41598-025-91544-5)
   Figure 2, 139 people with symptoms. Overall blood glucose
   bars only. Page 4, image 62, 1416 × 945. Use y ≈ 815 − 3.30G
   in pixels for the glucose scale in mg/dL.
4. [Villareal et al.](https://doi.org/10.2337/db09-1169) Figure 1,
   page 3. Plasma means, ten CC and eight TT/TC participants.
   Oral glucose uses filled circles. The 0–12 mmol/L axes start
   at 181.534 and 180.933 pt in the two panels and span 106.388
   and 106.387 pt. We make no inference about the proposed
   mechanism or the [comment](https://doi.org/10.2337/db10-0236).
5. [Villareal et al.](https://doi.org/10.2337/db09-0025) Figure 1A,
   page 3, plasma means. Nine E/E and nine K/K participants.
   Black and open circles, with the second pair at zero. The
   0 and 12 mmol/L ticks are at 432.441 and 321.976 pt.

## Reproduction

Run with NumPy and SciPy. Optionally pass `--source-dir DIR` to the
first command with objects saved as `PMCnumber.1/PMCnumber.1.pdf`.
The scorer checks the original SHA-256. A fresh run is independent
of copyrighted graphics and participant files.

```sh
python -m tools.evidence.exposure_update --out /tmp/update-fit.json
python -m tools.evidence.exposure_update_score --out /tmp/update-score.json
python -m pytest -q tests/test_exposure_update.py tests/test_exposure_return.py
```
