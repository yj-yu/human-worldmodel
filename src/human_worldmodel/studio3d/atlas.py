"""BodyParts3D 4.0 reference anatomy atlas manager, verifier, and synthetic pack builder.

Pure-stdlib leaf module (zero imports from other ``human_worldmodel`` submodules)
to prevent circular imports with ``twin.store``, ``studio3d.payload``, and
``studio3d.server``.

Attribution:
    BodyParts3D 4.0, (c) The Database Center for Life Science (DBCLS),
    licensed under CC BY 4.0 (Mitsuhashi et al. 2009); packed binary chunk
    format adapted from ashemag/human-atlas (MIT). See root ATTRIBUTION.md.
"""

from __future__ import annotations

from datetime import datetime, timezone
import gzip
import hashlib
import json
import math
import os
from pathlib import Path
import re
import secrets
import struct
from typing import Any
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
import zlib

DEFAULT_ATLAS_SUBDIR: Path = Path("data") / "atlas" / "bodyparts3d"
EXPECTED_CHUNK_COUNT: int = 15
ATLAS_DATASET_ID: str = "bodyparts3d-4.0"
ATLAS_VERSION: str = "BodyParts3D 4.0"
ATLAS_LICENSE: str = "CC BY 4.0"
ATLAS_UPSTREAM_COMMIT: str = "1c38bf35c254a891200d3cedecfd57abebe83d8d"
ATLAS_UPSTREAM_BASE_URL: str = (
    f"https://raw.githubusercontent.com/ashemag/human-atlas/{ATLAS_UPSTREAM_COMMIT}/public/models/"
)
ATLAS_MANIFEST_FILENAME: str = "atlas.json"
ATLAS_CHECKSUMS_FILENAME: str = "checksums.sha256.json"

# IMPORTANT: Must contain ZERO http:// or https:// literals because this string is
# embedded in StudioStatePayload["atlas"] and serialized into standalone Zero-CDN HTML.
ATLAS_ATTRIBUTION_SUMMARY: str = (
    "BodyParts3D 4.0, (c) The Database Center for Life Science (DBCLS), licensed under CC BY 4.0 "
    "(Mitsuhashi et al. 2009, doi:10.1093/nar/gkn613); packed binary format adapted from "
    "ashemag/human-atlas (MIT). Educational/research reference anatomy only; not a clinical diagnostic tool."
)

ANATOMICAL_SYSTEM_IDS: tuple[str, ...] = (
    "skeletal",
    "muscular",
    "cardiac",
    "arterial",
    "venous",
    "nervous",
    "respiratory",
    "digestive",
    "urinary",
    "lymphatic",
    "endocrine",
    "reproductive",
    "sensory",
    "connective",
    "integumentary",
)
ANATOMICAL_SYSTEM_ID_SET: frozenset[str] = frozenset(ANATOMICAL_SYSTEM_IDS)

# Mirrors cli.py FORBIDDEN_EXTENSIONS so atlas packs remain strictly Zero-PHI.
ATLAS_FORBIDDEN_EXTENSIONS: frozenset[str] = frozenset(
    {
        ".dcm",
        ".ima",
        ".nii",
        ".nrrd",
        ".mha",
        ".mhd",
        ".vcf",
        ".bam",
        ".cram",
        ".fastq",
        ".fq",
        ".h5ad",
        ".hl7",
    }
)

MAX_MANIFEST_BYTES: int = 32 * 1024 * 1024  # 32 MiB cap
MAX_CHUNK_GZIP_BYTES: int = 64 * 1024 * 1024  # 64 MiB cap
MAX_CHUNK_RAW_BYTES: int = 128 * 1024 * 1024  # 128 MiB gzip-bomb cap

_CHUNK_INDEX_RE = re.compile(r"\A(0|[1-9][0-9]{0,2})\Z", re.ASCII)
_FMA_ID_RE = re.compile(r"\AFMA[0-9]+\Z", re.ASCII)
_FMA_FLEX_RE = re.compile(r"\Afma[_:\-\s]?([0-9]+)\Z", re.IGNORECASE | re.ASCII)
_SHA256_HEX_RE = re.compile(r"\A[0-9a-f]{64}\Z", re.ASCII)
_URL_SCHEME_RE = re.compile(r"(?:https?|wss?)://", re.IGNORECASE)

