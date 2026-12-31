"""Group post-meal cycling. Validate dynamics, fits, aggregation and study isolation."""

import json

import pytest

np = pytest.importorskip("numpy")

from tools.evidence import meal_ride_fit as fit

m, w, c = fit.m, fit.w, fit.c


def test_clocks_and_caption_reversals():
    assert set(c.PANELS) == set(c.PRINTED) == set(c.AXES)
    for k, panel in c.PANELS.items():
        ref = c.PANELS[k[0]]
        assert list(panel.time) == list(ref.time)
        assert panel.delta[0] == 0
        # The legend colors reverse in the appendix, but exercise is row 0 throughout.
        assert panel.arms[0, panel.time == 60] < panel.arms[1, panel.time == 60]
        y = panel.check()
        tr = getattr(np, "trapezoid", None) or np.trapz
        area = tr(panel.arms[0], panel.time) - tr(panel.arms[1], panel.time)
        assert y["area"] == pytest.approx(area)
    assert c.PANELS["C"].check()["at_60"] == pytest.approx(-1.5)
    assert c.PANELS["G"].check()["at_60"] == pytest.approx(-0.90, abs=0.01)
    # Public discrepancies are preserved, including non-equivalence of the A2 means.
    assert c.audit()["C"]["minute"] == 35
    assert abs(c.PANELS["C2"].check()["difference_60"]) > 0.45
    assert c.PANELS["G2"].check()["area"] > 0


def test_each_stage_uses_the_previous_minute_and_the_rest_branch_only():
    cost = np.zeros(100)
    cost[4:14] = m.COST
    rest = np.full(100, 120.0)
    x = m.design(rest, cost)
    np.testing.assert_array_equal(x[:5], 0)
    for i, bound in enumerate((5, 6, 8, 10, 12)):
        assert np.flatnonzero(x[:, i])[0] == bound
    assert x[5, 0] == pytest.approx(1 - np.exp(-0.25))
    assert x[6, 1] == pytest.approx((1 - np.exp(-0.125)) ** 2)
    assert x[65, 4] > x[14, 4] and x[65, 0] < x[14, 0]
    np.testing.assert_allclose(0.75 * x, m.design(rest * 0.75, cost))
    np.testing.assert_allclose(0.5 * x, m.design(rest / 12, cost))
    np.testing.assert_allclose(2.25 * x, m.design(rest * 2, cost * 2))
    rest[12:] = 90
    cost[12:] = 7
    np.testing.assert_array_equal(x[:13], m.design(rest, cost)[:13])
    assert not np.array_equal(x[13:], m.design(rest, cost)[13:])
    with pytest.raises(ValueError):
        m.design(rest, -cost)
    with pytest.raises(ValueError):
        m.design(rest[:-1], cost)
    with pytest.raises(ValueError):
        m.low_pass(rest, 0)


def test_simulator_excludes_unloaded_bouts_and_switches_dublin_units():
    clocks = w.simulate()
    for k in ("light", "heavy", "short", "dublin"):
        cur = clocks[k]
        assert cur.condition.drive().sum() == pytest.approx(m.COST * 30)
        assert np.all(cur.effect[:31] == 0)
        assert cur.effect[31] < 0
    for k, onset in [("early", 15), ("late", 45)]:
        cur = clocks[k]
        assert cur.effect is None and cur.condition.offset == 0
        assert cur.condition.drive()[onset] == 3.5
        assert np.flatnonzero(cur.design()[:, 0])[0] == onset + 1
        assert cur.condition.drive(0.0000076 * 40**3)[onset] == pytest.approx(0.4864)
    immediate = clocks["immediate"]
    for k in ("delayed", "breaks", "breaks_25"):
        cur = clocks[k]
        np.testing.assert_array_equal(cur.rest, immediate.rest)
        assert cur.condition.drive().sum() == pytest.approx(
            immediate.condition.drive().sum()
        )
        assert cur.effect.shape == cur.rest.shape
    assert immediate.condition.offset == 15
    with pytest.raises(ValueError):
        w.Clock(immediate.condition, immediate.rest, None)


