"""Independent physical checks on oral parent and glucose tracking."""

from __future__ import annotations

import math
from dataclasses import replace

import numpy as np
import pytest

from human_worldmodel.biology.exposure import Blood, Disposition, GlucoseLoss, OralPK
from tools.evidence import exposure_model as m


def independent(pk, days=1):
    # Conserve contributions along edges. Start exactly at the lag.
    e = pk.clearance / pk.central
    c = pk.exchange / pk.central
    r = pk.exchange / pk.peripheral if pk.exchange else 0.0
    matrix = np.array(
        [[-pk.ka, 0, 0, 0], [pk.ka, -c - e, r, 0], [0, c, -r, 0], [0, e, 0, 0]]
    )
    step = 1 / 900
    stepper = np.eye(4)
    power = np.eye(4)
    for order in range(1, 5):
        power = power @ matrix * (step / order)
        stepper += power
    x = np.array([1.0, 0, 0, 0])
    for j in range(24 * days * 900 + 1):
        if j % 180 == 0:
            yield pk.lag + j * step, x
        x = stepper @ x


@pytest.mark.parametrize("key", ["single", "exchange", "alternate"])
def test_compare_closed_form_to_independent_integral_and_mass(key):
    data, models = m.load()
    ref = models[key]
    state = Disposition(ref.fast, 0.75, ref.urine_oral / 0.75)
    for pk in (ref.source, ref.fast, ref.fed):
        rows = list(independent(pk))
        t, x = zip(*rows)
        np.testing.assert_allclose(
            [pk.parts(ti) for ti in t], x, rtol=1e-10, atol=5e-11
        )
        np.testing.assert_allclose(
            m.concentration(pk, t), 1000 * np.array(x)[:, 1] / pk.central, atol=1e-10
        )
        np.testing.assert_allclose(
            m.concentration(pk, t), [pk.concentration(j, 1) for j in t], atol=1e-11
        )
        assert min(np.ravel(x)) >= 0
        assert pk.parts(0) == (1, 0, 0, 0)
        assert pk.parts(800)[3] == pytest.approx(1.0)
    for h in np.linspace(0, 120, 1201):
        ledger = state.ledger(float(h), 10.0)
        assert sum(ledger.values()) == pytest.approx(10.0, abs=1.0e-10)
        assert min(ledger.values()) >= 0
        assert ledger["central"] / (0.75 * ref.fast.central) * 1000 == pytest.approx(
            ref.fast.concentration(h, 10.0)
        )
    assert data["mass"] == 450.91
    assert ref.urine_oral * ref.source.parts(72.0)[3] == pytest.approx(0.2256, abs=1e-8)


def test_repeated_exposure_area_by_trapezoids():
    pk = m.load()[1]["exchange"].fast
    events = [(24 * j, 1.0) for j in range(5)]
    t = np.linspace(96, 120, 240001)
    curve = m.input_curves(pk, events, t)
    auc = np.sum((curve[1:] + curve[:-1]) * 0.5 * np.diff(t))
    assert pk.interval_auc(doses=5) == pytest.approx(auc, abs=4e-8)
    assert pk.interval_auc(doses=5) < 1000 / pk.clearance
    at, c = pk.peak(doses=5)
    assert c == pytest.approx(curve.max(), abs=5e-8)
    assert at == pytest.approx(t[curve.argmax()] - 96, abs=0.0001)


def test_exact_pole_ambiguity_without_refitting():
    _, models = m.load()
    pk = models["exchange"].source
    alt = m.swap(pk)
    assert alt.ka == pytest.approx(models["alternate"].source.ka)
    assert alt.central < pk.central * 0.2
    assert alt.parts(2.0)[0] - pk.parts(2.0)[0] > 0.6
    t = np.linspace(0.0, 144.0, 5009)
    events = [(0.0, 10.0), (5.3, 4.0), (24.0, 7.0)]
    np.testing.assert_allclose(
        m.input_curves(pk, events, t), m.input_curves(alt, events, t), atol=1.0e-10
    )
    np.testing.assert_allclose(
        [pk.parts(x)[3] for x in t], [alt.parts(x)[3] for x in t], atol=1.0e-10
    )
    assert (
        abs(models["alternate"].fed.peak()[0] - models["exchange"].fed.peak()[0]) > 1.0
    )
    assert m.swap(alt).ka == pytest.approx(pk.ka)


