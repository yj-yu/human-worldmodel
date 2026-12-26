"""Measure the selected reference surfaces independently of the display shader."""

from __future__ import annotations

import shutil
import subprocess
from pathlib import Path

import pytest

ASSETS = Path(__file__).resolve().parents[1] / "src/human_worldmodel/studio3d/assets"


def node(script):
    if not (executable := shutil.which("node")):
        pytest.skip("Needs Node for atlas decoding")
    preload = """
    const assert = require('node:assert/strict');
    const need = s => s.split(' ').forEach(k => require('./hwm_'+k+'.js'));
    need('math atlas_data atlas_details skin_model world_data atlas_renderer body');
    need('pancreas pancreas_slice challenge_prompt');
    const S=HWMStudio, P=S.Pancreas, A=S.AtlasRenderer, C=S.PancreasSlice;
    const close=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol, a+' vs '+b);
    const equal=(a,b)=>a.forEach((v,i)=>close(v,b[i]));
    """
    subprocess.run(
        [executable, "--unhandled-rejections=strict", "-e", preload + script],
        cwd=ASSETS,
        check=True,
        timeout=35,
    )


def test_selected_records_match_global_atlas_ids_positions_normals_and_faces():
    node("""
    const overview=P.overview(), ref=A.decodeAtlas(), records=A.studySurfaces(P.keys);
    assert.equal(records.length,24);
    assert.equal(overview.triangles,5064);
    assert.throws(()=>A.studySurfaces(['FJ2629','FJ2629']));
    assert.throws(()=>A.studySurfaces(['FJ0']));
    assert.throws(()=>A.studySurfaces(P.keys,new Uint8Array(6)));
    const pair=S.AtlasData.REF_INDEX.find(r=>r.length>12);
    if(pair)assert.throws(()=>A.studySurfaces([pair[0]]));
    let n=0,m=0;
    for(const p of records){
      const r=ref.parts.find(o=>o.id===p.id);
      assert.equal(r.key,p.key);
      assert.equal(overview.byKey.get(p.key).id,r.id);
      const g=ref.groups.get(p.group).geometry;
      for(let j=0;j<3*p.n;j++){
        assert.equal(p.geometry.positions[j],g.positions[3*r.vertex+j]);
        assert.equal(p.geometry.normals[j],g.normals[3*r.vertex+j]);
      }
      for(let j=0;j<3*p.m;j++)assert.equal(r.vertex+p.geometry.indices[j],g.indices[r.start+j]);
      n+=p.n; m+=p.m;
    }
    assert.deepEqual([n,m],[24412,48716]);
    """)


def test_all_sagittal_intervals_recover_independent_mesh_volumes():
    # Between successive vertex X coordinates the cross-section area of a
    # triangle mesh is quadratic. Two-point Gauss integration is exact there.
    node("""
    (async()=>{
      for(const data of [P.overview(),await P.native()]){
        for(const key of ['FJ2629','FJ2630']){
          const p=data.byKey.get(key);
          const xs=Array.from(new Set(p.v.filter((_,i)=>i%8===0))).sort((a,b)=>a-b);
          let slices=0;
          for(let j=1;j<xs.length;j++){
            const x=(xs[j]+xs[j-1])/2, r=(xs[j]-xs[j-1])/2;
            for(const sign of [-1,1]){
              const row=C.cut(p,x+sign*r/Math.sqrt(3));
              assert.notEqual(row.area,null);
              slices+=r*row.area;
            }
          }
          let volume=0;
          for(let k=0;k<p.faces.length;k+=3){
            const a=P.at(p,p.faces[k]), b=P.at(p,p.faces[k+1]), c=P.at(p,p.faces[k+2]);
            for(let j=0;j<3;j++)
              volume+=a[j]*(b[(j+1)%3]*c[(j+2)%3]-b[(j+2)%3]*c[(j+1)%3])/6;
          }
          close(slices,Math.abs(volume),1e-6);
          if(data.detail)close(slices,key==='FJ2629'?65024.751168:438.570261,1e-5);
          assert.equal(C.cut(p,xs[0]-1).area,0);
          assert.equal(C.cut(p,xs.at(-1)+1).area,0);
        }
      }
    })();
    """)


def test_slice_picking_and_3d_picking_refer_to_the_same_surfaces():
    node("""
    (async()=>{
      const data=await P.native(), v=P.initial(), c=P.frame(v,540,360);
      const gland=data.byKey.get('FJ2629'), duct=data.byKey.get('FJ2630');
      const hit=P.pick(data,v,c,270,180);
      assert.equal(hit.part,gland);
      close(P.nearest(duct,hit.point).distance,9.35770347,1e-6);
      const cut=C.section(data,hit.point[0]);
      const same=C.probe(cut,hit.point,0.00001);
      assert.equal(same.part,gland);
      equal(same.point,hit.point);
      const branch=cut.result.find(r=>r.part===duct).loops[0];
      const mid=branch[0].map((x,i)=>(x+branch[1][i])/2);
      assert.equal(C.probe(cut,mid,.001).part,duct);
      close(P.nearest(duct,mid).distance,0);
      assert.equal(C.probe(cut,[cut.x,500,500],10),null);
      const [x,y]=c.project(mid);
      v.solo=duct.key;
      assert.equal(P.pick(data,v,c,x,y).part,duct);
      P.zoom(v,540,360,x,y,1.7);
      equal(P.frame(v,540,360).project(mid),c.project(mid));
      for(const zoom of [1,3])for(const size of [[242,152],[410,246]]){
        const f=C.planeFrame(cut,...size,mid,zoom);
        equal(f.point(...f.project(hit.point)),hit.point);
        equal(f.point(...f.project(mid)),mid);
        if(zoom>1)equal(f.project(mid),size.map(x=>x/2));
      }
      const a=[1,0,0],b=[1,4,0],d=[1,0,4];
      equal(P.closest([3,1,1],a,b,d),[1,1,1]);
      equal(P.closest([3,3,3],a,b,d),[1,2,2]);
      equal(P.closest([5,-2,-1],a,b,d),a);
      equal(P.closest([0,1,3],a,b,b),[1,1,0]);
    })();
    """)


