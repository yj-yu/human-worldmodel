"""Independent numerical checks for PIONEER 2 dynamics. Requires SciPy."""

from __future__ import annotations

import numpy as np

from human_worldmodel.trials import pioneer, response

CHECK_DAYS = (0, 1, 6, 54, 55, 56, 57, 58, 61, 181, 363)
TIMES = np.array(
    [0, 0.1, 0.499999, 0.5, 0.500001, 0.75, 1.0, 2.0, 4.0, 6.0, 12.0, 23.0, 24.0]
)


def finite_plasma(p, switch):
    """Iterate an augmented matrix exponential between oral inputs.

    Compare depot, both compartments and integrated concentration at
    each requested time against the finite impulse sum. Retain the
    entire state across midnight, clearing only the daily AUC.
    """
    from scipy.linalg import expm

    cl, vc, vp, ka = (p[k][0] for k in ("cl", "vc", "vp", "ka"))
    m = np.array(
        [
            [-ka, 0, 0, 0],
            [ka, -(cl + 6.34) / vc, 6.34 / vp, 0],
            [0, 6.34 / vc, -6.34 / vp, 0],
            [0, 1000 / vc, 0, 0],
        ]
    )
    # The dose sits outside the absorbed depot until hour 0.5.
    t1, t2 = expm(m * 0.5), expm(m * 23.5)
    history = np.zeros(4)
    worst = 0.0
    for day in range(364):
        dose = np.array([10.0 if day < 56 or not switch else 25.0, 0, 0, 0])
        after = t1 @ history + dose
        if day in CHECK_DAYS:
            expected = np.array(
                [
                    expm(m * t) @ history + dose
                    if t < 0.5
                    else expm(m * (t - 0.5)) @ after
                    for t in TIMES
                ]
            )
            actual = pioneer.plasma_day(p, day, TIMES, switch=switch)
            values = np.column_stack(
                [actual[k][0] for k in ("depot", "central", "peripheral", "auc")]
            )
            np.testing.assert_allclose(expected, values, atol=1e-8, rtol=1e-9)
            np.testing.assert_allclose(
                actual["plasma"][0], 1000 * expected[:, 1] / vc, atol=1e-9, rtol=1e-9
            )
            worst = max(worst, float(np.max(abs(values - expected))))
        history = t2 @ after
        history[-1] = 0
    return worst


def concentrations(p, switch):
    """Integrate absolute fasting and glycated hemoglobin in two arms."""
    from scipy.integrate import solve_ivp

    base = p["baseline"][0]
    state = np.tile([base, p["a1c"][0]], 2)
    worst = 0.0
    previous = 0
    for week in (1, 7.9, 8, 8.01, 9, 26, 52):
        amount = 25 if previous >= 8 and switch else 10
        auc = 1000 * amount / (p["cl"][0] * 0.45091)
        effect = p["gmax"][0] * auc / (703 + auc)

        def rhs(t, v, eff=effect):
            f, h, g, u = v
            return [
                0.0407 * (base - f),
                p["kh"][0] * (0.466 * f + 3.99 - h),
                0.0407 * (base - g * (1 + eff)),
                p["kh"][0] * (0.466 * g + 3.99 - u),
            ]

        sol = solve_ivp(
            rhs,
            (168 * previous, 168 * week),
            state,
            method="DOP853",
            rtol=1e-12,
            atol=1e-13,
        )
        if not sol.success:
            raise ValueError("Integration failed")
        state = sol.y[:, -1]
        previous = week
        result = pioneer.change(p, week, switch=switch)
        expected = state[2:] - state[:2]
        actual = np.array([result["delta_fpg"][0] / 18.0156, result["delta_a1c"][0]])
        np.testing.assert_allclose(actual, expected, atol=2e-8, rtol=1e-9)
        worst = max(worst, float(np.max(abs(actual - expected))))
    return worst


def compare():
    extremes = []
    for age, female, a1c, fpg, duration, bmi, egfr in [
        (58, False, 8.1, 165, 7, 30, 85),
        (73, True, 8.8, 215, 15, 38, 61),
        (39, True, 7.3, 116, 2, 23, 127),
    ]:
        q = response.profile(
            age=age,
            female=female,
            bmi=bmi,
            egfr=egfr,
            duration=duration,
            fpg=fpg,
            a1c=a1c,
        )
        p = response.parameters(q, variable=False, background="metformin")
        for switch in (False, True):
            extremes.append([finite_plasma(p, switch), concentrations(p, switch)])
    return np.max(extremes, axis=0)


if __name__ == "__main__":
    print("Max absolute numerical differences", *compare())