# Maps all 15 Studio3D MESH_SLOT_SPECS slot IDs plus TotalSegmentator & canonical organ
# aliases to BodyParts3D / FMA concept IDs, Studio3D slot IDs, and anatomical systems.
TOTALSEGMENTATOR_AND_SLOT_TO_FMA: dict[str, dict[str, str | None]] = {
    # --- 15 Canonical Studio3D MESH_SLOT_SPECS slot IDs ---
    "dermal_shell": {
        "fma_id": "FMA7163",
        "slot_id": "dermal_shell",
        "system": "integumentary",
        "label": "Skin / Dermal Shell",
    },
    "skeleton_spine": {
        "fma_id": "FMA13478",
        "slot_id": "skeleton_spine",
        "system": "skeletal",
        "label": "Vertebral Column",
    },
    "skeleton_pelvis": {
        "fma_id": "FMA9578",
        "slot_id": "skeleton_pelvis",
        "system": "skeletal",
        "label": "Pelvis",
    },
    "skeleton_femur_knee": {
        "fma_id": "FMA9611",
        "slot_id": "skeleton_femur_knee",
        "system": "skeletal",
        "label": "Femur",
    },
    "muscles_lower_limb": {
        "fma_id": "FMA9622",
        "slot_id": "muscles_lower_limb",
        "system": "muscular",
        "label": "Muscle of Lower Limb",
    },
    "muscles_trunk": {
        "fma_id": "FMA58274",
        "slot_id": "muscles_trunk",
        "system": "muscular",
        "label": "Muscle of Trunk",
    },
    "organ_heart": {
        "fma_id": "FMA7088",
        "slot_id": "organ_heart",
        "system": "cardiac",
        "label": "Heart",
    },
    "organ_lungs": {
        "fma_id": "FMA7195",
        "slot_id": "organ_lungs",
        "system": "respiratory",
        "label": "Lungs",
    },
    "organ_liver": {
        "fma_id": "FMA7197",
        "slot_id": "organ_liver",
        "system": "digestive",
        "label": "Liver",
    },
    "organ_kidneys": {
        "fma_id": "FMA7203",
        "slot_id": "organ_kidneys",
        "system": "urinary",
        "label": "Kidneys",
    },
    "fem_l4_l5_disc": {
        "fma_id": "FMA16036",
        "slot_id": "fem_l4_l5_disc",
        "system": "connective",
        "label": "L4-L5 Intervertebral Disc",
    },
    "fem_knee_cartilage": {
        "fma_id": "FMA24485",
        "slot_id": "fem_knee_cartilage",
        "system": "skeletal",
        "label": "Knee Joint / Patella Cartilage",
    },
    "brain_cortex": {
        "fma_id": "FMA50801",
        "slot_id": "brain_cortex",
        "system": "nervous",
        "label": "Brain / Cerebral Cortex",
    },
    "dti_tracts": {
        "fma_id": "FMA241998",
        "slot_id": "dti_tracts",
        "system": "nervous",
        "label": "Cerebral White Matter Tracts",
    },
    "custom_micro_mesh": {
        "fma_id": "FMA68646",
        "slot_id": "custom_micro_mesh",
        "system": "cellular",
        "label": "Cellular Micro-Mesh",
    },
    # --- Organs (TotalSegmentator & canonical aliases) ---
    "heart": {"fma_id": "FMA7088", "slot_id": "organ_heart", "system": "cardiac", "label": "Heart"},
    "liver": {"fma_id": "FMA7197", "slot_id": "organ_liver", "system": "digestive", "label": "Liver"},
    "brain": {"fma_id": "FMA50801", "slot_id": "brain_cortex", "system": "nervous", "label": "Brain"},
    "organ_brain": {"fma_id": "FMA50801", "slot_id": "brain_cortex", "system": "nervous", "label": "Brain"},
    "cerebral_cortex": {
        "fma_id": "FMA50801",
        "slot_id": "brain_cortex",
        "system": "nervous",
        "label": "Cerebral Cortex",
    },
    "cerebral_white_matter": {
        "fma_id": "FMA241998",
        "slot_id": "dti_tracts",
        "system": "nervous",
        "label": "Cerebral White Matter",
    },
    "white_matter": {
        "fma_id": "FMA241998",
        "slot_id": "dti_tracts",
        "system": "nervous",
        "label": "White Matter",
    },
    "corpus_callosum": {
        "fma_id": "FMA86464",
        "slot_id": "dti_tracts",
        "system": "nervous",
        "label": "Corpus Callosum",
    },
    "spinal_cord": {
        "fma_id": "FMA7647",
        "slot_id": "skeleton_spine",
        "system": "nervous",
        "label": "Spinal Cord",
    },
    "lung": {"fma_id": "FMA7195", "slot_id": "organ_lungs", "system": "respiratory", "label": "Lung"},
    "lungs": {"fma_id": "FMA7195", "slot_id": "organ_lungs", "system": "respiratory", "label": "Lungs"},
    "lung_left": {"fma_id": "FMA7310", "slot_id": "organ_lungs", "system": "respiratory", "label": "Left Lung"},
    "left_lung": {"fma_id": "FMA7310", "slot_id": "organ_lungs", "system": "respiratory", "label": "Left Lung"},
    "lung_right": {"fma_id": "FMA7309", "slot_id": "organ_lungs", "system": "respiratory", "label": "Right Lung"},
    "right_lung": {"fma_id": "FMA7309", "slot_id": "organ_lungs", "system": "respiratory", "label": "Right Lung"},
    "trachea": {"fma_id": "FMA7394", "slot_id": "organ_lungs", "system": "respiratory", "label": "Trachea"},
    "kidney": {"fma_id": "FMA7203", "slot_id": "organ_kidneys", "system": "urinary", "label": "Kidney"},
    "kidneys": {"fma_id": "FMA7203", "slot_id": "organ_kidneys", "system": "urinary", "label": "Kidneys"},
    "kidney_left": {"fma_id": "FMA7205", "slot_id": "organ_kidneys", "system": "urinary", "label": "Left Kidney"},
    "left_kidney": {"fma_id": "FMA7205", "slot_id": "organ_kidneys", "system": "urinary", "label": "Left Kidney"},
    "kidney_right": {"fma_id": "FMA7204", "slot_id": "organ_kidneys", "system": "urinary", "label": "Right Kidney"},
    "right_kidney": {"fma_id": "FMA7204", "slot_id": "organ_kidneys", "system": "urinary", "label": "Right Kidney"},
    "spleen": {"fma_id": "FMA7196", "slot_id": None, "system": "lymphatic", "label": "Spleen"},
    "organ_spleen": {"fma_id": "FMA7196", "slot_id": None, "system": "lymphatic", "label": "Spleen"},
    "stomach": {"fma_id": "FMA7148", "slot_id": None, "system": "digestive", "label": "Stomach"},
    "organ_stomach": {"fma_id": "FMA7148", "slot_id": None, "system": "digestive", "label": "Stomach"},
    "pancreas": {"fma_id": "FMA7198", "slot_id": None, "system": "digestive", "label": "Pancreas"},
    "organ_pancreas": {"fma_id": "FMA7198", "slot_id": None, "system": "digestive", "label": "Pancreas"},
    "gallbladder": {"fma_id": "FMA7202", "slot_id": None, "system": "digestive", "label": "Gallbladder"},
    "esophagus": {"fma_id": "FMA7131", "slot_id": None, "system": "digestive", "label": "Esophagus"},
    "urinary_bladder": {"fma_id": "FMA15900", "slot_id": None, "system": "urinary", "label": "Urinary Bladder"},
    "bladder": {"fma_id": "FMA15900", "slot_id": None, "system": "urinary", "label": "Urinary Bladder"},
    "adrenal_gland": {"fma_id": "FMA9604", "slot_id": None, "system": "endocrine", "label": "Adrenal Gland"},
    "adrenal_gland_left": {
        "fma_id": "FMA15630",
        "slot_id": None,
        "system": "endocrine",
        "label": "Left Adrenal Gland",
    },
    "adrenal_gland_right": {
        "fma_id": "FMA15629",
        "slot_id": None,
        "system": "endocrine",
        "label": "Right Adrenal Gland",
    },
    "prostate": {"fma_id": "FMA9600", "slot_id": None, "system": "reproductive", "label": "Prostate"},
    "eyeball_left": {"fma_id": "FMA12515", "slot_id": None, "system": "sensory", "label": "Left Eyeball"},
    "left_eyeball": {"fma_id": "FMA12515", "slot_id": None, "system": "sensory", "label": "Left Eyeball"},
    # --- Vasculature ---
    "aorta": {"fma_id": "FMA3734", "slot_id": "organ_heart", "system": "arterial", "label": "Aorta"},
    "organ_aorta": {"fma_id": "FMA3734", "slot_id": "organ_heart", "system": "arterial", "label": "Aorta"},
    "abdominal_aorta": {
        "fma_id": "FMA3789",
        "slot_id": "organ_heart",
        "system": "arterial",
        "label": "Abdominal Aorta",
    },
    "inferior_vena_cava": {
        "fma_id": "FMA10951",
        "slot_id": "organ_heart",
        "system": "venous",
        "label": "Inferior Vena Cava",
    },
    "superior_vena_cava": {
        "fma_id": "FMA4720",
        "slot_id": "organ_heart",
        "system": "venous",
        "label": "Superior Vena Cava",
    },
    # --- Skeleton & Tissue FEM ---
    "spine": {"fma_id": "FMA13478", "slot_id": "skeleton_spine", "system": "skeletal", "label": "Vertebral Column"},
    "spine_lumbar": {
        "fma_id": "FMA13478",
        "slot_id": "skeleton_spine",
        "system": "skeletal",
        "label": "Vertebral Column",
    },
    "vertebral_column": {
        "fma_id": "FMA13478",
        "slot_id": "skeleton_spine",
        "system": "skeletal",
        "label": "Vertebral Column",
    },
    "lumbar_spine": {
        "fma_id": "FMA16203",
        "slot_id": "skeleton_spine",
        "system": "skeletal",
        "label": "Lumbar Vertebral Column",
    },
    "lumbar_vertebrae": {
        "fma_id": "FMA16203",
        "slot_id": "skeleton_spine",
        "system": "skeletal",
        "label": "Lumbar Vertebral Column",
    },
    "vertebrae_l1": {
        "fma_id": "FMA13072",
        "slot_id": "skeleton_spine",
        "system": "skeletal",
        "label": "First Lumbar Vertebra",
    },
    "vertebrae_l2": {
        "fma_id": "FMA13073",
        "slot_id": "skeleton_spine",
        "system": "skeletal",
        "label": "Second Lumbar Vertebra",
    },
    "vertebrae_l3": {
        "fma_id": "FMA13074",
        "slot_id": "skeleton_spine",
        "system": "skeletal",
        "label": "Third Lumbar Vertebra",
    },
    "vertebrae_l4": {
        "fma_id": "FMA13075",
        "slot_id": "fem_l4_l5_disc",
        "system": "skeletal",
        "label": "Fourth Lumbar Vertebra",
    },
    "lumbar_l4": {
        "fma_id": "FMA13075",
        "slot_id": "fem_l4_l5_disc",
        "system": "skeletal",
        "label": "Fourth Lumbar Vertebra",
    },
    "lumbar_l4_l5": {
        "fma_id": "FMA13075",
        "slot_id": "fem_l4_l5_disc",
        "system": "skeletal",
        "label": "Lumbar L4-L5 Segment",
    },
    "vertebrae_l5": {
        "fma_id": "FMA13076",
        "slot_id": "skeleton_spine",
        "system": "skeletal",
        "label": "Fifth Lumbar Vertebra",
    },
    "lumbar_l5": {
        "fma_id": "FMA13076",
        "slot_id": "skeleton_spine",
        "system": "skeletal",
        "label": "Fifth Lumbar Vertebra",
    },
    "disc_l4_l5": {
        "fma_id": "FMA16036",
        "slot_id": "fem_l4_l5_disc",
        "system": "connective",
        "label": "Intervertebral Disk of L4-L5",
    },
    "intervertebral_disc_l4_l5": {
        "fma_id": "FMA16036",
        "slot_id": "fem_l4_l5_disc",
        "system": "connective",
        "label": "Intervertebral Disk of L4-L5",
    },
    "lumbar_l4_l5_disc": {
        "fma_id": "FMA16036",
        "slot_id": "fem_l4_l5_disc",
        "system": "connective",
        "label": "Intervertebral Disk of L4-L5",
    },
    "intervertebral_disk": {
        "fma_id": "FMA10446",
        "slot_id": "fem_l4_l5_disc",
        "system": "connective",
        "label": "Intervertebral Disk",
    },
    "pelvis": {"fma_id": "FMA9578", "slot_id": "skeleton_pelvis", "system": "skeletal", "label": "Pelvis"},
    "hip_bone": {"fma_id": "FMA16585", "slot_id": "skeleton_pelvis", "system": "skeletal", "label": "Hip Bone"},
    "sacrum": {"fma_id": "FMA16202", "slot_id": "skeleton_pelvis", "system": "skeletal", "label": "Sacrum"},
    "femur": {"fma_id": "FMA9611", "slot_id": "skeleton_femur_knee", "system": "skeletal", "label": "Femur"},
    "femur_left": {
        "fma_id": "FMA24475",
        "slot_id": "skeleton_femur_knee",
        "system": "skeletal",
        "label": "Left Femur",
    },
    "left_femur": {
        "fma_id": "FMA24475",
        "slot_id": "skeleton_femur_knee",
        "system": "skeletal",
        "label": "Left Femur",
    },
    "femur_right": {
        "fma_id": "FMA24474",
        "slot_id": "skeleton_femur_knee",
        "system": "skeletal",
        "label": "Right Femur",
    },
    "right_femur": {
        "fma_id": "FMA24474",
        "slot_id": "skeleton_femur_knee",
        "system": "skeletal",
        "label": "Right Femur",
    },
    "knee": {"fma_id": "FMA24485", "slot_id": "fem_knee_cartilage", "system": "skeletal", "label": "Knee / Patella"},
    "knee_joint": {
        "fma_id": "FMA24485",
        "slot_id": "fem_knee_cartilage",
        "system": "skeletal",
        "label": "Knee Joint",
    },
    "knee_cartilage": {
        "fma_id": "FMA24485",
        "slot_id": "fem_knee_cartilage",
        "system": "skeletal",
        "label": "Knee Cartilage",
    },
    "patella": {"fma_id": "FMA24485", "slot_id": "fem_knee_cartilage", "system": "skeletal", "label": "Patella"},
    "tibia": {"fma_id": "FMA24476", "slot_id": "skeleton_femur_knee", "system": "skeletal", "label": "Tibia"},
    "skull": {"fma_id": "FMA46565", "slot_id": "brain_cortex", "system": "skeletal", "label": "Skull"},
    "cranium": {"fma_id": "FMA46565", "slot_id": "brain_cortex", "system": "skeletal", "label": "Cranium"},
    "rib": {"fma_id": "FMA7574", "slot_id": "skeleton_spine", "system": "skeletal", "label": "Rib"},
    "sternum": {"fma_id": "FMA7485", "slot_id": "skeleton_spine", "system": "skeletal", "label": "Sternum"},
    "humerus": {"fma_id": "FMA13303", "slot_id": None, "system": "skeletal", "label": "Humerus"},
    # --- Muscles & Integumentary ---
    "quadriceps": {
        "fma_id": "FMA22428",
        "slot_id": "muscles_lower_limb",
        "system": "muscular",
        "label": "Quadriceps Femoris",
    },
    "quadriceps_femoris": {
        "fma_id": "FMA22428",
        "slot_id": "muscles_lower_limb",
        "system": "muscular",
        "label": "Quadriceps Femoris",
    },
    "quadriceps_left": {
        "fma_id": "FMA22428",
        "slot_id": "muscles_lower_limb",
        "system": "muscular",
        "label": "Left Quadriceps Femoris",
    },
    "quadriceps_right": {
        "fma_id": "FMA22428",
        "slot_id": "muscles_lower_limb",
        "system": "muscular",
        "label": "Right Quadriceps Femoris",
    },
    "rectus_femoris": {
        "fma_id": "FMA22430",
        "slot_id": "muscles_lower_limb",
        "system": "muscular",
        "label": "Rectus Femoris",
    },
    "skeletal_muscle": {
        "fma_id": "FMA9622",
        "slot_id": "muscles_lower_limb",
        "system": "muscular",
        "label": "Skeletal Muscle",
    },
    "thigh_muscle_left": {
        "fma_id": "FMA9622",
        "slot_id": "muscles_lower_limb",
        "system": "muscular",
        "label": "Left Thigh Muscle",
    },
    "thigh_muscle_right": {
        "fma_id": "FMA9622",
        "slot_id": "muscles_lower_limb",
        "system": "muscular",
        "label": "Right Thigh Muscle",
    },
    "gluteus_maximus": {
        "fma_id": "FMA22314",
        "slot_id": "muscles_lower_limb",
        "system": "muscular",
        "label": "Gluteus Maximus",
    },
    "gluteus_maximus_left": {
        "fma_id": "FMA22314",
        "slot_id": "muscles_lower_limb",
        "system": "muscular",
        "label": "Left Gluteus Maximus",
    },
    "gluteus_maximus_right": {
        "fma_id": "FMA22314",
        "slot_id": "muscles_lower_limb",
        "system": "muscular",
        "label": "Right Gluteus Maximus",
    },
    "gluteus_medius": {
        "fma_id": "FMA22315",
        "slot_id": "muscles_lower_limb",
        "system": "muscular",
        "label": "Gluteus Medius",
    },
    "gluteus_medius_left": {
        "fma_id": "FMA22315",
        "slot_id": "muscles_lower_limb",
        "system": "muscular",
        "label": "Left Gluteus Medius",
    },
    "gluteus_medius_right": {
        "fma_id": "FMA22315",
        "slot_id": "muscles_lower_limb",
        "system": "muscular",
        "label": "Right Gluteus Medius",
    },
    "gluteus_minimus": {
        "fma_id": "FMA22317",
        "slot_id": "muscles_lower_limb",
        "system": "muscular",
        "label": "Gluteus Minimus",
    },
    "gluteus_minimus_left": {
        "fma_id": "FMA22317",
        "slot_id": "muscles_lower_limb",
        "system": "muscular",
        "label": "Left Gluteus Minimus",
    },
    "gluteus_minimus_right": {
        "fma_id": "FMA22317",
        "slot_id": "muscles_lower_limb",
        "system": "muscular",
        "label": "Right Gluteus Minimus",
    },
    "iliopsoas": {"fma_id": "FMA18060", "slot_id": "muscles_trunk", "system": "muscular", "label": "Iliopsoas"},
    "iliopsoas_left": {
        "fma_id": "FMA18060",
        "slot_id": "muscles_trunk",
        "system": "muscular",
        "label": "Left Iliopsoas",
    },
    "iliopsoas_right": {
        "fma_id": "FMA18060",
        "slot_id": "muscles_trunk",
        "system": "muscular",
        "label": "Right Iliopsoas",
    },
    "psoas_major": {
        "fma_id": "FMA18060",
        "slot_id": "muscles_trunk",
        "system": "muscular",
        "label": "Psoas Major",
    },
    "autochthon_left": {
        "fma_id": "FMA22594",
        "slot_id": "muscles_trunk",
        "system": "muscular",
        "label": "Left Autochthonous Back Muscle",
    },
    "autochthon_right": {
        "fma_id": "FMA22594",
        "slot_id": "muscles_trunk",
        "system": "muscular",
        "label": "Right Autochthonous Back Muscle",
    },
    "erector_spinae": {
        "fma_id": "FMA22594",
        "slot_id": "muscles_trunk",
        "system": "muscular",
        "label": "Erector Spinae",
    },
    "torso_muscle": {
        "fma_id": "FMA22594",
        "slot_id": "muscles_trunk",
        "system": "muscular",
        "label": "Torso Muscle",
    },
    "pectoralis_major_left": {
        "fma_id": "FMA13374",
        "slot_id": "muscles_trunk",
        "system": "muscular",
        "label": "Left Pectoralis Major",
    },
    "pectoralis_major_right": {
        "fma_id": "FMA13373",
        "slot_id": "muscles_trunk",
        "system": "muscular",
        "label": "Right Pectoralis Major",
    },
    "rectus_abdominis_left": {
        "fma_id": "FMA9620",
        "slot_id": "muscles_trunk",
        "system": "muscular",
        "label": "Left Rectus Abdominis",
    },
    "rectus_abdominis_right": {
        "fma_id": "FMA9620",
        "slot_id": "muscles_trunk",
        "system": "muscular",
        "label": "Right Rectus Abdominis",
    },
    "diaphragm": {"fma_id": "FMA13295", "slot_id": "muscles_trunk", "system": "muscular", "label": "Diaphragm"},
    "skin": {"fma_id": "FMA7163", "slot_id": "dermal_shell", "system": "integumentary", "label": "Skin"},
    "body_surface": {
        "fma_id": "FMA7163",
        "slot_id": "dermal_shell",
        "system": "integumentary",
        "label": "Body Surface",
    },
}


