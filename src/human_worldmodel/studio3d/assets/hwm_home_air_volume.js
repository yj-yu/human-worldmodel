/* Depth-tested room field, drawn after the miniature into the same
 * colour and depth buffers. Trilinear filtering is for display only. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  // RGB stops are shared by the legend, fallback and the WebGL transfer function.
  const palette = [
    [35, 96, 221],
    [34, 202, 231],
    [77, 230, 174],
    [255, 203, 89],
    [255, 94, 72],
  ];
  const bound = (v) => Math.max(0, Math.min(v, 1));
  function tone(u) {
    const f = bound(u) * 4,
      i = Math.min(3, Math.floor(f));
    return palette[i].map((a, k) => Math.round(a + (palette[i + 1][k] - a) * (f - i)));
  }
  function scale(rows, start, key) {
    if (key === 'co2')
      return {
        low: 420,
        mid: 660,
        high: 1785,
        f: (v) => bound(Math.log1p(Math.max(0, v - 420) / 65) / Math.log(22)),
      };
    const peak = rows.reduce((m, r) => Math.max(m, r.outdoor), Math.max(5, start.mean.pm));
    if (key === 'inspired') {
      // One shared scale for both cases and all minutes. These values
      // accumulate at a fixed sampler with identical breathing in every cell.
      const air = rows.reduce((s, r) => s + (r.litres0 + r.litres1) * 0.0005, 0);
      const limit = Math.max(0.01, air * peak);
      const step = 10 ** (Math.floor(Math.log10(limit)) - 1);
      const high = +(Math.ceil(limit / step) * step).toPrecision(5);
      return { low: 0, mid: +(high * 0.5).toPrecision(5), high, f: (v) => bound(v / high) };
    }
    const high = Math.ceil(peak / (peak > 50 ? 10 : 5)) * (peak > 50 ? 10 : 5);
    return { low: 0, mid: high * 0.5, high, f: (v) => bound(v / high) };
  }
  const vertex = `#version 300 es
 precision highp float;
 uniform mat4 uVP;
 uniform float uY;
 uniform float uLayers;
 out vec3 vPoint;
 void main(){
   int i=gl_VertexID;
   vec2 p=vec2(i==1||i==2||i==4?1.:0.,i==2||i==4||i==5?1.:0.);
   float y=uLayers>1.?2.72*(.5+float(gl_InstanceID))/uLayers:uY;
   vPoint=vec3(mix(-4.8,5.,p.x),y,mix(-3.75,3.75,p.y));
   gl_Position=uVP*vec4(vPoint,1.);
 }`;
  // Map a metre coordinate to a continuous cell index. Only changes
  // of spacing need shader instructions. Keep the knots in the solver.
  function axis(name, grid) {
    const f = (x) => x.toFixed(8);
    let code = 'float ' + name + '(float x){return (x-(' + f(grid.faces[0]) + '))*' + f(1 / grid.widths[0]);
    for (let i = 1; i < grid.n; i++) {
      const k = 1 / grid.widths[i] - 1 / grid.widths[i - 1];
      if (Math.abs(k) > 1e-8) code += '+max(x-(' + f(grid.faces[i]) + '),0.)*(' + f(k) + ')';
    }
    return code + ';}\n';
  }
  function fragment(t) {
    return `#version 300 es
  precision highp float;
  precision highp sampler3D;
  in vec3 vPoint;
  uniform sampler3D uCloud;
  uniform float uLayers;
  uniform vec3 uPalette[5];
  out vec4 result;
  ${axis('cx', t.X) + axis('cy', t.Y) + axis('cz', t.Z)}
  vec3 ramp(float s){
    float n=clamp(s,0.,1.)*4.;
    int i=min(int(n),3);
    return mix(uPalette[i],uPalette[i+1],n-float(i));
  }
  float iso(float x,float width){
    float d=abs(fract(x+.5)-.5);
    float amount=max(.00001,fwidth(x));
    return 1.-smoothstep(width*.28*amount,width*amount,d);
  }
  void main(){
    vec3 p=vPoint;
    vec3 dim=vec3(textureSize(uCloud,0));
    vec3 id=vec3(cx(p.x),cy(p.y),cz(p.z));
    // At a partition clamp interpolation to its own side. Preserve
    // continuity through both openings below the door lintel.
    bool shut=p.y>2.19||p.z<-.31||(p.z>.71&&p.z<1.97)||p.z>2.99;
    vec3 tap=id;
    if(shut)tap.x=p.x<1.9?min(id.x,13.5):max(id.x,14.5);
    if(p.x>=1.9)tap.z=p.z<.71?min(id.z,8.5):max(id.z,9.5);
    float s=texture(uCloud,tap/dim).r;
    vec3 ink=ramp(s);
    if(uLayers>1.){
      float tau=.17+1.41*pow(s,1.72);
      result=vec4(ink,1.-exp(-tau/uLayers));
    }else{
      float v=iso(s*8.,1.24)*smoothstep(.0002,.0035,fwidth(s));
      vec2 edge=min(id.xz,dim.xz-id.xz);
      float rim=1.-smoothstep(.006,.037,min(edge.x,edge.y));
      float wallGap=min(p.x>1.9?abs(p.z-.71):10.,shut?abs(p.x-1.9):10.);
      rim=max(rim,1.-smoothstep(.003,.013,wallGap));
      float grid=max(iso(id.x,.7),iso(id.z,.7));
      float line=max(max(.26*v,.063*grid),.66*rim);
      result=vec4(mix(ink,vec3(.92,1.,1.),line),clamp(.39+.25*s+line*.5,0.,.96));
    }
  }`;
  }
  function create({ gl, program, release, software }) {
    const t = S.HomeRoomFlow.mesh();
    const { p, u } = program(vertex, fragment(t));
    const data = new Uint8Array(t.n),
      tex = gl.createTexture();
    const colors = new Float32Array(palette.flat().map((x) => x / 255));
    const target = gl.TEXTURE_3D;
    release.push(() => gl.deleteTexture(tex));
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(target, tex);
    for (const mode of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R])
      gl.texParameteri(target, mode, gl.CLAMP_TO_EDGE);
    for (const mode of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
      gl.texParameteri(target, mode, gl.LINEAR);
    gl.texStorage3D(target, 1, gl.R8, t.X.n, t.Y.n, t.Z.n);
    let previous = null;
    return function draw(view, field) {
      gl.useProgram(p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(target, tex);
      if (previous !== field.values) {
        for (let i = 0; i < t.n; i++) data[i] = Math.round(255 * field.scale.f(field.values[i]));
        gl.texSubImage3D(target, 0, 0, 0, 0, t.X.n, t.Y.n, t.Z.n, gl.RED, gl.UNSIGNED_BYTE, data);
        previous = field.values;
      }
      const layers = field.volume ? (software ? 12 : 36) : 1;
      gl.uniform1i(u.uCloud, 0);
      gl.uniform1f(u.uLayers, layers);
      gl.uniform1f(u.uY, field.y);
      gl.uniform3fv(u['uPalette[0]'], colors);
      gl.uniformMatrix4fv(u.uVP, false, view.vp);
      gl.bindVertexArray(null);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, layers);
      gl.disable(gl.BLEND);
      gl.depthMask(true);
      gl.bindTexture(target, null);
      field.drawn = true;
    };
  }
  S.HomeAirVolume = Object.freeze({ tone, palette, scale, create });
})(globalThis);
