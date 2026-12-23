"""Certified limits on a group mean of volume divided by average flow.

See FLOW_TIME_PLAN.md. All certificate checks use standard library fractions.
No random search, subjects, downloads, solver tolerances or fits at runtime.
"""

from __future__ import annotations

import argparse
import json
from fractions import Fraction as F
from itertools import pairwise
from math import comb
from pathlib import Path

if __package__:
    from .flow_moments import THAKUR
else:
    from flow_moments import THAKUR

OUT = Path(__file__).with_name("flow_time_results.json")
N = THAKUR["n"]
MV = F(THAKUR["v"])
MQ = F(THAKUR["avg"]["y"])
SV = F(THAKUR["sv"])
SQ = F(THAKUR["avg"]["sy"])
RHO = F(THAKUR["avg"]["vy"])
BESSEL = F(N - 1, N)
V_MIN, V_MAX, Q_MIN, Q_MAX = map(F, (150, 1182, 3, 18))

# Each vector is ordered as 1, X, Y, X², XY, Y². The constants have
# been moved outward by 10^-7 s before exact verification.
COEFFICIENTS = {
    (
        False,
        1,
    ): "44.43035122498 10.78674227126 -12.65062478348 -0.43021421735 -1.88183694023 1.85323572547",
    (
        False,
        -1,
    ): "45.32671759945 12.22948536494 -16.17031088568 1.27277110758 -7.39795577929 8.54052152407",
    (
        True,
        1,
    ): "44.43921845497 10.77502839822 -12.62343794881 -0.4351442064 -1.83645007202 1.78638024165",
    (
        True,
        -1,
    ): "45.42594875006 12.60642972742 -17.10269877759 1.59296381824 -8.91162910153 10.38395765226",
}
# Candidate support in unscaled physical units from a numerical search.
# All weights will be solved afresh by exact rational elimination.
SUPPORT = {
    1: [
        ("311.561328279", "18"),
        ("150", "5.33931099313"),
        ("311.571212847", "18"),
        ("462.128085808", "9.27598346298"),
        ("462.123640812", "9.27604480960"),
        ("462.135173915", "9.27612570188"),
    ],
    -1: [
        ("485.847408917", "3"),
        ("485.841171415", "3"),
        ("1113.65373944", "18"),
        ("397.961671394", "10.1279291239"),
        ("1113.66103648", "18"),
        ("397.950518632", "10.1278425910"),
    ],
}


def add(*terms):
    """Polynomial coefficients in ascending powers of physical Q."""
    result = [F(0)] * max(map(len, terms))
    for term in terms:
        for i, x in enumerate(term):
            result[i] += x
    return tuple(result)


def scale(p, factor):
    return tuple(x * factor for x in p)


def times(a, b):
    c = [F(0)] * (len(a) + len(b) - 1)
    for i, x in enumerate(a):
        for j, y in enumerate(b):
            c[i + j] += x * y
    return tuple(c)


def bernstein(p, lo, hi):
    """Power basis to Bernstein coefficients on [lo, hi]."""
    n = len(p) - 1
    # Substitute q = lo + t(hi-lo).
    h = [
        (hi - lo) ** i * sum(p[j] * comb(j, i) * lo ** (j - i) for j in range(i, n + 1))
        for i in range(n + 1)
    ]
    # On [0,1], t**i is sum over k>=i of B_k^n(t)*C(k,i)/C(n,i).
    return tuple(
        sum(h[i] * F(comb(k, i), comb(n, i)) for i in range(k + 1))
        for k in range(n + 1)
    )


def halves(row):
    """Exact midpoint subdivision by de Casteljau."""
    left, right = [], []
    while row:
        left.append(row[0])
        right.append(row[-1])
        row = tuple((a + b) / 2 for a, b in pairwise(row))
    return tuple(left), tuple(right[::-1])


def verify_segments(rows, depth=0):
    """Three possible sufficient conditions on each closed interval."""

    def nonnegative(row):
        return min(row) >= 0

    disc, dl, vl, dh, vh = rows
    if (
        nonnegative(disc)
        or (nonnegative(dl) and nonnegative(vl))
        or (nonnegative(dh) and nonnegative(vh))
    ):
        return 1, depth
    if depth >= 40:
        raise ValueError("Envelope not certified")
    a, b = zip(*(halves(r) for r in rows))
    nl, dl = verify_segments(a, depth + 1)
    nr, dr = verify_segments(b, depth + 1)
    return nl + nr, max(dl, dr)


