"""Inspect window coverage with offline Chromium. No external requests or images."""

import argparse
import json
import shutil

from home_browser import ASSETS, launch, room_page
from playwright.sync_api import sync_playwright

EXTRA = "home_section home_watch_rig home_optics home_dial home_air home_hob garment_data home_garment home_forehead home_moisture home_wipe"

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


WIPE = """
() => {
  const S=HWMStudio, C=S.HomeWipe,M=S.HomeMap,room=window.testRoom;
  const canvas=document.getElementById('out'),gl=canvas.getContext('webgl2');
  const w=canvas.clientWidth,h=canvas.clientHeight;
  const day=S.HomeDay.wait(S.HomeDay.climate(S.HomeDay.initial(),25,80),15);
  const state={...S.HomePlayer.initial(),at:day.at,shown:day,data:day.run.data,minute:495,
    lights:'auto',temperature:25,humidity:80,air:1,weatherTime:1.34};
  const results=[];
  const strokes=[[[ -.98,1.59],[-.52,1.38]],[[.11,1.65],[.35,1.48]],[[2.82,1.86],[3.28,1.62]]];
  const events=strokes.map(([a,b],i)=>{
    const pen=C.brush(i);pen.move(a);pen.move(b);
    return pen.event(day.at);
  });
  const wipes=C.schedule(events);
  const record=S.HomeMoisture.create(day,{wipes}).read();
  const drops=record.patches.map(p=>p[0].depth);
  const wipeMask=wipes.picture(record);
  const shots=[
    [[-.56,1.5,-2.34],[-.42,1.48,-3.791],1.12],
    [[-4.11,1.59,.28],[-4.84,1.5,.33],1.12],
    [[3.36,1.75,-2.23],[3.17,1.7,-3.791],.96],
  ];
  for(const [zone,opening,sky] of [[0,0,'clear'],[0,43,'clear'],[0,100,'clear'],
    [0,80,'rain'],[1,0,'snow'],[2,0,'clear']]){
    const [eye,target,fov]=shots[zone];
    const common={...state,opening,sky,windowShot:{eye,target,fov}};
    const view=S.HomeRender.camera(w,h,common,room.rig);
    function frame(dewdrops,mask){
      room.render(view,{...common,dewdrops,wipeMask:mask},false);
      const bytes=new Uint8Array(w*h*4);
      gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
      if(canvas.width!==w||canvas.height!==h||gl.getError()||gl.isContextLost())throw Error('frame error');
      return bytes;
    }
    const dry=frame([0,0,0]),wet=frame(drops),wiped=frame(drops,wipeMask),undo=frame(drops);
    const glass=room.glassProbe();
    if(!glass||glass!==room.glassProbe()||gl.getError())throw Error('mask readback');
    let covered=0,hitThrough=0;
    const [[x,y],[end,top]]=strokes[zone],dx=end-x,dy=top-y;
    let inside=0,wrong=0,visible=0,outside=0,spill=0,rewind=0,xc=0,count=0;
    for(let i=0;i<wet.length;i+=4){
      const u=(i/4%w)+.5,v=h-Math.floor(i/(w*4))-.5;
      let delta=0,err=0;
      for(let j=i;j<i+3;j++){
        delta=Math.max(delta,Math.abs(wet[j]-wiped[j]));
        err=Math.max(err,Math.abs(dry[j]-wiped[j]));
        rewind=Math.max(rewind,Math.abs(undo[j]-wet[j]));
      }
      if(delta>4){xc+=u;count++;}
      const {origin:o,direction:d}=view.ray(u,v);
      const a=zone===1?0:2;
      const plane=zone===0?M.sash.track:M.glazing[zone===1?1:0].at;
      const k=(plane-o[a])/d[a];
      const x0=o[2-a]+d[2-a]*k-(zone===0?M.sash.travel*opening/100:0)-x,y0=o[1]+d[1]*k-y;
      const f=Math.max(0,Math.min(1,(x0*dx+y0*dy)/(dx*dx+dy*dy)));
      const radius=Math.hypot(x0-f*dx,y0-f*dy);
      if(radius<C.radius-.014){
        if(err>1)wrong++;
        if(glass(u,v,zone)){
          inside++;
          if(delta>4)visible++;
        }else{
          covered++;
          if(delta>1&&![[-2,0],[0,-2],[2,0],[0,2]].some(([a,b])=>glass(u+a,v+b,zone)))hitThrough++;
        }
      }
      if(radius>C.radius+.014){
        outside++;
        if(delta>1)spill++;
      }
    }
    results.push({zone,opening,sky,inside,covered,hitThrough,visible,wrong,outside,spill,rewind,centre:xc/count});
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
            wipes = page.evaluate(WIPE)
            print(json.dumps(wipes, indent=2))
            for row in wipes:
                if (
                    row["inside"] < 300
                    or row["visible"] < 0.80 * row["inside"]
                    or row["wrong"]
                    or row["hitThrough"]
                    or (row["opening"] == 100 and row["covered"] < 300)
                    or row["spill"]
                    or row["rewind"] > 1
                ):
                    raise AssertionError(row)
            centres = [row["centre"] for row in wipes[:3]]
            if not centres[0] + 50 < centres[1] < centres[2] - 50:
                raise AssertionError(centres)
        finally:
            browser.close()


if __name__ == "__main__":
    main()