def _build_fma_to_slot_map() -> dict[str, str]:
    mapping: dict[str, str] = {}
    for entry in TOTALSEGMENTATOR_AND_SLOT_TO_FMA.values():
        fma = entry.get("fma_id")
        slot = entry.get("slot_id")
        if isinstance(fma, str) and isinstance(slot, str) and fma not in mapping:
            mapping[fma] = slot
    # Additional BodyParts3D & canonical FMA aliases
    mapping.update(
        {
            "FMA22429": "muscles_lower_limb",
            "FMA24974": "fem_knee_cartilage",
            "FMA24977": "fem_knee_cartilage",
            "FMA24978": "fem_knee_cartilage",
            "FMA67943": "dti_tracts",
            "FMA77177": "muscles_trunk",
            "FMA242193": "brain_cortex",
        }
    )
    return mapping


FMA_TO_SLOT_ID: dict[str, str] = _build_fma_to_slot_map()


def _default_repo_root() -> Path:
    cwd = Path.cwd()
    if (cwd / "configs" / "body_systems_10yr.yaml").exists():
        return cwd
    return Path(__file__).resolve().parents[3]


def _reject_non_finite_json(token: str) -> Any:
    raise ValueError(f"Non-finite JSON constant rejected: {token!r}")


def _strip_url_schemes(text: str) -> str:
    """Remove all http(s):// and ws(s):// scheme literals (including nested attempts)."""
    cleaned = text
    while _URL_SCHEME_RE.search(cleaned):
        cleaned = _URL_SCHEME_RE.sub("", cleaned)
    return cleaned


def _is_confined_to_dir(candidate: Path, root_resolved: Path) -> Path | None:
    """Resolve candidate and verify it stays strictly within root_resolved (no symlinks)."""
    try:
        if candidate.is_symlink():
            return None
        resolved = candidate.resolve()
        resolved.relative_to(root_resolved)
    except (ValueError, OSError, RuntimeError):
        return None
    if resolved == root_resolved:
        return None
    return resolved


def _inflate_gzip_bounded(gz_bytes: bytes, *, max_raw_bytes: int = MAX_CHUNK_RAW_BYTES) -> bytes:
    """Inflate gzip payload while strictly enforcing a maximum uncompressed byte budget
    and rejecting any trailing non-gzip bytes after the compressed stream.
    """
    if len(gz_bytes) < 2 or gz_bytes[:2] != b"\x1f\x8b":
        raise ValueError("Invalid gzip header (missing 0x1f 0x8b magic bytes).")

    chunks: list[bytes] = []
    total = 0
    remaining = gz_bytes
    step = 1024 * 1024

    while remaining:
        if len(remaining) < 2 or remaining[:2] != b"\x1f\x8b":
            raise ValueError("Trailing non-gzip data after compressed stream.")
        decomp = zlib.decompressobj(16 + zlib.MAX_WBITS)
        offset = 0
        while offset < len(remaining) and not decomp.eof:
            block = remaining[offset : offset + step]
            offset += step
            out = decomp.decompress(block, max_raw_bytes - total + 1)
            total += len(out)
            if total > max_raw_bytes:
                raise ValueError(f"Gzip payload exceeds maximum uncompressed cap ({max_raw_bytes} bytes).")
            if out:
                chunks.append(out)
            while decomp.unconsumed_tail and not decomp.eof:
                out = decomp.decompress(decomp.unconsumed_tail, max_raw_bytes - total + 1)
                total += len(out)
                if total > max_raw_bytes:
                    raise ValueError(f"Gzip payload exceeds maximum uncompressed cap ({max_raw_bytes} bytes).")
                if out:
                    chunks.append(out)
        tail = decomp.flush()
        total += len(tail)
        if total > max_raw_bytes:
            raise ValueError(f"Gzip payload exceeds maximum uncompressed cap ({max_raw_bytes} bytes).")
        if tail:
            chunks.append(tail)
        if not decomp.eof:
            raise ValueError("Truncated gzip stream (EOF not reached).")
        remaining = decomp.unused_data + remaining[offset:]

    return b"".join(chunks)


def _normalize_fma_id(raw: str | None) -> str | None:
    if raw is None:
        return None
    text = str(raw).strip()
    if not text:
        return None
    match = _FMA_FLEX_RE.fullmatch(text)
    if match:
        return f"FMA{match.group(1)}"
    return text


