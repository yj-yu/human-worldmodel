"""Every public coefficient keeps the same value in Python and the JS VM."""

import json
import shutil
import subprocess

import pytest

from tools.evidence import (
    composition_assets,
    gru_transport,
    history_assets,
    stream_assets,
)


def test_transport_is_decimal_and_refuses_loss_or_unconsumed_data():
    # Casting the original to float32 and then formatting in JS can round
    # this halfway value to 0.286132813, changing a pinned model.
    data = {
        "models": {
            "arm": {
                "net": [{"v": [0.286132812, -2.351, 0.0], "m": [[0.07, 0.320000001]]}]
            }
        }
    }
    text = gru_transport.dumps(data)
    assert gru_transport.loads(text) == data
    for value in [1 / 3, float("inf"), float("nan"), -0.0, 1e-280]:
        data["models"]["arm"]["net"][0]["v"][0] = value
        with pytest.raises(ValueError):
            gru_transport.dumps(data)
    for rows, width in ((0, 2), (0, 7), (-1, 3)):
        packed = json.loads(text)
        packed["models"]["arm"]["net"]["shapes"][0]["v"] = [rows, width]
        with pytest.raises(ValueError):
            gru_transport.loads(json.dumps(packed))


@pytest.mark.skipif(not shutil.which("node"), reason="Node checks every JS coefficient")
def test_decoding_round_trips_all_ten_models_and_remains_lazy():
    expected = {}
    for name, export in (
        ("CompositionData", composition_assets),
        ("HistoryData", history_assets),
        ("StreamData", stream_assets),
    ):
        # render() verifies the original tensor digests for each arm.
        assert export.render() == export.ASSET.read_text()
        expected[name] = [export.ASSET.name, export.stored()]
    subprocess.run(
        [
            "node",
            "-e",
            """
const assert=require('node:assert/strict');
const expected=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
let calls=0;
const decode=globalThis.atob;
globalThis.atob = data=>{calls++;return decode(data);};
globalThis.HWMStudio={};
for (const [field,[filename]] of Object.entries(expected)){
  require('./'+filename);
  assert.ok(HWMStudio[field].models);
}
assert.equal(calls,0);
for (const [field,[,data]] of Object.entries(expected)) {
  for(const model of Object.values(HWMStudio[field].models)){
    assert.strictEqual(model.net,model.net);
  }
  assert.deepEqual(HWMStudio[field],data);
}
assert.equal(calls,10);
""",
        ],
        input=json.dumps(expected),
        cwd=stream_assets.ASSET.parent,
        text=True,
        check=True,
        timeout=25,
    )