def test_degenerate_absorption_and_input_bounds():
    pk = OralPK(0.2, 0.0, 40.0, 8.0)
    assert pk.parts(5)[1] == pytest.approx(1 / math.e)
    assert pk.peak()[0] == pytest.approx(5.0)
    two = m.load()[1]["exchange"].fast
    for k in two.modes()[:2]:
        p = replace(two, ka=k)
        assert sum(p.parts(3)) == pytest.approx(1.0)
        assert p.parts(5)[1] == pytest.approx(replace(p, ka=k + 1e-12).parts(5)[1])
    for bad in [None, "2", -1, 0.0, True, math.inf, math.nan]:
        with pytest.raises(ValueError):
            replace(pk, clearance=bad)
    with pytest.raises(ValueError):
        replace(pk, exchange=5)
    with pytest.raises(ValueError):
        pk.parts(-1)
    with pytest.raises(ValueError):
        pk.peak(doses=1.5)
    with pytest.raises(ValueError):
        Disposition(pk, 0.8, 0.25, 1.26)
    with pytest.raises(ValueError):
        Disposition(pk, 0.8, 0.25).change_clearance(0, 0)
    with pytest.raises(ValueError):
        m.swap(pk)


def test_blood_and_parent_mass_split_do_not_double_count():
    sample = Blood(0.138, 0.368)
    for hct in [0.35, 0.45, 0.57]:
        d = sample.sample(135.0, hct)
        assert d["whole"] == pytest.approx(
            d["plasma_contribution"] + d["cell_contribution"]
        )
        assert d["free"] + d["bound"] == pytest.approx(d["plasma"])
        if hct == 0.45:
            assert d["cell_contribution"] / d["whole"] == pytest.approx(0.368)
    model = Disposition(m.load()[1]["exchange"].fast, 0.75, 0.3)
    reduced = model.change_clearance(0.5, 1.0)
    assert reduced.pk.clearance == pytest.approx(model.pk.clearance * 0.85)
    assert reduced.urine_fraction == pytest.approx(0.15 / 0.85)
    assert reduced.ledger(800.0, 10.0)["urine_parent"] == pytest.approx(
        10 * 0.75 * 0.15 / 0.85
    )
    assert model.change_clearance(0.0).ledger(800.0, 10.0)["urine_parent"] == 0.0


def test_glucose_budget_and_zero_cases():
    pd = GlucoseLoss(0.65, 15.0, 1.2)
    assert pd.fraction(0) == 0
    assert pd.fraction(15.0) == pytest.approx(0.325)
    values = pd.glucose(15.0, 100.0, 100.0, 0.4)
    assert values["filtered"] == pytest.approx(6.0)
    assert values["additional"] == pytest.approx(5.6 * 0.325)
    assert values["excreted"] + values["recovered"] == pytest.approx(values["filtered"])
    assert pd.glucose(1000.0, 150.0, 0.0)["excreted"] == 0
    with pytest.raises(ValueError):
        pd.glucose(25.0, 100.0, 50.0, 4.0)
    with pytest.raises(ValueError):
        pd.fraction(math.nan)
    c = np.array([0.0, 37.0, 5.0, 130.0])
    np.testing.assert_allclose(m.effect(pd, c), [pd.fraction(x) for x in c])
    g = m.grams(pd, c, 120.0, 110.0, 0.15, steps=4)
    assert g[-1] == pytest.approx(
        sum(pd.glucose(x, 120.0, 110.0, 0.15)["additional"] for x in c) / 4
    )


def test_locked_development_and_equal_mechanisms():
    data, models = m.load()
    assert data["plan"] == m.PLAN
    assert data["markers"]["count"] == 63
    assert data["food"] == "NCT01451775"
    assert models["exchange"].response == models["alternate"].response
    assert models["exchange"].urine_oral == models["alternate"].urine_oral
    for model in models.values():
        assert model.fast.terminal_half_life == pytest.approx(
            model.source.terminal_half_life
        )
        assert model.fed.peak()[1] * model.extent / model.fast.peak()[
            1
        ] == pytest.approx(523 / 837)
        assert model.extent == pytest.approx(4520 / 5380)
        assert 1000 / model.fast.clearance == pytest.approx(
            math.sqrt(5380 / 25 * 2280 / 10) * m.NM
        )
    scores = data["heldDose"]
    assert (
        scores["exchange"]["normalizedCurveMae"]
        < scores["single"]["normalizedCurveMae"]
    )
    assert scores["exchange"]["peak"] > scores["rule"]["peak"]
    assert scores["exchange"]["g24"] > scores["single"]["g24"]
