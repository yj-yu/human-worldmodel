# Does remembering one response per food help predict the difference on a repeat?

[Previous question about different actions](GLUCOSE_TRANSFER.md) · [Study index](../../docs/15-source-index.md)

## Status and question

Analysis plan for an exploratory secondary analysis. The design follows the negative result for [two unobserved visits](GLUCOSE_TRANSFER.md). This time we supply one complete meal test for **each** of two foods. We evaluate the difference between their responses on held-out repetitions.

Before committing this plan we read the papers or abstracts below, obtained the public CGM file, checked the hash, column names, sample-time grid, food and repetition labels and counts. We have not inspected the glucose column of the Wu download or computed its outcomes. We have already used Hall meal curves in [earlier work](MEAL_LEARNING.md). This is a public timestamp for analysis choices. There is no preregistered clinical trial.

**Primary question.** Does adding the food-specific remainder from a person's first labelled tests reduce the error of the two-food difference on tests labelled 2, compared with learning a single response scale for the person? A stronger response to all foods can produce large, repeatable glucose peaks without helping distinguish the particular foods.

## Why separate scale and detail?

- [Wu et al.](https://doi.org/10.1038/s41591-025-03719-2) describe replicated challenges with seven foods at 50 g total carbohydrate. Their paper assesses reproducibility and metabolic phenotypes. The [CGM download](https://cgmdb.stanford.edu/data/) has a subset of the published participants and some additional conditions. Smoothing in the source can use an entire meal trace. We hide complete traces, including the target baseline.
- [Hall et al.](https://doi.org/10.1371/journal.pbio.2005143) studied three standardized meals. This release gives a second prediction task. Both studies involve Stanford. We have no guarantee of disjoint participants. Do not link IDs or pool the sources.
- [Hengist et al.](https://doi.org/10.1016/j.ajcnut.2024.10.007) measured responses to duplicate presented meals in an inpatient setting. Their portions and setting differ from these challenges. The [Toh et al. abstract](https://doi.org/10.1038/s41430-024-01457-1) also describes within-person variation.
- The abstracts of [Zhang et al.](https://doi.org/10.1016/j.ajcnut.2025.04.015) and [Della Corte et al.](https://doi.org/10.1016/j.ajcnut.2026.101363) motivate an individual sensitivity term and a serious scaling comparator. Our predictor uses a person's prior meal trajectories. It does not reproduce their methods or use published glycemic indices.

## Files and selection

Only the CGM column, anonymous grouping labels, food, repetition label and relative time enter the primary analysis. No clinical, genomic or other linked files. Keep all individual data and predictions local and out of the repository. Publish source links, checksums, code and aggregate statistics only.

- [Wu CGM](https://web.stanford.edu/group/genetics/cgmdb/data/data_cgm.csv), SHA-256 `53d8ea2b3fa560b87183485186a01f34678aa55bc9f9351a31c0b611846b6f72`. The file has 588 labelled curves from 38 IDs. Each has 40 points from −25 to 170 min in 5 min steps. Treat the glucose values as mg/dL per the article. Use `foods` in {Beans, Berries, Bread, Grapes, Pasta, Potatoes, Rice} with no mitigator. Use only `rep` 1 and 2. Ignore further repeats. Before any outcome exclusions, 36 people have 278 within-person pairs with both replicates of both foods.
- [Hall S6](https://doi.org/10.1371/journal.pbio.2005143.s015), SHA-256 `fc2173e903216dd119652284a5ee0b196fd365f7796432fe67c85993592096c9`. Use the unmodified [window function](transfer.py), including its exact 180 min span and onset convention. Keep food and replicate separated. Include CF, PB and Bar. Report per-release attrition.
- For both, use eight glucose changes at 15, 30, …, 120 min relative to the median over −15, −10 and −5 min. Require finite samples at all eleven times. No imputation, filtering by rise, averaging across repeats for the held-out person, or adjustment using any target curve. Retain negative changes. The target baseline is used only to define the scored outcome. Effects of the published spline smoothing cannot be removed here.
- Work in sorted ID and food order within each release. For each person, all unordered pairs with both labels available for both foods contribute. Give each person equal mass, then each pair within that person equal mass, then each time equal mass. Singletons can contribute to other people's training means or the person's scaling estimate if on the reference side. Repetition order is a label. The releases do not establish that every source meal preceded every target meal in calendar time.

## Training and rollout

Write `m_f` for the training mean curve of food `f`. First average available repeats 1 and 2 of a food within each training person, then average across people with that food. Recompute these means after every exclusion.

For a new person, read the set `S` of available label-1 curves. Prediction can be done incrementally as they arrive. For each such curve `y_f` store its residual `r_f = y_f − m_f`. A single gain `g` pools evidence across foods. With `L = 8`,

```text
g        = Σ_f dot(m_f, r_f) / (Σ_f dot(m_f, m_f) + |S| L · 10²)
scale_f  = g m_f
detail_f = r_f − scale_f
ŷ_f      = m_f + a scale_f + b detail_f
```

The units of the stabilizer are squared mg/dL. It is fixed for all fits. The decomposition is algebraic. The detail contains day-to-day variability and sensor error as well as any persistent food-specific signal. For a pair A and B take `ŷ_B − ŷ_A`. Use the same gain for all foods in that person. A common additive correction would cancel in every difference. Each predictor is defined before opening either target curve.

**Nested exclusion.** For each outer test person, exclude all their meals from training, even food types outside a given contrast. Inside the remaining population, take each training person with an eligible pair in turn, exclude that inner person as well, compute training means, derive scale and detail features from label 1, and form targets from label 2. Fit one set of coefficients using the resulting inner held-out examples. For the outer person recompute means from everyone except that person and use only that person's available label-1 outcomes. Repeat until everyone eligible has been scored. No tuning based on outer scores.

Estimate `a,b` by minimizing the person-balanced mean squared error of the **contrast** plus `25 (a² + b²)`. Restrict both coefficients to [0,1]. Treat one slope constrained to zero as fixed and refit the other when needed. Include these comparators.

| Predictor | Definition |
|---|---|
| Zero | Equal responses for all foods, scoring only the contrast |
| Condition mean | `a=b=0` |
| Copy | `a=b=1`, reproducing the whole label-1 response |
| Scale | Learn `a`, fix `b=0` |
| Shrink | Learn `a=b` as a single parameter with penalty `25 a²` |
| Scale and detail | Learn both coefficients separately |

We fit the update rule across people. The state for a new person is inferred only from that person's reference set. The same rule permits an arbitrary number of prior curves for different foods. The study concerns repeat prediction for known meals. It cannot evaluate brand-new foods from composition alone.

## Scoring and uncertainty

The **single primary comparison** is the paired difference in mean absolute error in mg/dL for the two-food contrast, scale and detail minus scale, in Wu from label 1 to 2. Average absolute error at the eight samples inside each pair, then pairs within a person, then people. Negative favors retaining food-specific detail. Report the number of people with a strict reduction (ties within 10⁻¹⁰) and a descriptive 2.5th to 97.5th percentile interval over 10,000 resamples of people with replacement (NumPy default_rng, reset seed 20261221 per comparison). Keep fitted folds fixed. Also delete each Wu person, including those who contributed only to training, redo the full nested analysis and report the range of the resulting primary differences. Neither procedure captures every source of uncertainty.

Report all comparator errors including unfavorable results, errors for each food level using the same pair weights, and the error in the signed mean difference over eight time points. For that signed mean difference report direction agreement, giving half credit to ties including zero predictions. This direction endpoint can be unstable near zero. Compare against the condition mean and report the fitted coefficient range. For context, decompose the mean squared error change relative to the scale prediction. If `e` is the scale error (prediction minus observed) and `δ` the revision, the change equals `2 mean(e δ) + mean(δ²)`. Do this for the full predictor, condition mean, shrink and copy.

### Secondary tests

1. Train and score in Hall with identical settings. Also apply the two slope fits learned with all Wu participants to Hall, keeping Hall's food means estimated without the test person. This only transports the update rule. Unknown participant overlap and previous use of the Hall outcomes limit interpretation.
2. Reverse source and target labels in both releases, refitting all slopes. Each direction uses the same meal tests and cannot count as new evidence.
3. Retain the original direction. Consider only pairs with at least one available label-1 food **outside the pair**. Estimate the gain using only those other foods, preserving the original fitted coefficients. Compare scale alone, which now sees neither source outcome of the pair, with the full predictor that can also use the two source residuals. Recalculate the latter's detail using the restricted gain.
4. For Wu, test a perturbation of a shared base food. Compare rice against rice preceded by fat, fiber or protein. Use only labels 1 and 2 of `Rice`, `Rice+Fat`, `Rice+Fiber` and `Rice+Protein`. There are at most 39 eligible pairs in 16 people. Get the four mean curves from all other people and the gain from this person's available source set among the four. Apply the slopes trained in that outer fold on the seven plain foods unchanged. Each pair is preloaded minus plain rice. Preload timing relative to the baseline can affect the result.
5. As a baseline sensitivity check for Wu, retain the same eligible curves but score glucose **levels without subtracting the baseline** in the prediction and training problem. Recompute means, gains and slopes. This answers a different question and retains any between-visit shifts in absolute glucose.

## Limits and verification

- Different days can differ in compliance, baseline, other intake, activity and measurement. Results concern predicting a measured repeat difference. They cannot identify an individual causal effect or an optimal diet. The common scale and the residual cannot be interpreted as validated organ parameters.
- Verify full exclusion of a test person's target outcomes by replacing them with arbitrary finite values. Predictions must be invariant to those replacements, to ID renaming and to the order of the two foods, after accounting for contrast sign. Confirm the equality of the literal copy and `a=b=1`, and that identical histories imply zero contrast.
- Independently recalculate nested fits using a different optimizer and recompute predictions using the browser-compatible recurrence. Document tolerances and maximum discrepancies. Test small, fully synthetic panels in CI. Keep individual files, per-person fits and predictions out of version control.
- No claim of personalized benefit on the basis of level improvement alone. Even a favorable primary difference must be compared with simple shrinkage, the training means, other conditions and repeatability in new data. No use for care or dosing.
