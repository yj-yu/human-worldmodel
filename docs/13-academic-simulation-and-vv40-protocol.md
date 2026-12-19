# 13. Academic High-Precision Simulation Core & ASME V&V 40 Credibility Protocol

> **Research & Publication Scope**: This document specifies the continuous-time numerical ODE core (`src/human_worldmodel/simulation/`), global sensitivity & identifiability engines, Bayesian D-Optimal Experimental Design (OED) for non-ionizing SNUH clinical assays, and formal **ASME V&V 40-2018** credibility benchmarks designed for peer-reviewed computational medicine publications (*npj Digital Medicine*, *PLOS Computational Biology*, *IEEE TBME*).

## 1. Adaptive 5th-Order Dormand-Prince RK45 Integrator (`simulation/integrator.py`)
- Implements the 7-stage embedded **Dormand-Prince 5(4)** Runge-Kutta method with cubic Hermite dense output ($C^1$ continuous interpolation) and step-rejection stiffness monitoring.
- **ASME V&V 40 Code Verification** (`verify_rk45_code_convergence()`):
  - Verifies empirical order of accuracy $p \ge 4.5$ via step-refinement on a coupled harmonic oscillator.
  - Verifies mass conservation ($< 10^{-10}$ drift) and analytical error ($< 10^{-7}$) on a closed 2-compartment exchange system.

## 2. Continuous-Time Multiscale Mechanistic ODE Systems (`simulation/physiology_ode.py`)

| Model Class | Timescale | State Dimension | Primary Literature | Key Clinical Outputs |
| :--- | :---: | :---: | :--- | :--- |
| `DallaManGlucoseInsulinODE` | Minutes (24h, 5-min CGM) | 6 (`Q_sto1, Q_sto2, Q_gut, G, X, I`) | Dalla Man et al., *IEEE TBME* 2007; Scheer *PNAS* 2015 | TIR (70–180), TITR (70–140), MAGE, CV%, GMI%, peak/nadir |
| `WindkesselCardiacPVODE` | Milliseconds (beat-to-beat) | 2 (`V_lv, P_wk`) + Double-Hill $E(t)$ | Suga-Sagawa; Stergiopulos *AJP* 1999 | LV Pressure-Volume Loop, EDV, ESV, SV, LVEF%, CO, Stroke Work, $E_a / E_{es}$ coupling |
| `ImmuneMicrobiomeODE` | Hours (7-day continuous) | 6 (`SCFA, Barrier, LPS, MyoIL6, TNFa, IL10`) | Severinsen & Pedersen, *Endocr Rev* 2020 | Exercise anti-inflammatory IL-6→IL-10 pulse vs. chronic LPS→TNF-α bifurcation |

## 3. Global Sensitivity, Practical Identifiability & Bayesian D-Optimal SNUH Assay Design (`simulation/sensitivity.py`)
1. **Saltelli-Sobol Variance Decomposition (`sobol_sensitivity_analysis`)**: Uses low-discrepancy Halton quasi-Monte Carlo sequences (`A`, `B`, `A_B^(i)`) to compute exact First-Order ($S_i$), Total-Effect ($S_{Ti}$), and interaction ($S_{Ti} - S_i$) indices.
2. **Fisher Information Matrix (FIM) Identifiability (`fisher_identifiability_analysis`)**: Computes the dimensionless relative Jacobian $J_{ij} = (\partial y_i / \partial \ln \theta_j) / \sigma_i$, exact symmetric eigenvalues via pure-Python Jacobi rotations, condition number $\kappa(\text{FIM})$, and Cramér-Rao parameter uncertainty lower bounds (% CV).
3. **ALARA-Compliant D-Optimal Experimental Design (`optimal_experimental_design_snuh`)**: Ranks non-ionizing SNUH modalities (`14d CGM`, `3T Cardiac Cine MRI + BP`, `Fasting Blood Panel`, `Home BP Cuff`) by exact Shannon information gain $\frac{1}{2}\Delta \log\det(\text{FIM}_{\text{prior}} + \text{FIM}_{\text{assay}})$ in nats.

## 4. ASME V&V 40 Credibility & LaTeX Publication Export (`simulation/vv40_benchmark.py`)
Evaluates all three ASME V&V 40 pillars in a single deterministic command:
```bash
hwm bio ode --model cgm
hwm bio ode --model cardiac
hwm bio ode --model immune
hwm bio sensitivity --n-base 24
hwm bio vv40 --latex-out /tmp/hwm_vv40_table.tex
```
Reports strictly proper scoring rules (**CRPS**, **Winkler 90% Interval Score**, **MAE**, **RMSE**, **Empirical 90% Conformal Coverage**) and generates copy-pasteable LaTeX `booktabs` tables for manuscript submission.

See also [11-biological-world-model-blueprint.md](11-biological-world-model-blueprint.md) and [12-medical-evidence-and-literature-matrix.md](12-medical-evidence-and-literature-matrix.md).
