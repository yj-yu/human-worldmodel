# Separating matched volume changes from the shared-volume identity

[Plan before this diagnostic](https://github.com/yj-yu/human-worldmodel/blob/0f440a386ccb51b541fd0e7835f279578af98627/tools/evidence/VOID_RATE_PAIRING_PROTOCOL.md) · [First study](VOID_CURVE.md) · [Earlier repeated-void analysis](VOID_REPEAT.md) · [Code](void_pairing.py) · [Output](void_pairing_results.json)

**Pairing matters in the drawing, but that alone does not justify the
square root rule.** In the primary selection, the rate error using the
root rule is smaller for the published pairing than averaged over all
reassignments. Keeping the initial rate performs slightly better than the
root rule on the original pairs. In the secondary selection the initial
implied time wins. Estimates are conditional on knowing the second volume.

This is a follow-up motivated by seeing the earlier results on the
**same** plots. Data and selection are from Almas F, Dasdelen MF, Seyhan Z
et al., [J Clin Med 2024, 13, 2857](https://doi.org/10.3390/jcm13102857),
Supplement Figure S2 © the authors, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
We digitized and paired the markers, kept the [frozen selection](VOID_REPEAT_PROTOCOL.md)
and compared aggregate errors. We do not know the independence of lines
or the completeness of sessions. This is not a sex comparison.

## A second measurement, not an independent outcome

Use just the first two connected markers on each selected line.
Write x = log(V₂/V₁), y = log(Q₂/Q₁), where V is volume and Q is mean
rate. A model predicts ŷ = a x. Keeping the first rate has a = 0,
root a = ½ and keeping the first implied time a = 1. The fitted rule
estimates a by least squares through the origin on all *other* lines of
the same panel pair, without clipping. The exponent here applies to Q.
The exponent in [the previous study](VOID_REPEAT.md) applies to D = V/Q.

For known volume, log(D̂₂/D₂) = log(Q₂/Q̂₂). Consequently the absolute
log errors on rate and implied time are identical. They count as one
comparison. Errors in untransformed units weight observations differently.

| Primary (female panel, 19 lines) | Log MAE | Log MSE | R² vs rate | Rate MAE, mL/s |
|---|---:|---:|---:|---:|
| Keep rate | 0.3514 | 0.2519 | 0.000 | 5.64 |
| Root | 0.3549 | 0.2611 | −0.037 | 6.09 |
| Keep implied time | 0.5839 | 0.5093 | −1.022 | 11.64 |
| Fit, a = 0.109 to 0.327 | 0.3300 | 0.2546 | −0.011 | 5.20 |

| Secondary (selected male lines, 6) | Log MAE | Log MSE | R² vs rate | Rate MAE, mL/s |
|---|---:|---:|---:|---:|
| Keep rate | 0.5616 | 0.4298 | 0.000 | 5.68 |
| Root | 0.3086 | 0.1549 | 0.640 | 3.80 |
| Keep implied time | 0.2400 | 0.0784 | 0.818 | 2.17 |
| Fit, a = 0.752 to 1.132 | 0.3031 | 0.1268 | 0.705 | 2.96 |

R² here equals one minus the ratio of squared log errors relative to
keeping the initial rate. The fitted rule has the smallest primary mean
absolute error but does not beat keeping rate on squared log error.
Changing target, weighting or selection changes the conclusion.

## Reassigning rate changes

For each fixed a, average |a xᵢ − yⱼ| over all n² pairs including i = j.
This is the mean loss of a uniform permutation, since each edge appears
in (n−1)! of n! assignments. The extremal costs use matching or opposite
ranks. With sorted u ≤ v and s ≤ t, uncrossing two pairs never increases
the sum |u−s|+|v−t| compared with |u−t|+|v−s|. We use no asymptotic
approximation and make no exchangeability claim. A fitted rule would
have to be retrained after reassignments, so we omit its bounds.

| Root log MAE | Smallest | Observed | All-pairs mean | Largest | Observed less mean |
|---|---:|---:|---:|---:|---:|
| Primary | 0.1990 | 0.3549 | 0.4833 | 0.6436 | −0.1284 |
| Secondary | 0.3086 | 0.3086 | 0.5125 | 0.6713 | −0.2039 |

The secondary observed loss attains the minimum for this small set of
values. Absolute loss permits ties in the optimizing assignment. The
extrema are not confidence bounds. Fixed-rate and fixed-time assignment
results are in the [same numerical file](void_pairing_results.json).

| Contrast in log MAE | Primary, omit one | Primary, pixel shifts | Secondary, omit one | Secondary, pixel shifts |
|---|---:|---:|---:|---:|
| Root observed less reassigned | −0.149 to −0.083 | −0.142 to −0.116 | −0.260 to −0.081 | −0.213 to −0.171 |
| Root less initial rate | −0.022 to +0.041 | −0.007 to +0.014 | −0.320 to −0.211 | −0.269 to −0.221 |

For each of Q₁,V₁,Q₂,V₂ shift all points in that role together by one
pixel down, none or one up. All 81 grids per panel remained positive.
This does not cover line assignment, unrecorded sessions, selection bias,
device averaging, or temporal order beyond the plotted connections.
Neither panel supplies independent stop and start times.

## Reproduce

Use the supplement archive linked in the [original instructions](VOID_REPEAT.md#reproduction).
The reader checks both archive and extracted PDF hashes. The release
contains no individual event rows.

```bash
python tools/evidence/void_pairing.py "$work/figs.zip" --check
python -m pytest -q tests/test_void_pairing.py
```
