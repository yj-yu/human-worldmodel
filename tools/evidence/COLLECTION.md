# Does a 75 g glucose drink explain a timed urine collection?

[Analysis plan before these comparisons](https://github.com/yj-yu/human-worldmodel/blob/9827eabc0c86576b6cd57fad539d859ca0b17649/tools/evidence/COLLECTION_PROTOCOL.md) · [All results and settings](collection_results.json) · [Interactive bounds and body history](../../docs/28-urine-collection.md) · [Renal equations](RENAL_GLUCOSE.md) · [Learning with tracers](TRANSIT.md) · [Masking intermediate blood samples in four studies](SPARSE_COLLECTION.md)

**The released model misses several independent observations.** In one study the joint fit gets close to the mean glucose change at 60 minutes while predicting about 10 g too much cumulative appearance. In a separate survey the whole-body model produces 4.94 mg of urinary glucose in two hours. The reported median is 20.0 mg. Even a perfect recording of the start and end plasma concentrations would leave the amount in between them uncertain.

This is a post hoc check. We read the published outcomes before specifying the comparisons. No parameters were fitted here. The papers report group summaries. The numbers below are outputs for one common assumed profile, without individual matching or sampling weights. Separate protocols can disagree because of sampling, the participants, tracer estimation, collection timing or model error. There is no pooled performance score.

## 1. What entered circulation?

[Tricò et al., Study 1, Table 1, Fig. 1g–h and Results](https://doi.org/10.1007/s00125-026-06730-5) used dual tracers after a fast. The appearance estimates describe the oral source. They omit endogenous production. They cannot locate the unseen mass within the gut, liver or other tissues. The 22 controls included 14 people with impaired fasting glucose or glucose tolerance. They differ from the active young men in the model development sample.

| Source | At 60 min, g | At 120 min, g | Plasma change at 60 min, mg/dL | At 120 min, mg/dL |
|---|---:|---:|---:|---:|
| Controls, n = 22 | ≈12.40 | ≈20.11 | +57.66 | +48.65 |
| Early MASLD, n = 20 | ≈18.80 | ≈30.81 | +82.88 | +63.06 |
| Released whole body | 21.79 | 51.05 | +32.68 | +20.64 |
| Glucose only | 28.19 | 49.18 | +53.81 | +19.77 |
| Appearance first | 18.30 | 43.87 | +62.81 | +29.95 |
| Joint | 22.34 | 46.10 | +59.35 | +28.85 |

We approximated the control means in grams from reported differences and relative increases, `6.4 / 0.516` and `10.7 / 0.532`. Rounding alone gives 12.29–12.51 and 20.00–20.23 g assuming a ratio of means. The values agree visually with the bars. The 33.6% increase elsewhere refers to a per-kg measure. The other group is shown for context. The model has no liver disease input.

The joint prediction at 60 min is **+1.69 mg/dL** above the control change and **+9.93 g** above the reconstructed amount. At 120 min all models overpredict the amount by at least 23 g and underpredict the plasma rise by at least 18 mg/dL. Improving a single measured concentration would leave a large discrepancy.

## 2. A drink with food over six hours

[Polidori et al., placebo arm](https://doi.org/10.2337/dc12-2391) reported 19 completers. A 600 kcal mixed meal included a 75 g glucose solution. Values near 57 g at two hours and 79 g at six hours imply 72.15% of the six-hour appearance occurred by two hours. The six-hour estimate exceeds the dose. The paper discusses possible recycling and overestimation. A conservative single-pass model cannot reproduce a value above 75 g. Increasing the dose to force agreement would change the experiment.

| Source | Through 120 min, g | Through 360 min, g | Fraction by 60 min | Fraction by 120 min |
|---|---:|---:|---:|---:|
| Reported rounded amounts | 57 | 79 | — | 72.15% |
| Ratios of geometric means in mg/kg | — | — | 37.43% | 71.02% |
| Whole body | 51.05 | 60.00 | 36.31% | 85.08% |
| Glucose only | 49.18 | 59.93 | 47.03% | 82.07% |
| Appearance first | 43.87 | 60.10 | 30.44% | 72.99% |
| Joint | 46.10 | 61.83 | 36.13% | 74.55% |

The second row divides 381 and 723 by 1,018. Ratios of means do not estimate the mean of participant ratios. The appearance-first fit nearly matches the fraction at 120 minutes while missing the rounded amounts by 13.13 and 18.90 g. These three learned curves extrapolate four hours beyond training. They use the drink alone. The whole-body run adds a second meal on a separate pathway. It gives the same appearance of the drink as in (1), even though the meal changes plasma glucose. This is a missing interaction.

The whole-body model gives 4.997 mg and 8.137 mg in consecutive samples. One combined collection gives the same 13.134 mg in 572.2 mL. This falls below the reported upper limit **<200 mg**. The bound allows a large range of possible errors. The paper's reconstructed minute curve was derived from collection windows.

## 3. How much left the body?

[Chen et al., Table 1](https://doi.org/10.3389/fendo.2021.691849) report a two-hour median of **20.0 mg** with quartiles **6.3–48.0 mg** for 3,243 participants with normal glucose tolerance. We used the [earlier description of the collection](https://doi.org/10.4103/0366-6999.235884) and the [dose from the 2019 abstract](https://doi.org/10.1007/s12020-018-1802-2). All three publications describe the same Jiangsu survey. Participants emptied the bladder at the beginning and extra water was restricted. We do not know the corresponding volume distribution.

| One change from the reference | Collected mg | mL | mg/dL |
|---|---:|---:|---:|
| Empty at 0, 300 mL water input | 4.943 | 264.2 | 1.871 |
| Threshold 171 mg/dL | 4.943 | 264.2 | 1.871 |
| Trace fraction 0 | 0 | 264.2 | 0 |
| No delay | 4.982 | 269.9 | 1.846 |
| 15 min delay | 4.863 | 252.1 | 1.929 |
| Absolute filtration 180 mL/min | 7.415 | 264.2 | 2.806 |
| Already holding 100 mL at baseline | 8.993 | 364.2 | 2.469 |
| 150 mL water input | 4.943 | 180.1 | 2.744 |
| Water input omitted | 4.943 | 96.0 | 5.149 |

The starting contents experiment illustrates a different collection procedure. Those 100 mL contribute 4.05 mg. The simulated maximum of 131.82 mg/dL at minute 42 stays below both tested thresholds. Changing the threshold alone has no effect. The water model changes volume independently of the excretion in this calculation. Real fluid handling could behave differently.

### A bound that any future glucose model must satisfy under this kidney law

With an empty start, absolute filtration `F` in mL/min, fractional trace `ε`, time `n` and threshold `H`, assume that plasma glucose stays at or below `H`, including at the start. Newly delivered mass in mg is at most

```text
ε × F / 100 × [min(n, delay) × G₀ + max(0, n − delay) × H] ≤ ε × F / 100 × n × H.
```

The first term is fasting inflow already on its way at time 0. With `ε = 0.0003` (0.03%), `F = 120`, `n = 120` and `H = 190`, the looser bound is **8.208 mg**. Even the top of the two model controls (`F = 180`, `H = 230`) gives **14.904 mg** with the same trace fraction. A population in which every collection obeyed all of these assumptions would have median ≤14.904 mg. The gap with 20 mg cannot identify which assumptions fail. Possibilities include heterogeneous trace loss, peaks, different renal handling, residual contents, timing and measurement. Neither an individual's trajectory nor the prevalence of peaks follows from the survey.

Consider two synthetic curves through the survey's group mean endpoints, 5.0 and 5.5 mmol/L. Connect them with straight segments at fixed 0.8 mL/min delivered urine, with all other kidney controls at defaults and an empty bladder.

| Path | mg at 120 min | mL | mg/dL |
|---|---:|---:|---:|
| Straight line | 4.071 | 96 | 4.240 |
| Via 210 mg/dL at minute 60 | 22.435 | 96 | 23.370 |

Neither path was observed in the survey. The paths are inputs to the kidney calculation only. This example fixes volume to isolate the effect of missing plasma observations. A different volume would change the concentration again.

## 4. What concentration would a longer window give?

[Jainandunsing et al., methods and Table 1](https://doi.org/10.1007/s12020-015-0765-9) used a pretest void and collections through **210 minutes**. In the two normal glucose tolerance strata the reported urine means ± SEM convert to **5.585 ± 4.324 mg/dL** (n = 22) and **3.423 ± 1.081 mg/dL** (n = 34). The conversion factor is 18.0156 per mmol/L. These are means of concentrations. No urine mass is inferred.

The whole-body run gives **8.134 mg** in all three fluid variants. The volumes are 408.5, 288.3 and 168.0 mL at water inputs 300, 150 and 0 mL, respectively. That yields **1.991, 2.822 and 4.842 mg/dL**. Omitting the model water input still includes baseline urine production. Fluid volume for these simulations is an assumption. Selecting a water setting to match a study mean would hide errors in both mass and volume.

## Reproduce

Run from the repository root with Node 24. The [script](collection_study.cjs) checks the SHA-256 values of the source equations and weights from `8f7776c`. Use the study revision of the project for a frozen replay if they have since changed.

```sh
node tools/evidence/collection_study.cjs --check
python -m pytest -q tests/test_glucose_collection.py
```

The script verifies mass and water at each whole-body step, including the material still in transit, checks the oral dose and appearance bounds, and compares all first 121 prediction states to the two-hour implementation. The [one-way calculation](../../src/human_worldmodel/studio3d/assets/hwm_collection.js) splits each linear segment at both bends of the renal response before integrating each quadratic. A separate grid of 1,000 midpoints per minute matches both illustrative totals within 0.000001 mg. Tests also compare arbitrary rising and falling segments to a closed-form antiderivative.

**What to measure next.** A useful training record would have the same person's timed meal, plasma observations, each void volume and glucose concentration, initial collection procedure and times. These four studies cannot be linked to create that record. For an evaluation, keep entire people and sites out of training. Compare the cumulative oral amount, plasma response, glucose mass, urine volume and concentration separately against simple training-set references. Check recovery after an intermediate void. Until then, the snack-box output is a conditional simulation outside the tested intake range.
