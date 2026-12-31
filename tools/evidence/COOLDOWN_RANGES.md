# Coverage when both pulse and systolic pressure matter

This is a **reuse analysis** following the [point study](COOLDOWN.md). We wrote the [range plan](https://github.com/yj-yu/human-worldmodel/commit/87ba1ead0118029b8c9a3b91f1a18c4f6abb5cd1) after examining point errors and fixed ranges on the temporal test. Inputs and outputs are unchanged. These descriptive results are sensitive to that reuse and to the chosen scales. There was no model selection or recalibration using 2003–04 labels.

## A single point in time, two measurements

The original pulse and systolic ranges targeted 90% inclusion separately. On the same 1,120 cuff-complete records in 2003–04, their intersection included both +110 s measurements **897 times**. Each observation counted once. A miss of either signal is a joint miss. The following comparisons use the three-pulse update for heart rate and both signals for systolic pressure.

| Rule | Both inside | Pulse only outside | Pressure only outside | Both outside | Mean pulse span (bpm) | Mean systolic span (mmHg) | Mean area |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Two marginal 90% ranges | 897 (80.1%) | 99 | 106 | 18 | 23.21 | 35.57 | 826 |
| Two marginal 95% ranges | 999 (89.2%) | 56 | 58 | 7 | 28.65 | 44.04 | 1,262 |
| 90% paired maximum, fixed scales | 992 (88.6%) | 72 | 47 | 9 | 26.73 | 45.82 | 1,225 |
| 90% paired maximum, local pulse scale | 988 (88.2%) | 105 | 24 | 3 | 24.13 | 56.69 | 1,368 |

Area is pulse span × systolic span, in bpm × mmHg. No rule reached 90% simultaneous inclusion in this sample. The 95% pair covered 102 more records than the 90% pair, increasing mean area by about 53%. Scaling the pulse contribution to the paired maximum produced a **larger** average area with more misses than keeping the scales fixed. Neither simultaneous procedure supplies coverage across multiple times. Marginal pulse calibration used all eligible people in its cycle, so the nested subset can also differ by selection.

## How should the pulse range change after the first recovery reading?

All 1,177 complete pulse records are used for this comparison. The point estimate is held fixed within each block. The interval score is in bpm and penalizes width plus 20 times distance outside. Lower is better. Each rule's width was calibrated on 2001–02, with the scale function trained only on 1999–2000.

| Point predictor | Range | Mean score | Mean width | Inclusion | If pulse initially rose (n = 25) |
| --- | --- | ---: | ---: | ---: | ---: |
| Three pulses | Fixed | 34.09 | 23.21 | 89.55% | 60% |
| | By first fall | 33.41 | 23.08 | 89.63% | 72% |
| | Local scale | 33.24 | 23.15 | 89.04% | 60% |
| Neural ensemble | Fixed | 32.62 | 22.79 | 89.80% | 64% |
| | By first fall | 32.12 | 22.91 | 89.97% | 80% |
| | Local scale | 32.10 | 22.32 | 88.95% | 64% |
| Additional history | Fixed | 30.31 | 19.77 | 86.66% | 48% |
| | By first fall | 29.50 | 19.82 | 87.34% | 76% |
| | Local scale | 29.27 | 19.65 | 86.83% | 52% |

The planned descriptive comparison changed mean interval score by −0.84 [−1.73, −0.16] bpm (10,000 paired resamples) and included 1,048 readings. This passed the specified score and 89% overall coverage criteria, yet had six fewer hits than the original range. Among final exercise readings of 140–159 bpm inclusion went from 87.2% to 85.9%. In the rising group the first-fall range widened from 23.21 to 30.33 bpm but still missed 7 of 25. Only 32 calibration cases were in this stratum. None of these results establish a reliable individual interval.

## How the public replay works

We also computed group means at six common **exact** protocols (2–7 in Appendix H) with at least 50 cuff-complete records each. There were 818 matches among the 1,120 records. The rest may include protocol changes and rarer assignments. This is a visualization subset. Each forecast was made with the individual's own allowed inputs **before** averaging. The reported group MAE is the mean of individual absolute errors, which can exceed the absolute difference of the means. Never display the individual ranges around those group means.

The browser carries precomputed aggregates and frozen coefficients. For a local example it evaluates the models on the device. In the replay it exposes measured group outcomes separately. At +50 s the revised clock uses the new reading from that instant. The trapezoidal phase integral retains every prior beat. Animation, stroke volume and oxygen per beat are simulated. The analyses test timestamps, not the trajectory between them.

## Reproduce

Follow [the lock](COOLDOWN_LOCK.md). No survey files are needed by the asset check or the synthetic tests. The browser verifier pipes only required predictors to a local Node process, with no per-person files or logs. Its tolerance is 3 × 10⁻¹⁰. It checks all six served pulse estimates and five systolic estimates including their range calculations.

```sh
python tools/evidence/cooldown_ranges.py "$work"
python tools/evidence/cooldown_replay.py "$work"
python tools/evidence/cooldown_assets.py --check
python tools/evidence/cooldown_browser.py "$work"
python -m pytest -q tests/test_cooldown.py
```

[All interval results](cooldown_ranges.json) · [Six group replays](cooldown_replay.json) · [Scoring choices](COOLDOWN_RANGES_PLAN.md)
