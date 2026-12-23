"""The lab runs as a non-mutating instrument on the existing home canvas."""

import shutil
import subprocess
from pathlib import Path

import pytest

from tools.atlas.home_browser import ASSETS, launch


def test_night_requires_a_complete_request_and_keeps_the_camera_in_bounds():
    if not shutil.which("node"):
        pytest.skip("Node checks the lab intent and camera")
    subprocess.run(
        [
            "node",
            "-e",
            """
const assert=require('node:assert/strict');
for(const k of ['dynamics','home_night_data','home_night','home_bedside','home_night_view'])require('./hwm_'+k);
const {request}=HWMStudio.HomeNightView;
for(const line of ['30분 잠자기','5분 뒤 깨워 줘','수면 실험 후 물 200mL',
  '수면 실험 5분 뒤 0분 깨우기','수면 실험 65세로 바꿔',
  'sleep lab age 115','sleep lab wake after 6 hours for 3 min',
  'sleep lab wake after 3 min for 2 min then have breakfast',
  'sleep lab wake after 5 min for 31 min','wake after 30 min'])
  assert.equal(request(line),undefined,line);
for(const line of ['수면 실험 2시간 35분 뒤 5분 깨우기', 'sleep lab wake after 155 min for 5 min.',
                   '수면실험 155분 후 5분간 깨워 줘','Sleep lab wake me after 2h 35m for 5m'])
  assert.deepEqual(request(line),{force:{at:310,length:10}});
assert.deepEqual(request('수면 실험실 63세 1시간 뒤 4분 깨워'),{age:65,force:{at:120,length:8}});
assert.deepEqual(request('sleep lab age 25'),{age:25});
assert.deepEqual(request('수면 실험'),{});
assert.deepEqual(request('수면 실험 맥박 2시간 35분 뒤 5분 깨우기'),{pulse:'sleep',force:{at:310,length:10}});
assert.deepEqual(request('sleep lab age 25 stage pulse'),{age:25,pulse:'stages'});
assert.deepEqual(request('수면 실험 단계별 맥박'),{pulse:'stages'});
assert.equal(request('수면 실험 맥박 10분 보고 침대로 가기'),undefined);
const {camera}=HWMStudio.HomeBedside;
for(const [w,h,width,height] of [[1440,900,1008,900],[390,844,390,366],[667,375,357,375]])
 for(const view of ['','wide','face','clock'])for(const azimuth of [-2,0,2])for(const tilt of [-.72,0,1.1]) {
   const f=camera({view,width,height,azimuth,tilt},w/h,h);
   const [x,y,z]=f.eye;
   assert.ok(x>2&&x<4.74&&y>.29&&y<2.6&&z> -3.45&&z<.49);
   assert.ok(f.distance>.24&&f.fov>0&&f.fov<Math.PI);
   assert.ok(Math.abs(w*(1-f.shift[0])-width)<1e-6);
   assert.ok(Math.abs(h*(1+f.shift[1])-height)<1e-6);
 }
""",
        ],
        cwd=ASSETS,
        check=True,
        timeout=15,
    )


