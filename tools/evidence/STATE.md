# What older information improved the forecast?

[Protocol committed before refitting](https://github.com/yj-yu/human-worldmodel/blob/885fe0b09bf75b25373137bbdbe66af5d84b0524/tools/evidence/STATE_PROTOCOL.md) · [Results](state_results.json) · [Prior comparison](STREAM.md) · [Archived forecasts](RECOVERY.md) · [Korean roadmap](../../docs/35-training-plan.md)

An earlier comparison showed that keeping the whole recurrent state helped during an artificial hour without new glucose or pulse. That state includes simple sensor summaries. **How much does the trained hidden vector add after retaining those summaries?**

In Brno, the normalized error fell from 0.69508 with a two-hour history to 0.65514 when that history started with ten sensor statistics. Carrying the hidden vector as well gave 0.65408. The last difference was small and changed sign between the two initializations. With a single new observation pair the comparison reversed. At Duke we could not resolve a difference between summary and continuous models.

## Exactly what was carried

We used the same 28-input GRU with 32 hidden units, training schedule, 22,006 eligible origins before group exclusions, initial weights, two seeds, person groups and issue times in every arm. We fitted five additional short models with different information available before the most recent two hours. **Each model trained with the information it received at evaluation.** No evaluation diary or future sensor value entered the predictions. Each independent recording started fresh. All weights come from Brno. At Duke we used the all-Brno fits without adaptation.

| Fit | Information retained from before the two hours |
|---|---|
| Window | Nothing |
| Coverage | Effective number of measurements for each channel with 12-hour half-life. Prior standardized levels are set to zero. |
| Mean | Earlier unweighted mean per channel and the same effective counts. Earlier dispersion set to zero. |
| Spread | Adds each channel's unweighted second moment to the means and counts. |
| Weighted | Uses time-weighted first and second moments with those counts. |
| Summary | Also carries the last observed level and its age per channel. Ten scalars total. |
| Stream | Adds the earlier hidden vector from each fitted network and continues training across four-hour blocks with truncated gradients. |

After the boundary every model reads the last 24 five-minute bins in order. The six statistical inputs use standardized readings clipped to ±3. Held levels are separate and unclipped. See [exact initialization rules](STATE_PROTOCOL.md#controlled-fits). Summary and Stream receive identical feature values in those 24 bins. The training procedures still differ in gradient history and the model parameters they learn. The contrast captures the effect of the fitted procedure, including optimization.

## Artificial hour without new observations

Use issues after at least one day with 13 consecutive complete preceding pairs and remove the last 12. This is outside normal eligibility. Score the available 30, 60 and 120 minute outcomes. Average absolute errors within each person, channel and horizon. Divide by 20 mg/dL and 15 bpm, average the six cells, then average people equally. All 56 Brno and 15 Duke participants have all six cells.

| Site | Issues | Available glucose (30 / 60 / 120 min) | Available pulse |
|---|---:|---|---|
| Brno | 19,440 | 19,199 / 19,116 / 19,002 | 19,170 / 19,013 / 18,753 |
| Duke | 3,695 | 3,670 / 3,648 / 3,615 | 3,592 / 3,526 / 3,440 |

The first three score columns below are for the masked hour. The final column covers **all ordinary issues after a day**, 21,659 and 3,759 respectively, including those without 13 consecutive pairs.

| Site | Fit | Glucose MAE (mg/dL) | Pulse MAE (bpm) | Masked, scaled | Ordinary, scaled |
|---|---|---|---|---:|---:|
| Brno | Window | 12.23 / 12.64 / 13.17 | 10.64 / 11.29 / 12.11 | 0.69508 | 0.61463 |
| Brno | Coverage | 12.12 / 12.58 / 13.28 | 10.86 / 11.51 / 12.49 | 0.70374 | 0.61888 |
| Brno | Mean | 11.75 / 12.13 / 12.64 | 10.35 / 10.91 / 11.67 | 0.67030 | 0.60886 |
| Brno | Spread | 11.75 / 12.13 / 12.65 | 10.24 / 10.79 / 11.54 | 0.66630 | 0.60670 |
| Brno | Weighted | 11.44 / 11.76 / 12.25 | 10.17 / 10.72 / 11.48 | 0.65508 | 0.59945 |
| Brno | Summary | 11.44 / 11.76 / 12.25 | 10.17 / 10.72 / 11.48 | 0.65514 | 0.59947 |
| Brno | Stream | 11.45 / 11.75 / 12.24 | 10.15 / 10.69 / 11.45 | 0.65408 | 0.59951 |
| Duke | Window | 14.76 / 15.34 / 15.85 | 8.95 / 9.29 / 9.80 | 0.69448 | 0.60157 |
| Duke | Coverage | 14.02 / 14.76 / 15.58 | 9.03 / 9.31 / 9.87 | 0.68311 | 0.59895 |
| Duke | Mean | 13.97 / 14.49 / 15.03 | 8.69 / 8.94 / 9.41 | 0.66281 | 0.59877 |
| Duke | Spread | 14.10 / 14.60 / 15.07 | 8.75 / 8.98 / 9.45 | 0.66692 | 0.60342 |
| Duke | Weighted | 14.28 / 14.78 / 15.18 | 8.65 / 8.90 / 9.30 | 0.66695 | 0.60363 |
| Duke | Summary | 14.28 / 14.77 / 15.18 | 8.66 / 8.90 / 9.30 | 0.66697 | 0.60366 |
| Duke | Stream | 14.29 / 14.80 / 15.24 | 8.49 / 8.71 / 9.12 | 0.66178 | 0.60175 |

### Which information helped?

Negative favors the first method. Intervals are 95% percentile limits over 10,000 paired person resamples, conditional on the fits. The primary contrast is Stream minus Summary in Brno with zero restored readings. Other comparisons are descriptive with no multiplicity adjustment. The order of the ablations matters.

| Scaled difference with the hour masked | Brno | Duke |
|---|---:|---:|
| Coverage − Window | +0.008664 [+0.003606, +0.013639] | −0.011370 [−0.024228, +0.000080] |
| Mean − Coverage | −0.033443 [−0.046361, −0.021016] | −0.020300 [−0.033016, −0.007541] |
| Spread − Mean | −0.003994 [−0.008558, −0.000254] | +0.004113 [−0.000239, +0.007297] |
| Weighted − Spread | −0.011219 [−0.016593, −0.006434] | +0.000022 [−0.004484, +0.004488] |
| Summary − Weighted | +0.000058 [+0.000022, +0.000097] | +0.000020 [−0.000143, +0.000286] |
| Stream − Summary | −0.001059 [−0.001948, −0.000176] | −0.005185 [−0.017774, +0.001744] |
| Mean − Window | −0.024779 [−0.036944, −0.013419] | −0.031670 [−0.054110, −0.012120] |
| Stream − Mean | −0.016214 [−0.024664, −0.008928] | −0.001030 [−0.020896, +0.011435] |
| Stream − Window | −0.040993 [−0.051515, −0.031548] | −0.032700 [−0.070204, −0.005807] |

- **Hidden state.** Stream minus Summary was −0.001059 [−0.001948, −0.000176] in Brno. It favored Stream for 34 of 56 people, with a mean absolute error change of −0.0026 mg/dL and −0.0298 bpm. At Duke, 7 of 15 favored Stream. Changes were +0.0302 mg/dL and −0.1782 bpm. The combined difference was −0.005185 [−0.017774, +0.001744]. These comparisons cannot establish equivalence.
- **Initializations.** At Brno the same contrast by seed was −0.002345 and +0.000416. At Duke it was −0.006509 and −0.003151. Averaging two predictions before computing absolute error differs from averaging their errors. Omitting one person at a time gave Brno values from −0.001229 to −0.000843 and Duke values from −0.006001 to +0.000797. The paired resampling limits do not include training variation.
- **Old levels.** Mean improved over Window during artificial loss in both cohorts. Time-weighting the older levels and their squares improved over Spread in Brno. At Duke that difference was near zero in aggregate, with glucose error increasing and pulse error decreasing. Keeping the most recent older value and age on top of Weighted made little difference to these averages.
- **Ordinary issuance.** Stream minus Summary was +0.000044 [−0.000468, +0.000530] in Brno and −0.001913 [−0.006754, +0.000871] at Duke. In ordinary use the [earlier online adjustment](STREAM.md#evaluation-without-access-to-the-next-action) remains a strong comparator.

## Restoring only the end of the hour

All rows at a site use the same issues and outcomes as the artificial loss. The numbers are normalized errors. At 60 minutes the entire hour is visible.

| Site | Minutes restored | Window | Coverage | Mean | Spread | Weighted | Summary | Stream |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Brno | 0 | 0.69508 | 0.70374 | 0.67030 | 0.66630 | 0.65508 | 0.65514 | 0.65408 |
| Brno | 5 | 0.63598 | 0.64392 | 0.61721 | 0.61354 | 0.60510 | 0.60513 | 0.60689 |
| Brno | 15 | 0.62412 | 0.63236 | 0.61024 | 0.60722 | 0.59930 | 0.59933 | 0.60032 |
| Brno | 30 | 0.61537 | 0.62272 | 0.60533 | 0.60285 | 0.59538 | 0.59540 | 0.59569 |
| Brno | 60 | 0.60857 | 0.61307 | 0.60283 | 0.60058 | 0.59327 | 0.59330 | 0.59342 |
| Duke | 0 | 0.69448 | 0.68311 | 0.66281 | 0.66692 | 0.66695 | 0.66697 | 0.66178 |
| Duke | 5 | 0.63966 | 0.62260 | 0.61660 | 0.62142 | 0.62069 | 0.62079 | 0.61875 |
| Duke | 15 | 0.62458 | 0.61215 | 0.60738 | 0.61187 | 0.61295 | 0.61301 | 0.61148 |
| Duke | 30 | 0.61224 | 0.60320 | 0.60014 | 0.60459 | 0.60667 | 0.60671 | 0.60566 |
| Duke | 60 | 0.60131 | 0.59871 | 0.59840 | 0.60302 | 0.60341 | 0.60344 | 0.60154 |

With just the final five-minute pair restored, Stream minus Summary in Brno was +0.001763 [+0.000938, +0.002582]. A predictor's behavior on the completely hidden hour does not describe what happens when readings start arriving again. The [separate archive comparison](RECOVERY.md) restricts to cases with an eligible forecast an hour earlier and two overlapping targets. Its absolute scores should not be compared directly to these three-horizon results.

## Reproduction and integrity

[Reproduce the streaming fits](STREAM.md#reproduction-and-cost) in a private working directory with the Brno and Duke sources and CPU environment. The new fit directories must start empty.

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
for label in stream repeat
do
  python tools/evidence/state_train.py "$work/brno" "$work/${label}-controls" --jobs 2 --check
  python tools/evidence/state_study.py "$work/brno" "$work/duke" "$work/$label" "$work/${label}-controls" --check
done
python -m pytest -q tests/test_state_history.py tests/test_state_study.py
```

- [Data and summary construction](state_history.py) · [Training](state_train.py) · [Fit hashes](state_fits.json) · [Forecast branches](state_forward.py) · [Independent sums](state_review.py) · [Study](state_study.py).
- Two runs reproduced 40 fit files (80 networks) and the aggregate results byte for byte. Boundary values agreed with direct float64 sums over 28,339 issue times and five summaries to within 1.6 × 10⁻¹¹. We checked all recent Stream inputs against Summary, all control scores against the earlier analysis, and full restoration against direct unmasked predictions. Automated tests change older order, hidden observations and future measurements and verify the intended invariants.

## Scope and credit

These are previously studied data. The masking experiment selects originally complete records and does not identify the reasons for missing data in everyday use. No results here identify an internal organ process or a treatment effect. We realigned measurements, derived summaries, trained on Brno, simulated missing data and computed aggregate errors. See [earlier transformations](ROLLOUT.md#source-changes-and-reuse).

Šaclová et al., [BUT CGM 1.0.0](https://doi.org/10.13026/hv8f-3w60), PhysioNet, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Cho, Kim, Bent and Dunn, [BIG IDEAs Lab 1.1.3](https://doi.org/10.13026/aw6y-fc44), PhysioNet, [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/). Only aggregate error summaries are released.
