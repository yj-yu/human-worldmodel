"""External group curves. Recheck alignment, fitting and transport independently."""

import json
import shutil
from importlib import import_module

import pytest

np = pytest.importorskip("numpy")
G = import_module("tools.evidence.glycogen_transfer")
NODE = pytest.mark.skipif(not shutil.which("node"), reason="Node needed for simulated digestion")


def report():
    return json.loads(G.RESULTS.read_text(encoding="utf-8"))


def test_only_the_designated_cohort_and_windows_contribute():
    r = report()
    assert r["plan"] == G.PLAN and (r["training_n"], r["transfer_n"]) == (8, 7)
    assert r["units"] == "mmol/L liver"
    # The morning chart and its duplicate in the supplement have five shared times.
    y = np.array([278, 200.5, 179, 143, 113, 124, 115.5, 181.5, 210])
    np.testing.assert_array_equal(np.rint(350 - (y - 12) * 200 / 372), G.MORNING)
    assert len(G.TIME) == 9 and max(abs(G.MORNING[:5] - G.OVERLAP)) == pytest.approx(1.642)
    dinner = r["dinner"]
    before = np.array(dinner["premeal"])
    assert before.shape == (2, 2) and max(before[:, 0]) < 0
    assert dinner["baseline"] == pytest.approx(before[:, 1].mean())
    assert len(dinner["delta"]) == 16
    t = np.array(dinner["time"]).reshape(4, 4)
    for times, (a, b) in zip(t, G.WINDOWS, strict=True):
        assert a < min(times) < max(times) < b
    delta = np.array(dinner["concentration"]) - dinner["baseline"]
    np.testing.assert_allclose(r["windows"]["delta"], delta.reshape(4, 4).mean(axis=1), atol=1e-8)
    assert np.argmax(delta) == 8 and r["windows"]["peak_index"] == 2
    assert 800 > t.max() and G.N == 560


def test_transfer_errors_are_computed_after_averaging_each_session():
    r = report()
    w = r["windows"]
    for name in G.NAMES:
        pred = np.array(r["dinner"]["predictions"][name]).reshape(4, 4).mean(axis=1)
        np.testing.assert_allclose(pred, w["predictions"][name])
        residual = pred - w["delta"]
        s = w["scores"][name]
        assert s["mae"] == pytest.approx(abs(residual).mean())
        assert s["bias"] == pytest.approx(residual.mean())
        assert s["rmse"] == pytest.approx(np.sqrt((residual**2).mean()))
        assert s["peak_error"] == pytest.approx(abs(max(pred) - max(w["delta"])))
        assert s["peak_index"] == int(pred.argmax())
    assert r["primary_difference"] == pytest.approx(-6.2337543152)
    assert w["scores"]["uptake"]["mae"] == pytest.approx(8.528914)
    assert r["dinner"]["scores"]["uptake"]["mae"] == pytest.approx(10.383931)
    assert w["predictions"]["uptake"][-1] - w["delta"][-1] > 14
    assert len(r["sensitivity"]) == 8
    for variant in r["sensitivity"].values():
        assert variant["difference"] < 0


def test_bad_archive_is_rejected_before_reading_spreadsheets(tmp_path):
    z = tmp_path / "other.zip"
    z.write_bytes(b"other release")
    with pytest.raises(ValueError, match="Unexpected"):
        G.verify_source(z)


def test_curve_starts_at_zero_and_respects_midpoint_pulses():
    steps = np.zeros(G.N + 1)
    steps[20:] = 3
    steps[76:] += 4
    fake = np.stack((steps, steps))
    fit = {"gain": 0.83, "tau": 40}
    fits = {k: fit for k in ["accumulation", "uptake", "intake"]}
    pred = G.predict(fake, fits, fake)
    assert np.all(pred["uptake"][:20] == 0)
    assert np.all(pred["intake"] == pred["uptake"])

    def contribution(age):
        return 0 if age <= 0 else 0.83 * (age / 40) * np.exp(1 - age / 40)

    for t in range(20, G.N + 1):
        expected = 3 * contribution(t - 19.5) + 4 * contribution(t - 75.5)
        assert pred["uptake"][t] == pytest.approx(expected)


@NODE
def test_independent_grid_check_uses_only_the_training_trajectory(monkeypatch):
    data = G.simulate(G.MEALS)
    r = G.evaluate(data)
    truth = (G.MORNING - G.MORNING[0])[1:]
    for index, key in enumerate(["intake", "uptake"]):
        pulses = np.diff(data["breakfast"][index])
        fits = []
        for tau in range(15, 481):
            times = G.TIME[1:, None]
            a = np.maximum(0, times - 0.5 - np.arange(G.N)) / tau
            x = (a * np.exp(1 - a)) @ pulses
            gain = np.linalg.lstsq(x[:, None], truth, rcond=None)[0].item()
            fits.append((np.linalg.norm(x * gain - truth), tau, gain))
        _, tau, gain = min(fits)
        assert r["fits"][key]["tau"] == tau
        assert r["fits"][key]["gain"] == pytest.approx(gain, abs=1e-10)
    # Replacing every held-out response cannot move either model or prediction.
    alternate = G.DINNER.copy()
    alternate[2:, 1] -= 40
    monkeypatch.setattr(G, "DINNER", alternate)
    u = G.evaluate(data)
    assert r["fits"] == u["fits"] and r["primary_difference"] != u["primary_difference"]
    for key in G.NAMES:
        np.testing.assert_array_equal(r["dinner"]["predictions"][key], u["dinner"]["predictions"][key])


