# What survives a change of uroflow cohort?

[Read the six-page Korean and English draft](https://yj-yu.github.io/human-worldmodel/research/flow.html) · [Rebuild it from both results](flow_paper.py)

[Specification at 8014206](FLOW_PROTOCOL.md) · [Reproduction](flow_moments.py) · [Numerical results](flow_results.json) · [Tests](../../tests/test_flow_moments.py) · [Flow-time bounds](FLOW_TIME.md) · [Middle 90% and shape](VOID_CURVE.md)

Two equations can share a volume coefficient and still give very different predictions. This exploratory audit asks what the **textual** equations would do if copied into a game. It makes no assessment of the plotted centiles, clinical performance of a nomogram, individual participants, software originally used or author intent.

## Published inputs

- [Javid et al., 2023](https://doi.org/10.7759/cureus.48283), [versioned PDF](https://pmc-oa-opendata.s3.amazonaws.com/PMC10696164.1/PMC10696164.1.pdf), pp. 2–4, especially Tables 2–3 and Results immediately below on p. 3. SHA-256 `f81c10e4b184f4e3e459fb4f2f8e1a7775140a5262cbf8b90494d77a50d9f1cf`. 500 adult men, observed ages 19–72. Comfortably full bladder, intermittent flows and volumes below 50 mL excluded with a request for repeat testing. The mean (SD) of age A was 37.70 (10.25) years and volume V was 226.88 (49.35) mL. Peak and average flow had correlation .442 and A,V correlation −.140. The Discussion gives peak 23.14 (6.07), unlike Table 2. We use Table 2 first.
- [Thakur et al., 2016](https://doi.org/10.4103/0970-1591.191253), [versioned PDF](https://pmc-oa-opendata.s3.amazonaws.com/PMC5054660.1/PMC5054660.1.pdf), p. 294, Table 1, Results and Box 1 checked directly on the typeset page. SHA-256 `378cedb29257f7c75bba3ab2d29c63c46f7150e66d34f3d1a37da705295e00ea`. 1,000 males aged 15–40. Requested a full bladder, test at normal sensation to urinate. Age 27.26 (6.71), volume 420.93 (97.89), range 150–1182 mL. Different setting and selection. No A,V correlation found.

Y is Qmax (peak) or Qavg (average) in mL/s. Every reported decimal place including trailing zeros is stored in the script. We found no linked erratum in the Europe PMC MED records or Crossref correction relation in our check. This limited search cannot rule out clarifications. Copies of figures, participant rows and PDF files are not distributed.

| Study | Y | Mean (SD) | r(A,Y) | r(V,Y) | Text at mean inputs | Mean error allowing rounding |
|---|---|---:|---:|---:|---:|---:|
| Javid | peak | 23.49 (9.87) | −.098 | .172 | 26.155 | +2.546 to +2.785 |
| Javid | average | 11.47 (3.55) | −.101 | .174 | 12.544 | +0.954 to +1.193 |
| Thakur | peak | 24.32 (3.50) | −.21 | .31 | 63.326 | +38.738 to +39.274 |
| Thakur | average | 9.45 (2.55) | −.013 | .18 | 12.312 | +2.803 to +2.921 |

## Which regression is compatible?

Assume identical complete observations, equal weights, raw units, an intercept, linear least squares and Pearson r. Mean error (prediction minus outcome) must then be zero. The four intervals above exclude zero even allowing half of the last printed unit on **each** mean and coefficient. Thakur's peak equation at the means exceeds even the reported maximum of 47. Solving the mean identity for its volume slope alone requires approximately .01020–.01047 against .103 printed. The average slope would have to be negative with the other terms held to their printed precision. Neither condition determines a correction. An intercept-free fit, other scaling, different subset, conditional prediction or different model would need separate information.

Javid's text lists `18.895 + .032 V` and `9.821 + .012 V` following a multiple regression. The one-predictor slope is r(V,Y) sY/sV. With two predictors the standardized age slope is `[r(A,Y) − r(A,V) r(V,Y)] / [1 − r(A,V)²]`. Exchange A,V to get the volume slope. Restore units by multiplying by sY/sX and recover the intercept at the means.

| Model | Y | Intercept | Age slope | Volume slope |
|---|---|---:|---:|---:|
| V | peak | 15.68533 | — | .034400 |
| V | average | 8.63021 | — | .012517 |
| A,V | peak | 18.90142 | −.072603 | .032289 |
| A,V | average | 9.82952 | −.027074 | .011729 |

One **hypothetical** joint set matches both reported intercepts and volume slopes to three decimals when age remains in both models. Keep all summary statistics except r(A,peak), r(V,peak), r(A,average), r(V,average). Set those to −.09797, .17210, −.10061, .17412 respectively. All four round back. Strict diagonal dominance holds throughout the rounding box (off-diagonal absolute row sums below .719), sufficient for positive definiteness. This establishes compatibility of moments, without asserting there is a unique age term or a real sample meeting every selection detail. Substituting the Discussion peak mean and SD instead gives a two-predictor volume slope below .0201 throughout its box.

For each conventional coefficient test, compute partial r and use the two-sided Student t distribution with 497 degrees of freedom. The age p values in the Results are .081 and .091 in peak, average order. Conservative numerical enclosures from Table 3 are [.08793, .09379] and [.07681, .08208]. These miss even the rounded reported values. A **post hoc** observation is that the hypothetical example gives .091 and .081 in the reverse order. This does not reconcile the volume tests. Their stated p < .0001 lies below both enclosures [.000297, .000334] and [.000257, .000289]. We did not test every bivariate p in Table 3. Alternate testing procedures or samples remain possible. No inference of transcription history follows.

## Prediction using only summaries

For a fixed intercept i and slopes b, let D = i + b′mean(X) − mean(Y). Use sample covariances S. Expanding each squared error about its mean gives

    RMSE² = D² + (N − 1)/N × (Syy + b′Sxx b − 2 b′Sxy).

Apply each rule from Javid unchanged to Thakur. For A,V take the intersection across Y of `r(A,Y) r(V,Y) ± sqrt[(1−r(A,Y)²)(1−r(V,Y)²)]`. This follows from each 3×3 correlation determinant being nonnegative. The shared interval is approximately [−.98593, .86444]. Squared error is affine in this missing correlation. Evaluate both ends. This outer bound does not exploit age or measurement ranges. The other models do not require this correlation.

| Outcome | Rule from Javid | Development RMSE | Transfer bias | Transfer RMSE | Transfer RMSE including rounding |
|---|---|---:|---:|---:|---:|
| Peak | Mean | 9.860 | −0.830 | 3.595 | 3.58–3.61 |
| Peak | Text | 10.073 | +8.045 | 8.942 | 8.71–9.17 |
| Peak | Refit V | 9.713 | +5.845 | 7.102 | 7.00–7.20 |
| Peak | Refit A,V | 9.685 | +6.194 | 7.113–7.502 | 6.95–7.66 |
| Average | Mean | 3.546 | +2.020 | 3.252 | 3.24–3.27 |
| Average | Text | 3.654 | +5.422 | 6.016 | 5.80–6.23 |
| Average | Refit V | 3.492 | +4.449 | 5.164 | 5.11–5.22 |
| Average | Refit A,V | 3.482 | +4.579 | 5.233–5.306 | 5.16–5.38 |

Intervals in the final column propagate input rounding, including rule inputs, conservatively allowing repeated quantities to vary independently. The middle columns round estimates to nearest. These are arithmetic ranges. They do not quantify sampling error. The development mean has smaller transfer RMSE for both outcomes than any of these three linear alternatives throughout those rounding enclosures. The mean volume differs by 194.05 mL. For average flow the V-only refit adds about 2.43 mL/s where the cohort mean actually falls by 2.02 mL/s. This explains much of the error without identifying why the populations differ. The constant also misses by 2.02 mL/s.

The analysis uses aggregate moments seen in advance. It does not establish out-of-sample performance beyond this pair, that volume is unimportant within a person, or that a clinical nomogram fails. The RMSE concerns rates. A ratio of group means does not identify mean duration. Timing, interruption, concentration and glucose mass need separate observations. Keep these four equations out of default physiology. An independent sample with matched filling instructions, actual traces and participant identifiers for splitting, plus source clarification, would be needed for a stronger study.

## Alternative summaries in the same paper

Sensitivity added under [09317f3](FLOW_TIME_PLAN.md). The Javid abstract (p. 1) gives age 37.77 (9.91), V 229.90 (59), peak 23.42 (6.64) and average 11.71 (3.77). Table 2, the abstract and the Discussion therefore differ. We cannot determine the source of those differences. We retain Table 2 for the main analysis. For an additional calculation only, pair the abstract moments with the correlations in Table 3. The reported V SD of 59 is allowed to vary by 0.5.

Using those inputs, the peak and average mean discrepancies for the text equations are +2.832 and +0.870 mL/s, with rounding intervals [+2.711,+2.953] and [+0.749,+0.991]. Reconstructed two-predictor V slopes are within [.01793,.01842] and [.01027,.01057]. Neither contains the corresponding printed slope even allowing its rounding. Compatibility of selected coefficients using Table 2 is sensitive to the source of the summaries.

| Outcome | Constant | Text | Refit V | Refit A,V |
|---|---:|---:|---:|---:|
| Peak, transfer RMSE with rounding | 3.60–3.62 | 8.71–9.17 | 4.29–4.56 | 4.27–4.86 |
| Average, transfer RMSE with rounding | 3.39–3.42 | 5.80–6.23 | 4.99–5.19 | 5.08–5.40 |

The constant still has the smallest transfer RMSE among the four fixed rules in this sensitivity. No new measurements enter this calculation. The [separate time analysis](FLOW_TIME.md) shows which limits on a group average of V/Q follow from the second study under explicit assumptions.

## Reproduce

```sh
python tools/evidence/flow_moments.py --check
python -m pytest tests/test_flow_moments.py
```

The calculator uses only the Python standard library. The tests additionally compare against direct least squares on generated test arrays and numerical quadrature of the partial-correlation density. No download is needed.
