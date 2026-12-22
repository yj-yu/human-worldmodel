/* Materials for the same procedural surfaces in WebGL2 and CPU mode.
 * Object-space texture follows the specimen through orbit and section. */
(function (S) {
  'use strict';
  const material = `
 if(k==20 || k==30) {
   vec2 cell=mosaic(.203*p+.147*b);
   float bead=1.-smoothstep(.03,.34,cell.x);
   float seam=1.-smoothstep(.007,.061,cell.y);
   float goblet=smoothstep(.29,.44,tissue(.105*p).z+.12*c.x);
   float brush=textureLod(grains,.63*p,0.).b-.5;
   color=mix(vec3(.79,.32,.236),vec3(1.,.714,.464),.48+variation+.15*bead);
   color+=vec3(.094,.09,.056)*bead-.095*seam;
   color=mix(color,vec3(.94,.83,.65),.7*goblet);
   color+=.10*brush+.066*c;
   transmission=.61;
   shine=.38;
   fine=.18;
   scatter=.94;
   signalStrength=signal.x*.18;
 } else if(k==21){
   float groove=abs(fract(f.x*52.+.25*b.y+.13*c.z)-.5);
   float basal=smoothstep(.76,1.,f.y);
   color=mix(vec3(.98,.703,.475),vec3(.78,.345,.367),f.y);
   color=mix(color,vec3(1.,.84,.65),1.-smoothstep(.019,.151,f.y));
   color+=.19*variation+.07*c-.148*exp(-22.*groove)-.10*basal;
   color+=.04*exp(-220.*pow(abs(f.y-.08),2.));
   fine=.15;
   transmission=.43;
   shine=.43;
 } else if(k==22) {
   color=mix(vec3(.39,.10,.221),vec3(.58,.24,.33),f.y)+.24*variation;
   shine=.44;
 } else if(k==23||k==31||k==24) {
   float fiber=sin(1.4*p.y+.46*p.z+.85*p.x+5.*b.z+4.*a.z);
   vec2 cell=mosaic(.16*p+.11*b);
   float core=exp(-22.*cell.x);
   color=mix(vec3(.57,.188,.198),vec3(.891,.531,.391),.48+.85*variation);
   color+=.017*fiber+.12*c-core*vec3(.175,.23,.095);
   if(k==24)color*=vec3(.91,.71,.70);
   transmission=.49;
   fine=.23;
   shine=.22;
 } else if(k==28) {
   vec2 tile=mosaic(.112*p*vec3(1.,.62,1.)+.07*a);
   float spine=sin(.65*p.x+.14*p.y+.63*p.z+5.*a.x+1.4*b.y);
   color=mix(vec3(.112,.58,.473),vec3(.88,.98,.603),.56+variation+.10*spine);
   color+=.09*exp(-27.*tile.y)-.13*exp(-12.*tile.x);
   transmission=.35;
   shine=.72;
   fine=.087;
 } else {
   float h=smoothstep(.09,.93,f.x);
   vec3 blue=vec3(.136,.382,.698);
   vec3 red=vec3(.976,.172,.106);
   color=mix(red,blue,h);
   color=mix(color,vec3(.765,.112,.287),.74*sin(h*3.14159));
   color+=variation*vec3(.28,.15,.10)+.05*c;
   fine=.088;
   shine=.74;
   transmission=.48;
   if(k==25)signalStrength=signal.x*(.24+.165*a.y);
 }
 `;
  const finish = `
 if(k==30){
    skin=mix(skin,sky,.46+.19*f.y+.105*smoothstep(10.,117.,-z));
 }else if(k==31 || k==23){
    skin=mix(skin,sky,.17);
 }
 `;
  const rgb = {
    20: [239, 147, 98],
    21: [226, 145, 113],
    22: [131, 44, 80],
    23: [168, 90, 80],
    24: [142, 56, 54],
    26: [236, 52, 35],
    27: [39, 114, 187],
    28: [155, 221, 134],
    30: [128, 87, 76],
    31: [160, 86, 79],
  };
  function color(k, u, v) {
    if (k === 25) return [238 - 202 * u, 52 + 53 * u - 33 * Math.sin(Math.PI * u), 48 + 137 * u];
    if (k === 20 || k === 30 || k === 21 || k === 31 || k === 28) {
      const [r, g, b] = rgb[k];
      const delta =
        9 * Math.sin(319 * u + 11 * v + Math.cos(187 * v)) * Math.sin(17 * u + 211 * v + 2 * Math.sin(79 * u)) +
        8 * Math.sin(119 * v + 43 * u);
      if (k === 30) return [r - v * 29 + delta, g - v * 13 + delta, b - v * 8 + delta];
      return [r + delta, g + 0.92 * delta, b + 0.8 * delta];
    }
    return rgb[k];
  }
  S.VillusMaterial = Object.freeze({ material, finish, color });
})(globalThis.HWMStudio);
