# Medical Evidence & Peer-Reviewed Literature Matrix

> **Research use.** Sources identify evidence for specific relationships. Many coefficients and extensions are project assumptions. No publication listed here validates individual simulator outputs or establishes regulatory acceptance. See [intraday assumptions](14-world-state.md) and the [empirical checks](../tools/evidence/README.md).

## 1. Primary Literature & Guideline Registry (`biology/evidence.py`)

| Ref ID | Authors & Journal | Year | Identifier | Implemented Equations & Thresholds |
| :--- | :--- | :---: | :--- | :--- |
| `lopez_otin_2023_hallmarks` | López-Otín C et al., *Cell* 186(2):243–278 | 2023 | `PMID:36599349` | Full 12 Hallmarks of Aging across Primary, Antagonistic, and Integrative tiers (`hallmarks_aging.py`). |
| `belsky_2022_dunedinpace` | Belsky DW et al., *eLife* 11:e73420 | 2022 | `doi:10.7554/eLife.73420` | Biological Pace of Aging scale (`0.65x–1.45x` biological yr / chronological yr). |
| `inker_2021_ckd_epi` | Inker LA et al., *N Engl J Med* 385:1737–1749 | 2021 | `doi:10.1056/NEJMoa2102953` | Race-free CKD-EPI 2021 `eGFRcr` and combined `eGFRcr-cys` + KDIGO 2024 G1–G5 staging (`clinical_indices.py`). |
| `khan_2024_prevent_ckm` | Khan SS et al., *Circulation* 149:430–449 | 2024 | `doi:10.1161/CIRCULATIONAHA.123.067626` | PREVENT cardiovascular risk equations, background only. |
| `ndumele_2023_ckm` | Ndumele CE et al., *Circulation* 148:1606–1635 | 2023 | `doi:10.1161/CIR.0000000000001184` | Cardiovascular-kidney-metabolic staging framework. Local rules are a research adaptation. |
| `easl_2024_masld` | EASL–EASD–EASO Guidelines, *J Hepatol* 81:492–542 | 2024 | `PMID:38851997` | MASLD nomenclature, MRI-PDFF grading (`S0 <5%`, `S1 5–11%`, `S2 11–18%`, `S3 >=18%`), and `FIB-4` (`<1.3` low / `2.0` age >65, `1.3–2.67` indeterminate, `>2.67` high). |
| `awgs_2019_sarcopenia` | Chen LK et al., *JAMDA* 21(3):300–307 | 2020 | `PMID:32033882` | Asian/Korean sarcopenia cutoffs: grip `<28 kg` (M) / `<18 kg` (F); DXA ASMI `<7.0`/`<5.4` kg/m²; BIA ASMI `<7.0`/`<5.7` kg/m²; gait speed `<1.0 m/s`. |
| `ksso_2022_obesity` | Haam JH et al. (KSSO), *J Obes Metab Syndr* 32(2):121–129 | 2023 | `doi:10.7570/jomes23031` | Korean BMI (`>=23` pre-obesity, `>=25` Class I, `>=30` Class II, `>=35` Class III) and abdominal obesity waist cutoffs (`>=90 cm` M / `>=85 cm` F). |
| `grzegorzewski_2021_caffeine` | Grzegorzewski J et al., *Front Pharmacol* 12:752826 | 2021 | `doi:10.3389/fphar.2021.752826` | Caffeine kinetics and variability. |
| `cpic_2022_statins` | Cooper-DeHoff RM et al., *Clin Pharmacol Ther* 111(5):1007–1021 | 2022 | `PMID:35152405` | CPIC Level A `SLCO1B1` (OATP1B1) and `ABCG2` transporter modulation of atorvastatin and rosuvastatin systemic exposure & SAMS flags (`pkpd.py`). |
| `morris_scheer_2015_circadian` | Morris CJ, Scheer FAJL et al., *PNAS* 112(17):E2225–E2234 | 2015 | `doi:10.1073/pnas.1418955112` | Circadian misalignment glucose intolerance (+6% 2h glucose AUC, +14% late-phase insulin AUC, skeletal-muscle insulin resistance). |
| `severinsen_pedersen_2020_myokines` | Severinsen MCK & Pedersen BK, *Endocr Rev* 41(4):594–609 | 2020 | `PMC7288608` | Exercise myokines: acute muscle IL-6 anti-inflammatory pulse (IL-10 induction), irisin/cathepsin B → hippocampal BDNF, osteocalcin crosstalk. |
| `wallace_2004_homa` | Wallace TM, Levy JC, Matthews DR, *Diabetes Care* 27:1487–1495 | 2004 | `doi:10.2337/diacare.27.6.1487` | Fasting `HOMA-IR = (glucose_mg_dL * insulin_uU_mL) / 405` and `HOMA-%B` beta-cell homeostasis (`clinical_indices.py`). |
| `levine_2018_phenoage` | Levine ME, Lu AT, Quach A, et al., *Aging (Albany NY)* 10(4):573–591 | 2018 | `doi:10.18632/aging.101414` | Nine-biomarker clinical Phenotypic Age with input bounds. The ALP coefficient follows the Liu correction and the conversion to years follows Levine Supplement 1. [Audit and survey comparisons](../tools/evidence/PHENOAGE.md). |
| `guyton_cardiorenal_2024` | Kim GH, *Life (Basel)* 14(1):119 | 2024 | `doi:10.3390/life14010119` | Review of pressure natriuresis. The project supplies its own multi-day equations (`cardiorenal.py`). |
| `gibbs_candes_2021_aci` | Gibbs I, Candès EJ, *NeurIPS* 34 | 2021 | `arXiv:2106.00170` | Distribution-free Split & Online Adaptive Conformal Prediction (ACI) for Hybrid World Model uncertainty (`learning/conformal.py`). |

