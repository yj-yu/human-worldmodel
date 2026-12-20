# Water after a drink

[hydration.py](hydration.py) asks how much of an explicit drink could remain
after absorption, extra sweat and a delayed increase in urine production.
At rest, the comparison with collected urine also needs the output that
would have occurred without the drink. The two quantities have different
origins. None of the comparisons measures an individual's hydration status.

## US survey context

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