def resolve_organ_fma_and_slot(
    organ_id: str,
    *,
    fma_id: str | None = None,
    slot_id: str | None = None,
) -> tuple[str | None, str | None]:
    """Resolve canonical FMA ID and Studio3D slot ID from organ_id or explicit overrides."""
    resolved_fma = _normalize_fma_id(fma_id)
    resolved_slot = slot_id.strip().lower() if isinstance(slot_id, str) and slot_id.strip() else None

    raw_oid = str(organ_id or "").strip()
    norm_oid = re.sub(r"[^a-z0-9_]+", "_", raw_oid.lower()).strip("_")

    if resolved_fma is None:
        oid_fma_match = _FMA_FLEX_RE.fullmatch(raw_oid)
        if oid_fma_match:
            resolved_fma = f"FMA{oid_fma_match.group(1)}"
        elif resolved_slot is not None and resolved_slot in TOTALSEGMENTATOR_AND_SLOT_TO_FMA:
            entry = TOTALSEGMENTATOR_AND_SLOT_TO_FMA[resolved_slot]
            if isinstance(entry.get("fma_id"), str):
                resolved_fma = entry["fma_id"]
        elif norm_oid in TOTALSEGMENTATOR_AND_SLOT_TO_FMA:
            entry = TOTALSEGMENTATOR_AND_SLOT_TO_FMA[norm_oid]
            if isinstance(entry.get("fma_id"), str):
                resolved_fma = entry["fma_id"]

    if resolved_slot is None:
        if norm_oid in TOTALSEGMENTATOR_AND_SLOT_TO_FMA:
            entry_slot = TOTALSEGMENTATOR_AND_SLOT_TO_FMA[norm_oid].get("slot_id")
            if isinstance(entry_slot, str) and entry_slot:
                resolved_slot = entry_slot
        if resolved_slot is None and resolved_fma is not None:
            resolved_slot = FMA_TO_SLOT_ID.get(resolved_fma)

    return resolved_fma, resolved_slot


def resolve_atlas_dir(atlas_dir: Path | str | None = None) -> Path:
    """Resolve the local atlas cache directory without creating it on disk."""
    if atlas_dir is None:
        raw_path = _default_repo_root() / DEFAULT_ATLAS_SUBDIR
    elif isinstance(atlas_dir, str):
        if "\x00" in atlas_dir or not atlas_dir.strip():
            raise ValueError("atlas_dir must be a non-empty path without NUL bytes.")
        raw_path = Path(atlas_dir).expanduser()
    elif isinstance(atlas_dir, Path):
        if "\x00" in str(atlas_dir):
            raise ValueError("atlas_dir must not contain NUL bytes.")
        raw_path = atlas_dir.expanduser()
    else:
        raise TypeError(f"atlas_dir must be a Path, str, or None, got {type(atlas_dir).__name__}")

    try:
        return raw_path.resolve()
    except RuntimeError as exc:
        raise ValueError("atlas_dir contains a symlink loop.") from exc
    except OSError as exc:
        raise ValueError("atlas_dir could not be resolved.") from exc


def validate_chunk_index(raw_index: str, max_chunks: int = EXPECTED_CHUNK_COUNT) -> int:
    """Strictly validate a chunk index string against ASCII ``0``..``max_chunks - 1``."""
    if isinstance(max_chunks, bool) or not isinstance(max_chunks, int) or max_chunks < 1:
        raise ValueError(f"max_chunks must be a positive integer, got {max_chunks!r}")
    if not isinstance(raw_index, str):
        raise ValueError(f"Chunk index must be a string, got {type(raw_index).__name__}")
    if not _CHUNK_INDEX_RE.fullmatch(raw_index):
        raise ValueError(f"Invalid atlas chunk index {raw_index!r}: expected canonical integer '0'..'{max_chunks - 1}'.")
    idx = int(raw_index)
    if idx < 0 or idx >= max_chunks:
        raise ValueError(f"Atlas chunk index {idx} out of range [0, {max_chunks - 1}].")
    return idx


def inspect_atlas_status(atlas_dir: Path | str | None = None) -> dict[str, Any]:
    """Inspect local BodyParts3D 4.0 atlas cache status strictly read-only.

    Never creates directories, never follows escaping symlinks, never exposes
    host absolute paths, and never emits ``http://`` or ``https://`` literals.
    """
    target = resolve_atlas_dir(atlas_dir)
    dir_name = _strip_url_schemes(target.name or "bodyparts3d") or "bodyparts3d"

    status: dict[str, Any] = {
        "available": False,
        "complete": False,
        "dataset_id": ATLAS_DATASET_ID,
        "atlas_dir_name": dir_name,
        "manifest_exists": False,
        "chunks_present": 0,
        "chunks_expected": EXPECTED_CHUNK_COUNT,
        "total_bytes": 0,
        "mesh_count": 0,
        "concept_count": 0,
        "systems_count": 0,
        "version": ATLAS_VERSION,
        "license": ATLAS_LICENSE,
        "attribution_summary": ATLAS_ATTRIBUTION_SUMMARY,
    }

    if not target.exists() or not target.is_dir():
        return status

    try:
        root_resolved = target.resolve()
    except (ValueError, OSError, RuntimeError):
        return status

    manifest_path = _is_confined_to_dir(target / ATLAS_MANIFEST_FILENAME, root_resolved)
    manifest_valid = False
    chunks_expected = EXPECTED_CHUNK_COUNT
    total_bytes = 0

    if manifest_path is not None and manifest_path.is_file():
        status["manifest_exists"] = True
        try:
            st_size = manifest_path.stat().st_size
            total_bytes += int(st_size)
            if st_size <= MAX_MANIFEST_BYTES:
                parsed = json.loads(
                    manifest_path.read_text(encoding="utf-8"),
                    parse_constant=_reject_non_finite_json,
                )
                if isinstance(parsed, dict):
                    chunks = parsed.get("chunks")
                    parts = parsed.get("parts")
                    concepts = parsed.get("concepts")
                    if (
                        isinstance(chunks, list)
                        and len(chunks) > 0
                        and isinstance(parts, list)
                        and len(parts) > 0
                        and isinstance(concepts, list)
                        and len(concepts) > 0
                    ):
                        manifest_valid = True
                        chunks_expected = len(chunks)
                        status["chunks_expected"] = chunks_expected
                        status["mesh_count"] = len(parts)
                        status["concept_count"] = len(concepts)
                        systems = {
                            str(p.get("system"))
                            for p in parts
                            if isinstance(p, dict) and isinstance(p.get("system"), str) and p.get("system")
                        }
                        status["systems_count"] = len(systems)
                        if isinstance(parsed.get("version"), str) and parsed["version"].strip():
                            cleaned_ver = _strip_url_schemes(parsed["version"].strip()).strip()
                            if cleaned_ver:
                                status["version"] = cleaned_ver
        except (OSError, UnicodeDecodeError, ValueError, RuntimeError, json.JSONDecodeError):
            manifest_valid = False

    chunks_present = 0
    for ci in range(chunks_expected):
        chunk_path = _is_confined_to_dir(target / f"body-{ci}.bin.gz", root_resolved)
        if chunk_path is not None and chunk_path.is_file():
            try:
                total_bytes += int(chunk_path.stat().st_size)
                chunks_present += 1
            except OSError:
                pass

    status["chunks_present"] = chunks_present
    status["total_bytes"] = total_bytes
    complete = bool(manifest_valid and chunks_expected > 0 and chunks_present == chunks_expected)
    status["available"] = complete
    status["complete"] = complete
    return status


def _validate_manifest_structure(manifest: Any) -> list[str]:
    errors: list[str] = []
    if not isinstance(manifest, dict):
        return ["atlas.json root must be a JSON object."]
    if not isinstance(manifest.get("version"), str) or not manifest["version"].strip():
        errors.append("atlas.json missing non-empty string 'version'.")
    chunks = manifest.get("chunks")
    if not isinstance(chunks, list) or len(chunks) == 0:
        errors.append("atlas.json 'chunks' must be a non-empty list.")
    parts = manifest.get("parts")
    if not isinstance(parts, list) or len(parts) == 0:
        errors.append("atlas.json 'parts' must be a non-empty list.")
    concepts = manifest.get("concepts")
    if not isinstance(concepts, list) or len(concepts) == 0:
        errors.append("atlas.json 'concepts' must be a non-empty list.")
    return errors


def _validate_checksums_file(
    checksums_path: Path,
    root_resolved: Path,
    expected_files: list[str],
) -> tuple[bool, list[str]]:
    errors: list[str] = []
    try:
        raw_text = checksums_path.read_text(encoding="utf-8")
        data = json.loads(raw_text, parse_constant=_reject_non_finite_json)
    except (OSError, UnicodeDecodeError, ValueError, json.JSONDecodeError) as exc:
        return False, [f"{ATLAS_CHECKSUMS_FILENAME} could not be parsed: {exc}"]

    if not isinstance(data, dict):
        return False, [f"{ATLAS_CHECKSUMS_FILENAME} root must be a JSON object."]

    files_map = data.get("files") if isinstance(data.get("files"), dict) else data
    if not isinstance(files_map, dict) or not files_map:
        return False, [f"{ATLAS_CHECKSUMS_FILENAME} contains no file checksums."]

    for fname in files_map:
        if not isinstance(fname, str) or "/" in fname or "\\" in fname or ".." in fname or "\x00" in fname:
            errors.append(f"{ATLAS_CHECKSUMS_FILENAME} contains unsafe filename key {fname!r}.")

    for fname in expected_files:
        expected_hex = files_map.get(fname)
        if not isinstance(expected_hex, str) or not _SHA256_HEX_RE.fullmatch(expected_hex.lower()):
            errors.append(f"{ATLAS_CHECKSUMS_FILENAME} missing or malformed SHA-256 for {fname}.")
            continue
        file_path = _is_confined_to_dir(root_resolved / fname, root_resolved)
        if file_path is None or not file_path.is_file():
            errors.append(f"Checksummed file missing or unconfined: {fname}.")
            continue
        actual_hex = hashlib.sha256(file_path.read_bytes()).hexdigest()
        if actual_hex != expected_hex.lower():
            errors.append(f"SHA-256 mismatch for {fname}.")

    return len(errors) == 0, errors


