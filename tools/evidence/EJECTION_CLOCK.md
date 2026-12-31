# A short cardiac timing measurement helps in one task and a pulse rule reverses on tilt

[Plan before fitting](https://github.com/yj-yu/human-worldmodel/blob/48b50715a49a2db3413879c36a901e3bb444f2c0/tools/evidence/EJECTION_CLOCK_PLAN.md) · [Frozen models before tilt](https://github.com/yj-yu/human-worldmodel/blob/b7bbb7c72f11896d0216dd6d0c5b394a52e1a3cf/tools/evidence/ejection_clock_fit.json) · [Results](ejection_clock_results.json) · [Independent check](ejection_clock_verify.py)

**The direction of the change matters.** A pulse rule trained during standing interviews and arithmetic predicted a 3.79 ms shortening of the interval from ECG Q to impedance B when a separate group was tilted up. The mean observed change was a **21.75 ms lengthening**. This rule would worsen the reconstruction in 17 of 18 paired comparisons.

In the original setting an early interval helped on average. The model still missed the prespecified criterion. These are two distinct tests. Only a one-slope update went across protocols. The interview model needs experimental condition and task labels that do not apply to tilt.

## What the measurements mean

[Richer et al.](https://doi.org/10.1111/psyp.70176) used synchronized ECG and impedance cardiography (ICG) with two raters. We read their annotation files and computed phase summaries and models for a different question. The Q landmark marks ventricular electrical activation. The change in the derivative of thoracic impedance at B is a proxy for the onset of ejection. Posture, venous return, cardiac filling, arterial load, contraction and sensor differences may all matter. These data do not resolve those contributions or measure valve motion directly.

- [EmpkinS, OSF revision 2](https://doi.org/10.17605/osf.io/sh3xn), 15 healthy adults, modified Trier Social Stress Test and friendly version on consecutive days in randomized order. Everyone stood. Marked subsets cover 10 seconds in the pause just before the interview, and 30 seconds each during interview and arithmetic. We use pulse rate **during** the target window. The earlier pause follows preparation and can already reflect the condition.
- [Guardian, OSF revision 2](https://doi.org/10.17605/osf.io/gyh75), 24 healthy adults in the release, a subset of the [Schellenberger et al. recordings](https://doi.org/10.1038/s41597-020-00629-5). Marked subsets cover 60 seconds per phase. We use supine rest, 70° tilt and return to horizontal. Pair availability varies by phase. Each comparison requires a valid baseline and target with both raters.
- Both releases are © their respective creators, 2025, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The [source index](../../docs/15-source-index.md) lists full attribution. The model contains aggregate coefficients only.

We match within each rater by mutual nearest cycle starts (100 ms tolerance), using absolute samples at 1,000 Hz for EmpkinS and 500 Hz for Guardian. Omit missing, ambiguous, artifact, out-of-window and out-of-order landmarks. Across all marked phases, 9,752 of 10,212 matched beat annotations in EmpkinS and 13,466 of 13,742 in Guardian passed. These counts include both raters. They cannot be interpreted as independent beats. For each rater take the median interval, with at least five accepted beats. Estimate pulse rate as 60,000 divided by median ECG window width in ms, regardless of ICG validity. Average the rater summaries. The estimand differs from a beat-weighted average.

## Conditional reconstruction in 15 held-out people

Train on 14 people, then reconstruct both visits and both tasks for the remaining person. Rotate through all 15. A ridge fit uses training-only standardization and minimizes mean squared error plus 0.1 times squared standardized slopes. The condition and task indicators are binary. The two rates are the pause and target-window pulse. The additional input is Q to B from the same pause. Units below are ms. Each person contributes the same weight.

| Inputs or rule | Overall MAE | Friendly | Stress | Interview | Math | Contrast MAE |
|---|---:|---:|---:|---:|---:|---:|
| Training mean | 17.36 | 16.85 | 17.87 | 17.53 | 17.19 | 14.54 |
| Condition and task | 17.32 | 17.90 | 16.74 | 17.61 | 17.03 | 13.88 |
| Current pulse | 14.21 | 14.97 | 13.44 | 13.72 | 14.69 | 13.15 |
| Condition, task and both rates | 14.14 | 14.71 | 13.57 | 13.52 | 14.76 | 14.41 |
| Same plus early interval | **11.71** | 12.15 | 11.26 | 11.23 | 12.18 | 12.67 |
| Carry early interval | 15.56 | 18.84 | 12.28 | 14.69 | 16.43 | 13.64 |
| Add fitted change from condition, task and pulse change | 11.97 | 12.15 | 11.78 | 11.90 | 12.03 | 12.03 |
| Add slope × pulse change | 16.10 | 18.47 | 13.72 | 15.35 | 16.84 | **11.40** |

Relative to the same model without the early interval the primary error change was −2.43 ms (11/15 improved, 95% interval −4.621 to +0.048). Relative to carrying the early interval it was −3.86 ms (10/15 improved, −7.745 to +0.048). Both upper limits exceeded zero. We used 10,000 fixed-error bootstrap resamples by person. These leave overlapping training sets fixed. Deleting one person and refitting the whole comparison gave point differences of −4.46 to −1.60 and −4.61 to −2.82 respectively.

The coefficient on the pause interval ranged from 0.478 to 0.621. Shuffling just these intervals as two-visit blocks at prediction time raised mean error to 16.41 ms. Twelve of 10,000 shuffled assignments were at least as good. This assignment diagnostic keeps a trained model fixed and breaks associations between inputs. It does not test the same hypothesis as the paired primary comparisons. Single-rater reconstructions gave 11.75 vs 14.60 ms for rater one and 13.95 vs 15.99 for rater two. Mean absolute disagreement in the interview medians was 7.9 ms in the friendly condition and 12.3 ms under stress.

The last column measures the error of the within-person contrast between the two conditions, averaged across tasks before taking absolute values. The observed mean contrast was −13.03 ms. The primary estimate averaged −11.85 ms, but its sign matched only 10/15. Current pulse alone got 13/15 signs. Improving a level does not ensure a better estimate of the effect of a condition.

## Moving to a tilt table

Fit the change in time on change in heart rate, constrained through zero, with each EmpkinS participant contributing four pairs. Freeze the slope (−0.20322 ms per beat/min). Apply it to observed rate changes from rest in Guardian. Add this adjustment to the same person's starting interval. No tilt measurements entered training.

| Target | Paired people | Mean rate change, bpm | Mean Q–B change, ms | Estimate, ms | Carry MAE | Adjusted MAE | Improved |
|---|---:|---:|---:|---:|---:|---:|---:|
| Tilt up | 18 | +18.63 | +21.75 | −3.79 | 22.53 | 26.12 | 1 |
| Horizontal again | 19 | −0.71 | −2.08 | +0.14 | 9.39 | 9.55 | 10 |

The paired error increase was 3.59 ms (2.59 to 4.56) on tilt and 0.16 ms (−0.40 to 0.75) on return. The two single-rater comparisons also showed longer intervals on tilt and only one improvement each. A separate posture-specific model would need its own held-out evaluation.

## Why a renal velocity peak needs a different clock

The [renal MRI](RENAL_WAVE.md) starts the clock at R. The files here have no measured R column. Under the stated segmentation convention, the current start is 0.65 times current R plus 0.35 times previous R. Consecutive windows share boundaries. Inverting this relation damps a first-cycle error by a factor of 0.35/0.65 per beat. We skip the first five cycles and require three usable beats per rater. See the [assumptions and sensitivity calculations](EJECTION_CLOCK_PLAN.md).

- In 22 supine rest windows the median Q–B was 135.5 ms. Estimated R–B had median 97.74 ms (middle half 92.66–111.29), and estimated Q–R had median 32.57 ms. Medians need not add. Across the five alternative R-clock calculations the R–B medians ranged from 97.54 to 98.14 ms. A shared segmentation bias would remain.
- The R-based version of the interview model reached 13.31 ms MAE vs 14.82 without the early measurement and 16.63 carrying it forward. On tilt, the separate R-based slope (−0.17585) moved the error from 24.18 to 27.29 ms.
- [Azad et al.](https://doi.org/10.1088/1361-6579/acb30e) measured a different Q-to-chest-vibration interval of 70 ± 9.6 ms and an ejection period of 300 ± 17.7 ms supine. A chest vibration feature, ICG landmark and ECG-referenced MRI cannot be interchanged. None of these volunteers were matched across studies.

## Reproduction

Download the two **revision 2** ZIPs from OSF outside the checkout. [The loader](ejection_clock_source.py) verifies member counts and SHA-256 on the named annotation subset. It never opens waveform members. The independent check uses a separate CSV reader, scalar matching and an augmented least-squares solve.

```sh
python -m tools.evidence.ejection_clock_fit "$EMPKINS" --check
python -m tools.evidence.ejection_clock_study "$EMPKINS" "$GUARDIAN" --check
python -m tools.evidence.ejection_clock_verify "$EMPKINS" "$GUARDIAN"
python -m pytest -q tests/test_ejection_clock.py
```
