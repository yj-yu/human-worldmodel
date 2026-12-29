"""Boundary, temporal support and exclusion tests for the MSC motor comparison."""

from __future__ import annotations

from collections import Counter
from dataclasses import replace
import json
from pathlib import Path

import numpy as np
import pytest

from tools.atlas import motor_sequence as seq
from tools.atlas import motor_sequence_io as io

BASE = (88, 242, 550, 704, 858, 1012, 1320, 1474, 1628, 1936)
LABELS = ("RHand", "RFoot", "LFoot", "Tongue", "LHand", "LFoot", "LHand", "RHand", "Tongue", "RFoot")
ORDER = tuple((start, io.DURATION, cue) for start, cue in zip(BASE, LABELS, strict=True))


def orders():
    rng = np.random.default_rng(643)
    for i in range(4):
        labels = rng.permutation(LABELS)
        yield tuple((a, 154, c) for a, c in zip(BASE, labels, strict=True))
        if i == 0:
            yield tuple((a + 22, 154, c) for a, c in zip(BASE, labels, strict=True))


def synthetic():
    """One person repeats an order and two timings share a cue list."""
    rng = np.random.default_rng(324)
    scans = []
    for p in range(5):
        for order in orders():
            y = rng.normal(size=(io.FRAMES, 4))
            mask = rng.random(io.FRAMES) > 0.05
            y[~mask] = np.nan
            scans.append(io.Scan(p, order, mask, y, y.copy(), (301, 291, 410, 196)))
    return [*scans, scans[0]]


def test_integer_clock_and_labels():
    raw = "onset\tduration\ttrial_type\n" + "".join(f"{a / 10}\t15.4\t{c}\n" for a, _, c in ORDER)
    assert io.parse(raw) == ORDER
    for field in ["8.81", "-2.2", "9.1", "13.2"]:
        with pytest.raises(ValueError):
            io.parse(raw.replace("8.8", field, 1))
    with pytest.raises(ValueError):
        io.parse(raw.replace("Tongue", "Lips"))
    assert seq.balanced(ORDER)
    assert not seq.balanced(io.parse(raw.replace("LFoot", "Tongue", 1)))
    assert seq.code(ORDER, np.array([-1, 0, 87, 88, 110, 241, 242, 396])).tolist() == [
        0,
        0,
        0,
        2,
        2,
        2,
        4,
        0,
    ]
    assert seq.code(ORDER, np.array([88, 109, 110, 241, 242, 264]), 22).tolist() == [0, 0, 2, 2, 0, 4]
    transfer = seq.legacy_inputs(ORDER)
    assert transfer[4, 0].tolist() == [1, 0, 0]
    assert transfer[11, 0].tolist() == [0, 1, 0]
    assert transfer[11, 1].tolist() == [1, 0, 0]
    assert not transfer[11, 7].any()
    assert transfer[32, 0].tolist() == [0, 0, 0]
    assert not seq.eligible(ORDER)[32:55].any()
    assert seq.eligible(ORDER)[55] and seq.eligible(ORDER).sum() == 58
    assert np.all(
        seq.eligible(ORDER)
        == np.array(
            [
                not any(cue == "Tongue" and a <= t < a + length + 350 for a, length, cue in ORDER)
                for t in seq.TIMES
            ]
        )
    )


