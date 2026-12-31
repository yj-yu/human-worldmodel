# A 30-second activity history and the persistence trap

Can a model use recent motion to decide when to trust the current activity, a transition table, or a direct neural forecast? The context model did better than a constant blend, but missed the primary criterion against the table. Confidence filtering hid most of the changes. **Keep the transition table as the default comparison.** None of these forecasts should drive a safety decision.

This exploratory reanalysis uses the same evaluation participants as [the earlier activity study](DAILY_POSTURE.md). The [combination plan](DAILY_CONTEXT_PLAN.md) was committed at `b286b41d` after the earlier results were known. That prior information motivated the question and the choice of comparator. The [HARTH fit](daily_context_fit.json) was locked at `c6280731` before running the new methods on HAR70+. A new study with new participants would be needed for confirmation.

## What the models saw

A decision uses three seconds of synchronized accelerometry from the lower back and thigh. The target is the most frequent of nine activities in the three seconds **ending** 15 seconds later. For example, a decision at 30 s uses the 27–30 s measurement and predicts the 42–45 s label. Short intervening changes can disappear. The [change detector](EVERYDAY.md) answers a different question.

The base networks and the transition table are frozen. For training the new gates, each of 22 HARTH participants contributes probabilities from models and transition counts fitted without that fold. Two previously fitted inverse temperatures pool development labels across folds. The gate sees these as training inputs. It has 38,848 complete targets from 41,406 measurements. No HAR70+ data enter training. One 17-input gate uses present probabilities and movement, the other uses 46 inputs including up to nine previous intervals. Both use 400 full-batch Adam updates. The online variant adds a decaying adjustment based on the three earlier forecasts’ distances from newly available two-sensor recognition. It may reinforce mistakes. See the plan for all equations and constants.

In HAR70+ (ages 70–95), 2,259,597 synchronized readings yielded 14,932 complete measurements. 1,156 ended too close to a gap or recording boundary to have a target. Include the first decision of each run when eligible. Reset both the history and online state on gaps. Compute all predictions before using any reference labels. Each of the 18 people contributes the same total weight. Within a stratum give each represented person the same total weight again. The 11,367 unchanged and 2,409 changed windows describe **retrospective** strata. Their proportions vary by person, so a pooled proportion need not reconstruct the overall scores.

## External results

Brier score is the sum of nine squared probability errors per decision, averaged within each person and then across people. Lower is better. Log loss uses natural logarithms and a probability floor of 10⁻¹⁵. Accuracy is the percentage of correct top labels. Confidence is the mean probability of the top label.

| Method | Brier | Log loss | Confidence | Accuracy | Unchanged accuracy | Changed accuracy |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Carry recognition | .3408 | .8811 | 88.72% | 79.03% | 93.76% | 8.79% |
| Transition table | .2790 | .5501 | 76.97% | 80.89% | 95.18% | 13.03% |
| Direct neural | .2987 | .5774 | 75.21% | 79.23% | 91.67% | 18.84% |
| Equal blend | .2898 | .5636 | 79.83% | 80.46% | 94.49% | 13.53% |
| Fitted constant | .2865 | .5584 | 76.50% | 80.26% | 93.99% | 14.69% |
| Present gate | .2856 | .5580 | 76.17% | 80.50% | 94.47% | 13.92% |
| Context gate | .2833 | .5524 | 77.92% | 80.48% | 94.31% | 14.37% |
| Online update | .2835 | .5525 | 77.72% | 80.41% | 94.10% | 14.88% |

The primary difference in Brier (context minus table) was **+0.00429**, 95% interval **−0.00200 to +0.01043**, with improvement in 6/18 people. It did not meet the prespecified criterion. Resample the 18 paired person-level differences 10,000 times with PCG64 seed 70101. Percentile intervals condition on the fitted parameters. They do not account for comparing multiple alternatives, prior inspection or a new training sample.

| Secondary difference | Mean | 95% interval | People improved |
| --- | ---: | ---: | ---: |
| Context minus present | −.00231 | −.00542 to +.00048 | 12/18 |
| Context minus fitted constant | −.00318 | −.00531 to −.00112 | 13/18 |
| Online minus context | +.00020 | −.00047 to +.00074 | 6/18 |

Context assigned 26.0%, 29.6% and 44.4% on average to Carry, Table and Direct respectively. On changed windows, context had **higher** Brier than the present gate in all 18 people. Updating from recognition reduced changed-window Brier by .00626 while increasing unchanged-window Brier by .00192. This secondary observation does not establish that adapting helps overall.

## How confident errors survive deferral

