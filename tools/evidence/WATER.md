# Water after a drink

[Flow-rate equation audit](FLOW.md) covers emptying the bladder in mL/s. The production rates below concern filling, typically in mL/min.

[hydration.py](hydration.py) asks how much of an explicit drink could remain
after absorption, extra sweat and a delayed increase in urine production.
At rest, the comparison with collected urine also needs the output that
would have occurred without the drink. The two quantities have different
origins. None of the comparisons measures an individual's hydration status.

## US survey context

The [second-collection comparison](SECOND_COLLECTION.md) tests what a
previous timed specimen adds to a later collection at a known wait.
The background assumption here stays fixed.

Use an external folder and the [CDC/NCHS 2017–March 2020 demographics
file](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2017/DataFiles/P_DEMO.htm)
and [urine flow codebook](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2017/DataFiles/P_UCFLOW.htm).
The two transport files are checked by SHA-256. No respondent-level records
are included here.

```sh
work=$(mktemp -d)
for name in P_UCFLOW P_DEMO
do
    curl --fail --location --output "$work/$name.xpt" "https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2017/DataFiles/$name.xpt"
done
python tools/evidence/hydration.py "$work"
```

Of 8,965 examined adults aged 18+ with positive WTMECPRP, 7,644 have a
usable measurement. Take the last nonzero timed collection and sum volumes
and minutes from the first collection through that one, including timed
zero volumes. Exclude incomplete sequences. The variables are URXVOL1–3 and
URDTIME1–3. The codebook formula uses the spelling URXTIME. Treat XPORT
values below 1e−65 in absolute magnitude as zero in these two files.

WTMECPRP-weighted mean 1.026 mL/min, weighted quartiles 0.460, 0.750
and 1.265 mL/min. Quartiles invert the empirical weighted CDF. Counts are
unweighted. No design-based confidence intervals or tests are made.
Estimates exclude missing measurements and use the survey's top age code of
80 for everyone aged 80 or over. The spot collections depend on the time
since the previous void, recent drinks and conditions at the examination.
This population includes people with chronic conditions. Do not multiply a
spot result by 24 hours to infer a daily volume.

## Model and fit

