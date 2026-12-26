"""Check packaged microscopy against its manifest without retrieving any raw images."""

from __future__ import annotations

import base64
import hashlib
import itertools
import json
import math
import shutil
import struct
import subprocess
from pathlib import Path

import pytest

ASSETS = Path(__file__).resolve().parents[1] / "src/human_worldmodel/studio3d/assets"


def load():
    text = (ASSETS / "hwm_islet_data.js").read_text()
    assert len(text.encode()) < 3_400_000
    assert "sub-" not in text and "sam-" not in text
    return json.loads(text.split(".IsletData = ", 1)[1].removesuffix(";\n"))


def test_islet_stains_and_edges_have_expected_physical_scales():
    obj = load()
    assert obj["names"] == ["Collagen IV", "Glucagon", "Smooth Muscle Actin"]
    assert obj["source"].endswith("10.26275/fcrd-lbid") and "CC BY 4.0" in obj["credit"]
    assert obj["size"] == [392, 392, 68] and obj["nativePitch"] == pytest.approx(
        [0.415133, 0.415133, 1]
    )
    assert obj["shape"] == [1024, 1024, 68] and obj["fine"] == [224, 768]
    left, aligned, right = obj["offsetMeans"]
    assert aligned > 3 * max(left, right)
    raw = iter(
        n
        for (n,) in struct.iter_unpack(
            "<H", base64.b64decode(obj["traces"], validate=True)
        )
    )
    lengths = []
    for size in raw:
        line = [tuple(next(raw) / 100 for _ in range(4)) for _ in range(size)]
        assert all(0.8 < p[3] < 15 for p in line)
        lengths.append(
            sum(math.dist(a[:3], b[:3]) for a, b in itertools.pairwise(line))
        )
    assert len(lengths) == obj["edges"] == 285
    assert lengths.count(0) == 1 and lengths[-1] == pytest.approx(11.05296, abs=0.0001)
    assert sum(lengths) == pytest.approx(9751.5401, abs=0.0001)


def test_each_grid_decodes_and_has_independent_hash():
    obj = load()
    assert obj["counts"] == [1151397, 136131, 184799, 613728]
    for index, (blob, n, expected) in enumerate(
        zip(obj["packed"], obj["counts"], obj["sha256"], strict=True)
    ):
        a = base64.b64decode(blob, validate=True)
        buf = bytearray()
        i = 0
        while i < len(a):
            run = a[i]
            i += 1
            if run < 128:
                buf.extend(bytes(run + 1))
            else:
                buf.extend(a[i : i + run - 127])
                i += run - 127
        assert i == len(a) and len(buf) == math.prod(obj["size"])
        if index == 3:
            width = obj["size"][0]
            for j in range(len(buf)):
                if j % width:
                    buf[j] = (buf[j] + buf[j - 1]) & 255
        assert len(buf) - buf.count(0) == n
        assert hashlib.sha256(buf).hexdigest() == expected


def test_project_pick_and_mask_in_client():
    if not (node := shutil.which("node")):
        pytest.skip("Node is optional")
    code = r"""
const assert=require("assert/strict");
const crypto=require("crypto");
require("./hwm_islet_data.js");
require("./hwm_islet.js");
const D=HWMStudio.IsletData,I=HWMStudio.Islet;
const {rgba,vessel}=I.field();
require("./hwm_islet_profile.js");
const areas=HWMStudio.IsletProfile.coverage();
// Independently count native pixels: bin sides are two pixels in the
// center and four on either side. Each full plane covers 1024² pixels.
const size=k=>k>=56&&k<328?2:4;
for(let z=0,offset=0;z<68;++z){
  const native=[0,0,0];
  for(let row=0;row<392;++row)for(let col=0;col<392;++col,offset+=4){
    const area=size(col)*size(row);
    for(let c=0;c<3;c++)if(rgba[offset+c])native[c]+=area;
  }
  for(let c=0;c<3;c++)assert(Math.abs(100*native[c]/(1024*1024)-areas[c][z])<1e-8);
}
assert.equal(areas[1].indexOf(Math.max(...areas[1])),32);
assert.deepEqual(I.planes({slab:2,depth:0}),{near:0,far:2});
assert.deepEqual(I.planes({slab:2,depth:32}),{near:31,far:34});
assert.deepEqual(I.planes({slab:2,depth:67}),{near:66,far:68});
assert.equal(vessel.length,392*392*68);
assert.equal(vessel.filter(x=>x>0).length,246942);
assert.equal(I.decode().flat().length,3765);
D.packed.forEach((s,j)=>{
 const field=I.expand(s,j===3);
 assert.equal(crypto.createHash('sha256').update(field).digest('hex'),D.sha256[j]);
 for(let i=0;i<field.length;i+=53)assert.equal(field[i],rgba[i*4+j]);
});
assert.throws(()=>I.expand(''),RangeError);
assert(Math.abs(I.widths.reduce((x,y)=>x+y,0)-I.span[0])<1e-9);
for(let i=0;i<392;i++){
  assert(Math.abs(I.coordinate(I.centers[i])-(i+.5))<1e-9);
  assert(Math.abs(I.widths[i]-(i>=56&&i<328?.830266:1.660532))<1e-9);
}
const v=I.home(),a=I.frame(600,320,v);
assert.deepEqual(a.point(v.focus),[300,160,0]);
const p=I.pick(v,a,300,160);
assert.equal(p.kind,0);
assert.equal(p.plane,5);
v.channels.fill(0);
assert.equal(I.pick(v,a,300,160),null);
v.channels.fill(1);
for(const depth of [0,23,67]){
 v.slab=2;v.depth=depth;v.yaw+=1.17;
 const f=I.frame(320,420,v);
 assert(f.near>=0 && f.far<=68 && f.far-f.near<=3);
 let pt=f.point(f.ray(121.5,134.8));
 assert(Math.hypot(pt[0]-121.5,pt[1]-134.8,pt[2])<1e-9);
 for(let i=0;i<200;i+=3){
   const q=I.pick(v,f,128+i/3,160+i/3);
   if(q)assert(q.plane>=f.near&&q.plane<f.far);
 }
}
"""
    subprocess.run([node, "-e", code], cwd=ASSETS, check=True, timeout=25)


