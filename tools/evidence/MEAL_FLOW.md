# Can a large-meal response travel from one laboratory to another?

A calorie-dependent response ranked the three doses in a small crossover well. It overshot heart rate and cardiac output in an independent 4D flow MRI study. For superior mesenteric artery (SMA) flow, a response driven by elapsed time alone beat the energy-dependent model in **all three** external comparisons. None of the three outputs met both frozen criteria for using energy. These results support exposing alternatives as experiments and leaving the resting simulation intact.

[Plan fixed before numerical evaluation](https://github.com/yj-yu/human-worldmodel/blob/fc02ee7b2d800a3dcca9da3364311ffb9a9793cd/tools/evidence/MEAL_FLOW_PLAN.md) · [Training and inputs](meal_flow_model.py) · [Fitted coefficients](meal_flow_fit.json) · [Scoring](meal_flow.py) · [Results](meal_flow_results.json) · [Wearable transfer](MEAL_HEART.md) · [Whole-body coupling](MEAL_FLOW_LINK.md)

## What was learned

Eight healthy young women ate meals of 1, 2 and 3 MJ (239, 478, 717 kcal) on different days. [Sidery and Macdonald](https://doi.org/10.1079/bjn19940190) measured pulse, cardiac output by indirect Fick and artery flow by ultrasound. Cardiac output (Q) is the blood pumped in one minute. The SMA carries blood to parts of the intestine. Only this study supplied SMA training values. We added echocardiography after rice pudding from [23 adults](https://doi.org/10.1186/1475-2891-10-26) and Q after glucose from [22 men](https://doi.org/10.1186/1475-2840-2-7). We did not count the overlapping [sex-specific groups](https://doi.org/10.1186/1476-7120-9-43) again.

There are 17 heart rate, 22 Q and 15 SMA changes. These are correlated group means. The energy model and clock-only model each combine three rise-and-decay curves. The energy model scales all three by meal size and gives the longest a further quadratic term. The [plan](MEAL_FLOW_PLAN.md) specifies the objective, duration and study balancing. For each output separately, we solved for the nonnegative minimum of squared error plus a ridge penalty. Enumerating the positive subsets of at most four coefficients reproduced the original SciPy NNLS results. We saw qualitative findings and a [systematic review](https://doi.org/10.2196/52167) before locking the evaluation. There is no prospective registration.

## Checks outside the development data

All entries below are increases from baseline. The zero comparator predicts no response when a meal alone changes. Times run from the end of the meal. The last two rows compare different summaries and should be read in context.

| Independent measurement | Observed | Clock only | Energy and clock |
|---|---:|---:|---:|
| Balks, 650 kcal midpoint, 30 min, pulse in bpm | 2.40 | 5.09 | 9.56 |
| Muller, 800 kcal, 15 min, bpm | 12.00 | 5.09 | 12.32 |
| Muller, 30 min, bpm | 12.00 | 5.03 | 13.09 |
| Balks, 30 min, bulb Q proxy in L/min | 0.355 | 1.179 | 2.133 |
| Muller, 30 min, Q in L/min | 1.300 | 1.157 | 2.737 |
| Muller, 30 min, SMA in mL/min | 391 | 384 | 751 |
| Siebner, 398 kcal, young group, peak SMA in mL/min | 690 | 412 | 296 |
| Gasbjerg, 300 kcal glucose, mean SMA in mL/min | 410 | 335 | 168 |

Mean absolute errors give each study equal weight. Muller's two pulse measurements each get half the weight of the Balks measurement.

| Change | Zero | Clock only | Energy and clock | Energy beats zero in each comparison |
|---|---:|---:|---:|---|
| Heart rate, bpm | 7.20 | 4.82 | 3.93 | No |
| Q, L/min | 0.827 | 0.483 | 1.608 | No |
| SMA, mL/min | 497 | 120 | 332 | Yes |

The largest meal is an extrapolation. The calorie model did better than the clock model on heart rate in that study, but missed the smaller response in the MRI study. In contrast, **within** the original dose study, leaving out each meal size gave SMA errors of 89, 86 and 129 mL/min with energy, compared with 267, 101 and 358 with the clock. This reversal is a warning about carrying a within-cohort dose slope across measurement methods, posture, meal type and people.

## What each comparison can test

- [Balks et al.](https://doi.org/10.1002/jmri.70405), Tables 2 and 3, 19 young adults. The product of mean heart rate and mean aortic-bulb net stroke volume gives a change of 0.355 L/min. This proxy omits covariance. Stroke volume rose by 1.5 mL/beat at the bulb. The energy model implied 15.1 mL/beat. The ascending aorta, arch and descending aorta gave local flow changes of 0.573, 0.611 and 0.625 L/min. The comparison reuses the same predicted Q at each as a sensitivity analysis. Flow is lost to branches between sites. For 600–700 kcal and the planned times, predictions spanned 7.47–10.69 bpm and 1.60–2.35 L/min. The midpoint and timing are assumptions. No individual meal energy or paired HR–stroke-volume covariance is available here.
- [Muller et al.](https://doi.org/10.1159/000200952), abstract, 14 healthy young adults. Meal size and the three numerical changes are available. We assume 15 minutes to eat. The authors reported little change in right renal flow. A higher Q need not imply a proportional rise in every artery.
- [Siebner et al.](https://doi.org/10.1038/s41598-024-58111-w), Table 1, 17 participants per age group. The actual powder portion was 95 g providing **398 kcal**. For younger participants the mean individual peak change was 690 mL/min with median time 28.8 min. Older participants had 700 mL/min and 30.2 min. The energy model's group curve peaked at 296 mL/min, 21 min after intake, across all three planned horizons. Individual maxima can average higher than the maximum of the mean curve. A median individual time is another imperfect comparator.
- [Gasbjerg et al.](https://doi.org/10.1002/nbm.70348), Group A, ten men, Table 3. We used the reported mean post minus baseline for oral glucose, 410 mL/min, and a 377 mL/min sensitivity after subtracting the water-arm change. The energy model gave 168 mL/min for instantaneous intake and 169 mL/min for five minutes. The clock comparator applies to food challenges only. No water response is learned.

## Extraction checks and reproducibility

Training points are approximate readings from published graphs. We used the y-axis scales at marker centers. We did not equate a maximum computed separately per participant with an observed mean at a particular clock time. The following identifiers allow the reads to be audited without redistributing the source images.

| Source | Material | SHA-256 |
|---|---|---|
| [Sidery and Macdonald, Cambridge PDF](https://www.cambridge.org/core/services/aop-cambridge-core/content/view/705A55A216AB98555006584225DF676E/S0007114594001881a.pdf/div-class-title-the-effect-of-meal-size-on-the-cardiovascular-responses-to-food-ingestion-div.pdf) | pp. 840 and 842, Figures 1 and 3, rendered with `pdftoppm -scale-to 1550` | `340ab32cafe7aa782a3bc579da70119c0263fc0878b94ca969d696bb91f7f362` |
| [Hlebowicz et al.](https://pmc.ncbi.nlm.nih.gov/articles/PMC3075212/) | Figure 4, `1475-2891-10-26-4.jpg`, pooled pulse and Q | `3399c23b7b56369807a71c661f3537064bf4d126802822dac50530a3b337868f` |
| [Nürnberger et al.](https://pmc.ncbi.nlm.nih.gov/articles/PMC169176/) | Figure 2, `1475-2840-2-7-2.jpg`, pooled Q | `87e16742cf30b2b27fb007affc166107da3350645a5fe3b6a0744f9433fe3901` |

With a rectangle rule over 15, 15, 30, 30 and 30 min the three Q curves give approximately 75, 102 and 241 L above baseline, close to the paper's 80, 104 and 244 L. The same check for SMA gives 9.5, 28.5 and 61.0 L against the reported 12.1, 32.9 and 47.7 L. **We could not reconcile the last SMA integral.** We retained the plotted markers according to the analysis plan. Differences may reflect integration conventions, the source or the extraction. They can exceed the reading sensitivity below. The rice-pudding plot's final tick is labeled 120 min although the methods and results give 110.

We refitted after shifting all readings in the same direction and after 500 independent uniform perturbations, at the limits in the plan. Even moving all readings downward gave 9.13 bpm for the aortic study and 2.04 L/min for Q. A 5 min meal duration in the original crossover, end-of-window HR and a 120 min rice follow-up gave 9.43–9.63 bpm for that study. These are checks on our transcription and timing assumptions. They do not represent population uncertainty.

Reproduce with Python 3.12 and NumPy 2.5.5 from the checkout. The default command writes only study aggregates and coefficients. The first command below checks them without writing.

```sh
python -m tools.evidence.meal_flow --check
python -m pytest -q tests/test_meal_heart.py
```

The model estimates changes in mean flow and pulse for exploratory comparisons. Inferring peak velocity, nutrient absorption, organ function or urine composition from any of these quantities alone is unsupported.
