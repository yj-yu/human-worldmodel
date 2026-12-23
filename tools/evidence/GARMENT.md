# How much of the extra sweat stays in the shirt?

One body history drives two shirts from the same dry start. A minute of riding changes the next minute of resting. Rewinding a visit also rewinds the shirt. The model estimates grams of water on a reference short-sleeve shirt. It describes neither an individual's total sweat nor the hydration required for a safe exercise session.

## What was measured

- [Raccuglia, Heyde, Lloyd, Hodder and Havenith, 2018](https://doi.org/10.1007/s00421-018-3941-9), *Spatial and temporal migration of sweat: from skin to clothing*. Tables 1–3 and the results text. Eight male distance runners at 70% of maximal oxygen uptake, mean 12.1 km/h, in a wind tunnel at 27.2 °C, 49.7% RH, 1.5 m/s. Runs lasted 5 to 50 minutes. The researchers cut up a shirt at the end of **each separate run**. Four of the eight also ran in polyester. These group summaries provide no matched individual differences for the two fabrics.
- [Jerkovic et al., 2025](https://doi.org/10.3390/ma18112655), *Drying Performance of Fabrics on the Human Body*. Table 5 gives a regression of time to 95% evaporation on thickness across fully wetted textiles on a heated 35 °C cylinder. The chamber was at 20 °C and 65% RH. We use the one-sided heated drying **time** column, R² 0.842 and standard error 9.1 min. The corresponding drying rate regression was weak. The tests used deionised water. Applying the time relation to partially wet shirts, other air speeds and sweat is a modelling assumption.
- Both publications use [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Regional means and SDs](garment_regions.csv) transcribe two tables with a combined area convention and one punctuation repair described below. SDs document dispersion. Only means enter the regression. No participant data or article images are bundled.

The [analysis plan](GARMENT_PROTOCOL.md) was [committed](https://github.com/yj-yu/human-worldmodel/commit/a5070f57c15340c56342f852bf275f1cef5c09b7) after looking at the tables and before fitting. It specifies the projection, folds and decision rule. The checks below are exploratory.

## Reconstructing the target

Twenty-two panels reduce to 15 rows by pairing shoulders, both sleeve surfaces, lateral chest and abdomen, lateral mid-back and lateral lower back. We apply the mean to both panels of each pair. We read `0 029` for the cotton lateral abdomen as 0.029 m², consistent with the polyester panel. The relative areas of the 15 rows stay fixed.

| Water in shirt | 10 min | 20 min | 30 min | 40 min | 50 min |
| --- | ---: | ---: | ---: | ---: | ---: |
| Cotton, regional means × areas, g | 12.47 | 38.13 | 59.12 | 89.64 | 99.01 |
| Cotton, final fit, g | 15.48 | 40.92 | 64.37 | 83.66 | 99.03 |
| Polyester, regional means × areas, g | 5.36 | 14.53 | 18.69 | 34.42 | 41.78 |
| Polyester, final fit, g | 5.92 | 15.53 | 24.60 | 32.48 | 39.19 |

The area sum is 0.873 m². Thus the reconstructed final densities are 113.42 and 47.85 g/m². The article also reports 126 ± 57 and 51.4 ± 27.5 g/m². Its cotton total of 101 g divided by its capacity of 305.5 g gives 33.1%, while the article reports 41%. The polyester values 51.4 g/m² and 368 g/m² give 14.0%, while the article reports 17.5%. Shirt size, aggregation and rounding could affect these comparisons. The published summaries cannot resolve the differences. The fit uses the regional tables throughout. Its grams refer to this particular reconstruction.

## What did holding out durations show?

All 15 sites at a duration were withheld together. We fitted the gains and any time constant using only the other four durations of the same fabric. Each fold still uses the study's overall 50-minute sweat loss of 1,083 g as the external input rate of 21.66 g/min. The 50-minute target below is water **remaining on the garment**, a separate quantity.

| Fabric | Response | Area-weighted RMS error, g/m² | Whole-shirt mean absolute error, g | 50-minute error, g |
| --- | --- | ---: | ---: | ---: |
| Cotton | Proportional to cumulative input | 19.78 | 5.97 | +5.10 |
| Cotton | Constant transfer with drying | 43.59 | 30.39 | −42.00 |
| Cotton | Recent sweating with drying | 18.00 | 4.57 | +0.68 |
| Polyester | Proportional to cumulative input | 8.50 | 3.55 | −3.75 |
| Polyester | Constant transfer with drying | 20.22 | 14.00 | −21.62 |
| Polyester | Recent sweating with drying | 8.34 | 3.24 | −4.63 |

Across fabrics the RMS errors were 15.22, 33.97 and 14.03 g/m². Whole-shirt errors averaged 4.76, 22.20 and 3.91 g. Recent sweating improved on constant transfer for both fabrics. Compared with the simple cumulative line, the polyester improvement was small and its 50-minute error grew. All five polyester folds selected the upper search limit of 60 min. There is little evidence to locate that time constant. Cotton fits ranged from 38 to 44 minutes. See [all folds](garment_results.json).

A holdout here is another **duration** from the same people. These 150 means do not establish accuracy for new people, indoor cycling, intermittent exercise, air conditioning or recovery. The within-shirt pattern is proportional to fixed site gains below saturation. Its denser region may differ from the peak row at a particular measured time. For example the polyester fit peaks at the collar while table 3 at 50 minutes peaks at the middle of the back. An independent test should vary both sweat rate and air speed with repeated dry weights during recovery. That would help distinguish changing contact from changing evaporation.

## Inside the demo

- The source is the difference of cumulative **additional** sweat across a recorded minute. Treat 1 mL as 1 g. Do not carry over pre-entry sweat. At each half-minute the dimensionless contact gate relaxes toward the current rate divided by 21.66, limited to one. Use the midpoint gate for the minute. The fitted time constants are 41 and 60 minutes.
- Multiply this gate by the sweat rate and 15 nonnegative gains. The gains integrate to at most one over the shirt. They are effective parameters and include unobserved transport. In particular the cotton gain integrates to 0.954 at a fully open gate. The study did not measure this fraction or transfer paths. A sweat rate above the reference rate and a long exposure can yield very large inferred transfers.
- The 0.55 and 0.46 mm thicknesses give 38.765 and 32.798 minutes to remove 95% at the reference climate under an exponential assumption. Scale the exponential rate by the ratio of vapour transport at room and reference conditions. Use the recorded fan setting. If the vapour gradient vanishes there is no drying. The model omits condensation, local airflow from motion and liquid transport between regions.
- Each minute conserves the input as **retained + evaporated from shirt + overflow + outside shirt**. Only the first term is a current stock. The others are cumulative since entry. The last term includes any sweat that never entered these panels. Skin wetness, puddles and room humidity cannot be inferred from it. Neither the heat balance nor the body's water balance is adjusted a second time.
- Material selection compares two complete hypothetical histories. No shirt-change event is recorded. The 3D cloth interpolates the 15 zones for illustration. The study used short sleeves so a long cuff supplies no extra collection area. Colours and pixel coverage are illustrative. The CSV uses the unsmoothed regions.

## Reproduction

With Python 3.11 or later, run `python tools/evidence/garment.py --check` for a fully offline refit against the CSV. To verify the transcription and the cylinder column too, use the pinned Europe PMC copies below. [The script](garment.py) checks both SHA-256 digests before parsing. A future XML revision requires a source review.

```sh
work=$(mktemp -d)
for pmc in PMC6153606 PMC12155929
do
  curl --fail --location "https://www.ebi.ac.uk/europepmc/webservices/rest/$pmc/fullTextXML" -o "$work/$pmc.xml"
done
python tools/evidence/garment.py --xml "$work" --check
python -m pytest tests/test_home.py -k 'shirt or garment'
```

Omit `--check` to write the fit and scores. Only `--xml` can regenerate the CSV. The Node tests exercise the browser recurrence against the full fit, the dry-down limit, saturation, a changing 24-hour input, independent replay, prior exercise at entry, backwards seeks and the two-fabric export.
