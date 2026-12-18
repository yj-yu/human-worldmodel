"""Zero-PHI PGx & PRS VCF Genomics Engine (.vcf and .vcf.gz -> non-identifying priors).

NON-NEGOTIABLE PRIVACY CONTRACT:
- Never imports `logging` or prints raw VCF lines.
- Never stores, logs, or includes in exceptions any rsID, CHROM, POS, REF, ALT, QUAL,
  INFO, FORMAT, raw genotype string (e.g. `0/1`, `1|1`), or sample column ID.
- Emits ONLY curated non-diagnostic physiology trait priors, PGx metabolizer activity
  priors, and normalized polygenic score (PRS) z-scores.
"""

from __future__ import annotations

from datetime import datetime, timezone
import gzip
import math
from pathlib import Path
import re
from typing import Any, Sequence
import zlib

from human_worldmodel.plugins.base import NormalizedObservation

# Curated physiology trait priors:
# rsid -> (canonical_metric, dosage_0, dosage_1, dosage_2, legacy_8col_default, domain_tag)
CURATED_TRAIT_PRIORS: dict[str, tuple[str, float, float, float, float, str]] = {
    "rs1815739": ("genetic_mps_prior", 1.00, 1.08, 1.12, 1.08, "musculoskeletal_anabolic"),
    "rs7903146": ("genetic_insulin_prior", 1.00, 0.94, 0.88, 0.94, "glycemic_sensitivity"),
    "rs8192678": ("genetic_mps_prior", 1.00, 1.05, 1.09, 1.05, "mitochondrial_endurance"),
    "rs9939609": ("genetic_insulin_prior", 1.00, 0.96, 0.91, 0.96, "metabolic_adiposity"),
    "rs1800012": ("genetic_mps_prior", 1.00, 0.95, 0.90, 0.95, "connective_tissue_collagen"),
    "rs1800795": ("oxidative_stress_sensitivity", 1.00, 1.08, 1.16, 1.08, "inflammatory_response"),
}

# Curated PGx star-allele / metabolizer loci (internal lookup only — rsIDs never persisted!)
CURATED_PGX_LOCI: dict[str, dict[str, Any]] = {
    "CYP2C19": {
        "metric": "pgx_cyp2c19_activity_score",
        "unit": "score",
        "base": 2.0,
        "min": 0.0,
        "max": 3.0,
        "loci": {
            "rs4244285": -1.0,   # *2 loss-of-function
            "rs4986893": -1.0,   # *3 loss-of-function
            "rs12248560": 0.5,   # *17 increased-function
        },
    },
    "CYP2D6": {
        "metric": "pgx_cyp2d6_activity_score",
        "unit": "score",
        "base": 2.0,
        "min": 0.0,
        "max": 3.0,
        "loci": {
            "rs3892097": -1.0,   # *4 non-functional
            "rs1065852": -0.5,   # *10 decreased-function
            "rs16947": 0.0,      # *2 normal-function
        },
    },
    "SLCO1B1": {
        "metric": "pgx_slco1b1_activity_score",
        "unit": "score",
        "base": 2.0,
        "min": 0.5,
        "max": 2.0,
        "loci": {
            "rs4149056": -0.5,   # *5 decreased transporter function
        },
    },
    "CYP1A2": {
        "metric": "pgx_caffeine_metabolism_prior",
        "unit": "ratio",
        "loci": {
            "rs762551": 0.15,    # *1F inducibility
        },
    },
    "VKORC1": {
        "metric": "pgx_vkorc1_sensitivity_prior",
        "unit": "ratio",
        "loci": {
            "rs9923231": 0.25,   # -1639G>A sensitivity
        },
    },
}

# Curated normalized polygenic score domains:
# metric -> (domain_tag, {rsid: (effect_beta, population_eaf)})
CURATED_PRS_DOMAINS: dict[str, tuple[str, dict[str, tuple[float, float]]]] = {
    "prs_cardiometabolic_prior": (
        "cardiometabolic",
        {
            "rs7903146": (0.35, 0.28),
            "rs9939609": (0.25, 0.40),
            "rs1333049": (0.28, 0.48),
            "rs429358": (0.32, 0.14),
            "rs10811661": (0.22, 0.80),
            "rs4420638": (0.24, 0.18),
        },
    ),
    "prs_musculoskeletal_prior": (
        "musculoskeletal",
        {
            "rs1815739": (0.30, 0.42),
            "rs1800012": (-0.28, 0.18),
            "rs12722": (-0.22, 0.55),
            "rs1800795": (-0.20, 0.35),
            "rs3736228": (-0.25, 0.15),
            "rs2228570": (0.18, 0.38),
        },
    ),
    "prs_longevity_prior": (
        "longevity",
        {
            "rs2802292": (0.32, 0.35),
            "rs429358": (-0.45, 0.14),
            "rs7412": (0.28, 0.08),
            "rs1800795": (-0.20, 0.35),
            "rs8192678": (0.22, 0.34),
            "rs1042522": (0.15, 0.65),
        },
    ),
}

