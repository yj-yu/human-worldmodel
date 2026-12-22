"""Omission, geometric deployment rules and browser parity for the room bicycle."""

from __future__ import annotations

import json
import shutil
import subprocess

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import home_pedal as H
from tools.evidence import pedal as P


def test_whole_rider_omission_and_common_phase_only():
    pytest.importorskip("scipy")
    sample = np.stack(
        [
            P.relative(H.apartment(np.array([-9.0, -11, 12, -1, 2, 0, 0, d]))[0])
            for d in (-8, 2, 10, 12)
        ]
    )
    fit = H.fit(sample[[0, 2, 3]].mean(axis=0))
    np.testing.assert_array_equal(fit["transfer"][:-1], fit["phase_only"][:-1])
    assert np.all(fit["flat"][:-1] == 0)
    assert all(-30 <= v[-1] <= 30 for v in fit.values())
    pred = H.predictions(sample, 1)
    sample[1] = np.nan
    for name, q in H.predictions(sample, 1).items():
        assert np.isfinite(q).all()
        np.testing.assert_array_equal(q, pred[name])
        np.testing.assert_allclose(q[[0, 2]].mean(axis=-1), 0, atol=1e-10)
        assert q[1].mean() > 10
        if name in fit:
            raw = H.apartment(fit[name])[0]
            np.testing.assert_allclose(q[1], raw[1], atol=1e-10)


def test_contrasts_pair_people_and_use_the_knee_channel():
    error = np.array([[2, 10, 7], [3, 9, 5], [4, 12, 6]], dtype=float)
    errors = {
        "transfer": error,
        "phase_only": error + [1, -2, 0],
        "apartment": error + [1, -3, 1],
    }
    summary = H.summarize(errors)
    for name, diff in zip(
        [
            "apartment_minus_transfer",
            "apartment_minus_phase_only",
            "phase_only_minus_transfer",
        ],
        [-3, -1, -2],
        strict=True,
    ):
        assert summary["paired_knee_degrees"][name] == {
            "difference": diff,
            "smaller": 3,
            "limits": [diff, diff],
        }
    assert summary["mae_degrees"]["apartment"]["combined"] == pytest.approx(
        errors["apartment"].mean()
    )


def test_deployment_requires_excursions_reach_and_both_error_targets():
    m = {"knee": 8.0, "combined": 5.0, "hipExcursion": 2.0, "ankleExcursion": 3.0}
    candidate = dict(m, knee=7, combined=4.8)
    mae = {"transfer": m, "apartment": candidate}
    span = {"knee": [10, 135], "pitch": [-40, 20]}
    geom = {"minimum_reach_margin_mm": 0, "ranges_degrees": span}
    assert H.eligible(mae, geom)
    for k, limit in m.items():
        v = limit if k in ("knee", "combined") else limit + 1.00001
        assert not H.eligible(dict(mae, apartment={**candidate, k: v}), geom)
    assert not H.eligible(mae, dict(geom, minimum_reach_margin_mm=-1e-6))
    for k, limits in span.items():
        for low, high in [(limits[0] - 1, limits[1]), (limits[0], limits[1] + 1)]:
            assert not H.eligible(
                mae, dict(geom, ranges_degrees={**span, k: [low, high]})
            )


def test_held_out_summary_and_geometry_agree_with_selected_parameters():
    report = json.loads(H.RESULT.read_text())
    assert report["files"] == {"monark.zip": P.FILES["monark.zip"]}
    assert report["participants"] == 13 and report["protocol"] == H.PROTOCOL
    assert report["credit"] == P.CREDIT[1]
    assert report["bootstrap"] == {"replicates": H.BOOTSTRAPS, "seed": H.SEED}
    selected = (
        "apartment"
        if H.eligible(report["mae_degrees"], report["geometry"]["apartment"])
        else "transfer"
    )
    assert selected == report["selection"]
    lab = json.loads(P.RESULT.read_text())["browser"]
    assert report["parameters"]["transfer"] == {
        "pitch": lab["linkage"][2:],
        "offset": lab["offset"],
    }
    for name, geometry in report["geometry"].items():
        data = report["parameters"][name]
        screen = H.screen(np.array([*data["pitch"], data["offset"]]))
        assert geometry["steps"] == screen["steps"] == 36000
        for joint, values in geometry["ranges_degrees"].items():
            np.testing.assert_allclose(
                screen["ranges_degrees"][joint], values, atol=1e-6
            )
        assert screen["minimum_reach_margin_mm"] == pytest.approx(
            geometry["minimum_reach_margin_mm"], abs=1e-5
        )
    for name, contrast in report["paired_knee_degrees"].items():
        a, b = name.split("_minus_")
        mae = report["mae_degrees"]
        assert mae[a]["knee"] - mae[b]["knee"] == pytest.approx(
            contrast["difference"], abs=2e-7
        )
        assert 0 <= contrast["smaller"] <= report["participants"]


@pytest.mark.skipif(
    not shutil.which("node"), reason="Node is required for the browser linkage"
)
def test_rendered_joint_centres_match_python_for_every_degree():
    # Compare the ball-and-socket geometry to the actual JS joint centres
    # and UI flexion, including the half-cycle shift of the other foot.
    script = """
    for (const m of ['home_mesh','walkway_motion','home_gait','home_limbs','pedal_data','pedal_model','home_pedal'])
        require('./hwm_' + m + '.js');
    const H=HWMStudio.HomePedal, deg=180/Math.PI;
    const cycle=H.cycle({kind:'ergometer',watts:170,rpm:80});
    const limbs=Array.from({length:360},(_,i)=>{
        const angles=cycle.angles(i/360);
        return H.pose(cycle.at(i/360)).map(({hip,knee,ankle,boot},j)=>{
            const angle=(a,b)=>deg*Math.atan2(a[2]-b[2],a[1]-b[1]);
            return [angle(hip,knee),angles[j],boot.pitch*deg-angle(knee,ankle),boot.pitch*deg,
                Math.hypot(...ankle.map((v,k)=>v-hip[k]))];
        });
    });
    console.log(JSON.stringify({limbs,fit:H.fit}));
    """
    proc = subprocess.run(
        ["node", "-e", script],
        cwd=P.ASSET.parent,
        capture_output=True,
        check=True,
        text=True,
    )
    data = json.loads(proc.stdout)
    report = json.loads(H.RESULT.read_text())
    params = report["parameters"][report["selection"]]
    assert data["fit"] == params
    for i in [0, 1]:
        phase = P.PHASE + i * np.pi - np.deg2rad(params["offset"])
        q, pitch, r = H.apartment(np.array([*params["pitch"], params["offset"]]), phase)
        actual = np.asarray(data["limbs"])[:, i, :].T
        np.testing.assert_allclose(actual, np.stack([*q, pitch, r]), atol=1e-10, rtol=0)