def verify_atlas_pack(atlas_dir: Path | str | None = None) -> dict[str, Any]:
    """Deeply verify a cached BodyParts3D 4.0 atlas pack strictly read-only.

    Checks manifest schema, gzip integrity, exact ``bytes``/``gzipBytes``,
    4-byte alignment of positions/normals/indices, odd-``vertexCount`` 2-byte
    normal padding, finite Float32 coordinates, bounded Uint32 triangle indices,
    optional SHA-256 checksums, and Zero-PHI / symlink confinement.
    """
    target = resolve_atlas_dir(atlas_dir)
    dir_name = target.name or "bodyparts3d"

    report: dict[str, Any] = {
        "valid": False,
        "errors": [],
        "atlas_dir_name": dir_name,
        "manifest_valid": False,
        "chunks_verified": 0,
        "chunks_expected": EXPECTED_CHUNK_COUNT,
        "parts_verified": 0,
        "mesh_count": 0,
        "concepts_verified": 0,
        "concept_count": 0,
        "systems_count": 0,
        "total_vertices": 0,
        "total_triangles": 0,
        "total_gzip_bytes": 0,
        "total_raw_bytes": 0,
        "checksums_verified": False,
        "phi_clean": True,
    }
    errors: list[str] = report["errors"]

    if not target.exists() or not target.is_dir():
        errors.append("Atlas cache directory does not exist.")
        return report

    try:
        root_resolved = target.resolve()
    except (ValueError, OSError, RuntimeError):
        errors.append("Atlas cache directory could not be resolved.")
        return report

    # 1. Zero-PHI and symlink hygiene scan (strictly non-following)
    for entry in sorted(target.rglob("*")):
        rel_name = entry.name
        if entry.is_symlink():
            report["phi_clean"] = False
            errors.append(f"Symlink forbidden inside atlas cache: {rel_name}.")
            continue
        suffixes = {s.lower() for s in entry.suffixes}
        forbidden_hit = suffixes & ATLAS_FORBIDDEN_EXTENSIONS
        if forbidden_hit:
            report["phi_clean"] = False
            errors.append(f"Forbidden PHI/medical file extension {sorted(forbidden_hit)} in atlas cache: {rel_name}.")

    # 2. Load and validate atlas.json
    manifest_path = _is_confined_to_dir(target / ATLAS_MANIFEST_FILENAME, root_resolved)
    if manifest_path is None or not manifest_path.is_file():
        errors.append(f"Missing or unconfined {ATLAS_MANIFEST_FILENAME}.")
        return report

    try:
        if manifest_path.stat().st_size > MAX_MANIFEST_BYTES:
            errors.append(f"{ATLAS_MANIFEST_FILENAME} exceeds maximum allowed size.")
            return report
        manifest = json.loads(
            manifest_path.read_text(encoding="utf-8"),
            parse_constant=_reject_non_finite_json,
        )
    except (OSError, UnicodeDecodeError, ValueError, json.JSONDecodeError) as exc:
        errors.append(f"Failed to parse {ATLAS_MANIFEST_FILENAME}: {exc}")
        return report

    schema_errs = _validate_manifest_structure(manifest)
    if schema_errs:
        errors.extend(schema_errs)
        return report

    chunks_meta: list[Any] = manifest["chunks"]
    parts_meta: list[Any] = manifest["parts"]
    concepts_meta: list[Any] = manifest["concepts"]
    report["chunks_expected"] = len(chunks_meta)
    report["manifest_valid"] = True

    # 3. Verify all declared chunks (gzip magic, gzipBytes, inflated bytes)
    chunk_raw_map: dict[int, bytes] = {}
    total_gzip_bytes = 0
    total_raw_bytes = 0
    for ci, ch in enumerate(chunks_meta):
        fname = f"body-{ci}.bin.gz"
        if not isinstance(ch, dict):
            errors.append(f"Chunk metadata [{ci}] must be an object.")
            continue
        exp_bytes = ch.get("bytes")
        exp_gz_bytes = ch.get("gzipBytes")
        if isinstance(exp_bytes, bool) or not isinstance(exp_bytes, int) or exp_bytes <= 0:
            errors.append(f"Chunk [{ci}] invalid 'bytes' field.")
            continue
        if isinstance(exp_gz_bytes, bool) or not isinstance(exp_gz_bytes, int) or exp_gz_bytes <= 0:
            errors.append(f"Chunk [{ci}] invalid 'gzipBytes' field.")
            continue

        chunk_path = _is_confined_to_dir(target / fname, root_resolved)
        if chunk_path is None or not chunk_path.is_file():
            errors.append(f"Missing or unconfined chunk file {fname}.")
            continue
        try:
            st_size = chunk_path.stat().st_size
            if st_size > MAX_CHUNK_GZIP_BYTES:
                errors.append(f"Chunk {fname} exceeds maximum gzip cap.")
                continue
            gz_bytes = chunk_path.read_bytes()
        except OSError as exc:
            errors.append(f"Unable to read chunk {fname}: {exc}")
            continue

        if len(gz_bytes) != exp_gz_bytes:
            errors.append(f"Chunk {fname} gzipBytes mismatch: expected {exp_gz_bytes}, got {len(gz_bytes)}.")
            continue

        try:
            raw_bytes = _inflate_gzip_bounded(gz_bytes, max_raw_bytes=MAX_CHUNK_RAW_BYTES)
        except (ValueError, zlib.error, OSError) as exc:
            errors.append(f"Chunk {fname} gzip decompression failed: {exc}")
            continue

        if len(raw_bytes) != exp_bytes:
            errors.append(f"Chunk {fname} uncompressed bytes mismatch: expected {exp_bytes}, got {len(raw_bytes)}.")
            continue

        chunk_raw_map[ci] = raw_bytes
        total_gzip_bytes += len(gz_bytes)
        total_raw_bytes += len(raw_bytes)
        report["chunks_verified"] += 1

    report["total_gzip_bytes"] = total_gzip_bytes
    report["total_raw_bytes"] = total_raw_bytes

    # 4-6. Verify concepts, parts, alignment, odd-V zero padding, finite vertices, and bounded indices
    sem = _verify_manifest_parts_and_concepts(manifest, chunk_raw_map)
    errors.extend(sem["errors"])
    parts_ok = sem["parts_verified"]
    concepts_ok = sem["concepts_verified"]
    seen_systems = sem["seen_systems"]
    total_vertices = sem["total_vertices"]
    total_triangles = sem["total_triangles"]

    # 7. Optional checksums.sha256.json verification
    checksums_path = target / ATLAS_CHECKSUMS_FILENAME
    if checksums_path.is_symlink() or checksums_path.exists():
        confined_chk = _is_confined_to_dir(checksums_path, root_resolved)
        if confined_chk is None or not confined_chk.is_file():
            errors.append(f"{ATLAS_CHECKSUMS_FILENAME} is not a confined regular file.")
            report["checksums_verified"] = False
        else:
            expected_files = [ATLAS_MANIFEST_FILENAME] + [f"body-{i}.bin.gz" for i in range(len(chunks_meta))]
            chk_ok, chk_errs = _validate_checksums_file(confined_chk, root_resolved, expected_files)
            report["checksums_verified"] = chk_ok
            errors.extend(chk_errs)

    report["parts_verified"] = parts_ok
    report["mesh_count"] = parts_ok
    report["concepts_verified"] = concepts_ok
    report["concept_count"] = concepts_ok
    report["systems_count"] = len(seen_systems)
    report["total_vertices"] = total_vertices
    report["total_triangles"] = total_triangles
    report["valid"] = (
        len(errors) == 0
        and report["phi_clean"]
        and report["chunks_verified"] == len(chunks_meta)
        and parts_ok == len(parts_meta)
        and concepts_ok == len(concepts_meta)
    )
    return report


