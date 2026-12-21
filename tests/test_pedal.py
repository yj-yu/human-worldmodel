"""Synthetic omissions, paired contrasts and articulation for the indoor cycle."""

from __future__ import annotations

import json

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import pedal as P


def riders():
    # Known torque and speed dependence plus a person-specific offset.
    ids = np.repeat(np.arange(6), 9)
    setting = np.tile(np.arange(9), 6)
    truth = np.array(
        [5 + 4 * np.sin(P.PHASE), np.cos(P.PHASE), 3 * np.sin(2 * P.PHASE)]
    )
    values = P.design()["proposed"][setting] @ truth
    return P.Curves(ids, setting, values + (ids[:, None] - 2.5))


def test_omits_both_rider_and_settings_from_all_fits():
    data = riders()
    use = data.training(1, P.PAIR)
    assert use.sum() == 35
    assert not np.any(use & ((data.rider == 1) | np.isin(data.setting, P.PAIR)))
    pred = P.predictions(data, 1, P.PAIR)
    data.moment[~use] = np.nan
    for key, new in P.predictions(data, 1, P.PAIR).items():
        assert np.isfinite(new).all()
        np.testing.assert_array_equal(new, pred[key])


def test_equal_people_after_exclusions():
    data = riders()
    use = (data.rider > 0) | (data.setting == 0)
    fitted = P.fit(data, use)["mean"] @ P.BASIS
    np.testing.assert_allclose(
        fitted[0], (data.moment[0] + data.moment[9:].mean(axis=0) * 5) / 6, atol=1e-10
    )
    np.testing.assert_allclose(
        P.person_mean(np.array([5, 5, 8]), np.array([0.0, 10.0, 17.0])), [5, 17]
    )


def test_same_person_reference_reconstructs_known_additive_offset():
    data = riders()
    summary = P.evaluate(data)
    assert summary["primary"]["rows"] == 54
    assert summary["reference"]["rows"] == 48
    assert summary["reference"]["improved_with_reference"] == 6
    assert summary["reference"]["mae"]["corrected"] < 1e-10
    assert summary["reference"]["mae"]["copy"] > 0.6
    assert summary["matched"]["mae"]["proposed"] < 1e-10
    assert summary["matched"]["mae"]["torque"] > 1
    keep = (data.rider != 2) | (data.setting != P.CENTER)
    data = P.Curves(data.rider[keep], data.setting[keep], data.moment[keep])
    summary = P.evaluate(data)
    assert summary["primary"]["people"] == 6
    assert summary["reference"]["people"] == 5
    assert summary["matched"]["people"] == 6


def test_linkage_tracks_circle_and_preserves_lengths_at_arbitrary_phases():
    export = json.loads(P.RESULT.read_text())["browser"]
    theta = np.linspace(-2 * np.pi, 2 * np.pi, 2401)
    params = np.asarray([*export["linkage"], export["offset"]])
    height, setback = params[:2]
    q, pitch, r = P.aligned(params, theta - np.deg2rad(export["offset"]))
    alpha, knee, ankle = np.deg2rad(q)
    beta = np.deg2rad(pitch)
    assert np.all((r < P.A + P.B) & (r > abs(P.A - P.B)))
    np.testing.assert_allclose(ankle, beta - alpha + knee, atol=1e-12)
    up = (
        -P.A * np.cos(alpha)
        - P.B * np.cos(alpha - knee)
        - 0.095 * np.cos(beta)
        + P.FORWARD * np.sin(beta)
    )
    forward = (
        P.A * np.sin(alpha)
        + P.B * np.sin(alpha - knee)
        + 0.095 * np.sin(beta)
        + P.FORWARD * np.cos(beta)
    )
    np.testing.assert_allclose(up + height, 0.17 * np.cos(theta), atol=1e-12)
    np.testing.assert_allclose(forward - setback, 0.17 * np.sin(theta), atol=1e-12)
    np.testing.assert_allclose(q[:, 0], q[:, -1], atol=1e-12)
    centered = P.relative(q)
    np.testing.assert_array_equal(centered[1], q[1])
    np.testing.assert_allclose(centered[[0, 2]].mean(axis=1), 0, atol=1e-10)


def test_aggregate_vectors_and_manifest_are_consistent():
    results = json.loads(P.RESULT.read_text())
    assert P.FILES == results["files"]
    payload = P.ASSET.read_text().split(".PedalData = ")[1].strip().removesuffix(";")
    assert json.loads(payload) == results["browser"]
    primary = results["moments"]["primary"]
    assert primary["rows"] == sum(
        v["rows"] for v in results["moments"]["settings"].values()
    )
    assert primary["mae"] == results["browser"]["mae"]
    assert (
        results["motion"]["mae_degrees"]["display_post_hoc"]
        == results["browser"]["angleMAE"]
    )
    assert primary["limits"][0] < primary["delta"] < primary["limits"][1]


def test_browser_curve_equals_numpy_synthesis_on_every_degree():
    import shutil
    import subprocess

    if shutil.which("node") is None:
        pytest.skip("Node is required for the exported curves")
    script = """
        require('./hwm_pedal_data.js');
        require('./hwm_pedal_model.js');
        const M=HWMStudio.PedalModel,steps=Array.from({length:360},(_,i)=>i*Math.PI/180);
        console.log(JSON.stringify({
            leg:steps.map(theta=>{
                const v=M.leg(1,theta);
                return [v.thigh,v.flex,v.ankleAngle];
            }),
            moments:[60,80,100].flatMap(c=>[157,210,261].map(w=>{
                const f=M.predict(w,c);
                return steps.map(t=>[f.moment(t),f.baseline(t)]);
            }))
        }));
    """
    out = subprocess.run(
        ["node", "-e", script],
        check=True,
        cwd=P.ASSET.parent,
        capture_output=True,
        text=True,
        timeout=10,
    )
    browser = json.loads(out.stdout)
    export = json.loads(P.RESULT.read_text())["browser"]
    q = P.aligned(
        np.r_[export["linkage"], export["offset"]],
        P.PHASE - np.deg2rad(export["offset"]),
    )[0]
    np.testing.assert_allclose(browser["leg"], q.T, atol=1e-10, rtol=0)
    for i, k in enumerate(("proposed", "torque")):
        curves = P.design()[k] @ np.asarray(export[k]) @ P.BASIS
        np.testing.assert_allclose(
            np.asarray(browser["moments"])[:, :, i], curves, atol=1e-10, rtol=0
        )