def test_frozen_filters_on_their_native_clock_and_reversed_history():
    model = io.frozen()
    support = seq.support(model)
    assert len(support) == 40 and sum(support.values()) == 1771
    assert support[np.zeros((10, 3)).tobytes()] == 18
    x = seq.legacy_inputs(ORDER)
    for i, t in enumerate(seq.TIMES):
        for j in range(14):
            cue = next((c for a, b, c in ORDER if a <= t - 25 * j < a + b), "")
            assert x[i, j].tolist() == [int(cue.endswith("Hand")), int(cue.endswith("Foot")), 0]
    forecasts = seq.old_predictions(model, x)
    assert np.allclose(seq.old_predictions(model, x[:, :, [1, 0, 2]])["learned"], forecasts["swapped"])
    clock = seq.old_predictions(model, np.zeros_like(x))["clock"]
    assert np.array_equal(clock, forecasts["clock"])
    assert np.allclose(
        clock,
        seq.io.mt.predict(np.array(model["indicators"]), "learned", np.array(model["weights"]["learned"]))[
            seq.TIMES // 25
        ],
    )
    assert np.max(np.abs(forecasts["zero"])) == 0
    assert np.allclose(forecasts["current"][4], np.array(model["weights"]["current"][:2]).sum(axis=0))
    assert np.allclose(forecasts["fixed"][4], model["weights"]["fixed"][0])


def test_people_and_schedules_cannot_cross_the_fold():
    scans = synthetic()
    for ignore, n in ((False, 25), (True, 20)):
        folds = list(seq.blocks(scans, ignore))
        assert len(folds) == n
        assert np.all(np.sum([test for _, test in folds], axis=0) == 1)
        for train, test in folds:
            assert not (train & test).any()
            for i in np.flatnonzero(test):
                s = scans[i]
                for j, row in enumerate(scans):
                    same = (
                        [c for _, _, c in row.order] == [c for _, _, c in s.order]
                        if ignore
                        else row.order == s.order
                    )
                    assert train[j] == (row.person != s.person and not same)
                    assert test[j] == (row.person == s.person and same)
    baseline = seq.crossfit(scans)
    changed = [
        replace(s, observed=s.observed * 1e4) if s.person == 0 or s.order == scans[0].order else s
        for s in scans
    ]
    altered = seq.crossfit(changed)
    for k in seq.REFITS:
        assert np.array_equal(altered.forecasts[k][0], baseline.forecasts[k][0])
        assert not np.allclose(baseline.forecasts[k][1], altered.forecasts[k][1])


def test_full_rank_regression_and_augmented_solution_without_pooled_products():
    scans = synthetic()
    result = seq.crossfit(scans)
    test = scans[0]
    train = [r for r in scans if r.person != test.person and r.order != test.order]
    y = np.vstack([r.observed[r.keep] for r in train])
    for method in seq.REFITS[1:]:

        def predictors(s):
            return seq.design(seq.code(s.order, seq.TIMES), method)

        x = np.vstack([predictors(r)[r.keep] for r in train])
        data = y.copy()
        if method in ("learned", "pooled"):
            extra = np.eye(x.shape[1])[1:] * np.sqrt(10)
            x = np.vstack([x, extra])
            data = np.vstack([data, np.zeros((len(extra), 4))])
        b = np.linalg.lstsq(x, data, rcond=None)[0]
        assert np.allclose(predictors(test) @ b, result.forecasts[method][0], rtol=1e-10, atol=1e-11)
    for j in range(io.FRAMES):
        assert np.allclose(
            np.mean([r.observed[j] for r in train if r.keep[j]], axis=0), result.forecasts["clock"][0, j]
        )
    assert result.gram.shape == (61, 61)
    assert result.gram[0, 0] == sum(r.keep.sum() for r in scans)


def test_participant_weight_and_subsets():
    scans = synthetic()
    frozen = seq.io.frozen()
    results, pred, mask = seq.transfer(scans, frozen)
    check = results["support"]
    n = results["main"]["frames"]
    assert n == mask.sum() == check["inside"]["frames"] + check["outside"]["frames"]
    assert check["fractionOutside"] == round(check["outside"]["frames"] / n, 8)
    assert results["main"]["people"] == 5
    assert results["main"]["r"]["zero"] == {"people": 0, "quartiles": None}
    assert results["main"] == results["balanced"] == results["withoutMotionRegressors"]
    assert results["motionOnset"]["frames"] == n
    assert not np.isclose(
        results["motionOnset"]["rmse"]["learned"][1], results["main"]["rmse"]["learned"][1]
    )
    errors = []
    for i in range(5):
        sse = []
        for j, scan in enumerate(scans):
            if scan.person == i:
                sse.extend(
                    (
                        io.mt.difference(scan.observed[mask[j]])
                        - io.mt.difference(pred["learned"][j, mask[j]])
                    )
                    ** 2
                )
        errors.append(np.sqrt(sum(sse) / len(sse)))
    assert io.mt.quartiles(errors) == results["main"]["rmse"]["learned"]
    none = seq.scores(scans, pred, np.zeros_like(mask), seq.TRANSFER)
    assert none["people"] == 0 and none["rmse"]["fixed"] is None