def box(wide):
    w = F(1, 2) if wide else F(0)
    return V_MIN - w, V_MAX + w, Q_MIN - w, Q_MAX + w


def poly(coefs, sign):
    """A X² + B X + C = sign * [V - Q P(X,Y)] in transformed volume."""
    a, b, c, d, e, f = coefs
    q = (F(0), F(1))
    y = (-MQ / SQ, 1 / SQ)
    return (
        scale(q, -sign * d),
        scale(add((SV,), times(q, add((-b,), scale(y, -e)))), sign),
        scale(
            add((MV,), times(q, add((-a,), scale(y, -c), scale(times(y, y), -f)))), sign
        ),
    )


def certify(coefs, sign, wide=False):
    """Verify a global minorant (+1) or majorant (-1) of V/Q."""
    v0, v1, q0, q1 = box(wide)
    if sign not in (-1, 1) or q0 <= 0 or -sign * coefs[3] <= 0:
        raise ValueError("Expected a convex residual")
    x0, x1 = (v0 - MV) / SV, (v1 - MV) / SV
    a, b, c = poly(coefs, sign)

    def at(x):
        return add(scale(a, x * x), scale(b, x), c)

    # 4AC-B² >= 0 certifies all X. If the vertex lies outside [x0,x1],
    # only the value at the nearer endpoint needs to be nonnegative.
    tests = [
        add(scale(times(a, c), 4), scale(times(b, b), -1)),
        add(scale(a, 2 * x0), b),
        at(x0),
        add(scale(a, -2 * x1), scale(b, -1)),
        at(x1),
    ]
    count, depth = verify_segments([bernstein(p, q0, q1) for p in tests])
    return {"intervals": count, "depth": depth}


def coefficients(wide, sign):
    return tuple(map(F, COEFFICIENTS[wide, sign].split()))


def features(v, q):
    x = (v - MV) / SV
    y = (q - MQ) / SQ
    return F(1), x, y, x * x, x * y, y * y


def dot(a, b):
    return sum(x * y for x, y in zip(a, b, strict=True))


def target(k=BESSEL):
    return F(1), F(0), F(0), k, k * RHO, k


def inverse(matrix):
    n = len(matrix)
    rows = [list(row) + [F(i == j) for j in range(n)] for i, row in enumerate(matrix)]
    for i in range(n):
        pivot = next(k for k in range(i, n) if rows[k][i])
        rows[i], rows[pivot] = rows[pivot], rows[i]
        rows[i] = [x / rows[i][i] for x in rows[i]]
        for j in range(n):
            if i != j:
                rows[j] = [x - rows[j][i] * y for x, y in zip(rows[j], rows[i])]
    return tuple(tuple(row[n:]) for row in rows)


def relaxed(sign):
    """Six columns, six moment constraints. Ignore atom count and endpoint mass."""
    points = [(F(v), F(q)) for v, q in SUPPORT[sign]]
    if not all(V_MIN <= v <= V_MAX and Q_MIN <= q <= Q_MAX for v, q in points):
        raise ValueError("Outside support")
    f = [features(*p) for p in points]
    p = tuple(dot(row, target()) for row in inverse(list(zip(*f))))
    if min(p) <= 0 or tuple(dot(row, p) for row in zip(*f)) != target():
        raise ValueError("Not a moment witness")
    return p, dot([v / q for v, q in points], p)


# Constructed certificates, not observations. Indices into a flattened
# (X0,Y0,X1,Y1,...) vector identify the five freely perturbed coordinates.
GROUPS = {
    1: (
        [1, 2, 4, 5, 6],
        [
            (96, "150", "5.3723014452024"),
            (66, "321.7847967115786", "18"),
            (836, "459.2729258497678", "9.2518607403994"),
            (1, "158.0374066299808", "3"),
            (1, "1182", "8.7034822866783"),
        ],
    ),
    -1: (
        [0, 2, 4, 5, 7],
        [
            (116, "482.4903135927366", "3"),
            (16, "1130.8688057112431", "18"),
            (866, "399.0014119305574", "10.1486306624225"),
            (1, "150", "7.2858463421033"),
            (1, "1182", "18"),
        ],
    ),
}