_RSID_LEAK_RE = re.compile(r"\brs\d{4,}\b")
_GT_LEAK_RE = re.compile(r"\b[0-3][/|][0-3]\b")
_VCF_HEADER_LEAK_RE = re.compile(r"(?i)(?:##fileformat=vcf|#chrom\tpos)")


def _clamp(val: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, val))


def _parse_gt_dosage(cols: list[str]) -> tuple[bool, int | None]:
    """Return `(has_gt_column, alt_dosage_0_to_2_or_None)`.

    - If `len(cols) < 10`: returns `(False, None)` (legacy 8-column VCF mode).
    - If `GT` is missing or `./.` / `.|.`: returns `(True, None)` so caller skips variant.
    """
    if len(cols) < 10:
        return (False, None)
    fmt_fields = cols[8].split(":")
    try:
        gt_idx = fmt_fields.index("GT")
    except ValueError:
        return (True, None)
    sample_fields = cols[9].split(":")
    if gt_idx >= len(sample_fields):
        return (True, None)
    gt_token = sample_fields[gt_idx].strip()
    if not gt_token or "." in gt_token:
        return (True, None)
    alleles = re.split(r"[/|]", gt_token)
    dosage = 0
    for allele in alleles:
        try:
            idx = int(allele)
        except ValueError:
            return (True, None)
        if idx > 0:
            dosage += 1
    return (True, min(2, dosage))


def _classify_pgx_phenotype(gene: str, score: float) -> str:
    if gene == "CYP2C19":
        if score <= 0.0:
            return "poor_metabolizer"
        if score <= 1.5:
            return "intermediate_metabolizer"
        if score <= 2.0:
            return "normal_metabolizer"
        if score <= 2.5:
            return "rapid_metabolizer"
        return "ultrarapid_metabolizer"
    if gene == "CYP2D6":
        if score <= 0.0:
            return "poor_metabolizer"
        if score <= 1.0:
            return "intermediate_metabolizer"
        if score <= 2.25:
            return "normal_metabolizer"
        return "ultrarapid_metabolizer"
    if gene == "SLCO1B1":
        if score >= 2.0:
            return "normal_function"
        if score >= 1.5:
            return "decreased_function"
        return "poor_function"
    if gene == "CYP1A2":
        if score < 0.95:
            return "slow_metabolizer"
        if score <= 1.05:
            return "intermediate_metabolizer"
        return "rapid_metabolizer"
    if gene == "VKORC1":
        if score <= 1.05:
            return "normal_sensitivity"
        if score <= 1.35:
            return "intermediate_sensitivity"
        return "high_sensitivity"
    return "unspecified"


def _open_vcf_text(path: Path):
    with path.open("rb") as probe:
        magic2 = probe.read(2)
    if magic2 == b"\x1f\x8b" or path.name.lower().endswith(".vcf.gz"):
        return gzip.open(path, "rt", encoding="utf-8")
    return path.open("r", encoding="utf-8")


