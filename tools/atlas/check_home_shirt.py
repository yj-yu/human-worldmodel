"""Probe garment colour, coverage and one-pixel selection in offline WebGL."""

import argparse
import json

from home_browser import ASSETS, launch, room_page
from playwright.sync_api import sync_playwright

EXTRA = "home_section home_dishes home_hob garment_data home_garment home_shirt_pick"
PROBE = """
() => {
  const S = HWMStudio, H=S.HomeDay, R=S.HomeRender;
  const room = window.probeRoom;
  const c = document.getElementById('out');
  const gl = c.getContext('webgl2');
  const live=H.use(H.climate(H.initial(),32),S.HomeMap.stations.bike[0],'bike',
    {kind:'ergometer',amount:100,rpm:78,duration:30});
  function check(ok, message) { if(!ok) throw Error(message); }
  function draw(azimuth, at, fabric, map, panel=-1, moving=false) {
    const scene = {
      ...S.HomePlayer.initial(),p:[-.014,.256],heading:0,follow:true,zoom:1,
      at, shown:{...live,at}, data: live.run.data, minute:480,lights:'auto',fabric,
      portrait:{shirt:true,waterMap:map,azimuth,tilt:0,zoom:1,panel,frame:{}},
      motion:{volume:330,lid:0,look:[0,0]},
    };
    room.rig.reset();
    const view=R.camera(c.clientWidth,c.clientHeight,scene,room.rig);
    room.render(view,scene,moving);
    const bytes=new Uint8Array(c.width*c.height*4);
    gl.readPixels(0,0,c.width,c.height,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
    check(gl.getError()===0,'draw');
    return bytes;
  }
  function difference(a,b){
    let n=0;
    for(let i=0;i<a.length;i+=4) {
      if(Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])+Math.abs(a[i]-b[i])>12)n++;
    }
    return n;
  }
  const result=[];
  for(const moving of [false,true]){
    const shot=(t,f,m=false,id=-1)=>draw(Math.PI,t,f,m,id,moving);
    const dry=shot(0,'cotton');
    const wet=shot(30,'cotton');
    const other=shot(30,'polyester');
    const colour=shot(30,'polyester',true);
    const id=room.shirtAt(.5,.52);
    check(id===10,'back centre '+id);
    const spot=shot(30,'polyester',true,id);
    const areas=[difference(wet,dry),difference(wet,other),difference(other,colour),difference(colour,spot)];
    check(areas.every(n=>n>256),'colour did not follow the garment '+areas);
    const again=shot(30,'cotton');
    check(!difference(again,wet),'rewind');
    const missed=room.shirtAt(.02,.02);
    check(missed===-1,'miss');
    draw(0,30,'cotton',true,-1,moving);
    const chest=room.shirtAt(.5,.56);
    check(chest===3,'chest '+chest);
    check(gl.getError()===0,'pick');
    result.push({moving,areas,id,missed,chest});
  }
  return result;
}
"""

# Exercise every class independently of the camera and avatar tessellation.
# A nearer square is an occluder. The shirt must never be picked behind it.
PANELS = """
() => {
  const S = HWMStudio, c=document.getElementById('out'), gl=c.getContext('webgl2');
  function program(vs,fs) {
    const p=gl.createProgram();
    for (const [type,source] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]) {
      const s=gl.createShader(type);
      gl.shaderSource(s,source); gl.compileShader(s);
      if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
      gl.attachShader(p,s);
      gl.deleteShader(s);
    }
    gl.linkProgram(p);
    if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
    return {p,u:{uVP:gl.getUniformLocation(p,'uVP')}};
  }
  const release=[],pick=S.HomeShirtPick.create(gl,program,release);
  const vp=Float32Array.from([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
  const vao=gl.createVertexArray(),vbo=gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER,vbo);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0,3,gl.FLOAT,false,0,0);
  const coords=[];
  for (const z of [.1,-.5])for(const [x,y] of [[-1,-1],[1,-1],[-1,1],[1,1]]) coords.push(x,y,z);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(coords),gl.STATIC_DRAW);
  const points=[
    [3,4.1,.5],[28,.181,.9],[29,.5,.24],[28,0,.61],[28,.173,.61],
    [28,1,.33],[28,.83,.34],[28,.99,.06],[28,.5,.83],[29,0,.24],
    [28,.5,.52],[28,.69,.52],[28,.5,.33],[28,.323,.31],[28,.57,.02],
    [29,0,.42],[3,2.4,.5],[20,0,.51],
  ];
  let checked=0;
  for (const [i,[m,u,v]] of points.entries())for(const front of [false,true]) {
    const actual=pick(.514,.441,vp,()=>{
      gl.bindVertexArray(vao);
      gl.vertexAttrib2f(3,m,4); gl.vertexAttrib2f(4,u,v);
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
      if(front){
        gl.vertexAttrib2f(3,1,1);
        gl.drawArrays(gl.TRIANGLE_STRIP,4,4);
      }
    });
    const expected=front||i>=15?-1:i;
    if(actual!==expected||gl.getError()!==0)throw Error(JSON.stringify({i,actual,expected,front}));
    checked++;
  }
  release.forEach(f=>f());
  gl.deleteBuffer(vbo);gl.deleteVertexArray(vao);
  return {checked};
}
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = launch(pw, args.chromium)
        try:
            page = room_page(browser, 416, 300)
            for module in EXTRA.split():
                page.add_script_tag(path=ASSETS / f"hwm_{module}.js")
            page.evaluate("""() => {
                window.probeRoom = HWMStudio.HomeRender.create(document.getElementById('out'),()=>{});
            }""")
            page.wait_for_function("probeRoom.info().ready", timeout=45000)
            print(json.dumps(page.evaluate(PROBE)))
            print(json.dumps(page.evaluate(PANELS)))
        finally:
            browser.close()


if __name__ == "__main__":
    main()
