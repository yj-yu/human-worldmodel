# One patch, two intensities and two days

[Analysis plan before scoring](https://github.com/yj-yu/human-worldmodel/blob/554fab9/tools/evidence/SCAPULA_PROTOCOL.md) · [Full numerical report](scapula.json) · [Reanalysis](scapula.py) · [Chamber replay](scapula_replay.cjs) · [Baseline experiment](README.md#exercise-in-a-hot-chamber)

Can a five-minute sample at the lowest cycling workload help predict local sweat at the two higher workloads on another day? This is an exploratory reanalysis of [Peel et al. (2022)](https://doi.org/10.1371/journal.pone.0278652), a study of repeatability. The plan followed inspection of published summaries, missingness and our earlier chamber results. We have no external validation cohort.

## Local transfer

The first laboratory visit was for familiarization. T1 and T2 are the two heat trials four days apart at the same time of day. Nine of twelve adults had supported mechanical power (50–200 W) throughout both trials. Eleven had complete paired exercise patch triplets. Stage labels refer to target heat production per body surface area, in W/m². The mean mechanical loads in the nine were only 60, 80 and 99 W.

For each person, fit the three exercise means on the other eight people at T1. Predict the two higher T2 stages using the higher T1 means, then add the person's T1 low-stage deviation from the low-stage mean. Clip below zero. The person's higher measurements and **all** of T2 are unavailable to this predictor. The analysis uses the paired records to select participants, so it is conditional on completion. Each person contributes one mean of two absolute errors.

| Prediction at T2 | 250 MAE | 300 MAE | MAE | Bias | Improved vs peers |
|---|---:|---:|---:|---:|---:|
| Other people's T1 means | 0.675 | 1.038 | 0.857 | −0.198 | — |
| Plus own T1 low-stage offset | 0.246 | 0.572 | 0.409 | −0.198 | 8/9 |
| Fit a nonnegative slope per target | 0.256 | 0.402 | 0.329 | −0.190 | 8/9 |
| Keep own low value constant | 0.711 | 1.236 | 0.974 | −0.974 | 5/9 |
| Use both own T1 high values | 0.242 | 0.606 | 0.424 | −0.198 | 8/9 |

Values are in mg/cm²/min from the left scapular patch. Bias means predicted minus recorded. Adding the offset reduced MAE by 0.447, with a descriptive 95% interval for the signed difference of −0.766 to −0.164. Resample people 10,000 times with seed 108411, refit the means, and exclude every copy of the held person. Exclude draws without any other person. Overlapping training sets and sparse resamples limit interpretation. In all eleven paired profiles, MAE went from 0.816 to 0.418 (difference −0.398, interval −0.685 to −0.145, nine improved, one tied). The smaller slope-model error is secondary. It needs a separate test cohort.

**The same rule failed to improve total loss.** Apply it to whole-body mass loss, with a mass measurement at the low stage. MAE went from 80.6 to 92.4 g per high stage (difference +11.8, interval −38.2 to +64.7, four improved). Reusing the two higher T1 mass measurements gave 47.2 g. Separate results in these units do not estimate a statistical interaction between sites.

## Two clocks

The old simulation joined four 30-minute blocks. Section “Design” describes ten minutes of rest between the three cycling stages. We preserve the original results and also run 0–30 min seated, 30–60, 70–100 and 110–140 cycling, with rest in the gaps. Ambient conditions in a gap continue the preceding stage. In both runs, 200 mL drinks follow the first three blocks. The article does not establish the allocation of intervening losses to weigh-ins precisely. The four reported block losses sum to 1,447 g on average.

| Whole-body candidate | Original block MAE | With breaks | Original total MAE | Sum of blocks after breaks | Including gaps |
|---|---:|---:|---:|---:|---:|
| Activity rule | 125.2 | 125.2 | 418.9 | 419.2 | 493.3 |
| Heat balance with lag | 78.0 | 65.3 | 213.8 | 168.0 | 270.0 |
| JOS-3 sweat demand equivalent | 173.8 | 191.8 | 690.5 | 762.6 | 647.2 |
| JOS-3 effective sweat equivalent | 174.4 | 192.0 | 693.0 | 763.4 | 648.0 |
| JOS-3 mass-loss output | 124.5 | 142.1 | 471.8 | 542.2 | 398.3 |

Values in g, with 1 g/mL for the first two estimates. Block errors average 72 periods including rest. Total errors compare 18 paired visits. Seven of nine people had smaller mean block error with recovery in the lagged model, but only two improved when including the gaps in totals. Timing matters. Clothing could retain water, the scale resolution was 50 g and body mass can change through respiration and metabolism.

## Measurements and simulation

The taped left scapular patch was 5 × 5.5 cm, weighed to 0.01 g. The last five minutes are specified for exercise. A rest value exists in the workbook but its timing is less clear. The right scapula was blotted and contacted with iodine paper for five seconds. Tables 2–3 identify the full field as **9 × 9 cm** despite the shortened workbook heading. Coverage fractions are multiplied by 100. The browser stores only group means and model summaries. Contact area and spots on the opposite side cannot determine flow through a single gland.

| Mean over 18 visits | Rest | 200 | 250 | 300 |
|---|---:|---:|---:|---:|
| Left patch (mg/cm²/min) | 0.073 | 1.046 | 1.713 | 2.234 |
| Right iodine spots (per 81 cm²) | 875 | 3,629 | 5,120 | 6,948 |
| Right iodine coverage (%) | 0.66 | 2.52 | 4.27 | 6.31 |
| Modeled back demand (mg/cm²/min) | 0.131 | 0.511 | 0.669 | 0.767 |

The breaks replay used the [browser thermal network](REGIONAL_HEAT.md) with recorded height, mass, mechanical power, temperature and RH. Assume 29 years, male BMR equation, 15% fat, 0.1 clo throughout, sitting, equal air and radiant temperatures, 1 m/s everywhere and fitness 44 mL/kg/min. The fan actually targeted the torso. Estimate metabolic heat net of mechanical work, with a basal floor. Measured oxygen uptake, temperatures and sweat never enter the simulator. Our [previous assessment](README.md#results-in-the-9-person-chamber-subset) found a mean heat-production error of −73 W. This could contribute to the discrepancies.

* The model's entire back underpredicted the taped patch. Last-five-minute exercise MAE was 1.038 mg/cm²/min. At this site the effective and uncapped predictions coincided in the scored windows. The male and female BMR equations gave 142.1 and 142.3 g block MAE for reference mass loss. The [report](scapula.json) includes both equations under both clocks.
* Four-site skin temperature increased by roughly 0.7–1.0 °C. Modeled skin cooled relative to rest. Change MAE was 1.045 °C, or 0.893 °C using full-block averages. Use upper chest and right upper arm with weights of 0.3 each, right thigh and lower leg with 0.2 each. Pelvic deep change versus rectal change in eight complete pairs gave 0.316 and 0.213 °C respectively. Site and averaging interval are uncertain. Neither channel demonstrates prediction of core temperature in people.
* For a one-minute step, convert W to g with 60/2,418. For local mg/cm²/min divide by ten times segment area in m². For positive vapor capacity C, the effective power E is the smaller of demand and C. The model's skin latent heat is 0.94 E + 0.06 C. Its reference weight-loss channel uses E + 0.06 C plus respiratory vapor. These are distinct outputs. A reversed or zero capacity suppresses the estimate. No second cooling or water debit is applied. No inference about hydration, heat injury, safe work duration or an individual gland follows.

## Reproduce

[Peel et al., S1 Data](https://doi.org/10.1371/journal.pone.0278652.s003), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The script checks the input hash, units and stage order. Keep the source workbook outside the repository. Use Python with NumPy, openpyxl and Node.js. The optional numerical reference requires pythermalcomfort 4.9.1.

```sh
curl --fail --location --output "$work/sweat.xlsx" 'https://pmc-oa-opendata.s3.amazonaws.com/PMC9714830.1/pone.0278652.s003.xlsx'
python -m tools.evidence.scapula "$work/sweat.xlsx" | cmp - tools/evidence/scapula.json
python -m tools.evidence.scapula "$work/sweat.xlsx" --write
python -m tools.evidence.thermal_reference
pytest -q tests/test_scapula.py tests/test_regional_heat.py
```

## Additional-person illustration

The [interactive comparison](https://yj-yu.github.io/human-worldmodel/#world/thermal/patch) displays estimates for a hypothetical tenth person. Fit on the nine T1 exercise triplets only. The input shifts both upper-stage means by its difference from the T1 low-stage mean. An optional secondary estimator multiplies this difference by 1.0466274 or 1.4497510 before adding it. Neither option changes stored study observations or the virtual subject's day. Predictions for the slider can extrapolate. The reported held-out errors still use separate eight-person fits. See [the analysis code](scapula.py) and [the user guide](../../docs/84-sweat.md).
