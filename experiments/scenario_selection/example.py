"""A self-contained display example. No patient data or external packages."""

from math import fsum, isclose
from random import Random


def display_pair(risks, rng):
    """Return two indices and the first weight for a finite uniform bank.

    Use the chosen indices on the original records. Never synthesise a record
    by averaging categories. Sampling probabilities are internal to the
    display and do not describe the likelihood of a particular diagnosis.
    """
    if not risks or any(not 0 <= p <= 1 for p in risks):
        raise ValueError("Supply at least one probability in [0, 1]")
    m = fsum(risks) / len(risks)
    i = rng.randrange(len(risks))
    delta = risks[i] - m
    widths = [abs(q - m) if (q - m) * delta < 0 else 0.0 for q in risks]
    if not any(widths):
        return i, i, 1.0
    j = rng.choices(range(len(risks)), weights=widths, k=1)[0]
    w = widths[j] / (abs(delta) + widths[j])
    return i, j, w


def examinations():
    """Fictional (risk, finding present) pairs for the worked example."""
    return ((0.12, True), (0.22, True), (0.39, False), (0.55, False), (0.72, True))


def main():
    risks = [risk for risk, _ in examinations()]
    mean = fsum(risks) / len(risks)
    spread = fsum((v - mean) ** 2 for v in risks) / len(risks)
    print(
        f"Five illustrative risks. Mean {mean:.3f}. Single-draw variance {spread:.5f}."
    )
    rng = Random(83)
    for _ in range(3):
        i, j, w = display_pair(risks, rng)
        p = w * risks[i] + (1 - w) * risks[j]
        if not isclose(p, mean, abs_tol=1e-14):
            raise ArithmeticError("Check pair weights")
        print(
            f"{w:.4f} x {risks[i]:.2f} + {1 - w:.4f} x {risks[j]:.2f} = {p:.3f} (rounded)"
        )


if __name__ == "__main__":
    main()