@NODE
def test_all_frozen_results_match_the_actual_digestive_solver():
    assert G.render() == G.RESULTS.read_text(encoding="utf-8")


def test_compact_browser_inputs_are_only_the_fixed_model_and_reference_groups():
    assert G.browser(report()) == G.BROWSER.read_text(encoding="utf-8")
    raw = G.BROWSER.read_text().split("Object.freeze(", 1)[1].rsplit(");", 1)[0]
    assert set(json.loads(raw)) == {"fits", "breakfast", "dinner", "windows", "source"}


@NODE
def test_two_state_browser_recurrence_matches_convolution_and_never_changes_the_day():
    import subprocess

    data = json.loads(
        subprocess.check_output(
            [
                "node",
                "-e",
                """
    const assert=require('node:assert/strict');
    for (const k of ['dynamics','glycogen_data','glycogen']) require(process.argv[1]+'/hwm_'+k+'.js');
    const {Dynamics:D,Glycogen:G}=globalThis.HWMStudio;
    const out={};
    for(const k of ['breakfast','dinner']){
        const a=G.study(k);
        out[k]={values:a.samples.map(s=>s.value), control:a.samples.map(s=>s.accumulation),
          mae:a.mae,controlError:a.control, pointError:a.pointMae};
        assert.strictEqual(a,G.study(k));
    }
    const meal=D.makeEvent('meal',18,{duration:20,amount:300,protein:24,fat:60,gi:.65});
    const later=D.makeEvent('meal',197,{duration:6,amount:60,fiber:5});
    const single=D.plan({},[meal],660,480);
    const run=D.plan({},[meal,later,D.makeEvent('void',98)],660,480);
    const ledger=D.metabolism(run), saved=JSON.stringify([run,ledger]);
    const one=G.trace(single,D.metabolism(single)), two=G.trace(run,ledger);
    const tuned=G.trace(run,ledger,{tau:90,scale:150});
    const boost=G.trace(run,ledger,{tau:154,scale:150});
    assert.equal(JSON.stringify([run,ledger]),saved);
    assert.equal(one.end,38);
    assert.equal(one.read(7).meals,0);
    assert.equal(one.read(18).delta,0);
    assert.ok(one.read(25).ongoing&&!one.read(25).large);
    assert.ok(one.read(78).early&&one.read(78).large);
    assert.equal(one.read(98).early,false);
    assert.ok(one.read(579).late);
    assert.equal(two.read(210).meals,2);
    assert.ok(Math.abs(two.read(210).consumed-355)<1e-6);
    assert.ok(tuned.tuned&&tuned.peak!==two.peak);
    for(let i=0;i<197;i++)assert.deepEqual(two.read(i),one.read(i));
    for(let i=0;i<=run.n;i++) {
      assert.ok(Math.abs(boost.value[i]-1.5*two.value[i])<1e-8);
      assert.equal(tuned.fitted[i],two.value[i]);
    }
    assert.ok(Math.abs(two.read(660).delta-two.value.slice(1).reduce((a,v,i)=>a+two.read(i+1).rate,0))<1e-8);
    const none=D.plan({},[],60,254);
    const blank=G.trace(none,D.metabolism(none));
    assert.equal(blank.start,null);
    assert.equal(blank.peak,0);
    assert.equal(blank.read(60).delta,0);
    assert.equal(blank.read(60).small,false);
    assert.throws(()=>blank.read(1.5),RangeError);
    assert.throws(()=>G.trace(run,ledger,{tau:0,scale:100}),RangeError);
    assert.throws(()=>G.response([0,2,1],G.data.fits.intake),RangeError);
    assert.throws(()=>G.study('__proto__'),RangeError);
    assert.throws(()=>G.interpolate([0,1],1.1),RangeError);
    const csv=G.csv(tuned).trim().split(String.fromCharCode(10));
    assert.equal(csv.length,662);
    assert(csv.every(row=>row.split(',').length===csv[0].split(',').length));
    assert(!csv.join('').match(/NaN|Infinity|undefined/));
    assert.equal(G.referenceCsv().trim().split(String.fromCharCode(10)).length,30);
    out.inputs=[...ledger.mass.absorbed];
    out.res=[...tuned.value];
    process.stdout.write(JSON.stringify(out));
    """,
                str(G.ASSETS),
            ],
            text=True,
            timeout=35,
        )
    )
    r = report()
    for k in ("breakfast", "dinner"):
        x = data[k]
        np.testing.assert_allclose(x["values"], r[k]["predictions"]["uptake"], atol=1e-7)
        np.testing.assert_allclose(x["control"], r[k]["predictions"]["accumulation"], atol=1e-7)
        ref = r["windows" if k == "dinner" else k]["scores"]
        assert x["mae"] == pytest.approx(ref["uptake"]["mae"])
        assert x["controlError"] == pytest.approx(ref["accumulation"]["mae"])
        assert x["pointError"] == pytest.approx(r[k]["scores"]["uptake"]["mae"])
    tau = 90
    ages = (np.arange(660) + 0.5) / tau
    expected = (
        1.5 * r["fits"]["uptake"]["gain"] * np.convolve(np.diff(data["inputs"]), ages * np.exp(1 - ages))
    )
    np.testing.assert_allclose(data["res"][1:], expected[:660], rtol=1e-9, atol=1e-9)