def test_fit_matches_normal_equations_and_does_not_pool_measures():
    x = w.simulate()["dublin"].design()
    for variant in ("primary", "centered", "appendix", "1", "2"):
        b = m.train(x, variant)
        for signal, k in zip(m.SIGNALS, "CG", strict=True):
            time, y = m.readings(k, variant)
            assert time[0] == 35 and time[-1] == 120
            design = x[time]
            expected = np.linalg.solve(
                design.T @ design + 0.1 * np.eye(5), design.T @ y
            )
            np.testing.assert_allclose(b[signal], expected, atol=1e-11)
    assert not np.allclose(*b.values())
    with pytest.raises(ValueError):
        m.train(w.simulate()["immediate"].design())


def test_two_hour_blocks_are_integrals_and_freeze_all_requested_forecasts():
    ramp = np.arange(121.0)
    np.testing.assert_array_equal(fit.block_means(ramp), [15, 45, 75, 105])
    spike = np.zeros(121)
    spike[[0, 30, 120]] = 30
    np.testing.assert_array_equal(fit.block_means(spike), [1, 0.5, 0, 0.5])
    np.testing.assert_array_equal(
        fit.block_means(np.c_[spike, ramp])[:, 1], [15, 45, 75, 105]
    )
    with pytest.raises(ValueError):
        fit.block_means(ramp[:120])
    model, forecasts = fit.fit_all()
    assert (
        m.digest(m.FIT)
        == "6ec25e3e3ac2e137f3d81dd61cc5c7a3cb8c48098fbebc9bc8ad98f120c376f0"
    )
    assert (
        m.digest(m.PREDICTIONS)
        == "bfd8fd9272de475f07581a02ffc504d5428fdec0c48edbaff7cb66298b049346"
    )
    assert model == json.loads(m.FIT.read_text())
    assert forecasts == json.loads(m.PREDICTIONS.read_text())
    assert set(forecasts["primary"]["late"]) == {"capillary", "minutes"}
    assert forecasts["primary"]["early"]["minutes"] == [30, 45, 60, 90, 120]
    assert forecasts["primary"]["late"]["minutes"] == [60, 90, 120]
    assert forecasts["primary"]["breaks"] != forecasts["breaks_25"]["breaks"]
    assert forecasts["primary"]["early"] == forecasts["breaks_25"]["early"]
    assert (
        forecasts["primary"]["immediate"]["sensor"]
        == forecasts["lag5"]["immediate"]["sensor"]
    )
    assert (
        forecasts["primary"]["immediate"]["filtered_capillary"]
        != forecasts["lag5"]["immediate"]["filtered_capillary"]
    )


def test_compare_only_matching_target_clocks_and_weight_groups_equally():
    from tools.evidence import meal_ride_transfer as tr

    p = tr.locked()["primary"]
    sensor = tr.evaluate(p, "sensor")
    assert sensor["beats_zero_each_time"]
    assert not sensor["gain"] and not sensor["smaller_average_than_all"]
    np.testing.assert_array_equal(
        sensor["schedules"]["delayed"]["observed"], [-11, -24, 10, 2]
    )
    np.testing.assert_allclose(sensor["schedules"]["immediate"]["two_hour_printed"], -8)
    assert sensor["schedules"]["immediate"]["block_average"] == -9
    assert sensor["summary"]["sensor"]["mae"] == pytest.approx(7.5514, abs=1e-5)
    assert (
        sensor["summary"]["filtered_capillary"]["mae"]
        < sensor["summary"]["filtered_studio"]["mae"]
    )
    cap = tr.evaluate(p, "capillary")
    assert cap["gain"]
    assert cap["summary"]["zero"]["mae"] == pytest.approx((0.14 + 0.30) * c.MG * 0.5)
    assert cap["summary"]["capillary"]["mae"] == pytest.approx(3.35686, abs=1e-5)
    with pytest.raises(ValueError):
        tr.schedule("capillary", "early", p["late"])
    with pytest.raises(ValueError):
        tr.target("capillary", "delayed")
    with pytest.raises(ValueError):
        tr.schedule(
            "sensor", "immediate", {**p["immediate"], "blocks": [0, 30, 60, 90]}
        )
    assert tr.run() == json.loads(m.TRANSFER.read_text())


def test_equivalent_convolution_and_independent_errors():
    from tools.evidence import meal_ride_verify as audit

    audit.independent()


