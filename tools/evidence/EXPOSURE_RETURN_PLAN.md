# Return toward baseline after a glucose challenge

This is a retrospective test on three other publications. Before
examining any of the new glucose figures, we have read design information,
figure captions, some significance statements and the abstracts of search
results. The two previous studies have already been examined. The PDFs
and image files have been downloaded and checked for page and image
dimensions. No target glucose ordinate has been extracted.

## Why one more model?

In [the first response test](EXPOSURE_DELAY.md) the added state allowed
a dip below fasting glucose but often accelerated the fall too early.
In [the second test](EXPOSURE_MIXTURE.md) a fitted blend lost to equal
weights. The first trial supplies group medians, the second means.
Try conditioning on the **level and recent slope** at the forecast
origin. A damped linear return is motivated by two-state negative
feedback (see [Ackerman et al.](https://doi.org/10.1007/BF02477259)).
It approximates the tail after two hours. It cannot describe earlier
glucose entry or separate endogenous production, insulin action, renal
loss and ongoing appearance. It is neither a PK model nor an estimator
of insulin sensitivity.

## Frozen calculations

Let u be hours after minute 120. Write x = G − G0 and v = dx/du.
Use the linear dynamics x′ = v, v′ = −ω² x − 2 ζ ω v. At u = 0,
set x = G120 − G0 and v = 2(G120 − G90) + η(G120 − 2G90 + G60).
Use η = 0.5, intermediate between the secant and a backward quadratic
derivative. Exponentiate the matrix exactly. Minimize the unweighted
sum of squared errors on the 18 late measurements from the two
earlier studies. Constrain ω to [0.25, 3] per hour and ζ to [0.03, 2].
Use three starting frequencies 0.5, 1 and 2.5 at ζ = 0.5. Training
exploration also considered η = 0 and 1 and a free η in [0,1].
We chose 0.5 on development absolute error. The expected fit is about
1.333/h and 0.539. Repeat η = 0 and 1 as sensitivities, with the same
fitting procedure. Report transfer in both directions within development.

Evaluate against the four earlier response hypotheses, the learned
blend at the already archived weight of 0.6022417895 and the 50:50
blend. Treat these trials as having no specified empagliflozin signal
in those models. Add holding G120, a straight return from G120 to
G0 at 240 min, and extrapolating the last 30-minute slope. Preserve
even poor predictions and report implausible levels. Do not switch
models by group. All forecasts require a measured early glucose series.
Do not infer an effect from a treatment name.

## New data

Use the group blood glucose summaries in the following figures.
Every study used 75 g glucose and the required schedule.

* [PMID 39592886](https://doi.org/10.1111/dom.16086), Figure 2a,
  imeglimin and metformin, each at weeks 0, 12 and 24.
* [PMID 33693776](https://doi.org/10.1210/clinem/dgab151), Figure 2a,
  phase 2 control and gliclazide. Take only solid oral curves.
  Exclude the matched intravenous glucose series.
* [PMID 36061897](https://doi.org/10.3389/fnut.2022.933118),
  Figure 1a, CD and CRHP before and after six weeks. Record the use
  of back-transformed estimates. Exclude inset areas and minute 210.

Use vector geometry if present, otherwise the highest resolution
accessible panel. Lock all centers through 120 min (0, 30, 60, 90, 120)
and their forecasts before reading the later centers. Use axis ticks,
marker shape and color. Convert mmol/L by 18.0156. Archive coordinates,
units and summary facts only. Do not impute an obscured reading from
another condition or a reported area. Record missingness and omit a
curve without complete early data. Exclude a curve with no late data.
For treatment differences require common times. Resolve overlaps only
when independent strokes, markers or error-bar geometry locate a point.
Flag unresolved cases. For pixel sensitivity use ±2 mg/dL at each
vector reading and ±3 vertical pixels on each raster, allowing a wider
range for a documented ambiguity. Compare axis precision and available
summary checks. No participant-level files or images in the distribution.

## Decision

Use MAE at 150, 180 and 240 min in mg/dL, equal weights per available
time, then curve within study, then publication. Report signed bias,
time-specific errors and each study. To claim a better **level** model
require lower pooled MAE than gamma immediate, the equal blend and
straight return, and lower MAE than the equal blend in at least two
studies. Also compare the same methods on the change in glucose between
baseline and the last visit under each drug and diet, or active minus
control in the gliclazide study. For the two parallel trials additionally
report the difference of those changes (imeglimin minus metformin and
CRHP minus CD). No treatment-effect claim from aggregate curves.
Do not call the change forecasts improved unless their own pooled MAE
beats both the equal blend and straight return. Report one-at-a-time
early reading perturbations and worst-case late reading bounds on the
paired difference in MAE against both comparators. These deterministic
checks do not give confidence intervals. A favorable post hoc ranking
cannot promote an alternative to primary status.