def empirical(sign, eps=F(1, 10**9)):
    """Prove existence for the *exact* nominal moments at equal weights.

    Let f be the five moment residuals in X,Y; J their Jacobian at the
    displayed seed. With corrections h to the five listed coordinates,
    f(h) = r + J h + R(h). Components of R are weighted sums of products
    of corrections. On the closed infinity-norm ball of radius eps their
    norms are at most eps² and Lipschitz constants at most 2 eps.
    h -> -J^{-1}(r + R(h)) must map that ball into itself and contract.
    """
    free, points = GROUPS[sign]
    counts, v, q = zip(*points)
    v, q = list(map(F, v)), list(map(F, q))
    if (
        sum(counts) != N
        or min(counts) < 1
        or (min(v), max(v), min(q), max(q)) != box(False)
    ):
        raise ValueError("Counts or ranges")
    weights = [F(n, N) for n in counts]
    fv = [features(a, b) for a, b in zip(v, q)]
    residual = [
        dot(val, weights) - m for val, m in zip(list(zip(*fv))[1:], target()[1:])
    ]
    if len(set(free)) != 5 or eps <= 0:
        raise ValueError("Five free variables required")
    columns = []
    for coord in free:
        i, axis = divmod(coord, 2)
        _, x, y, *_ = fv[i]
        if axis == 0:
            edge = min(v[i] - V_MIN, V_MAX - v[i]) / SV
            derivative = (1, 0, 2 * x, y, 0)
        else:
            edge = min(q[i] - Q_MIN, Q_MAX - q[i]) / SQ
            derivative = (0, 1, 0, x, 2 * y)
        if edge <= eps:
            raise ValueError("Correction could move an endpoint or exit support")
        columns.append(scale(derivative, weights[i]))
    inv = inverse(list(zip(*columns)))
    a = max(sum(map(abs, row)) for row in inv)
    b = max(abs(dot(row, residual)) for row in inv)
    if b + a * eps**2 > eps or 2 * a * eps >= 1:
        raise ValueError("No local fixed-point certificate")
    center = dot(weights, [x / y for x, y in zip(v, q)])
    # Lipschitz bound on the whole physical rectangle.
    half = (SV / Q_MIN + V_MAX * SQ / Q_MIN**2) * eps
    return center, half, a, b


def elementary(wide, k=BESSEL):
    """Bound the gap E[V/Q]-E[V]/E[Q] using the exact remainder.

    The two rounding boxes apply to all printed summaries independently.
    """
    delta = F(1, 200) if wide else F(0)
    v0, v1, q0, q1 = box(wide)
    ratio = ((MV - delta) / (MQ + delta), (MV + delta) / (MQ - delta))
    cov0 = k * (RHO - delta) * (SV - delta) * (SQ - delta)
    cov1 = k * (RHO + delta) * (SV + delta) * (SQ + delta)
    lo = k * v0 / q1 * (SQ - delta) ** 2 - cov1
    hi = k * v1 / q0 * (SQ + delta) ** 2 - cov0
    if lo <= 0:
        raise ValueError("Check sign before division")
    gap = (lo / (MQ + delta) ** 2, hi / (MQ - delta) ** 2)
    return ratio, gap


def expected(coefs, wide, k=BESSEL):
    """Enclose E[P] including a nonzero mean in each standardized variable."""
    if not wide:
        value = dot(coefs, target(k))
        return value, value
    # A conservative box; the printed sample means can vary independently
    # of the printed sample SDs. Half a last unit for each is 0.005.
    half = F(1, 200)
    x, y = half / SV, half / SQ
    lo = [
        1,
        -x,
        -y,
        k * (1 - x) ** 2,
        k * (RHO - half) * (1 - x) * (1 - y) - x * y,
        k * (1 - y) ** 2,
    ]
    hi = [
        1,
        x,
        y,
        k * (1 + x) ** 2 + x * x,
        k * (RHO + half) * (1 + x) * (1 + y) + x * y,
        k * (1 + y) ** 2 + y * y,
    ]
    pairs = [(a * b, a * c) for a, b, c in zip(coefs, lo, hi)]
    return sum(min(p) for p in pairs), sum(max(p) for p in pairs)