def test_pancreas_intents_do_not_consume_assays_or_household_actions():
    node("""
    const ask=S.ChallengePrompt.request;
    for(const s of ['췌장 단면', '췌장 절단면', 'pancreas section'])
      assert.deepEqual(ask(s),{pancreas:true,cutaway:true});
    for(const s of ['췌장 3D', 'Pancreas'])
      assert.deepEqual(ask(s),{pancreas:true});
    for(const s of ['췌관 보여줘.', 'pancreatic duct'])
      assert.deepEqual(ask(s),{pancreas:true,duct:true});
    assert.ok(ask('췌장 확대').scope);
    assert.ok(ask('췌장 이자섬').scope);
    assert.equal(ask('췌장 보고 5분 걷기'),null);
    assert.equal(ask('pancreas 75 g'),null);
    """)


def test_cut_faces_preserve_volume_area_order_and_probe_direction():
    node("""
    need('pancreas_cut');
    (async()=>{
      const A=S.PancreasCut;
      for(const data of [P.overview(),await P.native()]){
        const [start,end]=C.span(data);
        for(const key of ['FJ2629','FJ2630']){
          const p=data.byKey.get(key);
          const curve=A.profile(p,start,end);
          for(let i=0;i<curve.area.length;i++){
            const x=start+curve.step*i;
            close(curve.area[i],C.cut(p,x).area,1e-6);
          }
        }
        let covered=0;
        for(let j=0;j<180;j++){
          const x=-78+j+.2345983;
          const section=C.section(data,x);
          for(const row of section.result){
            assert.notEqual(row.area,null);
            if(!row.area)continue;
            const p=row.part;
            let volume=0;
            for(const sign of [1,-1]){
              const half=A.split(p,x,sign,row);
              assert.equal(half.origin,p);
              volume+=A.volume(half);
              let area=0;
              for(let i=half.capStart;i<half.m;i++){
                const [a,b,c]=[0,1,2].map(j=>P.at(half,half.faces[3*i+j]));
                close(a[0],x,1e-5);
                const value=sign*((b[1]-a[1])*(c[2]-a[2])-(b[2]-a[2])*(c[1]-a[1]))/2;
                assert.ok(value>0);
                area+=value;
              }
              close(area,row.area,.0002);
            }
            close(volume,A.volume(p),.003);
            covered++;
          }
        }
        assert.ok(covered>1000);
        const view=P.initial(),section=C.section(data,3);
        view.mode=3;view.pitch=0;
        // Pick inside a duct cap, which overlaps the cut face of the gland.
        for(const side of [-1,1]){
          const half=A.clip(data,section,side);
          const duct=half.byKey.get('FJ2630');
          const i=3*Math.floor((duct.capStart+duct.m)/2);
          const corners=Array.from(duct.faces.slice(i,i+3),j=>P.at(duct,j));
          const point=[0,1,2].map(k=>corners.reduce((s,q)=>s+q[k]/3,0));
          view.yaw=side*Math.PI/2;
          const c=P.frame(view,510,390);
          const hit=P.pick(half,view,c,...c.project(point));
          assert.ok(hit.cap);
          assert.equal(hit.part,data.byKey.get('FJ2630'));
          equal(hit.point,point);
          const f=C.planeFrame(section,510,390,null,1,false,-side);
          equal(f.point(...f.project(point)),point);
          const front=[3,point[1],point[2]+1];
          assert.equal(Math.sign(f.project(front)[0]-f.project(point)[0]),
                       Math.sign(c.project(front)[0]-c.project(point)[0]));
        }
      }
    })();
    """)


def test_cut_fills_disconnected_loops_but_preserves_interior_holes():
    node("""
    need('pancreas_cut');
    const rect=(y,z,w,h)=>[[0,y,z],[0,y+h,z],[0,y+h,z+w],[0,y,z+w],[0,y,z]];
    const row={area:21,loops:[rect(0,0,5,5),rect(1,1,3,2).reverse(),rect(0,8,1,2)]};
    let total=0;
    S.PancreasCut.strips(row,(y0,y1,a,b,c,d)=>{
      total+=(y1-y0)*(c-b+d-a)/2;
      assert.ok(d<=5 || a>=8);
      assert.ok(y1<=1 || y0>=3 || d<=1 || a>=4);
    });
    close(total,row.area);
    S.PancreasCut.strips({...row,area:null},()=>assert.fail('open profile was filled'));
    """)
