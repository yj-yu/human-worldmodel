# What does reassigning the same virtual participants change?

[Open the three-arm experiment](https://yj-yu.github.io/human-worldmodel/?lang=en#world/trial/randomized) ·
[Recruitment](EXPOSURE_COHORT_FIT.md) · [Response check](EXPOSURE_COHORT.md) ·
[Subgroups](EXPOSURE_COHORT_SUBGROUPS.md) · [Python](../../src/human_worldmodel/trials/parallel.py) ·
[Browser](../../src/human_worldmodel/studio3d/assets/hwm_trial_parallel.js)

This exploratory experiment was added after examining the historical
outcomes. It measures how the contrast between parallel arms can vary
when the **same** simulated people are assigned again. It makes no
claim about actual trial power, individual benefit, safety or dosing.

## Two different ways to compare arms

For synthetic adult *i* and study arm *a*, let Dᵢ(a) be the modelled
change in HbA1c relative to placebo, in percentage points. Dᵢ(0) = 0.
The paired contrast averages Dᵢ(a) − Dᵢ(b) over everyone. It uses both
potential outcomes, which a parallel trial cannot observe for anyone.

For a single follow-up visit, define Yᵢ(a) = Bᵢ + Dᵢ(a). The shared
background Bᵢ is σ times one fixed standard normal draw per synthetic
participant. We assume it is independent of baseline, arm and individual
response effects. A new allocation preserves every Yᵢ(a). For the
week-zero display we set both terms to zero. The same random numbers are
reused when follow-up or σ changes. These snapshots do not model a
longitudinal placebo trajectory.

The 0.60 pp default scale comes from the **standard deviation** of the
reported week-12 change on placebo (n = 271, mean +0.03 pp) in
[NCT01370005](https://clinicaltrials.gov/study/NCT01370005?tab=results)
as recorded in the [archive](cohort_score.json). We set the background
mean to zero because a common shift cancels from a contrast. This
single reference cannot establish residual dispersion elsewhere,
especially after conditioning on baseline. The study also appears in
the historical analysis. This choice supplies no independent validation.
Vary σ from 0 to 2 pp to test sensitivity. A value of zero leaves
variation in the modelled effects.

## Estimator and variance

Assign placebo and one historical active arm (10 or 25 mg), or all three.
Use one block, six age-by-recorded-sex blocks (20–44, 45–64 and 65–79),
or four blocks defined by eGFR below 60 mL/min/1.73 m² and baseline
HbA1c at least 8.5%. Ignore empty blocks and stop on an occupied block
smaller than the arm count. Randomly order participants within each
block and distribute in rotation, carrying the starting position across
blocks. Sizes differ by at most one in each block and overall. Counts
are fixed across draws.

For block *h* with Nₕ of N people, let wₕ = Nₕ / N. Report the sum of
wₕ times each block's assigned arm mean. Its difference for arms *a*
and *b* estimates the paired contrast. All displayed means use these
weights, while n counts people. Each assignment CSV row carries
`stratum_weight` = wₕ / nₐₕ for its own arm. To recover an arm mean,
sum `stratum_weight × assigned_change_pp` over rows with the same
`assigned_mg`. The ordinary unweighted mean need not agree.

With independent complete randomization in each block and variance S²
computed over all members of that block using divisor Nₕ − 1, the
finite-population variance of the contrast is

```text
sum_h w_h² [ S²_h(Y_a)/n_ah + S²_h(Y_b)/n_bh − S²_h(Y_a − Y_b)/N_h ].
```

The last term is identifiable here because complete potential outcomes
exist in memory. It is generally unavailable in real trials. The displayed
allocation SD is the square root of this expression, not an estimate from
400 runs. The 2.5th, 50th and 97.5th percentiles and count above zero
come from 400 deterministic pseudo-random allocations with this seed.
The range omits new recruitment, model and parameter error, missing
visits, treatment changes, adherence, clustering, correlated outcomes,
and any differences between simple and adjusted trial estimands.

## One reproducible run

Seed 1245, standard joint recruitment, variability on, no concomitant
drug modelled, never smoker, latent fasting glucose and 24 weeks. The
contrast is **25 minus 10 mg**, in HbA1c percentage points. Positive
values imply less mean lowering in the 25 mg arm. The 5,000-person row
changes the cohort too.

| n | Scheme | σ | Paired | Draw 1 | Allocation SD | Middle 95% of draws | Positive / 400 |
|---:|---|---:|---:|---:|---:|---:|---:|
| 500 | Simple balance | 0.60 | −0.087 | −0.130 | 0.082 | −0.247 to +0.070 | 53 |
| 500 | Age × sex | 0.60 | −0.087 | +0.103 | 0.081 | −0.233 to +0.062 | 58 |
| 500 | eGFR × HbA1c | 0.60 | −0.087 | +0.011 | 0.081 | −0.243 to +0.055 | 49 |
| 500 | Simple balance | 0.00 | −0.087 | −0.040 | 0.048 | −0.175 to −0.004 | 9 |
| 500 | Simple balance | 1.00 | −0.087 | −0.190 | 0.121 | −0.313 to +0.150 | 82 |
| 5,000 | Simple balance | 0.60 | −0.088 | −0.057 | 0.026 | −0.139 to −0.036 | 0 |

Differences of a few draws can arise by chance. A zero count cannot
establish zero risk. In this example the assumed background variation
changes the allocation SD far more than either stratification scheme.

```sh
python -m pip install -e '.[forecast]'
hwm cohort --arms 3 --seed 1245 --n 500 --weeks 24 --sd 0.6 --draw 1
hwm cohort --arms 3 --scheme renal-glucose --draw 400 --json
hwm cohort --arms 2 --mg 25 --min-age 65 --max-age 79 --female-share 1 --n 200
```

The CLI reads no patient store. The browser rebuilds downloads from
the synthetic design only. Slots 16 and 17 of the simulator supply a
Box–Muller pair. Slot 19 at offsets 8,192 × (draw − 1) supplies the
within-block order. The cap of 5,000 prevents overlap between draws.
[Tests](../../tests/test_trial_parallel.py) enumerate small designs and
check the variance formula, the scale anchor, and balance.
[Cross-engine tests](../../tests/test_cohort_browser.py) compare actual
estimates, counts, and weighted file reconstruction with Python.
