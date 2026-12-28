# Nine voids from one published figure

[Plan committed before scoring](https://github.com/yj-yu/human-worldmodel/blob/48fe5c7f253f97814579e600fd76fd1a7a1f05ee/tools/evidence/VOID_CURVE_PROTOCOL.md) · [Numerical output](void_curve_results.json) · [Reading the figure](void_curve_source.py) · [Analysis](void_curve.py) · [Tests](../../tests/test_void_curve.py)

**Timing and shape gave different answers.** Suppose that a simulator knows
how much will be released. How long will it take to go from 5% to 95% of
that amount? In this one person's repeated example, a constant based on
the other sessions had the lowest mean absolute error. A rule scaling with
the square root of volume also improved on the existing animation. With
timing supplied, the new shape had slightly higher error than the original.
The difference in shape changed sign under a different tail reading.

This describes a selected illustration **from one person**. It does not
establish a general relationship with volume, clinical validity, total
flow time, or performance on future visits.

## Source and reading

Almas F, Dasdelen MF, Seyhan Z, et al. [Reassessing Normal Voiding Standards:
A Cross-Sectional Study Based on Medical Professionals’ Evaluations with
Portable Uroflowmetry and IPSS](https://doi.org/10.3390/jcm13102857).
J Clin Med 2024;13:2857, Figure 5A and B, © authors, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
We digitized, integrated, normalized, compared and averaged the published
curves. The browser receives one pooled 101-knot fraction curve, timing
coefficients and study summaries. Only aggregate validation values and
per-ink errors are distributed. No source image, dates or raw records are
needed by the public demo.

The authors report repeated measurements in 93 people. Figure 5 illustrates
one. For each color, use panel A alone to read flow on a 1 s grid. Integrate
trapezoids. Read cumulative volume from B on its own grid, fitting the
nearest nondecreasing curve by least squares. The final three seconds of
the visible plateau determine its level. Interpolate first threshold
crossings. These panels share measurements. This check asks if our numerical
readings are consistent.

Color assignment uses a 26-unit RGB radius, with a mask to reject the
paler edges of dark strokes. Column medians approximate the centerline.
A short red pulse starts late. The red-looking edge fragments before
37 s are from other colors. The axis covers very low flow, so readings within
5 pixels of zero in A and 2.5 in B are set to zero. This matters especially
for a 42 mL void, where 5% of the final value represents just **1.1 pixels**
in B. Overlaps can hide a point even in the full-resolution PDF.

| Ink | A integral (mL) | B final (mL) | A middle 90% (s) | B middle 90% (s) |
|---|---:|---:|---:|---:|
| Rose | 485.2 | 489.8 | 15.77 | 15.98 |
| Magenta | 394.4 | 395.9 | 15.57 | 15.61 |
| Amber | 384.1 | 384.8 | 14.51 | 14.37 |
| Maroon | 371.4 | 372.7 | 17.92 | 18.11 |
| Green | 351.9 | 352.2 | 15.20 | 15.02 |
| Lime | 317.0 | 315.1 | 15.80 | 15.05 |
| Navy | 218.4 | 219.3 | 14.67 | 14.81 |
| Blue | 297.5 | 299.3 | 16.80 | 16.74 |
| Coral | 42.4 | 41.8 | 10.52 | 9.62 |

None exceed the planned volume tolerance. In eight curves, panel A reaches
5% roughly 0.4–0.5 s later than B. Discretization can affect absolute
time. We kept both panel clocks unchanged.

**Change after the first analysis.** In the first reading of lime we
interpolated between two tiny ink fragments 11.2 s apart at the end. The
interpolated rate created a long tail and pushed the 95% time in A 5.76 s
past B. On inspection this bridged an interval with no visible limb.
After seeing the first scores we stopped connecting terminal gaps longer
than 5 s when the remaining fragments are all below 1.5 mL/s and an
earlier pulse exceeded that rate. This also affected rose. We report both
readings below. For reproducibility `bridged_tails_first_reading` retains the
scores from before this audit. All nine sessions remain in both analyses.

## Leave one color out

Train on the eight remaining A curves. Predict using only the withheld
volume from B. Score the time between 5% and 95% of the B plateau in seconds.
A negative change in MAE favors the square-root candidate over the fixed
reference. Each color has equal weight. The linear rule scales by V, the
square-root rule by √V and the constant uses the other eight durations'
median. The reference uses the middle 90% of the raised cosine in
[HomeUroflow](../../src/human_worldmodel/studio3d/assets/hwm_home_uroflow.js)
with mean 11.47 mL/s, peak at 35%, no pause.

| Evaluation | Reference MAE | √V MAE | Linear MAE | Constant MAE | √V beats reference |
|---|---:|---:|---:|---:|---:|
| First reading | 4.29 | 2.72 | 4.51 | 1.61 | 8 of 9 |
| After tail audit | 4.29 | 2.52 | 3.95 | 1.56 | 7 of 9 |
| Only ≥150 mL, training and test | 3.89 | 2.38 | 3.74 | 0.99 | 6 of 8 |

After the audit, mean signed errors (prediction minus observation) are
+1.65, +0.26, +0.18 and +0.49 s, respectively. The primary MAE difference
is −1.77 s. Varying the two vertical zeros independently by up to a pixel
gives −1.82 to −1.73 s. This sensitivity addresses plotting precision alone.

Given each held-out interval's observed endpoints, predict the fraction of
the total released at each intervening 1% of elapsed interval. The absolute
error averaged over times and then colors is in percentage points.

| Evaluation | Cosine | Other colors' average | Straight line |
|---|---:|---:|---:|
| First reading | 3.49 | 3.44 | 4.54 |
| After tail audit | 3.49 | 3.72 | 4.54 |
| Only ≥150 mL | 2.80 | 2.92 | 4.45 |

This shape evaluation supplies the timing. A rule that recovers duration
better can still get the shape wrong. There is no basis here for replacing
the original default or applying one person's timing to a population.
We do not use the measured volume as evidence for the kidney model.
Neither panel measures glucose or the source of the released contents.

## Reproduction

Use Python with NumPy and the Poppler `pdfimages` command. Reproduction
uses the versioned article and checks its SHA-256 before extraction. Output
can be sensitive to color conversion differences between PDF decoders.

```sh
work=$(mktemp -d)
curl -fsSL https://pmc-oa-opendata.s3.amazonaws.com/PMC11122113.1/PMC11122113.1.pdf -o "$work/article.pdf"
python tools/evidence/void_curve.py "$work/article.pdf" --check
python -m pytest -q tests/test_void_curve.py
```

Use `--write` in place of `--check` to regenerate the two outputs.
The analysis estimates neither treatment effects nor a population error bar.
