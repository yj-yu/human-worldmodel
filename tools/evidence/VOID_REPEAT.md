# Does an initial rate transfer to a later void?

[Plan](https://github.com/yj-yu/human-worldmodel/blob/794881303af357295aa1316c9959fe2e76d59bd5/tools/evidence/VOID_REPEAT_PROTOCOL.md) · [Frozen readings](https://github.com/yj-yu/human-worldmodel/blob/6aa863ed7d5a749ba76a5920ee769bd5da23fc62/tools/evidence/VOID_REPEAT_PROTOCOL.md) · [Figure reader](void_repeat_source.py) · [Estimation](void_repeat.py) · [Numerical results](void_repeat_results.json)

**A first observation helped, but the form of the relationship did not
transfer consistently.** In the primary set of 19 plotted lines the square
root rule reduced absolute error in implied time in 18 lines. In the
secondary convenience set of six lines it improved two. These are two
different selections from one paper, one of them very small. They do
not support a sex effect, a universal exponent or changing a default
based on sex.

Almas F, Dasdelen MF, Seyhan Z, et al., [J Clin Med 2024;13:2857](https://doi.org/10.3390/jcm13102857),
Supplement Fig. S2, © authors, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
We digitized connected markers and analyzed aggregate errors. The plotted
units are lines, with uncertain completeness and independence. The
published count of participants with repeated measurements cannot be
recovered by counting these lines. The primary pair of panels (female)
is lossless. For the secondary pair (male) only a visually selected subset
of the JPEG plots is used. See the frozen reading plan for exclusions.
No dates, session rows, source images or individual predictions are shipped.

## Endpoint and models

Condition on the simulated release volume V (mL) being known. Let Q be the
plotted average flow (mL/s). Implied time D = V / Q is in seconds. We cannot
audit how the device averaged, filtered or handled pauses. The [related
nine-curve test](VOID_CURVE.md) used the middle 90% duration, a different
quantity. Neither endpoint verifies kidney function, fluid production,
bladder sensation, glucose excretion, or the time when an event will occur.

Take the first plotted pair (V₀,Q₀) for each line and never update it.
For each later V evaluate the five rules below. For the last rule fit one
exponent to log ratios, with no intercept and equal total weight per
training line, omitting the entire target line. The first observation is
still supplied for calibration. Estimate errors first within a line and
then give all lines equal weight. The log column is the mean absolute
natural log ratio. Rate MAE compares V / predicted D with Q, in mL/s.
Bias is predicted minus observed implied seconds.

| Primary, 19 lines and 38 targets | MAE (s) | Bias (s) | Log | Rate MAE |
|---|---:|---:|---:|---:|
| Game, V / 11.47 | 16.21 | +11.26 | 0.647 | 10.23 |
| Initial time, D₀ | 9.48 | −3.61 | 0.538 | 10.43 |
| Initial rate, V / Q₀ | 6.15 | −0.81 | 0.321 | 5.19 |
| Root, D₀ √(V / V₀) | 5.98 | −3.09 | 0.310 | 5.24 |
| Fitted, D₀ (V / V₀)^β | 5.66 | −1.99 | 0.282 | 4.42 |

| Secondary, 6 lines and 15 targets | MAE (s) | Bias (s) | Log | Rate MAE |
|---|---:|---:|---:|---:|
| Game | 12.44 | +1.69 | 0.674 | 7.26 |
| Initial time | 5.91 | +2.59 | 0.268 | 2.75 |
| Initial rate | 16.84 | +13.88 | 0.547 | 5.15 |
| Root | 8.92 | +6.82 | 0.316 | 3.59 |
| Fitted | 7.68 | +4.11 | 0.329 | 3.37 |

## Stability of the planned comparison

The change is root MAE minus initial-time MAE. Negative favors the root
rule. Omit-one recomputes the average after dropping a single line. The
fitted exponent ranged from 0.65 to 0.85 in primary training folds and
−0.11 to 0.30 in secondary folds.

| Comparison in seconds | Primary | Secondary |
|---|---:|---:|
| All later observations | −3.50 | +3.02 |
| Range after omitting a line | −3.77 to −3.18 | +0.11 to +4.57 |
| Second observation only | −3.41 | +3.36 |
| Both V ≥150 mL | −4.09 (15 lines, 26 targets) | Omitted (3 lines) |
| Nine grid shifts | −3.57 to −3.44 | +2.79 to +3.47 |
| Outer bounds with independent pixel changes | −5.30 to −1.69 | −0.60 to +7.04 |

For the grid check, shift Q and V zero positions independently by −1, 0 or
+1 pixel while holding grid spacing fixed. For separate marker errors
allow every vertical reading to vary by one pixel. Bound V / Q, V₀ / Q₀,
and √(V₀ V) / Q₀ on those intervals. Use the smallest and largest possible
distances between intervals. Subtract the upper absolute error for initial
time from the lower error for root and vice versa. These are loose outer
bounds because some inputs are shared. They do not account for missing
paths, wrong pairing or selection. They are not confidence intervals.

**Interpretation.** The target and predictor both use V. Even if average
flow were independent of volume this would induce a relationship with
implied time. The primary rate error slightly favors keeping Q₀ over the
square root rule. The additional improvement of a fitted exponent on the
primary set is small and did not repeat in the secondary subset versus
keeping D₀. A useful next test would hold out entire people and sites,
use an independently timed signal, predefine handling of pauses and
small volumes, and evaluate both an estimated and a known release volume.

## Reproduction

Use Python, NumPy and Poppler `pdfimages` (25.03.0 here). SHA-256 checks
cover the archive, PDF and decoded JPEG planes. A different JPEG decoder
may fail the exact-pixel check. Keep the source archive outside the repo.

```sh
work=$(mktemp -d)
curl -fsSL https://pmc-oa-opendata.s3.amazonaws.com/PMC11122113.1/jcm-13-02857-s001.zip -o "$work/figs.zip"
python tools/evidence/void_repeat.py "$work/figs.zip" --check
python -m pytest -q tests/test_void_repeat.py
```

Use `--write` instead of `--check` to regenerate the aggregate JSON.
