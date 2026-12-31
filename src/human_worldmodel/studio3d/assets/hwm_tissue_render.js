/* Materials for the multiscale tissue viewer. The CPU path shares the
 * indexed meshes, projection, poses and palette with WebGL. */
(function (S) {
  'use strict';
  const mesh = S.TissueMesh,
    K = mesh.K;
  const colors = {
    red: '#e42324',
    lumen: '#962135',
    wall: '#c65654',
    endothelium: '#ef9485',
    collagen: '#e1ac94',
    glow: '#31e6e5',
    nucleus: '#8c4f85',
    nucleolus: '#bc7eab',
    epidermis: '#efb387',
    dermis: '#cb7b6a',
    subcutis: '#eeac42',
    follicle: '#efae94',
    shaft: '#683523',
    sebaceous: '#eda562',
    pili: '#b64a39',
    sweat: '#77bec7',
    arteriole: '#e03836',
    venule: '#537ac3',
    ending: '#ffdb73',
    receptor: '#e8ae89',
    sheath: '#27384d',
    insulator: '#41627b',
    metal: '#d8e4ed',
    trace: '#f2b054',
    adipose: '#e7a33b',
    septum: '#d59286',
    carbon: '#467da2',
    oxygen: '#e73734',
    hydrogen: '#eef8fc',
    link: '#abc2cb',
    pad: '#dbece9',
    body: '#f1ece4',
    stroma: '#b08299',
    lipid: '#edac62',
    fibril: '#eca290',
    mem: '#258f9b',
    electrode: '#bbdadf',
    microVein: '#8a4280',
    microArtery: '#e43747',
    gold: '#ecae64',
  };
  const palette = Object.fromEntries(
    Object.entries(colors).map(([name, h]) => [
      K[name],
      h
        .slice(1)
        .match(/../g)
        .map((x) => parseInt(x, 16)),
    ]),
  );
  const color = (kind) => palette[kind];
  const shader = (noise) => `#version 300 es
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
 vec3 baseColor(int k){
   ${Object.entries(palette)
     .map(([k, v]) => 'if(k==' + k + ')return vec3(' + v.map((a) => (a / 255).toFixed(4)).join(',') + ');')
     .join('\n')}
   return vec3(.82,.76,.75);
 }
 float cellMargin(vec2 st) {
   vec2 n=floor(st),f=fract(st);
   float near=3.,far=3.;
   for(int i=-1;i<2;i++)for(int j=-1;j<2;j++) {
     vec2 offset=vec2(i,j);
     vec3 r=vec3(n+offset,18.);
     vec2 a=offset+.12+.76*vec2(hash(r),hash(r.yzx+9.))-f;
     float d=dot(a,a);
     far=min(far,max(d,near));
     near=min(near,d);
   }
   return sqrt(far)-sqrt(near);
 }
 void main(){
   vec3 n=normalize(dir);
   if(n.z<0.)n=-n;
   vec3 material=baseColor(kind);
   bool blood=kind==0;
   bool skin=kind>=10&&kind<=21;
   bool fat=kind==12||kind==26;
   bool device=(kind>=22&&kind<=25)||kind==33||kind==34;
   bool atom=kind>=29&&kind<=32;
   bool vessel=kind>=3&&kind<=6;
   vec3 p=point*(skin||device||kind==26?16.:1.13);
   float stain=field(.61*p);
   float pores=field(3.4*p+.67*stain);
   float fuzz=field(8.7*p+vec3(.59*pores));
   float detail=.54*(pores-.5)+.33*(stain-.5)+.13*(fuzz-.5);
   float wet=blood?.93:atom?.92:device?.85:fat?.43:skin?.26:.62;
   if(skin)material*=.69+.33*uv.x;
   if(fat){
     float edge=cellMargin((point.xy+.39*point.zy)*9.+.055*pores);
     float fleck=smoothstep(.04,.32,edge);
     material=mix(material*vec3(.95,.76,.84),material*vec3(1.,1.08,.94),fleck);
     material+=vec3(.075,.06,.034)*smoothstep(.25,.54,edge);
     wet+=fleck*.16;
   }else if(kind==11||kind==10) {
     float stria=sin(13.*p.y+sin(4.*p.x)+3.*stain);
     material*=1.+.057*stria+.113*(stain-.5);
     material+=vec3(.17,.04,.032)*smoothstep(.68,.95,pores);
   }else if(vessel) {
     float edge=cellMargin(vec2(.16*point.x,.53*(point.y+point.z))+.058*pores);
     material=mix(material*.76,material,smoothstep(.0,.102,edge));
   }
   if(kind==36) {
     float rim=smoothstep(.15,.53,pores);
     material*=vec3(1.,.80+.16*uv.x,.58+.34*uv.x)*(.76+.225*uv.x+.093*stain);
     material+=vec3(.12,.10,.028)*rim*.7;
     wet=.65;
   } else if(kind==37) {
     float threads=sin(90.*uv.y+14.*point.y+stain);
     material*=.88+.065*threads;
     wet=.39;
   } else if(kind==38) {
     float fleck=cellMargin(vec2(2.1*point.x+.64*point.z,point.y*2.8)+.11*stain);
     material=mix(material*.81,material+vec3(.01,.15,.14),smoothstep(.03,.21,fleck));
     wet=.96;
   } else if(kind==39||kind==42) {
     float lines=.5+.5*sin((point.y+.055*stain)*47.);
     material*=.94+.058*lines;
     wet=1.08;
   } else if(kind==40||kind==41) {
     float fleck=cellMargin(vec2(point.y*.84,.54*point.x+.7*point.z)+.17*stain);
     material=mix(material*vec3(.86,.6,.73),material,smoothstep(.01,.13,fleck));
     wet=.77;
   }
   if(!atom&&!device)material*=1.+detail*(kind==39||kind==42?.04:(blood||kind==36?.15:.34));
   vec3 primary=normalize(vec3(-.43,.68,.58));
   vec3 secondary=normalize(vec3(.83,.35,.28));
   vec3 below=normalize(vec3(-.47,-.76,.32));
   vec3 eye=vec3(0.,0.,1.);
   float edge=1.-clamp(n.z,0.,1.);
   float main=dot(primary,n);
   float diffuse=clamp(.36+.64*main,0.,1.);
   vec3 light=vec3(.265,.207,.273)+vec3(.78,.765,.731)*diffuse+
              vec3(.153,.196,.263)*max(0.,dot(secondary,n))+
              vec3(.24,.144,.12)*max(0.,dot(below,n));
   vec3 r=reflect(-eye,n);
   float spec=max(0.,dot(primary,r));
   vec3 wetCoat=vec3(1.,.84,.81)*(.26*pow(spec,18.)+.51*pow(spec,126.))+
          vec3(.52,.76,1.)*.43*pow(max(0.,dot(secondary,r)),19.)+
          vec3(.29,.088,.069)*pow(max(0.,dot(below,r)),9.);
   vec3 surface=light*material+wet*wetCoat;
   surface+=vec3(.19,.23,.31)*(.38+wet)*edge*edge;
   if(blood||vessel)surface+=vec3(.27,.043,.024)*edge*max(0.,1.-main);
   if(kind==39||kind==42){
     float strip=.58*pow(max(0.,dot(vec3(.94,.11,.316),r)),9.)+.84*pow(max(0.,dot(vec3(-.9,-.01,.435),r)),17.);
     surface=surface*vec3(.92,.88,.77)+vec3(.86,.82,.69)*strip;
   }
   if(kind==38)surface+=vec3(.01,.2,.21)*(.41+.54*edge);
   if(kind==36)surface+=vec3(.19,.058,.036)*edge*(1.-diffuse);
   if(kind==7)surface=material*tint*(.91+.34*diffuse)+.32*pow(n.z,4.)+wetCoat*.6;
   if(marked)surface+=vec3(.1,.23,.25);
   color=vec4(surface,1.);
 }`;
  const views = {
    skin: [[0, -1.03, -0.12], 7.06, 6.53, 11, -0.28, 0.18],
    tip: [[-1.13, 9.1, 0], 59.4, 66.8, 82, -0.13, 0.084],
    capillary: [[0, 0.4, 0], 23.6, 33.8, 48, 0.099, -0.12],
    molecule: [[0, 0, 0], 9.2, 9.4, 16, 0.34, -0.95],
  };
  const renderer = S.MicroRender.configure({
    views,
    layers: mesh.layers,
    color,
    fragment: shader,
    cacheStatic: true,
    sharp: ['molecule'],
    focusDepth: { skin: 0.35, tip: 5.9, capillary: 1.15 },
  });
  S.TissueRender = Object.freeze({ ...renderer, palette });
})(globalThis.HWMStudio);
