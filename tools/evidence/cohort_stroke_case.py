"""Population reproduction checks agreed before opening the IST release."""

from __future__ import annotations

import numpy as np

from human_worldmodel.trials import stroke as s
from human_worldmodel.trials import stroke_population as population

SIZE = 65536
PAIRS = (
    ("age75", "female"),
    ("age75", "af"),
    ("female", "af"),
    ("af", "impaired"),
    ("sbp180", "impaired"),
    ("delay24", "waking"),
    ("aspirin_before", "af"),
    ("impaired", "visible"),
    ("arm", "leg"),
    ("face", "arm"),
    ("language", "arm"),
    ("visual", "spatial"),
    ("impaired", "leg"),
    ("leg", "visible"),
    ("unknown_face", "impaired"),
    ("impaired", "language"),
)


def moments(x):
    flags = {
        "age75": x[:, 0] >= 75,
        "female": x[:, 1] == 1,
        "af": x[:, 7] == 1,
        "sbp180": x[:, 2] >= 180,
        "delay24": x[:, 3] >= 24,
        "waking": x[:, 4] == 1,
        "aspirin_before": x[:, 5] == 1,
        "impaired": x[:, 8] >= 1,
        "visible": x[:, 9] == 2,
        "face": x[:, 10] == 1,
        "arm": x[:, 11] == 1,
        "leg": x[:, 12] == 1,
        "language": x[:, 13] == 1,
        "visual": x[:, 14] == 1,
        "spatial": x[:, 15] == 1,
        "unknown_face": x[:, 10] == 2,
    }
    flags2 = {f"{a}+{b}": flags[a] & flags[b] for a, b in PAIRS}
    return {
        "marginal": {k: float(v.mean()) for k, v in flags.items()},
        "joint": {k: float(v.mean()) for k, v in flags2.items()},
    }


def shuffle(x):
    """Keep age and sex paired and break other within-person links."""
    rng = np.random.default_rng(population.SEED + 781)
    out = x.copy()
    for j in range(2, x.shape[1]):
        rng.shuffle(out[:, j])
    return out


def simulated(model, sampler, n=SIZE):
    draw = population.generate(sampler, n)
    a, h = population.randomized(population.SEED, n).T
    stats = {}
    for key, x in [("generated", draw), ("shuffled", shuffle(draw))]:
        state = s.forward(model, x, a, h)
        stats[key] = {
            **moments(x),
            "states": state.mean(axis=0).tolist(),
            "adverse": float(np.mean(state[:, :3].sum(axis=1))),
            "sd": float(np.std(state[:, :3].sum(axis=1))),
        }
    return stats


def evaluate(observed, sim):
    result = {"held": moments(observed)}
    for key in ["generated", "shuffled"]:
        point = {}
        for name in ("marginal", "joint"):
            d = [sim[key][name][k] - v for k, v in result["held"][name].items()]
            point[name] = {
                "rmse": float(np.sqrt(np.mean(np.square(d)))),
                "max_error": float(np.max(np.abs(d))),
            }
        result[key] = point
    return result
