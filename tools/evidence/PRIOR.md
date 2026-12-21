# How long is a prior test informative?

[Initial plan](PRIOR_PROTOCOL.md) · [Aggregate scores](prior_results.json) · [Follow-up plan](PRIOR_UPDATE_PROTOCOL.md) · [Matched targets](prior_update_results.json) · [Fitted moments](prior_fit.json) · [Learned weights and mismatches](PRIOR_BLEND.md) · [Korean training plan](../../docs/35-training-plan.md)

In this secondary analysis of SUGAR, prior post-infusion glucose and insulin measurements helped predict plasma glucose during a later oral challenge. Their incremental value was smaller once the first oral response was available. Individual errors often worsened. **All results concern internal held-out prediction in this one cohort.**

## Source and clock

[Armin Ahmadi, SUGAR study metadata, Figshare v1](https://doi.org/10.6084/m9.figshare.24978102.v1), CC BY 4.0 per [DataCite](https://api.datacite.org/dois/10.6084/m9.figshare.24978102.v1). We transformed measurements, paired visits, computed summary statistics and fit models. No participant rows or identifiers are released. The [study report](https://doi.org/10.1681/ASN.2015070756) and [incretin analysis](https://doi.org/10.2215/CJN.0000000000000566) describe 98 people, including 59 with chronic kidney disease. The public workbook contains 99 unique keys. We cannot establish the reason for the discrepancy. One key lacked a complete series on either visit and three had complete IV measurements only. We kept **95** with both profiles. All 95 had a combined filtration estimate and 56 were below 60 on the reported scale. That split alone cannot establish a diagnosis.

- The earlier visit included a short intravenous glucose tolerance test (IVGTT) and an insulin clamp. Only the short IV test is used. The protocol reports a 20% dextrose bolus of 11.4 g/m² over 60 seconds. We averaged the three named fasting observations and used 15 subsequent pairs from minutes 2 to 30 on their irregular grid. The reported minute 1 sample was unavailable as a named column. The four added features are mean changes over 2–10 and 10–30 minutes in glucose and log(1 + insulin), integrating linearly between observations. They describe circulating concentrations. They do not identify secretion or clearance.
- Approximately one week later the participants took 75 g of oral glucose. We used the named minute 0 values and measurements at 30, 60, 90 and 120 minutes, as in our earlier [oral-only external test](CHALLENGE.md). The publication averages three oral fasting samples. We avoided intermediate labels with uncertain timing. The present study reuses the oral data, with a new paired question. Treat glucose as mg/dL and insulin as µIU/mL equivalents throughout. Units are inferred, not established by column labels.
- The [initial project plan at e003128](https://github.com/yj-yu/human-worldmodel/blob/e0031282570b138efa16b60a0da00de821aadc3d/tools/evidence/PRIOR_PROTOCOL.md) preceded paired scoring. The workbook layout, missingness and earlier oral results were known. The [follow-up at d077e51](https://github.com/yj-yu/human-worldmodel/blob/d077e51488467d5f63f13f877c3da40c03a3f928/tools/evidence/PRIOR_UPDATE_PROTOCOL.md) explicitly followed the first scores. Neither is a registered trial or an independent confirmation.

## Learning and replay

For a forecast of one person remove both visits from model fitting. Compute the remaining 94 participants' mean and population covariance C on 16 coordinates. These include two fasting pairs, four IV summaries and four oral changes from fasting in each of the two channels. Transform insulin before averaging, subtracting or integrating. Use Σ = C + 0.2 diag(C), with diag here denoting the diagonal matrix of variances. For observed coordinates H and future coordinates F update the mean and covariance as follows.

```text
predicted change = μF + ΣFH solve(ΣHH, xH − μH)
remaining covariance = ΣFF − ΣFH solve(ΣHH, ΣHF)
```

Add back oral fasting levels. The inverse log transform gives an insulin median under the model. These predictions condition at discrete draws. There is no estimate of the path between draws. In the primary comparison, the two fasting measurements at each visit are available to both models. One also sees the IV response. Average absolute glucose errors within a person before averaging between people. Bootstrap people in pairs across views with replacement, refitting the model and excluding **all copies** of a held-out person. Intervals are 2.5th and 97.5th percentiles of 5,000 refitted estimates. They omit sources of uncertainty such as analysis choices, assay units, study enrollment and external transport.

## Main contrast from oral baseline

| Absolute glucose error, mg/dL | 30 min | 60 min | 90 min | 120 min | All four |
|---|---:|---:|---:|---:|---:|
| Oral fasting only | 16.80 | 30.32 | 29.78 | 28.07 | 26.24 |
| Both visits' fasting values | 16.79 | 30.73 | 30.25 | 28.61 | 26.60 |
| Both plus IV response | 16.40 | 26.21 | 25.78 | 25.30 | 23.42 |

The primary change was **−3.17 mg/dL** [−5.15, −0.64], seed 122123. Errors decreased in 59 of 95, increased in 36 and tied in none. Forecasts moved by 11.68 mg/dL on average in absolute value. Nominal 80% Gaussian glucose bands narrowed from a mean width of 92.07 to 82.88 mg/dL. They contained 326 versus 331 of 380 observations. These repeated observations are clustered within people. The bands are model-based and have no individual coverage guarantee. Mean absolute insulin error was 32.72 versus 31.73 on the working assay scale. Neither specification produced a negative point forecast.

Including filtration in both models changed the contrast to −3.18. With the pooled fits, subgroup changes below and at or above 60 were −4.04 and −1.92 mg/dL. Penalties of 0.05 and 1.0 gave −2.91 and −3.09. Comparisons with simpler IV summaries temper any inference about two phases. With both fasting pairs, using IV insulin response alone yielded an error of 22.97, glucose response alone 25.69, only the early phase 23.28, only the late phase 23.55 and duration-weighted IV averages 23.19. These are secondary checks. This analysis does not establish an advantage for using the full feature set.

## Post hoc analysis with identical future times

Once the first new oral measurement is available, does prior information still help? The first result scored four draws from baseline and just three after minute 30. Here we score **only 60, 90 and 120 minutes throughout**. The first scores already implied part of this answer. This follow-up quantifies it while preserving the covariance of errors within each participant.

| Extra information at minute 30 | Fasting pair | Add earlier response | Paired change [95%] | Absolute shift | People helped |
|---|---:|---:|---|---:|---:|
| Neither channel | 29.86 | 25.76 | −4.10 [−6.75, −1.05] | 13.90 | 62 |
| Glucose only | 27.50 | 24.91 | −2.58 [−5.28, −0.10] | 11.69 | 59 |
| Insulin only | 27.53 | 25.66 | −1.87 [−4.01, +0.24] | 10.31 | 51 |
| Both | 23.89 | 23.71 | −0.18 [−1.54, +1.35] | 6.69 | 44 |

All errors and shifts in mg/dL. The paired change became **3.92 mg/dL more positive** [1.58, 6.27] after observing both channels. This attenuation of the average benefit was seen in 65 participants. In the remaining 30 the contrast moved in the opposite direction. The corresponding changes at 60, 90 and 120 minutes were +4.06, +4.78 and +2.92. All views used the same 5,000 sets of participant counts, seed 122124. The interval after both observations includes modest benefit and harm. Do not interpret it as evidence of equivalence.

With no IV information at all, glucose error was 29.39 before and 23.67 after both channels arrived. Adding all IV information changed these errors by −3.63 [−6.42, −0.50] and +0.04 [−1.40, +1.76]. Including just IV insulin responses in addition to both fasting pairs gave changes relative to both fasting pairs of −4.58 before and −0.67 after. Averaged across both forecast origins on these targets, always using IV response gave 24.74, always hiding it gave 26.88 and dropping it only after the update gave 24.83. The latter differed from always using it by +0.09 [−0.67, +0.77]. A hard switch has no clear advantage here.

At minute 30 the IV-based prediction change agreed in sign with the subsequent residual under the two-fasting-pair model for 58 people on glucose and 67 on log insulin (r = 0.145 and 0.443). Agreement for glucose at minutes 60, 90 and 120 was 70, 63 and 61 of 95. These diagnostics share a subtracted baseline prediction. Reversion towards the mean can contribute. They cannot demonstrate a physiological pathway. No multiplicity adjustments were made.

## Relation to other work

[Renklint et al.](https://doi.org/10.1136/bmjdrc-2024-004256) synthesized 33 articles on measures of first-phase insulin secretion. Several early oral indices correlate with IV or clamp indices. Definitions varied considerably. [Møller et al.](https://doi.org/10.1007/s10928-009-9145-5) modeled oral responses to estimate IV-derived first-phase indices. [Baidal et al.](https://doi.org/10.1210/clinem/dgac285) studied oral indices in the context of type 1 diabetes risk. We ask the reverse temporal question about **prediction of later glucose** and compare the same future observations before and after a new assay.

[Mari et al.](https://doi.org/10.1111/j.1464-5491.2008.02441.x) found that different secretory measures can diverge across tolerance levels. [Roberts-Thomson et al.](https://doi.org/10.1113/JP282428) observed divergent muscle microvascular responses despite similar glucose concentrations. Prior associations can reflect stable differences in exposure, kidney function, glucose disposal, baseline noise or insulin clearance. They do not imply exchangeable routes, an identified incretin effect, or an indication to order an IV test.

[Del Giudice et al., Table 2](https://doi.org/10.1177/19322968251316896) list one challenge dataset with both routes in their survey of dynamic glycemic data. It is a study in pigs. That release cannot supply a human external test. The survey does not exhaust newer releases. Separate DataCite searches on IVGTT, intravenous glucose tolerance and combined oral/IV terms have yet to provide a compatible open adult replication set. We have no independent external estimate of these paired contrasts.

## Reproduce

Python 3.12.14, openpyxl 3.1.5 and NumPy 2.5.5 were used. Working from the repository root, create an external scratch directory. Only the first download command needs network access.

```sh
export OPENBLAS_NUM_THREADS=1
lab=$(mktemp -d)
PYTHONPATH=tools/evidence python -c 'import sys, pathlib, challenge_data as c; c.external_bytes(pathlib.Path(sys.argv[1]), download=True)' "$lab"
python tools/evidence/prior_score.py "$lab" --check
python tools/evidence/prior_update.py "$lab" --check
python tools/evidence/prior_check.py "$lab"
python -m pytest -q tests/test_prior.py
```

[Independent check](prior_check.py) rereads the pinned workbook, integrates by interpolated midpoints, checks the fitted means and covariance, fits standardized ridge models for both primary views and repeats the 5,000 primary bootstrap runs. For the follow-up it solves augmented least-squares systems in all 16 views and checks each mean, the interaction and direction counts. Both implementations agree on the primary contrast, its two refit bounds and the matched-time interaction within 0.0000001 mg/dL. This is computational verification using the same data.

### Browser implementation

```sh
python tools/evidence/prior_assets.py --check
python tools/evidence/prior_browser_check.py "$lab"
python -m pytest -q tests/test_prior_browser.py
```

The browser conditions on a single assay at a time using a rank-one covariance update. The demonstration uses the fitted moments from all 95 people. Its initial IV and oral rows are separate **marginal medians at each time and for each channel**. They cannot be taken as one participant's observations. Predictions hide future levels even when those cells contain example values.

For verification with Node, privately rebuild a separate training distribution from the other 94 people at each holdout. Compare scalar updates to a joint Python solve at four cutoffs for eight histories, then repeat for two partial minute-30 disclosures across four histories. In 3,800 issues, all 25,650 tested numbers including summaries and Gaussian radii agreed to within 3 × 10⁻¹¹ in the reference run. Ordinary CI checks the same pathway on synthetic data when NumPy and Node are available. The browser's illustrative forecasts use no evaluation scores for updating.