def positive(p, lo, hi, depth=0):
    if min(bernstein(p, lo, hi)) >= 0:
        return
    if depth >= 25:
        raise ValueError("Unverified endpoint penalty")
    mid = (lo + hi) / 2
    positive(p, lo, mid, depth + 1)
    positive(p, mid, hi, depth + 1)


def correction(sign):
    """At least one equal-weight row is at each printed extreme.

    For the lower certificate, V_max and Q_min could occur together.
    For the upper certificate, V_min and V_max must be on different rows.
    """
    coefs = coefficients(False, sign)
    a, b, c = poly(coefs, sign)

    def at_v(v, cost):
        x = (v - MV) / SV
        residual = add(scale(a, x * x), scale(b, x), c, (F(0), -cost))
        positive(residual, Q_MIN, Q_MAX)

    def excess(v, q):
        return sign * (v / q - dot(coefs, features(v, q)))

    if sign == 1:
        left, right = F("8.038"), F("21.062")
        at_v(V_MAX, right)
        # Increasing in X at Q_min throughout [x_min,x_max].
        x0 = (V_MIN - MV) / SV
        _, slope, _, d, e, _ = coefs
        if (
            SV / Q_MIN - slope - 2 * d * x0 - e * (Q_MIN - MQ) / SQ < 0
            or excess(V_MIN, Q_MIN) < left
        ):
            raise ValueError("Q minimum penalty")
        if excess(V_MAX, Q_MIN) < left + right:
            raise ValueError("Check overlapping extremes")
    else:
        left, right = F("2.780"), F(".620")
        at_v(V_MIN, left)
        at_v(V_MAX, right)
    return (left + right) / N


def band(lo, hi, digits=9):
    """Decimal endpoints rounded outwards using exact integer division."""
    step = 10**digits
    if lo > hi:
        raise ValueError("Inverted interval")
    return [int(lo * step // 1) / step, -int(-hi * step // 1) / step]


def scenarios(wide, k):
    ratio, gap = elementary(wide, k)
    lo = expected(coefficients(wide, 1), wide, k)[0]
    hi = expected(coefficients(wide, -1), wide, k)[1]
    return {
        "ratio_of_means": band(*ratio),
        "elementary_gap": band(*gap),
        "quadratic": band(lo, hi),
        "quadratic_gap": band(lo - ratio[1], hi - ratio[0]),
        "attained_extrema": None
        if wide
        else band(lo + correction(1), hi - correction(-1)),
    }


def report():
    result = {
        "estimand": "empirical mean V/Q (seconds), conditional on the specified bivariate summaries",
        "N": N,
        "certificates": {},
        "examples": {},
    }
    for wide, label in ((False, "printed"), (True, "rounding")):
        result[label] = {
            "sample_sd": scenarios(wide, BESSEL),
            "population_sd": scenarios(wide, F(1)),
        }
        result["certificates"][label] = {}
        for sign, direction in ((1, "lower"), (-1, "upper")):
            coef = coefficients(wide, sign)
            result["certificates"][label][direction] = certify(coef, sign, wide)
            if wide:
                continue
            p, val = relaxed(sign)
            dual = dot(coef, target())
            center, radius, a, b = empirical(sign)
            delta = sign * (val - dual)
            tight = dual + sign * correction(sign)
            if not 0 <= delta < F(2, 10**7) or sign * (center - tight) < radius:
                raise ValueError("Check dual and witness")
            result["examples"][direction] = {
                "relaxed_mean": band(val, val),
                "relaxed_weights": [round(float(i), 11) for i in p],
                "relaxed_gap": band(delta, delta),
                "equal_weight_mean": band(center - radius, center + radius),
                "equal_weight_gap": band(
                    sign * (center - tight) - radius, sign * (center - tight) + radius
                ),
                "inverse_norm": round(float(a), 6),
                "linear_step": float(f"{float(b):.8g}"),
            }
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    data = report()
    text = json.dumps(data, indent=2, allow_nan=False) + "\n"
    if args.check:
        if OUT.read_text(encoding="utf-8") != text:
            raise SystemExit("Stale flow time audit")
    else:
        OUT.write_text(text, encoding="utf-8")
    for key in ("printed", "rounding"):
        print(key, data[key]["sample_sd"]["quadratic"])


if __name__ == "__main__":
    main()
