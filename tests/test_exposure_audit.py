"""Exercise paired glucose forecasts and the 150 min update in the browser kernel."""

import csv
import io
import json
import shutil
import subprocess

import pytest

from tools.evidence import exposure_response as v
from tools.evidence import exposure_return_score as compare
from tools.evidence import exposure_update_score as extra


@pytest.fixture(scope="module")
def browser():
    if not shutil.which("node"):
        pytest.skip("Requires node to run the Studio math")
    script = r"""
    const assert = require("node:assert/strict");
    globalThis.HWMStudio={};
    for(const k of ['_data','_flow','','_response_data','_response','_graph','_view','_audit','_lab'])
        require('./hwm_exposure'+k+'.js');
    const A=HWMStudio.ExposureAudit, D=HWMStudio.ExposureResponseData.audit;
    const base=A.changes(), update=A.updates(), manual=A.updates(1.23);
    for(const act of [()=>A.returned([1,2,3,4]),()=>A.returned([1,2,3,4,NaN]),
          ()=>A.update([1,2,0]),()=>A.update([1,2,3,4]),()=>A.update([1,2,3],1.51),
          ()=>A.update([1,2,3],-0.1),()=>A.update([1,2,3],NaN),
          ()=>A.choose(base,"met0"),()=>A.choose(update,"toString")])assert.throws(act,RangeError);
    assert.equal(A.choose(base,"met"),base.pairs.met);
    assert.equal(A.choose(update,"carrier"),update.groups.carrier);
    for(const [k,word] of [['change','전후 비교'],['update','150분 갱신']])
        assert.deepEqual(HWMStudio.ExposureLab.request('약물 실험실 '+word),{tab:'response',response:k});
    for(const z of Object.values(update.groups)){
        const a=z.y.slice(0,3);
        const {straight,half,offset,extra}=z.paths;
        for(const [gain,m] of [[0,straight],[0.5,half],[1,offset],[1.25,extra]])
            assert.deepEqual(A.update(a,gain).paths.custom.slice(3),m.slice(3));
        assert.equal(A.history(z,2),null);
        for(const i of [3,4]){
            const [lo,hi]=A.history(z,i);
            assert.ok(lo<offset[i] && hi>offset[i]);
        }
    }
    const out={base,update,paired:A.exportCsv(base),fixed:A.exportCsv(update),custom:A.exportCsv(manual)};
    const y=D.arms.met0.y, old=y.slice();
    y[7]+=45;
    const revised=A.changes();
    for(const kind of ['arms','pairs','parallel'])for(const [id,row] of Object.entries(base[kind]))
        assert.deepEqual(row.paths,revised[kind][id].paths);
    assert.notEqual(base.pairs.met.scores.damped.errors[7],revised.pairs.met.scores.damped.errors[7]);
    y[7]=old[7];
    const r=D.groups.carrier.y, rec=r.slice();
    r[3]+=17;r[4]-=22;
    const changed=A.updates().groups.carrier;
    assert.deepEqual(changed.paths,update.groups.carrier.paths);
    assert.notEqual(changed.scores.offset.errors[4],update.groups.carrier.scores.offset.errors[4]);
    r[3]=rec[3];r[4]=rec[4];
    console.log(JSON.stringify(out));
    """
    z = subprocess.run(
        ["node", "-e", script],
        cwd=v.TARGET.parent,
        check=False,
        text=True,
        capture_output=True,
    )
    assert not z.returncode, z.stderr
    return json.loads(z.stdout)


def check(records, summary, truth, predictions=None):
    assert records.keys() == truth["cases"].keys()
    assert summary.keys() == truth["methods"].keys()
    for m, s in summary.items():
        assert s == pytest.approx(truth["methods"][m]["pooled"]["mae"], abs=2e-5)
    for name, actual in records.items():
        target = truth["cases"][name]
        n = len(target["target"])
        assert actual["y"][-n:] == pytest.approx(target["target"], abs=2e-5)
        assert actual["study"] == target["study"]
        assert actual["scores"].keys() == target["errors"].keys()
        for m, row in actual["scores"].items():
            assert all(x is None for x in row["errors"][:-n])
            assert row["errors"][-n:] == pytest.approx(target["errors"][m], abs=2e-5)
            if predictions:
                assert actual["paths"][m][-n:] == pytest.approx(
                    predictions[name][m], abs=2e-5
                )


def test_twelve_methods_on_every_visit_pair_and_between_arm_change(browser):
    lock = compare.archive()
    truth = json.loads(compare.OUT.read_text())
    group = browser["base"]
    for kind, key in (("level", "arms"), ("change", "pairs"), ("parallel", "parallel")):
        paths = (
            {k: r["late"] for k, r in lock["fits"].items()} if kind == "level" else None
        )
        check(group[key], group["summary"][kind], truth[kind], paths)


def test_single_extra_reading_matches_locked_forecasts(browser):
    bank = browser["update"]
    paths = {k: r["pred"] for k, r in extra.archive()["groups"].items()}
    check(bank["groups"], bank["summary"], json.loads(extra.OUT.read_text()), paths)
    carrier = bank["groups"]["carrier"]
    assert carrier["y"][-1] < 70 < carrier["paths"]["offset"][-1]


@pytest.mark.parametrize(
    "key,count,lock",
    [
        ("paired", 19 * 12 * 8, compare.LOCK),
        ("fixed", 9 * 9 * 5, extra.LOCK),
        ("custom", 9 * 10 * 5, extra.LOCK),
    ],
)
def test_export_roles_and_units(browser, key, count, lock):
    data = list(csv.DictReader(io.StringIO(browser[key])))
    assert len(data) == count
    assert {r["archive"] for r in data} == {lock}
    assert all(
        r["custom_gain"] == ("" if r["model"] != "custom" else "1.23") for r in data
    )
    for row in data:
        t = int(row["minute"])
        known = t <= (120 if key == "paired" else 150)
        if known:
            assert row["role"] == (
                "unused" if t == 150 and row["model"] == "straight" else "early"
            )
            assert row["calculated_mg_dl"] == row["residual_mg_dl"] == ""
        else:
            assert row["role"] == "test"
            a, b, y = (
                float(row[k + "_mg_dl"]) for k in ("calculated", "residual", "observed")
            )
            assert a - b == pytest.approx(y, abs=3e-5)
        for field in ("past_low_mg_dl", "past_high_mg_dl"):
            assert bool(row[field]) == (row["model"] == "offset" and not known)
