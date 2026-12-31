# What did a first-hour blood measurement tell us about a later urine sample?

[Plan fixed before scoring](https://github.com/yj-yu/human-worldmodel/blob/1017dd2a293dc0d0dcb0d803f128ffbec48a3650/tools/evidence/URINE_SIGNAL_PLAN.md) · [Aggregate results](urine_signal_results.json) · [Population fits](urine_signal_fit.json) · [Independent calculation](urine_signal_verify.py)

**Little on average under this protocol.** The plasma glucose model predicted a rise in all 45 comparisons, including all eight observed decreases. Its error was nearly identical to that of the corresponding drink and time average. A separate experiment using prior urine readings illustrates why predicting a change and predicting a final value can lead to different conclusions about calibration.

[Interactive assay comparison](https://yj-yu.github.io/human-worldmodel/?lang=en#world/urine-signal) · [3D day and sample](https://yj-yu.github.io/human-worldmodel/?lang=en#world/urine-signal/day) · [Korean guide](../../docs/159-urine-signal.md)

## Study measurements

[Krug et al.](https://doi.org/10.1096/fj.11-198093) and [Weinisch et al.](https://doi.org/10.1016/j.celrep.2024.114416) describe one cohort of 15 healthy young men. The [HuMet files](HUMET_PROTOCOL.md) contain 16 spot urine measurements per person for glucose and creatinine. The two signals were positive at all 240 spots. We used all complete paired records for three scheduled four-hour challenges. The sample after the glucose challenge was the sample before lunch. We withheld each participant's entire record when predicting for that person.

The [laboratory methods](https://pmc.ncbi.nlm.nih.gov/articles/PMC11513335/) describe normalization of urine peak areas by osmolality and by each analyte's median on the instrument run day. The study grouped a person's samples together. Taking within-person ratios cancels a shared run multiplier, but processing variation can remain. We have no urine volumes or absolute glucose concentrations for this analysis.

| Scheduled challenge | Spots at start and +4 h | Median +4 h / start [quartiles] | Rises |
|---|---|---:|---:|
| 75 g glucose equivalent drink, day 3 | 08:00 and 12:00 | 1.085 [1.060, 1.409] | 13/15 |
| Chocolate liquid diet, day 3 | 12:00 and 16:00 | 1.117 [1.073, 1.281] | 12/15 |
| Formula with added fat, day 4 | 08:00 and 12:00 | 1.114 [1.019, 1.292] | 12/15 |

These are relative changes in an assay signal. For example, 1.085 times the starting signal means an 8.5% increase in that signal. It tells us neither the sugar content of urine nor how much ingested sugar appeared in it. The formula provided a prescribed third of daily energy. The lipid challenge aimed at 35 g fat/m². These records do not establish the effect of a specific snack. The fixed order confounds food, time and prior exposure.

## Primary result

The target was `log2(U4 / U0)`. The baseline used the average of this log ratio in the other 14 participants for that scheduled episode. We updated that prediction with starting plasma glucose and its one-hour change. Coefficients were shared across episodes after subtracting each episode's training means and using a pooled scale. See the [plan](URINE_SIGNAL_PLAN.md) for all penalties and inputs. Scores below are mean absolute errors in log2 units. A prediction off by a factor of two has error one.

| Prediction | All | Glucose drink | Liquid lunch | Fat drink | Decreases found |
|---|---:|---:|---:|---:|---:|
| No change | 0.26190 | 0.27442 | 0.25334 | 0.25794 | 0/8 |
| Episode median | 0.23212 | 0.26292 | 0.18061 | 0.25284 | 0/8 |
| Episode mean | 0.22561 | 0.23178 | 0.19051 | 0.25455 | 0/8 |
| Starting blood glucose | 0.22198 | 0.20795 | 0.19709 | 0.26089 | 0/8 |
| **Blood glucose through +1 h** | **0.22566** | 0.21562 | 0.19976 | 0.26159 | 0/8 |
| Same inputs, Gaussian kernel | 0.22056 | 0.20838 | 0.19733 | 0.25597 | 0/8 |
| Glucose and insulin through +1 h | 0.23179 | 0.22626 | 0.20804 | 0.26107 | 0/8 |
| Glucose and insulin through +2 h | 0.22700 | 0.20844 | 0.21889 | 0.25366 | 0/8 |
| Glucose through +4 h, concurrent | 0.22639 | 0.20326 | 0.20916 | 0.26675 | 0/8 |

- The primary difference versus the episode mean was **+0.00004** (95% paired participant bootstrap interval −0.01038 to +0.01128, 9/15 better). The criterion was not met. Refitting everything while omitting one person at a time gave differences from −0.00981 to +0.00600.
- The nonlinear alternative gave −0.00505 (−0.01646 to +0.00753, 11/15 better). All blood-only models predicted 45 increases. Matching the direction in 37/45 cases was achievable by always predicting a rise. We added the direction counts after seeing the planned sign agreement.
- Both people were withheld in a swap test. Assigning the recipient's own glucose inputs gave 0.22636 versus 0.22922 with a donor, a difference of −0.00287 (−0.01294 to +0.00835). Each recipient contributed once after averaging over donors.

## The starting sample changes the benchmark

We expressed the pre-drink spot as `u = log2(U0 / R)`, where R is the geometric mean of the same person's five fasting day-one signals. This needs six spot readings. It is an optional laboratory comparison.

| Prediction | All | Glucose drink | Liquid lunch | Fat drink | Decreases found |
|---|---:|---:|---:|---:|---:|
| Return to R | 0.24205 | 0.20416 | 0.25108 | 0.27090 | 6/8 |
| Earlier day-two spot and blood glucose | 0.23429 | 0.22497 | 0.20582 | 0.27208 | 0/8 |
| Starting spot u | 0.20408 | 0.18628 | 0.21307 | 0.21289 | 2/8 |
| Starting spot and blood glucose | 0.20253 | 0.17128 | 0.21805 | 0.21826 | 1/8 |
| Starting spot, blood glucose and insulin | 0.20051 | 0.16631 | 0.22266 | 0.21256 | 2/8 |

The combined spot and glucose forecast differed from the episode mean by −0.02309 (−0.05138 to +0.00939, 11/15 better). All 15 refits omitting one person favored the correction. The contrast against using the spot alone was −0.00155 (−0.01257 to +0.00985). The insulin variant had the smallest numerical error, but its interval versus the episode mean still included zero.

The combined prediction did better for the right recipient than for a donor by −0.04516 (−0.06902 to −0.01824). Keeping the spot fixed and swapping the blood readings alone reduced the difference to −0.00276 (−0.01305 to +0.00823). The spot itself appears important in this comparison. A starting value is also part of the target change.

### Keep the predictions fixed and change the question

Add u to a change prediction to express the endpoint relative to R. Since `log2(U4 / R) = log2(U4 / U0) + u`, the combined model's absolute error is identical before and after adding u. The reference error can change. An episode mean of endpoints uses no pre-drink spot. Adding u to a mean change assumes that individual starting differences persist in full.

| Signal used throughout | Mean change forecast | Combined | Mean endpoint forecast | Difference vs change mean | Difference vs endpoint mean |
|---|---:|---:|---:|---:|---:|
| Glucose | 0.22561 | 0.20253 | 0.20696 | −0.02309 | −0.00443 |
| Glucose / creatinine | 0.32208 | 0.25055 | 0.22744 | −0.07153 | +0.02311 |
| Creatinine alone | 0.32202 | 0.24192 | 0.22693 | −0.08011 | +0.01498 |

For glucose the endpoint contrast was −0.00443 (−0.05018 to +0.04159, 9/15 better). Both sensitivity analyses went from apparently favorable differences against the change mean to positive point estimates against the endpoint mean. Correlation between glucose and creatinine changes after removing episode means was 0.395. Ratio and creatinine changes correlated at −0.759. This can arise in part from their shared denominator. These controls do not establish a kidney mechanism.

Bootstrap intervals use 10,000 fixed-fit resamples of 15 participants. Training sets overlap. Other contrasts are descriptive. Only individual spot times are observed, with no one-hour urine sample in these three comparisons. Signals at intervening times, kidney filtration dynamics, urinary glucose mass and personal concentration remain unvalidated.

## Reproduction

Use the [three verified downloads](HUMET_PROTOCOL.md) in one local folder under their original filenames. Use Python 3.12, NumPy 2.5.5, pandas 3.1.2, pyreadr 0.5.9, narwhals 2.31.0 and pytest. Run from the repository root.

```sh
python -m tools.evidence.urine_signal_score /path/to/hu-files --check
python -m tools.evidence.urine_signal_verify /path/to/hu-files
python -m tools.evidence.urine_signal_assets --check
python -m pytest -q tests/test_urine_signal.py tests/test_urine_signal_browser.py
```

The independent program joins records using the calendar, uses linear ratios before taking logs, solves by augmented least squares and eigendecomposition, and checks the released scores, refits, assignments and coefficients. The exported coefficients were fitted to all 15 participants. They must be kept separate from scores of models trained on 14. No participant rows, kernel exemplars or calibrated glucose concentrations are included.
