# From whole-body sweating to a wet forehead

**집에서 보이는 이마의 땀은 가상 계산입니다.** 이마의 면적당 발한량을 전신 평균의 3.67배로 두면, 한 연구에서 관찰한 두 운동 강도의 평균(약 4.57배와 5.92배)을 모두 낮게 추정합니다. 이 비교만으로 개인의 땀이나 탈수 상태를 판단할 수 없습니다.

## Independent exercise comparison

The [dated plan](https://github.com/yj-yu/human-worldmodel/blob/0174121530477c96c9e377f27df1458d3381fb06/tools/evidence/FOREHEAD_PROTOCOL.md) specifies a test of the **ratio of local to whole-body area-normalised sweat rate**. We had seen the sampling durations in the methods, which indirectly inform us about sweat production. We then read the plotted ratios for the first time. All three hypotheses were fixed before that read.

- [Taylor & Machado-Moreira, 2013](https://doi.org/10.1186/2046-7648-2-4), [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/). We used the reference adult (1.807 m²), the approximately 1 L/h exercise reference in Tables 3–4 and the forehead rate 3.389 mg cm⁻² min⁻¹ in the discussion of Figures 7–8. The whole-body reference corresponds to 0.9223 mg cm⁻² min⁻¹. Dividing yields F. These are separate literature summaries. Dividing the head rate from Table 4 by the same reference yields H. U uses uniform secretion.
- [Baker, De Chavez, Ungaro, Sopeña, Nuccio, Reimel & Barnes, 2019](https://doi.org/10.1007/s00421-018-4048-z), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We digitised and transformed the two forehead bar heights in Figure 4, lower right. The target is the mean of regional to whole-body ratios in 11 recreational endurance athletes (7 men, 4 women), cycling at 45% and 65% of maximum oxygen uptake in approximately 30°C air. The whole-body denominator covers 90 minutes. The regional absorbent patch covers a shorter interval that varies with sweat flow. Occlusion can increase local flow. The authors report no significant main effect of intensity on this ratio.

| Estimate | Ratio | LOW error vs ≈4.57 | MOD error vs ≈5.92 | Mean absolute error |
|---|---:|---:|---:|---:|
| F · Forehead | 3.67 | −0.90 | −2.25 | 1.57 |
| U · Uniform | 1.00 | −3.57 | −4.92 | 4.25 |
| H · Head | 2.66 | −1.92 | −3.26 | 2.59 |

All entries are dimensionless. Signed errors are prediction minus observation. F minus U mean absolute error was −2.67. Both estimates fall below both observations, so this difference is exactly the fixed separation between the estimates with reversed sign. F met the directional rule, **underestimating both means**. The larger shortfall at MOD is descriptive. The two bars share a cohort. There is no estimate of individual accuracy or of the uncertainty in individual responses here. We did not refit F to the figure.

### Reproduce the readings

Use the [original image](https://pmc-oa-opendata.s3.amazonaws.com/PMC6373370.1/421_2018_4048_Fig4_HTML.jpg) from the public PMC archive outside the checkout. In zero-based columns 746, 747, 750 and 753, 754, 757, 758, read the upper border of each bar where the pixels are dark on both sides of its error-bar stem. In the 793 × 577 source, zero is at row 521, nine at row 334. The LOW and MOD bar tops are at rows 426 and 398. Transform each with `9 × (521 − row) / 187`. The script checks SHA-256 before opening a local image. Replaying the stored coordinates needs only Python. The optional image check also needs Pillow.

```sh
python tools/evidence/forehead.py
source_url=https://pmc-oa-opendata.s3.amazonaws.com/PMC6373370.1
curl --fail --location --output "$work/figure.jpg" "$source_url/421_2018_4048_Fig4_HTML.jpg"
python tools/evidence/forehead.py --figure "$work/figure.jpg"
python -m pytest -q tests/test_forehead.py
```

Independent shifts from −2 to +2 whole pixels on each endpoint (25 combinations) give LOW 4.48–4.67 and MOD 5.82–6.02. Allowing the same shifts on both axis anchors as an additional check (625 combinations) gives 4.38–4.76 and 5.73–6.11. Both comparisons retain their direction in every case. These ranges measure pixel sensitivity only.

## Apartment model

This model reads **extra sweat since entry** once from the solved body timeline. At entry the patch and shirt start dry. Skin water does not change whole-body water, skin temperature, renal output, or the room humidity. The film, local evaporation and runoff remain hypotheses even where the exercise allocation has directional support.

1. Use the shared Du Bois body area. The illustrative forehead patch occupies a fixed 0.25% of that area (about 46 cm² at 170 cm and 72 kg). Multiply the preceding minute's whole-body extra volume by this share and the selected ratio. Cycling, walking, running and lifting use the exercise ratios. Other minutes use the passive reference from the same review, 0.988 for the forehead and 0.489 for the head divided by `400000/(60 × 18070)`. Uniform stays at 1. The passive protocol used external heating. Applying it at rest or in recovery is an unvalidated extrapolation. The ratio switches with activity. The film and the body's secretion history persist.
2. The [shirt model](GARMENT.md) reserves at most `max(sum(area × gain))` of each minute's extra sweat, because its drive cannot exceed 1. Cap the forehead share to the residual available with **both** fabrics. Its current maximum of 0.92% fits within the 4.62% minimum residual. Subtract forehead input from the existing outside-shirt volume. This leaves the same skin state when changing shirts, with exact accounting for the rest. Runoff exits the forehead compartment. No transfer back to the collar is assumed.
3. Treat 1 mL as 1 g. A mean water depth of 1 µm corresponds to 1 g/m². Set exposed skin to 34°C and reuse the body vapour-pressure and convection functions without clothing resistance. The local fully wet potential is `16.5 × hc × max(0, p_sat(34) − RH × p_sat(room))` in W/m² with vapour pressures in kPa and RH as a fraction. Multiply by 60/2426 for g m⁻² min⁻¹. At zero gradient the film drains only above its cap. This does not model condensation.
4. [Jaiswal et al., 2024](https://doi.org/10.1016/j.isci.2024.110304), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), report cyclical droplets and coalescence on a heated forehead under a ventilated capsule. Illustrated results come from one participant. A mean 0.145 mm² per droplet corresponds to about 0.43 mm diameter. They found different evaporation regimes, with roughly three times higher mass transfer coefficient for droplets. We use these observations to motivate a continuous **assumed** law. Use the normalised water depth `x = depth/60` as a proxy for wet fraction. Evaporation is potential times `3x` through 0.05, then times `0.15 + 0.85(x − 0.05)/0.95` up to 1. The 5% knee and 60 µm cap are design choices. The paper describes a small observed wet fraction and cites thin films. Neither observation measures a runoff threshold or determines a residential transfer coefficient.
5. With one-minute constant forcing, integrate `d(depth)/dt = input/area − evaporation` analytically to each change of slope. Solve for the exact crossing time. At the cap only the positive residual spills. Independently test against 50,000 forward substeps per minute, partition invariance and conservation. History is indexed by solved run and bounded by the visible time. Switching the current fan setting cannot alter previously solved weather.

### Two recovery branches

The optional comparison starts at the cursor, with shared temperature, relative humidity and any specified workload at the bike. It assumes no travel time and commits neither branch to the diary. Only the local air speed during rest differs. The activity-based secretion rule has no direct air-speed term. The optional heat-balance rule changes both the body heat budget and local evaporation, with the existing secretion lag. The app flags capped work. Exported fluxes describe the preceding interval. The first row has no interval values. Volumes accumulated since entry include the common pre-forecast history.

For a synthetic default adult starting dry at 22°C, 50% relative humidity and 1 m/s, after 12 minutes at 100 W and three minutes of recovery, estimated retained volume is 135.2 µL at 1 m/s and 62.8 µL at 3 m/s. With the heat-balance rule those values are 78.1 and 39.9 µL. These are software examples. No household forehead measurement was used to validate them.

The next useful test would measure local patch flux, whole-body loss, exposed wet area, airflow and recovery in the same people across sessions. Keep visits from one person together across splits, compare fixed allocation against a learned residual under strict mass bounds, and evaluate timing and retained volume on held-out people. The two published means cannot train or validate such a model.
