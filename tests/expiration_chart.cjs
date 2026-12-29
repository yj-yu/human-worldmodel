'use strict';
const assert = require('node:assert/strict');
globalThis.HWMStudio = {};
for (const key of ['expiration_data', 'expiration_model', 'expiration_chart'])
  require('../src/human_worldmodel/studio3d/assets/hwm_' + key + '.js');
const { ExpirationData: D, ExpirationModel: M, ExpirationChart: C } = HWMStudio;
const run = M.run(D.profiles[0], M.methods[0]);
const calls = [];
function canvas() {
  const g = new Proxy(
    {
      createLinearGradient() {
        return { addColorStop() {} };
      },
    },
    {
      get(obj, k) {
        return obj[k] ?? ((...args) => calls.push([k, ...args]));
      },
    },
  );
  return { clientWidth: 330, clientHeight: 105, getContext: () => g };
}
globalThis.window = { devicePixelRatio: 2 };
globalThis.document = { createElement: canvas };
const screen = canvas();
function show(t, changed, rate = false, r = run) {
  calls.length = 0;
  C.render(screen, r, t, rate);
  assert.equal(
    calls.some((a) => a[0] === 'fillText'),
    changed,
  );
  assert.equal(calls.filter((a) => a[0] === 'drawImage').length, 1);
  const arcs = calls.filter((a) => a[0] === 'arc');
  assert.equal(arcs.length, 2);
  assert.equal(arcs[1][1], C.transform(screen.clientWidth).x(t));
  // An independent, uncached draw at report resolution uses the same scale.
  calls.length = 0;
  C.draw(canvas().getContext(), screen.clientWidth, screen.clientHeight, r, t, rate);
  assert.deepEqual(
    calls.filter((a) => a[0] === 'arc'),
    arcs,
  );
  assert(calls.some((a) => a[0] === 'fillText' && a[1] === (rate ? 'L/s' : 'L')));
}
show(0, true);
show(2.762, false);
show(1, true, true);
show(6, false, true);
screen.clientWidth = 410;
show(2, true, true);
window.devicePixelRatio = 2.5;
show(2, true, true);
const edited = M.run(D.profiles[1], M.methods[0]);
show(0.4, true, true, edited);
show(0.6, false, true, edited);
show(0.6, true, false, edited);
console.log('plot cache updated');