def test_orthogonal_planes_share_units_and_project_finite_segments():
    if not (node := shutil.which("node")):
        pytest.skip("Node is optional")
    code = r"""
const assert = require('node:assert/strict');
for (const k of ['islet_data','islet','islet_sections','islet_sections_render']) {
  require('./hwm_'+k);
}
const {Islet:I,IsletSections:Q,IsletSectionsRender:R}=HWMStudio;
const close=(a,b)=>assert(Math.abs(a-b)<1e-8, a+' vs '+b);
const paths=[[[0,0,0],[0,0,0]],[[0,0,0],[6,8,0]]];
const mid=Q.nearest([3,4,2],paths);
assert.equal(mid.path,2);
close(mid.distance,2);close(mid.t,.5);
assert.deepEqual(mid.point,[3,4,0]);
close(Q.nearest([9,12,0],paths).distance,5);
close(Q.nearest([-3,-4,0],paths).t,0);
const origin=Q.read([183,174,23]);
assert.deepEqual(origin.samples,[98,128,41,0]);
assert.equal(origin.trace.path,232);
close(origin.trace.distance,4.7546882791);
assert.throws(()=>Q.read([392,174,0]),RangeError);
assert.throws(()=>Q.read([0,0,-1]),RangeError);
const full=Q.grid.reader();
for(const col of [0,55,56,114,327,328,391]){
 for(const row of [0,57,333,391]){
  for(const z of [0,23,67]){
   const cell=[col,row,z];
   const site=Q.position(cell);
   assert.deepEqual(Q.locate(site),cell);
   const signal=full(...cell);
   assert.deepEqual([0,8,16,24].map(n=>(signal>>>n)&255),Q.grid.sample(cell));
   for(const zoom of [1,2,4,8]){
    const f=Q.layout(col%2?293:621,site,zoom);
    assert(!f.at(f.size-1,f.size-1));
    for(const p of f.panes){
     const [x,y]=p.project(site);
     assert.equal(f.at(x,y),p);
     assert.deepEqual(f.pick(p,x,y,cell),cell);
     close(p.w/f.lengths[p.u],p.h/f.lengths[p.v]);
    }
   }
  }
 }
}
// In an odd-sized tile centered on a given point the central texel
// must agree in all three sections, even after toggling a channel.
const center=Q.read([185,172,28]); // away from all three clipped edges
const f=Q.layout(642,center.site,8);
for(const enabled of [[1,0,0,0],[0,1,0,0],[0,0,1,0],[0,0,0,1]]) {
 const lut=R.colorTable(enabled,1.7);
 const colors=f.panes.map(p=>{
    const tile={width:27,height:27,data:new Uint8ClampedArray(27*27*4)};
    R.paint(tile,p,f,center.cell,Q.grid,lut);
    return Array.from(tile.data.slice(364*4,365*4));
 });
 assert.deepEqual(colors[0],colors[1]);assert.deepEqual(colors[0],colors[2]);
 const [r,g,b,a]=colors[0];
 assert.equal(a,255);
 if(enabled[0])assert(g>r&&b>r);
 if(enabled[1])assert(r>g&&g>b);
 if(enabled[2])assert(r>b&&b>g);
 if(enabled[3])assert.deepEqual(colors[0],[3,9,15,255]);
}
"""
    subprocess.run([node, "-e", code], cwd=ASSETS, check=True, timeout=20)


