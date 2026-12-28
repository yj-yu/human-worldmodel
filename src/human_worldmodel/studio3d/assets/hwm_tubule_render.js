/* Shared nanometre and micrometre camera for the kidney inset. */
(function (S) {
  'use strict';
  const { identity } = S.MicroMesh;
  const molecule = S.Sglt2Mesh;
  const views = {
    tubule: [[0, -4.7, 0], 87, 124, 195, 0.46, 0.135],
    epithelium: [[0, -2.45, 0], 27.6, 25, 55, 0.125, 0.123],
    sglt2: [[0.49, -0.04, 0], 8.45, 8.9, 14, 0.19, 0.04],
    binding: [[0.25, 0.08, 0], 4.15, 4.92, 14, 0.12, 0.09],
  };
  const rgb = {
    10: [232, 131, 111],
    11: [197, 86, 109],
    12: [255, 199, 131],
    13: [134, 85, 162],
    14: [238, 152, 194],
    15: [216, 92, 57],
    16: [255, 186, 96],
    17: [157, 72, 88],
    18: [170, 48, 58],
    19: [118, 24, 46],
    20: [238, 47, 41],
    21: [255, 202, 67],
    22: [78, 238, 241],
    23: [241, 98, 78],
    24: [185, 101, 97],
    25: [159, 86, 72],
    26: [241, 130, 107],
    27: [226, 138, 119],
    28: [72, 194, 190],
    29: [156, 119, 211],
    30: [71, 194, 211],
    31: [248, 149, 66],
    32: [255, 189, 36],
    33: [255, 62, 49],
    34: [152, 237, 81],
    35: [92, 223, 255],
    36: [255, 225, 188],
    37: [76, 121, 160],
    38: [52, 90, 128],
    39: [246, 189, 153],
    40: [64, 37, 113],
    41: [227, 183, 107],
    42: [91, 225, 255],
    43: [245, 153, 119],
    44: [72, 162, 214],
    45: [156, 106, 153],
    46: [241, 163, 134],
    47: [242, 222, 152],
  };
  const ramps = (f) => Array.from({ length: 101 }, (_, i) => f(i / 100));
  const mix = (a, b, t) => a.map((x, i) => x * (1 - t) + b[i] * t);
  const carrier = ramps((t) =>
    t < 0.5 ? mix([89, 220, 194], [59, 155, 219], t * 2) : mix([59, 155, 219], [158, 122, 233], 2 * t - 1),
  );
  const shift = ramps((t) =>
    t < 0.5 ? mix([30, 129, 158], [68, 211, 199], t * 2) : mix([68, 211, 199], [255, 115, 50], t * 2 - 1),
  );
  const unavailable = [120, 127, 151];
  function color(type, u, v, pose) {
    if (type === 30)
      return pose.tint === 2
        ? v < 0
          ? unavailable
          : shift[Math.min(100, Math.round(250 * v))]
        : carrier[Math.round(100 * u)];
    return rgb[type];
  }
  const fragment = (noise) => `#version 300 es
precision highp float;
precision highp int;
in vec3 dir;
in vec3 point;
in vec2 uv;
flat in int kind;
uniform float tint;
uniform bool marked;
out vec4 color;
${noise}
vec3 pigment(){
 ${Object.entries(rgb)
   .map(([k, a]) => 'if(kind==' + k + ')return vec3(' + a.map((v) => (v / 255).toFixed(4)).join(',') + ');')
   .join('\n')}
 return vec3(.9);
}
vec3 chain(float u){
 return u<.5 ? mix(vec3(.346,.87,.74),vec3(.17,.6,.875),2.*u) : mix(vec3(.17,.6,.875),vec3(.62,.48,.94),2.*u-1.);
}
vec3 movement(float nm){
 if(nm<0.)return vec3(.47,.5,.59);
 float t=min(nm*2.5,1.);
 return t<.5 ? mix(vec3(.12,.51,.62),vec3(.27,.83,.78),2.*t) : mix(vec3(.27,.83,.78),vec3(1.,.45,.195),2.*t-1.);
}
void main(){
 vec3 n=normalize(dir);
 if(n.z<0.) n=-n;
 const vec3 eye=vec3(0.,0.,1.);
 vec3 key=normalize(vec3(-.55,.71,.62));
 vec3 lamp=normalize(vec3(.73,-.27,.48));
 vec3 light=normalize(vec3(.19,.87,-.29));
 vec3 albedo=pigment();
 float cavity=1.;
 bool chemical=kind>=32&&kind<=36;
 bool tissue=kind<30||kind>=39;
 bool signal=kind>=21&&kind<=23||kind==42;
 float wet=chemical?1.12:kind>=30?.61:.86;
 if(kind==30)albedo=tint>1.5?movement(uv.y):chain(uv.x);
 if(tissue){
  vec3 q=point*(kind==12?13.:kind==13?4.2:2.2);
  float grain=field(q*3.)-.5;
  float form=field(q*.37)-.5;
  vec3 fibers=vec3(field(q)-.5,field(q.yzx*.92+2.7)-.5,grain);
  if(kind==27||kind==10){
     vec3 a=point*vec3(3.7,2.84,1.9);
     float border=.5-abs(uv.x-.5);
     float edge=.5-abs(uv.y-.5);
     float center=smoothstep(.01,.14,min(edge,border));
     float fleck=field(a*1.94+3.*fibers);
     float thread=field(a*vec3(2.,.33,.67)+fibers*.8);
     float granule=smoothstep(.64,.84,fleck);
     float opacity=smoothstep(.35,.86,thread);
     albedo*=.86+.27*form+vec3(.14,.28,.31)*(opacity-.12);
     albedo=mix(albedo,vec3(.83,.35,.32),granule*.65);
     cavity=.71+.28*center;
     wet=.41;
  }
  if(kind==13||kind==40){
    float chromatin=field(point*1.76+fibers*.55)+.31*grain;
    albedo*=.89+.49*(chromatin-.42);
    albedo+=vec3(.15,.097,.2)*smoothstep(.56,.85,chromatin);
    wet=.53;
  }
  if(kind==12){
    albedo*=.66+.51*smoothstep(-.08,1.,uv.x)+.08*(uv.y-.5);
  }
  if(kind==20){albedo*=.7+.39*min(uv.x*3.,1.);wet=.91;}
  if(!signal){
   n=normalize(n+.19*fibers);
   albedo*=.97+.22*form+.17*grain;
  }
 }
 float diffuse=max(0.,dot(key,n));
 float wrap=max(0.,.4+.6*dot(key,n));
 float side=max(0.,dot(lamp,n));
 float rim=1.-clamp(n.z,0.,1.);
 vec3 r=reflect(-eye,n);
 float hotspot=pow(max(0.,dot(key,r)),113.);
 float sheen=pow(max(0.,dot(key,r)),14.);
 float gold=pow(max(0.,dot(lamp,r)),26.);
 float reflected=pow(max(0.,dot(light,r)),5.);
 vec3 b=albedo*(vec3(.219,.252,.322)+wrap*vec3(.8,.74,.7)+side*vec3(.27,.17,.125));
 b+=vec3(.16,.253,.29)*pow(rim,2.)+vec3(.14,.25,.29)*max(0.,dot(light,n));
 vec3 h=vec3(.36,.53,.79)*reflected+vec3(1.,.95,.88)*(.31*sheen+.72*hotspot)+vec3(.88,.53,.42)*.28*gold;
 b+=wet*h;
 if(tissue)b+=vec3(.19,.065,.041)*(rim+.45*max(0.,-dot(key,n)));
 if(chemical||signal)b+=albedo*(.29+.13*diffuse);
 if(marked)b+=.29*albedo+pow(rim,1.9)*vec3(.49,.83,.78);
 color=vec4(b*cavity,1.);
}`;
  function layers(store, view, clock, low) {
    if (view.mode === 'sglt2' || view.mode === 'binding') {
      const id = clock.pdb ?? '9KKQ';
      const x = (store[id + low] ??= molecule.build(id, low));
      const mesh = view.mode === 'binding' ? x.section() : x.whole;
      const all = [{ mesh, pose: { ...identity, tint: clock.difference ? 2 : 1 } }];
      if (x.ligand) all.push({ mesh: x.ligand, pose: identity });
      return all;
    }
    return S.TubuleMesh.layers(store, view, clock, low);
  }
  S.TubuleRender = S.MicroRender.configure({ views, layers, fragment, color, sharp: ['sglt2', 'binding'] });
})(globalThis.HWMStudio);
