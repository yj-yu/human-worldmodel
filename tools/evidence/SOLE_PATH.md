# Does a comfortable walk help estimate the pressure path at a faster pace?

[Analysis plan at 745ce3d6](https://github.com/yj-yu/human-worldmodel/blob/745ce3d6e41c0bdc873052c3709f42100b66746a/tools/evidence/SOLE_PATH_PROTOCOL.md) · [Extraction](sole_path_data.py) · [Held-out fitting](sole_path.py) · [Aggregate results](sole_path_results.json) · [Full training fit](sole_path_model.json)

In these repeat walks from **one visit**, the participant's comfortable walk helped estimate their fast walk. Error was lower with partial transfer than with the fast group mean alone. A fixed half transfer was competitive. We cannot conclude that learning a coefficient improves on that simple rule.

## Target and sample

[Schreiber and Moissenet (2019)](https://doi.org/10.1038/s41597-019-0124-4) released [C3D overground data v8](https://doi.org/10.6084/m9.figshare.7734767.v8) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). This exploratory reanalysis uses their processed 1,500 Hz forces and moments, 100 Hz markers and event annotations. The analog descriptions label the plate channels as virtual components. We derive the two coordinates of the **resultant's centre of pressure** (CoP). A single resultant cannot recover the distribution of pressures across the sole.

We screened 231 comfortable passes (C4) and 221 fast passes (C5). The established 1.6–6.5 km/h speed range removed 41 C5 passes. Requiring a match to one plate per foot kept more observations than requiring both feet to land on different plates in the [earlier analysis](OVERGROUND.md). Foot contacts from one pass can contribute to both sides.

| Condition | Matched contacts | No qualifying plate | People | Speed (km/h) | Stance (s) | Heel to forefoot (mm) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Right, comfortable | 138 | 93 | 43 | 4.24 | 0.669 | 177.4 |
| Right, fast | 106 | 74 | 41 | 5.57 | 0.570 | 176.6 |
| Left, comfortable | 126 | 105 | 40 | 4.21 | 0.668 | 177.4 |
| Left, fast | 102 | 78 | 39 | 5.57 | 0.568 | 177.3 |

Each pass receives equal weight within a person and then each person receives equal weight within the condition. The display uses everyone eligible for that condition. Prediction uses only complete pairs in the same foot. The primary right-foot comparison has 37 people (120 comfortable and 97 fast passes). The secondary left-foot comparison has 34 (101 and 94). These are overlapping groups.

On each plate the local origin is at the surface. Divide −My and Mx by local Fz, transform using the corner axes and translate to the centre of the corners. The maximum difference from ezc3d's platform calculation was below 10⁻⁶ mm over 441,705 loaded samples in 472 contacts. This checks the implementation. Both calculations start from the same recordings. The authors cite previous calibration estimates of roughly 1–4 mm for horizontal coordinates and did not quantify accuracy during these recordings.

Average the heel and the midpoint of the first and fifth metatarsal heads from 20 through 40% of stance. Freeze the floor frame there. The positive axes point forward along that span and medially. Both coordinates use percent of span. For example, the middle of stance in the unpaired right-foot profiles falls at 82.42% forward and 4.44% lateral in comfortable walking, and 91.22% forward and 4.63% lateral in fast walking. The span stops before the toes, so later values can pass 100. Restrict paths to 10–90% of stance, at least 50 N at every phase. The force and marker clocks define phase after both contact boundaries are known. This is a conditional estimate of a path, with no estimate of contact duration or of the time remaining until toe-off.

## Held-out predictions

Train only on the other people. Start with the training mean fast path and add the held-out comfortable deviation from the training mean comfortable path, multiplied by one fitted coefficient in [0, 1]. Pool the squared errors over both coordinates and 81 time points for fitting. For evaluation take the square root of mean squared **two-dimensional distance** within each person, then average over people. All scores use percentage points of marker span. Negative changes favour the indicated model over the group mean.

| Prediction | Right error | Change [95% interval] | Improved / 37 | Left error | Change [95% interval] | Improved / 34 |
| --- | ---: | --- | ---: | ---: | --- | ---: |
| Fast mean | 7.69 | — | — | 7.57 | — | — |
| **Fitted** | **5.53** | **−2.16 [−3.27, −1.17]** | 27 | **5.91** | **−1.67 [−2.48, −0.87]** | 29 |
| Half | 5.59 | −2.10 [−2.95, −1.28] | 31 | 5.85 | −1.72 [−2.44, −1.03] | 30 |
| Full deviation | 6.23 | −1.46 [−3.00, −0.04] | 21 | 6.84 | −0.73 [−2.15, +0.75] | 19 |
| Unchanged comfortable | 7.34 | −0.35 [−2.19, +1.24] | 21 | 8.40 | +0.82 [−0.83, +2.37] | 17 |
| Translation alone | 6.82 | −0.87 [−1.54, −0.30] | 22 | 6.90 | −0.67 [−1.20, −0.07] | 23 |
| Shape alone | 6.72 | −0.97 [−1.38, −0.55] | 32 | 6.67 | −0.90 [−1.25, −0.55] | 27 |
| Translation plus shape | 5.54 | −2.15 [−3.26, −1.13] | 27 | 5.91 | −1.66 [−2.45, −0.85] | 29 |

Right-foot loss decreased by 28.1% and left-foot loss by 22.0% compared with the respective population baseline. The fitted coefficient ranged from 0.625 to 0.692 on the right and 0.527 to 0.606 on the left. The [aggregate results](sole_path_results.json) include errors along each axis.

We bootstrapped people 2,000 times, refitting models and keeping all copies of a person out of their training fold. No resample was skipped. In each side, none of 2,000 random permutations pairing a different ordering of comfortable paths with the fast paths reached the observed improvement (add-one fraction 1/2,001). This pairing check assumes exchangeability. Shared anthropometry, pace, foot geometry and marker placement could also help identify a pairing. The two sides are dependent. Intervals are exploratory and unadjusted for multiple comparisons.

## Where did the improvement come from?

The squared error of each path decomposes exactly into squared error in its temporal mean and mean squared error of the time-varying remainder. This gives two complementary checks.

- **After prediction**, on the right the mean squared error fell from 73.19 to 36.77. Of the reduction, 54.8% came from the time-constant component (39.69 to 19.73) and the remainder from the time-varying component (33.50 to 17.04). On the left the corresponding share was 45.6%. These are fractions of the change in a squared score, independent of the order of a two-part decomposition.
- **Before prediction**, removing the entire constant deviation from the input and fitting solely to changing shape still helped. Right loss was 6.72 versus 7.69. Marker rotations, effective span and the same visit can affect even the centred shape. The result cannot establish an invariant motor signature.

| Sensitivity | Right mean → fitted | Left mean → fitted |
| --- | ---: | ---: |
| 15–85%, minimum 100 N | 7.94 → 5.73 | 7.83 → 6.13 |
| First eligible pass in each condition | 8.70 → 7.74 | 8.29 → 6.91 |
| Foot anchors at 30–50% | 7.64 → 5.47 | 7.51 → 5.85 |

All checks kept the same paired identities. Moving the anchor therefore gives the same numbers as restricting both definitions to their intersection. Single-pass results show the cost of less averaging. The order of archive names need not be acquisition order.

## Reproduction

Use Python 3.12, NumPy 2.5.5 and ezc3d 1.7.3. From the repository root, keep the archive outside the tree. The script checks the SHA-256 digest before reading any records. The checked JSON contains pooled data only. The source model file is the full paired fit for use with a separate dataset. Its coefficients were never used to estimate the held-out errors above.

```sh
work="$(mktemp -d)"
curl -fL https://ndownloader.figshare.com/files/22295019 -o "$work/sch-v8.zip"
python tools/evidence/sole_path.py "$work" --check
python -m pytest -q tests/test_sole_path.py
```

The analysis is descriptive and conditional on the known stance clock. It provides no personal diagnosis or estimate of injury, tissue loading or dynamic stability.