def normalize_vcf_file(
    path: Path,
    *,
    source: str | None = None,
    observed_at: str | None = None,
    min_prs_loci: int = 2,
) -> list[NormalizedObservation]:
    """Stream a local `.vcf` or `.vcf.gz` file and emit ONLY non-identifying trait/PGx/PRS priors.

    Raw lines, rsIDs, genomic coordinates, genotypes, and sample column IDs are discarded
    in-memory immediately and never logged or stored in observation metadata.
    """
    vcf_path = Path(path)
    src_name = source if source is not None else vcf_path.name
    obs_ts = observed_at or datetime.now(timezone.utc).isoformat()

    observations: list[NormalizedObservation] = []
    pgx_seen: dict[str, dict[str, int]] = {}  # gene -> {rsid: dosage}
    prs_seen: dict[str, dict[str, int]] = {}  # prs_metric -> {rsid: dosage}

    stream_error = False
    try:
        with _open_vcf_text(vcf_path) as handle:
            for raw_line in handle:
                if not raw_line or raw_line.startswith("#"):
                    continue
                cols = raw_line.rstrip("\r\n").split("\t")
                if len(cols) < 3:
                    continue
                if len(cols) >= 7:
                    filt = cols[6].strip()
                    if filt not in ("", ".") and filt.upper() != "PASS":
                        continue

                has_gt, gt_dosage = _parse_gt_dosage(cols)
                if has_gt and gt_dosage is None:
                    # Explicit missing genotype (./. or .|.) — skip without imputing
                    continue

                effective_dosage = gt_dosage if gt_dosage is not None else 1
                id_tokens = [tok.strip() for tok in cols[2].split(";") if tok.strip()]

                for rsid in id_tokens:
                    # 1. Curated physiology trait priors
                    if rsid in CURATED_TRAIT_PRIORS:
                        metric, d0, d1, d2, legacy_val, domain_tag = CURATED_TRAIT_PRIORS[rsid]
                        if not has_gt:
                            prior_val = legacy_val
                        elif gt_dosage == 0:
                            prior_val = d0
                        elif gt_dosage == 1:
                            prior_val = d1
                        else:
                            prior_val = d2
                        observations.append(
                            NormalizedObservation(
                                metric=metric,
                                value=round(float(prior_val), 4),
                                unit="ratio",
                                modality="wgs",
                                observed_at=obs_ts,
                                source=src_name,
                                metadata={
                                    "panel": "trait_prior",
                                    "domain": domain_tag,
                                    "non_diagnostic": True,
                                    "raw_sequence_discarded": True,
                                },
                            )
                        )

                    # 2. Curated PGx star-allele / metabolizer loci
                    for gene, spec in CURATED_PGX_LOCI.items():
                        if rsid in spec["loci"]:
                            pgx_seen.setdefault(gene, {})[rsid] = effective_dosage

                    # 3. Curated PRS domains
                    for prs_metric, (_domain_tag, loci_weights) in CURATED_PRS_DOMAINS.items():
                        if rsid in loci_weights:
                            prs_seen.setdefault(prs_metric, {})[rsid] = effective_dosage
    except (OSError, UnicodeDecodeError, gzip.BadGzipFile, EOFError, zlib.error):
        stream_error = True

    if stream_error:
        raise ValueError(
            "Failed to parse local VCF stream (line content redacted for privacy)"
        )

    # Post-loop PGx aggregation (only genes with >= 1 matched locus)
    for gene, matched_loci in pgx_seen.items():
        if not matched_loci:
            continue
        spec = CURATED_PGX_LOCI[gene]
        if gene == "CYP1A2":
            d = next(iter(matched_loci.values()))
            score = {0: 0.85, 1: 1.00, 2: 1.15}.get(d, 1.00)
        elif gene == "VKORC1":
            d = next(iter(matched_loci.values()))
            score = {0: 1.00, 1: 1.25, 2: 1.50}.get(d, 1.00)
        else:
            raw_score = float(spec["base"])
            for rsid, d in matched_loci.items():
                raw_score += float(spec["loci"][rsid]) * float(d)
            score = _clamp(raw_score, float(spec["min"]), float(spec["max"]))

        phenotype = _classify_pgx_phenotype(gene, score)
        observations.append(
            NormalizedObservation(
                metric=str(spec["metric"]),
                value=round(float(score), 4),
                unit=str(spec["unit"]),
                modality="wgs",
                observed_at=obs_ts,
                source=src_name,
                metadata={
                    "panel": "pgx_metabolizer",
                    "gene_pathway": gene.lower(),
                    "phenotype_class": phenotype,
                    "loci_evaluated": len(matched_loci),
                    "non_diagnostic": True,
                    "raw_sequence_discarded": True,
                },
            )
        )

    # Post-loop PRS standardized z-scores (only domains with >= min_prs_loci matched)
    for prs_metric, matched_loci in prs_seen.items():
        if len(matched_loci) < int(min_prs_loci):
            continue
        domain_tag, loci_weights = CURATED_PRS_DOMAINS[prs_metric]
        num = 0.0
        var_sum = 0.0
        for rsid, dosage in matched_loci.items():
            beta, eaf = loci_weights[rsid]
            mu_i = 2.0 * eaf * beta
            var_i = 2.0 * eaf * (1.0 - eaf) * (beta ** 2)
            num += (float(dosage) * beta) - mu_i
            var_sum += var_i
        z_score = _clamp(num / math.sqrt(var_sum), -3.0, 3.0) if var_sum > 1e-12 else 0.0
        observations.append(
            NormalizedObservation(
                metric=prs_metric,
                value=round(float(z_score), 4),
                unit="z-score",
                modality="wgs",
                observed_at=obs_ts,
                source=src_name,
                metadata={
                    "panel": "polygenic_score",
                    "domain": domain_tag,
                    "loci_evaluated": len(matched_loci),
                    "non_diagnostic": True,
                    "raw_sequence_discarded": True,
                },
            )
        )

    return observations


def audit_genomics_payload_privacy(
    payload_text: str,
    *,
    forbidden_sample_ids: Sequence[str] = (),
) -> list[str]:
    """Audit any serialized observation or store string for accidental genetic PHI leakage."""
    violations: list[str] = []
    if _RSID_LEAK_RE.search(payload_text):
        violations.append("Detected rsID identifier pattern in serialized payload")
    if _GT_LEAK_RE.search(payload_text):
        violations.append("Detected raw genotype (GT) allele pattern in serialized payload")
    if _VCF_HEADER_LEAK_RE.search(payload_text):
        violations.append("Detected raw VCF header content in serialized payload")
    for sample_id in forbidden_sample_ids:
        if sample_id and sample_id in payload_text:
            violations.append("Detected forbidden VCF sample identifier in serialized payload")
    return violations
