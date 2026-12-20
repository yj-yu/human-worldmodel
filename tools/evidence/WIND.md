# Does a change of wind direction predict the change in oxygen uptake?

[Plan before fitting](https://github.com/yj-yu/human-worldmodel/blob/2c0f836/tools/evidence/WIND_PROTOCOL.md) · [Locked fit and evaluator](https://github.com/yj-yu/human-worldmodel/commit/187b1d6) · [Development fit](wind_fit.json) · [External results](wind_external.json)

**Yes at 4 and 6 m/s in this held-out wind tunnel.** For runners with complete observations at all three speeds, a model given the direction of the airflow reduced average absolute error in the headwind–tailwind contrast from 2.99 to 1.21 mL/kg/min. A simpler signed quadratic gave 1.22. At 2 m/s, neither improved on predicting zero. The sample is small and the studies used different protocols. This analysis tests the transfer of a published relationship. It establishes no new law of human movement.

![Oxygen contrasts and absolute error by gait and air speed, with the number of available participants in each comparison.](wind_contrasts.svg)

## Intervention and predicted outcome

Set a treadmill speed. Blow air from the front, then consider air from the back of the same person at the same magnitude. The intervention concerns **relative axial airflow**. An outdoor weather-station reading alone does not specify this quantity. Belt speed is not added to tunnel speed.

The prediction uses gait, belt speed and the two imposed flows. Experiments at zero flow are used to define observed changes. They are not required by the predictor. Each direction has its own zero-flow observation in the external study. The primary target is

```text
(front with wind − front at zero) − (back with wind − back at zero)
```

Development follows the quadratic regressions evaluated by [Luciano et al.](https://doi.org/10.1098/rsif.2026.0154). At 1.5 m/s walking and 4.0 m/s running, eight trained men in Milan provided contrasts with zero flow. At each gait and direction we regress within-person changes in net metabolic cost per unit distance on squared air speed through the origin. Each person's rows within a direction share equal total weight. The symmetric comparator fits one coefficient per gait on signed squared speed. A direction-blind predictor necessarily gives zero for the paired difference. The two-regression forecast of the difference is

```text
(b_front − b_back) × air_speed² × belt_speed × 60 / 20.5
```

Speeds are in m/s, cost in J/kg/m, oxygen in mL/kg/min. The constant 20.5 J/mL approximates the metabolic energy equivalent of oxygen. Differences in respiratory exchange ratio and resting metabolism can affect this conversion. The coefficients are small in these units and should not be rounded to two decimals.

| Gait | Front | Back | Symmetric magnitude | Nonzero cost contrasts | MAE ignoring wind | Symmetric MAE | Two-regression MAE |
|---|---:|---:|---:|---:|---:|---:|---:|
| Walking | 0.004968 | −0.009720 | 0.007229 | 40 | 0.652 | 0.308 | 0.255 |
| Running | 0.004843 | −0.012211 | 0.008366 | 38 | 0.748 | 0.443 | 0.325 |

These errors are in **J/kg/m for one direction versus zero**, with all measurements from each person excluded in turn. All eight contribute to the final coefficients. The second worksheet overlaps with this sample and is excluded. The first worksheet also supports separate within-study fits for signed drag, stride frequency and ground contact as a fraction of stride time. For running duty factor, the symmetric fit actually did better (0.00977 versus 0.01013). None of these mechanical fits contribute to the oxygen prediction. Their transfer remains untested.

## External check

The [Loughborough study](https://doi.org/10.1152/japplphysiol.00159.2024) includes 14 participants. Our protocol required complete observations on both sides at 2, 4 and 6 m/s, including the matched zero settings for running. The worksheet includes all scheduled rows, but nine of 112 selected oxygen entries are blank. There are 35 usable contrasts before requiring complete speed sets and 27 from **9 people** after. The walking sheet has 10 people, 74 selected rows and 72 numeric measurements, yielding 24 matched contrasts from **9 people**. These two counts of nine should not be added. Missingness may matter.

| External comparison | People | Pairs | Mean observed | Mean predicted | Ignore wind MAE | Symmetric MAE | Two-regression MAE |
|---|---:|---:|---:|---:|---:|---:|---:|
| Run, all three speeds required | 9 | 27 | 2.75 | 2.51 | 2.99 | 1.22 | 1.21 |
| Walk, available pairs | 9 | 24 | 1.63 | 1.22 | 1.93 | 0.91 | 0.89 |

The primary difference in MAE was **−1.77 mL/kg/min**, with improvement for 8 of 9 people. The paired 95% percentile interval was −2.35 to −1.11 conditional on the fit and −2.36 to −1.11 when independently resampling people and refitting in Milan. Each uses 10,000 draws. These are participant-level intervals within the two samples. Two sites cannot measure the uncertainty of transfer to arbitrary labs.

The endpoint is sensitive to the **gap** between slopes. It does not independently identify each slope. Separate one-sided comparisons help reveal what this endpoint misses.

| Single direction relative to zero | People | Contrasts | Mean observed | Mean predicted | Symmetric MAE | Two-regression MAE |
|---|---:|---:|---:|---:|---:|---:|
| Run, front | 14 | 38 | +1.22 | +0.80 | 1.00 | 1.08 |
| Run, back | 13 | 35 | −1.91 | −2.02 | 0.95 | 0.87 |
| Walk, front | 10 | 27 | +0.48 | +0.41 | 0.50 | 0.56 |
| Walk, back | 9 | 26 | −1.01 | −0.77 | 0.55 | 0.38 |

Estimates average speeds within person before averaging people. Each one-sided comparison uses the available paired zero conditions. The separate slopes improved the tailwind comparison but worsened the headwind comparison at both gaits. The improvement on the primary contrast relative to the symmetric comparator was only 0.00445. There is little evidence for preferring two slopes on the basis of that contrast.

### Sensitivity and failure cases

* At 2 m/s the model increased the paired error for running from 1.39 to 1.40 and for walking from 0.74 to 0.89. The observed average walking contrast was slightly negative. Airflow at low speeds can be hard to resolve against other sources of variation.
* For running, using 19.6 and 21.1 J/mL gave 1.20 and 1.22 MAE. Without subtracting direction-specific zero trials, the error was 1.97 against 4.01 for a zero forecast. The difference between zero trials makes the experimental reference important.
* In an additional check after seeing results, including the 13 runners with at least one paired setting gave 1.05 versus 3.27 MAE. This does not resolve selection of participants or speeds.
* A [second implementation](wind_audit.py) reads the raw workbook XML, matches conditions by text and estimates coefficients by weighted least squares. It reproduces both main rows to within 0.000000001. It is a check by the same project.
* A validation of changes at steady speed cannot establish accurate absolute oxygen uptake, step timing, posture, transient heart rate, sweating, tissue load or effects on other organs. Gusts, turns, crosswinds, slopes, actual outdoor locomotion and shelter behind another runner require further measurements. [A separate drafting experiment](https://doi.org/10.1123/jab.2024-0316) illustrates the last distinction.

## Reproduction

Python 3.12, NumPy 2.5 and openpyxl 3.1 were used. Keep the workbooks outside the repository. The commands below download the cited files only when absent, verify exact SHA-256 digests and never send a participant record to a service. Omit `--download` if the published files are already in the directory.

```sh
python -m pip install numpy openpyxl
data_dir="$(mktemp -d)"
python tools/evidence/wind_train.py "$data_dir" --download --check
python tools/evidence/wind_external.py "$data_dir" --download --check
python tools/evidence/wind_audit.py "$data_dir"
python tools/evidence/wind_figure.py --check
python -m pytest tests/test_wind_transfer.py
```

## Sources and licensing

* Francesco Luciano, Valentina Natalucci, Raphael M. Mesquita, Patrick A. Willems, Giovanna Catavitello, Giuseppe Gibertini, Arthur H. Dewolf, Gaspare Pavei and Alberto E. Minetti (2026), [dataset for “How air drag, gravity and traction forces shape the metabolic cost of human locomotion”](https://doi.org/10.6084/m9.figshare.30627491.v2), Figshare v2. [DataCite](https://api.datacite.org/dois/10.6084/m9.figshare.30627491.v2) specifies [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We computed contrasts, aggregated fits and prediction errors.
* Naoyuki Yamashita, Cynthia L. Ly, James W. Smallcombe and George Havenith (2024), [“Air speed and direction affect metabolic and thermoregulatory responses during walking and running in a temperate environment”](https://doi.org/10.1152/japplphysiol.00159.2024), *Journal of Applied Physiology*, and [data v1](https://doi.org/10.17028/rd.lboro.25895398.v1), Loughborough University. We matched conditions, calculated differences and compared predictions. **The derived external tables, `wind_external.json` and `wind_contrasts.svg` are shared under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).** The external data do not enter fitted parameters. Neither team endorses these calculations.
