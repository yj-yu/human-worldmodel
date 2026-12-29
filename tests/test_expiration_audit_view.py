"""Model inputs must remain independent of the assessment-only display."""

from tools.evidence import expiration_audit_view as view


def test_available_scores_are_separate_from_fitting_and_keep_their_denominators():
    assert view.FILE.read_text(encoding="utf8") == view.render()
    original = view.payload()["original"]
    following = view.payload()["following"]
    assert (original["n"], following["inputs"], following["n"]) == (3850, 4008, 3697)
    assert (following["warnings"], following["warned"]) == (1400, 1181)
    people = following["people"]
    assert people == sorted(people, reverse=True)
    assert (people[0], people[9], people[20], people[-1]) == (4008, 3945, 3829, 3697)
    for sample in original, following:
        assert list(sample["scores"]) == list(view.audit.MODELS)
        for row in sample["scores"].values():
            assert len(row["byTime"]) == 50
            assert all(0 <= v < 180 for v in row["byTime"])
            assert row["median"] <= row["p90"]
            assert row["unflagged"] < row["mean"] < row["flagged"]
    original_joint = original["scores"]["joint"]
    assert original_joint["mean"] == 50.84
    assert abs(sum(original_joint["byTime"]) / 50 - original_joint["mean"]) < 0.01
    joint = following["scores"]["joint"]
    assert [joint[k] for k in ("mean", "p90", "flagged", "unflagged")] == [52.83, 112.35, 75.94, 43.63]
    assert [joint["byTime"][i] for i in (0, 9, 49)] == [5.16, 39.88, 72]
    # People drop out over time. The mean of varying-denominator errors
    # is not the complete-case trajectory mean.
    assert abs(sum(joint["byTime"]) / 50 - joint["mean"]) > 0.1
    assert "following" not in view.browser.load()
