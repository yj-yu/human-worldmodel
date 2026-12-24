"""Compare street occlusion with a full exterior draw on offline Chromium."""

import argparse
import shutil

from check_home_dew import EXTRA
from home_browser import ASSETS, launch, room_page
from playwright.sync_api import sync_playwright

# The second list changes only the layer known to the CPU visibility
# filter. Its vertices and the material/layer read by shaders are identical.
START = """
() => {
 const S=HWMStudio,V=S.HomeVisibility;
 S.HomeVisibility={...V,create(patches,geometry){
   const clipped=V.create(patches,geometry);
   const full=V.create(patches.map(p=>p.layer===3?{...p,layer:9}:p),geometry);
   return {choose(...args){
      if(args[1]||args[3]||args[5])return clipped.choose(...args);
      if(window.uncut==='indoors')
        return full.choose(...args).filter(i=>geometry.vertices[13*i+10]!==3);
      return (window.uncut?full:clipped).choose(...args);
   }};
 }};
 window.room=S.HomeRender.create(document.getElementById('out'),()=>{});
}
"""

RUN = """
() => {
 const S=HWMStudio,C=document.getElementById('out'),gl=C.getContext('webgl2');
 const w=C.clientWidth,h=C.clientHeight,day=S.HomeDay.initial();
 const shots=[
   [[-.66,1.55,1.82],[-1.3,1.14,-3.791]],
   [[-4.17,1.52,.29],[-4.84,1.38,.66]],
   [[3.15,1.47,-1.62],[3.61,1.48,-3.791]],
   [[-1.23,1.51,-3.55],[-1.34,1.17,-4.61]],
   [[.58,1.61,-2.96],[-3.8,1.32,-3.791]],
   [[-2.25,1.39,2.73],[-3.9,1.62,.01]],
   [[3.31,1.58,1.62],[1.9,1.42,.3]],
 ];
 const frame=([eye,target],fast)=>{
   const s={...S.HomePlayer.initial(),at:0,minute:730,shown:day,data:day.run.data,sky:'clear',
     lights:'auto',temperature:21,humidity:44,air:1,opening:63,weatherTime:1.34,
     windowShot:{eye,target,fov:1.16}};
   const view=S.HomeRender.camera(w,h,s,room.rig);
   room.render(view,s,fast);
   const pixels=new Uint8Array(4*C.width*C.height);
   gl.readPixels(0,0,C.width,C.height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
   if(gl.getError()||gl.isContextLost())throw Error('bad WebGL state');
   return {pixels,view,width:C.width,height:C.height,count:room.info().submitted};
 };
 // Independent ray openings, inflated on all sides. A discrepancy
 // behind solid wall must also match a render with no street at all.
 function behindWall({view,width,height},j){
   const x=j/4%width,y=height-1-Math.floor(j/4/width);
   for(const px of [x,x+.5,x+1])for(const py of [y,y+.5,y+1]){
     const {origin:o,direction:d}=view.ray(px*w/width,py*h/height);
     for(const {axis:a,at,panes} of S.HomeMap.glazing){
       if(d[a]>=0)continue;
       const k=(at-o[a])/d[a],u=o[2-a]+k*d[2-a],v=o[1]+k*d[1];
       if(panes.some(([l,b,r,t])=>u>=l-.02&&u<=r+.02&&v>=b-.02&&v<=t+.02))return false;
     }
   }
   return true;
 }
 const results=[];
 for(const fast of [false,true]){
   window.uncut=true;
   const base=shots.map(camera=>frame(camera,fast));
   window.uncut=false;
   for(let i=0;i<shots.length;i++){
     const full=base[i], small=frame(shots[i],fast);
     let errors=0,peak=0,wall=0,reference=null;
     for(let j=0;j<small.pixels.length;j+=4){
       let d=0;
       for(let c=j;c<j+3;c++)d=Math.max(d,Math.abs(full.pixels[c]-small.pixels[c]));
       if(d>1 && behindWall(small,j)){
         if(!reference){
           window.uncut='indoors';
           // Invalidate the retained frame before drawing the same pose again.
           frame(shots[(i+1)%shots.length],fast);
           reference=frame(shots[i],fast).pixels;
           window.uncut=false;
         }
         if([0,1,2].every(c=>reference[j+c]===small.pixels[j+c])){
           wall++;continue;
         }
       }
       peak=Math.max(peak,d);
       if(d>1)errors++;
     }
     results.push({fast,i,n:small.pixels.length/4,full:full.count,clipped:small.count,errors,peak,wall});
   }
 }
 return results;
}
"""


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--chromium", default=shutil.which("chromium"))
    cfg = parser.parse_args()
    with sync_playwright() as pw:
        browser = launch(pw, cfg.chromium or pw.chromium.executable_path)
        try:
            page = room_page(browser, 618, 379)
            for name in EXTRA.split():
                page.add_script_tag(path=ASSETS / ("hwm_" + name + ".js"))
            page.evaluate(START)
            page.wait_for_function(
                "room.info().ready && room.info().glossy", timeout=90000
            )
            results = page.evaluate(RUN)
            for row in results:
                print(row)
            if any(r["errors"] or r["full"] < r["clipped"] for r in results):
                raise AssertionError("window culling changed a visible surface")
            if all(r["clipped"] == r["full"] for r in results):
                raise AssertionError("software path not exercised")
            print(sum(r["n"] for r in results), "pixels compared")
        finally:
            browser.close()


if __name__ == "__main__":
    main()
