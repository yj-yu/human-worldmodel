/* Longitudinal muscle section, static sarcomeres and archived transporters.
 * All three share Studio's mesh renderer, depth test and fallback. */
(function (S) {
  'use strict';
  const mesh = S.MealRideMesh;
  const palette = Object.fromEntries(
    Object.entries({
      blood: 'dd162c',
      lumen: '991d3d',
      vascular: 'd24555',
      edge: 'f68476',
      nucleus: '824082',
      nuc: 'd37caa',
      membrane: 'ea9364',
      fat: 'edab4c',
      fibril: 'db7054',
      zdisk: '833068',
      myosin: 'd95850',
      actin: 'ffd484',
      band: 'b74e46',
      mito: 'bd5b30',
      crest: 'eea253',
      collagen: 'dbac8d',
      head: '96bafc',
      tail: '776ca4',
      outer: '31dfc3',
      inner: 'ffa655',
      loop: 'a4cbd1',
      middle: '965583',
      tip: 'ffa27b',
      sheath: 'b87d74',
    }).map(([name, hex]) => [mesh.K[name], hex.match(/../g).map((v) => parseInt(v, 16))]),
  );
  const color = (type, value) => {
    const c = palette[type];
    if (type !== mesh.K.fibril) return c;
    return c.map((v) => v * (0.87 + 0.14 * Math.cos(value * Math.PI * 2)));
  };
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
 vec3 base(int k) {
   ${Object.entries(palette)
     .map(
       ([k, rgb]) => 'if(k==' + k + ')return vec3(' + rgb.map((c) => (c / 255).toFixed(5)).join(',') + ');',
     )
     .join('\n')}
   return vec3(.7,.5,.4);
 }
 void main(){
   vec3 n=normalize(dir);
   if(n.z<0.)n=-n;
   vec3 surface=base(kind);
   float wet=.48;
   if(kind==0){
     surface*=vec3(.95,.68,.68)*tint;
     surface+=vec3(.15,.028,.002)*(field(5.*point)-.4);
     wet=.63;
   }else if(kind==10){
     float age=abs(fract(uv.x)-.5);
     vec3 a=vec3(2.6,26.,24.)*point;
     float i=.73+.38*smoothstep(.25,.32,age);
     i+=.18*(1.-smoothstep(.15,.21,age))+.11*cos(uv.x*132.)+.12*(field(a)-.5);
     surface*=i;
     n=normalize(n+.12*(vec3(field(a+18.),field(a+24.),field(a+30.))-.5));
     wet=.29;
   }else if(kind==3||kind==4||kind==5||kind==6||kind==7||kind==8){
     float v=field(point*vec3(1.,2.7,2.9))+.4*field(point*11.);
     surface*=.72+.35*v;
     n=normalize(n+.117*(vec3(field(point*4.3),field(point*3.1),field(point*2.9))-.5));
   }else if(kind>=18 && kind<=22){
     wet=.33;
     if(kind==19)surface*=.79;
     if(kind==20||kind==21){
       float turn=.5+.5*cos(uv.x*12.56637);
       surface*=.84+.18*turn;
       wet=.59;
     }
   }else{surface*=.89+.20*field(point*42.);}
   vec3 key=normalize(vec3(-.47,.69,.62)),rim=normalize(vec3(.79,.55,.26));
   vec3 sky=normalize(vec3(-.35,-.77,.3));
   vec3 eye=vec3(0.,0.,1.);
   vec3 r=reflect(-eye,n);
   float s=max(0.,dot(key,r));
   float dust=pow(1.-clamp(n.z,0.,1.),2.);
   vec3 light=vec3(.24,.224,.28)+vec3(.85,.823,.801)*clamp(.26+.74*dot(key,n),0.,1.)+
     vec3(.23,.37,.43)*max(0.,dot(n,rim))+vec3(.27,.16,.12)*max(0.,dot(n,sky));
   vec3 shine=vec3(1.,.88,.77)*(.28*pow(s,15.)+.72*pow(s,119.))
     +vec3(.29,.62,.92)*.47*pow(max(0.,dot(r,rim)),27.);
   vec3 result=light*surface+shine*wet+dust*(vec3(.1,.14,.16)+surface*.16);
   if(kind==0 || kind==3) result+=vec3(.18,.008,0.)*dust;
   if(marked) result+=vec3(.05,.18,.18);
   color=vec4(result,1.);
 }`;
  const views = {
    fiber: [[0, 0, 0], 26.9, 36.6, 44, 0.148, 0.165],
    unit: [[0, 0, -0.23], 2.86, 4.52, 6, -0.2, 0.2],
    glut: [[0, 0, 0], 94, 91, 126, 0.074, 0.16],
  };
  S.MealRideMicro = S.MicroRender.configure({
    views,
    color,
    fragment,
    layers: mesh.layers,
    cacheStatic: true,
    sharp: ['unit', 'glut'],
    focusDepth: { fiber: 2.25 },
  });
})(globalThis.HWMStudio);
