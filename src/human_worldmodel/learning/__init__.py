"""Learnable Hybrid Physics-Informed Human World Model package.

Combines the mechanistic 9-BioPlugin core f_phys(s_t, a_t) with trainable N-of-1 residual
learners (Bayesian Ridge RLS & 3-member AdamW Deep Ensemble MLP) and Adaptive Conformal
Prediction (ACI) for finite-sample uncertainty calibration.
"""

from human_worldmodel.learning.conformal import AdaptiveConformalCalibrator, MetricConformalState
from human_worldmodel.learning.dataset import (
    DatasetSplit,
    LongitudinalDataset,
    PHENOTYPE_PROFILES,
    PREDICTION_TARGET_METRICS,
    StateTransition,
    TARGET_METRIC_NAMES,
    apply_target_vector,
    build_dataset_from_records,
    build_dataset_from_twin_store,
    extract_target_vector,
    generate_synthetic_subject_episodes,
)
from human_worldmodel.learning.residual_model import (
    FEATURE_NAMES,
    RESIDUAL_SOFT_CAPS,
    BayesianRidgeRLSResidualModel,
    EnsembleMLPResidualModel,
    FeatureStandardizer,
    raw_state_action_features,
)
from human_worldmodel.learning.trainer import (
    WORLD_MODEL_LEARN_NOTICE,
    ForecastStep,
    HybridWorldModelPredictor,
    MetricEvalSummary,
    PredictedMetricDetail,
    TrainingReport,
    WorldModelTrainer,
)

__all__ = [
    "AdaptiveConformalCalibrator",
    "BayesianRidgeRLSResidualModel",
    "DatasetSplit",
    "EnsembleMLPResidualModel",
    "FEATURE_NAMES",
    "FeatureStandardizer",
    "ForecastStep",
    "HybridWorldModelPredictor",
    "LongitudinalDataset",
    "MetricConformalState",
    "MetricEvalSummary",
    "PHENOTYPE_PROFILES",
    "PREDICTION_TARGET_METRICS",
    "PredictedMetricDetail",
    "RESIDUAL_SOFT_CAPS",
    "StateTransition",
    "TARGET_METRIC_NAMES",
    "TrainingReport",
    "WORLD_MODEL_LEARN_NOTICE",
    "WorldModelTrainer",
    "apply_target_vector",
    "build_dataset_from_records",
    "build_dataset_from_twin_store",
    "extract_target_vector",
    "generate_synthetic_subject_episodes",
    "raw_state_action_features",
]