def _verify_manifest_parts_and_concepts(
    manifest: dict[str, Any],
    chunk_raw_map: dict[int, bytes],
) -> dict[str, Any]:
    """Verify concept IDs, part metadata, 4-byte alignment, unconditional odd-V 2-byte zero
    padding, finite Float32 vertex coordinates, bounded Uint32 indices, and concept elements.
    """
    chunks_meta: list[Any] = manifest["chunks"]
    parts_meta: list[Any] = manifest["parts"]
    concepts_meta: list[Any] = manifest["concepts"]
    errors: list[str] = []

    # 4. Index concept IDs for part cross-checking
    concept_ids: set[str] = set()
    for idx_c, concept in enumerate(concepts_meta):
        if not isinstance(concept, dict):
            errors.append(f"Concept [{idx_c}] must be an object.")
            continue
        cid = concept.get("id")
        if not isinstance(cid, str) or not cid.strip():
            errors.append(f"Concept [{idx_c}] missing valid string 'id'.")
            continue
        if cid in concept_ids:
            errors.append(f"Duplicate concept id {cid!r}.")
            continue
        concept_ids.add(cid)

    # 5. Verify every part's metadata, 4-byte alignment, odd-V padding, finite positions, and bounded indices
    seen_part_ids: set[str] = set()
    seen_systems: set[str] = set()
    parts_ok = 0
    total_vertices = 0
    total_triangles = 0

    for pi, part in enumerate(parts_meta):
        if not isinstance(part, dict):
            errors.append(f"Part [{pi}] must be an object.")
            continue
        pid = part.get("id")
        if not isinstance(pid, str) or not pid.strip():
            errors.append(f"Part [{pi}] missing valid string 'id'.")
            continue
        if pid in seen_part_ids:
            errors.append(f"Duplicate part id {pid!r}.")
            continue
        seen_part_ids.add(pid)

        part_ok = True
        cid = part.get("conceptId")
        if not isinstance(cid, str) or cid not in concept_ids:
            errors.append(f"Part {pid} references unknown conceptId {cid!r}.")
            part_ok = False

        sys_id = part.get("system")
        if not isinstance(sys_id, str) or sys_id not in ANATOMICAL_SYSTEM_ID_SET:
            errors.append(f"Part {pid} has invalid system {sys_id!r}.")
            part_ok = False
        else:
            seen_systems.add(sys_id)

        ci = part.get("chunk")
        if isinstance(ci, bool) or not isinstance(ci, int) or ci < 0 or ci >= len(chunks_meta):
            errors.append(f"Part {pid} has invalid chunk index {ci!r}.")
            part_ok = False

        bounds = part.get("bounds")
        if (
            not isinstance(bounds, list)
            or len(bounds) != 2
            or not isinstance(bounds[0], list)
            or not isinstance(bounds[1], list)
            or len(bounds[0]) != 3
            or len(bounds[1]) != 3
        ):
            errors.append(f"Part {pid} has malformed 2x3 'bounds'.")
            part_ok = False
        else:
            for axis in range(3):
                bmin = bounds[0][axis]
                bmax = bounds[1][axis]
                if (
                    isinstance(bmin, bool)
                    or isinstance(bmax, bool)
                    or not isinstance(bmin, (int, float))
                    or not isinstance(bmax, (int, float))
                    or not math.isfinite(float(bmin))
                    or not math.isfinite(float(bmax))
                    or float(bmin) > float(bmax)
                ):
                    errors.append(f"Part {pid} has invalid bounds on axis {axis}.")
                    part_ok = False
                    break

        v_cnt = part.get("vertexCount")
        i_cnt = part.get("indexCount")
        pos_off = part.get("positions")
        nrm_off = part.get("normals")
        idx_off = part.get("indices")

        for fname_i, fval in (
            ("vertexCount", v_cnt),
            ("indexCount", i_cnt),
            ("positions", pos_off),
            ("normals", nrm_off),
            ("indices", idx_off),
        ):
            if isinstance(fval, bool) or not isinstance(fval, int) or fval < 0:
                errors.append(f"Part {pid} has invalid integer field {fname_i!r}.")
                part_ok = False

        if not part_ok:
            continue

        assert isinstance(v_cnt, int) and isinstance(i_cnt, int)
        assert isinstance(pos_off, int) and isinstance(nrm_off, int) and isinstance(idx_off, int)
        assert isinstance(ci, int)

        if v_cnt < 3:
            errors.append(f"Part {pid} vertexCount must be >= 3, got {v_cnt}.")
            part_ok = False
        if i_cnt < 3 or (i_cnt % 3) != 0:
            errors.append(f"Part {pid} indexCount must be a positive multiple of 3, got {i_cnt}.")
            part_ok = False

        if (pos_off % 4) != 0 or (nrm_off % 4) != 0 or (idx_off % 4) != 0:
            errors.append(
                f"Part {pid} byte offsets must be 4-byte aligned "
                f"(positions={pos_off}, normals={nrm_off}, indices={idx_off})."
            )
            part_ok = False

        pad_bytes = (v_cnt % 2) * 2
        nrm_end = nrm_off + v_cnt * 6
        if idx_off >= nrm_off and nrm_end + pad_bytes > idx_off:
            errors.append(
                f"Part {pid} normals+padding overlaps indices "
                f"(normals_end={nrm_end}, pad={pad_bytes}, indices={idx_off})."
            )
            part_ok = False

        raw_bytes = chunk_raw_map.get(ci)
        if raw_bytes is None:
            part_ok = False
        elif part_ok:
            pos_end = pos_off + v_cnt * 12
            idx_end = idx_off + i_cnt * 4
            if pos_end > len(raw_bytes) or (nrm_end + pad_bytes) > len(raw_bytes) or idx_end > len(raw_bytes):
                errors.append(f"Part {pid} binary slices exceed chunk body-{ci}.bin.gz length.")
                part_ok = False
            else:
                if pad_bytes == 2:
                    if raw_bytes[nrm_end : nrm_end + 2] != b"\x00\x00":
                        errors.append(f"Part {pid} odd-vertexCount normal padding bytes are non-zero.")
                        part_ok = False

                pos_vals = struct.unpack_from(f"<{v_cnt * 3}f", raw_bytes, pos_off)
                if not math.isfinite(sum(pos_vals)):
                    if not all(math.isfinite(v) for v in pos_vals):
                        errors.append(f"Part {pid} contains non-finite Float32 vertex position.")
                        part_ok = False

                idx_vals = struct.unpack_from(f"<{i_cnt}I", raw_bytes, idx_off)
                if max(idx_vals) >= v_cnt:
                    errors.append(f"Part {pid} contains out-of-range vertex index >= vertexCount ({v_cnt}).")
                    part_ok = False

        if part_ok:
            parts_ok += 1
            total_vertices += v_cnt
            total_triangles += i_cnt // 3

    # 6. Verify concepts reference known parts and have non-empty names
    concepts_ok = 0
    for idx_c, concept in enumerate(concepts_meta):
        if not isinstance(concept, dict):
            continue
        cid = concept.get("id")
        cname = concept.get("name")
        elems = concept.get("elements")
        if not isinstance(cid, str) or not cid.strip():
            continue
        c_ok = True
        if not isinstance(cname, str) or not cname.strip():
            errors.append(f"Concept {cid} missing non-empty 'name'.")
            c_ok = False
        if not isinstance(elems, list) or len(elems) == 0:
            errors.append(f"Concept {cid} must declare non-empty 'elements'.")
            c_ok = False
        else:
            missing_elems = [e for e in elems if not isinstance(e, str) or e not in seen_part_ids]
            if missing_elems:
                errors.append(f"Concept {cid} references unknown part element(s): {missing_elems[:3]}.")
                c_ok = False
        if c_ok:
            concepts_ok += 1

    return {
        "errors": errors,
        "parts_verified": parts_ok,
        "concepts_verified": concepts_ok,
        "seen_systems": seen_systems,
        "total_vertices": total_vertices,
        "total_triangles": total_triangles,
    }


def _validate_base_url(base_url: str | None) -> str:
    url = ATLAS_UPSTREAM_BASE_URL if base_url is None else base_url
    if not isinstance(url, str) or not url.strip():
        raise ValueError("base_url must be a non-empty http:// or https:// URL.")
    if any(ch in url for ch in ("\x00", "\r", "\n")):
        raise ValueError("base_url must not contain NUL or newline characters.")
    cleaned = url.strip()
    parsed = urlsplit(cleaned)
    if parsed.scheme.lower() not in ("http", "https") or not parsed.netloc:
        raise ValueError(f"base_url must use http:// or https:// with a valid host, got {cleaned!r}.")
    if not cleaned.endswith("/"):
        cleaned += "/"
    return cleaned


class _SafeHTTPRedirectHandler(HTTPRedirectHandler):
    """Restrict HTTP 3xx redirects strictly to http:// or https:// with a valid host."""

    def redirect_request(
        self,
        req: Request,
        fp: Any,
        code: int,
        msg: str,
        headers: Any,
        newurl: str,
    ) -> Request | None:
        if any(ch in newurl for ch in ("\x00", "\r", "\n")):
            raise ValueError("Redirect URL contains forbidden control characters.")
        parsed = urlsplit(newurl)
        if parsed.scheme.lower() not in ("http", "https") or not parsed.netloc:
            raise ValueError(
                f"Redirect to non-HTTP(S) URL scheme {parsed.scheme!r} is forbidden."
            )
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def _download_bytes_capped(url: str, *, max_bytes: int, timeout: float) -> bytes:
    parsed = urlsplit(url)
    if parsed.scheme.lower() not in ("http", "https") or not parsed.netloc:
        raise ValueError(f"Download URL must use http:// or https:// with a valid host, got {url!r}.")
    opener = build_opener(_SafeHTTPRedirectHandler())
    req = Request(url, headers={"User-Agent": "human-worldmodel-atlas/1.0"})
    with opener.open(req, timeout=timeout) as resp:  # noqa: S310 - scheme & redirects strictly http/https
        chunks: list[bytes] = []
        total = 0
        while True:
            buf = resp.read(256 * 1024)
            if not buf:
                break
            total += len(buf)
            if total > max_bytes:
                raise ValueError(f"Downloaded payload exceeds safety cap of {max_bytes} bytes.")
            chunks.append(buf)
        return b"".join(chunks)


