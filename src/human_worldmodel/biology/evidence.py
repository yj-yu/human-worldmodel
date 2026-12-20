"""Curated peer-reviewed medical literature & clinical guideline evidence registry.

These references give source context for the models. A citation does not
validate the simulator, its simplifications, or any individual prediction.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class MedicalReference:
    """Structured primary-source clinical/biophysical literature citation."""

    ref_id: str
    title: str
    authors: str
    journal: str
    year: int
    identifier: str  # DOI or PMID
    domain: str
    key_parameters: str
    url: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "ref_id": self.ref_id,
            "title": self.title,
            "authors": self.authors,
            "journal": self.journal,
            "year": self.year,
            "identifier": self.identifier,
            "domain": self.domain,
            "key_parameters": self.key_parameters,
            "url": self.url,
        }


MEDICAL_EVIDENCE_REGISTRY: dict[str, MedicalReference] = {
    "lopez_otin_2023_hallmarks": MedicalReference(
        ref_id="lopez_otin_2023_hallmarks",
        title="Hallmarks of aging: An expanding universe",
        authors="López-Otín C, Blasco MA, Partridge L, Serrano M, Kroemer G",
        journal="Cell 186(2):243-278",
        year=2023,
        identifier="PMID:36599349",
        domain="cellular_aging",
        key_parameters=(
            "12 Hallmarks of Aging across Primary (genomic instability, telomere attrition, "
            "epigenetic alterations, loss of proteostasis), Antagonistic (deregulated nutrient "
            "sensing, mitochondrial dysfunction, cellular senescence), and Integrative "
            "(disabled macroautophagy, stem cell exhaustion, altered intercellular communication, "
            "chronic inflammation, dysbiosis) tiers."
        ),
        url="https://pubmed.ncbi.nlm.nih.gov/36599349/",
    ),
    "inker_2021_ckd_epi": MedicalReference(
        ref_id="inker_2021_ckd_epi",
        title="New Creatinine- and Cystatin C-Based Equations to Estimate GFR without Race",
        authors="Inker LA, Eneanya ND, Coresh J, et al.",
        journal="N Engl J Med 385(19):1737-1749",
        year=2021,
        identifier="doi:10.1056/NEJMoa2102953",
        domain="renal_urinary",
        key_parameters=(
            "Race-free CKD-EPI 2021 eGFRcr (142 * min(Scr/k,1)^a * max(Scr/k,1)^-1.200 * 0.9938^age "
            "* 1.012[F]) and combined eGFRcr-cys (135 * min(Scr/k,1)^a * max(Scr/k,1)^-0.544 * "
            "min(Scys/0.8,1)^-0.323 * max(Scys/0.8,1)^-0.778 * 0.9961^age * 0.963[F])."
        ),
        url="https://pmc.ncbi.nlm.nih.gov/articles/PMC8822996/",
    ),
    "ndumele_2023_ckm": MedicalReference(
        ref_id="ndumele_2023_ckm",
        title="Cardiovascular-Kidney-Metabolic Health: A Presidential Advisory From the American Heart Association",
        authors="Ndumele CE, Rangaswami J, Chow SL, et al.",
        journal="Circulation 148(20):1606-1635",
        year=2023,
        identifier="doi:10.1161/CIR.0000000000001184",
        domain="cardiovascular_kidney_metabolic",
        key_parameters="CKM staging framework (0-4). The local stage rules are a research adaptation.",
        url="https://pubmed.ncbi.nlm.nih.gov/37807924/",
    ),
    "khan_2024_prevent_ckm": MedicalReference(
        ref_id="khan_2024_prevent_ckm",
        title="Development and Validation of the American Heart Association's PREVENT Equations",
        authors="Khan SS, Matsushita K, Sang Y, et al.",
        journal="Circulation 149(6):430-449",
        year=2024,
        identifier="doi:10.1161/CIRCULATIONAHA.123.067626",
        domain="cardiovascular_kidney_metabolic",
        key_parameters=(
            "Background on prediction of 10-/30-year "
            "total CVD, ASCVD, and heart failure risk incorporating eGFR, HbA1c, BMI, and lipids."
        ),
        url="https://pmc.ncbi.nlm.nih.gov/articles/PMC10910659/",
    ),
    "easl_2024_masld": MedicalReference(
        ref_id="easl_2024_masld",
        title="EASL-EASD-EASO Clinical Practice Guidelines on the Management of MASLD",
        authors="European Association for the Study of the Liver (EASL), EASD, EASO",
        journal="J Hepatol 81(3):492-542",
        year=2024,
        identifier="PMID:38851997",
        domain="digestive_hepatic",
        key_parameters=(
            "MASLD nomenclature replacing NAFLD; MRI-PDFF steatosis grades (S0 <5%, S1 5-11%, "
            "S2 11-18%, S3 >=18%) and FIB-4 non-invasive fibrosis screening (<1.3 low, 1.3-2.67 "
            "indeterminate, >2.67 high; low threshold 2.0 for age >65)."
        ),
        url="https://pubmed.ncbi.nlm.nih.gov/38851997/",
    ),
    "awgs_2019_sarcopenia": MedicalReference(
        ref_id="awgs_2019_sarcopenia",
        title="Asian Working Group for Sarcopenia: 2019 Consensus Update on Sarcopenia Diagnosis and Treatment",
        authors="Chen LK, Woo J, Assantachai P, et al.",
        journal="J Am Med Dir Assoc 21(3):300-307",
        year=2020,
        identifier="PMID:32033882",
        domain="musculoskeletal",
        key_parameters=(
            "Asian/Korean sarcopenia cutoffs: handgrip <28.0 kg (M) / <18.0 kg (F); "
            "DXA ASMI <7.0 (M) / <5.4 (F) kg/m^2; BIA ASMI <7.0 (M) / <5.7 (F) kg/m^2; "
            "6m gait speed <1.0 m/s."
        ),
        url="https://pubmed.ncbi.nlm.nih.gov/32033882/",
    ),
    "ksso_2022_obesity": MedicalReference(
        ref_id="ksso_2022_obesity",
        title="Diagnosis of Obesity: 2022 Update of Clinical Practice Guidelines for Obesity by the Korean Society for the Study of Obesity",
        authors="Haam JH, Kim BT, Kim EM, et al.",
        journal="J Obes Metab Syndr 32(2):121-129",
        year=2023,
        identifier="doi:10.7570/jomes23031",
        domain="endocrine_metabolic",
        key_parameters=(
            "Korean clinical obesity cutoffs: BMI 23.0-24.9 pre-obesity, 25.0-29.9 Class I, "
            "30.0-34.9 Class II, >=35.0 Class III; abdominal obesity WC >=90 cm (M) / >=85 cm (F)."
        ),
        url="https://pmc.ncbi.nlm.nih.gov/articles/PMC10327686/",
    ),
    "grzegorzewski_2021_caffeine": MedicalReference(
        ref_id="grzegorzewski_2021_caffeine",
        title=(
            "Pharmacokinetics of Caffeine: A Systematic Analysis of Reported Data for "
            "Application in Metabolic Phenotyping and Liver Function Testing"
        ),
        authors="Grzegorzewski J, Bartsch F, Köller A, König M",
        journal="Front Pharmacol 12:752826",
        year=2021,
        identifier="doi:10.3389/fphar.2021.752826",
        domain="pharmacokinetics",
        key_parameters=(
            "Evidence on caffeine clearance and variability. The studio uses reference "
            "parameters for a simplified Bateman model, without individual estimation."
        ),
        url="https://pmc.ncbi.nlm.nih.gov/articles/PMC8914174/",
    ),
    "cpic_2022_statins": MedicalReference(
        ref_id="cpic_2022_statins",
        title="CPIC Guideline for SLCO1B1, ABCG2, and CYP2C9 Genotypes and Statin-Associated Musculoskeletal Symptoms",
        authors="Cooper-DeHoff RM, Niemi M, Ramsey LB, et al.",
        journal="Clin Pharmacol Ther 111(5):1007-1021",
        year=2022,
        identifier="PMID:35152405",
        domain="pharmacogenomics",
        key_parameters=(
            "CPIC Level A evidence for SLCO1B1 (OATP1B1) transporter function modulating atorvastatin, "
            "simvastatin, and rosuvastatin systemic exposure and SAMS risk, plus ABCG2 for rosuvastatin."
        ),
        url="https://pubmed.ncbi.nlm.nih.gov/35152405/",
    ),
    "morris_scheer_2015_circadian": MedicalReference(
        ref_id="morris_scheer_2015_circadian",
        title="Endogenous circadian system and circadian misalignment impact glucose tolerance via separate mechanisms in humans",
        authors="Morris CJ, Yang JN, Garcia JI, Myers S, Bozzi I, Wang W, Buxton OM, Shea SA, Scheer FAJL",
        journal="Proc Natl Acad Sci USA 112(17):E2225-E2234",
        year=2015,
        identifier="doi:10.1073/pnas.1418955112",
        domain="circadian_metabolism",
        key_parameters=(
            "Evening biological phase lowers early-phase insulin secretion and glucose tolerance; "
            "circadian misalignment raises 2h postprandial glucose AUC by ~6% despite ~14% higher "
            "late-phase insulin (reduced peripheral skeletal-muscle insulin sensitivity)."
        ),
        url="https://www.pnas.org/doi/10.1073/pnas.1418955112",
    ),
    "severinsen_pedersen_2020_myokines": MedicalReference(
        ref_id="severinsen_pedersen_2020_myokines",
        title="Muscle-Organ Crosstalk: The Emerging Roles of Myokines",
        authors="Severinsen MCK, Pedersen BK",
        journal="Endocr Rev 41(4):594-609",
        year=2020,
        identifier="PMC7288608",
        domain="organ_crosstalk",
        key_parameters=(
            "Exercise-induced skeletal muscle myokines: transient IL-6 anti-inflammatory pulse "
            "(suppressing TNF-alpha and stimulating IL-10), irisin/cathepsin B crossing BBB to "
            "upregulate hippocampal BDNF, and muscle-bone-liver-pancreas endocrine signaling."
        ),
        url="https://pmc.ncbi.nlm.nih.gov/articles/PMC7288608/",
    ),
    "wallace_2004_homa": MedicalReference(
        ref_id="wallace_2004_homa",
        title="Use and Abuse of HOMA Modeling",
        authors="Wallace TM, Levy JC, Matthews DR",
        journal="Diabetes Care 27(6):1487-1495",
        year=2004,
        identifier="doi:10.2337/diacare.27.6.1487",
        domain="endocrine_metabolic",
        key_parameters=(
            "Fasting glucose-insulin homeostatic assessment: HOMA-IR = (glucose_mg_dL * insulin_uU_mL) / 405; "
            "HOMA-%B = (360 * insulin_uU_mL) / (glucose_mg_dL - 63); euglycemic clamp correlation r=0.88."
        ),
        url="https://diabetesjournals.org/care/article/27/6/1487/22836/Use-and-Abuse-of-HOMA-Modeling",
    ),
    "belsky_2022_dunedinpace": MedicalReference(
        ref_id="belsky_2022_dunedinpace",
        title="DunedinPACE, a DNA methylation biomarker of the pace of aging",
        authors="Belsky DW, Caspi A, Corcoran DL, et al.",
        journal="eLife 11:e73420",
        year=2022,
        identifier="doi:10.7554/eLife.73420",
        domain="cellular_aging",
        key_parameters=(
            "Epigenetic Pace of Aging calibrated around 1.0 biological year per chronological year "
            "(typical adult range ~0.65x to 1.45x) predicting multi-organ functional decline."
        ),
        url="https://pubmed.ncbi.nlm.nih.gov/35029144/",
    ),
    "levine_2018_phenoage": MedicalReference(
        ref_id="levine_2018_phenoage",
        title="An epigenetic biomarker of aging for lifespan and healthspan (Clinical PhenoAge)",
        authors="Levine ME, Lu AT, Quach A, et al.",
        journal="Aging (Albany NY) 10(4):573-591",
        year=2018,
        identifier="doi:10.18632/aging.101414",
        domain="cellular_aging",
        key_parameters=(
            "Clinical Phenotypic Age with bounded inputs (albumin, creatinine, "
            "glucose, ln(CRP), lymphocyte%, MCV, RDW, ALP, WBC and age). ALP uses "
            "0.00188 from the Liu correction. The years conversion follows Levine Supplement 1."
        ),
        url="https://pubmed.ncbi.nlm.nih.gov/29676998/",
    ),
    "guyton_cardiorenal_2024": MedicalReference(
        ref_id="guyton_cardiorenal_2024",
        title="Primary Role of the Kidney in Pathogenesis of Hypertension",
        authors="Kim GH",
        journal="Life (Basel) 14(1):119",
        year=2024,
        identifier="doi:10.3390/life14010119",
        domain="cardiorenal_hemodynamics",
        key_parameters=(
            "Review of renal mechanisms of hypertension and pressure natriuresis. "
            "The cardiorenal model coefficients are exploratory."
        ),
        url="https://pmc.ncbi.nlm.nih.gov/articles/PMC10817438/",
    ),
    "gibbs_candes_2021_aci": MedicalReference(
        ref_id="gibbs_candes_2021_aci",
        title="Adaptive Conformal Inference Under Distribution Shift",
        authors="Gibbs I, Candès EJ",
        journal="Adv Neural Inf Process Syst (NeurIPS) 34",
        year=2021,
        identifier="arXiv:2106.00170",
        domain="uncertainty_quantification",
        key_parameters=(
            "Distribution-free finite-sample conformal prediction intervals with online adaptive "
            "alpha updates maintaining empirical coverage under longitudinal physiological drift."
        ),
        url="https://arxiv.org/abs/2106.00170",
    ),
    "dalla_man_2007_glucose": MedicalReference(
        ref_id="dalla_man_2007_glucose",
        title="Meal Simulation Model of the Glucose-Insulin System",
        authors="Dalla Man C, Rizza RA, Cobelli C",
        journal="IEEE Trans Biomed Eng 54(10):1740-1749",
        year=2007,
        identifier="doi:10.1109/TBME.2007.893506",
        domain="continuous_physiology_ode",
        key_parameters=(
            "Source for meal absorption and glucose-insulin dynamics. This project uses a reduced "
            "model with additional exercise, circadian and meal assumptions."
        ),
        url="https://pubmed.ncbi.nlm.nih.gov/17926672/",
    ),
    "stergiopulos_1999_windkessel": MedicalReference(
        ref_id="stergiopulos_1999_windkessel",
        title="Total arterial inertance as the fourth element of the Windkessel model",
        authors="Stergiopulos N, Westerhof BE, Westerhof N",
        journal="Am J Physiol Heart Circ Physiol 276(1):H81-H88",
        year=1999,
        identifier="PMID:9887020",
        domain="cardiovascular_hemodynamics",
        key_parameters=(
            "Source for Windkessel arterial models. The project couples a three-element variant "
            "to a separate ventricular elastance model."
        ),
        url="https://pubmed.ncbi.nlm.nih.gov/9887020/",
    ),
    "saltelli_2010_sobol": MedicalReference(
        ref_id="saltelli_2010_sobol",
        title="Variance based sensitivity analysis of model output: Design and estimator for the total sensitivity index",
        authors="Saltelli A, Annoni P, Azzini I, Campolongo F, Ratto M, Tarantola S",
        journal="Comput Phys Commun 181(2):259-270",
        year=2010,
        identifier="doi:10.1016/j.cpc.2009.09.018",
        domain="sensitivity_identifiability",
        key_parameters=(
            "Quasi-Monte Carlo Saltelli/Jansen estimators for First-Order (S_i) and Total-Effect (S_Ti) "
            "variance decomposition across nonlinear biophysical ODE parameter spaces."
        ),
        url="https://www.andreasaltelli.eu/file/repository/PUBLISHED_PAPER.pdf",
    ),
    "asme_vv40_2018": MedicalReference(
        ref_id="asme_vv40_2018",
        title="Assessing Credibility of Computational Modeling through Verification and Validation: Application to Medical Devices",
        authors="American Society of Mechanical Engineers (ASME V&V 40 Subcommittee)",
        journal="ASME V&V 40-2018 Standard",
        year=2018,
        identifier="ASME V&V 40-2018",
        domain="vvuq_credibility",
        key_parameters=(
            "Risk-informed credibility protocol separating Code Verification (RK45 order & conservation), "
            "Calculation Verification, Validation against domain comparators, and UQ calibration."
        ),
        url=(
            "https://www.asme.org/codes-standards/find-codes-standards/assessing-credibility-of-"
            "computational-modeling-through-verification-and-validation-application-to-medical-devices"
        ),
    ),
    "gneiting_raftery_2007_crps": MedicalReference(
        ref_id="gneiting_raftery_2007_crps",
        title="Strictly Proper Scoring Rules, Prediction, and Estimation",
        authors="Gneiting T, Raftery AE",
        journal="J Am Stat Assoc 102(477):359-378",
        year=2007,
        identifier="doi:10.1198/016214506000001437",
        domain="uncertainty_quantification",
        key_parameters=(
            "Closed-form Continuous Ranked Probability Score (CRPS) and Winkler interval score "
            "for proper probabilistic forecast evaluation."
        ),
        url="https://doi.org/10.1198/016214506000001437",
    ),
}


def list_medical_references(domain: str | None = None) -> list[MedicalReference]:
    """Return all curated medical references, optionally filtered by domain substring."""
    refs = list(MEDICAL_EVIDENCE_REGISTRY.values())
    if domain:
        needle = domain.strip().lower()
        refs = [r for r in refs if needle in r.domain.lower() or needle in r.ref_id.lower()]
    return refs
