/* Frame the same room and actor on either side of a responsive inspector.
 * The 2-D fallback is a schematic, driven by the same epoch and wake bit. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const clamp = (x, l, h) => Math.min(h, Math.max(l, x));
  // target in metres, azimuth, elevation, distance and minimum frame
  // width and height at the target plane.
  const shots = {
    room: [[2.94, 0.954, -2.913], 0.461, 0.678, 1.92, 1.436, 1.094],
    wide: [[3.367, 0.69, -2.489], 0.457, 0.608, 2.901, 2.851, 2.186],
    face: [[3.044, 0.952, -3.103], 0.737, 0.704, 0.964, 0.624, 0.471],
    clock: [[2.36, 0.563, -3.191], 0.327, 0.28, 0.5, 0.391, 0.265],
  };
  function camera({ view, width, height, azimuth = 0, tilt = 0, zoom = 1 }, aspect, h) {
    const [target, a, b, dist, sx, sy] = shots[view || 'room'];
    const yaw = view === 'clock' ? clamp(a + azimuth, -0.744, 0.772) : clamp(a + azimuth, -1.15, 1.35);
    const pitch = clamp(b + tilt, view === 'clock' ? -0.06 : 0.257, 1.367);
    const axis = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
    const w = aspect * h;
    // Stop before the 1.9 m partition, outer wall or ceiling. Keep the
    // image scale stable even if one of them shortens the arm.
    const bounds = [
      [2.032, 4.729],
      [0.292, 2.591],
      [-3.446, 0.48],
    ];
    let distance = dist;
    for (let i = 0; i < 3; i++) {
      if (Math.abs(axis[i]) > 1e-6)
        distance = Math.min(distance, (bounds[i][+(axis[i] > 0)] - target[i]) / axis[i]);
    }
    const eye = target.map((v, i) => v + distance * axis[i]);
    const frameW = Math.max(1, width),
      frameH = Math.max(1, height);
    const span = Math.max((sx * h) / frameW, (sy * h) / frameH) / zoom;
    const fov = 2 * Math.atan(span / (2 * distance));
    return {
      eye,
      target,
      pivot: target,
      distance,
      body: true,
      detail: true,
      settling: false,
      fov,
      shift: [1 - width / w, height / h - 1],
    };
  }
  function diagram() {
    return `<svg viewBox="0 0 540 330" preserveAspectRatio="xMidYMid meet">
 <defs>
 <radialGradient id="hn-lamp"><stop stop-color="#ffd28c" stop-opacity=".55"/><stop offset="1" stop-color="#eeaa6a" stop-opacity="0"/></radialGradient>
 <linearGradient id="hn-sheet" x1=".45" x2=".72" y2="1"><stop stop-color="#a4c5bd"/><stop offset="1" stop-color="#416676"/></linearGradient>
 <pattern id="hn-wood" width="16" height="135" patternUnits="userSpaceOnUse"><rect width="14" height="135" rx="3" fill="#69493c"/><path stroke="#90614c" d="M2 0v135"/></pattern>
 </defs>
 <rect x="129" width="366" height="313" rx="29" fill="#362931"/>
 <rect x="136" y="7" width="352" height="183" rx="19" fill="url(#hn-wood)"/>
 <ellipse cx="88" cy="68" rx="164" ry="182" fill="url(#hn-lamp)"/>
 <path fill="#bd8557" d="M83 47h6v67q30 35 14 42H68q-14-7 15-42Z"/>
 <path fill="#ffe6a1" d="M47 37Q87 26 126 37l14 58q-54 11-108 0Z"/>
 <path fill="none" stroke="#c68f5d" d="M47 37Q87 26 126 37l14 58q-54 11-108 0Z"/>
 <rect x="6" y="160" width="138" height="89" rx="9" fill="#563938"/>
 <rect x="6" y="154" width="138" height="24" rx="8" fill="#a16d4d"/>
 <rect x="17" y="128" width="92" height="41" rx="7" fill="#17252c" stroke="#cd9260" stroke-width="3"/>
 <text id="hn-led" x="63" y="157" font-family="monospace" font-size="25" fill="#ffda8c" text-anchor="middle"></text>
 <rect x="131" y="90" width="360" height="235" rx="32" fill="#b6a796"/>
 <path fill="#617977" stroke="#374d50" stroke-width="7" d="M174 55Q179 37 238 47Q311 56 388 44Q446 37 450 74Q441 103 446 141Q456 184 395 181H213Q161 190 173 135Q181 112 174 55Z"/>
 <path fill="#265056" d="M196 224Q186 169 249 159H368Q431 169 421 225Z"/>
 <path fill="#955f48" d="M277 123h62v50q-28 34-62 0Z"/>
 <g id="hn-head">
 <ellipse cx="308" cy="107" rx="59" ry="64" fill="#271f21"/>
 <path fill="#cd916a" d="M257 103Q240 99 249 121Q251 130 260 129Q280 175 307 174Q335 177 357 129Q369 130 369 107Q368 99 358 103L349 76Q309 85 276 69Z"/>
 <path stroke="#654031" fill="none" stroke-width="5" stroke-linecap="round" d="M271 99Q281 93 292 98M324 98Q336 94 347 99"/>
 <path stroke="#985743" fill="none" stroke-width="3.5" stroke-linecap="round" d="M305 117l-2 12 10 1M296 145q11 2 23 0"/>
 <path id="hn-shut" fill="none" stroke="#392c2c" stroke-width="3.6" stroke-linecap="round" d="M271 111q10 7 21 0M324 111q10 7 22 0"/>
 <g id="hn-open" fill="#281c1d" stroke="#eee0d2" stroke-width="3"><ellipse cx="282" cy="111" rx="7" ry="6"/><ellipse cx="335" cy="111" rx="7" ry="6"/></g>
 </g>
 <path fill="url(#hn-sheet)" d="M120 230Q134 191 185 194C251 185 277 204 314 192Q431 163 490 207L506 330H111Z"/>
 <path fill="none" stroke="#dbe2ce" stroke-width="8" d="M129 230Q219 210 259 218Q313 221 361 206Q434 189 489 223"/>
 <path fill="none" stroke="#5e837e" stroke-width="3" d="M179 246l-9 72M240 262l-5 57M311 246v78M391 228l6 90M441 242l7 77"/>
 </svg>`;
  }
  function stamp(wrap, time, awake, daylight) {
    wrap.dataset.awake = String(awake);
    wrap.dataset.daylight = String(daylight);
    wrap.querySelector('#hn-led').textContent = time;
  }
  S.HomeBedside = Object.freeze({ camera, diagram, stamp });
})(globalThis);
