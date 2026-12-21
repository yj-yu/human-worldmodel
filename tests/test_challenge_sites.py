"""Source schema, forecast boundary and matched site comparisons."""

from __future__ import annotations

import json

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import challenge_sites as s


def sample():
    # Columns deliberately start at 120 and alternate assays in reverse order.
    order = [(j, t, k) for j in (1, 0) for t in reversed(s.TIMES) for k in (1, 0)]
    header = ["Participant", "Trial", "Baseline Plasma Glucose (V) (mmol/L)"]
    for j, t, k in order:
        desc = ["Glucose", "Insulin"][k]
        unit = ["mmol", "pmol"][k]
        header.append(f"OGTT {t} Plasma {desc} ({s.SITES[j]}) ({unit}/L)")
    rows = [header]
    for i in range(10, 0, -1):
        for v, label in enumerate(s.VISITS):

            def value(j, t, k, i=i, v=v):
                if i == 2 and v == 1 and t == 120:
                    t = 90
                return (
                    (5 + i * 0.1 - v * 0.5 + j + t / 100)
                    if not k
                    else (7 + i + v + j + t)
                )

            rows.append([i, label, 9000, *[value(j, t, k) for j, t, k in order]])
    return rows


def test_alignment_units_and_guide_exception():
    rows = sample()
    p = s.from_rows(iter(rows))
    assert p.shape == (10, 2, 2, 5, 2)
    np.testing.assert_allclose(p[4, 1, 1, 2], [6.6 * 18.0156, 74 / 6])
    np.testing.assert_allclose(p[9, 0, 0, 0], [6 * 18.0156, 17 / 6])
    np.testing.assert_array_equal(p[1, 1, :, 3], p[1, 1, :, 4])
    with pytest.raises(ValueError):
        s.from_rows(iter([*rows, rows[-1]]))
    with pytest.raises(ValueError):
        s.from_rows(iter(rows[:-1]))
    rows[-1][4] = None
    with pytest.raises(ValueError):
        s.from_rows(iter(rows))
    rows = sample()
    next(r for r in rows if r[:2] == [2, "Exercise"])[3] += 1
    with pytest.raises(ValueError, match="carry-forward"):
        s.from_rows(iter(rows))
    rows = sample()
    rows[0][3] = rows[0][4]
    with pytest.raises(ValueError):
        s.from_rows(iter(rows))


def test_paired_primary_and_time_boundary():
    p = s.from_rows(iter(sample()))
    _, models = s.h.s.frozen()
    fits = s.h.direct_fits()
    known = p[:, :, :, :3].copy()
    a = s.predict(known, models, fits)
    with pytest.raises(ValueError):
        s.predict(p, models, fits)
    b = s.predict(known[:, ::-1, ::-1], models, fits)
    for k, v in a.items():
        np.testing.assert_allclose(v, b[k][:, ::-1, ::-1])
    combined = s.study(p)
    p[:, :, :, 3] = [430, 107]
    p[:, :, :, 4, 1] = 999
    assert s.study(p) == combined
    p[1, 1, :, 4, 0] *= 3
    q = s.study(p)
    for k in ("primary", "paired"):
        assert q[k] == combined[k]
    assert q["visits"]["exercise"] == combined["visits"]["exercise"]
    assert q["paired_filled"] != combined["paired_filled"]


def test_direction_and_zero_comparators():
    vals = np.array([1.0, -2.0, 6.0, 1.0, -3.0, 0.0])
    guess = np.array([1.0, -4.0, 1.0, 0.0, 2.0, 2.0])
    out = s.gap(vals, guess, vals)
    assert out["directions"] == 4 and out["agree"] == 3
    assert out["vs_zero"]["reference_mae"] == np.mean(abs(vals))
    assert out["vs_last"]["reference_mae"] == 0
    for m, p in ((0, 1), (6, 1 / 32), (5, 1 / 16)):
        first = np.zeros(6)
        second = np.zeros(6)
        second[:m] = 1
        c = s.primary(first, {"none": first, "late": second})
        assert c["worse"] == m and c["sign_p"] == pytest.approx(p)


def test_crossed_inputs_and_signed_decomposition():
    p = s.from_rows(iter(sample()))
    v = p[:, 0, :, :3]
    y = p[:, 0, :, 4, 0]
    model = s.h.s.frozen()[1]["full"]
    forecast = model.predict(v.reshape(-1, 3, 2))[0][:, -1, 0].reshape(10, 2)
    last = v[:, :, 2, 0]
    r = s.switch(v, y, forecast, last, model)
    t = s.switch(v[:, ::-1], y[:, ::-1], forecast[:, ::-1], last[:, ::-1], model)
    for k, x in r["V_to_A"].items():
        np.testing.assert_allclose(x, t["A_to_V"][k])
    for rec, sgn in ((r, 1), (t, -1)):
        total = sum(q["mean"] for slot in rec["terms"] for q in slot)
        assert total + rec["remainder"]["mean"] == pytest.approx(
            sgn * np.diff(forecast).mean()
        )
        assert rec["floor_pairs"] == 0
        assert sum(
            u["toward_A"]["mean"] for u in rec["swaps"].values()
        ) == pytest.approx(total)
    with pytest.raises(ArithmeticError):
        s.switch(v, y, forecast + 1, last, model)


def test_committed_summaries():
    r = json.loads(s.OUTPUT.read_text())
    assert (r["plan"], r["book"], r["guide"]) == (s.PLAN, s.BOOK, s.GUIDE)
    assert r["primary"]["change"] == pytest.approx(-0.49024318)
    assert r["primary"]["better"] == 4
    assert r["primary"]["interval"][0] < 0 < r["primary"]["interval"][1]
    for label, n in (("rest", 10), ("exercise", 9), ("exercise_filled", 10)):
        item = r["visits"][label]
        assert item["switch"]["floor_pairs"] == 0
        for site in s.SITES:
            assert len(item[site]["results"]) == 13
            for rec in item[site]["results"].values():
                assert rec["better"] + rec["ties"] + rec["worse"] == n == rec["n"]
                assert rec["mae"] - rec["reference_mae"] == pytest.approx(
                    rec["change"], abs=2e-8
                )
    for label, n in (("paired", 9), ("paired_filled", 10)):
        for name in ("measured", "predicted", "last"):
            a, v, interaction = (
                r[label][k][name]["mean"] for k in ("A", "V", "interaction")
            )
            assert a - v == pytest.approx(interaction, abs=2e-8)
        assert r[label]["interaction"]["vs_zero"]["n"] == n
