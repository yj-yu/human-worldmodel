# Does a one-hour glucose reading explain a later urine glucose to creatinine ratio?

[Plan before reading markers](https://github.com/yj-yu/human-worldmodel/blob/3d4ba59a7af3a365b4defcf12010d4adb742004c/tools/evidence/GLUCOSE_RATIO_PLAN.md) · [Aggregate results](glucose_ratio_results.json) · [Additional sensitivity checks](glucose_ratio_sensitivity.json) · [Earlier blood-only comparison](SPARSE_COLLECTION.md)

**A curved response improved the average error against a constant, with important failures.** On 42 visible markers, the average absolute error fell from 138.94 to 97.83 mg/g creatinine. The median absolute error *rose* from 8.54 to 10.76. A simple line starting at 190 mg/dL achieved 96.92 on the average. When we later withheld whole neighborhoods of similar plasma glucose, the advantage over a constant reversed at ±20 mg/dL.

## The two different measurements

[Takakado et al. (2020), Figure 1B](https://doi.org/10.1136/bmjdrc-2019-000984) pairs one-hour plasma glucose with the two-hour ratio of urinary glucose to creatinine in a 75 g oral glucose experiment at Ehime University Hospital. The paper gives **46** participants for this comparison. They collected urine at baseline and two hours, shipped at ambient temperature and measured within 24 hours. The authors report stability concerns for glucose. Their myoinositol results and separate home meal experiment are outside this analysis.

**Units matter.** For one sample the ratio is glucose mass in mg divided by creatinine mass in g. Even a perfect estimate of this ratio would leave the sample volume and both masses unresolved. We have no matching full glucose profile, filtration or creatinine mass for any marker. No individual intercept, scale or renal threshold can be inferred. We do not use the fitted ratio to change the body simulation.

## Where the numbers came from

The source is © Takakado et al., [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). Noncommercial analysis. Changes include digitization of the original axes and marker centers, conversion to mg/dL, model fitting, aggregation and sensitivity analysis. No original image or individual coordinate file is distributed. See the plan for file links and checksums.

We extracted the 1027 × 1447 pixel image from page four and excluded the axes and labels. We counted 34 connected objects, with 27 single markers, six apparent pairs and one apparent triple. The [reader](glucose_ratio_source.py) uses an eight-neighbor mask below intensity 128. Objects spanning 8–14 pixels get two discs and those above 14 get three. It fits the union of softened discs, penalizing departure from a 3.05 pixel radius and trying both diagonals. The closest recovered centers are 2.77 pixels apart. All have at least six dark pixels near the mapped center above the axis in the separate 669 × 943 image. Both images show the same publication figure. This is a rendering check.

The **42 visible locations need not be 42 distinct people**. Exactly 21 fitted discs touch the horizontal zero line. A one-radius vertical displacement corresponds to about 9.2 mg/g. Even the difference between the two median errors is smaller than this scale. We cannot estimate the prevalence of zero excretion or identify how many points occupy each location.

## Training, validation and competing explanations

Reconstruct glucose at 0, 30, 90 and 120 minutes using only the +60 draw. Fit multivariate ridge on the same 57 [Norwegian plasma profiles](CHALLENGE_PROTOCOL.md) and apply it unchanged to the Japanese horizontal coordinates. Interpolate the five values, integrate the [existing renal response](RENAL_GLUCOSE.md) with an empty start and a five-minute delay, and use the result as a response **shape**. For each marker independently, fit one nonnegative multiplier to all remaining visible ratios. The multiplier minimizes absolute loss. It is the first weighted median of ratio divided by shape, with positive shapes as weights. This uses other Japanese markers for calibration. There is no fully external validation of the vertical scale.

Errors below are in mg/g creatinine. Bias is prediction minus plotted value. The penultimate column uses absolute differences in `ln(1 + y / 10)`, with y in those same units. The last column repeats the fit and evaluation on only the 27 single objects, a selected set missing many low values.

| Response | MAE | Bias | Median error magnitude | Better than constant | Log MAE | Isolated MAE |
|---|---:|---:|---:|---:|---:|---:|
| Constant | 138.94 | −132.05 | 8.54 | — | 0.984 | 212.66 |
| Proportional to plasma | 135.54 | −121.63 | 12.22 | 20 | 0.895 | 207.42 |
| Excess above 160 | 100.46 | −25.05 | 14.84 | 20 | 0.784 | 150.79 |
| Excess above 190 | 96.92 | −41.18 | 14.13 | 19 | 0.830 | 145.29 |
| Default renal integral | 97.83 | −39.25 | 10.76 | 22 | 0.614 | 148.67 |
| Threshold 171 | 101.81 | −33.09 | 11.83 | 22 | 0.655 | 155.19 |
| Trace 0.12% | 89.50 | −37.47 | 9.47 | 23 | 0.522 | 146.70 |
| Mean over paths | 98.02 | −36.69 | 9.17 | 22 | 0.617 | 148.73 |
| Five nearest, ties included | 108.57 | −47.58 | 7.76 | 22 | 0.584 | 167.30 |
| Monotone least squares | 124.03 | −7.40 | 8.66 | 25 | 0.658 | 191.21 |

The primary comparison of default minus constant gave **−41.11 mg/g**. A higher trace was numerically best in this table. The response shape depends on both plasma reconstruction and renal assumptions. The shared gain can absorb differences in filtration scale and creatinine excretion. These observations cannot identify a physical trace fraction. Switching from 9 to 15 nodes per hidden time in the Gaussian averaging check changed the calibrated prediction by 0.011 mg/g on average.

## Where the gain breaks down

- Refit after omitting each visible point. The primary difference ranged from −50.32 to −10.15. Perturbing both coordinates independently within one radius 2,000 times gave central 95% limits of −44.44 to −35.67. Eight coherent two-pixel shifts in one or both axes gave −42.63 to −36.57. These are sensitivity ranges.
- Place all four unresolved markers in turn at each visible location. One-at-a-time withholding favored the integral in all 42 cases (range −151.23 to −6.82). This met our prespecified criterion. Identical coordinates can remain in training under this check. Holding out all copies of the location together in an **additional** check gave −112.31 to **+59.21**, with one reversal.
- Giving each connected object just one center yielded 119.59 versus 171.74. This alternative reading ignores overlap. The excess-above-190 line reached 117.32.
- As an exploratory check remove every marker within the indicated distance of the target's glucose when calibrating the gain. Even the best-looking setting needs prospective comparison in a new cohort with measured creatinine and volume.

| Excluded distance in mg/dL | Constant | Default integral | Excess above 190 | Trace 0.12% |
|---|---:|---:|---:|---:|
| 1 | 139.03 | 104.83 | 99.78 | 89.91 |
| 5 | 139.35 | 85.53 | 91.64 | 83.94 |
| 10 | 139.63 | 97.61 | 94.35 | 96.97 |
| 20 | 140.52 | 178.11 | 117.24 | 100.56 |

## Reproduce locally

Use Python with NumPy, SciPy, Pillow and openpyxl, Node and Poppler's `pdfimages`. Keep the pinned workbook, PDF and JPEG outside the checkout. [Training and scoring](glucose_ratio_study.py) use the fitted [shape functions](glucose_ratio.py). A [second implementation](glucose_ratio_verify.py) uses augmented least squares for plasma, the JavaScript collection engine, enumeration of every fitted-scale breakpoint and SciPy isotonic regression. All nine deterministic MAEs agree within 0.000006 mg/g for both marker sets.

```sh
python -m tools.evidence.glucose_ratio_study "$BOOKS" "$PDF" "$JPEG" --check
python -m tools.evidence.glucose_ratio_verify "$BOOKS" "$PDF" "$JPEG" --check
python -m pytest -q tests/test_glucose_ratio.py
```
