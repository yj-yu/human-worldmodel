# What does the first timed urine sample add to a second collection?

## Question fixed before extracting pairs

At a given wait between two attempts, does the reported time since the previous
void at arrival improve the estimate of the **second collected volume** beyond
the first volume and the wait? This is a conditional prediction at a known
interval. The wait is unavailable at arrival. No time to the next void is
predicted. A person may only partly empty their bladder. Neither a filling
rate nor an individual ureteric jet can be observed from these measurements.

The earlier [water analysis](WATER.md) used the pooled protocol flow rate and
reported its marginal quartiles for 2017–March 2020. We have read the
codebooks and the 2016 laboratory manual. Those aggregate findings and the
second-collection selection mechanism are known. The paired prediction
experiment, including its later-period comparisons, is new. This dated
version in git fixes the analysis before reading individual files for this
experiment. It is an internal analysis plan.

## Public files and cohorts

Use the NCHS public NHANES DEMO and UCFLOW transport files from each period.
Match within period by SEQN, verify uniqueness, treat values below 1e−65 in
absolute magnitude as zero for XPORT padding in a numeric field, and reject
nonfinite inputs. Keep adults (RIDAGEYR at least 18) with positive examination
weight (WTMEC2YR, or WTMECPRP in the combined pre-pandemic sample). Require
both positive elapsed times (URDTIME1, URDTIME2, minutes), a positive first
volume (URXVOL1, mL) and a nonnegative second volume (URXVOL2, mL).
A recorded zero second volume counts as zero collected. A missing second
volume does not. Repeat with positive second volumes only and report a
separate zero-first-volume summary outside the fitting sample. Use one pair
per person and do not substitute a third attempt. Record exclusions and
eligibility by period.

- Train once on 2009–10 (F), 2011–12 (G) and 2013–14 (H) pooled.
- Use 2015–16 (I) for interval calibration and a first temporal check.
- Test the unchanged equations and intervals in 2017–March 2020 (P).
  Do not include the overlapping 2017–18 release.

The [2016 laboratory manual, chapter 4](https://wwwn.cdc.gov/nchs/data/nhanes/public/2015/manuals/2016_MEC_Laboratory_Procedures_Manual.pdf)
explains that an insufficient specimen triggers a repeat request. The first
interval depends on a recalled clock time. Later attempts are selected,
the interval may depend on events at the center, and drinking or residual
urine are uncontrolled. Count each observed eligible pair equally. The
target is the selected collection process in these files. Do not extrapolate
to a population, usual daily output, or a response to an intervention.

## Frozen predictors

Let V, T and W denote first mL, first minutes and second minutes. The target
Y is second mL. Fit least squares on Y with an unpenalized intercept, centering
and scaling each column with its training mean and population SD. Add 0.01
times the squared coefficient norm to the **mean** squared loss. Drop constant
columns by setting them to zero. Clip predictions below zero to zero.

1. Wait only uses W/60 and ln(W/60).
2. Volume adds ln(1 + V) and V/100.
3. History adds ln(T/60) to the volume model. This is the primary comparison
   with model 2. No participant identifier or later volume enters a predictor.
4. Reference rules use 0.8 W, V W/T, and a training median collection rate
   times W (median of individual Y/W values). Report raw carry-forward
   including extreme rates. Also report V W/T with the rate clipped to the
   existing editable range of 0.2 to 3 mL/min.

For each rule form an interval on the mL scale using the absolute errors
in I, rank ceil(0.8 (n + 1)) in ascending order, with a floor of zero on
the lower endpoint. Assess coverage and width in P. The periods may differ
in distribution. No finite-sample coverage guarantee is assumed.

## Decision and checks

Use the paired difference in mean absolute error in mL, history minus volume.
Report mean signed error (prediction minus observed), RMSE, median absolute
error, fraction improved, ties, and the I and P differences. For a descriptive
stability check hold the equations fixed. For P resample masked primary
sampling units separately within each SDMVSTRA. From the m distinct SDMVPSU
in all examined positive-weight adults of a stratum draw m−1 units with
replacement and multiply each draw by m/(m−1). Keep singleton strata fixed.
Count every eligible pair in a drawn unit and use the ratio of resampled
paired loss totals to resampled counts. Use 5,000 repetitions, NumPy PCG64
seed 831947, sorted strata and units, and linear percentiles 2.5 and 97.5.
This describes sensitivity to cluster composition given the fitted models.

Call the result promising for this task only if the decrease reaches 2 mL in
P, the upper stability endpoint is below zero, and the direction agrees in I.
The threshold is an engineering target. It has no established clinical
significance. No result changes the simulator's default renal parameters.

Report the P difference with positive second volumes only, with both waits at
least 15 minutes, with examination weights in scoring only, and by W below
60, 60–119 and at least 120 minutes. Report sparse subsets under 20 only as
sparse. These checks, interval coverage and comparisons with reference rules
are descriptive. Save aggregate results and coefficients, and publish no
participant-level records. The [pre-pandemic codebook](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2017/DataFiles/P_UCFLOW.htm)
specifies how to pool timed specimens for concurrent analyte concentrations.
Here the estimand is the amount in one later collection. No glucose, chemistry,
transport time, individual water intake or jet label is available from that
target.