Retain a window when its largest probability reaches the cutoff. Coverage is the fraction of the person-balanced probability mass retained. Accuracy conditions that same mass on retention. Thus a person with very few retained windows contributes less after selection. Suppress conditional accuracy for fewer than five contributors. Counts below are raw windows.

| Method and cutoff | Overall coverage | Retained accuracy | Changed coverage | Changed accuracy among retained |
| --- | ---: | ---: | ---: | ---: |
| Table ≥60% | 84.6% | 86.5% | 61.6% | 1.7% |
| Table ≥80% | 50.0% | 95.0% | 10.1% | 0/241 |
| Direct ≥80% | 44.5% | 95.9% | 6.3% | 0/148 |
| Context ≥60% | 81.0% | 86.8% | 56.6% | 2.7% |
| Context ≥80% | 50.4% | 95.1% | 9.8% | 0/233 |
| Online ≥80% | 50.5% | 95.1% | 10.1% | 0/237 |

A **post hoc** audit found that all 241 high-confidence changed-window table forecasts chose the video label at issue. So did all 233 for context. Conditioning on a subsequent change makes these persistence forecasts wrong by definition. We cannot know that condition at decision time. Raw retained counts may overlap across methods. These counts are not independent trials. A future evaluation should test signals of intent before activity changes and evaluate the costs of false alarms and missed events on new people.

[Complete aggregate results](daily_context_results.json) include all eight methods, both thresholds, mean component weights, all contrasts and all strata. No participant rows are distributed.

## Reproduction

Use the [checked UCI archives and environment](DAILY_MOTION_REPRODUCE.md). Credit Logacjov et al. for HARTH and Logacjov and Ustad for HAR70+ (CC BY 4.0). Retain original ZIPs, intermediate networks and participant-level files outside the repository. The previous base SHA-256 is `abe8ae3e19360704c0f1c337530a82ba145821d48f5e7b851bc882c91035b195`. The combination SHA-256 is `c577de5332848f2a17fed521bebd318579697b52420e65a438ec1ed6c0637291`.

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
export PYTHONPATH="$PWD:$PWD/src"
train=/private/path/harth.zip
external=/private/path/har70.zip
python -m tools.evidence.daily_context_model "$train" --out /private/path/context.json
python -m tools.evidence.daily_context_verify "$train"
python -m tools.evidence.daily_context_score "$external" --write
python -m tools.evidence.daily_context_verify "$external" --evaluation
python -m pytest -q tests/test_daily_context.py
```

The first two commands independently reconstruct the base fold estimates, so allow extra CPU time. The original run reused the saved HARTH fold fits after verifying both temperatures. Small platform-dependent floating point differences may affect digests. The second command reconstructs gate inputs in a streaming loop and optimizes with PyTorch autograd. The stored gates agree to below 1.1 × 10⁻¹³ in the original run. The final two Python modules use the frozen release. The verifier reconstructs the scores by a second calculation, including all 12 bootstrap intervals. Test fixtures swap all labels and overwrite later sensor samples to check causality.

## Offline comparison and CSV

```sh
python -m tools.evidence.daily_context_assets --external "$external" --check
python -m tools.evidence.daily_context_browser "$train" "$external"
node tests/world_daily.cjs
```

The ten replays reuse the [group definitions](daily_motion_assets.py). Recompute predictions within each clip with an empty history at clip start. This makes replay inputs available on the visible clock. Full-run statistics above use the original run boundaries. They apply to the whole evaluation archive. Selected replays are descriptive examples with known endpoints. Never measure accuracy on their group averages.

For each three-second decision, compute the 17- and 46-input gates separately for every contributing clip. The online offset starts at zero and first updates for the decision at 18 s. Average each person's probabilities and component weights, then average across people. Group mean weights applied to group mean probabilities need not recover group forecasts. Display constants and manual blends by linear combination of the three displayed components. Short decimal rounding of replay means affects only the display. Evaluation uses full precision.

In the [offline viewer](../../docs/155-daily-motion.md), `uniform`, `fixed`, `current`, `context` and `online` rows predict the activity in the three-second interval ending at `for_end_s`. The `_weight` suffix gives the corresponding weight on `carry`, `transition` or `future`. Each row becomes available at `available_s`, 15 s before the target. The current recognition itself is called `pair`. A user file supplies no video labels. Its target-time recognition is a noisy comparison, so no user accuracy can be inferred. Local histories are cleared on file replacement and are never fitted back into the downloadable population files.

A separate CPU run rebuilt the five sets of omitted-fold networks and both gates from the original HARTH archive, without cached folds. It reproduced the frozen file byte for byte with the package versions above. The offline browser check covered all 56,338 input windows in the two archives. The 3,380,280 mixture probabilities and component weights differed from NumPy by at most 2.19 × 10⁻¹¹.
