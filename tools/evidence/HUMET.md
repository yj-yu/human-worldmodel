# The signs changed after the same lunch. The forecasts missed it.

[Plan before comparing outcomes](https://github.com/yj-yu/human-worldmodel/blob/19d534c5861b80e1ab97e6df098000be13903f36/tools/evidence/HUMET_PROTOCOL.md) · [Aggregate results and population fit](humet_results.json) · [State transition](humet_model.py) · [Trajectory training follow-up](HUMET_TRAJECTORY.md) · [Korean training plan](../../docs/35-training-plan.md)

**Can a model use morning blood measurements to predict how the same person will respond to two nominally identical lunches?** In this small sample, adding a slowly decaying average of two earlier measurements did not improve the paired glucose forecast. The simplest forecast of *no difference* had lower mean absolute error than either learned transition. Both transitions predicted the wrong direction for the mean difference three hours after lunch.

![Observed and predicted differences across two lunches, and held-person error](humet.svg)

## What the study measured

[Krug et al.](https://doi.org/10.1096/fj.11-198093) and [Weinisch et al.](https://doi.org/10.1016/j.celrep.2024.114416) describe **one** cohort of 15 healthy young men. The [full protocol and data description](https://pmc.ncbi.nlm.nih.gov/articles/PMC11513335/) identify the three standard liquid diets, the glucose and lipid challenges, a cycling test and a cold exposure. See also the [public HuMet Repository](https://humet.org/).

- **A** was a noon standard liquid diet on day 2. Four hours earlier, the same formula had ended a 36-hour fast.
- **B** was the same prescribed lunch on day 3 in a separate block. That morning the men received a 300 mL drink equivalent to 75 g of glucose. Each lunch was intended to provide one third of the participant's energy requirement.
- These are two histories in a fixed order. Fasting, earlier food, the preceding day, visit and order are confounded. Day 2 comes first for everybody. Calling the difference a causal effect of the morning drink would be unjustified.

We verified 840 plasma timepoints with all three assays, 56 per person. The unfilled release has 48 additional rows with none of the three assays, including three fractional time labels. We excluded those rows. The comparison uses only the matched subset of times specified in the plan. Glucose and lactate are reported in mg/dL. The insulin axis says `muU/ml`, displayed here as µU/mL. The other assays use other scales. Plasma glucose here is distinct from a CGM reading. **Urine glucose** in the same release is a normalized mass spectrometry signal from spot specimens. It does not supply a concentration, timed volume or excreted mass. We did not use it as a training label.

## One shared hourly update

A step predicts the next glucose, insulin and lactate from their current values, traces of scheduled events and, in one version, a slow summary of prior measurements. Event onsets increase two traces per type. The same transition applies each hour. After the forecast starts, its predicted state supplies the next input. Cycling and cold are protocol events. An event unit cannot be interpreted as a metabolic equivalent, power or amount of sugar.

Each training fold had 14 people × 20 observed one-hour pairs, from six episodes per person. We did not create hourly samples for missing times. We used the earlier breakfast observations as history and did not train on a synthesized breakfast curve. We fit the two ridge regressions separately. The training objective is one-step squared error in fixed scaled coordinates. Our evaluation concerns four-step absolute error in differences. These objectives can disagree.

Both models see the earlier scheduled drinks. Both see the three measurements at noon. The extra memory is the average of the 08:00 and 10:00 measurements minus the noon measurement, decaying with a two-hour half-life. The comparison measures this one summary. It does not establish that history in general has little value.

## Results on people absent from training

All errors average the available horizons within each person and then average over people. Positive B − A means a higher value after lunch B. In the main test the target is the **within-person difference between the two observed levels** at the same horizon. Each forecast uses its own morning only. The difference between group means is useful for displaying trajectories but is not the scoring target.

| Paired error in B − A | Glucose, mg/dL | Insulin, µU/mL | Lactate, mg/dL |
|---|---:|---:|---:|
| With earlier measurements | 15.226 | 14.063 | 3.711 |
| Refit without earlier measurements | 14.051 | 13.252 | 3.482 |
| Mask the summary after fitting | 13.833 | 13.263 | 3.530 |
| Other 14 people's means per lunch and hour | 13.712 | 11.953 | 3.758 |
| Pooled lunch curve, predicts zero difference | 13.990 | 13.640 | 3.953 |
| Keep each noon observation | 22.570 | 15.873 | 3.441 |

The **primary contrast** was +1.175 mg/dL for adding the earlier measurements. Four people improved, eleven worsened, none tied. The percentile interval from 10,000 participant resamples with refitting was **−0.302 to +3.001**. No draws were dropped. With forecasts fixed the interval was −0.241 to +2.891. Removing one additional participant throughout training and evaluation gave +0.693 to +1.500. The uncertainty includes benefit and harm. With 15 people, overlapping training folds and a nonrandomized sequence, these are sensitivity checks.

For changes relative to noon we subtracted the measured starting gap from *both* target and prediction, so the absolute errors are algebraically identical. The [results file](humet_results.json) reports both sets of levels. Errors in the estimates of change would differ if the visits started with missing or estimated values.

| Hours after lunch | Mean measured gap | With morning labs | Without | With, MAE | Without, MAE |
|---|---:|---:|---:|---:|---:|
| 1 | −7.34 | −4.33 | −2.60 | 20.71 | 19.41 |
| 2 | +1.51 | −2.79 | −1.42 | 14.33 | 12.23 |
| 3 | +12.13 | −1.84 | −0.92 | 17.34 | 16.18 |
| 4 | +3.02 | −1.23 | −0.62 | 8.53 | 8.38 |

**Exploratory direction check, added after viewing the mean curves.** At three hours B exceeded A in 13 people. The fitted model with memory predicted this for three people, the refit for none. Eight people had a negative gap at one hour and a positive one at three hours. The 95% participant resampling intervals for the mean observed gap at those two times were [−20.01, +4.73] and [+4.42, +19.72] mg/dL. These are unadjusted descriptive intervals. The sign of the mean is not an individual outcome.

## What happens without examples of one sequence?

These outcomes score each **visit**, independently of the other lunch. The reference curve for an unseen lunch uses the other 14 people's opposite lunch. Removing B also removes the same afternoon's cycling episode, which would otherwise expose later B observations. The day 3 glucose test ends with the pre-B observation.

| Plasma glucose MAE, mg/dL | With morning labs | Without | Mean reference | Hold start |
|---|---:|---:|---:|---:|
| A, both lunches in training | 13.41 | 13.30 | 12.48 | 21.96 |
| A, no A in training | 15.09 | 14.43 | 12.63 | 21.96 |
| B, both lunches in training | 8.88 | 8.69 | 7.52 | 20.50 |
| B, no B or cycling in training | 10.05 | 9.69 | 9.66 | 20.50 |

The other four episodes had glucose MAE with vs without memory of 19.35 vs 19.29 (glucose), 4.76 vs 5.42 (cycling), 11.38 vs 11.44 (lipid) and 5.25 vs 4.85 (cold). Each of the activity and cold tests covers only two hours. For glucose and lipid there were no earlier same-day observations. Differences there arise from refitting the shared weights. For cold exposure, holding the starting value was better than either transition. All outcomes after the primary comparison are exploratory.

## Audit and interpretation

- The absolute-clock [second implementation](humet_check.py) solves augmented least squares directly. It agreed within 10⁻⁹ on 3,780 scalar forecasts from the full, refit and masked models, including the sequence exclusions. The separate primary estimate was +1.17501048. We checked a resample by literally duplicating one person's training pairs and dropping another.
- Replacing every measurement of the scored person except the three allowed times left all six predictions unchanged for each lunch, 180 checks. This includes masking the other visit. Code for the transfer check has a further synthetic test replacing all later observations.
- Across folds, the spectral radius of the three-state feedback block was 0.355–0.592 with memory and 0.410–0.601 without. Both sets of models can forget a disturbance quickly. The decay of the event and memory inputs was fixed by design. Three raw insulin predictions went below zero when masking the summary after training, all during cycling. No other reported validation condition needed the nonnegative floor.
- The full-sample fit uses 300 observed transitions. The public matrices are sums across all 15 participants. They permit refitting in the browser. This fit has no held-out score. Use the separate held-person results above for performance. The demo should keep simulated, cohort-average and evaluated paths visibly distinct.

**Next experiment.** With a new randomized sequence, compare the same state transition trained for one-step prediction and for multi-hour rollout. Predefine a contrast of signed errors at early and late horizons and a simpler time-specific mean baseline. Vary the timing of the prior meal independently of its composition. Include a third repeat to measure day-to-day variability. Until then, these results describe a failure in this dataset, not a general rule for personalized diets.

## Reproduce

Use Python 3.12 with NumPy 2.5.5, pandas 3.1.2 and pyreadr 0.5.9. Use a local directory **outside the checkout** for the [public data files](https://github.com/SystemsMetabolomics/HuMet-Rep/tree/8d53f6d8c46ca48bf4ce0157b16bad4f9cb4a21a/data). Follow the maintainers' data terms and cite the two papers. The article's license does not by itself determine the license of every repository file. We provide links and derived summaries only.

```sh
base=https://raw.githubusercontent.com/SystemsMetabolomics/HuMet-Rep/8d53f6d8c46ca48bf4ce0157b16bad4f9cb4a21a/data
folder=$(mktemp -d)
for file in info/sample.rds info/met.rds measurements/df_none_raw.rds
do
  curl --fail --location "$base/$file" --output "$folder/$(basename "$file")"
done
OPENBLAS_NUM_THREADS=1 python tools/evidence/humet_study.py "$folder" --check
python tools/evidence/humet_figure.py --check
python -m pytest -q tests/test_humet.py
```

Hashes are in the [plan](HUMET_PROTOCOL.md) and checked before decoding each file. For a new result run the same scripts without `--check`. No participant table, identifier, credential, imputed input, raw file, lab assay or hidden model service is needed in the deployed demo.