def _write_checksums_atomic(target: Path, filenames: list[str]) -> str:
    files_hashes: dict[str, str] = {}
    for fname in filenames:
        fpath = target / fname
        files_hashes[fname] = hashlib.sha256(fpath.read_bytes()).hexdigest()
    payload = {
        "schema_version": "1.0.0",
        "dataset_id": ATLAS_DATASET_ID,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "algorithm": "sha256",
        "files": files_hashes,
    }
    tmp_path = target / f".{ATLAS_CHECKSUMS_FILENAME}.{secrets.token_hex(6)}.tmp"
    try:
        tmp_path.write_text(json.dumps(payload, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        os.replace(tmp_path, target / ATLAS_CHECKSUMS_FILENAME)
    finally:
        if tmp_path.exists():
            tmp_path.unlink(missing_ok=True)
    return ATLAS_CHECKSUMS_FILENAME


def fetch_atlas_pack(
    atlas_dir: Path | str | None = None,
    *,
    base_url: str | None = None,
    force: bool = False,
    timeout: float = 60.0,
) -> dict[str, Any]:
    """Download, verify, and atomically cache the CC BY 4.0 BodyParts3D 4.0 atlas pack.

    Stages all downloaded files into unique ``.tmp`` files inside ``atlas_dir``,
    validates JSON schema, gzip magic, ``gzipBytes``, and uncompressed ``bytes``
    before calling ``os.replace()`` so an upstream failure never corrupts an
    already-valid local cache.
    """
    if isinstance(timeout, bool) or not isinstance(timeout, (int, float)) or not math.isfinite(float(timeout)) or float(timeout) <= 0.0:
        raise ValueError(f"timeout must be a finite positive number, got {timeout!r}")
    norm_base = _validate_base_url(base_url)
    target = resolve_atlas_dir(atlas_dir)
    if target.exists() and not target.is_dir():
        raise ValueError(f"Atlas path exists and is not a directory: {target.name}")

    # Short-circuit when a fully verified pack is already cached locally and force=False.
    if not force and target.is_dir() and (target / ATLAS_MANIFEST_FILENAME).is_file():
        existing_ver = verify_atlas_pack(target)
        if existing_ver["valid"]:
            status = inspect_atlas_status(target)
            chunks_cnt = int(existing_ver["chunks_verified"])
            return {
                "fetched": False,
                "skipped": True,
                "atlas_dir_name": target.name or "bodyparts3d",
                "downloaded_files": [],
                "downloaded_count": 0,
                "skipped_count": 1 + chunks_cnt,
                "chunks_count": chunks_cnt,
                "mesh_count": int(existing_ver["mesh_count"]),
                "concept_count": int(existing_ver["concept_count"]),
                "total_bytes": int(status["total_bytes"]),
                "checksums_written": (target / ATLAS_CHECKSUMS_FILENAME).is_file(),
                "checksums_file": ATLAS_CHECKSUMS_FILENAME,
                "attribution_summary": ATLAS_ATTRIBUTION_SUMMARY,
                "verification": existing_ver,
            }

    target.mkdir(parents=True, exist_ok=True)
    staged_pairs: list[tuple[Path, Path, str]] = []
    downloaded_files: list[str] = []
    skipped_count = 0

    try:
        # 1. Fetch & validate atlas.json into a staged .tmp file
        manifest_bytes = _download_bytes_capped(
            f"{norm_base}{ATLAS_MANIFEST_FILENAME}",
            max_bytes=MAX_MANIFEST_BYTES,
            timeout=float(timeout),
        )
        try:
            manifest = json.loads(manifest_bytes.decode("utf-8"), parse_constant=_reject_non_finite_json)
        except (UnicodeDecodeError, ValueError, json.JSONDecodeError) as exc:
            raise ValueError(f"Downloaded {ATLAS_MANIFEST_FILENAME} is not valid JSON: {exc}") from exc

        manifest_errs = _validate_manifest_structure(manifest)
        if manifest_errs:
            raise ValueError(f"Downloaded {ATLAS_MANIFEST_FILENAME} failed schema check: {manifest_errs[0]}")

        manifest_tmp = target / f".{ATLAS_MANIFEST_FILENAME}.{secrets.token_hex(6)}.tmp"
        manifest_tmp.write_bytes(manifest_bytes)
        staged_pairs.append((manifest_tmp, target / ATLAS_MANIFEST_FILENAME, ATLAS_MANIFEST_FILENAME))
        downloaded_files.append(ATLAS_MANIFEST_FILENAME)

        chunks_meta: list[dict[str, Any]] = manifest["chunks"]
        root_resolved = target.resolve()
        chunk_raw_map: dict[int, bytes] = {}

        # 2. Fetch & validate every chunk body-{ci}.bin.gz into staged .tmp files
        for ci, ch in enumerate(chunks_meta):
            if not isinstance(ch, dict):
                raise ValueError(f"Manifest chunk [{ci}] metadata is malformed.")
            exp_bytes = ch.get("bytes")
            exp_gz_bytes = ch.get("gzipBytes")
            if (
                isinstance(exp_bytes, bool)
                or not isinstance(exp_bytes, int)
                or exp_bytes <= 0
                or isinstance(exp_gz_bytes, bool)
                or not isinstance(exp_gz_bytes, int)
                or exp_gz_bytes <= 0
            ):
                raise ValueError(f"Manifest chunk [{ci}] has invalid bytes/gzipBytes metadata.")

            # Always construct local filename strictly from canonical index (never trust manifest path strings)
            fname = f"body-{ci}.bin.gz"
            final_chunk_path = target / fname

            # Reuse already-valid local chunk when force=False
            if not force:
                confined = _is_confined_to_dir(final_chunk_path, root_resolved)
                if confined is not None and confined.is_file():
                    try:
                        existing_gz = confined.read_bytes()
                        if len(existing_gz) == exp_gz_bytes:
                            existing_raw = _inflate_gzip_bounded(existing_gz, max_raw_bytes=MAX_CHUNK_RAW_BYTES)
                            if len(existing_raw) == exp_bytes:
                                chunk_raw_map[ci] = existing_raw
                                skipped_count += 1
                                continue
                    except (OSError, ValueError, zlib.error):
                        pass

            gz_bytes = _download_bytes_capped(
                f"{norm_base}{fname}",
                max_bytes=MAX_CHUNK_GZIP_BYTES,
                timeout=float(timeout),
            )
            if len(gz_bytes) != exp_gz_bytes:
                raise ValueError(
                    f"Downloaded chunk {fname} gzipBytes mismatch: expected {exp_gz_bytes}, got {len(gz_bytes)}."
                )
            raw_bytes = _inflate_gzip_bounded(gz_bytes, max_raw_bytes=MAX_CHUNK_RAW_BYTES)
            if len(raw_bytes) != exp_bytes:
                raise ValueError(
                    f"Downloaded chunk {fname} uncompressed bytes mismatch: expected {exp_bytes}, got {len(raw_bytes)}."
                )

            chunk_raw_map[ci] = raw_bytes
            chunk_tmp = target / f".{fname}.{secrets.token_hex(6)}.tmp"
            chunk_tmp.write_bytes(gz_bytes)
            staged_pairs.append((chunk_tmp, final_chunk_path, fname))
            downloaded_files.append(fname)

        # 2.5 Full pre-replace semantic & binary geometry verification so corrupt upstream
        # packs NEVER overwrite an existing valid local cache.
        sem_check = _verify_manifest_parts_and_concepts(manifest, chunk_raw_map)
        chunk_raw_map.clear()
        if (
            sem_check["errors"]
            or sem_check["parts_verified"] != len(manifest["parts"])
            or sem_check["concepts_verified"] != len(manifest["concepts"])
        ):
            err_list = sem_check["errors"] or ["Manifest part/concept counts failed verification."]
            raise ValueError(
                f"Fetched atlas pack failed verification ({len(err_list)} error(s)): "
                + "; ".join(err_list[:3])
            )

        # 3. Atomically promote all validated files into final paths
        for tmp_path, final_path, _fname in staged_pairs:
            os.replace(tmp_path, final_path)

        # 4. Atomically write SHA-256 checksums manifest
        all_files = [ATLAS_MANIFEST_FILENAME] + [f"body-{i}.bin.gz" for i in range(len(chunks_meta))]
        _write_checksums_atomic(target, all_files)

        # 5. Final end-to-end verification (including checksums & Zero-PHI hygiene)
        verification = verify_atlas_pack(target)
        if not verification["valid"]:
            raise ValueError(
                f"Fetched atlas pack failed verification ({len(verification['errors'])} error(s)): "
                + "; ".join(verification["errors"][:3])
            )
        status = inspect_atlas_status(target)
        return {
            "fetched": len(downloaded_files) > 0,
            "skipped": len(downloaded_files) == 0,
            "atlas_dir_name": target.name or "bodyparts3d",
            "downloaded_files": downloaded_files,
            "downloaded_count": len(downloaded_files),
            "skipped_count": skipped_count,
            "chunks_count": len(chunks_meta),
            "mesh_count": int(verification["mesh_count"]),
            "concept_count": int(verification["concept_count"]),
            "total_bytes": int(status["total_bytes"]),
            "checksums_written": True,
            "checksums_file": ATLAS_CHECKSUMS_FILENAME,
            "attribution_summary": ATLAS_ATTRIBUTION_SUMMARY,
            "verification": verification,
        }
    finally:
        for tmp_path, _final_path, _fname in staged_pairs:
            if tmp_path.exists():
                tmp_path.unlink(missing_ok=True)


# ---------------------------------------------------------------------------
# Offline Synthetic BodyParts3D-Format Test Pack Builder
# ---------------------------------------------------------------------------

def _make_primitive_mesh(
    kind: str,
    center: tuple[float, float, float],
    radii: tuple[float, float, float],
) -> tuple[list[tuple[float, float, float]], list[tuple[float, float, float]], list[int]]:
    """Generate clean closed 3D polyhedra with exact odd (V=5, V=7) or even (V=6, V=8) vertex counts."""
    cx, cy, cz = center
    rx, ry, rz = radii

    if kind == "pyramid5":
        # V = 5 (odd -> exercises 2-byte zero normal padding), 6 triangles (18 indices)
        local_v = [
            (-1.0, -1.0, -1.0),
            (1.0, -1.0, -1.0),
            (1.0, -1.0, 1.0),
            (-1.0, -1.0, 1.0),
            (0.0, 1.0, 0.0),
        ]
        indices = [
            0, 2, 1, 0, 3, 2,  # base
            0, 1, 4,
            1, 2, 4,
            2, 3, 4,
            3, 0, 4,
        ]
    elif kind == "bipyramid7":
        # V = 7 (odd -> exercises 2-byte zero normal padding), 10 triangles (30 indices)
        local_v = [(0.0, 1.0, 0.0), (0.0, -1.0, 0.0)]
        for k in range(5):
            ang = 2.0 * math.pi * k / 5.0
            local_v.append((math.cos(ang), 0.0, math.sin(ang)))
        indices = []
        for k in range(5):
            curr = 2 + k
            nxt = 2 + ((k + 1) % 5)
            indices.extend([0, nxt, curr])
            indices.extend([1, curr, nxt])
    elif kind == "octahedron6":
        # V = 6 (even), 8 triangles (24 indices)
        local_v = [
            (0.0, 1.0, 0.0),
            (0.0, -1.0, 0.0),
            (1.0, 0.0, 0.0),
            (0.0, 0.0, 1.0),
            (-1.0, 0.0, 0.0),
            (0.0, 0.0, -1.0),
        ]
        indices = [
            0, 3, 2, 0, 4, 3, 0, 5, 4, 0, 2, 5,
            1, 2, 3, 1, 3, 4, 1, 4, 5, 1, 5, 2,
        ]
    else:
        # "box8": V = 8 (even), 12 triangles (36 indices)
        local_v = [
            (-1.0, -1.0, -1.0),
            (1.0, -1.0, -1.0),
            (1.0, 1.0, -1.0),
            (-1.0, 1.0, -1.0),
            (-1.0, -1.0, 1.0),
            (1.0, -1.0, 1.0),
            (1.0, 1.0, 1.0),
            (-1.0, 1.0, 1.0),
        ]
        indices = [
            0, 2, 1, 0, 3, 2,  # -Z
            4, 5, 6, 4, 6, 7,  # +Z
            0, 1, 5, 0, 5, 4,  # -Y
            3, 7, 6, 3, 6, 2,  # +Y
            0, 4, 7, 0, 7, 3,  # -X
            1, 2, 6, 1, 6, 5,  # +X
        ]

    positions: list[tuple[float, float, float]] = []
    normals: list[tuple[float, float, float]] = []
    for lx, ly, lz in local_v:
        positions.append((cx + lx * rx, cy + ly * ry, cz + lz * rz))
        mag = math.sqrt(lx * lx + ly * ly + lz * lz) or 1.0
        normals.append((lx / mag, ly / mag, lz / mag))
    return positions, normals, indices


def build_synthetic_test_atlas(target_dir: Path) -> dict[str, Any]:
    """Build a compact, 100% spec-compliant offline BodyParts3D 4.0 test atlas pack.

    Generates 18 anatomical parts spanning all 15 canonical anatomical systems
    (including both odd and even ``vertexCount`` parts to exercise 2-byte zero
    normal padding), 23 FMA concepts with multi-element partonomy relationships,
    ``body-0.bin.gz``, ``atlas.json``, and ``checksums.sha256.json`` in
    BodyParts3D's native Y-up meter frame (soles at ``Y = 0``, height ``1.73 m``).
    """
    target = Path(target_dir).expanduser().resolve()
    target.mkdir(parents=True, exist_ok=True)

    # (part_id, concept_id, concept_name, system, primitive, center_m, radii_m)
    part_specs: list[tuple[str, str, str, str, str, tuple[float, float, float], tuple[float, float, float]]] = [
        ("SYN0001", "FMA7088", "heart", "cardiac", "bipyramid7", (0.03, 1.24, 0.05), (0.055, 0.065, 0.050)),
        ("SYN0002", "FMA7197", "liver", "digestive", "bipyramid7", (-0.08, 1.11, 0.03), (0.085, 0.055, 0.065)),
        ("SYN0003", "FMA50801", "brain", "nervous", "octahedron6", (0.00, 1.63, 0.00), (0.075, 0.070, 0.090)),
        ("SYN0004", "FMA24475", "left femur", "skeletal", "box8", (0.10, 0.68, 0.00), (0.025, 0.210, 0.025)),
        ("SYN0005", "FMA24474", "right femur", "skeletal", "pyramid5", (-0.10, 0.68, 0.00), (0.025, 0.210, 0.025)),
        ("SYN0006", "FMA13075", "fourth lumbar vertebra", "skeletal", "box8", (0.00, 1.01, -0.05), (0.032, 0.018, 0.028)),
        ("SYN0007", "FMA22428", "quadriceps femoris", "muscular", "bipyramid7", (0.10, 0.68, 0.04), (0.050, 0.180, 0.045)),
        ("SYN0008", "FMA3734", "aorta", "arterial", "pyramid5", (0.01, 1.18, -0.01), (0.016, 0.180, 0.016)),
        ("SYN0009", "FMA10951", "inferior vena cava", "venous", "pyramid5", (-0.02, 1.12, -0.01), (0.015, 0.160, 0.015)),
        ("SYN0010", "FMA7310", "left lung", "respiratory", "octahedron6", (0.09, 1.28, 0.01), (0.065, 0.110, 0.075)),
        ("SYN0011", "FMA7309", "right lung", "respiratory", "octahedron6", (-0.09, 1.28, 0.01), (0.070, 0.115, 0.075)),
        ("SYN0012", "FMA7203", "kidney", "urinary", "bipyramid7", (0.06, 1.07, -0.04), (0.032, 0.055, 0.025)),
        ("SYN0013", "FMA7196", "spleen", "lymphatic", "pyramid5", (0.10, 1.13, -0.02), (0.035, 0.045, 0.030)),
        ("SYN0014", "FMA9604", "adrenal gland", "endocrine", "pyramid5", (0.06, 1.14, -0.04), (0.018, 0.015, 0.014)),
        ("SYN0015", "FMA9600", "prostate", "reproductive", "octahedron6", (0.00, 0.87, 0.02), (0.022, 0.018, 0.020)),
        ("SYN0016", "FMA12515", "left eyeball", "sensory", "octahedron6", (0.032, 1.60, 0.085), (0.012, 0.012, 0.012)),
        (
            "SYN0017",
            "FMA16036",
            "intervertebral disk of fourth lumbar vertebra",
            "connective",
            "bipyramid7",
            (0.00, 0.99, -0.05),
            (0.026, 0.007, 0.022),
        ),
        ("SYN0018", "FMA7163", "skin", "integumentary", "box8", (0.00, 0.865, 0.00), (0.240, 0.865, 0.140)),
    ]

    raw_buf = bytearray()
    parts_json: list[dict[str, Any]] = []
    concepts_json: list[dict[str, Any]] = []
    total_triangles = 0

    for pid, cid, cname, system_id, prim_kind, center, radii in part_specs:
        positions, normals, indices = _make_primitive_mesh(prim_kind, center, radii)
        v_cnt = len(positions)
        i_cnt = len(indices)
        total_triangles += i_cnt // 3

        assert len(raw_buf) % 4 == 0
        pos_off = len(raw_buf)
        for px, py, pz in positions:
            raw_buf.extend(struct.pack("<3f", px, py, pz))

        nrm_off = len(raw_buf)
        assert nrm_off % 4 == 0
        for nx, ny, nz in normals:
            qx = max(-32767, min(32767, int(round(nx * 32767.0))))
            qy = max(-32767, min(32767, int(round(ny * 32767.0))))
            qz = max(-32767, min(32767, int(round(nz * 32767.0))))
            raw_buf.extend(struct.pack("<3h", qx, qy, qz))

        if v_cnt % 2 == 1:
            raw_buf.extend(b"\x00\x00")

        idx_off = len(raw_buf)
        assert idx_off % 4 == 0
        raw_buf.extend(struct.pack(f"<{i_cnt}I", *indices))

        xs = [p[0] for p in positions]
        ys = [p[1] for p in positions]
        zs = [p[2] for p in positions]
        bounds = [
            [round(min(xs), 6), round(min(ys), 6), round(min(zs), 6)],
            [round(max(xs), 6), round(max(ys), 6), round(max(zs), 6)],
        ]

        parts_json.append(
            {
                "id": pid,
                "conceptId": cid,
                "system": system_id,
                "chunk": 0,
                "positions": pos_off,
                "normals": nrm_off,
                "indices": idx_off,
                "vertexCount": v_cnt,
                "indexCount": i_cnt,
                "bounds": bounds,
            }
        )
        concepts_json.append(
            {
                "id": cid,
                "name": cname,
                "elements": [pid],
            }
        )

    # Multi-element transitive FMA partonomy concepts
    concepts_json.extend(
        [
            {"id": "FMA9611", "name": "femur", "elements": ["SYN0004", "SYN0005"]},
            {"id": "FMA7195", "name": "lung", "elements": ["SYN0010", "SYN0011"]},
            {"id": "FMA16203", "name": "lumbar vertebral column", "elements": ["SYN0006", "SYN0017"]},
            {"id": "FMA7161", "name": "cardiovascular system", "elements": ["SYN0001", "SYN0008", "SYN0009"]},
            {"id": "FMA62955", "name": "anatomical entity", "elements": [p["id"] for p in parts_json]},
        ]
    )

    raw_bytes = bytes(raw_buf)
    gz_bytes = gzip.compress(raw_bytes, compresslevel=6, mtime=0)
    chunk_fname = "body-0.bin.gz"
    (target / chunk_fname).write_bytes(gz_bytes)

    manifest = {
        "version": f"{ATLAS_VERSION} (Synthetic Test Pack)",
        "dataset": ATLAS_DATASET_ID,
        "license": ATLAS_LICENSE,
        "units": "meters",
        "coordinateFrame": "y_up_anterior_z_left_x",
        "chunks": [
            {
                "index": 0,
                "file": "body-0.bin",
                "gzip": chunk_fname,
                "bytes": len(raw_bytes),
                "gzipBytes": len(gz_bytes),
                "parts": len(parts_json),
            }
        ],
        "parts": parts_json,
        "concepts": concepts_json,
    }
    (target / ATLAS_MANIFEST_FILENAME).write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    _write_checksums_atomic(target, [ATLAS_MANIFEST_FILENAME, chunk_fname])

    verification = verify_atlas_pack(target)
    if not verification["valid"]:  # pragma: no cover - invariant guard
        raise RuntimeError(f"Synthetic test atlas failed self-verification: {verification['errors']}")

    return {
        "atlas_dir_name": target.name or "synthetic_atlas",
        "parts_count": len(parts_json),
        "concepts_count": len(concepts_json),
        "systems_count": len({p["system"] for p in parts_json}),
        "chunks_count": 1,
        "triangles": total_triangles,
        "verification": verification,
    }


__all__ = [
    "ANATOMICAL_SYSTEM_IDS",
    "ANATOMICAL_SYSTEM_ID_SET",
    "ATLAS_ATTRIBUTION_SUMMARY",
    "ATLAS_CHECKSUMS_FILENAME",
    "ATLAS_DATASET_ID",
    "ATLAS_FORBIDDEN_EXTENSIONS",
    "ATLAS_LICENSE",
    "ATLAS_MANIFEST_FILENAME",
    "ATLAS_UPSTREAM_BASE_URL",
    "ATLAS_UPSTREAM_COMMIT",
    "ATLAS_VERSION",
    "DEFAULT_ATLAS_SUBDIR",
    "EXPECTED_CHUNK_COUNT",
    "FMA_TO_SLOT_ID",
    "MAX_CHUNK_GZIP_BYTES",
    "MAX_CHUNK_RAW_BYTES",
    "MAX_MANIFEST_BYTES",
    "TOTALSEGMENTATOR_AND_SLOT_TO_FMA",
    "build_synthetic_test_atlas",
    "fetch_atlas_pack",
    "inspect_atlas_status",
    "resolve_atlas_dir",
    "resolve_organ_fma_and_slot",
    "validate_chunk_index",
    "verify_atlas_pack",
]
