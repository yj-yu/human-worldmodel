# Forward plasma filter · development lock

[Plan](EXPOSURE_FILTER_PLAN.md) `4a536969` ·
[Profiles](exposure_filter.json) · [Estimator](exposure_filter.py)

Only earlier aggregate curves enter this experimental model. There is
no recognition of study identity, compound interaction, ancestry or
a personal treatment. It is not appropriate for therapeutic monitoring.
Food state, event timing and administered mass are provided inputs.

## Prior

Estimate five oral templates with two successive rate-limited transfers,
first-order oral input and two disposition spaces. Each has a finite
nonnegative trajectory and removes material into a permanent sink.
Use three starts in positive log parameters. To avoid subtracting
large apparent volumes when fitting, parameterize the post-arrival
impulse as a mixture of two normalized exponentials with rates a > b,
fast fraction s, convolved with transit and absorption. The two
components cumulatively account for s and 1−s of the area.

    a > b > 0
    d = s a + (1−s)b
    w = s a / d
    k21 = a(1−w) + bw
    CL/F = 1000 / area
    Vc/F = (CL/F) / d
    Q/F = (Vc/F) (a + b − k21 − a b / k21)
    Vp/F = (Q/F) / k21

The sum of the two exponentials divided by d uses **height** weights
w and 1−w. Fit log and peak-scaled errors with weights 0.48 and 0.52,
averaged over each curve and then equally across curves within a template.
Add a quadratic penalty of 0.023² times the squared standardized log
displacement from a broad reference. Explicit bounds, references and
spreads are in `exposure_filter_fit.py`. Keep the faster input pole
assignment. Equivalent alternatives remain possible.

| Protocol | Curves | Points | Per-mg area | Per-mg maximum | Time of maximum |
|---|---:|---:|---:|---:|---:|
| Japan fasted | 5 | 63 | 111.67 | 11.98 | 1.83 h |
| China fasted | 1 | 19 | 131.18 | 16.63 | 1.28 h |
| China fed | 1 | 19 | 95.76 | 9.31 | 1.78 h |
| Mexico fasted | 1 | 19 | 175.78 | 16.62 | 3.44 h |
| Mexico fed | 4 | 80 | 134.46 | 11.33 | 4.20 h |

Area in ng h/mL and concentration in ng/mL per mg. Use the 63
Sarashina and 38 Jin points plus 99 Mexican graph readings ≥2 ng/mL
through 48 h. For Mexico prioritize reference means. Thirty obscured
reference positions use the other formulation where legible. All
are training data. Never count the Mexican curves again as independent.

For a given meal, start with equal weights on the corresponding
templates. Vary three independent log speeds by Gaussian quadrature
at 0 and ±√3 standard deviations, probabilities 2/3 and 1/6 each.
Use standard deviations 0.29 for transit, 0.18 for absorption and
0.12 for a common clock (both oral rates multiplied and both volumes
divided by the same factor). Vary scale separately. These perturbations
are assumptions about possible group profiles, not measured variances
of individuals. There are 81 fasting and 54 fed components.

## Data revealed in time order

Conditional on shape j with unit-gain trajectory z, fit a common
log exposure gain g with Normal(0, 0.21²) prior. On the log scale the
observation residual d_i = log(y_i / z_i) is modeled as g plus independent
zero-mean Gaussian deviations with assumed SD 0.18, 0.115 and 0.09
at 1, 2 and 4 h. These values include model mismatch. They are not
analytical assay errors. For a revealed prefix of length k define

    λ_i = 1 / SD_i²
    v = 1 / (1 / 0.21² + Σ λ_i)
    μ_j = v Σ λ_i d_i
    log weight = log prior weight − ½ [(μ_j/0.21)² + Σ λ_i (d_i − μ_j)²]

Normalize over j. Only use indices in the prefix. Conditional mean
concentration is the weighted sum of z exp(μ_j + v/2). Divide both
apparent volumes and clearances by this gain to recover each component
with the original mass. Time profiles, areas and amounts refer to the
same input. This parametrization is a scale hypothesis. It does not
identify a unique reason for changing exposure. The pointwise 5th
and 95th percentiles invert the lognormal mixture. Such pointwise
limits need not trace a single plausible trajectory.

For comparison, multiplicative rescaling uses the geometric mean
of observed / prior-mean concentrations over the revealed samples.
Scalar shrinkage applies the same Gaussian update to the fixed
unscaled mean shape, without reweighting templates. The first fit
and constant carry receive no parameter update.

## Reproduction

Put the first and second trial downloads in the same external folder.

```sh
python -m tools.evidence.exposure_filter_fit /tmp/exposure --out /tmp/filter.json
python -m pytest -q tests/test_exposure_filter.py
```

NumPy, SciPy and PyMuPDF for training. For the estimator the only
third-party requirement is NumPy. The default transition solver
and the optional SciPy vectorized path pass the same mass checks.
Test posterior weights and means against direct dense integration.
Keep a newly supplied 4 h value hidden during any 2 h forecast.