def test_cache_bytes_and_msc_inventory():
    mapping = dict(io.inventory())
    assert len(mapping) == 200 and set(Counter(mapping.values()).values()) == {20}
    assert "sub-MSC10_ses-func11_task-motor_run-02" in mapping
    assert "sub-MSC10_ses-func06_task-motor_run-01" not in mapping
    values = dict(
        curves=np.ones((104, 1)),
        keep=np.ones(104, dtype=bool),
        rigid=np.zeros((104, 6)),
        cosines=np.zeros((104, 2)),
    )
    digest = io.digest_arrays(values)
    values["keep"][2] = False
    assert io.digest_arrays(values) != digest
    with pytest.raises(ValueError):
        io.load(Path(__file__).parent)


def test_display_does_not_replicate_people_or_report_thin_cells():
    from tools.atlas import motor_sequence_browser as view

    scans = synthetic()
    fit = seq.crossfit(scans)
    ids = [0, 5, 10, 15, 20, 25]
    with pytest.raises(ValueError):
        view.participants(scans, [0, 5, 10, 15, 25], fit.forecasts)
    # One repeated participant can supply two frames, with different signals.
    scans[-1] = replace(scans[-1], observed=scans[-1].observed + 0.3)
    curves = view.participants(scans, ids, fit.forecasts)
    assert curves.shape == (5, 104, 3, 7)
    k = int(np.flatnonzero(scans[0].keep)[0])
    assert np.allclose(curves[0, k, 0, :4], scans[0].observed[k] + 0.15)
    summary = view.series(curves)
    complete = np.stack([scans[j].keep for j in ids[:5]]).all(0)
    assert np.all(summary[~complete] == 0)
    assert np.all(summary[complete, 0] == 5)
    assert (
        np.max(np.abs(summary[complete, 1:8] / 1000 - np.median(curves[:, complete, 0], 0))) <= 0.000500001
    )
    assert np.all(summary[complete, 8:11] <= summary[complete, 5:8])
    assert np.all(summary[complete, 11:14] >= summary[complete, 5:8])
    assert np.allclose(curves[0, k, 0, 4:], seq.CONTRASTS @ curves[0, k, 0, :4])


def test_command_history_cannot_cross_a_scan_or_skip_a_censored_frame():
    from tools.atlas import motor_sequence_browser as view

    scans = synthetic()
    fit = seq.crossfit(scans)
    public = view.training(scans, fit)
    counts = Counter()
    for s in scans:
        codes = seq.code(s.order, seq.TIMES)
        for i in np.flatnonzero(s.keep):
            counts[int("".join(str(k) for k in codes[max(0, i - 11) : i + 1]), 6)] += 1
    assert public["histories"] == sorted(counts.items())
    assert sum(counts.values()) == public["gram"][0] and counts[0] > 0
    assert len(public["cross"]) == 61 and len(public["gram"]) == 1891


