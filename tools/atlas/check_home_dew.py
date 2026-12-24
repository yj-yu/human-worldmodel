"""Inspect window coverage with offline Chromium. No external requests or images."""

import argparse
import json
import shutil

from home_browser import ASSETS, launch, room_page
from playwright.sync_api import sync_playwright

EXTRA = "home_section home_watch_rig home_optics home_dial home_air home_hob garment_data home_garment home_forehead home_moisture"

PROBE = """
() => {
  const S=HWMStudio, H=S.HomeDay, M=S.HomeMap;
  const room=window.testRoom, canvas=document.getElementById('out');
  const gl=canvas.getContext('webgl2');
  const day=H.wait(H.climate(H.initial(),25,80),15);
  const expected=S.HomeMoisture.depths(day);
  if(!expected.every(x=>x>2)) throw Error('test window must be wet');
  const width=canvas.clientWidth,height=canvas.clientHeight,results=[];
  const common={...S.HomePlayer.initial(),at:day.at,shown:day,data:day.run.data,minute:495,
    lights:'auto',temperature:25,humidity:80,air:1,opening:100,weatherTime:1.34,
    windowShot:{eye:[-1.28,1.48,-2.7],target:[-.88,1.4,-3.791],fov:1.13}};
  const view=S.HomeRender.camera(width,height,common,room.rig);
  for(const [sky,move] of [['clear',false],['clear',true],['rain',true],['snow',false]]){
    function frame(dewdrops){
      room.render(view,{...common,sky,dewdrops},move);
      const pixels=new Uint8Array(canvas.width*canvas.height*4);
      gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      if(gl.getError()!==0||gl.isContextLost())throw Error('WebGL error');
      return pixels;
    }
    const dry=frame([0,0,0]),wet=frame(),right=frame([expected[0],0,0]),back=frame([0,0,0]);
    let gap=0,spilled=0,changed=0,left=0,onRight=0,alias=0,rewind=0;
    const w=canvas.width,h=canvas.height;
    for(let i=0;i<wet.length;i+=4){
      const u=(i/4%w+.5)*width/w,v=(1-(Math.floor(i/(w*4))+.5)/h)*height;
      const {origin:o,direction:d}=view.ray(u,v);
      const y=o[1]+(-3.791-o[2])*d[1]/d[2];
      const x=o[0]+(-3.791-o[2])*d[0]/d[2];
      const rail=o[0]+(M.sash.track-o[2])*d[0]/d[2];
      let delta=0,altered=0;
      for(let k=i;k<i+3;k++){
        delta=Math.max(delta,Math.abs(wet[k]-dry[k]));
        altered=Math.max(altered,Math.abs(right[k]-dry[k]));
        rewind=Math.max(rewind,Math.abs(back[k]-dry[k]));
      }
      if(delta>3)changed++;
      if(y<.25||y>2.29)continue;
      if(x>M.sash.origin+.07&&x<-.12&&rail<M.sash.origin+M.sash.travel-.07){
        gap++;
        if(delta>1||altered>1)spilled++;
      }
      if(x< -1.64){
        if(delta>3)left++;
        if(altered>1)alias++;
      }
      if(x>-.1&&altered>3)onRight++;
    }
    results.push({sky,move,w,h,gap,spilled,changed,left,onRight,alias,rewind});
  }
  return results;
}
"""


def main():
    args = argparse.ArgumentParser()
    args.add_argument("--chromium", default=shutil.which("chromium"))
    cfg = args.parse_args()
    with sync_playwright() as pw:
        browser = launch(pw, cfg.chromium or pw.chromium.executable_path)
        try:
            page = room_page(browser, 660, 406)
            for name in EXTRA.split():
                page.add_script_tag(path=ASSETS / f"hwm_{name}.js")
            page.evaluate(
                "window.testRoom=HWMStudio.HomeRender.create(document.getElementById('out'),()=>{});void 0"
            )
            page.wait_for_function(
                "testRoom.info().ready && testRoom.info().glossy", timeout=90000
            )
            results = page.evaluate(PROBE)
            print(json.dumps(results, indent=2))
            for row in results:
                if (
                    min(row["gap"], row["left"], row["onRight"]) < 200
                    or row["alias"]
                    or row["spilled"]
                    or row["rewind"] > 1
                ):
                    raise AssertionError(row)
        finally:
            browser.close()


if __name__ == "__main__":
    main()