def test_paired_night_lab_offline():
    pw_api = pytest.importorskip("playwright.sync_api")
    with pw_api.sync_playwright() as pw:
        binary = (
            shutil.which("chromium")
            or shutil.which("google-chrome")
            or pw.chromium.executable_path
        )
        if not Path(binary).is_file():
            pytest.skip("Chromium required")
        browser = launch(pw, binary)
        try:
            page = browser.new_page(viewport={"width": 390, "height": 844})
            errors = []
            page.on("pageerror", errors.append)
            page.context.set_offline(True)
            page.set_content('<section id="hm-root" style="height:100vh"></section>')
            page.add_style_tag(path=ASSETS / "studio.css")
            for name in (
                "dynamics",
                "home_sun",
                "world_view",
                "home_night_data",
                "home_night",
                "home_night_trials",
                "home_bedside",
                "home_night_view",
            ):
                page.add_script_tag(path=ASSETS / f"hwm_{name}.js")
            page.evaluate("""()=>{
            const {HomeNightView:V}=HWMStudio;
            const t=(ko,en)=>en;
            const btn=(key,title,body,cls,extra)=>`<button type="button" data-hm="${key}" ${extra}>${body||title}</button>`;
            const scope=document.getElementById('hm-root');
            scope.innerHTML=V.markup(t,btn);
            window.demo=V.create({scope,t,signal:(new AbortController()).signal,
              interactive(){},redraw(){},save(blob,name){window.file=blob.text()}});
            scope.onclick=e=>{const k=e.target.closest('button')?.dataset.hm;if(k)demo.command(k.slice(6))};
            window.day={at:4,start:1350,log:[{at:2,action:{kind:'asleep'}}],run:{data:{pressure:[60,61,62,60,58]}}};
            window.before=JSON.stringify(day);
            demo.show({shown:day},V.request('수면 실험 2시간 35분 뒤 5분 깨우기'),true,true);
            }""")
            initial = page.evaluate("window.before")

            def click(k):
                page.locator(f'[data-hm="night-{k}"]').click()

            assert page.input_value("#hn-origin") == "recent"
            assert page.inner_text("#hn-at") == "01:07:00"
            assert page.text_content("#hn-led") == "01:07"
            assert page.get_attribute("#hm-night", "data-awake") == "true"
            click("a")
            assert page.get_attribute("#hm-night", "data-awake") == "false"
            click("totals")
            assert "58 min" in page.inner_text("#hn-gap")
            click("csv")
            rows = page.evaluate("file").strip().splitlines()
            assert len(rows) == 1441
            assert sum(r.split(",")[8] == "1" for r in rows[1:]) == 10
            click("pulse")
            assert "56.5 → 56.5" in page.inner_text("#hn-rate-a")
            assert "56.5 → 58.4" in page.inner_text("#hn-rate-b")
            assert page.text_content("#hn-led") == "♥56.5"
            click("zoom")
            assert page.get_attribute("#hn-bpm-seek", "min") == "300"
            page.press("#hn-bpm-seek", "ArrowRight")
            assert page.input_value("#hn-seek") == "311"
            click("rate-b")
            assert page.inner_text("#hn-read") == "58.4"
            assert page.text_content("#hn-led") == "♥58.4"
            page.select_option("#hn-response", "stages")
            page.fill("#hn-baseline", "105")
            page.press("#hn-baseline", "Tab")
            click("peak")
            assert page.input_value("#hn-seek") == "315"
            assert page.inner_text("#hn-read") == "104.9"
            assert "Peak gap +4.8" in page.inner_text("#hn-largest")
            click("csv")
            meter = page.evaluate("file").strip().splitlines()
            assert [r.rsplit(",", 4)[0] for r in rows] == [
                r.rsplit(",", 4)[0] for r in meter
            ]
            assert all(r.rsplit(",", 4)[1:3] == ["105", "stages"] for r in meter[1:])
            page.fill("#hn-baseline", "39.9")
            page.press("#hn-baseline", "Tab")
            assert page.input_value("#hn-baseline") == "105"
            click("reset-rate")
            page.select_option("#hn-response", "none")
            assert page.is_disabled('[data-hm="night-peak"]')
            assert page.inner_text("#hn-read") == "60.0"
            page.select_option("#hn-response", "sleep")
            click("rate-a")
            page.press("#hn-bpm-seek", "Home")
            for _ in range(10):
                page.press("#hn-bpm-seek", "ArrowRight")
            assert page.input_value("#hn-seek") == "310"
            click("meter")
            assert page.is_hidden("#hn-pulse")
            assert page.is_visible("#hn-totals")
            assert page.text_content("#hn-led") == "01:07"
            click("trials")
            click("resume")
            page.wait_for_selector("#hn-results:visible")
            assert "123" in page.inner_text("#hn-counts")
            assert "52–128" in page.text_content("#hn-bound")
            click("pairs")
            table = page.evaluate("file").strip().splitlines()
            assert len(table) == 129
            assert table[3].split(",")[7:10] == ["1", "310", "4"]
            page.focus("#hn-rank")
            page.keyboard.press("End")
            assert "+76.5 min" in page.inner_text("#hn-values")
            click("replay")
            assert "Seed 4" in page.inner_text("#hn-suffix")
            assert "+76.5" in page.inner_text("#hn-sum")
            assert page.input_value("#hn-seek") == "310"
            assert page.get_attribute("#hm-night", "data-path") == "b"
            assert page.is_hidden("#hn-nav")
            click("meter")
            assert page.is_visible("#hn-pulse")
            click("meter")
            assert page.is_visible("#hn-totals")
            click("csv")
            pair = page.evaluate("file").strip().splitlines()
            assert len(pair) == 1441
            assert pair[0].endswith(",prefix_seed,preserved_epochs")
            assert all(
                row.endswith(",1,310") and row.split(",")[3] == "4" for row in pair[1:]
            )
            click("next")
            click("return")
            assert page.input_value("#hn-seek") == "310"
            assert page.input_value("#hn-rank") == "127"
            assert page.get_attribute("#hm-night", "data-path") == "a"
            click("csv")
            assert page.evaluate("file").strip().splitlines() == rows
            click("min")
            assert page.input_value("#hn-rank") == "0"
            page.select_option("#hn-measure", "pressure")
            assert "pp" in page.inner_text("#hn-values")
            click("edit")
            click("clear")
            assert page.is_hidden("#hn-results")
            assert page.get_attribute("#hn-diff", "d") == ""
            page.focus("#hn-seek")
            page.keyboard.press("End")
            click("wake")
            assert "0.5 min" in page.inner_text("#hn-range")
            page.select_option("#hn-model", "age")
            assert page.is_visible("#hn-age")
            assert page.evaluate(
                "document.querySelector('#hn-panel').scrollWidth <= document.querySelector('#hn-panel').clientWidth + 1"
            )
            click("play")
            assert page.evaluate("demo.advance(0.2,true,false)")
            assert 1 <= int(page.input_value("#hn-seek")) <= 5
            page.evaluate("""()=>{
                demo.command('trials');
                demo.command('repeat');
                demo.hide();
                demo.show({shown:day},{},true,true);
            }""")
            click("trials")
            assert page.is_enabled('[data-hm="night-repeat"]')
            assert page.is_hidden("#hn-progress")
            assert page.is_hidden("#hn-results")
            page.evaluate("demo.hide()")
            assert not page.evaluate("demo.advance(1,false,false)")
            assert page.evaluate("JSON.stringify(day)") == initial
            assert not errors
        finally:
            browser.close()