def test_browser_downloads_predict_the_same_frames_in_standalone_python(tmp_path):
    import csv
    import shutil
    import subprocess
    import sys
    from tools.atlas import motor_predict

    if not (node := shutil.which("node")):
        pytest.skip("Node required for browser filter exports")
    tests = Path(__file__).parent
    items = json.loads(subprocess.check_output([node, tests / "world_motor_sequence.cjs", "--round-trip"]))
    assert {item["model"]["selected"] for item in items} == set(motor_predict.MODELS)
    for item in items:
        model = item["model"]
        method = model["selected"]
        predictions = list(motor_predict.predict(model, model["blocks"], method))
        assert len(item["rows"]) == len(predictions) == seq.FRAMES
        for row, (_, _, cue, matches, values, small) in zip(item["rows"], predictions, strict=True):
            assert row[:2] == [cue, str(matches)]
            assert row[2:9] == ([""] * 7 if values is None else [f"{a:.8f}" for a in values])
            assert row[9] == f"{small:.8f}"
        if method != "learned":
            continue
        assert motor_predict.parse("RHand 12x, Rest 5s, LFoot 8x") == model["blocks"]
        path = tmp_path / "weights.json"
        path.write_text(json.dumps(model), encoding="utf8")
        out = subprocess.check_output(
            [sys.executable, "-I", "-S", motor_predict.__file__, path, "--penalty", "10"],
            text=True,
            cwd=tmp_path,
        )
        records = list(csv.reader(out.splitlines()))
        assert records[0][-1] == "symmetric_hand_pp"
        assert [row[2:] for row in records[1:]] == item["rows"]
        for bad in ["LFoot 2.2s", "Rest 230s", "LHand 1.5x", "Tongue 1x, Rest 1x"]:
            with pytest.raises(ValueError):
                list(motor_predict.predict(model, motor_predict.parse(bad)))
        with pytest.raises(ValueError):
            list(motor_predict.predict(model, model["blocks"], penalty=float("nan")))


def test_symmetric_filter_changes_only_sign_when_swapping_hands():
    from tools.atlas import motor_shape

    swapped = tuple((a, n, dict(LHand="RHand", RHand="LHand").get(k, k)) for a, n, k in ORDER)
    x = motor_shape.design(ORDER, "symmetric")
    y = motor_shape.design(swapped, "symmetric")
    assert x.shape == (104, 13) and np.all(x[:, 0] == 1)
    assert np.array_equal(x[:, 1:], -y[:, 1:])
    assert not x[:4, 1:].any()
    assert np.array_equal(x[4, 1:], [-1] + [0] * 11)
    assert np.array_equal(x[5:, 2:], x[4:-1, 1:-1])
    basis = motor_shape.basis()
    assert np.allclose(basis.sum(axis=0), [1, 0, 0])
    assert np.linalg.matrix_rank(basis) == 3
    main = motor_shape.design(ORDER, "flexible")
    assert main.shape == (104, 16)
    assert np.allclose(main[:, 1::3], seq.design(seq.code(ORDER, seq.TIMES), "fixed")[:, 1:])
    delayed = motor_shape.design(ORDER, "motionFlexible")
    assert np.allclose(delayed[:5, 1:], 0)
    assert np.allclose(delayed[5:11, 1:], main[4:10, 1:])
    assert not np.allclose(delayed[12, 1:], main[11, 1:])
    with pytest.raises(ValueError):
        motor_shape.design(ORDER, "future")
    shape = json.loads(motor_shape.FILE.read_text(encoding="utf8"))
    prior = json.loads((io.HERE / "motor_sequence_results.json").read_text(encoding="utf8"))
    assert shape["plan"] == motor_shape.PLAN
    assert shape["main"]["paired"]["fixed"] == prior["refit"]["leftRightHand"]["paired"]["fixed"]
    assert shape["main"]["rmse"]["learned"] == prior["refit"]["leftRightHand"]["rmse"]["learned"]
    assert [shape[k]["runs"] for k in ["main", "atLeastHalf", "atLeastThreeQuarters"]] == [199, 191, 119]


def test_motion_illustrations_close_the_cycle_and_preserve_each_toe_bone():
    import shutil
    import subprocess

    if not (node := shutil.which("node")):
        pytest.skip("Node required for motion geometry")
    subprocess.run([node, Path(__file__).with_name("world_motor_pose.cjs")], check=True, timeout=100)
