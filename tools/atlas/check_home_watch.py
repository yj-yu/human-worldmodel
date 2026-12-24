"""Compare full repaints with wrist-dial-only updates on software WebGL."""

import argparse
import json

from home_browser import ASSETS, launch, room_page
from playwright.sync_api import sync_playwright

# Render the idle arm without entering the sensor panel. Deliberately
# retain the scene object while changing an observation at the same minute.
STANDBY = """()=>{
 const S=HWMStudio, M=S.HomeMesh, room=testRoom, canvas=document.getElementById('out');
 const gl=canvas.getContext('webgl2'), W=canvas.clientWidth, H=canvas.clientHeight;
 const data=S.HomeDay.initial().run.data;
 const s={...S.HomePlayer.initial(),follow:true,plan:false,zoom:1,at:0,
     data,minute:480,sunMinute:480,lights:'auto',temperature:22,humidity:50,air:1,opening:0};
 const limb=S.HomeWatchRig.pose(s,0),target=limb.display;
 const eye=M.add(target,M.scale(limb.world[2],.28));
 const camera={frame:()=>({target,eye,up:limb.world[1],body:true,fov:.35})};
 const view=S.HomeRender.camera(W,H,s,camera);
 function draw(minute,hr){
  s.minute=minute;
  data.hr[0]=hr;
  room.render(view,s,false);
  if(!room.wristAt(view,W/2,H/2)||room.wristAt(view,0,0))throw new Error('Bad wrist target');
  const x=gl.drawingBufferWidth,y=gl.drawingBufferHeight;
  const n=2*Math.floor(.125*y);
  const pixels=new Uint8Array(n*n*4);
  gl.readPixels((x-n)>>1,(y-n)>>1,n,n,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
  if(gl.getError()||gl.isContextLost())throw new Error('Standby render failed');
  return pixels;
 }
 const a=draw(480,57), b=draw(480,139), c=draw(541,139), d=draw(480,57);
 function changed(u,v){
   let count=0;
   for(let i=0;i<u.length;i+=4)if(Math.abs(u[i]-v[i])+Math.abs(u[i+1]-v[i+1])+Math.abs(u[i+2]-v[i+2])>12)count++;
   return count;
 }
 return {pulse:changed(a,b),minute:changed(b,c),replay:changed(a,d)};
}"""

COMPARE = """()=>{
 const S=HWMStudio, room=window.testRoom, canvas=document.getElementById('out'), gl=canvas.getContext('webgl2');
 const W=canvas.clientWidth,H=canvas.clientHeight;
 const data=S.HomeDay.initial().run.data;
 const dial=document.createElement("canvas"); dial.width=dial.height=512;
 const before={...S.HomePlayer.initial(), follow:true, plan:false, zoom:1,
     at:0,data,minute:480,lights:'auto',temperature:22,humidity:50,air:1,
     motion:{lid:0,look:[0,-.09],volume:0},opening:0};
 const tests=[];
 let seq=0;
 for(const [azimuth,tilt,heading] of [[0,0,0],[.32,-.14,1],[.91,.18,2]]){
   const s={...before,heading, portrait:{wrist:true,frame:{top:12,left:10,right:W*.3,bottom:10},zoom:1,azimuth,tilt}};
   s.wrist={dial,token:0,progress:1,wave:0,wide:false,limb:S.HomeWatchRig.pose(s,1,0)};
   const view=S.HomeRender.camera(W,H,s,room.rig);
   function draw(hr,fresh,moving=false){
     if(fresh)s.data={...data};
     const read=S.HomeOptics.sample({hr,breaths:14,cadence:94,artifact:0});
     S.HomeDial.display(dial,read,'optical','08:17',1);
     s.wrist.token=++seq;
     const t=performance.now();
     room.render(view,s,moving);
     const pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);
     gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
     if(gl.getError()||gl.isContextLost())throw new Error('WebGL draw failed');
     return {pixels,ms:Math.round(performance.now()-t)};
   }
   const a=draw(57,true), hits=room.info().dialReuse;
   const b=draw(138,false), c=draw(138,true);
   let diff=0,high=0,change=0,noticeable=0;
   for(let i=0;i<c.pixels.length;i++){
     if(a.pixels[i]!==b.pixels[i])change++;
     const delta=Math.abs(c.pixels[i]-b.pixels[i]);
     if(delta)diff++;
     if(delta>3)noticeable++;
     high=Math.max(high,delta);
   }
   const info=room.info();
   tests.push({azimuth,change,diff,high,noticeable,pixels:c.pixels.length/4,
    reuse:info.dialReuse-hits,body:view.body,windows:info.windows,mirror:info.reflections,
    time:[a.ms,b.ms,c.ms]});
 }
 return tests;
}"""


def main():
    arg = argparse.ArgumentParser(description=__doc__)
    arg.add_argument("--chromium", default="/usr/bin/chromium")
    args = arg.parse_args()
    with sync_playwright() as pw:
        b = launch(pw, args.chromium)
        try:
            tab = room_page(b, 620, 400)
            tab.on(
                "console",
                lambda m: print(m.type, m.text[:240]) if m.type == "error" else None,
            )
            for name in ("home_section", "home_watch_rig", "home_optics", "home_dial"):
                tab.add_script_tag(path=ASSETS / f"hwm_{name}.js")
            tab.evaluate(
                "window.testRoom=HWMStudio.HomeRender.create(document.getElementById('out'),()=>{});void 0"
            )
            tab.wait_for_function("testRoom.info().ready", timeout=71000)
            standby = tab.evaluate(STANDBY)
            print(json.dumps(standby))
            if min(standby["pulse"], standby["minute"]) < 20 or standby["replay"]:
                raise AssertionError("Standby updates or rewind did not match")
            result = tab.evaluate(COMPARE)
            print(json.dumps(result, indent=2))
            if [z["reuse"] for z in result] != [1, 1, 0]:
                raise AssertionError(
                    "Expected two frontal hits and one steep-angle fallback"
                )
            for z in result:
                if z["change"] < 1000:
                    raise AssertionError("Pulse did not update")
                # Different software GL mip implementations can differ by one level.
                if z["high"] > 1 or z["diff"] > 20:
                    raise AssertionError("The dial update diverged from a full repaint")
        finally:
            b.close()


if __name__ == "__main__":
    main()