1. The studio already uses first-order absorption of plain water with
   an 18 min time constant (half-time 12.48 min). As a scale check,
   [Péronnet et al., Table 2](https://doi.org/10.1007/s00421-011-2194-7)
   reported fitted mean half-times 10.9 and 12.9 min in two groups
   (15 and 21 people) after 300 mL of isotope-labelled water. This does
   not validate a constant rate during exercise or after food.
2. At each minute, average the two endpoint values of cumulative absorbed
   water minus extra sweat, then subtract previous extra urine. Take the
   positive part. Release a fraction `1 − exp(−1/τ)`, bounded by the
   available excess and by 14 mL in one minute. The illustrative ceiling
   plus 1 mL/min background gives 900 mL/h, within a span discussed by
   [Rangan et al.](https://doi.org/10.1136/bmjopen-2020-046539).
   Actual limits vary. This is a numerical bound with no implication of
   safe intake. It is never used as a drinking target.
3. Add **1 mL/min** (the rounded survey mean) only for group comparisons
   with total measured outputs. Subtract the extra urine produced before
   each protocol's starting void. For a scenario's change from baseline,
   background intake and losses cancel by construction.
4. Fit one whole-minute time constant from 20 to 240 by minimizing the sum
   of five squared errors in cumulative output for the water arm of
   [Berry et al. 2020](https://doi.org/10.3390/nu12051502), CC BY 4.0,
   12 young adults. Take 500 mL 60 min before arrival and empty at
   arrival. Allow 15 min for weighing, 10 min of sitting, catheter placement
   and sampling. The exact total preparation time is unknown. Model four
   250 mL aliquots at 0, 8, 15 and 23 min, rounding 7.5 and 22.5 up.
5. Figure 2A, [original image](https://pmc-oa-opendata.s3.amazonaws.com/PMC7284605.1/nutrients-12-01502-g002.jpg),
   uses zero and 1,750 g at rows about 295 and 51.5. Black marker centres
   for 0, 60, 120 and 180 min **after** the 30 min intake period lie near
   rows 259.5, 194.5, 138.5 and 114. Approximate these by 255, 720, 1,120
   and 1,300 mL with 1 g ≈ 1 mL. Allow about 15 mL for reading and rounding.
   Prefer the Results text's 1,423 mL at 240 min over the plot's roughly
   1,400. The reported final SD is 277 mL.
6. The fitted value is **113 min**. At those sampling times the fitted
   totals are 220, 720, 1,080, 1,318 and 1,482 mL. With 10 or 25 min of
   preparation the fit gives 109 and 120 min. Substituting the first,
   second or third survey quartile for the background gives 83, 97 and
   132 min. The observed totals alone cannot uniquely separate the
   background and the response to water.

## Transfer protocol

Freeze the 18 and 113 min constants, the 14 mL/min ceiling and the 1 mL/min
comparison background. Compare the absolute error of background alone and
background plus the candidate at each reported time, averaging within a
study group. Include the signed mean error (calculated minus observed).
Check a second rapid-intake protocol (Pence and Bloomer), longer ingestion
in two age groups (Rodriguez-Sanchez and Galloway) and a four-hour
metered protocol (Boyd-Shiwarski et al.). Their study designs and some
outcomes were inspected during planning. Inspect a further independent
time series after fixing the coefficients. Do not pool cumulative points
as independent subjects. Treat exercise, dehydration and medication effects
as untested. The model does not represent kidney disease, sodium,
vasopressin, filtration rate, bladder capacity or timing of voluntary voids.

## Checks against other groups

Run `python tools/evidence/hydration.py "$work" --check` with Node on
PATH. Without `--check` it writes `hwm_water_data.js`. Each group protocol
runs through both Python and the actual JS `Dynamics.plan`. The generator
rejects discrepancies greater than rounding error at any sampling time.
The fitted time constant and protocol were recorded in commit
[92dc8b7](https://github.com/yj-yu/human-worldmodel/commit/92dc8b75befe6c65a6413833f2467b0a60c2e7c3) before the transfer calculations.
The repeated water series in Bassett Figure 3A were read afterwards.

The unit in every error column is mL. MAE averages absolute deviations
from the reported **group mean cumulative** volumes over sampling times.
Bias is signed, model minus observation. The first comparator adds only
background output. The final column directly reuses Berry's five
observations where the 30 min intake duration and sampling grid match.
That additional comparison was made after seeing the model errors.

| Water arm | n | Background MAE | Model MAE | Bias | Direct Berry MAE |
|---|---:|---:|---:|---:|---:|
| Berry, fit | 12 | 798.60 | 30.52 | +0.40 | — |
| Pence | 18 | 827.00 | 63.19 | −59.04 | **52.40** |
| Rodriguez-Sanchez, young | 12 | 908.00 | 295.02 | −295.02 | — |
| Rodriguez-Sanchez, older | 11 | 654.00 | 41.02 | −41.02 | — |
| Boyd-Shiwarski, four hours | 30 | 411.50 | 85.77 | −11.98 | — |
| Bassett, visit 1 | 15 | 788.75 | 309.51 | +309.51 | **112.00** |
| Bassett, visit 2 | same 15 | 838.75 | 259.51 | +259.51 | **64.50** |

Directly reusing group averages beat the kinetic model in all three
matched rapid-intake comparisons. Timing of the starting void is a
major uncertainty. The model gives identical results for the two age
groups despite different observations. It cannot estimate the response
of a particular person. Extra clearance is a separate sensitivity output
and does not change the studio's cardiovascular or breathing calculations.

### Sources and extraction decisions

All four additional papers below are CC BY 4.0. Only plain-water
summaries are used. Volumes read from figures are approximate. Amounts
in grams use a 1 g/mL conversion. The clock in the data file starts
at the first test aliquot. Earlier values represent the preload or
starting void. Negative offsets never become negative scenario times.

* [Pence and Bloomer 2020, Figure 4](https://doi.org/10.3390/nu12103030).
  Use the [black bars](https://pmc-oa-opendata.s3.amazonaws.com/PMC7600513.1/nutrients-12-03030-g004.jpg).
  Rows about 326.5 and 33 mark 0 and 1,800 g. Bar tops at 299, 204, 134,
  105 and 92 give roughly 170, 755, 1,180, 1,365 and 1,440 mL. Allow
  ±10 mL for reading. Their 16 US fl oz preload is rounded to 473 mL.
  It is given an hour before arrival, with another 10 min before dosing.
  Allow 5 min between the initial void and dosing. Use the same aliquot
  schedule and sampling times as Berry.
* [Rodriguez-Sanchez and Galloway 2023, Table 3](https://doi.org/10.1007/s00421-023-05241-0).
  The 500 mL preload is one hour before arrival. Assume a 15 min setup.
  The four 250 mL portions are spaced 15 min apart. Collect at hours
  1, 2 and 3 after the 60 min intake period. Start from the empty bladder
  at completion, when the stated fluid balance is +1,000 g. Cumulative
  masses are 825, 1,082, 1,177 g for young men (mean age 24.5) and
  544, 791, 987 g for older men (63.8). Counting from arrival instead
  changes MAE to **118.40** and **372.40** mL respectively. Which group
  seems closer depends on this assumption.
* [Boyd-Shiwarski et al. 2025, Table 3](https://doi.org/10.3390/nu17030585).
  Participants took 62.5 mL every 15 min for 4 h. Assume no preload as
  the optional 8 oz clear drink or coffee was unquantified. Sum the four
  interval volumes 156, 270, 365 and 262 mL. The predicted versus observed
  cumulative values at 1, 2, 4 and 6 h are 103 vs 156, 286 vs 426, 788 vs
  791 and 1,201 vs 1,053 mL. The small signed mean error masks a change
  of sign. A continuous 4 h entry in the simulator uses a uniform rate
  instead of 16 separate doses.
* [Bassett et al. 2026, Figures 1 and 3A](https://doi.org/10.3390/nu18193279).
  The same 15 individuals repeated the water trial. In the
  [protocol](https://pmc-oa-opendata.s3.amazonaws.com/PMC13666951.1/nutrients-18-03279-g001.webp)
  the void and the 500 mL preload precede the test beverage by an hour.
  Round the four 7.5 min aliquots as in Berry. The
  [first panel](https://pmc-oa-opendata.s3.amazonaws.com/PMC13666951.1/nutrients-18-03279-g003.webp)
  marks 0 and 1,600 g near rows 996 and 162. Read the dotted and dashed
  curves at +60, +120, +180 and +240 min after drinking. Approximate
  rows 647, 466, 386 and 339 give 670, 1,015, 1,170 and 1,260 mL.
  Rows 618, 428, 365 and 324 give 725, 1,090, 1,210 and 1,290 mL.
  Allow ±20 mL for overlapping symbols. The text reports between-visit
  differences of 72 g at 120 and 30 g at 240 min, consistent with those
  readings. If cumulative output were counted from the beginning of test
  drinking instead, MAE would be 95.87 and 83.68 mL. Keep both results
  visible. The schematic and pre-test instructions do not fully resolve
  the time of the last void for each participant.

The numbers of decimal places in the table make code changes detectable.
They do not describe the accuracy of a graph reading. Source licence
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We rounded,
converted and tabulated values and generated our own predictions.

## A collecting volume and an anatomical surface

A urine collection starts from the chosen time of an assumed complete
void. Its contents at t are the **change** in extra production since that
time, plus an editable background rate (0–4 mL/min) times elapsed
minutes. The interface starts at 1 mL/min for comparison with studies.
Actual residual volume, earlier drinks, excretion during exercise, urge
and the timing of the next void are unknown. The visual example is
independent of the two main water balances.

### Geometry checks

* Use the [BodyParts3D bladder](../atlas/README.md), with its inferior pole
  fixed near the urethra. Treat the ultrasound-estimated mean wall weight
  of 44.6 g from [Kanyilmaz et al. 2013](https://pubmed.ncbi.nlm.nih.gov/23914210/)
  as an illustrative constant 44.6 mL of tissue, assuming unit density.
  Their 95 adults had mean functional volume 338.0 mL and wall thickness
  2.0 ± 0.4 mm. A group mean is used to set the scale. No individual
  bladder was tracked across this range of filling.
* For display only clamp the lumen to 40–550 mL. The actual collection
  remains visible outside this interval. These are mesh limits with no
  clinical meaning. Let R be (display volume + 44.6) / template volume.
  Stretch by R^0.27 laterally, R^0.46 superiorly and R^0.27 in depth.
  The exponents are animation choices. Their sum is one. Scale the
  resulting outer surface about its centre by the cube root of the
  fraction occupied by fluid to obtain the inner surface. The affine
  maps preserve connectivity. A true bladder can wrinkle and change
  wall thickness asymmetrically. No wall stress or pressure is computed.
* At 338 mL the lumen has sphericity 0.943 (area of equal-volume sphere
  divided by mesh area). [Gonzalez-Pereira et al. 2026, Table 2](https://doi.org/10.3390/bioengineering13091007)
  reported 0.959 ± 0.015 for five healthy participants **during voiding**.
  This compares scales across different procedures. It does not establish
  the shape at a given volume.
* The sagittal readout intersects the triangles in an anatomical plane
  through the model centre, uses the longest chord of the inner contour
  and measures the shortest distance to the outer contour at its anterior
  endpoint. The CT study [Feinberg et al. 2026, Table 1](https://doi.org/10.7759/cureus.116549)
  used a perpendicular caliper. In the three diameter bands covered by
  the mesh, mean anterior thickness was 3.23 mm (50 to <70 mm, n=40),
  2.54 mm (70 to <90 mm, n=26) and 1.90 mm (≥90 mm, n=10). Examples at
  60, 140 and 338 mL yield chord lengths 65.13, 83.34 and 106.77 mm
  and local thickness 3.47, 3.49 and 2.19 mm. The 140 mL example
  overshoots its band mean by 0.95 mm. The CT series included 111 female
  patients aged 16 or over. Its measurements are cross-sectional.
  The BodyParts3D surface has a different sex and reference frame.
* One Doppler example uses the **duration** of a right-sided ureteric
  jet (6.24 s) in the less full condition from [Leung et al. 2007, Table 6](https://doi.org/10.1007/s00247-007-0433-1).
  Among 102 adult women the corresponding mean with a full bladder was
  6.23 s (p=0.81). The illustration does not infer jet frequency, speed,
  emitted volume, peristaltic propagation time or a waveform for the
  participant.

The Node checks in `tests/world_urinary.cjs` verify signed volumes on
decoded triangles, matching reversed edges, cavity containment, and
spatial contact at both ureters and the neck using solid angles. These
are geometry and bookkeeping tests. They do not test clinical accuracy.