def test_rounding_bounds_are_tight_with_a_shared_control_and_reversed_preferences():
    from itertools import product

    from tools.evidence import meal_ride_precision as pr

    # Quarter-unit inputs give all control knots on the grid used for the exhaustive check.
    d = np.array([-2.25, 0, 0.5])
    p = np.array([0.25, 0, -0.5])
    q = np.array([-1.75, -0.25, 0.5])
    choices = np.linspace(-0.5, 0.5, 5)
    candidates = np.array(list(product(choices, repeat=4)))
    outcomes = d + candidates[:, 1:] - candidates[:, :1]
    gap = (abs(p - outcomes) - abs(q - outcomes)).mean(axis=1)
    np.testing.assert_allclose(pr.gap_bounds(d, p, q, 0.5), [gap.min(), gap.max()])
    np.testing.assert_allclose(pr.gap_bounds(d, p, p, 0.5), [0, 0])
    independent = np.mean(
        [pr.gap_bounds(a, b, z, 0.5) for a, b, z in zip(d, p, q, strict=True)], axis=0
    )
    assert independent[0] <= gap.min() and independent[1] >= gap.max()
    assert independent[0] < gap.min() or independent[1] > gap.max()
    with pytest.raises(ValueError):
        pr.gap_bounds(d, p, q, -0.5)
    result = pr.run()
    assert result == json.loads(pr.FILE.read_text())
    assert result["sensor"]["filtered_capillary"]["overall"][0] > 1
    assert result["capillary"]["zero"]["overall"][1] < 0
    assert result["capillary"]["zero"]["each"]["early"][1] > 0


def test_browser_reproduces_the_frozen_two_signal_clock():
    import subprocess

    from tools.evidence import meal_ride_assets as asset

    assert asset.script() == asset.DEST.read_text()
    frozen = json.loads(m.PREDICTIONS.read_text())["primary"]
    script = """
const dir=require('path').dirname(process.argv[1])+'/hwm_';
for(const key of ['dynamics','meal_ride_data','meal_ride_model']) require(dir+key+'.js');
const M=globalThis.HWMStudio.MealRideModel;
const curves=JSON.parse(require('fs').readFileSync(0,'utf8'));
for(const [k,[r,x,b]] of Object.entries(curves)){
    const pred=M.fit(r,x,b);
    curves[k]=Object.fromEntries(['capillary','sensor','filtered_capillary','filtered_studio']
        .map(v=>[v,Array.from(pred[v])]));
}
console.log(JSON.stringify(curves));
"""
    curves = {}
    for name in frozen:
        clk = w.simulate()[name]
        body = clk.effect if clk.effect is not None else np.zeros_like(clk.rest)
        curves[name] = [
            clk.rest.tolist(),
            clk.condition.drive().tolist(),
            body.tolist(),
        ]
    computed = subprocess.run(
        # Exercise the current browser modules against the archived study curves.
        ["node", "-e", script, asset.DEST],
        check=True,
        text=True,
        capture_output=True,
        timeout=60,
        input=json.dumps(curves),
    )
    reports = json.loads(computed.stdout)
    for name, frozen_set in frozen.items():
        for key, reference in frozen_set.items():
            if key in {"minutes", "blocks"}:
                continue
            v = np.asarray(reports[name][key])
            assert v.shape == (121,)
            actual = (
                v[frozen_set["minutes"]]
                if "minutes" in frozen_set
                else fit.block_means(v)
            )
            np.testing.assert_allclose(actual, reference, rtol=0, atol=1e-7)


def test_browser_activities_urine_and_mass_balance():
    import subprocess
    from pathlib import Path

    test = Path(__file__).with_name("world_meal_ride.cjs")
    subprocess.run(["node", test], timeout=95, check=True)


def test_report_matches_every_published_comparison_without_script():
    from tools.evidence import meal_ride_paper as report

    page = report.PAGE.read_text(encoding="utf-8")
    assert page == report.render()
    assert "default-src 'none'" in page and "<script" not in page
    assert report.SITE in page and report.RESULT in page and report.STRUCTURE in page
    data = report.assets.values()
    count = 0
    for signal, arms in report.STUDIES.items():
        study = data["trials"][signal]
        assert set(arms) == set(study["schedules"])
        for key in report.MODEL[signal]:
            assert f"{study['summary'][key]['mae']:.2f}" in page
        for arm in arms:
            panel = report.trial_panel(data, signal, arm)
            assert panel in page and report.SCHEDULE[arm] in panel
            trial = study["schedules"][arm]
            for obs, fit_value in zip(
                trial["observed"], trial["methods"][signal]["prediction"], strict=True
            ):
                assert report.signed(obs) in panel and report.signed(fit_value) in panel
                count += 1
    assert count == 12 + 5 + 3
    assert "−23.00" in page and "−2.90" in page
