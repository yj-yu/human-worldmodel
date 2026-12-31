# Predicting a meal response in the gallbladder

**Fat dose transferred between drinks in one experiment. One ultrasound
reading was insufficient to predict refilling across foods.** This is
a simulation benchmark. Neither bile flow into the duodenum nor the
state of an individual after eating a particular snack was measured.

We wrote the [comparison plan](GALLBLADDER_PLAN.md) before extracting
figure coordinates and paired outcomes or fitting the model. During
source checks after writing the plan, we saw the MRI supplement's
rounded summaries. The plan was committed at `0fa59dd4` before opening
the plots and analysing the participants. We used the supplement
to cross-check the reading at 45 minutes. No change to the score rules.
An [additional transfer plan](GALLBLADDER_FOLLOWUP.md) concerns new data.

## Fit and check

The model stores the remaining volume fraction `x`. A pulse of `F`
grams of fat gives a signal `z = F exp(−s/τ)` after a delay, with
`s` the time since activation in minutes. The fit from the MRI graph is

    delay = 2.630 min      τ = 31.579 min      K = 0.669 g
    dx/dt = 0.031742 (1 − x) − 0.029068 x z / (K + z)

We fit this reduced equation from scratch. The two effective terms
at a given volume do not identify separate physical influx and outflow
of bile. The physiological system is richer. See for instance
[Guiastrennec et al.](https://doi.org/10.1002/psp4.12152) on coupled
gastric emptying, nutrient stimulation and gallbladder response.
Fat is the only varied input here. A fat-free stimulus gives no
response by construction, even though protein, gastric distension and
other stimuli can have effects in vivo.

- [Marciani et al., Study 2](https://doi.org/10.1038/ejcn.2013.168),
  Figure 3 and Table S2. Repeated fasted MRI crossover, n = 21, 150 mL
  milk drinks with 9 g protein and a shared plant stanol ingredient.
  The text and supplement disagree on the stated amount of the ester.
  We use only the four nominal fat labels common to both.
- Time is relative to the drink. Each circle, diamond, square or
  triangle was read against the volume-change ticks in the embedded
  1600 × 1720 raster. At +5 minutes three symbols overlap and share a
  centre estimate. At +25 the square and triangle touch. We used the
  shape heights for the split. At +55 the top two symbols switch order.
  The four +45 values agree with the rounded table within 0.6 percentage
  points (pp). The fit uses the plotted values consistently.
- Five starts, log scale for positive rates, unweighted squared error
  across 28 means from 5 to 65 min. All five parameters are interior.
  The midpoint integrator splits at onset. We reduced steps from 30 to
  15 seconds after comparison to an independent continuous integrating
  factor and Gaussian quadrature. In-sample RMSE 1.04 pp.

| Fat held out | Mean of other drinks | Dose-blind kinetics | Dose model |
| --- | ---: | ---: | ---: |
| 1.5 g | 8.46 | 8.46 | 1.73 |
| 3.5 g | 0.93 | 0.99 | 0.98 |
| 6.5 g | 3.83 | 3.83 | 1.60 |
| 10 g | 5.48 | 5.45 | 1.35 |
| **MAE, pp** | **4.68** | **4.68** | **1.41** |

The gain of 3.26 pp over the pointwise training mean passes the 2 pp
criterion. It depends strongly on the lowest dose. The same people
appear in multiple drinks. These are four held conditions.

**Recovery is poorly identified.** As an exploratory sensitivity check
we fixed τ at 16 values from 5 to 180 minutes and refit everything
else. Among the solutions within 0.25 pp of the fitted RMSE, a 12 g
meal gave 22.43–37.52% reduction at two hours. The central fit gives
29.23%. These are alternative equations, not population bounds. The
threshold is descriptive and we did not optimise it against any late scans.

## Three foods with the same fat

[Caponio et al.](https://doi.org/10.3390/nu12040939), n = 16.
Arm means after two chocolates with water and a drink, each with
12 g fat and lactulose. Use Figure 5A's embedded 1012 × 708 image,
centre lines and tick labels. Use Table S4's explicit mean fasting and
final volumes. Review check on the trapezoid areas in mL·min, in
A, I, drink order, was 1903, 1811, 1310 against 1900, 1809, 1311.
The fraction calculated from means need not equal a mean of fractions.
The minimum of a mean curve also need not equal a mean of minima.

| Meal | 5–60 min MAE, pp (mL) | 75–120 min MAE, pp (mL) | Lowest volume on grid, min |
| --- | ---: | ---: | ---: |
| Choco-A | 8.92 (1.91) | 11.54 (2.47) | 45 |
| Choco-I | 5.94 (1.27) | 7.99 (1.70) | 45 |
| Nutridrink | 15.25 (3.16) | 10.59 (2.19) | 60 |

The fixed model predicts the same percentage curve and a minimum at
60 min for all three. It overestimates early emptying in the chocolates
and underestimates it in the drink, missing the 10 pp limit.

Now give each arm its own fasting and 45-minute mean and solve for
the contraction multiplier. No future scans are used. All three targets
were reachable. Score at minutes 60, 75, 90, 105 and 120.

| Meal | Multiplier | Frozen MAE, pp | Carry 45 min | Change contraction |
| --- | ---: | ---: | ---: | ---: |
| Choco-A | 1.12 | 9.42 | 16.52 | 11.66 |
| Choco-I | 1.19 | 6.88 | 15.10 | 9.97 |
| Nutridrink | 2.27 | 12.90 | 16.38 | 9.15 |
| **Mean** | | **9.73** | **16.00** | **10.26** |

The update failed the planned criterion. It helped the drink and
worsened both chocolates. Varying plotted centres by ±2 pixels and
the overlapping early MRI points by up to another ±0.5 pp in 80
refits gave update minus frozen from −0.12 to +1.34 pp. This tests
a reading error, not subject sampling. Do not claim a significant
difference between the two models.

[Spangenberg and van Rensburg](https://doi.org/10.4102/sajr.v22i1.1312)
reported ejection fractions of 5.11% and 23.47% for 15 and 20 g
coconut oil, and 62.84% for a chocolate bar with yoghurt. At 40 min
the same equation gives 40.29%, 40.90% and 40.91%. The scan spacing
averaged 48, 46 and 46.5 minutes, which makes little difference to
this prediction. The averaging convention is unclear and eligibility
excluded low responders to one stimulus. This is descriptive only.
The meal matrix matters enough that the interface should flag extrapolation.

## A different endpoint in 106 people

[Simal Koksal Cevher, Mendeley Data v2](https://doi.org/10.17632/37y668597s.2)
and [the study](https://doi.org/10.3390/jcm15166267). Fasting ultrasound
and repeat at 45 minutes after 40 g of chocolate in Ankara. Reading
the stated percentages as mass fractions gives 10.48 g fat, 23.4 g
carbohydrate and 1.6 g protein, or 194.32 kcal using 9/4/4, consistent
with 194 kcal. This protocol does not describe the branded snack in
the world simulator.

Both spreadsheets agree after renaming one header. All 106 identifiers
are distinct. All volumes and required features are complete. Dividing
mm³ by 1000 gives the published fasting means of 24.01 and 29.10 mL.
The ejection calculation agreed to within 1e−8 pp for every pair.
Controls had 53.10 ± 20.22% emptying, the proteinuria group 41.76 ±
19.64% (mean ± SD). The unmodified milk fit gives 40.12% for everyone.
A close group mean can conceal large individual errors.

| Predictor | LOO MAE, mL / pp | Transfer MAE, mL / pp | Transfer volume bias, mL | Δ MAE vs fraction, mL [95%] |
| --- | ---: | ---: | ---: | ---: |
| Constant post-meal median | 4.12 / 20.26 | 7.33 / 24.49 | −5.96 | +2.79 [0.82, 4.97] |
| Median fraction × fasting | 3.98 / 16.52 | 4.54 / 18.14 | −2.10 | reference |
| Fasting linear | 3.67 / 16.18 | 5.16 / 17.12 | −4.07 | +0.62 [−0.54, 2.04] |
| Ridge | 3.66 / 16.35 | 5.25 / 17.80 | −3.35 | +0.71 [−0.49, 2.17] |
| Ridge without sex | 3.80 / 17.40 | 5.17 / 17.42 | −3.78 | +0.63 [−0.60, 2.25] |
| Frozen MRI | 5.37 / 20.36 | 4.79 / 16.21 | +1.81 | +0.25 [−1.33, 1.28] |

Each control was left out in turn (54). For transfer, all controls
trained the models and the second group (52) was unseen. Both groups
were resampled separately for 4096 paired bootstrap refits. Bias is
prediction minus observation. Predictions outside [0, V0] were scored
unchanged. In table order the counts are 3, 0, 1, 1, 1, 0 in controls
and 4, 0, 2, 1, 3, 0 in transfer. The ridge improvement in controls
did not transfer. **No age, BMI, sex, glucose or group adjustments
are recommended.** The groups are from the same study. There are
no repeat days or later follow-up scans here.

## Reproduction

Use Python 3.12, NumPy, SciPy, openpyxl and Poppler's `pdfimages`.
Use a private folder outside the checkout for all source files. No
network calls during fitting. Read the original terms before reuse.
Marciani et al. is [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/).
Caponio et al., the Mendeley data and the Ankara and South African
reports are [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
The programs read numerical facts locally. No source figures,
participant rows or identifiers are included in the distribution.

```sh
work=$(mktemp -d)
base=https://pmc-oa-opendata.s3.amazonaws.com
curl -fLsS "$base/PMC3898429.1/PMC3898429.1.pdf" -o "$work/mri.pdf"
curl -fLsS "$base/PMC7230710.1/PMC7230710.1.pdf" -o "$work/us.pdf"
curl -fLsS https://data.mendeley.com/public-api/zip/37y668597s/download/2 -o "$work/paired.zip"
python -m tools.evidence.gallbladder_study "$work/mri.pdf" "$work/us.pdf" "$work/paired.zip" --check
python -m pytest -q tests/test_gallbladder.py
```

The [reader](gallbladder_digitize.py) verifies original PDFs and
embedded JPEGs. [Paired analysis](gallbladder_pairs.py) checks the
actual workbook bytes. The tests run on the
[aggregate results](gallbladder_fit.json) and synthetic data.
The optional full reproduction used NumPy 2.5.5, SciPy 1.18.1 and
openpyxl 3.1.5. Without `--check` the program writes JSON aggregates
to stdout. The published numbers are rounded independently.
