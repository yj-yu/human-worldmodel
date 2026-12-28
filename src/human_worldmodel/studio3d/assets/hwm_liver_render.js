/* Warm tissue and cool vessel material. Spatial color is shared with the
 * CPU rasterizer. A cell belongs to one measured bin throughout its surface. */
(function (S) {
  'use strict';
  const M = S.LiverMesh,
    K = M.K;
  const palette = {
    tissue: [222, 132, 104],
    nucleus: [108, 59, 97],
    core: [101, 46, 62],
    edge: [171, 80, 75],
    vein: [87, 147, 190],
    portal: [96, 136, 210],
    artery: [218, 66, 57],
    bile: [87, 192, 145],
    lumen: [71, 29, 53],
    wall: [239, 153, 139],
    sinus: [183, 77, 94],
    venule: [112, 96, 160],
    blood: [218, 44, 35],
    amber: [255, 199, 87],
    canal: [118, 240, 166],
    plasma: [84, 22, 32],
    endo: [202, 124, 127],
    endon: [96, 66, 108],
    lipid: [251, 198, 116],
    nucleolus: [184, 112, 144],
    mito: [227, 115, 65],
    glycogen: [232, 190, 113],
    er: [134, 102, 176],
    stroma: [195, 119, 110],
    kupffer: [128, 110, 149],
    thread: [231, 180, 141],
    chromatin: [227, 144, 174],
    membrane: [252, 166, 126],
    microvillus: [235, 158, 100],
    matrix: [131, 58, 62],
    crista: [255, 209, 125],
    beta: [152, 101, 77],
    glucan: [189, 144, 105],
    residue: [223, 175, 116],
    linkTip: [255, 225, 166],
    fork: [240, 84, 52],
    glycogenin: [45, 173, 165],
    reticulum: [128, 118, 153],
    cistern: [111, 91, 145],
    solute: [153, 123, 155],
  };
  const rgb = Object.fromEntries(Object.entries(palette).map(([k, v]) => [K[k], v]));
  const shade = (a, t) => a.map((x) => Math.min(255, x * t));
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  function spatial(x) {
    const t = Math.min(1, Math.abs(x) / 2.5);
    const mid = [186, 171, 167];
    return mix(mid, x < 0 ? [49, 145, 218] : [255, 145, 51], t ** 0.71);
  }
  const tone = (v) => (!v ? palette.tissue : v === 1 ? [111, 113, 137] : spatial(v - 6));
  const cache = new Map();
  function color(type, u, v, pose) {
    const sugar = (type === K.glycogen || (type >= K.beta && type <= K.linkTip)) && pose.tint >= 1;
    const key = type === K.tissue ? 'c' + pose.tint : sugar ? 'g' + type + '-' + pose.tint : type;
    let table = cache.get(key);
    if (!table) {
      let base = type === K.tissue ? tone(pose.tint) : rgb[type];
      if (sugar) {
        const f = pose.tint - 1;
        const weight = [0.74 + 0.59 * f, 0.76 + 0.24 * f, 0.97 - 0.44 * f];
        base = base.map((v, i) => v * weight[i]);
      }
      table = Array.from({ length: 33 }, (_, i) => shade(base, i / 24));
      cache.set(key, table);
    }
    return table[Math.max(0, Math.min(32, Math.round(u * 24)))];
  }
  const fragment = (noise, sphere = false) => `#version 300 es
precision highp float;
precision highp int;
${
  sphere
    ? S.MicroSpheres.inputs
    : `in vec3 dir;
in vec3 point;
in vec2 uv;`
}
flat in int kind;
uniform float tint;
uniform bool marked;
uniform float clipAt;
out vec4 color;
${noise}
vec3 pigment(){
 if(kind==10&&tint>0.){
   if(tint<2.)return vec3(.435,.443,.537);
   float t=(tint-6.)/2.5;
   return mix(vec3(.729,.671,.655),t<0.?vec3(.192,.569,.855):vec3(1.,.569,.2),pow(clamp(abs(t),0.,1.),.71));
 }
 ${Object.entries(rgb)
   .map(([k, v]) => 'if(kind==' + k + ')return vec3(' + v.map((q) => (q / 255).toFixed(5)).join(',') + ');')
   .join('\n')}
 return vec3(.5);
}
void main(){
 ${sphere ? S.MicroSpheres.surface : ''}
 if(point.z>clipAt)discard;
 vec3 n=normalize(dir);
 if(n.z<0.)n=-n;
 vec3 base=pigment()*uv.x;
 bool sugar=(kind==31||(kind>=41&&kind<=44))&&tint>=1.;
 if(sugar)base*=mix(vec3(.74,.76,.97),vec3(1.33,1.,.53),tint-1.);
 bool liver=kind==10||kind==12||kind==13;
 bool tube=(kind>=14&&kind<=21)||kind==26;
 bool nuclear=kind==11||kind==27||kind==36;
 bool signal=kind==23||kind==24;
 bool blood=kind==22;
 float wet=liver?.36:nuclear?.51:tube?.75:blood?.91:.52;
 vec3 eye=vec3(0.,0.,1.);
 vec3 key=normalize(vec3(-.49,.79,.56));
 vec3 side=normalize(vec3(.72,.35,-.14));
 vec3 fill=normalize(vec3(-.57,-.65,.36));
 float grain=field(point*(liver?.71:1.83));
 float strand=field(point*.327+grain*.72);
 float stain=field(point*.114);
 float relief=(grain-.5)*.075+(strand-.5)*.132+(stain-.5)*.047;
 if(liver||nuclear){
   float puncta=smoothstep(.71,.92,grain*.68+.32*strand);
   base*=1.+relief*1.68;
   base+=puncta*vec3(.17,.098,.039);
   if(liver&&tint<.5)base+=vec3(.086,.064,.028)*(stain-.4);
 }else{
   base*=1.+relief*(blood?.44:.92);
 }
 float diffuse=dot(key,n);
 float wrap=clamp(.39+.66*diffuse,0.,1.);
 float edge=1.-clamp(n.z,0.,1.);
 vec3 reflected=reflect(-eye,n);
 float film=pow(max(0.,dot(reflected,key)),24.);
 float peak=pow(max(0.,dot(reflected,key)),132.);
 float band=pow(max(0.,dot(reflected,side)),13.);
 float bounce=pow(max(0.,dot(reflected,fill)),9.);
 vec3 light=base*(vec3(.226,.19,.278)+vec3(.88,.823,.775)*wrap+
                 vec3(.18,.22,.34)*max(0.,dot(side,n))+
                 vec3(.274,.169,.142)*max(0.,dot(fill,n)));
 light+=wet*(vec3(1.,.86,.79)*(.29*film+.42*peak)+vec3(.38,.49,.78)*.65*band+vec3(.31,.174,.141)*bounce);
 light+=vec3(.24,.253,.325)*(.18+wet)*pow(edge,2.);
 if(liver||tube)light+=vec3(.164,.044,.014)*max(0.,-diffuse)*edge;
 if(blood)light+=vec3(.23,.046,.012)*edge;
 if(sugar){
   float f=tint-1.;
   float frost=smoothstep(.42,.86,grain+.16*(strand-.5));
   light+=(.084+f*.14)*base*(.65+.60*edge);
   light+=vec3(.115,.071,.039)*frost*(.46+wrap);
   light+=vec3(.14,.07,.015)*f*edge;
 }
 if(kind==45||kind==46)light+=.14*base+.032;
 if(signal)light+=.36*base+.13;
 if(marked)light+=.115*base+vec3(.11,.34,.27)*pow(edge,1.6);
 color=vec4(light,1.);
}`;
  const views = {
    lens: [[0, 0, 0], 1275000, 1370000, 1870000, 0.12, -0.14],
    lobule: [[0, 0, -39], 1275, 1370, 1870, 0.18, -0.46],
    vessels: [[0, 0, -38], 1275, 1370, 1870, -0.25, -0.32],
    sinusoid: [[0, 0, 0], 94, 151, 208, 0.07, -0.17],
    cell: [[0, 0, 0], 30, 36, 68, -0.22, 0.13],
    // Coordinates and annotation bars in these two views are nanometres.
    glycogen: [[0, 0, 0], 123, 145, 246, 0.11, -0.14],
    chain: [[0, 0, 0], 24, 29, 54, 0.16, 0.06],
  };
  function layers(store, view, c, low) {
    if (view.mode === 'lens') return S.LiverLens.layers(store, view, c, low);
    if (view.mode === 'glycogen' || view.mode === 'chain') return S.GlycogenMesh.layers(store, view, c, low);
    if (view.mode === 'sinusoid' || view.mode === 'cell') return S.LiverDetail.layers(store, view, c, low);
    return M.overview(store, view, c, low);
  }
  const renderer = S.MicroRender.configure({
    views,
    layers,
    fragment,
    color,
    cacheStatic: true,
    spheres: true,
    framing: (v) => (v.mode === 'lens' ? S.LiverLens.frame(v, views.lens) : null),
    focusDepth: { glycogen: 23, chain: 3.7 },
  });
  S.LiverRender = Object.freeze({ ...renderer, spatial, layers, palette });
})(globalThis.HWMStudio);