def test_native_pack_roundtrips_every_display_byte_and_checks_integrity():
    node = shutil.which("node")
    if not node:
        pytest.skip("Node is optional")
    pack = ASSETS.parents[3] / "tools/atlas/islet_native.pack"
    code = r"""
const assert = require('node:assert/strict');
const {createHash,webcrypto} = require('node:crypto');
if (!globalThis.crypto) globalThis.crypto=webcrypto;
if (!globalThis.DecompressionStream) globalThis.DecompressionStream=require('node:stream/web').DecompressionStream;
for(const k of ["islet_data","islet","islet_native_meta","islet_native","islet_sections","islet_crop"])require("./hwm_"+k);
const {IsletNative:N,IsletNativeMeta:M,IsletSections:Q,IsletData:D}=HWMStudio;
async function verify() {
  const bytes = require("node:fs").readFileSync(process.argv[1]);
  assert.equal(M.source,D.source);
  assert.deepEqual(M.nonzero,[7460448,979363,1081614]);
  await assert.rejects(N.verify(bytes.subarray(1)), /Pack size/);
  bytes[22]^=1;
  await assert.rejects(N.verify(bytes), /checksum/);
  bytes[22]^=1;
  const controller=new AbortController();
  controller.abort();
  await assert.rejects(N.verify(bytes,controller.signal),{name:"AbortError"});
  const g=await N.verify(bytes);
  const hit=g.reader();
  const hashes=[0,1,2].map(()=>createHash("sha256"));
  const planes=hashes.map(()=>new Uint8Array(1024*1024));
  for(let z=0;z<68;z++){
    for(let y=0,i=0;y<1024;y++)for(let x=0;x<1024;x++,i++){
      const pix=hit(x,y,z);
      planes[0][i]=pix;planes[1][i]=pix>>>8;planes[2][i]=pix>>>16;
    }
    planes.forEach((p,i)=>hashes[i].update(p));
  }
  assert.deepEqual(hashes.map(h=>h.digest('hex')),M.channels);
  const C=HWMStudio.IsletCrop,I=HWMStudio.Islet;
  assert.throws(()=>C.build(Q.grid,[201,200,27]),RangeError);
  for (const center of [[0,0,0],[479,461,23],[1023,1023,67]]) {
    const site=Q.position(center,g),patch=C.build(g,site);
    const [x0,y0]=patch.start;
    assert.deepEqual(patch.shape,[256,256,68]);
    assert.equal(patch.span[0],106.274048);
    assert(x0>=0&&x0+256<=1024&&y0>=0&&y0+256<=1024);
    assert.deepEqual(patch.ij(site[0],site[1]),[center[0]-x0,center[1]-y0]);
    for(let i=0;i<patch.vessel.length;i+=871) {
      const x=i%256,y=(i>>>8)%256,z=i>>>16;
      const cell=[x+x0,y+y0,z];
      const signals=g.sample(cell);
      const [a,b]=Q.locate(Q.position(cell,g));
      const mask=I.field().rgba[4*((392*z+b)*392+a)+3];
      assert.deepEqual([patch.rgba[4*i],patch.rgba[4*i+1],patch.rgba[4*i+2],patch.vessel[i]],signals);
      assert.equal(patch.rgba[4*i+3],mask);
      assert.deepEqual(patch.ij(patch.xs[x],patch.ys[y]),[x,y]);
    }
    const camera=C.camera(patch,[1,1,1,0],center[2]);
    camera.yaw=camera.pitch=0;
    const f=I.frame(661,415,camera);
    const screen=f.point(site);
    const found=I.pick(camera,f,screen[0],screen[1],patch);
    const column=Array.from({length:68},(_,k)=>g.sample([center[0],center[1],k]));
    const peak=column.map(row=>Math.max(...row.slice(0,3)));
    const top=Math.max(...peak);
    if(top){
      assert.deepEqual(found.site.slice(0,2),site.slice(0,2));
      assert.equal(found.plane,peak.indexOf(top));
    }else assert.equal(found,null);
    const outside=f.point([patch.origin[0]-1,site[1],site[2]]);
    assert.equal(I.pick(camera,f,outside[0],outside[1],patch),null);
  }
  const base=Q.grid.reader();
  for(let x=0;x<1024;x++) {
    const p=[x,1023-x,x%68],xyz=Q.position(p,g),cell=Q.locate(xyz);
    assert.deepEqual(Q.locate(xyz,g),p);
    assert.equal(base(...cell)>>>24,hit(...p)>>>24);
    const fine=Q.locate(Q.position(cell),g);
    assert.equal(fine[0],Math.round(Q.position(cell)[0]/0.415133));
    assert.deepEqual(Q.locate(Q.position(fine,g)),cell);
  }
}
verify().catch(e=>{console.error(e);process.exit(1)});
"""
    subprocess.run([node, "-e", code, str(pack)], cwd=ASSETS, check=True, timeout=35)


def test_trace_frames_keep_real_positions_at_corners_and_reverse_directions():
    if not (node := shutil.which("node")):
        pytest.skip("Node is optional")
    script = Path(__file__).with_name("islet_trace.cjs")
    subprocess.run([node, str(script)], check=True, timeout=40)
