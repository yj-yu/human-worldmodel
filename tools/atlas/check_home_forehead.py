"""Check the moving forehead comparison against single-condition WebGL frames."""

import argparse
import json

from home_browser import ASSETS, launch, room_page
from playwright.sync_api import sync_playwright

EXTRA = "home_section home_watch_rig home_optics home_dial garment_data home_garment home_forehead"

PROBE = """
() => {
  const S=HWMStudio, H=S.HomeDay, F=S.HomeForehead;
  const room=window.testRoom, canvas=document.getElementById('out');
  const gl=canvas.getContext('webgl2');
  const day=H.initial();
  const pair=F.pair(day,{watts:100,work:12,rest:20,air:3});
  const state={...S.HomePlayer.initial(),follow:true,zoom:1,at:0,shown:day,
      minute:480,data:day.run.data,lights:'auto',temperature:22,humidity:50,air:1,opening:0};
  const rows=['room','fan'].map(k=>F.read(pair[k],'site',pair.split+3));
  if(!(rows[0].depth>rows[1].depth && rows[1].depth>0)) throw Error('no contrast');
  function draw(azimuth,move,mode){
    const s={...state,portrait:{forehead:true,autoFocus:true,azimuth,tilt:0,zoom:1,frame:{}}};
    if(mode==='A'||mode==='B')s.forehead=rows[mode==='A'?0:1];
    if(typeof mode==='number'){
      [s.forehead,s.foreheadB]=rows;
      s.foreheadLine=mode;
    }
    room.rig.reset();
    const view=S.HomeRender.camera(canvas.clientWidth,canvas.clientHeight,s,room.rig);
    room.render(view,s,move);
    const w=canvas.width,h=canvas.height;
    const out=new Uint8Array(w*h*4);
    gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,out);
    if(gl.getError()||gl.isContextLost())throw Error('WebGL readback');
    return out;
  }
  const results=[];
  for(const [azimuth,move] of [[0,false],[.43,false],[-.24,true]]){
    const frame=mode=>draw(azimuth,move,mode);
    const dry=frame('dry'),a=frame('A'),b=frame('B');
    if(!a.some((v,i)=>v!==b[i]))throw Error('no visible response');
    for(const fraction of [.33,.62]){
      const both=frame(fraction);
      const changed=[0,0],mismatch=[0,0];
      const w=canvas.width;
      for(let i=0;i<both.length;i+=4){
        const x=i/4%w;
        // Exclude the footprint of the portrait depth-of-field filter.
        if(Math.abs(x+.5-fraction*w)<16)continue;
        const j=+(x+.5>=fraction*w);
        let delta=0,error=0;
        for(let k=i;k<i+3;k++){
          delta=Math.max(delta,Math.abs(a[k]-b[k]));
          error=Math.max(error,Math.abs(both[k]-(j?b:a)[k]));
        }
        if(delta>2)changed[j]++;
        if(error>1)mismatch[j]++;
      }
      results.push({azimuth,move,fraction,w,changed,mismatch});
    }
    const back=frame('dry');
    if(back.some((v,i)=>Math.abs(v-dry[i])>1))throw Error('wet pixels after rewind');
  }
  return results;
}
"""


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--chromium", default="/usr/bin/chromium")
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = launch(pw, args.chromium)
        try:
            page = room_page(browser, 780, 528)
            for name in EXTRA.split():
                page.add_script_tag(path=ASSETS / f"hwm_{name}.js")
            page.evaluate(
                "window.testRoom=HWMStudio.HomeRender.create(document.getElementById('out'),()=>{});void 0"
            )
            page.wait_for_function("testRoom.info().ready", timeout=90000)
            results = page.evaluate(PROBE)
            print(json.dumps(results, indent=2))
            for row in results:
                if min(row["changed"]) < 20 or any(row["mismatch"]):
                    raise AssertionError(row)
        finally:
            browser.close()


if __name__ == "__main__":
    main()