### Correction notices

See the [source audit](../tools/evidence/SOURCES.md) for the eight
correction records and review scope. The 2021 correction to Severinsen
and Pedersen concerns inhibition of appetite by IL-6. The model does
not implement that pathway. Three Circulation notices for the CKM
advisory and PREVENT could only be checked bibliographically. Their
correction text remains unverified. Local staging is a project adaptation.
The PREVENT equations are not implemented. See the separate
[clinical Phenotypic Age equation audit](../tools/evidence/PHENOAGE.md)
for the published coefficient variants and bounds.

## 2. Exact Implemented Clinical Equations

### Race-Free CKD-EPI 2021 Renal Filtration
- **Creatinine-only (`eGFRcr`)**:
  $$\text{eGFR}_{cr} = 142 \times \min\!\left(\frac{S_{cr}}{\kappa}, 1\right)^{\alpha} \times \max\!\left(\frac{S_{cr}}{\kappa}, 1\right)^{-1.200} \times 0.9938^{\text{age}} \times 1.012\;[\text{female}]$$
  with $\kappa = 0.7$ (female) or $0.9$ (male), $\alpha = -0.241$ (female) or $-0.302$ (male).
- **Combined Creatinine + Cystatin C (`eGFRcr-cys`, higher P30 accuracy)**:
  $$\text{eGFR}_{cr\text{-}cys} = 135 \times \min\!\left(\frac{S_{cr}}{\kappa}, 1\right)^{\alpha} \times \max\!\left(\frac{S_{cr}}{\kappa}, 1\right)^{-0.544} \times \min\!\left(\frac{S_{cys}}{0.8}, 1\right)^{-0.323} \times \max\!\left(\frac{S_{cys}}{0.8}, 1\right)^{-0.778} \times 0.9961^{\text{age}} \times 0.963\;[\text{female}]$$
  with $\alpha = -0.219$ (female) or $-0.144$ (male).

### EASL 2024 MASLD & FIB-4 Fibrosis Stratification
$$\text{FIB-4} = \frac{\text{Age (yr)} \times \text{AST (U/L)}}{\text{Platelets (}10^9\text{/L)} \times \sqrt{\text{ALT (U/L)}}}$$
- Low risk: `< 1.30` (`< 2.0` for age > 65); Indeterminate: `1.30–2.67` (recommends elastography/MRE); High risk: `> 2.67`.
- MRI-PDFF steatosis tiers: `S0 < 5%`, `S1 5–11%`, `S2 11–18%`, `S3 >= 18%`.

## 3. SNUH Longitudinal Data Priority Checklist (Next-Stage Calibration)
To transition the Biological World Model from `Abstract / Surrogate (L0)` to `Subject-Calibrated (L3–L4)` in collaboration with SNUH:
1. **Non-ionizing 3T Whole-Body MRI**: Liver MRI-PDFF + MRE stiffness (kPa), thigh/psoas muscle CSA & intramuscular fat fraction, L4–L5 intervertebral disc height, cardiac cine MRI (LVEF, LV mass), brain T1 + DTI tractography.
2. **Core Blood Panel (Longitudinal Q6M)**: Fasting glucose, fasting insulin/C-peptide, HbA1c, lipid panel + ApoB + Lp(a), AST/ALT/GGT/platelets, serum creatinine **+ Cystatin C** (enables `eGFRcr-cys`), hs-CRP, albumin/CBC/RDW/MCV/ALP (enables full Levine PhenoAge).
3. **PGx / Genomics (One-Time Local Zero-PHI VCF)**: `SLCO1B1`, `ABCG2`, `CYP1A2`, `CYP2C9`, `CYP2C19`, `CYP2D6`, `SLC22A1/2` star-allele diplotypes + polygenic risk priors.
4. **Functional & Circadian Telemetry**: CGM (14-day), HRV/sleep-staging wearable, handgrip dynamometer & 6m gait speed (AWGS 2019/2025).

See also [11-biological-world-model-blueprint.md](11-biological-world-model-blueprint.md) and [ADR-007-biological-world-model-core.md](adr/ADR-007-biological-world-model-core.md).
