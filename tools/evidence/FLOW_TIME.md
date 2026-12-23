# How long did flow last on average?

[Read the six-page Korean and English draft](https://yj-yu.github.io/human-worldmodel/research/flow.html) · [Rebuild it from both results](flow_paper.py)

[Study plan at 09317f3](FLOW_TIME_PLAN.md) · [Cohort comparison](FLOW.md) · [Rational verification](flow_time.py) · [Results](flow_time_results.json) · [Tests](../../tests/test_flow_time.py)

## The result

Suppose a table describes 1,000 paired measurements. The mean volume divided by the mean flow rate gives **44.54 seconds**. This would give more weight to faster flows. Giving each recording the same weight must instead give a mean between **45.54 and 53.80 seconds**, under the literal assumptions below. Two constructed samples demonstrate that almost this entire difference can persist even when we know both means, both SDs, the correlation and all four endpoints exactly.

This is a post hoc result about a table. It gives no individual prediction, population interval or normal range. Publication rounding, instrument conventions and selection matter. It is inappropriate to use either endpoint as a person's duration.

## Data and definitions

[Thakur et al., 2016](https://doi.org/10.4103/0970-1591.191253), p. 294, Table 1 and Results. We used the [versioned full text](https://pmc-oa-opendata.s3.amazonaws.com/PMC5054660.1/PMC5054660.1.pdf) checked in the [first audit](FLOW.md#published-inputs). The reported study involved males aged 15–40. Use only V (voided volume, mL) and Q (average flow rate, mL/s) with Pearson correlation 0.18.

| Quantity | Mean | SD | Minimum | Maximum |
|---|---:|---:|---:|---:|
| V | 420.93 | 97.89 | 150 | 1182 |
| Q | 9.45 | 2.55 | 3 | 18 |

The International Continence Society distinguishes [average flow rate](https://www.ics.org/glossary/investigation/averageurineflowrateaufrmlsqave), [flow time](https://www.ics.org/glossary/investigation/flowtimeftunits) and [voiding time](https://www.ics.org/glossary/investigation/voidingtimevtunits) in its Investigation glossary (terms 1428, 1500 and 1715). Our target is the arithmetic mean of V/Q. Interpret this as average time with measurable flow **only if** the two measurements are paired, Q uses that definition, and the same cases contributed to all summaries. Total time may include interruptions. Device filters and rounding of individual measurements are unobserved. No time series were recovered.

All expectations here are averages over the sample. Write k = 999/1000 for SDs using N−1, or k = 1 for population SDs. We consider both. If means and SDs or the correlation are rounded, each can vary by 0.005. Enlarge the volume range to [149.5,1182.5] and flow range to [2.5,18.5]. Treat these widened limits as support bounds and allow all such summary changes independently. These enclosures may include impossible combinations. We have not allowed transcription or measurement errors outside these rounding boxes.

## A check by hand

Put T = V/Q. Then E[V]/E[Q] = E[QT]/E[Q]. The signed difference between the ordinary mean T and this flow-weighted mean is −Cov(Q,T)/E[Q]. The unknown covariance is one reason why an ordinary average cannot simply be read from two means.

For m = E[Q], division gives the exact identity

    E[V/Q] − E[V]/m = { E[(V/Q)(Q−m)²] − Cov(V,Q) } / m².

Replace V/Q in the first term by Vmin/Qmax. With population variance k sQ² and covariance k r sV sQ this gives a lower bound of 0.1035 s at the printed sample SDs. In the wide case use 149.5/18.5, sQ ≥ 2.545, r ≤ .185, sV ≤ 97.895 and sQ ≤ 2.555 in the subtracted covariance. The numerator remains positive. Taking m ≤ 9.455 gives more than 0.0678 s. This simple check alone fixes the sign. The remainder is nonnegative, yet the sign would not be assured for arbitrary summary tables.

## Bounding the full rectangle

Seek a quadratic P below V/Q and another above it. This is a generalized moment problem, following the principle of [Bertsimas and Popescu, 2005](https://doi.org/10.1137/S1052623401399903). Here the target is a quotient. No general sharpness theorem or optimizer tolerance is needed. Set X = (V−420.93)/97.89 and Y = (Q−9.45)/2.55. Use

    P = a + b X + c Y + d X² + e XY + f Y².

At the literal means and SDs E[P] = a + k(d + .18 e + f). With publication rounding, bound the expectations of X and Y using their mean boxes. Add the squared mean term to the variance for each second moment and the product of means to the covariance. Interval arithmetic allows repeated quantities to vary independently. [The coefficient vectors](flow_time.py) use the same X,Y origins and scales in both analyses. All computations supporting an inequality use exact fractions. The JSON lists bounds rounded outward.

For the lower polynomial take sign +1 and for the upper take −1. Multiply the signed difference by Q > 0. For every fixed Q the residual is

    sign × (V − Q P) = A(Q) X² + B(Q) X + C(Q), with A > 0.

For an entire Q interval, prove one of three conditions.

1. 4AC−B² ≥ 0, sufficient for all X.
2. The derivative in X at the left endpoint is nonnegative and the left value is nonnegative.
3. The derivative at the right endpoint is nonpositive and the right value is nonnegative.

Each condition uses only univariate polynomials of degree at most four. Convert to the Bernstein basis on the closed interval. Its basis functions are nonnegative and sum to one. Nonnegative coefficients certify the sign. Otherwise bisect exactly, passing both halves to the same check. Failure to certify is an error. This covers the continuum between all proposed support points. The lower and upper certificates respectively used 27 and 14 terminal intervals.

| SD convention | Inputs | Ratio of means, s | Quadratic outer bounds, s | Also requiring the four extrema, s |
|---|---|---:|---:|---:|
| N−1 | Literal | 44.543 | 45.51355–53.79990 | 45.54265–53.79650 |
| N | Literal | 44.543 | 45.51464–53.80838 | 45.54374–53.80498 |
| N−1 | Rounded | 44.51877–44.56697 | 45.41667–55.91116 | — |
| N | Rounded | 44.51877–44.56697 | 45.41768–55.92162 | — |

The difference from the ratio is at least 0.8497 s even in the wider analysis with sample SDs. No confidence level attaches to this deterministic statement.

## How much ambiguity remains?

**Arbitrary weights.** For each bound, the verifier reads six pairs (V,Q) and solves six linear equations for the probability weights by rational elimination. It checks positivity, normalization, support and all five moments. At the literal means and sample SDs each feasible distribution approaches the corresponding bound to within 0.0000002 s. This claim uses only the rectangular support, without requiring the extrema to occur or probabilities to be multiples of 1/1000.

**Equal weights and attained endpoints.** Both extrema of each variable must now occur. For the lower envelope the pointwise gap V/Q−P is at least 21.062 s where V = 1182 and 8.038 s where Q = 3. At their intersection the gap exceeds the sum. Thus at least 29.100/1000 s can be added to the lower bound. For the upper envelope P−V/Q is at least 2.780 s at V = 150 and 0.620 s at V = 1182. These two rows are distinct. Subtract 3.400/1000 s from the upper bound. Each fixed-V claim uses another univariate certificate. At Q = 3 the lower gap is increasing in X.

Two examples have five distinct pairs each, repeated according to the following counts. Coordinates below are approximate. The [seeds and correction coordinates](flow_time.py) are given at higher precision. They are artificial mathematical examples with no clinical provenance. We impose no constraints on age, peak rate or subgroup summaries.

| Count | Example A, (mL, mL/s) | Count | Example B, (mL, mL/s) |
|---:|---:|---:|---:|
| 96 | 150, 5.37230 | 116 | 482.49031, 3 |
| 66 | 321.78480, 18 | 16 | 1130.86881, 18 |
| 836 | 459.27293, 9.25186 | 866 | 399.00141, 10.14863 |
| 1 | 158.03741, 3 | 1 | 150, 7.28585 |
| 1 | 1182, 8.70348 | 1 | 1182, 18 |

We also certify existence for **exact** moments. For each example vary five non-extreme standardized coordinates by h, leaving the counts and endpoints fixed. The five moment discrepancies for X, Y, X², XY, Y² take the form r + Jh + R(h). In the closed maximum-norm ball of radius ε = 10⁻⁹, each entry of R is bounded by ε² and has Lipschitz constant at most 2ε. This follows from products of two corrections averaged with positive weights summing to one.

The verifier computes a = ‖J⁻¹‖∞ and b = ‖J⁻¹r‖∞. Both examples have a < 700 and b < 10⁻¹², hence b + aε² < ε and 2aε < 1. The map h ↦ −J⁻¹(r + R(h)) maps the ball into itself and contracts. Its fixed point solves the equations exactly. The ball preserves the support and endpoints. For V/Q the error from the displayed code seed is bounded by ε(97.89/3 + 1182 × 2.55/3²) seconds.

The example means lie within **45.548773–45.548775 s** and **53.795235–53.795237 s**. Their difference exceeds 8.246 s. The lower example is within 0.0062 s of the enhanced lower bound. The upper is within 0.0013 s of the enhanced upper bound. Exact optimality for equal weights is unresolved. Numerical precision here describes the proof alone.

## Reproduction

From the repository root, with Python 3.11 or later, the first two commands require only the standard library. Tests also use NumPy and pytest. The optional search uses SciPy.

```sh
python tools/evidence/flow_moments.py --check
python tools/evidence/flow_time.py --check
python -m pytest -q tests/test_flow_moments.py tests/test_flow_time.py
python tools/evidence/flow_time_search.py
```

The optional search uses a 91 × 137 grid, then adds candidate violations by minimizing over X and searching along Q. The verifier checks every proposed polynomial independently. Last digits and support points can depend on the LP basis. The equal-weight candidates were sought separately by varying counts around the high-mass regions of the relaxed solutions and solving for coordinates subject to the five moment constraints. All reported bounds and examples are reproducible directly from the released certificates.

## Implication for the apartment

Neither 44.54 s nor either constructed mean should set a person's visit duration. Use a chosen rate for an illustrative trace and keep the sample volume and glucose mass the same when changing that rate. Even a single reported volume of 1182 mL and a group maximum average rate of 18 mL/s imply at least one quotient over 65 seconds. That observation can exceed an entire game minute. The [visit](../atlas/HOME.md#a-seated-bathroom-visit) labels time compression and the [separate replay](../atlas/HOME.md#replay-the-withdrawal-in-seconds) retains the full illustrative time axis. We cannot infer a particular flow profile, pauses or glucose from these summaries.
