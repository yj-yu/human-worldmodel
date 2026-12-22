/* Sample the apartment renderer's comparison sampler on three world-space
 * planes. This driver runs only in check_home_sun.py. The production shader
 * provides beam(), including its normal bias and slope-corrected taps. */
globalThis.checkHomeSun = (spec) => {
  const S = globalThis.HWMStudio,
    R = S.HomeRender;
  const w = spec.width,
    h = spec.height;
  const out = document.getElementById('out');
  out.width = w;
  out.height = h;
  const gl = out.getContext('webgl2');
  const vs = `#version 300 es
 void main() {
   vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
   gl_Position=vec4(p,0.,1.);
 }`;

  const fs = `#version 300 es
 precision highp float;
 vec3 P;
 uniform float height;
 uniform vec2 dim;
 uniform vec3 uBeam;
 out vec4 colour;
 ${S.HomeMaterials.sunlight}
 void main() {
   vec2 p=gl_FragCoord.xy/dim;
   P=vec3(-4.8+9.8*p.x,height,-3.75+7.5*p.y);
   float b=beam(vec3(0,1,0),uBeam.y);
   colour=vec4(b,b,b,1.);
 }`;
  const program = gl.createProgram();
  for (const [kind, code] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ]) {
    const shader = gl.createShader(kind);
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  const loc = (k) => gl.getUniformLocation(program, k);
  const u = Object.fromEntries(
    ['uBeam', 'dim', 'height', 'uBuilding', 'uSunSize', 'uRoomVP'].map((n) => [n, loc(n)]),
  );
  const r = R.create(out, () => {});
  const day = S.HomeDay.initial(),
    base = { ...S.HomePlayer.initial(), data: day.run.data, at: 0, lights: 'auto', sky: 'clear', plan: false };
  const view = R.camera(w, h, base, r.rig);
  const pixels = new Uint8Array(w * h * 4);
  function sample(height) {
    gl.uniform1f(u.height, height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    if (gl.getError()) throw Error('depth read');
    let line = '';
    for (let i = 0; i < pixels.length; i += 4) line += String.fromCharCode(pixels[i]);
    return btoa(line);
  }
  return ({ sun, minute }) => {
    const { ray } = S.HomeSun.position(minute, sun);
    r.render(view, { ...base, sun, minute }, true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.disable(gl.DEPTH_TEST);
    gl.viewport(0, 0, w, h);
    gl.useProgram(program);
    gl.bindVertexArray(null);
    gl.uniform1i(u.uBuilding, 13);
    gl.uniform1f(u.uSunSize, r.info().sunSize);
    gl.uniform3fv(u.uBeam, ray);
    gl.uniform2f(u.dim, w, h);
    gl.uniformMatrix4fv(u.uRoomVP, false, R.roomView(ray));
    const frames = spec.heights.map(sample);
    gl.enable(gl.DEPTH_TEST);
    return { frames, ray, maps: r.info().sunMaps, size: r.info().sunSize };
  };
};
