/* Read the visible shirt panel at a tap. Draw only one pixel with the
 * uploaded scene buffers, including all obstacles in front of the cloth.
 * No work is scheduled by pointer movement or between taps. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const vs = `#version 300 es
layout(location=0) in vec3 aPosition;
layout(location=3) in vec2 aSurface;
layout(location=4) in vec2 aTex;
uniform mat4 uVP;
flat out int fabric;
out vec2 coord;
void main(){
 gl_Position=uVP*vec4(aPosition,1.);
 fabric=aSurface.y==4. ? int(aSurface.x+.25) : -1;
 coord=aTex;
}`;
  function create(gl, program, release) {
    const fs = `#version 300 es
precision highp float;
precision highp int;
flat in int fabric;
in vec2 coord;
out vec4 result;
${S.HomeMaterials.shirtPanel}
void main(){
 result=vec4(float(1+shirtPanel(fabric,coord))/16.,0.,0.,1.);
}`;
    const { p, u } = program(vs, fs);
    const fb = gl.createFramebuffer();
    const pixel = new Uint8Array(4);
    release.push(() => gl.deleteFramebuffer(fb));
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    function attach(format, slot) {
      const item = gl.createRenderbuffer();
      release.push(() => gl.deleteRenderbuffer(item));
      gl.bindRenderbuffer(gl.RENDERBUFFER, item);
      gl.renderbufferStorage(gl.RENDERBUFFER, format, 1, 1);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, slot, gl.RENDERBUFFER, item);
    }
    attach(gl.RGBA8, gl.COLOR_ATTACHMENT0);
    attach(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT);
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!ok) return () => -1;
    return (x, y, vp, draw) => {
      const w = gl.drawingBufferWidth,
        h = gl.drawingBufferHeight;
      if (x < 0 || x >= 1 || y < 0 || y >= 1 || !w || !h) return -1;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      try {
        gl.viewport(-Math.floor(x * w), -Math.floor(y * h), w, h);
        gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
        gl.clearBufferfv(gl.DEPTH, 0, [1]);
        gl.useProgram(p);
        gl.uniformMatrix4fv(u.uVP, false, vp);
        draw();
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        return Math.round((pixel[0] * 16) / 255) - 1;
      } finally {
        gl.bindVertexArray(null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, w, h);
      }
    };
  }
  S.HomeShirtPick = Object.freeze({ create });
})(globalThis);
